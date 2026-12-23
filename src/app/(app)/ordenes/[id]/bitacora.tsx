'use client'

import { useRef } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { useEnvio } from '@/lib/envio'
import { fechaHora, tiempoRelativo } from '@/lib/format'
import type { EventoTimeline } from '@/lib/datos/ordenes'
import type { Tono } from '@/components/ui/etiqueta-estado'
import { SinDatos } from '@/components/ui/tabla'

import { comentarOrden } from '../acciones'

/** Color de cada categoría de la línea de tiempo. */
const CATEGORIAS: Record<string, { etiqueta: string; tono: Tono }> = {
  BITACORA: { etiqueta: 'Bitácora', tono: 'acento' },
  AUDITORIA: { etiqueta: 'Cambio', tono: 'neutro' },
  ENTREGA: { etiqueta: 'Entrega', tono: 'exito' },
}

function definirCategoria(valor: string) {
  return (
    CATEGORIAS[valor] ?? {
      etiqueta: valor.replaceAll('_', ' ').toLowerCase(),
      tono: 'neutro' as Tono,
    }
  )
}

export function Bitacora({
  ordenId,
  eventos,
  puedeComentar,
}: {
  ordenId: string
  eventos: EventoTimeline[]
  puedeComentar: boolean
}) {
  const formulario = useRef<HTMLFormElement>(null)
  // El cuadro se vacía cuando el comentario entró —en el evento, no en un
  // efecto— y si la base lo rechaza, lo escrito se queda para corregirlo.
  const { alEnviar, enviando, error } = useEnvio(comentarOrden, () => formulario.current?.reset())

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Historial de la OT"
        ayuda="Cambios de la OT, etapas, planos, materiales, solicitudes y reportes, con fecha y persona que actuó. Un cambio de estado «por lo registrado» lo dio el sistema con lo que alguien registró: el primer registro del taller, las etapas que cerraron sus áreas, el término que dio Administración o la salida del vehículo."
      />

      {puedeComentar && (
        <div className="border-b border-borde p-4">
          <form ref={formulario} onSubmit={alEnviar} className="space-y-2">
            <input type="hidden" name="orden_id" value={ordenId} />
            <AreaTexto
              name="descripcion"
              rows={2}
              required
              minLength={3}
              placeholder="Anota una novedad, acuerdo con el cliente o incidencia del taller"
              aria-label="Nuevo comentario"
            />
            {error && (
              <p role="alert" className="text-xs text-peligro">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <Boton type="submit" tamano="sm" cargando={enviando}>
                Registrar comentario
              </Boton>
            </div>
          </form>
        </div>
      )}

      <TarjetaCuerpo>
        {eventos.length === 0 ? (
          <SinDatos
            enTabla={false}
            titulo="Todavía no ha pasado nada con esta orden"
            descripcion={
              puedeComentar
                ? 'Se irá llenando sola con cada cambio de estado, documento y salida de material. Si hay algo que contar antes, anótalo arriba.'
                : 'Se irá llenando sola con cada cambio de estado, documento y salida de material.'
            }
          />
        ) : (
          <ol className="space-y-0">
            {eventos.map((evento, i) => {
              const tipo = definirCategoria(evento.categoria)
              const ultimo = i === eventos.length - 1

              return (
                <li key={evento.clave} className="relative flex gap-3 pb-4 last:pb-0">
                  {!ultimo && (
                    <span aria-hidden className="absolute top-5 bottom-0 left-[5px] w-px bg-borde" />
                  )}
                  <span
                    aria-hidden
                    className="mt-1.5 size-2.5 shrink-0 rounded-full bg-acento ring-4 ring-[var(--superficie)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Insignia tono={tipo.tono}>{tipo.etiqueta}</Insignia>
                      {/* «hace 3 segundos» se cuenta contra el reloj: el servidor y
                          el navegador lo calculan con un instante de diferencia
                          y, recién registrado, no dicen lo mismo. Sin esto React
                          lo daba por error de hidratación y volvía a pintar el
                          historial entero (se vio al abrirlo apenas el sistema
                          movió el estado). La hora exacta va en `title`. */}
                      <time
                        dateTime={evento.ocurrido_en}
                        title={fechaHora(evento.ocurrido_en)}
                        className="text-xs text-texto-tenue"
                        suppressHydrationWarning
                      >
                        {tiempoRelativo(evento.ocurrido_en)}
                      </time>
                      {evento.usuario && (
                        <span className="text-xs text-texto-tenue">· {evento.usuario}</span>
                      )}
                      {/* El estado que movió el sistema no lleva persona: en su
                          lugar se dice de dónde salió. Quién registró lo que lo
                          movió está en la fila de ese registro. */}
                      {evento.porLoRegistrado && (
                        <span className="text-xs text-texto-tenue" data-por-lo-registrado>· por lo registrado</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-texto">{evento.titulo}</p>
                    {evento.detalle && evento.detalle !== evento.titulo && (
                      <p className="mt-0.5 whitespace-pre-wrap text-xs text-texto-suave">{evento.detalle}</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
