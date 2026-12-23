'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * El id que nombra la dirección; un `#` mal escrito no tumba la pantalla. Vale
 * lo que sigue al último `#`: al abrir un segundo aviso de la misma pantalla,
 * Next junta la ida con la puesta al día de haberlo marcado leído y la dirección
 * queda «#A#B»; leída entera no nombraba a nadie, y la tarjeta del segundo no se
 * marcaba.
 */
function idDe(direccion: string): string {
  const crudo = direccion.includes('#') ? (direccion.split('#').at(-1) ?? '') : ''
  try {
    return decodeURIComponent(crudo)
  } catch {
    return crudo
  }
}

const idDeLaDireccion = () => idDe(window.location.hash)

const SE_ABRIO_UN_AVISO = 'metal-work:se-abrio-un-aviso'

/**
 * La persona abrió un aviso: su fila se busca aunque sea la misma de antes. Lo
 * llaman la campana, la lista de avisos y el celular, junto con la ida.
 */
export function buscarLaFilaDelAviso(destino: string) {
  window.dispatchEvent(new CustomEvent<string>(SE_ABRIO_UN_AVISO, { detail: idDe(destino) }))
}

const TERMINA_EN_UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** El id del documento que nombra la dirección, sin el prefijo de su fila (`oc-`, `rq-`…). */
const documentoDe = (id: string) => TERMINA_EN_UUID.exec(id)?.[0].toLowerCase() ?? null

/**
 * La fila de lo que anuncia el aviso: la que lleva ese id, o la que dice de
 * qué documento es con `data-fila-de` (varios, separados por espacio, si la
 * tarjeta junta varios: los DXF de un envío). La lista que se pinta dos veces
 * —ficha en el teléfono, tabla en el monitor— da la que está a la vista. La que
 * está dentro de un pliegue cerrado cuenta: se abre al llegar.
 */
function filaDe(id: string): HTMLElement | null {
  const exactas = id ? [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(id)}"]`)] : []
  if (exactas.length > 0) return exactas.find((f) => f.getClientRects().length > 0) ?? exactas[0]
  const documento = documentoDe(id)
  if (!documento) return null
  const filas = [...document.querySelectorAll<HTMLElement>(`[data-fila-de~="${documento}"]`)]
  return filas.find((f) => f.getClientRects().length > 0) ?? filas.find((f) => f.closest('details:not([open])')) ?? null
}

/** Abre los pliegues que la esconden («Pagados (12)», los planos anulados). */
function abrirSusPliegues(fila: HTMLElement) {
  for (let d = fila.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
}

/**
 * Entera a la vista: ni tapada por la barra de arriba, ni cortada por la de
 * pestañas del teléfono. La que empezaba a media pantalla dejaba sus botones
 * debajo de las pestañas.
 */
const estaALaVista = ({ top, bottom }: DOMRect) => top >= 64 && bottom <= window.innerHeight - 96

/**
 * La tarjeta (`article`, o el `div` de `Tarjeta`) y la fila de una tabla reciben
 * el cursor sin nombre, y el lector de pantalla no decía en cuál cayó: llevan el
 * de su título. La fila de una tabla, además, el de sus celdas con
 * `data-nombra-la-fila` («Aprobada»), si están a la vista.
 */
function nombrar(fila: HTMLElement) {
  if (!fila.matches('article, tr, div') || fila.hasAttribute('aria-label') || fila.hasAttribute('aria-labelledby')) return
  const esFila = fila.tagName === 'TR'
  const titulo = fila.querySelector('h2, h3, h4') ?? fila.querySelector(esFila ? 'td' : 'p')
  if (!titulo) return
  const partes = [titulo, ...(esFila ? fila.querySelectorAll('td[data-nombra-la-fila]') : [])].filter((p) => p.getClientRects().length > 0)
  if (partes.length === 0) return
  partes.forEach((parte, n) => {
    if (!parte.id) parte.id = `titulo-del-aviso-${documentoDe(idDeLaDireccion()) ?? 'fila'}-${n}`
  })
  // Un `div` sin rol no puede llevar nombre.
  if (fila.tagName === 'DIV' && !fila.hasAttribute('role')) fila.setAttribute('role', 'group')
  fila.setAttribute('aria-labelledby', partes.map((parte) => parte.id).join(' '))
}

/**
 * El aviso de la campana llega a la pantalla con `#<id>` de lo que anuncia: la
 * cotización en su lista (`destinoAviso`, y la ficha del cliente enlaza igual)
 * o la ficha técnica en la OT (`#ficha-tecnica`). Pero la ida de Next no
 * baja hasta ella cuando viene de otra pantalla (busca el ancla mientras se ve
 * el esqueleto de carga), y como navega sin recargar, `:target` nunca se
 * enciende: con la lista larga, el vendedor caía arriba o sobre otra tarjeta
 * (Plan 9.1, comprobado en el banco).
 *
 * Al montarse la lista, y cada vez que la dirección cambia de `#` sin salir de
 * la pantalla (otro aviso abierto aquí mismo), trae esa tarjeta a la vista, la
 * marca con `data-del-aviso` —y le quita la marca a la de antes— y le da el
 * cursor, para que el lector de pantalla empiece por ella. No toca el historial
 * ni la dirección. Lo de «aquí mismo» lo dice la Navigation API del navegador;
 * donde no la hay, la tarjeta igual baja (Next lo hace en esa ida) y solo no se
 * marca.
 *
 * Mira una vez por aviso: mientras la dirección nombre el mismo documento, la
 * pantalla puesta al día no lo vuelve a buscar. Gerencia aprobaba la compra, la
 * lista se ponía al día y la marca, con el cursor, saltaba sola a esa compra en
 * «Aprobadas que se pueden anular», sobre el botón «Anular»; o arriba salía «ya
 * no espera tu aprobación», de lo que la persona acababa de decidir. Si es la
 * persona quien vuelve a abrir ese aviso, sí se busca otra vez
 * (`buscarLaFilaDelAviso`): la campana se cerraba y no pasaba nada, con la vista
 * sobre el «Aprobar» de otra compra.
 *
 * Toda lista a la que lleva un aviso lo monta bajo su encabezado, y cada fila
 * lleva su id o su `data-fila-de`. La revisión de los avisos del 2026-12-23
 * abrió 129 clases con la cuenta de cada puesto: en 17 pantallas la lista se
 * abría arriba y nada decía cuál de todas era.
 *
 * `siNoEsta` es lo que se dice cuando el documento del aviso no está en la
 * lista —ya se aprobó, se pagó, o está en otra página—: sin eso, quien abría un
 * aviso viejo buscaba en vano una fila que ya no estaba. Solo sale si la
 * dirección nombra un documento (termina en su id), no con el ancla de una
 * sección.
 */
export function IrALaTarjetaDelAviso({ siNoEsta }: { siNoEsta?: string } = {}) {
  // Lo que anunciaba el aviso, cuando no está en la lista, y cuántas veces se buscó:
  // abierto otra vez, se dice otra vez.
  const [falta, setFalta] = useState<string | null>(null)
  useEffect(() => {
    let marcada: HTMLElement | null = null
    let cuadro = 0
    let buscado: string | null = null
    // El del aviso que se acaba de abrir: se busca aunque ya se haya buscado.
    let pedido: string | null = null
    let vez = 0
    function irALaTarjeta() {
      const id = idDeLaDireccion()
      if (id === buscado && id !== pedido) return
      pedido = null
      buscado = id
      let tarjeta = id ? filaDe(id) : null
      // Dentro de un pliegue cerrado, la ficha del teléfono y la fila del monitor
      // no se distinguen: la que se ve se elige con él abierto.
      if (tarjeta) {
        abrirSusPliegues(tarjeta)
        tarjeta = filaDe(id) ?? tarjeta
      }
      const documento = documentoDe(id)
      vez += 1
      setFalta(tarjeta || !documento ? null : `${documento} ${vez}`)
      marcada?.removeAttribute('data-del-aviso')
      marcada = tarjeta
      if (!tarjeta) return
      tarjeta.setAttribute('data-del-aviso', '')
      tarjeta.tabIndex = -1
      nombrar(tarjeta)
      if (!estaALaVista(tarjeta.getBoundingClientRect())) tarjeta.scrollIntoView({ block: 'start' })
      tarjeta.focus({ preventScroll: true })
    }
    // Después de que Next termine su ida y su desplazamiento.
    const alCambiar = () => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(irALaTarjeta)
    }
    const alAbrirUnAviso = (evento: Event) => {
      pedido = (evento as CustomEvent<string>).detail
    }
    alCambiar()
    const navegacion = (window as unknown as { navigation?: EventTarget }).navigation
    window.addEventListener('hashchange', alCambiar)
    window.addEventListener('popstate', alCambiar)
    window.addEventListener(SE_ABRIO_UN_AVISO, alAbrirUnAviso)
    navegacion?.addEventListener('currententrychange', alCambiar)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('hashchange', alCambiar)
      window.removeEventListener('popstate', alCambiar)
      window.removeEventListener(SE_ABRIO_UN_AVISO, alAbrirUnAviso)
      navegacion?.removeEventListener('currententrychange', alCambiar)
      marcada?.removeAttribute('data-del-aviso')
    }
  }, [])
  // Solo cuando hace falta: una región fija en cada lista quedaba delante de la
  // de la propia pantalla («Pago registrado…»). Con llave, la de otro aviso se vuelve a decir.
  return siNoEsta && falta ? <YaNoEsta key={falta} texto={siNoEsta} /> : null
}

/**
 * Nace vacía y su texto llega en la pintada siguiente: la región que nace con él
 * no se anuncia. Con la lista bajada, se trae a la vista: abierto el aviso, nada
 * se movía.
 */
function YaNoEsta({ texto }: { texto: string }) {
  const [dicho, setDicho] = useState(false)
  const linea = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const cuadro = requestAnimationFrame(() => {
      setDicho(true)
      if (linea.current && !estaALaVista(linea.current.getBoundingClientRect())) linea.current.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(cuadro)
  }, [])
  return (
    <p
      ref={linea}
      role="status"
      data-aviso-sin-su-fila
      className="mb-5 rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto"
    >
      {dicho && texto}
    </p>
  )
}
