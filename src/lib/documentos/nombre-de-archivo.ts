/** Para el nombre de un archivo: mayúsculas sin tildes, y lo que no es letra ni número, un guion. */
export function paraArchivo(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * «MW-PROVEEDOR-OC-0001.pdf»: así guarda Logística la OC y la OS, por
 * proveedor (pedido de DKS, 2026-12-10). El número pierde su «-MW» final, que
 * ya va delante; el proveedor se corta a 60 caracteres. `documento` es el
 * número o, en la OC de antes de la serie, lo que la nombra; `sufijo`, lo que
 * dice su estado («POR-APROBAR», «ANULADA»).
 */
export function archivoDelProveedor(proveedor: string, documento: string, sufijo?: string | null) {
  const quien = paraArchivo(proveedor).slice(0, 60).replace(/-+$/, '') || 'PROVEEDOR'
  const cual = paraArchivo(documento).replace(/-MW$/, '')
  return `MW-${quien}-${cual}${sufijo ? `-${paraArchivo(sufijo)}` : ''}.pdf`
}
