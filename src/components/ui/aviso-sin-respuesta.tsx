'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'

type EnDuda = { id: string; texto: string; href: string }

/**
 * Lo que quedó sin respuesta en las ventanas de una lista (`VentanaDeFoto`,
 * `alDecir` con `enDuda`). Cada fila anota lo suyo y borra solo lo suyo: con mala
 * señal quedan varias, y abrir la ventana de otra se llevaba el aviso de la
 * primera. Vale para el filtro en que pasó; con otro ya se está mirando.
 */
export function useEnDuda() {
  const filtro = useSearchParams().toString()
  const [anotado, setAnotado] = useState<{ filtro: string; lista: EnDuda[] }>({ filtro, lista: [] })
  const lista = anotado.filtro === filtro ? anotado.lista : []
  function anotar(id: string, duda: Omit<EnDuda, 'id'> | null) {
    setAnotado((antes) => ({
      filtro,
      lista: [...(antes.filtro === filtro ? antes.lista : []).filter((d) => d.id !== id), ...(duda ? [{ id, ...duda }] : [])],
    }))
  }
  return { enDuda: lista, anotar }
}

/**
 * Lo dice la ventana mientras su fila siga a la vista. Con el filtro («Falta la
 * foto», «Sin diseño») la fila puede salir de la lista con su ventana, y parecía
 * guardado: se dice arriba de la lista, con el cursor y con el enlace para mirarlo.
 */
export function AvisosSinRespuesta({ enDuda, enLaLista }: { enDuda: EnDuda[]; enLaLista: (id: string) => boolean }) {
  return enDuda
    .filter((d) => !enLaLista(d.id))
    .map((d) => (
      <div key={d.id} className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2" data-sin-respuesta={d.id}>
        <AvisoEnfocado aviso className="text-texto">
          {d.texto}{' '}
          <Link href={d.href} className="flex min-h-11 w-fit items-center font-medium text-acento underline sm:inline sm:min-h-0">
            Ver cómo quedó
          </Link>
        </AvisoEnfocado>
      </div>
    ))
}
