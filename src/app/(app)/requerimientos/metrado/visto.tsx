'use client'

import { Check, Minus, X } from 'lucide-react'
import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { useAlVolverAEsperar, useLoDecidido } from '@/components/ui/lista-que-se-decide'
import { Tarjeta } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import { leerDecisiones, listaDeItems, textoDeDecisiones, type DecisionDelMetrado } from '@/lib/dominio/metrado-rq'
import { useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { autorizarInsumos } from './acciones'

export type InsumoPorAutorizar = {
  item: number
  /** La hora de su sustento: el que se sustentó otra vez es otro pedido. */
  sustentado: string
  /** «40 KG Plancha LAC 3 mm». */
  pedido: string
  /** La cuenta contra el metrado, ya dicha en una frase. */
  cuenta: string
  sustento: string | null
  /** Quién lo sustentó y cuándo. */
  firma: string | null
}

const cual = (i: InsumoPorAutorizar) => `${i.item}@${i.sustentado}`

/** La tarjeta del RQ que espera el visto. La decidida deja de serlo: su fila es la de «Ya autorizados» o la del sustento. */
export function TarjetaDelRq({ id, numero, children }: { id: string; numero: string; children: React.ReactNode }) {
  const { dice } = useLoDecidido(id)
  return (
    <Tarjeta className="overflow-hidden" {...(dice ? {} : { 'data-rq': numero, 'data-fila-de': id })}>
      {children}
    </Tarjeta>
  )
}

const nombrarItems = (items: number[]) => `${items.length === 1 ? 'Ítem' : 'Ítems'} ${listaDeItems(items)}`

/** `OTRO_…`: se decidió con otro sustento, así que la cantidad de la tarjeta puede no ser la decidida. */
type ComoEsta = DecisionDelMetrado | `OTRO_${DecisionDelMetrado}` | null

/** Cómo quedó cada insumo de los que están a la vista, para el que no se decidió aquí o no contestó. */
function comoQuedaron(insumos: { item: number; decision: ComoEsta }[]) {
  const dicen = (['AUTORIZADO', 'RECHAZADO', 'OTRO_AUTORIZADO', 'OTRO_RECHAZADO', null] as const).flatMap((decision) => {
    const items = insumos.filter((i) => i.decision === decision).map((i) => i.item)
    if (items.length === 0) return []
    const uno = items.length === 1
    const que = {
      AUTORIZADO: uno ? 'ya está autorizado' : 'ya están autorizados',
      RECHAZADO: 'sin autorizar',
      OTRO_AUTORIZADO: uno ? 'se sustentó otra vez y ya está autorizado' : 'se sustentaron otra vez y ya están autorizados',
      OTRO_RECHAZADO: uno ? 'se sustentó otra vez y quedó sin autorizar' : 'se sustentaron otra vez y quedaron sin autorizar',
      ESPERA: uno ? 'ya no espera tu visto' : 'ya no esperan tu visto',
    }[decision ?? 'ESPERA']
    return [`${nombrarItems(items)}: ${que}.`]
  })
  return `${dicen.join(' ')}${insumos.some((i) => i.decision?.startsWith('OTRO_')) ? ' Lo que dice esta tarjeta es de antes.' : ''}`
}

/** Lo decidido aquí de una parte del RQ: `suyos`, cada uno con su sustento, y los que se dejaron sin marcar. */
type DeUnaParte = { hecho: string; suyos: InsumoPorAutorizar[]; decision: DecisionDelMetrado; aparte: number[] }

const vuelvenAEsperar = (items: number[]) =>
  `${items.length === 1 ? `El ítem ${items[0]} vuelve` : `Los ítems ${listaDeItems(items)} vuelven`} a esperar tu visto: mira el sustento de ahora.`

/**
 * Lo que se dice bajo los botones tras decidir una parte: cómo quedó y qué falta. El «hecho»
 * vale mientras la base dé esa decisión con el mismo sustento: seguía en verde «Ítem 1
 * autorizado» con el ítem 1 otra vez marcado y pidiendo noventa donde se habían autorizado cinco.
 */
function comoVaLaParte(
  { hecho, suyos, decision, aparte }: DeUnaParte,
  vistos: InsumoPorAutorizar[],
  esperan: InsumoPorAutorizar[],
  vuelven: number[],
  decisionDe: (i: InsumoPorAutorizar) => ComoEsta,
) {
  const ahora = vistos.filter((i) => suyos.some((s) => s.item === i.item))
  const vale = ahora.every((i) => suyos.some((s) => cual(s) === cual(i)) && decisionDe(i) === decision)
  const dicen = [vale ? hecho : comoQuedaron(ahora.filter((i) => !esperan.includes(i)).map((i) => ({ item: i.item, decision: decisionDe(i) })))]
  if (vuelven.length > 0) dicen.push(vuelvenAEsperar(vuelven))
  else if (esperan.length > 0) {
    const uno = esperan.length === 1
    const siguen = uno ? `El ítem ${esperan[0].item} sigue esperando tu visto` : `Los ítems ${listaDeItems(esperan.map((i) => i.item))} siguen esperando tu visto`
    // El que llegó después ya está marcado: pedir que se marque lo desmarcaba.
    const sinMarcar = esperan.every((i) => aparte.includes(i.item))
    dicen.push(`${siguen}${sinMarcar ? `: ${uno ? 'márcalo arriba para decidirlo' : 'márcalos arriba para decidirlos'}` : ''}.`)
  }
  return { vale, texto: dicen.filter(Boolean).join(' ') }
}

/**
 * El visto de Requerimientos a lo que un RQ pide de más. Autorizar va de un toque, con
 * los insumos marcados; no autorizar pide la nota que le llega a quien pidió.
 *
 * Nada de lo decidido se va de su sitio, ni el RQ (`ListaQueSeDecide`) ni, si se
 * autorizó una parte, sus insumos: al irse, los botones del RQ siguiente quedaban donde
 * se había tocado (supervisión 2026-12-23, punto 10). Lo que pasó se dice donde estaban
 * los botones, no arriba de la lista: ahí se llevaba la página de quien iba por el quinto.
 */
export function VistoDelRequerimiento({
  id,
  numero,
  insumos,
  decisiones,
}: {
  id: string
  numero: string
  /** Los que esperan el visto ahora. */
  insumos: InsumoPorAutorizar[]
  /** Lo ya decidido de este RQ, como lo da la base (`textoDeDecisiones`). */
  decisiones: string
}) {
  const { dice, antes, quedo } = useLoDecidido(id)
  // Los que estuvieron a la vista, donde estaban; los que se sustentan después, al final.
  const [recibidos, setRecibidos] = useState(insumos)
  const [vistos, setVistos] = useState(insumos)
  // Lo que contestó cada visto dado aquí, hasta que la pantalla traiga lo de la base.
  const [dados, setDados] = useState<ReadonlyMap<string, DecisionDelMetrado>>(new Map())
  let otroSustento = false
  if (insumos !== recibidos) {
    setRecibidos(insumos)
    const ahora = new Map(insumos.map((i) => [i.item, i]))
    const estaban = new Set(vistos.map((i) => i.item))
    otroSustento = vistos.some((i) => (ahora.get(i.item)?.sustentado ?? i.sustentado) !== i.sustentado)
    setVistos([...vistos.map((i) => ahora.get(i.item) ?? i), ...insumos.filter((i) => !estaban.has(i.item))])
    // El que ya no llega como pendiente, lo dice la base. El que sigue llegando se leyó
    // antes de decidirlo, y no recupera su casilla.
    const pendientes = new Set(insumos.map(cual))
    setDados(new Map([...dados].filter(([c]) => pendientes.has(c))))
  }
  const [parcial, setParcial] = useState<DeUnaParte | null>(null)
  // Todo lo decidido aquí por partes, también antes del último visto: si vuelve a esperar, se dice.
  const [decididos, setDecididos] = useState<ReadonlySet<number>>(new Set())
  // Lo que se desmarcó, no lo marcado: el insumo que vuelve a esperar el visto
  // (sustentado otra vez) llega marcado, y el que queda solo no tiene casilla. Por su
  // ítem: el que se apartó sigue apartado aunque corrijan su sustento entre los dos toques.
  const [desmarcados, setDesmarcados] = useState<ReadonlySet<number>>(new Set())
  const [rechazo, setRechazo] = useState(false)

  const enEspera = new Set(dice ? [] : insumos.map(cual).filter((c) => !dados.has(c)))
  const esperan = vistos.filter((i) => enEspera.has(cual(i)))
  const enLaBase = leerDecisiones(dice?.estado ?? decisiones)
  const decisionDe = (i: InsumoPorAutorizar): ComoEsta => {
    // Si de la tarjeta habla la base (`texto: null`), lo que se contestó aquí ya no vale.
    const aqui = dice?.texto === null ? undefined : dados.get(cual(i))
    if (aqui) return aqui
    const base = enLaBase.get(i.item)
    return base ? (base.sustentado === i.sustentado ? base.decision : `OTRO_${base.decision}`) : null
  }

  const alTerminar = (r: { mensaje?: string; datos?: { items: number[]; decision: DecisionDelMetrado } }) => {
    setRechazo(false)
    if (!r.datos) return
    const { items, decision } = r.datos
    const suyos = new Map(dados)
    for (const i of vistos) if (items.includes(i.item)) suyos.set(cual(i), decision)
    setDados(suyos)
    // Tras autorizar lo marcado, lo que se dejó fuera sigue fuera: volvía marcado y con
    // el botón listo, y el segundo toque autorizaba justo lo que se había apartado.
    if (decision === 'RECHAZADO') setDesmarcados(new Set())
    const faltan = esperan.map((i) => i.item).filter((item) => !items.includes(item))
    if (faltan.length > 0) {
      setDecididos(new Set([...decididos, ...items]))
      const hecho = decision === 'AUTORIZADO' ? `${nombrarItems(items)} ${items.length === 1 ? 'autorizado' : 'autorizados'}.` : (r.mensaje ?? '')
      setParcial({ hecho, suyos: vistos.filter((i) => items.includes(i.item)), decision, aparte: decision === 'AUTORIZADO' ? faltan : [] })
      return
    }
    const estado = new Map(leerDecisiones(decisiones))
    for (const i of vistos) {
      const suya = suyos.get(cual(i))
      if (suya) estado.set(i.item, { decision: suya, sustentado: i.sustentado })
    }
    quedo({ texto: r.mensaje ?? '', estado: textoDeDecisiones(estado) })
  }
  const autorizar = useEnvio(autorizarInsumos, alTerminar, { documento: `${id}:si` })
  const noAutorizar = useEnvio(autorizarInsumos, alTerminar, { documento: `${id}:no` })
  useAlVolverAEsperar(dice, () => {
    autorizar.limpiar()
    noAutorizar.limpiar()
    setParcial(null)
    setDecididos(new Set())
    setRechazo(false)
  })
  // El rechazo de lo que se tocó antes («ya está autorizado») no es del sustento de ahora.
  if (otroSustento) {
    autorizar.limpiar()
    noAutorizar.limpiar()
  }
  const conCasillas = vistos.length > 1
  const elegidos = conCasillas ? esperan.filter((i) => !desmarcados.has(i.item)) : esperan
  const ocupado = autorizar.enviando || noAutorizar.enviando
  const marcar = (item: number, si: boolean) =>
    setDesmarcados((previo) => {
      const nuevo = new Set(previo)
      if (si) nuevo.delete(item)
      else nuevo.add(item)
      return nuevo
    })
  const ocultos = elegidos.map((i) => <input key={i.item} type="hidden" name="item" value={i.item} />)
  const vuelven = esperan.filter((i) => decididos.has(i.item)).map((i) => i.item)
  const deParte = parcial && comoVaLaParte(parcial, vistos, esperan, vuelven, decisionDe)
  const todoAutorizado = vistos.every((i) => decisionDe(i) === 'AUTORIZADO')

  return (
    <>
      <ul className="divide-y divide-borde border-t border-borde">
        {vistos.map((i) => {
          const espera = enEspera.has(cual(i))
          const casilla = `visto-${id}-${i.item}`
          return (
            <li key={i.item} className="flex gap-1 px-2 py-1 sm:px-4 sm:py-3" {...(espera ? { 'data-por-autorizar': i.item } : { 'data-ya-decidido': i.item })}>
              {/* En el teléfono la casilla se toca con el dedo: la zona mide 44 px. */}
              {conCasillas &&
                (espera ? (
                  <label htmlFor={casilla} className="flex size-11 shrink-0 cursor-pointer items-start justify-center pt-3 sm:size-auto sm:pt-1 sm:pr-2">
                    <input
                      type="checkbox"
                      id={casilla}
                      className="size-4 accent-[var(--acento)]"
                      checked={!desmarcados.has(i.item)}
                      disabled={ocupado}
                      onChange={(e) => marcar(i.item, e.target.checked)}
                      aria-describedby={`${casilla}-cuenta`}
                    />
                  </label>
                ) : (
                  <MarcaDelVisto decision={decisionDe(i)} />
                ))}
              <div className={`min-w-0 flex-1 space-y-0.5 py-2 text-sm sm:py-0 ${conCasillas ? '' : 'px-2 sm:px-0'}`}>
                <label htmlFor={conCasillas && espera ? casilla : undefined} className="block break-words text-texto">
                  <span className="tabular font-semibold">Ítem {i.item} ·</span> {i.pedido}
                </label>
                <p id={`${casilla}-cuenta`} className="text-xs text-texto-suave">
                  {i.cuenta}
                </p>
                {i.sustento && (
                  <p className="text-sm break-words text-texto">
                    <span className="font-medium">Sustento:</span> {i.sustento}
                    {i.firma && <span className="text-xs text-texto-tenue"> · {i.firma}</span>}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {dice ? (
        <div className="border-t border-borde px-4 py-3" data-decidida={numero}>
          <AvisoEnfocado
            soloSiQuedoSuelto
            sinQuitarloAOtroAviso={dice.texto === null}
            sinMoverLaPagina
            className={todoAutorizado ? undefined : 'text-texto'}
          >
            {/* El número ya está arriba: quien escucha llega aquí sin él. A la vista, eran tres renglones donde cabían los botones. */}
            <span className="sr-only">{numero}: </span>
            {dice.texto ?? comoQuedaron(vistos.map((i) => ({ item: i.item, decision: decisionDe(i) })))}
          </AvisoEnfocado>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            setParcial(null)
            autorizar.alEnviar(e)
          }}
          className="flex flex-wrap items-center gap-2 border-t border-borde px-4 py-3"
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="autoriza" value="si" />
          {ocultos}
          <Boton type="submit" tamano="sm" cargando={autorizar.enviando} disabled={elegidos.length === 0 || noAutorizar.enviando}>
            {/* La rueda ocupa su lugar: con los dos, «No autorizar» se corría. */}
            {!autorizar.enviando && <Check aria-hidden className="size-4" />}
            {esperan.length > 1 && elegidos.length > 0
              ? `Autorizar ${elegidos.length === esperan.length ? 'todos' : elegidos.length === 1 ? 'el marcado' : `los ${elegidos.length} marcados`}`
              : 'Autorizar'}
          </Boton>
          <Boton
            type="button"
            tamano="sm"
            variante="contornoPeligro"
            disabled={elegidos.length === 0 || ocupado}
            onClick={() => {
              setParcial(null)
              setRechazo(true)
            }}
          >
            <X aria-hidden className="size-4" />
            No autorizar
          </Boton>
          {elegidos.length === 0 && !parcial && <p className="text-xs text-texto-suave">{esperan.length > 1 ? 'Marca al menos un insumo.' : 'Marca el insumo que falta.'}</p>}
          {deParte && (
            <AvisoEnfocado
              soloSiQuedoSuelto
              sinMoverLaPagina
              className={cn('basis-full', vuelven.length > 0 ? 'text-aviso' : !(deParte.vale && parcial.decision === 'AUTORIZADO') && 'text-texto')}
              {...(vuelven.length > 0 ? { 'data-vuelve-a-esperar': numero } : {})}
            >
              {deParte.texto}
            </AvisoEnfocado>
          )}
          {(antes !== null || vuelven.length > 0) && !parcial && (
            <p className="basis-full text-sm text-aviso" data-vuelve-a-esperar={numero}>
              {vuelven.length > 0 ? vuelvenAEsperar(vuelven) : 'Vuelve a esperar tu visto: mira el sustento de ahora.'}
            </p>
          )}
          {autorizar.error && (
            <AvisoEnfocado rol="alert" className="basis-full">
              {autorizar.error}
            </AvisoEnfocado>
          )}
        </form>
      )}

      <Ventana
        abierta={rechazo && !dice}
        alCerrar={() => setRechazo(false)}
        titulo={`No autorizar · ${numero}`}
        descripcion={`${elegidos.length === 1 ? `El ítem ${elegidos[0]?.item} no se compra ni sale` : `Los ítems ${listaDeItems(elegidos.map((i) => i.item))} no se compran ni salen`} del almacén. A quien pidió le llega tu nota para que vuelva a sustentar, o se corrija la cantidad.`}
        ancho="md"
      >
        <form onSubmit={noAutorizar.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="autoriza" value="no" />
          {ocultos}
          <Campo etiqueta="Por qué no" htmlFor={`visto-nota-${id}`} requerido>
            <AreaTexto
              id={`visto-nota-${id}`}
              name="nota"
              rows={3}
              required
              minLength={10}
              maxLength={500}
              placeholder="Por ejemplo: el plano P-03 R2 no cambió el travesaño; pide lo del metrado."
            />
          </Campo>
          {noAutorizar.error && <AvisoEnfocado rol="alert">{noAutorizar.error}</AvisoEnfocado>}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setRechazo(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={noAutorizar.enviando}>
              No autorizar
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/** En el lugar de la casilla y del mismo tamaño, para que nada se corra. */
function MarcaDelVisto({ decision }: { decision: ComoEsta }) {
  const [Icono, texto, tono] =
    decision === 'AUTORIZADO'
      ? [Check, 'Autorizado', 'text-exito']
      : decision === 'RECHAZADO'
        ? [X, 'Sin autorizar', 'text-peligro']
        : [Minus, decision === null ? 'Ya no espera tu visto' : 'Se decidió con otro sustento', 'text-texto-suave']
  return (
    <span className="flex size-11 shrink-0 items-start justify-center pt-3 sm:size-auto sm:pt-1 sm:pr-2" title={texto} data-marca={decision ?? ''}>
      <Icono aria-hidden className={`size-4 ${tono}`} />
      <span className="sr-only">{texto}</span>
    </span>
  )
}
