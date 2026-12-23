'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { CODIGO_INTERNO_LARGO, FALTA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { precioSinIgv } from '@/lib/dominio/compra-materiales'
import { CON_IGV_DEL_FORMULARIO, PRECIO_DE_COMPRA, precioParaLaBase } from '@/lib/precio-de-compra'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const errores: Record<string, string> = {
  'No hay suficiente material recibido': 'No hay saldo recibido suficiente para esa entrega.',
  'La entrega supera la cantidad solicitada': 'La cantidad supera lo que esta área solicitó.',
  'La persona debe estar activa': 'Elige a una persona activa del área que recibirá el material.',
  'La recepción supera lo pendiente': 'La cantidad ingresada supera lo que falta recibir de la compra.',
  'La cantidad excede lo que falta comprar': 'La cantidad supera lo que todavía falta comprar.',
  'Solo puedes solicitar materiales': 'Solo puedes solicitar materiales para tu área.',
  'Registra el precio unitario': 'Registra el precio unitario de cada insumo antes de entregar la compra.',
  'Adjunta la factura': 'Adjunta la factura PDF para Tesorería antes de entregar la compra a Almacén.',
  'Logística debe marcar la entrega': 'Logística debe confirmar la entrega antes de que Almacén registre la recepción.',
}

function errorDeMaterial(error: { message: string; code?: string }) {
  const regla = Object.entries(errores).find(([texto]) => error.message.includes(texto))
  return regla?.[1] ?? mensajeDeError(error)
}

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

export async function resolverPropuesta(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'diseno.planos')) return { ok: false, error: 'No tienes permiso para aprobar las propuestas de materiales.' }
  const v = z.object({ detalle_id: z.guid(), decision: z.enum(['aprobar', 'rechazar']) })
    .safeParse(Object.fromEntries(formulario))
  if (!v.success) return { ok: false, error: 'Elige una propuesta y una decisión válidas.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('resolver_propuesta_material', {
    p_detalle: v.data.detalle_id, p_aprobar: v.data.decision === 'aprobar',
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (!data) return { ok: false, error: 'La propuesta no cambió. Recarga la pantalla.' }
  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: v.data.decision === 'aprobar' ? 'Material aprobado para Almacén.' : 'Propuesta rechazada.' }
}

export async function revisarStock(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.ver')) return { ok: false, error: 'No tienes permiso para revisar el stock.' }
  const v = z.object({ detalle_id: z.guid(), decision: z.enum(['STOCK', 'COMPRA']) })
    .safeParse(Object.fromEntries(formulario))
  if (!v.success) return { ok: false, error: 'Elige el material y la decisión de stock.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('revisar_stock_requerimiento', {
    p_detalle: v.data.detalle_id, p_decision: v.data.decision,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (!data) return { ok: false, error: 'La revisión no cambió. Recarga la pantalla.' }
  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: v.data.decision === 'STOCK' ? 'Stock reservado para despacho.' : 'Material derivado a Logística.' }
}

export async function registrarConteo(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.ver')) return { ok: false, error: 'No tienes permiso para registrar el conteo físico.' }
  const v = z.object({
    operacion_id: z.guid(), material_id: z.guid(),
    // Solo viene si la unidad del material estaba por confirmar: quien cuenta la confirma.
    unidad_id: z.guid().optional(),
    cantidad_fisica: z.coerce.number().min(0), motivo: z.string().trim().min(10).max(300),
  }).safeParse(Object.fromEntries(formulario))
  if (!v.success) return { ok: false, error: 'Indica el saldo físico y un motivo de 10 a 300 caracteres.' }
  const supabase = await createClient()
  const conteo = {
    p_id: v.data.operacion_id, p_material: v.data.material_id,
    p_cantidad_fisica: v.data.cantidad_fisica, p_motivo: v.data.motivo,
  }
  const { data, error } = v.data.unidad_id
    ? await supabase.rpc('registrar_conteo_con_unidad', { ...conteo, p_unidad: v.data.unidad_id })
    : await supabase.rpc('registrar_conteo_almacen', conteo)
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (!data) return { ok: false, error: 'El conteo no quedó registrado. Recarga la pantalla.' }
  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: 'Conteo físico registrado. Revisa de nuevo la decisión de stock.' }
}

export async function registrarPrecioCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para registrar el precio del insumo.' }
  // El precio va como se escribió, con IGV o sin IGV y hasta diez decimales:
  // la base saca el otro (migración 20261203510000).
  const v = z.object({ detalle_id: z.guid(), precio: PRECIO_DE_COMPRA, con_igv: CON_IGV_DEL_FORMULARIO })
    .safeParse({ detalle_id: dato(formulario, 'detalle_id'), precio: dato(formulario, 'precio'), con_igv: dato(formulario, 'con_igv') || undefined })
  if (!v.success) return { ok: false, error: 'Indica el precio unitario, con punto decimal y hasta diez decimales.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fijar_precio_compra_material', {
    p_detalle: v.data.detalle_id, p_precio: precioParaLaBase(v.data.precio), p_con_igv: v.data.con_igv,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (!data) return { ok: false, error: 'El precio no quedó registrado. Recarga la pantalla.' }
  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: 'Precio unitario registrado.' }
}

export async function fijarCondicionCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'No tienes permiso para definir la condición de pago.' }
  const v = z.object({
    compra_id: z.guid(), condicion: z.enum(['CONTADO','CREDITO']),
    dias: z.coerce.number().int().min(0).max(365), moneda: z.enum(['PEN','USD']),
  }).safeParse(Object.fromEntries(formulario))
  if (!v.success) return { ok: false, error: 'Indica condición, plazo y moneda válidos.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fijar_condicion_pago_compra', {
    p_compra: v.data.compra_id, p_condicion: v.data.condicion,
    p_dias: v.data.dias, p_moneda: v.data.moneda,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (data !== v.data.compra_id) return { ok: false, error: 'La condición no cambió. Recarga la compra.' }
  // En la otra moneda puede llegar al monto que pide aprobación (migración 20270110120000):
  // la compra queda detenida, y quien la cambió tiene que saberlo.
  const { data: compra, error: sinLeer } = await supabase
    .from('ordenes_compra_materiales').select('aprobacion').eq('id', v.data.compra_id).maybeSingle()
  if (sinLeer) console.error(`No se pudo leer si la compra quedó por aprobar: ${sinLeer.message}`)
  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/compras/ordenes')
  revalidatePath('/compras/aprobacion')
  revalidatePath('/compras/gestion')
  revalidatePath('/recojos')
  revalidatePath('/almacen/kardex')
  revalidatePath('/tesoreria/por-pagar')
  return {
    ok: true,
    mensaje: !compra
      ? 'Condición de pago guardada. No se pudo leer si ahora espera la aprobación de Gerencia: recarga la pantalla.'
      : compra.aprobacion === 'POR_APROBAR'
        ? 'Condición de pago guardada. La compra espera la aprobación de Gerencia.'
        : 'Condición de pago guardada para Tesorería.',
  }
}

export async function crearOrdenCompra(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'compras.crear')) return { ok: false, error: 'Tu perfil no puede registrar compras.' }

  const cabecera = z.object({
    operacion_id: z.guid(),
    proveedor_id: z.guid(),
    referencia: z.string().trim().min(2).max(100),
    fecha_estimada: z.iso.date().optional(),
    condicion: z.enum(['CONTADO','CREDITO']),
    dias: z.coerce.number().int().min(0).max(365),
    moneda: z.enum(['PEN','USD']),
    con_factura: z.enum(['true','false']),
    codigo_interno: z.string().trim().min(2, FALTA_CODIGO_INTERNO).max(60, CODIGO_INTERNO_LARGO),
  }).safeParse({
    operacion_id: dato(formulario, 'operacion_id'),
    proveedor_id: dato(formulario, 'proveedor_id'),
    referencia: dato(formulario, 'referencia'),
    fecha_estimada: dato(formulario, 'fecha_estimada') || undefined,
    condicion: dato(formulario, 'condicion'),
    dias: dato(formulario, 'dias'),
    moneda: dato(formulario, 'moneda'),
    con_factura: dato(formulario, 'con_factura'),
    codigo_interno: dato(formulario, 'codigo_interno'),
  })
  const ids = formulario.getAll('detalle_id')
  // El precio de cada línea va como se escribió, con IGV o sin IGV: la base saca
  // el otro. Sin factura no hay IGV que separar y la base lo toma como final.
  const lineas = z.array(z.object({
    id: z.guid(),
    cantidad: z.coerce.number().positive(),
    precio: PRECIO_DE_COMPRA,
    con_igv: CON_IGV_DEL_FORMULARIO,
  })).min(1).max(100).safeParse(ids.map((id) => ({
    id,
    cantidad: dato(formulario, `cantidad_${String(id)}`),
    precio: dato(formulario, `precio_${String(id)}`),
    con_igv: dato(formulario, `con_igv_${String(id)}`) || undefined,
  })))
  if (!cabecera.success && cabecera.error.issues.some((i) => i.path[0] === 'proveedor_id')) {
    return { ok: false, error: 'Elige el proveedor del padrón. Si es nuevo, regístralo con «Nuevo proveedor».' }
  }
  const faltaCodigo = !cabecera.success && cabecera.error.issues.find((i) => i.path[0] === 'codigo_interno')
  if (faltaCodigo) return { ok: false, error: faltaCodigo.message }
  if (!cabecera.success || !lineas.success) {
    return { ok: false, error: 'Revisa referencia, fecha, pago, cantidades y precios: el precio va con punto decimal y hasta diez decimales.' }
  }
  if ((cabecera.data.condicion === 'CONTADO' && cabecera.data.dias !== 0) ||
      (cabecera.data.condicion === 'CREDITO' && cabecera.data.dias === 0)) {
    return { ok: false, error: 'Indica 0 días para contado o un plazo de 1 a 365 días para crédito.' }
  }

  const supabase = await createClient()
  // El proveedor sale del padrón: la base copia su razón social en la compra y
  // ya no acepta un nombre escrito a mano.
  const { data, error } = await supabase.rpc('emitir_compra_agrupada', {
    p_id: cabecera.data.operacion_id,
    p_proveedor_id: cabecera.data.proveedor_id,
    p_referencia: cabecera.data.referencia,
    p_fecha: cabecera.data.fecha_estimada ?? null,
    p_detalles: lineas.data,
    p_condicion: cabecera.data.condicion,
    p_dias: cabecera.data.dias,
    p_moneda: cabecera.data.moneda,
    p_con_factura: cabecera.data.con_factura === 'true',
    p_codigo_interno: cabecera.data.codigo_interno,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (data !== cabecera.data.operacion_id) return { ok: false, error: 'La compra no quedó registrada. Recarga la pantalla.' }

  // La aprobación la decide la base al cerrar la compra, según la regla que fijó
  // Gerencia; aquí solo se lee para decirlo.
  const { data: emitida } = await supabase
    .from('ordenes_compra_materiales')
    .select('aprobacion')
    .eq('id', cabecera.data.operacion_id)
    .maybeSingle()

  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/compras/aprobacion')
  revalidatePath('/almacen/kardex')
  revalidatePath('/tesoreria/por-pagar')
  if (emitida?.aprobacion === 'POR_APROBAR') {
    return { ok: true, mensaje: 'Compra registrada. Pasa el monto que pide aprobación: queda por aprobar antes de enviarla al proveedor.' }
  }
  return { ok: true, mensaje: 'Compra y condición de pago registradas; Almacén ya puede esperar su recepción.' }
}

export async function registrarRecepcion(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'Tu perfil no puede registrar ingresos a almacén.' }
  const datos = z.object({
    operacion_id: z.guid(),
    compra_detalle_id: z.guid(),
    cantidad: z.coerce.number().positive(),
    documento_referencia: z.string().trim().min(2).max(100),
  }).safeParse({
    operacion_id: dato(formulario, 'operacion_id'),
    compra_detalle_id: dato(formulario, 'compra_detalle_id'),
    cantidad: dato(formulario, 'cantidad'),
    documento_referencia: dato(formulario, 'documento_referencia'),
  })
  if (!datos.success) return { ok: false, error: 'Indica cuánto llegó y la guía o documento del proveedor.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('registrar_recepcion_material', {
    p_id: datos.data.operacion_id,
    p_orden_compra_detalle_id: datos.data.compra_detalle_id,
    p_cantidad: datos.data.cantidad,
    p_documento_referencia: datos.data.documento_referencia,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (data !== datos.data.operacion_id) return {ok:false,error:NO_TOCO_NADA}

  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: 'Recepción registrada y saldo de almacén actualizado.' }
}

export async function despacharMaterial(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.despachar')) return { ok: false, error: 'Tu perfil no puede despachar materiales.' }
  const datos = z.object({
    operacion_id: z.guid(),
    requerimiento_detalle_id: z.guid(),
    cantidad: z.coerce.number().positive(),
    responsable_id: z.guid(),
    recibido_por_nombre: z.string().trim().min(3).max(160),
    foto_ruta: z.string().min(40).max(200),
  }).safeParse({
    operacion_id: dato(formulario, 'operacion_id'),
    requerimiento_detalle_id: dato(formulario, 'requerimiento_detalle_id'),
    cantidad: dato(formulario, 'cantidad'),
    responsable_id: dato(formulario, 'responsable_id'),
    recibido_por_nombre: dato(formulario, 'recibido_por_nombre'),
    foto_ruta: dato(formulario, 'foto_ruta'),
  })
  if (!datos.success) return { ok: false, error: 'Indica una cantidad y quién recibe el material.' }

  const supabase = await createClient()
  const { data: objeto, error: lectura } = await supabase.storage.from('evidencias-almacen').download(datos.data.foto_ruta)
  if(lectura || !objeto || objeto.size>10485760) return {ok:false,error:'No se pudo verificar la foto. Vuelve a cargarla.'}
  const cabecera = new Uint8Array(await objeto.slice(0,12).arrayBuffer())
  const jpg=cabecera[0]===255&&cabecera[1]===216&&cabecera[2]===255
  const png=[137,80,78,71,13,10,26,10].every((n,i)=>cabecera[i]===n)
  const webp=new TextDecoder().decode(cabecera.slice(0,4))==='RIFF'&&new TextDecoder().decode(cabecera.slice(8,12))==='WEBP'
  if(!jpg&&!png&&!webp) return {ok:false,error:'El archivo debe ser una foto JPG, PNG o WebP válida.'}
  const { data, error } = await supabase.rpc('despachar_material_con_foto', {
    p_id: datos.data.operacion_id,
    p_detalle: datos.data.requerimiento_detalle_id,
    p_cantidad: datos.data.cantidad,
    p_responsable: datos.data.responsable_id,
    p_recibe: datos.data.recibido_por_nombre,
    p_foto: datos.data.foto_ruta,
  })
  if (error) return { ok: false, error: errorDeMaterial(error) }
  if (data !== datos.data.operacion_id) return {ok:false,error:NO_TOCO_NADA}

  revalidatePath('/ordenes/[id]', 'page')
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex')
  return { ok: true, mensaje: 'Entrega registrada con la persona responsable del área.' }
}

/**
 * Ingreso general a Almacén. Con `material_id` es un material del catálogo; sin
 * él, el almacenero escribió el nombre y la base lo da de alta (o reutiliza el
 * que ya tenga ese nombre y esa unidad) antes de registrar el ingreso. Si el del
 * catálogo tiene la unidad por confirmar, viene con la que eligió Almacén y el
 * ingreso la confirma. El precio se escribe con IGV o sin IGV; el kardex lo
 * guarda sin IGV, como el de una OC.
 */
export async function registrarIngresoGeneral(_previo:unknown,formulario:FormData):Promise<ResultadoAccion> {
  const perfil=await exigirSesion()
  if(!puede(perfil,'almacen.recibir')) return {ok:false,error:'No tienes permiso para registrar ingresos al almacén.'}
  const v=z.object({operacion_id:z.guid(),material_id:z.guid().optional(),
    material_nuevo_id:z.guid().optional(),descripcion:z.string().trim().max(200).optional(),unidad_id:z.guid().optional(),
    cantidad:z.coerce.number().positive().multipleOf(0.001),
    origen:z.enum(['SALDO_INICIAL','INGRESO_GENERAL','DEVOLUCION']),documento:z.string().trim().min(2).max(100),
    precio:PRECIO_DE_COMPRA.optional(),con_igv:CON_IGV_DEL_FORMULARIO,moneda:z.enum(['PEN','USD']),devolucion:z.guid().optional()})
    .safeParse({operacion_id:dato(formulario,'operacion_id'),material_id:dato(formulario,'material_id')||undefined,
      material_nuevo_id:dato(formulario,'material_nuevo_id')||undefined,descripcion:dato(formulario,'descripcion')||undefined,
      unidad_id:dato(formulario,'unidad_id')||undefined,cantidad:dato(formulario,'cantidad'),origen:dato(formulario,'origen'),
      documento:dato(formulario,'documento'),precio:dato(formulario,'precio').trim()||undefined,con_igv:dato(formulario,'con_igv')||undefined,moneda:dato(formulario,'moneda'),
      devolucion:dato(formulario,'devolucion')||undefined})
  if(!v.success) return {ok:false,error:v.error.issues.find(i=>i.path[0]==='precio')?.message??'Revisa el material, cantidad, referencia y valor del ingreso.'}
  const precio=v.data.precio===undefined?null:v.data.con_igv?precioSinIgv(v.data.precio):v.data.precio
  const paraLaBase=precio===null?null:precioParaLaBase(precio)
  const db=await createClient()
  if(!v.data.material_id){
    if(!v.data.material_nuevo_id||!v.data.descripcion||v.data.descripcion.length<3) return {ok:false,error:'Escribe el nombre del material (al menos 3 letras).'}
    if(!v.data.unidad_id) return {ok:false,error:'Elige la unidad en que se cuenta el material nuevo.'}
    if(v.data.origen==='DEVOLUCION') return {ok:false,error:'Una devolución es de un material que ya salió: elígelo de la lista.'}
    const {data,error}=await db.rpc('registrar_ingreso_material_libre',{p_id:v.data.operacion_id,p_material_nuevo:v.data.material_nuevo_id,
      p_descripcion:v.data.descripcion,p_unidad:v.data.unidad_id,p_cantidad:v.data.cantidad,p_origen:v.data.origen,
      p_documento:v.data.documento,p_precio:paraLaBase,p_moneda:v.data.moneda})
    if(error) return {ok:false,error:mensajeDeError(error)}
    if(data!==v.data.operacion_id) return {ok:false,error:NO_TOCO_NADA}
    revalidatePath('/almacen/kardex')
    return {ok:true,mensaje:'Ingreso registrado. El material ya tiene saldo y aparece en las salidas.'}
  }
  if(v.data.origen==='DEVOLUCION'&&!v.data.devolucion) return {ok:false,error:'Elige la entrega que se devuelve.'}
  const ingreso={p_id:v.data.operacion_id,p_material:v.data.material_id,p_cantidad:v.data.cantidad,
    p_origen:v.data.origen,p_documento:v.data.documento,p_precio:paraLaBase,p_moneda:v.data.moneda}
  // Lo devuelto ya salió en su unidad: no hay nada que confirmar.
  const confirma=v.data.origen!=='DEVOLUCION'?v.data.unidad_id:undefined
  const {data,error}=confirma
    ?await db.rpc('registrar_ingreso_con_unidad',{...ingreso,p_unidad:confirma})
    :await db.rpc('registrar_ingreso_almacen',{...ingreso,p_devolucion:v.data.devolucion??null})
  if(error) return {ok:false,error:mensajeDeError(error)}
  if(data!==v.data.operacion_id) return {ok:false,error:NO_TOCO_NADA}
  revalidatePath('/compras')
  revalidatePath('/almacen/kardex');revalidatePath('/ordenes/[id]','page')
  return {ok:true,mensaje:confirma?'Ingreso registrado en el kardex de Almacén. Su unidad quedó confirmada.':'Ingreso registrado en el kardex de Almacén.'}
}
