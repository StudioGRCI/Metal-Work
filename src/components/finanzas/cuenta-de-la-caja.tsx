'use client'

import { ExternalLink, Landmark } from 'lucide-react'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'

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
import { laCompilacionDeLaPestana } from '@/lib/envio'
import { fecha, moneda, type CodigoMoneda } from '@/lib/format'

/** «este pago», «este cobro», «esta devolución». */
const ESTE: Record<TipoDeLaCaja, string> = { pago: 'este pago', cobro: 'este cobro', devolucion: 'esta devolución' }
/** «el pago», «el cobro», «la devolución». */
const EL: Record<TipoDeLaCaja, string> = { pago: 'el pago', cobro: 'el cobro', devolucion: 'la devolución' }

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'
/** Cuántos se ven de entrada, de los iguales y de los más grandes: el resto se pide, o una comisión que se repite llenaría la ventana. */
const A_LA_VISTA = 3
/**
 * Qué pasa en el costeo con el código que Tesorería le puso al anotarlo a mano,
 * según quién cuenta ese dinero desde ahora (`caja_su_documento_suma_al_costeo`):
 * el código de su documento, el de la compra al salir su material (o al aprobarla,
 * si la compró un área), las horas de la gente, o nadie más, y entonces se queda
 * donde estaba.
 */
const EN_EL_COSTEO = {
  documento: (codigo: string) => `En el costeo no se cuenta dos veces: va al código de su documento; si no tiene, se queda en ${codigo}, el que anotaste.`,
  compra: (codigo: string) =>
    `En el costeo no se cuenta dos veces: va al código de su compra cuando el material sale del almacén o, si la compró un área, desde que Gerencia la aprobó; si no es de ningún código, se queda en ${codigo}, el que anotaste.`,
  horas: (codigo: string) => `En el costeo deja de contar en ${codigo}, el que anotaste: se reparte entre las unidades por sus horas.`,
  personal: (codigo: string) => `En el costeo deja de contar en ${codigo}, el que anotaste: a esta persona la cuentan sus horas o el pago que registra RR. HH.`,
  aparte: (codigo: string) => `En el costeo sigue contando en ${codigo}, el que anotaste.`,
}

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
 * grande ese día (un solo depósito por varias facturas), se ofrece plegado; con
 * ese día ya cerrado es la única salida, así que se ofrece abierto y se contesta.
 * Si después de elegirlo cambia el día o el importe y ya no calza, lo dice y pide
 * contestar otra vez: soltarlo callado sumaba otro. Y manda lo que mostró, para
 * que el servidor pregunte por lo que se anotó con la ventana abierta
 * (`loAnotadoEntretanto`).
 */
export function CuentaDeLaCaja({
  cuentas,
  monedaDocumento,
  tipo,
  dia,
  monto,
  prefijo,
  costeo = 'documento',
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
  /** Quién lleva al costeo lo que se paga aquí (`EN_EL_COSTEO`). Lo que entra a la cuenta no va al costeo. */
  costeo?: keyof typeof EN_EL_COSTEO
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
  // `elegido` es el último que dijo que era: queda para decirlo si deja de calzar.
  const [respuesta, setRespuesta] = useState<{ id: string; sobre: string; elegido: AnotadoAMano | null; aLaVista: boolean } | null>(null)
  const [todos, setTodos] = useState(false)
  const [todosLosGrandes, setTodosLosGrandes] = useState(false)
  const losIguales = useRef<HTMLFieldSetElement>(null)
  const losGrandes = useRef<HTMLFieldSetElement>(null)
  const sobre = [elegida, ...iguales.map((m) => m.id).sort()].join(' ')
  const esEste = respuesta?.id ? ([...iguales, ...parte].find((m) => m.id === respuesta.id) ?? null) : null
  const esOtro = respuesta?.id === '' && respuesta.sobre === sobre
  const yaNoCalza =
    respuesta?.elegido && cuenta && !antesDelInicio && ![...iguales, ...parte].some((m) => m.id === respuesta.elegido!.id) ? respuesta.elegido : null
  // El elegido siempre está a la vista: es su casilla la que se envía.
  const lasPrimeras = (lista: AnotadoAMano[], todas: boolean) => (todas || (esEste && lista.indexOf(esEste) >= A_LA_VISTA) ? lista : lista.slice(0, A_LA_VISTA))
  const aLaVista = lasPrimeras(iguales, todos)
  const grandesALaVista = lasPrimeras(parte, todosLosGrandes)
  // Hay que contestar: con uno igual, con el que eligió y ya no calza, o con el día cerrado y uno más grande, que es la única salida sin cambiar el día.
  const hayQueContestar = iguales.length > 0 || !!yaNoCalza || (diaCerrado && parte.length > 0)
  // Con la respuesta obligatoria no se pliega: escondida, traba el envío sin decir por qué.
  const parteALaVista = diaCerrado || !!yaNoCalza || !!respuesta?.aLaVista
  // Lo que se contestó a la vista no se pliega al contestarlo: se llevaba la respuesta y el cursor.
  const contestar = (movimiento: AnotadoAMano | null) =>
    setRespuesta({ id: movimiento?.id ?? '', sobre, elegido: movimiento ?? yaNoCalza, aLaVista: parteALaVista })
  const verLosOtros = (mostrar: (todos: boolean) => void, grupo: { current: HTMLFieldSetElement | null }) => {
    // El botón que se tocó se va: el cursor pasa al primero de los que aparecen.
    flushSync(() => mostrar(true))
    grupo.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]')[A_LA_VISTA]?.focus()
  }
  const masGrande = `un ${entra ? 'ingreso' : 'egreso'} más grande que ya anotaste ese día`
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
        onChange={() => contestar(m)}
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
        required={hayQueContestar}
        checked={hayQueContestar ? esOtro : !esEste}
        onChange={() => contestar(null)}
        className={RADIO}
      />
      <span className="min-w-0">
        <span className="font-medium">{ES_OTRO[tipo]}</span>
        <span className="block text-xs text-texto-suave">
          {diaCerrado
            ? 'Ese día está cerrado: elige arriba uno posterior.'
            : `${entra ? 'Entra' : 'Sale'} aparte en la caja, el día ${tipo === 'devolucion' ? 'de la devolución' : `del ${tipo}`}.`}
        </span>
      </span>
    </label>
  )

  const cualYaNoCalza =
    yaNoCalza &&
    `El de ${moneda(yaNoCalza.monto, cuenta!.moneda)} del ${fecha(yaNoCalza.fecha)} que elegiste ya no calza: cambió el día o el importe, o ya es de otro documento.`

  const deLosMasGrandes = (
    <fieldset ref={losGrandes} className="space-y-2">
      <legend className="sr-only">
        Si {ESTE[tipo]} es parte de {masGrande}
      </legend>
      {grandesALaVista.map((m) => opcion(m, 'Es parte de este', hayQueContestar))}
      {grandesALaVista.length < parte.length && (
        <button
          type="button"
          onClick={() => verLosOtros(setTodosLosGrandes, losGrandes)}
          className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
        >
          {parte.length - A_LA_VISTA === 1 ? 'Ver el otro más grande' : `Ver los otros ${parte.length - A_LA_VISTA} más grandes`}
        </button>
      )}
      {iguales.length === 0 && queOtro}
    </fieldset>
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
            ? [
                `La caja no suma otro: ${EL[tipo]} es ${iguales.includes(esEste) ? 'el' : 'parte del'} ${entra ? 'ingreso' : 'egreso'} que anotaste a mano el ${fecha(esEste.fecha)}.`,
                dia && dia !== esEste.fecha && `Aquí dice el ${fecha(dia)}: si fue ese mismo día, corrige la fecha.`,
                esEste.codigo_interno && !entra && EN_EL_COSTEO[costeo](esEste.codigo_interno),
              ]
                .filter(Boolean)
                .join(' ')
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
          onChange={(e) => {
            setElegida(e.target.value)
            // Lo que eligió es de la otra cuenta: en esta se pregunta de nuevo.
            setRespuesta(null)
          }}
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
      {/* Lo que se comparó y lo que se mostró: con eso el servidor pregunta por lo que se anotó con la ventana abierta. */}
      {cuenta && !antesDelInicio && (
        <>
          <input type="hidden" name="anotados_monto" value={otraMoneda ? enLaCuenta : typeof monto === 'number' ? monto.toFixed(2) : monto} />
          <input type="hidden" name="anotados_vistos" value={iguales.map((m) => m.id).join(' ')} />
          <input type="hidden" name="compilacion" value={laCompilacionDeLaPestana() ?? ''} />
        </>
      )}
      <div
        data-ya-anotado
        className={iguales.length > 0 || sinLeer || yaNoCalza ? 'space-y-3 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-3 text-sm text-texto sm:col-span-2' : 'sr-only'}
      >
        {/* Siempre montado: el que nace con su texto no se anuncia. */}
        <p role="status" id={id('ya-anotado')} className="font-medium text-pretty">
          {sinLeer
            ? NO_SE_LEYO_LO_ANOTADO
            : iguales.length > 0
              ? [cualYaNoCalza, preguntaDeLoAnotado(tipo, iguales.length)].filter(Boolean).join(' ')
              : yaNoCalza
                ? esOtro
                  ? cualYaNoCalza
                  : `${cualYaNoCalza} Corrígelo, o di que ${ESTE[tipo]} es ${tipo === 'devolucion' ? 'otra' : 'otro'}${parte.length > 0 ? ' aquí abajo' : ''}.`
                : parte.length > 0
                  ? `Hay ${masGrande}: debajo puedes decir si ${ESTE[tipo]} es parte de él.`
                  : ''}
        </p>
        {yaNoCalza && iguales.length === 0 && parte.length === 0 && (
          <fieldset aria-labelledby={id('ya-anotado')}>{queOtro}</fieldset>
        )}
        {cuenta && iguales.length > 0 && (
          <>
            <fieldset ref={losIguales} aria-labelledby={id('ya-anotado')} className="space-y-2">
              {aLaVista.map((m) => opcion(m, 'Es este que ya anoté', true))}
              {aLaVista.length < iguales.length && (
                <button
                  type="button"
                  onClick={() => verLosOtros(setTodos, losIguales)}
                  className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                >
                  {iguales.length - A_LA_VISTA === 1 ? 'Ver el otro igual' : `Ver los otros ${iguales.length - A_LA_VISTA} iguales`}
                </button>
              )}
              {queOtro}
            </fieldset>
            <div className="text-xs text-texto-suave">
              <p className="text-pretty">Si es el que ya anotaste, la caja no lo suma otra vez y los días cerrados quedan como están.</p>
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
            </div>
          </>
        )}
      </div>
      {cuenta &&
        parte.length > 0 &&
        (parteALaVista ? (
          <div className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3 text-sm sm:col-span-2" data-parte-de-lo-anotado="">
            <p className="font-medium text-pretty text-texto">¿Es parte de {masGrande}?</p>
            {deLosMasGrandes}
          </div>
        ) : (
          <Pliegue
            enCaja
            className="sm:col-span-2"
            data-parte-de-lo-anotado=""
            titulo={
              esEste && parte.includes(esEste) ? `Es parte del de ${moneda(esEste.monto, cuenta.moneda)} del ${fecha(esEste.fecha)}` : `¿Es parte de ${masGrande}?`
            }
          >
            {deLosMasGrandes}
          </Pliegue>
        ))}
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
