'use client'

import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { precioConIgv, precioSinIgv, precioValido } from '@/lib/dominio/compra-materiales'
import { precioUnitario } from '@/lib/format'

/** Lo que `Campo` le pone a su control para atarlo a la ayuda o al error. */
type Descrito = { 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' }

type Props = {
  id: string
  /** Para el formulario que se envía con sus campos; el que arma su envío a mano no lo pone. */
  name?: string
  /** El nombre del campo oculto que dice «true» si el precio trae el IGV. */
  nameConIgv?: string
  valor: string
  conIgv: boolean
  alCambiar: (valor: string) => void
  alCambiarIgv: (conIgv: boolean) => void
  /** Sin factura no hay IGV que separar: el precio es el final y no se pregunta. */
  conFactura?: boolean
  moneda?: 'PEN' | 'USD'
  etiqueta?: string
  /** De qué es el precio, para nombrar la lista «con IGV / sin IGV»: «la plancha», «el material 1». */
  de?: string
  requerido?: boolean
  disabled?: boolean
  /** La línea de la orden dice su equivalencia en su propio renglón: aquí no se repite. */
  sinEquivalencia?: boolean
  /** Lo que se dice bajo el campo cuando todavía no hay precio. */
  ayuda?: string
  /** El id del texto que habla de este precio y se pinta en otro sitio de la línea. */
  descritoPor?: string
  /** El rechazo de la orden pide volver a escribirlo. */
  porCorregir?: boolean
  className?: string
}

/** Por qué no sirve lo escrito; null si sirve o si todavía no hay nada. */
export function problemaDelPrecio(valor: string): string | null {
  const t = valor.trim()
  if (t === '' || precioValido(t)) return null
  if (t.startsWith('-')) return 'El precio no puede ser negativo.'
  if (t.includes(',')) return 'Usa punto para los decimales y no separes los miles con coma: 1250.50.'
  if (/^\d+(\.\d{1,10})?$/.test(t)) return 'El precio no puede pasar de 999 999 999.'
  return 'Escribe el precio con punto decimal y hasta diez decimales.'
}

function Control({
  id,
  name,
  nameConIgv,
  valor,
  conIgv,
  alCambiar,
  alCambiarIgv,
  conFactura = true,
  de,
  requerido,
  disabled,
  descritoPor,
  porCorregir,
  ...descrito
}: Props & Descrito) {
  return (
    <div className="flex gap-2">
      <Entrada
        id={id}
        name={name}
        // `text` y no `number`: el campo de número del navegador se come la coma sin
        // avisar («12,5» queda en 125), sus flechas no sirven con diez decimales y le
        // quitan sitio al precio. Lo escrito lo revisa `precioValido`, que dice por qué
        // no sirve; el teclado del teléfono sigue siendo el de números.
        type="text"
        inputMode="decimal"
        autoComplete="off"
        required={requerido}
        disabled={disabled}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        className="min-w-0 flex-1"
        aria-describedby={[descritoPor, descrito['aria-describedby']].filter(Boolean).join(' ') || undefined}
        aria-invalid={descrito['aria-invalid'] || porCorregir || undefined}
      />
      {conFactura && (
        <Seleccion
          aria-label={`El precio${de ? ` de ${de}`.replace(/^ de el /, ' del ') : ''} va con IGV o sin IGV`}
          value={conIgv ? 'con' : 'sin'}
          disabled={disabled}
          onChange={(e) => alCambiarIgv(e.target.value === 'con')}
          className="w-auto shrink-0"
          data-modo-del-precio
        >
          <option value="sin">Sin IGV</option>
          <option value="con">Con IGV</option>
        </Seleccion>
      )}
      {nameConIgv && <input type="hidden" name={nameConIgv} value={conFactura && conIgv ? 'true' : 'false'} />}
    </div>
  )
}

/**
 * El precio unitario de un insumo, como lo da el proveedor: con IGV o sin IGV,
 * con hasta diez decimales. El sistema saca el otro (pedido de Logística,
 * 2026-12-03): con IGV, la base guarda lo escrito y calcula el precio sin IGV;
 * nadie divide entre 1.18 a mano.
 */
export function PrecioConOSinIgv(props: Props) {
  const { valor, conIgv, conFactura = true, moneda = 'PEN', sinEquivalencia, ayuda, etiqueta = 'Precio unitario', className } = props
  const error = problemaDelPrecio(valor)
  let pie = ayuda
  if (!error && valor.trim() !== '' && !sinEquivalencia) {
    if (!conFactura) pie = 'Sin factura: es el precio final.'
    // «Equivale a…» y no «Sin IGV: …»: bajo una lista que dice «Con IGV» parecía contradecirla.
    else if (conIgv) pie = `Equivale a ${precioUnitario(precioSinIgv(valor), moneda)} sin IGV`
    else pie = `Equivale a ${precioUnitario(precioConIgv(valor), moneda)} con IGV`
  }
  return (
    <Campo etiqueta={etiqueta} htmlFor={props.id} requerido={props.requerido} ayuda={pie} ayudaEnIcono={false} error={error ?? undefined} className={className}>
      <Control {...props} />
    </Campo>
  )
}
