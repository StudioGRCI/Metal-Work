'use client'

import { Campo, Seleccion } from '@/components/ui/campos'
import { cantidad } from '@/lib/format'

export type UnidadDeMedida = { id: string; codigo: string; nombre: string }

/** Lo que hace falta del material para preguntar su unidad. */
type PorConfirmar = { unidad: string | null; unidad_id?: string; saldo: number }

/**
 * Con saldo, viene puesta la unidad en que ya se contó, que es la única que
 * vale. Sin saldo no viene ninguna: puesta «UND», quien no miraba el campo la
 * confirmaba sin querer.
 */
export function unidadDePartida(m: PorConfirmar | undefined): string {
  return m && m.saldo !== 0 ? (m.unidad_id ?? '') : ''
}

/** Lo registrado en una unidad no pasa a otra: 20 UND no son 20 KG. La base lo rechaza; se dice antes. */
export function chocaConElSaldo(m: PorConfirmar | undefined, unidadId: string): boolean {
  return Boolean(m && m.saldo !== 0 && unidadId && unidadId !== m.unidad_id)
}

/**
 * En qué se cuenta un material que nadie confirmó todavía: lo dice Almacén al
 * ingresarlo o al contarlo, y queda.
 */
export function UnidadPorConfirmar({
  id,
  material,
  unidades,
  valor,
  alCambiar,
  con,
  avisa = true,
}: {
  id: string
  material: PorConfirmar
  unidades: UnidadDeMedida[]
  valor: string
  alCambiar: (unidadId: string) => void
  con: 'este ingreso' | 'este conteo'
  /** Contar 0 sí vale en cualquier unidad: deja el saldo en 0 y no la confirma. */
  avisa?: boolean
}) {
  const choca = avisa && chocaConElSaldo(material, valor)
  const elegida = unidades.find((u) => u.id === valor)?.codigo ?? 'otra unidad'
  return (
    <div>
      <Campo etiqueta="Unidad en que se cuenta" htmlFor={id} requerido ayudaEnIcono={false}
        ayuda={choca || !avisa ? undefined : `Nadie la confirmó todavía: con ${con} queda la que elijas.`}>
        <Seleccion id={id} name="unidad_id" required value={valor} onChange={(e) => alCambiar(e.target.value)} aria-describedby={choca ? `${id}-choca` : undefined}>
          <option value="">Elige la unidad</option>
          {unidades.map((u) => <option key={u.id} value={u.id}>{u.nombre} ({u.codigo})</option>)}
        </Seleccion>
      </Campo>
      {/* Siempre montada: la que nace con su texto no se anuncia. */}
      <div role="status" id={`${id}-choca`}>
        {choca && (
          <p className="mt-1 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-choca-con-el-saldo>
            Hay {cantidad(material.saldo)} {material.unidad ?? ''} en el almacén: mientras haya saldo, no pasa a {elegida}.{' '}
            {con === 'este ingreso' ? 'Regístralo' : 'Cuéntalo'} en {material.unidad ?? 'su unidad'} o, si de verdad va en {elegida},
            {con === 'este ingreso' ? ' haz antes un «Conteo físico» de 0.' : ' cuenta 0 primero.'}
          </p>
        )}
      </div>
    </div>
  )
}
