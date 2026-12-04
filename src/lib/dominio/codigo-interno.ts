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
