import 'server-only'

import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import {
  CAJA_NO_SE_MOVIO,
  CAJA_SIN_LEER,
  DIAS_DE_LO_ANOTADO,
  monedaDeCuenta,
  PANTALLA_DEL_ORIGEN,
  tipoPropioDelOrigen,
  type CuentaParaPagar,
  type TipoDeLaCaja,
} from '@/lib/dominio/caja'
import type { CodigoParaElegir } from '@/lib/dominio/codigos-internos'
import { fecha as textoFecha, hoyLima, sumarDias, type CodigoMoneda } from '@/lib/format'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'
import type { Tablas } from '@/types/database'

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
  /** Dónde está su pago o su cobro, que es donde se anula: su planilla, su mes, su activo o la lista. `null` en lo anotado a mano. */
  pantalla: PantallaDelOrigen | null
  /** De qué documentos es lo anotado a mano («Es este que ya anoté»): mientras haya uno, no se anula suelto. */
  documentos: DocumentoDeLoAnotado[]
  /** La otra cuenta de una transferencia. */
  otra_cuenta: string | null
  registrado_por: string | null
  creado_en: string
  anulado_en: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

export type PantallaDelOrigen = { ruta: string; nombre: string }

/** Un pago, un cobro o una devolución que tomó un movimiento anotado a mano (migración 20270104200000). */
export type DocumentoDeLoAnotado = {
  id: string
  origen: string
  /** Como lo diría su movimiento: «Cobro de la factura F001-123 · CLIENTE». */
  detalle: string
  monto: number
  pantalla: PantallaDelOrigen | null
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

/**
 * La pantalla de cada pago o cobro del sistema, para llevar a él y no a su lista:
 * la planilla de los de la planilla diaria, el mes de los gastos del mes y la
 * ficha de los activos. Si no se puede leer, queda la lista: no dice nada falso,
 * solo es más largo.
 */
async function pantallasDe(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pagos: { origen: string; origen_id: string | null }[],
): Promise<(origen: string, origenId: string | null) => PantallaDelOrigen | null> {
  const de = (...origenes: string[]) => [...new Set(pagos.flatMap((p) => (p.origen_id && origenes.includes(p.origen) ? [p.origen_id] : [])))]
  const directa = new Map<string, PantallaDelOrigen>()
  const [planillas, gastos, activos] = [de('PAGO_PLANILLA_DIARIA'), de('GASTO_DEL_MES'), de('PAGO_ACTIVO', 'COBRO_VENTA_ACTIVO')]
  const vacio = Promise.resolve({ data: [], error: null })
  const [p, g, a] = await Promise.all([
    planillas.length ? supabase.from('planilla_diaria_pagos').select('id, planilla_id').in('id', planillas) : vacio,
    gastos.length ? supabase.from('gastos_generales_mes').select('id, periodo').in('id', gastos) : vacio,
    activos.length ? supabase.from('activo_pagos').select('id, activo_id').in('id', activos) : vacio,
  ])
  for (const { error } of [p, g, a]) if (error) console.error(`No se pudo leer de qué documento son los movimientos de la caja: ${error.message}`)
  for (const x of p.data ?? []) directa.set(x.id, { ruta: `/planilla-diaria/${x.planilla_id}`, nombre: 'su planilla' })
  for (const x of g.data ?? []) directa.set(x.id, { ruta: `/costos/gastos-generales?mes=${x.periodo.slice(0, 7)}`, nombre: 'Gastos del mes' })
  for (const x of a.data ?? []) directa.set(x.id, { ruta: `/activos/${x.activo_id}#pagos`, nombre: 'la ficha del activo' })
  return (origen, origenId) => (origenId && directa.get(origenId)) || PANTALLA_DEL_ORIGEN[origen] || null
}

/**
 * Con `conCodigos` falso (quien solo consulta, que no registra) no pide la lista de códigos para elegir: no la
 * puede leer. Con `conSueldos` falso, el pago de un sueldo va sin enlace: esa pantalla es solo de quien paga.
 */
export async function cajaDelDia(
  dia: string,
  { conCodigos = true, conSueldos = true }: { conCodigos?: boolean; conSueldos?: boolean } = {},
): Promise<CajaDelDia> {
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

  // De qué documentos es lo que se anotó a mano. Es lo que decide si se puede anular: si no se lee, la pantalla no abre callada.
  const aMano = (movimientos.data ?? []).flatMap((m) => (m.origen === 'MANUAL' && m.id ? [m.id] : []))
  const tomados: Pick<Tablas<'caja_movimientos_reconocidos'>, 'id' | 'movimiento_id' | 'origen' | 'origen_id' | 'monto' | 'detalle'>[] = []
  for (let i = 0; i < aMano.length; i += 150) {
    const { data, error } = await supabase
      .from('caja_movimientos_reconocidos')
      .select('id, movimiento_id, origen, origen_id, monto, detalle')
      .is('anulado_en', null)
      .in('movimiento_id', aMano.slice(i, i + 150))
      .order('creado_en')
    if (error) throw new Error(`No se pudo leer de qué documento es lo anotado a mano: ${error.message}`)
    tomados.push(...(data ?? []))
  }
  const laPantalla = await pantallasDe(supabase, [
    ...(movimientos.data ?? []).map((m) => ({ origen: m.origen ?? 'MANUAL', origen_id: m.origen_id })),
    ...tomados,
  ])
  const pantalla: typeof laPantalla = (origen, origenId) => (origen === 'PAGO_OFICINA' && !conSueldos ? null : laPantalla(origen, origenId))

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
              pantalla: pantalla(m.origen ?? 'MANUAL', m.origen_id),
              documentos: tomados
                .filter((t) => t.movimiento_id === m.id)
                .map((t) => ({ id: t.id, origen: t.origen, detalle: t.detalle, monto: Number(t.monto), pantalla: pantalla(t.origen, t.origen_id) })),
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

/** Lo que le queda a un movimiento anotado a mano después de los documentos que ya lo tomaron, al céntimo. */
function loQueQueda(m: { monto: number; documentos: { monto: number; anulado_en: string | null }[] }) {
  const tomado = m.documentos.reduce((suma, d) => (d.anulado_en ? suma : suma + Number(d.monto)), 0)
  return Math.round((Number(m.monto) - tomado) * 100) / 100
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
      .select(
        'id, caja_id, tipo, monto, fecha, descripcion, operacion, codigo_interno, documentos:caja_movimientos_reconocidos!caja_movimientos_reconocidos_movimiento_id_fkey(monto, anulado_en)',
      )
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
            // El que ya es entero de otros documentos no puede ser este.
            a_mano: aMano.error
              ? null
              : aMano.data
                  .filter((m) => m.caja_id === c.caja_id)
                  .map((m) => ({
                    id: m.id,
                    tipo: m.tipo === 'INGRESO' ? ('INGRESO' as const) : ('EGRESO' as const),
                    monto: Number(m.monto),
                    queda: loQueQueda(m),
                    fecha: m.fecha,
                    descripcion: m.descripcion,
                    operacion: m.operacion,
                    codigo_interno: m.codigo_interno,
                  }))
                  .filter((m) => m.queda > 0),
          },
        ]
      : [],
  )
}

/**
 * La cuenta que movió un pago, un cobro o una devolución del sistema, cuánto
 * movió en su moneda y si ese movimiento ya se anuló. `extornado` es el día en
 * que se le dio la vuelta al anularlo, cuando su día ya estaba cerrado y no se
 * podía tocar (el extorno entra ese día, del otro tipo). `anotado` es el día del
 * movimiento que Tesorería ya había anotado a mano y que este documento tomó en
 * vez de dejar otro (migración 20270104200000): al anularlo, ese se queda.
 */
export type CajaDelPago = {
  cuenta: string
  anulado: boolean
  extornado: string | null
  anotado: string | null
  monto: number
  moneda: CodigoMoneda
}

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
  const tomados = []
  // En tandas de 150, como `correccionesDe`: Cuentas por pagar trae cientos de pagos y la URL no se alarga sin fin.
  for (let i = 0; i < ids.length; i += 150) {
    const [movimientos, aMano] = await Promise.all([
      supabase
        .from('movimientos_caja')
        .select('origen_id, tipo, fecha, anulado_en, monto, caja:cajas!movimientos_caja_caja_id_fkey(nombre, moneda)')
        .eq('origen', origen)
        .in('origen_id', ids.slice(i, i + 150)),
      supabase
        .from('caja_movimientos_reconocidos')
        .select(
          'origen_id, monto, anulado_en, movimiento:movimientos_caja!caja_movimientos_reconocidos_movimiento_id_fkey(fecha, caja:cajas!movimientos_caja_caja_id_fkey(nombre, moneda))',
        )
        .eq('origen', origen)
        .in('origen_id', ids.slice(i, i + 150)),
    ])
    const error = movimientos.error ?? aMano.error
    if (error) throw new Error(`No se pudo leer la caja de los pagos: ${error.message}`)
    filas.push(...(movimientos.data ?? []))
    tomados.push(...(aMano.data ?? []))
  }
  // Los que tomaron uno ya anotado a mano: un documento hace una cosa o la otra.
  for (const t of tomados) {
    const previo = mapa.get(t.origen_id)
    if (previo && !previo.anulado) continue
    mapa.set(t.origen_id, {
      cuenta: t.movimiento?.caja?.nombre ?? 'una cuenta',
      anulado: !!t.anulado_en,
      extornado: null,
      anotado: t.movimiento?.fecha ?? null,
      monto: Number(t.monto),
      moneda: monedaDeCuenta(t.movimiento?.caja?.moneda),
    })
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
      anotado: null,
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
 * no se movió, o que tomó lo que ya estaba anotado a mano (`cajaId` es entonces
 * ese movimiento). Si no se puede leer, lo dice en vez de callar.
 */
export async function cajaTrasElPago(origen: string, id: string, cajaId: string, dia: string, tipo: TipoDeLaCaja): Promise<string> {
  const supabase = await createClient()
  const [movimientos, caja] = await Promise.all([
    cajaDeLosPagos(origen, [id]).catch(() => null),
    supabase.from('cajas').select('nombre, fecha_inicio').eq('id', cajaId).maybeSingle(),
  ])
  if (!movimientos || caja.error) return CAJA_SIN_LEER
  const mov = movimientos.get(id)
  if (mov && !mov.anulado && mov.anotado) return `Ya estaba anotado a mano en ${mov.cuenta} el ${textoFecha(mov.anotado)}: la caja no suma otro.`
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
  if (mov.anotado) return `Lo que anotaste a mano en ${mov.cuenta} el ${textoFecha(mov.anotado)} sigue en la caja.`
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
