import { PagoEnEfectivo } from '@/components/finanzas/pago-en-efectivo'
import type { SueldoDeLaOficina } from '@/lib/datos/sueldos-oficina'
import { cobraEnEfectivo } from '@/lib/dominio/rrhh'

/** A dónde se le deposita: su cuenta, en efectivo o sin cuenta registrada. En la fila y en la ventana del pago. */
export function AdondeVa({ cuenta }: { cuenta: SueldoDeLaOficina['cuenta'] }) {
  if (!cuenta) return <span className="text-aviso">Sin cuenta registrada: pídela a RR. HH.</span>
  if (cobraEnEfectivo(cuenta.tipo_cuenta)) return <PagoEnEfectivo />
  return (
    <>
      {cuenta.banco}
      {' · '}
      <span className="tabular">{cuenta.numero_cuenta}</span>
      {cuenta.cci && <span className="tabular text-texto-suave"> · CCI {cuenta.cci}</span>}
    </>
  )
}
