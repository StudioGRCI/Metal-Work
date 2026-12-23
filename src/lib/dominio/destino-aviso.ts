/**
 * Las pantallas cuyas filas llevan un prefijo en su id: el aviso de una OC trae
 * el id de la OC, y su fila es `oc-<id>` (Órdenes de compra, Mis órdenes de
 * compra). Sin el prefijo, el aviso abría la lista sin llegar a su fila. Las
 * demás listas dicen de qué documento es cada fila con `data-fila-de`, y las
 * encuentra `IrALaTarjetaDelAviso`.
 */
const PREFIJO_DE_LA_FILA: Record<string, string> = {
  '/compras/ordenes': 'oc-',
  '/compras/mi-area': 'oc-',
  '/compras/servicios': 'os-',
  '/requerimientos/atencion': 'rq-',
  '/rrhh/recibos-por-honorarios': 'rxh-',
}

/** `/compras` solo redirige a Órdenes de compra, y en esa vuelta se perdía el `#` de la orden. */
const RUTA_DE_VERDAD: Record<string, string> = { '/compras': '/compras/ordenes' }

/** Los avisos solo navegan a pantallas internas, nunca a una URL externa. */
export function destinoAviso(ruta: string | null, origen: string | null): string | null {
  if (!ruta || !ruta.startsWith('/') || ruta.startsWith('//')) return null
  // El código interno puede llevar un espacio («OT 2921-2026») y el aviso lo
  // guardó tal cual: rechazado con lo demás, tocarlo no abría nada.
  const limpia = ruta.replaceAll(' ', '%20')
  if (/[\\\u0000-\u0020]/.test(limpia)) return null
  const destino = RUTA_DE_VERDAD[limpia] ?? limpia
  if (!origen || destino.includes('#')) return destino
  const id = encodeURIComponent(origen)
  // El área tiene su lista entera en una página: el aviso abre ese requerimiento
  // solo, como ya hacen los que traen `?rq=`.
  if (destino === '/requerimientos') return `/requerimientos?rq=${id}`
  return `${destino}#${PREFIJO_DE_LA_FILA[destino.split('?')[0]] ?? ''}${id}`
}
