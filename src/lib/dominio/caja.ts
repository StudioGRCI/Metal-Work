import type { Tono } from '@/components/ui/etiqueta-estado'
import { fecha, moneda, type CodigoMoneda } from '@/lib/format'

/*
 * La caja diaria de Tesorería (migración 20261017200000): las etiquetas y las
 * sumas que usan la pantalla y sus formularios. Va aquí y no en un archivo
 * 'use client' porque las llaman los dos lados.
 */

export const TIPO_CUENTA: Record<string, string> = { BANCO: 'Banco', EFECTIVO: 'Efectivo' }

/**
 * Lo que mueve una cuenta de la caja desde un formulario: un pago sale, un cobro
 * entra y la devolución del proveedor de una OC con boleta también entra
 * (migración 20261020210000).
 */
export type TipoDeLaCaja = 'pago' | 'cobro' | 'devolucion'

/** De dónde viene cada movimiento. Los del sistema los deja su pago o su cobro (migración 20261019100000). */
export const ORIGEN_MOVIMIENTO: Record<string, string> = {
  MANUAL: 'Registrado en la caja',
  TRANSFERENCIA: 'Transferencia',
  PAGO_ADQUISICION: 'Pago de factura de compra',
  PAGO_ORDEN_SERVICIO: 'Pago de orden de servicio',
  PAGO_ORDEN_COMPRA: 'Pago de OC con boleta',
  PAGO_PARTE_BOLETA: 'Pago de la boleta de una parte de una OC',
  PAGO_RECIBO_HONORARIOS: 'Pago de recibo por honorarios',
  PAGO_RXH_PERSONAL: 'Pago de recibo por honorarios del personal',
  PAGO_PLANILLA_DIARIA: 'Pago de planilla diaria',
  PAGO_OFICINA: 'Pago de sueldo de la oficina',
  PAGO_TRIBUTO: 'Pago de orden de tributos',
  GASTO_DEL_MES: 'Pago de gasto del mes',
  PAGO_ACTIVO: 'Pago de un activo',
  COBRO_VENTA_ACTIVO: 'Cobro de la venta de un activo',
  COBRO_FACTURA_VENTA: 'Cobro de factura de venta',
  DEVOLUCION_ORDEN_COMPRA: 'Devolución de proveedor (OC con boleta)',
  REEMBOLSO_NOTA_CREDITO: 'Devolución de proveedor (nota de crédito)',
}

/**
 * Dónde se anula el movimiento que dejó un pago o un cobro: en la caja no se
 * anula suelto, se anula su pago (y el pago anulado lo saca de la caja).
 */
export const PANTALLA_DEL_ORIGEN: Record<string, { ruta: string; nombre: string }> = {
  PAGO_ADQUISICION: { ruta: '/tesoreria/por-pagar', nombre: 'Cuentas por pagar' },
  PAGO_ORDEN_SERVICIO: { ruta: '/tesoreria/pagos-de-servicio', nombre: 'Pagos de servicio' },
  PAGO_ORDEN_COMPRA: { ruta: '/tesoreria/por-pagar#compras-con-boleta', nombre: 'Cuentas por pagar' },
  PAGO_PARTE_BOLETA: { ruta: '/tesoreria/por-pagar#partes-con-boleta', nombre: 'Cuentas por pagar' },
  // Un recibo pagado sale, con su botón de anular, en la vista de pagados.
  PAGO_RECIBO_HONORARIOS: { ruta: '/tesoreria/recibos-por-honorarios?ver=pagados', nombre: 'Recibos por honorarios' },
  PAGO_RXH_PERSONAL: { ruta: '/tesoreria/recibos-por-honorarios?de=personal&ver=pagados', nombre: 'Recibos por honorarios del personal' },
  PAGO_PLANILLA_DIARIA: { ruta: '/planilla-diaria', nombre: 'Planilla diaria' },
  // El movimiento no dice de quién es (lo lee Gerencia): se busca en su lista (migración 20270124100000).
  PAGO_OFICINA: { ruta: '/tesoreria/sueldos-oficina?ver=pagados', nombre: 'Sueldos de la oficina' },
  // La orden pagada, con su botón de anular el pago (migración 20261230601000).
  PAGO_TRIBUTO: { ruta: '/tributos?ver=pagadas', nombre: 'Pago de tributos' },
  // El gasto se anula en su mes y el pago del activo en la ficha del activo (migración 20270104300000):
  // `cajaDelDia` lleva a cada uno; esto es adonde se va si no se pudo leer cuál es.
  GASTO_DEL_MES: { ruta: '/costos/gastos-generales', nombre: 'Gastos del mes' },
  PAGO_ACTIVO: { ruta: '/activos', nombre: 'Control de activos' },
  COBRO_VENTA_ACTIVO: { ruta: '/activos', nombre: 'Control de activos' },
  COBRO_FACTURA_VENTA: { ruta: '/tesoreria/por-cobrar', nombre: 'Cuentas por cobrar' },
  // La devolución del proveedor se registra y se anula en la tarjeta de su OC con boleta.
  DEVOLUCION_ORDEN_COMPRA: { ruta: '/tesoreria/por-pagar#compras-con-boleta', nombre: 'Cuentas por pagar' },
  // Lo que el proveedor devolvió de una nota de crédito, en la tarjeta de las notas (migración 20261022190000).
  REEMBOLSO_NOTA_CREDITO: { ruta: '/tesoreria/por-pagar#notas-credito', nombre: 'Cuentas por pagar' },
}

/** Los orígenes que entran a la caja; los demás salen. */
const TIPO_PROPIO_DEL_ORIGEN: Record<string, 'INGRESO' | 'EGRESO'> = {
  COBRO_VENTA_ACTIVO: 'INGRESO',
  COBRO_FACTURA_VENTA: 'INGRESO',
  DEVOLUCION_ORDEN_COMPRA: 'INGRESO',
  REEMBOLSO_NOTA_CREDITO: 'INGRESO',
}

/** El tipo del movimiento que deja cada origen: el cobro y la devolución del proveedor entran, el pago sale. */
export function tipoPropioDelOrigen(origen: string): 'INGRESO' | 'EGRESO' {
  return TIPO_PROPIO_DEL_ORIGEN[origen] ?? 'EGRESO'
}

/**
 * Uno del otro tipo con el mismo origen es el extorno que entra o sale hoy al
 * anular un pago, un cobro o una devolución cuyo día ya estaba cerrado.
 */
export function esExtorno(origen: string, tipo: 'INGRESO' | 'EGRESO') {
  if (!PANTALLA_DEL_ORIGEN[origen]) return false
  return tipo !== tipoPropioDelOrigen(origen)
}

/**
 * Los avisos de la caja que Tesorería tiene que leer sin ir a buscarlos
 * (`cajaTrasElPago`, `cajaTrasAnular`): `AvisoDeLaCaja` los abre solos. La
 * acción los pega detrás de su confirmación, así que se buscan dentro del
 * mensaje.
 */
export const CAJA_SIN_LEER = 'No se pudo leer cómo quedó la caja diaria.'
export const CAJA_NO_SE_MOVIO = 'La caja no se movió'
/**
 * Y el pago a cuenta que tomó la factura de otra OC del proveedor (regla 24):
 * la fila de la OC todavía no lo dice, y es lo único que dice adónde fue la plata.
 */
export const SE_DESCONTO_DE_OTRA = 'Se descontó de otra'
/** Y el pago a cuenta del que no se pudo leer adónde fue. */
export const PAGO_A_CUENTA_SIN_LEER = 'No se pudo leer si ya se descontó'

export function avisoDeCajaPideAtencion(mensaje: string) {
  return [CAJA_SIN_LEER, CAJA_NO_SE_MOVIO, SE_DESCONTO_DE_OTRA, PAGO_A_CUENTA_SIN_LEER].some((marca) => mensaje.includes(marca))
}

/** Una cuenta activa de la caja, para elegir de cuál salió un pago o a cuál entró un cobro. */
export type CuentaParaPagar = {
  id: string
  nombre: string
  tipo: string
  banco: string | null
  moneda: CodigoMoneda
  /** El día de su saldo inicial: un pago de antes ya está en ese saldo y no la mueve. */
  fecha_inicio: string
  /** El último día cerrado: un pago de ese día o de antes ya no entra. */
  cerrada_hasta: string | null
  /** Lo que Tesorería anotó a mano en ella, sigue vigente y no es todavía de ningún documento, para reconocer el pago o el cobro que ya está en la caja; `null` si no se pudo leer. */
  a_mano: AnotadoAMano[] | null
}

/** Un movimiento escrito en Caja diaria, no por un pago del sistema. */
export type AnotadoAMano = {
  id: string
  tipo: 'INGRESO' | 'EGRESO'
  monto: number
  /** Lo que todavía no es de ningún documento: un solo depósito puede pagar varias facturas (migración 20270104200000). */
  queda: number
  fecha: string
  descripcion: string
  operacion: string | null
  /** El egreso con código interno suma al costeo de esa unidad mientras no lo tome un documento. */
  codigo_interno: string | null
}

/** Cuántos días atrás se busca lo anotado a mano: lo que se registra tarde se registra a las semanas, no al año. */
export const DIAS_DE_LO_ANOTADO = 90

/**
 * Lo que Tesorería ya anotó a mano en esa cuenta y puede ser el pago, el cobro o
 * la devolución que está registrando, para que diga «Es este que ya anoté» y la
 * caja no lo sume otra vez (StudioGRCI, 2026-12-23, punto 04).
 *
 * `iguales`: los del mismo lado a los que les queda justo ese importe, en la
 * moneda de la cuenta; primero el del día más cercano al que se registra.
 * `parte`: los más grandes de ese mismo día, porque un solo depósito puede ser
 * de varios documentos; primero el que menos lo pasa. Los de otros días no: cualquier egreso grande serviría
 * para cualquier pago chico y la lista no diría nada.
 *
 * La base vuelve a mirar todo lo que importa (`caja_tomar_lo_anotado`).
 */
export function anotadosQuePuedenSer(
  cuenta: Pick<CuentaParaPagar, 'a_mano'>,
  tipo: TipoDeLaCaja,
  monto: string | number | null | undefined,
  dia: string,
): { iguales: AnotadoAMano[]; parte: AnotadoAMano[] } {
  const nada = { iguales: [], parte: [] }
  const texto = typeof monto === 'number' ? monto.toFixed(2) : normalizarMonto(monto ?? '')
  if (!MONTO.test(texto)) return nada
  const centimos = (n: number) => Math.round(n * 100)
  const importe = centimos(Number(texto))
  if (importe <= 0) return nada
  const lado = tipo === 'pago' ? 'EGRESO' : 'INGRESO'
  const delLado = (cuenta.a_mano ?? []).filter((m) => m.tipo === lado)
  const lejos = (m: AnotadoAMano) => (dia ? Math.abs(Date.parse(m.fecha) - Date.parse(dia)) : 0)
  return {
    iguales: delLado.filter((m) => centimos(m.queda) === importe).sort((a, b) => lejos(a) - lejos(b)),
    parte: delLado.filter((m) => m.fecha === dia && centimos(m.queda) > importe).sort((a, b) => a.queda - b.queda),
  }
}

/**
 * En la ventana de anular un pago o un cobro: qué hace la caja con lo suyo. El
 * que tomó un movimiento anotado a mano no lo anula, porque ese dinero sí pasó
 * por la cuenta (migración 20270104200000).
 */
export const SALVO_LO_ANOTADO = 'salvo que sea uno que ya habías anotado a mano: ese se queda en la caja'

/** Lo mismo, cuando la pantalla ya sabe qué movió ese pago (`cajaDeLosPagos`). */
export function laCajaAlAnular(mov: { cuenta: string; anotado: string | null } | undefined, tipo: TipoDeLaCaja = 'pago') {
  if (!mov) return 'La caja diaria no cambia: este no la movió.'
  if (mov.anotado) return `Lo que anotaste a mano en ${mov.cuenta} el ${fecha(mov.anotado)} se queda en la caja; si también sobra, anúlalo allí.`
  return `Su ${tipo === 'pago' ? 'egreso' : 'ingreso'} en la caja diaria (${mov.cuenta}) se anula con él; si su día ya está cerrado, el extorno entra hoy.`
}

/**
 * El rechazo de un pago que puede ser uno anotado a mano después de cargar la
 * pantalla: la ventana no lo preguntó (`loAnotadoEntretanto`). No dice «no se
 * registró»: si se perdió la respuesta de un envío anterior, ese pudo entrar.
 */
export function avisoDeLoAnotadoEntretanto(m: AnotadoAMano, cuenta: Pick<CuentaParaPagar, 'moneda'>, tipo: TipoDeLaCaja, seRepinta: boolean) {
  const este = tipo === 'devolucion' ? 'esta devolución' : `este ${tipo}`
  return `Falta una respuesta: en esa cuenta hay un ${tipo === 'pago' ? 'egreso' : 'ingreso'} igual anotado a mano que esta pantalla no mostraba (${detalleDeLoAnotado(m, cuenta)}). ${
    seRepinta ? `Di debajo de la cuenta si es ${este} y vuelve a registrar.` : `El sistema se actualizó: vuelve a cargar la pantalla y di si es ${este}.`
  }`
}

/** Con la lectura caída no se sabe si ya está: callarlo sería decir que no. */
export const NO_SE_LEYO_LO_ANOTADO = 'No se pudo leer lo que anotaste a mano en la caja. Antes de registrarlo, mira en Caja diaria que no esté ya.'

/** Cómo se dice «no es ninguno de estos» en cada formulario. */
export const ES_OTRO: Record<TipoDeLaCaja, string> = { pago: 'No, es otro pago', cobro: 'No, es otro cobro', devolucion: 'No, es otra devolución' }

/** Lo que encabeza la pregunta: qué hay ya en la cuenta por ese mismo importe. */
export function preguntaDeLoAnotado(tipo: TipoDeLaCaja, cuantos: number) {
  const que = tipo === 'pago' ? 'egreso' : 'ingreso'
  const este = tipo === 'devolucion' ? 'esta devolución' : `este ${tipo}`
  return cuantos === 1
    ? `Ya anotaste a mano un ${que} igual en esta cuenta. ¿Es ${este}?`
    : `Ya anotaste a mano ${cuantos} ${que}s iguales en esta cuenta. ¿Alguno es ${este}?`
}

/**
 * El movimiento anotado, dicho en una línea: «09/12/2026 · S/ 100.00 · «Depósito
 * de un cliente» · Op. 123». Si otro documento ya tomó una parte, cuánto queda.
 */
export function detalleDeLoAnotado(m: AnotadoAMano, cuenta: Pick<CuentaParaPagar, 'moneda'>) {
  // El importe no se separa de su «S/» al partirse el renglón.
  const importe = (n: number) => moneda(n, cuenta.moneda).replace(' ', '\u00a0')
  const parcial = Math.round(m.queda * 100) < Math.round(m.monto * 100)
  return [
    fecha(m.fecha),
    parcial ? `quedan ${importe(m.queda)} de ${importe(m.monto)}` : importe(m.monto),
    `«${m.descripcion.trim()}»`,
    m.operacion && `Op. ${m.operacion}`,
    m.codigo_interno && `Código ${m.codigo_interno}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Lo que se repite cada día en el estado de cuenta, para escribirlo igual siempre. */
export const DESCRIPCIONES_FRECUENTES = [
  'ITF',
  'Comisión de mantenimiento',
  'Envío de estado de cuenta',
  'Reposición de caja chica',
  'Retiro en ventanilla',
  'Planilla mensual',
  'Recibo por honorarios',
  'Letra',
]

export function monedaDeCuenta(m: string | null | undefined): CodigoMoneda {
  return m === 'USD' ? 'USD' : 'PEN'
}

export function nombreMoneda(m: string | null | undefined) {
  return m === 'USD' ? 'dólares' : 'soles'
}

/** «BCP · soles», «Efectivo · soles». */
export function detalleDeCuenta(c: { tipo: string; banco: string | null; moneda: string }) {
  return `${c.tipo === 'BANCO' ? c.banco || 'Banco' : 'Efectivo'} · ${nombreMoneda(c.moneda)}`
}

export type EstadoDelDia = { etiqueta: string; tono: Tono }

/**
 * Cómo está el día de una cuenta: antes de que empiece, cerrado o abierto. Un
 * día abierto es lo normal mientras se trabaja; solo avisa en amarillo el de
 * un día que ya pasó con movimientos sin cerrar.
 */
export function estadoDelDia(
  c: { fecha_inicio: string; cierre_id: string | null; ultimo_cierre: string | null; movimientos: number },
  dia: string,
  hoy: string,
): EstadoDelDia {
  if (dia < c.fecha_inicio) return { etiqueta: 'Todavía no empieza', tono: 'neutro' }
  if (c.cierre_id) return { etiqueta: 'Cerrado', tono: 'exito' }
  if (c.ultimo_cierre && dia <= c.ultimo_cierre) return { etiqueta: 'Cerrado', tono: 'exito' }
  return { etiqueta: 'Abierto', tono: dia < hoy && c.movimientos > 0 ? 'aviso' : 'neutro' }
}

/**
 * Las cuentas que suman en la caja de un día: las que ya empezaron y siguen a la
 * vista. Una desactivada sigue mientras tenga saldo o movimientos, o el
 * consolidado bajaría sin que nadie moviera la plata. La usan la caja diaria y
 * la cifra del Dashboard, para que digan lo mismo.
 */
export function sumaEnLaCaja(
  c: { activa: boolean | null; movimientos: number | null; cierre_id: string | null; saldo_final: number | null; fecha_inicio: string | null },
  dia: string,
) {
  const aLaVista = Boolean(c.activa) || Number(c.movimientos ?? 0) > 0 || Boolean(c.cierre_id) || Number(c.saldo_final ?? 0) !== 0
  return aLaVista && dia >= (c.fecha_inicio ?? dia)
}

/**
 * El consolidado del día, como el pie de la hoja del Excel: lo que hay en
 * soles, lo que hay en dólares y todo junto en soles con el cambio de compra
 * del día (lo que vale un dólar que la empresa tiene). Sin cambio, el total en
 * soles no se inventa: queda `null` y la pantalla dice que falta.
 */
export function consolidado(
  cuentas: { moneda: string; saldo_final: number | null }[],
  cambioCompra: number | null,
) {
  let soles = 0
  let dolares = 0
  for (const c of cuentas) {
    if (c.saldo_final === null) continue
    if (c.moneda === 'USD') dolares += c.saldo_final
    else soles += c.saldo_final
  }
  const redondear = (n: number) => Math.round(n * 100) / 100
  return {
    soles: redondear(soles),
    dolares: redondear(dolares),
    totalEnSoles: cambioCompra ? redondear(soles + dolares * cambioCompra) : dolares === 0 ? redondear(soles) : null,
  }
}

/**
 * «1,250.50» o «1250,50» → «1250.50»: la gente copia los montos del estado de
 * cuenta. La usan la acción, que manda el monto a la base, y la vista previa
 * del cierre, que calcula la diferencia: si leyeran distinto, la pantalla
 * pediría observaciones por una diferencia que no existe.
 */
export function normalizarMonto(texto: string) {
  const t = texto.replace(/\s/g, '')
  if (/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t)) return t.replace(/,/g, '')
  if (/^-?\d+,\d{1,2}$/.test(t)) return t.replace(',', '.')
  return t
}

/** Un monto de la caja como lo escribe la gente: dígitos, punto decimal y hasta dos decimales. */
export const MONTO = /^\d{1,9}(?:\.\d{1,2})?$/
/** El saldo puede ser negativo: un sobregiro. */
export const SALDO = /^-?\d{1,9}(?:\.\d{1,2})?$/

/*
 * La captura del saldo con que se abre una cuenta (migración 20261020174500):
 * la pantalla del aplicativo del banco con el saldo de ese día, o la foto del
 * conteo de la caja chica. Va al bucket privado `apertura-caja`, a
 * `{cuenta}/{archivo}.{extensión}`, y la base exige esa forma.
 */
export const BUCKET_APERTURA_CAJA = 'apertura-caja'

/**
 * Dónde se abre la captura de una cuenta: el enlace firmado se pide al tocar
 * (`caja-diaria/captura/[id]/route.ts`). Aquí y no en el formulario, que es
 * 'use client': la página, que corre en el servidor, también lo arma.
 */
export const enlaceCaptura = (cuentaId: string) => `/tesoreria/caja-diaria/captura/${cuentaId}`

/*
 * La captura del estado de cuenta con que se cierra cada día (migración
 * 20261126550000): bucket privado `cierre-caja`, en `{cuenta}/{cierre}.{extensión}`.
 * El nombre es el id del cierre, que se conserva tras «No llegó la respuesta»:
 * el reintento sube al mismo sitio y no la duplica.
 */
export const BUCKET_CIERRE_CAJA = 'cierre-caja'

/** Dónde se abre la captura de un cierre: el enlace firmado se pide al tocar. */
export const enlaceCapturaDelCierre = (cierreId: string) => `/tesoreria/caja-diaria/cierres/captura/${cierreId}`

/** La forma que exige la base para la ruta de una captura de saldo, de apertura o de cierre. */
export const RUTA_CAPTURA_SALDO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/

/** Lo que acepta la base, con la extensión que lleva la ruta. */
export const TIPOS_CAPTURA_SALDO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}
export const ACEPTA_CAPTURA_SALDO = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf'
export const MAXIMO_MB_CAPTURA_SALDO = 10

/** La ruta que exige la base para la captura de esa cuenta; null si el tipo no va. */
export function rutaDeCapturaDeSaldo(cuentaId: string, archivoId: string, mime: string): string | null {
  const extension = TIPOS_CAPTURA_SALDO[mime]
  return extension ? `${cuentaId}/${archivoId}.${extension}` : null
}

/** Por qué no sirve el archivo elegido como captura del saldo; null si sirve. */
export function problemaDeLaCaptura(archivo: { size: number; type: string }): string | null {
  if (archivo.size < 1) return 'El archivo de la captura está vacío: vuelve a elegirlo.'
  if (!TIPOS_CAPTURA_SALDO[archivo.type]) return 'La captura va en foto (JPG, PNG o WEBP) o en PDF.'
  if (archivo.size > MAXIMO_MB_CAPTURA_SALDO * 1024 * 1024) return `La captura pasa de ${MAXIMO_MB_CAPTURA_SALDO} MB: recórtala o compártela de nuevo desde el aplicativo.`
  return null
}
