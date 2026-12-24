import { Camera, ChevronLeft, ChevronRight, PencilLine, Plus } from 'lucide-react'
import Link from 'next/link'

import { IrALaConsulta } from '@/app/(app)/almacen/kardex/ir-a-la-consulta'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { Recorrido } from '@/components/ui/recorrido'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { diasEnEspera } from '@/lib/datos/dias-en-espera'
import { recorridoDeReportesDiarios, type Recorridos } from '@/lib/datos/recorrido'
import {
  listarReportesDiarios,
  reportesObservadosPorCorregir,
  reportesQueEsperanVisto,
  type ReporteListado,
  type ReporteObservado,
} from '@/lib/datos/reportes-diarios'
import { tareosDelMes } from '@/lib/datos/rrhh'
import { describirRecorridoDelReporte } from '@/lib/dominio/recorrido'
import {
  AREA_QUE_VALIDA,
  ESTADO_REPORTE,
  estadoDeReporte,
  faltaParaValidar,
  horasPorPersona,
  type EstadoReporte,
  type LadoValidacion,
} from '@/lib/dominio/reporte-diario'
import { horasCortas, mesDeLima, mesValido, mesVecino } from '@/lib/dominio/rrhh'
import { fechaLarga, hoyLima, mesLargo, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Reporte diario' }

/** El filtro por estado: lo que espera a quien mira primero. */
const FILTRO_ESTADO: Record<string, EstadoReporte> = { 'por-validar': 'POR_VALIDAR', observados: 'OBSERVADO', validados: 'VALIDADO' }
/**
 * Lo que espera el visto de Gerencia: desde el 2026-11-25 es todo el trabajo de
 * Gerencia de Producción, y «Por validar» cuenta también lo que ya tiene su
 * visto y espera a RR. HH.
 */
const FALTA_GERENCIA = 'falta-gerencia'
const faltaGerencia = (r: { anulado_en: string | null; observado_en: string | null; visto_gerencia_en: string | null; visto_rrhh_en: string | null }) =>
  estadoDeReporte(r) === 'POR_VALIDAR' && !r.visto_gerencia_en

export default async function PaginaReportesDiarios({ searchParams }: PageProps<'/reportes-diarios'>) {
  const perfil = await exigirPermiso(['reporte_diario.registrar', 'reporte_diario.ver'])
  const sube = puede(perfil, 'reporte_diario.registrar')
  const veTodos = puede(perfil, 'reporte_diario.ver')
  const params = await searchParams
  const mesActual = mesDeLima(hoyLima())
  const mes = mesValido(params.mes) ? params.mes : mesActual
  const area = typeof params.area === 'string' ? params.area : null
  const daVistoGerencia = puede(perfil, 'reporte_diario.validar_gerencia')
  const filtro =
    typeof params.estado === 'string' && (params.estado in FILTRO_ESTADO || (daVistoGerencia && params.estado === FALTA_GERENCIA))
      ? params.estado
      : null
  // El visto que da quien mira, según su puesto: el administrador solo consulta.
  const suVisto: LadoValidacion | null = perfil.permisos.includes('reporte_diario.validar_gerencia')
    ? 'GERENCIA'
    : perfil.permisos.includes('reporte_diario.validar_rrhh')
      ? 'RRHH'
      : null

  // RR. HH. ve lo que cuestan esas horas: el costeo por código ya las tiene con su costo.
  const veCosto = puede(perfil, 'rrhh.personal')
  // Lo observado que espera su corrección va arriba, de cualquier mes: es lo único que le toca hacer al supervisor.
  const delMes = listarReportesDiarios(mes)
  const porCorregir = sube ? reportesObservadosPorCorregir(perfil.id) : Promise.resolve([])
  // Lo que espera el visto de quien mira va arriba, también de cualquier mes. Con
  // un estado elegido se ve solo esa lista, entera: ahí la bandeja la repetiría.
  const porVisto = suVisto && !filtro ? reportesQueEsperanVisto(suVisto) : Promise.resolve({ total: 0, reportes: [] })
  // Quién tiene cada reporte y hace cuántos días (migración 20261126331000), en
  // cuanto llegan los reportes, sin esperar el tareo. Si la base no contesta,
  // la lista sale igual y cada tarjeta dice que no se pudo leer.
  const deCadaUno = Promise.all([delMes, porCorregir, porVisto])
    .then(([t, o, v]) => recorridoDeReportesDiarios([...new Set([...t, ...o, ...v.reportes].map((r) => r.id))]))
    .catch((e: unknown) => {
      console.error('Reporte diario: no se pudo leer el recorrido.', e)
      return null
    })
  const [todos, tareos, observados, esperan, recorridos] = await Promise.all([
    delMes,
    veCosto ? tareosDelMes(mes) : Promise.resolve([]),
    porCorregir,
    porVisto,
    deCadaUno,
  ])
  const areas = [...new Set(todos.map((r) => r.area ?? 'Sin área'))].sort()
  const deLaArea = area ? todos.filter((r) => (r.area ?? 'Sin área') === area) : todos
  const reportes = !filtro
    ? deLaArea
    : filtro === FALTA_GERENCIA
      ? deLaArea.filter(faltaGerencia)
      : deLaArea.filter((r) => estadoDeReporte(r) === FILTRO_ESTADO[filtro])
  // Lo que ya está arriba no se repite en la lista; las cuentas del mes sí lo suman.
  const enLaBandeja = new Set(esperan.reportes.map((r) => r.id))
  const enLaLista = reportes.filter((r) => !enLaBandeja.has(r.id))
  const deEsteMesArriba = reportes.length - enLaLista.length
  const vigentes = reportes.filter((r) => !r.anulado_en)
  const horas = vigentes.reduce((n, r) => n + r.personal.reduce((m, p) => m + p.horas, 0), 0)
  const idsVigentes = new Set(vigentes.map((r) => r.id))
  const costoHoras = tareos.filter((t) => !t.anulado_en && t.reporte && idsVigentes.has(t.reporte.id)).reduce((n, t) => n + t.costo, 0)
  // Quién tiene cada uno y hace cuánto lo dice su recorrido. Solo si no se pudo leer
  // se cuentan aparte los días que lleva esperando el visto de RR. HH. (entrega 13.2).
  const esperanRrhh = recorridos ? [] : [...new Map([...esperan.reportes, ...reportes].map((r) => [r.id, r])).values()].filter(esperaVistoRrhh)
  const diasRrhh = new Map<string, number | null>()
  const contados = await diasEnEspera(esperanRrhh.map((r) => r.creado_en)).catch((e: unknown) => {
    console.error('Reporte diario: no se pudieron contar los días en espera del visto de RR. HH.', e)
    return null
  })
  esperanRrhh.forEach((r, i) => diasRrhh.set(r.id, contados?.[i] ?? null))
  const sinDias = esperanRrhh.length > 0 && contados === null
  const cuantos = (e: EstadoReporte) => deLaArea.filter((r) => estadoDeReporte(r) === e).length
  const enlaceMes = (m: string) =>
    `/reportes-diarios?mes=${m}${area ? `&area=${encodeURIComponent(area)}` : ''}${filtro ? `&estado=${filtro}` : ''}`

  return (
    <>
      <EncabezadoPagina
        titulo="Reporte diario"
        ayuda={
          sube
            ? 'Lo que hiciste en el día por código interno: los trabajos con su avance, quién trabajó y cuántas horas, y hasta tres fotos. Las horas pasan solas al costeo; Gerencia y Recursos Humanos lo validan para la planilla diaria, o te lo observan para que lo corrijas.'
            : 'Lo que cada supervisor reporta en el día por código interno: trabajos con su avance, el personal con sus horas y fotos. Con el visto bueno de Gerencia y de Recursos Humanos, sus horas pasan a la planilla diaria.'
        }
        migas={[{ titulo: 'Reporte diario' }]}
        acciones={
          sube && (
            <EnlaceBoton href="/reportes-diarios/nuevo">
              <Plus aria-hidden className="size-4" />
              Nuevo reporte
            </EnlaceBoton>
          )
        }
      />

      {/* El anulado de quien ya no tiene cuenta se le dice a quien lleva su área, que aquí ve solo los suyos. */}
      <IrALaTarjetaDelAviso siNoEsta="El reporte del aviso no está entre los tuyos: lo subió otra persona y se anuló. Sus horas y su avance ya no cuentan." />

      {observados.length > 0 && <ObservadosPorCorregir reportes={observados} recorridos={recorridos} />}

      {esperan.reportes.length > 0 && (
        <Tarjeta className="mb-5 overflow-hidden border-aviso" data-esperan-tu-visto={esperan.total}>
          <TarjetaCabecera
            titulo={`Esperan tu visto (${esperan.total})`}
            descripcion={
              esperan.total > esperan.reportes.length
                ? `Los ${esperan.reportes.length} más antiguos: al darles el visto, salen los que siguen.`
                : undefined
            }
            ayuda="De cualquier mes, el más antiguo primero. Ábrelo para ver los trabajos, la gente con sus horas y las fotos; ahí das el visto bueno o lo observas para que el supervisor lo corrija."
          />
          <ul className="divide-y divide-borde">
            {esperan.reportes.map((r) => (
              <li key={r.id}>
                <FilaReporte reporte={r} conArea={veTodos} recorridos={recorridos} diasRrhh={diasRrhh.get(r.id)} enBandeja />
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
      {/* Con la bandeja arriba, cambiar de mes o de área baja a la lista. */}
      {esperan.reportes.length > 0 && (
        <IrALaConsulta filtro={[mes === mesActual ? '' : mes, area ?? ''].filter(Boolean).join('|')} pagina={1} />
      )}

      {/* 20 px entre los filtros y la lista, 12 entre el mes y sus filtros (la
          escala de la skill diseno; entrega 5). */}
      <div id="consulta" className="scroll-mt-20 space-y-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Link
                href={enlaceMes(mesVecino(mes, -1))}
                aria-label="Mes anterior"
                className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
              >
                <ChevronLeft aria-hidden className="size-4" />
              </Link>
              <p className="px-1 text-sm font-medium text-texto first-letter:uppercase">{mesLargo(`${mes}-01`)}</p>
              {mes < mesActual && (
                <Link
                  href={enlaceMes(mesVecino(mes, 1))}
                  aria-label="Mes siguiente"
                  className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
                >
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              )}
            </div>
            <p className="text-xs text-texto-suave">
              <span className="tabular">{vigentes.length}</span> {vigentes.length === 1 ? 'reporte' : 'reportes'} ·{' '}
              <span className="tabular">{horasCortas(horas)}</span> de personal
              {veCosto && costoHoras > 0 && (
                <>
                  {' '}
                  · <span className="tabular whitespace-nowrap">{moneda(costoHoras)}</span>
                </>
              )}
              {deEsteMesArriba > 0 && ` · ${deEsteMesArriba} arriba, esperando tu visto`}
            </p>
          </div>

          <PastillaFiltro
            ruta="/reportes-diarios"
            clave="estado"
            params={params}
            activo={filtro}
            etiqueta="Estado"
            opciones={[
              { valor: null, etiqueta: 'Todos' },
              ...(daVistoGerencia
                ? [{ valor: FALTA_GERENCIA, etiqueta: `Falta Gerencia (${deLaArea.filter(faltaGerencia).length})` }]
                : []),
              { valor: 'por-validar', etiqueta: `Por validar (${cuantos('POR_VALIDAR')})` },
              { valor: 'observados', etiqueta: `Observados (${cuantos('OBSERVADO')})` },
              { valor: 'validados', etiqueta: `Validados (${cuantos('VALIDADO')})` },
            ]}
          />

          {veTodos && areas.length > 1 && (
            <PastillaFiltro
              ruta="/reportes-diarios"
              clave="area"
              params={params}
              activo={area}
              etiqueta="Área"
              opciones={[{ valor: null, etiqueta: 'Todas' }, ...areas.map((a) => ({ valor: a, etiqueta: a }))]}
            />
          )}
        </div>

        {enLaLista.length === 0 ? (
          <Tarjeta>
            <SinDatos
              enTabla={false}
              titulo={filtro ? 'Ningún reporte en este estado' : deEsteMesArriba > 0 ? 'Ninguno más este mes' : 'Sin reportes este mes'}
              descripcion={
                filtro
                  ? 'Quita el filtro de estado con «Todos» para ver el resto.'
                  : esperan.reportes.length > 0
                    ? 'Los que esperan tu visto, de cualquier mes, están arriba.'
                    : sube
                      ? 'Sube el del día con «Nuevo reporte»: un reporte por cada código interno en que trabajaste.'
                      : 'Aparecen aquí cuando los supervisores suben su reporte del día.'
              }
            />
          </Tarjeta>
        ) : (
          <>
          {sinDias && (
            <p role="status" className="mb-3 text-sm text-texto-suave">
              No se pudieron contar los días que llevan esperando el visto de Recursos Humanos. Vuelve a cargar la pantalla en un momento.
            </p>
          )}
          <ul className="space-y-3">
            {enLaLista.map((r) => (
              <li key={r.id}>
                <FilaReporte reporte={r} conArea={veTodos} recorridos={recorridos} diasRrhh={diasRrhh.get(r.id)} />
              </li>
            ))}
          </ul>
          </>
        )}
      </div>
    </>
  )
}

/**
 * Lo observado que espera su corrección, arriba de todo y de cualquier mes: qué
 * área lo observó, hace cuántos días, el motivo, y el salto a corregirlo.
 */
function ObservadosPorCorregir({ reportes, recorridos }: { reportes: ReporteObservado[]; recorridos: Recorridos | null }) {
  return (
    <Tarjeta className="mb-5 border-aviso" data-observados-por-corregir>
      <TarjetaCabecera
        titulo={reportes.length === 1 ? 'Un reporte observado por corregir' : `${reportes.length} reportes observados por corregir`}
        ayuda="Gerencia o Recursos Humanos los observaron y sus horas no entran a la planilla diaria hasta que los corrijas. «Corregir y subir de nuevo» abre el reporte con lo que ya escribiste y sus fotos; el observado queda anulado."
      />
      <ul className="divide-y divide-borde">
        {reportes.map((r) => {
          // Los días los cuenta la base, desde que lo observaron: es el paso que espera.
          const espera = recorridos?.get(r.id)?.find((p) => p.situacion === 'AHORA')
          return (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-observado={r.id}>
              <div className="min-w-0 flex-1 basis-64 space-y-1">
                <p className="text-xs text-texto-suave first-letter:uppercase">
                  {fechaLarga(r.fecha)} · <span className="font-mono text-texto">{r.codigo_interno}</span>
                </p>
                <p id={`observado-${r.id}`} className="font-semibold break-words text-texto">
                  {r.asunto}
                </p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-texto">
                  <span className="font-medium">Observado por {AREA_QUE_VALIDA[r.observacion_area ?? 'RRHH']}</span>
                  <DiasEnEspera dias={espera?.dias} desde={espera?.en ?? r.observado_en} />
                </p>
                {r.observacion && <p className="text-sm break-words text-texto-suave">{r.observacion}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <EnlaceBoton href={`/reportes-diarios/nuevo?corrige=${r.id}`} tamano="sm" aria-describedby={`observado-${r.id}`}>
                  <PencilLine aria-hidden className="size-4" />
                  Corregir y subir de nuevo
                </EnlaceBoton>
                <EnlaceBoton href={`/reportes-diarios/${r.id}`} variante="secundario" tamano="sm" aria-describedby={`observado-${r.id}`}>
                  Ver el reporte
                </EnlaceBoton>
              </div>
            </li>
          )
        })}
      </ul>
    </Tarjeta>
  )
}

/** Por validar y sin el visto de RR. HH.: lo que espera en su bandeja. */
function esperaVistoRrhh(r: ReporteListado) {
  return estadoDeReporte(r) === 'POR_VALIDAR' && !r.visto_rrhh_en
}

function FilaReporte({
  reporte: r,
  conArea,
  recorridos,
  diasRrhh,
  enBandeja = false,
}: {
  reporte: ReporteListado
  conArea: boolean
  recorridos: Recorridos | null
  /** Los días que lleva esperando el visto de RR. HH., si su recorrido no se leyó; `undefined` si no lo espera. */
  diasRrhh?: number | null
  /** Dentro de «Esperan tu visto», que ya es una tarjeta: va sin la suya. */
  enBandeja?: boolean
}) {
  const horasPorConfirmar = r.por_confirmar.reduce((n, p) => n + p.horas, 0)
  const personas = horasPorPersona(r.personal).size + new Set(r.por_confirmar.map((p) => p.persona_id)).size
  const horas = r.personal.reduce((n, p) => n + p.horas, 0) + horasPorConfirmar
  const anulado = r.anulado_en !== null
  const estado = estadoDeReporte(r)
  const pasos = recorridos?.get(r.id) ?? []
  // Quién lo tiene lo dice su recorrido, abajo; sin él, este renglón es lo único que lo dice.
  const falta = pasos.length === 0 ? faltaParaValidar(r) : null
  return (
    <div
      className={cn(
        'overflow-hidden bg-superficie',
        enBandeja ? 'has-[>a:hover]:bg-superficie-2' : 'rounded-[var(--radius-base)] border border-borde has-[>a:hover]:border-acento',
      )}
      data-reporte={r.id}
      data-fila-de={r.id}
    >
      <Link href={`/reportes-diarios/${r.id}`} className={cn('block p-4', enBandeja && 'pb-1', anulado && 'opacity-60')}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-texto-suave first-letter:uppercase">
              {fechaLarga(r.fecha)}
              {conArea && ` · ${r.area ?? 'Sin área'}`}
            </p>
            <p className={`font-semibold break-words text-texto ${anulado ? 'line-through' : ''}`}>{r.asunto}</p>
            <p className="font-mono text-xs break-words text-texto">{r.codigo_interno}</p>
          </div>
          <Insignia tono={ESTADO_REPORTE[estado].tono} className="shrink-0">
            {ESTADO_REPORTE[estado].etiqueta}
          </Insignia>
        </div>
        {falta && (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-texto-suave">
            <span>{falta}</span>
            {diasRrhh !== undefined && (
              <DiasEnEspera dias={diasRrhh} desde={r.creado_en} quien={r.visto_gerencia_en ? 'Recursos Humanos' : null} />
            )}
          </p>
        )}
        {estado === 'OBSERVADO' && r.observacion && <p className="mt-1 text-xs text-texto">Observación: {r.observacion}</p>}
        <ul className="mt-2 space-y-1">
          {r.trabajos.map((t) => (
            <li key={t.id} className="grid grid-cols-[1fr_6.5rem] items-center gap-3 text-xs">
              <span className="truncate text-texto">{t.descripcion}</span>
              <Progreso valor={t.avance} alto="sm" mostrarValor etiqueta={`Avance de ${t.descripcion}`} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-texto-suave">
          {personas} {personas === 1 ? 'persona' : 'personas'} · <span className="tabular">{horasCortas(horas)}</span>
          {horasPorConfirmar > 0 &&
            (horasPorConfirmar === horas ? (
              ', todas por confirmar'
            ) : (
              <>
                {' '}
                (<span className="tabular">{horasCortas(horasPorConfirmar)}</span> por confirmar)
              </>
            ))}
          {r.personal_general && ' · personal general'}
          {r.fotos > 0 && (
            <>
              {' · '}
              <Camera aria-hidden className="inline size-3.5 align-[-2px]" /> {r.fotos}
            </>
          )}
        </p>
      </Link>
      {/* Quién lo tiene y hace cuánto, sin abrirlo; abierto, cada paso con su puesto y su hora. */}
      <Recorrido
        pasos={recorridos ? describirRecorridoDelReporte(pasos) : null}
        className={cn(!enBandeja && 'border-t border-borde', anulado && 'opacity-60')}
      />
    </div>
  )
}
