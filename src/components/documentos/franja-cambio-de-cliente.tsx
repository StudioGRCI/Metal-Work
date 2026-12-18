import { ArrowLeftRight } from 'lucide-react'
import Link from 'next/link'

import type { UltimoCambio } from '@/lib/datos/cambios-de-cliente'
import { fecha, fechaHora } from '@/lib/format'

import { MarcarEnterado } from './marcar-enterado'
import { RehacerPdfDelCambio } from './rehacer-pdf-del-cambio'

const ENLACE = 'font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'

/**
 * La franja del último cambio de cliente, en la OT y en cada pantalla donde se
 * trabaja la unidad por su código (entrega 3: «En la OT y en el código interno
 * queda una franja visible con el cambio, y cada área marca Enterado»).
 *
 * A quien le toca marcar, en ámbar, con el aviso entero y su «Enterado». A los
 * demás (quien ya marcó, quien avisó, quien solo consulta), una línea suave con
 * el cambio y cuántas áreas se alinearon: el aviso grande que se queda para
 * todos hasta que marque la última área deja de avisar, y en el teléfono bajaba
 * las pestañas de la OT debajo de la barra. Quién falta, en «Ver quién se
 * alineó». Las piezas van en el mismo orden en los dos casos: así el
 * «Enterado» que se toca sigue montado cuando la pantalla se pone al día, y
 * dice ahí mismo que quedó.
 */
export function FranjaCambioDeCliente({ cambio, puedeRehacerPdf = false }: { cambio: UltimoCambio; puedeRehacerPdf?: boolean }) {
  if (!cambio) return null
  if (cambio === 'no-se-pudo-leer') {
    return (
      <p className="mb-4 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro" data-franja-cambio-de-cliente="sin-leer">
        No se pudo leer si esta unidad cambió de cliente. Vuelve a cargar la pantalla en un momento.
      </p>
    )
  }
  const total = cambio.frentes.length
  const alineadas = cambio.frentes.filter((f) => f.enterado_en).length
  const detalle = `/avisos/cambio-de-cliente/${cambio.id}`
  // Un cambio que ya no vale (la OT se anuló, o la unidad volvió a cambiar) no
  // pide «Enterado»: «0 de 14 áreas se alinearon» se leía como algo por hacer.
  const pendiente = cambio.vigente && alineadas < total
  const enAmbar = cambio.me_toca
  // El taller trabaja las dos unidades del intercambio: se dice con cuál.
  const conLaOtra = cambio.pareja ? `con la OT ${cambio.pareja.orden_numero}` : 'con otra OT'

  return (
    <section
      aria-label="Cambio de cliente"
      className={enAmbar
        ? 'mb-4 space-y-2 rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-3 py-3 text-sm text-texto'
        : 'mb-4 space-y-1 rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto'}
      data-franja-cambio-de-cliente={!cambio.vigente ? 'ya-no-vale' : pendiente ? 'pendiente' : 'alineado'}
      data-me-toca={enAmbar ? '' : undefined}
    >
      <p className={enAmbar ? 'flex items-center gap-2 font-semibold text-aviso' : 'flex items-start gap-2'}>
        <ArrowLeftRight aria-hidden className={enAmbar ? 'size-4 shrink-0' : 'mt-0.5 size-4 shrink-0 text-texto-suave'} />
        {enAmbar ? (
          <span>{cambio.tipo === 'INTERCAMBIO' ? `Intercambio ${conLaOtra}` : 'Cambio de cliente'} · {fechaHora(cambio.creado_en)}</span>
        ) : (
          <span className="text-pretty">
            Desde el {fechaHora(cambio.creado_en)}{cambio.tipo === 'INTERCAMBIO' ? `, por un intercambio ${conLaOtra},` : ''} la unidad es de <strong>{cambio.cliente_despues}</strong> (antes, {cambio.cliente_antes}).
          </span>
        )}
      </p>
      {/* Lo que cambió, sin repetir la OT ni su código, que ya están a la vista:
          el aviso entero medía 318 px en el teléfono y bajaba las pestañas de la
          OT. El aviso tal como llegó, en su página. */}
      {enAmbar && (
        <p className="text-pretty" data-aviso-del-cambio>
          De <strong>{cambio.cliente_antes}</strong> a <strong>{cambio.cliente_despues}</strong>
          {/* La razón social suele terminar en punto («S.A.»): no se le pone otro. */}
          {cambio.cliente_despues.trim().endsWith('.') ? '' : '.'} Motivo: {conPunto(cambio.motivo)}
          {cambio.fecha_entrega_despues && cambio.fecha_entrega_despues !== cambio.fecha_entrega_antes
            && ` Nueva fecha de entrega: ${fecha(cambio.fecha_entrega_despues)}.`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {cambio.mi_frente && cambio.vigente && <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} yaEnterado={!cambio.me_toca} />}
        <span className="text-texto-suave" data-quien-falta>
          {!cambio.vigente
            ? (cambio.ot_anulada
              ? 'La OT se anuló: este cambio ya no pide «Enterado».'
              : 'La unidad volvió a cambiar de cliente: este cambio ya no pide «Enterado».')
            : pendiente
              ? `${alineadas} de ${total} ${total === 1 ? 'área se alineó' : 'áreas se alinearon'}.`
              : total > 0 ? 'Todas las áreas se alinearon.' : ''}
        </span>
        <Link href={detalle} className={ENLACE}>
          {pendiente ? 'Ver quién se alineó' : 'Ver el cambio'}
        </Link>
      </div>
      {puedeRehacerPdf && cambio.vigente && (
        <RehacerPdfDelCambio cambioId={cambio.id} ordenId={cambio.orden_id} pendiente={cambio.pdf_pendiente} />
      )}
    </section>
  )
}

function conPunto(texto: string) {
  const t = texto.trim()
  return /[.!?…]$/.test(t) ? t : `${t}.`
}
