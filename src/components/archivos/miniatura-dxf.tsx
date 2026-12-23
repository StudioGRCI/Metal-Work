'use client'

import { FileCode } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { DibujoDelDxf } from '@/components/archivos/dibujo-dxf'
import { traerArchivo } from '@/components/archivos/traer-archivo'
import { DXF_EN_CHICO_HASTA } from '@/lib/dominio/archivos'
import type { DibujoDxf } from '@/lib/dominio/dxf'

/** Cuántos dibujos se piden a la vez: con la señal del taller, cuarenta juntos trababan lo demás. */
const A_LA_VEZ = 3
let pidiendo = 0
const cola: Array<() => void> = []
function conTurno(corte: AbortSignal): Promise<void> {
  return new Promise((listo, no) => {
    const entrar = () => {
      if (corte.aborted) return siguiente()
      pidiendo++
      listo()
    }
    corte.addEventListener('abort', () => no(corte.reason), { once: true })
    if (pidiendo < A_LA_VEZ) entrar()
    else cola.push(entrar)
  })
}
function siguiente() {
  cola.shift()?.()
}

/**
 * La pieza de un DXF dibujada en chico, para reconocerla en la lista. Se pide
 * recién cuando está por verse; si no se puede dibujar, o pesa tanto que
 * trabaría la lista, queda el ícono y el archivo se abre o se descarga igual.
 */
export function MiniaturaDxf({ url, nombre, bytes }: { url: string; nombre: string; bytes: number }) {
  const caja = useRef<HTMLSpanElement>(null)
  const [dibujo, setDibujo] = useState<DibujoDxf | null>(null)

  useEffect(() => {
    const e = caja.current
    if (!e || bytes > DXF_EN_CHICO_HASTA) return
    const corte = new AbortController()
    async function pedir() {
      try {
        await conTurno(corte.signal)
      } catch {
        return
      }
      try {
        const leido = await traerArchivo(url, nombre, corte.signal)
        if (!corte.signal.aborted && leido.dibujo) setDibujo(leido.dibujo)
      } catch {
        // Queda el ícono: el motivo lo dice el visor al tocarlo.
      } finally {
        pidiendo--
        siguiente()
      }
    }
    const vigia = new IntersectionObserver(
      ([x]) => {
        if (!x.isIntersecting) return
        vigia.disconnect()
        void pedir()
      },
      { rootMargin: '200px' },
    )
    vigia.observe(e)
    return () => {
      vigia.disconnect()
      corte.abort()
    }
  }, [url, nombre, bytes])

  return (
    <span ref={caja} aria-hidden data-miniatura-dxf={dibujo ? 'lista' : ''} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie text-texto-suave">
      {dibujo ? <DibujoDelDxf dibujo={dibujo} titulo="" grueso={1} conTextos={false} className="size-full p-0.5" /> : <FileCode className="size-5" />}
    </span>
  )
}
