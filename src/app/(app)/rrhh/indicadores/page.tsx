import { CalendarClock, Clock, UserX, Users } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { FiltroDeFecha } from '@/components/estructura/filtro-de-fecha'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Indicador } from '@/components/ui/indicador'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { indicadoresDelPeriodo } from '@/lib/datos/indicadores-rrhh'
import { ANIO_INICIAL_DE_INDICADORES, etiquetaDelPeriodo, nombreDelMes, periodoDeIndicadores, SIN_AREA, tieneAlgo } from '@/lib/dominio/indicadores-rrhh'
import { horasCortas, minutosLargos } from '@/lib/dominio/rrhh'
import { hoyLima, mesLargo } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

export const metadata = { title: 'Indicadores del personal' }

const RUTA = '/rrhh/indicadores'

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`
}

/**
 * Los indicadores de tardanzas, permisos y faltas sin justificar, por área y
 * por persona, con sus figuras (pedido 34 de Administración, 2026-12-12): el
 * mes o el año que se elija, el estado de hoy si no se elige. Lo ven quienes
 * ven la asistencia (RR. HH., Gerencia y Administración); nadie registra aquí:
 * cada cifra lleva a la pantalla donde RR. HH. la registra.
 */
export default async function PaginaIndicadores({ searchParams }: PageProps<'/rrhh/indicadores'>) {
  await exigirPermiso(['rrhh.personal', 'asistencia.ver'])
  const params = await searchParams
  const hoy = hoyLima()
  const periodo = periodoDeIndicadores(params.periodo, hoy)
  const areaElegida = typeof params.area === 'string' && params.area ? params.area : null
  const { meses, porMes, porArea, porPersona, total } = await indicadoresDelPeriodo(periodo, hoy)
  const etiqueta = etiquetaDelPeriodo(periodo, meses)

  const area = areaElegida && porArea.some((a) => a.area === areaElegida) ? areaElegida : null
  const personas = porPersona.filter((p) => tieneAlgo(p) && (!area || (p.area ?? SIN_AREA) === area))
  const sinNada = porPersona.filter((p) => !tieneAlgo(p) && (!area || (p.area ?? SIN_AREA) === area)).length
  const conTardanza = porPersona.filter((p) => p.tardanzas > 0).length
  const conFalta = porPersona.filter((p) => p.faltas > 0).length
  const conPermiso = porPersona.filter((p) => p.permisos > 0).length

  const maxArea = {
    tardanzas: Math.max(0, ...porArea.map((a) => a.tardanzas)),
    permisos: Math.max(0, ...porArea.map((a) => a.permisos)),
    faltas: Math.max(0, ...porArea.map((a) => a.faltas)),
  }
  const maxPersona = {
    tardanzas: Math.max(0, ...personas.map((p) => p.tardanzas)),
    permisos: Math.max(0, ...personas.map((p) => p.permisos)),
    faltas: Math.max(0, ...personas.map((p) => p.faltas)),
  }
  const maxMes = {
    tardanzas: Math.max(0, ...porMes.map((m) => m.tardanzas)),
    permisos: Math.max(0, ...porMes.map((m) => m.permisos)),
    faltas: Math.max(0, ...porMes.map((m) => m.faltas)),
  }
  const anios = Array.from({ length: Number(hoy.slice(0, 4)) - ANIO_INICIAL_DE_INDICADORES + 1 }, (_, i) => ANIO_INICIAL_DE_INDICADORES + i)
  const conArea = (a: string | null) => {
    const q = new URLSearchParams({ periodo: periodo.valor })
    if (a) q.set('area', a)
    return `${RUTA}?${q}`
  }
  // La ficha abre el mes que se mira; con el año, el de hoy.
  const fichaDe = (id: string) => `/rrhh/personal/${id}${periodo.mes ? `?mes=${periodo.valor}` : ''}`

  return (
    <>
      <EncabezadoPagina
        titulo="Indicadores del personal"
        descripcion={etiqueta}
        ayuda="Tardanzas, permisos y faltas sin justificar de cada área y de cada persona, en el mes o en el año que elijas. Las tardanzas son las de Portería con la regla de tardanza; los permisos, los que registró RR. HH. sin contar los anulados; las faltas sin justificar, las observaciones con ese motivo que no se anularon. El área de cada persona es la de su ficha de hoy. Aquí no se registra nada: cada persona lleva a su ficha."
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Indicadores' }]}
      />

      <div className="space-y-5">
        <FiltroDeFecha ruta={RUTA} clave="periodo" etiqueta="Periodo" anios={anios} conDia={false} obligatorio={hoy.slice(0, 7)} />

        <section aria-label={`Cómo va el personal: ${etiqueta}`} className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-cifras-indicadores>
          <Indicador
            titulo="Tardanzas"
            icono={Clock}
            valor={<span className="tabular" data-cifra="tardanzas">{total.tardanzas}</span>}
            pie={`${minutosLargos(total.minutos)} · ${plural(conTardanza, 'persona', 'personas')}`}
          />
          <Indicador
            titulo="Permisos"
            icono={CalendarClock}
            valor={<span className="tabular" data-cifra="permisos">{total.permisos}</span>}
            pie={`${horasCortas(total.horasDePermiso)} · ${plural(conPermiso, 'persona', 'personas')}${total.horasPorJustificar > 0 ? ` · ${horasCortas(total.horasPorJustificar)} por justificar` : ''}`}
          />
          <Indicador
            titulo="Faltas sin justificar"
            icono={UserX}
            valor={<span className="tabular" data-cifra="faltas">{total.faltas}</span>}
            pie={plural(conFalta, 'persona', 'personas')}
          />
          <Indicador
            titulo="Con tardanza, permiso o falta"
            icono={Users}
            valor={<span className="tabular" data-cifra="con-alguna">{total.conAlguna}</span>}
            pie={`de ${plural(total.personas, 'persona', 'personas')}`}
          />
        </section>

        <Tarjeta className="overflow-hidden" data-por-area>
          <TarjetaCabecera
            titulo="Por área"
            descripcion={area ? `Elegida: ${area}` : 'Toca un área para ver solo a su gente'}
            ayuda="Cada barra se mide contra el área que más tiene de esa misma cifra. Cuentan las personas activas hoy y las de baja que tuvieron algo en el periodo."
            acciones={
              area ? (
                <Link href={conArea(null)} className="inline-flex min-h-11 items-center text-sm font-medium text-acento underline-offset-2 hover:underline sm:min-h-0">
                  Ver todas las áreas
                </Link>
              ) : undefined
            }
          />
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Área</TH>
                <TH className="hidden text-right sm:table-cell">Personas</TH>
                <TH className="hidden text-right sm:table-cell">Tardanzas</TH>
                <TH className="hidden text-right sm:table-cell">Permisos</TH>
                <TH className="hidden text-right sm:table-cell">Faltas</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {porArea.length === 0 ? (
                <SinDatos titulo="No hay personal registrado" descripcion="Recursos Humanos registra al personal en «Personal»." />
              ) : (
                porArea.map((a) => (
                  <TR key={a.area} data-area={a.area} className={area === a.area ? 'bg-acento-suave' : undefined}>
                    <TD>
                      <Link
                        href={area === a.area ? conArea(null) : conArea(a.area)}
                        aria-current={area === a.area ? 'true' : undefined}
                        className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                      >
                        {a.area}
                      </Link>
                      <DetalleEnTelefono>
                        <p className="text-xs text-texto-suave">
                          {plural(a.personas, 'persona', 'personas')} · {a.conAlguna} con tardanza, permiso o falta
                        </p>
                        <CifrasEnTelefono
                          cifras={[
                            { rotulo: 'Tardanzas', valor: a.tardanzas, max: maxArea.tardanzas, pie: a.minutos ? minutosLargos(a.minutos) : null },
                            { rotulo: 'Permisos', valor: a.permisos, max: maxArea.permisos, pie: a.horasDePermiso ? horasCortas(a.horasDePermiso) : null },
                            { rotulo: 'Faltas', valor: a.faltas, max: maxArea.faltas },
                          ]}
                        />
                      </DetalleEnTelefono>
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <p className="tabular">{a.personas}</p>
                      <p className="text-xs text-texto-suave">{a.conAlguna} con tardanza, permiso o falta</p>
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra valor={a.tardanzas} max={maxArea.tardanzas} titulo={`${plural(a.tardanzas, 'tardanza', 'tardanzas')} en ${a.area}`} pie={a.minutos ? minutosLargos(a.minutos) : null} />
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra
                        valor={a.permisos}
                        max={maxArea.permisos}
                        titulo={`${plural(a.permisos, 'permiso', 'permisos')} en ${a.area}`}
                        pie={a.horasDePermiso ? horasCortas(a.horasDePermiso) : null}
                      />
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra valor={a.faltas} max={maxArea.faltas} titulo={`${plural(a.faltas, 'falta sin justificar', 'faltas sin justificar')} en ${a.area}`} />
                    </TD>
                  </TR>
                ))
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        <Tarjeta className="overflow-hidden" data-por-persona>
          <TarjetaCabecera
            titulo={area ? `Por persona · ${area}` : 'Por persona'}
            descripcion={`${plural(personas.length, 'persona', 'personas')} con tardanza, permiso o falta${sinNada > 0 ? ` · ${sinNada} sin ninguna` : ''}`}
            ayuda="Primero quien tiene más faltas, después más tardanzas. Cada barra se mide contra la persona que más tiene de esa misma cifra. Toca el nombre para abrir su ficha."
          />
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden text-right sm:table-cell">Tardanzas</TH>
                <TH className="hidden text-right sm:table-cell">Permisos</TH>
                <TH className="hidden text-right sm:table-cell">Faltas</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {personas.length === 0 ? (
                <SinDatos
                  titulo={area ? `Nadie de ${area} tiene tardanzas, permisos ni faltas` : 'Nadie tiene tardanzas, permisos ni faltas'}
                  descripcion={`En ${etiqueta.charAt(0).toLowerCase()}${etiqueta.slice(1)}. Elige otro periodo arriba.`}
                />
              ) : (
                personas.map((p) => (
                  <TR key={p.id} data-persona={p.id}>
                    <TD>
                      <Link href={fichaDe(p.id)} className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0">
                        {p.nombre}
                      </Link>
                      <p className="text-xs text-texto-suave">
                        {[p.cargo ?? 'Sin cargo', area ? null : (p.area ?? SIN_AREA), p.activo ? null : 'de baja'].filter(Boolean).join(' · ')}
                      </p>
                      <DetalleEnTelefono>
                        <CifrasEnTelefono
                          cifras={[
                            { rotulo: 'Tardanzas', valor: p.tardanzas, max: maxPersona.tardanzas, pie: p.minutos ? minutosLargos(p.minutos) : null },
                            { rotulo: 'Permisos', valor: p.permisos, max: maxPersona.permisos, pie: p.permisos ? horasCortas(p.horasDePermiso) : null },
                            { rotulo: 'Faltas', valor: p.faltas, max: maxPersona.faltas },
                          ]}
                        />
                      </DetalleEnTelefono>
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra valor={p.tardanzas} max={maxPersona.tardanzas} titulo={plural(p.tardanzas, 'tardanza', 'tardanzas')} pie={p.minutos ? minutosLargos(p.minutos) : null} />
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra
                        valor={p.permisos}
                        max={maxPersona.permisos}
                        titulo={plural(p.permisos, 'permiso', 'permisos')}
                        pie={p.permisos ? `${horasCortas(p.horasDePermiso)}${p.horasPorJustificar > 0 ? ` · ${horasCortas(p.horasPorJustificar)} por justificar` : ''}` : null}
                      />
                    </TD>
                    <TD className="hidden text-right sm:table-cell">
                      <Cifra valor={p.faltas} max={maxPersona.faltas} titulo={plural(p.faltas, 'falta sin justificar', 'faltas sin justificar')} />
                    </TD>
                  </TR>
                ))
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        {!periodo.mes && porMes.length > 0 && (
          <Tarjeta className="overflow-hidden" data-mes-a-mes>
            <TarjetaCabecera titulo="Mes a mes" descripcion={`${porMes.length === 12 ? 'Los doce meses' : `Hasta ${mesLargo(`${porMes[porMes.length - 1].mes}-01`)}`}`} ayuda="De toda la empresa, sin el filtro de área. Cada barra se mide contra el mes que más tiene de esa misma cifra." />
            <Tabla>
              <TablaCabecera>
                <tr>
                  <TH>Mes</TH>
                  <TH className="text-right">Tardanzas</TH>
                  <TH className="text-right">Permisos</TH>
                  <TH className="text-right">Faltas</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {porMes.map((m) => (
                  <TR key={m.mes} data-mes={m.mes}>
                    <TD>
                      <Link href={`${RUTA}?periodo=${m.mes}`} className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 first-letter:uppercase hover:underline sm:min-h-0">
                        {nombreDelMes(m.mes.slice(5, 7))}
                      </Link>
                    </TD>
                    <TD className="text-right">
                      <Cifra valor={m.tardanzas} max={maxMes.tardanzas} titulo={plural(m.tardanzas, 'tardanza', 'tardanzas')} />
                    </TD>
                    <TD className="text-right">
                      <Cifra valor={m.permisos} max={maxMes.permisos} titulo={plural(m.permisos, 'permiso', 'permisos')} />
                    </TD>
                    <TD className="text-right">
                      <Cifra valor={m.faltas} max={maxMes.faltas} titulo={plural(m.faltas, 'falta sin justificar', 'faltas sin justificar')} />
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Tabla>
          </Tarjeta>
        )}

        <ReportePorPeriodo
          key={periodo.valor}
          ruta={`${RUTA}/reporte`}
          hoy={hoy}
          periodoInicial={periodo.mes ? 'mes' : 'anio'}
          fechaInicial={`${periodo.anio}-${periodo.mes || '01'}-01`}
          filtros={area ? { area } : {}}
          detalle={area ? `solo el área ${area}` : null}
          que="los indicadores por área y por persona"
          periodos={['mes', 'anio']}
        />
      </div>
    </>
  )
}

/**
 * Una cifra con su barra: el número a la vista y la barra debajo, medida
 * contra la mayor de su columna (un solo tono: es cuánto, no qué). Con cero no
 * hay barra, solo la pista.
 */
function Cifra({ valor, max, titulo, pie, className = 'ml-auto max-w-36 min-w-14' }: { valor: number; max: number; titulo: string; pie?: string | null; className?: string }) {
  const ancho = max > 0 && valor > 0 ? Math.max(6, Math.round((valor / max) * 100)) : 0
  return (
    <div className={`w-full ${className}`} title={titulo}>
      <p className={`tabular ${valor > 0 ? 'font-semibold text-texto' : 'text-texto-suave'}`}>{valor}</p>
      <div aria-hidden className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutro-suave">
        {ancho > 0 && <div className="h-full rounded-full bg-serie-1" style={{ width: `${ancho}%` }} />}
      </div>
      {pie && <p className="mt-1 text-xs text-texto-suave">{pie}</p>}
    </div>
  )
}

/**
 * En el teléfono las tres cifras no caben como columnas (la de Faltas quedaba
 * fuera de la pantalla): van bajo el nombre, cada una con su rótulo.
 */
function CifrasEnTelefono({ cifras }: { cifras: { rotulo: string; valor: number; max: number; pie?: string | null }[] }) {
  return (
    <dl className="mt-2 grid grid-cols-3 gap-3">
      {cifras.map((c) => (
        <div key={c.rotulo} className="min-w-0">
          <dt className="text-xs text-texto-suave">{c.rotulo}</dt>
          <dd className="mt-1">
            <Cifra valor={c.valor} max={c.max} titulo={`${c.rotulo}: ${c.valor}`} pie={c.pie} className="" />
          </dd>
        </div>
      ))}
    </dl>
  )
}
