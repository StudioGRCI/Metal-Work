'use client'

import { LayoutGrid } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { type ReactNode } from 'react'
import { useContextoMenu } from './contexto-menu'

import { AvisosEnElCelular } from '@/components/estructura/avisos-en-el-celular'
import { InstalarApp } from '@/components/estructura/instalar-app'
import { Ventana } from '@/components/ui/ventana'
import { NavegacionLista } from '@/components/estructura/navegacion-lista'
import { entradasConGlobo, menuDe, pendientesEnPalabras, pestanasDe, rutaActiva } from '@/lib/navegacion'
import { cn } from '@/lib/utils'

/**
 * La barra de pestañas de abajo, en el teléfono: lo que hace que el sistema se
 * sienta aplicación y no página. Cuatro pestañas —las de cada puesto, ver
 * `pestanasDe`— y «Más», que abre todas las secciones desde abajo.
 *
 * Reemplaza al menú de arriba a la izquierda. Antes hubo un botón redondo fijo
 * abajo y se quitó porque tapaba la última fila de cada lista; esta barra no
 * tapa nada porque ocupa todo el ancho y el contenido deja su alto de margen
 * abajo (`LayoutAplicacion`). El margen del borde inferior del iPhone lo pone
 * `safe-area-inset-bottom`.
 */
export function BarraInferior({
  permisos,
  esAdmin,
  rolCodigo,
  pendientes = {},
  sinComprobar = [],
  plegado,
  usuario,
  children,
}: {
  /** La cuenta de la sesión: los avisos del celular se activan para ella. */
  usuario: string
  permisos: string[]
  esAdmin: boolean
  rolCodigo: string
  /** Cuántos pendientes cuelgan de cada módulo, por su ruta: el globo sobre el icono. */
  pendientes?: Record<string, number>
  /** Rutas con un pendiente que no se pudo contar: el globo dice «!», nunca cero. */
  sinComprobar?: string[]
  /** La cookie de los grupos plegados, leída en el servidor. */
  plegado?: string
  children: ReactNode
}) {
  const ruta = usePathname()
  const busqueda = useSearchParams()
  const { abierto, abrir: setAbierto } = useContextoMenu()

  const visibles = menuDe(permisos, esAdmin, rolCodigo).flatMap((g) => g.items)
  const pestanas = pestanasDe(permisos, esAdmin, rolCodigo)

  const activa = rutaActiva(
    ruta,
    visibles.map((i) => i.ruta),
    busqueda,
  )
  const enMas = activa !== undefined && !pestanas.some((p) => p.ruta === activa)
  // Lo que espera en los módulos que no tienen pestaña: sin este globo, en el
  // teléfono nadie se enteraba de un servicio o una planilla por pagar hasta
  // abrir «Más». El Dashboard lo lista en «Te toca», pero de otra pantalla no se ve.
  const base = (r: string) => r.split('?')[0]
  // El globo de una ruta va en la primera entrada que la nombra (`entradasConGlobo`),
  // la pestaña antes que «Más».
  const conGlobo = entradasConGlobo([...pestanas, ...visibles])
  const pendienteDe = (r: string) => (conGlobo.has(r) ? (pendientes[base(r)] ?? 0) : 0)
  const fallaDe = (r: string) => conGlobo.has(r) && sinComprobar.includes(base(r))
  const otros = visibles.filter((i) => !pestanas.some((p) => p.ruta === i.ruta))
  const enOtros = otros.reduce((suma, i) => suma + pendienteDe(i.ruta), 0)
  const fallaEnOtros = otros.some((i) => fallaDe(i.ruta))

  const clasePestana = (activo: boolean) =>
    cn(
      // A 12 px como todo el sistema, y sin relleno a los lados: con `px-1`,
      // «Subcontratos» (72,9 px) se cortaba en «Subcontra…» a 390 px. Así entra
      // desde 365 px; a 360 se corta por 1 px, como ya pasaba a 11 px.
      'flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors',
      activo ? 'text-acento' : 'text-texto-suave hover:text-texto',
    )
  const claseIcono = (activo: boolean) =>
    cn('flex h-7 w-12 items-center justify-center rounded-full transition-colors', activo && 'bg-acento text-acento-texto')

  return (
    <>
      <nav
        aria-label="Secciones"
        // Lo busca `SeleccionBuscable` para que su lista no termine debajo.
        data-barra-inferior
        className="fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-superficie pb-[env(safe-area-inset-bottom)] select-none lg:hidden print:hidden"
      >
        <ul
          className="grid"
          style={{ gridTemplateColumns: `repeat(${pestanas.length + 1}, minmax(0, 1fr))` }}
        >
          {pestanas.map((p) => {
            const Icono = p.icono
            const activo = p.ruta === activa
            const n = pendienteDe(p.ruta)
            const falla = fallaDe(p.ruta)
            return (
              <li key={p.ruta}>
                <Link
                  href={p.ruta}
                  aria-current={activo ? 'page' : undefined}
                  aria-label={falla ? `${p.corto}, un pendiente no se pudo comprobar` : n > 0 ? `${p.corto}, ${pendientesEnPalabras(n)}` : undefined}
                  className={clasePestana(activo)}
                >
                  <span className={cn(claseIcono(activo), 'relative')}>
                    <Icono aria-hidden className="size-5" />
                    {/* El mismo globo de la campana: lo que le toca a este
                        puesto en ese módulo, sin tener que entrar a mirar. */}
                    {(falla || n > 0) && (
                      // eslint-disable-next-line no-restricted-syntax -- la burbuja del contador mide 16 px: uno o dos dígitos, no texto que se lee
                      <span className="absolute -top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-peligro px-1 text-[10px] leading-4 font-semibold text-peligro-texto">
                        {falla ? '!' : n > 9 ? '9+' : n}
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{p.corto}</span>
                </Link>
              </li>
            )
          })}
          <li>
            <button
              type="button"
              onClick={() => setAbierto(true)}
              aria-expanded={abierto}
              aria-haspopup="dialog"
              aria-label={fallaEnOtros ? 'Más, un pendiente no se pudo comprobar' : enOtros > 0 ? `Más, ${pendientesEnPalabras(enOtros)}` : undefined}
              className={clasePestana(enMas || abierto)}
            >
              <span className={cn(claseIcono(enMas || abierto), 'relative')}>
                <LayoutGrid aria-hidden className="size-5" />
                {(fallaEnOtros || enOtros > 0) && (
                  // eslint-disable-next-line no-restricted-syntax -- la burbuja del contador mide 16 px: uno o dos dígitos, no texto que se lee
                  <span className="absolute -top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-peligro px-1 text-[10px] leading-4 font-semibold text-peligro-texto">
                    {fallaEnOtros ? '!' : enOtros > 9 ? '9+' : enOtros}
                  </span>
                )}
              </span>
              Más
            </button>
          </li>
        </ul>
      </nav>

      <Ventana abierta={abierto} alCerrar={()=>setAbierto(false)} titulo="Tus secciones" ancho="sm" cerrarAlTocarFuera>
        <NavegacionLista permisos={permisos} esAdmin={esAdmin} rolCodigo={rolCodigo} pendientes={pendientes} sinComprobar={sinComprobar} plegado={plegado} alNavegar={()=>setAbierto(false)}/>
        {children}
        <div className="space-y-4 border-t border-borde px-3 py-4">
          <InstalarApp />
          <AvisosEnElCelular usuario={usuario} titulo />
        </div>
      </Ventana>
    </>
  )
}
