import 'server-only'

import { z } from 'zod'

import { enlaces } from '@/lib/datos/facturacion'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { BUCKET_NOTAS_CREDITO, BUCKET_PAGOS_COMPRAS, BUCKET_PAGOS_FACTURAS } from '@/lib/dominio/finanzas'
import { lecturaDeFila, type LecturaFactura } from '@/lib/dominio/lectura-factura'
import { rucEsValido } from '@/lib/dominio/proveedores'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'
import type { Database, Tablas, Vistas } from '@/types/database'

type Funciones<T extends keyof Database['public']['Functions']> = Database['public']['Functions'][T]

/**
 * La factura de compra cubre una o varias OC del mismo proveedor, Adquisiciones
 * avisa si su total no calza con el de sus OC, y Tesorería la paga con su
 * voucher (migración 20261015122000).
 */

const esquemaOrdenes = z.array(
  z.object({
    id: z.guid(),
    numero: z.string().nullable(),
    referencia: z.string(),
    moneda: z.string(),
    total: z.coerce.number(),
    /** El total sin lo que Logística dijo que ya no llega: contra eso se mira si la factura calza (migración 20270122100500). */
    se_paga: z.coerce.number().optional(),
    /** De esta OC no llegó todo, y sus facturas y boletas pasan o pueden pasar de lo que sí llegó. */
    no_llego_todo: z.boolean().optional(),
    cobra_de_mas: z.boolean().optional(),
    /** De la que no llegó todo: lo que falta facturar de lo que sí llegó, y si lo facturado ya pasa de eso. */
    falta_facturar: z.coerce.number().nullish(),
    facturado_pasa: z.boolean().optional(),
    /** Algo suyo se le devolvió al proveedor sin reposición, y la factura tiene una nota de crédito que no es por lo que no llegó. */
    con_devuelto: z.boolean().optional(),
    con_otra_nota: z.boolean().optional(),
    /** La factura ya tiene su nota de crédito por lo que no llegó. */
    con_su_nota: z.boolean().optional(),
    sin_precio: z.boolean(),
    con_factura: z.boolean(),
    numero_ot: z.string().nullable(),
    /** Esta factura cubre solo una parte de la OC (migración 20261016701000). */
    parcial: z.boolean().default(false),
    /** Lo que ya está facturado de la OC en otras facturas registradas. */
    facturado_otras: z.coerce.number().default(0),
    /** `parte`: lo que cada una cubre de esta OC, de su `total`; null si va en otra moneda. */
    otras_facturas: z
      .array(z.object({ numero_documento: z.string(), parcial: z.boolean(), total: z.coerce.number(), parte: z.coerce.number().nullable() }))
      .default([]),
    /** La aprobación de Gerencia: la factura de una OC por aprobar no se paga (migración 20261027100000). */
    aprobacion: z.string().nullable().default(null),
  }),
)
export type OrdenDeFactura = z.infer<typeof esquemaOrdenes>[number]
export type ControlDeFactura = { ordenes: OrdenDeFactura[]; total_oc: number | null; diferencia: number | null; control: string }

/** Las OC de cada factura y si su total calza con el de ellas. */
export async function controlDeFacturas(ids: string[]): Promise<Map<string, ControlDeFactura>> {
  const mapa = new Map<string, ControlDeFactura>()
  if (ids.length === 0) return mapa
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('adquisiciones_control', { p_ids: ids })
  if (error) throw new Error(`No se pudo comparar las facturas con sus OC: ${error.message}`)
  for (const f of data ?? []) {
    if (!f.adquisicion_id) continue
    mapa.set(f.adquisicion_id, {
      ordenes: esquemaOrdenes.parse(f.ordenes ?? []),
      total_oc: f.total_oc === null ? null : Number(f.total_oc),
      diferencia: f.diferencia === null ? null : Number(f.diferencia),
      control: f.control ?? 'SIN_OC',
    })
  }
  return mapa
}

/** Una OC que espera su factura, como la trae `compras_sin_factura`. */
export type CompraSinFactura = {
  orden_compra_id: string
  numero: string | null
  proveedor: string
  referencia: string
  moneda: string
  total: number
  sin_precio: boolean
  condicion_pago: string
  numero_ot: string | null
  orden_id: string | null
  creado_en: string
  en_borrador: boolean
  /** Lo que ya está facturado de ella en facturas que la cubren en parte (migración 20261016701000), sin `notas`. */
  facturado: number
  /** Las notas de crédito de esas facturas por lo que no llegó: eso ya no está facturado (migración 20270122100500). */
  notas: number
  /** Las facturas registradas que ya la cubren en parte. */
  facturas: string[]
  /** El RUC de su proveedor en el padrón: la factura se liga solo a las OC de su RUC (migración 20261022170000). */
  ruc: string | null
  /**
   * Tesorería le registró un pago que sigue vigente, aunque ya lo haya descontado otra factura: con él, una
   * factura parcial de varias OC no se registra (`factura_que_no_toma_lo_pagado_a_cuenta`, regla 24), y el
   * formulario lo dice antes (entrega 24B).
   */
  con_pago_vigente: boolean
}

/** El RUC del proveedor de cada OC, si está en el padrón y es un RUC (como `public.ruc_de_la_compra`). */
async function rucsDeCompras(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await supabase
    .from('ordenes_compra_materiales')
    .select('id, padron:proveedores(numero_documento)')
    .in('id', ids)
  if (error) throw new Error(`No se pudo leer el RUC del proveedor de cada OC: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((c) => {
      const ruc = c.padron?.numero_documento?.trim() ?? ''
      return rucEsValido(ruc) ? [[c.id, ruc] as const] : []
    }),
  )
}

const esquemaFacturadas = z.array(z.object({ numero_documento: z.string() }))

/**
 * Las OC aprobadas que van con factura y esperan su factura: ninguna factura
 * registrada las cubre, o las que hay las cubren solo en parte.
 */
export async function comprasSinFactura(): Promise<CompraSinFactura[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_sin_factura')
  if (error) throw new Error(`No se pudieron leer las OC que esperan su factura: ${error.message}`)
  const ids = (data ?? []).flatMap((c) => (c.orden_compra_id ? [c.orden_compra_id] : []))
  const facturadas = ids.length ? await supabase.rpc('facturado_de_compras', { p_ids: ids }) : { data: [], error: null }
  if (facturadas.error) throw new Error(`No se pudo leer lo facturado de cada OC: ${facturadas.error.message}`)
  const [rucDe, vigentes] = await Promise.all([
    rucsDeCompras(supabase, ids),
    ids.length
      ? supabase.from('pagos_orden_compra').select('orden_compra_id').in('orden_compra_id', ids).is('anulado_en', null)
      : Promise.resolve({ data: [] as { orden_compra_id: string }[], error: null }),
  ])
  if (vigentes.error) throw new Error(`No se pudo leer lo que Tesorería pagó de cada OC: ${vigentes.error.message}`)
  const conPago = new Set((vigentes.data ?? []).map((p) => p.orden_compra_id))
  const facturadoDe = new Map(
    (facturadas.data ?? []).flatMap((f) =>
      f.orden_compra_id
        ? [[f.orden_compra_id, { facturado: Math.round((Number(f.facturado ?? 0) - Number(f.notas ?? 0)) * 100) / 100, notas: Number(f.notas ?? 0), facturas: esquemaFacturadas.catch([]).parse(f.facturas).map((x) => x.numero_documento) }] as const]
        : [],
    ),
  )
  return (data ?? []).flatMap((c) =>
    c.orden_compra_id
      ? [{
          orden_compra_id: c.orden_compra_id,
          numero: c.numero,
          proveedor: c.proveedor ?? '',
          referencia: c.referencia ?? '',
          moneda: c.moneda ?? 'PEN',
          total: Number(c.total ?? 0),
          sin_precio: Boolean(c.sin_precio),
          condicion_pago: c.condicion_pago ?? 'CONTADO',
          numero_ot: c.numero_ot,
          orden_id: c.orden_id,
          creado_en: c.creado_en ?? '',
          en_borrador: Boolean(c.en_borrador),
          facturado: facturadoDe.get(c.orden_compra_id)?.facturado ?? 0,
          notas: facturadoDe.get(c.orden_compra_id)?.notas ?? 0,
          facturas: facturadoDe.get(c.orden_compra_id)?.facturas ?? [],
          ruc: rucDe.get(c.orden_compra_id) ?? null,
          con_pago_vigente: conPago.has(c.orden_compra_id),
        }]
      : [],
  )
}

/**
 * La factura de una OC con boleta que se dio por pagada fuera del sistema: no se
 * paga hasta que Contabilidad diga si esa OC ya se pagó o si falta pagarla
 * (migración 20261022175000).
 */
/** `desde`: el día que se emitió la OC; lo pagado fuera no puede ser de antes. */
export type EsperaDeLaFactura = { ordenCompraId: string; compra: string; total: number; moneda: string; desde: string | null }

/** De estas facturas (o de todas, con `null`), las que esperan a Contabilidad y por qué OC. */
async function facturasEnEspera(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[] | null): Promise<Map<string, EsperaDeLaFactura>> {
  if (ids?.length === 0) return new Map()
  const { data, error } = await supabase.rpc('facturas_en_espera', { p_facturas: ids })
  if (error) throw new Error(`No se pudo ver qué facturas esperan a Contabilidad: ${error.message}`)
  return new Map(
    (data ?? []).flatMap((f) =>
      f.adquisicion_id && f.orden_compra_id
        ? [
            [
              f.adquisicion_id,
              { ordenCompraId: f.orden_compra_id, compra: f.compra ?? 'OC', total: Number(f.total ?? 0), moneda: f.moneda ?? 'PEN', desde: f.desde ?? null },
            ] as const,
          ]
        : [],
    ),
  )
}

/** Una factura que Logística anexó a una OC, con su número y su fecha (migración 20261016702000). */
export type FacturaDeLogistica = {
  id: string
  orden_compra_id: string
  /** Quién la anexó: Logística, o el área que emitió la OC (migración 20261204800000). */
  anexa: string
  /** Cómo se nombra la OC (`nombreDeOc`): las de antes de la serie no tienen número. */
  oc: string
  proveedor: string
  nombre_archivo: string
  /** Null en las anexadas antes del 2026-10-16, que se subieron sin número. */
  numero: string | null
  fecha: string | null
  /**
   * Ya tiene su factura en Adquisiciones, registrada o en borrador: la eligió, o
   * tiene su número y el proveedor de su OC aunque se escribieran de otra forma
   * (`situacion_de_facturas_anexadas`, migración 20261020210000). No se ofrece:
   * se registraría dos veces.
   */
  registrada: boolean
  /** El proveedor de otra factura de Adquisiciones con su mismo número: que Contabilidad mire antes de registrarla. */
  mismoNumero: string | null
  /**
   * La factura completa que su OC con boleta ya tiene registrada, de otro anexo:
   * la base no deja registrar una segunda (casi siempre es la misma con el número
   * mal escrito, y se corrige esa).
   */
  facturaDeLaOc: string | null
  /**
   * Su OC con boleta ya tiene un pago directo de Tesorería vigente: registrada,
   * la factura toma ese pago y solo debe lo que le falte (migración
   * 20261020210000). Contabilidad lo sabe antes de registrarla.
   */
  pagadaDirecto: boolean
  /** La moneda de su OC: si la factura va en otra, no toma sola lo pagado por la boleta. */
  monedaOc: string
  /** El RUC del proveedor de su OC, si está en el padrón: es el de la factura. */
  ruc: string | null
}

/**
 * Las facturas que Logística anexó a sus OC, de la más nueva a la más vieja,
 * y si Contabilidad ya las registró en Adquisiciones. Las que esperan su
 * registro son las que Contabilidad elige al registrar el comprobante.
 */
export async function facturasDeLogistica(): Promise<FacturaDeLogistica[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('documentos_compra_material')
    .select('id, orden_compra_id, nombre_archivo, numero_documento, fecha_emision, oc:ordenes_compra_materiales(numero, referencia, proveedor, moneda, area:areas!ordenes_compra_materiales_area_id_fkey(nombre))')
    .eq('tipo', 'FACTURA')
    .is('anulado_en', null)
    .order('creado_en', { ascending: false })
    .limit(300)
  if (error) throw new Error(`No se pudieron leer las facturas que anexó Logística: ${error.message}`)
  const documentos = data ?? []
  // La regla vive en la base: es la misma que cierra el pago directo de la OC con boleta.
  const { data: situacion, error: errorSituacion } = documentos.length
    ? await supabase.rpc('situacion_de_facturas_anexadas', { p_documentos: documentos.map((d) => d.id) })
    : { data: [], error: null }
  if (errorSituacion) throw new Error(`No se pudo ver qué facturas de Logística ya se registraron: ${errorSituacion.message}`)
  const rucDe = await rucsDeCompras(supabase, [...new Set(documentos.map((d) => d.orden_compra_id))])
  const situacionDe = new Map((situacion ?? []).flatMap((r) => (r.documento ? [[r.documento, r] as const] : [])))
  return documentos.map((d) => ({
    id: d.id,
    orden_compra_id: d.orden_compra_id,
    anexa: d.oc?.area?.nombre ?? 'Logística',
    oc: d.oc ? nombreDeOc(d.oc) : 'OC',
    proveedor: d.oc?.proveedor ?? '',
    nombre_archivo: d.nombre_archivo,
    numero: d.numero_documento,
    fecha: d.fecha_emision,
    registrada: situacionDe.get(d.id)?.registrada ?? false,
    mismoNumero: situacionDe.get(d.id)?.mismo_numero ?? null,
    facturaDeLaOc: situacionDe.get(d.id)?.factura_de_la_oc ?? null,
    pagadaDirecto: situacionDe.get(d.id)?.pagada_directo ?? false,
    monedaOc: d.oc?.moneda ?? 'PEN',
    ruc: rucDe.get(d.orden_compra_id) ?? null,
  }))
}

/** El PDF de cada comprobante: el que subió Contabilidad o la factura que adjuntó Logística a la compra. */
export async function enlacesDeComprobantes(
  filas: { id: string; ruta_storage: string | null; documento_compra_id: string | null }[],
): Promise<Map<string, string>> {
  const supabase = await createClient()
  const idsDocumentos = filas.flatMap((f) => (f.documento_compra_id ? [f.documento_compra_id] : []))
  const documentos = idsDocumentos.length
    ? await supabase.from('documentos_compra_material').select('id, ruta_storage').in('id', idsDocumentos)
    : { data: [], error: null }
  if (documentos.error) throw new Error('No se pudieron leer las facturas que adjuntó Logística.')
  const rutaDocumento = new Map((documentos.data ?? []).map((d) => [d.id, d.ruta_storage]))
  const [propios, deLogistica] = await Promise.all([
    enlaces('comprobantes-financieros', filas.map((f) => f.ruta_storage)),
    enlaces('documentos-compras', [...rutaDocumento.values()]),
  ])
  const mapa = new Map<string, string>()
  for (const f of filas) {
    const url = f.ruta_storage
      ? propios.get(f.ruta_storage)
      : f.documento_compra_id
        ? deLogistica.get(rutaDocumento.get(f.documento_compra_id) ?? '')
        : undefined
    if (url) mapa.set(f.id, url)
  }
  return mapa
}

/** Un RQ que la OC atiende con alguno de sus insumos (RQ-0001-2026, RQA-…). */
export type RqDeCompra = { id: string; numero: string; codigo_interno: string }

/** Una OC en la tabla de Adquisiciones: su número, su total, su código y los RQ que atiende. */
export type OcEnTabla = {
  id: string
  /** Null en las OC de antes de la serie OC-…-MW: se nombran con `nombreDeOc`. */
  numero: string | null
  /** La cotización o la proforma del proveedor; no es el número de la OC. */
  referencia: string
  moneda: string
  total: number
  sin_precio: boolean
  numero_ot: string | null
  /** El de la OC o, si junta insumos de varios RQ, el de cada uno. */
  codigos: string[]
  requerimientos: RqDeCompra[]
}

/** Una factura en la tabla, con su PDF, el aviso de monto, lo pagado y cada voucher vigente. */
export type FacturaEnTabla = {
  id: string
  tipo: string
  proveedor: string
  /** El RUC de quien la emitió; null en las registradas antes del 22/10/2026 (migración 20261022170000). */
  ruc_proveedor: string | null
  numero_documento: string
  fecha_emision: string
  fecha_vencimiento: string
  moneda: string
  total: number
  condicion_pago: string
  estado: string
  registrado_por: string | null
  observacion: string | null
  url: string | null
  control: ControlDeFactura | null
  /** Lo que el detector leyó de la factura al registrarla; null si no la pudo leer. */
  lectura: LecturaFactura | null
  pagado: number | null
  saldo: number | null
  pagos: PagoDeFactura[]
  enEspera: EsperaDeLaFactura | null
  /** Contabilidad la anuló (migración 20270122110000): cuándo, quién, por qué y de qué OC era. */
  anulada: { en: string; por: string | null; motivo: string; ordenes: { id: string; numero: string | null; nombre: string }[] } | null
}

/** Lo que muestra la tabla: cada factura con sus OC, y las OC que todavía esperan la suya. */
export type TablaDeAdquisiciones = {
  facturas: { factura: FacturaEnTabla; ordenes: OcEnTabla[] }[]
  sinFactura: { compra: CompraSinFactura; orden: OcEnTabla }[]
}

/** De a tandas, para no alargar la URL con cientos de identificadores. */
async function enTandas<T>(ids: string[], leer: (tanda: string[]) => Promise<T[]>): Promise<T[]> {
  const filas: T[] = []
  for (let i = 0; i < ids.length; i += 150) filas.push(...(await leer(ids.slice(i, i + 150))))
  return filas
}

/**
 * Los pagos de una factura, con el pago por la boleta del que salió el que tomó
 * del pago directo. `monto_de_la_boleta` va en el que Tesorería le pasó a mano
 * (al cambio, o descontado de lo pagado de más): lo que salió de la boleta, en
 * la moneda de la OC.
 */
const COLUMNAS_PAGO_FACTURA =
  'id, adquisicion_id, fecha, monto, monto_de_la_boleta, referencia, archivo_ruta, anulado_en, motivo_anulacion, pago_orden_compra_id, creado_en, nota_credito_id, boleta:pagos_orden_compra!pagos_adquisicion_pago_orden_compra_id_fkey(orden_compra_id, archivo_ruta, moneda, monto), nota:notas_credito_compra!pagos_adquisicion_nota_credito_id_fkey(numero, archivo_ruta, adquisicion_id)'

/**
 * El voucher de cada pago: el suyo o, si lo tomó de la boleta, el de ese pago.
 * Lo descontado de lo pagado de más lleva la nota de crédito, que la base
 * guarda en la primera fila del descuento: las demás filas del mismo descuento
 * (misma factura, mismo momento, a mano y sin archivo) muestran esa nota, no el
 * voucher de su pago.
 */
async function conVouchers(
  // Sin voucher, el pago de la boleta que Contabilidad anotó como hecho fuera del sistema (migración 20261022175000).
  // Lo que bajó una nota de crédito lleva su nota (migración 20261022190000).
  pagos: (PagoFacturaFila & {
    boleta: { orden_compra_id: string; archivo_ruta: string | null; moneda: string; monto: number } | null
    nota: { numero: string; archivo_ruta: string; adquisicion_id: string } | null
  })[],
): Promise<PagoDeFactura[]> {
  const [propios, deLaBoleta, deLaNota] = await Promise.all([
    enlaces(BUCKET_PAGOS_FACTURAS, pagos.map((p) => p.archivo_ruta)),
    enlaces(BUCKET_PAGOS_COMPRAS, pagos.map((p) => p.boleta?.archivo_ruta ?? null)),
    enlaces(BUCKET_NOTAS_CREDITO, pagos.map((p) => p.nota?.archivo_ruta ?? null)),
  ])
  const notas = pagos.filter((p) => p.pago_orden_compra_id && p.monto_de_la_boleta !== null && p.archivo_ruta)
  const notaDe = (p: PagoFacturaFila) =>
    p.pago_orden_compra_id && p.monto_de_la_boleta !== null
      ? (notas.find((n) => n.adquisicion_id === p.adquisicion_id && n.creado_en === p.creado_en) ?? null)
      : null
  return pagos.map(({ boleta, nota: notaCredito, ...p }) => {
    const nota = p.archivo_ruta ? null : notaDe(p)
    const ruta = p.archivo_ruta ?? nota?.archivo_ruta ?? null
    return {
      ...p,
      url:
        (notaCredito
          ? deLaNota.get(notaCredito.archivo_ruta)
          : ruta
            ? propios.get(ruta)
            : boleta?.archivo_ruta && deLaBoleta.get(boleta.archivo_ruta)) || null,
      esNota: Boolean(p.pago_orden_compra_id && ruta),
      notaCredito: notaCredito ? { numero: notaCredito.numero, deOtraFactura: notaCredito.adquisicion_id !== p.adquisicion_id } : null,
      ordenCompraDeLaBoleta: boleta?.orden_compra_id ?? null,
      monedaDeLaBoleta: boleta?.moneda ?? null,
      montoDeLaBoletaEntero: boleta ? Number(boleta.monto) : null,
    }
  })
}

/**
 * La tabla de Adquisiciones: de cada factura, sus OC y de cada OC los RQ que
 * atiende, con el enlace al PDF de la factura y a cada voucher. Las OC que
 * esperan su factura van aparte, con sus RQ; si ya están en un borrador que se
 * lista, no se repiten.
 */
export async function tablaDeAdquisiciones(sinFactura: CompraSinFactura[]): Promise<TablaDeAdquisiciones> {
  const supabase = await createClient()
  const columnas =
    'id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, estado, registrado_por, observacion, ruta_storage, documento_compra_id, lectura_fuente, lectura_total, lectura_moneda, lectura_numero, lectura_ordenes, creado_en, anulada_en, motivo_anulacion, anulo:usuarios!adquisiciones_anulada_por_fkey(area:areas!usuarios_area_id_fkey(nombre), rol:roles(nombre))'
  // Las que esperan a Contabilidad salen aunque queden detrás de las cien más
  // nuevas: solo ella las saca de la espera, y Tesorería no las paga mientras tanto.
  // Las anuladas van aparte, las últimas: contadas entre las cien, sacaban de la vista a las que se pagan.
  const [{ data, error }, ultimasAnuladas, espera] = await Promise.all([
    supabase.from('adquisiciones').select(columnas).neq('estado', 'ANULADA').order('creado_en', { ascending: false }).limit(100),
    supabase.from('adquisiciones').select(columnas).eq('estado', 'ANULADA').order('anulada_en', { ascending: false }).limit(50),
    facturasEnEspera(supabase, null),
  ])
  const falla = error ?? ultimasAnuladas.error
  if (falla) throw new Error(`No se pudieron leer adquisiciones: ${falla.message}`)
  const faltan = [...espera.keys()].filter((id) => !(data ?? []).some((a) => a.id === id))
  const atrasadas = faltan.length ? await supabase.from('adquisiciones').select(columnas).in('id', faltan) : { data: [], error: null }
  if (atrasadas.error) throw new Error(`No se pudieron leer las facturas que esperan a Contabilidad: ${atrasadas.error.message}`)
  const filas = [...(data ?? []), ...(ultimasAnuladas.data ?? []), ...(atrasadas.data ?? [])].sort((a, b) => (a.creado_en < b.creado_en ? 1 : -1))
  const ids = filas.map((a) => a.id)
  // La anulada ya no se controla contra ninguna OC: solo se dice de cuáles era.
  const anuladas = filas.filter((a) => a.estado === 'ANULADA')
  const [controles, urls, saldos, pagos, quitadas] = await Promise.all([
    controlDeFacturas(filas.filter((a) => a.estado !== 'ANULADA').map((a) => a.id)),
    enlacesDeComprobantes(filas),
    ids.length ? supabase.from('v_cuentas_pagar').select('id, pagado, saldo').in('id', ids) : Promise.resolve({ data: [], error: null }),
    ids.length
      ? supabase
          .from('pagos_adquisicion')
          .select(COLUMNAS_PAGO_FACTURA)
          .in('adquisicion_id', ids)
          .is('anulado_en', null)
          .order('fecha')
      : Promise.resolve({ data: [], error: null }),
    anuladas.length
      ? supabase
          .from('adquisiciones_ordenes_compra')
          .select('adquisicion_id, quitada_en, orden:ordenes_compra_materiales(id, numero, referencia)')
          .in('adquisicion_id', anuladas.map((a) => a.id))
      : Promise.resolve({ data: [], error: null }),
  ])
  if (quitadas.error) throw new Error(`No se pudo leer de qué OC eran los comprobantes anulados: ${quitadas.error.message}`)
  if (saldos.error) throw new Error(`No se pudo leer lo pagado de cada factura: ${saldos.error.message}`)
  if (pagos.error) throw new Error(`No se pudieron leer los pagos de las facturas: ${pagos.error.message}`)
  const saldoDe = new Map((saldos.data ?? []).map((s) => [s.id, s]))
  const pagosConVoucher = await conVouchers(pagos.data ?? [])

  // El código interno de cada OC y los RQ que atiende, de todas las OC de la tabla.
  const idsOc = [
    ...new Set([...[...controles.values()].flatMap((c) => c.ordenes.map((o) => o.id)), ...sinFactura.map((c) => c.orden_compra_id)]),
  ]
  const { codigoDe, rqDe } = await codigoYRqDeOcs(idsOc)
  const oc = (o: { id: string; numero: string | null; referencia: string; moneda: string; total: number; sin_precio: boolean; numero_ot: string | null }): OcEnTabla => {
    const requerimientos = [...(rqDe.get(o.id)?.values() ?? [])].sort((a, b) => a.numero.localeCompare(b.numero))
    const propio = codigoDe.get(o.id)
    return {
      id: o.id,
      numero: o.numero,
      referencia: o.referencia,
      moneda: o.moneda,
      total: o.total,
      sin_precio: o.sin_precio,
      numero_ot: o.numero_ot,
      codigos: propio ? [propio] : [...new Set(requerimientos.map((r) => r.codigo_interno).filter(Boolean))].sort(),
      requerimientos,
    }
  }

  const facturas = filas.map((a) => {
    const control = controles.get(a.id) ?? null
    const cuenta = saldoDe.get(a.id)
    return {
      factura: {
        id: a.id,
        tipo: a.tipo,
        proveedor: a.proveedor,
        ruc_proveedor: a.ruc_proveedor,
        numero_documento: a.numero_documento,
        fecha_emision: a.fecha_emision,
        fecha_vencimiento: a.fecha_vencimiento,
        moneda: a.moneda,
        total: Number(a.total),
        condicion_pago: a.condicion_pago,
        estado: a.estado,
        registrado_por: a.registrado_por,
        observacion: a.observacion,
        url: urls.get(a.id) ?? null,
        control,
        lectura: lecturaDeFila(a),
        pagado: cuenta?.pagado == null ? null : Number(cuenta.pagado),
        saldo: cuenta?.saldo == null ? null : Number(cuenta.saldo),
        pagos: pagosConVoucher.filter((p) => p.adquisicion_id === a.id),
        enEspera: espera.get(a.id) ?? null,
        anulada: a.anulada_en
          ? {
              en: a.anulada_en,
              por: a.anulo?.area?.nombre ?? a.anulo?.rol?.nombre ?? null,
              motivo: a.motivo_anulacion ?? '',
              // Las que soltó al anularse; las que una corrección quitó antes ya no eran suyas.
              ordenes: (quitadas.data ?? [])
                .flatMap((q) => (q.adquisicion_id === a.id && q.quitada_en === a.anulada_en && q.orden ? [{ id: q.orden.id, numero: q.orden.numero, nombre: nombreDeOc(q.orden) }] : []))
                .sort((x, y) => x.nombre.localeCompare(y.nombre)),
            }
          : null,
      },
      ordenes: (control?.ordenes ?? []).map(oc),
    }
  })
  // La OC que está en un borrador sale bajo él; la que una factura registrada
  // cubre solo en parte sigue también entre las que esperan su factura.
  const listadas = new Set(facturas.filter((f) => f.factura.estado === 'BORRADOR').flatMap((f) => f.ordenes.map((o) => o.id)))
  return {
    facturas,
    sinFactura: sinFactura
      .filter((c) => !listadas.has(c.orden_compra_id))
      .map((c) => ({ compra: c, orden: oc({ ...c, id: c.orden_compra_id }) })),
  }
}

type CuentaPagarFila = Pick<
  Vistas<'v_cuentas_pagar'>,
  | 'id' | 'numero_ot' | 'proveedor' | 'numero_documento' | 'fecha_emision' | 'fecha_vencimiento' | 'moneda' | 'total'
  | 'pagado' | 'saldo' | 'condicion_pago' | 'tipo'
>
type PagoFacturaFila = Pick<
  Tablas<'pagos_adquisicion'>,
  | 'id' | 'adquisicion_id' | 'fecha' | 'monto' | 'monto_de_la_boleta' | 'referencia' | 'archivo_ruta' | 'anulado_en' | 'motivo_anulacion'
  | 'pago_orden_compra_id' | 'creado_en' | 'nota_credito_id'
>
/**
 * Un pago de la factura con su voucher. El que la factura tomó del pago por la
 * boleta de su OC (`pago_orden_compra_id`) lo anota el sistema: su voucher es el
 * de ese pago, y no se anula en la factura sino en la OC (migración 20261020210000).
 */
export type PagoDeFactura = PagoFacturaFila & {
  url: string | null
  /** Lo tomó de la boleta a mano con su nota de crédito o documento (la suya o la de su descuento): `url` lleva a ella. */
  esNota: boolean
  ordenCompraDeLaBoleta: string | null
  monedaDeLaBoleta: string | null
  /** El pago entero del que tomó (el de la boleta o el pago a cuenta), en la moneda de ese pago: anularlo anula todo. */
  montoDeLaBoletaEntero: number | null
  /**
   * Lo bajó una nota de crédito del proveedor: no es dinero que salió ni se anula
   * como un pago. La de su propia factura se quita anulando la nota en
   * Adquisiciones; la descontada de otra factura, en la tarjeta de las notas de
   * Cuentas por pagar. `url` lleva al PDF de la nota.
   */
  notaCredito: { numero: string; deOtraFactura: boolean } | null
}
/** Una cuenta activa del proveedor, para que Tesorería sepa a dónde transferir. */
export type CuentaDelProveedor = Pick<Tablas<'proveedor_cuentas'>, 'id' | 'banco' | 'numero_cuenta' | 'titular' | 'moneda'>
export type CuentaPorPagar = CuentaPagarFila & {
  url: string | null
  control: ControlDeFactura | null
  /** Lo que el detector leyó de la factura al registrarla; null si no la pudo leer. */
  lectura: LecturaFactura | null
  pagos: PagoDeFactura[]
  /**
   * Las cuentas del proveedor de sus OC. La factura sin OC no tiene a quién
   * buscar: solo guarda el nombre del proveedor, y por el nombre no se adivina
   * una cuenta a la que se le transfiere dinero.
   */
  cuentasProveedor: CuentaDelProveedor[]
  /** Espera que Contabilidad diga si su OC con boleta ya se pagó fuera: mientras, no se paga. */
  enEspera: EsperaDeLaFactura | null
  /** Los códigos internos de la factura, los de sus OC, y los de cada OC por su id. */
  codigos: string[]
  codigosPorOc: Map<string, string[]>
}

/** Las cuentas activas de esos proveedores, por proveedor. Sin `proveedores.ver_cuentas` no se piden. */
async function cuentasDeProveedores(proveedores: string[], verCuentas: boolean): Promise<Map<string, CuentaDelProveedor[]>> {
  const mapa = new Map<string, CuentaDelProveedor[]>()
  const unicos = [...new Set(proveedores)]
  if (!verCuentas || unicos.length === 0) return mapa
  const supabase = await createClient()
  const filas = await enTandas(unicos, async (tanda) => {
    const r = await supabase
      .from('proveedor_cuentas')
      .select('id, proveedor_id, banco, numero_cuenta, titular, moneda')
      .in('proveedor_id', tanda)
      .eq('activo', true)
      .order('creado_en')
    if (r.error) throw new Error(`No se pudieron leer las cuentas de los proveedores: ${r.error.message}`)
    return r.data ?? []
  })
  for (const { proveedor_id, ...c } of filas) mapa.set(proveedor_id, [...(mapa.get(proveedor_id) ?? []), c])
  return mapa
}

/**
 * El código interno propio de cada OC y los RQ que atiende, con el suyo: también
 * para quien no lee los requerimientos (`insumos_de_compras`).
 */
async function codigoYRqDeOcs(idsOc: string[]) {
  const supabase = await createClient()
  const [codigos, insumos] = await Promise.all([
    enTandas(idsOc, async (tanda) => {
      const r = await supabase.from('ordenes_compra_materiales').select('id, codigo_interno').in('id', tanda)
      if (r.error) throw new Error(`No se pudo leer el código interno de las OC: ${r.error.message}`)
      return r.data ?? []
    }),
    idsOc.length ? supabase.rpc('insumos_de_compras', { p_ids: idsOc }) : Promise.resolve({ data: [], error: null }),
  ])
  // Quien abre Cuentas por pagar sin leer las compras se queda sin los RQ, no sin la pantalla.
  if (insumos.error && insumos.error.code !== '42501') throw new Error(`No se pudo leer qué requerimiento atiende cada OC: ${insumos.error.message}`)
  const codigoDe = new Map(codigos.map((c) => [c.id, c.codigo_interno]))
  const rqDe = new Map<string, Map<string, RqDeCompra>>()
  for (const l of insumos.data ?? []) {
    if (!l.orden_compra_id || !l.requerimiento_id || !l.requerimiento) continue
    const deLaOc = rqDe.get(l.orden_compra_id) ?? new Map<string, RqDeCompra>()
    deLaOc.set(l.requerimiento_id, { id: l.requerimiento_id, numero: l.requerimiento, codigo_interno: l.codigo_interno ?? '' })
    rqDe.set(l.orden_compra_id, deLaOc)
  }
  return { codigoDe, rqDe }
}

/**
 * Los códigos internos de cada OC, como los muestra Adquisiciones: el suyo, o
 * los de los RQ que atiende. Vacío si no tiene ninguno.
 */
export async function codigosDeOcs(idsOc: string[]): Promise<Map<string, string[]>> {
  const unicos = [...new Set(idsOc)]
  if (unicos.length === 0) return new Map()
  const { codigoDe, rqDe } = await codigoYRqDeOcs(unicos)
  return new Map(
    unicos.map((id) => {
      const propio = codigoDe.get(id)
      const deLosRq = [...(rqDe.get(id)?.values() ?? [])].map((r) => r.codigo_interno).filter(Boolean)
      return [id, propio ? [propio] : [...new Set(deLosRq)].sort()]
    }),
  )
}

/** Cuántas facturas ya pagadas se muestran, de la más reciente a la más vieja. */
export const PAGADAS_A_LA_VISTA = 60

/**
 * Lo que Tesorería tiene que pagar: toda factura registrada en Adquisiciones,
 * al contado o a crédito, con sus OC, el aviso de monto, el PDF y cada pago con
 * su voucher (también los anulados, que quedan como evidencia).
 */
export async function cuentasPorPagar(verCuentas = false): Promise<CuentaPorPagar[]> {
  const supabase = await createClient()
  const columnas = 'id, numero_ot, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, pagado, saldo, condicion_pago, tipo'
  // Lo que falta pagar va entero, filtrado en la base; lo ya pagado, solo lo
  // último. Antes las dos iban juntas, de la más vieja a la más nueva y con
  // tope de 300: con el tiempo las pagadas viejas llenaban la lista y las
  // facturas nuevas por pagar, y su total, desaparecían sin aviso.
  const [pendientes, pagadas] = await Promise.all([
    supabase.from('v_cuentas_pagar').select(columnas).gt('saldo', 0).order('fecha_vencimiento'),
    supabase.from('v_cuentas_pagar').select(columnas).lte('saldo', 0)
      .order('fecha_emision', { ascending: false }).limit(PAGADAS_A_LA_VISTA),
  ])
  const error = pendientes.error ?? pagadas.error
  if (error) throw new Error(`No se pudieron leer las cuentas por pagar: ${error.message}`)
  const filas = [...(pendientes.data ?? []), ...(pagadas.data ?? [])]
  const ids = filas.flatMap((f) => (f.id ? [f.id] : []))
  const [pagos, comprobantes, controles, espera] = await Promise.all([
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('pagos_adquisicion')
        .select(COLUMNAS_PAGO_FACTURA)
        .in('adquisicion_id', tanda)
        .order('fecha')
      if (r.error) throw new Error(`No se pudieron leer los pagos de las facturas: ${r.error.message}`)
      return r.data ?? []
    }),
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('adquisiciones')
        .select('id, ruta_storage, documento_compra_id, lectura_fuente, lectura_total, lectura_moneda, lectura_numero, lectura_ordenes')
        .in('id', tanda)
      if (r.error) throw new Error(`No se pudieron leer las facturas: ${r.error.message}`)
      return r.data ?? []
    }),
    controlDeFacturas(ids),
    facturasEnEspera(supabase, ids),
  ])
  const [pagosConVoucher, pdfs] = await Promise.all([conVouchers(pagos), enlacesDeComprobantes(comprobantes)])
  const lecturas = new Map(comprobantes.map((a) => [a.id, lecturaDeFila(a)]))
  // El proveedor de la factura es el de sus OC: la factura solo guarda su nombre.
  const idsOc = [...new Set([...controles.values()].flatMap((c) => c.ordenes.map((o) => o.id)))]
  const proveedorDeOc = new Map<string, string>()
  // Los códigos internos de las OC van a la par del proveedor de cada una.
  const [ocs, codigosDe] = await Promise.all([
    verCuentas && idsOc.length > 0
      ? enTandas(idsOc, async (tanda) => {
          const r = await supabase.from('ordenes_compra_materiales').select('id, proveedor_id').in('id', tanda)
          if (r.error) throw new Error(`No se pudo leer el proveedor de las OC: ${r.error.message}`)
          return r.data ?? []
        })
      : Promise.resolve([]),
    codigosDeOcs(idsOc),
  ])
  for (const o of ocs) if (o.proveedor_id) proveedorDeOc.set(o.id, o.proveedor_id)
  const cuentas = await cuentasDeProveedores([...proveedorDeOc.values()], verCuentas)
  return filas.map((f) => {
    const control = (f.id && controles.get(f.id)) || null
    const proveedores = [...new Set((control?.ordenes ?? []).flatMap((o) => proveedorDeOc.get(o.id) ?? []))]
    const codigosPorOc = new Map((control?.ordenes ?? []).map((o) => [o.id, codigosDe.get(o.id) ?? []]))
    return {
      codigos: [...new Set([...codigosPorOc.values()].flat())].sort(),
      codigosPorOc,
      ...f,
      url: (f.id && pdfs.get(f.id)) || null,
      control,
      lectura: (f.id && lecturas.get(f.id)) || null,
      pagos: pagosConVoucher.filter((p) => p.adquisicion_id === f.id),
      cuentasProveedor: proveedores.flatMap((p) => cuentas.get(p) ?? []),
      enEspera: (f.id && espera.get(f.id)) || null,
    }
  })
}

type CompraConBoletaFila = Funciones<'compras_con_boleta_por_pagar'>['Returns'][number]
type PagoCompraFila = Pick<
  Tablas<'pagos_orden_compra'>,
  | 'id' | 'orden_compra_id' | 'fecha_pago' | 'moneda' | 'monto' | 'cancela' | 'cancela_sin_completar' | 'operacion'
  | 'comprobante_proveedor' | 'archivo_ruta' | 'anulado_en' | 'motivo_anulacion' | 'pagado_fuera'
>
/**
 * La boleta, nota de venta o recibo que Logística adjuntó a la OC, o el
 * comprobante que el proveedor entregó después y que la saca del pago directo:
 * la factura que anexó Logística o el que Contabilidad tiene en borrador.
 */
export type ComprobanteDeCompra = {
  id: string
  tipo: 'COMPROBANTE' | 'FACTURA' | 'BORRADOR'
  nombre: string
  numero: string | null
  url: string | null
  /** El borrador al que Contabilidad todavía no le subió su PDF. */
  sinPdf?: boolean
}
/**
 * Una factura que tomó parte de un pago por la boleta: la de la compra, sola o
 * al cambio, o otra factura del proveedor en que se descontó lo pagado de más
 * (undécima vuelta). `monto` va en la moneda de la factura; `deLaBoleta`, en la
 * de la OC.
 */
export type TomaDelPago = {
  id: string
  facturaId: string
  factura: string
  moneda: string
  monto: number
  deLaBoleta: number
  aMano: boolean
  /** La factura es de la compra (sola o al cambio); si no, otra del proveedor en que se descontó. */
  deLaCompra: boolean
}
type DevolucionFila = Pick<
  Tablas<'devoluciones_orden_compra'>,
  'id' | 'orden_compra_id' | 'fecha' | 'moneda' | 'monto' | 'operacion' | 'deja_pagada' | 'archivo_ruta' | 'anulado_en' | 'motivo_anulacion'
>
export type CompraConBoleta = CompraConBoletaFila & {
  pagos: (PagoCompraFila & { url: string | null; tomas: TomaDelPago[] })[]
  /** Lo que el proveedor devolvió de lo pagado por la boleta, con su constancia; las anuladas también. */
  devoluciones: (DevolucionFila & { url: string | null })[]
  comprobantes: ComprobanteDeCompra[]
  cuentasProveedor: CuentaDelProveedor[]
  /** Quién anexa sus documentos: Logística, o el área que emitió la OC (migración 20261204800000). */
  anexa: string
}

/**
 * Las OC con boleta que Tesorería paga directo, como la OS (migración
 * 20261020210000): con lo pagado y cada voucher, las facturas que tomaron cada
 * pago, lo que el proveedor devolvió con su constancia, la boleta que adjuntó
 * Logística (o el comprobante que llegó después, también el borrador de
 * Contabilidad con su PDF) y las cuentas del proveedor.
 */
export async function comprasConBoletaPorPagar(verCuentas: boolean): Promise<CompraConBoleta[]> {
  const supabase = await createClient()
  const { data, error } = await unaVez('compras_con_boleta_por_pagar')
  if (error) throw new Error(`No se pudieron leer las OC con boleta: ${error.message}`)
  const filas = data ?? []
  const ids = filas.flatMap((f) => (f.id ? [f.id] : []))
  const [pagos, devoluciones, comprobantes, cuentas, areas] = await Promise.all([
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('pagos_orden_compra')
        .select('id, orden_compra_id, fecha_pago, moneda, monto, cancela, cancela_sin_completar, operacion, comprobante_proveedor, archivo_ruta, anulado_en, motivo_anulacion, pagado_fuera')
        .in('orden_compra_id', tanda)
        .order('fecha_pago')
        .order('creado_en')
      if (r.error) throw new Error(`No se pudieron leer los pagos de las OC: ${r.error.message}`)
      return r.data ?? []
    }),
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('devoluciones_orden_compra')
        .select('id, orden_compra_id, fecha, moneda, monto, operacion, deja_pagada, archivo_ruta, anulado_en, motivo_anulacion')
        .in('orden_compra_id', tanda)
        .order('fecha')
        .order('creado_en')
      if (r.error) throw new Error(`No se pudieron leer las devoluciones de los proveedores: ${r.error.message}`)
      return r.data ?? []
    }),
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('documentos_compra_material')
        .select('id, orden_compra_id, tipo, nombre_archivo, numero_documento, ruta_storage')
        .in('orden_compra_id', tanda)
        .in('tipo', ['COMPROBANTE', 'FACTURA'])
        // El que Logística anuló ya no cuenta para el pago (migración 20261020210000).
        .is('anulado_en', null)
        .order('creado_en')
      if (r.error) throw new Error(`No se pudieron leer las boletas de las OC: ${r.error.message}`)
      return r.data ?? []
    }),
    cuentasDeProveedores(filas.flatMap((f) => (f.proveedor_id ? [f.proveedor_id] : [])), verCuentas),
    // La OC de un área la anexa el área, no Logística: el texto lo dice con su nombre.
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('ordenes_compra_materiales')
        .select('id, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)')
        .in('id', tanda)
        .not('area_id', 'is', null)
      if (r.error) throw new Error(`No se pudo leer el área de las OC: ${r.error.message}`)
      return r.data ?? []
    }),
  ])
  const areaDe = new Map(areas.flatMap((a) => (a.area?.nombre ? [[a.id, a.area.nombre] as const] : [])))
  // El borrador de Contabilidad: su PDF está en su bucket o es la factura que anexó Logística.
  const borrador = (f: CompraConBoletaFila, bucket: string) =>
    f.comprobante_en_camino_origen === 'BORRADOR' && f.comprobante_en_camino_bucket === bucket ? f.comprobante_en_camino_ruta : null
  // Las facturas que tomaron cada pago vigente, sola o a mano.
  const vigentes = pagos.flatMap((p) => (p.anulado_en ? [] : [p.id]))
  const tomas = await enTandas(vigentes, async (tanda) => {
    const r = await supabase
      .from('pagos_adquisicion')
      .select('id, adquisicion_id, pago_orden_compra_id, monto, monto_de_la_boleta, referencia, factura:adquisiciones!pagos_adquisicion_adquisicion_id_fkey(numero_documento, moneda)')
      .in('pago_orden_compra_id', tanda)
      .is('anulado_en', null)
      .order('creado_en')
    if (r.error) throw new Error(`No se pudo leer qué facturas tomaron los pagos de las OC: ${r.error.message}`)
    return r.data ?? []
  })
  const [vouchers, pdfs, borradores] = await Promise.all([
    enlaces(BUCKET_PAGOS_COMPRAS, [...pagos.map((p) => p.archivo_ruta), ...devoluciones.map((d) => d.archivo_ruta)]),
    enlaces('documentos-compras', [...comprobantes.map((b) => b.ruta_storage), ...filas.map((f) => borrador(f, 'documentos-compras'))]),
    enlaces('comprobantes-financieros', filas.map((f) => borrador(f, 'comprobantes-financieros'))),
  ])
  return filas.map((f) => {
    const propios = comprobantes.filter((b) => b.orden_compra_id === f.id)
    const rutaBorrador = f.comprobante_en_camino_origen === 'BORRADOR' ? f.comprobante_en_camino_ruta : null
    const enBorrador: ComprobanteDeCompra[] =
      f.comprobante_en_camino_origen === 'BORRADOR' && !propios.some((b) => b.ruta_storage === rutaBorrador)
        ? [
            {
              id: `borrador-${f.id}`,
              tipo: 'BORRADOR',
              nombre: 'Comprobante en borrador',
              numero: f.comprobante_en_camino,
              url: (rutaBorrador && (f.comprobante_en_camino_bucket === 'comprobantes-financieros' ? borradores : pdfs).get(rutaBorrador)) || null,
              sinPdf: !rutaBorrador,
            },
          ]
        : []
    return {
      ...f,
      pagos: pagos
        .filter((p) => p.orden_compra_id === f.id)
        .map((p) => ({
          ...p,
          url: (p.archivo_ruta && vouchers.get(p.archivo_ruta)) || null,
          tomas: tomas
            .filter((x) => x.pago_orden_compra_id === p.id)
            .map((x) => ({
              id: x.id,
              facturaId: x.adquisicion_id,
              factura: x.factura?.numero_documento ?? 'su factura',
              moneda: x.factura?.moneda ?? f.moneda ?? 'PEN',
              monto: Number(x.monto),
              deLaBoleta: Number(x.monto_de_la_boleta ?? x.monto),
              aMano: x.monto_de_la_boleta !== null,
              // La toma a mano lleva en la referencia si fue al cambio o descontada (`tomar_pago_de_la_boleta`).
              deLaCompra: x.monto_de_la_boleta === null || (x.referencia ?? '').startsWith('Tomado al cambio'),
            })),
        })),
      devoluciones: devoluciones.filter((d) => d.orden_compra_id === f.id).map((d) => ({ ...d, url: vouchers.get(d.archivo_ruta) ?? null })),
      comprobantes: [
        ...propios.map((b) => ({
          id: b.id,
          tipo: b.tipo === 'FACTURA' ? ('FACTURA' as const) : ('COMPROBANTE' as const),
          nombre: b.nombre_archivo,
          numero: b.numero_documento,
          url: pdfs.get(b.ruta_storage) ?? null,
        })),
        ...enBorrador,
      ],
      cuentasProveedor: (f.proveedor_id && cuentas.get(f.proveedor_id)) || [],
      anexa: (f.id && areaDe.get(f.id)) || 'Logística',
    }
  })
}

type CompraConFacturaFila = Funciones<'compras_con_factura_sin_registrar'>['Returns'][number]
/** Una factura que tomó parte de un pago a cuenta: cuál, de qué OC y cuánto, en la moneda del pago. */
export type TomaDelPagoACuenta = { factura_id: string; numero: string; ordenes: string; monto: number; de_su_oc: boolean }
/** Una factura del proveedor que tomaría hoy un pago a cuenta de la OC, en el orden del reparto. */
export type FacturaQueToma = { id: string; numero: string; ordenes: string; saldo: number; de_su_oc: boolean }
export type CompraConFacturaACuenta = CompraConFacturaFila & {
  /**
   * Lo pagado a cuenta, vigente o anulado, con su voucher y las facturas que lo tomaron. `tomas` en `null`: quien
   * mira no lee lo que tomaron las facturas (`adquisiciones.ver`), y la pantalla no lo afirma.
   */
  pagos: (PagoCompraFila & { url: string | null; tomas: TomaDelPagoACuenta[] | null })[]
  cuentasProveedor: CuentaDelProveedor[]
  /**
   * Las facturas registradas con saldo que tomarían hoy un pago a cuenta de esta
   * OC (`facturas_que_toman_el_pago_a_cuenta`, entrega 24B): la ventana las nombra
   * antes de pagar. `null` si no se pudo leer: la ventana lo dice, no las calla.
   */
  tomarian: FacturaQueToma[] | null
  /**
   * Lo que falta pagar de la OC, por su factura o a cuenta, sin el tope del pago a cuenta
   * (`lo_que_falta_pagar_de_las_compras`, entrega 24B). `null` si no se pudo leer: la fila usa `por_pagar`.
   */
  falta: number | null
}

/**
 * Las OC con factura aprobadas que Contabilidad todavía no registra (regla 24,
 * entrega 3 del plan de áreas conectadas pero independientes): Tesorería las
 * paga a cuenta con su voucher, y al registrarse la factura lo pagado ya
 * figura descontado. Con lo pagado y cada voucher, y las cuentas del proveedor.
 *
 * `verTomas`: quien mira lee las facturas y lo que tomaron (`adquisiciones.ver`, la política de
 * `pagos_adquisicion`); sin él la lectura vuelve vacía sin error, y la pantalla diría que todo sigue a
 * cuenta (Costos, auditoría de la 24B). `paga`: solo para quien paga se pregunta qué facturas tomarían el pago.
 */
export async function comprasConFacturaPorPagarACuenta(
  verCuentas: boolean,
  { verTomas, paga }: { verTomas: boolean; paga: boolean },
): Promise<CompraConFacturaACuenta[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_con_factura_sin_registrar')
  // Sin la función todavía en la base (la pantalla salió antes que la migración
  // de la entrega 3) no hay nada que pagar a cuenta; cualquier otro error sí se muestra.
  if (error?.code === 'PGRST202' || error?.code === '42883') return []
  if (error) throw new Error(`No se pudieron leer las OC con factura por registrar: ${error.message}`)
  const filas = data ?? []
  const ids = filas.flatMap((f) => (f.id ? [f.id] : []))
  // Qué facturas tomarían hoy un pago a cuenta de la OC que todavía se puede pagar (entrega 24B): depende solo de
  // la lista, así que va junto con los pagos y no después.
  const leerTomarian = Promise.all(
    filas.map(async (f) => {
      type Par = [string | null, FacturaQueToma[] | null]
      if (!f.id || f.cancelada || !paga) return [f.id, []] as Par
      const r = await supabase.rpc('facturas_que_toman_el_pago_a_cuenta', { p_compra: f.id })
      if (r.error) {
        console.error('No se pudieron leer las facturas que toman el pago a cuenta', r.error)
        return [f.id, null] as Par
      }
      return [
        f.id,
        (r.data ?? []).flatMap((x) =>
          x.adquisicion_id
            ? [{ id: x.adquisicion_id, numero: x.numero ?? 'sin número', ordenes: x.ordenes ?? '', saldo: Number(x.saldo ?? 0), de_su_oc: Boolean(x.de_su_oc) }]
            : [],
        ),
      ] as Par
    }),
  ).then((pares) => new Map<string | null, FacturaQueToma[] | null>(pares))
  // Lo que falta pagar de cada una sin el tope del pago a cuenta (entrega 24B).
  const leerFalta = ids.length === 0
    ? Promise.resolve(new Map<string, number>())
    : supabase.rpc('lo_que_falta_pagar_de_las_compras', { p_compras: ids }).then((r) => {
        // Sin la función (la base todavía sin la migración) la fila sigue con `por_pagar`, como en la 24A; otro error
        // se dice, como el de los pagos: con la cifra vieja la fila volvía a decir lo que la auditoría dio por malo.
        if (r.error?.code === 'PGRST202' || r.error?.code === '42883') return null
        if (r.error) throw new Error(`No se pudo leer lo que falta pagar de las OC a cuenta: ${r.error.message}`)
        return new Map((r.data ?? []).flatMap((x) => (x.orden_compra_id ? [[x.orden_compra_id, Number(x.falta ?? 0)] as const] : [])))
      })
  const [pagos, cuentas, tomarian, falta] = await Promise.all([
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('pagos_orden_compra')
        .select('id, orden_compra_id, fecha_pago, moneda, monto, cancela, cancela_sin_completar, operacion, comprobante_proveedor, archivo_ruta, anulado_en, motivo_anulacion, pagado_fuera')
        .in('orden_compra_id', tanda)
        .order('fecha_pago')
        .order('creado_en')
      if (r.error) throw new Error(`No se pudieron leer los pagos a cuenta de las OC: ${r.error.message}`)
      return r.data ?? []
    }),
    cuentasDeProveedores(filas.flatMap((f) => (f.proveedor_id ? [f.proveedor_id] : [])), verCuentas),
    leerTomarian,
    leerFalta,
  ])
  // Adónde fue cada pago: la factura que lo tomó y su OC.
  const [vouchers, tomas] = await Promise.all([
    enlaces(BUCKET_PAGOS_COMPRAS, pagos.map((p) => p.archivo_ruta)),
    verTomas
      ? tomasDeLosPagosACuenta(
          supabase,
          pagos.flatMap((p) => (p.anulado_en ? [] : [p.id])),
          new Map(pagos.map((p) => [p.id, p.orden_compra_id])),
        )
      : null,
  ])
  return filas.map((f) => ({
    ...f,
    pagos: pagos
      .filter((p) => p.orden_compra_id === f.id)
      .map((p) => ({ ...p, url: (p.archivo_ruta && vouchers.get(p.archivo_ruta)) || null, tomas: tomas ? (tomas.get(p.id) ?? []) : null })),
    cuentasProveedor: (f.proveedor_id && cuentas.get(f.proveedor_id)) || [],
    // Sin leer queda en `null` (no se pudo), no en «ninguna».
    tomarian: tomarian.has(f.id) ? (tomarian.get(f.id) ?? null) : [],
    falta: (f.id ? falta?.get(f.id) : undefined) ?? null,
  }))
}

/**
 * Las facturas que tomaron cada pago a cuenta (lo que la base anotó en
 * `pagos_adquisicion` con su `pago_orden_compra_id`), con el número de la factura
 * y sus OC. `de_su_oc`: la factura es de la OC que pagó; si no, el anticipo se
 * descontó de la factura de otra OC del mismo proveedor (regla 24).
 */
async function tomasDeLosPagosACuenta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[],
  ocDelPago: Map<string, string>,
): Promise<Map<string, TomaDelPagoACuenta[]>> {
  const mapa = new Map<string, TomaDelPagoACuenta[]>()
  if (ids.length === 0) return mapa
  const filas = await enTandas(ids, async (tanda) => {
    const r = await supabase
      .from('pagos_adquisicion')
      .select('pago_orden_compra_id, adquisicion_id, monto, monto_de_la_boleta, factura:adquisiciones!pagos_adquisicion_adquisicion_id_fkey(numero_documento, fecha_emision, creado_en)')
      .in('pago_orden_compra_id', tanda)
      .is('anulado_en', null)
      .order('creado_en')
    if (r.error) throw new Error(`No se pudo leer qué facturas tomaron lo pagado a cuenta: ${r.error.message}`)
    return r.data ?? []
  })
  const control = await controlDeFacturas([...new Set(filas.map((f) => f.adquisicion_id))])
  // En el orden en que la base las toma (por emisión): las de un mismo pago entran con la misma hora.
  const clave = (f: (typeof filas)[number]) => `${f.factura?.fecha_emision ?? ''}|${f.factura?.creado_en ?? ''}|${f.adquisicion_id}`
  filas.sort((a, b) => clave(a).localeCompare(clave(b)))
  for (const f of filas) {
    if (!f.pago_orden_compra_id) continue
    const ordenes = control.get(f.adquisicion_id)?.ordenes ?? []
    const lista = mapa.get(f.pago_orden_compra_id) ?? []
    lista.push({
      factura_id: f.adquisicion_id,
      numero: f.factura?.numero_documento ?? 'sin número',
      ordenes: ordenes.map((o) => nombreDeOc(o)).join(', '),
      // En la moneda del pago: lo pasado al cambio a una factura en otra moneda dice cuánto salió del pago.
      monto: Number(f.monto_de_la_boleta ?? f.monto),
      de_su_oc: ordenes.some((o) => o.id === ocDelPago.get(f.pago_orden_compra_id!)),
    })
    mapa.set(f.pago_orden_compra_id, lista)
  }
  return mapa
}

/** Lo pagado a cuenta que ninguna factura tomó todavía, por OC (`anticipos_sin_descontar`, entrega 24B). */
export type AnticipoSinDescontar = { orden_compra_id: string; oc: string; ruc: string | null; moneda: string; monto: number; ultimo_pago: string | null }

/**
 * Lo pagado a cuenta por cada OC con factura que ninguna factura del proveedor
 * tomó todavía: lo que la próxima factura de su RUC y moneda va a descontar.
 * Contabilidad lo ve al registrar la factura y en la fila de la OC. `null` si no
 * se pudo leer (o la base todavía no tiene la función): la pantalla no lo afirma.
 */
export async function anticiposSinDescontar(): Promise<AnticipoSinDescontar[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anticipos_sin_descontar')
  if (error) {
    // Sin la función (la base todavía sin la migración 20270127100000) no hay nada que decir; otro error sí se dice.
    if (error.code === 'PGRST202' || error.code === '42883') return []
    console.error('No se pudo leer lo pagado a cuenta sin descontar', error)
    return null
  }
  return (data ?? []).flatMap((a) =>
    a.orden_compra_id
      ? [{ orden_compra_id: a.orden_compra_id, oc: a.oc ?? 'OC', ruc: a.ruc, moneda: a.moneda ?? 'PEN', monto: Number(a.monto ?? 0), ultimo_pago: a.ultimo_pago }]
      : [],
  )
}

type ParteConBoletaFila = Funciones<'partes_con_boleta_por_pagar'>['Returns'][number]
type PagoDeLaParteFila = Pick<
  Tablas<'pagos_parte_con_boleta'>,
  'id' | 'documento_compra_id' | 'fecha_pago' | 'moneda' | 'monto' | 'operacion' | 'archivo_ruta' | 'anulado_en' | 'motivo_anulacion'
>
export type ParteConBoleta = ParteConBoletaFila & {
  /** El PDF de la boleta que anexó Logística. */
  url: string | null
  /** Cada pago con su voucher; los anulados también, tachados como evidencia. */
  pagosDeLaParte: (PagoDeLaParteFila & { url: string | null })[]
  cuentasProveedor: CuentaDelProveedor[]
}

/**
 * Las boletas de una parte de la OC que llega en partes (migración
 * 20261022200000): las que deben y las últimas pagadas, cada una con su PDF, sus
 * pagos con su voucher y las cuentas del proveedor. Lo demás de la OC se paga por
 * su factura, en «Facturas por pagar».
 */
export async function partesConBoletaPorPagar(verCuentas: boolean): Promise<ParteConBoleta[]> {
  const supabase = await createClient()
  const { data, error } = await unaVez('partes_con_boleta_por_pagar')
  if (error) throw new Error(`No se pudieron leer las boletas de una parte: ${error.message}`)
  const filas = data ?? []
  const ids = filas.flatMap((f) => (f.documento_id ? [f.documento_id] : []))
  const [pagos, cuentas] = await Promise.all([
    enTandas(ids, async (tanda) => {
      const r = await supabase
        .from('pagos_parte_con_boleta')
        .select('id, documento_compra_id, fecha_pago, moneda, monto, operacion, archivo_ruta, anulado_en, motivo_anulacion')
        .in('documento_compra_id', tanda)
        .order('fecha_pago')
        .order('creado_en')
      if (r.error) throw new Error(`No se pudieron leer los pagos de las boletas de una parte: ${r.error.message}`)
      return r.data ?? []
    }),
    cuentasDeProveedores(filas.flatMap((f) => (f.proveedor_id ? [f.proveedor_id] : [])), verCuentas),
  ])
  const [vouchers, pdfs] = await Promise.all([
    enlaces(BUCKET_PAGOS_COMPRAS, pagos.map((p) => p.archivo_ruta)),
    enlaces('documentos-compras', filas.map((f) => f.ruta)),
  ])
  return filas.map((f) => ({
    ...f,
    url: (f.ruta && pdfs.get(f.ruta)) || null,
    pagosDeLaParte: pagos.filter((p) => p.documento_compra_id === f.documento_id).map((p) => ({ ...p, url: vouchers.get(p.archivo_ruta) ?? null })),
    cuentasProveedor: (f.proveedor_id && cuentas.get(f.proveedor_id)) || [],
  }))
}
