'use client'

import { Check } from 'lucide-react'
import { useState } from 'react'

import { marcarEnteradoDelCambio } from '@/app/(app)/avisos/cambio-de-cliente/acciones'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import type { ResultadoAccion } from '@/lib/acciones'
import { useAccion } from '@/lib/envio'

/**
 * «Enterado» del puesto de quien mira, en la franja del cambio de cliente. Ya
 * marcado, dice que su puesto está enterado. Tras tocarlo aquí, lo dice con el
 * cursor encima: el botón se va con la pantalla puesta al día y el cursor
 * caía a la página sin que nada dijera que quedó.
 */
export function MarcarEnterado({
  cambioId,
  puesto,
  yaEnterado = false,
  accion = marcarEnteradoDelCambio,
}: {
  cambioId: string
  puesto: string
  yaEnterado?: boolean
  /** Por omisión, el del cambio de cliente; el cambio de accesorios pasa el suyo. */
  accion?: (previo: unknown, datos: FormData) => Promise<ResultadoAccion>
}) {
  const [recien, setRecien] = useState(false)
  // Corrige lo que la franja muestra: «quedó» se pinta junto con la franja al día.
  const marcar = useAccion(accion, () => setRecien(true), { corrige: true })

  if (yaEnterado) {
    // «Enterado: Calidad.» y no «Calidad ya está enterado»: el puesto puede ser
    // «Supervisión de…», y la frase no concordaba.
    const texto = (
      <span className="inline-flex items-center gap-1 font-medium text-texto" data-enterado>
        <Check aria-hidden className="size-4 shrink-0 text-exito" />
        Enterado: {puesto}.
      </span>
    )
    return recien ? <AvisoEnfocado>{texto}</AvisoEnfocado> : texto
  }
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        cargando={marcar.enviando}
        data-marcar-enterado
        onClick={() => {
          const datos = new FormData()
          datos.set('cambio_id', cambioId)
          marcar.ejecutar(datos)
        }}
      >
        <Check aria-hidden className="size-4" />
        Enterado ({puesto})
      </Boton>
      {marcar.error && <p role="alert" className="basis-full text-sm text-peligro">{marcar.error}</p>}
    </>
  )
}
