import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  cobranConRecibo,
  descuentosPorAplicar,
  diasDeTallerDeLaOficina,
  inicioDelRegistroDePagos,
  listarTrabajadores,
  pagosOficinaDelMes,
  periodosAnteriores,
  sueldosQuePagaUnRecibo,
  type TramoDeTaller,
} from '@/lib/datos/rrhh'
import { cubreTodo, diasDe, diasEntre, diasSinPago, enTramos, finDeMes, loQueCruza, parteDelMes, tramosEnTexto, tramosSin } from '@/lib/dominio/pagos-oficina'
import { mesDeLima, mesValido, mesVecino } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, mesLargo, moneda, sumarDias } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'

import { AnularPago, RegistrarPago } from './formulario'

export const metadata = { title: 'Pagos de la oficina' }

/**
 * Lo que se le paga de verdad a la gente de la oficina (StudioGRCI eligió «Cada
 * pago» el 2026-10-20): cada pago con su semana, quincena, mes o los días que
 * sean. De aquí sale el sueldo de la oficina que se reparte por horas entre las
 * unidades (`sueldos_oficina_del_mes`). Solo RR. HH. (`rrhh.personal`), igual que
 * la política `ver_oficina_pagos`.
 */
export default async function PaginaPagosOficina({ searchParams }: PageProps<'/rrhh/pagos-oficina'>) {
  const perfil = await exigirPermiso('rrhh.personal')
  // Carga y anula solo RR. HH.; el administrador lo ve (migración 20261020167000).
  const edita = editaComoRrhh(perfil, 'rrhh.personal')
  const params = await searchParams
  const hoy = hoyLima()
  const mesActual = mesDeLima(hoy)
  const mes = mesValido(params.mes) ? params.mes : mesActual
  const inicio = `${mes}-01`
  const fin = finDeMes(mes)

  const [pagos, personal, registro, periodos, deTaller, conRecibo, deSusRecibos, descuentos] = await Promise.all([
    pagosOficinaDelMes(mes, fin),
    listarTrabajadores('todos'),
    inicioDelRegistroDePagos(),
    periodosAnteriores(),
    // A quien pasó del taller a la oficina, sus días de taller se los paga la planilla diaria (migración 20270107125000).
    diasDeTallerDeLaOficina(),
    // A quien cobra con recibo se le paga por su recibo: aquí se registra solo para el costeo, y nada se le resta (migración 20270107100000).
    cobranConRecibo(),
    sueldosQuePagaUnRecibo(),
    // Lo que el próximo pago de cada uno le va a restar o devolver (migración 20261026200000).
    edita ? descuentosPorAplicar() : Promise.resolve([]),
  ])
  const vigentes = pagos.filter((p) => !p.anulado_en)
  const totalDelMes = vigentes.reduce((n, p) => n + parteDelMes(p, mes), 0)
  // La gente de planilla administrativa que trabajó algún día de este mes, según su ingreso y su
  // baja, o en un periodo anterior si volvió a entrar.
  const enElMes = (desde: string | null, hasta: string | null) => (desde === null || desde <= fin) && (hasta === null || hasta >= inicio)
  const deOficina = personal.filter(
    (t) =>
      t.planilla === 'ADMINISTRATIVA' &&
      (t.activo || t.fecha_baja !== null) &&
      (enElMes(t.fecha_ingreso, t.fecha_baja) || (periodos.get(t.id) ?? []).some((q) => enElMes(q.ingreso, q.baja))),
  )
  const pagosDe = (id: string) => vigentes.filter((p) => p.trabajador_id === id)
  const faltan = deOficina.map((t) => ({ t, ...diasSinPago(t, pagosDe(t.id), mes, hoy, registro.get(t.id) ?? inicio, periodos.get(t.id), deTaller.get(t.id)) })).filter((f) => f.dias > 0)
  const nombre = (t: { nombres: string; apellidos: string }) => `${t.nombres} ${t.apellidos}`
  // Los días de este mes en que era del taller: se los paga la planilla diaria.
  const tallerDelMes = (id: string) => (deTaller.get(id) ?? []).filter((x) => x.desde <= fin && x.hasta >= inicio)
  const sinHoras = (id: string) => enTramos(tallerDelMes(id).flatMap((x) => x.sin_horas).filter((d) => d >= inicio && d <= fin))
  // Los que ya le pagó la oficina no se los paga la planilla diaria.
  const sinLoPagado = (id: string, tramos: TramoDeTaller[], ademas: (x: TramoDeTaller) => string[] = () => []) =>
    tramos.flatMap((x) =>
      tramosSin([x], [...diasDe(pagosDe(id)), ...ademas(x)].sort()).map((t) => ({ ...t, por_enviar: x.por_enviar, con_recibo: x.con_recibo })),
    )
  // Los días que trabajó en el taller, de cualquier mes: un tramo sin los de en medio que nadie le paga,
  // que sí se pueden pagar aquí si estuvo en la oficina.
  const enElTaller = (id: string) => sinLoPagado(id, deTaller.get(id) ?? [], (x) => x.sin_horas)
  // Al elegir a la persona, «Desde» se llena con su primer día sin pago, o con el día
  // siguiente a lo último que ya se le pagó del mes, o con el 1.
  const primerDiaLibre = (id: string) => {
    const hueco = faltan.find((f) => f.t.id === id)?.desde
    if (hueco) return hueco
    const ultimo = [...pagosDe(id), ...tallerDelMes(id)].map((x) => x.hasta).sort().at(-1)
    return ultimo ? sumarDias(ultimo, 1) : inicio
  }
  // Quien dejó de emitir, o a quien se le anuló el recibo, puede quedarse con un sueldo de otro mes sin quien lo
  // deposite: la pantalla abre en el mes de ahora, y sin decirlo nadie se entera.
  const nadieLoDeposita = (p: { trabajador_id: string; desde: string; hasta: string }) => !diasDe([p]).every((d) => conRecibo.cubre(p.trabajador_id, d))
  const deOtrosMeses = deSusRecibos.filter((p) => (p.hasta < inicio || p.desde > fin) && nadieLoDeposita(p))
  // Los vigentes primero; los anulados quedan al final, como evidencia.
  const ordenados = [...vigentes, ...pagos.filter((p) => p.anulado_en)]

  return (
    <>
      <EncabezadoPagina
        titulo="Pagos de la oficina"
        ayuda="Lo que se le paga a cada persona de planilla administrativa (la planilla se elige en su ficha de Personal, no depende del área), como se le paga: por semana, por quincena o por mes. Se escribe su sueldo de esos días, antes de descuentos, y el sistema le resta solo lo que tiene por tardanzas y por permisos descontados; queda lo que se le paga. Tesorería recibe el aviso, deposita y registra de qué cuenta salió; aquí ves si ya lo pagó. Si los días ya pasaron, el formulario pregunta si ese sueldo ya se depositó: el que ya se depositó no le llega. A quien cobra con recibo por honorarios se le paga por su recibo: aquí se registra igual, solo para el costeo, no se le resta nada y tampoco le llega a Tesorería; si unos días de antes de sus recibos ya se le depositaron como sueldo, dilo al registrarlos y ningún recibo los paga otra vez. A quien pasó del taller a la oficina, sus días de taller se los paga la planilla diaria. Cada pago entra al sueldo de la oficina de cada mes por los días que caen en él, con sus aportes, y ese sueldo se reparte por horas entre las unidades que trabajaron el mes. Lo que esa persona cargó en horas a cualquier código (una unidad, PLANTA u OFICINA) ya va en la mano de obra de ese código y se descuenta. Lo ven Recursos Humanos y Tesorería, que lo deposita; Administración y Gerencia ven el total que se reparte, ya sin esas horas."
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Pagos de la oficina' }]}
        acciones={
          edita && (
          // Una por mes: las personas que ofrece dependen de él, y con la
          // ventana abierta, Atrás a otro mes la dejaba con la elegida de
          // antes cambiada por la primera de la lista (cuadragésima quinta pasada).
          <RegistrarPago
            key={inicio}
            inicio={inicio}
            hoy={hoy}
            personal={deOficina
              .filter((t) => t.activo || (t.fecha_baja !== null && t.fecha_baja >= inicio))
              .map((t) => ({
                id: t.id,
                nombre: nombre(t),
                cargo: t.cargo,
                inicio: primerDiaLibre(t.id),
                deTaller: sinLoPagado(t.id, tallerDelMes(t.id)),
                sinHoras: sinHoras(t.id),
                enElTaller: enElTaller(t.id),
                pagados: pagosDe(t.id).map(({ desde, hasta }) => ({ desde, hasta })),
                conRecibo: conRecibo.personas.has(t.id),
                recibos: conRecibo.recibos(t.id),
                descuentos: descuentos
                  .filter((d) => d.trabajador_id === t.id)
                  .map((d) => ({ fecha: d.fecha, monto: d.monto, detalle: d.detalle })),
              }))}
          />
          )
        }
      />

      <IrALaTarjetaDelAviso siNoEsta="El sueldo del aviso no está en este mes. Búscalo con las flechas del mes." />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={`/rrhh/pagos-oficina?mes=${mesVecino(mes, -1)}`}
            aria-label="Mes anterior"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          <p className="px-1 text-sm font-medium text-texto first-letter:uppercase">{mesLargo(inicio)}</p>
          {/* Hasta el mes que viene: la base acepta pagos que empiezan hasta 31 días adelante. */}
          {mes <= mesActual && (
            <Link
              href={`/rrhh/pagos-oficina?mes=${mesVecino(mes, 1)}`}
              aria-label="Mes siguiente"
              className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
            >
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          )}
        </div>
        <p className="text-xs text-texto-suave" data-total-del-mes>
          <span className="tabular">{moneda(totalDelMes)}</span> de este mes en{' '}
          <span className="tabular">{vigentes.length}</span> {vigentes.length === 1 ? 'pago' : 'pagos'}
        </p>
      </div>

      <div className="space-y-5">
        {deOtrosMeses.length > 0 && (
          <Tarjeta className="border-aviso" data-sin-quien-lo-deposite>
            <TarjetaCabecera
              titulo="Sin quien lo deposite, en otros meses"
              descripcion="Se registraron solo para el costeo, porque cobraban con recibo por honorarios, y hoy ningún recibo paga todos esos días."
            />
            <TarjetaCuerpo>
              <ul className="space-y-2 text-sm">
                {deOtrosMeses.map((p) => (
                  <li key={p.id}>
                    <Link href={`/rrhh/pagos-oficina?mes=${p.hasta.slice(0, 7)}#${p.id}`} className="inline-flex min-h-11 items-center text-acento underline-offset-2 hover:underline sm:min-h-0">
                      {p.quien}, {tramosEnTexto([p])}
                    </Link>
                  </li>
                ))}
              </ul>
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {faltan.length > 0 && (
          <Tarjeta className="border-aviso" data-faltan-pagos>
            <TarjetaCabecera
              titulo="Les faltan días pagados"
              descripcion={`${faltan.length} ${faltan.length === 1 ? 'persona' : 'personas'} de planilla administrativa con días de este mes sin pago registrado.`}
              ayuda="Cuenta los días entre su ingreso y su baja, hasta hoy, que no cubre ningún pago ni la planilla diaria, si antes era del taller. Cuenta desde octubre de 2026, cuando RR. HH. empieza a registrar los pagos, o desde antes si hay pagos u horas de meses anteriores. Mientras falten, el sueldo de la oficina del mes sale incompleto en el costeo de cada unidad. Si alguien ya no trabaja, dalo de baja en Personal con su último día."
            />
            <TarjetaCuerpo>
              <ul className="max-w-2xl space-y-2 text-sm">
                {faltan.map((f) => (
                  <li key={f.t.id} className="flex flex-wrap justify-between gap-2">
                    <span className="text-texto">{nombre(f.t)}</span>
                    <span className="text-xs text-texto-suave">
                      <span className="tabular">{f.dias}</span> {f.dias === 1 ? 'día' : 'días'} sin pago, desde el {fecha(f.desde)}
                      {conRecibo.personas.has(f.t.id) && ' · cobra con recibo por honorarios'}
                      {f.t.fecha_ingreso === null && (
                        <>
                          {' · '}
                          <Link href="/rrhh/personal" className="text-acento underline-offset-2 hover:underline">
                            sin fecha de ingreso
                          </Link>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Pagos que tocan este mes"
            ayuda="Un pago que cruza de un mes a otro se parte por días: una semana del 28 al 3 deja 4 de 7 partes en un mes y 3 en el otro. Uno mal registrado se anula con su motivo: queda tachado y deja de sumar. El que Tesorería ya pagó se anula después de que ella anule su pago."
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH>Días que paga</TH>
                <TH className="text-right">Sueldo y aportes</TH>
                <TH className="text-right">En este mes</TH>
                <TH className="text-right">
                  <span className="sr-only">Acciones</span>
                </TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {pagos.length === 0 ? (
                <SinDatos titulo="Sin pagos este mes" descripcion="Registra el primero con «Registrar pago»." />
              ) : (
                ordenados.map((p) => {
                  const quien = p.trabajador ? nombre(p.trabajador) : 'Persona sin ficha'
                  const anulado = p.anulado_en !== null
                  const dias = diasEntre(p.desde, p.hasta)
                  const deSuRecibo = p.como_se_paga === 'RECIBO' ? loQueCruza(p.desde, p.hasta, conRecibo.recibos(p.trabajador_id)) : []
                  return (
                    <TR key={p.id} data-fila-de={p.id}>
                      <TD className="align-top">
                        <p className={`font-medium text-texto ${anulado ? 'line-through' : ''}`}>{quien}</p>
                        {p.nota && <p className="text-xs text-texto-suave">{p.nota}</p>}
                        {p.descuentos.length > 0 && (
                          <ul className={`mt-1 space-y-0.5 text-xs ${anulado ? 'line-through opacity-70' : ''}`} data-descuentos>
                            {p.descuentos.map((d, i) => (
                              <li key={i} className={d.monto > 0 ? 'text-peligro' : 'text-exito'}>
                                <span className="tabular">
                                  {d.monto > 0 ? '− ' : '+ '}
                                  {moneda(Math.abs(d.monto))}
                                </span>{' '}
                                · {d.detalle}
                              </li>
                            ))}
                          </ul>
                        )}
                        {p.deposito && (
                          <p className="mt-1" data-deposito={p.deposito.pagado_el ? 'pagado' : 'por-pagar'}>
                            {p.deposito.pagado_el ? (
                              <Insignia tono="exito">Pagado el {fecha(p.deposito.pagado_el)}</Insignia>
                            ) : (
                              <Insignia tono="neutro">Por pagar en Tesorería</Insignia>
                            )}
                            {p.deposito.monto !== null && p.deposito.monto < p.monto && (
                              <span className="text-xs text-texto-suave">
                                {' '}
                                se depositó <span className="tabular whitespace-nowrap">{moneda(p.deposito.monto)}</span>
                              </span>
                            )}
                          </p>
                        )}
                        {!anulado && p.monto > 0 && p.como_se_paga === 'YA_DEPOSITADO' && (
                          <p className="mt-1 text-xs text-texto-suave" data-deposito="ya-depositado">
                            Ya estaba depositado al registrarlo
                          </p>
                        )}
                        {!anulado && p.monto > 0 && p.como_se_paga === 'RECIBO' &&
                          (!nadieLoDeposita(p) ? (
                            <p className="mt-1 text-xs text-texto-suave" data-deposito="recibo">
                              Solo para el costeo: lo paga su recibo por honorarios
                              {!cubreTodo(p.desde, p.hasta, deSuRecibo) && `, que todavía no está cargado${deSuRecibo.length > 0 ? ' por todos esos días' : ''}`}
                            </p>
                          ) : (
                            // Se registró cuando emitía recibos y dejó de hacerlo: esos días no los paga nadie.
                            <p className="mt-1 max-w-md text-xs text-aviso" data-deposito="sin-quien-lo-pague">
                              Se registró solo para el costeo, porque cobraba con recibo por honorarios, y{' '}
                              {deSuRecibo.length > 0
                                ? `hoy su recibo paga solo ${tramosEnTexto(deSuRecibo)}. Si le tocan los demás días, anúlalo y regístralo por partes: los de su recibo, para el costeo, y los demás, que le llegan a Tesorería.`
                                : 'hoy ningún recibo paga esos días. Si le toca este sueldo, anúlalo y regístralo de nuevo: así le llega a Tesorería.'}
                            </p>
                          ))}
                        {anulado && (
                          <>
                            <Insignia tono="peligro" className="mt-1">
                              Anulado
                            </Insignia>
                            <p className="mt-1 text-xs text-texto-suave">
                              {p.anulador ? `Por ${nombre(p.anulador)} el ` : 'El '}
                              {fechaHora(p.anulado_en!)}: {p.motivo_anulacion}
                            </p>
                          </>
                        )}
                      </TD>
                      <TD className="align-top" data-rotulo="Días que paga">
                        <p className="tabular text-sm text-texto">
                          {fecha(p.desde)} al {fecha(p.hasta)}
                        </p>
                        <p className="tabular text-xs text-texto-suave">
                          {dias} {dias === 1 ? 'día' : 'días'}
                        </p>
                      </TD>
                      {/* Lo tachado va dentro: en la celda, en el teléfono, tachaba también su rótulo. */}
                      <TD data-rotulo="Sueldo y aportes" className="tabular align-top md:text-right md:whitespace-nowrap">
                        <div className={anulado ? 'line-through' : undefined}>
                          {moneda(p.monto + p.aportes)}
                          {p.aportes > 0 && <p className="text-xs text-texto-suave">con {moneda(p.aportes)} de aportes</p>}
                          {p.descuentos.length > 0 && (
                            <p className="text-xs text-texto-suave">
                              de {moneda(p.monto + p.descuentos.reduce((n, d) => n + d.monto, 0))} de sueldo
                            </p>
                          )}
                        </div>
                      </TD>
                      <TD data-rotulo="En este mes" className="tabular align-top font-semibold whitespace-nowrap md:text-right">
                        <span className={anulado ? 'line-through' : undefined}>{moneda(parteDelMes(p, mes))}</span>
                      </TD>
                      <TD className="align-top md:text-right">
                        {edita && !anulado && !p.deposito?.pagado_el && (
                          <AnularPago id={p.id} descripcion={`El pago de ${quien} del ${fecha(p.desde)} al ${fecha(p.hasta)}`} porPagar={p.deposito !== null} />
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
