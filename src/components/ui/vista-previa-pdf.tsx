'use client'

import { useEffect, useRef, useState } from 'react'

import { abrirPdf, loQueLeFalta, porQueNoAbre, type DocumentoPdf, type PorQueNoAbre } from '@/components/archivos/pdf'
import { Boton } from '@/components/ui/boton'

// En su caja: el fondo de atrás es el del papel, blanco también con el tema oscuro.
const AVISO = 'rounded-lg bg-aviso-suave px-3 py-2 text-sm text-texto'

/**
 * Dibuja el PDF dentro del sistema aunque el navegador no tenga visor integrado.
 * `soloVer`: el de un documento ya guardado, y no el que se elige para enviarlo.
 */
export function VistaPreviaPdf({ archivo, titulo, soloVer = false }: { archivo: File; titulo: string; soloVer?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const documento = useRef<DocumentoPdf | null>(null)
  const [paginas, setPaginas] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [estado, setEstado] = useState<'cargando' | 'lista' | PorQueNoAbre | 'algo-del-documento' | 'una-imagen'>('cargando')
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    const corte = new AbortController()
    async function abrir() {
      try {
        const pdf = await abrirPdf(archivo, corte.signal)
        if (corte.signal.aborted) return
        documento.current = pdf
        setPagina(1)
        setPaginas(pdf.numPages)
      } catch (e) {
        if (!corte.signal.aborted) setEstado(porQueNoAbre(e))
      }
    }
    void abrir()
    return () => {
      documento.current = null
      corte.abort()
    }
  }, [archivo, intento])

  useEffect(() => {
    if (!paginas || !documento.current) return
    let vigente = true
    let cancelar: (() => void) | null = null
    async function dibujar() {
      try {
        const pdf = documento.current
        const lienzo = canvas.current
        if (!pdf || !lienzo) return
        const hoja = await pdf.getPage(pagina)
        if (!vigente) return
        const anchoOriginal = hoja.getViewport({ scale: 1 }).width
        const anchoDisponible = lienzo.parentElement?.clientWidth ?? anchoOriginal
        const escala = Math.min(2, Math.max(0.2, anchoDisponible / anchoOriginal))
        const resolucion = Math.min(window.devicePixelRatio || 1, 2)
        const vista = hoja.getViewport({ scale: escala * resolucion })
        lienzo.width = Math.ceil(vista.width)
        lienzo.height = Math.ceil(vista.height)
        lienzo.style.width = `${Math.ceil(vista.width / resolucion)}px`
        lienzo.style.height = `${Math.ceil(vista.height / resolucion)}px`
        const contexto = lienzo.getContext('2d')
        if (!contexto) throw new Error('No se pudo dibujar el PDF')
        const tarea = hoja.render({ canvas: lienzo, canvasContext: contexto, viewport: vista })
        cancelar = () => tarea.cancel()
        await tarea.promise
        if (vigente) setEstado(loQueLeFalta(pdf, hoja) ?? 'lista')
        hoja.cleanup()
      } catch {
        if (vigente) setEstado('no-se-pudo')
      }
    }
    void dibujar()
    return () => { vigente = false; cancelar?.() }
  }, [archivo, pagina, paginas])

  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex items-center justify-between gap-2 border-b border-borde px-3 py-2 text-xs text-texto-suave">
      <span className="truncate" title={titulo}>{titulo}</span>
      {paginas > 0 && <div className="flex shrink-0 items-center gap-2">
        <Boton type="button" tamano="sm" variante="fantasma" disabled={pagina === 1} onClick={() => { setEstado('cargando'); setPagina((n) => n - 1) }} aria-label="Página anterior">‹</Boton>
        <span className="tabular">{pagina} de {paginas}</span>
        <Boton type="button" tamano="sm" variante="fantasma" disabled={pagina === paginas} onClick={() => { setEstado('cargando'); setPagina((n) => n + 1) }} aria-label="Página siguiente">›</Boton>
      </div>}
    </div>
    <div className="min-h-[20rem] flex-1 overflow-auto bg-white p-2 text-center">
      {estado === 'cargando' && <p role="status" className="py-4 text-sm text-texto-suave">Preparando la vista previa…</p>}
      {estado === 'no-se-pudo' && <p role="alert" className="py-4 text-sm text-peligro">No se pudo mostrar el PDF. {soloVer ? 'Con «Ampliar» lo puedes descargar.' : 'Comprueba el archivo y vuelve a elegirlo.'}</p>}
      {estado === 'sin-lector' && (
        <div className="space-y-3">
          <p role="alert" className={AVISO}>No se pudo bajar lo que hace falta para mostrar el PDF. Revisa la conexión y vuelve a intentar.</p>
          <Boton type="button" variante="secundario" onClick={() => { setEstado('cargando'); setIntento((n) => n + 1) }}>Volver a intentar</Boton>
        </div>
      )}
      {estado === 'con-clave' && <p role="alert" className={AVISO}>Este PDF pide una clave para abrirse: aquí no se puede ver.</p>}
      {(estado === 'una-imagen' || estado === 'algo-del-documento') && (
        <p role="alert" className={`mb-2 ${AVISO}`}>
          {estado === 'una-imagen' ? 'A esta página le falta una imagen que no se pudo leer aquí.' : 'Aquí puede faltar algo de este PDF: una parte no se pudo dibujar.'} {soloVer ? 'Ábrelo aparte para verlo completo.' : 'El archivo no está dañado por eso: puedes enviarlo.'}
        </p>
      )}
      <canvas ref={canvas} role="img" aria-label={`Página ${pagina} de ${paginas || 1} del PDF`} className={estado === 'cargando' || estado === 'no-se-pudo' || estado === 'con-clave' || estado === 'sin-lector' ? 'hidden' : 'mx-auto block max-w-full'} />
    </div>
  </div>
}
