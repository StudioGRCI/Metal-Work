import type { MaterialDelInventario } from '@/lib/datos/inventario'
import type { Almacen } from '@/lib/dominio/almacen'
import { coincideConPlural, palabrasDeBusqueda } from '@/lib/dominio/busqueda'

/**
 * Qué muestra el inventario por familia según su dirección (?familia, ?sub,
 * ?ver, ?q). Lo usan la pantalla y el PDF y el Excel que la comparten
 * (entrega 3 del plan del 2026-12-09): lo que se manda a Yhon tiene que ser
 * exactamente lo que se ve, con el mismo filtro y en el mismo orden.
 */

/** La subfamilia elegida «sin subfamilia», en la dirección. */
export const SIN_SUBFAMILIA = 'sin'

/**
 * El inventario abre con los que tienen foto (pedido de StudioGRCI,
 * 2026-12-22: «que quede solamente las que están con fotos, y las que faltan se
 * irán agregando»). Los demás no se borran ni se esconden de los pedidos ni de
 * las compras: esperan en «Falta la foto», y al ponérsela pasan a la lista.
 * Los otros filtros miran toda la familia: lo que está bajo el mínimo hay que
 * verlo tenga foto o no.
 */
export const VER_INVENTARIO = {
  'con-foto': { etiqueta: 'Con foto', enElDocumento: 'Solo los que tienen foto', cumple: (m: MaterialDelInventario) => m.foto !== null },
  // Para que Almacén encuentre a cuáles les falta (migración 20261210400000).
  'sin-foto': { etiqueta: 'Falta la foto', enElDocumento: 'Solo los que no tienen foto', cumple: (m: MaterialDelInventario) => m.foto === null },
  todo: { etiqueta: 'Todo', enElDocumento: null, cumple: () => true },
  libre: { etiqueta: 'Con algo libre', cumple: (m: MaterialDelInventario) => m.libre > 0 },
  codigos: { etiqueta: 'Separado para códigos', cumple: (m: MaterialDelInventario) => m.separado > 0 },
  minimo: { etiqueta: 'Bajo el mínimo', cumple: (m: MaterialDelInventario) => bajoElMinimo(m) },
  'sin-saldo': { etiqueta: 'Sin saldo', cumple: (m: MaterialDelInventario) => m.existencia <= 0 },
  // No «Sin subfamilia»: así se llama la pastilla de arriba, que cuenta lo que abre con este filtro.
  'sin-subfamilia': { etiqueta: 'Falta la subfamilia', cumple: (m: MaterialDelInventario) => m.subfamiliaId === null },
} as const
export type VerInventario = keyof typeof VER_INVENTARIO
/** Lo que se ve sin elegir nada; no va en la dirección. */
export const VER_POR_OMISION = 'con-foto' satisfies VerInventario
/** Los que no se pueden responder si las fotos no se pudieron leer. */
export const pideLasFotos = (v: VerInventario) => v === 'con-foto' || v === 'sin-foto'
export const esVerInventario = (v: unknown): v is VerInventario => typeof v === 'string' && v in VER_INVENTARIO

export function bajoElMinimo(m: Pick<MaterialDelInventario, 'stockMinimo' | 'existencia'>) {
  return m.stockMinimo !== null && m.existencia < m.stockMinimo
}

export type FamiliaDelInventario = { id: string; nombre: string; almacen: Almacen | null }
type Parametros = Record<string, string | string[] | undefined>
const texto = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/** Lo que el inventario muestra sin familia elegida: las familias y lo buscado en todas. */
export type InventarioSinFamilia = {
  q: string
  familias: Map<string, FamiliaDelInventario>
  familia: null
  buscados: MaterialDelInventario[]
}

/** Lo que muestra con una familia: sus subfamilias, el filtro y la lista en su orden. */
export type InventarioDeUnaFamilia = Omit<InventarioSinFamilia, 'familia'> & {
  familia: FamiliaDelInventario
  deLaFamilia: MaterialDelInventario[]
  subsDeLaFamilia: { id: string; familiaId: string; nombre: string }[]
  /** El id de la subfamilia, `SIN_SUBFAMILIA` o `null` (toda la familia). */
  sub: string | null
  nombreSub: string | null
  enLaSub: MaterialDelInventario[]
  ver: VerInventario
  /** Primero lo que tiene saldo; lo demás después, que también se cuenta. */
  orden: MaterialDelInventario[]
}

export function elegirDelInventario(
  todos: MaterialDelInventario[],
  subfamilias: { id: string; familiaId: string; nombre: string }[],
  params: Parametros,
  /** Las fotos no se pudieron leer: nada se filtra por ellas, o la lista saldría vacía. */
  { sinFotos = false }: { sinFotos?: boolean } = {},
): InventarioSinFamilia | InventarioDeUnaFamilia {
  const q = texto(params.q).trim().slice(0, 80)
  const familias = new Map<string, FamiliaDelInventario>()
  for (const m of todos) if (m.familiaId && !familias.has(m.familiaId)) familias.set(m.familiaId, { id: m.familiaId, nombre: m.familia, almacen: m.almacen })
  const palabras = palabrasDeBusqueda(q)
  const buscados = palabras.length ? todos.filter((m) => coincideConPlural(palabras, [m.descripcion, m.codigo, m.familia, m.subfamilia, m.proveedor?.nombre ?? null])) : todos
  const familia = familias.get(texto(params.familia)) ?? null
  if (!familia) return { q, familias, familia: null, buscados }

  const deLaFamilia = buscados.filter((m) => m.familiaId === familia.id)
  const subsDeLaFamilia = subfamilias.filter((s) => s.familiaId === familia.id)
  const pedidaSub = texto(params.sub)
  const sub = pedidaSub === SIN_SUBFAMILIA || subsDeLaFamilia.some((s) => s.id === pedidaSub) ? pedidaSub : null
  const enLaSub = sub === null ? deLaFamilia : deLaFamilia.filter((m) => (sub === SIN_SUBFAMILIA ? m.subfamiliaId === null : m.subfamiliaId === sub))
  const pedido: VerInventario = esVerInventario(params.ver) ? params.ver : VER_POR_OMISION
  const ver: VerInventario = sinFotos && pideLasFotos(pedido) ? 'todo' : pedido
  const mostrados = enLaSub.filter(VER_INVENTARIO[ver].cumple)
  const orden = [...mostrados.filter((m) => m.existencia > 0), ...mostrados.filter((m) => m.existencia <= 0)]
  const nombreSub = sub === SIN_SUBFAMILIA ? 'sin subfamilia' : (subsDeLaFamilia.find((s) => s.id === sub)?.nombre ?? null)
  return { q, familias, familia, buscados, deLaFamilia, subsDeLaFamilia, sub, nombreSub, enLaSub, ver, orden }
}

/**
 * La dirección de un material dentro de su familia, donde se ajusta: con el
 * filtro que lo muestra, que sin foto no es el de siempre.
 */
export function direccionDelMaterial(ruta: string, m: Pick<MaterialDelInventario, 'familiaId' | 'codigo' | 'foto'>): string {
  const p = new URLSearchParams({ familia: m.familiaId, q: m.codigo })
  if (m.foto === null) p.set('ver', 'sin-foto')
  return `${ruta}?${p.toString()}`
}

/**
 * La dirección de lo que se ve, para el PDF y el Excel: solo lo que filtra,
 * no la vista ni el modo de clasificar.
 */
export function filtroDeLaDireccion(r: InventarioDeUnaFamilia): string {
  const p = new URLSearchParams({ familia: r.familia.id })
  if (r.sub) p.set('sub', r.sub)
  if (r.ver !== VER_POR_OMISION) p.set('ver', r.ver)
  if (r.q) p.set('q', r.q)
  return p.toString()
}

/**
 * Una huella corta de lo que la lista muestra (cada material con su saldo):
 * cambia en cuanto se guarda un ajuste, y con ella el PDF ya preparado para
 * compartir deja de valer (auditoría de funcionamiento, P0).
 */
export function huellaDeLaLista(orden: MaterialDelInventario[]): string {
  let h = 0x811c9dc5
  for (const m of orden) {
    const texto = `${m.id}:${m.existencia}:${m.libre}:${m.separado}:${m.stockMinimo ?? ''}:${m.subfamiliaId ?? ''};`
    for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193) >>> 0
  }
  return `${orden.length}-${h.toString(36)}`
}

/** «Pintura y acabados › Galones · Bajo el mínimo · con «blanco»», para el documento. */
export function queSeComparte(r: InventarioDeUnaFamilia): { familia: string; detalle: string[] } {
  const ver = VER_INVENTARIO[r.ver]
  return {
    familia: r.nombreSub ? `${r.familia.nombre} › ${r.nombreSub}` : r.familia.nombre,
    detalle: ['enElDocumento' in ver ? ver.enElDocumento : `Solo: ${ver.etiqueta.toLowerCase()}`, r.q ? `Búsqueda: «${r.q}»` : null].filter((x): x is string => x !== null),
  }
}

/**
 * El nombre del archivo: MW-Inventario-<FAMILIA>[-<SUBFAMILIA>]-<AAAA-MM-DD>,
 * en mayúsculas, sin tildes ni signos, para que viaje bien por WhatsApp o un correo.
 */
export function nombreDelArchivo(r: InventarioDeUnaFamilia, dia: string, extension: 'pdf' | 'xlsx'): string {
  const limpio = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
  const partes = [limpio(r.familia.nombre) || 'FAMILIA', r.nombreSub ? limpio(r.nombreSub) : null].filter(Boolean)
  return `MW-Inventario-${partes.join('-')}-${dia}.${extension}`
}
