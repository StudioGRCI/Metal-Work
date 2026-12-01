/**
 * Cómo se dicen las metas y los meses de las funciones y objetivos de cada área
 * (`objetivos.ts`). Aparte porque pasa por `format.ts`: lo de `objetivos.ts` no
 * importa nada y se prueba con node solo.
 */
import { mesVecino } from '@/lib/dominio/rrhh'
import { cantidad, mesLargo, moneda } from '@/lib/format'

import { diaUno, type SentidoMeta, type UnidadMeta } from './objetivos'

/** El número de la meta con su unidad: «95 %», «3 días», «S/ 1,200.00». */
export function valorConUnidad(valor: number, unidad: UnidadMeta): string {
  const n = cantidad(valor)
  switch (unidad) {
    case 'PORCENTAJE':
      return `${n} %`
    case 'SOLES':
      return moneda(valor, 'PEN')
    case 'DIAS':
      return `${n} ${valor === 1 ? 'día' : 'días'}`
    case 'HORAS':
      return `${n} ${valor === 1 ? 'hora' : 'horas'}`
    case 'VECES':
      return `${n} ${valor === 1 ? 'vez' : 'veces'}`
    default:
      return `${n} ${valor === 1 ? 'unidad' : 'unidades'}`
  }
}

/** La meta como se lee: «Al menos 95 %», «Como máximo 2 días». */
export function metaEnPalabras(meta: number, unidad: UnidadMeta, sentido: SentidoMeta): string {
  return `${sentido === 'MAS' ? 'Al menos' : 'Como máximo'} ${valorConUnidad(meta, unidad)}`
}

/** Los meses que se ofrecen para «Rige desde» o «Deja de regir desde»: de `desde` a once más. */
export function mesesParaElegir(desde: string, cuantos = 12): { valor: string; etiqueta: string }[] {
  const lista: { valor: string; etiqueta: string }[] = []
  let mes = desde.slice(0, 7)
  for (let i = 0; i < cuantos; i += 1) {
    lista.push({ valor: diaUno(mes), etiqueta: mesLargo(diaUno(mes)) })
    mes = mesVecino(mes, 1)
  }
  return lista
}

/** El último mes en que rige uno que se retira desde `retirado_desde`. */
export function ultimoMes(retiradoDesde: string): string {
  return mesLargo(diaUno(mesVecino(retiradoDesde.slice(0, 7), -1)))
}

/** «Diciembre de 2026»: el mes de una fecha, con mayúscula, para encabezar un renglón o un título. */
export function mesConMayuscula(valor: string): string {
  const t = mesLargo(valor)
  return t.charAt(0).toUpperCase() + t.slice(1)
}
