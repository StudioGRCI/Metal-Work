/**
 * El material que se compró en lugar del que puso Diseño: otra marca u otra
 * medida. Logística la elige al comprar, y el RQ sigue diciendo lo que pidió el
 * área. Sin enlazarlos, lo diseñado salía «Sin pedir» y lo comprado, más abajo,
 * «Fuera de la lista»: alguien podía pedirlo otra vez (migración
 * 20270111200000). Puro, sin consultas.
 */

/** Un par de la base (`codigo_interno_reemplazos_de_material`). */
export type ReemplazoDeMaterial = { pedido_id: string; puesto_id: string }

export type ConReemplazos = {
  /** Lo que se compró en lugar de este material, que Diseño sí puso en su lista. */
  reemplazado_por: string[]
  /** Los de la lista de Diseño en cuyo lugar va este. */
  en_lugar_de: string[]
}

type Comparado = { material_id: string; material: string; disenado: number | null; comprado: number }

/**
 * Enlaza cada material de la lista con el que va en su lugar y pone el reemplazo
 * justo debajo, para leer su cantidad al lado. No mueve ninguna cifra: puede ser
 * de otra medida, y sumarlas diría algo que no es. Solo cuenta el par que la
 * tabla muestra: el reemplazo sin nada comprado no reemplaza nada.
 */
export function enlazarReemplazos<M extends Comparado>(materiales: M[], pares: ReemplazoDeMaterial[]): (M & ConReemplazos)[] {
  const porId = new Map(materiales.map((m) => [m.material_id, m]))
  const vigentes = pares.filter((p) => {
    const pedido = porId.get(p.pedido_id)
    const puesto = porId.get(p.puesto_id)
    return p.pedido_id !== p.puesto_id && pedido !== undefined && pedido.disenado !== null && puesto !== undefined && puesto.comprado > 0
  })
  const enlazados = materiales.map((m) => ({
    ...m,
    reemplazado_por: vigentes
      .filter((p) => p.pedido_id === m.material_id)
      .map((p) => porId.get(p.puesto_id)!.material)
      .sort((a, b) => a.localeCompare(b, 'es')),
    en_lugar_de: vigentes
      .filter((p) => p.puesto_id === m.material_id)
      .map((p) => porId.get(p.pedido_id)!.material)
      .sort((a, b) => a.localeCompare(b, 'es')),
  }))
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

/** «Se compró X en su lugar.» debajo del material que puso Diseño. */
export const textoDelReemplazo = (reemplazos: ConReemplazos['reemplazado_por']): string | null =>
  reemplazos.length === 0 ? null : `Se compró ${reemplazos.join(' y ')} en su lugar.`
