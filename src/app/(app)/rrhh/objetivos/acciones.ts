'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { SENTIDOS_META, TIPOS_OBJETIVO, UNIDADES_META } from '@/lib/dominio/objetivos'
import { editaComoRrhh, exigirSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

// Las funciones `rrhh_*_objetivo_area` exigen `rrhh.objetivos` sin el atajo del
// administrador (`exigir_permiso_del_puesto`): aquí, lo mismo con `editaComoRrhh`.
const SIN_PERMISO = 'Solo Recursos Humanos registra, corrige y retira las funciones y objetivos de las áreas.'
const MES = /^\d{4}-(0[1-9]|1[0-2])-01$/

const numero = (mensaje: string) =>
  z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, mensaje)
    .transform(Number)

/** Lo que mide un objetivo; la función no lleva nada de esto y se manda vacío. */
const medida = z.object({
  indicador: z.string().min(3, 'Escribe cómo se mide el objetivo, en al menos 3 caracteres.').max(300, 'El indicador pasa de 300 caracteres.'),
  meta: numero('La meta es un número de 0 para arriba, con hasta dos decimales.'),
  unidad: z.enum(UNIDADES_META, { message: 'Elige en qué se mide la meta.' }),
  sentido: z.enum(SENTIDOS_META, { message: 'Elige si se busca llegar a la meta o no pasarla.' }),
  peso: numero('El peso va de 1 a 100.').refine((v) => v >= 1 && v <= 100, 'El peso va de 1 a 100.'),
})

const descripcion = z.string().min(5, 'Escribe la función u objetivo en al menos 5 caracteres.').max(500, 'Pasa de 500 caracteres.')

function leerMedida(tipo: string, formulario: FormData) {
  if (tipo !== 'OBJETIVO') return { ok: true as const, valor: null }
  const r = medida.safeParse({
    indicador: dato(formulario, 'indicador'),
    meta: dato(formulario, 'meta'),
    unidad: dato(formulario, 'unidad'),
    sentido: dato(formulario, 'sentido'),
    peso: dato(formulario, 'peso'),
  })
  if (!r.success) return { ok: false as const, error: r.error.issues[0]?.message ?? 'Revisa el objetivo.' }
  if (r.data.unidad === 'PORCENTAJE' && r.data.meta > 100) return { ok: false as const, error: 'Una meta en porcentaje va de 0 a 100.' }
  return { ok: true as const, valor: r.data }
}

function alDia(codigo: string) {
  revalidatePath('/rrhh/objetivos')
  revalidatePath(`/rrhh/objetivos?area=${codigo}`)
}

/** Registra una función del MOF o un objetivo del mes de un área. Mismo permiso que `rrhh_registrar_objetivo_area`. */
export async function registrarObjetivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.objetivos')) return { ok: false, error: SIN_PERMISO }

  const base = z
    .object({
      id: z.guid(),
      area_id: z.guid({ message: 'Vuelve a cargar la pantalla.' }),
      area_codigo: z.string().regex(/^[A-Z]{3}$/),
      tipo: z.enum(TIPOS_OBJETIVO, { message: 'Vuelve a cargar la pantalla.' }),
      descripcion,
      desde: z.string().regex(MES, 'Elige el mes desde el que rige.'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      area_id: dato(formulario, 'area_id'),
      area_codigo: dato(formulario, 'area_codigo'),
      tipo: dato(formulario, 'tipo'),
      descripcion: dato(formulario, 'descripcion'),
      desde: dato(formulario, 'desde'),
    })
  if (!base.success) return { ok: false, error: base.error.issues[0]?.message ?? 'Revisa lo escrito.' }
  const d = base.data
  const m = leerMedida(d.tipo, formulario)
  if (!m.ok) return { ok: false, error: m.error }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_registrar_objetivo_area', {
    p_id: d.id,
    p_area: d.area_id,
    p_tipo: d.tipo,
    p_descripcion: d.descripcion,
    p_indicador: m.valor?.indicador ?? null,
    p_meta: m.valor?.meta ?? null,
    p_unidad: m.valor?.unidad ?? null,
    p_sentido: m.valor?.sentido ?? null,
    p_peso: m.valor?.peso ?? null,
    p_desde: d.desde,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'No quedó registrado. Recarga la pantalla.' }

  alDia(d.area_codigo)
  return { ok: true, mensaje: d.tipo === 'OBJETIVO' ? 'Objetivo registrado.' : 'Función registrada.' }
}

/** Corrige el texto, el indicador, la meta o el peso. Mismo permiso que `rrhh_corregir_objetivo_area`. */
export async function corregirObjetivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.objetivos')) return { ok: false, error: SIN_PERMISO }

  const base = z
    .object({
      id: z.guid(),
      area_codigo: z.string().regex(/^[A-Z]{3}$/),
      tipo: z.enum(TIPOS_OBJETIVO, { message: 'Vuelve a cargar la pantalla.' }),
      descripcion,
    })
    .safeParse({
      id: dato(formulario, 'id'),
      area_codigo: dato(formulario, 'area_codigo'),
      tipo: dato(formulario, 'tipo'),
      descripcion: dato(formulario, 'descripcion'),
    })
  if (!base.success) return { ok: false, error: base.error.issues[0]?.message ?? 'Revisa lo escrito.' }
  const d = base.data
  const m = leerMedida(d.tipo, formulario)
  if (!m.ok) return { ok: false, error: m.error }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_corregir_objetivo_area', {
    p_id: d.id,
    p_descripcion: d.descripcion,
    p_indicador: m.valor?.indicador ?? null,
    p_meta: m.valor?.meta ?? null,
    p_unidad: m.valor?.unidad ?? null,
    p_sentido: m.valor?.sentido ?? null,
    p_peso: m.valor?.peso ?? null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'No se corrigió. Recarga la pantalla.' }

  alDia(d.area_codigo)
  return { ok: true, mensaje: 'Corregido.' }
}

/** Lo retira desde un mes, con motivo. Mismo permiso que `rrhh_retirar_objetivo_area`. */
export async function retirarObjetivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!editaComoRrhh(perfil, 'rrhh.objetivos')) return { ok: false, error: SIN_PERMISO }

  const analisis = z
    .object({
      id: z.guid(),
      area_codigo: z.string().regex(/^[A-Z]{3}$/),
      desde: z.string().regex(MES, 'Elige el mes desde el que deja de regir.'),
      motivo: z.string().min(10, 'Cuenta por qué se retira, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      area_codigo: dato(formulario, 'area_codigo'),
      desde: dato(formulario, 'desde'),
      motivo: dato(formulario, 'motivo'),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rrhh_retirar_objetivo_area', { p_id: d.id, p_desde: d.desde, p_motivo: d.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'No se retiró. Recarga la pantalla.' }

  alDia(d.area_codigo)
  return { ok: true, mensaje: 'Retirado. Queda en el historial con su motivo.' }
}
