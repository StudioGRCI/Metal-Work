'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, yaEntroLaPrimeraVez, type ResultadoAccion } from '@/lib/acciones'
import { camposDeLaCuenta, leerCuenta, loAnotadoEntretanto, montoDeLaCuenta, SIN_CAJA } from '@/lib/caja-del-pago'
import { esDeOtroDespliegue } from '@/lib/compilacion'
import { cajaTrasAnular, cajaTrasElPago } from '@/lib/datos/caja'
import { pagadoEnOtraMoneda, pagadoEnSuMoneda, pagoDePoliza, polizaDeLaLista, YA_NO_ESTA_EN_LA_LISTA, type TipoPoliza } from '@/lib/dominio/activos'
import { cambioDesdeQueAbrio, cambioLoQueFalta, rechazoConConsejo, VUELVE_A_CARGAR } from '@/lib/dominio/finanzas'
import { hoyLima, moneda } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/*
 * El control de activos (observaciones de Administración, entrega 5; migración
 * 20261213100000). Cada acción exige el mismo permiso que la función de la base
 * que llama: `activos.gestionar` (Administración) para el activo, sus pólizas,
 * su venta y sus documentos; `activos.pagar` (Tesorería) para los pagos. Las
 * tablas no tienen políticas de escritura: todo pasa por esas funciones.
 * Cada pago sale de una cuenta de la caja diaria, y el cobro de la venta entra a
 * una (migración 20270104300000): piden también `tesoreria.caja`.
 */

const SOLO_ADMINISTRACION = 'Los activos los registra Administración.'
const SOLO_TESORERIA = 'Los pagos de los activos los registra Tesorería, con su comprobante.'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}
const vacio = (v: string) => (v === '' ? null : v)
const DIA = /^\d{4}-\d{2}-\d{2}$/
const fechaOpcional = z.string().refine((v) => v === '' || DIA.test(v))
const montoOpcional = z.string().refine((v) => v === '' || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) <= 999999999999))
const ruta = z.string().max(300)

function alDia() {
  revalidatePath('/activos', 'layout')
}

function alDiaConLaCaja() {
  alDia()
  revalidatePath('/tesoreria/caja-diaria')
}

/** Da de alta un activo (con `alta`) o corrige uno en uso. Devuelve su id para ir a su ficha. */
export async function guardarActivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion<{ id: string }>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({
    id: z.guid(),
    alta: z.enum(['1', '0']),
    tipo: z.enum(['VEHICULO', 'MAQUINARIA', 'EQUIPO', 'OTRO']),
    descripcion: z.string().min(3).max(120),
    marca: z.string().max(60),
    modelo: z.string().max(80),
    anio: z.string().refine((a) => a === '' || /^\d{4}$/.test(a)),
    color: z.string().max(40),
    placa: z.string().max(12),
    vin: z.string().max(25),
    motor: z.string().max(30),
    fecha_adquisicion: fechaOpcional,
    valor: montoOpcional,
    moneda: z.enum(['PEN', 'USD']),
    a_cargo_de: z.string().max(120),
    notas: z.string().max(1000),
  }).safeParse(Object.fromEntries(
    ['id', 'alta', 'tipo', 'descripcion', 'marca', 'modelo', 'anio', 'color', 'placa', 'vin', 'motor', 'fecha_adquisicion', 'valor', 'moneda', 'a_cargo_de', 'notas']
      .map((k) => [k, dato(formulario, k)]),
  ))
  if (!v.success) {
    return { ok: false, error: 'Revisa qué es el activo (3 a 120 caracteres), el año (cuatro cifras), la placa, el VIN, la fecha y el valor de adquisición.' }
  }
  const d = v.data
  const db = await createClient()
  const { data, error } = await db.rpc('activos_guardar', {
    p_id: d.id,
    p_alta: d.alta === '1',
    p_tipo: d.tipo,
    p_descripcion: d.descripcion,
    p_marca: vacio(d.marca),
    p_modelo: vacio(d.modelo),
    p_anio: d.anio === '' ? null : Number(d.anio),
    p_color: vacio(d.color),
    p_placa: vacio(d.placa),
    p_vin: vacio(d.vin),
    p_numero_motor: vacio(d.motor),
    p_fecha_adquisicion: vacio(d.fecha_adquisicion),
    p_valor: d.valor === '' ? null : Number(d.valor),
    p_moneda: d.valor === '' ? null : d.moneda,
    p_a_cargo_de: vacio(d.a_cargo_de),
    p_notas: vacio(d.notas),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: d.alta === '1' ? 'Activo registrado.' : 'Activo corregido.', datos: { id: d.id } }
}

/** Carga el SOAT o el seguro de un activo en uso. La póliza escaneada ya subió a `activos/{id}/…`. */
export async function registrarPoliza(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({
    id: z.guid(),
    activo: z.guid(),
    tipo: z.enum(['SOAT', 'SEGURO']),
    aseguradora: z.string().min(2).max(80),
    numero: z.string().max(40),
    desde: z.string().regex(DIA),
    hasta: z.string().regex(DIA),
    monto: montoOpcional,
    moneda: z.enum(['PEN', 'USD']),
    ruta,
    nombre: z.string().max(200),
  }).safeParse(Object.fromEntries(['id', 'activo', 'tipo', 'aseguradora', 'numero', 'desde', 'hasta', 'monto', 'moneda', 'ruta', 'nombre'].map((k) => [k, dato(formulario, k)])))
  if (!v.success) return { ok: false, error: 'Revisa la aseguradora, desde y hasta cuándo vale, y la prima.' }
  const d = v.data
  const db = await createClient()
  const { data, error } = await db.rpc('activos_registrar_poliza', {
    p_id: d.id,
    p_activo: d.activo,
    p_tipo: d.tipo,
    p_aseguradora: d.aseguradora,
    p_numero: vacio(d.numero),
    p_desde: d.desde,
    p_hasta: d.hasta,
    p_monto: d.monto === '' ? null : Number(d.monto),
    p_moneda: d.monto === '' ? null : d.moneda,
    p_documento_ruta: vacio(d.ruta),
    p_documento_nombre: d.ruta === '' ? null : d.nombre || 'póliza',
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: `${d.tipo === 'SOAT' ? 'SOAT' : 'Seguro'} cargado: Tesorería recibió el aviso para pagarlo.` }
}

/** La venta o el traspaso: el activo pasa a «vendido» o «traspasado». */
export async function registrarTransferencia(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({
    id: z.guid(),
    activo: z.guid(),
    tipo: z.enum(['VENTA', 'TRASPASO']),
    fecha: z.string().regex(DIA),
    adquirente: z.string().min(3).max(160),
    documento: z.string().max(20),
    monto: montoOpcional,
    moneda: z.enum(['PEN', 'USD']),
    notaria: z.string().max(120),
    notas: z.string().max(1000),
  }).safeParse(Object.fromEntries(['id', 'activo', 'tipo', 'fecha', 'adquirente', 'documento', 'monto', 'moneda', 'notaria', 'notas'].map((k) => [k, dato(formulario, k)])))
  if (!v.success) return { ok: false, error: 'Revisa la fecha, a quién (3 a 160 caracteres), su documento y el monto.' }
  const d = v.data
  const db = await createClient()
  const { data, error } = await db.rpc('activos_registrar_transferencia', {
    p_id: d.id,
    p_activo: d.activo,
    p_tipo: d.tipo,
    p_fecha: d.fecha,
    p_adquirente: d.adquirente,
    p_documento: vacio(d.documento),
    p_monto: d.monto === '' ? null : Number(d.monto),
    p_moneda: d.monto === '' ? null : d.moneda,
    p_notaria: vacio(d.notaria),
    p_notas: vacio(d.notas),
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: `${d.tipo === 'VENTA' ? 'Venta registrada' : 'Traspaso registrado'}: Contabilidad, Tesorería y Gerencia recibieron el aviso. Adjunta los documentos notariales.` }
}

/** La tarjeta de propiedad o un documento notarial. El archivo ya subió a `activos/{id}/…`. */
export async function adjuntarDocumento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({
    id: z.guid(),
    activo: z.guid(),
    transferencia: z.union([z.guid(), z.literal('')]),
    tipo: z.enum(['TARJETA_DE_PROPIEDAD', 'NOTARIAL', 'OTRO']),
    titulo: z.string().min(3).max(120),
    ruta: ruta.min(1),
    nombre: z.string().max(200),
  }).safeParse(Object.fromEntries(['id', 'activo', 'transferencia', 'tipo', 'titulo', 'ruta', 'nombre'].map((k) => [k, dato(formulario, k)])))
  if (!v.success) return { ok: false, error: 'Escribe qué documento es (3 a 120 caracteres) y adjunta el archivo.' }
  const d = v.data
  const db = await createClient()
  const { data, error } = await db.rpc('activos_adjuntar_documento', {
    p_id: d.id,
    p_activo: d.activo,
    p_transferencia: vacio(d.transferencia),
    p_tipo: d.tipo,
    p_titulo: d.titulo,
    p_ruta: d.ruta,
    p_nombre: d.nombre || 'documento',
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: 'Documento adjunto.' }
}

/**
 * Lo pagado de la póliza, si todavía se debe (sin anular y sin un pago que la
 * deje pagada) y si la pantalla de detrás la sigue ofreciendo: la ficha, mientras
 * se deba; la lista de «Control de activos», además, mientras sea la que vale de
 * un activo en uso. Si no, su fila se va y se lleva la ventana.
 */
async function loPagadoDeLaPoliza(db: Awaited<ReturnType<typeof createClient>>, id: string, desdeLaLista: boolean) {
  const { data: p, error } = await db.from('activo_polizas')
    .select('tipo,monto,moneda,anulada_en,pagos:activo_pagos!activo_pagos_poliza_id_fkey(monto,moneda,cancela,anulado_en),activo:activos!activo_polizas_activo_id_fkey(estado,polizas:activo_polizas!activo_polizas_activo_id_fkey(id,tipo,vigente_hasta,anulada_en))').eq('id', id).maybeSingle()
  const vivos = (p?.pagos ?? []).filter((g) => !g.anulado_en)
  const porPagar = p !== null && !p.anulada_en && pagoDePoliza(p, vivos).etiqueta !== 'Pagado'
  const enLaLista = Boolean(p?.activo && polizaDeLaLista(p.activo, p.tipo as TipoPoliza, hoyLima())?.id === id)
  return {
    error,
    p,
    pagado: p ? pagadoEnSuMoneda(p, vivos) : 0,
    pagadoOtra: p ? pagadoEnOtraMoneda(p, vivos) : 0,
    porPagar,
    aLaVista: porPagar && (!desdeLaLista || enLaLista),
  }
}

/** Tesorería registra un pago (o el cobro de la venta) con su comprobante, que ya subió a `activos/{id}/…`. */
export async function registrarPagoDeActivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.pagar')) return { ok: false, error: SOLO_TESORERIA }
  if (!puede(perfil, 'tesoreria.caja')) return { ok: false, error: SIN_CAJA }
  const v = z.object({
    id: z.guid(),
    activo: z.guid(),
    // «poliza:<id>», «transferencia:<id>:<concepto>» o «<concepto>» del activo.
    destino: z.string().max(120),
    fecha: z.string().regex(DIA),
    monto: montoOpcional.refine((m) => m !== ''),
    moneda: z.enum(['PEN', 'USD']),
    descripcion: z.string().max(300),
    ruta: ruta.min(1),
    nombre: z.string().max(200),
    cancela: z.enum(['', 'si']),
    // Lo que la ventana mostraba pagado de la póliza, en la moneda de la prima y en la otra; vacío, desde una pestaña de antes de que se mandara.
    pagado_al_abrir: z.string().regex(/^(\d+(\.\d+)?)?$/),
    pagado_otra_al_abrir: z.string().regex(/^(\d+(\.\d+)?)?$/),
  }).safeParse(Object.fromEntries(['id', 'activo', 'destino', 'fecha', 'monto', 'moneda', 'descripcion', 'ruta', 'nombre', 'cancela', 'pagado_al_abrir', 'pagado_otra_al_abrir'].map((k) => [k, dato(formulario, k)])))
  if (!v.success) return { ok: false, error: 'Revisa qué se pagó, el día, el importe (hasta dos decimales) y el comprobante.' }
  const d = v.data
  const [clase, enlace, conceptoDeVenta] = d.destino.split(':')
  const guid = z.guid()
  let poliza: string | null = null
  let transferencia: string | null = null
  let concepto: string
  if (clase === 'poliza' && guid.safeParse(enlace).success) {
    poliza = enlace
    concepto = conceptoDeVenta === 'SEGURO' ? 'SEGURO' : 'SOAT'
  } else if (clase === 'transferencia' && guid.safeParse(enlace).success && ['NOTARIA', 'COBRO_DE_VENTA', 'IMPUESTO', 'OTRO'].includes(conceptoDeVenta)) {
    transferencia = enlace
    concepto = conceptoDeVenta
  } else if (clase === 'IMPUESTO' || clase === 'OTRO') {
    concepto = clase
  } else {
    return { ok: false, error: 'Elige qué se pagó.' }
  }
  const tipo = concepto === 'COBRO_DE_VENTA' ? 'cobro' : 'pago'
  const c = z.object(camposDeLaCuenta(tipo)).safeParse(leerCuenta(formulario))
  if (!c.success) return { ok: false, error: c.error.issues[0]?.message ?? 'Elige la cuenta de la caja.' }
  // Lo que se anotó a mano con esta ventana abierta: se pregunta antes de sumarlo otra vez.
  const entretanto = await loAnotadoEntretanto(formulario, tipo)
  if (entretanto) return { ok: false, error: entretanto }
  const db = await createClient()
  // Desde una pestaña de otro despliegue no se repinta tras un rechazo: Next recargaría el documento entero, con el motivo.
  const deOtroDespliegue = esDeOtroDespliegue(formulario.get('compilacion'))
  const desdeLaLista = formulario.get('desde_la_lista') === 'si'
  // La marca «queda pagada» sale sola del importe: con la póliza de antes, cerraría una que todavía se debe.
  if (poliza !== null && d.cancela === 'si') {
    const { error: sinLeer, p, pagado, pagadoOtra, porPagar, aLaVista } = await loPagadoDeLaPoliza(db, poliza, desdeLaLista)
    if (sinLeer) return { ok: false, error: mensajeDeError(sinLeer) }
    // Cada moneda por su lado: sumadas, un pago en dólares anulado se tapaba con uno en soles registrado después.
    // La que ya quedó pagada con menos, o se anuló, no «falta más»: por qué no se paga lo dice la base.
    if (p && porPagar && (pagado < Number(d.pagado_al_abrir) - 0.005 || pagadoOtra < Number(d.pagado_otra_al_abrir) - 0.005)) {
      const sePone = aLaVista && !deOtroDespliegue
      if (sePone) alDia()
      const consejo = sePone ? undefined : aLaVista ? VUELVE_A_CARGAR : YA_NO_ESTA_EN_LA_LISTA
      const falta = moneda(Math.max(0, Number(p.monto ?? 0) - pagado), p.moneda === 'USD' ? 'USD' : 'PEN')
      return { ok: false, error: cambioLoQueFalta(`faltan ${falta} de la prima`, 'pagada', consejo), alCerrarSePoneAlDia: !aLaVista && !deOtroDespliegue }
    }
  }
  const { data, error } = await db.rpc('activos_registrar_pago', {
    p_id: d.id,
    p_activo: d.activo,
    p_poliza: poliza,
    p_transferencia: transferencia,
    p_concepto: concepto,
    p_fecha: d.fecha,
    p_monto: Number(d.monto),
    p_moneda: d.moneda,
    p_descripcion: vacio(d.descripcion),
    p_ruta: d.ruta,
    p_nombre: d.nombre || 'comprobante',
    p_cancela: poliza !== null && d.cancela === 'si',
    p_caja: c.data.caja_id,
    p_monto_cuenta: montoDeLaCuenta(c.data.monto_cuenta),
  })
  if (error) {
    if (poliza === null) return { ok: false, error: rechazoConConsejo(error, null), alCerrarSePoneAlDia: !deOtroDespliegue }
    // La ventana sigue abierta con lo que faltaba antes: se pone al día si la póliza todavía se paga. Si ya no, su
    // fila se va de la pantalla y se llevaba la ventana con el motivo a medio leer (auditoría del 2026-12-23): al cerrarla.
    const { pagado, pagadoOtra, porPagar, aLaVista } = await loPagadoDeLaPoliza(db, poliza, desdeLaLista)
    if (aLaVista && !deOtroDespliegue && !yaEntroLaPrimeraVez(error.message)) alDia()
    const cambio = cambioDesdeQueAbrio(pagado, d.pagado_al_abrir) || cambioDesdeQueAbrio(pagadoOtra, d.pagado_otra_al_abrir)
    const consejo = !porPagar ? null : !aLaVista ? YA_NO_ESTA_EN_LA_LISTA : deOtroDespliegue && cambio ? VUELVE_A_CARGAR : null
    return {
      ok: false,
      error: rechazoConConsejo(error, consejo),
      alCerrarSePoneAlDia: !aLaVista && !deOtroDespliegue,
    }
  }
  if (data !== d.id) return { ok: false, error: NO_TOCO_NADA }
  const caja = await cajaTrasElPago(tipo === 'cobro' ? 'COBRO_VENTA_ACTIVO' : 'PAGO_ACTIVO', d.id, c.data.caja_id, d.fecha, tipo)
  alDiaConLaCaja()
  return { ok: true, mensaje: `${tipo === 'cobro' ? 'Cobro registrado con su comprobante.' : 'Pago registrado con su comprobante.'} ${caja}`.trim() }
}

/*
 * Lo que se anula con motivo y queda a la vista: la póliza, la venta, el
 * documento (Administración), el pago (Tesorería), y la baja del activo.
 */
const ANULAR = {
  poliza: { permiso: 'activos.gestionar', funcion: 'activos_anular_poliza', listo: 'Póliza anulada: queda a la vista con su motivo.' },
  transferencia: { permiso: 'activos.gestionar', funcion: 'activos_anular_transferencia', listo: 'Venta o traspaso anulado: el activo vuelve a estar en uso.' },
  documento: { permiso: 'activos.gestionar', funcion: 'activos_quitar_documento', listo: 'Documento quitado: queda a la vista con su motivo.' },
  pago: { permiso: 'activos.pagar', funcion: 'activos_anular_pago', listo: 'Pago anulado: queda a la vista con su motivo.' },
  baja: { permiso: 'activos.gestionar', funcion: 'activos_dar_de_baja', listo: 'Activo dado de baja.' },
} as const

export async function anularEnActivos(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  const v = z.object({
    que: z.enum(['poliza', 'transferencia', 'documento', 'pago', 'baja']),
    id: z.guid(),
    motivo: z.string().min(5).max(300),
  }).refine((d) => d.que !== 'pago' || d.motivo.length >= 10).safeParse({ que: dato(formulario, 'que'), id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  // El del pago anula también su movimiento de caja, que pide un motivo de 10.
  if (!v.success) return { ok: false, error: `Escribe el motivo (de ${dato(formulario, 'que') === 'pago' ? 10 : 5} a 300 caracteres).` }
  const a = ANULAR[v.data.que]
  if (!puede(perfil, a.permiso)) return { ok: false, error: a.permiso === 'activos.pagar' ? SOLO_TESORERIA : SOLO_ADMINISTRACION }
  const db = await createClient()
  const { data, error } = await db.rpc(a.funcion, { p_id: v.data.id, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }
  if (v.data.que !== 'pago') {
    alDia()
    return { ok: true, mensaje: a.listo }
  }
  // Un pago o el cobro de la venta: el id es de uno solo de los dos orígenes.
  const [delPago, delCobro] = await Promise.all([
    cajaTrasAnular('PAGO_ACTIVO', v.data.id, 'pago'),
    cajaTrasAnular('COBRO_VENTA_ACTIVO', v.data.id, 'cobro'),
  ])
  alDiaConLaCaja()
  return { ok: true, mensaje: `${a.listo} ${delPago || delCobro}`.trim() }
}

/** Si la baja fue un error. */
export async function reactivarActivo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({ id: z.guid(), motivo: z.string().min(5).max(300) })
    .safeParse({ id: dato(formulario, 'id'), motivo: dato(formulario, 'motivo') })
  if (!v.success) return { ok: false, error: 'Escribe por qué vuelve a usarse (de 5 a 300 caracteres).' }
  const db = await createClient()
  const { data, error } = await db.rpc('activos_reactivar', { p_id: v.data.id, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.id) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: 'Activo reactivado: vuelve a estar en uso.' }
}

/** Administración sube el escaneo de una póliza que se cargó sin él; ya está en `activos/{póliza}/…`. */
export async function adjuntarPoliza(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'activos.gestionar')) return { ok: false, error: SOLO_ADMINISTRACION }
  const v = z.object({ poliza: z.guid(), ruta: ruta.min(1), nombre: z.string().max(200) })
    .safeParse({ poliza: dato(formulario, 'poliza'), ruta: dato(formulario, 'ruta'), nombre: dato(formulario, 'nombre') })
  if (!v.success) return { ok: false, error: 'Falta la póliza escaneada: elige el PDF o la foto.' }
  const db = await createClient()
  const { data, error } = await db.rpc('activos_adjuntar_poliza', { p_poliza: v.data.poliza, p_ruta: v.data.ruta, p_nombre: v.data.nombre || 'póliza' })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.poliza) return { ok: false, error: NO_TOCO_NADA }
  alDia()
  return { ok: true, mensaje: 'Póliza escaneada adjunta.' }
}
