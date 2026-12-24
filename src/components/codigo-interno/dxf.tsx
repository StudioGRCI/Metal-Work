import { Download, FileArchive } from 'lucide-react'
import type { ReactNode } from 'react'

import { MiniaturaDxf } from '@/components/archivos/miniatura-dxf'
import { LecturaDelAviso, subidoPor } from '@/components/codigo-interno/quien-subio-y-quien-leyo'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import type { DxfDeCodigo } from '@/lib/datos/diseno-codigos'
import type { QuienSubioYQuienLeyo } from '@/lib/datos/quien-subio-y-quien-leyo'
import { fechaHora, tamanoArchivo } from '@/lib/format'

/** Los archivos de un mismo envío juntos, en el orden en que llegaron los envíos y por nombre adentro. */
function porEnvio(archivos: DxfDeCodigo[]) {
  const grupos = new Map<string, DxfDeCodigo[]>()
  for (const d of archivos) grupos.set(d.envio, [...(grupos.get(d.envio) ?? []), d])
  return [...grupos.values()].map((g) => g.sort((a, b) => a.nombre_archivo.localeCompare(b.nombre_archivo, 'es', { numeric: true })))
}

/** Cuándo llegó el envío: el primero de sus archivos, no el primero por nombre. */
function llegada(grupo: DxfDeCodigo[]) {
  return grupo.reduce((antes, d) => (d.subido_en < antes ? d.subido_en : antes), grupo[0].subido_en)
}

/**
 * Los DXF de un código para el corte (migración 20261106100000): qué traen, cada
 * pieza dibujada —al tocarla se ve en grande (`VisorDeArchivos`)—, su descarga
 * con su nombre y cuándo se subió. Los que Diseño
 * subió juntos van bajo una sola descripción y, si son muchos, plegados. Diseño pone en `acciones` el
 * botón para quitarlo; Maestranza solo los descarga. Diseño
 * pasa `lecturas`: quién subió cada envío y si cada área leyó su aviso.
 */
export function ListaDxf({
  archivos,
  acciones,
  accionesDeEnvio,
  lecturas,
}: {
  archivos: DxfDeCodigo[]
  acciones?: (d: DxfDeCodigo) => ReactNode
  accionesDeEnvio?: (grupo: DxfDeCodigo[]) => ReactNode
  /** Solo para Diseño: por envío, quién lo subió y si Maestranza leyó su aviso. */
  lecturas?: Map<string, QuienSubioYQuienLeyo>
}) {
  return (
    <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
      {porEnvio(archivos).map((grupo) => {
        const v = lecturas?.get(grupo[0].envio)
        return (
        <li key={grupo[0].envio} className="p-3" data-envio={grupo[0].envio} data-fila-de={grupo.map((d) => d.id).join(' ')}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium wrap-anywhere text-texto">{grupo[0].descripcion}</p>
              {!v && (
                <p className="text-xs text-texto-suave">
                  {grupo.length === 1 ? '1 archivo' : `${grupo.length} archivos`} · {fechaHora(llegada(grupo))}
                </p>
              )}
            </div>
            {accionesDeEnvio?.(grupo)}
          </div>
          {/* Con quién subió y quién leyó, a todo el ancho de la fila: al lado de «Quitar los N» no cabe en el teléfono. */}
          {v && (
            <div className="mt-1 space-y-1">
              <p className="text-xs text-texto-suave">
                {grupo.length === 1 ? '1 archivo' : `${grupo.length} archivos`} · {subidoPor(v, grupo.length === 1 ? 'subido' : 'subidos')}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <LecturaDelAviso areas={v.areas} />
              </div>
            </div>
          )}
          {/* Se pasa de una pieza a otra sin salir del visor. */}
          <div className="mt-2" data-visor-grupo={grupo[0].descripcion}>
            {grupo.length > A_LA_VISTA ? (
              // Sin caja: el marco le quitaba 26 px al nombre, que en el teléfono ya va en dos renglones.
              // El lector oye de qué envío es: con varios, los pliegues decían lo mismo.
              <Pliegue titulo={<>Ver los {grupo.length} archivos<span className="sr-only"> de {grupo[0].descripcion}</span></>}>
                <Piezas archivos={grupo} acciones={acciones} />
              </Pliegue>
            ) : (
              <Piezas archivos={grupo} acciones={acciones} />
            )}
          </div>
        </li>
        )
      })}
    </ul>
  )
}

/**
 * Hasta cuántas piezas de un envío van a la vista; con más, el envío va plegado:
 * los 48 de un código llenaban media página de Planos y las etapas del siguiente
 * quedaban al fondo. Qué es, cuántos trae y quién lo leyó se ven sin abrirlo.
 */
const A_LA_VISTA = 5

function Piezas({ archivos, acciones }: { archivos: DxfDeCodigo[]; acciones?: (d: DxfDeCodigo) => ReactNode }) {
  return (
    <ul className="grid gap-x-4 gap-y-1 lg:grid-cols-2 min-[1700px]:grid-cols-3">
      {archivos.map((d) => {
        const seDibuja = /\.dxf$/i.test(d.nombre_archivo)
        const nombre = (
          <span className="min-w-0 flex-1 py-1">
            <span className="block text-xs wrap-anywhere text-texto group-hover/pieza:text-acento sm:text-sm">{d.nombre_archivo}</span>
            <span className="tabular block text-xs text-texto-suave">{tamanoArchivo(d.tamano_bytes)}</span>
          </span>
        )
        return (
          <li key={d.id} className="flex items-center gap-2 rounded-[var(--radius-base)] hover:bg-superficie-2" data-dxf={d.nombre_archivo}>
            {seDibuja ? (
              <a href={d.url} data-visor="" data-visor-nombre={d.nombre_archivo} className="group/pieza flex min-h-14 min-w-0 flex-1 items-center gap-3" title="Ver el dibujo">
                <MiniaturaDxf url={d.url} nombre={d.nombre_archivo} bytes={d.tamano_bytes} />
                {nombre}
              </a>
            ) : (
              <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3">
                <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-[var(--radius-base)] border border-borde bg-superficie-2 text-texto-suave">
                  <FileArchive className="size-5" />
                </span>
                {nombre}
              </div>
            )}
            <a
              href={d.url}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-base)] text-sm text-acento hover:underline"
              aria-label={`Descargar ${d.nombre_archivo}`}
            >
              <Download aria-hidden className="size-4" />
              <span className="hidden sm:inline">Descargar</span>
            </a>
            {acciones?.(d)}
          </li>
        )
      })}
    </ul>
  )
}
