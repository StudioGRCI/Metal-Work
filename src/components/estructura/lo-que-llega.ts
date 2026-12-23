'use client'

import { useEffect, useState } from 'react'

/**
 * Lo que el servidor manda después de la pantalla: el layout lo empieza a leer
 * y no lo espera, así que el menú y la página salen sin que nada del marco los
 * detenga (supervisión del 2026-12-23).
 *
 * Se lee con un efecto y no con `use` ni `Suspense`: suspender el menú lo
 * quitaría y lo volvería a poner al llegar —se pierden el cursor, el clic y lo
 * bajado de la lista—, y con `use` una navegación esperaría a que llegue. Al
 * ponerse la pantalla al día queda a la vista lo de antes hasta que llega lo
 * nuevo, en vez de volver a «contando» en cada envío.
 *
 * `null` es «no se pudo leer», también si la respuesta se corta a la mitad.
 */
export function useLoQueLlega<T>(promesa: Promise<T | null>) {
  const [leido, setLeido] = useState<{ de: Promise<T | null>; valor: T | null } | null>(null)

  useEffect(() => {
    let vigente = true
    const dejar = (valor: T | null) => {
      if (vigente) setLeido({ de: promesa, valor })
    }
    promesa.then(dejar, () => dejar(null))
    return () => {
      vigente = false
    }
  }, [promesa])

  return {
    valor: leido?.valor ?? null,
    /** Todavía no llegó nada, ni una vez. */
    primeraVez: leido === null,
    /** Lo último que se pidió no ha llegado: lo que se ve puede ser de antes. */
    llegando: leido?.de !== promesa,
    fallo: leido !== null && leido.valor === null,
  }
}
