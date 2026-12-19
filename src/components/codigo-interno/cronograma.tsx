import { CalendarRange } from 'lucide-react'

import { CajaQueAbreEnHoy } from '@/components/codigo-interno/caja-que-abre-en-hoy'
import { SinDatos } from '@/components/ui/tabla'
import {
  barraEnLosDias,
  diaDeLaSemana,
  diaYMes,
  diasDelPlazo,
  diasEnTramos,
  diasLibres,
  fueraDelPlazo,
  mesCorto,
  plazoDeMasDeUnAnio,
  type ConFechas,
} from '@/lib/dominio/cronograma'
import { cantidad, fecha } from '@/lib/format'
import type { EtapaEntreAreas } from '@/lib/datos/tiempos-entrega'

/** Lo que el cronograma necesita de cada actividad. */
export type ActividadDelCronograma = ConFechas & {
  id: string
  nombre: string
  inicio_real: string | null
  fin_real: string | null
}

type Tono = 'terminada' | 'en-curso' | 'vencida' | 'por-empezar'

// Los pares de la insignia (fondo suave y su texto): el `-texto` de cada tono es
// para el fondo lleno, y sobre el suave no se leía (1,2:1 en claro).
const BARRA: Record<Tono, { clase: string; etiqueta: string }> = {
  'por-empezar': { clase: 'border-borde-fuerte bg-neutro-suave text-texto', etiqueta: 'Por empezar' },
  'en-curso': { clase: 'border-acento bg-acento-suave text-acento', etiqueta: 'En proceso' },
  terminada: { clase: 'border-exito bg-exito-suave text-exito', etiqueta: 'Terminada' },
  vencida: { clase: 'border-peligro bg-peligro-suave text-peligro', etiqueta: 'Vencida' },
}

function tonoDe(a: ActividadDelCronograma, hoy: string): Tono {
  if (a.fin_real) return 'terminada'
  if (a.fin_plan && a.fin_plan < hoy) return 'vencida'
  return a.inicio_real ? 'en-curso' : 'por-empezar'
}

/**
 * El cronograma de actividades de un área dentro del plazo que Recursos Humanos
 * le dio (migración 20261204200000): una columna por día de taller del plazo,
 * una barra por actividad, la línea de hoy y los días que nadie ocupa. En el
 * teléfono, la misma información como lista por día. Para consultar: los
 * botones de cada actividad van en la lista de etapas.
 */
export function CronogramaDeEtapa({
  etapa,
  actividades,
  diasDeTaller,
  hoy,
  editable = false,
  entreAreas,
}: {
  etapa: ConFechas & { nombre: string; area: string | null }
  actividades: readonly ActividadDelCronograma[]
  /** Los días de taller del tramo (la base), de los que se toman los del plazo. */
  diasDeTaller: readonly string[]
  hoy: string
  /** Lo mira el supervisor que lo arma: los avisos le dicen qué tocar. */
  editable?: boolean
  /**
   * Si la etapa espera a Recursos Humanos (reglas 9 y 10): el aviso de fuera del plazo dice en qué va.
   * `null`: se leyó y no espera nada (el plazo lo dio Recursos Humanos); sin dato, no se sabe de quién es.
   */
  entreAreas?: EtapaEntreAreas | null
}) {
  if (!etapa.inicio_plan || !etapa.fin_plan) return null
  const titulo = `Cronograma de ${etapa.nombre}`
  // La base da hasta un año de días por plazo: uno más largo es una fecha mal
  // puesta, y se dice en vez de pintarlo cortado.
  if (plazoDeMasDeUnAnio(etapa)) {
    return (
      <section aria-label={titulo} className="border-t border-borde p-3" data-cronograma={etapa.nombre} data-plazo-largo>
        <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-xs text-texto">
          El plazo va del {fecha(etapa.inicio_plan)} al {fecha(etapa.fin_plan)}: pasa de un año y el cronograma no se dibuja.
          Revisa esas fechas con Recursos Humanos.
        </p>
      </section>
    )
  }
  const dias = diasDelPlazo(diasDeTaller, etapa)
  if (dias.length === 0) return null
  const conFechas = actividades.filter((a) => a.inicio_plan && a.fin_plan)
  const libres = diasLibres(dias, conFechas)
  const fuera = conFechas.filter((a) => fueraDelPlazo(a, etapa))
  const sinFechas = actividades.length - conFechas.length
  const columnaHoy = dias.indexOf(hoy)
  const tonos = [...new Set(conFechas.map((a) => tonoDe(a, hoy)))]

  return (
    <section aria-label={titulo} className="space-y-3 border-t border-borde p-3" data-cronograma={etapa.nombre}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <CalendarRange aria-hidden className="size-4 text-texto-suave" />
        <h4 className="font-semibold text-texto">Cronograma</h4>
        <span className="text-texto-suave">
          {cantidad(dias.length)} {dias.length === 1 ? 'día de taller' : 'días de taller'}, del {fecha(etapa.inicio_plan)} al {fecha(etapa.fin_plan)}
        </span>
        {conFechas.length > 0 && (
          <span className={libres.length > 0 ? 'text-texto' : 'text-texto-suave'} data-dias-libres={libres.length}>
            · {libres.length === 0 ? 'todos los días tienen actividad' : `${libres.length} ${libres.length === 1 ? 'día' : 'días'} sin actividad`}
          </span>
        )}
      </div>
      {/* El estado no va solo en el color: la leyenda de los que hay. */}
      {tonos.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-texto-suave" aria-label="Qué dice cada color" data-leyenda>
          {(Object.keys(BARRA) as Tono[])
            .filter((t) => tonos.includes(t))
            .map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <span aria-hidden className={`h-2.5 w-5 rounded-sm border ${BARRA[t].clase}`} />
                {BARRA[t].etiqueta}
              </li>
            ))}
        </ul>
      )}

      {fuera.length > 0 && (
        <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-xs text-texto" data-fuera-del-plazo>
          {fuera.length === 1 ? `«${fuera[0].nombre}» queda` : `${fuera.length} actividades quedan`} fuera del plazo{' '}
          {entreAreas === undefined ? 'de su etapa' : entreAreas?.por_confirmar ? 'que armó el área' : 'que dio Recursos Humanos'}.
          {editable
            ? entreAreas?.plazo_pendiente
              ? ' Recursos Humanos ya tiene el aviso y decide si lo amplía; mientras, puedes corregir sus fechas.'
              : entreAreas?.plazo_no_ampliado_en
                ? ' Recursos Humanos decidió no ampliarlo: corrige sus fechas.'
                : ' Corrige sus fechas o pide que amplíen el plazo del área.'
            : ''}
        </p>
      )}

      {conFechas.length === 0 ? (
        <SinDatos
          compacto
          titulo={editable ? 'Tu cronograma está vacío' : 'El área todavía no armó su cronograma'}
          descripcion={
            editable
              ? 'Agrega la primera actividad con «Actividad», con el día en que empieza y el día en que termina.'
              : 'Cuando el supervisor agregue sus actividades, salen aquí por día.'
          }
        />
      ) : (
        <>
          {/* Monitor: una columna por día, como la hoja de plazos; abre en el día de hoy. */}
          <CajaQueAbreEnHoy className="relative hidden overflow-x-auto sm:block">
            <div
              role="table"
              aria-label={titulo}
              className="grid min-w-max gap-x-1 gap-y-1 text-xs"
              style={{ gridTemplateColumns: `minmax(9rem, 14rem) repeat(${dias.length}, minmax(1.875rem, 1fr))` }}
            >
              <div role="row" className="contents">
                <span role="columnheader" className="sticky left-0 z-10 bg-superficie pb-1 text-texto-suave" style={{ gridRow: 1, gridColumn: 1 }} data-columna-nombres>
                  Actividad
                </span>
                {dias.map((d, i) => (
                  <span
                    key={d}
                    role="columnheader"
                    aria-label={`${diaDeLaSemana(d)} ${fecha(d)}${i === columnaHoy ? ', hoy' : ''}`}
                    style={{ gridRow: 1, gridColumn: i + 2 }}
                    data-hoy={i === columnaHoy || undefined}
                    className={`tabular flex flex-col items-center rounded-t pb-1 leading-tight ${
                      i === columnaHoy ? 'bg-acento-suave font-semibold text-acento' : 'text-texto-suave'
                    }`}
                  >
                    <span>{diaDeLaSemana(d)}</span>
                    <span>{d.slice(8, 10)}</span>
                    {/* El mes, en el primer día y en cada día 1: un plazo puede pasar de un mes a otro. */}
                    <span aria-hidden className="text-texto-suave">{i === 0 || d.endsWith('-01') ? mesCorto(d) : '\u00a0'}</span>
                  </span>
                ))}
              </div>
              {/* Cada pieza con su fila y su columna: una barra corta dejaba que la fila siguiente se acomodara a su lado. */}
              {conFechas.map((a, fila) => {
                const barra = barraEnLosDias(dias, a)
                const tono = BARRA[tonoDe(a, hoy)]
                const largo = barra ? barra.hasta - barra.desde + 1 : 0
                return (
                  <div key={a.id} role="row" className="contents" data-actividad={a.nombre}>
                    {/* La columna del nombre se queda al deslizar de costado: un plazo de 39 días no cabe a 1440. */}
                    <span role="rowheader" className="sticky left-0 z-10 truncate bg-superficie py-1 pr-2 text-texto" title={a.nombre} style={{ gridRow: fila + 2, gridColumn: 1 }}>
                      {a.nombre}
                    </span>
                    {barra ? (
                      <span
                        role="cell"
                        className={`flex min-w-0 items-center rounded border px-1.5 py-1 ${tono.clase}`}
                        style={{ gridRow: fila + 2, gridColumn: `${barra.desde + 2} / ${barra.hasta + 3}` }}
                        aria-label={`${a.nombre}: del ${fecha(a.inicio_plan)} al ${fecha(a.fin_plan)}, ${tono.etiqueta.toLowerCase()}`}
                      >
                        <span className="truncate">
                          {largo} {largo === 1 ? 'día' : 'días'}
                        </span>
                      </span>
                    ) : (
                      <span role="cell" className="py-1 text-texto-suave" style={{ gridRow: fila + 2, gridColumn: `2 / ${dias.length + 2}` }}>
                        Fuera del plazo: del {fecha(a.inicio_plan)} al {fecha(a.fin_plan)}
                      </span>
                    )}
                  </div>
                )
              })}
              {libres.length > 0 && (
                <div role="row" className="contents">
                  <span role="rowheader" className="sticky left-0 z-10 bg-superficie py-1 text-texto-suave" style={{ gridRow: conFechas.length + 2, gridColumn: 1 }}>
                    Sin actividad
                  </span>
                  {dias.map((d, i) => (
                    <span
                      key={d}
                      role="cell"
                      className="flex items-center justify-center px-0.5 py-1"
                      style={{ gridRow: conFechas.length + 2, gridColumn: i + 2 }}
                      aria-label={libres.includes(d) ? `${fecha(d)} sin actividad` : undefined}
                    >
                      {libres.includes(d) && <span aria-hidden className="h-2 w-full rounded-sm border border-dashed border-borde-fuerte" />}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </CajaQueAbreEnHoy>

          {/* Teléfono: lo mismo por tramos; los días seguidos con las mismas actividades, en un renglón. */}
          <ol className="space-y-1 sm:hidden" aria-label={`${titulo}, día por día`}>
            {diasEnTramos(dias, conFechas, hoy).map((tramo) => {
              const esHoy = tramo.desde === hoy
              const delTramo = conFechas.filter((a) => tramo.ids.includes(a.id))
              return (
                <li
                  key={tramo.desde}
                  className={`grid grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)] gap-2 rounded px-2 py-1 text-xs ${esHoy ? 'bg-acento-suave' : ''}`}
                  data-dia={tramo.desde}
                  data-dias-del-tramo={tramo.dias}
                  data-dias-sin-actividad={delTramo.length === 0 ? tramo.dias : undefined}
                >
                  <span className={`tabular ${esHoy ? 'font-semibold text-acento' : 'text-texto-suave'}`}>
                    {diaDeLaSemana(tramo.desde)} {diaYMes(tramo.desde)}
                    {tramo.dias > 1 && (
                      <>
                        {' – '}
                        {diaDeLaSemana(tramo.hasta)} {diaYMes(tramo.hasta)}
                      </>
                    )}
                    {esHoy && ' · hoy'}
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    {delTramo.length === 0 ? (
                      <span className="text-texto-suave">Sin actividad</span>
                    ) : (
                      delTramo.map((a) => (
                        <span key={a.id} className={`rounded border px-1.5 ${BARRA[tonoDe(a, hoy)].clase}`}>
                          {a.nombre}
                        </span>
                      ))
                    )}
                    {tramo.dias > 1 && <span className="text-texto-suave">· {tramo.dias} días</span>}
                  </span>
                </li>
              )
            })}
          </ol>
        </>
      )}

      {sinFechas > 0 && (
        <p className="text-xs text-texto-suave">
          {sinFechas === 1 ? 'Una actividad no tiene fechas' : `${sinFechas} actividades no tienen fechas`} y no sale en el cronograma{editable ? ': ponle sus fechas con el lápiz.' : '.'}
        </p>
      )}
    </section>
  )
}

/** Lo de «Entre áreas» (la etapa por confirmar, el plazo) no se pudo leer: las etapas salen sin eso. */
export function AvisoSinEntreAreas() {
  return (
    <p role="status" className="mb-3 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-entre-areas-sin-leer>
      No se pudo leer qué etapas esperan a Recursos Humanos (por confirmar o fuera del plazo). Recarga la página para verlo.
    </p>
  )
}

/** Una vez, arriba de las etapas: el cronograma no se pudo leer y lo demás sí. */
export function AvisoSinCronograma() {
  return (
    <p role="status" className="mb-3 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-cronograma-sin-leer>
      No se pudo leer el cronograma de las actividades. Recarga la página para verlo.
    </p>
  )
}
