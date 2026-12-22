import 'server-only'
import { cache } from 'react'

import type { ModoDeRegla } from '@/lib/dominio/estado-de-la-ot'
import {
  REGLAS_DE_COMPRAS,
  REGLAS_DE_MATERIALES,
  REGLAS_DE_LA_VENTA,
  REGLAS_DE_PERSONAL,
  REGLAS_DEL_CRONOGRAMA,
  REGLAS_DEL_VEHICULO_Y_LA_AVERIA,
  type ReglaDeCompras,
  type ReglaDeLaVenta,
  type ReglaDeMateriales,
  type ReglaDePersonal,
  type ReglaDelCronograma,
  type ReglaDelVehiculoYLaAveria,
  type ReglaQueDejaSeguir,
} from '@/lib/dominio/seguir-sin-esperar'
import { createClient } from '@/lib/supabase/server'

export type ReglaDeComprasHoy = {
  modo: ModoDeRegla
  /** El área que todavía no dio su paso: «Logística», «Contabilidad». */
  debe: string
  /**
   * Si su candado ya está conectado a la regla. Sin eso la regla solo frena y
   * lo suyo no corre (la 24, en la entrega 3): la pantalla no lo lee.
   */
  gobernada: boolean
}

/**
 * En qué modo está hoy cada regla de compras y pagos (entrega 3). Las lee toda
 * cuenta activa (`ver_reglas_entre_areas`).
 *
 * Si no se pudieron leer, `null`, y se anota en el registro del servidor: la
 * pantalla sigue como antes, sin ofrecer seguir sin esperar. Si la ofreciera y
 * la regla frenara, la base lo rechazaría igual con su mensaje.
 */
export const reglasDeCompras = cache(
  async (): Promise<Record<ReglaDeCompras, ReglaDeComprasHoy> | null> => leerReglas(Object.values(REGLAS_DE_COMPRAS), 'compras'),
)

/**
 * Lo mismo para las tres de materiales (entrega 4): el pedido sin validar, el RQ
 * sin revisión de stock y la unidad por confirmar. `null` si no se pudieron
 * leer: la pantalla sigue como antes, frenando.
 */
export const reglasDeMateriales = cache(
  async (): Promise<Record<ReglaDeMateriales, ReglaDeComprasHoy> | null> => leerReglas(Object.values(REGLAS_DE_MATERIALES), 'materiales'),
)

/**
 * Si hoy se registra a una persona «por confirmar» con esa regla de personal
 * (entrega 5A): Portería en la puerta (30) y el supervisor en su reporte (11).
 * Sin poder leerla, lanza: la pantalla sigue con la lista de RR. HH. y dice que no pudo leer lo por confirmar.
 */
export async function personaPorConfirmar(regla: ReglaDePersonal): Promise<boolean> {
  const reglas = await reglasDePersonal()
  // Sin poder leerla no se sabe: la pantalla lo dice (no lo calla quitando la opción).
  if (reglas === null) throw new Error(`No se pudo leer la regla ${regla}`)
  if (!reglas[regla].gobernada) return false
  // «Espera» pide una fecha desde la que se cuenta, y una persona no la tiene:
  // ahí la base frena igual, y la pantalla no ofrece lo que no va a entrar.
  return reglas[regla].modo === 'AVISA' || reglas[regla].modo === 'SE_QUITA'
}

/**
 * Si hoy la regla del cronograma deja seguir sin esperar a Recursos Humanos
 * (entrega 5B): el supervisor arma la etapa de su área por confirmar (9), o
 * guarda la actividad fuera del plazo (10). Sin poder leerla, `false`, y se
 * anota en el registro del servidor: la pantalla no ofrece lo que la base
 * podría rechazar, y si lo intenta igual, la base dice lo de antes.
 */
export async function cronogramaSigueSinEsperar(regla: ReglaDelCronograma): Promise<boolean> {
  const reglas = await reglasDelCronograma()
  if (reglas === null || !reglas[regla].gobernada) return false
  return reglas[regla].modo === 'AVISA' || reglas[regla].modo === 'SE_QUITA'
}

/**
 * Si hoy el vehículo entra a fabricación sin código ni OT (14) o la avería se
 * reporta con el equipo escrito (35), sin esperar al área dueña (entrega 5C).
 * Sin poder leerla, `false`, y se anota en el registro del servidor: la
 * pantalla no ofrece lo que la base podría rechazar, y si lo intenta igual, la
 * base dice lo de antes.
 */
export async function vehiculoYAveriaSinEsperar(regla: ReglaDelVehiculoYLaAveria): Promise<boolean> {
  const reglas = await reglasDelVehiculoYLaAveria()
  if (reglas === null || !reglas[regla].gobernada) return false
  return reglas[regla].modo === 'AVISA' || reglas[regla].modo === 'SE_QUITA'
}

/**
 * Si hoy Contabilidad factura contra la cotización aprobada sin esperar su OT
 * (regla 2, entrega 6A). Sin poder leerla, `false`, y se anota en el registro
 * del servidor: la pantalla sigue como antes, con la unidad «sin OT».
 */
export async function ventaSinEsperar(regla: ReglaDeLaVenta): Promise<boolean> {
  const reglas = await reglasDeLaVenta()
  if (reglas === null || !reglas[regla].gobernada) return false
  return reglas[regla].modo === 'AVISA' || reglas[regla].modo === 'SE_QUITA'
}

const reglasDeLaVenta = cache(
  async (): Promise<Record<ReglaDeLaVenta, ReglaDeComprasHoy> | null> => leerReglas(Object.values(REGLAS_DE_LA_VENTA), 'venta'),
)

const reglasDelVehiculoYLaAveria = cache(
  async (): Promise<Record<ReglaDelVehiculoYLaAveria, ReglaDeComprasHoy> | null> =>
    leerReglas(Object.values(REGLAS_DEL_VEHICULO_Y_LA_AVERIA), 'vehículos y averías'),
)

const reglasDelCronograma = cache(
  async (): Promise<Record<ReglaDelCronograma, ReglaDeComprasHoy> | null> => leerReglas(Object.values(REGLAS_DEL_CRONOGRAMA), 'cronograma'),
)

const reglasDePersonal = cache(
  async (): Promise<Record<ReglaDePersonal, ReglaDeComprasHoy> | null> => leerReglas(Object.values(REGLAS_DE_PERSONAL), 'personal'),
)

async function leerReglas<C extends string>(codigos: C[], de: string): Promise<Record<C, ReglaDeComprasHoy> | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reglas_entre_areas')
    .select('codigo, modo, debe, gobernada')
    .in('codigo', codigos)
  if (error) {
    console.error(`No se pudieron leer las reglas entre áreas de ${de}: ${error.message}`)
    return null
  }
  const reglas = {} as Record<C, ReglaDeComprasHoy>
  for (const codigo of codigos) {
    const fila = (data ?? []).find((r) => r.codigo === codigo)
    // Sin la fila (una base sin la migración), como antes: frena.
    reglas[codigo] = {
      modo: (fila?.modo as ModoDeRegla | undefined) ?? 'FRENA',
      debe: fila?.debe ?? '',
      gobernada: fila?.gobernada ?? false,
    }
  }
  return reglas
}

/** Si la regla deja seguir hoy con un motivo (AVISA). En las que esperan días, lo dice cada documento (`esperasDeRequerimientos`). */
export function dejaSeguir(regla: ReglaDeComprasHoy | undefined | null): boolean {
  return regla?.modo === 'AVISA'
}

/** Un paso que alguien dio sin esperar a otra área, y que esa área todavía no revisa. */
export type PasoSinEsperar = {
  motivo: string
  /** El puesto de quien siguió: «Almacén», «Gerencia». */
  puesto: string
  cuando: string
}

/**
 * Los pasos de una regla que siguieron sin esperar y siguen abiertos, por
 * documento. Los lee el área que debe su paso (`entre_areas_me_toca`), quien
 * siguió y quien consulta «Entre áreas». Son pocos: se leen todos los de la
 * regla. `null` si no se pudieron leer: la pantalla sigue sin la nota.
 */
export async function pasosSinEsperar(regla: ReglaQueDejaSeguir): Promise<Map<string, PasoSinEsperar> | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('pendientes_entre_areas')
    .select('documento_id, motivo, avanzo_puesto, abierto_en')
    .eq('regla_codigo', regla)
    .eq('estado', 'ABIERTO')
    .limit(1000)
  if (error) {
    console.error(`No se pudieron leer los pasos que siguieron sin esperar (${regla}): ${error.message}`)
    return null
  }
  return new Map(
    (data ?? []).map((p) => [p.documento_id, { motivo: p.motivo, puesto: p.avanzo_puesto, cuando: p.abierto_en ?? '' }]),
  )
}

/**
 * Lo que espera un RQ de otra área (reglas 15 y 17): desde cuándo, cuántos días
 * hábiles lleva, desde qué día se puede seguir sin esperar y si ya se siguió.
 * Lo cuenta la base (`requerimientos_entre_areas`), con los feriados.
 */
export type EsperaDelRequerimiento = {
  regla: ReglaDeMateriales
  modo: ModoDeRegla
  diasDeEspera: number | null
  /** El primer día en que se puede seguir sin esperar (YYYY-MM-DD); nada si la regla frena. */
  sigueEl: string | null
  /** Si hoy deja seguir con un motivo. */
  puedeSeguir: boolean
  /** Si alguien ya siguió sin esperar y el área todavía no da su paso. */
  siguio: boolean
}

/**
 * Las esperas de esos RQ, por RQ. `null` si no se pudieron leer: la pantalla
 * sigue como antes, sin ofrecer seguir, y la base frena igual.
 */
export async function esperasDeRequerimientos(ids: string[]): Promise<Map<string, EsperaDelRequerimiento[]> | null> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('requerimientos_entre_areas', { p_ids: ids.slice(0, 1000) })
  if (error) {
    console.error(`No se pudo leer qué espera cada requerimiento de otra área: ${error.message}`)
    return null
  }
  const esperas = new Map<string, EsperaDelRequerimiento[]>()
  for (const f of data ?? []) {
    if (!f.requerimiento || !f.regla) continue
    const lista = esperas.get(f.requerimiento) ?? []
    lista.push({
      regla: f.regla as ReglaDeMateriales,
      modo: (f.modo as ModoDeRegla | null) ?? 'FRENA',
      diasDeEspera: f.dias_de_espera,
      sigueEl: f.sigue_el,
      puedeSeguir: Boolean(f.puede_seguir),
      siguio: Boolean(f.siguio),
    })
    esperas.set(f.requerimiento, lista)
  }
  return esperas
}

/**
 * Si quien compra puede usar hoy un material con la unidad por confirmar
 * (regla 20): con la regla avisando, el catálogo para comprar los trae.
 */
export async function compraConUnidadPorConfirmar(): Promise<boolean> {
  const reglas = await reglasDeMateriales()
  return reglas !== null && reglas[REGLAS_DE_MATERIALES.unidadPorConfirmar].modo !== 'FRENA'
}

/** Lo que una OC compra sin la revisión de stock de Almacén (regla 17). */
export interface CompraSinRevision {
  /** Los RQ que Almacén todavía no revisa: «RQ-0001-2026». */
  porRevisar: string[]
  /** Los que Almacén revisó después de la compra, con lo que tenía de esta orden (vacío si no tenía nada). */
  revisadosTarde: { requerimiento: string; tenia: string | null }[]
  /**
   * Los que ya están listos en almacén o entregados con la orden todavía por
   * aprobar: la orden puede sobrar. Si Almacén revisó tarde, con lo que tenía.
   */
  yaListos: { requerimiento: string; entregado: boolean; revisado: boolean; tenia: string | null }[]
}

/**
 * Las OC que compran un RQ sin la revisión de stock de Almacén (regla 17):
 * Gerencia las ve marcadas, y si Almacén lo revisó después, qué tenía, para
 * aprobar sabiéndolo. `null` si no se pudo leer: la pantalla lo dice.
 */
export async function comprasSinRevisionDeStock(ids: string[]): Promise<Map<string, CompraSinRevision> | null> {
  if (ids.length === 0) return new Map()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_sin_revision_de_stock', { p_compras: ids.slice(0, 500) })
  if (error) {
    console.error(`No se pudo leer qué compras van sin la revisión de stock: ${error.message}`)
    return null
  }
  const porCompra = new Map<string, CompraSinRevision>()
  for (const f of data ?? []) {
    if (!f.compra || !f.requerimiento) continue
    const una = porCompra.get(f.compra) ?? { porRevisar: [], revisadosTarde: [], yaListos: [] }
    // Primero si ya está listo: revisado o no, la orden puede sobrar.
    if (f.estado === 'LISTO_EN_ALMACEN' || f.estado === 'ENTREGADO')
      una.yaListos.push({
        requerimiento: f.requerimiento,
        entregado: f.estado === 'ENTREGADO',
        revisado: Boolean(f.revisado_tarde),
        tenia: f.tenia,
      })
    else if (f.revisado_tarde) una.revisadosTarde.push({ requerimiento: f.requerimiento, tenia: f.tenia })
    else una.porRevisar.push(f.requerimiento)
    porCompra.set(f.compra, una)
  }
  return porCompra
}

/** Un cambio de modo de una regla, como lo guarda su historial. */
export type CambioDeRegla = {
  id: string
  modo_antes: ModoDeRegla
  dias_antes: number | null
  modo_despues: ModoDeRegla
  dias_despues: number | null
  motivo: string
  /** «Administrador del sistema»; vacío si lo cambió una entrega del sistema (una migración). */
  puesto: string | null
  cuando: string
}

/** Una regla entre áreas, con lo que se aprobó en el plan y su historial. */
export type ReglaALaVista = {
  codigo: string
  numero: number
  grupo: string
  nombre: string
  espera: string
  debe: string
  que_dice: string
  modo: ModoDeRegla
  dias_de_espera: number | null
  modo_aprobado: ModoDeRegla
  dias_aprobados: number | null
  que_pasara: string
  entrega: number | null
  gobernada: boolean
  cambios: CambioDeRegla[]
}

/**
 * Las reglas entre áreas con su historial, para la pantalla que las muestra
 * (entrega 7). Las reglas las lee toda cuenta activa; su historial, quien
 * administra el sistema o consulta «Entre áreas» (`entre_areas.ver`): la
 * pantalla exige eso mismo. Si el historial no se pudo leer, lanza: una regla
 * sin cambios a la vista diría que nunca cambió.
 */
export async function reglasALaVista(): Promise<ReglaALaVista[]> {
  const supabase = await createClient()
  const [reglas, cambios] = await Promise.all([
    supabase
      .from('reglas_entre_areas')
      .select(
        'codigo, numero, grupo, nombre, espera, debe, que_dice, modo, dias_de_espera, modo_aprobado, dias_aprobados, que_pasara, entrega, gobernada',
      )
      .order('numero'),
    supabase
      .from('reglas_entre_areas_cambios')
      .select('id, regla_codigo, modo_antes, dias_antes, modo_despues, dias_despues, motivo, cambiado_puesto, cambiado_en')
      .order('cambiado_en', { ascending: false }),
  ])
  if (reglas.error) throw new Error(`No se pudieron leer las reglas entre áreas: ${reglas.error.message}`)
  if (cambios.error) throw new Error(`No se pudo leer el historial de las reglas entre áreas: ${cambios.error.message}`)

  const porRegla = new Map<string, CambioDeRegla[]>()
  for (const c of cambios.data ?? []) {
    const lista = porRegla.get(c.regla_codigo) ?? []
    lista.push({
      id: c.id,
      modo_antes: c.modo_antes as ModoDeRegla,
      dias_antes: c.dias_antes,
      modo_despues: c.modo_despues as ModoDeRegla,
      dias_despues: c.dias_despues,
      motivo: c.motivo,
      puesto: c.cambiado_puesto,
      cuando: c.cambiado_en,
    })
    porRegla.set(c.regla_codigo, lista)
  }
  return (reglas.data ?? []).map((r) => ({
    ...r,
    modo: r.modo as ModoDeRegla,
    modo_aprobado: r.modo_aprobado as ModoDeRegla,
    cambios: porRegla.get(r.codigo) ?? [],
  }))
}

/**
 * Solo el modo de hoy de cada regla, para la tarjeta de Configuración: sin el
 * historial, que esa tarjeta no muestra. Si no se pudo leer, `null`: la
 * tarjeta lo dice y el resto de Configuración se ve igual.
 */
export async function modosDeLasReglas(): Promise<ModoDeRegla[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('reglas_entre_areas').select('modo')
  if (error) return null
  return (data ?? []).map((r) => r.modo as ModoDeRegla)
}
