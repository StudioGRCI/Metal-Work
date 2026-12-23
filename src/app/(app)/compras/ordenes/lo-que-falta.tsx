'use client'

import Link from 'next/link'
import { useState } from 'react'

import { useAvisar } from '@/app/(app)/requerimientos/atencion/avisos'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Ventana } from '@/components/ui/ventana'
import type { LoQueFaltaDeLaCompra } from '@/lib/datos/compras-incompletas'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cantidad, fechaHora } from '@/lib/format'
import { cn } from '@/lib/utils'

import { dejarDeEsperarLoQueFalta } from './acciones'

/** Las compras que se ven sin abrir nada; las demás, detrás de «Ver las otras». */
const A_LA_VISTA = 3

/**
 * Lo que falta de las compras que llegaron incompletas, junto por OC. Lo que
 * llega lo recibe Almacén en el Control de compras; aquí Logística dice lo que el
 * proveedor ya no trae, material por material y con su motivo (migración
 * 20270122100000, decisión 11 del dueño).
 *
 * Lo que quedó se dice fuera de la tarjeta, con el cursor (`ConAvisos` en la
 * página): cerrado el último material, la tarjeta se va y se llevaba el aviso.
 */
export function LoQueFalta({ faltantes, puedeDejar }: { faltantes: LoQueFaltaDeLaCompra[]; puedeDejar: boolean }) {
  const porCompra = new Map<string, LoQueFaltaDeLaCompra[]>()
  for (const f of faltantes) porCompra.set(f.compraId, [...(porCompra.get(f.compraId) ?? []), f])
  const compras = [...porCompra.values()]
  const otras = compras.length - A_LA_VISTA
  const lista = (parte: LoQueFaltaDeLaCompra[][], sigue = false) => (
    <ul className="divide-y divide-borde">
      {parte.map((lineas) => (
        <Compra key={lineas[0].compraId} lineas={lineas} puedeDejar={puedeDejar} className={cn('first:pt-0', !sigue && 'last:pb-0')} />
      ))}
    </ul>
  )
  return (
    <>
      {lista(compras.slice(0, A_LA_VISTA), otras > 0)}
      {otras > 0 && (
        <Pliegue titulo={otras === 1 ? 'Ver la otra compra' : `Ver las otras ${otras} compras`} className="border-t border-borde pt-1">
          {lista(compras.slice(A_LA_VISTA))}
        </Pliegue>
      )}
    </>
  )
}

function Compra({ lineas, puedeDejar, className }: { lineas: LoQueFaltaDeLaCompra[]; puedeDejar: boolean; className?: string }) {
  const oc = lineas[0]
  return (
    <li className={cn('py-3', className)} data-incompleta={oc.compra}>
      <p className="text-sm">
        {/* En el teléfono, en su propia línea: dentro de la frase, sus 44 px abrían un hueco entre los renglones. */}
        <a href={`#oc-${oc.compraId}`} className="tabular -my-2 flex min-h-11 w-fit items-center font-semibold text-acento hover:underline sm:my-0 sm:inline-flex sm:min-h-0">
          {oc.compra}
        </a>
        <span className="text-texto-suave">
          <span className="hidden sm:inline"> · </span>
          {oc.proveedor}
          {oc.ultimaLlegada ? <> · llegó una parte el {fechaHora(oc.ultimaLlegada)}</> : ' · Almacén la recibió sin nada'}
        </span>
      </p>
      <ul className="mt-1 space-y-2">
        {lineas.map((l) => (
          <Linea key={l.linea} linea={l} puedeDejar={puedeDejar} />
        ))}
      </ul>
    </li>
  )
}

/**
 * Qué pasa con lo que ya no llega, según para quién era. Lo que se compró para
 * un requerimiento vuelve a «por comprar» solo si todavía no se entregó; el de
 * Administración (RQA) lo compra Administración.
 */
function loQueSigue(l: LoQueFaltaDeLaCompra): { antes: string; atencion: boolean } {
  if (!l.para) return { antes: 'Es para el almacén: si hace falta, vuelve a salir en Reposición de stock.', atencion: false }
  if (!l.deRequerimiento) return { antes: `Es para ${l.para}: si todavía hace falta, cómpralo en otra OC directa.`, atencion: false }
  if (!l.porComprar) {
    return { antes: `${l.para} ya se entregó: a quien lo pidió le llega el aviso, y si todavía le hace falta pide otro requerimiento.`, atencion: false }
  }
  const deAdministracion = l.porComprar.split(', ').every((rq) => rq.startsWith('RQA-'))
  return deAdministracion
    ? { antes: `Lo que le falte a ${l.porComprar} vuelve a «por comprar», y lo compra Administración.`, atencion: false }
    : { antes: `Lo que le falte a ${l.porComprar} vuelve a «por comprar», en Atención de requerimiento.`, atencion: true }
}

function Linea({ linea: l, puedeDejar }: { linea: LoQueFaltaDeLaCompra; puedeDejar: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisar()
  const unidad = l.unidad ? ` ${l.unidad}` : ''
  const sigue = loQueSigue(l)
  return (
    <li className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 text-sm">
        <p className="font-medium break-words">{l.material}</p>
        <p className="text-xs text-texto-suave">
          <span className="tabular text-sm font-semibold text-texto">
            {l.falta === 1 ? 'Falta' : 'Faltan'} {cantidad(l.falta)}
            {unidad}
          </span>{' '}
          de {cantidad(l.comprado)} · para {l.para ?? 'el almacén'}
        </p>
        {l.notaAlmacen && <p className="text-xs break-words text-texto-suave">Almacén anotó: {l.notaAlmacen}</p>}
      </div>
      {puedeDejar && (
        <Boton
          type="button"
          variante="contorno"
          tamano="sm"
          onClick={() => setAbierta(true)}
          aria-label={`Ya no va a llegar: ${l.material}, ${l.compra}`}
          data-ya-no-llega={l.linea}
        >
          Ya no va a llegar
        </Boton>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Ya no va a llegar · ${l.compra}`}
        descripcion={`La OC deja de esperar ${cantidad(l.falta)}${unidad} de ${l.material}. ${sigue.antes} El total de la OC no cambia. No vuelve atrás.`}
      >
        <YaNoLlega
          linea={l}
          alCancelar={() => setAbierta(false)}
          // Si entró, la línea se va al ponerse al día la pantalla, y con ella la ventana y lo que decía.
          alQuedarEnDuda={() =>
            avisar(
              `No llegó la respuesta al cerrar lo que falta de ${l.material} de la ${l.compra}. Si ya no sale en «Llegaron incompletas», quedó cerrado; si sigue ahí, vuelve a intentarlo.`,
              true,
            )
          }
          alTerminar={() => {
            setAbierta(false)
            avisar(
              <>
                Listo: la {l.compra} ya no espera {cantidad(l.falta)}
                {unidad} de {l.material}. Se avisó a quien le toca.
                {sigue.atencion && (
                  <Link href="/requerimientos/atencion" className="flex min-h-11 w-fit items-center font-medium text-acento underline sm:min-h-0">
                    Comprar lo que haga falta en Atención de requerimiento
                  </Link>
                )}
              </>,
            )
          }}
        />
      </Ventana>
    </li>
  )
}

/** El rechazo que es del motivo va en su campo; lo demás, en el pie de la ventana. */
const ES_DEL_MOTIVO = /^(Di por qué ya no llega|El motivo es demasiado largo|Cuenta por qué ya no va a llegar)/

function YaNoLlega({
  linea: l,
  alCancelar,
  alTerminar,
  alQuedarEnDuda,
}: {
  linea: LoQueFaltaDeLaCompra
  alCancelar: () => void
  alTerminar: () => void
  alQuedarEnDuda: () => void
}) {
  // Corrige lo que la tarjeta muestra: la ventana se cierra con la pantalla al día,
  // y mientras tanto ni la X ni Escape la quitan de encima de un envío en camino.
  const { alEnviar, enviando, error } = useEnvio(dejarDeEsperarLoQueFalta, () => alTerminar(), { corrige: true, alQuedarEnDuda })
  const id = `no-llega-${l.linea}`
  const delMotivo = error !== null && ES_DEL_MOTIVO.test(error) ? error : null
  useCursorAlRechazo(enviando, delMotivo, () => document.getElementById(id))
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="linea" value={l.linea} />
      <Campo
        etiqueta="Por qué ya no llega"
        htmlFor={id}
        requerido
        error={delMotivo ?? undefined}
        ayuda={`${l.deRequerimiento ? 'Lo lee quien lo pidió, Almacén y quien lleva el pago.' : 'Lo lee Almacén y quien lleva el pago.'} Al menos 10 caracteres.`}
      >
        <AreaTexto id={id} name="motivo" required minLength={10} maxLength={500} rows={3} placeholder="El proveedor se quedó sin ese material y no lo va a reponer" />
      </Campo>
      <PieDeVentana error={delMotivo ? null : error} enviando={enviando} alCancelar={alCancelar} texto="Ya no va a llegar" />
    </form>
  )
}
