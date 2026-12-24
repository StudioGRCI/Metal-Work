'use client'

import { useEffect, useState } from 'react'

/**
 * Cuánto se espera antes de decir que no se pudo. El servidor contesta antes de
 * eso, aunque sea que no pudo contar (`PREGUNTAR_HASTA_MS` más lo que tarde su
 * última consulta); pasado, la respuesta se cortó en el camino —el teléfono se
 * quedó sin señal— y React no lo dice: la promesa queda sin contestar.
 */
export const SE_ESPERA_MS = 30_000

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
 * `null` es «no se pudo leer», también si pasó `SE_ESPERA_MS` sin que llegue:
 * antes se quedaba «contando» para siempre. Si llega después, vale.
 */
export function useLoQueLlega<T>(promesa: Promise<T | null>) {
  const [leido, setLeido] = useState<{ de: Promise<T | null>; valor: T | null } | null>(null)

  useEffect(() => {
    let vigente = true
    const dejar = (valor: T | null) => {
      if (vigente) setLeido({ de: promesa, valor })
    }
    const seCorto = setTimeout(() => dejar(null), SE_ESPERA_MS)
    const llego = (valor: T | null) => {
      clearTimeout(seCorto)
      dejar(valor)
    }
    promesa.then(llego, () => llego(null))
    return () => {
      vigente = false
      clearTimeout(seCorto)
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
