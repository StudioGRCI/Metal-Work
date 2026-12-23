'use client'

import { useState, type ComponentProps } from 'react'

import { Entrada } from '@/components/ui/campos'

/**
 * El importe que propone una ventana de pago: el saldo. Si se abrió antes de
 * que la pantalla se pusiera al día, el saldo nuevo cambia el propuesto, pero
 * no lo que la persona ya escribió: con `key={saldo}` el refresco tardío lo
 * borraba y un pago a cuenta salía por el saldo entero (decimoquinta pasada).
 * `alEscribir` le dice a la ventana lo escrito, o `null` si es lo propuesto: así
 * lo propuesto que cambia con el refresco también cambia para ella.
 *
 * Lo enviado cuenta como escrito (`fijo`), aunque sea lo propuesto: es lo que
 * dice el voucher. Si la base lo rechaza porque la deuda cambió, el importe
 * pasaba solo al saldo nuevo y el segundo toque registraba más de lo que se pagó
 * (auditoría del 2026-12-23).
 */
export function ImportePropuesto({
  saldo,
  alEscribir,
  fijo = false,
  ...props
}: { saldo: number; alEscribir?: (escrito: string | null) => void; /** Ya se envió: no sigue al saldo. */ fijo?: boolean } & Omit<ComponentProps<typeof Entrada>, 'value' | 'defaultValue' | 'onChange'>) {
  const propuesto = saldo > 0 ? saldo.toFixed(2) : ''
  const [monto, setMonto] = useState(propuesto)
  const [visto, setVisto] = useState(propuesto)
  if (visto !== propuesto) {
    setVisto(propuesto)
    if (monto === visto && !fijo) setMonto(propuesto)
  }
  return (
    <Entrada
      {...props}
      value={monto}
      onChange={(e) => {
        setMonto(e.target.value)
        alEscribir?.(e.target.value === propuesto ? null : e.target.value)
      }}
    />
  )
}
