'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeArchivo, mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { fichaDePlantilla, type FichaDePlantilla } from '@/lib/datos/crear-ot'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const SIN_PERMISO = 'No tienes permiso para crear la OT de la cotización.'
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/
const ES_NUMERO_OT = /^\d{4,9}-\d{4}$/

/** El contenido de una plantilla para llenar la OT con ella. */
/**
 * Por qué no se guardó el PDF, sin repetir «no se pudo guardar» detrás de
 * «No se pudo guardar el PDF de la OT.» (tercera pasada de funcionalidad). En
 * el servidor no se culpa a la señal: la red que falló es la del servidor.
 */
function motivoDelPdf(error: { message: string }): string {
  const motivo = mensajeDeArchivo(error)
  const repetido = 'El archivo no se pudo guardar. '
  return motivo.startsWith(repetido) ? motivo.slice(repetido.length) : motivo
}

export async function leerFichaDePlantilla(plantillaId: string): Promise<ResultadoAccion<FichaDePlantilla>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: SIN_PERMISO }
  if (!z.guid().safeParse(plantillaId).success) return { ok: false, error: 'Elige una plantilla de la lista.' }
  try {
    const ficha = await fichaDePlantilla(plantillaId)
    if (!ficha) return { ok: false, error: 'Esa plantilla ya no está activa: elige otra.' }
    return { ok: true, datos: ficha }
  } catch {
    return { ok: false, error: 'No se pudo leer la plantilla: revisa la conexión y vuelve a elegirla.' }
  }
}

const lineaDeFicha = z.object({
  seccion: z.string().trim().min(1, 'Cada línea de la ficha va en una sección: escribe su título.').max(120, 'El título de una sección pasa de 120 caracteres: acórtalo.'),
  etiqueta: z.string().trim().max(120, 'El título de una línea pasa de 120 caracteres: acórtalo.').nullable(),
  detalle: z.string().trim().min(1, 'Hay una línea de la ficha sin detalle: escríbelo o quita la línea.').max(2000, 'Una línea de la ficha pasa de 2000 caracteres: pártela en dos.'),
})
const accesorio = z.object({
  descripcion: z.string().trim().min(1, 'Hay un accesorio sin descripción: escríbela o quítalo.').max(300, 'La descripción de un accesorio pasa de 300 caracteres.'),
  cantidad: z
    .string()
    .trim()
    .regex(/^(\d{1,6}(\.\d{1,2})?)?$/, 'La cantidad de un accesorio va con hasta dos decimales, como 1 o 2.50.')
    .refine((c) => c === '' || Number(c) > 0, 'La cantidad de un accesorio tiene que ser mayor que cero.'),
  unidad: z.string().trim().max(20, 'La unidad de un accesorio pasa de 20 caracteres.'),
  incluye: z.boolean(),
})

const enJson = <T extends z.ZodType>(esquema: T, mensaje: string) =>
  z.string().transform((texto, ctx) => {
    try {
      return JSON.parse(texto) as unknown
    } catch {
      ctx.addIssue({ code: 'custom', message: mensaje })
      return z.NEVER
    }
  }).pipe(esquema)

const esquemaCrear = z.object({
  cotizacion_id: z.guid({ message: 'No se pudo identificar la cotización: vuelve a abrirla desde Cotización.' }),
  orden_id: z.guid({ message: 'Vuelve a cargar la pantalla: falta el identificador de la OT.' }),
  // Vacío si la pantalla no pudo leerlo: se toma el que sigue al emitir.
  numero: z.union([z.literal(''), z.string().trim().regex(ES_NUMERO_OT, 'Vuelve a cargar la pantalla: el número de la OT no llegó bien.')]),
  codigo_interno: z
    .string()
    .trim()
    .min(2, 'Escribe el código interno que tendrá la unidad.')
    .max(40, 'El código interno no pasa de 40 caracteres.')
    .regex(/[A-Za-z0-9]/, 'El código interno debe tener letras o números.'),
  tipo_unidad: z.enum(['SEMIRREMOLQUE', 'CARROCERIA_MONTADA'], { message: 'Elige si es un semirremolque o una carrocería montada.' }),
  marca: z.string().trim().max(80, 'La marca no pasa de 80 caracteres.').optional(),
  modelo: z.string().trim().max(80, 'El modelo no pasa de 80 caracteres.').optional(),
  fecha_entrega: z.union([z.literal(''), z.string().regex(ES_FECHA, 'La fecha de entrega al cliente no es válida.')]).optional(),
  unidad: z.union([z.literal(''), z.coerce.number().int().min(1, 'Elige de qué unidad es la OT.').max(50, 'Elige de qué unidad es la OT.')]).optional(),
  plantilla_id: z.union([z.literal(''), z.guid()]).optional(),
  ficha: enJson(
    z.array(lineaDeFicha).min(1, 'La ficha técnica está vacía: elige una plantilla o escribe al menos una línea de lo que se fabrica.').max(400, 'La ficha técnica pasa de 400 líneas: júntalas por sección.'),
    'La ficha técnica no llegó bien: vuelve a intentar.',
  ),
  accesorios: enJson(z.array(accesorio).max(200, 'Los accesorios pasan de 200: revisa la lista.'), 'Los accesorios no llegaron bien: vuelve a intentar.'),
  sugerido_desde: z.string().optional(),
})

const TIPO = { SEMIRREMOLQUE: 'Semirremolque', CARROCERIA_MONTADA: 'Carrocería montada' } as const

/**
 * Administración crea en el sistema la OT de una cotización aprobada (plan de
 * las OT en el sistema, entrega 1; migración 20261217100000). El número lo da
 * la serie; el PDF lo arma el sistema con la ficha y los accesorios y viaja a
 * la carpeta de la OT antes de registrarla, porque la base registra la OT y su
 * PDF juntos o nada (`cargar_codigo_y_ot_de_cotizacion`). Si mientras tanto se
 * emitió otra OT, se arma de nuevo con el número siguiente; el PDF que no quedó
 * se quita.
 */
export async function crearOtEnElSistema(
  _previo: unknown,
  datos: FormData,
): Promise<ResultadoAccion<{ id: string; numero: string; yaEstaba?: boolean }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: SIN_PERMISO }

  const analisis = esquemaCrear.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los datos de la OT.' }
  }
  const v = analisis.data
  const supabase = await createClient()

  // La misma OT otra vez (la respuesta se perdió y se volvió a pulsar): si es la
  // de este envío y la creó quien la crea, ya quedó. No es un rechazo: la
  // pantalla lleva a la OT y dice que lo cambiado después no se guardó.
  const yaEsta = async () => {
    const { data, error } = await supabase
      .from('ordenes_trabajo')
      .select('id, numero')
      .eq('id', v.orden_id)
      .eq('cotizacion_pdf_id', v.cotizacion_id)
      .eq('creado_por', perfil.id)
      .maybeSingle()
    if (error) throw error
    return data
  }
  const yaQuedo = (o: { id: string; numero: string }): ResultadoAccion<{ id: string; numero: string; yaEstaba?: boolean }> => ({
    ok: true,
    mensaje: `La OT ${o.numero} ya había quedado emitida la primera vez que la enviaste: si cambiaste algo después, no se guardó.`,
    datos: { id: o.id, numero: o.numero, yaEstaba: true },
  })
  let antes: { id: string; numero: string } | null
  try {
    antes = await yaEsta()
  } catch {
    return { ok: false, error: 'No se pudo comprobar si la OT ya estaba emitida: revisa la conexión y vuelve a intentar.' }
  }
  if (antes) return yaQuedo(antes)

  // El código que otra unidad tomó mientras la pantalla estaba abierta, como en
  // la carga con PDF (pedido 9).
  const codigoEscrito = v.codigo_interno.toUpperCase()
  if (v.sugerido_desde && !Number.isNaN(Date.parse(v.sugerido_desde))) {
    const { data: tomado, error: errorTomado } = await supabase.rpc('codigo_interno_tomado', {
      p_codigo: codigoEscrito,
      p_cotizacion: v.cotizacion_id,
      p_desde: v.sugerido_desde,
    })
    if (errorTomado) return { ok: false, error: 'No se pudo comprobar que el código sigue libre: vuelve a crear la OT.' }
    const fila = tomado?.[0]
    if (fila?.tomado_por) {
      const otro = fila.tomado_por.toUpperCase() === codigoEscrito ? '' : ` (lo tiene ${fila.tomado_por})`
      return {
        ok: false,
        error: `El código ${codigoEscrito} ya no está libre${otro}: otra unidad lo tomó mientras llenabas la OT. El correlativo que sigue es /${fila.siguiente}.`,
      }
    }
  }

  // Lo que el PDF dice de la cotización: su número, su cliente y su carrocería.
  const { data: cot, error: errorCot } = await supabase
    .from('v_cotizaciones_pdf')
    .select('numero, cliente_id, cliente, carroceria, cantidad_unidades')
    .eq('id', v.cotizacion_id)
    .maybeSingle()
  if (errorCot) return { ok: false, error: 'No se pudo leer la cotización: revisa la conexión y vuelve a intentar.' }
  if (!cot) return { ok: false, error: 'No se encontró la cotización: vuelve a abrirla desde Cotización.' }
  const { data: cliente, error: errorCliente } = cot.cliente_id
    ? await supabase.from('clientes').select('razon_social, numero_documento').eq('id', cot.cliente_id).maybeSingle()
    : { data: null, error: null }
  // Sin el cliente, el PDF saldría para siempre sin su RUC.
  if (errorCliente) return { ok: false, error: 'No se pudo leer el cliente de la cotización: revisa la conexión y vuelve a intentar.' }

  const unidad = typeof v.unidad === 'number' ? v.unidad : undefined
  const cantidad = cot.cantidad_unidades ?? 1
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const marcaModelo = [v.marca, v.modelo].filter((t) => t && t.trim()).join(' ') || null

  let numero = v.numero
  if (!numero) {
    const { data: siguiente, error: errorNumero } = await supabase.rpc('numero_de_la_proxima_ot')
    if (errorNumero || !siguiente) return { ok: false, error: 'No se pudo leer el número que sigue en la serie de las OT: vuelve a intentar.' }
    numero = siguiente
  }
  for (let intento = 0; intento < 3; intento++) {
    let pdf: Buffer
    try {
      pdf = await pdfDeOtEmitida({
        numero,
        emitida: fecha(hoy),
        emitidaPor: `${`${perfil.nombres} ${perfil.apellidos}`.trim().toLocaleUpperCase('es-PE')} · ${perfil.puesto.toLocaleUpperCase('es-PE')}`,
        cliente: { razonSocial: cliente?.razon_social ?? cot.cliente ?? 'Cliente', documento: cliente?.numero_documento ?? null },
        cotizacion: cot.numero,
        unidadDeLaCotizacion: cantidad > 1 ? `Unidad ${unidad ?? '—'} de ${cantidad}` : null,
        carroceria: cot.carroceria ?? 'Carrocería',
        tipoUnidad: TIPO[v.tipo_unidad],
        codigoInterno: codigoEscrito,
        marcaModelo: marcaModelo ? marcaModelo.toLocaleUpperCase('es-PE') : null,
        fechaEntrega: v.fecha_entrega ? fecha(v.fecha_entrega) : null,
        ficha: fichaPorSeccion(v.ficha),
        accesorios: v.accesorios.map((a) => ({
          cantidad: a.cantidad || '1',
          unidad: a.unidad || 'unid',
          descripcion: a.descripcion.toLocaleUpperCase('es-PE'),
          incluye: a.incluye,
        })),
      })
    } catch {
      return { ok: false, error: 'No se pudo armar el PDF de la OT. Vuelve a intentar; si sigue, usa «Subir el PDF de la OT» desde la cotización.' }
    }

    const ruta = `ot/${v.orden_id}/${randomUUID()}.pdf`
    const nombre = `MW-OT-${numero}.pdf`
    const subida = await supabase.storage.from('adjuntos-ot').upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
    if (subida.error) {
      // Un 5xx o un corte pueden llegar con el archivo guardado: se quita (nadie lo nombra).
      await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
      return { ok: false, error: `No se pudo guardar el PDF de la OT. ${motivoDelPdf(subida.error)}` }
    }

    const { error } = await supabase.rpc('crear_ot_de_cotizacion_en_el_sistema', {
      p_cotizacion: v.cotizacion_id,
      p_orden: v.orden_id,
      p_numero: numero,
      p_codigo_interno: v.codigo_interno,
      p_tipo_unidad: v.tipo_unidad,
      // Vacía va como null: la OT entra y queda en «Por completar» hasta que se la pongan.
      p_fecha_entrega: v.fecha_entrega || null,
      p_ruta_pdf: ruta,
      p_nombre_pdf: nombre,
      p_tamano_pdf: pdf.byteLength,
      p_marca: v.marca ?? '',
      p_modelo: v.modelo ?? '',
      p_unidad: unidad ?? null,
      p_plantilla: v.plantilla_id || null,
      p_ficha: v.ficha,
      p_accesorios: v.accesorios,
    })

    const emitida = (n: string): ResultadoAccion<{ id: string; numero: string; yaEstaba?: boolean }> => {
      revalidatePath('/cotizaciones/pdf')
      revalidatePath('/ordenes')
      revalidatePath('/codigos-internos')
      revalidatePath('/contabilidad/facturacion')
      revalidatePath('/diseno/codigo')
      return {
        ok: true,
        mensaje: `Listo: la OT ${n} quedó emitida con el código ${codigoEscrito}. Diseño y el taller ya la tienen.`,
        datos: { id: v.orden_id, numero: n },
      }
    }
    if (!error) return emitida(numero)

    // Sin respuesta de la base (un corte, un 502 de la pasarela), la OT pudo
    // entrar o seguir entrando: se pregunta, y si no aparece no se quita nada.
    // Quitar el PDF de una OT que confirma después la dejaba en planta sin él
    // (segunda pasada de los auditores); suelto, solo lo ve quien lo subió.
    const enDuda = !error.code || error.code.startsWith('08') || error.code === 'PGRST001'
    if (enDuda) {
      const quedo = await yaEsta().catch(() => null)
      if (quedo) {
        // Si la emitió otro toque del mismo envío, este PDF no lo nombra nadie y
        // se quita; si es el suyo, Storage no deja quitarlo (una fila lo nombra).
        await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
        return emitida(quedo.numero)
      }
      return {
        ok: false,
        error: 'No se sabe si la OT se emitió: no llegó la respuesta de la base. Mira en Cotización si la tarjeta ya la tiene antes de volver a emitirla.',
      }
    }

    // La base no la registró: el PDF que viajó no lo nombra nadie y se quita (si
    // una fila lo nombrara, Storage no deja quitarlo).
    await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)

    // Se emitió otra OT mientras tanto: se arma de nuevo con el número que sigue.
    if (error.code === '40001') {
      const { data: siguiente, error: errorSiguiente } = await supabase.rpc('numero_de_la_proxima_ot')
      if (errorSiguiente || !siguiente) return { ok: false, error: 'Se emitió otra OT mientras llenabas esta: vuelve a intentar.' }
      numero = siguiente
      continue
    }
    // La misma OT, que sí quedó (la respuesta de la base se perdió y se volvió a pedir).
    if (error.code === '23505') {
      const quedo = await yaEsta().catch(() => null)
      if (quedo) return yaQuedo(quedo)
    }
    // Los textos propios de la base pasan tal cual; lo del motor (en inglés, un
    // tiempo agotado, la red) lo traduce `mensajeDeError`, que también dice
    // «no se sabe si se guardó» cuando la respuesta se perdió. El «no está» de
    // la base usa el código de llave foránea, que `mensajeDeError` reescribe.
    const propio = error.code === '23503' && !/violates foreign key/i.test(error.message)
    return { ok: false, error: propio ? error.message : mensajeDeError(error) }
  }
  return { ok: false, error: 'Se emitieron otras OT mientras llenabas esta: vuelve a intentar en un momento.' }
}
