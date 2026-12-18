'use client'

import { Check } from 'lucide-react'

import { marcarEnteradoDelCambio } from '@/app/(app)/avisos/cambio-de-cliente/acciones'
import { Boton } from '@/components/ui/boton'
import { useAccion } from '@/lib/envio'

/** «Enterado» del puesto de quien mira, en la franja del cambio de cliente. */
export function MarcarEnterado({ cambioId, puesto }: { cambioId: string; puesto: string }) {
  const marcar = useAccion(marcarEnteradoDelCambio)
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
