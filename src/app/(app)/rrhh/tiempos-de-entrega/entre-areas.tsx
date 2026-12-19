'use client'

import { CalendarX, CheckCheck } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useAccion, useEnvio } from '@/lib/envio'

import { confirmarEtapaDelArea, noAmpliarElPlazo } from './acciones'
import { useDecirLoQuePaso } from './etapas-del-codigo'

/**
 * Lo que Recursos Humanos decide de las etapas que un área armó o desbordó sin
 * esperarla (reglas 9 y 10 de «Entre áreas», entrega 5B): confirmar la etapa que
 * armó el supervisor, o decir por qué no amplía el plazo de la que tiene
 * actividades fuera de él. Lo que pasó se dice en la línea de las etapas, como
 * los demás botones de la fila.
 */

export type EtapaPorConfirmar = { id: string; nombre: string; inicio_plan: string | null; fin_plan: string | null }

/** «Confirmar»: la etapa queda tal como la armó el área, y pasa a ser de Recursos Humanos. */
export function ConfirmarEtapaDelArea({
  codigo,
  etapa,
  pasaLaEntrega,
}: {
  codigo: string
  etapa: EtapaPorConfirmar
  /** El id de la línea que dice que confirmarla pasa la entrega al cliente: el botón la anuncia y lo que pasó lo cuenta. */
  pasaLaEntrega?: string
}) {
  const decir = useDecirLoQuePaso()
  const { ejecutar, enviando, error } = useAccion(
    confirmarEtapaDelArea,
    (r) =>
      decir(
        `${r.mensaje ?? `«${etapa.nombre}» confirmada.`}${pasaLaEntrega ? ' Como el código pasa la entrega al cliente, también les llegó a Administración y a Gerencia.' : ''}`,
        true,
      ),
    {
    corrige: true,
    documento: `${etapa.id}/confirmar`,
  })
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        ocupado={enviando}
        aria-label={`Confirmar «${etapa.nombre}» como la armó el área`}
        aria-describedby={pasaLaEntrega}
        data-confirmar-etapa={etapa.nombre}
        onClick={() => {
          const datos = new FormData()
          datos.set('id', etapa.id)
          datos.set('codigo', codigo)
          datos.set('nombre_visto', etapa.nombre)
          datos.set('inicio_visto', etapa.inicio_plan ?? '')
          datos.set('fin_visto', etapa.fin_plan ?? '')
          ejecutar(datos)
        }}
      >
        <CheckCheck aria-hidden className="size-4" />
        Confirmar
      </Boton>
      {error && (
        <p role="alert" className="order-last w-0 min-w-full basis-full text-pretty text-sm text-peligro xl:text-right">
          {error}
        </p>
      )}
    </>
  )
}

/** «No ampliar»: con su motivo, que le llega al área para que ajuste sus actividades. */
export function NoAmpliarElPlazo({ etapa }: { etapa: { id: string; nombre: string } }) {
  const decir = useDecirLoQuePaso()
  const [abierta, setAbierta] = useState(false)
  const cerrar = () => setAbierta(false)
  const { alEnviar, enviando, error } = useEnvio(
    noAmpliarElPlazo,
    (r) => {
      decir(r.mensaje ?? 'Plazo sin ampliar.', true)
      setAbierta(false)
    },
    { corrige: true, documento: `${etapa.id}/no-ampliar` },
  )
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => setAbierta(true)}
        aria-label={`No ampliar el plazo de «${etapa.nombre}»`}
        data-no-ampliar={etapa.nombre}
      >
        <CalendarX aria-hidden className="size-4" />
        No ampliar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`No ampliar el plazo de «${etapa.nombre}»`}
        descripcion="El área tiene actividades fuera de su plazo. Si no le das más días, dile por qué: le llega el aviso con tu motivo para que las ajuste."
        ancho="lg"
      >
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="id" value={etapa.id} />
          <fieldset disabled={enviando} className="min-w-0">
            <Campo etiqueta="Motivo" htmlFor={`no-ampliar-motivo-${etapa.id}`} requerido ayuda="Queda anotado en la etapa, y el área lo lee en su aviso.">
              <AreaTexto
                id={`no-ampliar-motivo-${etapa.id}`}
                name="motivo"
                minLength={5}
                maxLength={500}
                rows={3}
                required
                placeholder="Por ejemplo, la entrega al cliente no se mueve: el área reparte el trabajo en su plazo"
              />
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={cerrar} texto="No ampliar el plazo" />
        </form>
      </Ventana>
    </>
  )
}
