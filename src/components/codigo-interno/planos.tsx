import { FileText } from 'lucide-react'
import type { ReactNode } from 'react'

import { BASE_BOTON, TAMANOS, VARIANTES } from '@/components/ui/boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { LecturaDelAviso, avisoEnPalabras, subidoPor } from '@/components/codigo-interno/quien-subio-y-quien-leyo'
import type { PlanoDeCodigo, RevisionDePlano } from '@/lib/datos/diseno-codigos'
import type { QuienSubioYQuienLeyo } from '@/lib/datos/quien-subio-y-quien-leyo'
import { fecha, fechaHora, tamanoArchivo, porcentajeCorto } from '@/lib/format'
import { cn } from '@/lib/utils'

/** El PDF se abre por la ruta que pide el enlace firmado en el momento del toque. */
export function enlacePdfPlano(revision: string) {
  return `/planos/archivo/${revision}`
}

/**
 * Los planos de un código por área, con su revisión vigente, si el área la
 * recibió y lo que cambió. La usan Diseño, el supervisor y Gerencia: cada uno
 * pone sus botones en `acciones`. Los anulados van al final, con su motivo.
 * Diseño pasa `lecturas`: quién subió cada revisión y si el área leyó su aviso.
 */
export function ListaPlanos({
  planos,
  historial,
  acciones,
  avisarSinPeso = false,
  lecturas,
}: {
  planos: PlanoDeCodigo[]
  /** Las revisiones de los planos que tienen más de una, por plano. */
  historial?: Map<string, RevisionDePlano[]>
  acciones?: (plano: PlanoDeCodigo) => ReactNode
  /** Solo para Diseño, que es quien le pone el porcentaje: el plano sin él sale con aviso. */
  avisarSinPeso?: boolean
  /** Solo para Diseño: por id de revisión, quién la subió y si el área leyó su aviso. */
  lecturas?: Map<string, QuienSubioYQuienLeyo>
}) {
  const vigentes = planos.filter((p) => !p.anulado_en)
  const anulados = planos.filter((p) => p.anulado_en)
  const areas = [...new Set(vigentes.map((p) => p.area))]
  return (
    <div className="space-y-4">
      {areas.map((area) => {
        const deArea = vigentes.filter((p) => p.area === area)
        const porRecibir = deArea.filter((p) => !p.recibido_en).length
        return (
          <section key={area} aria-label={`Planos para ${area}`} data-area={area}>
            <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-texto">
              {area}
              <span className="text-xs font-normal text-texto-suave">
                {deArea.length} {deArea.length === 1 ? 'plano' : 'planos'}
                {porRecibir > 0 && ` · ${porRecibir} por recibir`}
              </span>
            </h3>
            <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
              {deArea.map((p) => (
                <FilaPlano
                  key={p.id}
                  plano={p}
                  anteriores={historial?.get(p.id)?.filter((r) => r.id !== p.revision_id)}
                  acciones={acciones?.(p)}
                  avisarSinPeso={avisarSinPeso}
                  lecturas={lecturas}
                />
              ))}
            </ul>
          </section>
        )
      })}
      {anulados.length > 0 && (
        <Pliegue titulo={`${anulados.length} ${anulados.length === 1 ? 'plano anulado' : 'planos anulados'}`} enCaja className="text-sm">
          <ul className="space-y-2">
            {anulados.map((p) => (
              <li key={p.id} data-plano={p.id} data-fila-de={p.id}>
                <p className="text-texto line-through">
                  {p.numero} · {p.nombre} <span className="text-texto-suave">({p.area})</span>
                </p>
                <p className="text-xs text-texto-suave">
                  Anulado el {fecha(p.anulado_en)}: {p.motivo_anulacion}
                </p>
              </li>
            ))}
          </ul>
        </Pliegue>
      )}
    </div>
  )
}

function FilaPlano({
  plano: p,
  anteriores,
  acciones,
  avisarSinPeso,
  lecturas,
}: {
  plano: PlanoDeCodigo
  anteriores?: RevisionDePlano[]
  acciones?: ReactNode
  avisarSinPeso: boolean
  lecturas?: Map<string, QuienSubioYQuienLeyo>
}) {
  const vigente = p.revision_id ? lecturas?.get(p.revision_id) : undefined
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 p-3" data-plano={p.id} data-fila-de={p.id}>
      {/* Con su ancho: en el teléfono los botones bajan, en vez de dejarle al nombre una palabra por renglón. */}
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="font-medium text-texto">
          <span className="font-mono">{p.numero}</span> · {p.nombre}{' '}
          <span className="text-xs font-normal text-texto-suave">
            R{p.revision}
            {p.revisiones > 1 && ` de ${p.revisiones}`}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {p.peso === null ? (
            avisarSinPeso && <Insignia tono="aviso">Sin % de la unidad</Insignia>
          ) : (
            <Insignia tono="neutro">
              <span className="tabular">{porcentajeCorto(p.peso)}</span> de la unidad
            </Insignia>
          )}
          {p.recibido_en ? (
            <Insignia tono="exito">
              Recibido{p.recibido_por_area ? ` por ${p.recibido_por_area}` : ''} el {fecha(p.recibido_en)}
            </Insignia>
          ) : (
            <Insignia tono="aviso">{p.revision > 1 ? `R${p.revision} por recibir` : 'Por recibir'}</Insignia>
          )}
          <span className="text-texto-suave">
            {vigente ? subidoPor(vigente) : `Subido el ${fechaHora(p.subido_en)}`}
            {p.revision_id && p.tamano_bytes ? ` · ${tamanoArchivo(p.tamano_bytes)}` : ''}
          </span>
          {vigente && <LecturaDelAviso areas={vigente.areas} />}
        </div>
        {p.cambios && <p className="text-xs text-texto">Cambió: {p.cambios}</p>}
        {p.observacion && <p className="text-xs text-texto-suave">{p.observacion}</p>}
        {anteriores && anteriores.length > 0 && (
          <Pliegue titulo={`Revisiones anteriores (${anteriores.length})`} className="text-xs">
            <ul className="space-y-1">
              {anteriores.map((r) => {
                const v = lecturas?.get(r.id)
                return (
                  <li key={r.id} data-revision={r.revision}>
                    <a href={enlacePdfPlano(r.id)} target="_blank" rel="noopener" data-visor-nombre={`Plano ${p.numero} · ${p.nombre}`} data-visor-detalle={`Revisión anterior: R${r.revision}`} className="inline-flex min-h-11 min-w-8 items-center text-acento hover:underline pointer-fine:min-h-0">
                      R{r.revision}
                    </a>{' '}
                    <span className="text-texto-suave">
                      {v ? subidoPor(v, 'subida', fecha) : `del ${fecha(r.subido_en)}`}
                      {r.recibido_en ? ` · recibida el ${fecha(r.recibido_en)}` : ' · no se recibió'}
                      {v && v.areas.map((a) => ` · ${avisoEnPalabras(a, fecha).texto}`).join('')}
                      {r.cambios && ` · ${r.cambios}`}
                    </span>
                  </li>
                )
              })}
            </ul>
          </Pliegue>
        )}
      </div>
      {(p.revision_id || acciones) && (
        <div className="flex flex-wrap items-center gap-2">
          {/* Un <a>, no `EnlaceBoton`: el <Link> de Next pediría el PDF al ver la fila. */}
          {p.revision_id && (
            <a
              href={enlacePdfPlano(p.revision_id)}
              target="_blank"
              rel="noopener"
              data-visor-nombre={`Plano ${p.numero} · ${p.nombre}`}
              data-visor-detalle={`Revisión ${p.revision} · ${p.area}`}
              className={cn(BASE_BOTON, VARIANTES.contorno, TAMANOS.sm)}
            >
              <FileText aria-hidden className="size-4" />
              Abrir PDF
            </a>
          )}
          {acciones}
        </div>
      )}
    </li>
  )
}
