import { cantidad as formatearCantidad } from '@/lib/format'
/**
 * Los accesorios de lo vendido, uno por renglón con su cantidad: la pestaña de
 * la OT y la cotización del código (`CotizacionDelCodigo`) los pintan igual.
 */
export function ListaDeAccesorios({
  accesorios,
}: {
  accesorios: { id?: string; cantidad: number; unidad: string; descripcion: string; incluye_el_accesorio: boolean }[]
}) {
  if (accesorios.length === 0) return null
  return (
    <section className="space-y-1" data-accesorios-de-lo-vendido>
      <h3 className="text-xs font-semibold tracking-wide text-texto uppercase">Accesorios</h3>
      <ul className="divide-y divide-borde">
        {accesorios.map((a, i) => (
          <li key={a.id ?? i} className="flex items-start gap-3 py-1.5">
            <span className="tabular w-16 shrink-0 text-right text-sm text-texto-suave">
              {formatearCantidad(a.cantidad)} {a.unidad}
            </span>
            <span className="min-w-0 flex-1 text-sm text-texto text-pretty">
              {a.descripcion}
              {!a.incluye_el_accesorio && (
                <span className="ml-2 text-xs text-aviso" data-no-incluye>(no incluye el accesorio)</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
