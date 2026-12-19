'use client'

import { Ban, Check, Link2, ScanSearch, Stethoscope, Wrench, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import type { EquipoParaReportar, RqParaEnlazar } from '@/lib/datos/averias'
import type { QuienConfirma } from '@/lib/dominio/averias'
import { ESTADO_REQUERIMIENTO_DEL_CODIGO } from '@/lib/dominio/requerimientos'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import {
  anularAveria,
  atenderAveria,
  cerrarAveria,
  confirmarAveria,
  confirmarEquipoDeLaAveria,
  enlazarRequerimiento,
  quitarRequerimiento,
} from '../acciones'

/**
 * Lo que dijo la última acción de la ficha: va en el renglón de estado del
 * encabezado, fuera de la ventana. Es de esta avería: Next no vuelve a montar la
 * ficha al ir a otra (un aviso de la campana), y con una clave fija «Avería
 * cerrada» salía en la ficha de otra que seguía por atender.
 */
const claveDelAviso = (averia: string) => `averias:ficha:aviso:${averia}`

export function AvisoDeLaFicha({ averia }: { averia: string }) {
  const [aviso] = useEstadoCompartido<string | null>(claveDelAviso(averia), null)
  // Montada siempre: el verde que nace con su texto no lo oye el lector.
  return (
    <p role="status" className={aviso ? 'text-sm text-exito' : 'sr-only'}>
      {aviso}
    </p>
  )
}

/** Una ventana con su formulario: el botón que la abre, el envío y el verde que queda arriba al terminar. */
function useVentanaDeLaFicha<T = never>(
  averia: string,
  accion: (previo: unknown, datos: FormData) => Promise<ResultadoAccion<T>>,
  alEntrar?: () => void,
) {
  const [abierta, setAbierta] = useState(false)
  const [, setAviso] = useEstadoCompartido<string | null>(claveDelAviso(averia), null)
  // `corrige`: la ventana se cierra y el verde sale cuando la ficha ya está al
  // día. Cerrada al contestar, la ficha seguía un momento «En atención» junto a
  // «Avería cerrada», y «Corregir diagnóstico» abierto en ese rato traía el de
  // antes y lo volvía a guardar.
  const envio = useEnvio<T>(
    accion,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? 'Listo.')
      alEntrar?.()
    },
    { corrige: true, documento: averia },
  )
  return {
    ...envio,
    abierta,
    abrir: () => {
      envio.limpiar()
      setAviso(null)
      setAbierta(true)
    },
    cerrar: () => setAbierta(false),
  }
}

/**
 * Mantenimiento confirma qué equipo del padrón es el que quien reportó escribió
 * (regla 35). Si no está, lo da de alta en Equipos y vuelve. Hasta entonces la
 * avería no se atiende.
 */
export function ConfirmarEquipo({
  id,
  numero,
  escrito,
  area,
  equipos,
  daDeAlta,
}: {
  id: string
  numero: string
  /** Lo que escribió quien reportó. */
  escrito: string
  /** El área que eligió quien reportó: sus equipos van primero. */
  area: string | null
  equipos: EquipoParaReportar[]
  /** Si quien mira da de alta equipos en el padrón (`equipos.gestionar`). */
  daDeAlta: boolean
}) {
  const [equipo, setEquipo] = useState('')
  const v = useVentanaDeLaFicha(id, confirmarEquipoDeLaAveria)
  const ordenados = [...equipos.filter((e) => area && e.area === area), ...equipos.filter((e) => !(area && e.area === area))]
  return (
    <>
      <Boton type="button" data-confirmar-equipo onClick={v.abrir}>
        <ScanSearch aria-hidden className="size-4" />
        Confirmar el equipo
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo={`Confirmar el equipo de ${numero}`}
        descripcion={`Quien reportó escribió «${escrito}» porque no lo encontró en la lista. Elige cuál es: el reporte pasa a ese equipo y ya se puede atender.`}
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={v.enviando} className="min-w-0 space-y-3">
            <Campo
              etiqueta="Equipo del padrón"
              htmlFor={`confirmar-equipo-${id}`}
              requerido
              ayuda={area ? `Los de ${area}, el área que eligió quien reportó, van primero.` : undefined}
              ayudaEnIcono={false}
            >
              <SeleccionBuscable
                id={`confirmar-equipo-${id}`}
                name="equipo_id"
                requerido
                permiteVaciar={false}
                marcador="Elige el equipo"
                marcadorBusqueda="Código, nombre o área…"
                valor={equipo}
                onChange={setEquipo}
                opciones={ordenados.map((e) => ({
                  valor: e.id,
                  etiqueta: `${e.codigo} · ${e.descripcion}`,
                  detalle: [e.marca, e.area, e.ubicacion].filter(Boolean).join(' · '),
                }))}
              />
            </Campo>
            {daDeAlta ? (
              <div className="space-y-1 text-xs text-texto-suave">
                <p>¿No está? Dalo de alta y vuelve a cargar esta pantalla para elegirlo.</p>
                {/* En otra pestaña: esta ventana y lo elegido siguen aquí. En su renglón, con su alto para el dedo. */}
                <Link
                  href="/equipos"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center font-medium text-acento underline underline-offset-2 pointer-coarse:min-h-11"
                >
                  Dar de alta en Equipos (se abre en otra pestaña)
                </Link>
              </div>
            ) : (
              <p className="text-xs text-texto-suave">¿No está? Pídele a quien lleva el padrón que lo dé de alta, y vuelve a confirmarlo aquí.</p>
            )}
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto="Confirmar" disabled={!equipo} />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Mantenimiento la toma con su diagnóstico (qué tiene el equipo). Mientras la
 * atiende, el mismo botón corrige el diagnóstico.
 */
export function AtenderAveria({ id, numero, diagnostico }: { id: string; numero: string; diagnostico: string | null }) {
  const primera = diagnostico == null
  const v = useVentanaDeLaFicha(id, atenderAveria)
  return (
    <>
      <Boton type="button" variante={primera ? 'primario' : 'secundario'} data-atender-averia onClick={v.abrir}>
        <Stethoscope aria-hidden className="size-4" />
        {primera ? 'Atender' : 'Corregir diagnóstico'}
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo={primera ? `Atender el reporte ${numero}` : `Corregir el diagnóstico de ${numero}`}
        descripcion={
          primera
            ? 'Revisa el equipo y anota qué tiene. La avería pasa a «En atención» y quien la reportó lo ve en su recorrido.'
            : 'Lo que encontraste al seguir revisando. El diagnóstico nuevo reemplaza al de antes.'
        }
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="primera" value={primera ? 'SI' : 'NO'} />
          <fieldset disabled={v.enviando} className="min-w-0">
            <Campo etiqueta="Diagnóstico" htmlFor={`diagnostico-${id}`} requerido>
              <AreaTexto
                id={`diagnostico-${id}`}
                name="diagnostico"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                defaultValue={diagnostico ?? ''}
                placeholder="Por ejemplo: interruptor de encendido quemado y carbones gastados."
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto={primera ? 'Atender' : 'Guardar'} />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Mantenimiento enlaza el RQ con que se pidieron los repuestos: el RQ se hace
 * como siempre, aquí solo se dice cuál es. El id del enlace vive aquí y no en la
 * ventana: si no llegó la respuesta, el reintento no lo enlaza dos veces. Cada
 * vez que se abre la ventana es otro envío, con otro id: si no, cambiar el RQ o
 * la nota tras una respuesta perdida chocaba con el primero hasta recargar. Se
 * aparta de la regla de «el id nace con el envío, no al abrir» porque aquí no
 * hay cómo duplicar: el mismo RQ vigente dos veces lo rechaza la base
 * (`uq_averia_rq_vigente`, «ya está enlazado»).
 */
export function EnlazarRequerimiento({ averia, opciones }: { averia: string; opciones: RqParaEnlazar[] }) {
  const [enlace, setEnlace] = useState(() => crypto.randomUUID())
  const [requerimiento, setRequerimiento] = useState('')
  const v = useVentanaDeLaFicha(averia, enlazarRequerimiento, () => {
    setEnlace(crypto.randomUUID())
    setRequerimiento('')
  })
  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        data-enlazar-rq
        onClick={() => {
          setEnlace(crypto.randomUUID())
          v.abrir()
        }}
      >
        <Link2 aria-hidden className="size-4" />
        Enlazar RQ
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo="Enlazar el RQ de los repuestos"
        descripcion="El repuesto se pide con un RQ, como siempre. Aquí eliges cuál es, para que quien reportó y su área vean cómo va."
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="enlace" value={enlace} />
          <input type="hidden" name="averia" value={averia} />
          <fieldset disabled={v.enviando} className="min-w-0 space-y-4">
            <Campo
              etiqueta="RQ"
              htmlFor={`rq-${averia}`}
              requerido
              ayuda={
                opciones.length === 0
                  ? 'No hay RQ vivos de los últimos seis meses. Pide el repuesto a Requerimientos o a Administración y vuelve cuando tenga su número.'
                  : 'Los RQ vivos de los últimos seis meses. Busca por número, área, código o lo que pide.'
              }
            >
              <SeleccionBuscable
                id={`rq-${averia}`}
                name="requerimiento"
                requerido
                marcador="Elige el RQ"
                marcadorBusqueda="Número, área, código o lo que pide…"
                valor={requerimiento}
                onChange={setRequerimiento}
                deshabilitado={opciones.length === 0}
                opciones={opciones.map((r) => ({
                  valor: r.id,
                  etiqueta: `${r.numero} · ${ESTADO_REQUERIMIENTO_DEL_CODIGO[r.estado]?.etiqueta ?? r.estado}`,
                  detalle: [r.area, r.codigo_interno, r.justificacion].filter(Boolean).join(' · '),
                }))}
              />
            </Campo>
            <Campo etiqueta="Qué repuesto" htmlFor={`rq-nota-${averia}`} requerido>
              <Entrada
                id={`rq-nota-${averia}`}
                name="nota"
                required
                minLength={3}
                maxLength={300}
                placeholder="Por ejemplo: interruptor y juego de carbones."
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto="Enlazar" disabled={opciones.length === 0} />
        </form>
      </Ventana>
    </>
  )
}

/** Quitar un RQ enlazado por error. No se borra: queda quién y cuándo. */
export function QuitarRequerimiento({ averia, enlace, numero }: { averia: string; enlace: string; numero: string }) {
  const v = useVentanaDeLaFicha(averia, quitarRequerimiento)
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" aria-label={`Quitar el ${numero} de este reporte`} data-quitar-rq={numero} onClick={v.abrir}>
        <X aria-hidden className="size-4" />
        Quitar
      </Boton>
      <Ventana abierta={v.abierta} alCerrar={v.cerrar} titulo={`Quitar el ${numero}`} ancho="sm">
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="enlace" value={enlace} />
          <p className="text-sm text-texto-suave">
            Deja de mostrarse en este reporte. El RQ sigue como está, y queda anotado quién lo quitó y cuándo.
          </p>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto="Quitar" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Mantenimiento la cierra con el trabajo hecho y las horas que el equipo estuvo
 * parado. Las horas se proponen desde que quedó parado por este reporte.
 */
export function CerrarAveria({
  id,
  numero,
  horasSugeridas,
  dejaOperativo,
  confirmaQuien,
}: {
  id: string
  numero: string
  horasSugeridas: number | null
  /** Si el equipo sigue parado por este reporte: al cerrar vuelve a operativo. */
  dejaOperativo: boolean
  /**
   * Quién dice después si quedó bien: quien la cierra (la reportó), quien la
   * reportó (se le avisa) u otra persona, porque quien la reportó ya no tiene cuenta.
   */
  confirmaQuien: 'YO' | QuienConfirma
}) {
  const v = useVentanaDeLaFicha(id, cerrarAveria)
  return (
    <>
      <Boton type="button" data-cerrar-averia onClick={v.abrir}>
        <Wrench aria-hidden className="size-4" />
        Cerrar la avería
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo={`Cerrar el reporte ${numero}`}
        descripcion={[
          dejaOperativo ? 'El equipo vuelve a operativo en el padrón.' : null,
          confirmaQuien === 'QUIEN_REPORTO'
            ? 'Le avisamos a quien la reportó para que confirme si quedó bien.'
            : confirmaQuien === 'YO'
              ? 'La reportaste tú: después confirmas si quedó bien.'
              : confirmaQuien === 'RESPONSABLE'
                ? 'Quien la reportó ya no tiene cuenta: la confirma el responsable del área, al que le avisamos, o Mantenimiento.'
                : 'Quien la reportó ya no tiene cuenta y el área no tiene responsable: la confirma Mantenimiento, desde «¿Quedaron bien?».',
        ]
          .filter(Boolean)
          .join(' ')}
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={v.enviando} className="min-w-0 space-y-4">
            <Campo etiqueta="Trabajo hecho" htmlFor={`trabajo-${id}`} requerido>
              <AreaTexto
                id={`trabajo-${id}`}
                name="trabajo"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                placeholder="Por ejemplo: se cambió el interruptor y los carbones, y se probó una hora."
              />
            </Campo>
            <Campo
              etiqueta="Horas parado"
              htmlFor={`horas-${id}`}
              requerido
              ayuda={
                horasSugeridas != null
                  ? 'Las que lleva parado en el padrón por este reporte. Corrígelas si no es así.'
                  : 'Cuántas horas no se pudo usar el equipo por esta avería. 0 si no se paró.'
              }
            >
              <Entrada
                id={`horas-${id}`}
                name="horas"
                required
                inputMode="decimal"
                pattern="[0-9]+([.,][0-9])?"
                title="Un número de horas, con un decimal como mucho: 3 o 2.5."
                defaultValue={horasSugeridas != null ? String(horasSugeridas) : ''}
                className="tabular max-w-32"
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto="Cerrar la avería" />
        </form>
      </Ventana>
    </>
  )
}

const OPCION =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'size-4 shrink-0 accent-[var(--acento)]'

/** Quien la reportó dice si quedó bien. Si no, cuenta qué sigue fallando y vuelve a Mantenimiento. */
export function ConfirmarAveria({
  id,
  numero,
  detieneElTrabajo,
  enLugarDe,
}: {
  id: string
  numero: string
  detieneElTrabajo: boolean
  /** Quien la reportó, si confirma otra persona porque ya no tiene cuenta. */
  enLugarDe: string | null
}) {
  const [quedo, setQuedo] = useState('')
  const v = useVentanaDeLaFicha(id, confirmarAveria)
  return (
    <>
      <Boton
        type="button"
        data-confirmar-averia
        onClick={() => {
          setQuedo('')
          v.abrir()
        }}
      >
        <Check aria-hidden className="size-4" />
        ¿Quedó bien?
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo={`¿Quedó bien? · ${numero}`}
        descripcion={
          enLugarDe
            ? `Mantenimiento la dio por arreglada. ${enLugarDe}, que la reportó, ya no tiene cuenta: pruébalo tú y di cómo quedó. Queda a tu nombre.`
            : 'Mantenimiento la dio por arreglada. Pruébalo y dinos cómo quedó.'
        }
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={v.enviando} className="min-w-0 space-y-4">
            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-medium text-texto-suave">
                ¿El equipo quedó bien?
                <span className="ml-0.5 text-peligro">*</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={OPCION}>
                  <input type="radio" name="quedo" value="SI" required className={RADIO} checked={quedo === 'SI'} onChange={() => setQuedo('SI')} />
                  Sí, quedó bien
                </label>
                <label className={OPCION}>
                  <input type="radio" name="quedo" value="NO" required className={RADIO} checked={quedo === 'NO'} onChange={() => setQuedo('NO')} />
                  No, sigue fallando
                </label>
              </div>
            </fieldset>
            {quedo === 'NO' && (
              <p className="text-xs text-texto-suave">
                Vuelve a Mantenimiento con lo que cuentes{detieneElTrabajo ? ', y el equipo queda parado otra vez en el padrón' : ''}.
              </p>
            )}
            <Campo etiqueta={quedo === 'NO' ? 'Qué sigue fallando' : 'Nota (si quieres)'} htmlFor={`nota-${id}`} requerido={quedo === 'NO'}>
              <AreaTexto
                id={`nota-${id}`}
                name="nota"
                required={quedo === 'NO'}
                minLength={quedo === 'NO' ? 10 : undefined}
                maxLength={500}
                rows={3}
                placeholder={quedo === 'NO' ? 'Por ejemplo: se volvió a apagar a la media hora.' : undefined}
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto={quedo === 'NO' ? 'Devolver a Mantenimiento' : 'Enviar'} />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Mantenimiento anula un reporte mal hecho, con su motivo. No se borra: queda
 * con quién, cuándo y por qué; si el equipo sigue parado por él, vuelve a como estaba.
 */
export function AnularAveria({ id, numero, paroElEquipo }: { id: string; numero: string; paroElEquipo: boolean }) {
  const v = useVentanaDeLaFicha(id, anularAveria)
  return (
    <>
      <Boton type="button" variante="fantasma" data-anular-averia onClick={v.abrir}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={v.abierta}
        alCerrar={v.cerrar}
        titulo={`Anular el reporte ${numero}`}
        descripcion={
          paroElEquipo
            ? 'Para un reporte repetido o hecho por error. No se borra: queda con su motivo, le llega el aviso a quien lo reportó y, si el equipo sigue parado por este reporte, vuelve a como estaba.'
            : 'Para un reporte repetido o hecho por error. No se borra: queda con su motivo y le llega el aviso a quien lo reportó.'
        }
        ancho="md"
      >
        <form onSubmit={v.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={v.enviando} className="min-w-0">
            <Campo etiqueta="Motivo" htmlFor={`anular-averia-${id}`} requerido>
              <AreaTexto
                id={`anular-averia-${id}`}
                name="motivo"
                required
                minLength={10}
                maxLength={500}
                placeholder="Por ejemplo: es la misma falla del reporte AV-0012-2026."
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={v.error} enviando={v.enviando} alCancelar={v.cerrar} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
