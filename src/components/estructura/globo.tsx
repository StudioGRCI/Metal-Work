import { pendientesEnPalabras } from '@/lib/navegacion'
import { cn } from '@/lib/utils'

/**
 * Lo que espera en una entrada: cuántos, que todavía se cuentan, o que no se
 * pudieron contar. `lleva`: la entrada tiene cuenta, aunque hoy no haya nada.
 */
export type CuentaDelGlobo = { n: number; falla?: boolean; contando?: boolean; lleva?: boolean }

/** Lo que dice el globo; `null` solo si ya se contó y no hay nada. */
function textoDe({ n, falla, contando }: CuentaDelGlobo, tope: number) {
  if (falla) return '!'
  if (contando) return '···'
  if (n <= 0) return null
  return n > tope ? `${tope}+` : String(n)
}

/** El nombre de la entrada con lo que dice su globo, para el lector de pantalla; sin globo, el texto que se ve basta. */
export function conLoQueEspera(titulo: string, { n, falla, contando }: CuentaDelGlobo): string | undefined {
  if (falla) return `${titulo}, un pendiente no se pudo comprobar`
  if (contando) return `${titulo}, contando lo pendiente`
  return n > 0 ? `${titulo}, ${pendientesEnPalabras(n)}` : undefined
}

/**
 * El globo al lado del nombre, en el menú del monitor y en el cajón «Más». Mientras
 * cuenta mide lo de una cifra: más ancho partía «Aprobación de compras» en dos
 * renglones, y el menú saltaba al llegar el número.
 */
export function GloboAlLado({ cuenta, className }: { cuenta: CuentaDelGlobo; className?: string }) {
  const texto = textoDe(cuenta, 99)
  if (texto === null) return null
  const contando = cuenta.contando && !cuenta.falla
  return (
    <span
      aria-hidden
      data-globo={contando ? 'contando' : 'contado'}
      className={cn('tabular min-w-5 shrink-0 rounded-full text-center text-xs font-semibold', contando ? 'w-5 bg-superficie-2 text-texto-tenue' : 'bg-aviso-suave px-1.5 text-aviso', className)}
    >
      {texto}
    </span>
  )
}

/**
 * El sitio del globo en la entrada que lleva cuenta y no tiene nada: sin él, un
 * nombre largo («Observaciones de calidad») va en dos renglones mientras se
 * cuenta y en uno al saber que no hay nada, y el menú de abajo salta.
 */
export function SitioDelGlobo({ cuenta }: { cuenta: CuentaDelGlobo }) {
  return cuenta.lleva && textoDe(cuenta, 99) === null ? <span aria-hidden className="w-5 shrink-0" /> : null
}

/** La burbuja sobre el ícono, en la barra del teléfono y en la campana: ahí no hay sitio al lado. */
export function GloboSobreElIcono({ cuenta, className }: { cuenta: CuentaDelGlobo; className: string }) {
  const texto = textoDe(cuenta, 9)
  if (texto === null) return null
  const contando = cuenta.contando && !cuenta.falla
  return (
    <span
      aria-hidden
      data-globo={contando ? 'contando' : 'contado'}
      className={cn(
        // eslint-disable-next-line no-restricted-syntax -- la burbuja del contador mide 16 px: uno o dos dígitos, no texto que se lee
        'absolute flex min-w-4 items-center justify-center rounded-full text-[10px] leading-4 font-semibold',
        contando ? 'w-4 bg-superficie-2 text-texto-suave ring-1 ring-borde' : 'bg-peligro px-1 text-peligro-texto',
        className,
      )}
    >
      {texto}
    </span>
  )
}
