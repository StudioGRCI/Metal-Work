import 'server-only'

import type { DetraccionDeServicio, OrigenDelCambio, TipoDetraccion } from '@/lib/dominio/detraccion'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { igvCompra, lineasGuardadas, montosCompra } from '@/lib/dominio/compra-materiales'
import { BUCKET_DOCUMENTOS_SERVICIO } from '@/lib/dominio/finanzas'
import { BUCKET_FOTOS_RECOJO, sigueObservada, validacionDeCompra, type ValidacionIngreso } from '@/lib/dominio/logistica'
import { esCompraDeOficina, type DeQuienEsLaCompra } from '@/lib/dominio/filtros-de-compras'
import { estaCerrada } from '@/lib/dominio/filtros-de-ordenes'
import { cuentaDePago } from '@/lib/dominio/proveedores'
import { plazosDeCompras } from '@/lib/datos/plazos-compras'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { diaLima } from '@/lib/format'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'

/** Una orden de compra en el listado de Logística: número, para qué y en qué va. */
export type OrdenCompraListada = {
  id: string
  /** El número de la casa; vacío en la OC de antes de la serie, que se nombra por su referencia. */
  numero: string | null
  referencia: string
  /** «OC-0005-MW» u «OC sin número (ref. del proveedor …)», para los títulos y las frases. */
  nombre: string
  origen: string
  proveedor: string
  proveedor_documento: string | null
  moneda: string
  /** Sin IGV: el subtotal de su PDF. */
  monto: number
  /** Lo que se le paga al proveedor: con el IGV si va con factura. El mismo de Tesorería y del PDF. */
  total: number
  condicion_pago: string
  dias_credito: number
  fecha_estimada: string | null
  aprobacion: string
  motivo_rechazo: string | null
  recojo: string | null
  entregado_almacen_en: string | null
  creado_en: string
  emitida_por: string | null
  motivo: string | null
  ordenes: string[]
  unidades: string[]
  lineas: number
  /** Ya tiene su comprobante: la factura o, si es sin factura, la boleta, nota de venta o recibo. */
  tiene_factura: boolean
  /** Si el proveedor da factura. Sin factura igual se adjunta un comprobante. */
  con_factura: boolean
  /** El de la unidad (PLA_SR_O4_1_26/28…) o PLANTA. Vacío en las compras de antes. */
  codigo_interno: string | null
  /** Los RQ (RQ-0001-2026…) que esta compra atiende; vacío en las que no nacen de uno. */
  requerimientos: string[]
  /** Los códigos internos de esos RQ: la OC que junta varios no tiene uno propio. */
  codigos: string[]
  /** Compra insumos de RQ línea por línea: su código es el de cada insumo y se corrige en el RQ. */
  codigo_por_insumo: boolean
  /** Las facturas que Logística le anexó, con su número y su fecha; una OC puede ir en varias. */
  facturas: { id: string; numero: string; fecha: string | null }[]
  /** Las facturas que Contabilidad registró en Adquisiciones con esta OC y no están anexadas aquí: registradas, sin su PDF en la OC. */
  registradas: string[]
  /** Lo que hizo Almacén con lo que dejó el conductor; null mientras no lo deja. */
  validacion: ValidacionIngreso
  /** Lo que Almacén anotó al observar el ingreso. */
  observaciones: string[]
  /** Algo llegó en la cantidad que dejó el conductor y Almacén lo observó igual («dos vinieron rayadas»): recibir el resto no lo resuelve. */
  observada_entera: boolean
  /**
   * El área administrativa que la compró para su oficina (migración
   * 20261204420000): la recibe el área, no va al conductor ni al almacén.
   * `null` en la de Logística.
   */
  area: string | null
  /** Cuándo la marcó «Recibido» esa área. */
  recibida_en: string | null
}

type InsumosDeLaCompra = { requerimientos: string[]; codigos: string[]; porInsumo: boolean }

/**
 * Los RQ y los códigos internos de cada compra, de `insumos_de_compras`: la ve
 * quien ve las compras, aunque no lea los requerimientos.
 */
export async function insumosPorCompra(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const porCompra = new Map<string, InsumosDeLaCompra>()
  if (ids.length === 0) return porCompra
  const { data, error } = await todasLasFilas(() => supabase.rpc('insumos_de_compras', { p_ids: ids }), ['orden_compra_id', 'requerimiento', 'item', 'detalle_id'])
  if (error) throw new Error(`No se pudo leer qué requerimiento atiende cada compra: ${error.message}`)
  const juntos = new Map<string, { requerimientos: Set<string>; codigos: Set<string>; porInsumo: boolean }>()
  for (const fila of data) {
    if (!fila.orden_compra_id) continue
    const j = juntos.get(fila.orden_compra_id) ?? { requerimientos: new Set<string>(), codigos: new Set<string>(), porInsumo: false }
    if (fila.requerimiento) j.requerimientos.add(fila.requerimiento)
    if (fila.codigo_interno) j.codigos.add(fila.codigo_interno)
    if (fila.detalle_id) j.porInsumo = true
    juntos.set(fila.orden_compra_id, j)
  }
  for (const [id, j] of juntos) {
    porCompra.set(id, { requerimientos: [...j.requerimientos].sort(), codigos: [...j.codigos].sort(), porInsumo: j.porInsumo })
  }
  return porCompra
}

/** Lo que Almacén hizo con lo que dejó el conductor, por compra. */
type LoQueValidoAlmacen = { validacion: ValidacionIngreso; observaciones: string[]; observada_entera: boolean }

/** Quien no lee los ingresos (el conductor) recibe el mapa vacío: su lista dice «En almacén», sin la observación. */
async function loQueValidoAlmacen(supabase: Awaited<ReturnType<typeof createClient>>, dejadas: string[]): Promise<Map<string, LoQueValidoAlmacen>> {
  if (dejadas.length === 0) return new Map()
  const { data, error } = await supabase
    .from('ingresos_pendientes_almacen')
    .select('orden_compra_id, estado, cantidad, cantidad_validada, observacion')
    .in('orden_compra_id', dejadas)
  if (error) throw new Error(`No se pudo leer lo que validó Almacén: ${error.message}`)
  const filas = new Map<string, NonNullable<typeof data>>()
  for (const f of data ?? []) filas.set(f.orden_compra_id, [...(filas.get(f.orden_compra_id) ?? []), f])
  return new Map(
    [...filas].map(([id, lineas]) => {
      const observadas = lineas.filter((l) => l.estado === 'OBSERVADO')
      return [
        id,
        {
          validacion: validacionDeCompra(lineas.map((l) => l.estado)),
          observaciones: [...new Set(observadas.flatMap((l) => (l.observacion ? [l.observacion.trim()] : [])))],
          observada_entera: observadas.some((l) => Number(l.cantidad_validada ?? 0) >= Number(l.cantidad)),
        },
      ]
    }),
  )
}

/**
 * Cuántas compras observó Almacén y siguen sin resolverse: las mismas que
 * muestra Órdenes de compra con «Observadas por Almacén» en las de planta, que
 * resuelve Logística, o en las de oficina, que lleva Administración.
 */
export async function comprasObservadasPorResolver(de: DeQuienEsLaCompra): Promise<number> {
  const supabase = await createClient()
  const observados = await todasLasFilas(
    () => supabase.from('ingresos_pendientes_almacen').select('id, orden_compra_id').eq('estado', 'OBSERVADO'),
    ['id'],
  )
  if (observados.error) throw new Error(`No se pudo leer lo que observó Almacén: ${observados.error.message}`)
  const ids = [...new Set(observados.data.map((f) => f.orden_compra_id))]
  const cuantas = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 150) }, async (_, i) => {
      const tanda = ids.slice(i * 150, i * 150 + 150)
      const [compras, validadas, plazos, insumos] = await Promise.all([
        supabase.from('ordenes_compra_materiales').select('id, recojo, aprobacion, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)').in('id', tanda),
        loQueValidoAlmacen(supabase, tanda),
        plazosDeCompras(tanda),
        insumosPorCompra(supabase, tanda),
      ])
      if (compras.error) throw new Error(`No se pudieron leer las compras que observó Almacén: ${compras.error.message}`)
      return (compras.data ?? []).filter((c) => {
        const almacen = validadas.get(c.id)
        const deOficina = esCompraDeOficina({ area: c.area?.nombre ?? null, requerimientos: insumos.get(c.id)?.requerimientos ?? [] })
        return (
          almacen !== undefined &&
          !estaCerrada({ aprobacion: c.aprobacion }) &&
          (de === 'oficina') === deOficina &&
          sigueObservada({ recojo: c.recojo, validacion: almacen.validacion, observada_entera: almacen.observada_entera }, Boolean(plazos.get(c.id)?.completa_en))
        )
      }).length
    }),
  )
  return cuantas.reduce((a, b) => a + b, 0)
}

export async function cargarOrdenesCompra(): Promise<OrdenCompraListada[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ordenes_compra_listado')
  if (error) throw new Error(`No se pudieron leer las órdenes de compra: ${error.message}`)
  // Lo que el conductor dejó y si Almacén ya lo validó.
  const dejadas = (data ?? []).filter((c) => c.recojo === 'DEJADO' && c.id).map((c) => c.id as string)
  const validadas = await loQueValidoAlmacen(supabase, dejadas)
  // El listado de la base no trae estos dos datos (su forma no cambia sin
  // borrarla); se leen aparte, de a tandas para no alargar la URL.
  const ids = (data ?? []).map((c) => c.id).filter((id): id is string => Boolean(id))
  const datosCompra = new Map<string, { con_factura: boolean; codigo_interno: string | null; lineas_anuladas: unknown; lineas_rechazadas: unknown; recibida_en: string | null; area: { nombre: string } | null }>()
  const facturasDe = new Map<string, { id: string; numero: string; fecha: string | null }[]>()
  const registradasDe = new Map<string, string[]>()
  for (let i = 0; i < ids.length; i += 150) {
    const [tanda, facturas, registradas] = await Promise.all([
      supabase
        .from('ordenes_compra_materiales')
        .select('id, con_factura, codigo_interno, lineas_anuladas, lineas_rechazadas, recibida_en, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)')
        .in('id', ids.slice(i, i + 150)),
      supabase
        .from('documentos_compra_material')
        .select('id, orden_compra_id, numero_documento, fecha_emision')
        .eq('tipo', 'FACTURA')
        .not('numero_documento', 'is', null)
        .is('anulado_en', null)
        .in('orden_compra_id', ids.slice(i, i + 150))
        .order('fecha_emision'),
      // La factura que Contabilidad registró en Adquisiciones: en la OC salía «Factura pendiente» (27/10/2026).
      supabase
        .from('adquisiciones_ordenes_compra')
        .select('orden_compra_id, adquisicion:adquisiciones!inner(numero_documento, estado)')
        .is('quitada_en', null)
        .eq('adquisicion.estado', 'REGISTRADA')
        .in('orden_compra_id', ids.slice(i, i + 150)),
    ])
    if (tanda.error) throw new Error(`No se pudo leer el comprobante de las compras: ${tanda.error.message}`)
    if (facturas.error) throw new Error(`No se pudieron leer las facturas anexadas a las compras: ${facturas.error.message}`)
    if (registradas.error) throw new Error(`No se pudieron leer las facturas registradas de las compras: ${registradas.error.message}`)
    for (const r of registradas.data ?? []) {
      const numero = (r.adquisicion as { numero_documento: string } | null)?.numero_documento
      if (numero) registradasDe.set(r.orden_compra_id, [...(registradasDe.get(r.orden_compra_id) ?? []), numero])
    }
    for (const fila of tanda.data ?? []) datosCompra.set(fila.id, fila)
    for (const f of facturas.data ?? []) {
      if (!f.numero_documento) continue
      facturasDe.set(f.orden_compra_id, [...(facturasDe.get(f.orden_compra_id) ?? []), { id: f.id, numero: f.numero_documento, fecha: f.fecha_emision }])
    }
  }
  // Subtotal y total de cada OC, de la misma cuenta que usan el PDF, Tesorería
  // y Contabilidad (`montos_de_compras`, migración 20261203510000): con líneas
  // escritas con IGV, el IGV ya no es el 18 % del monto redondeado. La rechazada
  // y la anulada soltaron sus líneas: su monto sale de las que guardaron, abajo.
  const montosDe = new Map<string, { subtotal: number; total: number }>()
  const vivas = (data ?? []).flatMap((c) => (c.id && c.aprobacion !== 'RECHAZADA' && c.aprobacion !== 'ANULADA' ? [c.id] : []))
  const tandas: string[][] = []
  for (let i = 0; i < vivas.length; i += 500) tandas.push(vivas.slice(i, i + 500))
  // Los montos y los insumos no dependen uno del otro: se piden a la vez. Los
  // insumos dicen qué RQ atiende cada compra y con qué código interno: la OC
  // que junta insumos de varios RQ los nombra a todos.
  const [montosPorTanda, insumos] = await Promise.all([
    Promise.all(tandas.map((p_ids) => supabase.rpc('montos_de_compras', { p_ids }))),
    insumosPorCompra(supabase, ids),
  ])
  for (const montos of montosPorTanda) {
    if (montos.error) throw new Error(`No se pudo calcular el total de las compras: ${montos.error.message}`)
    for (const m of montos.data ?? []) {
      if (m.compra) montosDe.set(m.compra, { subtotal: Number(m.subtotal), total: Number(m.total) })
    }
  }
  // Una OC viva puede quedar sin montos: la lista de la base deja ver a quien
  // emite compras (Administración) las OC de un requerimiento cuyas líneas la
  // política le esconde si no ve requerimientos, y `montos_de_compras` lee con
  // los permisos de quien llama. Esa fila lleva el monto que da la lista, con
  // el IGV de siempre, como antes de 20261203510000; lanzar un error aquí
  // tumbaba la pantalla entera para ese puesto.
  return (data ?? []).map((c) => {
    const datos = datosCompra.get(c.id ?? '')
    const conFactura = datos?.con_factura ?? true
    // Solo la rechazada y la anulada llegan aquí sin montos de la base: ya no
    // tienen líneas vivas. Su monto sale de las que guardaron, con la misma
    // cuenta que su PDF y que Aprobación; sumando cantidad × precio sin IGV de
    // corrido, la que tenía líneas con IGV decía un céntimo menos.
    const guardadas = lineasGuardadas(datos?.lineas_rechazadas ?? datos?.lineas_anuladas)
    const montos = montosDe.get(c.id ?? '') ?? (guardadas.length > 0 ? montosCompra(guardadas, conFactura) : undefined)
    // Sin líneas guardadas (una OC de antes de que se guardaran) queda el monto del listado, con el IGV de siempre.
    const monto = montos?.subtotal ?? Math.round(Number(c.monto ?? 0) * 100) / 100
    const total = montos?.total ?? (conFactura ? Math.round((monto + igvCompra(monto)) * 100) / 100 : monto)
    return {
    id: c.id ?? '',
    numero: c.numero?.trim() || null,
    referencia: c.referencia ?? '',
    nombre: nombreDeOc({ numero: c.numero?.trim() || null, referencia: c.referencia }),
    origen: c.origen ?? 'REQUERIMIENTO',
    proveedor: c.proveedor ?? '',
    proveedor_documento: c.proveedor_documento,
    moneda: c.moneda ?? 'PEN',
    monto,
    total,
    condicion_pago: c.condicion_pago ?? 'CONTADO',
    dias_credito: c.dias_credito ?? 0,
    fecha_estimada: c.fecha_estimada,
    aprobacion: c.aprobacion ?? 'NO_REQUERIDA',
    motivo_rechazo: c.motivo_rechazo,
    recojo: c.recojo,
    entregado_almacen_en: c.entregado_almacen_en,
    creado_en: c.creado_en ?? '',
    emitida_por: c.emitida_por,
    motivo: c.motivo,
    ordenes: c.ordenes ?? [],
    unidades: c.unidades ?? [],
    lineas: c.lineas ?? 0,
    tiene_factura: c.tiene_factura === true,
    con_factura: conFactura,
    codigo_interno: datosCompra.get(c.id ?? '')?.codigo_interno ?? null,
    area: datosCompra.get(c.id ?? '')?.area?.nombre ?? null,
    recibida_en: datosCompra.get(c.id ?? '')?.recibida_en ?? null,
    requerimientos: insumos.get(c.id ?? '')?.requerimientos ?? [],
    codigos: insumos.get(c.id ?? '')?.codigos ?? [],
    codigo_por_insumo: insumos.get(c.id ?? '')?.porInsumo ?? false,
    facturas: facturasDe.get(c.id ?? '') ?? [],
    registradas: (registradasDe.get(c.id ?? '') ?? []).filter((n) => !(facturasDe.get(c.id ?? '') ?? []).some((f) => f.numero === n)),
    validacion: validadas.get(c.id ?? '')?.validacion ?? null,
    observaciones: validadas.get(c.id ?? '')?.observaciones ?? [],
    observada_entera: validadas.get(c.id ?? '')?.observada_entera ?? false,
    }
  })
}

/** Lo que el conductor necesita para ir, recoger y dejar. Sin precios. */
export type LineaRecojo = { material_codigo: string | null; material: string | null; unidad: string | null; cantidad: number; orden: string | null }

/** Una foto que el conductor tomó al recogerla, con su enlace firmado por una hora. */
export type FotoDeRecojo = { ruta: string; url: string | null }

/** La última vez que el conductor no pudo recogerla, y cuántas van. */
export type RecojoNoLogrado = { motivo: string; registrado_en: string; salio_en: string | null; quien: string | null; veces: number }

/** La guía de remisión vigente de una compra, cargada por Contabilidad. */
export type GuiaRemision = { id: string; numero: string; fecha: string; nombre_archivo: string; cargada_en: string }

export type CompraParaRecojo = {
  id: string
  /** El número de la casa; vacío en la OC de antes de la serie, que se nombra por su referencia. */
  numero: string | null
  referencia: string
  /** «OC-0005-MW» u «OC sin número (ref. del proveedor …)», para los títulos y las frases. */
  nombre: string
  origen: string
  proveedor: string
  proveedor_documento: string | null
  proveedor_direccion: string | null
  proveedor_telefono: string | null
  proveedor_contacto: string | null
  recojo: string
  pedido_en: string | null
  /** Cuándo marcó «Salgo a recoger»; vacía si marcó directo que la recogió. */
  en_recojo_en: string | null
  recogido_en: string | null
  dejado_en: string | null
  fecha_estimada: string | null
  creado_en: string | null
  ordenes: string[]
  /** Los RQ (RQ-0001-2026…) que esta compra atiende. */
  requerimientos: string[]
  /** Los códigos internos de esos RQ: la OC que junta varios no tiene uno propio. */
  codigos: string[]
  lineas: LineaRecojo[]
  /** Con factura se pide la factura; sin factura, boleta, nota de venta o recibo. */
  con_factura: boolean
  comprobante_adjunto: boolean
  codigo_interno: string | null
  /** Si Logística la puso en la lista del conductor. */
  en_lista: boolean
  /** Cuándo Logística la puso en la lista: cambia cada vez que la vuelve a programar. */
  programado_en: string | null
  /** 1.º, 2.º… entre las pendientes de recojo que están en la lista; vacío si no. */
  lugar: number | null
  /** El peso que puso Logística; se queda aunque la saque de la lista. */
  peso_kg: number | null
  guia: GuiaRemision | null
  guias_anuladas: number
  /** Lo que fotografió al recogerla (opcional). */
  fotos: FotoDeRecojo[]
  /** Si alguna vez no se pudo recoger: lo último que dijo el conductor. */
  no_logrado: RecojoNoLogrado | null
  /** De la que dejó, lo que hizo Almacén; `null` si no la dejó o si quien mira no lee los ingresos. */
  validacion: ValidacionIngreso
  /** Lo que Almacén anotó al observarla. */
  observaciones: string[]
  observada_entera: boolean
}

/**
 * Las compras con el conductor —pendientes, en recojo y recogidas— y las que
 * dejó en almacén esta semana, con su lugar en la lista, su peso y su guía de
 * remisión (migración 20261015140000). La misma lista la leen Logística, que la
 * programa; Contabilidad, que carga la guía; y el conductor, que la recoge.
 */
/** PostgREST no conoce la función (PGRST202), o Postgres no la tiene (42883). */
const faltaLaFuncion = (e: { code?: string }) => e.code === 'PGRST202' || e.code === '42883'

export async function cargarRecojos(): Promise<CompraParaRecojo[]> {
  const supabase = await createClient()
  // Las fotos y los intentos van en sus funciones, con el mismo permiso: no cambian las columnas de compras_en_gestion.
  const [{ data, error }, fotos, intentos] = await Promise.all([
    unaVez('compras_en_gestion'),
    supabase.rpc('recojo_fotos_en_gestion'),
    supabase.rpc('recojos_no_logrados_en_gestion'),
  ])
  if (error) throw new Error(`No se pudieron leer los recojos: ${error.message}`)
  // Si el despliegue llega antes que la migración 20261125500000, la lista se
  // sigue viendo sin fotos ni intentos, en vez de caerse la pantalla entera.
  if (fotos.error && !faltaLaFuncion(fotos.error)) throw new Error(`No se pudieron leer las fotos de los recojos: ${fotos.error.message}`)
  if (intentos.error && !faltaLaFuncion(intentos.error)) throw new Error(`No se pudo leer qué recojos no se lograron: ${intentos.error.message}`)
  const [insumos, validadas, enlaces] = await Promise.all([
    insumosPorCompra(supabase, (data ?? []).flatMap((c) => (c.id && !c.codigo_interno ? [c.id] : []))),
    loQueValidoAlmacen(supabase, (data ?? []).flatMap((c) => (c.id && c.recojo === 'DEJADO' ? [c.id] : []))),
    enlacesDeFotosDeRecojo(supabase, (fotos.data ?? []).flatMap((f) => (f.ruta ? [f.ruta] : []))),
  ])
  const fotosDe = new Map<string, FotoDeRecojo[]>()
  for (const f of fotos.data ?? []) {
    if (!f.orden_compra_id || !f.ruta) continue
    fotosDe.set(f.orden_compra_id, [...(fotosDe.get(f.orden_compra_id) ?? []), { ruta: f.ruta, url: enlaces[f.ruta] ?? null }])
  }
  // Vienen del más reciente al más viejo: el primero de cada compra es el que se muestra.
  const noLogradoDe = new Map<string, RecojoNoLogrado>()
  for (const n of intentos.data ?? []) {
    if (!n.orden_compra_id || !n.motivo || !n.registrado_en) continue
    const antes = noLogradoDe.get(n.orden_compra_id)
    if (antes) antes.veces += 1
    else
      noLogradoDe.set(n.orden_compra_id, {
        motivo: n.motivo,
        registrado_en: n.registrado_en,
        salio_en: n.salio_en,
        quien: n.registrado_por_nombre,
        veces: 1,
      })
  }
  return (data ?? []).map((c) => ({
    id: c.id ?? '',
    numero: c.numero?.trim() || null,
    referencia: c.referencia ?? '',
    nombre: nombreDeOc({ numero: c.numero?.trim() || null, referencia: c.referencia }),
    origen: c.origen ?? 'REQUERIMIENTO',
    proveedor: c.proveedor ?? '',
    proveedor_documento: c.proveedor_documento,
    proveedor_direccion: c.proveedor_direccion,
    proveedor_telefono: c.proveedor_telefono,
    proveedor_contacto: c.proveedor_contacto,
    recojo: c.recojo ?? 'POR_RECOGER',
    pedido_en: c.pedido_en,
    en_recojo_en: c.en_recojo_en,
    recogido_en: c.recogido_en,
    dejado_en: c.dejado_en,
    // La que vale hoy: la corregida, si Logística la corrigió (20261126946000).
    fecha_estimada: c.fecha_estimada,
    creado_en: c.creado_en,
    ordenes: c.ordenes ?? [],
    requerimientos: c.requerimientos ?? [],
    codigos: insumos.get(c.id ?? '')?.codigos ?? [],
    lineas: ((c.lineas as LineaRecojo[] | null) ?? []).map((l) => ({ ...l, cantidad: Number(l.cantidad) })),
    con_factura: c.con_factura ?? true,
    comprobante_adjunto: c.comprobante_adjunto === true,
    codigo_interno: c.codigo_interno,
    en_lista: c.en_lista === true,
    programado_en: c.programado_en ?? null,
    lugar: c.lugar,
    peso_kg: c.peso_kg === null ? null : Number(c.peso_kg),
    guia:
      c.guia_id && c.guia_numero
        ? { id: c.guia_id, numero: c.guia_numero, fecha: c.guia_fecha ?? '', nombre_archivo: c.guia_nombre_archivo ?? '', cargada_en: c.guia_cargada_en ?? '' }
        : null,
    guias_anuladas: c.guias_anuladas ?? 0,
    fotos: fotosDe.get(c.id ?? '') ?? [],
    no_logrado: noLogradoDe.get(c.id ?? '') ?? null,
    validacion: validadas.get(c.id ?? '')?.validacion ?? null,
    observaciones: validadas.get(c.id ?? '')?.observaciones ?? [],
    observada_entera: validadas.get(c.id ?? '')?.observada_entera ?? false,
  }))
}

/** Los enlaces firmados de las fotos del recojo. Sin ellos la tarjeta igual sirve: dice que hay fotos. */
async function enlacesDeFotosDeRecojo(supabase: Awaited<ReturnType<typeof createClient>>, rutas: string[]) {
  const enlaces: Record<string, string> = {}
  if (rutas.length === 0) return enlaces
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS_RECOJO).createSignedUrls(rutas, 3600)
  if (error || !data) {
    // La tarjeta dice que hay fotos y que no se pudieron abrir; el porqué queda en el registro del servidor.
    console.error(`No se pudieron firmar las fotos del recojo: ${error?.message ?? 'sin respuesta'}`)
    return enlaces
  }
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

export type OrdenServicioListada = {
  id: string
  numero: string
  referencia: string | null
  proveedor: string
  proveedor_documento: string | null
  orden: string | null
  unidad: string | null
  area: string | null
  descripcion: string
  fecha_inicio: string | null
  fecha_fin: string | null
  moneda: string
  monto: number
  monto_pen: number | null
  condicion_pago: string
  dias_credito: number
  aprobacion: string
  motivo_rechazo: string | null
  estado: string
  motivo_anulacion: string | null
  observacion_conformidad: string | null
  creado_en: string
  emitida_por: string | null
  atrasada: boolean
  /** Vacío solo en las OS de antes de que se pidiera. */
  codigo_interno: string | null
  detraccion: DetraccionDeServicio
  documentos: DocumentoDeServicio[]
  /** Cada documento de la OS (pedido 17 de Administración); `null` si no se pudo leer. */
  control: ControlDocumental | null
  /** La cuenta activa del proveedor, para quien lee las cuentas (`proveedores.ver_cuentas`); los demás solo saben si la tiene. */
  cuenta: { banco: string; numero: string; moneda: string } | null
  /** Lo que Tesorería ya pagó de ella: con algo pagado no se anula hasta que Tesorería anule esos pagos. */
  pagada: 'NADA' | 'PARTE' | 'TODA'
  /** Con la detracción depositada, o pagada entera, ya no cambia cuánto va a cada parte (`servicio_con_el_cambio_fijo`). */
  detraccion_fija: boolean
}

export type PuntoDocumental = 'TIENE' | 'FALTA' | 'NO_APLICA'

/** Lo que pide el control documental de una OS (`control_documental_de_servicios`, migración 20261212140000). */
export type ControlDocumental = {
  tiene_cuenta: boolean
  aprobada: PuntoDocumental
  conformidad: PuntoDocumental
  comprobante: PuntoDocumental
  guia: PuntoDocumental
  informe: PuntoDocumental
  detraccion: PuntoDocumental
}

const comoPunto = (v: string | null): PuntoDocumental => (v === 'TIENE' || v === 'NO_APLICA' ? v : 'FALTA')

/**
 * El control documental de esas OS, por su id. Corre con el RLS de quien
 * pregunta: la OS que no ve no viene. Sin respuesta de la base, `null`: la
 * lista sale igual y lo dice.
 */
export async function controlDocumentalDeServicios(ids: string[]): Promise<Map<string, ControlDocumental> | null> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('control_documental_de_servicios', { p_ids: ids })
  if (error) {
    console.error(`No se pudo leer el control documental de las órdenes de servicio: ${error.message}`)
    return null
  }
  return new Map(
    (data ?? []).flatMap((c) =>
      c.orden_servicio_id
        ? [[c.orden_servicio_id, {
            tiene_cuenta: c.tiene_cuenta === true,
            aprobada: comoPunto(c.aprobada),
            conformidad: comoPunto(c.conformidad),
            comprobante: comoPunto(c.comprobante),
            guia: comoPunto(c.guia),
            informe: comoPunto(c.informe),
            detraccion: comoPunto(c.detraccion),
          }] as const]
        : [],
    ),
  )
}

/** Las cuentas activas de cada proveedor, de la más antigua a la más nueva. Quien no lee las cuentas recibe el mapa vacío. */
type CuentaDeProveedor = { banco: string; numero: string; moneda: string }

/** La cuenta a la que se le paga, en la moneda del documento; nunca la de detracciones. */
export function cuentaParaLaMoneda(cuentas: CuentaDeProveedor[] | undefined, moneda: string | null | undefined): CuentaDeProveedor | null {
  return cuentaDePago(cuentas, moneda)
}

export async function cuentasDeProveedores(ids: string[]): Promise<Map<string, CuentaDeProveedor[]>> {
  const mapa = new Map<string, CuentaDeProveedor[]>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('proveedor_cuentas')
    .select('proveedor_id, banco, numero_cuenta, moneda')
    .in('proveedor_id', ids)
    .eq('activo', true)
    .order('creado_en')
    .order('id')
  // Que no se pueda leer no es «sin cuenta»: la pantalla diría que falta lo que está.
  if (error) throw new Error(`No se pudieron leer las cuentas de los proveedores: ${error.message}`)
  for (const c of data ?? []) {
    mapa.set(c.proveedor_id, [...(mapa.get(c.proveedor_id) ?? []), { banco: c.banco, numero: c.numero_cuenta, moneda: c.moneda }])
  }
  return mapa
}

/** La factura, la boleta, el recibo o el contrato de una OS, con su enlace (migración 20261020210000). */
export type DocumentoDeServicio = {
  id: string
  tipo: string
  numero: string | null
  nombre: string
  creado_en: string
  /** La fecha de emisión que dice el comprobante; la de la factura decide el cambio de la OS en dólares (20261126947000). */
  fecha_emision: string | null
  /** Null si la firma falló o la política de quien mira no lo deja abrir: el documento se lista igual. */
  url: string | null
  /** Storage firmó la tanda y este archivo no estaba: hay que anularlo y adjuntarlo de nuevo. */
  faltaArchivo: boolean
}

/**
 * Los documentos vigentes de esas OS, por OS, con su enlace firmado. Quien no
 * los puede ver (el RLS de la tabla) recibe la lista vacía.
 */
export async function documentosDeServicios(ids: string[]): Promise<Map<string, DocumentoDeServicio[]>> {
  const mapa = new Map<string, DocumentoDeServicio[]>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  // De 150 en 150 para que la URL no crezca sin límite; las tandas van a la vez.
  const tandas = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150))
  const leidas = await Promise.all(
    tandas.map(async (tanda) => {
      const { data, error } = await supabase
        .from('documentos_orden_servicio')
        .select('id, orden_servicio_id, tipo, numero, nombre_archivo, ruta_storage, creado_en, fecha_emision')
        .in('orden_servicio_id', tanda)
        .is('anulado_en', null)
        .order('creado_en')
      if (error) throw new Error(`No se pudieron leer los documentos de las órdenes de servicio: ${error.message}`)
      return data ?? []
    }),
  )
  const filas = leidas.flat()
  const urls = new Map<string, string>()
  const faltan = new Set<string>()
  if (filas.length > 0) {
    const { data, error } = await supabase.storage.from(BUCKET_DOCUMENTOS_SERVICIO).createSignedUrls([...new Set(filas.map((f) => f.ruta_storage))], 600)
    // Sin enlace el documento se lista igual: se ve qué hay aunque no se abra. Si
    // falló la tanda entera, no se sabe qué archivo falta y no se dice que falte.
    if (error) console.error('No se pudieron firmar los documentos de las órdenes de servicio:', error.message)
    for (const e of data ?? []) {
      if (e.path && e.signedUrl) urls.set(e.path, e.signedUrl)
      else if (e.path && e.error) faltan.add(e.path)
    }
  }
  for (const f of filas) {
    const lista = mapa.get(f.orden_servicio_id) ?? []
    lista.push({
      id: f.id,
      tipo: f.tipo,
      numero: f.numero,
      nombre: f.nombre_archivo,
      creado_en: f.creado_en,
      fecha_emision: f.fecha_emision,
      url: urls.get(f.ruta_storage) ?? null,
      faltaArchivo: faltan.has(f.ruta_storage),
    })
    mapa.set(f.orden_servicio_id, lista)
  }
  return mapa
}

/** Los tipos de servicio con detracción, con el porcentaje y el mínimo de SUNAT. */
export async function cargarTiposDetraccion(): Promise<TipoDetraccion[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('detracciones_servicio')
    .select('codigo, descripcion, porcentaje, monto_minimo, ejemplos, base_legal')
    .eq('activo', true)
    .order('orden')
  if (error) throw new Error(`No se pudieron leer los tipos de detracción: ${error.message}`)
  return (data ?? []).map((t) => ({ ...t, porcentaje: Number(t.porcentaje), monto_minimo: Number(t.monto_minimo) }))
}

/** La detracción tal como la guarda y la calcula la base. */
export const COLUMNAS_DETRACCION =
  'id, codigo_interno, lleva_igv, aprobada_con_igv, detraccion_afecta, detraccion_codigo, detraccion_porcentaje, detraccion_minimo, detraccion_motivo, total_con_igv_pen, detraccion_monto, creado_en, fecha_cambio, moneda'

type FilaDetraccion = {
  id: string
  codigo_interno: string | null
  lleva_igv: boolean
  aprobada_con_igv: boolean | null
  detraccion_afecta: boolean | null
  detraccion_codigo: string | null
  detraccion_porcentaje: number | null
  detraccion_minimo: number | null
  detraccion_motivo: string | null
  total_con_igv_pen: number | null
  detraccion_monto: number | null
  creado_en: string
  fecha_cambio: string | null
  moneda: string
}

const SIN_DEFINIR: DetraccionDeServicio = {
  lleva_igv: true,
  afecta: null,
  codigo: null,
  descripcion: null,
  porcentaje: null,
  minimo: null,
  motivo: null,
  total_con_igv_pen: null,
  monto: null,
}

/**
 * De dónde sale el cambio de una OS en otra moneda, como lo dice la base
 * (`cambio_de_los_servicios`, 20261126947000). La pantalla no lo deduce: depende de la factura, de
 * los pagos y de los cambios registrados, y no todo el que ve la OS puede leerlos (Almacén leía
 * «su detracción ya estaba depositada» de una OS sin pagos, porque no veía su factura).
 */
export type CambioDelServicio = {
  origen: OrigenDelCambio
  dia: string
  registrado_el: string | null
  se_espera: boolean
}

/** El cambio de esas OS, por su id. La que está en soles, o la que quien mira no ve, no viene. */
export async function cambioDeLosServicios(ids: string[]): Promise<Map<string, CambioDelServicio>> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambio_de_los_servicios', { p_ids: ids })
  if (error) throw new Error(`No se pudo leer con qué tipo de cambio van las órdenes de servicio: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((c) =>
      c.orden_servicio_id && c.dia
        ? [[c.orden_servicio_id, { origen: c.origen as OrigenDelCambio, dia: c.dia, registrado_el: c.registrado_el, se_espera: c.se_espera === true }] as const]
        : [],
    ),
  )
}

/** El día que le toca a la OS para su cambio: el de su factura o, sin ella, el día en que se emitió. */
const diaQueLeToca = (f: Pick<FilaDetraccion, 'fecha_cambio' | 'creado_en'>) => f.fecha_cambio ?? diaLima(f.creado_en)

export function detraccionDeFila(
  f: FilaDetraccion | undefined,
  tipos: TipoDetraccion[],
  /**
   * De dónde sale su cambio (`cambioDeLosServicios`), donde la pantalla lo dice. Sin él no se dice
   * con qué cambio va: Aprobación decide antes de que exista la factura, y ahí no se dice que falta.
   */
  cambio?: CambioDelServicio,
): DetraccionDeServicio {
  if (!f) return SIN_DEFINIR
  const numeroONulo = (v: number | null) => (v === null ? null : Number(v))
  return {
    lleva_igv: f.lleva_igv,
    aprobada_con_igv: f.aprobada_con_igv,
    afecta: f.detraccion_afecta,
    codigo: f.detraccion_codigo,
    descripcion: tipos.find((t) => t.codigo === f.detraccion_codigo)?.descripcion ?? null,
    porcentaje: numeroONulo(f.detraccion_porcentaje),
    minimo: numeroONulo(f.detraccion_minimo),
    motivo: f.detraccion_motivo,
    total_con_igv_pen: numeroONulo(f.total_con_igv_pen),
    monto: numeroONulo(f.detraccion_monto),
    // El día cuyo cambio le toca: el de su factura; sin factura, el día en que se emitió.
    dia_del_cambio: cambio?.dia ?? diaQueLeToca(f),
    ...(f.moneda === 'PEN' || !cambio
      ? { origen_del_cambio: null }
      : { origen_del_cambio: cambio.origen, cambio_registrado_el: cambio.registrado_el, espera_el_cambio: cambio.se_espera }),
  }
}

/**
 * Lo que Tesorería ya pagó de cada OS, para decirlo antes de anularla o de
 * corregir su detracción. Las mismas reglas que `avanzar_orden_servicio` y
 * `corregir_orden_servicio` (migración 20270104100000), que son las que mandan:
 * si no se pudo leer, la ventana sale como siempre y responde la base.
 */
type PagadoDelServicio = Pick<OrdenServicioListada, 'pagada' | 'detraccion_fija'> & { alProveedor: number }
async function pagadoDeServicios(ids: string[]): Promise<Map<string, PagadoDelServicio>> {
  const mapa = new Map<string, PagadoDelServicio>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  const tandas = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150))
  await Promise.all(
    tandas.map(async (tanda) => {
      const { data, error } = await supabase
        .from('pagos_orden_servicio')
        .select('orden_servicio_id, destino, cancela, monto')
        .in('orden_servicio_id', tanda)
        .is('anulado_en', null)
      if (error) console.error('No se pudieron leer los pagos de las órdenes de servicio:', error.message)
      for (const p of data ?? []) {
        const antes = mapa.get(p.orden_servicio_id)
        mapa.set(p.orden_servicio_id, {
          pagada: p.cancela || antes?.pagada === 'TODA' ? 'TODA' : 'PARTE',
          detraccion_fija: p.cancela || p.destino === 'DETRACCION' || antes?.detraccion_fija === true,
          alProveedor: Math.round(((antes?.alProveedor ?? 0) + (p.destino === 'PROVEEDOR' ? Number(p.monto) : 0)) * 100) / 100,
        })
      }
    }),
  )
  return mapa
}

/** Sin IGV no hay detracción que esperar: con su monto cobrado está pagada, aunque fuera a cuenta (`servicio_pagado`). */
function pagadaDe(pago: PagadoDelServicio | undefined, llevaIgv: boolean, monto: number): OrdenServicioListada['pagada'] {
  if (!pago) return 'NADA'
  return !llevaIgv && pago.alProveedor >= monto ? 'TODA' : pago.pagada
}

/**
 * Las OS con su código interno y su detracción. El listado de la base no los
 * trae (cambiarle las columnas exige borrarlo, y el conector de producción no
 * deja); se leen de la tabla, con las mismas 300 últimas.
 */
export async function cargarOrdenesServicio(): Promise<OrdenServicioListada[]> {
  const supabase = await createClient()
  const [{ data, error }, extra, tipos] = await Promise.all([
    supabase.rpc('ordenes_servicio_listado'),
    supabase.from('ordenes_servicio').select(`${COLUMNAS_DETRACCION}, proveedor_id`).order('creado_en', { ascending: false }).limit(300),
    cargarTiposDetraccion(),
  ])
  if (error) throw new Error(`No se pudieron leer las órdenes de servicio: ${error.message}`)
  if (extra.error) throw new Error(`No se pudo leer la detracción de las órdenes de servicio: ${extra.error.message}`)
  const porId = new Map((extra.data ?? []).map((f) => [f.id, f]))
  const ids = (data ?? []).flatMap((s) => (s.id ? [s.id] : []))
  const [documentos, cambios, control, cuentas, pagadas] = await Promise.all([
    documentosDeServicios(ids),
    cambioDeLosServicios((extra.data ?? []).filter((f) => f.moneda !== 'PEN').map((f) => f.id)),
    controlDocumentalDeServicios(ids),
    cuentasDeProveedores([...new Set((extra.data ?? []).map((f) => f.proveedor_id))]),
    pagadoDeServicios(ids),
  ])
  return (data ?? []).map((s) => ({
    id: s.id ?? '',
    numero: s.numero ?? '',
    referencia: s.referencia,
    proveedor: s.proveedor ?? '',
    proveedor_documento: s.proveedor_documento,
    orden: s.orden,
    unidad: s.unidad,
    area: s.area,
    descripcion: s.descripcion ?? '',
    fecha_inicio: s.fecha_inicio,
    fecha_fin: s.fecha_fin,
    moneda: s.moneda ?? 'PEN',
    monto: Number(s.monto ?? 0),
    monto_pen: s.monto_pen === null ? null : Number(s.monto_pen),
    condicion_pago: s.condicion_pago ?? 'CONTADO',
    dias_credito: s.dias_credito ?? 0,
    aprobacion: s.aprobacion ?? 'POR_APROBAR',
    motivo_rechazo: s.motivo_rechazo,
    estado: s.estado ?? 'EMITIDA',
    motivo_anulacion: s.motivo_anulacion,
    observacion_conformidad: s.observacion_conformidad,
    creado_en: s.creado_en ?? '',
    emitida_por: s.emitida_por,
    atrasada: s.atrasada === true,
    codigo_interno: porId.get(s.id ?? '')?.codigo_interno ?? null,
    detraccion: detraccionDeFila(porId.get(s.id ?? ''), tipos, cambios.get(s.id ?? '')),
    documentos: documentos.get(s.id ?? '') ?? [],
    control: control ? (control.get(s.id ?? '') ?? null) : null,
    cuenta: cuentaParaLaMoneda(cuentas.get(porId.get(s.id ?? '')?.proveedor_id ?? ''), s.moneda),
    pagada: pagadaDe(pagadas.get(s.id ?? ''), porId.get(s.id ?? '')?.lleva_igv ?? true, Number(s.monto ?? 0)),
    detraccion_fija: pagadas.get(s.id ?? '')?.detraccion_fija ?? false,
  }))
}

export type AreaSolicitante = { id: string; codigo: string; nombre: string }

/** Las áreas que piden servicios afuera. */
export async function areasSolicitantes(): Promise<AreaSolicitante[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('areas')
    .select('id, codigo, nombre')
    .eq('activo', true)
    .order('nombre')
  if (error) throw new Error(`No se pudieron leer las áreas: ${error.message}`)
  return data ?? []
}

export type PrecioAnterior = {
  material_id: string
  descripcion: string
  unidad: string | null
  moneda: string
  /** Sin IGV, el de esta OC. */
  precio: number
  /** La última OC vigente de antes, con el mismo insumo y la misma moneda, al mismo proveedor. */
  mismo: { precio: number; oc: string; en: string } | null
  /** Y a otro proveedor. */
  otro: { precio: number; oc: string; proveedor: string; en: string } | null
}

/**
 * Cada insumo de esas OC contra lo que costó antes, al mismo proveedor y a
 * otro (pedido 28 de Administración, entrega 3): lo calcula la base con los
 * permisos de quien mira (`precios_anteriores_de_compras`), de 150 en 150.
 */
export async function preciosAnterioresDeCompras(ids: string[]): Promise<Map<string, PrecioAnterior[]>> {
  const porCompra = new Map<string, PrecioAnterior[]>()
  if (ids.length === 0) return porCompra
  const supabase = await createClient()
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.rpc('precios_anteriores_de_compras', { p_ids: ids.slice(i, i + 150) })
    if (error) throw new Error(`No se pudo comparar el precio de las compras con las de antes: ${error.message}`)
    for (const f of data ?? []) {
      if (!f.orden_compra_id || !f.material_id || f.precio === null) continue
      const fila: PrecioAnterior = {
        material_id: f.material_id,
        descripcion: f.descripcion ?? '',
        unidad: f.unidad,
        moneda: f.moneda ?? 'PEN',
        precio: Number(f.precio),
        mismo: f.mismo_precio !== null && f.mismo_oc && f.mismo_en ? { precio: Number(f.mismo_precio), oc: f.mismo_oc, en: f.mismo_en } : null,
        otro:
          f.otro_precio !== null && f.otro_oc && f.otro_en
            ? { precio: Number(f.otro_precio), oc: f.otro_oc, proveedor: f.otro_proveedor ?? '', en: f.otro_en }
            : null,
      }
      porCompra.set(f.orden_compra_id, [...(porCompra.get(f.orden_compra_id) ?? []), fila])
    }
  }
  return porCompra
}
