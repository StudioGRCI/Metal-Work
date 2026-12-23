import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { AdjuntarContrato, ContratoVigente } from '@/components/estructura/contrato-adjunto'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { avanceDeSubcontratosManoObra, subcontratoDetalle, type ReciboHonorarios } from '@/lib/datos/subcontratos'
import {
  ACCION_COSTO,
  BUCKET_SUBCONTRATOS,
  ESTADO_COSTO,
  ESTADO_RECIBO,
  ESTADO_SUBCONTRATO,
  costoAAprobar,
  esperaDeGerencia,
  cuentasDeSubcontrato,
  estadoDeRecibo,
  estadoDeSubcontrato,
  llevaElTipoSubcontrato,
  nombreDeAreaSubcontrato,
  nombreDeTipoSubcontrato,
  permisoDelTipoSubcontrato,
  rutaDelSubcontratoParaQuien,
  rutaDelTipoSubcontrato,
  type TipoSubcontrato,
} from '@/lib/dominio/subcontratos'
import { fecha, fechaHora, hoyLima, moneda, parteDe, porcentaje, porcentajeCorto } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { adjuntarContratoSubcontrato } from '../acciones'
import { AvanceReportado } from '../avance-reportado'
import { EnlaceArchivo } from '../enlace-archivo'
import { AnularConMotivo, CambiarEstado, CorregirSubcontrato, SubirRecibo } from './controles'
import { DecidirCosto, ResponderAGerencia } from './costo'

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un subcontrato con sus recibos, sus pagos y su contrato. El de mano de obra
 * vive en `/rrhh/subcontratos/[id]` y el de los demás terceros en
 * `/subcontratos/[id]` (migración 20261201500000): quien llega por la ruta del
 * otro tipo va a la suya. Registra, corrige y sube recibos quien tiene el permiso
 * del TIPO de este subcontrato, el mismo que pide su función en la base.
 */
export async function DetalleDeSubcontrato({
  id,
  searchParams,
  tipoDeLaRuta,
}: {
  id: string
  searchParams: Promise<{ contrato?: string }>
  tipoDeLaRuta: TipoSubcontrato
}) {
  const perfil = await exigirPermiso(['subcontratos.gestionar', 'subcontratos.mano_obra', 'subcontratos.ver', 'subcontratos.pagar'])
  // Al registrar con contrato, si el subcontrato entró y el contrato no, llega aquí con ?contrato=pendiente.
  const contratoPendiente = (await searchParams).contrato === 'pendiente'
  if (!GUID.test(id)) notFound()
  const s = await subcontratoDetalle(id)
  if (!s) notFound()
  // Cada quien lo abre en su pantalla: RR. HH. el de mano de obra en la suya; los demás, en /subcontratos.
  const llevaManoObra = puede(perfil, 'subcontratos.mano_obra')
  const rutaActual = rutaDelTipoSubcontrato(tipoDeLaRuta)
  const rutaPropia = rutaDelSubcontratoParaQuien(s.tipo, llevaManoObra)
  if (rutaPropia !== rutaActual) redirect(`${rutaPropia}/${id}${contratoPendiente ? '?contrato=pendiente' : ''}`)
  const enRrhh = rutaActual === '/rrhh/subcontratos'
  const gestiona = puede(perfil, permisoDelTipoSubcontrato(s.tipo))
  // Contabilidad sube el recibo de mano de obra que RR. HH. no subió, y anula solo los suyos (migración 20261227700000).
  const cargaRecibo = gestiona || (s.tipo === 'MANO_OBRA' && puede(perfil, 'contabilidad.cargar_rxh'))
  const [codigos, avances] = await Promise.all([
    gestiona ? codigosParaElegir() : Promise.resolve(null),
    s.tipo === 'MANO_OBRA' && llevaManoObra && s.estado !== 'ANULADO' ? avanceDeSubcontratosManoObra() : Promise.resolve(null),
  ])

  const estado = estadoDeSubcontrato(s.estado)
  const vigente = estado === 'VIGENTE'
  const anulado = estado === 'ANULADO'
  const c = cuentasDeSubcontrato(s.monto, s.recibos)
  const sub = s.subcontratista
  const conRecibosVigentes = s.recibos.some((r) => !r.anulado_en)
  const area = nombreDeAreaSubcontrato(s.area_codigo)
  const aprueba = puede(perfil, 'subcontratos.aprobar_costo')
  const costo = !anulado && s.costo_estado ? s.costo_estado : null
  // Lo que Gerencia aprueba: lo pactado o, si los recibos lo pasan, lo que suman.
  const aAprobar = costoAAprobar(s.monto, c.recibido)
  // Mientras espera a Gerencia, lo que se debe no se dice «por pagar»: Tesorería no lo paga todavía.
  const espera = esperaDeGerencia(s)
  // Lo que la ventana del recibo dice de su pago, con lo que la base hace en cada caso (migración 20261214100000).
  const quienPaga =
    s.tipo !== 'MANO_OBRA'
      ? undefined
      : espera === 'OBSERVADO'
        ? 'Tesorería lo paga cuando respondas a Gerencia y apruebe el costo.'
        : espera
          ? 'Tesorería lo paga cuando Gerencia apruebe el costo del subcontrato.'
          : s.costo_estado === 'APROBADO' && s.costo_monto !== null
            ? `Tesorería recibe el aviso y lo paga. Si con él los recibos pasan los ${moneda(s.costo_monto, s.moneda)} que aprobó Gerencia, vuelve a su aprobación, y sus recibos sin pagar esperan hasta entonces.`
            : `Tesorería recibe el aviso y lo paga. Si con él los recibos pasan los ${moneda(s.monto, s.moneda)} pactados, Gerencia aprueba el costo, y sus recibos sin pagar esperan hasta entonces.`
  const rutaFicha = sub ? `${enRrhh ? '/rrhh/subcontratos' : '/subcontratos'}/contratistas/${sub.id}` : null

  return (
    <>
      <EncabezadoPagina
        titulo={<span className={`font-mono ${anulado ? 'line-through' : ''}`}>{s.numero}</span>}
        descripcion={
          <>
            {sub?.nombre ?? 'Subcontratista'} · <span className="tabular font-medium text-texto">{s.codigo_interno}</span> ·{' '}
            {area ?? 'sin área'} · {moneda(s.monto, s.moneda)} pactado
          </>
        }
        migas={[
          ...(enRrhh ? [{ titulo: 'Recursos Humanos' }] : []),
          {
            titulo: enRrhh ? 'Subcontratos de mano de obra' : 'Subcontratos',
            ruta: enRrhh ? '/rrhh/subcontratos' : s.tipo === 'MANO_OBRA' ? '/subcontratos?tipo=MANO_OBRA' : '/subcontratos',
          },
          { titulo: s.numero },
        ]}
        acciones={
          <>
            <Insignia tono={ESTADO_SUBCONTRATO[estado].tono}>{ESTADO_SUBCONTRATO[estado].etiqueta}</Insignia>
            {s.tipo === 'MANO_OBRA' && <Insignia tono="neutro">{nombreDeTipoSubcontrato(s.tipo)}</Insignia>}
            {costo && <Insignia tono={ESTADO_COSTO[costo].tono}>{ESTADO_COSTO[costo].etiqueta}</Insignia>}
            {cargaRecibo && vigente && <SubirRecibo subcontratoId={s.id} hoy={hoyLima()} moneda={s.moneda} quienPaga={quienPaga} />}
            {gestiona && vigente && (
              <CorregirSubcontrato
                subcontrato={s}
                codigos={codigos}
                avisoDelCosto={
                  s.tipo === 'MANO_OBRA'
                    ? 'Si cambias lo pactado, el costo vuelve a la aprobación de Gerencia y Tesorería no paga sus recibos hasta que lo apruebe.'
                    : undefined
                }
              />
            )}
            {gestiona && !anulado && <CambiarEstado id={s.id} terminar={vigente} />}
            {gestiona && !anulado && !conRecibosVigentes && (
              <AnularConMotivo
                tipo="subcontrato"
                id={s.id}
                subcontratoId={s.id}
                titulo={`Anular el subcontrato ${s.numero}`}
                descripcion="No se borra: queda con su motivo como evidencia y ya no recibe recibos."
              />
            )}
          </>
        }
      />

      {anulado && (
        <p className="mb-4 rounded-lg border border-peligro bg-peligro-suave px-3 py-2 text-sm text-texto">
          Anulado el {fechaHora(s.anulado_en)}: {s.motivo_anulacion}
        </p>
      )}
      {!anulado && !area && (
        <p className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sin-area>
          Este subcontrato es de antes de que se eligiera el área: ni Producción ni Acabados lo ven.
          {gestiona && (vigente ? ' Elige para cuál va con «Corregir».' : ' Reábrelo y elige el área con «Corregir».')}
        </p>
      )}
      {contratoPendiente && !anulado && s.contratos.length === 0 && (
        <p role="alert" className="mb-4 rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-contrato-pendiente>
          El subcontrato quedó registrado, pero el contrato no se subió.{' '}
          <a href="#contrato" className="font-medium text-acento underline">
            Adjúntalo aquí
          </a>
          .
        </p>
      )}
      {estado === 'TERMINADO' && (
        <p className="mb-4 rounded-lg border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto">
          Terminado el {fecha(s.terminado_en)}: ya no recibe recibos, y los que tiene se siguen pagando.
          {/* Vigente suma lo pactado; terminado, lo facturado (migración 20261210610000). */}
          {s.tipo === 'MANO_OBRA' && ` Al costo de ${s.codigo_interno} ya solo suma lo facturado: lo pactado sin recibo dejó de sumar.`}
          {gestiona && ' Si falta un recibo, reábrelo.'}
        </p>
      )}

      <div className="max-w-4xl space-y-5">
        {/* Sin estado de costo y con historial: pasó a Administración cerrado; su aprobación sigue a la vista. */}
        {(costo || s.costo_historial.length > 0) && (
          <Tarjeta id="costo" className="scroll-mt-20" data-costo={costo ?? 'HISTORIAL'}>
            <TarjetaCabecera
              titulo="Costo frente a Gerencia"
              descripcion={
                costo
                  ? ESTADO_COSTO[costo].explica
                  : anulado
                    ? 'Lo que se decidió sobre su costo antes de anularlo.'
                    : 'Gerencia lo aprobó cuando lo llevaba RR. HH. Pasó cerrado a Administración: aquí queda lo que se decidió.'
              }
              ayuda="RR. HH. registra el subcontrato y Gerencia aprueba su costo antes de que Tesorería pague los recibos. Si el monto pactado cambia, vuelve a esperar la aprobación."
              acciones={
                aprueba && costo === 'POR_APROBAR' ? (
                  <DecidirCosto
                    id={s.id}
                    numero={s.numero}
                    monto={aAprobar}
                    porRecibos={aAprobar > s.monto}
                    moneda={s.moneda}
                    contratista={sub?.nombre ?? 'Subcontratista'}
                  />
                ) : gestiona && costo === 'OBSERVADO' ? (
                  <ResponderAGerencia id={s.id} numero={s.numero} observacion={s.costo_motivo} />
                ) : null
              }
            />
            <TarjetaCuerpo className="space-y-3">
              {costo === 'OBSERVADO' && s.costo_motivo && (
                <p className="rounded-lg border border-peligro bg-peligro-suave px-3 py-2 text-sm text-texto" data-observacion>
                  Gerencia observó: {s.costo_motivo}
                </p>
              )}
              {costo === 'APROBADO' && s.costo_monto !== null && (
                <p className="text-sm text-texto">
                  Aprobado por <span className="tabular whitespace-nowrap font-medium">{moneda(s.costo_monto, s.moneda)}</span>
                  {s.costo_decidido_en && ` el ${fechaHora(s.costo_decidido_en)}`}
                  {s.costo_decidido_en && fechaHora(s.costo_decidido_en).endsWith('.') ? '' : '.'}
                </p>
              )}
              {costo === 'POR_APROBAR' && s.costo_pedido_en && (
                <p className="text-sm text-texto">
                  Espera desde el {fechaHora(s.costo_pedido_en)} por{' '}
                  <span className="tabular whitespace-nowrap font-medium">{moneda(aAprobar, s.moneda)}</span>
                  {aAprobar > s.monto ? ', lo que suman sus recibos (pasan lo pactado).' : '.'}
                </p>
              )}
              {s.costo_historial.length > 0 && (
                <ol className="space-y-2 border-t border-borde pt-3 text-sm" data-historial-costo>
                  {s.costo_historial.map((p) => (
                    <li key={p.id} className="flex flex-wrap gap-x-2">
                      <span className="tabular text-texto-suave">{fechaHora(p.en)}</span>
                      <span className="text-texto">
                        {p.quien ? `${p.quien}: ` : ''}
                        {ACCION_COSTO[p.accion]} · <span className="tabular whitespace-nowrap">{moneda(p.monto, p.moneda)}</span>
                      </span>
                      {p.motivo && <span className="basis-full text-texto-suave">{p.motivo}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera
            titulo="Cómo va"
            ayuda="Lo recibido es el bruto de los recibos vigentes; Tesorería paga el neto, después de la retención. Pagado en bruto suma el neto pagado y su retención, y el saldo del contrato es lo pactado menos eso."
          />
          <TarjetaCuerpo>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3" data-cuentas>
              {/* Cada monto con lo que es del pactado o del neto, en porcentaje (DKS, 27/10/2026: porcentaje y costo). */}
              <Cifra etiqueta="Pactado" valor={moneda(s.monto, s.moneda)} />
              <Cifra
                etiqueta={`Recibido (${c.recibos} ${c.recibos === 1 ? 'recibo' : 'recibos'})`}
                valor={moneda(c.recibido, s.moneda)}
                pie={parteDe(c.recibido, s.monto) === null ? undefined : `${porcentaje(parteDe(c.recibido, s.monto))} del pactado`}
              />
              <Cifra
                etiqueta={c.porRecibir < 0 ? 'Recibido de más' : 'Falta recibir'}
                valor={moneda(Math.abs(c.porRecibir), s.moneda)}
                pie={parteDe(Math.abs(c.porRecibir), s.monto) === null ? undefined : `${porcentaje(parteDe(Math.abs(c.porRecibir), s.monto))} del pactado`}
                tono={c.porRecibir < 0 ? 'text-peligro' : undefined}
              />
              {/* El porcentaje sale de los recibos: no todos llevan retención. */}
              <Cifra
                etiqueta="Retenido"
                valor={moneda(c.retenido, s.moneda)}
                pie={parteDe(c.retenido, c.recibido) === null ? 'Ningún recibo todavía' : `${porcentaje(parteDe(c.retenido, c.recibido))} de lo recibido`}
              />
              <Cifra
                etiqueta="Pagado por Tesorería"
                valor={moneda(c.pagado, s.moneda)}
                pie={parteDe(c.pagado, c.pagado + c.porPagar) === null ? undefined : `${porcentaje(parteDe(c.pagado, c.pagado + c.porPagar))} del neto`}
                tono={c.pagado > 0 ? 'text-exito' : undefined}
              />
              <Cifra
                etiqueta="Por pagar"
                valor={moneda(c.porPagar, s.moneda)}
                pie={
                  espera && c.porPagar > 0
                    ? 'Cuando Gerencia apruebe el costo'
                    : parteDe(c.porPagar, c.pagado + c.porPagar) === null
                      ? undefined
                      : `${porcentaje(parteDe(c.porPagar, c.pagado + c.porPagar))} del neto`
                }
                tono={c.porPagar > 0 && !espera ? 'text-aviso' : undefined}
              />
              {/* Lo mismo que la lista dice en «Pagado y saldo» (plan 8, entrega 8.2): el contrato se descuenta en bruto. */}
              <Cifra
                etiqueta="Pagado en bruto"
                valor={moneda(c.pagadoBruto, s.moneda)}
                pie={parteDe(c.pagadoBruto, s.monto) === null ? undefined : `${porcentaje(parteDe(c.pagadoBruto, s.monto))} del pactado, con la retención`}
              />
              {s.estado !== 'ANULADO' && (
                <Cifra
                  etiqueta={c.saldo < 0 ? 'Pagado de más' : 'Saldo del contrato'}
                  valor={moneda(Math.abs(c.saldo), s.moneda)}
                  pie={parteDe(Math.abs(c.saldo), s.monto) === null ? undefined : `${porcentaje(parteDe(Math.abs(c.saldo), s.monto))} del pactado`}
                  tono={c.saldo < 0 ? 'text-peligro' : undefined}
                />
              )}
            </dl>
            {avances && (
              <div className="mt-4 border-t border-borde pt-4">
                <p className="text-sm font-medium text-texto">Avance que reportó el área</p>
                <AvanceReportado numero={s.numero} estado={s.estado} areaCodigo={s.area_codigo} avance={avances.get(s.id) ?? null} />
              </div>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Recibos por honorarios"
            ayuda={
              gestiona
                ? 'Sube cada recibo cuando llegue. Tesorería lo paga a la cuenta del subcontratista y adjunta el voucher, que aparece aquí.'
                : cargaRecibo
                  ? 'Cada recibo con su archivo y, cuando Tesorería lo paga, su voucher. Si RR. HH. no subió alguno, súbelo tú: el mismo recibo no entra dos veces, y RR. HH. recibe el aviso. Anulas solo los que subiste tú.'
                  : 'Cada recibo con su archivo y, cuando Tesorería lo paga, su voucher.'
            }
          />
          {s.recibos.length === 0 ? (
            <TarjetaCuerpo>
              <p className="text-sm text-texto-suave">
                {cargaRecibo && vigente ? 'Todavía no hay recibos. Sube el primero con «Subir recibo por honorarios».' : 'No tiene recibos.'}
              </p>
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {s.recibos.map((r) => (
                <Recibo key={r.id} r={r} subcontratoId={s.id} anula={gestiona || (cargaRecibo && r.registrado_por === perfil.id)} espera={espera} />
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta id="contrato" className="scroll-mt-20">
          <TarjetaCabecera
            titulo="Contrato"
            ayuda="El contrato firmado con el subcontratista. Si llega otra versión (una adenda, el firmado que reemplaza al borrador), se adjunta encima y la anterior queda como evidencia. El supervisor del área no lo ve: lleva el monto."
            acciones={
              gestiona &&
              !anulado && (
                <AdjuntarContrato
                  bucket={BUCKET_SUBCONTRATOS}
                  carpeta={s.id}
                  numero={s.numero}
                  hay={s.contratos.length > 0}
                  adjuntar={adjuntarContratoSubcontrato.bind(null, s.id)}
                />
              )
            }
          />
          <TarjetaCuerpo>
            <ContratoVigente
              contratos={s.contratos}
              sinContrato={gestiona && !anulado ? 'Adjúntalo con «Adjuntar contrato» cuando lo tengas.' : `Lo adjunta ${llevaElTipoSubcontrato(s.tipo)}.`}
            />
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Datos del subcontrato" />
          <TarjetaCuerpo>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs text-texto-suave">Trabajo</dt>
                <dd className="whitespace-pre-line text-texto">{s.descripcion}</dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Código interno</dt>
                <dd className="tabular font-medium text-texto">{s.codigo_interno}</dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Para qué área va</dt>
                <dd className="text-texto" data-area>
                  {area ?? <span className="text-aviso">Sin área</span>}
                  {area && <span className="block text-xs text-texto-suave">Su supervisor lo ve, sin montos.</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Fechas del contrato</dt>
                <dd className="text-texto">
                  {s.fecha_inicio || s.fecha_fin ? `${fecha(s.fecha_inicio)} → ${fecha(s.fecha_fin)}` : 'Sin fechas'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Fechas reales (referenciales)</dt>
                <dd className="text-texto" data-fechas-reales>
                  {s.inicio_real ? (
                    <>
                      {`Empezó el ${fecha(s.inicio_real)}${s.fin_real ? ` · terminó el ${fecha(s.fin_real)}` : ' · todavía no termina'}`}
                      <span className="block text-xs text-texto-suave">
                        Las marcó {s.fechas_reales_por ?? 'el supervisor del área'}
                        {s.fechas_reales_en && ` el ${fecha(s.fechas_reales_en)}`}
                      </span>
                    </>
                  ) : (
                    <span className="text-texto-suave">El supervisor del área todavía no las marca.</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Subcontratista</dt>
                <dd className="text-texto">
                  {sub && rutaFicha ? (
                    <Link href={rutaFicha} className="font-medium text-acento underline-offset-2 hover:underline" data-ficha-contratista>
                      {sub.nombre}
                    </Link>
                  ) : (
                    '—'
                  )}
                  {sub && <span className="tabular block text-xs text-texto-suave">RUC {sub.ruc}{sub.telefono && ` · ${sub.telefono}`}</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Cuenta donde se le paga</dt>
                <dd className="text-texto" data-cuenta>
                  {sub?.numero_cuenta || sub?.cci ? (
                    <>
                      {sub.banco}
                      {sub.numero_cuenta && <span className="tabular block">{sub.numero_cuenta}</span>}
                      {sub.cci && <span className="tabular block text-xs text-texto-suave">CCI {sub.cci}</span>}
                    </>
                  ) : (
                    <span className="text-aviso">Sin cuenta: corrígelo en «Subcontratistas» para que Tesorería sepa dónde pagar.</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-texto-suave">Registrado</dt>
                <dd className="text-texto">{fechaHora(s.creado_en)}</dd>
              </div>
            </dl>
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}

function Cifra({ etiqueta, valor, pie, tono }: { etiqueta: string; valor: string; pie?: string; tono?: string }) {
  return (
    <div>
      <dt className="text-xs text-texto-suave">{etiqueta}</dt>
      <dd className={`tabular text-base font-semibold ${tono ?? 'text-texto'}`}>
        {valor}
        {pie && <span className="block text-xs font-normal text-texto-suave">{pie}</span>}
      </dd>
    </div>
  )
}

function Recibo({
  r,
  subcontratoId,
  anula,
  espera: esperaDelSubcontrato,
}: {
  r: ReciboHonorarios
  subcontratoId: string
  /** Quien lleva el subcontrato, o Contabilidad el recibo que subió ella. */
  anula: boolean
  espera: ReturnType<typeof esperaDeGerencia>
}) {
  const estado = estadoDeRecibo(r)
  const pago = r.pagos.find((p) => !p.anulado_en) ?? null
  const espera = estado === 'POR_PAGAR' ? esperaDelSubcontrato : null
  const anulados = r.pagos.filter((p) => p.anulado_en)
  return (
    <li className={`space-y-2 px-4 py-3 ${r.anulado_en ? 'opacity-60' : ''}`} data-recibo={r.numero}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-texto">
            <span className={`tabular ${r.anulado_en ? 'line-through' : ''}`}>{r.numero}</span>
            <span className="font-normal text-texto-suave"> · {fecha(r.fecha_emision)}</span>
            {r.subido_por_contabilidad && (
              <span className="text-sm font-normal text-texto-suave" data-subido-por-contabilidad>
                {' '}
                · lo cargó Contabilidad
              </span>
            )}
          </p>
          {r.concepto && <p className="text-xs text-texto-suave">{r.concepto}</p>}
          <p className="mt-1 text-xs text-texto">
            Bruto <span className="tabular">{moneda(r.monto_bruto, r.moneda)}</span>
            {r.retencion_porcentaje > 0 ? (
              <>
                {' '}
                · retención {porcentajeCorto(r.retencion_porcentaje)} <span className="tabular">{moneda(r.retencion_monto, r.moneda)}</span>
              </>
            ) : (
              ' · sin retención'
            )}
          </p>
        </div>
        <div className="text-right">
          <p className="tabular text-base font-semibold text-texto">{moneda(r.monto_neto, r.moneda)}</p>
          <p className="text-xs text-texto-suave">neto a pagar</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {espera ? (
          <Insignia tono={espera === 'OBSERVADO' ? 'peligro' : 'neutro'} data-espera-gerencia={espera}>
            {espera === 'OBSERVADO' ? 'Gerencia observó el costo' : 'Espera la aprobación de Gerencia'}
          </Insignia>
        ) : (
          <Insignia tono={ESTADO_RECIBO[estado].tono}>{pago ? `Pagado el ${fecha(pago.fecha_pago)}` : ESTADO_RECIBO[estado].etiqueta}</Insignia>
        )}
        <EnlaceArchivo enlace={r.enlace} texto="Recibo" de={`Recibo ${r.numero}`} />
        {pago && (
          <>
            <EnlaceArchivo enlace={pago.enlace} texto="Voucher" de={`Recibo ${r.numero}`} />
            {pago.operacion && <span className="tabular text-texto-suave">Op. {pago.operacion}</span>}
          </>
        )}
        {anula && !r.anulado_en && !pago && (
          <AnularConMotivo
            tipo="recibo"
            id={r.id}
            subcontratoId={subcontratoId}
            titulo={`Anular el recibo ${r.numero}`}
            descripcion="No se borra: queda con su motivo y su archivo, y Tesorería ya no lo ve por pagar. Si el recibo está bien pero mal copiado, anúlalo y súbelo de nuevo."
          />
        )}
      </div>
      {r.anulado_en && <p className="text-xs text-peligro">Anulado el {fechaHora(r.anulado_en)}: {r.motivo_anulacion}</p>}
      {anulados.map((p) => (
        <p key={p.id} className="text-xs text-texto-suave">
          Tesorería anuló un pago del {fecha(p.fecha_pago)} el {fechaHora(p.anulado_en)}: {p.motivo_anulacion}
        </p>
      ))}
    </li>
  )
}
