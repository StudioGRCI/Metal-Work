/**
 * El buscador del ingreso y salida de vehículos (pedido 35 de Administración,
 * entrega 8): por cliente, RUC o DNI, placa, chasis, código, tipo de unidad,
 * motivo de ingreso o de salida y fecha (año, mes, semana o día). Lo usan la
 * pantalla y su reporte, para que el archivo traiga lo mismo que la lista.
 *
 * Sin `server-only`: son reglas puras.
 */

import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { MOTIVO_VEHICULO } from '@/lib/dominio/requerimientos'
import { tipoDeVehiculo } from '@/lib/dominio/unidades'

/** En qué quedó cada ingreso, para filtrar el historial. */
export const SALIDAS_VEHICULO = [
  { valor: 'en_planta', etiqueta: 'Siguen en planta' },
  { valor: 'salio', etiqueta: 'Salieron' },
  { valor: 'arenado', etiqueta: 'Salieron al arenado' },
  { valor: 'anulado', etiqueta: 'Anulados' },
] as const
export type SalidaVehiculo = (typeof SALIDAS_VEHICULO)[number]['valor']

export type FiltrosDeVehiculos = {
  q: string | null
  motivo: string | null
  salida: SalidaVehiculo | null
}

/** Lo que dice la URL (o la del reporte), ya limpio: lo que no se entiende no filtra. */
export function filtrosDeVehiculos(leer: (clave: string) => string | null | undefined): FiltrosDeVehiculos {
  const q = leer('q')?.trim() || null
  const motivo = leer('motivo')
  const salida = leer('salida')
  return {
    q,
    motivo: motivo && Object.hasOwn(MOTIVO_VEHICULO, motivo) ? motivo : null,
    salida: SALIDAS_VEHICULO.some((s) => s.valor === salida) ? (salida as SalidaVehiculo) : null,
  }
}

/** Lo mínimo de un ingreso que mira el filtro. */
type Ingreso = {
  placa: string | null
  chasis: string | null
  codigo_interno: string | null
  unidad: string
  empresa: string
  motivo: string
  observacion_ingreso: string | null
  observacion_salida: string | null
  salida_en: string | null
  sale_al_arenado: boolean
  anulado_en: string | null
}
type DeQuien = {
  cliente: string | null
  documento: string | null
  orden_numero: string | null
  tipo_vehiculo: string | null
} | null | undefined

/** El cliente del ingreso: el de su unidad u OT, o el que se escribió al entrar (cochera, otro). */
export function clienteDelIngreso(r: Pick<Ingreso, 'empresa'>, quien: DeQuien): string {
  return quien?.cliente?.trim() || r.empresa
}

/** En qué quedó: lo mismo que dice la lista. */
export function salidaDelIngreso(r: Pick<Ingreso, 'salida_en' | 'sale_al_arenado' | 'anulado_en'>): SalidaVehiculo {
  if (r.anulado_en) return 'anulado'
  if (!r.salida_en) return 'en_planta'
  return r.sale_al_arenado ? 'arenado' : 'salio'
}

/**
 * Si el ingreso calza con la búsqueda y la salida elegida. La búsqueda va sin
 * tildes y por palabras, como en todas las listas: cada palabra tiene que
 * aparecer en el cliente, su RUC o DNI, la placa, el chasis, el código, la OT,
 * la unidad, su tipo, el motivo o lo anotado al entrar y al salir.
 */
export function ingresoEnFiltros(r: Ingreso, quien: DeQuien, f: FiltrosDeVehiculos): boolean {
  if (f.motivo && r.motivo !== f.motivo) return false
  if (f.salida && salidaDelIngreso(r) !== f.salida) return false
  const palabras = palabrasDeBusqueda(f.q)
  if (palabras.length === 0) return true
  return coincide(palabras, [
    clienteDelIngreso(r, quien),
    r.empresa,
    quien?.documento,
    r.placa,
    r.chasis,
    r.codigo_interno,
    quien?.orden_numero,
    r.unidad,
    tipoDeVehiculo(quien?.tipo_vehiculo),
    MOTIVO_VEHICULO[r.motivo]?.etiqueta ?? r.motivo,
    r.observacion_ingreso,
    r.observacion_salida,
  ])
}
