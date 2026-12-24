'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { esDeOtroDespliegue } from '@/lib/compilacion'
import { cambiosDelFormulario, datosDeCorreccion } from '@/lib/correccion-accion'
import { CODIGO_INTERNO_LARGO, FALTA_CODIGO_INTERNO, FALTA_CODIGO_INTERNO_DEL_AREA } from '@/lib/dominio/codigo-interno'
import { compraComoLogistica, exigirSesion, puede } from '@/lib/sesion'
import { insumosDeLasCompras } from '@/lib/datos/compras-a-medias'
import type { MaterialDeLaCompra } from '@/lib/dominio/compra-a-medias'
import { precioEnTexto, unidadesDelRechazo } from '@/lib/dominio/compra-materiales'
import { PRECIO_DE_COMPRA } from '@/lib/precio-de-compra'
import { createClient } from '@/lib/supabase/server'
import { REGLAS_DE_MATERIALES } from '@/lib/dominio/seguir-sin-esperar'
import { seguirSinEsperar } from '@/lib/entre-areas/seguir'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

function refrescar() {
  revalidatePath('/compras/ordenes')
  revalidatePath('/compras/aprobacion')
  revalidatePath('/compras')
  revalidatePath('/recojos')
  revalidatePath('/compras/gestion')
  revalidatePath('/almacen/kardex')
  // El tablero de Atención de materiales vive también en la pestaña de la OT.
  revalidatePath('/ordenes/[id]', 'page')
}

/** Lo que se compra para cada uno y lo que sigue «Por comprar». */
function refrescarLosRequerimientos() {
  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/atencion')
}

/**
 * Por qué no salió la orden. Si la unidad de un material cambió con la ventana
 * abierta, la línea ya se pone en la de ahora con lo que dice el rechazo; la
 * lista de detrás se pone al día al cerrar, salvo en una pestaña de otro
 * despliegue, donde Next recargaría el documento entero.
 */
function noSalio(error: { message: string; code?: string }, formulario: FormData): ResultadoAccion {
  const mensaje = mensajeDeError(error)
  return { ok: false, error: mensaje, alCerrarSePoneAlDia: unidadesDelRechazo(mensaje).size > 0 && !esDeOtroDespliegue(formulario.get('compilacion')) }
}

const LINEAS = z
  .array(
    z.object({
      material_id: z.guid('Elige el material de cada línea.'),
      cantidad: z.coerce
        .number({ message: 'Indica la cantidad de cada línea.' })
        .positive('La cantidad de cada línea va mayor que cero.')
        .multipleOf(0.001, 'La cantidad lleva como máximo tres decimales.'),
      precio: PRECIO_DE_COMPRA,
      // El precio escrito ya trae el IGV: la base saca el precio sin IGV. Sin
      // factura no se pregunta, y la base lo toma como precio final.
      con_igv: z.boolean().default(false),
      // La que se leía junto a la cantidad (null, ninguna): si el material ya se
      // cuenta en otra, la base no deja salir la orden. La ventana abierta desde
      // antes de este cambio no la manda, y entonces no se revisa.
      unidad: z.string().max(20).nullish(),
    }),
  )
  .min(1, 'Agrega al menos un material.')
  .max(100, 'Una orden lleva hasta cien líneas.')

type FormularioDeCompra = {
  operacion_id: string
  proveedor_id: string
  referencia: string
  motivo: string
  fecha_estimada?: string
  condicion: 'CONTADO' | 'CREDITO'
  dias: number
  moneda: 'PEN' | 'USD'
  con_factura: boolean
  codigo_interno: string
  lineas: z.infer<typeof LINEAS>
}

/**
 * Lo que traen los dos formularios de compra (la directa y la que junta los
 * insumos de los RQ), leído una sola vez. En la de los RQ el motivo y el
 * código interno salen de los RQ en la base, así que no se exigen aquí.
 */
function leerFormularioDeCompra(
  formulario: FormData,
  delRequerimiento: boolean,
  deArea = false,
  registraProveedores = true,
): { ok: true; datos: FormularioDeCompra } | { ok: false; error: string } {
  const cabecera = z
    .object({
      operacion_id: z.guid(),
      // Quien compra para su área elige de la base de oficina, que lleva Administración.
      proveedor_id: z.guid(
        !registraProveedores
          ? 'Elige el proveedor. Si no está en la base de Administración, pídele a Administración que lo registre o lo sume.'
          : 'Elige el proveedor del padrón. Si es nuevo, regístralo con «Nuevo».',
      ),
      referencia: z.string().trim().max(100, 'La referencia del proveedor pasa de 100 caracteres.'),
      motivo: delRequerimiento
        ? z.string().trim().max(500).default('')
        : z
            .string()
            .trim()
            .min(5, deArea ? 'Cuenta para qué se compra: Gerencia lo lee al aprobar.' : 'Cuenta por qué se compra sin requerimiento: Gerencia lo lee al aprobar.')
            .max(500, 'El motivo pasa de 500 caracteres.'),
      fecha_estimada: z.iso.date().optional(),
      condicion: z.enum(['CONTADO', 'CREDITO']),
      dias: z.coerce.number().int().min(0).max(365),
      moneda: z.enum(['PEN', 'USD']),
      con_factura: z.enum(['true', 'false'], { message: 'Indica si la compra viene con factura o sin factura.' }),
      codigo_interno: delRequerimiento
        ? z.string().trim().max(60).default('')
        : z.string().trim().min(2, deArea ? FALTA_CODIGO_INTERNO_DEL_AREA : FALTA_CODIGO_INTERNO).max(60, CODIGO_INTERNO_LARGO),
    })
    .safeParse({
      operacion_id: dato(formulario, 'operacion_id'),
      proveedor_id: dato(formulario, 'proveedor_id'),
      referencia: dato(formulario, 'referencia'),
      motivo: dato(formulario, 'motivo'),
      fecha_estimada: dato(formulario, 'fecha_estimada') || undefined,
      condicion: dato(formulario, 'condicion'),
      dias: dato(formulario, 'dias'),
      moneda: dato(formulario, 'moneda'),
      con_factura: dato(formulario, 'con_factura'),
      codigo_interno: dato(formulario, 'codigo_interno'),
    })
  if (!cabecera.success) return { ok: false, error: cabecera.error.issues[0]?.message ?? 'Revisa la orden de compra.' }
  if (cabecera.data.referencia && cabecera.data.referencia.length < 2) {
    return { ok: false, error: 'La referencia del proveedor va de 2 a 100 caracteres, o déjala vacía.' }
  }
  if (
    (cabecera.data.condicion === 'CONTADO' && cabecera.data.dias !== 0) ||
    (cabecera.data.condicion === 'CREDITO' && cabecera.data.dias === 0)
  ) {
    return { ok: false, error: 'Indica 0 días para contado o un plazo de 1 a 365 días para crédito.' }
  }

  let crudas: unknown
  try {
    crudas = JSON.parse(dato(formulario, 'lineas') || '[]')
  } catch {
    return { ok: false, error: 'No se pudieron leer las líneas. Vuelve a cargar la pantalla.' }
  }
  const lineas = LINEAS.safeParse(crudas)
  if (!lineas.success) return { ok: false, error: lineas.error.issues[0]?.message ?? 'Revisa las líneas de la compra.' }
  if (new Set(lineas.data.map((l) => l.material_id)).size !== lineas.data.length) {
    return { ok: false, error: 'No repitas un material: suma las cantidades en una sola línea.' }
  }
  return { ok: true, datos: { ...cabecera.data, con_factura: cabecera.data.con_factura === 'true', lineas: lineas.data } }
}

async function numeroEmitido(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase.from('ordenes_compra_materiales').select('numero').eq('id', id).maybeSingle()
  return data?.numero ?? ''
}

/**
 * La orden de compra directa: sin requerimiento ni OT. Exige `compras.crear`,
 * el mismo permiso que pide `emitir_compra_directa` en la base. La aprobación
 * de Gerencia la decide la base al cerrar la transacción: la directa siempre la
 * pide.
 */
export async function emitirCompraDirecta(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) {
    return { ok: false, error: puede(perfil, 'compras.crear') ? 'No tienes permiso para emitir una OC directa: tu puesto hace la de su RQA desde Atención de requerimiento.' : 'Tu perfil no puede emitir órdenes de compra.' }
  }
  const leido = leerFormularioDeCompra(formulario, false)
  if (!leido.ok) return leido
  const d = leido.datos

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('emitir_compra_directa', {
    p_id: d.operacion_id,
    p_proveedor_id: d.proveedor_id,
    p_referencia: d.referencia || null,
    p_motivo: d.motivo,
    p_detalles: d.lineas,
    p_fecha: d.fecha_estimada ?? null,
    p_condicion: d.condicion,
    p_dias: d.dias,
    p_moneda: d.moneda,
    p_con_factura: d.con_factura,
    p_codigo_interno: d.codigo_interno,
  })
  if (error) return noSalio(error, formulario)
  if (data !== d.operacion_id) return { ok: false, error: 'La compra no quedó registrada. Recarga la pantalla.' }

  const numero = await numeroEmitido(supabase, d.operacion_id)
  refrescar()
  return {
    ok: true,
    mensaje: `Orden ${numero} emitida. Espera la aprobación de Gerencia; aprobada, prográmala en Gestión de compras con su peso para que le llegue al conductor.`,
  }
}

/**
 * La OC directa de un área administrativa (Administración, Recursos Humanos,
 * Contabilidad; permiso `compras.directa_area`, migración 20261204420000):
 * lo de su oficina, sin RQ. La base le pone el área de quien la emite, espera
 * a Gerencia y, aprobada, avisa a Tesorería; no va al conductor ni al almacén.
 */
export async function emitirCompraDelArea(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.directa_area')) return { ok: false, error: 'Tu puesto no emite órdenes de compra de su área.' }
  const leido = leerFormularioDeCompra(formulario, false, true, puede(perfil, 'proveedores.editar'))
  if (!leido.ok) return leido
  const d = leido.datos

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('emitir_compra_del_area', {
    p_id: d.operacion_id,
    p_proveedor_id: d.proveedor_id,
    p_referencia: d.referencia || null,
    p_motivo: d.motivo,
    p_detalles: d.lineas,
    p_fecha: d.fecha_estimada ?? null,
    p_condicion: d.condicion,
    p_dias: d.dias,
    p_moneda: d.moneda,
    p_con_factura: d.con_factura,
    p_codigo_interno: d.codigo_interno,
  })
  if (error) return noSalio(error, formulario)
  if (data !== d.operacion_id) return { ok: false, error: 'La compra no quedó registrada. Recarga la pantalla.' }

  const numero = await numeroEmitido(supabase, d.operacion_id)
  refrescar()
  revalidatePath('/compras/mi-area')
  return {
    ok: true,
    mensaje: `Orden ${numero} emitida. Espera la aprobación de Gerencia; aprobada, Tesorería la paga y tu área la marca «Recibido» cuando llegue.`,
  }
}

/** El área marca «Recibido» lo que compró: una vez, y solo la suya aprobada. */
export async function recibirCompraDelArea(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.directa_area')) return { ok: false, error: 'Tu puesto no recibe órdenes de compra de su área.' }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoció la orden. Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('recibir_compra_del_area', { p_compra: id.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: 'La orden no quedó como recibida. Recarga la pantalla.' }
  revalidatePath('/compras/mi-area')
  revalidatePath('/compras/ordenes')
  return { ok: true, mensaje: 'Orden marcada «Recibido».' }
}

const INSUMOS_DE_LINEAS = z
  .array(
    z.object({
      insumos: z
        .array(z.guid('No se reconocieron los insumos marcados. Vuelve a cargar la pantalla.'))
        .min(1, 'Cada material de la orden cubre al menos un insumo de un requerimiento.')
        .max(300, 'Una orden cubre hasta 300 insumos.'),
      // Si la línea compra menos de lo que falta: qué pasa con lo demás (20270122120000).
      resto: z.enum(['DESPUES', 'ALCANZA'], 'Di si lo que falta se compra después o si con esto alcanza.').optional(),
    }),
  )
  .min(1)

/**
 * La orden de compra con los insumos que faltan de uno o varios RQ del mismo
 * tipo: una línea por material, y cada línea con los insumos que cubre. El
 * motivo y el código interno los pone la base desde los RQ
 * (`emitir_compra_de_requerimientos`, permiso `compras.crear`); cada RQ que
 * esperaba su compra pasa a «En compra».
 */
export async function emitirCompraDeInsumos(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para generar la orden de compra de los requerimientos.' }
  const leido = leerFormularioDeCompra(formulario, true)
  if (!leido.ok) return leido
  const d = leido.datos
  const insumos = INSUMOS_DE_LINEAS.safeParse(JSON.parse(dato(formulario, 'lineas') || '[]'))
  if (!insumos.success || insumos.data.length !== d.lineas.length) {
    return { ok: false, error: insumos.success ? 'Vuelve a cargar la pantalla.' : (insumos.error.issues[0]?.message ?? 'Revisa los insumos marcados.') }
  }
  const todos = insumos.data.flatMap((l) => l.insumos)
  if (new Set(todos).size !== todos.length) return { ok: false, error: 'Un insumo va en una sola línea de la orden.' }

  const supabase = await createClient()
  // Los RQ que Almacén todavía no revisó y ya esperaron sus días (regla 17): el
  // motivo de quien compra se anota en cada uno antes de emitir, y la base lo usa.
  const sinRevision = z.array(z.guid()).max(50).safeParse([...new Set(formulario.getAll('rq_sin_revision'))])
  if (!sinRevision.success) return { ok: false, error: 'Vuelve a cargar la pantalla.' }
  for (const rq of sinRevision.data) {
    const sinSeguir = await seguirSinEsperar(supabase, formulario, REGLAS_DE_MATERIALES.comprarSinRevision, 'REQUERIMIENTO', rq, 'Almacén')
    if (sinSeguir) return { ok: false, error: sinSeguir }
  }
  const { data, error } = await supabase.rpc('emitir_compra_de_requerimientos', {
    p_id: d.operacion_id,
    p_lineas: d.lineas.map((l, i) => ({ ...l, ...insumos.data[i] })),
    p_proveedor_id: d.proveedor_id,
    p_referencia: d.referencia || null,
    p_fecha: d.fecha_estimada ?? null,
    p_condicion: d.condicion,
    p_dias: d.dias,
    p_moneda: d.moneda,
    p_con_factura: d.con_factura,
  })
  if (error) return noSalio(error, formulario)
  if (data !== d.operacion_id) return { ok: false, error: 'La compra no quedó registrada. Recarga la pantalla.' }

  const numero = await numeroEmitido(supabase, d.operacion_id)
  // Con menos de lo que falta, el insumo al que no le alcanzó nada no entró: los que sí, los dice la base.
  const aMedias = insumos.data.some((l) => l.resto === 'DESPUES')
  const enlazados = aMedias
    ? (await supabase.from('requerimiento_lineas').select('id', { count: 'exact', head: true }).eq('orden_compra_id', d.operacion_id)).count
    : todos.length
  refrescar()
  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/atencion')
  return {
    ok: true,
    mensaje: `Orden ${numero} emitida${enlazados ? ` con ${enlazados} ${enlazados === 1 ? 'insumo' : 'insumos'}` : ''}.${aMedias ? ' Lo que no compra sigue en «Por comprar».' : ''} Espera la aprobación de Gerencia; aprobada, prográmala en Gestión de compras con su peso y el conductor la recoge y la deja en almacén.`,
  }
}

/** Mandar a recojo una compra que ya se puede enviar. Mismo permiso que la base. */
export async function mandarARecojo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para mandar compras a recojo.' }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoció la compra. Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('mandar_compra_a_recojo', { p_compra: id.data })
  if (error) return { ok: false, error: mensajeDeError(error) }

  refrescar()
  return { ok: true, mensaje: 'Mandada a recojo. Prográmala en Gestión de compras con su peso para que le llegue al conductor.' }
}

/** Una línea de la OC como la muestra la corrección. */
export type LineaParaCorregir = {
  detalle_id: string
  material: string
  codigo: string | null
  unidad: string | null
  cantidad: number
  /** El precio sin IGV (o el final, si la compra es sin factura), con todos sus decimales. */
  precio_unitario: string | null
  /** El precio como se escribió, si se escribió con IGV. */
  precio_con_igv: string | null
  /** Ya entró al almacén: su cantidad y su precio quedaron en el kardex y no se corrigen aquí. */
  recibida: boolean
  /**
   * Para qué requerimientos compra la línea y lo suyo que quedó por comprar aparte: si la cantidad no
   * alcanza, la ventana pregunta qué pasa con lo demás. Vacío en la OC sin requerimiento.
   */
  pedido: MaterialDeLaCompra | null
}

/** Lo que la corrección lee de la OC al abrirse. */
export type DatosParaCorregir = {
  lineas: LineaParaCorregir[]
  /** El número de la factura que Contabilidad ya tiene, registrada o en borrador: con ella la OC ya no pasa a sin factura. */
  facturaEnContabilidad: string | null
}

/** Las líneas de la OC, para corregir su cantidad o su precio. Las lee quien ve compras. */
export async function lineasDeLaCompra(id: string): Promise<ResultadoAccion<DatosParaCorregir>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para corregir una compra.' }
  const v = z.guid().safeParse(id)
  if (!v.success) return { ok: false, error: 'No se reconoció la compra. Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  // Logística no lee el kardex: qué líneas ya entraron se lo dice la base, y
  // si Contabilidad ya tiene la factura, con la misma cuenta de la traba (20261203520000).
  const [{ data, error }, entraron, factura, insumos] = await Promise.all([
    supabase
      .from('orden_compra_material_detalles')
      .select('id, cantidad, precio_unitario, precio_con_igv, creado_en, material:materiales(codigo, descripcion, unidad:unidades_medida(codigo))')
      .eq('orden_compra_id', v.data)
      .order('creado_en')
      .order('id'),
    supabase.rpc('lineas_de_la_compra_que_entraron', { p_compra: v.data }),
    supabase.rpc('factura_de_la_compra_en_contabilidad', { p_compra: v.data }),
    // Lo que piden los RQ todavía abiertos, y lo suyo que quedó por comprar en otra orden.
    insumosDeLasCompras([v.data], false).catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (entraron.error) return { ok: false, error: mensajeDeError(entraron.error) }
  if (factura.error) return { ok: false, error: mensajeDeError(factura.error) }
  if (insumos === null) return { ok: false, error: 'No se pudo leer para qué requerimientos compra esta orden. Vuelve a abrir la corrección.' }
  const materiales = new Map((insumos.get(v.data) ?? []).map((m) => [m.detalle, m]))
  const recibidas = new Set((entraron.data ?? []).map((r) => r.detalle_id))
  return {
    ok: true,
    datos: {
      facturaEnContabilidad: factura.data ?? null,
      lineas: (data ?? []).map((d) => ({
        detalle_id: d.id,
        material: d.material?.descripcion ?? 'Material',
        codigo: d.material?.codigo ?? null,
        unidad: d.material?.unidad?.codigo ?? null,
        cantidad: Number(d.cantidad),
        // Como texto: el campo de la corrección muestra el precio con todos sus decimales.
        precio_unitario: d.precio_unitario === null ? null : precioEnTexto(d.precio_unitario),
        precio_con_igv: d.precio_con_igv === null ? null : precioEnTexto(d.precio_con_igv),
        recibida: recibidas.has(d.id),
        pedido: materiales.get(d.id) ?? null,
      })),
    },
  }
}

const CAMBIOS_OC = z.object({
  con_factura: z.boolean().optional(),
  codigo_interno: z.string().trim().min(2, FALTA_CODIGO_INTERNO).max(60, CODIGO_INTERNO_LARGO).optional(),
  lineas: z
    .array(
      z.object({
        detalle_id: z.guid(),
        cantidad: z
          .number({ message: 'Indica la cantidad de cada línea.' })
          .positive('La cantidad de cada línea va mayor que cero.')
          .multipleOf(0.001, 'La cantidad lleva como máximo tres decimales.')
          .optional(),
        // Uno de los dos, según cómo se escribió el precio; la base rechaza los dos a la vez.
        precio_unitario: PRECIO_DE_COMPRA.optional(),
        precio_con_igv: PRECIO_DE_COMPRA.optional(),
        // Si la cantidad baja de lo que piden sus requerimientos (20270122120000).
        resto: z.enum(['DESPUES', 'ALCANZA'], 'Di si lo que falta se compra después o si con esto alcanza.').optional(),
      }),
    )
    .max(200)
    .optional(),
})

/**
 * Corrige la OC con su motivo (sin justificante desde el 2026-12-04): si viene con factura, su código
 * interno, y la cantidad o el precio de las líneas que todavía no entraron al
 * almacén. Mismo permiso que `corregir_orden_compra` en la base; si el precio
 * sube, la aprobación de Gerencia se vuelve a pedir sola.
 */
export async function corregirCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para corregir una compra.' }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoció la compra. Vuelve a cargar la pantalla.' }
  const correccion = datosDeCorreccion(formulario, { conJustificante: false })
  if (!correccion.ok) return correccion
  const cambios = CAMBIOS_OC.safeParse(cambiosDelFormulario(formulario))
  if (!cambios.success) return { ok: false, error: cambios.error.issues[0]?.message ?? 'Revisa lo que corriges.' }

  const supabase = await createClient()
  const c = correccion.datos
  const { data, error } = await supabase.rpc('corregir_orden_compra', {
    p_correccion: c.correccion_id,
    p_id: id.data,
    p_motivo: c.motivo,
    p_justificante: c.justificante_ruta,
    p_nombre: c.justificante_nombre,
    p_cambios: cambios.data,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== id.data) return { ok: false, error: 'La compra no se corrigió. Vuelve a cargar la pantalla.' }

  refrescar()
  revalidatePath('/adquisiciones')
  // La cantidad que cambia mueve insumos entre la orden y «Por comprar».
  refrescarLosRequerimientos()
  return { ok: true, mensaje: 'Compra corregida.' }
}

/**
 * Logística da por revisada la compra que Almacén recibió sin su entrega marcada
 * (regla 18, entrega 3 del plan de áreas conectadas pero independientes): cierra
 * su pendiente. La base exige lo mismo (`dar_por_revisada_la_recepcion` →
 * `entre_areas_me_toca('compras.crear')`).
 */
export async function darPorRevisadaLaRecepcion(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) return { ok: false, error: 'La compra que Almacén recibió sin la entrega la revisa Logística.' }
  const id = z.guid().safeParse(dato(formulario, 'orden_compra_id'))
  if (!id.success) return { ok: false, error: 'Elige la orden de compra.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dar_por_revisada_la_recepcion', { p_compra: id.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  revalidatePath('/compras/ordenes')
  revalidatePath('/entre-areas')
  return { ok: true, mensaje: data && data > 0 ? 'Revisada: ya no te espera.' : 'Ya estaba revisada.' }
}

const LO_QUE_NO_SE_COMPRA = z
  .array(
    z.object({
      detalle_id: z.guid(),
      resto: z.enum(['DESPUES', 'ALCANZA'], 'Di si lo que falta se compra después o si con esto alcanza.'),
    }),
  )
  .min(1, 'Elige qué pasa con lo que falta.')
  .max(200)

/**
 * Quien generó la OC cambia qué pasa con lo que ella no alcanza a comprar: vuelve a
 * «por comprar» en otra orden, o con lo comprado alcanza (`cambiar_lo_que_no_se_compra`,
 * migración 20270122120000, permiso `compras.crear`). También con la OC ya recibida.
 */
export async function cambiarLoQueNoSeCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para cambiar lo que compra esta orden.' }
  const id = z.guid().safeParse(dato(formulario, 'id'))
  if (!id.success) return { ok: false, error: 'No se reconoció la compra. Vuelve a cargar la pantalla.' }
  let crudas: unknown
  try {
    crudas = JSON.parse(dato(formulario, 'lineas') || '[]')
  } catch {
    return { ok: false, error: 'No se pudo leer lo que elegiste. Vuelve a cargar la pantalla.' }
  }
  const lineas = LO_QUE_NO_SE_COMPRA.safeParse(crudas)
  if (!lineas.success) return { ok: false, error: lineas.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cambiar_lo_que_no_se_compra', { p_compra: id.data, p_lineas: lineas.data })
  if (error) return { ok: false, error: mensajeDeError(error) }
  refrescar()
  refrescarLosRequerimientos()
  if (!data) return { ok: true, mensaje: 'Ya estaba así: no cambió nada.' }
  return {
    ok: true,
    mensaje: lineas.data.every((l) => l.resto === 'DESPUES')
      ? 'Listo: lo que falta quedó en «Por comprar», para otra orden.'
      : lineas.data.every((l) => l.resto === 'ALCANZA')
        ? 'Listo: con esta orden alcanza, y lo demás ya no se compra.'
        : 'Listo: quedó como lo elegiste para cada material.',
  }
}

const DEJAR_DE_ESPERAR = z.object({
  linea: z.guid('Elige el material que ya no va a llegar.'),
  motivo: z
    .string()
    .trim()
    .min(10, 'Di por qué ya no llega, en al menos 10 caracteres.')
    .max(500, 'El motivo es demasiado largo: hasta 500 caracteres.'),
})

/**
 * Lo que falta de una compra que llegó incompleta ya no va a llegar (decisión 11
 * del dueño): Logística lo dice material por material y con su motivo. La base
 * exige lo mismo que aquí y hace el resto: lo que le falte al requerimiento
 * vuelve a «por comprar», y avisa a quien lo pidió, a Almacén y a quien lleva el
 * pago (`dejar_de_esperar_lo_que_falta`, migración 20270122100500).
 */
export async function dejarDeEsperarLoQueFalta(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!compraComoLogistica(perfil)) return { ok: false, error: 'Lo que ya no va a llegar de una compra lo dice Logística.' }
  const v = DEJAR_DE_ESPERAR.safeParse({ linea: dato(formulario, 'linea'), motivo: dato(formulario, 'motivo') })
  if (!v.success) return { ok: false, error: v.error.issues[0].message }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('dejar_de_esperar_lo_que_falta', { p_detalle: v.data.linea, p_motivo: v.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== v.data.linea) return { ok: false, error: NO_TOCO_NADA }
  refrescar()
  revalidatePath('/almacen/compras')
  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/atencion')
  // Qué material y cuánto dejó de esperar lo dice la tarjeta, que lo tiene escrito.
  return { ok: true }
}
