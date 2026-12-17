import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'

/**
 * La ficha técnica de la OT emitida en el sistema, sección por sección, como la
 * lee el taller. La usan el Resumen (con su versión y su historia) y la pestaña
 * «Cotización aprobada» (lo que se vendió, sin precios).
 */
export function FichaPorSecciones({ lineas }: { lineas: { seccion: string; etiqueta: string | null; detalle: string }[] }) {
  return (
    <>
      {fichaPorSeccion(lineas).map((s, n) => (
        <section key={`${s.seccion}-${n}`} className="space-y-1">
          <h3 className="text-xs font-semibold tracking-wide text-texto uppercase">{s.seccion}</h3>
          <dl className="divide-y divide-borde">
            {s.lineas.map((l, i) => (
              <div key={i} className="grid gap-x-4 gap-y-1 py-1.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                <dt className="text-xs font-medium text-texto-suave">{l.etiqueta ?? ''}</dt>
                <dd className="text-sm whitespace-pre-wrap text-texto">{l.detalle}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  )
}
