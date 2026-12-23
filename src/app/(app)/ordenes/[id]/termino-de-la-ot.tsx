'use client'

import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ComoTerminaLaOt } from '@/lib/dominio/estado-de-la-ot'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { darPorTerminadaLaOt, deshacerElTerminoDeLaOt } from '../acciones'

/**
 * La OT cuyo código no tiene etapas no la cierra ninguna área: la da por
 * terminada Administración (decisión de DKS del 2026-12-23, migración
 * 20270101100000). Los dos botones van con los del estado, en la cabecera de la
 * OT, y quién los ve lo deciden `seDaPorTerminadaAMano` y `seDeshaceSuTermino`,
 * que miran lo mismo que la base.
 */

/** Dice cómo quedó la OT, junto a los botones, con el estado en que la dejó la base (`null` si no se leyó). */
type AlQuedar = (texto: string, estado: string | null) => void

/** «Dar por terminada»: con menos del 100 % reportado, la base pide decir por qué. */
export function DarPorTerminada({ ordenId, termino, loDelEstado, conTramites, alQuedar }: {
  ordenId: string
  termino: Pick<ComoTerminaLaOt, 'codigo' | 'avance'>
  /** Qué le pasa al estado al confirmar (`loQueHaceTerminarElTrabajo`); `null` si no se sabe. */
  loDelEstado: string | null
  /** La OT de fabricación abre los trámites de su unidad al terminar (`ot_abrir_sus_tramites`). */
  conTramites: boolean
  alQuedar: AlQuedar
}) {
  const [abierta, setAbierta] = useState(false)
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    darPorTerminadaLaOt,
    (r) => {
      setAbierta(false)
      alQuedar(r.mensaje ?? 'La diste por terminada.', r.datos?.estado ?? null)
    },
    { corrige: true, documento: `${ordenId}/terminar` },
  )
  const completa = termino.avance >= 100
  // Una nota de espacios pasa el `required` del navegador y la rechaza la base: el porqué va en su campo.
  const errorDeNota = error && /escribe en la nota/i.test(error) ? error : null
  useCursorAlRechazo(enviando, errorDeNota, () => document.getElementById('nota-del-termino'))

  return (
    <>
      <Boton
        tamano="sm"
        variante={completa ? 'primario' : 'secundario'}
        ocupado={enviando && !abierta}
        data-dar-por-terminada={completa ? 'completa' : 'a-medias'}
        onClick={() => setAbierta(true)}
      >
        Dar por terminada
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo="Dar por terminada la OT"
        descripcion={`El taller lleva reportado el ${termino.avance} % del código ${termino.codigo}. ${loDelEstado ? `${loDelEstado} ` : ''}${conTramites ? 'Al terminar se abren los trámites de la unidad para el Tramitador. ' : ''}Si su vehículo está en la planta, a Requerimientos le llega el aviso y sale con el visto de Tesorería. Mientras no se entregue, lo puedes deshacer.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="orden_id" value={ordenId} />
          <fieldset disabled={enviando} className="min-w-0">
            <Campo
              etiqueta={completa ? 'Nota (opcional)' : 'Por qué la das por terminada'}
              htmlFor="nota-del-termino"
              requerido={!completa}
              error={errorDeNota ?? undefined}
              ayudaEnIcono={false}
              ayuda={
                completa
                  ? 'Qué se hizo o quién del taller avisó. Queda a la vista en la OT.'
                  : 'El taller no reportó el 100 %: lo que escribas queda a la vista en la OT, con el porcentaje de hoy.'
              }
            >
              <AreaTexto
                id="nota-del-termino"
                name="nota"
                rows={3}
                required={!completa}
                minLength={completa ? undefined : 5}
                maxLength={500}
                placeholder={
                  completa
                    ? 'Ej.: unidad revisada con el supervisor de Acabados'
                    : 'Ej.: el taller la terminó y no reportó los últimos días'
                }
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={errorDeNota ? null : error} enviando={enviando} alCancelar={cerrar} texto="Dar por terminada" />
        </form>
      </Ventana>
    </>
  )
}

/** «Deshacer el término»: la OT vuelve al estado que dicen sus registros. */
export function DeshacerElTermino({ ordenId, conTramites, alQuedar }: { ordenId: string; conTramites: boolean; alQuedar: AlQuedar }) {
  const [abierta, setAbierta] = useState(false)
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    deshacerElTerminoDeLaOt,
    (r) => {
      setAbierta(false)
      alQuedar(r.mensaje ?? 'Término deshecho.', r.datos?.estado ?? null)
    },
    { corrige: true, documento: `${ordenId}/deshacer-termino` },
  )

  return (
    <>
      <Boton
        tamano="sm"
        variante="fantasma"
        ocupado={enviando && !abierta}
        data-deshacer-el-termino=""
        onClick={() => setAbierta(true)}
      >
        Deshacer el término
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo="Deshacer el término de la OT"
        descripcion={`La OT vuelve al estado que dicen sus registros. Si su vehículo sigue en la planta, no sale hasta que se vuelva a dar por terminada o el taller reporte el 100 %.${conTramites ? ' Los trámites que ya se abrieron siguen abiertos.' : ''}`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="orden_id" value={ordenId} />
          <fieldset disabled={enviando} className="min-w-0">
            <Campo
              etiqueta="Por qué no estaba terminada"
              htmlFor="motivo-de-deshacer"
              requerido
              ayuda="Queda a la vista en la OT y en su historial."
            >
              <AreaTexto
                id="motivo-de-deshacer"
                name="motivo"
                rows={3}
                required
                minLength={5}
                maxLength={500}
                placeholder="Ej.: falta el pintado del lateral derecho"
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={cerrar} texto="Deshacer el término" />
        </form>
      </Ventana>
    </>
  )
}
