import Link from 'next/link'

import { ListaDxf } from '@/components/codigo-interno/dxf'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { VisorDeDocumentos } from '@/components/ui/visor-de-documentos'
import { archivosDelCodigo, REPORTES_CON_FOTOS, type FotosDelCodigo } from '@/lib/datos/archivos-del-codigo'
import { puede, type PerfilSesion } from '@/lib/sesion'

/** Los reportes cuyas fotos se ven sin abrir el pliegue: una unidad de tres meses trae más de cincuenta. */
const A_LA_VISTA = 6

const DXF_APARTE = 'Los DXF para el corte los abren Diseño, Maestranza y Gerencia.'

/**
 * Lo que se puede abrir de un código en un solo lugar: sus documentos con
 * la vista previa al lado, los DXF dibujados y las fotos de sus reportes y de
 * su ingreso a la planta. Solo lectura: cada archivo lo sube el área que lo hace.
 */
export async function VistaArchivos({ codigo, perfil }: { codigo: string; perfil: PerfilSesion }) {
  const { documentos, dxf, fotos, faltanReportes, sinLeer } = await archivosDelCodigo(codigo, perfil)
  // La misma puerta que el archivo (`/planos/dxf/[id]`): a Administración la base no le da ninguno, y no se nota que faltan.
  const veDxf = puede(perfil, ['diseno.codigos', 'codigos_internos.area', 'diseno.ver_dxf'])
  const cuantasFotos = fotos.reduce((n, g) => n + g.fotos.length, 0)
  const partes = [
    { id: 'archivos-documentos', titulo: 'Documentos', cuantos: documentos.length },
    { id: 'archivos-dxf', titulo: 'DXF para el corte', cuantos: dxf.length },
    { id: 'archivos-fotos', titulo: 'Fotos', cuantos: cuantasFotos },
  ].filter((p) => p.cuantos > 0)

  return (
    <>
      {sinLeer.length > 0 && (
        <p role="alert" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-archivos-sin-leer="">
          Esta vez no se pudo leer: {enLista(sinLeer)}. Lo demás está completo; vuelve a cargar la página para verlo todo.
        </p>
      )}
      {partes.length > 1 && (
        <nav aria-label="Archivos de este código" className="flex flex-wrap gap-2">
          {partes.map((p) => (
            <a
              key={p.id}
              href={`#${p.id}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-base)] border border-borde bg-superficie px-3 text-sm font-medium text-texto hover:border-borde-fuerte pointer-fine:min-h-9"
            >
              {p.titulo} <span className="tabular font-normal text-texto-suave">{p.cuantos}</span>
            </a>
          ))}
        </nav>
      )}
      {partes.length === 0 && sinLeer.length === 0 && (
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo="Este código no tiene archivos que tu puesto pueda abrir"
            descripcion={
              veDxf
                ? 'Aquí se juntan los planos y los DXF de Diseño, la OT, la cotización, la factura, los trámites y las fotos de los reportes, según los sube cada área.'
                : `Aquí se juntan los planos, la OT, la cotización, la factura, los trámites y las fotos del ingreso, según los sube cada área. ${DXF_APARTE}`
            }
          />
        </Tarjeta>
      )}
      {documentos.length > 0 && (
        <div id="archivos-documentos">
          <VisorDeDocumentos documentos={documentos} de="este código" aparte={veDxf ? '' : DXF_APARTE} />
        </div>
      )}
      {dxf.length > 0 && (
        <Tarjeta id="archivos-dxf">
          <TarjetaCabecera titulo="DXF para el corte" descripcion={`${dxf.length} ${dxf.length === 1 ? 'archivo' : 'archivos'}`} ayuda="Los que cargó Diseño, por envío. Toca una pieza para verla en grande con sus medidas." />
          <TarjetaCuerpo>
            <ListaDxf archivos={dxf} />
          </TarjetaCuerpo>
        </Tarjeta>
      )}
      {fotos.length > 0 && (
        <Tarjeta id="archivos-fotos">
          <TarjetaCabecera
            titulo="Fotos"
            descripcion={`${cuantasFotos} ${cuantasFotos === 1 ? 'foto' : 'fotos'}, las más recientes primero${faltanReportes ? `. De los reportes diarios, las de los últimos ${REPORTES_CON_FOTOS}: las anteriores están en Reportes diarios` : ''}`}
            ayuda={
              puede(perfil, ['reporte_diario.ver', 'reporte_diario.registrar'])
                ? 'Las de los reportes diarios y las del ingreso y la salida de la planta.'
                : 'Las del ingreso y la salida de la planta. Las de los reportes diarios las abren Gerencia y el área que los hace.'
            }
          />
          <TarjetaCuerpo>
            <div className="space-y-4">
              {fotos.slice(0, A_LA_VISTA).map((g) => (
                <GrupoDeFotos key={g.id} grupo={g} />
              ))}
              {fotos.length > A_LA_VISTA && (
                <Pliegue titulo={fotos.length - A_LA_VISTA === 1 ? 'Ver las del día que falta' : `Ver las de ${fotos.length - A_LA_VISTA} registros anteriores`}>
                  <div className="space-y-4">
                    {fotos.slice(A_LA_VISTA).map((g) => (
                      <GrupoDeFotos key={g.id} grupo={g} />
                    ))}
                  </div>
                </Pliegue>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>
      )}
    </>
  )
}

const enLista = (cosas: string[]) => (cosas.length === 1 ? cosas[0] : `${cosas.slice(0, -1).join(', ')} y ${cosas.at(-1)}`)

function GrupoDeFotos({ grupo }: { grupo: FotosDelCodigo }) {
  return (
    <section className="space-y-2" data-fotos-de={grupo.id}>
      {grupo.href ? (
        <Link href={grupo.href} className="group inline-flex min-h-11 flex-col justify-center pointer-fine:min-h-0">
          <span className="text-sm font-medium wrap-anywhere text-acento group-hover:underline">{grupo.titulo}</span>
          <span className="text-xs text-texto-suave">{grupo.detalle}</span>
        </Link>
      ) : (
        <div>
          <p className="text-sm font-medium wrap-anywhere text-texto">{grupo.titulo}</p>
          <p className="text-xs text-texto-suave">{grupo.detalle}</p>
        </div>
      )}
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8" data-visor-grupo={`${grupo.titulo} · ${grupo.detalle}`}>
        {grupo.fotos.map((f, i) => (
          <li key={f.id}>
            {f.url ? (
              <a href={f.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage, no pasa por el optimizador */}
                <img src={f.url} alt={`Foto ${i + 1} de ${grupo.fotos.length}`} className="aspect-square w-full object-cover" loading="lazy" />
              </a>
            ) : (
              <p className="flex aspect-square items-center justify-center rounded-[var(--radius-base)] border border-borde p-2 text-center text-xs text-texto-suave">No se pudo abrir ahora</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
