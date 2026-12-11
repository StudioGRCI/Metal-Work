'use client'

import { FileSpreadsheet, FileText, FileType } from 'lucide-react'
import { useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { guardarEnElEquipo, nombreDeLaDescarga } from '@/lib/descarga'

const FORMATOS = {
  pdf: { tipo: 'application/pdf', nombre: 'el PDF', boton: 'PDF', Icono: FileText },
  word: { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', nombre: 'el Word', boton: 'Word', Icono: FileType },
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre: 'el Excel', boton: 'Excel', Icono: FileSpreadsheet },
} as const
type Formato = keyof typeof FORMATOS

type Estado = { tipo: 'nada' } | { tipo: 'preparando'; que: Formato } | { tipo: 'listo'; texto: string } | { tipo: 'error'; texto: string }

/**
 * «Descargar la OT» en PDF, Word o Excel (observaciones de Administración,
 * pedido 6, 2026-12-10). Pide el archivo y mira que sea él antes de guardarlo,
 * como `ReportePorPeriodo`: sin sesión, la ruta lleva a otra pantalla y un
 * `<a download>` guardaba ese HTML con el nombre de la OT.
 */
export function DescargarOt({ ordenId, numero, className }: { ordenId: string; numero: string; className?: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'nada' })
  const ocupado = useRef(false)

  async function bajar(formato: Formato) {
    if (ocupado.current) return
    ocupado.current = true
    const f = FORMATOS[formato]
    setEstado({ tipo: 'preparando', que: formato })
    try {
      const respuesta = await fetch(`/ordenes/${ordenId}/documento?formato=${formato}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!respuesta.ok || !(respuesta.headers.get('content-type') ?? '').startsWith(f.tipo)) {
        const motivo = respuesta.headers.get('content-type')?.startsWith('application/json') ? ((await respuesta.json()) as { error?: string }).error : null
        setEstado({
          tipo: 'error',
          texto: motivo ?? (respuesta.redirected
            ? `No se pudo preparar ${f.nombre}: la sesión venció o cambió. Vuelve a cargar la pantalla.`
            : `No se pudo preparar ${f.nombre}. Vuelve a intentar en un momento.`),
        })
        return
      }
      guardarEnElEquipo(new File([await respuesta.blob()], nombreDeLaDescarga(respuesta, `MW-OT-${numero}`), { type: f.tipo }))
      setEstado({ tipo: 'listo', texto: `Listo: la OT ${numero} en ${f.boton} quedó en tus descargas.` })
    } catch {
      setEstado({ tipo: 'error', texto: `No se pudo preparar ${f.nombre}: revisa la conexión y vuelve a intentar.` })
    } finally {
      ocupado.current = false
    }
  }

  const preparando = estado.tipo === 'preparando'
  return (
    <div className={className} data-descargar-ot="">
      {/* En el teléfono el rótulo va en su renglón y los tres botones en uno:
          al lado del rótulo, «Excel» bajaba solo a otro renglón. */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Descargar la OT ${numero}`}>
        <span className="basis-full text-xs text-texto-suave sm:basis-auto">Descargar la OT</span>
        {(Object.keys(FORMATOS) as Formato[]).map((formato) => {
          const { boton, Icono } = FORMATOS[formato]
          return (
            <Boton
              key={formato}
              type="button"
              tamano="sm"
              variante="contorno"
              cargando={preparando && estado.que === formato}
              disabled={preparando}
              onClick={() => bajar(formato)}
              aria-label={`Descargar la OT en ${boton}`}
              data-bajar-ot={formato}
            >
              <Icono aria-hidden className="size-3.5" />
              {boton}
            </Boton>
          )
        })}
      </div>
      {/* Siempre montadas: la región que nace con su texto no se anuncia. */}
      <p role="status" className={estado.tipo === 'preparando' || estado.tipo === 'listo' ? 'mt-1 text-xs text-texto-suave' : 'sr-only'}>
        {estado.tipo === 'preparando' ? `Preparando ${FORMATOS[estado.que].nombre}…` : estado.tipo === 'listo' ? estado.texto : ''}
      </p>
      <p role="alert" className={estado.tipo === 'error' ? 'mt-1 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro' : 'sr-only'}>
        {estado.tipo === 'error' ? estado.texto : ''}
      </p>
    </div>
  )
}
