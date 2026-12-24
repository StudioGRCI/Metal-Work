import 'server-only'
import { cache } from 'react'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import {
  REGLAS_DE_LA_OT,
  TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO,
  elEstadoSaleDeLoRegistrado,
  reglasDeLaOtDesde,
  type ComoTerminaLaOt,
  type ReglasDeLaOt,
} from '@/lib/dominio/estado-de-la-ot'
import { createClient } from '@/lib/supabase/server'

/**
 * En qué modo está hoy cada una de las tres reglas entre áreas de la OT (la 7,
 * la 8 y la 33). Las lee cualquier cuenta activa (`ver_reglas_entre_areas`).
 *
 * Si no se pudieron leer, `null`, y se anota en el registro del servidor: la
 * pantalla sigue, y sin las reglas no promete que la OT avanza sola.
 */
export const reglasDeLaOt = cache(async (): Promise<ReglasDeLaOt | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reglas_entre_areas')
    .select('codigo, modo')
    .in('codigo', Object.values(REGLAS_DE_LA_OT))
  if (error) {
    console.error(`No se pudieron leer las reglas entre áreas de la OT: ${error.message}`)
    return null
  }
  return reglasDeLaOtDesde(data ?? [])
})

/**
 * Si la OT ya tiene su acta de conformidad vigente: la anulada no cuenta. La
 * ve todo el que abre la OT (`ver_ot_entregas` pide `ordenes.ver`, lo mismo que
 * su pantalla). `null` si no se pudo leer: entonces no se dice que falta.
 */
export const laOtTieneActa = cache(async (ordenId: string): Promise<boolean | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.from('ot_entregas').select('id').eq('orden_id', ordenId).is('anulada_en', null).limit(1)
  if (error) {
    console.error(`No se pudo leer si la OT tiene acta de conformidad: ${error.message}`)
    return null
  }
  return (data ?? []).length > 0
})

/**
 * Si Tesorería ya liberó la salida de la OT: sin eso el acta de conformidad no
 * entra. La ve todo el que ve la orden (`ver_liberaciones` pide
 * `puede_ver_orden`). `null` si no se pudo leer: entonces no se dice que falta.
 */
export const laOtEstaLiberada = cache(async (ordenId: string): Promise<boolean | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.from('liberaciones_tesoreria').select('id').eq('orden_id', ordenId).limit(1)
  if (error) {
    console.error(`No se pudo leer si Tesorería liberó la salida de la OT: ${error.message}`)
    return null
  }
  return (data ?? []).length > 0
})

/**
 * Cómo termina la OT que va por el código de su unidad: si tiene etapas, qué
 * falta cerrar, y si la dio por terminada Administración (`ot_como_termina`,
 * migración 20270101100000). La ve quien ve la orden. `null` en las demás OT.
 * `SIN_LEER` si no se pudo leer: entonces la cabecera dice la regla y que no se
 * sabe qué falta, porque callado parecería que la OT no espera a nadie.
 */
export const comoTerminaLaOt = cache(async (ordenId: string): Promise<ComoTerminaLaOt | 'SIN_LEER' | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ot_como_termina', { p_orden: ordenId })
  // Mientras producción no tenga la migración rige la regla de antes, y la cabecera dice esa.
  if (error?.code === 'PGRST202' || error?.code === '42883') return null
  if (error) {
    console.error(`No se pudo leer cómo termina la OT: ${error.message}`)
    return 'SIN_LEER'
  }
  const f = data?.[0]
  if (!f?.codigo) return null
  return {
    codigo: f.codigo,
    conEtapas: Boolean(f.con_etapas),
    avance: f.avance ?? 0,
    falta: f.falta,
    porAdministracion: f.terminada_en
      ? { en: f.terminada_en, puesto: f.terminada_por_puesto, avance: f.terminada_avance ?? 0, nota: f.terminada_nota }
      : null,
  }
})

/** Lo que la cabecera de la OT necesita, además de la orden, para decir cómo avanza. */
export type ComoAvanzaLaOt = {
  reglas: ReglasDeLaOt | null
  /** `false`: no tiene acta. `null`: no se pudo leer. */
  tieneActa: boolean | null
  /** `false`: Tesorería todavía no libera su salida, y sin eso el acta no entra. `null`: no se pudo leer. */
  liberada: boolean | null
  /** Cómo termina la que va por su código. `null`: no va por un código, o no se pudo leer (`terminoSinLeer`). */
  termino: ComoTerminaLaOt | null
  terminoSinLeer: boolean
}

/**
 * Las reglas, el acta, la liberación de Tesorería y cómo termina, juntas y a la
 * vez, para pedirlas con la orden: la cabecera es la misma en todas las pestañas
 * y en Planos. La liberación hace falta para decir, en la OT entregada sin acta,
 * qué paso va primero.
 */
export async function comoAvanzaLaOt(ordenId: string): Promise<ComoAvanzaLaOt> {
  const [reglas, tieneActa, liberada, termino] = await Promise.all([
    reglasDeLaOt(),
    laOtTieneActa(ordenId),
    laOtEstaLiberada(ordenId),
    comoTerminaLaOt(ordenId),
  ])
  return {
    reglas,
    tieneActa,
    liberada,
    termino: termino === 'SIN_LEER' ? null : termino,
    terminoSinLeer: termino === 'SIN_LEER',
  }
}

/** Una OT que espera su acta de conformidad. */
export type OtQueEsperaElActa = {
  id: string
  /** `TERMINADA`: con el acta queda entregada. `ENTREGADA`: el vehículo ya salió de la planta y el acta la respalda. */
  estado: 'TERMINADA' | 'ENTREGADA'
  /** Tesorería ya la liberó: sin eso el acta no entra. */
  liberada: boolean
}

/**
 * Las OT que esperan su acta de conformidad, de la más reciente a la más
 * antigua: las terminadas y, desde la entrega 2 del plan de áreas
 * independientes, las entregadas que todavía no la tienen, porque las entregó
 * la salida del vehículo, sin esperar el acta. Son las de los pendientes «espera
 * la liberación de Tesorería» y «espera el acta de entrega», y las del filtro
 * «Falta el acta» de la lista de órdenes.
 *
 * La garantía y el mantenimiento no entran mientras la regla 7 esté quitada: su
 * OT solo cambia de estado y no se le pide la liberación, ni el acta, ni la
 * factura (`TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO`; la base tampoco manda esos
 * avisos). Con la regla otra vez en «Frena» entran, como antes.
 *
 * De las entregadas se miran solo las que la base no dejó marcadas «con acta»
 * (`estado_segun`), que son pocas, y el acta se confirma en su tabla: la marca
 * puede quedar atrasada con el candado del estado puesto otra vez.
 *
 * Lee con el RLS de quien mira. El acta se lee con `ordenes.ver`
 * (`ver_ot_entregas`): quien la llama tiene que tenerlo, o toda entregada le
 * saldría sin acta. El globo del menú las cuenta con la misma regla en la base
 * (`ordenes_por_cerrar` de `cuentas_de_mi_puesto`): si cambia una, cambia la otra.
 */
export const ordenesQueEsperanElActa = cache(async (): Promise<OtQueEsperaElActa[]> => {
  const supabase = await createClient()
  const fueraDelCircuito = elEstadoSaleDeLoRegistrado(await reglasDeLaOt())
  const { data: ordenes, error } = await todasLasFilas(
    () => {
      const consulta = supabase
        .from('ordenes_trabajo')
        .select('id, estado')
        .in('estado', ['TERMINADA', 'ENTREGADA'])
        .or('estado.eq.TERMINADA,estado_segun.is.null,estado_segun.neq.ACTA')
      // `tipo_trabajo` nunca es nulo: el «no está en» no deja fuera a ninguna otra.
      return fueraDelCircuito ? consulta.not('tipo_trabajo', 'in', `(${TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO.join(',')})`) : consulta
    },
    // En el orden de la lista de órdenes: la más reciente primero.
    ['fecha_registro.desc', 'numero.desc', 'id'],
  )
  if (error) throw new Error('No se pudieron leer las órdenes que esperan su acta.')
  if (ordenes.length === 0) return []

  // De a 200, a la vez: los id van en la dirección de la consulta.
  const ids = ordenes.map((o) => o.id)
  const tandas: string[][] = []
  for (let i = 0; i < ids.length; i += 200) tandas.push(ids.slice(i, i + 200))
  const [liberaciones, actas] = await Promise.all([
    Promise.all(tandas.map((tanda) => supabase.from('liberaciones_tesoreria').select('orden_id').in('orden_id', tanda))),
    Promise.all(tandas.map((tanda) => supabase.from('ot_entregas').select('orden_id').in('orden_id', tanda).is('anulada_en', null))),
  ])
  const liberadas = new Set<string>()
  const conActa = new Set<string>()
  for (const { data, error: e } of liberaciones) {
    if (e) throw new Error('No se pudieron leer las liberaciones de Tesorería.')
    for (const l of data ?? []) liberadas.add(l.orden_id)
  }
  for (const { data, error: e } of actas) {
    if (e) throw new Error('No se pudieron leer las actas de conformidad.')
    for (const a of data ?? []) conActa.add(a.orden_id)
  }

  return ordenes
    .filter((o) => !conActa.has(o.id))
    .map((o) => ({ id: o.id, estado: o.estado === 'ENTREGADA' ? 'ENTREGADA' as const : 'TERMINADA' as const, liberada: liberadas.has(o.id) }))
})
