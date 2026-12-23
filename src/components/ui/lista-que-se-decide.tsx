'use client'

import { createContext, Fragment, useContext, useState } from 'react'

type Fila = { id: string; nodo: React.ReactNode }
/** Qué pasó con la fila, para leerlo donde estaban sus botones, y el estado en que quedó. */
type Dicho = { texto: string; estado: string }

/**
 * Una lista donde cada fila se decide con un toque (aprobar una compra). La que
 * se decide se queda en su sitio y dice ahí qué pasó, hasta salir de la pantalla.
 *
 * Antes se iba a los pocos segundos, sin decir nada, y la siguiente subía a su
 * lugar con «Aprobar» debajo del dedo: el segundo toque aprobaba otra compra
 * (supervisión 2026-12-23, punto 10). No hay ventana que confirme ni botón que
 * espere: quien decide diez seguidas las decide igual de rápido, y ninguna se
 * mueve.
 *
 * La fila la pinta el servidor (`nodo`); sus botones avisan con `useLoDecidido`.
 */
export function ListaQueSeDecide({ filas, vacia }: { filas: Fila[]; vacia?: React.ReactNode }) {
  const [dichos, setDichos] = useState<ReadonlyMap<string, Dicho>>(new Map())
  const [recibidas, setRecibidas] = useState(filas)
  const [vistas, setVistas] = useState(filas)
  if (filas !== recibidas) {
    // La que se fue y vuelve espera otra decisión (Logística le subió el precio a una
    // ya aprobada): lo que se dijo de la primera ya no vale, y vuelve con sus botones.
    const estaban = new Set(recibidas.map((f) => f.id))
    const vuelven = new Set(filas.filter((f) => !estaban.has(f.id) && dichos.has(f.id)).map((f) => f.id))
    if (vuelven.size) setDichos(new Map([...dichos].filter(([id]) => !vuelven.has(id))))
    setRecibidas(filas)
    setVistas(conLasQueSeFueron(vistas, filas))
  }
  const [quedo] = useState(() => (id: string, dicho: Dicho) => setDichos((d) => new Map(d).set(id, dicho)))
  const ahora = new Set(filas.map((f) => f.id))
  return (
    <LoDecidido value={{ dichos, quedo }}>
      {vistas
        .filter((f) => ahora.has(f.id) || dichos.has(f.id))
        .map((f) => (
          <Fragment key={f.id}>{f.nodo}</Fragment>
        ))}
      {filas.length === 0 && vacia}
    </LoDecidido>
  )
}

const LoDecidido = createContext<{ dichos: ReadonlyMap<string, Dicho>; quedo: (id: string, dicho: Dicho) => void } | null>(null)

/** Lo que se decidió aquí de `id` (`null` mientras espera), y `quedo` para decirlo desde el `alTerminar` del envío. */
export function useLoDecidido(id: string) {
  const lista = useContext(LoDecidido)
  return { dice: lista?.dichos.get(id) ?? null, quedo: (dicho: Dicho) => lista?.quedo(id, dicho) }
}

/** Lo que solo es cierto mientras la fila espera: los días, «puedes aprobarla igual…». */
export function MientrasEspera({ id, children }: { id: string; children: React.ReactNode }) {
  return useLoDecidido(id).dice === null ? children : null
}

/** Las de ahora en su orden, y cada una de las que se fueron detrás de la que tenía delante. */
function conLasQueSeFueron(antes: Fila[], ahora: Fila[]): Fila[] {
  const siguen = new Set(ahora.map((f) => f.id))
  const salida = [...ahora]
  antes.forEach((f, i) => {
    if (siguen.has(f.id)) return
    const delante = antes[i - 1]
    salida.splice(delante ? salida.findIndex((s) => s.id === delante.id) + 1 : 0, 0, f)
  })
  return salida
}
