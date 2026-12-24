import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { materialesParaValorizar, precioDeCosteo } from '@/lib/datos/valorizacion'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { cantidad, fecha, moneda, parteDe, porcentaje, precioUnitario } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { FijarPrecio } from './fijar-precio'

export const metadata = { title: 'Valorización del almacén' }

const VER = [
  { valor: null, etiqueta: 'Todo' },
  { valor: 'sin-precio', etiqueta: 'Sin precio' },
  { valor: 'logistica', etiqueta: 'Con precio de Logística' },
]

function texto(valor: string | string[] | undefined) {
  return typeof valor === 'string' ? valor.trim() : ''
}

const monedaValida = (m: string | null) => (m === 'PEN' || m === 'USD' ? m : null)

/**
 * Logística pone precio a lo que hay en almacén y nunca se compró por el
 * sistema —consumibles, saldos iniciales—, y corrige el que Almacén anotó a mano
 * en un ingreso sin OC (decisión del 2026-12-23). Sin ese precio el material sale
 * del almacén, se carga a la OT y su costo queda en blanco.
 *
 * La pantalla es de Logística (`almacen.valorizar`), y la consultan quienes
 * llevan el almacén (`almacen.ver`: Almacén, Costos y Materiales, Gerencia,
 * Supervisión General). `materiales_para_valorizar` también deja leer a quien
 * ve costos, porque Administración necesita el precio para el costo de la OT;
 * pero la valorización no es su trabajo y la pantalla no la acepta (pedido de
 * la empresa, 2026-10-01).
 */
export default async function PaginaValorizacion({ searchParams }: PageProps<'/compras/valorizacion'>) {
  const perfil = await exigirPermiso(['almacen.valorizar', 'almacen.ver'])
  const params = await searchParams
  const ver = texto(params.ver)
  const busqueda = texto(params.q)
  const palabras = palabrasDeBusqueda(busqueda)
  const puedeValorizar = puede(perfil, 'almacen.valorizar')

  const todos = await materialesParaValorizar()
  const conCosteo = todos.map((m) => ({ ...m, costeo: precioDeCosteo(m) }))

  const enAlmacen = conCosteo.filter((m) => Number(m.existencia ?? 0) > 0)
  const sinPrecio = enAlmacen.filter((m) => m.costeo === null)
  // Con todo sin precio, un S/ 0.00 se leía como almacén vacío: las dos monedas dicen «Sin calcular» (auditoría del 27/10/2026).
  const todoSinPrecio = sinPrecio.length > 0 && sinPrecio.length === enAlmacen.length
  const valor = { PEN: 0, USD: 0 }
  for (const m of enAlmacen) {
    if (m.costeo) valor[m.costeo.moneda] += Number(m.existencia ?? 0) * m.costeo.precio
  }

  const filas = conCosteo.filter((m) => {
    if (ver === 'sin-precio' && m.costeo !== null) return false
    if (ver === 'logistica' && m.precio === null) return false
    return coincide(palabras, [m.codigo, m.descripcion])
  })
  const hayFiltros = Boolean(busqueda || ver)

  return (
    <>
      <EncabezadoPagina
        titulo="Valorización del almacén"
        ayuda="El precio unitario de lo que hay en almacén. Lo comprado con OC ya trae el de su orden; Logística fija el de los consumibles y saldos que nunca pasaron por una compra, y corrige el que se anotó a mano al ingresar."
        migas={[{ titulo: 'Compras' }, { titulo: 'Valorización' }]}
      />

      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cifra etiqueta="Materiales con saldo" valor={cantidad(enAlmacen.length)} />
        <Cifra
          etiqueta="Con saldo y sin precio"
          valor={cantidad(sinPrecio.length)}
          pie={sinPrecio.length > 0 ? `${porcentaje(parteDe(sinPrecio.length, enAlmacen.length))} de los que tienen saldo` : undefined}
          aviso={sinPrecio.length > 0}
        />
        {/* Un S/ 0.00 con todo sin precio se leía como almacén vacío (auditoría del 27/10/2026). */}
        <Cifra
          etiqueta="Valor en almacén (soles)"
          valor={todoSinPrecio ? 'Sin calcular' : moneda(valor.PEN, 'PEN')}
          pie={todoSinPrecio ? 'ninguno tiene precio' : sinPrecio.length > 0 ? `no cuenta ${sinPrecio.length} de ${enAlmacen.length} materiales (${porcentaje(parteDe(sinPrecio.length, enAlmacen.length))}): no tienen precio` : undefined}
        />
        <Cifra etiqueta="Valor en almacén (dólares)" valor={todoSinPrecio ? 'Sin calcular' : moneda(valor.USD, 'USD')} />
      </dl>

      <div className="mb-5 space-y-3">
        <BuscadorSimple ruta="/compras/valorizacion" etiqueta="Buscar material" marcador="Código o descripción" />
        <PastillaFiltro ruta="/compras/valorizacion" clave="ver" opciones={VER} params={params}
          activo={ver || null} etiqueta="Qué materiales mostrar" />
      </div>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Materiales del almacén"
          ayuda="El costeo del código interno y el de la OT usan el mismo precio: el congelado en la salida; si no lo hay, el de la última compra que entró al almacén. Si esa compra se anotó a mano, sin OC, vale hasta que Logística fije otro, desde el día en que lo fija. Y si el material nunca se compró, el que fija Logística."
        />
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Material</TH>
              <TH className="text-right">Saldo</TH>
              <TH className="text-right">Última compra</TH>
              <TH className="text-right">Precio de Logística</TH>
              <TH>Para el costeo</TH>
              <TH className="hidden text-right lg:table-cell">Valor del saldo</TH>
              {puedeValorizar && <TH><span className="sr-only">Acción</span></TH>}
            </tr>
          </TablaCabecera>
          <tbody>
            {filas.length === 0 ? (
              <SinDatos
                colSpan={puedeValorizar ? 7 : 6}
                titulo={hayFiltros ? 'Ningún material con ese filtro' : 'El almacén todavía no tiene materiales'}
                descripcion={hayFiltros
                  ? 'Borra la búsqueda o elige «Todo».'
                  : 'Aparecen aquí en cuanto Almacén registra su saldo inicial o su primer ingreso en el kardex.'}
              />
            ) : filas.map((m) => {
              const monedaCompra = monedaValida(m.moneda_compra)
              const monedaLogistica = monedaValida(m.moneda)
              const costeo = m.costeo === null
                ? <Insignia tono="aviso">Sin precio</Insignia>
                : <Insignia tono={m.costeo.origen === 'COMPRA' ? 'neutro' : 'info'}>{m.costeo.origen === 'COMPRA' ? 'Compra' : 'Logística'}</Insignia>
              const vale = m.costeo ? moneda(Number(m.existencia ?? 0) * m.costeo.precio, m.costeo.moneda) : null
              return (
                // En el teléfono, una ficha: el nombre entero con su precio y lo que vale, y debajo el saldo junto al botón.
                <TR key={m.material_id} className="max-md:flex max-md:flex-wrap max-md:items-center">
                  <TD className="max-md:w-full md:max-w-72">
                    <span className="block text-sm break-words md:line-clamp-2" title={m.descripcion ?? undefined}>{m.descripcion}</span>
                    <span className="block font-mono text-xs text-texto-tenue">{m.codigo}</span>
                    <DetalleEnTelefono className="space-y-1 text-xs text-texto-suave md:hidden">
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1" data-precio-del-costeo="">
                        {costeo}
                        {m.costeo && (
                          <>
                            <span className="tabular font-medium whitespace-nowrap text-texto">{precioUnitario(m.costeo.precio, m.costeo.moneda)}</span>
                            <span>
                              {m.costeo.origen === 'COMPRA' ? (m.compra_con_oc ? 'con OC' : 'anotada a mano') : `desde ${fecha(m.valorizado_en)}`}
                            </span>
                            <span className="tabular whitespace-nowrap">· vale {vale}</span>
                          </>
                        )}
                      </p>
                      {/* El otro precio, el que hoy no usa el costeo. */}
                      {m.costeo?.origen !== 'COMPRA' && m.ultima_compra !== null && monedaCompra && (
                        <p className="tabular">Última compra: {precioUnitario(m.ultima_compra, monedaCompra)}, {m.compra_con_oc ? 'con OC' : 'anotada a mano'}</p>
                      )}
                      {m.costeo?.origen !== 'LOGISTICA' && m.precio !== null && monedaLogistica && (
                        <p className="tabular">Precio de Logística: {precioUnitario(m.precio, monedaLogistica)}, desde {fecha(m.valorizado_en)}</p>
                      )}
                    </DetalleEnTelefono>
                    {/* La columna «Valor del saldo» no cabe hasta 1024 px. */}
                    {vale && <span className="tabular mt-1 hidden text-xs text-texto-suave md:block lg:hidden">Vale {vale}</span>}
                  </TD>
                  <TD className="tabular text-right max-md:mr-auto">
                    <span className="mr-2 text-xs text-texto-suave md:hidden">Saldo</span>
                    {cantidad(m.existencia)}
                    {m.unidad && <span className="ml-1 text-xs text-texto-tenue">{m.unidad}</span>}
                  </TD>
                  <TD className="tabular hidden text-right md:table-cell">
                    {m.ultima_compra !== null && monedaCompra ? (
                      <>
                        {precioUnitario(m.ultima_compra, monedaCompra)}
                        <span className="block text-xs text-texto-tenue">{m.compra_con_oc ? 'con OC' : 'anotada a mano'}</span>
                      </>
                    ) : <span className="text-texto-tenue">—</span>}
                  </TD>
                  <TD className="tabular hidden text-right md:table-cell">
                    {m.precio !== null && monedaLogistica ? (
                      <>
                        {precioUnitario(m.precio, monedaLogistica)}
                        <span className="block text-xs text-texto-tenue">desde {fecha(m.valorizado_en)}</span>
                      </>
                    ) : <span className="text-texto-tenue">—</span>}
                  </TD>
                  <TD className="hidden md:table-cell">{costeo}</TD>
                  <TD className="tabular hidden text-right whitespace-nowrap lg:table-cell">
                    {vale ?? <span className="text-texto-tenue">—</span>}
                  </TD>
                  {puedeValorizar && (
                    <TD className="text-right">
                      {m.material_id && (
                        <FijarPrecio material={{
                          id: m.material_id,
                          codigo: m.codigo ?? '',
                          descripcion: m.descripcion ?? 'Material',
                          unidad: m.unidad,
                          precio: m.precio === null ? null : Number(m.precio),
                          moneda: monedaLogistica,
                          ultimaCompra: m.ultima_compra === null ? null : Number(m.ultima_compra),
                          monedaCompra,
                          compraConOc: m.compra_con_oc === true,
                          costeo: m.costeo,
                        }} />
                      )}
                    </TD>
                  )}
                </TR>
              )
            })}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

function Cifra({ etiqueta, valor, pie, aviso }: { etiqueta: string; valor: string; pie?: string; aviso?: boolean }) {
  return (
    <div className="rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2">
      <dt className="text-xs text-texto-suave">{etiqueta}</dt>
      <dd className={`tabular mt-1 text-lg font-semibold ${aviso ? 'text-aviso' : 'text-texto'}`}>
        {valor}
        {pie && <span className="block text-xs font-normal text-texto-suave">{pie}</span>}
      </dd>
    </div>
  )
}
