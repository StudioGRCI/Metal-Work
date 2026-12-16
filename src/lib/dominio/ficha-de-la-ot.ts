/**
 * La ficha técnica de una OT emitida en el sistema (plan de las OT en el
 * sistema, entrega 1): la usan el PDF que arma el servidor y la tarjeta de la
 * OT. Aquí y no en el PDF, para que la pantalla no cargue el armador de PDF.
 */
export type SeccionDeFicha = { seccion: string; lineas: { etiqueta: string | null; detalle: string }[] }

/** La ficha que llega en filas (sección, etiqueta, detalle), junta por sección en el orden en que viene. */
export function fichaPorSeccion(lineas: { seccion: string; etiqueta: string | null; detalle: string }[]): SeccionDeFicha[] {
  const secciones: SeccionDeFicha[] = []
  for (const l of lineas) {
    const seccion = l.seccion.trim().toLocaleUpperCase('es-PE')
    const ultima = secciones[secciones.length - 1]
    const fila = { etiqueta: l.etiqueta?.trim() ? l.etiqueta.trim().toLocaleUpperCase('es-PE') : null, detalle: l.detalle.trim() }
    if (ultima && ultima.seccion === seccion) ultima.lineas.push(fila)
    else secciones.push({ seccion, lineas: [fila] })
  }
  return secciones
}
