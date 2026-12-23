'use client'

import { ExternalLink } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'

import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { CotizacionParaCrearOt, FichaDePlantilla, PlantillaParaLaOt } from '@/lib/datos/crear-ot'
import { avisoDeLaFormaDelCodigo, preguntasEnPie, type PorConfirmarDelCodigo } from '@/lib/dominio/codigo-interno'
import { navegarSiEsDeLaPestana, useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { AvisoDeYaFacturada, hayQueAvisarDeLaFactura, irAlCampoDelCodigo, LineaDelSugerido, nombreDeLaUnidad, PreguntasDelCodigo, primeraPorConfirmar } from '../codigo-al-cargar'
import { TarjetasDeLaFicha, useFichaEditable } from '../ficha-editable'
import { crearOtEnElSistema } from './acciones'

const TIPOS_UNIDAD = [
  ['SEMIRREMOLQUE', 'Semirremolque'],
  ['CARROCERIA_MONTADA', 'Carrocería montada'],
] as const

/**
 * La OT hecha en el sistema (plan de las OT en el sistema, entrega 1). Los datos
 * del trabajo, la ficha técnica que sale de la plantilla y se ajusta aquí, y sus
 * accesorios. El número no se escribe: lo da la serie al emitir. El id de la OT
 * se decide al abrir, así que un segundo toque tras perder la señal encuentra la
 * OT ya emitida en vez de crear otra.
 */
export function FormularioCrearOt({
  cotizacion,
  numero,
  unidad: unidadAlAbrir,
  plantillas,
  plantillaInicial,
  fichaInicial,
  fichaQueFallo = null,
}: {
  cotizacion: CotizacionParaCrearOt
  /** El que tendrá si nadie emite otra antes; null si no se pudo leer (sale al emitir). */
  numero: string | null
  unidad: number
  /** null: no se pudieron leer. */
  plantillas: PlantillaParaLaOt[] | null
  plantillaInicial: string | null
  fichaInicial: FichaDePlantilla | null
  /** La plantilla propuesta que no se pudo leer al abrir. */
  fichaQueFallo?: string | null
}) {
  const router = useRouter()
  const [ordenId] = useState(() => crypto.randomUUID())
  const [unidad, setUnidad] = useState(unidadAlAbrir)
  const sugerido = cotizacion.sugerido
  const [codigo, setCodigo] = useState(sugerido?.codigo ?? '')
  const [escribiendoCodigo, setEscribiendoCodigo] = useState(false)
  const [tipo, setTipo] = useState(cotizacion.tipoUnidad ?? '')
  const editor = useFichaEditable({ fichaInicial, plantillaInicial, fichaQueFallo })
  // Lo que el código ya tiene registrado y hay que confirmar antes de emitir.
  // Aparte del resultado, que se borra al volver a enviar y se llevaba las casillas.
  const [preguntas, setPreguntas] = useState<PorConfirmarDelCodigo[]>([])
  const enPie = preguntasEnPie(preguntas, codigo)
  const cajaDePreguntas = useRef<HTMLDivElement>(null)

  const { alEnviar, enviando, resultado, error, limpiar } = useEnvio(
    async (previo: unknown, datos: FormData) => {
      const r = await crearOtEnElSistema(previo, datos)
      if (!r.ok && r.porConfirmar) setPreguntas(r.porConfirmar)
      return r
    },
    (r, desde) => {
      // Si ya había quedado la primera vez, la pantalla se queda trabada con su
      // «Ver la OT»: yéndose sola, el aviso de que lo cambiado no se guardó no se leía.
      if (r.datos && !r.datos.yaEstaba) {
        const { url, ...dicho } = idaALaOt(r.datos, numero)
        navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
      }
    },
    { refrescar: false, siSeVa: { que: 'la OT', enlace: 'Volver a crear la OT' } },
  )
  const emitida = resultado?.ok && resultado.datos ? idaALaOt(resultado.datos, numero) : null
  const trabado = enviando || Boolean(emitida)

  const campoCodigo = useRef<HTMLInputElement>(null)
  const campoUnidad = useRef<HTMLSelectElement>(null)
  const avisoError = useRef<HTMLParagraphElement>(null)
  const errorCodigo = error && /^(Escribe el código interno|El código|PLANTA no es una unidad)/.test(error) ? error : null
  const errorUnidad = error && /^La unidad \d+ de la cotización|^La cotización .* es de (\d+ unidades|una sola unidad)/.test(error) ? error : null
  // «Falta confirmar…» no va en rojo: lo preguntan sus casillas, y el cursor va a la primera.
  const pideConfirmar = Boolean(resultado && !resultado.ok && resultado.porConfirmar)
  useCursorAlRechazo(enviando, error, () =>
    pideConfirmar
      ? (primeraPorConfirmar(cajaDePreguntas.current) ?? campoCodigo.current)
      : errorCodigo ? campoCodigo.current : errorUnidad ? campoUnidad.current : avisoError.current,
  )
  /** Pone un código en el campo y deja el cursor ahí: el botón que lo pidió se va. */
  function ponerCodigo(nuevo: string) {
    setCodigo(nuevo)
    if (errorCodigo) limpiar()
    irAlCampoDelCodigo(campoCodigo.current)
  }
  const facturadas = cotizacion.facturadas
  const avisaDeLaFactura = hayQueAvisarDeLaFactura({ cual: unidad, de: cotizacion.cantidadUnidades, libres: cotizacion.libres, facturadas })

  const contexto = { anio: sugerido?.anio, siguiente: sugerido?.siguiente, tipo }
  const avisoForma = avisoDeLaFormaDelCodigo(codigo, { ...contexto, escribiendo: escribiendoCodigo })
  const avisoReservado = avisoDeLaFormaDelCodigo(codigo, contexto)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    if (!editor.revisar(evento)) return
    alEnviar(evento, (datos) => {
      datos.set('cotizacion_id', cotizacion.id)
      datos.set('orden_id', ordenId)
      datos.set('numero', numero ?? '')
      datos.set('unidad', cotizacion.cantidadUnidades > 1 ? String(unidad) : '')
      editor.ponerEn(datos)
      if (sugerido?.calculadoEn) datos.set('sugerido_desde', sugerido.calculadoEn)
    })
  }

  const aviso = errorCodigo || errorUnidad || pideConfirmar ? null : error

  return (
    <form onSubmit={enviar} className="max-w-4xl space-y-5" data-crear-ot>
      <fieldset disabled={trabado} className="min-w-0 space-y-5">
        <Tarjeta>
          <TarjetaCabecera
            titulo="Datos de la OT"
            ayuda="El número lo da la serie de las OT: no se escribe. Si mientras la llenas se emite otra, la tuya toma el siguiente y te lo dice al emitirla."
            acciones={
              cotizacion.urlPdf ? (
                <EnlaceBoton href={cotizacion.urlPdf} target="_blank" rel="noopener noreferrer" variante="contorno" tamano="sm" data-ver-cotizacion>
                  <ExternalLink aria-hidden className="size-3.5" />
                  Ver la cotización
                </EnlaceBoton>
              ) : undefined
            }
          />
          <TarjetaCuerpo className="space-y-4">
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Número de la OT</dt>
                <dd className="font-mono text-lg font-semibold text-texto tabular" data-numero-de-la-ot>
                  {numero ?? 'Al emitirla'}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Cliente</dt>
                <dd className="text-sm font-medium text-texto uppercase">{cotizacion.cliente ?? 'Sin nombre'}</dd>
                {cotizacion.clienteDocumento && <dd className="text-xs text-texto-suave tabular">{cotizacion.clienteDocumento}</dd>}
              </div>
            </dl>

            <AvisoDeYaFacturada
              id="crear-facturada"
              cual={unidad}
              de={cotizacion.cantidadUnidades}
              libres={cotizacion.libres}
              facturadas={facturadas}
            />
            {cotizacion.cantidadUnidades > 1 && (
              <Campo
                etiqueta={`Unidad · ${cotizacion.libres.length === 1 ? 'falta 1 OT' : `faltan ${cotizacion.libres.length} OT`} de ${cotizacion.cantidadUnidades}`}
                htmlFor="crear-unidad"
                ayuda="Cada unidad de la cotización lleva su OT y su código interno"
                error={errorUnidad ?? undefined}
                requerido
              >
                <Seleccion
                  ref={campoUnidad}
                  id="crear-unidad"
                  value={String(unidad)}
                  onChange={(e) => {
                    setUnidad(Number(e.target.value))
                    // Lo que se preguntó era de la otra unidad.
                    setPreguntas([])
                  }}
                  aria-describedby={avisaDeLaFactura ? 'crear-facturada' : undefined}
                  required
                >
                  {cotizacion.libres.map((k) => (
                    <option key={k} value={k}>
                      {nombreDeLaUnidad(k, cotizacion.cantidadUnidades, facturadas)}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
            )}

            <div className="space-y-1.5">
              <Campo
                etiqueta="Código interno"
                htmlFor="crear-codigo"
                ayuda="El que tendrá la unidad, como VSC_SR_O4_6_26/30. Si ya existe para este cliente, la OT se suma a esa unidad."
                error={errorCodigo ?? undefined}
                requerido
              >
                <Entrada
                  ref={campoCodigo}
                  id="crear-codigo"
                  name="codigo_interno"
                  autoComplete="off"
                  autoCapitalize="characters"
                  required
                  minLength={2}
                  maxLength={40}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  onFocus={() => setEscribiendoCodigo(true)}
                  onBlur={() => setEscribiendoCodigo(false)}
                  aria-describedby={`${avisaDeLaFactura ? 'crear-facturada ' : ''}crear-codigo-sugerido crear-codigo-forma`}
                  className="font-mono slashed-zero"
                />
              </Campo>
              <LineaDelSugerido
                id="crear-codigo-sugerido"
                sugerido={sugerido}
                sinSugerencia={cotizacion.sinSugerencia}
                unidad={cotizacion.cantidadUnidades > 1 ? unidad : undefined}
                escrito={codigo}
                ponerCodigo={ponerCodigo}
              />
              <p id="crear-codigo-forma" role="status" className={avisoReservado ? 'text-xs text-aviso' : 'sr-only'}>
                {avisoForma ?? (avisoReservado ? <span className="invisible" aria-hidden="true">{avisoReservado}</span> : '')}
              </p>
              {cotizacion.otrasConCodigo.length > 0 && (
                <p className="text-xs text-texto-suave">
                  Ya tienen código:{' '}
                  {cotizacion.otrasConCodigo.map((o, i) => (
                    <span key={o.unidad}>
                      {i > 0 && ' · '}
                      unidad {o.unidad} <span className="font-mono text-texto">{o.codigo}</span>
                    </span>
                  ))}
                </p>
              )}
            </div>
            <PreguntasDelCodigo ref={cajaDePreguntas} titulo="La OT todavía no se emitió: confirma el código." preguntas={enPie} ponerCodigo={ponerCodigo} irAlCodigo={() => irAlCampoDelCodigo(campoCodigo.current)} />

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Tipo de unidad" htmlFor="crear-tipo" ayuda={cotizacion.tipoUnidad ? 'Propuesto por la carrocería de la cotización' : undefined} requerido>
                <Seleccion id="crear-tipo" name="tipo_unidad" required value={tipo} onChange={(e) => setTipo(e.target.value)}>
                  <option value="" disabled>
                    Elige el tipo
                  </option>
                  {TIPOS_UNIDAD.map(([valor, etiqueta]) => (
                    <option key={valor} value={valor}>
                      {etiqueta}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Campo
                etiqueta="Fecha de entrega al cliente"
                htmlFor="crear-fecha"
                ayuda="El día prometido al cliente. Si todavía no está, emítela sin fecha: queda pendiente en Órdenes de trabajo, y el PDF dice «Por definir» aunque después se ponga"
              >
                <Entrada id="crear-fecha" name="fecha_entrega" type="date" />
              </Campo>
              <Campo etiqueta="Marca del chasis" htmlFor="crear-marca">
                <Entrada id="crear-marca" name="marca" autoComplete="off" placeholder="Volvo" maxLength={80} />
              </Campo>
              <Campo etiqueta="Modelo del chasis" htmlFor="crear-modelo">
                <Entrada id="crear-modelo" name="modelo" autoComplete="off" placeholder="FMX 8x4" maxLength={80} />
              </Campo>
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        <TarjetasDeLaFicha editor={editor} plantillas={plantillas} tipoCarroceriaId={cotizacion.tipoCarroceriaId} />
      </fieldset>

      {aviso && (
        <p ref={avisoError} tabIndex={-1} role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro outline-none">
          {aviso}
        </p>
      )}

      <YaQuedo ida={emitida} aMedias={emitida?.yaEstaba} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-texto-suave text-pretty" data-revisala-antes>
          La OT sale sin precios ni forma de pago: el taller la ve tal cual. Revísala antes de emitir: mientras el taller no empiece, la ficha se corrige desde la OT y su PDF sale de nuevo con la versión.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <EnlaceBoton href="/cotizaciones/pdf" variante="contorno">
            Cancelar
          </EnlaceBoton>
          <Boton type="submit" tamano="lg" cargando={enviando} disabled={Boolean(emitida) || editor.leyendo} className="w-full sm:w-auto" data-emitir-ot>
            {numero ? `Emitir la OT ${numero}` : 'Emitir la OT'}
          </Boton>
        </div>
      </div>
    </form>
  )
}

/** Adónde va y qué dice al emitir: si salió con otro número que el mostrado, lo dice la OT. */
function idaALaOt(o: { id: string; numero: string; yaEstaba?: boolean }, mostrado: string | null) {
  const otro = mostrado && mostrado !== o.numero ? `&mostrado=${encodeURIComponent(mostrado)}` : ''
  return {
    url: `/ordenes/${o.id}?creada=1${otro}`,
    dice: o.yaEstaba
      ? `La OT ${o.numero} ya había quedado emitida la primera vez que la enviaste: lo que cambiaste después no se guardó.`
      : `La OT ${o.numero} quedó emitida.`,
    enlace: 'Ver la OT',
    yaEstaba: Boolean(o.yaEstaba),
  }
}
