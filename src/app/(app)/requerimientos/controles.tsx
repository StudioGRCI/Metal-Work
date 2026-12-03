'use client'

import { Ban, CheckCheck } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import { anularRequerimiento, validarRequerimiento } from './acciones'

/**
 * Lo que contestó la base al validar o rechazar un pedido. La tarjeta deja de
 * ser un pedido (y en «Por validar» se va de la lista), así que el aviso vive en
 * la página (`AvisoDelPedido`), no junto al botón que se va con ella. No se
 * guarda (`guardar`): dice que algo se hizo, y vive mientras la página está abierta.
 */
const CLAVE_DEL_AVISO = 'rq-pedido-resuelto'

/** El aviso de lo último que se validó o rechazó, arriba de la lista. Siempre puesto: el que nace con su texto no se anuncia. */
export function AvisoDelPedido() {
  const [aviso] = useEstadoCompartido<string | null>(CLAVE_DEL_AVISO, null)
  return (
    <p role="status" className={aviso ? 'rounded-lg border border-exito bg-exito-suave px-4 py-3 text-sm text-texto' : 'sr-only'} data-aviso-del-pedido>
      {aviso}
    </p>
  )
}

/**
 * Anular un requerimiento que Logística todavía no empieza: con motivo, sin
 * borrarlo. El pedido de un área que Requerimientos no valida se rechaza
 * (`rechazo`): queda anulado igual, y a quien lo pidió le llega el motivo.
 */
export function AnularRequerimiento({ id, numero, rechazo = false }: { id: string; numero: string; rechazo?: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [, setAviso] = useEstadoCompartido<string | null>(CLAVE_DEL_AVISO, null)
  // El rechazo corrige lo que se ve: la ventana se cierra con la tarjeta ya fuera de «Por validar».
  const { alEnviar, enviando, error } = useEnvio(
    anularRequerimiento,
    (r) => {
      setAbierta(false)
      if (rechazo) setAviso(r.mensaje ?? `Pedido ${numero} rechazado.`)
    },
    { corrige: rechazo, documento: id },
  )
  return (
    <>
      <Boton
        type="button"
        // Rechazar es una decisión, como «No autorizar» del metrado: conserva el rojo (skill `diseno`).
        variante={rechazo ? 'contornoPeligro' : 'fantasma'}
        tamano="sm"
        onClick={() => setAbierta(true)}
        aria-label={rechazo ? `Rechazar el pedido ${numero}` : undefined}
      >
        <Ban aria-hidden className="size-4" />
        {rechazo ? 'Rechazar' : 'Anular'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={rechazo ? `Rechazar el pedido ${numero}` : `Anular el requerimiento ${numero}`}
        descripcion={
          rechazo
            ? 'No se borra: queda anulado con su número, tu motivo y la fecha, y a quien lo pidió le llega el motivo. Si solo hay que cambiar algo, ciérrala y corrígelo.'
            : 'No se borra: queda con su número, el motivo y la fecha. Almacén y Logística dejan de verlo por atender.'
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Motivo" htmlFor={`rq-motivo-${id}`} requerido>
            <AreaTexto
              id={`rq-motivo-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              placeholder={
                rechazo
                  ? 'Por ejemplo: ya se pidió en el RQ-0012; ese material no es para esta unidad.'
                  : 'Por ejemplo: se pidió dos veces; el área ya lo consiguió en almacén.'
              }
            />
          </Campo>
          {error && (
            <p role="alert" className="text-sm text-peligro">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            {/* El rechazo corrige lo que se ve: mientras envía no se cancela (src/lib/envio.ts, `corrige`). */}
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)} disabled={rechazo && enviando}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={enviando}>
              {rechazo ? 'Rechazar' : 'Anular'}
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/**
 * Requerimientos valida el pedido de un área y lo pasa a Almacén (migración
 * 20261201100000), con una nota opcional que leen Almacén y quien lo pidió.
 * Corrige lo que la tarjeta muestra: se cierra con la lista ya al día.
 */
export function ValidarRequerimiento({ id, numero, area }: { id: string; numero: string; area: string }) {
  const [abierta, setAbierta] = useState(false)
  const [, setAviso] = useEstadoCompartido<string | null>(CLAVE_DEL_AVISO, null)
  const { alEnviar, enviando, error } = useEnvio(
    validarRequerimiento,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? `Pedido ${numero} validado.`)
    },
    { corrige: true, documento: id },
  )
  return (
    <>
      <Boton type="button" variante="primario" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Validar el pedido ${numero}`}>
        <CheckCheck aria-hidden className="size-4" />
        Validar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Validar el pedido ${numero}`}
        descripcion={`Pasa a Almacén para revisar el stock, y a ${area} le llega que lo validaste. Si se pasa del metrado de Diseño, Almacén lo revisa cuando tenga su sustento y el visto. Si algo está mal, ciérrala y corrígelo antes.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo
            etiqueta="Nota para Almacén y quien lo pidió"
            htmlFor={`rq-nota-validacion-${id}`}
            ayuda="Opcional. Por ejemplo, qué revisar primero o de dónde sacarlo."
          >
            <AreaTexto id={`rq-nota-validacion-${id}`} name="nota" maxLength={500} rows={3} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Validar y pasar a Almacén" />
        </form>
      </Ventana>
    </>
  )
}
