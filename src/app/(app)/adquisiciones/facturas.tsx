import Link from 'next/link'

import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { HistorialDeCorrecciones } from '@/components/correcciones/historial'
import { Vistas } from '@/components/estructura/vistas'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  comprasSinFactura,
  anticiposSinDescontar,
  facturasDeLogistica,
  tablaDeAdquisiciones,
  type CompraSinFactura,
  type FacturaDeLogistica,
  type FacturaEnTabla,
  type OcEnTabla,
} from '@/lib/datos/adquisiciones'
import { correccionesDe, type CorreccionVista } from '@/lib/datos/correcciones'
import { devolucionesSinNota, notasDeLasFacturas, type DevolucionSinNota, type NotaDeLaFactura } from '@/lib/datos/notas-credito'
import { esAnticipo, nombreDeOc, ocDelAnticipo } from '@/lib/dominio/adquisiciones'
import { ESTADO_COMPROBANTE, TIPO_COMPROBANTE, definir } from '@/lib/dominio/estados'
import { CONTROL_FACTURA_COMPRA, detalleDelControl, elControlAvisa, laQueDejaDeCompletar, loFacturadoPasaDeLoQueLlego } from '@/lib/dominio/finanzas'
import { fecha, hoyLima, moneda, parteDe, porcentaje } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'
import { cn } from '@/lib/utils'

import { AnularFactura, type LoTomado, type QuedaParcial } from './anular-factura'
import { CorregirFactura } from './corregir'
import { AvisosDelDetector, avisosDeFacturaRegistrada, InsigniaDelDetector } from './detector'
import { CompletarAdquisicion, FormularioAdquisicion } from './formulario'
import { AnularNotaCredito, RegistrarNotaCredito, type DevolucionParaLaNota } from './nota-credito'
import { ConAvisosDeLoAnotado, ConfirmarPagoDeBoleta } from './pago-de-boleta'

const codigo = (m: string | null) => (m === 'USD' ? 'USD' : 'PEN')

/** Las vistas de la pestaña Facturas. `por-pagar`, `no-calzan` y `sin-factura` son las de antes: sus enlaces siguen sirviendo. */
export const VISTAS_DE_FACTURAS = [
  { valor: 'facturas', titulo: 'Todas' },
  { valor: 'por-pagar', titulo: 'Por pagar' },
  { valor: 'no-calzan', titulo: 'No calzan' },
  // «Sin factura» es la OC que va con boleta (así se elige al emitirla); esta
  // vista es la de las que esperan la suya.
  { valor: 'sin-factura', titulo: 'Esperan su factura' },
  // La factura de una OC con boleta que se dio por pagada fuera: espera que Contabilidad diga si se pagó (20261022175000).
  { valor: 'por-confirmar', titulo: 'Pago por confirmar' },
] as const
type Vista = (typeof VISTAS_DE_FACTURAS)[number]['valor']
type Params = Record<string, string | string[] | undefined>

/** A qué documento puede ir quien mira: cada enlace solo sale si su pantalla lo deja entrar. */
type Acceso = {
  rq: boolean
  oc: boolean
  proveedor: boolean
  /** «pagar» salta a pagar; «ver», a mirar: Gerencia lee Cuentas por pagar pero no paga. */
  porPagar: 'pagar' | 'ver' | null
  codigo: boolean
}

const enlace = 'font-medium text-acento hover:underline'

/**
 * Las notas de crédito de cada factura y, para Contabilidad, lo devuelto que
 * espera la suya por factura (migración 20261022190000). `devolucionesDe` es
 * null para quien solo consulta: no registra notas.
 */
type NotasDeLaTabla = { notas: Map<string, NotaDeLaFactura[]>; devolucionesDe: Map<string, DevolucionParaLaNota[]> | null; hoy: string }

/** Cómo se lee una devolución en la lista de la nota: qué, cuánto, de qué OC y con qué guía. */
function textoDeLaDevolucion(d: DevolucionSinNota) {
  // La OC sin número ya trae su paréntesis («OC sin número (ref. del proveedor …)»): la guía va sin otro.
  return `${d.material}: ${Number(d.cantidad)} ${d.unidad ?? ''} de la ${d.compra}, devuelto el ${fecha(d.fecha)}${d.documento ? ` con ${d.documento}` : ''}`.replace(/\s+/g, ' ')
}

/**
 * La pestaña Facturas: de izquierda a derecha el RQ, la OC que lo compró, la
 * factura que cubre esa OC (número y fecha) y su pago con el voucher, cada uno
 * con su enlace para abrirlo. Una factura puede cubrir varias OC (migración
 * 20261015122000): sus celdas abarcan las filas de todas ellas. Las OC que
 * esperan su factura salen al final. Contabilidad registra las facturas aquí
 * mismo; Tesorería las paga en Cuentas por pagar; Logística consulta.
 */
export async function PestanaFacturas({ perfil, params }: { perfil: PerfilSesion; params: Params }) {
  const registra = puede(perfil, 'adquisiciones.registrar')
  const acceso: Acceso = {
    rq: puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.ver', 'compras.crear', 'almacen.recibir']),
    oc: puede(perfil, ['compras.ver', 'almacen.recibir']),
    proveedor: puede(perfil, 'proveedores.ver'),
    // Como las pantallas de Tesorería: pagar pide además la caja de la que sale.
    porPagar:
      puede(perfil, 'tesoreria.registrar_pagos') && puede(perfil, 'tesoreria.caja')
        ? 'pagar'
        : puede(perfil, 'tesoreria.ver_documentos')
          ? 'ver'
          : null,
    codigo: puede(perfil, 'codigos_internos.ver'),
  }
  const vista: Vista = VISTAS_DE_FACTURAS.find((v) => v.valor === params.vista)?.valor ?? 'facturas'

  const supabase = await createClient()
  const sinFactura = await comprasSinFactura()
  const [tabla, ordenes, deLogistica, anticipos] = await Promise.all([
    tablaDeAdquisiciones(sinFactura),
    registra
      ? supabase.from('ordenes_trabajo').select('id, numero').neq('estado', 'ANULADA').order('creado_en', { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    facturasDeLogistica(),
    // Lo que Tesorería pagó a cuenta y ninguna factura tomó: el formulario dice cuánto va a descontar (entrega 24B).
    registra ? anticiposSinDescontar() : Promise.resolve([]),
  ])
  if (ordenes.error) throw new Error(`No se pudieron leer las OT: ${ordenes.error.message}`)
  // Las facturas que Logística anexó y Contabilidad todavía no registra, por OC.
  const porRegistrar = deLogistica.filter((d) => !d.registrada)
  const porRegistrarDe = new Map<string, FacturaDeLogistica[]>()
  for (const d of porRegistrar) porRegistrarDe.set(d.orden_compra_id, [...(porRegistrarDe.get(d.orden_compra_id) ?? []), d])
  const [correcciones, notas, devoluciones] = await Promise.all([
    correccionesDe('FACTURA_COMPRA', tabla.facturas.map((f) => f.factura.id)),
    notasDeLasFacturas(tabla.facturas.map((f) => f.factura.id)),
    registra ? devolucionesSinNota() : Promise.resolve([]),
  ])
  // Lo devuelto sin reposición, en cada factura de su OC: la nota se registra contra una de ellas.
  const devolucionesDe = new Map<string, DevolucionParaLaNota[]>()
  for (const d of devoluciones) {
    for (const f of d.facturas) {
      devolucionesDe.set(f.id, [...(devolucionesDe.get(f.id) ?? []), { id: d.devolucion_id, texto: textoDeLaDevolucion(d), importe: Number(d.importe) }])
    }
  }
  const hoy = hoyLima()
  const nc: NotasDeLaTabla = { notas, devolucionesDe: registra ? devolucionesDe : null, hoy }
  const facturaDe = new Map(tabla.facturas.map(({ factura: f }) => [f.id, f]))
  // Lo que el detector leyó del papel frente a lo registrado y a sus OC (#98).
  const avisosDe = new Map(
    tabla.facturas.map(({ factura: f }) => [f.id, f.estado === 'REGISTRADA' ? avisosDeFacturaRegistrada(f, f.control) : []]),
  )

  // La que espera a Contabilidad pudo pagarse fuera: no es «por pagar» hasta que lo diga.
  const porPagar = tabla.facturas.filter((f) => f.factura.saldo !== null && f.factura.saldo > 0 && !f.factura.enEspera)
  const porConfirmar = tabla.facturas.filter((f) => f.factura.enEspera)
  const noCalzan = tabla.facturas.filter((f) => (f.factura.control && elControlAvisa(f.factura.control)) || (avisosDe.get(f.factura.id)?.length ?? 0) > 0)
  const cuenta: Record<Vista, number> = {
    facturas: tabla.facturas.length + tabla.sinFactura.length,
    'por-pagar': porPagar.length,
    'no-calzan': noCalzan.length,
    'sin-factura': tabla.sinFactura.length,
    'por-confirmar': porConfirmar.length,
  }
  const facturas =
    vista === 'por-pagar'
      ? porPagar
      : vista === 'no-calzan'
        ? noCalzan
        : vista === 'por-confirmar'
          ? porConfirmar
          : vista === 'sin-factura'
            ? []
            : tabla.facturas
  const esperan = vista === 'facturas' || vista === 'sin-factura' ? tabla.sinFactura : []

  return (
    <>
      <IrALaTarjetaDelAviso siNoEsta="Lo que anunciaba el aviso no está en lo que se ve aquí: ya se confirmó, se registró, está en otra vista o, si no llegó nada de la compra, ya no espera factura." />
      {registra && (
        <Tarjeta id="nuevo-comprobante" className="mb-5 scroll-mt-20">
          <TarjetaCabecera
            titulo="Nuevo comprobante"
            ayuda="Elige la factura anexada a la OC (por Logística o por el área que la emitió), que trae su número, su fecha y su OC; o marca las OC que cubre y adjunta el PDF."
          />
          <TarjetaCuerpo>
            <FormularioAdquisicion
              ordenes={ordenes.data ?? []}
              compras={sinFactura}
              documentos={porRegistrar}
              anticipos={anticipos}
              borradores={tabla.facturas.flatMap(({ factura: f }) =>
                f.estado === 'BORRADOR' && f.registrado_por === perfil.id ? [{ proveedor: f.proveedor, numero: f.numero_documento }] : [],
              )}
            />
          </TarjetaCuerpo>
        </Tarjeta>
      )}


      {/* Lo anotado de un pago por confirmar o de una nota de crédito: la fila se va de su lista y con ella el botón. */}
      <ConAvisosDeLoAnotado>
      {registra && devoluciones.length > 0 && (
        <EsperanNotaCredito devoluciones={devoluciones} facturaDe={facturaDe} hoy={hoy} devolucionesDe={devolucionesDe} />
      )}

      <Vistas
        etiqueta="Qué facturas ver"
        id="vistas-facturas"
        className="mb-3 scroll-mt-20"
        vistas={VISTAS_DE_FACTURAS.map((v) => ({
          clave: v.valor,
          titulo: v.titulo,
          // Con el ancla, en el teléfono la lista no vuelve arriba de «Nuevo comprobante» al cambiar de vista.
          href: `/adquisiciones?vista=${v.valor}#vistas-facturas`,
          activa: vista === v.valor,
          cuenta: cuenta[v.valor],
        }))}
      />

      {noCalzan.length > 0 && (vista === 'facturas' || vista === 'no-calzan') && (
        <p className="mb-3 text-sm text-aviso">
          {noCalzan.length === 1 ? 'Una factura no calza' : `${noCalzan.length} facturas no calzan`} con sus OC o con lo que dice el papel: revisa
          si falta una OC, si cubre otra cosa o si hay que corregirla. Es solo un aviso.
        </p>
      )}

      {/* Hasta 1279 px, una ficha por factura: la tabla de ocho columnas pide de 1 131 px para arriba —1 218 con un
          código interno de 19 letras— y se salía de su tarjeta (413 px a 1024). Por eso las ocho van desde 1700, con 176 px de holgura. */}
      <ComprasEnTelefono
        facturas={facturas}
        esperan={esperan}
        vacio={facturas.length === 0 && esperan.length === 0 ? vacio(vista) : null}
        acceso={acceso}
        yo={perfil.id}
        avisosDe={avisosDe}
        correcciones={correcciones}
        corrige={registra ? sinFactura : null}
        porRegistrarDe={porRegistrarDe}
        nc={nc}
      />

      <Tarjeta className="hidden overflow-hidden xl:block">
        <Tabla aria-label="Compras: RQ, OC, factura y pago">
          <TablaCabecera>
            <tr>
              <TH>RQ</TH>
              <TH>OC</TH>
              <TH>Factura</TH>
              <TH className="hidden min-[1700px]:table-cell">Fecha de factura</TH>
              <TH>Proveedor</TH>
              <TH className="hidden min-[1700px]:table-cell">Código interno</TH>
              <TH className="text-right">Total</TH>
              <TH>Pago</TH>
            </tr>
          </TablaCabecera>
          {facturas.length === 0 && esperan.length === 0 ? (
            <tbody>
              <SinDatos titulo={vacio(vista).titulo} descripcion={vacio(vista).descripcion} />
            </tbody>
          ) : (
            <>
              {facturas.length > 0 &&
                facturas.map(({ factura, ordenes }) => (
                    <GrupoFactura
                      key={factura.id}
                      factura={factura}
                      ordenes={ordenes}
                      acceso={acceso}
                      propia={factura.registrado_por === perfil.id}
                      avisos={avisosDe.get(factura.id) ?? []}
                      correcciones={correcciones.get(factura.id)}
                      corrige={registra ? sinFactura : null}
                      nc={nc}
                    />
                  ))}
              {esperan.length > 0 && (
                <tbody>
                  <tr className="border-b border-borde bg-superficie-2">
                    <th colSpan={8} scope="rowgroup" className="px-3 py-2 text-left text-xs font-semibold text-texto">
                      OC que esperan su factura <span className="tabular font-normal text-texto-suave">({esperan.length})</span>
                      <span className="block font-normal text-texto-suave">
                        Aprobadas, van con factura y ninguna factura registrada las completa. Una OC puede ir en varias facturas.
                      </span>
                    </th>
                  </tr>
                  {esperan.map(({ compra, orden }) => (
                    <TR key={orden.id} data-fila-de={orden.id}>
                      <CeldaRq orden={orden} acceso={acceso} />
                      <CeldaOc orden={orden} acceso={acceso} />
                      <TD className="align-top">
                        <EsperaDeLaCompra compra={compra} />
                        {compra.en_borrador && (
                          <Insignia tono="aviso" className="ml-1">
                            En un borrador
                          </Insignia>
                        )}
                        {compra.facturas.length > 0 && (
                          <p className="mt-1 text-xs text-texto-suave">
                            {compra.facturas.join(', ')}: {moneda(compra.facturado, codigo(compra.moneda))}
                            {compra.notas > 0 && ', ya descontada su nota de crédito'}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-texto-suave min-[1700px]:hidden" data-fecha-en-fila>
                          OC del <span className="tabular whitespace-nowrap">{fecha(compra.creado_en)}</span>
                        </p>
                        <AnexadasPorRegistrar facturas={porRegistrarDe.get(compra.orden_compra_id) ?? []} />
                      </TD>
                      <TD className="hidden align-top text-xs text-texto-suave min-[1700px]:table-cell">OC del {fecha(compra.creado_en)}</TD>
                      <CeldaProveedor proveedor={compra.proveedor} acceso={acceso} />
                      <CeldaCodigo orden={orden} acceso={acceso} />
                      <TD className="text-right align-top tabular whitespace-nowrap">
                        {compra.sin_precio ? <span className="text-aviso">Precio pendiente</span> : moneda(compra.total, codigo(compra.moneda))}
                        {!compra.sin_precio && compra.facturado > 0 && (
                          <p className="text-xs font-normal text-texto-suave">
                            {loFacturadoPasaDeLoQueLlego(compra)
                              ? 'Lo facturado pasa de lo que sí llegó'
                              : `Falta ${moneda(Math.max(compra.total - compra.facturado, 0), codigo(compra.moneda))}`}
                          </p>
                        )}
                      </TD>
                      <TD className="align-top text-xs text-texto-suave">{compra.condicion_pago === 'CREDITO' ? 'A crédito' : 'Al contado'}</TD>
                    </TR>
                  ))}
                </tbody>
              )}
            </>
          )}
        </Tabla>
      </Tarjeta>
      </ConAvisosDeLoAnotado>
    </>
  )
}

/**
 * Lo que Almacén devolvió al proveedor sin reposición y todavía no tiene su nota
 * de crédito (decisión de DKS del 22/10, migración 20261022190000). Es lo que
 * espera a Contabilidad: va arriba, y el aviso que le llega trae aquí. Cada
 * fila registra la nota contra una factura de su OC, con la devolución ya elegida.
 */
function EsperanNotaCredito({
  devoluciones,
  facturaDe,
  devolucionesDe,
  hoy,
}: {
  devoluciones: DevolucionSinNota[]
  facturaDe: Map<string, FacturaEnTabla>
  devolucionesDe: Map<string, DevolucionParaLaNota[]>
  hoy: string
}) {
  // Primero las que ya se pueden registrar: tienen la factura de su OC.
  const listas = devoluciones.filter((d) => d.facturas.length > 0)
  const sinFactura = devoluciones.filter((d) => d.facturas.length === 0)
  return (
    <Tarjeta id="notas-credito" className="mb-5 scroll-mt-20">
      <TarjetaCabecera
        titulo="Esperan nota de crédito"
        descripcion={devoluciones.length === 1 ? 'Una devolución al proveedor.' : `${devoluciones.length} devoluciones al proveedor.`}
        ayuda="Lo que Almacén devolvió al proveedor y no se repone. Cuando llegue la nota de crédito, regístrala contra la factura de esa OC: la factura baja sola y, si ya estaba pagada, lo que sobra queda a favor para Tesorería."
      />
      <TarjetaCuerpo>
        {listas.length === 0 && <p className="text-sm text-texto-suave">Ninguna tiene todavía su factura registrada: van abajo.</p>}
        <ul className="divide-y divide-borde" aria-label="Devoluciones que esperan nota de crédito">
          {listas.map((d) => {
            const m = codigo(d.moneda)
            return (
              <li key={d.devolucion_id} data-espera-nota={d.compra} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-texto">
                    {d.material}: <span className="tabular">{Number(d.cantidad)}</span> {d.unidad}
                  </p>
                  <p className="text-xs text-texto-suave">
                    {d.proveedor} · {d.compra} · devuelto el <span className="tabular">{fecha(d.fecha)}</span>
                    {d.documento ? ` con ${d.documento}` : ''} · <span className="tabular">{moneda(Number(d.importe), m)}</span> al precio de la OC
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {d.facturas.map((ref) => {
                      const f = facturaDe.get(ref.id)
                      return f ? (
                        <RegistrarNotaCredito
                          key={ref.id}
                          factura={{ id: f.id, numero: f.numero_documento, proveedor: f.proveedor, moneda: f.moneda, fecha: f.fecha_emision }}
                          devoluciones={devolucionesDe.get(f.id) ?? []}
                          devolucionInicial={d.devolucion_id}
                          hoy={hoy}
                          principal
                        />
                      ) : (
                        <p key={ref.id} className="text-xs text-texto-suave">
                          Factura {ref.numero}: búscala en «Todas».
                        </p>
                      )
                    })}
                </div>
              </li>
            )
          })}
        </ul>
        {sinFactura.length > 0 && (
          // Las que todavía no tienen factura no se pueden atender aquí: plegadas, para que no empujen la lista de facturas.
          <Pliegue className="mt-3 border-t border-borde pt-1" titulo={`${sinFactura.length === 1 ? 'Una espera' : `${sinFactura.length} esperan`} que se registre la factura de su OC`}>
            <ul className="space-y-1.5 text-xs text-texto-suave" aria-label="Devoluciones cuya OC no tiene factura registrada">
              {sinFactura.map((d) => (
                <li key={d.devolucion_id} data-espera-nota={d.compra}>
                  {d.compra} · {d.proveedor} · {d.material}: <span className="tabular">{Number(d.cantidad)}</span> {d.unidad} ·{' '}
                  <span className="tabular">{moneda(Number(d.importe), codigo(d.moneda))}</span>
                </li>
              ))}
            </ul>
          </Pliegue>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * Lo mismo que la tabla, para el teléfono: cada factura con su proveedor, su
 * total, sus OC y su pago; al final, las OC que esperan su factura.
 */
function ComprasEnTelefono({
  facturas,
  esperan,
  vacio,
  acceso,
  yo,
  avisosDe,
  correcciones,
  corrige,
  porRegistrarDe,
  nc,
}: {
  facturas: { factura: FacturaEnTabla; ordenes: OcEnTabla[] }[]
  esperan: { compra: CompraSinFactura; orden: OcEnTabla }[]
  vacio: { titulo: string; descripcion: string } | null
  acceso: Acceso
  yo: string
  avisosDe: Map<string, string[]>
  correcciones: Map<string, CorreccionVista[]>
  corrige: CompraSinFactura[] | null
  porRegistrarDe: Map<string, FacturaDeLogistica[]>
  nc: NotasDeLaTabla
}) {
  if (vacio) {
    return (
      <Tarjeta className="xl:hidden">
        <SinDatos enTabla={false} titulo={vacio.titulo} descripcion={vacio.descripcion} />
      </Tarjeta>
    )
  }
  return (
    <div className="space-y-4 xl:hidden">
      {facturas.length > 0 && (
        <Tarjeta className="overflow-hidden">
          <ul className="divide-y divide-borde" aria-label="Facturas de compra">
            {facturas.map(({ factura: f, ordenes }) => {
              const m = codigo(f.moneda)
              return (
                <li key={f.id} className="space-y-1.5 px-4 py-3" data-factura-telefono={f.numero_documento} data-fila-de={[f.id, ...ordenes.map((o) => o.id)].join(' ')}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <NumeroDeFactura factura={f} />
                      {/* Sin enlace: pegado al número, que abre el PDF, el dedo tocaba uno por el otro. */}
                      <p className="text-sm text-texto">{f.proveedor || '—'}</p>
                    </div>
                    <p className={cn('tabular shrink-0 font-semibold', f.anulada ? 'text-texto-suave line-through' : 'text-texto')}>{moneda(f.total, m)}</p>
                  </div>
                  <p className="text-xs text-texto-suave">
                    {definir(TIPO_COMPROBANTE, f.tipo).etiqueta} del <span className="tabular">{fecha(f.fecha_emision)}</span> ·{' '}
                    {f.condicion_pago === 'CREDITO' ? `crédito, vence ${fecha(f.fecha_vencimiento)}` : 'contado'}
                  </p>
                  <DatosDeFactura
                    factura={f}
                    conNumero={false}
                    propia={f.registrado_por === yo}
                    avisos={avisosDe.get(f.id) ?? []}
                    correcciones={correcciones.get(f.id)}
                    corrige={corrige}
                    nc={nc}
                    verOc={acceso.oc}
                  />
                  {/* Cada parte con su nombre, como la ficha de las OC; de 640 px en adelante, lado a lado. */}
                  <dl className="grid gap-x-4 gap-y-3 pt-1 sm:grid-cols-2">
                    {ordenes.length > 0 && (
                      <ConRotulo rotulo="OC, RQ y código">
                        <ul className="space-y-0.5 text-xs text-texto-suave">
                          {ordenes.map((o) => (
                            <OcEnUnaLinea key={o.id} orden={o} acceso={acceso} conTotal />
                          ))}
                        </ul>
                      </ConRotulo>
                    )}
                    <ConRotulo rotulo="Pago">
                      <Pago factura={f} acceso={acceso} />
                    </ConRotulo>
                  </dl>
                </li>
              )
            })}
          </ul>
        </Tarjeta>
      )}
      {esperan.length > 0 && (
        <Tarjeta className="overflow-hidden">
          <h2 className="border-b border-borde bg-superficie-2 px-4 py-2 text-xs font-semibold text-texto">
            OC que esperan su factura <span className="tabular font-normal text-texto-suave">({esperan.length})</span>
          </h2>
          <ul className="divide-y divide-borde">
            {esperan.map(({ compra, orden }) => (
              <li key={orden.id} className="space-y-1 px-4 py-3" data-fila-de={orden.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <ul className="text-sm">
                      <OcEnUnaLinea orden={orden} acceso={acceso} />
                    </ul>
                    <p className="text-sm text-texto">{compra.proveedor || '—'}</p>
                  </div>
                  <p className="tabular shrink-0 text-right font-semibold text-texto">
                    {compra.sin_precio ? <span className="font-normal text-aviso">Precio pendiente</span> : moneda(compra.total, codigo(compra.moneda))}
                  </p>
                </div>
                <p className="flex flex-wrap items-center gap-1 text-xs text-texto-suave">
                  <EsperaDeLaCompra compra={compra} />
                  {compra.en_borrador && <Insignia tono="aviso">En un borrador</Insignia>}
                  <span>
                    OC del {fecha(compra.creado_en)} · {compra.condicion_pago === 'CREDITO' ? 'a crédito' : 'al contado'}
                  </span>
                </p>
                {compra.facturas.length > 0 && (
                  <p className="text-xs text-texto-suave">
                    {compra.facturas.join(', ')}: {moneda(compra.facturado, codigo(compra.moneda))}
                    {compra.notas > 0 && ', ya descontada su nota de crédito'}
                    {!compra.sin_precio &&
                      (loFacturadoPasaDeLoQueLlego(compra)
                        ? ' · pasa de lo que sí llegó'
                        : ` · falta ${moneda(Math.max(compra.total - compra.facturado, 0), codigo(compra.moneda))}`)}
                  </p>
                )}
                <AnexadasPorRegistrar facturas={porRegistrarDe.get(compra.orden_compra_id) ?? []} />
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
    </div>
  )
}

/** Una OC en un renglón: su número, de qué RQ salió y para qué código; y su total, donde la tabla lo dice en su celda. */
function OcEnUnaLinea({ orden: o, acceso, conTotal = false }: { orden: OcEnTabla; acceso: Acceso; conTotal?: boolean }) {
  return (
    <li>
      {acceso.oc ? (
        <a href={`/compras/${o.id}/pdf`} target="_blank" rel="noopener" className={`tabular ${enlace}`}>
          {o.numero ?? 'OC sin número'}
        </a>
      ) : (
        <span className="tabular text-texto">{o.numero ?? 'OC sin número'}</span>
      )}
      {o.requerimientos.length > 0 ? (
        <>
          {' · '}
          {o.requerimientos.map((rq, i) => (
            <span key={rq.id}>
              {i > 0 && ', '}
              {acceso.rq ? (
                <Link href={`/requerimientos?rq=${rq.id}`} className={`tabular whitespace-nowrap ${enlace}`}>
                  {rq.numero}
                </Link>
              ) : (
                <span className="tabular whitespace-nowrap">{rq.numero}</span>
              )}
            </span>
          ))}
        </>
      ) : (
        <> · {o.numero_ot ? `OT ${o.numero_ot}` : 'directa'}</>
      )}
      {o.codigos.length > 0 && (
        <>
          {' · '}
          {o.codigos.map((c, i) => (
            <span key={c}>
              {i > 0 && ', '}
              {acceso.codigo && c !== 'PLANTA' ? (
                <Link href={`/codigos-internos/detalle?codigo=${encodeURIComponent(c)}`} className={`tabular ${enlace}`}>
                  {c}
                </Link>
              ) : (
                <span className="tabular">{c}</span>
              )}
            </span>
          ))}
        </>
      )}
      {/* El total de la OC, que no es el de la factura: una factura puede llevar dos OC, o una parte de una. */}
      {conTotal && (
        <>
          {' · '}
          <span className="tabular whitespace-nowrap" data-total-de-la-oc>
            {o.sin_precio ? 'Sin precio' : moneda(o.total, codigo(o.moneda))}
          </span>
        </>
      )}
      {/* La de antes de la serie no tiene número: su referencia es la cotización del proveedor. */}
      {!o.numero && o.referencia && (
        <span className="block text-xs text-texto-suave">
          Ref. del proveedor: <span className="tabular whitespace-nowrap">{o.referencia}</span>
        </span>
      )}
    </li>
  )
}

/** Lo que Logística (o el área de la OC) anexó y espera que Contabilidad lo registre. */
function AnexadasPorRegistrar({ facturas }: { facturas: FacturaDeLogistica[] }) {
  if (facturas.length === 0) return null
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-aviso">
      {facturas.map((d) => (
        <li key={d.id}>
          {d.anexa} anexó <span className="tabular">{d.numero ?? d.nombre_archivo}</span>
          {d.fecha && ` del ${fecha(d.fecha)}`}: falta registrarla.
        </li>
      ))}
    </ul>
  )
}

/** Qué espera la OC sin su factura completa: su factura, el resto o, si lo facturado pasa de lo que sí llegó, la nota de crédito. */
function EsperaDeLaCompra({ compra }: { compra: CompraSinFactura }) {
  if (compra.facturas.length === 0) return <Insignia tono="neutro">Espera su factura</Insignia>
  if (!compra.sin_precio && loFacturadoPasaDeLoQueLlego(compra)) return <Insignia tono="aviso">Espera su nota de crédito</Insignia>
  return <Insignia tono="neutro">Facturada en parte</Insignia>
}

function vacio(vista: Vista) {
  switch (vista) {
    case 'por-pagar':
      return { titulo: 'Ninguna factura por pagar', descripcion: 'Las facturas que registra Contabilidad salen aquí hasta que Tesorería las paga.' }
    case 'no-calzan':
      return { titulo: 'Todas las facturas calzan con sus OC', descripcion: 'Si el total de una factura no calza con el de sus OC, sale aquí.' }
    case 'por-confirmar':
      return {
        titulo: 'Ningún pago por confirmar',
        descripcion:
          'Cuando llega la factura de una OC con boleta que se dio por pagada fuera del sistema, sale aquí hasta que Contabilidad diga si ya se pagó.',
      }
    case 'sin-factura':
      return { titulo: 'Ninguna OC espera su factura', descripcion: 'Cuando Gerencia aprueba una OC que va con factura, sale aquí hasta que Contabilidad la registra.' }
    default:
      return {
        titulo: 'Todavía no hay compras',
        descripcion: 'Cuando Logística emite una OC aprobada sale aquí; Contabilidad le registra la factura con el formulario de arriba.',
      }
  }
}

/**
 * Una factura y sus OC: una fila por OC. Las celdas de la factura (número,
 * fecha, proveedor, total y pago) abarcan todas sus filas, y la factura entera
 * se resalta junta al pasar el puntero: va en su propio `tbody`.
 */
function GrupoFactura({
  factura: f,
  ordenes,
  acceso,
  propia,
  avisos,
  correcciones,
  corrige,
  nc,
}: {
  factura: FacturaEnTabla
  ordenes: OcEnTabla[]
  acceso: Acceso
  /** La registró quien mira: si es un borrador, la completa. */
  propia: boolean
  /** Los avisos del detector: la factura dice otra cosa que lo registrado o que sus OC. */
  avisos: string[]
  correcciones: CorreccionVista[] | undefined
  /** Contabilidad la corrige con las OC que esperan factura; null para quien solo consulta. */
  corrige: CompraSinFactura[] | null
  nc: NotasDeLaTabla
}) {
  const filas: (OcEnTabla | null)[] = ordenes.length > 0 ? ordenes : [null]
  const alto = filas.length
  const m = codigo(f.moneda)
  return (
    <tbody className="border-b border-borde hover:bg-superficie-2" data-fila-de={[f.id, ...ordenes.map((o) => o.id)].join(' ')}>
      {filas.map((orden, i) => (
        <TR key={orden?.id ?? 'sin-oc'} className="hover:bg-transparent">
          {orden ? (
            <>
              <CeldaRq orden={orden} acceso={acceso} />
              <CeldaOc orden={orden} acceso={acceso} />
            </>
          ) : (
            <>
              <TD className="align-top text-texto-suave">—</TD>
              <TD className="align-top text-texto-suave">—</TD>
            </>
          )}
          {i === 0 && (
            <>
              <TD rowSpan={alto} className="align-top">
                <DatosDeFactura factura={f} propia={propia} avisos={avisos} correcciones={correcciones} corrige={corrige} nc={nc} verOc={acceso.oc} />
              </TD>
              <TD rowSpan={alto} className="hidden align-top whitespace-nowrap min-[1700px]:table-cell">
                <span className="tabular">{fecha(f.fecha_emision)}</span>
                <p className="text-xs text-texto-suave">
                  {f.condicion_pago === 'CREDITO' ? `Crédito, vence ${fecha(f.fecha_vencimiento)}` : 'Contado'}
                </p>
              </TD>
              <CeldaProveedor proveedor={f.proveedor} acceso={acceso} alto={alto} />
            </>
          )}
          {orden ? (
            <CeldaCodigo orden={orden} acceso={acceso} />
          ) : (
            <TD className="hidden align-top text-texto-suave min-[1700px]:table-cell">—</TD>
          )}
          {i === 0 && (
            <>
              <TD rowSpan={alto} className={cn('text-right align-top tabular font-semibold whitespace-nowrap', f.anulada && 'text-texto-suave line-through')}>
                {moneda(f.total, m)}
              </TD>
              <TD rowSpan={alto} className="min-w-44 align-top">
                <Pago factura={f} acceso={acceso} />
              </TD>
            </>
          )}
        </TR>
      ))}
    </tbody>
  )
}

/** Lo que se dice de una factura: su número con el PDF, su tipo, sus avisos y, para Contabilidad, completarla o corregirla. */
function DatosDeFactura({
  factura: f,
  conNumero = true,
  propia,
  avisos,
  correcciones,
  corrige,
  nc,
  verOc,
}: {
  factura: FacturaEnTabla
  /** En el teléfono el número encabeza la tarjeta, junto al total. */
  conNumero?: boolean
  propia: boolean
  avisos: string[]
  correcciones: CorreccionVista[] | undefined
  corrige: CompraSinFactura[] | null
  nc: NotasDeLaTabla
  /** Abre el PDF de una OC. */
  verOc: boolean
}) {
  const m = codigo(f.moneda)
  const notas = nc.notas.get(f.id) ?? []
  // La nota va contra una factura: el recibo por honorarios y «otro» no la llevan.
  const llevaNota = nc.devolucionesDe !== null && f.estado === 'REGISTRADA' && f.tipo !== 'RECIBO_HONORARIOS' && f.tipo !== 'OTRO'
  const devolucionesDeEsta = nc.devolucionesDe?.get(f.id) ?? []
  return (
    <>
      {conNumero && (
        <>
          <NumeroDeFactura factura={f} />
          <p className="text-xs text-texto-suave">{definir(TIPO_COMPROBANTE, f.tipo).etiqueta}</p>
          {/* Entre 1280 y 1699 px la fecha no tiene columna: va aquí, pegada al número,
              y no al fondo de la celda, debajo de los botones. */}
          <p className="text-xs text-texto-suave min-[1700px]:hidden" data-fecha-en-fila>
            Del <span className="tabular whitespace-nowrap">{fecha(f.fecha_emision)}</span> ·{' '}
            {f.condicion_pago === 'CREDITO' ? (
              <>
                crédito, vence <span className="tabular whitespace-nowrap">{fecha(f.fecha_vencimiento)}</span>
              </>
            ) : (
              'contado'
            )}
          </p>
        </>
      )}
      <p className="mt-1 flex flex-wrap gap-1">
        {f.estado !== 'REGISTRADA' && <Insignia tono={definir(ESTADO_COMPROBANTE, f.estado).tono}>{definir(ESTADO_COMPROBANTE, f.estado).etiqueta}</Insignia>}
        {f.control && (
          <Insignia tono={CONTROL_FACTURA_COMPRA[f.control.control]?.tono ?? 'neutro'}>
            {CONTROL_FACTURA_COMPRA[f.control.control]?.etiqueta ?? f.control.control}
          </Insignia>
        )}
        {f.enEspera && <Insignia tono="aviso">{corrige ? 'Di si se pagó' : 'Espera a Contabilidad'}</Insignia>}
        <InsigniaDelDetector avisos={avisos} />
      </p>
      {f.ruc_proveedor && <p className="tabular text-xs text-texto-suave">RUC {f.ruc_proveedor}</p>}
      {f.anulada && (
        <div className="mt-1 max-w-72 space-y-0.5 text-xs" data-anulada={f.numero_documento}>
          {f.anulada.motivo.length > MOTIVO_CORTO ? (
            <Pliegue titulo="Por qué se anuló">
              <p className="break-words text-texto">{f.anulada.motivo}</p>
            </Pliegue>
          ) : (
            <p className="break-words text-texto">{f.anulada.motivo}</p>
          )}
          <p className="text-texto-suave">
            {f.anulada.por ? `${f.anulada.por}, ` : ''}
            <span className="tabular">{fecha(f.anulada.en)}</span>
            {f.anulada.ordenes.length > 0 && (
              <>
                {f.anulada.ordenes.length === 1 ? ' · era de la ' : ' · era de las '}
                {f.anulada.ordenes.map((oc, i) => (
                  <span key={oc.id}>
                    {i > 0 && ', '}
                    {verOc ? (
                      <a href={`/compras/${oc.id}/pdf`} target="_blank" rel="noopener" className={cn('tabular', oc.numero ? 'whitespace-nowrap' : 'break-words', enlace)}>
                        {oc.nombre}
                      </a>
                    ) : (
                      <span className={cn('tabular', oc.numero ? 'whitespace-nowrap' : 'break-words')}>{oc.nombre}</span>
                    )}
                  </span>
                ))}
              </>
            )}
          </p>
        </div>
      )}
      {/* La OC con boleta se dio por pagada fuera: hasta que Contabilidad lo diga, Tesorería no la paga (migración 20261022175000). */}
      {f.enEspera && (
        <p className="mt-1 max-w-72 text-xs text-aviso">
          {corrige
            ? `Di si la ${f.enEspera.compra} ya se pagó fuera del sistema o si falta pagarla: hasta entonces Tesorería no paga esta factura.`
            : `La ${f.enEspera.compra} va con boleta y se dio por pagada fuera del sistema: Tesorería no paga esta factura hasta que Contabilidad diga si esa OC ya se pagó o si falta pagarla.`}
        </p>
      )}
      {/* Fuera de la espera, para que lo anotado se quede a la vista cuando la fila deja de esperar. */}
      {corrige && f.estado === 'REGISTRADA' && <ConfirmarPagoDeBoleta espera={f.enEspera} factura={f.numero_documento} monedaFactura={f.moneda} hoy={hoyLima()} />}
      {f.control && detalleDelControl(f.control, (n) => moneda(n, m)) && (
        <p className={`mt-1 max-w-56 text-xs ${elControlAvisa(f.control) ? 'text-aviso' : 'text-texto-suave'}`}>
          {detalleDelControl(f.control, (n, otra) => moneda(n, otra ? codigo(otra) : m))}
        </p>
      )}
      <div className="max-w-64">
        <AvisosDelDetector avisos={avisos} />
      </div>
      {f.estado === 'BORRADOR' && propia && <CompletarAdquisicion id={f.id} proveedor={f.proveedor} numero={f.numero_documento} pideRuc={f.tipo === 'FACTURA_COMPRA' && !f.ruc_proveedor} />}
      <HistorialDeCorrecciones correcciones={correcciones} />
      {notas.length > 0 && (
        <ul className="mt-1 max-w-72 space-y-1 text-xs" aria-label={`Notas de crédito de la factura ${f.numero_documento}`}>
          {notas.map((n) => (
            <li key={n.id} data-nota-credito={n.numero} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={n.anulada ? 'text-texto-suave line-through' : 'text-texto'}>
                {n.url ? (
                  <a href={n.url} target="_blank" rel="noreferrer" className={`tabular inline-flex min-h-11 items-center sm:pointer-fine:min-h-0 xl:min-h-0 ${enlace}`}>
                    Nota {n.numero}
                  </a>
                ) : (
                  <span className="tabular">Nota {n.numero}</span>
                )}{' '}
                <span className="tabular">−{moneda(n.monto, codigo(n.moneda))}</span> · {n.tipo === 'DESCUENTO' ? 'descuento' : n.porLoQueNoLlego ? 'por lo que no llegó' : 'por lo devuelto'}
              </span>
              {n.anulada ? (
                <span className="basis-full text-peligro">Anulada: {n.anulada.motivo}</span>
              ) : (
                llevaNota && <AnularNotaCredito nota={{ id: n.id, numero: n.numero, fecha: n.fecha }} />
              )}
            </li>
          ))}
        </ul>
      )}
      {llevaNota && (
        <div className="mt-1">
          <RegistrarNotaCredito
            factura={{ id: f.id, numero: f.numero_documento, proveedor: f.proveedor, moneda: f.moneda, fecha: f.fecha_emision }}
            devoluciones={devolucionesDeEsta}
            hoy={nc.hoy}
            principal={devolucionesDeEsta.length > 0}
          />
        </div>
      )}
      {corrige && !f.anulada && (
        <div className="mt-1 flex flex-wrap items-start gap-1">
          {f.estado === 'REGISTRADA' && (
            <CorregirFactura
              factura={{
                id: f.id,
                tipo: f.tipo,
                proveedor: f.proveedor,
                ruc_proveedor: f.ruc_proveedor,
                numero_documento: f.numero_documento,
                fecha_emision: f.fecha_emision,
                fecha_vencimiento: f.fecha_vencimiento,
                moneda: f.moneda,
                total: f.total,
                condicion_pago: f.condicion_pago,
                observacion: f.observacion ?? '',
                pagado: f.pagado ?? 0,
                noLlego: notas.reduce((s, n) => s + (n.porLoQueNoLlego && !n.anulada ? n.monto : 0), 0),
              }}
              ordenes={f.control?.ordenes ?? []}
              disponibles={corrige}
            />
          )}
          <AnularFactura
            factura={{ id: f.id, numero: f.numero_documento, borrador: f.estado === 'BORRADOR' }}
            ordenes={(f.control?.ordenes ?? []).map(nombreDeOc)}
            quedanParciales={lasQueQuedanParciales(f)}
            tomado={loQueTomoSola(f)}
            pagada={(f.saldo ?? f.total) <= 0}
            traba={porQueNoSeAnula(f, notas)}
          />
        </div>
      )}
    </>
  )
}

/** Desde aquí, el motivo de la anulada va plegado: la fila no se alarga. */
const MOTIVO_CORTO = 160

/** Las facturas que completaban las OC de las que este comprobante cubría una parte. */
function lasQueQuedanParciales(f: FacturaEnTabla): QuedaParcial[] {
  if (f.estado !== 'REGISTRADA') return []
  return (f.control?.ordenes ?? []).flatMap((o) => {
    const una = laQueDejaDeCompletar(o)
    return una ? [{ ...una, orden: nombreDeOc(o) }] : []
  })
}

/**
 * Lo que el comprobante tomó solo de lo ya pagado (la boleta de su OC, o un pago a
 * cuenta de esa u otra OC del proveedor): al anularse, sigue pagado. De la OC que no
 * es suya se sabe el nombre por la referencia con que la base anota la toma.
 */
function loQueTomoSola(f: FacturaEnTabla): LoTomado[] {
  const suyos = f.pagos.filter((p) => p.pago_orden_compra_id && p.monto_de_la_boleta === null)
  const deQue = (p: (typeof suyos)[number]) => {
    const suya = (f.control?.ordenes ?? []).find((o) => o.id === p.ordenCompraDeLaBoleta)
    return suya ? nombreDeOc(suya) : (/^Pago a cuenta de la (.+?)(?: del \d{2}\/| · |$)/.exec(p.referencia ?? '')?.[1] ?? 'OC')
  }
  return [true, false].flatMap((aCuenta) => {
    const deEsta = suyos.filter((p) => !!p.referencia?.startsWith('Pago a cuenta de la ') === aCuenta)
    if (deEsta.length === 0) return []
    return [{ aCuenta, monto: moneda(deEsta.reduce((s, p) => s + Number(p.monto), 0), codigo(f.moneda)), ordenes: [...new Set(deEsta.map(deQue))] }]
  })
}

/**
 * Por qué el comprobante no se anula todavía y quién lo destraba, lo mismo que
 * exige `anular_adquisicion`. Lo que tomó solo de la boleta o de un pago a cuenta
 * no lo frena: al anularse, lo suelta.
 */
function porQueNoSeAnula(f: FacturaEnTabla, notas: NotaDeLaFactura[]): string | null {
  const nota = notas.find((n) => !n.anulada)
  if (nota) return `Tiene la nota de crédito ${nota.numero}, que ya baja lo que se debe. Si la nota se registró mal, anúlala primero, en esta misma fila.`
  const deBoleta = f.pagos.find((p) => p.pago_orden_compra_id && p.monto_de_la_boleta !== null)
  if (deBoleta) return 'Tomó a mano lo pagado por la boleta de su OC. Pídele a Tesorería que primero deshaga esa toma, en Cuentas por pagar.'
  const descuento = f.pagos.find((p) => p.notaCredito?.deOtraFactura)
  if (descuento) return `Tesorería le descontó la nota de crédito ${descuento.notaCredito?.numero}. Pídele que primero quite ese descuento, en Cuentas por pagar.`
  const pagado = f.pagos.reduce((s, p) => s + (p.pago_orden_compra_id || p.notaCredito ? 0 : Number(p.monto)), 0)
  if (pagado > 0) return `Tesorería ya pagó ${moneda(pagado, codigo(f.moneda))} por este comprobante. Para anularlo, pídele que primero anule esos pagos, con su motivo.`
  return null
}

function NumeroDeFactura({ factura: f }: { factura: FacturaEnTabla }) {
  const tachada = f.anulada && 'line-through'
  return f.url ? (
    <a href={f.url} target="_blank" rel="noreferrer" data-visor-nombre={`Factura ${f.numero_documento}`} className={cn('tabular', enlace, tachada)}>
      {f.numero_documento}
    </a>
  ) : (
    <span className={cn('tabular font-medium', tachada)}>{f.numero_documento}</span>
  )
}

function CeldaRq({ orden, acceso }: { orden: OcEnTabla; acceso: Acceso }) {
  return (
    <TD className="align-top">
      {orden.requerimientos.length > 0 ? (
        <ul className="space-y-0.5">
          {orden.requerimientos.map((rq) => (
            <li key={rq.id} className="whitespace-nowrap">
              {acceso.rq ? (
                <Link href={`/requerimientos?rq=${rq.id}`} className={`tabular whitespace-nowrap ${enlace}`}>
                  {rq.numero}
                </Link>
              ) : (
                <span className="tabular whitespace-nowrap">{rq.numero}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-xs text-texto-suave">{orden.numero_ot ? `OT ${orden.numero_ot}` : 'Directa'}</span>
      )}
    </TD>
  )
}

function CeldaOc({ orden, acceso }: { orden: OcEnTabla; acceso: Acceso }) {
  return (
    <TD className="align-top whitespace-nowrap">
      {acceso.oc ? (
        <a href={`/compras/${orden.id}/pdf`} target="_blank" rel="noopener" className={`tabular ${enlace}`}>
          {orden.numero ?? 'OC sin número'}
        </a>
      ) : (
        <span className="tabular">{orden.numero ?? 'OC sin número'}</span>
      )}
      {/* La de antes de la serie no tiene número: su referencia es la cotización del proveedor. */}
      {!orden.numero && orden.referencia && (
        <p className="whitespace-normal text-xs text-texto-suave">
          Ref. del proveedor: <span className="tabular whitespace-nowrap">{orden.referencia}</span>
        </p>
      )}
      <p className="tabular text-xs text-texto-suave">{orden.sin_precio ? 'Sin precio' : moneda(orden.total, codigo(orden.moneda))}</p>
      {/* Entre 1280 y 1699 px el código interno no tiene columna: va bajo su OC. */}
      {orden.codigos.length > 0 && (
        <div className="mt-1 text-xs min-[1700px]:hidden" data-codigo-en-fila>
          <CodigosDeLaOc orden={orden} acceso={acceso} />
        </div>
      )}
    </TD>
  )
}

function CeldaProveedor({ proveedor, acceso, alto }: { proveedor: string; acceso: Acceso; alto?: number }) {
  return (
    <TD rowSpan={alto} className="align-top">
      <NombreProveedor proveedor={proveedor} acceso={acceso} />
    </TD>
  )
}

function NombreProveedor({ proveedor, acceso }: { proveedor: string; acceso: Acceso }) {
  return acceso.proveedor && proveedor ? (
    <Link href={`/proveedores?q=${encodeURIComponent(proveedor)}`} className={enlace}>
      {proveedor}
    </Link>
  ) : (
    <>{proveedor || '—'}</>
  )
}

function CeldaCodigo({ orden, acceso }: { orden: OcEnTabla; acceso: Acceso }) {
  if (orden.codigos.length === 0) {
    return (
      <TD className="hidden align-top min-[1700px]:table-cell">
        <span className="text-texto-suave">—</span>
      </TD>
    )
  }
  return (
    <TD className="hidden align-top min-[1700px]:table-cell">
      <CodigosDeLaOc orden={orden} acceso={acceso} />
    </TD>
  )
}

/** Los códigos internos de una OC: la que junta insumos de varios RQ lleva el de cada uno. */
function CodigosDeLaOc({ orden, acceso }: { orden: OcEnTabla; acceso: Acceso }) {
  return (
    <ul className="space-y-0.5">
      {orden.codigos.map((c) => (
        <li key={c} className="whitespace-nowrap">
          {acceso.codigo && c !== 'PLANTA' ? (
            <Link href={`/codigos-internos/detalle?codigo=${encodeURIComponent(c)}`} className={`tabular ${enlace}`}>
              {c}
            </Link>
          ) : (
            <span className="tabular">{c}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Si está pagada, cuánto falta y cada voucher vigente; Tesorería salta a pagarla en Cuentas por pagar. */
function Pago({ factura: f, acceso }: { factura: FacturaEnTabla; acceso: Acceso }) {
  const m = codigo(f.moneda)
  return (
    <div className="space-y-1 text-xs">
      {f.saldo === null ? (
        <p className="text-texto-suave">{f.estado === 'BORRADOR' ? 'Falta registrarla' : f.anulada ? 'No se paga' : '—'}</p>
      ) : f.saldo <= 0 ? (
        <Insignia tono="exito">Pagada</Insignia>
      ) : (
        // Cada pieza entera, pero la línea puede partirse entre ellas (como en la pestaña de las OC).
        <p className="tabular text-texto">
          {f.enEspera ? 'Por confirmar' : f.pagado && f.pagado > 0 ? 'Saldo' : 'Por pagar'}{' '}
          <span className="whitespace-nowrap">{moneda(f.saldo, m)}</span>
          {/* Lo pagado como parte de la factura (DKS, 27/10/2026: porcentaje y costo). */}
          {f.pagado !== null && f.pagado > 0 && parteDe(f.pagado, f.total) !== null && (
            <span className="text-texto-suave">
              {' '}
              · <span className="whitespace-nowrap">pagado {porcentaje(parteDe(f.pagado, f.total))}</span>
            </span>
          )}
        </p>
      )}
      {f.pagos.length > 0 && (
        <ul className="space-y-0.5">
          {f.pagos.map((p, i) => (
            <li key={p.id}>
              {/* Lo que tomó de lo pagado por la boleta de una OC lleva el voucher de ese pago; el que Tesorería pasó a mano dice cómo.
                  El que tomó de lo pagado a cuenta (regla 24) es el anticipo del proveedor: se dice así, con la OC que lo pagó
                  (entrega 24B), como en «Facturas por pagar»; decía «Voucher de la boleta». */}
              {p.pago_orden_compra_id && esAnticipo(p.referencia) ? (
                <span data-anticipo-de={ocDelAnticipo(p)}>
                  Anticipo descontado · lo pagó a cuenta la <span className="whitespace-nowrap">{ocDelAnticipo(p)}</span>
                  {p.url && (
                    <>
                      {' '}
                      ·{' '}
                      <a href={p.url} target="_blank" rel="noreferrer" data-visor-detalle={`Factura ${f.numero_documento}`} className={enlace}>
                        Voucher{f.pagos.length > 1 ? ` ${i + 1}` : ''}
                      </a>
                    </>
                  )}
                </span>
              ) : p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer" data-visor-detalle={`Factura ${f.numero_documento}`} className={enlace}>
                  {/* Lo que bajó una nota de crédito no es un pago: se nombra por su nota (migración 20261022190000). */}
                  {p.notaCredito
                    ? `Nota de crédito ${p.notaCredito.numero}`
                    : `${p.pago_orden_compra_id ? (p.esNota ? 'Nota de crédito o documento' : 'Voucher de la boleta') : 'Voucher'}${f.pagos.length > 1 ? ` ${i + 1}` : ''}`}
                </a>
              ) : (
                'Sin voucher'
              )}{' '}
              <span className="tabular text-texto-suave">
                {fecha(p.fecha)} · {moneda(p.monto, m)}
                {/* La referencia la escribe la base al pasarlo: «Tomado al cambio…» o «Descontado…». */}
                {p.monto_de_la_boleta !== null && !esAnticipo(p.referencia) && (p.referencia?.startsWith('Tomado al cambio') ? ' (al cambio)' : ' (descontado)')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* Solo la que falta pagar: la pagada ya trae aquí sus vouchers, y allá va plegada. */}
      {acceso.porPagar && f.estado === 'REGISTRADA' && f.saldo !== null && f.saldo > 0 && (
        <Link href={`/tesoreria/por-pagar#factura-${f.id}`} className={`inline-flex min-h-11 items-center sm:pointer-fine:min-h-0 xl:min-h-0 ${enlace}`}>
          {acceso.porPagar === 'pagar' ? 'Pagar en Cuentas por pagar' : 'Ver en Cuentas por pagar'}
        </Link>
      )}
    </div>
  )
}
