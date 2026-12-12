import 'server-only'

import { conAvanceDelCodigo } from '@/lib/datos/ordenes'
import { createClient } from '@/lib/supabase/server'
import type { Tablas } from '@/types/database'
import { filtrosDeBusqueda } from '@/lib/dominio/busqueda'
import { paginaQueExiste } from '@/lib/dominio/paginas'

export type Cliente = Tablas<'clientes'>
export type Unidad = Tablas<'unidades'>

export const CLIENTES_POR_PAGINA = 25

/** `ids`: solo esos clientes (los de una clasificación, que calcula la base y no es una columna). */
export async function listarClientes(filtros: { busqueda?: string; pagina?: number; incluirInactivos?: boolean; ids?: string[] } = {}) {
  const supabase = await createClient()
  const pagina = Math.max(1, filtros.pagina ?? 1)
  const desde = (pagina - 1) * CLIENTES_POR_PAGINA

  let consulta = supabase
    .from('clientes')
    .select('id, tipo_documento, numero_documento, razon_social, nombre_comercial, telefono, correo, distrito, provincia, activo, unidades(count), ordenes_trabajo(count)', { count: 'exact' })
    .order('razon_social')
    // Desempate entre razones sociales iguales: sin él, al pasar de página uno
    // podía salir dos veces y otro ninguna, como pasó en Materiales.
    .order('id')

  if (!filtros.incluirInactivos) consulta = consulta.eq('activo', true)
  if (filtros.ids) consulta = filtros.ids.length > 0 ? consulta.in('id', filtros.ids) : consulta.is('id', null)

  for (const filtro of filtrosDeBusqueda(['razon_social', 'nombre_comercial', 'numero_documento'], filtros.busqueda)) consulta = consulta.or(filtro)

  const { data, error, count } = await consulta
    .range(desde, desde + CLIENTES_POR_PAGINA - 1)

  // Una página que ya no existe se cambia por la última que sí hay.
  const otra = await paginaQueExiste(pagina, CLIENTES_POR_PAGINA, { error, count, filas: data?.length ?? 0 }, async () => (await listarClientes({ ...filtros, pagina: 1 })).total)
  if (otra) return listarClientes({ ...filtros, pagina: otra })
  if (error) throw new Error(`No se pudieron listar los clientes: ${error.message}`)

  return {
    clientes: data ?? [],
    total: count ?? 0,
    pagina,
    paginas: Math.max(1, Math.ceil((count ?? 0) / CLIENTES_POR_PAGINA)),
  }
}

/** Hasta cuántos clientes lee el reporte del histórico: la cartera entera cabe con holgura. */
export const TOPE_REPORTE_CLIENTES = 5000

/** Los clientes del reporte del histórico (pedido 37): todos los que calzan, sin paginar. */
export async function clientesParaReporte(filtros: { busqueda?: string; incluirInactivos?: boolean } = {}) {
  const supabase = await createClient()
  let consulta = supabase
    .from('clientes')
    .select('id, tipo_documento, numero_documento, razon_social, nombre_comercial, activo')
    .order('razon_social')
    .order('id')
    .limit(TOPE_REPORTE_CLIENTES)
  if (!filtros.incluirInactivos) consulta = consulta.eq('activo', true)
  for (const filtro of filtrosDeBusqueda(['razon_social', 'nombre_comercial', 'numero_documento'], filtros.busqueda)) consulta = consulta.or(filtro)
  const { data, error } = await consulta
  if (error) throw new Error(`No se pudieron leer los clientes: ${error.message}`)
  return data ?? []
}

export async function obtenerCliente(id: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('clientes')
    .select('*, vendedor:usuarios!clientes_vendedor_id_fkey(id, puesto)')
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(`No se pudo cargar el cliente: ${error.message}`)
  return data
}

export async function listarUnidades(filtros: { clienteId?: string; busqueda?: string; incluirInactivas?: boolean } = {}) {
  const supabase = await createClient()

  let consulta = supabase
    .from('unidades')
    // Sin `!inner`: una unidad que registró el taller no tiene cliente, y a quien
    // entra con `produccion.ver` el RLS le esconde el cliente; con `!inner` las dos
    // desaparecían de la lista (la misma trampa que en `ordenes.ts`).
    .select('id, cliente_id, placa, codigo_interno, numero_fmi, tipo_vehiculo, marca, modelo, anio, numero_chasis, numero_motor, color, capacidad_m3, capacidad_toneladas, observaciones, activo, cliente:clientes(id, razon_social), tipo_carroceria:tipos_carroceria(nombre)')

  if (!filtros.incluirInactivas) consulta = consulta.eq('activo', true)

  if (filtros.clienteId) consulta = consulta.eq('cliente_id', filtros.clienteId)

  for (const filtro of filtrosDeBusqueda(['placa', 'codigo_interno', 'numero_fmi', 'marca', 'modelo', 'numero_chasis'], filtros.busqueda)) consulta = consulta.or(filtro)

  const { data, error } = await consulta.order('placa').limit(300)
  if (error) throw new Error(`No se pudieron listar las unidades: ${error.message}`)

  return data ?? []
}

export async function contactosDeCliente(clienteId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('contactos_cliente')
    .select('id, nombre, cargo, telefono, correo, es_principal')
    .eq('cliente_id', clienteId)
    .order('es_principal', { ascending: false })

  if (error) throw new Error(`No se pudieron cargar los contactos del cliente: ${error.message}`)
  return data ?? []
}

const ORDENES_DE_CLIENTE = 50

/**
 * Las órdenes más recientes del cliente, con cuántas tiene en total: la ficha
 * muestra las últimas y dice si hay más, en vez de dar las cincuenta por todas.
 */
export async function ordenesDeCliente(clienteId: string) {
  const supabase = await createClient()

  const { data, error, count } = await supabase
    .from('ot_resumen')
    .select('id, numero, estado, descripcion, placa, avance_porcentaje, fecha_registro', { count: 'exact' })
    .eq('cliente_id', clienteId)
    .order('fecha_registro', { ascending: false })
    .limit(ORDENES_DE_CLIENTE)

  if (error) throw new Error(`No se pudieron cargar las órdenes del cliente: ${error.message}`)
  const ordenes = await conAvanceDelCodigo(data ?? [])
  return { ordenes, total: count ?? ordenes.length }
}

/**
 * Cómo va cada unidad del cliente con OT vigente: el número de la OT, su estado
 * en una palabra y la fecha de entrega comprometida (Plan 9.2). Sale de
 * `unidades_del_cliente_con_su_entrega`, que no da costo, margen, avance ni el
 * id de la OT: Ventas no gana nada sobre la orden. Por unidad.
 */
export type EntregaDeUnidad = { ot: string | null; estado: string; fecha: string | null }

export async function entregasDeUnidadesDelCliente(clienteId: string): Promise<Map<string, EntregaDeUnidad>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('unidades_del_cliente_con_su_entrega', { p_cliente: clienteId })
  if (error) throw new Error(`No se pudo leer cómo va cada unidad: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((f) => (f.unidad_id && f.estado ? [[f.unidad_id, { ot: f.ot_numero, estado: f.estado, fecha: f.fecha_entrega }] as const] : [])),
  )
}

/** Hasta cuántas cotizaciones del cliente muestra su ficha; las demás, en Cotización. */
export const COTIZACIONES_DE_CLIENTE = 20

/**
 * Las cotizaciones vigentes del cliente para su ficha (Plan 9.2): número,
 * estado, cuándo se subió y su código y OT si ya los tiene. Sin el monto: eso
 * está en Cotización. Las anuladas solo se cuentan, como en Cotización, que
 * por defecto tampoco las muestra. Las lee quien ve las cotizaciones (la
 * política de la vista).
 */
export async function cotizacionesDelCliente(clienteId: string) {
  const supabase = await createClient()
  // La archivada (el cliente no la compró) ya no está vigente: se cuenta aparte,
  // como la anulada, y se ve en Cotización › Archivadas.
  const [vigentes, anuladas, archivadas] = await Promise.all([
    supabase
      .from('v_cotizaciones_pdf')
      .select('id, numero, estado, creado_en, carroceria, orden_numero, codigo_interno, cantidad_unidades, ordenes_vigentes', { count: 'exact' })
      .eq('cliente_id', clienteId)
      .neq('estado', 'ANULADA')
      .is('archivada_en', null)
      .order('creado_en', { ascending: false })
      .limit(COTIZACIONES_DE_CLIENTE),
    supabase
      .from('v_cotizaciones_pdf')
      .select('id', { count: 'exact', head: true })
      .eq('cliente_id', clienteId)
      .eq('estado', 'ANULADA'),
    supabase
      .from('v_cotizaciones_pdf')
      .select('id', { count: 'exact', head: true })
      .eq('cliente_id', clienteId)
      .neq('estado', 'ANULADA')
      .not('archivada_en', 'is', null),
  ])
  const error = vigentes.error ?? anuladas.error ?? archivadas.error
  if (error) throw new Error(`No se pudieron cargar las cotizaciones del cliente: ${error.message}`)
  const data = vigentes.data ?? []
  return { cotizaciones: data, total: vigentes.count ?? data.length, anuladas: anuladas.count ?? 0, archivadas: archivadas.count ?? 0 }
}
