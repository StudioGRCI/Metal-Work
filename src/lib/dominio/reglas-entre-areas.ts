import type { Tono } from '@/components/ui/etiqueta-estado'
import type { ModoDeRegla } from '@/lib/dominio/estado-de-la-ot'

/**
 * Cómo se dice cada modo de una regla entre áreas (plan de áreas conectadas
 * pero independientes, entrega 7). Lo que cada uno hace es lo de la decisión 6
 * del plan: solo frenan la firma, la plata y la evidencia; lo demás espera
 * unos días, avisa o se quita.
 */
export const MODOS_DE_REGLA: Record<ModoDeRegla, { etiqueta: string; tono: Tono; que_hace: string }> = {
  FRENA: {
    etiqueta: 'Frena',
    tono: 'neutro',
    que_hace: 'No deja seguir hasta que el área dé su paso.',
  },
  ESPERA: {
    etiqueta: 'Espera',
    tono: 'info',
    que_hace: 'Frena unos días hábiles. Pasado el plazo deja seguir con un motivo, y el paso le queda pendiente al área.',
  },
  AVISA: {
    etiqueta: 'Avisa',
    // El ámbar queda para la excepción: la regla en otro modo que el aprobado.
    tono: 'acento',
    que_hace: 'Deja seguir con un motivo corto. El paso le queda pendiente al área, con su aviso.',
  },
  SE_QUITA: {
    etiqueta: 'Se quita',
    tono: 'neutro',
    que_hace: 'Ya no frena ni deja pendiente.',
  },
}

/** En el orden en que se ofrecen: de lo que más frena a lo que menos. */
export const ORDEN_DE_LOS_MODOS: ModoDeRegla[] = ['FRENA', 'ESPERA', 'AVISA', 'SE_QUITA']

export function esModoDeRegla(valor: unknown): valor is ModoDeRegla {
  return typeof valor === 'string' && (ORDEN_DE_LOS_MODOS as string[]).includes(valor)
}

/** «Frena», «Espera 2 días hábiles». */
export function modoConSusDias(modo: ModoDeRegla, dias: number | null): string {
  if (modo !== 'ESPERA' || !dias) return MODOS_DE_REGLA[modo].etiqueta
  return `Espera ${dias === 1 ? '1 día hábil' : `${dias} días hábiles`}`
}

export type GrupoDeRegla =
  | 'VENTA_Y_GARANTIAS'
  | 'TALLER_Y_VEHICULOS'
  | 'MATERIALES'
  | 'COMPRAS_Y_PAGOS'
  | 'PERSONAL'
  | 'ENTREGA_Y_OTROS'

/** Los grupos del inventario de candados del plan, en su orden. */
export const GRUPOS_DE_REGLA: { valor: GrupoDeRegla; etiqueta: string }[] = [
  { valor: 'VENTA_Y_GARANTIAS', etiqueta: 'Venta y garantías' },
  { valor: 'TALLER_Y_VEHICULOS', etiqueta: 'Taller y vehículos' },
  { valor: 'MATERIALES', etiqueta: 'Materiales' },
  { valor: 'COMPRAS_Y_PAGOS', etiqueta: 'Compras y pagos' },
  { valor: 'PERSONAL', etiqueta: 'Personal' },
  { valor: 'ENTREGA_Y_OTROS', etiqueta: 'Entrega y otros' },
]

/**
 * Los modos en que se puede poner una regla desde la pantalla: «Frena» y el
 * aprobado en el plan. Cada entrega conectó el candado de su regla y las
 * pantallas de sus puestos para ese par, y lo probó de ida y vuelta: en otro
 * modo la pantalla prometería algo que el candado no cumple (una regla «por
 * confirmar» en «Espera» frena para siempre, porque su candado no dice desde
 * cuándo espera; «Se quita» en la 18 le quitaba a Almacén el «recibir sin la
 * entrega»). Otro modo pide su propia entrega. «Frena» entra siempre: si una
 * regla vuelve a frenar, vuelve lo de antes (decisión 6).
 */
export function modosPosibles(modoAprobado: ModoDeRegla): ModoDeRegla[] {
  return modoAprobado === 'FRENA' ? ['FRENA'] : ['FRENA', modoAprobado]
}

/** Si la regla tiene a qué cambiar desde la pantalla: la aprobada frenando, solo si hoy está en otro modo. */
export function seCambiaDesdeLaPantalla(modo: ModoDeRegla, modoAprobado: ModoDeRegla): boolean {
  return modo !== 'FRENA' || modoAprobado !== 'FRENA'
}

/** El motivo y los días, como los pide `cambiar_regla_entre_areas`: aquí solo para la ayuda del formulario. */
export const MOTIVO_MINIMO = 10
export const MOTIVO_MAXIMO = 500
export const DIAS_MAXIMOS = 30

const EN_PLURAL: Record<ModoDeRegla, [string, string]> = {
  FRENA: ['frena', 'frenan'],
  ESPERA: ['espera', 'esperan'],
  AVISA: ['avisa', 'avisan'],
  SE_QUITA: ['se quitó', 'se quitaron'],
}

/** «20 frenan, 2 esperan, 13 avisan, 3 se quitaron», en el orden de los modos. */
export function resumenDeModos(modos: ModoDeRegla[]): string {
  return ORDEN_DE_LOS_MODOS.map((m) => [m, modos.filter((x) => x === m).length] as const)
    .filter(([, n]) => n > 0)
    .map(([m, n]) => `${n} ${EN_PLURAL[m][n === 1 ? 0 : 1]}`)
    .join(', ')
}
