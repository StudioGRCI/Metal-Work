'use client'

import { Ban, CheckCheck } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { hoyLima } from '@/lib/format'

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

/** El pedido que llegó sin su área: el colaborador de Diseño pide solo los insumos (migración 20261209100000). */
type PorCompletar = {
  /** Las del requerimiento de operación: una es obligatoria, Diseño no se deja. */
  areas: { id: string; nombre: string }[]
  /** Lo que puso el sistema al pedirlo, «Material para la OT …»: se muestra, y Requerimientos escribe para qué es. */
  justificacion: string
}

/**
 * Requerimientos valida el pedido de un área y lo pasa a Almacén (migración
 * 20261201100000), con una nota opcional que leen Almacén y quien lo pidió.
 * Al del colaborador de Diseño, que pide solo los insumos, le pone el área que
 * lo necesita y completa para qué es (`completa`).
 * Corrige lo que la tarjeta muestra: se cierra con la lista ya al día.
 */
export function ValidarRequerimiento({
  id,
  numero,
  area,
  completa,
  despues,
}: {
  id: string
  numero: string
  area: string
  completa?: PorCompletar
  /** Almacén ya lo revisó sin esperar (regla 15): quién y por qué. */
  despues?: { motivo: string; puesto: string }
}) {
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
  // La justificación que no basta se dice en su campo, y el cursor va ahí (skill `diseno` › Formularios).
  const deLaJustificacion = completa && error && /para qué se necesita|justificación/i.test(error) ? error : null
  useCursorAlRechazo(enviando, deLaJustificacion, () => document.getElementById(`rq-justificacion-validacion-${id}`))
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
        descripcion={
          despues
            ? `${despues.puesto} lo revisó sin esperar tu validación: «${despues.motivo}». Valídalo para cerrar el pendiente; a ${area} le llega que lo validaste. Si algo está mal, ciérrala y corrígelo antes.`
            : completa
            ? `${area} pidió solo los insumos: pon el área que los necesita y para qué son. Después pasa a Almacén y a quien lo pidió le llega que lo validaste.`
            : `Pasa a Almacén para revisar el stock, y a ${area} le llega que lo validaste. Si se pasa del metrado de Diseño, Almacén lo revisa cuando tenga su sustento y el visto. Si algo está mal, ciérrala y corrígelo antes.`
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          {despues && <input type="hidden" name="despues" value="1" />}
          {completa && (
            <>
              <Campo etiqueta="Área que lo necesita" htmlFor={`rq-area-validacion-${id}`} requerido>
                <Seleccion id={`rq-area-validacion-${id}`} name="area_id" required defaultValue="">
                  <option value="" disabled>
                    Elige el área
                  </option>
                  {completa.areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Campo
                etiqueta="Justificación"
                htmlFor={`rq-justificacion-validacion-${id}`}
                requerido
                ayuda={`Al pedirlo decía «${completa.justificacion}». Escribe para qué se necesita: Almacén y quien compra la leen para priorizar.`}
                ayudaEnIcono={false}
                error={deLaJustificacion ?? undefined}
              >
                <AreaTexto
                  id={`rq-justificacion-validacion-${id}`}
                  name="justificacion"
                  required
                  minLength={10}
                  maxLength={1000}
                  rows={2}
                  placeholder="Por ejemplo: planchas del piso del furgón; el stock se acabó."
                />
              </Campo>
              <Campo etiqueta="Se necesita para el" htmlFor={`rq-fecha-validacion-${id}`} ayuda="Opcional: el día en que el área lo necesita.">
                <Entrada id={`rq-fecha-validacion-${id}`} name="fecha_requerida" type="date" min={hoyLima()} />
              </Campo>
            </>
          )}
          {/* Ya revisado por Almacén, la nota es para quien lo pidió. */}
          <Campo
            etiqueta={despues ? 'Nota para quien lo pidió' : 'Nota para Almacén y quien lo pidió'}
            htmlFor={`rq-nota-validacion-${id}`}
            ayuda={despues ? 'Opcional. Por ejemplo, algo que corregir en el próximo pedido.' : 'Opcional. Por ejemplo, qué revisar primero o de dónde sacarlo.'}
          >
            <AreaTexto id={`rq-nota-validacion-${id}`} name="nota" maxLength={500} rows={3} />
          </Campo>
          <PieDeVentana error={deLaJustificacion ? null : error} enviando={enviando} alCancelar={() => setAbierta(false)} texto={despues ? 'Validar' : 'Validar y pasar a Almacén'} />
        </form>
      </Ventana>
    </>
  )
}
