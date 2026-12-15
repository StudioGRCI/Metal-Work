import 'server-only'

import { codigosSugeridos, type CodigoSugerido, type OrdenDeCotizacion, type UnidadQuePaso } from '@/lib/datos/cotizaciones-pdf'
import { createClient } from '@/lib/supabase/server'

/**
 * Lo que la pantalla «Crear la OT» necesita de la cotización aprobada (plan de
 * las OT en el sistema, entrega 1, migración 20261217100000): su cliente, su
 * carrocería, qué unidades esperan su OT, el código interno sugerido y el PDF
 * para tenerlo al lado mientras se llena la ficha. `null` si no existe o quien
 * mira no la ve.
 */
export type CotizacionParaCrearOt = {
  id: string
  numero: string
  estado: string
  cliente: string | null
  clienteDocumento: string | null
  tipoCarroceriaId: string | null
  carroceria: string | null
  tipoUnidad: string | null
  cantidadUnidades: number
  /** Las OT que todavía espera (0: ya tiene todas, o sus unidades pasaron a otro comprador). */
  faltan: number
  libres: number[]
  otrasConCodigo: { unidad: number; codigo: string }[]
  sugerido: CodigoSugerido | null
  sinSugerencia: boolean
  urlPdf: string | null
  archivada: boolean
}

export async function cotizacionParaCrearOt(id: string): Promise<CotizacionParaCrearOt | null> {
  const supabase = await createClient()
  const { data: c, error } = await supabase
    .from('v_cotizaciones_pdf')
    .select('id, numero, estado, cliente_id, cliente, tipo_carroceria_id, carroceria, ruta_storage, mime_type, cantidad_unidades, ordenes, ordenes_faltantes, unidades_a_otro_comprador, archivada_en')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la cotización: ${error.message}`)
  if (!c?.id) return null

  const [cliente, tipo, enlace, sugeridos] = await Promise.all([
    c.cliente_id
      ? supabase.from('clientes').select('numero_documento').eq('id', c.cliente_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    c.tipo_carroceria_id
      ? supabase.from('tipos_carroceria').select('tipo_unidad').eq('id', c.tipo_carroceria_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    c.ruta_storage && (c.mime_type ?? 'application/pdf') === 'application/pdf'
      ? supabase.storage.from('cotizaciones-pdf').createSignedUrl(c.ruta_storage, 3600)
      : Promise.resolve({ data: null, error: null }),
    codigosSugeridos([c.id]).catch(() => null),
  ])

  // El documento del cliente se lee en la pantalla para reconocerlo: sin él, mejor
  // decirlo que mostrar un cliente sin RUC. El tipo solo propone y, si falta, se elige.
  if (cliente.error) throw new Error(`No se pudo leer el cliente de la cotización: ${cliente.error.message}`)
  const ordenes = (Array.isArray(c.ordenes) ? c.ordenes : []) as OrdenDeCotizacion[]
  const pasaron = (Array.isArray(c.unidades_a_otro_comprador) ? c.unidades_a_otro_comprador : []) as UnidadQuePaso[]
  const unidades = c.cantidad_unidades ?? 1
  const tomadas = new Set([...ordenes.map((o, i) => o.unidad ?? i + 1), ...pasaron.map((p) => p.unidad)])

  return {
    id: c.id,
    numero: c.numero ?? 'cotización',
    estado: c.estado ?? '',
    cliente: c.cliente,
    clienteDocumento: cliente.data?.numero_documento ?? null,
    tipoCarroceriaId: c.tipo_carroceria_id,
    carroceria: c.carroceria,
    tipoUnidad: (tipo.data?.tipo_unidad as string | null | undefined) ?? null,
    cantidadUnidades: unidades,
    faltan: c.ordenes_faltantes ?? 0,
    libres: Array.from({ length: unidades }, (_, i) => i + 1).filter((k) => !tomadas.has(k)),
    otrasConCodigo: ordenes.flatMap((o, i) => (o.codigo_interno ? [{ unidad: o.unidad ?? i + 1, codigo: o.codigo_interno }] : [])),
    sugerido: sugeridos?.get(c.id) ?? null,
    sinSugerencia: sugeridos === null,
    urlPdf: enlace.data?.signedUrl ?? null,
    archivada: Boolean(c.archivada_en),
  }
}

/** Una plantilla de ficha de la casa, para elegirla al crear la OT. */
export type PlantillaParaLaOt = {
  id: string
  nombre: string
  descripcion: string | null
  predeterminada: boolean
  tipoCarroceriaId: string | null
  carroceria: string
  lineas: number
  accesorios: number
}

/** Las plantillas activas, las de la carrocería de la cotización primero. Lanza si no se pudieron leer. */
export async function plantillasParaLaOt(): Promise<PlantillaParaLaOt[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('plantillas_de_ficha_para_la_ot')
  if (error) throw new Error(`No se pudieron leer las plantillas de la ficha: ${error.message}`)
  return (data ?? []).flatMap((p) => (!p.id ? [] : [{
    id: p.id,
    nombre: p.nombre ?? 'Plantilla sin nombre',
    descripcion: p.descripcion,
    predeterminada: Boolean(p.predeterminada),
    tipoCarroceriaId: p.tipo_carroceria_id,
    carroceria: p.carroceria ?? 'Sin carrocería',
    lineas: p.lineas ?? 0,
    accesorios: p.accesorios ?? 0,
  }]))
}

export type LineaDeFicha = { seccion: string; etiqueta: string | null; detalle: string }
export type AccesorioDeFicha = { descripcion: string; cantidad: string; unidad: string; incluye: boolean }
export type FichaDePlantilla = { id: string; nombre: string; lineas: LineaDeFicha[]; accesorios: AccesorioDeFicha[] }

/** El contenido de una plantilla, listo para llenar la OT. `null` si ya no está activa. */
export async function fichaDePlantilla(id: string): Promise<FichaDePlantilla | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ficha_de_la_plantilla_para_la_ot', { p_plantilla: id })
  if (error) throw new Error(`No se pudo leer la plantilla: ${error.message}`)
  if (!data || typeof data !== 'object') return null
  const f = data as {
    id: string
    nombre: string
    lineas: { seccion: string; etiqueta: string | null; detalle: string }[]
    accesorios: { descripcion: string; cantidad: number | string | null; unidad: string | null; incluye: boolean | null }[]
  }
  return {
    id: f.id,
    nombre: f.nombre,
    lineas: (f.lineas ?? []).map((l) => ({ seccion: l.seccion ?? '', etiqueta: l.etiqueta ?? null, detalle: l.detalle ?? '' })),
    accesorios: (f.accesorios ?? []).map((a) => ({
      descripcion: a.descripcion ?? '',
      cantidad: a.cantidad === null || a.cantidad === undefined ? '' : String(Number(a.cantidad)),
      unidad: a.unidad ?? 'unid',
      incluye: a.incluye !== false,
    })),
  }
}

/** La ficha técnica de una OT creada en el sistema, para mostrarla en la OT. Vacía si la OT se subió en PDF. */
export async function fichaTecnicaDeLaOt(ordenId: string): Promise<{
  lineas: LineaDeFicha[]
  emitida: { en: string; plantilla: string | null } | null
}> {
  const supabase = await createClient()
  const [lineas, emitida] = await Promise.all([
    supabase
      .from('ot_ficha_tecnica')
      .select('seccion, etiqueta, detalle')
      .eq('orden_id', ordenId)
      .order('orden_seccion')
      .order('orden_linea'),
    supabase.from('ot_emitidas_en_sistema').select('emitida_en, plantilla_ficha_id').eq('orden_id', ordenId).maybeSingle(),
  ])
  if (lineas.error) throw new Error(`No se pudo leer la ficha técnica de la OT: ${lineas.error.message}`)
  if (emitida.error) throw new Error(`No se pudo saber si la OT se emitió en el sistema: ${emitida.error.message}`)
  return {
    lineas: (lineas.data ?? []).map((l) => ({ seccion: l.seccion, etiqueta: l.etiqueta, detalle: l.detalle })),
    emitida: emitida.data ? { en: emitida.data.emitida_en, plantilla: emitida.data.plantilla_ficha_id } : null,
  }
}
