/**
 * La codificación de la base de insumos de Administración, la misma de la hoja
 * «Control» de REQUERIMIENTOS DE ADMINISTRACION.xlsx: ADM-<TIPO>-<CATEGORÍA>-<NNN>.
 * El tipo dice qué es la cosa y la categoría (ADM_…) a qué familia de la
 * oficina va; el correlativo lo pone la base (`siguiente_codigo_de_oficina`).
 */
export const TIPOS_DE_INSUMO_DE_OFICINA = [
  { codigo: 'MAT', nombre: 'Material' },
  { codigo: 'UTL', nombre: 'Útil' },
  { codigo: 'EQP', nombre: 'Equipo' },
  { codigo: 'MOB', nombre: 'Mobiliario' },
  { codigo: 'ACT', nombre: 'Activo' },
  { codigo: 'ACC', nombre: 'Accesorio' },
  { codigo: 'INS', nombre: 'Insumo' },
  { codigo: 'OTR', nombre: 'Otros' },
] as const

export type TipoDeInsumoDeOficina = (typeof TIPOS_DE_INSUMO_DE_OFICINA)[number]['codigo']

export const CODIGOS_DE_TIPO_DE_OFICINA = TIPOS_DE_INSUMO_DE_OFICINA.map((t) => t.codigo) as [
  TipoDeInsumoDeOficina,
  ...TipoDeInsumoDeOficina[],
]

/** Las categorías de la oficina llevan el código ADM_…; las de Almacén, ALM_…. */
export function esCategoriaDeOficina(codigo: string | null | undefined): boolean {
  return Boolean(codigo && codigo.startsWith('ADM_'))
}

/** El tipo que dice el código (ADM-UTL-PAP-003 → Útil); vacío si no sigue la serie. */
export function tipoDelCodigoDeOficina(codigo: string | null | undefined): string {
  const t = /^ADM-([A-Z]{3})-/.exec(codigo ?? '')?.[1]
  return TIPOS_DE_INSUMO_DE_OFICINA.find((x) => x.codigo === t)?.nombre ?? ''
}
