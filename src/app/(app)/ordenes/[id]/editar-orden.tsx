'use client'

import { Lock } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef, useState } from 'react'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion, AreaTexto } from '@/components/ui/campos'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Ventana } from '@/components/ui/ventana'
import { codigoPorConfirmar, esDelCodigoInterno } from '@/lib/dominio/codigo-interno'
import { refrescarSiEsDeLaPestana, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import type { TRABA_SIN_LEER, TrabaDelCodigo } from '@/lib/datos/edicion-ot'
import type { obtenerOrden } from '@/lib/datos/ordenes'
import { editarOrdenConHistorial } from './acciones-edicion'

const SIN_LEER: typeof TRABA_SIN_LEER = 'no-se-pudo-leer'
/** Con más clases que estas, la frase de la base trae las cuatro primeras y el pliegue, todas (`decir_lo_registrado`). */
const CABEN_EN_LA_FRASE = 5

export function EditarOrden({ orden, trabaDelCodigo = null }: {
  orden: NonNullable<Awaited<ReturnType<typeof obtenerOrden>>>
  /** Por qué el código interno no se cambia (lo que lleva registrado, otra OT, el costo cerrado), con las palabras de la base. */
  trabaDelCodigo?: TrabaDelCodigo | typeof TRABA_SIN_LEER | null
}) {
  const [abierta, abrir] = useState(false)
  // Con `?editar=codigo` (la OT que se quedó sin código, desde Cotización) el
  // cursor va al código interno, que es lo que se viene a dar.
  const alCodigo = useRef(false)
  // «Por completar», en la lista de OT, llega con `?editar=1`: se abre sola y se
  // quita `editar` de la dirección. Se lee de la dirección y no de la página: el
  // árbol que Next guarda para «Atrás» y «Adelante» traía el pedido y la volvía a
  // abrir sin que nadie la pidiera. Fuera del efecto (un tic después) porque el
  // doble montaje del modo estricto cancela el primero; el segundo la abre.
  useEffect(() => {
    const pide = new URLSearchParams(window.location.search).get('editar')
    if (pide !== '1' && pide !== 'codigo') return
    const t = setTimeout(() => {
      const url = new URL(window.location.href)
      url.searchParams.delete('editar')
      // Con `null`, Next se entera (Linking and Navigating › replaceState): si se le
      // pasa su estado, el refresco tras guardar volvía a poner `editar=1`.
      window.history.replaceState(null, '', url)
      alCodigo.current = pide === 'codigo'
      abrir(true)
    })
    return () => clearTimeout(t)
  }, [])
  // Después del foco que pone la ventana al abrirse (su efecto corre antes que este).
  useEffect(() => {
    if (!abierta || !alCodigo.current) return
    alCodigo.current = false
    const campo = document.getElementById('editar-codigo')
    if (campo instanceof HTMLInputElement && !campo.readOnly) campo.focus()
  }, [abierta])
  const [mensaje, avisar] = useState('')
  const router = useRouter()
  // El código escrito que ya tiene algo registrado y todavía no es de ninguna
  // unidad: se confirma con su casilla. Aparte del rechazo, que se borra al volver
  // a enviar y se llevaba la casilla de la vista.
  const [porConfirmar, pedirConfirmar] = useState<{ codigo: string; texto: string } | null>(null)
  // La base rechazó el código por algo que esta pantalla no sabía (se registró con
  // la ventana abierta): ya no se ofrece corregirlo, y al cerrar se pone al día y
  // vuelve a abrirse diciéndolo.
  const [rechazado, anotarRechazo] = useState(false)
  // Corrige lo que la OT muestra: se cierra con la OT ya al día (`corrige`).
  const { alEnviar, enviando, error, limpiar } = useEnvio(async (previo: unknown, datos: FormData) => {
    const r = await editarOrdenConHistorial(previo, datos)
    if (!r.ok) {
      const codigo = codigoPorConfirmar(r.error)
      if (codigo) pedirConfirmar({ codigo, texto: r.error })
      else if (esDelCodigoInterno(r.error)) anotarRechazo(true)
    }
    return r
  }, r => {
    anotarRechazo(false)
    pedirConfirmar(null)
    abrir(false); avisar(r.mensaje ?? 'Cambio guardado.')
  }, { corrige: true })
  function cerrar() {
    if (enviando) return
    abrir(false)
    pedirConfirmar(null)
    if (!rechazado) return
    anotarRechazo(false)
    startTransition(() => refrescarSiEsDeLaPestana(router))
  }
  // El código con trabajo no se cambia: los requerimientos, las compras, las horas
  // y las etapas se quedarían en el de antes. Se dice antes de escribir, no al enviar.
  const codigoFijo = !orden.unidad || trabaDelCodigo !== null
  const codigoDeAntes = orden.unidad?.codigo_interno ?? ''
  const ayudaDelCodigo = !orden.unidad
    ? 'Esta OT no tiene una unidad registrada.'
    : trabaDelCodigo === null && codigoDeAntes && !rechazado && !porConfirmar ? 'Puedes corregirlo mientras no tenga nada registrado.' : undefined
  const motivoDeLaTraba = trabaDelCodigo === SIN_LEER
    ? 'No se pudo comprobar si el código interno se puede cambiar, así que por ahora queda como está. Lo demás sí se guarda. Para cambiarlo, vuelve a cargar la pantalla en un momento.'
    : trabaDelCodigo?.motivo ?? null
  const todoLoQueTiene = trabaDelCodigo && trabaDelCodigo !== SIN_LEER && trabaDelCodigo.lleva.length > CABEN_EN_LA_FRASE ? trabaDelCodigo.lleva : null
  // Lo que se registró con la ventana ya abierta, u otra unidad con ese código: se dice en el campo.
  const errorDelCodigo = esDelCodigoInterno(error) && !codigoPorConfirmar(error) ? error : null
  const alRechazo = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => codigoPorConfirmar(error) ? document.getElementById('editar-codigo-confirmado')
    : errorDelCodigo ? document.getElementById('editar-codigo') : alRechazo.current)
  /** Tras un rechazo del código: se deja el que estaba, sin volver a escribirlo, y lo demás se puede guardar. */
  function dejarElDeAntes() {
    const campo = document.getElementById('editar-codigo')
    if (!(campo instanceof HTMLInputElement)) return
    campo.value = codigoDeAntes
    pedirConfirmar(null)
    limpiar()
    campo.focus()
  }
  return <>
    <Boton variante="secundario" tamano="sm" onClick={() => { avisar(''); abrir(true) }}>Editar OT</Boton>
    {mensaje && <p role="status" className="py-2 text-sm text-exito">{mensaje}</p>}
    <Ventana abierta={abierta} alCerrar={cerrar} titulo={`Editar OT ${orden.numero}`}>
      <form onSubmit={alEnviar} className="space-y-4">
        <input type="hidden" name="orden_id" value={orden.id} />
        <input type="hidden" name="version" value={orden.actualizado_en} />
        <input type="hidden" name="unidad_version" value={orden.unidad?.actualizado_en ?? ''} />
        <input type="hidden" name="codigo_de_antes" value={codigoDeAntes} />
        <p className="text-sm text-texto-suave">Se conserva el número de OT. Cada edición registra el motivo, quién la hizo y los valores anteriores.</p>
        <Campo etiqueta="Descripción del trabajo" htmlFor="editar-descripcion" requerido>
          <AreaTexto id="editar-descripcion" name="descripcion" defaultValue={orden.descripcion} required minLength={5} maxLength={5000} />
        </Campo>
        <Campo etiqueta="Prioridad" htmlFor="editar-prioridad">
          <Seleccion id="editar-prioridad" name="prioridad" defaultValue={orden.prioridad}>
            <option value="BAJA">Baja</option><option value="NORMAL">Normal</option>
            <option value="ALTA">Alta</option><option value="URGENTE">Urgente</option>
          </Seleccion>
        </Campo>
        <Campo etiqueta="Fecha de entrega al cliente" htmlFor="editar-fecha" requerido>
          <Entrada id="editar-fecha" name="fecha_entrega_comprometida" type="date" required defaultValue={orden.fecha_entrega_comprometida ?? ''} />
        </Campo>
        <div className="space-y-2">
          <Campo etiqueta="Código interno" htmlFor="editar-codigo" ayuda={ayudaDelCodigo} ayudaEnIcono={false} error={errorDelCodigo ?? undefined}>
            <Entrada id="editar-codigo" name="codigo_interno" maxLength={40} readOnly={codigoFijo}
              className="read-only:cursor-default read-only:border-borde read-only:bg-superficie-2"
              aria-describedby={motivoDeLaTraba ? 'editar-codigo-traba' : porConfirmar ? 'editar-codigo-por-confirmar' : undefined}
              onChange={porConfirmar ? () => pedirConfirmar(null) : undefined}
              defaultValue={codigoDeAntes} />
          </Campo>
          {motivoDeLaTraba && (
            <div className="flex items-start gap-2 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-traba-del-codigo>
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-aviso" />
              <div className="min-w-0 flex-1">
                <p id="editar-codigo-traba" className="break-words text-pretty">{motivoDeLaTraba}</p>
                {todoLoQueTiene && (
                  <Pliegue titulo="Ver todo lo registrado" data-todo-lo-registrado="">
                    <ul className="list-disc space-y-1 pb-1 pl-5">{todoLoQueTiene.map(clase => <li key={clase}>{clase}</li>)}</ul>
                  </Pliegue>
                )}
              </div>
            </div>
          )}
          {porConfirmar && (
            <div className="space-y-1 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-codigo-por-confirmar>
              <p id="editar-codigo-por-confirmar" className="break-words text-pretty">{porConfirmar.texto}</p>
              <label className="flex min-h-11 items-center gap-2 sm:min-h-8">
                <input id="editar-codigo-confirmado" name="codigo_confirmado" type="checkbox" required value={porConfirmar.codigo}
                  aria-describedby="editar-codigo-por-confirmar" className="size-4 shrink-0" />
                <span className="min-w-0 break-words text-pretty">Sí, lo registrado en <strong>{porConfirmar.codigo}</strong> es de esta unidad.</span>
              </label>
            </div>
          )}
          {(errorDelCodigo || porConfirmar) && (
            <Boton type="button" variante="secundario" tamano="sm" disabled={enviando} onClick={dejarElDeAntes} data-codigo-de-antes>
              {codigoDeAntes ? `Volver a ${codigoDeAntes}` : 'Dejar la unidad sin código'}
            </Boton>
          )}
        </div>
        <input type="hidden" name="marca" value={orden.unidad?.marca ?? ''} />
        <input type="hidden" name="modelo" value={orden.unidad?.modelo ?? ''} />
        <Campo etiqueta="Motivo del cambio" htmlFor="editar-motivo" requerido>
          <AreaTexto id="editar-motivo" name="motivo" required minLength={5} maxLength={1000} placeholder="Describe qué se corrige y por qué" />
        </Campo>
        {error && !esDelCodigoInterno(error) && <p ref={alRechazo} role="alert" tabIndex={-1} className="text-sm text-peligro">{error}</p>}
        <div className="flex justify-end gap-2">
          <Boton type="button" variante="secundario" disabled={enviando} onClick={cerrar}>Cancelar</Boton>
          <Boton type="submit" cargando={enviando}>Guardar con historial</Boton>
        </div>
      </form>
    </Ventana>
  </>
}
