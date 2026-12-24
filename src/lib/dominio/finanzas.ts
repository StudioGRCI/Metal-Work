/**
 * Lo que comparten las pantallas de Facturación (Contabilidad) y de Tesorería.
 * Puro, sin consultas: lo usan el servidor y el navegador. Las mismas cifras
 * las exige la base (migraciones 20261015120000 a 20261015124000).
 */

import { mensajeDeError, pudoHaberEntrado, SIN_RESPUESTA_DE_LA_BASE, yaEntroLaPrimeraVez } from '@/lib/acciones'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { moneda, parteDe, porcentaje } from '@/lib/format'

type Tono = 'neutro' | 'exito' | 'aviso' | 'peligro' | 'info' | 'acento'

/** El bucket privado de las facturas de venta: la ruta es `{factura}/{archivo}.pdf`. */
export const BUCKET_FACTURAS_VENTA = 'facturas-venta'

/** El bucket privado de los vouchers de cobro de las facturas de venta: la ruta es `{factura}/{archivo}`. */
export const BUCKET_COBROS_VENTA = 'cobros-venta'

/** El bucket privado de los comprobantes de pago de servicio: la ruta es `{orden de servicio}/{archivo}`. */
export const BUCKET_PAGOS_SERVICIO = 'pagos-servicio'

/** El bucket privado de los vouchers con que Tesorería paga las facturas de compra: la ruta es `{factura}/{archivo}`. */
export const BUCKET_PAGOS_FACTURAS = 'pagos-facturas'

/** El bucket privado de los vouchers con que Tesorería paga las OC con boleta: la ruta es `{OC}/{archivo}` (migración 20261020210000). */
export const BUCKET_PAGOS_COMPRAS = 'pagos-compras'

/** La nota de crédito del proveedor (Contabilidad) y la constancia de lo que devolvió de ella (Tesorería), migración 20261022190000. */
export const BUCKET_NOTAS_CREDITO = 'notas-credito'

/** El bucket privado de la factura, el contrato y demás documentos de la OS: la ruta es `{orden de servicio}/{archivo}`. */
export const BUCKET_DOCUMENTOS_SERVICIO = 'documentos-servicio'

/**
 * El cobro o el pago vigente que dejó cerrado el documento contando este. Sin
 * este, el documento seguiría cerrado aunque se deba: la base pide anular
 * primero ese (migración 20270104100000), y la ventana lo dice antes de pedir el
 * motivo. `null` si este se puede anular.
 */
export function elQueCerroContandoEste<T extends { id: string; cancela: boolean; anulado_en: string | null }>(todos: readonly T[], este: T): T | null {
  if (este.cancela) return null
  return todos.find((x) => x.id !== este.id && x.cancela && !x.anulado_en) ?? null
}

/**
 * «Queda pagada» se decide mirando lo que falta, y una ventana abierta de antes
 * puede mostrar menos: si mientras tanto se anuló un pago, cerraría el documento
 * con plata pendiente. La ventana manda lo que mostraba (`falta_al_abrir`) y la
 * acción lo compara con la base antes de cerrar. Pagar menos a sabiendas sigue
 * valiendo.
 */
export function faltaMasQueAlAbrir(ahora: number, alAbrir: string): boolean {
  return alAbrir !== '' && ahora > Number(alAbrir) + 0.005
}

/** El rechazo de la devolución con «Sí, queda pagada» cuando lo pagado cambió con la ventana abierta: la ventana deja de ofrecer el «Sí» hasta reabrirla. */
export const QUEDA_PAGADO_CAMBIO = 'Lo que queda pagado cambió mientras tenías esta ventana abierta:'

/** Qué hacer en una pestaña de otro despliegue: la ventana sigue con lo de antes, y registrarlo otra vez ahí daría lo mismo. */
export const VUELVE_A_CARGAR = 'Copia lo escrito, vuelve a cargar la pantalla y regístralo otra vez.'

/** Lo mismo cuando la pantalla es de antes de una actualización y no manda lo que mostraba. */
export const PANTALLA_DE_ANTES = `Esta pantalla es de antes de una actualización del sistema. ${VUELVE_A_CARGAR}`

/** Cómo empieza ese aviso: la ventana del pago de la OC con boleta lo reconoce y vuelve a preguntar si queda pagada. */
export const FALTA_CAMBIO = 'Lo que falta cambió mientras tenías esta ventana abierta:'

/**
 * Lo que se dice entonces. La pantalla ya vuelve con lo de ahora: `ahora` es
 * «faltan S/ 1,180.00 para el proveedor», y el importe no se parte entre renglones.
 * Si la ventana no se puede poner al día, `consejo` dice qué hacer.
 */
export const cambioLoQueFalta = (ahora: string, queda: 'pagada' | 'cobrada', consejo?: string) =>
  `${FALTA_CAMBIO} ahora ${ahora.replace(/(S\/|US\$) /g, '$1\u00a0')}. ${
    consejo ?? `Revisa el importe y si queda ${queda}, y vuelve a registrarlo.`
  }`

/**
 * El rechazo de la base en una ventana que no se pone al día y ya muestra otra
 * cosa: corregido ahí el importe que dice el aviso, la ventana lo proponía «a
 * cuenta» y la orden quedaba pagada sin cerrar (auditoría del 2026-12-23). Si el
 * envío entró o pudo entrar no lleva consejo: lo que falta cambió por ese mismo
 * pago, y registrarlo otra vez lo duplicaba. La base siempre contesta con un
 * código; sin él contestó la pasarela (un 502 o un 504, con su página en inglés).
 */
export function rechazoConConsejo(error: { message: string; code?: string }, consejo: string | null): string {
  if (!error.code) return SIN_RESPUESTA_DE_LA_BASE
  const motivo = mensajeDeError(error)
  return consejo && !pudoHaberEntrado(motivo) && !yaEntroLaPrimeraVez(motivo) ? `${motivo} ${consejo}` : motivo
}

/** Si lo que muestra la ventana (`alAbrir`) ya no es lo de ahora, más o menos; vacío, no se sabe y se da por igual. */
export const cambioDesdeQueAbrio = (ahora: number, alAbrir: string) => alAbrir !== '' && Math.abs(ahora - Number(alAbrir)) > 0.005

/** Lo que puede pesar una factura o un comprobante. */
export const MAXIMO_MB_FINANZAS = 10

/** Lo que acepta el bucket de pagos de servicio, con la extensión que lleva la ruta. */
export const TIPOS_COMPROBANTE_PAGO: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * En qué va una factura de venta (migración 20261015124000): anulada por
 * Contabilidad, cobrada (un cobro la canceló), con cobros a cuenta o por cobrar.
 */
export function estadoFacturaVenta(f: {
  anulada_en: string | null
  cancelada: boolean | null
  cobrado: number | null
}): { etiqueta: string; tono: Tono } {
  if (f.anulada_en) return { etiqueta: 'Anulada', tono: 'peligro' }
  if (f.cancelada) return { etiqueta: 'Cobrada', tono: 'exito' }
  if (Number(f.cobrado ?? 0) > 0) return { etiqueta: 'Cobro a cuenta', tono: 'info' }
  return { etiqueta: 'Por cobrar', tono: 'aviso' }
}

/**
 * El aviso de Adquisiciones: si el total de la factura calza con el de sus OC
 * (`adquisiciones_control`, migración 20261015122000). Solo avisa; no frena nada.
 */
export const CONTROL_FACTURA_COMPRA: Record<string, { etiqueta: string; tono: Tono }> = {
  CALZA: { etiqueta: 'Calza con sus OC', tono: 'exito' },
  NO_CALZA: { etiqueta: 'No calza con sus OC', tono: 'aviso' },
  SIN_OC: { etiqueta: 'Sin OC', tono: 'neutro' },
  OTRA_MONEDA: { etiqueta: 'OC en otra moneda', tono: 'neutro' },
  SIN_PRECIO: { etiqueta: 'OC sin precio', tono: 'aviso' },
  // Cubre solo una parte de sus OC: las demás partes van en otras facturas (migración 20261016701000).
  PARCIAL: { etiqueta: 'Factura parcial', tono: 'info' },
  // De sus OC no llegó todo (migración 20270122100500): la cobra, o puede cobrarlo y hay que mirarla.
  COBRA_NO_LLEGO: { etiqueta: 'Cobra lo que no llegó', tono: 'aviso' },
  REVISA_NO_LLEGO: { etiqueta: 'Revisa: no llegó todo', tono: 'aviso' },
}

/** Lo que trae `adquisiciones_control` de una factura, lo justo para explicarlo. */
type OrdenParaTexto = {
  numero?: string | null
  referencia?: string | null
  moneda?: string
  con_factura?: boolean
  sin_precio?: boolean
  total: number
  /** Lo que se paga de la OC: su total sin lo que Logística dijo que ya no llega. */
  se_paga?: number
  no_llego_todo?: boolean
  /** Sus facturas y boletas pasan, o pueden pasar, de lo que sí llegó. */
  cobra_de_mas?: boolean
  con_devuelto?: boolean
  con_otra_nota?: boolean
  /** Contabilidad ya registró en esta factura una nota por lo que no llegó. */
  con_su_nota?: boolean
  parcial: boolean
  facturado_otras: number
  otras_facturas: { numero_documento: string }[]
}
type ControlParaTexto = { control: string; total_oc: number | null; diferencia: number | null; ordenes: OrdenParaTexto[] }

/**
 * Lo que la factura cobra y no llegó. La base lo dice solo cuando no hay duda
 * (`COBRA_NO_LLEGO`, migración 20270122100500); si la hay, pide revisarla
 * (`ocsQueRevisar`) y aquí va cero. Baja a cero con su nota de crédito.
 */
export function cobraLoQueNoLlego(c: Pick<ControlParaTexto, 'control' | 'diferencia'> | null | undefined): number {
  return c?.control === 'COBRA_NO_LLEGO' ? Math.max(c.diferencia ?? 0, 0) : 0
}

/**
 * Las OC de una factura de las que no llegó todo y no se sabe si la factura lo
 * cobra: va en otras facturas o boletas, por otro monto, en otra moneda o sin
 * precio. Se dice lo que sí llegó y se pide mirarla antes de pagarla. En otra
 * moneda o sin precio no hay cuenta que hacer: se pide hasta que Contabilidad
 * registra su nota de crédito.
 */
function ocsQueRevisar<O extends OrdenParaTexto>(c: { control: string; ordenes: O[] } | null | undefined): O[] {
  if (!c) return []
  if (c.control === 'REVISA_NO_LLEGO') return c.ordenes.filter((o) => o.cobra_de_mas)
  return c.control === 'OTRA_MONEDA' || c.control === 'SIN_PRECIO' ? c.ordenes.filter((o) => o.no_llego_todo && !o.con_su_nota) : []
}

/** Si hay que mirar la factura antes de pagarla, porque puede cobrar lo que no llegó. */
export const hayQueRevisarLoQueNoLlego = (c: { control: string; ordenes: OrdenParaTexto[] } | null | undefined) => ocsQueRevisar(c).length > 0

/** Si la línea del control pide mirar algo: va en ámbar. */
export const elControlAvisa = (c: { control: string; ordenes: OrdenParaTexto[] }) =>
  c.control === 'NO_CALZA' || c.control === 'COBRA_NO_LLEGO' || hayQueRevisarLoQueNoLlego(c)

/** «De la OC-0012-MW no llegó todo: lo que sí llegó vale S/ 472.00 y también va en la F001-9. Revisa…» */
function textoDeLaRevision(c: ControlParaTexto, dinero: (monto: number, moneda?: string) => string): string | null {
  const ocs = ocsQueRevisar(c)
  if (ocs.length === 0) return null
  const cuales = ocs.map((o) => {
    const otras = [...new Set(o.otras_facturas.map((f) => f.numero_documento))]
    const vale = o.sin_precio || o.se_paga === undefined ? null : `lo que sí llegó vale ${dinero(o.se_paga, o.moneda)}${o.con_factura === false ? ' sin IGV' : ''}`
    const van = otras.length > 0 ? `también va en ${otras.join(', ')}` : null
    const porque = [vale, van].filter(Boolean).join(' y ')
    return `De la ${nombreDeOc({ numero: o.numero ?? null, referencia: o.referencia })} no llegó todo${porque ? `: ${porque}` : ''}.`
  })
  // Con otra nota de crédito o algo devuelto no se sabe cuánto queda cobrado de más: se dice qué mirar.
  const otraNota = c.ordenes.some((o) => o.con_otra_nota)
    ? ' Ya tiene otra nota de crédito: si es por eso, Contabilidad la anula y la registra como «Lo que se compró y no llegó».'
    : ''
  const devuelto = c.ordenes.some((o) => o.con_devuelto) ? ' Lo que se devolvió al proveedor lo baja su propia nota.' : ''
  return `${cuales.join(' ')} Revisa que esta factura no cobre lo que no llegó: si lo cobra, falta la nota de crédito del proveedor.${otraNota}${devuelto}`
}

/**
 * La línea que explica el control de una factura frente a lo que faltaba
 * facturar de sus OC. Una OC puede ir en varias facturas: lo que ya cubren las
 * otras no se le cuenta a esta. Nulo si no hay nada que explicar.
 */
export function detalleDelControl(c: ControlParaTexto, dinero: (monto: number, moneda?: string) => string): string | null {
  const revision = textoDeLaRevision(c, dinero)
  if (revision) return revision
  if (c.total_oc === null || c.diferencia === null) return null
  const noLlego = cobraLoQueNoLlego(c)
  if (noLlego > 0) return `Cobra ${dinero(noLlego)} de lo que no llegó: espera la nota de crédito del proveedor.`
  const otras = [...new Set(c.ordenes.flatMap((o) => o.otras_facturas.map((f) => f.numero_documento)))]
  const yaFacturado = c.ordenes.some((o) => o.facturado_otras > 0)
  if (c.control === 'PARCIAL') {
    return `Cubre una parte: de sus OC faltaba facturar ${dinero(c.total_oc)} y quedan ${dinero(Math.abs(c.diferencia))} para otra factura.`
  }
  if (c.control === 'CALZA') return otras.length > 0 ? `Completa sus OC junto con ${otras.join(', ')}.` : null
  if (c.control !== 'NO_CALZA') return null
  const sobra = c.diferencia > 0
  const base = yaFacturado
    ? `De sus OC faltaba facturar ${dinero(c.total_oc)}${otras.length > 0 ? ` (ya van en ${otras.join(', ')})` : ''}`
    : `${c.ordenes.some((o) => o.no_llego_todo) ? 'Lo que sí llegó de sus OC suma' : 'Sus OC suman'} ${dinero(c.total_oc)}`
  const marcarParcial = !sobra && !c.ordenes.some((o) => o.parcial) ? ' Si cubre solo una parte, corrígela y márcala como parcial.' : ''
  // La diferencia también como parte de lo que faltaba (DKS, 27/10/2026: porcentaje y costo).
  const parte = parteDe(Math.abs(c.diferencia), c.total_oc)
  return `${base}: ${sobra ? 'sobran' : 'faltan'} ${dinero(Math.abs(c.diferencia))}${parte === null ? '' : ` (${porcentaje(parte)})`}.${marcarParcial}`
}

type OrdenConOtras = {
  parcial: boolean
  total: number
  se_paga?: number
  facturado_otras: number
  otras_facturas: { numero_documento: string; parcial: boolean; total: number; parte: number | null }[]
}

/**
 * Qué le pasa a la factura que completaba una OC de la que otra cubría una parte,
 * si esa otra se anula (`anular_adquisicion`, migración 20270122110000): queda como
 * parcial, y la OC espera la factura de lo que falta, si ella no alcanza a lo que
 * se paga de la OC.
 *
 * `segura` es falso si cubre varias OC: su parte de cada una es un reparto en
 * proporción, y si alcanza lo dice la base con ella entera. Nulo si no queda ninguna
 * que completara, si ya alcanza sola o si va en otra moneda, que no se compara.
 */
export function laQueDejaDeCompletar(o: OrdenConOtras): { factura: string; segura: boolean } | null {
  const completa = o.parcial && o.facturado_otras > 0 ? o.otras_facturas.find((f) => !f.parcial) : undefined
  if (!completa || completa.parte === null) return null
  const segura = Math.abs(completa.parte - completa.total) < 0.01
  if (segura && o.facturado_otras >= (o.se_paga ?? o.total) - 1) return null
  return { factura: completa.numero_documento, segura }
}

/**
 * Las facturas en parte de la OC suman más de lo que sí llegó: lo que falta no es
 * otra factura, es la nota de crédito. `total`, sin lo que ya no llega.
 */
export const loFacturadoPasaDeLoQueLlego = (c: { total: number; facturado: number }) => c.facturado > c.total + 1

/**
 * E001-00000626 → E001-626, como lo guarda la base (`normalizar_numero_factura`).
 * Nulo si no tiene la forma de un número de SUNAT.
 */
export function normalizarNumeroFactura(texto: string): string | null {
  const m = texto.replace(/\s/g, '').toUpperCase().match(/^([A-Z][A-Z0-9]{3})-0*([1-9][0-9]{0,7})$/)
  return m ? `${m[1]}-${Number(m[2])}` : null
}

/**
 * El total de la cotización con IGV: si Ventas confirmó que el monto no lo
 * incluye, se le suma el 18 %. Nulo si la cotización no tiene monto.
 */
export function totalConIgv(monto: number | null, incluyeIgv: boolean | null): number | null {
  if (monto === null) return null
  return incluyeIgv === false ? Math.round(Number(monto) * 118) / 100 : Number(monto)
}

export type ComoVaLaFactura = 'POR_FACTURAR' | 'OTRA_MONEDA' | 'EN_PARTE' | 'FACTURADA'

/**
 * En qué va la factura de una cotización aprobada, la regla de la bandeja de
 * Contabilidad y de la cabecera del código. Facturada en otra moneda no se
 * compara: no se puede decir qué parte cubre. Sin monto, no se sabe si falta:
 * se da por facturada, como siempre dijo la bandeja; quien necesita saberlo lo
 * mira aparte (`totalConIgv` en nulo).
 */
export function comoVaLaFactura(c: {
  monto: number | null
  incluyeIgv: boolean | null
  /** Las vigentes. */
  facturas: number
  facturadoEnSuMoneda: number
  enOtraMoneda: boolean
}): ComoVaLaFactura {
  if (c.facturas === 0) return 'POR_FACTURAR'
  if (c.enOtraMoneda) return 'OTRA_MONEDA'
  const total = totalConIgv(c.monto, c.incluyeIgv)
  if (total !== null && c.facturadoEnSuMoneda < total - 0.005) return 'EN_PARTE'
  return 'FACTURADA'
}

/**
 * Una unidad de una cotización aprobada (migración 20261126998000): la
 * cotización de varias unidades lleva una OT, un código interno y sus facturas
 * por cada una. La de una sola unidad es su unidad 1.
 */
export type UnidadDeCotizacion = {
  numero: number
  /** Cuántas unidades tiene la cotización. */
  de: number
  /** El código interno de su OT; nulo mientras Administración no la cargue. */
  codigo: string | null
  /** El número de su OT vigente; nulo mientras no la tenga. */
  ot: string | null
  /** Desde cuándo su OT tiene código, que es cuando se puede facturar, y los días que van (fecha de Lima). */
  desde: string | null
  dias: number | null
  /** Lo que le toca del total de la cotización, con IGV; nulo si la cotización no tiene monto. */
  parte: number | null
  /** Sus facturas vigentes, contando las de toda la cotización, que le dejan una parte. */
  facturas: number
  /** Lo facturado y lo cobrado de esta unidad en la moneda de la cotización. */
  facturado: number
  cobrado: number
  /** Lo de la otra moneda va aparte: no se suma ni se compara con lo que le toca. */
  facturadoOtraMoneda: number
  cobradoOtraMoneda: number
}

/**
 * Lo que le toca a la unidad `k` de `n` al repartir `total` en partes iguales, con la misma
 * cuenta de acumulados que la base (`parte_de_unidad`): 100 entre 3 da 33.33, 33.34 y 33.33,
 * y las partes suman siempre el total.
 */
export function parteDeUnidad(total: number, n: number, k: number): number {
  const acumulado = (hasta: number) => Math.round((total * hasta * 100) / n) / 100
  return Math.round((acumulado(k) - acumulado(k - 1)) * 100) / 100
}

export type ComoVaLaUnidad = ComoVaLaFactura | 'SIN_OT'

/**
 * En qué va la factura de una unidad: la regla de `comoVaLaFactura` contra lo
 * que le toca, que ya viene con IGV. Sin OT no se factura todavía. La misma
 * cuenta que el globo del menú (`facturacion_pendientes`).
 */
export function comoVaLaUnidad(u: Pick<UnidadDeCotizacion, 'codigo' | 'parte' | 'facturas' | 'facturado' | 'facturadoOtraMoneda'>): ComoVaLaUnidad {
  if (!u.codigo) return 'SIN_OT'
  return comoVaLaFactura({
    monto: u.parte,
    incluyeIgv: true,
    facturas: u.facturas,
    facturadoEnSuMoneda: u.facturado,
    enOtraMoneda: u.facturadoOtraMoneda > 0,
  })
}

/** La unidad espera factura: tiene su OT y no tiene factura, o la tiene por una parte de lo que le toca. */
export function esperaFactura(u: Parameters<typeof comoVaLaUnidad>[0]): boolean {
  const como = comoVaLaUnidad(u)
  return como === 'POR_FACTURAR' || como === 'EN_PARTE'
}

/** «Código MW-12», «Códigos MW-12 · MW-13» o «Sin código interno», con las unidades que ya tienen su OT. */
export function rotuloDeCodigos(unidades: Pick<UnidadDeCotizacion, 'codigo'>[]): string {
  const codigos = unidades.flatMap((u) => (u.codigo ? [u.codigo] : []))
  if (codigos.length === 0) return 'Sin código interno'
  return `${codigos.length === 1 ? 'Código' : 'Códigos'} ${codigos.join(' · ')}`
}

/**
 * La línea que va bajo el título de cada bandeja de Tesorería: cuánto espera,
 * en cada moneda, y en cuántos documentos —«S/ 10,280.40 y US$ 1,240.00 en 4
 * facturas»—. Es lo que cambia con los datos; para qué sirve la bandeja va en
 * el botón «i». Nulo si no espera nada: el estado vacío ya lo dice.
 */
export function resumenPorMoneda(
  documentos: { moneda: string | null; monto: number }[],
  [uno, varios]: [string, string],
): string | null {
  if (documentos.length === 0) return null
  const suma = (m: 'PEN' | 'USD') => documentos.filter((d) => (d.moneda === 'USD' ? 'USD' : 'PEN') === m).reduce((n, d) => n + d.monto, 0)
  const montos = (['PEN', 'USD'] as const).filter((m) => suma(m) > 0).map((m) => moneda(suma(m), m))
  const cuantos = `${documentos.length} ${documentos.length === 1 ? uno : varios}`
  return montos.length > 0 ? `${montos.join(' y ')} en ${cuantos}` : cuantos
}
