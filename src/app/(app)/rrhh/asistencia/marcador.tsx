'use client'

import { Ban, CircleCheck, LogIn, LogOut, RotateCw, Search, UserPlus, WifiOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import type { Marca, MarcaPorConfirmar, PersonaPorConfirmar, Trabajador } from '@/lib/datos/rrhh'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { horaCorta, minutosLargos } from '@/lib/dominio/rrhh'
import {
  decirElRechazoSiSeFue,
  esDeLaVersionAnterior,
  esPorSesionCerrada,
  motivoDelFallo,
  partida,
  quedoEnDuda,
  refrescarSiEsDeLaPestana,
  SesionCerrada,
  SIN_RESPUESTA,
  useCursorAlRechazo,
  useEnvio,
  yaSeResolvio,
  type Partida,
} from '@/lib/envio'
import { hora as horaDe, hoyLima } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  anularAsistencia,
  anularPorConfirmar,
  buscarPorDni,
  marcarAsistencia,
  marcarPorConfirmar,
  type MarcaGuardada,
  type MarcaPorConfirmarGuardada,
} from './acciones'

type Persona = Pick<Trabajador, 'id' | 'nombres' | 'apellidos' | 'cargo' | 'hora_entrada' | 'hora_salida'>
type Tipo = 'INGRESO' | 'SALIDA'

/** Lo que la base contestó para un DNI: la persona, nadie, o por qué no buscó. `red`: no contestó. */
type RespuestaDni = { dni: string; id: string | null; error?: string; red?: boolean }

/**
 * La marca que esta pantalla acaba de hacer, para decirla en grande. La hora es
 * la que contestó la base; cuando la lista se pone al día manda la de la lista,
 * que además dice si después se anuló. `busqueda`: lo escrito al marcarla; si
 * se escribe otra cosa, la confirmación se achica a una línea.
 */
type Ultima = {
  id: string
  persona: Persona
  tipo: Tipo
  hora: string | null
  es_tardanza: boolean
  tardanza_minutos: number
  ya_estaba: boolean
  busqueda: string
}

/**
 * Un envío que salió y del que no se sabe si entró: no llegó la respuesta, o el
 * servidor cayó a medio camino. Vive en la pestaña, no en el teléfono: es solo
 * para volver a mandar el mismo envío, que la base reconoce y no guarda dos
 * veces. La hora la pone la base cuando llega. Con `error`, no entró, y llegó
 * cuando su tarjeta ya no estaba (se buscaba a otra persona): se dice aquí. Con
 * `sinSesion` tampoco salió, porque la sesión se cerró, y se reintenta igual.
 */
type Pendiente = { id: string; tipo: Tipo; persona: Persona; error?: string; sinSesion?: boolean }

const nombreDe = (p: Persona) => `${p.nombres} ${p.apellidos}`
const queEs = (tipo: Tipo) => (tipo === 'INGRESO' ? 'el ingreso' : 'la salida')
/** Lo que la línea de arriba dice de esa persona si su marca vuelve con la portería ya en otra pantalla. */
const siSeVaDe = (p: Persona) => ({ que: `la marca de ${nombreDe(p)}`, enlace: 'Volver a Asistencia' })
/** De qué es esa línea: la marca siguiente de la persona que entra la quita (`yaSeResolvio`). */
const lineaDe = (p: Pick<Persona, 'id'>) => `marca-${p.id}`

/**
 * La hora de Lima, «HH:MM», al día cada minuto: «Pasó su hora» no se queda con
 * la de cuando se abrió la lista. Vacía en el servidor.
 */
function useHoraDeLima() {
  return useSyncExternalStore(
    (avisar) => {
      const reloj = window.setInterval(avisar, 15_000)
      return () => window.clearInterval(reloj)
    },
    () => horaDe(new Date()),
    () => '',
  )
}

/**
 * Si el teléfono dice tener conexión. Solo avisa: los botones siguen vivos,
 * porque el navegador a veces dice que hay señal y no la hay, y al revés.
 */
function useEnLinea() {
  return useSyncExternalStore(
    (avisar) => {
      window.addEventListener('online', avisar)
      window.addEventListener('offline', avisar)
      return () => {
        window.removeEventListener('online', avisar)
        window.removeEventListener('offline', avisar)
      }
    },
    () => navigator.onLine,
    () => true,
  )
}

/** Las dos listas de solo lectura de hoy; `null` es la de marcar, con todos. */
type Vista = 'dentro' | 'faltan' | null

/**
 * La lista del día, pensada para el celular del portero: un buscador y una
 * tarjeta por persona con dos botones grandes. Quien solo consulta ve lo
 * mismo sin botones.
 *
 * El DNI no llega al celular (migración 20261020165000): con los 8 dígitos
 * escritos, la base contesta quién es y queda solo su tarjeta. Quien solo
 * consulta busca por nombre.
 *
 * Apenas entra una marca, arriba se dice en grande de quién fue, si fue
 * ingreso o salida y a qué hora la puso la base, con el botón para anularla.
 * Lo que salió sin respuesta queda arriba en «Sin confirmar» con su
 * «Reintentar», aunque se busque a otra persona. Hoy, además, dos listas de
 * solo lectura: quién está dentro y quién falta.
 */
export function Marcador({
  personal,
  marcas,
  marca,
  anula,
  esHoy,
  buscaPorDni,
  porConfirmar,
}: {
  personal: Persona[]
  marcas: Marca[]
  marca: boolean
  anula: boolean
  esHoy: boolean
  /** La portería y RR. HH.: los demás buscan por nombre. */
  buscaPorDni: boolean
  /**
   * Quien no tiene ficha en Personal (regla 30): las personas por confirmar,
   * sus marcas del día y si hoy se marca a alguien nuevo así. `null` si no se
   * pudieron leer: la lista sigue como antes.
   */
  porConfirmar: { personas: PersonaPorConfirmar[]; marcas: MarcaPorConfirmar[]; ofrece: boolean } | null
}) {
  const [busqueda, setBusqueda] = useState('')
  const [respuesta, setRespuesta] = useState<RespuestaDni | null>(null)
  const [ultima, setUltima] = useState<Ultima | null>(null)
  const [vista, setVista] = useState<Vista>(null)
  // «Todavía no llegan» marca a quien ya pasó su hora.
  const horaDeLima = useHoraDeLima()
  const [pendientes, setPendientes] = useState<Pendiente[]>([])
  // Envíos que ya no sirven para marcar (la base dijo que fueron otra marca, o
  // no entraron por otra razón): la tarjeta que los tenga estrena otro.
  const [gastados, setGastados] = useState<ReadonlySet<string>>(() => new Set())
  // Cada «Buscar otra vez» del DNI que no contestó.
  const [intentoDni, setIntentoDni] = useState(0)
  const enLinea = useEnLinea()
  const buscador = useRef<HTMLInputElement>(null)
  const confirmacion = useRef<HTMLDivElement>(null)
  const digitos = busqueda.replace(/\s/g, '')
  const esNumero = buscaPorDni && /^\d+$/.test(digitos)
  const dni = esNumero && digitos.length === 8 ? digitos : null

  useEffect(() => {
    if (!dni) return
    let vigente = true
    buscarPorDni(dni)
      .then((r) => vigente && setRespuesta({ dni, ...r }))
      .catch(
        (e: unknown) =>
          // Desde una pantalla de antes del despliegue, repetir daría lo mismo: no se ofrece.
          vigente &&
          setRespuesta({
            dni,
            id: null,
            red: !esDeLaVersionAnterior(e),
            error: motivoDelFallo(e, 'No se pudo buscar: no llegó la respuesta. Revisa la señal y toca «Buscar otra vez».'),
          }),
      )
    return () => {
      vigente = false
    }
  }, [dni, intentoDni])

  // Al volver a Asistencia, la línea de arriba que decía que no se sabía si la
  // marca de alguien quedó se quita si la lista ya la trae vigente.
  useEffect(() => {
    if (!esHoy) return
    for (const m of marcas) if (m.anulado_en === null) yaSeResolvio(lineaDe({ id: m.trabajador_id }))
  }, [esHoy, marcas])

  const porPersona = new Map<string, Marca[]>()
  for (const m of marcas) porPersona.set(m.trabajador_id, [...(porPersona.get(m.trabajador_id) ?? []), m])
  const vigente = (p: Persona, tipo: Tipo) => (porPersona.get(p.id) ?? []).find((m) => m.tipo === tipo && m.anulado_en === null)
  // Dentro: con ingreso y sin salida. Faltan: sin ingreso. Quien ya salió no está en ninguna.
  const dentro = personal.filter((p) => vigente(p, 'INGRESO') && !vigente(p, 'SALIDA'))
  const faltan = personal.filter((p) => !vigente(p, 'INGRESO'))
  const deLaVista = vista === 'dentro' ? dentro : vista === 'faltan' ? faltan : personal
  // Lo pendiente que la lista ya trae entró: no hay nada que reintentar, y se
  // dice («Sí entró, a las…») hasta que se toca «Entendido»; irse callado
  // dejaba sin saber si entró o se perdió.
  const conRespuesta = pendientes.map((x) => ({ ...x, entro: marcas.find((m) => m.id === x.id) ?? null }))
  const porReintentar = conRespuesta.filter((x) => !x.entro && !x.error)
  // La que no salió porque la sesión se cerró no deja duda: no se cuenta con las que no contestaron.
  const sinConfirmar = porReintentar.filter((x) => !x.sinSesion)

  const contestado = dni !== null && respuesta?.dni === dni ? respuesta : null
  const palabras = palabrasDeBusqueda(busqueda)
  const visibles = esNumero
    ? contestado?.id
      ? deLaVista.filter((p) => p.id === contestado.id)
      : []
    : deLaVista.filter((p) => coincide(palabras, [p.nombres, p.apellidos]))
  const buscaAlgo = busqueda.trim() !== ''
  const vacio =
    personal.length === 0
      ? 'Recursos Humanos todavía no registró a nadie.'
      : vista === 'dentro' && dentro.length === 0
        ? 'Nadie está dentro ahora: no hay ingresos sin su salida.'
        : vista === 'faltan' && faltan.length === 0
          ? 'Ya llegaron todos: nadie queda sin ingreso.'
          : !esNumero
            ? vista
              ? 'Nadie de esta lista coincide. Mira en «Todos».'
              : buscaPorDni
                ? `Nadie del personal coincide. Prueba solo con el apellido o con el DNI${marca && esHoy && porConfirmar?.ofrece ? '; si no está, márcala abajo por confirmar' : ''}.`
                : `Nadie del personal coincide. Prueba solo con el apellido${marca && esHoy && porConfirmar?.ofrece ? '; si no está, márcala abajo por confirmar' : ''}.`
            : digitos.length < 8
              ? `Escribe los 8 dígitos del DNI (van ${digitos.length}).`
              : digitos.length > 8
                ? 'El DNI tiene 8 dígitos: sobra alguno.'
                : !contestado
                  ? 'Buscando…'
                  : (contestado.error ??
                    (contestado.id && vista
                      ? 'Esa persona no está en esta lista. Mira en «Todos».'
                      : marca && esHoy && porConfirmar?.ofrece
                        ? 'Ese DNI no es de nadie del personal activo. Revísalo, o busca por su nombre: si no está, márcala por confirmar.'
                        : 'Ese DNI no es de nadie del personal activo. Revísalo o busca por el apellido.'))

  /**
   * Una marca entró. Devuelve si el cursor fue a la confirmación: quien marca
   * desde «Todos» sin buscar, con la tarjeta a la vista, se queda donde está
   * (subir hasta arriba le hacía volver a bajar para el siguiente) y la tarjeta
   * lo dice en su línea.
   */
  function alMarcar(guardada: MarcaGuardada, persona: Persona, tipo: Tipo, tarjeta: HTMLElement | null): boolean {
    // Se mide antes de pintar: la confirmación que nace arriba baja la lista.
    const antes = tarjeta?.getBoundingClientRect()
    const aLaVista = Boolean(antes && antes.top >= 56 && antes.bottom <= window.innerHeight)
    const desdeArriba = Boolean(tarjeta?.closest('[data-sin-confirmar]'))
    // La línea de arriba que decía que no se sabía si quedó ya no vale.
    yaSeResolvio(lineaDe(persona))
    flushSync(() => {
      setUltima({ ...guardada, persona, tipo, busqueda })
      setPendientes((previos) => previos.filter((x) => !(x.persona.id === persona.id && x.tipo === tipo)))
    })
    if (!buscaAlgo && aLaVista && !desdeArriba) {
      // La tarjeta queda bajo el dedo: lo que nació arriba no la corre.
      const despues = tarjeta?.getBoundingClientRect().top
      if (antes && despues !== undefined && despues !== antes.top) window.scrollBy(0, despues - antes.top)
    } else {
      // Quien ya escribe el DNI siguiente se queda donde está: el salto le
      // cortaba lo escrito. La región de estado lo anuncia igual.
      const activo = document.activeElement
      if (!activo || activo === document.body || tarjeta?.contains(activo)) confirmacion.current?.focus()
    }
    const c = confirmacion.current?.getBoundingClientRect()
    return Boolean(c && c.height > 0 && c.top >= 0 && c.bottom <= window.innerHeight)
  }

  // También el rechazo que vuelve con la tarjeta ya desmontada: si no, no lo decía nadie.
  function alQuedarEnDuda(pendiente: Pendiente) {
    setPendientes((antes) => [...antes.filter((x) => x.id !== pendiente.id), pendiente])
  }

  function gastar(id: string) {
    setGastados((antes) => new Set(antes).add(id))
  }

  function seguir() {
    setUltima(null)
    setBusqueda('')
    buscador.current?.focus()
  }

  const compacta = Boolean(ultima && busqueda !== ultima.busqueda)

  return (
    <div>
      {/* Siempre montada: la región que nace con su texto no se anuncia. */}
      <p
        role="status"
        data-sin-senal=""
        className={marca && esHoy && !enLinea ? 'mb-3 flex max-w-xl items-start gap-2 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave p-3 text-sm text-texto' : 'sr-only'}
      >
        {marca && esHoy && !enLinea && (
          <>
            <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0 text-aviso" />
            <span>
              <strong className="font-semibold">Este equipo está sin señal.</strong> Las marcas no se guardan en el equipo: la hora la pone el sistema cuando la
              marca llega. Espera la señal y vuelve a tocar.
            </span>
          </>
        )}
      </p>
      {conRespuesta.length > 0 && (
        <section
          id="sin-confirmar"
          aria-labelledby="sin-confirmar-titulo"
          data-sin-confirmar=""
          className="mb-3 max-w-xl scroll-mt-20 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave p-3"
        >
          <h2 id="sin-confirmar-titulo" className="text-sm font-semibold text-texto">
            {sinConfirmar.length === 0 && porReintentar.length > 0 ? 'Lo que no se envió' : 'Lo que salió sin respuesta'}
          </h2>
          {sinConfirmar.length > 0 && (
            <p className="mt-0.5 text-xs text-texto">
              <strong className="font-semibold">Sin confirmar ({sinConfirmar.length}).</strong> No llegó la respuesta: no se sabe si entraron. En este equipo no se guardó nada. Con señal, toca «Reintentar»: si ya había entrado, no se marca dos veces y
              sale con su hora.
            </p>
          )}
          <ul className="mt-2 space-y-2">
            {conRespuesta.map((x) => (
              <PendienteDeMarca
                key={x.id}
                pendiente={x}
                entro={x.entro}
                alRechazo={(error) => alQuedarEnDuda({ id: x.id, tipo: x.tipo, persona: x.persona, error })}
                alDudar={() => alQuedarEnDuda({ id: x.id, tipo: x.tipo, persona: x.persona })}
                alMarcar={alMarcar}
                alGastar={gastar}
                alQuitar={() => {
                  // El botón tocado se va: el cursor vuelve al buscador, como en «Marcar a otra persona».
                  flushSync(() => setPendientes((previos) => previos.filter((y) => y.id !== x.id)))
                  buscador.current?.focus()
                }}
              />
            ))}
          </ul>
        </section>
      )}
      {/* Siempre montada y vacía: la región que nace con su texto no se anuncia.
          Achicada, ya no se anuncia de nuevo: solo cambia de tamaño. */}
      <div ref={confirmacion} role="status" aria-live={compacta ? 'off' : 'polite'} tabIndex={-1} data-confirmacion-de-marca="" className="scroll-mt-20 outline-none">
        {ultima && (
          <Confirmacion
            key={ultima.id}
            ultima={ultima}
            enLista={marcas.find((m) => m.id === ultima.id)}
            anula={anula}
            compacta={compacta}
            alSeguir={seguir}
          />
        )}
      </div>
      <div className="space-y-3">
        <div className="relative max-w-xl">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texto-suave" />
          <Entrada
            ref={buscador}
            type="search"
            aria-label={buscaPorDni ? 'Buscar por nombre o DNI' : 'Buscar por nombre'}
            placeholder={buscaPorDni ? 'Nombre o los 8 dígitos del DNI' : 'Nombre o apellido'}
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            // Al volver al buscador queda todo marcado: el siguiente DNI se escribe encima.
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-11 pl-9"
            autoComplete="off"
          />
        </div>
        {esHoy && personal.length > 0 && (
          <PastillaFiltro
            etiqueta="Qué lista se ve"
            activo={vista}
            alPulsar={(valor) => {
              setVista(valor === 'dentro' || valor === 'faltan' ? valor : null)
            }}
            opciones={[
              { valor: null, etiqueta: `Todos (${personal.length})` },
              { valor: 'dentro', etiqueta: `Dentro ahora (${dentro.length})` },
              { valor: 'faltan', etiqueta: `Todavía no llegan (${faltan.length})` },
            ]}
          />
        )}
        {visibles.length === 0 ? (
          <div role="status" className="rounded-[var(--radius-base)] border border-borde bg-superficie p-4 text-center text-sm text-texto-suave">
            <p>{vacio}</p>
            {/* La búsqueda por DNI no contestó: se pregunta otra vez sin borrar lo escrito. */}
            {contestado?.red && (
              <Boton
                type="button"
                variante="contorno"
                tamano="lg"
                className="mt-3"
                onClick={() => {
                  setRespuesta(null)
                  setIntentoDni((n) => n + 1)
                }}
              >
                <RotateCw aria-hidden className="size-4" />
                Buscar otra vez
              </Boton>
            )}
          </div>
        ) : vista ? (
          <ListaEnLectura
            vista={vista}
            personas={visibles}
            ingresoDe={(p) => vigente(p, 'INGRESO')}
            filtrada={buscaAlgo}
            horaDeLaLista={horaDeLima}
            marca={marca && esHoy}
          />
        ) : (
          <ul className="space-y-2">
            {visibles.map((p) => (
              <TarjetaPersona
                key={p.id}
                persona={p}
                marcas={porPersona.get(p.id) ?? []}
                marca={marca && esHoy}
                anula={anula}
                pendiente={porReintentar.find((x) => x.persona.id === p.id) ?? null}
                gastados={gastados}
                alMarcar={alMarcar}
                alQuedarEnDuda={alQuedarEnDuda}
                alGastar={gastar}
              />
            ))}
          </ul>
        )}
        {porConfirmar && !vista && !esNumero && (
          <PorConfirmar
            personas={porConfirmar.personas}
            marcas={porConfirmar.marcas}
            busqueda={busqueda}
            // Se ofrece registrar a alguien nuevo solo cuando la lista de RR. HH. no lo trae.
            ofreceNueva={marca && esHoy && porConfirmar.ofrece && visibles.length === 0 && personal.length > 0}
            marca={marca && esHoy && porConfirmar.ofrece}
            anula={anula}
          />
        )}
      </div>
    </div>
  )
}

/**
 * La marca que acaba de entrar, en grande: de quién, ingreso o salida y la hora
 * que puso la base. Si fue a la persona equivocada, se anula ahí mismo con su
 * motivo; anulada, lo dice y queda tachada. Cuando ya se busca a otra persona,
 * se achica a una línea: grande, encima de la tarjeta de la siguiente, se podía
 * tomar por ella.
 */
function Confirmacion({
  ultima,
  enLista,
  anula,
  compacta,
  alSeguir,
}: {
  ultima: Ultima
  enLista: Marca | undefined
  anula: boolean
  compacta: boolean
  alSeguir: () => void
}) {
  const { persona: p, tipo } = ultima
  const hora = enLista?.hora ?? ultima.hora
  const anulada = Boolean(enLista?.anulado_en)
  const minutos = enLista?.tardanza_minutos ?? ultima.tardanza_minutos
  const tarde = enLista?.es_tardanza ?? ultima.es_tardanza
  const que = tipo === 'INGRESO' ? 'Ingreso' : 'Salida'
  const titulo = anulada
    ? tipo === 'INGRESO'
      ? 'Ingreso anulado'
      : 'Salida anulada'
    : ultima.ya_estaba
      ? tipo === 'INGRESO'
        ? 'Ya tenía su ingreso de hoy'
        : 'Ya tenía su salida de hoy'
      : tipo === 'INGRESO'
        ? 'Ingreso marcado'
        : 'Salida marcada'
  if (compacta)
    return (
      <p className="mb-3 max-w-xl rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2 text-sm text-texto-suave">
        Último: {anulada ? (tipo === 'INGRESO' ? 'ingreso anulado' : 'salida anulada') : que.toLowerCase()} de{' '}
        <span className="font-medium text-texto">
          {p.apellidos}, {p.nombres}
        </span>
        {hora && (
          <>
            {' '}
            a las <span className={cn('tabular font-semibold text-texto', anulada && 'line-through')}>{horaCorta(hora)}</span>
          </>
        )}
      </p>
    )
  return (
    <section
      aria-label={titulo}
      className={cn('mb-3 max-w-xl rounded-[var(--radius-base)] border p-4', anulada ? 'border-borde-fuerte bg-superficie-2' : 'border-exito bg-exito-suave')}
    >
      <p className={cn('flex items-center gap-2 text-sm font-semibold', anulada ? 'text-texto-suave' : 'text-exito')}>
        {anulada ? <Ban aria-hidden className="size-5 shrink-0" /> : <CircleCheck aria-hidden className="size-5 shrink-0" />}
        {titulo}
      </p>
      <p className="mt-2 text-xl leading-tight font-semibold text-balance break-words text-texto">
        {p.apellidos}, {p.nombres}
      </p>
      <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
        {hora ? (
          <p className={cn('tabular text-5xl leading-none font-semibold text-texto', anulada && 'text-texto-suave line-through')}>{horaCorta(hora)}</p>
        ) : (
          <p className="text-sm text-texto-suave">La hora aparece en su tarjeta al ponerse al día la lista.</p>
        )}
        {!anulada && tipo === 'INGRESO' && hora && (
          <span className="pb-1">
            <InsigniaDeLlegada minutos={minutos} tarde={tarde} justificada={Boolean(enLista?.tardanza_justificada_en)} />
          </span>
        )}
      </div>
      {anulada && enLista?.motivo_anulacion && <p className="mt-2 text-sm text-texto-suave">Motivo: {enLista.motivo_anulacion}</p>}
      {/* En el teléfono, uno debajo del otro y a todo el ancho: lado a lado no caben en 390. */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {/* Anulada, el cursor que tenía «Anular esta marca» pasa a este (`Ventana`). */}
        <Boton type="button" variante="contorno" tamano="lg" className="w-full justify-center sm:w-auto" onClick={alSeguir} data-cursor-vuelve={anulada ? 'marca-confirmada' : undefined}>
          Marcar a otra persona
        </Boton>
        {anula && !anulada && hora && <AnularMarca marca={{ id: ultima.id, tipo, hora, fecha: enLista?.fecha ?? hoyLima() }} de={nombreDe(p)} conTexto />}
      </div>
    </section>
  )
}

function InsigniaDeLlegada({ minutos, tarde, justificada }: { minutos: number; tarde: boolean; justificada: boolean }) {
  return tarde ? (
    <Insignia tono="peligro">Tarde {minutosLargos(minutos)}</Insignia>
  ) : justificada ? (
    // RR. HH. la justificó en «Tardanzas»: la hora queda y no cuenta para el descuento.
    <Insignia tono="neutro">Tarde {minutosLargos(minutos)}, justificada</Insignia>
  ) : minutos > 0 ? (
    <Insignia tono="aviso">{minutosLargos(minutos)} tarde, tolerado</Insignia>
  ) : (
    <Insignia tono="exito">A tiempo</Insignia>
  )
}

/**
 * Lo que salió sin respuesta, con su «Reintentar»: el mismo envío, con el mismo
 * id, que la base reconoce y no guarda dos veces. Queda aquí aunque se busque a
 * otra persona: en la tarjeta se perdía al buscar al siguiente.
 */
function PendienteDeMarca({
  pendiente: x,
  entro,
  alRechazo,
  alDudar,
  alMarcar,
  alGastar,
  alQuitar,
}: {
  pendiente: Pendiente
  /** La lista ya la trae: entró, y se dice con su hora. */
  entro: Marca | null
  /** No entró, sin duda: deja de estar «sin confirmar» y la tarjeta vuelve a ofrecer el botón. */
  alRechazo: (error: string) => void
  /** No había salido (`sinSesion`), y este reintento se quedó sin respuesta: ahora sí hay duda. */
  alDudar: () => void
  alMarcar: (guardada: MarcaGuardada, persona: Persona, tipo: Tipo, tarjeta: HTMLElement | null) => boolean
  alGastar: (id: string) => void
  alQuitar: () => void
}) {
  const fila = useRef<HTMLLIElement>(null)
  const reintentar = useRef<HTMLButtonElement>(null)
  const entendido = useRef<HTMLButtonElement>(null)
  // Un rechazo que no deja duda: el envío ya no sirve, y la tarjeta estrena otro.
  const enviar = async (previo: unknown, datos: FormData): Promise<ResultadoAccion<MarcaGuardada>> => {
    const r = await marcarAsistencia(previo, datos)
    if (!r.ok && !quedoEnDuda(r.error)) {
      alGastar(x.id)
      alRechazo(r.error)
    }
    return r
  }
  const envio = useEnvio(
    enviar,
    (r) => {
      if (r.datos) alMarcar(r.datos, x.persona, x.tipo, fila.current)
    },
    // La respuesta ya trae la pantalla al día (`revalidatePath`): otra ida
    // después del ok, con la señal que va y viene, caía en la página sin
    // conexión y se llevaba la confirmación y lo que estaba sin confirmar.
    { documento: `pendiente-${x.id}`, refrescar: false, siSeVa: siSeVaDe(x.persona), alQuedarEnDuda: x.sinSesion ? alDudar : undefined },
  )
  // Con la sesión cerrada no salió, y se puede volver a tocar: el de antes, si lo hubo, sigue en duda.
  const sinSesion = envio.error ? esPorSesionCerrada(envio.error) : x.sinSesion
  const definitivo = x.error ?? (envio.error && !sinSesion && !quedoEnDuda(envio.error) ? envio.error : null)

  // El envío que no contestó deja el botón que se tocó apagado y el cursor en la
  // página: va a «Reintentar», que es lo que se hace después.
  useEffect(() => {
    const activo = document.activeElement
    if (!activo || activo === document.body) reintentar.current?.focus()
  }, [])
  // Llegó con la lista: «Reintentar» se va y el cursor que tenía pasa a «Entendido».
  const yaEntro = Boolean(entro)
  useEffect(() => {
    if (!yaEntro) return
    const activo = document.activeElement
    if (!activo || activo === document.body) entendido.current?.focus()
  }, [yaEntro])
  const que = x.tipo === 'INGRESO' ? 'ingreso' : 'salida'

  return (
    <li ref={fila} data-pendiente-de={x.persona.id} className="rounded-[var(--radius-base)] border border-aviso bg-superficie p-3">
      <p className="text-sm text-texto">
        <span className="font-semibold">
          {x.persona.apellidos}, {x.persona.nombres}
        </span>
        <span className="text-texto-suave">
          {' '}
          · {que}
          {entro ? '' : x.error ? ' que no entró' : x.sinSesion ? ' sin enviar' : ' sin confirmar'}
        </span>
      </p>
      {/* Siempre puesta: la región que nace con su texto no se anuncia. */}
      <p role="status" className={entro ? 'mt-1 text-sm font-medium text-exito' : 'sr-only'}>
        {entro &&
          `Sí entró: ${x.tipo === 'INGRESO' ? 'el ingreso de' : 'la salida de'} ${x.persona.nombres} quedó a las ${horaCorta(entro.hora)}${
            entro.anulado_en ? `, y después se anuló. Motivo: ${entro.motivo_anulacion ?? 'sin motivo'}` : ''
          }.`.replace(/\.\.$/, '.')}
      </p>
      {entro ? (
        <Boton ref={entendido} type="button" variante="contorno" tamano="lg" className="mt-2 w-full justify-center sm:w-auto" onClick={alQuitar}>
          Entendido
        </Boton>
      ) : definitivo ? (
        <>
          <p role="alert" className="mt-1 text-sm text-peligro">
            {definitivo}
          </p>
          <Boton type="button" variante="contorno" tamano="lg" className="mt-2 w-full justify-center sm:w-auto" onClick={alQuitar}>
            Quitar de la lista
          </Boton>
        </>
      ) : (
        <form onSubmit={envio.alEnviar} className="mt-2">
          <input type="hidden" name="marca_id" value={x.id} />
          <input type="hidden" name="trabajador_id" value={x.persona.id} />
          <input type="hidden" name="tipo" value={x.tipo} />
          {(envio.error || sinSesion) && (
            <p role="alert" className="mb-2 text-sm text-texto">
              {sinSesion
                ? 'Tu sesión se cerró. Entra con tu contraseña en otra pestaña y vuelve a tocar aquí, sin recargar.'
                : 'Tampoco llegó la respuesta esta vez. Revisa la señal y vuelve a tocar.'}
            </p>
          )}
          {/* El nombre ya está en el renglón de arriba; en el botón no cabía (nowrap). */}
          <Boton
            ref={reintentar}
            type="submit"
            tamano="lg"
            className="w-full justify-center sm:w-auto"
            cargando={envio.enviando}
            aria-label={`Reintentar ${queEs(x.tipo)} de ${nombreDe(x.persona)}`}
          >
            <RotateCw aria-hidden className="size-4" />
            Reintentar
          </Boton>
        </form>
      )}
    </li>
  )
}

/** «Dentro ahora» y «Todavía no llegan»: se leen, no se marca desde aquí. Solo nombre, cargo y horario. */
function ListaEnLectura({
  vista,
  personas,
  ingresoDe,
  filtrada,
  horaDeLaLista,
  marca,
}: {
  vista: Exclude<Vista, null>
  personas: Persona[]
  ingresoDe: (p: Persona) => Marca | undefined
  filtrada: boolean
  /** «HH:MM» de Lima, al día cada minuto. */
  horaDeLaLista: string
  /** Quien puede marcar: a él se le dice dónde. */
  marca: boolean
}) {
  // Dentro, por la hora en que entró; los que faltan, por la hora en que les toca entrar.
  const filas = personas
    .map((p) => ({ p, ingreso: ingresoDe(p) }))
    .sort((a, b) => (vista === 'dentro' ? (a.ingreso?.hora ?? '').localeCompare(b.ingreso?.hora ?? '') : a.p.hora_entrada.localeCompare(b.p.hora_entrada)))
  const titulo = vista === 'dentro' ? 'Dentro ahora' : 'Todavía no llegan'
  return (
    <section aria-label={titulo} className="rounded-[var(--radius-base)] border border-borde bg-superficie">
      <p className="border-b border-borde px-3 py-2 text-xs text-texto-suave">
        {vista === 'dentro' ? 'Con ingreso y sin salida, por la hora en que entraron.' : 'Sin ingreso hoy, por la hora en que les toca entrar.'}{' '}
        {filtrada ? 'Solo quienes coinciden con lo buscado. ' : ''}
        {marca && 'Para marcar, vuelve a «Todos».'}
      </p>
      <ul className="divide-y divide-borde">
        {filas.map(({ p, ingreso }) => {
          const yaPaso = Boolean(horaDeLaLista) && horaCorta(p.hora_entrada) < horaDeLaLista
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-texto">
                  {p.apellidos}, {p.nombres}
                </p>
                <p className="text-xs text-texto-suave">
                  {p.cargo ?? 'Sin cargo'} · entra <span className="tabular">{horaCorta(p.hora_entrada)}</span> · sale{' '}
                  <span className="tabular">{horaCorta(p.hora_salida)}</span>
                </p>
              </div>
              {ingreso ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-texto">
                    Ingreso <span className="tabular font-semibold">{horaCorta(ingreso.hora)}</span>
                  </span>
                  <InsigniaDeLlegada minutos={ingreso.tardanza_minutos} tarde={ingreso.es_tardanza} justificada={Boolean(ingreso.tardanza_justificada_en)} />
                </div>
              ) : (
                <Insignia tono={yaPaso ? 'aviso' : 'neutro'}>
                  {yaPaso ? 'Pasó su hora' : 'Le toca'} <span className="tabular">{horaCorta(p.hora_entrada)}</span>
                </Insignia>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function TarjetaPersona({
  persona: p,
  marcas,
  marca,
  anula,
  pendiente,
  gastados,
  alMarcar,
  alQuedarEnDuda,
  alGastar,
}: {
  persona: Persona
  marcas: Marca[]
  marca: boolean
  anula: boolean
  /** Lo suyo que salió sin respuesta, o que no se envió: se reintenta arriba. */
  pendiente: Pendiente | null
  gastados: ReadonlySet<string>
  alMarcar: (guardada: MarcaGuardada, persona: Persona, tipo: Tipo, tarjeta: HTMLElement | null) => boolean
  alQuedarEnDuda: (pendiente: Pendiente) => void
  alGastar: (id: string) => void
}) {
  // Un reintento manda el mismo id y la base no duplica; al marcar bien, se
  // estrena otro. Uno por botón: con uno solo para los dos, el ingreso que entró
  // sin que llegara la respuesta dejaba su id en «Salida».
  const [ids, setIds] = useState<Record<Tipo, string>>(() => ({ INGRESO: crypto.randomUUID(), SALIDA: crypto.randomUUID() }))
  // Un id que ya está en la lista terminó, vigente o anulado, y uno que la base
  // rechazó sin duda ya no sirve: la marca que sigue lleva otro. Con el mismo,
  // volver a marcar tras anularla no guardaba nada, y tras «ese envío ya fue
  // otra marca» cada toque repetía el rechazo hasta recargar.
  const gastado = (['INGRESO', 'SALIDA'] as const).find((tipo) => gastados.has(ids[tipo]) || marcas.some((m) => m.id === ids[tipo]))
  if (gastado) setIds({ ...ids, [gastado]: crypto.randomUUID() })
  // El «Ingreso marcado.» de la tarjeta es de una marca: si después se anula, se calla.
  const [aviso, setAviso] = useState<{ de: string; texto: string } | null>(null)
  const tarjeta = useRef<HTMLLIElement>(null)
  // Si sigue en la pantalla cuando vuelve la respuesta: se puede buscar a otra
  // persona con el envío en camino.
  const montada = useRef(false)
  useEffect(() => {
    montada.current = true
    return () => {
      montada.current = false
    }
  }, [])
  // Lo que salió en el último toque: la respuesta no dice si fue ingreso o salida.
  const enviado = useRef<{ id: string; tipo: Tipo; desde: Partida } | null>(null)
  // Si ya se fue de Asistencia (o a otro día), la línea de arriba de la
  // aplicación lo dice; en la misma pantalla lo dice «Sin confirmar», y esa
  // línea calla (sin `de`, `decirElRechazoSiSeFue` solo habla si se pidió otra
  // pantalla). Con las dos, la duda se decía dos veces.
  const siSeVa = siSeVaDe(p)
  const enviar = async (previo: unknown, datos: FormData): Promise<ResultadoAccion<MarcaGuardada>> => {
    // La sesión cerrada no deja duda: la marca no salió, y se toca otra vez al
    // volver a entrar, con el mismo id. Sin tarjeta, desde la lista de arriba.
    const r = await marcarAsistencia(previo, datos).catch((e: unknown): ResultadoAccion<MarcaGuardada> => {
      if (!(e instanceof SesionCerrada)) throw e
      return { ok: false, error: e.message }
    })
    const fue = enviado.current
    if (!r.ok && !quedoEnDuda(r.error) && fue) {
      const sinSesion = esPorSesionCerrada(r.error)
      if (!sinSesion) alGastar(fue.id)
      // Sin tarjeta, el rechazo va a la lista de arriba, que no se desmonta.
      if (!montada.current) alQuedarEnDuda({ id: fue.id, tipo: fue.tipo, persona: p, ...(sinSesion ? { sinSesion } : { error: r.error }) })
      decirElRechazoSiSeFue(fue.desde, r.error, siSeVa, { documento: lineaDe(p) })
    }
    return r
  }
  const envio = useEnvio(
    enviar,
    (r) => {
      const fue = enviado.current
      if (!fue || !r.datos) return
      setIds((antes) => (antes[fue.tipo] === fue.id ? { ...antes, [fue.tipo]: crypto.randomUUID() } : antes))
      // Con la confirmación grande a la vista, la tarjeta no la repite; si
      // quedó fuera (se marcó con la lista bajada), la tarjeta dice que entró.
      const seVe = alMarcar(r.datos, p, fue.tipo, tarjeta.current)
      const texto = `${(r.mensaje ?? '').replace(/\.$/, '')}${r.datos.hora ? `, ${horaCorta(r.datos.hora)}` : ''}.`
      setAviso(r.mensaje && !seVe ? { de: r.datos.id, texto } : null)
    },
    {
      documento: p.id,
      // La respuesta ya trae la pantalla al día: ver `PendienteDeMarca`.
      refrescar: false,
      // Lo de la tarjeta que ya no está lo dice «Sin confirmar», y fuera de la
      // pantalla, `decirElRechazoSiSeFue` (en `enviar` y `alQuedarEnDuda`). Con
      // la línea de `useAccion`, en la misma pantalla se decía dos veces y
      // seguía después de que el reintento entrara.
      siSeVa: null,
      // Sin respuesta: pasa a «Sin confirmar», arriba, que no se pierde al buscar a otra persona.
      alQuedarEnDuda: (datos, desde) => {
        const id = datos.get('marca_id')
        const tipo = datos.get('tipo')
        if (typeof id === 'string' && (tipo === 'INGRESO' || tipo === 'SALIDA')) alQuedarEnDuda({ id, tipo, persona: p })
        decirElRechazoSiSeFue(desde, SIN_RESPUESTA, siSeVa, { documento: lineaDe(p) })
      },
    },
  )
  const vigentes = marcas.filter((m) => m.anulado_en === null)
  const ingreso = vigentes.find((m) => m.tipo === 'INGRESO')
  const salida = vigentes.find((m) => m.tipo === 'SALIDA')
  const anuladas = marcas.filter((m) => m.anulado_en !== null)
  // La duda la dice «Sin confirmar»; aquí, solo el rechazo que no la deja.
  const rechazo = envio.error && !quedoEnDuda(envio.error) ? envio.error : null

  return (
    <li ref={tarjeta} className="rounded-[var(--radius-base)] border border-borde bg-superficie p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-texto">
            {p.apellidos}, {p.nombres}
          </p>
          <p className="text-xs text-texto-suave">
            {p.cargo ?? 'Sin cargo'} · entra <span className="tabular">{horaCorta(p.hora_entrada)}</span> · sale{' '}
            <span className="tabular">{horaCorta(p.hora_salida)}</span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          {ingreso ? (
            <LineaMarca marca={ingreso} anula={anula} de={nombreDe(p)} />
          ) : pendiente?.tipo === 'INGRESO' ? (
            <Insignia tono="aviso">Ingreso sin {pendiente.sinSesion ? 'enviar' : 'confirmar'}</Insignia>
          ) : (
            <Insignia tono="neutro">Sin ingreso</Insignia>
          )}
          {salida ? <LineaMarca marca={salida} anula={anula} de={nombreDe(p)} /> : pendiente?.tipo === 'SALIDA' && <Insignia tono="aviso">Salida sin {pendiente.sinSesion ? 'enviar' : 'confirmar'}</Insignia>}
        </div>
      </div>
      {anuladas.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-texto-suave">
          {anuladas.map((m) => (
            <li key={m.id}>
              <s className="tabular">
                {m.tipo === 'INGRESO' ? 'Ingreso' : 'Salida'} {horaCorta(m.hora)}
              </s>{' '}
              · anulada: {m.motivo_anulacion}
            </li>
          ))}
        </ul>
      )}
      {marca && (
        <div className="mt-3 flex gap-2">
          {(['INGRESO', 'SALIDA'] as const).map((tipo) => (
            // Un formulario por botón: el valor del botón pulsado no viaja en el FormData.
            <form
              key={tipo}
              onSubmit={(e) => {
                setAviso(null)
                enviado.current = { id: ids[tipo], tipo, desde: partida() }
                envio.alEnviar(e)
              }}
              className="flex-1"
            >
              <input type="hidden" name="marca_id" value={ids[tipo]} />
              <input type="hidden" name="trabajador_id" value={p.id} />
              <input type="hidden" name="tipo" value={tipo} />
              <Boton
                type="submit"
                variante={tipo === 'INGRESO' ? 'primario' : 'secundario'}
                tamano="lg"
                className="min-h-12 w-full"
                // Lo que está sin confirmar se reintenta arriba, con su mismo envío.
                disabled={pendiente?.tipo === tipo || (tipo === 'INGRESO' ? Boolean(ingreso) : !ingreso || Boolean(salida))}
                cargando={envio.enviando}
                aria-label={`Marcar ${queEs(tipo)} de ${nombreDe(p)}`}
              >
                {tipo === 'INGRESO' ? <LogIn aria-hidden className="size-5" /> : <LogOut aria-hidden className="size-5" />}
                {tipo === 'INGRESO' ? 'Ingreso' : 'Salida'}
              </Boton>
            </form>
          ))}
        </div>
      )}
      {pendiente && (
        <p className="mt-2 text-sm text-texto">
          {pendiente.sinSesion ? (
            <>
              No se envió {queEs(pendiente.tipo)}: <a href="#sin-confirmar" className="font-medium text-acento underline underline-offset-2">reintenta arriba</a>.
            </>
          ) : (
            <>
              No se sabe si {queEs(pendiente.tipo)} quedó: <a href="#sin-confirmar" className="font-medium text-acento underline underline-offset-2">reintenta en «Sin confirmar»</a>.
            </>
          )}
        </p>
      )}
      {rechazo && (
        <p role="alert" className="mt-2 text-sm text-peligro">
          {rechazo}
        </p>
      )}
      {/* Sin región: la confirmación de arriba ya lo anuncia. */}
      {aviso && !envio.error && !anuladas.some((m) => m.id === aviso.de) && (
        <p className="mt-2 text-sm font-medium text-exito">
          {aviso.texto}
        </p>
      )}
    </li>
  )
}

function LineaMarca({ marca: m, anula, de }: { marca: Marca; anula: boolean; de: string }) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className="text-xs text-texto">
        {m.tipo === 'INGRESO' ? 'Ingreso' : 'Salida'} <span className="tabular font-semibold">{horaCorta(m.hora)}</span>
      </span>
      {m.tipo === 'INGRESO' && <InsigniaDeLlegada minutos={m.tardanza_minutos} tarde={m.es_tardanza} justificada={Boolean(m.tardanza_justificada_en)} />}
      {/* Por marca: con otro día, el motivo escrito para la de antes no pasa a la nueva. */}
      {anula && <AnularMarca key={m.id} marca={m} de={de} />}
    </div>
  )
}

/**
 * Anular una marca con su motivo. En la fila de la persona es un botón de
 * icono; en la confirmación (`conTexto`), uno con su nombre, que es lo que se
 * busca con el dedo cuando se marcó a quien no era. Dice de quién es: con
 * veinte ingresos de las 07:58, «Anular el ingreso de las 07:58» no distinguía.
 * La de un día que ya pasó no se vuelve a marcar (se marca solo el día de hoy) y
 * la ventana lo dice antes: anulada, a esa persona le queda el día sin esa marca.
 */
function AnularMarca({
  marca: m,
  de,
  conTexto = false,
  accion = anularAsistencia,
}: {
  marca: Pick<Marca, 'id' | 'tipo' | 'hora' | 'fecha'>
  de: string
  conTexto?: boolean
  /** La marca por confirmar se anula por la suya (`anularPorConfirmar`). */
  accion?: typeof anularAsistencia
}) {
  const [abierta, setAbierta] = useState(false)
  const router = useRouter()
  // Lo que salió sin respuesta: al cerrar la ventana, la pantalla se pone al
  // día, porque la marca pudo quedar anulada. Tras el ok no hace falta: la
  // respuesta ya trae la pantalla (ver `PendienteDeMarca`).
  const dudo = useRef(false)
  const envio = useEnvio(
    accion,
    () => {
      dudo.current = false
      setAbierta(false)
    },
    {
      refrescar: false,
      alQuedarEnDuda: () => {
        dudo.current = true
      },
    },
  )
  function cerrar() {
    setAbierta(false)
    if (!dudo.current) return
    dudo.current = false
    refrescarSiEsDeLaPestana(router)
  }
  const que = `${queEs(m.tipo as Tipo)} de ${de}, de las ${horaCorta(m.hora)}`
  const campo = `anular-${conTexto ? 'confirmada-' : ''}${m.id}`
  const aviso = useRef<HTMLParagraphElement>(null)
  // El rechazo del motivo va en su campo, con el cursor ahí; lo demás, abajo.
  const delMotivo = envio.error && /^(Cuenta por qué se anula|El motivo pasa)/.test(envio.error) ? envio.error : null
  useCursorAlRechazo(envio.enviando, envio.error, () => (delMotivo ? document.getElementById(campo) : aviso.current))
  return (
    <>
      {conTexto ? (
        <Boton type="button" variante="fantasma" tamano="lg" className="w-full justify-center sm:w-auto" onClick={() => setAbierta(true)} data-cursor-vuelve="marca-confirmada">
          <Ban aria-hidden className="size-4" />
          Anular esta marca
        </Boton>
      ) : (
        <Boton type="button" variante="fantasma" tamano="icono" aria-label={`Anular ${que}`} onClick={() => setAbierta(true)}>
          <Ban aria-hidden className="size-4" />
        </Boton>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`Anular ${que}`}
        descripcion={
          m.fecha === hoyLima()
            ? 'Para una marca que se hizo a la persona equivocada o por error. No se borra: queda con su motivo, y después se puede volver a marcar.'
            : `Para una marca que se hizo a la persona equivocada o por error. Queda con su motivo. Ese día ya pasó: después no se podrá volver a marcar ${queEs(m.tipo as Tipo)}.`
        }
        ancho="sm"
      >
        <form onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={m.id} />
          <Campo etiqueta="Motivo" htmlFor={campo} requerido ayuda="Al menos 10 caracteres." error={delMotivo ?? undefined}>
            <AreaTexto id={campo} name="motivo" required minLength={10} maxLength={500} rows={3} placeholder="Por ejemplo: se marcó a la persona equivocada." />
          </Campo>
          {envio.error && !delMotivo && (
            <p ref={aviso} tabIndex={-1} role="alert" className="text-sm text-peligro outline-none">
              {envio.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={envio.enviando}>
              Anular
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/**
 * Quien no tiene ficha en Personal (regla 30, entrega 5A). Sin buscar, las que
 * tienen marca hoy; buscando, las que coinciden. Si la lista de RR. HH. no trae
 * a quien se busca, se la marca «por confirmar» con su nombre: su marca queda
 * aparte y no cuenta para su pago hasta que RR. HH. la confirme.
 */
function PorConfirmar({
  personas,
  marcas,
  busqueda,
  ofreceNueva,
  marca,
  anula,
}: {
  personas: PersonaPorConfirmar[]
  marcas: MarcaPorConfirmar[]
  busqueda: string
  ofreceNueva: boolean
  marca: boolean
  anula: boolean
}) {
  // El «listo» vive aquí: al marcar a alguien nuevo, su formulario se va y llega su tarjeta.
  const [aviso, setAviso] = useState<{ clave: string; texto: string } | null>(null)
  const palabras = palabrasDeBusqueda(busqueda)
  const conMarca = new Set(marcas.map((m) => m.persona_id))
  const visibles =
    palabras.length > 0 ? personas.filter((p) => coincide(palabras, [p.nombres, p.apellidos])) : personas.filter((p) => conMarca.has(p.id))
  const nueva = ofreceNueva && visibles.length === 0 && palabras.join('').length >= 3
  if (visibles.length === 0 && !nueva && !aviso) return null
  return (
    <section aria-labelledby="por-confirmar-titulo" className="space-y-2" data-por-confirmar="">
      <h2 id="por-confirmar-titulo" className="text-sm font-semibold text-texto">
        Por confirmar <span className="font-normal text-texto-suave">· sin ficha en Personal</span>
      </h2>
      <p role="status" className={aviso ? 'text-sm font-medium text-exito' : 'sr-only'}>
        {aviso?.texto}
      </p>
      {visibles.length > 0 && (
        <ul className="space-y-2">
          {visibles.map((p) => (
            <TarjetaPorConfirmar
              key={p.id}
              persona={p}
              marcas={marcas.filter((m) => m.persona_id === p.id)}
              marca={marca}
              anula={anula}
              alMarcar={(texto) => setAviso({ clave: crypto.randomUUID(), texto })}
              alEmpezar={() => setAviso(null)}
            />
          ))}
        </ul>
      )}
      {nueva && (
        <MarcarNuevaPorConfirmar
          key={busqueda.trim()}
          busqueda={busqueda}
          alMarcar={(texto) => setAviso({ clave: crypto.randomUUID(), texto })}
          // El «listo» de la marca anterior no queda en verde encima del rechazo de esta.
          alEmpezar={() => setAviso(null)}
        />
      )}
    </section>
  )
}

const QUEDA_APARTE = 'Su marca queda aparte y no cuenta para su asistencia ni su pago hasta que Recursos Humanos confirme su ficha.'

/** Lo que se dice al marcar a quien está por confirmar: de quién, qué y la hora de la base. */
function dichoDeLaMarca(r: ResultadoAccion<MarcaPorConfirmarGuardada>, nombre: string, tipo: Tipo): string {
  const hora = r.ok && r.datos?.hora ? `, ${horaCorta(r.datos.hora)}` : ''
  return `${tipo === 'INGRESO' ? 'Ingreso' : 'Salida'} de ${nombre} marcado por confirmar${hora}.`
}

/**
 * El id de cada envío de esta tarjeta: el mismo hasta saber cómo terminó (la
 * base reconoce el mismo envío y no marca dos veces), otro al entrar o al
 * rechazarse sin duda.
 */
function useIdsDeMarca() {
  const [ids, setIds] = useState<Record<Tipo, string>>(() => ({ INGRESO: crypto.randomUUID(), SALIDA: crypto.randomUUID() }))
  const renovar = (tipo: Tipo, id: string) => setIds((antes) => (antes[tipo] === id ? { ...antes, [tipo]: crypto.randomUUID() } : antes))
  return [ids, renovar] as const
}

function TarjetaPorConfirmar({
  persona: p,
  marcas,
  marca,
  anula,
  alMarcar,
  alEmpezar,
}: {
  persona: PersonaPorConfirmar
  marcas: MarcaPorConfirmar[]
  marca: boolean
  anula: boolean
  alMarcar: (texto: string) => void
  alEmpezar: () => void
}) {
  const [ids, renovar] = useIdsDeMarca()
  const enviado = useRef<{ id: string; tipo: Tipo } | null>(null)
  const nombre = `${p.nombres} ${p.apellidos}`
  const enviar = async (previo: unknown, datos: FormData) => {
    const r = await marcarPorConfirmar(previo, datos)
    const fue = enviado.current
    if (!r.ok && !quedoEnDuda(r.error) && fue) renovar(fue.tipo, fue.id)
    return r
  }
  const envio = useEnvio(enviar, (r) => {
    const fue = enviado.current
    if (!fue) return
    renovar(fue.tipo, fue.id)
    alMarcar(dichoDeLaMarca(r, nombre, fue.tipo))
  })
  const vigentes = marcas.filter((m) => m.anulado_en === null)
  const ingreso = vigentes.find((m) => m.tipo === 'INGRESO')
  const salida = vigentes.find((m) => m.tipo === 'SALIDA')
  const anuladas = marcas.filter((m) => m.anulado_en !== null)
  const duda = envio.error && quedoEnDuda(envio.error)
  return (
    <li className="rounded-[var(--radius-base)] border border-dashed border-borde bg-superficie p-3" data-persona-por-confirmar={p.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-texto">
            {p.apellidos}, {p.nombres}
          </p>
          <Insignia tono="aviso">Por confirmar</Insignia>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          {ingreso ? <LineaPorConfirmar marca={ingreso} anula={anula} de={nombre} /> : <Insignia tono="neutro">Sin ingreso</Insignia>}
          {salida && <LineaPorConfirmar marca={salida} anula={anula} de={nombre} />}
        </div>
      </div>
      {anuladas.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-texto-suave">
          {anuladas.map((m) => (
            <li key={m.id}>
              <s className="tabular">
                {m.tipo === 'INGRESO' ? 'Ingreso' : 'Salida'} {horaCorta(m.hora)}
              </s>{' '}
              · anulada: {m.motivo_anulacion}
            </li>
          ))}
        </ul>
      )}
      {marca && (
        <div className="mt-3 flex gap-2">
          {(['INGRESO', 'SALIDA'] as const).map((tipo) => (
            <form
              key={tipo}
              onSubmit={(e) => {
                enviado.current = { id: ids[tipo], tipo }
                alEmpezar()
                envio.alEnviar(e)
              }}
              className="flex-1"
            >
              <input type="hidden" name="marca_id" value={ids[tipo]} />
              <input type="hidden" name="persona_id" value={p.id} />
              <input type="hidden" name="tipo" value={tipo} />
              <Boton
                type="submit"
                variante={tipo === 'INGRESO' ? 'primario' : 'secundario'}
                tamano="lg"
                className="min-h-12 w-full"
                disabled={tipo === 'INGRESO' ? Boolean(ingreso) : !ingreso || Boolean(salida)}
                cargando={envio.enviando}
                aria-label={`Marcar ${queEs(tipo)} de ${nombre}, por confirmar`}
              >
                {tipo === 'INGRESO' ? <LogIn aria-hidden className="size-5" /> : <LogOut aria-hidden className="size-5" />}
                {tipo === 'INGRESO' ? 'Ingreso' : 'Salida'}
              </Boton>
            </form>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-texto-suave">{QUEDA_APARTE}</p>
      {envio.error && (
        <p role="alert" className={cn('mt-2 text-sm', duda ? 'text-texto' : 'text-peligro')}>
          {duda ? `${envio.error} Toca otra vez: si ya había entrado, no se marca dos veces.` : envio.error}
        </p>
      )}
    </li>
  )
}

function LineaPorConfirmar({ marca: m, anula, de }: { marca: MarcaPorConfirmar; anula: boolean; de: string }) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className="text-xs text-texto">
        {m.tipo === 'INGRESO' ? 'Ingreso' : 'Salida'} <span className="tabular font-semibold">{horaCorta(m.hora)}</span>
      </span>
      {anula && <AnularMarca key={m.id} marca={m} de={de} accion={anularPorConfirmar} />}
    </div>
  )
}

/**
 * La persona que llega a la puerta sin ficha: su nombre (lo buscado, partido en
 * nombres y apellidos para corregirlo) y su ingreso por confirmar. Dice al lado
 * del botón qué falta y de quién, sin ventana.
 */
function MarcarNuevaPorConfirmar({
  busqueda,
  alMarcar,
  alEmpezar,
}: {
  busqueda: string
  alMarcar: (texto: string) => void
  alEmpezar: () => void
}) {
  // Con cuatro palabras, dos nombres y dos apellidos; con dos o tres, el primero es el nombre.
  const partes = busqueda.trim().split(/\s+/).filter(Boolean)
  const cuantos = partes.length >= 4 ? 2 : partes.length > 1 ? 1 : 0
  const [nombres, setNombres] = useState(partes.slice(0, cuantos).join(' '))
  const [apellidos, setApellidos] = useState(partes.slice(cuantos).join(' '))
  const [ids, renovar] = useIdsDeMarca()
  const enviado = useRef<string | null>(null)
  const aviso = useRef<HTMLParagraphElement>(null)
  const enviar = async (previo: unknown, datos: FormData) => {
    const r = await marcarPorConfirmar(previo, datos)
    if (!r.ok && !quedoEnDuda(r.error) && enviado.current) renovar('INGRESO', enviado.current)
    return r
  }
  const envio = useEnvio(enviar, (r) => {
    if (enviado.current) renovar('INGRESO', enviado.current)
    alMarcar(`${dichoDeLaMarca(r, `${nombres.trim()} ${apellidos.trim()}`, 'INGRESO')} Recursos Humanos completa su ficha.`)
  })
  useCursorAlRechazo(envio.enviando, envio.error, () => aviso.current)
  const duda = envio.error && quedoEnDuda(envio.error)
  return (
    <form
      onSubmit={(e) => {
        enviado.current = ids.INGRESO
        alEmpezar()
        envio.alEnviar(e)
      }}
      className="space-y-3 rounded-[var(--radius-base)] border border-dashed border-borde bg-superficie p-3"
      data-marcar-por-confirmar=""
    >
      <p className="text-sm text-texto">
        <span className="font-medium">No está en el personal de Recursos Humanos.</span> Si llegó a trabajar, escribe su nombre y marca su ingreso por
        confirmar.
      </p>
      <input type="hidden" name="marca_id" value={ids.INGRESO} />
      <input type="hidden" name="tipo" value="INGRESO" />
      <fieldset disabled={envio.enviando} className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombres" htmlFor="pc-nombres" requerido>
          <Entrada id="pc-nombres" name="nombres" value={nombres} onChange={(e) => setNombres(e.target.value)} required minLength={2} maxLength={80} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Apellidos" htmlFor="pc-apellidos" requerido>
          <Entrada id="pc-apellidos" name="apellidos" value={apellidos} onChange={(e) => setApellidos(e.target.value)} required minLength={2} maxLength={80} autoComplete="off" />
        </Campo>
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Boton type="submit" tamano="lg" className="min-h-12" cargando={envio.enviando}>
          <UserPlus aria-hidden className="size-5" />
          Marcar su ingreso por confirmar
        </Boton>
        <p className="min-w-0 flex-1 basis-60 text-xs text-texto-suave">{QUEDA_APARTE}</p>
      </div>
      {envio.error && (
        <p ref={aviso} tabIndex={-1} role="alert" className={cn('text-sm outline-none', duda ? 'text-texto' : 'text-peligro')}>
          {duda ? `${envio.error} Toca otra vez: si ya había entrado, no se marca dos veces.` : envio.error}
        </p>
      )}
    </form>
  )
}
