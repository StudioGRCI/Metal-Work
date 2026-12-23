import 'server-only'

import { codigosSugeridos, unidadesLibresYaFacturadas, type CodigoSugerido, type OrdenDeCotizacion, type UnidadFacturada, type UnidadQuePaso } from '@/lib/datos/cotizaciones-pdf'
import { createClient } from '@/lib/supabase/server'
import { TIPO_TRABAJO, definir } from '@/lib/dominio/estados'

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
  /** Las unidades sin OT que ya tienen factura (`unidadesLibresYaFacturadas`): toma el código que se ponga aquí. `null`: no se pudo leer, y se dice. */
  facturadas: UnidadFacturada[] | null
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

  const [cliente, tipo, enlace, sugeridos, facturadas] = await Promise.all([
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
    // Es un aviso de ayuda: si no se puede leer, la OT se crea igual (como en Cotización).
    unidadesLibresYaFacturadas([c.id]).catch((e: unknown) => {
      console.error('Crear la OT: no se pudo leer qué unidades ya tienen factura.', e)
      return null
    }),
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
    facturadas: facturadas ? (facturadas.get(c.id) ?? []) : null,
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
  /** La última corrección (parte 2): `null` mientras sigue la versión 1. */
  version: VersionDeLaFicha | null
  /** Todas las correcciones, de la más nueva a la más vieja. */
  versiones: VersionDeLaFicha[]
}> {
  const supabase = await createClient()
  const [lineas, emitida, version] = await Promise.all([
    supabase
      .from('ot_ficha_tecnica')
      .select('seccion, etiqueta, detalle')
      .eq('orden_id', ordenId)
      .order('orden_seccion')
      .order('orden_linea'),
    supabase.from('ot_emitidas_en_sistema').select('emitida_en, plantilla_ficha_id').eq('orden_id', ordenId).maybeSingle(),
    supabase
      .from('ot_ficha_correcciones')
      .select('version, motivo, corregida_en, corregidor:usuarios!ot_ficha_correcciones_corregida_por_fkey(puesto)')
      .eq('orden_id', ordenId)
      .order('version', { ascending: false }),
  ])
  if (lineas.error) throw new Error(`No se pudo leer la ficha técnica de la OT: ${lineas.error.message}`)
  if (emitida.error) throw new Error(`No se pudo saber si la OT se emitió en el sistema: ${emitida.error.message}`)
  // Sin la tabla de las correcciones (la aplicación llegó antes que su
  // migración), la ficha se sigue viendo, en su versión 1.
  const sinTabla = version.error && (version.error.code === '42P01' || version.error.code === 'PGRST205')
  if (version.error && !sinTabla) throw new Error(`No se pudo leer la versión de la ficha: ${version.error.message}`)
  const filas = (sinTabla ? [] : (version.data ?? [])) as unknown as {
    version: number
    motivo: string
    corregida_en: string
    corregidor: { puesto: string | null } | null
  }[]
  const versiones = filas.map((f) => ({ numero: f.version, motivo: f.motivo, en: f.corregida_en, puesto: f.corregidor?.puesto ?? null }))
  return {
    lineas: (lineas.data ?? []).map((l) => ({ seccion: l.seccion, etiqueta: l.etiqueta, detalle: l.detalle })),
    emitida: emitida.data ? { en: emitida.data.emitida_en, plantilla: emitida.data.plantilla_ficha_id } : null,
    version: versiones[0] ?? null,
    versiones,
  }
}

export type VersionDeLaFicha = { numero: number; motivo: string; en: string; puesto: string | null }

/**
 * Si la ficha de la OT todavía se corrige: `null` si sí; si no, por qué, en
 * palabras de la planta («el taller ya reportó avance»). Lo decide la base
 * (`la_ot_avanzo`), con la misma regla que la corrección.
 */
export async function porQueYaNoSeCorrige(ordenId: string): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('la_ot_avanzo', { p_orden: ordenId })
  if (error) throw new Error(`No se pudo saber si la OT ya avanzó: ${error.message}`)
  return typeof data === 'string' && data ? data : null
}

/** Si la OT se emitió en el sistema (parte 1): la que se subió en PDF no. */
export async function otEmitidaEnSistema(ordenId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('ot_emitidas_en_sistema').select('orden_id').eq('orden_id', ordenId).maybeSingle()
  if (error) throw new Error(`No se pudo saber si la OT se emitió en el sistema: ${error.message}`)
  return Boolean(data)
}

/**
 * El PDF de cada versión de la ficha de una OT emitida en el sistema, por el id
 * de su archivo: la 1 es la de la emisión. Vacío en la OT subida en PDF.
 */
export async function versionesDeLosPdf(ordenId: string): Promise<Map<string, number>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('versiones_de_los_pdf_de_la_ot', { p_orden: ordenId })
  if (error) throw new Error(`No se pudo leer las versiones de la OT: ${error.message}`)
  const pares = (data ?? []).flatMap((f) => (f.adjunto && f.version ? [[f.adjunto, f.version] as const] : []))
  return new Map(pares)
}

/**
 * Lo que la corrección de la ficha necesita de la OT: la ficha y los accesorios
 * como están, la versión que sigue, y lo que el PDF repite (cliente, código,
 * carrocería, fechas, quién la emitió). `null` si la OT no se emitió en el
 * sistema o quien mira no la ve.
 */
export type OtParaCorregir = {
  id: string
  numero: string
  estado: string
  cliente: string
  clienteDocumento: string | null
  cotizacion: string | null
  cotizacionId: string | null
  unidadDeLaCotizacion: string | null
  tipoCarroceriaId: string | null
  carroceria: string
  tipoUnidad: string | null
  codigoInterno: string | null
  marcaModelo: string | null
  fechaEntrega: string | null
  /** Solo en la OT sin cotización: qué trabajo es y qué se pidió, para su PDF. */
  trabajo: { tipo: string; placa: string | null; descripcion: string; especificaciones: string | null } | null
  emitidaEn: string
  emitidaPor: string
  plantillaId: string | null
  /** La versión que nace al guardar: 2 en la primera corrección. */
  versionQueSigue: number
  ficha: FichaDePlantilla
}

export async function otParaCorregir(ordenId: string): Promise<OtParaCorregir | null> {
  const supabase = await createClient()
  const { data: o, error } = await supabase
    .from('ordenes_trabajo')
    .select(
      'id, numero, estado, cotizacion_pdf_id, numero_de_unidad, tipo_carroceria_id, tipo_unidad, tipo_trabajo, descripcion, especificaciones_tecnicas, fecha_entrega_comprometida, cliente:clientes(razon_social, numero_documento), unidad:unidades(codigo_interno, marca, modelo, placa), tipo:tipos_carroceria(nombre)',
    )
    .eq('id', ordenId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la OT: ${error.message}`)
  if (!o) return null
  const [emitida, lineas, accesorios, versiones, cot] = await Promise.all([
    supabase
      .from('ot_emitidas_en_sistema')
      .select('emitida_en, plantilla_ficha_id, emisor:usuarios!ot_emitidas_en_sistema_emitida_por_fkey(nombres, apellidos, puesto)')
      .eq('orden_id', ordenId)
      .maybeSingle(),
    supabase.from('ot_ficha_tecnica').select('seccion, etiqueta, detalle').eq('orden_id', ordenId).order('orden_seccion').order('orden_linea'),
    supabase.from('ot_accesorios').select('descripcion, cantidad, unidad, incluye_el_accesorio').eq('orden_id', ordenId).order('orden'),
    supabase.from('ot_ficha_correcciones').select('version').eq('orden_id', ordenId).order('version', { ascending: false }).limit(1),
    o.cotizacion_pdf_id
      ? supabase.from('v_cotizaciones_pdf').select('numero, cantidad_unidades').eq('id', o.cotizacion_pdf_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const r of [emitida, lineas, accesorios, versiones, cot]) {
    if (r.error) throw new Error(`No se pudo leer la OT para corregirla: ${r.error.message}`)
  }
  if (!emitida.data) return null
  const emisor = emitida.data.emisor as unknown as { nombres: string | null; apellidos: string | null; puesto: string | null } | null
  const cliente = o.cliente as unknown as { razon_social: string; numero_documento: string | null } | null
  const unidad = o.unidad as unknown as { codigo_interno: string | null; marca: string | null; modelo: string | null; placa: string | null } | null
  const tipo = o.tipo as unknown as { nombre: string } | null
  const cantidad = (cot.data as { cantidad_unidades: number | null } | null)?.cantidad_unidades ?? 1
  const marcaModelo = [unidad?.marca, unidad?.modelo].filter(Boolean).join(' ')
  return {
    id: o.id,
    numero: o.numero,
    estado: o.estado,
    cliente: cliente?.razon_social ?? 'Cliente',
    clienteDocumento: cliente?.numero_documento ?? null,
    cotizacion: (cot.data as { numero: string | null } | null)?.numero ?? null,
    cotizacionId: o.cotizacion_pdf_id,
    unidadDeLaCotizacion: cantidad > 1 ? `Unidad ${o.numero_de_unidad ?? '—'} de ${cantidad}` : null,
    tipoCarroceriaId: o.tipo_carroceria_id,
    carroceria: tipo?.nombre ?? (o.cotizacion_pdf_id ? 'Carrocería' : '—'),
    tipoUnidad: o.tipo_unidad,
    trabajo: o.cotizacion_pdf_id
      ? null
      : {
          tipo: definir(TIPO_TRABAJO, o.tipo_trabajo).etiqueta,
          placa: unidad?.placa ?? null,
          descripcion: o.descripcion ?? '',
          especificaciones: o.especificaciones_tecnicas,
        },
    codigoInterno: unidad?.codigo_interno ?? null,
    marcaModelo: marcaModelo || null,
    fechaEntrega: o.fecha_entrega_comprometida,
    emitidaEn: emitida.data.emitida_en,
    emitidaPor: `${`${emisor?.nombres ?? ''} ${emisor?.apellidos ?? ''}`.trim().toLocaleUpperCase('es-PE')} · ${(emisor?.puesto ?? '').toLocaleUpperCase('es-PE')}`,
    plantillaId: emitida.data.plantilla_ficha_id,
    versionQueSigue: ((versiones.data ?? [])[0]?.version ?? 1) + 1,
    ficha: {
      id: emitida.data.plantilla_ficha_id ?? '',
      nombre: 'la ficha de la OT',
      lineas: (lineas.data ?? []).map((l) => ({ seccion: l.seccion, etiqueta: l.etiqueta, detalle: l.detalle })),
      accesorios: (accesorios.data ?? []).map((a) => ({
        descripcion: a.descripcion,
        cantidad: String(Number(a.cantidad)),
        unidad: a.unidad,
        incluye: a.incluye_el_accesorio,
      })),
    },
  }
}
