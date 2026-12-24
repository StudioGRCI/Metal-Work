'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, useLoDecidido } from '@/components/ui/lista-que-se-decide'
import { SinDatos } from '@/components/ui/tabla'
import type { EntregaPorValidar, IngresoValidado, LineaPorValidar } from '@/lib/datos/ingresos-por-validar'
import { partesDeNombreDeOc } from '@/lib/dominio/adquisiciones'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cantidad, fecha, fechaHora } from '@/lib/format'
import { cn } from '@/lib/utils'

import { validarIngresosCompra } from './acciones'

/** Una línea con lo que se escribió en ella. */
type LineaEnPantalla = LineaPorValidar & { valor: string; menos: boolean; conObservacion: boolean }

/** Lo que dice la cabecera de la ya validada, donde iban los días que esperaba. */
const COMO_QUEDO = {
  VALIDADO: { etiqueta: 'Validada', tono: 'exito' },
  OBSERVADO: { etiqueta: 'Con observación', tono: 'aviso' },
  FALTA: { etiqueta: 'Falta una parte', tono: 'aviso' },
} as const
const YA_NO_ESPERA = { etiqueta: 'Ya no espera', tono: 'neutro' } as const

/** Cómo quedó la que no se validó aquí: lo hizo otra persona, o la respuesta no llegó. */
const LO_DICE_LA_BASE: Record<IngresoValidado, string> = {
  VALIDADO: 'ya se validó y está en el kardex con su saldo.',
  OBSERVADO: 'ya se validó, con una observación que le llegó a Logística.',
  FALTA: 'ya se validó lo que llegó; falta una parte.',
}

/**
 * La bandeja: una compra por bloque. La que se valida se queda en su sitio y dice ahí
 * cómo quedó (`ListaQueSeDecide`): antes se iba y la siguiente subía a su lugar, con
 * «Validar ingreso» donde se había tocado; el segundo toque daba por recibida otra
 * compra completa, sin que nadie la contara (supervisión 2026-12-23, punto 10).
 * Quien solo consulta no decide nada: ve lo que espera ahora.
 */
export function BandejaPorValidar({ entregas, validadas, puedeValidar, abreOt }: {
  entregas: EntregaPorValidar[]
  /** Cómo quedaron las que se validaron hace poco, por su id (`ingresosRecienValidados`). */
  validadas: Record<string, { estado: IngresoValidado }>
  puedeValidar: boolean
  abreOt: boolean
}) {
  const vacia = <SinDatos compacto titulo="Nada por validar" descripcion="Cuando el conductor deje una compra en almacén, aparecerá aquí y te llegará un aviso." />
  const bloque = (e: EntregaPorValidar) => <EntregaParaValidar key={e.compraId} entrega={e} puedeValidar={puedeValidar} abreOt={abreOt} />
  return (
    <div className="space-y-3">
      {puedeValidar ? (
        <ListaQueSeDecide
          filas={entregas.map((e) => ({
            id: e.compraId,
            pedido: e.dejadoEn,
            muestra: e.lineas.map((l) => `${l.materialId} ${l.cantidad}`).join('|'),
            nodo: bloque(e),
          }))}
          comoQuedaron={validadas}
          vacia={vacia}
        />
      ) : entregas.length === 0 ? vacia : entregas.map(bloque)}
    </div>
  )
}

/**
 * Lo que el conductor dejó en almacén, una compra por bloque. Viene lleno con
 * lo que dejó: si llegó todo, basta «Validar ingreso». Si llegó menos, se
 * corrige la cantidad y se cuenta qué faltó; esa línea queda observada para
 * Logística y lo que sí llegó entra igual al kardex.
 */
function EntregaParaValidar({ entrega, puedeValidar, abreOt }: {
  entrega: EntregaPorValidar
  puedeValidar: boolean
  /** Almacén ya no abre la OT (2026-10-15): el número queda como referencia. */
  abreOt: boolean
}) {
  // Lo que se escribe en cada línea: la cantidad decide si pide observación. Validada, es lo que se lee.
  const [llego, setLlego] = useState<Record<string, string>>({})
  const [observar, setObservar] = useState<Record<string, boolean>>({})
  const [notas, setNotas] = useState<Record<string, string>>({})
  const [guia, setGuia] = useState('')
  const prefijo = `pv-${entrega.compraId.slice(0, 8)}`
  const { dice, quedo } = useLoDecidido(entrega.compraId)
  // La base la da nombrada entera; el título lleva el número y la referencia va debajo.
  const oc = partesDeNombreDeOc(entrega.referencia)
  const lineas = entrega.lineas.map((l) => {
    const valor = llego[l.id] ?? String(l.cantidad)
    const menos = valor !== '' && Number(valor) < l.cantidad
    return { ...l, valor, menos, conObservacion: menos || Boolean(observar[l.id]) }
  })
  const faltaAlgo = lineas.some((l) => l.conObservacion)
  const { alEnviar, enviando, error } = useEnvio(validarIngresosCompra,
    (r) => quedo({
      texto: `${entrega.referencia}: ${r.mensaje ?? 'ingreso validado.'}`,
      // Una observación sobre algo que llegó completo no deja nada por recibir.
      estado: lineas.some((l) => l.menos) ? 'FALTA' : faltaAlgo ? 'OBSERVADO' : 'VALIDADO',
    }))

  const aviso = useRef<HTMLParagraphElement>(null)
  // Los campos van apagados mientras se envía, y el cursor se les iba.
  useCursorAlRechazo(enviando, error, () => aviso.current)

  const quedoComo = dice && (COMO_QUEDO[dice.estado as IngresoValidado] ?? YA_NO_ESPERA)
  const cabecera = (
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-borde px-4 py-3">
      <div className="min-w-0">
        <h3 id={`${prefijo}-titulo`} className="text-sm font-semibold text-texto">
          {oc.numero ?? 'OC sin número'} · <span className="font-normal">{entrega.proveedor}</span>
        </h3>
        {oc.referencia && <p className="text-xs text-texto-suave">Ref. del proveedor: {oc.referencia}</p>}
        <p className="text-xs text-texto-suave">
          Dejado {fechaHora(entrega.dejadoEn)}{entrega.dejadoPor ? ` por ${entrega.dejadoPor}` : ''}
          {entrega.recogidoEn ? ` · recogido ${fechaHora(entrega.recogidoEn)}` : ''}
          {entrega.fechaEsperada && <span className="whitespace-nowrap"> · se esperaba el {fecha(entrega.fechaEsperada)}</span>}
        </p>
      </div>
      <span className="flex flex-wrap items-center gap-1">
        {quedoComo ? (
          <Insignia tono={quedoComo.tono}>{quedoComo.etiqueta}</Insignia>
        ) : (
          // Cuánto lleva esperando que Almacén la valide, desde que el conductor la dejó (plan 2, entrega 2.3).
          <DiasEnEspera dias={entrega.dias} desde={entrega.dejadoEn} quien="Almacén" />
        )}
        <Insignia tono={entrega.directa ? 'info' : 'neutro'}>{entrega.directa ? 'Compra para stock' : 'Compra de OT'}</Insignia>
      </span>
    </div>
  )
  const material = (l: LineaEnPantalla) => (
    <>
      <p className="text-sm font-medium text-texto">{l.descripcion}</p>
      <p className="text-xs text-texto-suave">
        <span className="font-mono">{l.codigo}</span> · dejó {cantidad(l.cantidad)} {l.unidad ?? ''}
        {l.ordenId && l.ordenNumero && (
          <> · {abreOt ? <Link href={`/ordenes/${l.ordenId}?vista=materiales`} className="text-acento hover:underline">OT {l.ordenNumero}</Link> : `OT ${l.ordenNumero}`}</>
        )}
      </p>
    </>
  )

  if (dice) {
    // Sin formulario: nada que enviar ni que corregir aquí. Lo escrito queda como lectura, en su lugar.
    const aqui = dice.texto !== null
    const faltaDe = dice.estado === 'FALTA' ? (oc.numero ?? oc.referencia ?? entrega.referencia) : null
    return (
      <section className="flex flex-col rounded-[var(--radius-base)] border border-borde bg-superficie" aria-labelledby={`${prefijo}-titulo`} data-decidida={entrega.referencia}>
        {cabecera}
        <ul className="divide-y divide-borde">
          {lineas.map((l) => (
            <li key={l.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
              <div className="min-w-0">
                {material(l)}
                {aqui && l.conObservacion && <YaEscrito rotulo={l.menos ? 'Qué faltó' : 'Observación'} className="mt-2">{notas[l.id]}</YaEscrito>}
              </div>
              {aqui && <YaEscrito rotulo="Llegó" className="tabular font-medium sm:text-right">{cantidad(Number(l.valor))} {l.unidad ?? ''}</YaEscrito>}
            </li>
          ))}
        </ul>
        <div className="flex flex-1 flex-col justify-between gap-3 border-t border-borde px-4 py-3 sm:flex-row">
          {aqui && <YaEscrito rotulo="Guía de remisión" className="sm:w-64 sm:shrink-0">{guia.trim() || `Sin guía: va con ${entrega.referencia}.`}</YaEscrito>}
          <div className="flex flex-col justify-end gap-1 sm:flex-1">
            {faltaDe && (
              <p className="text-sm text-texto">
                Cuando llegue lo que falta, recíbelo en el{' '}
                <Link href={`/almacen/compras?vista=pendientes&q=${encodeURIComponent(faltaDe)}`} className="font-medium text-acento underline">
                  Control de compras
                </Link>
                .
              </p>
            )}
            {/* Al final y con el alto del botón, que estaba ahí: el segundo toque cae en él. Con el enlace en su lugar, abría otra pantalla. */}
            <AvisoEnfocado soloSiQuedoSuelto sinQuitarloAOtroAviso={!aqui} sinMoverLaPagina className={cn('flex min-h-11 items-center sm:min-h-9', !aqui && 'text-texto')}>
              {dice.texto ?? `${entrega.referencia}: ${LO_DICE_LA_BASE[dice.estado as IngresoValidado] ?? 'ya no espera que la valides.'}`}
            </AvisoEnfocado>
          </div>
        </div>
      </section>
    )
  }

  return (
    <form onSubmit={alEnviar} className="rounded-[var(--radius-base)] border border-borde bg-superficie" aria-labelledby={`${prefijo}-titulo`} data-fila-de={entrega.compraId}>
      <input type="hidden" name="compra_id" value={entrega.compraId} />
      {cabecera}

      <ul className="divide-y divide-borde">
        {lineas.map((l) => (
          <li key={l.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
            <input type="hidden" name="linea" value={l.id} />
            <div className="min-w-0">
              {material(l)}
              {l.conObservacion && (
                <Campo etiqueta={l.menos ? 'Qué faltó' : 'Observación'} htmlFor={`${prefijo}-obs-${l.id}`} requerido className="mt-2">
                  <AreaTexto id={`${prefijo}-obs-${l.id}`} name={`observacion_${l.id}`} required minLength={10} maxLength={500}
                    placeholder={l.menos ? 'Ej.: llegaron 8 planchas, el proveedor quedó en mandar 2 el lunes' : 'Ej.: dos planchas llegaron dobladas en el borde'}
                    value={notas[l.id] ?? ''} onChange={(e) => setNotas((s) => ({ ...s, [l.id]: e.target.value }))}
                    disabled={!puedeValidar || enviando} />
                </Campo>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2 sm:justify-end">
              <Campo etiqueta={`Llegó${l.unidad ? ` (${l.unidad})` : ''}`} htmlFor={`${prefijo}-cant-${l.id}`} className="w-32">
                <Entrada id={`${prefijo}-cant-${l.id}`} name={`cantidad_${l.id}`} type="number" inputMode="decimal"
                  min={0} max={l.cantidad} step="0.001" required value={l.valor} disabled={!puedeValidar || enviando}
                  onChange={(e) => setLlego((s) => ({ ...s, [l.id]: e.target.value }))} className="tabular text-right" />
              </Campo>
              {puedeValidar && !l.menos && (
                <Boton type="button" variante="fantasma" tamano="sm" aria-pressed={Boolean(observar[l.id])} disabled={enviando}
                  onClick={() => setObservar((s) => ({ ...s, [l.id]: !s[l.id] }))}>
                  {observar[l.id] ? 'Quitar observación' : 'Observar'}
                </Boton>
              )}
            </div>
          </li>
        ))}
      </ul>

      {puedeValidar ? (
        <div className="flex flex-wrap items-end gap-3 border-t border-borde px-4 py-3">
          <Campo etiqueta="Guía de remisión" htmlFor={`${prefijo}-guia`} ayuda={`Vacío: queda con ${entrega.referencia}.`} className="w-full sm:w-64">
            <Entrada id={`${prefijo}-guia`} name="documento" maxLength={100} autoComplete="off" disabled={enviando} value={guia} onChange={(e) => setGuia(e.target.value)} />
          </Campo>
          <Boton type="submit" cargando={enviando} variante={faltaAlgo ? 'contorno' : 'primario'}>
            {faltaAlgo ? 'Validar con observación' : 'Validar ingreso'}
          </Boton>
          {error && <p ref={aviso} tabIndex={-1} role="alert" className="w-full text-sm text-peligro outline-none">{error}</p>}
        </div>
      ) : (
        <p className="border-t border-borde px-4 py-3 text-xs text-texto-suave">Lo valida quien recibe en Almacén.</p>
      )}
    </form>
  )
}

/** Lo que se escribió en un campo, ya enviado: en su lugar y con su alto, para que el bloque se lea sin huecos. */
function YaEscrito({ rotulo, className, children }: { rotulo: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('space-y-1.5 text-sm text-texto', className)}>
      <p className="text-xs font-medium text-texto-suave">{rotulo}</p>
      <p className="min-h-11 [overflow-wrap:anywhere] sm:min-h-9">{children}</p>
    </div>
  )
}
