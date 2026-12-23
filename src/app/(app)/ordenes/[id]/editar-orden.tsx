'use client'

import { useEffect, useRef, useState } from 'react'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion, AreaTexto } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import type { TRABA_SIN_LEER } from '@/lib/datos/edicion-ot'
import type { obtenerOrden } from '@/lib/datos/ordenes'
import { editarOrdenConHistorial } from './acciones-edicion'

const SIN_LEER: typeof TRABA_SIN_LEER = 'no-se-pudo-leer'

export function EditarOrden({ orden, trabaDelCodigo = null }: {
  orden: NonNullable<Awaited<ReturnType<typeof obtenerOrden>>>
  /** Por qué el código interno ya no se cambia (lo que lleva registrado), con las palabras de la base. */
  trabaDelCodigo?: string | null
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
  // Corrige lo que la OT muestra: se cierra con la OT ya al día (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(editarOrdenConHistorial, r => {
    abrir(false); avisar(r.mensaje ?? 'Cambio guardado.')
  }, { corrige: true })
  // El código con trabajo no se cambia: los requerimientos, las compras, las horas
  // y las etapas se quedarían en el de antes. Se dice antes de escribir, no al enviar.
  const codigoFijo = !orden.unidad || trabaDelCodigo !== null
  const ayudaDelCodigo = !orden.unidad
    ? 'Esta OT no tiene una unidad registrada.'
    : trabaDelCodigo === SIN_LEER
      ? 'No se pudo comprobar si este código ya tiene trabajo. Para corregirlo, vuelve a cargar la pantalla en un momento.'
      : trabaDelCodigo ?? (orden.unidad.codigo_interno ? 'Puedes corregirlo mientras no tenga nada registrado.' : undefined)
  // Lo que se registró con la ventana ya abierta, u otra unidad con ese código: se dice en el campo.
  const errorDelCodigo = error && /^(El|Ese|El costo del) código /.test(error) ? error : null
  const alRechazo = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => (errorDelCodigo ? document.getElementById('editar-codigo') : alRechazo.current))
  return <>
    <Boton variante="secundario" tamano="sm" onClick={() => { avisar(''); abrir(true) }}>Editar OT</Boton>
    {mensaje && <p role="status" className="py-2 text-sm text-exito">{mensaje}</p>}
    <Ventana abierta={abierta} alCerrar={() => { if (!enviando) abrir(false) }} titulo={`Editar OT ${orden.numero}`}>
      <form onSubmit={alEnviar} className="space-y-4">
        <input type="hidden" name="orden_id" value={orden.id} />
        <input type="hidden" name="version" value={orden.actualizado_en} />
        <input type="hidden" name="unidad_version" value={orden.unidad?.actualizado_en ?? ''} />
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
        <Campo etiqueta="Código interno" htmlFor="editar-codigo" ayuda={ayudaDelCodigo} ayudaEnIcono={false} error={errorDelCodigo ?? undefined}>
          <Entrada id="editar-codigo" name="codigo_interno" maxLength={40} readOnly={codigoFijo} className={codigoFijo ? 'bg-superficie-2' : undefined}
            defaultValue={orden.unidad?.codigo_interno ?? ''} />
        </Campo>
        <input type="hidden" name="marca" value={orden.unidad?.marca ?? ''} />
        <input type="hidden" name="modelo" value={orden.unidad?.modelo ?? ''} />
        <Campo etiqueta="Motivo del cambio" htmlFor="editar-motivo" requerido>
          <AreaTexto id="editar-motivo" name="motivo" required minLength={5} maxLength={1000} placeholder="Describe qué se corrige y por qué" />
        </Campo>
        {error && !errorDelCodigo && <p ref={alRechazo} role="alert" tabIndex={-1} className="text-sm text-peligro">{error}</p>}
        <div className="flex justify-end gap-2">
          <Boton type="button" variante="secundario" disabled={enviando} onClick={() => abrir(false)}>Cancelar</Boton>
          <Boton type="submit" cargando={enviando}>Guardar con historial</Boton>
        </div>
      </form>
    </Ventana>
  </>
}
