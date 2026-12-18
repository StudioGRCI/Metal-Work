import 'server-only'

import { randomUUID } from 'node:crypto'

import { mensajeDeError } from '@/lib/acciones'
import { otParaCorregir } from '@/lib/datos/crear-ot'
import { pdfDeOtEmitida } from '@/lib/documentos/generar-ot-emitida'
import { noGuardoNada, quitarEnElActo, subirARutaNueva } from '@/lib/ruta-nueva'
import { fichaPorSeccion } from '@/lib/dominio/ficha-de-la-ot'
import { fecha } from '@/lib/format'
import type { PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

const TIPO: Record<string, string> = { SEMIRREMOLQUE: 'Semirremolque', CARROCERIA_MONTADA: 'Carrocería montada' }

/**
 * El PDF de la OT emitida en el sistema, rehecho con el cliente nuevo de un
 * cambio de cliente (migración 20261226200000, `pdf_del_cambio_de_cliente`).
 * Diseño y la supervisión leen ese PDF en su visor, y decía el cliente y la
 * fecha de antes. Se arma con la OT ya cambiada, con su misma ficha y sus mismos
 * accesorios, y queda como una versión nueva de la ficha.
 *
 * Devuelve `null` si quedó, `EN_PAPEL` si no hace falta (la OT vino en papel y
 * su PDF es el documento con que se registró), o el motivo si no quedó: el
 * cambio de cliente ya entró, y la franja de la OT ofrece rehacerlo.
 */
export const EN_PAPEL = 'en-papel' as const
/** Sin respuesta de la base: el PDF pudo quedar. No es «sigue con el cliente de antes». */
export const PDF_EN_DUDA = 'No se sabe si el PDF con el cliente nuevo quedó: vuelve a cargar la OT y mira su versión.'

export async function rehacerPdfDelCambio(
  perfil: PerfilSesion, ordenId: string, cambioId: string, motivo: string,
): Promise<string | typeof EN_PAPEL | null> {
  const supabase = await createClient()
  let ot: Awaited<ReturnType<typeof otParaCorregir>>
  try {
    ot = await otParaCorregir(ordenId)
  } catch (e) {
    console.error('PDF del cambio de cliente, al leer la OT:', e instanceof Error ? e.message : e)
    return 'No se pudo leer la OT para rehacer su PDF.'
  }
  if (!ot) return EN_PAPEL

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
  } catch (e) {
    console.error('PDF del cambio de cliente, al armarlo:', e instanceof Error ? e.message : e)
    return 'No se pudo armar el PDF con el cliente nuevo.'
  }

  const ruta = `ot/${ordenId}/${randomUUID()}.pdf`
  const cubeta = supabase.storage.from('adjuntos-ot')
  const subida = await subirARutaNueva(cubeta, ruta, pdf, 'application/pdf', quitarEnElActo)
  if (subida.error) {
    console.error('PDF del cambio de cliente, al subirlo:', subida.error.message)
    return noGuardoNada(subida.error)
      ? 'No se pudo guardar el PDF con el cliente nuevo.'
      : 'No se pudo guardar el PDF con el cliente nuevo: el almacenamiento no contestó.'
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
  if (enDuda) return PDF_EN_DUDA
  const quitado = await cubeta.remove([ruta]).catch((e: unknown) => ({ error: e }))
  if (quitado.error) console.error('PDF del cambio de cliente: no se quitó el archivo que no quedó', ruta)
  // Ya estaba: lo rehízo el envío anterior. Solo el aviso de la función: otra
  // llave repetida (una corrección de la ficha a la vez) no es que quedó.
  if (error.code === '23505' && /con el cliente nuevo/.test(error.message)) return null
  const propio = ['23514', '40001', 'P0002', '42501'].includes(error.code) && !/violates|duplicate key|constraint|permission denied|row-level|could not serialize/i.test(error.message)
  return propio ? error.message : mensajeDeError(error)
}
