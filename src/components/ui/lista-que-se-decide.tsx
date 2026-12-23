'use client'

import { Component, createContext, createRef, useContext, useState } from 'react'

type Fila = { id: string; nodo: React.ReactNode }
/** Cómo quedó la fila. `texto`: lo que contestó la decisión tomada aquí; `null` si el estado lo da solo la base. */
type ComoQuedo = { estado: string; texto: string | null }

/**
 * Una lista donde cada fila se decide con un toque (aprobar una compra). La que
 * se decide se queda en su sitio y dice ahí cómo quedó, hasta salir de la pantalla.
 *
 * Antes se iba a los pocos segundos, sin decir nada, y la siguiente subía a su
 * lugar con «Aprobar» debajo del dedo: el segundo toque aprobaba otra compra
 * (supervisión 2026-12-23, punto 10). No hay ventana que confirme ni botón que
 * espere: quien decide diez seguidas las decide igual de rápido, y ninguna se
 * mueve.
 *
 * Por eso manda el orden que ya está a la vista. La que vuelve a esperar
 * (Logística le subió el precio a una ya aprobada) vuelve a su sitio con sus
 * botones, aunque la base la traiga al final; solo la que nunca estuvo entra
 * abajo.
 *
 * La fila la pinta el servidor (`nodo`); sus botones avisan con `useLoDecidido`.
 */
export function ListaQueSeDecide({
  filas,
  comoQuedaron,
  vacia,
}: {
  filas: Fila[]
  /**
   * El estado que la base da de las ya decididas, por el id de su fila. Manda sobre
   * lo que se dijo aquí (se aprobó y después se anuló) y dice cómo quedó la que
   * decidió otra persona, o la que se decidió aquí sin que llegara la respuesta.
   */
  comoQuedaron: Record<string, string>
  vacia?: React.ReactNode
}) {
  const [dichos, setDichos] = useState<ReadonlyMap<string, ComoQuedo>>(new Map())
  const [recibidas, setRecibidas] = useState(filas)
  const [vistas, setVistas] = useState(filas)
  if (filas !== recibidas) {
    // La que se fue y vuelve espera otra decisión: lo que se dijo de la primera ya no vale.
    const estaban = new Set(recibidas.map((f) => f.id))
    const vuelven = new Set(filas.filter((f) => !estaban.has(f.id) && dichos.has(f.id)).map((f) => f.id))
    if (vuelven.size) setDichos(new Map([...dichos].filter(([id]) => !vuelven.has(id))))
    setRecibidas(filas)
    setVistas(enSuSitio(vistas, filas))
  }
  const [quedo] = useState(() => (id: string, como: ComoQuedo) => setDichos((d) => new Map(d).set(id, como)))

  const esperan = new Set(filas.map((f) => f.id))
  const decididas = new Map<string, ComoQuedo>()
  for (const { id } of vistas) {
    const dicho = dichos.get(id)
    const estado = esperan.has(id) ? undefined : comoQuedaron[id]
    if (estado && estado !== dicho?.estado) decididas.set(id, { estado, texto: null })
    else if (dicho) decididas.set(id, dicho)
  }
  return (
    <LoDecidido value={{ decididas, quedo }}>
      {vistas
        .filter((f) => esperan.has(f.id) || decididas.has(f.id))
        .map((f) => (
          <Sitio key={f.id} decidida={decididas.has(f.id)}>
            {f.nodo}
          </Sitio>
        ))}
      {filas.length === 0 && vacia}
    </LoDecidido>
  )
}

const LoDecidido = createContext<{ decididas: ReadonlyMap<string, ComoQuedo>; quedo: (id: string, como: ComoQuedo) => void } | null>(null)

/** Cómo quedó `id` (`null` mientras espera), y `quedo` para decirlo desde el `alTerminar` del envío. */
export function useLoDecidido(id: string) {
  const lista = useContext(LoDecidido)
  return { dice: lista?.decididas.get(id) ?? null, quedo: (como: { estado: string; texto: string }) => lista?.quedo(id, como) }
}

/** Lo que solo es cierto mientras la fila espera: los días, «puedes aprobarla igual…», «antes de aprobarla». */
export function MientrasEspera({ id, children }: { id: string; children: React.ReactNode }) {
  return useLoDecidido(id).dice === null ? children : null
}

/** Las que ya estaban, donde estaban y con lo de ahora; las nuevas, al final. */
function enSuSitio(vistas: Fila[], ahora: Fila[]): Fila[] {
  const nuevas = new Map(ahora.map((f) => [f.id, f]))
  const estaban = new Set(vistas.map((f) => f.id))
  return [...vistas.map((f) => nuevas.get(f.id) ?? f), ...ahora.filter((f) => !estaban.has(f.id))]
}

/**
 * El sitio de una fila. Al decidirse se van sus botones y lo que pedía, y guarda
 * el alto que tenía: sin eso las de abajo subían (la orden de servicio aprobada
 * sin la cuenta del proveedor, que pide el motivo en la misma tarjeta, 156 px en
 * el teléfono). Es una clase porque solo `getSnapshotBeforeUpdate` mide justo
 * antes de que cambie.
 */
class Sitio extends Component<{ decidida: boolean; children: React.ReactNode }> {
  caja = createRef<HTMLDivElement>()

  getSnapshotBeforeUpdate(antes: { decidida: boolean }): number | null {
    return this.props.decidida && !antes.decidida ? (this.caja.current?.offsetHeight ?? null) : null
  }

  componentDidUpdate(antes: { decidida: boolean }, _estado: unknown, alto: number | null) {
    if (!this.caja.current || this.props.decidida === antes.decidida) return
    this.caja.current.style.minHeight = alto === null ? '' : `${alto}px`
  }

  render() {
    // `grid`: la tarjeta llena el alto guardado.
    return (
      <div ref={this.caja} className="grid">
        {this.props.children}
      </div>
    )
  }
}
