import { ConRotulo } from '@/components/ui/con-rotulo'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { FichaPorSecciones } from './ficha-por-secciones'
import { ListaDeAccesorios } from './lista-de-accesorios'
import type { CotizacionAprobadaDelCodigo } from '@/lib/datos/cotizaciones-pdf'
import { unidadDeLaCotizacion } from '@/lib/dominio/unidad-de-la-cotizacion'
import { fecha } from '@/lib/format'

/**
 * La cotización aprobada de la unidad de un código interno, para quien trabaja
 * por código y no abre la OT (plan de las OT en el sistema, entrega 2;
 * StudioGRCI, 2026-12-17: «Sí, en su pantalla por código»): Almacén, la
 * Supervisión general y la Gerencia de Producción en «Seguimiento por código», Requerimientos en «Gasto
 * por código» y el Tramitador en el trámite de la unidad. Lo mismo que la
 * planta ve en la pestaña de la OT: qué se aprobó, cuándo, qué se fabrica y
 * para cuándo. Nunca lo comercial: la base no lo da
 * (`cotizacion_aprobada_del_codigo`).
 */
export function CotizacionDelCodigo({
  cotizacion,
  codigo,
}: {
  cotizacion: CotizacionAprobadaDelCodigo | null | 'no-se-pudo-leer'
  codigo: string
}) {
  if (cotizacion === 'no-se-pudo-leer') {
    return (
      <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-cotizacion-no-se-leyo>
        No se pudo leer la cotización aprobada del código {codigo}: vuelve a cargar la pantalla. Si sigue, avisa a Administración.
      </p>
    )
  }
  if (!cotizacion) {
    return (
      <Tarjeta data-sin-cotizacion>
        <TarjetaCuerpo>
          <SinDatos
            enTabla={false}
            titulo="Este código no tiene cotización aprobada"
            descripcion="Puede ser una unidad que no salió de una cotización (una garantía, un trabajo directo), o su OT o su cotización se anularon. Si necesitas saber qué se vendió, pregúntale a Administración."
          />
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }

  const c = cotizacion
  const unidad = unidadDeLaCotizacion(c.unidades, c.unidad)
  const accesorios = `${c.accesorios.length} ${c.accesorios.length === 1 ? 'accesorio' : 'accesorios'}`
  const descripcionDeLoQueSeFabrica =
    c.ficha.length > 0 ? `${c.ficha.length} ${c.ficha.length === 1 ? 'línea' : 'líneas'} de la ficha de la OT · ${accesorios}` : accesorios

  return (
    <div className="space-y-5" data-cotizacion-del-codigo={c.numero}>
      <Tarjeta>
        <TarjetaCabecera
          titulo={`Cotización ${c.numero}`}
          descripcion={`Versión ${c.version}, la aprobada · OT ${c.orden}`}
          ayuda="La cotización que Gerencia aprobó para la unidad de este código: qué se vendió, cuándo se aprobó y para cuándo se entrega. El precio, la forma de pago y la OC del cliente no salen aquí: los ve solo la oficina que vende y cobra: Gerencia, Gerencia Comercial, Ventas, Administración, Contabilidad y Tesorería."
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
                {c.entrega ? fecha(c.entrega) : 'Sin fecha todavía'}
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

      <Tarjeta>
        <TarjetaCabecera
          titulo="Lo que se fabrica"
          descripcion={descripcionDeLoQueSeFabrica}
          ayuda="La ficha de lo vendido (la de la OT, con sus especificaciones) y los accesorios con los que se emitió la OT de esta unidad, en su versión de hoy. Si Administración corrige la ficha, aquí se ve la corrección. No es la ficha técnica de Diseño, la de las medidas generales y las vistas."
        />
        <TarjetaCuerpo className="space-y-4">
          {c.ficha.length > 0 ? (
            <div className="space-y-4" data-ficha-de-lo-vendido>
              <FichaPorSecciones lineas={c.ficha} />
            </div>
          ) : (
            <SinDatos
              compacto
              titulo={`La ficha de lo vendido está en el PDF de la OT ${c.orden}`}
              descripcion="Esa OT se cargó con el PDF del papel, no en el sistema. Si necesitas esa ficha, pídela a Administración."
            />
          )}
          <ListaDeAccesorios accesorios={c.accesorios} />
        </TarjetaCuerpo>
      </Tarjeta>
    </div>
  )
}
