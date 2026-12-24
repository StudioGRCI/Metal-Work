import type { NoLlego } from '@/lib/datos/compras-incompletas'
import { cantidad, fecha } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Lo que Logística dijo que el proveedor ya no trae de una OC, con su motivo:
 * en Órdenes de compra y en el Control de compras de Almacén, que tiene que
 * saber por qué no lo espera si llega de todas formas.
 */
export function YaNoLlegan({ noLlego, className }: { noLlego: readonly NoLlego[] | undefined; className?: string }) {
  if (!noLlego || noLlego.length === 0) return null
  return (
    <ul className={cn('space-y-0.5 text-xs text-texto-suave', className)} data-no-llega>
      {noLlego.map((n) => (
        <li key={n.linea} className="break-words">
          <span className="font-medium text-texto">
            Ya no {n.cantidad === 1 ? 'llega' : 'llegan'} {cantidad(n.cantidad)}
            {n.unidad && ` ${n.unidad}`} de {n.material}:
          </span>{' '}
          {n.motivo} · {n.por ?? 'Logística'}, {fecha(n.en)}
        </li>
      ))}
    </ul>
  )
}
