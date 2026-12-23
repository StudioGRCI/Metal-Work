import type { Vistas } from '@/types/database'

/** Estado del programa compartido por el resumen servidor y la edición cliente. */
export function programaDeEtapa(
  etapa: Pick<Vistas<'ot_tablero_etapas'>, 'estado' | 'fecha_fin_real' | 'fecha_inicio_programada' | 'fecha_fin_programada'>,
  hoy: string,
) {
  const cerrada = Boolean(etapa.fecha_fin_real) || etapa.estado === 'TERMINADA' || etapa.estado === 'OMITIDA'
  const fin = etapa.fecha_fin_programada
  const inicio = etapa.fecha_inicio_programada
  const vencida = !cerrada && fin !== null && fin < hoy
  const tocaAhora = !cerrada && !vencida && inicio !== null && inicio <= hoy
  return { vencida, tocaAhora, inicio, fin }
}

/**
 * El rechazo de `guardar_etapas_libres` cuando las etapas de la OT ya no están
 * como las tenía a la vista quien guarda (migración 20270111200000): la primera
 * línea lo dice y las demás son los cambios, uno por renglón. También el de la
 * etapa quitada que empezó entretanto: ya no se puede devolver al formulario.
 * `null` si el mensaje es de otra cosa.
 */
export function lasEtapasCambiaron(mensaje: string | null | undefined): { que: string; cambios: string[] } | null {
  if (!mensaje || !/cambiaron mientras las editabas|ya tiene avance o trabajo vinculado/.test(mensaje)) return null
  const [que, ...cambios] = mensaje.split('\n').map((linea) => linea.trim()).filter(Boolean)
  return { que, cambios }
}

type EtapaEscrita = { id: string; nombre: string; area: string; peso: number }

/**
 * Lo que la persona había puesto en el formulario y no se guardó, contra las
 * etapas como estaban al abrirlo: se le deja a la vista para repetirlo sobre las
 * de ahora sin tener que acordarse.
 */
export function loQueHabiasPuesto(alAbrir: EtapaEscrita[], escrito: EtapaEscrita[], areaPorId: (id: string) => string): string[] {
  const antes = new Map(alAbrir.map((e) => [e.id, e]))
  const quedan = new Set(escrito.map((e) => e.id))
  const lineas: string[] = []
  for (const e of escrito) {
    const nombre = e.nombre.trim()
    const era = antes.get(e.id)
    if (!era) {
      const partes = [nombre ? `«${nombre}»` : 'una etapa sin nombre', areaPorId(e.area), e.peso ? `${e.peso} %` : '']
      lineas.push(`Agregabas ${partes.filter(Boolean).join(', ')}.`)
      continue
    }
    const partes = [
      nombre !== era.nombre.trim() ? `nombre «${nombre}»` : '',
      e.area !== era.area ? `área ${areaPorId(e.area) || 'sin elegir'}` : '',
      Number(e.peso) !== Number(era.peso) ? `peso ${e.peso} %` : '',
    ].filter(Boolean)
    if (partes.length > 0) lineas.push(`En «${era.nombre}» ponías ${partes.join(', ')}.`)
  }
  for (const era of alAbrir) if (!quedan.has(era.id)) lineas.push(`Quitabas «${era.nombre}».`)
  const orden = (lista: EtapaEscrita[], estan: (id: string) => boolean) => lista.filter((e) => estan(e.id)).map((e) => e.id).join()
  if (orden(alAbrir, (id) => quedan.has(id)) !== orden(escrito, (id) => antes.has(id))) lineas.push('Cambiabas el orden.')
  return lineas
}
