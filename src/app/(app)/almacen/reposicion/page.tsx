import Link from 'next/link'
import { ClipboardList, PackageX, ShieldAlert, Truck } from 'lucide-react'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Vistas } from '@/components/estructura/vistas'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { proveedoresDeMateriales, veProveedoresDeMateriales } from '@/lib/datos/proveedores-de-materiales'
import { reposicionDeStock, type MaterialParaReponer } from '@/lib/datos/reposicion'
import { ALMACENES, ORDEN_ALMACENES, esAlmacen } from '@/lib/dominio/almacen'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { proveedorEnUnaLinea, type ProveedorDelMaterial } from '@/lib/dominio/proveedor-de-material'
import { casoDeReposicion, repartirReposicion } from '@/lib/dominio/reposicion'
import { cantidad } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { StockDeSeguridad } from './stock-de-seguridad'

export const metadata = { title: 'Reposición de stock' }

const VISTAS = [
  { valor: 'reponer', titulo: 'Por reponer', descripcion: 'Lo que hay y lo que ya viene no llega al mínimo' },
  { valor: 'ya-vienen', titulo: 'Ya vienen', descripcion: 'Bajo el mínimo, pero lo que viene en una OC alcanza' },
  { valor: 'sin-contar', titulo: 'Sin contar todavía', descripcion: 'Con mínimo, y nunca entró al kardex ni se contó' },
  { valor: 'sin-minimo', titulo: 'Sin mínimo', descripcion: 'Salió en los últimos 90 días y no tiene stock mínimo' },
  { valor: 'todos', titulo: 'Todos', descripcion: 'Con mínimo, con compra por mayor o con salidas en 90 días' },
] as const
type Vista = (typeof VISTAS)[number]['valor']

/** El filtro de lo que su categoría todavía no manda a ninguno de los cuatro almacenes. */
const POR_CLASIFICAR = 'POR_CLASIFICAR'
const POR_PAGINA = 30

/**
 * El stock de seguridad de lo que más rota (Almacén, 20/11/2026: mantener un
 * mínimo de los consumibles y comprar por mayor los discos). De cada material:
 * lo que hay, lo que ya viene en otra OC —para no comprarlo dos veces—, cuánto
 * salió en 90 días y cuánto comprar. Almacén fija el mínimo y la compra por
 * mayor; Logística compra mirando esta lista. Sin precios.
 */
export default async function PaginaReposicion({ searchParams }: PageProps<'/almacen/reposicion'>) {
  const perfil = await exigirPermiso(['almacen.ver', 'almacen.stock'])
  const fija = puede(perfil, 'almacen.recibir')
  const compra = puede(perfil, 'compras.crear')
  const params = await searchParams
  const vista: Vista = VISTAS.some((v) => v.valor === params.vista) ? (params.vista as Vista) : 'reponer'
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : ''
  const palabras = palabrasDeBusqueda(q)
  const almacen = typeof params.almacen === 'string' && (esAlmacen(params.almacen) || params.almacen === POR_CLASIFICAR) ? params.almacen : null

  // El buscador filtra todo, también las cifras: buscar «disco» dice cuántos discos faltan.
  // Y con el proveedor, «aceros» dice qué comprarle de una vez. Lo ve quien ve el almacén o las compras.
  const veProveedores = veProveedoresDeMateriales(perfil)
  const [lista, proveedores] = await Promise.all([reposicionDeStock(), veProveedores ? proveedoresDeMateriales() : Promise.resolve(null)])
  const todos = lista.filter((m) =>
    (almacen === null || (esAlmacen(m.almacen) ? m.almacen : POR_CLASIFICAR) === almacen) &&
    (palabras.length === 0 || coincide(palabras, [m.codigo, m.descripcion, m.categoria, proveedores?.get(m.material_id)?.nombre])))
  const { porReponer, yaVienen, sinContar } = repartirReposicion(todos)
  const sinMinimo = todos.filter((m) => m.stock_minimo === null && m.salio_90_dias > 0)
  const deVista: Record<Vista, MaterialParaReponer[]> = { reponer: porReponer, 'ya-vienen': yaVienen, 'sin-contar': sinContar, 'sin-minimo': sinMinimo, todos }
  const mostrados = deVista[vista]
  const paginas = Math.max(1, Math.ceil(mostrados.length / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Math.trunc(Number(params.pagina)) || 1), paginas)
  const enCamino = todos.filter((m) => m.stock_minimo !== null && m.en_camino + m.por_aprobar > 0).length
  /** El enlace de una vista, con la búsqueda y el almacén puestos. */
  const irA = (v: Vista) => {
    const query = new URLSearchParams({ ...(v === 'reponer' ? {} : { vista: v }), ...(almacen ? { almacen } : {}), ...(q ? { q } : {}) }).toString()
    return `/almacen/reposicion${query ? `?${query}` : ''}`
  }
  const almacenesParaElegir = [
    { valor: null, etiqueta: 'Todos los almacenes' },
    ...ORDEN_ALMACENES.map((a) => ({ valor: a, etiqueta: ALMACENES[a].etiqueta })),
    ...(almacen === POR_CLASIFICAR || lista.some((m) => !esAlmacen(m.almacen)) ? [{ valor: POR_CLASIFICAR, etiqueta: 'Por clasificar' }] : []),
  ]
  const vacio = q || almacen
    ? {
        titulo: 'Ningún material coincide',
        descripcion: vista === 'todos'
          ? `Nada coincide${q ? ` con «${q}»` : ''}${almacen ? ' en ese almacén' : ''}. Prueba con otra palabra, con el código o con otro almacén.`
          : `En esta vista no hay ninguno${q ? ` con «${q}»` : ''}${almacen ? ' en ese almacén' : ''}. Míralo en «Todos» o quita el filtro.`,
      }
    : {
        reponer: {
          titulo: 'Nada por reponer',
          descripcion: sinContar.length > 0
            ? 'De lo que se sabe cuánto hay, todo llega al mínimo contando lo que viene. Falta contar lo de «Sin contar todavía».'
            : 'Todo lo que tiene mínimo está por encima, contando lo que ya viene en camino.',
        },
        'ya-vienen': { titulo: 'Nada bajo el mínimo viene en camino', descripcion: 'Aquí sale lo que está bajo el mínimo y ya se pidió en una OC que alcanza.' },
        'sin-contar': { titulo: 'Todo lo que tiene mínimo ya se contó', descripcion: 'De cada uno se sabe cuánto hay.' },
        'sin-minimo': { titulo: 'Todo lo que se mueve tiene su mínimo', descripcion: 'Nada salió en 90 días sin stock mínimo.' },
        todos: {
          titulo: 'Todavía no hay materiales con stock de seguridad',
          descripcion: fija ? 'Fija el mínimo de lo que más rota desde «Sin mínimo».' : 'Almacén fija el mínimo de lo que más rota.',
        },
      }[vista]

  return (
    <>
      <EncabezadoPagina
        titulo="Reposición de stock"
        descripcion="Lo que está bajo su stock de seguridad y cuánto comprar, contando lo que ya viene en otra orden de compra."
        ayuda="«Hay» es la existencia del kardex; «libre», lo que no está separado para un requerimiento o una unidad. «En camino» es lo que una OC aprobada (o que no necesita aprobación) pidió y todavía no entró al kardex; debajo, lo que piden otras OC que todavía esperan a Gerencia. Las dos cuentan para no comprar dos veces. «Sin contar» es lo que nunca entró al kardex ni se contó: no se sabe cuánto hay, y su «Comprar» supone que no hay nada. «Comprar» es la compra por mayor, o lo que falta para el mínimo si es más; con la compra por mayor vacía, lo que falta para el mínimo. Almacén fija el mínimo y la compra por mayor; cuando lo que hay baja del mínimo, el sistema avisa a Almacén y a Logística."
        migas={[{ titulo: 'Almacén' }, { titulo: 'Reposición de stock' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="El material del aviso no está en lo que se ve aquí: ya tiene stock, ya se pidió o está en otro filtro u otra página." />

      {/* En el teléfono las cifras ya van en las pastillas de abajo: las tarjetas ocupaban media pantalla. */}
      {/* 20 px entre bloques, como dice la escala de la skill diseno (iban a 12 y 16). */}
      <div className="space-y-5">
      <div className="hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4" data-resumen-reposicion>
        <Indicador
          titulo="Por reponer"
          valor={porReponer.length}
          icono={ShieldAlert}
          tono={porReponer.length > 0 ? 'peligro' : 'neutro'}
          pie={porReponer.length === 1 ? 'material no llega al mínimo' : 'materiales no llegan al mínimo'}
          href={vista === 'reponer' ? undefined : irA('reponer')}
        />
        <Indicador
          titulo="Ya vienen"
          valor={yaVienen.length}
          icono={Truck}
          tono={yaVienen.length > 0 ? 'acento' : 'neutro'}
          pie={enCamino > yaVienen.length
            ? `bajo el mínimo · de ${enCamino} con mínimo que vienen en una OC`
            : 'bajo el mínimo, en una OC aprobada o por aprobar'}
          href={vista === 'ya-vienen' ? undefined : irA('ya-vienen')}
        />
        <Indicador
          titulo="Sin contar todavía"
          valor={sinContar.length}
          icono={ClipboardList}
          tono={sinContar.length > 0 ? 'aviso' : 'neutro'}
          pie="con mínimo, y no se sabe cuánto hay"
          href={vista === 'sin-contar' ? undefined : irA('sin-contar')}
        />
        <Indicador
          titulo="Sin mínimo"
          valor={sinMinimo.length}
          icono={PackageX}
          tono={sinMinimo.length > 0 ? 'aviso' : 'neutro'}
          pie="salieron en 90 días y no avisan si se acaban"
          href={vista === 'sin-minimo' ? undefined : irA('sin-minimo')}
        />
      </div>

      <Vistas
        etiqueta="Vista"
        vistas={VISTAS.map((v) => ({
          clave: v.valor,
          titulo: v.titulo,
          href: irA(v.valor),
          activa: vista === v.valor,
          descripcion: v.descripcion,
          cuenta: deVista[v.valor].length,
        }))}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="w-full lg:max-w-md">
          <BuscadorSimple ruta="/almacen/reposicion" etiqueta="Buscar material" marcador={proveedores ? 'Código, descripción o proveedor' : 'Código o descripción, por ejemplo disco'} />
        </div>
        <PastillaFiltro ruta="/almacen/reposicion" clave="almacen" etiqueta="Almacén" opciones={almacenesParaElegir} activo={almacen} params={params} />
      </div>

      {veProveedores && proveedores === null && (
        <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-sin-proveedores="">
          No se pudo leer a quién se le compra cada material{q ? ', y la búsqueda no mira el proveedor' : ''}. Recarga la pantalla para verlo.
        </p>
      )}

      {vista === 'sin-contar' && sinContar.length > 0 && (
        <p className="text-sm text-texto-suave" data-sin-contar="">
          Nunca entraron al kardex ni se contaron: no se sabe cuánto hay. «Comprar» dice lo que falta si no hay nada.{' '}
          {fija ? (
            <>
              Cárgalos de una vez con el{' '}
              <Link href="/almacen/kardex?conteo=inicial" className="font-medium text-acento hover:underline">
                conteo inicial
              </Link>{' '}
              del Kardex, o cuenta uno solo con «Conteo físico».
            </>
          ) : (
            'Almacén los cuenta en el Kardex. Si hacen falta ya, se compran igual.'
          )}
        </p>
      )}

      {compra && porReponer.length + sinContar.length > 0 && (
        <p className="text-sm text-texto-suave">
          Lo que se repone se compra con una OC directa, para el almacén:{' '}
          <Link href="/compras/ordenes" className="font-medium text-acento hover:underline">
            Órdenes de compra
          </Link>
          .
        </p>
      )}

      {/* En el teléfono cada material es una ficha (la lista común, `apilada`,
          entrega 4 del plan de orden y diseño). Sus cifras van con el nombre a
          la izquierda y el número a la derecha, no con el rótulo encima: así se
          comparan de un vistazo y la ficha no dobla su alto. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Material</TH>
              <TH className="text-right">Hay</TH>
              <TH className="text-right">En camino</TH>
              <TH className="text-right">Mínimo</TH>
              {/* Desde 1280 px: a 768 y 1024 la tabla se salía de costado y cortaba
                  «Cambiar». Hasta ahí, la cifra baja a la celda del material. */}
              <TH className="hidden text-right xl:table-cell">Salió en 90 días</TH>
              <TH className="text-right">Comprar</TH>
              {fija && (
                <TH className="text-right">
                  <span className="sr-only">Stock de seguridad</span>
                </TH>
              )}
            </tr>
          </TablaCabecera>
          <tbody>
            {mostrados.length === 0 ? (
              <SinDatos titulo={vacio.titulo} descripcion={vacio.descripcion} />
            ) : (
              mostrados
                .slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
                .map((m) => <Fila key={m.material_id} m={m} vista={vista} fija={fija} proveedor={proveedores?.get(m.material_id) ?? null} />)
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
      <Paginacion ruta="/almacen/reposicion" pagina={pagina} paginas={paginas} total={mostrados.length} porPagina={POR_PAGINA} params={params} />
      </div>
    </>
  )
}

/** Cómo está frente al mínimo, solo donde es la excepción: en «Por reponer» todas dirían «Bajo el mínimo». */
function avisoDe(m: MaterialParaReponer, vista: Vista): { tono: 'peligro' | 'aviso'; texto: string } | null {
  const caso = casoDeReposicion(m)
  if (caso === 'reponer') return vista === 'reponer' ? null : { tono: 'peligro', texto: 'Bajo el mínimo' }
  if (caso !== 'ya-viene') return null
  // Lo aprobado no alcanza solo: falta que Gerencia apruebe la otra OC.
  if (m.existencia + m.en_camino < (m.stock_minimo ?? 0)) return { tono: 'aviso', texto: 'Bajo el mínimo, en una OC por aprobar' }
  return vista === 'ya-vienen' ? null : { tono: 'aviso', texto: 'Bajo el mínimo, ya viene' }
}

/** Una cifra con su nombre en el teléfono, donde la fila va apilada y no hay cabecera. */
function Cifra({ nombre, children, className, desdeXl = false }: { nombre: string; children: React.ReactNode; className?: string; desdeXl?: boolean }) {
  return (
    <TD className={`flex items-baseline justify-between gap-3 ${desdeXl ? 'md:hidden xl:table-cell xl:text-right' : 'md:table-cell md:text-right'} ${className ?? ''}`}>
      <span className="text-xs text-texto-suave md:hidden">{nombre}</span>
      <span className="tabular text-right">{children}</span>
    </TD>
  )
}

function Fila({ m, vista, fija, proveedor }: { m: MaterialParaReponer; vista: Vista; fija: boolean; proveedor: ProveedorDelMaterial | null }) {
  const u = m.unidad ?? ''
  const aviso = avisoDe(m, vista)
  const almacen = m.almacen && esAlmacen(m.almacen) ? ALMACENES[m.almacen].etiqueta : 'Por clasificar'
  return (
    <TR data-material={m.codigo} data-fila-de={m.material_id}>
      <TD>
        <p className="break-words text-texto">{m.descripcion}</p>
        <p className="text-xs text-texto-suave">
          <span className="font-mono">{m.codigo}</span> · {almacen}
          {m.categoria && m.categoria !== almacen ? ` · ${m.categoria}` : ''}
        </p>
        {proveedor && (
          <p className="text-xs break-words text-texto-suave" data-proveedor="">
            Proveedor: {proveedorEnUnaLinea(proveedor)}
          </p>
        )}
        {aviso && (
          <Insignia tono={aviso.tono} className="mt-1">
            {aviso.texto}
          </Insignia>
        )}
        {/* La columna «Salió en 90 días» no se ve de 768 a 1279 px. */}
        <p className="hidden text-xs text-texto-suave md:block xl:hidden">
          Salió en 90 días: <span className="tabular">{cantidad(m.salio_90_dias)} {u}</span>
        </p>
      </TD>
      <Cifra nombre="Hay">
        {m.con_kardex ? (
          <>
            {cantidad(m.existencia)} {u}
            {m.libre < m.existencia && <span className="block text-xs text-texto-suave">libre {cantidad(m.libre)}</span>}
          </>
        ) : (
          <span className="whitespace-nowrap text-texto-suave">Sin contar</span>
        )}
      </Cifra>
      <Cifra nombre="En camino">
        {m.en_camino > 0 || m.por_aprobar > 0 ? (
          <>
            {m.en_camino > 0 ? (
              <>
                {cantidad(m.en_camino)} {u}
                {m.en_camino_ocs && <span className="block text-xs break-words whitespace-normal text-texto-suave">{m.en_camino_ocs}</span>}
              </>
            ) : (
              <span className="text-texto-tenue">—</span>
            )}
            {m.por_aprobar > 0 && (
              <span className="block text-xs break-words whitespace-normal text-aviso" data-por-aprobar>
                y {cantidad(m.por_aprobar)} {u} por aprobar{m.por_aprobar_ocs ? ` en ${m.por_aprobar_ocs}` : ''}
              </span>
            )}
          </>
        ) : (
          <span className="text-texto-tenue">—</span>
        )}
      </Cifra>
      <Cifra nombre="Mínimo">
        {m.stock_minimo === null ? (
          <span className="whitespace-nowrap text-texto-tenue">Sin mínimo</span>
        ) : (
          <>
            {cantidad(m.stock_minimo)} {u}
          </>
        )}
        {m.compra_por_mayor !== null && (
          <span className="block text-xs text-texto-suave">
            por mayor {cantidad(m.compra_por_mayor)} {u}
          </span>
        )}
      </Cifra>
      <Cifra nombre="Salió en 90 días" desdeXl>
        {cantidad(m.salio_90_dias)} {u}
      </Cifra>
      <Cifra nombre="Comprar" className="font-semibold">
        {m.comprar > 0 ? (
          // Sin contar, la cifra supone que no hay nada, y eso no se sabe: sin rojo.
          <span className={m.con_kardex ? 'text-peligro' : undefined}>
            {cantidad(m.comprar)} {u}
          </span>
        ) : (
          <span className="font-normal text-texto-tenue">—</span>
        )}
      </Cifra>
      {fija && (
        <TD className="max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 md:text-right" data-rotulo="Stock de seguridad">
          <StockDeSeguridad
            materialId={m.material_id}
            descripcion={m.descripcion}
            unidad={m.unidad}
            minimo={m.stock_minimo}
            porMayor={m.compra_por_mayor}
            salio={m.salio_90_dias}
          />
        </TD>
      )}
    </TR>
  )
}
