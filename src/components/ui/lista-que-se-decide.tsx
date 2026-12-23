'use client'

import { Component, createContext, useContext, useId, useState } from 'react'

import { TR } from '@/components/ui/tabla'
import { cn } from '@/lib/utils'

/**
 * `pedido` dice cuál de sus pedidos es (en una compra, la hora en que se pidió): la
 * que ya se decidió puede volver a esperar, y es otro. `muestra`: lo que la fila enseña
 * y pudo cambiar mientras esperaba (el monto, la unidad), en un texto que se compara.
 */
type Fila = {
  id: string
  pedido: string
  muestra: string
  nodo: React.ReactNode
  /** Con `enTabla`, los `data-*` de su `<tr>`: `nodo` trae solo las celdas. */
  datos?: Record<`data-${string}`, string>
}
type Dicho = { pedido: string; estado: string; texto: string }
/**
 * Cómo quedó la fila. `texto`: lo que contestó la decisión tomada aquí; `null` si lo
 * dice solo la base. `estado`: `null` si ni la base lo dice, solo que ya no espera.
 * `cambio`: se decidió después de cambiar, y lo que muestra la tarjeta es de antes.
 */
type ComoQuedo = { estado: string | null; texto: string | null; cambio: boolean }

/**
 * Una lista donde cada fila se decide con un toque (aprobar una compra). La que
 * se decide se queda en su sitio y dice ahí cómo quedó, hasta salir de la pantalla o
 * volver a cargarla. Quitar lo decidido al volver de otra aplicación también movía la
 * lista: la siguiente quedaba con «Aprobar» donde se había tocado, y otra pasaba de
 * largo sin que nadie la mirara.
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
 * Y la que se tocó sigue debajo del dedo aunque otra de más arriba cambie de alto: la que
 * vuelve a esperar lo dice en un renglón más (`SujetaLaTocada`).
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
  enTabla = false,
}: {
  filas: Fila[]
  /**
   * El estado que la base da de las ya decididas, por el id de su fila. Manda sobre
   * lo que se dijo aquí (se aprobó y después se anuló) y dice cómo quedó la que
   * decidió otra persona, o la que se decidió aquí sin que llegara la respuesta.
   * `muestra`, solo si se compara: la que cambió antes de decidirse no lo dice con su
   * `pedido`, que sigue siendo el mismo. `pedido`, solo si la base sabe cuál se decidió.
   */
  comoQuedaron: Record<string, { pedido?: string; estado: string; muestra?: string }>
  vacia?: React.ReactNode
  /**
   * Dentro de un `<tbody>`: cada fila es un `<tr>` y su `nodo`, las celdas. Sus columnas
   * llevan ancho propio (`table-fixed`): si lo pone lo escrito, el texto que reemplaza a los
   * botones estira la suya, las demás se angostan y las filas de abajo se corren. Por lo
   * mismo, `vacia` lleva el `colSpan` exacto: uno de más les agrega una columna.
   */
  enTabla?: boolean
}) {
  const [dichos, setDichos] = useState<ReadonlyMap<string, Dicho>>(new Map())
  const [recibidas, setRecibidas] = useState(filas)
  const [vistas, setVistas] = useState(filas)
  if (filas !== recibidas) {
    setRecibidas(filas)
    setVistas(enSuSitio(vistas, filas))
  }
  const lista = useId()
  const [quedo] = useState(() => (id: string, dicho: Dicho) => setDichos((d) => new Map(d).set(id, dicho)))

  const esperan = new Set(filas.map((f) => f.id))
  const pedidos = new Map(vistas.map((f) => [f.id, f.pedido]))
  const decididas = new Map<string, ComoQuedo>()
  const vuelven = new Map<string, string>()
  for (const { id, pedido, muestra } of vistas) {
    const suyo = dichos.get(id)
    const dicho = suyo?.pedido === pedido ? suyo : undefined
    const base = comoQuedaron[id]
    if (esperan.has(id)) {
      if (dicho) decididas.set(id, { ...dicho, cambio: false })
      else if (suyo) vuelven.set(id, suyo.estado)
    } else {
      const otroPedido = base?.pedido !== undefined && base.pedido !== pedido
      const cambio = otroPedido || (base?.muestra !== undefined && base.muestra !== muestra)
      if (dicho && (!base || (!otroPedido && base.estado === dicho.estado))) decididas.set(id, { ...dicho, cambio })
      else decididas.set(id, { estado: base?.estado ?? null, texto: null, cambio })
    }
  }
  return (
    <LoDecidido value={{ decididas, vuelven, pedidos, quedo }}>
      {vistas.map((f) => (
        <Sitio key={f.id} decidida={decididas.has(f.id)} datos={f.datos} enTabla={enTabla} lista={lista}>
          {f.nodo}
        </Sitio>
      ))}
      {filas.length === 0 && vacia}
      {/* La última: mide cuando cada `Sitio` ya repuso su alto. Antes que ellos, con la lista encogida, corría la página. */}
      <SujetaLaTocada lista={lista} />
    </LoDecidido>
  )
}

const LoDecidido = createContext<{
  decididas: ReadonlyMap<string, ComoQuedo>
  /** Las que se decidieron aquí y vuelven a esperar con otro `pedido`: cómo habían quedado. */
  vuelven: ReadonlyMap<string, string>
  pedidos: ReadonlyMap<string, string>
  quedo: (id: string, dicho: Dicho) => void
} | null>(null)

/**
 * Cómo quedó `id` (`null` mientras espera), y `quedo` para decirlo desde el `alTerminar` del
 * envío. `antes`: el estado en que quedó aquí la que vuelve a esperar. Callado, sus botones
 * volvían al mismo punto donde decía «Aprobada», y parecía que el toque no había entrado.
 */
export function useLoDecidido(id: string) {
  const lista = useContext(LoDecidido)
  const pedido = lista?.pedidos.get(id)
  return {
    dice: lista?.decididas.get(id) ?? null,
    antes: lista?.vuelven.get(id) ?? null,
    quedo: (como: { estado: string; texto: string }) => {
      if (pedido !== undefined) lista?.quedo(id, { ...como, pedido })
    },
  }
}

/**
 * La decidida que vuelve a esperar es otro pedido: suelta lo que quedó del anterior (su
 * error, su ventana abierta, lo que contestó). `soltar` corre en esa misma pintada.
 */
export function useAlVolverAEsperar(dice: ComoQuedo | null, soltar: () => void) {
  const [decidida, setDecidida] = useState(dice !== null)
  if (decidida === (dice !== null)) return
  setDecidida(dice !== null)
  if (dice === null) soltar()
}

/** Lo que solo es cierto mientras la fila espera: los días, «puedes aprobarla igual…», «antes de aprobarla». */
export function MientrasEspera({ id, children }: { id: string; children: React.ReactNode }) {
  return useLoDecidido(id).dice === null ? children : null
}

/**
 * La tarjeta de una lista que solo sale si hay algo que decidir, y que se queda hasta salir
 * de la pantalla: al decidir la última se iba entera, con lo que acababa de pasar.
 */
export function MientrasHuboFilas({ hay, children }: { hay: boolean; children: React.ReactNode }) {
  const [hubo, setHubo] = useState(hay)
  if (hay && !hubo) setHubo(true)
  return hay || hubo ? children : null
}

/** Las que ya estaban, donde estaban y con lo de ahora; las nuevas, al final. */
function enSuSitio(vistas: Fila[], ahora: Fila[]): Fila[] {
  const nuevas = new Map(ahora.map((f) => [f.id, f]))
  const estaban = new Set(vistas.map((f) => f.id))
  return [...vistas.map((f) => nuevas.get(f.id) ?? f), ...ahora.filter((f) => !estaban.has(f.id))]
}

/**
 * La última fila que se tocó: una sola para toda la pantalla, aunque tenga dos listas (el
 * Kardex, Horas extras). Con una por lista, la de abajo seguía sujetando la suya mientras se
 * decidía en la de arriba: entraba una compra, corría la página su alto justo y el segundo
 * toque validaba la que nadie había contado.
 */
let laTocada: { lista: string; caja: HTMLElement; hasta: number } | null = null

/** Milisegundos. Lo que cabe entre dos toques: pasado eso el dedo ya va a otra fila, y sujetar esta se la correría. */
const ENTRE_TOQUES = 5000

const soltarLaTocada = () => {
  laTocada = null
}

/**
 * La fila que se acaba de tocar no se mueve de la pantalla cuando la lista se pone al día. Si
 * una de más arriba vuelve a esperar, crece lo que mide su aviso (48 px en el teléfono), las
 * de abajo bajan y el segundo toque caía en los botones de la anterior. El navegador no lo
 * arregla solo: Chrome se sujeta de la primera fila a la vista, que puede ser la que crece,
 * y Safari no se sujeta. Es una clase por lo mismo que `Sitio`: mide justo antes del cambio.
 *
 * Un toque en otra parte la suelta, y también el dedo que solo la apoyó para desplazar
 * (`pointercancel`). En `window` y al bajar: antes que el `onPointerDownCapture` de la fila,
 * que la vuelve a poner.
 */
class SujetaLaTocada extends Component<{ lista: string }> {
  // Uno por lista: `window` no repite la misma función, y la lista que se iba dejaba a la otra sin el suyo.
  soltar = () => soltarLaTocada()

  componentDidMount() {
    window.addEventListener('pointerdown', this.soltar, true)
    window.addEventListener('pointercancel', this.soltar, true)
  }

  componentWillUnmount() {
    window.removeEventListener('pointerdown', this.soltar, true)
    window.removeEventListener('pointercancel', this.soltar, true)
    if (laTocada?.lista === this.props.lista) soltarLaTocada()
  }

  getSnapshotBeforeUpdate(): number | null {
    if (laTocada?.lista !== this.props.lista) return null
    // Con la conexión lenta la respuesta tarda más que eso: mientras su botón gira, cuenta de nuevo.
    if (laTocada.caja.querySelector('.animate-spin')) laTocada.hasta = performance.now() + ENTRE_TOQUES
    if (performance.now() > laTocada.hasta) return null
    const caja = laTocada.caja.getBoundingClientRect()
    // La que ya no está a la vista no sujeta nada: movería lo que se está leyendo.
    return caja.bottom > 0 && caja.top < window.innerHeight ? caja.top : null
  }

  componentDidUpdate(_antes: unknown, _estado: unknown, estaba: number | null) {
    if (estaba === null || !laTocada?.caja.isConnected) return
    const corrida = laTocada.caja.getBoundingClientRect().top - estaba
    if (Math.abs(corrida) >= 1) window.scrollBy({ top: corrida, behavior: 'instant' })
  }

  render() {
    return null
  }
}

/**
 * El sitio de una fila. Al decidirse se van sus botones y lo que pedía, y guarda
 * el alto que tenía: sin eso las de abajo subían (la orden de servicio aprobada
 * sin la cuenta del proveedor, que pide el motivo en la misma tarjeta, 156 px en
 * el teléfono). Es una clase porque solo `getSnapshotBeforeUpdate` mide justo
 * antes de que cambie.
 */
class Sitio extends Component<{ decidida: boolean; enTabla: boolean; datos?: Fila['datos']; lista: string; children: React.ReactNode }> {
  caja: HTMLElement | null = null
  mira: ResizeObserver | null = null
  ponerCaja = (caja: HTMLElement | null) => {
    this.caja = caja
  }

  seToco = () => {
    if (this.caja) laTocada = { lista: this.props.lista, caja: this.caja, hasta: performance.now() + ENTRE_TOQUES }
  }

  getSnapshotBeforeUpdate(antes: { decidida: boolean }): number | null {
    return this.props.decidida && !antes.decidida ? (this.caja?.offsetHeight ?? null) : null
  }

  componentDidUpdate(antes: { decidida: boolean }, _estado: unknown, alto: number | null) {
    if (this.props.decidida === antes.decidida) return
    this.soltar()
    if (this.caja && alto !== null) this.guardar(this.caja, alto)
  }

  componentWillUnmount() {
    this.soltar()
  }

  /**
   * El alto vale para el ancho en que se midió: al girar el teléfono dejaba un hueco en
   * cada decidida. Los píxeles de una barra de desplazamiento que sale o se va no cuentan.
   * En la fila de una tabla el mínimo lo pone `height`: `min-height` ahí no hace nada.
   */
  guardar(caja: HTMLElement, alto: number) {
    const ancho = caja.offsetWidth
    caja.style[getComputedStyle(caja).display === 'table-row' ? 'height' : 'minHeight'] = `${alto}px`
    this.mira = new ResizeObserver(() => {
      if (Math.abs(caja.offsetWidth - ancho) > 24) this.soltar()
    })
    this.mira.observe(caja)
  }

  soltar() {
    this.mira?.disconnect()
    this.mira = null
    if (!this.caja) return
    this.caja.style.height = ''
    this.caja.style.minHeight = ''
  }

  render() {
    const { decidida, enTabla, datos, children } = this.props
    // El navegador no se sujeta de la decidida: sus insignias pasan de dos renglones a uno,
    // y Chrome bajaba la lista esos 24 px.
    const sinSujetarse = decidida && '[overflow-anchor:none]'
    if (enTabla)
      return (
        <TR ref={this.ponerCaja} onPointerDownCapture={this.seToco} className={cn(sinSujetarse)} {...datos}>
          {children}
        </TR>
      )
    // `grid`: la tarjeta llena el alto guardado.
    return (
      <div ref={this.ponerCaja} onPointerDownCapture={this.seToco} className={cn('grid', sinSujetarse)}>
        {children}
      </div>
    )
  }
}
