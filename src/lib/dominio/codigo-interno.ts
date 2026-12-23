/**
 * El código interno de la unidad para la que se pide o se compra
 * (PLA_SR_O4_1_26/28…), o PLANTA si no es para una unidad. El mismo dato y las
 * mismas palabras en el requerimiento y en la orden de compra: es lo que los une
 * con la unidad. Sin zod aquí: lo importan también los formularios del navegador.
 */
export const AYUDA_CODIGO_INTERNO = 'El de la unidad, por ejemplo PLA_SR_O4_1_26/28. Si no es para una unidad, escribe PLANTA.'
export const FALTA_CODIGO_INTERNO = 'Escribe el código interno de la unidad. Si no es para una unidad, escribe PLANTA.'
/** En la OC de un área (Mis órdenes de compra): lo suyo va a OFICINA, no a PLANTA. */
export const FALTA_CODIGO_INTERNO_DEL_AREA = 'Escribe el código interno: OFICINA si es para tu oficina, o el de la unidad.'
export const CODIGO_INTERNO_LARGO = 'El código interno pasa de 60 caracteres.'

/**
 * La forma del código interno de una unidad, como VSC_SR_O4_6_26/30 (pedido 9
 * de Administración, decisión D2 del 2026-12-11): las siglas de la carrocería,
 * CM o SR, la categoría vehicular con letra (N2, N3, O3, O4; algunos códigos
 * viejos no la llevan), el número de la configuración, el año en dos cifras y,
 * tras la barra, el correlativo del año.
 *
 * Solo avisa: un código viejo que ya tiene el cliente se escribe tal cual, y la
 * base valida la carga como siempre. Va en `dominio` porque lo usan el
 * servidor y el navegador.
 */
const FORMA = /^[A-Z]{2,4}_(CM|SR)(_[NO][1-4])?_[1-9][0-9]?_[0-9]{2}\/[1-9][0-9]*$/

/** Lo que la ventana sabe además del código escrito. */
export type ContextoDelCodigo = {
  /** El año (dos cifras) y el correlativo que sigue en él, de la sugerencia. */
  anio?: string
  siguiente?: number
  /** El tipo elegido en la ventana: SEMIRREMOLQUE o CARROCERIA_MONTADA. */
  tipo?: string
  /**
   * Mientras se escribe, lo que solo dice «no tiene la forma» se calla: a medio
   * escribir nada la tiene (auditoría de diseño del 2026-12-11).
   */
  escribiendo?: boolean
}

const CON_CERO = /^[A-Z]{2,4}_(?:CM|SR)_0([1-4])_[0-9]{1,2}_[0-9]{2}[/_][0-9]+$/
const CON_GUION = /^[A-Z]{2,4}_(?:CM|SR)(?:_[NO0][1-4])?_[0-9]{1,2}_[0-9]{2}_([0-9]+)$/
const PARTES = /^[A-Z]{2,4}_(CM|SR)(?:_[NO][1-4])?_[0-9]{1,2}_([0-9]{2})\/([0-9]+)$/

/**
 * Por qué el código escrito no es el que se quiso, o null si está bien (o
 * vacío). Cada aviso mira el código entero: «_26» a medio escribir no es un
 * correlativo, ni el 01 de la configuración una categoría.
 */
export function avisoDeLaFormaDelCodigo(escrito: string, contexto: ContextoDelCodigo = {}): string | null {
  const codigo = escrito.trim().toUpperCase()
  if (codigo.length < 2) return null
  const cero = CON_CERO.exec(codigo)
  if (cero) return `La categoría va con la letra O: O${cero[1]}, no 0${cero[1]}.`
  const guion = CON_GUION.exec(codigo)
  if (guion) return `El correlativo va después de una barra: /${guion[1]}, no _${guion[1]}.`
  const partes = PARTES.exec(codigo)
  if (partes) {
    const [, cmSr, anio, correlativo] = partes
    const tipoDelCodigo = cmSr === 'SR' ? 'SEMIRREMOLQUE' : 'CARROCERIA_MONTADA'
    if (contexto.tipo && contexto.tipo !== tipoDelCodigo) {
      return cmSr === 'SR'
        ? 'El código dice SR (semirremolque) y el tipo elegido es carrocería montada: revisa uno de los dos.'
        : 'El código dice CM (carrocería montada) y el tipo elegido es semirremolque: revisa uno de los dos.'
    }
    if (contexto.siguiente && anio === contexto.anio && Number(correlativo) > contexto.siguiente) {
      return `El correlativo que sigue es /${contexto.siguiente}: con /${correlativo} se saltan números.`
    }
    return null
  }
  if (!FORMA.test(codigo) && !contexto.escribiendo) {
    return 'No tiene la forma de los códigos de la casa: siglas, CM o SR, categoría, número, año y /correlativo, como VSC_SR_O4_6_26/30. Si es el de una unidad que ya tiene el cliente, déjalo tal cual.'
  }
  return null
}

/**
 * «Editar OT» y un código que todavía no es de ninguna unidad, pero ya tiene
 * algo registrado: lo que se adelantó para esta (un requerimiento, una factura)
 * o lo de otra que todavía no se carga. Dado, ya no se cambia (migración
 * 20270103100000), así que se pregunta antes. Lo escribe la acción y lo
 * reconoce la ventana, que pone la casilla para confirmarlo.
 */
export const codigoConRegistros = (codigo: string, lleva: string) =>
  `El código ${codigo} todavía no es de ninguna unidad y ya tiene registrado: ${lleva}. Si se lo das a esta, después ya no se cambia.`

/** El código que ese rechazo pide confirmar, o null si es otro rechazo. */
export const codigoPorConfirmar = (rechazo: string | null) =>
  rechazo?.match(/^El código (.+?) todavía no es de ninguna unidad y ya tiene registrado: /)?.[1] ?? null

/**
 * El rechazo de «Editar OT» que habla del código interno y va en su campo: ya
 * lleva trabajo, es de otra unidad, su costo está cerrado, tiene la forma del
 * número de una OT o la unidad tiene otras OT.
 */
export const esDelCodigoInterno = (rechazo: string | null) =>
  Boolean(rechazo && /código|parece el número de una OT|^La unidad tiene otras OT/.test(rechazo))
