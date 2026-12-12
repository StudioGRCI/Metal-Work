import { SeparadoPara, type PrestadoDeUnCodigo } from '@/components/almacen/separado-para'
import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PASTILLAS_PARA_LISTA, PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { prestamosAbiertos } from '@/lib/datos/prestamos'
import { clasificacionDeMateriales, stockEnAlmacen, type MaterialEnStock } from '@/lib/datos/stock-almacen'
import { ALMACENES, ORDEN_ALMACENES, type Almacen, esAlmacen } from '@/lib/dominio/almacen'
import { alEmpezar, coincide, enSingular, palabrasDeBusqueda, sinTildes } from '@/lib/dominio/busqueda'
import { cantidad, parteDe, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Stock en almacén' }

/** «Por clasificar» va en la URL como un almacén más, aunque no lo sea. */
const POR_CLASIFICAR = 'POR_CLASIFICAR'
/** «Sin subfamilia» va en la URL como una subfamilia más: lo que Almacén todavía no clasifica. */
const SIN_SUBFAMILIA = 'sin'

/** El material con su familia y su subfamilia, para filtrar y para decirlas en la fila. */
type MaterialClasificado = MaterialEnStock & {
  familiaId: string | null; subfamiliaId: string | null; subfamilia: string | null
  /** Lo que cada código prestó y todavía no le repusieron. */
  prestado: PrestadoDeUnCodigo[]
}

/**
 * Cuánto hay de cada material en los cuatro almacenes, cuánto de eso está libre
 * y cuánto ya es de cada código interno, en solo lectura y sin precios
 * (migraciones 20261016950000 y 20261020195000). La pidió Maestranza para saber
 * qué hay antes de pedirlo, y la ven todos los supervisores de área; desde el
 * 2026-10-20 también Requerimientos y Administración, que piden, y Almacén la
 * tiene en su menú para compartirla (DKS). Lo que ya es de un código —lo que
 * Almacén separó para un RQ abierto y no entregó, lo que llegó de su compra y
 * los accesorios que entraron para una unidad— sigue en el almacén, pero no
 * está libre: por eso el número grande es lo libre.
 *
 * Era «Stock de Almacén» hasta el 2026-10-01, cuando el kardex la reemplazó para
 * Almacén; desde el 2026-10-15 vuelve como la vista de Supervisión.
 */
export default async function PaginaStockEnAlmacen({ searchParams }: PageProps<'/almacen/stock'>) {
  const perfil = await exigirPermiso(['almacen.stock', 'almacen.ver'])
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : ''
  const pedido = typeof params.almacen === 'string' ? params.almacen.toUpperCase() : ''
  const almacen: Almacen | typeof POR_CLASIFICAR | null = esAlmacen(pedido) || pedido === POR_CLASIFICAR ? pedido : null
  const abreKardex = puede(perfil, 'almacen.ver')
  const pide = puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.area'])

  const [enStock, clasificacion, prestado] = await Promise.all([
    stockEnAlmacen(),
    clasificacionDeMateriales(),
    // Lo que le deben a cada código es un dato más de la lista: si no se pudo
    // leer, el stock se muestra igual, sin él, y queda en el registro.
    prestamosAbiertos().catch((e: unknown) => {
      console.error('[stock] No se pudo leer lo prestado entre códigos:', e)
      return null
    }),
  ])
  const todos: MaterialClasificado[] = enStock.map((m) => {
    const c = clasificacion.get(m.material_id)
    return {
      ...m, familiaId: c?.familiaId ?? null, subfamiliaId: c?.subfamiliaId ?? null, subfamilia: c?.subfamilia ?? null,
      prestado: prestado?.get(m.material_id) ?? [],
    }
  })
  // Lo que busca: el nombre, el código del material, la familia y la
  // subfamilia, el código interno al que ya es algo, o el RQ que lo separó.
  const palabras = palabrasDeBusqueda(q)
  // En plural también: el Excel dice NEUMATICO y Almacén pide «neumáticos».
  // El singular vale solo al empezar una palabra: «aro» está dentro de «faro».
  const singulares = palabras.map((p) => [enSingular(p, 's'), enSingular(p, 'es')].filter((v) => v !== p).map(alEmpezar))
  const coincideAlgo = (campos: (string | null)[]) =>
    palabras.every(
      (p, i) => coincide([p], campos) || singulares[i].some((v) => campos.some((c) => c !== null && v.test(sinTildes(c)))),
    )
  // Para el atajo, alguna palabra del nombre de la subfamilia empieza por lo
  // buscado (o su singular): «visual» ofrece PROTECCION DE VISUAL. Primero la
  // que calza con más palabras: el nombre entero pone su subfamilia delante.
  const buscadas = palabras.map((p, i) => [alEmpezar(p), ...singulares[i]])
  const calzan = (nombre: string) => buscadas.filter((vs) => vs.some((v) => v.test(sinTildes(nombre)))).length
  const buscados = todos.filter((m) =>
    coincideAlgo([
      m.descripcion,
      m.codigo,
      m.categoria,
      m.subfamilia,
      ...m.por_codigo.flatMap((c) => [c.codigo, ...c.requerimientos]),
      ...m.prestado.map((p) => p.codigo_dueno),
    ]),
  )
  const deAlmacen = (a: Almacen | typeof POR_CLASIFICAR) =>
    buscados.filter((m) => (a === POR_CLASIFICAR ? m.almacen === null : m.almacen === a))
  const conStock = (lista: MaterialEnStock[]) => lista.filter((m) => m.existencia > 0).length

  // La familia y la subfamilia (entrega 1 del inventario por familia,
  // 2026-12-10): Almacén comparte el stock de una sola, como los neumáticos.
  // Cada grupo cuenta lo que se vería al tocarlo, así que cambiar de almacén
  // suelta la familia, y cambiar de familia suelta la subfamilia.
  const enElAlmacen = almacen === null ? buscados : deAlmacen(almacen)
  const nombresDeFamilia = new Map<string, string>()
  for (const m of todos) if (m.familiaId && m.categoria) nombresDeFamilia.set(m.familiaId, m.categoria)
  const pedidaFamilia = typeof params.familia === 'string' ? params.familia : ''
  const familia = nombresDeFamilia.has(pedidaFamilia) ? pedidaFamilia : null
  const deFamilia = (id: string) => enElAlmacen.filter((m) => m.familiaId === id)
  const familias = [...nombresDeFamilia]
    .map(([id, nombre]) => ({ id, nombre, materiales: deFamilia(id) }))
    // La elegida se queda aunque la búsqueda la deje vacía: si no, ninguna pastilla saldría encendida.
    .filter((f) => f.materiales.length > 0 || f.id === familia)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  const enLaFamilia = familia === null ? enElAlmacen : deFamilia(familia)
  const nombresDeSubfamilia = new Map<string, string>()
  for (const m of todos)
    if (familia !== null && m.familiaId === familia && m.subfamiliaId && m.subfamilia) nombresDeSubfamilia.set(m.subfamiliaId, m.subfamilia)
  const pedidaSub = typeof params.sub === 'string' ? params.sub : ''
  const sub = familia !== null && (pedidaSub === SIN_SUBFAMILIA || nombresDeSubfamilia.has(pedidaSub)) ? pedidaSub : null
  const deSubfamilia = (id: string) =>
    enLaFamilia.filter((m) => (id === SIN_SUBFAMILIA ? m.subfamiliaId === null : m.subfamiliaId === id))
  const subfamilias = [...nombresDeSubfamilia]
    .map(([id, nombre]) => ({ id, nombre, materiales: deSubfamilia(id) }))
    .filter((f) => f.materiales.length > 0 || f.id === sub)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const sinSubfamilia = deSubfamilia(SIN_SUBFAMILIA)

  const mostrados = sub === null ? enLaFamilia : deSubfamilia(sub)
  const grupos = [...ORDEN_ALMACENES, POR_CLASIFICAR as typeof POR_CLASIFICAR]
    .filter((a) => almacen === null || a === almacen)
    .map((a) => ({
      almacen: a,
      materiales: mostrados.filter((m) => (a === POR_CLASIFICAR ? m.almacen === null : m.almacen === a)),
    }))
    .filter((g) => g.materiales.length > 0)
  // Lo buscado que es el nombre de una subfamilia lleva a toda ella: la
  // subfamilia está dentro de su familia, y «neumáticos» no dice que es de
  // SISTEMA DE SUSPENSION.
  const todosLosAtajos = q
    ? [...new Map(todos.filter((m) => m.familiaId && m.subfamiliaId && m.subfamilia).map((m) => [m.subfamiliaId as string, m])).values()]
        .filter((m) => m.subfamiliaId !== sub && calzan(m.subfamilia as string) > 0)
        .map((m) => ({
          familiaId: m.familiaId as string,
          subfamiliaId: m.subfamiliaId as string,
          subfamilia: m.subfamilia as string,
          familia: m.categoria ?? '',
          conStock: conStock(todos.filter((x) => x.subfamiliaId === m.subfamiliaId)),
          calzan: calzan(m.subfamilia as string),
        }))
        .sort(
          (a, b) =>
            b.calzan - a.calzan || a.subfamilia.localeCompare(b.subfamilia, 'es') || a.familia.localeCompare(b.familia, 'es'),
        )
    : []
  // Cuatro en el monitor y dos en el teléfono: más, y la lista quedaba bajo el borde.
  const atajos = todosLosAtajos.slice(0, 4)
  const sinClaves = (...claves: string[]) => Object.fromEntries(Object.entries(params).filter(([k]) => !claves.includes(k)))
  const opcionesDeAlmacen = [
    { valor: null, etiqueta: `Todos (${conStock(buscados)})` },
    ...ORDEN_ALMACENES.map((a) => ({ valor: a, etiqueta: `${ALMACENES[a].etiqueta} (${conStock(deAlmacen(a))})` })),
    ...(deAlmacen(POR_CLASIFICAR).length > 0 ? [{ valor: POR_CLASIFICAR, etiqueta: `Por clasificar (${conStock(deAlmacen(POR_CLASIFICAR))})` }] : []),
  ]
  const opcionesDeFamilia = [
    { valor: null, etiqueta: `Todas las familias (${conStock(enElAlmacen)})` },
    ...familias.map((f) => ({ valor: f.id, etiqueta: `${f.nombre} (${conStock(f.materiales)})` })),
  ]
  const opcionesDeSubfamilia = [
    { valor: null, etiqueta: `Toda la familia (${conStock(enLaFamilia)})` },
    ...subfamilias.map((f) => ({ valor: f.id, etiqueta: `${f.nombre} (${conStock(f.materiales)})` })),
    ...(sinSubfamilia.length > 0 || sub === SIN_SUBFAMILIA
      ? [{ valor: SIN_SUBFAMILIA, etiqueta: `Sin subfamilia (${conStock(sinSubfamilia)})` }]
      : []),
  ]
  const sinFamilia = new URLSearchParams(
    Object.entries(sinClaves('familia', 'sub')).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])),
  ).toString()
  // Conserva el almacén y lo buscado, como la pastilla «Todas las familias».
  const enlaceSinFamilia = `/almacen/stock${sinFamilia ? `?${sinFamilia}` : ''}`
  const filtrado = familia !== null
  const nombreDelFiltro =
    familia === null
      ? ''
      : sub === null
        ? nombresDeFamilia.get(familia)
        : sub === SIN_SUBFAMILIA
          ? `${nombresDeFamilia.get(familia)} sin subfamilia`
          : `${nombresDeFamilia.get(familia)} › ${nombresDeSubfamilia.get(sub)}`

  return (
    <>
      <EncabezadoPagina
        titulo="Stock en almacén"
        ayuda="Cuánto hay de cada material en los cuatro almacenes, tal como lo reporta Almacén en su kardex. «Libre» es lo que se puede usar para un pedido nuevo. Lo demás sigue en el almacén pero está separado para un código interno (o PLANTA): lo que Almacén separó para un requerimiento abierto y todavía no entregó, lo que llegó de su compra, y los accesorios que entraron para una unidad. Se filtra por familia (la del catálogo, como CONSUMIBLES E INSUMOS) y, dentro de ella, por subfamilia (PERNERIA, PINTURA, NEUMATICO…); «Sin subfamilia» es lo que Almacén todavía no clasificó. Lo ven Almacén, Supervisión, Requerimientos y Administración, sin precios."
        // Quien pide vuelve a sus requerimientos desde las migas; las demás no
        // llevan enlace y no se muestran.
        migas={[
          abreKardex ? { titulo: 'Almacén' } : pide ? { titulo: 'Requerimientos', ruta: '/requerimientos' } : { titulo: 'Supervisión' },
          { titulo: 'Stock en almacén' },
        ]}
        acciones={
          abreKardex && (
            <EnlaceBoton href="/almacen/kardex" variante="secundario">
              Abrir el kardex
            </EnlaceBoton>
          )
        }
      />

      {/* 20 px entre los filtros y lo que muestran, como entre bloques (la escala de la skill diseno). */}
      <div className="space-y-5">
      {prestado === null && (
        <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso" data-sin-prestado>
          No se pudo leer lo prestado entre códigos: lo separado de cada código no dice lo que le deben. Vuelve a cargar la pantalla.
        </p>
      )}
      <div className="space-y-3">
        <BuscadorSimple ruta="/almacen/stock" etiqueta="Buscar en el stock" marcador="Material, familia, código interno o RQ" />
        {atajos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" data-atajos-subfamilia="">
            <p className="text-sm text-texto-suave">Toda la subfamilia:</p>
            {atajos.map((a, i) => (
              // El nombre parte en dos renglones si no cabe: en 390 la familia
              // larga corría la página de costado (auditoría de diseño).
              <EnlaceBoton
                key={a.subfamiliaId}
                href={`/almacen/stock?familia=${a.familiaId}&sub=${a.subfamiliaId}`}
                variante="contorno"
                tamano="sm"
                className={cn('h-auto min-h-11 max-w-full py-1.5 text-left whitespace-normal sm:min-h-8', i >= 2 && 'hidden sm:inline-flex')}
              >
                <span>
                  {a.subfamilia} ({a.conStock}) <span className="font-normal text-texto-suave">· {a.familia}</span>
                </span>
              </EnlaceBoton>
            ))}
            {todosLosAtajos.length > 2 && (
              <p className={cn('text-sm text-texto-suave', todosLosAtajos.length <= 4 && 'sm:hidden')}>
                y <span className="sm:hidden">{todosLosAtajos.length - 2}</span>
                <span className="hidden sm:inline">{todosLosAtajos.length - 4}</span> más: escribe el nombre entero o elige la familia.
              </p>
            )}
          </div>
        )}
        <GrupoDeFiltro rotulo="Almacén" opciones={opcionesDeAlmacen.length}>
          <PastillaFiltro
            ruta="/almacen/stock"
            clave="almacen"
            params={sinClaves('familia', 'sub')}
            activo={almacen}
            etiqueta="Qué almacén mostrar"
            opciones={opcionesDeAlmacen}
          />
        </GrupoDeFiltro>
        {familias.length > 0 && (
          <GrupoDeFiltro rotulo="Familia" opciones={opcionesDeFamilia.length}>
            <PastillaFiltro
              ruta="/almacen/stock"
              clave="familia"
              params={sinClaves('sub')}
              activo={familia}
              etiqueta="Qué familia mostrar"
              opciones={opcionesDeFamilia}
            />
          </GrupoDeFiltro>
        )}
        {familia !== null && (subfamilias.length > 0 || sub !== null) && (
          <GrupoDeFiltro rotulo="Subfamilia" opciones={opcionesDeSubfamilia.length}>
            <PastillaFiltro
              ruta="/almacen/stock"
              clave="sub"
              params={params}
              activo={sub}
              etiqueta="Qué subfamilia mostrar"
              opciones={opcionesDeSubfamilia}
            />
          </GrupoDeFiltro>
        )}
        <p className="text-xs text-texto-suave">Entre paréntesis, cuántos materiales tienen stock.</p>
      </div>

      {grupos.length === 0 ? (
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo={
              q
                ? `Nada con «${q}»${filtrado ? ` en ${nombreDelFiltro}` : ''}`
                : filtrado
                  ? `Nada en ${nombreDelFiltro}`
                  : 'Almacén todavía no tiene materiales en su kardex'
            }
            descripcion={
              q
                ? `Prueba con otra palabra, con el código del material o con el código interno.${pide ? ' Si Almacén no lo tiene, pídelo con un requerimiento.' : ''}`
                : filtrado
                  ? 'Elige otra familia.'
                  : 'Aparecen aquí apenas Almacén registra su primer ingreso o su conteo.'
            }
            accion={
              filtrado && (
                <EnlaceBoton href={enlaceSinFamilia} variante="contorno">
                  {q ? 'Buscar en todas las familias' : 'Ver todas las familias'}
                </EnlaceBoton>
              )
            }
          />
        </Tarjeta>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <Tarjeta key={g.almacen} className="overflow-hidden" data-almacen={g.almacen}>
              <TarjetaCabecera
                titulo={g.almacen === POR_CLASIFICAR ? 'Por clasificar' : ALMACENES[g.almacen].etiqueta}
                ayuda={
                  g.almacen === POR_CLASIFICAR
                    ? 'Entraron sin almacén asignado: Almacén todavía no los ordena en uno de los cuatro.'
                    : ALMACENES[g.almacen].descripcion
                }
              />
              <TablaDeStock materiales={g.materiales} />
            </Tarjeta>
          ))}
        </div>
      )}
      </div>
    </>
  )
}

/**
 * El rótulo de un grupo de pastillas en el monitor. En el teléfono, el grupo de
 * cinco o más es una lista desplegable que ya trae el suyo; el de menos sigue en
 * pastillas y lo lleva también ahí.
 */
function GrupoDeFiltro({ rotulo, opciones, children }: { rotulo: string; opciones: number; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className={cn('text-xs font-medium text-texto-suave', opciones >= PASTILLAS_PARA_LISTA && 'hidden sm:block')} aria-hidden="true">
        {rotulo}
      </p>
      {children}
    </div>
  )
}

/** Primero lo que tiene algo libre; después lo que ya es todo de algún código; al final lo que se acabó, que también se quiere saber. */
function TablaDeStock({ materiales }: { materiales: MaterialClasificado[] }) {
  const orden = [
    ...materiales.filter((m) => m.libre > 0),
    ...materiales.filter((m) => m.libre <= 0 && m.existencia > 0),
    ...materiales.filter((m) => m.libre <= 0 && m.existencia <= 0),
  ]
  return (
    <Tabla>
      <TablaCabecera>
        <tr>
          <TH>Material</TH>
          <TH className="text-right">Libre</TH>
          {/* En el teléfono, lo separado va debajo del material: tres columnas no caben. */}
          <TH className="hidden sm:table-cell">Separado para</TH>
        </tr>
      </TablaCabecera>
      <tbody>
        {orden.length === 0 ? (
          <SinDatos titulo="Nada en este almacén" />
        ) : (
          orden.map((m) => <FilaDeStock key={m.material_id} material={m} />)
        )}
      </tbody>
    </Tabla>
  )
}

function FilaDeStock({ material: m }: { material: MaterialClasificado }) {
  const bajoMinimo = m.stock_minimo !== null && m.existencia < m.stock_minimo
  const ocupado = m.separado > 0 || m.reservado_ot > 0
  // Lo prestado se dice junto a su dueño aunque ya no tenga nada separado.
  const conLista = ocupado || m.prestado.length > 0
  return (
    <TR data-material={m.codigo} data-subfamilia={m.subfamilia ?? ''}>
      <TD className="align-top">
        <p className="font-medium text-texto">{m.descripcion}</p>
        <p className="text-xs text-texto-suave">
          <span className="tabular">{m.codigo}</span>
          {m.categoria && ` · ${m.categoria}`}
          {m.subfamilia && ` › ${m.subfamilia}`}
        </p>
        {conLista && <SeparadoPara material={m} prestado={m.prestado} className="mt-1.5 sm:hidden" />}
      </TD>
      <TD className="text-right align-top whitespace-nowrap" data-libre={m.libre}>
        {m.existencia <= 0 ? (
          <Insignia tono="peligro">Sin stock</Insignia>
        ) : m.libre > 0 ? (
          <p className="tabular font-semibold text-texto">
            {cantidad(m.libre)} <span className="font-normal text-texto-suave">{m.unidad}</span>
          </p>
        ) : (
          // Un accesorio que entró para su unidad no tiene nada libre, y es lo normal.
          <Insignia tono="neutro">Nada libre</Insignia>
        )}
        {m.existencia > 0 && ocupado && (
          <p className="tabular mt-0.5 text-xs text-texto-suave">
            de {cantidad(m.existencia)} {m.unidad} en almacén
          </p>
        )}
        {/* En su propia línea: pegado al de arriba, la celda no se partía y en el
            teléfono cortaba la cifra de toda la columna (auditoría del 27/10/2026). */}
        {m.existencia > 0 && ocupado && (
          <p className="tabular text-xs text-texto-suave">
            {porcentaje(parteDe(m.separado + m.reservado_ot, m.existencia))} separado
          </p>
        )}
        {bajoMinimo && m.existencia > 0 && (
          <div className="mt-1">
            <Insignia tono="aviso">Bajo el mínimo de {cantidad(m.stock_minimo)}</Insignia>
          </div>
        )}
      </TD>
      <TD className="hidden align-top text-xs sm:table-cell">
        {conLista ? <SeparadoPara material={m} prestado={m.prestado} /> : <span className="text-texto-suave">—</span>}
      </TD>
    </TR>
  )
}
