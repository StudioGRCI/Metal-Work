import 'server-only'

import { listarPermisos, listarTrabajadores, rangoDelMes, resumenTardanzas } from '@/lib/datos/rrhh'
import { calcularIndicadores, mesesDelPeriodo, type PersonaDelIndicador } from '@/lib/dominio/indicadores-rrhh'
import { createClient } from '@/lib/supabase/server'

/**
 * Los indicadores de tardanzas, permisos y faltas sin justificar de un mes o
 * de un año (pedido 34 de Administración). Lee lo mismo que ven las pantallas
 * de Tardanzas, Permisos y Observaciones, con el permiso de quien mira
 * (`asistencia.ver` o `rrhh.personal`): no calcula nada que la base no diga.
 *
 * Un año son doce meses de tardanzas y permisos, porque la base los da por mes
 * (`rrhh_tardanzas_del_mes`, `rrhh_permisos_con_estado`); las faltas se leen de
 * una vez, por fecha.
 */
export async function indicadoresDelPeriodo(periodo: { anio: string; mes: string }, hoy: string) {
  const meses = mesesDelPeriodo(periodo, hoy)
  const [personal, tardanzas, permisos, faltas] = await Promise.all([
    listarTrabajadores('todos'),
    Promise.all(meses.map((m) => resumenTardanzas(m))),
    Promise.all(meses.map((m) => listarPermisos(m))),
    meses.length ? faltasSinJustificar(meses[0], meses[meses.length - 1]) : Promise.resolve([]),
  ])
  const personas: PersonaDelIndicador[] = personal.map((t) => ({
    id: t.id,
    nombre: `${t.apellidos}, ${t.nombres}`,
    cargo: t.cargo,
    area: t.area?.nombre ?? null,
    activo: t.activo,
  }))
  // Mes a mes, para ver el año de un vistazo.
  const porMes = meses.map((mes, i) => ({
    mes,
    tardanzas: tardanzas[i].reduce((n, t) => n + t.tardanzas, 0),
    permisos: permisos[i].filter((p) => p.anulado_en === null).length,
    faltas: faltas.filter((f) => !f.anulada && f.fecha.startsWith(mes)).length,
  }))
  return {
    meses,
    porMes,
    ...calcularIndicadores({
      personas,
      tardanzas: tardanzas.flat().map((t) => ({ trabajador_id: t.trabajador.id, tardanzas: t.tardanzas, minutos: t.minutos })),
      permisos: permisos.flat().map((p) => ({ trabajador_id: p.trabajador_id, horas: p.horas, por_justificar: p.por_justificar, anulado: p.anulado_en !== null })),
      faltas,
    }),
  }
}

/** Las faltas sin justificar (observaciones con ese motivo) entre dos meses `YYYY-MM`, incluidos. */
async function faltasSinJustificar(desdeMes: string, hastaMes: string): Promise<{ trabajador_id: string; fecha: string; anulada: boolean }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('observaciones_personal')
    .select('trabajador_id, fecha, anulado_en')
    .eq('motivo', 'FALTA_INJUSTIFICADA')
    .gte('fecha', rangoDelMes(desdeMes).desde)
    .lt('fecha', rangoDelMes(hastaMes).hasta)
    .limit(10000)
  if (error) throw new Error(`No se pudieron leer las faltas: ${error.message}`)
  return (data ?? []).map((f) => ({ trabajador_id: f.trabajador_id, fecha: f.fecha, anulada: f.anulado_en !== null }))
}
