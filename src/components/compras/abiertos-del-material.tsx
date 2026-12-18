'use client'

import Link from 'next/link'
import { Link2 } from 'lucide-react'
import { useEffect, useState } from 'react'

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
  const [leido, setLeido] = useState<{ clave: string; filas: AbiertoDelMaterial[] }>({ clave: '', filas: [] })
  useEffect(() => {
    if (!clave) return
    let vigente = true
    abiertosDelMaterial(clave.split(',')).then(
      (r) => {
        if (vigente) setLeido({ clave, filas: r.ok ? (r.datos ?? []) : [] })
      },
      (e: unknown) => {
        // De una pestaña de antes del último despliegue: lo anota para toda la pantalla.
        esDeLaVersionAnterior(e)
        if (vigente) setLeido({ clave, filas: [] })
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
  return (
    // Siempre montada: la que nace con su texto no se anuncia.
    <div role="status" className={filas.length > 0 ? 'rounded-[var(--radius-base)] border border-borde bg-superficie-2 p-3 text-sm' : 'sr-only'} data-abiertos-del-material={filas.length || undefined}>
      {filas.length > 0 && (
        <>
          <p className="flex items-start gap-2 font-medium text-texto">
            <Link2 aria-hidden className="mt-0.5 size-4 shrink-0 text-acento" />
            {para === 'compra'
              ? 'Ya hay un pedido o una compra abiertos para esto: únelo a ellos en vez de comprarlo suelto.'
              : sinCompras
                ? 'Un requerimiento abierto espera este material: después de guardarlo, revísalo en Atención para separarlo.'
                : 'Ya hay una compra o un pedido abiertos para esto: únelo a ellos en vez de registrarlo suelto.'}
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
  // En el teléfono el enlace va en su renglón: con 44 px dentro de la frase, abría un hueco entre sus dos líneas.
  const enlace = 'flex min-h-11 w-fit items-center font-medium text-acento hover:underline sm:inline-flex sm:min-h-0'
  if (f.tipo === 'REQUERIMIENTO') {
    return (
      <li className="text-texto">
        {de}
        {documento} {para === 'compra' ? <>lo pide y espera su compra: le faltan {cuanto}.</> : <>lo espera: le faltan {cuanto}.</>}{' '}
        <Link
          href={para === 'compra' ? `/requerimientos/atencion?vista=comprar&rq=${f.documento}` : `/requerimientos/atencion#rq-${f.documento}`}
          className={enlace}
        >
          {para === 'compra' ? 'Comprarlo desde su RQ' : 'Ver el RQ en Atención'}
        </Link>
      </li>
    )
  }
  return (
    <li className="text-texto">
      {de}
      {documento} {para === 'compra' ? <>ya lo compra: faltan llegar {cuanto}.</> : <>todavía no termina de llegar: faltan {cuanto}.</>}{' '}
      <Link href={para === 'compra' ? `/compras/ordenes#oc-${f.documento}` : '/almacen/compras?vista=pendientes'} className={enlace}>
        {para === 'compra' ? 'Ver la OC' : 'Recibirla desde Compras'}
      </Link>
    </li>
  )
}
