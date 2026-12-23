'use client'

import { useState } from 'react'

import { Campo, Entrada } from '@/components/ui/campos'
import { diasDesde, fechaLimitePasada } from '@/lib/dominio/tramites'

/**
 * La fecha límite de un trámite, al registrarlo y al actualizarlo. Una fecha que
 * ya pasó entra: el documento vencido también se renueva (migración
 * 20261230700000). Se dice en el acto cómo queda, para que no parezca un error, y
 * hace cuántos días fue, para que se vea un año mal tecleado.
 */
export function FechaLimite({ id, hoy, inicial = '', error }: { id: string; hoy: string; inicial?: string; error?: string }) {
  const [valor, setValor] = useState(inicial)
  // El rechazo habla de la fecha que se envió: al cambiarla se va, y vuelve con el rechazo siguiente.
  const [errorVisto, setErrorVisto] = useState(error)
  const [corregida, setCorregida] = useState(false)
  if (error !== errorVisto) {
    setErrorVisto(error)
    setCorregida(false)
  }
  const rechazo = corregida ? undefined : error
  // Con el rechazo a la vista no se dice cómo queda: no quedó. La fecha que el
  // trámite ya tenía (la de una renovación) se admite aunque sea de hace más de diez años.
  const pasada = !rechazo && (fechaLimitePasada(valor, hoy) || (valor !== '' && valor === inicial && valor < hoy))
  const dias = pasada ? diasDesde(valor, hoy) : 0
  return (
    <div className="space-y-1">
      <Campo
        etiqueta="Fecha límite"
        htmlFor={id}
        ayuda="Hasta cuándo debe quedar: pasada esa fecha, sale como vencido. Si renuevas un documento, el día en que vence o venció."
        ayudaEnIcono={false}
        error={rechazo}
      >
        <Entrada
          id={id}
          name="fecha_limite"
          type="date"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value)
            setCorregida(true)
          }}
          // Al volver al campo, el lector dice también que ese día ya pasó.
          aria-describedby={pasada ? `${id}-ya-paso` : undefined}
          className="tabular"
        />
      </Campo>
      {/* Montada siempre: la que nace con su texto no la oye el lector. */}
      <p id={`${id}-ya-paso`} role="status" className={pasada ? 'tabular text-xs text-aviso' : 'sr-only'} data-ya-vencio>
        {pasada && `Ese día pasó hace ${dias} ${dias === 1 ? 'día' : 'días'}: el trámite sale vencido hasta que lo cierres con su documento.`}
      </p>
    </div>
  )
}
