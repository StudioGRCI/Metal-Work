import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, MientrasHuboFilas } from '@/components/ui/lista-que-se-decide'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  decisionesHorasExtras,
  extrasYaDecididas,
  horasExtrasPorDecidir,
  reglaHorasExtras,
  saldoDeHoras,
  usosDelSaldo,
  type ExtrasPorDecidir,
} from '@/lib/datos/planilla-diaria'
import { cobranConRecibo } from '@/lib/datos/rrhh'
import {
  DECISION_EXTRAS,
  horasQueSeDeciden,
  JORNADA_HORAS,
  llaveDeLaJornada,
  montoExtras,
  pedidoDeExtras,
  recargosDelDia,
  valorHora,
  type ReglaHorasExtras,
} from '@/lib/dominio/planilla-diaria'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, moneda, porcentajeCorto } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'

import { AnularExtras, DecidirExtras, FormularioReglaExtras, LoQueValen, UsarSaldo } from './controles'

export const metadata = { title: 'Horas extras' }

type YaDecididas = Awaited<ReturnType<typeof extrasYaDecididas>>

/**
 * Las celdas de una jornada con horas extras por decidir: quién, cuántas, lo que valen y, con
 * `pedido` (cuál de los de esa jornada es), sus botones.
 */
function CeldasDeExtras({ e, regla: deSiempre, pedido }: { e: ExtrasPorDecidir; regla: ReglaHorasExtras; pedido?: string }) {
  const decide = pedido !== undefined
  // En domingo o feriado, el recargo de ese día si es mayor, como lo paga la planilla; el recibo no lo lleva.
  const regla = e.cobra_con_recibo ? deSiempre : recargosDelDia(deSiempre, e.recargo_del_dia)
  const pago = e.remuneracion === null ? null : montoExtras(valorHora(e.remuneracion), e.tramo1, e.tramo2, regla)
  // El recargo solo: lo que se paga de más que la hora normal.
  const recargo = e.remuneracion === null || pago === null ? null : Math.round((pago - valorHora(e.remuneracion) * (e.tramo1 + e.tramo2)) * 100) / 100
  return (
    <>
      <TD>
        <p className="font-medium break-words text-texto">{e.nombre}</p>
        <p className="text-xs text-texto-suave">
          <span className="tabular">{fecha(e.fecha)}</span> · trabajó <span className="tabular">{horasCortas(e.horas_del_dia)}</span>
          {e.cargo && ` · ${e.cargo}`}
        </p>
      </TD>
      <TD className="md:text-right" data-rotulo="Extras">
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
        <TD className="md:text-right">
          <DecidirExtras
            // Otro pedido, otros botones: con los de antes, la que volvía a esperar seguía
            // diciendo «ya quedó registrada», sin «Pagar» ni «Reservar».
            key={pedido}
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
  yaDecididas,
  vacia,
}: {
  extras: ExtrasPorDecidir[]
  regla: ReglaHorasExtras
  /** Solo para quien decide. */
  yaDecididas: YaDecididas | null
  vacia: React.ReactNode
}) {
  return (
    // Apilada: en columnas, el nombre quedaba en 112 px y tres renglones en el teléfono.
    <Tabla apilada className="md:table-fixed">
      <TablaCabecera>
        <tr>
          <TH>Persona y día</TH>
          <TH className="text-right md:w-72">Extras</TH>
          {yaDecididas && <TH className="text-right md:w-60">Acción</TH>}
        </tr>
      </TablaCabecera>
      <tbody>
        {yaDecididas ? (
          <ListaQueSeDecide
            enTabla
            filas={extras.map((e) => {
              const id = llaveDeLaJornada(e)
              const pedido = pedidoDeExtras(e.extras - e.por_decidir, yaDecididas.get(id)?.anuladas ?? 0)
              return {
                id,
                pedido,
                muestra: horasQueSeDeciden(e.por_decidir, e.tramo1, e.tramo2),
                datos: { 'data-extras': e.nombre },
                nodo: <CeldasDeExtras e={e} regla={regla} pedido={pedido} />,
              }
            })}
            comoQuedaron={Object.fromEntries([...yaDecididas].map(([id, { quedo }]) => [id, quedo]))}
            vacia={vacia}
          />
        ) : extras.length === 0 ? (
          vacia
        ) : (
          extras.map((e) => (
            <TR key={llaveDeLaJornada(e)} data-extras={e.nombre}>
              <CeldasDeExtras e={e} regla={regla} />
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

  const [extras, saldos, decisiones, usos, regla, conReciboDe, yaDecididas] = await Promise.all([
    horasExtrasPorDecidir(),
    saldoDeHoras(),
    decisionesHorasExtras(),
    usosDelSaldo(),
    reglaHorasExtras(),
    cobranConRecibo(),
    decide ? extrasYaDecididas() : null,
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
            ayuda={`Las ${horasCortas(regla.horas_tramo1)} primeras de cada día van con ${porcentajeCorto(regla.recargo_tramo1)} y las siguientes con ${porcentajeCorto(regla.recargo_tramo2)}. Las de un domingo o feriado, con el recargo de ese día si es mayor.`}
          />
          <TablaDeExtras
            extras={porDecidir}
            regla={regla}
            yaDecididas={yaDecididas}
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
                  : 'Nada por decidir. Las que se pagan van en su recibo, no en la planilla.'
              }
              ayuda="Al cargar su recibo por honorarios se marca que el monto ya las suma, y dejan de esperar aquí. Si ese recibo no las lleva, siguen esperando al siguiente. También se pueden reservar para un permiso o un descanso."
            />
            <TablaDeExtras
              extras={conRecibo}
              regla={regla}
              yaDecididas={yaDecididas}
              vacia={<SinDatos colSpan={columnas} titulo="Nadie más espera su recibo" />}
            />
          </Tarjeta>
        </MientrasHuboFilas>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Saldo de horas reservadas"
            ayuda="Las horas extras que se reservaron, menos las que la persona ya usó en un permiso o un descanso."
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden text-right md:table-cell">Reservadas</TH>
                <TH className="hidden text-right md:table-cell">Usadas</TH>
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
                    <TD className="tabular hidden text-right md:table-cell">{horasCortas(s.reservadas)}</TD>
                    <TD className="tabular hidden text-right md:table-cell">{horasCortas(s.usadas)}</TD>
                    <TD className="tabular font-semibold text-texto md:text-right" data-rotulo="Saldo">
                      {horasCortas(s.saldo)}
                      <span className="text-xs font-normal text-texto-suave md:hidden">
                        {' '}
                        · {horasCortas(s.reservadas)} reservadas, {horasCortas(s.usadas)} usadas
                      </span>
                    </TD>
                    {decide && (
                      <TD className="md:text-right">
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
                          cuales={`${d.nombre}, ${fecha(d.fecha)}: ${horasCortas(d.horas)} ${d.decision === 'PAGAR' ? 'para pagar' : 'reservadas'}`}
                          detalle="Vuelven a esperar tu decisión."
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
                    <AnularExtras tipo="uso" id={u.id} cuales={`${u.nombre}, ${fecha(u.fecha)}: ${horasCortas(u.horas)}`} detalle="Vuelven a su saldo." />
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
              <Pliegue titulo="Cambiar la regla">
                <FormularioReglaExtras horasTramo1={regla.horas_tramo1} recargoTramo1={regla.recargo_tramo1} recargoTramo2={regla.recargo_tramo2} />
              </Pliegue>
            </TarjetaCuerpo>
          )}
        </Tarjeta>
      </div>
    </>
  )
}
