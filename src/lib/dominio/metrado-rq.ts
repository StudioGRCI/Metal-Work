import type { Tono } from '@/components/ui/etiqueta-estado'
import { cantidad as cifra } from '@/lib/format'

/**
 * Cómo está un insumo de RQ frente al metrado de Diseño (migración
 * 20261120400000, `metrado_de_requerimientos`). En regla: NO_APLICA,
 * EN_METRADO, AUTORIZADO y REVISADO. Los otros frenan la revisión de Almacén, la OC y la
 * salida hasta que quien pidió lo sustente y Requerimientos lo autorice (el
 * visto pasó de Diseño a Requerimientos con la migración 20261203400000; el
 * metrado lo sigue cargando Diseño).
 */
export type EstadoMetrado = 'NO_APLICA' | 'EN_METRADO' | 'SIN_SUSTENTO' | 'POR_AUTORIZAR' | 'AUTORIZADO' | 'RECHAZADO' | 'REVISADO'

export const ESTADO_METRADO: Record<EstadoMetrado, { etiqueta: string; tono: Tono; descripcion: string }> = {
  NO_APLICA: {
    etiqueta: 'Sin metrado',
    tono: 'neutro',
    descripcion:
      'No se mide contra el metrado: Diseño todavía no cargó el metrado del código (o se pidió antes de cargarlo), no es de una unidad, es consumible o EPP, o el RQ es de antes de la regla.',
  },
  EN_METRADO: { etiqueta: 'En el metrado', tono: 'exito', descripcion: 'Lo pedido, con lo que ya pidieron otros RQ del código, entra en el metrado de Diseño.' },
  SIN_SUSTENTO: { etiqueta: 'Se pasa del metrado', tono: 'peligro', descripcion: 'Pide más de lo que dice el metrado de Diseño, o algo que no está en él: falta el sustento de quien lo pidió.' },
  POR_AUTORIZAR: { etiqueta: 'Espera el visto de Requerimientos', tono: 'aviso', descripcion: 'Ya tiene su sustento: Requerimientos lo autoriza o no.' },
  AUTORIZADO: { etiqueta: 'Autorizado por Requerimientos', tono: 'exito', descripcion: 'Se pasa del metrado, pero Requerimientos lo autorizó con su sustento.' },
  RECHAZADO: { etiqueta: 'Requerimientos no lo autorizó', tono: 'peligro', descripcion: 'Requerimientos no lo autorizó: corrige la cantidad o sustenta otra vez.' },
  REVISADO: {
    etiqueta: 'Revisado con el metrado de antes',
    tono: 'neutro',
    descripcion: 'Almacén lo revisó cuando estaba en regla; el metrado cambió después y eso ya no lo frena.',
  },
}

/** El insumo frena el RQ: Almacén no lo revisa, Logística no lo compra y no sale del almacén. */
export const frenaElRq = (estado: EstadoMetrado | undefined) =>
  estado === 'SIN_SUSTENTO' || estado === 'POR_AUTORIZAR' || estado === 'RECHAZADO'

/** Quien pidió puede escribir (o reescribir) su sustento. */
export const pideSustento = (estado: EstadoMetrado | undefined) => estado === 'SIN_SUSTENTO' || estado === 'POR_AUTORIZAR' || estado === 'RECHAZADO'

/** Lo que hace falta del metrado para explicar un insumo; lo trae `metrado_de_requerimientos`. */
type MetradoParaExplicar = { metrado: number | null; pedido_antes: number; exceso: number; planos: string | null }

/**
 * La cuenta del insumo contra el metrado, en una frase: cuánto metró Diseño
 * para el código, cuánto ya pidieron los RQ anteriores y cuánto se pasa.
 */
export function cuentaDelMetrado(m: MetradoParaExplicar, unidad: string): string {
  const u = unidad ? ` ${unidad}` : ''
  if (m.metrado === null) return 'No está en el metrado de Diseño de este código.'
  const antes = m.pedido_antes > 0 ? `; los RQ anteriores ya pidieron ${cifra(m.pedido_antes)}${u}` : ''
  const planos = m.planos ? ` (${m.planos})` : ''
  const pasa = m.exceso > 0 ? `: se pasa ${cifra(m.exceso)}${u}` : ''
  return `Diseño metró ${cifra(m.metrado)}${u}${planos}${antes}${pasa}.`
}

export type DecisionDelMetrado = 'AUTORIZADO' | 'RECHAZADO'

/**
 * Lo que Requerimientos decidió de un insumo, y la hora del sustento que tenía delante.
 * Cambiar la cantidad obliga a sustentar otra vez: con otra hora, lo decidido no es lo
 * que se está mirando.
 */
export type InsumoDecidido = { decision: DecisionDelMetrado; sustentado: string }

/** Lo decidido de cada insumo de un RQ, en un texto que se compara: «1:AUTORIZADO:2026-12-23T15:20:00+00:00». */
export const textoDeDecisiones = (decisiones: Iterable<readonly [number, InsumoDecidido]>) =>
  [...decisiones]
    .sort(([a], [b]) => a - b)
    .map(([item, { decision, sustentado }]) => `${item}:${decision}:${sustentado}`)
    .join(' ')

/** De vuelta de `textoDeDecisiones`: lo decidido, por el número del insumo. La hora trae sus propios «:». */
export const leerDecisiones = (texto: string | null) =>
  new Map(
    (texto ?? '')
      .split(' ')
      .filter(Boolean)
      .map((d) => d.split(':'))
      .map(([item, decision, ...hora]): [number, InsumoDecidido] => [
        Number(item),
        { decision: decision as DecisionDelMetrado, sustentado: hora.join(':') },
      ]),
  )

/** «1», «1 y 2», «1, 2 y 3», en orden aunque lleguen de otra forma. */
export function listaDeItems(items: number[]) {
  const enOrden = [...items].sort((a, b) => a - b)
  return enOrden.length <= 1 ? enOrden.join('') : `${enOrden.slice(0, -1).join(', ')} y ${enOrden.at(-1)}`
}

/**
 * Por qué un RQ por atender todavía no le toca a Almacén: le falta el sustento
 * a algún insumo que se pasa del metrado (o no se autorizó), o ya está
 * sustentado y espera el visto de Requerimientos.
 */
export type FrenoDelRq = 'SUSTENTO' | 'VISTO'

export const FRENO_DEL_RQ: Record<FrenoDelRq, { etiqueta: string; tono: Tono; etapa: string }> = {
  SUSTENTO: { etiqueta: 'Falta el sustento', tono: 'peligro', etapa: 'Quien pidió sustenta lo que se pasa del metrado' },
  VISTO: { etiqueta: 'Espera a Requerimientos', tono: 'aviso', etapa: 'Requerimientos revisa lo que se pasa del metrado' },
}

/** Los insumos del RQ que frenan su revisión, y por qué; `null` si no frena nada. */
export function frenoDelRq(
  rq: { estado: string; lineas: { id: string; item: number }[] },
  metrado: Map<string, { estado: EstadoMetrado }>,
): { freno: FrenoDelRq; items: number[]; sinSustento: number[]; enVisto: number[] } | null {
  if (rq.estado !== 'POR_ATENDER') return null
  const frenados = rq.lineas.filter((l) => frenaElRq(metrado.get(l.id)?.estado))
  if (frenados.length === 0) return null
  const enVisto = frenados.filter((l) => metrado.get(l.id)?.estado === 'POR_AUTORIZAR').map((l) => l.item)
  const sinSustento = frenados.filter((l) => metrado.get(l.id)?.estado !== 'POR_AUTORIZAR').map((l) => l.item)
  return { freno: sinSustento.length === 0 ? 'VISTO' : 'SUSTENTO', items: frenados.map((l) => l.item), sinSustento, enVisto }
}

/**
 * Qué falta en un RQ frenado, nombrando aparte los insumos sin sustento y los
 * que ya esperan el visto: en un RQ mixto, «los insumos 1 y 2 esperan el sustento»
 * pedía otra vez el que ya estaba enviado.
 */
export function queFaltaDelFreno(f: { sinSustento: number[]; enVisto: number[] }): string {
  const sin =
    f.sinSustento.length === 1
      ? `Al insumo ${listaDeItems(f.sinSustento)} le falta el sustento`
      : `A los insumos ${listaDeItems(f.sinSustento)} les falta el sustento`
  const conVisto =
    f.enVisto.length === 1
      ? `el insumo ${listaDeItems(f.enVisto)} ya espera el visto de Requerimientos`
      : `los insumos ${listaDeItems(f.enVisto)} ya esperan el visto de Requerimientos`
  if (f.enVisto.length === 0) return sin
  if (f.sinSustento.length === 0)
    return `Requerimientos tiene el sustento ${f.enVisto.length === 1 ? 'del insumo' : 'de los insumos'} ${listaDeItems(f.enVisto)} y falta su visto`
  return `${sin}; ${conVisto}`
}

/**
 * El RQ que pidió un área y pasó (o espera pasar) por la validación de
 * Requerimientos, y no el que registró el propio puesto de Requerimientos. Su
 * sustento lo escribe quien lo pidió; a quien da el visto le toca autorizarlo.
 */
export function pedidoPorUnArea(rq: { estado: string; validado_en: string | null }): boolean {
  return rq.estado === 'PEDIDO' || rq.validado_en !== null
}

/**
 * El RQ todavía abierto con algún insumo que se pasa del metrado sin sustento,
 * o que no se autorizó: espera que quien lo registró escriba por qué.
 */
export function esperaSuSustento(
  rq: { estado: string; lineas: { id: string }[] },
  metrado: Map<string, { estado: EstadoMetrado }>,
): boolean {
  if (rq.estado === 'ENTREGADO' || rq.estado === 'ANULADO') return false
  return rq.lineas.some((l) => {
    const e = metrado.get(l.id)?.estado
    return e === 'SIN_SUSTENTO' || e === 'RECHAZADO'
  })
}
