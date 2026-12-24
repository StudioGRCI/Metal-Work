'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, yaEntroLaPrimeraVez, type ResultadoAccion } from '@/lib/acciones'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { esDeOtroDespliegue } from '@/lib/compilacion'
import { seguirSinEsperar } from '@/lib/entre-areas/seguir'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { nombreMoneda, PAGO_A_CUENTA_SIN_LEER, SE_DESCONTO_DE_OTRA } from '@/lib/dominio/caja'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { cambioDesdeQueAbrio, cambioLoQueFalta, faltaMasQueAlAbrir, PANTALLA_DE_ANTES, QUEDA_PAGADO_CAMBIO, rechazoConConsejo, VUELVE_A_CARGAR } from '@/lib/dominio/finanzas'
import { moneda } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

const NO_COBRA = 'Los cobros los registra Tesorería.'
/** Lo que la ventana mostraba por pagar o por cobrar; vacío, desde una pestaña de antes de que se mandara. */
const LO_QUE_FALTABA = z.string().regex(/^(\d+(\.\d+)?)?$/, 'Vuelve a cargar la pantalla.')
const MOTIVO = z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.')

function repintarCobros() {
  revalidatePath('/tesoreria/por-cobrar')
  revalidatePath('/tesoreria/caja-diaria')
  revalidatePath('/contabilidad/facturacion')
  revalidatePath('/cotizaciones/pdf')
  revalidatePath('/codigos-internos')
}

/**
 * Si un rechazo puede poner la pantalla al día con la ventana abierta. Sin eso,
 * la ventana seguía con lo que faltaba antes: escrito el importe que decía el
 * aviso, proponía «a cuenta» y la orden quedaba pagada sin cerrar. Pero si el
 * documento ya no está por pagar, su botón se va de la pantalla y se lleva la
 * ventana con el motivo a medio leer, como si el pago hubiera entrado: ahí
 * contesta la base y la ventana se queda. Lo mismo con el envío que ya había
 * entrado, que se pone al día al cerrar, y desde una pestaña de otro
 * despliegue, donde Next recargaría el documento entero (auditoría del 2026-12-23).
 */
const seRepinta = (formulario: FormData, porPagar: boolean, rechazo = '') =>
  porPagar && !yaEntroLaPrimeraVez(rechazo) && !esDeOtroDespliegue(formulario.get('compilacion'))

/**
 * Lo que devuelve un rechazo de la base: lo que ya no está por pagar se va de la
 * pantalla al cerrar la ventana. Desde otro despliegue la ventana no se pone al
 * día: si lo que falta ya no es lo que muestra (`cambio`), se dice qué hacer.
 */
function rechazoDeLaBase(formulario: FormData, porPagar: boolean, cambio: boolean, error: { message: string; code?: string }) {
  const deOtro = esDeOtroDespliegue(formulario.get('compilacion'))
  return {
    ok: false as const,
    error: rechazoConConsejo(error, deOtro && porPagar && cambio ? VUELVE_A_CARGAR : null),
    alCerrarSePoneAlDia: !porPagar && !deOtro,
  }
}

/**
 * Tesorería registra un cobro de una factura de venta, con su voucher ya subido
 * a `cobros-venta/{factura}/…` (migración 20261015124000), en la cuenta de la
 * caja que eligió: la base deja ahí su ingreso (migración 20261019100000).
 * Mismo permiso que `registrar_cobro_factura` (`tesoreria.registrar_cobros`).
 * El id llega de la pantalla: un reintento no registra otro.
 */
export async function registrarCobroFactura(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_cobros')) return { ok: false, error: NO_COBRA }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      factura_id: z.guid(),
      fecha: z.iso.date('Elige el día del cobro.'),
      monto: z.coerce.number('Escribe lo que se cobró.').positive('Escribe lo que se cobró.').multipleOf(0.01, 'El importe va en dos decimales.'),
      cancela: z.enum(['si', 'no'], 'Indica si con este cobro la factura queda cancelada.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el voucher del cobro.').max(200),
      falta_al_abrir: LO_QUE_FALTABA,
      ...camposDeLaCuenta('cobro'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      factura_id: dato(formulario, 'factura_id'),
      fecha: dato(formulario, 'fecha'),
      monto: dato(formulario, 'monto'),
      cancela: dato(formulario, 'cancela'),
      operacion: dato(formulario, 'operacion'),
      ruta: dato(formulario, 'ruta'),
      falta_al_abrir: dato(formulario, 'falta_al_abrir'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el cobro.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'cobro')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  // La anulada y la ya cobrada tienen saldo cero: solo la que sigue por cobrar tiene algo que faltar.
  const leerSaldo = () => supabase.from('v_facturas_venta').select('moneda, saldo').eq('id', d.factura_id).maybeSingle()
  // «Sí, queda cobrada» con lo que faltaba al abrir la ventana: si falta más, dejaría una deuda como cobrada.
  if (d.cancela === 'si') {
    const { data: f, error: sinSaldo } = await leerSaldo()
    if (sinSaldo) return { ok: false, error: mensajeDeError(sinSaldo) }
    if (f && faltaMasQueAlAbrir(Number(f.saldo ?? 0), d.falta_al_abrir)) {
      const alDia = seRepinta(formulario, true)
      if (alDia) repintarCobros()
      return { ok: false, error: cambioLoQueFalta(`faltan ${moneda(Number(f.saldo), f.moneda === 'USD' ? 'USD' : 'PEN')} por cobrar`, 'cobrada', alDia ? undefined : VUELVE_A_CARGAR) }
    }
  }
  const { data, error } = await supabase.rpc('registrar_cobro_factura', {
    p_id: d.id,
    p_factura: d.factura_id,
    p_fecha: d.fecha,
    p_monto: d.monto,
    p_cancela: d.cancela === 'si',
    p_operacion: d.operacion || null,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) {
    // Si no se puede leer cómo quedó, no se repinta: el motivo de la base es lo que hay que decir.
    const { data: f } = await leerSaldo()
    const porCobrar = Number(f?.saldo ?? 0) > 0
    if (seRepinta(formulario, porCobrar, error.message)) repintarCobros()
    return rechazoDeLaBase(formulario, porCobrar, cambioDesdeQueAbrio(Number(f?.saldo ?? 0), d.falta_al_abrir), error)
  }
  if (data !== d.id) return { ok: false, error: 'El cobro no se registró. Recarga la pantalla.' }

  const caja = await cajaTrasElPago('COBRO_FACTURA_VENTA', d.id, d.caja_id, d.fecha, 'cobro')
  repintarCobros()
  return { ok: true, mensaje: `Cobro registrado con su voucher. ${caja}`.trim() }
}

/** Lo que la factura de ese cobro volvió a deber, leído de la base y no supuesto; vacío si no se pudo leer. */
async function loQueDebeSuFactura(cobroId: string): Promise<string> {
  const supabase = await createClient()
  const { data: cobro, error: sinCobro } = await supabase.from('cobros_factura_venta').select('factura_id').eq('id', cobroId).maybeSingle()
  if (sinCobro) console.error('No se pudo leer la factura del cobro anulado:', sinCobro.message)
  if (!cobro) return ''
  const { data: f, error: sinSaldo } = await supabase.from('v_facturas_venta').select('numero, moneda, saldo').eq('id', cobro.factura_id).maybeSingle()
  if (sinSaldo) console.error('No se pudo leer lo que debe la factura del cobro anulado:', sinSaldo.message)
  if (!f || f.saldo === null) return ''
  return `: a la factura ${f.numero} le faltan ${moneda(Number(f.saldo), f.moneda === 'USD' ? 'USD' : 'PEN')} por cobrar`
}

/** Anular con su motivo un cobro mal registrado: la factura vuelve a deber lo que falta. Mismo permiso que `anular_cobro_factura`. */
export async function anularCobroFactura(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_cobros')) return { ok: false, error: NO_COBRA }
  const analisis = z.object({ id: z.guid(), motivo: MOTIVO }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_cobro_factura', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El cobro no se anuló. Recarga la pantalla.' }
  const [caja, debe] = await Promise.all([cajaTrasAnular('COBRO_FACTURA_VENTA', analisis.data.id, 'cobro'), loQueDebeSuFactura(analisis.data.id)])
  repintarCobros()
  return { ok: true, mensaje: `Cobro anulado${debe}. ${caja}`.trim() }
}

const NO_PAGA_FACTURAS = 'Los pagos de las facturas los registra Tesorería.'

/**
 * Tesorería paga una factura de compra registrada en Adquisiciones, al contado
 * o a crédito, con su voucher ya subido a `pagos-facturas/{factura}/…`
 * (migración 20261015122000), desde la cuenta de la caja que eligió: la base
 * deja ahí su egreso (migración 20261019100000). Mismo permiso que
 * `registrar_pago_factura` (`tesoreria.registrar_pagos`). El id llega de la
 * pantalla: un reintento no registra otro.
 */
export async function registrarPagoFactura(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_FACTURAS }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      adquisicion_id: z.guid(),
      fecha: z.iso.date('Elige el día del pago.'),
      monto: z.coerce.number('Escribe lo que se pagó.').positive('Escribe lo que se pagó.').multipleOf(0.01, 'El importe va en dos decimales.'),
      referencia: z.string().min(3, 'Escribe el número de operación del banco.').max(120, 'El número de operación pasa de 120 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el voucher del pago.').max(200),
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      adquisicion_id: dato(formulario, 'adquisicion_id'),
      fecha: dato(formulario, 'fecha'),
      monto: dato(formulario, 'monto'),
      referencia: dato(formulario, 'referencia'),
      ruta: dato(formulario, 'ruta'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el pago.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('registrar_pago_factura', {
    p_id: d.id,
    p_adquisicion: d.adquisicion_id,
    p_fecha: d.fecha,
    p_monto: d.monto,
    p_referencia: d.referencia,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El pago no se registró. Recarga la pantalla.' }

  const caja = await cajaTrasElPago('PAGO_ADQUISICION', d.id, d.caja_id, d.fecha, 'pago')
  revalidatePath('/tesoreria/por-pagar')
  revalidatePath('/adquisiciones')
  revalidatePath('/tesoreria/caja-diaria')
  return { ok: true, mensaje: `Pago registrado y saldo actualizado. ${caja}`.trim() }
}

/** Anular con su motivo un pago de factura mal registrado. Mismo permiso que `anular_pago_factura`. */
export async function anularPagoFactura(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_FACTURAS }
  const analisis = z
    .object({ id: z.guid(), motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.') })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_pago_factura', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }

  revalidatePath('/tesoreria/por-pagar')
  revalidatePath('/adquisiciones')
  const [caja, quedo] = await Promise.all([
    cajaTrasAnular('PAGO_ADQUISICION', analisis.data.id, 'pago'),
    comoQuedaLaFactura(supabase, analisis.data.id),
  ])
  revalidatePath('/tesoreria/caja-diaria')
  return { ok: true, mensaje: `${quedo} ${caja}`.trim() }
}

/**
 * Lo que dice el aviso después de anular un pago de la factura, leído de la
 * base: si la OC con boleta de la factura se había pagado de más por su boleta,
 * la factura toma ahora ese pago (migración 20261020210000) y no vuelve a deber
 * todo. Si no se pudo leer, no se adivina.
 */
async function comoQuedaLaFactura(supabase: Awaited<ReturnType<typeof createClient>>, pagoId: string): Promise<string> {
  const { data: pago, error } = await supabase.from('pagos_adquisicion').select('adquisicion_id').eq('id', pagoId).maybeSingle()
  if (error || !pago) {
    if (error) console.error('No se pudo leer cómo quedó la factura del pago anulado', error)
    return 'Pago anulado. No se pudo leer cómo quedó la factura: mírala en «Facturas por pagar».'
  }
  const [cuenta, deLaBoleta] = await Promise.all([
    supabase.from('v_cuentas_pagar').select('saldo, moneda').eq('id', pago.adquisicion_id).maybeSingle(),
    // La referencia la escribe la base al tomar el pago: «Pago a cuenta de la …» o «Pago por la boleta de la …».
    supabase
      .from('pagos_adquisicion')
      .select('referencia')
      .eq('adquisicion_id', pago.adquisicion_id)
      .not('pago_orden_compra_id', 'is', null)
      .is('anulado_en', null),
  ])
  if (cuenta.error || !cuenta.data || deLaBoleta.error) {
    console.error('No se pudo leer cómo quedó la factura del pago anulado', cuenta.error ?? deLaBoleta.error)
    return 'Pago anulado. No se pudo leer cómo quedó la factura: mírala en «Facturas por pagar».'
  }
  const saldo = Number(cuenta.data.saldo ?? 0)
  const m = cuenta.data.moneda === 'USD' ? 'USD' : 'PEN'
  const falta = saldo > 0 ? `le faltan ${moneda(saldo, m)}` : 'queda pagada'
  const tomas = deLaBoleta.data ?? []
  const aCuenta = tomas.some((t) => t.referencia?.startsWith('Pago a cuenta'))
  const porBoleta = tomas.some((t) => !t.referencia?.startsWith('Pago a cuenta'))
  const que =
    aCuenta && porBoleta
      ? 'lo pagado a cuenta al proveedor y lo pagado por la boleta de su OC'
      : aCuenta
        ? 'lo pagado a cuenta al proveedor'
        : 'lo pagado por la boleta de su OC'
  return tomas.length > 0
    ? `Pago anulado: la factura toma ${que}, y ${falta}.`
    : `Pago anulado: a la factura ${saldo > 0 ? `le faltan ${moneda(saldo, m)}` : 'no le falta nada'}.`
}

const NO_PAGA_COMPRAS = 'Los pagos de las OC con boleta los registra Tesorería.'

/**
 * Lo que la base hizo con el pago a cuenta (regla 24, entrega 24A): es un adelanto al proveedor, y
 * la base lo descuenta en el acto de sus facturas registradas con saldo, de esa OC o de otra. Se
 * lee de las tomas guardadas, no se supone: «lo toma la factura de la OC» dejaba esperar un
 * descuento en la factura propia que ya se había hecho en otra. Si lo tomó la factura de otra OC,
 * lo dice con su OC (`SE_DESCONTO_DE_OTRA`) y `AvisoDeLaCaja` se abre solo: quien pagaba la OC A
 * leía «F001-…» y la tomaba por la suya.
 */
async function dondeQuedoElPagoACuenta(supabase: Awaited<ReturnType<typeof createClient>>, pago: string): Promise<string> {
  const sinLeer = `Pago a cuenta registrado. ${PAGO_A_CUENTA_SIN_LEER} de una factura del proveedor: míralo en «Facturas por pagar».`
  const [suPago, tomas] = await Promise.all([
    supabase.from('pagos_orden_compra').select('monto, moneda, orden_compra_id').eq('id', pago).maybeSingle(),
    supabase.from('pagos_adquisicion').select('adquisicion_id, monto').eq('pago_orden_compra_id', pago).is('anulado_en', null),
  ])
  if (suPago.error || !suPago.data || tomas.error) {
    console.error('No se pudo leer de qué facturas se descontó el pago a cuenta', suPago.error ?? tomas.error)
    return sinLeer
  }
  const filas = tomas.data ?? []
  if (filas.length === 0) {
    return 'Pago a cuenta registrado: queda a cuenta del proveedor, y lo descuenta la primera factura suya que registre Contabilidad.'
  }
  const ids = filas.map((f) => f.adquisicion_id)
  const [facturas, enlaces] = await Promise.all([
    supabase.from('adquisiciones').select('id, numero_documento').in('id', ids),
    supabase
      .from('adquisiciones_ordenes_compra')
      .select('adquisicion_id, orden_compra_id, orden:ordenes_compra_materiales(numero, referencia)')
      .in('adquisicion_id', ids)
      .is('quitada_en', null),
  ])
  if (facturas.error || enlaces.error) {
    console.error('No se pudo leer de qué facturas se descontó el pago a cuenta', facturas.error ?? enlaces.error)
    return sinLeer
  }
  const m = suPago.data.moneda === 'USD' ? 'USD' : 'PEN'
  const suOc = suPago.data.orden_compra_id
  const numero = new Map((facturas.data ?? []).map((f) => [f.id, f.numero_documento ?? 'sin número']))
  const ocsDe = new Map<string, { id: string; nombre: string }[]>()
  for (const e of enlaces.data ?? []) {
    const lista = ocsDe.get(e.adquisicion_id) ?? []
    lista.push({ id: e.orden_compra_id, nombre: e.orden ? nombreDeOc(e.orden) : 'otra OC' })
    ocsDe.set(e.adquisicion_id, lista)
  }
  const propias: string[] = []
  const ajenas: string[] = []
  for (const f of filas) {
    const ocs = ocsDe.get(f.adquisicion_id) ?? []
    const importe = moneda(Number(f.monto), m)
    const num = numero.get(f.adquisicion_id) ?? 'una factura'
    if (ocs.some((o) => o.id === suOc)) propias.push(`${num} (${importe})`)
    else ajenas.push(`la ${num} ${ocs.length > 0 ? `de la ${ocs.map((o) => o.nombre).join(' y la ')}` : 'sin OC'} (${importe})`)
  }
  const tomado = filas.reduce((t, f) => t + Number(f.monto), 0)
  const queda = Math.round((Number(suPago.data.monto) - tomado) * 100) / 100
  const deSus = propias.length > 0 ? `${propias.length > 1 ? 'sus facturas' : 'su factura'} ${propias.join(', ')}` : ''
  const y = (lista: string[]) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}` : lista[0])
  const donde =
    ajenas.length > 0
      ? `${SE_DESCONTO_DE_OTRA}${ajenas.length > 1 ? 's facturas' : ' factura'} del proveedor, ${y(ajenas)}${deSus ? `, y de ${deSus}` : ''}`
      : `Se descontó de ${deSus}`
  return `Pago a cuenta registrado. ${donde}.${queda > 0.005 ? ` ${moneda(queda, m)} quedan a cuenta para su próxima factura.` : ''}`
}

function repintarPagosDeCompra() {
  revalidatePath('/tesoreria/por-pagar')
  revalidatePath('/adquisiciones')
  revalidatePath('/compras/ordenes')
  revalidatePath('/tesoreria/caja-diaria')
}

/**
 * Tesorería paga una OC con boleta directo, como una OS (migración
 * 20261020210000): con su voucher ya subido a `pagos-compras/{oc}/…`, desde la
 * cuenta de la caja que eligió. Mismo permiso que `registrar_pago_compra`
 * (`tesoreria.registrar_pagos`). El id llega de la pantalla: un reintento no
 * registra otro.
 */
export async function registrarPagoCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      orden_compra_id: z.guid(),
      fecha_pago: z.iso.date('Elige el día del pago.'),
      monto: z.coerce.number('Escribe lo que se pagó.').positive('Escribe lo que se pagó.').multipleOf(0.01, 'El importe va en dos decimales.'),
      cancela: z.enum(['si', 'no'], 'Indica si este pago cancela la OC.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      comprobante: z.string().max(30, 'El número de la boleta pasa de 30 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el voucher del pago.').max(200),
      falta_al_abrir: LO_QUE_FALTABA,
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_compra_id: dato(formulario, 'orden_compra_id'),
      fecha_pago: dato(formulario, 'fecha_pago'),
      monto: dato(formulario, 'monto'),
      cancela: dato(formulario, 'cancela'),
      operacion: dato(formulario, 'operacion'),
      comprobante: dato(formulario, 'comprobante'),
      ruta: dato(formulario, 'ruta'),
      falta_al_abrir: dato(formulario, 'falta_al_abrir'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el pago.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  // La OC con factura que Contabilidad todavía no registra se paga a cuenta con
  // un motivo (regla 24 en «Avisa» desde la entrega 24A): se anota antes del
  // pago, que lo usa para abrir el pendiente de Contabilidad. Si falla, el voucher se quita.
  const sinSeguir = await seguirSinEsperar(supabase, formulario, REGLAS_DE_COMPRAS.pagarACuenta, 'ORDEN_COMPRA', d.orden_compra_id, 'Contabilidad')
  if (sinSeguir) return { ok: false, error: sinSeguir }
  // «Sí, queda pagada» con lo que faltaba al abrir la ventana: si desde entonces se anuló un pago y falta
  // más, la daría por pagada perdonando lo que nadie decidió perdonar (auditoría del 2026-12-23).
  if (d.cancela === 'si') {
    const s = await situacionDeLaCompra(supabase, d.orden_compra_id)
    if (!s) return { ok: false, error: 'No se pudo leer lo que falta pagar de la OC. Vuelve a intentarlo.' }
    // Sin lo que mostraba (una pestaña de antes de esto), no se sabe con qué decidió: se vuelve a cargar.
    if (d.falta_al_abrir === '') return { ok: false, error: PANTALLA_DE_ANTES }
    if (!s.cancelada && faltaMasQueAlAbrir(Number(s.saldo ?? 0), d.falta_al_abrir)) {
      const alDia = seRepinta(formulario, true)
      if (alDia) repintarPagosDeCompra()
      return {
        ok: false,
        error: cambioLoQueFalta(`faltan ${moneda(Number(s.saldo), s.moneda === 'USD' ? 'USD' : 'PEN')} por pagar`, 'pagada', alDia ? undefined : VUELVE_A_CARGAR),
      }
    }
  }
  const { data, error } = await supabase.rpc('registrar_pago_compra', {
    p_id: d.id,
    p_orden_compra: d.orden_compra_id,
    p_fecha_pago: d.fecha_pago,
    p_monto: d.monto,
    p_cancela: d.cancela === 'si',
    p_operacion: d.operacion || null,
    p_comprobante: d.comprobante || null,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'El pago no se registró. Recarga la pantalla.' }

  // El pago que completa el total cancela la OC aunque se marcara «a cuenta»: lo dice la fila guardada.
  // Si no se pudo leer, no se adivina con lo que marcó el formulario.
  const [guardado, caja, aCuenta] = await Promise.all([
    supabase.from('pagos_orden_compra').select('cancela').eq('id', d.id).maybeSingle(),
    cajaTrasElPago('PAGO_ORDEN_COMPRA', d.id, d.caja_id, d.fecha_pago, 'pago'),
    dato(formulario, 'con_factura') === 'si' ? dondeQuedoElPagoACuenta(supabase, d.id) : Promise.resolve(null),
  ])
  repintarPagosDeCompra()
  const pagado =
    guardado.error || !guardado.data
      ? 'Pago registrado.'
      : aCuenta !== null
        ? aCuenta
        : guardado.data.cancela
          ? 'Pago registrado: la OC queda pagada.'
          : 'Pago a cuenta registrado.'
  return { ok: true, mensaje: `${pagado} ${caja}`.trim() }
}

/**
 * La OC con boleta de antes de la migración 20261020210000 se dio por pagada
 * fuera del sistema. Si no se pagó, Tesorería la pasa a su lista y se paga como
 * las de ahora. Mismo permiso que `pasar_compra_a_tesoreria`
 * (`tesoreria.registrar_pagos`).
 */
export async function pasarCompraATesoreria(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  const analisis = z.object({ id: z.guid() }).safeParse({ id: dato(formulario, 'id') })
  if (!analisis.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('pasar_compra_a_tesoreria', { p_compra: analisis.data.id })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'La OC no pasó a Cuentas por pagar. Recarga la pantalla.' }
  repintarPagosDeCompra()
  return { ok: true, mensaje: 'La OC pasó a Cuentas por pagar: ahí la pagas con su voucher.' }
}

/**
 * Anular con su motivo un pago de OC con boleta mal registrado: el que no salió,
 * o salió de otra cuenta o por otro monto. El que el proveedor devolvió no se
 * anula (lo que salió, salió): se registra la devolución. La ventana lo pregunta
 * primero y la acción no acepta otra respuesta, porque la pantalla no es la
 * única puerta. El pago a cuenta de una OC con factura (regla 24) no tiene
 * devolución registrable todavía: su ventana manda «no salió» sin preguntar
 * (`a_cuenta`), y si el proveedor lo devolvió, el motivo lo dice. Mismo permiso
 * que `anular_pago_compra`.
 */
export async function anularPagoCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  const analisis = z
    .object({ id: z.guid(), que_paso: z.literal('no_salio', 'Elige qué pasó con el pago.'), motivo: MOTIVO })
    .safeParse({ id: dato(formulario, 'id'), que_paso: dato(formulario, 'que_paso'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_pago_compra', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }
  const [caja, situacion] = await Promise.all([
    cajaTrasAnular('PAGO_ORDEN_COMPRA', analisis.data.id, 'pago'),
    situacionDeLaCompraDelPago(supabase, analisis.data.id),
  ])
  repintarPagosDeCompra()
  // El pago a cuenta de una OC con factura: lo que falta se ve en su fila, que cuenta lo facturado y lo pagado por sus facturas.
  const queQueda =
    dato(formulario, 'a_cuenta') === 'si'
      ? 'Pago a cuenta anulado: si una factura lo tomaba, lo vuelve a tomar de lo que quede pagado a cuenta, y lo que no alcance lo debe en «Facturas por pagar». Lo que falta pagar se ve en la fila de la OC o, si ya tiene sus facturas, en ellas.'
      : queQuedaTrasAnular(situacion)
  return { ok: true, mensaje: `${queQueda} ${caja}`.trim() }
}

type SituacionDePago = Database['public']['Functions']['situacion_de_pago_de_compra']['Returns'][number]

/** Cómo quedó el pago de la OC de ese pago, leído de la base; `null` si no se pudo leer. */
async function situacionDeLaCompraDelPago(supabase: Awaited<ReturnType<typeof createClient>>, pagoId: string) {
  const { data: pago, error } = await supabase.from('pagos_orden_compra').select('orden_compra_id').eq('id', pagoId).maybeSingle()
  if (error || !pago) return null
  return situacionDeLaCompra(supabase, pago.orden_compra_id)
}

/** Cómo quedó el pago de esa OC, leído de la base; `null` si no se pudo leer. */
async function situacionDeLaCompra(supabase: Awaited<ReturnType<typeof createClient>>, compraId: string) {
  const { data, error } = await supabase.rpc('situacion_de_pago_de_compra', { p_compra: compraId })
  if (error) {
    console.error('No se pudo leer cómo quedó el pago de la OC', error)
    return null
  }
  return data?.[0] ?? null
}

/**
 * Lo que dice el aviso después de anular un pago de OC con boleta: lo que la
 * base dejó, no lo que se esperaba. Si su factura había tomado ese pago, deja de
 * tomarlo y vuelve a deber lo que no cubren los otros pagos (migración
 * 20261020210000). Si no se pudo leer, no se adivina.
 */
function queQuedaTrasAnular(s: SituacionDePago | null): string {
  if (!s) return 'Pago anulado.'
  const m = s.moneda === 'USD' ? 'USD' : 'PEN'
  // La factura que Logística anexó es de otras OC y no alcanza para esta: la OC
  // se sigue pagando por su boleta cuando se anule ese anexo.
  if (s.en_camino && s.en_camino_origen === 'REGISTRADA' && s.en_camino_alcanza === false) {
    return `Pago anulado. Ojo: la factura ${s.en_camino} anexada a esta OC, que Contabilidad registró para otras OC, no alcanza para ella; la OC se paga por su boleta cuando Logística anule ese anexo.`
  }
  // Lo que queda pagado por la boleta espera a su factura en otra moneda: o se lo pasa al cambio, o se registra la devolución.
  if (s.otra_moneda) {
    return `Pago anulado, pero quedan ${moneda(Number(s.sin_tomar ?? 0), m)} pagados por la boleta sin pasar a su factura ${s.otra_factura ?? s.factura}: en «OC con boleta», «La factura lo toma al cambio» o «Registrar devolución».`
  }
  // La factura en otra moneda no toma nada de un pago anulado (lo que tomaba al cambio se deshizo con él): le falta en su moneda.
  if (Number(s.otra_saldo ?? 0) > 0 && s.otra_factura) {
    const otra = s.moneda === 'USD' ? 'PEN' : 'USD'
    return `Pago anulado: su factura ${s.otra_factura} ya no toma nada de este pago y le faltan ${moneda(Number(s.otra_saldo), otra)}, que se pagan en «Facturas por pagar».`
  }
  if (s.factura) {
    const deMas = Number(s.de_mas ?? 0)
    if (deMas > 0) {
      return `Pago anulado, pero la OC sigue pagada de más: ${moneda(deMas, m)}. Cuando el proveedor los devuelva, regístralo con «Registrar devolución».`
    }
    const saldo = Number(s.factura_saldo ?? 0)
    if (saldo <= 0) return `Pago anulado: la OC sigue pagada por su factura ${s.factura}.`
    return `Pago anulado: su factura ${s.factura} ya no toma ese pago y le faltan ${moneda(saldo, m)}: se pagan en «Facturas por pagar».`
  }
  const n = s.pagos_vigentes ?? 0
  // El comprobante que el proveedor entregó y Contabilidad todavía no registra: registrado, toma los pagos que queden.
  if (s.en_camino) {
    const quien = s.en_camino_origen === 'BORRADOR' ? 'Contabilidad lo tiene en borrador' : 'ya está anexado a la OC'
    return `Pago anulado: la OC se paga por su comprobante ${s.en_camino} (${quien}) en «Facturas por pagar» cuando Contabilidad lo registre.${
      n > 0 ? ' Registrado, toma lo que queda pagado por la boleta.' : ''
    }`
  }
  if (s.cancelada) {
    return Number(s.saldo ?? 0) <= 0
      ? 'Pago anulado. La OC sigue pagada: sus otros pagos cubren el total.'
      : 'Pago anulado. La OC sigue pagada: otro de sus pagos la dio por cancelada.'
  }
  return `Pago anulado: a la OC le quedan ${moneda(Number(s.saldo ?? 0), m)} por pagar.`
}

/**
 * Tesorería registra lo que el proveedor de una OC con boleta le devolvió de lo
 * pagado por la boleta (undécima vuelta): con su constancia ya subida a
 * `pagos-compras/{oc}/…` y la cuenta a la que entró; la base deja ahí su
 * ingreso y rehace lo que la factura toma. Sin factura, si queda algo pagado
 * sin llegar al total, Tesorería dice si con eso la OC queda pagada (`deja`:
 * «si» o «no»; la base exige la respuesta). Mismo permiso que
 * `registrar_devolucion_compra` (`tesoreria.registrar_pagos`, y
 * `tesoreria.caja`, que mueve la caja). El id llega de la pantalla: un
 * reintento no registra otra.
 */
export async function registrarDevolucionCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      orden_compra_id: z.guid(),
      fecha: z.iso.date('Elige el día en que entró la devolución.'),
      monto: z.coerce
        .number('Escribe lo que devolvió el proveedor.')
        .positive('Escribe lo que devolvió el proveedor.')
        .multipleOf(0.01, 'El importe va en dos decimales.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      ruta: z.string().min(1, 'Adjunta la constancia de la devolución.').max(200),
      deja: z.enum(['', 'si', 'no'], 'Di si con lo que queda la OC queda pagada.'),
      queda_al_abrir: LO_QUE_FALTABA,
      ...camposDeLaCuenta('devolucion'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_compra_id: dato(formulario, 'orden_compra_id'),
      fecha: dato(formulario, 'fecha'),
      monto: dato(formulario, 'monto'),
      operacion: dato(formulario, 'operacion'),
      ruta: dato(formulario, 'ruta'),
      deja: dato(formulario, 'deja'),
      queda_al_abrir: dato(formulario, 'queda_al_abrir'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la devolución.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'devolucion')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  // «Sí, queda pagada con S/ X»: X es lo que quedaba al abrir la ventana. Si desde entonces se anuló un pago
  // y quedaría menos, la daría por pagada perdonando lo que nadie decidió perdonar (auditoría del 2026-12-23).
  if (d.deja === 'si') {
    const s = await situacionDeLaCompra(supabase, d.orden_compra_id)
    if (!s) return { ok: false, error: 'No se pudo leer lo pagado de la OC. Vuelve a intentarlo.' }
    const quedaria = Math.round((Number(s.neto ?? 0) - d.monto) * 100) / 100
    // Sin lo que mostraba (una pestaña de antes de esto), no se sabe qué decidió: se vuelve a cargar.
    if (d.queda_al_abrir === '') return { ok: false, error: PANTALLA_DE_ANTES }
    if (quedaria < Number(d.queda_al_abrir) - 0.005) {
      // No se repinta: la tarjeta pasaría de «pagadas» a «por pagar» y se llevaría la ventana con el aviso. La
      // ventana deja de ofrecer el «Sí» y se pone al día al cerrarla.
      const ahora = moneda(Math.max(quedaria, 0), s.moneda === 'USD' ? 'USD' : 'PEN').replace(' ', '\u00a0')
      return {
        ok: false,
        error: `${QUEDA_PAGADO_CAMBIO} con esta devolución quedarían ${ahora} pagados. ${
          esDeOtroDespliegue(formulario.get('compilacion'))
            ? VUELVE_A_CARGAR
            : 'Regístrala con «No» si se le debe el resto; si con eso queda pagada, cierra la ventana y vuelve a abrirla para decirlo.'
        }`,
      }
    }
  }
  const { data, error } = await supabase.rpc('registrar_devolucion_compra', {
    p_id: d.id,
    p_orden_compra: d.orden_compra_id,
    p_fecha: d.fecha,
    p_monto: d.monto,
    p_operacion: d.operacion || null,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
    p_deja_pagada: d.deja === '' ? null : d.deja === 'si',
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La devolución no se registró. Recarga la pantalla.' }

  const [caja, situacion] = await Promise.all([
    cajaTrasElPago('DEVOLUCION_ORDEN_COMPRA', d.id, d.caja_id, d.fecha, 'devolucion'),
    situacionDeLaCompra(supabase, d.orden_compra_id),
  ])
  repintarPagosDeCompra()
  return { ok: true, mensaje: `Devolución registrada. ${queQuedaTrasDevolver(situacion)} ${caja}`.trim() }
}

/** Anular con su motivo una devolución mal registrada: su ingreso sale de la caja. Mismo permiso que `anular_devolucion_compra`. */
export async function anularDevolucionCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  const analisis = z.object({ id: z.guid(), motivo: MOTIVO }).safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_devolucion_compra', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'La devolución no se anuló. Recarga la pantalla.' }
  const { data: devolucion, error: errorDevolucion } = await supabase
    .from('devoluciones_orden_compra')
    .select('orden_compra_id')
    .eq('id', analisis.data.id)
    .maybeSingle()
  if (errorDevolucion) console.error('anularDevolucionCompra: no se pudo leer la devolución anulada', errorDevolucion)
  const [caja, situacion] = await Promise.all([
    cajaTrasAnular('DEVOLUCION_ORDEN_COMPRA', analisis.data.id, 'devolucion'),
    devolucion ? situacionDeLaCompra(supabase, devolucion.orden_compra_id) : Promise.resolve(null),
  ])
  repintarPagosDeCompra()
  const sinLeer = situacion ? '' : 'No se pudo leer cómo quedó la OC: mírala en «OC con boleta».'
  return { ok: true, mensaje: `Devolución anulada. ${queQuedaTrasDevolver(situacion) || sinLeer} ${caja}`.trim() }
}

/**
 * Lo que dice el aviso después de registrar o anular una devolución, leído de
 * la base: lo pagado de más que queda, lo que le falta a su factura (también a
 * la de otra moneda que ya no espera nada de la boleta), lo que queda para la
 * factura que falta o, sin factura, si la OC está pagada o lo que le queda por
 * pagar. Si no se pudo leer, no se adivina.
 */
function queQuedaTrasDevolver(s: SituacionDePago | null): string {
  if (!s) return ''
  const m = s.moneda === 'USD' ? 'USD' : 'PEN'
  const deMas = Number(s.de_mas ?? 0)
  if (deMas > 0) return `Quedan ${moneda(deMas, m)} pagados de más.`
  if (s.otra_moneda) {
    return `Quedan ${moneda(Number(s.sin_tomar ?? 0), m)} pagados por la boleta sin pasar a su factura ${s.otra_factura ?? s.factura}.`
  }
  if (s.factura) {
    const saldo = Number(s.factura_saldo ?? 0)
    if (saldo > 0) {
      return `Su factura ${s.factura} ahora toma ${moneda(Number(s.aplicado ?? 0), m)} y le faltan ${moneda(saldo, m)}, que se pagan en «Facturas por pagar».`
    }
    // Su factura en otra moneda ya no espera nada de la boleta: debe lo suyo.
    const otraSaldo = Number(s.otra_saldo ?? 0)
    if (otraSaldo > 0 && s.otra_factura) {
      const otra = m === 'USD' ? 'PEN' : 'USD'
      return `Su factura ${s.otra_factura}, en ${nombreMoneda(otra)}, ya no espera nada de lo pagado por la boleta: le faltan ${moneda(otraSaldo, otra)}, que se pagan en «Facturas por pagar».`
    }
    // Sus facturas la cubren en parte: nunca hubo nada pagado de más, lo que queda es para la que falta.
    if (!s.entera) {
      const sinTomar = Number(s.sin_tomar ?? 0)
      return sinTomar > 0
        ? `Quedan ${moneda(sinTomar, m)} pagados por la boleta, que tomará la factura que falta.`
        : 'No queda nada pagado por la boleta para la factura que falta: se pagará por ella.'
    }
    return 'Ya no queda nada pagado de más.'
  }
  if (s.cancelada) return 'La OC queda pagada.'
  // Como la tarjeta: devuelta entera y sin comprobante en camino, no se le debe hasta que la vuelva a cobrar.
  if (!s.en_camino && Number(s.neto ?? 0) <= 0 && Number(s.devuelto ?? 0) > 0) {
    return 'El proveedor devolvió todo lo pagado: la OC queda devuelta y se paga de nuevo solo si te la vuelve a cobrar.'
  }
  return `A la OC le quedan ${moneda(Number(s.saldo ?? 0), m)} por pagar.`
}

/**
 * Tesorería pasa a una factura lo pagado por la boleta (undécima vuelta): a su
 * factura en otra moneda, al cambio que reconoce el proveedor, o a otra factura
 * suya en que descuenta lo pagado de más, con la nota de crédito o el documento
 * del descuento ya subido a `pagos-facturas/{factura}/…` (DKS, 2026-10-21). No
 * mueve la caja: el dinero ya salió. Mismo permiso que `tomar_pago_de_la_boleta`
 * (`tesoreria.registrar_pagos`). El id llega de la pantalla: un reintento no lo
 * pasa dos veces.
 */
export async function tomarPagoDeLaBoleta(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  const importe = (que: string) =>
    z.coerce.number(`Escribe ${que}.`).positive(`Escribe ${que}.`).multipleOf(0.01, 'Los importes van en dos decimales.')
  const analisis = z
    .object({
      id: z.guid(),
      orden_compra_id: z.guid(),
      factura_id: z.guid('Elige la factura.'),
      monto_boleta: importe('lo que sale de lo pagado por la boleta'),
      monto_factura: importe('lo que toma la factura'),
      ruta: z.string().min(1).max(200).optional(),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_compra_id: dato(formulario, 'orden_compra_id'),
      factura_id: dato(formulario, 'factura_id'),
      monto_boleta: dato(formulario, 'monto_boleta'),
      monto_factura: dato(formulario, 'monto_factura'),
      ruta: dato(formulario, 'ruta') || undefined,
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa los montos.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('tomar_pago_de_la_boleta', {
    p_id: d.id,
    p_compra: d.orden_compra_id,
    p_factura: d.factura_id,
    p_monto_boleta: d.monto_boleta,
    p_monto_factura: d.monto_factura,
    p_ruta: d.ruta,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La factura no tomó lo pagado por la boleta. Recarga la pantalla.' }
  repintarPagosDeCompra()
  return { ok: true, mensaje: await loQueTomoLaFactura(supabase, d) }
}

/**
 * Lo que dice el aviso después de pasar lo pagado por la boleta a una factura,
 * leído de la base: los montos son los de la toma que quedó (sus filas
 * comparten factura, quién y la hora de su transacción), no los del
 * formulario. Antes los del formulario: un reintento con otros montos los
 * anunciaba aunque la base guardara los primeros (undécima pasada).
 */
async function loQueTomoLaFactura(
  supabase: Awaited<ReturnType<typeof createClient>>,
  d: { id: string; factura_id: string; orden_compra_id: string },
): Promise<string> {
  const [factura, cuenta, oc, toma] = await Promise.all([
    supabase.from('adquisiciones').select('numero_documento, moneda').eq('id', d.factura_id).maybeSingle(),
    supabase.from('v_cuentas_pagar').select('saldo').eq('id', d.factura_id).maybeSingle(),
    supabase.from('ordenes_compra_materiales').select('moneda').eq('id', d.orden_compra_id).maybeSingle(),
    supabase.from('pagos_adquisicion').select('registrado_por, creado_en').eq('id', d.id).maybeSingle(),
  ])
  const filas = toma.data
    ? await supabase.from('pagos_adquisicion').select('monto, monto_de_la_boleta').eq('adquisicion_id', d.factura_id)
        .eq('registrado_por', toma.data.registrado_por).eq('creado_en', toma.data.creado_en).not('pago_orden_compra_id', 'is', null)
    : null
  const error = factura.error ?? cuenta.error ?? oc.error ?? toma.error ?? filas?.error
  if (error || !factura.data || !cuenta.data || !oc.data || !filas?.data?.length) {
    if (error) console.error('No se pudo leer cómo quedó la factura que tomó lo pagado por la boleta', error)
    return 'Listo: la factura tomó lo pagado por la boleta. Mírala en «Facturas por pagar».'
  }
  const montoFactura = filas.data.reduce((s, f) => s + Number(f.monto), 0)
  const montoBoleta = filas.data.reduce((s, f) => s + Number(f.monto_de_la_boleta ?? 0), 0)
  const mf = factura.data.moneda === 'USD' ? 'USD' : 'PEN'
  const mo = oc.data.moneda === 'USD' ? 'USD' : 'PEN'
  // En otra moneda, con el cambio que salió de los dos montos: soles por dólar.
  const cambio =
    mf === mo
      ? ''
      : ` (${moneda(montoBoleta, mo)}, a S/ ${(mf === 'USD' ? montoBoleta / montoFactura : montoFactura / montoBoleta).toFixed(3)} por dólar)`
  const saldo = Number(cuenta.data.saldo ?? 0)
  const resto = saldo > 0 ? ` Le faltan ${moneda(saldo, mf)}: se pagan en «Facturas por pagar».` : ' Queda pagada.'
  return `La factura ${factura.data.numero_documento} toma ${moneda(montoFactura, mf)} de lo pagado por la boleta${cambio}.${resto}`
}

/**
 * Deshacer lo que Tesorería pasó a mano de la boleta a una factura: la factura
 * vuelve a deberlo y lo pagado por la boleta queda sin pasar a ninguna. Mismo
 * permiso que `soltar_pago_de_la_boleta` (`tesoreria.registrar_pagos`).
 */
export async function soltarPagoDeLaBoleta(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.registrar_pagos')) return { ok: false, error: NO_PAGA_COMPRAS }
  const analisis = z
    .object({ orden_compra_id: z.guid(), factura_id: z.guid(), motivo: z.string().min(10, 'Cuenta por qué se deshace, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.') })
    .safeParse({ orden_compra_id: dato(formulario, 'orden_compra_id'), factura_id: dato(formulario, 'factura_id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('soltar_pago_de_la_boleta', { p_compra: d.orden_compra_id, p_factura: d.factura_id, p_motivo: d.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.factura_id) return { ok: false, error: 'La toma no se deshizo. Recarga la pantalla.' }
  repintarPagosDeCompra()
  const [factura, cuenta] = await Promise.all([
    supabase.from('adquisiciones').select('numero_documento, moneda').eq('id', d.factura_id).maybeSingle(),
    supabase.from('v_cuentas_pagar').select('saldo').eq('id', d.factura_id).maybeSingle(),
  ])
  if (factura.error || cuenta.error || !factura.data || !cuenta.data) {
    if (factura.error || cuenta.error) console.error('soltarPagoDeLaBoleta: no se pudo leer cómo quedó la factura', factura.error ?? cuenta.error)
    return { ok: true, mensaje: 'Toma deshecha: lo pagado por la boleta queda sin pasar a ninguna factura. No se pudo leer cuánto debe ahora la factura: mírala en «Facturas por pagar».' }
  }
  const m = factura.data.moneda === 'USD' ? 'USD' : 'PEN'
  return {
    ok: true,
    mensaje: `Toma deshecha: la factura ${factura.data.numero_documento} vuelve a deber ${moneda(Number(cuenta.data.saldo ?? 0), m)}, y lo pagado por la boleta queda sin pasar a ninguna factura.`,
  }
}

const NO_PAGA_SERVICIOS = 'Los pagos de servicio los registra Tesorería.'

/**
 * Lo que falta de la orden de servicio, y si «Pagos de servicio» la sigue
 * ofreciendo para pagar: aprobada, sin cerrar, con algo por pagar y, si lleva
 * detracción, con el tipo de cambio con que se calcula.
 */
async function loQueFaltaDelServicio(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const [saldos, orden] = await Promise.all([
    supabase.rpc('saldos_de_servicios', { p_ids: [id] }),
    supabase.from('ordenes_servicio').select('estado, aprobacion, detraccion_afecta, total_con_igv_pen').eq('id', id).maybeSingle(),
  ])
  const s = saldos.data?.[0]
  const os = orden.data
  const alProveedor = Number(s?.saldo_proveedor ?? 0)
  const deDetraccion = Number(s?.saldo_detraccion ?? 0)
  const vigente = os !== null && os.estado !== 'ANULADA' && os.aprobacion === 'APROBADA' && !(os.detraccion_afecta && os.total_con_igv_pen === null)
  return {
    error: saldos.error ?? orden.error,
    alProveedor,
    deDetraccion,
    moneda: s?.moneda === 'USD' ? ('USD' as const) : ('PEN' as const),
    pagada: s?.cancelada ?? false,
    porPagar: vigente && s !== undefined && !s.cancelada && (alProveedor > 0 || deDetraccion > 0),
  }
}

/**
 * Tesorería paga una orden de servicio aprobada, con su comprobante ya subido a
 * `pagos-servicio/{orden de servicio}/…`, desde la cuenta de la caja que eligió:
 * la base deja ahí su egreso (migración 20261019100000). Mismo permiso que
 * `registrar_pago_servicio` (`tesoreria.pagar_servicios`). El id llega de la
 * pantalla: un reintento no registra otro.
 */
export async function registrarPagoServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.pagar_servicios')) return { ok: false, error: NO_PAGA_SERVICIOS }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const analisis = z
    .object({
      id: z.guid(),
      orden_servicio_id: z.guid(),
      fecha_pago: z.iso.date('Elige el día del pago.'),
      monto: z.coerce.number('Escribe lo que se pagó.').positive('Escribe lo que se pagó.').multipleOf(0.01, 'El importe va en dos decimales.'),
      cancela: z.enum(['si', 'no'], 'Indica si este pago cancela la orden de servicio.'),
      destino: z.enum(['PROVEEDOR', 'DETRACCION'], 'Elige a quién le pagas: al proveedor o la detracción.'),
      operacion: z.string().max(60, 'El número de operación pasa de 60 caracteres.'),
      comprobante: z.string().max(30, 'El número del comprobante del proveedor pasa de 30 caracteres.'),
      ruta: z.string().min(1, 'Adjunta el comprobante del pago.').max(200),
      falta_al_abrir: LO_QUE_FALTABA,
      detraccion_al_abrir: LO_QUE_FALTABA,
      ...camposDeLaCuenta('pago'),
    })
    .safeParse({
      id: dato(formulario, 'id'),
      orden_servicio_id: dato(formulario, 'orden_servicio_id'),
      destino: dato(formulario, 'destino'),
      fecha_pago: dato(formulario, 'fecha_pago'),
      monto: dato(formulario, 'monto'),
      cancela: dato(formulario, 'cancela'),
      operacion: dato(formulario, 'operacion'),
      comprobante: dato(formulario, 'comprobante'),
      ruta: dato(formulario, 'ruta'),
      falta_al_abrir: dato(formulario, 'falta_al_abrir'),
      detraccion_al_abrir: dato(formulario, 'detraccion_al_abrir'),
      ...leerCuenta(formulario),
    })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el pago.' }
  const d = analisis.data
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, 'pago')
  if (entretanto) return { ok: false, error: entretanto }

  const supabase = await createClient()
  // «Sí, queda pagada» sale sola del importe: con la orden de antes, cerraría una que todavía se debe.
  if (d.cancela === 'si') {
    const falta = await loQueFaltaDelServicio(supabase, d.orden_servicio_id)
    if (falta.error) return { ok: false, error: mensajeDeError(falta.error) }
    // La que ya se cerró con menos, o se anuló, no «falta más»: por qué no se paga lo dice la base.
    if (falta.porPagar && faltaMasQueAlAbrir(falta.alProveedor, d.falta_al_abrir)) {
      const alDia = seRepinta(formulario, true)
      if (alDia) revalidatePath('/tesoreria/pagos-de-servicio')
      return { ok: false, error: cambioLoQueFalta(`faltan ${moneda(falta.alProveedor, falta.moneda)} para el proveedor`, 'pagada', alDia ? undefined : VUELVE_A_CARGAR) }
    }
  }
  const { data, error } = await supabase.rpc('registrar_pago_servicio', {
    p_id: d.id,
    p_orden_servicio: d.orden_servicio_id,
    p_fecha_pago: d.fecha_pago,
    p_monto: d.monto,
    p_cancela: d.cancela === 'si',
    p_operacion: d.operacion || null,
    p_comprobante: d.comprobante || null,
    p_ruta: d.ruta,
    p_caja: d.caja_id,
    p_monto_cuenta: montoDeLaCuenta(d.monto_cuenta),
    p_destino: d.destino,
  })
  if (error) {
    const falta = await loQueFaltaDelServicio(supabase, d.orden_servicio_id)
    if (seRepinta(formulario, falta.porPagar, error.message)) revalidatePath('/tesoreria/pagos-de-servicio')
    const cambio = cambioDesdeQueAbrio(falta.alProveedor, d.falta_al_abrir) || cambioDesdeQueAbrio(falta.deDetraccion, d.detraccion_al_abrir)
    return rechazoDeLaBase(formulario, falta.porPagar, cambio, error)
  }
  if (data !== d.id) return { ok: false, error: 'El pago no se registró. Recarga la pantalla.' }

  const caja = await cajaTrasElPago('PAGO_ORDEN_SERVICIO', d.id, d.caja_id, d.fecha_pago, 'pago')
  revalidatePath('/tesoreria/pagos-de-servicio')
  revalidatePath('/compras/servicios')
  revalidatePath('/tesoreria/caja-diaria')
  // La que no lleva IGV queda pagada en cuanto se completa su monto, aunque se diga que es a cuenta.
  const pagada = d.cancela === 'si' || (await loQueFaltaDelServicio(supabase, d.orden_servicio_id)).pagada
  const pagado = pagada ? 'Pago registrado: la orden de servicio queda cancelada.' : 'Pago a cuenta registrado.'
  return { ok: true, mensaje: `${pagado} ${caja}`.trim() }
}

/** Anular con su motivo un pago de servicio mal registrado. Mismo permiso que `anular_pago_servicio`. */
export async function anularPagoServicio(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'tesoreria.pagar_servicios')) return { ok: false, error: NO_PAGA_SERVICIOS }
  const analisis = z
    .object({ id: z.guid(), motivo: z.string().min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.').max(500, 'El motivo pasa de 500 caracteres.') })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anular_pago_servicio', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pago no se anuló. Recarga la pantalla.' }

  revalidatePath('/tesoreria/pagos-de-servicio')
  revalidatePath('/compras/servicios')
  const caja = await cajaTrasAnular('PAGO_ORDEN_SERVICIO', analisis.data.id, 'pago')
  revalidatePath('/tesoreria/caja-diaria')
  return { ok: true, mensaje: `Pago anulado: la orden de servicio vuelve a quedar por pagar. ${caja}`.trim() }
}
