import 'server-only'
import { cache } from 'react'

import { cambiosPorLoRegistrado } from '@/lib/dominio/estado-de-la-ot'
import { ESTADO_ETAPA, ESTADO_OT, TIPO_EVENTO_BITACORA, TIPO_TRABAJO, definir } from '@/lib/dominio/estados'
import { puesto } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import type { Enums, Vistas } from '@/types/database'
import { expresionSinTildes, filtrosDeBusqueda, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { paginaQueExiste } from '@/lib/dominio/paginas'

export type ResumenOrden = Vistas<'ot_resumen'>

export type EstadoOrden = Enums<'estado_ot'>
export type PrioridadOrden = Enums<'prioridad_ot'>

export type FiltrosOrdenes = {
  busqueda?: string
  /** Un estado concreto, o 'ABIERTAS' para todo lo que sigue en taller. */
  estado?: EstadoOrden | 'ABIERTAS'
  prioridad?: PrioridadOrden
  sede?: string
  responsable?: string
  atrasadas?: boolean
  /** Solo estas órdenes (`/ordenes?costo=por-cerrar`, de `ordenesConCostoPorCerrar`); vacía no trae ninguna. */
  ids?: readonly string[]
  pagina?: number
}

const ESTADOS_VALIDOS: EstadoOrden[] = [
  'BORRADOR', 'APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA',
  'CONTROL_CALIDAD', 'TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA',
]

const PRIORIDADES_VALIDAS: PrioridadOrden[] = ['BAJA', 'NORMAL', 'ALTA', 'URGENTE']

/** Convierte un parámetro de la URL en un estado válido, o lo descarta. */
export function comoEstado(valor: unknown): EstadoOrden | 'ABIERTAS' | undefined {
  if (valor === 'ABIERTAS') return 'ABIERTAS'
  return ESTADOS_VALIDOS.find((e) => e === valor)
}

export function comoPrioridad(valor: unknown): PrioridadOrden | undefined {
  return PRIORIDADES_VALIDAS.find((p) => p === valor)
}

export const ORDENES_POR_PAGINA = 25

/**
 * El avance que se muestra en cada OT. Desde el 2026-10-15 el avance se lleva
 * por código interno (Diseño marca las etapas, el supervisor reporta por
 * código) y las etapas de la OT ya no las mueve nadie: la OT 2935-2026 decía
 * 0 % con su código en 40 %. `avance_de_ordenes` (migración 20261026160000) da
 * el del código a la OT que nació de una cotización, y el suyo a la orden sin
 * cotización. Se pide aparte porque el cálculo del código no cabe en una vista
 * que se lea fila por fila.
 */
export async function avanceDeOrdenes(ids: readonly (string | null)[]): Promise<Map<string, AvanceDeOrden>> {
  const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const avances = new Map<string, AvanceDeOrden>()
  if (unicos.length === 0) return avances
  const supabase = await createClient()
  for (let i = 0; i < unicos.length; i += 500) {
    const { data, error } = await supabase.rpc('avance_de_ordenes', { p_ordenes: unicos.slice(i, i + 500) })
    if (error) throw new Error(`No se pudo leer el avance de las órdenes: ${error.message}`)
    for (const fila of data ?? []) {
      if (!fila.orden_id) continue
      avances.set(fila.orden_id, { avance: Number(fila.avance ?? 0), codigo: fila.del_codigo ? fila.codigo_interno : null })
    }
  }
  return avances
}

export type AvanceDeOrden = {
  avance: number
  /** El código interno del que sale el avance; null si es el de las etapas de la propia OT. */
  codigo: string | null
}

/** Las mismas filas con el avance de su código interno (`avanceDeOrdenes`) y de qué código sale. */
export async function conAvanceDelCodigo<T extends { id: string | null; avance_porcentaje: number | null }>(
  filas: T[],
): Promise<(T & { avance_del_codigo: string | null })[]> {
  const avances = await avanceDeOrdenes(filas.map((f) => f.id))
  return filas.map((f) => {
    const a = f.id ? avances.get(f.id) : undefined
    return a ? { ...f, avance_porcentaje: a.avance, avance_del_codigo: a.codigo } : { ...f, avance_del_codigo: null }
  })
}

/** Estados en los que la orden sigue viva en el taller. */
export const ESTADOS_ABIERTOS: Enums<'estado_ot'>[] = [
  'APROBADA',
  'PROGRAMADA',
  'EN_PROCESO',
  'PAUSADA',
  'CONTROL_CALIDAD',
]

export async function listarOrdenes(filtros: FiltrosOrdenes) {
  const supabase = await createClient()
  const pagina = Math.max(1, filtros.pagina ?? 1)
  const desde = (pagina - 1) * ORDENES_POR_PAGINA
  if (filtros.ids && filtros.ids.length === 0) return { ordenes: [], total: 0, pagina: 1, paginas: 1 }

  let consulta = supabase.from('ot_resumen').select('*', { count: 'exact' })
  if (filtros.ids) consulta = consulta.in('id', [...filtros.ids])

  if (filtros.estado === 'ABIERTAS') {
    consulta = consulta.in('estado', ESTADOS_ABIERTOS)
  } else if (filtros.estado) {
    consulta = consulta.eq('estado', filtros.estado)
  } else {
    // La lista operativa no muestra órdenes anuladas; siguen consultables
    // mediante el filtro explícito de estado y su detalle conserva el historial.
    consulta = consulta.neq('estado', 'ANULADA')
  }

  if (filtros.prioridad) consulta = consulta.eq('prioridad', filtros.prioridad)
  if (filtros.sede) consulta = consulta.eq('sede_id', filtros.sede)
  if (filtros.responsable) consulta = consulta.eq('responsable_id', filtros.responsable)
  if (filtros.atrasadas) consulta = consulta.gt('dias_atraso', 0)

  // Por número de OT, cliente, placa, código interno o descripción del trabajo.
  for (const filtro of filtrosDeBusqueda(['numero', 'cliente', 'placa', 'codigo_interno', 'descripcion'], filtros.busqueda)) consulta = consulta.or(filtro)

  // En el orden en que se cargaron, la última primero (observación de los
  // colaboradores de Diseño, 2026-12-07): dentro del día, por la hora de carga y
  // no por el número, que no siempre es el de ingreso (migración 20261207500000).
  const { data, error, count } = await consulta
    .order('fecha_registro', { ascending: false })
    .order('creado_en', { ascending: false })
    .order('numero', { ascending: false })
    .range(desde, desde + ORDENES_POR_PAGINA - 1)

  // Una página que ya no existe se cambia por la última que sí hay.
  const otra = await paginaQueExiste(pagina, ORDENES_POR_PAGINA, { error, count, filas: data?.length ?? 0 }, async () => (await listarOrdenes({ ...filtros, pagina: 1 })).total)
  if (otra) return listarOrdenes({ ...filtros, pagina: otra })
  if (error) throw new Error(`No se pudieron listar las órdenes: ${error.message}`)

  return {
    ordenes: await conAvanceDelCodigo(data ?? []),
    total: count ?? 0,
    pagina,
    paginas: Math.max(1, Math.ceil((count ?? 0) / ORDENES_POR_PAGINA)),
  }
}

/** Lo que la lista de OT muestra del cliente y la unidad a quien no los lee. */
export type DatosDeOrdenParaDiseno = {
  cliente: string | null
  placa: string | null
  codigo_interno: string | null
  numero_chasis: string | null
  marca: string | null
  modelo: string | null
}

/**
 * El cliente (solo la razón social) y el nombre de la unidad de cada OT, para
 * quien prepara el informe semanal de Diseño: no tiene `clientes.ver` y los
 * anota en su informe (`datos_de_ordenes_para_diseno`, migración
 * 20261207500000). `null` si no se pudo leer: la página lo dice.
 */
export async function datosParaElInformeDeDiseno(ordenes: string[]): Promise<Map<string, DatosDeOrdenParaDiseno> | null> {
  if (ordenes.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('datos_de_ordenes_para_diseno', { p_ordenes: ordenes })
  if (error) {
    console.error(`No se pudo leer el cliente y la unidad de las órdenes: ${error.message}`)
    return null
  }
  const datos = new Map<string, DatosDeOrdenParaDiseno>()
  for (const f of data ?? []) {
    if (!f.orden_id) continue
    datos.set(f.orden_id, {
      cliente: f.cliente,
      placa: f.placa,
      codigo_interno: f.codigo_interno,
      numero_chasis: f.numero_chasis,
      marca: f.marca,
      modelo: f.modelo,
    })
  }
  return datos
}

/** Cuántas OT devuelve como mucho la búsqueda de Diseño: sus id viajan en la dirección. */
export const TOPE_BUSQUEDA_DE_DISENO = 100

/**
 * Las OT que coinciden con lo que busca quien prepara el informe de Diseño,
 * también por cliente, placa o código, que `ot_resumen` le da vacíos
 * (`ordenes_que_busca_diseno`, migración 20261207500000). Las mismas
 * expresiones que arma la lista, una por palabra. `null` si no se pudo
 * buscar: la página lo dice y conserva la búsqueda para corregirla.
 */
export async function ordenesQueBuscaDiseno(texto: string): Promise<string[] | null> {
  const expresiones = palabrasDeBusqueda(texto).map(expresionSinTildes)
  if (expresiones.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ordenes_que_busca_diseno', { p_expresiones: expresiones })
  if (error) {
    console.error(`No se pudo buscar en las órdenes: ${error.message}`)
    return null
  }
  return (data ?? []).map((f) => f.orden_id).filter((id): id is string => Boolean(id))
}

/**
 * La lista de OT de quien prepara el informe de Diseño, por ingreso, con el
 * cliente y la unidad que la vista le da vacíos y la búsqueda por su función:
 * lo mismo que ve en Órdenes de trabajo, para la lista de Requerimientos por
 * OT (observaciones de los colaboradores de Diseño, 2026-12-07). Las OT
 * anuladas no salen: ya no se les pide material.
 */
export async function ordenesParaDiseno(filtros: { busqueda?: string; pagina: number }) {
  const buscar = palabrasDeBusqueda(filtros.busqueda).length > 0
  const hallados = buscar ? await ordenesQueBuscaDiseno(filtros.busqueda ?? '') : undefined
  const { ordenes, total, pagina, paginas } = await listarOrdenes({
    pagina: filtros.pagina,
    ...(hallados !== undefined ? { ids: hallados ?? [] } : {}),
  })
  const sinLeer = ordenes.filter(
    (o) =>
      o.id &&
      ((o.cliente_id && !o.cliente) || (o.unidad_id && !o.placa && !o.codigo_interno && !o.numero_chasis && !o.marca && !o.modelo)),
  )
  const datos = sinLeer.length > 0 ? await datosParaElInformeDeDiseno(sinLeer.map((o) => o.id as string)) : new Map<string, DatosDeOrdenParaDiseno>()
  return {
    ordenes: ordenes.map((o) => {
      const d = o.id ? datos?.get(o.id) : undefined
      return d
        ? {
            ...o,
            cliente: o.cliente ?? d.cliente,
            placa: o.placa ?? d.placa,
            codigo_interno: o.codigo_interno ?? d.codigo_interno,
            numero_chasis: o.numero_chasis ?? d.numero_chasis,
            marca: o.marca ?? d.marca,
            modelo: o.modelo ?? d.modelo,
          }
        : o
    }),
    total,
    pagina,
    paginas,
    /** La búsqueda no se pudo hacer: la lista sale vacía y lo dice. */
    busquedaFallo: hallados === null,
    /** El cliente y la unidad no se pudieron leer: la lista sigue sin ellos y lo dice. */
    datosFallo: datos === null,
    /** La búsqueda llegó a su tope: hay más que no se muestran. */
    topeAlcanzado: Boolean(hallados && hallados.length >= TOPE_BUSQUEDA_DE_DISENO),
  }
}

/**
 * Una OT con su cliente y su unidad para quien prepara el informe de Diseño:
 * la cabecera de sus requerimientos. `null` si no la ve.
 */
export async function ordenParaDiseno(id: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('ot_resumen').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`No se pudo leer la orden: ${error.message}`)
  if (!data?.id) return null
  const [[conCodigo], datos] = await Promise.all([conAvanceDelCodigo([data]), datosParaElInformeDeDiseno([data.id])])
  const d = datos?.get(data.id)
  return {
    orden: d
      ? {
          ...conCodigo,
          cliente: conCodigo.cliente ?? d.cliente,
          placa: conCodigo.placa ?? d.placa,
          codigo_interno: conCodigo.codigo_interno ?? d.codigo_interno,
          numero_chasis: conCodigo.numero_chasis ?? d.numero_chasis,
          marca: conCodigo.marca ?? d.marca,
          modelo: conCodigo.modelo ?? d.modelo,
        }
      : conCodigo,
    datosFallo: datos === null,
  }
}

/**
 * Los clientes activos para ponerle cliente a una orden del taller (migración 100).
 *
 * Se leen de a mil hasta agotarlos: PostgREST corta en mil filas sin avisar, y
 * con un tope el cliente que quedaba fuera simplemente no salía en la lista.
 */
export async function clientesParaElegir(): Promise<{ id: string; razon_social: string }[]> {
  const supabase = await createClient()
  const lista: { id: string; razon_social: string }[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase
      .from('clientes')
      .select('id, razon_social')
      .eq('activo', true)
      .order('razon_social')
      .order('id')
      .range(desde, desde + 999)
    if (error) throw new Error(`No se pudo cargar la lista de clientes: ${error.message}`)
    lista.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return lista
}

/**
 * Una orden con todo lo que la pantalla necesita.
 *
 * El cliente va con join normal y NO con `!inner`, y es la diferencia entre que
 * el taller pueda abrir una orden o no: con `!inner`, a quien no tiene
 * `clientes.ver` -operarios, supervisor, calidad, almacén, compras- el RLS le
 * esconde la fila del cliente y con ella desaparecía la orden entera. La
 * pantalla respondía «404, la dirección no existe» a seis personas que sí
 * tienen permiso para verla. Ahora la orden se abre y lo que no se ve es el
 * nombre del cliente, que es exactamente lo que el permiso dice.
 */
export async function obtenerOrden(id: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .select(
      'id, numero, estado, estado_desde, estado_segun, estado_segun_detalle, plan_etapas_manual, abierta_en_taller, cotizacion_pdf_id, numero_de_unidad, cliente_id, unidad_id, responsable_id, prioridad, tipo_trabajo, descripcion, especificaciones_tecnicas, datos_tecnicos, fecha_registro, fecha_inicio_programada, fecha_fin_programada, fecha_entrega_comprometida, fecha_inicio_real, fecha_fin_real, avance_porcentaje, horas_estimadas, horas_reales, motivo_pausa, motivo_anulacion, observaciones, creado_en, actualizado_en, largo_m, ancho_m, alto_m, capacidad_carga, ruedas, tipo_llantas, cantidad_ejes, tipo_suspension, colores, caracteristicas_especiales, correo_contacto, encargado_produccion_id, cliente:clientes(id, razon_social, numero_documento, telefono, correo), unidad:unidades(id, placa, numero_fmi, marca, modelo, anio, tipo_vehiculo, numero_chasis, codigo_interno, actualizado_en), sede:sedes!inner(id, nombre), tipo_carroceria:tipos_carroceria(id, nombre), responsable:usuarios!ordenes_trabajo_responsable_id_fkey(id, puesto), supervisor:usuarios!ordenes_trabajo_supervisor_id_fkey(id, puesto)',
    )
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(`No se pudo cargar la orden: ${error.message}`)
  if (!data) return data
  const [conAvance] = await conAvanceDelCodigo([data])
  return conAvance
}

/**
 * Las etapas de la OT, en su orden. Salen de `ot_etapas` y no del tablero
 * (`ot_tablero_etapas`), que esconde las de las órdenes entregadas, facturadas
 * o anuladas: en la OT cerrada la pestaña decía «Diseño aún no definió las
 * etapas» con todas hechas, y sus tareas y planos, «Etapa: Sin nombre».
 */
export async function listarEtapas(ordenId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_etapas')
    .select(
      'id, nombre, estado, orden_secuencia, avance_porcentaje, horas_estimadas, horas_reales, fecha_inicio_programada, fecha_fin_programada, fecha_inicio_real, fecha_fin_real, observaciones, etapa_catalogo_id, area_id, peso_pct, creado_en, catalogo:etapas_catalogo(nombre)',
    )
    .eq('orden_id', ordenId)
    .order('orden_secuencia')

  if (error) throw new Error(`No se pudieron cargar las etapas: ${error.message}`)

  return (data ?? []).map(({ id, nombre, catalogo, ...e }) => ({
    ...e,
    etapa_id: id,
    etapa: nombre ?? (catalogo as unknown as { nombre: string } | null)?.nombre ?? null,
  }))
}

export type EtapaDeOrden = Awaited<ReturnType<typeof listarEtapas>>[number]

/** Trabajo anterior que Diseño debe vincular al convertir la OT 2898. */
export async function actividadParaConvertirEtapas(ordenId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('ot_actividades')
    .select('id, nombre, area_id').eq('orden_id', ordenId).is('etapa_id', null)
  if (error) throw new Error(`No se pudo cargar la actividad de la OT: ${error.message}`)
  return data ?? []
}

/** Etapas que Diseño puede incluir en una OT, en el orden sugerido del catálogo. */
export async function catalogoEtapasParaOrden() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('etapas_catalogo')
    .select('id, nombre, orden_secuencia, area_id')
    .eq('activo', true)
    .order('orden_secuencia')
  if (error) throw new Error(`No se pudieron cargar las etapas disponibles: ${error.message}`)
  return data ?? []
}

export async function areasParaEtapas() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('areas')
    .select('id, nombre, codigo')
    .eq('activo', true)
    .in('codigo', ['ADM', 'DIS', 'PRD', 'MTZ', 'ACB'])
    .order('nombre')
  if (error) throw new Error(`No se pudieron cargar las áreas: ${error.message}`)
  return data ?? []
}

/** Catálogos que necesitan los formularios de alta y edición. */
export async function catalogosOrden() {
  const supabase = await createClient()

  const [clientes, sedes, tipos, responsables] = await Promise.all([
    supabase.from('clientes').select('id, razon_social, tipo_documento, numero_documento').eq('activo', true).order('razon_social').limit(500),
    supabase.from('sedes').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('tipos_carroceria').select('id, nombre').eq('activo', true).order('orden_secuencia'),
    // Se eligen por puesto (migración 109): `puesto` es la columna calculada y
    // el correo distingue dos cuentas con el mismo.
    supabase.from('usuarios').select('id, puesto, correo').eq('activo', true).eq('es_operario', false).order('cargo'),
  ])

  return {
    clientes: clientes.data ?? [],
    sedes: sedes.data ?? [],
    tiposCarroceria: tipos.data ?? [],
    // `puesto` es columna calculada: el tipador del cliente no la conoce
    // sobre la tabla (sí en los embebidos), así que se declara a mano.
    responsables: (responsables.data ?? []) as unknown as { id: string; puesto: string | null; correo: string | null }[],
  }
}

/**
 * Personas que Administración puede elegir como responsables de una OT, y la
 * que ya lo es aunque su cuenta esté de baja: sin ella, corregir el modelo del
 * vehículo guardaba la OT sin responsable (migración 20270127100000).
 */
export async function responsablesDeOrden(actual: string | null) {
  const supabase = await createClient()
  const columnas = 'id, nombres, apellidos, cargo, correo, activo'
  const [disponibles, elDeAhora] = await Promise.all([
    supabase.from('usuarios').select(columnas).eq('activo', true).eq('es_operario', false).order('cargo'),
    actual ? supabase.from('usuarios').select(columnas).eq('id', actual).maybeSingle() : null,
  ])
  if (disponibles.error || elDeAhora?.error) throw new Error('No se pudieron cargar los responsables disponibles.')
  const lista = (disponibles.data ?? []).map((persona) => ({ ...persona, seElige: true }))
  const deAntes = elDeAhora?.data
  return deAntes && !lista.some((persona) => persona.id === deAntes.id) ? [{ ...deAntes, seElige: false }, ...lista] : lista
}

export async function unidadesDeCliente(clienteId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('unidades')
    .select('id, placa, marca, modelo')
    .eq('cliente_id', clienteId)
    .eq('activo', true)
    .order('placa')

  if (error) throw new Error(`No se pudieron cargar las unidades del cliente: ${error.message}`)
  return data ?? []
}

/**
 * Indicadores del tablero principal.
 *
 * Los cuenta la base. Antes se traían todas las órdenes y se contaban en el
 * servidor, y eso tiene fecha de caducidad: PostgREST corta la respuesta en mil
 * filas sin dar error, así que a partir de mil órdenes el tablero habría
 * seguido diciendo «de 1000 registradas» para siempre.
 */
export async function indicadoresTablero(sedeId?: string | null) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .rpc('indicadores_tablero', { p_sede_id: sedeId ?? undefined })
    .single()
  if (error) throw new Error(`No se pudieron cargar los indicadores: ${error.message}`)

  const porEstado = (data.por_estado ?? {}) as Record<string, number>
  return {
    abiertas: data.abiertas ?? 0,
    enProceso: data.en_proceso ?? 0,
    pausadas: data.pausadas ?? 0,
    atrasadas: data.atrasadas ?? 0,
    urgentes: data.urgentes ?? 0,
    total: data.total ?? 0,
    porEstado: Object.entries(porEstado).map(([estado, cantidad]) => ({
      estado,
      cantidad: Number(cantidad),
    })),
  }
}

/**
 * Las órdenes abiertas más atrasadas, para la tarjeta «Requieren atención».
 *
 * Se ordena por fecha comprometida ascendente, que es lo mismo que por días de
 * atraso descendente. Antes esta lista salía de las órdenes más RECIENTES, así
 * que una orden vieja y muy atrasada no aparecía y la tarjeta llegaba a decir
 * «ninguna orden atrasada» mientras el indicador de arriba contaba varias.
 */
export async function ordenesAtrasadas(limite = 6) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_resumen')
    .select('id, numero, cliente, placa, unidad_id, codigo_interno, marca, modelo, dias_atraso, fecha_entrega_comprometida')
    .in('estado', ESTADOS_ABIERTOS)
    .gt('dias_atraso', 0)
    .order('fecha_entrega_comprometida', { ascending: true })
    .order('numero')
    .limit(limite)

  if (error) throw new Error(`No se pudieron cargar las órdenes atrasadas: ${error.message}`)
  return data ?? []
}

/**
 * Las unidades que siguen en taller, de la entrega más próxima a la más lejana:
 * lo que el tablero pone primero es lo que antes tiene que salir. Las que no
 * tienen fecha comprometida van al final, que no hay nada que reclamarles.
 */
export async function ordenesPorEntrega(limite = 8) {
  const supabase = await createClient()

  const { data, error, count } = await supabase
    .from('ot_resumen')
    .select(
      'id, numero, tipo_trabajo, estado, prioridad, cliente_id, cliente, placa, unidad_id, codigo_interno, numero_chasis, marca, modelo, avance_porcentaje, fecha_entrega_comprometida, dias_atraso',
      { count: 'exact' },
    )
    .in('estado', ESTADOS_ABIERTOS)
    .order('fecha_entrega_comprometida', { ascending: true, nullsFirst: false })
    .order('numero')
    .limit(limite)

  if (error) throw new Error(`No se pudieron cargar las órdenes en taller: ${error.message}`)
  // La vista declara anulable cada columna; una orden siempre tiene id.
  const ordenes = await conAvanceDelCodigo((data ?? []).flatMap((o) => (o.id ? [{ ...o, id: o.id }] : [])))
  return { ordenes, total: count ?? 0 }
}

/** Las fechas límite que las reglas de plazo de la empresa le imponen a la orden. */
export async function fechasClaveDeOrden(ordenId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_fechas_clave')
    .select(
      'limite_os_produccion, limite_diseno, limite_os_acabados, limite_certificados, limite_tarjeta_placas, primera_os, fecha_entrega',
    )
    .eq('orden_id', ordenId)
    .maybeSingle()

  if (error) throw new Error(`No se pudieron leer las fechas clave: ${error.message}`)
  return data as unknown as {
    limite_os_produccion: string | null
    limite_diseno: string | null
    limite_os_acabados: string | null
    limite_certificados: string | null
    limite_tarjeta_placas: string | null
    primera_os: string | null
    fecha_entrega: string | null
  } | null
}

/**
 * Si Administración ya dio por terminada la garantía de esta OT (migración
 * 20261021120000): es lo que espera la salida del vehículo que entró por
 * garantía. Desde la entrega 2 del plan de áreas independientes es también lo
 * que termina la OT de garantía o de mantenimiento: con la regla del estado
 * quitada, la base la pasa a «Terminada» al darla por terminada.
 */
export const garantiaTerminada = cache(async (ordenId: string) => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_garantia_terminada')
    .select('terminada_en, nota, quien:usuarios!ot_garantia_terminada_terminada_por_fkey(puesto)')
    .eq('orden_id', ordenId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer si la garantía está terminada: ${error.message}`)
  return data as unknown as { terminada_en: string; nota: string | null; quien: { puesto: string | null } | null } | null
})

/**
 * Cuándo salió de la planta el vehículo de la OT, según su registro de ingreso
 * y salida: el último registro vigente del vehículo de esta OT, si tiene salida
 * y no fue al arenado. Es la misma lectura con la que la base mueve el estado
 * (`ot_cuando_salio_su_vehiculo`), y la recibe todo el que ve la OT, vea o no
 * el registro de vehículos (`ot_salida_del_vehiculo`): cuándo salió la unidad es
 * un dato de la OT. Leída de la tabla, a quien no ve los vehículos la OT le
 * volvía a decir «Pendiente» en cuanto se registraba el acta. `null` si no
 * salió o si salió al arenado. La usan la pestaña «Entrega» y el expediente,
 * para decir la misma salida.
 */
export const salidaDelVehiculoDeLaOt = cache(async (ordenId: string): Promise<string | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ot_salida_del_vehiculo', { p_orden: ordenId })
  // Sin esta lectura la pantalla sale igual, con lo que la OT misma dice de su salida.
  if (error) console.error(`OT: no se pudo leer la salida del vehículo: ${error.message}`)
  return data?.[0]?.salida_en ?? null
})

/** Un acta de conformidad anulada: conserva su número y dice por qué, quién y cuándo. */
export type ActaAnulada = {
  id: string
  numero: string
  fecha_entrega: string
  recibe_nombre: string
  recibe_cargo: string | null
  /** Lo que decía el acta: con el motivo a la vista, se puede comparar. */
  garantia_meses: number
  garantia_vence: string | null
  conforme: boolean
  observaciones: string | null
  motivo_anulacion: string
  anulada_en: string
  /** El puesto de quien la anuló; `null` si no se lee. */
  puesto: string | null
  /** La unidad ya se había entregado: el acta correcta conserva su fecha y lo que ya se hizo. */
  unidad_ya_entregada: boolean
  /** Cuándo se avisó a portería, si se avisó: el aviso pasa al acta correcta. */
  aviso_en: string | null
  /** Lo que decía su constancia de salida: pasa también al acta correcta… */
  constancia: string | null
  /** …salvo que quien anuló dijera que también estaba mal: entonces se registra otra. */
  constancia_tambien_mal: boolean
}

/**
 * Las actas anuladas de la OT, la última primero (migración 20270120100000).
 * Las ve quien ve la OT, igual que la vigente. `null` si no se pudieron leer: la
 * pantalla sale igual, porque lo que manda es el acta vigente, y lo dice.
 */
export const actasAnuladasDeLaOt = cache(async (ordenId: string): Promise<ActaAnulada[] | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_entregas')
    .select(
      'id, numero, fecha_entrega, recibe_nombre, recibe_cargo, garantia_meses, garantia_vence, conforme, observaciones, motivo_anulacion, anulada_en, unidad_ya_entregada, constancia_tambien_mal, salida_confirmada_en,' +
        ' quien:usuarios!ot_entregas_anulada_por_fkey(puesto), salidas:ot_salidas(constancia)',
    )
    .eq('orden_id', ordenId)
    .not('anulada_en', 'is', null)
    .order('anulada_en', { ascending: false })
  if (error) {
    console.error(`OT: no se pudieron leer sus actas anuladas: ${error.message}`)
    return null
  }
  type Fila = Omit<ActaAnulada, 'puesto' | 'aviso_en' | 'constancia' | 'constancia_tambien_mal'> & {
    constancia_tambien_mal: boolean | null
    salida_confirmada_en: string | null
    quien: { puesto: string | null } | null
    salidas: { constancia: string } | { constancia: string }[] | null
  }
  return ((data ?? []) as unknown as Fila[]).map(({ quien, salidas, salida_confirmada_en, ...acta }) => ({
    ...acta,
    puesto: quien?.puesto ?? null,
    aviso_en: salida_confirmada_en,
    constancia: [salidas ?? []].flat()[0]?.constancia ?? null,
    constancia_tambien_mal: Boolean(acta.constancia_tambien_mal),
  }))
})

/** Dónde está la unidad según el registro de vehículos (`ot_donde_esta_su_unidad`). */
export type DondeEstaLaUnidad = 'SALIO' | 'EN_PLANTA' | 'SIN_REGISTRO'

/**
 * Lo pide la ventana que anula el acta, para preguntar si la unidad ya se
 * entregó solo cuando el sistema no lo sabe. Si no se puede leer, se pregunta:
 * la base igual hace caso primero al registro del vehículo.
 */
export async function dondeEstaSuUnidad(ordenId: string): Promise<DondeEstaLaUnidad> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ot_donde_esta_su_unidad', { p_orden: ordenId })
  if (error) console.error(`OT: no se pudo leer dónde está su unidad: ${error.message}`)
  return data === 'SALIO' || data === 'EN_PLANTA' ? data : 'SIN_REGISTRO'
}

/**
 * Si la última acta de la OT se registró antes de que entrara su vehículo: su
 * aviso a portería y su constancia no son de esa salida, y el acta que la
 * reemplace no los conserva (`fn_acta_recoge_lo_de_la_anulada`). Si no se puede
 * leer se da por que sí pasan, que es lo de casi siempre.
 */
export async function suActaEsAnteriorAlVehiculo(ordenId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ot_acta_anterior_a_su_vehiculo', { p_orden: ordenId })
  if (error) console.error(`OT: no se pudo leer si su acta es anterior al vehículo: ${error.message}`)
  return data === true
}

/**
 * Las tres compuertas de salida: papeles, tesorería y portería. Y, aparte, la
 * salida del vehículo según su registro de ingreso y salida
 * (`salidaDelVehiculo`): desde la entrega 2 del plan de áreas independientes
 * esa salida entrega la OT aunque falte el acta, y la tarjeta lo tiene que decir.
 */
export async function estadoDeSalida(ordenId: string, opciones: { anulaElActa: boolean }) {
  const supabase = await createClient()

  const [liberacion, entrega, fisica, salidaDelVehiculo, anuladas, dondeEsta, actaAnteriorAlVehiculo] = await Promise.all([
    supabase
      .from('liberaciones_tesoreria')
      .select('liberado_en, observacion, liberador:usuarios!liberaciones_tesoreria_liberado_por_fkey(puesto)')
      .eq('orden_id', ordenId)
      .maybeSingle(),
    supabase
      .from('ot_entregas')
      .select('id, numero, fecha_entrega, salida_confirmada_en, confirmador:usuarios!ot_entregas_salida_confirmada_por_fkey(puesto)')
      .eq('orden_id', ordenId)
      // La vigente: las anuladas van aparte.
      .is('anulada_en', null)
      .maybeSingle(),
    supabase.from('ot_salidas')
      .select('id, creado_en, constancia, responsable:usuarios!ot_salidas_registrado_por_fkey(cargo), entrega:ot_entregas!inner(orden_id)')
      .eq('entrega.orden_id', ordenId).is('entrega.anulada_en', null).maybeSingle(),
    salidaDelVehiculoDeLaOt(ordenId),
    actasAnuladasDeLaOt(ordenId),
    // Solo a quien puede anular el acta: es lo que su ventana necesita saber.
    opciones.anulaElActa ? dondeEstaSuUnidad(ordenId) : Promise.resolve(null),
    suActaEsAnteriorAlVehiculo(ordenId),
  ])

  if (liberacion.error) throw new Error(`No se pudo leer la liberación: ${liberacion.error.message}`)
  if (entrega.error) throw new Error(`No se pudo leer la entrega: ${entrega.error.message}`)
  if (fisica.error) throw new Error('No se pudo comprobar la salida física. Vuelve a intentar.')

  return {
    /** Cuándo salió el vehículo de la planta, según su registro; `null` si no salió o salió al arenado. */
    salidaDelVehiculo: salidaDelVehiculo ? { salida_en: salidaDelVehiculo } : null,
    fisica: fisica.data,
    /** Las actas que se anularon, la última primero; `null` si no se pudieron leer. */
    anuladas,
    /** Dónde está la unidad, solo para quien puede anular el acta. */
    dondeEsta,
    /** El aviso y la constancia de su última acta no pasan a la que la reemplace. */
    actaAnteriorAlVehiculo,
    liberacion: liberacion.data as unknown as {
      liberado_en: string
      observacion: string | null
      liberador: { puesto: string | null } | null
    } | null,
    entrega: entrega.data as unknown as {
      id: string
      numero: string
      fecha_entrega: string
      salida_confirmada_en: string | null
      confirmador: { puesto: string | null } | null
    } | null,
  }
}

export type EventoTimeline = {
  clave: string
  ocurrido_en: string
  categoria: string
  titulo: string
  detalle: string | null
  usuario: string | null
  /** Resumen que escribe la auditoría sola («Etapa modificada · Campos: …»), no un hecho del trabajo. */
  automatico: boolean
  /**
   * El cambio de estado lo dio el sistema con lo que alguien registró (el
   * primer reporte, las etapas cerradas, la salida del vehículo): no lleva
   * persona, y la pantalla lo dice en su lugar.
   */
  porLoRegistrado?: boolean
}

/**
 * La base escribe los cambios de estado con su código —«Estado de la OT:
 * APROBADA → EN_PROCESO»— y así salían en pantalla. Se traduce solo el par de
 * a los lados de la flecha, para no tocar lo que alguien escribió a mano.
 */
function estadosLegibles(texto: string) {
  const etiqueta = (codigo: string) => ESTADO_OT[codigo]?.etiqueta ?? (ESTADO_ETAPA as Record<string, { etiqueta: string }>)[codigo]?.etiqueta ?? codigo
  return texto.replace(/\b([A-Z][A-Z_]{3,}) → ([A-Z][A-Z_]{3,})\b/g, (_todo, de: string, a: string) => `${etiqueta(de)} → ${etiqueta(a)}`)
}

/**
 * La trazabilidad de la orden: la bitácora de eventos, del más reciente al
 * más viejo, con el nombre de quien lo hizo.
 */
export async function timelineDeOrden(ordenId: string, limite = 200): Promise<EventoTimeline[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_ot_timeline')
    .select('*')
    .eq('orden_id', ordenId)
    .order('ocurrido_en', { ascending: false })
    .limit(limite)

  if (error) throw new Error(`No se pudo cargar la trazabilidad: ${error.message}`)

  const filas = data ?? []

  // La vista solo trae usuario_id; el puesto de cada cuenta se resuelve en una
  // sola consulta.
  const ids = [...new Set(filas.map((f) => f.usuario_id).filter(Boolean))] as string[]
  const nombres = new Map<string, string>()

  if (ids.length > 0) {
    const { data: usuarios } = await supabase
      .from('usuarios')
      .select('id, puesto')
      .in('id', ids)

    for (const u of (usuarios ?? []) as unknown as { id: string; puesto: string | null }[]) {
      nombres.set(u.id, puesto(u))
    }
  }

  const conFecha = filas.filter((f) => f.ocurrido_en)
  // El estado que movió el sistema (entrega 2 del plan de áreas independientes)
  // deja una fila por paso a nombre de quien registró lo que lo movió, y otra
  // con el porqué. Se cuenta una vez, sin persona: leído suelto parecía que el
  // supervisor que reportó el avance había cambiado el estado.
  const { automaticos, pasos } = cambiosPorLoRegistrado(conFecha)

  return conFecha
    .flatMap((f, i): EventoTimeline[] => {
      if (pasos.has(i)) return []
      const clave = `${f.referencia_tabla ?? 'evento'}-${f.referencia_id ?? i}-${i}`
      const delSistema = automaticos.get(i)
      if (delSistema) {
        return [{
          clave,
          ocurrido_en: f.ocurrido_en as string,
          categoria: 'BITACORA',
          titulo: definir(TIPO_EVENTO_BITACORA, 'CAMBIO_ESTADO').etiqueta,
          detalle: [estadosLegibles(`Estado de la OT: ${delSistema.anterior} → ${delSistema.nuevo}.`), delSistema.frase].filter(Boolean).join(' '),
          usuario: null,
          automatico: false,
          porLoRegistrado: true,
        }]
      }
      const esCambioDeTrabajo = f.categoria === 'BITACORA' && f.datos !== null
        && typeof f.datos === 'object' && !Array.isArray(f.datos)
        && 'tabla' in f.datos && typeof f.datos.tabla === 'string'
      const tituloCambio = f.detalle?.split('. Campos:')[0] ?? 'Cambio de la OT'
      const detalleCambio = f.detalle?.includes('. Campos:')
        ? `Campos: ${f.detalle.split('. Campos:')[1]}` : null
      return [{
      // La vista es una unión sin clave propia; el índice basta para React.
      clave,
      ocurrido_en: f.ocurrido_en as string,
      categoria: f.categoria ?? 'EVENTO',
      // La vista trae el tipo de la bitácora crudo («CAMBIO ESTADO») y los
      // disparadores escriben el tipo de trabajo entre paréntesis
      // («(FABRICACION)»): se muestran con su etiqueta, no como código.
      titulo: esCambioDeTrabajo ? tituloCambio :
        f.categoria === 'BITACORA' && f.titulo
          ? definir(TIPO_EVENTO_BITACORA, f.titulo.replaceAll(' ', '_')).etiqueta
          : (f.titulo ?? ''),
      detalle: esCambioDeTrabajo ? detalleCambio : f.detalle
        ? estadosLegibles(f.detalle.replace(/\(([A-Z_]+)\)/g, (todo, codigo: string) =>
          TIPO_TRABAJO[codigo] ? `(${TIPO_TRABAJO[codigo].etiqueta})` : todo,
        ))
        : null,
      usuario: f.usuario_id ? (nombres.get(f.usuario_id) ?? null) : null,
      automatico: esCambioDeTrabajo || f.categoria === 'AUDITORIA',
      }]
    })
}
