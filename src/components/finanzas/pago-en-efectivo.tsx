import { Banknote } from 'lucide-react'

import { AVISO_EFECTIVO } from '@/lib/dominio/rrhh'

/**
 * Lo que ve Tesorería en lugar de la cuenta de quien cobra en efectivo: que no
 * hay cuenta a la que depositar, y que le haga firmar la constancia del pago
 * (migración 20261217200000). Va en la fila de la persona, en ámbar: es la excepción.
 */
export function PagoEnEfectivo() {
  return (
    <span className="flex items-start gap-1.5 text-aviso" data-pago-efectivo>
      <Banknote aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>
        <span className="font-medium">Efectivo.</span> {AVISO_EFECTIVO}
      </span>
    </span>
  )
}
