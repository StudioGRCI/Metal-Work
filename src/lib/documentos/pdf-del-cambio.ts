import 'server-only'

import { randomUUID } from 'node:crypto'

import { mensajeDeError } from '@/lib/acciones'
import { otParaCorregir } from '@/lib/datos/crear-ot'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'
import type { PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const TIPO: Record<string, string> = { SEMIRREMOLQUE: 'Semirremolque', CARROCERIA_MONTADA: 'Carrocería montada' }

/**
 * El PDF de la OT emitida en el sistema, rehecho con el cliente nuevo de un
 * cambio de cliente (migración 20261226100000, `pdf_del_cambio_de_cliente`).
 * Diseño y la supervisión leen ese PDF en su visor, y decía el cliente y la
 * fecha de antes. Se arma con la OT ya cambiada, con su misma ficha y sus mismos
 * accesorios, y queda como una versión nueva de la ficha.
 *
 * Devuelve `null` si quedó o si no hace falta (la OT vino en papel), o el motivo
 * si no quedó: el cambio de cliente ya entró, y la franja de la OT ofrece
 * rehacerlo.
 */
export async function rehacerPdfDelCambio(perfil: PerfilSesion, ordenId: string, cambioId: string, motivo: string): Promise<string | null> {
  const supabase = await createClient()
  let ot: Awaited<ReturnType<typeof otParaCorregir>>
  try {
    ot = await otParaCorregir(ordenId)
  } catch {
    return 'No se pudo leer la OT para rehacer su PDF.'
  }
  if (!ot) return null

  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const version = ot.versionQueSigue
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
      ficha: fichaPorSeccion(ot.ficha.lineas),
      accesorios: ot.ficha.accesorios.map((a) => ({
        cantidad: a.cantidad || '1',
        unidad: a.unidad || 'unid',
        descripcion: a.descripcion.toLocaleUpperCase('es-PE'),
        incluye: a.incluye,
      })),
      version: {
        numero: version,
        corregida: fecha(hoy),
        corregidaPor: `${`${perfil.nombres} ${perfil.apellidos}`.trim().toLocaleUpperCase('es-PE')} · ${perfil.puesto.toLocaleUpperCase('es-PE')}`,
        motivo: `Cambio de cliente. ${motivo}`.slice(0, 500),
      },
    })
  } catch {
    return 'No se pudo armar el PDF con el cliente nuevo.'
  }

  const ruta = `ot/${ordenId}/${randomUUID()}.pdf`
  const subida = await supabase.storage.from('adjuntos-ot').upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
  if (subida.error) {
    await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
    return 'No se pudo guardar el PDF con el cliente nuevo.'
  }
  const { error } = await supabase.rpc('pdf_del_cambio_de_cliente', {
    p_cambio: cambioId,
    p_version: version,
    p_ruta_pdf: ruta,
    p_nombre_pdf: `MW-OT-${ot.numero}-v${version}.pdf`,
    p_tamano_pdf: pdf.byteLength,
  })
  if (!error) return null
  // Sin respuesta de la base pudo entrar: el PDF se deja (si entró, lo nombra).
  const enDuda = !error.code || error.code.startsWith('08') || error.code === 'PGRST001'
  if (enDuda) return 'No se sabe si el PDF con el cliente nuevo quedó: vuelve a cargar la OT y mira su versión.'
  await supabase.storage.from('adjuntos-ot').remove([ruta]).catch(() => undefined)
  if (error.code === '23505') return null // ya estaba: lo rehízo el envío anterior
  const propio = ['23514', '40001', 'P0002', '42501'].includes(error.code) && !/violates|duplicate key|constraint|permission denied|row-level|could not serialize/i.test(error.message)
  return propio ? error.message : mensajeDeError(error)
}
