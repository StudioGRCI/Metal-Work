'use client'

import Link from 'next/link'
import { ArrowUpRight, Link2 } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { abiertosDelMaterial, type AbiertoDelMaterial } from '@/app/(app)/acciones-abiertos'
import { esDeLaVersionAnterior } from '@/lib/envio'
import { cantidad } from '@/lib/format'

/** Cuántos se nombran; el resto se cuenta. En el teléfono la caja no debe crecer sin fin. */
const A_LA_VISTA = 4

/**
 * Lo que ya está abierto para el material que se registra por fuera (entrega 4
 * del plan de áreas conectadas): el RQ que lo pide sin compra y la OC aprobada
 * que todavía no llega. La compra directa, «Llegó material» y el ingreso
 * general lo ofrecen para unirse a ellos. No frena: si de verdad es otra cosa,
 * se sigue como siempre.
 *
 * Pregunta a la base cada vez que cambian los materiales; si no se pudo leer,
 * no dice nada: es una ayuda, no un paso.
 */
export function AbiertosDelMaterial({
  materiales,
  para,
  nombres,
  unidades,
  sinCompras = false,
}: {
  /** Los materiales del catálogo que se están registrando. */
  materiales: string[]
  /** `compra`: la OC directa; `ingreso`: lo que entra a Almacén sin compra. */
  para: 'compra' | 'ingreso'
  /** El nombre de cada material, para decir de cuál es con más de uno. */
  nombres?: Record<string, string>
  /** La unidad de cada material, para las cantidades. */
  unidades?: Record<string, string | null>
  /** Sin las OC: donde la pantalla ya dice lo que está por llegar (el inventario). */
  sinCompras?: boolean
}) {
  const clave = [...new Set(materiales.filter(Boolean))].sort().join(',')
  const [leido, setLeido] = useState<{ clave: string; filas: AbiertoDelMaterial[]; fallo?: boolean }>({ clave: '', filas: [] })
  useEffect(() => {
    if (!clave) return
    let vigente = true
    abiertosDelMaterial(clave.split(',')).then(
      (r) => {
        if (vigente) setLeido({ clave, filas: r.ok ? (r.datos ?? []) : [], fallo: !r.ok })
      },
      (e: unknown) => {
        // De una pestaña de antes del último despliegue: lo anota para toda la pantalla.
        // Esa la dice el aviso de arriba; otra falla, esta misma caja.
        const vieja = esDeLaVersionAnterior(e)
        if (vigente) setLeido({ clave, filas: [], fallo: !vieja })
      },
    )
    return () => {
      vigente = false
    }
  }, [clave])

  // Solo lo leído para estos materiales: lo de los que ya no están no se dice.
  const filas = clave && leido.clave === clave ? leido.filas.filter((f) => !sinCompras || f.tipo === 'REQUERIMIENTO') : []
  const varios = new Set(filas.map((f) => f.material)).size > 1
  const vistas = filas.slice(0, A_LA_VISTA)
  // Sin poder leerlo no se calla: la caja vacía diría que no hay nada abierto.
  const fallo = Boolean(clave && leido.clave === clave && leido.fallo)
  return (
    // Siempre montada: la que nace con su texto no se anuncia.
    <div role="status" className={filas.length > 0 || fallo ? 'rounded-[var(--radius-base)] border border-borde bg-superficie-2 p-3 text-sm' : 'sr-only'} data-abiertos-del-material={filas.length || undefined}>
      {fallo && (
        <p className="text-texto-suave" data-abiertos-sin-leer>
          {`No se pudo leer si ya hay ${sinCompras ? 'un requerimiento abierto' : 'un pedido o una compra abiertos'} de ${clave.includes(',') ? 'estos materiales' : 'este material'}. Puedes seguir: si dudas, míralo en Atención.`}
        </p>
      )}
      {filas.length > 0 && (
        <>
          <p className="flex items-start gap-2 font-medium text-texto">
            <Link2 aria-hidden className="mt-0.5 size-4 shrink-0 text-acento" />
            {para === 'compra'
              ? filas.length > 1
                ? 'Ya hay pedidos o compras abiertos para esto: únelo a ellos en vez de comprarlo suelto.'
                : 'Ya hay un pedido o una compra abiertos para esto: únelo en vez de comprarlo suelto.'
              : // Sin ninguna compra en la lista no hay a qué unir el ingreso: los RQ se atienden después.
                sinCompras || filas.every((f) => f.tipo === 'REQUERIMIENTO')
                ? filas.length > 1
                  ? 'Hay requerimientos abiertos que esperan este material: después de guardarlo, atiéndelos en Atención.'
                  : 'Un requerimiento abierto espera este material: después de guardarlo, atiéndelo en Atención.'
                : filas.length > 1
                  ? 'Ya hay compras o pedidos abiertos para esto: únelo a ellos en vez de registrarlo suelto.'
                  : 'Ya hay una compra o un pedido abiertos para esto: únelo en vez de registrarlo suelto.'}
          </p>
          <ul className="mt-2 space-y-2">
            {vistas.map((f) => (
              <Abierto
                key={`${f.tipo}-${f.documento}-${f.material}`}
                fila={f}
                para={para}
                material={varios ? nombres?.[f.material] : undefined}
                unidad={unidades?.[f.material] ?? null}
              />
            ))}
          </ul>
          {filas.length > vistas.length && (
            <p className="mt-2 text-xs text-texto-suave">Y {filas.length - vistas.length} más con estos materiales.</p>
          )}
          <p className="mt-2 text-xs text-texto-suave">Si es otra cosa, sigue: esto no frena el registro.</p>
        </>
      )}
    </div>
  )
}

function Abierto({ fila: f, para, material, unidad }: { fila: AbiertoDelMaterial; para: 'compra' | 'ingreso'; material?: string; unidad: string | null }) {
  const cuanto = (
    <span className="tabular whitespace-nowrap">
      {cantidad(f.cantidad)}
      {unidad ? ` ${unidad}` : ''}
    </span>
  )
  const documento = (
    <span className="tabular font-medium text-texto">
      {f.numero}
      {f.codigo_interno && f.tipo === 'REQUERIMIENTO' && <span className="font-normal text-texto-suave"> ({f.codigo_interno})</span>}
    </span>
  )
  const de = material ? <span className="text-texto-suave">{material}: </span> : null
  if (f.tipo === 'REQUERIMIENTO') {
    // Por atender todavía espera la revisión de stock: no se compra ni se marca listo desde aquí.
    const porRevisar = f.estado === 'POR_ATENDER'
    return (
      <li className="text-texto">
        {de}
        {documento}{' '}
        {porRevisar ? (
          para === 'compra' ? (
            <>lo pide ({cuanto}) y espera la revisión de stock de Almacén: se compra lo que falte después.</>
          ) : (
            <>lo pide ({cuanto}) y espera tu revisión de stock: al revisarlo, cuenta lo que entra ahora.</>
          )
        ) : para === 'compra' ? (
          <>lo pide y espera su compra: le faltan {cuanto}.</>
        ) : (
          <>lo espera: le faltan {cuanto}. Con lo que entra, márcalo «Listo en almacén».</>
        )}{' '}
        <EnOtraPestana href={para === 'compra' && !porRevisar ? `/requerimientos/atencion?vista=comprar&rq=${f.documento}` : `/requerimientos/atencion#rq-${f.documento}`}>
          {para === 'compra' && !porRevisar ? 'Comprarlo desde su RQ' : 'Ver el RQ en Atención'}
        </EnOtraPestana>
      </li>
    )
  }
  return (
    <li className="text-texto">
      {de}
      {documento} {para === 'compra' ? <>ya lo compra: faltan llegar {cuanto}.</> : <>todavía no termina de llegar: faltan {cuanto}.</>}{' '}
      <EnOtraPestana href={para === 'compra' ? `/compras/ordenes#oc-${f.documento}` : '/almacen/compras?vista=pendientes'}>
        {para === 'compra' ? 'Ver la OC' : 'Recibirla desde Compras'}
      </EnOtraPestana>
    </li>
  )
}

/**
 * El enlace abre otra pestaña: lo que se está escribiendo (la OC, el ingreso)
 * queda donde estaba. En el teléfono va en su renglón: con 44 px dentro de la
 * frase, abría un hueco entre sus dos líneas.
 */
function EnOtraPestana({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener"
      className="flex min-h-11 w-fit items-center gap-0.5 font-medium text-acento hover:underline sm:inline-flex sm:min-h-0"
    >
      {children}
      <ArrowUpRight aria-hidden className="size-3.5" />
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </Link>
  )
}
