import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { metradoDeRequerimientos, type MetradoDelInsumo } from '@/lib/datos/metrado-rq'
import { ORDENES_POR_PAGINA, ordenParaDiseno, ordenesParaDiseno } from '@/lib/datos/ordenes'
import { cargarRequerimientos, catalogosDelRequerimiento, insumosPedidosDelCodigo, type RequerimientoListado } from '@/lib/datos/requerimientos'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { estadoDeOrden } from '@/lib/dominio/estados'
import { AREA_DE_DISENO } from '@/lib/dominio/requerimientos'
import { esperaSuSustento, frenaElRq } from '@/lib/dominio/metrado-rq'
import { nombreDeUnidadOCodigo } from '@/lib/dominio/unidades'
import { cantidad, fecha, fechaHora, numero } from '@/lib/format'

import { IrALaConsulta } from '@/app/(app)/almacen/kardex/ir-a-la-consulta'

import { NuevoRequerimiento } from './formulario'
import { AvisoDelSustento } from './metrado/sustentar'
import { FrenoDelMetrado } from './tarjeta'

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

/** Clave del «Sustento guardado» de esta pantalla (`AvisoDelSustento`). */
const AVISO_DEL_SUSTENTO = 'sustento-del-colaborador'

type LoQueSustenta = { frenados: RequerimientoListado[]; faltan: number; metrado: Map<string, MetradoDelInsumo> }

/**
 * Lo que el colaborador sustenta: los RQ que registró con algún insumo que se
 * pasa del metrado de Diseño de su código, primero los que esperan su
 * sustento y después los ya sustentados que esperan el visto. Se lee junto con
 * la lista o la OT (no después). `null` si no se pudo leer.
 */
async function leerLoQueSustenta(usuarioId: string, codigo?: string): Promise<LoQueSustenta | null> {
  try {
    const rqs = await cargarRequerimientos({ creadoPor: usuarioId, codigo, vivos: true })
    const metrado = rqs.length > 0 ? await metradoDeRequerimientos(rqs.map((r) => r.id)) : new Map<string, MetradoDelInsumo>()
    const frenados = rqs.filter((r) => r.lineas.some((l) => frenaElRq(metrado.get(l.id)?.estado)))
    const espera = (r: RequerimientoListado) => (esperaSuSustento(r, metrado) ? 0 : 1)
    // Lo que le toca primero; dentro de cada grupo, lo más nuevo primero (como llega).
    frenados.sort((a, b) => espera(a) - espera(b))
    return { frenados, faltan: frenados.filter((r) => espera(r) === 0).length, metrado }
  } catch (e) {
    console.error('Requerimientos por OT: no se pudo leer lo que espera el sustento.', e)
    return null
  }
}

/**
 * Arriba de la lista de OT (todos) y de cada OT (los de su código): el aviso
 * «se pasa del metrado» lleva a Requerimientos, y sin esto el colaborador no
 * encontraba dónde escribir el sustento. Lo ya sustentado sigue a la vista
 * mientras espera el visto, para corregir lo escrito: va plegado, para que
 * lo que le toca no quede enterrado. El
 * «Sustento guardado» va arriba, fijo: la tarjeta cambia de lugar al guardar.
 */
function LoQueSustentas({ datos, codigo }: { datos: LoQueSustenta | null; codigo?: string }) {
  if (datos === null) {
    return (
      <p role="alert" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sustento-sin-leer>
        No se pudo leer si algún requerimiento tuyo espera el sustento. Vuelve a cargar la pantalla en un momento.
      </p>
    )
  }
  const { frenados, faltan, metrado } = datos
  if (frenados.length === 0) return <AvisoDelSustento clave={AVISO_DEL_SUSTENTO} />
  const enVisto = frenados.length - faltan
  const tarjeta = (r: RequerimientoListado, compacta: boolean) => (
    <Tarjeta key={r.id} className="overflow-hidden" data-rq-sustento={r.numero} data-espera={compacta ? 'visto' : 'sustento'}>
      <div className={compacta ? 'px-4 pt-3 pb-2' : 'space-y-1 px-4 pt-4 pb-3'}>
        <p className="text-sm text-texto">
          <span className="tabular font-semibold">{r.numero}</span>
          {/* Dentro de una OT el código ya va en la cabecera. */}
          {!codigo && (
            <>
              {' · '}
              <span className="font-mono">{r.codigo_interno}</span>
            </>
          )}
          {compacta && <span className="text-texto-suave"> · registrado {fechaHora(r.creado_en)}</span>}
        </p>
        {!compacta && (
          <>
            <p className="text-sm break-words text-texto-suave">{r.justificacion}</p>
            <p className="text-xs text-texto-tenue">Registrado {fechaHora(r.creado_en)}</p>
          </>
        )}
      </div>
      <FrenoDelMetrado rq={r} metrado={metrado} sustenta autoriza={false} corrige={false} claveDelAviso={AVISO_DEL_SUSTENTO} />
    </Tarjeta>
  )
  const pendientes = frenados.slice(0, faltan)
  const sustentados = frenados.slice(faltan)
  const tituloVisto = enVisto === 1 ? 'Uno tuyo ya sustentado espera el visto de Requerimientos' : `${numero(enVisto, 0)} requerimientos tuyos ya sustentados esperan el visto de Requerimientos`
  return (
    <section aria-labelledby="lo-que-sustentas" className="space-y-3" data-esperan-sustento={faltan}>
      <h2 id="lo-que-sustentas" className="text-sm font-semibold text-texto">
        {faltan > 0
          ? faltan === 1
            ? 'Un requerimiento tuyo espera tu sustento'
            : `${numero(faltan, 0)} requerimientos tuyos esperan tu sustento`
          : tituloVisto}
      </h2>
      <AvisoDelSustento clave={AVISO_DEL_SUSTENTO} />
      {pendientes.map((r) => tarjeta(r, false))}
      {/* Plegado siempre: lo que le toca va arriba, y el «Sustento guardado» queda fijo en su lugar. */}
      {sustentados.length > 0 && (
        <Pliegue titulo={faltan > 0 ? tituloVisto : 'Verlos y corregir el sustento'} enCaja data-sustentados={String(enVisto)}>
          <div className="space-y-3">{sustentados.map((r) => tarjeta(r, true))}</div>
        </Pliegue>
      )}
    </section>
  )
}

/** La lista de OT por ingreso: cada fila lleva a lo que se pidió para esa OT. */
export async function OrdenesParaPedir({ busqueda, pagina, usuarioId }: { busqueda?: string; pagina: number; usuarioId: string }) {
  const [lista, sustento] = await Promise.all([ordenesParaDiseno({ busqueda, pagina }), leerLoQueSustenta(usuarioId)])
  return (
    <>
      <EncabezadoPagina
        titulo="Requerimientos"
        descripcion={
          (lista.total === 0
            ? busqueda
              ? 'Ninguna orden con esa búsqueda'
              : 'Todavía no hay órdenes'
            : `${numero(lista.total, 0)} ${lista.total === 1 ? 'orden' : 'órdenes'}${busqueda ? ' con esa búsqueda' : ''}, la última que ingresó primero`) +
          (lista.topeAlcanzado ? '. La búsqueda trae solo las 100 últimas: escribe algo más para encontrar una anterior.' : '')
        }
        ayuda={AYUDA}
      />
      <div className="space-y-5">
        <LoQueSustentas datos={sustento} />
        {/* En el teléfono lo que espera el sustento va arriba: al buscar o cambiar de página, la vista baja aquí. */}
        <IrALaConsulta filtro={busqueda ?? ''} pagina={lista.pagina} />
        <div id="consulta" className="scroll-mt-20">
          <BuscadorSimple ruta="/requerimientos" etiqueta="Buscar la OT" marcador="Número, cliente, placa o código" />
        </div>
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
        <Tarjeta id="historial" className="scroll-mt-20 overflow-hidden">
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
export async function PedidosDeLaOt({ ordenId, usuarioId }: { ordenId: string; usuarioId: string }) {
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
  // Como lo guarda el RQ (`normalizarCodigo` en la acción): con el código crudo
  // de la unidad, uno en minúsculas o con espacios no encontraba lo pedido.
  const codigo = normalizarCodigo(orden.codigo_interno ?? orden.avance_del_codigo ?? '') || null
  const [insumos, catalogos, sustento] = await Promise.all([
    codigo ? insumosPedidosDelCodigo(codigo) : Promise.resolve([]),
    codigo && orden.estado !== 'ANULADA' ? catalogosDelRequerimiento() : Promise.resolve(null),
    codigo ? leerLoQueSustenta(usuarioId, codigo) : Promise.resolve(null),
  ])
  const nombre = nombreDeUnidadOCodigo(unidadDe(orden), orden.avance_del_codigo)
  const unidad = nombre === codigo ? null : nombre
  const estado = estadoDeOrden(orden.estado, orden.abierta_en_taller)
  const rqs = new Set(insumos.map((i) => i.requerimiento)).size
  const anulada = orden.estado === 'ANULADA'
  // Pide solo los insumos: el RQ nace con el área Diseño, y Requerimientos pone
  // la que lo necesita al validarlo (migración 20261209100000).
  const diseno = catalogos?.areas.find((a) => a.codigo === AREA_DE_DISENO)
  return (
    <>
      <EncabezadoPagina
        titulo={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>OT {orden.numero}</span>
            <Insignia tono={estado.tono} title={estado.descripcion} data-estado-ot={orden.estado}>
              {estado.etiqueta}
            </Insignia>
          </span>
        }
        migas={[{ titulo: 'Requerimientos', ruta: '/requerimientos' }, { titulo: orden.numero ?? 'OT' }]}
        descripcion={[codigo, unidad, orden.cliente, `ingresó el ${fecha(orden.fecha_registro)}`].filter(Boolean).join(' · ')}
        ayuda={AYUDA}
        acciones={
          catalogos && codigo && diseno && (
            <NuevoRequerimiento {...catalogos} tipos={['OPERACION']} pasaPorRequerimientos paraElCodigo={codigo} areaFija={diseno} paraLaOt={orden.numero ?? codigo} />
          )
        }
      />
      <div className="space-y-5">
        {datosFallo && (
          <p role="alert" className="text-sm text-peligro">
            No se pudo leer el cliente y la unidad de la OT. Vuelve a cargar la página.
          </p>
        )}
        {anulada && (
          <p role="status" className="text-sm text-texto-suave">
            Esta OT está anulada: ya no se le pide material.
          </p>
        )}
        {codigo && <LoQueSustentas datos={sustento} codigo={codigo} />}
        {codigo && !anulada && catalogos && !diseno && (
          <p role="status" className="text-sm text-aviso">
            No se encontró el área Diseño, con la que se pide el material: avisa a Requerimientos.
          </p>
        )}
        {!codigo && !anulada && (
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
                : `${numero(insumos.length, 0)} ${insumos.length === 1 ? 'insumo' : 'insumos'} en ${numero(rqs, 0)} ${rqs === 1 ? 'requerimiento' : 'requerimientos'}, lo más nuevo primero`
            }
          />
          {insumos.length === 0 ? (
            <SinDatos compacto titulo="Todavía no se pidió nada para esta OT" descripcion={codigo && !anulada ? 'Lo que pidas con «Añadir requerimiento» aparece aquí.' : undefined} />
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
