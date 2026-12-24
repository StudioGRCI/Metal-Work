import { AlertTriangle, CheckCircle2, ChevronDown } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Recorrido } from '@/components/ui/recorrido'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { loQueFaltaDePlanillas, type LoQueFalta } from '@/lib/datos/planillas'
import { recorridoDePlanillas } from '@/lib/datos/recorrido'
import { planillaAjusteDesde, planillaAlCosto, restadoDelMes, type PersonaAlCosto } from '@/lib/datos/rrhh'
import { TIPO_PLANILLA, definir, nombreDePlanilla } from '@/lib/dominio/estados'
import { avisoDobleResta, detallePlanilla, tardanzasYPermisosDelExcel } from '@/lib/dominio/planilla-excel'
import { describirRecorridoDeLaPlanilla } from '@/lib/dominio/recorrido'
import { DESCUENTOS_DESDE, horasCortas } from '@/lib/dominio/rrhh'
import { fecha, hoyLima, mesLargo, moneda, periodo } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

import { CrearPlanilla } from './crear-planilla'
import { AgregarPersona, CerrarPlanilla, QuitarPersona, QuitarPlanilla } from './formularios'
import { ImportarPlanilla } from './importar'

export const metadata = { title: 'Planillas' }

/** Lo que el servicio entrega por consulta, como mucho. */
const POR_PAGINA = 1000

/**
 * Lee todas las filas de una consulta `.in()`: de a 150 identificadores, para
 * no alargar la URL, y cada tanda de a 1000 filas hasta que no quede nada.
 */
async function enTandas<T>(
  ids: string[],
  leer: (tanda: string[], desde: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = []
  for (let i = 0; i < ids.length; i += 150) {
    for (let desde = 0; ; desde += POR_PAGINA) {
      const { data, error } = await leer(ids.slice(i, i + 150), desde)
      if (error) throw new Error(`No se pudieron cargar las planillas: ${error.message}`)
      filas.push(...(data ?? []))
      if ((data ?? []).length < POR_PAGINA) break
    }
  }
  return filas
}

export default async function PaginaRRHH() {
  const perfil = await exigirPermiso('rrhh.ver_planillas')
  const gestiona = editaComoRrhh(perfil, 'rrhh.gestionar_planillas')
  const db = await createClient()
  const planillas = await db.from('planillas').select('id,tipo,periodo,moneda,estado').order('periodo', { ascending: false }).limit(50)
  if (planillas.error) throw new Error(`No se pudieron cargar las planillas: ${planillas.error.message}`)
  // Las personas de ESTAS planillas, enteras. Antes se pedían las de todas las
  // planillas de la historia, del más viejo al más nuevo y con el tope de 1000
  // filas del servicio: pasados unos meses las planillas nuevas salían con 0
  // personas y S/ 0.00.
  const esteMes = `${hoyLima().slice(0, 7)}-01`
  // Lo que el sistema ya restó en cada mes de las de taller en preparación, para
  // compararlo con los descuentos del Excel: no se vuelve a restar.
  const veRestado = puede(perfil, ['rrhh.personal', 'planilla_diaria.preparar'])
  const mesesAbiertos = [
    ...new Set((planillas.data ?? []).filter((p) => p.tipo === 'TALLER' && p.estado === 'BORRADOR').map((p) => p.periodo.slice(0, 7))),
  ]
  // El recorrido de cada planilla y, de las que están en preparación, lo que falta
  // para cerrarlas (migración 20261126610000). Si no se pueden leer, la tarjeta lo
  // dice y lo demás sigue: no tumban la pantalla de las planillas.
  const ids = (planillas.data ?? []).map((p) => p.id)
  const enPreparacion = (planillas.data ?? []).filter((p) => p.estado === 'BORRADOR' && p.tipo !== 'SUBCONTRATOS').map((p) => p.id)
  const [personas, alCosto, restados, ajusteDesde, recorridos, faltas] = await Promise.all([
    enTandas(ids, (tanda, desde) =>
      db.from('planilla_personas').select('id,planilla_id,nombre,documento,monto,detalle,origen_hoja,fila_origen')
        .in('planilla_id', tanda).order('creado_en').order('id').range(desde, desde + POR_PAGINA - 1)),
    // Cómo entra al costo cada persona de las de taller (migración 20261026210000): por sus horas y el ajuste al cerrar.
    Promise.all((planillas.data ?? []).filter((p) => p.tipo === 'TALLER' && p.moneda === 'PEN').map((p) => planillaAlCosto(p.id))),
    veRestado ? Promise.all(mesesAbiertos.map(async (m) => [m, await restadoDelMes(m)] as const)) : Promise.resolve([]),
    // Desde qué mes la de taller ajusta (noviembre de 2026): la de antes queda como registro.
    planillaAjusteDesde(),
    recorridoDePlanillas(ids).catch((e: unknown) => {
      console.error('[planillas] no se pudo leer el recorrido:', e)
      return null
    }),
    loQueFaltaDePlanillas(enPreparacion).catch((e: unknown) => {
      console.error('[planillas] no se pudo leer lo que falta para cerrar:', e)
      return null
    }),
  ])
  // Los reportes del mes que faltan los lee quien lee los reportes; «tu visto» y
  // «Darles el visto» son solo para quien lo da (no el administrador, que mira).
  const veReportes = puede(perfil, 'reporte_diario.ver')
  const veSubcontratosDeManoDeObra = puede(perfil, 'subcontratos.mano_obra')
  // Quién no tiene cuenta lo lee quien lee las cuentas, como en la base: solo
  // RR. HH., sin el atajo del administrador (migración 20261126620000).
  const veCuentas = editaComoRrhh(perfil, 'rrhh.personal')
  const daElVisto = editaComoRrhh(perfil, 'reporte_diario.validar_rrhh')
  const restadoDe = new Map(restados)
  const comoEntra = new Map<string, PersonaAlCosto>(alCosto.flatMap((m) => [...m]))
  const sinPlanillas = (planillas.data ?? []).length === 0
  // «noviembre de 2026»: el mes sale de la base, no se escribe aquí.
  const desdeTexto = mesLargo(ajusteDesde)

  return (
    <>
      <EncabezadoPagina
        titulo="Planillas"
        ayuda={`Tres planillas por mes: taller, administrativa y subcontratos. Se importan del Excel de la planilla. La de taller completa la mano de obra de cada código: por las horas de los reportes ya entró el costo mensual de cada persona entre 240 (y los recargos de sus horas extras y de sus domingos o feriados trabajados), y al cerrar, la diferencia con su costo real del Excel se reparte entre los códigos que trabajó, por esas mismas horas. Quien no tiene ficha en Personal o no cargó horas reparte su costo por las horas de todos. El ajuste va desde ${desdeTexto}: las de taller de antes quedan como registro. El costeo de una unidad se cierra cuando está cerrada la planilla de taller de cada mes en que trabajó, desde ${desdeTexto}. La administrativa y la de subcontratos quedan como registro: la oficina entra por Pagos de la oficina y los subcontratos por Subcontratos.`}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Planillas' }]}
      />

      {gestiona && <CrearPlanilla sinPlanillas={sinPlanillas} esteMes={esteMes} />}

      <div className="space-y-5">
        {sinPlanillas && (
          <Tarjeta>
            <TarjetaCuerpo>
              <SinDatos
                enTabla={false}
                titulo="Todavía no hay planillas"
                descripcion={
                  gestiona
                    ? 'Crea la del mes en «Crear planilla del mes» y después importa su Excel.'
                    : 'Las crea Recursos Humanos cada mes; aparecen aquí en cuanto se crean.'
                }
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        {(planillas.data ?? []).map((p) => {
          const divisa = p.moneda === 'USD' ? 'USD' : 'PEN'
          const deEsta = personas
            .filter((x) => x.planilla_id === p.id)
            .map((x) => {
              const detalle = detallePlanilla.safeParse(x.detalle)
              return { ...x, monto: Number(x.monto), costo: comoEntra.get(x.id) ?? null, detalle: detalle.success ? detalle.data : null }
            })
          const total = deEsta.reduce((n, x) => n + x.monto, 0)
          const deTaller = p.tipo === 'TALLER' && p.moneda === 'PEN'
          // La de taller de antes de noviembre de 2026 queda como registro: no ajusta nada (DKS, 2026-10-26).
          const soloRegistro = deTaller && p.periodo < ajusteDesde
          // Desde octubre de 2026 el sistema resta del pago las tardanzas y los permisos descontados de la
          // gente de taller y de la oficina: si el Excel también los trae, se restan dos veces.
          const restaSola = p.tipo !== 'SUBCONTRATOS' && p.periodo >= `${DESCUENTOS_DESDE}-01`
          // Lo que de verdad llega a los códigos, no el ajuste teórico: un mes sin horas no tiene adónde.
          const ajuste = deEsta.reduce((n, x) => n + (x.costo?.entra ?? 0), 0)
          const sinFicha = deEsta.filter((x) => x.costo?.como === 'SIN_FICHA').length
          // Quien tiene ajuste y no lo lleva a ningún código: el mes sin horas. La de antes de noviembre no lleva ajuste.
          const sinDestino = deEsta.filter((x) => x.costo && x.costo.como !== 'ANTES' && x.costo.ajuste !== 0 && x.costo.entra === 0).length
          // Un mes sin horas es un dato del mes: se dice una vez, en la cabecera, y no en cada persona.
          const mesSinHoras = !soloRegistro && deEsta.some((x) => x.costo && (x.costo.como === 'SIN_HORAS' || x.costo.como === 'SIN_FICHA') && !x.costo.mes_con_horas)
          const restadoDelMes = restadoDe.get(p.periodo.slice(0, 7))
          const porEmpresa = new Map<string, { n: number; monto: number }>()
          for (const x of deEsta) {
            const e = x.detalle ? (x.detalle.empresa ?? 'Sin empresa') : 'Registro manual'
            const v = porEmpresa.get(e) ?? { n: 0, monto: 0 }
            porEmpresa.set(e, { n: v.n + 1, monto: v.monto + x.monto })
          }
          const abierta = p.estado === 'BORRADOR'
          const titulo = `${nombreDePlanilla(p.tipo)} de ${periodo(p.periodo)}`
          const mesTerminado = p.periodo < esteMes
          // La planilla de taller de un mes que ya pasó, sin cerrar: es la que cuenta el globo de Planillas.
          const esperaCierre = deTaller && !soloRegistro && abierta && mesTerminado

          return (
            <Tarjeta key={p.id} data-planilla={p.id} data-estado={p.estado}>
              <TarjetaCabecera
                titulo={`${definir(TIPO_PLANILLA, p.tipo).etiqueta} · ${periodo(p.periodo)}`}
                descripcion={
                  <>
                    {`${abierta ? 'En preparación' : 'Cerrada'} · ${deEsta.length} ${deEsta.length === 1 ? 'persona' : 'personas'} · costo ${moneda(total, divisa)}${
                      deTaller && deEsta.length > 0
                        ? soloRegistro
                          ? ' · queda como registro'
                          : ` · ajuste ${moneda(ajuste)}${abierta ? ' al cerrar' : ' en los códigos'}`
                        : ''
                    }${deTaller && sinFicha > 0 ? ` · ${sinFicha} sin ficha` : ''}`}
                    {mesSinHoras && (
                      <span className="mt-1 block text-texto" data-mes-sin-horas>
                        El mes no tiene horas en ningún código: este costo no llega a ninguna unidad.
                      </span>
                    )}
                  </>
                }
                acciones={
                  gestiona && abierta && p.moneda === 'PEN' ? (
                    <ImportarPlanilla planillaId={p.id} restaSola={restaSola} />
                  ) : undefined
                }
              />
              <TarjetaCuerpo className="space-y-4">
                {abierta && p.tipo !== 'SUBCONTRATOS' && (
                  <LoQueFaltaParaCerrar
                    planillaId={p.id}
                    faltas={faltas === null ? null : (faltas.get(p.id) ?? [])}
                    deTaller={p.tipo === 'TALLER'}
                    mes={p.periodo.slice(0, 7)}
                    veReportes={veReportes}
                    veCuentas={veCuentas}
                    daElVisto={daElVisto}
                    conGente={deEsta.length > 0}
                  />
                )}
                {esperaCierre && (
                  <p className="text-xs text-texto-suave" data-espera-cierre>
                    <Insignia tono="aviso">Mes terminado, sin cerrar</Insignia>{' '}
                    {deEsta.length > 0
                      ? 'Mientras siga en preparación, su ajuste no entra a la mano de obra de los códigos.'
                      : 'Se cierra cuando tenga a su gente: su ajuste completa la mano de obra de los códigos del mes.'}
                  </p>
                )}
                {porEmpresa.size > 0 && (
                  <ul className="flex flex-wrap gap-2 text-xs" aria-label="Costo por empresa">
                    {[...porEmpresa].map(([empresa, v]) => (
                      <li key={empresa} className="rounded-[var(--radius-base)] bg-superficie-2 px-2.5 py-1.5 text-texto">
                        <span className="font-medium">{empresa}</span> · {v.n} · <span className="tabular">{moneda(v.monto, divisa)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {soloRegistro && deEsta.length > 0 && (
                  <p className="text-xs text-texto-suave" data-solo-registro>
                    Queda como registro: el ajuste de la planilla de taller empieza en {desdeTexto}, así que la diferencia con lo que entró
                    por horas no se reparte entre los códigos.
                  </p>
                )}

                {p.tipo === 'SUBCONTRATOS' && veSubcontratosDeManoDeObra && (
                  <p className="text-sm text-texto" data-aviso-mano-de-obra>
                    Los soldadores y demás oficios subcontratados no se agregan aquí: se llevan en{' '}
                    <Link href="/rrhh/subcontratos" className="font-medium text-acento underline-offset-2 hover:underline">
                      Subcontratos de mano de obra
                    </Link>
                    , con su código interno, su avance y sus recibos por honorarios.
                  </p>
                )}

                {!deTaller && deEsta.length > 0 && (
                  <p className="text-xs text-texto-suave">
                    {p.tipo === 'ADMINISTRATIVA'
                      ? 'Queda como registro: el costo de la oficina entra por Pagos de la oficina.'
                      : p.tipo === 'SUBCONTRATOS'
                        ? 'Queda como registro: los subcontratos entran al costo por Subcontratos.'
                        : 'Queda como registro: solo la planilla de taller en soles ajusta la mano de obra de los códigos.'}
                  </p>
                )}

                {abierta && deEsta.length === 0 && (
                  <p className="text-sm text-texto-suave">
                    {!gestiona
                      ? 'Sin personas todavía: Recursos Humanos la está preparando.'
                      : p.moneda === 'PEN'
                        ? 'Sin personas todavía. Importa el Excel de la planilla con el botón de la cabecera o agrega a alguien a mano.'
                        : 'Sin personas todavía. Agrégalas a mano con «Agregar persona o subcontrato a mano».'}
                  </p>
                )}

                {/* Cada persona es una fila que se abre: pliegue chico, no sección. */}
                {deEsta.map((x) => {
                  const enElExcel = restaSola && x.detalle ? tardanzasYPermisosDelExcel(x.detalle.conceptos) : null
                  const avisos = [...(x.detalle?.avisos ?? []), ...(enElExcel ? [avisoDobleResta(enElExcel)] : [])]
                  const resumen = x.costo ? resumenAlCosto(x.costo) : null
                  return (
                    <details key={x.id} className="group rounded-lg border border-borde">
                      <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 px-4 py-3 text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento [&::-webkit-details-marker]:hidden">
                        <span className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0">
                            <strong className="block text-sm">{x.nombre}</strong>
                            <span className="block text-xs text-texto-suave">
                              {x.detalle
                                ? `${x.detalle.puesto || 'Sin puesto'}${x.detalle.empresa ? ` · ${x.detalle.empresa}` : ''}`
                                : 'Registro manual'}
                              {resumen && <> · {resumen}</>}
                            </span>
                            {avisos.length > 0 && (
                              <Insignia tono="aviso" className="mt-1">
                                <AlertTriangle aria-hidden className="size-3" />
                                {avisos.length === 1 ? '1 aviso' : `${avisos.length} avisos`}
                              </Insignia>
                            )}
                          </span>
                          <strong className="tabular text-sm">{moneda(x.monto, divisa)}</strong>
                        </span>
                        <ChevronDown aria-hidden className="mt-0.5 size-4 shrink-0 text-texto-suave transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="space-y-4 border-t border-borde p-4">
                        {avisos.length > 0 && (
                          <ul className="space-y-1 text-sm text-aviso">
                            {avisos.map((a, i) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                                {a}
                              </li>
                            ))}
                          </ul>
                        )}
                        {x.detalle && (
                          <>
                            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                              {(
                                [
                                  ['Remuneración bruta', x.detalle.ingresos],
                                  ['Descuentos', x.detalle.descuentos],
                                  ['Neto a pagar', x.detalle.neto],
                                  ['EsSalud (empresa)', x.detalle.aporte_empleador],
                                ] as const
                              ).map(([etiqueta, valor]) => (
                                <div key={etiqueta}>
                                  <dt className="text-xs text-texto-suave">{etiqueta}</dt>
                                  <dd className="mt-1 tabular font-semibold text-texto">{moneda(valor, divisa)}</dd>
                                </div>
                              ))}
                            </dl>
                            <p className="text-xs text-texto-suave">
                              {x.detalle.dias} días · {x.detalle.horas} horas · {x.detalle.horas_extras} horas extra
                              {x.origen_hoja && (
                                <>
                                  {' '}
                                  · {x.origen_hoja}, fila {x.fila_origen}
                                </>
                              )}
                            </p>
                            <Pliegue titulo="Ver conceptos del Excel">
                              <dl className="divide-y divide-borde">
                                {x.detalle.conceptos.map((c, i) => (
                                  <div key={i} className="flex justify-between gap-4 py-2 text-sm">
                                    <dt className="text-texto-suave">
                                      {c.nombre} · {c.tipo === 'INGRESO' ? 'Ingreso' : 'Descuento'}
                                    </dt>
                                    <dd className="tabular text-texto">{moneda(c.importe, divisa)}</dd>
                                  </div>
                                ))}
                              </dl>
                            </Pliegue>
                          </>
                        )}
                        {x.costo && <p className="text-xs text-texto-suave" data-al-costo>{explicacionAlCosto(x.costo, abierta, desdeTexto)}</p>}
                        {x.costo?.trabajador_id && restadoDelMes && (
                          <YaRestado restado={restadoDelMes.get(x.costo.trabajador_id)} mes={periodo(p.periodo)} enElExcel={enElExcel} />
                        )}
                        {gestiona && abierta && (
                          <div className="flex justify-end border-t border-borde pt-3">
                            <QuitarPersona personaId={x.id} nombre={x.nombre} />
                          </div>
                        )}
                      </div>
                    </details>
                  )
                })}

                {/* Pliegues de un formulario dentro de la tarjeta de la planilla: el
                    pliegue chico, no la sección. */}
                {gestiona && abierta && (
                  <>
                    <Pliegue titulo="Agregar persona o subcontrato a mano" enCaja>
                      <AgregarPersona planillaId={p.id} tipo={p.tipo} />
                    </Pliegue>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <CerrarPlanilla
                        id={p.id}
                        titulo={titulo}
                        deTaller={deTaller}
                        soloRegistro={soloRegistro}
                        ajusteDesde={desdeTexto}
                        entra={ajuste}
                        sinDestino={sinDestino}
                        mesTerminado={mesTerminado}
                      />
                      {deEsta.length === 0 && <QuitarPlanilla id={p.id} titulo={titulo} />}
                    </div>
                  </>
                )}
              </TarjetaCuerpo>
              <Recorrido
                pasos={recorridos === null ? null : describirRecorridoDeLaPlanilla(recorridos.get(p.id) ?? [])}
                femenino
                className="border-t border-borde"
              />
            </Tarjeta>
          )
        })}
      </div>
    </>
  )
}

/**
 * «41 h en 2 códigos · ajuste S/ 590,00», en la fila de la persona. La de antes
 * del ajuste no lleva nada, ni la del mes sin horas en ningún código: lo dicen la
 * cabecera y la fila abierta, y en cada fila era la misma frase.
 */
function resumenAlCosto(c: PersonaAlCosto): string | null {
  switch (c.como) {
    case 'HORAS':
      return `${horasCortas(c.horas)} en ${c.codigos} ${c.codigos === 1 ? 'código' : 'códigos'} · ajuste ${moneda(c.ajuste)}`
    case 'SIN_COSTO':
      return `${horasCortas(c.horas)} en el reporte, sin costo mensual en su ficha · ajuste ${moneda(c.ajuste)}`
    case 'SIN_FICHA':
      return c.mes_con_horas ? 'sin ficha en Personal: su costo se reparte entre todos los códigos del mes' : 'sin ficha en Personal'
    case 'SIN_HORAS':
      // A dónde va su costo lo cuenta la fila abierta.
      return c.mes_con_horas ? 'sin horas en el mes' : null
    case 'OFICINA':
      return 'de planilla administrativa: no entra por aquí'
    case 'ANTES':
      return null
  }
}

/** Lo mismo, con las cuentas, al abrir la fila. */
function explicacionAlCosto(c: PersonaAlCosto, abierta: boolean, desdeTexto: string) {
  const cuando = abierta ? 'Al cerrar la planilla' : 'Con la planilla cerrada'
  const reparte = abierta ? 'se reparte' : 'se repartió'
  const recargo = c.recargo !== 0 ? `, y ${moneda(c.recargo)} de los recargos que pagó la planilla diaria` : ''
  const deTodos = c.mes_con_horas
    ? `${cuando}, su costo (${moneda(c.costo)}) ${reparte} entre los códigos del mes por las horas de todos.`
    : `Ese mes no tiene horas en ningún código: su costo (${moneda(c.costo)}) no llega a ninguna unidad.`
  switch (c.como) {
    case 'HORAS':
      return `Por sus ${horasCortas(c.horas)} de los reportes del mes ya entraron ${moneda(c.costo_horas)} a ${c.codigos === 1 ? 'su código' : `sus ${c.codigos} códigos`}${recargo}. ${cuando}, la diferencia con su costo real (${moneda(c.costo)}), ${moneda(c.ajuste)}, ${reparte} entre esos códigos por las mismas horas.`
    case 'SIN_COSTO':
      return `${c.trabajador ?? 'Esta persona'} tiene ${horasCortas(c.horas)} en los reportes del mes, pero su ficha no tiene costo mensual: esas horas todavía no suman${recargo}. ${cuando}, ${moneda(c.ajuste)} de su costo real (${moneda(c.costo)}) ${reparte} entre ${c.codigos === 1 ? 'su código' : `sus ${c.codigos} códigos`} por esas horas. Cuando su ficha tenga el costo mensual, sus horas entran por él y el ajuste se rehace solo.`
    case 'SIN_FICHA':
      return `No se encontró su ficha en Personal por su DNI ni por su nombre. ${deTodos} Si es de la empresa, puede que su nombre o su DNI no sean los de su ficha.`
    case 'SIN_HORAS':
      return `${c.trabajador ?? 'Esta persona'} no tiene horas en los reportes del mes. ${deTodos}`
    case 'OFICINA':
      return `${c.trabajador ?? 'Esta persona'} es de planilla administrativa en Personal: su costo entra por Pagos de la oficina, no por esta planilla.`
    case 'ANTES':
      return `Es de antes de ${desdeTexto}, cuando empieza el ajuste: la planilla queda como registro y la diferencia con su costo real no se reparte entre los códigos. Las de antes de octubre de 2026 se repartían por OT, y ese reparto sigue en el costeo anterior de la OT.`
  }
}

/** Lo que el sistema ya le restó en el mes y, si el Excel también lo trae en sus descuentos, que es el mismo. */
function YaRestado({
  restado,
  mes,
  enElExcel,
}: {
  restado: { tardanzas: number; permisos: number } | undefined
  mes: string
  /** Lo que el Excel le resta por tardanzas y permisos, en palabras (`tardanzasYPermisosDelExcel`). */
  enElExcel: string | null
}) {
  if (!restado || (restado.tardanzas === 0 && restado.permisos === 0)) return null
  const partes = [
    restado.tardanzas !== 0 && `tardanzas ${moneda(restado.tardanzas)}`,
    restado.permisos !== 0 && `permisos ${moneda(restado.permisos)}`,
  ].filter(Boolean)
  return (
    <p className="text-xs text-texto-suave" data-ya-restado>
      En {mes} el sistema ya le restó de su pago{' '}
      <span className="tabular whitespace-nowrap text-texto">{moneda(restado.tardanzas + restado.permisos)}</span> ({partes.join(', ')}).
      {enElExcel && <> El Excel también le resta {enElExcel}: es el mismo descuento.</>}
    </p>
  )
}

/** «1 reporte», «3 reportes». */
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * Lo que falta para cerrar la planilla en preparación: los reportes del mes que
 * esperan el visto de RR. HH. o están observados (de la de taller) y quien no
 * tiene cuenta bancaria o ficha. Avisa: cerrar sigue siendo decisión de RR. HH.
 * `faltas` en `null` es «no se pudo leer», y se dice.
 */
function LoQueFaltaParaCerrar({
  planillaId,
  faltas,
  deTaller,
  mes,
  veReportes,
  veCuentas,
  daElVisto,
  conGente,
}: {
  planillaId: string
  faltas: LoQueFalta[] | null
  deTaller: boolean
  /** `YYYY-MM`, para abrir los reportes del mes. */
  mes: string
  veReportes: boolean
  veCuentas: boolean
  daElVisto: boolean
  conGente: boolean
}) {
  if (faltas === null) {
    return (
      <p role="status" className="text-xs text-aviso" data-lo-que-falta="sin-leer">
        No se pudo leer lo que falta para cerrarla. Recarga la página; si continúa, avisa al administrador.
      </p>
    )
  }
  const sinVisto = faltas.filter((f) => f.clase === 'REPORTE_SIN_VISTO')
  const observados = faltas.filter((f) => f.clase === 'REPORTE_OBSERVADO')
  const sinCuenta = faltas.filter((f) => f.clase === 'SIN_CUENTA')
  const sinFicha = faltas.filter((f) => f.clase === 'SIN_FICHA')
  const revisa = [deTaller && veReportes ? 'los reportes del mes' : null, conGente && veCuentas ? 'las cuentas de su gente' : null].filter(Boolean)

  if (faltas.length === 0) {
    // Sin gente todavía no se puede cerrar: lo dice la tarjeta («Sin personas todavía»), no «no falta nada».
    if (!conGente || revisa.length === 0) return null
    return (
      <p className="flex items-start gap-2 text-sm text-texto-suave" data-lo-que-falta="nada">
        <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-exito" />
        <span>
          {/* Sin `veCuentas` (el administrador) no sabe de las cuentas: no dice «no falta nada». */}
          {veCuentas ? `No falta nada para cerrarla: ${revisa.join(' y ')} están al día.` : `${revisa.join(' y ').replace(/^./, (c) => c.toUpperCase())} están al día.`}
        </span>
      </p>
    )
  }

  const enlace = 'font-medium text-acento underline underline-offset-2 hover:no-underline'
  return (
    <section
      aria-labelledby={`lo-que-falta-${planillaId}`}
      className="space-y-2 rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave/40 p-4"
      data-lo-que-falta={faltas.length}
    >
      <div className="space-y-1">
        <h3 id={`lo-que-falta-${planillaId}`} className="flex items-center gap-2 text-sm font-semibold text-texto">
          <AlertTriangle aria-hidden className="size-4 shrink-0 text-aviso" />
          Lo que falta para cerrar
        </h3>
        <p className="text-xs text-texto-suave">
          {conGente
            ? 'Se puede cerrar igual: lo que quede pendiente queda así en la planilla cerrada.'
            : 'Para cerrarla hace falta al menos una persona o un subcontrato.'}
        </p>
      </div>

      {sinVisto.length > 0 && (
        <Pliegue
          titulo={`${cuantos(sinVisto.length, 'reporte espera', 'reportes esperan')} ${daElVisto ? 'tu visto' : 'el visto de RR. HH.'}`}
          data-falta="REPORTE_SIN_VISTO"
        >
          <p className="pb-2 text-xs text-texto-suave">
            Sin el visto de RR. HH., sus horas no pasan a la planilla diaria.{' '}
            <Link href={`/reportes-diarios?mes=${mes}&estado=por-validar`} className={enlace}>
              {daElVisto ? 'Darles el visto' : 'Ver los reportes por validar'}
            </Link>
          </p>
          <FilasDeReportes filas={sinVisto} />
        </Pliegue>
      )}
      {observados.length > 0 && (
        <Pliegue titulo={`${cuantos(observados.length, 'reporte observado', 'reportes observados')} por corregir`} data-falta="REPORTE_OBSERVADO">
          <p className="pb-2 text-xs text-texto-suave">
            Los corrige el supervisor que los registró.{' '}
            <Link href={`/reportes-diarios?mes=${mes}&estado=observados`} className={enlace}>
              Ver los observados
            </Link>
          </p>
          <FilasDeReportes filas={observados} />
        </Pliegue>
      )}
      {sinCuenta.length > 0 && (
        <Pliegue titulo={`${cuantos(sinCuenta.length, 'persona', 'personas')} sin cuenta bancaria`} data-falta="SIN_CUENTA">
          <p className="pb-2 text-xs text-texto-suave">
            Su cuenta se pone en su ficha, en{' '}
            <Link href="/rrhh/personal?estado=todos" className={enlace}>
              Personal
            </Link>
            .
          </p>
          <FilasDePersonas filas={sinCuenta} />
        </Pliegue>
      )}
      {sinFicha.length > 0 && (
        <Pliegue titulo={`${cuantos(sinFicha.length, 'persona', 'personas')} sin ficha en Personal`} data-falta="SIN_FICHA">
          <p className="pb-2 text-xs text-texto-suave">
            No se encontró su ficha por su DNI ni por su nombre. Si es de la empresa, revisa que su nombre o su DNI sean los de su ficha en{' '}
            <Link href="/rrhh/personal?estado=todos" className={enlace}>
              Personal
            </Link>
            .
          </p>
          <FilasDePersonas filas={sinFicha} />
        </Pliegue>
      )}
    </section>
  )
}

function FilasDeReportes({ filas }: { filas: LoQueFalta[] }) {
  return (
    <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde bg-superficie">
      {filas.map((f) => (
        <li key={f.documento} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm" data-reporte-que-falta={f.documento}>
          <span className="min-w-0">
            <span className="tabular text-texto-suave">{fecha(f.fecha)}</span> · <span className="font-medium break-words text-texto">{f.nombre}</span>
            {f.detalle && <span className="block text-xs break-words text-texto-suave">{f.detalle}</span>}
          </span>
          <DiasEnEspera dias={f.dias} desde={f.desde} />
        </li>
      ))}
    </ul>
  )
}

function FilasDePersonas({ filas }: { filas: LoQueFalta[] }) {
  return (
    <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde bg-superficie">
      {filas.map((f) => (
        <li key={f.documento} className="px-3 py-2 text-sm font-medium break-words text-texto" data-persona-que-falta={f.documento}>
          {f.nombre}
        </li>
      ))}
    </ul>
  )
}
