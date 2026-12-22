/**
 * El mismo producto con dos códigos en el catálogo (pedido de StudioGRCI,
 * 2026-12-22: «que no se repitan los SKU»). La base guarda los pares que se
 * parecen (`materiales_repetidos`, migración 20261230500000); aquí se les suman
 * los que se llaman exactamente igual, para que uno dado de alta mañana con el
 * nombre de otro también aparezca. Decide Almacén: el sistema no une solo.
 */

/** Lo que hace falta de cada material para compararlo con otro. */
export type MaterialComparado = {
  id: string
  codigo: string
  descripcion: string
  unidad: string
  existencia: number
  /** La ruta de su foto, o null si no tiene. */
  foto: string | null
  /** De la base de oficina, que lleva Administración: no se une desde Almacén. */
  deOficina: boolean
  /** Propuesto y todavía por revisar en el kardex. */
  porRevisar: boolean
}

/** Un par que ya está anotado en la base, sin los que se unieron. */
export type ParAnotado = { repetido: string; queda: string; distintos: boolean; nota: string | null }

export type ParDeRepetidos<M extends MaterialComparado> = {
  /** El mismo par, se mire por donde se mire. */
  clave: string
  /** El que se propone que quede. Almacén puede elegir el otro. */
  queda: M
  repetido: M
  /** Qué mirar antes de decidir. */
  nota: string | null
}

export const claveDelPar = (a: string, b: string) => [a, b].sort().join('|')

/** Sin tildes, sin mayúsculas y con un solo espacio: «Broca  1/8» y «BROCA 1/8» son el mismo nombre. */
export const nombreParaComparar = (nombre: string) =>
  nombre
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Cuál conviene que quede: el que tiene la foto (la base no deja quitarlo si el
 * otro no la tiene), el de oficina, el que tiene saldo y, si da lo mismo, el del
 * código menor. Negativo: `a`.
 */
export function cualQueda(a: MaterialComparado, b: MaterialComparado): number {
  return (
    Number(b.foto !== null) - Number(a.foto !== null) ||
    Number(b.deOficina) - Number(a.deOficina) ||
    Number(b.existencia > 0) - Number(a.existencia > 0) ||
    (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0)
  )
}

/** Los pares que Almacén todavía tiene que mirar, por el nombre del que queda. */
export function paresPorVer<M extends MaterialComparado>(materiales: M[], anotados: ParAnotado[]): ParDeRepetidos<M>[] {
  const porId = new Map(materiales.map((m) => [m.id, m]))
  const pares = new Map<string, ParDeRepetidos<M>>()
  const yaAnotados = new Set<string>()
  for (const p of anotados) {
    const clave = claveDelPar(p.repetido, p.queda)
    yaAnotados.add(clave)
    if (p.distintos) continue
    const repetido = porId.get(p.repetido)
    const queda = porId.get(p.queda)
    // Uno de los dos salió del catálogo: ya no está dos veces.
    if (!repetido || !queda) continue
    // Se respeta el que la base propone, salvo que la foto diga otra cosa.
    const alReves = repetido.foto !== null && queda.foto === null
    pares.set(clave, { clave, queda: alReves ? repetido : queda, repetido: alReves ? queda : repetido, nota: p.nota })
  }

  const iguales = new Map<string, M[]>()
  for (const m of materiales) {
    if (m.porRevisar) continue
    const llave = `${nombreParaComparar(m.descripcion)}|${m.unidad}`
    iguales.set(llave, [...(iguales.get(llave) ?? []), m])
  }
  for (const grupo of iguales.values()) {
    if (grupo.length < 2) continue
    const [queda, ...otros] = [...grupo].sort(cualQueda)
    for (const repetido of otros) {
      const clave = claveDelPar(queda.id, repetido.id)
      if (repetido.deOficina || yaAnotados.has(clave)) continue
      pares.set(clave, { clave, queda, repetido, nota: null })
    }
  }
  return [...pares.values()].sort(
    (a, b) => a.queda.descripcion.localeCompare(b.queda.descripcion, 'es', { numeric: true }) || (a.clave < b.clave ? -1 : 1),
  )
}

/**
 * Lo que se propone como «cuánto hay en total», o `null` para que Almacén lo
 * escriba. Dos saldos iguales son la misma cuenta hecha dos veces (diez brocas
 * contadas con cada código); con uno en cero, el otro. Si difieren, solo quien
 * los tiene delante lo sabe. En otra unidad no se propone: 1 caja no es 1 unidad.
 */
export function totalPropuesto(queda: MaterialComparado, repetido: MaterialComparado): number | null {
  if (repetido.existencia === 0) return Math.max(queda.existencia, 0)
  if (queda.unidad !== repetido.unidad) return null
  if (queda.existencia === repetido.existencia || queda.existencia === 0) return Math.max(repetido.existencia, 0)
  return null
}

/** Por qué ese no puede quedar, o `null` si puede. Es lo mismo que exige la base al unir. */
export function porQueNoQueda(queda: MaterialComparado, repetido: MaterialComparado): string | null {
  if (repetido.deOficina) return 'El otro es de la base de oficina, que lleva Administración.'
  if (repetido.foto !== null && queda.foto === null) return 'El otro es el que tiene la foto.'
  return null
}

/**
 * Uno es de la base de oficina y el otro tiene la única foto: ninguno puede
 * quedar todavía. Qué hacer primero, o `null` si no es el caso.
 */
export function ponerPrimeroLaFoto(a: MaterialComparado, b: MaterialComparado): string | null {
  if (porQueNoQueda(a, b) === null || porQueNoQueda(b, a) === null) return null
  if (a.deOficina === b.deOficina) return 'Los dos son de la base de oficina, que lleva Administración: no se unen desde aquí.'
  return `Todavía no puede quedar ninguno. Ponle primero la foto a «${(a.deOficina ? a : b).descripcion}» en el inventario y después únelos.`
}
