import type { Tono } from '@/components/ui/etiqueta-estado'

type Def = { etiqueta: string; tono: Tono; descripcion?: string }

export const TIPO_MOVIMIENTO: Record<string, Def> = {
  INGRESO: { etiqueta: 'Ingreso', tono: 'exito', descripcion: 'Entrada de material al almacén' },
  SALIDA_OT: { etiqueta: 'Vale de consumo', tono: 'acento', descripcion: 'Material que se entrega a una orden' },
  DEVOLUCION_OT: { etiqueta: 'Devolución', tono: 'info', descripcion: 'El taller devuelve lo que no consumió' },
  TRANSFERENCIA: { etiqueta: 'Transferencia', tono: 'info', descripcion: 'Traslado entre almacenes' },
  AJUSTE: { etiqueta: 'Ajuste', tono: 'aviso', descripcion: 'Corrección por inventario físico' },
  SALIDA_MERMA: { etiqueta: 'Merma', tono: 'peligro', descripcion: 'Baja por recorte o material inservible' },
}

export const ESTADO_MOVIMIENTO: Record<string, Def> = {
  BORRADOR: { etiqueta: 'Borrador', tono: 'neutro' },
  CONFIRMADO: { etiqueta: 'Confirmado', tono: 'exito' },
  ANULADO: { etiqueta: 'Anulado', tono: 'peligro' },
}

export const ESTADO_REQUERIMIENTO: Record<string, Def> = {
  SOLICITADO: { etiqueta: 'Solicitado', tono: 'aviso' },
  APROBADO: { etiqueta: 'Aprobado', tono: 'info' },
  ATENDIDO_PARCIAL: { etiqueta: 'Atendido parcial', tono: 'info' },
  ATENDIDO: { etiqueta: 'Atendido', tono: 'exito' },
  RECHAZADO: { etiqueta: 'Rechazado', tono: 'peligro' },
  ANULADO: { etiqueta: 'Anulado', tono: 'neutro' },
}

export const ESTADO_ORDEN_COMPRA: Record<string, Def> = {
  BORRADOR: { etiqueta: 'Borrador', tono: 'neutro' },
  APROBADA: { etiqueta: 'Aprobada', tono: 'info' },
  ENVIADA: { etiqueta: 'Enviada', tono: 'info' },
  RECIBIDA_PARCIAL: { etiqueta: 'Recibida parcial', tono: 'aviso' },
  RECIBIDA: { etiqueta: 'Recibida', tono: 'exito' },
  ANULADA: { etiqueta: 'Anulada', tono: 'peligro' },
}

/** Cómo se lee cada fila del kardex: si entró, salió o se corrigió por conteo. */
export const MOVIMIENTO_KARDEX: Record<string, Def> = {
  INGRESO: { etiqueta: 'Ingreso', tono: 'exito' },
  DESPACHO: { etiqueta: 'Despacho a OT', tono: 'acento', descripcion: 'Entrega de una solicitud de material de la OT' },
  SALIDA: { etiqueta: 'Salida', tono: 'aviso', descripcion: 'Retiro sin solicitud, vinculado a una unidad' },
  AJUSTE: { etiqueta: 'Ajuste', tono: 'info', descripcion: 'Corrección por conteo físico' },
  DEVOLUCION_PROVEEDOR: { etiqueta: 'Devuelto al proveedor', tono: 'aviso', descripcion: 'Lo que llegó de una compra y volvió a quien lo vendió' },
}

/** De dónde vino cada movimiento. */
export const ORIGEN_KARDEX: Record<string, string> = {
  COMPRA: 'Compra recibida',
  SALDO_INICIAL: 'Saldo inicial',
  INGRESO_GENERAL: 'Ingreso general',
  DEVOLUCION: 'Devolución',
  DESPACHO: 'Solicitud de OT',
  SALIDA_GENERAL: 'Salida por unidad',
  CONTEO: 'Conteo físico',
  DEVOLUCION_PROVEEDOR: 'Compra que llegó mal',
}

/** Los cuatro almacenes de la empresa. Cada uno sale con su propia regla. */
export type Almacen = 'EPP' | 'CONSUMIBLES' | 'ACCESORIOS' | 'MATERIA_PRIMA'

export const ALMACENES: Record<Almacen, Def & { regla: string; formato: string | null }> = {
  CONSUMIBLES: {
    etiqueta: 'Consumibles', tono: 'exito',
    descripcion: 'Discos, lijas, soldadura, pintura y ferretería: lo que más rota.',
    regla: 'Sale con la unidad a la que va, quién recibe y la foto.',
    formato: null,
  },
  ACCESORIOS: {
    etiqueta: 'Accesorios', tono: 'info',
    descripcion: 'Sistemas y accesorios de la unidad: hidráulico, eléctrico, frenos, suspensión.',
    regla: 'Sale solo con el requerimiento que lo pide, y el material que pidió o el que se compró para él: para su unidad, o a PLANTA u OFICINA si su requerimiento es de ahí. Lo que entró para una unidad no sale para otra.',
    formato: null,
  },
  MATERIA_PRIMA: {
    etiqueta: 'Materia prima', tono: 'aviso',
    descripcion: 'Planchas, perfiles y tubos de acero: el almacén más costoso.',
    regla: 'Sale solo con el requerimiento que la pide, y el material que pidió o el que se compró para él. La salida queda abierta hasta adjuntar el formato de recepción firmado por Almacén y por quien recibe.',
    formato: 'Formato de recepción de materia prima',
  },
  EPP: {
    etiqueta: 'EPP', tono: 'acento',
    descripcion: 'Cascos, guantes, lentes, caretas y arneses.',
    regla: 'La salida queda abierta hasta adjuntar el formato de entrega de EPP firmado.',
    formato: 'Formato de entrega de EPP',
  },
}

export const ORDEN_ALMACENES: Almacen[] = ['CONSUMIBLES', 'ACCESORIOS', 'MATERIA_PRIMA', 'EPP']

export function esAlmacen(valor: string | null | undefined): valor is Almacen {
  return valor === 'EPP' || valor === 'CONSUMIBLES' || valor === 'ACCESORIOS' || valor === 'MATERIA_PRIMA'
}

/** El nombre del almacén dentro de una frase («Historial de consumibles»); EPP es sigla y no se baja. */
export function almacenEnFrase(almacen: Almacen) {
  return almacen === 'EPP' ? 'EPP' : ALMACENES[almacen].etiqueta.toLowerCase()
}

/** Un almacén cuya salida se cierra con un formato firmado. */
export function exigeFormato(almacen: string | null | undefined) {
  return almacen === 'MATERIA_PRIMA' || almacen === 'EPP'
}

/**
 * Las cantidades del almacén llevan hasta tres decimales, y la base rechaza una
 * con más (registrar_salida_material). Toda suma o resta de cantidades que hace
 * la pantalla pasa por aquí: en el navegador 5.3 − 2.1 da 3.1999999999999997, y
 * esa cifra iba al tope y a la propuesta de la salida, que la base rechazaba.
 */
export function redondearCantidad(n: number) {
  return Math.round(n * 1000) / 1000
}

/**
 * Si una cantidad cabe en los tres decimales de la base. No se compara
 * `Math.round(n * 1000)` con `n * 1000`: en el navegador 2.01 × 1000 da
 * 2009.9999999999998 y 16.1 × 1000, 16100.000000000002, y la planilla, el conteo
 * y lo que dejó el conductor rechazaban esas cantidades con «hasta 3 decimales».
 */
export function tieneHastaTresDecimales(n: number) {
  return Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6
}

/** La unidad como se lee en una lista: «UND», o «UND por confirmar» si nadie la confirmó todavía. */
export function unidadConSuDuda(m: { unidad: string | null; unidad_pendiente?: boolean }) {
  return m.unidad_pendiente ? `${m.unidad ?? 'unidad'} por confirmar` : m.unidad
}

/**
 * Lo más que puede salir, a los tres decimales de la base y sin pasarse de lo
 * que hay. La recepción guarda hasta cuatro: con 1.0005, redondear daba 1.001
 * y la base lo rechazaba («Solo hay 1.0005 libre»). Primero quita el ruido de
 * la suma (3.1999999999999997 es 3.2) y después corta.
 */
export function topeDeCantidad(n: number) {
  return Math.floor(Math.round(n * 1e6) / 1000) / 1000
}

/** Cuántos cambios guarda a la vez el inventario por familia: el mismo tope de `registrar_ajustes_de_inventario` (migración 20261210300000). */
export const TOPE_DE_UN_GUARDADO = 200

/** Las fotos de los materiales (migración 20261210400000): privadas, ya achicadas en el teléfono. */
export const BUCKET_FOTOS_MATERIALES = 'fotos-materiales'
export const MAXIMO_MB_FOTO_MATERIAL = 5

/**
 * Lo que se dice fuera de la ventana de un archivo que se registra por partes
 * (el conteo inicial, la planilla sin internet) cuando no entró entero y la
 * persona ya se fue: cuánto quedó, por qué el resto no —si es uno solo el
 * motivo— y qué hacer. `sinSaber`: alguna parte no contestó y pudo entrar; no se
 * dice que no quedó. `entraron` y `total` son del archivo entero, con lo que ya
 * había entrado antes: contando solo la última vuelta, un reintento rechazado
 * decía «no se registró ningún material» con treinta ya en el kardex.
 */
export function loQueQuedoDelArchivo({
  el,
  del,
  cosa,
  cosas,
  entraron,
  total,
  motivos,
  sinSaber,
  otraVez,
}: {
  /** «el conteo inicial» */
  el: string
  /** «Del conteo inicial» */
  del: string
  /** «ningún material» */
  cosa: string
  /** «materiales» */
  cosas: string
  entraron: number
  total: number
  motivos: string[]
  sinSaber: boolean
  otraVez: string
}): string {
  const cuanto =
    entraron > 0
      ? `${del} ${entraron === 1 ? 'se registró' : 'se registraron'} ${entraron} de ${total} ${cosas}${sinSaber ? ', y del resto no se sabe' : ''}.`
      : sinSaber
        ? `No se sabe si ${el} se registró.`
        : `${del} no se registró ${cosa}.`
  const distintos = new Set(motivos)
  // Solo su primera frase: la que sigue dice qué hacer en la ventana, que ya no está.
  const motivo = !sinSaber && distintos.size === 1 ? `${primeraFrase(motivos[0])}.` : null
  return [cuanto, motivo, otraVez].filter(Boolean).join(' ')
}

/** Hasta el primer punto seguido, sin él. El de una abreviatura citada («TUBO REDONDO GALV. 1.8 mm») no corta la frase. */
function primeraFrase(texto: string): string {
  let citado = false
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === '«') citado = true
    else if (texto[i] === '»') citado = false
    else if (!citado && texto[i] === '.' && (i === texto.length - 1 || /^\s+[\p{Lu}«¿¡]/u.test(texto.slice(i + 1)))) return texto.slice(0, i)
  }
  return texto
}
