import Link from 'next/link'
import { Search } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { Boton } from '@/components/ui/boton'
import { Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { ORDENES_POR_PAGINA, ordenParaDiseno, ordenesParaDiseno } from '@/lib/datos/ordenes'
import { catalogosDelRequerimiento, insumosPedidosDelCodigo } from '@/lib/datos/requerimientos'
import { nombreDeUnidadOCodigo } from '@/lib/dominio/unidades'
import { cantidad, fecha } from '@/lib/format'

import { NuevoRequerimiento } from './formulario'

/*
 * Requerimientos por OT, para el colaborador de Diseño (observaciones de los
 * colaboradores, 2026-12-07, láminas 3 y 4): primero la lista de OT, por
 * ingreso; al abrir una, su cabecera, «Añadir requerimiento» y lo que ya se
 * pidió para ella, lo más nuevo primero. Sin corregir ni anular —si algo
 * cambió se pide otro RQ— y sin el trayecto del material, que es de
 * Requerimientos, Almacén y Logística.
 */

const AYUDA =
  'Pides el material de cada OT por su código interno. Si algo de lo pedido cambió, añade otro requerimiento: Requerimientos lo revisa al validarlo.'

type Unidad = {
  placa: string | null
  codigo_interno: string | null
  numero_chasis: string | null
  marca: string | null
  modelo: string | null
}

function unidadDe(o: Unidad & { unidad_id: string | null }): Unidad | null {
  return o.unidad_id
    ? { placa: o.placa, codigo_interno: o.codigo_interno, numero_chasis: o.numero_chasis, marca: o.marca, modelo: o.modelo }
    : null
}

/** La lista de OT por ingreso: cada fila lleva a lo que se pidió para esa OT. */
export async function OrdenesParaPedir({ busqueda, pagina }: { busqueda?: string; pagina: number }) {
  const lista = await ordenesParaDiseno({ busqueda, pagina })
  return (
    <>
      <EncabezadoPagina
        titulo="Requerimientos"
        descripcion={
          `${lista.total.toLocaleString('es-PE')} ${lista.total === 1 ? 'orden' : 'órdenes'}${busqueda ? ' con esa búsqueda' : ''}, la última que ingresó primero` +
          (lista.topeAlcanzado ? '. La búsqueda trae solo las 100 últimas: escribe algo más para encontrar una anterior.' : '')
        }
        ayuda={AYUDA}
      />
      <div className="space-y-5">
        {/* Un formulario de consulta: va por la dirección, como los filtros de las demás listas. */}
        <form action="/requerimientos" method="get" role="search" className="flex gap-2">
          <label htmlFor="buscar-ot" className="sr-only">
            Buscar la OT
          </label>
          <Entrada id="buscar-ot" name="q" type="search" defaultValue={busqueda ?? ''} placeholder="Número, cliente, placa o código" className="flex-1" />
          <Boton type="submit" variante="secundario">
            <Search aria-hidden className="size-4" />
            Buscar
          </Boton>
        </form>
        {lista.busquedaFallo && (
          <p role="alert" className="text-sm text-peligro">
            No se pudo buscar en las órdenes. Vuelve a intentarlo en un momento.
          </p>
        )}
        {lista.datosFallo && (
          <p role="alert" className="text-sm text-peligro">
            No se pudo leer el cliente y la unidad de las órdenes. Vuelve a cargar la página.
          </p>
        )}
        <Tarjeta className="overflow-hidden">
          {lista.ordenes.length === 0 ? (
            <SinDatos
              enTabla={false}
              titulo={busqueda ? 'Ninguna OT con esa búsqueda' : 'Todavía no hay órdenes de trabajo'}
              descripcion={busqueda ? 'Prueba con el número, el cliente, la placa o el código.' : 'La OT llega cuando Gerencia aprueba la cotización con su código interno.'}
              accion={
                busqueda && (
                  <EnlaceBoton href="/requerimientos" variante="secundario" tamano="sm">
                    Quitar la búsqueda
                  </EnlaceBoton>
                )
              }
            />
          ) : (
            <Tabla>
              <TablaCabecera>
                <tr>
                  <TH>Orden</TH>
                  <TH className="hidden sm:table-cell">Cliente / unidad</TH>
                  <TH className="hidden md:table-cell">Ingreso</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {lista.ordenes.map((o) => {
                  const codigo = o.codigo_interno ?? o.avance_del_codigo
                  // Sin placa, la unidad se nombra por su código: ya va arriba, no se repite.
                  const nombre = nombreDeUnidadOCodigo(unidadDe(o), o.avance_del_codigo)
                  const unidad = nombre === codigo ? null : nombre
                  return (
                    <TR key={o.id} data-ot={o.numero}>
                      <TD>
                        <Link href={`/requerimientos?ot=${o.id}`} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                          {o.numero}
                        </Link>
                        <p className="font-mono text-xs text-texto-suave">{codigo ?? 'Sin código interno todavía'}</p>
                        <DetalleEnTelefono>
                          <p className="text-sm text-texto">{o.cliente}</p>
                          {unidad && <p className="text-xs text-texto-suave">{unidad}</p>}
                          <p className="text-xs text-texto-suave md:hidden">Ingresó el {fecha(o.fecha_registro)}</p>
                        </DetalleEnTelefono>
                      </TD>
                      <TD className="hidden sm:table-cell">
                        <p className="max-w-72 text-texto">{o.cliente}</p>
                        {unidad && <p className="text-xs text-texto-suave">{unidad}</p>}
                        <p className="text-xs text-texto-suave md:hidden">Ingresó el {fecha(o.fecha_registro)}</p>
                      </TD>
                      <TD className="hidden whitespace-nowrap md:table-cell">{fecha(o.fecha_registro)}</TD>
                    </TR>
                  )
                })}
              </tbody>
            </Tabla>
          )}
        </Tarjeta>
        <Paginacion ruta="/requerimientos" pagina={lista.pagina} paginas={lista.paginas} total={lista.total} porPagina={ORDENES_POR_PAGINA} params={busqueda ? { q: busqueda } : {}} />
      </div>
    </>
  )
}

/** Una OT: su cabecera, «Añadir requerimiento» y lo que ya se pidió para ella. */
export async function PedidosDeLaOt({ ordenId }: { ordenId: string }) {
  const leida = await ordenParaDiseno(ordenId)
  if (!leida) {
    return (
      <>
        <EncabezadoPagina titulo="Requerimientos" migas={[{ titulo: 'Requerimientos', ruta: '/requerimientos' }, { titulo: 'OT' }]} />
        <Tarjeta>
          <SinDatos enTabla={false} titulo="No encontramos esa OT" descripcion="Puede que se haya anulado o que no sea de tu equipo." accion={<EnlaceBoton href="/requerimientos" variante="secundario" tamano="sm">Ver las OT</EnlaceBoton>} />
        </Tarjeta>
      </>
    )
  }
  const { orden, datosFallo } = leida
  const codigo = orden.codigo_interno ?? orden.avance_del_codigo
  const [insumos, catalogos] = await Promise.all([
    codigo ? insumosPedidosDelCodigo(codigo) : Promise.resolve([]),
    codigo && orden.estado !== 'ANULADA' ? catalogosDelRequerimiento() : Promise.resolve(null),
  ])
  const nombre = nombreDeUnidadOCodigo(unidadDe(orden), orden.avance_del_codigo)
  const unidad = nombre === codigo ? null : nombre
  return (
    <>
      <EncabezadoPagina
        titulo={`OT ${orden.numero}`}
        migas={[{ titulo: 'Requerimientos', ruta: '/requerimientos' }, { titulo: orden.numero ?? 'OT' }]}
        descripcion={[codigo, unidad, orden.cliente, `ingresó el ${fecha(orden.fecha_registro)}`].filter(Boolean).join(' · ')}
        ayuda={AYUDA}
        acciones={catalogos && codigo && <NuevoRequerimiento {...catalogos} tipos={['OPERACION']} pasaPorRequerimientos paraElCodigo={codigo} />}
      />
      <div className="space-y-5">
        {datosFallo && (
          <p role="alert" className="text-sm text-peligro">
            No se pudo leer el cliente y la unidad de la OT. Vuelve a cargar la página.
          </p>
        )}
        {!codigo && (
          <p role="status" className="text-sm text-aviso">
            Esta OT todavía no tiene código interno: el material se pide por el código, así que aún no se le puede pedir.
          </p>
        )}
        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera
            titulo="Lo que se pidió"
            descripcion={
              insumos.length === 0
                ? undefined
                : `${insumos.length} ${insumos.length === 1 ? 'insumo' : 'insumos'} en ${new Set(insumos.map((i) => i.requerimiento)).size} ${new Set(insumos.map((i) => i.requerimiento)).size === 1 ? 'requerimiento' : 'requerimientos'}, lo más nuevo primero`
            }
          />
          {insumos.length === 0 ? (
            <SinDatos compacto titulo="Todavía no se pidió nada para esta OT" descripcion={codigo ? 'Lo que pidas con «Añadir requerimiento» aparece aquí.' : undefined} />
          ) : (
            <Tabla>
              <TablaCabecera>
                <tr>
                  <TH>N.º</TH>
                  <TH>Ítem</TH>
                  <TH className="hidden sm:table-cell">Grupo</TH>
                  <TH className="hidden sm:table-cell">Unidad</TH>
                  <TH className="hidden md:table-cell">Especificación</TH>
                  <TH className="text-right">Cantidad</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {insumos.map((i) => (
                  <TR key={i.id} data-insumo={i.id}>
                    <TD className="whitespace-nowrap align-top">
                      <span className="font-medium text-texto">{i.requerimiento}</span>
                      <p className="text-xs text-texto-suave">{fecha(i.pedido_en)}</p>
                    </TD>
                    <TD className="align-top">
                      <p className="text-texto">{i.descripcion}</p>
                      <p className="font-mono text-xs text-texto-suave">{i.codigo ?? 'Material nuevo, sin código todavía'}</p>
                      {/* La especificación tiene columna desde 768 px; antes va bajo el ítem. */}
                      {i.especificacion && <p className="hidden text-xs text-texto-suave sm:block md:hidden">{i.especificacion}</p>}
                      <DetalleEnTelefono>
                        <p className="text-xs text-texto-suave">{i.grupo}</p>
                        {i.especificacion && <p className="text-xs text-texto-suave">{i.especificacion}</p>}
                      </DetalleEnTelefono>
                    </TD>
                    <TD className="hidden align-top sm:table-cell">{i.grupo}</TD>
                    <TD className="hidden align-top sm:table-cell">{i.unidad}</TD>
                    <TD className="hidden max-w-72 align-top text-texto-suave md:table-cell">{i.especificacion ?? '—'}</TD>
                    <TD className="tabular whitespace-nowrap text-right align-top">
                      {cantidad(i.cantidad)}
                      <span className="text-texto-suave sm:hidden"> {i.unidad}</span>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Tabla>
          )}
        </Tarjeta>
      </div>
    </>
  )
}
