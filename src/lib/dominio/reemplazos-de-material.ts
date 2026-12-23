/**
 * El material que se compró en lugar del que puso Diseño: otra marca u otra
 * medida. Logística la elige al comprar, y el RQ sigue diciendo lo que pidió el
 * área. Sin enlazarlos, lo diseñado salía «Sin pedir» y lo comprado, más abajo,
 * «Fuera de la lista»: alguien podía pedirlo otra vez (migración
 * 20270111200000). Puro, sin consultas; las frases, en `diseno-codigos.ts`.
 */

/** Un par de la base (`codigo_interno_reemplazos_de_material`), con cuánto se compró, en la unidad del comprado. */
export type ReemplazoDeMaterial = { pedido_id: string; puesto_id: string; cantidad: number }

export type ConReemplazos = {
  /** Lo que se compró en lugar de este material, que Diseño sí puso en su lista. */
  reemplazado_por: { material: string; unidad: string | null; cantidad: number }[]
  /** Los de la lista de Diseño en cuyo lugar va este. */
  en_lugar_de: string[]
  /** Cuánto de lo comprado de este va en lugar de esos. */
  cantidad_en_lugar_de: number
}

const aTresDecimales = (n: number) => Math.round(n * 1000) / 1000

/**
 * De lo comprado, lo que va por el material mismo y no en lugar de otro. La base
 * redondea a tres decimales lo comprado y, aparte, la parte de cada material que
 * reemplaza: una milésima por cada uno es redondeo, no material comprado para él.
 */
export function compradoParaSi(m: { comprado: number } & Pick<ConReemplazos, 'cantidad_en_lugar_de' | 'en_lugar_de'>): number {
  const resto = aTresDecimales(m.comprado - m.cantidad_en_lugar_de)
  return resto <= porRedondeo(m) ? 0 : resto
}

const porRedondeo = (m: Pick<ConReemplazos, 'en_lugar_de'>) => aTresDecimales(0.001 * m.en_lugar_de.length)

type ConCantidades = { disenado: number | null; comprado: number; salido: number } & ConReemplazos

/**
 * Lo comprado o lo salido, más lo que sigue en requerimiento, pasa de lo que puso
 * Diseño: pedido dos veces es más de lo que lleva la unidad, aunque nadie lo haya
 * comprado. No cuenta lo que va en lugar de otro ni su redondeo. Si algo sigue en
 * requerimiento, sí suma lo que se compró en su lugar: pedir lo que ya cubre la
 * otra marca también es pedirlo dos veces. Solo en su misma unidad.
 */
export const pasaLoDisenado = (m: ConCantidades & { pedido: number; unidad: string | null }): boolean => {
  if (m.disenado === null) return false
  const pedido = pedidoSinComprar(m)
  const suyo = Math.max(m.comprado, m.salido) - m.cantidad_en_lugar_de - porRedondeo(m)
  const enSuLugar = m.reemplazado_por.filter((r) => pedido > 0 && r.unidad === m.unidad).reduce((suma, r) => suma + r.cantidad - 0.001, 0)
  return aTresDecimales(suyo + enSuLugar + pedido) > m.disenado
}

/** Nada se compró para el material mismo ni salió del almacén. Si algo salió, no se sabe si fue por él o por el que reemplaza. */
export const nadaParaSi = (m: ConCantidades): boolean => compradoParaSi(m) === 0 && m.salido <= 0

/**
 * Está en la lista de Diseño, pero todo lo comprado va en lugar de otro, nada
 * salió y nada va en lugar de él: lo suyo falta entero.
 */
export const soloVaPorOtro = (m: ConCantidades): boolean =>
  m.disenado !== null && m.en_lugar_de.length > 0 && m.reemplazado_por.length === 0 && nadaParaSi(m)

/**
 * Cuánto va en requerimientos del material de la lista que todavía no se compra ni
 * sale del almacén; 0 si nadie lo pidió. Sin esto decía «Sin pedir» y alguien podía
 * pedirlo otra vez (migración 20270111300000). También con una parte ya comprada o
 * salida: lo que falta no se ve en sus columnas.
 */
export const pedidoSinComprar = (m: { disenado: number | null; pedido: number }): number => (m.disenado === null ? 0 : Math.max(m.pedido, 0))

type Comparado = { material_id: string; material: string; unidad: string | null; disenado: number | null }

const porNombre = (a: string, b: string) => a.localeCompare(b, 'es')

/**
 * Enlaza cada material de la lista con el que va en su lugar y pone el reemplazo
 * justo debajo, para leer su cantidad al lado. No mueve ninguna cifra: puede ser
 * de otra medida, y sumarlas diría algo que no es. Solo cuenta el par que la
 * tabla muestra.
 */
export function enlazarReemplazos<M extends Comparado>(materiales: M[], pares: ReemplazoDeMaterial[]): (M & ConReemplazos)[] {
  const porId = new Map(materiales.map((m) => [m.material_id, m]))
  const vigentes = pares.filter((p) => {
    const pedido = porId.get(p.pedido_id)
    return p.pedido_id !== p.puesto_id && p.cantidad > 0 && pedido !== undefined && pedido.disenado !== null && porId.has(p.puesto_id)
  })
  const enlazados = materiales.map((m) => {
    const suyos = vigentes.filter((p) => p.puesto_id === m.material_id)
    return {
      ...m,
      reemplazado_por: vigentes
        .filter((p) => p.pedido_id === m.material_id)
        .map((p) => ({ material: porId.get(p.puesto_id)!.material, unidad: porId.get(p.puesto_id)!.unidad, cantidad: p.cantidad }))
        .sort((a, b) => porNombre(a.material, b.material)),
      en_lugar_de: suyos.map((p) => porId.get(p.pedido_id)!.material).sort(porNombre),
      // La base manda tres decimales; la suma se queda en tres.
      cantidad_en_lugar_de: aTresDecimales(suyos.reduce((suma, p) => suma + p.cantidad, 0)),
    }
  })
  // El reemplazo que Diseño no puso en la lista sube a su lugar, debajo del
  // primero que reemplaza; el que sí está en la lista se queda donde estaba.
  const sube = (m: (typeof enlazados)[number]) => m.disenado === null && m.en_lugar_de.length > 0
  const puestos = new Set<string>()
  const orden: (typeof enlazados)[number][] = []
  for (const m of enlazados) {
    if (sube(m)) continue
    orden.push(m)
    for (const otro of enlazados) {
      if (!sube(otro) || puestos.has(otro.material_id)) continue
      if (!vigentes.some((p) => p.pedido_id === m.material_id && p.puesto_id === otro.material_id)) continue
      puestos.add(otro.material_id)
      orden.push(otro)
    }
  }
  return orden
}
