import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { horasEsperandoCosto } from '@/lib/datos/reportes-diarios'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { listarTrabajadores, recargoExtrasDelMes, tareosDelMes, type RecargoExtras, type Tareo } from '@/lib/datos/rrhh'
import { HORAS_DEL_MES, fechaValida, horasCortas, mesDeLima, mesValido, mesVecino } from '@/lib/dominio/rrhh'
import { fecha, fechaLarga, hoyLima, mesLargo, moneda, parteDe, porcentaje } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { AnularTareo, CargarHoras } from './formulario'

export const metadata = { title: 'Costeo por código interno' }

type PorPersona = { id: string; nombre: string; cargo: string | null; horas: number; costo: number; labores: Set<string>; reportes: Set<string>; aMano: number }
type PorCodigo = { codigo: string; horas: number; costo: number; cargas: number; personas: Map<string, PorPersona> }

/** Suma lo vigente del mes por código interno y, dentro, por persona. */
function agrupar(tareos: Tareo[]): PorCodigo[] {
  const codigos = new Map<string, PorCodigo>()
  for (const t of tareos) {
    if (t.anulado_en) continue
    const c = codigos.get(t.codigo_interno) ?? { codigo: t.codigo_interno, horas: 0, costo: 0, cargas: 0, personas: new Map() }
    c.horas += t.horas
    c.cargas += 1
    c.costo += t.costo
    const nombre = t.trabajador ? `${t.trabajador.apellidos}, ${t.trabajador.nombres}` : 'Persona sin ficha'
    const p = c.personas.get(t.trabajador_id) ?? {
      id: t.trabajador_id,
      nombre,
      cargo: t.trabajador?.cargo ?? null,
      horas: 0,
      costo: 0,
      labores: new Set(),
      reportes: new Set(),
      aMano: 0,
    }
    p.horas += t.horas
    p.costo += t.costo
    if (t.labor) p.labores.add(t.labor)
    if (t.reporte) p.reportes.add(t.reporte.id)
    else p.aMano += 1
    c.personas.set(t.trabajador_id, p)
    codigos.set(t.codigo_interno, c)
  }
  return [...codigos.values()].sort((a, b) => b.costo - a.costo || a.codigo.localeCompare(b.codigo))
}

/** El recargo del mes por código, con cada planilla que lo pagó. */
function recargoPorCodigo(recargo: RecargoExtras[]) {
  const codigos = new Map<string, { codigo: string; horas: number; monto: number; lineas: RecargoExtras[] }>()
  for (const r of recargo) {
    const c = codigos.get(r.codigo) ?? { codigo: r.codigo, horas: 0, monto: 0, lineas: [] }
    c.horas += r.horas
    c.monto += r.monto
    c.lineas.push(r)
    codigos.set(r.codigo, c)
  }
  // Un mismo día puede traer dos: el de las extras y el del domingo o feriado.
  return [...codigos.values()]
    .map((c) => ({ ...c, dias: new Set(c.lineas.map((l) => l.fecha)).size }))
    .sort((a, b) => b.monto - a.monto || a.codigo.localeCompare(b.codigo))
}

export default async function PaginaCosteo({ searchParams }: PageProps<'/rrhh/costeo'>) {
  const perfil = await exigirPermiso('rrhh.personal')
  // Carga y anula solo RR. HH.; el administrador lo ve (migración 20261020167000).
  const edita = editaComoRrhh(perfil, 'rrhh.personal')
  const params = await searchParams
  const hoy = hoyLima()
  const mesActual = mesDeLima(hoy)
  const mes = mesValido(params.mes) ? params.mes : mesActual

  const [tareos, personal, codigos, esperando, recargo] = await Promise.all([
    tareosDelMes(mes),
    listarTrabajadores('activos'),
    // La lista es para cargar horas: quien solo mira no la necesita.
    edita ? codigosParaElegir() : Promise.resolve(null),
    horasEsperandoCosto(),
    // Lo que la planilla diaria pagó de más por las horas extras (migración 20261026200000).
    recargoExtrasDelMes(mes),
  ])
  const grupos = agrupar(tareos)
  const recargos = recargoPorCodigo(recargo)
  const totalRecargo = recargos.reduce((n, r) => n + r.monto, 0)
  // El recargo de cada código, para sumarlo a su mano de obra (la ayuda decía «se suma aparte» y nadie lo sumaba).
  const recargoDe = new Map(recargos.map((r) => [r.codigo, r.monto]))
  const manoDeObraDe = new Map(grupos.map((g) => [g.codigo, g.costo]))
  // Cada importe abre las cargas que lo formaron (plan 13, entrega 13.2): las de un
  // código en el mes y, si se eligió, solo las de una persona, con su reporte diario.
  const delCodigo = typeof params.codigo === 'string' ? grupos.find((g) => g.codigo === params.codigo) : undefined
  const dePersona = delCodigo && typeof params.persona === 'string' ? delCodigo.personas.get(params.persona) : undefined
  // El día elegido viaja con el importe, para que «Volver a los días» regrese a él.
  const conDia = fechaValida(params.dia) ? `&dia=${params.dia}` : ''
  const enlaceImporte = (codigo: string, persona?: string) =>
    `/rrhh/costeo?mes=${mes}${conDia}&codigo=${encodeURIComponent(codigo)}${persona ? `&persona=${persona}` : ''}#dia`
  // El detalle va por día, como llega el parte: por defecto, el último día con horas cargadas.
  const dias = [...new Set(tareos.map((t) => t.fecha))].sort()
  const dia = fechaValida(params.dia) && dias.includes(params.dia) ? params.dia : dias.at(-1)
  const delDia = delCodigo
    ? tareos
        .filter((t) => t.codigo_interno === delCodigo.codigo && (!dePersona || t.trabajador_id === dePersona.id))
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
    : tareos.filter((t) => t.fecha === dia)
  const horasDelDia = delDia.filter((t) => !t.anulado_en).reduce((n, t) => n + t.horas, 0)
  const costoDelDia = delDia.filter((t) => !t.anulado_en).reduce((n, t) => n + t.costo, 0)
  const cargasDelDia = delDia.filter((t) => !t.anulado_en).length
  const reportesDelDia = new Set(delDia.flatMap((t) => (!t.anulado_en && t.reporte ? [t.reporte.id] : []))).size
  const horas = grupos.reduce((n, g) => n + g.horas, 0)
  const costo = grupos.reduce((n, g) => n + g.costo, 0)

  return (
    <>
      <EncabezadoPagina
        titulo="Costeo por código interno"
        ayuda={`Las horas que cada persona trabajó en cada unidad y lo que cuestan. Las del reporte diario de los supervisores entran solas; las demás las carga Recursos Humanos. La hora vale el costo mensual de la persona entre ${HORAS_DEL_MES}.`}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Costeo por código interno' }]}
        acciones={
          edita && (
          <CargarHoras
            hoy={hoy}
            codigos={codigos}
            personal={personal.map((p) => ({
              id: p.id,
              nombre: `${p.nombres} ${p.apellidos}`,
              cargo: p.cargo,
              costo_mensual: p.costo_mensual,
            }))}
          />
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={`/rrhh/costeo?mes=${mesVecino(mes, -1)}`}
            aria-label="Mes anterior"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          <p className="px-1 text-sm font-medium text-texto first-letter:uppercase">{mesLargo(`${mes}-01`)}</p>
          {mes < mesActual && (
            <Link
              href={`/rrhh/costeo?mes=${mesVecino(mes, 1)}`}
              aria-label="Mes siguiente"
              className="inline-flex size-9 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto"
            >
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          )}
        </div>
        <p className="text-xs text-texto-suave">
          <span className="tabular">{horasCortas(horas)}</span> · <span className="tabular">{moneda(costo)}</span> en{' '}
          <span className="tabular">{grupos.length}</span> {grupos.length === 1 ? 'código' : 'códigos'}
          {totalRecargo > 0 && (
            <>
              {' '}
              · con los recargos <span className="tabular whitespace-nowrap">{moneda(costo + totalRecargo)}</span>
            </>
          )}
        </p>
      </div>

      <div className="space-y-5">
        {esperando.length > 0 && (
          <Tarjeta className="border-aviso">
            <TarjetaCabecera
              titulo="Horas de los reportes que esperan su costo"
              descripcion="Tienen horas en reportes diarios pero todavía no tienen costo mensual."
              ayuda="Con su costo mensual en Personal, sus horas entran solas al costeo."
            />
            <TarjetaCuerpo>
              <ul className="space-y-1 text-sm">
                {esperando.map((e) => (
                  <li key={e.trabajador_id} className="flex flex-wrap justify-between gap-2">
                    <span className="text-texto">{e.nombre}</span>
                    <span className="text-xs text-texto-suave">
                      <span className="tabular">{horasCortas(e.horas)}</span> en {e.lineas} {e.lineas === 1 ? 'carga' : 'cargas'} desde el{' '}
                      {fecha(e.desde)}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/rrhh/personal" className="mt-2 inline-block text-sm font-medium text-acento hover:underline">
                Ir a Personal
              </Link>
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera
            titulo="Mano de obra por código interno"
            ayuda="Toca un código para ver quién trabajó en él, cuántas horas y en qué."
          />
          <TarjetaCuerpo className="space-y-2">
            {grupos.length === 0 ? (
              <SinDatos compacto titulo="Todavía no hay horas cargadas este mes" descripcion="Carga las primeras con «Cargar horas»." />
            ) : (
              grupos.map((g) => (
                <details key={g.codigo} className="rounded-lg border border-borde" data-codigo={g.codigo}>
                  <summary className="cursor-pointer px-4 py-3 text-texto">
                    <span className="inline-flex w-[calc(100%-1.5rem)] items-center justify-between gap-3 align-middle">
                      <span className="min-w-0 flex-1">
                        <strong className="block font-mono text-sm">{g.codigo}</strong>
                        <span className="text-xs text-texto-suave">
                          {g.personas.size} {g.personas.size === 1 ? 'persona' : 'personas'} · <span className="tabular">{horasCortas(g.horas)}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <strong className="tabular block text-sm">{moneda(g.costo)}</strong>
                        {/* «del costo del mes»: Gastos del mes reparte por horas y da otro %; aquí es por costo. */}
                        <span className="tabular block text-xs text-texto-suave">{porcentaje(costo > 0 ? (g.costo / costo) * 100 : 0)} del costo<span className="hidden sm:inline"> del mes</span></span>
                        {(recargoDe.get(g.codigo) ?? 0) > 0 && (
                          <span className="tabular block text-xs whitespace-nowrap text-texto-suave">
                            con recargo {moneda(g.costo + (recargoDe.get(g.codigo) ?? 0))}
                          </span>
                        )}
                      </span>
                    </span>
                  </summary>
                  <div className="border-t border-borde">
                    <Tabla apilada>
                      <TablaCabecera>
                        <tr>
                          <TH>Persona</TH>
                          <TH className="text-right">Horas</TH>
                          <TH className="text-right">Costo</TH>
                        </tr>
                      </TablaCabecera>
                      <tbody>
                        {[...g.personas.values()]
                          .sort((a, b) => b.costo - a.costo)
                          .map((p) => (
                            <TR key={p.id}>
                              <TD>
                                <p className="font-medium text-texto">{p.nombre}</p>
                                <p className="text-xs text-texto-suave">
                                  {p.cargo ?? 'Sin cargo'}
                                  {p.labores.size > 0 && ` · ${[...p.labores].join(', ')}`}
                                </p>
                              </TD>
                              <TD className="tabular max-md:inline-block max-md:w-1/3 max-md:align-top md:text-right" data-rotulo="Horas">
                                {horasCortas(p.horas)}
                              </TD>
                              <TD className="tabular max-md:inline-block max-md:w-2/3 max-md:align-top md:text-right" data-rotulo="Costo">
                                <Link
                                  href={enlaceImporte(g.codigo, p.id)}
                                  className="inline-flex min-h-11 items-center font-medium whitespace-nowrap text-acento hover:underline max-sm:-my-3 sm:min-h-0 md:justify-end"
                                  aria-label={`De dónde salen los ${moneda(p.costo)} de ${p.nombre} en ${g.codigo}`}
                                  data-importe-persona={p.id}
                                >
                                  {moneda(p.costo)}
                                </Link>
                                <p className="text-xs whitespace-nowrap text-texto-suave">
                                  {[
                                    p.reportes.size > 0 && `${p.reportes.size} ${p.reportes.size === 1 ? 'reporte' : 'reportes'}`,
                                    p.aMano > 0 && (p.reportes.size > 0 ? `${p.aMano} a mano` : p.aMano === 1 ? 'a mano' : `${p.aMano} a mano`),
                                  ]
                                    .filter(Boolean)
                                    .join(' y ')}
                                </p>
                              </TD>
                            </TR>
                          ))}
                      </tbody>
                    </Tabla>
                    <div className="border-t border-borde px-4 py-3">
                      <Link
                        href={enlaceImporte(g.codigo)}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
                        data-importe-codigo={g.codigo}
                      >
                        <span>
                          Ver las {g.cargas} {g.cargas === 1 ? 'carga' : 'cargas'} que suman <span className="tabular whitespace-nowrap">{moneda(g.costo)}</span>
                        </span>
                      </Link>
                    </div>
                  </div>
                </details>
              ))
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta data-recargo-extras>
          <TarjetaCabecera
            titulo="Recargos de la planilla diaria"
            descripcion={recargos.length > 0 ? `${moneda(totalRecargo)} en ${recargos.length} ${recargos.length === 1 ? 'código' : 'códigos'}` : undefined}
            ayuda="Lo que la planilla diaria pagó de más por las horas extras y por las trabajadas en domingo o feriado (el recargo de la regla sobre la hora de la persona), repartido entre los códigos que esa persona trabajó ese día por sus horas validadas. Las horas de arriba van a su costo; el recargo se suma aparte a la mano de obra de cada código. Las extras que se reservan no llevan recargo hasta que se pagan."
          />
          <TarjetaCuerpo className="space-y-2">
            {recargos.length === 0 ? (
              <SinDatos compacto titulo="Ninguna planilla diaria pagó recargos este mes" />
            ) : (
              recargos.map((r) => (
                <details key={r.codigo} className="rounded-lg border border-borde" data-recargo={r.codigo}>
                  <summary className="cursor-pointer px-4 py-3 text-texto">
                    <span className="inline-flex w-[calc(100%-1.5rem)] items-center justify-between gap-3 align-middle">
                      <span className="min-w-0 flex-1">
                        <strong className="block font-mono text-sm">{r.codigo}</strong>
                        <span className="text-xs text-texto-suave">
                          <span className="tabular">{horasCortas(r.horas)}</span> con recargo en {r.dias} {r.dias === 1 ? 'día' : 'días'}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <strong className="tabular block text-sm">{moneda(r.monto)}</strong>
                        {parteDe(r.monto, manoDeObraDe.get(r.codigo) ?? 0) !== null && (
                          <span className="tabular block text-xs whitespace-nowrap text-texto-suave">
                            {porcentaje(parteDe(r.monto, manoDeObraDe.get(r.codigo) ?? 0))} de su mano de obra
                          </span>
                        )}
                      </span>
                    </span>
                  </summary>
                  <ul className="divide-y divide-borde border-t border-borde text-sm">
                    {r.lineas.map((l, i) => (
                      <li key={`${l.fecha}-${l.documento}-${i}`} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                        <span className="text-texto">
                          <span className="tabular">{fecha(l.fecha)}</span> ·{' '}
                          {l.planilla_id ? (
                            <Link href={`/planilla-diaria/${l.planilla_id}`} className="font-mono text-acento hover:underline">
                              {l.documento}
                            </Link>
                          ) : (
                            <span className="font-mono">{l.documento}</span>
                          )}
                          <span className="text-xs text-texto-suave">
                            {' '}
                            · {l.personas} {l.personas === 1 ? 'persona' : 'personas'} · <span className="tabular">{horasCortas(l.horas)}</span>
                          </span>
                        </span>
                        <span className="tabular text-texto">{moneda(l.monto)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ))
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta className="overflow-hidden" id="dia">
          <TarjetaCabecera
            titulo={
              delCodigo
                ? `De dónde sale la mano de obra de ${delCodigo.codigo}${dePersona ? ` · ${dePersona.nombre}` : ''}`
                : dia
                  ? `Horas cargadas el ${fechaLarga(dia)}`
                  : 'Horas cargadas'
            }
            ayuda={
              delCodigo
                ? 'Cada carga del mes que suma a ese importe: el día, las horas, lo que valía la hora al cargarlas y el reporte diario del que vinieron. Las que cargó RR. HH. a mano no tienen reporte. Lo anulado queda tachado y no suma.'
                : 'Cada carga con su costo. Una mal cargada se anula con su motivo: queda tachada y deja de sumar.'
            }
            descripcion={
              delCodigo
                ? `${moneda(costoDelDia)} · ${horasCortas(horasDelDia)} en ${cargasDelDia} ${cargasDelDia === 1 ? 'carga' : 'cargas'} · ${reportesDelDia} ${reportesDelDia === 1 ? 'reporte diario' : 'reportes diarios'}`
                : dia
                  ? `${horasCortas(horasDelDia)} en ${cargasDelDia} ${cargasDelDia === 1 ? 'carga' : 'cargas'}`
                  : undefined
            }
            acciones={
              delCodigo && (
                <Link
                  href={`/rrhh/costeo?mes=${mes}${conDia}#dia`}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
                  data-quitar-importe
                >
                  Volver a los días
                </Link>
              )
            }
          />
          {!delCodigo && dias.length > 1 && (
            <nav aria-label="Días con horas cargadas" className="flex flex-wrap gap-1.5 px-4 pb-3">
              {dias.map((d) => (
                <Link
                  key={d}
                  href={`/rrhh/costeo?mes=${mes}&dia=${d}#dia`}
                  aria-current={d === dia ? 'page' : undefined}
                  className={`tabular inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border px-2 text-xs font-medium sm:min-h-8 sm:min-w-8 ${
                    d === dia ? 'border-acento bg-acento-suave text-texto' : 'border-borde text-texto-suave hover:text-texto'
                  }`}
                >
                  {Number(d.slice(8, 10))}
                </Link>
              ))}
            </nav>
          )}
          {/* Apilada: en columnas, la persona quedaba en 132 px y el código se partía en el teléfono. */}
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden md:table-cell">Código interno</TH>
                <TH className="text-right">Horas</TH>
                <TH className="text-right">Costo</TH>
                <TH className="text-right">
                  <span className="sr-only">Acciones</span>
                </TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {delDia.length === 0 ? (
                <SinDatos titulo="Sin horas este mes" descripcion={edita ? 'Carga las horas del parte con el botón de arriba.' : 'Recursos Humanos carga las horas del parte.'} />
              ) : (
                delDia.map((t) => {
                  const nombre = t.trabajador ? `${t.trabajador.nombres} ${t.trabajador.apellidos}` : 'Persona sin ficha'
                  const anulado = t.anulado_en !== null
                  return (
                    <TR key={t.id} className={anulado ? 'opacity-60' : undefined}>
                      {/* Un asunto largo del reporte corría la tabla 2 px en el teléfono. */}
                      <TD className="align-top [overflow-wrap:anywhere]">
                        {delCodigo && <p className="tabular text-xs text-texto-suave first-letter:uppercase">{fechaLarga(t.fecha)}</p>}
                        <p className={`font-medium text-texto ${anulado ? 'line-through' : ''}`}>{nombre}</p>
                        <p className="font-mono text-xs text-texto-suave md:hidden">{t.codigo_interno}</p>
                        {t.labor && <p className="text-xs text-texto-suave">{t.labor}</p>}
                        {t.reporte ? (
                          <Link href={`/reportes-diarios/${t.reporte.id}`} className="flex min-h-11 items-center text-xs text-acento hover:underline sm:inline sm:min-h-0" data-reporte-de-la-carga={t.reporte.id}>
                            Del reporte diario{t.reporte.area ? ` de ${t.reporte.area}` : ''}: {t.reporte.asunto}
                          </Link>
                        ) : (
                          delCodigo && <p className="text-xs text-texto-suave">Cargada a mano por RR. HH.</p>
                        )}
                        {anulado && <p className="text-xs text-texto-suave">Anulado: {t.motivo_anulacion}</p>}
                      </TD>
                      <TD className="hidden align-top font-mono text-xs md:table-cell">{t.codigo_interno}</TD>
                      <TD className={cn('tabular align-top max-md:inline-block max-md:w-1/4 md:text-right', anulado && 'line-through')} data-rotulo="Horas">
                        {horasCortas(t.horas)}
                      </TD>
                      <TD className={cn('tabular align-top max-md:inline-block max-md:w-1/2 md:text-right', anulado && 'line-through')} data-rotulo="Costo">
                        {/* El nowrap solo en los montos: en toda la línea corría la tabla de costado en el teléfono. */}
                        <span className="whitespace-nowrap">{moneda(t.costo)}</span>
                        <p className="text-xs text-texto-suave"><span className="whitespace-nowrap">{moneda(t.costo_hora)}</span> la hora</p>
                      </TD>
                      <TD className="text-right align-top max-md:inline-block max-md:w-1/4">
                        {edita && !anulado && (
                          <AnularTareo id={t.id} descripcion={`${horasCortas(t.horas)} de ${nombre} en ${t.codigo_interno} el ${fecha(t.fecha)}`} />
                        )}
                      </TD>
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
        </Tarjeta>
      </div>
    </>
  )
}
