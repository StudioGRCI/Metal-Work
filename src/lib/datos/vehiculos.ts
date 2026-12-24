import 'server-only'

import { BUCKET_FICHAS_VEHICULO } from '@/lib/dominio/ficha-vehiculo'
import { BUCKET_FOTOS_VEHICULO } from '@/lib/dominio/requerimientos'
import { FILAS_POR_CONSULTA } from '@/lib/datos/todas-las-filas'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/types/database'

/** Una vez que un vehículo entró a la planta, con su salida si ya salió. */
export type RegistroVehiculo = {
  id: string
  placa: string | null
  chasis: string | null
  codigo_interno: string | null
  unidad: string
  empresa: string
  motivo: string
  ingreso_en: string
  observacion_ingreso: string | null
  salida_en: string | null
  observacion_salida: string | null
  /** La salida fue al arenado externo, a medio trabajo (migración 20261020168000). */
  sale_al_arenado: boolean
  anulado_en: string | null
  motivo_anulacion: string | null
  /** La unidad del padrón; null si entró con la placa a mano (cochera, otro, o la OT sin unidad). */
  unidad_id: string | null
  /** La OT de mantenimiento o de garantía con que entró (migración 20261120500000); null si entró por código o placa. */
  orden_id: string | null
  /**
   * Entró a fabricación sin código interno ni OT, con su placa o su chasis
   * (regla 14, migración 20261229500000): Administración la enlaza con su OT.
   */
  ot_por_enlazar: boolean
  /** Cuántas fotos se tomaron al entrar y al salir (las de antes del 2026-10-15 entraron sin fotos). */
  fotos_ingreso: number
  fotos_salida: number
  /**
   * El puesto de la cuenta que registró el ingreso y la salida (plan 3, entrega
   * 3.2): solo el puesto, nunca el nombre, como en todo el sistema (`puesto`).
   */
  ingreso_puesto: string | null
  salida_puesto: string | null
}

// Quién registró cada momento: dos llaves hacia `usuarios`, así que cada embebido nombra la suya.
const COLUMNAS =
  'id, placa, chasis, codigo_interno, unidad, empresa, motivo, ingreso_en, observacion_ingreso, salida_en, observacion_salida, sale_al_arenado, anulado_en, motivo_anulacion, unidad_id, orden_id, ot_por_enlazar, ' +
  'registro_ingreso:usuarios!registro_vehiculos_ingreso_por_fkey(puesto), registro_salida:usuarios!registro_vehiculos_salida_por_fkey(puesto)'

type Cuenta = { puesto: string | null } | null
type FilaConFotos = Omit<RegistroVehiculo, 'fotos_ingreso' | 'fotos_salida' | 'ingreso_puesto' | 'salida_puesto'> & {
  fotos: { momento: string }[] | null
  registro_ingreso: Cuenta
  registro_salida: Cuenta
}

function conConteo({ fotos, registro_ingreso, registro_salida, ...r }: FilaConFotos): RegistroVehiculo {
  const lista = fotos ?? []
  return {
    ...r,
    fotos_ingreso: lista.filter((f) => f.momento === 'INGRESO').length,
    fotos_salida: lista.filter((f) => f.momento === 'SALIDA').length,
    ingreso_puesto: registro_ingreso?.puesto?.trim() || null,
    salida_puesto: registro_salida?.puesto?.trim() || null,
  }
}

/** Lo que se pide de la lista: el ingreso entre dos instantes y un motivo (pedido 35 de Administración). */
export type FiltroDeVehiculos = {
  /** Ingreso desde, incluido, y hasta, sin incluir («2026-12-01T00:00:00-05:00»). */
  desde?: string
  hasta?: string
  motivo?: string | null
  /**
   * Cuántos como mucho: 300 sin filtro; con búsqueda se piden más y se filtran
   * después. Pasado mil se leen de mil en mil: Supabase corta cada respuesta en
   * mil filas sin avisar, y la lista y el reporte perdían ingresos callados.
   */
  tope?: number
}

/**
 * `en_planta`: lo que está adentro ahora, primero el que lleva más tiempo (plan 3,
 * entrega 3.2, como las bandejas del plan 0). `historial`: los últimos ingresos,
 * del más nuevo al más viejo. Con `filtro`, solo los de ese periodo y ese motivo.
 */
export async function cargarVehiculos(vista: 'en_planta' | 'historial', filtro: FiltroDeVehiculos = {}): Promise<RegistroVehiculo[]> {
  const supabase = await createClient()
  const tope = filtro.tope ?? 300
  const filas: FilaConFotos[] = []
  // De mil en mil hasta el tope, con el id de desempate para que entre dos
  // tandas ningún ingreso salga dos veces ni se quede fuera.
  for (let desde = 0; desde < tope; desde += FILAS_POR_CONSULTA) {
    let consulta = supabase
      .from('registro_vehiculos')
      .select(`${COLUMNAS}, fotos:registro_vehiculo_fotos!registro_vehiculo_fotos_registro_id_fkey(momento)`)
      .order('ingreso_en', { ascending: vista === 'en_planta' })
      .order('id')
    if (vista === 'en_planta') consulta = consulta.is('salida_en', null).is('anulado_en', null)
    if (filtro.desde) consulta = consulta.gte('ingreso_en', filtro.desde)
    if (filtro.hasta) consulta = consulta.lt('ingreso_en', filtro.hasta)
    if (filtro.motivo) consulta = consulta.eq('motivo', filtro.motivo)
    const hasta = Math.min(desde + FILAS_POR_CONSULTA, tope) - 1
    const { data, error } = await consulta.range(desde, hasta)
    if (error) throw new Error(`No se pudo leer el registro de vehículos: ${error.message}`)
    filas.push(...((data ?? []) as unknown as FilaConFotos[]))
    if ((data ?? []).length < hasta - desde + 1) break
  }
  return filas.map(conConteo)
}

/** De quién es cada ingreso: el cliente con su RUC o DNI, la OT y el tipo de vehículo. */
export type DeQuienEsElVehiculo = {
  cliente: string | null
  tipo_documento: string | null
  documento: string | null
  orden_numero: string | null
  tipo_vehiculo: string | null
}

/**
 * El cliente de cada ingreso, que Requerimientos —quien registra— no lee en la
 * tabla de clientes: lo da `vehiculos_de_quien` solo para los ingresos que ya
 * ve (migración 20261216100000). Se pide en tandas de mil: la función da una fila por ingreso y Supabase corta cada respuesta en mil.
 */
export async function deQuienSonLosVehiculos(ids: string[]): Promise<Map<string, DeQuienEsElVehiculo>> {
  const mapa = new Map<string, DeQuienEsElVehiculo>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  // En tandas de mil: la función da una fila por ingreso y Supabase corta en mil.
  const tandas = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / FILAS_POR_CONSULTA) }, (_, i) =>
      supabase.rpc('vehiculos_de_quien', { p_ids: ids.slice(i * FILAS_POR_CONSULTA, (i + 1) * FILAS_POR_CONSULTA) }),
    ),
  )
  const error = tandas.find((t) => t.error)?.error
  if (error) throw new Error(`No se pudo leer el cliente de cada vehículo: ${error.message}`)
  for (const f of tandas.flatMap((t) => t.data ?? [])) {
    if (!f.registro_id) continue
    mapa.set(f.registro_id, {
      cliente: f.cliente,
      tipo_documento: f.tipo_documento,
      documento: f.documento,
      orden_numero: f.orden_numero,
      tipo_vehiculo: f.tipo_vehiculo,
    })
  }
  return mapa
}

/**
 * Un código interno que puede entrar a la planta por fabricación o retorno del
 * arenado: su unidad tiene una OT que no está anulada ni es de mantenimiento o
 * garantía, que entran por el número de su OT (`OtParaIngreso`).
 */
export type CodigoParaIngreso = {
  codigo_interno: string
  orden_numero: string
  cliente: string
  unidad: string
  placa: string | null
  chasis: string | null
  /** Ya entró y no ha salido: no entra otra vez. */
  en_planta: boolean
}

/** Los códigos que ofrece la ventana del ingreso, con todo lo que se carga solo (`vehiculos_codigos_para_ingreso`). */
export async function codigosParaIngreso(): Promise<CodigoParaIngreso[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehiculos_codigos_para_ingreso')
  if (error) throw new Error(`No se pudo leer los códigos internos con OT: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.codigo_interno && f.orden_numero
      ? [
          {
            codigo_interno: f.codigo_interno,
            orden_numero: f.orden_numero,
            cliente: f.cliente ?? '',
            unidad: f.unidad ?? '',
            placa: f.placa,
            chasis: f.chasis,
            en_planta: Boolean(f.en_planta),
          },
        ]
      : [],
  )
}

/**
 * Los códigos con su OT de fabricación que Administración puede elegir para el
 * ingreso «OT por enlazar» (`vehiculos_codigos_para_enlazar`, regla 14). Los
 * mismos datos que los del ingreso; `en_planta` dice si ese código ya tiene un
 * vehículo adentro, y la base lo rechaza.
 */
export async function codigosParaEnlazar(): Promise<CodigoParaIngreso[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehiculos_codigos_para_enlazar')
  if (error) throw new Error(`No se pudo leer los códigos con OT para enlazar: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.codigo_interno && f.orden_numero
      ? [
          {
            codigo_interno: f.codigo_interno,
            orden_numero: f.orden_numero,
            cliente: f.cliente ?? '',
            unidad: f.unidad ?? '',
            placa: f.placa,
            chasis: f.chasis,
            en_planta: Boolean(f.en_planta),
          },
        ]
      : [],
  )
}

/**
 * Una OT de mantenimiento o de garantía con la que puede entrar un vehículo
 * (`vehiculos_ots_para_ingreso`, migración 20261120500000): esos trabajos no
 * tienen código interno y van por el número de su OT.
 */
export type OtParaIngreso = {
  orden_id: string
  orden_numero: string
  tipo: string
  estado: string
  cliente: string
  /** El vehículo de su unidad; null si la OT no tiene unidad y hay que anotarlo. */
  unidad: string | null
  placa: string | null
  chasis: string | null
  /** Su vehículo ya entró y no ha salido: no entra otra vez. */
  en_planta: boolean
}

/** Las OT que ofrece la ventana del ingreso por mantenimiento o garantía. */
export async function otsParaIngreso(): Promise<OtParaIngreso[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehiculos_ots_para_ingreso')
  // Sin la migración 20261120500000 la función no existe: la ventana sale sin
  // OT que elegir, y la base rechaza el mantenimiento y la garantía con su
  // motivo, en vez de caerse la pantalla entera.
  if (error?.code === 'PGRST202' || error?.code === '42883') return []
  if (error) throw new Error(`No se pudo leer las OT de mantenimiento y garantía: ${error.message}`)
  return (data ?? []).flatMap((f) =>
    f.orden_id && f.orden_numero && f.tipo
      ? [
          {
            orden_id: f.orden_id,
            orden_numero: f.orden_numero,
            tipo: f.tipo,
            estado: f.estado ?? '',
            cliente: f.cliente ?? '',
            unidad: f.unidad_id ? (f.unidad ?? '') : null,
            placa: f.placa,
            chasis: f.chasis,
            en_planta: Boolean(f.en_planta),
          },
        ]
      : [],
  )
}

/**
 * Lo que espera la salida de un vehículo de trabajo: el 100 % del avance de su
 * código con las etapas de sus áreas cerradas (migración 20270101100000) y la
 * revisión de Tesorería atendida (migración 20261020166000). Los mensajes los
 * escribe la base; `null` es que no falta nada.
 */
export type EstadoDeSalida = {
  exige: boolean
  avance: number | null
  tesoreria: string | null
  falta_para_pedir: string | null
  falta_para_salir: string | null
  /**
   * El número de la OT que da la salida en vez del avance: la de garantía o de
   * mantenimiento, la que anuló Gerencia con el vehículo adentro, o la de un
   * código sin etapas que Administración dio por terminada
   * (`comoVaLaOtDelVehiculo` la nombra).
   */
  garantia_ot: string | null
  /** «TERMINADA» cuando Administración dio por terminado su trabajo; si no, el estado de la OT. */
  garantia_estado: string | null
}

/** El estado de la salida de cada ingreso que sigue en la planta, por id. */
export async function estadosDeSalida(ids: string[]): Promise<Map<string, EstadoDeSalida>> {
  const estados = new Map<string, EstadoDeSalida>()
  if (ids.length === 0) return estados
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehiculos_estado_de_salida', { p_registros: ids })
  if (error) throw new Error(`No se pudo leer qué le falta a cada vehículo para salir: ${error.message}`)
  for (const f of data ?? []) {
    if (!f.registro_id) continue
    estados.set(f.registro_id, {
      exige: Boolean(f.exige),
      avance: f.avance,
      tesoreria: f.tesoreria,
      falta_para_pedir: f.falta_para_pedir,
      falta_para_salir: f.falta_para_salir,
      garantia_ot: f.garantia_ot,
      garantia_estado: f.garantia_estado,
    })
  }
  return estados
}

/**
 * El id de la OT que da la salida, por su número, para enlazarla. No siempre es
 * la del ingreso: el vehículo que entró con una OT anulada sale con la que la
 * reemplazó. `null` si quien mira no la lee, o no se pudo leer: entonces se
 * nombra sin enlace.
 */
export async function idDeLaOtDeLaSalida(numero: string): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('ordenes_trabajo').select('id').eq('numero', numero).maybeSingle()
  if (error) {
    console.error(`No se pudo leer la OT con que sale el vehículo: ${error.message}`)
    return null
  }
  return data?.id ?? null
}

/**
 * El último ingreso vigente del vehículo de una OT: donde va su ficha única de
 * ingreso y salida desde el 2026-10-15. `null` si no tiene ninguno enlazado: el
 * vehículo pudo entrar y seguir «OT por enlazar». `'sin-leer'` si la base no
 * contestó; la pantalla que lo pide sale igual y lo dice.
 */
export async function ultimoIngresoDeLaOt(ordenId: string): Promise<{ id: string; ingreso_en: string } | null | 'sin-leer'> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('registro_vehiculos')
    .select('id, ingreso_en')
    .eq('orden_id', ordenId)
    .is('anulado_en', null)
    .order('ingreso_en', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error(`OT: no se pudo leer el ingreso de su vehículo: ${error.message}`)
    return 'sin-leer'
  }
  return data
}

/** Una foto del ingreso o de la salida, con su enlace firmado por una hora. */
export type FotoVehiculo = { id: string; momento: 'INGRESO' | 'SALIDA'; orden: number; enlace: string | null }

export type DetalleVehiculo = RegistroVehiculo & { fotos: FotoVehiculo[] }

/** Un registro con sus fotos. `null` si no existe o si quien mira no lo puede ver. */
export async function cargarVehiculo(id: string): Promise<DetalleVehiculo | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('registro_vehiculos')
    .select(`${COLUMNAS}, fotos:registro_vehiculo_fotos!registro_vehiculo_fotos_registro_id_fkey(id, momento, orden, ruta)`)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el registro del vehículo: ${error.message}`)
  if (!data) return null

  type Foto = { id: string; momento: string; orden: number; ruta: string }
  // `puesto` es columna calculada de `usuarios`: los tipos generados no la conocen.
  const fila = data as unknown as Omit<FilaConFotos, 'fotos'> & { fotos: Foto[] | null }
  const fotos = [...(fila.fotos ?? [])].sort((a, b) => a.momento.localeCompare(b.momento) || a.orden - b.orden)
  const enlaces = await enlacesDeFotos(fotos.map((f) => f.ruta))
  return {
    ...conConteo({ ...fila, fotos }),
    fotos: fotos.map((f) => ({
      id: f.id,
      momento: f.momento === 'SALIDA' ? 'SALIDA' : 'INGRESO',
      orden: f.orden,
      enlace: enlaces[f.ruta] ?? null,
    })),
  }
}

/** Enlaces temporales para ver las fotos: el bucket es privado y la política decide quién. */
async function enlacesDeFotos(rutas: string[]) {
  if (rutas.length === 0) return {} as Record<string, string>
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS_VEHICULO).createSignedUrls(rutas, 3600)
  // Sin enlaces la pantalla igual sirve: el registro se lee sin las fotos.
  if (error || !data) return {} as Record<string, string>
  const enlaces: Record<string, string> = {}
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

// ------------------------------------------------- La ficha y la revisión de salida

/** Un punto del formato de inspección vehicular de Metal Work. */
export type PuntoDeFicha = { codigo: string; categoria: string; nombre: string; orden: number }

/** La ficha única de ingreso y salida de un ingreso a la planta (migración 20261016110000). */
export type FichaDeVehiculo = {
  id: string
  marca: string
  conductor_ingreso: string
  dni_ingreso: string
  fecha_ingreso: string | null
  combustible_ingreso: string
  conductor_salida: string
  dni_salida: string
  fecha_salida: string | null
  combustible_salida: string
  adicionales: string
  trabajos: string
  observacion_ingreso: string
  observacion_salida: string
  items: Json
  ingreso_cerrado_en: string | null
  salida_cerrada_en: string | null
  escaneo_ruta: string | null
  escaneo_nombre: string | null
}

const COLUMNAS_FICHA =
  'id, marca, conductor_ingreso, dni_ingreso, fecha_ingreso, combustible_ingreso, conductor_salida, dni_salida, fecha_salida, combustible_salida, adicionales, trabajos, observacion_ingreso, observacion_salida, items, ingreso_cerrado_en, salida_cerrada_en, escaneo_ruta, escaneo_nombre'

/** Los puntos del formato, en el orden del impreso. */
export async function puntosDeFicha(): Promise<PuntoDeFicha[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('control_vehicular_items').select('codigo, categoria, nombre, orden').order('orden')
  if (error) throw new Error(`No se pudieron leer los puntos de la ficha: ${error.message}`)
  return data ?? []
}

/** La ficha del ingreso, si ya se empezó, con el enlace para ver el escaneo firmado (se baja desde el visor). */
export async function cargarFichaDeVehiculo(registro: string): Promise<{ ficha: FichaDeVehiculo | null; escaneo: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('registro_vehiculo_fichas').select(COLUMNAS_FICHA).eq('registro_id', registro).maybeSingle()
  if (error) throw new Error(`No se pudo leer la ficha del vehículo: ${error.message}`)
  if (!data?.escaneo_ruta) return { ficha: data, escaneo: null }
  const { data: enlace } = await supabase.storage.from(BUCKET_FICHAS_VEHICULO).createSignedUrl(data.escaneo_ruta, 3600)
  return { ficha: data, escaneo: enlace?.signedUrl ?? null }
}

/** Un pedido de revisión de la salida a Tesorería, con su respuesta. */
export type RevisionDeSalida = {
  id: string
  concepto: string
  estado: string
  respuesta: string | null
  creado_en: string
  atendido_en: string | null
  solicitante: string | null
  atendio: string | null
}

const nombre = (u: { nombres: string; apellidos: string } | null) => (u ? `${u.nombres} ${u.apellidos}`.trim() : null)

/** Los pedidos del ingreso, del último al primero. */
export async function revisionesDeSalida(registro: string): Promise<RevisionDeSalida[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('registro_vehiculo_revisiones')
    .select(
      'id, concepto, estado, respuesta, creado_en, atendido_en, solicitante:usuarios!registro_vehiculo_revisiones_solicitado_por_fkey(nombres, apellidos), atendio:usuarios!registro_vehiculo_revisiones_atendido_por_fkey(nombres, apellidos)',
    )
    .eq('registro_id', registro)
    .order('creado_en', { ascending: false })
  if (error) throw new Error(`No se pudieron leer las revisiones de salida: ${error.message}`)
  return (data ?? []).map((r) => ({ ...r, solicitante: nombre(r.solicitante), atendio: nombre(r.atendio) }))
}

/** Lo que espera a Tesorería: cada vehículo con su código, quién lo pidió y el escaneo firmado. */
export type RevisionPendiente = {
  id: string
  registro_id: string
  vehiculo: string
  codigo_interno: string | null
  unidad: string
  empresa: string
  ingreso_en: string
  concepto: string
  solicitante: string | null
  creado_en: string
  escaneo: string | null
  /**
   * Gerencia anuló la OT con el vehículo adentro y ninguna otra la reemplaza: su número, y la
   * cotización y la unidad de donde sale lo cobrado, porque el código ya no tiene OT que lo diga.
   */
  ot_anulada: { numero: string; cotizacion_id: string | null; unidad: number } | null
}

/** PostgREST no conoce la función (PGRST202), o Postgres no la tiene (42883). */
const faltaLaFuncion = (e: { code?: string }) => e.code === 'PGRST202' || e.code === '42883'

export async function revisionesDeSalidaPendientes(): Promise<RevisionPendiente[]> {
  const supabase = await createClient()
  const [{ data, error }, anuladas] = await Promise.all([
    unaVez('revisiones_de_salida_pendientes'),
    supabase.rpc('salidas_por_revisar_de_ot_anulada'),
  ])
  if (error) throw new Error(`No se pudieron leer las salidas por revisar: ${error.message}`)
  // Mientras producción no tenga la migración 20270101100000, se ve como hasta hoy.
  if (anuladas.error && !faltaLaFuncion(anuladas.error)) {
    throw new Error(`No se pudo leer qué salidas son de una OT anulada: ${anuladas.error.message}`)
  }
  const deOtAnulada = new Map((anuladas.data ?? []).flatMap((a) => (a.revision_id ? [[a.revision_id, a] as const] : [])))
  const filas = data ?? []
  const rutas = filas.flatMap((f) => (f.escaneo_ruta ? [f.escaneo_ruta] : []))
  const enlaces: Record<string, string> = {}
  if (rutas.length > 0) {
    const { data: firmados } = await supabase.storage.from(BUCKET_FICHAS_VEHICULO).createSignedUrls(rutas, 3600)
    for (const f of firmados ?? []) if (f.path && f.signedUrl) enlaces[f.path] = f.signedUrl
  }
  return filas.flatMap((f) =>
    f.id && f.registro_id
      ? [
          {
            id: f.id,
            registro_id: f.registro_id,
            vehiculo: f.placa ?? (f.chasis ? `Chasis ${f.chasis}` : (f.codigo_interno ?? 'Vehículo')),
            codigo_interno: f.codigo_interno,
            unidad: f.unidad ?? '',
            empresa: f.empresa ?? '',
            ingreso_en: f.ingreso_en ?? '',
            concepto: f.concepto ?? '',
            solicitante: f.solicitante,
            creado_en: f.creado_en ?? '',
            escaneo: f.escaneo_ruta ? (enlaces[f.escaneo_ruta] ?? null) : null,
            ot_anulada: laAnulada(deOtAnulada.get(f.id)),
          },
        ]
      : [],
  )
}

const laAnulada = (a: { ot_numero: string | null; cotizacion_id: string | null; numero_de_unidad: number | null } | undefined) =>
  a?.ot_numero ? { numero: a.ot_numero, cotizacion_id: a.cotizacion_id, unidad: a.numero_de_unidad ?? 1 } : null
