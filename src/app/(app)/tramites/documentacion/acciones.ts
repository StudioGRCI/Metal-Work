'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { ACTIVIDADES, avisoDelVin, CLASES_DOCUMENTO, PERMISOS_QUE_SUBEN, vinLimpio } from '@/lib/dominio/documentacion-unidad'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * La documentación de la unidad (observaciones de Administración, entrega 9).
 * Cada acción exige el mismo permiso que la función de la base que llama: la
 * hoja, `tramites.gestionar` (`guardar_documentacion_unidad`); los documentos,
 * quien lleva los trámites o Contabilidad, y la base decide qué clase sube cada
 * uno (`puede_llevar_documento_unidad`).
 */

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/
/** `{unidad}/{uuid}.ext`, como la arma `subirDocumentoUnidad`. */
const RUTA_DEL_ARCHIVO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/

/**
 * Un número opcional: vacío o un número entre el mínimo y el tope, con coma o
 * punto decimal. Las medidas cuentan redondeadas a dos decimales, como las
 * guarda la base. El aviso es el mismo que da `guardar_documentacion_unidad`.
 */
const numeroOpcional = (aviso: string, minimo: number, tope: number, entero = false) =>
  z
    .string()
    .transform((v) => v.replace(',', '.'))
    .refine((v) => {
      if (v === '') return true
      const n = Number(v)
      if (Number.isNaN(n)) return false
      const guardado = entero ? n : Math.round(n * 100) / 100
      return guardado >= minimo && guardado <= tope && (!entero || Number.isInteger(n))
    }, aviso)

/** Un texto opcional con su largo, con las mismas palabras que la base. */
const textoOpcional = (que: string, minimo: number, maximo: number) =>
  z.string().refine((v) => v === '' || (v.length >= minimo && v.length <= maximo), `${que} va de ${minimo} a ${maximo} caracteres.`)

const CATEGORIA = /^[LMNO][0-9][A-Z]?$/i

const HOJA = z
  .object({
    unidad_id: z.guid({ message: 'Elige la unidad.' }),
    actividad: z.enum(ACTIVIDADES, { message: 'Elige si la unidad es de fabricación, de montaje o de modificación.' }),
    fecha: z.string().regex(FECHA, 'Pon la fecha de fabricación o de montaje: decide en qué trimestre de PRODUCE entra.'),
    producto: z.string().min(3, 'Escribe el producto, como va en la hoja: «01 REMOLQUE TOLVA VOLQUETE DE 24M3».').max(200, 'El producto pasa de 200 caracteres.'),
    tipo_vehiculo: textoOpcional('El tipo de vehículo', 2, 60),
    categoria: z.string().refine((v) => v === '' || CATEGORIA.test(v), 'La categoría va como en la tarjeta: N3, O4, M2…'),
    marca: textoOpcional('La marca', 1, 60),
    modelo: textoOpcional('El modelo', 1, 60),
    carroceria: textoOpcional('La carrocería', 2, 80),
    color: textoOpcional('El color', 2, 60),
    largo_m: numeroOpcional('El largo va de 0.01 a 30 m.', 0.01, 30),
    ancho_m: numeroOpcional('El ancho va de 0.01 a 5 m.', 0.01, 5),
    alto_m: numeroOpcional('El alto va de 0.01 a 6 m.', 0.01, 6),
    peso_bruto_kg: numeroOpcional('El peso bruto va de 1 a 200,000 kg, en kilos enteros.', 1, 200000, true),
    peso_neto_kg: numeroOpcional('El peso neto va de 1 a 200,000 kg, en kilos enteros.', 1, 200000, true),
    vin: z.string().superRefine((v, ctx) => {
      const aviso = avisoDelVin(v)
      if (aviso) ctx.addIssue({ code: 'custom', message: aviso })
    }),
    ejes: numeroOpcional('Los ejes van de 1 a 12.', 1, 12, true),
    ruedas: numeroOpcional('Las ruedas van de 2 a 60.', 2, 60, true),
    tipo_llanta: textoOpcional('El tipo de llanta', 2, 60),
    formula_rodante: textoOpcional('La fórmula rodante', 2, 60),
    tipo_origen: textoOpcional('El tipo de vehículo de origen', 2, 60),
    categoria_origen: z.string().refine((v) => v === '' || CATEGORIA.test(v), 'La categoría de origen va como en la tarjeta: N3, O4, M2…'),
    marca_origen: textoOpcional('La marca de origen', 1, 60),
    modelo_origen: textoOpcional('El modelo de origen', 1, 60),
    ejes_origen: numeroOpcional('Los ejes de origen van de 1 a 12.', 1, 12, true),
    ruedas_origen: numeroOpcional('Las ruedas de origen van de 2 a 60.', 2, 60, true),
    anio_fabricacion: numeroOpcional('El año de fabricación va de 1950 a 2100.', 1950, 2100, true),
    anio_modificacion: numeroOpcional('El año de modificación va de 1950 a 2100.', 1950, 2100, true),
    requiere_modificacion: z.boolean(),
    modificacion_detalle: z.string().max(500, 'Cuenta qué modificación requiere la unidad, en 5 a 500 caracteres.'),
    nota: textoOpcional('La nota', 1, 1000),
  })
  .superRefine((d, ctx) => {
    if (d.anio_fabricacion && d.anio_modificacion && Number(d.anio_modificacion) < Number(d.anio_fabricacion)) {
      ctx.addIssue({ code: 'custom', path: ['anio_modificacion'], message: 'El año de modificación no puede ser anterior al de fabricación.' })
    }
    if (d.requiere_modificacion && d.modificacion_detalle.length < 5) {
      ctx.addIssue({ code: 'custom', path: ['modificacion_detalle'], message: 'Cuenta qué modificación requiere la unidad, en 5 a 500 caracteres.' })
    }
    if (d.peso_bruto_kg && d.peso_neto_kg && Number(d.peso_neto_kg) > Number(d.peso_bruto_kg)) {
      ctx.addIssue({ code: 'custom', path: ['peso_neto_kg'], message: 'El peso neto no puede pasar al peso bruto: la carga útil es la diferencia.' })
    }
  })

/** Los campos de la hoja que van a la base, en el orden del formulario. */
const CAMPOS = [
  'actividad', 'fecha', 'producto', 'tipo_vehiculo', 'categoria', 'marca', 'modelo', 'carroceria', 'color',
  'largo_m', 'ancho_m', 'alto_m', 'peso_bruto_kg', 'peso_neto_kg', 'vin', 'ejes', 'ruedas', 'tipo_llanta', 'formula_rodante',
  'tipo_origen', 'categoria_origen', 'marca_origen', 'modelo_origen', 'ejes_origen', 'ruedas_origen',
  'anio_fabricacion', 'anio_modificacion', 'modificacion_detalle', 'nota',
] as const

/**
 * El Tramitador registra o corrige la hoja «Datos para documentación de
 * unidad». Mismo permiso que `guardar_documentacion_unidad`. Una por unidad: la
 * primera vez se registra y después se corrige; el mismo envío dos veces deja
 * lo mismo. El formulario lleva el cursor al campo del rechazo por su texto
 * (`campoDelRechazo`), con las mismas palabras que la base.
 */
export async function guardarHoja(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tramites.gestionar')) return { ok: false, error: 'No tienes permiso para llevar la documentación de las unidades.' }

  const crudo: Record<string, unknown> = { unidad_id: dato(formulario, 'unidad_id'), requiere_modificacion: dato(formulario, 'requiere_modificacion') === 'si' }
  for (const c of CAMPOS) crudo[c] = dato(formulario, c)
  const analisis = HOJA.safeParse(crudo)
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la hoja.' }
  const d = analisis.data
  const datos: Record<string, string | boolean> = { requiere_modificacion: d.requiere_modificacion }
  for (const c of CAMPOS) datos[c] = c === 'vin' ? vinLimpio(d.vin) : d[c]
  if (!d.requiere_modificacion) datos.modificacion_detalle = ''

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('guardar_documentacion_unidad', { p_unidad: d.unidad_id, p_datos: datos })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'La hoja no quedó guardada. Recarga la pantalla.' }

  revalidatePath('/tramites/documentacion', 'layout')
  revalidatePath('/tramites/produce')
  return { ok: true, mensaje: 'Hoja de la unidad guardada.' }
}

/**
 * Anotar un documento ya subido a Storage. Lo sube quien lleva los trámites o
 * Contabilidad; qué clase sube cada uno lo decide la base. El mismo envío
 * repetido contesta `ok` (la función compara id, unidad, persona, clase y ruta).
 */
export async function adjuntarDocumento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_QUE_SUBEN])) return { ok: false, error: 'No tienes permiso para subir documentos de la unidad.' }

  const analisis = z
    .object({
      id: z.guid(),
      unidad_id: z.guid(),
      clase: z.enum(CLASES_DOCUMENTO, { message: 'Elige qué documento es.' }),
      descripcion: z.string().max(200, 'La descripción pasa de 200 caracteres.'),
      ruta: z.string().regex(RUTA_DEL_ARCHIVO, 'Vuelve a adjuntar el archivo.'),
      nombre: z.string().max(300, 'El nombre del archivo es demasiado largo: acórtalo y vuelve a subirlo.'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      unidad_id: dato(formulario, 'unidad_id'),
      clase: dato(formulario, 'clase'),
      descripcion: dato(formulario, 'descripcion'),
      ruta: dato(formulario, 'ruta'),
      nombre: dato(formulario, 'nombre'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el documento.' }
  const d = analisis.data
  if ((d.clase === 'OTRO' || d.clase === 'CERTIFICADO') && d.descripcion.length < 3) return { ok: false, error: 'Cuenta qué documento es, en 3 a 200 caracteres.' }
  if (d.descripcion !== '' && d.descripcion.length < 3) return { ok: false, error: 'Describe el documento en 3 a 200 caracteres.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('adjuntar_documento_unidad', {
    p_id: d.id,
    p_unidad: d.unidad_id,
    p_clase: d.clase,
    p_descripcion: d.descripcion || null,
    p_ruta: d.ruta,
    p_nombre: d.nombre || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El documento no quedó en la unidad. Recarga la pantalla.' }

  revalidatePath('/tramites/documentacion', 'layout')
  revalidatePath('/tramites/produce')
  return { ok: true, mensaje: 'Documento guardado en la unidad.' }
}

/** Retirar un documento subido por error, con su motivo: no se borra. La base dice quién retira cada clase. */
export async function retirarDocumento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_QUE_SUBEN])) return { ok: false, error: 'No tienes permiso para retirar documentos de la unidad.' }

  const analisis = z
    .object({
      id: z.guid(),
      motivo: z.string().min(10, 'Cuenta por qué se retira, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('retirar_documento_unidad', { p_documento: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El documento no quedó retirado. Recarga la pantalla.' }

  revalidatePath('/tramites/documentacion', 'layout')
  revalidatePath('/tramites/produce')
  return { ok: true, mensaje: 'Documento retirado. Queda en la lista, con su motivo.' }
}
