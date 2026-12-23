import 'server-only'

import { BUCKET_RXH_PERSONAL, type PorSumar } from '@/lib/dominio/rxh-personal'
import { cobraEnEfectivo } from '@/lib/dominio/rrhh'
import { createClient } from '@/lib/supabase/server'

/*
 * El personal que emite recibo por honorarios (migración 20261214200000). La
 * ficha y los recibos los leen RR. HH. y Gerencia; Tesorería, por su política,
 * solo los recibos aprobados y sus pagos. El select es explícito.
 */

export type FichaRxh = {
  trabajador_id: string
  ruc: string
  monto_fijo: number
  frecuencia: string
  suspension_cuarta: boolean
  activo: boolean
  actualizado_en: string
}

const COLUMNAS_FICHA = 'trabajador_id, ruc, monto_fijo, frecuencia, suspension_cuarta, activo, actualizado_en'

export async function fichaRxh(trabajadorId: string): Promise<FichaRxh | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('trabajador_rxh').select(COLUMNAS_FICHA).eq('trabajador_id', trabajadorId).maybeSingle()
  if (error) throw new Error(`No se pudo leer la ficha del recibo por honorarios: ${error.message}`)
  return data
}

export type PersonaConRxh = FichaRxh & {
  nombres: string
  apellidos: string
  cargo: string | null
  /** El fin del periodo de su último recibo vigente: sugiere el siguiente. */
  ultimo_hasta: string | null
}

/**
 * Quienes están marcados en su ficha, para elegir a quién se le carga el
 * recibo. El nombre y el cargo llegan por `rxh_personal_quienes_emiten`, con el
 * mismo permiso que la ficha: Contabilidad, que carga el recibo que falta, no
 * lee la ficha del personal (migración 20261227700000).
 */
export async function personasConRxh(): Promise<PersonaConRxh[]> {
  const supabase = await createClient()
  const [fichas, nombres, ultimos] = await Promise.all([
    supabase.from('trabajador_rxh').select(COLUMNAS_FICHA).limit(1000),
    supabase.rpc('rxh_personal_quienes_emiten'),
    supabase.from('rxh_personal').select('trabajador_id, periodo_hasta').is('anulado_en', null).order('periodo_hasta', { ascending: false }).limit(1000),
  ])
  if (fichas.error) throw new Error(`No se pudo leer quiénes emiten recibo por honorarios: ${fichas.error.message}`)
  if (nombres.error) throw new Error(`No se pudieron leer los nombres de quienes emiten recibo por honorarios: ${nombres.error.message}`)
  if (ultimos.error) throw new Error(`No se pudieron leer los recibos por honorarios: ${ultimos.error.message}`)
  const ultimo = new Map<string, string>()
  for (const r of ultimos.data ?? []) if (!ultimo.has(r.trabajador_id)) ultimo.set(r.trabajador_id, r.periodo_hasta)
  const quien = new Map((nombres.data ?? []).map((n) => [n.trabajador_id, n]))
  return (fichas.data ?? [])
    .map((f) => {
      const t = quien.get(f.trabajador_id)
      return {
        ...f,
        monto_fijo: Number(f.monto_fijo),
        nombres: t?.nombres ?? '',
        apellidos: t?.apellidos ?? '',
        cargo: t?.cargo ?? null,
        ultimo_hasta: ultimo.get(f.trabajador_id) ?? null,
      }
    })
    .sort((a, b) => a.apellidos.localeCompare(b.apellidos, 'es') || a.nombres.localeCompare(b.nombres, 'es'))
}

/**
 * Lo que hay por sumar al recibo de cada persona que cobra así, del día más viejo al
 * más nuevo. Solo para quien carga recibos (`rrhh.personal` o `contabilidad.cargar_rxh`).
 */
export async function porSumarAlRecibo(): Promise<Map<string, PorSumar[]>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rxh_personal_por_sumar')
  if (error) throw new Error(`No se pudo leer lo que hay por sumar a los recibos por honorarios: ${error.message}`)
  const porPersona = new Map<string, PorSumar[]>()
  for (const f of data ?? []) {
    if (!f.trabajador_id || !f.fecha || !f.clave) continue
    const suyo: PorSumar = {
      concepto: f.concepto === 'TARDANZAS' || f.concepto === 'PERMISO' ? f.concepto : 'EXTRAS',
      fecha: f.fecha,
      horas: f.horas === null ? null : Number(f.horas),
      monto: f.monto === null ? null : Number(f.monto),
      detalle: f.detalle ?? '',
      clave: f.clave,
    }
    porPersona.set(f.trabajador_id, [...(porPersona.get(f.trabajador_id) ?? []), suyo])
  }
  return porPersona
}

export type PagoRxh = {
  id: string
  fecha_pago: string
  monto: number
  operacion: string | null
  anulado_en: string | null
  motivo_anulacion: string | null
  enlace: string | null
}

export type ReciboRxh = {
  id: string
  trabajador_id: string
  /** «APELLIDOS, NOMBRES», guardado al cargarlo: Tesorería no lee la ficha del personal. */
  nombre: string
  /** De la ficha; vacía para quien no la lee (Tesorería). */
  persona: {
    nombres: string
    apellidos: string
    cargo: string | null
    planilla: string | null
  }
  ruc: string
  numero: string
  fecha_emision: string
  periodo_desde: string
  periodo_hasta: string
  concepto: string | null
  monto_fijo: number
  monto_bruto: number
  retencion_porcentaje: number
  retencion_monto: number
  monto_neto: number
  estado: string
  observacion: string | null
  respuesta: string | null
  decidido_en: string | null
  creado_en: string
  /** Quién lo cargó: RR. HH., o Contabilidad cuando RR. HH. no lo hizo. Contabilidad lleva solo los suyos. */
  registrado_por: string
  /** «Contabilidad» o «RR. HH.», para decir quién contestó o anuló; `null` si no se pudo leer. */
  cargado_por: string | null
  anulado_en: string | null
  motivo_anulacion: string | null
  enlace: string | null
  pagos: PagoRxh[]
  /** El pago vigente, si lo hay. */
  pago: PagoRxh | null
  /**
   * Lo que quedó anotado que su monto suma: horas extras y lo devuelto en soles. Cada
   * cifra es cero para quien no la lee (las extras, solo RR. HH. y Gerencia; lo
   * devuelto, solo RR. HH.).
   */
  suma: { horas: number; devuelto: number }
}

const COLUMNAS_RECIBO =
  'id, trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, concepto, monto_fijo, monto_bruto,' +
  ' retencion_porcentaje, retencion_monto, monto_neto, estado, observacion, respuesta, decidido_en, creado_en,' +
  ' registrado_por, anulado_en, motivo_anulacion, archivo_ruta,' +
  ' cargo:usuarios!rxh_personal_registrado_por_fkey(rol:roles(codigo)),' +
  ' persona:trabajadores!rxh_personal_trabajador_id_fkey(nombres, apellidos, cargo, planilla),' +
  ' extras:horas_extras_decisiones!horas_extras_decisiones_rxh_personal_id_fkey(horas),' +
  ' devuelto:descuentos_del_pago!descuentos_del_pago_rxh_personal_id_fkey(monto),' +
  ' pagos:rxh_personal_pagos!rxh_personal_pagos_rxh_id_fkey(id, fecha_pago, monto, operacion, anulado_en, motivo_anulacion, voucher_ruta)'

type FilaRecibo = Omit<ReciboRxh, 'enlace' | 'pagos' | 'pago' | 'persona' | 'cargado_por' | 'suma'> & {
  archivo_ruta: string
  extras: { horas: number | string }[] | null
  devuelto: { monto: number | string }[] | null
  cargo: { rol: { codigo: string } | { codigo: string }[] | null } | { rol: { codigo: string } | { codigo: string }[] | null }[] | null
  persona: ReciboRxh['persona'] | ReciboRxh['persona'][] | null
  pagos: (Omit<PagoRxh, 'enlace'> & { voucher_ruta: string })[] | null
}

/**
 * Los recibos que la política deja ver, del periodo más reciente al más viejo.
 * Con `trabajadorId`, los de esa persona; con `desde` y `hasta`, los emitidos
 * esos días (el reporte).
 */
export async function recibosRxh(
  filtro: { trabajadorId?: string; desde?: string; hasta?: string; sinEnlaces?: boolean } = {},
): Promise<ReciboRxh[]> {
  const supabase = await createClient()
  const filas: FilaRecibo[] = []
  for (let desde = 0; ; desde += 1000) {
    let q = supabase.from('rxh_personal').select(COLUMNAS_RECIBO)
    if (filtro.trabajadorId) q = q.eq('trabajador_id', filtro.trabajadorId)
    if (filtro.desde) q = q.gte('fecha_emision', filtro.desde)
    if (filtro.hasta) q = q.lte('fecha_emision', filtro.hasta)
    const r = await q
      .order('periodo_desde', { ascending: false })
      .order('id')
      .range(desde, desde + 999)
    if (r.error) throw new Error(`No se pudieron leer los recibos por honorarios del personal: ${r.error.message}`)
    filas.push(...((r.data ?? []) as unknown as FilaRecibo[]))
    if ((r.data ?? []).length < 1000) break
  }
  const rutas = filas.flatMap((f) => [f.archivo_ruta, ...(f.pagos ?? []).map((p) => p.voucher_ruta)])
  // El reporte no abre archivos: no se firman.
  const enlaces = filtro.sinEnlaces ? ({} as Record<string, string>) : await enlacesDeArchivos(rutas)
  return filas.map(({ archivo_ruta, persona, pagos, cargo, extras, devuelto, ...r }) => {
    const u = Array.isArray(cargo) ? cargo[0] : cargo
    const rol = Array.isArray(u?.rol) ? u.rol[0] : u?.rol
    const lista = (pagos ?? [])
      .map(({ voucher_ruta, ...p }) => ({
        ...p,
        monto: Number(p.monto),
        enlace: enlaces[voucher_ruta] ?? null,
      }))
      .sort((a, b) => b.fecha_pago.localeCompare(a.fecha_pago))
    const p = Array.isArray(persona) ? persona[0] : persona
    return {
      ...r,
      // PostgREST da los numéricos como número; el banco local, como texto. Se suman en la pantalla y en el reporte.
      monto_fijo: Number(r.monto_fijo),
      monto_bruto: Number(r.monto_bruto),
      retencion_porcentaje: Number(r.retencion_porcentaje),
      retencion_monto: Number(r.retencion_monto),
      monto_neto: Number(r.monto_neto),
      persona: p ?? { nombres: '', apellidos: '', cargo: null, planilla: null },
      cargado_por: rol ? (rol.codigo === 'CONTABILIDAD' ? 'Contabilidad' : 'RR. HH.') : null,
      enlace: enlaces[archivo_ruta] ?? null,
      pagos: lista,
      pago: lista.find((x) => !x.anulado_en) ?? null,
      suma: {
        horas: (extras ?? []).reduce((n, x) => n + Number(x.horas), 0),
        // Guardado en negativo: es lo contrario de un descuento.
        devuelto: Math.round((devuelto ?? []).reduce((n, x) => n - Number(x.monto), 0) * 100) / 100,
      },
    }
  })
}

/** Con `tipo_cuenta = 'EFECTIVO'` se le paga en efectivo: sin banco ni número. */
export type CuentaParaElRxh = {
  banco: string | null
  tipo_cuenta: string
  numero_cuenta: string | null
  cci: string | null
}

/**
 * La cuenta de cada persona con un recibo aprobado por pagar: la lee Tesorería
 * por una función de la base, sin el atajo del administrador. Si no se puede
 * leer, `undefined`: la pantalla dice que no se pudo, no «sin cuenta».
 */
export async function cuentasParaLosRxh(): Promise<Map<string, CuentaParaElRxh> | undefined> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rxh_personal_cuentas_por_pagar')
  if (error) {
    console.error('No se pudieron leer las cuentas del personal con recibo por honorarios.', error.message)
    return undefined
  }
  const cuentas = new Map<string, CuentaParaElRxh>()
  for (const c of data ?? []) {
    const efectivo = cobraEnEfectivo(c.tipo_cuenta)
    if (!c.rxh_id || (!efectivo && (!c.banco || !c.numero_cuenta))) continue
    cuentas.set(c.rxh_id, {
      banco: c.banco,
      tipo_cuenta: c.tipo_cuenta ?? '',
      numero_cuenta: c.numero_cuenta,
      cci: c.cci,
    })
  }
  return cuentas
}

/** Enlaces temporales para abrir los recibos y los vouchers: el bucket es privado y la política decide quién. */
async function enlacesDeArchivos(rutas: string[]) {
  if (rutas.length === 0) return {} as Record<string, string>
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_RXH_PERSONAL).createSignedUrls(rutas, 3600)
  if (error || !data) return {} as Record<string, string>
  const enlaces: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

/** Cuántos recibos del personal están aprobados y sin pagar: la cifra de la pastilla de Tesorería. */
/** Cuántos recibos del personal esperan el pago; `null` si no se pudo contar. */
export async function rxhPorPagar(): Promise<number | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('rxh_personal')
    .select('id, pagos:rxh_personal_pagos!rxh_personal_pagos_rxh_id_fkey(anulado_en)')
    .eq('estado', 'APROBADO')
    .is('anulado_en', null)
    .limit(1000)
  if (error) {
    console.error('No se pudieron contar los recibos del personal por pagar:', error.message)
    return null
  }
  return (data ?? []).filter((r) => !([] as { anulado_en: string | null }[]).concat((r.pagos ?? []) as never).some((p) => !p.anulado_en)).length
}
