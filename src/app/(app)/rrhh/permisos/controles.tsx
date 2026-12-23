'use client'

import { Ban, CalendarPlus, Flag, MinusCircle, PiggyBank } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { Ventana } from '@/components/ui/ventana'
import { TIPOS_REPORTE_PERMISO, TIPO_OBSERVACION } from '@/lib/dominio/rrhh'
import { deLaFila, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { moneda } from '@/lib/format'

import { anularPermiso, descontarPermiso, justificarPermiso, registrarPermiso, reportarPermiso } from './acciones'

type Persona = { id: string; nombre: string; cargo: string | null }

/** «3,5» para los campos y los textos de horas. */
function horasEnTexto(horas: number): string {
  return horas.toLocaleString('es-PE', { maximumFractionDigits: 2 })
}

/**
 * El botón «Registrar permiso» y su ventana. El id vive aquí, fuera del
 * formulario que se rehace al abrir (`useIdDelEnvio`): tras «No llegó la
 * respuesta», cancelar y volver a abrir lleva el mismo, y la base dice si ya
 * quedó en vez de registrar dos veces o dar por guardado lo cambiado.
 */
export function RegistrarPermiso({ personal, hoy }: { personal: Persona[]; hoy: string }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  const envio = useIdDelEnvio('permiso_personal')
  return (
    <>
      <Boton
        type="button"
        onClick={() => {
          setAviso(null)
          envio.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-registrar-permiso
      >
        <CalendarPlus aria-hidden className="size-4" />
        Registrar permiso
      </Boton>
      {aviso && (
        <p role="status" className="basis-full text-sm text-exito">
          {aviso}
        </p>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Registrar permiso"
        descripcion="Quién lo pidió, qué día y cuántas horas. Después se justifica con sus horas extras reservadas."
        ancho="md"
      >
        <EnvioAnterior texto={envio.anterior} />
        {envio.id && (
          <FormularioPermiso
            key={vez}
            envio={envio}
            personal={personal}
            hoy={hoy}
            alCancelar={() => setAbierta(false)}
            alTerminar={(mensaje) => {
              setAbierta(false)
              setAviso(mensaje)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioPermiso({
  envio,
  personal,
  hoy,
  alCancelar,
  alTerminar,
}: {
  envio: ReturnType<typeof useIdDelEnvio>
  personal: Persona[]
  hoy: string
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const id = envio.id ?? ''
  const [persona, setPersona] = useState('')
  const { alEnviar, enviando, error } = useEnvio(
    (previo: unknown, datos: FormData) => {
      envio.salio()
      return registrarPermiso(previo, datos)
    },
    (r) => {
      envio.otro()
      alTerminar(r.mensaje ?? 'Permiso registrado.')
    },
    { alYaEntrar: envio.otro },
  )
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Persona" htmlFor={`permiso-persona-${id}`} requerido>
        <SeleccionBuscable
          id={`permiso-persona-${id}`}
          name="trabajador_id"
          valor={persona}
          onChange={setPersona}
          requerido
          marcador="Elige a la persona"
          marcadorBusqueda="Nombre o cargo…"
          opciones={personal.map((p) => ({ valor: p.id, etiqueta: p.nombre, detalle: p.cargo ?? 'Sin cargo' }))}
        />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Día del permiso" htmlFor={`permiso-fecha-${id}`} requerido>
          <Entrada id={`permiso-fecha-${id}`} name="fecha" type="date" required defaultValue={hoy} />
        </Campo>
        <Campo etiqueta="Horas que pidió" htmlFor={`permiso-horas-${id}`} requerido ayuda="Hasta 8 por día. Varios días: uno por día.">
          <Entrada
            id={`permiso-horas-${id}`}
            name="horas"
            type="number"
            inputMode="decimal"
            min={0.25}
            max={8}
            step={0.25}
            required
            className="tabular"
          />
        </Campo>
      </div>
      <Campo etiqueta="Para qué" htmlFor={`permiso-motivo-${id}`} requerido>
        <AreaTexto
          id={`permiso-motivo-${id}`}
          name="motivo"
          required
          minLength={10}
          maxLength={300}
          rows={3}
          placeholder="Por ejemplo: cita médica en EsSalud, sale a las 10 y vuelve a la 1."
        />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Registrar" />
    </form>
  )
}

/**
 * Justificar el permiso con las horas extras reservadas: propone lo que el
 * saldo alcanza a cubrir de lo que falta, y se puede bajar.
 */
export function JustificarPermiso({
  permisoId,
  nombre,
  dia,
  porJustificar,
  saldo,
}: {
  permisoId: string
  nombre: string
  dia: string
  porJustificar: number
  saldo: number
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  // El id sigue hasta saber cómo terminó, también tras recargar (`useIdDelEnvio`).
  const envio = useIdDelEnvio('uso_saldo', undefined, `justificar:${permisoId}`)
  const tope = Math.min(porJustificar, saldo)
  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        onClick={() => {
          envio.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-justificar={permisoId}
      >
        <PiggyBank aria-hidden className="size-4" />
        Justificar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Justificar el permiso de ${nombre}`}
        descripcion={`Le faltan ${horasEnTexto(porJustificar)} h y tiene ${horasEnTexto(saldo)} h extras reservadas. Lo que justifiques sale de su saldo.`}
        ancho="sm"
      >
        <EnvioAnterior texto={envio.anterior} />
        {envio.id && <FormularioJustificar key={vez} envio={envio} permisoId={permisoId} deQuien={`${nombre} del ${dia}`} tope={tope} alTerminar={() => setAbierta(false)} />}
      </Ventana>
    </>
  )
}

function FormularioJustificar({
  envio,
  permisoId,
  deQuien,
  tope,
  alTerminar,
}: {
  envio: ReturnType<typeof useIdDelEnvio>
  permisoId: string
  deQuien: string
  tope: number
  alTerminar: () => void
}) {
  const id = envio.id ?? ''
  const { alEnviar, enviando, error } = useEnvio(
    (previo: unknown, datos: FormData) => {
      envio.salio()
      return justificarPermiso(previo, datos)
    },
    () => {
      envio.otro()
      alTerminar()
    },
    { alYaEntrar: envio.otro, ...deLaFila(permisoId, `la justificación del permiso de ${deQuien}`) },
  )
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="permiso_id" value={permisoId} />
      <Campo etiqueta="Horas que se justifican" htmlFor={`justificar-horas-${id}`} requerido>
        <Entrada
          id={`justificar-horas-${id}`}
          name="horas"
          type="number"
          inputMode="decimal"
          min={0.25}
          max={tope}
          step={0.25}
          required
          defaultValue={tope}
          className="tabular"
        />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alTerminar} texto="Justificar con horas extras" />
    </form>
  )
}

/**
 * Descontar lo que falta justificar: en taller esas horas no se pagan, en la
 * oficina se restan de su próximo pago. Se confirma en una ventana.
 */
export function DescontarPermiso({
  permisoId,
  nombre,
  dia,
  horas,
  porJustificar,
  justificadas,
  descontadas,
  horasReporte,
  valorHora,
  oficina,
  delTaller,
  conRecibo,
}: {
  permisoId: string
  nombre: string
  dia: string
  /** Las horas del permiso. */
  horas: number
  porJustificar: number
  justificadas: number
  descontadas: number
  /** Las horas que el supervisor le puso ese día; `null` si todavía no hay reporte. */
  horasReporte: number | null
  /** La hora de su remuneración; `null` para quien no ve el sueldo o sin remuneración. */
  valorHora: number | null
  oficina: boolean
  /** Ese día cuenta con las horas de su reporte. Lo dice la base: hoy puede ser de la oficina, o haberle pagado ese día la oficina. */
  delTaller: boolean
  /** Ese día lo paga un recibo por honorarios: ningún pago se lo resta. */
  conRecibo: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const descripcion = conRecibo
    ? queRestaConRecibo(porJustificar, dia, valorHora)
    : delTaller
      ? queRestaElTaller({ horas, porJustificar, justificadas, descontadas, horasReporte, valorHora, dia, pago: oficina ? 'su próximo pago' : 'la próxima planilla diaria' })
      : queRestaLaOficina(porJustificar, dia, valorHora, oficina ? 'su próximo pago' : 'la próxima planilla diaria')
  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-descontar={permisoId}
      >
        <MinusCircle aria-hidden className="size-4" />
        Descontar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Descontar el permiso de ${nombre}`}
        descripcion={descripcion}
        ancho="sm"
      >
        <FormularioDescontar key={vez} permisoId={permisoId} deQuien={`${nombre} del ${dia}`} conRecibo={conRecibo} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

/** «S/ 37.50 (3 h a S/ 12.50 la hora)», o nada sin el valor de la hora. */
function enSoles(horas: number, valorHora: number | null): string {
  if (valorHora === null) return ''
  return ` ${moneda(Math.round(horas * valorHora * 100) / 100)} (${horasEnTexto(horas)} h a ${moneda(valorHora)} la hora)`
}

/** Cobra con recibo por honorarios: el permiso queda descontado, pero ningún pago se lo resta solo. */
function queRestaConRecibo(porJustificar: number, dia: string, valorHora: number | null): string {
  const valen = valorHora === null ? '' : `, que valen${enSoles(porJustificar, valorHora)}`
  return `Cobra con recibo por honorarios: ningún pago le resta las ${horasEnTexto(porJustificar)} h del ${dia} que faltan justificar${valen}. El permiso queda como descontado.`
}

/** El día que paga la oficina va en el sueldo: lo descontado se resta entero del próximo pago. */
function queRestaLaOficina(porJustificar: number, dia: string, valorHora: number | null, pago: string): string {
  const cuanto = enSoles(porJustificar, valorHora)
  return cuanto
    ? `Las ${horasEnTexto(porJustificar)} h del ${dia} que faltan justificar se restan de ${pago}:${cuanto}.`
    : `Las ${horasEnTexto(porJustificar)} h del ${dia} que faltan justificar se restan de ${pago}, a su remuneración entre 240.`
}

/**
 * En taller se le paga por las horas del reporte. La misma cuenta que la base
 * (`descuentos_pendientes`): el reporte le pone a lo más 8 h ordinarias; las del
 * permiso que no caben con ellas en la jornada son las que el reporte contó como
 * trabajadas, y de esas se resta lo descontado que no se justificó.
 */
function queRestaElTaller({
  horas,
  porJustificar,
  justificadas,
  descontadas,
  horasReporte,
  valorHora,
  dia,
  pago,
}: {
  horas: number
  porJustificar: number
  justificadas: number
  descontadas: number
  horasReporte: number | null
  valorHora: number | null
  dia: string
  /** Quién se lo resta: la planilla diaria, o su pago si ya pasó a la oficina. */
  pago: string
}): string {
  const deLasHoras = `Las ${horasEnTexto(porJustificar)} h del ${dia} que faltan justificar no se pagan`
  if (horasReporte === null) {
    return `${deLasHoras}: si el reporte de ese día se las cuenta como trabajadas, ${pago} se las resta.`
  }
  const solape = Math.max(Math.min(horasReporte, 8) + horas - 8, 0)
  const restable = (d: number) => Math.max(Math.min(d, solape - justificadas), 0)
  const nuevas = restable(descontadas + porJustificar) - restable(descontadas)
  if (nuevas <= 0) {
    return `${deLasHoras}. El reporte de ese día no se las cuenta como trabajadas, así que no hay nada que restar.`
  }
  return `${deLasHoras}. El reporte de ese día le cuenta ${horasEnTexto(nuevas)} h de ellas como trabajadas: ${pago} se las resta${enSoles(nuevas, valorHora) ? `,${enSoles(nuevas, valorHora)}` : ''}.`
}

function FormularioDescontar({ permisoId, deQuien, conRecibo, alTerminar }: { permisoId: string; deQuien: string; conRecibo: boolean; alTerminar: () => void }) {
  const [id] = useState(() => crypto.randomUUID())
  const { alEnviar, enviando, error } = useEnvio(descontarPermiso, alTerminar, deLaFila(permisoId, `el descuento del permiso de ${deQuien}`))
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="permiso_id" value={permisoId} />
      <p className="text-sm text-texto-suave">
        Ya descontado, no se justifica con horas extras. Si fue un error, se anula el permiso y se vuelve a registrar
        {conRecibo ? '.' : ': lo restado se devuelve en el pago siguiente.'}
      </p>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Boton type="button" variante="contorno" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton type="submit" cargando={enviando}>
          Descontar
        </Boton>
      </div>
    </form>
  )
}

/** Reportar el permiso sin justificar: queda en sus observaciones, como observación o amonestación. */
export function ReportarPermiso({ permisoId, nombre, dia }: { permisoId: string; nombre: string; dia: string }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-reportar={permisoId}
      >
        <Flag aria-hidden className="size-4" />
        Reportar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Reportar el permiso de ${nombre}`}
        descripcion={`El permiso del ${dia} queda en sus observaciones como «Permiso sin justificar», y se avisa a quienes revisan la asistencia del personal.`}
        ancho="sm"
      >
        <FormularioReportar key={vez} permisoId={permisoId} deQuien={`${nombre} del ${dia}`} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

function FormularioReportar({ permisoId, deQuien, alTerminar }: { permisoId: string; deQuien: string; alTerminar: () => void }) {
  const [id] = useState(() => crypto.randomUUID())
  const { alEnviar, enviando, error } = useEnvio(reportarPermiso, alTerminar, deLaFila(permisoId, `el reporte del permiso de ${deQuien}`))
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="permiso_id" value={permisoId} />
      <Campo etiqueta="Cómo queda" htmlFor={`reportar-tipo-${id}`} requerido>
        <Seleccion id={`reportar-tipo-${id}`} name="tipo" required defaultValue="OBSERVACION">
          {TIPOS_REPORTE_PERMISO.map((t) => (
            <option key={t} value={t}>
              {TIPO_OBSERVACION[t].etiqueta}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <Campo etiqueta="Nota" htmlFor={`reportar-nota-${id}`} ayuda="Opcional: lo que conversaron o por qué no lo justificó.">
        <AreaTexto id={`reportar-nota-${id}`} name="nota" minLength={2} maxLength={500} rows={3} />
      </Campo>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Boton type="button" variante="contorno" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton type="submit" cargando={enviando}>
          Reportar
        </Boton>
      </div>
    </form>
  )
}

/** Anular un permiso con su motivo: lo justificado vuelve a su saldo. `emiteRecibos`: lo que se le devuelve va en su próximo recibo. */
export function AnularPermiso({ id, descripcion, emiteRecibos }: { id: string; descripcion: string; emiteRecibos: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const envio = useEnvio(anularPermiso, () => setAbierta(false), deLaFila(id, `la anulación de «${descripcion}»`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" aria-label={`Anular ${descripcion}`} onClick={() => setAbierta(true)} data-anular-permiso={id}>
        <Ban aria-hidden className="size-4" />
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular este permiso"
        descripcion={`${descripcion}. No se borra: queda con su motivo; lo que ya se justificó vuelve a su saldo de horas extras, lo descontado ${emiteRecibos ? 'se le suma a su recibo por honorarios' : 'se devuelve en su próximo pago'} y su reporte se anula.`}
        ancho="sm"
      >
        <form onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-permiso-${id}`} requerido>
            <AreaTexto
              id={`anular-permiso-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              rows={3}
              placeholder="Por ejemplo: al final no salió, se quedó a trabajar."
            />
          </Campo>
          {envio.error && (
            <p role="alert" className="text-sm text-peligro">
              {envio.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={envio.enviando}>
              Anular
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
