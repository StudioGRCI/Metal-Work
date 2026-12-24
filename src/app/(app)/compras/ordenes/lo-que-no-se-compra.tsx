import { cantidad as formatoCantidad } from '@/lib/format'
import type { ParteDelRequerimiento, Resto } from '@/lib/dominio/compra-a-medias'

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/**
 * La orden compra menos de lo que falta (el proveedor no tiene todo): qué pasa
 * con lo demás. Viene elegido que se compra después, que es lo que nunca deja a
 * un requerimiento esperando algo que nadie pidió; «con esto alcanza» deja el
 * insumo entero en esta orden, como antes de la migración 20270122120000.
 *
 * Se monta siempre, también con `queda` en cero: el lector de pantalla anuncia
 * el aviso cuando aparece en una región que ya estaba.
 */
export function LoQueNoSeCompra({
  nombre,
  compra,
  falta,
  queda,
  unidad,
  deOficina = false,
  sobra = 0,
  valor,
  alCambiar,
  className,
}: {
  /** Nombre del grupo: único por línea de la orden. */
  nombre: string
  compra: string | number
  falta: number
  queda: number
  unidad: string
  /** Es de un requerimiento de Administración (RQA): lo demás lo compra Administración. */
  deOficina?: boolean
  /** Vacío: todavía no hay nada elegido. */
  valor: Resto | null
  /** Lo que la orden ya compra de más para los suyos: ahí cabe lo que quedó por comprar en otra. */
  sobra?: number
  alCambiar: (valor: Resto) => void
  className?: string
}) {
  const u = unidad ? ` ${unidad}` : ''
  const hay = queda > 0
  const faltara = Math.max(Math.round((queda - sobra) * 1000) / 1000, 0)
  return (
    <div className={hay ? className : 'contents'}>
      <p role="status" className="sr-only">
        {hay &&
          (sobra > 0
            ? `Lo que quedó por comprar en otra orden, ${formatoCantidad(queda)}${u}: esta ya compra ${formatoCantidad(sobra)}${u} de más. Elige qué pasa.`
            : `Esta orden compra ${formatoCantidad(Number(compra))} de ${formatoCantidad(falta)}${u} que faltan. Elige qué pasa con lo demás, ${formatoCantidad(queda)}${u}.`)}
      </p>
      {hay && (
        <fieldset className="min-w-0 space-y-2 rounded-[var(--radius-base)] border border-borde bg-superficie-2 p-3" data-lo-que-no-se-compra>
          <legend className="sr-only">Lo que esta orden no compra</legend>
          {sobra > 0 ? (
            <p className="text-sm text-texto">
              {queda === 1 ? 'Queda' : 'Quedan'}{' '}
              <span className="tabular font-semibold whitespace-nowrap">
                {formatoCantidad(queda)}
                {u}
              </span>{' '}
              por comprar en otra orden, pero esta ya compra{' '}
              <span className="tabular font-semibold whitespace-nowrap">
                {formatoCantidad(sobra)}
                {u}
              </span>{' '}
              de más:
            </p>
          ) : (
            <p className="text-sm text-texto">
              Esta orden compra <span className="tabular font-semibold">{formatoCantidad(Number(compra))}</span> de{' '}
              <span className="tabular font-semibold">
                {formatoCantidad(falta)}
                {u}
              </span>{' '}
              que faltan. Lo demás,{' '}
              <span className="tabular font-semibold whitespace-nowrap">
                {formatoCantidad(queda)}
                {u}
              </span>
              :
            </p>
          )}
          <label className={OPCION}>
            <input type="radio" name={nombre} checked={valor === 'DESPUES'} onChange={() => alCambiar('DESPUES')} className={RADIO} />
            <span>
              <span className="font-medium">Se compra después</span>
              <span className="block text-xs text-texto-suave">
                {queda === 1 ? 'Queda' : 'Quedan'} en «Por comprar» para otra orden{deOficina ? ', que genera Administración' : ', con su requerimiento'}.
              </span>
            </span>
          </label>
          <label className={OPCION}>
            <input type="radio" name={nombre} checked={valor === 'ALCANZA'} onChange={() => alCambiar('ALCANZA')} className={RADIO} />
            <span>
              <span className="font-medium">Con esto alcanza</span>
              <span className="block text-xs text-texto-suave">
                {faltara > 0
                  ? `No se compra más: a lo pedido ${faltara === 1 ? 'le faltará' : 'le faltarán'} ${formatoCantidad(faltara)}${u}.`
                  : 'Sale de lo que esta orden compra de más: no se compra en otra.'}
              </span>
            </span>
          </label>
        </fieldset>
      )}
    </div>
  )
}

/** Para qué requerimientos es la línea y cuánto le toca a cada uno (`repartoPorRequerimiento`). */
export function RepartoPorRequerimiento({ partes, unidad }: { partes: ParteDelRequerimiento[]; unidad: string }) {
  const u = unidad ? ` ${unidad}` : ''
  return (
    <ul className="space-y-0.5 text-xs text-texto-suave" data-reparto>
      {partes.map(({ compra: va, queda, ...r }) => (
        <li key={r.requerimiento} className="break-words">
          <span className="tabular font-medium text-texto">
            {va > 0 && queda > 0 && `${formatoCantidad(va)} de `}
            {formatoCantidad(r.falta)}
            {u}
          </span>{' '}
          · <span className="tabular whitespace-nowrap">{r.requerimiento}</span> · {r.area}
          {queda > 0 && (
            <span className="font-medium text-aviso">
              {' '}
              · {va > 0 ? `${queda === 1 ? 'queda' : 'quedan'} ${formatoCantidad(queda)}${u} por comprar` : 'sigue por comprar'}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
