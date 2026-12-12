/**
 * La documentación de la unidad y el reporte trimestral de PRODUCE
 * (observaciones de Administración, entrega 9; migración 20261216200000).
 * Lo que la pantalla necesita saber sin preguntar a la base: cómo se llama
 * cada actividad y cada documento, cuáles pide cada actividad, quién sube
 * cada uno, cómo se revisa el VIN y qué fechas tiene cada trimestre.
 */

/** Quién llega a la documentación: los mismos que `ve_documentacion_de_unidades`. */
export const PERMISOS_DOCUMENTACION = ['tramites.gestionar', 'tramites.ver', 'tramites.aprobar_anulacion', 'contabilidad.facturar'] as const

/** Quién abre la hoja de una unidad nueva: los mismos que `documentacion_unidades_para_elegir`. */
export const PERMISOS_QUE_SUBEN = ['tramites.gestionar', 'contabilidad.facturar'] as const

export const ACTIVIDADES = ['FABRICACION', 'MONTAJE', 'MODIFICACION'] as const
export type Actividad = (typeof ACTIVIDADES)[number]

export const ACTIVIDAD: Record<Actividad, { etiqueta: string; descripcion: string }> = {
  FABRICACION: { etiqueta: 'Fabricación', descripcion: 'Metal Work fabrica el vehículo (semirremolque, remolque) y le asigna su VIN.' },
  MONTAJE: { etiqueta: 'Montaje', descripcion: 'Se monta la carrocería sobre el chasis que trae el cliente.' },
  MODIFICACION: { etiqueta: 'Modificación', descripcion: 'Se cambian las características de un vehículo que ya tiene tarjeta.' },
}

export function esActividad(valor: unknown): valor is Actividad {
  return typeof valor === 'string' && (ACTIVIDADES as readonly string[]).includes(valor)
}

export const CLASES_DOCUMENTO = [
  'DUA',
  'FACTURA_CHASIS',
  'DNI_PODER',
  'CERTIFICADO_MONTAJE',
  'CERTIFICADO',
  'TARJETA_PROPIEDAD',
  'FACTURA_MWP',
  'OTRO',
] as const
export type ClaseDocumento = (typeof CLASES_DOCUMENTO)[number]

/** Quién sube cada documento, como `puede_llevar_documento_unidad`. */
type Quien = 'tramites' | 'contabilidad' | 'los_dos'

export const CLASE_DOCUMENTO: Record<ClaseDocumento, { etiqueta: string; descripcion: string; quien: Quien; describe?: boolean }> = {
  DUA: { etiqueta: 'DUA', descripcion: 'La declaración de importación del chasis, que entrega el cliente.', quien: 'tramites' },
  FACTURA_CHASIS: { etiqueta: 'Factura del chasis', descripcion: 'La factura con que el cliente compró el chasis.', quien: 'tramites' },
  DNI_PODER: { etiqueta: 'DNI y vigencia de poder', descripcion: 'Del cliente o de su representante.', quien: 'tramites' },
  CERTIFICADO_MONTAJE: { etiqueta: 'Certificado de montaje', descripcion: 'El certificado de conformidad del montaje o de la modificación.', quien: 'tramites' },
  CERTIFICADO: { etiqueta: 'Otro certificado', descripcion: 'Un certificado que no es el de montaje: di cuál.', quien: 'tramites', describe: true },
  TARJETA_PROPIEDAD: { etiqueta: 'Tarjeta de propiedad', descripcion: 'La que entrega SUNARP al terminar el trámite.', quien: 'los_dos' },
  FACTURA_MWP: { etiqueta: 'Factura de Metal Work', descripcion: 'La que emite Contabilidad por la unidad.', quien: 'contabilidad' },
  OTRO: { etiqueta: 'Otro documento', descripcion: 'Lo que no entra en lo anterior: di qué es.', quien: 'tramites', describe: true },
}

export function esClaseDocumento(valor: unknown): valor is ClaseDocumento {
  return typeof valor === 'string' && (CLASES_DOCUMENTO as readonly string[]).includes(valor)
}

/**
 * Los documentos que pide cada actividad para darla por completa. La fabricación
 * no trae chasis del cliente; el montaje sí (su DUA y su factura); la
 * modificación parte de un vehículo con tarjeta.
 */
export const OBLIGATORIOS: Record<Actividad, ClaseDocumento[]> = {
  FABRICACION: ['FACTURA_MWP', 'TARJETA_PROPIEDAD'],
  MONTAJE: ['DUA', 'FACTURA_CHASIS', 'CERTIFICADO_MONTAJE', 'FACTURA_MWP', 'TARJETA_PROPIEDAD'],
  MODIFICACION: ['CERTIFICADO_MONTAJE', 'FACTURA_MWP', 'TARJETA_PROPIEDAD'],
}

/**
 * Los obligatorios que todavía no están, en el orden de la lista. La factura de
 * Metal Work que Contabilidad ya registró en Facturación para la unidad
 * (`facturasMwp`, sus números) cuenta como presente: no se sube dos veces.
 */
export function documentosQueFaltan(actividad: string | null, tiene: readonly string[], facturasMwp: string | null = null): ClaseDocumento[] {
  if (!esActividad(actividad)) return []
  return OBLIGATORIOS[actividad].filter((c) => !tiene.includes(c) && !(c === 'FACTURA_MWP' && facturasMwp))
}

/** Si quien tiene esos permisos sube esa clase (sin contar al administrador, que sube todas). */
export function subeLaClase(clase: ClaseDocumento, permisos: { tramites: boolean; contabilidad: boolean }): boolean {
  const quien = CLASE_DOCUMENTO[clase].quien
  return quien === 'los_dos' ? permisos.tramites || permisos.contabilidad : quien === 'tramites' ? permisos.tramites : permisos.contabilidad
}

/** El VIN como lo guarda la base: en mayúsculas, sin espacios ni guiones. */
export function vinLimpio(texto: string): string {
  return texto.toUpperCase().replace(/[\s-]/g, '')
}

/** Por qué el VIN no sirve, con las palabras de `guardar_documentacion_unidad`, o `null` si sirve (o está vacío). */
export function avisoDelVin(texto: string): string | null {
  const vin = vinLimpio(texto)
  if (vin === '') return null
  if (vin.length !== 17) return `El VIN lleva 17 caracteres exactos: el que escribiste tiene ${vin.length}.`
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return 'El VIN lleva solo letras y números, sin I, O ni Q.'
  return null
}

/** Los cuatro trimestres de PRODUCE, como los nombra Administración. */
export const TRIMESTRES = [
  { numero: 1, etiqueta: 'Enero a marzo', desde: '01-01', hasta: '03-31' },
  { numero: 2, etiqueta: 'Abril a junio', desde: '04-01', hasta: '06-30' },
  { numero: 3, etiqueta: 'Julio a septiembre', desde: '07-01', hasta: '09-30' },
  { numero: 4, etiqueta: 'Octubre a diciembre', desde: '10-01', hasta: '12-31' },
] as const

export type Trimestre = { anio: number; numero: 1 | 2 | 3 | 4; desde: string; hasta: string; etiqueta: string }

/** El trimestre de una fecha `AAAA-MM-DD`. */
export function trimestreDeFecha(dia: string): Trimestre {
  const anio = Number(dia.slice(0, 4))
  const mes = Number(dia.slice(5, 7))
  return trimestre(anio, (Math.floor((mes - 1) / 3) + 1) as 1 | 2 | 3 | 4)
}

export function trimestre(anio: number, numero: 1 | 2 | 3 | 4): Trimestre {
  const t = TRIMESTRES[numero - 1]
  return { anio, numero, desde: `${anio}-${t.desde}`, hasta: `${anio}-${t.hasta}`, etiqueta: `${t.etiqueta} de ${anio}` }
}

/**
 * El trimestre que pide la dirección (`?anio=2026&trimestre=2`), o el de hoy.
 * Un año fuera de lo razonable vuelve al de hoy.
 */
export function trimestreDeLaUrl(anio: unknown, numero: unknown, hoy: string): Trimestre {
  const deHoy = trimestreDeFecha(hoy)
  const a = typeof anio === 'string' && /^\d{4}$/.test(anio) ? Number(anio) : deHoy.anio
  const n = typeof numero === 'string' && /^[1-4]$/.test(numero) ? (Number(numero) as 1 | 2 | 3 | 4) : deHoy.numero
  if (a < 2000 || a > deHoy.anio + 1) return deHoy
  return trimestre(a, n)
}

/** El bucket privado de los documentos (migración 20261216200000): la ruta es `{unidad}/{archivo}`. */
export const BUCKET_DOCUMENTOS_UNIDAD = 'documentos-unidad'

/** El tope de cada archivo, como el del bucket. */
export const MAXIMO_MB_DOCUMENTOS_UNIDAD = 20

/** Lo que admite el bucket y con qué extensión se guarda, como `documento_unidad_subido`. */
export const TIPOS_ARCHIVO_DOCUMENTOS_UNIDAD: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * El campo de la hoja del que habla un rechazo, por su texto (el mismo en la
 * acción y en la base): ahí vuelve el cursor. `null` si no es de un campo.
 */
export function campoDelRechazo(error: string): string | null {
  // Lo de origen va antes: «El tipo de vehículo de origen» también empieza por «El tipo de vehículo».
  const reglas: [RegExp, string][] = [
    [/^El VIN/, 'vin'],
    [/^La categoría de origen/, 'categoria_origen'],
    [/^El tipo de vehículo de origen/, 'tipo_origen'],
    [/^Los ejes de origen/, 'ejes_origen'],
    [/^Las ruedas de origen/, 'ruedas_origen'],
    [/^La marca de origen/, 'marca_origen'],
    [/^El modelo de origen/, 'modelo_origen'],
    [/^La categoría/, 'categoria'],
    [/^El tipo de vehículo/, 'tipo_vehiculo'],
    [/^La marca/, 'marca'],
    [/^El modelo/, 'modelo'],
    [/^La carrocería/, 'carroceria'],
    [/^El color/, 'color'],
    [/^El tipo de llanta/, 'tipo_llanta'],
    [/^La fórmula rodante/, 'formula_rodante'],
    [/^La nota/, 'nota'],
    [/peso neto/, 'peso_neto_kg'],
    [/modificación requiere/, 'modificacion_detalle'],
    [/fecha de fabricación o de montaje/, 'fecha'],
    [/^Escribe el producto|^El producto/, 'producto'],
    [/fabricación, de montaje o de modificación/, 'actividad'],
    [/^El largo/, 'largo_m'],
    [/^El ancho/, 'ancho_m'],
    [/^El alto/, 'alto_m'],
    [/^El peso bruto/, 'peso_bruto_kg'],
    [/^Los ejes/, 'ejes'],
    [/^Las ruedas/, 'ruedas'],
    [/^El año de modificación/, 'anio_modificacion'],
    [/año de fabricación/, 'anio_fabricacion'],
  ]
  return reglas.find(([re]) => re.test(error))?.[1] ?? null
}

/** «ABC-123 · M-0045». */
export function nombreDeLaUnidadDocumentada(h: { placa: string | null; codigo_interno: string | null }): string {
  return [h.placa ?? 'Sin placa', h.codigo_interno].filter(Boolean).join(' · ')
}

type HojaParaProduce = {
  actividad: string | null
  tipo_vehiculo: string | null
  categoria: string | null
  marca: string | null
  modelo: string | null
  carroceria: string | null
  vin: string | null
  ejes: number | null
  ruedas: number | null
  formula_rodante: string | null
  marca_origen: string | null
  modelo_origen: string | null
  anio_fabricacion: number | null
  tipo_origen: string | null
  categoria_origen: string | null
  ejes_origen: number | null
  ruedas_origen: number | null
}

/** Lo que el formato de PRODUCE pide y la hoja todavía no tiene: se avisa antes de bajar el reporte. */
export function faltaParaProduce(h: HojaParaProduce): string[] {
  // Las columnas de cada tabla del formato: «I. Fabricación» pide el vehículo
  // fabricado; «II» pide el vehículo antes (de origen) y después del trabajo.
  const pide: [unknown, string][] =
    h.actividad === 'FABRICACION'
      ? [
          [h.tipo_vehiculo, 'tipo de vehículo'],
          [h.categoria, 'categoría'],
          [h.marca, 'marca'],
          [h.modelo, 'modelo'],
          [h.carroceria, 'carrocería'],
          [h.ejes, 'ejes'],
          [h.ruedas, 'ruedas'],
          [h.formula_rodante, 'fórmula rodante'],
          [h.vin, 'VIN'],
        ]
      : [
          [h.tipo_origen, 'tipo de origen'],
          [h.categoria_origen, 'categoría de origen'],
          [h.marca_origen, 'marca de origen'],
          [h.modelo_origen, 'modelo de origen'],
          [h.ejes_origen, 'ejes de origen'],
          [h.ruedas_origen, 'ruedas de origen'],
          [h.vin, 'VIN'],
          [h.anio_fabricacion, 'año de fabricación'],
          [h.carroceria, 'carrocería'],
          [h.marca, 'marca'],
          [h.modelo, 'modelo'],
        ]
  return pide.filter(([v]) => v === null || v === '').map(([, nombre]) => nombre)
}
