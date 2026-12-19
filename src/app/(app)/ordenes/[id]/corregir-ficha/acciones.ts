'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { mensajeDeError, type ResultadoAccion } from '@/lib/acciones'
import { otParaCorregir } from '@/lib/datos/crear-ot'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

import { accesorio, enJson, lineaDeFicha, motivoDelPdf } from '../../ficha-esquemas'

const SIN_PERMISO = 'No tienes permiso para corregir la ficha de la OT.'
const TIPO: Record<string, string> = { SEMIRREMOLQUE: 'Semirremolque', CARROCERIA_MONTADA: 'Carrocería montada' }

const esquemaCorregir = z.object({
  orden_id: z.guid({ message: 'Vuelve a abrir la corrección desde la OT.' }),
  version: z.coerce.number().int().min(2, 'Vuelve a abrir la corrección desde la OT.').max(999, 'Vuelve a abrir la corrección desde la OT.'),
  motivo: z
    .string()
    .trim()
    .min(5, 'Escribe por qué se corrige la ficha: queda en la OT y en el PDF.')
    .max(500, 'El motivo pasa de 500 caracteres: acórtalo.'),
  plantilla_id: z.string().optional(),
  ficha: enJson(
    z.array(lineaDeFicha).min(1, 'La ficha técnica está vacía: escribe al menos una línea de lo que se fabrica.').max(400, 'La ficha técnica pasa de 400 líneas: júntalas por sección.'),
    'La ficha técnica no llegó bien: vuelve a intentar.',
  ),
  accesorios: enJson(z.array(accesorio).max(200, 'Los accesorios pasan de 200: revisa la lista.'), 'Los accesorios no llegaron bien: vuelve a intentar.'),
})

type Corregida = { id: string; numero: string; version: number; yaEstaba?: boolean }

/**
 * Administración corrige la ficha y los accesorios de una OT emitida en el
 * sistema mientras el taller no empezó (plan de las OT en el sistema, entrega 1,
 * parte 2; migración 20261218100000). Arma el PDF de la versión nueva con el
 * mismo formato, lo sube y la base guarda todo junto: la ficha nueva, la de
 * antes en la historia, el PDF que pasa a valer y los avisos.
 */
export async function corregirFichaDeLaOt(_previo: unknown, datos: FormData): Promise<ResultadoAccion<Corregida>> {
  const perfil = await exigirSesion()
  if (!puede(perfil, 'ordenes.crear')) return { ok: false, error: SIN_PERMISO }

  const analisis = esquemaCorregir.safeParse(Object.fromEntries(datos))
  if (!analisis.success) return { ok: false, error: analisis.error.issues[0]?.message ?? 'Revisa la corrección.' }
  const v = analisis.data
  const supabase = await createClient()

  // ¿Esa versión ya está? 'misma': la guardó quien corrige con lo mismo (la
  // respuesta se perdió y volvió a pulsar); 'otra': con otro contenido (otra
  // pestaña) o la guardó otra persona; null: no está.
  const yaEsta = async (): Promise<'misma' | 'otra' | null> => {
    const { data, error } = await supabase.rpc('correccion_de_la_ficha_guardada', {
      p_orden: v.orden_id,
      p_version: v.version,
      p_motivo: v.motivo,
      p_ficha: v.ficha,
      p_accesorios: v.accesorios,
    })
    if (error) throw error
    return data === 'misma' || data === 'otra' ? data : null
  }
  const otraVersion = (numero: string): ResultadoAccion<Corregida> => ({
    ok: false,
    error: `La versión ${v.version} de la OT ${numero} ya está guardada con otro contenido (otra pestaña u otra persona): vuelve a abrir la corrección para ver lo último.`,
  })
  const yaQuedo = (numero: string): ResultadoAccion<Corregida> => ({
    ok: true,
    mensaje: `La versión ${v.version} de la OT ${numero} ya había quedado guardada la primera vez que la enviaste: si cambiaste algo después, no se guardó.`,
    datos: { id: v.orden_id, numero, version: v.version, yaEstaba: true },
  })
  const corregida = (numero: string): ResultadoAccion<Corregida> => {
    revalidatePath(`/ordenes/${v.orden_id}`)
    revalidatePath('/ordenes')
    return {
      ok: true,
      mensaje: `La ficha de la OT ${numero} quedó en la versión ${v.version}, con su PDF nuevo.`,
      datos: { id: v.orden_id, numero, version: v.version },
    }
  }

  let ot: Awaited<ReturnType<typeof otParaCorregir>>
  try {
    const [estaba, leida] = await Promise.all([yaEsta(), otParaCorregir(v.orden_id)])
    if (estaba && leida) return estaba === 'misma' ? yaQuedo(leida.numero) : otraVersion(leida.numero)
    ot = leida
  } catch {
    return { ok: false, error: 'No se pudo leer la OT para corregirla: revisa la conexión y vuelve a intentar.' }
  }
  if (!ot) return { ok: false, error: 'Esa OT no se emitió en el sistema o ya no la ves: aquí se corrigen solo las fichas emitidas en el sistema.' }
  if (ot.versionQueSigue !== v.version) {
    return {
      ok: false,
      error: `Mientras corregías, la ficha de la OT ${ot.numero} pasó a la versión ${ot.versionQueSigue - 1}: vuelve a abrir la corrección para ver lo último.`,
    }
  }
  // Antes de armar y subir el PDF: si el taller ya empezó, no hace falta.
  const { data: avanzo, error: errorAvanzo } = await supabase.rpc('la_ot_avanzo', { p_orden: v.orden_id })
  if (errorAvanzo) return { ok: false, error: mensajeDeError(errorAvanzo) }
  if (avanzo) {
    const queHacer = ot.estado === 'ANULADA'
      ? ''
      : ['ENTREGADA', 'FACTURADA'].includes(ot.estado)
        ? ' Lo que haya que cambiar se anota como observación en la OT.'
        : ' Los accesorios se cambian con «Cambiar accesorios», con aviso a cada área; lo demás se anota como observación en la OT.'
    return { ok: false, error: `La ficha de la OT ${ot.numero} ya no se corrige: ${avanzo}.${queHacer}` }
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
      // La OT sin cotización no pregunta el tipo de unidad: su PDF no lo lleva.
      tipoUnidad: ot.tipoUnidad ? (TIPO[ot.tipoUnidad] ?? ot.tipoUnidad) : ot.trabajo ? null : '—',
      codigoInterno: ot.codigoInterno,
      trabajo: ot.trabajo,
      marcaModelo: ot.marcaModelo ? ot.marcaModelo.toLocaleUpperCase('es-PE') : null,
      // La fecha de hoy de la OT: la que se puso después de emitirla ya sale.
      fechaEntrega: ot.fechaEntrega ? fecha(ot.fechaEntrega) : null,
      ficha: fichaPorSeccion(v.ficha),
      accesorios: v.accesorios.map((a) => ({
        cantidad: a.cantidad || '1',
        unidad: a.unidad || 'unid',
        descripcion: a.descripcion.toLocaleUpperCase('es-PE'),
        incluye: a.incluye,
      })),
      version: {
        numero: v.version,
        corregida: fecha(hoy),
        corregidaPor: `${`${perfil.nombres} ${perfil.apellidos}`.trim().toLocaleUpperCase('es-PE')} · ${perfil.puesto.toLocaleUpperCase('es-PE')}`,
        motivo: v.motivo,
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
    return { ok: false, error: `No se pudo guardar el PDF de la versión nueva. ${motivoDelPdf(subida.error)} La ficha no cambió.` }
  }

  const { error } = await supabase.rpc('corregir_ficha_de_la_ot', {
    p_orden: v.orden_id,
    p_version: v.version,
    p_motivo: v.motivo,
    p_ficha: v.ficha,
    p_accesorios: v.accesorios,
    p_ruta_pdf: ruta,
    p_nombre_pdf: `MW-OT-${ot.numero}-v${v.version}.pdf`,
    p_tamano_pdf: pdf.byteLength,
  })
  if (!error) return corregida(ot.numero)

  // Sin respuesta de la base, la corrección pudo entrar: se pregunta, y si no
  // aparece no se quita el PDF (si entró, lo nombra y es el que vale).
  const enDuda = !error.code || error.code.startsWith('08') || error.code === 'PGRST001'
  if (enDuda) {
    const quedo = await yaEsta().catch(() => null)
    if (quedo === 'misma') return corregida(ot.numero)
    return {
      ok: false,
      error: 'No se sabe si la corrección se guardó: no llegó la respuesta de la base. Vuelve a abrir la OT y mira su versión antes de corregirla otra vez.',
    }
  }

  // La base no la guardó: el PDF que viajó no lo nombra nadie y se quita.
  await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
  if (error.code === '23505' && (await yaEsta().catch(() => null)) === 'misma') return yaQuedo(ot.numero)
  // Los textos de la función ya hablan con la persona («ya no se corrige: …»);
  // los del motor («violates check constraint…») pasan por `mensajeDeError`.
  const propio = ['23514', '40001', 'P0002', '42501', '23505'].includes(error.code) && !/violates|duplicate key|constraint|permission denied|row-level|could not serialize/i.test(error.message)
  return { ok: false, error: propio ? error.message : mensajeDeError(error) }
}
