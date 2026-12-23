'use client'

import Link from 'next/link'
import { Fragment, useState, type ReactNode } from 'react'

import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import type { ImagenDeCodigo } from '@/lib/dominio/imagen-de-codigo'

/** Un código en la galería, con sus textos ya armados en el servidor. */
export type TarjetaDeCodigo = {
  codigo: string
  /** La placa y el vehículo. */
  unidad: string | null
  carroceria: string | null
  cliente: string | null
  registrada: boolean
  imagen: ImagenDeCodigo | null
  /** «Plano en PDF, puesto el 23/12/2026 por …». */
  puesto: string | null
}

/** Si el código no entra en un renglón, se parte después de «_» o «/», no en medio de un número. */
function CodigoPartible({ codigo }: { codigo: string }) {
  return (
    <span className="font-mono">
      {codigo.split(/(?<=[_/])/).map((parte, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {parte}
        </Fragment>
      ))}
    </span>
  )
}

/**
 * Las tarjetas de «Diseños por código»: el diseño arriba, que se toca para
 * ponerlo o verlo, y debajo cómo reconocer la unidad.
 */
export function Galeria({
  codigos,
  cuentaId,
  ruta,
  vacia,
}: {
  codigos: TarjetaDeCodigo[]
  cuentaId: string
  ruta: string
  /** Lo que va en lugar de las tarjetas si no hay ninguna: aquí dentro, o la última que sale del filtro se lleva lo dicho. */
  vacia: ReactNode
}) {
  // Lo de la lista y no de cada tarjeta: con «Sin diseño», la que recibe el suyo
  // sale del filtro y se llevaría lo dicho.
  const [dicho, setDicho] = useState('')
  // No llegó la respuesta. Mientras la tarjeta siga, lo dice su ventana; si salió
  // del filtro, parecía guardado: se dice aquí, a la vista y con el cursor.
  const [enDuda, setEnDuda] = useState<{ codigo: string; texto: string } | null>(null)
  return (
    <>
      <p role="status" className="sr-only" data-dicho-de-imagen="">
        {dicho}
      </p>
      {enDuda && !codigos.some((c) => c.codigo === enDuda.codigo) && (
        <div className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2" data-diseno-en-duda="">
          <AvisoEnfocado aviso className="text-texto">
            {enDuda.texto}{' '}
            <Link href={`${ruta}?q=${encodeURIComponent(enDuda.codigo)}`} className="font-medium text-acento underline">
              Ver cómo quedó
            </Link>
          </AvisoEnfocado>
        </div>
      )}
      {codigos.length === 0 ? (
        vacia
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 min-[1700px]:grid-cols-5" aria-label="Códigos internos">
          {codigos.map((c) => (
            <li key={c.codigo} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-base)] border border-borde bg-superficie p-2 sm:p-3" data-codigo={c.codigo}>
              <ImagenDelCodigo
                codigo={c.codigo}
                unidad={[c.unidad, c.cliente].filter(Boolean).join(' · ') || null}
                imagen={c.imagen}
                pone
                cuentaId={cuentaId}
                forma="tarjeta"
                alDecir={(texto, enDuda = false) => {
                  setDicho(enDuda ? '' : texto)
                  setEnDuda(enDuda ? { codigo: c.codigo, texto } : null)
                }}
              />
              <div className="min-w-0 space-y-1 pb-1 sm:px-1">
                <h2 className="text-sm font-semibold break-words text-texto">
                  <CodigoPartible codigo={c.codigo} />
                </h2>
                {c.registrada ? (
                  <>
                    {c.unidad && <p className="text-xs break-words text-texto">{c.unidad}</p>}
                    {c.carroceria && <p className="text-xs break-words text-texto-suave">{c.carroceria}</p>}
                    {c.cliente && <p className="line-clamp-2 text-xs break-words text-texto-suave">{c.cliente}</p>}
                  </>
                ) : (
                  <p className="text-xs text-texto-suave">Ninguna unidad activa lleva este código.</p>
                )}
                {c.puesto && <p className="text-xs break-words text-texto-tenue">{c.puesto}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
