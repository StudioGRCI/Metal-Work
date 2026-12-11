import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { VisorDeDocumentos, type DocumentoDelVisor } from '@/components/ui/visor-de-documentos'
import { nombreDeOc, TIPO_DOCUMENTO_COMPRA } from '@/lib/dominio/adquisiciones'
import { compraConPdf } from '@/lib/dominio/proveedores'
import { fecha } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'
import { esUuid } from '@/lib/utils'

export const metadata = { title: 'Documentos de la OC' }

const comoSeVe = (mime: string | null | undefined, nombre: string): DocumentoDelVisor['como'] => {
  const m = (mime ?? '').toLowerCase()
  if (m === 'application/pdf' || /\.pdf$/i.test(nombre)) return 'pdf'
  if (m.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(nombre)) return 'imagen'
  return 'otro'
}

const ICONO_DEL_TIPO: Record<string, DocumentoDelVisor['icono']> = {
  FACTURA: 'factura',
  COMPROBANTE: 'factura',
  ORDEN_COMPRA: 'oc',
  ORDEN_PAGO: 'oc',
  ORDEN_SERVICIO: 'oc',
  COTIZACION: 'cotizacion',
}

/**
 * Los documentos de una OC en un solo visor, con su vista previa y su descarga
 * (pedido 29 de Administración, entrega 3): la OC que arma el sistema, lo que
 * Logística o el área le anexaron (factura, boleta, cotización del proveedor…)
 * y las guías de remisión. Cada uno sale solo si la política deja verlo a quien
 * mira; los anulados no, que siguen como evidencia en Adquisiciones.
 */
export default async function PaginaDocumentosDeLaCompra({ params }: PageProps<'/compras/[id]/documentos'>) {
  await exigirPermiso(['compras.ver', 'compras.crear', 'compras.directa_area'])
  const { id } = await params
  if (!esUuid(id)) notFound()
  const supabase = await createClient()
  const [compra, anexos, guias] = await Promise.all([
    supabase.from('ordenes_compra_materiales').select('id, numero, referencia, proveedor, aprobacion, creado_en').eq('id', id).maybeSingle(),
    supabase
      .from('documentos_compra_material')
      .select('id, tipo, nombre_archivo, ruta_storage, mime_type, numero_documento, fecha_emision, creado_en')
      .eq('orden_compra_id', id)
      .is('anulado_en', null)
      .order('creado_en'),
    supabase.from('guias_remision_compra').select('id, numero, fecha_emision, nombre_archivo').eq('orden_compra_id', id).is('anulada_en', null).order('fecha_emision'),
  ])
  if (compra.error) throw new Error(`No se pudo leer la orden de compra: ${compra.error.message}`)
  if (!compra.data) notFound()
  if (anexos.error) throw new Error(`No se pudieron leer los documentos de la orden de compra: ${anexos.error.message}`)
  if (guias.error) throw new Error(`No se pudieron leer las guías de la orden de compra: ${guias.error.message}`)
  const c = compra.data
  const nombre = nombreDeOc(c)

  // Dos enlaces por archivo: para verlo y para guardarlo con su nombre. Se
  // firman al pintar, por 10 minutos; si uno no sale, su fila lo dice.
  const filas = anexos.data ?? []
  const firmados = await Promise.all(
    filas.map(async (d) => {
      const [ver, bajar] = await Promise.all([
        supabase.storage.from('documentos-compras').createSignedUrl(d.ruta_storage, 600),
        supabase.storage.from('documentos-compras').createSignedUrl(d.ruta_storage, 600, { download: d.nombre_archivo }),
      ])
      return { ver: ver.data?.signedUrl ?? null, bajar: bajar.data?.signedUrl ?? null }
    }),
  )

  const documentos: DocumentoDelVisor[] = [
    ...(compraConPdf(c.aprobacion)
      ? [
          {
            id: `oc-${c.id}`,
            grupo: 'La orden de compra',
            titulo: nombre,
            detalle: `Emitida el ${fecha(c.creado_en)}`,
            url: `/compras/${c.id}/pdf`,
            descarga: `/compras/${c.id}/pdf`,
            como: 'pdf' as const,
            icono: 'oc' as const,
          },
        ]
      : []),
    ...filas.map((d, i) => ({
      id: d.id,
      grupo: d.tipo === 'FACTURA' || d.tipo === 'COMPROBANTE' ? 'Comprobante' : 'Anexos',
      titulo: [TIPO_DOCUMENTO_COMPRA[d.tipo] ?? 'Documento', d.numero_documento].filter(Boolean).join(' '),
      detalle: [d.fecha_emision ? `Emitido el ${fecha(d.fecha_emision)}` : `Anexado el ${fecha(d.creado_en)}`, d.nombre_archivo].join(' · '),
      url: firmados[i].ver,
      descarga: firmados[i].bajar,
      como: comoSeVe(d.mime_type, d.nombre_archivo),
      icono: ICONO_DEL_TIPO[d.tipo] ?? ('otro' as const),
    })),
    ...(guias.data ?? []).map((g) => ({
      id: g.id,
      grupo: 'Guías de remisión',
      titulo: `Guía ${g.numero}`,
      detalle: `Emitida el ${fecha(g.fecha_emision)}`,
      url: `/compras/guia/${g.id}`,
      descarga: `/compras/guia/${g.id}?descargar=1`,
      como: 'pdf' as const,
      icono: 'guia' as const,
    })),
  ]

  return (
    <>
      <EncabezadoPagina
        titulo={`Documentos de la ${nombre}`}
        descripcion={c.proveedor ?? undefined}
        ayuda="La OC, su comprobante, lo que se le anexó y sus guías de remisión, para verlos aquí o descargarlos. Solo salen los que tu puesto puede abrir; los anulados quedan como evidencia en Adquisiciones."
        migas={[{ titulo: 'Compras' }, { titulo: 'Órdenes de compra', ruta: `/compras/ordenes#oc-${c.id}` }, { titulo: 'Documentos' }]}
      />
      <VisorDeDocumentos documentos={documentos} de="la OC" />
    </>
  )
}
