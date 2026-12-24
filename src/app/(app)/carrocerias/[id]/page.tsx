import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { plantillaEntera, type LineaPlantilla } from '@/lib/datos/carrocerias'
import { cantidad } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'
import { cn, esUuid } from '@/lib/utils'

const TIPO_UNIDAD: Record<string, string> = {
  SEMIRREMOLQUE: 'Semirremolque',
  CARROCERIA_MONTADA: 'Carrocería montada',
}

// Hasta aquí la ficha se lee de corrido. Con más, cada sección se pliega con su
// cuenta de líneas: la de una ambulancia, abierta entera, eran 19 pantallas de teléfono.
const LINEAS_DE_CORRIDO = 60

export async function generateMetadata({ params }: PageProps<'/carrocerias/[id]'>): Promise<Metadata> {
  const { id } = await params
  if (!esUuid(id)) notFound()
  const plantilla = await plantillaEntera(id)
  return { title: plantilla ? plantilla.nombre : 'Ficha no encontrada' }
}

/**
 * Ficha técnica de una carrocería: la cabecera, sus secciones, los accesorios
 * y los pasos de verificación que el taller recorrerá con esa carrocería.
 */
export default async function PaginaPlantilla({ params }: PageProps<'/carrocerias/[id]'>) {
  await exigirPermiso(['diseno.planos', 'configuracion.ver'])
  const { id } = await params
  if (!esUuid(id)) notFound()

  const plantilla = await plantillaEntera(id)
  if (!plantilla) notFound()

  const tipoUnidad = plantilla.tipo_unidad ?? plantilla.tipo?.tipo_unidad ?? null
  const capacidad = plantilla.capacidad_habitual ?? plantilla.tipo?.capacidad ?? null
  const lineas = plantilla.secciones.reduce((n, s) => n + s.lineas.length, 0)
  // Con lista de verificación propia, la columna de la izquierda es larga y la
  // ficha va a su lado; sin ella, a su lado no hay nada y la ficha va a todo el ancho.
  const anchaEntera = plantilla.verificacion.length === 0
  const fichaTecnica = (
    <Tarjeta className={anchaEntera ? 'lg:col-span-3' : undefined}>
      <TarjetaCabecera
        titulo="Ficha técnica"
        ayuda="Sección por sección, en el orden en que la escribe la empresa. Las medidas y la capacidad se mantienen en la ficha de cada orden."
      />
      <TarjetaCuerpo>
        {plantilla.secciones.length === 0 ? (
          <SinDatos compacto titulo="Esta ficha no tiene líneas" />
        ) : lineas > LINEAS_DE_CORRIDO ? (
          <div className="space-y-2">
            {plantilla.secciones.map((s, i) => (
              <Pliegue
                key={s.seccion}
                enCaja
                abierta={i === 0}
                titulo={
                  <>
                    {s.seccion}{' '}
                    <span className="text-xs font-normal whitespace-nowrap text-texto-suave">
                      · {s.lineas.length} {s.lineas.length === 1 ? 'línea' : 'líneas'}
                    </span>
                  </>
                }
              >
                <Lineas lineas={s.lineas} />
              </Pliegue>
            ))}
          </div>
        ) : (
          // A todo el ancho, en dos columnas que se leen de arriba abajo.
          <div className={cn('-mb-5', anchaEntera && 'lg:columns-2 lg:gap-8')}>
            {plantilla.secciones.map((s) => (
              <section key={s.seccion} className="mb-5 break-inside-avoid">
                <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-texto-suave uppercase">{s.seccion}</h3>
                <Lineas lineas={s.lineas} />
              </section>
            ))}
          </div>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Carrocerías', ruta: '/carrocerias' }, { titulo: plantilla.nombre }]}
        titulo={
          <span className="flex flex-wrap items-center gap-3">
            {plantilla.nombre}
            {plantilla.predeterminada && <Insignia tono="acento">Predeterminada</Insignia>}
            {!plantilla.activa && <Insignia tono="neutro">Dada de baja</Insignia>}
          </span>
        }
        // Unos 1 500 caracteres de procedencia empujaban la ficha una pantalla en el teléfono: a la ayuda (auditoría del 27/10/2026).
        ayuda={plantilla.descripcion ?? undefined}
      />

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        <div className="space-y-5">
          <Tarjeta>
            <TarjetaCabecera titulo="Carrocería" />
            <TarjetaCuerpo className="space-y-0">
              <Dato etiqueta="Catálogo" valor={plantilla.tipo ? `${plantilla.tipo.nombre} (${plantilla.tipo.codigo})` : null} />
              <Dato etiqueta="Tipo" valor={tipoUnidad ? TIPO_UNIDAD[tipoUnidad] ?? tipoUnidad : null} />
              <Dato etiqueta="Capacidad habitual" valor={capacidad} />
              <Dato etiqueta="Transcrita de" valor={plantilla.fuentes.length ? plantilla.fuentes.join(', ') : null} />
              <Dato etiqueta="Líneas" valor={lineas} />
              <Dato etiqueta="Accesorios" valor={plantilla.accesorios.length} />
            </TarjetaCuerpo>
          </Tarjeta>

          <Tarjeta>
            <TarjetaCabecera
              titulo="Verificación y funcionamiento"
              ayuda="Los pasos que el taller recorre con esta carrocería; bajan a la OT al aprobarla."
            />
            <TarjetaCuerpo className="p-0">
              {plantilla.verificacion.length === 0 ? (
                <div className="px-4 py-4">
                  <SinDatos compacto titulo="Sin lista propia" descripcion="La OT usa la genérica." />
                </div>
              ) : (
                <ol className="divide-y divide-borde">
                  {plantilla.verificacion.map((v) => (
                    <li key={v.numero} className="flex gap-3 px-4 py-2 text-sm">
                      <span className="tabular w-6 shrink-0 text-right text-texto-suave">{v.numero}</span>
                      <span className="text-texto">{v.descripcion}</span>
                    </li>
                  ))}
                </ol>
              )}
            </TarjetaCuerpo>
          </Tarjeta>
        </div>

        <div className="space-y-5 lg:col-span-2">
          <Tarjeta>
            <TarjetaCabecera
              titulo="Equipamiento"
              ayuda="Lo que la casa promete con esta carrocería. «Sin el accesorio» es el porta que se entrega vacío."
            />
            <TarjetaCuerpo className="p-0">
              {plantilla.accesorios.length === 0 ? (
                <div className="px-4 py-4">
                  <SinDatos compacto titulo="Esta ficha no lista accesorios" />
                </div>
              ) : (
                <ul className="divide-y divide-borde">
                  {plantilla.accesorios.map((a) => (
                    <li key={a.orden} className="flex items-center gap-3 px-4 py-2 text-sm">
                      <span className="tabular w-16 shrink-0 text-right text-texto-suave">
                        {cantidad(a.cantidad)} {a.unidad}
                      </span>
                      <span className="flex-1 text-texto">{a.descripcion}</span>
                      {!a.incluye_el_accesorio && <Insignia tono="aviso">Sin el accesorio</Insignia>}
                    </li>
                  ))}
                </ul>
              )}
            </TarjetaCuerpo>
          </Tarjeta>

          {!anchaEntera && fichaTecnica}
        </div>

        {anchaEntera && fichaTecnica}
      </div>
    </>
  )
}

function Lineas({ lineas }: { lineas: LineaPlantilla[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {lineas.map((l) => (
        <li key={`${l.orden_seccion}-${l.orden_linea}`} className="flex gap-2">
          <span aria-hidden className="text-texto-tenue">–</span>
          <span className="text-texto">
            {l.etiqueta && <span className="font-medium">{l.etiqueta}: </span>}
            {l.detalle}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor?: string | number | null }) {
  return (
    <div className="flex justify-between gap-4 border-b border-borde py-2 text-sm last:border-0">
      <span className="text-texto-suave">{etiqueta}</span>
      <span className="text-right font-medium text-texto">{valor ?? '—'}</span>
    </div>
  )
}
