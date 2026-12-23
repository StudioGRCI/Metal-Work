import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, MientrasHuboFilas } from '@/components/ui/lista-que-se-decide'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  decisionesHorasExtras,
  horasExtrasPorDecidir,
  llaveDeLaJornada,
  reglaHorasExtras,
  saldoDeHoras,
  usosDelSaldo,
  vecesQueSeAnularonLasExtras,
  type DecisionExtras,
  type ExtrasPorDecidir,
} from '@/lib/datos/planilla-diaria'
import { cobranConRecibo } from '@/lib/datos/rrhh'
import { DECISION_EXTRAS, JORNADA_HORAS, montoExtras, valorHora, type ReglaHorasExtras } from '@/lib/dominio/planilla-diaria'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, moneda, porcentajeCorto } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'

import { AnularExtras, DecidirExtras, FormularioReglaExtras, LoQueValen, UsarSaldo } from './controles'

export const metadata = { title: 'Horas extras' }

/** Lo que se decide de una jornada, en un texto que se compara con lo que quedó decidido. */
const horasQueSeDeciden = (horas: number, tramo1: number, tramo2: number) => [horas, tramo1, tramo2].join('|')

/** Las celdas de una jornada con horas extras por decidir: quién, cuántas, lo que valen y sus botones. */
function CeldasDeExtras({ e, regla, decide }: { e: ExtrasPorDecidir; regla: ReglaHorasExtras; decide: boolean }) {
  const pago = e.remuneracion === null ? null : montoExtras(valorHora(e.remuneracion), e.tramo1, e.tramo2, regla)
  // El recargo solo: lo que se paga de más que la hora normal.
  const recargo = e.remuneracion === null || pago === null ? null : Math.round((pago - valorHora(e.remuneracion) * (e.tramo1 + e.tramo2)) * 100) / 100
  return (
    <>
      <TD>
        <p className="font-medium text-texto">{e.nombre}</p>
        <p className="text-xs text-texto-suave">
          <span className="tabular">{fecha(e.fecha)}</span> · trabajó <span className="tabular">{horasCortas(e.horas_del_dia)}</span>
          {e.cargo && ` · ${e.cargo}`}
        </p>
      </TD>
      <TD className="text-right">
        <p className="tabular font-semibold text-acento">{horasCortas(e.por_decidir)}</p>
        <p className="text-xs text-texto-suave">
          {[
            e.tramo1 > 0 && `${horasCortas(e.tramo1)} al ${porcentajeCorto(regla.recargo_tramo1)}`,
            e.tramo2 > 0 && `${horasCortas(e.tramo2)} al ${porcentajeCorto(regla.recargo_tramo2)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {decide && (
          <LoQueValen fila={llaveDeLaJornada(e)}>
            {pago === null
              ? 'Sin remuneración'
              : `${e.cobra_con_recibo ? 'Para sumar a su recibo' : 'Pagarlas'}: ${moneda(pago)}${recargo !== null && recargo > 0 ? ` (recargo ${moneda(recargo)})` : ''}`}
          </LoQueValen>
        )}
      </TD>
      {decide && (
        <TD className="text-right">
          <DecidirExtras
            fila={llaveDeLaJornada(e)}
            id={crypto.randomUUID()}
            trabajadorId={e.trabajador_id}
            fecha={e.fecha}
            conRecibo={e.cobra_con_recibo}
          />
        </TD>
      )}
    </>
  )
}

/**
 * Las jornadas por decidir. Para quien las decide, la decidida se queda en su sitio y dice
 * cómo quedó: al irse, la de otra persona subía con «Pagar» debajo del dedo y un segundo
 * toque decidía esas horas. Las columnas llevan ancho propio para que nada se corra.
 */
function TablaDeExtras({
  extras,
  regla,
  decide,
  decisiones,
  vecesAnuladas,
  vacia,
}: {
  extras: ExtrasPorDecidir[]
  regla: ReglaHorasExtras
  decide: boolean
  decisiones: DecisionExtras[]
  vecesAnuladas: Map<string, number>
  vacia: React.ReactNode
}) {
  const celdas = (e: ExtrasPorDecidir) => <CeldasDeExtras e={e} regla={regla} decide={decide} />
  // De la más vieja a la más nueva: la última que sigue en pie es la que vale.
  const vigentes = decisiones.filter((d) => !d.anulado_en).sort((a, b) => a.creado_en.localeCompare(b.creado_en))
  return (
    <Tabla className="table-fixed">
      <TablaCabecera>
        <tr>
          <TH>Persona y día</TH>
          <TH className={decide ? 'w-28 text-right sm:w-72' : 'w-40 text-right sm:w-72'}>Extras</TH>
          {decide && <TH className="w-32 text-right sm:w-60">Acción</TH>}
        </tr>
      </TablaCabecera>
      <tbody>
        {decide ? (
          <ListaQueSeDecide
            enTabla
            filas={extras.map((e) => ({
              id: llaveDeLaJornada(e),
              pedido: `${e.extras - e.por_decidir}:${vecesAnuladas.get(llaveDeLaJornada(e)) ?? 0}`,
              muestra: horasQueSeDeciden(e.por_decidir, e.tramo1, e.tramo2),
              datos: { 'data-extras': e.nombre },
              nodo: celdas(e),
            }))}
            comoQuedaron={Object.fromEntries(
              vigentes.map((d) => [llaveDeLaJornada(d), { estado: d.decision, muestra: horasQueSeDeciden(d.horas, d.horas_tramo1, d.horas_tramo2) }]),
            )}
            vacia={vacia}
          />
        ) : extras.length === 0 ? (
          vacia
        ) : (
          extras.map((e) => (
            <TR key={llaveDeLaJornada(e)} data-extras={e.nombre}>
              {celdas(e)}
            </TR>
          ))
        )}
      </tbody>
    </Tabla>
  )
}

export default async function PaginaHorasExtras() {
  const perfil = await exigirPermiso(['planilla_diaria.preparar', 'planilla_diaria.ver'])
  const decide = editaComoRrhh(perfil, 'planilla_diaria.preparar')
  const hoy = hoyLima()

  const [extras, saldos, decisiones, usos, regla, conReciboDe, vecesAnuladas] = await Promise.all([
    horasExtrasPorDecidir(),
    saldoDeHoras(),
    decisionesHorasExtras(),
    usosDelSaldo(),
    reglaHorasExtras(),
    cobranConRecibo(),
    vecesQueSeAnularonLasExtras(),
  ])
  const porDecidir = extras.filter((e) => !e.cobra_con_recibo)
  const conRecibo = extras.filter((e) => e.cobra_con_recibo)
  const horasPorDecidir = porDecidir.reduce((n, e) => n + e.por_decidir, 0)
  const conSaldo = saldos.filter((s) => s.saldo > 0)
  // Las de `TablaDeExtras`: persona y extras, y la acción solo para quien decide.
  const columnas = decide ? 3 : 2

  return (
    <>
      <EncabezadoPagina
        titulo="Horas extras"
        ayuda={`Lo que pasa de ${JORNADA_HORAS} horas en un día, sumando los reportes diarios que validaron Gerencia y Recursos Humanos. ${
          decide
            ? 'Decide si se pagan (entran a la próxima planilla diaria con su recargo) o se reservan para otra ocasión (pasan al saldo de la persona).'
            : 'Recursos Humanos decide si se pagan o se reservan para otra ocasión.'
        }`}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Horas extras' }]}
      />

      <div className="max-w-4xl space-y-5">
        <Tarjeta className="overflow-hidden" data-por-decidir>
          <TarjetaCabecera
            titulo="Por decidir"
            descripcion={
              porDecidir.length > 0
                ? `${horasCortas(horasPorDecidir)} en ${porDecidir.length} ${porDecidir.length === 1 ? 'jornada' : 'jornadas'}`
                : 'Nada por decidir.'
            }
            ayuda={`Las ${horasCortas(regla.horas_tramo1)} primeras de cada día van con ${porcentajeCorto(regla.recargo_tramo1)} y las siguientes con ${porcentajeCorto(regla.recargo_tramo2)}.`}
          />
          <TablaDeExtras
            extras={porDecidir}
            regla={regla}
            decide={decide}
            decisiones={decisiones}
            vecesAnuladas={vecesAnuladas}
            vacia={
              <SinDatos
                colSpan={columnas}
                titulo="Sin horas extras por decidir"
                descripcion={`Aparecen cuando alguien pasa de ${JORNADA_HORAS} horas en un día en reportes ya validados por las dos áreas.`}
              />
            }
          />
        </Tarjeta>

        <MientrasHuboFilas hay={conRecibo.length > 0}>
          <Tarjeta className="overflow-hidden" data-extras-con-recibo>
            <TarjetaCabecera
              titulo="De quien cobra con recibo por honorarios"
              descripcion={
                conRecibo.length > 0
                  ? `${horasCortas(conRecibo.reduce((n, e) => n + e.por_decidir, 0))} en ${conRecibo.length} ${conRecibo.length === 1 ? 'jornada' : 'jornadas'}. No van en la planilla: esperan al recibo que las sume.`
                  : 'Nada por decidir. Las suyas no van en la planilla: esperan al recibo que las sume.'
              }
              ayuda="Al cargar su recibo por honorarios se marca que el monto ya las suma, y dejan de esperar aquí. Si ese recibo no las lleva, siguen esperando al siguiente. También se pueden reservar para un permiso o un descanso."
            />
            <TablaDeExtras
              extras={conRecibo}
              regla={regla}
              decide={decide}
              decisiones={decisiones}
              vecesAnuladas={vecesAnuladas}
              vacia={<SinDatos colSpan={columnas} titulo="Nadie más espera su recibo" />}
            />
          </Tarjeta>
        </MientrasHuboFilas>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Saldo de horas reservadas"
            ayuda="Las horas extras que se reservaron, menos las que la persona ya usó en un permiso o un descanso."
          />
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden text-right sm:table-cell">Reservadas</TH>
                <TH className="hidden text-right sm:table-cell">Usadas</TH>
                <TH className="text-right">Saldo</TH>
                {decide && <TH className="text-right">Acción</TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {saldos.length === 0 ? (
                <SinDatos titulo="Nadie tiene horas reservadas" descripcion="Aparecen aquí cuando se reservan horas extras." />
              ) : (
                saldos.map((s) => (
                  <TR key={s.trabajador_id} data-saldo={s.nombre}>
                    <TD>
                      <p className="font-medium text-texto">{s.nombre}</p>
                      <p className="text-xs text-texto-suave">{s.cargo ?? 'Sin cargo'}</p>
                    </TD>
                    <TD className="tabular hidden text-right sm:table-cell">{horasCortas(s.reservadas)}</TD>
                    <TD className="tabular hidden text-right sm:table-cell">{horasCortas(s.usadas)}</TD>
                    <TD className="tabular text-right font-semibold text-texto">{horasCortas(s.saldo)}</TD>
                    {decide && (
                      <TD className="text-right">
                        {s.saldo > 0 && <UsarSaldo trabajadorId={s.trabajador_id} nombre={s.nombre} saldo={s.saldo} hoy={hoy} />}
                      </TD>
                    )}
                  </TR>
                ))
              )}
            </tbody>
          </Tabla>
          {conSaldo.length > 0 && (
            <p className="border-t border-borde px-4 py-2 text-xs text-texto-suave">
              {conSaldo.length} {conSaldo.length === 1 ? 'persona tiene' : 'personas tienen'} horas para usar.
            </p>
          )}
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Lo decidido" ayuda="Una decisión equivocada se anula y sus horas vuelven a esperar, mientras no estén en una planilla ni en un recibo por honorarios." />
          {decisiones.length === 0 ? (
            <TarjetaCuerpo>
              <SinDatos compacto titulo="Todavía no se decidió ninguna hora extra" />
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {decisiones.map((d) => {
                const def = DECISION_EXTRAS[d.decision]
                const enSuRecibo = d.recibo && !d.recibo.anulado ? d.recibo.numero : null
                return (
                  <li key={d.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${d.anulado_en ? 'opacity-60' : ''}`}>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-texto">
                        {d.nombre} · <span className="tabular">{fecha(d.fecha)}</span>
                      </p>
                      <p className="text-xs text-texto-suave">
                        <span className="tabular">{horasCortas(d.horas)}</span> · decidido el {fechaHora(d.creado_en)}
                        {d.anulado_en
                          ? ` · anulado: ${d.motivo_anulacion}`
                          : d.decision === 'PAGAR' &&
                            (d.planilla ? (
                              <>
                                {' · entró a '}
                                <Link href={`/planilla-diaria/${d.planilla.id}`} className="font-mono text-acento underline">
                                  {d.planilla.numero}
                                </Link>
                              </>
                            ) : enSuRecibo ? (
                              <>
                                {' · va en su recibo '}
                                <Link href={`/rrhh/personal/${d.trabajador_id}#recibo-por-honorarios`} className="font-mono text-acento underline">
                                  {enSuRecibo}
                                </Link>
                              </>
                            ) : conReciboDe.personas.has(d.trabajador_id) ? (
                              d.recibo ? (
                                ` · el recibo ${d.recibo.numero} se anuló: espera al que la sume`
                              ) : (
                                ' · cobra con recibo por honorarios: espera al que la sume'
                              )
                            ) : (
                              ' · espera la próxima planilla'
                            ))}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.anulado_en ? <Insignia tono="neutro">Anulada</Insignia> : <Insignia tono={def.tono}>{def.etiqueta}</Insignia>}
                      {decide && !d.anulado_en && !d.planilla && !enSuRecibo && (
                        <AnularExtras
                          tipo="decision"
                          id={d.id}
                          detalle={`${d.nombre}, ${fecha(d.fecha)}: ${horasCortas(d.horas)} ${d.decision === 'PAGAR' ? 'para pagar' : 'reservadas'}. Vuelven a esperar tu decisión.`}
                        />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>

        {usos.length > 0 && (
          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera titulo="Horas usadas del saldo" />
            <ul className="divide-y divide-borde">
              {usos.map((u) => (
                <li key={u.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${u.anulado_en ? 'opacity-60' : ''}`}>
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-texto">
                      {u.nombre} · <span className="tabular">{fecha(u.fecha)}</span> · <span className="tabular">{horasCortas(u.horas)}</span>
                    </p>
                    <p className="text-xs text-texto-suave">{u.anulado_en ? `Anulado: ${u.motivo_anulacion}` : u.motivo}</p>
                  </div>
                  {decide && !u.anulado_en && (
                    <AnularExtras tipo="uso" id={u.id} detalle={`${u.nombre}, ${fecha(u.fecha)}: ${horasCortas(u.horas)}. Vuelven a su saldo.`} />
                  )}
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera
            titulo="La regla de las horas extras"
            descripcion={`Hoy: las ${horasCortas(regla.horas_tramo1)} primeras de cada día con ${porcentajeCorto(regla.recargo_tramo1)} y las siguientes con ${porcentajeCorto(regla.recargo_tramo2)}`}
            ayuda="Sobre la hora de la persona (su remuneración mensual entre 240). Es lo mínimo de ley o más; cambiarla no toca lo ya enviado a Tesorería."
          />
          {decide && (
            <TarjetaCuerpo>
              <FormularioReglaExtras horasTramo1={regla.horas_tramo1} recargoTramo1={regla.recargo_tramo1} recargoTramo2={regla.recargo_tramo2} />
            </TarjetaCuerpo>
          )}
        </Tarjeta>
      </div>
    </>
  )
}
