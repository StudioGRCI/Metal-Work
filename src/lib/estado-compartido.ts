import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'

/**
 * Un estado que comparten los componentes montados con la misma `clave`. La
 * orden pinta cada actividad dos veces —la tarjeta del teléfono y la fila del
 * monitor, una oculta con CSS— y cada «Reportar día» llevaba el suyo: al girar
 * el teléfono, el que quedaba a la vista no sabía del envío que seguía en
 * camino, dejaba mandar otro, y el desenlace y el aviso verde salían en el
 * oculto (crítica de la vigesimoctava pasada).
 *
 * Sin `clave` es de este componente, como `useState`. Lo de una clave que ya no
 * monta nadie se olvida (salvo que otro la monte en la misma pintada), y lo que
 * llega después (un envío que contesta con la pantalla ya cerrada) no se
 * guarda. `inicial` es un valor que no cambia de una pintada a otra (`null`,
 * `false`, un texto): React compara lo que devuelve.
 *
 * Con `guardar`, lo de la clave se queda aunque nadie la monte, hasta que se
 * cambie o se recargue la pestaña. Es lo de un envío que tiene que decirse
 * cuando su botón vuelva (`useEnvioDeLaVentana`, el PDF de la orden): «Nueva
 * tarea», una búsqueda, las pastillas de estado o una pestaña de la orden
 * desmontaban el botón, y lo que contestaba no se decía en ningún lado (diseño
 * H1 y X2 de la trigesimoquinta pasada). Olvidarlo «cuando ya se vio» no
 * alcanza: la búsqueda que esperaba al envío se aplica en la misma pintada que
 * su desenlace, y la tarjeta se iba con él.
 */
const valores = new Map<string, unknown>()
const montados = new Map<string, number>()
const oyentes = new Map<string, Set<() => void>>()

function oir(llave: string, avisar: () => void) {
  const suyos = oyentes.get(llave) ?? new Set()
  oyentes.set(llave, suyos)
  suyos.add(avisar)
  return () => {
    suyos.delete(avisar)
    if (suyos.size === 0) oyentes.delete(llave)
  }
}

export function useEstadoCompartido<T>(
  clave: string | null | undefined,
  inicial: T,
  { guardar = false }: { guardar?: boolean } = {},
): [T, (valor: T) => void] {
  const propia = useId()
  const llave = clave ?? `propio${propia}`
  const valor = useSyncExternalStore(
    (avisar) => oir(llave, avisar),
    () => (valores.has(llave) ? (valores.get(llave) as T) : inicial),
    () => inicial,
  )
  useEffect(() => {
    montados.set(llave, (montados.get(llave) ?? 0) + 1)
    return () => {
      const quedan = (montados.get(llave) ?? 1) - 1
      if (quedan > 0) return void montados.set(llave, quedan)
      montados.delete(llave)
      if (guardar) return
      // Si en la misma pintada otro componente monta con la clave (el «Reportar
      // día» de hoy que se vuelve «Otro día»), se queda con el valor.
      queueMicrotask(() => {
        if (!montados.has(llave)) valores.delete(llave)
      })
    }
  }, [llave, guardar])
  // La misma entre pintadas: un efecto que la usa no se vuelve a correr por ella.
  const poner = useCallback(
    (nuevo: T) => {
      if (!montados.has(llave) && !guardar) return
      valores.set(llave, nuevo)
      for (const avisar of oyentes.get(llave) ?? []) avisar()
    },
    [llave, guardar],
  )
  return [valor, poner]
}

/**
 * De estas claves, las que tienen algo que decir. El encabezado de Pago de
 * tributos mira todas las órdenes que no tienen su botón en la pestaña que se
 * ve y pinta solo las que hacen falta: una región por orden, vacía, era un
 * renglón invisible por cada una.
 */
export function useClavesConAlgo(claves: readonly string[]): string[] {
  const juntas = claves.join('\n')
  const conAlgo = useSyncExternalStore(
    useCallback(
      (avisar: () => void) => {
        const dejar = juntas.split('\n').map((clave) => oir(clave, avisar))
        return () => dejar.forEach((d) => d())
      },
      [juntas],
    ),
    () => juntas.split('\n').filter((clave) => valores.get(clave)).join('\n'),
    () => '',
  )
  return useMemo(() => (conAlgo ? conAlgo.split('\n') : []), [conAlgo])
}

/** Olvida lo de una clave con `guardar`: ya se leyó, o dejó de ser cierto. */
export function olvidarLoGuardado(clave: string) {
  if (!valores.delete(clave)) return
  for (const avisar of oyentes.get(clave) ?? []) avisar()
}

// Lo que alguna ventana de la pantalla que se ve ya dice de su envío, por su clave, y cuántos lo dicen.
const seDicen = new Map<string, number>()
const alCambiarLoQueSeDice = new Set<() => void>()

function contarQuienLoDice(clave: string, cuantos: 1 | -1) {
  const quedan = (seDicen.get(clave) ?? 0) + cuantos
  if (quedan > 0) seDicen.set(clave, quedan)
  else seDicen.delete(clave)
  for (const avisar of alCambiarLoQueSeDice) avisar()
}

/**
 * Mientras `dice`, la pantalla ya dice cómo terminó el envío de `clave`: junto al
 * botón de su ventana, o en el encabezado. La línea de arriba (`IdaQueNoSalio`)
 * calla por él. Antes de pintar: al volver, la línea asomaba un instante.
 */
export function useDecirEnLaPantalla(clave: string, dice: boolean) {
  useLayoutEffect(() => {
    if (!dice) return
    contarQuienLoDice(clave, 1)
    return () => contarQuienLoDice(clave, -1)
  }, [clave, dice])
}

/** Lo mismo ahora, para un efecto: el que corre al cambiar de pantalla se pintó con lo que decía la que ya se desmontó. */
export const seDiceEnLaPantalla = (clave: string) => seDicen.has(clave)

/** Si la pantalla que se ve ya dice lo de `clave` (`useDecirEnLaPantalla`). */
export function useSeDiceEnLaPantalla(clave: string | undefined): boolean {
  return useSyncExternalStore(
    (avisar) => {
      alCambiarLoQueSeDice.add(avisar)
      return () => void alCambiarLoQueSeDice.delete(avisar)
    },
    () => clave !== undefined && seDicen.has(clave),
    () => false,
  )
}
