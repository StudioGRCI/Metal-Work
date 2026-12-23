'use client'

import { Ban, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { FRECUENCIAS, type Frecuencia, type Tramo, diasEntre, hastaLoYaCubierto, loQueCruza, tramoSugerido } from '@/lib/dominio/pagos-oficina'
import { aplicarDescuentos } from '@/lib/dominio/planilla-diaria'
import { useEnvio } from '@/lib/envio'
import { fecha, moneda } from '@/lib/format'

import { anularPagoOficina, registrarPagoOficina } from './acciones'

/**
 * `inicio`: su primer día sin pago en el mes, con el que se llena «Desde» al
 * elegirla. `descuentos`: lo que tiene por restar (o devolver, en negativo)
 * hasta hoy, en el orden en que la base lo aplica; `fecha` es el mes de las
 * tardanzas (su día 1) o el día del permiso. `deTaller`: de qué día a qué día de este
 * mes fue del taller. `sinHoras`: los de en medio en que nadie le paga nada: faltó, o
 * estuvo en la oficina y falta registrarlo. `enElTaller`: sus días de taller de cualquier
 * mes, sin esos, y `pagados`, los de otro pago del mes: el tramo sugerido no los cruza.
 * `conRecibo`: cobra con recibo por honorarios: aquí se registra solo para el costeo y no
 * se le resta nada.
 */
type TramoDelTaller = Tramo & { por_enviar: boolean; con_recibo: boolean }
export type PersonaOficina = {
  id: string
  nombre: string
  cargo: string | null
  inicio: string
  deTaller: TramoDelTaller[]
  sinHoras: Tramo[]
  enElTaller: TramoDelTaller[]
  pagados: Tramo[]
  conRecibo: boolean
  descuentos: { fecha: string; monto: number; detalle: string }[]
}

/** «Registrar pago»: lo que se le pagó a una persona de la oficina y qué días paga. */
export function RegistrarPago({ personal, inicio }: { personal: PersonaOficina[]; inicio: string }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  return (
    <>
      {/* Botón y avisos en columna: un texto suelto en las acciones del encabezado lo ensancha y mueve el botón. */}
      <div className="flex flex-col items-end gap-1">
        <Boton
          type="button"
          onClick={() => {
            setAviso(null)
            setVez((v) => v + 1)
            setAbierta(true)
          }}
          disabled={personal.length === 0}
        >
          <Wallet aria-hidden className="size-4" />
          Registrar pago
        </Boton>
        {personal.length === 0 && (
          <p className="max-w-xs text-right text-xs text-texto-suave">
            No hay nadie de planilla administrativa a quien pagarle: elige su planilla en su ficha de Personal.
          </p>
        )}
        {aviso && (
          <p role="status" className="max-w-xs text-right text-sm text-exito">
            {aviso}
          </p>
        )}
      </div>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Pago a una persona de la oficina"
        descripcion="Su sueldo de esos días, con sueldo, asignación y bonos, antes de descuentos. Entra al costeo de cada mes por los días que caen en él."
        ancho="lg"
      >
        <FormularioPago
          key={vez}
          personal={personal}
          inicio={inicio}
          alCancelar={() => setAbierta(false)}
          alTerminar={(mensaje) => {
            setAbierta(false)
            setAviso(mensaje)
          }}
        />
      </Ventana>
    </>
  )
}

/** «del 02/11/2026 al 15/11/2026 y el 22/11/2026». */
function tramosEnTexto(tramos: Tramo[]): string {
  const textos = tramos.map((x) => (x.desde === x.hasta ? `el ${fecha(x.desde)}` : `del ${fecha(x.desde)} al ${fecha(x.hasta)}`))
  return textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}` : (textos[0] ?? '')
}

const cuantosDias = (tramos: Tramo[]) => tramos.reduce((n, x) => n + diasEntre(x.desde, x.hasta), 0)

/**
 * Lo que hay que mirar si el pago incluye días que trabajó en el taller. La base solo
 * rechaza los que ya salieron en una planilla diaria: los que esperan pasarían a este pago.
 */
function avisoDelTaller(cruza: TramoDelTaller[]): string | null {
  if (cruza.length === 0) return null
  const uno = cuantosDias(cruza) === 1
  const cuales = `Este pago incluye ${tramosEnTexto(cruza)}, de cuando trabajó en el taller`
  const esperan = cruza.some((x) => x.por_enviar)
  const suRecibo = cruza.some((x) => x.con_recibo)
  if (suRecibo && !esperan) return `${cuales}: ${uno ? 'ese día no va' : 'esos días no van'} en este registro.`
  // Del tramo se sabe que algo espera envío o que algo lo pagó un recibo, no qué día: la frase vale para todos.
  const quien = `${uno ? 'ese día lo' : 'esos días los'} paga la planilla diaria${suRecibo ? ` o ya ${uno ? 'lo' : 'los'} pagó su recibo` : ''}, no la oficina.`
  return `${cuales}: ${quien}${esperan ? ` Si ${uno ? 'lo' : 'los'} registras aquí, lo que falte enviar ya no saldrá en la planilla.` : ''}`
}

function FormularioPago({
  personal,
  inicio,
  alCancelar,
  alTerminar,
}: {
  personal: PersonaOficina[]
  inicio: string
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  // Decidido aquí: un reintento manda el mismo id y la base no lo duplica.
  const [id] = useState(() => crypto.randomUUID())
  const [frecuencia, setFrecuencia] = useState<Frecuencia>('QUINCENA')
  const [desde, setDesde] = useState(inicio)
  const [hasta, setHasta] = useState(() => tramoSugerido('QUINCENA', inicio) ?? inicio)
  const [personaId, setPersonaId] = useState('')
  const [monto, setMonto] = useState('')
  const { alEnviar, enviando, error } = useEnvio(registrarPagoOficina, (r) => alTerminar(r.mensaje ?? 'Pago registrado.'))
  const dias = desde && hasta ? diasEntre(desde, hasta) : 0
  // Lo mismo que va a restar la base: lo que hay hasta el último día que paga.
  const elegida = personal.find((p) => p.id === personaId)
  const descuentos = (elegida?.descuentos ?? []).filter((d) => hasta && d.fecha <= hasta)
  const sueldo = Number(monto.replace(/[\s,]/g, ''))
  const vista = descuentos.length > 0 && sueldo > 0 ? aplicarDescuentos(sueldo, descuentos) : null

  function cambiarTramo(f: Frecuencia, d: string, persona = elegida) {
    setFrecuencia(f)
    setDesde(d)
    const sugerido = tramoSugerido(f, d)
    if (sugerido) setHasta(hastaLoYaCubierto(d, sugerido, persona ? [...persona.pagados, ...persona.enElTaller] : []))
  }
  const pisaElTaller = avisoDelTaller(
    elegida && dias > 0 ? elegida.enElTaller.flatMap((x) => loQueCruza(desde, hasta, [x]).map((t) => ({ ...x, ...t }))) : [],
  )
  // El tramo que un recibo pagó en parte y del que algo espera envío va con la planilla: es lo que hay que hacer.
  const porLaPlanilla = (elegida?.deTaller ?? []).filter((x) => !x.con_recibo || x.por_enviar)
  const porSuRecibo = (elegida?.deTaller ?? []).filter((x) => x.con_recibo && !x.por_enviar)

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Persona" htmlFor={`pago-persona-${id}`} requerido>
        <Seleccion
          id={`pago-persona-${id}`}
          name="trabajador_id"
          required
          defaultValue=""
          onChange={(e) => {
            const persona = personal.find((p) => p.id === e.target.value)
            setPersonaId(e.target.value)
            if (persona) cambiarTramo(frecuencia, persona.inicio, persona)
          }}
        >
          <option value="" disabled>
            Elige a quién se le pagó
          </option>
          {personal.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.cargo ? ` · ${p.cargo}` : ''}
            </option>
          ))}
        </Seleccion>
      </Campo>
      {elegida && (elegida.conRecibo || elegida.deTaller.length > 0) && (
        <div className="space-y-1 rounded-lg border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto" data-como-cobra>
          {elegida.conRecibo && (
            <p>
              Cobra con recibo por honorarios: Tesorería le paga su recibo. Este registro es solo para el costeo de las unidades: no se le resta ni se le
              devuelve nada.
            </p>
          )}
          {porSuRecibo.length > 0 && (
            <p>
              Fue del taller {tramosEnTexto(porSuRecibo)}: {cuantosDias(porSuRecibo) === 1 ? 'ese día no va' : 'esos días no van'} en este registro.
            </p>
          )}
          {porLaPlanilla.length > 0 && (
            <p>
              La planilla diaria le paga {cuantosDias(porLaPlanilla) === 1 ? 'el día' : 'los días'} que trabajó en el taller, {tramosEnTexto(porLaPlanilla)}
              {porLaPlanilla.some((x) => x.con_recibo) && ', menos los que pagó su recibo'}: {cuantosDias(porLaPlanilla) === 1 ? 'no va' : 'no van'} en este pago.
              {porLaPlanilla.some((x) => x.por_enviar) && (
                <>
                  {' '}
                  {cuantosDias(porLaPlanilla) === 1 ? 'Todavía espera que lo envíes en' : 'Algunos todavía esperan que los envíes en'}{' '}
                  <Link href="/planilla-diaria" className="font-medium text-acento underline underline-offset-2">
                    Planilla diaria
                  </Link>
                  .
                </>
              )}
            </p>
          )}
          {elegida.sinHoras.length > 0 && (
            <p data-sin-horas>
              No tiene horas en el taller {tramosEnTexto(elegida.sinHoras)}, y nadie se {cuantosDias(elegida.sinHoras) === 1 ? 'lo' : 'los'} paga: si estuvo en
              la oficina, {cuantosDias(elegida.sinHoras) === 1 ? 'regístralo' : 'regístralos'} aparte{elegida.sinHoras.length > 1 && ', un pago por cada tramo'}.
            </p>
          )}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo etiqueta="Cada cuánto se le paga" htmlFor={`pago-frecuencia-${id}`} ayuda="Llena el último día; puedes cambiarlo.">
          <Seleccion
            id={`pago-frecuencia-${id}`}
            value={frecuencia}
            onChange={(e) => cambiarTramo(e.target.value as Frecuencia, desde)}
          >
            {Object.entries(FRECUENCIAS).map(([valor, etiqueta]) => (
              <option key={valor} value={valor}>
                {etiqueta}
              </option>
            ))}
          </Seleccion>
        </Campo>
        <Campo etiqueta="Desde" htmlFor={`pago-desde-${id}`} requerido>
          <Entrada
            id={`pago-desde-${id}`}
            name="desde"
            type="date"
            required
            value={desde}
            onChange={(e) => cambiarTramo(frecuencia, e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Hasta" htmlFor={`pago-hasta-${id}`} requerido ayuda={dias > 0 ? `${dias} ${dias === 1 ? 'día' : 'días'}` : undefined}>
          <Entrada
            id={`pago-hasta-${id}`}
            name="hasta"
            type="date"
            required
            min={desde}
            value={hasta}
            onChange={(e) => {
              setFrecuencia('OTRO')
              setHasta(e.target.value)
            }}
          />
        </Campo>
      </div>
      {/* Siempre puesta: la que nace ya con su texto no se anuncia. */}
      <p
        role="status"
        className={pisaElTaller ? 'rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto' : 'sr-only'}
        data-pisa-el-taller
      >
        {pisaElTaller}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          etiqueta="Su sueldo de esos días, antes de descuentos (S/)"
          htmlFor={`pago-monto-${id}`}
          requerido
          ayuda={elegida?.conRecibo ? 'Lo que cuesta su trabajo de esos días.' : 'Las tardanzas y los permisos se restan solos.'}
          ayudaEnIcono={false}
        >
          <Entrada
            id={`pago-monto-${id}`}
            name="monto"
            type="number"
            required
            min={0.01}
            max={100000}
            step={0.01}
            inputMode="decimal"
            className="tabular"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Aportes de la empresa (S/)" htmlFor={`pago-aportes-${id}`} ayuda="EsSalud y otros por ese pago. También es costo.">
          <Entrada id={`pago-aportes-${id}`} name="aportes" type="number" min={0} max={100000} step={0.01} inputMode="decimal" defaultValue="0" className="tabular" />
        </Campo>
      </div>
      {descuentos.length > 0 && (
        <div className="rounded-lg border border-borde bg-superficie-2 px-3 py-2 text-sm" data-vista-descuentos>
          <p className="font-medium text-texto">Lo que el pago le resta o devuelve</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {descuentos.map((d, i) => {
              const aplica = vista ? vista.aplicados[i] : d.monto
              return (
                <li key={`${d.fecha}-${i}`} className={aplica === 0 ? 'text-texto-suave' : d.monto > 0 ? 'text-peligro' : 'text-exito'}>
                  {aplica !== 0 && (
                    <>
                      <span className="tabular whitespace-nowrap">
                        {d.monto > 0 ? '− ' : '+ '}
                        {moneda(Math.abs(aplica))}
                      </span>{' '}
                      ·{' '}
                    </>
                  )}
                  {d.detalle}
                  {vista && d.monto > 0 && aplica < d.monto && (
                    <span className="text-texto-suave">
                      {' '}
                      (<span className="tabular whitespace-nowrap">{moneda(d.monto - aplica)}</span> quedan para el siguiente pago)
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          {vista && (
            <p className="mt-1 text-texto">
              Se le paga <span className="tabular whitespace-nowrap font-semibold">{moneda(vista.neto)}</span>
              {vista.neto === 0 && (
                <span className="block text-xs text-texto-suave">
                  Los descuentos se llevan todo el sueldo de esos días: lo que no alcanzó queda para el siguiente pago. Un pago nunca queda en negativo.
                </span>
              )}
            </p>
          )}
        </div>
      )}
      <Campo etiqueta="Nota" htmlFor={`pago-nota-${id}`}>
        <Entrada id={`pago-nota-${id}`} name="nota" maxLength={200} placeholder="Por ejemplo: incluye un bono por cierre de mes." />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Registrar" />
    </form>
  )
}

/** Anular un pago mal registrado: queda tachado, con su motivo, y sale del costeo. */
export function AnularPago({ id, descripcion }: { id: string; descripcion: string }) {
  const [abierta, setAbierta] = useState(false)
  const envio = useEnvio(anularPagoOficina, () => setAbierta(false))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" aria-label={`Anular ${descripcion}`} onClick={() => setAbierta(true)}>
        <Ban aria-hidden className="size-4" />
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular este pago"
        descripcion={`${descripcion}. No se borra: queda con su motivo y deja de sumar al costeo.`}
        ancho="sm"
      >
        <form onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-${id}`} requerido>
            <AreaTexto
              id={`anular-pago-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              rows={3}
              placeholder="Por ejemplo: se registró con el monto de otra persona."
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
