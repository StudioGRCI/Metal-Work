import 'server-only'

import { fechasCorregidas } from '@/lib/datos/plazos-compras'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { esCategoriaDeOficina } from '@/lib/dominio/insumos-de-oficina'
import { validacionDeCompra, type ValidacionIngreso } from '@/lib/dominio/logistica'
import type { ProveedorDelMaterial } from '@/lib/dominio/proveedor-de-material'
import { createClient } from '@/lib/supabase/server'
import type { Tablas, Vistas } from '@/types/database'

export type LineaAtencionMaterial = Vistas<'v_atencion_materiales'> & {
  aprobacion_diseno: string
  decision_almacen: string
  cantidad_stock: number | null
}
export type CompraMaterialPendiente = Vistas<'v_orden_compra_material_pendiente'> & {
  entregado_almacen_en: string | null
  precio_unitario: number | null
  condicion_pago: string
  dias_credito: number
  moneda: string
  /** Ya tiene su comprobante: la factura o, si es sin factura, la boleta o nota de venta. */
  tiene_factura: boolean
  con_factura: boolean
  precios_completos: boolean
  /** NO_REQUERIDA, POR_APROBAR, APROBADA o RECHAZADA: ver `APROBACION_COMPRA`. */
  aprobacion: string
  /** El número OC-…-MW que pone el sistema; las compras de antes no lo tienen. */
  numero: string | null
  /** De antes de la serie: sin número, se nombra por la referencia del proveedor. */
  sin_numero: boolean
  /** «OC-0005-MW» u «OC sin número (ref. del proveedor …)», para las frases. */
  nombre: string
  /** POR_RECOGER, EN_RECOJO, RECOGIDO o DEJADO: ver `RECOJO_COMPRA`. Null: no va con el conductor. */
  recojo: string | null
  /** Lo que hizo Almacén con lo que dejó el conductor: ver `situacionCompra`. */
  validacion: ValidacionIngreso
}
export type ExistenciaMaterial = Vistas<'v_existencias_materiales'>
export type MaterialParaConteo = {
  id: string
  descripcion: string
  codigo: string
  unidad: string | null
  /** Su unidad está por confirmar: solo viene donde se pide (`conUnidadPorConfirmar`), para comprar, ingresar y contar. */
  unidad_pendiente?: boolean
  /** La unidad provisional, solo si está por confirmar: Almacén la confirma o la cambia al ingresar o al contar. */
  unidad_id?: string
  /** A quién se le compra (`conSuProveedor`): solo donde se compra. */
  proveedor?: ProveedorDelMaterial | null
  /** No se pudo leer a quién se le compra: la pantalla lo dice en vez de callarlo. */
  proveedorSinLeer?: boolean
}

/** Con los materiales que tienen la unidad por confirmar: para comprar (regla 20 avisando) y para lo que registra Almacén, que la confirma. */
export type OpcionesDelCatalogo = { conUnidadPorConfirmar?: boolean }
export type ResponsableMaterial = Pick<Tablas<'usuarios'>, 'id' | 'nombres' | 'apellidos' | 'area_id'>
export type AreaMaterial = Pick<Tablas<'areas'>, 'id' | 'codigo' | 'nombre'>

async function catalogoCompleto(db: Awaited<ReturnType<typeof createClient>>, soloDeOficina = false, sinOficina = false, opciones: OpcionesDelCatalogo = {}) {
  const materiales: MaterialParaConteo[]=[]
  let ultimo: string|undefined
  for (;;) {
    let consulta=db.from('materiales').select('id,descripcion,codigo,unidad_medida_id,unidad_pendiente,unidad:unidades_medida(codigo),categoria:categorias_material(codigo)')
      .eq('activo',true).order('id').limit(1000)
    if(!opciones.conUnidadPorConfirmar)consulta=consulta.eq('unidad_pendiente',false)
    if(soloDeOficina)consulta=consulta.eq('de_oficina',true)
    if(ultimo)consulta=consulta.gt('id',ultimo)
    const {data,error}=await consulta
    if(error)throw new Error(`No se pudo cargar el catálogo de Almacén: ${error.message}`)
    materiales.push(...(data??[]).filter(m=>!sinOficina||!esCategoriaDeOficina(m.categoria?.codigo)).map(m=>({id:m.id,descripcion:m.descripcion,codigo:m.codigo,unidad:m.unidad?.codigo??null,...(m.unidad_pendiente?{unidad_pendiente:true,unidad_id:m.unidad_medida_id}:{})})))
    if(!data?.length||data.length<1000)break
    ultimo=data[data.length-1].id
  }
  return {data:materiales.sort((a,b)=>a.descripcion.localeCompare(b.descripcion,'es')),error:null}
}

/** Todo el catálogo activo de Almacén, en orden alfabético. */
export async function catalogoDeAlmacen(opciones: OpcionesDelCatalogo = {}): Promise<MaterialParaConteo[]> {
  return (await catalogoCompleto(await createClient(), false, false, opciones)).data
}

/**
 * El catálogo de planta: sin lo que nació en la base de oficina (categoría
 * ADM_…), para que Logística no compre útiles de oficina entre las planchas
 * (pedido 24). Lo que Administración sumó del catálogo de Almacén sigue aquí.
 */
export async function catalogoDePlanta(opciones: OpcionesDelCatalogo = {}): Promise<MaterialParaConteo[]> {
  return (await catalogoCompleto(await createClient(), false, true, opciones)).data
}

/**
 * Los insumos de oficina (`materiales.de_oficina`, migración 20261212100000):
 * lo que una OC de área compra, sin las planchas ni los perfiles de planta
 * (observaciones de Administración, pedido 24).
 */
export async function insumosDeOficina(opciones: OpcionesDelCatalogo = {}): Promise<MaterialParaConteo[]> {
  return (await catalogoCompleto(await createClient(), true, false, opciones)).data
}

async function existenciasCompletas(db: Awaited<ReturnType<typeof createClient>>) {
  const filas: ExistenciaMaterial[]=[]
  let ultimo: string|undefined
  for (;;) {
    let consulta=db.from('v_existencias_materiales').select('material_id,codigo,descripcion,unidad,existencia,reservado,disponible,almacen,categoria').order('material_id').limit(1000)
    if(ultimo)consulta=consulta.gt('material_id',ultimo)
    const {data,error}=await consulta
    if(error)throw new Error(`No se pudieron cargar las existencias: ${error.message}`)
    filas.push(...data??[])
    if(!data?.length||data.length<1000)break
    const id=data[data.length-1].material_id
    if(!id)throw new Error('No se pudo identificar el material de una existencia.')
    ultimo=id
  }
  return {data:filas.sort((a,b)=>(a.descripcion??'').localeCompare(b.descripcion??'','es')),error:null}
}

export async function cargarAtencionMateriales(permisos: {
  verRequerimientos: boolean
  verExistencias: boolean
  verCompras: boolean
  crearCompra: boolean
  recibir: boolean
  despachar: boolean
}, ordenId?: string) {
  const supabase = await createClient()
  const consultaAtencion = supabase
    .from('v_atencion_materiales')
    .select('requerimiento_id, detalle_id, orden_id, numero_ot, area_destino, ot_material_id, numero_plano, plano, material_id, material_codigo, material, unidad, cantidad_solicitada, cantidad_comprada, cantidad_recibida, cantidad_despachada, estado, responsables, solicitado_por, creado_en')
    .order('creado_en', { ascending: false })
    .limit(300)
  if (ordenId) consultaAtencion.eq('orden_id', ordenId)
  const [atencion, existencias, areas] = await Promise.all([
    permisos.verRequerimientos
      ? consultaAtencion
      : Promise.resolve({ data: [], error: null }),
    permisos.verExistencias
      ? existenciasCompletas(supabase)
      : Promise.resolve({ data: [], error: null }),
    permisos.despachar
      ? supabase.from('areas').select('id, codigo, nombre').in('codigo', ['MTZ', 'PRD', 'ACB']).eq('activo', true)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (atencion.error) throw new Error(`No se pudo cargar el avance de materiales: ${atencion.error.message}`)
  const idsRequerimiento = [...new Set((atencion.data ?? []).map((linea) => linea.requerimiento_id).filter((id): id is string => Boolean(id)))]
  const consultaCompras = supabase.from('v_orden_compra_material_pendiente')
    .select('id, requerimiento_id, requerimiento_detalle_id, proveedor, referencia, fecha_estimada, cantidad_comprada, cantidad_recibida, cantidad_pendiente, orden_compra_id')
    // El desempate: sin él, la compra que se acaba de guardar cambiaba de lugar con las de su misma fecha.
    .order('fecha_estimada', { nullsFirst: false }).order('orden_compra_id').order('id').limit(300)
  if (ordenId && idsRequerimiento.length > 0) consultaCompras.in('requerimiento_id', idsRequerimiento)
  const compras = (permisos.verCompras || permisos.recibir || permisos.crearCompra) && (!ordenId || idsRequerimiento.length > 0)
    ? await consultaCompras : { data: [], error: null }
  if (compras.error) throw new Error(`No se pudieron cargar las compras pendientes: ${compras.error.message}`)
  if (areas.error) throw new Error(`No se pudieron cargar las áreas receptoras: ${areas.error.message}`)

  const idsArea = (areas.data ?? []).map((area) => area.id)
  const personas = permisos.despachar && idsArea.length > 0
    ? await supabase
        .from('usuarios')
        .select('id, nombres, apellidos, area_id')
        .in('area_id', idsArea)
        .eq('activo', true)
        .order('nombres')
        .limit(300)
    : { data: [], error: null }

  if (personas.error) throw new Error(`No se pudieron cargar las personas que reciben materiales: ${personas.error.message}`)

  const idsDetalle = (atencion.data ?? []).map((linea) => linea.detalle_id).filter((id): id is string => Boolean(id))
  const decisiones = idsDetalle.length > 0
    ? await supabase.from('requerimiento_material_detalles')
        .select('id, aprobacion_diseno, decision_almacen, cantidad_stock').in('id', idsDetalle)
    : { data: [], error: null }
  if (decisiones.error) throw new Error(`No se pudieron leer las revisiones de materiales: ${decisiones.error.message}`)
  const porDetalle = new Map((decisiones.data ?? []).map((d) => [d.id, d]))
  if (idsDetalle.some((id) => !porDetalle.has(id))) {
    throw new Error('Faltan revisiones de materiales. Recarga o consulta con Administración.')
  }
  const idsCompra = (compras.data ?? []).map((compra) => compra.orden_compra_id).filter((id): id is string => Boolean(id))
  const idsLineaCompra = (compras.data ?? []).map((compra) => compra.id).filter((id): id is string => Boolean(id))
  const [entregas, precios, facturas, pendientesAlmacen, corregidas] = await Promise.all([
    idsCompra.length > 0
      ? supabase.from('ordenes_compra_materiales').select('id, numero, entregado_almacen_en, condicion_pago, dias_credito, moneda, aprobacion, recojo, con_factura').in('id', idsCompra)
      : Promise.resolve({ data: [], error: null }),
    idsLineaCompra.length > 0
      ? supabase.from('orden_compra_material_detalles').select('id, orden_compra_id, precio_unitario, cantidad, no_llega').in('orden_compra_id', idsCompra)
      : Promise.resolve({ data: [], error: null }),
    idsCompra.length > 0 && (permisos.crearCompra || permisos.verCompras)
      ? supabase.from('documentos_compra_material').select('orden_compra_id, tipo').in('orden_compra_id',idsCompra).in('tipo',['FACTURA','COMPROBANTE']).is('anulado_en', null)
      : Promise.resolve({ data: [], error: null }),
    // Lo que el conductor dejó y si Almacén ya lo validó.
    idsCompra.length > 0 && (permisos.verCompras || permisos.recibir)
      ? supabase.from('ingresos_pendientes_almacen').select('orden_compra_id, orden_compra_detalle_id, estado, cantidad, cantidad_validada').in('orden_compra_id', idsCompra)
      : Promise.resolve({ data: [], error: null }),
    // Si Logística corrigió la fecha, vale la corregida, como en Compras.
    fechasCorregidas(supabase, { oc: idsCompra }),
  ])
  if (entregas.error || precios.error || facturas.error || pendientesAlmacen.error) throw new Error('No se pudieron leer la entrega, facturas o precios de compra.')
  // Lo observado porque faltaba se termina cuando a su línea no le falta llegar nada
  // (`como_quedo_lo_observado`). Aquí lo que se devolvió y espera reposición cuenta como
  // que falta, así que esa sigue observada hasta que lo reponga.
  const faltaPorLinea = new Map((compras.data ?? []).map((l) => [l.id, Number(l.cantidad_pendiente ?? 0)]))
  const noLlegaPorLinea = new Map((precios.data ?? []).map((l) => [l.id, Number(l.no_llega)]))
  const compradoPorLinea = new Map((precios.data ?? []).map((l) => [l.id, Number(l.cantidad)]))
  const estadosPorCompra = new Map<string, string[]>()
  for (const fila of pendientesAlmacen.data ?? []) {
    const resuelto = fila.estado === 'OBSERVADO' && Number(fila.cantidad_validada ?? 0) < Number(fila.cantidad) && faltaPorLinea.get(fila.orden_compra_detalle_id) === 0
    const noLlega = noLlegaPorLinea.get(fila.orden_compra_detalle_id) ?? 0
    const estado = !resuelto ? fila.estado : noLlega === 0 ? 'COMPLETADO' : noLlega >= (compradoPorLinea.get(fila.orden_compra_detalle_id) ?? 0) ? 'NO_LLEGO' : 'CERRADO'
    estadosPorCompra.set(fila.orden_compra_id, [...(estadosPorCompra.get(fila.orden_compra_id) ?? []), estado])
  }
  const entregaPorCompra = new Map((entregas.data ?? []).map((entrega) => [entrega.id, entrega]))
  const precioPorLinea = new Map((precios.data ?? []).map((precio) => [precio.id, precio.precio_unitario]))
  return {
    lineas: (atencion.data ?? []).map((linea) => ({
      ...linea,
      aprobacion_diseno: porDetalle.get(linea.detalle_id ?? '')?.aprobacion_diseno ?? 'PROPUESTO',
      decision_almacen: porDetalle.get(linea.detalle_id ?? '')?.decision_almacen ?? 'PENDIENTE',
      cantidad_stock: porDetalle.get(linea.detalle_id ?? '')?.cantidad_stock ?? null,
    })),
    existencias: existencias.data ?? [],
    compras: (compras.data ?? []).map((compra) => ({
      ...compra,
      fecha_estimada: corregidas.get(compra.orden_compra_id ?? '')?.fecha ?? compra.fecha_estimada,
      entregado_almacen_en: entregaPorCompra.get(compra.orden_compra_id ?? '')?.entregado_almacen_en ?? null,
      condicion_pago: entregaPorCompra.get(compra.orden_compra_id ?? '')?.condicion_pago ?? 'CONTADO',
      dias_credito: entregaPorCompra.get(compra.orden_compra_id ?? '')?.dias_credito ?? 0,
      moneda: entregaPorCompra.get(compra.orden_compra_id ?? '')?.moneda ?? 'PEN',
      aprobacion: entregaPorCompra.get(compra.orden_compra_id ?? '')?.aprobacion ?? 'NO_REQUERIDA',
      numero: entregaPorCompra.get(compra.orden_compra_id ?? '')?.numero ?? null,
      // Si la fila de la OC no se pudo leer no se sabe si tiene número: se queda
      // con la referencia, como antes, en vez de llamarla «sin número».
      sin_numero: entregaPorCompra.has(compra.orden_compra_id ?? '') && !entregaPorCompra.get(compra.orden_compra_id ?? '')?.numero,
      nombre: entregaPorCompra.has(compra.orden_compra_id ?? '')
        ? nombreDeOc({ numero: entregaPorCompra.get(compra.orden_compra_id ?? '')?.numero ?? null, referencia: compra.referencia })
        : (compra.referencia ?? 'OC'),
      recojo: entregaPorCompra.get(compra.orden_compra_id ?? '')?.recojo ?? null,
      validacion: validacionDeCompra(estadosPorCompra.get(compra.orden_compra_id ?? '') ?? []),
      precio_unitario: precioPorLinea.get(compra.id ?? '') ?? null,
      con_factura: entregaPorCompra.get(compra.orden_compra_id ?? '')?.con_factura ?? true,
      // Sin factura vale la boleta o nota de venta; con factura, solo la factura.
      tiene_factura: (facturas.data ?? []).some(f=>f.orden_compra_id===compra.orden_compra_id
        && (f.tipo==='FACTURA' || entregaPorCompra.get(compra.orden_compra_id ?? '')?.con_factura===false)),
      precios_completos: (precios.data ?? []).filter(p=>p.orden_compra_id===compra.orden_compra_id).every(p=>p.precio_unitario!==null),
    }))
      // La base ordena por la fecha del documento; se vuelve a ordenar por la que se muestra, la corregida.
      .sort((a, b) => (a.fecha_estimada ?? '9999-12-31').localeCompare(b.fecha_estimada ?? '9999-12-31')),
    areas: areas.data ?? [],
    responsables: personas.data ?? [],
  }
}
