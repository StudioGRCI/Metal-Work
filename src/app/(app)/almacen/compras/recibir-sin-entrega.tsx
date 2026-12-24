'use client'

import { PackageCheck } from 'lucide-react'
import { useState } from 'react'

import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import type { LineaPorRecibir } from '@/lib/datos/control-de-compras'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cantidad } from '@/lib/format'

import { recibirSinEntrega } from './acciones'
import { useLoUltimoAnotado } from './lo-que-salio'

/** De qué campo es el rechazo, para decirlo en su campo y llevar el cursor ahí. */
function campoDelRechazo(error: string | null): 'motivo' | 'documento' | null {
  if (!error) return null
  if (/por qué sigues sin esperar|El motivo va en una línea/.test(error)) return 'motivo'
  if (/guía o el documento/.test(error)) return 'documento'
  return null
}

/**
 * «Recibir» en el Control de compras (regla 18 en «Avisa», entrega 3 del plan de
 * áreas conectadas pero independientes): Almacén recibe lo que llegó de una OC
 * aprobada aunque Logística no haya marcado la entrega. La ventana dice qué
 * falta y de quién, y pide el motivo junto al botón; cada material va con su
 * id de esta pantalla, así que reenviar lo mismo no lo recibe dos veces.
 *
 * Va montado en cada OC, aunque no tenga nada por recibir: recibida entera, la
 * fila pierde el botón y su verde se iría con él. La que ya se entregó y llegó
 * incompleta —por aquí o con el conductor— ofrece «Recibir lo que falta», sin
 * motivo y también con la regla en «Frena» (migración 20270105100000).
 */
export function RecibirSinEntrega({
  ordenId,
  nombre,
  proveedor,
  lineas,
  claves,
  lista,
  tras,
  ver,
}: {
  ordenId: string
  /** Cómo se nombra la orden: «OC-0001-MW». */
  nombre: string
  proveedor: string | null
  lineas: LineaPorRecibir[]
  /** El id de la recepción de cada línea, de esta pintada de la pantalla. */
  claves: Record<string, string>
  /** La vista, el día y la búsqueda de la lista, la fila de arriba y adónde se ve esta compra: para decir que entró si su fila sale de ahí. */
  lista: string
  tras: string | null
  ver: string
}) {
  const [abierta, setAbierta] = useState(false)
  const [listo, setListo] = useState<{ texto: string; n: number } | null>(null)
  const [, setUltima] = useLoUltimoAnotado(lista)
  const { alEnviar, enviando, error } = useEnvio(
    recibirSinEntrega,
    (r) => {
      setAbierta(false)
      const texto = r.mensaje ?? 'Recibido.'
      setListo((previo) => ({ texto, n: (previo?.n ?? 0) + 1 }))
      // El mensaje ya nombra la compra.
      setUltima({ id: ordenId, tras, nombre, texto: texto.replace(`${nombre}: `, '').replace(/^./, (c) => c.toUpperCase()), ver, n: Date.now() })
    },
    { documento: `recibir-sin-entrega:${ordenId}`, siSeVa: { que: 'la recepción de la compra', enlace: 'Volver al control de compras' } },
  )
  const delCampo = campoDelRechazo(error)
  const yaRecibida = lineas.some((l) => l.yaRecibida)
  useCursorAlRechazo(enviando, delCampo, () =>
    delCampo === 'documento'
      ? document.getElementById(`doc-${ordenId}`)
      : document.getElementById(`recibir-${ordenId}`)?.querySelector<HTMLElement>('input[name="motivo_para_seguir"]') ?? null,
  )
  const estado = (
    <p role="status" className={listo ? 'order-last basis-full text-xs text-exito' : 'sr-only'} data-recibido-sin-entrega={nombre}>
      {listo && <span key={listo.n}>{listo.texto}</span>}
    </p>
  )
  if (lineas.length === 0) return estado
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="contorno"
        onClick={() => {
          setListo(null)
          setAbierta(true)
        }}
        aria-label={yaRecibida ? `Recibir lo que falta de ${nombre}` : `Recibir lo que llegó de ${nombre}`}
        data-recibir-sin-entrega={nombre}
        data-ya-recibida={yaRecibida || undefined}
      >
        <PackageCheck aria-hidden className="size-4" />
        {yaRecibida ? 'Recibir lo que falta' : 'Recibir'}
      </Boton>
      {estado}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`${yaRecibida ? 'Recibir lo que falta' : 'Recibir'} · ${nombre}`}
        descripcion={proveedor ?? undefined}
        ancho="md"
      >
        <form id={`recibir-${ordenId}`} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="orden_compra_id" value={ordenId} />
          <input type="hidden" name="nombre" value={nombre} />
          <fieldset disabled={enviando} className="space-y-4">
            <div className="space-y-3">
              <p className="text-sm text-texto-suave">Escribe cuánto llegó de cada material; deja 0 lo que no llegó.</p>
              <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
                {lineas.map((l) => (
                  <li key={l.linea} className="grid items-center gap-2 p-3 sm:grid-cols-[1fr_9rem]">
                    <input type="hidden" name="linea" value={l.linea} />
                    <input type="hidden" name={`clave_${l.linea}`} value={claves[l.linea] ?? ''} />
                    <div className="min-w-0">
                      <label htmlFor={`cant-${l.linea}`} className="block text-sm font-medium break-words text-texto">
                        {l.descripcion}
                      </label>
                      <p className="text-xs text-texto-suave">
                        Faltan llegar <span className="tabular">{cantidad(l.pendiente)}</span>
                        {l.unidad ? ` ${l.unidad}` : ''} de <span className="tabular">{cantidad(l.comprada)}</span> comprados
                      </p>
                    </div>
                    <Entrada
                      id={`cant-${l.linea}`}
                      name={`cantidad_${l.linea}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={l.pendiente}
                      step="any"
                      defaultValue={l.pendiente}
                      required
                      className="tabular text-right"
                    />
                  </li>
                ))}
              </ul>
            </div>
            <Campo
              etiqueta="Guía o documento con que llegó"
              htmlFor={`doc-${ordenId}`}
              requerido
              error={delCampo === 'documento' ? (error ?? undefined) : undefined}
            >
              <Entrada
                id={`doc-${ordenId}`}
                name="documento"
                required
                minLength={2}
                maxLength={100}
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="T001-0456"
                aria-invalid={delCampo === 'documento' || undefined}
              />
            </Campo>
            {yaRecibida ? (
              <p className="text-sm text-texto-suave">
                Entra contra esta misma orden, con su precio.
              </p>
            ) : (
              <MotivoParaSeguir
                falta="Logística todavía no marcó la entrega de esta compra a Almacén."
                espera="Logística"
                luego="al recibirla, la entrega queda hecha con tu recepción y Logística recibe el aviso para revisarla."
                error={delCampo === 'motivo' ? (error ?? undefined) : undefined}
              />
            )}
          </fieldset>
          {error && !delCampo && <AvisoEnfocado rol="alert">{error}</AvisoEnfocado>}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando}>
              <PackageCheck aria-hidden className="size-4" />
              Recibir
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
