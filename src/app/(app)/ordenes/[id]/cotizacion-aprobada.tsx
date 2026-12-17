import type { ReactNode } from 'react'
import { FileText } from 'lucide-react'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos } from '@/components/ui/tabla'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { cantidad as formatearCantidad, fecha, moneda } from '@/lib/format'
import type { CotizacionAprobadaDeLaOt } from '@/lib/datos/cotizaciones-pdf'
import type { AccesorioOT } from '@/lib/datos/ficha-ot'
import { FichaPorSecciones } from './ficha-por-secciones'

type Linea = { seccion: string; etiqueta: string | null; detalle: string }

/**
 * La pestaña «Cotización aprobada» de la OT (plan de las OT en el sistema,
 * entrega 2; Administración, 14/12/2026: «que se una con la OT, se visualice en
 * planta sin el precio final ni forma de pago»). Todo el que ve la OT lee qué
 * cotización se aprobó, cuándo, qué se fabrica y para cuándo; lo comercial
 * (precio, IGV, forma de pago, el PDF y la OC del cliente) sale solo si la base
 * lo dio: a la planta `cotizacion_aprobada_de_la_ot` se lo devuelve vacío, y el
 * PDF y la OC tienen sus propias políticas. Aquí no se tapa nada con un `&&`
 * de permisos: se pinta lo que llega.
 */
export function CotizacionAprobada({
  cotizacion,
  ficha,
  accesorios,
  entrega,
  pdf,
  oc,
  dondeEstaElPdfDeLaOt,
}: {
  cotizacion: CotizacionAprobadaDeLaOt | null | 'no-se-pudo-leer'
  ficha: Linea[] | null | 'no-se-pudo-leer'
  accesorios: AccesorioOT[]
  /** La fecha de entrega prometida al cliente (YYYY-MM-DD). */
  entrega: string | null
  /** El archivo de la cotización, si quien mira lo abre (`cotizacionPdfDeOrden`). */
  pdf: { url: string | null; revisionPendiente: boolean } | null
  /** La tarjeta de la OC del cliente, si quien mira la ve. */
  oc: ReactNode
  /** Adónde ir a ver el PDF de la OT subida en papel. */
  dondeEstaElPdfDeLaOt: string
}) {
  if (cotizacion === 'no-se-pudo-leer') {
    return (
      <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-cotizacion-no-se-leyo>
        No se pudo leer la cotización aprobada de la OT: vuelve a cargar la pantalla. Si sigue, avisa a Administración.
      </p>
    )
  }
  if (!cotizacion) {
    return (
      <Tarjeta>
        <TarjetaCuerpo>
          <SinDatos
            enTabla={false}
            titulo="Esta OT no tiene cotización aprobada a la vista"
            descripcion="Puede que Gerencia la haya anulado o que la OT ya no esté vigente. Lo que se fabrica sigue en el Resumen de la OT."
          />
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }

  const c = cotizacion
  const unidad =
    c.unidades > 1 ? `Unidad ${c.unidad ?? '—'} de ${c.unidades}` : '1 unidad'
  const comercial = c.comercial
  // Con una corrección, lo comercial que llega es el de la versión aprobada,
  // archivado al corregir; si se archivó antes de guardarse, está en su PDF.
  const enSuPdf = `El de la versión ${c.version} está en su PDF`
  const lineas = Array.isArray(ficha) ? ficha : []

  return (
    <div className="space-y-5" data-cotizacion-aprobada={c.numero}>
      <Tarjeta>
        <TarjetaCabecera
          titulo={`Cotización ${c.numero}`}
          descripcion={`Versión ${c.version}, la aprobada`}
          ayuda={
            comercial
              ? 'La cotización que Gerencia aprobó y de la que salió esta OT. Lo comercial (precio, forma de pago, el PDF y la OC del cliente) lo ven solo Gerencia, Administración, Contabilidad y Tesorería; la planta ve esta misma pestaña sin eso.'
              : 'La cotización que Gerencia aprobó y de la que salió esta OT: qué se vendió, cuándo se aprobó y para cuándo se entrega. El precio, la forma de pago y la OC del cliente los ven solo Gerencia, Administración, Contabilidad y Tesorería.'
          }
        />
        <TarjetaCuerpo className="space-y-4">
          <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <ConRotulo rotulo="Aprobada">
              <span className="text-sm text-texto" data-aprobada-en>
                {c.aprobadaEn ? fecha(c.aprobadaEn) : '—'}
                {c.aprobadaPor && <span className="text-texto-suave"> · {c.aprobadaPor}</span>}
              </span>
            </ConRotulo>
            <ConRotulo rotulo="Carrocería">
              <span className="text-sm text-texto">{c.carroceria ?? '—'}</span>
            </ConRotulo>
            <ConRotulo rotulo="Unidad">
              <span className="text-sm text-texto tabular">{unidad}</span>
            </ConRotulo>
            <ConRotulo rotulo="Entrega comprometida">
              <span className="text-sm text-texto tabular" data-entrega>
                {entrega ? fecha(entrega) : 'Sin fecha todavía'}
              </span>
            </ConRotulo>
          </dl>
          {c.correccion === 'POR_REVISAR' && (
            <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-correccion-por-revisar>
              Ventas subió una corrección que Gerencia todavía no revisa. Hasta que la apruebe, vale la versión {c.version}, la que se ve aquí.
            </p>
          )}
          {c.correccion === 'RECHAZADA' && (
            <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-correccion-rechazada>
              Gerencia rechazó la corrección que subió Ventas. Sigue valiendo la versión {c.version}, la que se ve aquí.
            </p>
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      {comercial && (
        <Tarjeta data-lo-comercial>
          <TarjetaCabecera
            titulo="Lo comercial"
            ayuda="Solo para Gerencia, Administración, Contabilidad y Tesorería: el precio, la forma de pago, el PDF de la cotización y la OC del cliente. La planta no los ve: la base no se los da, ni en esta pantalla ni por otro camino."
          />
          <TarjetaCuerpo className="space-y-4">
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <ConRotulo rotulo="Precio de venta">
                {comercial.monto === null ? (
                  <span className="text-sm text-texto-suave">
                    {c.correccion ? enSuPdf : 'Sin monto en la cotización'}
                  </span>
                ) : (
                  <span className="text-sm font-semibold text-texto tabular" data-precio-de-venta>
                    <span className="whitespace-nowrap">{moneda(comercial.monto, comercial.moneda)}</span>
                    <span className="font-normal text-texto-suave">
                      {' · '}
                      {comercial.incluyeIgv === null ? 'falta confirmar el IGV' : comercial.incluyeIgv ? 'con IGV' : 'sin IGV'}
                      {c.unidades > 1 && ` · por ${c.unidades} unidades`}
                    </span>
                  </span>
                )}
              </ConRotulo>
              <ConRotulo rotulo="Forma de pago">
                <span className={comercial.formaPago ? 'text-sm text-texto text-pretty' : 'text-sm text-texto-suave'} data-forma-de-pago>
                  {comercial.formaPago ?? (c.correccion ? `La de la versión ${c.version} está en su PDF` : 'No se escribió al subir la cotización')}
                </span>
              </ConRotulo>
            </dl>
            {pdf && (
              pdf.url ? (
                <a
                  href={pdf.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-acento hover:underline"
                  data-pdf-de-la-cotizacion
                >
                  <FileText aria-hidden className="size-4" />
                  {pdf.revisionPendiente ? 'Abrir la versión aprobada' : 'Abrir cotización'}
                </a>
              ) : (
                <p className="text-sm text-aviso">No se pudo abrir el archivo de la cotización. Vuelve a cargar la pantalla.</p>
              )
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      )}
      {comercial && oc}

      <Tarjeta>
        <TarjetaCabecera
          titulo="Lo que se fabrica"
          descripcion={lineas.length > 0 ? `${lineas.length} ${lineas.length === 1 ? 'línea' : 'líneas'} de ficha · ${accesorios.length} ${accesorios.length === 1 ? 'accesorio' : 'accesorios'}` : undefined}
          ayuda="La ficha técnica y los accesorios con los que se emitió la OT, en su versión de hoy. Si Administración corrige la ficha, aquí se ve la corrección."
        />
        <TarjetaCuerpo className="space-y-4">
          {ficha === 'no-se-pudo-leer' ? (
            <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto">
              No se pudo leer la ficha técnica: vuelve a cargar la pantalla.
            </p>
          ) : lineas.length > 0 ? (
            <div className="space-y-4" data-ficha-de-lo-vendido>
              <FichaPorSecciones lineas={lineas} />
            </div>
          ) : (
            <SinDatos
              compacto
              titulo="La ficha de esta OT está en su PDF"
              descripcion="Se cargó con el PDF del papel, no en el sistema: la ficha técnica se lee ahí."
              accion={
                <EnlaceBoton href={dondeEstaElPdfDeLaOt} variante="contorno" tamano="sm">
                  Ver el PDF de la OT
                </EnlaceBoton>
              }
            />
          )}
          {accesorios.length > 0 && (
            <section className="space-y-1" data-accesorios-de-lo-vendido>
              <h3 className="text-xs font-semibold tracking-wide text-texto uppercase">Accesorios</h3>
              <ul className="divide-y divide-borde">
                {accesorios.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 py-1.5">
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
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    </div>
  )
}
