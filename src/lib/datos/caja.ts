import 'server-only'

import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { CAJA_NO_SE_MOVIO, CAJA_SIN_LEER, DIAS_DE_LO_ANOTADO, monedaDeCuenta, tipoPropioDelOrigen, type CuentaParaPagar, type TipoDeLaCaja } from '@/lib/dominio/caja'
import type { CodigoParaElegir } from '@/lib/dominio/codigos-internos'
import { fecha as textoFecha, hoyLima, sumarDias, type CodigoMoneda } from '@/lib/format'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'

/*
 * La caja diaria de Tesorería (migración 20261017200000). Todo sale de las
 * funciones de la base, que corren con los permisos de quien mira: sin
 * `tesoreria.caja` devuelven vacío.
 */

/** Una cuenta en el día: su saldo al empezar y al terminar, lo que entró y salió, y su cierre. */
export type CuentaDelDia = {
  id: string
  nombre: string
  tipo: string
  banco: string | null
  moneda: string
  activa: boolean
  fecha_inicio: string
  /** El saldo con que se dio de alta: el del día `fecha_inicio`, antes de sus movimientos. */
  saldo_alta: number
  /** `null` antes de que la cuenta empiece. */
  saldo_inicial: number | null
  ingresos: number
  egresos: number
  saldo_final: number | null
  movimientos: number
  cierre_id: string | null
  saldo_banco: number | null
  diferencia: number | null
  observaciones: string | null
  cerrado_en: string | null
  cerrado_por: string | null
  ultimo_cierre: string | null
  /** El primer día con movimientos después del último cierre: lo que falta cerrar. */
  primer_dia_sin_cerrar: string | null
  /** Con algo registrado, aunque esté anulado, el saldo inicial ya no cambia. */
  con_movimientos: boolean
  /** La captura del aplicativo con su saldo inicial, en Storage; null si no la tiene (migración 20261020174500). */
  apertura_ruta: string | null
}

export type MovimientoDelDia = {
  id: string
  caja_id: string
  tipo: 'INGRESO' | 'EGRESO'
  monto: number
  descripcion: string
  codigo_interno: string | null
  operacion: string | null
  tipo_cambio: number | null
  origen: string
  origen_id: string | null
  /** La planilla del pago, si es de la planilla diaria: «se anula en» lleva a ella y no a la lista. */
  planilla_id: string | null
  /** La otra cuenta de una transferencia. */
  otra_cuenta: string | null
  registrado_por: string | null
  creado_en: string
  anulado_en: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

export type CierreReabierto = {
  id: string
  caja_id: string
  saldo_final: number
  saldo_banco: number
  cerrado_por: string | null
  creado_en: string
  anulado_por: string | null
  anulado_en: string
  motivo_anulacion: string | null
}

export type CajaDelDia = {
  cuentas: CuentaDelDia[]
  movimientos: MovimientoDelDia[]
  reabiertos: CierreReabierto[]
  /** El cambio de compra del día (o de los diez anteriores), para pasar los dólares a soles. */
  cambioCompra: number | null
  /** Los códigos internos para elegir en un egreso, con su unidad; `null` si no se pudieron leer. */
  codigos: CodigoParaElegir[] | null
}

const n = (v: number | null | undefined) => Number(v ?? 0)
const o = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v))

/** Con `conCodigos` falso (quien solo consulta, que no registra) no pide la lista de códigos para elegir: no la puede leer. */
export async function cajaDelDia(dia: string, { conCodigos = true }: { conCodigos?: boolean } = {}): Promise<CajaDelDia> {
  const supabase = await createClient()
  const [cuentas, movimientos, reabiertos, cambio, codigos, capturas] = await Promise.all([
    unaVez('caja_del_dia', { p_fecha: dia }),
    supabase.rpc('movimientos_caja_del_dia', { p_fecha: dia }),
    supabase.rpc('cierres_caja_reabiertos', { p_fecha: dia }),
    supabase.rpc('cambio_del_dia', { p_fecha: dia, p_operacion: 'COMPRA' }),
    conCodigos ? codigosParaElegir(supabase) : Promise.resolve([]),
    // `caja_del_dia` no la trae: cambiar lo que devuelve obligaría a borrarla y volver a crearla.
    supabase.from('cajas').select('id, apertura_ruta').not('apertura_ruta', 'is', null),
  ])
  if (cuentas.error) throw new Error(`No se pudo leer la caja del día: ${cuentas.error.message}`)
  if (movimientos.error) throw new Error(`No se pudieron leer los movimientos del día: ${movimientos.error.message}`)
  if (reabiertos.error) throw new Error(`No se pudieron leer los cierres del día: ${reabiertos.error.message}`)
  if (cambio.error) throw new Error(`No se pudo leer el tipo de cambio: ${cambio.error.message}`)
  if (capturas.error) throw new Error(`No se pudo leer qué cuentas tienen la captura de su saldo: ${capturas.error.message}`)
  const capturaDe = new Map((capturas.data ?? []).map((c) => [c.id, c.apertura_ruta]))

  // La planilla de cada pago de la planilla diaria. Si no se puede leer, el
  // enlace lleva a la lista de planillas: no dice nada falso, solo es más largo.
  const pagosPlanilla = (movimientos.data ?? []).flatMap((m) => (m.origen === 'PAGO_PLANILLA_DIARIA' && m.origen_id ? [m.origen_id] : []))
  const planillaDe = new Map<string, string>()
  if (pagosPlanilla.length > 0) {
    const { data, error } = await supabase.from('planilla_diaria_pagos').select('id, planilla_id').in('id', pagosPlanilla)
    if (error) console.error(`No se pudieron leer las planillas de los pagos de la caja: ${error.message}`)
    for (const g of data ?? []) planillaDe.set(g.id, g.planilla_id)
  }

  return {
    cuentas: (cuentas.data ?? []).flatMap((c) =>
      c.caja_id
        ? [
            {
              id: c.caja_id,
              nombre: c.nombre ?? '',
              tipo: c.tipo ?? 'BANCO',
              banco: c.banco,
              moneda: c.moneda ?? 'PEN',
              activa: c.activa ?? true,
              fecha_inicio: c.fecha_inicio ?? dia,
              saldo_alta: n(c.saldo_alta),
              saldo_inicial: o(c.saldo_inicial),
              ingresos: n(c.ingresos),
              egresos: n(c.egresos),
              saldo_final: o(c.saldo_final),
              movimientos: n(c.movimientos),
              cierre_id: c.cierre_id,
              saldo_banco: o(c.saldo_banco),
              diferencia: o(c.diferencia),
              observaciones: c.observaciones,
              cerrado_en: c.cerrado_en,
              cerrado_por: c.cerrado_por,
              ultimo_cierre: c.ultimo_cierre,
              primer_dia_sin_cerrar: c.primer_dia_sin_cerrar,
              con_movimientos: c.con_movimientos ?? false,
              apertura_ruta: capturaDe.get(c.caja_id) ?? null,
            },
          ]
        : [],
    ),
    movimientos: (movimientos.data ?? []).flatMap((m) =>
      m.id && m.caja_id
        ? [
            {
              id: m.id,
              caja_id: m.caja_id,
              tipo: m.tipo === 'INGRESO' ? ('INGRESO' as const) : ('EGRESO' as const),
              monto: n(m.monto),
              descripcion: m.descripcion ?? '',
              codigo_interno: m.codigo_interno,
              operacion: m.operacion,
              tipo_cambio: o(m.tipo_cambio),
              origen: m.origen ?? 'MANUAL',
              origen_id: m.origen_id,
              planilla_id: (m.origen_id && planillaDe.get(m.origen_id)) ?? null,
              otra_cuenta: m.otra_cuenta,
              registrado_por: m.registrado_por,
              creado_en: m.creado_en ?? '',
              anulado_en: m.anulado_en,
              anulado_por: m.anulado_por,
              motivo_anulacion: m.motivo_anulacion,
            },
          ]
        : [],
    ),
    reabiertos: (reabiertos.data ?? []).flatMap((k) =>
      k.id && k.caja_id && k.anulado_en
        ? [
            {
              id: k.id,
              caja_id: k.caja_id,
              saldo_final: n(k.saldo_final),
              saldo_banco: n(k.saldo_banco),
              cerrado_por: k.cerrado_por,
              creado_en: k.creado_en ?? '',
              anulado_por: k.anulado_por,
              anulado_en: k.anulado_en,
              motivo_anulacion: k.motivo_anulacion,
            },
          ]
        : [],
    ),
    cambioCompra: o(cambio.data),
    codigos,
  }
}

/**
 * Las cuentas activas de la caja, en el orden de la caja diaria, para que
 * Tesorería elija de cuál salió un pago o a cuál entró un cobro (migración
 * 20261019100000). Sin `tesoreria.caja` sale vacía.
 */
export async function cuentasParaPagar(): Promise<CuentaParaPagar[]> {
  const supabase = await createClient()
  const hoy = hoyLima()
  const [{ data, error }, aMano] = await Promise.all([
    unaVez('caja_del_dia', { p_fecha: hoy }),
    supabase
      .from('movimientos_caja')
      .select('caja_id, tipo, monto, fecha, descripcion')
      .eq('origen', 'MANUAL')
      .is('anulado_en', null)
      .gte('fecha', sumarDias(hoy, -DIAS_DE_LO_ANOTADO))
      .order('fecha', { ascending: false })
      .limit(1000),
  ])
  if (error) throw new Error(`No se pudieron leer las cuentas de la caja: ${error.message}`)
  // Sin esto se paga igual, y la ventana dice que no se pudo leer (`a_mano: null`).
  if (aMano.error) console.error(`No se pudo leer lo anotado a mano en la caja: ${aMano.error.message}`)
  return (data ?? []).flatMap((c) =>
    c.caja_id && c.activa
      ? [
          {
            id: c.caja_id,
            nombre: c.nombre ?? '',
            tipo: c.tipo ?? 'BANCO',
            banco: c.banco,
            moneda: monedaDeCuenta(c.moneda),
            fecha_inicio: c.fecha_inicio ?? '',
            cerrada_hasta: c.ultimo_cierre,
            a_mano: aMano.error
              ? null
              : aMano.data
              .filter((m) => m.caja_id === c.caja_id)
              .map((m) => ({ tipo: m.tipo === 'INGRESO' ? 'INGRESO' : 'EGRESO', monto: Number(m.monto), fecha: m.fecha, descripcion: m.descripcion })),
          },
        ]
      : [],
  )
}

/**
 * La cuenta que movió un pago, un cobro o una devolución del sistema, cuánto
 * movió en su moneda y si ese movimiento ya se anuló. `extornado` es el día en
 * que se le dio la vuelta al anularlo, cuando su día ya estaba cerrado y no se
 * podía tocar (el extorno entra ese día, del otro tipo).
 */
export type CajaDelPago = { cuenta: string; anulado: boolean; extornado: string | null; monto: number; moneda: CodigoMoneda }

/**
 * La cuenta de la caja que movió cada pago o cobro (migración 20261019100000),
 * para decirlo en la línea del pago: ahí se ve aunque el documento quede
 * saldado y su botón desaparezca. Sin `tesoreria.caja` el RLS no deja ver
 * ningún movimiento, así que a quien no lleva la caja no se le pregunta.
 */
export async function cajaDeLosPagos(origen: string, ids: string[]): Promise<Map<string, CajaDelPago>> {
  const mapa = new Map<string, CajaDelPago>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  const filas = []
  // En tandas de 150, como `correccionesDe`: Cuentas por pagar trae cientos de pagos y la URL no se alarga sin fin.
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase
      .from('movimientos_caja')
      .select('origen_id, tipo, fecha, anulado_en, monto, caja:cajas!movimientos_caja_caja_id_fkey(nombre, moneda)')
      .eq('origen', origen)
      .in('origen_id', ids.slice(i, i + 150))
    if (error) throw new Error(`No se pudo leer la caja de los pagos: ${error.message}`)
    filas.push(...(data ?? []))
  }
  const propio = tipoPropioDelOrigen(origen)
  // Primero el movimiento del pago o del cobro: uno vigente manda sobre uno anulado.
  for (const m of filas) {
    if (!m.origen_id || m.tipo !== propio) continue
    const previo = mapa.get(m.origen_id)
    if (previo && !previo.anulado) continue
    mapa.set(m.origen_id, {
      cuenta: m.caja?.nombre ?? 'una cuenta',
      anulado: !!m.anulado_en,
      extornado: null,
      monto: Number(m.monto),
      moneda: monedaDeCuenta(m.caja?.moneda),
    })
  }
  // Después su extorno, si al anularlo su día ya estaba cerrado.
  for (const m of filas) {
    if (!m.origen_id || m.tipo === propio || m.anulado_en) continue
    const mov = mapa.get(m.origen_id)
    if (mov) mapa.set(m.origen_id, { ...mov, extornado: m.fecha })
  }
  return mapa
}

/** Cómo se nombra lo que movió la caja en los avisos. */
const NOMBRE_DEL_TIPO: Record<TipoDeLaCaja, string> = { pago: 'pago', cobro: 'cobro', devolucion: 'devolución' }

/**
 * Cómo quedó la caja después del pago, el cobro o la devolución, para decirlo
 * en el aviso: de qué cuenta salió o a cuál entró —la del movimiento, no la del
 * formulario: un reintento con otra cuenta devuelve el que ya estaba— o por qué
 * no se movió. Si no se puede leer, lo dice en vez de callar.
 */
export async function cajaTrasElPago(origen: string, id: string, cajaId: string, dia: string, tipo: TipoDeLaCaja): Promise<string> {
  const supabase = await createClient()
  const [movimientos, caja] = await Promise.all([
    cajaDeLosPagos(origen, [id]).catch(() => null),
    supabase.from('cajas').select('nombre, fecha_inicio').eq('id', cajaId).maybeSingle(),
  ])
  if (!movimientos || caja.error) return CAJA_SIN_LEER
  const mov = movimientos.get(id)
  if (mov && !mov.anulado) return tipo === 'pago' ? `Salió de ${mov.cuenta}.` : `Entró a ${mov.cuenta}.`
  const inicio = caja.data?.fecha_inicio
  if (!caja.data || !inicio || dia >= inicio) return ''
  const este = tipo === 'devolucion' ? 'esta devolución' : `este ${NOMBRE_DEL_TIPO[tipo]}`
  return `${CAJA_NO_SE_MOVIO}: la cuenta ${caja.data.nombre} lleva la caja desde el ${textoFecha(inicio)} y ${este} ya está en su saldo inicial.`
}

/**
 * Tras anular un pago, un cobro o una devolución: si había movido la caja, que
 * su movimiento quedó anulado o, si su día ya estaba cerrado, que el extorno
 * entró o salió hoy.
 */
export async function cajaTrasAnular(origen: string, id: string, tipo: TipoDeLaCaja): Promise<string> {
  const movimientos = await cajaDeLosPagos(origen, [id]).catch(() => null)
  if (!movimientos) return CAJA_SIN_LEER
  const mov = movimientos.get(id)
  if (!mov) return ''
  if (mov.extornado) {
    return tipo === 'pago'
      ? `Su día ya estaba cerrado en la caja: hoy vuelve a ${mov.cuenta} lo que salió con el pago.`
      : `Su día ya estaba cerrado en la caja: hoy sale de ${mov.cuenta} lo que entró con ${tipo === 'cobro' ? 'el cobro' : 'la devolución'}.`
  }
  if (!mov.anulado) return ''
  return tipo === 'pago' ? 'Su egreso en la caja diaria también quedó anulado.' : 'Su ingreso en la caja diaria también quedó anulado.'
}

/** Un día cerrado de una cuenta, vigente o reabierto (plan 11, entrega 11.3). */
export type CierreDeLaHistoria = {
  id: string
  cajaId: string
  cuenta: string
  tipo: string
  banco: string | null
  moneda: string
  cuentaActiva: boolean
  /** La cuenta tiene la captura del saldo con que se abrió. */
  conCaptura: boolean
  fecha: string
  saldoInicial: number
  ingresos: number
  egresos: number
  saldoFinal: number
  saldoBanco: number
  diferencia: number
  observaciones: string | null
  cerradoPor: string | null
  cerradoEn: string
  reabiertoPor: string | null
  reabiertoEn: string | null
  motivoReapertura: string | null
  /** Si el cierre guardó la captura de su día (desde la migración 20261126550000). */
  conCapturaDelDia: boolean
}

/**
 * Los días cerrados de todas las cuentas entre dos fechas, del más reciente al
 * más antiguo (migraciones 20261126101000 y 20261126540000). Solo lectura: la
 * base exige `tesoreria.caja` (Tesorería) o `tesoreria.ver_caja` (Gerencia, que
 * la consulta); Costos no la ve.
 */
export async function historiaDeCierres(desde: string, hasta: string): Promise<CierreDeLaHistoria[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('historia_cierres_caja', { p_desde: desde, p_hasta: hasta })
  if (error) throw new Error(`No se pudieron leer los días cerrados: ${error.message}`)
  return (data ?? []).flatMap((k) =>
    k.id && k.caja_id && k.fecha && k.cerrado_en
      ? [
          {
            id: k.id,
            cajaId: k.caja_id,
            cuenta: k.cuenta ?? '',
            tipo: k.tipo ?? 'BANCO',
            banco: k.banco,
            moneda: k.moneda ?? 'PEN',
            cuentaActiva: k.cuenta_activa ?? true,
            conCaptura: k.con_captura ?? false,
            fecha: k.fecha,
            saldoInicial: n(k.saldo_inicial),
            ingresos: n(k.ingresos),
            egresos: n(k.egresos),
            saldoFinal: n(k.saldo_final),
            saldoBanco: n(k.saldo_banco),
            diferencia: n(k.diferencia),
            observaciones: k.observaciones,
            cerradoPor: k.cerrado_por,
            cerradoEn: k.cerrado_en,
            reabiertoPor: k.reabierto_por,
            reabiertoEn: k.reabierto_en,
            motivoReapertura: k.motivo_reapertura,
            conCapturaDelDia: k.con_captura_del_dia ?? false,
          },
        ]
      : [],
  )
}
