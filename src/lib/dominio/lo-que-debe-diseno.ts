import type { Tono } from '@/components/ui/etiqueta-estado'
import { loQueFaltaDeLaFicha } from '@/lib/dominio/ficha-tecnica'
import { fecha } from '@/lib/format'

/**
 * Lo que Diseño entrega por código interno (plan 6, entrega 6.1; migración
 * 20261126910000): cuatro puntos con hecho o pendiente (las etapas salieron de
 * Diseño con la migración 20261201300000: las reparte Recursos Humanos), y el plano de cada área
 * contra la fecha en que el área lo necesita. Puro: lo usan Diseño, Códigos
 * internos (Administración y Gerencia) y Planos y etapas (el supervisor de
 * cada área).
 */

export type SituacionDelPlano = 'A_TIEMPO' | 'TARDE' | 'PENDIENTE' | 'VENCIDO' | 'SIN_FECHA' | 'ENTREGADO_SIN_FECHA'

/** El plano de un área (Maestranza o Producción): para cuándo lo necesita el área y cuándo llegó. */
export type CompromisoDelPlano = {
  area: string
  areaNombre: string
  /** Si esa área ya tiene su etapa (la que le dio Recursos Humanos). */
  tieneEtapa: boolean
  /** La etapa del área que da la fecha: la que empieza primero («Habilitado: Chasis»). */
  etapa: string | null
  /**
   * El primer inicio de esa etapa (YYYY-MM-DD): el día en que el área necesita
   * el plano. No es la «Comprometida» del formulario de etapas, que es el fin.
   */
  comprometido: string | null
  /** Cuando subió el primer plano de esa área. */
  entregadoEn: string | null
  situacion: SituacionDelPlano
  /** Días de atraso (tarde o vencido) o los que faltan (pendiente). */
  dias: number | null
  /** Pendiente y dentro del margen de «por vencer» de las etapas (tres días hábiles). */
  porVencer: boolean
}

export type LoQueDebeDiseno = {
  codigo: string
  tieneOt: boolean
  /** Con las dos partes de la ficha (medidas generales y vistas): la fecha de la última. */
  fichaEn: string | null
  /** Desde cuándo está cada parte; con varias OT en el código, las de la OT que tiene la ficha más completa. */
  fichaMedidasEn: string | null
  fichaVistasEn: string | null
  planos: number
  planosEn: string | null
  materiales: number
  materialesEn: string | null
  etapas: number
  etapasEn: string | null
  dxf: number
  dxfEn: string | null
  compromisos: CompromisoDelPlano[]
}

export type PuntoDeDiseno = {
  clave: 'ficha' | 'planos' | 'materiales' | 'dxf'
  etiqueta: string
  hecho: boolean
  /** Lo que se dice al lado: cuántos y desde cuándo, o qué falta. */
  detalle: string
  /** Lo que falta cuando ya hay parte: «plano de Producción», y no «planos». */
  falta?: string
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Los compromisos que interesan a quien mira: con `areas`, solo los de esas (el supervisor, la suya). */
export const compromisosDe = (d: LoQueDebeDiseno | null | undefined, areas?: readonly string[]) =>
  (d?.compromisos ?? []).filter((c) => !areas || areas.includes(c.area))

/** Si a la unidad le falta un plano que un área necesitaba para un día que ya pasó. */
export const tienePlanoVencido = (d: LoQueDebeDiseno | null | undefined) => compromisosDe(d).some((c) => c.situacion === 'VENCIDO')

/** Las áreas que ya tienen fecha para su plano y todavía no lo tienen. */
export const areasSinSuPlano = (d: LoQueDebeDiseno | null | undefined, areas?: readonly string[]) =>
  compromisosDe(d, areas).filter((c) => c.situacion === 'VENCIDO' || c.situacion === 'PENDIENTE').map((c) => c.areaNombre)

/**
 * Los cuatro puntos, en el orden en que Diseño los entrega. «Planos» no se da
 * por hecho con uno cargado si a otra área todavía le falta el suyo: el visto
 * verde iba al lado de «Plano de Producción vencido». Con `areas`, se mide solo
 * el de esas.
 */
export function puntosDeDiseno(d: LoQueDebeDiseno | undefined, areas?: readonly string[]): PuntoDeDiseno[] {
  const desde = (en: string | null) => (en ? ` desde el ${fecha(en)}` : '')
  const hayPlanos = (d?.planos ?? 0) > 0
  const esperan = hayPlanos ? areasSinSuPlano(d, areas) : []
  const deEsas = `de ${esperan.join(' y de ')}`
  return [
    {
      clave: 'ficha',
      etiqueta: 'Ficha técnica',
      hecho: Boolean(d?.fichaEn),
      detalle: d?.fichaEn
        ? `Medidas generales y vistas adjuntas a la OT desde el ${fecha(d.fichaEn)}`
        : d?.tieneOt
          ? `Faltan ${loQueFaltaDeLaFicha([d.fichaMedidasEn ? 'MEDIDAS' : null, d.fichaVistasEn ? 'VISTAS' : null]) ?? 'las medidas generales y las vistas'}`
          : 'Se adjunta cuando la unidad tenga su OT',
    },
    {
      clave: 'planos',
      etiqueta: 'Planos',
      hecho: hayPlanos && esperan.length === 0,
      detalle: d && hayPlanos
        ? `${plural(d.planos, 'vigente', 'vigentes')}${desde(d.planosEn)}${esperan.length === 0 ? '' : `; ${esperan.length === 1 ? 'falta el' : 'faltan los'} ${deEsas}`}`
        : 'Ninguno cargado',
      falta: esperan.length === 0 ? undefined : `${esperan.length === 1 ? 'plano' : 'planos'} ${deEsas}`,
    },
    {
      clave: 'materiales',
      etiqueta: 'Materiales',
      hecho: (d?.materiales ?? 0) > 0,
      detalle: d && d.materiales > 0 ? `${plural(d.materiales, 'línea', 'líneas')} en la lista${desde(d.materialesEn)}` : 'Falta la lista',
    },
    {
      clave: 'dxf',
      etiqueta: 'DXF',
      hecho: (d?.dxf ?? 0) > 0,
      detalle: d && d.dxf > 0 ? `${plural(d.dxf, 'archivo', 'archivos')}${desde(d.dxfEn)}` : 'Ninguno para el corte',
    },
  ]
}

/** «Falta la ficha técnica y los DXF», o «Diseño entregó los cuatro puntos». */
export function resumenDeLoQueFalta(puntos: readonly PuntoDeDiseno[]): string {
  // «DXF» es sigla: se queda en mayúsculas.
  const faltan = puntos.filter((p) => !p.hecho).map((p) => p.falta ?? (p.etiqueta === p.etiqueta.toUpperCase() ? p.etiqueta : p.etiqueta.toLowerCase()))
  if (faltan.length === 0) return 'Diseño entregó los cuatro puntos'
  if (faltan.length === puntos.length && !puntos.some((p) => p.falta)) return 'Diseño todavía no entregó ninguno de los cuatro puntos'
  const lista = faltan.length === 1 ? faltan[0] : `${faltan.slice(0, -1).join(', ')} y ${faltan.at(-1)}`
  return `Falta: ${lista}`
}

/**
 * El plano de un área contra el día en que la necesita, en palabras, con su
 * tono. Lo tarde ya está subido: va en aviso; en peligro solo lo vencido, que
 * es lo que falta.
 */
export function compromisoEnPalabras(c: CompromisoDelPlano): { texto: string; insignia: string | null; tono: Tono } {
  const dias = (n: number | null) => (n === 1 ? '1 día' : `${n ?? 0} días`)
  const cuando = c.etapa ? `, cuando empieza ${c.etapa}` : ''
  const necesita = c.comprometido ? `lo necesita el ${fecha(c.comprometido)}${cuando}` : null
  switch (c.situacion) {
    case 'A_TIEMPO':
      return { texto: `${necesita}; se subió el ${fecha(c.entregadoEn)}`, insignia: 'A tiempo', tono: 'exito' }
    case 'TARDE':
      return { texto: `${necesita}; se subió el ${fecha(c.entregadoEn)}`, insignia: `Subido ${dias(c.dias)} tarde`, tono: 'aviso' }
    case 'VENCIDO':
      return { texto: `${necesita}; todavía no se sube`, insignia: `Vencido hace ${dias(c.dias)}`, tono: 'peligro' }
    case 'PENDIENTE':
      return {
        texto: `${necesita}; todavía no se sube`,
        insignia: c.dias === 0 ? 'Vence hoy' : `Faltan ${dias(c.dias)}`,
        tono: c.porVencer ? 'aviso' : 'neutro',
      }
    case 'ENTREGADO_SIN_FECHA':
      return {
        texto: c.tieneEtapa
          ? `se subió el ${fecha(c.entregadoEn)}; su etapa todavía no tiene fecha de inicio`
          : `se subió el ${fecha(c.entregadoEn)}; Recursos Humanos todavía no le da su etapa a esta área`,
        insignia: null,
        tono: 'neutro',
      }
    default:
      return {
        texto: c.tieneEtapa
          ? `todavía sin fecha, se toma del inicio de ${c.etapa ?? 'su etapa'}`
          : 'sin fecha: Recursos Humanos todavía no le da su etapa a esta área',
        insignia: null,
        tono: 'neutro',
      }
  }
}

/**
 * Lo único del plano que va en una lista: lo vencido o lo que está por vencer,
 * el más urgente. Lo demás (a tiempo, tarde, sin fecha) se lee en el código.
 */
export function planoMasUrgente(compromisos: readonly CompromisoDelPlano[]): { compromiso: CompromisoDelPlano; insignia: string; tono: Tono } | null {
  const rango = (c: CompromisoDelPlano) => (c.situacion === 'VENCIDO' ? 0 : c.situacion === 'PENDIENTE' && c.porVencer ? 1 : 9)
  const [c] = [...compromisos].filter((x) => rango(x) < 9).sort((a, b) => rango(a) - rango(b) || (rango(a) === 0 ? (b.dias ?? 0) - (a.dias ?? 0) : (a.dias ?? 0) - (b.dias ?? 0)))
  if (!c) return null
  const dias = (n: number | null) => (n === 1 ? '1 día' : `${n ?? 0} días`)
  return c.situacion === 'VENCIDO'
    ? { compromiso: c, insignia: `Plano de ${c.areaNombre} vencido hace ${dias(c.dias)}`, tono: 'peligro' }
    : { compromiso: c, insignia: c.dias === 0 ? `Plano de ${c.areaNombre}: vence hoy` : `Plano de ${c.areaNombre}: faltan ${dias(c.dias)}`, tono: 'aviso' }
}
