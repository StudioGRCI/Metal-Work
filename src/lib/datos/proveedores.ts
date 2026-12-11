import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Tablas } from '@/types/database'
import { filtrosDeBusqueda } from '@/lib/dominio/busqueda'
import { paginaQueExiste } from '@/lib/dominio/paginas'

export type Proveedor = Pick<
  Tablas<'proveedores'>,
  | 'id'
  | 'tipo_documento'
  | 'numero_documento'
  | 'razon_social'
  | 'nombre_comercial'
  | 'rubro'
  | 'contacto'
  | 'telefono'
  | 'correo'
  | 'direccion'
  | 'direccion_recojo'
  | 'condicion_pago'
  | 'dias_credito'
  | 'observaciones'
  | 'activo'
  | 'de_administracion'
  | 'de_logistica'
> & {
  /** Solo las activas. Llega vacío para quien no tiene `proveedores.ver_cuentas`: lo esconde el RLS. */
  cuentas: CuentaProveedor[]
}

export type CuentaProveedor = Pick<Tablas<'proveedor_cuentas'>, 'id' | 'banco' | 'numero_cuenta' | 'titular' | 'moneda'>

/** Lo que el formulario de la orden de compra necesita para elegir y llenar el pago. */
export type ProveedorParaCompra = Pick<
  Tablas<'proveedores'>,
  'id' | 'razon_social' | 'numero_documento' | 'condicion_pago' | 'dias_credito'
>

export const PROVEEDORES_POR_PAGINA = 25

/** De qué padrón se elige: el de Administración (oficina) o el de Logística (planta y servicios). */
export type PadronDeProveedores = 'oficina' | 'logistica'

const COLUMNAS =
  'id, tipo_documento, numero_documento, razon_social, nombre_comercial, rubro, contacto, telefono, correo, direccion, direccion_recojo, condicion_pago, dias_credito, observaciones, activo, de_administracion, de_logistica, cuentas:proveedor_cuentas(id, banco, numero_cuenta, titular, moneda, activo)'

export async function listarProveedores(filtros: { busqueda?: string; pagina?: number; incluirInactivos?: boolean; padron?: PadronDeProveedores } = {}) {
  const supabase = await createClient()
  const pagina = Math.max(1, filtros.pagina ?? 1)
  const desde = (pagina - 1) * PROVEEDORES_POR_PAGINA

  let consulta = supabase.from('proveedores').select(COLUMNAS, { count: 'exact' }).order('razon_social').order('id')

  if (!filtros.incluirInactivos) consulta = consulta.eq('activo', true)
  if (filtros.padron === 'oficina') consulta = consulta.eq('de_administracion', true)
  if (filtros.padron === 'logistica') consulta = consulta.eq('de_logistica', true)

  for (const filtro of filtrosDeBusqueda(['razon_social', 'nombre_comercial', 'numero_documento', 'rubro'], filtros.busqueda)) consulta = consulta.or(filtro)

  const { data, error, count } = await consulta.range(desde, desde + PROVEEDORES_POR_PAGINA - 1)
  // Una página que ya no existe se cambia por la última que sí hay.
  const otra = await paginaQueExiste(pagina, PROVEEDORES_POR_PAGINA, { error, count, filas: data?.length ?? 0 }, async () => (await listarProveedores({ ...filtros, pagina: 1 })).total)
  if (otra) return listarProveedores({ ...filtros, pagina: otra })
  if (error) throw new Error(`No se pudieron listar los proveedores: ${error.message}`)

  return {
    proveedores: (data ?? []).map(({ cuentas, ...p }) => ({
      ...p,
      cuentas: (cuentas ?? [])
        .filter((c) => c.activo)
        .map(({ id, banco, numero_cuenta, titular, moneda }) => ({ id, banco, numero_cuenta, titular, moneda })),
    })) as Proveedor[],
    total: count ?? 0,
    pagina,
    paginas: Math.max(1, Math.ceil((count ?? 0) / PROVEEDORES_POR_PAGINA)),
  }
}

/**
 * Los proveedores activos, para el desplegable de la orden de compra. Un
 * proveedor dado de baja no aparece: la base tampoco deja comprarle.
 */
export async function proveedoresParaCompra(padron?: PadronDeProveedores): Promise<ProveedorParaCompra[]> {
  const supabase = await createClient()
  const lista: ProveedorParaCompra[] = []
  for (let desde = 0; ; desde += 1000) {
    let consulta = supabase
      .from('proveedores')
      .select('id, razon_social, numero_documento, condicion_pago, dias_credito')
      .eq('activo', true)
    // El padrón de quien compra (decisión D6, migración 20261212100000): la OC de
    // oficina elige entre los de Administración; la de Logística, entre los suyos.
    if (padron === 'oficina') consulta = consulta.eq('de_administracion', true)
    if (padron === 'logistica') consulta = consulta.eq('de_logistica', true)
    const { data, error } = await consulta
      .order('razon_social')
      .order('id')
      .range(desde, desde + 999)
    if (error) throw new Error(`No se pudo cargar el padrón de proveedores: ${error.message}`)
    lista.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return lista
}

/** Cómo le fue a cada proveedor (Plan 4.3, migración 20261126463000). Solo cuentas, sin importes. */
export type CumplimientoDelProveedor = {
  /** OC aprobadas y OS aprobadas no anuladas. */
  compras: number
  /** Las que ya llegaron (la OC entera en almacén, la OS conforme). */
  llegaron: number
  /** De las que llegaron, las que tenían fecha prometida y no se atrasaron por causa nuestra: las que se miden. */
  medidas: number
  /** De las medidas, las que llegaron a más tardar la fecha prometida al emitirlas. */
  a_tiempo: number
  /** OC de las que Almacén le devolvió algo. */
  devueltas: number
  /** Las que pasaron la fecha prometida al emitirlas y no llegaron (o llegaron a medias), por el proveedor. */
  atrasadas: number
  /** Las que llegaron sin fecha prometida: no se pueden medir. */
  sin_fecha: number
  /** Las que se atrasaron y su último motivo anotado (también el enmendado después de llegar) es el pago, el transporte o la aprobación (con fecha corregida, solo hasta esa fecha): no cuentan contra él. */
  nuestras: number
}

/** El cumplimiento de esos proveedores. Lo lee quien ve el padrón; a los demás la base les dice que no. */
export async function cumplimientoDeProveedores(ids: string[]): Promise<Map<string, CumplimientoDelProveedor>> {
  const porProveedor = new Map<string, CumplimientoDelProveedor>()
  if (ids.length === 0) return porProveedor
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cumplimiento_de_proveedores', { p_ids: ids })
  if (error) throw new Error(`No se pudo leer el cumplimiento de los proveedores: ${error.message}`)
  for (const f of data ?? []) {
    if (!f.proveedor) continue
    porProveedor.set(f.proveedor, {
      compras: Number(f.compras ?? 0),
      llegaron: Number(f.llegaron ?? 0),
      medidas: Number(f.medidas ?? 0),
      a_tiempo: Number(f.a_tiempo ?? 0),
      devueltas: Number(f.devueltas ?? 0),
      atrasadas: Number(f.atrasadas ?? 0),
      sin_fecha: Number(f.sin_fecha ?? 0),
      nuestras: Number(f.nuestras ?? 0),
    })
  }
  return porProveedor
}
