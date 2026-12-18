import { ListChecks } from 'lucide-react'
import Link from 'next/link'

import {
  cambioDeAccesoriosParaLaFranja,
  type AccesorioDelCambio,
  type CambioDeAccesorios,
} from '@/lib/datos/cambios-de-accesorios'
import { cantidad, fechaHora } from '@/lib/format'

import { marcarEnteradoDeLosAccesorios } from '@/app/(app)/avisos/cambio-de-accesorios/acciones'

import { MarcarEnterado } from './marcar-enterado'

const ENLACE = 'font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'

/**
 * La franja del cambio de accesorios con el taller ya empezado (decisión del
 * 16/12: «Administración lo cambia con aviso y «Enterado», como el cambio de
 * cliente»), en la OT y en cada pantalla donde se trabaja la unidad por su
 * código. Lee su propio cambio: el que todavía le toca marcar a quien mira, o
 * el último. A quien le toca, en ámbar, con lo que cambió y su «Enterado»; a
 * los demás, una línea suave con cuántas áreas se alinearon.
 */
export async function FranjaCambioDeAccesorios(filtro: { orden?: string; codigo?: string }) {
  const cambio = await cambioDeAccesoriosParaLaFranja(filtro)
  if (!cambio) return null
  if (cambio === 'no-se-pudo-leer') {
    return (
      <p className="mb-4 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro" data-franja-cambio-de-accesorios="sin-leer">
        No se pudo leer si cambiaron los accesorios de esta unidad. Vuelve a cargar la pantalla en un momento.
      </p>
    )
  }
  const total = cambio.frentes.length
  const alineadas = cambio.frentes.filter((f) => f.enterado_en).length
  const vale = !cambio.ot_anulada
  const pendiente = vale && alineadas < total
  const enAmbar = cambio.me_toca

  return (
    <section
      aria-label="Cambio de accesorios"
      className={enAmbar
        ? 'mb-4 space-y-2 rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-3 py-3 text-sm text-texto'
        : 'mb-4 space-y-1 rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto'}
      data-franja-cambio-de-accesorios={!vale ? 'ya-no-vale' : pendiente ? 'pendiente' : 'alineado'}
      data-me-toca={enAmbar ? '' : undefined}
    >
      <p className={enAmbar ? 'flex items-center gap-2 font-semibold text-aviso' : 'flex items-start gap-2'}>
        <ListChecks aria-hidden className={enAmbar ? 'size-4 shrink-0' : 'mt-0.5 size-4 shrink-0 text-texto-suave'} />
        {enAmbar ? (
          <span>Cambiaron los accesorios · {fechaHora(cambio.creado_en)}</span>
        ) : (
          <span className="text-pretty">
            El {fechaHora(cambio.creado_en)} cambiaron los accesorios, con el taller ya empezado: {resumenCorto(cambio)}.
          </span>
        )}
      </p>
      {enAmbar && (
        <p className="text-pretty" data-aviso-del-cambio>
          {mayuscula(resumenCorto(cambio))}. Motivo: {conPunto(cambio.motivo)} La ficha pasó a la versión {cambio.version}.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {cambio.mi_frente && vale && (
          <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} yaEnterado={!cambio.me_toca} accion={marcarEnteradoDeLosAccesorios} />
        )}
        <span className="text-texto-suave" data-quien-falta>
          {!vale
            ? 'La OT se anuló: este cambio ya no pide «Enterado».'
            : pendiente
              ? `${alineadas} de ${total} ${total === 1 ? 'área se alineó' : 'áreas se alinearon'}.`
              : total > 0 ? 'Todas las áreas se alinearon.' : ''}
        </span>
        <Link href={`/avisos/cambio-de-accesorios/${cambio.id}`} className={ENLACE}>
          {pendiente ? 'Ver quién se alineó' : 'Ver el cambio'}
        </Link>
      </div>
    </section>
  )
}

/** «se agrega TOLDO (1 unid); se quita LUCES; cambia PORTA LLANTAS», como lo lee la planta. */
export function resumenCorto(cambio: Pick<CambioDeAccesorios, 'agregados' | 'quitados' | 'cambiados'>): string {
  const partes: string[] = []
  if (cambio.agregados.length) partes.push(`se agrega ${cambio.agregados.map(conCantidad).join(', ')}`)
  if (cambio.quitados.length) partes.push(`se quita ${cambio.quitados.map((a) => mayusculas(a.descripcion)).join(', ')}`)
  if (cambio.cambiados.length) partes.push(`cambia ${cambio.cambiados.map((c) => mayusculas(c.despues.descripcion)).join(', ')}`)
  return partes.join('; ') || 'sin cambios anotados'
}

/** «2 unid», o «2 unid, no incluye». */
export function comoVa(a: AccesorioDelCambio): string {
  return `${cantidad(a.cantidad)} ${a.unidad}${a.incluye ? '' : ', no incluye'}`
}

// Como en la OT y en su PDF: los accesorios en mayúsculas.
const mayusculas = (texto: string) => texto.toLocaleUpperCase('es-PE')

function conCantidad(a: AccesorioDelCambio) {
  return `${mayusculas(a.descripcion)} (${comoVa(a)})`
}

function mayuscula(texto: string) {
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`
}

function conPunto(texto: string) {
  const t = texto.trim()
  return /[.!?…]$/.test(t) ? t : `${t}.`
}
