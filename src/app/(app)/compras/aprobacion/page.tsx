import Link from 'next/link'
import { redirect } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, MientrasEspera } from '@/components/ui/lista-que-se-decide'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Pliegue, SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  cargarAprobacionCompras,
  cargarComprasAnulables,
  esAprobadorDeCompras,
  type CompraAnulable,
  type CompraParaAprobar,
} from '@/lib/datos/aprobacion-compras'
import { diasEnEspera } from '@/lib/datos/dias-en-espera'
import { CODIGO_TODOS_LOS_ACTIVOS } from '@/lib/dominio/codigos-internos'
import { resumenDetraccion } from '@/lib/dominio/detraccion'
import { ORIGEN_COMPRA, codigoQueCargaElArea, destinoDeCompra, situacionCompra } from '@/lib/dominio/logistica'
import { APROBACION_COMPRA, condicionDePago } from '@/lib/dominio/proveedores'
import { cantidad, fecha, fechaHora, moneda, precioUnitario } from '@/lib/format'
import { comprasSinRevisionDeStock, dejaSeguir, reglasDeCompras, type CompraSinRevision } from '@/lib/datos/reglas-entre-areas'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { PERMISOS_POR_DECIDIR } from '@/lib/navegacion'
import { exigirSesion, puede } from '@/lib/sesion'

import { AnularCompra, DecisionCompra, EstadoDeLaCompra, FormularioRegla, SinDecidirla } from './controles'

export const metadata = { title: 'Aprobación de compras' }

const NOMBRE_AREA: Record<string, string> = { MTZ: 'Maestranza', PRD: 'Producción', ACB: 'Acabados' }

function divisa(codigo: string) {
  return codigo === 'USD' ? 'USD' : 'PEN'
}

export default async function PaginaAprobacionCompras() {
  const perfil = await exigirSesion()
  const aprueba = await esAprobadorDeCompras()
  const configura = puede(perfil, 'compras.configurar_aprobacion')
  // Las mismas tres puertas que `documentos_por_aprobar` en la base.
  if (!aprueba && !configura && !puede(perfil, 'compras.ver')) redirect('/sin-permiso')

  // La que más espera, arriba (plan 0): por la hora en que se pidió su aprobación.
  const desde = (c: CompraParaAprobar) => (c.pedida_en ? Date.parse(c.pedida_en) : Number.POSITIVE_INFINITY)
  const [{ regla, compras, puestos, stockSinLeer, fechaSinLeer, pendientes, diasLeidos, sinRevision }, anulables, reglasEntreAreas] = await Promise.all([
    cargarAprobacionCompras({ puestos: configura }).then(async (leido) => {
      const pendientes = leido.compras.filter((c) => c.aprobacion === 'POR_APROBAR').sort((a, b) => desde(a) - desde(b))
      // Los días los cuenta la base con la fecha de Lima. Sin ellos la lista sigue, sin la insignia y diciéndolo.
      const [diasLeidos, sinRevision] = await Promise.all([
        diasEnEspera(pendientes.map((c) => c.pedida_en)).catch((e: unknown) => {
          console.error('Aprobación de compras: no se pudieron contar los días en espera.', e)
          return null
        }),
        // La OC que compra un RQ sin la revisión de stock de Almacén (regla 17, entrega 4).
        comprasSinRevisionDeStock(pendientes.filter((c) => c.tipo === 'OC').map((c) => c.id)),
      ])
      return { ...leido, pendientes, diasLeidos, sinRevision }
    }),
    aprueba ? cargarComprasAnulables() : Promise.resolve([]),
    // La regla 28 (entrega 3): con «Avisa», quien aprueba y espera la cuenta sigue con un motivo.
    aprueba && configura ? reglasDeCompras() : Promise.resolve(null),
  ])
  const sinEsperarCuenta = aprueba && configura && dejaSeguir(reglasEntreAreas?.[REGLAS_DE_COMPRAS.aprobarSinCuenta])
  const dias = diasLeidos ?? pendientes.map(() => null)
  const decididas = compras.filter((c) => c.aprobacion !== 'POR_APROBAR')

  let resumen = 'Falta la regla de aprobación en la base.'
  if (regla?.activa) {
    // Con monto cero no hay «desde»: todas pasan por aquí.
    const cuales = Number(regla.monto_desde) > 0 ? `Las compras desde ${moneda(regla.monto_desde)} sin IGV` : 'Todas las compras'
    resumen = `${cuales} esperan la aprobación de ${regla.rol_aprobador ?? 'su puesto'} antes de enviarse al proveedor. Las compras directas y las órdenes de servicio la esperan siempre.`
  } else if (regla) {
    resumen = 'Apagada para las compras de requerimiento. Las compras directas y las órdenes de servicio esperan aprobación siempre.'
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Aprobación de compras y servicios"
        descripcion={resumen}
        migas={[{ titulo: 'Compras' }, { titulo: 'Aprobación' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="Lo que anunciaba el aviso ya no espera tu aprobación: ya se decidió o la orden cambió." />

      {/* 20 px entre bloques (la escala de la skill diseno; entrega 6). */}
      <div className="space-y-5">
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-texto">
            Por aprobar <span className="tabular text-texto-suave">({pendientes.length})</span>
          </h2>
          {diasLeidos === null && pendientes.length > 0 && (
            <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-dias-sin-leer>
              No se pudieron contar los días que lleva esperando cada compra. Siguen de la más antigua a la más nueva; vuelve a cargar
              la pantalla en un momento para ver los días.
            </p>
          )}
          {stockSinLeer && pendientes.some((c) => c.tipo !== 'OS') && (
            <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status">
              No se pudo leer cuánto hay en el almacén y cuánto ya viene en otras órdenes. Recarga la pantalla antes de aprobar una compra.
            </p>
          )}
          {fechaSinLeer && pendientes.length > 0 && (
            <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-fecha-sin-leer>
              No se pudo leer si Logística corrigió la fecha de entrega: la que ves es la que vale, pero no se sabe si el documento
              decía otra. Recarga la pantalla en un momento.
            </p>
          )}
          {sinRevision === null && pendientes.some((c) => c.tipo === 'OC') && (
            <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-sin-revision-sin-leer>
              No se pudo leer qué compras van sin la revisión de stock de Almacén: ninguna lo dice, aunque alguna pueda ir así. Recarga
              la pantalla en un momento antes de aprobar.
            </p>
          )}
          {/* Siempre puesta, también vacía: guarda la que se acaba de decidir. */}
          <ListaQueSeDecide
            comoQuedaron={Object.fromEntries(
              decididas.map((c) => [
                `${c.tipo}-${c.id}`,
                // Solo la aprobada se compara con lo que muestra su tarjeta: la rechazada y la anulada sueltan sus insumos.
                { pedido: c.pedida_en ?? '', estado: c.aprobacion, muestra: c.aprobacion === 'APROBADA' ? c.visto : undefined },
              ]),
            )}
            filas={pendientes.map((c, i) => ({
              id: `${c.tipo}-${c.id}`,
              pedido: c.pedida_en ?? '',
              muestra: c.visto,
              nodo: (
                <CompraPorAprobar
                  compra={c}
                  aprueba={aprueba}
                  sinEsperarCuenta={sinEsperarCuenta}
                  dias={dias[i]}
                  sinRevision={c.tipo === 'OC' ? sinRevision?.get(c.id) : undefined}
                />
              ),
            }))}
            vacia={
              <Tarjeta>
                <SinDatos
                  enTabla={false}
                  titulo="Nada espera aprobación"
                  descripcion={aprueba ? 'Cuando Logística emita una compra o un servicio que la pida, aparece aquí y te llega un aviso.' : undefined}
                />
              </Tarjeta>
            }
          />
        </section>

        {anulables.length > 0 && <ComprasAnulables compras={anulables} />}

        {decididas.length > 0 && (
          // Cerrada: abierta era la mitad de la pantalla. El aviso de una ya decidida la abre en su fila.
          <SeccionDesplegable titulo={`Decididas en los últimos 30 días (${decididas.length})`}>
            {puede(perfil, PERMISOS_POR_DECIDIR) && (
              <Link href="/por-decidir/decisiones" className="mb-2 inline-flex min-h-11 items-center text-sm text-acento hover:underline sm:min-h-0">
                Ver las de otros meses en Decisiones tomadas
              </Link>
            )}
            {/* En el teléfono, una ficha por orden: quién la decidió y cuándo no salía. */}
            <Tabla apilada>
              <TablaCabecera>
                <tr>
                  <TH>Orden</TH>
                  <TH className="text-right">Monto sin IGV</TH>
                  <TH>Decisión</TH>
                  <TH>Quién y cuándo</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {decididas.map((c) => {
                  const estado = APROBACION_COMPRA[c.aprobacion]
                  return (
                    // El aviso de lo ya decidido cae aquí, donde dice quién y cuándo, no en «Anular».
                    <TR key={`${c.tipo}-${c.id}`} data-fila-de={c.id}>
                      <TD>
                        <NombreDeLaOrden numero={c.sin_numero ? null : c.numero} referencia={c.referencia} proveedor={c.proveedor} />
                        <p className="text-xs text-texto-suave">{destinoDeCompra(c)}</p>
                        {c.motivo_rechazo && <p className="mt-1 text-xs text-texto-suave">Motivo: {c.motivo_rechazo}</p>}
                        {/* En la ficha, el monto y la decisión en un renglón y quién la tomó
                            debajo: con una celda por dato cada ficha medía 200 px. */}
                        <p className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
                          <span>
                            <span className="tabular font-medium text-texto">{moneda(c.monto, divisa(c.moneda))}</span>{' '}
                            <span className="text-xs text-texto-suave">sin IGV</span>
                          </span>
                          {estado && <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>}
                        </p>
                        <p className="text-xs text-texto-suave md:hidden" data-quien-decidio>
                          {c.decidida_por ?? '—'} · {fechaHora(c.decidida_en)}
                        </p>
                      </TD>
                      <TD className="tabular hidden text-right whitespace-nowrap md:table-cell">{moneda(c.monto, divisa(c.moneda))}</TD>
                      <TD className="hidden md:table-cell" data-nombra-la-fila>
                        {estado && <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>}
                      </TD>
                      <TD className="hidden text-texto-suave md:table-cell">
                        {c.decidida_por ?? '—'}
                        <p className="text-xs">{fechaHora(c.decidida_en)}</p>
                      </TD>
                    </TR>
                  )
                })}
              </tbody>
            </Tabla>
          </SeccionDesplegable>
        )}

        {/* La regla va al final: Gerencia viene a aprobar, no a configurar; en el teléfono el formulario tapaba «Por aprobar» (27/10/2026).
            El encabezado ya la cuenta, así que la tarjeta solo sale para quien puede cambiarla. */}
        {configura && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="La regla"
              ayuda="Desde qué monto una orden de compra espera aprobación y qué puesto la da. Cambiarla no toca las compras ya emitidas."
              acciones={regla && <Insignia tono={regla.activa ? 'exito' : 'neutro'}>{regla.activa ? 'Encendida' : 'Apagada'}</Insignia>}
            />
            <TarjetaCuerpo>
              <Pliegue titulo="Cambiar la regla">
                <FormularioRegla regla={regla} puestos={puestos} />
              </Pliegue>
            </TarjetaCuerpo>
          </Tarjeta>
        )}
      </div>
    </>
  )
}

/** Para qué es, con las mismas palabras que en «Decididas»: la directa decía «PLANTA» aquí y «Para el almacén» allá. */
function paraQueEs(c: CompraAnulable): (string | null)[] {
  if (c.origen === 'DIRECTA') {
    return [destinoDeCompra({ tipo: 'OC', origen: 'DIRECTA', requerimientos: [], codigos: [], codigo_interno: c.codigo_interno, ordenes: [], unidades: [], area_que_compra: c.area })]
  }
  return [c.codigos.join(', '), c.ordenes.length ? `OT ${c.ordenes.join(', ')}` : null]
}

/**
 * Las OC aprobadas que todavía no llegan a Almacén: las que se pueden anular,
 * con su botón, y aparte las que ya no, con lo que lo impide.
 */
function ComprasAnulables({ compras }: { compras: CompraAnulable[] }) {
  const se = compras.filter((c) => c.impide === null)
  const no = compras.filter((c) => c.impide !== null)
  return (
    <section className="space-y-3" id="anular">
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Aprobadas que se pueden anular"
          descripcion={`${se.length} ${se.length === 1 ? 'compra' : 'compras'} sin nada entrado ni pagado`}
          ayuda="Una OC aprobada se anula con su motivo mientras el conductor no la recogió, no entró a Almacén, no tiene factura y Tesorería no le pagó nada (o el proveedor ya devolvió todo lo pagado). Sus insumos vuelven a quedar por comprar y Logística recibe el motivo. La OC no se borra: queda anulada como evidencia."
        />
        {se.length === 0 ? (
          <SinDatos enTabla={false} titulo="Ninguna se puede anular hoy" descripcion="Las aprobadas que ya avanzaron están abajo, con lo que lo impide." />
        ) : (
          // En el teléfono, una ficha por orden, con en qué va, que no salía. «Anular»
          // va sin borde (decisión 6): treinta y nueve botones rojos eran la pantalla.
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Orden</TH>
                <TH className="text-right">Monto sin IGV</TH>
                <TH>En qué va</TH>
                <TH className="text-right md:w-28">Acciones</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {se.map((c) => {
                const situacion = situacionCompra({ aprobacion: c.aprobacion, recojo: c.recojo, entregado_almacen_en: null, area: c.area, recibida_en: c.recibida_en })
                return (
                  <TR key={c.id} data-anulable={c.numero}>
                    <TD>
                      <NombreDeLaOrden numero={c.sin_numero ? null : c.numero} referencia={c.referencia} proveedor={c.proveedor} />
                      <p className="text-xs text-texto-suave">
                        {[...paraQueEs(c), c.con_factura ? 'Con factura' : 'Con boleta', c.aprobado_en && `aprobada ${fecha(c.aprobado_en)}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
                        <span>
                            <span className="tabular font-medium text-texto">{moneda(c.monto, divisa(c.moneda))}</span>{' '}
                            <span className="text-xs text-texto-suave">sin IGV</span>
                          </span>
                        <Insignia tono={situacion.tono}>{situacion.etiqueta}</Insignia>
                      </p>
                    </TD>
                    <TD className="tabular hidden text-right whitespace-nowrap md:table-cell">{moneda(c.monto, divisa(c.moneda))}</TD>
                    <TD className="hidden md:table-cell">
                      <Insignia tono={situacion.tono}>{situacion.etiqueta}</Insignia>
                    </TD>
                    <TD>
                      <AccionesDeFila>
                        <AnularCompra id={c.id} numero={c.numero} area={c.area} />
                      </AccionesDeFila>
                    </TD>
                  </TR>
                )
              })}
            </tbody>
          </Tabla>
        )}
      </Tarjeta>
      {no.length > 0 && (
        <Pliegue enCaja className="bg-superficie text-sm" titulo={`${no.length} ${no.length === 1 ? 'aprobada que ya no se anula' : 'aprobadas que ya no se anulan'}, y por qué`}>
          <ul className="space-y-2">
            {no.map((c) => (
              <li key={c.id}>
                <NombreDeLaOrden numero={c.sin_numero ? null : c.numero} referencia={c.referencia} proveedor={c.proveedor} />
                <p className="text-xs text-texto-suave">{c.impide}</p>
              </li>
            ))}
          </ul>
        </Pliegue>
      )}
    </section>
  )
}

/**
 * La orden y su proveedor. La OC de antes de la serie no tiene número: sale «OC
 * sin número» y su referencia, la cotización del proveedor, aparte y sin partirse,
 * como en Facturas. `numero` null es esa.
 */
function NombreDeLaOrden({ numero, referencia, proveedor }: { numero: string | null; referencia: string | null; proveedor: string }) {
  return (
    <>
      <p className="font-medium text-texto">
        {numero ?? 'OC sin número'} · {proveedor}
      </p>
      {numero === null && referencia && (
        <p className="text-xs text-texto-suave">
          Ref. del proveedor: <span className="tabular whitespace-nowrap">{referencia}</span>
        </p>
      )}
    </>
  )
}

function CompraPorAprobar({
  compra: c,
  aprueba,
  sinEsperarCuenta,
  dias,
  sinRevision,
}: {
  compra: CompraParaAprobar
  /** Los RQ que compra sin la revisión de stock de Almacén (regla 17). */
  sinRevision?: CompraSinRevision
  aprueba: boolean
  /** La regla 28 avisa y quien mira puede aprobar la OS sin la cuenta, con un motivo. */
  sinEsperarCuenta: boolean
  dias: number | null
}) {
  const enDolares = c.moneda === 'USD'
  const deRq = c.requerimientos.length > 0
  const deUnArea = codigoQueCargaElArea(c)
  const origen = ORIGEN_COMPRA[c.origen === 'DIRECTA' && deRq ? 'RQ' : c.origen]
  const fila = `${c.tipo}-${c.id}`
  return (
    // Con su ancla: «Por decidir» salta a esta compra y la resalta.
    <Tarjeta id={fila} data-fila-de={c.id} className="scroll-mt-20 target:border-acento">
      <TarjetaCabecera
        titulo={`${c.sin_numero ? 'OC sin número' : c.numero} · ${c.proveedor}`}
        descripcion={[
          c.proveedor_documento && (c.proveedor_documento.length === 11 ? `RUC ${c.proveedor_documento}` : c.proveedor_documento),
          c.sin_numero ? `Ref. del proveedor: ${c.referencia}` : c.referencia && c.referencia !== c.numero && `Ref. ${c.referencia}`,
          c.emitida_por && `Emitida por ${c.emitida_por}`,
          c.pedida_en && fechaHora(c.pedida_en),
        ]
          .filter(Boolean)
          .join(' · ')}
        acciones={
          <div className="flex flex-wrap gap-1">
            <Insignia tono="neutro">{c.tipo === 'OS' ? 'Servicio' : 'Compra'}</Insignia>
            {c.tipo === 'OC' && origen && c.origen === 'DIRECTA' && <Insignia tono={origen.tono}>{origen.etiqueta}</Insignia>}
            <EstadoDeLaCompra fila={fila} />
            {sinRevision && sinRevision.porRevisar.length > 0 && (
              <Insignia tono="aviso" data-sin-revision>
                Sin revisión de stock
              </Insignia>
            )}
            {sinRevision && sinRevision.yaListos.length > 0 && (
              <Insignia tono="aviso" data-puede-sobrar>
                Puede sobrar
              </Insignia>
            )}
            <MientrasEspera id={fila}>
              <DiasEnEspera dias={dias} desde={c.pedida_en} />
            </MientrasEspera>
          </div>
        }
      />
      <TarjetaCuerpo className="space-y-4">
        <RevisionDeStock fila={fila} sinRevision={sinRevision} />
        {c.motivo && (
          <p className="text-sm text-texto">
            <span className="text-xs text-texto-suave">{c.tipo === 'OS' ? 'Qué se hace: ' : deRq ? 'Para qué: ' : c.area_que_compra ? 'Para qué se compra: ' : 'Por qué sin requerimiento: '}</span>
            {c.motivo}
          </p>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-texto-suave">{c.tipo === 'OS' && !c.lleva_igv ? 'Monto' : 'Monto sin IGV'}</dt>
            <dd className="tabular text-lg font-semibold text-texto">{moneda(c.monto, divisa(c.moneda))}</dd>
            {enDolares && c.monto_pen !== null && <dd className="tabular text-xs text-texto-suave">≈ {moneda(c.monto_pen)}</dd>}
            {/* Lo que va a salir de la caja: el IGV del 18 % y el total, como en el PDF, que no lo suma a la compra con boleta (DKS, 27/10/2026: porcentaje y costo). */}
            <dd className="tabular text-xs text-texto-suave">
              {c.lleva_igv
                ? `IGV ${moneda(c.igv, divisa(c.moneda))} · total ${moneda(c.total, divisa(c.moneda))}`
                : c.tipo === 'OS'
                  ? 'No lleva IGV: el total es el mismo'
                  : 'Con boleta: sin IGV, el total es el mismo'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Pago</dt>
            <dd className="text-texto">{condicionDePago(c.condicion_pago, c.dias_credito)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">{c.tipo === 'OS' ? 'Entrega del servicio' : 'Entrega estimada'}</dt>
            <dd className="text-texto">
              {fecha(c.fecha_estimada)}
              {c.fecha_del_documento && c.fecha_del_documento !== c.fecha_estimada && (
                <span className="block text-xs text-texto-suave">Corregida; el documento dice {fecha(c.fecha_del_documento)}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Para</dt>
            <dd className="break-words text-texto">
              {destinoDeCompra(c)}
              {deUnArea && c.aprobacion === 'POR_APROBAR' && (
                <span className="block text-xs text-texto-suave" data-suma-al-aprobarla>
                  {deUnArea === CODIGO_TODOS_LOS_ACTIVOS
                    ? 'Al aprobarla se resta en Resultados: no se reparte entre las unidades.'
                    : 'Al aprobarla suma al costo de este código.'}
                </span>
              )}
              {c.costeo_cerrado && c.aprobacion === 'POR_APROBAR' && (
                <span className="block text-xs text-aviso" data-costeo-cerrado>
                  Su costeo ya está cerrado: lo congelado no cambia mientras Gerencia no lo reabra.
                </span>
              )}
            </dd>
          </div>
        </dl>
        {c.detraccion && <LineaDetraccion detraccion={c.detraccion} />}
        {/* La OS se paga a la cuenta del proveedor: sin ella no se aprueba (pedido 16 de Administración, 20261212140000). */}
        {c.tipo === 'OS' && c.cuenta && (
          c.cuenta === 'SIN_CUENTA' ? (
            <p id={`sin-cuenta-${c.id}`} className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sin-cuenta-proveedor>
              {c.proveedor} no tiene una cuenta bancaria registrada para el pago (la del Banco de la Nación es solo para la detracción)
              <MientrasEspera id={fila}>
                {sinEsperarCuenta
                  ? ': puedes aprobarla igual con un motivo. Logística recibe el aviso para agregarla en el padrón, y la cuenta se pide recién al pagar'
                  : ': esta orden no se puede aprobar hasta que Logística la agregue en el padrón de proveedores'}
              </MientrasEspera>
              .
            </p>
          ) : (
            <p className="text-sm text-texto" data-cuenta-proveedor>
              <span className="text-xs text-texto-suave">Cuenta del proveedor: </span>
              {c.cuenta === 'TIENE' ? 'registrada en el padrón' : <span className="tabular">{c.cuenta.banco} · {c.cuenta.moneda === 'USD' ? 'dólares' : 'soles'} · {c.cuenta.numero}</span>}
            </p>
          )
        )}

        {c.lineas.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-borde">
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Insumo</TH>
                <TH className="hidden sm:table-cell">{deUnArea ? 'Código' : 'OT'}</TH>
                {/* En el teléfono la cantidad baja a la primera celda: con un precio de diez decimales la tabla se salía de costado. */}
                <TH className="hidden text-right sm:table-cell">Cantidad</TH>
                <TH className="hidden text-right sm:table-cell">P. unitario</TH>
                {/* Con factura es la base sin IGV: junto a un precio «con IGV», «Importe» a secas no cuadraba. */}
                <TH className="text-right">
                  Importe{c.con_factura && <span className="block sm:inline"> sin IGV</span>}
                </TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {c.lineas.map((l, i) => (
                <TR key={`${l.material_codigo}-${l.orden}-${i}`}>
                  <TD>
                    <p className="text-texto">{l.material}</p>
                    <p className="text-xs text-texto-suave">
                      {l.material_codigo}
                      <span className="sm:hidden"> · {l.orden ? `OT ${l.orden}` : deRq ? 'De RQ' : (deUnArea ?? (c.area_que_compra ? `Oficina de ${c.area_que_compra}` : 'Almacén'))}</span>
                    </p>
                    {/* El precio unitario no salía en el teléfono: su columna aparece desde 640 px. */}
                    <p className="tabular text-xs text-texto-suave sm:hidden" data-precio-en-telefono>
                      {/* Cada pieza no se parte; la línea sí, entre ellas. */}
                      <span className="whitespace-nowrap">
                        {cantidad(l.cantidad)} {l.unidad}
                      </span>
                      {' × '}
                      <span className="whitespace-nowrap">
                        {l.precio_unitario === null ? 'precio pendiente' : precioUnitario(l.precio_unitario, divisa(c.moneda))}
                      </span>
                      {c.con_factura && l.precio_con_igv != null && (
                        <>
                          {' · '}
                          <span className="whitespace-nowrap">{precioUnitario(l.precio_con_igv, divisa(c.moneda))}</span> con IGV
                        </>
                      )}
                    </p>
                    {/* Para no aprobar dos veces la misma compra (Almacén, 20/11/2026): lo
                        que ya viene, aparte de lo que otras OC piden y también esperan. */}
                    {l.stock && (
                      <p className="mt-0.5 text-xs text-texto-suave" data-stock-al-aprobar>
                        {l.stock.existencia > 0 ? `En almacén: ${cantidad(l.stock.existencia)} ${l.unidad ?? ''}` : 'En almacén: no hay'}
                        {l.stock.en_camino > 0 && (
                          <span className="block font-medium text-aviso" data-ya-viene>
                            Ya viene{l.stock.en_camino === 1 ? '' : 'n'} {cantidad(l.stock.en_camino)} {l.unidad ?? ''}
                            {l.stock.en_camino_ocs ? ` en ${l.stock.en_camino_ocs}` : ''}
                          </span>
                        )}
                        {l.stock.por_aprobar > 0 && (
                          <span className="block font-medium text-texto" data-por-aprobar>
                            {l.stock.por_aprobar_ocs?.includes(',') ? 'Otras OC' : 'Otra OC'} también por aprobar: {cantidad(l.stock.por_aprobar)} {l.unidad ?? ''}
                            {l.stock.por_aprobar_ocs ? ` en ${l.stock.por_aprobar_ocs}` : ''}
                          </span>
                        )}
                      </p>
                    )}
                  </TD>
                  <TD className="hidden text-texto-suave sm:table-cell">
                    {l.orden ?? (deRq ? '—' : (deUnArea ?? (c.area_que_compra ? `Oficina de ${c.area_que_compra}` : 'Almacén')))}
                    {l.area && <p className="text-xs">{NOMBRE_AREA[l.area] ?? l.area}</p>}
                  </TD>
                  <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">
                    {cantidad(l.cantidad)} {l.unidad}
                  </TD>
                  <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">
                    {l.precio_unitario === null ? 'Pendiente' : precioUnitario(l.precio_unitario, divisa(c.moneda))}
                    {/* Logística lo escribió con IGV: va debajo, como en el PDF. */}
                    {c.con_factura && l.precio_con_igv != null && (
                      <span className="block text-xs text-texto-suave" data-precio-con-igv>
                        {precioUnitario(l.precio_con_igv, divisa(c.moneda))} con IGV
                      </span>
                    )}
                  </TD>
                  <TD className="tabular text-right whitespace-nowrap">
                    {l.precio_unitario === null ? '—' : moneda(l.importe ?? Number(l.cantidad) * Number(l.precio_unitario), divisa(c.moneda))}
                  </TD>
                </TR>
              ))}
            </tbody>
          </Tabla>
        </div>
        )}

        {aprueba ? (
          <DecisionCompra
            // Con otro pedido nace de nuevo: la ventana de «Rechazar» que quedó a medias, su
            // motivo o el rojo de antes no son de lo que ahora espera.
            key={c.pedida_en}
            id={c.id}
            numero={c.nombre}
            tipo={c.tipo}
            visto={c.visto}
            area={c.area_que_compra}
            sinCuenta={c.tipo === 'OS' && c.cuenta === 'SIN_CUENTA' ? `sin-cuenta-${c.id}` : null}
            sinEsperarCuenta={sinEsperarCuenta && c.proveedor ? { proveedor: c.proveedor } : null}
          />
        ) : (
          <SinDecidirla fila={fila} numero={c.nombre} />
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/** La detracción de la orden de servicio: lo que se deposita aparte de lo que se paga al proveedor. */
function LineaDetraccion({ detraccion }: { detraccion: NonNullable<CompraParaAprobar['detraccion']> }) {
  const r = resumenDetraccion(detraccion)
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm" data-detraccion>
      <Insignia tono={r.tono}>{r.texto}</Insignia>
      {r.detalle && <span className="text-xs text-texto-suave">{r.detalle}</span>}
    </p>
  )
}

/** Los números de RQ no se parten al final del renglón. */
function NumerosDeRq({ numeros }: { numeros: string[] }) {
  return (
    <>
      {numeros.map((n, i) => (
        <span key={n}>
          {i > 0 && (i === numeros.length - 1 ? ' y ' : ', ')}
          <span className="tabular whitespace-nowrap">{n}</span>
        </span>
      ))}
    </>
  )
}

/**
 * Lo que Gerencia tiene que saber de la revisión de stock antes de aprobar
 * (regla 17): qué RQ se compran sin ella, si Almacén revisó después, qué tenía
 * de lo que compra esta orden, y si ya dio el RQ por listo sin revisarlo.
 */
function RevisionDeStock({ fila, sinRevision }: { fila: string; sinRevision?: CompraSinRevision }) {
  if (!sinRevision) return null
  const { porRevisar, revisadosTarde, yaListos } = sinRevision
  const conParte = revisadosTarde.filter((r) => r.tenia)
  const sinParte = revisadosTarde.filter((r) => !r.tenia).map((r) => r.requerimiento)
  if (porRevisar.length === 0 && revisadosTarde.length === 0 && yaListos.length === 0) return null
  return (
    <div className="space-y-1 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sin-revision-detalle>
      {porRevisar.length > 0 && (
        <p>
          {porRevisar.length > 1 ? 'Se compran los requerimientos' : 'Se compra el requerimiento'} <NumerosDeRq numeros={porRevisar} /> sin
          esperar la revisión de stock: puede que Almacén tenga parte. Almacén ya tiene el aviso para revisarlo.
        </p>
      )}
      {conParte.map((r) => (
        <p key={r.requerimiento} data-revisado-tarde>
          <span className="font-medium">Almacén revisó tarde el <span className="tabular whitespace-nowrap">{r.requerimiento}</span>:</span>{' '}
          tenía {r.tenia}, ya separado para ese requerimiento.
          <MientrasEspera id={fila}> Mira si esta orden compra de más antes de aprobarla.</MientrasEspera>
        </p>
      ))}
      {sinParte.length > 0 && (
        <p data-revisado-tarde>
          Almacén revisó después {sinParte.length > 1 ? 'los requerimientos' : 'el requerimiento'} <NumerosDeRq numeros={sinParte} />: no
          tenía nada, la orden compra lo que hace falta.
        </p>
      )}
      {yaListos.map((r) => (
        <p key={r.requerimiento} data-ya-listo>
          <span className="font-medium">
            El <span className="tabular whitespace-nowrap">{r.requerimiento}</span>{' '}
            {r.entregado ? 'ya se entregó al área:' : 'ya está listo en almacén:'}
          </span>{' '}
          {r.revisado
            ? r.tenia
              ? `Almacén revisó tarde y tenía ${r.tenia}. `
              : `Almacén revisó tarde y no tenía nada, pero ya lo ${r.entregado ? 'entregó' : 'dio por listo'}. `
            : `Almacén lo ${r.entregado ? 'entregó' : 'dio por listo'} sin anotar qué tenía. `}
          Esta orden puede sobrar<MientrasEspera id={fila}>: pregúntale a Almacén antes de aprobarla</MientrasEspera>.
        </p>
      ))}
    </div>
  )
}
