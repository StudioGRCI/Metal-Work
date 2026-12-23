import type { Tablas } from '@/types/database'

/**
 * Estado del programa compartido por el resumen servidor y la edición cliente.
 * Con `hoy` en `null` nada vence ni toca ahora: la OT ya se cerró, o sus etapas
 * son de antes de su código interno y ya no las mueve nadie.
 */
export function programaDeEtapa(
  etapa: Pick<Tablas<'ot_etapas'>, 'estado' | 'fecha_fin_real' | 'fecha_inicio_programada' | 'fecha_fin_programada'>,
  hoy: string | null,
) {
  const cerrada = Boolean(etapa.fecha_fin_real) || etapa.estado === 'TERMINADA' || etapa.estado === 'OMITIDA'
  const fin = etapa.fecha_fin_programada
  const inicio = etapa.fecha_inicio_programada
  const vencida = hoy !== null && !cerrada && fin !== null && fin < hoy
  const tocaAhora = hoy !== null && !cerrada && !vencida && inicio !== null && inicio <= hoy
  return { vencida, tocaAhora, inicio, fin }
}
