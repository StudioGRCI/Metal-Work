import { ClipboardCheck } from 'lucide-react'
import Link from 'next/link'

import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'

/** Un código con pasos de la verificación que esperan el V°B° de quien mira. */
export type CodigoPorVerificar = { codigo: string; porMarcar: number; deQueOt?: string }

/** Cuántos códigos se ven sin abrir el pliegue: cada uno mide 145 px en el teléfono, y debajo va la lista. */
const A_LA_VISTA = 3

const enlace = (codigo: string) => `/seguimiento/codigo?${new URLSearchParams({ codigo, vista: 'verificacion' })}#seccion-elegida`

function Codigos({ codigos }: { codigos: CodigoPorVerificar[] }) {
  return (
    <ul className="divide-y divide-borde" aria-label="Códigos que esperan tu visto bueno">
      {codigos.map(({ codigo, porMarcar, deQueOt }) => (
        <li key={codigo} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-codigo-por-verificar={codigo}>
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link
                href={`/planos?q=${encodeURIComponent(codigo)}`}
                className="inline-flex min-h-11 items-center font-mono font-medium break-all text-acento hover:underline sm:min-h-0 sm:pointer-coarse:min-h-11"
              >
                {codigo}
                <span className="sr-only">: ver su tarjeta</span>
              </Link>
              <span className="tabular text-sm text-texto">
                {porMarcar} {porMarcar === 1 ? 'paso' : 'pasos'} por marcar
              </span>
            </p>
            {deQueOt && <p className="text-xs break-words text-texto-suave">{deQueOt}</p>}
          </div>
          <EnlaceBoton href={enlace(codigo)} tamano="sm" variante="secundario">
            <ClipboardCheck aria-hidden className="size-4" />
            Marcar los pasos<span className="sr-only"> de {codigo}</span>
          </EnlaceBoton>
        </li>
      ))}
    </ul>
  )
}

/**
 * Los códigos con pasos de la verificación que esperan el V°B° de este
 * supervisor, arriba de «Planos y etapas»: son los que cuenta el globo de la
 * pestaña, y dentro de la tarjeta de cada código quedaban a dos pantallas del
 * inicio en el teléfono. Va después de «Sin reporte de hoy», que es de cada día.
 */
export function EsperanTuVistoBueno({ codigos }: { codigos: CodigoPorVerificar[] }) {
  if (codigos.length === 0) return null
  const ordenados = [...codigos].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
  const plegados = ordenados.length - A_LA_VISTA
  return (
    <Tarjeta id="esperan-tu-visto-bueno" className="mb-5 scroll-mt-20 border-aviso" data-por-verificar={codigos.length}>
      <TarjetaCabecera
        titulo={`Esperan tu V°B° (${codigos.length} ${codigos.length === 1 ? 'código' : 'códigos'})`}
        ayuda="Los códigos con pasos de la verificación de la ficha que todavía no llevan el visto bueno de tu área. Compruébalos en la unidad y márcalos."
      />
      <Codigos codigos={ordenados.slice(0, A_LA_VISTA)} />
      {plegados > 0 && (
        <Pliegue titulo={plegados === 1 ? 'Ver el otro código' : `Ver los otros ${plegados} códigos`} className="border-t border-borde [&>summary]:px-4">
          <Codigos codigos={ordenados.slice(A_LA_VISTA)} />
        </Pliegue>
      )}
    </Tarjeta>
  )
}
