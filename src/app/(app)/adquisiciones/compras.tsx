import { FileUp, Receipt } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { FiltrosPlegables } from '@/components/ui/filtros-plegables'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import {
  bucketDelDocumento,
  bucketDelPago,
  claveDeArchivo,
  devolucionesDeCompras,
  documentosDeLasCompras,
  enlacesDeCompras,
  trazabilidadDeCompras,
  type CompraTrazada,
  type DevolucionDeCompra,
} from '@/lib/datos/trazabilidad-compras'
import {
  ESTADO_PAGO,
  SITUACIONES,
  TIPO_DOCUMENTO_COMPRA,
  TIPO_DOCUMENTO_SERVICIO,
  anexoPorRevisarAlAnular,
  bloqueoDelAnexo,
  documentosAlDia,
  documentosQueFaltan,
  enLaVista,
  enSituacion,
  guiaPorCargar,
  textoDelDocumento,
  vistaDeCompras,
  type DocumentoDeLaCompra,
  type Situacion,
  FILTROS_QUE_VUELVEN,
} from '@/lib/dominio/adquisiciones'
import { anticiposSinDescontar, controlDeFacturas, type ControlDeFactura, type OrdenDeFactura } from '@/lib/datos/adquisiciones'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { TIPO_COMPROBANTE, definir } from '@/lib/dominio/estados'
import { BUCKET_PAGOS_COMPRAS, BUCKET_PAGOS_FACTURAS, cobraLoQueNoLlego, hayQueRevisarLoQueNoLlego } from '@/lib/dominio/finanzas'
import { ESTADO_SERVICIO, situacionCompra } from '@/lib/dominio/logistica'
import { APROBACION_COMPRA, compraConPdf, compraDetenida, condicionDePago } from '@/lib/dominio/proveedores'
import { cantidad, fecha, hoyLima, moneda, parteDe, porcentaje, type CodigoMoneda } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { PasarCompraATesoreria } from '@/app/(app)/tesoreria/formularios'

import { AnularAnexo } from './anular-anexo'
import { ExcelDelMes } from './excel-del-mes'
import { AnularGuia, CargarGuia } from './guia-remision'

const POR_PAGINA = 20
const RUTA = '/adquisiciones'
const enlace = 'font-medium text-acento hover:underline'
// Con el dedo cada enlace mide 44 px de alto, como las pastillas: son los
// comprobantes que se abren tocando. La ficha llega hasta 1279 px, así que
// una tablet los conserva; con ratón, desde 640 px, vuelven a su alto.
const toque = 'inline-flex min-h-11 items-center sm:pointer-fine:min-h-0 xl:min-h-0'
const codigo = (m: string | null) => (m === 'USD' ? 'USD' : 'PEN')

type Params = Record<string, string | string[] | undefined>

/**
 * La fila con lo que el proveedor devolvió de lo pagado por la boleta, que se lee aparte (undécima vuelta),
 * y qué documento lleva, cuál falta y desde cuándo (`documentos_de_las_compras`, Plan 10).
 */
type Fila = CompraTrazada & { devoluciones: DevolucionDeCompra[]; papeles: DocumentoDeLaCompra[] }

/** A qué puede ir quien mira: cada enlace solo sale si su pantalla o su archivo lo deja entrar. */
type Acceso = {
  rq: boolean
  oc: boolean
  proveedor: boolean
  codigo: boolean
  /** «pagar» salta a pagar; «ver», a mirar: Gerencia lee Cuentas por pagar pero no paga. */
  porPagar: 'pagar' | 'ver' | null
  pagosServicio: 'pagar' | 'ver' | null
  /** Contabilidad carga y anula la guía de remisión aquí (migración 20261020171000). */
  cargaGuia: boolean
  /** Logística, que anexa la factura o la boleta de la OC, la anula si se equivocó (migración 20261020210000). */
  anulaAnexo: boolean
  /** El administrador del sistema anula también el anexo de la factura ya pagada; a nadie más se le ofrece. */
  esAdmin: boolean
  hoy: string
}

function texto(valor: string | string[] | undefined) {
  return typeof valor === 'string' ? valor.trim() : ''
}

/** Lo que encuentra el buscador: la orden, el proveedor, de dónde salió y sus comprobantes. */
function camposDeBusqueda(f: CompraTrazada): (string | null)[] {
  return [
    f.numero,
    f.referencia,
    f.proveedor,
    f.descripcion,
    f.emitido_por,
    ...f.requerimientos.map((r) => r.numero),
    ...f.codigos,
    ...f.areas,
    ...f.facturas.map((x) => x.numero),
    ...f.pagos.flatMap((p) => [p.comprobante, p.operacion]),
    ...f.documentos.map((d) => d.numero),
    f.guia?.numero ?? null,
  ]
}

/**
 * Cada OC y cada OS en una fila, de izquierda a derecha como se vive la compra:
 * de qué RQ o código interno salió, el proveedor, el total, la aprobación y en qué va, sus
 * documentos (cotización, factura, boleta, guía…) y si se pagó, con el voucher.
 * Se lee de `trazabilidad_de_compras()` (migración 20261020170000); los enlaces
 * se firman solo para la página que se muestra.
 */
export async function PestanaCompras({ perfil, params }: { perfil: PerfilSesion; params: Params }) {
  const acceso: Acceso = {
    rq: puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.ver', 'compras.crear', 'almacen.recibir']),
    oc: puede(perfil, ['compras.ver', 'almacen.recibir']),
    proveedor: puede(perfil, 'proveedores.ver'),
    codigo: puede(perfil, 'codigos_internos.ver'),
    // Como las pantallas de Tesorería: pagar pide además la caja de la que sale.
    porPagar:
      puede(perfil, 'tesoreria.registrar_pagos') && puede(perfil, 'tesoreria.caja')
        ? 'pagar'
        : puede(perfil, 'tesoreria.ver_documentos')
          ? 'ver'
          : null,
    pagosServicio:
      puede(perfil, 'tesoreria.pagar_servicios') && puede(perfil, 'tesoreria.caja')
        ? 'pagar'
        : puede(perfil, ['tesoreria.pagar_servicios', 'tesoreria.ver_documentos'])
          ? 'ver'
          : null,
    cargaGuia: puede(perfil, 'compras.guia_remision'),
    anulaAnexo: puede(perfil, 'compras.crear'),
    esAdmin: perfil.rol.codigo === 'ADMIN',
    hoy: hoyLima(),
  }
  const busqueda = texto(params.q)
  const palabras = palabrasDeBusqueda(busqueda)
  const tipo = params.tipo === 'oc' ? 'OC' : params.tipo === 'os' ? 'OS' : null
  // «Incompletas» y «Guía por cargar» son el trabajo de Contabilidad: para ella
  // van primero, porque el conductor espera la guía; a los demás la guía no les
  // dice nada.
  const situaciones = acceso.cargaGuia
    ? [...SITUACIONES.filter((s) => s.valor === 'incompletas' || s.valor === 'guia'), ...SITUACIONES.filter((s) => s.valor !== 'incompletas' && s.valor !== 'guia')]
    : SITUACIONES.filter((s) => s.valor !== 'guia')
  // Cada puesto abre en lo que le toca hacer; «Todas» queda a un toque, con su valor en la dirección.
  // El administrador del sistema tiene los dos permisos y ningún trabajo de estos: abre en todas.
  const propia: Situacion | null = acceso.esAdmin
    ? null
    : puede(perfil, 'adquisiciones.registrar')
      ? 'por-facturar'
      : acceso.porPagar === 'pagar'
        ? 'por-pagar'
        : null
  const busca = palabras.length > 0
  const vista = vistaDeCompras({ pedida: texto(params.situacion) || null, busca, propia }, situaciones)
  const situacion = vista === 'todas' || vista === 'sin-excepcion' ? null : vista

  // Qué documento falta en cada una (Plan 10). Si no se puede leer, la tabla sale
  // igual y arriba se dice: «Incompletas» contaría cero sin que nadie lo supiera.
  const [trazadas, papeles] = await Promise.all([
    trazabilidadDeCompras(),
    documentosDeLasCompras().catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  const todas = trazadas.map((f) => {
    const deEsta = papeles?.get(f.id) ?? []
    return { ...f, papeles: deEsta, incompletos: documentosQueFaltan(deEsta).length }
  })
  const guiasPorCargar = acceso.cargaGuia ? todas.filter(guiaPorCargar).length : 0
  const buscadas = todas.filter((f) => coincide(palabras, camposDeBusqueda(f)))
  const delTipo = buscadas.filter((f) => !tipo || f.tipo === tipo)
  const enSuSituacion = buscadas.filter((f) => enLaVista(f, vista))
  const filas = delTipo.filter((f) => enLaVista(f, vista))
  const sinFactura = propia === 'por-facturar' ? todas.filter((f) => enSituacion(f, 'por-facturar')).length : 0

  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Number.parseInt(texto(params.pagina), 10) || 1), paginas)
  const deLaPagina = filas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  // Las devoluciones del proveedor, solo de las OC con boleta de la página.
  const devoluciones = await devolucionesDeCompras(deLaPagina.flatMap((f) => (f.tipo === 'OC' && f.con_factura === false ? [f.id] : [])))
  const visibles: Fila[] = deLaPagina.map((f) => ({ ...f, devoluciones: devoluciones.filter((d) => d.orden_compra_id === f.id) }))
  const mes = acceso.hoy.slice(0, 7)
  // Las OC de cada factura registrada de la página: una factura puede llevar
  // varias OC (decisión 16), y el aviso de que pasa su OC se mide contra todas.
  // Lo pagado a cuenta que ninguna factura tomó todavía (regla 24, entrega 24B): el pendiente de Contabilidad,
  // con lo que va a descontar la factura que registre. Sin leerse no se afirma nada. Las tres, a la vez.
  const [{ urls, sinFirmar }, control, anticipos] = await Promise.all([
    enlacesDeCompras(visibles, devoluciones),
    controlDeFacturas([...new Set(visibles.flatMap((f) => f.facturas.filter((x) => x.estado === 'REGISTRADA').map((x) => x.id)))]),
    visibles.some((f) => f.tipo === 'OC' && f.con_factura && f.pagos.length > 0) ? anticiposSinDescontar() : Promise.resolve([]),
  ])
  // Sin leerse, cada OC con factura pagada a cuenta lo dice (`null`), en vez de callar como si no quedara nada.
  const sinDescontar = anticipos === null ? null : new Map(anticipos.map((a) => [a.orden_compra_id, a.monto]))
  // El nombre de cada OC, para decir de cuál salió lo pagado a cuenta que tomó una factura (`compra` del pago).
  const nombresDeOc = new Map(todas.map((f) => [f.id, nombreDe(f)]))
  const ocFacturadaDe = (f: Fila) => f.facturas.flatMap((x) => (control.get(x.id)?.ordenes ?? []).filter((o) => o.id === f.id))[0]
  const hayFiltros = Boolean(busqueda || tipo || situacion)
  // El aviso del Excel (`?excel=`) es de una sola vuelta: los filtros y la paginación no lo arrastran.
  const { excel: avisoDelExcel, ...filtrosDeLaLista } = params
  // Si el Excel no sale, se vuelve a lo que se estaba viendo: la situación con que abrió el puesto también.
  const filtrosDelExcel = {
    ...Object.fromEntries(FILTROS_QUE_VUELVEN.flatMap((clave) => (texto(params[clave]) ? [[clave, texto(params[clave])]] : []))),
    ...(vista === 'sin-excepcion' ? {} : { situacion: vista }),
  }
  const todasEnPie = busca ? `Todas (${delTipo.length})` : `Todas las vigentes (${delTipo.filter((f) => enLaVista(f, 'todas')).length})`
  // Lo buscado existe, pero no en lo que está puesto arriba (se llega con «Esperan su factura» desde «Te toca»):
  // decir solo que no hay ninguna era decir que la orden no existe.
  const fueraDelFiltro = busca && filas.length === 0 ? buscadas.length : 0
  const vacio: { titulo: string; descripcion: string; accion?: ReactNode } =
    todas.length === 0
      ? {
          titulo: 'Todavía no hay órdenes de compra ni de servicio',
          descripcion: 'Cuando Logística emita la primera, sale aquí con su RQ, su aprobación, su factura y su pago.',
        }
      : fueraDelFiltro > 0
        ? {
            titulo: `Nada de lo que buscas está en ${[
              situaciones.find((s) => s.valor === situacion)?.etiqueta,
              tipo ? (tipo === 'OC' ? 'Órdenes de compra' : 'Órdenes de servicio') : null,
            ]
              .flatMap((e) => (e ? [`«${e}»`] : []))
              .join(' y ')}`,
            descripcion: fueraDelFiltro === 1 ? 'Hay una orden con esa búsqueda fuera de ese filtro.' : `Hay ${cantidad(fueraDelFiltro)} órdenes con esa búsqueda fuera de ese filtro.`,
            accion: (
              <EnlaceBoton href={`${RUTA}?${new URLSearchParams({ q: busqueda })}`} variante="contorno" tamano="sm" data-ver-fuera-del-filtro>
                {fueraDelFiltro === 1 ? 'Verla' : 'Verlas'}
              </EnlaceBoton>
            ),
          }
      : situacion === 'incompletas' && !busqueda && !tipo
        ? {
            titulo: 'Ninguna orden incompleta',
            descripcion: 'Cada OC y OS en pie tiene su factura o comprobante, su guía, su detracción y su nota de crédito, si las lleva.',
          }
        : situacion === 'guia' && !busqueda && !tipo
        ? {
            titulo: 'No hay guías de remisión por cargar',
            descripcion: 'Cuando Logística ponga una OC en la lista del conductor, sale aquí con su peso para que cargues su guía.',
          }
        : situacion === 'por-facturar' && !busqueda && !tipo
          ? { titulo: 'Ninguna orden espera su factura', descripcion: 'Las demás están en «Todas las vigentes».' }
          : situacion === 'por-pagar' && !busqueda && !tipo
            ? { titulo: 'Ninguna orden por pagar', descripcion: 'Las demás están en «Todas las vigentes».' }
            : { titulo: 'Ninguna orden con ese filtro', descripcion: 'Borra la búsqueda o elige «Todas».' }

  return (
    <>
      <IrALaTarjetaDelAviso siNoEsta="La orden del aviso no está en lo que se ve aquí: ya tiene lo que faltaba, o está en otra página o filtro. Búscala por su número." />
      <div className="mb-5 space-y-3">
        {papeles === null && (
          <p role="alert" className="text-sm text-peligro">
            No se pudo leer qué documento falta en cada orden: «Incompletas» y los días de espera no salen. Recarga la página para volver a intentar.
          </p>
        )}
        {sinFirmar && (
          <p role="alert" className="text-sm text-peligro">
            No se pudieron preparar los enlaces de algunos documentos: salen sin enlace. Recarga la página para volver a intentar.
          </p>
        )}
        {((guiasPorCargar > 0 && situacion !== 'guia') || (sinFactura > 0 && situacion !== 'por-facturar')) && (
          <p className="flex flex-wrap gap-x-4 text-sm text-aviso">
            {guiasPorCargar > 0 && situacion !== 'guia' && (
              <Link href={`${RUTA}?situacion=guia`} className={`${toque} gap-1.5 font-medium hover:underline`}>
                <FileUp aria-hidden className="size-4" />
                {guiasPorCargar === 1 ? 'Una guía de remisión por cargar' : `${cantidad(guiasPorCargar)} guías de remisión por cargar`}
              </Link>
            )}
            {sinFactura > 0 && situacion !== 'por-facturar' && (
              <Link href={`${RUTA}?situacion=por-facturar`} className={`${toque} gap-1.5 font-medium hover:underline`}>
                <Receipt aria-hidden className="size-4" />
                {sinFactura === 1 ? 'Una orden espera su factura' : `${cantidad(sinFactura)} órdenes esperan su factura`}
              </Link>
            )}
          </p>
        )}
        <BuscadorSimple ruta={RUTA} etiqueta="Buscar orden" marcador="OC, OS, RQ, código, proveedor o factura" />
        <PastillaFiltro
          ruta={RUTA}
          clave="tipo"
          params={filtrosDeLaLista}
          activo={texto(params.tipo) || null}
          etiqueta="Qué órdenes mostrar"
          opciones={[
            { valor: null, etiqueta: `Compra y servicio (${enSuSituacion.length})` },
            { valor: 'oc', etiqueta: `Órdenes de compra (${enSuSituacion.filter((f) => f.tipo === 'OC').length})` },
            { valor: 'os', etiqueta: `Órdenes de servicio (${enSuSituacion.filter((f) => f.tipo === 'OS').length})` },
          ]}
        />
        <PastillaFiltro
          ruta={RUTA}
          clave="situacion"
          params={filtrosDeLaLista}
          activo={situacion ?? (propia ? 'todas' : null)}
          etiqueta="En qué van"
          opciones={[
            { valor: propia ? 'todas' : null, etiqueta: todasEnPie },
            ...situaciones.map((s) => ({ valor: s.valor, etiqueta: `${s.etiqueta} (${delTipo.filter((f) => enSituacion(f, s.valor)).length})` })),
          ]}
        />
        {/* Se baja una vez al mes: en el teléfono va plegado, que empujaba la primera orden. Con su aviso, abierto. */}
        <FiltrosPlegables key={texto(avisoDelExcel) || 'sin-aviso'} activos={0} abierto={Boolean(avisoDelExcel)} etiqueta="Descargar el Excel del mes" data-excel-del-mes>
          <ExcelDelMes
            mes={mes}
            aviso={avisoDelExcel === 'mes' ? 'mes' : avisoDelExcel === 'fallo' ? 'fallo' : null}
            filtros={filtrosDelExcel}
          />
        </FiltrosPlegables>
      </div>

      {/* Hasta 1280 px, una ficha por orden con cada parte bajo su rótulo (entrega
          6 del plan de orden y diseño). En el teléfono las partes iban sueltas, sin
          decir cuál era cuál; y entre 640 y 1279 la tabla de siete columnas se
          salía 343 px de su tarjeta, con los documentos y el pago fuera de la vista. */}
      <div className="xl:hidden">
        {visibles.length === 0 ? (
          <Tarjeta>
            <SinDatos enTabla={false} titulo={vacio.titulo} descripcion={vacio.descripcion} accion={vacio.accion} />
          </Tarjeta>
        ) : (
          <Tarjeta className="overflow-hidden">
            <ul className="divide-y divide-borde" aria-label="Órdenes de compra y de servicio">
              {visibles.map((f) => (
                <li key={f.id} className="space-y-3 px-4 py-3" data-orden-telefono={nombreDe(f)} data-fila-de={f.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <NumeroDeOrden f={f} acceso={acceso} />
                      <p className="text-sm text-texto">
                        <NombreProveedor proveedor={f.proveedor} acceso={acceso} />
                      </p>
                      {/* Como en la tabla: antes la ficha solo la decía si la OC no tenía número. */}
                      {f.referencia && f.referencia !== f.numero && (
                        <p className="text-xs text-texto-suave">Ref. del proveedor: {f.referencia}</p>
                      )}
                    </div>
                    <Total f={f} />
                  </div>
                  <FichaDeLaOrden f={f} urls={urls} acceso={acceso} control={control} sinDescontar={sinDescontar ? (sinDescontar.get(f.id) ?? 0) : null} nombresDeOc={nombresDeOc} ocFacturada={ocFacturadaDe(f)} sePudoLeer={papeles !== null} />
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}
      </div>

      <Tarjeta className="hidden overflow-hidden xl:block">
        <Tabla aria-label="Órdenes de compra y de servicio: de dónde salen, su aprobación, sus documentos y su pago">
          <TablaCabecera>
            <tr>
              <TH>Orden</TH>
              {/* «De dónde sale» espera a 1440 px: a 1280 la tabla se salía 87 px, y a 1400 cabía
                  con 2 px de holgura. Hasta ahí va bajo la orden. */}
              <TH className="hidden min-[1440px]:table-cell">De dónde sale</TH>
              <TH>Proveedor</TH>
              <TH className="text-right">Total</TH>
              <TH>En qué va</TH>
              <TH>Documentos</TH>
              <TH>Pago</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {visibles.length === 0 ? (
              <SinDatos colSpan={7} titulo={vacio.titulo} descripcion={vacio.descripcion} accion={vacio.accion} />
            ) : (
              visibles.map((f) => (
                <TR key={f.id} data-orden={nombreDe(f)} data-fila-de={f.id}>
                  <TD className="min-w-36 align-top">
                    <NumeroDeOrden f={f} acceso={acceso} />
                    <div className="mt-1 min-[1440px]:hidden" data-origen-en-fila>
                      <Origen f={f} acceso={acceso} />
                    </div>
                  </TD>
                  <TD className="hidden min-w-32 align-top min-[1440px]:table-cell">
                    <Origen f={f} acceso={acceso} />
                  </TD>
                  <TD className="min-w-36 align-top">
                    <NombreProveedor proveedor={f.proveedor} acceso={acceso} />
                    {f.referencia && f.referencia !== f.numero && (
                      <p className="mt-0.5 max-w-48 text-xs text-texto-suave">Ref. del proveedor: {f.referencia}</p>
                    )}
                  </TD>
                  <TD className="align-top">
                    <Total f={f} />
                  </TD>
                  <TD className="align-top">
                    <EnQueVa f={f} />
                  </TD>
                  <TD className="min-w-44 align-top">
                    <Documentos f={f} urls={urls} acceso={acceso} ocFacturada={ocFacturadaDe(f)} />
                  </TD>
                  <TD className="min-w-40 align-top">
                    <Pago f={f} urls={urls} acceso={acceso} control={control} sinDescontar={sinDescontar ? (sinDescontar.get(f.id) ?? 0) : null} nombresDeOc={nombresDeOc} />
                  </TD>
                </TR>
              ))
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <div className="mt-4">
        <Paginacion ruta={RUTA} pagina={pagina} paginas={paginas} total={filas.length} porPagina={POR_PAGINA} params={filtrosDeLaLista} />
      </div>
      {hayFiltros && filas.length > 0 && (
        <p className="mt-2 text-xs text-texto-suave">
          {filas.length === 1 ? 'Una orden' : `${cantidad(filas.length)} órdenes`} con ese filtro, de {cantidad(todas.length)}.
        </p>
      )}
    </>
  )
}

/**
 * Lo pagado a cuenta que tomó una factura, por la OC de la que salió: la del pago (`compra`), y si no
 * está entre las que se leyeron, la que nombra su referencia («Pago a cuenta de la OC-… del …»).
 */
function anticiposPorOc(
  pagos: { monto: number; referencia: string | null; compra: string | null }[],
  nombres: Map<string, string>,
): { clave: string; compra: string | null; oc: string | null; monto: number }[] {
  const porOc = new Map<string, { clave: string; compra: string | null; oc: string | null; monto: number }>()
  for (const p of pagos) {
    const oc = (p.compra && nombres.get(p.compra)) || (/^Pago a cuenta de la (.+?) del \d/.exec(p.referencia ?? '')?.[1] ?? null)
    const clave = p.compra ?? oc ?? ''
    const antes = porOc.get(clave)
    porOc.set(clave, { clave, compra: p.compra, oc, monto: Math.round(((antes?.monto ?? 0) + p.monto) * 100) / 100 })
  }
  return [...porOc.values()]
}

/**
 * El número de la OC o de la OS. Las OC de antes de la serie OC-…-MW no tienen
 * número propio: su referencia es la cotización del proveedor y no se muestra
 * como si fuera el número (así salía «OC-0001» en Adquisiciones).
 */
function nombreDe(f: CompraTrazada) {
  return f.numero ?? (f.tipo === 'OC' ? 'OC sin número' : 'OS sin número')
}

function NumeroDeOrden({ f, acceso }: { f: CompraTrazada; acceso: Acceso }) {
  // El PDF de la OC no sale si Gerencia la rechazó; la que espera sale con la marca POR APROBAR y la anulada con la suya (compras/[id]/pdf).
  const conPdf = f.tipo === 'OC' && acceso.oc && compraConPdf(f.aprobacion)
  return (
    <div className="space-y-0.5">
      <p className="flex flex-wrap items-center gap-1.5">
        <Insignia tono={f.tipo === 'OC' ? 'neutro' : 'info'}>{f.tipo}</Insignia>
        {conPdf ? (
          <a href={`/compras/${f.id}/pdf`} target="_blank" rel="noopener" className={`tabular whitespace-nowrap ${toque} ${enlace}`}>
            {nombreDe(f)}
          </a>
        ) : (
          <span className="tabular font-medium whitespace-nowrap">{nombreDe(f)}</span>
        )}
      </p>
      <p className="text-xs text-texto-suave">
        <span className="tabular">{fecha(f.creado_en)}</span>
        {f.emitido_por && ` · ${f.emitido_por}`}
      </p>
      {f.tipo === 'OS' && f.descripcion && <p className="line-clamp-2 max-w-56 text-xs text-texto-suave">{f.descripcion}</p>}
    </div>
  )
}

/**
 * Las partes de la orden en su ficha. A la vista va lo que se trabaja: en qué va,
 * el pago y los documentos mientras falte alguno. Su origen, y los documentos ya
 * completos, van plegados: abiertos, cada ficha medía más de media pantalla del
 * teléfono y lo pendiente no se distinguía.
 */
function FichaDeLaOrden({ f, urls, acceso, control, sinDescontar, nombresDeOc, ocFacturada, sePudoLeer }: {
  f: Fila; urls: Map<string, string>; acceso: Acceso; control: Map<string, ControlDeFactura>; sinDescontar: number | null; nombresDeOc: Map<string, string>
  ocFacturada: OrdenDeFactura | undefined; sePudoLeer: boolean
}) {
  const vigentes = f.documentos.filter((d) => !d.anulado_en)
  const alDia = documentosAlDia(
    { ...f, comprobantes: f.facturas.length + vigentes.filter((d) => d.tipo === 'FACTURA' || d.tipo === 'COMPROBANTE').length },
    sePudoLeer,
  )
  const documentos = (
    <ConRotulo rotulo="Documentos">
      <Documentos f={f} urls={urls} acceso={acceso} ocFacturada={ocFacturada} />
    </ConRotulo>
  )
  return (
    <>
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <ConRotulo rotulo="En qué va">
          <EnQueVa f={f} />
        </ConRotulo>
        {!alDia && documentos}
        <ConRotulo rotulo="Pago">
          <Pago f={f} urls={urls} acceso={acceso} control={control} sinDescontar={sinDescontar} nombresDeOc={nombresDeOc} />
        </ConRotulo>
      </dl>
      <Pliegue
        data-origen-de-la-orden={f.id}
        titulo={
          <>
            {alDia ? 'De dónde sale y documentos' : 'De dónde sale'}
            <span className="block text-xs font-normal [overflow-wrap:anywhere] text-texto-suave">{origenEnTexto(f)}</span>
          </>
        }
      >
        <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <ConRotulo rotulo="De dónde sale">
            <Origen f={f} acceso={acceso} />
          </ConRotulo>
          {alDia && documentos}
        </dl>
      </Pliegue>
    </>
  )
}

/** De dónde sale la orden que no atiende ningún RQ. */
function sinRequerimiento(f: CompraTrazada) {
  if (f.tipo === 'OS') return 'Sin RQ: servicio'
  if (f.origen !== 'REQUERIMIENTO') return 'Compra directa'
  // Las compras de antes de los RQ no siempre tienen código: no se promete uno que no está.
  return f.codigos.length > 0 ? 'Requerimiento del código interno' : 'Solicitud de antes de los RQ'
}

/** Lo mismo que `Origen`, en una línea: se lee sin abrir el pliegue. */
function origenEnTexto(f: CompraTrazada) {
  const primero = (textos: string[]) => (textos.length > 1 ? `${textos[0]} y ${textos.length - 1} más` : textos[0])
  return [f.requerimientos.length > 0 ? primero(f.requerimientos.map((r) => r.numero)) : sinRequerimiento(f), primero(f.codigos), primero(f.areas)]
    .filter(Boolean)
    .join('\u00a0· ')
}

/** De dónde sale: los RQ que atiende, el código interno y el área. */
function Origen({ f, acceso }: { f: CompraTrazada; acceso: Acceso }) {
  return (
    <div className="space-y-0.5 text-xs">
      {f.requerimientos.length > 0 ? (
        <p className="flex flex-wrap gap-x-2">
          {f.requerimientos.map((rq) =>
            acceso.rq ? (
              <Link key={rq.id} href={`/requerimientos?rq=${rq.id}`} className={`tabular whitespace-nowrap ${toque} ${enlace}`}>
                {rq.numero}
              </Link>
            ) : (
              <span key={rq.id} className="tabular whitespace-nowrap">
                {rq.numero}
              </span>
            ),
          )}
        </p>
      ) : (
        <p className="text-texto-suave">{sinRequerimiento(f)}</p>
      )}
      {f.codigos.length > 0 && (
        <p className="flex flex-wrap gap-x-2">
          {f.codigos.map((c) =>
            acceso.codigo && c !== 'PLANTA' ? (
              <Link key={c} href={`/codigos-internos/detalle?codigo=${encodeURIComponent(c)}`} className={`tabular ${toque} ${enlace}`}>
                {c}
              </Link>
            ) : (
              <span key={c} className="tabular text-texto">
                {c}
              </span>
            ),
          )}
        </p>
      )}
      {f.areas.length > 0 && <p className="text-texto-suave">{f.areas.join(', ')}</p>}
    </div>
  )
}

function NombreProveedor({ proveedor, acceso }: { proveedor: string; acceso: Acceso }) {
  return acceso.proveedor ? (
    <Link href={`/proveedores?q=${encodeURIComponent(proveedor)}`} className={`${toque} ${enlace}`}>
      {proveedor}
    </Link>
  ) : (
    <>{proveedor}</>
  )
}

/** El total impreso, con IGV si va con factura, y cómo se paga. */
function Total({ f }: { f: CompraTrazada }) {
  return (
    <div className="shrink-0 text-right">
      <p className="tabular font-semibold whitespace-nowrap text-texto">
        {f.total === null ? '—' : f.sin_precio ? <span className="font-normal text-aviso">Precio pendiente</span> : moneda(f.total, codigo(f.moneda))}
      </p>
      {/* Cada pieza entera y la línea puede partirse entre las dos: «Crédito a 30 días · sin factura»
          de un tirón pedía 181 px de columna. */}
      <p className="text-xs text-texto-suave">
        <span className="whitespace-nowrap">{condicionDePago(f.condicion_pago, f.dias_credito)}</span>
        {/* La que iba con boleta y el proveedor entregó factura ya no es «sin factura». */}
        {f.tipo === 'OC' && f.con_factura === false && (
          <>
            {' '}
            ·{' '}
            <span className="whitespace-nowrap">
              {f.facturas.length > 0 || f.documentos.some((d) => d.tipo === 'FACTURA' && !d.anulado_en) ? 'iba con boleta' : 'sin factura'}
            </span>
          </>
        )}
      </p>
    </div>
  )
}

/** La aprobación de Gerencia y en qué va: el recojo y el almacén de la OC, la ejecución de la OS. */
function EnQueVa({ f }: { f: CompraTrazada }) {
  const aprobacion = definir(APROBACION_COMPRA, f.aprobacion)
  const detenida = compraDetenida(f.aprobacion)
  const avance =
    f.tipo === 'OS'
      ? f.estado && f.estado !== 'EMITIDA'
        ? definir(ESTADO_SERVICIO, f.estado)
        : null
      : detenida
        ? null
        : situacionCompra({ aprobacion: f.aprobacion, recojo: f.recojo, entregado_almacen_en: f.entregado_almacen_en, validacion: f.ingreso, area: f.area_que_compra, recibida_en: f.recibida_en })
  return (
    <div className="flex flex-wrap items-start gap-1 sm:flex-col">
      <Insignia tono={aprobacion.tono}>{aprobacion.etiqueta}</Insignia>
      {/* La fecha va pegada a la aprobación: debajo del avance parecía la del recojo. */}
      {f.aprobado_en && f.aprobacion === 'APROBADA' && <span className="tabular text-xs text-texto-suave">el {fecha(f.aprobado_en)}</span>}
      {avance && <Insignia tono={avance.tono}>{avance.etiqueta}</Insignia>}
      {f.aprobacion === 'RECHAZADA' && f.motivo_rechazo && <p className="w-full max-w-48 text-xs text-texto-suave">{f.motivo_rechazo}</p>}
      {f.anulado_en && (
        <p className="w-full max-w-48 text-xs text-texto-suave">
          Anulada el {fecha(f.anulado_en)}
          {f.motivo_anulacion && `: ${f.motivo_anulacion}`}
        </p>
      )}
    </div>
  )
}

function nombreDeComprobante(tipo: string) {
  return tipo === 'FACTURA_COMPRA' ? 'Factura' : definir(TIPO_COMPROBANTE, tipo).etiqueta
}

function Archivo({ url, de, children }: { url: string | undefined; de: Fila; children: ReactNode }) {
  // El texto va en un solo span: dentro del inline-flex de `toque`, el espacio
  // entre «Factura» y su número se perdía y se leía «FacturaF001-123».
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" data-visor-detalle={nombreDe(de)} className={`${toque} ${enlace}`}>
      <span>{children}</span>
    </a>
  ) : (
    <span className="font-medium text-texto">{children}</span>
  )
}

/** La boleta de una parte: lo que dice y lo que Tesorería le pagó (migración 20261022200000). */
function DeUnaParte({ d, m }: { d: Documento; m: CodigoMoneda }) {
  const monto = d.monto_de_la_parte ?? 0
  const pagado = (d.pagos_de_la_parte ?? []).reduce((suma, p) => suma + p.monto, 0)
  return (
    <span className="tabular text-texto-suave">
      {' · una parte, '}
      <span className="whitespace-nowrap">{moneda(monto, m)}</span>
      {pagado >= monto ? ' · pagada' : pagado > 0 ? <> · pagado <span className="whitespace-nowrap">{moneda(pagado, m)}</span></> : ' · por pagar'}
    </span>
  )
}

/**
 * Los documentos de la orden: la factura que registró Contabilidad, los PDF que
 * adjuntó Logística con su tipo (la cotización, la boleta…), la guía de
 * remisión y, de la OS, su factura y su contrato, y el número del comprobante
 * que Tesorería anotó al pagar si nadie adjuntó ese comprobante.
 */
function Documentos({
  f,
  urls,
  acceso,
  ocFacturada,
}: {
  f: Fila
  urls: Map<string, string>
  acceso: Acceso
  /** La OC como la da el control de su factura registrada: lo que falta facturar es sin lo que ya no llega. */
  ocFacturada: OrdenDeFactura | undefined
}) {
  // La factura que Contabilidad registró sobre el PDF que anexó Logística es un solo archivo.
  const deFacturas = new Set(f.facturas.flatMap((x) => (x.bucket === 'documentos-compras' && x.ruta ? [x.ruta] : [])))
  // La factura o la boleta que Logística anuló ya no cuenta: sale tachada, al final, con su motivo.
  const vigentes = f.documentos.filter((d) => !d.anulado_en)
  // Y la que registró con el número del anexo es la misma factura: va en su línea, con el «Anular» del anexo.
  const anexoDe = new Map<string, Documento>()
  for (const d of vigentes) if (d.factura && f.facturas.some((x) => x.id === d.factura?.id)) anexoDe.set(d.factura.id, d)
  const enSuFactura = new Set([...anexoDe.values()].map((d) => d.id))
  const adjuntos = f.documentos.filter((d) => !deFacturas.has(d.ruta) && !enSuFactura.has(d.id))
  const aprobada = f.aprobacion === 'APROBADA' || f.aprobacion === 'NO_REQUERIDA'
  // La boleta falta solo si tampoco llegó factura: el proveedor pudo entregar factura en vez de boleta.
  // La de antes, que se dio por pagada fuera del sistema, no la pide.
  const sinComprobante =
    f.tipo === 'OC' &&
    f.con_factura === false &&
    aprobada &&
    f.pago !== 'SIN_FACTURA' &&
    // La que no llegó y ya está cerrada no se paga: no trae boleta.
    f.pago !== 'NO_SE_PAGA' &&
    f.facturas.length === 0 &&
    !vigentes.some((d) => d.tipo === 'COMPROBANTE' || d.tipo === 'FACTURA')
  const faltaFacturar =
    f.tipo === 'OC' && f.con_factura && aprobada && f.facturas.some((x) => x.estado === 'REGISTRADA') && !f.facturada_entera && f.total !== null
  const adjuntados = new Set(f.documentos.flatMap((d) => (d.numero ? [d.numero] : [])))
  const comprobantesOs =
    f.tipo === 'OS' ? f.pagos.flatMap((p) => (p.comprobante && !adjuntados.has(p.comprobante) ? [p.comprobante] : [])) : []
  const tipos = f.tipo === 'OS' ? TIPO_DOCUMENTO_SERVICIO : TIPO_DOCUMENTO_COMPRA
  const porCargar = guiaPorCargar(f)
  // Qué documento falta y desde cuándo (Plan 10): la espera va junto a la línea que
  // ya lo decía (falta facturar, falta la boleta, la guía por cargar); lo que no
  // tenía línea, la suya. Y la detracción y la nota que ya están, que no salían.
  const falta = (documento: string) => f.papeles.find((p) => p.documento === documento && p.situacion !== 'ESTA')
  const yaDicho = (d: DocumentoDeLaCompra) =>
    (d.documento === 'FACTURA' && d.situacion === 'EN_PARTE' && faltaFacturar) ||
    (d.documento === 'BOLETA' && sinComprobante) ||
    (d.documento === 'GUIA' && porCargar && f.peso_kg !== null)
  const otrasFaltas = documentosQueFaltan(f.papeles).filter((d) => !yaDicho(d))
  const yaEstan = f.papeles.filter((d) => d.situacion === 'ESTA' && (d.documento === 'DETRACCION' || d.documento === 'NOTA_CREDITO'))
  const vacio =
    f.facturas.length === 0 && adjuntos.length === 0 && !f.guia && !porCargar && comprobantesOs.length === 0 && !sinComprobante && !faltaFacturar &&
    otrasFaltas.length === 0 && yaEstan.length === 0

  return (
    <ul className="space-y-1 text-xs">
      {otrasFaltas.map((d) => (
        <li key={d.documento} className="space-y-1" data-falta={d.documento}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-aviso">
            <span>{textoDelDocumento(d)}</span>
            <DiasEnEspera dias={d.dias} desde={d.desde} />
          </p>
          {/* La OC que el conductor ya dejó sin guía: se carga igual (Plan 10, auditoría). */}
          {d.documento === 'GUIA' && acceso.cargaGuia && !f.guia && f.peso_kg !== null && (
            <CargarGuia
              ordenCompraId={f.id}
              solicitudId={crypto.randomUUID()}
              numero={nombreDe(f)}
              peso={f.peso_kg}
              hoy={acceso.hoy}
              dejada={f.recojo === 'DEJADO'}
            />
          )}
        </li>
      ))}
      {f.facturas.map((x) => {
        const anexo = anexoDe.get(x.id)
        return (
          <li key={x.id} className="flex flex-wrap items-center gap-x-2">
            <span>
              <Archivo de={f} url={x.bucket && x.ruta ? urls.get(claveDeArchivo(x.bucket, x.ruta)) : undefined}>
                {nombreDeComprobante(x.tipo)} <span className="tabular">{x.numero}</span>
              </Archivo>
              {x.fecha && <span className="tabular text-texto-suave"> · {fecha(x.fecha)}</span>}
              {x.parcial && <span className="text-texto-suave"> · en parte</span>}
              {/* Registrada sin ligarla a esta OC, pero es la que le anexaron (Logística o el área que la compró): la OC se paga por ella. */}
              {x.anexada && <span className="text-texto-suave"> · por el anexo de {f.area_que_compra ?? 'Logística'}</span>}
              {x.estado === 'BORRADOR' && (
                <Insignia tono="aviso" className="ml-1">
                  En borrador
                </Insignia>
              )}
            </span>
            {anexo && <AnulaElAnexo f={f} d={anexo} acceso={acceso} />}
          </li>
        )
      })}
      {faltaFacturar && f.total !== null && (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-aviso" data-falta="FACTURA">
          <span>
            {/* Lo facturado puede pasar de lo que sí llegó: entonces no falta otra factura, falta la nota de crédito. */}
            {ocFacturada?.facturado_pasa
              ? 'Lo facturado pasa de lo que sí llegó: falta la nota de crédito'
              : `Falta facturar ${moneda(ocFacturada?.falta_facturar ?? Math.max(f.total - (f.facturado ?? 0), 0), codigo(f.moneda))}`}
          </span>
          <DiasEnEspera dias={falta('FACTURA')?.dias} desde={falta('FACTURA')?.desde} />
        </li>
      )}
      {adjuntos
        .filter((d) => !d.anulado_en)
        .map((d) => (
          <li key={d.id} title={d.nombre} className="flex flex-wrap items-center gap-x-2">
            <span>
              <Archivo de={f} url={urls.get(claveDeArchivo(bucketDelDocumento(f, d), d.ruta))}>
                {tipos[d.tipo] ?? d.tipo}
                {d.numero && <span className="tabular"> {d.numero}</span>}
              </Archivo>
              <span className="tabular text-texto-suave"> · {fecha(d.creado_en)}</span>
              {d.monto_de_la_parte !== null && <DeUnaParte d={d} m={codigo(f.moneda)} />}
            </span>
            <AnulaElAnexo f={f} d={d} acceso={acceso} />
          </li>
        ))}
      {sinComprobante && (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-aviso" data-falta="BOLETA">
          <span>Falta la boleta, nota de venta o recibo</span>
          <DiasEnEspera dias={falta('BOLETA')?.dias} desde={falta('BOLETA')?.desde} />
        </li>
      )}
      {(f.papeles.some((d) => d.documento === 'COMPROBANTE' && d.situacion === 'POR_REGISTRAR') ? [] : comprobantesOs).map((c, i) => (
        <li key={`${c}-${i}`} className="text-texto">
          Comprobante <span className="tabular">{c}</span> <span className="text-texto-suave">(anotado al pagar)</span>
        </li>
      ))}
      {f.guia && (
        <li className="flex flex-wrap items-center gap-x-2">
          <a href={`/compras/guia/${f.guia.id}`} target="_blank" rel="noopener" className={`${toque} ${enlace}`}>
            <span>
              Guía de remisión <span className="tabular">{f.guia.numero}</span>
            </span>
          </a>
          {/* También la de una OC ya dejada: desde que se carga después (Plan 10), un número mal escrito no tendría corrección. */}
          {acceso.cargaGuia && <AnularGuia id={f.guia.id} numero={f.guia.numero} dejada={f.recojo === 'DEJADO'} />}
        </li>
      )}
      {porCargar && f.peso_kg !== null && (
        <li className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-aviso" data-falta="GUIA">
            <span>
              Guía de remisión por cargar · <span className="tabular">{cantidad(f.peso_kg)} kg</span>
            </span>
            <DiasEnEspera dias={falta('GUIA')?.dias} desde={falta('GUIA')?.desde} />
          </p>
          {acceso.cargaGuia && (
            <CargarGuia ordenCompraId={f.id} solicitudId={crypto.randomUUID()} numero={nombreDe(f)} peso={f.peso_kg} hoy={acceso.hoy} />
          )}
        </li>
      )}
      {adjuntos
        .filter((d) => d.anulado_en)
        .map((d) => (
          <li key={d.id} title={d.nombre} className="text-texto-tenue">
            <span className="line-through">
              <Archivo de={f} url={urls.get(claveDeArchivo(bucketDelDocumento(f, d), d.ruta))}>
                {tipos[d.tipo] ?? d.tipo}
                {d.numero && <span className="tabular"> {d.numero}</span>}
              </Archivo>
            </span>
            <span> · anulada el {fecha(d.anulado_en)}</span>
            {d.motivo_anulacion && <span>: {d.motivo_anulacion}</span>}
          </li>
        ))}
      {yaEstan.map((d) => (
        <li key={d.documento} className="text-texto" data-esta={d.documento}>
          {textoDelDocumento(d)}
        </li>
      ))}
      {f.guias_anuladas > 0 && (
        <li className="text-texto-tenue">
          {f.guias_anuladas === 1 ? 'Una guía anulada' : `${f.guias_anuladas} guías anuladas`}
        </li>
      )}
      {vacio && <li className="text-texto-suave">Sin documentos adjuntos</li>}
    </ul>
  )
}

type Documento = CompraTrazada['documentos'][number]

/**
 * «Anular» la factura o la boleta que anexó Logística o, si la base lo
 * rechazaría (la factura ya pagada por un camino que quedaría libre para el
 * otro), por qué no y quién lo corrige: el botón no se ofrece para fallar
 * después de escribir el motivo.
 */
function AnulaElAnexo({ f, d, acceso }: { f: Fila; d: Documento; acceso: Acceso }) {
  if (!acceso.anulaAnexo || f.tipo !== 'OC' || (d.tipo !== 'FACTURA' && d.tipo !== 'COMPROBANTE')) return null
  // Lo que esa factura tomó del pago por la boleta, como lo cuenta la base al anular.
  const tomo = Boolean(d.factura && f.facturas.find((x) => x.id === d.factura?.id)?.pagos.some((p) => p.boleta))
  // Lo que la boleta aportó de verdad: lo pagado menos lo que el proveedor devolvió.
  const neto = f.pagos.reduce((suma, p) => suma + p.monto, 0) - f.devoluciones.filter((x) => !x.anulado_en).reduce((suma, x) => suma + x.monto, 0)
  const bloqueo = acceso.esAdmin ? null : bloqueoDelAnexo({ con_factura: f.con_factura, neto }, d, tomo)
  if (bloqueo) return <span className="basis-full text-texto-suave">{bloqueo}</span>
  // La boleta de una parte con un pago vigente: la base no la anula, ni al administrador, hasta que Tesorería anule ese pago.
  const pagadoDeLaParte = (d.pagos_de_la_parte ?? []).reduce((suma, p) => suma + p.monto, 0)
  if (d.monto_de_la_parte !== null && pagadoDeLaParte > 0) {
    return (
      <span className="basis-full text-texto-suave">
        No se anula: Tesorería ya le pagó {moneda(pagadoDeLaParte, codigo(f.moneda))}; primero Tesorería anula ese pago, con su motivo.
      </span>
    )
  }
  // La factura registrada que no alcanza para esta OC: si no es de esta OC, el que está mal es el anexo.
  const porRevisar = d.factura ? anexoPorRevisarAlAnular({ nombre: nombreDe(f), pagos: f.pagos }, d.factura) : null
  return (
    <AnularAnexo
      id={d.id}
      etiqueta={`${d.tipo === 'FACTURA' ? 'la factura' : 'la boleta'}${d.numero ? ` ${d.numero}` : ''}`}
      oc={nombreDe(f)}
      factura={d.tipo === 'FACTURA'}
      porRevisar={porRevisar}
      borrador={d.factura?.estado === 'BORRADOR' ? d.factura.numero : null}
    />
  )
}

/** Si ya se pagó: el estado, lo que falta y cada voucher; Tesorería salta a pagarla. */
function Pago({
  f,
  urls,
  acceso,
  control,
  sinDescontar,
  nombresDeOc,
}: {
  f: Fila
  urls: Map<string, string>
  acceso: Acceso
  control: Map<string, ControlDeFactura>
  /** Lo pagado a cuenta de esta OC con factura que ninguna factura tomó todavía (`anticipos_sin_descontar`); null si no se pudo leer. */
  sinDescontar: number | null
  nombresDeOc: Map<string, string>
}) {
  const estado = definir(ESTADO_PAGO, f.pago)
  const enPartes = f.documentos.some((d) => d.monto_de_la_parte !== null && !d.anulado_en)
  const registradas = f.facturas.filter((x) => x.estado === 'REGISTRADA')
  // La OC con boleta puede tener vouchers de su boleta y de su factura: cada uno dice de cuál es.
  const conBoleta = f.tipo === 'OC' && f.con_factura === false
  // La OC con factura pagada a cuenta (regla 24): lo que tomaron sus facturas, o las de otra OC del proveedor, es su anticipo.
  const aCuenta = f.tipo === 'OC' && f.con_factura === true
  const mOc = codigo(f.moneda)
  // Lo pagado de más de la boleta que el proveedor descontó de otra factura suya, por factura.
  const descontado = new Map<string, number>()
  for (const t of f.pagos.flatMap((p) => p.tomas)) {
    if (!t.de_la_compra) descontado.set(t.numero, (descontado.get(t.numero) ?? 0) + t.de_la_boleta)
  }
  return (
    <div className="space-y-1.5 text-xs">
      <Insignia tono={estado.tono} title={ESTADO_PAGO[f.pago]?.descripcion}>
        {estado.etiqueta}
      </Insignia>{' '}
      {registradas.map((x) => {
        const m = codigo(x.moneda)
        // Lo que la factura tomó sola del pago por la boleta: su voucher ya sale abajo, como el de la boleta.
        const tomado = x.pagos.filter((p) => p.boleta && !p.a_mano).reduce((suma, p) => suma + p.monto, 0)
        // Lo que Tesorería le pasó al cambio de la boleta de esta OC: en su moneda y lo que salió de la boleta.
        const alCambio = x.pagos.filter((p) => p.boleta && p.a_mano && p.compra === f.id)
        const enSuMoneda = alCambio.reduce((suma, p) => suma + p.monto, 0)
        const deLaBoleta = alCambio.reduce((suma, p) => suma + (p.de_la_boleta ?? 0), 0)
        // Y lo que se le descontó de lo pagado de más por la boleta de otra OC del proveedor.
        const deOtra = x.pagos.filter((p) => p.boleta && p.a_mano && p.compra !== f.id).reduce((suma, p) => suma + p.monto, 0)
        return (
          <div key={x.id} className="space-y-0.5">
            {registradas.length > 1 && <p className="tabular text-texto-suave">{x.numero}</p>}
            {x.saldo > 0 && (
              // Cada pieza entera, pero la línea puede partirse entre ellas: de un solo tirón,
              // «Saldo S/ 12,345.00 · pagado 45 %» pedía 250 px y sacaba la tabla de su tarjeta.
              <p className="tabular text-texto">
                {x.pagado > 0 ? 'Saldo' : 'Por pagar'} <span className="whitespace-nowrap">{moneda(x.saldo, m)}</span>
                {/* Lo pagado como parte de la factura (DKS, 27/10/2026: porcentaje y costo). */}
                {(x.pagado ?? 0) > 0 && (
                  <span className="text-texto-suave">
                    {' '}
                    · <span className="whitespace-nowrap">pagado {porcentaje(parteDe(x.pagado, x.total))}</span>
                  </span>
                )}
              </p>
            )}
            {/* La factura que pasa el total de sus OC sin que nadie lo diga: el aviso de Contabilidad va en su pestaña, y aquí no se veía (27/10/2026).
                Se mide contra todas sus OC (`adquisiciones_control`): con una factura de dos OC, compararla con una sola decía que la pasaba. */}
            {f.tipo === 'OC' && (() => {
              const c = control.get(x.id)
              if (c && cobraLoQueNoLlego(c) > 0) {
                return (
                  <p className="text-aviso">
                    La factura cobra <span className="tabular whitespace-nowrap">{moneda(cobraLoQueNoLlego(c), m)}</span> de lo que no llegó
                  </p>
                )
              }
              if (hayQueRevisarLoQueNoLlego(c)) return <p className="text-aviso">Revisa si la factura cobra lo que no llegó</p>
              if (!c || c.control !== 'NO_CALZA' || c.diferencia === null || c.diferencia <= 0.005 || c.total_oc === null) return null
              const parte = parteDe(c.diferencia, c.total_oc)
              return (
                <p className="text-aviso">
                  La factura pasa {c.ordenes.length > 1 ? `sus ${c.ordenes.length} OC` : 'la OC'} en{' '}
                  <span className="tabular whitespace-nowrap">{moneda(c.diferencia, m)}</span>
                  {parte !== null && ` (${porcentaje(parte)})`}
                </p>
              )
            })()}
            {tomado > 0 && !aCuenta && (
              <p className="tabular text-texto-suave">
                Tomó <span className="whitespace-nowrap">{moneda(tomado, m)}</span> del pago por la boleta
              </p>
            )}
            {/* Lo pagado a cuenta que tomó, con la OC de la que salió cada anticipo (regla 24: puede ser otra OC del proveedor). */}
            {tomado > 0 &&
              aCuenta &&
              anticiposPorOc(
                x.pagos.filter((p) => p.boleta && !p.a_mano),
                nombresDeOc,
              ).map(({ clave, compra, oc, monto }) => (
                <p key={clave} className="tabular text-texto-suave" data-tomo-anticipo-de={oc ?? ''}>
                  Tomó <span className="whitespace-nowrap">{moneda(monto, m)}</span> de lo pagado a cuenta
                  {compra === f.id || (!compra && oc === nombreDe(f)) ? (
                    ' de esta OC'
                  ) : oc ? (
                    <>
                      {' '}
                      de la <span className="whitespace-nowrap">{oc}</span>, otra OC del proveedor
                    </>
                  ) : null}
                </p>
              ))}
            {enSuMoneda > 0 && (
              <p className="tabular text-texto-suave">
                Tomó al cambio <span className="whitespace-nowrap">{moneda(enSuMoneda, m)}</span> (
                <span className="whitespace-nowrap">{moneda(deLaBoleta, mOc)}</span>) del pago por la boleta
              </p>
            )}
            {deOtra > 0 && (
              <p className="tabular text-texto-suave">
                Se le descontaron <span className="whitespace-nowrap">{moneda(deOtra, m)}</span> de lo pagado de más por la boleta de otra OC
              </p>
            )}
            <Vouchers
              f={f}
              pagos={x.pagos.filter((p) => !p.boleta).map((p) => ({ ...p, moneda: x.moneda }))}
              bucket={() => BUCKET_PAGOS_FACTURAS}
              urls={urls}
              rotulo={conBoleta ? 'Voucher de la factura' : 'Voucher'}
            />
            {/* La factura en otra moneda no toma sola lo pagado por la boleta ni se paga encima: Tesorería se lo pasa al cambio antes. */}
            {x.espera_boleta ? (
              <p className="text-texto-suave">
                Va en {x.moneda === 'USD' ? 'dólares' : 'soles'}: no toma sola lo pagado por la boleta; Tesorería lo pasa al cambio antes de pagarla.
              </p>
            ) : (
              acceso.porPagar &&
              x.saldo > 0 && (
                <Link href={`/tesoreria/por-pagar#factura-${x.id}`} className={`${toque} ${enlace}`}>
                  {acceso.porPagar === 'pagar' ? 'Pagar en Cuentas por pagar' : 'Ver en Cuentas por pagar'}
                </Link>
              )
            )}
          </div>
        )
      })}
      {/* La OS y, desde la migración 20261020210000, la OC con boleta: Tesorería las paga sin factura registrada. */}
      <Vouchers f={f} pagos={f.pagos} bucket={(p) => bucketDelPago(f, p)} urls={urls} rotulo={conBoleta ? 'Voucher de la boleta' : 'Voucher'} />
      {[...descontado].map(([numero, monto]) => (
        <p key={numero} className="tabular text-texto-suave" data-descontado-de={numero}>
          <span className="whitespace-nowrap">{moneda(monto, mOc)}</span> de lo {aCuenta ? 'pagado a cuenta' : 'pagado de más'} se descontaron de la
          factura <span className="whitespace-nowrap">{numero}</span>
          {aCuenta && ', que no es de esta OC'}.
        </p>
      ))}
      {/* El pendiente de Contabilidad (regla 24): Tesorería pagó a cuenta sin esperar la factura y queda algo sin descontar. */}
      {aCuenta && sinDescontar === null && f.pagos.length > 0 && (
        <p className="text-texto-suave" data-sin-descontar="sin-leer">
          No se pudo leer cuánto de lo pagado a cuenta sigue sin descontar: vuelve a cargar la pantalla en un momento.
        </p>
      )}
      {aCuenta && sinDescontar !== null && sinDescontar > 0.005 && (
        <p className="text-texto" data-sin-descontar>
          Tesorería pagó a cuenta sin esperar la factura: <span className="tabular whitespace-nowrap font-medium">{moneda(sinDescontar, mOc)}</span>{' '}
          siguen sin descontar. Los descuenta sola la próxima factura de este proveedor que registre Contabilidad.
        </p>
      )}
      {/* Lo que el proveedor devolvió, con su constancia; la anulada, tachada. */}
      {f.devoluciones.length > 0 && (
        <ul className="space-y-0.5">
          {f.devoluciones.map((d) => (
            <li key={d.id} className={d.anulado_en ? 'text-texto-tenue' : undefined}>
              <span className={d.anulado_en ? 'line-through' : undefined}>
                <span className="tabular">
                  Devolución del {fecha(d.fecha)} · <span className="whitespace-nowrap">{moneda(d.monto, codigo(d.moneda))}</span>
                  {d.deja_pagada && ' · con lo que quedaba, la OC quedó pagada'}
                </span>{' '}
                <Archivo de={f} url={urls.get(claveDeArchivo(BUCKET_PAGOS_COMPRAS, d.archivo_ruta))}>Constancia de la devolución</Archivo>
              </span>
              {d.anulado_en && <span> · anulada{d.motivo_anulacion ? `: ${d.motivo_anulacion}` : ''}</span>}
            </li>
          ))}
        </ul>
      )}
      {f.tipo === 'OS' && acceso.pagosServicio && (f.pago === 'POR_PAGAR' || f.pago === 'PAGO_PARCIAL') && (
        <Link href="/tesoreria/pagos-de-servicio" className={`${toque} ${enlace}`}>
          {acceso.pagosServicio === 'pagar' ? 'Pagar en Pagos de servicio' : 'Ver en Pagos de servicio'}
        </Link>
      )}
      {f.tipo === 'OC' && f.con_factura === false && acceso.porPagar === 'pagar' && (
        <PasarCompraATesoreria compraId={f.id} numero={nombreDe(f)} fueraDelSistema={f.pago === 'SIN_FACTURA'} />
      )}
      {f.tipo === 'OC' && f.con_factura === false && !f.facturas.some((x) => x.estado === 'REGISTRADA') && acceso.porPagar && (f.pago === 'POR_PAGAR' || f.pago === 'PAGO_PARCIAL') && (
        <Link href={`/tesoreria/por-pagar#compra-${f.id}`} className={`${toque} ${enlace}`}>
          {acceso.porPagar === 'pagar' ? 'Pagar en Cuentas por pagar' : 'Ver en Cuentas por pagar'}
        </Link>
      )}
      {/* Pagada por su boleta y su factura no tomó todo ese pago: lo que falta es pedir la devolución. */}
      {/* Pagada de más entre su factura y sus boletas de una parte (migración 20261022200000): no hay pago directo que devolver. */}
      {f.tipo === 'OC' && f.pago === 'PAGADA_DE_MAS' && enPartes && (
        <p className="text-xs text-texto-suave">
          Se pagó de más entre su factura y sus boletas de una parte: Contabilidad pide al proveedor la nota de crédito contra la factura.
        </p>
      )}
      {f.tipo === 'OC' && f.pago === 'PAGADA_DE_MAS' && !enPartes && (acceso.porPagar ? (
        <Link href={`/tesoreria/por-pagar#compra-${f.id}`} className={`${toque} ${enlace}`}>
          {acceso.porPagar === 'pagar' ? 'Pedir la devolución en Cuentas por pagar' : 'Ver en Cuentas por pagar'}
        </Link>
      ) : (
        <p className="text-xs text-texto-suave">Tesorería pide al proveedor la devolución de lo pagado de más.</p>
      ))}
      {/* La factura anexada no alcanza para esta OC: si no es suya, el que está mal es el anexo, y lo anula Logística en Documentos
          (también el de la OC de un área: el área anexa, pero no anula). */}
      {f.tipo === 'OC' && f.pago === 'ANEXO_POR_REVISAR' && (
        <p className="text-xs text-texto-suave">
          {f.area_que_compra
            ? `${f.area_que_compra} anexó esta factura: si no es de esta OC, Logística la anula en sus documentos.`
            : 'Logística revisa la factura que anexó: si no es de esta OC, la anula en sus documentos.'}
        </p>
      )}
    </div>
  )
}

function Vouchers({
  pagos,
  bucket,
  urls,
  rotulo,
  f,
}: {
  f: Fila
  pagos: { id: string; fecha: string; monto: number; moneda: string; ruta: string | null; cancela?: boolean | null; bucket?: string }[]
  bucket: (pago: { bucket?: string }) => string
  urls: Map<string, string>
  rotulo: string
}) {
  if (pagos.length === 0) return null
  return (
    <ul className="space-y-0.5">
      {pagos.map((p, i) => (
        <li key={p.id}>
          <Archivo de={f} url={p.ruta ? urls.get(claveDeArchivo(bucket(p), p.ruta)) : undefined}>
            {rotulo}
            {pagos.length > 1 ? ` ${i + 1}` : ''}
          </Archivo>{' '}
          <span className="tabular text-texto-suave">
            {fecha(p.fecha)} · <span className="whitespace-nowrap">{moneda(p.monto, codigo(p.moneda))}</span>
            {p.cancela === false && ' · a cuenta'}
          </span>
        </li>
      ))}
    </ul>
  )
}
