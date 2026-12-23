'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, NO_TOCO_NADA, type ResultadoAccion } from '@/lib/acciones'
import { cantidad as conDecimales } from '@/lib/format'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { seguirSinEsperar } from '@/lib/entre-areas/seguir'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor.trim() : ''
}

const DOCUMENTOS_RECIBIDOS = z.object({
  tipo: z.enum(['OC', 'OS'], { message: 'Elige la orden de compra o de servicio.' }),
  orden_id: z.guid({ message: 'Elige la orden de compra o de servicio.' }),
  factura: z.string().max(40, 'El comprobante va con su serie y su número, hasta 40 caracteres.'),
  guia: z.string().max(40, 'La guía va con su serie y su número, hasta 40 caracteres.'),
  observacion: z.string().max(500, 'La observación va hasta 500 caracteres.'),
  // Cuándo cambió la fila que mostró la pantalla, tal como la dio la base (con
  // sus microsegundos: pasarla por `Date` la cortaría y no calzaría nunca).
  mostrado: z.string().max(40),
})

/**
 * Lo que Almacén recibió de una OC u OS: la factura y la guía del proveedor, con
 * su número, y la nota de la fila. El mismo permiso que exige la base
 * (`anotar_documentos_recibidos` → `almacen.recibir`); la tabla no se escribe
 * directo. Vaciar un número quita su marca. Si otra pantalla anotó algo
 * después de que esta mostró la fila, la base lo rechaza en vez de pisarlo.
 */
export async function anotarDocumentosRecibidos(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'Lo que llega de cada compra lo anota Almacén.' }
  const v = DOCUMENTOS_RECIBIDOS.safeParse({
    tipo: dato(formulario, 'tipo'),
    orden_id: dato(formulario, 'orden_id'),
    factura: dato(formulario, 'factura'),
    guia: dato(formulario, 'guia'),
    observacion: dato(formulario, 'observacion'),
    mostrado: dato(formulario, 'mostrado'),
  })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Revisa la factura, la guía y la observación.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anotar_documentos_recibidos', {
    p_orden_compra: v.data.tipo === 'OC' ? v.data.orden_id : null,
    p_orden_servicio: v.data.tipo === 'OS' ? v.data.orden_id : null,
    p_factura: v.data.factura,
    p_guia: v.data.guia,
    p_observacion: v.data.observacion,
    p_mostrado: v.data.mostrado || null,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (!data) return { ok: false, error: NO_TOCO_NADA }

  revalidatePath('/almacen/compras')
  const partes = [v.data.factura && 'la factura', v.data.guia && 'la guía'].filter(Boolean)
  return {
    ok: true,
    mensaje: partes.length > 0 ? `Anotado: llegó ${partes.join(' y ')}.` : 'Guardado: sin factura ni guía recibidas.',
  }
}

export type RecepcionDeAhora = {
  factura: string | null
  guia: string | null
  observacion: string | null
  /** Cuándo cambió, tal como lo da la base, para volver a anotar sobre esto. */
  mostrado: string | null
}

/**
 * Lo que Almacén tiene anotado ahora de una OC u OS, para la ventana que chocó
 * con otra pantalla: se lee sin refrescar la lista, que en «Pendientes» podía
 * sacar la fila y llevarse la ventana con lo escrito.
 */
export async function leerRecepcionDeAhora(tipo: 'OC' | 'OS', ordenId: string): Promise<ResultadoAccion<RecepcionDeAhora>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'Lo que llega de cada compra lo anota Almacén.' }
  const id = z.guid().safeParse(ordenId)
  if (!id.success || (tipo !== 'OC' && tipo !== 'OS')) return { ok: false, error: 'Elige la orden de compra o de servicio.' }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('recepcion_documentos_compra')
    .select('factura_numero, guia_numero, observacion, actualizado_en')
    .eq(tipo === 'OC' ? 'orden_compra_id' : 'orden_servicio_id', id.data)
    .maybeSingle()
  if (error) return { ok: false, error: mensajeDeError(error) }
  return {
    ok: true,
    datos: {
      factura: data?.factura_numero ?? null,
      guia: data?.guia_numero ?? null,
      observacion: data?.observacion ?? null,
      mostrado: data?.actualizado_en ?? null,
    },
  }
}

const RECIBIR_SIN_ENTREGA = z.object({
  orden_compra_id: z.guid({ message: 'Elige la orden de compra.' }),
  nombre: z.string().max(60, 'Vuelve a abrir la ventana: el nombre de la orden no se leyó bien.'),
  documento: z
    .string()
    .min(2, 'Escribe la guía o el documento con que llegó.')
    .max(100, 'La guía o el documento va hasta 100 caracteres.'),
})

/**
 * Almacén recibe lo que llegó de una OC aprobada que Logística no marcó
 * entregada (regla 18 en «Avisa», entrega 3 del plan de áreas conectadas pero
 * independientes). Primero anota el motivo (`entre_areas_seguir`); después
 * registra cada línea con su id de esta pantalla, así que reenviar lo mismo
 * tras perder la respuesta no la recibe dos veces. La primera recepción da la
 * entrega por hecha y Logística recibe el aviso para revisarla.
 */
export async function recibirSinEntrega(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'almacen.recibir')) return { ok: false, error: 'Lo que llega de cada compra lo recibe Almacén.' }
  const v = RECIBIR_SIN_ENTREGA.safeParse({
    orden_compra_id: dato(formulario, 'orden_compra_id'),
    nombre: dato(formulario, 'nombre'),
    documento: dato(formulario, 'documento'),
  })
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Revisa lo que llegó y la guía.' }

  // Lo que llegó de cada línea, con su id; la que se deja en cero no se recibe.
  const pedidas: { linea: string; clave: string; cantidad: number }[] = []
  for (const linea of formulario.getAll('linea')) {
    const id = z.guid().safeParse(linea)
    const clave = z.guid().safeParse(dato(formulario, `clave_${linea}`))
    const texto = dato(formulario, `cantidad_${linea}`)
    const cantidad = texto === '' ? 0 : Number(texto)
    if (!id.success || !clave.success || !Number.isFinite(cantidad) || cantidad < 0) {
      return { ok: false, error: 'Escribe cuánto llegó de cada material, o 0 si no llegó.' }
    }
    if (cantidad > 0) pedidas.push({ linea: id.data, clave: clave.data, cantidad })
  }
  if (pedidas.length === 0) return { ok: false, error: 'Escribe cuánto llegó de al menos un material.' }

  const supabase = await createClient()
  // El mismo envío otra vez (no llegó la respuesta): lo que ya entró con su id
  // no se vuelve a pedir, y si entró todo se dice así, no «ya no espera».
  // Lo que se puede recibir ahora se lee a la vez: si otra cuenta ya la recibió
  // o el conductor salió entretanto, no queda nada por recibir aquí y se dice en
  // vez de chocar con la base.
  const [
    { data: yaEntraron, error: lecturaPrevia },
    { data: lineas, error: lectura },
  ] = await Promise.all([
    supabase
      .from('movimientos_materiales')
      .select('id, cantidad, documento_referencia, orden_compra_detalle_id')
      .in('id', pedidas.map((p) => p.clave)),
    supabase.rpc('lineas_por_recibir_sin_entrega'),
  ])
  if (lecturaPrevia) return { ok: false, error: mensajeDeError(lecturaPrevia) }
  const entradas = new Map((yaEntraron ?? []).map((m) => [m.id, m]))
  // Con la misma clave y otra cantidad o guía ya no es el mismo envío: lo
  // primero quedó y lo cambiado no se guarda. Se dice cómo quedó, no «listo».
  const cambiada = pedidas.find((p) => {
    const m = entradas.get(p.clave)
    return (
      m !== undefined &&
      (m.orden_compra_detalle_id !== p.linea ||
        Number(m.cantidad) !== p.cantidad ||
        (m.documento_referencia ?? '').trim() !== v.data.documento.trim())
    )
  })
  if (cambiada) {
    const m = entradas.get(cambiada.clave)!
    return {
      ok: false,
      error: `Esta recepción ya quedó registrada la primera vez que la enviaste, con ${conDecimales(Number(m.cantidad))} y la guía ${m.documento_referencia ?? 'sin número'}: lo que cambiaste al reenviarla no se guardó. Recarga la pantalla para ver cómo quedó.`,
    }
  }
  const porRecibir = pedidas.filter((p) => !entradas.has(p.clave))
  if (porRecibir.length === 0) {
    revalidar()
    return { ok: true, mensaje: 'Esta recepción ya había quedado registrada la primera vez que la enviaste.' }
  }

  if (lectura) return { ok: false, error: mensajeDeError(lectura) }
  const deLaCompra = new Map((lineas ?? []).filter((l) => l.orden_compra_id === v.data.orden_compra_id).map((l) => [l.linea, l]))
  if (deLaCompra.size === 0) {
    return {
      ok: false,
      error: `La ${v.data.nombre || 'compra'} ya no tiene nada por recibir aquí: recarga la pantalla para ver cómo está.`,
    }
  }
  // La que ya se entregó a Almacén no pide motivo: la marcó el conductor al
  // dejarla, o se dio por hecha con la primera recepción de aquí.
  const yaRecibida = [...deLaCompra.values()].some((l) => l.ya_recibida)
  for (const p of porRecibir) {
    const l = deLaCompra.get(p.linea)
    if (!l) return { ok: false, error: 'Uno de los materiales ya no está por recibir: recarga la pantalla.' }
    if (p.cantidad > Number(l.pendiente ?? 0)) {
      return { ok: false, error: `De ${l.descripcion} faltan llegar ${conDecimales(Number(l.pendiente ?? 0))}${l.unidad ? ` ${l.unidad}` : ''}: no se puede recibir más.` }
    }
  }

  if (!yaRecibida) {
    const sinSeguir = await seguirSinEsperar(
      supabase,
      formulario,
      REGLAS_DE_COMPRAS.recibirSinEntrega,
      'ORDEN_COMPRA',
      v.data.orden_compra_id,
      'Logística',
    )
    if (sinSeguir) return { ok: false, error: sinSeguir }
  }

  let recibidas = 0
  for (const p of porRecibir) {
    const { data, error } = await supabase.rpc('registrar_recepcion_material', {
      p_id: p.clave,
      p_orden_compra_detalle_id: p.linea,
      p_cantidad: p.cantidad,
      p_documento_referencia: v.data.documento,
    })
    if (error || data !== p.clave) {
      if (recibidas > 0) revalidar()
      const motivo = error ? mensajeDeError(error) : NO_TOCO_NADA
      return {
        ok: false,
        error:
          recibidas > 0
            ? `Se recibieron ${recibidas} de ${porRecibir.length} materiales; el siguiente no: ${motivo}`
            : motivo,
      }
    }
    recibidas++
  }
  const sinGuia = await anotarLaGuiaSiFalta(supabase, v.data.orden_compra_id, v.data.documento.trim())
  revalidar()
  const cuantos = recibidas === 1 ? '1 material' : `${recibidas} materiales`
  return {
    ok: true,
    mensaje:
      (yaRecibida
        ? `${v.data.nombre || 'Compra'}: recibido ${cuantos} más.`
        : `${v.data.nombre || 'Compra'}: recibido ${cuantos}. Logística recibe el aviso para revisarla.`) + sinGuia,
  }
}

/**
 * La guía con que llegó la compra queda anotada en «Almacén recibió» si todavía
 * no hay nada anotado de esa OC: sin eso la fila pedía otra vez la guía que se
 * acababa de escribir. Si ya hay algo anotado no se toca (la base no pisa lo de
 * otra pantalla). Devuelve lo que hay que decir si no quedó anotada.
 */
async function anotarLaGuiaSiFalta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ordenCompra: string,
  guia: string,
): Promise<string> {
  const NO_QUEDO = ' La guía no quedó anotada en «Almacén recibió»: anótala ahí con su serie y número.'
  // La base pide la guía de 3 a 40 caracteres; fuera de eso se anota a mano.
  if (guia.length < 3 || guia.length > 40) return NO_QUEDO
  const { data: anotado, error } = await supabase
    .from('recepcion_documentos_compra')
    .select('id')
    .eq('orden_compra_id', ordenCompra)
    .maybeSingle()
  if (error) return NO_QUEDO
  if (anotado) return ''
  const { error: alAnotar } = await supabase.rpc('anotar_documentos_recibidos', {
    p_orden_compra: ordenCompra,
    p_orden_servicio: null,
    p_factura: null,
    p_guia: guia,
    p_observacion: null,
    p_mostrado: null,
  })
  return alAnotar ? NO_QUEDO : ''
}

function revalidar() {
  revalidatePath('/almacen/compras')
  revalidatePath('/almacen/kardex')
  revalidatePath('/compras/ordenes')
  revalidatePath('/recojos')
}
