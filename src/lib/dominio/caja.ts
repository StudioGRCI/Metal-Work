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
  PAGO_TRIBUTO: 'Pago de orden de tributos',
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
  // La orden pagada, con su botón de anular el pago (migración 20261230601000).
  PAGO_TRIBUTO: { ruta: '/tributos?ver=pagadas', nombre: 'Pago de tributos' },
  COBRO_FACTURA_VENTA: { ruta: '/tesoreria/por-cobrar', nombre: 'Cuentas por cobrar' },
  // La devolución del proveedor se registra y se anula en la tarjeta de su OC con boleta.
  DEVOLUCION_ORDEN_COMPRA: { ruta: '/tesoreria/por-pagar#compras-con-boleta', nombre: 'Cuentas por pagar' },
  // Lo que el proveedor devolvió de una nota de crédito, en la tarjeta de las notas (migración 20261022190000).
  REEMBOLSO_NOTA_CREDITO: { ruta: '/tesoreria/por-pagar#notas-credito', nombre: 'Cuentas por pagar' },
}

/** Los orígenes que entran a la caja; los demás salen. */
const TIPO_PROPIO_DEL_ORIGEN: Record<string, 'INGRESO' | 'EGRESO'> = {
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
  /** Lo que Tesorería anotó a mano en ella y sigue vigente, para reconocer el pago o el cobro que ya está en la caja; `null` si no se pudo leer. */
  a_mano: AnotadoAMano[] | null
}

/** Un movimiento escrito en Caja diaria, no por un pago del sistema. */
export type AnotadoAMano = { tipo: 'INGRESO' | 'EGRESO'; monto: number; fecha: string; descripcion: string }

/** Cuántos días atrás se busca lo anotado a mano: lo que se registra tarde se registra a las semanas, no al año. */
export const DIAS_DE_LO_ANOTADO = 90

/**
 * Lo que Tesorería ya anotó a mano en esa cuenta por el mismo importe y para el
 * mismo lado que el pago, el cobro o la devolución que está registrando: si es
 * lo mismo, la caja lo contaría dos veces (supervisión del 2026-12-23, punto 04).
 * El importe va en la moneda de la cuenta. Entre varios iguales, el del día más
 * cercano al que se está registrando. La base solo lo reconoce cuando los dos
 * llevan el mismo número de operación (`fn_caja_sin_contar_dos_veces`).
 */
export function yaAnotadoAMano(
  cuenta: Pick<CuentaParaPagar, 'a_mano' | 'cerrada_hasta'>,
  tipo: TipoDeLaCaja,
  monto: string | number | null | undefined,
  dia: string,
): { anotado: AnotadoAMano; cuantos: number; cerrado: boolean } | null {
  const texto = typeof monto === 'number' ? monto.toFixed(2) : normalizarMonto(monto ?? '')
  if (!MONTO.test(texto)) return null
  const centimos = Math.round(Number(texto) * 100)
  const lado = tipo === 'pago' ? 'EGRESO' : 'INGRESO'
  const iguales = centimos > 0 ? (cuenta.a_mano ?? []).filter((m) => m.tipo === lado && Math.round(m.monto * 100) === centimos) : []
  if (iguales.length === 0) return null
  const lejos = (m: AnotadoAMano) => (dia ? Math.abs(Date.parse(m.fecha) - Date.parse(dia)) : 0)
  const anotado = iguales.reduce((a, b) => (lejos(b) < lejos(a) ? b : a))
  return { anotado, cuantos: iguales.length, cerrado: !!cuenta.cerrada_hasta && anotado.fecha <= cuenta.cerrada_hasta }
}

/** Con la lectura caída no se sabe si ya está: callarlo sería decir que no. */
export const NO_SE_LEYO_LO_ANOTADO = 'No se pudo leer lo que anotaste a mano en la caja. Antes de registrarlo, mira en Caja diaria que no esté ya.'

/**
 * Lo mismo, dicho a Tesorería: qué anotó, cómo dejarlo una sola vez, con su
 * fecha, y qué día abrir en Caja diaria. Los cierres se reabren desde el último
 * hacia atrás: con ese día cerrado se la lleva al último, que es donde está el
 * botón. `diaCerrado`: el día que eligió para este pago tampoco está abierto, y
 * si no es el mismo dinero necesita saber cómo seguir.
 */
export function avisoDeYaAnotado(
  ya: NonNullable<ReturnType<typeof yaAnotadoAMano>>,
  tipo: TipoDeLaCaja,
  cuenta: Pick<CuentaParaPagar, 'moneda' | 'cerrada_hasta'>,
  diaCerrado: boolean,
): { que: string; consejo: string; dia: string; enlace: string } {
  const { anotado: m, cuantos } = ya
  const ultimo = ya.cerrado ? cuenta.cerrada_hasta : null
  // El importe no se separa de su «S/» al partirse el renglón.
  const importe = moneda(m.monto, cuenta.moneda).replace(' ', '\u00a0')
  const otros = cuantos === 1 ? '' : cuantos === 2 ? ' Hay otro igual.' : ` Hay otros ${cuantos - 1} iguales.`
  const [este, lo] = tipo === 'devolucion' ? ['esta devolución', 'la'] : [`este ${tipo}`, 'lo']
  return {
    que: `Ya anotaste a mano un ${tipo === 'pago' ? 'egreso' : 'ingreso'} igual en esta cuenta el ${fecha(m.fecha)}: ${importe}, «${m.descripcion.trim()}».${otros}`,
    consejo: `Si es ${este}, la caja ${lo} contaría dos veces: ${
      !ultimo
        ? 'anula el de a mano en Caja diaria'
        : ultimo === m.fecha
          ? 'reabre ese cierre en Caja diaria, anula el de a mano'
          : `en Caja diaria, reabre los cierres desde el último, el del ${fecha(ultimo)}, hasta ese día, anula el de a mano`
    } y regístra${lo} aquí con su fecha.${diaCerrado && cuenta.cerrada_hasta ? ` Si es ${tipo === 'devolucion' ? 'otra' : 'otro'}, elige un día posterior al ${fecha(cuenta.cerrada_hasta)}.` : ''}`,
    dia: ultimo ?? m.fecha,
    enlace: ultimo && ultimo !== m.fecha ? 'Ver el último cierre en Caja diaria' : 'Ver ese día en Caja diaria',
  }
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
