import 'server-only'

import { cache } from 'react'

import { codigoDeDiseno, type CodigoDeDiseno } from '@/lib/datos/diseno-codigos'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import type { OrigenDelCambio } from '@/lib/dominio/detraccion'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'

/**
 * Los códigos internos para Gerencia: todo sale de las funciones de la migración
 * 20261014220000, que exigen `codigos_internos.ver` y no devuelven el costo de
 * cada persona. Nada se lee de las tablas: el tareo es solo de RR. HH.
 */

/** Un código en la lista: dónde aparece y su costeo. Su avance sale aparte, en `avances` de `leerListaDeCodigos`. */
export type ResumenCodigo = {
  codigo: string
  requerimientos: number
  compras: number
  salidas: number
  reportes: number
  vehiculos: number
  unidades: number
  ordenes: number
  /** Órdenes de servicio vigentes con el código: aprobadas y por aprobar. */
  servicios: number
  /** Las aprobadas, sin IGV: suman al costo. */
  servicios_pen: number
  servicios_usd: number
  /** Las que esperan a Gerencia: se muestran aparte y no suman. */
  servicios_por_aprobar: number
  servicios_por_aprobar_pen: number
  servicios_por_aprobar_usd: number
  /** Recibos por honorarios vigentes de sus subcontratos de Administración, por su bruto: todos suman al costo. */
  subcontratos: number
  subcontratos_pen: number
  subcontratos_usd: number
  /** Los que esperan el pago de Tesorería: suman igual, y se muestran para saber cuánto falta pagar. */
  subcontratos_por_pagar: number
  subcontratos_por_pagar_pen: number
  subcontratos_por_pagar_usd: number
  /** Los subcontratos de mano de obra de RR. HH. (migración 20261210610000): suman aparte de los de Administración. */
  mano_obra_subcontratada: ManoObraSubcontratada
  /** Lo que las áreas compraron con el código: suma al costo desde que Gerencia lo aprueba, porque no pasa por el almacén. */
  compras_area: ComprasDeAreas
  ultima_actividad: string | null
  ultimo_reporte: string | null
  horas: number
  horas_sin_costo: number
  mano_obra: number
  materiales_pen: number
  materiales_usd: number
  materiales_sin_precio: number
  compras_pen: number
  compras_usd: number
  compras_sin_precio: number
} & CostoCompleto

/**
 * La mano de obra subcontratada de un código (`codigos_internos_mano_obra_subcontratada`,
 * migración 20261210610000): lo pactado de cada subcontrato de mano de obra
 * vigente, o lo facturado si se pasó o si ya terminó. Todo suma al costo; se
 * parte en lo pagado, lo que tiene recibo por pagar y lo que todavía no tiene recibo.
 */
export type ManoObraSubcontratada = {
  subcontratos: number
  recibos: number
  pen: number
  usd: number
  pagado_pen: number
  pagado_usd: number
  por_pagar: number
  por_pagar_pen: number
  por_pagar_usd: number
  por_recibir: number
  por_recibir_pen: number
  por_recibir_usd: number
}

export const SIN_MANO_OBRA_SUBCONTRATADA: ManoObraSubcontratada = {
  subcontratos: 0,
  recibos: 0,
  pen: 0,
  usd: 0,
  pagado_pen: 0,
  pagado_usd: 0,
  por_pagar: 0,
  por_pagar_pen: 0,
  por_pagar_usd: 0,
  por_recibir: 0,
  por_recibir_pen: 0,
  por_recibir_usd: 0,
}

/**
 * Las OC directas de Administración, RR. HH. o Contabilidad con el código, desde
 * que Gerencia las aprueba (`codigos_internos_compras_area`, migración
 * 20270123100000): sin IGV las de factura, enteras las de boleta, menos lo que
 * devolvió el proveedor. Las que esperan a Gerencia van aparte y no suman. Unas y
 * otras están también en `compras`, que es la lista de todas.
 */
export type ComprasDeAreas = {
  compras: number
  pen: number
  usd: number
  /** Cuántas líneas de ajuste llevan: lo devuelto, lo descontado, el IGV de la boleta de una parte. */
  ajustes: number
  /** Cuántas de ellas son en dólares. */
  en_dolares: number
  por_aprobar: number
  por_aprobar_pen: number
  por_aprobar_usd: number
}

export const SIN_COMPRAS_DE_AREAS: ComprasDeAreas = { compras: 0, pen: 0, usd: 0, ajustes: 0, en_dolares: 0, por_aprobar: 0, por_aprobar_pen: 0, por_aprobar_usd: 0 }

/**
 * Lo que el resumen no trae y sale de `codigos_internos_costo` (migración
 * 20261017300000): el recargo que pagó la planilla diaria, los gastos del mes, los
 * egresos de caja, los gastos aprobados en la OT y su merma, el costo total en
 * soles, lo vendido y el cierre.
 */
export type CostoCompleto = {
  /** Lo que la planilla diaria pagó de más por las horas extras y por el domingo o feriado trabajado: es mano de obra. */
  recargo_extras: number
  /** Luz, agua, celulares… de «Gastos del mes», con su tasa o en partes iguales. */
  gastos_mes_pen: number
  gastos_mes_usd: number
  /** Los egresos que Tesorería escribió a mano en la caja diaria con el código. */
  caja_pen: number
  caja_usd: number
  egresos_caja: number
  /** Los trámites, comisiones y viáticos que Administración aprobó en la OT del código. */
  gastos_ot_pen: number
  gastos_ot_usd: number
  /** La merma que Diseño evaluó en la OT, sobre los materiales del código. */
  merma_pen: number
  merma_usd: number
  /** Todo lo que suma, en soles: los dólares al cambio de venta del día de cada línea; la OS, con el monto en soles que guarda. */
  costo_pen: number
  /** Los dólares de las líneas sin tipo de cambio cargado: no suman hasta que Contabilidad lo registre. */
  usd_sin_cambio: number
  lineas_sin_cambio: number
  /** Los dólares de las partes que sí pasaron a soles, y en cuánto: con eso las partes cuadran con el total. */
  usd_al_cambio: number
  usd_en_soles: number
  /** La fecha del acta de entrega de su OT, si el taller la registró. */
  entregada_el: string | null
  /** Para quien ve el precio de venta y si el código tiene cotización aprobada; si no, `null`. */
  venta: VentaDelCodigo | null
  cierre: CierreDelCodigo | null
}

export type SemaforoCosto = 'EN_RANGO' | 'AJUSTADO' | 'EXCEDIDO'

/** La cotización aprobada del código y lo que queda entre ella y el costo. */
export type VentaDelCodigo = {
  cotizaciones: number
  /** «PEN», «USD» o «PEN+USD» si hay cotizaciones en las dos monedas. */
  moneda: string
  precio_pen: number
  precio_usd: number
  /** Cotizaciones a las que Ventas no les confirmó si el monto incluye IGV. */
  sin_igv: number
  /** Cotizaciones en dólares sin tipo de cambio del día en que se aprobaron. */
  sin_cambio: number
  /** El precio sin IGV en soles; `null` si falta el IGV o el cambio de alguna. */
  precio_neto_pen: number | null
  margen_pen: number | null
  margen_pct: number | null
  /** El que Gerencia fijó a mano en la OT o, si no, el precio sin IGV menos la utilidad estándar del 15 % de la hoja RESUMEN. */
  presupuesto_pen: number | null
  presupuesto_fijado: boolean
  consumido_pct: number | null
  semaforo: SemaforoCosto | null
}

/** El costeo cerrado: lo que valía al entregar la unidad. */
export type CierreDelCodigo = {
  cerrado_en: string
  cerrado_por: string | null
  costo_pen: number
  margen_pen: number | null
  margen_pct: number | null
}

/** Una fila de lo que devuelve una función de la base. */
type Fila<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Returns'] extends (infer R)[] ? R : never

const n = (v: number | null | undefined) => Number(v ?? 0)
const nulo = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v))

/** Sin costo de la base: un código que solo tiene Diseño, o que la base todavía no costeó. */
export const SIN_COSTO_COMPLETO: CostoCompleto = {
  recargo_extras: 0,
  gastos_mes_pen: 0,
  gastos_mes_usd: 0,
  caja_pen: 0,
  caja_usd: 0,
  egresos_caja: 0,
  gastos_ot_pen: 0,
  gastos_ot_usd: 0,
  merma_pen: 0,
  merma_usd: 0,
  costo_pen: 0,
  usd_sin_cambio: 0,
  lineas_sin_cambio: 0,
  usd_al_cambio: 0,
  usd_en_soles: 0,
  entregada_el: null,
  venta: null,
  cierre: null,
}

/**
 * El costo completo de cada código, por código, de lo que devuelve
 * `codigos_internos_costo`: el precio y el margen llegan solo a quien ve el
 * precio de venta.
 */
function mapaDeCosto(filas: Fila<'codigos_internos_costo'>[]): Map<string, CostoCompleto> {
  return new Map(
    filas.flatMap((f) => {
      if (!f.codigo) return []
      const semaforo = f.semaforo === 'EN_RANGO' || f.semaforo === 'AJUSTADO' || f.semaforo === 'EXCEDIDO' ? f.semaforo : null
      const costo: CostoCompleto = {
        recargo_extras: n(f.recargo_extras),
        gastos_mes_pen: n(f.gastos_mes_pen),
        gastos_mes_usd: n(f.gastos_mes_usd),
        caja_pen: n(f.caja_pen),
        caja_usd: n(f.caja_usd),
        egresos_caja: n(f.egresos_caja),
        gastos_ot_pen: n(f.gastos_ot_pen),
        gastos_ot_usd: n(f.gastos_ot_usd),
        merma_pen: n(f.merma_pen),
        merma_usd: n(f.merma_usd),
        costo_pen: n(f.costo_pen),
        usd_sin_cambio: n(f.usd_sin_cambio),
        lineas_sin_cambio: n(f.lineas_sin_cambio),
        usd_al_cambio: n(f.usd_al_cambio),
        usd_en_soles: n(f.usd_en_soles),
        entregada_el: f.entregada_el,
        venta:
          f.cotizaciones && f.cotizaciones > 0
            ? {
                cotizaciones: n(f.cotizaciones),
                moneda: f.moneda_venta ?? 'PEN',
                precio_pen: n(f.precio_venta_pen),
                precio_usd: n(f.precio_venta_usd),
                sin_igv: n(f.venta_sin_igv_confirmado),
                sin_cambio: n(f.venta_sin_cambio),
                precio_neto_pen: nulo(f.precio_neto_pen),
                margen_pen: nulo(f.margen_pen),
                margen_pct: nulo(f.margen_pct),
                presupuesto_pen: nulo(f.presupuesto_pen),
                presupuesto_fijado: f.presupuesto_fijado === true,
                consumido_pct: nulo(f.consumido_pct),
                semaforo,
              }
            : null,
        cierre:
          f.cierre_id && f.cerrado_en
            ? {
                cerrado_en: f.cerrado_en,
                cerrado_por: f.cerrado_por,
                costo_pen: n(f.costo_cerrado_pen),
                margen_pen: nulo(f.margen_cerrado_pen),
                margen_pct: nulo(f.margen_cerrado_pct),
              }
            : null,
      }
      return [[f.codigo, costo] as const]
    }),
  )
}

/** Lo que la pantalla de Códigos internos lee de una vez. */
export type ListaDeCodigos = {
  /** Del que tuvo movimiento más reciente al más viejo. */
  codigos: ResumenCodigo[]
  diseno: CodigoDeDiseno[]
  avances: Map<string, AvanceDeCodigo>
}

/**
 * La lista, lo que Diseño lleva en cada código y su avance, en una sola lectura
 * (`codigos_internos_lista`, migración 20261021100000). Eran seis lecturas a la
 * vez, cada una en su conexión, y en producción se cortaban por tiempo al
 * arrancar todas en frío. Una por pedido: el Dashboard la pide desde varias tarjetas.
 */
export const leerListaDeCodigos = cache(async (): Promise<ListaDeCodigos> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigos_internos_lista')
  if (error) throw new Error(`No se pudieron leer los códigos internos: ${error.message}`)
  const lista = (data ?? {}) as Partial<Record<keyof FilasDeLaLista, unknown>>
  // Una parte que no llega no es una lista vacía: la pantalla diría «sin costo» sin serlo.
  const filas = <K extends keyof FilasDeLaLista>(clave: K) => {
    const parte = lista[clave]
    if (!Array.isArray(parte)) throw new Error(`No se pudieron leer los códigos internos: falta «${clave}» en la respuesta.`)
    return parte as FilasDeLaLista[K]
  }
  return {
    codigos: armarLista(
      filas('resumen'),
      filas('servicios'),
      filas('subcontratos'),
      manoObraSubcontratada(filas('mano_obra_subcontratada')),
      new Map(
        filas('compras_area').flatMap((a) =>
          a.codigo
            ? [
                [
                  a.codigo,
                  {
                    compras: n(a.compras),
                    pen: n(a.pen),
                    usd: n(a.usd),
                    ajustes: n(a.ajustes),
                    en_dolares: n(a.en_dolares),
                    por_aprobar: n(a.por_aprobar),
                    por_aprobar_pen: n(a.por_aprobar_pen),
                    por_aprobar_usd: n(a.por_aprobar_usd),
                  },
                ] as const,
              ]
            : [],
        ),
      ),
      mapaDeCosto(filas('costo')),
    ),
    diseno: filas('diseno').flatMap(codigoDeDiseno),
    avances: mapaDeAvance(filas('avance')),
  }
})

type FilasDeLaLista = {
  resumen: Fila<'codigos_internos_resumen'>[]
  servicios: Fila<'codigos_internos_servicios'>[]
  subcontratos: Fila<'codigos_internos_subcontratos'>[]
  mano_obra_subcontratada: Fila<'codigos_internos_mano_obra_subcontratada'>[]
  compras_area: Fila<'codigos_internos_compras_area'>[]
  costo: Fila<'codigos_internos_costo'>[]
  avance: Fila<'codigos_internos_avance'>[]
  diseno: Fila<'codigos_internos_de_diseno'>[]
}

/**
 * La mano de obra subcontratada de cada código (migración 20261210610000, que va
 * a producción antes que esta pantalla). Si no llega, la lista se cae como con
 * las demás partes: decir «Ningún subcontrato de mano de obra» sería mentir.
 */
function manoObraSubcontratada(parte: FilasDeLaLista['mano_obra_subcontratada']): Map<string, ManoObraSubcontratada> {
  return new Map(
    parte.flatMap((m) =>
      m.codigo
        ? [
            [
              m.codigo,
              {
                subcontratos: n(m.subcontratos),
                recibos: n(m.recibos),
                pen: n(m.pen),
                usd: n(m.usd),
                pagado_pen: n(m.pagado_pen),
                pagado_usd: n(m.pagado_usd),
                por_pagar: n(m.por_pagar),
                por_pagar_pen: n(m.por_pagar_pen),
                por_pagar_usd: n(m.por_pagar_usd),
                por_recibir: n(m.por_recibir),
                por_recibir_pen: n(m.por_recibir_pen),
                por_recibir_usd: n(m.por_recibir_usd),
              },
            ] as const,
          ]
        : [],
    ),
  )
}

/**
 * El resumen de la base no trae las órdenes de servicio, los subcontratos ni el
 * costo completo (cambiarle las columnas exige borrarlo): salen de su propia
 * función, con las mismas líneas que el costeo de cada código.
 */
function armarLista(
  resumen: Fila<'codigos_internos_resumen'>[],
  porServicio: Fila<'codigos_internos_servicios'>[],
  porSubcontrato: Fila<'codigos_internos_subcontratos'>[],
  manoObraSub: Map<string, ManoObraSubcontratada>,
  comprasDeAreas: Map<string, ComprasDeAreas>,
  completo: Map<string, CostoCompleto>,
): ResumenCodigo[] {
  const servicios = new Map(porServicio.flatMap((s) => (s.codigo ? [[s.codigo, s] as const] : [])))
  const subcontratos = new Map(porSubcontrato.flatMap((s) => (s.codigo ? [[s.codigo, s] as const] : [])))
  const filas = resumen.flatMap((f): ResumenCodigo[] => {
    const s = f.codigo ? servicios.get(f.codigo) : undefined
    const sc = f.codigo ? subcontratos.get(f.codigo) : undefined
    return f.codigo
      ? [
          {
            codigo: f.codigo,
            requerimientos: n(f.requerimientos),
            compras: n(f.compras),
            salidas: n(f.salidas),
            reportes: n(f.reportes),
            vehiculos: n(f.vehiculos),
            unidades: n(f.unidades),
            ordenes: n(f.ordenes),
            servicios: n(s?.servicios) + n(s?.por_aprobar),
            servicios_pen: n(s?.servicios_pen),
            servicios_usd: n(s?.servicios_usd),
            servicios_por_aprobar: n(s?.por_aprobar),
            servicios_por_aprobar_pen: n(s?.por_aprobar_pen),
            servicios_por_aprobar_usd: n(s?.por_aprobar_usd),
            subcontratos: n(sc?.recibos),
            subcontratos_pen: n(sc?.subcontratos_pen),
            subcontratos_usd: n(sc?.subcontratos_usd),
            subcontratos_por_pagar: n(sc?.por_pagar),
            subcontratos_por_pagar_pen: n(sc?.por_pagar_pen),
            subcontratos_por_pagar_usd: n(sc?.por_pagar_usd),
            mano_obra_subcontratada: manoObraSub.get(f.codigo) ?? SIN_MANO_OBRA_SUBCONTRATADA,
            compras_area: comprasDeAreas.get(f.codigo) ?? SIN_COMPRAS_DE_AREAS,
            ultima_actividad: f.ultima_actividad,
            ultimo_reporte: f.ultimo_reporte,
            horas: n(f.horas),
            horas_sin_costo: n(f.horas_sin_costo),
            mano_obra: n(f.mano_obra),
            materiales_pen: n(f.materiales_pen),
            materiales_usd: n(f.materiales_usd),
            materiales_sin_precio: n(f.materiales_sin_precio),
            compras_pen: n(f.compras_pen),
            compras_usd: n(f.compras_usd),
            compras_sin_precio: n(f.compras_sin_precio),
            ...(completo.get(f.codigo) ?? SIN_COSTO_COMPLETO),
          },
        ]
      : []
  })
  // Un código que solo está en la caja o en un gasto de la OT también cuesta, y
  // casi siempre es uno mal escrito: tiene que verse para que salte su parecido.
  const conocidos = new Set(filas.map((c) => c.codigo))
  const sueltos = [...completo.entries()]
    .filter(([codigo, k]) => !conocidos.has(codigo) && (k.costo_pen > 0 || k.usd_sin_cambio > 0))
    .map(([codigo, k]) => resumenVacio(codigo, null, k))
  return [...filas, ...sueltos]
}

/**
 * El porcentaje de avance de un código (migraciones 20261016300000 y
 * 20261020100000). Lo que Diseño repartió en planos cuenta plano por plano (su
 * porcentaje por su avance) y la fuente es PLANOS; el resto, el promedio de sus
 * etapas de Diseño, donde la terminada vale 100 y la que no, el promedio de las
 * actividades que su área reporta. Sin etapas, el promedio del último avance
 * de cada actividad del reporte diario. El código que no tiene nada de eso no
 * viene: va en 0 %. PLANTA no viene nunca.
 */
export type AvanceDeCodigo = {
  codigo: string
  avance: number
  fuente: 'PLANOS' | 'ETAPAS' | 'REPORTES'
  etapas: number
  etapas_terminadas: number
  /** Los trabajos del reporte diario, cada uno con su área: «Soldadura» de dos áreas son dos. */
  trabajos: number
  trabajos_terminados: number
  ultimo_reporte: string | null
}

/** El avance de cada código, por código, de lo que devuelve `codigos_internos_avance`. */
function mapaDeAvance(filas: Fila<'codigos_internos_avance'>[]): Map<string, AvanceDeCodigo> {
  return new Map(
    filas.flatMap((f) =>
      f.codigo
        ? [
            [
              f.codigo,
              {
                codigo: f.codigo,
                avance: n(f.avance),
                fuente: f.fuente === 'PLANOS' ? 'PLANOS' : f.fuente === 'ETAPAS' ? 'ETAPAS' : 'REPORTES',
                etapas: n(f.etapas),
                etapas_terminadas: n(f.etapas_terminadas),
                trabajos: n(f.trabajos),
                trabajos_terminados: n(f.trabajos_terminados),
                ultimo_reporte: f.ultimo_reporte,
              },
            ] as const,
          ]
        : [],
    ),
  )
}

/** Un plano con su porcentaje de la unidad, cuánto avanzó y cuánto aporta al avance del código. */
export type AporteDePlano = {
  plano_id: string
  numero: string
  nombre: string
  area: string
  peso: number
  avance: number
  aporte: number
  /** Vale 100 % porque la etapa de su área ya terminó, aunque el reporte dijera menos. */
  por_etapa: boolean
  ultima_fecha: string | null
  reportes: number
}

/** Lo que aporta cada plano con porcentaje al avance de un código. */
export async function aporteDeLosPlanos(codigo: string): Promise<AporteDePlano[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_avance_planos', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer lo que aporta cada plano: ${error.message}`)
  return (data ?? []).flatMap((p) =>
    p.plano_id
      ? [
          {
            plano_id: p.plano_id,
            numero: p.numero ?? '',
            nombre: p.nombre ?? '',
            area: p.area ?? '',
            peso: n(p.peso),
            avance: n(p.avance),
            aporte: n(p.aporte),
            por_etapa: p.por_etapa === true,
            ultima_fecha: p.ultima_fecha,
            reportes: n(p.reportes),
          },
        ]
      : [],
  )
}

/** Una actividad de un código con su último avance y su historia, reporte por reporte. */
export type ActividadDelCodigo = {
  clave: string
  area: string | null
  descripcion: string
  tipo: 'PLANO' | 'SUBCONTRATO' | 'CRONOGRAMA' | 'PROPIA' | 'TEXTO'
  /** Dónde entra al porcentaje: por su plano con %, al promedio de su etapa, o en ninguno (PLANTA). */
  cuenta: 'PLANO' | 'ETAPA' | 'NADA'
  avance: number
  ultima_fecha: string | null
  reportes: number
  historial: { fecha: string; avance: number }[]
}

const TIPOS_DE_ACTIVIDAD = ['PLANO', 'SUBCONTRATO', 'CRONOGRAMA', 'PROPIA', 'TEXTO'] as const
const CUENTAS_DE_ACTIVIDAD = ['PLANO', 'ETAPA', 'NADA'] as const

export async function actividadesDelCodigo(codigo: string): Promise<ActividadDelCodigo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_actividades', { p_codigo: codigo })
  if (error) throw new Error(`No se pudieron leer las actividades del código: ${error.message}`)
  return (data ?? []).flatMap((a) =>
    a.clave
      ? [
          {
            clave: a.clave,
            area: a.area,
            descripcion: a.descripcion ?? '',
            tipo: TIPOS_DE_ACTIVIDAD.find((t) => t === a.tipo) ?? 'TEXTO',
            cuenta: CUENTAS_DE_ACTIVIDAD.find((c) => c === a.cuenta) ?? 'ETAPA',
            avance: n(a.avance),
            ultima_fecha: a.ultima_fecha,
            reportes: n(a.reportes),
            historial: Array.isArray(a.historial)
              ? a.historial.flatMap((h) =>
                  h && typeof h === 'object' && !Array.isArray(h) && typeof h.fecha === 'string' ? [{ fecha: h.fecha, avance: Number(h.avance ?? 0) }] : [],
                )
              : [],
          },
        ]
      : [],
  )
}

/** Cómo sale el porcentaje de un código, en sus dos partes, tal como lo cuenta la base. */
export type PartesDelAvance = {
  /** Lo que Diseño repartió en planos (0 a 100) y lo que aportan a la unidad. */
  peso: number
  de_planos: number
  /** El avance (0 a 100) de lo que no se repartió, y por qué se mide. */
  resto: number
  resto_por: 'ETAPAS' | 'ACTIVIDADES'
}

export async function partesDelAvance(codigo: string): Promise<PartesDelAvance | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_avance_partes', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer cómo sale el avance: ${error.message}`)
  const k = data?.[0]
  if (!k) return null
  return { peso: n(k.peso), de_planos: n(k.de_planos), resto: n(k.resto), resto_por: k.resto_por === 'ETAPAS' ? 'ETAPAS' : 'ACTIVIDADES' }
}

/** Un trabajo de un reporte diario vigente del código. */
export type AvanceReportado = {
  reporte_id: string
  fecha: string
  asunto: string
  area: string | null
  estado: string
  creado_en: string
  personal_general: boolean
  horas_reporte: number
  trabajo_orden: number
  trabajo: string
  avance: number
  /** Con personal general, las horas son del reporte entero: aquí llega `null`. */
  horas: number | null
  personas: number
}

export async function avanceDelCodigo(codigo: string): Promise<AvanceReportado[]> {
  const supabase = await createClient()
  // Cada trabajo de cada reporte es una fila: una unidad de meses pasa de mil.
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('codigo_interno_avance', { p_codigo: codigo }),
    ['codigo', 'fecha.desc', 'creado_en.desc', 'reporte_id', 'trabajo_orden'],
  )
  if (error) throw new Error(`No se pudo leer el avance del código: ${error.message}`)
  return (data ?? []).map((f) => ({
    reporte_id: f.reporte_id ?? '',
    fecha: f.fecha ?? '',
    asunto: f.asunto ?? '',
    area: f.area,
    estado: f.estado ?? 'POR_VALIDAR',
    creado_en: f.creado_en ?? '',
    personal_general: Boolean(f.personal_general),
    horas_reporte: n(f.horas_reporte),
    trabajo_orden: n(f.trabajo_orden),
    trabajo: f.trabajo ?? '',
    avance: n(f.avance),
    horas: f.horas === null ? null : Number(f.horas),
    personas: n(f.personas),
  }))
}

/**
 * Una línea del costeo. MANO_OBRA lleva horas y costo (cantidad = personas);
 * MANO_OBRA_SIN_COSTO, horas sin costo; MATERIALES y MATERIALES_SIN_PRECIO, cada
 * salida; COMPRAS, cada OC sin IGV, que no va al total; COMPRAS_AREA, la OC
 * directa de un área que Gerencia aprobó (y lo que devolvió el proveedor, en
 * negativo), que sí va porque no pasa por el almacén; SERVICIOS, cada OS
 * aprobada sin IGV, que sí va; SERVICIOS_POR_APROBAR, la que espera a Gerencia;
 * SUBCONTRATOS, cada recibo por honorarios pagado de un subcontrato de
 * Administración, por su bruto, y SUBCONTRATOS_POR_PAGAR, el que espera a
 * Tesorería: los dos van. De los subcontratos de mano de obra de RR. HH.
 * (migración 20261210610000): MANO_OBRA_SUBCONTRATADA, el recibo pagado;
 * MANO_OBRA_SUBCONTRATADA_POR_PAGAR, el que espera su pago; y
 * MANO_OBRA_SUBCONTRATADA_POR_RECIBIR, lo pactado que todavía no tiene recibo
 * (documento: el número del subcontrato): los tres van.
 * RECARGO_EXTRAS, lo que la planilla diaria pagó de más por las horas extras y por
 * el domingo o feriado trabajado;
 * GASTOS_DEL_MES, la parte del código de cada gasto del mes; CAJA, cada egreso
 * de la caja diaria con el código; GASTOS_OT, cada trámite, comisión o viático
 * aprobado en la OT del código; MERMA, la merma de la OT sobre los materiales
 * del código: los cinco van.
 */
export type LineaCosteo = {
  fuente:
    | 'MANO_OBRA'
    | 'MANO_OBRA_SIN_COSTO'
    | 'MATERIALES'
    | 'MATERIALES_SIN_PRECIO'
    | 'COMPRAS'
    | 'COMPRAS_AREA'
    | 'SERVICIOS'
    | 'SERVICIOS_POR_APROBAR'
    | 'SUBCONTRATOS'
    | 'SUBCONTRATOS_POR_PAGAR'
    | 'MANO_OBRA_SUBCONTRATADA'
    | 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR'
    | 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR'
    | 'RECARGO_EXTRAS'
    | 'GASTOS_DEL_MES'
    | 'CAJA'
    | 'GASTOS_OT'
    | 'MERMA'
  fecha: string
  concepto: string
  detalle: string | null
  cantidad: number
  unidad: string | null
  horas: number | null
  precio_unitario: number | null
  moneda: 'PEN' | 'USD' | null
  monto: number | null
  sin_precio: number
  documento: string | null
  referencia_id: string | null
}

/**
 * El orden de las líneas de `codigo_interno_lineas`, para leerlas de mil en mil:
 * no tienen identificador propio, así que van todas sus columnas, empezando por
 * el orden en que las da la función. Solo empatan las líneas idénticas.
 */
export const ORDEN_DE_LAS_LINEAS = [
  'codigo', 'fecha.desc', 'fuente', 'concepto', 'detalle', 'referencia_id', 'documento',
  'moneda', 'unidad', 'cantidad', 'horas', 'precio_unitario', 'monto', 'sin_precio',
]

/**
 * El ajuste de la planilla de taller (migración 20261026210000) va como mano de
 * obra sin horas, con este concepto: el resumen del código lo dice aparte.
 */
export const CONCEPTO_AJUSTE_PLANILLA = 'Ajuste de la planilla de taller'

export function ajusteDePlanilla(lineas: LineaCosteo[]): number {
  return lineas.reduce((n, l) => n + (l.fuente === 'MANO_OBRA' && l.concepto.startsWith(CONCEPTO_AJUSTE_PLANILLA) && l.moneda === 'PEN' ? (l.monto ?? 0) : 0), 0)
}

/** Con `cache`: el resumen del código y su vista de costeo lo leen en la misma página una sola vez. */
export const costeoDelCodigo = cache(async (codigo: string): Promise<LineaCosteo[]> => {
  const supabase = await createClient()
  // Una unidad grande pasa de mil líneas: se lee entera, o su costo sumaba de menos.
  const { data, error } = await todasLasFilas(() => supabase.rpc('codigo_interno_costeo', { p_codigo: codigo }), ORDEN_DE_LAS_LINEAS)
  if (error) throw new Error(`No se pudo leer el costeo del código: ${error.message}`)
  return (data ?? []).map((f) => ({
    fuente: (f.fuente ?? 'MATERIALES') as LineaCosteo['fuente'],
    fecha: f.fecha ?? '',
    concepto: f.concepto ?? '',
    detalle: f.detalle,
    cantidad: n(f.cantidad),
    unidad: f.unidad,
    horas: f.horas === null ? null : Number(f.horas),
    precio_unitario: f.precio_unitario === null ? null : Number(f.precio_unitario),
    moneda: f.moneda === 'USD' ? 'USD' : f.moneda === 'PEN' ? 'PEN' : null,
    monto: f.monto === null ? null : Number(f.monto),
    sin_precio: n(f.sin_precio),
    documento: f.documento,
    referencia_id: f.referencia_id,
  }))
})

/**
 * Cuánto pesa en soles en el costeo una OS en otra moneda y con qué tipo de cambio, como lo dice
 * la base (`codigo_interno_cambio_de_servicios`, 20261126998800). El costo suma el monto en soles
 * que guarda la OS, el mismo que leen Compras y Tesorería; la pantalla no lo deduce ni lo recalcula.
 */
export type CambioDelServicioEnElCosteo = {
  /** El día que le toca: el de su factura o, sin ella, el día en que se emitió. Es la fecha de su línea. */
  dia: string
  /** El monto en soles que guarda la OS, que es lo que suma el costo. Null: todavía no tiene, y no suma. */
  monto_pen: number | null
  /** El día del cambio registrado del que sale ese monto. Null: de ninguno de los registrados, o no se leyó. */
  registrado_el: string | null
  /** De dónde sale su cambio (`cambio_de_los_servicios`). Null: quien mira no puede leerlo. */
  origen: OrigenDelCambio | null
  /** El día en que se emitió la OS. */
  emitida_el: string | null
}

/** Lo de las OS en otra moneda de ese código, por el id de la OS. Las que están en soles no vienen. */
export async function cambioDeServiciosDelCodigo(codigo: string): Promise<Map<string, CambioDelServicioEnElCosteo>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_cambio_de_servicios', { p_codigo: codigo })
  // Sin la migración 20261126998400 la función no existe: el Costeo abre igual y cada OS sale
  // con su fecha sola, sin decir con qué cambio va, en vez de caerse la pantalla entera.
  if (error?.code === 'PGRST202' || error?.code === '42883') return new Map()
  if (error) throw new Error(`No se pudo leer con qué tipo de cambio van las órdenes de servicio del código: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((c) =>
      // La función de antes de la 20261126998800 no trae el monto: sin él no se sabe cuánto pesa
      // la OS, y la fila sale con su fecha sola antes que decir «Sin cambio» de una que sí tiene.
      c.orden_servicio_id && c.dia && 'monto_pen' in c
        ? [
            [
              c.orden_servicio_id,
              {
                dia: c.dia,
                monto_pen: c.monto_pen === null ? null : Number(c.monto_pen),
                registrado_el: c.registrado_el,
                origen: (c.origen ?? null) as OrigenDelCambio | null,
                emitida_el: c.emitida_el,
              },
            ] as const,
          ]
        : [],
    ),
  )
}

/** Lo que le tocó a cada código de lo cargado a TODOS LOS ACTIVOS, por mes. */
export type RepartoATodos = {
  periodo: string
  codigo: string
  salidas: number
  monto_pen: number
  monto_usd: number
  sin_precio: number
}

export async function repartoATodosLosActivos(): Promise<RepartoATodos[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => supabase.rpc('codigo_interno_reparto_a_todos'), ['periodo.desc', 'codigo'])
  if (error) throw new Error(`No se pudo leer a dónde fue lo cargado a todos los activos: ${error.message}`)
  return (data ?? []).map((f) => ({
    periodo: f.periodo ?? '',
    codigo: f.codigo ?? '',
    salidas: n(f.salidas),
    monto_pen: n(f.monto_pen),
    monto_usd: n(f.monto_usd),
    sin_precio: n(f.sin_precio),
  }))
}

/** Una orden de compra del código, con lo que hace falta para decir en qué va. */
export type CompraDelCodigo = {
  id: string
  /** El nombre que arma la base: el número, u «OC sin número (ref. del proveedor …)». No sirve para buscarla. */
  numero: string | null
  fecha: string
  proveedor: string
  aprobacion: string
  recojo: string | null
  entregado_almacen_en: string | null
  validaciones: string[]
  moneda: 'PEN' | 'USD'
  monto: number
  lineas: number
  sin_precio: number
  requerimientos: string | null
  /** La OC de un área administrativa (migración 20261204420000): la recibe el área, no va al recojo. */
  area: string | null
  recibida_en: string | null
}

export async function comprasDelCodigo(codigo: string): Promise<CompraDelCodigo[]> {
  const supabase = await createClient()
  const [{ data, error }, delArea] = await Promise.all([
    supabase.rpc('codigo_interno_compras', { p_codigo: codigo }),
    supabase.rpc('compras_del_area_del_codigo', { p_codigo: codigo }),
  ])
  if (error) throw new Error(`No se pudieron leer las compras del código: ${error.message}`)
  // Sin esto la OC de un área decía «Por mandar a recojo»: no se calla, se cae como la lista.
  if (delArea.error) throw new Error(`No se pudieron leer las compras de las áreas del código: ${delArea.error.message}`)
  const areas = new Map((delArea.data ?? []).map((a) => [a.id, a]))
  return (data ?? []).map((f) => ({
    id: f.id ?? '',
    numero: f.numero,
    fecha: f.fecha ?? '',
    proveedor: f.proveedor ?? '',
    aprobacion: f.aprobacion ?? 'NO_REQUERIDA',
    recojo: f.recojo,
    entregado_almacen_en: f.entregado_almacen_en,
    validaciones: f.validaciones ?? [],
    moneda: f.moneda === 'USD' ? 'USD' : 'PEN',
    monto: n(f.monto),
    lineas: n(f.lineas),
    sin_precio: n(f.sin_precio),
    requerimientos: f.requerimientos,
    area: areas.get(f.id ?? '')?.area ?? null,
    recibida_en: areas.get(f.id ?? '')?.recibida_en ?? null,
  }))
}

/** Las horas de una persona en el código. Sin su costo: ese es solo de RR. HH. */
export type HorasDePersona = {
  trabajador_id: string
  nombre: string
  cargo: string | null
  horas: number
  horas_sin_costo: number
  dias: number
  primer_dia: string | null
  ultimo_dia: string | null
}

export async function personalDelCodigo(codigo: string): Promise<HorasDePersona[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_personal', { p_codigo: codigo })
  if (error) throw new Error(`No se pudieron leer las horas del personal: ${error.message}`)
  return (data ?? []).map((f) => ({
    trabajador_id: f.trabajador_id ?? '',
    nombre: f.nombre ?? '',
    cargo: f.cargo,
    horas: n(f.horas),
    horas_sin_costo: n(f.horas_sin_costo),
    dias: n(f.dias),
    primer_dia: f.primer_dia,
    ultimo_dia: f.ultimo_dia,
  }))
}

/** Dónde más aparece el código: RQ, ingresos a la planta, unidades, y su OT y su cotización. */
export type DocumentoDelCodigo = {
  tipo: string
  id: string
  numero: string
  fecha: string | null
  estado: string
  detalle: string | null
}

export async function documentosDelCodigo(codigo: string): Promise<DocumentoDelCodigo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_documentos', { p_codigo: codigo })
  if (error) throw new Error(`No se pudieron leer los documentos del código: ${error.message}`)
  return (data ?? []).map((f) => ({
    tipo: f.tipo ?? '',
    id: f.id ?? '',
    numero: f.numero ?? '',
    fecha: f.fecha,
    estado: f.estado ?? '',
    detalle: f.detalle,
  }))
}

/**
 * La cotización y la OT que cuentan la historia del código, elegidas por la base
 * con la regla del costeo (`codigo_interno_recorrido`, migración 20261126640000):
 * la garantía que llega después de entregar no pasa por «la OT» del código, ni la
 * cotización de una OT anulada por «la cotización». La entrega es el acta de esa OT.
 * De la cotización de varias unidades, qué unidad es este código («2 de 3»,
 * migración 20261126998900); en la de una, `unidad` va en nulo.
 */
export type RecorridoDelCodigoBase = {
  cotizacion: { id: string; numero: string; estado: string; fecha: string | null; unidad: number | null; unidades: number | null } | null
  /** Las cotizaciones vigentes del código, contando la elegida. */
  cotizaciones: number
  orden: { id: string; numero: string; estado: string; tipo: string | null; delTaller: boolean; entregadaEl: string | null } | null
  /** Las OT no anuladas del código, contando la elegida. */
  ordenes: number
}

export async function recorridoDelCodigo(codigo: string): Promise<RecorridoDelCodigoBase> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('codigo_interno_recorrido', { p_codigo: codigo })
  if (error) throw new Error(`No se pudo leer la cotización y la OT del código: ${error.message}`)
  const f = data?.[0]
  return {
    cotizacion:
      f?.cotizacion_id && f.cotizacion_numero
        ? {
            id: f.cotizacion_id,
            numero: f.cotizacion_numero,
            estado: f.cotizacion_estado ?? '',
            fecha: f.cotizacion_fecha,
            unidad: f.cotizacion_unidades && f.cotizacion_unidad ? f.cotizacion_unidad : null,
            unidades: f.cotizacion_unidades ?? null,
          }
        : null,
    cotizaciones: f?.cotizaciones ?? 0,
    orden:
      f?.ot_id && f.ot_numero
        ? { id: f.ot_id, numero: f.ot_numero, estado: f.ot_estado ?? '', tipo: f.ot_tipo, delTaller: Boolean(f.ot_del_taller), entregadaEl: f.ot_entregada_el }
        : null,
    ordenes: f?.ordenes ?? 0,
  }
}

/** Un código que el resumen no trae: todo en cero, salvo el costo completo que tenga. */
function resumenVacio(codigo: string, ultima: string | null, completo: CostoCompleto = SIN_COSTO_COMPLETO): ResumenCodigo {
  return {
    codigo,
    requerimientos: 0,
    compras: 0,
    salidas: 0,
    reportes: 0,
    vehiculos: 0,
    unidades: 0,
    ordenes: 0,
    servicios: 0,
    servicios_pen: 0,
    servicios_usd: 0,
    servicios_por_aprobar: 0,
    servicios_por_aprobar_pen: 0,
    servicios_por_aprobar_usd: 0,
    subcontratos: 0,
    subcontratos_pen: 0,
    subcontratos_usd: 0,
    subcontratos_por_pagar: 0,
    subcontratos_por_pagar_pen: 0,
    subcontratos_por_pagar_usd: 0,
    mano_obra_subcontratada: SIN_MANO_OBRA_SUBCONTRATADA,
    compras_area: SIN_COMPRAS_DE_AREAS,
    ultima_actividad: ultima,
    ultimo_reporte: null,
    horas: 0,
    horas_sin_costo: 0,
    mano_obra: 0,
    materiales_pen: 0,
    materiales_usd: 0,
    materiales_sin_precio: 0,
    compras_pen: 0,
    compras_usd: 0,
    compras_sin_precio: 0,
    ...completo,
  }
}

/**
 * Suma a la lista los códigos que solo tiene Diseño: los planos, los DXF, la
 * lista de materiales o las etapas se pueden cargar antes del primer
 * requerimiento de la unidad, y Gerencia tiene que verlos igual. Entran en
 * cero, con la fecha del último cambio de Diseño como su última actividad.
 * Esa fecha sale solo de lo vigente: lo anulado y lo quitado no la dan.
 */
export function sumarCodigosDeDiseno(
  todos: ResumenCodigo[],
  deDiseno: { codigo: string; ultimo_cambio: string | null }[],
): ResumenCodigo[] {
  const conocidos = new Set(todos.map((c) => c.codigo))
  const nuevos = deDiseno
    .flatMap((d) => (d.ultimo_cambio && !conocidos.has(d.codigo) ? [resumenVacio(d.codigo, diaDeLima(d.ultimo_cambio))] : []))
  if (nuevos.length === 0) return todos
  // El mismo orden que `codigos_internos_resumen`: la actividad más reciente primero, sin fecha al final.
  return [...todos, ...nuevos].sort(
    (a, b) =>
      (a.ultima_actividad === null ? 1 : 0) - (b.ultima_actividad === null ? 1 : 0) ||
      (b.ultima_actividad ?? '').localeCompare(a.ultima_actividad ?? '') ||
      a.codigo.localeCompare(b.codigo),
  )
}

/** El día de Lima de un instante: la última actividad de la lista es una fecha, no una hora. */
function diaDeLima(instante: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instante))
}
