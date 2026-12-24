'use client'

import { Plus, Undo2, Upload } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition, type FormEvent } from 'react'

import { crearClienteRapido } from '@/app/(app)/clientes/acciones'
import { crearCarroceria } from '@/app/(app)/configuracion/acciones'
import { EstadoDelEnvio, useEnvioDeLaVentana, useLoQueDiceLaVentana } from '@/components/avance/selector-fotos'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { Ventana } from '@/components/ui/ventana'
import { VistaPreviaPdf } from '@/components/ui/vista-previa-pdf'
import { motivoDeSubida } from '@/lib/acciones'
import { MAXIMO_ADJUNTO_MB } from '@/lib/adjuntos'
import { ACEPTA_COTIZACION, ayudaDelMonto, leerCabeceraDeArchivo, tipoDeCotizacion, totalDelDocumentoSiNoCalza } from '@/lib/archivo-cotizacion'
import {
  buscarCliente,
  nombreParaCatalogo,
  type TotalCotizacion,
  proponerCarroceria,
  type CabeceraCotizacion,
  type PropuestaCarroceria,
} from '@/lib/cotizacion-pdf'
import { laPestanaEsDeLaVersionAnterior, laPestanaEsDeOtraCuenta, mientrasSeEnvia, motivoDelFallo, NO_SE_GUARDO_OTRA_CUENTA, OtraCuentaEnLaPestana, quitarConLaCuenta, refrescarSiEsDeLaPestana, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, useCursorAlRechazo } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'
import { createClient } from '@/lib/supabase/client'

import { registrarCotizacionPdf } from './acciones'

type Cliente = { id: string; razon_social: string; tipo_documento: string; numero_documento: string }
type Carroceria = { id: string; nombre: string }
type TipoDocumento = 'RUC' | 'DNI' | 'CE' | 'PASAPORTE'

/**
 * Subir la cotización que se le mandó al cliente (migraciones 101, 102 y 103),
 * en PDF o en Word.
 *
 * Al elegir el archivo se lee su cabecera en el navegador —número, «Señores», RUC y
 * el título— y el formulario sale lleno: el cliente reconocido por su RUC, o
 * listo para registrarse si es nuevo; la carrocería del catálogo que nombra el
 * título, o una nueva con ese nombre. Todo se puede cambiar antes de subir.
 *
 * Nunca se elige un cliente de oficio. Con uno solo registrado, el formulario
 * lo dejaba puesto y una cotización de otro cliente se subía a su nombre.
 *
 * Al subir va todo en orden —cliente nuevo, carrocería nueva, el PDF, la
 * anotación— y lo que ya se creó queda elegido: si algo falla después, el
 * reintento no duplica al cliente ni la carrocería.
 */
// Lo de la ventana de la cotización nueva, que el botón y su renglón de estado comparten.
const CLAVE = 'cotizacion-nueva'
const AVISO = `${CLAVE}:aviso`
const ID_DEL_ESTADO = 'estado-de-subir-cotizacion'

/**
 * Cómo va la cotización que se sube con `SubirCotizacion`: que sigue en camino,
 * que entró o por qué no. Va en el renglón de estado del encabezado
 * (`EncabezadoPagina`), montado siempre: el lector no oye una región que nace
 * con su texto.
 */
export function EstadoDeSubirCotizacion() {
  const [aviso] = useEstadoCompartido<string | null>(AVISO, null)
  const { sigue, desenlace: dicho } = useLoQueDiceLaVentana(CLAVE)
  // Con la frase del éxito a la vista, el «se subió» de la ventana cerrada no se repite.
  const desenlace = aviso && dicho?.tono === 'entro' ? null : dicho
  return (
    <>
      <span role="status" className={aviso ? 'text-xs font-medium text-exito' : 'sr-only'}>
        {aviso}
      </span>
      <EstadoDelEnvio id={ID_DEL_ESTADO} sigue={sigue} desenlace={desenlace} registro="La cotización" femenino />
    </>
  )
}

export function SubirCotizacion({ clientes, carrocerias }: { clientes: Cliente[]; carrocerias: Carroceria[] }) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [lectura, setLectura] = useState<CabeceraCotizacion | null>(null)
  const [total, setTotal] = useState<TotalCotizacion>({ monto: null, moneda: null })
  const [totalLeido, setTotalLeido] = useState<TotalCotizacion | null>(null)
  const totalDelDocumento = totalDelDocumentoSiNoCalza(total, totalLeido)
  // Si el total trae IGV: sin ese dato el margen de la OT saldría inflado en el 18 % de la venta.
  const [incluyeIgv, setIncluyeIgv] = useState<'' | 'si' | 'no'>('')
  // Cómo paga el cliente: Gerencia la lee al aprobar, y en la OT solo la ven
  // quienes ven lo comercial (plan de las OT en el sistema, entrega 2).
  const [formaPago, setFormaPago] = useState('')
  const [progreso, setProgreso] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Por qué el archivo elegido no sirve: va en su campo, no con los errores de subir.
  const [avisoArchivo, setAvisoArchivo] = useState<string | null>(null)
  // Lo que entró, mientras la persona siga en Cotización. Sin `guardar`: decía
  // que Gerencia la revisa, y seguía junto a la cotización que Gerencia ya
  // había rechazado (funcionalidad H5 de la trigesimoséptima pasada). Lo que no
  // entró sí se queda (`useEnvioDeLaVentana`), y lo que entró con la ventana
  // cerrada también, en pasado (`alEntrar`): con la persona en Clientes al
  // contestar, al volver nada decía que había entrado (F3 de la trigesimoctava).
  const [, setAviso] = useEstadoCompartido<string | null>(AVISO, null)
  const [enviando, iniciar] = useTransition()
  const enCurso = useRef(false)
  const campoArchivo = useRef<HTMLInputElement>(null)
  // Al volver de un rechazo, el cursor va al número repetido o al aviso.
  const campoNumero = useRef<HTMLInputElement>(null)
  const avisoError = useRef<HTMLParagraphElement>(null)
  // El número repetido se dice junto a su campo, que se marca; lo demás, abajo.
  const errorNumero = error?.startsWith('Ya hay una cotización con el número') ? error : null
  useCursorAlRechazo(enviando, error, () => (errorNumero ? campoNumero.current : avisoError.current))
  // Lo que la persona escribió o eligió a mano: la lectura del archivo, aunque
  // termine después o sea de otro archivo, no lo pisa.
  const aMano = useRef(new Set<'numero' | 'unidades' | 'monto' | 'moneda' | 'igv' | 'cliente' | 'carroceria'>())

  const [numero, setNumero] = useState('')
  // Cerrada mientras va: el botón que la abre gira, y el desenlace se dice
  // debajo, en el renglón de estado del encabezado.
  const fuera = useEnvioDeLaVentana(CLAVE, {
    que: numero.trim() ? `la cotización ${numero.trim()}` : 'la cotización',
    idDelEstado: ID_DEL_ESTADO,
    alEntrar: { dice: 'se subió y se envió a Gerencia.' },
  })
  // Cuántas unidades lleva: Administración carga una OT por cada una (migración 20261126760000).
  const [unidades, setUnidades] = useState('1')
  // Las que dice el documento: si quedan otras, se avisa en ámbar, como el monto.
  const [unidadesLeidas, setUnidadesLeidas] = useState<number | null>(null)
  const unidadesNoCalzan = unidadesLeidas !== null && unidades.trim() !== '' && Number(unidades) !== unidadesLeidas

  const [listaClientes, setListaClientes] = useState(clientes)
  const [clienteNuevo, setClienteNuevo] = useState(false)
  const [clienteId, setClienteId] = useState('')
  const [reconocido, setReconocido] = useState(false)
  const [tipoDoc, setTipoDoc] = useState<TipoDocumento>('RUC')
  const [numeroDoc, setNumeroDoc] = useState('')
  const [razonSocial, setRazonSocial] = useState('')

  const [listaCarrocerias, setListaCarrocerias] = useState(carrocerias)
  const [carroceriaNueva, setCarroceriaNueva] = useState(false)
  const [carroceriaId, setCarroceriaId] = useState('')
  const [propuesta, setPropuesta] = useState<PropuestaCarroceria | null>(null)
  const [nombreCarroceria, setNombreCarroceria] = useState('')

  // La X, Escape, el fondo y «Cancelar»: todos cierran igual (`useEnvioDeLaVentana`).
  function cerrar() {
    fuera.cerrar()
    setAbierto(false)
  }

  function abrir() {
    aMano.current.clear()
    setArchivo(null)
    setLectura(null)
    setTotal({ monto: null, moneda: null })
    setTotalLeido(null)
    setIncluyeIgv('')
    setFormaPago('')
    setProgreso('')
    setError(null)
    setAvisoArchivo(null)
    setAviso(null)
    setNumero('')
    setUnidades('1')
    setUnidadesLeidas(null)
    setListaClientes(clientes)
    setClienteNuevo(false)
    setClienteId('')
    setReconocido(false)
    setTipoDoc('RUC')
    setNumeroDoc('')
    setRazonSocial('')
    setListaCarrocerias(carrocerias)
    setCarroceriaNueva(false)
    setCarroceriaId('')
    setPropuesta(null)
    setNombreCarroceria('')
    setAbierto(true)
  }

  /** Lo que se leyó llena el formulario; lo que no, o lo que la persona ya puso a mano, se deja como estaba. */
  function aplicar(r: CabeceraCotizacion) {
    setLectura(r)
    if (r.numero && !aMano.current.has('numero')) setNumero(r.numero)

    if (!aMano.current.has('cliente')) {
      const registrado = buscarCliente(r, listaClientes)
      setReconocido(Boolean(registrado))
      if (registrado) {
        setClienteNuevo(false)
        setClienteId(registrado.id)
      } else if (r.cliente || r.documento) {
        setClienteNuevo(true)
        setClienteId('')
        setTipoDoc(r.documento?.tipo ?? 'RUC')
        setNumeroDoc(r.documento?.numero ?? '')
        setRazonSocial(r.cliente ?? '')
      }
    }

    const prop = proponerCarroceria(r.producto, listaCarrocerias)
    setPropuesta(prop)
    if (!aMano.current.has('carroceria')) {
      setCarroceriaNueva(false)
      setCarroceriaId(prop?.id ?? '')
      setNombreCarroceria(r.producto ? nombreParaCatalogo(r.producto) : '')
    }
  }

  async function elegirArchivo(elegido: File | undefined) {
    if (!elegido) return
    setError(null)
    setLectura(null)
    setTotalLeido(null)
    setUnidadesLeidas(null)
    const noSirve = await revisarArchivo(elegido, ACEPTA_COTIZACION, MAXIMO_ADJUNTO_MB)
    setArchivo(elegido)
    setAvisoArchivo(noSirve)
    if (noSirve) return

    setLeyendo(true)
    try {
      const resultado = await leerCabeceraDeArchivo(elegido, setProgreso)
      aplicar(resultado.cabecera)
      setTotalLeido(resultado.total)
      const montoAMano = aMano.current.has('monto')
      const monedaAMano = aMano.current.has('moneda')
      setTotal((v) => ({
        monto: montoAMano ? v.monto : resultado.total.monto,
        moneda: monedaAMano ? v.moneda : resultado.total.moneda,
      }))
      if (!aMano.current.has('igv')) setIncluyeIgv(resultado.incluyeIgv === null ? '' : resultado.incluyeIgv ? 'si' : 'no')
      setUnidadesLeidas(resultado.unidades)
      if (resultado.unidades !== null && !aMano.current.has('unidades')) setUnidades(String(resultado.unidades))
    } finally {
      setLeyendo(false)
    }
  }

  function validar(): string | null {
    if (!archivo) return 'Elige el PDF o el Word de la cotización.'
    if (!tipoDeCotizacion(archivo)) return 'La cotización se sube en PDF o en Word.'
    if (archivo.size > MAXIMO_ADJUNTO_MB * 1024 * 1024) return `El archivo pesa más de ${MAXIMO_ADJUNTO_MB} MB.`
    if (numero.trim().length < 3) return 'Escribe el número que dice la cotización.'
    if (!total.monto || !Number.isFinite(Number(total.monto)) || Number(total.monto) <= 0) return 'Escribe el monto total de venta de la cotización.'
    if (!total.moneda) return 'Confirma si el total está en soles o dólares.'
    if (!incluyeIgv) return 'Indica si el total de la cotización incluye IGV.'
    if (formaPago.trim().length < 3) return 'Escribe la forma de pago que dice la cotización.'
    if (clienteNuevo) {
      if (razonSocial.trim().length < 3) return 'Escribe el nombre o la razón social del cliente nuevo.'
      if (tipoDoc === 'RUC' && !/^\d{11}$/.test(numeroDoc.trim())) return 'El RUC del cliente tiene 11 dígitos.'
      if (tipoDoc === 'DNI' && !/^\d{8}$/.test(numeroDoc.trim())) return 'El DNI del cliente tiene 8 dígitos.'
      if (numeroDoc.trim().length < 6) return 'Escribe el documento del cliente nuevo.'
    } else if (!clienteId) {
      return 'Elige el cliente.'
    }
    if (carroceriaNueva ? nombreCarroceria.trim().length < 3 : !carroceriaId) {
      return carroceriaNueva ? 'Escribe el nombre de la carrocería nueva.' : 'Elige qué se fabrica.'
    }
    return null
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (enCurso.current) return
    // Lo que falta o no sirve del archivo lo dice su campo, y el cursor va ahí:
    // uno vacío o un Word con otro nombre no se sube aunque lo demás esté lleno.
    if (!archivo || avisoArchivo) {
      if (!archivo) setAvisoArchivo('Falta la cotización: elige el PDF o el Word')
      campoArchivo.current?.focus()
      return
    }

    const falta = validar()
    const tipo = archivo ? tipoDeCotizacion(archivo) : null
    if (falta || !archivo || !tipo) {
      setError(falta)
      return
    }

    // La sesión pudo cambiar en otra pestaña sin que la traba llegara: se mira en el acto.
    if (laPestanaEsDeOtraCuenta()) return
    enCurso.current = true
    setError(null)
    // Como en `useAccion`: «Volver a cargar», el del aviso de arriba tras un
    // despliegue, espera a que la cotización vuelva, y si no entró no recarga.
    // Recargaba a los 120 ms, con la subida o el registro en camino, y la
    // cotización no quedaba sin que nada lo dijera (D17 de la trigesimotercera).
    iniciar(() => mientrasSeEnvia(async (entro, decirArriba) => {
      // Cómo terminó, por si la ventana se cierra mientras va (`useEnvioDeLaVentana`).
      const terminar = fuera.empezar(decirArriba)
      let comoTermino: string | null = null
      const noEntro = (porque: string) => {
        comoTermino = porque
        setError(porque)
      }
      const supabase = createClient()
      const id = crypto.randomUUID()
      const ruta = `cot/${id}/${crypto.randomUUID()}.${tipo.extension}`
      let subido = false
      try {
        let cliente = clienteId
        if (clienteNuevo) {
          const datos = new FormData()
          datos.set('tipo_documento', tipoDoc)
          datos.set('numero_documento', numeroDoc.trim())
          datos.set('razon_social', razonSocial.trim())
          const r = await crearClienteRapido(null, datos)
          if (!r.ok || !r.datos) {
            noEntro(r.ok ? 'No se pudo registrar el cliente.' : r.error)
            return
          }
          const creado = r.datos
          cliente = creado.id
          // Queda elegido: si lo que sigue falla, el reintento no lo vuelve a crear.
          setListaClientes((lista) =>
            lista.some((c) => c.id === creado.id)
              ? lista
              : [...lista, { id: creado.id, razon_social: creado.razon_social, tipo_documento: tipoDoc, numero_documento: creado.numero_documento }],
          )
          setClienteId(creado.id)
          setClienteNuevo(false)
          setReconocido(true)
        }

        let carroceria = carroceriaId
        if (carroceriaNueva) {
          // Cada paso sale con la sesión de ese momento: se mira antes de cada uno.
          seguirConLaCuentaDeLaPestana()
          const datos = new FormData()
          datos.set('nombre', nombreCarroceria.trim())
          const r = await crearCarroceria(null, datos)
          if (!r.ok || !r.datos) {
            noEntro(r.ok ? 'No se pudo agregar la carrocería.' : r.error)
            return
          }
          const creada = r.datos
          carroceria = creada.id
          setListaCarrocerias((lista) => (lista.some((c) => c.id === creada.id) ? lista : [...lista, creada]))
          setCarroceriaId(creada.id)
          setCarroceriaNueva(false)
        }

        seguirConLaCuentaDeLaPestana()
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
        datos.set('numero', numero.trim())
        datos.set('cantidad_unidades', unidades.trim())
        datos.set('cliente_id', cliente)
        datos.set('tipo_carroceria_id', carroceria)
        datos.set('ruta_storage', ruta)
        datos.set('mime_type', tipo.mime)
        datos.set('nombre_archivo', archivo.name.slice(0, 200))
        datos.set('tamano_bytes', String(archivo.size))
        datos.set('monto_venta', total.monto ?? '')
        datos.set('moneda', total.moneda ?? '')
        datos.set('incluye_igv', incluyeIgv)
        datos.set('forma_pago', formaPago.trim())

        // Si la base dice que no, o no responde y la cotización no quedó, el
        // archivo se quita: uno que ninguna fila nombra no lo ve nadie.
        const r = await anotarSinDejarloSuelto({
          bucket: 'cotizaciones-pdf',
          ruta,
          anotar: () => registrarCotizacionPdf(null, datos),
          sinRespuesta: 'No llegó la respuesta. Recarga la lista y mira si la cotización quedó antes de volver a subirla.',
        })
        subido = false
        if (!r.ok) {
          noEntro(r.error)
          return
        }
        setAviso(r.mensaje ?? 'Cotización subida.')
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
        // Lo único que puede caerse acá es la carrocería nueva o la subida:
        // la cotización todavía no se anotó.
        if (subido) await quitarConLaCuenta(() => supabase.storage.from('cotizaciones-pdf').remove([ruta]))
        // Desde una pestaña de antes del último despliegue, reintentar no entra
        // nunca: se dice que hay que recargar (vigesimonovena pasada).
        noEntro(motivoDelFallo(e, 'No se pudo registrar la cotización. Vuelve a intentar.'))
      } finally {
        enCurso.current = false
        terminar(comoTermino)
      }
    }))
  }

  const leido = lectura && (lectura.numero || lectura.cliente || lectura.documento || lectura.producto)
  // Cerrada mientras va, o mientras la página se pone al día tras el ok: no se abre otra.
  const ocupado = fuera.sigue || (enviando && !abierto)

  return (
    <>
      {/* Cómo va, en el renglón de estado del encabezado (`EstadoDeSubirCotizacion`): junto al botón lo corría. */}
      <Boton onClick={abrir} ocupado={ocupado} aria-describedby={fuera.sigue ? fuera.idDelEstado : undefined}>
        {!ocupado && <Upload aria-hidden className="size-4" />}
        Subir cotización
      </Boton>

      <Ventana
        abierta={abierto}
        alCerrar={cerrar}
        titulo="Subir la cotización"
        descripcion="La que se le mandó al cliente, en PDF o en Word. Al elegirla se leen su número, el cliente y qué se fabrica: revisa que esté bien y súbela."
        ancho="panoramico"
      >
        <form onSubmit={enviar} className="space-y-4 lg:grid lg:h-full lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-5 lg:space-y-0">
          {/* Con margen a la izquierda: la columna corta lo que sale de ella, y el anillo de foco sale 5 px. */}
          <div className="space-y-4 lg:-ml-2 lg:min-h-0 lg:overflow-y-auto lg:pr-2 lg:pl-2">
          {/* Mientras se registra, nada se cambia: queda lo que se envió. */}
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
          <Campo etiqueta="La cotización" htmlFor="cot-archivo" requerido>
            <ElegirArchivo
              ref={campoArchivo}
              id="cot-archivo"
              required
              accept={ACEPTA_COTIZACION}
              hastaMb={MAXIMO_ADJUNTO_MB}
              archivo={archivo}
              aviso={avisoArchivo}
              estado={leyendo ? progreso || 'Leyendo el archivo…' : null}
              onChange={(e) => void elegirArchivo(e.target.files?.[0])}
            />
          </Campo>

          {lectura && !leyendo && (
            <div role="status" className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-xs text-texto-suave">
              {leido ? (
                <>
                  <p className="font-medium text-texto">Leído del archivo</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                    {lectura.numero && (
                      <>
                        <dt>Número</dt>
                        <dd className="tabular text-texto">{lectura.numero}</dd>
                      </>
                    )}
                    {(lectura.cliente || lectura.documento) && (
                      <>
                        <dt>Señores</dt>
                        <dd className="text-texto">
                          {lectura.cliente ?? '—'}
                          {lectura.documento && (
                            <span className="tabular text-texto-suave">
                              {' '}
                              · {lectura.documento.tipo} {lectura.documento.numero}
                            </span>
                          )}
                        </dd>
                      </>
                    )}
                    {lectura.producto && (
                      <>
                        <dt>Título</dt>
                        <dd className="text-texto">{lectura.producto}</dd>
                      </>
                    )}
                    {unidadesLeidas !== null && (
                      <>
                        <dt>Cantidad</dt>
                        <dd className="tabular text-texto">
                          {unidadesLeidas === 1 ? '1 unidad' : `${unidadesLeidas} unidades`}
                        </dd>
                      </>
                    )}
                  </dl>
                </>
              ) : (
                <p>No se encontró la cabecera de la cotización (¿es un escaneo o un Word antiguo?). Llena los datos a mano.</p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Campo etiqueta="Número de la cotización" htmlFor="cot-numero" ayuda="El que dice la cotización" error={errorNumero ?? undefined} requerido>
              <Entrada
                ref={campoNumero}
                id="cot-numero"
                value={numero}
                onChange={(e) => {
                  aMano.current.add('numero')
                  if (errorNumero) setError(null)
                  setNumero(e.target.value)
                }}
                required
                maxLength={40}
                placeholder="3522-2025"
                autoComplete="off"
              />
            </Campo>
            <div className="space-y-1.5">
            <Campo
              etiqueta="Unidades"
              htmlFor="cot-unidades"
              ayuda={unidadesLeidas !== null && !unidadesNoCalzan ? 'Leídas del documento' : 'Una OT por cada una'}
              requerido
            >
              <Entrada
                id="cot-unidades"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                step={1}
                value={unidades}
                onChange={(e) => {
                  aMano.current.add('unidades')
                  setUnidades(e.target.value)
                }}
                required
                className="tabular"
              />
            </Campo>
            {unidadesNoCalzan && (
              <p role="status" className="text-xs text-pretty text-aviso">
                El documento dice {unidadesLeidas === 1 ? '1 unidad' : `${unidadesLeidas} unidades`}: revisa.
              </p>
            )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_11rem]">
            {/* El aviso va pegado al monto: a 390 las columnas se apilan y abajo quedaría lejos. */}
            <div className="space-y-1.5">
              <Campo etiqueta="Monto total de venta" htmlFor="cot-monto" ayuda={ayudaDelMonto(total, totalLeido)} requerido>
                <Entrada id="cot-monto" value={total.monto ?? ''} onChange={(e) => {
                    aMano.current.add('monto')
                    setTotal((v) => ({ ...v, monto: e.target.value }))
                  }} inputMode="decimal" placeholder="0.00" required />
              </Campo>
              {totalDelDocumento && (
                <p role="status" className="text-xs text-pretty text-aviso">
                  El documento dice {totalDelDocumento}: revisa el total.
                </p>
              )}
            </div>
            <Campo etiqueta="Moneda" htmlFor="cot-moneda" requerido>
              <Seleccion id="cot-moneda" value={total.moneda ?? ''} onChange={(e) => {
                  aMano.current.add('moneda')
                  setTotal((v) => ({ ...v, moneda: e.target.value === 'PEN' || e.target.value === 'USD' ? e.target.value : null }))
                }} required>
                <option value="" disabled>Confirma</option>
                <option value="PEN">Soles (S/)</option>
                <option value="USD">Dólares (US$)</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="¿Incluye IGV?" htmlFor="cot-igv" requerido>
              <Seleccion
                id="cot-igv"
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
            htmlFor="cot-forma-pago"
            ayuda="La que dice la cotización. Gerencia la ve al aprobar; en la OT la ven Gerencia, Administración, Contabilidad y Tesorería, nunca la planta."
            requerido
          >
            <Entrada
              id="cot-forma-pago"
              value={formaPago}
              onChange={(e) => setFormaPago(e.target.value)}
              placeholder="Ej.: 50 % de adelanto y 50 % contra entrega"
              minLength={3}
              maxLength={300}
              required
            />
          </Campo>

          {/* ------------------------------------------------------ cliente */}
          {clienteNuevo ? (
            <fieldset className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3">
              <legend className="px-1 text-sm font-medium text-texto">Cliente nuevo</legend>
              <p className="-mt-1 text-xs text-texto-suave">
                No está registrado. Se registra al subir la cotización; la ficha completa se llena después en Clientes.
              </p>
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                <Campo etiqueta="Documento" htmlFor="cot-tipo-doc" requerido>
                  <Seleccion
                    id="cot-tipo-doc"
                    value={tipoDoc}
                    onChange={(e) => {
                      aMano.current.add('cliente')
                      setTipoDoc(e.target.value as TipoDocumento)
                    }}
                  >
                    <option value="RUC">RUC</option>
                    <option value="DNI">DNI</option>
                    <option value="CE">CE</option>
                    <option value="PASAPORTE">Pasaporte</option>
                  </Seleccion>
                </Campo>
                <Campo etiqueta="Número" htmlFor="cot-num-doc" requerido>
                  <Entrada
                    id="cot-num-doc"
                    value={numeroDoc}
                    onChange={(e) => {
                      aMano.current.add('cliente')
                      setNumeroDoc(e.target.value)
                    }}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={20}
                  />
                </Campo>
              </div>
              <Campo etiqueta="Nombre o razón social" htmlFor="cot-razon" requerido>
                <Entrada
                  id="cot-razon"
                  value={razonSocial}
                  onChange={(e) => {
                    aMano.current.add('cliente')
                    setRazonSocial(e.target.value)
                  }}
                  autoComplete="off"
                  maxLength={200}
                />
              </Campo>
              <Boton
                type="button"
                variante="fantasma"
                tamano="sm"
                onClick={() => {
                  aMano.current.add('cliente')
                  setClienteNuevo(false)
                }}
              >
                <Undo2 aria-hidden className="size-3.5" />
                Elegir uno registrado
              </Boton>
            </fieldset>
          ) : (
            <div className="space-y-1.5">
              <Campo
                etiqueta="Cliente"
                htmlFor="cot-cliente"
                ayuda={reconocido && clienteId ? 'Reconocido por el documento que trae el PDF' : undefined}
                requerido
              >
                <Seleccion
                  id="cot-cliente"
                  value={clienteId}
                  onChange={(e) => {
                    aMano.current.add('cliente')
                    setClienteId(e.target.value)
                    setReconocido(false)
                  }}
                >
                  <option value="" disabled>
                    Elige el cliente
                  </option>
                  {listaClientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.razon_social}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Boton
                type="button"
                variante="fantasma"
                tamano="sm"
                onClick={() => {
                  aMano.current.add('cliente')
                  setClienteNuevo(true)
                  if (!razonSocial && lectura?.cliente) setRazonSocial(lectura.cliente)
                }}
              >
                <Plus aria-hidden className="size-3.5" />
                Es un cliente nuevo
              </Boton>
            </div>
          )}

          {/* -------------------------------------------------- carrocería */}
          {carroceriaNueva ? (
            <fieldset className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3">
              <legend className="px-1 text-sm font-medium text-texto">Carrocería nueva</legend>
              <p className="-mt-1 text-xs text-texto-suave">
                Se agrega al catálogo de carrocerías al subir la cotización. Diseño completa después sus medidas técnicas en Carrocerías.
              </p>
              <Campo etiqueta="Nombre" htmlFor="cot-carroceria-nueva" requerido>
                <Entrada
                  id="cot-carroceria-nueva"
                  value={nombreCarroceria}
                  onChange={(e) => {
                    aMano.current.add('carroceria')
                    setNombreCarroceria(e.target.value)
                  }}
                  autoComplete="off"
                  maxLength={120}
                />
              </Campo>
              <Boton
                type="button"
                variante="fantasma"
                tamano="sm"
                onClick={() => {
                  aMano.current.add('carroceria')
                  setCarroceriaNueva(false)
                }}
              >
                <Undo2 aria-hidden className="size-3.5" />
                Elegir del catálogo
              </Boton>
            </fieldset>
          ) : (
            <div className="space-y-1.5">
              <Campo
                etiqueta="Qué se fabrica"
                htmlFor="cot-carroceria"
                ayuda={
                  propuesta && carroceriaId === propuesta.id
                    ? propuesta.completa
                      ? 'Propuesta por el título de la cotización'
                      : 'Parecida al título de la cotización: revisa que sea esta'
                    : lectura?.producto && !propuesta
                      ? 'El título no se parece a ninguna del catálogo: elígela o agrégala'
                      : 'La carrocería, del catálogo de la casa'
                }
                requerido
              >
                <Seleccion
                  id="cot-carroceria"
                  value={carroceriaId}
                  onChange={(e) => {
                    aMano.current.add('carroceria')
                    setCarroceriaId(e.target.value)
                  }}
                >
                  <option value="" disabled>
                    Elige la carrocería
                  </option>
                  {listaCarrocerias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Boton
                type="button"
                variante="fantasma"
                tamano="sm"
                onClick={() => {
                  aMano.current.add('carroceria')
                  setCarroceriaNueva(true)
                }}
              >
                <Plus aria-hidden className="size-3.5" />
                No está en el catálogo
              </Boton>
            </div>
          )}

          </fieldset>

          {error && !errorNumero && (
            <p ref={avisoError} role="alert" tabIndex={-1} className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
              {error}
            </p>
          )}

          {/* Fuera de lo trabado: «Cancelar» cierra también mientras se envía, como la X (D2 de la trigesimosexta pasada). */}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Boton type="button" variante="contorno" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="lg" cargando={enviando} disabled={leyendo} className="w-full sm:w-auto">
              Subir y mandar a Gerencia
            </Boton>
          </div>
          </div>
          <aside aria-label="Vista previa de la cotización" className="flex min-h-[22rem] flex-col overflow-hidden rounded-[var(--radius-base)] border border-borde bg-superficie-2 lg:min-h-0">
            <div className="border-b border-borde px-4 py-3">
              <p className="text-sm font-semibold text-texto">Vista previa de la cotización</p>
              <p className="truncate text-xs text-texto-suave">{archivo?.name ?? 'Elige un PDF para comparar los datos'}</p>
            </div>
            {archivo && tipoDeCotizacion(archivo)?.extension === 'pdf' ? (
              <VistaPreviaPdf key={`${archivo.name}-${archivo.lastModified}-${archivo.size}`} archivo={archivo} titulo="PDF de la cotización" />
            ) : (
              <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-texto-suave">
                {archivo ? 'La vista previa integrada está disponible para PDF. Puedes revisar los datos a la izquierda.' : 'El PDF aparecerá aquí al seleccionarlo.'}
              </div>
            )}
          </aside>
        </form>
      </Ventana>
    </>
  )
}
