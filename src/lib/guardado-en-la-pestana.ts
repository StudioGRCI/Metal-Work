import { useCallback, useSyncExternalStore } from 'react'

/**
 * Un texto que se queda en la pestaña (`sessionStorage`) hasta que se quite:
 * sobrevive a cambiar de vista, a «Atrás» y a recargar la página, que a
 * `useEstadoCompartido` se lo lleva. La `clave` lleva la cuenta y el documento:
 * lo de una persona no sale con la sesión de otra. Se lee con
 * `useSyncExternalStore`: el servidor pinta sin nada y la pestaña, al hidratar,
 * pinta lo suyo, sin desajuste (como lo escrito del inventario). Si la pestaña no
 * deja guardar, queda en la memoria mientras siga abierta.
 */
const enMemoria = new Map<string, string | null>()
const oyentes = new Set<() => void>()

function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => void oyentes.delete(oyente)
}

function leer(clave: string): string | null {
  if (!enMemoria.has(clave)) {
    let valor: string | null = null
    try {
      valor = window.sessionStorage.getItem(clave)
    } catch {}
    enMemoria.set(clave, valor)
  }
  return enMemoria.get(clave) ?? null
}

/** `guardar` recibe el texto, o cómo sale del que haya en ese momento: un envío que vuelve tarde no repone lo que se quitó entretanto. */
export function useGuardadoEnLaPestana(clave: string): [string | null, (valor: string | null | ((actual: string | null) => string | null)) => void] {
  const valor = useSyncExternalStore(suscribir, () => leer(clave), () => null)
  const guardar = useCallback(
    (valorNuevo: string | null | ((actual: string | null) => string | null)) => {
      const nuevo = typeof valorNuevo === 'function' ? valorNuevo(leer(clave)) : valorNuevo
      enMemoria.set(clave, nuevo)
      try {
        if (nuevo === null) window.sessionStorage.removeItem(clave)
        else window.sessionStorage.setItem(clave, nuevo)
      } catch {}
      for (const oyente of oyentes) oyente()
    },
    [clave],
  )
  return [valor, guardar]
}
