/**
 * Las pantallas cuyas filas llevan un prefijo en su id: el aviso de una OC trae
 * el id de la OC, y su fila es `oc-<id>` (Órdenes de compra, Mis órdenes de
 * compra). Sin el prefijo, el aviso abría la lista sin llegar a su fila.
 */
const PREFIJO_DE_LA_FILA: Record<string, string> = {
  '/compras/ordenes': 'oc-',
  '/compras/mi-area': 'oc-',
}

/** Los avisos solo navegan a pantallas internas, nunca a una URL externa. */
export function destinoAviso(ruta: string | null, origen: string | null): string | null {
  if (!ruta || !ruta.startsWith('/') || ruta.startsWith('//') || /[\\\u0000-\u0020]/.test(ruta)) return null
  if (!origen || ruta.includes('#')) return ruta
  const prefijo = PREFIJO_DE_LA_FILA[ruta.split('?')[0]] ?? ''
  return `${ruta}#${prefijo}${encodeURIComponent(origen)}`
}
