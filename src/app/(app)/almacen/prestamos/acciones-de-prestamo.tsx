'use client'

import { Ban, FilePlus2, Link2 } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'

import { anularPrestamo, enlazarRqDeReposicion, registrarRqDeReposicion } from './acciones'

type Listo = { texto: string; n: number } | null

/** El aviso de «listo» de la fila: siempre puesto, para que el lector lo anuncie al cambiar. */
function AvisoDeLaFila({ listo }: { listo: Listo }) {
  return (
    <p role="status" className={listo ? 'order-last basis-full text-xs text-exito md:text-right' : 'sr-only'}>
      {listo && <span key={listo.n}>{listo.texto}</span>}
    </p>
  )
}

/**
 * Lo que Requerimientos hace con un préstamo pendiente: registrar el RQ de
 * reposición del código dueño, o enlazar uno que ya registró.
 */
export function ReponerPrestamo({
  prestamoId,
  descripcion,
  codigoDueno,
  areas,
  rqs,
}: {
  prestamoId: string
  /** «2 GLN de Pintura base para PLA-SR-04», para el título de las ventanas. */
  descripcion: string
  codigoDueno: string
  areas: { id: string; nombre: string }[]
  rqs: { id: string; numero: string; estado: string }[]
}) {
  const [abierta, setAbierta] = useState<'registrar' | 'enlazar' | null>(null)
  // El mismo envío lleva el mismo id: si la respuesta se pierde, la base devuelve el RQ que ya entró.
  const [operacion, setOperacion] = useState(() => crypto.randomUUID())
  const [listo, setListo] = useState<Listo>(null)
  const terminar = (r: { mensaje?: string }) => {
    setAbierta(null)
    setOperacion(crypto.randomUUID())
    setListo((previo) => ({ texto: r.mensaje ?? 'Listo.', n: (previo?.n ?? 0) + 1 }))
  }
  const registrar = useEnvio(registrarRqDeReposicion, terminar, { documento: `prestamo:${prestamoId}:rq` })
  const enlazar = useEnvio(enlazarRqDeReposicion, terminar, { documento: `prestamo:${prestamoId}:enlazar`, corrige: true })
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="contorno"
        onClick={() => {
          setListo(null)
          setAbierta('registrar')
        }}
        aria-label={`Registrar el RQ de reposición de ${codigoDueno}: ${descripcion}`}
        data-registrar-reposicion
      >
        <FilePlus2 aria-hidden className="size-4" />
        Registrar RQ
      </Boton>
      {rqs.length > 0 && (
        <Boton
          type="button"
          tamano="sm"
          variante="fantasma"
          onClick={() => {
            setListo(null)
            setAbierta('enlazar')
          }}
          aria-label={`Enlazar un RQ ya registrado de ${codigoDueno}: ${descripcion}`}
          data-enlazar-reposicion
        >
          <Link2 aria-hidden className="size-4" />
          Enlazar RQ
        </Boton>
      )}
      <AvisoDeLaFila listo={listo} />

      <Ventana
        abierta={abierta === 'registrar'}
        alCerrar={() => setAbierta(null)}
        titulo={`RQ de reposición para ${codigoDueno}`}
        descripcion={`Repone ${descripcion}. El RQ lleva ese material y esa cantidad, va con el código ${codigoDueno} y sigue el camino de todo RQ.`}
        ancho="md"
      >
        <form onSubmit={registrar.alEnviar} className="space-y-4">
          <input type="hidden" name="prestamo_id" value={prestamoId} />
          <input type="hidden" name="operacion_id" value={operacion} />
          <fieldset disabled={registrar.enviando} className="space-y-3">
            <Campo etiqueta="Área que pide" htmlFor={`rep-area-${prestamoId}`} requerido>
              <Seleccion id={`rep-area-${prestamoId}`} name="area_id" required defaultValue="">
                <option value="" disabled>
                  Elige el área
                </option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </Seleccion>
            </Campo>
            <Campo
              etiqueta="Justificación"
              htmlFor={`rep-just-${prestamoId}`}
              requerido
              ayuda="De 10 a 1000 caracteres. Se lee en el RQ."
              ayudaEnIcono={false}
            >
              <AreaTexto
                id={`rep-just-${prestamoId}`}
                name="justificacion"
                required
                minLength={10}
                maxLength={1000}
                rows={3}
                defaultValue={`Reposición de lo que Almacén prestó de ${codigoDueno}.`}
              />
            </Campo>
            <Campo etiqueta="Fecha requerida" htmlFor={`rep-fecha-${prestamoId}`} ayuda="Si se sabe." ayudaEnIcono={false}>
              <Entrada id={`rep-fecha-${prestamoId}`} name="fecha_requerida" type="date" />
            </Campo>
          </fieldset>
          <PieDeVentana
            error={registrar.error}
            enviando={registrar.enviando}
            alCancelar={() => setAbierta(null)}
            texto="Registrar el RQ"
          />
        </form>
      </Ventana>

      <Ventana
        abierta={abierta === 'enlazar'}
        alCerrar={() => setAbierta(null)}
        titulo={`Enlazar un RQ de ${codigoDueno}`}
        descripcion={`Un RQ ya registrado de ${codigoDueno} que pide solo ${descripcion}.`}
        ancho="md"
      >
        <form onSubmit={enlazar.alEnviar} className="space-y-4">
          <input type="hidden" name="prestamo_id" value={prestamoId} />
          <fieldset disabled={enlazar.enviando} className="space-y-3">
            <Campo etiqueta="RQ que lo repone" htmlFor={`rep-rq-${prestamoId}`} requerido>
              <Seleccion id={`rep-rq-${prestamoId}`} name="requerimiento_id" required defaultValue={rqs.length === 1 ? rqs[0].id : ''}>
                {rqs.length > 1 && (
                  <option value="" disabled>
                    Elige el RQ
                  </option>
                )}
                {rqs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.numero}
                  </option>
                ))}
              </Seleccion>
            </Campo>
          </fieldset>
          <PieDeVentana error={enlazar.error} enviando={enlazar.enviando} alCancelar={() => setAbierta(null)} texto="Enlazar" />
        </form>
      </Ventana>
    </>
  )
}

/** Almacén anula el préstamo que no llegó a ser: la salida volvió entera al almacén. */
export function AnularPrestamo({ prestamoId, descripcion }: { prestamoId: string; descripcion: string }) {
  const [abierta, setAbierta] = useState(false)
  const [listo, setListo] = useState<Listo>(null)
  const { alEnviar, enviando, error } = useEnvio(
    anularPrestamo,
    (r) => {
      setAbierta(false)
      setListo((previo) => ({ texto: r.mensaje ?? 'Anulado.', n: (previo?.n ?? 0) + 1 }))
    },
    { documento: `prestamo:${prestamoId}:anular`, corrige: true },
  )
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        onClick={() => {
          setListo(null)
          setAbierta(true)
        }}
        aria-label={`Anular el préstamo de ${descripcion}`}
        data-anular-prestamo
      >
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <AvisoDeLaFila listo={listo} />
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular el préstamo"
        descripcion={`${descripcion}. Se anula solo si su salida volvió entera al almacén con una devolución: entonces no se prestó nada.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="prestamo_id" value={prestamoId} />
          <fieldset disabled={enviando}>
            <Campo etiqueta="Motivo" htmlFor={`anular-${prestamoId}`} requerido ayuda="De 10 a 300 caracteres." ayudaEnIcono={false}>
              <AreaTexto id={`anular-${prestamoId}`} name="motivo" required minLength={10} maxLength={300} rows={2} />
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
