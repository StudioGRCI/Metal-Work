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

/** Por qué el código escrito no tiene la forma de la casa, o null si la tiene (o está vacío). */
export function avisoDeLaFormaDelCodigo(escrito: string): string | null {
  const codigo = escrito.trim().toUpperCase()
  if (codigo.length < 2) return null
  const cero = codigo.match(/_(?:CM|SR)_0([1-4])_/)
  if (cero) return `La categoría va con la letra O: O${cero[1]}, no 0${cero[1]}.`
  const guion = codigo.match(/_[0-9]{2}_([0-9]+)$/)
  if (guion) return `El correlativo va después de una barra: /${guion[1]}, no _${guion[1]}.`
  if (!FORMA.test(codigo)) {
    return 'No tiene la forma de los códigos de la casa: siglas, CM o SR, categoría, número, año y /correlativo, como VSC_SR_O4_6_26/30. Si es el de una unidad que ya tiene el cliente, déjalo tal cual.'
  }
  return null
}
