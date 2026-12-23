import 'server-only'

import type { DocumentoDelVisor } from '@/components/ui/visor-de-documentos'
import { cotizacionesAprobadas, enlaces, facturasDelCodigo } from '@/lib/datos/facturacion'
import { documentosDelCodigo } from '@/lib/datos/codigos-internos'
import { dxfDeCodigo, planosDeCodigo, type DxfDeCodigo } from '@/lib/datos/diseno-codigos'
import { imagenDelCodigo } from '@/lib/datos/imagenes-de-codigo'
import { PERMISOS_BAJAR_COTIZACION } from '@/lib/descarga'
import { soloVeLaOrdenEnPapel, trabajaPorCodigo } from '@/lib/dominio/acceso-orden'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { CLASE_DOCUMENTO, esClaseDocumento } from '@/lib/dominio/documentacion-unidad'
import { esParteDeFicha, PARTES_DE_FICHA } from '@/lib/dominio/ficha-tecnica'
import { BUCKET_FICHAS_VEHICULO } from '@/lib/dominio/ficha-vehiculo'
import { BUCKET_FOTOS_REPORTE } from '@/lib/dominio/reporte-diario'
import { BUCKET_FOTOS_VEHICULO } from '@/lib/dominio/requerimientos'
import { CLASE_DE_ARCHIVO } from '@/lib/dominio/tramites'
import { fecha } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/** Las fotos de un reporte o de un ingreso, juntas. */
export type FotosDelCodigo = {
  id: string
  /** «Avance de la tolva», «Ingreso a la planta». */
  titulo: string
  detalle: string
  /** Para ordenar: el día del reporte o la hora del ingreso. */
  cuando: string
  /** La pantalla del reporte o del ingreso, si quien mira la abre. */
  href: string | null
  fotos: { id: string; url: string | null }[]
}

export type ArchivosDelCodigo = {
  documentos: DocumentoDelVisor[]
  dxf: DxfDeCodigo[]
  fotos: FotosDelCodigo[]
  /** Hay reportes con fotos más antiguos que los que se trajeron. */
  faltanReportes: boolean
  /** Lo que no se pudo leer, con su nombre: la pestaña sale con lo demás y lo dice. */
  sinLeer: string[]
}

const comoSeVe = (nombre: string | null, mime?: string | null): DocumentoDelVisor['como'] => {
  if (mime === 'application/pdf' || /\.pdf$/i.test(nombre ?? '')) return 'pdf'
  if (mime?.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(nombre ?? '')) return 'imagen'
  return 'otro'
}

/**
 * Los archivos de un código interno que quien mira puede abrir, juntos: antes
 * había que ir a Planos, a la OT, a la cotización, a Factura y cobro, a cada
 * reporte diario, a Vehículos y a Trámites. Fuera quedan las fotos de las
 * inspecciones de Calidad, que se leen con lo que cada una observó, y la imagen
 * del diseño, que ya está en el encabezado. Cada grupo se lee con el RLS de
 * quien mira, así que lo que su puesto no abre no llega; el que falla no se
 * lleva a los demás y se nombra en `sinLeer`.
 */
export async function archivosDelCodigo(codigo: string, perfil: PerfilSesion): Promise<ArchivosDelCodigo> {
  const llave = normalizarCodigo(codigo)
  const sinLeer: string[] = []
  async function leer<T>(que: string, pedir: Promise<T[]>): Promise<T[]> {
    try {
      return await pedir
    } catch (e) {
      console.error(`Archivos del código: no se pudo leer ${que}.`, e)
      sinLeer.push(que)
      return []
    }
  }

  // De aquí salen los identificadores de la OT, la unidad y el ingreso: si falla, tampoco llegan la ficha, los
  // trámites ni las fotos del ingreso. Lo que solo pide el código se lee a la vez, sin esperarlo.
  const nombrados = leer('la OT con su ficha técnica y lo de la unidad (documentos, trámites e ingresos)', documentosDelCodigo(llave))
  const susOrdenes = nombrados.then((ds) => ds.filter((d) => d.tipo === 'OT'))
  const conIds = <T,>(tipo: string, pedir: (ids: string[]) => Promise<T[]>) => nombrados.then((ds) => pedir(ds.filter((d) => d.tipo === tipo).map((d) => d.id)))

  // La OT que arma el sistema la baja quien abre la OT entera (`/ordenes/[id]/documento`).
  const abreOt = puede(perfil, 'ordenes.ver') && !trabajaPorCodigo(perfil) && !soloVeLaOrdenEnPapel(perfil)

  const [ordenes, planos, diseno, deOrdenes, cotizaciones, facturas, escaneos, deUnidad, deTramites, dxf, deReportes, deIngresos] = await Promise.all([
    susOrdenes,
    leer('los planos', documentosDePlanos(llave)),
    leer('el PDF del diseño', documentoDelDiseno(llave)),
    leer('la ficha técnica y los archivos de la OT', susOrdenes.then(documentosDeOrdenes)),
    puede(perfil, PERMISOS_BAJAR_COTIZACION) ? leer('la cotización', documentosDeCotizacion(llave)) : [],
    puede(perfil, ['cotizaciones.ver_aprobadas', 'contabilidad.facturar', 'tesoreria.ver_documentos']) ? leer('las facturas', documentosDeFacturas(llave)) : [],
    leer('las fichas de ingreso firmadas', conIds('VEHICULO', escaneosDeIngresos)),
    leer('los documentos de la unidad', conIds('UNIDAD', documentosDeUnidades)),
    leer('los trámites', conIds('UNIDAD', documentosDeTramites)),
    leer('los DXF', dxfDeCodigo(llave)),
    leer('las fotos de los reportes', fotosDeReportes(llave, puede(perfil, ['reporte_diario.ver', 'reporte_diario.registrar']))),
    leer('las fotos de los ingresos', conIds('VEHICULO', (ids) => fotosDeIngresos(ids, puede(perfil, ['vehiculos.registrar', 'vehiculos.ver'])))),
  ])

  return {
    documentos: [
      ...planos,
      ...deOrdenes.filter((d) => d.grupo === FICHA),
      ...(abreOt ? ordenes.map(otDelSistema) : []),
      ...deOrdenes.filter((d) => d.grupo !== FICHA),
      ...diseno,
      ...cotizaciones,
      ...facturas,
      ...escaneos,
      ...deUnidad,
      ...deTramites,
    ],
    dxf,
    fotos: [...deReportes.slice(0, REPORTES_CON_FOTOS), ...deIngresos].sort((a, b) => b.cuando.localeCompare(a.cuando)),
    faltanReportes: deReportes.length > REPORTES_CON_FOTOS,
    sinLeer,
  }
}

async function documentosDePlanos(codigo: string): Promise<DocumentoDelVisor[]> {
  const planos = await planosDeCodigo(codigo, { conPeso: false })
  return planos
    .filter((p) => p.revision_id && !p.anulado_en)
    .sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }))
    .map((p) => ({
      id: `plano:${p.id}`,
      grupo: 'Planos',
      titulo: `${p.numero} · ${p.nombre}`,
      detalle: [`Revisión ${p.revision}`, p.area, p.recibido_en ? `recibido el ${fecha(p.recibido_en)}` : 'sin recibir'].join(' · '),
      url: `/planos/archivo/${p.revision_id}`,
      como: 'pdf',
      icono: 'plano',
    }))
}

/** El PDF completo del diseño que subió el Tramitador, para quien lo abre (`ve_pdf_de_codigos`): su imagen está en el encabezado. */
async function documentoDelDiseno(codigo: string): Promise<DocumentoDelVisor[]> {
  const imagen = await imagenDelCodigo(codigo)
  if (imagen === 'sin-leer') throw new Error('No se pudo leer el diseño del código.')
  if (imagen?.pdf !== 'abre') return []
  return [
    {
      id: `diseno:${imagen.id}`,
      grupo: 'Diseño de la unidad',
      titulo: 'Diseño completo',
      detalle: 'El PDF que subió Trámites; su imagen está arriba',
      url: `/codigos-internos/imagen/${imagen.id}/pdf`,
      como: 'pdf',
      icono: 'plano',
    },
  ]
}

const FICHA = 'Ficha técnica'

const DE_LA_ORDEN: Record<string, { que: string; icono: DocumentoDelVisor['icono'] }> = {
  ORDEN: { que: 'PDF de la orden', icono: 'ot' },
  OC_CLIENTE: { que: 'OC del cliente', icono: 'oc' },
  CRONOGRAMA: { que: 'Cronograma', icono: 'cronograma' },
}

/** La misma que baja «Descargar OT»: para Gerencia y Administración es la única, que el PDF subido no lo ven (RLS). */
const otDelSistema = (o: { id: string; numero: string; estado: string }): DocumentoDelVisor => ({
  id: `ot:${o.id}`,
  grupo: 'Orden de trabajo',
  titulo: `Orden de trabajo ${o.numero}`,
  detalle: o.estado === 'ANULADA' ? 'Anulada' : 'Armada por el sistema con los datos de hoy',
  url: `/ordenes/${o.id}/documento?formato=pdf&ver=1`,
  como: 'pdf',
  icono: 'ot',
})

/**
 * Los subidos a cada OT del código, y la ficha técnica, que se adjunta a la OT.
 * De la ficha van las de todas sus OT no anuladas, como en la pantalla de
 * Diseño: `ficha_tecnica_de_unidades` elige una sola OT por unidad, y con las
 * medidas en una y las vistas en otra faltaba la mitad sin que nada lo dijera.
 * La OC del cliente solo le llega a quien ve lo comercial (RLS).
 */
async function documentosDeOrdenes(ordenes: { id: string; numero: string; estado: string }[]): Promise<DocumentoDelVisor[]> {
  if (ordenes.length === 0) return []
  const deId = new Map(ordenes.map((o) => [o.id, o]))
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ot_adjuntos')
    .select('id, orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, creado_en')
    .in('orden_id', [...deId.keys()])
    .in('tipo', ['FICHA_VEHICULO', ...Object.keys(DE_LA_ORDEN)])
    .order('creado_en', { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  const anulada = (id: string) => deId.get(id)?.estado === 'ANULADA'
  const filas = (data ?? []).filter((a) => a.tipo !== 'FICHA_VEHICULO' || !anulada(a.orden_id))
  const urls = await enlaces('adjuntos-ot', filas.filter((a) => a.tipo !== 'FICHA_VEHICULO').map((a) => a.ruta_storage))
  return filas.map((a) => {
    const numero = `OT ${deId.get(a.orden_id)?.numero ?? ''}${anulada(a.orden_id) ? ' (anulada)' : ''}`
    const como = comoSeVe(a.nombre_archivo, a.mime_type)
    if (a.tipo === 'FICHA_VEHICULO') {
      return {
        id: `ficha:${a.id}`,
        grupo: FICHA,
        titulo: esParteDeFicha(a.parte) ? PARTES_DE_FICHA[a.parte].etiqueta : FICHA,
        detalle: `${numero} · ${a.nombre_archivo} · ${fecha(a.creado_en)}`,
        url: `/ficha-tecnica/${a.id}`,
        como,
        icono: 'ficha',
      }
    }
    return {
      id: `adjunto:${a.id}`,
      grupo: 'Orden de trabajo',
      titulo: `${DE_LA_ORDEN[a.tipo].que} · ${numero}`,
      detalle: `${a.nombre_archivo} · ${fecha(a.creado_en)}`,
      url: urls.get(a.ruta_storage) ?? null,
      como,
      icono: DE_LA_ORDEN[a.tipo].icono,
    }
  })
}

/**
 * La versión que Gerencia aprobó, no la vigente: con una corrección en revisión
 * son dos archivos distintos, y `rutaParaBajarCotizacion` baja el último subido.
 */
async function documentosDeCotizacion(codigo: string): Promise<DocumentoDelVisor[]> {
  return (await cotizacionesAprobadas(codigo)).flatMap((c) =>
    c.cotizacion_id
      ? [
          {
            id: `cotizacion:${c.cotizacion_id}`,
            grupo: 'Cotización',
            titulo: `Cotización ${c.numero ?? ''}`.trim(),
            detalle: c.en_correccion ? 'Versión aprobada: hay una corrección sin aprobar' : 'Aprobada por Gerencia',
            url: c.url,
            como: comoSeVe(c.archivo_nombre, c.archivo_mime),
            icono: 'cotizacion' as const,
          },
        ]
      : [],
  )
}

/** Las facturas vigentes del código, cada una seguida de los vouchers de su cobro. */
async function documentosDeFacturas(codigo: string): Promise<DocumentoDelVisor[]> {
  return (await facturasDelCodigo(codigo))
    .filter((f) => !f.anulada_en)
    .flatMap((f) => [
      {
        id: `factura:${f.id}`,
        grupo: 'Factura y cobro',
        titulo: `Factura ${f.numero ?? ''}`.trim(),
        detalle: `Emitida el ${fecha(f.fecha_emision)}`,
        url: f.url,
        como: 'pdf' as const,
        icono: 'factura' as const,
      },
      ...f.cobros
        .filter((c) => !c.anulado_en)
        .map((c) => ({
          id: `cobro:${c.id}`,
          grupo: 'Factura y cobro',
          titulo: `Voucher del cobro del ${fecha(c.fecha)}`,
          detalle: `De la factura ${f.numero ?? ''}`.trim(),
          url: c.url,
          como: comoSeVe(c.archivo_ruta, c.archivo_mime),
          icono: 'oc' as const,
        })),
    ])
}

async function escaneosDeIngresos(registros: string[]): Promise<DocumentoDelVisor[]> {
  if (registros.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('registro_vehiculo_fichas')
    .select('id, escaneo_ruta, actualizado_en')
    .in('registro_id', registros)
    .not('escaneo_ruta', 'is', null)
    .order('actualizado_en', { ascending: false })
  if (error) throw new Error(error.message)
  const urls = await enlaces(BUCKET_FICHAS_VEHICULO, (data ?? []).map((f) => f.escaneo_ruta))
  return (data ?? []).map((f) => ({
    id: `escaneo:${f.id}`,
    grupo: 'Ingreso a la planta',
    titulo: 'Ficha de ingreso firmada',
    detalle: fecha(f.actualizado_en),
    url: urls.get(f.escaneo_ruta ?? '') ?? null,
    como: comoSeVe(f.escaneo_ruta),
    icono: 'ficha',
  }))
}

async function documentosDeUnidades(unidades: string[]): Promise<DocumentoDelVisor[]> {
  if (unidades.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('unidad_documentos')
    .select('id, clase, descripcion, archivo_nombre, archivo_mime, creado_en')
    .in('unidad_id', unidades)
    .is('retirado_en', null)
    .order('creado_en', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []).map((d) => ({
    id: `unidad:${d.id}`,
    grupo: 'Trámites y documentos de la unidad',
    titulo: d.descripcion ?? (esClaseDocumento(d.clase) ? CLASE_DOCUMENTO[d.clase].etiqueta : 'Documento'),
    detalle: `Subido el ${fecha(d.creado_en)}`,
    url: `/tramites/documentacion/archivo/${d.id}`,
    como: comoSeVe(d.archivo_nombre, d.archivo_mime),
    icono: 'tramite',
  }))
}

async function documentosDeTramites(unidades: string[]): Promise<DocumentoDelVisor[]> {
  if (unidades.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tramite_archivos')
    .select('id, clase, descripcion, archivo_nombre, archivo_mime, creado_en, tramite:tramites!tramite_archivos_tramite_id_fkey!inner(numero, tipo_nombre, unidad_id, anulado_en)')
    .in('tramite.unidad_id', unidades)
    .is('tramite.anulado_en', null)
    .is('retirado_en', null)
    .order('creado_en', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []).map((a) => ({
    id: `tramite:${a.id}`,
    grupo: 'Trámites y documentos de la unidad',
    titulo: a.descripcion ?? CLASE_DE_ARCHIVO[a.clase]?.etiqueta ?? 'Documento',
    detalle: `${a.tramite.tipo_nombre} · ${a.tramite.numero} · ${fecha(a.creado_en)}`,
    url: `/tramites/archivo/${a.id}`,
    como: comoSeVe(a.archivo_nombre, a.archivo_mime),
    icono: 'tramite',
  }))
}

/** Cuántos reportes con fotos se traen, los más recientes: el resto está en Reportes diarios. */
export const REPORTES_CON_FOTOS = 60

async function fotosDeReportes(codigo: string, abre: boolean): Promise<FotosDelCodigo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reportes_diarios')
    .select('id, fecha, asunto, area:areas!reportes_diarios_area_id_fkey(nombre), fotos:reporte_diario_fotos!reporte_diario_fotos_reporte_id_fkey!inner(id, orden, ruta)')
    .eq('codigo_interno', codigo)
    .is('anulado_en', null)
    .order('fecha', { ascending: false })
    .order('creado_en', { ascending: false })
    // Uno de más, para saber si hay otros.
    .limit(REPORTES_CON_FOTOS + 1)
  if (error) throw new Error(error.message)
  const urls = await enlaces(BUCKET_FOTOS_REPORTE, (data ?? []).flatMap((r) => r.fotos.map((f) => f.ruta)), 3600)
  return (data ?? []).map((r) => ({
    id: r.id,
    titulo: r.asunto,
    detalle: ['Reporte diario', r.area?.nombre, fecha(r.fecha)].filter(Boolean).join(' · '),
    cuando: r.fecha,
    href: abre ? `/reportes-diarios/${r.id}` : null,
    fotos: [...r.fotos].sort((a, b) => a.orden - b.orden).map((f) => ({ id: f.id, url: urls.get(f.ruta) ?? null })),
  }))
}

async function fotosDeIngresos(registros: string[], abre: boolean): Promise<FotosDelCodigo[]> {
  if (registros.length === 0) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('registro_vehiculos')
    .select('id, placa, ingreso_en, salida_en, fotos:registro_vehiculo_fotos!registro_vehiculo_fotos_registro_id_fkey(id, momento, orden, ruta)')
    .in('id', registros)
  if (error) throw new Error(error.message)
  const urls = await enlaces(BUCKET_FOTOS_VEHICULO, (data ?? []).flatMap((r) => r.fotos.map((f) => f.ruta)), 3600)
  return (data ?? []).flatMap((r) =>
    (['INGRESO', 'SALIDA'] as const).flatMap((momento) => {
      const fotos = r.fotos.filter((f) => f.momento === momento).sort((a, b) => a.orden - b.orden)
      const cuando = momento === 'INGRESO' ? r.ingreso_en : r.salida_en
      if (fotos.length === 0 || !cuando) return []
      return [
        {
          id: `${r.id}:${momento}`,
          titulo: momento === 'INGRESO' ? 'Ingreso a la planta' : 'Salida de la planta',
          detalle: [r.placa, fecha(cuando)].filter(Boolean).join(' · '),
          cuando,
          href: abre ? `/vehiculos/${r.id}` : null,
          fotos: fotos.map((f) => ({ id: f.id, url: urls.get(f.ruta) ?? null })),
        },
      ]
    }),
  )
}
