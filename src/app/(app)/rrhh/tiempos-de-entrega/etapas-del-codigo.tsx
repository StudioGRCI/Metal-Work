'use client'

import { ArrowDown, ArrowUp, ListPlus, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ConfirmarAccion, Ventana } from '@/components/ui/ventana'
import { yaEntroLaPrimeraVez, yaEntroSinVentana } from '@/lib/acciones'
import { useAccion, useEnvio } from '@/lib/envio'

import { guardarEtapa, moverEtapa, quitarEtapa } from './acciones'

/**
 * Recursos Humanos arma las etapas por área de cada código interno (migración
 * 20261201300000): le da a cada área su etapa con su inicio y su fecha
 * comprometida, la corrige, la ordena y la quita. Mover la fecha avisa al área
 * y la pantalla dice de cuál a cuál se movió.
 */

export type AreaParaEtapa = { id: string; nombre: string }
export type EtapaQueSeCorrige = { id: string; nombre: string; area_id: string | null; inicio_plan: string | null; fin_plan: string | null }

function Aviso({ error }: { error: string | null }) {
  if (error) {
    const yaEntro = yaEntroLaPrimeraVez(error)
    return (
      <p
        role="alert"
        tabIndex={-1}
        data-ya-entro={yaEntro || undefined}
        className={yaEntro ? 'rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto' : 'text-sm text-peligro'}
      >
        {yaEntro ? yaEntroSinVentana(error) : error}
      </p>
    )
  }
  return null
}

/** Agregar una etapa al final (con `codigo`) o corregir una (con `etapa`). */
export function FormularioEtapaDelCodigo({
  codigo,
  areas,
  etapa,
  alTerminar,
}: {
  codigo: string
  areas: AreaParaEtapa[]
  etapa?: EtapaQueSeCorrige
  alTerminar?: () => void
}) {
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const { alEnviar, enviando, error } = useEnvio(
    guardarEtapa,
    (r) => {
      if (alTerminar) return alTerminar()
      setMensaje(r.mensaje ?? null)
      setVuelta((v) => v + 1)
    },
    { corrige: Boolean(etapa), documento: etapa?.id ?? codigo },
  )
  const id = etapa?.id ?? 'nueva'
  return (
    <>
      <form
        key={vuelta}
        onSubmit={(e) => {
          setMensaje(null)
          alEnviar(e)
        }}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_10rem_10rem_auto] lg:items-end"
        data-formulario-etapa={etapa ? 'corregir' : 'agregar'}
      >
        {etapa ? <input type="hidden" name="id" value={etapa.id} /> : <input type="hidden" name="codigo" value={codigo} />}
        <Campo etiqueta="Etapa" htmlFor={`rrhh-etapa-nombre-${id}`} requerido>
          <Entrada
            id={`rrhh-etapa-nombre-${id}`}
            name="nombre"
            maxLength={120}
            autoComplete="off"
            placeholder="Habilitado"
            defaultValue={etapa?.nombre ?? ''}
            required
            disabled={enviando}
          />
        </Campo>
        <Campo etiqueta="Área que la hace" htmlFor={`rrhh-etapa-area-${id}`} requerido>
          <Seleccion id={`rrhh-etapa-area-${id}`} name="area" defaultValue={etapa?.area_id ?? ''} required disabled={enviando}>
            <option value="" disabled>
              Elige el área
            </option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
        <Campo etiqueta="Empieza" htmlFor={`rrhh-etapa-inicio-${id}`}>
          <Entrada id={`rrhh-etapa-inicio-${id}`} name="inicio_plan" type="date" defaultValue={etapa?.inicio_plan ?? ''} disabled={enviando} />
        </Campo>
        <Campo etiqueta="Comprometida" htmlFor={`rrhh-etapa-fin-${id}`}>
          <Entrada id={`rrhh-etapa-fin-${id}`} name="fin_plan" type="date" defaultValue={etapa?.fin_plan ?? ''} disabled={enviando} />
        </Campo>
        <Boton type="submit" cargando={enviando}>
          {etapa ? <Pencil aria-hidden className="size-4" /> : <ListPlus aria-hidden className="size-4" />}
          {etapa ? 'Guardar' : 'Agregar etapa'}
        </Boton>
        <div className="sm:col-span-2 lg:col-span-5">
          <Aviso error={error} />
        </div>
      </form>
      {/* Siempre montado y fuera del formulario que se rehace: el que nace con su texto no se anuncia. */}
      {!etapa && (
        <p role="status" className="text-sm text-exito empty:hidden">
          {mensaje}
        </p>
      )}
    </>
  )
}

/** El lápiz de la etapa: nombre, área, inicio y fecha comprometida en una ventana. */
export function CorregirEtapaDelCodigo({ codigo, areas, etapa }: { codigo: string; areas: AreaParaEtapa[]; etapa: EtapaQueSeCorrige }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Corregir o mover la fecha de «${etapa.nombre}»`}>
        <Pencil aria-hidden className="size-4" />
        Cambiar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Cambiar «${etapa.nombre}»`}
        descripcion="Si mueves la fecha comprometida, al área le llega el aviso y la etapa guarda la primera fecha."
        ancho="xl"
      >
        <FormularioEtapaDelCodigo codigo={codigo} areas={areas} etapa={etapa} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

export function MoverEtapaDelCodigo({ id, nombre, primera, ultima }: { id: string; nombre: string; primera: boolean; ultima: boolean }) {
  const { ejecutar, enviando, error } = useAccion(moverEtapa, undefined, { documento: id })
  const mover = (arriba: boolean) => {
    const datos = new FormData()
    datos.set('id', id)
    datos.set('arriba', arriba ? '1' : '0')
    ejecutar(datos)
  }
  return (
    <span className="inline-flex items-center" title={error ?? undefined}>
      <Boton type="button" variante="fantasma" tamano="icono" disabled={primera || enviando} onClick={() => mover(true)} aria-label={`Subir ${nombre}`}>
        <ArrowUp aria-hidden className="size-4" />
      </Boton>
      <Boton type="button" variante="fantasma" tamano="icono" disabled={ultima || enviando} onClick={() => mover(false)} aria-label={`Bajar ${nombre}`}>
        <ArrowDown aria-hidden className="size-4" />
      </Boton>
    </span>
  )
}

export function QuitarEtapaDelCodigo({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarEtapa, () => setAbierta(false))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar la etapa ${nombre}`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar la etapa"
        detalle={`«${nombre}» sale de las etapas del código, con sus fechas y la persona que la lleva. Queda en el historial.`}
        trabajando={enviando}
        error={error}
        alConfirmar={() => {
          const datos = new FormData()
          datos.set('id', id)
          ejecutar(datos)
        }}
      />
    </>
  )
}
