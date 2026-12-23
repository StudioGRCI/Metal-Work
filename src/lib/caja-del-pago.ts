import 'server-only'

import { refresh } from 'next/cache'
import { z } from 'zod'

import { esDeOtroDespliegue } from '@/lib/compilacion'
import { cuentasParaPagar } from '@/lib/datos/caja'
import { anotadosQuePuedenSer, avisoDeLoAnotadoEntretanto, MONTO, normalizarMonto, type TipoDeLaCaja } from '@/lib/dominio/caja'

/*
 * La cuenta de la caja que pide cada pago y cada cobro del sistema (migración
 * 20261019100000): la eligen en el formulario y la base deja ahí su movimiento.
 * Lo comparten las acciones de Tesorería, de recibos por honorarios y de la
 * planilla diaria, para que todas lean y avisen lo mismo. La devolución del
 * proveedor de una OC con boleta también entra a una cuenta (migración
 * 20261020210000).
 */

const ELIGE: Record<TipoDeLaCaja, string> = {
  pago: 'Elige la cuenta de la que salió el pago.',
  cobro: 'Elige la cuenta a la que entró el cobro.',
  devolucion: 'Elige la cuenta a la que entró la devolución.',
}

/** Los dos campos que agrega la cuenta al formulario: cuál y, si es de otra moneda, cuánto salió o entró en ella. */
export function camposDeLaCuenta(tipo: TipoDeLaCaja) {
  const verbo = tipo === 'pago' ? 'salió de' : 'entró a'
  return {
    caja_id: z.guid(ELIGE[tipo]),
    monto_cuenta: z.string().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, `Escribe con números lo que ${verbo} la cuenta, como 3750.00.`),
  }
}

/**
 * Los dos campos tal como llegan del formulario: el monto, con su coma o su punto.
 * Con «Es este que ya anoté» (migración 20270104200000), donde va la cuenta va el
 * movimiento que Tesorería anotó a mano: la base mira cuál de los dos es, toma ese
 * y no deja otro. Sin cuenta elegida no cuenta: esa respuesta es de una cuenta.
 */
export function leerCuenta(formulario: FormData) {
  const valor = texto(formulario)
  const cuenta = valor('caja_id')
  return { caja_id: (cuenta && valor('ya_anotado')) || cuenta, monto_cuenta: normalizarMonto(valor('monto_cuenta')) }
}

const texto = (formulario: FormData) => (nombre: string) => {
  const v = formulario.get(nombre)
  return typeof v === 'string' ? v.trim() : ''
}

/**
 * Lo que se anotó a mano en la caja desde que se cargó la pantalla, y puede ser
 * este mismo pago: la ventana no lo preguntó porque no lo tenía, y el mismo
 * dinero se sumaría dos veces sin que nadie lo diga. No se registra: la pantalla
 * se pone al día, la ventana lo pregunta y se vuelve a enviar.
 *
 * La ventana manda lo que comparó (`anotados_monto`) y los iguales que mostró
 * (`anotados_vistos`): lo que ya se contestó no se pregunta de nuevo. Si la caja
 * no se puede leer, no estorba: la base sigue mirando el número de operación.
 */
export async function loAnotadoEntretanto(formulario: FormData, tipo: TipoDeLaCaja): Promise<string | null> {
  const valor = texto(formulario)
  const elegida = valor('caja_id')
  const monto = valor('anotados_monto')
  if (!elegida || !monto || valor('ya_anotado')) return null
  const vistos = new Set(valor('anotados_vistos').split(' '))
  const cuenta = await cuentasParaPagar().then(
    (cuentas) => cuentas.find((c) => c.id === elegida),
    () => undefined,
  )
  const [nuevo] = cuenta ? anotadosQuePuedenSer(cuenta, tipo, monto, '').iguales.filter((m) => !vistos.has(m.id)) : []
  if (!cuenta || !nuevo) return null
  // Desde una pestaña de otro despliegue no se repinta: Next recargaría el documento entero, con el motivo y lo escrito.
  const seRepinta = !esDeOtroDespliegue(formulario.get('compilacion'))
  if (seRepinta) refresh()
  return avisoDeLoAnotadoEntretanto(nuevo, cuenta, tipo, seRepinta)
}

/** Lo que se le pasa a la base: el monto de la cuenta solo si se escribió (va cuando la cuenta es de otra moneda). */
export function montoDeLaCuenta(monto: string): number | null {
  return monto && MONTO.test(monto) && Number(monto) > 0 ? Number(monto) : null
}

/** Pagar o cobrar mueve una cuenta de la caja: la base pide también `tesoreria.caja`, y la acción lo exige antes. */
export const SIN_CAJA = 'Los pagos y los cobros mueven la caja diaria: los registra quien lleva la caja.'
