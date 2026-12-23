'use client'

import { ExternalLink, Landmark } from 'lucide-react'
import { useState } from 'react'

import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { avisoDeYaAnotado, NO_SE_LEYO_LO_ANOTADO, nombreMoneda, yaAnotadoAMano, type CuentaParaPagar, type TipoDeLaCaja } from '@/lib/dominio/caja'
import { fecha, type CodigoMoneda } from '@/lib/format'

/** «este pago», «este cobro», «esta devolución». */
const ESTE: Record<TipoDeLaCaja, string> = { pago: 'este pago', cobro: 'este cobro', devolucion: 'esta devolución' }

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
 * cuenta lleve la caja, o si ese día ya está cerrado. Y si Tesorería ya anotó a
 * mano un movimiento igual en esa cuenta, lo dice con su día: el consejo de
 * «elige un día posterior» sumaba el mismo dinero dos veces.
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
  const ya = cuenta && !antesDelInicio ? yaAnotadoAMano(cuenta, tipo, otraMoneda ? enLaCuenta : monto, dia) : null
  const aviso = cuenta && ya ? avisoDeYaAnotado(ya, tipo, cuenta, diaCerrado) : null
  const sinLeer = !!cuenta && !antesDelInicio && cuenta.a_mano === null
  const error = diaCerrado
    ? `La cuenta está cerrada hasta el ${fecha(cuenta.cerrada_hasta!)}${aviso ? '.' : ': elige un día posterior o reabre ese cierre en Caja diaria.'}`
    : undefined

  return (
    <>
      {/* Las dos columnas: el nombre de la cuenta y su moneda se leen enteros, que es lo que distingue dos cuentas del mismo banco. */}
      <Campo
        etiqueta={entra ? 'Cuenta a la que entró' : 'Cuenta de la que salió'}
        htmlFor={id('caja')}
        requerido
        ayuda={ayuda}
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
      {/* Siempre montado: el que nace con su texto no se anuncia. */}
      <div
        role="status"
        data-ya-anotado
        className={aviso || sinLeer ? 'space-y-1 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto sm:col-span-2' : 'sr-only'}
      >
        {sinLeer && <p>{NO_SE_LEYO_LO_ANOTADO}</p>}
        {aviso && cuenta && (
          <>
            <p className="font-medium">{aviso.que}</p>
            <p>{aviso.consejo}</p>
            {/* En otra pestaña: aquí se perdería lo que ya llenó. */}
            <a
              href={`/tesoreria/caja-diaria?fecha=${aviso.dia}#cuenta-${cuenta.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
            >
              <ExternalLink aria-hidden className="size-4" />
              {aviso.enlace}
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          </>
        )}
      </div>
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
