'use client'

import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import { CLASIFICACIONES, CLASIFICACION_CLIENTE, significadoDe, textoDeLaRegla } from '@/lib/dominio/clasificacion-cliente'
import { useEnvio } from '@/lib/envio'

import { guardarReglaClasificacion } from './acciones'

/**
 * Cómo se clasifica cada cliente, con la regla vigente (pedido 38, decisión
 * D5): frecuente, ocasional, potencial o sin movimiento. Gerencia y
 * Administración cambian los dos números de la regla; los demás la leen.
 */
export function ReglaDeClasificacion({ umbral, meses, puedeCambiar }: { umbral: number; meses: number; puedeCambiar: boolean }) {
  const [abierta, setAbierta] = useState(false)
  // Corrige la regla que la tarjeta muestra y la clasificación de la lista: se cierra con ellas ya al día.
  const { alEnviar, enviando, error } = useEnvio(guardarReglaClasificacion, () => setAbierta(false), { corrige: true })

  return (
    <Tarjeta data-regla-clasificacion>
      <TarjetaCabecera
        titulo="Cómo se clasifica"
        descripcion={`Frecuente: ${textoDeLaRegla(umbral, meses)}`}
        ayuda="La clasificación la calcula el sistema con las órdenes de trabajo de cada cliente: no se escribe a mano. Cuenta como unidad comprada cada OT que no está anulada, en borrador ni es de garantía, por la fecha de la OT."
        acciones={puedeCambiar && (
          <Boton tamano="sm" variante="contorno" onClick={() => setAbierta(true)} data-cambiar-regla>
            Cambiar la regla
          </Boton>
        )}
      />
      <TarjetaCuerpo>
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
      </TarjetaCuerpo>

      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Regla de la clasificación"
        descripcion="Cuántas unidades compradas, en cuántos meses hasta hoy, hacen a un cliente frecuente. Cambia la clasificación de todos al guardar."
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Unidades, como mínimo" htmlFor="regla-umbral" requerido>
              <Entrada id="regla-umbral" name="umbral" type="number" inputMode="numeric" min={2} max={50} step={1} defaultValue={umbral} required />
            </Campo>
            <Campo etiqueta="En los últimos (meses)" htmlFor="regla-meses" requerido>
              <Entrada id="regla-meses" name="meses" type="number" inputMode="numeric" min={1} max={60} step={1} defaultValue={meses} required />
            </Campo>
          </div>
          {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
          <Boton type="submit" cargando={enviando}>Guardar la regla</Boton>
        </form>
      </Ventana>
    </Tarjeta>
  )
}
