import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Tablas } from '@/types/database'

export type ConceptoGastoGeneral = Pick<Tablas<'conceptos_gasto_general'>, 'codigo' | 'nombre' | 'grupo'>

/** Los conceptos activos, en el orden de la hoja RESUMEN de la empresa. */
export async function conceptosGastoGeneral(): Promise<ConceptoGastoGeneral[]> {
  const db = await createClient()
  const { data, error } = await db.from('conceptos_gasto_general')
    .select('codigo,nombre,grupo').eq('activo', true).order('orden')
  if (error) throw new Error(`No se pudieron leer los conceptos de gasto: ${error.message}`)
  return data ?? []
}

/** El bucket privado del comprobante de cada gasto del mes: la ruta es `{gasto}/{archivo}` (20261212130000). */
export const BUCKET_GASTOS_DEL_MES = 'gastos-del-mes'

/**
 * Los gastos del local y de operación de un mes, anulados incluidos: un gasto
 * anulado se queda a la vista con su motivo, no desaparece. Cada uno con el
 * enlace a su comprobante, si lo tiene (`url`), o la marca de que el archivo
 * no está (`faltaArchivo`).
 * Lectura: `costos.gastos_generales`, `costos.ver` o `tesoreria.gastos_del_mes`
 * (política `ver_gastos_generales_mes`).
 */
export async function gastosGeneralesDelMes(periodo: string) {
  const db = await createClient()
  const { data, error } = await db.from('gastos_generales_mes')
    .select('id,periodo,fecha_pago,concepto,descripcion,monto,moneda,reparto,tasa,estado,motivo_anulacion,anulado_en,creado_en,comprobante_ruta,comprobante_nombre,registrador:usuarios!gastos_generales_mes_registrado_por_fkey(nombres,apellidos),anulador:usuarios!gastos_generales_mes_anulado_por_fkey(nombres,apellidos)')
    .eq('periodo', periodo)
    .order('fecha_pago', { ascending: false, nullsFirst: false })
    .order('creado_en', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los gastos del mes: ${error.message}`)
  const filas = data ?? []
  const rutas = [...new Set(filas.flatMap((g) => (g.comprobante_ruta ? [g.comprobante_ruta] : [])))]
  const urls = new Map<string, string>()
  const faltan = new Set<string>()
  if (rutas.length > 0) {
    const firmados = await db.storage.from(BUCKET_GASTOS_DEL_MES).createSignedUrls(rutas, 600)
    // Sin enlace el gasto se lista igual; si falló la tanda entera no se sabe qué falta, y no se dice.
    if (firmados.error) console.error('No se pudieron firmar los comprobantes de los gastos del mes:', firmados.error.message)
    for (const e of firmados.data ?? []) {
      if (e.path && e.signedUrl) urls.set(e.path, e.signedUrl)
      else if (e.path && e.error) faltan.add(e.path)
    }
  }
  return filas.map((g) => ({
    ...g,
    url: g.comprobante_ruta ? (urls.get(g.comprobante_ruta) ?? null) : null,
    faltaArchivo: g.comprobante_ruta ? faltan.has(g.comprobante_ruta) : false,
  }))
}

export type GastoGeneral = Awaited<ReturnType<typeof gastosGeneralesDelMes>>[number]

/**
 * Lo pagado en un rango de días por el día del pago, sin los anulados: las
 * cifras de «Cuánto se va gastando» y el reporte. Los gastos de antes no tienen
 * día de pago (Administración los registraba por mes, hasta la migración
 * 20261212130000): con `conLosDeAntes` entran los de los meses del rango, que
 * sirve solo para un año o un mes; en una semana o un día no se sabe si caen.
 */
export async function gastosPagadosEntre(primerDia: string, ultimoDia: string, { conLosDeAntes = false } = {}) {
  const db = await createClient()
  const columnas = 'id,periodo,fecha_pago,concepto,descripcion,monto,moneda,comprobante_nombre,comprobante_ruta,creado_en,registrador:usuarios!gastos_generales_mes_registrado_por_fkey(nombres,apellidos)'
  const [pagados, deAntes] = await Promise.all([
    db.from('gastos_generales_mes').select(columnas)
      .eq('estado', 'ACTIVO').gte('fecha_pago', primerDia).lte('fecha_pago', ultimoDia)
      .order('fecha_pago').order('creado_en').limit(5000),
    conLosDeAntes
      ? db.from('gastos_generales_mes').select(columnas)
          .eq('estado', 'ACTIVO').is('fecha_pago', null).gte('periodo', primerDia).lte('periodo', ultimoDia)
          .order('periodo').order('creado_en').limit(5000)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (pagados.error) throw new Error(`No se pudieron leer los gastos pagados: ${pagados.error.message}`)
  if (deAntes.error) throw new Error(`No se pudieron leer los gastos de antes: ${deAntes.error.message}`)
  return [...(deAntes.data ?? []), ...(pagados.data ?? [])]
}

export type GastoPagado = Awaited<ReturnType<typeof gastosPagadosEntre>>[number]

/**
 * Entre qué unidades se reparten los gastos de un mes: sus horas y el porcentaje
 * de cada gasto que carga cada una. Exige `costos.gastos_generales` o `costos.ver`.
 */
export async function repartoDelMes(periodo: string) {
  const db = await createClient()
  const { data, error } = await db.rpc('gastos_del_mes_reparto', { p_periodo: periodo })
  if (error) throw new Error(`No se pudo leer el reparto del mes: ${error.message}`)
  return (data ?? []).flatMap((f) => (f.codigo ? [{ codigo: f.codigo, horas: Number(f.horas), parte: Number(f.parte) }] : []))
}

/**
 * El sueldo de la oficina de un mes (lo que RR. HH. registró como pagado), sumado y
 * sin cuántas personas son, y a cuántas de la oficina les faltan días pagados. Exige `costos.ver`,
 * `costos.gastos_generales` o `codigos_internos.ver`.
 */
export async function oficinaDelMes(periodo: string) {
  const db = await createClient()
  const { data, error } = await db.rpc('gastos_del_mes_oficina', { p_periodo: periodo })
  if (error) throw new Error(`No se pudo leer el sueldo de la oficina: ${error.message}`)
  const f = data?.[0]
  return { monto: Number(f?.monto ?? 0), sinPago: f?.sin_pago ?? 0 }
}

/**
 * Los meses (`YYYY-MM-01`) en que el código tuvo horas y a alguien de la oficina le
 * faltan días pagados: el cierre del costeo los espera (`cerrar_costeo_codigo`).
 * Exige `codigos_internos.ver`, `codigos_internos.cerrar` o `costos.ver`.
 */
export async function mesesSinPagosDeOficina(codigo: string): Promise<string[]> {
  const db = await createClient()
  const { data, error } = await db.rpc('meses_sin_pagos_oficina', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer qué meses esperan los pagos de la oficina: ${error.message}`)
  return (data ?? []).flatMap((f) => (f.periodo ? [f.periodo] : []))
}

/**
 * Los meses ya terminados (`YYYY-MM-01`, desde noviembre de 2026) en que el código
 * tuvo horas y la planilla de taller sigue sin cerrar: su ajuste no entró y el
 * cierre del costeo los espera (`cerrar_costeo_codigo`).
 */
export async function mesesSinPlanillaDeTaller(codigo: string): Promise<string[]> {
  const db = await createClient()
  const { data, error } = await db.rpc('meses_sin_planilla_taller', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer qué meses esperan la planilla de taller: ${error.message}`)
  return (data ?? []).flatMap((f) => (f.periodo ? [f.periodo] : []))
}
