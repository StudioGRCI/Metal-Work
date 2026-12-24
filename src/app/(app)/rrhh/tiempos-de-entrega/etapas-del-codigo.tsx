'use client'

import { ArrowDown, ArrowUp, ListPlus, Pencil, Trash2 } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode, type RefObject } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { ConfirmarAccion, Ventana } from '@/components/ui/ventana'
import { yaEntroLaPrimeraVez, yaEntroSinVentana } from '@/lib/acciones'
import { loQueReabreLaPrimeraEtapa } from '@/lib/dominio/tiempos-entrega'
import { deLaFila, useAccion, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { guardarEtapa, moverEtapa, quitarEtapa } from './acciones'

/**
 * Recursos Humanos arma las etapas por área de cada código interno (migración
 * 20261201300000): le da a cada área su etapa con su inicio y su fecha
 * comprometida, la corrige, la ordena y la quita. Mover una fecha ya puesta
 * pide el motivo, como la fecha de entrega de la OT; al área le llega el aviso
 * y la pantalla dice de cuál a cuál se movió.
 */

export type AreaParaEtapa = { id: string; nombre: string }
export type EtapaQueSeCorrige = {
  id: string
  nombre: string
  area_id: string | null
  area: string | null
  inicio_plan: string | null
  fin_plan: string | null
}

// ------------------------------------------------------------------ Lo que pasó
// Agregar, cambiar, mover y quitar dicen lo que hicieron en un solo lugar,
// siempre puesto: lo último reemplaza a lo anterior, y el «listo» de agregar ya
// no se queda en pantalla después de quitar o mover otra.
const DecirLoQuePaso = createContext<(texto: string, enfocar?: boolean) => void>(() => {})
const LoQuePaso = createContext<{ texto: string; region: RefObject<HTMLParagraphElement | null> } | null>(null)

/** Para los botones de la fila que viven en otro archivo («Ampliar plazo»). */
export function useDecirLoQuePaso() {
  return useContext(DecirLoQuePaso)
}

export function LoQuePasoConLasEtapas({ children }: { children: ReactNode }) {
  const [texto, setTexto] = useState('')
  const region = useRef<HTMLParagraphElement>(null)
  const decir = useCallback((nuevo: string, enfocar = false) => {
    setTexto(nuevo)
    if (enfocar) requestAnimationFrame(() => region.current?.focus())
  }, [])
  return (
    <DecirLoQuePaso.Provider value={decir}>
      <LoQuePaso.Provider value={{ texto, region }}>{children}</LoQuePaso.Provider>
    </DecirLoQuePaso.Provider>
  )
}

/** La línea donde se lee lo que pasó, junto a la lista de etapas. Siempre puesta, para que se anuncie. */
export function LineaDeLoQuePaso() {
  const paso = useContext(LoQuePaso)
  return (
    <p ref={paso?.region} role="status" tabIndex={-1} className="text-sm text-exito focus:outline-none" data-lo-que-paso>
      {paso?.texto}
    </p>
  )
}

function Aviso({ error, id }: { error: string | null; id?: string }) {
  if (error) {
    const yaEntro = yaEntroLaPrimeraVez(error)
    return (
      <p
        id={id}
        role="alert"
        tabIndex={-1}
        data-ya-entro={yaEntro || undefined}
        className={yaEntro ? 'rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto' : 'text-sm text-peligro'}
      >
        {yaEntro ? yaEntroSinVentana(error) : error}
      </p>
    )
  }
  return null
}

/** Agregar una etapa al final (con `codigo`) o corregir una (con `etapa`). */
export function FormularioEtapaDelCodigo({
  codigo,
  areas,
  etapa,
  soloPara,
  alCancelar,
  alTerminar,
}: {
  codigo: string
  areas: AreaParaEtapa[]
  etapa?: EtapaQueSeCorrige
  /** La etapa es para esta área, la de la fila desde donde se abre: la ventana ya la nombra y no se elige otra. */
  soloPara?: AreaParaEtapa
  /** Con `soloPara`, cierra su ventana. */
  alCancelar?: () => void
  alTerminar?: (mensaje: string) => void
}) {
  const decir = useContext(DecirLoQuePaso)
  const [vuelta, setVuelta] = useState(0)
  const { alEnviar, enviando, error } = useEnvio(
    guardarEtapa,
    (r) => {
      decir(r.mensaje ?? '')
      if (alTerminar) return alTerminar(r.mensaje ?? '')
      setVuelta((v) => v + 1)
    },
    // Desde la fila del área también corrige lo que se ve: la fila que la pedía se va.
    { corrige: Boolean(etapa || soloPara), documento: etapa?.id ?? (soloPara ? `${codigo}/${soloPara.id}` : codigo) },
  )
  // Con la ventana de un área abierta, el formulario de «Repartir» sigue en la página: no comparten los `id`.
  const id = etapa?.id ?? soloPara?.id ?? 'nueva'
  // El área que ya tiene la etapa sigue elegible aunque ya no salga en la lista
  // (se fue su supervisor): sin ella no se podía mover la fecha. La base acepta
  // el área de siempre y revisa solo la que cambia.
  const opciones =
    etapa?.area_id && !areas.some((a) => a.id === etapa.area_id)
      ? [...areas, { id: etapa.area_id, nombre: `${etapa.area ?? 'Su área'} (la que tiene ahora)` }]
      : areas
  // El rechazo que es de un campo va a ese campo, con su porqué; el resto, al aviso.
  const errorDeFecha = error && /fecha comprometida no puede/i.test(error) ? error : null
  const errorDeMotivo = error && /por qué se mueve/i.test(error) ? error : null
  const errorSuelto = errorDeFecha || errorDeMotivo ? null : error
  useCursorAlRechazo(enviando, error, () =>
    // En la ventana del área, el aviso suelto lo lleva su pie, que también toma el cursor.
    document.getElementById(
      errorDeFecha ? `rrhh-etapa-fin-${id}` : errorDeMotivo ? `rrhh-etapa-motivo-${id}` : `rrhh-etapa-aviso-${id}`,
    ),
  )
  return (
    <form
      key={vuelta}
      onSubmit={(e) => {
        decir('')
        alEnviar(e)
      }}
      // Las cinco en un renglón piden el ancho de la página: en la ventana, el nombre quedaba de 129 px.
      className={cn('grid gap-3 sm:grid-cols-2', !soloPara && 'lg:grid-cols-[minmax(0,1fr)_13rem_10rem_10rem_auto] lg:items-end')}
      data-formulario-etapa={etapa ? 'corregir' : 'agregar'}
    >
      {etapa ? <input type="hidden" name="id" value={etapa.id} /> : <input type="hidden" name="codigo" value={codigo} />}
      <Campo etiqueta="Etapa" htmlFor={`rrhh-etapa-nombre-${id}`} requerido className={soloPara ? 'sm:col-span-2' : undefined}>
        <Entrada
          id={`rrhh-etapa-nombre-${id}`}
          name="nombre"
          maxLength={120}
          autoComplete="off"
          placeholder={soloPara ? `Ej.: ${soloPara.nombre}` : 'Habilitado'}
          defaultValue={etapa?.nombre ?? ''}
          required
          disabled={enviando}
        />
      </Campo>
      {soloPara ? (
        <>
          <input type="hidden" name="area" value={soloPara.id} />
          <input type="hidden" name="solo_si_falta" value="1" />
        </>
      ) : (
        <Campo etiqueta="Área que la hace" htmlFor={`rrhh-etapa-area-${id}`} requerido>
          <Seleccion id={`rrhh-etapa-area-${id}`} name="area" defaultValue={etapa?.area_id ?? ''} required disabled={enviando}>
            <option value="" disabled>
              Elige el área
            </option>
            {opciones.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
      )}
      <Campo etiqueta="Empieza" htmlFor={`rrhh-etapa-inicio-${id}`}>
        <Entrada id={`rrhh-etapa-inicio-${id}`} name="inicio_plan" type="date" defaultValue={etapa?.inicio_plan ?? ''} disabled={enviando} />
      </Campo>
      <Campo etiqueta="Fecha comprometida" htmlFor={`rrhh-etapa-fin-${id}`} error={errorDeFecha ?? undefined}>
        <Entrada id={`rrhh-etapa-fin-${id}`} name="fin_plan" type="date" defaultValue={etapa?.fin_plan ?? ''} disabled={enviando} />
      </Campo>
      {etapa && (
        <Campo
          etiqueta="Motivo del cambio"
          htmlFor={`rrhh-etapa-motivo-${id}`}
          ayuda="Si mueves una fecha que ya estaba puesta, escribe por qué. Le llega al área con el aviso y queda en el historial."
          error={errorDeMotivo ?? undefined}
          className="sm:col-span-2 lg:col-span-4"
        >
          <Entrada id={`rrhh-etapa-motivo-${id}`} name="motivo" maxLength={500} autoComplete="off" placeholder="Por ejemplo, falta material" disabled={enviando} />
        </Campo>
      )}
      {soloPara ? (
        <div className="sm:col-span-2">
          <PieDeVentana error={errorSuelto} enviando={enviando} alCancelar={alCancelar ?? (() => {})} texto="Agregar etapa" />
        </div>
      ) : (
        <>
          <Boton type="submit" cargando={enviando}>
            {etapa ? <Pencil aria-hidden className="size-4" /> : <ListPlus aria-hidden className="size-4" />}
            {etapa ? 'Guardar' : 'Agregar etapa'}
          </Boton>
          <div className="sm:col-span-2 lg:col-span-5">
            <Aviso error={errorSuelto} id={`rrhh-etapa-aviso-${id}`} />
          </div>
        </>
      )}
    </form>
  )
}

/**
 * Repartir (sin etapas) o agregar otra (con etapas). Con etapas sale cerrada:
 * en el teléfono el formulario empujaba la lista hacia abajo. Abierta o
 * cerrada se fija al cargar, con `useState`: al agregar la primera, la sección
 * no se le cierra en la cara a quien sigue repartiendo.
 */
export function SeccionAgregarEtapa({
  codigo,
  areas,
  hayEtapas,
  ayuda,
  otTerminadas,
}: {
  codigo: string
  areas: AreaParaEtapa[]
  hayEtapas: boolean
  ayuda: string
  /** Sin etapas, las OT que Administración ya dio por terminadas: la primera etapa las vuelve a abrir. `null` si no se pudo leer. */
  otTerminadas: readonly string[] | null
}) {
  const [abierta] = useState(!hayEtapas)
  const reabre = hayEtapas ? null : loQueReabreLaPrimeraEtapa(otTerminadas)
  return (
    <SeccionDesplegable id="repartir" abierta={abierta} titulo={hayEtapas ? 'Agregar otra etapa' : 'Repartir el trabajo entre las áreas'} descripcion={ayuda}>
      {reabre && (
        <p className="mb-3 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-pretty text-aviso" data-vuelve-a-abrir="">
          {reabre}
        </p>
      )}
      <FormularioEtapaDelCodigo codigo={codigo} areas={areas} />
    </SeccionDesplegable>
  )
}

/** «Cambiar»: nombre, área, inicio y fecha comprometida en una ventana, con el motivo si se mueve una fecha. */
export function CorregirEtapaDelCodigo({
  codigo,
  areas,
  etapa,
  porConfirmar = false,
  pasaLaEntrega,
}: {
  codigo: string
  areas: AreaParaEtapa[]
  etapa: EtapaQueSeCorrige
  /** La armó el área por confirmar (regla 9): guardarla la confirma. */
  porConfirmar?: boolean
  /** Por confirmar, con su fecha de hoy confirmarla pasa la entrega al cliente: esa entrega, ya escrita. */
  pasaLaEntrega?: string
}) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)} aria-label={`Corregir o mover la fecha de «${etapa.nombre}»`}>
        <Pencil aria-hidden className="size-4" />
        Cambiar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Cambiar «${etapa.nombre}»`}
        descripcion={`${porConfirmar ? `La armó el área por confirmar: al guardar queda confirmada, con lo que cambies.${pasaLaEntrega ? ` Con su fecha de ahora, el código pasa la entrega al cliente del ${pasaLaEntrega} y a Administración y a Gerencia les llega el aviso.` : ''} ` : ''}Si mueves una fecha, escribe por qué: al área le llega el aviso con el motivo, y el cambio queda en el historial de la etapa. Para dar más días y que las áreas siguientes se corran, usa «Ampliar plazo».`}
        ancho="xl"
      >
        <FormularioEtapaDelCodigo codigo={codigo} areas={areas} etapa={etapa} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

export function MoverEtapaDelCodigo({ id, nombre, primera, ultima }: { id: string; nombre: string; primera: boolean; ultima: boolean }) {
  const decir = useContext(DecirLoQuePaso)
  const { ejecutar, enviando, error } = useAccion(moverEtapa, () => decir(''), { documento: id })
  const mover = (arriba: boolean) => {
    const datos = new FormData()
    datos.set('id', id)
    datos.set('arriba', arriba ? '1' : '0')
    ejecutar(datos)
  }
  // `ocupado`, no `disabled`, mientras se mueve: el botón apagado soltaba el foco del teclado.
  return (
    <>
      <span className="inline-flex items-center">
        <Boton type="button" variante="fantasma" tamano="icono" disabled={primera} ocupado={enviando} onClick={() => mover(true)} aria-label={`Subir ${nombre}`}>
          <ArrowUp aria-hidden className="size-4" />
        </Boton>
        <Boton type="button" variante="fantasma" tamano="icono" disabled={ultima} ocupado={enviando} onClick={() => mover(false)} aria-label={`Bajar ${nombre}`}>
          <ArrowDown aria-hidden className="size-4" />
        </Boton>
      </span>
      {error && (
        <p role="alert" className="order-last basis-full text-sm text-peligro md:text-right">
          {error}
        </p>
      )}
    </>
  )
}

export function QuitarEtapaDelCodigo({ id, nombre }: { id: string; nombre: string }) {
  const decir = useContext(DecirLoQuePaso)
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarEtapa, () => {
    setAbierta(false)
    // El botón se va con la fila: el cursor va a lo que dice que se quitó.
    decir(`Etapa «${nombre}» quitada. Queda en el historial y al área le llegó el aviso.`, true)
  }, deLaFila(id, `lo de quitar la etapa «${nombre}»`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar la etapa ${nombre}`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar la etapa"
        detalle={`«${nombre}» sale de las etapas del código, con sus fechas y la persona que la lleva. Queda en el historial, y al área le llega el aviso.`}
        trabajando={enviando}
        error={error}
        alConfirmar={() => {
          const datos = new FormData()
          datos.set('id', id)
          ejecutar(datos)
        }}
      />
    </>
  )
}
