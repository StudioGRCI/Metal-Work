'use client'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { registrarTipoDeCambio } from './acciones'

/** El rechazo que se arregla en la venta: ahí va el cursor. */
const DE_LA_VENTA = /cambio de venta/

/**
 * `elegido` es el día que se tocó en «Días que esperan su cambio»: su fecha va
 * fija —la tarjeta lo nombra, y con otra se guardaba un día distinto del que
 * dice— y el cursor, en la compra. Sin él sale el de hoy, con la fecha abierta
 * para registrar o corregir cualquier día.
 */
export function FormularioTipoDeCambio({ hoy, elegido }: { hoy: string; elegido: string | null }) {
  // Si el rechazo vuelve con la persona ya en otra pantalla, lo dice arriba (`decirElRechazoSiSeFue`).
  const { alEnviar, enviando, error, resultado } = useEnvio(registrarTipoDeCambio, undefined, {
    siSeVa: { que: 'el tipo de cambio', enlace: 'Volver al tipo de cambio' },
  })
  const entro = resultado?.ok ? (resultado.mensaje ?? null) : null
  const enLaVenta = error !== null && DE_LA_VENTA.test(error)
  // Al volver, el cursor va al campo que lo causó o al aviso; si entró, al día
  // que sigue. A quien ya tocó otra cosa mientras se guardaba no se le mueve.
  useCursorAlRechazo(enviando, error ?? entro, () => {
    if (error) return document.getElementById(enLaVenta ? 'tc-venta' : 'tc-error')
    if (document.activeElement !== document.body) return null
    return document.querySelector<HTMLElement>('[data-registrar-siguiente]') ?? document.getElementById('tc-entro')
  })
  return (
    <form onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end">
      {elegido ? (
        <Campo etiqueta="Fecha" htmlFor="tc-fecha">
          <input type="hidden" name="fecha" value={elegido} />
          <Entrada id="tc-fecha" value={fecha(elegido)} readOnly className="tabular bg-superficie-2" />
        </Campo>
      ) : (
        <Campo etiqueta="Fecha" htmlFor="tc-fecha" requerido>
          <Entrada id="tc-fecha" type="date" name="fecha" defaultValue={hoy} max={hoy} required />
        </Campo>
      )}
      {/* «Soles por dólar» va en la etiqueta: como ayuda debajo, bajaba la fila y los cinco controles no quedaban parejos. */}
      <Campo etiqueta="Compra, en soles por dólar" htmlFor="tc-compra" requerido>
        <Entrada id="tc-compra" name="compra" type="number" inputMode="decimal" min="0.0001" step="0.0001" placeholder="3.745" autoFocus={elegido !== null} required />
      </Campo>
      <Campo etiqueta="Venta, en soles por dólar" htmlFor="tc-venta" requerido>
        <Entrada
          id="tc-venta"
          name="venta"
          type="number"
          inputMode="decimal"
          min="0.0001"
          step="0.0001"
          placeholder="3.752"
          aria-invalid={enLaVenta || undefined}
          aria-describedby={enLaVenta ? 'tc-error' : undefined}
          required
        />
      </Campo>
      <Campo etiqueta="Fuente" htmlFor="tc-fuente">
        <Seleccion id="tc-fuente" name="fuente" defaultValue="SUNAT">
          <option value="SUNAT">SUNAT</option>
          <option value="SBS">SBS</option>
          <option value="BANCO">Banco</option>
          <option value="OTRO">Otra</option>
        </Seleccion>
      </Campo>
      <Boton type="submit" cargando={enviando}>
        Guardar cambio
      </Boton>
      {error && (
        // En su renglón y no bajo la venta: ahí subía ese campo y los cinco controles no quedaban parejos.
        <p id="tc-error" role="alert" tabIndex={-1} className="text-sm text-peligro outline-none sm:col-span-2 lg:col-span-5">
          {error}
        </p>
      )}
      {/* Siempre puesto: el que nace ya con su texto no se anuncia. */}
      <p id="tc-entro" role="status" tabIndex={-1} className={entro ? 'text-sm text-exito outline-none sm:col-span-2 lg:col-span-5' : 'sr-only'}>
        {entro}
      </p>
    </form>
  )
}
