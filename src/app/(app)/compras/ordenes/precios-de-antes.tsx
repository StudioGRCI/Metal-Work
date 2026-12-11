import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { cambioDelPrecio, insigniaDePrecios, masBaratoConOtro, resumenDePrecios, type PrecioDeAntes } from '@/lib/dominio/variacion-de-precio'
import { fecha, porcentaje, precioUnitario } from '@/lib/format'
import { cn } from '@/lib/utils'

function divisa(codigo: string) {
  return codigo === 'USD' ? 'USD' : 'PEN'
}

/** La insignia de la fila: si algún insumo costó más o menos que la última vez. */
export function InsigniaDePrecios({ precios }: { precios: PrecioDeAntes[] | undefined }) {
  const insignia = precios ? insigniaDePrecios(resumenDePrecios(precios)) : null
  if (!insignia) return null
  return <Insignia tono={insignia.tono}>{insignia.etiqueta}</Insignia>
}

/**
 * Cada insumo de la OC contra su última compra (pedido 28 de Administración):
 * plegado bajo la fila, porque se consulta para decidir, no se trabaja con él.
 * `null`: no se pudo leer, y lo dice.
 */
export function PreciosDeAntes({ precios, className }: { precios: PrecioDeAntes[] | null | undefined; className?: string }) {
  if (precios === null) {
    return <p className={cn('text-xs text-texto-suave', className)}>No se pudo comparar el precio con las compras de antes.</p>
  }
  // Sin ninguna compra de antes con qué comparar no se pinta: en casi todas las
  // filas decía solo «no hay con qué comparar» (auditoría de diseño).
  if (!precios || !precios.some((p) => p.mismo || p.otro)) return null
  return (
    <Pliegue titulo="Precio frente a las compras de antes" className={className} data-precios-de-antes="">
      <ul className="space-y-2 text-xs">
        {precios.map((p, i) => {
          const { cambio, pct, contra } = cambioDelPrecio(p)
          const ref = contra === 'mismo' ? p.mismo : p.otro
          const d = divisa(p.moneda)
          return (
            <li key={`${p.descripcion}-${i}`} className="space-y-1" data-precio-cambio={cambio}>
              <p className="text-texto">
                <span className="font-medium">{p.descripcion}</span>
                <span className="tabular whitespace-nowrap"> · {precioUnitario(p.precio, d)}{p.unidad ? ` por ${p.unidad}` : ''}</span>
              </p>
              {ref ? (
                <p className="text-texto-suave">
                  <span className={cn('font-medium', cambio === 'sube' ? 'text-aviso' : cambio === 'baja' ? 'text-exito' : 'text-texto-suave')}>
                    {cambio === 'sube' ? 'Subió' : cambio === 'baja' ? 'Bajó' : 'Igual'}
                    {pct !== null && cambio !== 'igual' ? ` ${porcentaje(Math.abs(pct) * 100, 1)}` : ''}
                  </span>{' '}
                  frente a <span className="tabular whitespace-nowrap">{precioUnitario(ref.precio, d)}</span>{' '}
                  {contra === 'mismo' ? 'al mismo proveedor' : `a ${p.otro?.proveedor || 'otro proveedor'}`} en la {ref.oc} ({fecha(ref.en)})
                </p>
              ) : (
                <p className="text-texto-suave">Primera vez que se compra en {p.moneda === 'USD' ? 'dólares' : 'soles'}: no hay con qué comparar.</p>
              )}
              {contra === 'mismo' && p.otro && (
                <p className={masBaratoConOtro(p) ? 'text-aviso' : 'text-texto-suave'}>
                  {masBaratoConOtro(p) ? 'Más barato con otro proveedor: ' : 'Con otro proveedor: '}
                  <span className="tabular whitespace-nowrap">{precioUnitario(p.otro.precio, d)}</span> a {p.otro.proveedor || 'otro proveedor'} en la{' '}
                  {p.otro.oc} ({fecha(p.otro.en)})
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </Pliegue>
  )
}
