'use client'

import { Fragment, type Ref } from 'react'

import { Boton } from '@/components/ui/boton'
import type { CodigoSugerido, UnidadFacturada } from '@/lib/datos/cotizaciones-pdf'
import { CASILLA_DEL_CODIGO, type PorConfirmarDelCodigo } from '@/lib/dominio/codigo-interno'

/**
 * Lo que las dos formas de cargar la OT de una cotización dicen del código
 * interno: hacerla en el sistema («Crear la OT») y subir su PDF. Es la misma
 * decisión y lleva los mismos avisos: el código sugerido, la factura que ya
 * está y lo que hay que confirmar porque después ya no se cambia.
 */

type LoFacturado = {
  /** La unidad que se carga (1 si la cotización es de una sola). */
  cual: number
  de: number
  libres: number[]
  /** `null`: no se pudo leer. */
  facturadas: UnidadFacturada[] | null | undefined
}

/** «unidad 2 de 3», con su factura si tiene una propia: la opción del selector. */
export function nombreDeLaUnidad(k: number, de: number, facturadas: UnidadFacturada[] | null | undefined) {
  // La de toda la cotización la llevan todas: no ayuda a elegir.
  const facturada = facturadas?.find((f) => f.unidad === k && !f.deTodas)
  const nota = !facturada ? '' : facturada.codigo ? ` · ya facturada (${facturada.codigo})` : ' · ya facturada, antes de su OT'
  return `Unidad ${k} de ${de}${nota}`
}

/** Lo que hay que decir de las facturas para la unidad que se carga; `null` si no hay nada. */
function queDecirDeLaFactura({ cual, de, libres, facturadas }: LoFacturado) {
  if (facturadas === null) return { sinLeer: true, esta: null, otras: [] }
  const suya = facturadas?.find((f) => f.unidad === cual) ?? null
  const esta = de > 1 || !suya?.codigo ? suya : null
  // Las demás libres que ya tienen la suya: se nombran todas, no solo la primera.
  const otras = de > 1 ? (facturadas ?? []).filter((f) => f.unidad !== cual && !f.deTodas && libres.includes(f.unidad)) : []
  return esta || otras.length > 0 ? { sinLeer: false, esta, otras } : null
}

/** Si hay algo que avisar de las facturas para la unidad `cual`: el campo del código lo lee. */
export const hayQueAvisarDeLaFactura = (lo: LoFacturado) => queDecirDeLaFactura(lo) !== null

const REVISALO = 'Revísalo bien: con la factura, después ya no se corrige.'

/**
 * La unidad que ya tiene factura: Contabilidad la registró antes de su OT
 * (`codigo` nulo, migración 20261229600000) y toma el código que se ponga, la
 * suya o la de toda la cotización; o quedó de una OT que se anuló después de
 * facturarla (migración 20261126998000) y la OT que entre en esa unidad se
 * queda con ella.
 */
export function AvisoDeYaFacturada({ id, ...lo }: LoFacturado & { id: string }) {
  const dice = queDecirDeLaFactura(lo)
  if (!dice) return null
  const { cual, de, libres } = lo
  const { sinLeer, esta, otras } = dice
  const GRIS = 'rounded-[var(--radius-base)] bg-neutro-suave px-3 py-2 text-sm text-texto'
  if (sinLeer || de === 1) {
    return (
      <p id={id} role="note" data-unidad-ya-facturada className={GRIS}>
        {sinLeer
          ? 'No se pudo leer si la cotización ya tiene factura. Si la tiene, toma el código interno que pongas aquí, y después ya no se corrige: revísalo bien.'
          : `La cotización ya tiene factura: Contabilidad la registró antes de su OT, y toma el código interno que pongas aquí. ${REVISALO}`}
      </p>
    )
  }

  const elige = libres.length > 1
  const suya = esta && !esta.deTodas ? esta : null
  const lasOtras = otras.map((f, i) => (
    <span key={f.unidad}>
      {i > 0 && (i === otras.length - 1 ? ' y ' : ', ')}
      la unidad {f.unidad}{' '}
      {f.codigo ? (
        <>
          (código <span className="font-mono break-words">{f.codigo}</span>, de una OT que se anuló)
        </>
      ) : (
        '(registrada antes de su OT)'
      )}
    </span>
  ))
  return (
    <p
      id={id}
      role="note"
      data-unidad-ya-facturada
      // Ámbar cuando hay que elegir bien la unidad o la factura vino de una OT anulada; si solo
      // dice que la factura de antes de su OT toma este código, gris, como en la de una unidad.
      className={
        (elige && (suya || otras.length > 0)) || suya?.codigo || otras.some((f) => f.codigo)
          ? 'rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso'
          : GRIS
      }
    >
      {esta ? (
        <>
          {esta.codigo ? (
            <>
              La unidad {cual} ya tiene factura: se facturó con el código <span className="font-mono break-words">{esta.codigo}</span>, de una OT
              que se anuló.
            </>
          ) : esta.deTodas ? (
            <>
              La cotización ya tiene una factura por todas sus unidades: Contabilidad la registró antes de esta OT, y la parte de la unidad {cual} toma
              el código que pongas aquí. {REVISALO}
            </>
          ) : (
            <>
              La unidad {cual} ya tiene factura: Contabilidad la registró antes de su OT, y toma el código que pongas aquí. {REVISALO}
            </>
          )}{' '}
          {esta.deTodas
            ? ''
            : elige
              ? `Elígela solo si esta OT es de ese mismo vehículo: la OT que entre en la unidad ${cual} se queda con esa factura.`
              : esta.codigo
                ? 'La OT que cargues se queda con esa factura.'
                : ''}
          {esta.codigo && (
            <>
              {' '}
              Si es el mismo vehículo, usa también ese código: con otro, en Códigos internos la factura sigue en{' '}
              <span className="font-mono break-words">{esta.codigo}</span>.
            </>
          )}
          {otras.length > 0 && <> También ya {otras.length === 1 ? 'tiene' : 'tienen'} factura {lasOtras}.</>}
        </>
      ) : (
        <>
          Ya {otras.length === 1 ? 'tiene' : 'tienen'} factura {lasOtras}. Si esta OT es de
          {otras.length === 1 ? ' ese vehículo, elige esa unidad' : ' uno de esos vehículos, elige su unidad'}: la OT se queda con la factura de la
          unidad en la que entra.
        </>
      )}
    </p>
  )
}

/**
 * El código que el sistema sugiere (pedido 9 de Administración), a la vista y no
 * en la «i», con un toque para volver a él; o por qué no lo sugiere: la OT
 * anulada de la cotización ya tenía el suyo. Con varias unidades, ese código se
 * ofrece solo para la unidad de la OT anulada: en otra es el de otro vehículo.
 */
export function LineaDelSugerido({
  id,
  sugerido,
  sinSugerencia,
  sugeridoVigente = sugerido?.codigo ?? null,
  siguiente = sugerido?.siguiente,
  unidad,
  escrito,
  ponerCodigo,
}: {
  id: string
  sugerido: CodigoSugerido | null | undefined
  /** No se pudo leer: se dice, y el código se escribe a mano. */
  sinSugerencia: boolean | undefined
  /** El sugerido con el correlativo de ahora, si otra unidad tomó el de antes. */
  sugeridoVigente?: string | null
  siguiente?: number
  /** La unidad que se carga, si la cotización es de varias. */
  unidad?: number
  /** Lo que hay en el campo: con el sugerido puesto no se ofrece volver a él. */
  escrito: string
  ponerCodigo: (codigo: string) => void
}) {
  if (!sugerido && !sinSugerencia) return null
  const puesto = escrito.trim().toUpperCase()
  // El código de la OT anulada de esta unidad; y las anuladas de las otras, que solo se dicen.
  const porUnidad = unidad === undefined ? undefined : sugerido?.anuladas
  const elAnulado = porUnidad ? (porUnidad.find((a) => a.unidad === unidad)?.codigo ?? null) : (sugerido?.anterior ?? null)
  const deOtras = porUnidad && !elAnulado ? porUnidad : []
  const MANDO = 'inline-flex items-center font-medium text-acento hover:underline pointer-coarse:min-h-11'
  return (
    <p id={id} className="text-xs text-texto-suave" data-codigo-sugerido={sugeridoVigente ?? ''} data-de-donde={sugerido?.deDonde ?? 'NO_SE_LEYO'}>
      {!sugerido ? (
        <>No se pudo armar el código sugerido: escríbelo a mano.</>
      ) : sugeridoVigente ? (
        <>
          Sugerido: <span className="font-mono text-texto slashed-zero">{sugeridoVigente}</span>
          {sugerido.anterior && (
            <>
              {' '}· sale de <span className="font-mono slashed-zero">{sugerido.anterior}</span>
            </>
          )}
          {puesto !== sugeridoVigente && (
            <>
              {' · '}
              <button type="button" className={MANDO} onClick={() => ponerCodigo(sugeridoVigente)} data-volver-al-sugerido>
                Volver al sugerido
              </button>
            </>
          )}
        </>
      ) : sugerido.deDonde === 'SU_OT_ANULADA' && deOtras.length > 0 ? (
        <>
          {deOtras.length === 1 ? 'La OT que se anuló era de otra unidad' : 'Las OT que se anularon eran de otras unidades'}:{' '}
          {deOtras.map((a, i) => (
            <span key={a.unidad}>
              {i > 0 && (i === deOtras.length - 1 ? ' y ' : ', ')}
              la {a.unidad}, con el código <span className="font-mono break-words slashed-zero">{a.codigo}</span>
            </span>
          ))}
          . Para la unidad {unidad}, el correlativo que sigue en 20{sugerido.anio} es{' '}
          <span className="font-mono text-texto slashed-zero">/{siguiente}</span>.
        </>
      ) : sugerido.deDonde === 'SU_OT_ANULADA' && elAnulado ? (
        <>
          La OT anulada de {porUnidad ? `la unidad ${unidad}` : 'esta cotización'} tenía el código{' '}
          <span className="font-mono break-words text-texto slashed-zero">{elAnulado}</span>: si es el mismo vehículo, usa ese; si es otro, el
          correlativo que sigue en 20{sugerido.anio} es <span className="font-mono text-texto slashed-zero">/{siguiente}</span>.
          {puesto !== elAnulado.toUpperCase() && (
            <>
              {' '}
              <button type="button" className={MANDO} onClick={() => ponerCodigo(elAnulado)} data-usar-el-de-la-anulada>
                Usar ese código
              </button>
            </>
          )}
        </>
      ) : (
        <>
          Esta carrocería todavía no tiene un código anterior:{' '}
          {sugerido.inicio ? (
            <>
              según el catálogo empieza como <span className="font-mono text-texto slashed-zero">{sugerido.inicio}_</span>, falta el número de la
              configuración, y{' '}
            </>
          ) : null}
          el correlativo que sigue en 20{sugerido.anio} es <span className="font-mono text-texto slashed-zero">/{siguiente}</span>.
        </>
      )}
    </p>
  )
}

/** El texto con el código en letra fija, como en el campo: el cero con su raya se distingue de la O. */
function ConElCodigo({ texto, codigo }: { texto: string; codigo: string }) {
  return texto.split(codigo).map((parte, i) => (
    <Fragment key={i}>
      {i > 0 && <span className="font-mono break-words slashed-zero">{codigo}</span>}
      {parte}
    </Fragment>
  ))
}

/** Lleva el cursor al campo del código, con él a la vista: entre el campo y las preguntas van los avisos y el sugerido. */
export function irAlCampoDelCodigo(campo: HTMLInputElement | null) {
  campo?.scrollIntoView({ block: 'center' })
  campo?.focus({ preventScroll: true })
}

/**
 * Lo que hay que confirmar del código antes de cargar la OT: sus registros se
 * quedan con él y después ya no se cambia. Cada pregunta lleva su casilla y,
 * antes, el botón que lo resuelve de la otra manera: el que pone el código de
 * la OT anulada, o el que lleva al campo para cambiar el escrito.
 */
export function PreguntasDelCodigo({
  ref,
  titulo,
  preguntas,
  ponerCodigo,
  irAlCodigo,
}: {
  ref?: Ref<HTMLDivElement>
  /** Que la OT no entró: el envío volvió con preguntas, no con un error. */
  titulo: string
  preguntas: PorConfirmarDelCodigo[]
  ponerCodigo: (codigo: string) => void
  irAlCodigo: () => void
}) {
  if (preguntas.length === 0) return null
  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby="codigo-por-confirmar"
      // El margen deja a la vista lo que va justo encima, no siempre el campo: a él lleva «Cambiar el código».
      className="scroll-mt-32 space-y-3 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto"
      data-codigo-por-confirmar
    >
      <p id="codigo-por-confirmar" className="font-medium text-pretty">
        {titulo}
      </p>
      {preguntas.map((p, i) => {
        const dice = `codigo-por-confirmar-${i}`
        return (
          <div key={p.clave} className="space-y-2" data-pregunta-del-codigo>
            <p id={dice} className="break-words text-pretty">
              <ConElCodigo texto={p.dice} codigo={p.codigo} />
            </p>
            <Boton
              type="button"
              variante="secundario"
              tamano="sm"
              className="h-auto min-h-11 max-w-full py-1.5 text-left whitespace-normal sm:h-auto sm:min-h-8"
              aria-describedby={dice}
              onClick={() => (p.usar ? ponerCodigo(p.usar) : irAlCodigo())}
              data-usar-el-codigo-anulado={p.usar ? '' : undefined}
              data-cambiar-el-codigo={p.usar ? undefined : ''}
            >
              {p.usar ? (
                <span className="min-w-0 break-all">
                  Usar <span className="font-mono slashed-zero">{p.usar}</span>
                </span>
              ) : (
                'Cambiar el código'
              )}
            </Boton>
            <label className="flex min-h-11 items-center gap-2 sm:min-h-8">
              <input type="checkbox" name={CASILLA_DEL_CODIGO} value={p.clave} required aria-describedby={dice} className="size-4 shrink-0" />
              <span className="min-w-0 break-words text-pretty">
                <ConElCodigo texto={p.casilla} codigo={p.codigo} />
              </span>
            </label>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Adónde va el cursor cuando el envío vuelve con preguntas: al primer mando de
 * la primera sin contestar. Antes trae la caja a la vista desde su comienzo:
 * con dos preguntas, enfocar la casilla dejaba la primera por encima del borde.
 */
export function primeraPorConfirmar(caja: HTMLDivElement | null) {
  const pendiente = [...(caja?.querySelectorAll<HTMLElement>('[data-pregunta-del-codigo]') ?? [])].find((p) =>
    p.querySelector('input[type="checkbox"]:not(:checked)'),
  )
  if (!pendiente) return null
  caja?.scrollIntoView({ block: 'start' })
  return pendiente.querySelector<HTMLElement>('button, input')
}
