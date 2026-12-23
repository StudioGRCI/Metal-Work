import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { listarSubcontratos, recibosDelContratista, subcontratistaPorId, type ReciboDelContratista } from '@/lib/datos/subcontratos'
import {
  ESTADO_COSTO,
  ESTADO_RECIBO,
  ESTADO_SUBCONTRATO,
  PERMISOS_DE_LA_LISTA,
  cuentasDeSubcontrato,
  esperaDeGerencia,
  estadoDeRecibo,
  estadoDeSubcontrato,
  nombreDeAreaSubcontrato,
  nombreDeTipoSubcontrato,
  permisoDelTipoSubcontrato,
  rutaDelSubcontratoParaQuien,
  tipoDeSubcontrato,
  type TipoSubcontrato,
} from '@/lib/dominio/subcontratos'
import { fecha, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { EnlaceArchivo } from '../enlace-archivo'
import { FormularioSubcontratista } from '../formularios'
import { CambiarFoto, FotoDelContratista } from './foto'

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * La ficha de un contratista del padrón (pedidos 10 a 12 de Administración):
 * su foto, sus datos y su cuenta, sus trabajos con lo pactado y lo pagado, y
 * sus recibos por honorarios con el recibo y el voucher. Se abre desde la lista
 * o desde el subcontrato. Lo que se ve lo decide la base: la política de
 * `subcontratistas` y la de `recibos_honorarios`. El de mano de obra lo lleva
 * RR. HH. en `/rrhh/subcontratos/contratistas/[id]`.
 */
export async function FichaDeContratista({ id, enRrhh }: { id: string; enRrhh: boolean }) {
  const perfil = await exigirPermiso(PERMISOS_DE_LA_LISTA)
  if (!GUID.test(id)) notFound()
  // Los trabajos y los recibos se piden junto con la ficha: la política decide igual qué ve cada uno.
  const [c, trabajos, recibos] = await Promise.all([subcontratistaPorId(id), listarSubcontratos(undefined, id), recibosDelContratista(id)])
  if (!c) notFound()
  const llevaManoObra = puede(perfil, 'subcontratos.mano_obra')
  // Cada quien lo abre en su pantalla, como el subcontrato.
  const propia = rutaDelSubcontratoParaQuien(c.tipo, llevaManoObra)
  if ((propia === '/rrhh/subcontratos') !== enRrhh) redirect(`${propia}/contratistas/${id}`)
  const gestiona = puede(perfil, permisoDelTipoSubcontrato(c.tipo))
  const sinAnular = recibos.filter((r) => !r.anulado_en)
  const porPagar = sinAnular.filter((r) => estadoDeRecibo(r) === 'POR_PAGAR')
  const enEspera = porPagar.filter((r) => esperaDeGerencia(r.subcontrato)).length

  const vigentes = trabajos.filter((s) => s.estado === 'VIGENTE').length
  const delTotal = trabajos.filter((s) => s.estado !== 'ANULADO')
  const suma = (m: 'PEN' | 'USD', f: (s: (typeof delTotal)[number]) => number) =>
    Math.round(delTotal.filter((s) => s.moneda === m).reduce((n, s) => n + f(s), 0) * 100) / 100
  const pactado = suma('PEN', (s) => s.monto)
  const pagado = suma('PEN', (s) => cuentasDeSubcontrato(s.monto, s.recibos).pagadoBruto)
  const enDolares = delTotal.some((s) => s.moneda === 'USD')
  const rutaLista = enRrhh ? '/rrhh/subcontratos' : c.tipo === 'MANO_OBRA' ? '/subcontratos?tipo=MANO_OBRA' : '/subcontratos'

  return (
    <>
      <EncabezadoPagina
        titulo={c.nombre}
        descripcion={
          <>
            <span className="tabular">RUC {c.ruc}</span>
            {c.telefono && <> · {c.telefono}</>} · {nombreDeTipoSubcontrato(c.tipo)}
          </>
        }
        migas={[
          ...(enRrhh ? [{ titulo: 'Recursos Humanos' }] : []),
          { titulo: enRrhh ? 'Subcontratos de mano de obra' : 'Subcontratos', ruta: rutaLista },
          {
            titulo: 'Subcontratistas',
            ruta: `${enRrhh ? '/rrhh/subcontratos' : '/subcontratos'}?vista=subcontratistas${!enRrhh && c.tipo === 'MANO_OBRA' ? '&tipo=MANO_OBRA' : ''}`,
          },
          { titulo: c.nombre },
        ]}
        acciones={
          <>
            {!c.activo && <Insignia tono="neutro">Dado de baja</Insignia>}
            {gestiona && <FormularioSubcontratista subcontratista={c} tipo={c.tipo} />}
          </>
        }
      />

      <div className="max-w-5xl space-y-5">
        <Tarjeta>
          <TarjetaCuerpo className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex flex-col items-start gap-2">
              <FotoDelContratista enlace={c.foto} nombre={c.nombre} />
              {gestiona && <CambiarFoto id={c.id} nombre={c.nombre} tiene={Boolean(c.foto_ruta)} />}
            </div>
            <dl className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4" data-cifras-contratista>
              <Cifra etiqueta="Trabajos" valor={String(trabajos.length)} pie={`${vigentes} ${vigentes === 1 ? 'vigente' : 'vigentes'}`} />
              <Cifra etiqueta="Pactado" valor={moneda(pactado)} pie={enDolares ? 'sin los de dólares' : 'sin los anulados'} />
              <Cifra etiqueta="Pagado en bruto" valor={moneda(pagado)} pie="con la retención" />
              <Cifra
                etiqueta="Recibos"
                valor={String(sinAnular.length)}
                pie={[
                  porPagar.length - enEspera > 0 || enEspera === 0 ? `${porPagar.length - enEspera} por pagar` : null,
                  enEspera > 0 ? `${enEspera} ${enEspera === 1 ? 'espera' : 'esperan'} a Gerencia` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
              <div className="col-span-2 sm:col-span-4">
                <dt className="text-xs text-texto-suave">Cuenta donde se le paga</dt>
                <dd className="text-sm text-texto" data-cuenta>
                  {c.numero_cuenta || c.cci ? (
                    <>
                      {c.banco}
                      {c.numero_cuenta && <span className="tabular"> · {c.numero_cuenta}</span>}
                      {c.cci && <span className="tabular text-texto-suave"> · CCI {c.cci}</span>}
                    </>
                  ) : (
                    <span className="text-aviso">Sin cuenta: Tesorería no sabrá dónde pagarle.</span>
                  )}
                </dd>
              </div>
            </dl>
          </TarjetaCuerpo>
          <div className="border-t border-borde px-4 py-3">
            {/* Cuántos trabajos tuvo, con todo lo que se subió (pedido 12). */}
            <ReportePorPeriodo
              ruta="/subcontratos/reporte"
              hoy={hoyLima()}
              que={`los trabajos de ${c.nombre}`}
              filtros={{ subcontratista: c.id, tipo: c.tipo }}
              detalle={`solo ${c.nombre}, sin los anulados`}
            />
          </div>
        </Tarjeta>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Sus trabajos" descripcion={`${trabajos.length} ${trabajos.length === 1 ? 'subcontrato' : 'subcontratos'}`} />
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Subcontrato</TH>
                <TH className="hidden text-right sm:table-cell">Pactado</TH>
                <TH className="hidden sm:table-cell">En qué va</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {trabajos.length === 0 ? (
                <SinDatos
                  titulo="Todavía no tiene trabajos"
                  descripcion={gestiona ? 'Regístrale uno con «Nuevo subcontrato» en la lista.' : 'Aparecen aquí cuando se le registre uno.'}
                />
              ) : (
                trabajos.map((s) => {
                  const e = ESTADO_SUBCONTRATO[estadoDeSubcontrato(s.estado)]
                  const costo = s.estado !== 'ANULADO' && s.costo_estado && s.costo_estado !== 'APROBADO' ? s.costo_estado : null
                  const estado = (
                    <div className="flex flex-wrap gap-1">
                      <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
                      {costo && <Insignia tono={ESTADO_COSTO[costo].tono}>{ESTADO_COSTO[costo].etiqueta}</Insignia>}
                    </div>
                  )
                  return (
                    <TR key={s.id} data-subcontrato={s.numero}>
                      <TD>
                        <Link
                          href={`${rutaDelSubcontratoParaQuien(tipoDeSubcontrato(s.tipo), llevaManoObra)}/${s.id}`}
                          className={`tabular font-semibold text-acento hover:underline ${s.estado === 'ANULADO' ? 'line-through' : ''}`}
                        >
                          {s.numero}
                        </Link>
                        <span className="tabular text-xs text-texto"> · {s.codigo_interno}</span>
                        <span className="text-xs text-texto-suave"> · {nombreDeAreaSubcontrato(s.area_codigo) ?? 'sin área'}</span>
                        <p className="mt-1 line-clamp-2 text-xs text-texto-suave">{s.descripcion}</p>
                        {(s.fecha_inicio || s.fecha_fin) && (
                          <p className="tabular text-xs text-texto-suave">
                            {fecha(s.fecha_inicio)} → {fecha(s.fecha_fin)}
                          </p>
                        )}
                        <div className="mt-2 space-y-1 sm:hidden">
                          <p className="tabular text-sm font-semibold text-texto">{moneda(s.monto, s.moneda)} pactado</p>
                          {estado}
                        </div>
                      </TD>
                      <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{moneda(s.monto, s.moneda)}</TD>
                      <TD className="hidden sm:table-cell">{estado}</TD>
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        <Tarjeta className="overflow-hidden" id="recibos">
          <TarjetaCabecera
            titulo="Recibos por honorarios"
            ayuda="Los recibos de todos sus subcontratos, con el archivo que se subió y, si Tesorería ya pagó, su voucher. Los anulados quedan como evidencia."
          />
          {recibos.length === 0 ? (
            <TarjetaCuerpo>
              <SinDatos compacto titulo="Todavía no tiene recibos" descripcion="Se suben desde cada subcontrato, con «Subir recibo por honorarios»." />
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {recibos.map((r) => (
                <Recibo key={r.id} r={r} tipo={c.tipo} llevaManoObra={llevaManoObra} />
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

function Cifra({ etiqueta, valor, pie }: { etiqueta: string; valor: string; pie?: string }) {
  return (
    <div>
      <dt className="text-xs text-texto-suave">{etiqueta}</dt>
      <dd className="tabular text-base font-semibold text-texto">
        {valor}
        {pie && <span className="block text-xs font-normal text-texto-suave">{pie}</span>}
      </dd>
    </div>
  )
}

function Recibo({ r, tipo, llevaManoObra }: { r: ReciboDelContratista; tipo: TipoSubcontrato; llevaManoObra: boolean }) {
  const estado = estadoDeRecibo(r)
  const pago = r.pagos.find((p) => !p.anulado_en) ?? null
  // Como en Tesorería: el de mano de obra no se paga hasta que Gerencia apruebe su costo.
  const espera = estado === 'POR_PAGAR' ? esperaDeGerencia(r.subcontrato) : null
  return (
    <li className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 ${r.anulado_en ? 'opacity-60' : ''}`} data-recibo={r.numero}>
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-texto">
          <span className={`tabular ${r.anulado_en ? 'line-through' : ''}`}>{r.numero}</span>
          <span className="font-normal text-texto-suave"> · {fecha(r.fecha_emision)}</span>
          {r.subcontrato && (
            <>
              <span className="font-normal text-texto-suave"> · </span>
              <Link
                href={`${rutaDelSubcontratoParaQuien(tipoDeSubcontrato(r.subcontrato.tipo ?? tipo), llevaManoObra)}/${r.subcontrato.id}`}
                className="tabular font-normal text-acento hover:underline"
              >
                {r.subcontrato.numero}
              </Link>
            </>
          )}
        </p>
        {r.concepto && <p className="text-xs text-texto-suave">{r.concepto}</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {espera ? (
            <Insignia tono={espera === 'OBSERVADO' ? 'peligro' : 'neutro'} data-espera-gerencia={espera}>
              {espera === 'OBSERVADO' ? 'Gerencia observó el costo' : 'Espera la aprobación de Gerencia'}
            </Insignia>
          ) : (
            <Insignia tono={ESTADO_RECIBO[estado].tono}>{pago ? `Pagado el ${fecha(pago.fecha_pago)}` : ESTADO_RECIBO[estado].etiqueta}</Insignia>
          )}
          <EnlaceArchivo enlace={r.enlace} texto="Recibo" de={`Recibo ${r.numero}`} />
          {pago && <EnlaceArchivo enlace={pago.enlace} texto="Voucher" de={`Recibo ${r.numero}`} />}
        </div>
        {r.anulado_en && <p className="text-xs text-peligro">Anulado: {r.motivo_anulacion}</p>}
      </div>
      <div className="text-right">
        <p className="tabular font-semibold text-texto">{moneda(r.monto_neto, r.moneda)}</p>
        <p className="tabular text-xs text-texto-suave">bruto {moneda(r.monto_bruto, r.moneda)}</p>
      </div>
    </li>
  )
}
