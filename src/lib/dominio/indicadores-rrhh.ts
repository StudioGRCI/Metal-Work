/**
 * Los indicadores de tardanzas, permisos y faltas sin justificar, por área y
 * por persona (pedido 34 de Administración: «establecer indicadores por cada
 * área, persona y también figuras en el sistema del estado actual»).
 *
 * Solo cuenta: lo que es una tardanza lo decide la base (`rrhh_tardanzas_del_mes`),
 * un permiso es el que RR. HH. registró y no anuló, y una falta sin justificar
 * es la observación con ese motivo que no se anuló. Sin `server-only`: lo usa
 * la pantalla y su reporte, y se prueba suelto.
 */

export type PersonaDelIndicador = {
  id: string
  nombre: string
  cargo: string | null
  area: string | null
  activo: boolean
}

export type CuentaDelIndicador = {
  tardanzas: number
  minutos: number
  permisos: number
  horasDePermiso: number
  /** Las horas de permiso que la persona todavía no justificó ni se le descontaron. */
  horasPorJustificar: number
  faltas: number
}

export type IndicadorDePersona = PersonaDelIndicador & CuentaDelIndicador
export type IndicadorDeArea = CuentaDelIndicador & { area: string; personas: number; conAlguna: number }

export const SIN_AREA = 'Sin área'

const cero = (): CuentaDelIndicador => ({ tardanzas: 0, minutos: 0, permisos: 0, horasDePermiso: 0, horasPorJustificar: 0, faltas: 0 })

/** Si a la persona se le cuenta algo en el periodo. */
export function tieneAlgo(c: CuentaDelIndicador): boolean {
  return c.tardanzas > 0 || c.permisos > 0 || c.faltas > 0
}

/** Redondeo de horas a dos decimales, para no arrastrar 0.30000000000000004. */
const horas = (n: number) => Math.round(n * 100) / 100

/**
 * Junta lo del periodo por persona y por área. `personas` es todo el personal
 * (activo o de baja): quien tuvo algo en el periodo sale aunque ya no esté; el
 * área de cada uno es la de su ficha de hoy.
 */
export function calcularIndicadores(entrada: {
  personas: PersonaDelIndicador[]
  tardanzas: { trabajador_id: string; tardanzas: number; minutos: number }[]
  permisos: { trabajador_id: string; horas: number; por_justificar: number; anulado: boolean }[]
  faltas: { trabajador_id: string; anulada: boolean }[]
}): { porPersona: IndicadorDePersona[]; porArea: IndicadorDeArea[]; total: CuentaDelIndicador & { personas: number; conAlguna: number } } {
  const cuentas = new Map<string, CuentaDelIndicador>()
  const de = (id: string) => {
    let c = cuentas.get(id)
    if (!c) cuentas.set(id, (c = cero()))
    return c
  }
  for (const t of entrada.tardanzas) {
    if (t.tardanzas <= 0) continue
    const c = de(t.trabajador_id)
    c.tardanzas += t.tardanzas
    c.minutos += t.minutos
  }
  for (const p of entrada.permisos) {
    if (p.anulado) continue
    const c = de(p.trabajador_id)
    c.permisos += 1
    c.horasDePermiso = horas(c.horasDePermiso + p.horas)
    c.horasPorJustificar = horas(c.horasPorJustificar + p.por_justificar)
  }
  for (const f of entrada.faltas) {
    if (f.anulada) continue
    de(f.trabajador_id).faltas += 1
  }

  const conocidas = new Map(entrada.personas.map((p) => [p.id, p]))
  // Cuentan en el área quienes están activos hoy o tuvieron algo en el periodo.
  const enJuego = entrada.personas.filter((p) => p.activo || cuentas.has(p.id))
  for (const id of cuentas.keys()) {
    if (!conocidas.has(id)) enJuego.push({ id, nombre: 'Persona sin ficha a la vista', cargo: null, area: null, activo: false })
  }

  const porPersona: IndicadorDePersona[] = enJuego.map((p) => ({ ...p, ...(cuentas.get(p.id) ?? cero()) }))
  porPersona.sort(
    (a, b) =>
      b.faltas - a.faltas || b.tardanzas - a.tardanzas || b.minutos - a.minutos || b.permisos - a.permisos || a.nombre.localeCompare(b.nombre, 'es'),
  )

  const areas = new Map<string, IndicadorDeArea>()
  for (const p of porPersona) {
    const nombre = p.area ?? SIN_AREA
    let a = areas.get(nombre)
    if (!a) areas.set(nombre, (a = { ...cero(), area: nombre, personas: 0, conAlguna: 0 }))
    a.personas += 1
    if (tieneAlgo(p)) a.conAlguna += 1
    a.tardanzas += p.tardanzas
    a.minutos += p.minutos
    a.permisos += p.permisos
    a.horasDePermiso = horas(a.horasDePermiso + p.horasDePermiso)
    a.horasPorJustificar = horas(a.horasPorJustificar + p.horasPorJustificar)
    a.faltas += p.faltas
  }
  const porArea = [...areas.values()].sort(
    (a, b) => b.faltas - a.faltas || b.tardanzas - a.tardanzas || b.permisos - a.permisos || a.area.localeCompare(b.area, 'es'),
  )

  const total = { ...cero(), personas: 0, conAlguna: 0 }
  for (const a of porArea) {
    total.personas += a.personas
    total.conAlguna += a.conAlguna
    total.tardanzas += a.tardanzas
    total.minutos += a.minutos
    total.permisos += a.permisos
    total.horasDePermiso = horas(total.horasDePermiso + a.horasDePermiso)
    total.horasPorJustificar = horas(total.horasPorJustificar + a.horasPorJustificar)
    total.faltas += a.faltas
  }
  return { porPersona, porArea, total }
}

/** Los meses (`YYYY-MM`) de un periodo de indicadores: el mes pedido, o los del año hasta el mes de hoy. */
export function mesesDelPeriodo(periodo: { anio: string; mes: string }, hoy: string): string[] {
  if (periodo.mes) return [`${periodo.anio}-${periodo.mes}`]
  const tope = periodo.anio === hoy.slice(0, 4) ? Number(hoy.slice(5, 7)) : periodo.anio > hoy.slice(0, 4) ? 0 : 12
  return Array.from({ length: tope }, (_, i) => `${periodo.anio}-${String(i + 1).padStart(2, '0')}`)
}

/** El año desde el que hay asistencia en el sistema: antes no hay qué contar. */
export const ANIO_INICIAL_DE_INDICADORES = 2026

/**
 * El periodo de los indicadores que dice la URL («2026» o «2026-12»), o el mes
 * de hoy si no dice uno válido: ni antes de que hubiera asistencia ni después de hoy.
 */
export function periodoDeIndicadores(valor: unknown, hoy: string): { anio: string; mes: string; valor: string } {
  const m = typeof valor === 'string' ? /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(valor) : null
  const valido = m && Number(m[1]) >= ANIO_INICIAL_DE_INDICADORES && (m[2] ? `${m[1]}-${m[2]}` <= hoy.slice(0, 7) : m[1] <= hoy.slice(0, 4))
  if (!m || !valido) return { anio: hoy.slice(0, 4), mes: hoy.slice(5, 7), valor: hoy.slice(0, 7) }
  return { anio: m[1], mes: m[2] ?? '', valor: m[0] }
}

/** «Diciembre de 2026», o «Año 2026 (enero a diciembre)». */
export function etiquetaDelPeriodo(p: { anio: string; mes: string }, meses: string[]) {
  if (p.mes) {
    const t = nombreDelMes(p.mes)
    return `${t.charAt(0).toUpperCase()}${t.slice(1)} de ${p.anio}`
  }
  return `Año ${p.anio} (enero a ${meses.length ? nombreDelMes(meses[meses.length - 1].slice(5, 7)) : 'diciembre'})`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

/** «setiembre» para «09». */
export function nombreDelMes(mes: string) {
  return MESES[Number(mes) - 1] ?? mes
}

