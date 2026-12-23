'use client'

import { AlertTriangle, Ban, Check, MessageSquareWarning, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type Ref } from 'react'

import { EstadoDelEnvio, useEnvioDeLaVentana } from '@/components/avance/selector-fotos'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { RechazoDeLaDecision, useLoQueSeVio } from '@/components/ui/rechazo-de-la-decision'
import { Ventana } from '@/components/ui/ventana'
import { VistaPreviaPdf } from '@/components/ui/vista-previa-pdf'
import { motivoDeSubida } from '@/lib/acciones'
import { MAXIMO_ADJUNTO_MB } from '@/lib/adjuntos'
import type { CodigoSugerido } from '@/lib/datos/cotizaciones-pdf'
import { avisoDeLaFormaDelCodigo } from '@/lib/dominio/codigo-interno'
import { fecha } from '@/lib/format'
import { leerArchivoOrden } from '@/lib/archivo-orden'
import type { DatosOrdenPdf } from '@/lib/orden-pdf'
import { ACEPTA_COTIZACION, ayudaDelMonto, leerCabeceraDeArchivo, tipoDeCotizacion, totalDelDocumentoSiNoCalza } from '@/lib/archivo-cotizacion'
import { normalizar, type TotalCotizacion } from '@/lib/cotizacion-pdf'
import { anotarQueSeVa, enviosEnCamino, laPestanaEsDeLaVersionAnterior, laPestanaEsDeOtraCuenta, mientrasSeEnvia, motivoDelFallo, navegarSiEsDeLaPestana, NO_SE_GUARDO_OTRA_CUENTA, OtraCuentaEnLaPestana, partida, pidioOtraPantalla, ponerIdaQueNoSalio, quitarConLaCuenta, refrescarSiEsDeLaPestana, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, sigueDondeSalio, ultimoToque, useCursorAlRechazo, useEnvio, useEnviosEnCamino, type Partida } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { createClient } from '@/lib/supabase/client'

import { cancelarVentaReabierta, cargarCodigoYOt, corregirCotizacionPdf, quitarCotizacionPdf, revisarCotizacionPdf } from './acciones'

/** El rechazo de un envío; con `ref`, recibe el cursor al volver (`useCursorAlRechazo`). */
function Falla({ texto, ref }: { texto: string | null; ref?: Ref<HTMLParagraphElement> }) {
  if (!texto) return null
  return (
    <p ref={ref} role="alert" tabIndex={-1} className="w-full rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
      {texto}
    </p>
  )
}

/**
 * Gerencia: aprobar la cotización con un toque, o rechazarla diciendo por qué.
 * El código interno y la OT los carga después Administración (migración
 * 20261027200000); la corrección de una que ya tiene OT los conserva.
 * `version`: la que se ve en la tarjeta. Si Ventas la corrigió entretanto, la
 * decisión no entra y la pantalla lo dice.
 */
export function RevisarCotizacion({ id, version, conOrden }: { id: string; version: number; conOrden: boolean }) {
  const [rechazando, setRechazando] = useState(false)
  // Vive aquí y no en el formulario: se cancela para mirar la tarjeta y lo escrito sigue.
  const [observacion, setObservacion] = useState('')
  const aprobar = useEnvio(revisarCotizacionPdf, undefined, { documento: id })
  const rechazar = useEnvio(revisarCotizacionPdf, () => setRechazando(false), { documento: id })
  const visto = String(version)
  const alAprobar = useLoQueSeVio(visto, null)
  const alRechazar = useLoQueSeVio(visto, rechazar.error)

  if (rechazando) {
    return (
      <form
        onSubmit={(e) => {
          alRechazar.fijar()
          rechazar.alEnviar(e)
        }}
        className="w-full space-y-2"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={alRechazar.manda} />
        <input type="hidden" name="decision" value="RECHAZADA" />
        <AreaTexto
          name="observacion"
          value={observacion}
          onChange={(e) => setObservacion(e.target.value)}
          rows={2}
          required
          minLength={3}
          maxLength={500}
          autoFocus
          aria-label="Por qué se rechaza"
          placeholder="Por qué se rechaza: el precio, el plazo, falta una condición…"
        />
        {rechazar.error && (
          <RechazoDeLaDecision
            error={rechazar.error}
            vio={alRechazar.vio}
            visto={visto}
            alDia="La tarjeta ya muestra lo de ahora: si lo que escribiste sigue valiendo, recházala."
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Boton type="submit" tamano="sm" variante="peligro" cargando={rechazar.enviando}>
            Rechazar la cotización
          </Boton>
          <Boton
            type="button"
            tamano="sm"
            variante="fantasma"
            onClick={() => {
              alRechazar.fijar()
              setRechazando(false)
            }}
          >
            Cancelar
          </Boton>
        </div>
      </form>
    )
  }

  return (
    // `contents`: los botones van en el renglón de la tarjeta, y el aviso, debajo de todos.
    <div className="contents">
      <form
        onSubmit={(e) => {
          alAprobar.empezar()
          aprobar.alEnviar(e)
        }}
        className="contents"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="decision" value="APROBADA" />
        <Boton type="submit" tamano="sm" cargando={aprobar.enviando}>
          <Check aria-hidden className="size-3.5" />
          {conOrden ? 'Aprobar la corrección' : 'Aprobar'}
        </Boton>
      </form>
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        onClick={() => {
          aprobar.limpiar()
          rechazar.limpiar()
          alRechazar.empezar(observacion.trim() !== '')
          setRechazando(true)
        }}
      >
        <MessageSquareWarning aria-hidden className="size-3.5" />
        Rechazar
      </Boton>
      {aprobar.error && <RechazoDeLaDecision error={aprobar.error} vio={alAprobar.vio} visto={visto} />}
    </div>
  )
}

/** Lo que ya ocupa sus unidades, dicho para la ayuda: «Ya tiene una OT y una unidad que pasó a otro comprador». */
function loQueYaTiene(conOrdenes: number, pasaron: number): string {
  const ot = conOrdenes === 1 ? 'una OT' : `${conOrdenes} OT`
  const paso = pasaron === 1 ? 'una unidad que pasó a otro comprador' : `${pasaron} unidades que pasaron a otro comprador`
  if (pasaron === 0) return `Ya tiene ${ot}`
  if (conOrdenes === 0) return `Tiene ${paso}`
  return `Ya tiene ${ot} y ${paso}`
}

/** La primera letra en minúscula, sin tocar «OT». */
const conMinuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)

/**
 * Ventas reemplaza el documento y corrige datos. La versión previa queda en el
 * historial y Gerencia revisa otra vez; si ya tenía OT, conserva su código y su OT.
 *
 * Antes de subir se lee el número del archivo: si dice otra cotización, se
 * avisa. No se impide —el vendedor puede haber corregido justo el número—,
 * pero equivocarse de Word en la carpeta es lo más fácil que hay.
 */
export function CorregirCotizacion({
  id,
  numero,
  observacion,
  rechazada = false,
  aprobada = false,
  version,
  clienteId,
  clienteNombre = null,
  carroceriaId,
  unidades,
  conOrdenes,
  pasaron = 0,
  unidadMayor = 0,
  formaPago = null,
  clientes,
  carrocerias,
}: {
  id: string
  numero: string
  observacion: string | null
  /** La rechazada solo se corrige —no se quita—, y el botón lo dice así. */
  rechazada?: boolean
  /** La aprobada que se corrige vuelve a Gerencia y no se factura hasta que apruebe esta versión. */
  aprobada?: boolean
  version: number
  clienteId: string
  /** La razón social de la cotización: con el cliente fijo se muestra tal cual, aunque ya no esté activo. */
  clienteNombre?: string | null
  carroceriaId: string
  /** Cuántas unidades lleva hoy (migración 20261126760000). */
  unidades: number
  /** Las OT que ya tiene: la cantidad no baja de ahí. */
  conOrdenes: number
  /** Las unidades cuya OT pasó a otro comprador (20261126988000): ya no llevan OT. */
  pasaron?: number
  /** La unidad mayor con OT vigente o que pasó a otro comprador: la cantidad tampoco baja de ahí. */
  unidadMayor?: number
  /** La forma de pago de la versión de hoy: la corrección parte de ella (plan de las OT en el sistema, entrega 2). */
  formaPago?: string | null
  clientes: { id: string; razon_social: string }[]
  carrocerias: { id: string; nombre: string }[]
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [forma, setForma] = useState(formaPago ?? '')
  const [cantidad, setCantidad] = useState(String(unidades))
  // Las que dice el archivo corregido: si quedan otras, se avisa en ámbar.
  const [unidadesLeidas, setUnidadesLeidas] = useState<number | null>(null)
  // La cantidad no baja de las OT que tiene, más las unidades que pasaron a otro
  // comprador, ni de la unidad mayor de unas y otras (con la 2 anulada y la 4
  // vigente, tres OT piden 4): lo mismo que exige la base (20261127160000).
  const tomadas = conOrdenes + pasaron
  const minimo = Math.max(tomadas, unidadMayor, 1)
  // La venta que ya tiene su OT, o la tuvo y pasó a otro comprador, no cambia
  // de cliente con una corrección: la base lo rechaza (20261127160000).
  const clienteFijo = tomadas > 0
  const porQueClienteFijo = conOrdenes > 0
    ? `Ya tiene ${conOrdenes === 1 ? 'su OT' : `sus ${conOrdenes} OT`}: el cliente no cambia. Si la venta es de otro cliente, va con su propia cotización y Administración le pasa la OT.`
    : `${pasaron === 1 ? 'Su OT pasó' : 'Sus OT pasaron'} a otro comprador: la venta queda con este cliente.`
  // Con el campo vacío no se avisa: todavía se está escribiendo.
  const unidadesNoCalzan = unidadesLeidas !== null && cantidad.trim() !== '' && Number(cantidad) !== unidadesLeidas
  const [dice, setDice] = useState<string | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [total, setTotal] = useState<TotalCotizacion>({ monto: null, moneda: null })
  const [totalLeido, setTotalLeido] = useState<TotalCotizacion | null>(null)
  const totalDelDocumento = totalDelDocumentoSiNoCalza(total, totalLeido)
  // Una versión nueva vuelve a preguntar por el IGV: el PDF corregido puede decir otra cosa.
  const [incluyeIgv, setIncluyeIgv] = useState<'' | 'si' | 'no'>('')
  const [cliente, setCliente] = useState(clienteId)
  const [carroceria, setCarroceria] = useState(carroceriaId)
  const [motivo, setMotivo] = useState('')
  const [progreso, setProgreso] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Por qué el archivo elegido no sirve: va en su campo, no con los errores de enviar.
  const [avisoArchivo, setAvisoArchivo] = useState<string | null>(null)
  const [enviando, iniciar] = useTransition()
  const enCurso = useRef(false)
  // Cerrada mientras va: el botón que la abre gira y el desenlace se dice a su
  // lado, también que entró (no hay otro aviso: la tarjeta cambia callada).
  // Ese verde dura lo que la versión que dejó por revisar: cuando Gerencia la
  // aprueba o la rechaza, ya no la «revisa» (D1 de la trigesimosexta pasada).
  const fuera = useEnvioDeLaVentana(`corregir-cotizacion:${id}`, {
    alEntrar: { dice: 'quedó guardada: Gerencia revisa esta versión.', mientras: `por-revisar:${version + 1}` },
    ahora: `${rechazada || aprobada ? 'decidida' : 'por-revisar'}:${version}`,
  })
  // Cerrada mientras va, o mientras la página se pone al día tras el ok: no se abre otra.
  const ocupado = fuera.sigue || (enviando && !abierto)
  const campoArchivo = useRef<HTMLInputElement>(null)
  // Al volver de un rechazo, el cursor va al aviso: la ventana estuvo trabada.
  const avisoError = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => avisoError.current)
  // Lo que la persona escribió a mano: la lectura del archivo no lo pisa.
  const aMano = useRef(new Set<'monto' | 'moneda' | 'igv' | 'unidades'>())

  // La X, Escape, el fondo y «Cancelar»: todos cierran igual (`useEnvioDeLaVentana`).
  function cerrar() {
    fuera.cerrar()
    setAbierto(false)
  }

  function abrir() {
    aMano.current.clear()
    setArchivo(null)
    setDice(null)
    setError(null)
    setAvisoArchivo(null)
    setTotal({ monto: null, moneda: null })
    setTotalLeido(null)
    setIncluyeIgv('')
    setCliente(clienteId)
    setCarroceria(carroceriaId)
    setCantidad(String(unidades))
    setUnidadesLeidas(null)
    setForma(formaPago ?? '')
    setMotivo('')
    setProgreso('')
    setAbierto(true)
  }

  async function elegir(elegido: File | undefined) {
    if (!elegido) return
    setDice(null)
    setTotalLeido(null)
    setUnidadesLeidas(null)
    setError(null)
    const noSirve = await revisarArchivo(elegido, ACEPTA_COTIZACION, MAXIMO_ADJUNTO_MB)
    setArchivo(elegido)
    setAvisoArchivo(noSirve)
    if (noSirve) return
    setLeyendo(true)
    try {
      const lectura = await leerCabeceraDeArchivo(elegido, setProgreso)
      setDice(lectura.cabecera.numero)
      setTotalLeido(lectura.total)
      const montoAMano = aMano.current.has('monto')
      const monedaAMano = aMano.current.has('moneda')
      setTotal((v) => ({ monto: montoAMano ? v.monto : lectura.total.monto, moneda: monedaAMano ? v.moneda : lectura.total.moneda }))
      if (!aMano.current.has('igv')) setIncluyeIgv(lectura.incluyeIgv === null ? '' : lectura.incluyeIgv ? 'si' : 'no')
      setUnidadesLeidas(lectura.unidades)
      // Lo leído llena el campo si la persona no lo tocó y cabe: no baja de las OT que ya tiene.
      if (lectura.unidades !== null && lectura.unidades >= minimo && !aMano.current.has('unidades')) setCantidad(String(lectura.unidades))
    } finally {
      setLeyendo(false)
    }
  }

  const otroNumero = dice !== null && normalizar(dice) !== normalizar(numero)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (enCurso.current) return
    // Lo que falta o no sirve del archivo lo dice su campo, y el cursor va ahí.
    if (!archivo || avisoArchivo) {
      if (!archivo) setAvisoArchivo('Falta el archivo corregido: elige el PDF o el Word')
      campoArchivo.current?.focus()
      return
    }

    const tipo = archivo ? tipoDeCotizacion(archivo) : null
    if (!archivo || !tipo) {
      setError(archivo ? 'La corrección se sube en PDF o en Word.' : 'Elige el archivo corregido.')
      return
    }
    if (!total.monto || !Number.isFinite(Number(total.monto)) || Number(total.monto) <= 0 || !total.moneda) {
      setError('Confirma el monto total de venta y su moneda antes de enviar la corrección.')
      return
    }
    if (!incluyeIgv) {
      setError('Indica si el total de la cotización corregida incluye IGV.')
      return
    }
    if (forma.trim().length < 3) {
      setError('Escribe la forma de pago que dice la cotización corregida.')
      return
    }
    if (archivo.size > MAXIMO_ADJUNTO_MB * 1024 * 1024) {
      setError(`El archivo pesa más de ${MAXIMO_ADJUNTO_MB} MB.`)
      return
    }
    if (!cliente || !carroceria || motivo.trim().length < 5) {
      setError('Elige cliente y carrocería, e indica por qué corriges la cotización.')
      return
    }

    // La sesión pudo cambiar en otra pestaña sin que la traba llegara: se mira en el acto.
    if (laPestanaEsDeOtraCuenta()) return
    enCurso.current = true
    setError(null)
    // Como en `useAccion`: «Volver a cargar», el del aviso de arriba tras un
    // despliegue, espera a que la corrección vuelva, y si no entró no recarga
    // (D17 de la trigesimotercera pasada, en «Subir cotización»).
    iniciar(() => mientrasSeEnvia(async (entro, decirArriba) => {
      // Cómo terminó, por si la ventana se cierra mientras va (`useEnvioDeLaVentana`).
      const terminar = fuera.empezar(decirArriba)
      let comoTermino: string | null = null
      const noEntro = (porque: string) => {
        comoTermino = porque
        setError(porque)
      }
      const supabase = createClient()
      const ruta = `cot/${id}/${crypto.randomUUID()}.${tipo.extension}`
      let subido = false
      try {
        // La pestaña ya se sabe de antes del último despliegue: lo que lo
        // registraría no va a entrar, así que ni se sube (trigésima pasada).
        if (laPestanaEsDeLaVersionAnterior()) {
          noEntro(SE_ACTUALIZO_EL_SISTEMA)
          return
        }
        const { error: falla } = await subirARutaNueva(supabase.storage.from('cotizaciones-pdf'), ruta, archivo, tipo.mime, quitarConLaCuenta)
        // Un rechazo con la sesión de otra cuenta no es «No tienes permiso»: es el corte.
        if (falla) seguirConLaCuentaDeLaPestana()
        if (falla) {
          noEntro(`No se pudo subir el ${tipo.etiqueta}. ${motivoDeSubida(falla)}`)
          return
        }
        subido = true

        const datos = new FormData()
        datos.set('id', id)
        datos.set('version', String(version))
        datos.set('cliente_id', cliente)
        datos.set('tipo_carroceria_id', carroceria)
        datos.set('cantidad_unidades', cantidad.trim())
        datos.set('motivo_correccion', motivo.trim())
        datos.set('nombre_archivo', archivo.name.slice(0, 200))
        datos.set('ruta_storage', ruta)
        datos.set('mime_type', tipo.mime)
        datos.set('tamano_bytes', String(archivo.size))
        datos.set('monto_venta', total.monto ?? '')
        datos.set('moneda', total.moneda ?? '')
        datos.set('incluye_igv', incluyeIgv)
        datos.set('forma_pago', forma.trim())

        // Si la base dice que no, o no responde y la corrección no quedó, el
        // archivo nuevo se quita: uno que ninguna fila nombra no lo ve nadie.
        const r = await anotarSinDejarloSuelto({
          bucket: 'cotizaciones-pdf',
          ruta,
          anotar: () => corregirCotizacionPdf(null, datos),
          sinRespuesta: 'No llegó la respuesta. Recarga la lista y mira si la corrección quedó antes de volver a subirla.',
        })
        subido = false
        if (!r.ok) {
          noEntro(r.error)
          return
        }
        setAbierto(false)
        entro()
        iniciar(() => refrescarSiEsDeLaPestana(router))
      } catch (e) {
        // Entró otra cuenta a media cadena: no sigue, y el archivo que haya
        // subido se quita cuando vuelva la tuya (`anotarSinDejarloSuelto`). La
        // ventana dice que no se guardó: al volver, el cursor va ahí.
        if (e instanceof OtraCuentaEnLaPestana) {
          noEntro(NO_SE_GUARDO_OTRA_CUENTA)
          return
        }
        // Lo que se cae acá es la subida: la corrección todavía no se anotó.
        if (subido) await quitarConLaCuenta(() => supabase.storage.from('cotizaciones-pdf').remove([ruta]))
        noEntro(motivoDelFallo(e, 'No se pudo subir la corrección. Vuelve a intentar.'))
      } finally {
        enCurso.current = false
        terminar(comoTermino)
      }
    }))
  }

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2">
        <Boton type="button" tamano="sm" onClick={abrir} ocupado={ocupado} aria-describedby={fuera.sigue ? fuera.idDelEstado : undefined}>
          {!ocupado && <RefreshCw aria-hidden className="size-3.5" />}
          {rechazada ? 'Subir corrección' : 'Editar cotización'}
        </Boton>
        <EstadoDelEnvio id={fuera.idDelEstado} sigue={fuera.sigue} desenlace={fuera.desenlace} registro="La corrección" femenino />
      </span>

      <Ventana
        abierta={abierto}
        alCerrar={cerrar}
        titulo={`Corregir la cotización ${numero}`}
        descripcion={
          aprobada
            ? `Reemplaza el PDF o Word y corrige los datos. Conserva el número y el archivo anterior. Vuelve a Por revisar: no se factura${unidades > conOrdenes + pasaron ? ' ni se cargan las OT que faltan' : ''} hasta que Gerencia apruebe esta versión.${clienteFijo ? ' El cliente no cambia.' : ''}`
            : 'Reemplaza el PDF o Word y corrige los datos. Conserva el número y el archivo anterior; Gerencia revisará esta versión.'
        }
        ancho="md"
      >
        <form onSubmit={enviar} className="space-y-4">
          {/* Mientras se registra, nada se cambia: queda lo que se envió. */}
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
          {observacion && (
            <div className="flex items-start gap-2 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro">
              <MessageSquareWarning aria-hidden className="mt-0.5 size-4 shrink-0" />
              <p>
                <span className="font-medium">Lo que observó Gerencia:</span> {observacion}
              </p>
            </div>
          )}

          {/* Uno debajo del otro: lado a lado, en esta ventana la razón social
              se cortaba («TRANSPORTES SAN RO…») y no se sabía qué cliente era. */}
          <div className="grid gap-3">
            {clienteFijo ? (
              // Fijo, va como texto y no como lista apagada: la apagada cortaba la
              // razón social en el teléfono, no se podía abrir para leerla, el
              // tabulador la saltaba con su motivo y, si el cliente ya no está
              // activo, mostraba a otro (auditoría de diseño, 2026-11-27).
              <div className="space-y-1.5" data-cliente-fijo>
                <p className="text-xs font-medium text-texto-suave">Cliente</p>
                <p className="text-sm text-texto [overflow-wrap:anywhere]">{clienteNombre ?? 'El de la cotización'}</p>
                <p className="text-xs text-pretty text-texto-suave">{porQueClienteFijo}</p>
              </div>
            ) : (
              <Campo etiqueta="Cliente" htmlFor={`corregir-cliente-${id}`} requerido>
                <Seleccion id={`corregir-cliente-${id}`} value={cliente} onChange={e => setCliente(e.target.value)} required>
                  <option value="" disabled>Elige el cliente</option>
                  {clientes.map(c => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
                </Seleccion>
              </Campo>
            )}
            <Campo etiqueta="Carrocería" htmlFor={`corregir-carroceria-${id}`} requerido>
              <Seleccion id={`corregir-carroceria-${id}`} value={carroceria} onChange={e => setCarroceria(e.target.value)} required>
                <option value="" disabled>Elige la carrocería</option>
                {carrocerias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </Seleccion>
            </Campo>
            <div className="space-y-1.5">
              <Campo
                etiqueta="Unidades"
                htmlFor="corregir-unidades"
                ayuda={
                  tomadas === 0
                    ? 'Una OT por cada unidad.'
                    : `${loQueYaTiene(conOrdenes, pasaron)}${minimo > tomadas ? `, y la mayor es la unidad ${minimo}` : ''}: no baja de ${minimo}.`
                }
                // El tope es una regla que frena: a la vista, no detrás de la «i».
                ayudaEnIcono={tomadas > 0 ? false : undefined}
                requerido
              >
                <Entrada
                  id="corregir-unidades"
                  type="number"
                  inputMode="numeric"
                  min={minimo}
                  max={50}
                  step={1}
                  value={cantidad}
                  onChange={(e) => {
                    aMano.current.add('unidades')
                    setCantidad(e.target.value)
                  }}
                  required
                  className="tabular"
                />
              </Campo>
              {unidadesNoCalzan && (
                <p role="status" className="text-xs text-pretty text-aviso">
                  El documento dice {unidadesLeidas === 1 ? '1 unidad' : `${unidadesLeidas} unidades`}
                  {unidadesLeidas !== null && unidadesLeidas < minimo
                    ? pasaron > 0
                      ? `, pero ${conMinuscula(loQueYaTiene(conOrdenes, pasaron))}: no baja de ${minimo}.`
                      : `, pero ya tiene ${conOrdenes === 1 ? 'una OT' : `${conOrdenes} OT`}: para bajar la cantidad, Administración anula primero la que sobra.`
                    : ': revisa.'}
                </p>
              )}
            </div>
          </div>
          <Campo etiqueta="Motivo de la corrección" htmlFor={`corregir-motivo-${id}`} requerido>
            <AreaTexto id={`corregir-motivo-${id}`} value={motivo} onChange={e => setMotivo(e.target.value)} rows={2} minLength={5} maxLength={500} required placeholder="Qué dato o documento se corrigió" />
          </Campo>

          <Campo etiqueta="Archivo corregido" htmlFor={`corregir-archivo-${id}`} requerido>
            <ElegirArchivo
              ref={campoArchivo}
              id={`corregir-archivo-${id}`}
              required
              accept={ACEPTA_COTIZACION}
              texto="Elegir el archivo corregido"
              hastaMb={MAXIMO_ADJUNTO_MB}
              archivo={archivo}
              aviso={avisoArchivo}
              estado={leyendo ? progreso || 'Leyendo el archivo…' : null}
              onChange={(e) => void elegir(e.target.files?.[0])}
            />
          </Campo>

          <div className="grid gap-3 sm:grid-cols-2">
            {/* El monto, en su propia fila: la ventana es angosta y en un tercio su
                ayuda y su aviso se partían en tres renglones. El aviso va pegado a él. */}
            <div className="space-y-1.5 sm:col-span-2">
              <Campo etiqueta="Monto total de venta" htmlFor="corregir-monto" ayuda={ayudaDelMonto(total, totalLeido)} requerido>
                <Entrada
                  id="corregir-monto"
                  value={total.monto ?? ''}
                  onChange={(e) => {
                    aMano.current.add('monto')
                    setTotal((v) => ({ ...v, monto: e.target.value }))
                  }}
                  inputMode="decimal"
                  required
                />
              </Campo>
              {totalDelDocumento && (
                <p role="status" className="text-xs text-pretty text-aviso">
                  El documento dice {totalDelDocumento}: revisa el total.
                </p>
              )}
            </div>
            <Campo etiqueta="Moneda" htmlFor="corregir-moneda" requerido>
              <Seleccion
                id="corregir-moneda"
                value={total.moneda ?? ''}
                onChange={(e) => {
                  aMano.current.add('moneda')
                  setTotal((v) => ({ ...v, moneda: e.target.value === 'PEN' || e.target.value === 'USD' ? e.target.value : null }))
                }}
                required
              >
                <option value="" disabled>Confirma</option>
                <option value="PEN">Soles (S/)</option>
                <option value="USD">Dólares (US$)</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="¿Incluye IGV?" htmlFor="corregir-igv" requerido>
              <Seleccion
                id="corregir-igv"
                value={incluyeIgv}
                onChange={(e) => {
                  aMano.current.add('igv')
                  setIncluyeIgv(e.target.value === 'si' || e.target.value === 'no' ? e.target.value : '')
                }}
                required
              >
                <option value="" disabled>Confirma</option>
                <option value="si">Sí, incluye IGV</option>
                <option value="no">No, es sin IGV</option>
              </Seleccion>
            </Campo>
          </div>
          <Campo
            etiqueta="Forma de pago"
            htmlFor="corregir-forma-pago"
            ayuda={formaPago ? 'Viene de la última versión que se subió: cámbiala si la corrección dice otra.' : 'La que dice la cotización corregida. En la OT la ven Gerencia, Administración, Contabilidad y Tesorería, nunca la planta.'}
            requerido
          >
            <Entrada
              id="corregir-forma-pago"
              value={forma}
              onChange={(e) => setForma(e.target.value)}
              placeholder="Ej.: 50 % de adelanto y 50 % contra entrega"
              minLength={3}
              maxLength={300}
              required
            />
          </Campo>

          {otroNumero && (
            <p role="status" className="flex items-start gap-2 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-xs text-aviso">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              El archivo dice {dice} y esta cotización es la {numero}. Revisa que sea el archivo correcto antes de subirlo.
            </p>
          )}

          </fieldset>

          <Falla ref={avisoError} texto={error} />

          {/* Fuera de lo trabado: «Cancelar» cierra también mientras se envía, como la X (D2 de la trigesimosexta pasada). */}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Boton type="button" variante="contorno" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="lg" cargando={enviando} disabled={leyendo} className="w-full sm:w-auto">
              Guardar versión y enviar a Gerencia
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

/** Quitar la que se subió mal, mientras nadie la revisó y nunca tuvo orden (migraciones 102 y 20261020161000). La rechazada se corrige: no se quita. */
export function QuitarCotizacion({ id, numero }: { id: string; numero: string }) {
  const [confirmando, setConfirmando] = useState(false)
  const { alEnviar, enviando, error, limpiar } = useEnvio(quitarCotizacionPdf, undefined, { documento: id })

  if (!confirmando) {
    return (
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        onClick={() => {
          limpiar()
          setConfirmando(true)
        }}
      >
        <Trash2 aria-hidden className="size-3.5 text-peligro" />
        Quitar
      </Boton>
    )
  }

  return (
    <form onSubmit={alEnviar} className="flex w-full flex-wrap items-center gap-2 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-xs text-peligro">¿Quitar la cotización {numero} y su PDF?</span>
      <Boton type="submit" tamano="sm" variante="peligro" cargando={enviando}>
        Sí, quitar
      </Boton>
      <Boton type="button" tamano="sm" variante="fantasma" onClick={() => setConfirmando(false)}>
        No
      </Boton>
      <Falla texto={error} />
    </form>
  )
}

/**
 * Ventas cancela la venta que se reabrió porque su OT pasó a otro comprador y
 * allí se anuló (StudioGRCI, 2026-11-26; migración 20261126988000). La
 * cotización queda anulada con su motivo: no se borra. La ve quien la registró
 * y, por si esa persona ya no está, Gerencia (migración 20261126998600); la
 * base lo vuelve a comprobar.
 *
 * Cancelada, la tarjeta sale de las vigentes: la pantalla va a «Anuladas», a
 * esa tarjeta, para que no parezca borrada; si la ida no sale (la persona ya
 * pidió otra pantalla), lo dice la línea de arriba con su enlace.
 */
export function CancelarVenta({ id, numero }: { id: string; numero: string }) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState(false)
  // «No cancelar» devuelve el cursor al botón que abrió el formulario.
  const [vuelve, setVuelve] = useState(false)
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    cancelarVentaReabierta,
    (resultado, desde) => {
      setConfirmando(false)
      const url = `/cotizaciones/pdf?estado=ANULADA&q=${encodeURIComponent(numero)}#${id}`
      // El reenvío con otro motivo (se perdió la respuesta, u otra pestaña): la
      // venta ya estaba cancelada con el primero. Se dice arriba, con el camino
      // a su tarjeta; llevarla ahí sin más mostraba otro motivo sin explicar por qué.
      if (resultado.datos?.yaEstaba) {
        ponerIdaQueNoSalio({
          dice: `La venta de la cotización ${numero} ya estaba cancelada desde tu primer envío: el motivo que escribiste ahora no se guardó. Está en «Anuladas».`,
          enlace: 'Ver la anulada',
          url,
          tono: 'info',
        })
        return
      }
      navegarSiEsDeLaPestana(router, url, desde, {
        dice: `La venta de la cotización ${numero} quedó cancelada: la cotización está en «Anuladas», con su número y su archivo.`,
        enlace: 'Ver la anulada',
      })
    },
    { documento: id },
  )
  const idMotivo = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const motivo = useRef<HTMLTextAreaElement>(null)
  const rechazo = useRef<HTMLParagraphElement>(null)
  // El rechazo por el motivo va en su campo; cualquier otro, en el aviso de abajo.
  const delMotivo = error !== null && error.includes('10 caracteres')
  useCursorAlRechazo(enviando, error, () => (delMotivo ? motivo.current : rechazo.current))
  // En el teléfono el formulario se abría bajo la barra de abajo, con sus botones fuera de la vista.
  useEffect(() => {
    if (confirmando) formulario.current?.scrollIntoView({ block: 'center' })
  }, [confirmando])

  if (!confirmando) {
    return (
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        autoFocus={vuelve}
        onClick={() => {
          limpiar()
          setConfirmando(true)
        }}
      >
        <Ban aria-hidden className="size-3.5 text-peligro" />
        Cancelar la venta
      </Boton>
    )
  }

  return (
    // Sobre `superficie`, con el borde de peligro: sobre `peligro-suave` la ayuda del campo quedaba bajo AA (4,48:1).
    <form ref={formulario} onSubmit={alEnviar} className="w-full space-y-3 rounded-[var(--radius-base)] border border-peligro/40 bg-superficie px-3 py-3" data-cancelar-venta>
      <input type="hidden" name="id" value={id} />
      <p className="rounded-[var(--radius-base)] bg-peligro-suave px-2.5 py-2 text-xs text-peligro">
        La cotización {numero} queda anulada, con su número y su archivo, y ya no espera su OT. No se puede deshacer.
      </p>
      <Campo
        etiqueta="Por qué se cancela la venta"
        htmlFor={idMotivo}
        requerido
        ayuda="Al menos 10 caracteres: el cliente desistió, cambió de proveedor…"
        ayudaEnIcono={false}
        error={delMotivo ? error : undefined}
      >
        <AreaTexto ref={motivo} id={idMotivo} name="motivo" rows={2} required minLength={10} maxLength={500} autoFocus />
      </Campo>
      <Falla texto={delMotivo ? null : error} ref={rechazo} />
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" tamano="sm" variante="peligro" cargando={enviando}>
          Sí, cancelar la venta
        </Boton>
        <Boton
          type="button"
          tamano="sm"
          variante="fantasma"
          onClick={() => {
            setVuelve(true)
            setConfirmando(false)
          }}
        >
          No cancelar
        </Boton>
      </div>
    </form>
  )
}

// Lo que se fabrica, y nada más (migración 104): la misma división que usan el
// catálogo de carrocerías y las cotizaciones.
const TIPOS_UNIDAD = [
  ['SEMIRREMOLQUE', 'Semirremolque'],
  ['CARROCERIA_MONTADA', 'Carrocería montada'],
] as const

// La OT que entró y no fue a su tarjeta (`vaSolaALaTarjeta`): la dice el
// encabezado (`EstadoDeLaOt`). Sin `guardar`: al salir de Cotización ya no se
// dice, como el «PDF guardado» que se iba de la orden (Y2 de la trigesimosexta pasada).
const OT_CARGADA = 'codigo-y-ot:cargada'
type OtCargada = { id: string; numero: string; unidad?: string | null }

/**
 * La ida a la tarjeta de la OT que acaba de entrar sale en el acto o no sale.
 * Esperar a que no quedara nada en camino ni otra ventana abierta la dejaba
 * armada: salía minutos después, desde otra pantalla, y se llevaba lo escrito
 * allí (Y1 de la crítica de la trigesimosexta pasada). Sale si la persona
 * sigue en Cotización con su cuenta, si este es el único envío en camino (la
 * navegación de Next espera a los que van en transición, y montaba la lista
 * entera con otra ventana abierta encima) y, si su ventana se cerró mientras
 * iba, si desde entonces no tocó nada: el menú o la búsqueda que pidió en ese
 * rato quedaban en cola, y la ida los reemplazaba (funcionalidad H2 de la
 * trigesimoséptima). Y si sigue en la dirección de donde salió: «Atrás» no es
 * un toque, y la ida se llevaba el filtro al que había vuelto (F1 y W2 de la
 * trigesimoctava). Si no sale, lo dice el encabezado, con el camino a la tarjeta.
 */
function vaSolaALaTarjeta(cerradaEn: number | null, desde: Partida) {
  if (!sigueDondeSalio(desde) || laPestanaEsDeOtraCuenta()) return false
  if (enviosEnCamino() > 1) return false
  return cerradaEn === null || ultimoToque() <= cerradaEn
}

/**
 * A la tarjeta de la cotización, resaltada (`target:`), sin recargar: la
 * recarga se llevaba el rechazo de otra OT que se acababa de decir (F1 de la
 * trigesimosexta pasada). En «Aprobadas sin código» la recién cargada se iba
 * de la lista: se va a la lista entera. Next la trae a la vista al pintarla,
 * pero el navegador la resalta solo cuando lo de después de «#» cambia por su
 * cuenta, no por `pushState`: se le quita y se le vuelve a poner.
 *
 * `trasEnviar`, la que sale sola al entrar la OT: si cambia la pantalla (desde
 * un filtro o una búsqueda), en la pestaña de otro despliegue Next la carga
 * entera, y «Volver a cargar» no recarga encima (`anotarQueSeVa`). «Ver su
 * tarjeta» no envió nada: anotarla hacía decir arriba «Lo que enviaste ya
 * entró» sin envío, o de una OT que la base rechazó (Z1 de la crítica de la
 * trigesimoséptima pasada).
 */
function irALaTarjeta(id: string, router: ReturnType<typeof useRouter>, { trasEnviar = false } = {}) {
  const destino = `/cotizaciones/pdf#${id}`
  if (trasEnviar && window.location.search !== '') anotarQueSeVa(destino)
  router.push(destino)
  const hasta = performance.now() + 15_000
  const resaltar = () => {
    const aqui = window.location
    if (aqui.pathname === '/cotizaciones/pdf' && aqui.search === '' && aqui.hash === `#${id}` && document.getElementById(id)) {
      // Sin pasar por Next (lleva su estado): su dirección ya es esta.
      const estado = window.history.state
      window.history.replaceState(estado, '', aqui.pathname)
      aqui.replace(`#${id}`)
      // Ir al ancla deja la entrada sin el estado de Next, y Next no atiende el
      // «Atrás» o «Adelante» que llega a una entrada sin el suyo: cambiaba la
      // dirección y no la pantalla (H1 de los tres auditores, trigesimoséptima pasada).
      window.history.replaceState(estado, '', aqui.href)
    } else if (performance.now() < hasta) requestAnimationFrame(resaltar)
  }
  requestAnimationFrame(resaltar)
}

/**
 * Junto a los estados del encabezado: la OT que entró sin ir a su tarjeta, y el
 * camino a ella. Dice lo que pasó y no cómo quedó: Gerencia puede anular esa OT
 * después, y «ya tiene su código y su OT» seguía (funcionalidad H3 de la
 * trigesimoséptima pasada); la tarjeta dice cómo está. «Ver su tarjeta» se
 * apaga mientras algo va en camino: la navegación esperaba a que volviera, la
 * línea se iba sin llevar a ningún lado y con dos idas juntas quedaba «#A#B»
 * (Z2 de la crítica).
 */
export function EstadoDeLaOt() {
  const router = useRouter()
  const [cargada, setCargada] = useEstadoCompartido<OtCargada | null>(OT_CARGADA, null)
  const enCamino = useEnviosEnCamino() > 0
  const id = useId()
  return (
    <div className={cargada ? 'flex flex-wrap items-center gap-x-2 gap-y-1 sm:justify-end' : 'sr-only'}>
      <span role="status" className="text-xs font-medium text-exito">
        {cargada && `Se cargó el código y la OT de la ${cargada.unidad ? `${cargada.unidad} de la ` : ''}cotización ${cargada.numero}.`}
      </span>
      {cargada && (
        <>
          <Boton
            type="button"
            tamano="sm"
            variante="secundario"
            disabled={enCamino}
            aria-describedby={enCamino ? id : undefined}
            onClick={() => {
              if (enviosEnCamino() > 0) return
              setCargada(null)
              irALaTarjeta(cargada.id, router)
            }}
          >
            Ver su tarjeta
          </Boton>
          {/* En su línea, debajo: al lado corría el botón 294 px justo cuando se encendía (D2 de la trigesimoctava). */}
          {enCamino && (
            <span id={id} className="basis-full text-xs text-texto-suave sm:text-right">
              Se puede ver cuando vuelva lo que se está enviando.
            </span>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Administración, con la cotización ya aprobada por Gerencia, le da el código
 * interno que tendrá la unidad —nuevo, o uno que ya existe del mismo cliente— y
 * sube la OT: su PDF, su número, si es semirremolque o carrocería montada y la
 * fecha de entrega al cliente. El tipo viene propuesto por la carrocería de la
 * cotización cuando el catálogo lo sabe. La base hace todo junto o nada
 * (migración 20261027200000): desde ahí Diseño ve la OT dentro del código y
 * Contabilidad ya la puede facturar.
 */
export function CargarCodigoYOt({
  cotizacionId,
  numero,
  tipoUnidad,
  sugerido,
  sinSugerencia,
  unidad,
}: {
  cotizacionId: string
  numero: string
  tipoUnidad?: string | null
  /**
   * El código interno que se sugiere (pedido 9, migración 20261211200000): el
   * campo nace con él y Administración lo corrige antes de cargar. Sin él, se
   * escribe a mano como antes.
   */
  sugerido?: CodigoSugerido | null
  /** La sugerencia no se pudo leer: la ventana lo dice y el código se escribe a mano. */
  sinSugerencia?: boolean
  /**
   * La unidad que se carga y cuántas lleva la cotización (migración
   * 20261126760000): con más de una, el botón y la ventana dicen cuál es, y
   * `otras` los códigos que ya tienen las demás, para no repetirlos de memoria.
   * `facturadas`, las unidades sin OT que ya tienen una factura propia (su OT se
   * anuló después de facturarla) cuando falta cargar más de una: la factura
   * sigue al número de la unidad, y la OT que lo ocupe se queda con ella
   * (migración 20261126998000), o que Contabilidad facturó antes de su OT
   * (`codigo` nulo, migración 20261229600000). `libres`, las unidades que todavía esperan su
   * OT: con más de una, Administración elige cuál carga (entrega 3, migración
   * 20261127010000) y `cual` es la que viene elegida, la primera libre.
   */
  unidad?: {
    cual: number
    de: number
    libres?: number[]
    otras?: { unidad: number; codigo: string }[]
    facturadas?: { unidad: number; codigo: string | null }[]
  }
}) {
  const varias = unidad && unidad.de > 1 ? unidad : null
  const libresAlAbrir = varias?.libres && varias.libres.length > 0 ? varias.libres : varias ? [varias.cual] : []
  const eligeLaUnidad = libresAlAbrir.length > 1
  // La que la base dijo que ya se tomó (otra persona le cargó su OT, o pasó a otro
  // comprador) sale de la lista sin esperar a que la página se ponga al día.
  const [error, setError] = useState<string | null>(null)
  const [tomadas, setTomadas] = useState<number[]>([])
  const tomada = Number(error?.match(/^La unidad (\d+) de la cotización .*(?:ya tiene su OT|pasó a otro comprador)/)?.[1] ?? 0)
  if (tomada > 0 && !tomadas.includes(tomada)) setTomadas([...tomadas, tomada])
  const quedan = libresAlAbrir.filter((k) => !tomadas.includes(k))
  const libres = quedan.length > 0 ? quedan : libresAlAbrir
  const [elegida, setElegida] = useState(varias?.cual ?? 1)
  const cual = libres.includes(elegida) ? elegida : (libres[0] ?? varias?.cual ?? 1)
  const estaYaFacturada = varias?.facturadas?.find((f) => f.unidad === cual) ?? null
  // La cotización de una sola unidad que Contabilidad facturó antes de su OT (regla 2): no hay
  // unidad que elegir, pero quien carga la OT sabe que esa factura toma el código que ponga.
  const facturadaAntesSola = !varias && Boolean(unidad?.facturadas?.some((f) => f.unidad === 1 && !f.codigo))
  // Las demás libres que ya tienen factura: se nombran todas, no solo la primera.
  const otrasYaFacturadas = varias?.facturadas?.filter((f) => f.unidad !== cual && libres.includes(f.unidad)) ?? []
  const hayYaFacturadas = estaYaFacturada !== null || otrasYaFacturadas.length > 0
  const lasOtras = otrasYaFacturadas.map((f, i) => (
    <span key={f.unidad}>
      {i > 0 && (i === otrasYaFacturadas.length - 1 ? ' y ' : ', ')}
      la unidad {f.unidad}{' '}
      {f.codigo ? (
        <>
          (código <span className="font-mono whitespace-nowrap">{f.codigo}</span>, de una OT que se anuló)
        </>
      ) : (
        '(registrada antes de su OT)'
      )}
    </span>
  ))
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [archivo, setArchivo] = useState<File | null>(null)
  // El que no sirve se queda a la vista en su campo, con el motivo; `archivo` es solo el que sí.
  const [rechazado, setRechazado] = useState<{ archivo: File; motivo: string } | null>(null)
  const [faltaPdf, setFaltaPdf] = useState(false)
  const campoPdf = useRef<HTMLInputElement>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [avisoLectura, setAvisoLectura] = useState('')
  const [numeroOrden, setNumeroOrden] = useState('')
  const [codigo, setCodigo] = useState(sugerido?.codigo ?? '')
  // Cuándo se calculó la sugerencia con la que se abrió la ventana: no cambia
  // aunque la página se ponga al día. Al guardar, la acción pregunta si una
  // unidad nacida después tiene ese código o su correlativo.
  const [sugeridoDesde, setSugeridoDesde] = useState(sugerido?.calculadoEn ?? null)
  // Si la acción dijo que el correlativo ya no está libre, el que sigue ahora.
  const [siguienteNuevo, setSiguienteNuevo] = useState<number | null>(null)
  // Mientras se escribe, el aviso de «no tiene la forma» se calla (a medio escribir nada la tiene).
  const [escribiendoCodigo, setEscribiendoCodigo] = useState(false)
  const [tipo, setTipo] = useState(tipoUnidad ?? '')
  const siguienteVigente = siguienteNuevo ?? sugerido?.siguiente
  const sugeridoVigente = sugerido?.codigo && siguienteNuevo ? sugerido.codigo.replace(/\/\d+$/, `/${siguienteNuevo}`) : (sugerido?.codigo ?? null)
  const contextoDelCodigo = { anio: sugerido?.anio, siguiente: siguienteVigente, tipo }
  const avisoForma = avisoDeLaFormaDelCodigo(codigo, { ...contextoDelCodigo, escribiendo: escribiendoCodigo })
  // El aviso que se calla mientras se escribe guarda su sitio: si naciera al salir
  // del campo, «Guardar» bajaría bajo el puntero y el clic que sale del campo se perdería.
  const avisoReservado = avisoDeLaFormaDelCodigo(codigo, contextoDelCodigo)
  const [fechaEntrega, setFechaEntrega] = useState('')
  const [datosLeidos, setDatosLeidos] = useState<DatosOrdenPdf | null>(null)
  const [enviando, iniciar] = useTransition()
  const enCurso = useRef(false)
  // Cerrada mientras va: el botón que la abre gira y el desenlace se dice a su lado.
  const fuera = useEnvioDeLaVentana(`codigo-y-ot:${cotizacionId}`)
  const [, setCargada] = useEstadoCompartido<OtCargada | null>(OT_CARGADA, null)
  // Cerrada mientras va, o mientras la página se pone al día tras el ok: no se abre otra.
  const ocupado = fuera.sigue || (enviando && !abierto)
  // Al volver de un rechazo, el cursor va al número repetido o al código que no
  // sirve, que se dicen junto a su campo, o al aviso: la ventana estuvo trabada.
  // Lo del código salía en el aviso de abajo, lejos del campo (vigesimoquinta pasada).
  const avisoError = useRef<HTMLParagraphElement>(null)
  const campoNumero = useRef<HTMLInputElement>(null)
  const campoCodigo = useRef<HTMLInputElement>(null)
  const campoUnidad = useRef<HTMLSelectElement>(null)
  const errorNumero = error && /^(Ya hay una OT|El número de la OT)/.test(error) ? error : null
  const errorCodigo = error && /^(Escribe el código interno|El código|PLANTA no es una unidad)/.test(error) ? error : null
  // «…El correlativo que sigue es /N.»: la línea del sugerido pasa a ese.
  const yaNoLibre = errorCodigo ? /El correlativo que sigue es \/(\d+)\./.exec(errorCodigo) : null
  if (yaNoLibre && Number(yaNoLibre[1]) !== siguienteNuevo) setSiguienteNuevo(Number(yaNoLibre[1]))
  /** Pone un código en el campo y deja el cursor ahí: el botón que lo pidió se va. */
  function ponerCodigo(nuevo: string) {
    setCodigo(nuevo)
    if (errorCodigo) setError(null)
    campoCodigo.current?.focus()
  }
  // La unidad elegida que ya no está libre (otra persona le cargó su OT, o pasó a
  // otro comprador) o que no existe: se dice junto a «Unidad» (auditoría de diseño).
  const errorUnidad =
    error && eligeLaUnidad && /^La unidad \d+ de la cotización .*(ya tiene su OT|pasó a otro comprador)|^La cotización .* es de (\d+ unidades: elige|una sola unidad)/.test(error)
      ? error
      : null
  useCursorAlRechazo(enviando, error, () =>
    errorNumero ? campoNumero.current : errorCodigo ? campoCodigo.current : errorUnidad ? campoUnidad.current : avisoError.current,
  )
  // Lo que la persona escribió a mano: la lectura del PDF, aunque termine
  // después o sea de otro PDF, no lo pisa.
  const aMano = useRef(new Set<'numero' | 'fecha' | 'tipo'>())
  // Si el número escrito no es el del PDF, se dice.
  const otroNumero =
    !leyendo && datosLeidos?.numero && numeroOrden.trim() && !mismaOt(numeroOrden, datosLeidos.numero) ? datosLeidos.numero : null
  // Y la fecha de entrega escrita, si no es la del PDF.
  const otraFecha =
    !leyendo && datosLeidos?.fechaEntrega && fechaEntrega && fechaEntrega !== datosLeidos.fechaEntrega ? datosLeidos.fechaEntrega : null

  // La X, Escape, el fondo y «Cancelar»: todos cierran igual (`useEnvioDeLaVentana`).
  function cerrar() {
    fuera.cerrar()
    setAbierto(false)
    // La cargaron en otra pestaña, u otra unidad tomó el código, mientras la ventana
    // estaba abierta: al cerrarla, la tarjeta y el sugerido se ponen al día (con la
    // ventana abierta se habría desmontado). Sin esto, al volver a abrirla ofrecía
    // el código ya tomado.
    if (error && /^Esta cotización ya tiene su OT|^La cotización .* ya tiene su(s)? .*OT|ya no está libre|ya es de otra unidad de esta cotización/.test(error)) {
      refrescarSiEsDeLaPestana(router)
    }
  }

  function abrir() {
    aMano.current.clear()
    setArchivo(null)
    setRechazado(null)
    setFaltaPdf(false)
    setAvisoLectura('')
    setNumeroOrden('')
    setCodigo(sugerido?.codigo ?? '')
    setSugeridoDesde(sugerido?.calculadoEn ?? null)
    setSiguienteNuevo(null)
    setTipo(tipoUnidad ?? '')
    setFechaEntrega('')
    setDatosLeidos(null)
    setError(null)
    setElegida(varias?.cual ?? 1)
    setAbierto(true)
  }

  async function elegirArchivo(elegido: File | undefined) {
    if (!elegido) return
    setError(null)
    setAvisoLectura('')
    setDatosLeidos(null)
    setFaltaPdf(false)
    const motivo = await revisarArchivo(elegido, 'application/pdf,.pdf', MAXIMO_ADJUNTO_MB)
    setArchivo(motivo ? null : elegido)
    setRechazado(motivo ? { archivo: elegido, motivo } : null)
    if (motivo) return
    setLeyendo(true)
    try {
      const datos = await leerArchivoOrden(elegido, setAvisoLectura)
      setDatosLeidos(datos)
      // El número escrito a mano se queda, salvo que sea la misma OT: entonces
      // va el del PDF, que trae el año. Si el año lo trae solo lo escrito, se
      // queda lo escrito: la base completaría el del PDF con el año de hoy.
      const leido = datos.numero
      const numeroAMano = aMano.current.has('numero')
      if (leido) {
        setNumeroOrden((escrito) => {
          if (!numeroAMano || !escrito.trim()) return leido
          if (!mismaOt(escrito, leido)) return escrito
          return conAnio(escrito) && !conAnio(leido) ? escrito : leido
        })
      }
      if (datos.fechaEntrega && !aMano.current.has('fecha')) setFechaEntrega(datos.fechaEntrega)
      if (datos.tipoUnidad && !aMano.current.has('tipo')) setTipo(datos.tipoUnidad)
      setAvisoLectura(datos.numero || datos.fechaEntrega ? 'Datos leídos del PDF. Confírmalos antes de guardar.' : 'No se reconocieron los datos. Complétalos mirando el PDF.')
    } catch {
      setAvisoLectura('No se pudo leer el PDF. Completa los datos mirando la vista previa.')
    } finally {
      setLeyendo(false)
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (enCurso.current) return

    const datos = new FormData(evento.currentTarget)
    if (codigo.trim().length < 2) {
      setError('Escribe el código interno que tendrá la unidad.')
      campoCodigo.current?.focus()
      return
    }
    if (!archivo) {
      // Lo dice su campo, como en la orden nueva, y el cursor va ahí.
      if (!rechazado) setFaltaPdf(true)
      campoPdf.current?.focus()
      return
    }
    if (archivo.type !== 'application/pdf' && !/\.pdf$/i.test(archivo.name)) {
      setError('La orden se sube en PDF.')
      return
    }
    if (archivo.size > MAXIMO_ADJUNTO_MB * 1024 * 1024) {
      setError(`El PDF pesa más de ${MAXIMO_ADJUNTO_MB} MB.`)
      return
    }

    // La sesión pudo cambiar en otra pestaña sin que la traba llegara: se mira en el acto.
    if (laPestanaEsDeOtraCuenta()) return
    enCurso.current = true
    setError(null)
    // De dónde sale: la ida a la tarjeta no sale si la persona ya no está ahí.
    const desde = partida()
    // Como en `useAccion`: «Volver a cargar», el del aviso de arriba tras un
    // despliegue, espera a que la OT vuelva; si no entró no recarga, y si entró
    // deja que vaya a su tarjeta (D17 de la trigesimotercera pasada).
    iniciar(() => mientrasSeEnvia(async (entro, decirArriba) => {
      // Cómo terminó, por si la ventana se cierra mientras va (`useEnvioDeLaVentana`).
      const terminar = fuera.empezar(decirArriba)
      let comoTermino: string | null = null
      const noEntro = (porque: string) => {
        comoTermino = porque
        setError(porque)
      }
      const supabase = createClient()
      // El identificador de la orden se decide acá para que el PDF viaje a su
      // carpeta antes de que la orden exista: así la base las crea juntas.
      const ordenId = crypto.randomUUID()
      const ruta = `ot/${ordenId}/${crypto.randomUUID()}.pdf`
      let subido = false
      try {
        // La pestaña ya se sabe de antes del último despliegue: lo que lo
        // registraría no va a entrar, así que ni se sube (trigésima pasada).
        if (laPestanaEsDeLaVersionAnterior()) {
          noEntro(SE_ACTUALIZO_EL_SISTEMA)
          return
        }
        const { error: falla } = await subirARutaNueva(supabase.storage.from('adjuntos-ot'), ruta, archivo, 'application/pdf', quitarConLaCuenta)
        // Un rechazo con la sesión de otra cuenta no es «No tienes permiso»: es el corte.
        if (falla) seguirConLaCuentaDeLaPestana()
        if (falla) {
          noEntro(`No se pudo subir el PDF de la orden. ${motivoDeSubida(falla)}`)
          return
        }
        subido = true

        datos.set('cotizacion_id', cotizacionId)
        datos.set('orden_id', ordenId)
        datos.set('ruta_pdf', ruta)
        datos.set('nombre_pdf', archivo.name.slice(0, 200))
        datos.set('tamano_pdf', String(archivo.size))
        if (varias) {
          datos.set('unidad', String(cual))
          datos.set('primera_libre', String(libres[0] ?? cual))
        }

        // Si no se guardó, el PDF que ya viajó se quita, para que no quede un
        // archivo que ninguna OT nombra. Sin respuesta se pregunta otra vez con
        // la misma orden: si la primera entró, la base no crea otra, y el PDF
        // que una OT nombra la política no lo deja quitar.
        const r = await anotarSinDejarloSuelto({
          bucket: 'adjuntos-ot',
          ruta,
          anotar: () => cargarCodigoYOt(null, datos),
          sinRespuesta: 'No llegó la respuesta. Recarga la página y mira si la cotización ya tiene su código antes de volver a intentar.',
        })
        subido = false
        if (!r.ok) {
          noEntro(r.error)
          return
        }
        setAbierto(false)
        entro()
        // A su tarjeta, ya con el código y la OT: en «Aprobadas sin código» se
        // iba de la lista y no se veía que había quedado. Si no puede ir sin
        // llevarse otra cosa, lo dice el encabezado. Las dos se llevan la línea
        // de arriba de otro documento, como las demás idas: «La orden quedó
        // registrada» seguía sobre la OT recién cargada (R2 de realización,
        // cuadragésima pasada). Salvo que la persona haya pedido otra pantalla:
        // el encabezado se va con Cotización, y la línea se iba sin nada en su
        // lugar (H1 de funcionalidad, cuadragésima primera pasada).
        const va = vaSolaALaTarjeta(fuera.cerradaMientrasIba(), desde)
        if (va || !pidioOtraPantalla(desde)) ponerIdaQueNoSalio(null)
        if (va) irALaTarjeta(cotizacionId, router, { trasEnviar: true })
        else setCargada({ id: cotizacionId, numero, unidad: varias ? `unidad ${cual} de ${varias.de}` : null })
      } catch (e) {
        // Entró otra cuenta a media cadena: no sigue, y el archivo que haya
        // subido se quita cuando vuelva la tuya (`anotarSinDejarloSuelto`). La
        // ventana dice que no se guardó: al volver, el cursor va ahí.
        if (e instanceof OtraCuentaEnLaPestana) {
          noEntro(NO_SE_GUARDO_OTRA_CUENTA)
          return
        }
        // Lo que se cae acá es la subida: todavía no se guardó.
        if (subido) await quitarConLaCuenta(() => supabase.storage.from('adjuntos-ot').remove([ruta]))
        noEntro(motivoDelFallo(e, 'No se pudo subir el PDF de la orden. Revisa la conexión y vuelve a intentar.'))
      } finally {
        enCurso.current = false
        terminar(comoTermino)
      }
    }))
  }

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2">
        {/* Desde la entrega 1 del plan de las OT en el sistema la OT se crea en
            la pantalla «Crear la OT»; subir el PDF hecho a mano queda por si
            pasa algo (StudioGRCI, 14/12/2026: «deja la opción»). */}
        <Boton type="button" tamano="sm" variante="contorno" onClick={abrir} ocupado={ocupado} aria-describedby={fuera.sigue ? fuera.idDelEstado : undefined}>
          {!ocupado && <Upload aria-hidden className="size-3.5" />}
          {/* La primera libre; en la ventana se elige otra (entrega 3). */}
          {varias ? `Subir el PDF de la OT ${varias.cual} de ${varias.de}` : 'Subir el PDF de la OT'}
        </Boton>
        <EstadoDelEnvio id={fuera.idDelEstado} sigue={fuera.sigue} desenlace={fuera.desenlace} registro="La OT" femenino />
      </span>

      <Ventana
        abierta={abierto}
        alCerrar={cerrar}
        titulo={varias ? `Unidad ${cual} de ${varias.de} de la ${numero}` : `Código interno y OT de la ${numero}`}
        descripcion={
          varias
            ? `Gerencia ya la aprobó. Lleva ${varias.de} unidades: cada una con su código interno y su OT. El cliente y la carrocería salen de la cotización; el código y la OT se guardan juntos.`
            : 'Gerencia ya la aprobó. El cliente y la carrocería salen de la cotización; el código y la OT se guardan juntos.'
        }
        ancho="panoramico"
      >
        <form onSubmit={enviar} className="space-y-4 lg:grid lg:h-full lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-5 lg:space-y-0">
          {/* Con margen a la izquierda: la columna corta lo que sale de ella, y el anillo de foco sale 5 px. */}
          <div className="space-y-4 lg:-ml-2 lg:min-h-0 lg:overflow-y-auto lg:pr-2 lg:pl-2">
          {/* Mientras se registra, nada se cambia: queda lo que se envió. */}
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
          {varias && hayYaFacturadas && (
            <p
              id={`eo-facturada-${cotizacionId}`}
              role="note"
              data-unidad-ya-facturada
              // Ámbar cuando hay que elegir bien la unidad o la factura vino de una OT anulada; si solo
              // dice que la factura de antes de su OT toma este código, gris, como en la de una unidad.
              className={
                eligeLaUnidad || estaYaFacturada?.codigo || otrasYaFacturadas.some((f) => f.codigo)
                  ? 'rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso'
                  : 'rounded-[var(--radius-base)] bg-neutro-suave px-3 py-2 text-sm text-texto'
              }
            >
              {estaYaFacturada ? (
                <>
                  {estaYaFacturada.codigo ? (
                    <>
                      La unidad {cual} ya tiene factura: se facturó con el código{' '}
                      <span className="font-mono whitespace-nowrap">{estaYaFacturada.codigo}</span>, de una OT que se anuló.
                    </>
                  ) : (
                    <>La unidad {cual} ya tiene factura: Contabilidad la registró antes de su OT, y toma el código que pongas aquí.</>
                  )}{' '}
                  {eligeLaUnidad
                    ? `Elígela solo si esta OT es de ese mismo vehículo: la OT que entre en la unidad ${cual} se queda con esa factura.`
                    : estaYaFacturada.codigo
                      ? 'La OT que cargues se queda con esa factura.'
                      : ''}
                  {otrasYaFacturadas.length > 0 && <> También ya {otrasYaFacturadas.length === 1 ? 'tiene' : 'tienen'} factura {lasOtras}.</>}
                </>
              ) : (
                <>
                  Ya {otrasYaFacturadas.length === 1 ? 'tiene' : 'tienen'} factura {lasOtras}. Si esta OT es de
                  {otrasYaFacturadas.length === 1 ? ' ese vehículo, elige esa unidad' : ' uno de esos vehículos, elige su unidad'}: la OT se
                  queda con la factura de la unidad en la que entra.
                </>
              )}
            </p>
          )}
          {facturadaAntesSola && (
            <p
              id={`eo-facturada-${cotizacionId}`}
              role="note"
              data-unidad-ya-facturada
              className="rounded-[var(--radius-base)] bg-neutro-suave px-3 py-2 text-sm text-texto"
            >
              La cotización ya tiene factura: Contabilidad la registró antes de su OT, y toma el código interno que pongas aquí.
            </p>
          )}
          {varias && eligeLaUnidad && (
            <Campo
              etiqueta={`Unidad · faltan ${libres.length} OT de ${varias.de}`}
              htmlFor={`eo-unidad-${cotizacionId}`}
              ayuda="Elige la unidad de este vehículo: la que reemplaza a una OT anulada va en la unidad de esa OT."
              error={errorUnidad ?? undefined}
              requerido
            >
              <Seleccion
                ref={campoUnidad}
                id={`eo-unidad-${cotizacionId}`}
                name="unidad_elegida"
                value={String(cual)}
                onChange={(e) => {
                  setElegida(Number(e.target.value))
                  if (errorUnidad) setError(null)
                }}
                aria-describedby={hayYaFacturadas ? `eo-facturada-${cotizacionId}` : undefined}
                data-elige-la-unidad
                required
              >
                {libres.map((k) => {
                  const facturada = varias.facturadas?.find((f) => f.unidad === k)
                  return (
                    <option key={k} value={k}>
                      {`Unidad ${k} de ${varias.de}${facturada ? (facturada.codigo ? ` · ya facturada (${facturada.codigo})` : ' · ya facturada, antes de su OT') : ''}`}
                    </option>
                  )
                })}
              </Seleccion>
            </Campo>
          )}
          {/* El campo y lo que dice de él van juntos: 6 px, como la ayuda de un Campo. */}
          <div className="space-y-1.5">
            <Campo
              etiqueta="Código interno"
              htmlFor="eo-codigo-interno"
              ayuda={
                (varias
                  ? 'El de esta unidad, como VSC_SR_O4_6_26/30: cada unidad de la cotización lleva el suyo.'
                  : 'El que tendrá la unidad, como VSC_SR_O4_6_26/30. Si ya existe para este cliente, la OT se suma a esa unidad.') +
                (sugerido?.codigo
                  ? ' El sugerido toma las partes del último código de esta carrocería y el correlativo que sigue: corrígelo si esta unidad lleva otra configuración.'
                  : '')
              }
              error={errorCodigo ?? undefined}
              requerido
            >
              <Entrada
                ref={campoCodigo}
                id="eo-codigo-interno"
                name="codigo_interno"
                autoComplete="off"
                autoCapitalize="characters"
                required
                minLength={2}
                maxLength={40}
                value={codigo}
                onChange={(e) => {
                  if (errorCodigo) setError(null)
                  setCodigo(e.target.value)
                }}
                onFocus={() => setEscribiendoCodigo(true)}
                onBlur={() => setEscribiendoCodigo(false)}
                // Los códigos que ya tienen las otras unidades también se leen al llegar al campo.
                // Y el aviso de la unidad ya facturada: el cursor cae aquí, y sin esto el lector de pantalla lo salta.
                aria-describedby={
                  [
                    (varias && hayYaFacturadas) || facturadaAntesSola ? `eo-facturada-${cotizacionId}` : null,
                    sugerido || sinSugerencia ? `eo-sugerido-${cotizacionId}` : null,
                    avisoForma ? `eo-forma-${cotizacionId}` : null,
                    varias?.otras?.length ? `eo-otras-${cotizacionId}` : null,
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
                // El cero con su raya: el pedido 9 nació de «04» escrito por «O4», y en letra fija casi no se distinguen.
                className="font-mono slashed-zero"
              />
            </Campo>
            {/* Lo que el sistema sugiere y la forma del código (pedido 9): a la vista, no en la «i». */}
            {sugeridoDesde && <input type="hidden" name="sugerido_desde" value={sugeridoDesde} />}
            {(sugerido || sinSugerencia) && (
              <p
                id={`eo-sugerido-${cotizacionId}`}
                className="text-xs text-texto-suave"
                data-codigo-sugerido={sugeridoVigente ?? ''}
                data-de-donde={sugerido?.deDonde ?? 'NO_SE_LEYO'}
              >
                {!sugerido ? (
                  <>No se pudo armar el código sugerido: escríbelo a mano.</>
                ) : sugeridoVigente ? (
                  <>
                    Sugerido: <span className="font-mono text-texto slashed-zero">{sugeridoVigente}</span>
                    {sugerido.anterior && (
                      <>
                        {' '}· sale de <span className="font-mono slashed-zero">{sugerido.anterior}</span>
                      </>
                    )}
                    {codigo.trim().toUpperCase() !== sugeridoVigente && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="inline-flex items-center font-medium text-acento hover:underline pointer-coarse:min-h-11"
                          onClick={() => ponerCodigo(sugeridoVigente)}
                          data-volver-al-sugerido
                        >
                          Volver al sugerido
                        </button>
                      </>
                    )}
                  </>
                ) : sugerido.deDonde === 'SU_OT_ANULADA' && sugerido.anterior ? (
                  <>
                    La OT anulada de esta cotización tenía el código{' '}
                    <span className="font-mono text-texto slashed-zero">{sugerido.anterior}</span>: si es el mismo vehículo, usa ese;
                    si es otro, el correlativo que sigue en 20{sugerido.anio} es{' '}
                    <span className="font-mono text-texto slashed-zero">/{siguienteVigente}</span>.
                    {codigo.trim().toUpperCase() !== sugerido.anterior.toUpperCase() && (
                      <>
                        {' '}
                        <button
                          type="button"
                          className="inline-flex items-center font-medium text-acento hover:underline pointer-coarse:min-h-11"
                          onClick={() => ponerCodigo(sugerido.anterior ?? '')}
                          data-usar-el-de-la-anulada
                        >
                          Usar ese código
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    Esta carrocería todavía no tiene un código anterior:{' '}
                    {sugerido.inicio ? (
                      <>
                        según el catálogo empieza como <span className="font-mono text-texto slashed-zero">{sugerido.inicio}_</span>, falta el
                        número de la configuración, y{' '}
                      </>
                    ) : null}
                    el correlativo que sigue en 20{sugerido.anio} es <span className="font-mono text-texto slashed-zero">/{siguienteVigente}</span>.
                  </>
                )}
              </p>
            )}
            <p id={`eo-forma-${cotizacionId}`} role="status" className={avisoReservado ? 'text-xs text-aviso' : 'sr-only'} data-forma-del-codigo>
              {avisoForma ?? (avisoReservado ? <span className="invisible" aria-hidden="true">{avisoReservado}</span> : '')}
            </p>
          </div>
          {varias && varias.otras && varias.otras.length > 0 && (
            <p id={`eo-otras-${cotizacionId}`} className="text-xs text-texto-suave">
              Ya tienen código:{' '}
              {varias.otras.map((o, i) => (
                <span key={o.unidad}>
                  {i > 0 && ' · '}
                  unidad {o.unidad} <span className="font-mono text-texto">{o.codigo}</span>
                </span>
              ))}
            </p>
          )}

          <Campo etiqueta="PDF de la OT" htmlFor={`aprobar-pdf-${cotizacionId}`} requerido>
            <ElegirArchivo
              ref={campoPdf}
              id={`aprobar-pdf-${cotizacionId}`}
              required
              accept="application/pdf,.pdf"
              texto="Elegir el PDF de la OT"
              hastaMb={MAXIMO_ADJUNTO_MB}
              archivo={archivo ?? rechazado?.archivo ?? null}
              aviso={rechazado?.motivo ?? (faltaPdf ? 'Falta el PDF de la OT: sin él no se guarda' : null)}
              estado={leyendo ? avisoLectura || 'Leyendo el PDF…' : null}
              onChange={(e) => void elegirArchivo(e.target.files?.[0])}
            />
          </Campo>

          {!leyendo && avisoLectura && <p role="status" className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-sm text-texto-suave">{avisoLectura}</p>}
          {datosLeidos && (datosLeidos.cliente || datosLeidos.producto) && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-xs text-texto-suave">
            {datosLeidos.cliente && <><dt>Cliente</dt><dd className="text-texto">{datosLeidos.cliente}</dd></>}
            {datosLeidos.producto && <><dt>Producto</dt><dd className="text-texto">{datosLeidos.producto}</dd></>}
          </dl>}

          {/* El número lo trae el papel (migración 108): el sistema ya no le
              pone otro, para que la OT en la mano y la de la pantalla sean la
              misma. */}
          <Campo
            etiqueta="N.º de la OT"
            htmlFor="eo-numero"
            ayuda="El que trae su PDF: 2922, o 2922-2026 si quieres escribir el año"
            error={errorNumero ?? undefined}
            requerido
          >
            <Entrada
              ref={campoNumero}
              id="eo-numero"
              name="numero"
              autoComplete="off"
              // Texto y no `numeric`: el teclado de cifras del iPhone no trae el guion del año.
              inputMode="text"
              required
              maxLength={11}
              value={numeroOrden}
              onChange={(e) => {
                aMano.current.add('numero')
                if (errorNumero) setError(null)
                setNumeroOrden(e.target.value)
              }}
              placeholder="2922"
            />
          </Campo>
          {otroNumero && (
            <p role="status" className="-mt-2 text-xs text-aviso">
              El PDF dice la OT {otroNumero}: revisa el número.
            </p>
          )}

          <div className="grid gap-4">
            <Campo
              etiqueta="Tipo"
              htmlFor="eo-tipo"
              ayuda={tipoUnidad ? 'Propuesto por la carrocería de la cotización' : undefined}
              requerido
            >
              <Seleccion
                id="eo-tipo"
                name="tipo_unidad"
                required
                value={tipo}
                onChange={(e) => {
                  aMano.current.add('tipo')
                  setTipo(e.target.value)
                }}
              >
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
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <h3 className="text-sm font-medium sm:col-span-2">Datos del chasis</h3>
            <Campo etiqueta="Marca" htmlFor="eo-marca">
              <Entrada id="eo-marca" name="marca" autoComplete="off" placeholder="Volvo" maxLength={80} />
            </Campo>
            <Campo etiqueta="Modelo" htmlFor="eo-modelo">
              <Entrada id="eo-modelo" name="modelo" autoComplete="off" placeholder="FMX 8x4" maxLength={80} />
            </Campo>
          </div>

          {/* «Fecha de entrega prometida» no se entendía (observación de Gerencia, 27/10). */}
          <Campo
            etiqueta="Fecha de entrega al cliente"
            htmlFor="eo-fecha"
            ayuda="El día prometido al cliente, según la OT. Si todavía no está, cárgala sin fecha: queda pendiente en Órdenes de trabajo"
          >
            <Entrada
              id="eo-fecha"
              name="fecha_entrega"
              type="date"
              value={fechaEntrega}
              onChange={(e) => {
                aMano.current.add('fecha')
                setFechaEntrega(e.target.value)
              }}
            />
          </Campo>
          {otraFecha && (
            <p role="status" className="-mt-2 text-xs text-aviso">
              El PDF dice la entrega el {fecha(otraFecha)}: revisa la fecha.
            </p>
          )}

          </fieldset>

          <Falla ref={avisoError} texto={errorNumero || errorCodigo || errorUnidad ? null : error} />

          {/* Fuera de lo trabado: «Cancelar» cierra también mientras se envía, como la X (D2 de la trigesimosexta pasada). */}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Boton type="button" variante="contorno" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="lg" cargando={enviando} disabled={leyendo} className="w-full sm:w-auto">
              Guardar código y OT
            </Boton>
          </div>
          </div>
          <aside aria-label="Vista previa de la orden de trabajo" className="flex min-h-[22rem] flex-col overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie-2 lg:min-h-0">
            <div className="border-b border-borde px-4 py-3">
              <p className="text-sm font-semibold text-texto">Vista previa de la OT</p>
              <p className="truncate text-xs text-texto-suave">{archivo?.name ?? 'Elige el PDF para comparar los datos'}</p>
            </div>
            {archivo ? <VistaPreviaPdf key={`${archivo.name}-${archivo.lastModified}-${archivo.size}`} archivo={archivo} titulo="PDF de la orden de trabajo" /> : <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-texto-suave">El PDF aparecerá aquí al seleccionarlo.</div>}
          </aside>
        </form>
      </Ventana>
    </>
  )
}

/** «390-2025» trae el año; «390» no. */
const conAnio = (t: string) => /-\d{4}$/.test(t.trim())

/** 390, 0390 y 0390-2026 son la misma OT; el año, si se escribe en los dos, se compara. */
function mismaOt(a: string, b: string) {
  const partes = (t: string) => /^0*(\d+)(?:-(\d{4}))?$/.exec(t.trim())
  const x = partes(a)
  const y = partes(b)
  if (!x || !y) return a.trim() === b.trim()
  return x[1] === y[1] && (!x[2] || !y[2] || x[2] === y[2])
}
