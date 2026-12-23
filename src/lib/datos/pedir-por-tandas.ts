/** Una cuenta como la contesta `cuentas_de_mi_puesto`: con su dato, o con por qué no se pudo contar. */
export type CuentaContestada = { cuenta: string; dato: unknown; fallo: string | null }

/**
 * Pide todas las cuentas de una vez y vuelve a pedir, hasta `hasta`, las que se
 * quedaron sin contar por falta de tiempo:
 *
 * - `SIN_TIEMPO`, la que la base no empezó: va en la llamada siguiente.
 * - `CORTADA`, la que se pasó de los 8 segundos: si iba detrás de otras, pudo
 *   gastárselos la de antes, y se pide otra vez **al final y sola**. De primera
 *   en la siguiente llamada se llevaba otros 8 segundos y dejaba en «!» a todas
 *   las que iban detrás (auditoría del 2026-12-23). Si los tuvo enteros para
 *   ella, no se insiste.
 *
 * La que falla por otra cosa tampoco se vuelve a pedir.
 */
export async function pedirPorTandas(
  cuentas: string[],
  pedir: (cuentas: string[]) => Promise<CuentaContestada[]>,
  hasta: number,
): Promise<{ leidas: Map<string, unknown>; fallas: Map<string, string> }> {
  const leidas = new Map<string, unknown>()
  const fallas = new Map<string, string>()
  let faltan = [...new Set(cuentas)]
  const cortadas: string[] = []

  while ((faltan.length > 0 || cortadas.length > 0) && Date.now() < hasta) {
    const tanda = faltan.length > 0 ? faltan : cortadas.splice(0, 1)
    faltan = []
    let contestadas: CuentaContestada[]
    try {
      contestadas = await pedir(tanda)
    } catch (e) {
      for (const cuenta of tanda) fallas.set(cuenta, e instanceof Error ? e.message : 'La base no contesta.')
      break
    }
    for (const { cuenta, dato, fallo } of contestadas) {
      if (fallo === 'SIN_TIEMPO') faltan.push(cuenta)
      else if (fallo === 'CORTADA' && cuenta !== tanda[0]) cortadas.push(cuenta)
      else if (fallo || dato === null) fallas.set(cuenta, fallo ?? 'La base no dio la cuenta.')
      else leidas.set(cuenta, dato)
    }
    // Sin ningún avance no se insiste: la base está contestando, pero no llega a nada.
    if (faltan.length === tanda.length) break
  }
  return { leidas, fallas }
}
