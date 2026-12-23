'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'

import type { CuentaDelGlobo } from '@/components/estructura/globo'
import { useLoQueLlega } from '@/components/estructura/lo-que-llega'
import type { PendientesGlobales } from '@/lib/datos/pendientes-globales'
import { entradasConGlobo } from '@/lib/navegacion'

export type CuentasDelMenu = Pick<PendientesGlobales, 'porRuta' | 'sinComprobar'>

type Pendientes = CuentasDelMenu & {
  /** Las rutas que llevan globo, se hayan contado o no. */
  rutas: string[]
  /** Las rutas que llevan globo y todavía no se contaron ninguna vez. */
  contando: string[]
  /** `contando` hasta que llega lo último que se pidió: lo leen las pruebas del banco. */
  estado: 'contando' | 'contado'
}

const Contexto = createContext<Pendientes | null>(null)

/**
 * Lo que espera en cada pantalla, para el menú del monitor, el cajón «Más» y la
 * barra del teléfono. Llega después que la pantalla: mientras tanto cada
 * entrada que lleva cuenta dice «contando», nunca nada, porque un globo vacío
 * se lee como «nada pendiente».
 */
export function PendientesDelMenu({
  cuentas,
  rutas,
  children,
}: {
  /** Se empezó a contar en el servidor y no se esperó; `null` si no se pudo contar nada. */
  cuentas: Promise<CuentasDelMenu | null>
  /** Las rutas que llevan globo en este puesto (`rutasConCuenta`). */
  rutas: string[]
  children: ReactNode
}) {
  const { valor, primeraVez, llegando, fallo } = useLoQueLlega(cuentas)
  const pendientes = useMemo<Pendientes>(
    () => ({
      rutas,
      porRuta: valor?.porRuta ?? {},
      sinComprobar: fallo ? rutas : (valor?.sinComprobar ?? []),
      contando: primeraVez ? rutas : [],
      estado: llegando ? 'contando' : 'contado',
    }),
    [valor, primeraVez, llegando, fallo, rutas],
  )
  return <Contexto.Provider value={pendientes}>{children}</Contexto.Provider>
}

/**
 * Lo que espera en cada entrada de una lista del menú. El globo de una ruta va
 * en la primera entrada que la nombra (`entradasConGlobo`), y los pendientes se
 * cuentan por la ruta base, sin `?…`.
 */
export function usePendientesDelMenu(items: readonly { ruta: string }[]) {
  const pendientes = useContext(Contexto)
  if (!pendientes) throw new Error('Los globos del menú necesitan las cuentas de la aplicación.')
  const conGlobo = entradasConGlobo(items)
  const de = (ruta: string): CuentaDelGlobo => {
    if (!conGlobo.has(ruta)) return { n: 0 }
    const base = ruta.split('?')[0]
    return {
      lleva: pendientes.rutas.includes(base),
      n: pendientes.porRuta[base] ?? 0,
      falla: pendientes.sinComprobar.includes(base),
      contando: pendientes.contando.includes(base),
    }
  }
  /** Lo de varias entradas juntas: el grupo plegado, o lo que queda detrás de «Más». */
  const deVarias = (rutas: readonly string[]): CuentaDelGlobo =>
    rutas.map(de).reduce((suma, c) => ({ n: suma.n + c.n, falla: suma.falla || c.falla, contando: suma.contando || c.contando }), { n: 0 })
  return { de, deVarias, primeraVez: pendientes.contando.length > 0, falla: deVarias(items.map((i) => i.ruta)).falla, estado: pendientes.estado }
}
