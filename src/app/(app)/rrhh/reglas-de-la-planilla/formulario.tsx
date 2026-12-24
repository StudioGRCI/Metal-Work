'use client'

import { SlidersHorizontal } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { TituloConAyuda } from '@/components/estructura/titulo-con-ayuda'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import {
  AYUDA_DE_LAS_REGLAS,
  avisoDeReemplazo,
  DESCANSO_CON_FALTAS,
  JORNADA_HORAS,
  MES_INCOMPLETO,
  montoOrdinarias,
  type ReglasDeLaPlanilla,
} from '@/lib/dominio/planilla-diaria'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { fecha, moneda, porcentajeCorto } from '@/lib/format'

import { guardarReglasDeLaPlanilla } from './acciones'

const AVISO = 'reglas-de-la-planilla:aviso'
const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave has-[:disabled]:cursor-default'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/** Lo que dice que quedaron guardadas, en el renglón de estado del encabezado: el botón va en `acciones`. */
export function EstadoDeLasReglas() {
  const [aviso] = useEstadoCompartido<string | null>(AVISO, null)
  return (
    <p role="status" className={aviso ? 'text-sm text-exito' : 'sr-only'} data-aviso-reglas>
      {aviso}
    </p>
  )
}

/**
 * «Cambiar las reglas» y su ventana. Sale con las últimas guardadas, para
 * cambiar solo la que haga falta. El id llega del servidor con la página: un
 * reintento manda el mismo y la base no guarda otras.
 */
export function CambiarReglas({
  id,
  reglas,
  desde,
  guardadas,
  hoy,
  hasta,
  ultimoPagado,
  primeraVez,
}: {
  id: string
  reglas: Omit<ReglasDeLaPlanilla, 'rige_desde'>
  /** Desde qué día se propone que rijan. */
  desde: string
  /** Desde cuándo rigen las guardadas a las que les queda algún día. */
  guardadas: string[]
  hoy: string
  /** El día más lejano desde el que pueden regir. */
  hasta: string
  /** El último día que ya pagó una planilla: no pueden regir antes. */
  ultimoPagado: string | null
  /** Todavía no se guardó ninguna: el botón pide confirmarlas, no cambiarlas. */
  primeraVez: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [, setAviso] = useEstadoCompartido<string | null>(AVISO, null)
  const [recargo, setRecargo] = useState(String(reglas.recargo_descanso))
  const [rigen, setRigen] = useState(desde)
  const reemplazo = avisoDeReemplazo(rigen, guardadas, hoy)
  const ultima = guardadas.reduce((u, g) => (g > u ? g : u), '')
  // Corrige lo que la tarjeta muestra: se cierra con la pantalla ya al día.
  const { alEnviar, enviando, error } = useEnvio(
    guardarReglasDeLaPlanilla,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? 'Reglas guardadas.')
    },
    { corrige: true, siSeVa: { que: 'el cambio de las reglas de la planilla', enlace: 'Volver a las reglas de la planilla' } },
  )
  const texto = primeraVez ? 'Confirmar las reglas' : 'Cambiar las reglas'
  return (
    <>
      <Boton
        type="button"
        data-cambiar-reglas
        onClick={() => {
          setAviso(null)
          setRecargo(String(reglas.recargo_descanso))
          setRigen(desde)
          setAbierta(true)
        }}
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        {texto}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={texto}
        descripcion={`${
          ultima > hoy ? `Salen las que van a regir desde el ${fecha(ultima)}: cambia lo que haga falta. ` : 'Ponlas como te las confirme el contador. '
        }Lo que ya se envió a Tesorería no cambia.`}
        ancho="lg"
      >
        <form onSubmit={alEnviar} data-formulario-reglas>
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={enviando} className="mb-4 space-y-5">
            <Campo
              etiqueta="Recargo de las horas trabajadas en domingo o feriado (%)"
              htmlFor="reglas-recargo"
              requerido
              ayudaEnIcono
              ayuda={AYUDA_DE_LAS_REGLAS.recargo_descanso}
            >
              <Entrada
                id="reglas-recargo"
                name="recargo_descanso"
                type="number"
                inputMode="decimal"
                min={0}
                max={200}
                step={0.01}
                required
                value={recargo}
                onChange={(e) => setRecargo(e.target.value)}
                className="tabular sm:max-w-40"
              />
              <EjemploDelRecargo recargo={recargo} />
            </Campo>
            <Opciones
              nombre="descanso_con_faltas"
              titulo="Domingo o feriado de quien faltó algún día de esa semana"
              ayuda={AYUDA_DE_LAS_REGLAS.descanso_con_faltas}
              opciones={DESCANSO_CON_FALTAS}
              elegida={reglas.descanso_con_faltas}
            />
            <Opciones
              nombre="mes_incompleto"
              titulo="Mes de quien entra a mitad de mes"
              ayuda={AYUDA_DE_LAS_REGLAS.mes_incompleto}
              opciones={MES_INCOMPLETO}
              elegida={reglas.mes_incompleto}
            />
            <Campo
              etiqueta="Rigen desde"
              htmlFor="reglas-desde"
              requerido
              ayudaEnIcono={false}
              ayuda={
                ultimoPagado
                  ? `Las planillas enviadas ya pagan hasta el ${fecha(ultimoPagado)}: puede ser desde el día siguiente.`
                  : 'Lo trabajado antes de ese día se paga como hasta ahora.'
              }
            >
              <Entrada id="reglas-desde" name="rige_desde" type="date" min={minimo(ultimoPagado)} max={hasta} required value={rigen} onChange={(e) => setRigen(e.target.value)} className="tabular sm:max-w-48" />
              <p role="status" className={reemplazo ? 'text-xs text-texto' : 'sr-only'} data-reemplaza>
                {reemplazo}
              </p>
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Guardar" />
        </form>
      </Ventana>
    </>
  )
}

/** El día siguiente al último pagado: antes de ese, la base no las acepta. */
function minimo(ultimoPagado: string | null): string | undefined {
  if (!ultimoPagado) return undefined
  return new Date(Date.parse(`${ultimoPagado}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

/** Lo que cambia con el número que se está escribiendo, en soles. */
function EjemploDelRecargo({ recargo }: { recargo: string }) {
  const n = Number(recargo.replace(',', '.'))
  const vale = recargo.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 200
  return (
    <p aria-live="polite" className="text-xs text-texto-suave" data-ejemplo-recargo>
      {vale ? <Ejemplo recargo={n} /> : 'De 0 % (sin recargo) a 200 %.'}
    </p>
  )
}

/** Un domingo trabajado con una hora de S/ 10.00: la misma cuenta en la tarjeta y en el formulario. */
export function Ejemplo({ recargo }: { recargo: number }): ReactNode {
  const descanso = montoOrdinarias(10, JORNADA_HORAS)
  const trabajo = montoOrdinarias(10, JORNADA_HORAS, recargo)
  return (
    <>
      Trabajó 8 horas un domingo, a <span className="tabular whitespace-nowrap">{moneda(10)}</span> la hora: cobra{' '}
      <span className="tabular whitespace-nowrap">{moneda(trabajo)}</span>
      {recargo > 0 && ` (${porcentajeCorto(recargo)} más)`} y los <span className="tabular whitespace-nowrap">{moneda(descanso)}</span> de su domingo.
    </>
  )
}

function Opciones<T extends string>({
  nombre,
  titulo,
  ayuda,
  opciones,
  elegida,
}: {
  nombre: string
  titulo: string
  ayuda: string
  opciones: Record<T, { etiqueta: string; ejemplo: string }>
  elegida: T
}) {
  const id = useId()
  return (
    <div role="radiogroup" aria-labelledby={id} className="space-y-1.5">
      <div>
        <TituloConAyuda ayuda={ayuda} nombre={titulo} claseAyuda="text-xs">
          <p id={id} className="text-xs font-medium text-texto-suave">
            {titulo}
            <span className="ml-0.5 text-peligro">*</span>
          </p>
        </TituloConAyuda>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(opciones) as T[]).map((valor) => (
          <label key={valor} className={OPCION}>
            <input type="radio" name={nombre} value={valor} required defaultChecked={valor === elegida} className={RADIO} />
            <span>
              <span className="font-medium">{opciones[valor].etiqueta}</span>
              <span className="block text-xs text-texto-suave">{opciones[valor].ejemplo}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}
