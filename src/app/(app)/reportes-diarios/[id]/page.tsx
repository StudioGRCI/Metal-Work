import { CalendarClock, FileDown, PencilLine } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { BASE_BOTON, TAMANOS, VARIANTES } from '@/components/ui/boton'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia, type Tono } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { Recorrido } from '@/components/ui/recorrido'
import { TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { recorridoDeReportesDiarios } from '@/lib/datos/recorrido'
import { reporteDiario, type PersonaPorConfirmarDelReporte, type PersonaReporte } from '@/lib/datos/reportes-diarios'
import { diaDeLima } from '@/lib/dominio/expediente'
import { describirRecorridoDelReporte } from '@/lib/dominio/recorrido'
import {
  AREA_QUE_VALIDA,
  DIAS_PARA_EL_REPORTE,
  ESTADO_REPORTE,
  estadoDeReporte,
  type LadoValidacion,
} from '@/lib/dominio/reporte-diario'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fechaHora, fechaLarga, hoyLima, sumarDias } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { AnularReporte } from './anular'
import { ValidarReporte } from './validacion'

export const metadata = { title: 'Reporte diario' }

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Dónde están las horas de cada persona en el costeo. Solo lo ve RR. HH. */
const COSTEO: Record<NonNullable<PersonaReporte['costeo']>, { etiqueta: string; tono: Tono }> = {
  EN_COSTEO: { etiqueta: 'En el costeo', tono: 'exito' },
  ESPERA_COSTO: { etiqueta: 'Espera su costo mensual', tono: 'aviso' },
  ANULADO: { etiqueta: 'Anulado en el costeo', tono: 'neutro' },
}

export default async function PaginaReporteDiario({ params, searchParams }: PageProps<'/reportes-diarios/[id]'>) {
  const perfil = await exigirPermiso(['reporte_diario.registrar', 'reporte_diario.ver'])
  const { id } = await params
  const { subido } = await searchParams
  if (!GUID.test(id)) notFound()
  const veCosteo = puede(perfil, 'rrhh.personal')
  const [r, recorridos] = await Promise.all([
    reporteDiario(id, veCosteo),
    // Si la base no contesta, el reporte sale igual y el recorrido dice que no se pudo leer.
    recorridoDeReportesDiarios([id]).catch((e: unknown) => {
      console.error('Reporte diario: no se pudo leer el recorrido.', e)
      return null
    }),
  ])
  if (!r) notFound()
  const pasos = recorridos ? describirRecorridoDelReporte(recorridos.get(id) ?? []) : null
  // Quién dio el visto de Gerencia (Gerencia General o de Producción), solo por
  // su puesto, como el recorrido: el nombre no se muestra (DKS, 2026-11-26).
  const puestoDelVistoGerencia =
    recorridos
      ?.get(id)
      ?.filter((p) => p.paso === 'VISTO_GERENCIA' && p.situacion === 'HECHO')
      .at(-1)?.puesto ?? null

  const anulado = r.anulado_en !== null
  const estado = estadoDeReporte(r)
  // Lo mismo que exige `anular_reporte_diario`: quien lo subió, dentro de los 7
  // días y mientras no lo validen las dos áreas; RR. HH., siempre.
  const propio = r.registrado_por === perfil.id && puede(perfil, 'reporte_diario.registrar')
  const aTiempo = (diaDeLima(r.creado_en) ?? '') >= sumarDias(hoyLima(), -DIAS_PARA_EL_REPORTE)
  // El administrador ve el costeo, pero lo de RR. HH. no lo cambia (migración 20261020167000).
  const puedeAnular = !anulado && (editaComoRrhh(perfil, 'rrhh.personal') || (propio && aTiempo && estado !== 'VALIDADO'))
  const valida: LadoValidacion[] = []
  if (puede(perfil, 'reporte_diario.validar_gerencia')) valida.push('GERENCIA')
  if (editaComoRrhh(perfil, 'reporte_diario.validar_rrhh')) valida.push('RRHH')
  const corrige = propio && estado === 'OBSERVADO'
  const general = r.personal.filter((p) => p.trabajo_id === null)
  // Quien entró por confirmar (regla 11) está en el reporte, pero sus horas no van a costos hasta que RR. HH. lo confirme.
  const pendientes = r.por_confirmar.filter((p) => !p.sin_pasar)
  const generalPorConfirmar = r.por_confirmar.filter((p) => p.trabajo_id === null)
  const horasPorConfirmar = pendientes.reduce((n, p) => n + p.horas, 0)
  const personasPorConfirmar = new Set(pendientes.map((p) => p.persona_id)).size
  const horas = r.personal.reduce((n, p) => n + p.horas, 0) + horasPorConfirmar
  const personas = new Set([...r.personal.map((p) => p.trabajador_id), ...pendientes.map((p) => p.persona_id)]).size
  const sinHoras = r.personal.length === 0 && pendientes.length === 0

  return (
    <>
      <EncabezadoPagina
        titulo={<span className={anulado ? 'line-through' : undefined}>{r.asunto}</span>}
        descripcion={
          <>
            <span className="first-letter:uppercase">{fechaLarga(r.fecha)}</span> · <span className="font-mono text-texto">{r.codigo_interno}</span>
            {r.area && ` · ${r.area}`}
          </>
        }
        migas={[{ titulo: 'Reporte diario', ruta: '/reportes-diarios' }, { titulo: r.asunto }]}
        acciones={
          <>
            {/* Para enviarlo fuera del sistema: este código, los del mismo envío y lo del siguiente día. */}
            <a
              href={`/reportes-diarios/${r.id}/pdf`}
              download
              className={cn(BASE_BOTON, VARIANTES.secundario, TAMANOS.sm)}
              data-descargar-pdf
            >
              <FileDown aria-hidden className="size-4" />
              Descargar PDF
            </a>
            {(corrige || puedeAnular) && (
              <>
                {corrige && (
                  <EnlaceBoton href={`/reportes-diarios/nuevo?corrige=${r.id}`} tamano="sm">
                    <PencilLine aria-hidden className="size-4" />
                    Corregir y subir de nuevo
                  </EnlaceBoton>
                )}
                {puedeAnular && <AnularReporte id={r.id} asunto={r.asunto} />}
              </>
            )}
          </>
        }
      />

      {subido === '1' && !anulado && (
        <p role="status" className="mb-4 rounded-lg border border-exito bg-exito-suave px-3 py-2 text-sm text-texto">
          {r.del_mismo_envio.length > 0
            ? `Reporte subido con ${r.del_mismo_envio.length + 1} códigos: cada uno queda como su propio reporte, sus horas van al costeo de su código, y Gerencia y Recursos Humanos validan cada uno.`
            : sinHoras
              ? `Reporte subido, sin horas de tu gente: el avance queda en ${r.codigo_interno}, y Gerencia y Recursos Humanos lo validan.`
              : r.personal.length === 0
                ? `Reporte subido. ${pendientes.length === 1 ? 'Quien pusiste entró' : `Las ${pendientes.length} personas que pusiste entraron`} por confirmar: sus horas no van al costeo de ${r.codigo_interno} hasta que Recursos Humanos confirme su ficha, y la ve en Personal. Gerencia y Recursos Humanos lo validan.`
                : `Reporte subido. Sus horas van al costeo de Recursos Humanos con el código ${r.codigo_interno}, y Gerencia y Recursos Humanos lo validan para la planilla diaria.${pendientes.length > 0 ? ` ${pendientes.length === 1 ? 'Una persona entró' : `${pendientes.length} personas entraron`} por confirmar: sus horas no van al costeo hasta que Recursos Humanos confirme su ficha, y la ve en Personal.` : ''}`}
        </p>
      )}
      {r.del_mismo_envio.length > 0 && (
        <nav aria-label="Códigos del mismo reporte" className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-mismo-envio>
          <span className="text-texto-suave">Subió junto con:</span>
          {r.del_mismo_envio.map((h) => (
            <Link
              key={h.id}
              href={`/reportes-diarios/${h.id}`}
              className={cn(
                'inline-flex min-h-11 items-center rounded-full border border-borde px-3 font-mono text-xs text-acento hover:bg-superficie-2 sm:min-h-8',
                h.anulado_en && 'text-texto-suave line-through',
              )}
            >
              {h.codigo_interno}
            </Link>
          ))}
        </nav>
      )}
      {r.observado_en && (
        <div className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-observacion>
          <p>
            <span className="font-medium">Observado por {AREA_QUE_VALIDA[r.observacion_area ?? 'RRHH']}</span> el {fechaHora(r.observado_en)}:{' '}
            {r.observacion}
          </p>
          {r.corregido_por ? (
            <p className="mt-1">
              El supervisor ya lo corrigió:{' '}
              <Link href={`/reportes-diarios/${r.corregido_por}`} className="font-medium text-acento underline">
                ver el reporte corregido
              </Link>
              .
            </p>
          ) : corrige ? (
            <p className="mt-1">Corrígelo con «Corregir y subir de nuevo»: se abre con lo que ya escribiste y sus fotos.</p>
          ) : (
            <p className="mt-1">Espera a que el supervisor lo corrija y lo suba de nuevo. Sus horas no entran a la planilla diaria.</p>
          )}
        </div>
      )}
      {anulado && !r.corregido_por && (
        <p className="mb-4 rounded-lg border border-peligro bg-peligro-suave px-3 py-2 text-sm text-texto">
          Anulado el {fechaHora(r.anulado_en)}: {r.motivo_anulacion} Sus horas salieron del costeo.
        </p>
      )}
      {r.reemplaza_a && (
        <p className="mb-4 text-sm text-texto-suave">
          Corrige un{' '}
          <Link href={`/reportes-diarios/${r.reemplaza_a}`} className="font-medium text-acento underline">
            reporte observado
          </Link>
          .
        </p>
      )}

      <div className="max-w-3xl space-y-5">
        {!anulado && (
          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera
              titulo="Validación"
              ayuda="Sus horas entran a la planilla diaria cuando le dan su visto bueno Gerencia y Recursos Humanos, en cualquier orden."
              acciones={<Insignia tono={ESTADO_REPORTE[estado].tono}>{ESTADO_REPORTE[estado].etiqueta}</Insignia>}
            />
            <ul className="divide-y divide-borde">
              {(['GERENCIA', 'RRHH'] as const).map((lado) => {
                const visto = lado === 'GERENCIA' ? r.visto_gerencia_en : r.visto_rrhh_en
                return (
                  <li key={lado} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-lado={lado}>
                    <div>
                      <p className="text-sm font-medium text-texto">{AREA_QUE_VALIDA[lado]}</p>
                      <p className="text-xs text-texto-suave">
                        {visto
                          ? `Visto bueno${lado === 'GERENCIA' && puestoDelVistoGerencia ? ` de ${puestoDelVistoGerencia}` : ''} el ${fechaHora(visto)}`
                          : estado === 'OBSERVADO' ? 'Sin visto: está observado' : 'Falta su visto bueno'}
                      </p>
                    </div>
                    {estado === 'POR_VALIDAR' && valida.includes(lado) && <ValidarReporte id={r.id} lado={lado} yaDioVisto={Boolean(visto)} />}
                  </li>
                )
              })}
            </ul>
            {/* Lo que falta y de quién, junto al visto bueno: RR. HH. confirma a esa gente en Personal. */}
            {pendientes.length > 0 && editaComoRrhh(perfil, 'rrhh.personal') && (
              <p className="border-t border-borde px-4 py-3 text-sm text-texto" data-falta-confirmar>
                {personasPorConfirmar === 1 ? 'Una persona está' : `${personasPorConfirmar} personas están`} por confirmar: sus horas no van a
                costos hasta que la{personasPorConfirmar === 1 ? '' : 's'} confirmes.{' '}
                <Link href="/rrhh/personal#por-confirmar" className="font-medium text-acento underline-offset-2 hover:underline">
                  Confirmar en Personal
                </Link>
              </p>
            )}
            {/* Por dónde pasó: quién lo tiene ahora y hace cuántos días, y cada paso con el puesto que lo dio. */}
            <Recorrido pasos={pasos} className="border-t border-borde" />
          </Tarjeta>
        )}
        {anulado && (
          <Tarjeta className="overflow-hidden">
            <Recorrido pasos={pasos} />
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera
            titulo="Lo que cuenta el reporte"
            descripcion={`${personas} ${personas === 1 ? 'persona' : 'personas'} · ${horasCortas(horas)}${horasPorConfirmar === 0 ? '' : horasPorConfirmar === horas ? ', todas por confirmar' : ` (${horasCortas(horasPorConfirmar)} por confirmar)`} · subido ${fechaHora(r.creado_en)}`}
          />
          <TarjetaCuerpo>
            <p className="text-sm whitespace-pre-line text-texto">{r.descripcion}</p>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Trabajos realizados" />
          <ul className="divide-y divide-borde">
            {r.trabajos.map((t) => {
              const suyos = r.personal.filter((p) => p.trabajo_id === t.id)
              const suyosPorConfirmar = r.por_confirmar.filter((p) => p.trabajo_id === t.id)
              return (
                <li key={t.id} className="space-y-2 px-4 py-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_9rem] sm:items-center">
                    <p className="text-sm text-texto">
                      <span className="tabular mr-1 text-texto-suave">{t.orden}.</span>
                      {t.descripcion}
                    </p>
                    <Progreso valor={t.avance} mostrarValor etiqueta={`Avance de ${t.descripcion}`} />
                  </div>
                  {suyos.length + suyosPorConfirmar.length > 0 && (
                    <Personal personas={suyos} porConfirmar={suyosPorConfirmar} veCosteo={veCosteo} />
                  )}
                </li>
              )
            })}
          </ul>
        </Tarjeta>

        {general.length + generalPorConfirmar.length > 0 && (
          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera titulo="Personal general" ayuda="La misma gente para todos los trabajos del reporte." />
            <div className="px-4 pb-3">
              <Personal personas={general} porConfirmar={generalPorConfirmar} veCosteo={veCosteo} />
            </div>
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera titulo="Fotos" />
          <TarjetaCuerpo>
            {r.fotos.length === 0 ? (
              <p className="text-sm text-texto-suave">Este reporte se subió sin fotos.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-visor-grupo="">
                {r.fotos.map((f) => (
                  <li key={f.id}>
                    {f.enlace ? (
                      <a href={f.enlace} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-borde">
                        {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage, no pasa por el optimizador */}
                        <img src={f.enlace} alt={`Foto ${f.orden} del reporte`} className="aspect-square w-full object-cover" loading="lazy" />
                      </a>
                    ) : (
                      <p className="flex aspect-square items-center justify-center rounded-lg border border-borde p-2 text-center text-xs text-texto-suave">
                        La foto {f.orden} no se pudo abrir ahora
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta data-plan-siguiente>
          <TarjetaCabecera
            titulo="Para el siguiente día"
            ayuda="Lo que el supervisor dijo que hará su gente el siguiente día de taller. Va igual en todos los códigos del mismo reporte."
          />
          <TarjetaCuerpo>
            {r.plan_siguiente ? (
              <p className="flex gap-2 text-sm whitespace-pre-line text-texto">
                <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-acento" />
                <span>{r.plan_siguiente}</span>
              </p>
            ) : (
              <p className="text-sm text-texto-suave">Este reporte se subió antes de que el sistema pidiera lo del siguiente día.</p>
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}

function Personal({
  personas,
  porConfirmar,
  veCosteo,
}: {
  personas: PersonaReporte[]
  porConfirmar: PersonaPorConfirmarDelReporte[]
  veCosteo: boolean
}) {
  return (
    <Tabla>
      <TablaCabecera>
        <tr>
          <TH>Persona</TH>
          <TH className="text-right">Horas</TH>
          {veCosteo && <TH className="hidden sm:table-cell">Costeo</TH>}
        </tr>
      </TablaCabecera>
      <tbody>
        {personas.map((p) => {
          const costeo = p.costeo ? COSTEO[p.costeo] : null
          return (
            <TR key={p.id}>
              <TD>
                <p className="font-medium text-texto">{p.nombre}</p>
                {p.cargo && <p className="text-xs text-texto-suave">{p.cargo}</p>}
                {costeo && (
                  <span className="sm:hidden">
                    <Insignia tono={costeo.tono}>{costeo.etiqueta}</Insignia>
                  </span>
                )}
              </TD>
              <TD className="tabular text-right">{horasCortas(p.horas)}</TD>
              {veCosteo && <TD className="hidden sm:table-cell">{costeo && <Insignia tono={costeo.tono}>{costeo.etiqueta}</Insignia>}</TD>}
            </TR>
          )
        })}
        {porConfirmar.map((p) => (
          <TR key={p.id} data-por-confirmar>
            <TD>
              <p className="font-medium text-texto">{p.nombre}</p>
              {p.sin_pasar ? (
                <p className="text-xs text-texto-suave">No pasó al personal: {p.sin_pasar}</p>
              ) : (
                <span className={veCosteo ? 'sm:hidden' : undefined}>
                  <Insignia tono="aviso">Por confirmar por RR. HH.</Insignia>
                </span>
              )}
            </TD>
            <TD className={cn('tabular text-right', p.sin_pasar && 'text-texto-suave line-through')}>{horasCortas(p.horas)}</TD>
            {veCosteo && <TD className="hidden sm:table-cell">{!p.sin_pasar && <Insignia tono="aviso">Por confirmar por RR. HH.</Insignia>}</TD>}
          </TR>
        ))}
      </tbody>
      {porConfirmar.some((p) => !p.sin_pasar) && (
        <tfoot>
          <tr>
            <td colSpan={veCosteo ? 3 : 2} className="px-4 pt-2 pb-1 text-xs text-texto-suave">
              Por confirmar: no tiene ficha de taller, y sus horas no van a planilla ni a costos hasta que RR. HH. confirme su ficha.
            </td>
          </tr>
        </tfoot>
      )}
    </Tabla>
  )
}
