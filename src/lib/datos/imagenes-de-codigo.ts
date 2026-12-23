import 'server-only'

import { cache } from 'react'

import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { BUCKET_IMAGENES_CODIGO, type ImagenDeCodigo, type ImagenLeida } from '@/lib/dominio/imagen-de-codigo'
import { createClient } from '@/lib/supabase/server'

/** El diseño vigente de un código, como sale de su fila. */
type DeLaFila = { id: string; ruta: string; conPdf: boolean }

/**
 * La imagen vigente de cada código interno (migración 20261231100000), por
 * código. El que no está en el mapa no tiene. Quién las ve lo decide la base
 * (`ve_imagen_de_codigos`): a los demás les vuelve vacío. `null` si no se pueden
 * leer: la lista sale igual y lo dice. Sin enlace firmado: una fila pinta la
 * miniatura (`enlaceDeMiniatura`).
 */
export async function imagenesDeCodigos(codigos: readonly string[]): Promise<Map<string, DeLaFila> | null> {
  const pedidos = new Set(codigos.map(normalizarCodigo).filter(Boolean))
  if (pedidos.size === 0) return new Map()
  const supabase = await createClient()
  // De uno, su fila; de varios, todas y se eligen aquí: hay una por código como
  // mucho, y una lista larga de códigos en la dirección de la consulta no entra.
  const [uno] = pedidos
  const { data, error } = await todasLasFilas(
    () => {
      const vigentes = supabase.from('codigo_imagenes').select('id, codigo_interno, ruta, pdf_ruta').is('quitada_en', null)
      return pedidos.size === 1 ? vigentes.eq('codigo_interno', uno) : vigentes
    },
    ['id'],
  )
  if (error) {
    console.error(`No se pudieron leer las imágenes de los códigos: ${error.message}`)
    return null
  }
  return new Map(
    data.filter((f) => pedidos.has(f.codigo_interno)).map((f) => [f.codigo_interno, { id: f.id, ruta: f.ruta, conPdf: f.pdf_ruta !== null }]),
  )
}

/**
 * Las de varios códigos para abrirlas en grande ahí mismo: con su enlace firmado
 * y si quien mira abre su PDF. `null` si no se pudieron leer.
 */
export async function imagenesParaVer(codigos: readonly string[]): Promise<Map<string, ImagenDeCodigo> | null> {
  const imagenes = await imagenesDeCodigos(codigos).catch((e: unknown) => {
    console.error('[imagenes-de-codigo]', e)
    return null
  })
  if (imagenes === null) return null
  const suyas = [...imagenes.values()]
  const [enlaces, abre] = await Promise.all([enlacesDeImagenes(suyas.map((i) => i.ruta)), suyas.some((i) => i.conPdf) ? veElPdf() : false])
  return new Map(
    [...imagenes].map(([codigo, i]) => [
      codigo,
      { id: i.id, ruta: i.ruta, url: enlaces[i.ruta] ?? null, pdf: !i.conPdf ? null : abre ? 'abre' : 'no-abre' },
    ]),
  )
}

/** La de un solo código, para su ficha. Una lectura por petición: la piden el encabezado y la pestaña Archivos. */
export const imagenDelCodigo = cache(async (codigo: string): Promise<ImagenLeida> => {
  const imagenes = await imagenesParaVer([codigo])
  return imagenes === null ? 'sin-leer' : (imagenes.get(normalizarCodigo(codigo)) ?? null)
})

/** Si esta cuenta abre el PDF completo del diseño (`ve_pdf_de_codigos`, la misma puerta que el archivo). */
async function veElPdf(): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('ve_pdf_de_codigos')
  if (error) console.error(`No se pudo saber si la cuenta abre el PDF del diseño: ${error.message}`)
  return data === true
}

/**
 * Los enlaces firmados de las imágenes que se van a pintar, por ruta. Vencen en
 * una hora. La que no se puede firmar se dice en su cuadro, no se calla.
 */
export async function enlacesDeImagenes(rutas: string[]): Promise<Record<string, string>> {
  const enlaces: Record<string, string> = {}
  if (rutas.length === 0) return enlaces
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_IMAGENES_CODIGO).createSignedUrls(rutas, 3600)
  if (error || !data) {
    console.error(`No se pudieron firmar las imágenes de los códigos: ${error?.message ?? 'sin respuesta'}`)
    return enlaces
  }
  for (const item of data) if (item.path && item.signedUrl) enlaces[item.path] = item.signedUrl
  return enlaces
}

/** Un código en «Diseños por código»: lo que el Tramitador necesita para reconocer la unidad. */
export type CodigoConSuImagen = {
  codigo: string
  placa: string | null
  vehiculo: string | null
  carroceria: string | null
  cliente: string | null
  /** Si alguna unidad activa lleva el código; si no, solo está en otros documentos o en su diseño. */
  registrada: boolean
  /** Su diseño; el enlace se firma solo para los que se pintan. */
  imagen: Pick<ImagenDeCodigo, 'id' | 'ruta' | 'pdf'> | null
  imagen_en: string | null
  imagen_de: string | null
}

/**
 * Los códigos internos de una unidad con su diseño, la unidad más nueva primero
 * (`codigos_internos_con_imagen`, que exige `tramites.gestionar`).
 */
export async function codigosConSuImagen(): Promise<CodigoConSuImagen[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () => supabase.rpc('codigos_internos_con_imagen').select('codigo, placa, vehiculo, carroceria, cliente, registrada, imagen_id, imagen_ruta, imagen_en, imagen_de, con_pdf'),
    // Ninguno: la función ya da un orden total (la unidad más nueva y después el código, que no se repite).
    [],
  )
  if (error) throw new Error(`No se pudieron leer los códigos internos con su diseño: ${error.message}`)
  return data.flatMap((c) =>
    c.codigo
      ? [
          {
            codigo: c.codigo,
            placa: c.placa,
            vehiculo: c.vehiculo,
            carroceria: c.carroceria,
            cliente: c.cliente,
            registrada: c.registrada === true,
            // El Tramitador abre siempre el PDF: lo puso su puesto.
            imagen: c.imagen_id && c.imagen_ruta ? { id: c.imagen_id, ruta: c.imagen_ruta, pdf: c.con_pdf === true ? 'abre' : null } : null,
            imagen_en: c.imagen_en,
            imagen_de: c.imagen_de,
          },
        ]
      : [],
  )
}
