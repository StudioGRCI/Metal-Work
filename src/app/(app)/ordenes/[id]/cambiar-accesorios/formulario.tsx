'use client'

import { Plus, Undo2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'

import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { AccesorioParaCambiar } from '@/lib/datos/cambios-de-accesorios'
import { comoVa, enUnRenglon, mayusculas, paraComparar, PIERDE_EL_VISTO_BUENO, queCambia } from '@/lib/dominio/cambio-de-accesorios'
import { navegarSiEsDeLaPestana, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { cambiarAccesoriosDeLaOt } from './acciones'

const SIN_CAMBIOS = 'No cambiaste ningún accesorio: agrega, quita o cambia lo que haga falta antes de guardar.'

type Fila = {
  clave: string
  /** El id del que ya estaba; `null` en el que se agrega. */
  id: string | null
  descripcion: string
  cantidad: string
  unidad: string
  incluye: boolean
  verificado: boolean
  verificadoPor: string | null
  quitado: boolean
  /** Cómo estaba al abrir, para decir si cambia. */
  original: { descripcion: string; cantidad: string; unidad: string; incluye: boolean } | null
}

const cantidadValida = (c: string) => c.trim() === '' || (/^\d{1,6}(\.\d{1,2})?$/.test(c.trim()) && Number(c) > 0)
// Como la base los compara: sin espacios a los lados ni diferencia entre mayúsculas y
// minúsculas (la OT los dice en mayúsculas), la cantidad vacía es 1 y la unidad vacía, «unid».
const normal = (a: { descripcion: string; cantidad: string; unidad: string; incluye: boolean }) =>
  `${paraComparar(a.descripcion)}|${a.cantidad.trim() === '' ? 1 : Number(a.cantidad)}|${a.unidad.trim() || 'unid'}|${a.incluye}`
const cambia = (f: Fila) => Boolean(f.original) && !f.quitado && normal(f) !== normal(f.original!)
const mayuscula = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`

/**
 * El cambio de accesorios con el taller ya empezado: el motivo, que va en el
 * aviso, en la OT y en el PDF, y la lista como está. Cada accesorio se
 * cambia, se quita (y se puede volver a poner) o se agrega; el que tiene el
 * visto bueno del taller también, y si cambia lo pierde: hay que volver a
 * dárselo en la ficha de taller. Abajo, lo que va a cambiar en las palabras del aviso.
 */
export function FormularioCambiarAccesorios({
  ot,
  accesorios,
}: {
  ot: { id: string; numero: string; versionQueSigue: number; avanzo: string }
  accesorios: AccesorioParaCambiar[]
}) {
  const router = useRouter()
  const [filas, setFilas] = useState<Fila[]>(() =>
    accesorios.map((a, i) => ({
      clave: `e-${i}`,
      id: a.id,
      descripcion: a.descripcion,
      cantidad: a.cantidad,
      unidad: a.unidad,
      incluye: a.incluye,
      verificado: a.verificado,
      verificadoPor: a.verificadoPor,
      quitado: false,
      original: { descripcion: a.descripcion, cantidad: a.cantidad, unidad: a.unidad, incluye: a.incluye },
    })),
  )
  const siguiente = useRef(0)
  const [intentado, setIntentado] = useState(false)
  const [sinCambios, setSinCambios] = useState(false)
  const version = ot.versionQueSigue
  // Los que pierden su visto bueno con este cambio: el aviso de guardado los nombra.
  const pierden = filas.filter((f) => f.verificado && cambia(f)).map((f) => mayusculas(enUnRenglon(f.descripcion)))

  const { alEnviar, enviando, resultado, error } = useEnvio(
    cambiarAccesoriosDeLaOt,
    (r, desde) => {
      if (r.datos && !r.datos.yaEstaba) {
        const { url, ...dicho } = idaALaOt(r.datos, r.mensaje, pierden)
        navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
      }
    },
    { refrescar: false, siSeVa: { que: 'el cambio de accesorios', enlace: 'Volver a cambiar los accesorios' } },
  )
  const guardado = resultado?.ok && resultado.datos ? idaALaOt(resultado.datos, resultado.mensaje, pierden) : null
  const trabado = enviando || Boolean(guardado)

  const campoMotivo = useRef<HTMLTextAreaElement>(null)
  const avisoError = useRef<HTMLParagraphElement>(null)
  const errorMotivo = error && /^(Escribe por qué cambian|El motivo)/.test(error) ? error : null
  useCursorAlRechazo(enviando, error, () => (errorMotivo ? campoMotivo.current : avisoError.current))

  const poner = (clave: string, cambio: Partial<Fila>) => setFilas((antes) => antes.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)))

  const agregados = filas.filter((f) => !f.id)
  const quitados = filas.filter((f) => f.quitado)
  const cambiados = filas.filter(cambia)
  const hayCambios = agregados.length + quitados.length + cambiados.length > 0
  const quedan = filas.filter((f) => !f.quitado)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    const mala = quedan.find((f) => !f.descripcion.trim() || !cantidadValida(f.cantidad))
    if (mala) {
      evento.preventDefault()
      setIntentado(true)
      requestAnimationFrame(() =>
        document.getElementById(mala.descripcion.trim() ? `cambio-cantidad-${mala.clave}` : `cambio-descripcion-${mala.clave}`)?.focus(),
      )
      return
    }
    if (!hayCambios) {
      evento.preventDefault()
      setSinCambios(true)
      requestAnimationFrame(() => avisoError.current?.focus())
      return
    }
    setSinCambios(false)
    alEnviar(evento, (datos) => {
      datos.set('orden_id', ot.id)
      datos.set('version', String(version))
      datos.set(
        'accesorios',
        JSON.stringify(
          quedan.map((f) => ({ id: f.id, descripcion: f.descripcion, cantidad: f.cantidad, unidad: f.unidad, incluye: f.incluye })),
        ),
      )
    })
  }

  // «No cambiaste nada» se va en cuanto algo cambia: seguía en rojo junto a lo cambiado.
  const aviso = errorMotivo ? null : (error ?? (sinCambios && !hayCambios ? SIN_CAMBIOS : null))
  const conVoBo = filas.filter((f) => f.verificado && !f.quitado && !cambia(f)).length

  return (
    <form onSubmit={enviar} className="max-w-4xl space-y-5" data-cambiar-accesorios-form>
      <fieldset disabled={trabado} className="min-w-0 space-y-5">
        <Tarjeta>
          <TarjetaCabecera
            titulo="Motivo del cambio"
            descripcion={`La ficha pasa a la versión ${version}`}
            ayuda="El PDF de la versión nueva reemplaza al anterior como el que vale; los anteriores quedan en los archivos de la OT. El número de la OT no cambia."
          />
          <TarjetaCuerpo className="space-y-4">
            <p className="text-sm text-texto-suave text-pretty" data-taller-empezado>
              El taller empezó ({ot.avanzo}). La ficha técnica queda como está; aquí cambian solo los accesorios, con aviso a cada área.
            </p>
            <Campo
              etiqueta="Motivo del cambio"
              htmlFor="cambio-motivo"
              ayuda="Por qué cambian los accesorios: va en el aviso a las áreas, en la historia de la OT y en el PDF de la versión nueva"
              error={errorMotivo ?? undefined}
              requerido
            >
              <AreaTexto
                ref={campoMotivo}
                id="cambio-motivo"
                name="motivo"
                required
                minLength={5}
                maxLength={450}
                rows={3}
                placeholder="El cliente pidió dos toldos en vez de uno"
              />
            </Campo>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="Accesorios"
            descripcion={`${quedan.length} ${quedan.length === 1 ? 'queda' : 'quedan'}${conVoBo ? ` · ${conVoBo} con visto bueno del taller` : ''}`}
            ayuda="El accesorio con visto bueno del taller también se cambia o se quita: si cambia, pierde el visto bueno y hay que volver a dárselo en la ficha de taller, donde queda marcado «Por revisar». Si ese visto bueno es lo único que el taller registró en la OT, no se cambia por aquí: la OT volvería a «Aprobada». Desmarca «Incluye» si el cliente ya no lo pide: sale en la OT como «No incluye»."
          />
          <TarjetaCuerpo className="space-y-3">
            {filas.length > 0 && (
              <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
                {filas.map((f, i) => (
                  <FilaDelCambio
                    key={f.clave}
                    numero={i + 1}
                    fila={f}
                    intentado={intentado}
                    alPoner={(cambio) => poner(f.clave, cambio)}
                    alQuitar={() => (f.id ? poner(f.clave, { quitado: true }) : setFilas((antes) => antes.filter((x) => x.clave !== f.clave)))}
                  />
                ))}
              </ul>
            )}
            <Boton
              type="button"
              variante="contorno"
              tamano="sm"
              onClick={() => {
                const clave = `n-${siguiente.current++}`
                setFilas((antes) => [
                  ...antes,
                  { clave, id: null, descripcion: '', cantidad: '1', unidad: 'unid', incluye: true, verificado: false, verificadoPor: null, quitado: false, original: null },
                ])
                requestAnimationFrame(() => document.getElementById(`cambio-descripcion-${clave}`)?.focus())
              }}
            >
              <Plus aria-hidden className="size-3.5" />
              Agregar un accesorio
            </Boton>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Lo que va a cambiar" descripcion={hayCambios ? undefined : 'Todavía nada'} />
          <TarjetaCuerpo>
            {/* Se ve a medida que se cambia: es lo que va a leer cada área en su aviso.
                Sin región que se anuncie: se releía con cada letra. */}
            <div className="space-y-1 text-sm" data-lo-que-va-a-cambiar>
              {!hayCambios ? (
                <p className="text-texto-suave">Agrega, quita o cambia un accesorio y aquí se ve lo que les llegará a las áreas.</p>
              ) : (
                <>
                  {agregados.length > 0 && (
                    <p className="text-pretty">
                      <span className="font-medium text-exito">Se agrega:</span>{' '}
                      {agregados.map((f) => `${mayusculas(f.descripcion.trim() || 'un accesorio sin descripción')} (${comoVa(f)})`).join(', ')}
                    </p>
                  )}
                  {quitados.length > 0 && (
                    <p className="text-pretty">
                      <span className="font-medium text-peligro">Se quita:</span>{' '}
                      {quitados.map((f) => `${mayusculas(f.descripcion)}${f.verificado ? ' (tenía el visto bueno del taller: si ya está montado, se retira)' : ''}`).join(', ')}
                    </p>
                  )}
                  {cambiados.length > 0 && (
                    <p className="text-pretty">
                      <span className="font-medium text-aviso">Cambia:</span>{' '}
                      {cambiados
                        .map((f) => {
                          const que = [queCambia({ antes: f.original!, despues: f }), f.verificado ? PIERDE_EL_VISTO_BUENO : '']
                            .filter(Boolean)
                            .join(', ')
                          return `${mayusculas(f.descripcion.trim())} (${que})`
                        })
                        .join(', ')}
                    </p>
                  )}
                </>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>
      </fieldset>

      {aviso && (
        <p ref={avisoError} tabIndex={-1} role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro outline-none">
          {aviso}
        </p>
      )}

      <YaQuedo ida={guardado} aMedias={guardado?.yaEstaba} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-texto-suave text-pretty">
          Al guardar, el sistema arma el PDF de la versión {version} sin precios ni forma de pago y avisa a cada área que trabaja la unidad, que marca «Enterado».
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <EnlaceBoton href={`/ordenes/${ot.id}`} variante="contorno" tamano="lg">
            Cancelar
          </EnlaceBoton>
          <Boton type="submit" tamano="lg" cargando={enviando} disabled={Boolean(guardado)} className="w-full sm:w-auto" data-guardar-cambio>
            Guardar y avisar a las áreas
          </Boton>
        </div>
      </div>
    </form>
  )
}

function FilaDelCambio({
  numero,
  fila,
  intentado,
  alPoner,
  alQuitar,
}: {
  numero: number
  fila: Fila
  intentado: boolean
  alPoner: (cambio: Partial<Fila>) => void
  alQuitar: () => void
}) {
  const id = `cambio-${fila.clave}`
  const estado = !fila.id ? 'agrega' : fila.quitado ? 'quita' : cambia(fila) ? 'cambia' : fila.verificado ? 'vobo' : 'igual'

  if (fila.quitado) {
    return (
      <li
        className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-1 p-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-3"
        data-accesorio-del-cambio={estado}
      >
        <span className="text-xs text-texto-suave tabular">{numero}.</span>
        {/* En el teléfono la descripción va entera en su renglón y lo demás debajo:
            al lado de la cantidad y la insignia se partía en cuatro renglones. */}
        <span className={cn('min-w-0 font-medium uppercase text-pretty sm:flex-1', fila.quitado && 'text-texto-suave line-through')}>
          {fila.descripcion}
        </span>
        <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm text-texto-suave tabular">
            {fila.cantidad || '1'} {fila.unidad || 'unid'}
            {fila.incluye ? '' : ' · no incluye'}
          </span>
          <Insignia tono="peligro">Se quita</Insignia>
          {fila.verificado && <span className="text-xs text-texto-suave">Tenía el visto bueno del taller</span>}
          <Boton type="button" variante="fantasma" tamano="sm" onClick={() => alPoner({ quitado: false })} aria-label={`Volver a poner el accesorio ${numero}`}>
            <Undo2 aria-hidden className="size-3.5" />
            Volver a ponerlo
          </Boton>
        </div>
      </li>
    )
  }

  const sinDescripcion = intentado && !fila.descripcion.trim()
  const malaCantidad = intentado && !cantidadValida(fila.cantidad)
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 p-3 sm:grid-cols-[auto_minmax(0,1fr)_5rem_5rem_auto_auto] sm:items-center" data-accesorio-del-cambio={estado}>
      <span className="pt-2.5 text-xs text-texto-suave tabular sm:pt-0">{numero}.</span>
      <div className="space-y-1">
        <AreaTexto
          id={`cambio-descripcion-${fila.clave}`}
          aria-label={`Descripción del accesorio ${numero}`}
          placeholder="Descripción"
          value={fila.descripcion}
          maxLength={300}
          rows={1}
          aria-invalid={sinDescripcion || undefined}
          aria-describedby={sinDescripcion ? `${id}-falta` : undefined}
          onChange={(e) => alPoner({ descripcion: e.target.value })}
          // Un accesorio va en un renglón (así lo guarda la base): Enter no lo parte.
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
          className={cn('min-h-11 resize-none uppercase [field-sizing:content] sm:min-h-9', !fila.incluye && 'text-texto-suave')}
        />
        {estado === 'agrega' && <Insignia tono="exito">Se agrega</Insignia>}
        {!fila.incluye && estado !== 'cambia' && (
          <span className="block text-xs text-aviso" data-no-incluye>
            No incluye el accesorio: sale en la OT como «No incluye»
          </span>
        )}
        {estado === 'vobo' && (
          <Insignia tono="exito" title={fila.verificadoPor ? `Visto bueno de ${fila.verificadoPor}` : undefined}>
            Visto bueno del taller
          </Insignia>
        )}
        {estado === 'cambia' && fila.original && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave" data-que-cambia>
            <Insignia tono="aviso">Cambia</Insignia>
            <span className="text-pretty">
              {mayuscula(queCambia({ antes: fila.original, despues: fila }))}
              {fila.verificado && `. ${mayuscula(PIERDE_EL_VISTO_BUENO)}`}
            </span>
          </p>
        )}
        {sinDescripcion && (
          <p id={`${id}-falta`} className="text-xs text-peligro">
            Escribe la descripción o quita el accesorio.
          </p>
        )}
      </div>
      <Boton
        type="button"
        variante="fantasma"
        tamano="icono"
        aria-label={`Quitar el accesorio ${numero}`}
        onClick={alQuitar}
        className="sm:order-last"
      >
        <X aria-hidden className="size-4" />
      </Boton>
      <div className="col-span-3 grid grid-cols-[5rem_5rem_minmax(0,1fr)] items-center gap-2 sm:contents">
        <Entrada
          id={`cambio-cantidad-${fila.clave}`}
          aria-label={`Cantidad del accesorio ${numero}`}
          placeholder="Cant."
          inputMode="decimal"
          value={fila.cantidad}
          maxLength={10}
          aria-invalid={malaCantidad || undefined}
          aria-describedby={malaCantidad ? `${id}-cantidad` : undefined}
          onChange={(e) => alPoner({ cantidad: e.target.value })}
          className="tabular"
        />
        <Entrada aria-label={`Unidad del accesorio ${numero}`} placeholder="Unidad" value={fila.unidad} maxLength={20} onChange={(e) => alPoner({ unidad: e.target.value })} />
        <label htmlFor={`${id}-incluye`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-texto sm:min-h-9">
          <input
            id={`${id}-incluye`}
            type="checkbox"
            checked={fila.incluye}
            onChange={(e) => alPoner({ incluye: e.target.checked })}
            className="size-4 accent-[var(--acento)]"
          />
          Incluye
        </label>
        {malaCantidad && (
          <p id={`${id}-cantidad`} className="col-span-3 text-xs text-peligro sm:order-last sm:col-span-full">
            La cantidad va mayor que cero y con hasta dos decimales, como 1 o 2.50.
          </p>
        )}
      </div>
    </li>
  )
}

function idaALaOt(o: { id: string; numero: string; version: number; yaEstaba?: boolean }, mensaje?: string, pierden: string[] = []) {
  return {
    url: `/ordenes/${o.id}`,
    // El servidor sabe si lo reenviado era lo mismo o traía otra cosa.
    dice: o.yaEstaba
      ? (mensaje ?? `El cambio de accesorios de la OT ${o.numero} ya había quedado guardado la primera vez que lo enviaste.`)
      : `Los accesorios de la OT ${o.numero} cambiaron: la ficha quedó en la versión ${o.version} y se avisó a las áreas.${
          pierden.length
            ? ` ${pierden.join(', ')} ${pierden.length === 1 ? 'perdió' : 'perdieron'} el visto bueno: dáselo de nuevo en la ficha de taller.`
            : ''
        }`,
    enlace: 'Ver la OT',
    yaEstaba: Boolean(o.yaEstaba),
  }
}
