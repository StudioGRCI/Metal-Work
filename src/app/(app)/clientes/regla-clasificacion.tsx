'use client'

import { useCallback, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Ventana } from '@/components/ui/ventana'
import { CLASIFICACIONES, CLASIFICACION_CLIENTE, significadoDe, textoDeLaRegla } from '@/lib/dominio/clasificacion-cliente'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { guardarReglaClasificacion } from './acciones'

/** De qué campo es el rechazo: los dos avisos de la acción y de la base nombran unidades o meses. */
function campoDelRechazo(error: string | null): 'umbral' | 'meses' | null {
  if (!error) return null
  if (/unidad/i.test(error)) return 'umbral'
  if (/\bmes(es)?\b/i.test(error)) return 'meses'
  return null
}

/**
 * Cómo se clasifica cada cliente, con la regla vigente (pedido 38, decisión
 * D5): frecuente, ocasional, potencial o sin movimiento. Es configuración que
 * se toca poco: va plegada al final, con la regla vigente a la vista en su
 * descripción. Gerencia y Administración cambian los dos números; los demás la
 * leen.
 */
export function ReglaDeClasificacion({
  umbral,
  meses,
  puedeCambiar,
  veTodasLasCotizaciones,
}: {
  umbral: number
  meses: number
  puedeCambiar: boolean
  /** Sin el permiso de las cotizaciones, la base cuenta solo las que el puesto ve. */
  veTodasLasCotizaciones: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  // Corrige la regla que la tarjeta muestra y la clasificación de la lista: se cierra con ellas ya al día.
  const { alEnviar, enviando, error } = useEnvio(guardarReglaClasificacion, () => setAbierta(false), { corrige: true })
  const campo = campoDelRechazo(error)
  // El cursor, al campo que lo causó; el aviso que no es de ninguno lo lleva el pie.
  useCursorAlRechazo(
    enviando,
    error,
    useCallback(() => (campo ? document.getElementById(campo === 'meses' ? 'regla-meses' : 'regla-umbral') : null), [campo]),
  )

  return (
    <div data-regla-clasificacion>
      <SeccionDesplegable titulo="Cómo se clasifica" descripcion={`Frecuente: ${textoDeLaRegla(umbral, meses)}`}>
        <div className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            {CLASIFICACIONES.map((c) => (
              <div key={c} className="space-y-1">
                <dt>
                  <Insignia tono={CLASIFICACION_CLIENTE[c].tono}>{CLASIFICACION_CLIENTE[c].etiqueta}</Insignia>
                </dt>
                <dd className="text-sm text-texto">{significadoDe(c, umbral, meses)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-texto-suave">
            La calcula el sistema con las órdenes de trabajo de cada cliente; no se escribe a mano. Cada OT que no está anulada, en borrador
            ni es de garantía cuenta como una unidad, por su fecha.
            {veTodasLasCotizaciones ? '' : ' Las cotizaciones se cuentan solo las que tu puesto puede ver.'}
          </p>
          {puedeCambiar && (
            <Boton tamano="sm" variante="contorno" onClick={() => setAbierta(true)} data-cambiar-regla>
              Cambiar la regla
            </Boton>
          )}
        </div>
      </SeccionDesplegable>

      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Regla de la clasificación"
        descripcion="Cuántas unidades (OT), en cuántos meses hasta hoy, hacen a un cliente frecuente. Cambia la clasificación de todos al guardar."
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Unidades (OT), como mínimo" htmlFor="regla-umbral" requerido error={campo === 'umbral' ? error ?? undefined : undefined}>
              <Entrada id="regla-umbral" name="umbral" type="number" inputMode="numeric" min={2} max={50} step={1} defaultValue={umbral} required />
            </Campo>
            <Campo etiqueta="En los últimos (meses)" htmlFor="regla-meses" requerido error={campo === 'meses' ? error ?? undefined : undefined}>
              <Entrada id="regla-meses" name="meses" type="number" inputMode="numeric" min={1} max={60} step={1} defaultValue={meses} required />
            </Campo>
          </div>
          {/* El rechazo de un campo va en su campo; aquí, solo el que no es de ninguno. */}
          <PieDeVentana
            error={campo ? null : error}
            idError="regla-error"
            enviando={enviando}
            alCancelar={() => setAbierta(false)}
            texto="Guardar la regla"
          />
        </form>
      </Ventana>
    </div>
  )
}
