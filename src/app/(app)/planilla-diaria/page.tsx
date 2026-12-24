import { ChevronRight, SlidersHorizontal } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  fueraDeLaPlanillaPorRecibo,
  horasExtrasPorDecidir,
  listarPlanillasDiarias,
  planillaPorEnviar,
  reglaHorasExtras,
  type DiaPorEnviar,
  type PersonaPorEnviar,
} from '@/lib/datos/planilla-diaria'
import { primerDiaConReglas, ultimoDiaPagado } from '@/lib/datos/reglas-planilla'
import { descuentosPorAplicar, type DescuentoPorAplicar } from '@/lib/datos/rrhh'
import {
  ESTADO_PLANILLA,
  aplicarDescuentos,
  avisoSinRegla,
  estadoDePlanilla,
  montoExtras,
  montoOrdinarias,
  personasTexto,
  porElDescanso,
  recargosDelDia,
  valorHora,
  type ReglaHorasExtras,
} from '@/lib/dominio/planilla-diaria'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, moneda, parteDe, porcentaje, porcentajeCorto } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { EnviarPlanilla } from './enviar'

export const metadata = { title: 'Planilla diaria' }

/**
 * Lo que se le pagaría a una persona con lo que está por enviar, igual que lo
 * calcula la base: sus horas, y lo que hay por restarle o devolverle.
 */
function estimado(p: PersonaPorEnviar, regla: ReglaHorasExtras, descuentos: DescuentoPorAplicar[]) {
  if (p.remuneracion === null) return null
  const hora = valorHora(p.remuneracion)
  const bruto = p.dias.reduce(
    (n, d) =>
      n +
      (d.concepto === 'EXTRAS'
        ? montoExtras(hora, d.tramo1, d.tramo2, recargosDelDia(regla, d.recargo))
        : montoOrdinarias(hora, d.horas, d.concepto === 'ORDINARIAS' ? d.recargo : 0)),
    0,
  )
  return { bruto, ...aplicarDescuentos(bruto, descuentos) }
}

/** Hasta cuántos renglones van a la vista: un mes entero por persona escondía a las demás. */
const DIAS_A_LA_VISTA = 8

/** «200 h ordinarias · 40 h de domingos y feriados · 3 h extras»: lo de una persona en una línea. */
function enResumen(dias: DiaPorEnviar[]): string {
  const horas = (concepto: DiaPorEnviar['concepto']) => dias.filter((d) => d.concepto === concepto).reduce((n, d) => n + d.horas, 0)
  return [
    [horas('ORDINARIAS'), 'ordinarias'],
    [horas('DESCANSO'), 'de domingos y feriados'],
    [horas('PERMISO'), 'de permiso justificado con extras'],
    [horas('EXTRAS'), 'extras'],
  ]
    .flatMap(([n, que]) => (n === 0 ? [] : [`${horasCortas(Number(n))} ${que}`]))
    .join(' · ')
}

function DiasPorEnviar({ dias, regla }: { dias: DiaPorEnviar[]; regla: ReglaHorasExtras | null }) {
  return dias.map((d) => (
    <li key={`${d.fecha}-${d.concepto}`}>
      <span className="tabular">{fecha(d.fecha)}</span> ·{' '}
      {d.concepto === 'ORDINARIAS' ? (
        <>
          <span className="tabular">{horasCortas(d.horas)}</span> ordinarias
          {d.sin_taller && `, trabajadas en ${d.sin_taller} (${d.recargo > 0 ? `${porcentajeCorto(d.recargo)} de recargo` : 'sin recargo'})`}
        </>
      ) : d.concepto === 'PERMISO' ? (
        <>
          <span className="tabular">{horasCortas(d.horas)}</span> de permiso justificado con extras
        </>
      ) : d.concepto === 'DESCANSO' ? (
        <>
          <span className="tabular">{horasCortas(d.horas)}</span> {porElDescanso(d.fecha, d.horas, d.sin_taller)}
        </>
      ) : (
        <span className="font-medium text-acento">
          <span className="tabular">{horasCortas(d.horas)}</span> extras
          {regla && ` (${tramos(d.tramo1, d.tramo2, recargosDelDia(regla, d.recargo))})`}
        </span>
      )}
    </li>
  ))
}

export default async function PaginaPlanillaDiaria() {
  const perfil = await exigirPermiso(['planilla_diaria.preparar', 'planilla_diaria.pagar', 'planilla_diaria.ver'])
  const arma = puede(perfil, 'planilla_diaria.preparar')
  // La manda solo RR. HH.; el administrador la ve (migración 20261020167000).
  const envia = editaComoRrhh(perfil, 'planilla_diaria.preparar')
  const paga = puede(perfil, 'planilla_diaria.pagar')
  // «Paga a cada una a su cuenta» solo a quien la ve: el administrador no (migración 20261126620000).
  const veCuentas = editaComoRrhh(perfil, 'planilla_diaria.pagar')

  const [planillas, porEnviar, extras, regla, descuentos, fueraPorRecibo, reglasDesde, ultimoPagado] = await Promise.all([
    listarPlanillasDiarias(),
    arma ? planillaPorEnviar() : Promise.resolve([]),
    arma ? horasExtrasPorDecidir() : Promise.resolve([]),
    arma ? reglaHorasExtras() : Promise.resolve(null),
    // Lo que la planilla le va a restar o devolver a cada persona (migración 20261026200000).
    arma ? descuentosPorAplicar() : Promise.resolve([]),
    arma ? fueraDeLaPlanillaPorRecibo() : Promise.resolve([]),
    // Desde cuándo rige lo que guardó RR. HH. sobre el domingo trabajado (migración 20270126100000).
    primerDiaConReglas(),
    arma ? ultimoDiaPagado() : Promise.resolve(null),
  ])
  // Las de quien cobra con recibo por honorarios no se pagan aquí: no se le piden decidir para la planilla.
  const porDecidir = extras.filter((e) => !e.cobra_con_recibo)
  const descuentosDe = (id: string) => descuentos.filter((d) => d.trabajador_id === id)
  const conRemuneracion = porEnviar.filter((p) => p.remuneracion !== null)
  const sinRemuneracion = porEnviar.filter((p) => p.remuneracion === null)
  const total = regla ? conRemuneracion.reduce((n, p) => n + (estimado(p, regla, descuentosDe(p.trabajador_id))?.neto ?? 0), 0) : 0
  // La gente de taller con algo por restar o devolver y sin horas por pagar: espera su próxima planilla.
  // Quien está de baja ya no tiene próxima planilla: lo dicen Tardanzas y Permisos.
  const enEspera = [
    ...new Map(
      descuentos
        .filter((d) => d.planilla === 'TALLER' && d.activo && !porEnviar.some((p) => p.trabajador_id === d.trabajador_id))
        .map((d) => [d.trabajador_id, d.nombre]),
    ).values(),
  ]
  // Quien trabajó un domingo o un feriado de antes de que rijan las reglas guardadas (o sin ninguna):
  // esas horas van sin recargo porque nadie lo puso, no porque la regla lo diga.
  const diasSinRegla = (p: PersonaPorEnviar) =>
    p.dias.filter((d) => d.sin_taller && d.concepto === 'ORDINARIAS' && (reglasDesde === null || d.fecha < reglasDesde)).map((d) => d.fecha)
  const sinRegla = porEnviar.filter((p) => diasSinRegla(p).length > 0)
  const porQueSinRecargo = (gente: PersonaPorEnviar[]) => {
    const dias = gente.flatMap(diasSinRegla)
    return dias.length > 0 ? avisoSinRegla({ dias, reglasDesde, ultimoPagado }) : null
  }
  const porPagar = planillas.filter((p) => ['POR_PAGAR', 'PAGO_PARCIAL'].includes(estadoDePlanilla(p.anulado_en, p.gente)))

  return (
    <>
      <EncabezadoPagina
        titulo="Planilla diaria"
        ayuda={
          envia
            ? 'Lo que se le paga a la gente por sus horas de los reportes diarios que validaron Gerencia y Recursos Humanos: hasta 8 horas por día son ordinarias; las extras, las que decidiste pagar. La armas y la mandas a Tesorería, que paga y adjunta comprobante y boleta; tú entregas las boletas.'
            : paga && veCuentas
              ? 'Las planillas que manda Recursos Humanos con las horas validadas de cada persona y sus domingos y feriados. Paga a cada una a su cuenta, adjunta el comprobante y su boleta de pago.'
              : 'Las planillas diarias que Recursos Humanos manda a Tesorería, con lo que se le paga a cada persona por sus horas validadas y por sus domingos y feriados.'
        }
        migas={[{ titulo: 'Planilla diaria' }]}
        acciones={
          <EnlaceBoton href="/rrhh/reglas-de-la-planilla" variante="contorno">
            <SlidersHorizontal aria-hidden className="size-4" />
            Reglas de la planilla
          </EnlaceBoton>
        }
      />

      <div className="space-y-5">
        {arma && (
          <Tarjeta className="overflow-hidden" data-por-enviar>
            <TarjetaCabecera
              titulo="Por enviar a Tesorería"
              descripcion={conRemuneracion.length > 0 ? `${personasTexto(conRemuneracion.length)} · ${moneda(total)}` : undefined}
              ayuda="Suma las horas de los reportes con los dos vistos buenos, los permisos justificados con horas reservadas y los domingos y feriados de 8 horas de quien fue algún día de la semana, enteros o según los días que fue: lo dicen las reglas de la planilla. Quien estuvo todo el mes cuenta 30 días: sin faltas cobra su remuneración entera, y una falta resta su día. Se restan solas las tardanzas y los permisos que decidiste descontar; lo que no alcanza queda para la siguiente planilla."
              acciones={
                envia &&
                conRemuneracion.length > 0 && (
                  <EnviarPlanilla
                    id={crypto.randomUUID()}
                    resumen={`${personasTexto(conRemuneracion.length)} por ${moneda(total)}`}
                    avisoSinRegla={porQueSinRecargo(conRemuneracion)}
                  />
                )
              }
            />
            {porDecidir.length > 0 && (
              <p className="border-b border-borde bg-aviso-suave px-4 py-2 text-sm text-texto">
                Hay {porDecidir.length} {porDecidir.length === 1 ? 'jornada' : 'jornadas'} con horas extras por decidir: entran a la planilla solo las que
                decidas pagar.{' '}
                {/* En su renglón en el teléfono: con 44 px para el dedo, metido en la frase la partía. */}
                <Link href="/rrhh/horas-extras" className="flex min-h-11 items-center font-medium text-acento underline sm:inline sm:min-h-0">
                  Decidirlas en Horas extras
                </Link>
              </p>
            )}
            {sinRemuneracion.length > 0 && (
              <p className="border-b border-borde bg-aviso-suave px-4 py-2 text-sm text-texto">
                Sin remuneración mensual no entran: {sinRemuneracion.map((p) => p.nombre).join(', ')}. Pónsela en{' '}
                <Link href="/rrhh/personal" className="font-medium text-acento underline">
                  Personal
                </Link>
                .
              </p>
            )}
            {sinRegla.length > 0 && (
              <p className="border-b border-borde bg-aviso-suave px-4 py-2 text-sm text-texto" data-trabajo-en-descanso>
                {sinRegla.length === 1 ? 'Trabajó un domingo o feriado: ' : 'Trabajaron un domingo o feriado: '}
                {sinRegla.map((p) => p.nombre).join(', ')}.{' '}
                {porQueSinRecargo(sinRegla)}{' '}
                <Link href="/rrhh/reglas-de-la-planilla" className="font-medium text-acento underline">
                  Reglas de la planilla
                </Link>
                .
              </p>
            )}
            {fueraPorRecibo.length > 0 && (
              <p className="border-b border-borde bg-superficie-2 px-4 py-2 text-sm text-texto-suave" data-fuera-por-recibo>
                {fueraPorRecibo.length === 1 ? 'Cobra con recibo por honorarios y no entra: ' : 'Cobran con recibo por honorarios y no entran: '}
                {fueraPorRecibo.map((p, i) => (
                  <Fragment key={p.trabajador_id}>
                    {i > 0 && ', '}
                    <Link href={`/rrhh/personal/${p.trabajador_id}#recibo-por-honorarios`} className="font-medium text-acento underline">
                      {p.nombre}
                    </Link>{' '}
                    (<span className="tabular">{horasCortas(p.horas)}</span>,{' '}
                    {p.desde === p.hasta ? `del ${fecha(p.desde)}` : `del ${fecha(p.desde)} al ${fecha(p.hasta)}`})
                  </Fragment>
                ))}
                . Esos días los paga su recibo. Si no van en ningún recibo, toca el nombre y marca «Ya no emite»: entran a la próxima planilla.
              </p>
            )}
            {enEspera.length > 0 && (
              <p className="border-b border-borde bg-superficie-2 px-4 py-2 text-sm text-texto-suave">
                Con descuentos que esperan su próxima planilla: {enEspera.join(', ')}. Se restan cuando tengan horas por pagar; los ves en{' '}
                <Link href="/rrhh/tardanzas" className="font-medium text-acento underline">
                  Tardanzas
                </Link>{' '}
                y{' '}
                <Link href="/rrhh/permisos" className="font-medium text-acento underline">
                  Permisos
                </Link>
                .
              </p>
            )}
            <Tabla>
              <TablaCabecera>
                <tr>
                  <TH>Persona</TH>
                  <TH>Días</TH>
                  <TH className="text-right">A pagar</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {porEnviar.length === 0 ? (
                  <SinDatos
                    titulo="Nada por enviar"
                    descripcion="Cuando Gerencia y Recursos Humanos validen un reporte diario, sus horas aparecen aquí."
                  />
                ) : (
                  porEnviar.map((p) => {
                    const suyos = descuentosDe(p.trabajador_id)
                    const monto = regla ? estimado(p, regla, suyos) : null
                    return (
                      <TR key={p.trabajador_id} className={p.remuneracion === null ? 'opacity-60' : undefined}>
                        <TD className="align-top">
                          <p className="font-medium text-texto">{p.nombre}</p>
                          <p className="text-xs text-texto-suave">{p.cargo ?? 'Sin cargo'}</p>
                        </TD>
                        <TD className="align-top">
                          {p.dias.length > DIAS_A_LA_VISTA ? (
                            <Pliegue titulo={<span className="text-xs font-normal text-texto">{enResumen(p.dias)}</span>} data-dias-de={p.nombre}>
                              <ul className="space-y-0.5 text-xs">
                                <DiasPorEnviar dias={p.dias} regla={regla} />
                              </ul>
                            </Pliegue>
                          ) : null}
                          <ul className="space-y-0.5 text-xs">
                            {p.dias.length <= DIAS_A_LA_VISTA && <DiasPorEnviar dias={p.dias} regla={regla} />}
                            {suyos.map((d, i) => {
                              // Lo que esta planilla resta o devuelve; lo que no alcanza espera a la siguiente.
                              const aplica = monto ? monto.aplicados[i] : d.monto
                              const queda = monto && d.monto > 0 ? d.monto - monto.aplicados[i] : 0
                              return (
                                <li
                                  key={`${d.concepto}-${d.fecha}`}
                                  className={aplica === 0 ? 'text-texto-suave' : d.monto > 0 ? 'text-peligro' : 'text-exito'}
                                  data-descuento={d.concepto}
                                >
                                  {aplica !== 0 && (
                                    <>
                                      <span className="tabular whitespace-nowrap">
                                        {d.monto > 0 ? '− ' : '+ '}
                                        {moneda(Math.abs(aplica))}
                                      </span>{' '}
                                      ·{' '}
                                    </>
                                  )}
                                  {d.detalle}
                                  {queda > 0 && (
                                    <span className="text-texto-suave">
                                      {' '}
                                      (<span className="tabular whitespace-nowrap">{moneda(queda)}</span> quedan para la siguiente)
                                    </span>
                                  )}
                                </li>
                              )
                            })}
                          </ul>
                        </TD>
                        <TD className="tabular text-right align-top whitespace-nowrap">
                          {monto === null ? (
                            'Sin remuneración'
                          ) : (
                            <>
                              {moneda(monto.neto)}
                              {monto.restado !== 0 && <p className="text-xs text-texto-suave">de {moneda(monto.bruto)}</p>}
                            </>
                          )}
                        </TD>
                      </TR>
                    )
                  })
                )}
              </tbody>
            </Tabla>
          </Tarjeta>
        )}

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Planillas enviadas"
            descripcion={porPagar.length > 0 ? `${porPagar.length} por pagar` : undefined}
            ayuda="Cada una sale con número y no se borra: se anula con su motivo."
          />
          {planillas.length === 0 ? (
            <TarjetaCuerpo>
              <p className="text-sm text-texto-suave">
                {envia ? 'Todavía no se mandó ninguna. Envía la primera con «Enviar a Tesorería».' : 'Todavía no llega ninguna de Recursos Humanos.'}
              </p>
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {planillas.map((p) => {
                const estado = estadoDePlanilla(p.anulado_en, p.gente)
                const pagadas = p.gente.filter((g) => g.pago_id).length
                // Lo pagado en plata, no solo en personas (DKS, 27/10/2026: porcentaje y costo).
                const pagadoPen = p.gente.filter((g) => g.pago_id).reduce((n, g) => n + g.total, 0)
                const boletas = p.gente.filter((g) => g.boleta_ruta).length
                const entregadas = p.gente.filter((g) => g.boleta_entregada_en).length
                return (
                  <li key={p.id}>
                    <Link
                      href={`/planilla-diaria/${p.id}`}
                      className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-superficie-2 ${p.anulado_en ? 'opacity-60' : ''}`}
                      data-planilla={p.numero}
                    >
                      <div className="min-w-0">
                        <p className={`font-mono text-sm font-semibold text-texto ${p.anulado_en ? 'line-through' : ''}`}>{p.numero}</p>
                        <p className="text-xs text-texto-suave">
                          {fecha(p.fecha)} · {personasTexto(p.personas)} · <span className="tabular">{moneda(p.total)}</span>
                        </p>
                        {!p.anulado_en && (
                          <p className="text-xs text-texto-suave">
                            Pagadas {pagadas} de {p.personas}
                            {pagadas > 0 && pagadas < p.personas && (
                              <>
                                {' '}
                                (<span className="tabular">{moneda(pagadoPen)}</span> · {porcentaje(parteDe(pagadoPen, p.total))})
                              </>
                            )}{' '}
                            · boletas {boletas} · entregadas {entregadas}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Insignia tono={ESTADO_PLANILLA[estado].tono}>{ESTADO_PLANILLA[estado].etiqueta}</Insignia>
                        <ChevronRight aria-hidden className="size-4 text-texto-suave" />
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

/** «2 al 25 %, 1 al 35 %». */
function tramos(t1: number, t2: number, regla: ReglaHorasExtras) {
  const partes = []
  if (t1 > 0) partes.push(`${horasCortas(t1)} al ${regla.recargo_tramo1} %`)
  if (t2 > 0) partes.push(`${horasCortas(t2)} al ${regla.recargo_tramo2} %`)
  return partes.join(', ')
}
