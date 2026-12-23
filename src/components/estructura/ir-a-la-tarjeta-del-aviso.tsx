'use client'

import { useEffect, useState } from 'react'

/**
 * El id que nombra la dirección; un `#` mal escrito no tumba la pantalla. Vale
 * lo que sigue al último `#`: al abrir un segundo aviso de la misma pantalla,
 * Next junta la ida con la puesta al día de haberlo marcado leído y la dirección
 * queda «#A#B»; leída entera no nombraba a nadie, y la tarjeta del segundo no se
 * marcaba.
 */
function idDeLaDireccion(): string {
  const crudo = window.location.hash.split('#').at(-1) ?? ''
  try {
    return decodeURIComponent(crudo)
  } catch {
    return crudo
  }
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
  const exacta = document.getElementById(id)
  if (exacta) return exacta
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
 * La tarjeta (`article`) y la fila de una tabla reciben el cursor sin nombre, y
 * el lector de pantalla no decía en cuál cayó: llevan el de su título.
 */
function nombrar(fila: HTMLElement) {
  if (!fila.matches('article, tr') || fila.hasAttribute('aria-label') || fila.hasAttribute('aria-labelledby')) return
  const titulo = fila.querySelector('h2, h3, h4') ?? fila.querySelector(fila.tagName === 'TR' ? 'td' : 'p')
  if (!titulo) return
  if (!titulo.id) titulo.id = `titulo-del-aviso-${documentoDe(idDeLaDireccion()) ?? 'fila'}`
  fila.setAttribute('aria-labelledby', titulo.id)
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
 * no espera tu aprobación», de lo que la persona acababa de decidir.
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
  // El id de lo que anunciaba el aviso, cuando no está en la lista.
  const [falta, setFalta] = useState<string | null>(null)
  useEffect(() => {
    let marcada: HTMLElement | null = null
    let cuadro = 0
    let buscado: string | null = null
    function irALaTarjeta() {
      const id = idDeLaDireccion()
      if (id === buscado) return
      buscado = id
      const tarjeta = id ? filaDe(id) : null
      setFalta(tarjeta ? null : documentoDe(id))
      if (tarjeta === marcada) return
      marcada?.removeAttribute('data-del-aviso')
      marcada = tarjeta
      if (!tarjeta) return
      abrirSusPliegues(tarjeta)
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
    alCambiar()
    const navegacion = (window as unknown as { navigation?: EventTarget }).navigation
    window.addEventListener('hashchange', alCambiar)
    window.addEventListener('popstate', alCambiar)
    navegacion?.addEventListener('currententrychange', alCambiar)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('hashchange', alCambiar)
      window.removeEventListener('popstate', alCambiar)
      navegacion?.removeEventListener('currententrychange', alCambiar)
      marcada?.removeAttribute('data-del-aviso')
    }
  }, [])
  // Solo cuando hace falta: una región fija en cada lista quedaba delante de la
  // de la propia pantalla («Pago registrado…»). Con llave, la de otro aviso se vuelve a decir.
  return siNoEsta && falta ? <YaNoEsta key={falta} texto={siNoEsta} /> : null
}

/** Nace vacía y su texto llega en la pintada siguiente: la región que nace con él no se anuncia. */
function YaNoEsta({ texto }: { texto: string }) {
  const [dicho, setDicho] = useState(false)
  useEffect(() => {
    const cuadro = requestAnimationFrame(() => setDicho(true))
    return () => cancelAnimationFrame(cuadro)
  }, [])
  return (
    <p
      role="status"
      data-aviso-sin-su-fila
      className="mb-5 rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto"
    >
      {dicho && texto}
    </p>
  )
}
