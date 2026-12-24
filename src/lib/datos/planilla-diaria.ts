import 'server-only'

import { unaVez } from '@/lib/datos/una-vez'
import { BUCKET_PLANILLA_DIARIA, REGLA_DE_LEY, comoQuedaronLasExtras, porQueSinTaller, type ConceptoPlanilla, type ReglaHorasExtras, type SinTaller } from '@/lib/dominio/planilla-diaria'
import { createClient } from '@/lib/supabase/server'

type Uno<T> = T | T[] | null
/** Una relación 1 a 1 llega como objeto; si llegara como lista, se toma la primera. */
function unico<T>(valor: Uno<T>): T | null {
  return Array.isArray(valor) ? (valor[0] ?? null) : valor
}

/** La regla de las horas extras. Si no se puede leer, la de ley. */
export async function reglaHorasExtras(): Promise<ReglaHorasExtras & { actualizado_en: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('rrhh_regla_horas_extras')
    .select('horas_tramo1, recargo_tramo1, recargo_tramo2, actualizado_en')
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la regla de las horas extras: ${error.message}`)
  if (!data) return { ...REGLA_DE_LEY, actualizado_en: null }
  return {
    horas_tramo1: Number(data.horas_tramo1),
    recargo_tramo1: Number(data.recargo_tramo1),
    recargo_tramo2: Number(data.recargo_tramo2),
    actualizado_en: data.actualizado_en,
  }
}

/**
 * Un día de una persona que va a entrar a la próxima planilla. `PERMISO`: las
 * horas de un permiso que se justificó con extras reservadas, que se pagan a la
 * hora ordinaria (migración 20261026200000). `DESCANSO`: un domingo o feriado,
 * que completa el mes de quien fue esa semana (migración 20270107140000).
 */
export type DiaPorEnviar = {
  fecha: string
  concepto: ConceptoPlanilla
  horas: number
  tramo1: number
  tramo2: number
  /** Por qué ese día no hubo taller, si no lo hubo. */
  sin_taller: SinTaller | null
  /** El recargo, en %, de las horas trabajadas ese día sin taller, con la regla que rige: 0 si hubo taller. */
  recargo: number
}

/** Lo que va a entrar a la próxima planilla, por persona. Sin remuneración, la persona espera. */
export type PersonaPorEnviar = {
  trabajador_id: string
  nombre: string
  cargo: string | null
  remuneracion: number | null
  dias: DiaPorEnviar[]
}

/** Lo validado que falta pagar. Solo RR. HH. (`planilla_diaria.preparar`). */
export async function planillaPorEnviar(): Promise<PersonaPorEnviar[]> {
  const { data, error } = await unaVez('planilla_diaria_por_enviar')
  if (error) throw new Error(`No se pudo leer lo que falta pagar: ${error.message}`)
  const porPersona = new Map<string, PersonaPorEnviar>()
  const sinTaller = await diasSinTaller((data ?? []).flatMap((f) => (f.fecha && f.dia_de_descanso ? [f.fecha] : [])))
  for (const f of data ?? []) {
    if (!f.trabajador_id || !f.fecha) continue
    const persona = porPersona.get(f.trabajador_id) ?? {
      trabajador_id: f.trabajador_id,
      nombre: f.nombre ?? 'Persona',
      cargo: f.cargo,
      remuneracion: f.remuneracion_mensual === null ? null : Number(f.remuneracion_mensual),
      dias: [],
    }
    persona.dias.push({
      fecha: f.fecha,
      concepto: conceptoDe(f.concepto),
      horas: Number(f.horas),
      tramo1: Number(f.horas_tramo1 ?? 0),
      tramo2: Number(f.horas_tramo2 ?? 0),
      ...sinTaller(f.fecha),
    })
    porPersona.set(f.trabajador_id, persona)
  }
  return [...porPersona.values()]
}

/** Quien cobra con recibo por honorarios y tiene horas validadas, o domingos y feriados, que ningún recibo cubre todavía. */
export type FueraPorRecibo = { trabajador_id: string; nombre: string; horas: number; desde: string; hasta: string }

/**
 * A quién deja fuera la planilla porque cobra con recibo por honorarios, sin
 * contar sus horas extras: esas las suma el recibo que se cargue (migración
 * 20270107140000). Solo RR. HH. (`planilla_diaria.preparar`).
 */
export async function fueraDeLaPlanillaPorRecibo(): Promise<FueraPorRecibo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('planilla_diaria_fuera_por_recibo')
  if (error) throw new Error(`No se pudo leer quién queda fuera de la planilla: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.trabajador_id && f.desde && f.hasta
      ? [{ trabajador_id: f.trabajador_id, nombre: f.nombre ?? 'Persona', horas: Number(f.horas), desde: f.desde, hasta: f.hasta }]
      : [],
  )
}

function conceptoDe(valor: string | null): ConceptoPlanilla {
  return valor === 'EXTRAS' || valor === 'PERMISO' || valor === 'DESCANSO' ? valor : 'ORDINARIAS'
}

/** Una planilla en la lista, con lo justo para saber en qué va. */
export type PlanillaListada = {
  id: string
  numero: string
  fecha: string
  personas: number
  total: number
  creado_en: string
  anulado_en: string | null
  motivo_anulacion: string | null
  gente: { pago_id: string | null; boleta_ruta: string | null; boleta_entregada_en: string | null; total: number }[]
}

/** Las planillas diarias, de la más reciente a la más vieja. Las ven RR. HH., Tesorería y Gerencia. */
export async function listarPlanillasDiarias(): Promise<PlanillaListada[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('planillas_diarias')
    .select(
      'id, numero, fecha, personas, total, creado_en, anulado_en, motivo_anulacion,' +
        ' gente:planilla_diaria_personas!planilla_diaria_personas_planilla_id_fkey(pago_id, boleta_ruta, boleta_entregada_en, total)',
    )
    .order('creado_en', { ascending: false })
    .limit(100)
  if (error) throw new Error(`No se pudieron leer las planillas diarias: ${error.message}`)
  type Persona = Omit<PlanillaListada['gente'][number], 'total'> & { total: number | string }
  type Fila = Omit<PlanillaListada, 'total' | 'gente'> & { total: number | string; gente: Persona[] | null }
  return ((data ?? []) as unknown as Fila[]).map((p) => ({
    ...p,
    total: Number(p.total),
    gente: (p.gente ?? []).map((g) => ({ ...g, total: Number(g.total ?? 0) })),
  }))
}

/** Un día de una persona en la planilla, con la hora y el recargo de ese momento. */
export type DetallePlanilla = {
  fecha: string
  concepto: ConceptoPlanilla
  horas: number
  horas_tramo1: number
  horas_tramo2: number
  valor_hora: number
  recargo_tramo1: number
  recargo_tramo2: number
  /** El recargo, en %, con que se pagaron las horas ordinarias de un domingo o feriado; el de las extras va en sus tramos. */
  recargo_descanso: number
  monto: number
  /** Por qué ese día no hubo taller, si no lo hubo. */
  sin_taller: SinTaller | null
}

/** La cuenta donde se le paga a la persona: solo para Tesorería y RR. HH. */
export type CuentaDePago = { banco: string | null; tipo_cuenta: string | null; numero_cuenta: string | null; cci: string | null }

export type PersonaPlanilla = {
  id: string
  trabajador_id: string
  nombre: string
  cargo: string | null
  horas_ordinarias: number
  horas_extras: number
  horas_permiso: number
  /** Los domingos y feriados que completan el mes: no son horas trabajadas. */
  horas_descanso: number
  monto_ordinarias: number
  monto_extras: number
  monto_permiso: number
  monto_descanso: number
  /** Lo restado por tardanzas y permisos (negativo si se devolvió): `total` ya va sin ello. */
  monto_descuentos: number
  total: number
  /** Cada cosa restada o devuelta, con su motivo. */
  descuentos: DescuentoDePlanilla[]
  pago_id: string | null
  boleta_ruta: string | null
  boleta_subida_en: string | null
  boleta_entregada_en: string | null
  boleta_enlace: string | null
  detalle: DetallePlanilla[]
  cuenta: CuentaDePago | null
}

export type DescuentoDePlanilla = { concepto: 'TARDANZAS' | 'PERMISO'; fecha: string; horas: number | null; monto: number; detalle: string }

export type PagoPlanilla = {
  id: string
  fecha_pago: string
  operacion: string | null
  comprobante_ruta: string
  comprobante_mime: string
  creado_en: string
  anulado_en: string | null
  motivo_anulacion: string | null
  enlace: string | null
}

export type PlanillaDetalle = Omit<PlanillaListada, 'gente'> & {
  gente: PersonaPlanilla[]
  pagos: PagoPlanilla[]
  /** Se pidieron las cuentas y la base no las dio: no es «sin cuenta», es que no se sabe. */
  cuentasSinLeer: boolean
}

/**
 * Una planilla con su gente, sus días, sus pagos y los enlaces para abrir los
 * comprobantes y las boletas. `conCuentas`: quien mira paga o arma la planilla
 * y ve la cuenta de cada persona (la base vuelve a decidirlo).
 */
export async function planillaDiaria(id: string, conCuentas: boolean): Promise<PlanillaDetalle | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('planillas_diarias')
    .select(
      'id, numero, fecha, personas, total, creado_en, anulado_en, motivo_anulacion,' +
        ' gente:planilla_diaria_personas!planilla_diaria_personas_planilla_id_fkey(id, trabajador_id, nombre, cargo, horas_ordinarias,' +
        ' horas_extras, horas_permiso, horas_descanso, monto_ordinarias, monto_extras, monto_permiso, monto_descanso, monto_descuentos,' +
        ' total, pago_id, boleta_ruta,' +
        ' boleta_subida_en, boleta_entregada_en,' +
        ' descuentos:descuentos_del_pago!descuentos_del_pago_planilla_persona_id_fkey(concepto, fecha, horas, monto, detalle),' +
        ' detalle:planilla_diaria_detalle!planilla_diaria_detalle_persona_id_fkey(fecha, concepto, horas, horas_tramo1, horas_tramo2,' +
        ' valor_hora, recargo_tramo1, recargo_tramo2, recargo_descanso, monto)),' +
        ' pagos:planilla_diaria_pagos!planilla_diaria_pagos_planilla_id_fkey(id, fecha_pago, operacion, comprobante_ruta, comprobante_mime,' +
        ' creado_en, anulado_en, motivo_anulacion)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la planilla diaria: ${error.message}`)
  if (!data) return null

  type Num = number | string
  type FilaDetalle = { [K in Exclude<keyof DetallePlanilla, 'sin_taller'>]: K extends 'fecha' | 'concepto' ? DetallePlanilla[K] : Num }
  type Montos =
    | 'horas_ordinarias'
    | 'horas_extras'
    | 'horas_permiso'
    | 'horas_descanso'
    | 'monto_ordinarias'
    | 'monto_extras'
    | 'monto_permiso'
    | 'monto_descanso'
    | 'monto_descuentos'
    | 'total'
  type FilaPersona = Omit<PersonaPlanilla, Montos | 'detalle' | 'descuentos' | 'cuenta' | 'boleta_enlace'> & { [K in Montos]: Num } & {
    detalle: FilaDetalle[] | null
    descuentos: { concepto: string; fecha: string; horas: Num | null; monto: Num; detalle: string }[] | null
  }
  const fila = data as unknown as Omit<PlanillaListada, 'total' | 'gente'> & {
    total: Num
    gente: FilaPersona[] | null
    pagos: Omit<PagoPlanilla, 'enlace'>[] | null
  }

  const pagos = [...(fila.pagos ?? [])].sort((a, b) => a.creado_en.localeCompare(b.creado_en))
  const rutas = [...pagos.map((p) => p.comprobante_ruta), ...(fila.gente ?? []).flatMap((p) => (p.boleta_ruta ? [p.boleta_ruta] : []))]
  const [enlaces, cuentas, sinTaller] = await Promise.all([
    enlacesDeArchivos(rutas),
    conCuentas && !fila.anulado_en ? cuentasDePlanilla(id) : Promise.resolve(null),
    diasSinTaller((fila.gente ?? []).flatMap((p) => (p.detalle ?? []).map((d) => d.fecha))),
  ])

  return {
    ...fila,
    total: Number(fila.total),
    cuentasSinLeer: cuentas === undefined,
    gente: [...(fila.gente ?? [])]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map((p) => ({
        ...p,
        horas_ordinarias: Number(p.horas_ordinarias),
        horas_extras: Number(p.horas_extras),
        horas_permiso: Number(p.horas_permiso),
        horas_descanso: Number(p.horas_descanso),
        monto_ordinarias: Number(p.monto_ordinarias),
        monto_extras: Number(p.monto_extras),
        monto_permiso: Number(p.monto_permiso),
        monto_descanso: Number(p.monto_descanso),
        monto_descuentos: Number(p.monto_descuentos),
        total: Number(p.total),
        descuentos: [...(p.descuentos ?? [])]
          .map((d) => ({
            concepto: d.concepto === 'PERMISO' ? ('PERMISO' as const) : ('TARDANZAS' as const),
            fecha: d.fecha,
            horas: d.horas === null ? null : Number(d.horas),
            monto: Number(d.monto),
            detalle: d.detalle,
          }))
          .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.concepto.localeCompare(b.concepto)),
        boleta_enlace: p.boleta_ruta ? (enlaces[p.boleta_ruta] ?? null) : null,
        detalle: [...(p.detalle ?? [])]
          .map((d) => ({
            fecha: d.fecha,
            concepto: d.concepto,
            horas: Number(d.horas),
            horas_tramo1: Number(d.horas_tramo1),
            horas_tramo2: Number(d.horas_tramo2),
            valor_hora: Number(d.valor_hora),
            recargo_tramo1: Number(d.recargo_tramo1),
            recargo_tramo2: Number(d.recargo_tramo2),
            recargo_descanso: Number(d.recargo_descanso),
            monto: Number(d.monto),
            sin_taller: sinTaller(d.fecha).sin_taller,
          }))
          .sort((a, b) => a.fecha.localeCompare(b.fecha) || b.concepto.localeCompare(a.concepto)),
        cuenta: cuentas?.get(p.id) ?? null,
      })),
    pagos: pagos.map((p) => ({ ...p, enlace: enlaces[p.comprobante_ruta] ?? null })),
  }
}

/**
 * Por qué un día no hubo taller (`null` si lo hubo) y el recargo de las horas
 * trabajadas ese día con la regla que rige, para decirlo junto a esas horas.
 */
async function diasSinTaller(fechas: string[]): Promise<(dia: string) => { sin_taller: SinTaller | null; recargo: number }> {
  const conTaller = { sin_taller: null, recargo: 0 }
  if (fechas.length === 0) return () => conTaller
  const enOrden = [...fechas].sort()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dias_sin_taller', { p_desde: enOrden[0], p_hasta: enOrden[enOrden.length - 1] })
  if (error) throw new Error(`No se pudieron leer los días sin taller: ${error.message}`)
  const dias = new Map(
    (data ?? []).flatMap((f) =>
      f.fecha ? [[f.fecha, { sin_taller: porQueSinTaller(f.fecha, f.feriado === true), recargo: Number(f.recargo ?? 0) }] as const] : [],
    ),
  )
  return (dia) => dias.get(dia) ?? conTaller
}

/**
 * La cuenta de cada persona de la planilla, por su renglón. La base la da solo a
 * quien paga o arma la planilla. Si no la da (un error, un permiso que cambió),
 * devuelve `undefined`: la planilla igual se lee, pero la pantalla dice que no
 * se pudo leer la cuenta, no «sin cuenta», que mandaría a pedirla a RR. HH.
 */
async function cuentasDePlanilla(id: string): Promise<Map<string, CuentaDePago> | undefined> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('planilla_diaria_cuentas', { p_planilla_id: id })
  if (error || !data) {
    console.error('[planilla diaria] no se pudieron leer las cuentas:', error?.message ?? 'sin datos')
    return undefined
  }
  return new Map(
    data.flatMap((c) =>
      c.persona_id ? [[c.persona_id, { banco: c.banco, tipo_cuenta: c.tipo_cuenta, numero_cuenta: c.numero_cuenta, cci: c.cci }] as const] : [],
    ),
  )
}

/** Enlaces temporales para abrir comprobantes y boletas: el bucket es privado y la política decide quién. */
async function enlacesDeArchivos(rutas: string[]) {
  if (rutas.length === 0) return {} as Record<string, string>
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_PLANILLA_DIARIA).createSignedUrls(rutas, 3600)
  if (error || !data) return {} as Record<string, string>
  const enlaces: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

/** Las horas extras de un día que RR. HH. todavía no decidió. */
export type ExtrasPorDecidir = {
  trabajador_id: string
  nombre: string
  cargo: string | null
  fecha: string
  horas_del_dia: number
  extras: number
  por_decidir: number
  tramo1: number
  tramo2: number
  /** Solo para RR. HH.; para Gerencia llega `null`. */
  remuneracion: number | null
  /** Cobra con recibo por honorarios: sus extras no se pagan en la planilla (migración 20270107100000). */
  cobra_con_recibo: boolean
  /** El recargo, en %, de las horas de ese día si fue domingo o feriado: 0 si hubo taller. */
  recargo_del_dia: number
}

export async function horasExtrasPorDecidir(): Promise<ExtrasPorDecidir[]> {
  const { data, error } = await unaVez('horas_extras_por_decidir')
  if (error) throw new Error(`No se pudieron leer las horas extras: ${error.message}`)
  const sinTaller = await diasSinTaller((data ?? []).flatMap((f) => (f.fecha ? [f.fecha] : [])))
  return (data ?? []).flatMap((f) =>
    f.trabajador_id && f.fecha
      ? [
          {
            trabajador_id: f.trabajador_id,
            nombre: f.nombre ?? 'Persona',
            cargo: f.cargo,
            fecha: f.fecha,
            horas_del_dia: Number(f.horas_del_dia),
            extras: Number(f.extras),
            por_decidir: Number(f.por_decidir),
            tramo1: Number(f.horas_tramo1),
            tramo2: Number(f.horas_tramo2),
            remuneracion: f.remuneracion_mensual === null ? null : Number(f.remuneracion_mensual),
            cobra_con_recibo: f.cobra_con_recibo === true,
            recargo_del_dia: sinTaller(f.fecha).recargo,
          },
        ]
      : [],
  )
}

/**
 * Cómo quedó cada jornada decidida, para la fila que se queda en su sitio (`ListaQueSeDecide`).
 * Aparte de «Lo decidido», que trae las 150 de fecha más nueva: la jornada atrasada que se
 * acaba de decidir quedaba fuera, y la fila no decía que sus horas habían cambiado.
 */
export async function extrasYaDecididas() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('horas_extras_decisiones')
    .select('trabajador_id, fecha, horas, horas_tramo1, horas_tramo2, decision, creado_en, anulado_en')
    .order('creado_en', { ascending: false })
    .limit(1000)
  if (error) throw new Error(`No se pudo leer cómo quedaron las horas extras decididas: ${error.message}`)
  return comoQuedaronLasExtras(
    (data ?? []).map((d) => ({ ...d, horas: Number(d.horas), horas_tramo1: Number(d.horas_tramo1), horas_tramo2: Number(d.horas_tramo2) })),
  )
}

/** El saldo de horas reservadas de cada persona que alguna vez tuvo. */
export type SaldoDeHoras = { trabajador_id: string; nombre: string; cargo: string | null; reservadas: number; usadas: number; saldo: number }

export async function saldoDeHoras(): Promise<SaldoDeHoras[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('saldo_horas_por_persona')
  if (error) throw new Error(`No se pudo leer el saldo de horas: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.trabajador_id
      ? [
          {
            trabajador_id: f.trabajador_id,
            nombre: f.nombre ?? 'Persona',
            cargo: f.cargo,
            reservadas: Number(f.reservadas),
            usadas: Number(f.usadas),
            saldo: Number(f.saldo),
          },
        ]
      : [],
  )
}

/** Lo que RR. HH. decidió con las extras de un día, y en qué planilla entraron las pagadas. */
export type DecisionExtras = {
  id: string
  trabajador_id: string
  fecha: string
  horas: number
  horas_tramo1: number
  horas_tramo2: number
  decision: 'PAGAR' | 'RESERVAR'
  creado_en: string
  anulado_en: string | null
  motivo_anulacion: string | null
  nombre: string
  planilla: { id: string; numero: string } | null
  /** El recibo por honorarios que dice que las suma. Si se anuló, esas horas volvieron a esperar. */
  recibo: { numero: string; anulado: boolean } | null
}

/** Las últimas decisiones, de la más reciente a la más vieja. */
export async function decisionesHorasExtras(): Promise<DecisionExtras[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('horas_extras_decisiones')
    .select(
      'id, trabajador_id, fecha, horas, horas_tramo1, horas_tramo2, decision, creado_en, anulado_en, motivo_anulacion,' +
        ' trabajador:trabajadores(nombres, apellidos),' +
        ' recibo:rxh_personal!horas_extras_decisiones_rxh_personal_id_fkey(numero, anulado_en),' +
        ' detalle:planilla_diaria_detalle!planilla_diaria_detalle_decision_id_fkey(persona:planilla_diaria_personas!planilla_diaria_detalle_persona_id_fkey(' +
        'planilla:planillas_diarias!planilla_diaria_personas_planilla_id_fkey(id, numero, anulado_en)))',
    )
    .order('fecha', { ascending: false })
    .order('creado_en', { ascending: false })
    .limit(150)
  if (error) throw new Error(`No se pudieron leer las decisiones de horas extras: ${error.message}`)
  type Planilla = { id: string; numero: string; anulado_en: string | null }
  type Fila = Omit<DecisionExtras, 'horas' | 'horas_tramo1' | 'horas_tramo2' | 'nombre' | 'planilla' | 'recibo'> & {
    horas: number | string
    horas_tramo1: number | string
    horas_tramo2: number | string
    trabajador: Uno<{ nombres: string; apellidos: string }>
    recibo: Uno<{ numero: string; anulado_en: string | null }>
    detalle: { persona: Uno<{ planilla: Uno<Planilla> }> }[] | null
  }
  return ((data ?? []) as unknown as Fila[]).map(({ trabajador, detalle, recibo, ...f }) => {
    const t = unico(trabajador)
    const r = unico(recibo)
    const vigente = (detalle ?? []).map((d) => unico(unico(d.persona)?.planilla ?? null)).find((p) => p && !p.anulado_en) ?? null
    return {
      ...f,
      horas: Number(f.horas),
      horas_tramo1: Number(f.horas_tramo1),
      horas_tramo2: Number(f.horas_tramo2),
      nombre: t ? `${t.apellidos}, ${t.nombres}` : 'Persona',
      planilla: vigente ? { id: vigente.id, numero: vigente.numero } : null,
      recibo: r ? { numero: r.numero, anulado: r.anulado_en !== null } : null,
    }
  })
}

/** Las horas del saldo que se usaron (un permiso, un descanso). */
export type UsoDelSaldo = {
  id: string
  fecha: string
  horas: number
  motivo: string
  anulado_en: string | null
  motivo_anulacion: string | null
  nombre: string
}

export async function usosDelSaldo(): Promise<UsoDelSaldo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('horas_compensadas')
    .select('id, fecha, horas, motivo, anulado_en, motivo_anulacion, trabajador:trabajadores(nombres, apellidos)')
    .order('fecha', { ascending: false })
    .order('creado_en', { ascending: false })
    .limit(100)
  if (error) throw new Error(`No se pudo leer el uso del saldo de horas: ${error.message}`)
  type Fila = Omit<UsoDelSaldo, 'horas' | 'nombre'> & { horas: number | string; trabajador: Uno<{ nombres: string; apellidos: string }> }
  return ((data ?? []) as unknown as Fila[]).map(({ trabajador, ...f }) => {
    const t = unico(trabajador)
    return { ...f, horas: Number(f.horas), nombre: t ? `${t.apellidos}, ${t.nombres}` : 'Persona' }
  })
}
