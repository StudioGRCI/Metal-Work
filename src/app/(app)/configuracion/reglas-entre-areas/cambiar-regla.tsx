'use client'

import { useRef, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ModoDeRegla } from '@/lib/dominio/estado-de-la-ot'
import {
  DIAS_MAXIMOS,
  MODOS_DE_REGLA,
  modoConSusDias,
  MOTIVO_MAXIMO,
  MOTIVO_MINIMO,
  modosPosibles,
  ORDEN_DE_LOS_MODOS,
} from '@/lib/dominio/reglas-entre-areas'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { cambiarReglaEntreAreas } from './acciones'

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/** Los rechazos de la base que son de un campo: se dicen junto a él y el cursor va ahí. */
const DEL_MOTIVO = /motivo|por qué cambia/i
const DE_LOS_DIAS = /días hábiles/i

/**
 * El botón y la ventana para cambiar el modo de una regla. Solo lo pinta la
 * pantalla para quien administra el sistema y en las reglas que ya gobiernan
 * su candado; la acción y la base lo exigen igual.
 */
export function CambiarRegla({
  codigo,
  numero,
  nombre,
  debe,
  modo,
  dias,
  modoAprobado,
  diasAprobados,
}: {
  codigo: string
  numero: number
  nombre: string
  debe: string
  modo: ModoDeRegla
  dias: number | null
  modoAprobado: ModoDeRegla
  diasAprobados: number | null
}) {
  const [abierta, setAbierta] = useState(false)
  // Corrige lo que la fila muestra: la ventana se cierra con la fila ya al día.
  const envio = useEnvio(cambiarReglaEntreAreas, () => setAbierta(false), { documento: codigo, corrige: true })
  const [elegido, setElegido] = useState<ModoDeRegla>(modo)
  const [diasEscritos, setDiasEscritos] = useState(String(dias ?? diasAprobados ?? 2))

  const errorDelMotivo = envio.error && DEL_MOTIVO.test(envio.error) ? envio.error : null
  const errorDeLosDias = envio.error && !errorDelMotivo && DE_LOS_DIAS.test(envio.error) ? envio.error : null
  const motivo = useRef<HTMLTextAreaElement>(null)
  const campoDias = useRef<HTMLInputElement>(null)
  useCursorAlRechazo(envio.enviando, errorDelMotivo ?? errorDeLosDias, () => (errorDelMotivo ? motivo.current : campoDias.current))


  function abrir() {
    setElegido(modo)
    setDiasEscritos(String(dias ?? diasAprobados ?? 2))
    envio.limpiar()
    setAbierta(true)
  }

  // «Frena» y el aprobado en el plan: los dos que su candado y sus pantallas
  // saben cumplir (`modosPosibles`). Si hoy está en otro, se muestra para
  // dejarlo como está.
  const posibles = modosPosibles(modoAprobado)
  const opciones = ORDEN_DE_LOS_MODOS.filter((m) => posibles.includes(m) || m === modo)
  // Los días se cambian solo en la que se aprobó esperando: en otra, «Espera»
  // está fuera de lo aprobado y solo se ofrece para dejarla como está.
  const conDias = elegido === 'ESPERA' && posibles.includes('ESPERA')
  const diasElegidos = conDias ? Number(diasEscritos) || null : null
  const sinCambio = elegido === modo && (!posibles.includes(modo) || diasElegidos === (modo === 'ESPERA' ? dias : null))

  const idMotivo = `motivo-${codigo}`
  const idDias = `dias-${codigo}`

  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        aria-label={`Cambiar modo de la regla ${numero}: ${nombre}`}
        onClick={abrir}
        data-cambiar-regla={codigo}
      >
        <SlidersHorizontal aria-hidden className="size-3.5" />
        Cambiar modo
      </Boton>
      {/* Siempre montado: un aviso que nace ya con su texto no se anuncia. */}
      <p role="status" className="sr-only">
        {envio.resultado?.ok ? envio.resultado.mensaje : ''}
      </p>

      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Regla ${numero}: ${nombre}`}
        descripcion={
          modo === modoAprobado && dias === diasAprobados
            ? `Hoy: ${modoConSusDias(modo, dias)}, lo aprobado en el plan.`
            : `Hoy: ${modoConSusDias(modo, dias)}. Aprobado en el plan: ${modoConSusDias(modoAprobado, diasAprobados)}.`
        }
        ancho="md"
      >
        <form onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="codigo" value={codigo} />
          {/* Cómo estaba al abrir: si otra pestaña la cambió entretanto, la acción no la pisa. */}
          <input type="hidden" name="modo_visto" value={modo} />
          <input type="hidden" name="dias_vistos" value={dias ?? ''} />
          <fieldset disabled={envio.enviando} className="min-w-0 space-y-4">
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-texto-suave">
                Modo<span className="ml-0.5 text-peligro">*</span>
              </legend>
              <div className="grid gap-2">
                {opciones.map((m) => (
                  <label key={m} className={OPCION}>
                    <input
                      type="radio"
                      name="modo"
                      value={m}
                      required
                      checked={elegido === m}
                      onChange={() => setElegido(m)}
                      className={RADIO}
                    />
                    <span className="min-w-0">
                      <span className="font-medium">{MODOS_DE_REGLA[m].etiqueta}</span>
                      {m === modo && <span className="text-texto-suave"> · hoy</span>}
                      {m === modoAprobado && m !== modo && <span className="text-texto-suave"> · aprobado en el plan</span>}
                      <span className="block text-xs text-texto-suave">{MODOS_DE_REGLA[m].que_hace}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-texto-suave">
                {opciones.length > posibles.length
                  ? 'El modo de hoy está fuera de lo aprobado y se muestra para dejarlo como está: el sistema está preparado solo para «Frena» y lo aprobado en el plan.'
                  : 'Solo estos dos: el sistema está preparado para ellos en esta regla. Otro modo necesita su propia entrega.'}
              </p>
            </fieldset>

            {conDias && (
              <Campo
                etiqueta="Días hábiles de espera"
                htmlFor={idDias}
                requerido
                ayuda={`De 1 a ${DIAS_MAXIMOS}. Cuentan los días de trabajo de la empresa, sin feriados.`}
                ayudaEnIcono={false}
                error={errorDeLosDias ?? undefined}
              >
                <Entrada
                  ref={campoDias}
                  id={idDias}
                  name="dias"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={DIAS_MAXIMOS}
                  required
                  value={diasEscritos}
                  onChange={(e) => setDiasEscritos(e.target.value)}
                  className="w-24"
                />
              </Campo>
            )}

            <Campo
              etiqueta="Por qué cambia"
              htmlFor={idMotivo}
              requerido
              ayuda={`Queda en el historial de la regla, con tu puesto y la hora. De ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} letras.`}
              ayudaEnIcono={false}
              error={errorDelMotivo ?? undefined}
            >
              <AreaTexto
                ref={motivo}
                id={idMotivo}
                name="motivo"
                required
                minLength={MOTIVO_MINIMO}
                maxLength={MOTIVO_MAXIMO}
                rows={3}
                placeholder="Ej.: el área ya da este paso a tiempo y no hace falta frenar."
              />
            </Campo>

            {elegido === 'FRENA' && modo !== 'FRENA' && (
              <p className="text-xs text-texto-suave">
                Al volver a «Frena», el sistema vuelve a detener ese paso como antes, hasta que lo dé quien lo debe ({debe}).
              </p>
            )}
          </fieldset>

          <PieDeVentana
            error={errorDelMotivo || errorDeLosDias ? null : envio.error}
            enviando={envio.enviando}
            alCancelar={() => setAbierta(false)}
            texto="Guardar el cambio"
            disabled={sinCambio}
            nota={sinCambio ? (posibles.includes('ESPERA') ? 'Todavía no cambiaste el modo ni los días.' : 'Todavía no cambiaste el modo.') : undefined}
          />
        </form>
      </Ventana>
    </>
  )
}
