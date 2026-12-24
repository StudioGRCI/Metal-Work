import 'server-only'

import { cambioDeLosServicios, type CambioDelServicio, COLUMNAS_DETRACCION, cargarTiposDetraccion, controlDocumentalDeServicios, cuentaParaLaMoneda, cuentasDeProveedores, detraccionDeFila, insumosPorCompra } from '@/lib/datos/logistica'
import { fechasCorregidas } from '@/lib/datos/plazos-compras'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { igvCompra, importeDeLinea, montosCompra } from '@/lib/dominio/compra-materiales'
import type { DetraccionDeServicio } from '@/lib/dominio/detraccion'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'

export type LineaParaAprobar = {
  /** Sin OT en la compra directa: va al almacén. */
  orden: string | null
  area: string | null
  material_codigo: string
  material: string
  unidad: string | null
  cantidad: number
  /** El precio sin IGV (o el final, si la compra es con boleta). */
  precio_unitario: number | null
  /** El precio como lo escribió Logística, si lo escribió con IGV (migración 20261203510000). */
  precio_con_igv?: number | null
  /** Lo que la línea suma a la orden: su base sin IGV, o lo que se paga si es con boleta. Null si no tiene precio. */
  importe?: number | null
  /**
   * Cuánto hay del material en el almacén, cuánto ya viene en otras OC aprobadas
   * y cuánto piden otras que esperan la aprobación (`stock_al_aprobar_compras`,
   * migración 20261120420000): para no aprobar dos veces la misma compra, ni
   * rechazar una creyendo que la otra ya viene. Vacío en la OS, o si no se pudo leer.
   */
  stock?: { existencia: number; en_camino: number; en_camino_ocs: string | null; por_aprobar: number; por_aprobar_ocs: string | null } | null
}

/** Una orden de compra (OC) o de servicio (OS) en la bandeja de Gerencia. */
export type CompraParaAprobar = {
  tipo: 'OC' | 'OS'
  id: string
  numero: string
  referencia: string
  /** La OC de antes de la serie: no tiene número de la casa, y `numero` trae la referencia del proveedor. */
  sin_numero: boolean
  /** Cómo se nombra en una frase: el número, o «OC sin número (ref. del proveedor …)». */
  nombre: string
  /** REQUERIMIENTO o DIRECTA en una compra; SERVICIO en una orden de servicio. */
  origen: string
  /** Por qué se compra sin requerimiento, o qué se hace en el servicio. */
  motivo: string | null
  proveedor: string
  proveedor_documento: string | null
  moneda: string
  /** Sin IGV. En la OC, el subtotal de su PDF: la misma cuenta que usan Tesorería y Contabilidad. */
  monto: number
  /** El IGV y el total con IGV, como saldrán en el PDF. Con boleta, o en la OS que no lleva IGV, el total es el monto. */
  igv: number
  total: number
  monto_pen: number | null
  condicion_pago: string
  dias_credito: number
  /** La que vale: la corregida, si Logística la corrigió (`documentos_por_aprobar`, 20261126946000). */
  fecha_estimada: string | null
  /** La que salió en el documento y su PDF, solo si se corrigió después. */
  fecha_del_documento: string | null
  aprobacion: string
  pedida_en: string | null
  emitida_por: string | null
  decidida_por: string | null
  decidida_en: string | null
  motivo_rechazo: string | null
  ordenes: string[]
  unidades: string[]
  lineas: LineaParaAprobar[]
  /** El de la orden misma, y en la de servicio también su detracción. Vacío si compra insumos de RQ: va el de cada uno, en `codigos`. */
  codigo_interno: string | null
  /** El código al que un área carga su OC ya tiene el costeo cerrado: lo congelado no cambia aunque se apruebe. */
  costeo_cerrado: boolean
  /** Los RQ cuyos insumos compra la OC, y el código interno de cada uno. Vacíos si no compra de un RQ. */
  requerimientos: string[]
  codigos: string[]
  detraccion: DetraccionDeServicio | null
  /** La OC va con factura (lleva IGV) o con boleta (no lo lleva). */
  con_factura: boolean
  /** La OC con factura, y la OS que Logística marcó así. */
  lleva_igv: boolean
  /** El área administrativa que la compra para su oficina (Administración, RR. HH., Contabilidad); `null` si es de Logística. */
  area_que_compra: string | null
  /**
   * En la OS, la cuenta del proveedor (pedido 16 de Administración): con banco
   * y número si quien mira lee las cuentas, `'TIENE'` si solo sabe que la tiene,
   * `'SIN_CUENTA'` si no tiene ninguna activa (la base no deja aprobarla) y
   * `null` en la OC o si no se pudo leer.
   */
  cuenta: { banco: string; numero: string; moneda: string } | 'TIENE' | 'SIN_CUENTA' | null
  /** Lo que la tarjeta muestra, como lo mandan «Aprobar» y «Rechazar» (`loQueSeVe`). */
  visto: string
}

export type ReglaAprobacion = {
  activa: boolean
  monto_desde: number
  rol_aprobador_id: string
  rol_aprobador: string | null
  actualizado_en: string
}

export type PuestoAprobador = { id: string; nombre: string }

/** Una OC aprobada (o sin aprobación) que todavía no llegó a Almacén: Gerencia la anula, o la base dice por qué ya no. */
export type CompraAnulable = {
  id: string
  /** Como la nombra la base: el número, o «OC sin número (ref. del proveedor …)». */
  numero: string
  /** La de antes de la serie, con su referencia aparte para la pantalla; false también si no se pudo leer. */
  sin_numero: boolean
  referencia: string | null
  proveedor: string
  moneda: string
  monto: number
  con_factura: boolean
  aprobacion: string
  aprobado_en: string | null
  creado_en: string | null
  recojo: string | null
  /** `DIRECTA` es la del almacén, o la de la oficina de su área; null si no se pudo leer. */
  origen: string | null
  /** El de la orden misma: el de la directa, que no lo toma de un requerimiento. */
  codigo_interno: string | null
  ordenes: string[]
  codigos: string[]
  /** Lo que impide anularla (algo entró, se recogió, se facturó o quedó pagado); null si se puede. */
  impide: string | null
  /** El área administrativa que la compró para su oficina; `null` si es de Logística. */
  area: string | null
  recibida_en: string | null
}

/** Las OC que el puesto que aprueba las compras puede anular hoy, y las que ya no, con su motivo. */
export async function cargarComprasAnulables(): Promise<CompraAnulable[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compras_que_se_pueden_anular')
  if (error) throw new Error(`No se pudieron leer las compras que se pueden anular: ${error.message}`)
  // La base ya la nombra «OC sin número (ref. del proveedor …)»; la pantalla pone
  // la referencia aparte, como en Facturas, para que no se parta en el teléfono.
  // Sin poder leerla, queda el nombre de la base.
  const ids = (data ?? []).flatMap((c) => (c.id ? [c.id] : []))
  const crudas = new Map<string, { numero: string | null; referencia: string; origen: string; codigo_interno: string | null; area: string | null; recibida_en: string | null }>()
  if (ids.length > 0) {
    const r = await supabase
      .from('ordenes_compra_materiales')
      .select('id, numero, referencia, origen, codigo_interno, recibida_en, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)')
      .in('id', ids)
    if (r.error) console.error('No se pudo leer la referencia de las compras que se pueden anular', r.error)
    for (const o of r.data ?? []) crudas.set(o.id, { numero: o.numero, referencia: o.referencia, origen: o.origen, codigo_interno: o.codigo_interno, area: o.area?.nombre ?? null, recibida_en: o.recibida_en })
  }
  return (data ?? []).map((c) => ({
    id: c.id ?? '',
    numero: c.numero ?? '',
    sin_numero: Boolean(c.id && crudas.has(c.id) && !crudas.get(c.id)?.numero),
    referencia: (c.id && crudas.get(c.id)?.referencia) || null,
    proveedor: c.proveedor ?? '',
    moneda: c.moneda ?? 'PEN',
    monto: Number(c.monto ?? 0),
    con_factura: c.con_factura ?? false,
    aprobacion: c.aprobacion ?? 'APROBADA',
    aprobado_en: c.aprobado_en,
    creado_en: c.creado_en,
    recojo: c.recojo,
    origen: (c.id && crudas.get(c.id)?.origen) || null,
    codigo_interno: (c.id && crudas.get(c.id)?.codigo_interno) || null,
    ordenes: c.ordenes ?? [],
    codigos: c.codigos ?? [],
    impide: c.impide,
    area: (c.id && crudas.get(c.id)?.area) || null,
    recibida_en: (c.id && crudas.get(c.id)?.recibida_en) || null,
  }))
}

/** ¿La persona en sesión es quien aprueba las compras? Lo decide la base. */
export async function esAprobadorDeCompras(): Promise<boolean> {
  const { data, error } = await unaVez('es_aprobador_compras')
  if (error) throw new Error(`No se pudo saber quién aprueba las compras: ${error.message}`)
  return data === true
}

/**
 * Cuáles de esos códigos tienen el costeo cerrado. Lo lee quien ve el margen (Gerencia); a los
 * demás la base no les da la fila, y sin leerlo la orden se decide igual: solo no lo dice.
 */
async function costeosCerrados(supabase: Awaited<ReturnType<typeof createClient>>, codigos: (string | null)[]): Promise<Set<string>> {
  const buscados = [...new Set(codigos.flatMap((c) => (c?.trim() ? [normalizarCodigo(c)] : [])))]
  if (buscados.length === 0) return new Set()
  const { data, error } = await supabase.from('codigo_interno_cierres').select('codigo').is('reabierto_en', null).in('codigo', buscados)
  if (error) console.error('Aprobación de compras: no se pudo leer si el costeo del código ya está cerrado.', error.message)
  return new Set((data ?? []).map((z) => z.codigo))
}

/**
 * Lo que la tarjeta muestra de una orden y se puede corregir mientras espera. Va con
 * «Aprobar» y «Rechazar», y la base no decide si ya es otra cosa: dice qué cambió
 * (`decidir_compra_segun_lo_visto` y `decidir_servicio_segun_lo_visto`, 20270110100000).
 * Lo que no se pudo leer no va, y no se compara.
 */
function loQueSeVe(
  c: { tipo: string | null; moneda: string | null; condicion_pago: string | null; dias_credito: number | null; fecha_estimada: string | null; lineas: unknown },
  monto: number,
  conFactura: boolean | undefined,
  servicio: { codigo_interno: string | null; lleva_igv: boolean; detraccion_afecta: boolean | null; detraccion_codigo: string | null; detraccion_motivo: string | null } | undefined,
  codigos: string[],
  codigoPropio: string | undefined,
): string {
  if (c.tipo === 'OS') {
    return JSON.stringify({
      // Vista sin código es '': no se aprueba si ya lo tiene.
      codigo: servicio && (servicio.codigo_interno ?? ''),
      lleva_igv: servicio?.lleva_igv,
      detraccion: servicio && { afecta: servicio.detraccion_afecta, codigo: servicio.detraccion_codigo, motivo: servicio.detraccion_motivo },
      fecha: c.fecha_estimada,
    })
  }
  return JSON.stringify({
    monto,
    moneda: c.moneda ?? 'PEN',
    con_factura: conFactura,
    condicion: c.condicion_pago ?? 'CONTADO',
    dias: c.dias_credito ?? 0,
    // Los de sus requerimientos: Requerimientos puede pasar uno a otra unidad mientras se mira.
    codigos,
    // El de la orden misma, que Logística o el área corrigen en ella. Vista sin código es ''.
    codigo: codigoPropio,
    fecha: c.fecha_estimada,
    lineas: ((c.lineas as LineaParaAprobar[] | null) ?? []).map((l) => [l.material_codigo ?? '', l.cantidad, l.precio_unitario, l.precio_con_igv ?? null, l.material ?? '', l.unidad ?? '']),
  })
}

/** La línea como la cuenta la base: con su precio con IGV si se escribió así. */
function cuentaDe(l: LineaParaAprobar) {
  return { cantidad: l.cantidad, precio: l.precio_con_igv ?? l.precio_unitario, conIgv: (l.precio_con_igv ?? null) !== null }
}

/**
 * Subtotal sin IGV, IGV y total del documento. Los de la OC salen de sus
 * líneas —las que trae `documentos_por_aprobar`, que ve quien aprueba aunque
 * no tenga `compras.ver`— con la misma cuenta que `montos_de_compras` en la
 * base. La OS lleva un solo monto, y su IGV solo si Logística lo marcó.
 */
function montosDelDocumento(c: { tipo: string | null; monto: number | null; lineas: unknown }, llevaIgv: boolean) {
  if (c.tipo === 'OS') {
    const monto = Number(c.monto ?? 0)
    const igv = llevaIgv ? igvCompra(monto) : 0
    return { subtotal: monto, igv, total: Math.round((monto + igv) * 100) / 100 }
  }
  return montosCompra(((c.lineas as LineaParaAprobar[] | null) ?? []).map(cuentaDe), llevaIgv)
}

/** El cambio de la OS, salvo el de la que solo espera su factura: en Aprobación eso no se dice. */
const conFacturaODeposito = (c: CambioDelServicio | undefined) => (c && c.origen !== 'SIN_FACTURA' ? c : undefined)

export async function cargarAprobacionCompras(opciones: { puestos: boolean }) {
  const supabase = await createClient()
  const [regla, compras, roles] = await Promise.all([
    supabase
      .from('regla_aprobacion_compras')
      .select('activa, monto_desde, rol_aprobador_id, actualizado_en, rol:roles(nombre)')
      .maybeSingle(),
    unaVez('documentos_por_aprobar'),
    opciones.puestos
      ? supabase.from('roles').select('id, codigo, nombre, nivel').order('nivel', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ])
  if (regla.error) throw new Error(`No se pudo leer la regla de aprobación: ${regla.error.message}`)
  if (compras.error) throw new Error(`No se pudieron leer las compras por aprobar: ${compras.error.message}`)
  if (roles.error) throw new Error(`No se pudieron leer los puestos: ${roles.error.message}`)

  // `documentos_por_aprobar` no trae el código ni la detracción de la OS: se
  // leen de la tabla, que Gerencia puede ver.
  const servicios = (compras.data ?? []).filter((c) => c.tipo === 'OS' && c.id).map((c) => c.id as string)
  const [extra, tipos] = servicios.length
    ? await Promise.all([supabase.from('ordenes_servicio').select(`${COLUMNAS_DETRACCION}, proveedor_id`).in('id', servicios), cargarTiposDetraccion()])
    : [{ data: [], error: null }, []]
  if (extra.error) throw new Error(`No se pudo leer la detracción de las órdenes de servicio: ${extra.error.message}`)
  const porId = new Map((extra.data ?? []).map((f) => [f.id, f]))
  // Los RQ y los códigos de las OC que compran insumos de requerimientos (#100),
  // y si la OC va con factura o con boleta: `documentos_por_aprobar` no lo trae,
  // y sin eso la pantalla sumaría el IGV a una compra que no lo lleva.
  const idsOc = (compras.data ?? []).flatMap((c) => (c.tipo !== 'OS' && c.id ? [c.id] : []))
  const [cambios, insumos, comprobante, stock, corregidas, control, cuentas] = await Promise.all([
    // Con qué cambio va la OS en otra moneda que ya tiene su factura. La que todavía no la tiene
    // no lo dice aquí: se aprueba antes de que exista, y «falta su factura» saldría en todas.
    // Sin leerlo, se aprueba igual: solo no se dice con qué cambio va.
    cambioDeLosServicios((extra.data ?? []).filter((f) => f.moneda !== 'PEN').map((f) => f.id)).catch((e: unknown) => {
      console.error('Aprobación de compras: no se pudo leer con qué tipo de cambio van las OS.', e instanceof Error ? e.message : e)
      return new Map<string, CambioDelServicio>()
    }),
    insumosPorCompra(supabase, idsOc),
    idsOc.length
      ? supabase.from('ordenes_compra_materiales').select('id, con_factura, codigo_interno, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)').in('id', idsOc)
      : Promise.resolve({ data: [], error: null }),
    idsOc.length ? supabase.rpc('stock_al_aprobar_compras', { p_compras: idsOc }) : Promise.resolve({ data: [], error: null }),
    // Si se corrigió, Gerencia ve también la del documento: la compra puede nacer ya atrasada.
    // Sin leerlo, se aprueba igual, y la pantalla dice que no se pudo leer.
    fechasCorregidas(supabase, { oc: idsOc, os: servicios }).catch((e: unknown) => {
      console.error('Aprobación de compras: no se pudo leer si se corrigió la fecha.', e instanceof Error ? e.message : e)
      return null
    }),
    // Si el proveedor de cada OS tiene cuenta: sin ella la base no la deja aprobar (20261212140000).
    controlDocumentalDeServicios(servicios),
    cuentasDeProveedores([...new Set((extra.data ?? []).map((f) => f.proveedor_id))]),
  ])
  const cuentaDelProveedor = (id: string, moneda: string | null): CompraParaAprobar['cuenta'] => {
    const propia = cuentaParaLaMoneda(cuentas.get(porId.get(id)?.proveedor_id ?? ''), moneda)
    if (propia) return propia
    const c = control?.get(id)
    return c ? (c.tiene_cuenta ? 'TIENE' : 'SIN_CUENTA') : null
  }
  if (comprobante.error) throw new Error(`No se pudo leer si las compras van con factura: ${comprobante.error.message}`)
  const conFactura = new Map((comprobante.data ?? []).map((o) => [o.id, o.con_factura ?? true]))
  const codigoDeLaOc = new Map((comprobante.data ?? []).map((o) => [o.id, o.codigo_interno ?? '']))
  // La OC directa de un área administrativa (migración 20261204420000): Gerencia ve para qué oficina es.
  const areaQueCompra = new Map((comprobante.data ?? []).flatMap((o) => (o.area?.nombre ? [[o.id, { nombre: o.area.nombre, codigo: o.codigo_interno }] as const] : [])))
  const cerrados = await costeosCerrados(supabase, [...areaQueCompra.values()].map((a) => a.codigo))
  // Sin el stock, la orden se aprueba igual: solo no dice cuánto hay.
  if (stock.error) console.error('Aprobación de compras: no se pudo leer el stock de Almacén.', stock.error.message)
  const stockDe = new Map(
    (stock.error ? [] : (stock.data ?? [])).map((f) => [
      `${f.orden_compra_id}:${f.codigo}`,
      {
        existencia: Number(f.existencia ?? 0),
        en_camino: Number(f.en_camino ?? 0),
        en_camino_ocs: f.en_camino_ocs,
        por_aprobar: Number(f.por_aprobar ?? 0),
        por_aprobar_ocs: f.por_aprobar_ocs,
      },
    ]),
  )

  return {
    /** No se pudo leer cuánto hay y cuánto viene: la pantalla lo dice en vez de callarlo. */
    stockSinLeer: Boolean(stock.error) && idsOc.length > 0,
    /** No se pudo leer si Logística corrigió la fecha: la pantalla lo dice. */
    fechaSinLeer: corregidas === null,
    regla: regla.data
      ? ({
          activa: regla.data.activa,
          monto_desde: Number(regla.data.monto_desde),
          rol_aprobador_id: regla.data.rol_aprobador_id,
          rol_aprobador: (regla.data.rol as { nombre: string } | null)?.nombre ?? null,
          actualizado_en: regla.data.actualizado_en,
        } satisfies ReglaAprobacion)
      : null,
    compras: (compras.data ?? []).map((c): CompraParaAprobar => {
      const llevaIgv = (c.tipo === 'OS' ? porId.get(c.id ?? '')?.lleva_igv : conFactura.get(c.id ?? '')) ?? true
      const montos = montosDelDocumento(c, llevaIgv)
      // La OC que compra insumos de RQ lleva el código de cada uno. La de antes del 2026-10-16 enlaza el RQ
      // sin decir qué insumo cubre cada línea: vale el de la orden, que es el que se corrige y al que va el
      // gasto. La rechazada y la anulada ya soltaron sus líneas, y no se distinguen: se quedan con los del RQ.
      const deRq = insumos.get(c.id ?? '')
      const codigoPropio =
        deRq?.requerimientos.length && (deRq.porInsumo || c.aprobacion === 'RECHAZADA' || c.aprobacion === 'ANULADA')
          ? undefined
          : codigoDeLaOc.get(c.id ?? '')
      return {
        tipo: c.tipo === 'OS' ? 'OS' : 'OC',
        id: c.id ?? '',
        numero: c.numero ?? c.referencia ?? '',
        referencia: c.referencia ?? '',
        sin_numero: c.tipo !== 'OS' && !c.numero,
        nombre: c.tipo === 'OS' ? (c.numero ?? c.referencia ?? '') : nombreDeOc({ numero: c.numero, referencia: c.referencia }),
        origen: c.origen ?? 'REQUERIMIENTO',
        motivo: c.motivo,
        proveedor: c.proveedor ?? '',
        proveedor_documento: c.proveedor_documento,
        moneda: c.moneda ?? 'PEN',
        monto: montos.subtotal,
        igv: montos.igv,
        total: montos.total,
        monto_pen: c.monto_pen === null ? null : Number(c.monto_pen),
        condicion_pago: c.condicion_pago ?? 'CONTADO',
        dias_credito: c.dias_credito ?? 0,
        fecha_estimada: c.fecha_estimada,
        fecha_del_documento: corregidas?.get(c.id ?? '')?.antes ?? null,
        aprobacion: c.aprobacion ?? 'POR_APROBAR',
        pedida_en: c.pedida_en,
        emitida_por: c.emitida_por,
        decidida_por: c.decidida_por,
        decidida_en: c.decidida_en,
        motivo_rechazo: c.motivo_rechazo,
        ordenes: c.ordenes ?? [],
        unidades: c.unidades ?? [],
        lineas: ((c.lineas as LineaParaAprobar[] | null) ?? []).map((l) =>
          c.tipo === 'OS'
            ? l
            : {
                ...l,
                importe: l.precio_unitario === null ? null : importeDeLinea(cuentaDe(l), conFactura.get(c.id ?? '') ?? true),
                stock: stockDe.get(`${c.id}:${l.material_codigo}`) ?? null,
              },
        ),
        codigo_interno: c.tipo === 'OS' ? (porId.get(c.id ?? '')?.codigo_interno ?? null) : codigoPropio || null,
        costeo_cerrado: cerrados.has(normalizarCodigo(areaQueCompra.get(c.id ?? '')?.codigo ?? '')),
        requerimientos: c.tipo === 'OS' ? [] : (insumos.get(c.id ?? '')?.requerimientos ?? []),
        codigos: c.tipo === 'OS' ? [] : (insumos.get(c.id ?? '')?.codigos ?? []),
        detraccion: c.tipo === 'OS' ? detraccionDeFila(porId.get(c.id ?? ''), tipos, conFacturaODeposito(cambios.get(c.id ?? ''))) : null,
        con_factura: c.tipo === 'OS' ? true : (conFactura.get(c.id ?? '') ?? true),
        lleva_igv: llevaIgv,
        area_que_compra: c.tipo === 'OS' ? null : (areaQueCompra.get(c.id ?? '')?.nombre ?? null),
        cuenta: c.tipo === 'OS' ? cuentaDelProveedor(c.id ?? '', c.moneda) : null,
        visto: loQueSeVe(c, montos.subtotal, conFactura.get(c.id ?? ''), porId.get(c.id ?? ''), insumos.get(c.id ?? '')?.codigos ?? [], codigoPropio),
      }
    }),
    // Operario y Solo consulta quedan fuera: la base tampoco los acepta. ADMIN
    // aprueba siempre, así que no se ofrece como puesto.
    puestos: (roles.data ?? [])
      .filter((r) => !['ADMIN', 'CONSULTA', 'OPERARIO'].includes(r.codigo))
      .map((r): PuestoAprobador => ({ id: r.id, nombre: r.nombre })),
  }
}
