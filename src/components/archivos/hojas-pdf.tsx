'use client'

import { useEffect, useRef, useState } from 'react'

import { abrirPdf, loQueLeFalta, porQueNoAbre, type DocumentoPdf, type PorQueNoAbre } from './pdf'

type Hoja = { ancho: number; alto: number }

/** Lo que aguanta el lienzo de un teléfono: con más, el iPhone lo deja en blanco sin avisar. */
const PIXELES_A_LO_MAS = 16_000_000

/**
 * El PDF abierto y lo que mide cada hoja. Se dibuja en la página, no en un
 * `iframe`, que sale en blanco en el navegador integrado (skill `diseno` ›
 * Trampas).
 */
export function usePdf(archivo: Blob) {
  const [pdf, setPdf] = useState<{ de: Blob; documento: DocumentoPdf; hojas: Hoja[] } | { de: Blob; error: PorQueNoAbre } | null>(null)
  useEffect(() => {
    const corte = new AbortController()
    async function abrir() {
      try {
        const documento = await abrirPdf(archivo, corte.signal)
        const hojas: Hoja[] = []
        for (let n = 1; n <= documento.numPages && !corte.signal.aborted; n++) {
          const { width, height } = (await documento.getPage(n)).getViewport({ scale: 1 })
          hojas.push({ ancho: width, alto: height })
        }
        if (!corte.signal.aborted) setPdf({ de: archivo, documento, hojas })
      } catch (e) {
        if (!corte.signal.aborted) setPdf({ de: archivo, error: porQueNoAbre(e) })
      }
    }
    void abrir()
    return () => corte.abort()
  }, [archivo])
  return pdf?.de === archivo ? pdf : null
}

/**
 * Las hojas del PDF una debajo de otra, dibujadas al ancho pedido. Solo se
 * dibujan las que están cerca de la vista: un juego de planos de veinte hojas
 * dibujado entero llenaba la memoria del teléfono.
 */
export function HojasPdf({ documento, hojas, ancho, giro = 0, alVerHoja, alFaltarAlgo }: { documento: DocumentoPdf; hojas: Hoja[]; ancho: number; giro?: number; alVerHoja?: (n: number) => void; alFaltarAlgo?: () => void }) {
  const lista = useRef<HTMLOListElement>(null)
  const avisar = useRef(alVerHoja)
  useEffect(() => {
    avisar.current = alVerHoja
  })
  // La hoja que se está mirando es la que más se ve; si varias se ven enteras,
  // la primera. Con la que cruzaba el centro, tres hojas echadas en el teléfono
  // abrían en «Pág. 2 de 3». Y al fondo, la última: si caben dos, no se llegaba.
  useEffect(() => {
    const ol = lista.current
    const raiz = ol?.closest('[data-lienzo]')
    if (!ol || !raiz) return
    const seVe = new Map<Element, number>()
    let dicha = 0
    const decir = () => {
      const alFondo = raiz.scrollTop > 0 && raiz.scrollTop + raiz.clientHeight >= raiz.scrollHeight - 2
      const partes = [...ol.children].map((h) => seVe.get(h) ?? 0)
      const mayor = Math.max(...partes)
      const n = alFondo ? partes.length : partes.findIndex((p) => p > mayor * 0.98) + 1
      if (mayor === 0 || n === dicha) return
      dicha = n
      avisar.current?.(n)
    }
    const vigia = new IntersectionObserver(
      (cambios) => {
        for (const c of cambios) seVe.set(c.target, c.intersectionRatio)
        decir()
      },
      { root: raiz, threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    )
    for (const hoja of ol.children) vigia.observe(hoja)
    raiz.addEventListener('scroll', decir, { passive: true })
    return () => {
      vigia.disconnect()
      raiz.removeEventListener('scroll', decir)
    }
  }, [hojas.length])
  return (
    <ol ref={lista} className="grid gap-3 p-2 sm:p-4">
      {hojas.map((h, i) => (
        <HojaPdf key={i} documento={documento} n={i + 1} de={hojas.length} proporcion={giro % 180 === 0 ? h.alto / h.ancho : h.ancho / h.alto} ancho={ancho} giro={giro} alFaltarAlgo={alFaltarAlgo} />
      ))}
    </ol>
  )
}

function HojaPdf({ documento, n, de, proporcion, ancho, giro, alFaltarAlgo }: { documento: DocumentoPdf; n: number; de: number; proporcion: number; ancho: number; giro: number; alFaltarAlgo?: () => void }) {
  const sitio = useRef<HTMLLIElement>(null)
  const papel = useRef<HTMLDivElement>(null)
  const [cerca, setCerca] = useState(n === 1)
  const [estado, setEstado] = useState<'dibujando' | 'lista' | 'incompleta' | 'error'>('dibujando')
  const avisar = useRef(alFaltarAlgo)
  useEffect(() => {
    avisar.current = alFaltarAlgo
  })

  useEffect(() => {
    const e = sitio.current
    if (!e) return
    const raiz = e.closest('[data-lienzo]')
    const cercania = new IntersectionObserver(([x]) => setCerca(x.isIntersecting), { root: raiz, rootMargin: '600px' })
    cercania.observe(e)
    return () => cercania.disconnect()
  }, [])

  useEffect(() => {
    const destino = papel.current
    if (!destino) return
    if (!cerca) {
      destino.replaceChildren()
      // Y las imágenes que el lector guarda de cada hoja: un escaneo de sesenta
      // páginas recorrido entero pasaba de 2 GB y el teléfono cerraba la pestaña.
      void documento.getPage(n).then((hoja) => hoja.cleanup(), () => {})
      return
    }
    let vigente = true
    let cancelar: (() => void) | null = null
    async function dibujar() {
      // La que volvió a la vista está sin dibujar. La incompleta no: su aviso se iba y corría la página.
      if (!papel.current?.firstChild) setEstado((e) => (e === 'lista' ? 'dibujando' : e))
      try {
        const hoja = await documento.getPage(n)
        if (!vigente) return
        const rotation = (hoja.rotate + giro) % 360
        const natural = hoja.getViewport({ scale: 1, rotation })
        const nitidez = Math.min(window.devicePixelRatio || 1, 2)
        const escala = Math.min((ancho * nitidez) / natural.width, Math.sqrt(PIXELES_A_LO_MAS / (natural.width * natural.height)))
        const vista = hoja.getViewport({ scale: escala, rotation })
        // En un lienzo aparte, que reemplaza al de antes cuando termina: así
        // al acercarse la hoja se ve borrosa un momento y no en blanco.
        const lienzo = document.createElement('canvas')
        lienzo.width = Math.ceil(vista.width)
        lienzo.height = Math.ceil(vista.height)
        lienzo.className = 'block size-full'
        const contexto = lienzo.getContext('2d')
        if (!contexto) throw new Error('sin lienzo')
        const tarea = hoja.render({ canvas: lienzo, canvasContext: contexto, viewport: vista })
        cancelar = () => tarea.cancel()
        await tarea.promise
        if (!vigente) return
        papel.current?.replaceChildren(lienzo)
        const falta = loQueLeFalta(documento, hoja)
        setEstado(falta === 'una-imagen' ? 'incompleta' : 'lista')
        if (falta === 'algo-del-documento') avisar.current?.()
      } catch {
        if (vigente) setEstado('error')
      }
    }
    // Mientras los dedos se mueven el ancho cambia sesenta veces por segundo.
    const reloj = setTimeout(() => void dibujar(), destino.firstChild ? 180 : 0)
    return () => {
      vigente = false
      clearTimeout(reloj)
      cancelar?.()
    }
  }, [documento, n, ancho, giro, cerca])

  return (
    <li ref={sitio} className="mx-auto" style={{ width: ancho }} data-hoja={n} data-estado={estado}>
      {/* Encima de la hoja y no sobre ella: tapaba el encabezado del documento. */}
      {estado === 'incompleta' && (
        <p role="alert" className="sticky left-2 mb-2 w-fit max-w-[calc(100vw-2rem)] rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto">
          A la página {n} le falta una imagen que no se pudo leer. Ábrelo aparte para verla completa.
        </p>
      )}
      <div className="relative bg-superficie shadow-base" style={{ height: ancho * proporcion }}>
        <div ref={papel} role="img" aria-label={`Página ${n} de ${de} del PDF`} className="size-full" />
        {estado === 'dibujando' && cerca && <span aria-hidden className="absolute inset-x-0 top-1/3 text-center text-sm text-texto-suave">Dibujando la página…</span>}
        {estado === 'error' && (
          <span role="alert" className="absolute inset-x-0 top-1/3 px-4 text-center text-sm text-texto">
            No se pudo dibujar la página {n}. Ábrelo aparte para verla.
          </span>
        )}
      </div>
    </li>
  )
}
