'use client'

import { Ban, Check, X } from 'lucide-react'
import { useState } from 'react'

import { MotivoParaSeguir } from '@/components/compras/motivo-para-seguir'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { useAlVolverAEsperar, useLoDecidido } from '@/components/ui/lista-que-se-decide'
import { RechazoDeLaDecision, useLoQueSeVio } from '@/components/ui/rechazo-de-la-decision'
import { Ventana } from '@/components/ui/ventana'
import type { PuestoAprobador, ReglaAprobacion } from '@/lib/datos/aprobacion-compras'
import { APROBACION_COMPRA } from '@/lib/dominio/proveedores'
import { useAccion, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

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

/** La que dejó de esperar sin que la base diga cómo: sin nombre de estado, solo eso. */
const YA_NO_ESPERA = { etiqueta: 'Ya no espera', tono: 'neutro' } as const

/**
 * «Por aprobar» y, decidida aquí, cómo quedó: la tarjeta sigue en su sitio y su
 * cabecera no puede seguir pidiéndola. Nombra la tarjeta a la que lleva un aviso.
 */
export function EstadoDeLaCompra({ fila }: { fila: string }) {
  const { dice } = useLoDecidido(fila)
  const estado = APROBACION_COMPRA[dice ? (dice.estado ?? '') : 'POR_APROBAR'] ?? YA_NO_ESPERA
  // Sin el verde si cambió: el monto que está a su lado no es el que se aprobó.
  return (
    <Insignia tono={dice?.cambio ? 'neutro' : estado.tono} data-nombra-la-fila>
      {estado.etiqueta}
    </Insignia>
  )
}

/** Cómo quedó la que no se decidió aquí: la anularon, la decidió otra persona, o las dos cosas tras cambiar. */
function comoLoDiceLaBase(numero: string, { estado, cambio }: { estado: string | null; cambio: boolean }) {
  const etiqueta = APROBACION_COMPRA[estado ?? '']?.etiqueta.toLowerCase()
  if (!etiqueta) return `${numero}: ya no espera aprobación.`
  // Dos renglones en el teléfono: lo que medían los botones. Con tres, la de abajo se corría.
  return cambio ? `${numero}: cambió y ahora está ${etiqueta}. Mira cómo quedó en «Decididas».` : `${numero}: ahora está ${etiqueta}.`
}

/** Lo que lee quien no decide (Logística) donde van los botones: quién la decide y, después, cómo quedó. */
export function SinDecidirla({ fila, numero }: { fila: string; numero: string }) {
  const { dice } = useLoDecidido(fila)
  return (
    <p className="text-xs text-texto-suave" data-sin-decidirla={numero}>
      {dice ? comoLoDiceLaBase(numero, dice) : 'La decide quien aprueba las compras; te avisa el sistema cuando lo haga.'}
    </p>
  )
}

/**
 * `visto`: lo que muestra la tarjeta (`loQueSeVe`). Va con «Aprobar» y «Rechazar»:
 * si Logística corrigió la orden entretanto, la base no decide y dice qué cambió.
 * `area`: la OC de un área administrativa; el motivo le llega a ella, no a Logística.
 * `sinCuenta`: el id del aviso de la OS cuyo proveedor no tiene cuenta. «Aprobar» va
 * apagado y lo nombra: la base la rechazaría igual (20261212140000). Rechazar sigue.
 * `sinEsperarCuenta`: la regla 28 está en «Avisa» (entrega 3 del plan de áreas
 * conectadas pero independientes) y quien aprueba puede seguir: el motivo se
 * pide en la misma tarjeta, junto a «Aprobar sin la cuenta», sin ventana (lo
 * decidió DKS en el plan), y Logística recibe el aviso para registrar la cuenta.
 *
 * Decidida, los botones dejan su lugar a lo que quedó y la tarjeta no se mueve
 * (`ListaQueSeDecide`): un segundo toque ahí no decide la compra siguiente.
 */
export function DecisionCompra({
  id,
  numero,
  tipo,
  visto,
  area = null,
  sinCuenta = null,
  sinEsperarCuenta = null,
}: {
  id: string
  numero: string
  tipo: 'OC' | 'OS'
  visto: string
  area?: string | null
  sinCuenta?: string | null
  sinEsperarCuenta?: { proveedor: string } | null
}) {
  const [rechazando, setRechazando] = useState(false)
  // Vive aquí y no en la ventana: se cierra para mirar la tarjeta y lo escrito sigue.
  const [motivo, setMotivo] = useState('')
  const conMotivo = sinCuenta !== null && sinEsperarCuenta !== null
  const { dice, antes, quedo } = useLoDecidido(`${tipo}-${id}`)
  const alAprobarse = (r: { mensaje?: string }) => quedo({ texto: `${numero}: ${r.mensaje ?? ''}`, estado: 'APROBADA' })
  const aprobacion = useAccion(aprobarCompra, alAprobarse, { documento: id })
  const sinLaCuenta = useEnvio(aprobarCompra, alAprobarse, { documento: `aprobar-sin-cuenta:${id}` })
  const delMotivo = sinLaCuenta.error !== null && /por qué sigues sin esperar|El motivo va en una línea/.test(sinLaCuenta.error)
  // El rechazo que no es del motivo lo dice `RechazoDeLaDecision`, que se lleva el cursor solo.
  useCursorAlRechazo(sinLaCuenta.enviando, delMotivo ? sinLaCuenta.error : null, () =>
    document.getElementById(`motivo-sin-cuenta-${id}`),
  )
  const rechazo = useEnvio(rechazarCompra, (r) => {
    setRechazando(false)
    quedo({ texto: `${numero}: ${r.mensaje ?? ''}`, estado: 'RECHAZADA' })
  })
  useAlVolverAEsperar(dice, () => {
    aprobacion.limpiar()
    sinLaCuenta.limpiar()
    rechazo.limpiar()
    setRechazando(false)
  })
  const alAprobar = useLoQueSeVio(visto, null)
  const alRechazar = useLoQueSeVio(visto, rechazo.error)

  function aprobar() {
    alAprobar.empezar()
    const datos = new FormData()
    datos.set('id', id)
    datos.set('tipo', tipo)
    datos.set('visto', visto)
    aprobacion.ejecutar(datos)
  }

  function abrirElRechazo() {
    alRechazar.empezar(motivo.trim() !== '')
    // El rechazo que llegó con la ventana ya cerrada no se leyó, y habla de otro momento.
    rechazo.limpiar()
    setRechazando(true)
  }

  function cerrarElRechazo() {
    alRechazar.fijar()
    setRechazando(false)
  }

  if (dice)
    return (
      <div data-decidida={numero}>
        {/* Centrado en el alto de los botones. El verde, solo para la aprobada que es la que se ve. */}
        <AvisoEnfocado
          soloSiQuedoSuelto
          sinQuitarloAOtroAviso={dice.texto === null}
          sinMoverLaPagina
          className={cn('flex min-h-11 items-center sm:min-h-9', (dice.estado !== 'APROBADA' || dice.cambio) && 'text-texto')}
        >
          {dice.texto ?? comoLoDiceLaBase(numero, dice)}
        </AvisoEnfocado>
      </div>
    )

  const botonRechazar = (
    <Boton type="button" variante="contornoPeligro" onClick={abrirElRechazo} disabled={sinLaCuenta.enviando || aprobacion.enviando}>
      <X aria-hidden className="size-4" />
      Rechazar
    </Boton>
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      {antes === 'APROBADA' && (
        // En el monitor, al lado de los botones: en su propio renglón bajaba las tarjetas que siguen.
        <p
          id={`vuelve-${id}`}
          className="basis-full text-sm text-aviso sm:order-last sm:min-w-0 sm:flex-1 sm:basis-0"
          data-vuelve-a-esperar={numero}
        >
          La aprobaste y después cambió: vuelve a esperar. Mira su monto de ahora.
        </p>
      )}
      {conMotivo && sinCuenta ? (
        <form
          onSubmit={(e) => {
            alAprobar.empezar()
            sinLaCuenta.alEnviar(e)
          }}
          className="flex basis-full flex-wrap items-end gap-2"
          data-aprobar-sin-cuenta-form={numero}
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="tipo" value="OS" />
          <input type="hidden" name="visto" value={visto} />
          <fieldset disabled={sinLaCuenta.enviando} className="min-w-0 basis-full">
            <MotivoParaSeguir
              espera="Logística"
              etiqueta="Por qué la apruebas sin la cuenta"
              yaDicho={sinCuenta}
              idCampo={`motivo-sin-cuenta-${id}`}
              error={delMotivo ? (sinLaCuenta.error ?? undefined) : undefined}
              ejemplo="Ej.: el servicio es urgente; el proveedor envía su cuenta hoy"
            />
          </fieldset>
          <Boton type="submit" cargando={sinLaCuenta.enviando} data-aprobar-sin-cuenta={numero} data-aprobar={numero}>
            {/* La rueda ocupa su lugar: con los dos, «Rechazar» bajaba de renglón y corría las de abajo. */}
            {!sinLaCuenta.enviando && <Check aria-hidden className="size-4" />}
            Aprobar sin la cuenta
          </Boton>
          {botonRechazar}
          {sinLaCuenta.error && !delMotivo && <RechazoDeLaDecision error={sinLaCuenta.error} vio={alAprobar.vio} visto={visto} />}
        </form>
      ) : (
        <>
          <Boton
            type="button"
            cargando={aprobacion.enviando}
            onClick={aprobar}
            disabled={sinCuenta !== null}
            aria-describedby={sinCuenta ?? (antes === 'APROBADA' ? `vuelve-${id}` : undefined)}
            data-aprobar={numero}
          >
            {!aprobacion.enviando && <Check aria-hidden className="size-4" />}
            Aprobar
          </Boton>
          {botonRechazar}
        </>
      )}
      {aprobacion.error && <RechazoDeLaDecision error={aprobacion.error} vio={alAprobar.vio} visto={visto} />}
      <Ventana
        abierta={rechazando}
        alCerrar={cerrarElRechazo}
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
        <form
          onSubmit={(e) => {
            alRechazar.fijar()
            rechazo.alEnviar(e)
          }}
          className="space-y-4"
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="visto" value={alRechazar.manda} />
          <Campo etiqueta="Motivo" htmlFor={`motivo-${id}`} requerido>
            <AreaTexto
              id={`motivo-${id}`}
              name="motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              required
              minLength={10}
              maxLength={500}
              placeholder="Por ejemplo: el precio está por encima de la última compra; cotizar con otro proveedor."
            />
          </Campo>
          {rechazo.error && (
            <RechazoDeLaDecision
              error={rechazo.error}
              vio={alRechazar.vio}
              visto={visto}
              alDia="La tarjeta ya muestra lo de ahora: cierra esta ventana para mirarla, lo que escribiste se queda."
            />
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={cerrarElRechazo}>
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
