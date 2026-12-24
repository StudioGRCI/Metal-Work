'use client'

import { useState } from 'react'

import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { calcularDetraccion, NO_SUJETA, type DetraccionDeServicio, type TipoDetraccion } from '@/lib/dominio/detraccion'
import { moneda } from '@/lib/format'

/**
 * Si el servicio lleva detracción y de qué tipo según SUNAT, o por qué no la
 * lleva. Muestra lo que se depositaría con el monto escrito; la cifra que vale
 * la calcula la base al guardar.
 */
export function SelectorDetraccion({
  id,
  tipos,
  inicial = '',
  motivoInicial = '',
  montoSinIgvPen,
  enDolares,
  nota,
}: {
  id: string
  tipos: TipoDetraccion[]
  inicial?: string
  motivoInicial?: string
  /** El monto sin IGV en soles; vacío si todavía no se escribe o si es en dólares sin cambio. */
  montoSinIgvPen: number | null
  enDolares: boolean
  /** Al corregir: qué pasa si se deja el mismo tipo. Va aquí y no arriba: sin IGV se va con el selector. */
  nota?: string
}) {
  const [elegido, setElegido] = useState(inicial)
  const tipo = tipos.find((t) => t.codigo === elegido) ?? null
  const calculo = tipo ? calcularDetraccion(montoSinIgvPen, tipo.porcentaje, tipo.monto_minimo) : null

  return (
    <div className="space-y-3">
      <Campo
        etiqueta="Detracción (SUNAT)"
        htmlFor={id}
        requerido
        ayuda={tipo ? tipo.ejemplos : 'El tipo de servicio decide el porcentaje. Si dudas, Contabilidad lo corrige después.'}
      >
        <Seleccion id={id} name="detraccion" required value={elegido} onChange={(e) => setElegido(e.target.value)}>
          <option value="" disabled>
            Elige el tipo de servicio…
          </option>
          {tipos.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.codigo} · {t.descripcion} — {t.porcentaje} %
            </option>
          ))}
          <option value={NO_SUJETA}>No está sujeta a detracción</option>
        </Seleccion>
      </Campo>
      {elegido === NO_SUJETA && <MotivoNoSujeta id={id} inicial={motivoInicial} />}
      {tipo && (
        <p className="text-xs text-texto-suave" data-detraccion>
          {calculo === null
            ? enDolares
              ? `Se calcula en soles con el tipo de cambio del día: ${tipo.porcentaje} % del total con IGV, si pasa de ${moneda(tipo.monto_minimo)}.`
              : `Escribe el monto para ver la detracción: ${tipo.porcentaje} % del total con IGV, si pasa de ${moneda(tipo.monto_minimo)}.`
            : calculo.monto === null
              ? `Con IGV suma ${moneda(calculo.total)}: no pasa de ${moneda(tipo.monto_minimo)}, así que no se deposita detracción.`
              : `Con IGV suma ${moneda(calculo.total)}: se depositan ${moneda(calculo.monto)} (${tipo.porcentaje} %) en la cuenta de detracciones del proveedor en el Banco de la Nación.`}
        </p>
      )}
      {nota && <p className="text-xs text-texto-suave">{nota}</p>}
    </div>
  )
}

function MotivoNoSujeta({ id, inicial }: { id: string; inicial: string }) {
  return (
    <Campo etiqueta="Por qué no está sujeta" htmlFor={`${id}-motivo`} requerido>
      <Entrada
        id={`${id}-motivo`}
        name="motivo_detraccion"
        required
        minLength={5}
        maxLength={200}
        defaultValue={inicial}
        placeholder="Por ejemplo: SUNAT no le pone detracción a este servicio."
      />
    </Campo>
  )
}

/**
 * Por qué ya no se cambia el tipo de detracción, y quién hace qué si está mal.
 * `tampocoElIgv`: a Logística, que venía a quitarle el IGV y no ve la casilla.
 */
export function porQueNoCambia(pagada: boolean, tampocoElIgv = false): string {
  const que = tampocoElIgv ? 'el tipo ya no se cambia ni se le quita el IGV' : 'el tipo ya no se cambia'
  return pagada
    ? `Tesorería ya pagó la orden: ${que}. Si está mal, Tesorería anula primero sus pagos y después se corrige aquí.`
    : `Tesorería ya depositó la detracción: ${que}. Si está mal, Tesorería anula primero ese depósito y después se corrige aquí.`
}

/**
 * La detracción que ya no cambia: Tesorería la depositó, o pagó la orden, y con
 * otro tipo el saldo del proveedor volvería a pedir lo ya depositado (migración
 * 20270104100000). Dice cuál es y cómo se corrige si está mal; de la «no sujeta»
 * se sigue corrigiendo el porqué.
 */
export function DetraccionFija({
  id,
  detraccion: d,
  pagada,
  tampocoElIgv,
  sinPorque,
}: {
  id: string
  detraccion: DetraccionDeServicio
  pagada: boolean
  tampocoElIgv: boolean
  /** La ventana que solo explica ya lo lleva arriba, donde el lector de pantalla lo lee al abrirla. */
  sinPorque: boolean
}) {
  return (
    <div className="space-y-3" data-detraccion-fija>
      <div className="space-y-1">
        <p className="text-sm font-medium text-texto">Detracción (SUNAT)</p>
        <p className="text-sm text-texto">
          {d.afecta === null
            ? 'Sin definir'
            : d.afecta
              ? `${[d.codigo, d.descripcion].filter(Boolean).join(' · ')} — ${d.porcentaje} %`
              : 'No está sujeta a detracción'}
        </p>
        {!sinPorque && <p className="text-xs text-texto-suave">{porQueNoCambia(pagada, tampocoElIgv)}</p>}
      </div>
      {d.afecta === false && (
        <>
          <input type="hidden" name="detraccion" value={NO_SUJETA} />
          <MotivoNoSujeta id={id} inicial={d.motivo ?? ''} />
        </>
      )}
    </div>
  )
}
