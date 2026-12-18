'use client'

import { ArrowLeftRight } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'

import { cambiarClienteDeLaOt } from './acciones-cambio-cliente'

export type VentaParaCambio = { id: string; numero: string; cliente: string }

/**
 * «Cambiar de cliente» (entrega 3 del plan «Crear las OT dentro del sistema»):
 * Administración pasa la unidad de la OT a la venta aprobada de otro cliente,
 * por ejemplo la carrocería al 90 % que otro cliente necesita con más prisa.
 * Pide solo la venta nueva, la fecha de entrega y el motivo; el número de la OT
 * y su código no cambian, la venta de antes sigue viva y cada área que trabaja
 * la unidad recibe el aviso para marcar «Enterado».
 */
export function CambiarCliente({ orden, ventas, traba = null, conVenta = true }: {
  orden: { id: string; numero: string; actualizado_en: string; cliente: string | null; fecha_entrega: string | null }
  ventas: VentaParaCambio[]
  /** Lo que la base rechazaría al enviar (liberación, entrega, factura, otra OT viva), con sus palabras. */
  traba?: string | null
  /** La OT vino de una cotización: su venta sigue viva y espera otra OT. */
  conVenta?: boolean
}) {
  const [abierta, abrir] = useState(false)
  const [elegida, elegir] = useState('')
  const [mensaje, avisar] = useState<{ texto: string; aMedias: boolean } | null>(null)
  // Corrige lo que la OT muestra: se cierra con la OT ya al día.
  const { alEnviar, enviando, error } = useEnvio(cambiarClienteDeLaOt, (r) => {
    abrir(false)
    elegir('')
    avisar({ texto: r.mensaje ?? 'Cliente cambiado.', aMedias: Boolean(r.datos?.pdfPendiente) })
  }, { corrige: true })
  const venta = ventas.find((v) => v.id === elegida)
  const antes = orden.cliente ?? 'el cliente de ahora'

  return (
    <>
      <Boton variante="secundario" tamano="sm" onClick={() => { avisar(null); abrir(true) }} data-cambiar-cliente>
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
          <fieldset disabled={enviando} className="space-y-3">
            <p className="text-sm text-texto-suave text-pretty">
              La unidad pasa a la cotización aprobada de otro cliente. La OT conserva su número y su código interno.
            </p>
            {traba ? (
              <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto text-pretty" data-traba-del-cambio>
                {traba === 'no-se-pudo-leer'
                  ? 'No se pudo revisar si algo traba el cambio de esta OT. Vuelve a cargar la pantalla en un momento.'
                  : traba}
              </p>
            ) : ventas.length === 0 ? (
              <p className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto" data-sin-ventas>
                No hay una cotización aprobada de otro cliente, de esta carrocería, que espere su OT. Ventas la sube y Gerencia la aprueba primero.
              </p>
            ) : (
              <Campo etiqueta="Cotización aprobada del nuevo cliente" htmlFor="cambio-venta" requerido
                ayuda="Las cotizaciones aprobadas de esta carrocería que todavía esperan su OT.">
                <Seleccion id="cambio-venta" name="cotizacion_id" required value={elegida} onChange={(e) => elegir(e.target.value)}>
                  <option value="">Elige la cotización</option>
                  {ventas.map((v) => <option key={v.id} value={v.id}>{v.numero} · {v.cliente}</option>)}
                </Seleccion>
              </Campo>
            )}
            {/* Sin cotización que elegir no se pide lo demás: se escribía para nada. */}
            {!traba && ventas.length > 0 && (
              <>
                <Campo etiqueta="Fecha de entrega al nuevo cliente" htmlFor="cambio-fecha" requerido>
                  <Entrada id="cambio-fecha" name="fecha_entrega" type="date" required defaultValue={orden.fecha_entrega ?? ''} />
                </Campo>
                <Campo etiqueta="Motivo del cambio" htmlFor="cambio-motivo" requerido
                  ayuda="Lo leen todas las áreas en el aviso.">
                  <AreaTexto id="cambio-motivo" name="motivo" required minLength={5} maxLength={1000}
                    placeholder="Por ejemplo: el cliente nuevo la necesita antes y el primero acepta esperar la siguiente" />
                </Campo>
              </>
            )}
            {!traba && venta && (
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
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => abrir(false)}
            texto="Cambiar de cliente y avisar" disabled={Boolean(traba) || ventas.length === 0} />
        </form>
      </Ventana>
    </>
  )
}
