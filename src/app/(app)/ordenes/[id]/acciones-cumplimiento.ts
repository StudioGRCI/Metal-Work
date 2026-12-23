'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { ETAPA_QUE_NO_ESTA, mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import { hoyLima } from '@/lib/format'

/**
 * El MW-FOR-ING-8 se escribe con tres manos y cada acción exige la suya,
 * porque es exactamente lo que la base va a pedir:
 *
 *   - Diseño arma la hoja —planos, piezas, pesos, la fecha en que entregó el
 *     plano— con `diseno.planos`.
 *   - Maestranza y Producción llenan su bloque con `produccion.registrar`, el
 *     mismo permiso con el que cargan un parte diario.
 *
 * La política de UPDATE de las piezas acepta a las dos, y un disparador mira
 * qué columnas cambiaron y exige el permiso de esa mano. Si acá se pidiera
 * otro, el UPDATE afectaría cero filas sin error y la pantalla diría «guardado»
 * sin haber guardado: por eso cada escritura vuelve con `.select('id')` y se
 * comprueba que tocó su fila.
 */
/**
 * Las reglas de la hoja que la base defiende con `check`. Postgres las nombra
 * por su constraint y `mensajeDeError` las traduce como «no cumple la regla
 * ck_pieza_…», que para quien reporta no dice nada: acá se dicen en su idioma.
 */
const REGLAS: Record<string, string> = {
  ck_pieza_mtz_habilitado: 'Para marcar «habilitado» hay que poner la fecha de inicio.',
  ck_pieza_mtz_entregado: 'Para marcar «entregado» la pieza tiene que estar habilitada y con fecha de culminación.',
  ck_pieza_prd_recibido: 'Para marcar «recibido» hay que poner la fecha de recepción, y Maestranza tiene que haberla entregado.',
  ck_pieza_prd_armado: 'Para marcar «armado» hay que poner la fecha de inicio, y la pieza tiene que estar recibida.',
  ck_pieza_ensamble: 'Un ensamble no pasa por Maestranza: Producción lo empieza y lo arma.',
  ck_pieza_fechas_mtz: 'La culminación no puede ser anterior al inicio del habilitado.',
  ck_pieza_fechas_prd: 'El inicio del armado no puede ser anterior a la recepción.',
  uq_ot_plano: 'Esta orden ya tiene un plano con ese código.',
}

function explicar(error: { message: string; code?: string }): string {
  const regla = /constraint "([^"]+)"/.exec(error.message)?.[1]
  if (regla && REGLAS[regla]) return REGLAS[regla]
  return mensajeDeError(error)
}

function nulo(valor?: string | null) {
  const t = valor?.trim()
  return t ? t : null
}

/** Fechas opcionales de los reportes de piezas. */
const fechaOpcional = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha no tiene forma de fecha').nullable())

const marcado = z.string().optional().transform((v) => v === 'on' || v === 'true')

async function exigirDiseno() {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'diseno.planos')) {
    return { ok: false as const, error: 'No tienes permiso para registrar los planos y las piezas.' }
  }
  return { ok: true as const, perfil }
}

async function exigirTaller() {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'produccion.registrar')) {
    return { ok: false as const, error: 'No tienes permiso para reportar el habilitado y el armado.' }
  }
  return { ok: true as const, perfil }
}

// ============================================================== los planos
const esquemaPlano = z.object({
  orden_id: z.guid(),
  etapa_id: z.guid('Primero crea y elige una etapa de esta OT para el plano.'),
  numero_plano: z.string().trim().min(1, 'Ponle código al plano').max(40, 'El código del plano es demasiado largo: hasta 40 caracteres'),
  nombre: z.string().trim().min(2, 'Ponle nombre al plano').max(120),
  peso_pct: z.coerce.number().min(0, 'El peso no puede ser negativo').max(100, 'Ningún plano pesa más de 100'),
  entregar_hoy: marcado,
  observacion: z.string().trim().max(500).optional(),
  integrante_id: z.guid('Elige quién elaboró el plano.'),
})

/**
 * Diseño agrega un plano: un grupo de piezas con su peso en la unidad. Si
 * vienen las piezas en el mismo formulario (`lista`, una por línea), entran
 * con el plano: antes era agregar el plano, buscarlo en la lista y abrir
 * «Agregar piezas», tres pasos para lo que en la hoja es una sola fila.
 */
export async function agregarPlano(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaPlano.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el plano.' }
  }

  const v = analisis.data
  if (datos.has('lista')) return { ok: false, error: 'Los planos ya no reciben piezas. Define sus materiales en la pestaña Materiales.' }

  const supabase = await createClient()
  const { data: etapa, error: errorEtapa } = await supabase.from('ot_etapas')
    .select('id').eq('id', v.etapa_id).eq('orden_id', v.orden_id).maybeSingle()
  if (errorEtapa) return { ok: false, error: mensajeDeError(errorEtapa) }
  if (!etapa) return { ok: false, error: ETAPA_QUE_NO_ESTA }

  // Al final de la lista; el orden se corrige después si hace falta.
  const { data: previos } = await supabase
    .from('ot_planos')
    .select('orden_secuencia')
    .eq('orden_id', v.orden_id)

  const { data, error } = await supabase
    .from('ot_planos')
    .insert({
      orden_id: v.orden_id,
      etapa_id: v.etapa_id,
      orden_secuencia: Math.max(0, ...(previos ?? []).map((p) => p.orden_secuencia)) + 1,
      numero_plano: v.numero_plano,
      nombre: v.nombre,
      peso_pct: v.peso_pct,
      fecha_entrega: v.entregar_hoy ? hoyLima() : null,
      observacion: nulo(v.observacion),
      integrante_diseno_id: v.integrante_id,
    })
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: `Plano ${v.numero_plano} agregado.` }
}

const esquemaEntregaEnLote = z.object({
  orden_id: z.guid(),
})

/**
 * Dar por entregados todos los planos que faltan, con la misma fecha: Diseño
 * suele entregar la carpeta entera y eran cinco veces «Entregar» + fecha.
 */
export async function entregarPlanosPendientes(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaEntregaEnLote.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Elige la fecha.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_planos')
    .update({ fecha_entrega: hoyLima() })
    .eq('orden_id', v.orden_id)
    .is('fecha_entrega', null)
    .select('id')

  if (error) return { ok: false, error: explicar(error) }
  const n = data?.length ?? 0
  if (n === 0) return { ok: false, error: 'No queda ningún plano sin entregar en esta orden.' }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: `${n} plano${n === 1 ? '' : 's'} entregado${n === 1 ? '' : 's'} al taller.` }
}

const esquemaRepartir = z.object({ orden_id: z.guid() })

/**
 * Repartir el 100 % en partes iguales entre los planos de la orden. Es lo que
 * Diseño hace a mano cuando ningún plano pesa más que otro, y lo que dejaba
 * la suma en 99 o en 101 por el redondeo: acá el resto va al último.
 */
export async function repartirPesoDePlanos(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaRepartir.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Solicitud inválida.' }
  const v = analisis.data
  const supabase = await createClient()

  const { data: planos, error } = await supabase
    .from('ot_planos')
    .select('id')
    .eq('orden_id', v.orden_id)
    .order('orden_secuencia')
  if (error) return { ok: false, error: explicar(error) }
  if (!planos || planos.length === 0) return { ok: false, error: 'La orden todavía no tiene planos.' }

  const parte = Math.floor((100 / planos.length) * 100) / 100
  const ultimo = Math.round((100 - parte * (planos.length - 1)) * 100) / 100

  const resultados = await Promise.all(
    planos.map((p, i) =>
      supabase
        .from('ot_planos')
        .update({ peso_pct: i === planos.length - 1 ? ultimo : parte })
        .eq('id', p.id)
        .eq('orden_id', v.orden_id)
        .select('id')
        .maybeSingle(),
    ),
  )
  const falla = resultados.find((r) => r.error)
  if (falla?.error) return { ok: false, error: explicar(falla.error) }
  if (resultados.some((r) => !r.data)) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: `Peso repartido: ${parte} % a cada uno de los ${planos.length} planos.` }
}

// Sin quién lo elaboró ni la entrega de hoy: el formulario de corregir no los
// trae y la corrección no los toca. Heredados de agregar, ningún plano se podía
// corregir: decía «Elige quién elaboró el plano.» sin ese campo en la pantalla
// (D3 de diseño, quincuagésima pasada; venía de main).
const esquemaEditarPlano = esquemaPlano.omit({ integrante_id: true, entregar_hoy: true }).extend({ plano_id: z.guid() })

/** Corregir los datos del plano sin alterar su fecha de entrega. */
export async function editarPlano(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaEditarPlano.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el plano.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data: etapa, error: errorEtapa } = await supabase.from('ot_etapas')
    .select('id').eq('id', v.etapa_id).eq('orden_id', v.orden_id).maybeSingle()
  if (errorEtapa) return { ok: false, error: mensajeDeError(errorEtapa) }
  if (!etapa) return { ok: false, error: ETAPA_QUE_NO_ESTA }

  const { data, error } = await supabase
    .from('ot_planos')
    .update({
      etapa_id: v.etapa_id,
      numero_plano: v.numero_plano,
      nombre: v.nombre,
      peso_pct: v.peso_pct,
      observacion: nulo(v.observacion),
    })
    .eq('id', v.plano_id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Plano actualizado.' }
}

const esquemaEntrega = z.object({
  plano_id: z.guid(),
  orden_id: z.guid(),
})

/**
 * Diseño da por entregado el plano. Es la fecha que destraba a Maestranza: sin
 * ella la base no deja reportar el habilitado de ninguna pieza del plano.
 */
export async function entregarPlano(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaEntrega.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Elige la fecha.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_planos')
    .update({ fecha_entrega: hoyLima() })
    .eq('id', v.plano_id)
    .eq('orden_id', v.orden_id)
    .is('fecha_entrega', null)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Plano entregado al taller.' }
}

const esquemaQuitar = z.object({ id: z.guid(), orden_id: z.guid() })

/** Quitar un plano que todavía no tiene trabajo reportado; la base lo defiende. */
export async function quitarPlano(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaQuitar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Solicitud inválida.' }

  const v = analisis.data
  const supabase = await createClient()

  // Cuántos materiales se quedan sin plano, para decirlo.
  const { count } = await supabase.from('ot_materiales').select('id', { count: 'exact', head: true }).eq('plano_id', v.id)

  const { data, error } = await supabase
    .from('ot_planos')
    .delete()
    .eq('id', v.id)
    .eq('orden_id', v.orden_id)
    .select('numero_plano')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return {
    ok: true,
    mensaje: !count
      ? `Plano ${data.numero_plano} quitado.`
      : count === 1
        ? `Plano ${data.numero_plano} quitado. Su material sigue en la lista de la OT, sin plano.`
        : `Plano ${data.numero_plano} quitado. Sus ${count} materiales siguen en la lista de la OT, sin plano.`,
  }
}

// ============================================================== las piezas
const esquemaPiezas = z.object({
  plano_id: z.guid(),
  orden_id: z.guid(),
  // Una pieza por línea, como en la hoja: «# | nombre | cantidad». La cantidad
  // es opcional (1) y «ENS» como número marca un ensamble.
  lista: z.string().trim().min(1, 'Escribe al menos una pieza'),
})

type PiezaNueva = {
  numero_pieza: string
  nombre: string
  cantidad: number
  es_ensamble: boolean
}

/**
 * Lee la lista tal como Diseño la pega desde su hoja: separada por «|», por
 * tabulador o por punto y coma. Devuelve la primera línea que no se entiende
 * para que se corrija, en lugar de cargar la mitad.
 */
function leerPiezas(texto: string): { piezas: PiezaNueva[] } | { error: string } {
  const piezas: PiezaNueva[] = []
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  for (const linea of lineas) {
    const partes = linea.split(/\s*[|;\t]\s*/).map((p) => p.trim())
    if (partes.length < 2 || !partes[0] || !partes[1]) {
      return { error: `No se entiende la línea «${linea}». Escribe: número | nombre | cantidad.` }
    }
    const numero = partes[0].slice(0, 20)
    const nombre = partes[1].slice(0, 120)
    const cantidad = partes[2] ? Number(partes[2].replace(',', '.')) : 1
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      return { error: `La cantidad de «${nombre}» tiene que ser un número mayor que cero.` }
    }
    piezas.push({
      numero_pieza: numero,
      nombre,
      cantidad,
      es_ensamble: /^ens/i.test(numero) || /^ensambl/i.test(nombre),
    })
  }

  if (piezas.length === 0) return { error: 'Escribe al menos una pieza.' }
  return { piezas }
}

/** Diseño agrega las piezas de un plano, una por línea. */
export async function agregarPiezas(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaPiezas.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa las piezas.' }
  }

  const v = analisis.data
  const leidas = leerPiezas(v.lista)
  if ('error' in leidas) return { ok: false, error: leidas.error }

  const supabase = await createClient()

  const { data: previas } = await supabase
    .from('ot_piezas')
    .select('orden_secuencia')
    .eq('plano_id', v.plano_id)
  let siguiente = Math.max(0, ...(previas ?? []).map((p) => p.orden_secuencia)) + 1

  const { data, error } = await supabase
    .from('ot_piezas')
    .insert(
      leidas.piezas.map((p) => ({
        plano_id: v.plano_id,
        orden_id: v.orden_id,
        orden_secuencia: siguiente++,
        numero_pieza: p.numero_pieza,
        nombre: p.nombre,
        cantidad: p.cantidad,
        es_ensamble: p.es_ensamble,
      })),
    )
    .select('id')

  if (error) return { ok: false, error: explicar(error) }
  if (!data || data.length !== leidas.piezas.length) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: `${data.length} pieza${data.length === 1 ? '' : 's'} agregada${data.length === 1 ? '' : 's'}.` }
}

const esquemaEditarPieza = z.object({
  pieza_id: z.guid(),
  orden_id: z.guid(),
  numero_pieza: z.string().trim().min(1, 'Ponle número a la pieza').max(20),
  nombre: z.string().trim().min(2, 'Ponle nombre a la pieza').max(120),
  cantidad: z.coerce.number().positive('La cantidad tiene que ser mayor que cero'),
  es_ensamble: marcado,
  observacion: z.string().trim().max(500).optional(),
})

/** Corregir lo que Diseño dibujó de una pieza. */
export async function editarPieza(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaEditarPieza.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la pieza.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_piezas')
    .update({
      numero_pieza: v.numero_pieza,
      nombre: v.nombre,
      cantidad: v.cantidad,
      es_ensamble: v.es_ensamble,
      observacion: nulo(v.observacion),
    })
    .eq('id', v.pieza_id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Pieza actualizada.' }
}

/** Quitar una pieza. */
export async function quitarPieza(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirDiseno()
  if (!guarda.ok) return guarda

  const analisis = esquemaQuitar.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: 'Solicitud inválida.' }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_piezas')
    .delete()
    .eq('id', v.id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Pieza quitada.' }
}

// ========================================================== lo que reporta el taller
const esquemaMaestranza = z.object({
  pieza_id: z.guid(),
  orden_id: z.guid(),
  mtz_inicio: fechaOpcional,
  mtz_habilitado: marcado,
  mtz_culminacion: fechaOpcional,
  mtz_entregado: marcado,
  mtz_observacion: z.string().trim().max(500).optional(),
})

/**
 * Maestranza reporta su bloque: cuándo empezó a habilitar, si ya está
 * habilitada, cuándo terminó y si ya la entregó a Producción. Las reglas —un
 * visto sin fecha, un entregado sin habilitar, un inicio anterior a la entrega
 * del plano— las dice la base con sus propias palabras.
 */
export async function reportarMaestranza(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirTaller()
  if (!guarda.ok) return guarda

  const analisis = esquemaMaestranza.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el reporte.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_piezas')
    .update({
      mtz_inicio: v.mtz_inicio,
      mtz_habilitado: v.mtz_habilitado,
      mtz_culminacion: v.mtz_culminacion,
      mtz_entregado: v.mtz_entregado,
      mtz_observacion: nulo(v.mtz_observacion),
    })
    .eq('id', v.pieza_id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Maestranza reportó.' }
}

const esquemaProduccion = z.object({
  pieza_id: z.guid(),
  orden_id: z.guid(),
  prd_recepcion: fechaOpcional,
  prd_recibido: marcado,
  prd_inicio: fechaOpcional,
  prd_armado: marcado,
  prd_observacion: z.string().trim().max(500).optional(),
})

/** Producción reporta su bloque: cuándo recibió la pieza y cuándo la armó. */
export async function reportarProduccion(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirTaller()
  if (!guarda.ok) return guarda

  const analisis = esquemaProduccion.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el reporte.' }
  }

  const v = analisis.data
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('ot_piezas')
    .update({
      prd_recepcion: v.prd_recepcion,
      prd_recibido: v.prd_recibido,
      prd_inicio: v.prd_inicio,
      prd_armado: v.prd_armado,
      prd_observacion: nulo(v.prd_observacion),
    })
    .eq('id', v.pieza_id)
    .eq('orden_id', v.orden_id)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: explicar(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return { ok: true, mensaje: 'Producción reportó.' }
}

// ============================================================ marcar en lote
type ActualizacionPieza = Database['public']['Tables']['ot_piezas']['Update']

/**
 * Cada marca del taller lleva su fecha y viene después de un paso. Solo se
 * tocan las piezas que todavía no tienen la marca y ya pasaron el anterior; la
 * fecha se pone únicamente donde falta, para no pisar la que ya se reportó.
 */
const PASOS = {
  mtz_habilitado: { fecha: 'mtz_inicio', previo: null, ensambles: false, nombre: 'habilitadas' },
  mtz_entregado: { fecha: 'mtz_culminacion', previo: 'mtz_habilitado', ensambles: false, nombre: 'entregadas' },
  prd_recibido: { fecha: 'prd_recepcion', previo: 'mtz_entregado', ensambles: false, nombre: 'recibidas' },
  prd_armado: { fecha: 'prd_inicio', previo: 'prd_recibido', ensambles: true, nombre: 'armadas' },
} as const

const esquemaLote = z.object({
  plano_id: z.guid(),
  orden_id: z.guid(),
  /** Con pieza, el lote es de una: el botón «Habilitada hoy» de cada pieza. */
  pieza_id: z.guid().optional(),
  marca: z.enum(['mtz_habilitado', 'mtz_entregado', 'prd_recibido', 'prd_armado'], { message: 'Elige qué marcar' }),
  fecha: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige la fecha'),
})

/**
 * Marcar de una vez todas las piezas de un plano: en el taller se habilita o
 * se arma el lote entero y reportarlo pieza por pieza eran diez formularios
 * con la misma fecha.
 */
export async function marcarPiezasDelPlano(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
  const guarda = await exigirTaller()
  if (!guarda.ok) return guarda

  const analisis = esquemaLote.safeParse(Object.fromEntries(datos))
  if (!analisis.success) {
    return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el lote.' }
  }
  const v = analisis.data
  const paso = PASOS[v.marca]
  const supabase = await createClient()

  let consulta = supabase
    .from('ot_piezas')
    .select('id, mtz_inicio, mtz_culminacion, prd_recepcion, prd_inicio')
    .eq('plano_id', v.plano_id)
    .eq('orden_id', v.orden_id)
    .eq(v.marca, false)
  if (v.pieza_id) consulta = consulta.eq('id', v.pieza_id)
  if (!paso.ensambles) consulta = consulta.eq('es_ensamble', false)
  if (paso.previo) {
    // El armado también vale para los ensambles, que no pasan por Maestranza.
    consulta = paso.ensambles
      ? consulta.or(`${paso.previo}.eq.true,es_ensamble.eq.true`)
      : consulta.eq(paso.previo, true)
  }

  const { data: piezas, error: fallaLectura } = await consulta
  if (fallaLectura) return { ok: false, error: explicar(fallaLectura) }
  if (!piezas || piezas.length === 0) {
    return {
      ok: false,
      error: v.pieza_id
        ? 'Esta pieza ya está marcada, o todavía no pasó el paso anterior.'
        : paso.previo
          ? `No hay piezas que marcar: las que faltan todavía no pasaron el paso anterior.`
          : 'No hay piezas que marcar en este plano.',
    }
  }

  const ids = piezas.map((p) => p.id)
  const sinFecha = piezas.filter((p) => !p[paso.fecha]).map((p) => p.id)

  if (sinFecha.length > 0) {
    const { error } = await supabase
      .from('ot_piezas')
      .update({ [paso.fecha]: v.fecha } as ActualizacionPieza)
      .in('id', sinFecha)
    if (error) return { ok: false, error: explicar(error) }
  }

  const { data, error } = await supabase
    .from('ot_piezas')
    .update({ [v.marca]: true } as ActualizacionPieza)
    .in('id', ids)
    .select('id')

  if (error) return { ok: false, error: explicar(error) }
  const cuantas = data?.length ?? 0
  if (cuantas === 0) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath(`/ordenes/${v.orden_id}`)
  return {
    ok: true,
    mensaje:
      cuantas === 1 ? `1 pieza marcada como ${paso.nombre.slice(0, -1)}.` : `${cuantas} piezas marcadas como ${paso.nombre}.`,
  }
}
