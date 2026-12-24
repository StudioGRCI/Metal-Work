/**
 * Hace lo mismo con cada elemento, con un tope de cuántos van a la vez, y
 * devuelve los resultados en el orden de la lista. En cuanto uno termina entra
 * el siguiente: no espera a que acabe la tanda. Si uno falla, falla todo, como
 * en `Promise.all`: quien quiera seguir sin él lo atrapa en `hacer`.
 */
export async function deAPocos<T, R>(lista: readonly T[], aLaVez: number, hacer: (elemento: T, indice: number) => Promise<R>): Promise<R[]> {
  const resultados = new Array<R>(lista.length)
  let siguiente = 0
  const uno = async () => {
    while (siguiente < lista.length) {
      const i = siguiente++
      resultados[i] = await hacer(lista[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, aLaVez), lista.length) }, uno))
  return resultados
}
