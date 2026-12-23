'use client'

import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Ventana } from '@/components/ui/ventana'
import type { ActaAnulada, DondeEstaLaUnidad } from '@/lib/datos/ordenes'
import { laCompilacionDeLaPestana, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { anularActa } from '../acciones'

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/** Los rechazos de la base que son del motivo: se dicen en su campo y el cursor va ahí. */
const DEL_MOTIVO = /escribe por qué|el motivo va/i
/** Pide decir si la unidad ya se entregó: con la ventana abierta, el registro de su vehículo se anuló. */
const FALTA_DECIR_DONDE = /ya se entregó al cliente/i

/** Con la versión de la pestaña: tras un rechazo, la acción dice si la pantalla se pone al día al cerrar. */
const anularConSuVersion: typeof anularActa = (previo, datos) => {
  datos.set('compilacion', laCompilacionDeLaPestana() ?? '')
  return anularActa(previo, datos)
}

/**
 * Anular el acta mal registrada (decisión de DKS del 2026-12-23, migración
 * 20270120100000): el acta es un documento numerado, así que no se corrige ni se
 * borra. La anula quien la registra (`ordenes.entregar`), con su motivo, y se
 * registra otra. Cómo queda la OT depende de dónde está la unidad: lo dice el
 * registro de vehículos y, si ningún vehículo entró por esa OT, quien anula.
 */
export function AnularActa({ ordenId, acta, conAviso, constancia, entregada, soloCambiaDeEstado, dondeEsta, actaAnteriorAlVehiculo, alQuedar }: {
  ordenId: string
  acta: { id: string; numero: string }
  /** El aviso a portería ya está dado con esta acta: si la OT vuelve a «Terminada», se queda con ella. */
  conAviso: boolean
  /** Lo que dice su constancia de salida, si ya la tiene. Pasa al acta correcta, salvo que también esté mal. */
  constancia: string | null
  /** La OT está «Entregada»: anular su acta la deja esperando la correcta, o la devuelve a «Terminada». */
  entregada: boolean
  /** Garantía o mantenimiento con la regla 7 quitada: sin acta no le falta nada. */
  soloCambiaDeEstado: boolean
  dondeEsta: DondeEstaLaUnidad
  /** Se registró antes de que entrara el vehículo: su aviso y su constancia no pasan a la correcta. */
  actaAnteriorAlVehiculo: boolean
  /** Dice cómo quedó, en la tarjeta: el botón se va con el acta. */
  alQuedar: (texto: string) => void
}) {
  const [abierta, setAbierta] = useState(false)
  // Lo que se contesta decide si se pregunta por la constancia: cada vez que se
  // abre, de cero. La marca de la constancia se guarda aparte, porque su casilla
  // va y viene con la respuesta: sin guardarla volvía desmarcada, sin aviso.
  const [yaSeEntrego, setYaSeEntrego] = useState<'SI' | 'NO' | null>(null)
  const [constanciaMal, setConstanciaMal] = useState(false)
  // La pantalla decía dónde estaba la unidad y la base ya no lo sabe.
  const [yaNoSeSabe, setYaNoSeSabe] = useState(false)
  const abrir = () => {
    setYaSeEntrego(null)
    setConstanciaMal(false)
    setYaNoSeSabe(false)
    setAbierta(true)
  }
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    anularConSuVersion,
    (r) => {
      setAbierta(false)
      alQuedar(r.mensaje ?? 'Acta anulada.')
    },
    { corrige: true, documento: `${acta.id}/anular` },
  )
  const errorDelMotivo = error && DEL_MOTIVO.test(error) ? error : null
  // Se pregunta en la misma ventana, con lo escrito puesto, y se queda así
  // mientras esté abierta.
  const faltaDecirDonde = Boolean(error && FALTA_DECIR_DONDE.test(error))
  if (faltaDecirDonde && !yaNoSeSabe) setYaNoSeSabe(true)
  // Va en la pregunta, no en el pie, y se quita al contestarla.
  const porQueSePregunta = faltaDecirDonde && !yaSeEntrego
  const donde: DondeEstaLaUnidad = yaNoSeSabe ? 'SIN_REGISTRO' : dondeEsta
  useCursorAlRechazo(enviando, errorDelMotivo ?? (faltaDecirDonde ? error : null), () =>
    document.getElementById(errorDelMotivo ? 'motivo-de-anular-el-acta' : 'la-unidad-ya-se-entrego'),
  )

  const seRepite = constancia
    ? ' El aviso a portería y la constancia de salida que ya tenía se registran de nuevo.'
    : conAviso ? ' El aviso a portería que ya tenía se da de nuevo.' : ''
  const sigueEntregada = soloCambiaDeEstado
    ? 'La OT sigue «Entregada» y no necesita otra acta. Si el cliente la pide, la registras con la fecha de esa entrega.'
    : actaAnteriorAlVehiculo
      ? `La OT sigue «Entregada» y espera el acta correcta, que lleva la fecha de esa salida.${seRepite}`
      : 'La OT sigue «Entregada» y espera el acta correcta, que conserva la fecha de entrega y los pasos de salida que ya estén hechos.'
  const vuelveATerminada = soloCambiaDeEstado
    ? 'La OT vuelve a «Terminada». Si el cliente pide otra acta, la registras al entregar la unidad.'
    : `La OT vuelve a «Terminada» y se entrega cuando registres el acta correcta.${seRepite}`
  // Solo si la constancia va a pasar al acta correcta: con la unidad en la planta se queda con esta.
  const preguntaLaConstancia = Boolean(constancia) && !actaAnteriorAlVehiculo && (donde === 'SALIO' || (donde === 'SIN_REGISTRO' && yaSeEntrego === 'SI'))

  return (
    <>
      <Boton tamano="sm" variante="contorno" ocupado={enviando && !abierta} data-anular-el-acta="" onClick={abrir}>
        Anular el acta
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`Anular el acta ${acta.numero}`}
        descripcion={`Para el acta que se registró mal: en otra OT, con otra garantía o con otro nombre. Conserva su número con el motivo a la vista${soloCambiaDeEstado ? '' : ', y después registras la correcta'}.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="orden_id" value={ordenId} />
          <input type="hidden" name="entrega_id" value={acta.id} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            {donde === 'SIN_REGISTRO' ? (
              <fieldset className="space-y-2" data-pregunta-si-se-entrego="">
                <legend className="mb-2 text-xs font-medium text-texto-suave">
                  ¿La unidad ya se entregó al cliente?<span className="ml-0.5 text-peligro">*</span>
                </legend>
                {porQueSePregunta && (
                  <p id="por-que-se-pregunta" role="alert" className="text-xs text-pretty text-peligro">
                    No se anuló: el registro de su vehículo cambió mientras tenías esta ventana abierta. Di si la unidad ya se entregó.
                  </p>
                )}
                {([
                  ['SI', 'Sí, ya se entregó', sigueEntregada],
                  ['NO', 'No, sigue en la planta', vuelveATerminada],
                ] as const).map(([valor, titulo, consecuencia]) => (
                  <label key={valor} className={OPCION}>
                    <input type="radio" id={valor === 'SI' ? 'la-unidad-ya-se-entrego' : undefined} name="ya_se_entrego" value={valor} required aria-describedby={porQueSePregunta ? 'por-que-se-pregunta' : undefined} checked={yaSeEntrego === valor} onChange={() => setYaSeEntrego(valor)} className={RADIO} />
                    <span className="min-w-0">
                      <span className="font-medium">{titulo}</span>
                      {entregada && <span className="block text-xs text-pretty text-texto-suave">{consecuencia}</span>}
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              entregada && (
                <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-pretty text-texto" data-como-queda-la-ot={donde}>
                  {donde === 'SALIO'
                    ? `Su vehículo ya salió de la planta. ${sigueEntregada}`
                    : `Su vehículo sigue en la planta, según el registro de vehículos. ${vuelveATerminada}`}
                </p>
              )
            )}
            {preguntaLaConstancia && (
              <label className={OPCION} data-constancia-tambien-mal="">
                <input type="checkbox" name="constancia_tambien_mal" value="SI" checked={constanciaMal} onChange={(e) => setConstanciaMal(e.target.checked)} className={RADIO} />
                <span className="min-w-0">
                  <span className="font-medium">La constancia de salida también está mal</span>
                  <span className="block text-xs text-pretty wrap-break-word text-texto-suave">
                    Dice «{constancia?.replace(/[\s.]+$/, '')}». {soloCambiaDeEstado
                      ? 'Si la marcas, se queda con esta acta; si no, pasa tal cual a la que registres si el cliente pide otra.'
                      : 'Si la marcas, se queda con esta acta y registras otra con la correcta; si no, pasa tal cual.'}
                  </span>
                </span>
              </label>
            )}
            <Campo
              etiqueta="Por qué se anula"
              htmlFor="motivo-de-anular-el-acta"
              requerido
              error={errorDelMotivo ?? undefined}
              ayudaEnIcono={false}
              ayuda="De 10 a 500 caracteres. Queda a la vista en la OT, y Gerencia lo recibe en su aviso."
            >
              <AreaTexto
                id="motivo-de-anular-el-acta"
                name="motivo"
                rows={3}
                required
                minLength={10}
                maxLength={500}
                placeholder="Ej.: el acta era de la otra unidad del mismo cliente"
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={errorDelMotivo || faltaDecirDonde ? null : error} enviando={enviando} alCancelar={cerrar} texto="Anular el acta" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/** Las actas anuladas de la OT: su número no se vuelve a usar, y aquí se ve por qué. */
export function ActasAnuladas({ actas, constanciaVigente }: { actas: ActaAnulada[] | null; constanciaVigente: string | null }) {
  if (!actas) return <NoSeLeyeronLasAnuladas />
  if (actas.length === 0) return null
  return (
    <Pliegue titulo={actas.length === 1 ? 'Acta anulada (1)' : `Actas anuladas (${actas.length})`} enCaja data-actas-anuladas={String(actas.length)}>
      <ListaDeActasAnuladas actas={actas} constanciaVigente={constanciaVigente} />
    </Pliegue>
  )
}

/** Que no se leyeran no es que no haya: callado, el número que falta en la serie no lo explicaba nadie. */
export function NoSeLeyeronLasAnuladas() {
  return <p role="status" className="text-xs text-aviso" data-anuladas-sin-leer="">No se pudo leer si esta OT tiene actas anuladas. Vuelve a cargar la pantalla.</p>
}

export function ListaDeActasAnuladas({ actas, constanciaVigente }: { actas: ActaAnulada[]; constanciaVigente: string | null }) {
  return (
    <ul className="divide-y divide-borde text-sm">
      {actas.map((a) => (
        <li key={a.id} className="py-2 first:pt-0 last:pb-0" data-acta-anulada={a.numero}>
          <p className="text-texto">
            <span className="tabular font-medium">{a.numero}</span> del <span className="tabular">{fecha(a.fecha_entrega)}</span>, a nombre de {a.recibe_nombre}
            {a.recibe_cargo ? ` (${a.recibe_cargo})` : ''}
          </p>
          {/* Lo que decía: sin esto el motivo («la garantía es de 12 meses») no se puede comparar con nada. */}
          <p className="mt-1 text-xs text-pretty wrap-break-word text-texto-suave">
            {a.garantia_meses > 0
              ? `Daba ${a.garantia_meses} ${a.garantia_meses === 1 ? 'mes' : 'meses'} de garantía, hasta el ${fecha(a.garantia_vence)}.`
              : 'No daba garantía.'}
            {!a.conforme && ' El cliente no dio su conformidad.'}
            {a.observaciones && ` Observaciones: ${a.observaciones}`}
          </p>
          {/* La que pasó al acta vigente ya se lee en su paso; si no pasó, solo se lee aquí. */}
          {a.constancia && a.constancia !== constanciaVigente && (
            <p className="mt-1 text-xs text-pretty wrap-break-word text-texto-suave" data-constancia-de-la-anulada="">
              {a.constancia_tambien_mal ? 'Su constancia de salida también estaba mal' : 'Su constancia de salida'}: {a.constancia}
            </p>
          )}
          <p className="mt-1 text-pretty wrap-break-word text-texto" data-motivo-de-la-anulacion="">Motivo: {a.motivo_anulacion}</p>
          <p className="mt-1 text-xs text-texto-suave">
            Anulada el <span className="tabular">{fecha(a.anulada_en)}</span>
            {a.puesto ? ` por ${a.puesto}` : ''}
          </p>
        </li>
      ))}
    </ul>
  )
}
