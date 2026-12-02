import { Progreso } from '@/components/ui/progreso'
import type { AvanceDeManoObra } from '@/lib/datos/subcontratos'
import { nombreDeAreaSubcontrato } from '@/lib/dominio/subcontratos'
import { fecha } from '@/lib/format'

/**
 * El avance que el supervisor del área reportó de un subcontrato de mano de obra
 * en el reporte diario, para quien lo lleva (Recursos Humanos). Sin ningún
 * reporte no hay barra: un «0 %» se leería como un dato. El nombre es el del área
 * del subcontrato (Maestranza, Producción o Acabados), no siempre Producción.
 */
export function AvanceReportado({
  numero,
  estado,
  areaCodigo,
  avance,
}: {
  numero: string
  estado: string
  areaCodigo: string | null
  avance: AvanceDeManoObra | null | undefined
}) {
  const area = nombreDeAreaSubcontrato(areaCodigo)
  const terminado = estado === 'TERMINADO'
  const conReporte = Boolean(avance) && avance?.avance !== null && avance?.avance !== undefined
  return (
    <div className="mt-2 max-w-xs space-y-1" data-avance={avance?.avance ?? ''}>
      {(conReporte || terminado) && <Progreso valor={terminado ? 100 : (avance?.avance ?? null)} mostrarValor alto="sm" etiqueta={`Avance de ${numero}`} />}
      <p className="text-xs text-texto-suave">
        {terminado
          ? 'Terminado.'
          : !conReporte
            ? `Todavía nadie reportó su avance${area ? ` en ${area}` : ''}.`
            : `Lo reportó ${area ? `el área de ${area}` : 'el área'} el ${fecha(avance?.ultimo_reporte)}${(avance?.reportes ?? 0) > 1 ? `, en ${avance?.reportes} reportes` : ''}.`}
      </p>
    </div>
  )
}
