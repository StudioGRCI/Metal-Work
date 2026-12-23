'use client'

import { ExternalLink, Landmark } from 'lucide-react'
import { useState } from 'react'

import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import {
  anotadosQuePuedenSer,
  detalleDeLoAnotado,
  ES_OTRO,
  NO_SE_LEYO_LO_ANOTADO,
  nombreMoneda,
  preguntaDeLoAnotado,
  type AnotadoAMano,
  type CuentaParaPagar,
  type TipoDeLaCaja,
} from '@/lib/dominio/caja'
import { fecha, type CodigoMoneda } from '@/lib/format'

/** «este pago», «este cobro», «esta devolución». */
const ESTE: Record<TipoDeLaCaja, string> = { pago: 'este pago', cobro: 'este cobro', devolucion: 'esta devolución' }
/** «el pago», «el cobro», «la devolución». */
const EL: Record<TipoDeLaCaja, string> = { pago: 'el pago', cobro: 'el cobro', devolucion: 'la devolución' }

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'
/** Cuántos de los iguales se ven de entrada: el resto se pide, o una comisión que se repite llenaría la ventana. */
const A_LA_VISTA = 3

/**
 * La cuenta de la caja de la que salió un pago o a la que entró un cobro o la
 * devolución de un proveedor (migraciones 20261019100000 y 20261020210000): al
 * registrarlo, la caja diaria se mueve sola.
 * Si la cuenta es de otra moneda que el documento, pide además lo que salió o
 * entró en ella, como dice el estado de cuenta. Va dentro de la rejilla de dos
 * columnas del formulario, y la cuenta ocupa las dos.
 *
 * Con una sola cuenta activa la deja elegida; con varias no elige ninguna:
 * una cuenta puesta por omisión es la que se queda sin cambiar cuando era otra.
 * Debajo dice solo lo que pasa con el día elegido: si es de antes de que la
 * cuenta lleve la caja, o si ese día ya está cerrado.
 *
 * Y si Tesorería ya anotó a mano ese mismo dinero, lo pregunta (migración
 * 20270104200000): «Es este que ya anoté» lo toma y la caja no lo suma otra vez,
 * también con su día cerrado. Con uno igual hay que contestar; con uno más
 * grande ese día (un solo depósito por varias facturas), se ofrece plegado.
 */
export function CuentaDeLaCaja({
  cuentas,
  monedaDocumento,
  tipo,
  dia,
  monto,
  prefijo,
}: {
  cuentas: CuentaParaPagar[]
  monedaDocumento: CodigoMoneda
  tipo: TipoDeLaCaja
  /** El día del pago, del cobro o de la devolución que tiene escrito el formulario. */
  dia: string
  /** Lo que se está pagando, cobrando o devolviendo, en la moneda del documento: con eso se busca lo ya anotado a mano. */
  monto: string | number
  /** Para los id de los campos: puede haber varios formularios en la misma pantalla. */
  prefijo: string
}) {
  const [elegida, setElegida] = useState(cuentas.length === 1 ? cuentas[0].id : '')
  const cuenta = cuentas.find((c) => c.id === elegida)
  const otraMoneda = !!cuenta && cuenta.moneda !== monedaDocumento
  const [enLaCuenta, setEnLaCuenta] = useState('')
  // El cobro y la devolución entran a la cuenta; el pago sale.
  const entra = tipo !== 'pago'
  const id = (nombre: string) => `${nombre}-${prefijo}`

  const antesDelInicio = !!cuenta && !!dia && dia < cuenta.fecha_inicio
  const diaCerrado = !!cuenta && !!dia && !antesDelInicio && !!cuenta.cerrada_hasta && dia <= cuenta.cerrada_hasta
  const ayuda = antesDelInicio
    ? `La cuenta lleva la caja desde el ${fecha(cuenta.fecha_inicio)}: ${ESTE[tipo]} se registra sin moverla, porque ya está en su saldo inicial.`
    : tipo === 'cobro'
      ? 'De la caja diaria: el ingreso entra solo, el día del cobro.'
      : tipo === 'devolucion'
        ? 'De la caja diaria: el ingreso entra solo, el día en que entró la devolución.'
        : 'De la caja diaria: el egreso sale solo, el día del pago.'
  // De antes de su inicio la caja no se mueve: no hay nada que contar dos veces.
  const { iguales, parte } =
    cuenta && !antesDelInicio ? anotadosQuePuedenSer(cuenta, tipo, otraMoneda ? enLaCuenta : monto, dia) : { iguales: [], parte: [] }
  const sinLeer = !!cuenta && !antesDelInicio && cuenta.a_mano === null
  // Qué contestó, y sobre cuáles: «es otro» deja de valer si cambia la cuenta o el importe, y salen otros.
  const [respuesta, setRespuesta] = useState<{ id: string; sobre: string } | null>(null)
  const [todos, setTodos] = useState(false)
  const sobre = [elegida, ...iguales.map((m) => m.id).sort()].join(' ')
  const esEste = respuesta?.id ? ([...iguales, ...parte].find((m) => m.id === respuesta.id) ?? null) : null
  const esOtro = respuesta?.id === '' && respuesta.sobre === sobre
  // El elegido siempre está a la vista: es su casilla la que se envía.
  const aLaVista = todos || (esEste && iguales.indexOf(esEste) >= A_LA_VISTA) ? iguales : iguales.slice(0, A_LA_VISTA)
  const contestar = (movimiento: string) => setRespuesta({ id: movimiento, sobre })
  const error =
    diaCerrado && !esEste
      ? `La cuenta está cerrada hasta el ${fecha(cuenta.cerrada_hasta!)}${
          (iguales.length > 0 && !esOtro) || parte.length > 0
            ? '. Si ya lo anotaste a mano, elígelo aquí abajo; si no, elige un día posterior.'
            : ': elige un día posterior o reabre ese cierre en Caja diaria.'
        }`
      : undefined

  const opcion = (m: AnotadoAMano, titulo: string, requerida: boolean) => (
    <label key={m.id} className={OPCION}>
      <input
        type="radio"
        name="ya_anotado"
        value={m.id}
        required={requerida}
        checked={esEste?.id === m.id}
        onChange={() => contestar(m.id)}
        className={RADIO}
      />
      <span className="min-w-0">
        <span className="font-medium">{titulo}</span>
        <span className="tabular block text-xs text-pretty text-texto-suave">{detalleDeLoAnotado(m, cuenta!)}</span>
      </span>
    </label>
  )
  const queOtro = (
    <label className={OPCION}>
      <input
        type="radio"
        name="ya_anotado"
        value=""
        required={iguales.length > 0}
        checked={iguales.length > 0 ? esOtro : !esEste}
        onChange={() => contestar('')}
        className={RADIO}
      />
      <span className="min-w-0">
        <span className="font-medium">{ES_OTRO[tipo]}</span>
        <span className="block text-xs text-texto-suave">
          {entra ? 'Entra' : 'Sale'} aparte en la caja, el día {tipo === 'devolucion' ? 'de la devolución' : `del ${tipo}`}.
        </span>
      </span>
    </label>
  )

  return (
    <>
      {/* Las dos columnas: el nombre de la cuenta y su moneda se leen enteros, que es lo que distingue dos cuentas del mismo banco. */}
      <Campo
        etiqueta={entra ? 'Cuenta a la que entró' : 'Cuenta de la que salió'}
        htmlFor={id('caja')}
        requerido
        ayuda={
          esEste
            ? `La caja no suma otro ${entra ? 'ingreso' : 'egreso'}: ${EL[tipo]} es ${iguales.includes(esEste) ? 'el' : 'parte del'} que anotaste a mano el ${fecha(esEste.fecha)}.`
            : ayuda
        }
        ayudaEnIcono={false}
        error={error}
        className="sm:col-span-2"
      >
        <Seleccion
          id={id('caja')}
          name="caja_id"
          value={elegida}
          onChange={(e) => setElegida(e.target.value)}
          required
          disabled={cuentas.length === 0}
        >
          <option value="" disabled>
            {cuentas.length === 0 ? 'No hay cuentas en la caja' : 'Elige la cuenta…'}
          </option>
          {cuentas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre} · {nombreMoneda(c.moneda)}
            </option>
          ))}
        </Seleccion>
      </Campo>
      {otraMoneda && cuenta && (
        <Campo
          etiqueta={`Lo que ${entra ? 'entró a' : 'salió de'} la cuenta, en ${nombreMoneda(cuenta.moneda)}`}
          htmlFor={id('monto-cuenta')}
          requerido
          ayuda={
            tipo === 'devolucion'
              ? `Como dice el estado de cuenta. La devolución queda anotada en ${nombreMoneda(monedaDocumento)}, la moneda de la OC.`
              : `Como dice el estado de cuenta. El documento queda ${tipo === 'cobro' ? 'cobrado' : 'pagado'} en ${nombreMoneda(monedaDocumento)}.`
          }
        >
          <Entrada
            id={id('monto-cuenta')}
            name="monto_cuenta"
            inputMode="decimal"
            required
            autoComplete="off"
            className="tabular"
            placeholder="0.00"
            value={enLaCuenta}
            onChange={(e) => setEnLaCuenta(e.target.value)}
          />
        </Campo>
      )}
      <div
        data-ya-anotado
        className={iguales.length > 0 || sinLeer ? 'space-y-3 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-3 text-sm text-texto sm:col-span-2' : 'sr-only'}
      >
        {/* Siempre montado: el que nace con su texto no se anuncia. */}
        <p role="status" id={id('ya-anotado')} className="font-medium text-pretty">
          {sinLeer ? NO_SE_LEYO_LO_ANOTADO : iguales.length > 0 ? preguntaDeLoAnotado(tipo, iguales.length) : ''}
        </p>
        {cuenta && iguales.length > 0 && (
          <>
            <fieldset aria-labelledby={id('ya-anotado')} className="space-y-2">
              {aLaVista.map((m) => opcion(m, 'Es este que ya anoté', true))}
              {aLaVista.length < iguales.length && (
                <button
                  type="button"
                  onClick={() => setTodos(true)}
                  className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                >
                  {iguales.length - A_LA_VISTA === 1 ? 'Ver el otro igual' : `Ver los otros ${iguales.length - A_LA_VISTA} iguales`}
                </button>
              )}
              {queOtro}
            </fieldset>
            <p className="text-xs text-pretty text-texto-suave">
              Si es el que ya anotaste, la caja no lo suma otra vez y los días cerrados quedan como están.{' '}
              {/* En otra pestaña: aquí se perdería lo que ya llenó. */}
              <a
                href={`/tesoreria/caja-diaria?fecha=${(esEste ?? iguales[0]).fecha}#cuenta-${cuenta.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
              >
                <ExternalLink aria-hidden className="size-4" />
                Ver el {fecha((esEste ?? iguales[0]).fecha)} en Caja diaria
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            </p>
          </>
        )}
      </div>
      {cuenta && parte.length > 0 && (
        <Pliegue
          key={diaCerrado ? 'cerrado' : 'abierto'}
          enCaja
          abierta={diaCerrado}
          className="sm:col-span-2"
          data-parte-de-lo-anotado=""
          titulo={`¿Es parte de un ${entra ? 'ingreso' : 'egreso'} más grande que ya anotaste ese día?`}
        >
          <fieldset className="space-y-2">
            <legend className="sr-only">
              Si {ESTE[tipo]} es parte de un {entra ? 'ingreso' : 'egreso'} que ya anotaste a mano
            </legend>
            {parte.map((m) => opcion(m, 'Es parte de este', false))}
            {iguales.length === 0 && queOtro}
          </fieldset>
        </Pliegue>
      )}
    </>
  )
}

/**
 * Arriba del formulario, cuando no hay de qué cuenta pagar: sin cuenta el pago
 * no se registra, así que se dice antes de que lo llenen. El botón de pagar
 * solo lo ve quien lleva la caja, que es quien da de alta sus cuentas.
 */
export function SinCuentasEnLaCaja({ cuentas, tipo }: { cuentas: CuentaParaPagar[]; tipo: TipoDeLaCaja }) {
  if (cuentas.length > 0) return null
  const cada = tipo === 'devolucion' ? 'Cada devolución entra a' : tipo === 'cobro' ? 'Cada cobro entra a' : 'Cada pago sale de'
  return (
    <div role="alert" className="space-y-3 rounded-[var(--radius-base)] bg-aviso-suave px-4 py-3 text-sm text-texto">
      <p>
        {cada} una cuenta de la caja diaria, y todavía no hay ninguna activa. Da de alta la cuenta con su saldo inicial y vuelve a{' '}
        {ESTE[tipo]}.
      </p>
      <EnlaceBoton href="/tesoreria/caja-diaria" variante="contorno" className="min-h-11">
        <Landmark aria-hidden className="size-4" />
        Ir a Caja diaria
      </EnlaceBoton>
    </div>
  )
}
