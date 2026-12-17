import type { Adjunto } from '@/lib/datos/adjuntos'
import { etiquetaDeFicha, ORDEN_DE_PARTES } from '@/lib/dominio/ficha-tecnica'
import { fecha } from '@/lib/format'

import type { DocumentoDelVisor } from '@/components/ui/visor-de-documentos'

const comoSeVe = (mime: string | null | undefined, nombre: string): DocumentoDelVisor['como'] => {
  const m = (mime ?? '').toLowerCase()
  if (m === 'application/pdf' || /\.pdf$/i.test(nombre)) return 'pdf'
  if (m.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(nombre)) return 'imagen'
  return 'otro'
}

/**
 * Lo que el visor de la OT muestra, en el orden en que se consulta: la OT que
 * arma el sistema, el PDF de la orden, la OC del cliente y la cotización (solo a
 * quien ve lo comercial), la ficha técnica y el cronograma. Cada archivo ya
 * llegó filtrado por el RLS (`adjuntosDeOrden`); la OC del cliente se vuelve a
 * filtrar aquí para que la pantalla no dependa solo de la política.
 */
export function documentosParaElVisor(
  orden: { id: string; numero: string },
  adjuntos: Adjunto[],
  cotizacion: { numero: string | null; nombre_archivo: string | null; mime_type: string | null; url: string | null; revisionPendiente: boolean; correccion?: 'POR_REVISAR' | 'RECHAZADA' | null } | null,
  comercial: boolean,
): DocumentoDelVisor[] {
  const subido = (a: Adjunto) => `Subido el ${fecha(a.creado_en)}`
  const deTipo = (tipo: Adjunto['tipo']) => adjuntos.filter((a) => a.tipo === tipo)
  const archivo = (a: Adjunto, grupo: string, icono: DocumentoDelVisor['icono'], titulo = a.nombre_archivo): DocumentoDelVisor => ({
    id: a.id,
    grupo,
    titulo,
    detalle: subido(a),
    url: a.url,
    como: comoSeVe(a.mime_type, a.nombre_archivo),
    icono,
  })
  const fichas = ORDEN_DE_PARTES.flatMap((parte) => deTipo('FICHA_VEHICULO').filter((a) => a.parte === parte))
  return [
    {
      id: 'ot-del-sistema',
      grupo: 'La OT',
      titulo: `Orden de trabajo ${orden.numero}`,
      detalle: 'Armada por el sistema con los datos de hoy',
      url: `/ordenes/${orden.id}/documento?formato=pdf&ver=1`,
      como: 'pdf',
      icono: 'ot',
    },
    ...deTipo('ORDEN').map((a, i) => ({ ...archivo(a, 'La OT', 'ot'), detalle: `${i === 0 ? 'PDF vigente' : 'PDF anterior'} · ${subido(a)}` })),
    ...(comercial ? deTipo('OC_CLIENTE').map((a) => archivo(a, 'OC del cliente', 'oc')) : []),
    ...(comercial && cotizacion?.url
      ? [
          {
            id: 'cotizacion',
            grupo: 'Cotización',
            titulo: `Cotización ${cotizacion.numero ?? ''}`.trim(),
            detalle: !cotizacion.revisionPendiente
              ? 'Aprobada por Gerencia'
              : cotizacion.correccion === 'RECHAZADA'
                ? 'Versión aprobada: Gerencia rechazó la corrección'
                : 'Versión aprobada: hay una corrección por revisar',
            url: cotizacion.url,
            como: comoSeVe(cotizacion.mime_type, cotizacion.nombre_archivo ?? ''),
            icono: 'cotizacion' as const,
          },
        ]
      : []),
    ...fichas.map((a) => ({ ...archivo(a, 'Ficha técnica de la unidad', 'ficha'), detalle: `${etiquetaDeFicha(a.parte).replace(/^Ficha técnica · /, '')} · ${subido(a).toLowerCase()}` })),
    ...deTipo('CRONOGRAMA').map((a) => archivo(a, 'Cronograma', 'cronograma')),
  ]
}
