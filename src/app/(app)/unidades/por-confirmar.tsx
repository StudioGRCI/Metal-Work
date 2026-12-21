'use client'

import { CircleCheck } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { SinDatos } from '@/components/ui/tabla'
import { Ventana } from '@/components/ui/ventana'
import { confirmarUnidadDelReclamo } from '@/app/(app)/garantias/acciones'
import type { UnidadDelCliente } from '@/lib/datos/garantias'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

/*
 * Diseño confirma la unidad del reclamo de garantía que Ventas registró «por
 * confirmar» (regla 4 de «Entre áreas», entrega 6B; migración 20261229700000).
 * Elige cuál de las unidades del cliente es: la base cierra el pendiente y le
 * avisa a Administración, que abre su OT de garantía.
 */

/** Lo que dijo la última confirmación: va arriba de la bandeja, fuera de la fila que se va. */
const CLAVE_AVISO = 'unidades:por-confirmar:aviso'

export function AvisoDeLasUnidadesPorConfirmar() {
  const [aviso] = useEstadoCompartido<string | null>(CLAVE_AVISO, null)
  // Montada siempre: el verde que nace con su texto no lo oye el lector.
  return (
    <p role="status" className={aviso ? 'px-4 pt-3 text-sm text-exito' : 'sr-only'} data-aviso-por-confirmar>
      {aviso}
    </p>
  )
}

/** «ABC-123 · M-0045 · Furgón», o con lo que la identifique si todavía no tiene placa. */
function nombre(u: UnidadDelCliente) {
  return [u.placa ?? 'Sin placa', u.codigo_interno, u.carroceria].filter(Boolean).join(' · ')
}

/** El rechazo que es de la unidad elegida: va junto a ella, con el cursor ahí. */
const DE_LA_UNIDAD = /Elige la unidad|es de otro cliente/

export function ConfirmarUnidad({
  reclamo,
  numero,
  cliente,
  clienteId,
  unidadEscrita,
  unidades,
  veCliente,
}: {
  reclamo: string
  numero: string
  cliente: string
  clienteId: string
  unidadEscrita: string
  unidades: UnidadDelCliente[]
  /** Si quien confirma abre la ficha del cliente: ahí Ventas agrega la unidad que falta. */
  veCliente: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [unidad, setUnidad] = useState('')
  const [, setAviso] = useEstadoCompartido<string | null>(CLAVE_AVISO, null)
  const { alEnviar, enviando, error, limpiar } = useEnvio(confirmarUnidadDelReclamo, (r) => {
    setAbierta(false)
    setAviso(r.mensaje ?? 'Unidad confirmada.')
  })
  const errorUnidad = error && DE_LA_UNIDAD.test(error) ? error : null
  const idCampo = `confirmar-unidad-${reclamo}`
  useCursorAlRechazo(
    enviando,
    error,
    useCallback(() => document.getElementById(errorUnidad ? idCampo : `${idCampo}-error`), [errorUnidad, idCampo]),
  )
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        data-confirmar-unidad={numero}
        onClick={() => {
          limpiar()
          setAviso(null)
          setUnidad(unidades.length === 1 ? unidades[0].id : '')
          setAbierta(true)
        }}
      >
        <CircleCheck aria-hidden className="size-4" />
        Confirmar la unidad
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`La unidad del reclamo ${numero}`}
        descripcion="Elige cuál de las unidades del cliente es. Se confirma una vez y queda como evidencia."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="reclamo" value={reclamo} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm">
              <p className="text-xs text-texto-suave">Ventas la describió así</p>
              <p className="mt-0.5 text-texto" data-unidad-escrita>
                «{unidadEscrita}»
              </p>
              <p className="mt-1 text-xs text-texto-suave">
                Cliente: <span className="font-medium text-texto uppercase">{cliente}</span>
              </p>
            </div>
            {unidades.length === 0 ? (
              <SinDatos
                compacto
                titulo="El cliente no tiene unidades activas"
                descripcion="Ventas la agrega en la ficha del cliente con «Agregar unidad», y entonces la confirmas aquí."
                accion={
                  veCliente ? (
                    <Link href={`/clientes/${clienteId}`} className="text-sm font-medium text-acento underline underline-offset-2">
                      Ver la ficha del cliente
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <Campo
                etiqueta="Unidad"
                htmlFor={idCampo}
                requerido
                ayuda="Solo las unidades activas de este cliente."
                ayudaEnIcono={false}
                error={errorUnidad ?? undefined}
              >
                <SeleccionBuscable
                  id={idCampo}
                  name="unidad_id"
                  requerido
                  marcador="Elige la unidad"
                  marcadorBusqueda="Placa, código interno o marca…"
                  valor={unidad}
                  onChange={setUnidad}
                  permiteVaciar={false}
                  opciones={unidades.map((u) => ({
                    valor: u.id,
                    etiqueta: nombre(u),
                    detalle: [u.marca, u.modelo].filter(Boolean).join(' '),
                  }))}
                />
              </Campo>
            )}
            {/* Si la de Ventas no está entre estas, la ficha del cliente dice cuáles tiene y quién la agrega (auditoría de 6B). */}
            {unidades.length > 0 && veCliente && (
              <p className="text-sm text-texto-suave">
                ¿No está entre estas?{' '}
                <Link href={`/clientes/${clienteId}`} className="inline-flex min-h-11 items-center font-medium text-acento underline underline-offset-2 sm:min-h-0" data-ficha-del-cliente>
                  Ver la ficha del cliente
                </Link>
                , donde Ventas la agrega.
              </p>
            )}
          </fieldset>
          <PieDeVentana
            error={errorUnidad ? null : error}
            idError={`${idCampo}-error`}
            enviando={enviando}
            alCancelar={() => setAbierta(false)}
            texto="Confirmar"
            disabled={unidades.length === 0}
          />
        </form>
      </Ventana>
    </>
  )
}
