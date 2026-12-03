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
  className?: string
}

/** Por qué no sirve lo escrito; null si sirve o si todavía no hay nada. */
export function problemaDelPrecio(valor: string): string | null {
  if (valor.trim() === '' || precioValido(valor)) return null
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
  ...descrito
}: Props & Descrito) {
  return (
    <div className="flex gap-2">
      <Entrada
        id={id}
        name={name}
        type="number"
        inputMode="decimal"
        min={0}
        // `any`: el precio lleva hasta diez decimales y eso lo revisa `precioValido`,
        // no el paso del navegador, que con tantos decimales se equivoca.
        step="any"
        required={requerido}
        disabled={disabled}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        className="min-w-0 flex-1"
        aria-describedby={descrito['aria-describedby']}
        aria-invalid={descrito['aria-invalid']}
      />
      {conFactura && (
        <Seleccion
          aria-label={`El precio${de ? ` de ${de}` : ''} va con IGV o sin IGV`}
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
    else if (conIgv) pie = `Sin IGV: ${precioUnitario(precioSinIgv(valor), moneda)}`
    else pie = `Con IGV: ${precioUnitario(precioConIgv(valor), moneda)}`
  }
  return (
    <Campo etiqueta={etiqueta} htmlFor={props.id} requerido={props.requerido} ayuda={pie} ayudaEnIcono={false} error={error ?? undefined} className={className}>
      <Control {...props} />
    </Campo>
  )
}
