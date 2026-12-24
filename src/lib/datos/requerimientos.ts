import 'server-only'

import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { fechasCorregidas } from '@/lib/datos/plazos-compras'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { esCategoriaDeOficina } from '@/lib/dominio/insumos-de-oficina'
import { ESTADOS_RQ_ABIERTOS } from '@/lib/dominio/requerimientos'
import { createClient } from '@/lib/supabase/server'

export type LineaRequerimiento = {
  /** El insumo: la OC que junta varios RQ enlaza cada uno por aquí. */
  id: string
  item: number
  /** Lo que se pidió: el nombre del catálogo, o el que escribió el área si era un material nuevo. */
  descripcion: string
  cantidad: number
  unidad: string
  categoria: string
  /** El material del catálogo de Almacén; vacío en un material nuevo que Almacén todavía no revisó. */
  material_id: string | null
  /** El código y el nombre de ese material en el catálogo. */
  material_codigo: string | null
  material_nombre: string | null
  /** Se pidió como material nuevo, porque no estaba en el catálogo. */
  material_nuevo: boolean
  /**
   * Salió de otro insumo y se compra otra vez: el proveedor no repuso lo devuelto
   * (migración 20261022185000) o ya no trae lo que faltaba (20270122100500). De esto
   * último, la OC y el motivo de Logística, para quien lee las compras. `APARTE` es la
   * parte que la primera OC no compró (20270122120000), con el nombre de esa OC.
   */
  recompra: { por: 'DEVUELTO' } | { por: 'NO_LLEGO'; compra: string | null; motivo: string | null } | { por: 'APARTE'; compra: string | null } | null
  /** No alcanzó en una orden y todavía no lo compra ninguna otra: con el RQ listo ya no se compra. */
  aparte_por_comprar: boolean
  /** La unidad del material es provisional: Almacén la confirma con la de este insumo al revisarlo. */
  material_unidad_pendiente: boolean
  /**
   * La OC que Logística generó para este insumo, nombrada: «OC-5583-MW» u «OC sin
   * número (ref. del proveedor …)» en la de antes de la serie. Vacía mientras no se compra.
   */
  orden_compra: string | null
  /** Gerencia rechazó o anuló esa OC: el insumo vuelve a estar libre para otra. */
  compra_rechazada: boolean
  /** Esa OC no se rechazó: Gerencia la anuló después de aprobarla. */
  compra_anulada: boolean
  /** En qué etapa va el insumo (`ETAPA_AVANCE_RQ`); vacía si el RQ está anulado. */
  etapa: string | null
  /** Desde cuándo está en esa etapa, si es del recojo (pendiente, en recojo, recogido, dejado). */
  etapa_desde: string | null
  /** Cuánto tenía Almacén al revisarlo, de 0 a lo pedido; vacío mientras no lo revisa. */
  en_stock: number | null
  /** Lo que falta y se compra: lo pedido menos lo que tenía Almacén. Vacío mientras no lo revisa. */
  por_comprar: number | null
  /**
   * Lo que ya salió del almacén para este insumo, menos lo devuelto
   * (`entregado_de_requerimientos`). `null` si no se pidió con `conEntregado`:
   * un 0 diría «nada entregado» y lo ya llevado saldría para recoger.
   */
  entregado: number | null
  /**
   * De lo que se compró para este insumo, cuánto entró ya al kardex, aunque el
   * proveedor haya traído solo una parte (`entregado_de_requerimientos`).
   * `null` si el insumo no está enlazado a una línea de OC o no se pidió con
   * `conEntregado`: entonces cuenta la etapa.
   */
  llegado: number | null
  /** Lo que no salió del kardex cuando Almacén entregó el RQ con faltante; vacío si salió todo. */
  sin_salida: number | null
  /**
   * La fecha en que Logística espera la compra (la de su OC), sin precios.
   * Vacía si no va en una OC viva, o si quien mira no lee las compras
   * (Supervisión); la ven quienes leen la OC: Almacén, quien compra,
   * Requerimientos y Administración (plan 2, entrega 2.1).
   */
  fecha_esperada: string | null
}

/** En qué porcentaje va el RQ (el promedio de sus insumos) y la etapa de su insumo más atrasado. */
export type AvanceRequerimiento = { porcentaje: number; etapa: string }

/** Un requerimiento en el listado: número, quién lo necesita, para qué, qué se pide y por dónde va. */
export type RequerimientoListado = {
  id: string
  numero: string
  /** OPERACION o ADMINISTRACION (`TIPO_REQUERIMIENTO`). */
  tipo: string
  area_id: string
  area: string
  /** Quien lo registró: el supervisor (`rq_exigir_del_area`) y el colaborador de Diseño corrigen y anulan solo los suyos. */
  creado_por: string | null
  codigo_interno: string
  /** Es para el área (gasto operativo): va con PLANTA y lo que sale para él va a PLANTA (migración 20261127180000). */
  para_el_area: boolean
  justificacion: string
  fecha_requerida: string | null
  estado: string
  motivo_anulacion: string | null
  nota_almacen: string | null
  nota_logistica: string | null
  nota_entrega: string | null
  /** Lo que no salió del kardex cuando Almacén lo entregó con faltante, y por qué. */
  faltante_al_entregar: string | null
  motivo_del_faltante: string | null
  /** Cuándo Requerimientos validó el pedido del área; vacío en el que registró Requerimientos y en el pedido por validar (migración 20261201100000). */
  validado_en: string | null
  /** Lo que Requerimientos anotó al validarlo. */
  nota_validacion: string | null
  revision_stock_en: string | null
  en_atencion_en: string | null
  listo_en_almacen_en: string | null
  entregado_en: string | null
  creado_en: string
  lineas: LineaRequerimiento[]
  /** Vacío si está anulado. */
  avance: AvanceRequerimiento | null
}

type LineaDeAvance = {
  item: number
  orden_compra: string | null
  rechazada: boolean
  anulada?: boolean
  etapa: string
  desde: string | null
  en_stock: number | null
  por_comprar: number | null
}

export type OpcionCatalogo = { id: string; codigo: string; nombre: string }

/** Un área que puede pedir, con el requerimiento en que va (OPERACION o ADMINISTRACION). */
export type AreaParaRequerimiento = OpcionCatalogo & { requerimiento: string }

/**
 * Lo que se busca en el código, sin el comodín «%» de `ilike` ni la coma que
 * corta el filtro de la API. El «_» se deja: va en los códigos y en `ilike`
 * calza también consigo mismo.
 */
function sinComodines(texto: string) {
  return texto.replace(/[%\\,()]/g, '').trim()
}

const SELECT_RQ =
  'id, numero, tipo, area_id, creado_por, codigo_interno, para_el_area, justificacion, fecha_requerida, estado, motivo_anulacion, nota_almacen, nota_logistica, nota_entrega, faltante_al_entregar, motivo_del_faltante, validado_en, nota_validacion, revision_stock_en, en_atencion_en, listo_en_almacen_en, entregado_en, creado_en, area:areas(nombre), lineas:requerimiento_lineas(id, item, descripcion, cantidad, cantidad_en_stock, sin_salida_al_entregar, material_id, material_nuevo, recompra_de, recompra_por, va_aparte_de, no_llego_con, material:materiales(codigo, descripcion, unidad_pendiente), unidad:unidades_medida(codigo), categoria:categorias_material(nombre), orden_compra:ordenes_compra_materiales(id, numero, referencia, aprobacion, fecha_estimada))'

/**
 * Cuántos RQ en camino (por entregar) se necesitan entre esas fechas, con los
 * mismos filtros de la lista: las cifras de «Se necesita esta semana» y
 * «Vencido sin entregar». Las cuenta la base, sin el tope de la lista.
 */
export async function contarRequerimientosAbiertos(opciones: {
  tipo?: 'OPERACION' | 'ADMINISTRACION'
  area?: string
  codigo?: string
  buscar?: string
  /** Con PLANTA: true, solo el gasto operativo del área; false, solo los de antes de esa opción. */
  paraElArea?: boolean
  necesitadoDesde: string | null
  necesitadoHasta: string
}): Promise<number> {
  const supabase = await createClient()
  let consulta = supabase.from('requerimientos').select('id', { count: 'exact', head: true }).in('estado', [...ESTADOS_RQ_ABIERTOS])
  if (opciones.tipo) consulta = consulta.eq('tipo', opciones.tipo)
  if (opciones.area) consulta = consulta.eq('area_id', opciones.area)
  if (opciones.codigo) consulta = consulta.eq('codigo_interno', opciones.codigo)
  if (opciones.buscar) consulta = consulta.ilike('codigo_interno', `%${sinComodines(opciones.buscar)}%`)
  if (opciones.paraElArea !== undefined) consulta = consulta.eq('para_el_area', opciones.paraElArea)
  if (opciones.necesitadoDesde) consulta = consulta.gte('fecha_requerida', opciones.necesitadoDesde)
  const { count, error } = await consulta.lte('fecha_requerida', opciones.necesitadoHasta)
  if (error) throw new Error(`No se pudieron contar los requerimientos por su fecha: ${error.message}`)
  return count ?? 0
}

/**
 * Los requerimientos, del más nuevo al más viejo. Con `soloAbiertos`, los que
 * todavía esperan a Almacén, a quien compra o a que el área los recoja: es lo
 * que la bandeja de atención muestra. Con `tipo`, solo los de operación o solo
 * los de Administración. Con `id`, solo ese: es el que abre Adquisiciones. Con
 * `area`, los que pidió esa área (el supervisor ve primero los de la suya); con
 * `codigo`, los de ese código interno. Con `conEntregado`, también lo que ya
 * salió del almacén de cada insumo: lo pintan la lista de RQ y la bandeja.
 * Con `sinPedidos`, sin el pedido que Requerimientos todavía valida: Almacén y
 * quien compra no lo atienden (migración 20261201100000). Con `soloPedidos`,
 * solo esos: la bandeja «Por validar» de Requerimientos.
 */
export async function cargarRequerimientos(
  opciones: {
    soloAbiertos?: boolean
    sinPedidos?: boolean
    soloPedidos?: boolean
    tipo?: 'OPERACION' | 'ADMINISTRACION'
    id?: string
    /** Solo estos RQ: los que esperan el visto del metrado, por ejemplo. */
    ids?: string[]
    area?: string
    codigo?: string
    /** Parte del código interno, como se escribe en el buscador (pedido 23 de Administración). */
    buscar?: string
    /** Solo los que registró esta cuenta: lo que espera el sustento del colaborador de Diseño. */
    creadoPor?: string
    /** Sin los entregados ni los anulados: lo que todavía puede esperar algo. */
    vivos?: boolean
    /** Con PLANTA: true, solo el gasto operativo del área; false, solo los de antes de esa opción. */
    paraElArea?: boolean
    conEntregado?: boolean
    /** Para contar, sin la fecha esperada: no lee si Logística la corrigió. */
    sinFechaCorregida?: boolean
    /** Solo los que se necesitan entre estas fechas (YYYY-MM-DD, inclusive), del que vence primero al último. */
    necesitadoDesde?: string | null
    necesitadoHasta?: string
  } = {},
): Promise<RequerimientoListado[]> {
  const supabase = await createClient()
  let consulta = supabase.from('requerimientos').select(SELECT_RQ)
  if (opciones.soloAbiertos) consulta = consulta.in('estado', [...ESTADOS_RQ_ABIERTOS])
  if (opciones.sinPedidos) consulta = consulta.neq('estado', 'PEDIDO')
  if (opciones.soloPedidos) consulta = consulta.eq('estado', 'PEDIDO')
  if (opciones.tipo) consulta = consulta.eq('tipo', opciones.tipo)
  if (opciones.id) consulta = consulta.eq('id', opciones.id)
  if (opciones.ids) consulta = consulta.in('id', opciones.ids)
  if (opciones.area) consulta = consulta.eq('area_id', opciones.area)
  if (opciones.codigo) consulta = consulta.eq('codigo_interno', opciones.codigo)
  if (opciones.buscar) consulta = consulta.ilike('codigo_interno', `%${sinComodines(opciones.buscar)}%`)
  if (opciones.creadoPor) consulta = consulta.eq('creado_por', opciones.creadoPor)
  if (opciones.vivos) consulta = consulta.not('estado', 'in', '("ENTREGADO","ANULADO")')
  if (opciones.paraElArea !== undefined) consulta = consulta.eq('para_el_area', opciones.paraElArea)
  if (opciones.necesitadoDesde) consulta = consulta.gte('fecha_requerida', opciones.necesitadoDesde)
  if (opciones.necesitadoHasta) consulta = consulta.lte('fecha_requerida', opciones.necesitadoHasta)
  // Por fecha, el más vencido primero: es lo que se mira con «Vencido sin entregar».
  const { data, error } = await (opciones.necesitadoHasta
    ? consulta.order('fecha_requerida', { ascending: true }).order('creado_en', { ascending: true })
    : consulta.order('creado_en', { ascending: false })
  ).limit(300)
  if (error) throw new Error(`No se pudieron leer los requerimientos: ${error.message}`)
  // El avance lo calcula la base con la OC y el recojo de cada insumo. Trae
  // también el nombre de la OC (migración 20261023130000), porque Supervisión no
  // lee la tabla de compras.
  const avances = new Map<string, AvanceRequerimiento & { lineas: Map<number, LineaDeAvance> }>()
  // Lo que ya salió del almacén para cada insumo y lo que llegó de su compra:
  // Supervisión no lee el kardex, así que también lo da la base (migración 20261020191000).
  const entregados = new Map<string, { entregado: number; llegado: number | null }>()
  // Si Logística corrigió la fecha de la OC, vale la corregida (quien no lee la OC no la recibe).
  let corregidas: Awaited<ReturnType<typeof fechasCorregidas>> = new Map()
  // De qué OC es lo que ya no llega y por qué lo dijo Logística, por el insumo del que salió.
  let noLlego = new Map<string, { compra: string | null; motivo: string | null }>()
  // Lo mismo del que volvió entero, que sigue en su línea: por la línea de la OC con la que no llegó.
  let noLlegoEntero: typeof noLlego = new Map()
  // La OC a la que no le alcanzó lo que se compra aparte, por su línea; quien no lee las compras no la recibe.
  let noAlcanzo = new Map<string, string>()
  if (data && data.length > 0) {
    const ids = data.map((r) => r.id)
    const idsOc = data.flatMap((r) => r.lineas.flatMap((l) => (l.orden_compra?.id ? [l.orden_compra.id] : [])))
    const vueltos = data.flatMap((r) => r.lineas.flatMap((l) => (l.recompra_de && !l.recompra_por && !l.va_aparte_de ? [l.recompra_de] : [])))
    const enteros = data.flatMap((r) => r.lineas.flatMap((l) => (l.no_llego_con && !l.orden_compra ? [l.no_llego_con] : [])))
    const aparte = [...new Set(data.flatMap((r) => r.lineas.flatMap((l) => (l.va_aparte_de ? [l.va_aparte_de] : []))))]
    const [avance, entregado, fechas, cerradas, cerradasEnteras, cortas] = await Promise.all([
      supabase.rpc('avance_de_requerimientos', { p_ids: ids }),
      // Una fila por insumo: con 300 RQ pasa de mil, y Supabase corta en mil sin avisar.
      opciones.conEntregado
        ? todasLasFilas(() => supabase.rpc('entregado_de_requerimientos', { p_ids: ids }), ['requerimiento_id', 'item'])
        : null,
      opciones.sinFechaCorregida ? new Map() : fechasCorregidas(supabase, { oc: idsOc }),
      vueltos.length > 0
        ? supabase
            .from('requerimiento_lineas')
            .select('id, compra:orden_compra_material_detalles(no_llega_motivo, orden:ordenes_compra_materiales(numero, referencia))')
            .in('id', vueltos)
        : null,
      enteros.length > 0
        ? supabase
            .from('orden_compra_material_detalles')
            .select('id, no_llega_motivo, orden:ordenes_compra_materiales(numero, referencia)')
            .in('id', enteros)
        : null,
      // La OC a la que no le alcanzó: la anulada o rechazada ya no tiene su línea, y no se nombra.
      aparte.length > 0 ? supabase.from('orden_compra_material_detalles').select('id, orden:ordenes_compra_materiales(numero, referencia)').in('id', aparte) : null,
    ])
    // Sin respuesta, el insumo dice igual que se compra otra vez: solo le falta el porqué.
    for (const r of [cerradas, cerradasEnteras, cortas]) if (r?.error) console.error(`No se pudo leer por qué ya no llega lo que se compra otra vez: ${r.error.message}`)
    noLlegoEntero = new Map(
      (cerradasEnteras?.data ?? []).map((l) => [l.id, { compra: l.orden ? nombreDeOc(l.orden) : null, motivo: l.no_llega_motivo }]),
    )
    noLlego = new Map(
      (cerradas?.data ?? []).map((l) => [l.id, { compra: l.compra?.orden ? nombreDeOc(l.compra.orden) : null, motivo: l.compra?.no_llega_motivo ?? null }]),
    )
    noAlcanzo = new Map((cortas?.data ?? []).flatMap((l) => (l.orden ? [[l.id, nombreDeOc(l.orden)] as const] : [])))
    if (avance.error) throw new Error(`No se pudo calcular el avance de los requerimientos: ${avance.error.message}`)
    corregidas = fechas
    if (entregado?.error) throw new Error(`No se pudo leer lo entregado de los requerimientos: ${entregado.error.message}`)
    for (const a of avance.data ?? []) {
      if (!a.requerimiento_id || a.porcentaje == null || !a.etapa) continue
      const lineas = (a.lineas as LineaDeAvance[] | null) ?? []
      avances.set(a.requerimiento_id, { porcentaje: a.porcentaje, etapa: a.etapa, lineas: new Map(lineas.map((l) => [l.item, l])) })
    }
    for (const e of entregado?.data ?? []) {
      if (!e.requerimiento_id || e.item == null) continue
      entregados.set(`${e.requerimiento_id}:${e.item}`, { entregado: Number(e.entregado ?? 0), llegado: e.llegado == null ? null : Number(e.llegado) })
    }
  }
  return (data ?? []).map((r) => {
    const avance = avances.get(r.id)
    // La OC viva en que va el insumo del que salió la parte que se compra aparte.
    const comprada = (id: string) => {
      const l = r.lineas.find((x) => x.id === id)
      if (!l || ['RECHAZADA', 'ANULADA'].includes(l.orden_compra?.aprobacion ?? '')) return null
      return avance?.lineas.get(l.item)?.orden_compra ?? (l.orden_compra ? nombreDeOc(l.orden_compra) : null)
    }
    // La OC a la que no le alcanzó; a quien no lee las compras se la dice la del insumo del que salió. No se
    // cuenta si volvió a esa misma OC, ni si ya no se sabe cuál fue y va entero (se rechazó o se anuló).
    const queVaAparte = (l: (typeof r.lineas)[number]) => {
      const compra = (l.va_aparte_de ? noAlcanzo.get(l.va_aparte_de) : undefined) ?? (l.recompra_de ? comprada(l.recompra_de) : null)
      if (compra !== null && compra === comprada(l.id)) return null
      return compra !== null || l.recompra_de ? { por: 'APARTE' as const, compra } : null
    }
    return {
      id: r.id,
      numero: r.numero,
      tipo: r.tipo,
      area_id: r.area_id,
      area: r.area?.nombre ?? '—',
      creado_por: r.creado_por,
      codigo_interno: r.codigo_interno,
      para_el_area: r.para_el_area,
      justificacion: r.justificacion,
      fecha_requerida: r.fecha_requerida,
      estado: r.estado,
      motivo_anulacion: r.motivo_anulacion,
      nota_almacen: r.nota_almacen,
      nota_logistica: r.nota_logistica,
      nota_entrega: r.nota_entrega,
      faltante_al_entregar: r.faltante_al_entregar,
      motivo_del_faltante: r.motivo_del_faltante,
      validado_en: r.validado_en,
      nota_validacion: r.nota_validacion,
      revision_stock_en: r.revision_stock_en,
      en_atencion_en: r.en_atencion_en,
      listo_en_almacen_en: r.listo_en_almacen_en,
      entregado_en: r.entregado_en,
      creado_en: r.creado_en,
      lineas: (r.lineas ?? [])
        .map((l) => {
          const deLinea = avance?.lineas.get(l.item)
          return {
            id: l.id,
            item: l.item,
            descripcion: l.descripcion,
            cantidad: Number(l.cantidad),
            unidad: l.unidad?.codigo ?? '',
            categoria: l.categoria?.nombre ?? '',
            material_id: l.material_id,
            material_codigo: l.material?.codigo ?? null,
            material_nombre: l.material?.descripcion ?? null,
            material_nuevo: l.material_nuevo,
            recompra:
              l.no_llego_con != null && !l.orden_compra
                ? { por: 'NO_LLEGO' as const, ...(noLlegoEntero.get(l.no_llego_con) ?? { compra: null, motivo: null }) }
                : l.va_aparte_de != null
                  ? queVaAparte(l)
                  : l.recompra_de == null
                    ? null
                    : l.recompra_por != null
                      ? { por: 'DEVUELTO' as const }
                      : { por: 'NO_LLEGO' as const, ...(noLlego.get(l.recompra_de) ?? { compra: null, motivo: null }) },
            aparte_por_comprar:
              l.va_aparte_de != null && (deLinea ? !deLinea.orden_compra || deLinea.rechazada : !l.orden_compra || ['RECHAZADA', 'ANULADA'].includes(l.orden_compra.aprobacion ?? '')),
            material_unidad_pendiente: l.material?.unidad_pendiente ?? false,
            orden_compra: deLinea?.orden_compra ?? (l.orden_compra ? nombreDeOc(l.orden_compra) : null),
            compra_rechazada: deLinea ? deLinea.rechazada : ['RECHAZADA', 'ANULADA'].includes(l.orden_compra?.aprobacion ?? ''),
            compra_anulada: deLinea ? Boolean(deLinea.anulada) : l.orden_compra?.aprobacion === 'ANULADA',
            etapa: deLinea?.etapa ?? null,
            etapa_desde: deLinea?.desde ?? null,
            en_stock: l.cantidad_en_stock == null ? null : Number(l.cantidad_en_stock),
            por_comprar: l.cantidad_en_stock == null ? null : Math.max(Number(l.cantidad) - Number(l.cantidad_en_stock), 0),
            entregado: opciones.conEntregado ? (entregados.get(`${r.id}:${l.item}`)?.entregado ?? 0) : null,
            llegado: entregados.get(`${r.id}:${l.item}`)?.llegado ?? null,
            sin_salida: l.sin_salida_al_entregar == null ? null : Number(l.sin_salida_al_entregar),
            fecha_esperada: l.orden_compra && !['RECHAZADA', 'ANULADA'].includes(l.orden_compra.aprobacion ?? '') ? (corregidas.get(l.orden_compra.id)?.fecha ?? l.orden_compra.fecha_estimada) : null,
          }
        })
        .sort((a, b) => a.item - b.item),
      avance: avance ? { porcentaje: avance.porcentaje, etapa: avance.etapa } : null,
    }
  })
}

/** Un material del catálogo de Almacén, como lo ofrece el formulario del requerimiento. */
export type MaterialParaRequerimiento = {
  id: string
  codigo: string
  descripcion: string
  categoria: string
  unidad_id: string
  unidad: string
  /** La unidad todavía es provisional: quien pide dice en cuál lo necesita y Almacén la confirma. */
  unidad_pendiente: boolean
  /** Es de la base de insumos de oficina: el RQ de Administración ofrece solo estos (pedido 24). */
  de_oficina: boolean
  /**
   * Nació en la base de oficina (su categoría es ADM_…): el RQ de planta no lo
   * ofrece. El de Almacén que Administración sumó a su base sigue en los dos.
   */
  solo_oficina: boolean
}

/**
 * Todo el catálogo activo de Almacén, por nombre. Se lee por tramos de mil: el
 * catálogo importado ya pasa de quinientos materiales.
 */
async function materialesParaRequerimiento(db: Awaited<ReturnType<typeof createClient>>): Promise<MaterialParaRequerimiento[]> {
  const materiales: MaterialParaRequerimiento[] = []
  let ultimo: string | undefined
  for (;;) {
    let consulta = db
      .from('materiales')
      .select('id, codigo, descripcion, unidad_pendiente, de_oficina, unidad_medida_id, unidad:unidades_medida(codigo), categoria:categorias_material(codigo, nombre)')
      .eq('activo', true)
      .order('id')
      .limit(1000)
    if (ultimo) consulta = consulta.gt('id', ultimo)
    const { data, error } = await consulta
    if (error) throw new Error(`No se pudo leer el catálogo de Almacén: ${error.message}`)
    materiales.push(
      ...(data ?? []).map((m) => ({
        id: m.id,
        codigo: m.codigo,
        descripcion: m.descripcion,
        categoria: m.categoria?.nombre ?? '',
        unidad_id: m.unidad_medida_id,
        unidad: m.unidad?.codigo ?? '',
        unidad_pendiente: m.unidad_pendiente,
        de_oficina: m.de_oficina,
        solo_oficina: esCategoriaDeOficina(m.categoria?.codigo),
      })),
    )
    if (!data?.length || data.length < 1000) break
    ultimo = data[data.length - 1].id
  }
  return materiales.sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'))
}

/** El catálogo de Almacén para que Almacén asocie el material nuevo de un requerimiento al revisarlo. */
export async function catalogoParaRequerimiento(): Promise<MaterialParaRequerimiento[]> {
  return materialesParaRequerimiento(await createClient())
}

/**
 * Lo que el formulario del requerimiento ofrece para elegir: las áreas que
 * pueden pedir (cada una con el requerimiento en que va), el catálogo de
 * Almacén, y las unidades y categorías para un material nuevo.
 */
export async function catalogosDelRequerimiento() {
  const supabase = await createClient()
  const [areas, unidades, categorias, materiales, codigos] = await Promise.all([
    supabase.from('areas').select('id, codigo, nombre, requerimiento').eq('activo', true).not('requerimiento', 'is', null).order('nombre'),
    supabase.from('unidades_medida').select('id, codigo, nombre').eq('activo', true).order('codigo'),
    supabase
      .from('categorias_material')
      .select('id, codigo, nombre')
      .eq('activo', true)
      .is('categoria_padre_id', null)
      .neq('codigo', 'ALM_POR_CLASIFICAR')
      .order('nombre'),
    materialesParaRequerimiento(supabase),
    codigosParaElegir(supabase),
  ])
  if (areas.error || unidades.error || categorias.error) {
    throw new Error('No se pudieron leer las áreas, unidades o categorías para el requerimiento.')
  }
  // El catálogo de Almacén (ALM_…) es el que usa el kardex. Las categorías
  // sueltas de la semilla inicial repiten las mismas familias con otro nombre:
  // si las de Almacén existen, se ofrecen solo esas para no clasificar doble.
  const todas = categorias.data ?? []
  const deAlmacen = todas.filter((c) => c.codigo.startsWith('ALM_'))
  // Las de la oficina (ADM_…) no se mezclan con las del taller (pedido 24 de
  // Administración): el insumo nuevo de oficina elige solo entre ellas.
  const deOficina = todas.filter((c) => esCategoriaDeOficina(c.codigo))
  const delTaller = todas.filter((c) => !esCategoriaDeOficina(c.codigo))
  return {
    areas: (areas.data ?? []).flatMap((a) => (a.requerimiento ? [{ id: a.id, codigo: a.codigo, nombre: a.nombre, requerimiento: a.requerimiento }] : [])),
    unidades: unidades.data ?? [],
    categorias: deAlmacen.length > 0 ? deAlmacen : delTaller,
    categoriasDeOficina: deOficina,
    materiales,
    codigos,
  }
}

/**
 * Lo que el supervisor no lee de cada insumo de sus RQ (migración
 * 20261126332000): el visto de Requerimientos si se pasa del metrado, la fecha en que
 * se espera su compra y quién lo recibió del almacén. De la compra, solo la
 * fecha: ni proveedor ni precio. La base da solo los RQ del área de quien mira.
 * La llave es `requerimiento:item`.
 */
export type SeguimientoDelInsumo = {
  visto_diseno: string | null
  fecha_esperada: string | null
  recibido_por: string | null
  recibido_en: string | null
}

/** La función acepta hasta 500 RQ por llamada. */
const RQ_POR_SEGUIMIENTO = 500

export async function seguimientoDeInsumos(ids: string[]): Promise<Map<string, SeguimientoDelInsumo>> {
  const porInsumo = new Map<string, SeguimientoDelInsumo>()
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return porInsumo
  const supabase = await createClient()
  const tandas: string[][] = []
  for (let i = 0; i < unicos.length; i += RQ_POR_SEGUIMIENTO) tandas.push(unicos.slice(i, i + RQ_POR_SEGUIMIENTO))
  // Una fila por insumo: 500 RQ pasan de mil, y Supabase corta en mil sin avisar.
  const respuestas = await Promise.all(
    tandas.map((tanda) => todasLasFilas(() => supabase.rpc('seguimiento_de_insumos', { p_ids: tanda }), ['requerimiento_id', 'item'])),
  )
  for (const { data, error } of respuestas) {
    if (error) throw new Error(`No se pudo leer cómo va cada insumo: ${error.message}`)
    for (const f of data) {
      if (!f.requerimiento_id || f.item == null) continue
      porInsumo.set(`${f.requerimiento_id}:${f.item}`, {
        visto_diseno: f.visto_diseno,
        fecha_esperada: f.fecha_esperada,
        recibido_por: f.recibido_por,
        recibido_en: f.recibido_en,
      })
    }
  }
  return porInsumo
}

/** Un insumo pedido para una OT, como lo ve el colaborador de Diseño: sin su trayecto. */
export type InsumoPedidoDeLaOt = {
  id: string
  requerimiento: string
  item: number
  descripcion: string
  /** El código del catálogo; vacío en un material nuevo que Almacén todavía no revisó. */
  codigo: string | null
  grupo: string
  unidad: string
  especificacion: string | null
  cantidad: number
  pedido_en: string
}

/**
 * Lo que se pidió para el código interno de una OT, lo más nuevo primero
 * (observaciones de los colaboradores de Diseño, 2026-12-07): el N.º del RQ,
 * el insumo, su grupo, su unidad, su especificación y la cantidad. Sin los RQ
 * anulados y sin el trayecto del material, que es de Requerimientos, Almacén y
 * Logística. Todas las filas, de a mil.
 */
export async function insumosPedidosDelCodigo(codigo: string): Promise<InsumoPedidoDeLaOt[]> {
  const supabase = await createClient()
  const { data: filas, error } = await todasLasFilas(
    () =>
      supabase
        .from('requerimientos')
        .select(
          'id, numero, creado_en, lineas:requerimiento_lineas(id, item, descripcion, cantidad, material:materiales(codigo, especificacion_tecnica), unidad:unidades_medida(codigo), categoria:categorias_material(nombre))',
        )
        .eq('codigo_interno', codigo)
        // Lo de la OT: el RQ de Administración con ese código no es material de la unidad.
        .eq('tipo', 'OPERACION')
        .neq('estado', 'ANULADO'),
    ['creado_en.desc', 'id'],
  )
  if (error) throw new Error(`No se pudo leer lo pedido para el código ${codigo}: ${error.message}`)
  return filas.flatMap((r) =>
    [...(r.lineas ?? [])]
      .sort((a, b) => a.item - b.item)
      .map((l) => ({
        id: l.id,
        requerimiento: r.numero,
        item: l.item,
        descripcion: l.descripcion,
        codigo: l.material?.codigo ?? null,
        grupo: l.categoria?.nombre ?? '',
        unidad: l.unidad?.codigo ?? '',
        especificacion: l.material?.especificacion_tecnica ?? null,
        cantidad: Number(l.cantidad),
        pedido_en: r.creado_en,
      })),
  )
}

/** Las áreas que piden por requerimiento, para el buscador de la lista (pedido 23 de Administración). */
export async function areasQuePiden(): Promise<AreaParaRequerimiento[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('areas').select('id, codigo, nombre, requerimiento').eq('activo', true).not('requerimiento', 'is', null).order('nombre')
  if (error) throw new Error(`No se pudieron leer las áreas: ${error.message}`)
  return (data ?? []).flatMap((a) => (a.requerimiento ? [{ id: a.id, codigo: a.codigo, nombre: a.nombre, requerimiento: a.requerimiento }] : []))
}

export type RequerimientoDeReporte = {
  id: string
  numero: string
  creado_en: string
  estado: string
  codigo_interno: string | null
  justificacion: string
  fecha_requerida: string | null
  area: string | null
  insumos: { item: number; descripcion: string; cantidad: number; unidad: string | null; oc: string | null }[]
}

/**
 * Los requerimientos de un tipo registrados en el periodo, para el reporte de
 * oficina o de planta (pedido 25 de Administración, entrega 3). Con el área y
 * el código que se buscan en la lista. Lee de mil en mil, hasta 2000.
 */
export async function requerimientosDelPeriodo(opciones: {
  tipo: 'OPERACION' | 'ADMINISTRACION'
  desde: string
  hasta: string
  area?: string
  buscar?: string
}): Promise<{ filas: RequerimientoDeReporte[]; tope: boolean }> {
  const TOPE = 2000
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(() => {
    let consulta = supabase
      .from('requerimientos')
      .select(
        'id, numero, creado_en, estado, codigo_interno, justificacion, fecha_requerida, area:areas(nombre), lineas:requerimiento_lineas(item, descripcion, cantidad, unidad:unidades_medida(codigo), orden_compra:ordenes_compra_materiales(numero, referencia))',
      )
      .eq('tipo', opciones.tipo)
      .gte('creado_en', opciones.desde)
      .lt('creado_en', opciones.hasta)
    if (opciones.area) consulta = consulta.eq('area_id', opciones.area)
    if (opciones.buscar) consulta = consulta.ilike('codigo_interno', `%${sinComodines(opciones.buscar)}%`)
    return consulta
  }, ['creado_en', 'id'])
  if (error) throw new Error(`No se pudieron leer los requerimientos del periodo: ${error.message}`)
  const filas = data ?? []
  return {
    tope: filas.length > TOPE,
    filas: filas.slice(0, TOPE).map((r) => ({
      id: r.id,
      numero: r.numero,
      creado_en: r.creado_en,
      estado: r.estado,
      codigo_interno: r.codigo_interno,
      justificacion: r.justificacion,
      fecha_requerida: r.fecha_requerida,
      area: r.area?.nombre ?? null,
      insumos: [...(r.lineas ?? [])]
        .sort((a, b) => a.item - b.item)
        .map((l) => ({
          item: l.item,
          descripcion: l.descripcion,
          cantidad: Number(l.cantidad),
          unidad: l.unidad?.codigo ?? null,
          oc: l.orden_compra ? nombreDeOc(l.orden_compra) : null,
        })),
    })),
  }
}
