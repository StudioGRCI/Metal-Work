'use client'

import { Ban, Check, PencilLine, RefreshCw, X } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'

import { Boton, type Tamano, type Variante } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import type { Tramite } from '@/lib/datos/tramites'
import { ESTADOS_QUE_SE_LLEVAN, SITUACION_TRAMITE } from '@/lib/dominio/tramites'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { cn } from '@/lib/utils'

import { actualizarTramite, pedirAnulacion, renovarTramite, resolverAnulacion } from '../acciones'
import { FechaLimite } from '../fecha-limite'

/**
 * Lo que dijo la última acción del trámite, fuera de la ventana y junto al
 * botón que se tocó: lo del trámite, en el renglón de estado del encabezado; lo
 * del expediente y lo de las gestiones, en su tarjeta. En el teléfono esas dos
 * quedan lejos del encabezado y su verde no se veía.
 */
export const CLAVE_AVISO = 'tramites:ficha:aviso'
const CLAVES_DE_AVISO = {
  ficha: CLAVE_AVISO,
  expediente: `${CLAVE_AVISO}:expediente`,
  gestiones: `${CLAVE_AVISO}:gestiones`,
} as const
export type DondeAvisa = keyof typeof CLAVES_DE_AVISO

/** Decir el aviso en su sitio y callar los otros dos: en la ficha habla solo lo último que se hizo. */
export function useAvisoDeLaFicha(donde: DondeAvisa) {
  const [, enFicha] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO.ficha, null)
  const [, enExpediente] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO.expediente, null)
  const [, enGestiones] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO.gestiones, null)
  return useCallback(
    (mensaje: string | null) => {
      enFicha(donde === 'ficha' ? mensaje : null)
      enExpediente(donde === 'expediente' ? mensaje : null)
      enGestiones(donde === 'gestiones' ? mensaje : null)
    },
    [donde, enFicha, enExpediente, enGestiones],
  )
}

export function AvisoDelTramite({ donde = 'ficha', className }: { donde?: DondeAvisa; className?: string }) {
  const [aviso] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO[donde], null)
  // Montada siempre: el verde que nace con su texto no lo oye el lector.
  return (
    <p role="status" className={aviso ? cn('text-sm text-exito', className) : 'sr-only'} data-aviso={donde}>
      {aviso}
    </p>
  )
}

/** El número del trámite en un título, sin partirse en el guion: en el teléfono «TR-0001-» quedaba arriba y «2026» abajo. */
export const sinCorte = (numero: string) => numero.replaceAll('-', '\u2011')

export const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
export const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/**
 * Un botón que abre su ventana y envía su formulario, y el verde fuera de ella
 * al salir bien. Corrige lo que la ficha muestra: la ventana se cierra con la
 * ficha ya al día (`corrige`).
 */
export function AccionDelTramite({
  id,
  accion,
  boton,
  variante = 'secundario',
  tamano,
  etiqueta,
  titulo,
  descripcion,
  enviar,
  envioPeligroso = false,
  marca,
  ancho = 'md',
  avisa = 'ficha',
  campoDelError,
  children,
}: {
  id: string
  accion: (previo: unknown, datos: FormData) => Promise<ResultadoAccion>
  boton: ReactNode
  variante?: Variante
  tamano?: Tamano
  /** El nombre del botón para el lector, cuando hay uno por fila («Retirar cargo.pdf»). */
  etiqueta?: string
  titulo: string
  descripcion: string
  enviar: string
  envioPeligroso?: boolean
  marca: string
  ancho?: 'md' | 'lg'
  /** Dónde se dice el verde: junto al botón que se tocó. */
  avisa?: DondeAvisa
  /** El id del campo que dice ese rechazo: el cursor va a él y al pie no se repite. */
  campoDelError?: (error: string) => string | null
  children: (estado: { error: string | null; enviando: boolean }) => ReactNode
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const setAviso = useAvisoDeLaFicha(avisa)
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    accion,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? 'Listo.')
    },
    { corrige: true, documento: `${marca}:${id}` },
  )
  const campo = error ? (campoDelError?.(error) ?? null) : null
  useCursorAlRechazo(
    enviando,
    error,
    useCallback(() => document.getElementById(campo ?? `error-${marca}-${id}`), [campo, marca, id]),
  )
  return (
    <>
      <Boton
        type="button"
        variante={variante}
        tamano={tamano}
        aria-label={etiqueta}
        data-accion={marca}
        onClick={() => {
          limpiar()
          setAviso(null)
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        {boton}
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={titulo} descripcion={descripcion} ancho={ancho}>
        {/* Cada apertura, el formulario con lo que la ficha dice ahora. */}
        <form key={vez} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            {children({ error, enviando })}
          </fieldset>
          <PieDeVentana
            error={campo ? null : error}
            idError={`error-${marca}-${id}`}
            enviando={enviando}
            alCancelar={() => setAbierta(false)}
            texto={enviar}
            variante={envioPeligroso ? 'peligro' : 'primario'}
          />
        </form>
      </Ventana>
    </>
  )
}

/** Quien lleva el trámite anota en qué va, con su expediente, sus fechas y su nota. */
export function ActualizarTramite({ tramite: t, hoy }: { tramite: Tramite; hoy: string }) {
  return (
    <AccionDelTramite
      id={t.id}
      accion={actualizarTramite}
      variante="primario"
      marca="actualizar"
      ancho="lg"
      boton={
        <>
          <PencilLine aria-hidden className="size-4" />
          Actualizar
        </>
      }
      titulo={`Actualizar el trámite ${sinCorte(t.numero)}`}
      descripcion="En qué va, su expediente y sus fechas. El tipo, la unidad y la OT no se cambian: si están mal, se pide su anulación y se registra de nuevo."
      enviar="Guardar"
      campoDelError={(error) => (/fecha límite/.test(error) ? `actualizar-limite-${t.id}` : null)}
    >
      {({ error }) => <CamposDelTramite tramite={t} hoy={hoy} errorDelLimite={error && /fecha límite/.test(error) ? error : undefined} />}
    </AccionDelTramite>
  )
}

function CamposDelTramite({ tramite: t, hoy, errorDelLimite }: { tramite: Tramite; hoy: string; errorDelLimite?: string }) {
  const [estado, setEstado] = useState<string>((ESTADOS_QUE_SE_LLEVAN as readonly string[]).includes(t.estado) ? t.estado : 'EN_TRAMITE')
  const observado = estado === 'OBSERVADO'
  // Lo que la entidad observó sigue en la nota al volver a «En trámite»: se dice, para que no se lea como de hoy.
  const quedaLoObservado = t.estado === 'OBSERVADO' && !observado && Boolean(t.nota)
  return (
    <>
      {/* La hora con que esta ficha muestra el trámite: si cambió después (otra pestaña, el teléfono), la base no lo pisa. */}
      <input type="hidden" name="visto" value={t.actualizado_en ?? ''} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-texto-suave">
          En qué va<span className="ml-0.5 text-peligro">*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ESTADOS_QUE_SE_LLEVAN.map((valor) => (
            <label key={valor} className={OPCION}>
              <input type="radio" name="estado" value={valor} required checked={estado === valor} onChange={() => setEstado(valor)} className={RADIO} />
              <span>
                <span className="font-medium">{SITUACION_TRAMITE[valor].etiqueta}</span>
                <span className="block text-xs text-texto-suave">{SITUACION_TRAMITE[valor].descripcion}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Campo etiqueta="Qué se tramita" htmlFor={`actualizar-asunto-${t.id}`} requerido>
        <AreaTexto id={`actualizar-asunto-${t.id}`} name="asunto" required minLength={5} maxLength={300} rows={2} defaultValue={t.asunto} />
      </Campo>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Entidad" htmlFor={`actualizar-entidad-${t.id}`} requerido>
          <Entrada id={`actualizar-entidad-${t.id}`} name="entidad" required minLength={2} maxLength={80} autoComplete="off" defaultValue={t.entidad} />
        </Campo>
        <Campo etiqueta="N.º de expediente" htmlFor={`actualizar-expediente-${t.id}`} ayuda="El que te dio la entidad." ayudaEnIcono={false}>
          <Entrada
            id={`actualizar-expediente-${t.id}`}
            name="expediente"
            maxLength={60}
            autoComplete="off"
            defaultValue={t.expediente ?? ''}
            className="tabular"
          />
        </Campo>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {estado !== 'POR_INICIAR' && (
          <Campo etiqueta="Se presentó el" htmlFor={`actualizar-inicio-${t.id}`} requerido>
            <Entrada
              id={`actualizar-inicio-${t.id}`}
              name="fecha_inicio"
              type="date"
              required
              max={hoy}
              defaultValue={t.fecha_inicio ?? hoy}
              className="tabular"
            />
          </Campo>
        )}
        <FechaLimite id={`actualizar-limite-${t.id}`} hoy={hoy} inicial={t.fecha_limite ?? ''} error={errorDelLimite} />
      </div>
      {estado === 'POR_INICIAR' && t.fecha_inicio && (
        <p className="text-sm text-aviso" data-se-quita-la-presentacion>
          Al volver a «Por iniciar» se quita la fecha en que se presentó ({fecha(t.fecha_inicio)}).
        </p>
      )}

      <Campo
        etiqueta={observado ? 'Qué observó la entidad' : 'Nota'}
        htmlFor={`actualizar-nota-${t.id}`}
        requerido={observado}
        ayuda={
          observado
            ? 'Lo que pide subsanar y hasta cuándo.'
            : quedaLoObservado
              ? 'Aquí sigue lo que observó la entidad: si ya se subsanó, bórralo o cuenta cómo quedó.'
              : 'Opcional: lo que haga falta recordar.'
        }
        ayudaEnIcono={false}
      >
        <AreaTexto
          id={`actualizar-nota-${t.id}`}
          name="nota"
          required={observado}
          minLength={observado ? 5 : undefined}
          maxLength={1000}
          rows={3}
          defaultValue={t.nota ?? ''}
        />
      </Campo>
    </>
  )
}

/**
 * «Renovar ahora» (entrega 4): abre la renovación de un concluido que se
 * renueva sin esperar a la revisión diaria, también la del documento que ya
 * venció. El id de la renovación vive fuera de la ventana: tras «No llegó la
 * respuesta», volver a abrirla manda el mismo y la base no abre dos.
 */
export function RenovarTramite({ id, numero, vigenteHasta, vencido, leToca }: {
  id: string
  numero: string
  vigenteHasta: string | null
  /** Su documento ya venció. */
  vencido: boolean
  /** Venció y nadie decidió nada todavía: es lo que le toca a quien lo lleva. */
  leToca: boolean
}) {
  const [nuevo] = useState(() => crypto.randomUUID())
  return (
    <AccionDelTramite
      id={id}
      accion={renovarTramite}
      variante={leToca ? 'primario' : 'secundario'}
      marca="renovar"
      boton={
        <>
          <RefreshCw aria-hidden className="size-4" />
          Renovar ahora
        </>
      }
      titulo={`Renovar el trámite ${sinCorte(numero)}`}
      descripcion={
        vencido
          ? 'Se abre otro trámite del mismo tipo, «Por iniciar», enlazado a este y con fecha límite el día en que venció su documento: sale en «Vencidos» hasta que lo cierres con el documento nuevo.'
          : 'Se abre otro trámite del mismo tipo, «Por iniciar», enlazado a este y con fecha límite el día en que vence su documento. Si no lo abres, lo abre el sistema solo al llegar el primer día de aviso de su tipo.'
      }
      enviar="Abrir la renovación"
    >
      {() => (
        <>
          <input type="hidden" name="nuevo" value={nuevo} />
          <p className="text-sm text-texto">
            {vigenteHasta
              ? `Su documento ${vencido ? 'venció el' : 'vale hasta el'} ${fecha(vigenteHasta)}.`
              : 'Su documento ya no tiene fecha de vigencia.'}
          </p>
        </>
      )}
    </AccionDelTramite>
  )
}

/** Quien lleva el trámite pide anularlo, con su motivo; lo aprueba Gerencia. */
export function PedirAnulacion({ id, numero }: { id: string; numero: string }) {
  return (
    <AccionDelTramite
      id={id}
      accion={pedirAnulacion}
      variante="fantasma"
      envioPeligroso
      marca="pedir-anulacion"
      boton={
        <>
          <Ban aria-hidden className="size-4" />
          Pedir anulación
        </>
      }
      titulo={`Pedir la anulación del trámite ${sinCorte(numero)}`}
      descripcion="Para un trámite repetido, registrado por error o que ya no se hará. No se borra: Gerencia aprueba la anulación y queda con su motivo. Mientras espera ese visto, el trámite no se cambia."
      enviar="Pedir la anulación"
    >
      {() => (
        <Campo etiqueta="Por qué se anula" htmlFor={`pedir-anulacion-${id}`} requerido>
          <AreaTexto
            id={`pedir-anulacion-${id}`}
            name="motivo"
            required
            minLength={10}
            maxLength={500}
            rows={3}
            placeholder="Por ejemplo: es el mismo trámite que TR-0003-2026."
          />
        </Campo>
      )}
    </AccionDelTramite>
  )
}

/** Gerencia aprueba la anulación que pidió quien lleva el trámite. */
export function AprobarAnulacion({
  id,
  numero,
  motivo,
  pidio,
  pedido,
}: {
  id: string
  numero: string
  motivo: string | null
  pidio: string | null
  /** La hora del pedido que se muestra: la respuesta vale solo para ese. */
  pedido: string
}) {
  return (
    <AccionDelTramite
      id={id}
      accion={resolverAnulacion}
      variante="peligro"
      envioPeligroso
      marca="aprobar-anulacion"
      boton={
        <>
          <Check aria-hidden className="size-4" />
          Aprobar la anulación
        </>
      }
      titulo={`Anular el trámite ${sinCorte(numero)}`}
      descripcion="Queda anulado, con su motivo, quién lo pidió y tu visto. No se puede deshacer: un trámite anulado queda congelado como evidencia."
      enviar="Anular el trámite"
    >
      {() => (
        <>
          <input type="hidden" name="respuesta" value="aprobar" />
          <input type="hidden" name="pedido" value={pedido} />
          <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm">
            <p className="text-xs text-texto-suave">Motivo{pidio ? ` que dio ${pidio}` : ''}</p>
            <p className="mt-1 whitespace-pre-wrap text-texto">{motivo}</p>
          </div>
        </>
      )}
    </AccionDelTramite>
  )
}

/** Gerencia no aprueba la anulación: dice por qué y el trámite sigue como estaba. */
export function NoAprobarAnulacion({ id, numero, pedido }: { id: string; numero: string; pedido: string }) {
  return (
    <AccionDelTramite
      id={id}
      accion={resolverAnulacion}
      marca="no-aprobar-anulacion"
      boton={
        <>
          <X aria-hidden className="size-4" />
          No aprobar
        </>
      }
      titulo={`No anular el trámite ${sinCorte(numero)}`}
      descripcion="El trámite sigue como estaba y quien lo lleva puede continuarlo. Le llega tu motivo."
      enviar="No aprobar la anulación"
    >
      {() => (
        <>
          <input type="hidden" name="respuesta" value="rechazar" />
          <input type="hidden" name="pedido" value={pedido} />
          <Campo etiqueta="Por qué no se anula" htmlFor={`no-aprobar-${id}`} requerido>
            <AreaTexto
              id={`no-aprobar-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              rows={3}
              placeholder="Por ejemplo: el trámite sigue vigente; falta presentar el documento que observó la entidad."
            />
          </Campo>
        </>
      )}
    </AccionDelTramite>
  )
}
