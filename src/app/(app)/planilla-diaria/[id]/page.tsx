import { FileText } from 'lucide-react'
import { notFound } from 'next/navigation'
import { Fragment, type ReactNode } from 'react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { PagoEnEfectivo } from '@/components/finanzas/pago-en-efectivo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cajaDeLosPagos, cuentasParaPagar } from '@/lib/datos/caja'
import { planillaDiaria, type PagoPlanilla, type PersonaPlanilla } from '@/lib/datos/planilla-diaria'
import { SALVO_LO_ANOTADO } from '@/lib/dominio/caja'
import { ESTADO_PLANILLA, estadoDePlanilla, personasTexto, porElDescanso } from '@/lib/dominio/planilla-diaria'
import { TIPO_CUENTA, cobraEnEfectivo, horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, moneda, porcentajeCorto } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { AnularConMotivo, EntregarBoleta, RegistrarPago, SubirBoleta } from './acciones-planilla'

export const metadata = { title: 'Planilla diaria' }

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaginaPlanilla({ params }: PageProps<'/planilla-diaria/[id]'>) {
  const perfil = await exigirPermiso(['planilla_diaria.preparar', 'planilla_diaria.pagar', 'planilla_diaria.ver'])
  const arma = puede(perfil, 'planilla_diaria.preparar')
  // Anula y entrega boletas solo RR. HH.; el administrador la ve (migración 20261020167000).
  const edita = editaComoRrhh(perfil, 'planilla_diaria.preparar')
  const paga = puede(perfil, 'planilla_diaria.pagar')
  // Registra y anula pagos quien además lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const pagaDeLaCaja = paga && puede(perfil, 'tesoreria.caja')
  // La cuenta de cada persona la ve quien paga o arma la planilla, no el administrador
  // (migración 20261126620000): a él la base no se la da, y diría «sin cuenta».
  // Por eso `editaComoRrhh` también para `pagar`: no es «edita», es «el permiso
  // propio, sin el atajo del administrador», que es lo que mira la función.
  const veCuentas = editaComoRrhh(perfil, 'planilla_diaria.preparar') || editaComoRrhh(perfil, 'planilla_diaria.pagar')
  const { id } = await params
  if (!GUID.test(id)) notFound()
  const [p, cuentasCaja] = await Promise.all([
    planillaDiaria(id, veCuentas),
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20261019100000).
    pagaDeLaCaja ? cuentasParaPagar() : Promise.resolve([]),
  ])
  if (!p) notFound()
  // Para quien lleva la caja, de qué cuenta salió cada pago.
  const cajas = puede(perfil, 'tesoreria.caja') ? await cajaDeLosPagos('PAGO_PLANILLA_DIARIA', p.pagos.map((g) => g.id)) : undefined

  const anulada = p.anulado_en !== null
  const estado = estadoDePlanilla(p.anulado_en, p.gente)
  const pagosVigentes = p.pagos.filter((g) => !g.anulado_en)
  const porPagar = p.gente.filter((g) => !g.pago_id)
  const pagoDe = new Map(p.pagos.map((g) => [g.id, g]))
  const hoy = hoyLima()

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo={<span className={`font-mono ${anulada ? 'line-through' : ''}`}>{p.numero}</span>}
        descripcion={`Enviada por Recursos Humanos el ${fecha(p.fecha)} · ${personasTexto(p.personas)} · ${moneda(p.total)}`}
        migas={[{ titulo: 'Planilla diaria', ruta: '/planilla-diaria' }, { titulo: p.numero }]}
        acciones={
          <>
            <Insignia tono={ESTADO_PLANILLA[estado].tono}>{ESTADO_PLANILLA[estado].etiqueta}</Insignia>
            {pagaDeLaCaja && !anulada && porPagar.length > 0 && (
              <RegistrarPago
                // Con otra gente por pagar es otro formulario: vuelve a marcar a todos los que faltan.
                key={porPagar.map((g) => g.id).join()}
                planillaId={p.id}
                pagoId={crypto.randomUUID()}
                hoy={hoy}
                porPagar={porPagar.map((g) => ({ id: g.id, nombre: g.nombre, total: g.total, efectivo: cobraEnEfectivo(g.cuenta?.tipo_cuenta) }))}
                cuentas={cuentasCaja}
              />
            )}
            {edita && !anulada && pagosVigentes.length === 0 && (
              <AnularConMotivo
                tipo="planilla"
                id={p.id}
                planillaId={p.id}
                titulo={`Anular la planilla ${p.numero}`}
                deCual={`de la planilla ${p.numero}`}
                descripcion="No se borra: queda con su motivo, y sus horas vuelven a esperar la siguiente planilla. Tesorería recibe el aviso."
              />
            )}
          </>
        }
      />

      {anulada && (
        <p className="mb-4 rounded-lg border border-peligro bg-peligro-suave px-3 py-2 text-sm text-texto">
          Anulada el {fechaHora(p.anulado_en)}: {p.motivo_anulacion} Sus horas volvieron a esperar la siguiente planilla.
        </p>
      )}

      <div className="max-w-4xl space-y-5">
        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Lo que se le paga a cada persona"
            ayuda={
              paga && veCuentas
                ? 'Paga a la cuenta de cada persona y registra el pago con su comprobante; después adjunta su boleta de pago.'
                : arma
                  ? 'Cuando Tesorería adjunte la boleta de pago, entrégasela a la persona y márcala como entregada.'
                  : 'Las horas validadas de cada persona y sus domingos y feriados, con lo que se le paga.'
            }
          />
          <ul className="divide-y divide-borde">
            {p.gente.map((g) => (
              <Persona
                key={g.id}
                g={g}
                planillaId={p.id}
                pago={g.pago_id ? (pagoDe.get(g.pago_id) ?? null) : null}
                anulada={anulada}
                arma={edita}
                paga={paga}
                conCuenta={veCuentas && !anulada}
                cuentaSinLeer={p.cuentasSinLeer}
              />
            ))}
          </ul>
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Pagos" ayuda="Cada pago de Tesorería con su comprobante. Uno mal registrado se anula y su gente vuelve a quedar por pagar." />
          {p.pagos.length === 0 ? (
            <TarjetaCuerpo>
              <p className="text-sm text-texto-suave">{anulada ? 'Se anuló sin pagos.' : 'Tesorería todavía no registra pagos.'}</p>
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {p.pagos.map((g) => {
                const de = p.gente.filter((x) => x.pago_id === g.id)
                return (
                  <li key={g.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${g.anulado_en ? 'opacity-60' : ''}`}>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-texto">
                        Pagado el {fecha(g.fecha_pago)}
                        {g.operacion && <span className="tabular font-normal text-texto-suave"> · Op. {g.operacion}</span>}
                        <span className="font-normal text-texto-suave">
                          <CajaDeLaLinea cajas={cajas} id={g.id} tipo="pago" monedaDocumento="PEN" />
                        </span>
                      </p>
                      <p className="text-xs text-texto-suave">
                        {g.anulado_en
                          ? `Anulado el ${fechaHora(g.anulado_en)}: ${g.motivo_anulacion}`
                          : `${de.map((x) => x.nombre).join(', ')} · ${moneda(de.reduce((n, x) => n + x.total, 0))}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <EnlaceArchivo enlace={g.enlace} texto="Comprobante" de={`Pagado el ${fecha(g.fecha_pago)}`} />
                      {pagaDeLaCaja && !g.anulado_en && (
                        <AnularConMotivo
                          tipo="pago"
                          id={g.id}
                          planillaId={p.id}
                          titulo="Anular el pago"
                          deCual={`del pago del ${fecha(g.fecha_pago)} por ${moneda(de.reduce((n, x) => n + x.total, 0))}`}
                          descripcion={`No se borra: queda con su motivo y su comprobante, y esas personas vuelven a quedar por pagar. La caja diaria anula su egreso, ${SALVO_LO_ANOTADO}.`}
                        />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>
      </div>
    </AvisoDeLaCaja>
  )
}

function Persona({
  g,
  planillaId,
  pago,
  anulada,
  arma,
  paga,
  conCuenta,
  cuentaSinLeer,
}: {
  g: PersonaPlanilla
  planillaId: string
  pago: PagoPlanilla | null
  anulada: boolean
  arma: boolean
  paga: boolean
  conCuenta: boolean
  /** La base no dio las cuentas: se dice que no se pudo leer, no «sin cuenta». */
  cuentaSinLeer: boolean
}) {
  return (
    <li className="space-y-3 px-4 py-3" data-persona={g.nombre}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-texto">{g.nombre}</p>
          <p className="text-xs text-texto-suave">{g.cargo ?? 'Sin cargo'}</p>
          <p className="mt-1 text-xs text-texto">
            {loQueSePaga(g).map((parte, i) => (
              <Fragment key={i}>
                {i > 0 && ' · '}
                {parte}
              </Fragment>
            ))}
          </p>
          {g.descuentos.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs" data-descuentos>
              {g.descuentos.map((d) => (
                <li key={`${d.concepto}-${d.fecha}-${d.monto}`} className={d.monto > 0 ? 'text-peligro' : 'text-exito'}>
                  <span className="tabular">
                    {d.monto > 0 ? '− ' : '+ '}
                    {moneda(Math.abs(d.monto))}
                  </span>{' '}
                  · {d.detalle}
                </li>
              ))}
            </ul>
          )}
          {conCuenta && (
            <p className="mt-1 text-xs text-texto-suave" data-cuenta>
              {cuentaSinLeer ? (
                'No se pudo leer su cuenta: vuelve a cargar la pantalla'
              ) : cobraEnEfectivo(g.cuenta?.tipo_cuenta) ? (
                // El recordatorio, a quien paga y mientras falte pagarle; a los demás, solo cómo cobra.
                paga && !pago ? <PagoEnEfectivo /> : 'Cobra en efectivo'
              ) : g.cuenta?.numero_cuenta ? (
                <>
                  {g.cuenta.banco} · {TIPO_CUENTA[g.cuenta.tipo_cuenta ?? '']?.etiqueta ?? g.cuenta.tipo_cuenta} ·{' '}
                  <span className="tabular text-texto">{g.cuenta.numero_cuenta}</span>
                  {g.cuenta.cci && <span className="tabular"> · CCI {g.cuenta.cci}</span>}
                </>
              ) : (
                'Sin cuenta registrada: pídela a Recursos Humanos'
              )}
            </p>
          )}
        </div>
        <p className="tabular shrink-0 text-right text-base font-semibold text-texto">{moneda(g.total)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {pago && !pago.anulado_en ? (
          <Insignia tono="exito">Pagado el {fecha(pago.fecha_pago)}</Insignia>
        ) : (
          <Insignia tono={anulada ? 'neutro' : 'aviso'}>{anulada ? 'Sin pagar' : 'Por pagar'}</Insignia>
        )}
        {g.boleta_ruta ? (
          <>
            <EnlaceArchivo enlace={g.boleta_enlace} texto="Boleta" de={g.nombre} />
            {g.boleta_entregada_en ? (
              <Insignia tono="exito">Boleta entregada el {fecha(g.boleta_entregada_en)}</Insignia>
            ) : (
              <Insignia tono="info">Boleta por entregar</Insignia>
            )}
          </>
        ) : (
          !anulada && <span className="text-texto-suave">Sin boleta todavía</span>
        )}
        {paga && !anulada && !g.boleta_entregada_en && (
          <SubirBoleta planillaId={planillaId} personaId={g.id} nombre={g.nombre} cambiar={Boolean(g.boleta_ruta)} />
        )}
        {arma && !anulada && g.boleta_ruta && !g.boleta_entregada_en && <EntregarBoleta planillaId={planillaId} personaId={g.id} />}
      </div>

      <Pliegue titulo="Ver los días" className="text-xs">
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Día</TH>
              <TH>Horas</TH>
              <TH className="hidden text-right sm:table-cell">La hora</TH>
              <TH className="text-right">Monto</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {g.detalle.map((d) => (
              <TR key={`${d.fecha}-${d.concepto}-${d.horas}`}>
                <TD className="tabular">{fecha(d.fecha)}</TD>
                <TD>
                  {d.concepto === 'ORDINARIAS' ? (
                    <>
                      <span className="tabular">{horasCortas(d.horas)}</span> ordinarias
                      {(d.sin_taller || d.recargo_descanso > 0) && (
                        <>
                          , trabajadas en {d.sin_taller ?? 'descanso'}
                          <span className="text-texto-suave">
                            {' '}
                            ({d.recargo_descanso > 0 ? `${porcentajeCorto(d.recargo_descanso)} de recargo` : 'sin recargo'})
                          </span>
                        </>
                      )}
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
                    <>
                      <span className="tabular">{horasCortas(d.horas)}</span> extras
                      <span className="text-texto-suave">
                        {' '}
                        ({[
                          d.horas_tramo1 > 0 && `${horasCortas(d.horas_tramo1)} al ${d.recargo_tramo1} %`,
                          d.horas_tramo2 > 0 && `${horasCortas(d.horas_tramo2)} al ${d.recargo_tramo2} %`,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                        )
                      </span>
                    </>
                  )}
                </TD>
                <TD className="tabular hidden text-right sm:table-cell">{moneda(d.valor_hora)}</TD>
                <TD className="tabular text-right">{moneda(d.monto)}</TD>
              </TR>
            ))}
          </tbody>
        </Tabla>
      </Pliegue>
    </li>
  )
}

/** Los renglones de lo que cobra, con sus horas y su monto. Una planilla puede llevar solo su domingo. */
function loQueSePaga(g: PersonaPlanilla) {
  const partes: ReactNode[] = []
  if (g.horas_ordinarias > 0) {
    partes.push(
      <>
        <span className="tabular">{horasCortas(g.horas_ordinarias)}</span> ordinarias ·{' '}
        <span className="tabular whitespace-nowrap">{moneda(g.monto_ordinarias)}</span>
        {recargoDelDescanso(g) > 0 && (
          <span className="text-texto-suave">
            {' '}
            (incluye <span className="tabular whitespace-nowrap">{moneda(recargoDelDescanso(g))}</span> de recargo por domingo o feriado)
          </span>
        )}
      </>,
    )
  }
  if (g.horas_extras > 0) {
    partes.push(
      <>
        <span className="font-medium text-acento">
          <span className="tabular">{horasCortas(g.horas_extras)}</span> extras · <span className="tabular">{moneda(g.monto_extras)}</span>
        </span>
        {/* Cuánto de eso es recargo, con la tasa de la ley que lo produjo: el detalle de abajo lo trae día por día (DKS, 27/10/2026: porcentaje y costo). */}
        {recargoDe(g) > 0 && (
          <span className="text-texto-suave">
            {' '}
            (recargo del {tasasDe(g)}: <span className="tabular whitespace-nowrap">{moneda(recargoDe(g))}</span>)
          </span>
        )}
      </>,
    )
  }
  if (g.horas_permiso > 0) {
    partes.push(
      <>
        <span className="tabular">{horasCortas(g.horas_permiso)}</span> de permiso justificado ·{' '}
        <span className="tabular whitespace-nowrap">{moneda(g.monto_permiso)}</span>
      </>,
    )
  }
  if (g.horas_descanso > 0) {
    partes.push(
      <>
        <span className="tabular">{horasCortas(g.horas_descanso)}</span> de domingos y feriados ·{' '}
        <span className="tabular whitespace-nowrap">{moneda(g.monto_descanso)}</span>
      </>,
    )
  }
  return partes
}

function EnlaceArchivo({ enlace, texto, de }: { enlace: string | null; texto: string; /** De quién o de qué es, para leerlo arriba en el visor. */ de: string }) {
  if (!enlace) return <span className="text-xs text-texto-suave">{texto} (no se pudo abrir ahora)</span>
  return (
    <a
      href={enlace}
      target="_blank"
      rel="noreferrer"
      data-visor-detalle={de}
      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-borde px-2 text-xs font-medium text-acento hover:bg-superficie-2"
    >
      <FileText aria-hidden className="size-3.5" />
      {texto}
    </a>
  )
}

/** Lo que sus horas ordinarias de un domingo o feriado pagaron por encima de la hora normal. */
function recargoDelDescanso(g: PersonaPlanilla): number {
  return Math.round(g.detalle.reduce((n, d) => n + (d.recargo_descanso > 0 ? d.monto - Math.round(d.valor_hora * d.horas * 100) / 100 : 0), 0) * 100) / 100
}

/**
 * El recargo de las extras de una persona: lo que sus días de extras pagan por
 * encima de la hora normal (`valor_hora × horas × recargo`), sumado de su detalle.
 */
/** Las tasas de recargo que esa persona usó en el mes: «25 %», o «25 % y 35 %» si pasó al segundo tramo. */
function tasasDe(g: PersonaPlanilla): string {
  const tasas = new Set<number>()
  for (const d of g.detalle) {
    if (d.concepto !== 'EXTRAS') continue
    if (d.horas_tramo1 > 0) tasas.add(d.recargo_tramo1)
    if (d.horas_tramo2 > 0) tasas.add(d.recargo_tramo2)
  }
  return [...tasas].sort((a, b) => a - b).map((t) => porcentajeCorto(t)).join(' y ')
}

function recargoDe(g: PersonaPlanilla): number {
  return Math.round(
    g.detalle
      .filter((d) => d.concepto === 'EXTRAS')
      .reduce((n, d) => n + d.valor_hora * ((d.horas_tramo1 * d.recargo_tramo1 + d.horas_tramo2 * d.recargo_tramo2) / 100), 0) * 100,
  ) / 100
}
