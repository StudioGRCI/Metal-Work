'use client'

import { Ban, Check, X } from 'lucide-react'
import { useState } from 'react'

import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import type { PuestoAprobador, ReglaAprobacion } from '@/lib/datos/aprobacion-compras'
import { useAccion, useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { anularCompra, aprobarCompra, fijarReglaAprobacion, rechazarCompra } from './acciones'

export function FormularioRegla({ regla, puestos }: { regla: ReglaAprobacion | null; puestos: PuestoAprobador[] }) {
  const [activa, setActiva] = useState(regla?.activa ? 'true' : 'false')
  const { alEnviar, enviando, error, resultado } = useEnvio(fijarReglaAprobacion)
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo etiqueta="¿Pedir aprobación?" htmlFor="regla-activa">
          <Seleccion id="regla-activa" name="activa" value={activa} onChange={(e) => setActiva(e.target.value)}>
            <option value="true">Sí, desde un monto</option>
            <option value="false">No, apagada</option>
          </Seleccion>
        </Campo>
        <Campo etiqueta="Desde (en soles, sin IGV)" htmlFor="regla-monto" ayuda="Una compra en dólares se pasa a soles con el tipo de cambio del día.">
          <Entrada
            id="regla-monto"
            name="monto_desde"
            type="number"
            min={0}
            step="0.01"
            defaultValue={regla?.monto_desde ?? 5000}
            required
          />
        </Campo>
        <Campo etiqueta="La aprueba" htmlFor="regla-puesto">
          <Seleccion id="regla-puesto" name="rol_aprobador" defaultValue={regla?.rol_aprobador_id ?? ''} required>
            <option value="" disabled>
              Elige el puesto…
            </option>
            {puestos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
      </div>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      {resultado?.ok && (
        <p role="status" className="text-sm text-exito">
          {resultado.mensaje}
        </p>
      )}
      <div className="flex justify-end">
        <Boton type="submit" cargando={enviando}>
          Guardar regla
        </Boton>
      </div>
    </form>
  )
}

/**
 * `area`: la OC de un área administrativa; el motivo le llega a ella, no a Logística.
 * `sinCuenta`: el id del aviso de la OS cuyo proveedor no tiene cuenta. «Aprobar» va
 * apagado y lo nombra: la base la rechazaría igual (20261212140000). Rechazar sigue.
 * `sinEsperarCuenta`: la regla 28 está en «Avisa» (entrega 3 del plan de áreas
 * conectadas pero independientes) y quien aprueba puede seguir: «Aprobar» abre la
 * ventana que pide el motivo, y Logística recibe el aviso para registrar la cuenta.
 */
export function DecisionCompra({
  id,
  numero,
  tipo,
  area = null,
  sinCuenta = null,
  sinEsperarCuenta = null,
}: {
  id: string
  numero: string
  tipo: 'OC' | 'OS'
  area?: string | null
  sinCuenta?: string | null
  sinEsperarCuenta?: { proveedor: string } | null
}) {
  const [rechazando, setRechazando] = useState(false)
  const [sinCuentaAbierta, setSinCuentaAbierta] = useState(false)
  const conMotivo = sinCuenta !== null && sinEsperarCuenta !== null
  const aprobacion = useAccion(aprobarCompra, undefined, { documento: id })
  const rechazo = useEnvio(rechazarCompra, () => setRechazando(false))

  function aprobar() {
    const datos = new FormData()
    datos.set('id', id)
    datos.set('tipo', tipo)
    aprobacion.ejecutar(datos)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Boton
        type="button"
        cargando={aprobacion.enviando}
        onClick={conMotivo ? () => setSinCuentaAbierta(true) : aprobar}
        disabled={sinCuenta !== null && !conMotivo}
        aria-describedby={sinCuenta ?? undefined}
        data-aprobar={numero}
      >
        <Check aria-hidden className="size-4" />
        Aprobar
      </Boton>
      <Boton type="button" variante="contornoPeligro" onClick={() => setRechazando(true)}>
        <X aria-hidden className="size-4" />
        Rechazar
      </Boton>
      {aprobacion.error && (
        <p role="alert" className="w-full text-sm text-peligro">
          {aprobacion.error}
        </p>
      )}
      {conMotivo && (
        <AprobarSinCuenta
          id={id}
          numero={numero}
          proveedor={sinEsperarCuenta.proveedor}
          abierta={sinCuentaAbierta}
          alCerrar={() => setSinCuentaAbierta(false)}
        />
      )}
      <Ventana
        abierta={rechazando}
        alCerrar={() => setRechazando(false)}
        titulo={`Rechazar la ${numero}`}
        descripcion={
          tipo === 'OS'
            ? 'Logística recibe el motivo. Una orden de servicio rechazada no se reabre: se emite otra.'
            : area
              ? `${area} recibe el motivo. Una compra rechazada no se reabre: se emite otra.`
              : 'Si venía de un requerimiento, sus insumos vuelven a quedar por comprar. Logística recibe el motivo. Una compra rechazada no se reabre: se emite otra.'
        }
        ancho="md"
      >
        <form onSubmit={rechazo.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="tipo" value={tipo} />
          <Campo etiqueta="Motivo" htmlFor={`motivo-${id}`} requerido>
            <AreaTexto
              id={`motivo-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              placeholder="Por ejemplo: el precio está por encima de la última compra; cotizar con otro proveedor."
            />
          </Campo>
          {rechazo.error && (
            <p role="alert" className="text-sm text-peligro">
              {rechazo.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setRechazando(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={rechazo.enviando}>
              Rechazar
            </Boton>
          </div>
        </form>
      </Ventana>
    </div>
  )
}

/** Anular una OC ya aprobada, con su motivo: la base comprueba que nada haya entrado ni quede pagado. */
export function AnularCompra({ id, numero, area = null }: { id: string; numero: string; area?: string | null }) {
  const [abierta, setAbierta] = useState(false)
  const anulacion = useEnvio(anularCompra, () => setAbierta(false))
  return (
    <>
      {/* Sin borde: va en cada fila de la lista y casi nunca se usa (decisión 6 del plan de orden y diseño). */}
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Anular la ${numero}`}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular la ${numero}`}
        descripcion={
          area
            ? `${area} recibe el motivo. La OC no se borra: queda anulada como evidencia y su PDF sale con la marca ANULADA.`
            : 'Si venía de un requerimiento, sus insumos vuelven a quedar por comprar. Sale de la lista del conductor y Logística recibe el motivo. La OC no se borra: queda anulada como evidencia y su PDF sale con la marca ANULADA.'
        }
        ancho="md"
      >
        <form onSubmit={anulacion.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-${id}`} ayuda="Al menos 10 caracteres." requerido>
            <AreaTexto
              id={`anular-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              placeholder="Por ejemplo: el proveedor ya no tiene el material; se compra a otro."
            />
          </Campo>
          {anulacion.error && (
            <p role="alert" className="text-sm text-peligro">
              {anulacion.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={anulacion.enviando}>
              Anular la compra
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/**
 * Aprobar la OS cuyo proveedor no tiene cuenta bancaria (regla 28 en «Avisa»).
 * La ventana dice qué falta y de quién, y pide el motivo junto al botón; la
 * base anota el pendiente para Logística, que lo cierra al registrar la cuenta.
 */
function AprobarSinCuenta({
  id,
  numero,
  proveedor,
  abierta,
  alCerrar,
}: {
  id: string
  numero: string
  proveedor: string
  abierta: boolean
  alCerrar: () => void
}) {
  const { alEnviar, enviando, error } = useEnvio(aprobarCompra, alCerrar, { documento: `aprobar-sin-cuenta:${id}` })
  const delMotivo = error !== null && /por qué sigues sin esperar|El motivo va en una línea/.test(error)
  // El rechazo que no es del motivo lo dice `AvisoEnfocado`, que se lleva el cursor solo.
  useCursorAlRechazo(enviando, delMotivo ? error : null, () =>
    document.getElementById(`aprobar-sin-cuenta-${id}`)?.querySelector<HTMLElement>('input[name="motivo_para_seguir"]') ?? null,
  )
  return (
    <Ventana abierta={abierta} alCerrar={alCerrar} titulo={`Aprobar la ${numero}`} descripcion={proveedor} ancho="md">
      <form id={`aprobar-sin-cuenta-${id}`} onSubmit={alEnviar} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="tipo" value="OS" />
        <fieldset disabled={enviando}>
          <MotivoParaSeguir
            falta={`${proveedor} todavía no tiene una cuenta bancaria registrada para el pago.`}
            espera="Logística"
            luego="la apruebas y Logística recibe el aviso para registrarla; la cuenta se pide recién al pagar."
            error={delMotivo ? error : undefined}
            ejemplo="Ej.: el servicio es urgente; el proveedor envía su cuenta hoy"
          />
        </fieldset>
        {error && !delMotivo && (
          <AvisoEnfocado rol="alert">{error}</AvisoEnfocado>
        )}
        <div className="flex justify-end gap-2">
          <Boton type="button" variante="contorno" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={enviando} data-aprobar-sin-cuenta={numero}>
            <Check aria-hidden className="size-4" />
            Aprobar sin la cuenta
          </Boton>
        </div>
      </form>
    </Ventana>
  )
}
