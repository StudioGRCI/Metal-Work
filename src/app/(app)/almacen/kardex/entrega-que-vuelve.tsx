'use client'

import { useEffect, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo } from '@/components/ui/campos'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { motivoDelFallo } from '@/lib/envio'
import { cantidad, fechaHora } from '@/lib/format'

import { entregasDelMaterial, type EntregaQueVuelve } from './acciones'

type Leido = { clave: string; filas: EntregaQueVuelve[]; error: string | null }

const NO_SE_LEYO = 'No se pudieron leer las entregas de este material.'

/**
 * De qué entrega vuelve lo que devuelve el taller. Se pregunta a la base por las
 * del material elegido, las que no volvieron enteras: también las que salieron
 * con un código que después se unió a este. Si no se pueden leer, lo dice y deja
 * volver a intentar: una lista vacía diría que no salió nada.
 */
export function EntregaDeLaDevolucion({ material, alLeer }: {
  material: { id: string; codigo: string; unidad: string | null }
  /** Cuántas entregas de ese material pueden volver: sin ninguna, el ingreso no se confirma. */
  alLeer: (leido: { material: string; cuantas: number } | null) => void
}) {
  const [intento, setIntento] = useState(0)
  const [elegida, setElegida] = useState('')
  const clave = `${material.id}|${intento}`
  const [leido, setLeido] = useState<Leido>({ clave: '', filas: [], error: null })
  useEffect(() => {
    let vigente = true
    entregasDelMaterial(material.id).then(
      (r) => {
        if (!vigente) return
        setLeido({ clave, filas: r.ok ? (r.datos ?? []) : [], error: r.ok ? null : r.error })
        alLeer(r.ok ? { material: material.id, cuantas: r.datos?.length ?? 0 } : null)
      },
      (e: unknown) => {
        if (vigente) setLeido({ clave, filas: [], error: motivoDelFallo(e, NO_SE_LEYO) })
      },
    )
    return () => {
      vigente = false
    }
  }, [material.id, clave, alLeer])

  const listo = leido.clave === clave
  const filas = listo ? leido.filas : []
  const unidad = material.unidad ?? ''
  const de = filas.find((f) => f.id === elegida)
  return (
    <div data-entregas-para-devolver={listo && !leido.error ? filas.length : undefined}>
      {/* Siempre montada: la que nace con su texto no se anuncia. */}
      <div role="status" className="text-sm">
        {!listo && <p className="text-texto-suave">Buscando las entregas de este material…</p>}
        {listo && leido.error && (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-texto">
            <p className="min-w-0 flex-1">{leido.error}</p>
            <Boton type="button" variante="contorno" tamano="sm" onClick={() => setIntento((n) => n + 1)}>Volver a intentar</Boton>
          </div>
        )}
        {listo && !leido.error && filas.length === 0 && (
          <p className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-texto">
            No hay ninguna entrega de este material que pueda volver: o no salió nada, o ya volvió todo. Si entra por otra razón, regístralo como ingreso general.
          </p>
        )}
      </div>
      {filas.length > 0 && (
        <Campo etiqueta="Entrega o salida que se devuelve" htmlFor="ing-devolucion" requerido
          ayuda={de ? `Falta volver ${cantidad(de.entregado - de.devuelto)} ${unidad} de esa entrega. Entra con el precio con que salió.` : undefined} ayudaEnIcono={false}>
          <SeleccionBuscable
            id="ing-devolucion"
            name="devolucion"
            requerido
            permiteVaciar={false}
            valor={elegida}
            onChange={setElegida}
            marcador="Elige la entrega original"
            marcadorBusqueda="Unidad, quién recibió o fecha"
            opciones={filas.map((f) => ({
              valor: f.id,
              etiqueta: `${fechaHora(f.fecha)} · ${f.destino ?? 'sin unidad'}`,
              detalle: [
                `Salieron ${cantidad(f.entregado)} ${unidad}`.trim(),
                f.devuelto > 0 ? `ya volvieron ${cantidad(f.devuelto)}` : null,
                f.recibio ? `recibió ${f.recibio}` : null,
                f.codigo && f.codigo !== material.codigo ? `con el código ${f.codigo}` : null,
              ].filter(Boolean).join(' · '),
            }))}
          />
        </Campo>
      )}
    </div>
  )
}
