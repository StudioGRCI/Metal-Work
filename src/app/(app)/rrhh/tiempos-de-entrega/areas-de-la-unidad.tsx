'use client'

import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { AccionesDeFila } from '@/components/ui/tabla'
import { Ventana } from '@/components/ui/ventana'
import { loQueEsperaLaOt, type AreaDeLaUnidad } from '@/lib/dominio/tiempos-entrega'
import { useEnvio } from '@/lib/envio'
import { fecha, porcentajeCorto } from '@/lib/format'

import { marcarAreaQueNoLleva, quitarAreaQueNoLleva } from './acciones'
import { FormularioEtapaDelCodigo, useDecirLoQuePaso, type AreaParaEtapa } from './etapas-del-codigo'

/**
 * Las áreas que la unidad espera para terminar y todavía no tienen etapa. La OT
 * termina sola cuando Maestranza, Producción y Acabados cierran la suya
 * (decisión de DKS del 2026-12-23, migración 20270101100000): si a una le falta,
 * o Recursos Humanos se la da, o marca que esta unidad no la lleva. La que tiene
 * planos con porcentaje de la unidad no se marca, porque ese porcentaje no lo
 * completaría nadie: se dice en su fila. Gerencia lo lee. Con las tres
 * repartidas no hay nada que decir y no se pinta.
 */
export function AreasDeLaUnidad({
  codigo,
  areas,
  conSupervisor,
  espera,
  asigna,
}: {
  codigo: string
  areas: AreaDeLaUnidad[]
  /** Las áreas a las que hoy se les puede dar una etapa: las que tienen quien la reciba. */
  conSupervisor: AreaParaEtapa[]
  /** El código ya tiene etapas y sigue por entregar: la OT espera a las áreas que faltan. */
  espera: boolean
  asigna: boolean
}) {
  const faltan = espera ? areas.filter((a) => !a.con_etapa && !a.marca) : []
  const marcadas = areas.filter((a) => a.marca)
  if (faltan.length === 0 && marcadas.length === 0) return null
  return (
    <div className="space-y-3" data-areas-de-la-unidad={faltan.length}>
      {faltan.length > 0 && (
        <p
          className={`rounded-[var(--radius-base)] px-3 py-2 text-sm text-pretty ${asigna ? 'bg-aviso-suave text-aviso' : 'bg-superficie-2 text-texto-suave'}`}
          data-la-ot-espera
        >
          {loQueEsperaLaOt(faltan, asigna)}
        </p>
      )}
      <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
        {[...faltan, ...marcadas].map((a) => (
          <li key={a.area_id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between" data-area-de-la-unidad={a.area}>
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-texto">
                {a.area}
                {a.marca ? <Insignia tono="neutro">No la lleva</Insignia> : <Insignia tono={asigna ? 'aviso' : 'neutro'}>Sin etapa</Insignia>}
              </p>
              {a.marca && (
                <p className="text-xs text-pretty text-texto-suave">
                  {a.marca.motivo} · {a.marca.puesto ?? 'Recursos Humanos'}, <span className="tabular">{fecha(a.marca.en)}</span>
                </p>
              )}
              {asigna && !a.marca && !conSupervisor.some((s) => s.id === a.area_id) && (
                <p className="text-xs text-pretty text-texto-suave" data-sin-supervisor={a.area}>
                  Hoy no tiene un supervisor con cuenta que reciba su etapa: pídela al administrador del sistema.
                </p>
              )}
              {!a.marca && a.peso_de_sus_planos > 0 && (
                <p className="text-xs text-pretty text-texto-suave" data-planos-del-area={a.peso_de_sus_planos}>
                  Sus planos son el {porcentajeCorto(a.peso_de_sus_planos)} de la unidad: {asigna ? 'dale su etapa' : 'espera su etapa'}. Si la unidad no la
                  lleva, primero Diseño los anula o les quita el porcentaje.
                </p>
              )}
            </div>
            {asigna && (
              <AccionesDeFila>
                {a.marca ? (
                  <SiLaLleva marca={a.marca.id} area={a.area} />
                ) : (
                  <>
                    <DarleSuEtapa codigo={codigo} area={a} areas={conSupervisor} />
                    {a.peso_de_sus_planos === 0 && <NoLaLleva codigo={codigo} area={a} />}
                  </>
                )}
              </AccionesDeFila>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** «Darle su etapa»: lo que casi siempre falta, sin subir hasta el formulario de repartir. */
function DarleSuEtapa({ codigo, area, areas }: { codigo: string; area: Pick<AreaDeLaUnidad, 'area_id' | 'area'>; areas: AreaParaEtapa[] }) {
  const decir = useDecirLoQuePaso()
  const [abierta, setAbierta] = useState(false)
  // Sin supervisor que la reciba la base no la acepta: no se ofrece, y la fila lo dice.
  if (!areas.some((a) => a.id === area.area_id)) return null
  return (
    <>
      <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Darle su etapa a ${area.area}`} data-darle-su-etapa={area.area}>
        Darle su etapa
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`La etapa de ${area.area}`}
        descripcion={`${codigo}: la OT espera a que ${area.area} la cierre. Va al final de la lista, y al área le llega el aviso.`}
        ancho="lg"
      >
        <FormularioEtapaDelCodigo
          codigo={codigo}
          areas={areas}
          soloPara={{ id: area.area_id, nombre: area.area }}
          alCancelar={() => setAbierta(false)}
          alTerminar={(mensaje) => {
            setAbierta(false)
            // El botón se va con la fila: el cursor va a lo que dice que se agregó.
            decir(mensaje, true)
          }}
        />
      </Ventana>
    </>
  )
}

/** «Marcar que no la lleva»: la unidad termina sin esperar a esa área. */
function NoLaLleva({ codigo, area }: { codigo: string; area: Pick<AreaDeLaUnidad, 'area_id' | 'area'> }) {
  const decir = useDecirLoQuePaso()
  const [abierta, setAbierta] = useState(false)
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    marcarAreaQueNoLleva,
    () => {
      decir(`Marcada: la OT ya no espera a ${area.area} para terminar.`, true)
      setAbierta(false)
    },
    { corrige: true, documento: `${codigo}/${area.area_id}/no-lleva` },
  )
  const campo = `no-lleva-${area.area_id}`
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Marcar que no la lleva: ${area.area}`} data-no-la-lleva={area.area}>
        Marcar que no la lleva
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`La unidad no lleva ${area.area}`}
        descripcion={`${codigo}: la OT terminará sin esperar a ${area.area}. Si después le das una etapa, la marca se quita sola.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="codigo" value={codigo} />
          <input type="hidden" name="area" value={area.area_id} />
          <fieldset disabled={enviando} className="min-w-0">
            <Campo etiqueta="Motivo" htmlFor={campo} requerido ayuda="Queda a la vista junto a las etapas de la unidad.">
              <AreaTexto id={campo} name="motivo" rows={2} required minLength={5} maxLength={300} placeholder="Ej.: el cliente la pinta por su cuenta" />
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={cerrar} texto="Marcar que no la lleva" />
        </form>
      </Ventana>
    </>
  )
}

/** «Quitar la marca»: la unidad sí la lleva, y vuelve a esperar la etapa de esa área. */
function SiLaLleva({ marca, area }: { marca: string; area: string }) {
  const decir = useDecirLoQuePaso()
  const [abierta, setAbierta] = useState(false)
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    quitarAreaQueNoLleva,
    () => {
      decir(`Marca quitada: la OT vuelve a esperar la etapa de ${area}.`, true)
      setAbierta(false)
    },
    { corrige: true, documento: `${marca}/si-lleva` },
  )
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Quitar la marca: ${area}`} data-si-la-lleva={area}>
        Quitar la marca
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`La unidad sí lleva ${area}`}
        descripcion={`La OT vuelve a esperar a ${area}, y si ya estaba terminada por eso, deja de estarlo. Después dale su etapa.`}
        ancho="sm"
      >
        <form onSubmit={alEnviar}>
          <input type="hidden" name="id" value={marca} />
          <input type="hidden" name="area" value={area} />
          <PieDeVentana error={error} enviando={enviando} alCancelar={cerrar} texto="Quitar la marca" />
        </form>
      </Ventana>
    </>
  )
}
