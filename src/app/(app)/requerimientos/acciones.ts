'use server'

import { pideMaterialPorOt } from '@/lib/dominio/acceso-orden'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { cambiosDelFormulario, datosDeCorreccion } from '@/lib/correccion-accion'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { CODIGOS_DE_TIPO_DE_OFICINA } from '@/lib/dominio/insumos-de-oficina'
import { frenaElRq, pedidoPorUnArea, type EstadoMetrado } from '@/lib/dominio/metrado-rq'
import { CODIGO_DEL_GASTO_OPERATIVO, MOTIVO_PLANTA_NO_ES_UNIDAD } from '@/lib/dominio/requerimientos'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

function dato(formulario: FormData, nombre: string) {
  const valor = formulario.get(nombre)
  return typeof valor === 'string' ? valor : ''
}

const CANTIDAD = z.coerce
  .number({ message: 'Indica la cantidad de cada insumo.' })
  .positive('La cantidad de cada insumo debe ser mayor que cero.')
  .max(999999999, 'Una cantidad es demasiado grande.')

/**
 * Cada insumo sale del catálogo de Almacén con su material; el que no está se
 * pide como material nuevo, con su nombre, unidad y categoría, y Almacén lo da
 * de alta al revisarlo. El nombre de un material del catálogo lo pone la base.
 */
const DEL_CATALOGO = z.object({
  material_id: z.guid('Elige cada insumo del catálogo de Almacén.'),
  cantidad: CANTIDAD,
  unidad_medida_id: z.guid('Elige la unidad de cada insumo.').nullish(),
})

const MATERIAL_NUEVO = z.object({
  nuevo: z.literal(true),
  descripcion: z
    .string()
    .trim()
    .min(3, 'Escribe el nombre de cada material nuevo en al menos 3 caracteres.')
    .max(300, 'El nombre de un material nuevo pasa de 300 caracteres.'),
  cantidad: CANTIDAD,
  unidad_medida_id: z.guid('Elige la unidad de cada material nuevo.'),
  categoria_id: z.guid('Elige la categoría de cada material nuevo.'),
  /** Solo el insumo nuevo de oficina: el tipo de su código ADM-<TIPO>-<CAT>-<NNN>. */
  tipo: z.enum(CODIGOS_DE_TIPO_DE_OFICINA, 'Elige el tipo de cada insumo nuevo de oficina.').optional(),
})

/** Una unión de zod responde «Invalid input» en inglés: cada insumo se mira con su forma. */
const LINEA = z.custom<unknown>().transform((linea, ctx) => {
  const esNuevo = typeof linea === 'object' && linea !== null && (linea as { nuevo?: unknown }).nuevo === true
  const r = (esNuevo ? MATERIAL_NUEVO : DEL_CATALOGO).safeParse(linea)
  if (!r.success) {
    ctx.addIssue({ code: 'custom', message: r.error.issues[0]?.message ?? 'Revisa los insumos.' })
    return z.NEVER
  }
  return r.data
})

function lineasDelFormulario(formulario: FormData): unknown {
  try {
    return JSON.parse(dato(formulario, 'lineas') || '[]')
  } catch {
    return null
  }
}

/**
 * El permiso de cada requerimiento, el mismo que exige `rq_exigir_del_area`
 * en la base para registrarlo y anularlo: el de operación, `requerimientos.emitir`
 * para cualquier área o `requerimientos.area` para la propia; el de
 * Administración, `requerimientos.administracion`.
 */
const PERMISO_DEL_TIPO = {
  // El supervisor (`requerimientos.area`) registra el de su propia área: la base
  // (`rq_exigir_del_area`) le niega el área que no es la suya.
  OPERACION: {
    permiso: ['requerimientos.emitir', 'requerimientos.area'],
    quien: 'No tienes permiso para registrar requerimientos de operación.',
  },
  ADMINISTRACION: { permiso: ['requerimientos.administracion'], quien: 'No tienes permiso para registrar requerimientos de Administración.' },
} as const satisfies Record<string, { permiso: readonly string[]; quien: string }>

/**
 * El requerimiento (RQ o RQA) que se registra y le llega primero a Almacén.
 * Exige el permiso de su tipo, el mismo que `emitir_requerimiento`. El RQ de
 * operación de quien no valida (la supervisión, Mantenimiento, el colaborador
 * de Diseño) nace como pedido y le llega primero a Requerimientos: lo decide la
 * base (migración 20261201100000), y el mensaje dice a quién le llegó.
 */
export async function emitirRequerimiento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  const tipo = z.enum(['OPERACION', 'ADMINISTRACION']).safeParse(dato(formulario, 'tipo'))
  if (!tipo.success) return { ok: false, error: 'Elige si el requerimiento es de operación o de Administración.' }
  const delTipo = PERMISO_DEL_TIPO[tipo.data]
  if (!puede(perfil, [...delTipo.permiso])) return { ok: false, error: delTipo.quien }
  const sinCodigo = tipo.data === 'ADMINISTRACION'
    ? 'Elige el código interno de la unidad; si es para la oficina, OFICINA.'
    : 'Elige el código interno de la unidad. Si es para el área, marca «Para el área (gasto operativo)».'

  const cabecera = z
    .object({
      operacion_id: z.guid(),
      area_id: z.guid('Elige el área que necesita los insumos.'),
      codigo_interno: z
        .string()
        .trim()
        .min(2, sinCodigo)
        .max(60, 'El código interno pasa de 60 caracteres.')
        // Como lo guarda el costeo (`normalizar_codigo_interno`): «pla_sr_04» escrito a mano es PLA_SR_04.
        .transform(normalizarCodigo),
      justificacion: z
        .string()
        .trim()
        .min(10, 'Explica para qué se necesita, en al menos 10 caracteres.')
        .max(1000, 'La justificación pasa de 1000 caracteres.'),
      fecha_requerida: z.iso.date().optional(),
    })
    .safeParse({
      operacion_id: dato(formulario, 'operacion_id'),
      area_id: dato(formulario, 'area_id'),
      codigo_interno: dato(formulario, 'codigo_interno'),
      justificacion: dato(formulario, 'justificacion'),
      fecha_requerida: dato(formulario, 'fecha_requerida') || undefined,
    })
  if (!cabecera.success) return { ok: false, error: cabecera.error.issues[0]?.message ?? 'Revisa el requerimiento.' }

  const lineas = z
    .array(LINEA, { message: 'Revisa los insumos y vuelve a intentarlo.' })
    .min(1, 'Agrega al menos un insumo.')
    .max(100, 'Un requerimiento lleva hasta 100 insumos. Divídelo en dos.')
    .safeParse(lineasDelFormulario(formulario))
  if (!lineas.success) return { ok: false, error: lineas.error.issues[0]?.message ?? 'Revisa los insumos.' }

  // El del área (gasto operativo) va con PLANTA y la base lo marca: lo que sale
  // del almacén para él va a PLANTA, no a una unidad ni a una OT.
  const paraElArea = tipo.data === 'OPERACION' && dato(formulario, 'para') === 'AREA'
  // El colaborador de Diseño pide el material de una OT, por su código: ni el
  // gasto del área ni otra cosa (segunda auditoría de la entrega 2). La pantalla
  // ya no se lo ofrece; esto cierra la acción si se la llama a mano.
  if (pideMaterialPorOt(perfil) && (paraElArea || tipo.data !== 'OPERACION')) {
    return { ok: false, error: 'Tú pides el material de una OT: ábrela en Requerimientos y usa «Añadir requerimiento».' }
  }
  if (paraElArea && cabecera.data.codigo_interno !== CODIGO_DEL_GASTO_OPERATIVO) {
    return { ok: false, error: 'Lo que es para el área va con PLANTA: vuelve a abrir el formulario.' }
  }
  // PLANTA no es una unidad: con «Para una unidad» (o desde una pestaña de
  // antes de esta opción) se pide con la opción del área, que la base marca.
  if (!paraElArea && tipo.data === 'OPERACION' && cabecera.data.codigo_interno === CODIGO_DEL_GASTO_OPERATIVO) {
    return { ok: false, error: MOTIVO_PLANTA_NO_ES_UNIDAD }
  }
  const supabase = await createClient()
  // El insumo nuevo del RQ de Administración entra a la base de insumos de
  // oficina antes del RQ, y el RQ lo pide del catálogo (pedido 24 de
  // Administración): solo Administración lo agrega, y la próxima vez ya está. Si
  // el mismo nombre y unidad ya estaba, la base devuelve ese y no lo duplica.
  let lineasDelRq: unknown[] = lineas.data
  if (tipo.data === 'ADMINISTRACION') {
    lineasDelRq = []
    for (const l of lineas.data as ({ nuevo?: true; descripcion?: string; unidad_medida_id?: string; categoria_id?: string; tipo?: string; cantidad: number } & Record<string, unknown>)[]) {
      if (!l.nuevo) {
        lineasDelRq.push(l)
        continue
      }
      if (!l.tipo) return { ok: false, error: `Elige el tipo del insumo nuevo «${l.descripcion}».` }
      const { data: insumo, error: sinInsumo } = await supabase
        .rpc('registrar_insumo_de_oficina', {
          p_id: crypto.randomUUID(),
          p_descripcion: l.descripcion ?? '',
          p_tipo: l.tipo,
          p_categoria_id: l.categoria_id ?? '',
          p_unidad_id: l.unidad_medida_id ?? '',
        })
        .single()
      if (sinInsumo || !insumo?.material_id) return { ok: false, error: sinInsumo ? mensajeDeError(sinInsumo) : `No se pudo registrar el insumo «${l.descripcion}».` }
      lineasDelRq.push({ material_id: insumo.material_id, cantidad: l.cantidad, unidad_medida_id: l.unidad_medida_id })
    }
  }
  const comun = {
    p_id: cabecera.data.operacion_id,
    p_area_id: cabecera.data.area_id,
    p_justificacion: cabecera.data.justificacion,
    p_fecha_requerida: cabecera.data.fecha_requerida ?? null,
    p_lineas: lineasDelRq as typeof lineas.data,
  }
  const { data, error } = paraElArea
    ? await supabase.rpc('emitir_requerimiento_del_area', comun)
    : await supabase.rpc('emitir_requerimiento', { ...comun, p_tipo: tipo.data, p_codigo_interno: cabecera.data.codigo_interno })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== cabecera.data.operacion_id) return { ok: false, error: 'El requerimiento no quedó registrado. Recarga la pantalla.' }

  const [{ data: emitido }, { data: metrado, error: sinMetrado }] = await Promise.all([
    supabase.from('requerimientos').select('numero, estado').eq('id', cabecera.data.operacion_id).maybeSingle(),
    // Lo que se pasa del metrado de Diseño espera su sustento antes de que Almacén lo revise.
    supabase.rpc('metrado_de_requerimientos', { p_requerimientos: [cabecera.data.operacion_id] }),
  ])
  const sePasan = (metrado ?? []).filter((m) => m.estado === 'SIN_SUSTENTO').map((m) => m.item)

  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/unidades')
  revalidatePath('/requerimientos/atencion')
  // Ya quedó registrado: si no se pudo leer, no se sabe si nació como pedido.
  if (!emitido) {
    return {
      ok: true,
      mensaje: pideMaterialPorOt(perfil)
        ? 'Requerimiento registrado. Le llega a Requerimientos para validarlo; vuelve a cargar la OT para verlo en «Lo que se pidió».'
        : 'Requerimiento registrado. Mira su tarjeta: dice si lo valida Requerimientos o ya lo revisa Almacén.',
    }
  }
  const numero = emitido.numero
  const esPedido = emitido.estado === 'PEDIDO'
  // Ya quedó registrado: sin el metrado no se sabe si Almacén lo revisa ya o espera el sustento.
  if (sinMetrado) {
    return {
      ok: true,
      mensaje: `${esPedido ? 'Pedido' : 'Requerimiento'} ${numero} registrado. ${
        pideMaterialPorOt(perfil)
          ? 'Si algún insumo se pasa del metrado de Diseño, arriba de esta OT te pide el sustento: vuelve a cargarla en un momento.'
          : 'Mira su tarjeta: si algún insumo se pasa del metrado de Diseño, ahí te pide el sustento.'
      }`,
    }
  }
  if (sePasan.length > 0) {
    const cuales = sePasan.length === 1 ? `El insumo ${sePasan[0]} se pasa` : `Los insumos ${sePasan.slice(0, -1).join(', ')} y ${sePasan.at(-1)} se pasan`
    return {
      ok: true,
      mensaje: `Requerimiento ${numero} registrado. ${cuales} del metrado de Diseño: escribe por qué ${
        // El colaborador de Diseño no ve la tarjeta: sustenta en el aviso de arriba de la OT.
        pideMaterialPorOt(perfil) ? 'con «Escribir el sustento», en el aviso «se pasa del metrado» de esta OT' : 'en su tarjeta, con «Escribir el sustento»'
      }. ${
        esPedido
          ? 'Requerimientos valida el pedido y autoriza lo que se pasa, y Almacén lo revisa después.'
          : puede(perfil, 'requerimientos.autorizar_metrado')
            ? 'Después dale tu visto en «Insumos por autorizar»: Almacén lo revisa cuando lo autorices.'
            : 'Almacén lo revisa cuando Requerimientos lo autorice.'
      }`,
    }
  }
  if (esPedido) {
    return { ok: true, mensaje: `Pedido ${numero} registrado. Le llegó a Requerimientos para validarlo; cuando lo valide, pasa a Almacén.` }
  }
  return { ok: true, mensaje: `Requerimiento ${numero} registrado. Ya le llegó a Almacén para revisar el stock.` }
}

/** Lo que se le dice al colaborador de Diseño, con las mismas palabras que la base. */
const NO_CORRIGE_NI_ANULA = 'Tú no corriges ni anulas requerimientos: si algo cambió, añade otro requerimiento. Requerimientos lo revisa al validarlo.'

/**
 * Anular mientras nadie lo compra. Lo anula quien lleva su tipo, o el
 * supervisor el que registró él: la base (`anular_requerimiento` →
 * `rq_exigir_del_area`) mira el tipo, el área y quién lo registró.
 */
export async function anularRequerimiento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.area'])) {
    return { ok: false, error: 'No tienes permiso para anular requerimientos.' }
  }
  // El colaborador de Diseño solo pide (migración 20261207510000): la base también lo rechaza.
  if (pideMaterialPorOt(perfil)) return { ok: false, error: NO_CORRIGE_NI_ANULA }

  const analisis = z
    .object({
      id: z.guid(),
      motivo: z
        .string()
        .trim()
        .min(10, 'Cuenta por qué se anula, en al menos 10 caracteres.')
        .max(500, 'El motivo pasa de 500 caracteres.'),
    })
    .safeParse({ id: formulario.get('id'), motivo: dato(formulario, 'motivo') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }

  const supabase = await createClient()
  // El pedido de otro que anula Requerimientos es un rechazo: a quien lo pidió le llega el motivo.
  const { data: antes } = await supabase.from('requerimientos').select('numero, estado, creado_por').eq('id', analisis.data.id).maybeSingle()
  const { data, error } = await supabase.rpc('anular_requerimiento', { p_id: analisis.data.id, p_motivo: analisis.data.motivo })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El requerimiento no se anuló. Recarga la pantalla.' }

  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/unidades')
  revalidatePath('/requerimientos/atencion')
  if (antes?.estado === 'PEDIDO' && antes.creado_por !== perfil.id) {
    return { ok: true, mensaje: `Pedido ${antes.numero} rechazado. Queda anulado con su número y su motivo, y a quien lo pidió le llegó el motivo.` }
  }
  return { ok: true, mensaje: 'Requerimiento anulado. Queda con su número y su motivo.' }
}

const CAMBIOS_RQ = z.object({
  codigo_interno: z
    .string()
    .trim()
    .min(2, 'El código interno va de 2 a 60 caracteres.')
    .max(60, 'El código interno va de 2 a 60 caracteres.')
    .transform(normalizarCodigo)
    .optional(),
  justificacion: z.string().trim().min(10, 'La justificación va de 10 a 1000 caracteres.').max(1000, 'La justificación va de 10 a 1000 caracteres.').optional(),
  fecha_requerida: z.union([z.iso.date({ message: 'Revisa la fecha en que se necesita.' }), z.literal('')]).optional(),
  lineas: z
    .array(
      z.object({
        item: z.number().int().positive(),
        cantidad: CANTIDAD.optional(),
        material_id: z.guid('Elige cada insumo del catálogo de Almacén.').optional(),
      }),
    )
    .max(100)
    .optional(),
})

/**
 * Corregir un requerimiento registrado: el código, la justificación, la fecha y
 * la cantidad o el material de cada insumo, siempre con su motivo y su
 * justificante. Lo corrige quien lleva su tipo, o el supervisor el que
 * registró él, igual que en la base (`corregir_requerimiento` →
 * `rq_exigir_del_area`). El aviso le llega a Almacén si el
 * RQ sigue por revisar y, si no, a quien hace su compra: el mensaje lo dice
 * igual que la base (`corregir_requerimiento` → `fn_rq_avisar`). Del RQ que
 * espera el visto, Almacén no recibe nada hasta que quede libre (migración
 * 20261203700000).
 */
export async function corregirRequerimiento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.area'])) {
    return { ok: false, error: 'No tienes permiso para corregir requerimientos.' }
  }
  if (pideMaterialPorOt(perfil)) return { ok: false, error: NO_CORRIGE_NI_ANULA }
  const id = z.guid().safeParse(formulario.get('id'))
  if (!id.success) return { ok: false, error: 'No se reconoció el requerimiento. Vuelve a cargar la pantalla.' }
  const correccion = datosDeCorreccion(formulario)
  if (!correccion.ok) return correccion
  const cambios = CAMBIOS_RQ.safeParse(cambiosDelFormulario(formulario))
  if (!cambios.success) return { ok: false, error: cambios.error.issues[0]?.message ?? 'Revisa lo que corriges.' }

  const supabase = await createClient()
  // Lo que era antes: el del área deja de serlo con otro código, y un RQ de
  // una unidad no pasa a PLANTA (lo del área se pide con su opción).
  const { data: antes } = await supabase.from('requerimientos').select('tipo, para_el_area').eq('id', id.data).maybeSingle()
  const codigoNuevo = cambios.data.codigo_interno ? normalizarCodigo(cambios.data.codigo_interno) : null
  if (antes?.tipo === 'OPERACION' && !antes.para_el_area && codigoNuevo === CODIGO_DEL_GASTO_OPERATIVO) {
    return { ok: false, error: MOTIVO_PLANTA_NO_ES_UNIDAD }
  }
  const dejaDeSerDelArea = Boolean(antes?.para_el_area && codigoNuevo && codigoNuevo !== CODIGO_DEL_GASTO_OPERATIVO)
  const c = correccion.datos
  const { data, error } = await supabase.rpc('corregir_requerimiento', {
    p_correccion: c.correccion_id,
    p_id: id.data,
    p_motivo: c.motivo,
    p_justificante: c.justificante_ruta,
    p_nombre: c.justificante_nombre,
    p_cambios: cambios.data,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== id.data) return { ok: false, error: 'El requerimiento no se corrigió. Recarga la pantalla.' }

  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/unidades')
  revalidatePath('/requerimientos/atencion')
  // Corregir no cambia el estado: el de ahora es el que eligió a quién avisar
  // (corregir_requerimiento: por revisar o listo, Almacén; si no, quien compra).
  // El RQA en compra avisa a la administradora, que es quien lo corrige: no se dice.
  const [{ data: rq }, { data: metrado, error: sinMetrado }] = await Promise.all([
    supabase.from('requerimientos').select('estado, tipo, codigo_interno, creado_por, validado_en').eq('id', id.data).maybeSingle(),
    // Si pasó a otro código, el visto era para el de antes
    // (migración 20261126920000): lo que se pasa del metrado nuevo se sustenta otra vez.
    supabase.rpc('metrado_de_requerimientos', { p_requerimientos: [id.data] }),
  ])
  // El pedido por validar: lo de Almacén le llega a Requerimientos, y a quien lo
  // pidió, lo que le cambió Requerimientos (`corregir_requerimiento`).
  const avisoDelPedido = rq?.estado === 'PEDIDO'
    ? puede(perfil, 'requerimientos.validar') ? ' A quien lo pidió le llegó lo que cambiaste.' : ' A Requerimientos le llegó el aviso.'
    : null
  // Lo que no tiene sustento, o tiene uno que Requerimientos no autorizó, se sustenta otra vez.
  const sePasan = (metrado ?? []).filter((m) => m.estado === 'SIN_SUSTENTO' || m.estado === 'RECHAZADO').map((m) => m.item)
  const autoriza = puede(perfil, 'requerimientos.autorizar_metrado')
  // Mientras espera el visto, a Almacén no le llega (migración 20261203700000):
  // recibe «Ya puedes revisar» cuando quede libre. Si algo todavía no tiene
  // sustento, lo dice la frase de abajo. Sin el metrado no se sabe: lo dice la tarjeta.
  const esperaElVisto = rq?.estado === 'POR_ATENDER' && (metrado ?? []).some((m) => frenaElRq(m.estado as EstadoMetrado))
  const avisoDeAlmacen = sinMetrado
    ? ' Mira su tarjeta: dice si ya lo revisa Almacén o si se pasa del metrado y espera el visto.'
    : !esperaElVisto
    ? ' A Almacén le llegó el aviso.'
    : sePasan.length > 0
      ? ''
      : ` Almacén lo revisa cuando ${autoriza ? 'lo autorices en «Insumos por autorizar»' : 'Requerimientos lo autorice'}.`
  const aviso =
    (dejaDeSerDelArea ? ` Ya no es gasto operativo del área: lo que salga para él va a ${rq?.codigo_interno ?? codigoNuevo}.` : '')
    + (avisoDelPedido !== null ? avisoDelPedido : rq?.estado === 'POR_ATENDER' || rq?.estado === 'LISTO_EN_ALMACEN' ? avisoDeAlmacen : rq && rq.tipo !== 'ADMINISTRACION' ? ' A Logística le llegó el aviso.' : '')
  if (sePasan.length > 0) {
    // El sustento del pedido de un área lo escribe quien lo pidió (migración
    // 20261203400000): a quien da el visto no se le manda a un botón que no tiene.
    const loSustentaQuienPidio =
      autoriza && perfil.rol.codigo !== 'ADMIN' && rq != null && rq.creado_por !== perfil.id && pedidoPorUnArea(rq)
    const cuales = sePasan.length === 1 ? `El insumo ${sePasan[0]} se pasa` : `Los insumos ${sePasan.slice(0, -1).join(', ')} y ${sePasan.at(-1)} se pasan`
    return {
      ok: true,
      mensaje: `Requerimiento corregido, con su justificante.${aviso} ${cuales} del metrado de Diseño para ${rq?.codigo_interno ?? 'su código'} y no ${sePasan.length === 1 ? 'tiene' : 'tienen'} su visto: ${
        loSustentaQuienPidio
          ? 'quien lo pidió escribe por qué en su tarjeta, y después lo autorizas o no en «Insumos por autorizar». No sale del almacén hasta entonces.'
          : `escribe por qué en su tarjeta, con «Escribir el sustento». No sale del almacén hasta que ${autoriza ? 'lo autorices en «Insumos por autorizar»' : 'Requerimientos lo autorice'}.`
      }`,
    }
  }
  return { ok: true, mensaje: `Requerimiento corregido, con su justificante.${aviso}` }
}

const CONFORMIDAD = z
  .object({
    id: z.guid('Vuelve a cargar la pantalla.'),
    movimiento: z.guid('Vuelve a cargar la pantalla.'),
    tipo: z.enum(['NO_LLEGO', 'LLEGO_INCOMPLETO'], { message: 'Elige si no llegó o si llegó incompleto.' }),
    recibido: z.union([z.literal(''), z.coerce.number({ message: 'Indica cuánto llegó.' }).positive('Indica cuánto llegó: más que cero.')]),
    nota: z.string().trim().min(10, 'Cuenta qué pasó en al menos 10 caracteres.').max(500, 'La nota pasa de 500 caracteres.'),
  })
  .refine((d) => d.tipo === 'NO_LLEGO' || d.recibido !== '', { message: 'Indica cuánto llegó.', path: ['recibido'] })

/**
 * Quien pidió el RQ anota que una salida no le llegó, o llegó incompleta
 * (plan 2, entrega 2.2). La salida del kardex no se toca: la nota es una fila
 * aparte. Quién puede, lo decide la base (`anotar_conformidad_salida`): quien
 * registró el RQ, Requerimientos, el supervisor del área o Administración en lo
 * suyo, nunca Almacén.
 */
export async function anotarConformidad(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.area'])) {
    return { ok: false, error: 'La conformidad de una salida la anota quien pidió el requerimiento.' }
  }
  const analisis = CONFORMIDAD.safeParse({
    id: formulario.get('id'),
    movimiento: formulario.get('movimiento'),
    tipo: formulario.get('tipo'),
    recibido: dato(formulario, 'recibido').trim(),
    nota: dato(formulario, 'nota'),
  })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  const d = analisis.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('anotar_conformidad_salida', {
    p_id: d.id,
    p_movimiento: d.movimiento,
    p_tipo: d.tipo,
    p_cantidad_recibida: d.tipo === 'LLEGO_INCOMPLETO' && d.recibido !== '' ? d.recibido : null,
    p_nota: d.nota,
  })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== d.id) return { ok: false, error: 'La nota no quedó anotada. Recarga la pantalla.' }

  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/atencion')
  return { ok: true, mensaje: 'Anotado. Almacén recibió el aviso.' }
}

const VALIDACION = z.object({
  id: z.guid('Vuelve a cargar la pantalla.'),
  nota: z.string().trim().max(500, 'La nota pasa de 500 caracteres.'),
})

/**
 * El pedido del colaborador de Diseño nace con el área Diseño y «Material para
 * la OT …»: Requerimientos pone el área que lo necesita y completa para qué es
 * al validarlo (`completar_y_validar_pedido`, migración 20261209100000).
 */
const COMPLETAR = z.object({
  area_id: z.guid('Elige el área que necesita los insumos.'),
  justificacion: z
    .string()
    .trim()
    .min(10, 'Explica para qué se necesita, en al menos 10 caracteres.')
    .max(1000, 'La justificación pasa de 1000 caracteres.'),
  fecha_requerida: z.iso.date('Revisa la fecha en que se necesita.').optional(),
})

/**
 * Requerimientos valida el pedido de un área y lo pasa a Almacén (migración
 * 20261201100000). Exige `requerimientos.validar`, el mismo permiso que
 * `validar_requerimiento` en la base; la nota es opcional y la leen Almacén y
 * quien lo pidió.
 */
export async function validarRequerimiento(_previo: unknown, formulario: FormData): Promise<ResultadoAccion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'requerimientos.validar')) {
    return { ok: false, error: 'No tienes permiso: el pedido de material de un área lo valida Requerimientos.' }
  }
  const analisis = VALIDACION.safeParse({ id: formulario.get('id'), nota: dato(formulario, 'nota') })
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Vuelve a cargar la pantalla.' }
  // Solo el pedido que llega sin su área (el del colaborador de Diseño) trae estos campos.
  const completa = formulario.has('area_id')
    ? COMPLETAR.safeParse({
        area_id: dato(formulario, 'area_id'),
        justificacion: dato(formulario, 'justificacion'),
        fecha_requerida: dato(formulario, 'fecha_requerida') || undefined,
      })
    : null
  if (completa && !completa.success) return { ok: false, error: completa.error.issues[0]?.message ?? 'Revisa el área y para qué es.' }

  const supabase = await createClient()
  const { data, error } = completa
    ? await supabase.rpc('completar_y_validar_pedido', {
        p_id: analisis.data.id,
        p_area_id: completa.data.area_id,
        p_justificacion: completa.data.justificacion,
        p_fecha_requerida: completa.data.fecha_requerida ?? null,
        p_nota: analisis.data.nota || null,
      })
    : await supabase.rpc('validar_requerimiento', { p_id: analisis.data.id, p_nota: analisis.data.nota || null })
  if (error) return { ok: false, error: mensajeDeError(error) }
  if (data !== analisis.data.id) return { ok: false, error: 'El pedido no se validó. Recarga la pantalla.' }

  revalidatePath('/requerimientos')
  revalidatePath('/requerimientos/unidades')
  revalidatePath('/requerimientos/atencion')
  // El que Almacén ya revisó sin esperar (regla 15): no pasa a Almacén, ya está ahí.
  if (formulario.get('despues') === '1') {
    revalidatePath('/entre-areas')
    return { ok: true, mensaje: 'Validado. Almacén ya lo había revisado: el pendiente se cerró y a quien lo pidió le llega el aviso.' }
  }
  const [{ data: rq }, { data: metrado, error: sinMetrado }] = await Promise.all([
    supabase.from('requerimientos').select('numero').eq('id', analisis.data.id).maybeSingle(),
    supabase.rpc('metrado_de_requerimientos', { p_requerimientos: [analisis.data.id] }),
  ])
  // Ya quedó validado: sin poder leerlo, la tarjeta dice cómo sigue.
  if (!rq) return { ok: true, mensaje: 'Pedido validado. Mira su tarjeta: dice si ya lo revisa Almacén o si se pasa del metrado y espera el sustento y el visto.' }
  const numero = rq.numero
  // Ya quedó validado: sin el metrado no se sabe si Almacén lo revisa ya o espera el visto.
  if (sinMetrado) {
    return { ok: true, mensaje: `Pedido ${numero} validado. Mira su tarjeta: dice si ya lo revisa Almacén o si se pasa del metrado y espera el sustento y el visto.` }
  }
  // Lo que se pasa del metrado espera el visto de Requerimientos (migración
  // 20261203400000): el aviso a Almacén sale cuando se autoriza. Quien valida es
  // casi siempre quien da ese visto: se le dice qué le falta a él.
  const estados = (metrado ?? []).map((m) => m.estado ?? '')
  const faltaSustento = estados.some((e) => e === 'SIN_SUSTENTO' || e === 'RECHAZADO')
  const frenado = faltaSustento || estados.includes('POR_AUTORIZAR')
  const autoriza = puede(perfil, 'requerimientos.autorizar_metrado')
  return {
    ok: true,
    mensaje: frenado
      ? `Pedido ${numero} validado. Se pasa del metrado de Diseño: ${
          faltaSustento
            ? `falta el sustento de quien lo pidió${autoriza ? ' y después tu visto en «Insumos por autorizar»' : ' y el visto de Requerimientos'}`
            : autoriza
              ? 'ya tiene su sustento y falta tu visto en «Insumos por autorizar»'
              : 'falta el visto de Requerimientos'
        }. Almacén lo revisa después. A quien lo pidió le llegó el aviso.`
      : `Pedido ${numero} validado: ya le llegó a Almacén para revisar el stock, y a quien lo pidió, el aviso.`,
  }
}
