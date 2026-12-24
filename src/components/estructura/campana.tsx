'use client'

import { Bell, Check, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'
import { SinDatos } from '@/components/ui/tabla'

import { useAvisos } from './use-avisos'
import { GloboSobreElIcono } from '@/components/estructura/globo'
import { useLoQueLlega } from '@/components/estructura/lo-que-llega'
import type { AvisosDeLaCampana } from '@/lib/datos/notificaciones'
import { fechaHora } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Los avisos del circuito, en la barra de arriba.
 *
 * La cotización pasa por tres manos y hasta ahora ninguna se enteraba de que le
 * había llegado: había que acordarse de entrar a mirar la bandeja. Los avisos
 * los deja la base en cada cambio de estado; acá solo se muestran.
 *
 * No se abre solo ni suena: es una lista que está cuando se la busca. Un aviso
 * que interrumpe se aprende a cerrar sin leer.
 *
 * Llegan después que la pantalla (`useLoQueLlega`): hasta entonces dice que los
 * está contando, y si no se pudieron leer lo dice aquí. Antes esa falla se
 * llevaba la pantalla entera.
 */
export function Campana({ avisos }: { avisos: Promise<AvisosDeLaCampana | null> }) {
  const { valor, primeraVez, fallo } = useLoQueLlega(avisos)
  const lista = valor?.lista ?? []
  const [abierta, setAbierta] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const cerrar = () => { setAbierta(false); boton.current?.focus() }
  const { abrir, marcarTodos, marcando, error, leido, sinLeer: sinLeerAhora } = useAvisos(valor?.sinLeer ?? 0, cerrar)

  // El número sobre el ícono de la aplicación instalada, el mismo de la campana:
  // el aviso que llega al celular lo sube (`sw.js`), y al leer aquí baja. Sin
  // saber cuántos son no se toca: borraba el que ya tenía.
  const seSabe = valor !== null
  useEffect(() => {
    if (!seSabe) return
    const aparato = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    const cambio = sinLeerAhora > 0 ? aparato.setAppBadge?.(sinLeerAhora) : aparato.clearAppBadge?.()
    cambio?.catch(() => {})
  }, [sinLeerAhora, seSabe])

  return (
    <div className="relative" onKeyDown={e => { if (e.key === 'Escape') cerrar() }}>
      <button
        type="button"
        ref={boton}
        onClick={() => setAbierta((v) => !v)}
        aria-label={primeraVez ? 'Avisos, contando los que no has leído' : fallo ? 'Avisos, no se pudieron leer' : sinLeerAhora > 0 ? `Avisos, ${sinLeerAhora} sin leer` : 'Avisos'}
        data-cuentas={primeraVez ? 'contando' : 'contado'}
        aria-expanded={abierta}
        aria-controls={abierta ? 'panel-avisos' : undefined}
        className={cn('relative flex size-11 items-center justify-center rounded-full border border-borde transition-colors focus-visible:outline-2 focus-visible:outline-acento', abierta ? 'bg-acento text-acento-texto' : 'bg-superficie text-texto-suave hover:bg-superficie-2')}
      >
        <Bell aria-hidden className="size-5" />
        <GloboSobreElIcono cuenta={{ n: sinLeerAhora, falla: fallo, contando: primeraVez }} className="top-1 right-1" />
      </button>

      {abierta && (
        <>
          {/* Se cierra al tocar fuera. Acá sí —a diferencia de las ventanas de
              formulario— porque no hay nada escrito que perder. */}
          <button
            type="button"
            aria-label="Cerrar los avisos"
            onClick={() => setAbierta(false)}
            className="fixed inset-0 z-40 cursor-default"
          />

          <section id="panel-avisos" aria-label="Notificaciones" aria-busy={marcando || primeraVez} className="fixed inset-x-3 z-50 mt-2 max-h-[70dvh] overflow-y-auto rounded-2xl border border-borde bg-superficie shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:w-96">
            <div className="flex items-center justify-between border-b border-borde px-3 py-2">
              <span className="text-sm font-semibold text-texto">Notificaciones</span>
              {sinLeerAhora > 0 && (
                <button
                  type="button"
                  disabled={marcando}
                  onClick={marcarTodos}
                  className="inline-flex min-h-11 items-center gap-1 px-2 text-xs text-acento hover:underline disabled:opacity-60 sm:min-h-0"
                >
                  <Check aria-hidden className="size-3.5" />
                  {marcando ? 'Marcando…' : 'Marcar todos leídos'}
                </button>
              )}
              <button type="button" onClick={cerrar} aria-label="Cerrar notificaciones" className="flex size-11 shrink-0 items-center justify-center rounded-full text-texto-suave hover:bg-superficie-2"><X aria-hidden className="size-4" /></button>
            </div>
            {error && <p role="alert" className="m-3 rounded-xl bg-peligro-suave p-3 text-sm text-peligro">{error}</p>}

            {/* Siempre puesta: con la lista abierta mientras se lee, el lector oye en qué quedó, también si llegan avisos. */}
            <div role="status" className={lista.length === 0 ? 'px-3 py-6' : 'sr-only'}>
              {lista.length > 0 ? (
                `${lista.length} ${lista.length === 1 ? 'aviso' : 'avisos'} en la lista`
              ) : primeraVez ? (
                <SinDatos compacto titulo="Leyendo tus avisos…" />
              ) : fallo ? (
                <SinDatos compacto titulo="No se pudieron leer tus avisos" descripcion="Vuelve a cargar la pantalla para verlos." />
              ) : (
                <SinDatos compacto titulo="No hay avisos" descripcion="Acá llega lo que pasa en tu área." />
              )}
            </div>
            {lista.length > 0 && (
              <ul>
                {lista.map((a) => {
                  const contenido = (
                    <>
                      <p className={cn('text-xs', leido(a) ? 'text-texto-suave' : 'font-semibold text-texto')}>
                        {a.titulo}
                      </p>
                      {a.cuerpo && (
                        <p className="mt-0.5 text-xs leading-snug text-texto-suave">{a.cuerpo}</p>
                      )}
                      <p className="mt-0.5 text-xs text-texto-tenue">{fechaHora(a.creado_en)}</p>
                    </>
                  )

                  return (
                    <li key={a.id} className="border-b border-borde last:border-0">
                        <button
                          type="button"
                          disabled={marcando}
                          onClick={() => abrir(a)}
                          className={cn(
                            'block w-full px-4 py-3 text-left hover:bg-superficie-2 disabled:opacity-60',
                            !leido(a) && 'bg-acento-suave/40',
                          )}
                        >
                          {contenido}
                        </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Los veinte últimos se caen de acá; en /avisos están todos. */}
            <Link
              href="/avisos"
              onClick={() => setAbierta(false)}
              className="flex min-h-11 items-center justify-center border-t border-borde text-xs text-acento hover:bg-superficie-2 sm:min-h-9"
            >
              Ver todos los avisos
            </Link>
          </section>
        </>
      )}
    </div>
  )
}
