'use client'

import { Component, createContext, createRef, useContext, useEffect, useRef, useState } from 'react'

/**
 * `pedido` dice cuál de sus pedidos es (en una compra, la hora en que se pidió): la
 * que ya se decidió puede volver a esperar, y es otro. `muestra`: lo que la fila enseña
 * y pudo cambiar mientras esperaba (el monto, la unidad), en un texto que se compara.
 */
type Fila = { id: string; pedido: string; muestra: string; nodo: React.ReactNode }
type Dicho = { pedido: string; estado: string; texto: string }
/**
 * Cómo quedó la fila. `texto`: lo que contestó la decisión tomada aquí; `null` si lo
 * dice solo la base. `estado`: `null` si ni la base lo dice, solo que ya no espera.
 * `cambio`: se decidió después de cambiar, y lo que muestra la tarjeta es de antes.
 */
type ComoQuedo = { estado: string | null; texto: string | null; cambio: boolean }

/** Lo que tiene que estar fuera quien mira para que nadie esté por tocar: lo mismo que espera `RefrescoAlVolver`. */
const FUERA_UN_RATO_MS = 30_000

/**
 * Una lista donde cada fila se decide con un toque (aprobar una compra). La que
 * se decide se queda en su sitio y dice ahí cómo quedó, hasta salir de la pantalla o
 * volver a ella después de un rato en otra aplicación: ya no hay un segundo toque que
 * cuidar, y la compra nueva quedaba debajo de todo lo decidido.
 *
 * Antes se iba a los pocos segundos, sin decir nada, y la siguiente subía a su
 * lugar con «Aprobar» debajo del dedo: el segundo toque aprobaba otra compra
 * (supervisión 2026-12-23, punto 10). No hay ventana que confirme ni botón que
 * espere: quien decide diez seguidas las decide igual de rápido, y ninguna se
 * mueve.
 *
 * Por eso ninguna fila que estuvo a la vista se va, la haya decidido quien mira o
 * no: la orden de servicio que Logística anulaba mientras Gerencia aprobaba también
 * hacía subir a la siguiente. Y manda el orden que ya está a la vista: solo la que
 * nunca estuvo entra abajo.
 *
 * La que vuelve a esperar (Logística le subió el precio a una ya aprobada) trae otro
 * `pedido`, y con él vuelven sus botones. No basta con que llegue otra vez: la lista
 * que se leyó antes de decidirla también la trae.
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
   * `muestra`, solo si se compara: la que cambió antes de que otra persona la decidiera
   * no lo dice con su `pedido`, que sigue siendo el mismo.
   */
  comoQuedaron: Record<string, { pedido: string; estado: string; muestra?: string }>
  vacia?: React.ReactNode
}) {
  const [dichos, setDichos] = useState<ReadonlyMap<string, Dicho>>(new Map())
  const [recibidas, setRecibidas] = useState(filas)
  const [vistas, setVistas] = useState(filas)
  if (filas !== recibidas) {
    setRecibidas(filas)
    setVistas(enSuSitio(vistas, filas))
  }
  const [quedo] = useState(() => (id: string, dicho: Dicho) => setDichos((d) => new Map(d).set(id, dicho)))

  const fueraDesde = useRef<number | null>(null)
  useEffect(() => {
    const alCambiar = () => {
      if (document.visibilityState === 'hidden') {
        fueraDesde.current = Date.now()
        return
      }
      const desde = fueraDesde.current
      fueraDesde.current = null
      if (desde === null || Date.now() - desde < FUERA_UN_RATO_MS) return
      // Solo las que ya no esperan. La decidida aquí que la lista todavía trae conserva
      // lo que se dijo de ella: sin eso volvía con sus botones hasta ponerse al día.
      const esperan = new Set(filas.map((f) => f.id))
      setVistas((v) => v.filter((f) => esperan.has(f.id)))
    }
    document.addEventListener('visibilitychange', alCambiar)
    return () => document.removeEventListener('visibilitychange', alCambiar)
  }, [filas])

  const esperan = new Set(filas.map((f) => f.id))
  const pedidos = new Map(vistas.map((f) => [f.id, f.pedido]))
  const decididas = new Map<string, ComoQuedo>()
  for (const { id, pedido, muestra } of vistas) {
    const suyo = dichos.get(id)
    const dicho = suyo?.pedido === pedido ? suyo : undefined
    const base = comoQuedaron[id]
    if (esperan.has(id)) {
      if (dicho) decididas.set(id, { ...dicho, cambio: false })
    } else if (dicho && (!base || (base.pedido === pedido && base.estado === dicho.estado))) {
      decididas.set(id, { ...dicho, cambio: false })
    } else {
      const cambio = base !== undefined && (base.pedido !== pedido || (base.muestra !== undefined && base.muestra !== muestra))
      decididas.set(id, { estado: base?.estado ?? null, texto: null, cambio })
    }
  }
  return (
    <LoDecidido value={{ decididas, pedidos, quedo }}>
      {vistas.map((f) => (
        <Sitio key={f.id} decidida={decididas.has(f.id)}>
          {f.nodo}
        </Sitio>
      ))}
      {filas.length === 0 && vacia}
    </LoDecidido>
  )
}

const LoDecidido = createContext<{
  decididas: ReadonlyMap<string, ComoQuedo>
  pedidos: ReadonlyMap<string, string>
  quedo: (id: string, dicho: Dicho) => void
} | null>(null)

/** Cómo quedó `id` (`null` mientras espera), y `quedo` para decirlo desde el `alTerminar` del envío. */
export function useLoDecidido(id: string) {
  const lista = useContext(LoDecidido)
  const pedido = lista?.pedidos.get(id)
  return {
    dice: lista?.decididas.get(id) ?? null,
    quedo: (como: { estado: string; texto: string }) => {
      if (pedido !== undefined) lista?.quedo(id, { ...como, pedido })
    },
  }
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
  mira: ResizeObserver | null = null

  getSnapshotBeforeUpdate(antes: { decidida: boolean }): number | null {
    return this.props.decidida && !antes.decidida ? (this.caja.current?.offsetHeight ?? null) : null
  }

  componentDidUpdate(antes: { decidida: boolean }, _estado: unknown, alto: number | null) {
    if (this.props.decidida === antes.decidida) return
    this.soltar()
    if (this.caja.current && alto !== null) this.guardar(this.caja.current, alto)
  }

  componentWillUnmount() {
    this.soltar()
  }

  /**
   * El alto vale para el ancho en que se midió: al girar el teléfono dejaba un hueco en
   * cada decidida. Los píxeles de una barra de desplazamiento que sale o se va no cuentan.
   */
  guardar(caja: HTMLDivElement, alto: number) {
    const ancho = caja.offsetWidth
    caja.style.minHeight = `${alto}px`
    this.mira = new ResizeObserver(() => {
      if (Math.abs(caja.offsetWidth - ancho) > 24) this.soltar()
    })
    this.mira.observe(caja)
  }

  soltar() {
    this.mira?.disconnect()
    this.mira = null
    if (this.caja.current) this.caja.current.style.minHeight = ''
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
