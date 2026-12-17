'use client'

import { useId } from 'react'
import { Info } from 'lucide-react'

import { Campo, Entrada } from '@/components/ui/campos'
import { CAMPO_MOTIVO_PARA_SEGUIR, LARGO_DEL_MOTIVO } from '@/lib/dominio/seguir-sin-esperar'

/**
 * Seguir sin esperar a otra área (entrega 3 del plan de áreas conectadas pero
 * independientes). Va dentro del formulario, junto al botón que registra: dice
 * qué falta y a quién le toca, y pide el motivo corto con que se sigue. Sin
 * ventanas flotantes: lo decidió DKS en el plan.
 *
 * El motivo viaja en `motivo_para_seguir` y la acción lo anota antes de
 * registrar (`seguirSinEsperar`); el área que falta recibe el aviso.
 */
export function MotivoParaSeguir({
  falta,
  espera,
  luego,
  error,
  ejemplo = 'Ej.: el proveedor dejó la compra en el almacén',
}: {
  /** Lo que falta, dicho como hecho: «Logística todavía no marcó la entrega a Almacén.» */
  falta: string
  /** El área que no dio su paso: «Logística». */
  espera: string
  /** Lo que pasa al seguir: «Logística recibe el aviso para revisarla.» */
  luego: string
  /** El rechazo del motivo, si fue del motivo. */
  error?: string
  /** Un motivo de ejemplo del caso, en el campo vacío. */
  ejemplo?: string
}) {
  const id = useId()
  return (
    <div className="space-y-3 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave p-3" data-seguir-sin-esperar>
      <p className="flex items-start gap-2 text-sm text-texto">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-aviso" />
        <span>
          <span className="font-medium">{falta}</span> Puedes seguir sin esperar: {luego}
        </span>
      </p>
      <Campo
        etiqueta={`Por qué sigues sin esperar a ${espera}`}
        htmlFor={id}
        requerido
        error={error}
        ayuda="En una línea. Queda anotado con tu nombre y lo lee el área que falta."
      >
        <Entrada
          id={id}
          name={CAMPO_MOTIVO_PARA_SEGUIR}
          required
          minLength={LARGO_DEL_MOTIVO.minimo}
          maxLength={LARGO_DEL_MOTIVO.maximo}
          autoComplete="off"
          placeholder={ejemplo}
        />
      </Campo>
    </div>
  )
}
