import 'server-only'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { ACTIVIDAD, documentosQueFaltan, esActividad } from '@/lib/dominio/documentacion-unidad'
import { createClient } from '@/lib/supabase/server'

/*
 * La documentación de la unidad y el reporte trimestral de PRODUCE
 * (observaciones de Administración, entrega 9; migración 20261216200000). Todo
 * sale de funciones de la base: el Tramitador no lee las tablas de clientes,
 * unidades ni usuarios, y la función le trae lo que necesita de ellas.
 */

const SELECT_HOJA = [
  'unidad_id, placa, codigo_interno, numero_chasis, unidad_marca, unidad_modelo, unidad_anio, unidad_color, carroceria_catalogo, tipo_vehiculo_unidad',
  'cliente_id, cliente, tipo_documento, documento',
  'hoja_id, actividad, fecha, producto, tipo_vehiculo, categoria, marca, modelo, carroceria, color',
  'largo_m, ancho_m, alto_m, peso_bruto_kg, peso_neto_kg, carga_util_kg, vin, ejes, ruedas, tipo_llanta, formula_rodante',
  'marca_origen, modelo_origen, anio_fabricacion, anio_modificacion, requiere_modificacion, modificacion_detalle, nota',
  'tipo_origen, categoria_origen, ejes_origen, ruedas_origen',
  'documentos, facturas_mwp, registrado_en, actualizado_en, actualizo',
].join(', ')

export type HojaDeUnidad = {
  unidad_id: string
  placa: string | null
  codigo_interno: string | null
  numero_chasis: string | null
  unidad_marca: string | null
  unidad_modelo: string | null
  unidad_anio: number | null
  unidad_color: string | null
  carroceria_catalogo: string | null
  tipo_vehiculo_unidad: string | null
  cliente: string | null
  tipo_documento: string | null
  documento: string | null
  /** Sin hoja todavía: al pedir una unidad por su id, o la que ya tiene documentos. */
  hoja_id: string | null
  actividad: string | null
  fecha: string | null
  producto: string | null
  tipo_vehiculo: string | null
  categoria: string | null
  marca: string | null
  modelo: string | null
  carroceria: string | null
  color: string | null
  largo_m: number | null
  ancho_m: number | null
  alto_m: number | null
  peso_bruto_kg: number | null
  peso_neto_kg: number | null
  carga_util_kg: number | null
  vin: string | null
  ejes: number | null
  ruedas: number | null
  tipo_llanta: string | null
  formula_rodante: string | null
  marca_origen: string | null
  modelo_origen: string | null
  anio_fabricacion: number | null
  anio_modificacion: number | null
  requiere_modificacion: boolean
  modificacion_detalle: string | null
  nota: string | null
  /** El vehículo antes del montaje o de la modificación (tabla II de PRODUCE). */
  tipo_origen: string | null
  categoria_origen: string | null
  ejes_origen: number | null
  ruedas_origen: number | null
  /** Las clases de los documentos vigentes. */
  documentos: string[]
  /** Los números de la factura de Metal Work registrada en Facturación para la unidad. */
  facturas_mwp: string | null
  registrado_en: string | null
  actualizado_en: string | null
  actualizo: string | null
}

type FilaDeLaBase = Omit<HojaDeUnidad, 'unidad_id' | 'requiere_modificacion' | 'documentos' | 'largo_m' | 'ancho_m' | 'alto_m'> & {
  unidad_id: string | null
  requiere_modificacion: boolean | null
  documentos: string[] | null
  largo_m: number | string | null
  ancho_m: number | string | null
  alto_m: number | string | null
}

const aNumero = (v: number | string | null) => (v === null || v === '' ? null : Number(v))

function aHoja(f: FilaDeLaBase): HojaDeUnidad[] {
  if (!f.unidad_id) return []
  return [
    {
      ...f,
      unidad_id: f.unidad_id,
      requiere_modificacion: f.requiere_modificacion === true,
      documentos: f.documentos ?? [],
      largo_m: aNumero(f.largo_m),
      ancho_m: aNumero(f.ancho_m),
      alto_m: aNumero(f.alto_m),
    },
  ]
}

/** Todas las hojas registradas, la de fecha más reciente arriba. */
export async function listarHojas(): Promise<HojaDeUnidad[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('documentacion_de_unidades', { p_unidad: undefined }).select(SELECT_HOJA),
    ['fecha.desc.nullslast', 'unidad_id'],
  )
  if (error) throw new Error(`No se pudo leer la documentación de las unidades: ${error.message}`)
  return (data as unknown as FilaDeLaBase[]).flatMap(aHoja)
}

/** La hoja de una unidad, aunque todavía no la tenga (`hoja_id` vacío), o `null` si la unidad no existe. */
export async function cargarHoja(unidadId: string): Promise<HojaDeUnidad | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('documentacion_de_unidades', { p_unidad: unidadId }).select(SELECT_HOJA).maybeSingle()
  if (error) throw new Error(`No se pudo leer la documentación de la unidad: ${error.message}`)
  return data ? (aHoja(data as unknown as FilaDeLaBase)[0] ?? null) : null
}

export type DocumentoDeUnidad = {
  id: string
  clase: string
  descripcion: string | null
  nombre: string | null
  mime: string
  tamano: number
  subido_en: string
  subido_por: string | null
  subio: string
  retirado_en: string | null
  retiro_motivo: string | null
  retiro: string | null
}

/** Los documentos de una unidad: los vigentes primero, del más reciente al más viejo; después los retirados. */
export async function documentosDeLaUnidad(unidadId: string): Promise<DocumentoDeUnidad[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc('documentos_de_la_unidad', { p_unidad: unidadId })
    .select('id, clase, descripcion, archivo_nombre, archivo_mime, archivo_tamano, subido_en, subido_por, subio, retirado_en, retiro_motivo, retiro')
  if (error) throw new Error(`No se pudieron leer los documentos de la unidad: ${error.message}`)
  return (data ?? []).flatMap((d) =>
    d.id && d.clase && d.subido_en
      ? [
          {
            id: d.id,
            clase: d.clase,
            descripcion: d.descripcion,
            nombre: d.archivo_nombre,
            mime: d.archivo_mime ?? '',
            tamano: d.archivo_tamano ?? 0,
            subido_en: d.subido_en,
            subido_por: d.subido_por,
            subio: d.subio ?? '',
            retirado_en: d.retirado_en,
            retiro_motivo: d.retiro_motivo,
            retiro: d.retiro,
          },
        ]
      : [],
  )
}

export type UnidadParaDocumentar = { id: string; placa: string | null; codigo_interno: string | null; carroceria: string | null; cliente: string | null; tiene_hoja: boolean }

/** Las unidades activas, para abrir la hoja de una (`documentacion_unidades_para_elegir`). */
export async function unidadesParaDocumentar(): Promise<UnidadParaDocumentar[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('documentacion_unidades_para_elegir').select('id, placa, codigo_interno, carroceria, cliente, tiene_hoja'),
    ['cliente.asc.nullslast', 'placa.asc.nullslast', 'codigo_interno.asc.nullslast', 'id'],
  )
  if (error) throw new Error(`No se pudo leer la lista de unidades: ${error.message}`)
  return data.flatMap((u) =>
    u.id ? [{ id: u.id, placa: u.placa, codigo_interno: u.codigo_interno, carroceria: u.carroceria, cliente: u.cliente, tiene_hoja: u.tiene_hoja === true }] : [],
  )
}

/** Las vistas de la lista, las mismas para la pantalla y su reporte. */
export const VISTAS_DOCUMENTACION = [
  { valor: 'todas', titulo: 'Todas' },
  { valor: 'FABRICACION', titulo: 'Fabricación' },
  { valor: 'MONTAJE', titulo: 'Montaje' },
  { valor: 'MODIFICACION', titulo: 'Modificación' },
  { valor: 'faltan', titulo: 'Faltan documentos' },
  { valor: 'factura', titulo: 'Sin factura de Metal Work' },
  { valor: 'sin_vin', titulo: 'Sin VIN' },
  { valor: 'sin_hoja', titulo: 'Sin hoja' },
  { valor: 'requieren', titulo: 'Requieren modificación' },
] as const
export type VistaDocumentacion = (typeof VISTAS_DOCUMENTACION)[number]['valor']

export function leerVista(valor: unknown): VistaDocumentacion {
  return VISTAS_DOCUMENTACION.find((v) => v.valor === valor)?.valor ?? 'todas'
}

export function enLaVista(h: HojaDeUnidad, vista: VistaDocumentacion): boolean {
  if (vista === 'todas') return true
  if (vista === 'faltan') return documentosQueFaltan(h.actividad, h.documentos, h.facturas_mwp).length > 0
  if (vista === 'factura') return !h.documentos.includes('FACTURA_MWP') && !h.facturas_mwp
  if (vista === 'sin_hoja') return !h.hoja_id
  if (vista === 'sin_vin') return Boolean(h.hoja_id) && !h.vin
  if (vista === 'requieren') return h.requiere_modificacion
  return h.actividad === vista
}

/** Las hojas que encuentra la búsqueda: cliente, RUC o DNI, placa, código, VIN, chasis, producto o actividad. */
export function conLaBusqueda(hojas: HojaDeUnidad[], busqueda: string): HojaDeUnidad[] {
  const palabras = palabrasDeBusqueda(busqueda)
  return hojas.filter((h) =>
    coincide(palabras, [h.cliente, h.documento, h.placa, h.codigo_interno, h.vin, h.producto, h.numero_chasis, esActividad(h.actividad) ? ACTIVIDAD[h.actividad].etiqueta : null]),
  )
}

/**
 * Las hojas del trimestre, partidas como el formato de PRODUCE: la fabricación
 * y los vehículos modificados (montaje y modificación), en el orden de su fecha.
 */
export function hojasDelTrimestre(hojas: HojaDeUnidad[], desde: string, hasta: string) {
  const del = hojas
    .filter((h) => h.fecha !== null && h.fecha >= desde && h.fecha <= hasta)
    .sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? '') || (a.placa ?? '').localeCompare(b.placa ?? '') || a.unidad_id.localeCompare(b.unidad_id))
  return { fabricacion: del.filter((h) => h.actividad === 'FABRICACION'), modificados: del.filter((h) => h.actividad !== 'FABRICACION') }
}
