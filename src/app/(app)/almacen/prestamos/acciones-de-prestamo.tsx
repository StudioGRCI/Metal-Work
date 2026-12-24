'use client'

import { Ban, FilePlus2, Link2 } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { deLaFila, useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import { anularPrestamo, enlazarRqDeReposicion, registrarRqDeReposicion } from './acciones'

type Listo = { texto: string; n: number } | null
const CLAVE_DEL_AVISO = 'prestamos:listo'

/** Lo que dice el aviso de arriba de la lista: la fila se va de la pestaña al registrar o anular. */
function useAvisoDePrestamos() {
  const [listo, setListo] = useEstadoCompartido<Listo>(CLAVE_DEL_AVISO, null)
  return {
    decir: (texto: string) => setListo({ texto, n: (listo?.n ?? 0) + 1 }),
    callar: () => setListo(null),
  }
}

/**
 * El aviso de «listo», arriba de la lista y siempre puesto: el préstamo que
 * se repone o se anula se va de la pestaña, y el aviso de su fila se iba con
 * él.
 */
export function AvisoDePrestamos() {
  const [listo] = useEstadoCompartido<Listo>(CLAVE_DEL_AVISO, null)
  return (
    <p role="status" className={listo ? 'rounded-md bg-exito-suave px-3 py-2 text-sm text-exito' : 'sr-only'}>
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
  cuanto,
  codigoDueno,
  codigoDestino,
  areas,
  rqs,
}: {
  prestamoId: string
  /** «2 GLN de Pintura base», lo que se prestó. */
  cuanto: string
  codigoDueno: string
  codigoDestino: string
  areas: { id: string; nombre: string }[]
  rqs: { id: string; numero: string; estado: string }[]
}) {
  const [abierta, setAbierta] = useState<'registrar' | 'enlazar' | null>(null)
  // El mismo envío lleva el mismo id: si la respuesta se pierde, la base
  // compara lo que trae con el RQ que ya entró y devuelve ese mismo, o dice
  // que lo primero ya quedó. Se renueva solo cuando entró.
  const [operacion, setOperacion] = useState(() => crypto.randomUUID())
  const aviso = useAvisoDePrestamos()
  const queSePresto = `Lo que se prestó de ${codigoDueno} a ${codigoDestino}: ${cuanto}.`
  const terminar = (r: { mensaje?: string }) => {
    setAbierta(null)
    setOperacion(crypto.randomUUID())
    aviso.decir(r.mensaje ?? 'Listo.')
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
          aviso.callar()
          setAbierta('registrar')
        }}
        aria-label={`Registrar el RQ de reposición de ${codigoDueno}: ${cuanto} prestado a ${codigoDestino}`}
        data-registrar-reposicion
      >
        <FilePlus2 aria-hidden className="size-4" />
        Registrar RQ
      </Boton>
      {rqs.length > 0 && (
        <Boton
          type="button"
          tamano="sm"
          variante="contorno"
          onClick={() => {
            aviso.callar()
            setAbierta('enlazar')
          }}
          aria-label={`Enlazar un RQ ya registrado de ${codigoDueno}: ${cuanto} prestado a ${codigoDestino}`}
          data-enlazar-reposicion
        >
          <Link2 aria-hidden className="size-4" />
          Enlazar RQ
        </Boton>
      )}
      <Ventana
        abierta={abierta === 'registrar'}
        alCerrar={() => setAbierta(null)}
        titulo={`RQ de reposición para ${codigoDueno}`}
        descripcion={`${queSePresto} El RQ lleva ese material y esa cantidad, va con el código ${codigoDueno} y sigue el camino de todo RQ.`}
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
        descripcion={`${queSePresto} Elige un RQ de ${codigoDueno}, registrado después del préstamo, que pida solo eso.`}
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
export function AnularPrestamo({
  prestamoId,
  cuanto,
  codigoDueno,
  codigoDestino,
}: {
  prestamoId: string
  cuanto: string
  codigoDueno: string
  codigoDestino: string
}) {
  const [abierta, setAbierta] = useState(false)
  const aviso = useAvisoDePrestamos()
  const { alEnviar, enviando, error } = useEnvio(
    anularPrestamo,
    (r) => {
      setAbierta(false)
      aviso.decir(r.mensaje ?? 'Anulado.')
    },
    { corrige: true, ...deLaFila(`prestamo:${prestamoId}:anular`, `la anulación del préstamo de ${cuanto} de ${codigoDueno} a ${codigoDestino}`) },
  )
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        onClick={() => {
          aviso.callar()
          setAbierta(true)
        }}
        aria-label={`Anular el préstamo de ${cuanto} de ${codigoDueno} a ${codigoDestino}`}
        data-anular-prestamo
      >
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Anular el préstamo"
        descripcion={`Lo que se prestó de ${codigoDueno} a ${codigoDestino}: ${cuanto}. Se anula solo si su salida volvió entera al almacén con una devolución: entonces no se prestó nada.`}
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
