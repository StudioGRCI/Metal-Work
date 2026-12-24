'use client'

import { ArrowDown, ArrowUp, Check, FileArchive, FileUp, FolderOpen, ListPlus, Pencil, Percent, Play, RotateCcw, Trash2, Flag, XCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type RefObject } from 'react'

import { quitarAdjunto } from '@/app/(app)/ordenes/[id]/acciones-adjuntos'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo, ElegirArchivos } from '@/components/ui/elegir-archivo'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable, type OpcionBuscable } from '@/components/ui/seleccion-buscable'
import { ConfirmarAccion, Ventana } from '@/components/ui/ventana'
import { pudoHaberEntrado, yaEntroLaPrimeraVez, yaEntroSinVentana } from '@/lib/acciones'
import { MAXIMO_ADJUNTO_MB, subirParteDeFicha } from '@/lib/adjuntos'
import type { LineaDeMaterial } from '@/lib/datos/diseno-codigos'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { fueraDelPlazo } from '@/lib/dominio/cronograma'
import { esParteDeFicha, ORDEN_DE_PARTES, PARTES_DE_FICHA } from '@/lib/dominio/ficha-tecnica'
import {
  ACEPTA_DXF,
  BUCKET_DXF,
  BUCKET_PLANOS_CODIGO,
  MAXIMO_ARCHIVOS_DXF,
  MAXIMO_MB_DXF,
  MAXIMO_MB_PLANO,
  TIPO_DXF,
  enlaceDisenoCodigo,
  extensionDxf,
  rutaDxf,
  rutaPlanoCodigo,
  type VistaDiseno,
} from '@/lib/dominio/diseno-codigos'
import { loQueReabreLaPrimeraEtapa, type OtsPorCodigo } from '@/lib/dominio/tiempos-entrega'
import { deLaFila, navegarSiEsDeLaPestana, pasoTrasLoQueQuedo, refrescarSiEsDeLaPestana, useAccion, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cantidad, fecha } from '@/lib/format'
import { subirArchivoPrivado } from '@/lib/subida-privada'

import {
  anularPlano,
  fijarPesoPlano,
  guardarEtapaDeArea,
  guardarMaterial,
  marcarEtapa,
  moverEtapa,
  quitarDxf,
  quitarEnvioDxf,
  quitarEtapa,
  quitarMaterial,
  recibirPlano,
  registrarDxf,
  registrarPlano,
  subirRevision,
} from './acciones'

type Area = { id: string; codigo: string; nombre: string }
type AreaDePlano = Area & { por_cronograma: boolean }

/**
 * El aviso del formulario sin ventana. Si la base dice que el envío ya entró la
 * primera vez, no es un rechazo: va sin rojo, como en `PieDeVentana`, y el
 * formulario ya se vació para el próximo (decimoquinta pasada). No pide
 * recargar: la lista ya se puso al día, y dice que lo de esta vez no se guardó.
 */
function Alerta({ error, mensaje, aviso }: { error: string | null; mensaje?: string | null; aviso?: RefObject<HTMLParagraphElement | null> }) {
  if (error) {
    const yaEntro = yaEntroLaPrimeraVez(error)
    return (
      <p
        ref={aviso}
        role="alert"
        tabIndex={-1}
        data-ya-entro={yaEntro || undefined}
        className={yaEntro ? 'rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto' : 'text-sm text-peligro'}
      >
        {yaEntro ? yaEntroSinVentana(error) : error}
      </p>
    )
  }
  if (mensaje) {
    return (
      <p role="status" className="text-sm text-exito">
        {mensaje}
      </p>
    )
  }
  return null
}

/** El PDF elegido, comprobado en el navegador antes de subirlo. */
async function pdfElegido(datos: FormData): Promise<File | string> {
  const archivo = datos.get('archivo')
  if (
    !(archivo instanceof File) ||
    archivo.size < 1 ||
    archivo.size > MAXIMO_MB_PLANO * 1024 * 1024 ||
    (await archivo.slice(0, 5).text()) !== '%PDF-'
  ) {
    return `Elige el PDF del plano, de hasta ${MAXIMO_MB_PLANO} MB.`
  }
  datos.delete('archivo')
  datos.set('nombre_archivo', archivo.name.trim().slice(0, 200) || 'plano.pdf')
  return archivo
}

/**
 * Ir a un código: los que el sistema ya conoce salen en la lista, y uno nuevo
 * se escribe tal cual. Diseño puede empezar los planos antes de que llegue el
 * primer requerimiento de la unidad.
 */
export function AbrirCodigo({ codigos, vista, inicial = '' }: {
  codigos: string[]
  vista: VistaDiseno
  /** Lo que se buscó sin encontrarlo, para no escribirlo dos veces. */
  inicial?: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const codigo = String(new FormData(e.currentTarget).get('codigo') ?? '')
          .trim()
          .replace(/\s+/g, ' ')
          .toUpperCase()
        if (codigo.length < 2) return setError('Escribe el código interno de la unidad, por ejemplo PLA_SR_O4_1_26/28.')
        if (codigo === 'PLANTA') return setError('PLANTA no es una unidad: los planos van con el código de la unidad.')
        setError(null)
        router.push(enlaceDisenoCodigo(codigo, vista))
      }}
      className="grid gap-2 sm:grid-cols-[minmax(0,24rem)_auto] sm:items-end sm:justify-start"
    >
      <Campo etiqueta="Código interno de la unidad" htmlFor="abrir-codigo" ayudaEnIcono ayuda="Escríbelo tal cual: aparece en la lista apenas cargues algo. Si ya existe, elígelo de los que salen al escribir.">
        <Entrada id="abrir-codigo" name="codigo" defaultValue={inicial} list="codigos-conocidos" autoComplete="off" autoCapitalize="characters" placeholder="PLA_SR_O4_1_26/28" />
      </Campo>
      <datalist id="codigos-conocidos">
        {codigos.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Boton type="submit">
        <FolderOpen aria-hidden className="size-4" />
        Abrir código
      </Boton>
      {error && (
        <p role="alert" className="text-sm text-peligro sm:col-span-2">
          {error}
        </p>
      )}
    </form>
  )
}

// ------------------------------------------------------------------ Planos

/** Por qué el plano de un área que avanza por su cronograma (Acabados) va en 0 %. */
const vaEnCero = (area: string) => `${area} avanza por su cronograma: su plano va en 0\u00a0%.`

/**
 * Cargar un plano nuevo: número, nombre, área de producción y su PDF. El PDF
 * sube primero a `{plano}/{revisión}.pdf` y después se registra; si el registro
 * falla, el PDF suelto se retira (ver `subirArchivoPrivado`).
 *
 * El plano de un área que avanza por su cronograma (Acabados) no lleva
 * porcentaje de la unidad: el campo queda en 0, trabado, y dice por qué. La base
 * rechaza cualquier otro número (migración 20261204700000).
 */
export function CargarPlano({
  codigo,
  areas,
  solicitud,
  repartido,
}: {
  codigo: string
  areas: AreaDePlano[]
  solicitud: { plano: string; revision: string }
  /** Lo que ya suman los planos vigentes del código: entre todos no pasan de 100. */
  repartido: number
}) {
  const libre = Math.max(0, Math.round((100 - repartido) * 100) / 100)
  const [ids, setIds] = useState(solicitud)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [areaId, setAreaId] = useState('')
  const [peso, setPeso] = useState('')
  const porCronograma = areas.find((a) => a.id === areaId && a.por_cronograma)
  // El plano siguiente: otro id, y el área y su % vacíos con el resto del formulario.
  const elSiguiente = () => {
    setIds({ plano: crypto.randomUUID(), revision: crypto.randomUUID() })
    setAreaId('')
    setPeso('')
  }
  const { alEnviar, enviando, error } = useEnvio(
    async (_previo, datos) => {
      setMensaje(null)
      const archivo = await pdfElegido(datos)
      if (typeof archivo === 'string') return { ok: false, error: archivo }
      return subirArchivoPrivado({
        bucket: BUCKET_PLANOS_CODIGO,
        ruta: rutaPlanoCodigo(ids.plano, ids.revision),
        archivo,
        contentType: 'application/pdf',
        registrar: () => registrarPlano(null, datos),
      })
    },
    (r) => {
      setMensaje(r.mensaje ?? 'Plano cargado.')
      elSiguiente()
    },
    // Tras «ya quedó», el plano siguiente lleva otro id: con el mismo decía «ya quedó» hasta recargar.
    {
      alYaEntrar: elSiguiente,
      siSeVa: { que: 'el plano', enlace: 'Volver al plano' },
    },
  )
  // El cursor va al aviso: con el formulario vaciado tras «ya quedó», caía a la página.
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  return (
    <form key={ids.plano} onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[8rem_minmax(0,1fr)_12rem_9rem]">
      <input type="hidden" name="plano" value={ids.plano} />
      <input type="hidden" name="revision" value={ids.revision} />
      <input type="hidden" name="codigo" value={codigo} />
      <Campo etiqueta="N.º de plano" htmlFor="plano-numero" requerido>
        <Entrada id="plano-numero" name="numero" placeholder="001" maxLength={20} autoComplete="off" autoCapitalize="characters" required disabled={enviando} />
      </Campo>
      <Campo etiqueta="Nombre del plano" htmlFor="plano-nombre" requerido>
        <Entrada id="plano-nombre" name="nombre" placeholder="Estructura del cajón" maxLength={200} autoComplete="off" required disabled={enviando} />
      </Campo>
      <Campo etiqueta="Va a" htmlFor="plano-area" requerido>
        <Seleccion id="plano-area" name="area" required value={areaId} onChange={(e) => setAreaId(e.target.value)} disabled={enviando}>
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
        etiqueta="% de la unidad"
        htmlFor="plano-peso"
        requerido
        ayuda={
          porCronograma
            ? vaEnCero(porCronograma.nombre)
            : libre > 0
              ? `Quedan ${cantidad(libre)} % por repartir`
              : 'Ya se repartió el 100 %: este va en 0 o corrige otro'
        }
      >
        <Entrada
          id="plano-peso"
          name="peso"
          inputMode="decimal"
          placeholder={libre > 0 ? String(Math.min(libre, 25)) : '0'}
          value={porCronograma ? '0' : peso}
          onChange={(e) => setPeso(e.target.value)}
          readOnly={Boolean(porCronograma)}
          className={porCronograma ? 'bg-superficie-2' : undefined}
          maxLength={6}
          autoComplete="off"
          required
          disabled={enviando}
        />
      </Campo>
      <Campo etiqueta="PDF del plano" htmlFor="plano-pdf" requerido className="sm:col-span-2 lg:col-span-2">
        <ElegirArchivo id="plano-pdf" name="archivo" accept="application/pdf,.pdf" hastaMb={MAXIMO_MB_PLANO} required disabled={enviando} />
      </Campo>
      <Campo etiqueta="Observación" htmlFor="plano-observacion" className="sm:col-span-2 lg:col-span-2">
        <Entrada id="plano-observacion" name="observacion" maxLength={1000} autoComplete="off" placeholder="Opcional: lo que el área tiene que saber" disabled={enviando} />
      </Campo>
      <div className="flex items-end sm:col-span-2 lg:col-span-4">
        <Boton type="submit" cargando={enviando}>
          <FileUp aria-hidden className="size-4" />
          Cargar plano
        </Boton>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Alerta error={error} mensaje={mensaje} aviso={aviso} />
      </div>
    </form>
  )
}

/**
 * Corregir el porcentaje de la unidad que representa un plano vigente. El de un
 * área que avanza por su cronograma (`porCronograma`, su nombre) solo puede
 * quedar en 0, y ya en 0 no hay nada que cambiar.
 */
export function CambiarPeso({
  plano,
  numero,
  peso,
  libre,
  porCronograma,
}: {
  plano: string
  numero: string
  peso: number | null
  libre: number
  porCronograma?: string
}) {
  const [abierta, setAbierta] = useState(false)
  // Corrige el % que la fila muestra: se cierra con la fila ya al día (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(fijarPesoPlano, () => setAbierta(false), { corrige: true })
  const tope = Math.round((libre + (peso ?? 0)) * 100) / 100
  if (porCronograma && peso === 0) return null
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} aria-label={`${peso === null ? 'Poner' : 'Cambiar'} el % de la unidad del plano ${numero}`}>
        <Percent aria-hidden className="size-4" />
        {peso === null ? 'Poner %' : 'Cambiar %'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`% de la unidad del plano ${numero}`}
        descripcion={porCronograma ? vaEnCero(porCronograma) : `Con los demás planos del código, este puede llegar a ${cantidad(tope)} %.`}
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="plano" value={plano} />
          <Campo etiqueta="% de la unidad" htmlFor={`peso-${plano}`} requerido>
            <Entrada
              id={`peso-${plano}`}
              name="peso"
              inputMode="decimal"
              defaultValue={porCronograma ? '0' : peso === null ? '' : String(peso)}
              readOnly={Boolean(porCronograma)}
              className={porCronograma ? 'bg-superficie-2' : undefined}
              maxLength={6}
              autoComplete="off"
              required
              disabled={enviando}
            />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Guardar" />
        </form>
      </Ventana>
    </>
  )
}

/** La revisión corregida de un plano, diciendo qué cambió. */
export function SubirRevision({ plano, numero, solicitudId }: { plano: string; numero: string; solicitudId: string }) {
  const [abierta, setAbierta] = useState(false)
  const [revision, setRevision] = useState(solicitudId)
  const { alEnviar, enviando, error } = useEnvio(
    async (_previo, datos) => {
      const archivo = await pdfElegido(datos)
      if (typeof archivo === 'string') return { ok: false, error: archivo }
      return subirArchivoPrivado({
        bucket: BUCKET_PLANOS_CODIGO,
        ruta: rutaPlanoCodigo(plano, revision),
        archivo,
        contentType: 'application/pdf',
        registrar: () => subirRevision(null, datos),
      })
    },
    () => {
      setAbierta(false)
      setRevision(crypto.randomUUID())
    },
    { alYaEntrar: () => setRevision(crypto.randomUUID()) },
  )
  return (
    <>
      <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)}>
        <FileUp aria-hidden className="size-4" />
        Subir revisión
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Revisión del plano ${numero}`}
        descripcion="La revisión anterior queda como historia. El supervisor del área recibe el aviso y tiene que marcar la nueva recibida."
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="plano" value={plano} />
          <input type="hidden" name="revision" value={revision} />
          <Campo etiqueta="Qué cambió" htmlFor={`cambios-${plano}`} requerido>
            <AreaTexto id={`cambios-${plano}`} name="cambios" rows={3} minLength={5} maxLength={1000} required disabled={enviando} />
          </Campo>
          <Campo etiqueta="PDF corregido" htmlFor={`revision-pdf-${plano}`} requerido>
            <ElegirArchivo id={`revision-pdf-${plano}`} name="archivo" accept="application/pdf,.pdf" hastaMb={MAXIMO_MB_PLANO} required disabled={enviando} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Subir revisión" />
        </form>
      </Ventana>
    </>
  )
}

/** Anular un plano con su motivo. Queda como evidencia y el área recibe el aviso. */
export function AnularPlano({ plano, numero }: { plano: string; numero: string }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(anularPlano, () => setAbierta(false))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)}>
        <XCircle aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular el plano ${numero}`}
        descripcion="El plano queda anulado con su motivo y sus revisiones como evidencia; el área recibe el aviso de que ya no trabaje con él. Si estaba mal cargado, después lo cargas bien."
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="plano" value={plano} />
          <Campo etiqueta="Por qué se anula" htmlFor={`motivo-plano-${plano}`} requerido>
            <AreaTexto id={`motivo-plano-${plano}`} name="motivo" rows={3} minLength={5} maxLength={500} required disabled={enviando} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular plano" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/** El supervisor marca que recibió la revisión vigente. Un toque, sin ventana. */
export function RecibirPlano({ revision, numero }: { revision: string; numero: string }) {
  const { ejecutar, enviando, error } = useAccion(recibirPlano, undefined, { documento: revision })
  return (
    <div className="space-y-1">
      {/* Dice lo que hace, no un estado: «✓ Recibido» junto a «Por recibir» se leía como que ya estaba (auditoría del 27/10/2026). */}
      <Boton
        type="button"
        tamano="sm"
        variante="secundario"
        cargando={enviando}
        onClick={() => {
          const datos = new FormData()
          datos.set('revision', revision)
          ejecutar(datos)
        }}
        aria-label={`Marcar recibido el plano ${numero}`}
      >
        <Check aria-hidden className="size-4" />
        Marcar recibido
      </Boton>
      <Alerta error={error} />
    </div>
  )
}

// ------------------------------------------------------------------ Materiales

type PlanoParaElegir = { id: string; etiqueta: string }

type LineaPorCorregir = Pick<LineaDeMaterial, 'id' | 'material_id' | 'material_codigo' | 'material' | 'unidad' | 'cantidad' | 'plano_id' | 'plano' | 'observacion'>

/** Agregar una línea a la lista, o corregir una (con `linea`). */
export function FormularioMaterial({
  codigo,
  materiales,
  planos,
  linea,
  alTerminar,
  sinCoincidencias,
}: {
  codigo: string
  materiales: OpcionBuscable[]
  planos: PlanoParaElegir[]
  linea?: LineaPorCorregir
  alTerminar?: () => void
  /** Qué hacer si el material no está en el catálogo (depende de quién busca). */
  sinCoincidencias?: string
}) {
  const [material, setMaterial] = useState(linea?.material_id ?? '')
  const [plano, setPlano] = useState(linea?.plano_id ?? '')
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  // Lo que la línea ya tenía se queda aunque el material se haya dado de baja o
  // el plano se haya anulado: sin ofrecerlo, corregir la cantidad obligaba a
  // cambiar el material y perdía el plano sin decirlo (migración 20270127110000).
  const materialDeAntes = linea && !materiales.some((m) => m.valor === linea.material_id) ? linea : null
  const planoDeAntes = linea?.plano_id && !planos.some((p) => p.id === linea.plano_id) ? linea.plano_id : null
  const opciones = materialDeAntes
    ? [{ valor: materialDeAntes.material_id, etiqueta: materialDeAntes.material, detalle: [materialDeAntes.material_codigo, materialDeAntes.unidad].filter(Boolean).join(' · ') }, ...materiales]
    : materiales
  // Con `linea` corrige lo que la lista muestra y se cierra con la lista ya al
  // día; el alta se rehace al contestar para la siguiente (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(
    guardarMaterial,
    (r) => {
      if (alTerminar) return alTerminar()
      setMensaje(r.mensaje ?? null)
      setMaterial('')
      setPlano('')
      setVuelta((v) => v + 1)
    },
    { corrige: Boolean(linea) },
  )
  const id = linea?.id ?? 'nueva'
  return (
    <form
      key={vuelta}
      onSubmit={(e) => {
        setMensaje(null)
        alEnviar(e)
      }}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,14rem)]"
    >
      {linea && <input type="hidden" name="id" value={linea.id} />}
      <input type="hidden" name="codigo" value={codigo} />
      <Campo
        etiqueta="Material"
        htmlFor={`material-${id}`}
        requerido
        className="sm:col-span-2 lg:col-span-1"
        ayuda={materialDeAntes && material === materialDeAntes.material_id ? 'Ya no se ofrece para la lista: puedes dejarlo o elegir otro.' : undefined}
      >
        <SeleccionBuscable
          id={`material-${id}`}
          name="material"
          opciones={opciones}
          valor={material}
          onChange={setMaterial}
          marcador="Elige el material del catálogo"
          marcadorBusqueda="Escribe parte del nombre o del código"
          sinCoincidencias={sinCoincidencias}
          requerido
          deshabilitado={enviando}
        />
      </Campo>
      <Campo etiqueta="Cantidad" htmlFor={`cantidad-${id}`} requerido>
        <Entrada
          id={`cantidad-${id}`}
          name="cantidad"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Ej. 12"
          defaultValue={linea ? String(linea.cantidad) : ''}
          required
          disabled={enviando}
        />
      </Campo>
      <Campo
        etiqueta="Sale del plano"
        htmlFor={`plano-${id}`}
        ayuda={planoDeAntes && plano === planoDeAntes ? 'Ese plano se anuló: puedes dejarlo o elegir otro.' : undefined}
      >
        <Seleccion id={`plano-${id}`} name="plano" value={plano} onChange={(e) => setPlano(e.target.value)} disabled={enviando}>
          <option value="">De la unidad entera</option>
          {planoDeAntes && <option value={planoDeAntes}>Anulado · {linea?.plano}</option>}
          {planos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.etiqueta}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <Campo etiqueta="Observación" htmlFor={`observacion-${id}`} className="sm:col-span-2 lg:col-span-2">
        <Entrada
          id={`observacion-${id}`}
          name="observacion"
          maxLength={500}
          autoComplete="off"
          placeholder="Opcional: medida, calidad, para qué va"
          defaultValue={linea?.observacion ?? ''}
          disabled={enviando}
        />
      </Campo>
      <div className="flex items-end">
        <Boton type="submit" cargando={enviando}>
          {linea ? <Pencil aria-hidden className="size-4" /> : <ListPlus aria-hidden className="size-4" />}
          {linea ? 'Guardar' : 'Agregar a la lista'}
        </Boton>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Alerta error={error} mensaje={mensaje} />
      </div>
    </form>
  )
}

/** Corregir una línea en una ventana, para no tapar la lista. */
export function CorregirMaterial({
  codigo,
  materiales,
  planos,
  linea,
  nombre,
}: {
  codigo: string
  materiales: OpcionBuscable[]
  planos: PlanoParaElegir[]
  linea: LineaPorCorregir
  nombre: string
}) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Corregir ${nombre}`}>
        <Pencil aria-hidden className="size-4" />
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Corregir ${nombre}`} ancho="lg">
        <FormularioMaterial codigo={codigo} materiales={materiales} planos={planos} linea={linea} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

export function QuitarMaterial({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarMaterial, () => setAbierta(false), deLaFila(id, `lo de quitar ${nombre} de la lista`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar ${nombre} de la lista`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar de la lista"
        detalle={`${nombre} sale de la lista de materiales del código. Queda en el historial.`}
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

// ------------------------------------------------------------------ Etapas

type EtapaEditable = {
  id: string
  nombre: string
  area_id: string | null
  inicio_plan: string | null
  fin_plan: string | null
  /** La etapa de arriba de la que cuelga: si la tiene, es una actividad del cronograma del área. */
  padre_id?: string | null
}

/** Un plano vigente de Diseño que el supervisor puede conectar a una actividad. */
export type PlanoParaActividad = { id: string; numero: string; nombre: string }

export function MoverEtapa({ id, nombre, primera, ultima }: { id: string; nombre: string; primera: boolean; ultima: boolean }) {
  const { ejecutar, enviando, error } = useAccion(moverEtapa, undefined, { documento: id })
  const mover = (arriba: boolean) => {
    const datos = new FormData()
    datos.set('id', id)
    datos.set('arriba', arriba ? '1' : '0')
    ejecutar(datos)
  }
  return (
    <span className="inline-flex items-center" title={error ?? undefined}>
      <Boton type="button" variante="fantasma" tamano="icono" disabled={primera || enviando} onClick={() => mover(true)} aria-label={`Subir ${nombre}`}>
        <ArrowUp aria-hidden className="size-4" />
      </Boton>
      <Boton type="button" variante="fantasma" tamano="icono" disabled={ultima || enviando} onClick={() => mover(false)} aria-label={`Bajar ${nombre}`}>
        <ArrowDown aria-hidden className="size-4" />
      </Boton>
    </span>
  )
}

export function QuitarEtapa({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarEtapa, () => setAbierta(false), deLaFila(id, `lo de quitar la etapa «${nombre}»`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar la etapa ${nombre}`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar la etapa"
        detalle={`«${nombre}» sale de las etapas del código, con sus fechas. Queda en el historial.`}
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

type Paso = 'INICIO' | 'FIN' | 'REABRIR'

/**
 * Marcar que la etapa empezó, terminó o se reabre. Terminar después de la
 * fecha comprometida y reabrir piden escribir por qué: la base lo exige.
 */
export function MarcarEtapa({
  etapa,
  hoy,
}: {
  etapa: { id: string; nombre: string; inicio_real: string | null; fin_real: string | null; fin_plan: string | null }
  hoy: string
}) {
  const [paso, setPaso] = useState<Paso | null>(null)
  const { alEnviar, enviando, error, limpiar } = useEnvio(marcarEtapa, () => setPaso(null))
  const abrir = (p: Paso) => {
    limpiar()
    setPaso(p)
  }
  const tarde = etapa.fin_plan !== null && hoy > etapa.fin_plan
  const titulo = paso === 'INICIO' ? `Empezó «${etapa.nombre}»` : paso === 'FIN' ? `Terminó «${etapa.nombre}»` : `Reabrir «${etapa.nombre}»`
  return (
    <>
      <span className="inline-flex flex-wrap gap-1">
        {!etapa.fin_real && !etapa.inicio_real && (
          <Boton type="button" variante="contorno" tamano="sm" onClick={() => abrir('INICIO')}>
            <Play aria-hidden className="size-4" />
            Empezó
          </Boton>
        )}
        {!etapa.fin_real && (
          <Boton type="button" variante="contorno" tamano="sm" onClick={() => abrir('FIN')}>
            <Flag aria-hidden className="size-4" />
            Terminó
          </Boton>
        )}
        {etapa.fin_real && (
          <Boton type="button" variante="fantasma" tamano="sm" onClick={() => abrir('REABRIR')}>
            <RotateCcw aria-hidden className="size-4" />
            Reabrir
          </Boton>
        )}
      </span>
      <Ventana
        abierta={paso !== null}
        alCerrar={() => setPaso(null)}
        titulo={titulo}
        descripcion={
          paso === 'REABRIR'
            ? 'La etapa vuelve a quedar en proceso. Escribe por qué: lo ve Gerencia.'
            : paso === 'FIN' && tarde
              ? 'Ya pasó la fecha comprometida: escribe por qué se atrasó. Lo ve Gerencia.'
              : undefined
        }
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={etapa.id} />
          <input type="hidden" name="paso" value={paso ?? ''} />
          {paso !== 'REABRIR' && (
            <Campo etiqueta={paso === 'INICIO' ? 'Empezó el' : 'Terminó el'} htmlFor={`fecha-etapa-${etapa.id}`} requerido>
              <Entrada id={`fecha-etapa-${etapa.id}`} name="fecha" type="date" max={hoy} defaultValue={hoy} required disabled={enviando} />
            </Campo>
          )}
          <Campo
            etiqueta={paso === 'REABRIR' ? 'Por qué se reabre' : paso === 'FIN' && tarde ? 'Por qué se atrasó' : 'Nota'}
            htmlFor={`nota-etapa-${etapa.id}`}
            requerido={paso === 'REABRIR' || (paso === 'FIN' && tarde)}
          >
            <AreaTexto
              id={`nota-etapa-${etapa.id}`}
              name="nota"
              rows={3}
              maxLength={1000}
              minLength={paso === 'REABRIR' || (paso === 'FIN' && tarde) ? 5 : undefined}
              required={paso === 'REABRIR' || (paso === 'FIN' && tarde)}
              disabled={enviando}
            />
          </Campo>
          <Alerta error={error} />
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setPaso(null)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando}>
              {paso === 'INICIO' ? 'Marcar empezada' : paso === 'FIN' ? 'Marcar terminada' : 'Reabrir'}
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

// ------------------------------------------------------------------ Etapas de cada área

/**
 * Lo que agrega el supervisor: una actividad del cronograma de su área debajo
 * de la etapa que Recursos Humanos le dio (con `padre`), o corrige una de las
 * suyas (con `etapa`). La actividad cabe en el plazo de la etapa y puede llevar
 * los planos de Diseño de su área, si quiere (migración 20261204200000). Las
 * etapas de arriba las arma Recursos Humanos (migración 20261201300000); una
 * etapa de antes que agregó el área se corrige aquí sin planos.
 */
export function FormularioEtapaDeArea({
  padre,
  etapa,
  plazo,
  hoy,
  planos,
  elegidos = [],
  anulados = [],
  alTerminar,
  plazoFlexible = false,
  porConfirmar = false,
}: {
  padre?: { id: string; nombre: string }
  etapa?: EtapaEditable
  /** El plazo que Recursos Humanos le dio a la etapa de arriba. */
  plazo?: { inicio: string | null; fin: string | null }
  /** Hoy en Lima: la actividad nueva empieza hoy si el plazo ya corre. */
  hoy?: string
  /**
   * Los planos vigentes de Diseño de ese código y esa área. Sin ellos (no se
   * pudieron leer los de la actividad), la corrección no los ofrece y la base
   * deja los que tiene.
   */
  planos?: readonly PlanoParaActividad[]
  /** Los que la actividad ya lleva. */
  elegidos?: readonly string[]
  /** Los que lleva y Diseño anuló después: al guardar se sueltan, y se dice. */
  anulados?: readonly { plano_id: string; numero: string | null; nombre: string | null }[]
  alTerminar?: () => void
  /**
   * La regla 10 de «Entre áreas» deja guardar la actividad fuera del plazo del
   * área (entrega 5B): las fechas no se limitan, y junto al botón se dice que
   * queda marcada y que Recursos Humanos decide si amplía.
   */
  plazoFlexible?: boolean
  /** La etapa la armó el área y espera que Recursos Humanos la confirme (regla 9): sus dos fechas van siempre. */
  porConfirmar?: boolean
}) {
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  // Las fechas que se van escribiendo: para decir junto al botón si la actividad sale del plazo.
  const [fechas, setFechas] = useState({ inicio: etapa?.inicio_plan ?? null, fin: etapa?.fin_plan ?? null })
  const { alEnviar, enviando, error } = useEnvio(
    guardarEtapaDeArea,
    (r) => {
      if (alTerminar) return alTerminar()
      setMensaje(r.mensaje ?? null)
      setVuelta((v) => v + 1)
    },
    { corrige: Boolean(etapa) },
  )
  // Tras el rechazo (la base dice que queda fuera del plazo), el cursor va al aviso.
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  const id = etapa?.id ?? padre?.id ?? 'nueva'
  const actividad = Boolean(padre || etapa?.padre_id)
  const conPlazo = actividad && plazo && (plazo.inicio || plazo.fin)
  // Los límites del navegador, solo si la actividad cabe hoy en el plazo: la que
  // quedó fuera porque Recursos Humanos lo acortó se deja renombrar sin moverla.
  const limita = actividad && !plazoFlexible && !(etapa && plazo && fueraDelPlazo(etapa, { inicio_plan: plazo.inicio, fin_plan: plazo.fin }))
  const fechasObligatorias = actividad || porConfirmar
  const saleDelPlazo = Boolean(
    actividad && plazoFlexible && plazo && fueraDelPlazo({ inicio_plan: fechas.inicio, fin_plan: fechas.fin }, { inicio_plan: plazo.inicio, fin_plan: plazo.fin }),
  )
  const empiezaSugerido =
    plazo?.inicio && hoy && hoy > plazo.inicio && (!plazo.fin || hoy <= plazo.fin) ? hoy : (plazo?.inicio ?? '')
  return (
    <form
      key={vuelta}
      onSubmit={(e) => {
        setMensaje(null)
        alEnviar(e)
      }}
      className="space-y-3"
    >
      {etapa && <input type="hidden" name="id" value={etapa.id} />}
      {padre && <input type="hidden" name="padre" value={padre.id} />}
      {actividad && <input type="hidden" name="actividad" value="1" />}
      {actividad && planos && <input type="hidden" name="con_planos" value="1" />}
      {conPlazo && (
        <p className="text-xs text-texto-suave" data-plazo-del-area>
          Plazo de tu área: {plazo.inicio ? `del ${fecha(plazo.inicio)}` : 'sin inicio'} {plazo.fin ? `al ${fecha(plazo.fin)}` : 'sin fecha comprometida'}.{' '}
          {plazoFlexible ? 'Si la actividad necesita más días, guárdala igual: queda marcada fuera del plazo.' : 'La actividad va dentro de esas fechas.'}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem]">
        <Campo etiqueta={actividad ? 'Actividad' : 'Etapa'} htmlFor={`etapa-de-area-nombre-${id}`} requerido>
          <Entrada
            id={`etapa-de-area-nombre-${id}`}
            name="nombre"
            maxLength={120}
            autoComplete="off"
            placeholder="Corte de planchas"
            defaultValue={etapa?.nombre ?? ''}
            required
            disabled={enviando}
          />
        </Campo>
        <Campo etiqueta="Empieza" htmlFor={`etapa-de-area-inicio-${id}`} requerido={fechasObligatorias}>
          <Entrada
            id={`etapa-de-area-inicio-${id}`}
            name="inicio_plan"
            type="date"
            defaultValue={etapa?.inicio_plan ?? (actividad ? empiezaSugerido : '')}
            min={limita ? (plazo?.inicio ?? undefined) : undefined}
            max={limita ? (plazo?.fin ?? undefined) : undefined}
            required={fechasObligatorias}
            disabled={enviando}
            onChange={(ev) => setFechas((f) => ({ ...f, inicio: ev.target.value || null }))}
          />
        </Campo>
        <Campo etiqueta={actividad ? 'Termina' : porConfirmar ? 'Tu área termina' : 'Comprometida'} htmlFor={`etapa-de-area-fin-${id}`} requerido={fechasObligatorias}>
          <Entrada
            id={`etapa-de-area-fin-${id}`}
            name="fin_plan"
            type="date"
            defaultValue={etapa?.fin_plan ?? ''}
            min={limita ? (plazo?.inicio ?? undefined) : undefined}
            max={limita ? (plazo?.fin ?? undefined) : undefined}
            required={fechasObligatorias}
            disabled={enviando}
            onChange={(ev) => setFechas((f) => ({ ...f, fin: ev.target.value || null }))}
          />
        </Campo>
      </div>
      {actividad && !planos && (
        <p className="text-xs text-texto-suave" data-planos-sin-leer>
          No se pudieron leer los planos de esta actividad: los que lleva se quedan como están. Recarga la página para cambiarlos.
        </p>
      )}
      {actividad && planos && (
        <fieldset className="space-y-2" disabled={enviando} data-planos-para-elegir={planos.length}>
          <legend className="text-sm font-medium text-texto">
            Planos de Diseño <span className="font-normal text-texto-suave">(opcional)</span>
          </legend>
          {planos.length === 0 ? (
            <p className="text-xs text-texto-suave">Diseño todavía no cargó planos de tu área para este código. La actividad va sin plano.</p>
          ) : (
            <ul className="grid max-h-60 gap-1 overflow-y-auto rounded-[var(--radius-base)] border border-borde p-1 sm:grid-cols-2">
              {planos.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-superficie-2 has-[:checked]:bg-acento-suave">
                    <input
                      type="checkbox"
                      name="planos"
                      value={p.id}
                      defaultChecked={elegidos.includes(p.id)}
                      className="size-4 shrink-0 accent-[var(--acento)]"
                    />
                    <span className="min-w-0 truncate text-texto">
                      <span className="tabular font-medium">{p.numero}</span> {p.nombre}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {anulados.length > 0 && (
            <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-xs text-texto" data-planos-anulados={anulados.length}>
              Diseño anuló {anulados.length === 1 ? 'el plano' : 'los planos'}{' '}
              {anulados.map((p) => [p.numero, p.nombre].filter(Boolean).join(' ')).join(', ')}: al guardar, la actividad{' '}
              {anulados.length === 1 ? 'lo suelta' : 'los suelta'}. Elige el que lo reemplaza, si lo hay.
            </p>
          )}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Boton type="submit" cargando={enviando}>
          {etapa ? <Pencil aria-hidden className="size-4" /> : <ListPlus aria-hidden className="size-4" />}
          {etapa ? 'Guardar' : 'Agregar actividad'}
        </Boton>
        {/* Regla 10 en «Avisa»: se dice junto al botón qué pasa al guardarla fuera del plazo, y de quién es el paso. */}
        {/* Siempre puesta mientras la regla lo deja, para que el lector de pantalla la anuncie al aparecer. */}
        {actividad && plazoFlexible && plazo && (
          <p
            role="status"
            className={saleDelPlazo ? 'min-w-0 flex-1 basis-60 text-pretty text-xs text-aviso' : 'sr-only'}
            data-sale-del-plazo={saleDelPlazo ? '' : undefined}
          >
            {saleDelPlazo
              ? 'Sale del plazo de tu área. Se guarda marcada «Fuera del plazo del área», y a Recursos Humanos le llega el aviso para que decida si lo amplía.'
              : ''}
          </p>
        )}
        {porConfirmar && !actividad && (
          <p className="min-w-0 flex-1 basis-60 text-pretty text-xs text-texto-suave">Sigue por confirmar: Recursos Humanos la confirma o la ajusta.</p>
        )}
      </div>
      <Alerta error={error} mensaje={mensaje} aviso={aviso} />
    </form>
  )
}

/** Abrir en una ventana el formulario de actividad, o la corrección de una actividad o etapa del área. */
export function VentanaEtapaDeArea({
  padre,
  etapa,
  codigo,
  plazo,
  hoy,
  planos,
  elegidos,
  anulados,
  plazoFlexible,
  porConfirmar,
}: {
  padre?: { id: string; nombre: string }
  etapa?: EtapaEditable
  codigo?: string
  plazo?: { inicio: string | null; fin: string | null }
  hoy?: string
  planos?: readonly PlanoParaActividad[]
  elegidos?: readonly string[]
  anulados?: readonly { plano_id: string; numero: string | null; nombre: string | null }[]
  /** La regla 10 deja guardar la actividad fuera del plazo (ver `FormularioEtapaDeArea`). */
  plazoFlexible?: boolean
  /** La etapa que se corrige la armó el área y espera que Recursos Humanos la confirme. */
  porConfirmar?: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      {etapa ? (
        <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Corregir ${etapa.nombre}`}>
          <Pencil aria-hidden className="size-4" />
        </Boton>
      ) : (
        <Boton type="button" variante="contorno" tamano="sm" onClick={() => setAbierta(true)}>
          <ListPlus aria-hidden className="size-4" />
          Actividad
        </Boton>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={etapa ? `Corregir «${etapa.nombre}»` : `Actividad de «${padre?.nombre}»`}
        descripcion={[
          codigo ? `Unidad ${codigo}.` : null,
          etapa
            ? null
            : 'Lo que tu área va a hacer y en qué días. Conéctala a los planos de Diseño si te ayuda a ordenarte.',
        ].filter(Boolean).join(' ') || undefined}
        ancho="xl"
      >
        <FormularioEtapaDeArea
          padre={padre}
          etapa={etapa}
          plazo={plazo}
          hoy={hoy}
          planos={planos}
          elegidos={elegidos}
          anulados={anulados}
          alTerminar={() => setAbierta(false)}
          plazoFlexible={plazoFlexible}
          porConfirmar={porConfirmar}
        />
      </Ventana>
    </>
  )
}

/**
 * La etapa del área que Recursos Humanos todavía no dio (regla 9 de «Entre
 * áreas», entrega 5B): el supervisor la arma con su plazo y queda por
 * confirmar; debajo ya arma su cronograma. En la tarjeta del código va con el
 * código puesto y lo que falta dicho junto al botón; en el encabezado, para un
 * código que todavía no sale en la lista, pide el código. El aviso de lo que
 * pasó queda en su lugar, aunque el botón se vaya con la etapa ya armada.
 */
export function ArmarEtapaDeMiArea({
  codigo,
  areas,
  enLaTarjeta = false,
  irAlCodigo = false,
  codigoSugerido,
  codigos = [],
  otTerminadas,
}: {
  /** Las OT que Administración ya dio por terminadas, por código: la primera etapa las vuelve a abrir. `null` si no se pudo leer. */
  otTerminadas: OtsPorCodigo | null
  /** Sin él, la ventana pide el código interno. */
  codigo?: string
  /** El que pide la ventana sale ya escrito con lo buscado. */
  codigoSugerido?: string
  /** Los códigos que se ofrecen al escribirlo (los que tienen OT). */
  codigos?: readonly string[]
  /** Las áreas del supervisor que todavía no tienen etapa en el código; vacío, solo queda el aviso. */
  areas: readonly { id: string; nombre: string }[]
  enLaTarjeta?: boolean
  /**
   * Al armarla, lleva al código en «Por hacer»: desde el encabezado, o desde
   * «Terminados», donde la tarjeta se iría con la etapa recién armada.
   */
  irAlCodigo?: boolean
}) {
  const router = useRouter()
  const [abierta, setAbierta] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const linea = useRef<HTMLParagraphElement>(null)
  const escrito = useRef('')
  // El código que se está escribiendo en la ventana que lo pide: si su OT ya está terminada, se dice ahí mismo.
  const [tecleado, setTecleado] = useState(codigoSugerido ?? '')
  const suCodigo = normalizarCodigo(codigo ?? tecleado)
  // Si no se pudo leer, se dice con el código ya escrito: con la ventana recién abierta no se habla de ninguno.
  const porAbrir = areas.length === 0 || suCodigo === '' ? [] : otTerminadas === null ? null : (otTerminadas[suCodigo] ?? [])
  const reabre = loQueReabreLaPrimeraEtapa(porAbrir)
  const cerrar = () => setAbierta(false)
  // El código sale escrito con lo buscado en ese momento.
  const abrir = () => {
    setTecleado(codigoSugerido ?? '')
    setAbierta(true)
  }
  const va = irAlCodigo || !codigo
  const { alEnviar, enviando, error } = useEnvio(guardarEtapaDeArea, (r, desde) => {
    setAbierta(false)
    if (va) {
      // `armada=<código>`: la pantalla de ese código dice qué pasó, con el cursor en el aviso.
      // `reabrio`: las OT que volvieron a abrirse con ella, para decirlo ahí también.
      const reabrio = r.datos?.reabiertas ?? []
      const suya = codigo ?? escrito.current
      navegarSiEsDeLaPestana(router, `/planos?${new URLSearchParams({ q: suya, armada: suya, ...(reabrio.length > 0 && { reabrio: reabrio.join(',') }) })}`, desde, {
        dice: r.mensaje ?? 'Etapa armada, por confirmar.',
        enlace: 'Ver el código',
      })
      return
    }
    setMensaje(r.mensaje ?? 'Etapa armada, por confirmar.')
    // El botón se va con la etapa ya armada: el cursor va a lo que dice qué pasó.
    requestAnimationFrame(() => linea.current?.focus())
    // Al ponerse al día la página, la etapa nueva aparece encima y el aviso baja:
    // si sigue con el cursor, se trae otra vez a la vista (en el teléfono quedaba
    // bajo el borde).
    for (const ms of [400, 1200, 2500]) {
      setTimeout(() => {
        if (document.activeElement === linea.current) linea.current?.scrollIntoView({ block: 'nearest' })
      }, ms)
    }
  })
  const unaSola = areas.length === 1 ? areas[0] : null
  const llave = codigo ?? 'otro'
  // El código mal escrito lo dice junto a su campo, con el cursor en él; lo demás, al pie.
  const campoCodigo = useRef<HTMLInputElement>(null)
  const delCodigo = !codigo && error !== null && error.startsWith('Ninguna unidad tiene el código')
  useCursorAlRechazo(enviando, delCodigo ? error : null, () => campoCodigo.current)
  return (
    <div className={enLaTarjeta && areas.length > 0 ? 'space-y-2' : undefined} data-armar-etapa={codigo ?? ''}>
      {enLaTarjeta && areas.length > 0 && (
        <div className="flex flex-col gap-3 rounded-[var(--radius-base)] border border-dashed border-borde p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-pretty text-sm text-texto-suave">
            Recursos Humanos todavía no le dio a {unaSola ? unaSola.nombre : 'tus áreas'} una etapa en este código. Puedes armarla tú con su plazo: queda
            por confirmar, y ya armas tu cronograma debajo.
          </p>
          <Boton type="button" variante="contorno" tamano="sm" className="shrink-0" onClick={abrir}>
            <ListPlus aria-hidden className="size-4" />
            Armar la etapa de mi área
          </Boton>
        </div>
      )}
      {!enLaTarjeta && areas.length > 0 && (
        <Boton type="button" variante="secundario" tamano="sm" onClick={abrir}>
          <ListPlus aria-hidden className="size-4" />
          Armar la etapa de mi área
        </Boton>
      )}
      {/* Siempre puesta, para que se anuncie; con texto, se ve en verde. La que lleva al código no la necesita. */}
      {!va && (
        <p ref={linea} role="status" tabIndex={-1} className={mensaje ? 'scroll-mb-24 text-sm text-exito focus:outline-none' : 'sr-only'} data-etapa-armada>
          {mensaje}
        </p>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo="Armar la etapa de mi área"
        descripcion={
          codigo
            ? `Unidad ${codigo}. El plazo en que tu área hace su parte: Recursos Humanos la confirma, la ajusta o la quita.`
            : 'Para el código en que Recursos Humanos todavía no le dio una etapa a tu área. Recursos Humanos la confirma, la ajusta o la quita.'
        }
        ancho="lg"
      >
        <form
          onSubmit={(e) => {
            setMensaje('')
            escrito.current = String(new FormData(e.currentTarget).get('codigo') ?? '').trim()
            alEnviar(e)
          }}
          className="space-y-3"
        >
          <fieldset disabled={enviando} className="min-w-0 space-y-3">
            {codigo ? (
              <input type="hidden" name="codigo" value={codigo} />
            ) : (
              <Campo etiqueta="Código interno" htmlFor={`armar-etapa-codigo-${llave}`} requerido error={delCodigo ? (error ?? undefined) : undefined}>
                <Entrada
                  ref={campoCodigo}
                  id={`armar-etapa-codigo-${llave}`}
                  name="codigo"
                  maxLength={60}
                  autoComplete="off"
                  autoCapitalize="characters"
                  list={codigos.length > 0 ? `armar-etapa-codigos-${llave}` : undefined}
                  defaultValue={codigoSugerido}
                  onChange={(e) => setTecleado(e.target.value)}
                  placeholder="PLA_SR_O4_1_26/28"
                  required
                  className="font-mono"
                />
                {codigos.length > 0 && (
                  <datalist id={`armar-etapa-codigos-${llave}`}>
                    {codigos.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                )}
              </Campo>
            )}
            {/* Siempre puesta: al terminar de escribir el código, se anuncia. */}
            <p
              role="status"
              className={reabre ? 'rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-pretty text-sm text-aviso' : 'sr-only'}
              data-vuelve-a-abrir=""
            >
              {reabre}
            </p>
            {unaSola ? (
              <input type="hidden" name="area" value={unaSola.id} />
            ) : (
              <Campo etiqueta="Área" htmlFor={`armar-etapa-area-${llave}`} requerido>
                <Seleccion id={`armar-etapa-area-${llave}`} name="area" required defaultValue="">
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
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem]">
              <Campo etiqueta="Etapa" htmlFor={`armar-etapa-nombre-${llave}`} requerido>
                <Entrada id={`armar-etapa-nombre-${llave}`} name="nombre" maxLength={120} autoComplete="off" placeholder="Habilitado" required />
              </Campo>
              <Campo etiqueta="Empieza" htmlFor={`armar-etapa-inicio-${llave}`} requerido>
                <Entrada id={`armar-etapa-inicio-${llave}`} name="inicio_plan" type="date" required />
              </Campo>
              <Campo etiqueta="Tu área termina" htmlFor={`armar-etapa-fin-${llave}`} requerido>
                <Entrada id={`armar-etapa-fin-${llave}`} name="fin_plan" type="date" required />
              </Campo>
            </div>
          </fieldset>
          <PieDeVentana
            error={delCodigo ? null : error}
            enviando={enviando}
            alCancelar={cerrar}
            texto="Armar la etapa"
            nota="Queda por confirmar: a Recursos Humanos le llega el aviso y la confirma, la ajusta o la quita."
          />
        </form>
      </Ventana>
    </div>
  )
}

// ------------------------------------------------------------------ DXF

/** El mismo archivo elegido otra vez: su nombre, su peso y cuándo se guardó. */
const huellaDxf = (a: File) => `${a.name}|${a.size}|${a.lastModified}`

/**
 * Subir los DXF de un código para el corte: uno o varios .dxf sueltos, o el
 * comprimido (.zip, .rar o .7z), hasta 50 MB cada uno. Cada archivo sube
 * primero a `dxf-codigo/{id}.{ext}` y después se registra; si el registro
 * falla, ese archivo suelto se retira (ver `subirArchivoPrivado`). Los que se
 * eligen juntos van con el mismo envío y a Maestranza le llega
 * un solo aviso. Si uno falla a medio camino, volver a enviar no duplica los
 * que ya quedaron: cada archivo conserva su id hasta que el envío termina.
 */
export function CargarDxf({ codigo }: { codigo: string }) {
  const [envio, setEnvio] = useState(() => crypto.randomUUID())
  const ids = useRef(new Map<string, string>())
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [estado, setEstado] = useState<string | null>(null)
  // Quedó una parte del envío: la descripción se traba, para que lo que falta
  // entre en el mismo envío y el mismo aviso, con la misma descripción.
  const [aMedias, setAMedias] = useState(false)
  const router = useRouter()
  // Tras cargar, el formulario se arma de nuevo (vacío): el cursor vuelve a «Qué traen».
  const volverAlInicio = useRef(false)
  const nuevoEnvio = () => {
    ids.current = new Map()
    volverAlInicio.current = true
    setAMedias(false)
    setEnvio(crypto.randomUUID())
  }
  const { alEnviar, enviando, error } = useEnvio(
    async (_previo, datos) => {
      setMensaje(null)
      const archivos = datos.getAll('archivos').filter((a): a is File => a instanceof File && a.name !== '')
      if (archivos.length === 0) return { ok: false, error: 'Elige los .dxf, o el comprimido (.zip, .rar o .7z).' }
      if (archivos.length > MAXIMO_ARCHIVOS_DXF) {
        return { ok: false, error: `Son ${archivos.length} archivos y el tope es ${MAXIMO_ARCHIVOS_DXF} de una vez: súbelos en dos envíos.` }
      }
      for (const a of archivos) {
        if (!extensionDxf(a.name) || a.size < 1 || a.size > MAXIMO_MB_DXF * 1024 * 1024) {
          return { ok: false, error: `«${a.name}» no sirve: van .dxf, o comprimidos en .zip, .rar o .7z, de hasta ${MAXIMO_MB_DXF} MB cada uno.` }
        }
      }
      datos.delete('archivos')
      const quedaron: string[] = []
      try {
        for (const [i, archivo] of archivos.entries()) {
          const ext = extensionDxf(archivo.name)!
          const huella = huellaDxf(archivo)
          const id = ids.current.get(huella) ?? crypto.randomUUID()
          ids.current.set(huella, id)
          if (archivos.length > 1) setEstado(`Subiendo ${i + 1} de ${archivos.length}: ${archivo.name}`)
          const delArchivo = new FormData()
          for (const [k, v] of datos) delArchivo.set(k, v)
          delArchivo.set('id', id)
          delArchivo.set('envio', envio)
          delArchivo.set('nombre_archivo', archivo.name.trim().slice(0, 200))
          // La pantalla se repinta una vez, con el último: no una por archivo.
          if (i === archivos.length - 1) delArchivo.set('ultimo', '1')
          // Con su tipo puesto: el navegador manda el que trae el archivo, y para
          // el .dxf cada uno pone otro, o ninguno (Windows).
          const conTipo = new File([archivo], archivo.name, { type: TIPO_DXF[ext], lastModified: archivo.lastModified })
          const subir = () =>
            subirArchivoPrivado({
              bucket: BUCKET_DXF,
              ruta: rutaDxf(id, ext),
              archivo: conTipo,
              contentType: TIPO_DXF[ext],
              registrar: () => registrarDxf(null, delArchivo),
            })
          // Con alguno ya registrado, que entre otra cuenta en otra pestaña no
          // corta la cadena callada: se dice qué quedó y qué falta.
          const r = quedaron.length === 0 ? await subir() : await pasoTrasLoQueQuedo(subir)
          if (!r.ok && !yaEntroLaPrimeraVez(r.error)) {
            if (quedaron.length === 0) {
              if (!pudoHaberEntrado(r.error)) return { ok: false, error: archivos.length === 1 ? r.error : `No subió ninguno. «${archivo.name}»: ${r.error}` }
              // El primero pudo entrar: no se dice que no subió, y la descripción
              // se traba para que el reenvío vaya con la misma.
              setAMedias(true)
              refrescarSiEsDeLaPestana(router)
              return {
                ok: false,
                error:
                  archivos.length === 1
                    ? r.error
                    : `No llegó la respuesta de «${archivo.name}»: no se sabe si quedó. Vuelve a enviar ahora los ${archivos.length}, sin recargar: así no se repite ninguno.`,
              }
            }
            // No se promete que reenviar todo no repite: tras salir o recargar,
            // el envío es otro y los que ya quedaron saldrían dos veces.
            // Hasta cinco nombres: con un juego grande, el resto se cuenta.
            const nombres = (lista: string[]) => (lista.length > 5 ? `${lista.slice(0, 5).join(', ')} y ${lista.length - 5} más` : lista.join(', '))
            const pendientes = archivos.slice(i).map((a) => `«${a.name}»`)
            const yaQuedo = `${quedaron.length === 1 ? 'Quedó' : 'Quedaron'} ${quedaron.length} de ${archivos.length} (${nombres(quedaron)}).`
            const duda = pudoHaberEntrado(r.error)
            // En la pantalla: los elegidos siguen ahí y llevan el mismo id, así
            // que tocar otra vez no repite ninguno. Sin respuesta no se sabe si
            // entró: se dice así, con el mensaje que la pantalla reconoce.
            const lo = duda
              ? `No llegó la respuesta de «${archivo.name}»: no se sabe si quedó. ${yaQuedo} Vuelve a tocar «Cargar DXF» sin cambiar lo elegido ni recargar: los que ya quedaron no se repiten.`
              : `${yaQuedo} «${archivo.name}» no subió: ${r.error} Vuelve a tocar «Cargar DXF» sin cambiar lo elegido ni recargar: los que ya quedaron no se repiten.`
            // Si ya se fue de la pantalla, lo elegido se perdió: que elija solo lo que falta.
            const arriba = `${duda ? `De «${archivo.name}» no se sabe si quedó. ` : ''}${yaQuedo} Elige solo los que faltan: ${nombres(pendientes)}.`
            setAMedias(true)
            // Los que quedaron se ven en la lista ya: la pantalla se repinta sola solo con el último.
            refrescarSiEsDeLaPestana(router)
            return { ok: false, error: lo, arriba }
          }
          quedaron.push(`«${archivo.name}»`)
        }
      } finally {
        setEstado(null)
      }
      return {
        ok: true,
        mensaje:
          archivos.length === 1
            ? 'DXF cargado. Al supervisor de Maestranza le llegó el aviso.'
            : `${archivos.length} archivos cargados. Al supervisor de Maestranza le llegó un aviso con todos.`,
      }
    },
    (r) => {
      setMensaje(r.mensaje ?? 'DXF cargados.')
      nuevoEnvio()
    },
    { alYaEntrar: nuevoEnvio, siSeVa: { que: 'los DXF', enlace: 'Volver a los DXF' } },
  )
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  // Cuando el formulario nuevo deja de estar trabado: el campo apagado no toma el cursor.
  useEffect(() => {
    if (!volverAlInicio.current || enviando) return
    volverAlInicio.current = false
    document.getElementById('dxf-descripcion')?.focus()
  }, [envio, enviando])
  return (
    <div className="grid gap-3">
    <form key={envio} onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="codigo" value={codigo} />
      <Campo etiqueta="Qué traen" htmlFor="dxf-descripcion" requerido>
        <Entrada
          id="dxf-descripcion"
          name="descripcion"
          maxLength={200}
          autoComplete="off"
          placeholder="Corte de planchas del cajón"
          required
          disabled={enviando}
          readOnly={aMedias}
          className={aMedias ? 'bg-superficie-2' : undefined}
          aria-describedby={aMedias ? 'dxf-a-medias' : undefined}
        />
        {aMedias && (
          <p id="dxf-a-medias" className="mt-1 text-xs text-texto-suave">
            Lo que falta entra con esta misma descripción, en el mismo aviso.
          </p>
        )}
      </Campo>
      <Campo etiqueta="Archivos DXF" htmlFor="dxf-archivos" requerido>
        <ElegirArchivos
          id="dxf-archivos"
          name="archivos"
          accept={ACEPTA_DXF}
          hastaMb={MAXIMO_MB_DXF}
          hasta={MAXIMO_ARCHIVOS_DXF}
          required
          disabled={enviando}
        />
      </Campo>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Boton type="submit" cargando={enviando}>
          <FileArchive aria-hidden className="size-4" />
          Cargar DXF
        </Boton>
      </div>
    </form>
    {/* Fuera del formulario, que se arma de nuevo al terminar: así se anuncia. */}
    <p aria-live="polite" className="text-sm text-texto-suave wrap-anywhere empty:hidden">
      {estado}
    </p>
    <Alerta error={error} mensaje={mensaje} aviso={aviso} />
    </div>
  )
}

/** Quitar de una vez todos los archivos de un envío que se subió por error. */
export function QuitarEnvioDxf({ envio, descripcion, cuantos }: { envio: string; descripcion: string; cuantos: number }) {
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarEnvioDxf, () => setAbierta(false), deLaFila(envio, `lo de quitar los ${cuantos} DXF de «${descripcion}»`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" className="shrink-0" onClick={() => setAbierta(true)} aria-label={`Quitar los ${cuantos} de «${descripcion}»`}>
        <Trash2 aria-hidden className="size-4" />
        Quitar los {cuantos}
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Quitar los ${cuantos} archivos`}
        detalle={`«${descripcion}» deja de verse en Maestranza, con sus ${cuantos} archivos. Queda en el historial.`}
        trabajando={enviando}
        error={error}
        alConfirmar={() => {
          const datos = new FormData()
          datos.set('envio', envio)
          ejecutar(datos)
        }}
      />
    </>
  )
}

export function QuitarDxf({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarDxf, () => setAbierta(false), deLaFila(id, `lo de quitar el DXF «${nombre}»`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar ${nombre}`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar el DXF"
        detalle={`«${nombre}» deja de verse en Maestranza. Queda en el historial.`}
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

// ------------------------------------------------------------------ Ficha técnica

const ACEPTA_FICHA = 'application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png'

const MAXIMO_FICHAS = 8

/**
 * Adjuntar a la OT la ficha técnica de la unidad, en sus dos partes: las
 * **medidas generales** (largo, ancho y alto) y las **vistas** (frontal,
 * lateral, posterior y superior), en PDF o en foto. La adjunta Diseño; con ellas se hacen
 * los logos y los trámites (observación de Diseño, 2026-12-02; migración
 * 20261203200000). Van a la orden como sus otros archivos (`ot_adjuntos`).
 *
 * Suben uno tras otro. Cada archivo lleva su id hasta que entraron todos,
 * también si la ventana se cierra y se vuelve a abrir: volver a tocar «Adjuntar»
 * no repite el que ya quedó (misma ruta), como en los DXF. Si la pantalla se
 * recargó y los ids se perdieron, lo ataja la acción: el mismo archivo de la
 * misma persona en la misma parte no se anota dos veces. Con archivos en camino
 * la ventana no se cierra: lo que no subió se dice en ella.
 */
export function SubirFicha({
  ordenId,
  numero,
  faltan,
  completaEn = null,
}: {
  ordenId: string
  numero: string
  faltan?: string | null
  /** Otra OT del código que ya tiene la ficha completa: la ficha es de la unidad. */
  completaEn?: string | null
}) {
  const [abierta, setAbierta] = useState(false)
  const [estado, setEstado] = useState<string | null>(null)
  const router = useRouter()
  const ids = useRef(new Map<string, string>())
  const quedaron = useRef(new Set<string>())
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    async (_previo, datos) => {
      const elegidos = ORDEN_DE_PARTES.flatMap((parte) =>
        datos
          .getAll(parte)
          .filter((a): a is File => a instanceof File && a.name !== '')
          .map((archivo) => ({ parte, archivo, huella: `${parte}|${archivo.name}|${archivo.size}|${archivo.lastModified}` })),
      )
      try {
        if (elegidos.length === 0) return { ok: false, error: 'Elige al menos un archivo: las medidas generales o las vistas.' }
        // El tope es por parte, como lo dice cada campo.
        const pasada = ORDEN_DE_PARTES.find((parte) => elegidos.filter((e) => e.parte === parte).length > MAXIMO_FICHAS)
        if (pasada) {
          const son = elegidos.filter((e) => e.parte === pasada).length
          return {
            ok: false,
            error: `Son ${son} archivos de ${PARTES_DE_FICHA[pasada].falta} y el tope es ${MAXIMO_FICHAS} de una vez: adjúntalos en dos envíos.`,
          }
        }
        const listos: string[] = []
        // Los que ya estaban anotados (mismo nombre y tamaño, por la misma persona) y no se repitieron.
        const yaEstaban: string[] = []
        let copiaSinConfirmar = false
        for (const [i, e] of elegidos.entries()) {
          const nombre = `«${e.archivo.name}»`
          if (quedaron.current.has(e.huella)) {
            listos.push(nombre)
            continue
          }
          const id = ids.current.get(e.huella) ?? crypto.randomUUID()
          ids.current.set(e.huella, id)
          setEstado(elegidos.length > 1 ? `Subiendo ${i + 1} de ${elegidos.length}: ${e.archivo.name}` : `Subiendo ${e.archivo.name}`)
          const subir = () => subirParteDeFicha(ordenId, e.archivo, e.parte, id, i === elegidos.length - 1)
          const r = listos.length + yaEstaban.length === 0 ? await subir() : await pasoTrasLoQueQuedo(subir)
          if (!r.ok && !yaEntroLaPrimeraVez(r.error)) {
            const duda = pudoHaberEntrado(r.error)
            const este = duda ? `No llegó la respuesta de ${nombre}: no se sabe si quedó.` : `${nombre} no subió: ${r.error}`
            if (listos.length === 0 && elegidos.length === 1) return r
            const yaQuedo =
              (listos.length === 0 ? '' : ` ${listos.length === 1 ? 'Ya quedó' : 'Ya quedaron'} ${listos.join(', ')}.`) +
              (yaEstaban.length === 0 ? '' : ` ${yaEstaban.join(', ')} ya ${yaEstaban.length === 1 ? 'estaba' : 'estaban'} en la ficha y no se ${yaEstaban.length === 1 ? 'repitió' : 'repitieron'}.`)
            // Los que venían después no se llegaron a enviar: se dicen, para que nadie crea que subieron.
            const sinEnviar = elegidos.slice(i + 1).map((x) => `«${x.archivo.name}»`).join(', ')
            const noSeEnviaron = sinEnviar ? ` No se ${elegidos.length - i - 1 === 1 ? 'llegó a enviar' : 'llegaron a enviar'} ${sinEnviar}.` : ''
            // El que quedó en duda no va entre «los que faltan»: elegirlo otra vez sin mirar lo repetiría.
            const pendientes = elegidos.slice(duda ? i + 1 : i).map((x) => `«${x.archivo.name}»`).join(', ')
            const enDuda = duda ? `De ${nombre} no se sabe si quedó: mira si ya está en la ficha de la OT antes de elegirlo otra vez.` : ''
            // Los que quedaron se ven ya en su parte de la ficha.
            if (listos.length > 0) refrescarSiEsDeLaPestana(router)
            return {
              ok: false,
              error: `${este}${yaQuedo}${noSeEnviaron} Vuelve a tocar «Adjuntar» sin cambiar lo elegido: los que ya quedaron no se repiten.`,
              // Si ya se fue de la pantalla, lo elegido se perdió: que elija solo lo que falta.
              arriba:
                listos.length > 0 || duda ? `${enDuda}${yaQuedo}${pendientes ? ` Elige solo los que faltan: ${pendientes}.` : ''}`.trim() : undefined,
            }
          }
          // El que ya estaba no se da por hecho ni se recuerda: si vuelven a tocar
          // «Adjuntar», se pregunta otra vez y la respuesta es la misma, no «guardado».
          if (r.ok && r.datos?.yaEstaba) {
            yaEstaban.push(nombre)
            copiaSinConfirmar ||= r.datos.copiaSinConfirmar
            continue
          }
          quedaron.current.add(e.huella)
          listos.push(nombre)
        }
        // El último pudo haber quedado en el intento de antes, y solo él repinta.
        refrescarSiEsDeLaPestana(router)
        // Alguno ya estaba y no se repitió: se dice y la ventana no se cierra. No es
        // «guardado»: si era una versión corregida con el mismo nombre, tiene que
        // quitar primero la anterior.
        if (yaEstaban.length > 0) {
          const nuevos = listos.length
          return {
            ok: false,
            error: `${yaEstaban.join(', ')} ya ${yaEstaban.length === 1 ? 'estaba' : 'estaban'} en la ficha de esta OT, con el mismo nombre y tamaño: no se ${yaEstaban.length === 1 ? 'repitió' : 'repitieron'}.${
              nuevos > 0 ? ` ${nuevos === 1 ? 'El otro archivo quedó guardado' : `Los otros ${nuevos} quedaron guardados`}.` : ''
            } Si es una versión corregida, quita primero la anterior y adjúntala otra vez.${
              copiaSinConfirmar ? ' No se pudo confirmar que la copia que se acaba de subir se retiró: avisa al administrador.' : ''
            }`,
          }
        }
        // Entraron todos: lo que se elija después es otro envío. Mientras no se sepa
        // si un archivo quedó, su id se guarda —también al cerrar y volver a abrir—
        // para que el mismo archivo vaya a la misma ruta y no entre dos veces.
        ids.current = new Map()
        quedaron.current = new Set()
        return {
          ok: true,
          mensaje: elegidos.length === 1 ? 'Archivo de la ficha técnica guardado en la orden.' : `${elegidos.length} archivos de la ficha técnica guardados en la orden.`,
        }
      } finally {
        setEstado(null)
      }
    },
    () => setAbierta(false),
    { siSeVa: { que: 'la ficha técnica', enlace: 'Volver al código' } },
  )
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => {
          limpiar()
          // Los ids no se renuevan al abrir: si del envío de antes no se supo si un
          // archivo quedó, elegirlo otra vez va a la misma ruta y la base lo reconoce.
          // Lo que sí se olvida es qué se dio por hecho: se vuelve a preguntar.
          quedaron.current = new Set()
          setAbierta(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Adjuntar ficha técnica
      </Boton>
      <Ventana
        abierta={abierta}
        // Con archivos en camino no se cierra: lo que no subió se dice aquí, y cerrada no lo leería nadie.
        alCerrar={() => {
          if (!enviando) setAbierta(false)
        }}
        titulo={`Ficha técnica · OT ${numero}`}
        descripcion={
          !faltan
            ? 'Esta OT ya tiene las medidas generales y las vistas. Puedes sumar otro archivo.'
            : completaEn
              ? `La ficha de la unidad ya está completa en la OT ${completaEn}. Puedes adjuntarla también en esta.`
              : `A esta OT le faltan ${faltan}. Son para hacer los logos y los trámites.`
        }
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <p className="text-xs text-texto-suave">En PDF o en foto (JPG o PNG). Puedes elegir varios archivos en cada parte.</p>
          {ORDEN_DE_PARTES.map((parte) => (
            <Campo
              key={parte}
              etiqueta={PARTES_DE_FICHA[parte].etiqueta}
              htmlFor={`ficha-${parte}-${ordenId}`}
              ayuda={PARTES_DE_FICHA[parte].lleva}
              ayudaEnIcono={false}
            >
              <ElegirArchivos
                id={`ficha-${parte}-${ordenId}`}
                name={parte}
                texto={parte === 'MEDIDAS' ? 'Elegir los archivos de las medidas' : 'Elegir los archivos de las vistas'}
                accept={ACEPTA_FICHA}
                hastaMb={MAXIMO_ADJUNTO_MB}
                hasta={MAXIMO_FICHAS}
                disabled={enviando}
                // Lo que decía el envío de antes ya no vale para lo que se elige ahora.
                alElegir={limpiar}
              />
            </Campo>
          ))}
          <PieDeVentana
            error={error}
            enviando={enviando}
            alCancelar={() => {
              if (!enviando) setAbierta(false)
            }}
            texto="Adjuntar"
          />
        </form>
        {/* Fuera del formulario y siempre montada: así se anuncia cada archivo. */}
        <p aria-live="polite" className={enviando ? 'mt-2 text-sm text-texto-suave wrap-anywhere' : 'sr-only'}>
          {enviando ? `${estado ?? 'Subiendo…'} Espera a que termine para cerrar.` : null}
        </p>
      </Ventana>
    </>
  )
}

const FICHA_QUITADA = 'mw:ficha-quitada'

/**
 * El grupo «Ficha técnica» de una OT. Al quitar un archivo, su tacho se va con
 * él: el foco vuelve al grupo cuando la lista ya se repintó, y se dice qué se
 * quitó (antes caía al cuerpo de la página y nadie lo anunciaba).
 */
export function GrupoDeFicha({
  ordenId,
  etiqueta,
  archivos,
  children,
}: {
  ordenId: string
  etiqueta: string
  archivos: number
  children: React.ReactNode
}) {
  const grupo = useRef<HTMLDivElement>(null)
  const porEnfocar = useRef(false)
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    const alQuitar = (e: Event) => {
      const d = (e as CustomEvent<{ ordenId: string; texto: string }>).detail
      if (d?.ordenId !== ordenId) return
      porEnfocar.current = true
      setAviso(d.texto)
    }
    window.addEventListener(FICHA_QUITADA, alQuitar)
    return () => window.removeEventListener(FICHA_QUITADA, alQuitar)
  }, [ordenId])
  useEffect(() => {
    if (!porEnfocar.current) return
    porEnfocar.current = false
    grupo.current?.focus()
  }, [archivos])
  return (
    <div
      ref={grupo}
      tabIndex={-1}
      role="group"
      aria-label={etiqueta}
      className="space-y-1.5 rounded-[var(--radius-base)] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acento"
    >
      {children}
      <p role="status" className="sr-only">
        {aviso}
      </p>
    </div>
  )
}

export function QuitarFicha({
  id,
  ordenId,
  nombre,
  parte,
  unico,
}: {
  id: string
  ordenId: string
  nombre: string
  parte: string | null
  /** Es el único archivo de su parte: al quitarlo, la parte vuelve a faltar. */
  unico: boolean
}) {
  const deQue = esParteDeFicha(parte) ? PARTES_DE_FICHA[parte].falta : 'la ficha técnica'
  const [abierta, setAbierta] = useState(false)
  const { ejecutar, enviando, error } = useAccion(quitarAdjunto, () => {
    setAbierta(false)
    window.dispatchEvent(
      new CustomEvent(FICHA_QUITADA, { detail: { ordenId, texto: `Se quitó «${nombre}» de ${deQue}.${unico ? ` A esta OT le faltan ${deQue}.` : ''}` } }),
    )
  }, deLaFila(id, `lo de quitar «${nombre}» de ${deQue}`))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="icono" onClick={() => setAbierta(true)} aria-label={`Quitar «${nombre}» de ${deQue}`}>
        <Trash2 aria-hidden className="size-4" />
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar un archivo de la ficha técnica"
        detalle={`${
          unico
            ? `«${nombre}» es el único archivo de ${deQue} de esta OT: al quitarlo, a esta OT le vuelven a faltar ${deQue}.`
            : `«${nombre}» sale de ${deQue} de esta OT.`
        } Si te equivocaste de archivo, adjunta el correcto después.`}
        trabajando={enviando}
        error={error}
        alConfirmar={() => {
          const datos = new FormData()
          datos.set('id', id)
          datos.set('orden_id', ordenId)
          ejecutar(datos)
        }}
      />
    </>
  )
}
