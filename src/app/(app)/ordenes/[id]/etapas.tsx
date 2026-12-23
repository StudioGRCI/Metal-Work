'use client'

import { CalendarDays, Pencil } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, type Ref } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import { ESTADO_ETAPA, definir } from '@/lib/dominio/estados'
import {
  lasEtapasCambiaron, leerSinGuardar, loQueHabiasPuesto, notaDeAhora, sumarALaNota, textoDelPedido, trasGuardar,
  type EtapasSinGuardar, type EtapaEscrita,
} from '@/lib/dominio/etapas-sin-guardar'
import { programaDeEtapa } from '@/lib/dominio/programa-etapa'
import { cantidad, fecha, fechaHora, porcentaje, porcentajeCorto } from '@/lib/format'
import { porQueNoSePoneAlDia, refrescarSiEsDeLaPestana, sePuedePonerAlDia, useCursorAlRechazo, useEnvio, volverACargar, type SinPonerseAlDia } from '@/lib/envio'
import { useGuardadoEnLaPestana } from '@/lib/guardado-en-la-pestana'
import { cn } from '@/lib/utils'
import type { EtapaDeOrden } from '@/lib/datos/ordenes'

import { definirEtapas, programarEtapa } from './acciones-etapas'

type Etapa = EtapaDeOrden
type Area = { id: string; nombre: string; codigo: string }
type ActividadPorVincular = { id: string; nombre: string; area_id: string }

/** En las etapas de antes, el porcentaje ya dice las demás. */
const ESTADOS_QUE_EL_AVANCE_NO_DICE = ['PAUSADA', 'REQUIERE_REVISION', 'OMITIDA']

export function Etapas({
  cuenta,
  ordenId,
  etapas,
  areas,
  actividadesPorVincular,
  hoy,
  esNueva,
  puedeDefinir,
  puedeProgramar,
  deAntes = false,
}: {
  /** La persona de la sesión: lo que no se le guardó queda en la pestaña a su nombre. */
  cuenta: string
  ordenId: string
  etapas: Etapa[]
  areas: Area[]
  actividadesPorVincular: ActividadPorVincular[]
  /** La fecha del taller (hoyLima), resuelta en el servidor; `null` si ya nada vence (la OT cerrada). */
  hoy: string | null
  esNueva: boolean
  puedeDefinir: boolean
  puedeProgramar: boolean
  /**
   * Las etapas que la OT traía de antes de trabajar por su código interno: van
   * dentro de su sección plegada, sin tarjeta propia ni «Vencida», y dicen en
   * cuánto quedaron. Quien puede definirlas o programarlas lo sigue haciendo.
   */
  deAntes?: boolean
}) {
  const [programando, setProgramando] = useState<string | null>(null)
  // Mientras unas fechas se guardan, ninguna fila abre ni cierra las suyas: abrir
  // otra desmontaba la que iba en camino, y su desenlace no salía en ninguna
  // fila; cerrar la propia dejaba las fechas de antes a la vista (H3 de
  // funcionalidad, quincuagésima tercera pasada).
  const [guardando, setGuardando] = useState(false)
  // Corregir o agregar etapas reemplaza la lista por el formulario: las dos a
  // la vez repetían cada etapa en pantalla.
  const [editando, setEditando] = useState(false)
  // Al abrirse el formulario con su botón, el cursor va a su título; al cerrarse,
  // el lector oye qué se guardó y el cursor vuelve al botón: los dos se quedaban en
  // la página, porque el uno reemplaza al otro. Solo si quedó sin lugar (como el
  // lápiz del plano, en `cumplimiento.tsx`).
  const conFormulario = puedeDefinir && (etapas.length === 0 || editando)
  const lapiz = useRef<HTMLButtonElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const llevarElCursor = useRef(false)
  const [dicho, setDicho] = useState('')
  // Lo que no se guardó porque las etapas cambiaron: queda sobre la lista, también
  // con el formulario abierto otra vez, para repetirlo mirándolo. Se anota al llegar
  // el rechazo y vive en la pestaña: ir a los planos y volver, o recargar, se lo
  // llevaba. Se pinta contra las etapas de ahora: lo que ya está no falta.
  const [guardada, guardarNota] = useGuardadoEnLaPestana(`etapas-sin-guardar:${cuenta}:${ordenId}`)
  const vigente = puedeDefinir ? notaDeAhora(leerSinGuardar(guardada), comoEscritas(etapas)) : null
  const anotar = (como: (actual: EtapasSinGuardar | null) => EtapasSinGuardar | null) => guardarNota((texto) => {
    const nueva = como(leerSinGuardar(texto))
    return nueva && JSON.stringify(nueva)
  })
  // Con el rechazo todavía en el formulario, que ya lo dice todo, arriba sigue la nota
  // que había. `sola`: la de este intento, por si se quita la de antes.
  const [rechazado, setRechazado] = useState<{ habia: EtapasSinGuardar | null; sola: EtapasSinGuardar } | null>(null)
  const nota = rechazado ? rechazado.habia : vigente
  // Hecho todo, se olvida: si después alguien quita esa etapa, no vuelve a salir.
  const yaNoFalta = puedeDefinir && guardada !== null && vigente === null && rechazado === null
  useEffect(() => {
    if (yaNoFalta) guardarNota(null)
  }, [yaNoFalta, guardarNota])
  const nombreDelArea = (id: string) => areas.find((a) => a.id === id)?.nombre ?? ''
  function alCerrarElFormulario() {
    llevarElCursor.current = true
    setEditando(false)
  }
  useEffect(() => {
    if (!llevarElCursor.current) return
    llevarElCursor.current = false
    const activo = document.activeElement
    if (activo && activo !== document.body) return
    ;(conFormulario ? titulo : lapiz).current?.focus()
  }, [conFormulario])

  if (etapas.length === 0 && !puedeDefinir) {
    return (
      <Tarjeta>
        <TarjetaCuerpo>
          <SinDatos
            enTabla={false}
            titulo="Esta orden todavía no tiene etapas"
            descripcion="Diseño debe crearlas para programar el trabajo."
          />
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }

  const vencidas = etapas.filter((e) => programaDeEtapa(e, hoy).vencida).length
  const terminadas = etapas.filter((e) => e.estado === 'TERMINADA').length
  // Diseño guarda las etapas por partes: lo que todavía no repartió cuenta como
  // pendiente en el avance de la OT, y aquí se dice cuánto es.
  const contemplado = Math.round(etapas.reduce((suma, e) => suma + Number(e.peso_pct ?? 0), 0) * 100) / 100
  const faltaContemplar = Math.max(0, Math.round((100 - contemplado) * 100) / 100)

  // Los avisos de quién hace qué («Diseño puede vincular cada plano…»,
  // «Programa el inicio y fin…») se retiraron el 2026-10-01: confundían más de
  // lo que ayudaban. Lo dicen los botones de cada uno.
  const editar = puedeDefinir && etapas.length > 0 && !editando && (
    <Boton ref={lapiz} variante="secundario" tamano="sm" onClick={() => { setDicho(''); llevarElCursor.current = true; setEditando(true) }}>
      <Pencil aria-hidden className="size-3.5" />
      {deAntes ? 'Corregir estas etapas' : 'Editar o agregar etapa'}
    </Boton>
  )
  const contenido = (
    <>
      <p role="status" className="sr-only">{dicho}</p>
      {nota && (
        <div className="space-y-3 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave p-3 text-sm text-texto" data-etapas-sin-guardar>
          {nota.que && <p className="font-medium wrap-anywhere">{nota.que}</p>}
          <ListaDe titulo={nota.que ? 'Lo que habías puesto:' : 'De lo que habías puesto antes, todavía falta:'}
            lineas={nota.pedidos.map((p) => textoDelPedido(p, nombreDelArea))} />
          {nota.cambios.length > CAMBIOS_A_LA_VISTA
            ? <Pliegue titulo={`Qué cambió (${nota.cambios.length})`}><Lineas lineas={nota.cambios} /></Pliegue>
            : nota.cambios.length > 0 && <ListaDe titulo="Qué cambió:" lineas={nota.cambios} />}
          <Boton type="button" variante="secundario" tamano="sm" onClick={() => {
            anotar(() => rechazado?.sola ?? null)
            if (rechazado) setRechazado({ ...rechazado, habia: null })
            ;(conFormulario ? titulo : lapiz).current?.focus()
          }}>
            Quitar esta nota
          </Boton>
        </div>
      )}
      {/* En la OT cerrada (`hoy` null) ya nada queda pendiente de contemplar. */}
      {esNueva && !deAntes && hoy !== null && etapas.length > 0 && !editando && (
        <div className="rounded-[var(--radius-base)] border border-borde p-3">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            <span className="text-texto">Contemplado en etapas: <strong className="tabular">{porcentajeCorto(contemplado)}</strong></span>
            <span className={faltaContemplar > 0 ? 'text-aviso' : 'text-exito'}>
              {faltaContemplar > 0 ? <>Falta contemplar: <strong className="tabular">{porcentajeCorto(faltaContemplar)}</strong></> : 'El 100 % está contemplado'}
            </span>
          </div>
          <Progreso valor={contemplado} etiqueta="Porcentaje contemplado en etapas" alto="sm" />
          {faltaContemplar > 0 && (
            <p className="mt-2 text-xs text-texto-suave">Mientras falte, esa parte cuenta como pendiente en el avance de la OT.</p>
          )}
        </div>
      )}
      {conFormulario ? (
        <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 p-4 sm:p-5">
          <FormularioDefinicion ordenId={ordenId} areas={areas} etapas={etapas} deAntes={deAntes}
            conversion={etapas.length === 0 && !esNueva}
            actividadesPorVincular={etapas.length === 0 ? actividadesPorVincular : []}
            refTitulo={titulo}
            alEmpezar={() => setEditando(true)}
            alGuardar={(mensaje, partida, guardadas) => {
              setDicho(mensaje)
              anotar((actual) => trasGuardar(actual, partida, guardadas))
              alCerrarElFormulario()
            }}
            alAnotar={(rechazo, partida, escrito) => {
              setRechazado({ habia: vigente, sola: sumarALaNota(null, rechazo, partida, escrito) })
              anotar((actual) => sumarALaNota(actual, rechazo, partida, escrito))
            }}
            alPonerseAlDia={() => { setRechazado(null); alCerrarElFormulario() }}
            alCerrar={alCerrarElFormulario} />
        </div>
      ) : (
        <ol className="space-y-2">
          {etapas.map((etapa) => {
            const estado = definir(ESTADO_ETAPA, etapa.estado)
            const programa = programaDeEtapa(etapa, hoy)
            const area = etapa.area_id ? areas.find((a) => a.id === etapa.area_id)?.nombre ?? 'Área asignada' : null
            const abierta = programando === etapa.etapa_id

            return (
              <li
                key={etapa.etapa_id}
                id={`etapa-${etapa.etapa_id}`}
                className={cn(
                  'scroll-mt-2 rounded-[var(--radius-base)] border p-3 sm:p-4',
                  programa.vencida ? 'border-peligro/40' : 'border-borde',
                )}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-superficie-2 text-xs font-semibold text-texto-suave">
                    {etapa.orden_secuencia}
                  </span>

                  <div className="min-w-0 flex-1 basis-56">
                    <p className="text-sm font-medium wrap-anywhere text-texto">{etapa.etapa}</p>
                    <p className="mt-0.5 text-xs text-texto-suave">
                      {[
                        area,
                        etapa.peso_pct !== null ? (deAntes ? `pesaba ${porcentajeCorto(etapa.peso_pct)}` : `${porcentajeCorto(etapa.peso_pct)} del avance`) : null,
                        // Las horas solo pesan en el plan histórico; en las OT
                        // nuevas valen 0 y decirlo era ruido.
                        Number(etapa.horas_estimadas ?? 0) > 0 ? `${cantidad(etapa.horas_estimadas)} h estimadas` : null,
                        etapa.fecha_fin_real ? `terminada el ${fecha(etapa.fecha_fin_real)}` : null,
                        // Cuándo la guardó Diseño: lo pidió Diseño (2026-10-01).
                        etapa.creado_en ? `guardada el ${fechaHora(etapa.creado_en)}` : null,
                      ].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
                      <CalendarDays aria-hidden className="size-3.5 shrink-0" />
                      {programa.inicio || programa.fin ? (
                        <span className="tabular">{fecha(programa.inicio) ?? '—'} → {fecha(programa.fin) ?? '—'}</span>
                      ) : (
                        <span className="text-texto-tenue">Sin fechas programadas</span>
                      )}
                      {programa.vencida && <Insignia tono="peligro">Vencida</Insignia>}
                      {programa.tocaAhora && <Insignia tono="aviso">Toca ahora</Insignia>}
                    </p>
                  </div>

                  {/* La barra ocupa la línea entera en el teléfono, donde si no
                      se queda apretada entre el nombre y la insignia. */}
                  {deAntes ? (
                    <span className="tabular text-xs text-texto-suave">
                      Quedó en {porcentajeCorto(etapa.avance_porcentaje)}{ESTADOS_QUE_EL_AVANCE_NO_DICE.includes(etapa.estado ?? '') && ` · ${estado.etiqueta}`}
                    </span>
                  ) : (
                    <div className="flex w-full items-center gap-3 sm:w-auto">
                      <Progreso valor={etapa.avance_porcentaje} mostrarValor alto="sm" className="flex-1 sm:w-44 sm:flex-none" />
                      <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                    </div>
                  )}

                  {puedeProgramar && (
                    <Boton variante={abierta ? 'fantasma' : 'secundario'} tamano="sm"
                      disabled={guardando}
                      onClick={() => setProgramando(abierta ? null : etapa.etapa_id)}
                      aria-expanded={abierta}>
                      {abierta ? 'Cerrar' : programa.inicio || programa.fin ? 'Cambiar fechas' : 'Programar fechas'}
                    </Boton>
                  )}
                </div>

                {/* Cierra solo el suyo. La llave con las fechas lo rehace con
                    las de la base si la página se pone al día con el
                    formulario abierto y otras fechas (las guardó otra
                    pestaña u otra persona): no se queda mostrando las de
                    antes para volver a mandarlas. */}
                {abierta && (
                  <FormularioProgramacion key={`${etapa.fecha_inicio_programada ?? ''}:${etapa.fecha_fin_programada ?? ''}`} ordenId={ordenId} etapa={etapa}
                    alCambiarEnvio={setGuardando}
                    alTerminar={() => setProgramando((p) => (p === etapa.etapa_id ? null : p))} />
                )}
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
  if (deAntes) return <div className="space-y-3" data-etapas-de-antes>{contenido}{editar}</div>

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Etapas de producción"
        descripcion={etapas.length === 0
          ? undefined
          : `${etapas.length} ${etapas.length === 1 ? 'etapa' : 'etapas'} · ${terminadas} ${terminadas === 1 ? 'terminada' : 'terminadas'}`}
        ayuda={etapas.length === 0
          ? 'Diseño define las etapas y sus porcentajes. Administración programa las fechas después.'
          : esNueva
            ? 'El avance sale de los reportes de tareas y de las revisiones de planos.'
            : 'Esta OT conserva su plan histórico: el avance se pondera por las horas estimadas de cada etapa.'}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            {vencidas > 0 && <Insignia tono="peligro">{vencidas} {vencidas === 1 ? 'vencida' : 'vencidas'}</Insignia>}
            {editar}
          </div>
        }
      />
      <TarjetaCuerpo className="space-y-3 p-3 sm:p-4">{contenido}</TarjetaCuerpo>
    </Tarjeta>
  )
}

/** Con más cambios de la otra persona, la nota los pliega: en el teléfono dejaban lo propio fuera de la vista. */
const CAMBIOS_A_LA_VISTA = 3

/** El rechazo por etapas que cambiaron, ya partido en lo que pasó y sus cambios. */
type Rechazo = { que: string; cambios: string[] }

const Lineas = ({ lineas }: { lineas: string[] }) => (
  <ul className="list-inside list-disc space-y-1 wrap-anywhere">{lineas.map((linea, i) => <li key={`${i}-${linea}`}>{linea}</li>)}</ul>
)

const ListaDe = ({ titulo, lineas }: { titulo: string; lineas: string[] }) => (
  <div className="space-y-1">
    <p className="font-medium">{titulo}</p>
    <Lineas lineas={lineas} />
  </div>
)

/** Por qué no se pudo ver cómo están las etapas ahora, y qué hacer. */
const NO_SE_PUDO_VER: Record<SinPonerseAlDia, string> = {
  'sin-respuesta': 'El servidor no contesta. Revisa la conexión y vuelve a tocar el botón: lo que escribiste sigue aquí.',
  'sin-sesion': 'Tu sesión se cerró. Entra de nuevo en otra pestaña y vuelve a tocar el botón: lo que escribiste sigue aquí.',
  // «Volver a cargar» no recarga encima de otro envío que no entró: su aviso se iría.
  'otro-despliegue': 'El sistema se actualizó y otro envío de esta pantalla no entró. Lee su aviso y vuelve a tocar el botón: lo que escribiste sigue aquí.',
}

const traerALaVista = (aviso: HTMLElement | null) => aviso?.scrollIntoView({ block: 'nearest' })

/** Las etapas de la OT como las escribe el formulario. */
const comoEscritas = (etapas: Etapa[]): EtapaEscrita[] => etapas
  .filter((e) => e.etapa_id !== null)
  .map((e) => ({ id: e.etapa_id!, nombre: e.etapa ?? '', area: e.area_id ?? '', peso: Number(e.peso_pct ?? 0) }))

const etapasDelEnvio = (envio: string): EtapaEscrita[] =>
  (JSON.parse(envio) as { id: string; nombre: string; area_id: string; peso_pct: number }[]).map((e) => ({ id: e.id, nombre: e.nombre, area: e.area_id, peso: e.peso_pct }))

/** Las etapas de los envíos en duda que no están en `conocidas`, una vez cada una. */
const agregadasYQuitadas = (enDuda: string[], conocidas: EtapaEscrita[]): EtapaEscrita[] => {
  const otras = new Map(enDuda.flatMap(etapasDelEnvio).map((e) => [e.id, e]))
  for (const e of conocidas) otras.delete(e.id)
  return [...otras.values()]
}

function FormularioDefinicion({ ordenId, areas, etapas, deAntes, conversion, actividadesPorVincular, refTitulo, alEmpezar, alGuardar, alAnotar, alPonerseAlDia, alCerrar }: {
  ordenId: string
  areas: Area[]
  etapas: Etapa[]
  /** Las que la OT traía antes del código: se corrigen, y una nueva va en el código. */
  deAntes: boolean
  conversion: boolean
  actividadesPorVincular: ActividadPorVincular[]
  /**
   * Ya hay algo escrito. En la OT sin etapas el formulario está a la vista sin que
   * nadie lo abra: si otra persona guarda la primera mientras tanto y la página se
   * pone al día, la lista ocupaba su lugar y lo escrito desaparecía sin aviso.
   */
  alEmpezar: () => void
  refTitulo: Ref<HTMLHeadingElement>
  /** `partida`: las etapas de las que partió. */
  alGuardar: (mensaje: string, partida: EtapaEscrita[], guardadas: EtapaEscrita[]) => void
  /** Las etapas cambiaron y no se guardó: deja anotado lo escrito. */
  alAnotar: (rechazo: Rechazo, partida: EtapaEscrita[], escrito: EtapaEscrita[]) => void
  /** Vuelve a la lista, con las etapas de ahora. */
  alPonerseAlDia: () => void
  /** Vuelve a la lista. */
  alCerrar: () => void
}) {
  // Al corregirlas, la lista vuelve ya con las etapas guardadas (`corrige`): al
  // contestar, mostraba un segundo las de antes (R30 de realización,
  // quincuagésima tercera pasada). La primera vez es un alta.
  const corrigiendo = etapas.length > 0
  // Las etapas como estaban al abrir el formulario, no como lleguen después: si la
  // página se pone al día con el formulario abierto, lo escrito sigue siendo sobre
  // estas. La base compara y no guarda encima de lo que cambió otra persona: antes
  // la etapa que no venía en el envío se borraba sin aviso (migración 20270111200000).
  const [vistas] = useState(() => etapas.filter((e) => e.etapa_id !== null).map((e) => ({
    id: e.etapa_id, nombre: e.etapa, area_id: e.area_id, peso_pct: e.peso_pct === null ? null : Number(e.peso_pct),
    inicio: e.fecha_inicio_programada, fin: e.fecha_fin_programada,
  })))
  const [alAbrir] = useState(() => etapas
    .filter((e) => e.etapa_id !== null)
    .map((e) => ({ id: e.etapa_id!, nombre: e.etapa ?? '', area: e.area_id ?? '', peso: Number(e.peso_pct ?? 0),
      avance: e.avance_porcentaje ?? 0,
      iniciada: e.fecha_inicio_real !== null || e.fecha_fin_real !== null || (e.horas_reales ?? 0) > 0 })))
  const [seleccion, setSeleccion] = useState(alAbrir)
  // Los envíos sin respuesta (`enviadas`, en la acción) se olvidan al cancelar: abierto
  // otra vez con la lista de antes, darlos por propios deshacía sin aviso lo que sí
  // había entrado. Sin ellos, la base no guarda encima y dice qué cambió.
  const [enDuda, setEnDuda] = useState<string[]>([])
  // De dónde partió quien escribe: lo que había al abrir y la etapa que agregó en un
  // envío sin respuesta y después quitó, que puede estar guardada.
  const partida: EtapaEscrita[] = [...alAbrir, ...agregadasYQuitadas(enDuda, [...alAbrir, ...seleccion])]
  const { alEnviar, enviando, error, resultado } = useEnvio(async (previo, datos) => {
    const salida = await definirEtapas(previo, datos)
    const rechazo = salida.ok ? null : lasEtapasCambiaron(salida.error)
    if (rechazo) alAnotar(rechazo, partida, seleccion)
    return salida
  }, (r) => alGuardar(r.mensaje ?? '', partida, seleccion), {
    corrige: corrigiendo,
    // Sin respuesta, lo enviado pudo entrar: si entró, lo que cambió no fue de otra
    // persona. Van todos con el siguiente envío, para que la base reconozca el suyo:
    // con dos seguidos sin respuesta, el que entró puede ser el primero.
    alQuedarEnDuda: () => setEnDuda((antes) => [...antes, JSON.stringify(seleccion.map((e) => {
      const era = vistas.find((v) => v.id === e.id)
      return { id: e.id, nombre: e.nombre.trim(), area_id: e.area, peso_pct: e.peso, inicio: era?.inicio ?? null, fin: era?.fin ?? null }
    }))]),
  })
  const aviso = useRef<HTMLDivElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  // Reenviar lo mismo daría lo mismo: queda ver cómo están ahora y repetir el
  // cambio. Los campos se traban, y lo escrito ya está en la nota que sale con la lista.
  const cambiaron = lasEtapasCambiaron(error)
  const router = useRouter()
  const [poniendoAlDia, ponerAlDia] = useTransition()
  const [preguntando, setPreguntando] = useState(false)
  const [noSePudo, setNoSePudo] = useState<SinPonerseAlDia | null>(null)
  /** Con un envío sin respuesta la lista puede ser la de antes: se pone al día, si se puede sin recargar. */
  function cancelar() {
    alCerrar()
    if (enDuda.length > 0) void sePuedePonerAlDia().then((si) => { if (si) refrescarSiEsDeLaPestana(router) })
  }
  async function verComoEstan() {
    setPreguntando(true)
    setNoSePudo(null)
    // Sin conexión o sin sesión, pedir la página la recarga entera y se lleva lo escrito.
    const porQueNo = await porQueNoSePoneAlDia()
    const sinRecargar = porQueNo === 'otro-despliegue' && (await volverACargar())
    if (porQueNo === 'otro-despliegue' && !sinRecargar) return
    setPreguntando(false)
    if (porQueNo) return setNoSePudo(porQueNo)
    ponerAlDia(() => {
      alPonerseAlDia()
      refrescarSiEsDeLaPestana(router)
    })
  }
  const [etapaActividad, setEtapaActividad] = useState('')
  const total = seleccion.reduce((suma, item) => suma + Number(item.peso || 0), 0)
  // Las de antes no se agregan aquí: sin ninguna, pedía «Agrega la primera» y no había con qué.
  const esLaUltimaDeAntes = deAntes && seleccion.length === 1
  const etapasDiseno = seleccion.filter((item) => areas.find((area) => area.id === item.area)?.codigo === 'DIS')
  const actividadExistente = actividadesPorVincular[0]
  const etapasDeActividad = seleccion.filter((item) => item.area === actividadExistente?.area_id)
  const etapaActividadElegida = etapaActividad || (etapasDeActividad.length === 1 ? etapasDeActividad[0].id : '')
  const areaActividad = areas.find((area) => area.id === actividadExistente?.area_id)?.nombre ?? 'Producción'
  const bloqueos = [
    seleccion.length === 0 ? 'Agrega al menos una etapa.' : null,
    total > 100 ? `Las etapas suman ${porcentajeCorto(total)}: baja alguna, no pueden pasar de ${porcentaje(100)}.` : null,
    conversion && etapasDiseno.length !== 1 ? 'Incluye exactamente una etapa de Diseño para vincular el plano existente.' : null,
    conversion && actividadesPorVincular.length !== 1 ? 'No se pudo identificar la actividad histórica; recarga la orden.' : null,
    conversion && actividadExistente && etapasDeActividad.length === 0
      ? `«${actividadExistente.nombre}» pertenece a ${areaActividad}. Agrega una etapa de esa área para conservarla.` : null,
    conversion && etapasDeActividad.length > 0 && !etapasDeActividad.some((item) => item.id === etapaActividadElegida)
      ? `Elige la etapa de ${areaActividad} para «${actividadExistente?.nombre}».` : null,
  ].filter((mensaje): mensaje is string => typeof mensaje === 'string')
  function mover(indice: number, cambio: number) {
    const copia = [...seleccion]
    const [item] = copia.splice(indice, 1)
    copia.splice(indice + cambio, 0, item)
    setSeleccion(copia)
  }
  return (
    <form onSubmit={alEnviar} className="max-w-5xl space-y-5">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="vistas" value={JSON.stringify(vistas)} />
      {enDuda.map((envio, i) => <input key={i} type="hidden" name="enviadas" value={envio} />)}
      {conversion && <input type="hidden" name="conversion" value="1" />}
      <div>
        <h3 ref={refTitulo} tabIndex={-1} className="scroll-mt-20 text-base font-semibold text-texto outline-none">{deAntes ? 'Corregir las etapas de antes' : corrigiendo ? 'Editar o agregar etapas' : 'Definir etapas de esta OT'}</h3>
        <p className="mt-1 text-sm text-texto-suave">
          {deAntes
            ? 'Cambia el nombre, el área o el peso de lo que quedó en la OT. Una etapa nueva va en el código interno; una con avance no se quita, y la que ya tiene actividades o materiales no cambia de área.'
            : corrigiendo
            ? 'Cambia el nombre, el área o el peso de cada etapa, o agrega otra. Se puede guardar por partes hasta llegar al 100 %; una etapa con avance no se quita, y la que ya tiene actividades o materiales no cambia de área.'
            : 'Crea cada etapa con su área responsable y su peso. Puedes guardar por partes: lo que falte para el 100 % queda por contemplar y se completa después. Administración añadirá las fechas.'}
        </p>
      </div>
      <fieldset disabled={enviando || cambiaron !== null} className="min-w-0 space-y-5">
      {seleccion.length === 0 && <div className="rounded-[var(--radius-base)] border border-dashed border-borde-fuerte bg-superficie px-4 py-6 text-center">
        <SinDatos compacto titulo="Aún no hay etapas" descripcion="Agrega la primera para organizar el trabajo de esta orden." />
      </div>}
      <div className="space-y-2">
        {seleccion.map((item, indice) => {
          const etiqueta = item.nombre.trim() || `Etapa ${indice + 1}`
          return <div key={item.id} className="rounded-[var(--radius-base)] border border-borde bg-superficie p-3">
            <input type="hidden" name="etapa_id" value={item.id} />
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-texto">Etapa {indice + 1}</span>
              <div className="flex items-center gap-1">
                <Boton type="button" variante="fantasma" tamano="sm" disabled={indice === 0} onClick={() => mover(indice, -1)} aria-label={`Subir ${etiqueta}`}>↑</Boton>
                <Boton type="button" variante="fantasma" tamano="sm" disabled={indice === seleccion.length - 1} onClick={() => mover(indice, 1)} aria-label={`Bajar ${etiqueta}`}>↓</Boton>
                <Boton type="button" variante="fantasma" tamano="sm" disabled={item.avance > 0 || item.iniciada || esLaUltimaDeAntes}
                  onClick={() => setSeleccion((actual) => actual.filter((fila) => fila.id !== item.id))}
                  aria-label={`Quitar ${etiqueta}`}
                  title={item.avance > 0 || item.iniciada ? 'La etapa ya tiene avance' : esLaUltimaDeAntes ? 'Es la última: aquí no se agregan etapas nuevas' : undefined}>Quitar</Boton>
              </div>
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(12rem,1fr)_8rem] lg:items-end">
              <Campo etiqueta="Nombre" htmlFor={`nombre-${item.id}`} requerido>
                <Entrada id={`nombre-${item.id}`} name={`nombre_${item.id}`} value={item.nombre} minLength={2} maxLength={120} required
                  onChange={(e) => setSeleccion((actual) => actual.map((fila) => fila.id === item.id ? { ...fila, nombre: e.target.value } : fila))} />
              </Campo>
              <Campo etiqueta="Área responsable" htmlFor={`area-${item.id}`} requerido>
                <Seleccion id={`area-${item.id}`} name={`area_${item.id}`} required value={item.area} onChange={(e) => setSeleccion((actual) => actual.map((fila) => fila.id === item.id ? { ...fila, area: e.target.value } : fila))}>
                  <option value="">Elige el área</option>
                  {areas.map((area) => <option key={area.id} value={area.id}>{area.nombre}</option>)}
                </Seleccion>
              </Campo>
              <Campo etiqueta="Peso (%)" htmlFor={`peso-${item.id}`} requerido>
                <Entrada id={`peso-${item.id}`} name={`peso_${item.id}`} type="number" min={1} max={100} step={1} required value={item.peso || ''} onChange={(e) => setSeleccion((actual) => actual.map((fila) => fila.id === item.id ? { ...fila, peso: Number(e.target.value) } : fila))} className="tabular text-right" />
              </Campo>
            </div>
          </div>
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!deAntes && <Boton type="button" variante={seleccion.length === 0 ? 'primario' : 'secundario'} tamano="sm" onClick={() => {
          alEmpezar()
          setSeleccion((actual) => [...actual, { id: crypto.randomUUID(), nombre: '', area: '', peso: 0, avance: 0, iniciada: false }])
        }}>+ Agregar etapa</Boton>}
        {seleccion.length > 0 && !deAntes && <p className={`text-sm font-medium tabular ${total === 100 ? 'text-exito' : total > 100 ? 'text-peligro' : 'text-texto-suave'}`} role="status">
          Contemplado: {porcentajeCorto(total)}{total < 100 ? ` · falta contemplar ${porcentajeCorto(100 - total)}` : total === 100 ? ' · completo' : ''}
        </p>}
      </div>
      {conversion && seleccion.length > 0 && actividadesPorVincular.map((actividad) => (
        <Campo key={actividad.id} etiqueta={`Actividad existente: ${actividad.nombre}`} htmlFor="etapa-actividad" requerido>
          <Seleccion id="etapa-actividad" name="etapa_actividad" required value={etapaActividadElegida}
            onChange={(e) => setEtapaActividad(e.target.value)}>
            <option value="">Elige la etapa de su área</option>
            {seleccion.filter((item) => item.area === actividad.area_id).map((item) => (
              <option key={item.id} value={item.id}>{item.nombre || 'Etapa sin nombre'}</option>
            ))}
          </Seleccion>
        </Campo>
      ))}
      {conversion && <p className="text-xs text-texto-suave">El plano y la actividad históricos se conservarán y quedarán vinculados a las etapas que elijas.</p>}
      </fieldset>
      {bloqueos.length > 0 && <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto" role="status">
        <p className="font-medium">Para guardar falta:</p>
        <ul className="mt-1 list-inside list-disc space-y-1">{bloqueos.map((bloqueo) => <li key={bloqueo}>{bloqueo}</li>)}</ul>
      </div>}
      {error && (
        <div ref={aviso} role="alert" tabIndex={-1} className="scroll-mt-20 scroll-mb-24 space-y-2 text-sm text-peligro outline-none">
          <p>{cambiaron ? cambiaron.que : error}</p>
          {cambiaron && cambiaron.cambios.length > 0 && <Lineas lineas={cambiaron.cambios} />}
          {cambiaron && <p>{loQueHabiasPuesto(partida, seleccion).length > 0
            ? 'Mira cómo están ahora: lo que te falte repetir queda anotado encima de la lista.'
            : 'Mira cómo están ahora.'}</p>}
        </div>
      )}
      {/* Lo anuncia la región de la tarjeta, que sigue al cerrarse el formulario. */}
      {resultado?.ok && <p className="text-sm text-exito">{resultado.mensaje}</p>}
      <div className="flex flex-wrap gap-2">
        {cambiaron ? (
          <Boton type="button" tamano="sm" ocupado={preguntando || poniendoAlDia} onClick={() => void verComoEstan()}>
            Ver cómo están ahora
          </Boton>
        ) : (
          <>
            <Boton type="submit" tamano="sm" cargando={enviando}
              disabled={bloqueos.length > 0}>
              Guardar etapas
            </Boton>
            {corrigiendo && (
              <Boton type="button" variante="fantasma" tamano="sm" onClick={cancelar} disabled={enviando}>
                Cancelar
              </Boton>
            )}
          </>
        )}
      </div>
      {/* Debajo del botón: encima lo empujaba tras la barra del teléfono. */}
      {noSePudo && <p ref={traerALaVista} role="alert" className="scroll-mb-24 text-sm text-peligro">{NO_SE_PUDO_VER[noSePudo]}</p>}
    </form>
  )
}

function FormularioProgramacion({ ordenId, etapa, alCambiarEnvio, alTerminar }: {
  ordenId: string
  etapa: Etapa
  alCambiarEnvio: (enviando: boolean) => void
  alTerminar: () => void
}) {
  // Corrige las fechas que la fila muestra: se cierra con la fila ya al día (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(programarEtapa, alTerminar, {
    documento: etapa.etapa_id ?? undefined,
    corrige: true,
  })
  useEffect(() => {
    if (!enviando) return
    alCambiarEnvio(true)
    return () => alCambiarEnvio(false)
  }, [enviando, alCambiarEnvio])
  return (
    <form onSubmit={alEnviar} className="mt-3 grid min-w-0 gap-3 border-t border-borde pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="etapa_id" value={etapa.etapa_id ?? ''} />
      <Campo etiqueta="Inicio programado" htmlFor={`inicio-${etapa.etapa_id}`} className="min-w-0">
        <Entrada id={`inicio-${etapa.etapa_id}`} name="inicio" type="date" className="min-w-0 max-w-full"
          defaultValue={etapa.fecha_inicio_programada ?? ''} required />
      </Campo>
      <Campo etiqueta="Fin programado" htmlFor={`fin-${etapa.etapa_id}`} className="min-w-0">
        <Entrada id={`fin-${etapa.etapa_id}`} name="fin" type="date" className="min-w-0 max-w-full"
          defaultValue={etapa.fecha_fin_programada ?? ''} required />
      </Campo>
      {error && <p role="alert" className="text-sm text-peligro sm:col-span-3">{error}</p>}
      <div className="flex items-end justify-end gap-2">
        <Boton type="button" variante="fantasma" tamano="sm" disabled={enviando} onClick={alTerminar}>Cancelar</Boton>
        <Boton type="submit" tamano="sm" cargando={enviando}>Guardar fechas</Boton>
      </div>
    </form>
  )
}
