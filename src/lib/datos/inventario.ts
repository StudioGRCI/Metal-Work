import 'server-only'

import { proveedoresDeMateriales } from '@/lib/datos/proveedores-de-materiales'
import { reposicionDeStock } from '@/lib/datos/reposicion'
import { stockEnAlmacen, type StockDeCodigo } from '@/lib/datos/stock-almacen'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { type Almacen, BUCKET_FOTOS_MATERIALES, esAlmacen } from '@/lib/dominio/almacen'
import { elegirDelInventario, esVerInventario, pideLasFotos, VER_POR_OMISION, type InventarioDeUnaFamilia } from '@/lib/dominio/inventario'
import type { ProveedorDelMaterial } from '@/lib/dominio/proveedor-de-material'
import { sumarDias } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

/**
 * Un material activo del catálogo con lo que dice el kardex, para el inventario
 * por familia (entrega 2, 2026-12-10). A diferencia de «Stock en almacén», trae
 * también los que nunca tuvieron movimiento, con 0: Almacén los cuenta y les
 * pone la cantidad que hay.
 */
export type MaterialDelInventario = {
  id: string
  codigo: string
  descripcion: string
  unidad: string
  /** Nadie confirmó todavía en qué se cuenta: «UND» es solo lo que traía el Excel. */
  unidadPorConfirmar: boolean
  almacen: Almacen | null
  familiaId: string
  familia: string
  subfamiliaId: string | null
  subfamilia: string | null
  /** El saldo del kardex: lo que la base compara con «saldo visto» al guardar. */
  existencia: number
  libre: number
  /** Lo que es de algún código interno o de un pedido de OT. */
  separado: number
  porCodigo: StockDeCodigo[]
  stockMinimo: number | null
  /** Lo de una compra aprobada que todavía no entra al kardex. */
  enCamino: number
  enCaminoOcs: string | null
  /** La ruta de su foto vigente en `fotos-materiales`, o null si no tiene. */
  foto: string | null
  /** A quién se le compra, o null si no se sabe. */
  proveedor: ProveedorDelMaterial | null
  /** De la base de oficina, que lleva Administración. */
  deOficina: boolean
  /** Propuesto y todavía por revisar en el kardex. */
  porRevisar: boolean
}

/**
 * Todos los materiales activos con su saldo. El catálogo se lee entero (pasa de
 * mil) y se une en el servidor con el stock y con lo que viene en camino. Si lo
 * que viene en camino no se puede leer, la lista sale igual sin ese aviso: lo
 * dice `sinEnCamino`.
 */
export async function inventarioPorFamilia({ conEnCamino = true }: { conEnCamino?: boolean } = {}): Promise<{
  materiales: MaterialDelInventario[]
  sinEnCamino: boolean
  /** No se pudieron leer las fotos: todas salen sin foto, y la pantalla lo dice. */
  sinFotos: boolean
  /** No se pudo leer a quién se le compra: la lista sale sin el proveedor, y la pantalla lo dice. */
  sinProveedores: boolean
}> {
  const supabase = await createClient()
  const [catalogo, stock, reposicion, fotos, proveedores] = await Promise.all([
    todasLasFilas(
      () =>
        supabase
          .from('materiales')
          .select(
            'id, codigo, descripcion, stock_minimo, de_oficina, revision_almacen_pendiente, unidad_pendiente, unidad:unidades_medida(codigo), familia:categorias_material(id, nombre, almacen), subfamilia:subfamilias_material(id, nombre)',
          )
          .eq('activo', true),
      ['id'],
    ),
    stockEnAlmacen(),
    // El PDF y el Excel no dicen lo que viene en camino: no se pide.
    conEnCamino
      ? reposicionDeStock().then(
          (filas) => filas,
          () => null,
        )
      : Promise.resolve([]),
    fotosVigentes(),
    proveedoresDeMateriales(),
  ])
  if (catalogo.error) throw new Error(`No se pudo leer el catálogo de materiales: ${catalogo.error.message}`)
  const porMaterial = new Map(stock.map((s) => [s.material_id, s]))
  const enCamino = new Map((reposicion ?? []).map((r) => [r.material_id, r]))
  const materiales = catalogo.data
    .map((m): MaterialDelInventario => {
      const s = porMaterial.get(m.id)
      const r = enCamino.get(m.id)
      return {
        id: m.id,
        codigo: m.codigo ?? '',
        descripcion: m.descripcion ?? 'Material',
        unidad: m.unidad?.codigo ?? '',
        unidadPorConfirmar: m.unidad_pendiente,
        almacen: esAlmacen(m.familia?.almacen) ? m.familia.almacen : null,
        familiaId: m.familia?.id ?? '',
        familia: m.familia?.nombre ?? 'Sin familia',
        subfamiliaId: m.subfamilia?.id ?? null,
        subfamilia: m.subfamilia?.nombre ?? null,
        existencia: s?.existencia ?? 0,
        libre: s?.libre ?? 0,
        separado: s ? s.separado + s.reservado_ot : 0,
        porCodigo: s?.por_codigo ?? [],
        stockMinimo: m.stock_minimo == null ? null : Number(m.stock_minimo),
        enCamino: r?.en_camino ?? 0,
        enCaminoOcs: r?.en_camino_ocs ?? null,
        foto: fotos?.get(m.id) ?? null,
        proveedor: proveedores?.get(m.id) ?? null,
        deOficina: m.de_oficina,
        porRevisar: m.revision_almacen_pendiente,
      }
    })
    .sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'))
  return { materiales, sinEnCamino: reposicion === null, sinFotos: fotos === null, sinProveedores: proveedores === null }
}

/**
 * La foto vigente de cada material (migración 20261210400000), por material.
 * `null` si no se puede leer: la lista sale igual y la pantalla dice que las
 * fotos no se pudieron leer, sin ofrecer ponerlas (la base rechazaría la de un
 * material que sí tiene) ni los filtros por foto, que saldrían vacíos o con todo.
 */
async function fotosVigentes(): Promise<Map<string, string> | null> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.from('material_fotos').select('id, material_id, ruta').is('quitada_en', null),
    ['id'],
  )
  if (error) {
    console.error(`No se pudieron leer las fotos de los materiales: ${error.message}`)
    return null
  }
  return new Map(data.map((f) => [f.material_id, f.ruta]))
}

/**
 * Los enlaces firmados de las fotos que se van a pintar, por ruta. Vencen en
 * una hora. Si no se pueden firmar, la fila dice que tiene foto y que no se
 * pudo abrir, en vez de no pintar nada.
 */
export async function enlacesDeFotos(rutas: string[]): Promise<Record<string, string>> {
  const enlaces: Record<string, string> = {}
  if (rutas.length === 0) return enlaces
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS_MATERIALES).createSignedUrls(rutas, 3600)
  if (error || !data) {
    console.error(`No se pudieron firmar las fotos de los materiales: ${error?.message ?? 'sin respuesta'}`)
    return enlaces
  }
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

/** Las subfamilias de cada familia, para clasificar lo que entró sin ella. */
export async function subfamiliasDelAlmacen(): Promise<{ id: string; familiaId: string; nombre: string }[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.from('subfamilias_material').select('id, categoria_id, nombre'),
    ['id'],
  )
  if (error) throw new Error(`No se pudieron leer las subfamilias: ${error.message}`)
  return data
    .map((s) => ({ id: s.id, familiaId: s.categoria_id, nombre: s.nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export const CLASES_DE_AJUSTE = {
  LLEGO: 'Llegó material',
  CONSUMO: 'Se consumió',
  CONTEO: 'Conteo',
  CORRECCION: 'Corrección',
} as const
export type ClaseDeAjuste = keyof typeof CLASES_DE_AJUSTE

export type CambioDeInventario = {
  id: string
  lote: string | null
  clase: string
  material: { id: string; codigo: string; descripcion: string; unidad: string; familiaId: string }
  /** Las filas de antes de la entrega 2 no guardaban el saldo de antes: sale de la cantidad menos el ajuste. */
  antes: number
  ahora: number
  diferencia: number
  motivo: string
  quien: string
  en: string
}

/** Un solo lector de los filtros de «Cambios», para la pantalla y, en la entrega 3, el Excel y el PDF. */
export type FiltrosDeCambios = { familia: string | null; desde: string | null; hasta: string | null }

// Un día que existe: «2026-02-31» no da la vuelta (Date lo corre a marzo) y la pantalla caía.
const esDia = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

export function filtrosDeInventario(params: Record<string, string | string[] | undefined>): FiltrosDeCambios {
  const familia = typeof params.familia === 'string' && /^[0-9a-f-]{36}$/i.test(params.familia) ? params.familia : null
  let desde = esDia(params.desde) ? params.desde : null
  let hasta = esDia(params.hasta) ? params.hasta : null
  if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde]
  return { familia, desde, hasta }
}

/** Hasta cuántos cambios se muestran de una vez: con fechas se ve lo de antes. */
export const TOPE_DE_CAMBIOS = 300

/**
 * Los ajustes a mano de Almacén, del más nuevo al más viejo: los del inventario
 * por familia y los conteos físicos del kardex, que también son ajustes. Las
 * fechas son días del taller (America/Lima). Hasta `TOPE_DE_CAMBIOS` filas.
 */
export async function cambiosDeInventario({ familia, desde, hasta }: FiltrosDeCambios): Promise<CambioDeInventario[]> {
  const supabase = await createClient()
  let consulta = supabase
    .from('conteos_inventario')
    .select(
      'id, lote_id, clase, cantidad_fisica, ajuste, saldo_antes, motivo, registrado_en, quien:usuarios(nombres, apellidos), material:materiales!inner(id, codigo, descripcion, categoria_id, unidad:unidades_medida(codigo))',
    )
    .order('registrado_en', { ascending: false })
    .order('id')
    .limit(TOPE_DE_CAMBIOS)
  if (familia) consulta = consulta.eq('material.categoria_id', familia)
  if (desde) consulta = consulta.gte('registrado_en', `${desde}T00:00:00-05:00`)
  if (hasta) consulta = consulta.lt('registrado_en', `${sumarDias(hasta, 1)}T00:00:00-05:00`)
  const { data, error } = await consulta
  if (error) throw new Error(`No se pudieron leer los cambios del inventario: ${error.message}`)
  return (data ?? []).map((c) => ({
    id: c.id,
    lote: c.lote_id,
    clase: c.clase,
    material: {
      id: c.material.id,
      codigo: c.material.codigo ?? '',
      descripcion: c.material.descripcion ?? 'Material',
      unidad: c.material.unidad?.codigo ?? '',
      familiaId: c.material.categoria_id,
    },
    antes: c.saldo_antes == null ? Math.round((Number(c.cantidad_fisica) - Number(c.ajuste)) * 1000) / 1000 : Number(c.saldo_antes),
    ahora: Number(c.cantidad_fisica),
    diferencia: Number(c.ajuste),
    motivo: c.motivo,
    quien: c.quien ? `${c.quien.nombres} ${c.quien.apellidos ?? ''}`.trim() : '',
    en: c.registrado_en,
  }))
}

/** Las familias activas del catálogo, para filtrar «Cambios» sin leer todo el inventario. */
export async function familiasDelCatalogo(): Promise<{ id: string; nombre: string }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('categorias_material').select('id, nombre').eq('activo', true).order('nombre').order('id')
  if (error) throw new Error(`No se pudieron leer las familias: ${error.message}`)
  return data ?? []
}

/**
 * Lo que se comparte de una familia (entrega 3): la misma lectura y la misma
 * elección que la pantalla, para que el PDF y el Excel digan lo que se ve.
 * `null` si la familia pedida no existe o no tiene materiales activos.
 */
export async function inventarioParaCompartir(
  params: Record<string, string | string[] | undefined>,
  /** El Excel lleva la columna del proveedor; el PDF no. */
  { conProveedor }: { conProveedor: boolean },
): Promise<InventarioDeUnaFamilia | null> {
  const [{ materiales, sinFotos, sinProveedores }, subfamilias] = await Promise.all([inventarioPorFamilia({ conEnCamino: false }), subfamiliasDelAlmacen()])
  // Sin las fotos, «Con foto» saldría vacío y «Falta la foto», con la familia entera: mejor no compartir nada.
  if (sinFotos && pideLasFotos(esVerInventario(params.ver) ? params.ver : VER_POR_OMISION)) throw new Error('No se pudieron leer las fotos de los materiales.')
  const elegido = elegirDelInventario(materiales, subfamilias, params)
  // Ni un Excel con esa columna vacía, ni una búsqueda que no pudo mirar el proveedor: el archivo no tendría cómo decirlo.
  if (sinProveedores && (conProveedor || elegido.q)) throw new Error('No se pudo leer a quién se le compra cada material.')
  return elegido.familia === null ? null : elegido
}
