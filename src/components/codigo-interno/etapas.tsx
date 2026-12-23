import type { ReactNode } from 'react'

import { CronogramaDeEtapa } from '@/components/codigo-interno/cronograma'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import type { EtapaDeCodigo, PlanoDeActividad } from '@/lib/datos/diseno-codigos'
import type { EtapaEntreAreas } from '@/lib/datos/tiempos-entrega'
import { fueraDelPlazo } from '@/lib/dominio/cronograma'
import { AREAS_DE_PLANOS, estadoEtapa, plazoEtapa } from '@/lib/dominio/diseno-codigos'
import { plazoEnPalabras, SEMAFORO_DE_CODIGO, type Semaforo } from '@/lib/dominio/tiempos-entrega'
import { fecha } from '@/lib/format'

const AREAS_QUE_REPORTAN: readonly string[] = AREAS_DE_PLANOS

/**
 * «2 de 6 terminadas · 1 vencida»: lo que Gerencia lee primero. Cuentan las
 * etapas de arriba, como el avance. La vencida cuenta una vez, ella y las
 * actividades que lleva dentro, igual que en las listas y en Tiempos de entrega
 * (migración 20270111100000): si no, arriba decía «1 vencida» y aquí «5».
 */
export function resumenEtapas(etapas: EtapaDeCodigo[], hoy: string): string {
  const arriba = etapas.filter((e) => !e.padre_id)
  const terminadas = arriba.filter((e) => e.fin_real).length
  const vencidas = new Set(etapas.filter((e) => plazoEtapa(e, hoy).tono === 'peligro').map((e) => e.padre_id ?? e.id)).size
  return [`${terminadas} de ${arriba.length} ${arriba.length === 1 ? 'terminada' : 'terminadas'}`, vencidas > 0 && `${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}`]
    .filter(Boolean)
    .join(' · ')
}

/** Dónde está la etapa entre las de su nivel: para las flechas de subir y bajar. */
export type LugarDeEtapa = { primera: boolean; ultima: boolean; subetapas: EtapaDeCodigo[] }

/**
 * Las etapas de arriba con sus subetapas debajo. Una subetapa cuya etapa de
 * arriba no viene en la lista (otra área) va como de arriba.
 */
export function etapasConSubetapas(etapas: EtapaDeCodigo[]): { etapa: EtapaDeCodigo; subetapas: EtapaDeCodigo[] }[] {
  const ids = new Set(etapas.map((e) => e.id))
  const arriba = etapas.filter((e) => !e.padre_id || !ids.has(e.padre_id))
  return arriba.map((etapa) => ({ etapa, subetapas: etapas.filter((s) => s.padre_id === etapa.id) }))
}

/**
 * Las etapas de un código en su orden, como la hoja «Control de plazos»: lo
 * planeado, lo real, el semáforo contra la fecha comprometida y lo que dice el
 * reporte diario del área. Las subetapas que agregó cada área van debajo de su
 * etapa. Diseño y el supervisor ponen sus botones en `acciones`.
 */
export function ListaEtapas({
  etapas,
  hoy,
  limite,
  responsables,
  acciones,
  conPlanosConPeso = false,
  semaforos,
  cronograma,
  planosDe,
  editable = false,
  entreAreas,
}: {
  etapas: EtapaDeCodigo[]
  hoy: string
  /** El último día que todavía es «por vencer», de la base (`limitePorVencer`). */
  limite?: string | null
  /** Quién lleva cada etapa, por su id: lo asigna Recursos Humanos (`responsablesDeEtapas`). */
  responsables?: ReadonlyMap<string, { nombre: string }>
  acciones?: (etapa: EtapaDeCodigo, lugar: LugarDeEtapa) => ReactNode
  /** El código tiene planos con % de la unidad: su avance no entra al de la etapa, y se dice. */
  conPlanosConPeso?: boolean
  /**
   * El semáforo del tablero de tiempos de entrega de cada etapa abierta, por su
   * id, con los días hábiles (`etapas_abiertas_de_mi_area`). Con él, el plazo
   * de esa etapa es el del tablero y no se cuenta aquí en días corridos.
   */
  semaforos?: ReadonlyMap<string, { semaforo: Semaforo; dias_habiles: number | null }>
  /**
   * Los días de taller del tramo de estas etapas (`diasDeTallerDeLosTramos`): con
   * ellos, debajo de cada etapa con su plazo va el cronograma de sus
   * actividades (migración 20261204200000).
   */
  cronograma?: { dias: readonly string[] }
  /** Los planos de Diseño de cada actividad, por su id (`planosDeActividades`). */
  planosDe?: ReadonlyMap<string, PlanoDeActividad[]>
  /** La mira el supervisor que arma el cronograma: el vacío le dice qué hacer. */
  editable?: boolean
  /**
   * Lo de las reglas 9 y 10 de «Entre áreas» de cada etapa de arriba
   * (`etapasEntreAreas`): si espera que Recursos Humanos la confirme o decida
   * su plazo. Sin él, la etapa sale como antes.
   */
  entreAreas?: ReadonlyMap<string, EtapaEntreAreas>
}) {
  const grupos = etapasConSubetapas(etapas)
  return (
    <ol className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
      {grupos.map(({ etapa, subetapas }, i) => (
        <li key={etapa.id}>
          <FilaEtapa
            e={etapa}
            numero={`${i + 1}.`}
            hoy={hoy}
            limite={limite}
            responsable={responsables?.get(etapa.id)?.nombre ?? null}
            conPlanosConPeso={conPlanosConPeso}
            delTablero={semaforos?.get(etapa.id)}
            entreAreas={entreAreas?.get(etapa.id)}
            acciones={acciones?.(etapa, { primera: i === 0, ultima: i === grupos.length - 1, subetapas })}
          />
          {subetapas.length > 0 && (
            <ol aria-label={`Actividades de ${etapa.nombre}`} className="ml-6 border-l-2 border-borde pb-1">
              {subetapas.map((s, j) => (
                <li key={s.id} className="border-t border-borde first:border-t-0">
                  <FilaEtapa
                    e={s}
                    numero={`${i + 1}.${j + 1}`}
                    hoy={hoy}
                    limite={limite}
                    responsable={responsables?.get(s.id)?.nombre ?? null}
                    conPlanosConPeso={conPlanosConPeso}
                    delTablero={semaforos?.get(s.id)}
                    sub
                    planos={planosDe?.get(s.id)}
                    fuera={fueraDelPlazo(s, etapa)}
                    acciones={acciones?.(s, { primera: j === 0, ultima: j === subetapas.length - 1, subetapas: [] })}
                  />
                </li>
              ))}
            </ol>
          )}
          {cronograma && etapa.inicio_plan && etapa.fin_plan && (subetapas.length > 0 || editable) && (
            <CronogramaDeEtapa
              etapa={etapa}
              actividades={subetapas}
              diasDeTaller={cronograma.dias}
              hoy={hoy}
              editable={editable}
              entreAreas={entreAreas ? (entreAreas.get(etapa.id) ?? null) : undefined}
            />
          )}
        </li>
      ))}
    </ol>
  )
}

function FilaEtapa({
  e,
  numero,
  hoy,
  limite,
  responsable,
  conPlanosConPeso,
  sub = false,
  acciones,
  delTablero,
  planos,
  fuera = false,
  entreAreas,
}: {
  e: EtapaDeCodigo
  numero: string
  hoy: string
  limite?: string | null
  responsable: string | null
  conPlanosConPeso: boolean
  sub?: boolean
  acciones?: ReactNode
  delTablero?: { semaforo: Semaforo; dias_habiles: number | null }
  /** Los planos de Diseño que el área conectó a esta actividad. */
  planos?: readonly PlanoDeActividad[]
  /** La actividad se sale del plazo de su etapa. */
  fuera?: boolean
  entreAreas?: EtapaEntreAreas
}) {
  const estado = estadoEtapa(e)
  // La etapa abierta con su semáforo del tablero lo dice igual que el tablero
  // y que «Sin reporte de hoy»: el mismo color y los mismos días hábiles.
  const plazo =
    delTablero && !e.fin_real
      ? {
          etiqueta: plazoEnPalabras(delTablero.semaforo, delTablero.dias_habiles, { fechaPlan: e.fin_plan, hoy }),
          tono: SEMAFORO_DE_CODIGO[delTablero.semaforo].tono,
        }
      : plazoEtapa(e, hoy, limite)
  // En el teléfono los botones van debajo: al lado dejaban el nombre en 60 px (auditoría del 27/10/2026).
  return (
    <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between" data-etapa={e.nombre} data-subetapa={sub || undefined} data-fila-de={e.id}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular text-xs text-texto-suave">{numero}</span>
          <p className={sub ? 'text-sm text-texto' : 'font-medium text-texto'}>{e.nombre}</p>
          {!sub && <span className="text-xs text-texto-suave">{e.area ?? 'Sin área del taller'}</span>}
          {!sub && e.de_area && !entreAreas?.por_confirmar && <span className="text-xs text-texto-tenue">la agregó el área</span>}
          {/* Regla 9: la armó el área y Recursos Humanos todavía no la confirma. */}
          {!sub && entreAreas?.por_confirmar && (
            <Insignia tono="aviso" data-por-confirmar>
              Por confirmar por RR. HH.
            </Insignia>
          )}
          {/* Regla 10: tiene actividades fuera de su plazo y Recursos Humanos decide si lo amplía. */}
          {!sub && entreAreas?.plazo_pendiente && (
            <Insignia tono="aviso" data-plazo-pendiente>
              RR. HH. decide si amplía el plazo
            </Insignia>
          )}
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          <Insignia tono={plazo.tono}>{plazo.etiqueta}</Insignia>
          {fuera && <Insignia tono="aviso">Fuera del plazo del área</Insignia>}
        </div>
        <p className="text-xs text-texto-suave">
          Plan: {e.inicio_plan ? fecha(e.inicio_plan) : 'sin inicio'} → {e.fin_plan ? fecha(e.fin_plan) : 'sin fecha comprometida'}
          {(e.inicio_real || e.fin_real) && (
            <span className="text-texto">
              {' '}
              · Real: {e.inicio_real ? fecha(e.inicio_real) : '—'} → {e.fin_real ? fecha(e.fin_real) : 'en curso'}
            </span>
          )}
        </p>
        {/* El reporte diario lo suben las áreas de producción; de Diseño o de Calidad no se espera.
            La subetapa es de la misma área que su etapa: el reporte ya se dice arriba. */}
        {!sub && e.area_id && (e.reportes > 0 || (e.area_codigo !== null && AREAS_QUE_REPORTAN.includes(e.area_codigo))) && (
          <div className={e.avance_reportado !== null ? 'grid max-w-md grid-cols-[1fr_6.5rem] items-center gap-3 text-xs' : 'text-xs'}>
            <span className="text-texto-suave">
              {/* El reporte es del área en el código, no de la etapa: con dos juegos de
                  planos o subetapas, la que no empezó no lo toma (migración 20261106100000). */}
              {e.reportes > 0 && !e.inicio_real && !e.fin_real && e.avance_reportado === null
                ? `Todavía no empieza: el reporte diario de ${e.area} cuenta para esta etapa desde que empiece`
                : e.reportes > 0
                ? `${e.reportes} ${e.reportes === 1 ? 'reporte diario' : 'reportes diarios'} de ${e.area}, ${
                    e.primer_reporte === e.ultimo_reporte ? `el ${fecha(e.ultimo_reporte)}` : `del ${fecha(e.primer_reporte)} al ${fecha(e.ultimo_reporte)}`
                  }`
                : `${e.area} no subió reportes de este código`}
              {conPlanosConPeso &&
                e.reportes > 0 &&
                (e.inicio_real || e.fin_real || e.avance_reportado !== null) &&
                (e.avance_reportado !== null
                  ? ' · sin los planos con % de la unidad, que cuentan aparte'
                  : ' · solo reportó planos con % de la unidad, que cuentan aparte')}
            </span>
            {e.avance_reportado !== null && <Progreso valor={e.avance_reportado} alto="sm" mostrarValor etiqueta={`Avance reportado de ${e.nombre}`} />}
          </div>
        )}
        {planos && planos.length > 0 && (
          <p className="text-xs" data-planos-de-la-actividad={planos.length}>
            <span className="text-texto-suave">{planos.length === 1 ? 'Plano: ' : 'Planos: '}</span>
            {planos.some((p) => p.numero) ? (
              <span className="text-texto">
                {planos.map((p, i) => (
                  <span key={p.plano_id}>
                    {i > 0 && ' · '}
                    {p.numero ? `${p.numero} ${p.nombre ?? ''}`.trim() : 'otro'}
                    {/* Diseño lo anuló después: el taller no se ordena con un plano que ya no vale. */}
                    {p.anulado && (
                      <span className="text-aviso" data-plano-anulado>
                        {' '}
                        (anulado por Diseño)
                      </span>
                    )}
                  </span>
                ))}
              </span>
            ) : (
              // Quien no ve los planos (Recursos Humanos) sabe que los hay, no cuáles.
              <span className="text-texto">{planos.length} de Diseño</span>
            )}
          </p>
        )}
        {!sub && entreAreas?.confirmada_en && !entreAreas.por_confirmar && (
          <p className="text-xs text-texto-suave" data-confirmada={entreAreas.confirmada_en}>
            La armó {entreAreas.armada_por_puesto ?? 'el área'} y Recursos Humanos la confirmó el {fecha(entreAreas.confirmada_en)}.
          </p>
        )}
        {!sub && entreAreas?.plazo_no_ampliado_en && !entreAreas.plazo_pendiente && (
          <p className="text-xs text-texto" data-plazo-no-ampliado>
            <span className="text-texto-suave">Recursos Humanos no amplió el plazo el {fecha(entreAreas.plazo_no_ampliado_en)}: </span>
            {entreAreas.plazo_no_ampliado_motivo}
          </p>
        )}
        {e.nota && <p className="text-xs text-texto">Nota: {e.nota}</p>}
        {responsable && (
          <p className="text-xs" data-responsable={responsable}>
            <span className="text-texto-suave">La lleva: </span>
            <span className="font-medium text-texto">{responsable}</span>
          </p>
        )}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-1">{acciones}</div>}
    </div>
  )
}
