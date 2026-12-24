/** Cuántas OC son y cuánto suman, ya escrito («S/ 230.00 + US$ 10.00»). */
type Parte = { compras: number; monto: string }
/**
 * Las que compraron las áreas: `enCero`, si el proveedor las devolvió enteras y ya
 * no suman; con alguna en dólares (`enDolares`) queda la diferencia de cambio.
 */
type ParteDeAreas = Parte & { enCero?: boolean; enDolares?: boolean }
type Importe = { pen: number; usd: number }

/** La compra en dólares entra al cambio del día en que se aprobó, y lo devuelto, al del día en que volvió. */
export const SOLO_LA_DIFERENCIA = 'solo queda la diferencia de cambio'

/**
 * Qué hacen en el costo las compras de un código, por partes: la que compró un
 * área no pasa por el almacén y suma desde que Gerencia la aprueba (migración
 * 20270123100000); la que espera a Gerencia todavía no, y la de Logística se
 * cuenta cuando sale del almacén. Con las tres a la vez, decir una sola cosa de
 * todas sería falso para alguna.
 * En TODOS LOS ACTIVOS (`seReparte`) lo que sale del almacén se reparte entre
 * las unidades, y lo que compró un área se resta en Resultados.
 */
export function comoSumanLasCompras({
  compras,
  area,
  porAprobar,
  seReparte = false,
}: {
  /** Todas las OC vigentes del código, también las que siguen. */
  compras: number
  area: ParteDeAreas
  porAprobar: Parte
  seReparte?: boolean
}): string {
  const partes: string[] = []
  if (area.compras > 0) {
    const una = area.compras === 1
    const quien = una ? 'La que compró un área' : `Las ${area.compras} que compraron las áreas`
    const cual = `${quien} (${area.monto})`
    partes.push(
      area.enCero
        ? `${quien} ${una ? 'se devolvió entera' : 'se devolvieron enteras'}: ${
            area.enDolares ? SOLO_LA_DIFERENCIA : una ? 'no suma' : 'no suman'
          }.`
        : seReparte
        ? `${cual} no ${una ? 'se reparte: se resta' : 'se reparten: se restan'} en Resultados.`
        : `${cual} ya ${una ? 'está' : 'están'} en el costo, en «Gastos y caja».`,
    )
  }
  if (porAprobar.compras > 0) {
    const una = porAprobar.compras === 1
    partes.push(
      `${porAprobar.compras} de ${una ? 'un área' : 'las áreas'} (${porAprobar.monto}) ${una ? 'espera' : 'esperan'} a Gerencia: ${
        seReparte ? (una ? 'se resta' : 'se restan') : una ? 'suma' : 'suman'
      } cuando ${una ? 'la' : 'las'} apruebe.`,
    )
  }
  if (compras > area.compras + porAprobar.compras) {
    const cuando = `entra al almacén y ${seReparte ? 'se reparte cuando sale' : 'se cuenta cuando sale para este código'}.`
    partes.push(partes.length > 0 ? `Lo de Logística ${cuando}` : `No se suman ${seReparte ? 'a nadie' : 'al costo'}: lo comprado ${cuando}`)
  }
  return partes.join(' ')
}

/**
 * En la lista de códigos, qué se dice después de «Compras S/ … sin IGV,». El
 * importe es el de las OC; lo que ya está en el costo puede ser otro, porque
 * el proveedor devolvió o descontó, o por el IGV de una boleta que no se
 * recupera: se dice, para que la diferencia no parezca una compra que falta. Que
 * hubo un ajuste lo dice la base (`ajustes`): por los importes no se sabe, porque
 * las dos cuentas redondean distinto y difieren en céntimos sin que nadie devuelva.
 */
export function dondeVanLasCompras({
  compras,
  importe,
  area,
  seReparte = false,
}: {
  compras: number
  importe: Importe
  area: Parte & Importe & { ajustes: number; en_dolares: number }
  seReparte?: boolean
}): string {
  if (area.compras === 0) return 'aparte'
  const todas = compras === area.compras
  const una = area.compras === 1
  if (area.pen <= 0 && area.usd <= 0) {
    if (todas) return `${una ? 'devuelta' : 'devueltas'} al proveedor: ${area.en_dolares > 0 ? SOLO_LA_DIFERENCIA : una ? 'no suma' : 'no suman'}`
    return `aparte; ${una ? 'la que compró un área se devolvió entera' : `las ${area.compras} que compraron las áreas se devolvieron enteras`}`
  }
  const donde = seReparte ? 'se restan en Resultados, no se reparten' : 'ya en el costo'
  if (!todas) return `${area.monto} ${donde}`
  if (area.ajustes === 0) return donde
  const bajo = area.pen <= importe.pen && area.usd <= importe.usd
  const subio = area.pen >= importe.pen && area.usd >= importe.usd
  const porque = bajo ? 'con lo devuelto o descontado' : subio ? 'con el IGV que no se recupera' : 'con sus ajustes'
  return `${donde}: ${area.monto} ${porque}`
}

/**
 * Las OC del código que la cuenta no ve en la lista porque las hizo otra área:
 * cuántas y de qué áreas, sin proveedor ni número. `null` si las ve todas.
 */
export function comprasDeOtrasAreas(cuantas: number, areas: string[]): string | null {
  if (cuantas <= 0) return null
  const nombres = [...new Set(areas)].sort((a, b) => a.localeCompare(b, 'es'))
  const quien = nombres.length <= 1 ? (nombres[0] ?? 'otra área') : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`
  return cuantas === 1 ? `1 compra la hizo ${quien}` : `${cuantas} compras las ${nombres.length <= 1 ? 'hizo' : 'hicieron'} ${quien}`
}
