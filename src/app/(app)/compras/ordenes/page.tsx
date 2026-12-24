import { FileDown, FolderOpen } from 'lucide-react'
import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Boton } from '@/components/ui/boton'
import { Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { FiltrosPlegables } from '@/components/ui/filtros-plegables'
import { ConAvisos } from '@/app/(app)/requerimientos/atencion/avisos'
import { Recorrido } from '@/components/ui/recorrido'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { HistorialDeCorrecciones } from '@/components/correcciones/historial'
import { correccionesDe, type CorreccionVista } from '@/lib/datos/correcciones'
import { catalogoDePlanta } from '@/lib/datos/atencion-materiales'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { comprasIncompletas, loQueNoLlego, type NoLlego } from '@/lib/datos/compras-incompletas'
import { insumosDeLasCompras } from '@/lib/datos/compras-a-medias'
import { devolucionesPorReponer } from '@/lib/datos/kardex'
import { cargarOrdenesCompra, preciosAnterioresDeCompras, type OrdenCompraListada, type PrecioAnterior } from '@/lib/datos/logistica'
import { plazosDeCompras } from '@/lib/datos/plazos-compras'
import { recorridoDeOrdenesCompra } from '@/lib/datos/recorrido'
import { compraConUnidadPorConfirmar } from '@/lib/datos/reglas-entre-areas'
import { proveedoresParaCompra } from '@/lib/datos/proveedores'
import { conSuProveedor } from '@/lib/datos/proveedores-de-materiales'
import { ocParaDetector } from '@/lib/dominio/adquisiciones'
import type { MaterialDeLaCompra } from '@/lib/dominio/compra-a-medias'
import { cierreDeLaCompra, ORIGEN_COMPRA, puedeIrARecojo, sigueObservada, situacionCompra, validacionDeHoy, type Cierre } from '@/lib/dominio/logistica'
import type { PlazoDeCompra } from '@/lib/dominio/plazos'
import { correccionDeLaFecha, describirRecorridoDeLaOrdenDeCompra, type PasoDelRecorrido } from '@/lib/dominio/recorrido'
import { comprobantePedido, compraConPdf, condicionDePago } from '@/lib/dominio/proveedores'
import { compraEnFiltros, esCompraDeOficina, filtrosEnPalabras, leerFiltrosDeCompras, TOPE_DE_LA_LISTA_DE_OC } from '@/lib/dominio/filtros-de-compras'
import { cerradasAlFinal, compraSoloDeRqa, estaCerrada, filtroDeOrdenes, filtroDeOrdenesEnPalabras, opcionesDeOrdenes, ordenDeCompraParaFiltrar, pasaElFiltro, type FiltroDeOrdenes } from '@/lib/dominio/filtros-de-ordenes'
import { fecha, hoyLima, moneda } from '@/lib/format'
import { compraComoLogistica, exigirPermiso, puede } from '@/lib/sesion'
import { pasosSinEsperar, type PasoSinEsperar } from '@/lib/datos/reglas-entre-areas'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { cn } from '@/lib/utils'

import { EsperanReposicion } from '../../almacen/kardex/devolucion-proveedor'

import { InsigniaDelPlazo, PlazoDeLaCompra, UltimoMotivo } from '../plazo'
import { SeguimientoDeLaCompra } from '../seguimiento'
import { VerTodas } from '../ver-todas'
import { YaNoLlegan } from '../ya-no-llega'

import { ComprasAMedias } from './a-medias'
import { AccionesCompra } from './acciones-compra'
import { InsigniaDePrecios, PreciosDeAntes } from './precios-de-antes'
import { NuevaCompraDirecta } from './formulario-directa'
import { LoQueFalta } from './lo-que-falta'
import { RecibidaSinEntrega } from './recibida-sin-entrega'
import { AvisoDelMaterialNuevo, NuevoMaterialDeCompra } from './nuevo-material'
import { catalogosDeMateriales } from '@/lib/datos/materiales'

export const metadata = { title: 'Órdenes de compra' }

function divisa(codigo: string) {
  return codigo === 'USD' ? 'USD' : 'PEN'
}


export default async function PaginaOrdenesCompra({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const perfil = await exigirPermiso(['compras.crear', 'compras.ver'])
  // Emite la OC directa y lleva todas las OC quien compra como Logística. Administración
  // tiene `compras.crear` solo para la OC de su RQA: aquí lleva esa y mira las demás.
  const emite = compraComoLogistica(perfil)
  const llevaSuRqa = !emite && puede(perfil, 'compras.crear')
  const verAdquisiciones = puede(perfil, 'adquisiciones.ver')
  const [compras, proveedores, materiales, codigos, catalogoDeAlta, porReponer, incompletas] = await Promise.all([
    cargarOrdenesCompra(),
    // Logística elige de su padrón (decisión D6); ADMIN, de todos.
    emite ? proveedoresParaCompra(perfil.rol.codigo === 'ADMIN' ? undefined : 'logistica') : Promise.resolve([]),
    // Con la regla 20 avisando, también lo que tiene la unidad por confirmar (entrega 4).
    emite ? conSuProveedor(compraConUnidadPorConfirmar().then((conUnidadPorConfirmar) => catalogoDePlanta({ conUnidadPorConfirmar }))) : Promise.resolve([]),
    emite ? codigosParaElegir() : Promise.resolve(null),
    // Las categorías y unidades para dar de alta el material que no está en el catálogo.
    emite
      ? catalogosDeMateriales().catch((e: unknown) => {
          console.error('Órdenes de compra: no se pudieron leer las categorías y unidades para dar de alta un material.', e)
          return 'fallo' as const
        })
      : Promise.resolve(null),
    // Lo que Almacén devolvió al proveedor y espera reposición: Logística dice si ya no viene.
    puede(perfil, ['compras.crear', 'almacen.ver']) ? devolucionesPorReponer() : Promise.resolve([]),
    // Lo que falta de las que llegaron incompletas: Logística dice lo que ya no viene.
    emite ? comprasIncompletas() : Promise.resolve([]),
  ])
  // Sin categorías ni unidades no hay alta: se dice, en vez de que el botón desaparezca.
  const altaDeMaterial = catalogoDeAlta && catalogoDeAlta !== 'fallo' ? catalogoDeAlta : null
  const monedaDe = new Map(compras.map((c) => [c.id, c.moneda]))
  const [correcciones, plazos, recorridos, params, sinEntrega, noLlegan, aMedias] = await Promise.all([
    correccionesDe('ORDEN_COMPRA', compras.map((c) => c.id), (id) => monedaDe.get(id) ?? null),
    // Cada OC contra la fecha que prometió el proveedor. Si la base no contesta,
    // la lista sale igual, sin plazos, y lo dice arriba.
    plazosDeCompras(compras.map((c) => c.id)).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    // Quién tiene cada OC, y el motivo y la fecha que anotó Logística (Plan 4.2).
    // Sin respuesta, cada fila lo dice en su recorrido.
    recorridoDeOrdenesCompra(compras.map((c) => c.id)).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    searchParams,
    // Lo que Almacén recibió sin la entrega marcada y Logística no revisó (regla 18).
    pasosSinEsperar(REGLAS_DE_COMPRAS.recibirSinEntrega),
    // Lo que Logística ya cerró. Sin respuesta, la lista sale igual y lo dice arriba.
    loQueNoLlego(compras.map((c) => c.id)).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    // Las que compran menos de lo que piden sus requerimientos, para quien puede comprar lo demás.
    emite || llevaSuRqa
      ? insumosDeLasCompras(compras.flatMap((c) => (c.requerimientos.length > 0 ? [c.id] : [])), true).catch((e: unknown) => {
          console.error(e)
          return null
        })
      : Promise.resolve(new Map<string, MaterialDeLaCompra[]>()),
  ])
  const esperan = new Set(porReponer.map((d) => d.orden_compra_id))
  // De oficina o de planta, la búsqueda, crédito o contado y las fechas (pedidos 22 y 26 de
  // Administración): el reporte de abajo lee los mismos, para que diga lo mismo que la lista.
  const filtros = leerFiltrosDeCompras((clave) => {
    const v = params[clave]
    return Array.isArray(v) ? v[0] : v
  })
  const delApartado = filtros.de ? compras.filter((c) => (filtros.de === 'oficina') === esCompraDeOficina(c)) : compras
  const filtradas = delApartado.filter((c) => compraEnFiltros(c, filtros))
  const deOficina = compras.filter(esCompraDeOficina).length
  const buscando = Boolean(filtros.q || filtros.pago || filtros.desde || filtros.hasta)
  // Quién tiene cada orden y qué le falta. Lo que la base no contestó no se ofrece: contaría cero.
  const cierreDe = (c: OrdenCompraListada) => cierreDeLaCompra(noLlegan?.get(c.id) ?? [], c.lineas)
  const paraFiltrar = (c: OrdenCompraListada) =>
    ordenDeCompraParaFiltrar(c, { plazo: plazos?.get(c.id), recorrido: recorridos?.get(c.id), observada: sigueObservada(c, Boolean(plazos?.get(c.id)?.completa_en)), cierre: cierreDe(c) })
  const sinDatos: FiltroDeOrdenes[] = [...(recorridos ? [] : ['logistica' as const]), ...(plazos ? [] : ['atrasadas' as const, 'observadas' as const])]
  const ver = filtroDeOrdenes(params.ver, sinDatos)
  const porEstado = opcionesDeOrdenes(filtradas.map(paraFiltrar), ver, sinDatos)
  // Las atrasadas, de la que más días lleva a la que menos; en «Todas», las que ya no siguen, al final.
  const elegidas = filtradas.filter((c) => pasaElFiltro(paraFiltrar(c), ver))
  const visibles =
    ver === 'atrasadas'
      ? elegidas.sort((a, b) => (plazos?.get(b.id)?.dias_atraso ?? 0) - (plazos?.get(a.id)?.dias_atraso ?? 0))
      : cerradasAlFinal(elegidas, (c) => estaCerrada(paraFiltrar(c)))
  // Con una búsqueda, un apartado o un filtro, solo las que están en esa lista.
  const recorta = buscando || Boolean(filtros.de) || ver !== null
  const seVe = new Set(visibles.map((c) => c.id))
  const porCerrar = (incompletas ?? []).filter((f) => !recorta || seVe.has(f.compraId))
  const esperanElResto = new Set(porCerrar.map((f) => f.compraId))
  // Cada insumo de lo que se ve contra su última compra (pedido 28). Sin respuesta,
  // la lista sale igual y cada fila lo dice bajo su número.
  const precios = await preciosAnterioresDeCompras(visibles.map((c) => c.id)).catch((e: unknown) => {
    console.error(e)
    return null
  })
  const titulo = filtros.de === 'oficina' ? 'Órdenes de compra de oficina' : filtros.de === 'planta' ? 'Órdenes de compra de planta' : 'Órdenes de compra'
  const sinBusqueda = new URLSearchParams(
    Object.entries({ de: filtros.de, ver }).flatMap(([k, v]) => (v ? [[k, v]] : [])),
  ).toString()
  const enPalabras = [...filtrosEnPalabras({ ...filtros, de: null }), ...(ver ? [filtroDeOrdenesEnPalabras(ver)] : [])]
  // El apartado vacío no lleva filtros: no hay qué filtrar. Con uno puesto sí, para poder quitarlo.
  const conFiltros = delApartado.length > 0 || buscando || ver !== null

  return (
    <>
      <EncabezadoPagina
        titulo={titulo}
        ayuda="Todas las órdenes, con su número OC-…-MW: las que nacen de un requerimiento y las directas para el almacén, cada una con su código interno. Aquí se ve si esperan a Gerencia, si el conductor ya las recogió y si falta el comprobante. Las rechazadas y las anuladas van al final. La búsqueda mira el número, la referencia, el proveedor, su RUC, el código interno, el área y el RQ."
        migas={[{ titulo: 'Compras' }, filtros.de ? { titulo: 'Órdenes de compra', ruta: '/compras/ordenes' } : { titulo: 'Órdenes de compra' }, ...(filtros.de ? [{ titulo: filtros.de === 'oficina' ? 'De oficina' : 'De planta' }] : [])]}
        acciones={
          emite && (
            <>
              <NuevaCompraDirecta
                proveedores={proveedores}
                materiales={materiales}
                codigos={codigos}
                puedeRegistrarProveedor={puede(perfil, 'proveedores.editar')}
                altaDeMaterial={altaDeMaterial}
              />
              {altaDeMaterial && <NuevoMaterialDeCompra catalogos={altaDeMaterial} />}
            </>
          )
        }
        estado={
          emite && (
            <>
              <AvisoDelMaterialNuevo />
              {catalogoDeAlta === 'fallo' && (
                <p role="status" className="text-sm text-aviso">
                  No se pudieron leer las categorías y unidades para dar de alta un material: recarga la pantalla.
                </p>
              )}
            </>
          )
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="La orden del aviso no está en lo que se ve aquí: puede estar en otra página o en otro filtro. Búscala por su número." />

      {compras.length >= TOPE_DE_LA_LISTA_DE_OC && (
        <p role="status" className="mb-5 text-sm text-aviso">
          La lista, la búsqueda y el reporte miran las {TOPE_DE_LA_LISTA_DE_OC} órdenes de compra más nuevas: una de antes no sale aquí.
        </p>
      )}

      {incompletas === null && (
        <p role="status" className="mb-5 text-sm text-aviso">
          No se pudo leer lo que falta de las compras que llegaron incompletas: recarga la pantalla.
        </p>
      )}

      {noLlegan === null && (
        <p role="status" className="mb-5 text-sm text-aviso">
          No se pudo leer lo que ya no llega de las compras: las que Logística cerró pueden salir como observadas. Recarga la pantalla.
        </p>
      )}

      {aMedias === null && (
        <p role="status" className="mb-5 text-sm text-aviso">
          No se pudo leer qué órdenes compran menos de lo que piden sus requerimientos: recarga la pantalla.
        </p>
      )}

      {/* El aviso va fuera de la tarjeta: cerrado el último material, la tarjeta se va y el aviso se queda. */}
      {emite && (
        <ConAvisos>
          {porCerrar.length > 0 && (
            <Tarjeta id="incompletas" className="mb-5 scroll-mt-20">
              <TarjetaCabecera
                titulo={`Llegaron incompletas · ${esperanElResto.size === 1 ? '1 espera el resto' : `${esperanElResto.size} esperan el resto`}`}
                ayuda="Cuando llegue, Almacén lo recibe en su Control de compras contra la misma OC. Si el proveedor ya no lo trae, dilo aquí: la OC deja de esperarlo y le llega el aviso a quien lo pidió."
              />
              <TarjetaCuerpo>
                <LoQueFalta faltantes={porCerrar} puedeDejar={emite} />
              </TarjetaCuerpo>
            </Tarjeta>
          )}
        </ConAvisos>
      )}

      {porReponer.length > 0 && (
        <Tarjeta id="por-reponer" className="mb-5 scroll-mt-20">
          <TarjetaCabecera
            titulo={`Devuelto al proveedor · ${porReponer.length === 1 ? '1 espera reposición' : `${porReponer.length} esperan reposición`}`}
            ayuda="Almacén devolvió lo que llegó malo y el proveedor dijo que lo repone. Si ya no viene, dilo: lo que falta vuelve a la lista para comprarlo en otra OC."
          />
          <TarjetaCuerpo>
            <EsperanReposicion devoluciones={porReponer} puedeRecibir={false} puedeDejar={emite} />
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {compras.length > 0 && (
        <div className="mb-5 space-y-3" data-buscador-oc>
          {/* Dos apartados (pedido 22): las de oficina —un área o un RQA— y las de planta. */}
          <PastillaFiltro
            ruta="/compras/ordenes"
            clave="de"
            params={params}
            activo={filtros.de}
            etiqueta="De oficina o de planta"
            opciones={[
              { valor: null, etiqueta: `Todas (${compras.length})` },
              { valor: 'planta', etiqueta: `De planta (${compras.length - deOficina})` },
              { valor: 'oficina', etiqueta: `De oficina (${deOficina})` },
            ]}
          />
          <BuscadorSimple
            ruta="/compras/ordenes"
            etiqueta="Buscar una orden de compra"
            marcador="N.º, proveedor, código o RQ"
          />
          {conFiltros && (
            <>
              {porEstado.length > 1 && (
                <PastillaFiltro ruta="/compras/ordenes" clave="ver" params={params} activo={ver} etiqueta="Quién la tiene o qué le falta" opciones={porEstado} />
              )}
              {/* Lo que se toca poco, plegado en el teléfono: la primera orden empezaba en la segunda pantalla. */}
              <FiltrosPlegables
                activos={(filtros.pago ? 1 : 0) + (filtros.desde || filtros.hasta ? 1 : 0)}
                etiqueta="Pago, fechas y reporte"
                data-filtrar-oc
              >
                <div className="flex flex-wrap items-end gap-3">
                  <PastillaFiltro
                    ruta="/compras/ordenes"
                    clave="pago"
                    params={params}
                    activo={filtros.pago}
                    etiqueta="Crédito o contado"
                    opciones={[
                      { valor: null, etiqueta: 'Crédito y contado' },
                      { valor: 'contado', etiqueta: 'Al contado' },
                      { valor: 'credito', etiqueta: 'A crédito' },
                    ]}
                  />
                  {/* Desde y hasta qué día se emitió: un formulario GET que conserva lo demás. */}
                  <form action="/compras/ordenes" method="get" className="flex flex-wrap items-end gap-2" data-fechas-oc>
                    {Object.entries({ de: filtros.de, q: filtros.q, pago: filtros.pago, ver }).map(([k, v]) =>
                      v ? <input key={k} type="hidden" name={k} value={v} /> : null,
                    )}
                    <label className="space-y-1 text-xs text-texto-suave">
                      <span className="block">Emitida desde</span>
                      <Entrada type="date" name="desde" defaultValue={filtros.desde ?? ''} min="2000-01-01" max="2100-12-31" className="w-auto" />
                    </label>
                    <label className="space-y-1 text-xs text-texto-suave">
                      <span className="block">hasta</span>
                      <Entrada type="date" name="hasta" defaultValue={filtros.hasta ?? ''} min="2000-01-01" max="2100-12-31" className="w-auto" />
                    </label>
                    <Boton type="submit" variante="contorno">
                      Ver esas fechas
                    </Boton>
                  </form>
                </div>
                <ReportePorPeriodo
                  ruta="/compras/ordenes/reporte"
                  hoy={hoyLima()}
                  conWord
                  filtros={Object.fromEntries(
                    Object.entries({ de: filtros.de, q: filtros.q, pago: filtros.pago, desde: filtros.desde, hasta: filtros.hasta, ver }).flatMap(([k, v]) =>
                      v ? [[k, v]] : [],
                    ),
                  )}
                  // El apartado ya lo dice «que»; las fechas de arriba recortan el periodo que se elija.
                  detalle={enPalabras.join(', ') || null}
                  que={
                    filtros.de === 'oficina'
                      ? 'las órdenes de compra de oficina emitidas'
                      : filtros.de === 'planta'
                        ? 'las órdenes de compra de planta emitidas'
                        : 'las órdenes de compra emitidas'
                  }
                />
              </FiltrosPlegables>
            </>
          )}
          {buscando && (
            <p className="text-sm text-texto-suave" data-busqueda-oc>
              {visibles.length === 1 ? '1 orden' : `${visibles.length} órdenes`}: {enPalabras.join(', ')}.{' '}
              <Link
                href={sinBusqueda ? `/compras/ordenes?${sinBusqueda}` : '/compras/ordenes'}
                className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0"
              >
                Quitar la búsqueda
              </Link>
            </p>
          )}
        </div>
      )}

      {plazos === null && (
        <p role="status" className="mb-3 text-sm text-aviso">
          No se pudo leer el plazo de las órdenes: la lista sale sin sus fechas
          {params.ver === 'atrasadas' || params.ver === 'observadas'
            ? `, y el filtro «${params.ver === 'atrasadas' ? 'Atrasadas' : 'Observadas por Almacén'}» no está disponible: se ven todas`
            : ''}. Recarga la página; si continúa, avisa al
          administrador.
        </p>
      )}
      {recorridos === null && params.ver === 'logistica' && (
        <p role="status" className="mb-3 text-sm text-aviso">
          No se pudo leer quién tiene cada orden: el filtro «Las tiene Logística» no está disponible y se ven todas. Recarga la página.
        </p>
      )}

      {/* Lo que dijo la ventana del motivo o de la fecha va arriba: con «Atrasadas», corregir la fecha saca la fila de la lista. */}
      <ConAvisos>
      {/* En el teléfono cada orden es una ficha y sus botones van en un renglón
          (entrega 4 del plan de orden y diseño); en el monitor la columna de
          acciones tiene su ancho y ya no los apila uno bajo otro. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              {/* Su ancho: con los botones en un renglón, la columna de acciones
                  se comía la de la orden y cada fila crecía un 21 %. Desde 1280 px
                  «Para» y «Comprobante» salen de esta celda, y lo que sobra va a
                  los botones: con el plazo (#209) una OC lleva hasta cinco. */}
              <TH className="md:w-1/4 xl:w-1/6">Orden</TH>
              {/* «Para» espera a 1 280 px: entre 768 y 1 279 la tabla se deslizaba de costado y tapaba los botones. */}
              <TH className="hidden xl:table-cell">Para</TH>
              {/* Por debajo de 768 px cada OC es una ficha (`apilada`): el monto, en qué va y el plazo viajan bajo el número, y el recorrido abierto y los botones van a lo ancho. Con sus columnas la tabla medía 461 px en una pantalla de 390, y el recorrido quedaba en una columna de 150 px. */}
              {/* El total, con el IGV si es con factura: es lo que cobra el proveedor y lo que Logística compara con su factura o su boleta (lo pidió el 2026-12-04). */}
              <TH className="hidden text-right md:table-cell">Monto total</TH>
              <TH className="hidden md:table-cell">En qué va</TH>
              {/* «Comprobante» también espera a 1 280 px: entre 768 y 1 279 la columna «Orden» quedaba de 83 px y partía el proveedor palabra por palabra. Su dato va bajo el número. */}
              <TH className="hidden xl:table-cell">Comprobante</TH>
              {/* Con `relative`, el rótulo oculto queda dentro de la tabla que se desliza y no ensancha la página en el teléfono. El ancho, solo para quien tiene los botones: a quien consulta le queda «PDF». */}
              <TH className={cn('relative text-right', (emite || (llevaSuRqa && visibles.some(esDeUnRqa))) && 'md:w-80 xl:w-[28rem]')}>
                <span className="sr-only">Acciones</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {compras.length > 0 && filtradas.length === 0 ? (
              <SinDatos
                titulo={buscando ? 'Ninguna orden de compra con esa búsqueda' : filtros.de === 'oficina' ? 'Todavía no hay órdenes de compra de oficina' : 'Todavía no hay órdenes de compra de planta'}
                descripcion={
                  buscando
                    ? filtros.de
                      ? `Prueba con otras palabras u otras fechas, o búscala en «Todas»: puede ser ${filtros.de === 'oficina' ? 'de planta' : 'de oficina'}.`
                      : 'Prueba con otras palabras, otras fechas, o quita el filtro de crédito o contado.'
                    : filtros.de === 'oficina'
                      ? 'Aparecen aquí las que compran para un área de oficina o un RQA de Administración.'
                      : 'Aparecen aquí las que compran para el almacén o para los RQ de planta.'
                }
                accion={
                  <Link href={buscando && sinBusqueda ? `/compras/ordenes?${sinBusqueda}` : '/compras/ordenes'} className="font-medium text-acento hover:underline">
                    {buscando ? 'Quitar la búsqueda' : 'Ver todas'}
                  </Link>
                }
              />
            ) : ver && compras.length > 0 && visibles.length === 0 ? (
              <SinDatos
                titulo={SIN_NINGUNA[ver].titulo}
                descripcion={SIN_NINGUNA[ver].descripcion}
                accion={<VerTodas ruta="/compras/ordenes" params={params} />}
              />
            ) : compras.length === 0 ? (
              <SinDatos
                titulo="Todavía no hay órdenes de compra"
                descripcion={
                  emite
                    ? 'Emite una directa con «Nueva OC directa», o desde Compras para atender un requerimiento.'
                    : 'Logística las emite; aparecen aquí con su número.'
                }
              />
            ) : (
              // La OC de un área la recibe el área: el plazo y su seguimiento son de Logística, no le van.
              visibles.map((c) => <FilaCompra key={c.id} compra={c} precios={precios ? (precios.get(c.id) ?? []) : null} plazo={c.area ? undefined : plazos?.get(c.id)} recorrido={recorridos ? (recorridos.get(c.id) ?? []) : null} emite={emite || (llevaSuRqa && esDeUnRqa(c))} verAdquisiciones={verAdquisiciones} correcciones={correcciones.get(c.id)} esperaReposicion={esperan.has(c.id)} recibidaSinEntrega={sinEntrega?.get(c.id)} revisa={emite} noLlego={noLlegan ? noLlegan.get(c.id) : null} aMedias={aMedias?.get(c.id)} cierre={cierreDe(c)} esperaElResto={esperanElResto.has(c.id)} />)
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
      </ConAvisos>
    </>
  )
}

/** Lo que dice la lista cuando el filtro no deja ninguna. */
const SIN_NINGUNA: Record<FiltroDeOrdenes, { titulo: string; descripcion: string }> = {
  logistica: { titulo: 'Logística no tiene ninguna orden de compra pendiente', descripcion: 'Las demás esperan a Gerencia, al conductor, a Contabilidad, a Almacén o al proveedor.' },
  observadas: { titulo: 'Ninguna orden de compra está observada por Almacén', descripcion: 'Aparece aquí la que Almacén recibió anotando que algo faltó o llegó mal.' },
  atrasadas: { titulo: 'Ninguna orden de compra está atrasada', descripcion: 'Ninguna vigente pasó la fecha que prometió el proveedor sin llegar completa.' },
  gerencia: { titulo: 'Ninguna orden de compra espera a Gerencia', descripcion: 'Todas las vigentes ya se decidieron.' },
  'sin-comprobante': { titulo: 'Todas las órdenes de compra tienen su comprobante', descripcion: 'Aparece aquí la que sigue sin su factura, o sin su boleta si es sin factura.' },
  cerradas: { titulo: 'Ninguna orden de compra rechazada ni anulada', descripcion: 'Aparecen aquí con su motivo.' },
}

const esDeUnRqa = (c: OrdenCompraListada) => compraSoloDeRqa(c.requerimientos)

function FilaCompra({
  compra: c,
  precios,
  plazo,
  recorrido,
  emite,
  verAdquisiciones,
  correcciones,
  esperaReposicion,
  recibidaSinEntrega,
  revisa,
  noLlego = [],
  aMedias,
  cierre,
  esperaElResto,
}: {
  compra: OrdenCompraListada
  /** `null`: no se pudo comparar con las compras de antes. */
  precios: PrecioAnterior[] | null
  plazo: PlazoDeCompra | undefined
  /** `null`: no se pudo leer. */
  recorrido: PasoDelRecorrido[] | null
  emite: boolean
  verAdquisiciones: boolean
  correcciones: CorreccionVista[] | undefined
  esperaReposicion: boolean
  /** Almacén la recibió sin la entrega de Logística y Logística no la revisa todavía (regla 18). */
  recibidaSinEntrega?: PasoSinEsperar
  /** Logística: da por revisada la recepción. */
  revisa: boolean
  /** Lo que Logística dijo que el proveedor ya no trae de esta OC; `null`: no se pudo leer. */
  noLlego?: NoLlego[] | null
  /** Sus materiales que compran menos de lo que piden los requerimientos, si quien mira puede comprar lo demás. */
  aMedias?: MaterialDeLaCompra[]
  /** Si con eso la OC se cerró con una parte, o sin que llegara nada. */
  cierre: Cierre
  /** Le falta una parte: sale en la tarjeta «Llegaron incompletas». */
  esperaElResto: boolean
}) {
  // Validada en el almacén, pero Almacén devolvió parte y el proveedor la repone: la tarjeta de arriba dice cuánto.
  const reposicion = esperaReposicion && (
    <a href="#por-reponer" className="rounded focus-visible:outline-2 focus-visible:outline-acento">
      <Insignia tono="aviso">Espera reposición</Insignia>
    </a>
  )
  const resto = esperaElResto && (
    <a href="#incompletas" className="rounded focus-visible:outline-2 focus-visible:outline-acento">
      <Insignia tono="aviso">Espera el resto</Insignia>
    </a>
  )
  const origen = ORIGEN_COMPRA[c.origen === 'DIRECTA' && c.requerimientos.length > 0 ? 'RQ' : c.origen]
  // Sin saber qué cerró Logística, la observada se queda observada: no se dice que llegó completa.
  const validacion = noLlego === null ? c.validacion : validacionDeHoy(c, Boolean(plazo?.completa_en), cierre)
  const situacion = situacionCompra({ ...c, validacion })
  // El día que dejó de esperar: lo último que llegó o lo último que se dijo que ya no llega, lo que haya sido después.
  const cerradaEn = cierre && noLlego ? noLlego.reduce((u, n) => (new Date(n.en) > new Date(u) ? n.en : u), plazo?.completa_en ?? noLlego[0]?.en ?? '') || null : null
  const corregida = correccionDeLaFecha(recorrido)
  // Quién la tiene ahora y hace cuántos días; abierto, cada paso y lo que anotó Logística.
  const historia = (
    <Recorrido
      pasos={recorrido ? describirRecorridoDeLaOrdenDeCompra(recorrido) : null}
      className="mt-2 rounded-[var(--radius-base)] border border-borde"
      relleno="px-2.5"
      femenino
    />
  )
  const vigente = c.aprobacion !== 'RECHAZADA' && c.aprobacion !== 'ANULADA'
  const para = [
    // La OC que junta insumos de varios RQ no tiene un código propio: lleva el de cada uno.
    c.codigo_interno ?? (c.codigos.length ? c.codigos.join(', ') : null),
    ...(c.origen === 'DIRECTA'
      ? [c.requerimientos.length ? null : c.area ? `Oficina de ${c.area}` : 'Almacén']
      : [c.codigo_interno || c.codigos.length ? null : 'Solicitud de antes de los RQ', ...c.unidades]),
    // Qué requerimiento (RQ-0001-2026…) atiende esta compra, si nació de uno.
    c.requerimientos.length ? c.requerimientos.join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const comprobante = comprobantePedido(c.con_factura)
  // La rechazada y la anulada no se atienden ni se pagan: no esperan comprobante.
  const sinCurso = c.aprobacion === 'RECHAZADA' || c.aprobacion === 'ANULADA'
  return (
    // La OC sin número se encuentra por su referencia: es lo que cita el proveedor.
    <TR id={`oc-${c.id}`} data-fila-de={c.id} data-compra={c.numero ?? c.referencia} className="scroll-mt-20 target:bg-acento-suave">
      <TD>
        <div className="flex flex-wrap items-center gap-2">
          <span className={c.numero ? 'tabular font-semibold whitespace-nowrap text-texto' : 'font-semibold text-texto'}>{c.numero ?? 'OC sin número'}</span>
          {origen && <Insignia tono={origen.tono}>{origen.etiqueta}</Insignia>}
        </div>
        {/* Lo único que distingue dos OC sin número del mismo proveedor: va primero, como en Gestión. */}
        {c.numero === null && <p className="text-xs text-texto-suave">Ref. del proveedor: {c.referencia}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
          <span className="tabular text-sm font-semibold text-texto">{moneda(c.total, divisa(c.moneda))}</span>
          <span className="text-xs text-texto-suave">total</span>
          <Insignia tono={situacion.tono}>{situacion.etiqueta}</Insignia>
          <InsigniaDelPlazo plazo={plazo} cerrada={cierre !== null} />
          {resto}
          {reposicion}
          <InsigniaDePrecios precios={precios ?? undefined} />
        </div>
        {/* Lo mismo que la columna «Comprobante», que no se ve hasta 1280 px. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 xl:hidden">
          <span className="text-xs text-texto-suave">Comprobante:</span>
          {c.tiene_factura ? (
            <Insignia tono="exito">Comprobante adjunto</Insignia>
          ) : sinCurso ? (
            <span className="text-xs text-texto-suave">No se paga</span>
          ) : (
            <span className="text-xs text-texto-suave">{comprobantePendiente(c, cierre)}</span>
          )}
          {/* En la ficha, lo que la columna «Comprobante» dice debajo: qué se pidió y qué facturas tiene. */}
          {!sinCurso && <span className="text-xs text-texto-suave">· {comprobante.etiqueta.toLowerCase()}</span>}
          {c.facturas.length > 0 && (
            <span className="tabular text-xs text-texto">{c.facturas.map((f) => f.numero).join(', ')}</span>
          )}
        </div>
        <p className="text-xs text-texto">{c.proveedor}</p>
        <p className="text-xs text-texto-suave">
          {[
            c.numero !== null && c.referencia && c.referencia !== c.numero ? `Ref. ${c.referencia}` : null,
            condicionDePago(c.condicion_pago, c.dias_credito),
            `${c.lineas} ${c.lineas === 1 ? 'línea' : 'líneas'}`,
            fecha(c.creado_en),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {c.motivo && <p className="mt-1 text-xs text-texto-suave">Motivo: {c.motivo}</p>}
        {c.motivo_rechazo && (
          <p className="mt-1 text-xs text-peligro">
            {c.aprobacion === 'ANULADA' ? 'Anulada' : 'Rechazada'}: {c.motivo_rechazo}
          </p>
        )}
        {/* Lo observado se resuelve leyendo qué anotó Almacén: antes había que buscarlo en el kardex. */}
        {(validacion === 'OBSERVADO' || cierre) && c.observaciones.length > 0 && (
          <p className={validacion === 'OBSERVADO' ? 'mt-1 text-xs text-peligro' : 'mt-1 text-xs text-texto-suave'} data-observado-por-almacen>
            <span className="font-medium">Almacén anotó:</span> {c.observaciones.join(' · ')}
          </p>
        )}
        <YaNoLlegan noLlego={noLlego ?? undefined} className="mt-1" />
        {aMedias && <ComprasAMedias id={c.id} compra={c.nombre} materiales={aMedias} className="mt-1" />}
        <p className="text-xs text-texto-suave xl:hidden">Para {para || '—'}</p>
        {recibidaSinEntrega && <RecibidaSinEntrega compraId={c.id} nombre={c.nombre} paso={recibidaSinEntrega} revisa={revisa} />}
        {/* En el teléfono el plazo va aquí, con el resto de la fila. */}
        <PlazoDeLaCompra plazo={plazo} corregida={corregida} cerrada={cerradaEn} className="mt-1 md:hidden" />
        <UltimoMotivo pasos={recorrido} className="mt-1 md:hidden" />
        <HistorialDeCorrecciones correcciones={correcciones} />
        <PreciosDeAntes precios={precios} className="mt-1" />
        {/* En la ficha del teléfono el recorrido va a lo ancho; en el monitor, en «En qué va», junto al motivo. */}
        <div className="md:hidden">{historia}</div>
      </TD>
      <TD className="hidden text-texto-suave xl:table-cell">{para || '—'}</TD>
      <TD className="tabular hidden text-right whitespace-nowrap md:table-cell">{moneda(c.total, divisa(c.moneda))}</TD>
      <TD className="hidden md:table-cell">
        <div className="flex flex-wrap gap-1">
          <Insignia tono={situacion.tono}>{situacion.etiqueta}</Insignia>
          <InsigniaDelPlazo plazo={plazo} cerrada={cierre !== null} />
          {resto}
          {reposicion}
          <InsigniaDePrecios precios={precios ?? undefined} />
        </div>
        <PlazoDeLaCompra plazo={plazo} corregida={corregida} cerrada={cerradaEn} className="mt-1" />
        <UltimoMotivo pasos={recorrido} className="mt-1" />
        {historia}
      </TD>
      <TD className="hidden xl:table-cell">
        {c.tiene_factura ? (
          <Insignia tono="exito">Adjunto</Insignia>
        ) : sinCurso ? (
          <span className="text-xs text-texto-suave">No se paga</span>
        ) : (
          <span className="text-xs text-texto-suave">{comprobantePendiente(c, cierre)}</span>
        )}
        {!sinCurso && <p className="text-xs text-texto-suave">{comprobante.etiqueta}</p>}
        {c.facturas.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs text-texto">
            {c.facturas.map((f) => (
              // El mismo número puede ir anexado dos veces a la OC: la clave es el anexo.
              <li key={f.id} className="tabular whitespace-nowrap">
                {f.numero}
                {f.fecha && <span className="text-texto-suave"> · {fecha(f.fecha)}</span>}
              </li>
            ))}
          </ul>
        )}
      </TD>
      <TD>
        <AccionesDeFila>
          {compraConPdf(c.aprobacion) && (
            <a
              href={`/compras/${c.id}/pdf`}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center gap-1 px-1 text-xs text-acento hover:underline sm:min-h-0 sm:px-0"
              aria-label={`Descargar el PDF de la ${c.nombre}`}
            >
              <FileDown aria-hidden className="size-4" />
              PDF
            </a>
          )}
          {/* La OC, sus facturas, guías y demás en un visor, cada uno para bajarlo (pedido 29). */}
          <Link
            href={`/compras/${c.id}/documentos`}
            className="inline-flex min-h-11 items-center gap-1 px-1 text-xs text-acento hover:underline sm:min-h-0 sm:px-0"
            aria-label={`Ver los documentos de la ${c.nombre}`}
            data-documentos-oc
          >
            <FolderOpen aria-hidden className="size-4" />
            Documentos
          </Link>
          {emite && vigente && plazo && (
            <SeguimientoDeLaCompra
              documento={{ tipo: 'OC', id: c.id, nombre: c.nombre }}
              motivo={(plazo.dias_atraso ?? 0) > 0 || plazo.acepta_motivo}
              fecha={plazo.completa_en || (plazo.llego_en && !plazo.por_llegar?.length) ? undefined : plazo.esperada}
            />
          )}
          {/* La rechazada no lleva ningún botón (ni recojo, ni adjuntar, ni corregir): con el
              envoltorio vacío de `AccionesCompra` la celda no contaba como vacía y la ficha del
              teléfono dejaba un renglón en blanco (probar-orden-logistica, 2026-11-26). */}
          {/* La OC de un área la corrige y la recibe su área: Logística la consulta (migración 20261204420000). */}
          {emite && vigente && !c.area && (
            <AccionesCompra
              id={c.id}
              oc={ocParaDetector(c)}
              recojo={puedeIrARecojo(c)}
              conFactura={c.con_factura}
              codigoInterno={c.codigo_interno}
              codigosDeInsumos={c.codigo_por_insumo ? c.codigos : null}
              tieneComprobante={c.tiene_factura}
              total={c.total}
              moneda={c.moneda}
              verAdquisiciones={verAdquisiciones}
            />
          )}
        </AccionesDeFila>
      </TD>
    </TR>
  )
}

/**
 * Lo que falta del comprobante: la factura que Contabilidad ya registró en
 * Adquisiciones no está «pendiente», solo le falta el PDF en la OC (en
 * Adquisiciones la OC salía pagada y aquí «Factura pendiente», 27/10/2026).
 */
function comprobantePendiente(c: { con_factura: boolean | null; registradas: string[] }, cierre: Cierre) {
  if (c.registradas.length > 1) return `Facturas ${c.registradas.join(', ')} registradas por Contabilidad · falta anexarlas a la OC`
  if (c.registradas.length === 1) return `Factura ${c.registradas[0]} registrada por Contabilidad · falta anexarla a la OC`
  if (cierre === 'TODO') return 'No llegó nada: no se espera comprobante'
  return c.con_factura ? 'Factura pendiente' : 'Comprobante pendiente'
}
