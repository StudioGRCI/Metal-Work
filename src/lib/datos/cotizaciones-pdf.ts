import 'server-only'

import { archivoNoEncontrado, SIN_ENLACES } from '@/lib/datos/facturacion'
import { bajarComo } from '@/lib/descarga'
import { createClient } from '@/lib/supabase/server'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import type { Vistas } from '@/types/database'

/**
 * La cotización que la casa arma en Word y manda en PDF (migraciones 101 a
 * 103). El sistema guarda lo poco que necesita y la traza: quién la subió,
 * quién la aprobó, qué orden salió de ella y, si Gerencia la rechazó, cada
 * versión con la observación que le hizo. Desde la migración 20261027200000
 * Gerencia la aprueba con un toque y Administración le da el código interno y
 * sube la OT: `codigo_interno` es el de la unidad de su OT.
 */
export type VersionCotizacion = Vistas<'v_cotizaciones_pdf_versiones'> & { url: string | null }

/**
 * Una OT vigente de la cotización (migración 20261126760000): el código
 * interno lo ve quien ve la cotización; el id, el número y el estado, solo
 * quien ve las órdenes.
 */
export type OrdenDeCotizacion = {
  id: string | null
  numero: string | null
  estado: string | null
  codigo_interno: string | null
  /** Qué unidad de la cotización es (1, 2, 3…). */
  unidad: number | null
}

/** Una unidad cuya OT pasó a otro comprador (migración 20261126988000); el número, solo a quien lee las órdenes. */
export type UnidadQuePaso = { unidad: number; numero: string | null }

export type CotizacionPdf = Omit<Vistas<'v_cotizaciones_pdf'>, 'ordenes' | 'unidades_a_otro_comprador' | 'reabierta_por_ot_anulada'> & {
  /** Sus OT vigentes, en el orden en que Administración las cargó: una por unidad. */
  ordenes: OrdenDeCotizacion[]
  /** Las unidades cuya OT pasó a otro comprador: ya no llevan OT. */
  unidades_a_otro_comprador: UnidadQuePaso[]
  /**
   * La venta se reabrió: su OT pasó a otro comprador y allí se anuló, y volvió a esperar su OT
   * hasta que Ventas la cancele (migración 20261126988000). Con el número de esa OT si se puede leer.
   * `sin_quien_la_registro`: quien la registró ya no la puede cancelar (no tiene cuenta activa o
   * cambió de puesto); lo sabe solo quien revisa cotizaciones, que entonces es quien la cancela
   * (migración 20261126998600).
   */
  reabierta_por_ot_anulada: { numero: string | null; sin_quien_la_registro: boolean } | null
  url: string | null
  urlAprobada: string | null
  versiones: VersionCotizacion[]
  /**
   * Las facturas de venta que Contabilidad registró por ella, con lo cobrado
   * (migración 20261015124000). Las ve quien ve facturas; los demás, ninguna.
   */
  facturas: FacturaDeCotizacion[]
  /**
   * Tiene una factura vigente, la vea o no quien mira: así Ventas sabe que ya no
   * se corrige (migración 20261026140000), sin ver la factura.
   */
  facturada: boolean
  /** Semirremolque o carrocería montada, si el catálogo lo sabe: lo propone al emitir la OT (migración 104). */
  tipo_unidad: string | null
}

type FacturaDeCotizacion = Pick<
  Vistas<'v_facturas_venta'>,
  'id' | 'cotizacion_pdf_id' | 'numero' | 'total' | 'moneda' | 'cobrado' | 'cancelada' | 'anulada_en'
>

const PDF = 'application/pdf'

type ConArchivo = { ruta_storage: string | null; mime_type: string | null; nombre_archivo: string | null }

/**
 * Los enlaces firmados de una tanda de archivos. El PDF se abre en el
 * navegador; el Word se descarga con su nombre, porque el navegador no lo
 * muestra y abrirlo en otra pestaña deja una página en blanco.
 *
 * Un archivo que falta deja su fila sin enlace; si el almacenamiento no
 * responde, lanza, como `enlaces()` de facturación: antes el botón del PDF
 * desaparecía sin explicación.
 */
async function enlacesDe(filas: ConArchivo[]): Promise<Map<string, string>> {
  const supabase = await createClient()
  const enlaces = new Map<string, string>()

  const pdfs = filas.filter((f) => f.ruta_storage && (f.mime_type ?? PDF) === PDF).map((f) => f.ruta_storage as string)
  if (pdfs.length > 0) {
    const { data, error } = await supabase.storage.from('cotizaciones-pdf').createSignedUrls(pdfs, 600)
    if (error) throw new Error(SIN_ENLACES)
    for (const f of data ?? []) if (f.path && f.signedUrl) enlaces.set(f.path, f.signedUrl)
  }

  const words = filas.filter((f) => f.ruta_storage && (f.mime_type ?? PDF) !== PDF)
  await Promise.all(
    words.map(async (f) => {
      const { data, error } = await supabase.storage.from('cotizaciones-pdf').createSignedUrl(f.ruta_storage as string, 600)
      if (error && !archivoNoEncontrado(error)) throw new Error(SIN_ENLACES)
      if (data?.signedUrl) enlaces.set(f.ruta_storage as string, bajarComo(data.signedUrl, f.nombre_archivo ?? true))
    }),
  )
  return enlaces
}

export async function listarCotizacionesPdf(limite = 200): Promise<CotizacionPdf[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('v_cotizaciones_pdf')
    .select(
      'id, numero, estado, observacion, cliente_id, cliente, tipo_carroceria_id, carroceria, nombre_archivo, ruta_storage, tamano_bytes, creado_en, registrado_por, registrado_por_nombre, revisado_en, revisado_por_nombre, orden_id, orden_numero, orden_estado, tuvo_orden, version, mime_type, archivo_subido_en, monto_venta, moneda, codigo_interno, cantidad_unidades, ordenes, ordenes_vigentes, ordenes_faltantes, ordenes_a_otro_comprador, unidades_a_otro_comprador, reabierta_por_ot_anulada, archivada_en, archivada_por_nombre, motivo_archivo, forma_pago',
    )
    .order('creado_en', { ascending: false })
    .limit(limite)

  if (error) throw new Error(`No se pudieron leer las cotizaciones: ${error.message}`)
  const filas = (data ?? []) as Vistas<'v_cotizaciones_pdf'>[]
  if (filas.length === 0) return []

  const cotizacionIds = filas.flatMap((f) => f.id ? [f.id] : [])
  // El RLS decide: a quien no ve facturas le llegan cero filas, no un error.
  const [facturas, conFactura] = await Promise.all([
    supabase
      .from('v_facturas_venta')
      .select('id, cotizacion_pdf_id, numero, total, moneda, cobrado, cancelada, anulada_en')
      .in('cotizacion_pdf_id', cotizacionIds)
      .order('creado_en'),
    supabase.rpc('cotizaciones_con_factura', { p_ids: cotizacionIds }),
  ])
  if (facturas.error) throw new Error(`No se pudieron leer las facturas de las cotizaciones: ${facturas.error.message}`)
  if (conFactura.error) throw new Error(`No se pudo saber qué cotizaciones ya están facturadas: ${conFactura.error.message}`)
  const facturadas = new Set((conFactura.data ?? []).map((x) => x.cotizacion))

  // Solo las que tuvieron más de una versión tienen historial que leer.
  const conHistorial = filas.filter((f) => (f.version ?? 1) > 1 && f.id).map((f) => f.id as string)
  let versiones: Vistas<'v_cotizaciones_pdf_versiones'>[] = []
  if (conHistorial.length > 0) {
    const r = await supabase
      .from('v_cotizaciones_pdf_versiones')
      .select('id, cotizacion_id, version, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_en, observacion, rechazado_en, rechazado_por_nombre, estado_al_archivar')
      .in('cotizacion_id', conHistorial)
      .order('version', { ascending: false })
    if (r.error) throw new Error(`No se pudo leer el historial de las cotizaciones: ${r.error.message}`)
    versiones = (r.data ?? []) as Vistas<'v_cotizaciones_pdf_versiones'>[]
  }

  // El tipo de cada carrocería, para proponerlo al emitir la orden.
  const carrocerias = [...new Set(filas.map((f) => f.tipo_carroceria_id).filter((id): id is string => Boolean(id)))]
  const { data: tipos, error: errorTipos } = carrocerias.length
    ? await supabase.from('tipos_carroceria').select('id, tipo_unidad').in('id', carrocerias)
    : { data: [], error: null }
  if (errorTipos) throw new Error('No se pudo cargar el tipo de carrocería. Recarga la página para volver a intentar.')
  const tipoDe = new Map((tipos ?? []).map((t) => [t.id, t.tipo_unidad as string | null]))

  // Sin enlaces la lista igual sirve: se ve qué hay aunque no se pueda abrir.
  const [enlaces, clientes] = await Promise.all([enlacesDe([...filas, ...versiones]), clientesReservados(filas)])

  return filas.map((f) => {
    const ultimaAprobada = versiones.find((v) => v.cotizacion_id === f.id && v.estado_al_archivar === 'APROBADA')
    return {
      ...f,
      ordenes: Array.isArray(f.ordenes) ? (f.ordenes as OrdenDeCotizacion[]) : [],
      unidades_a_otro_comprador: Array.isArray(f.unidades_a_otro_comprador) ? (f.unidades_a_otro_comprador as UnidadQuePaso[]) : [],
      reabierta_por_ot_anulada:
        f.reabierta_por_ot_anulada && typeof f.reabierta_por_ot_anulada === 'object' && !Array.isArray(f.reabierta_por_ot_anulada)
          ? {
              numero: typeof f.reabierta_por_ot_anulada.numero === 'string' ? f.reabierta_por_ot_anulada.numero : null,
              sin_quien_la_registro: f.reabierta_por_ot_anulada.sin_quien_la_registro === true,
            }
          : null,
      cliente: f.cliente ?? (f.id && clientes.get(f.id)) ?? null,
      facturas: (facturas.data ?? []).filter((x) => x.cotizacion_pdf_id === f.id),
      facturada: facturadas.has(f.id),
      tipo_unidad: (f.tipo_carroceria_id && tipoDe.get(f.tipo_carroceria_id)) ?? null,
      url: (f.ruta_storage && enlaces.get(f.ruta_storage)) ?? null,
      urlAprobada: f.estado === 'APROBADA'
        ? (f.ruta_storage && enlaces.get(f.ruta_storage)) ?? null
        : (ultimaAprobada?.ruta_storage && enlaces.get(ultimaAprobada.ruta_storage)) ?? null,
      versiones: versiones
        .filter((v) => v.cotizacion_id === f.id)
        .map((v) => ({ ...v, url: (v.ruta_storage && enlaces.get(v.ruta_storage)) ?? null })),
    }
  })
}

/**
 * El cliente de las cotizaciones que quien mira ve sin ver el padrón de
 * clientes: Tesorería no tiene `clientes.ver` (Contabilidad lo tiene desde la
 * migración 20261211100000), y la vista le da el cliente vacío. `clientes_de_cotizaciones` (migración 20261026110000) les
 * da el nombre de las aprobadas, el mismo que ven en Cuentas por cobrar, y el de
 * las liberadas a Tesorería. Quien no ve ninguna de las dos, sin nombre.
 */
async function clientesReservados(filas: Vistas<'v_cotizaciones_pdf'>[]): Promise<Map<string, string>> {
  const ids = filas.flatMap((f) => (f.id && f.cliente_id && !f.cliente ? [f.id] : []))
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('clientes_de_cotizaciones', { p_ids: ids })
  if (error?.code === '42501') return new Map()
  if (error) throw new Error(`No se pudo leer el cliente de las cotizaciones: ${error.message}`)
  return new Map((data ?? []).flatMap((c) => (c.cotizacion_id && c.cliente ? [[c.cotizacion_id, c.cliente] as const] : [])))
}

/**
 * La cotización en PDF de la que salió una orden, con su enlace para abrirla.
 * `null` si la orden no salió de una, o si quien mira no ve cotizaciones: el
 * taller trabaja con la orden y no con el precio que se le dio al cliente.
 */
export async function cotizacionPdfDeOrden(ordenId: string) {
  const supabase = await createClient()
  // Por la cotización de la OT, no por `orden_id` de la vista: una cotización
  // de varias unidades tiene varias OT y la vista nombra solo una (migración
  // 20261126760000).
  const { data: orden, error: errorOrden } = await supabase
    .from('ordenes_trabajo')
    .select('cotizacion_pdf_id, estado')
    .eq('id', ordenId)
    .maybeSingle()
  if (errorOrden) throw new Error(`No se pudo leer la cotización de la orden: ${errorOrden.message}`)
  // La OT anulada ya no muestra su cotización, como antes (la vista solo nombraba OT vigentes).
  if (!orden?.cotizacion_pdf_id || orden.estado === 'ANULADA') return null

  const { data, error } = await supabase
    .from('v_cotizaciones_pdf')
    .select('id, numero, estado, nombre_archivo, ruta_storage, mime_type, monto_venta, moneda, cantidad_unidades')
    .eq('id', orden.cotizacion_pdf_id)
    .maybeSingle()

  if (error) throw new Error(`No se pudo leer la cotización de la orden: ${error.message}`)
  if (!data?.id) return null

  const aprobadaAnterior = data.estado !== 'APROBADA'
    // De la tabla, no de la vista: el precio con que se aprobó se archiva desde la
    // migración 20261222100000, y la tabla se lee con el mismo permiso comercial.
    ? await supabase.from('cotizaciones_pdf_versiones')
      .select('nombre_archivo, ruta_storage, mime_type, monto_venta, moneda, cantidad_unidades')
      .eq('cotizacion_id', data.id)
      .eq('estado_al_archivar', 'APROBADA')
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle()
    : null
  if (aprobadaAnterior?.error) throw new Error(`No se pudo leer la versión aprobada: ${aprobadaAnterior.error.message}`)
  const archivo = data.estado === 'APROBADA' ? data : aprobadaAnterior?.data
  if (!archivo) return null
  const enlaces = await enlacesDe([archivo])
  return {
    numero: data.numero,
    nombre_archivo: archivo.nombre_archivo,
    mime_type: archivo.mime_type,
    url: (archivo.ruta_storage && enlaces.get(archivo.ruta_storage)) ?? null,
    /** Lo que se abre es la versión aprobada, porque hay una corrección después. */
    revisionPendiente: data.estado !== 'APROBADA',
    /** La corrección: Gerencia todavía no la revisa, o ya la rechazó. */
    correccion: (data.estado === 'APROBADA' ? null : data.estado === 'RECHAZADA' ? 'RECHAZADA' : 'POR_REVISAR') as
      | 'POR_REVISAR'
      | 'RECHAZADA'
      | null,
    // El monto de la venta, solo de la versión aprobada: el de una corrección
    // todavía no es el que vale (observaciones de Administración, pedido 5). Con
    // una corrección, el que se archivó con la versión aprobada (vacío si se
    // archivó antes de la migración 20261222100000).
    venta: (() => {
      const fuente = data.estado === 'APROBADA' ? data : aprobadaAnterior?.data
      return fuente?.monto_venta != null
        ? {
            monto: Number(fuente.monto_venta),
            moneda: (fuente.moneda === 'USD' ? 'USD' : 'PEN') as 'PEN' | 'USD',
            // Las unidades de esa misma versión: con una corrección, las archivadas
            // (desde la migración 20261223100000; `null` si no se pudieron rescatar).
            unidades: data.estado === 'APROBADA' ? (data.cantidad_unidades ?? 1) : (aprobadaAnterior?.data?.cantidad_unidades ?? null),
          }
        : null
    })(),
  }
}

export type CotizacionAprobadaDeLaOt = {
  numero: string
  version: number
  aprobadaEn: string | null
  aprobadaPor: string | null
  /**
   * Ventas subió una corrección: Gerencia todavía no la revisa (`POR_REVISAR`)
   * o ya la rechazó (`RECHAZADA`). En los dos casos vale la versión aprobada, y
   * lo comercial que llega es el de esa versión. `null` sin corrección.
   */
  correccion: 'POR_REVISAR' | 'RECHAZADA' | null
  /**
   * Las unidades de la versión que vale. `null` si hay una corrección y la
   * versión aprobada se archivó antes de la migración 20261223100000, que no
   * las guardaba.
   */
  unidades: number | null
  unidad: number | null
  carroceria: string | null
  /** `null` para quien no ve lo comercial de la OT: la base no se lo da. */
  comercial: { monto: number | null; moneda: 'PEN' | 'USD'; incluyeIgv: boolean | null; formaPago: string | null } | null
}

/**
 * La cotización aprobada de una OT, para quien ve la OT (plan de las OT en el
 * sistema, entrega 2): qué se aprobó, cuándo y quién. El precio, el IGV y la
 * forma de pago los da la base solo a quien ve lo comercial
 * (`cotizacion_aprobada_de_la_ot`, migración 20261222100000): aquí no se tapa
 * nada, se pinta lo que llega. `null` si la OT no salió de una cotización, está
 * anulada o quien mira no la ve.
 */
export async function cotizacionAprobadaDeLaOt(ordenId: string): Promise<CotizacionAprobadaDeLaOt | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cotizacion_aprobada_de_la_ot', { p_orden: ordenId })
  if (error) throw new Error(`No se pudo leer la cotización aprobada de la OT: ${error.message}`)
  const f = (data ?? [])[0]
  if (!f?.numero) return null
  return {
    numero: f.numero,
    version: f.version ?? 1,
    aprobadaEn: f.aprobada_en,
    aprobadaPor: f.aprobada_por,
    correccion:
      f.estado_de_la_correccion === 'RECHAZADA' ? 'RECHAZADA' : f.estado_de_la_correccion ? 'POR_REVISAR' : null,
    unidades: f.cantidad_unidades,
    unidad: f.numero_de_unidad,
    carroceria: f.carroceria,
    comercial: f.ve_lo_comercial
      ? {
          monto: f.monto_venta === null ? null : Number(f.monto_venta),
          moneda: f.moneda === 'USD' ? 'USD' : 'PEN',
          incluyeIgv: f.incluye_igv,
          formaPago: f.forma_pago,
        }
      : null,
  }
}

/** La cotización aprobada de la unidad de un código interno, sin lo comercial. */
export type CotizacionAprobadaDelCodigo = {
  orden: string
  numero: string
  version: number
  aprobadaEn: string | null
  aprobadaPor: string | null
  correccion: 'POR_REVISAR' | 'RECHAZADA' | null
  /** Como en la OT: `null` si la versión aprobada se archivó sin ellas. */
  unidades: number | null
  unidad: number | null
  carroceria: string | null
  /** La entrega comprometida de la OT (YYYY-MM-DD). */
  entrega: string | null
  ficha: { seccion: string; etiqueta: string | null; detalle: string }[]
  accesorios: { cantidad: number; unidad: string; descripcion: string; incluye_el_accesorio: boolean }[]
}

/**
 * La cotización aprobada de la unidad de un código, para quien trabaja por
 * código y no abre la OT: Almacén, Requerimientos, la Supervisión general, la
 * Gerencia de Producción y el Tramitador (plan de las OT en el sistema,
 * entrega 2; StudioGRCI, 2026-12-17: «Sí, en su pantalla por código»). La base
 * no da nada comercial (`cotizacion_aprobada_del_codigo`, migración
 * 20261223100000), y a quien no le toca no le da nada: `null`.
 */
export async function cotizacionAprobadaDelCodigo(codigo: string): Promise<CotizacionAprobadaDelCodigo | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cotizacion_aprobada_del_codigo', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer la cotización aprobada del código: ${error.message}`)
  const f = (data ?? [])[0]
  if (!f?.cotizacion_numero) return null
  const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  return {
    orden: f.orden_numero ?? '—',
    numero: f.cotizacion_numero,
    version: f.version ?? 1,
    aprobadaEn: f.aprobada_en,
    aprobadaPor: f.aprobada_por,
    correccion:
      f.estado_de_la_correccion === 'RECHAZADA' ? 'RECHAZADA' : f.estado_de_la_correccion ? 'POR_REVISAR' : null,
    unidades: f.cantidad_unidades,
    unidad: f.numero_de_unidad,
    carroceria: f.carroceria,
    entrega: f.fecha_entrega,
    ficha: lista<CotizacionAprobadaDelCodigo['ficha'][number]>(f.ficha),
    accesorios: lista<CotizacionAprobadaDelCodigo['accesorios'][number]>(f.accesorios).map((a) => ({
      ...a,
      cantidad: Number(a.cantidad),
    })),
  }
}

/**
 * Lo que hay que elegir al subir una: de quién es y qué se fabrica. El
 * documento del cliente va porque es con él que se reconoce al de la
 * cotización (migración 102): el nombre se escribe de mil maneras, el RUC no.
 */
export async function catalogosDeCotizacion() {
  const supabase = await createClient()
  const [clientes, carrocerias] = await Promise.all([
    supabase
      .from('clientes')
      .select('id, razon_social, tipo_documento, numero_documento')
      .eq('activo', true)
      .order('razon_social')
      .limit(2000),
    supabase.from('tipos_carroceria').select('id, nombre').eq('activo', true).order('orden_secuencia').limit(200),
  ])
  if (clientes.error) throw new Error('No se pudo cargar la lista de clientes. Recarga la página para volver a intentar.')
  if (carrocerias.error) throw new Error('No se pudo cargar el catálogo de carrocerías. Recarga la página para volver a intentar.')
  return { clientes: clientes.data ?? [], carrocerias: carrocerias.data ?? [] }
}

/**
 * Una unidad sin OT que ya tiene factura. `codigo` es con el que se facturó (de
 * una OT que se anuló), o nulo si Contabilidad la registró antes de su OT: toma
 * el código que se ponga al cargarla. `deTodas`: la factura es de toda la
 * cotización, no de esa unidad, así que no ayuda a elegir cuál es.
 */
export type UnidadFacturada = { unidad: number; codigo: string | null; deTodas?: boolean }

/**
 * De las cotizaciones de varias unidades a las que les falta más de una OT: las
 * unidades libres que ya tienen una factura propia (se facturaron y después se
 * anuló su OT), con el código con que se facturaron; o nulo si Contabilidad la
 * registró antes de su OT (regla 2 en «Avisa», migración 20261229600000). La factura sigue al número
 * de la unidad, así que la OT que ocupe ese número se queda con ella: la
 * ventana de la OT lo avisa (migración 20261126998000). Y las que esperan código
 * en la factura de toda la cotización (`deTodas`, migración 20270103110000).
 * Solo responde a quien carga órdenes; sin montos.
 */
export async function unidadesLibresYaFacturadas(ids: string[]): Promise<Map<string, UnidadFacturada[]>> {
  const mapa = new Map<string, UnidadFacturada[]>()
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return mapa
  const supabase = await createClient()
  const [propias, deTodas] = await Promise.all([
    supabase.rpc('unidades_libres_ya_facturadas', { p_ids: unicos }),
    supabase.rpc('unidades_libres_con_factura_de_todas', { p_ids: unicos }),
  ])
  if (propias.error) throw new Error(`No se pudo leer qué unidades sin OT ya tienen factura: ${propias.error.message}`)
  // Una base sin la migración 20270103110000 no la conoce (PGRST202): sigue con las otras.
  if (deTodas.error && deTodas.error.code !== 'PGRST202') {
    throw new Error(`No se pudo leer si la factura de toda la cotización espera el código: ${deTodas.error.message}`)
  }
  for (const f of propias.data ?? []) {
    if (!f.cotizacion || f.numero_de_unidad == null) continue
    mapa.set(f.cotizacion, [...(mapa.get(f.cotizacion) ?? []), { unidad: Number(f.numero_de_unidad), codigo: f.codigo_facturado }])
  }
  for (const f of deTodas.data ?? []) {
    if (!f.cotizacion || f.numero_de_unidad == null) continue
    const suyas = mapa.get(f.cotizacion) ?? []
    // La unidad que además tiene la suya: vale esa, que dice de qué vehículo es.
    if (suyas.some((s) => s.unidad === Number(f.numero_de_unidad))) continue
    mapa.set(f.cotizacion, [...suyas, { unidad: Number(f.numero_de_unidad), codigo: null, deTodas: true }])
  }
  return mapa
}

/** El código interno que se le sugiere a una cotización al cargar su OT. */
export type CodigoSugerido = {
  /** El código armado, o null si esa carrocería nunca tuvo uno y faltan partes. */
  codigo: string | null
  /** Sin código armado, lo que el catálogo sí dice («PLA_SR_O3»). */
  inicio: string | null
  /** El año en dos cifras y el correlativo que sigue en él. */
  anio: string
  siguiente: number
  /**
   * De dónde sale: ANTERIOR (el último código de esa carrocería), CATALOGO (solo
   * el comienzo), NINGUNO, o SU_OT_ANULADA (la cotización ya tuvo una OT, que
   * se anuló: no se sugiere uno nuevo, se dice el que tenía).
   */
  deDonde: 'ANTERIOR' | 'CATALOGO' | 'NINGUNO' | 'SU_OT_ANULADA'
  /** El código del que sale la sugerencia, o el de la OT anulada. */
  anterior: string | null
  /**
   * Con SU_OT_ANULADA, de qué unidad de la cotización era cada OT anulada y su
   * código: el de la unidad 1 no se ofrece para la 2, que es otro vehículo. Sin
   * él, no se pudo leer.
   */
  anuladas?: { unidad: number; codigo: string }[]
  /** Cuándo la calculó la base: al guardar se pregunta qué unidad nació después. */
  calculadoEn: string | null
}

/**
 * A quien carga la OT: el código interno que se sugiere para cada cotización
 * (pedido 9 de Administración, migración 20261211200000): las partes del último
 * código de esa carrocería, el año de hoy y el correlativo que sigue. Si falla,
 * lanza: la página lo dice en la ventana en vez de callarlo.
 */
export async function codigosSugeridos(ids: string[]): Promise<Map<string, CodigoSugerido>> {
  const mapa = new Map<string, CodigoSugerido>()
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return mapa
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigos_internos_sugeridos', { p_cotizaciones: unicos })
  if (error) throw new Error(`No se pudo armar el código interno sugerido: ${error.message}`)
  for (const f of data ?? []) {
    if (!f.cotizacion || !f.anio || f.siguiente == null) continue
    mapa.set(f.cotizacion, {
      codigo: f.sugerido,
      inicio: f.inicio,
      anio: f.anio,
      siguiente: Number(f.siguiente),
      deDonde: (f.de_donde ?? 'NINGUNO') as CodigoSugerido['deDonde'],
      anterior: f.anterior,
      calculadoEn: f.calculado_en,
    })
  }
  await decirDeQueUnidadEran(supabase, mapa)
  return mapa
}

/** Le pone a cada sugerencia SU_OT_ANULADA la unidad de cada OT anulada. Es una ayuda: si no se lee, sigue sin ella. */
async function decirDeQueUnidadEran(supabase: Awaited<ReturnType<typeof createClient>>, mapa: Map<string, CodigoSugerido>) {
  const conAnulada = [...mapa].flatMap(([id, s]) => (s.deDonde === 'SU_OT_ANULADA' ? [id] : []))
  if (conAnulada.length === 0) return
  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .select('cotizacion_pdf_id, numero_de_unidad, estado, unidad_id, unidad:unidades(codigo_interno)')
    .in('cotizacion_pdf_id', conAnulada)
    .order('actualizado_en', { ascending: false })
  if (error) {
    console.error('Código sugerido: no se pudo leer de qué unidad era la OT anulada.', error.message)
    return
  }
  const ots = (data ?? []) as unknown as {
    cotizacion_pdf_id: string | null
    numero_de_unidad: number | null
    estado: string
    unidad_id: string | null
    unidad: { codigo_interno: string | null } | null
  }[]
  for (const id of conAnulada) {
    const suyas = ots.filter((o) => o.cotizacion_pdf_id === id)
    const vigentes = new Set(suyas.flatMap((o) => (o.estado !== 'ANULADA' && o.unidad_id ? [o.unidad_id] : [])))
    const anuladas: { unidad: number; codigo: string }[] = []
    // La última anulada de cada unidad, como la sugerencia (la más nueva viene primero).
    for (const o of suyas) {
      const unidad = o.numero_de_unidad ?? 1
      const codigo = o.unidad?.codigo_interno?.trim()
      if (o.estado !== 'ANULADA' || !codigo || (o.unidad_id && vigentes.has(o.unidad_id)) || anuladas.some((a) => a.unidad === unidad)) continue
      anuladas.push({ unidad, codigo })
    }
    const sugerido = mapa.get(id)
    if (sugerido) mapa.set(id, { ...sugerido, anuladas: anuladas.sort((a, b) => a.unidad - b.unidad) })
  }
}

/** Una OT ya registrada sin cotización que Administración puede enganchar a una. */
export type OtParaEnganchar = {
  id: string
  numero: string
  estado: string
  tipoTrabajo: string
  codigo: string | null
  placa: string | null
  descripcion: string | null
  version: string
}

/**
 * A quien carga las OT: de cada cotización aprobada, las OT de su mismo cliente
 * que se registraron sin cotización y se le pueden enganchar como una de sus
 * unidades (migración 20261127210000). A los demás puestos la base no les da ninguna.
 */
export async function otsParaEnganchar(ids: string[]): Promise<Map<string, OtParaEnganchar[]>> {
  const mapa = new Map<string, OtParaEnganchar[]>()
  const unicos = [...new Set(ids)].slice(0, 200)
  if (unicos.length === 0) return mapa
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ots_para_enganchar', { p_cotizaciones: unicos })
  if (error) throw new Error(`No se pudo leer qué OT ya registradas se pueden enganchar: ${error.message}`)
  for (const f of data ?? []) {
    if (!f.cotizacion_id || !f.orden_id || !f.numero || !f.version) continue
    mapa.set(f.cotizacion_id, [
      ...(mapa.get(f.cotizacion_id) ?? []),
      {
        id: f.orden_id,
        numero: f.numero,
        estado: f.estado ?? '',
        tipoTrabajo: f.tipo_trabajo ?? '',
        codigo: f.codigo_interno,
        placa: f.placa,
        descripcion: f.descripcion,
        version: f.version,
      },
    ])
  }
  return mapa
}

/**
 * Producción y cobro de cada cotización (observaciones de Administración,
 * entrega 1; migración 20261210600000): cuántas de sus OT siguen en producción
 * y cuántas se entregaron, y si está por facturar, por cobrar o cobrada
 * (comparado con el total de la venta). El cobro —estado, facturas y montos—
 * llega solo a quien lee los cobros, a Gerencia y a Administración; a los
 * demás, vacío (`estadoCobro` y `facturas` en `null`).
 */
export type SituacionDeCotizacion = {
  enProduccion: number
  entregadas: number
  estadoCobro: 'SIN_FACTURA' | 'POR_COBRAR' | 'COBRADA' | null
  facturas: number | null
  moneda: 'PEN' | 'USD' | null
  facturado: number | null
  cobrado: number | null
  porCobrar: number | null
}

export async function situacionDeCotizaciones(ids: string[]): Promise<Map<string, SituacionDeCotizacion>> {
  const mapa = new Map<string, SituacionDeCotizacion>()
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return mapa
  const supabase = await createClient()
  // La base atiende hasta 500 a la vez: las tandas van juntas.
  const tandas: string[][] = []
  for (let i = 0; i < unicos.length; i += 500) tandas.push(unicos.slice(i, i + 500))
  const respuestas = await Promise.all(tandas.map((p_ids) => supabase.rpc('situacion_de_cotizaciones', { p_ids })))
  for (const { data, error } of respuestas) {
    if (error) throw new Error(`No se pudo leer la producción y el cobro de las cotizaciones: ${error.message}`)
    for (const f of data ?? []) {
      if (!f.cotizacion) continue
      mapa.set(f.cotizacion, {
        enProduccion: Number(f.en_produccion ?? 0),
        entregadas: Number(f.entregadas ?? 0),
        estadoCobro:
          f.estado_cobro === 'POR_COBRAR' || f.estado_cobro === 'COBRADA' || f.estado_cobro === 'SIN_FACTURA' ? f.estado_cobro : null,
        facturas: f.facturas === null ? null : Number(f.facturas),
        moneda: f.moneda === 'USD' || f.moneda === 'PEN' ? f.moneda : null,
        facturado: f.facturado === null ? null : Number(f.facturado),
        cobrado: f.cobrado === null ? null : Number(f.cobrado),
        porCobrar: f.por_cobrar === null ? null : Number(f.por_cobrar),
      })
    }
  }
  return mapa
}

/** Una cotización como sale en el reporte por periodo. */
export type CotizacionDeReporte = Pick<
  Vistas<'v_cotizaciones_pdf'>,
  'id' | 'numero' | 'estado' | 'cliente' | 'cliente_id' | 'carroceria' | 'creado_en' | 'registrado_por' | 'registrado_por_nombre' | 'revisado_en' |
  'revisado_por_nombre' | 'monto_venta' | 'moneda' | 'cantidad_unidades' | 'ordenes_vigentes' | 'ordenes_faltantes' | 'codigo_interno' |
  'archivada_en' | 'archivada_por_nombre' | 'motivo_archivo' | 'observacion'
> & { ordenes: OrdenDeCotizacion[] }

/**
 * Las cotizaciones registradas en un periodo, para el reporte en Excel o PDF
 * (observaciones de Administración, entrega 1): por fecha de registro, la más
 * antigua primero, hasta 2000. El RLS decide cuáles ve quien lo pide, como en
 * la lista.
 */
export async function cotizacionesDelPeriodo(desde: string, hasta: string): Promise<{ filas: CotizacionDeReporte[]; tope: boolean }> {
  const TOPE = 2000
  const supabase = await createClient()
  // De mil en mil: la API corta cada respuesta en mil filas sin avisar, y el
  // reporte de un año saldría corto (auditoría de la entrega 1).
  const { data, error } = await todasLasFilas(
    () =>
      supabase
        .from('v_cotizaciones_pdf')
        .select(
          'id, numero, estado, cliente, cliente_id, carroceria, creado_en, registrado_por, registrado_por_nombre, revisado_en, revisado_por_nombre, monto_venta, moneda, cantidad_unidades, ordenes, ordenes_vigentes, ordenes_faltantes, codigo_interno, archivada_en, archivada_por_nombre, motivo_archivo, observacion',
        )
        .gte('creado_en', desde)
        .lt('creado_en', hasta),
    ['creado_en', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer las cotizaciones del periodo: ${error.message}`)
  const filas = (data ?? []) as Vistas<'v_cotizaciones_pdf'>[]
  const clientes = await clientesReservados(filas)
  return {
    tope: filas.length > TOPE,
    filas: filas.slice(0, TOPE).map((f) => ({
      ...f,
      cliente: f.cliente ?? (f.id && clientes.get(f.id)) ?? null,
      ordenes: Array.isArray(f.ordenes) ? (f.ordenes as OrdenDeCotizacion[]) : [],
    })),
  }
}
