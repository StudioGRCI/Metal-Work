/**
 * Las cuentas de una orden de compra, iguales a las de la base
 * (`montos_de_compras`, migración 20261203510000). El precio de cada insumo se
 * escribe como lo da el proveedor: con IGV o sin IGV, con hasta diez decimales.
 *
 * - La línea escrita SIN IGV suma su importe (cantidad × precio, a dos
 *   decimales) y el IGV sale del subtotal de todas ellas.
 * - La escrita CON IGV parte de lo que cobra el proveedor (cantidad × precio
 *   con IGV, a dos decimales) y de ahí baja a su base y su IGV: así el total de
 *   la OC es el de la factura.
 * - Sin factura no hay IGV que separar: el precio es el final.
 *
 * Todo en enteros exactos (BigInt): con diez decimales, la coma flotante se
 * equivoca en el céntimo. Sin imports a propósito: lo usan el servidor, el
 * navegador y `node --test`.
 *
 * Un límite conocido: lo que se ESCRIBE viaja como texto y es exacto siempre,
 * pero lo que se LEE de la base llega por la API como número de JavaScript,
 * exacto hasta unas quince cifras significativas (un precio escrito como
 * 1234567.1234567891 ya no lo es). Se lee como lo escribe JavaScript, sin
 * `toFixed`, que dejaba ver el error binario (766120.07 → 766120.0699999999). Por eso el total de una OC viva se le pide
 * a la base (`montos_de_compras`) donde se puede, y este espejo se usa donde
 * la base no lo da: mientras se escribe, en Aprobación —sobre el precio como
 * lo escribió Logística— y en la OC anulada o rechazada, que ya no tiene
 * líneas vivas (su PDF y su fila en la lista).
 */

/** Los decimales que acepta un precio unitario: los del valor unitario de la factura electrónica. */
export const DECIMALES_DE_PRECIO = 10
/** El precio más alto que acepta la base. */
export const PRECIO_MAXIMO = 999999999

export type LineaDeCompra = {
  cantidad: number | string
  /** El precio como se escribió; null si todavía no lo tiene. */
  precio: number | string | null
  /** Ese precio ya trae el IGV. */
  conIgv?: boolean
}

export type MontosDeCompra = { subtotal: number; igv: number; total: number }

const DECIMALES_DE_CANTIDAD = 4
const CERO = BigInt(0)
const DOS = BigInt(2)
const DIEZ = BigInt(10)

function potencia(n: number) {
  let r = BigInt(1)
  for (let i = 0; i < n; i++) r *= DIEZ
  return r
}
/** De cantidad × precio (cuatro y diez decimales) al céntimo. */
const A_CENTIMOS = potencia(DECIMALES_DE_CANTIDAD + DECIMALES_DE_PRECIO - 2)

/** Divide con redondeo al más cercano, la mitad hacia arriba (lo que hace `round` en la base con positivos). */
function dividir(n: bigint, entre: bigint) {
  return (n * DOS + entre) / (DOS * entre)
}

/**
 * Un decimal («25», «10.123456789», 4.2) como entero a `decimales` posiciones.
 * Null si no es un número de cero en adelante. Lo que pase de `decimales` se
 * redondea; quien tenga que rechazarlo lo mira antes con `precioValido`.
 */
function entero(valor: number | string | null | undefined, decimales: number): bigint | null {
  if (valor === null || valor === undefined) return null
  let texto: string
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor < 0) return null
    // Como lo escribe JavaScript (el decimal más corto que da ese número), y
    // solo si sale en notación científica, con `toFixed`.
    texto = String(valor)
    if (/e/i.test(texto)) texto = valor.toFixed(decimales + 2)
  } else {
    texto = valor.trim()
  }
  const partes = /^(\d+)(?:\.(\d*))?$/.exec(texto)
  if (!partes) return null
  const fraccion = (partes[2] ?? '').padEnd(decimales + 1, '0')
  const base = BigInt(partes[1] + fraccion.slice(0, decimales))
  return fraccion.charCodeAt(decimales) >= 53 ? base + BigInt(1) : base // 53 es «5»
}

function enTexto(valor: bigint, decimales: number) {
  const texto = valor.toString().padStart(decimales + 1, '0')
  return `${texto.slice(0, -decimales)}.${texto.slice(-decimales)}`
}

const centimos = (valor: bigint) => Number(valor) / 100

/**
 * Si el texto es un precio que la base acepta: de 0 al tope, con hasta diez
 * decimales. El tope se compara con el entero exacto: como número de
 * JavaScript, «999999999.0000000001» vale 999999999 y pasaba.
 */
export function precioValido(texto: string) {
  const t = texto.trim()
  if (!/^\d{1,9}(\.\d{1,10})?$/.test(t)) return false
  const p = entero(t, DECIMALES_DE_PRECIO)
  return p !== null && p <= BigInt(PRECIO_MAXIMO) * potencia(DECIMALES_DE_PRECIO)
}

/** El precio sin IGV de un precio con IGV, a diez decimales: «25» → «21.1864406780». Null si no es un precio. */
export function precioSinIgv(precioConIgv: number | string | null | undefined): string | null {
  const p = entero(precioConIgv, DECIMALES_DE_PRECIO)
  return p === null ? null : enTexto(dividir(p * BigInt(100), BigInt(118)), DECIMALES_DE_PRECIO)
}

/** El precio con IGV de un precio sin IGV, exacto: «21.19» → «25.004200000000». Solo para mostrarlo; null si no es un precio. */
export function precioConIgv(sinIgv: number | string | null | undefined): string | null {
  const p = entero(sinIgv, DECIMALES_DE_PRECIO)
  return p === null ? null : enTexto(p * BigInt(118), DECIMALES_DE_PRECIO + 2)
}

/** Un precio leído de la base, como texto para volver a ponerlo en un campo: sin notación científica ni ceros de más. */
export function precioEnTexto(valor: number | string | null | undefined): string {
  const p = entero(valor, DECIMALES_DE_PRECIO)
  return p === null ? '' : enTexto(p, DECIMALES_DE_PRECIO).replace(/0+$/, '').replace(/\.$/, '')
}

/** Lo que una línea suma: su base sin IGV, su IGV si se escribió con IGV, y lo que cobra el proveedor por ella. */
function cuentaDeLinea(linea: LineaDeCompra, conFactura: boolean) {
  const cantidad = entero(linea.cantidad, DECIMALES_DE_CANTIDAD) ?? CERO
  const precio = entero(linea.precio, DECIMALES_DE_PRECIO) ?? CERO
  const importe = dividir(cantidad * precio, A_CENTIMOS)
  if (conFactura && linea.conIgv && linea.precio !== null) {
    const base = dividir(importe * BigInt(100), BigInt(118))
    return { conIgv: true, base, cobra: importe }
  }
  return { conIgv: false, base: importe, cobra: importe }
}

/**
 * El importe de una línea como va en la columna «Importe» de la OC: su base
 * sin IGV si la compra es con factura, y lo que se paga si es sin factura.
 */
export function importeDeLinea(linea: LineaDeCompra, conFactura: boolean) {
  return centimos(cuentaDeLinea(linea, conFactura).base)
}

/** Subtotal sin IGV, IGV y total de la orden, al céntimo, como los da la base. */
export function montosCompra(lineas: LineaDeCompra[], conFactura: boolean): MontosDeCompra {
  let baseSin = CERO
  let baseCon = CERO
  let cobraCon = CERO
  for (const linea of lineas) {
    const c = cuentaDeLinea(linea, conFactura)
    if (c.conIgv) {
      baseCon += c.base
      cobraCon += c.cobra
    } else {
      baseSin += c.base
    }
  }
  const igv = conFactura ? dividir(baseSin * BigInt(18), BigInt(100)) + cobraCon - baseCon : CERO
  const subtotal = baseSin + baseCon
  return { subtotal: centimos(subtotal), igv: centimos(igv), total: centimos(subtotal + igv) }
}

/**
 * Las líneas que guardó la OC al anularse o rechazarse (`lineas_anuladas`,
 * `lineas_rechazadas`), listas para `montosCompra`. Las guardadas antes de la
 * migración 20261203510000 no traen `precio_con_igv`: iban todas sin IGV.
 */
export function lineasGuardadas(guardadas: unknown): LineaDeCompra[] {
  if (!Array.isArray(guardadas)) return []
  const dato = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? v : null)
  return guardadas.map((x) => {
    const l = (x ?? {}) as Record<string, unknown>
    const conIgv = dato(l.precio_con_igv)
    return { cantidad: dato(l.cantidad) ?? 0, precio: conIgv ?? dato(l.precio_unitario), conIgv: conIgv !== null }
  })
}

/** El IGV de un monto sin IGV, redondeado al céntimo (la orden de servicio, que lleva un solo monto). */
export function igvCompra(subtotal: number) {
  return Math.round(subtotal * 18) / 100
}

/**
 * En qué unidad va una línea de la orden (null, no se sabe) y lo que hay que
 * decir de ella. `choca`: no es la que se pidió, así que la cantidad pedida no
 * sirve tal cual.
 */
export type UnidadDeCompra = { unidad: string | null; nota: string | null; choca: boolean }

/**
 * En qué unidad se compra una línea que junta insumos de RQ. El material con la
 * unidad por confirmar va en la que se pidió: la base la pone al enlazar el
 * insumo (`fn_rq_linea_unidad_al_comprar`). La confirmada no cambia, así que lo
 * pedido en otra se vuelve a escribir en ella.
 */
export function unidadDeCompra(material: { unidad: string | null; unidad_pendiente?: boolean } | undefined, pedidas: string[]): UnidadDeCompra {
  const distintas = [...new Set(pedidas)].sort()
  // Sin material elegido todavía, lo que falta está en la unidad en que se pidió.
  if (!material) return { unidad: distintas.length === 1 ? distintas[0] : null, nota: null, choca: false }
  if (material.unidad_pendiente) {
    if (distintas.length > 1) {
      const sola = material.unidad && distintas.includes(material.unidad) ? `, o cancela y marca en la lista solo lo pedido en ${material.unidad}` : ''
      return {
        unidad: null,
        nota: `Se pidió en ${distintas.join(' y en ')}, y su unidad está por confirmar: pide a Almacén que confirme en qué se cuenta${sola}.`,
        choca: true,
      }
    }
    const unidad = distintas[0] ?? material.unidad
    return {
      unidad,
      nota: `Su unidad está por confirmar: se compra en ${unidad ?? 'la que tiene'}${distintas.length ? ', como se pidió,' : ''} y Almacén la confirma al recibirlo.`,
      choca: false,
    }
  }
  const otras = distintas.filter((u) => u !== material.unidad)
  if (!material.unidad || otras.length === 0) return { unidad: material.unidad, nota: null, choca: false }
  return { unidad: material.unidad, nota: `Se pidió en ${otras.join(' y en ')} y este material se cuenta en ${material.unidad}`, choca: true }
}

/** Lo que se escribió en la cantidad o en el precio, y la unidad que se leía al lado; `null` en la unidad, ninguna todavía. */
export type Escrito = { valor: string; unidad: string | null }

// Lo escrito mientras se pedía en dos unidades no vale después para ninguna.
const seLeia = (va: UnidadDeCompra) => va.unidad ?? (va.choca ? 'dos unidades' : null)

/** Lo que se acaba de escribir, con la unidad en que se está leyendo. */
export function escribirEn(va: UnidadDeCompra, valor: string): Escrito {
  return { valor, unidad: seLeia(va) }
}

/**
 * Lo escrito, si vale todavía. Una cifra vale en la unidad en que se escribió: si
 * el material se cuenta en otra (se eligió otro, o cambió con la ventana abierta)
 * hay que escribirla de nuevo, porque ni 110 KG son 110 UND ni S/ 6 el kilo son
 * S/ 6 la unidad. Mientras no hay ninguna que leer (se quitó el material), se queda.
 */
export function loEscrito(escrito: Escrito | null, va: UnidadDeCompra): string | null {
  if (!escrito) return null
  const ahora = seLeia(va)
  return escrito.unidad === null || ahora === null || escrito.unidad === ahora ? escrito.valor : ''
}

/** La unidad en que estaba lo que se vació, si algo se había escrito y ya no vale. */
export function seVacio(escrito: Escrito | null, va: UnidadDeCompra): string | null {
  return escrito && escrito.valor !== '' && loEscrito(escrito, va) === '' ? escrito.unidad : null
}

/** La cantidad de la línea: la escrita y, sin nada escrito, lo que se pidió, salvo que esté en otra unidad. */
export function cantidadDeLaLinea(escrita: Escrito | null, va: UnidadDeCompra, pedido: string): string {
  return loEscrito(escrita, va) ?? (va.choca ? '' : pedido)
}

/**
 * Lo que se dice al lado de la cantidad: qué se vació y en qué unidad se escribe,
 * o en cuál se compra. `falta` si hay algo que la persona tiene que hacer.
 */
export function notaDeLaLinea(va: UnidadDeCompra, cantidad: Escrito | null, precio: Escrito | null): { texto: string; falta: boolean } | null {
  if (!va.unidad) return va.nota ? { texto: va.nota, falta: va.choca } : null
  const faltan = [
    (va.choca ? cantidadDeLaLinea(cantidad, va, '') === '' : seVacio(cantidad, va)) && 'la cantidad',
    seVacio(precio, va) && 'el precio',
  ].filter(Boolean)
  if (faltan.length > 0) {
    const motivo = va.choca ? va.nota : `Este material se cuenta en ${va.unidad} y estaba escrito en ${seVacio(cantidad, va) ?? seVacio(precio, va)}`
    return { texto: `${motivo}: escribe ${faltan.join(' y ')} en ${va.unidad}.`, falta: true }
  }
  if (va.choca) return { texto: `${va.nota}: se compra en ${va.unidad}.`, falta: false }
  return va.nota ? { texto: va.nota, falta: false } : null
}

/**
 * Los materiales que ya no se cuentan en la unidad de la pantalla, por su código,
 * con la de ahora; vacío si el rechazo es de otra cosa. Sale del texto de la base
 * (`exigir_la_unidad_de_la_pantalla`), que los nombra a todos. El código lo escribe
 * Diseño como quiere: puede traer sus propios paréntesis.
 */
export function unidadesDelRechazo(error: string | null | undefined): Map<string, string> {
  if (!error?.startsWith('La orden no salió: «')) return new Map()
  return new Map([...error.matchAll(/» \(((?:(?!» \().)+)\) se cuenta en ([^\s.;]+)/g)].map((m) => [m[1], m[2]]))
}
