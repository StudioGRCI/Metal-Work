import { FileDown } from 'lucide-react'
import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ConAvisos } from '@/app/(app)/requerimientos/atencion/avisos'
import { Recorrido } from '@/components/ui/recorrido'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import {
  areasSolicitantes,
  cargarOrdenesServicio,
  cargarTiposDetraccion,
  type OrdenServicioListada,
} from '@/lib/datos/logistica'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { plazosDeServicios } from '@/lib/datos/plazos-compras'
import { recorridoDeOrdenesServicio } from '@/lib/datos/recorrido'
import { proveedoresParaCompra } from '@/lib/datos/proveedores'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { llaveParecido, type CodigoParaElegir } from '@/lib/dominio/codigos-internos'
import { resumenDetraccion, type TipoDetraccion } from '@/lib/dominio/detraccion'
import {
  cerradasAlFinal,
  estaCerrada,
  filtroDeOrdenes,
  opcionesDeOrdenes,
  pasaElFiltro,
  unidadSinSuCodigo,
  type FiltroDeOrdenes,
  type OrdenParaFiltrar,
} from '@/lib/dominio/filtros-de-ordenes'
import { ESTADO_SERVICIO, servicioSinPapel } from '@/lib/dominio/logistica'
import type { PlazoDeServicio } from '@/lib/dominio/plazos'
import { correccionDeLaFecha, describirRecorridoDeLaOrdenDeServicio, type PasoDelRecorrido } from '@/lib/dominio/recorrido'
import { APROBACION_COMPRA, condicionDePago } from '@/lib/dominio/proveedores'
import { fecha, moneda } from '@/lib/format'
import { compraComoLogistica, exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { InsigniaDelPlazo, PlazoDeLaCompra, UltimoMotivo } from '../plazo'
import { SeguimientoDeLaCompra } from '../seguimiento'
import { VerTodas } from '../ver-todas'

import { AvanceServicio, CorregirServicio } from './controles'
import { ControlDocumentalDeServicio } from './control-documental'
import { AdjuntarDocumentoServicio, ListaDocumentosServicio } from './documentos-servicio'
import { NuevaOrdenServicio } from './formulario'

export const metadata = { title: 'Órdenes de servicio' }

export default async function PaginaOrdenesServicio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const perfil = await exigirPermiso(['compras.crear', 'compras.ver', 'compras.detraccion'])
  // La OS la lleva Logística: Administración tiene `compras.crear` solo para la OC de su RQA.
  const emite = compraComoLogistica(perfil)
  const corrigeDetraccion = emite || puede(perfil, 'compras.detraccion')
  // La factura y el contrato de la OS los adjunta quien pasa `puede_adjuntar_documento_servicio`.
  const adjunta = emite || puede(perfil, 'tesoreria.pagar_servicios')
  const params = await searchParams
  // `codigo` es el enlace que llega de Códigos internos y del Gasto operativo: solo las de ese código.
  const buscado = (typeof params.codigo === 'string' ? params.codigo : '').trim()
  const texto = (typeof params.q === 'string' ? params.q : '').trim().slice(0, 100)
  const [servicios, tipos, proveedores, areas, codigos] = await Promise.all([
    cargarOrdenesServicio(),
    cargarTiposDetraccion(),
    // La OS es de Logística: elige de su padrón (decisión D6); ADMIN, de todos.
    emite ? proveedoresParaCompra(perfil.rol.codigo === 'ADMIN' ? undefined : 'logistica') : Promise.resolve([]),
    emite ? areasSolicitantes() : Promise.resolve([]),
    emite ? codigosParaElegir() : Promise.resolve(null),
  ])
  // El código se compara como en «Códigos internos»: sin mayúsculas, espacios ni signos, y O igual a 0.
  const llave = llaveParecido(buscado)
  const palabras = palabrasDeBusqueda(texto)
  const delCodigo = servicios.filter(
    (s) =>
      (!buscado || (s.codigo_interno !== null && llaveParecido(s.codigo_interno).includes(llave))) &&
      coincide(palabras, [s.numero, s.referencia, s.proveedor, s.proveedor_documento, s.descripcion, s.codigo_interno, s.unidad, s.area]),
  )
  // Cada OS contra la fecha en que el trabajo debía volver. Sin respuesta de la
  // base, la lista sale con la marca «Atrasada» que ya trae el listado.
  const [plazos, recorridos] = await Promise.all([
    plazosDeServicios(servicios.map((s) => s.id)).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    // Quién tiene cada OS, y el motivo y la fecha que anotó Logística (Plan 4.2).
    recorridoDeOrdenesServicio(servicios.map((s) => s.id)).catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  // Quién tiene cada orden y qué le falta, con las mismas pastillas que Órdenes de compra.
  const paraFiltrar = (s: OrdenServicioListada): OrdenParaFiltrar => ({
    aprobacion: s.aprobacion,
    anulada: s.estado === 'ANULADA',
    espera: recorridos?.get(s.id)?.find((p) => p.situacion === 'AHORA')?.espera ?? null,
    atrasada: plazos?.get(s.id)?.atrasada ?? s.atrasada,
  })
  const sinDatos: FiltroDeOrdenes[] = recorridos ? [] : ['logistica']
  const ver = filtroDeOrdenes(params.ver, sinDatos)
  const porEstado = opcionesDeOrdenes(delCodigo.map(paraFiltrar), ver, sinDatos)
  // Las atrasadas, de la que más días lleva a la que menos; en «Todas», las que ya no siguen, al final.
  const elegidas = delCodigo.filter((s) => pasaElFiltro(paraFiltrar(s), ver))
  const visibles =
    ver === 'atrasadas'
      ? elegidas.sort((a, b) => (plazos?.get(b.id)?.dias_atraso ?? 0) - (plazos?.get(a.id)?.dias_atraso ?? 0))
      : cerradasAlFinal(elegidas, (s) => estaCerrada(paraFiltrar(s)))

  return (
    <>
      <EncabezadoPagina
        titulo="Órdenes de servicio"
        ayuda="Los trabajos que hace un tercero —torno, pintura, doblez—, con su número OS-…-MW, el código interno de la unidad y su detracción. Gerencia las aprueba; Logística marca cuándo empiezan y cuándo vuelven conformes. Las rechazadas y las anuladas van al final. La búsqueda mira el número, la referencia, el proveedor, su RUC, el trabajo, el código interno, la unidad y el área."
        migas={[{ titulo: emite ? 'Compras' : 'Contabilidad' }, { titulo: 'Órdenes de servicio' }]}
        acciones={
          emite && (
            <NuevaOrdenServicio
              proveedores={proveedores}
              areas={areas}
              tipos={tipos}
              codigos={codigos}
              puedeRegistrarProveedor={puede(perfil, 'proveedores.editar')}
            />
          )
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="El servicio del aviso no está en lo que se ve aquí: búscalo por su número o su código interno, o quita el filtro." />

      {/* 20 px entre el buscador y la lista, como entre bloques (la escala de la skill diseno). */}
      <div className="space-y-5">
      <div className="space-y-3" data-buscador-os>
        <BuscadorSimple ruta="/compras/servicios" etiqueta="Buscar una orden de servicio" marcador="N.º, proveedor, trabajo o código" />
        {porEstado.length > 1 && (
          <PastillaFiltro ruta="/compras/servicios" clave="ver" params={params} activo={ver} etiqueta="Quién la tiene o qué le falta" opciones={porEstado} />
        )}
        {buscado && (
          <p className="text-sm text-texto-suave" data-solo-del-codigo>
            Solo las del código interno <span className="tabular font-medium text-texto">{buscado}</span>.{' '}
            <Link href="/compras/servicios" className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
              Ver todas
            </Link>
          </p>
        )}
      </div>

      {plazos === null && (
        <p role="status" className="text-sm text-aviso">
          No se pudo leer el plazo de las órdenes de servicio: la lista sale sin los días de atraso. Recarga la página; si continúa, avisa al administrador.
        </p>
      )}
      {recorridos === null && params.ver === 'logistica' && (
        <p role="status" className="text-sm text-aviso">
          No se pudo leer quién tiene cada orden: el filtro «Las tiene Logística» no está disponible y se ven todas. Recarga la página.
        </p>
      )}

      {/* Lo que dijo la ventana del motivo o de la fecha va arriba: con «Atrasadas», corregir la fecha saca la fila de la lista. */}
      <ConAvisos>
      {/* En el teléfono cada orden es una ficha con sus botones en un renglón
          (entrega 4 del plan de orden y diseño): apilados en una columna
          angosta, una orden con cinco botones medía 230 px de alto. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Orden</TH>
              {/* «Para» desde 1280 px: entre 768 y 1279 (una laptop con el zoom de
                  Windows) los botones iban uno por renglón. Hasta ahí, el código
                  y el área bajan a la celda de la orden. */}
              <TH className="hidden xl:table-cell">Para</TH>
              <TH className="hidden text-right md:table-cell">Monto sin IGV</TH>
              <TH className="hidden md:table-cell">En qué va</TH>
              {/* El ancho, según los botones: a quien consulta le dejaba 448 px para un «PDF», y a Contabilidad,
                  sin ancho, «PDF» y «Detracción» le salían uno sobre otro. */}
              <TH className={cn('text-right', emite ? 'md:w-80 xl:w-[28rem]' : adjunta ? 'md:w-64' : corrigeDetraccion && 'md:w-52')}>
                <span className="sr-only">Acciones</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {ver && delCodigo.length > 0 && visibles.length === 0 ? (
              <SinDatos
                titulo={SIN_NINGUNA[ver].titulo}
                descripcion={SIN_NINGUNA[ver].descripcion}
                accion={<VerTodas ruta="/compras/servicios" params={params} />}
              />
            ) : visibles.length === 0 ? (
              <SinDatos
                titulo={
                  texto
                    ? 'Ninguna orden de servicio con esa búsqueda'
                    : buscado
                      ? `Ninguna orden de servicio lleva el código ${buscado}`
                      : 'Todavía no hay órdenes de servicio'
                }
                descripcion={
                  texto || buscado
                    ? 'Revisa cómo está escrito o borra la búsqueda para ver todas.'
                    : emite
                      ? 'Emite la primera con «Nueva orden de servicio».'
                      : 'Logística las emite; aparecen aquí con su número.'
                }
              />
            ) : (
              visibles.map((s) => (
                <FilaServicio key={s.id} servicio={s} plazo={plazos?.get(s.id)} recorrido={recorridos ? (recorridos.get(s.id) ?? []) : null} emite={emite} adjunta={adjunta} corrigeDetraccion={corrigeDetraccion} tipos={tipos} codigos={codigos} />
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
      </ConAvisos>
      </div>
    </>
  )
}

/** Lo que dice la lista cuando el filtro no deja ninguna. En la OS no hay «observadas» ni «sin comprobante». */
const SIN_NINGUNA: Record<FiltroDeOrdenes, { titulo: string; descripcion: string }> = {
  logistica: { titulo: 'Logística no tiene ninguna orden de servicio pendiente', descripcion: 'Las demás esperan a Gerencia o están con el proveedor.' },
  observadas: { titulo: 'Ninguna orden de servicio en este filtro', descripcion: 'Almacén observa las compras, no los servicios.' },
  atrasadas: { titulo: 'Ninguna orden de servicio está atrasada', descripcion: 'Ninguna abierta pasó la fecha en que el trabajo debía volver.' },
  gerencia: { titulo: 'Ninguna orden de servicio espera a Gerencia', descripcion: 'Todas las vigentes ya se decidieron.' },
  'sin-comprobante': { titulo: 'Ninguna orden de servicio en este filtro', descripcion: 'Los documentos de cada servicio están en su fila.' },
  cerradas: { titulo: 'Ninguna orden de servicio rechazada ni anulada', descripcion: 'Aparecen aquí con su motivo.' },
}

function FilaServicio({
  servicio: s,
  plazo,
  recorrido,
  emite,
  adjunta,
  corrigeDetraccion,
  tipos,
  codigos,
}: {
  servicio: OrdenServicioListada
  plazo: PlazoDeServicio | undefined
  /** `null`: no se pudo leer. */
  recorrido: PasoDelRecorrido[] | null
  emite: boolean
  adjunta: boolean
  corrigeDetraccion: boolean
  tipos: TipoDetraccion[]
  codigos: CodigoParaElegir[] | null
}) {
  // El código interno va delante en la misma celda: la unidad no lo repite.
  const para = [unidadSinSuCodigo(s.unidad, s.codigo_interno), s.area].filter(Boolean).join(' · ')
  const abierta = s.estado === 'EMITIDA' || s.estado === 'EN_EJECUCION'
  const vigente = s.estado !== 'ANULADA' && s.aprobacion !== 'RECHAZADA'
  return (
    // Arriba cada celda: con el control documental abierto, la fila crece y lo demás quedaba al medio.
    <TR id={`os-${s.id}`} data-fila-de={s.id} data-servicio={s.numero} className="scroll-mt-20 target:bg-acento-suave [&>td]:align-top">
      <TD>
        <p className="tabular font-semibold whitespace-nowrap text-texto">{s.numero}</p>
        <p className="text-xs text-texto">{s.proveedor}</p>
        <CuentaDelProveedor servicio={s} vigente={vigente} alPadron={emite} />
        <p className="mt-1 text-xs text-texto-suave">{s.descripcion}</p>
        <p className="text-xs text-texto-suave">
          {[
            s.referencia ? `Ref. ${s.referencia}` : null,
            condicionDePago(s.condicion_pago, s.dias_credito),
            s.fecha_inicio || s.fecha_fin ? `${fecha(s.fecha_inicio)} → ${fecha(s.fecha_fin)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {s.motivo_rechazo && <p className="mt-1 text-xs text-peligro">Rechazada: {s.motivo_rechazo}</p>}
        {s.motivo_anulacion && <p className="mt-1 text-xs text-peligro">Anulada: {s.motivo_anulacion}</p>}
        {s.observacion_conformidad && <p className="mt-1 text-xs text-texto-suave">Conformidad: {s.observacion_conformidad}</p>}
        <ListaDocumentosServicio documentos={s.documentos} de={`${s.numero} · ${s.proveedor}`} anula={adjunta && vigente} enOtraMoneda={s.moneda !== 'PEN'} />
        {/* Lo que pide el control documental de Administración (pedido 17), plegado,
            junto a los documentos: una sola vez, en el teléfono y en el monitor, porque
            «No aplica» envía y no se pinta dos veces. */}
        {vigente && (
          <div className="mt-1">
            <ControlDocumentalDeServicio
              ordenServicioId={s.id}
              numero={s.numero}
              control={s.control}
              marca={adjunta}
              porAprobar={s.aprobacion === 'POR_APROBAR'}
            />
          </div>
        )}
        <p className="mt-1 text-xs text-texto-suave xl:hidden">
          <span className="tabular font-medium text-texto" data-codigo>
            {s.codigo_interno ?? 'Sin código interno'}
          </span>
          {para && ` · ${para}`}
        </p>
        {/* Por debajo de 768 px cada OS es una ficha (`apilada`): el monto y en qué va van aquí. */}
        <div className="mt-2 space-y-1 md:hidden">
          <p className="tabular text-sm font-semibold text-texto">
            {`${moneda(s.monto, s.moneda === 'USD' ? 'USD' : 'PEN')}${s.detraccion.lleva_igv ? ' sin IGV' : ', no lleva IGV'}`}
          </p>
          <EnQueVa servicio={s} vigente={vigente} plazo={plazo} recorrido={recorrido} />
        </div>
      </TD>
      <TD className="hidden xl:table-cell">
        <p className={s.codigo_interno ? 'tabular font-medium text-texto' : 'text-aviso'}>{s.codigo_interno ?? 'Sin código interno'}</p>
        {para && <p className="text-xs text-texto-suave">{para}</p>}
      </TD>
      <TD className="tabular hidden text-right whitespace-nowrap md:table-cell">
        {moneda(s.monto, s.moneda === 'USD' ? 'USD' : 'PEN')}
        {/* La columna dice «sin IGV»: de esta, ese es el total. */}
        {!s.detraccion.lleva_igv && <span className="block text-xs text-texto-suave">Es el total</span>}
      </TD>
      <TD className="hidden md:table-cell">
        <EnQueVa servicio={s} vigente={vigente} plazo={plazo} recorrido={recorrido} />
      </TD>
      <TD>
        {/* Un renglón: el PDF primero, como en las órdenes de compra; después lo
            que mueve la orden y sus papeles, y al final «Anular», sin borde. */}
        <AccionesDeFila>
          {/* El papel para el contratista: la aprobada, y la anulada después con su marca. */}
          {!servicioSinPapel(s.aprobacion, s.estado) && (
            <a
              href={`/compras/servicios/${s.id}/pdf`}
              download
              className="inline-flex min-h-11 items-center gap-1 px-1 text-xs text-acento hover:underline sm:min-h-0 sm:px-0"
              aria-label={`Descargar el PDF de la orden de servicio ${s.numero}${s.estado === 'ANULADA' ? ', anulada' : ''}`}
            >
              <FileDown aria-hidden className="size-4" />
              PDF
            </a>
          )}
          {emite && vigente && plazo && (
            <SeguimientoDeLaCompra
              documento={{ tipo: 'OS', id: s.id, nombre: s.numero }}
              motivo={(plazo.dias_atraso ?? 0) > 0 || plazo.acepta_motivo}
              fecha={plazo.completa_en ? undefined : plazo.esperada}
            />
          )}
          {emite && s.aprobacion !== 'RECHAZADA' && abierta && (
            <AvanceServicio
              id={s.id}
              numero={s.numero}
              iniciar={s.aprobacion === 'APROBADA' && s.estado === 'EMITIDA'}
              conformar={s.aprobacion === 'APROBADA'}
              anular={false}
            />
          )}
          {adjunta && vigente && <AdjuntarDocumentoServicio ordenServicioId={s.id} numero={s.numero} enOtraMoneda={s.moneda !== 'PEN'} />}
          {corrigeDetraccion && vigente && (
            <CorregirServicio
              id={s.id}
              numero={s.numero}
              codigoInterno={s.codigo_interno}
              detraccion={s.detraccion}
              monto={moneda(s.monto, s.moneda === 'USD' ? 'USD' : 'PEN')}
              montoSinIgvPen={s.monto_pen}
              enDolares={s.moneda === 'USD'}
              tipos={tipos}
              codigos={codigos}
              cambiaCodigo={emite && abierta}
              cambiaIgv={emite}
              detraccionFija={s.detraccion_fija}
              pagada={s.pagada === 'TODA'}
              conPagos={s.pagada !== 'NADA'}
              conforme={s.estado === 'CONFORME'}
            />
          )}
          {emite && s.aprobacion !== 'RECHAZADA' && abierta && (
            <AvanceServicio id={s.id} numero={s.numero} iniciar={false} conformar={false} anular pagada={s.pagada} />
          )}
        </AccionesDeFila>
      </TD>
    </TR>
  )
}

/** En qué va la OS y su detracción. */
function EnQueVa({
  servicio: s,
  vigente,
  plazo,
  recorrido,
}: {
  servicio: OrdenServicioListada
  vigente: boolean
  plazo: PlazoDeServicio | undefined
  recorrido: PasoDelRecorrido[] | null
}) {
  // Mientras Gerencia no decide, manda la aprobación; después, el estado del trabajo.
  const decision = s.aprobacion === 'APROBADA' ? null : APROBACION_COMPRA[s.aprobacion]
  const estado = ESTADO_SERVICIO[s.estado]
  const mostrar = s.estado === 'ANULADA' ? estado : (decision ?? estado)
  const detraccion = resumenDetraccion(s.detraccion)
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {mostrar && <Insignia tono={mostrar.tono}>{mostrar.etiqueta}</Insignia>}
        {/* Sin el plazo de la base, la marca que ya trae el listado. */}
        {plazo ? <InsigniaDelPlazo plazo={plazo} servicio /> : s.atrasada && <Insignia tono="peligro">Atrasada</Insignia>}
      </div>
      {/* La fecha de fin ya va en la primera celda: aquí solo si cambió, y cuándo volvió. */}
      <PlazoDeLaCompra
        plazo={plazo}
        servicio
        fechaDelDocumento={s.fecha_fin}
        corregida={correccionDeLaFecha(recorrido)}
        className="mt-1"
      />
      <UltimoMotivo pasos={recorrido} className="mt-1" />
      {/* A la anulada y la rechazada no se les detrae nada: no se pagan. */}
      {vigente && (
        <div className="mt-1" data-detraccion>
          {/* Puede partirse: «Detracción 12 %: falta el tipo de cambio» de un solo
              renglón corría la tabla de costado en el teléfono. */}
          <Insignia tono={detraccion.tono} className="whitespace-normal">{detraccion.texto}</Insignia>
          {detraccion.detalle && <p className="mt-0.5 max-w-64 text-xs text-texto-suave">{detraccion.detalle}</p>}
        </div>
      )}
      {/* Quién la tiene ahora y hace cuántos días; abierto, cada paso y lo que anotó Logística. Igual que en la OC. */}
      <Recorrido
        pasos={recorrido ? describirRecorridoDeLaOrdenDeServicio(recorrido) : null}
        className="mt-2 rounded-[var(--radius-base)] border border-borde"
        relleno="px-2.5"
        femenino
      />
    </>
  )
}

/**
 * La cuenta del proveedor, que la OS necesita para pagarse (observaciones de
 * Administración, pedido 16): quien lee las cuentas ve el banco y el número;
 * los demás, si la tiene. Sin cuenta, Gerencia no la puede aprobar
 * (`trg_os_aprobada_con_cuenta`), y se dice a la vista.
 */
function CuentaDelProveedor({ servicio: s, vigente, alPadron }: { servicio: OrdenServicioListada; vigente: boolean; alPadron: boolean }) {
  if (s.cuenta) {
    return (
      <p className="tabular text-xs text-texto-suave" data-cuenta-proveedor>
        {s.cuenta.banco} · {s.cuenta.moneda === 'USD' ? 'dólares' : 'soles'} · {s.cuenta.numero}
      </p>
    )
  }
  if (s.control?.tiene_cuenta) return <p className="text-xs text-texto-suave" data-cuenta-proveedor>Con cuenta bancaria registrada</p>
  // En la anulada o la rechazada ya no avisa: nadie le va a pagar.
  if (!s.control || !vigente) return null
  return (
    <p className="text-xs text-aviso" data-sin-cuenta-proveedor>
      Sin cuenta bancaria para el pago: {s.aprobacion === 'POR_APROBAR' ? 'Gerencia no puede aprobarla hasta que el proveedor tenga una. ' : 'Tesorería no tiene adónde pagarle. '}
      {alPadron ? (
        <Link href="/proveedores" className="font-medium text-acento underline-offset-2 hover:underline">
          Agrega su cuenta en Proveedores
        </Link>
      ) : (
        'Logística la agrega en el padrón de proveedores.'
      )}
    </p>
  )
}
