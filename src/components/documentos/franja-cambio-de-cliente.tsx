import { ArrowLeftRight } from 'lucide-react'
import Link from 'next/link'

import type { CambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { fechaHora } from '@/lib/format'

import { MarcarEnterado } from './marcar-enterado'

/** «Almacén, Calidad y Ventas». */
function enLista(nombres: string[]) {
  if (nombres.length <= 1) return nombres.join('')
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

/**
 * La franja del último cambio de cliente, en la OT y en cada pantalla donde se
 * trabaja la unidad por su código (entrega 3: «En la OT y en el código interno
 * queda una franja visible con el cambio, y cada área marca Enterado»).
 *
 * Mientras falte algún puesto, en ámbar, con el aviso entero, quién falta y el
 * «Enterado» de quien mira si le toca. Con todos alineados queda una línea
 * suave: el cambio sigue siendo cierto y alguien que llega después lo lee.
 */
export function FranjaCambioDeCliente({ cambio }: { cambio: CambioDeCliente }) {
  const faltan = cambio.frentes.filter((f) => !f.enterado_en)
  const total = cambio.frentes.length
  const detalle = `/avisos/cambio-de-cliente/${cambio.id}`

  if (faltan.length === 0) {
    return (
      <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto"
        data-franja-cambio-de-cliente="alineado">
        <ArrowLeftRight aria-hidden className="size-4 shrink-0 text-texto-suave" />
        <span className="text-pretty">
          Desde el {fechaHora(cambio.creado_en)} la unidad es de <strong>{cambio.cliente_despues}</strong> (antes, {cambio.cliente_antes}).
          {total > 0 ? ' Todas las áreas se alinearon.' : ''}
        </span>
        <Link href={detalle} className="font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
          Ver el cambio
        </Link>
      </p>
    )
  }

  return (
    <section
      aria-label="Cambio de cliente"
      className="mb-4 space-y-2 rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-3 py-3 text-sm text-texto"
      data-franja-cambio-de-cliente="pendiente"
    >
      <p className="flex items-center gap-2 font-semibold text-aviso">
        <ArrowLeftRight aria-hidden className="size-4 shrink-0" />
        Cambio de cliente · {fechaHora(cambio.creado_en)}
      </p>
      <p className="text-pretty" data-aviso-del-cambio>{cambio.aviso}</p>
      <p className="text-texto-suave text-pretty" data-quien-falta>
        {total - faltan.length} de {total} {total === 1 ? 'área se alineó' : 'áreas se alinearon'}. Falta: {enLista(faltan.map((f) => f.nombre))}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {cambio.me_toca && cambio.mi_frente && <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} />}
        <Link href={detalle} className="font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
          Ver quién se alineó
        </Link>
      </div>
    </section>
  )
}
