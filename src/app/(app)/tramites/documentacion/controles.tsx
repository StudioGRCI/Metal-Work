'use client'

import { FilePlus2, FileUp, PencilLine, Undo2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirDocumentoUnidad } from '@/lib/archivos-documentos-unidad'
import type { HojaDeUnidad, UnidadParaDocumentar } from '@/lib/datos/documentacion-unidad'
import {
  ACTIVIDAD,
  ACTIVIDADES,
  avisoDelVin,
  CLASE_DOCUMENTO,
  campoDelRechazo,
  MAXIMO_MB_DOCUMENTOS_UNIDAD,
  type Actividad,
  type ClaseDocumento,
} from '@/lib/dominio/documentacion-unidad'
import { refrescarSiEsDeLaPestana, useCursorAlRechazo, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { cn } from '@/lib/utils'

import { OPCION, RADIO } from '../[id]/controles'
import { adjuntarDocumento, guardarHoja, retirarDocumento } from './acciones'

/*
 * La ficha de la documentación de una unidad (observaciones de Administración,
 * entrega 9): la hoja «Datos para documentación de unidad», sus documentos y
 * lo que se retira. El verde de cada envío se dice fuera de la ventana, en la
 * tarjeta de su botón (`AvisoDeLaUnidad`).
 */

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'

const CLAVES_DE_AVISO = { hoja: 'documentacion:aviso:hoja', documentos: 'documentacion:aviso:documentos' } as const
type DondeAvisa = keyof typeof CLAVES_DE_AVISO

/** Decir el aviso en su sitio y callar el otro: habla solo lo último que se hizo. */
function useAvisoDeLaUnidad(donde: DondeAvisa) {
  const [, enHoja] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO.hoja, null)
  const [, enDocumentos] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO.documentos, null)
  return useCallback(
    (mensaje: string | null) => {
      enHoja(donde === 'hoja' ? mensaje : null)
      enDocumentos(donde === 'documentos' ? mensaje : null)
    },
    [donde, enHoja, enDocumentos],
  )
}

export function AvisoDeLaUnidad({ donde, className }: { donde: DondeAvisa; className?: string }) {
  const [aviso] = useEstadoCompartido<string | null>(CLAVES_DE_AVISO[donde], null)
  // Montada siempre: el verde que nace con su texto no lo oye el lector.
  return (
    <p role="status" className={aviso ? cn('text-sm text-exito', className) : 'sr-only'} data-aviso={donde}>
      {aviso}
    </p>
  )
}

/** «ABC-123 · M-0045 · Furgón · CLIENTE». */
function nombreParaElegir(u: UnidadParaDocumentar) {
  return [u.placa ?? 'Sin placa', u.codigo_interno, u.carroceria].filter(Boolean).join(' · ')
}

/**
 * Abrir la hoja de una unidad que todavía no la tiene (o cualquiera): el
 * Tramitador para registrarla, Contabilidad para subir la factura de Metal Work.
 */
export function AbrirUnidad({ unidades, registra }: { unidades: UnidadParaDocumentar[]; registra: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [unidad, setUnidad] = useState('')
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  return (
    <>
      <Boton
        type="button"
        data-accion="abrir-unidad"
        onClick={() => {
          setUnidad('')
          setError(null)
          setAbierta(true)
        }}
      >
        <FilePlus2 aria-hidden className="size-4" />
        {registra ? 'Registrar la hoja de una unidad' : 'Abrir una unidad'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={registra ? 'Registrar la hoja de una unidad' : 'Abrir una unidad'}
        descripcion={
          registra
            ? 'Elige la unidad: se abre su ficha para llenar la hoja y subir sus documentos.'
            : 'Elige la unidad para subir su factura de Metal Work o su tarjeta de propiedad.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!unidad) {
              setError('Elige la unidad.')
              return
            }
            router.push(`/tramites/documentacion/${unidad}`)
          }}
        >
          <Campo etiqueta="Unidad" htmlFor="documentacion-unidad" requerido error={error ?? undefined}>
            <SeleccionBuscable
              id="documentacion-unidad"
              requerido
              marcador="Elige la unidad"
              marcadorBusqueda="Placa, código interno o cliente…"
              valor={unidad}
              onChange={(v) => {
                setUnidad(v)
                setError(null)
              }}
              opciones={unidades.map((u) => ({
                valor: u.id,
                etiqueta: nombreParaElegir(u),
                detalle: [u.cliente, u.tiene_hoja ? 'Ya tiene hoja' : null].filter(Boolean).join(' · ') || null,
              }))}
            />
          </Campo>
          <PieDeVentana error={null} enviando={false} alCancelar={() => setAbierta(false)} texto="Abrir su ficha" />
        </form>
      </Ventana>
    </>
  )
}

/** Un campo de texto de la hoja, con su error si el rechazo habla de él. */
function CampoDeLaHoja({
  nombre,
  etiqueta,
  valor,
  error,
  ayuda,
  requerido,
  className,
  ...resto
}: {
  nombre: string
  etiqueta: string
  valor: string | number | null | undefined
  error: string | null
  ayuda?: string
  requerido?: boolean
  className?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'name' | 'defaultValue' | 'id'>) {
  return (
    <Campo etiqueta={etiqueta} htmlFor={`hoja-${nombre}`} requerido={requerido} ayuda={ayuda} ayudaEnIcono={false} error={error ?? undefined} className={className}>
      <Entrada
        id={`hoja-${nombre}`}
        name={nombre}
        defaultValue={valor ?? ''}
        required={requerido}
        aria-invalid={error ? true : undefined}
        autoComplete="off"
        {...resto}
      />
    </Campo>
  )
}

/**
 * Los tipos de Unidades que son de un chasis y se proponen como tipo de origen,
 * con su código tal cual (sin tilde). VOLQUETE o FURGON dicen cómo queda la
 * unidad terminada, no lo que trajo el cliente: ahí el campo va vacío.
 */
const TIPOS_DE_CHASIS: readonly string[] = ['CAMION', 'TRACTO', 'SEMIRREMOLQUE', 'REMOLQUE']

const GRUPO = 'space-y-3 rounded-[var(--radius-base)] border border-borde p-3'
const TITULO_GRUPO = 'text-xs font-semibold uppercase tracking-wide text-texto-suave'

/** El Tramitador registra la hoja de la unidad o la corrige. */
export function EditarHoja({ hoja, hoy }: { hoja: HojaDeUnidad; hoy: string }) {
  const nueva = !hoja.hoja_id
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const setAviso = useAvisoDeLaUnidad('hoja')
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    guardarHoja,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? 'Hoja de la unidad guardada.')
    },
    // Registrarla o corregirla cambia lo que la ficha muestra (la hoja, «Faltan…»):
    // fijo, para que no cambie a medio envío cuando la hoja nueva pasa a existir.
    { corrige: true, documento: `hoja:${hoja.unidad_id}` },
  )
  const campoMalo = error ? campoDelRechazo(error) : null
  useCursorAlRechazo(
    enviando,
    error,
    useCallback(() => document.getElementById(campoMalo ? `hoja-${campoMalo}` : 'error-hoja'), [campoMalo]),
  )
  return (
    <>
      <Boton
        type="button"
        variante={nueva ? 'primario' : 'secundario'}
        data-accion="editar-hoja"
        onClick={() => {
          limpiar()
          setAviso(null)
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <PencilLine aria-hidden className="size-4" />
        {nueva ? 'Registrar la hoja' : 'Corregir la hoja'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        ancho="lg"
        titulo={nueva ? 'Registrar la hoja de la unidad' : 'Corregir la hoja de la unidad'}
        descripcion="Los datos para la placa, la plaqueta, la tarjeta y los certificados, y lo que pide el reporte de PRODUCE. Se guarda en mayúsculas."
      >
        <form key={vez} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="unidad_id" value={hoja.unidad_id} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            <CamposDeLaHoja hoja={hoja} hoy={hoy} error={error} campoMalo={campoMalo} />
          </fieldset>
          <PieDeVentana error={campoMalo ? null : error} idError="error-hoja" enviando={enviando} alCancelar={() => setAbierta(false)} texto="Guardar la hoja" />
        </form>
      </Ventana>
    </>
  )
}

function CamposDeLaHoja({ hoja: h, hoy, error, campoMalo }: { hoja: HojaDeUnidad; hoy: string; error: string | null; campoMalo: string | null }) {
  const nueva = !h.hoja_id
  const [actividad, setActividad] = useState<Actividad | ''>((h.actividad as Actividad | null) ?? '')
  const [requiere, setRequiere] = useState(h.requiere_modificacion)
  const [vin, setVin] = useState(h.vin ?? '')
  const [vinTocado, setVinTocado] = useState(false)
  const errorDe = (campo: string) => (campoMalo === campo ? error : null)
  const avisoVin = vinTocado ? avisoDelVin(vin) : null
  const fabrica = actividad === 'FABRICACION'
  // Para una hoja nueva, lo que la unidad ya dice: no se escribe dos veces.
  const deLaUnidad = <T,>(guardado: T | null, unidad: T | null) => (nueva ? (guardado ?? unidad) : guardado)
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-texto-suave">
          Qué se hizo<span className="ml-0.5 text-peligro">*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ACTIVIDADES.map((valor, i) => (
            <label key={valor} className={OPCION}>
              <input
                id={i === 0 ? 'hoja-actividad' : undefined}
                type="radio"
                name="actividad"
                value={valor}
                required
                checked={actividad === valor}
                onChange={() => setActividad(valor)}
                className={RADIO}
              />
              <span>
                <span className="font-medium">{ACTIVIDAD[valor].etiqueta}</span>
                <span className="block text-xs text-texto-suave">{ACTIVIDAD[valor].descripcion}</span>
              </span>
            </label>
          ))}
        </div>
        {errorDe('actividad') && (
          <p role="alert" className="text-xs text-peligro">
            {errorDe('actividad')}
          </p>
        )}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <CampoDeLaHoja
          nombre="producto"
          etiqueta="Producto"
          requerido
          valor={h.producto}
          error={errorDe('producto')}
          minLength={3}
          maxLength={200}
          placeholder="01 REMOLQUE TOLVA VOLQUETE DE 24M3"
        />
        <CampoDeLaHoja
          nombre="fecha"
          etiqueta={fabrica ? 'Fecha de fabricación' : 'Fecha de montaje'}
          requerido
          type="date"
          valor={h.fecha ?? hoy}
          error={errorDe('fecha')}
          min="2000-01-01"
          max="2100-12-31"
          ayuda="Decide el trimestre de PRODUCE."
        />
      </div>

      <section className={GRUPO} aria-labelledby="hoja-grupo-vehiculo">
        <h3 id="hoja-grupo-vehiculo" className={TITULO_GRUPO}>
          {fabrica ? 'El vehículo fabricado' : 'El vehículo después del montaje'}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <CampoDeLaHoja nombre="tipo_vehiculo" etiqueta="Tipo de vehículo" valor={deLaUnidad(h.tipo_vehiculo, h.tipo_vehiculo_unidad)} error={errorDe('tipo_vehiculo')} maxLength={60} placeholder="SEMIRREMOLQUE" />
          <CampoDeLaHoja nombre="categoria" etiqueta="Categoría" valor={h.categoria} error={errorDe('categoria')} maxLength={3} placeholder="O4" ayuda="Como en la tarjeta: N3, O4…" />
          <CampoDeLaHoja nombre="carroceria" etiqueta="Carrocería" valor={deLaUnidad(h.carroceria, h.carroceria_catalogo)} error={errorDe('carroceria')} maxLength={80} placeholder="VOLQUETE" />
          <CampoDeLaHoja nombre="marca" etiqueta="Marca" valor={h.marca ?? (nueva && fabrica ? 'METAL WORK' : null)} error={errorDe('marca')} maxLength={60} placeholder="METAL WORK" />
          <CampoDeLaHoja nombre="modelo" etiqueta="Modelo" valor={h.modelo} error={errorDe('modelo')} maxLength={60} placeholder="NACIONAL" />
          <CampoDeLaHoja nombre="color" etiqueta="Color" valor={deLaUnidad(h.color, h.unidad_color)} error={errorDe('color')} maxLength={60} placeholder="ROJO" />
        </div>
      </section>

      {actividad !== '' && !fabrica && (
        <section className={GRUPO} aria-labelledby="hoja-grupo-origen">
          <h3 id="hoja-grupo-origen" className={TITULO_GRUPO}>
            El vehículo antes del {actividad === 'MONTAJE' ? 'montaje: el chasis que trajo el cliente' : 'cambio'}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoDeLaHoja
              nombre="tipo_origen"
              etiqueta="Tipo de origen"
              valor={deLaUnidad(h.tipo_origen, TIPOS_DE_CHASIS.includes(h.tipo_vehiculo_unidad ?? '') ? h.tipo_vehiculo_unidad : null)}
              error={errorDe('tipo_origen')}
              maxLength={60}
              ayuda="Como en la tarjeta del chasis: CAMION, TRACTO…"
            />
            <CampoDeLaHoja nombre="categoria_origen" etiqueta="Categoría de origen" valor={h.categoria_origen} error={errorDe('categoria_origen')} maxLength={3} placeholder="N3" ayuda="Como en su tarjeta: N3, O4…" />
            <CampoDeLaHoja nombre="marca_origen" etiqueta="Marca de origen" valor={deLaUnidad(h.marca_origen, h.unidad_marca)} error={errorDe('marca_origen')} maxLength={60} placeholder="INTERNATIONAL" />
            <CampoDeLaHoja nombre="modelo_origen" etiqueta="Modelo de origen" valor={deLaUnidad(h.modelo_origen, h.unidad_modelo)} error={errorDe('modelo_origen')} maxLength={60} placeholder="7600" />
            <CampoDeLaHoja nombre="ejes_origen" etiqueta="N.° de ejes de origen" type="number" inputMode="numeric" min={1} max={12} valor={h.ejes_origen} error={errorDe('ejes_origen')} />
            <CampoDeLaHoja nombre="ruedas_origen" etiqueta="N.° de ruedas de origen" type="number" inputMode="numeric" min={2} max={60} valor={h.ruedas_origen} error={errorDe('ruedas_origen')} />
            <CampoDeLaHoja
              nombre="anio_fabricacion"
              etiqueta="Año de fabricación"
              type="number"
              inputMode="numeric"
              min={1950}
              max={2100}
              valor={deLaUnidad(h.anio_fabricacion, h.unidad_anio)}
              error={errorDe('anio_fabricacion')}
            />
            <CampoDeLaHoja
              nombre="anio_modificacion"
              etiqueta="Año de modificación"
              type="number"
              inputMode="numeric"
              min={1950}
              max={2100}
              valor={h.anio_modificacion ?? (nueva ? Number(hoy.slice(0, 4)) : null)}
              error={errorDe('anio_modificacion')}
            />
          </div>
        </section>
      )}

      <section className={GRUPO} aria-labelledby="hoja-grupo-medidas">
        <h3 id="hoja-grupo-medidas" className={TITULO_GRUPO}>
          Medidas y pesos
        </h3>
        <div className="grid grid-cols-3 gap-3">
          <CampoDeLaHoja nombre="largo_m" etiqueta="Largo (m)" valor={h.largo_m} error={errorDe('largo_m')} inputMode="decimal" placeholder="9.20" />
          <CampoDeLaHoja nombre="ancho_m" etiqueta="Ancho (m)" valor={h.ancho_m} error={errorDe('ancho_m')} inputMode="decimal" placeholder="2.60" />
          <CampoDeLaHoja nombre="alto_m" etiqueta="Alto (m)" valor={h.alto_m} error={errorDe('alto_m')} inputMode="decimal" placeholder="3.90" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoDeLaHoja nombre="peso_bruto_kg" etiqueta="Peso bruto (kg)" valor={h.peso_bruto_kg} error={errorDe('peso_bruto_kg')} inputMode="numeric" placeholder="46000" />
          <CampoDeLaHoja
            nombre="peso_neto_kg"
            etiqueta="Peso neto (kg)"
            valor={h.peso_neto_kg}
            error={errorDe('peso_neto_kg')}
            inputMode="numeric"
            placeholder="8000"
            ayuda="La carga útil sale sola: bruto menos neto."
          />
        </div>
      </section>

      <section className={GRUPO} aria-labelledby="hoja-grupo-rodaje">
        <h3 id="hoja-grupo-rodaje" className={TITULO_GRUPO}>
          VIN y rodaje
        </h3>
        <Campo
          etiqueta={fabrica ? 'VIN asignado' : 'VIN de origen'}
          htmlFor="hoja-vin"
          ayuda="17 caracteres exactos, letras y números sin I, O ni Q. Si todavía no se asigna, déjalo vacío."
          ayudaEnIcono={false}
          error={errorDe('vin') ?? avisoVin ?? undefined}
        >
          <Entrada
            id="hoja-vin"
            name="vin"
            value={vin}
            onChange={(e) => setVin(e.target.value.toUpperCase())}
            onBlur={() => setVinTocado(true)}
            maxLength={21}
            autoComplete="off"
            spellCheck={false}
            className="font-mono tracking-wider"
            aria-invalid={errorDe('vin') || avisoVin ? true : undefined}
          />
        </Campo>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoDeLaHoja nombre="ejes" etiqueta="N.° de ejes" type="number" inputMode="numeric" min={1} max={12} valor={h.ejes} error={errorDe('ejes')} />
          <CampoDeLaHoja nombre="ruedas" etiqueta="N.° de ruedas" type="number" inputMode="numeric" min={2} max={60} valor={h.ruedas} error={errorDe('ruedas')} />
          <CampoDeLaHoja nombre="tipo_llanta" etiqueta="Tipo de llanta" valor={h.tipo_llanta} error={errorDe('tipo_llanta')} maxLength={60} placeholder="DUAL - 12 LLANTAS" />
          <CampoDeLaHoja
            nombre="formula_rodante"
            etiqueta="Fórmula rodante"
            valor={h.formula_rodante}
            error={errorDe('formula_rodante')}
            maxLength={60}
            placeholder="TRIPLE (3RD)"
            ayuda="El conjunto de ejes posteriores."
          />
        </div>
      </section>

      <section className={GRUPO} aria-labelledby="hoja-grupo-modificacion">
        <h3 id="hoja-grupo-modificacion" className={TITULO_GRUPO}>
          Modificación
        </h3>
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="requiere_modificacion"
            value="si"
            checked={requiere}
            onChange={(e) => setRequiere(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--acento)]"
          />
          <span>La unidad requiere una modificación</span>
        </label>
        {requiere && (
          <Campo etiqueta="Qué modificación requiere" htmlFor="hoja-modificacion_detalle" requerido error={errorDe('modificacion_detalle') ?? undefined}>
            <AreaTexto
              id="hoja-modificacion_detalle"
              name="modificacion_detalle"
              defaultValue={h.modificacion_detalle ?? ''}
              required
              minLength={5}
              maxLength={500}
              rows={2}
              placeholder="Por ejemplo: alargar el chasis 50 cm"
            />
          </Campo>
        )}
      </section>

      <Campo etiqueta="Nota" htmlFor="hoja-nota" ayuda="Opcional: «Se adjunta DNI y vigencia de poder», lo que falte." ayudaEnIcono={false}>
        <AreaTexto id="hoja-nota" name="nota" defaultValue={h.nota ?? ''} maxLength={1000} rows={2} />
      </Campo>
    </>
  )
}

/** Lo que el campo ya avisó, dicho otra vez al enviar. */
async function noSirve(archivo: File): Promise<string | null> {
  const aviso = await revisarArchivo(archivo, ACEPTA, MAXIMO_MB_DOCUMENTOS_UNIDAD)
  return aviso ? `El archivo no sirve. ${aviso.replace(/: toca para elegir otro$/, '')}: elige otro.` : null
}

/** El archivo del campo, o `null` si no eligieron ninguno. A la acción viaja solo su ruta. */
function sacarArchivo(datos: FormData): File | null {
  const archivo = datos.get('archivo')
  datos.delete('archivo')
  return archivo instanceof File && archivo.name !== '' ? archivo : null
}

/** Quien sube documentos (el Tramitador o Contabilidad) sube uno de las clases que le tocan. */
export function SubirDocumento({ unidadId, clases, falta }: { unidadId: string; clases: ClaseDocumento[]; falta: ClaseDocumento[] }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const setAviso = useAvisoDeLaUnidad('documentos')
  const router = useRouter()
  const envio = useIdDelEnvio('documento_unidad', () => refrescarSiEsDeLaPestana(router), unidadId)
  // Lo primero que se ofrece es lo que falta y le toca subir.
  const primera = clases.find((c) => falta.includes(c)) ?? clases[0]
  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        data-accion="subir-documento"
        onClick={() => {
          setAviso(null)
          envio.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Subir documento
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo="Subir un documento de la unidad" descripcion="Un PDF o una foto, de hasta 20 MB." ancho="md">
        <EnvioAnterior texto={envio.anterior} />
        {envio.id && (
          <div key={`${vez}:${envio.id}`}>
            <FormularioDocumento
              unidadId={unidadId}
              clases={clases}
              inicial={primera}
              envio={envio}
              alCancelar={() => setAbierta(false)}
              alTerminar={(mensaje) => {
                setAbierta(false)
                setAviso(mensaje)
              }}
            />
          </div>
        )}
      </Ventana>
    </>
  )
}

function FormularioDocumento({
  unidadId,
  clases,
  inicial,
  envio,
  alCancelar,
  alTerminar,
}: {
  unidadId: string
  clases: ClaseDocumento[]
  inicial: ClaseDocumento
  envio: ReturnType<typeof useIdDelEnvio>
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const id = envio.id ?? ''
  const [clase, setClase] = useState<ClaseDocumento>(inicial)
  const describe = CLASE_DOCUMENTO[clase].describe === true
  async function subir(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = sacarArchivo(datos)
    if (!archivo) return { ok: false, error: 'Adjunta el archivo.' }
    const aviso = await noSirve(archivo)
    if (aviso) return { ok: false, error: aviso }
    datos.set('nombre', archivo.name)
    envio.salio()
    return subirDocumentoUnidad(unidadId, archivo, (ruta) => {
      datos.set('ruta', ruta)
      return adjuntarDocumento(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    subir,
    (r) => {
      envio.otro()
      alTerminar(r.mensaje ?? 'Documento guardado en la unidad.')
    },
    { alYaEntrar: envio.otro },
  )
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="unidad_id" value={unidadId} />
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-medium text-texto-suave">
            Qué documento es<span className="ml-0.5 text-peligro">*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {clases.map((valor) => (
              <label key={valor} className={OPCION}>
                <input type="radio" name="clase" value={valor} required checked={clase === valor} onChange={() => setClase(valor)} className={RADIO} />
                <span>
                  <span className="font-medium">{CLASE_DOCUMENTO[valor].etiqueta}</span>
                  <span className="block text-xs text-texto-suave">{CLASE_DOCUMENTO[valor].descripcion}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Campo
          etiqueta={describe ? 'Qué documento es' : 'Descripción'}
          htmlFor={`documento-descripcion-${id}`}
          requerido={describe}
          ayuda={describe ? undefined : 'Opcional: lo que ayude a reconocerlo (el número de la factura, el certificado).'}
          ayudaEnIcono={false}
        >
          <Entrada id={`documento-descripcion-${id}`} name="descripcion" required={describe} minLength={3} maxLength={200} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Archivo" htmlFor={`documento-archivo-${id}`} requerido>
          <ElegirArchivo id={`documento-archivo-${id}`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_DOCUMENTOS_UNIDAD} required />
        </Campo>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Guardar en la unidad" />
    </form>
  )
}

/** Retirar un documento subido por error: no se borra, queda con su motivo. */
export function RetirarDocumento({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const setAviso = useAvisoDeLaUnidad('documentos')
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    retirarDocumento,
    (r) => {
      setAbierta(false)
      setAviso(r.mensaje ?? 'Documento retirado.')
    },
    { corrige: true, documento: `retirar-documento:${id}` },
  )
  useCursorAlRechazo(
    enviando,
    error,
    useCallback(() => document.getElementById(`error-retirar-${id}`), [id]),
  )
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        aria-label={`Retirar ${nombre}`}
        data-accion="retirar-documento"
        onClick={() => {
          limpiar()
          setAviso(null)
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <Undo2 aria-hidden className="size-4" />
        Retirar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Retirar ${nombre}`}
        descripcion="Para un documento subido por error. No se borra: queda en la lista como retirado, con tu motivo."
      >
        <form key={vez} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            <Campo etiqueta="Por qué se retira" htmlFor={`retirar-${id}`} requerido ayuda="Al menos 10 caracteres." ayudaEnIcono={false}>
              <AreaTexto id={`retirar-${id}`} name="motivo" required minLength={10} maxLength={500} rows={3} placeholder="Por ejemplo: es el DUA de otro chasis." />
            </Campo>
          </fieldset>
          <PieDeVentana error={error} idError={`error-retirar-${id}`} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Retirar el documento" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
