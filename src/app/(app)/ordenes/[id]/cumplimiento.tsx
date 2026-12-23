'use client'

import { Check, MessageSquareWarning, Minus, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { TD, TH, TR, Tabla, TablaCabecera, SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { ResultadoAccion } from '@/lib/acciones'
import type {
  PiezaCumplimiento,
  PlanoCumplimiento,
  ResumenCumplimiento,
} from '@/lib/datos/cumplimiento'
import { cantidad as fmtCantidad, fecha, hoyLima, numero, porcentaje, porcentajeCorto } from '@/lib/format'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'
import { CargarVersion, PdfPorArea, Version, type Catalogos, type VersionEnPantalla } from './planos/panel-planos'

import {
  agregarPlano,
  editarPieza,
  editarPlano,
  entregarPlano,
  entregarPlanosPendientes,
  marcarPiezasDelPlano,
  quitarPieza,
  quitarPlano,
  repartirPesoDePlanos,
  reportarMaestranza,
  reportarProduccion,
} from './acciones-cumplimiento'


/**
 * Manejador propio en lugar de useActionState: el formulario se cierra solo
 * cuando el guardado fue correcto, y el error se queda a la vista si no.
 */

function Error_({ texto }: { texto: string | null }) {
  if (!texto) return null
  return (
    <p role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
      {texto}
    </p>
  )
}

/** Un visto de la hoja: ✓ verde o un guion tenue. Con nombre para el lector de pantalla. */
function Visto({ si, etiqueta }: { si: boolean | null | undefined; etiqueta: string }) {
  return si ? (
    <Check role="img" aria-label={etiqueta} className="mx-auto size-4 text-exito" />
  ) : (
    <Minus role="img" aria-label={`Sin ${etiqueta.toLowerCase()}`} className="mx-auto size-4 text-texto-tenue" />
  )
}

function Fecha({ valor }: { valor: string | null | undefined }) {
  return <span className={cn('tabular whitespace-nowrap', !valor && 'text-texto-tenue')}>{valor ? fecha(valor) : '—'}</span>
}

/**
 * La hoja MW-FOR-ING-8 «Cumplimiento de tiempos – áreas» de una orden.
 *
 * Diseño arma la lista —un plano por grupo de piezas, con su peso—; Maestranza
 * y Producción marcan fechas y vistos pieza por pieza; el porcentaje lo calcula
 * la base y acá solo se pinta. Cada mano ve únicamente los botones de lo que
 * puede escribir, porque la base va a exigirle exactamente ese permiso.
 */
export function Cumplimiento({
  ordenId,
  etapas,
  resumen,
  planos,
  versiones,
  catalogos,
  planoSeleccionado,
  puedeDisenar,
  puedeSubirPdf = false,
  areaPropia = null,
  ordenViva,
  motivoInactiva,
  codigoInterno = null,
  enlaceDelCodigo = null,
}: {
  ordenId: string
  etapas: { id: string; nombre: string }[]
  resumen: ResumenCumplimiento | null
  planos: PlanoCumplimiento[]
  versiones: VersionEnPantalla[]
  catalogos: Catalogos
  planoSeleccionado?: string
  /** `diseno.planos`: arma planos y piezas, y entrega el plano. */
  puedeDisenar: boolean
  puedeSubirPdf?: boolean
  /**
   * De qué mano es quien mira, si es de una sola: el supervisor de Maestranza
   * ve solo sus botones y su marca rápida; el jefe (cualquier área), los dos.
   */
  areaPropia?: ManoDelTaller | null
  /** La orden acepta planos: aprobada y no entregada ni anulada. */
  ordenViva: boolean
  /** Por qué no los acepta: en borrador falta la aprobación, cerrada ya no hay qué repartir. */
  motivoInactiva?: string | null
  /** El código interno del que sale el avance de la cabecera, cuando la unidad trabaja por código. */
  codigoInterno?: string | null
  /** Adónde abre sus planos quien mira, según su permiso; null si no abre ninguna pantalla del código. */
  enlaceDelCodigo?: string | null
}) {
  // Con código y sin planos propios, los planos están en el código: la hoja no
  // pinta las cifras de la OT en cero ni ofrece cargar planos aquí, que
  // contradecían la cabecera y empujaban a Diseño a crearlos en la OT
  // (auditoría del 27/10/2026). El avance ya lo dice la cabecera.
  const porCodigo = Boolean(codigoInterno) && planos.length === 0
  const pesoTotal = Number(resumen?.peso_total ?? 0)
  const faltaPeso = Math.round((100 - pesoTotal) * 100) / 100
  const sinEntregar = planos.filter((p) => !p.fecha_entrega).length
  // El número que sigue: el mayor de los que ya son número, más uno.
  // El código lo pone Diseño («1», «2A», «MTZ-01»…). Solo se propone el que
  // sigue cuando todos los anteriores son números; si no, no se adivina.
  const codigos = planos.map((p) => p.numero_plano ?? '')
  const numeroPropuesto = codigos.every((c) => /^\d+$/.test(c))
    ? String(Math.max(0, ...codigos.map((c) => Number.parseInt(c, 10))) + 1)
    : ''
  const colaboradores = new Set(catalogos.equipoNominal.filter(p => p.funcion === 'COLABORADOR').map(p => p.id))
  const planosDeColaboradores = new Set(catalogos.planos.filter(p =>
    p.integrante_diseno_id && colaboradores.has(p.integrante_diseno_id)).map(p => p.id))
  // Lo que contestó el último plano agregado o quitado (la tarjeta del quitado ya no
  // está para decirlo). Uno a la vez, y se va al empezar otra cosa en la hoja: el verde
  // de antes junto al rechazo de otro plano se leía como si fuera de ese.
  const [dicho, setDicho] = useState<{ agregado?: string; quitado?: string } | null>(null)
  const alEmpezar = () => setDicho(null)

  return (
    <div className="space-y-4">
      {!porCodigo && <Tarjeta>
        <TarjetaCabecera
          titulo={planos.some(p => p.lista.length > 0) ? 'Planos y avance histórico de piezas' : 'Planos de la OT'}
          ayuda={planos.some(p => p.lista.length > 0) ? 'Diseño repartió los planos con su peso. Las piezas históricas se muestran para consulta.' : 'Diseño agrega los planos y los vincula con su etapa. Los materiales se definen en la pestaña Materiales.'}
        />
        <TarjetaCuerpo>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Cifra titulo="Avance de la unidad">
              <Progreso valor={resumen?.avance_pct} mostrarValor />
              <span className="text-xs text-texto-suave">Ponderado por el peso de cada plano</span>
            </Cifra>
            <Cifra titulo="Planos entregados">
              <span className="tabular text-lg font-semibold text-texto">
                {resumen?.planos_entregados ?? 0}
                <span className="text-sm font-normal text-texto-suave"> / {resumen?.planos ?? 0}</span>
              </span>
              <span className="text-xs text-texto-suave">
                {resumen?.ultimo_plano ? `Último el ${fecha(resumen.ultimo_plano)}` : 'Diseño todavía no entregó ninguno'}
              </span>
            </Cifra>
            {planos.some(p => p.lista.length > 0) && <Cifra titulo="Piezas armadas">
              <span className="tabular text-lg font-semibold text-texto">
                {resumen?.piezas_armadas ?? 0}
                <span className="text-sm font-normal text-texto-suave"> / {resumen?.piezas ?? 0}</span>
              </span>
              <span className="text-xs text-texto-suave">
                {resumen?.piezas_entregadas ?? 0} entregadas por Maestranza
              </span>
            </Cifra>}
            <Cifra titulo="Peso repartido">
              <span className={cn('tabular text-lg font-semibold', pesoTotal === 100 ? 'text-texto' : 'text-aviso')}>
                {porcentaje(pesoTotal, 0)}
              </span>
              <span className="text-xs text-texto-suave">
                {pesoTotal === 100
                  ? 'Los planos suman 100'
                  : pesoTotal > 100
                    ? 'Los planos pasan de 100'
                    : planos.length === 0
                      ? 'Sin planos todavía'
                      : `Faltan ${numero(faltaPeso, 0)} puntos por repartir`}
              </span>
            </Cifra>
          </div>
        </TarjetaCuerpo>
      </Tarjeta>}

      {!ordenViva && !porCodigo && (
        <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-xs text-texto-suave">
          {motivoInactiva ?? 'La orden no está en curso'}: la hoja se consulta, pero mientras no se reparten planos.
        </p>
      )}

      {puedeSubirPdf && ordenViva && !porCodigo && <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-sm text-texto-suave">
        {planosDeColaboradores.size === 0
          ? 'Diseño debe registrar tu nombre en «Personas que elaboran los planos» y asignarte a un plano. Después podrás adjuntar el PDF para aprobación de Jefatura de Diseño.'
          : 'Adjunta el PDF en tu plano asignado. Jefatura de Diseño lo aprobará antes de enviarlo al área.'}
      </p>}

      {puedeDisenar && ordenViva && !porCodigo && planos.length > 1 && (pesoTotal !== 100 || sinEntregar > 1) && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {pesoTotal !== 100 && <RepartirPeso ordenId={ordenId} cuantos={planos.length} alEmpezar={alEmpezar} />}
          {sinEntregar > 1 && <EntregarPendientes ordenId={ordenId} cuantos={sinEntregar} alEmpezar={alEmpezar} />}
        </div>
      )}

      {puedeDisenar && ordenViva && !porCodigo && (
        <NuevoPlano ordenId={ordenId} etapas={etapas} equipo={catalogos.equipoNominal}
          pesoLibre={Math.max(0, faltaPeso)} numeroPropuesto={numeroPropuesto}
          aviso={dicho?.agregado} alEmpezar={alEmpezar} alAgregar={(agregado) => setDicho({ agregado })} />
      )}

      {dicho?.quitado && <AvisoEnfocado key={dicho.quitado} sinQuitarloAQuienEscribe>{dicho.quitado}</AvisoEnfocado>}

      {porCodigo && codigoInterno ? (
        <Tarjeta>
          <TarjetaCuerpo>
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-texto">Los planos de esta unidad están en su código interno</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-texto-suave">
                Diseño los carga por código, cada uno con su parte de la unidad; el avance de arriba sale de ahí.
              </p>
              {/* El enlace lo elige la página por el permiso de quien mira: a /diseno/codigo Gerencia y el colaborador llegaban a «No tienes acceso». */}
              {enlaceDelCodigo && (
                <Link href={enlaceDelCodigo} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0">
                  Abrir los planos de {codigoInterno}
                </Link>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>
      ) : planos.length === 0 ? (
        <Tarjeta>
          <TarjetaCuerpo>
            <SinDatos
              enTabla={false}
              titulo="Esta orden todavía no tiene planos"
              descripcion="Diseño agrega cada plano con su etapa y peso. Los materiales se definen en la pestaña Materiales."
            />
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        planos.map((plano) => (
          <TarjetaPlano
            key={plano.plano_id}
            ordenId={ordenId}
            etapas={etapas}
            plano={plano}
            versiones={versiones.filter(v => v.plano_id === plano.plano_id)}
            catalogos={catalogos}
            seleccionado={planoSeleccionado === plano.plano_id}
            puedeDisenar={puedeDisenar && ordenViva}
            puedeSubirPdf={puedeSubirPdf && ordenViva && planosDeColaboradores.has(plano.plano_id ?? '')}
            areaPropia={areaPropia}
            alEmpezar={alEmpezar}
            alQuitar={(quitado) => setDicho({ quitado })}
          />
        ))
      )}

      {versiones.length === 200 && <p className="text-sm text-aviso">Se muestran las 200 revisiones más recientes de esta orden.</p>}

      {planos.some(p => p.lista.length > 0) && <p className="text-xs text-texto-suave">
        Cómo avanza una pieza: habilitada 25 % · entregada por Maestranza 50 % · recibida por
        Producción 75 % · armada 100 %. Un ensamble: empezado 50 % · armado 100 %.
      </p>}
    </div>
  )
}

function Cifra({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold tracking-wide text-texto-suave uppercase">{titulo}</span>
      {children}
    </div>
  )
}

// ================================================================= los planos

/** Repartir el 100 % en partes iguales entre los planos; pregunta antes porque pisa los pesos puestos. */
function RepartirPeso({ ordenId, cuantos, alEmpezar }: { ordenId: string; cuantos: number; alEmpezar: () => void }) {
  const [confirmando, setConfirmando] = useState(false)
  // Manda solo la orden, como «Dar por entregados»: sin decir cuál es, el envío
  // de uno se llevaba la línea de arriba del otro.
  const { alEnviar, enviando, error, limpiar } = useEnvio(repartirPesoDePlanos, () => setConfirmando(false), { documento: `repartir-peso:${ordenId}` })

  if (!confirmando) {
    return (
      <Boton
        variante="contorno"
        tamano="sm"
        onClick={() => {
          limpiar()
          alEmpezar()
          setConfirmando(true)
        }}
      >
        Repartir el peso en partes iguales
      </Boton>
    )
  }
  return (
    <form onSubmit={alEnviar} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-base)] bg-aviso-suave px-2 py-1">
      <input type="hidden" name="orden_id" value={ordenId} />
      <span className="text-xs text-texto">
        ¿Poner {porcentajeCorto(Math.floor((100 / cuantos) * 100) / 100)} a cada uno de los {cuantos} planos? Se pierden los pesos de ahora.
      </span>
      <Boton type="submit" tamano="sm" cargando={enviando}>
        Sí, repartir
      </Boton>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setConfirmando(false)}>
        No
      </Boton>
      {error && <Error_ texto={error} />}
    </form>
  )
}

/** Entregar de una vez todos los planos que faltan, con la misma fecha. */
function EntregarPendientes({ ordenId, cuantos, alEmpezar }: { ordenId: string; cuantos: number; alEmpezar: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const { alEnviar, enviando, error, limpiar } = useEnvio(entregarPlanosPendientes, () => setAbierto(false), { documento: `entregar-pendientes:${ordenId}` })

  if (!abierto) {
    return (
      <Boton
        variante="secundario"
        tamano="sm"
        onClick={() => {
          limpiar()
          alEmpezar()
          setAbierto(true)
        }}
      >
        Entregar los {cuantos} planos que faltan
      </Boton>
    )
  }
  return (
    <form onSubmit={alEnviar} className="flex flex-wrap items-end gap-2 rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2">
      <input type="hidden" name="orden_id" value={ordenId} />
      <p className="text-sm text-texto">Los {cuantos} planos se marcarán como entregados hoy.</p>
      <Boton type="submit" tamano="sm" cargando={enviando}>
        Dar por entregados
      </Boton>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierto(false)}>
        Cancelar
      </Boton>
      {error && (
        <div className="basis-full">
          <Error_ texto={error} />
        </div>
      )}
    </form>
  )
}

function NuevoPlano({
  ordenId,
  etapas,
  equipo,
  pesoLibre,
  numeroPropuesto,
  aviso,
  alEmpezar,
  alAgregar,
}: {
  ordenId: string
  etapas: { id: string; nombre: string }[]
  equipo: Catalogos['equipoNominal']
  pesoLibre: number
  /** El número que sigue al último plano, para no tener que mirarlo. */
  numeroPropuesto: string
  /** «Plano 4 agregado.», mientras no se empiece otra cosa. */
  aviso?: string
  alEmpezar: () => void
  alAgregar: (texto: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(agregarPlano, (r) => {
    setAbierto(false)
    alAgregar(r.mensaje ?? 'Plano agregado.')
  })

  if (!abierto) {
    if (etapas.length === 0) return (
      <p className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto-suave">
        Para crear un plano debe existir al menos una etapa de la OT. Diseño puede vincular el plano a la etapa que lo utilizará; revisa <Link href={`/ordenes/${ordenId}?vista=etapas`} className="font-medium text-acento underline">Etapas de la OT</Link>.
      </p>
    )
    if (equipo.length === 0) return <p className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto-suave">
      Anota primero al responsable y a los colaboradores en <a href="#equipo-diseno" onClick={() => { const seccion = document.getElementById('equipo-diseno'); if (seccion instanceof HTMLDetailsElement) seccion.open = true }} className="font-medium text-acento underline">«Personas que elaboran los planos»</a>, al final de esta página.
    </p>
    return (
      <div className="flex flex-wrap items-center justify-end gap-3">
        {aviso && (
          <span role="status" className="text-xs font-medium text-exito">
            {aviso}
          </span>
        )}
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={() => {
            alEmpezar()
            setAbierto(true)
          }}
        >
          <Plus aria-hidden className="size-4" />
          Nuevo plano
        </Boton>
      </div>
    )
  }

  return (
    <Tarjeta className="border-acento">
      <TarjetaCabecera
        titulo="Nuevo plano"
        ayuda="Diseño crea el plano y elige la etapa de la OT que lo utilizará. Los materiales se definen en su pestaña."
      />
      <TarjetaCuerpo>
        <form onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-6">
          <input type="hidden" name="orden_id" value={ordenId} />
          <Campo etiqueta="Código" htmlFor="np-numero">
            <Entrada id="np-numero" name="numero_plano" required autoFocus maxLength={40} defaultValue={numeroPropuesto} />
          </Campo>
          <Campo etiqueta="Nombre" htmlFor="np-nombre" className="sm:col-span-2">
            <Entrada id="np-nombre" name="nombre" required placeholder="HABILITADO · ESTRUCTURA CAJÓN" />
          </Campo>
          <Campo etiqueta="Etapa de la OT" htmlFor="np-etapa" className="sm:col-span-2" requerido>
            <Seleccion id="np-etapa" name="etapa_id" required defaultValue="">
              <option value="" disabled>Elige la etapa</option>
              {etapas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Elaboró el plano" htmlFor="np-autor" className="sm:col-span-3" requerido>
            <Seleccion id="np-autor" name="integrante_id" required defaultValue="">
              <option value="" disabled>Elige una persona del equipo</option>
              {equipo.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
            </Seleccion>
          </Campo>
          {etapas.length === 0 && (
            <p role="alert" className="text-xs text-aviso sm:col-span-6">
              Primero agrega una etapa en la pestaña Etapas de la OT.
            </p>
          )}
          <Campo etiqueta="Peso %" htmlFor="np-peso" ayuda={`Quedan ${numero(pesoLibre, 0)} por repartir`}>
            <Entrada
              id="np-peso"
              name="peso_pct"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.5"
              defaultValue={pesoLibre > 0 ? Math.min(pesoLibre, 100) : 0}
              className="tabular"
            />
          </Campo>
          <label className="flex items-center gap-2 text-sm text-texto sm:col-span-2">
            <input type="checkbox" name="entregar_hoy" className="size-4 accent-acento" />
            Marcar entregado hoy
          </label>
          <Campo etiqueta="Observación" htmlFor="np-obs" className="sm:col-span-6">
            <Entrada id="np-obs" name="observacion" placeholder="Opcional" />
          </Campo>
          {error && (
            <div className="sm:col-span-6">
              <Error_ texto={error} />
            </div>
          )}
          <div className="flex justify-end gap-2 sm:col-span-6">
            <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="sm" cargando={enviando} disabled={etapas.length === 0}>
              Agregar el plano
            </Boton>
          </div>
        </form>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function TarjetaPlano({
  ordenId,
  etapas,
  plano,
  versiones,
  catalogos,
  seleccionado,
  puedeDisenar,
  puedeSubirPdf,
  areaPropia,
  alEmpezar,
  alQuitar,
}: {
  ordenId: string
  etapas: { id: string; nombre: string }[]
  plano: PlanoCumplimiento
  versiones: VersionEnPantalla[]
  catalogos: Catalogos
  seleccionado: boolean
  puedeDisenar: boolean
  puedeSubirPdf: boolean
  areaPropia: ManoDelTaller | null
  /** Se toca un botón de la tarjeta: lo que la hoja decía del plano anterior se va. */
  alEmpezar: () => void
  /** El plano se quitó: lo dice la hoja, que se queda. */
  alQuitar: (texto: string) => void
}) {
  const [modo, setModo] = useState<'ver' | 'editar' | 'entregar' | 'quitar'>('ver')
  const [mostrarPdf, setMostrarPdf] = useState(seleccionado || puedeSubirPdf)
  const [historial, setHistorial] = useState(false)
  const entregado = Boolean(plano.fecha_entrega)
  const planoId = plano.plano_id ?? ''
  const lapiz = useRef<HTMLButtonElement>(null)
  const tacho = useRef<HTMLButtonElement>(null)
  /** El botón que abrió lo que se está cerrando. */
  const volverA = useRef<typeof lapiz | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [dicho, setDicho] = useState('')
  // Lo que ya se sabe que la base no deja quitar se dice sin preguntar.
  const noSeQuita = versiones.length > 0
    ? 'Este plano ya tiene PDF y no se quita. Una corrección se adjunta como nueva versión del mismo plano.'
    : plano.lista.length > 0 ? 'Este plano tiene piezas registradas y no se quita.' : null

  // La corrección guardada se cierra con la tarjeta ya corregida: `useEnvio`
  // corre su `alTerminar` en la transición que pone la página al día (`corrige`). Al
  // cerrarse, el lector oye que se guardó, y el cursor, que se quedaba en la
  // página, vuelve al lápiz. Solo si quedó sin lugar: a quien ya escribía en
  // otro plano mientras este se guardaba, el salto le cortaba lo escrito, le
  // movía la página y cada espacio abría y cerraba este formulario (D1 de diseño,
  // quincuagésima segunda pasada).
  function alCerrarLaCorreccion(mensaje?: string) {
    volverA.current = lapiz
    setModo('ver')
    if (mensaje) setDicho(mensaje)
  }
  // Lo mismo al decidir que el plano no se quita: el cursor vuelve al tacho.
  function alNoQuitar() {
    volverA.current = tacho
    setModo('ver')
  }
  useEffect(() => {
    if (modo !== 'ver' || !volverA.current) return
    const boton = volverA.current.current
    volverA.current = null
    const activo = document.activeElement
    if (activo && activo !== document.body) return
    boton?.focus()
  }, [modo])

  return (
    <Tarjeta id={`plano-${planoId}`}>
      <TarjetaCabecera
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-superficie-2 px-1.5 text-xs font-semibold text-texto-suave">
              Plano {plano.numero_plano}
            </span>
            {plano.nombre}
            <Insignia tono="neutro">{porcentaje(plano.peso_pct, 0)}</Insignia>
            {plano.etapa_id && <span className="text-xs text-texto-suave">Etapa: {etapas.find(e => e.id === plano.etapa_id)?.nombre ?? 'Sin nombre'}</span>}
            {entregado ? (
              <span className="text-xs text-exito">Entregado el {fecha(plano.fecha_entrega)}</span>
            ) : (
              <span className="text-xs text-aviso">Diseño no lo ha entregado</span>
            )}
          </span>
        }
        descripcion={
          <span className="flex flex-wrap items-center gap-x-3">
            {plano.lista.length > 0 && <span>
              {plano.piezas ?? 0} pieza{plano.piezas === 1 ? '' : 's'} · {plano.piezas_entregadas ?? 0} entregadas ·{' '}
              {plano.piezas_armadas ?? 0} armadas
            </span>}
            {plano.observacion && <span className="text-texto-suave">{plano.observacion}</span>}
          </span>
        }
        acciones={
          // En el teléfono las acciones pasan a otra línea: en una sola, «Editar»
          // y «Quitar» quedaban 100 px fuera de la pantalla.
          <div className="flex flex-wrap items-center gap-2">
            <Boton variante="secundario" tamano="sm" aria-expanded={mostrarPdf} onClick={() => setMostrarPdf(!mostrarPdf)}>
              PDF y revisiones ({versiones.length})
            </Boton>
            <div className="w-32">
              <Progreso valor={plano.avance_pct} mostrarValor alto="sm" />
            </div>
            {puedeDisenar && (
              <>
                {!entregado && (
                  <Boton variante="secundario" tamano="sm" disabled={guardando} onClick={() => { alEmpezar(); setModo(modo === 'entregar' ? 'ver' : 'entregar') }}>
                    Entregar
                  </Boton>
                )}
                <Boton
                  ref={lapiz}
                  variante="fantasma"
                  tamano="icono"
                  aria-label="Editar el plano"
                  ocupado={guardando}
                  onClick={() => {
                    // Lo dicho de la corrección anterior se va al abrir otra: si no, la
                    // siguiente vuelve con el mismo texto y el lector no la anuncia.
                    setDicho('')
                    alEmpezar()
                    setModo(modo === 'editar' ? 'ver' : 'editar')
                  }}
                >
                  <Pencil aria-hidden className="size-4" />
                </Boton>
                <Boton
                  ref={tacho}
                  variante="fantasma"
                  tamano="icono"
                  aria-label="Quitar el plano"
                  aria-expanded={modo === 'quitar'}
                  disabled={guardando}
                  onClick={() => { alEmpezar(); setModo(modo === 'quitar' ? 'ver' : 'quitar') }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Boton>
              </>
            )}
          </div>
        }
      />

      <TarjetaCuerpo className="border-b border-borde py-2.5">
        <PdfPorArea versiones={versiones} areas={catalogos.areas} />
        {versiones.length === 0 && catalogos.areas.length === 0 && <p className="text-xs text-texto-suave">Este plano aún no tiene PDF.</p>}
      </TarjetaCuerpo>

      {modo === 'entregar' && (
        <FormularioEntrega ordenId={ordenId} planoId={planoId} alTerminar={() => setModo('ver')} />
      )}
      {modo === 'editar' && (
        <FormularioPlano ordenId={ordenId} plano={plano} etapas={etapas} alCambiarEnvio={setGuardando} alTerminar={alCerrarLaCorreccion} />
      )}
      <p role="status" className="sr-only">{dicho}</p>
      {modo === 'quitar' && noSeQuita && (
        <div className="flex flex-wrap items-center gap-3 border-t border-borde bg-superficie-2 px-4 py-3">
          <AvisoEnfocado aviso className="min-w-0 flex-1">{noSeQuita}</AvisoEnfocado>
          <Boton type="button" variante="fantasma" tamano="sm" onClick={alNoQuitar}>
            Cerrar
          </Boton>
        </div>
      )}
      {modo === 'quitar' && !noSeQuita && (
        <ConfirmarQuitar
          accion={quitarPlano}
          id={planoId}
          ordenId={ordenId}
          texto={`¿Quitar el plano ${plano.numero_plano}? Sus materiales se quedan en la lista de la OT, sin plano. Si uno ya está en un requerimiento, el plano no se podrá quitar.`}
          alTerminar={() => setModo('ver')}
          alCancelar={alNoQuitar}
          alQuitar={alQuitar}
        />
      )}

      {mostrarPdf && <TarjetaCuerpo className="space-y-4 border-t border-borde">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-texto-suave">Cada área revisa su PDF. Una corrección se adjunta como nueva versión del mismo plano.</p>
          {versiones.length > 0 && <Boton variante="fantasma" tamano="sm" aria-pressed={historial} onClick={() => setHistorial(!historial)}>
            {historial ? 'Ocultar anteriores' : 'Ver versiones anteriores'}
          </Boton>}
        </div>
        {(puedeDisenar || puedeSubirPdf) && <CargarVersion catalogos={catalogos} ordenId={ordenId} planoId={planoId} />}
        {versiones.filter(v => historial || v.vigente || v.estado === 'POR_REVISAR' || v.estado === 'OBSERVADO').map(v =>
          <Version key={v.id} version={v} ordenId={ordenId} />)}
        {versiones.length === 0 && <p className="text-sm text-texto-suave">Este plano aún no tiene PDF. Diseño puede adjuntarlo aquí.</p>}
      </TarjetaCuerpo>}

      {plano.lista.length > 0 && <TarjetaCuerpo className="p-0">
        <TablaPiezas
          ordenId={ordenId}
          piezas={plano.lista}
          planoEntregado={entregado}
          puedeDisenar={false}
          puedeReportar={false}
          areaPropia={areaPropia}
          observar={null}
        />
      </TarjetaCuerpo>}
    </Tarjeta>
  )
}

function FormularioEntrega({
  ordenId,
  planoId,
  alTerminar,
}: {
  ordenId: string
  planoId: string
  alTerminar: () => void
}) {
  const { alEnviar, enviando, error } = useEnvio(entregarPlano, alTerminar, { documento: planoId })

  return (
    <form onSubmit={alEnviar} className="flex flex-wrap items-end gap-3 border-t border-borde bg-superficie-2 px-4 py-3">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="plano_id" value={planoId} />
      <p className="text-sm text-texto">Se registrará la entrega de hoy. Desde entonces Maestranza podrá empezar a habilitar.</p>
      <Boton type="submit" tamano="sm" cargando={enviando}>
        Dar por entregado
      </Boton>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={alTerminar}>
        Cancelar
      </Boton>
      {error && (
        <div className="basis-full">
          <Error_ texto={error} />
        </div>
      )}
    </form>
  )
}

function FormularioPlano({
  ordenId,
  plano,
  etapas,
  alCambiarEnvio,
  alTerminar,
}: {
  ordenId: string
  plano: PlanoCumplimiento
  etapas: { id: string; nombre: string }[]
  alCambiarEnvio: (enviando: boolean) => void
  alTerminar: (mensaje?: string) => void
}) {
  const { alEnviar, enviando, error } = useEnvio(editarPlano, (resultado) => alTerminar(resultado.mensaje ?? 'Plano actualizado.'), {
    documento: plano.plano_id ?? undefined,
    corrige: true,
  })
  // Mientras se guarda, la corrección no se cierra: el lápiz de la tarjeta gira
  // y «Cancelar», «Entregar» y «Quitar» se apagan. Cerrarla en vuelo y volver a
  // abrirla también traía lo de antes.
  useEffect(() => {
    alCambiarEnvio(enviando)
    return () => alCambiarEnvio(false)
  }, [enviando, alCambiarEnvio])
  const id = plano.plano_id ?? ''

  return (
    <form onSubmit={alEnviar} className="grid gap-3 border-t border-borde bg-superficie-2 px-4 py-3 sm:grid-cols-6">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="plano_id" value={id} />
      <Campo etiqueta="Código" htmlFor={`ep-numero-${id}`}>
        <Entrada id={`ep-numero-${id}`} name="numero_plano" required maxLength={40} defaultValue={plano.numero_plano ?? ''} />
      </Campo>
      <Campo etiqueta="Nombre" htmlFor={`ep-nombre-${id}`} className="sm:col-span-2">
        <Entrada id={`ep-nombre-${id}`} name="nombre" required defaultValue={plano.nombre ?? ''} />
      </Campo>
      <Campo etiqueta="Etapa de la OT" htmlFor={`ep-etapa-${id}`} className="sm:col-span-2" requerido>
        <Seleccion id={`ep-etapa-${id}`} name="etapa_id" required defaultValue={plano.etapa_id ?? ''}>
          <option value="" disabled>Elige la etapa</option>
          {etapas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </Seleccion>
      </Campo>
      <Campo etiqueta="Peso %" htmlFor={`ep-peso-${id}`}>
        <Entrada
          id={`ep-peso-${id}`}
          name="peso_pct"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step="0.5"
          defaultValue={Number(plano.peso_pct ?? 0)}
          className="tabular"
        />
      </Campo>
      {plano.fecha_entrega && <p className="self-end text-sm text-texto-suave">Entregado el {fecha(plano.fecha_entrega)}</p>}
      <Campo etiqueta="Observación" htmlFor={`ep-obs-${id}`} className="sm:col-span-6">
        <Entrada id={`ep-obs-${id}`} name="observacion" defaultValue={plano.observacion ?? ''} />
      </Campo>
      {error && (
        <div className="sm:col-span-6">
          <Error_ texto={error} />
        </div>
      )}
      <div className="flex justify-end gap-2 sm:col-span-6">
        <Boton type="button" variante="fantasma" tamano="sm" disabled={enviando} onClick={() => alTerminar()}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Guardar el plano
        </Boton>
      </div>
    </form>
  )
}

type Accion = (previo: unknown, datos: FormData) => Promise<ResultadoAccion>

function ConfirmarQuitar({
  accion,
  id,
  ordenId,
  texto,
  alTerminar,
  alCancelar = alTerminar,
  alQuitar,
}: {
  accion: Accion
  id: string
  ordenId: string
  texto: string
  alTerminar: () => void
  /** «No»: si no se da, hace lo mismo que al terminar. */
  alCancelar?: () => void
  alQuitar?: (texto: string) => void
}) {
  const { alEnviar, enviando, error } = useEnvio(accion, (resultado) => {
    alTerminar()
    alQuitar?.(resultado.mensaje ?? '')
  }, { documento: id })
  const aviso = useRef<HTMLDivElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)

  return (
    <form onSubmit={alEnviar} className="flex flex-wrap items-center gap-3 border-t border-borde bg-peligro-suave px-4 py-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="orden_id" value={ordenId} />
      <p className="flex-1 text-xs text-peligro">{texto}</p>
      <Boton type="submit" variante="peligro" tamano="sm" cargando={enviando}>
        Sí, quitar
      </Boton>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={alCancelar}>
        No
      </Boton>
      {error && (
        <div ref={aviso} tabIndex={-1} className="basis-full outline-none">
          <Error_ texto={error} />
        </div>
      )}
    </form>
  )
}

// ================================================================= las piezas
const COLUMNAS = 13

/** Las dos manos que marcan la hoja. */
type ManoDelTaller = 'MTZ' | 'PRD'

const MARCAS_RAPIDAS = {
  mtz_habilitado: 'Habilitada hoy',
  mtz_entregado: 'Entregada hoy',
  prd_recibido: 'Recibida hoy',
  prd_armado: 'Armada hoy',
} as const
type MarcaRapidaClave = keyof typeof MARCAS_RAPIDAS

/**
 * El siguiente paso que le toca a una mano con esta pieza, si hay uno: la
 * marca rápida de la pieza es ese paso con la fecha de hoy. Los ensambles no
 * pasan por Maestranza y Producción los empieza sin recibirlos.
 */
function siguientePaso(pieza: PiezaCumplimiento, mano: ManoDelTaller, planoEntregado: boolean): MarcaRapidaClave | null {
  const ensamble = Boolean(pieza.es_ensamble)
  if (mano === 'MTZ') {
    if (ensamble || !planoEntregado) return null
    if (!pieza.mtz_habilitado) return 'mtz_habilitado'
    if (!pieza.mtz_entregado) return 'mtz_entregado'
    return null
  }
  if (ensamble) return pieza.prd_armado ? null : 'prd_armado'
  if (pieza.mtz_entregado && !pieza.prd_recibido) return 'prd_recibido'
  if (pieza.prd_recibido && !pieza.prd_armado) return 'prd_armado'
  return null
}

/**
 * Un toque por pieza: «Habilitada hoy», «Armada hoy». Es el lote de una sola
 * pieza —misma acción, misma regla en la base— para el caso de cada día, que
 * es marcar el paso que sigue con la fecha de hoy. El formulario completo
 * queda para las fechas de otro día y las observaciones.
 */
function MarcaRapida({ ordenId, pieza, marca }: { ordenId: string; pieza: PiezaCumplimiento; marca: MarcaRapidaClave }) {
  const { alEnviar, enviando, error } = useEnvio(marcarPiezasDelPlano)
  return (
    <form onSubmit={alEnviar} className="contents">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="plano_id" value={pieza.plano_id ?? ''} />
      <input type="hidden" name="pieza_id" value={pieza.id ?? ''} />
      <input type="hidden" name="marca" value={marca} />
      <input type="hidden" name="fecha" value={hoyLima()} />
      <Boton type="submit" tamano="sm" cargando={enviando}>
        <Check aria-hidden className="size-3.5" />
        {MARCAS_RAPIDAS[marca]}
      </Boton>
      {error && <Error_ texto={error} />}
    </form>
  )
}

/**
 * El enlace «Observar» de una pieza: lleva al resumen con la observación ya
 * dirigida a Diseño y encabezada con el plano y la pieza. Lo usa el taller
 * cuando la pieza viene mal del plano; Diseño no se observa a sí mismo.
 */
function ObservarPieza({ ordenId, numeroPlano, pieza }: { ordenId: string; numeroPlano: string; pieza: PiezaCumplimiento }) {
  const sobre = `Plano ${numeroPlano} · pieza ${pieza.numero_pieza ?? ''} ${pieza.nombre ?? ''}: `
  return (
    <Link
      href={`/ordenes/${ordenId}?vista=resumen&observar=DIS&sobre=${encodeURIComponent(sobre)}#observaciones`}
      className="inline-flex min-h-11 items-center gap-1 text-xs text-aviso hover:underline sm:min-h-0"
      title="Anotar una observación a Diseño sobre esta pieza"
    >
      <MessageSquareWarning aria-hidden className="size-3.5" />
      Observar
    </Link>
  )
}

function TablaPiezas({
  ordenId,
  piezas,
  planoEntregado,
  puedeDisenar,
  puedeReportar,
  areaPropia,
  observar,
}: {
  ordenId: string
  piezas: PiezaCumplimiento[]
  planoEntregado: boolean
  puedeDisenar: boolean
  puedeReportar: boolean
  areaPropia: ManoDelTaller | null
  /** Con qué plano se encabeza la observación, o nada si quien mira no observa desde acá. */
  observar: { numeroPlano: string } | null
}) {
  const [abierta, setAbierta] = useState<{ id: string; bloque: 'mtz' | 'prd' | 'editar' | 'quitar' } | null>(null)

  const alternarDe = (id: string) => (bloque: 'mtz' | 'prd' | 'editar' | 'quitar') =>
    setAbierta(abierta?.id === id && abierta.bloque === bloque ? null : { id, bloque })
  const cerrar = () => setAbierta(null)

  return (
    <>
      {/* En el teléfono, una tarjeta por pieza: trece columnas no caben y el
          supervisor reporta de pie. En el monitor, la hoja tal como es. */}
      <ul className="divide-y divide-borde sm:hidden">
        {piezas.length === 0 ? (
          <li className="px-4 py-6 text-center text-xs text-texto-suave">Este plano todavía no tiene piezas.</li>
        ) : (
          piezas.map((pieza) => {
            const id = pieza.id ?? ''
            return (
              <TarjetaPieza
                key={id}
                ordenId={ordenId}
                pieza={pieza}
                abierta={abierta?.id === id ? abierta.bloque : null}
                alternar={alternarDe(id)}
                cerrar={cerrar}
                planoEntregado={planoEntregado}
                puedeDisenar={puedeDisenar}
                puedeReportar={puedeReportar}
                areaPropia={areaPropia}
                observar={observar}
              />
            )
          })
        )}
      </ul>

      <div className="hidden sm:block">
    <Tabla className="text-xs">
      <TablaCabecera>
        <tr className="border-b border-borde">
          <th colSpan={3} className="px-3 py-1 text-left text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Diseño
          </th>
          <th colSpan={4} className="border-l border-borde px-3 py-1 text-center text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Maestranza
          </th>
          <th colSpan={4} className="border-l border-borde px-3 py-1 text-center text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Producción
          </th>
          <th colSpan={2} className="border-l border-borde" />
        </tr>
        <tr>
          <TH className="w-14">#</TH>
          <TH>Pieza</TH>
          <TH className="text-right">Cant.</TH>
          <TH className="border-l border-borde">Inicio</TH>
          <TH className="text-center">Habilit.</TH>
          <TH>Culminó</TH>
          <TH className="text-center">Entreg.</TH>
          <TH className="border-l border-borde">Recepción</TH>
          <TH className="text-center">Recib.</TH>
          <TH>Inicio</TH>
          <TH className="text-center">Armado</TH>
          <TH className="border-l border-borde text-right">%</TH>
          <TH />
        </tr>
      </TablaCabecera>
      <tbody>
        {piezas.length === 0 ? (
          <tr>
            <td colSpan={COLUMNAS} className="px-3 py-6 text-center text-xs text-texto-suave">
              Este plano todavía no tiene piezas.
            </td>
          </tr>
        ) : (
          piezas.map((pieza) => {
            const id = pieza.id ?? ''
            return (
              <FilaPieza
                key={id}
                ordenId={ordenId}
                pieza={pieza}
                abierta={abierta?.id === id ? abierta.bloque : null}
                alternar={alternarDe(id)}
                cerrar={cerrar}
                planoEntregado={planoEntregado}
                puedeDisenar={puedeDisenar}
                puedeReportar={puedeReportar}
                areaPropia={areaPropia}
                observar={observar}
              />
            )
          })
        )}
      </tbody>
    </Tabla>
      </div>
    </>
  )
}

type Bloque = 'mtz' | 'prd' | 'editar' | 'quitar'

/** La pieza en el teléfono: qué es, por dónde va y los botones de cada mano. */
function TarjetaPieza({
  ordenId,
  pieza,
  abierta,
  alternar,
  cerrar,
  planoEntregado,
  puedeDisenar,
  puedeReportar,
  areaPropia,
  observar,
}: {
  ordenId: string
  pieza: PiezaCumplimiento
  abierta: Bloque | null
  alternar: (bloque: Bloque) => void
  cerrar: () => void
  planoEntregado: boolean
  puedeDisenar: boolean
  puedeReportar: boolean
  areaPropia: ManoDelTaller | null
  observar: { numeroPlano: string } | null
}) {
  const id = pieza.id ?? ''
  const ensamble = Boolean(pieza.es_ensamble)
  const manos = manosDe(areaPropia)
  const pasos = ensamble
    ? [
        { etiqueta: 'Empezada', si: Boolean(pieza.prd_inicio), fecha: pieza.prd_inicio },
        { etiqueta: 'Armada', si: Boolean(pieza.prd_armado), fecha: null },
      ]
    : [
        { etiqueta: 'Habilitada', si: Boolean(pieza.mtz_habilitado), fecha: pieza.mtz_inicio },
        { etiqueta: 'Entregada', si: Boolean(pieza.mtz_entregado), fecha: pieza.mtz_culminacion },
        { etiqueta: 'Recibida', si: Boolean(pieza.prd_recibido), fecha: pieza.prd_recepcion },
        { etiqueta: 'Armada', si: Boolean(pieza.prd_armado), fecha: pieza.prd_inicio },
      ]

  return (
    <li className={cn('space-y-2 px-4 py-3', abierta && 'bg-superficie-2')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-texto">
            <span className="tabular mr-1.5 text-xs text-texto-tenue">{pieza.numero_pieza}</span>
            {pieza.nombre}
            {ensamble && <Insignia tono="info" className="ml-1.5">Ensamble</Insignia>}
          </p>
          <p className="text-xs text-texto-suave">
            {fmtCantidad(pieza.cantidad)} unid.
            {pieza.observacion ? ` · ${pieza.observacion}` : ''}
          </p>
        </div>
        <span className="tabular shrink-0 text-sm font-medium text-texto">{porcentaje(pieza.avance_pct, 0)}</span>
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label="Por dónde va la pieza">
        {pasos.map((p) => (
          <li
            key={p.etiqueta}
            className={cn(
              'rounded-full px-2 py-0.5 text-xs',
              p.si ? 'bg-exito-suave text-exito' : 'bg-neutro-suave text-texto-tenue',
            )}
          >
            {p.etiqueta}
            {p.si && p.fecha ? ` · ${fecha(p.fecha)}` : ''}
          </li>
        ))}
      </ul>

      {(puedeReportar || puedeDisenar || observar) && (
        <div className="flex flex-wrap items-center gap-2">
          {/* Primero la marca rápida de lo que sigue, después el formulario de
              la mano —«Maestranza», «Producción»— para fechas de otro día. */}
          {puedeReportar &&
            manos.map((mano) => {
              const paso = siguientePaso(pieza, mano, planoEntregado)
              return paso ? <MarcaRapida key={mano} ordenId={ordenId} pieza={pieza} marca={paso} /> : null
            })}
          {puedeReportar && manos.includes('MTZ') && !ensamble && planoEntregado && (
            <Boton variante={abierta === 'mtz' ? 'primario' : 'contorno'} tamano="sm" onClick={() => alternar('mtz')}>
              Maestranza
            </Boton>
          )}
          {puedeReportar && manos.includes('MTZ') && !ensamble && !planoEntregado && (
            <span className="text-xs text-texto-tenue">Maestranza espera el plano</span>
          )}
          {puedeReportar && manos.includes('PRD') && (
            <Boton variante={abierta === 'prd' ? 'primario' : 'contorno'} tamano="sm" onClick={() => alternar('prd')}>
              Producción
            </Boton>
          )}
          {puedeDisenar && (
            <>
              <Boton variante="fantasma" tamano="sm" aria-label="Editar la pieza" onClick={() => alternar('editar')}>
                <Pencil aria-hidden className="size-4" />
              </Boton>
              <Boton variante="fantasma" tamano="sm" aria-label="Quitar la pieza" onClick={() => alternar('quitar')}>
                <Trash2 aria-hidden className="size-4 text-peligro" />
              </Boton>
            </>
          )}
          {observar && <ObservarPieza ordenId={ordenId} numeroPlano={observar.numeroPlano} pieza={pieza} />}
        </div>
      )}

      {abierta === 'mtz' && <FormularioMaestranza ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
      {abierta === 'prd' && <FormularioProduccion ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
      {abierta === 'editar' && <FormularioPieza ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
      {abierta === 'quitar' && (
        <ConfirmarQuitar
          accion={quitarPieza}
          id={id}
          ordenId={ordenId}
          texto={`¿Quitar la pieza «${pieza.nombre}»? Se pierde lo que el taller haya reportado de ella.`}
          alTerminar={cerrar}
        />
      )}
    </li>
  )
}

function FilaPieza({
  ordenId,
  pieza,
  abierta,
  alternar,
  cerrar,
  planoEntregado,
  puedeDisenar,
  puedeReportar,
  areaPropia,
  observar,
}: {
  ordenId: string
  pieza: PiezaCumplimiento
  abierta: 'mtz' | 'prd' | 'editar' | 'quitar' | null
  alternar: (bloque: 'mtz' | 'prd' | 'editar' | 'quitar') => void
  cerrar: () => void
  planoEntregado: boolean
  puedeDisenar: boolean
  puedeReportar: boolean
  areaPropia: ManoDelTaller | null
  observar: { numeroPlano: string } | null
}) {
  const id = pieza.id ?? ''
  const ensamble = Boolean(pieza.es_ensamble)
  const manos = manosDe(areaPropia)
  const enlace = 'text-xs text-acento hover:underline disabled:cursor-not-allowed disabled:text-texto-tenue disabled:no-underline'

  return (
    <>
      <TR className={cn(abierta && 'bg-superficie-2')}>
        <TD className="tabular text-texto-suave">{pieza.numero_pieza}</TD>
        <TD>
          <span className="font-medium">{pieza.nombre}</span>
          {ensamble && <Insignia tono="info" className="ml-1.5">Ensamble</Insignia>}
          {pieza.observacion && <span className="block text-xs text-texto-suave">{pieza.observacion}</span>}
        </TD>
        <TD className="tabular text-right">{fmtCantidad(pieza.cantidad)}</TD>

        {ensamble ? (
          <TD colSpan={4} className="border-l border-borde text-center text-xs text-texto-tenue">
            no pasa por Maestranza
          </TD>
        ) : (
          <>
            <TD className="border-l border-borde"><Fecha valor={pieza.mtz_inicio} /></TD>
            <TD><Visto si={pieza.mtz_habilitado} etiqueta="Habilitado" /></TD>
            <TD><Fecha valor={pieza.mtz_culminacion} /></TD>
            <TD><Visto si={pieza.mtz_entregado} etiqueta="Entregado" /></TD>
          </>
        )}

        {ensamble ? (
          <>
            <TD colSpan={2} className="border-l border-borde text-center text-xs text-texto-tenue">—</TD>
            <TD><Fecha valor={pieza.prd_inicio} /></TD>
            <TD><Visto si={pieza.prd_armado} etiqueta="Armado" /></TD>
          </>
        ) : (
          <>
            <TD className="border-l border-borde"><Fecha valor={pieza.prd_recepcion} /></TD>
            <TD><Visto si={pieza.prd_recibido} etiqueta="Recibido" /></TD>
            <TD><Fecha valor={pieza.prd_inicio} /></TD>
            <TD><Visto si={pieza.prd_armado} etiqueta="Armado" /></TD>
          </>
        )}

        <TD className="tabular border-l border-borde text-right font-medium">{numero(pieza.avance_pct, 0)}</TD>
        <TD className="whitespace-nowrap">
          <div className="flex items-center justify-end gap-2">
            {puedeReportar &&
              manos.map((mano) => {
                const paso = siguientePaso(pieza, mano, planoEntregado)
                return paso ? <MarcaRapida key={mano} ordenId={ordenId} pieza={pieza} marca={paso} /> : null
              })}
            {/* Sin el plano entregado, Maestranza no puede empezar: se dice con
                texto y no con un botón apagado, que en el teléfono no explica
                nada. */}
            {puedeReportar && manos.includes('MTZ') && !ensamble && planoEntregado && (
              <button type="button" className={enlace} onClick={() => alternar('mtz')}>
                Maestranza
              </button>
            )}
            {puedeReportar && manos.includes('MTZ') && !ensamble && !planoEntregado && (
              <span className="text-xs text-texto-tenue">Maestranza espera el plano</span>
            )}
            {puedeReportar && manos.includes('PRD') && (
              <button type="button" className={enlace} onClick={() => alternar('prd')}>
                Producción
              </button>
            )}
            {puedeDisenar && (
              <>
                <button type="button" aria-label="Editar la pieza" className={enlace} onClick={() => alternar('editar')}>
                  <Pencil aria-hidden className="size-3.5" />
                </button>
                <button type="button" aria-label="Quitar la pieza" className={enlace} onClick={() => alternar('quitar')}>
                  <Trash2 aria-hidden className="size-3.5" />
                </button>
              </>
            )}
            {observar && <ObservarPieza ordenId={ordenId} numeroPlano={observar.numeroPlano} pieza={pieza} />}
          </div>
        </TD>
      </TR>

      {abierta && (
        <tr className="border-b border-borde bg-superficie-2">
          <td colSpan={COLUMNAS} className="px-3 py-3">
            {abierta === 'mtz' && <FormularioMaestranza ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
            {abierta === 'prd' && <FormularioProduccion ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
            {abierta === 'editar' && <FormularioPieza ordenId={ordenId} pieza={pieza} alTerminar={cerrar} />}
            {abierta === 'quitar' && (
              <ConfirmarQuitar
                accion={quitarPieza}
                id={id}
                ordenId={ordenId}
                texto={`¿Quitar la pieza «${pieza.nombre}»? Se pierde lo que el taller haya reportado de ella.`}
                alTerminar={cerrar}
              />
            )}
          </td>
        </tr>
      )}
    </>
  )
}

/** Qué manos ve quien mira: la suya, o las dos si es de todo el taller. */
function manosDe(areaPropia: ManoDelTaller | null): ManoDelTaller[] {
  return areaPropia ? [areaPropia] : ['MTZ', 'PRD']
}

function Marca({ id, name, etiqueta, defaultChecked }: { id: string; name: string; etiqueta: string; defaultChecked: boolean }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-center gap-2 text-sm text-texto sm:min-h-0">
      <input id={id} name={name} type="checkbox" defaultChecked={defaultChecked} className="size-4 accent-[var(--acento)]" />
      {etiqueta}
    </label>
  )
}

function FormularioMaestranza({
  ordenId,
  pieza,
  alTerminar,
}: {
  ordenId: string
  pieza: PiezaCumplimiento
  alTerminar: () => void
}) {
  const { alEnviar, enviando, error } = useEnvio(reportarMaestranza, alTerminar)
  const id = pieza.id ?? ''
  // La misma pieza se pinta dos veces —tarjeta y fila— y los `id` con el uuid
  // se repetían: la etiqueta enfocaba el campo escondido de la otra copia.
  const uid = useId()

  return (
    <form onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="pieza_id" value={id} />
      <p className="text-xs font-semibold text-texto sm:col-span-5">Maestranza reporta «{pieza.nombre}»</p>
      <Campo etiqueta="Inicio del habilitado" htmlFor={`${uid}-mi`}>
        <Entrada id={`${uid}-mi`} name="mtz_inicio" type="date" defaultValue={pieza.mtz_inicio ?? ''} />
      </Campo>
      <Marca id={`${uid}-mh`} name="mtz_habilitado" etiqueta="Habilitado" defaultChecked={Boolean(pieza.mtz_habilitado)} />
      <Campo etiqueta="Culminación" htmlFor={`${uid}-mc`}>
        <Entrada id={`${uid}-mc`} name="mtz_culminacion" type="date" defaultValue={pieza.mtz_culminacion ?? ''} />
      </Campo>
      <Marca id={`${uid}-me`} name="mtz_entregado" etiqueta="Entregado a Producción" defaultChecked={Boolean(pieza.mtz_entregado)} />
      <Campo etiqueta="Observación" htmlFor={`${uid}-mo`}>
        <Entrada id={`${uid}-mo`} name="mtz_observacion" defaultValue={pieza.mtz_observacion ?? ''} placeholder="Qué la trabó" />
      </Campo>
      {error && (
        <div className="sm:col-span-5">
          <Error_ texto={error} />
        </div>
      )}
      <div className="flex justify-end gap-2 sm:col-span-5">
        <Boton type="button" variante="fantasma" tamano="sm" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Guardar el reporte
        </Boton>
      </div>
    </form>
  )
}

function FormularioProduccion({
  ordenId,
  pieza,
  alTerminar,
}: {
  ordenId: string
  pieza: PiezaCumplimiento
  alTerminar: () => void
}) {
  const { alEnviar, enviando, error } = useEnvio(reportarProduccion, alTerminar)
  const id = pieza.id ?? ''
  const uid = useId()
  const ensamble = Boolean(pieza.es_ensamble)

  return (
    <form onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="pieza_id" value={id} />
      <p className="text-xs font-semibold text-texto sm:col-span-5">Producción reporta «{pieza.nombre}»</p>
      {!ensamble && (
        <>
          <Campo etiqueta="Recepción" htmlFor={`${uid}-pr`}>
            <Entrada id={`${uid}-pr`} name="prd_recepcion" type="date" defaultValue={pieza.prd_recepcion ?? ''} />
          </Campo>
          <Marca id={`${uid}-pc`} name="prd_recibido" etiqueta="Recibido" defaultChecked={Boolean(pieza.prd_recibido)} />
        </>
      )}
      <Campo etiqueta={ensamble ? 'Inicio del ensamble' : 'Inicio del armado'} htmlFor={`${uid}-pi`}>
        <Entrada id={`${uid}-pi`} name="prd_inicio" type="date" defaultValue={pieza.prd_inicio ?? ''} />
      </Campo>
      <Marca id={`${uid}-pa`} name="prd_armado" etiqueta="Armado" defaultChecked={Boolean(pieza.prd_armado)} />
      <Campo etiqueta="Observación" htmlFor={`${uid}-po`}>
        <Entrada id={`${uid}-po`} name="prd_observacion" defaultValue={pieza.prd_observacion ?? ''} placeholder="Qué la trabó" />
      </Campo>
      {error && (
        <div className="sm:col-span-5">
          <Error_ texto={error} />
        </div>
      )}
      <div className="flex justify-end gap-2 sm:col-span-5">
        <Boton type="button" variante="fantasma" tamano="sm" onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Guardar el reporte
        </Boton>
      </div>
    </form>
  )
}

function FormularioPieza({
  ordenId,
  pieza,
  alTerminar,
}: {
  ordenId: string
  pieza: PiezaCumplimiento
  alTerminar: () => void
}) {
  // Se cierra con la pieza ya corregida (`corrige`), y mientras guarda no se cancela.
  const { alEnviar, enviando, error } = useEnvio(editarPieza, alTerminar, { corrige: true })
  const id = pieza.id ?? ''
  const uid = useId()

  return (
    <form onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="pieza_id" value={id} />
      <Campo etiqueta="N.º" htmlFor={`${uid}-en`}>
        <Entrada id={`${uid}-en`} name="numero_pieza" required defaultValue={pieza.numero_pieza ?? ''} />
      </Campo>
      <Campo etiqueta="Nombre" htmlFor={`${uid}-enm`} className="sm:col-span-2">
        <Entrada id={`${uid}-enm`} name="nombre" required defaultValue={pieza.nombre ?? ''} />
      </Campo>
      <Campo etiqueta="Cantidad" htmlFor={`${uid}-ec`}>
        <Entrada id={`${uid}-ec`} name="cantidad" type="number" inputMode="decimal" min={0.01} step="any" defaultValue={Number(pieza.cantidad ?? 1)} className="tabular" />
      </Campo>
      <Marca id={`${uid}-ee`} name="es_ensamble" etiqueta="Es un ensamble" defaultChecked={Boolean(pieza.es_ensamble)} />
      <Campo etiqueta="Observación" htmlFor={`${uid}-eo`} className="sm:col-span-5">
        <Entrada id={`${uid}-eo`} name="observacion" defaultValue={pieza.observacion ?? ''} />
      </Campo>
      {error && (
        <div className="sm:col-span-5">
          <Error_ texto={error} />
        </div>
      )}
      <div className="flex justify-end gap-2 sm:col-span-5">
        <Boton type="button" variante="fantasma" tamano="sm" disabled={enviando} onClick={alTerminar}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Guardar la pieza
        </Boton>
      </div>
    </form>
  )
}
