'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { otParaCorregir } from '@/lib/datos/crear-ot'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { enUnRenglon } from '@/lib/dominio/cambio-de-accesorios'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

import { accesorio, enJson, motivoDelPdf } from '../../ficha-esquemas'

const SIN_PERMISO = 'No tienes permiso para cambiar los accesorios de la OT.'
const TIPO: Record<string, string> = { SEMIRREMOLQUE: 'Semirremolque', CARROCERIA_MONTADA: 'Carrocería montada' }
const VOLVER = 'Vuelve a abrir el cambio desde la OT.'
const CERRADAS = ['ENTREGADA', 'FACTURADA', 'ANULADA']

// El id de los que ya estaban; `null` en los que se agregan. Siempre presente,
// para que la huella del envío sea la misma al volver a preguntar.
const accesorioConId = accesorio.extend({ id: z.guid({ message: VOLVER }).nullable() })

const esquemaCambio = z.object({
  orden_id: z.guid({ message: VOLVER }),
  version: z.coerce.number().int().min(2, VOLVER).max(999, VOLVER),
  motivo: z
    .string()
    .trim()
    .min(5, 'Escribe por qué cambian los accesorios: queda en el aviso a las áreas, en la OT y en el PDF.')
    .max(450, 'El motivo pasa de 450 caracteres: acórtalo.'),
  accesorios: enJson(z.array(accesorioConId).max(200, 'Los accesorios pasan de 200: revisa la lista.'), 'Los accesorios no llegaron bien: vuelve a intentar.'),
})

type Cambiados = { id: string; numero: string; version: number; cambio: string | null; yaEstaba?: boolean }

/**
 * Administración cambia los accesorios de una OT emitida en el sistema cuando
 * el taller ya empezó (decisión del 16/12; migración 20261229100000): arma el
 * PDF de la versión nueva con la ficha como está y los accesorios nuevos, lo
 * sube, y la base cambia la lista (lo que no cambia conserva su visto bueno;
 * lo cambiado lo pierde y queda «Por revisar» en la ficha de taller), guarda la
 * versión y avisa a cada área para que marque «Enterado».
 */
export async function cambiarAccesoriosDeLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<Cambiados>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: SIN_PERMISO }

  const analisis = esquemaCambio.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa el cambio de accesorios.' }
  const v = analisis.data
  const supabase = await createClient()

  // ¿Esa versión ya está? 'misma': la guardó quien cambia con lo mismo (la
  // respuesta se perdió y volvió a pulsar); 'mia': la guardó quien cambia,
  // con otra cosa (cambió algo antes de volver a pulsar, o la guardó desde
  // otra pestaña); 'otra': la guardó otra persona; null: no está.
  type Estado = 'misma' | 'mia' | 'otra'
  const yaEsta = async (): Promise<{ estado: Estado; cambio: string | null } | null> => {
    const { data, error } = await supabase.rpc('cambio_de_accesorios_guardado', {
      p_orden: v.orden_id,
      p_version: v.version,
      p_motivo: v.motivo,
      p_accesorios: v.accesorios,
    })
    if (error) throw error
    const fila = (data ?? [])[0]
    const estado = fila?.estado
    return estado === 'misma' || estado === 'mia' || estado === 'otra' ? { estado, cambio: fila.cambio ?? null } : null
  }
  const otraVersion = (numero: string): ResultadoAccion<Cambiados> => ({
    ok: false,
    error: `Mientras cambiabas los accesorios, otra persona guardó la versión ${v.version} de la ficha de la OT ${numero}: vuelve a abrir el cambio para ver lo último.`,
  })
  // Lo primero que envió entró. Con lo mismo, es ese envío; con otra cosa
  // (desde aquí o desde otra pestaña), lo de esta pantalla no se guardó.
  const yaQuedo = (numero: string, cambio: string | null, estado: 'misma' | 'mia'): ResultadoAccion<Cambiados> => ({
    ok: true,
    mensaje:
      estado === 'misma'
        ? `El cambio de accesorios de la OT ${numero} ya había quedado guardado la primera vez que lo enviaste.`
        : `El cambio de accesorios de la OT ${numero} ya quedó guardado la primera vez que lo enviaste (versión ${v.version}), desde esta u otra pestaña: lo de esta pantalla no se guardó. Abre la OT para ver cómo quedó.`,
    datos: { id: v.orden_id, numero, version: v.version, cambio, yaEstaba: true },
  })
  const cambiados = (numero: string, cambio: string | null): ResultadoAccion<Cambiados> => {
    revalidatePath(`/ordenes/${v.orden_id}`)
    revalidatePath('/ordenes')
    revalidatePath('/avisos')
    return {
      ok: true,
      mensaje: `Los accesorios de la OT ${numero} cambiaron: la ficha quedó en la versión ${v.version} y se avisó a las áreas.`,
      datos: { id: v.orden_id, numero, version: v.version, cambio },
    }
  }

  let ot: Awaited<ReturnType<typeof otParaCorregir>>
  let avanzo: string | null
  try {
    const [estaba, leida, laOtAvanzo] = await Promise.all([
      yaEsta(),
      otParaCorregir(v.orden_id),
      supabase.rpc('la_ot_avanzo', { p_orden: v.orden_id }).then(({ data, error }) => {
        if (error) throw error
        return data
      }),
    ])
    if (estaba && leida) return estaba.estado === 'otra' ? otraVersion(leida.numero) : yaQuedo(leida.numero, estaba.cambio, estaba.estado)
    ot = leida
    avanzo = laOtAvanzo
  } catch (e) {
    // Lo que contesta la base (con su código) se dice tal cual; lo demás es la conexión.
    if (e && typeof e === 'object' && 'code' in e && 'message' in e && typeof e.message === 'string') {
      return { ok: false, error: mensajeDeError({ message: e.message, code: typeof e.code === 'string' ? e.code : undefined }) }
    }
    return { ok: false, error: 'No se pudo leer la OT para cambiar sus accesorios: revisa la conexión y vuelve a intentar.' }
  }
  if (!ot) return { ok: false, error: 'Esa OT no se emitió en el sistema o ya no la ves: aquí se cambian solo los accesorios de las OT emitidas en el sistema.' }
  if (CERRADAS.includes(ot.estado)) {
    return { ok: false, error: `Los accesorios de la OT ${ot.numero} ya no cambian: la OT está ${ot.estado === 'ANULADA' ? 'anulada' : ot.estado === 'FACTURADA' ? 'facturada' : 'entregada'}.` }
  }
  if (ot.versionQueSigue !== v.version) {
    return {
      ok: false,
      error: `Mientras cambiabas los accesorios, la ficha de la OT ${ot.numero} pasó a la versión ${ot.versionQueSigue - 1}: vuelve a abrir el cambio para ver lo último.`,
    }
  }
  // Antes de armar y subir el PDF: si el taller no empezó, esto no va aquí.
  if (!avanzo) {
    return { ok: false, error: `El taller todavía no empezó la OT ${ot.numero}: sus accesorios se cambian con «Corregir la ficha».` }
  }

  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  let pdf: Buffer
  try {
    pdf = await pdfDeOtEmitida({
      numero: ot.numero,
      emitida: fecha(ot.emitidaEn),
      emitidaPor: ot.emitidaPor,
      cliente: { razonSocial: ot.cliente, documento: ot.clienteDocumento },
      cotizacion: ot.cotizacion,
      unidadDeLaCotizacion: ot.unidadDeLaCotizacion,
      carroceria: ot.carroceria,
      tipoUnidad: ot.tipoUnidad ? (TIPO[ot.tipoUnidad] ?? ot.tipoUnidad) : ot.trabajo ? null : '—',
      codigoInterno: ot.codigoInterno,
      trabajo: ot.trabajo,
      marcaModelo: ot.marcaModelo ? ot.marcaModelo.toLocaleUpperCase('es-PE') : null,
      fechaEntrega: ot.fechaEntrega ? fecha(ot.fechaEntrega) : null,
      // La ficha no cambia: solo los accesorios.
      ficha: fichaPorSeccion(ot.ficha.lineas),
      accesorios: v.accesorios.map((a) => ({
        cantidad: a.cantidad || '1',
        unidad: a.unidad || 'unid',
        // En un renglón, como lo guarda la base.
        descripcion: enUnRenglon(a.descripcion).toLocaleUpperCase('es-PE'),
        incluye: a.incluye,
      })),
      version: {
        numero: v.version,
        corregida: fecha(hoy),
        corregidaPor: `${`${perfil.nombres} ${perfil.apellidos}`.trim().toLocaleUpperCase('es-PE')} · ${perfil.puesto.toLocaleUpperCase('es-PE')}`,
        motivo: `Cambio de accesorios con el taller empezado: ${v.motivo}`,
      },
    })
  } catch {
    return { ok: false, error: 'No se pudo armar el PDF de la versión nueva. Vuelve a intentar; nada se cambió.' }
  }

  const ruta = `ot/${v.orden_id}/${randomUUID()}.pdf`
  const subida = await supabase.storage.from('adjuntos-ot').upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
  if (subida.error) {
    // Un 5xx o un corte pueden llegar con el archivo guardado: se quita (nadie lo nombra).
    await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
    return { ok: false, error: `No se pudo guardar el PDF de la versión nueva. ${motivoDelPdf(subida.error)} Los accesorios no cambiaron.` }
  }

  const { data: cambio, error } = await supabase.rpc('cambiar_accesorios_de_la_ot', {
    p_orden: v.orden_id,
    p_version: v.version,
    p_motivo: v.motivo,
    p_accesorios: v.accesorios,
    p_ruta_pdf: ruta,
    p_nombre_pdf: `MW-OT-${ot.numero}-v${v.version}.pdf`,
    p_tamano_pdf: pdf.byteLength,
  })
  if (!error) return cambiados(ot.numero, cambio ?? null)

  // Sin respuesta de la base, el cambio pudo entrar: se pregunta, y si no
  // aparece no se quita el PDF (si entró, lo nombra y es el que vale).
  const enDuda = !error.code || error.code.startsWith('08') || error.code === 'PGRST001'
  if (enDuda) {
    const quedo = await yaEsta().catch(() => null)
    if (quedo?.estado === 'misma') return cambiados(ot.numero, quedo.cambio)
    // La versión es de otro envío: este PDF no lo nombra nadie.
    if (quedo?.estado === 'mia' || quedo?.estado === 'otra') {
      await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
      return quedo.estado === 'otra' ? otraVersion(ot.numero) : yaQuedo(ot.numero, quedo.cambio, 'mia')
    }
    return {
      ok: false,
      error: 'No se sabe si el cambio de accesorios se guardó: no llegó la respuesta de la base. Vuelve a abrir la OT y mira la versión de su ficha antes de cambiarlos otra vez.',
    }
  }

  // La base no lo guardó: el PDF que viajó no lo nombra nadie y se quita.
  await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
  if (error.code === '23505') {
    const quedo = await yaEsta().catch(() => null)
    if (quedo?.estado === 'misma' || quedo?.estado === 'mia') return yaQuedo(ot.numero, quedo.cambio, quedo.estado)
  }
  // Los textos de la función ya hablan con la persona («…pasó a la versión…»);
  // los del motor pasan por `mensajeDeError`.
  const propio = ['23514', '40001', 'P0002', '42501', '23505'].includes(error.code) && !/violates|duplicate key|constraint|permission denied|row-level|could not serialize/i.test(error.message)
  return { ok: false, error: propio ? error.message : mensajeDeError(error) }
}
