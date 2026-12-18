'use client'

import { ArrowLeftRight } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { cambiarClienteDeLaOt } from './acciones-cambio-cliente'

export type VentaParaCambio = { id: string; numero: string; cliente: string }
export type OtParaIntercambio = {
  id: string; numero: string; cliente: string; cotizacion: string; codigo: string | null
  fechaEntrega: string | null; version: string; avance: number | null; traba: string | null
}

type Camino = 'venta' | 'intercambio'

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'
const SIN_LEER = 'no-se-pudo-leer'

/** «2950-2026 · CLIENTE B · código X · 35 %»: lo que distingue a cada OT en la lista. */
function nombreDeOt(o: OtParaIntercambio) {
  return [o.numero, o.cliente, o.codigo ? `código ${o.codigo}` : null, o.avance === null ? null : `${Math.round(o.avance)} %`]
    .filter(Boolean).join(' · ')
}

/** La lista de las OT que no se ofrecen, cada una con su porqué. */
function ListaDeTrabadas({ ots }: { ots: OtParaIntercambio[] }) {
  return (
    <ul className="space-y-2 text-sm text-texto">
      {ots.map((o) => (
        <li key={o.id} className="text-pretty">
          <span className="font-medium">{nombreDeOt(o)}</span>
          <span className="block text-texto-suave">{o.traba}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * «Cambiar de cliente» (entrega 3 del plan «Crear las OT dentro del sistema»):
 * Administración cambia el cliente de la unidad de la OT, por ejemplo la
 * carrocería al 90 % que otro cliente necesita con más prisa. Dos caminos:
 *
 *   * Pasar a otra venta: la unidad pasa a la cotización aprobada de otro
 *     cliente que todavía espera su OT; la venta de antes sigue viva.
 *   * Intercambiar con otra OT de la misma carrocería (parte 2, migración
 *     20261227100000): la unidad de esta OT pasa al cliente de la otra y la de
 *     la otra, a este. Las dos se mueven juntas o ninguna.
 *
 * El número de cada OT y su código no cambian, y cada área que trabaja la
 * unidad recibe el aviso para marcar «Enterado».
 */
export function CambiarCliente({ orden, ventas, ots = [], traba = null, conVenta = true, avance = null }: {
  orden: { id: string; numero: string; actualizado_en: string; cliente: string | null; fecha_entrega: string | null }
  ventas: VentaParaCambio[]
  /** Las OT para intercambiar, o «no se pudo leer». */
  ots?: OtParaIntercambio[] | typeof SIN_LEER
  /** Lo que la base rechazaría al enviar (liberación, entrega, factura, otra OT viva), con sus palabras. */
  traba?: string | null
  /** La OT vino de una cotización: su venta sigue viva y espera otra OT, o pasa a la otra OT en el intercambio. */
  conVenta?: boolean
  /** El avance de esta OT, para compararlo con el de la OT que se elige; null si no se leyó. */
  avance?: number | null
}) {
  const [abierta, abrir] = useState(false)
  const otsLibres = ots === SIN_LEER ? [] : ots.filter((o) => !o.traba)
  const otsTrabadas = ots === SIN_LEER ? [] : ots.filter((o) => o.traba)
  // Sin venta que espere su OT y con alguna OT libre, el camino que sirve es el intercambio.
  const caminoInicial: Camino = ventas.length === 0 && otsLibres.length > 0 && conVenta ? 'intercambio' : 'venta'
  const [camino, elegirCamino] = useState<Camino>(caminoInicial)
  const [elegida, elegir] = useState('')
  const [otraElegida, elegirOtra] = useState('')
  const [mensaje, avisar] = useState<{ texto: string; aMedias: boolean } | null>(null)
  // Corrige lo que la OT muestra: se cierra con la OT ya al día.
  const { alEnviar, enviando, error } = useEnvio(cambiarClienteDeLaOt, (r) => {
    abrir(false)
    elegir('')
    elegirOtra('')
    avisar({ texto: r.mensaje ?? 'Cliente cambiado.', aMedias: Boolean(r.datos?.pdfPendiente) })
  }, { corrige: true })
  const venta = ventas.find((v) => v.id === elegida)
  const otra = otsLibres.find((o) => o.id === otraElegida)
  const antes = orden.cliente ?? 'el cliente de ahora'
  const conPunto = (s: string) => (s.endsWith('.') ? s : `${s}.`)
  // Lo que traba a la OT elegida llega después de elegirla (se liberó, se facturó
  // mientras tanto): lo inmediato es elegir otra.
  const errorDelCambio = otra && error?.startsWith(`OT ${otra.numero}:`)
    ? `Elige otra OT, o resuelve esto primero. ${error}`
    : error

  const puedeEnviar = !traba && (camino === 'venta' ? ventas.length > 0 : conVenta && otsLibres.length > 0)

  return (
    <>
      <Boton variante="secundario" tamano="sm" onClick={() => { avisar(null); elegirCamino(caminoInicial); abrir(true) }} data-cambiar-cliente>
        <ArrowLeftRight aria-hidden className="size-4" />
        Cambiar de cliente
      </Boton>
      {/* Al final del renglón, no entre los botones: con «basis-full» partía la fila. */}
      <p role="status" className={mensaje ? `order-last basis-full py-2 text-sm ${mensaje.aMedias ? 'text-aviso' : 'text-exito'}` : 'sr-only'}>
        {mensaje?.texto}
      </p>
      <Ventana abierta={abierta} alCerrar={() => { if (!enviando) abrir(false) }} titulo={`Cambiar de cliente la OT ${orden.numero}`}>
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="orden_id" value={orden.id} />
          <input type="hidden" name="version" value={orden.actualizado_en} />
          <input type="hidden" name="camino" value={camino} />
          <fieldset disabled={enviando} className="min-w-0 space-y-3">
            {traba ? (
              <>
                <p className="text-sm text-texto-suave text-pretty">
                  La unidad pasa a otro cliente. La OT conserva su número y su código interno.
                </p>
                <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto text-pretty" data-traba-del-cambio>
                  {traba === SIN_LEER
                    ? 'No se pudo revisar si algo traba el cambio de esta OT. Vuelve a cargar la pantalla en un momento.'
                    : traba}
                </p>
              </>
            ) : (
              <>
                <fieldset className="space-y-2" data-camino-del-cambio>
                  <legend className="mb-2 text-xs font-medium text-texto-suave">
                    ¿Cómo cambia de cliente?<span className="ml-0.5 text-peligro">*</span>
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className={OPCION}>
                      <input type="radio" name="camino_elegido" value="venta" checked={camino === 'venta'}
                        onChange={() => elegirCamino('venta')} className={RADIO} data-camino="venta" />
                      <span>
                        <span className="font-medium">Pasar a otra venta</span>
                        <span className="block text-xs text-texto-suave">A la cotización aprobada de otro cliente que todavía espera su OT.</span>
                      </span>
                    </label>
                    <label className={OPCION}>
                      <input type="radio" name="camino_elegido" value="intercambio" checked={camino === 'intercambio'}
                        onChange={() => elegirCamino('intercambio')} className={RADIO} data-camino="intercambio" />
                      <span>
                        <span className="font-medium">Intercambiar con otra OT</span>
                        <span className="block text-xs text-texto-suave">Con la OT de otro cliente, de la misma carrocería: cada una pasa al cliente de la otra.</span>
                      </span>
                    </label>
                  </div>
                </fieldset>

                {camino === 'venta' ? (
                  ventas.length === 0 ? (
                    <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-sin-ventas>
                      No hay una cotización aprobada de otro cliente, de esta carrocería, que espere su OT. Ventas la sube y Gerencia la aprueba primero
                      {conVenta && otsLibres.length > 0 ? ', o intercambia la unidad con otra OT.' : '.'}
                    </p>
                  ) : (
                    <Campo etiqueta="Cotización aprobada del nuevo cliente" htmlFor="cambio-venta" requerido
                      ayuda="Las cotizaciones aprobadas de esta carrocería que todavía esperan su OT.">
                      <Seleccion id="cambio-venta" name="cotizacion_id" required value={elegida} onChange={(e) => elegir(e.target.value)}>
                        <option value="">Elige la cotización</option>
                        {ventas.map((v) => <option key={v.id} value={v.id}>{v.numero} · {v.cliente}</option>)}
                      </Seleccion>
                    </Campo>
                  )
                ) : !conVenta ? (
                  <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-sin-ots>
                    Esta OT no viene de una cotización: no tiene venta que darle a la otra OT. Pásala a otra venta.
                  </p>
                ) : ots === SIN_LEER ? (
                  <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto text-pretty" data-sin-ots>
                    No se pudieron leer las OT para intercambiar. Vuelve a cargar la pantalla en un momento.
                  </p>
                ) : otsLibres.length === 0 ? (
                  <>
                    <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-sin-ots>
                      {otsTrabadas.length === 0
                        ? 'No hay otra OT de esta carrocería, de otro cliente y con su venta aprobada, que siga en el taller.'
                        : 'Las OT de esta carrocería de otros clientes tienen algo que resolver antes:'}
                    </p>
                    {otsTrabadas.length > 0 && <div data-ots-trabadas=""><ListaDeTrabadas ots={otsTrabadas} /></div>}
                  </>
                ) : (
                  <>
                    <Campo etiqueta="OT con la que se intercambia" htmlFor="cambio-otra" requerido
                      ayuda="Las OT de esta carrocería de otros clientes, con su venta aprobada, la menos avanzada primero.">
                      <Seleccion id="cambio-otra" name="otra_id" required value={otraElegida} onChange={(e) => elegirOtra(e.target.value)}>
                        <option value="">Elige la OT</option>
                        {otsLibres.map((o) => <option key={o.id} value={o.id}>{nombreDeOt(o)}</option>)}
                      </Seleccion>
                    </Campo>
                    {/* En el teléfono la lista corta el código y el avance, que es lo que decide. */}
                    {otra && (
                      <dl className="grid gap-x-4 gap-y-3 rounded-[var(--radius-base)] border border-borde p-3 text-sm text-texto sm:grid-cols-2"
                        data-ot-elegida>
                        <ConRotulo rotulo="Cliente">{otra.cliente}</ConRotulo>
                        <ConRotulo rotulo="Código interno">{otra.codigo ?? 'Sin código'}</ConRotulo>
                        <ConRotulo rotulo="Avance">
                          <span className="tabular">{otra.avance === null ? 'Sin avance' : `${Math.round(otra.avance)} %`}</span>
                          {avance !== null && (
                            <span className="block text-texto-suave">
                              Esta OT: <span className="tabular">{Math.round(avance)} %</span>
                            </span>
                          )}
                        </ConRotulo>
                        <ConRotulo rotulo="Entrega comprometida">{otra.fechaEntrega ? fecha(otra.fechaEntrega) : 'Sin fecha'}</ConRotulo>
                        <ConRotulo rotulo="Cotización">{otra.cotizacion}</ConRotulo>
                      </dl>
                    )}
                    {otsTrabadas.length > 0 && (
                      <Pliegue titulo={otsTrabadas.length === 1 ? 'Por qué 1 OT no se ofrece' : `Por qué ${otsTrabadas.length} OT no se ofrecen`}
                        enCaja data-ots-trabadas="">
                        <ListaDeTrabadas ots={otsTrabadas} />
                      </Pliegue>
                    )}
                    {otra && <input type="hidden" name="version_otra" value={otra.version} />}
                  </>
                )}

                {/* Sin qué elegir no se pide lo demás: se escribía para nada. */}
                {puedeEnviar && camino === 'venta' && (
                  <Campo etiqueta="Fecha de entrega al nuevo cliente" htmlFor="cambio-fecha" requerido>
                    <Entrada id="cambio-fecha" name="fecha_entrega" type="date" required defaultValue={orden.fecha_entrega ?? ''} />
                  </Campo>
                )}
                {puedeEnviar && camino === 'intercambio' && otra && (
                  // Cada fecha arranca con la que tenía la otra OT: el cliente que recibe la
                  // unidad avanzada la tenía comprometida en su fecha, y el otro en la suya.
                  <div key={otra.id} className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta={`Entrega de la OT ${orden.numero} a ${otra.cliente}`} htmlFor="cambio-fecha" requerido>
                      <Entrada id="cambio-fecha" name="fecha_entrega" type="date" required defaultValue={otra.fechaEntrega ?? orden.fecha_entrega ?? ''} />
                    </Campo>
                    <Campo etiqueta={`Entrega de la OT ${otra.numero} a ${antes}`} htmlFor="cambio-fecha-otra" requerido>
                      <Entrada id="cambio-fecha-otra" name="fecha_entrega_otra" type="date" required defaultValue={orden.fecha_entrega ?? otra.fechaEntrega ?? ''} />
                    </Campo>
                  </div>
                )}
                {puedeEnviar && (
                  <Campo etiqueta="Motivo del cambio" htmlFor="cambio-motivo" requerido
                    ayuda={camino === 'intercambio'
                      ? 'Lo leen en el aviso Diseño, el taller, Almacén, Requerimientos, Calidad, Trámites, quien vendió cada una, Contabilidad, Tesorería y Gerencia. Los trámites de cada unidad se quedan a nombre de su cliente de antes.'
                      : 'Lo leen todas las áreas en el aviso.'}>
                    <AreaTexto id="cambio-motivo" name="motivo" required minLength={5} maxLength={1000}
                      placeholder={camino === 'venta'
                        ? 'Por ejemplo: el cliente nuevo la necesita antes y el primero acepta esperar la siguiente'
                        : 'Por ejemplo: el otro cliente la necesita antes y este acepta la que va más atrás'} />
                  </Campo>
                )}
                {puedeEnviar && camino === 'venta' && venta && (
                  <label className="flex items-start gap-2 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto">
                    <input name="confirmar" type="checkbox" required className="mt-1" />
                    <span className="text-pretty">
                      Confirmo pasar la unidad de <strong>{antes}</strong> a <strong>{venta.cliente}</strong>{venta.cliente.endsWith('.') ? '' : '.'}{' '}
                      {conVenta
                        ? `La venta de ${antes} sigue vigente y espera su nueva OT, y los trámites de la unidad a su nombre se quedan a su nombre.`
                        : `Los trámites de la unidad a nombre de ${antes} se quedan a su nombre.`} Diseño, el taller, Almacén, Requerimientos, Calidad,
                      Trámites, quien vendió cada una, Contabilidad, Tesorería y Gerencia reciben el aviso.
                    </span>
                  </label>
                )}
                {puedeEnviar && camino === 'intercambio' && otra && (
                  <label className="flex items-start gap-2 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto">
                    <input name="confirmar" type="checkbox" required className="mt-1" />
                    <span className="text-pretty">
                      Confirmo el intercambio: la unidad de la OT {orden.numero} pasa a <strong>{otra.cliente}</strong>, y la de la
                      OT {otra.numero}, a <strong>{conPunto(antes)}</strong> Se mueven juntas o ninguna, y todas las áreas que trabajan
                      las dos unidades reciben un solo aviso.
                    </span>
                  </label>
                )}
              </>
            )}
          </fieldset>
          <PieDeVentana error={errorDelCambio} enviando={enviando} alCancelar={() => abrir(false)}
            texto={camino === 'intercambio' ? 'Intercambiar y avisar' : 'Cambiar de cliente y avisar'}
            disabled={!puedeEnviar} />
        </form>
      </Ventana>
    </>
  )
}
