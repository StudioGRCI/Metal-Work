'use client'

import { X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useRef, useState, useTransition, type FormEvent } from 'react'

import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { motivoDeSubida } from '@/lib/acciones'
import { PRIORIDAD, TIPO_TRABAJO, opciones } from '@/lib/dominio/estados'
import { descripcionDeLaOt } from '@/lib/dominio/garantias'
import { MAXIMO_ADJUNTO_MB } from '@/lib/adjuntos'
import type { PlantillaParaLaOt } from '@/lib/datos/crear-ot'
import { camposDe, decirElRechazoSiSeFue, type DeFormulario, laPestanaEsDeLaVersionAnterior, laPestanaEsDeOtraCuenta, mientrasSeEnvia, motivoDelFallo, navegarSiEsDeLaPestana, NO_SE_GUARDO_OTRA_CUENTA, nombreDe, OtraCuentaEnLaPestana, partida, quitarConLaCuenta, SE_ACTUALIZO_EL_SISTEMA, seguirConLaCuentaDeLaPestana, type SiSeVa, useCursorAlRechazo, useEnvio, useFormularioMontado, useIdDelEnvio } from '@/lib/envio'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { anotarSinDejarloSuelto } from '@/lib/subida-privada'
import { createClient } from '@/lib/supabase/client'
import { nombreDeCarroceria } from '@/lib/dominio/medidas-carroceria'
import { nombreDeUnidad } from '@/lib/dominio/unidades'
import { etiquetasDePuesto } from '@/lib/format'
import { NuevaUnidad } from '@/app/(app)/clientes/nueva-unidad'
import { NuevaCarroceria } from '@/components/comercial/nueva-carroceria'
import { NuevoCliente } from '@/components/comercial/nuevo-cliente'

import type { Enums } from '@/types/database'

import { crearOrden, crearOrdenEnElSistema } from '../acciones'
import { TarjetasDeLaFicha, useFichaEditable } from '../ficha-editable'

const ACEPTA_PDF = 'application/pdf,.pdf'

type Catalogos = {
  clientes: { id: string; razon_social: string; tipo_documento?: string; numero_documento: string }[]
  sedes: { id: string; nombre: string }[]
  tiposCarroceria: { id: string; nombre: string }[]
  responsables: { id: string; puesto: string | null; correo: string | null }[]
}

const TIPOS_TRABAJO = opciones(TIPO_TRABAJO)
const PRIORIDADES = opciones(PRIORIDAD)

/** El reclamo de garantía del que nace la OT (`/ordenes/nueva?reclamo=`, A.2): al registrarse queda enlazada a él. */
type ReclamoDeLaOt = { id: string; numero: string; cliente_id: string; cliente: string; unidad_id: string; unidad: string; descripcion: string }

export function FormularioOrden({
  catalogos,
  numeroDelSistema,
  plantillas,
  reclamo: reclamoAlAbrir = null,
  reclamoSinEfecto = null,
}: {
  catalogos: Catalogos
  /** El número que sigue en la serie de las OT; `null` si no se pudo leer (se toma al registrar). */
  numeroDelSistema: string | null
  /** Las plantillas de la ficha; `null` si no se pudieron leer. */
  plantillas: PlantillaParaLaOt[] | null
  reclamo?: ReclamoDeLaOt | null
  /** El reclamo pedido en la dirección que ya no espera su OT (o que quien mira no enlaza). */
  reclamoSinEfecto?: string | null
}) {
  // El reclamo con el que se abrió: la página se repinta al registrar la OT y, si
  // el reclamo se cerró entretanto, llega sin él; la pantalla no cambia por eso.
  const [reclamo] = useState(reclamoAlAbrir)
  // Cómo se hace la OT: en el sistema (el número sale de la serie y el PDF lo
  // arma el sistema con la ficha) o subiendo el PDF de su papel, como siempre,
  // por si pasa algo (Administración, 14/12/2026).
  const [modo, setModo] = useState<'sistema' | 'papel'>('sistema')
  const enSistema = modo === 'sistema'
  const editor = useFichaEditable({ fichaInicial: null, plantillaInicial: null, sinEscribirVale: true })
  // La plantilla que este formulario puso por la carrocería elegida ('' es la
  // ficha en blanco): solo esa se cambia sola al cambiar la carrocería o el tipo
  // de trabajo. La que eligió la persona, o la ficha que ya tocó, no.
  const propuesta = useRef('')
  // Un envío por toque, como `useEnvio`; aquí a mano porque el PDF viaja antes
  // que la orden. El id se decide al abrir: un reintento tras perder la señal
  // encuentra la orden ya registrada en vez de crear otra.
  const [ordenId] = useState(() => crypto.randomUUID())
  const [archivo, setArchivo] = useState<File | null>(null)
  // Por qué el PDF elegido no sirve, o que falta: va en su campo, como el número.
  const [avisoPdf, setAvisoPdf] = useState<string | null>(null)
  const campoPdf = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  // El rechazo del número va junto a su campo, no en el aviso de abajo: en la
  // misma tarjeta también puede fallar el PDF.
  const [errorNumero, setErrorNumero] = useState<string | null>(null)
  const campoNumero = useRef<HTMLInputElement>(null)
  // El número no se corrige después (un documento numerado no se toca): antes
  // de registrar se ve cómo va a quedar.
  const [numeroEscrito, setNumeroEscrito] = useState('')
  const numeroFinal = comoQuedaElNumero(numeroEscrito)
  const [pendiente, iniciar] = useTransition()
  // Registrada, la orden queda dicha junto al botón y el formulario trabado,
  // salga la ida o no: con otra ventana abierta al volver no salía, y el botón
  // seguía vivo y mudo (`YaQuedo`).
  const [quedoEnPapel, setQuedo] = useState<Ida | null>(null)
  const router = useRouter()
  // En el sistema no hay archivo que subir antes: va con `useEnvio`, como la OT
  // de una cotización. Registrada, queda dicha junto al botón; si ya había
  // quedado la primera vez o no se enlazó a su reclamo, no se va sola.
  //
  // Su id vive en la pestaña (`useIdDelEnvio`): el número sale de la serie, así
  // que no hay número del papel que reconozca la orden repetida. Tras «No llegó
  // la respuesta», recargar daba otro id y el número siguiente, y la misma OT
  // entraba dos veces. Al montar se pregunta a la base si aquella entró.
  // El lugar es el reclamo de la dirección, espere todavía su OT o no: registrada
  // la OT, el reclamo deja de esperarla, y con el lugar de «sin reclamo» la
  // pantalla recargada no preguntaba por la que acababa de entrar.
  const delSistema = useIdDelEnvio('orden_en_el_sistema', undefined, reclamo?.id ?? reclamoSinEfecto ?? '')
  const preguntarPorLaAnterior = useEffectEvent(() => delSistema.abrir())
  useEffect(() => {
    preguntarPorLaAnterior()
  }, [])
  const sistema = useEnvio(
    (previo: unknown, datos: FormData) => {
      delSistema.salio()
      return crearOrdenEnElSistema(previo, datos)
    },
    (r, desde) => {
      // Entró, o ya había entrado: el envío siguiente de esta pestaña es otro.
      delSistema.otro()
      if (!r.datos || r.datos.yaEstaba || r.datos.reclamo?.noSeEnlazo) return
      const { url, dice, enlace } = idaDelSistema(r.datos)
      navegarSiEsDeLaPestana(router, url, desde, { dice, enlace, juntoAlBoton: true })
    },
    { refrescar: false, siSeVa: SI_SE_VA },
  )
  const quedoEnSistema = sistema.resultado?.ok && sistema.resultado.datos ? idaDelSistema(sistema.resultado.datos) : null
  const quedo = quedoEnPapel ?? quedoEnSistema
  const enviando = pendiente || sistema.enviando
  const rechazo = enSistema ? sistema.error : error
  // Al volver de un rechazo, el cursor va al número o al aviso.
  const avisoError = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, errorNumero ?? rechazo, () => (errorNumero ? campoNumero.current : avisoError.current))
  const enCurso = useRef(false)
  const instancia = useFormularioMontado()
  // Desde un reclamo, con su cliente y su unidad ya elegidos.
  const [clienteId, setClienteId] = useState(() => (reclamo && catalogos.clientes.some((c) => c.id === reclamo.cliente_id) ? reclamo.cliente_id : ''))
  const [unidadId, setUnidadId] = useState(() => (reclamo && catalogos.clientes.some((c) => c.id === reclamo.cliente_id) ? reclamo.unidad_id : ''))
  // La garantía es de un vehículo que vuelve: va con su unidad (migración 20261021120000).
  const [tipoTrabajo, setTipoTrabajo] = useState(reclamo ? 'GARANTIA' : 'FABRICACION')
  // Registrada y sin enlazar a su reclamo: el aviso de abajo va en ámbar.
  const [aMediasEnPapel, setAMedias] = useState(false)
  const aMedias = aMediasEnPapel || Boolean(quedoEnSistema?.aMedias)
  const esGarantia = tipoTrabajo === 'GARANTIA'
  const [carroceriaId, setCarroceriaId] = useState('')
  const [responsableId, setResponsableId] = useState('')
  const [cargadas, setCargadas] = useState<{
    clienteId: string
    unidades: { id: string; placa: string | null; marca: string | null }[]
  } | null>(null)
  // Lo dado de alta sin salir de acá se suma a las listas y queda elegido. Si la
  // persona cerró su ventana antes de que contestara, solo se suma, y junto a su
  // campo se dice que entró igual: la unidad cancelada en vuelo reemplazaba la
  // que la persona había elegido entretanto, y la orden —un documento numerado—
  // podía salir con ella (F3 de la crítica, quincuagésima cuarta pasada).
  const [clientesNuevos, setClientesNuevos] = useState<Catalogos['clientes']>([])
  const [aparte, setAparte] = useState<Partial<Record<'cliente' | 'unidad' | 'carroceria', string>>>({})
  const quitarAparte = (campo: keyof typeof aparte) => setAparte(({ [campo]: _, ...resto }) => resto)
  // El cliente elegido ahora. `NuevaUnidad` va con el de su ventana (`key`): la
  // que se cerró en vuelo y entra después de cambiar el cliente es del de antes.
  const clienteAhora = useRef(clienteId)
  useEffect(() => {
    clienteAhora.current = clienteId
  }, [clienteId])
  const [carroceriasNuevas, setCarroceriasNuevas] = useState<Catalogos['tiposCarroceria']>([])
  // Tras una acción de servidor Next refresca la página y el catálogo ya trae
  // lo recién creado: se filtra para no listarlo dos veces.
  const clientes = [
    ...clientesNuevos.filter((n) => !catalogos.clientes.some((c) => c.id === n.id)),
    ...catalogos.clientes,
  ]
  const clienteElegido = clientes.find((c) => c.id === clienteId)
  const carrocerias = [
    ...carroceriasNuevas.filter((n) => !catalogos.tiposCarroceria.some((t) => t.id === n.id)),
    ...catalogos.tiposCarroceria,
  ]

  // Las unidades dependen del cliente: se cargan al vuelo para no traer al
  // navegador toda la flota de todos los clientes. `releer`: el alta de una
  // unidad volvió sin decir si entró, y se vuelven a leer (`unidadEnDuda`).
  // La lectura que falla (sin conexión, o con la sesión muerta) no toca la
  // lista: vaciaba «Unidad» y soltaba la unidad elegida (F-B de funcionalidad,
  // quincuagésima sexta pasada; N3 de su crítica). Lo dice junto al campo, a la
  // vista, por qué, y vuelve a leer sola: cada `REINTENTO_UNIDADES`, y enseguida
  // al volver la conexión o a esta pestaña. Con el wifi del taller conectado y
  // sin salida no llega 'online', y la promesa de leer «al volver la conexión»
  // no se cumplía hasta salir de la pestaña (M1 de realización, quincuagésima
  // séptima pasada). Con la sesión muerta no: hasta entrar de nuevo, que es
  // volver a esta pestaña.
  const [releer, setReleer] = useState(0)
  const [sinLeer, setSinLeer] = useState<{ clienteId: string; porSesion: boolean } | null>(null)
  // Las dadas de alta aquí: una lectura que sale antes de su alta y llega
  // después no las trae, y reemplazar la lista con ella borraba de «Unidad» la
  // recién creada y elegida; la orden salía sin unidad (H3 de funcionalidad,
  // quincuagésima quinta pasada, que la relectura de la duda volvió a abrir:
  // crítica de la quincuagésima sexta). Se suman a lo que llegue.
  const creadasAqui = useRef<{ clienteId: string; unidad: NonNullable<typeof cargadas>['unidades'][number] }[]>([])
  useEffect(() => {
    if (!clienteId) return

    let vigente = true
    let reintento: ReturnType<typeof setTimeout> | undefined
    const volverALeer = () => setReleer((n) => n + 1)
    createClient()
      .from('unidades')
      .select('id, placa, marca, codigo_interno, numero_chasis, modelo')
      .eq('cliente_id', clienteId)
      .eq('activo', true)
      .order('placa')
      .then(({ data, error, status }) => {
        if (!vigente) return
        if (error) {
          const porSesion = sinSesion(status)
          setSinLeer({ clienteId, porSesion })
          if (porSesion) setAparte((a) => (a.unidad === DUDA_UNIDAD ? { ...a, unidad: DUDA_UNIDAD_SIN_SESION } : a))
          window.addEventListener('online', volverALeer, { once: true })
          window.addEventListener('focus', volverALeer, { once: true })
          if (!porSesion) reintento = setTimeout(volverALeer, REINTENTO_UNIDADES)
          return
        }
        setSinLeer(null)
        // Ya se entró de nuevo: la duda sigue, pero la sesión ya no es el motivo.
        setAparte((a) => (a.unidad === DUDA_UNIDAD_SIN_SESION ? { ...a, unidad: DUDA_UNIDAD } : a))
        const leidas = data ?? []
        const propias = creadasAqui.current.filter((c) => c.clienteId === clienteId && !leidas.some((u) => u.id === c.unidad.id)).map((c) => c.unidad)
        setCargadas({ clienteId, unidades: [...propias, ...leidas] })
      })

    return () => {
      vigente = false
      clearTimeout(reintento)
      window.removeEventListener('online', volverALeer)
      window.removeEventListener('focus', volverALeer)
    }
  }, [clienteId, releer])

  // Se derivan del estado en lugar de limpiarse a mano: mientras la carga del
  // nuevo cliente está en vuelo no se muestran las unidades del anterior, y se
  // dice que se están leyendo: decía «no tiene unidades registradas» de un
  // cliente que sí las tiene mientras la lectura reintentaba (H1 de diseño,
  // quincuagésima séptima pasada).
  const unidades = cargadas?.clienteId === clienteId ? cargadas.unidades : []
  const noSeLeyeron = clienteId && sinLeer?.clienteId === clienteId ? sinLeer : null
  const leyendoUnidades = Boolean(clienteId) && !noSeLeyeron && cargadas?.clienteId !== clienteId
  // La que falló es la relectura tras la duda: la lista que se ve se leyó
  // antes, y decir «no se pudieron leer» junto a ella no era cierto (Menor 1
  // de diseño, quincuagésima octava pasada).
  const listaDeAntes = cargadas?.clienteId === clienteId

  // «Ya está», no «quedó»: el alta que encuentra el suyo devuelve el que
  // estaba, y decir que quedó afirmaba un registro que no hubo (H1 de
  // realización, quincuagésima octava pasada; H2 de la 57.ª en la duda).
  function clienteCreado(c: Catalogos['clientes'][number], { elegir }: { elegir: boolean }) {
    setClientesNuevos((lista) => (lista.some((x) => x.id === c.id) ? lista : [c, ...lista]))
    if (!elegir) {
      setAparte((a) => ({ ...a, cliente: `El cliente ${c.razon_social} ya está registrado, aunque cerraste su ventana antes de que contestara. Está en la lista, sin elegir.` }))
      return
    }
    setClienteId(c.id)
    setUnidadId('')
    setAparte(({ cliente: _, unidad: __, ...resto }) => resto)
  }

  function unidadCreada(
    u: {
      id: string
      placa: string | null
      codigo_interno?: string | null
      numero_chasis?: string | null
      marca?: string | null
      modelo?: string | null
    },
    { elegir }: { elegir: boolean },
  ) {
    const nombre = nombreDeUnidad(u)
    if (clienteAhora.current !== clienteId) {
      const de = clienteElegido?.razon_social ?? 'el cliente que tenías elegido'
      setAparte((a) => ({ ...a, unidad: `La unidad ${nombre} quedó registrada en ${de} aunque cerraste su ventana antes de que contestara.` }))
      return
    }
    const fila = { ...u, marca: null }
    creadasAqui.current = [...creadasAqui.current.filter((c) => c.unidad.id !== u.id), { clienteId, unidad: fila }]
    setCargadas((previas) =>
      previas?.clienteId === clienteId
        ? { clienteId, unidades: [fila, ...previas.unidades.filter((x) => x.id !== u.id)] }
        : { clienteId, unidades: [fila] },
    )
    if (!elegir) {
      setAparte((a) => ({ ...a, unidad: `La unidad ${nombre} quedó registrada aunque cerraste su ventana antes de que contestara. Está en la lista, sin elegir.` }))
      return
    }
    setUnidadId(u.id)
    quitarAparte('unidad')
  }

  // El alta que volvió sin decir si entró (sin respuesta, el servidor caído a
  // medio envío): se vuelve a leer su lista y junto al campo se dice que puede
  // haber quedado. La unidad entraba y no estaba en «Unidad», donde la ventana
  // mandaba a buscarla, y sin placa se registraba dos veces (G2 de la crítica,
  // quincuagésima quinta pasada). Corre desde el envío aunque la ventana se
  // haya cancelado (`alQuedarEnDuda` de `useEnvio`): si entretanto se eligió
  // otro cliente, la unidad sería del de antes, y se dice de cuál.
  function unidadEnDuda() {
    if (clienteAhora.current !== clienteId) {
      const de = clienteElegido?.razon_social ?? 'el cliente que tenías elegido'
      setAparte((a) => ({ ...a, unidad: `No llegó la respuesta de la unidad que registrabas en ${de}: puede haber quedado en ese cliente. Míralo antes de registrarla otra vez.` }))
      return
    }
    setReleer((n) => n + 1)
    setAparte((a) => ({ ...a, unidad: DUDA_UNIDAD }))
  }

  // El cliente y la carrocería no se repiten (el alta que encuentra el suyo
  // devuelve el que estaba): se buscan desde el navegador por su documento o
  // su código y, si están, se suman a la lista. Con `router.refresh()` se
  // pedía la página entera, y sin conexión, o con el 502 que dejó la duda,
  // Next recargaba el documento y se llevaba la orden escrita sin decir nada
  // (F-A de funcionalidad, quincuagésima sexta pasada). Si no se encuentra,
  // registrarlo otra vez no lo duplica. Con la sesión muerta la acción tampoco
  // llega (vuelve como «El servidor no pudo…») y la búsqueda no lee: se dice
  // que es la sesión, no la conexión (N2 de la crítica, quincuagésima sexta).
  async function clienteEnDuda({ tipo_documento, numero_documento, razon_social }: { tipo_documento: Enums<'tipo_documento_cliente'>; numero_documento: string; razon_social: string }) {
    const duda = `No llegó la respuesta del cliente ${razon_social}: puede haber quedado. Regístralo otra vez con el mismo documento: si ya estaba, no se repite y queda elegido.`
    setAparte((a) => ({ ...a, cliente: duda }))
    if (!numero_documento) return
    const { data, status } = await createClient()
      .from('clientes')
      .select('id, razon_social, tipo_documento, numero_documento')
      .eq('tipo_documento', tipo_documento)
      .eq('numero_documento', numero_documento)
      .eq('activo', true)
      .maybeSingle()
    if (sinSesion(status)) {
      setAparte((a) => (a.cliente === duda ? { ...a, cliente: `No se sabe si quedó el cliente ${razon_social}: la sesión terminó. ${VOLVER_A_ENTRAR}, y regístralo otra vez aquí con el mismo documento: si ya estaba, no se repite y queda elegido.` } : a))
      return
    }
    if (!data) return
    setClientesNuevos((lista) => (lista.some((x) => x.id === data.id) ? lista : [data, ...lista]))
    // «Ya está»: puede que ya estuviera antes de esta alta, y decir que «quedó»
    // afirmaba un registro que no hubo (H2 de funcionalidad, quincuagésima séptima).
    setAparte((a) => (a.cliente === duda ? { ...a, cliente: `El cliente ${data.razon_social} ya está registrado, aunque no llegó la respuesta. Está en la lista, sin elegir.` } : a))
  }

  async function carroceriaEnDuda({ nombre }: { nombre: string }) {
    const duda = `No llegó la respuesta de la carrocería ${nombre}: puede haber quedado. Regístrala otra vez con el mismo nombre: si ya estaba, no se repite y queda elegida.`
    setAparte((a) => ({ ...a, carroceria: duda }))
    // Por el nombre, como el alta: el código no sigue al nombre cuando se renombra.
    const comoNombre = nombreDeCarroceria(nombre)
    if (!comoNombre) return
    const { data: activas, status } = await createClient().from('tipos_carroceria').select('id, nombre').eq('activo', true)
    if (sinSesion(status)) {
      setAparte((a) => (a.carroceria === duda ? { ...a, carroceria: `No se sabe si quedó la carrocería ${nombre}: la sesión terminó. ${VOLVER_A_ENTRAR}, y regístrala otra vez aquí con el mismo nombre: si ya estaba, no se repite y queda elegida.` } : a))
      return
    }
    const data = (activas ?? []).find((t) => nombreDeCarroceria(t.nombre) === comoNombre)
    if (!data) return
    setCarroceriasNuevas((lista) => (lista.some((x) => x.id === data.id) ? lista : [data, ...lista]))
    setAparte((a) => (a.carroceria === duda ? { ...a, carroceria: `La carrocería ${data.nombre} ya está en el catálogo, aunque no llegó la respuesta. Está en la lista, sin elegir.` } : a))
  }

  // La ficha parte de la plantilla de la carrocería cuando lo que se hace es
  // fabricarla (decisión 2 del plan). En una garantía o una reparación no: su
  // ficha es lo que se le hace a la unidad, no la carrocería entera.
  function proponerPlantilla(carroceria: string, tipo: string) {
    if (editor.tocada || editor.leyendo || editor.plantillaId !== propuesta.current) return
    const suyas = tipo === 'FABRICACION' && carroceria ? (plantillas ?? []).filter((p) => p.tipoCarroceriaId === carroceria) : []
    const id = (suyas.find((p) => p.predeterminada) ?? suyas[0])?.id ?? ''
    if (id === propuesta.current) return
    propuesta.current = id
    editor.usarPlantilla(id)
  }

  function carroceriaCreada(t: { id: string; nombre: string }, { elegir }: { elegir: boolean }) {
    setCarroceriasNuevas((lista) => (lista.some((x) => x.id === t.id) ? lista : [t, ...lista]))
    if (!elegir) {
      setAparte((a) => ({ ...a, carroceria: `La carrocería ${t.nombre} ya está en el catálogo, aunque cerraste su ventana antes de que contestara. Está en la lista, sin elegir.` }))
      return
    }
    setCarroceriaId(t.id)
    quitarAparte('carroceria')
    proponerPlantilla(t.id, tipoTrabajo)
  }

  async function elegirArchivo(elegido: File | undefined) {
    setError(null)
    if (!elegido) return
    // El que no sirve se queda a la vista, en rojo y con el motivo: así se sabe
    // cuál se eligió y por qué hay que cambiarlo.
    const aviso = await revisarArchivo(elegido, ACEPTA_PDF, MAXIMO_ADJUNTO_MB)
    setArchivo(elegido)
    setAvisoPdf(aviso)
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    if (enSistema) {
      // La ficha sin escribir vale: lleva la descripción del trabajo.
      if (!editor.revisar(evento, { enBlancoVale: true })) return
      sistema.alEnviar(evento, (datos) => {
        datos.set('orden_id', delSistema.id ?? ordenId)
        datos.set('numero', numeroDelSistema ?? '')
        const descripcion = datos.get('descripcion')
        editor.ponerEn(datos, typeof descripcion === 'string' ? descripcion : undefined)
      })
      return
    }
    evento.preventDefault()
    if (enCurso.current) return
    const datos = new FormData(evento.currentTarget)
    if (!archivo || avisoPdf) {
      if (!archivo) setAvisoPdf('Falta el PDF de la orden: sin él la orden no se registra')
      campoPdf.current?.focus()
      return
    }

    // La sesión pudo cambiar en otra pestaña sin que la traba llegara: se mira en el acto.
    if (laPestanaEsDeOtraCuenta()) return
    enCurso.current = true
    setError(null)
    setErrorNumero(null)
    const de: DeFormulario = { instancia, campos: camposDe(evento.currentTarget), nombre: nombreDe(SI_SE_VA) }
    // Cómo estaba la pestaña: si al entrar la persona ya está en otra cosa, la
    // orden no se la lleva. Con su formulario, como en `useAccion`: si al
    // entrar el que ve es otro, vuelto a montar vacío (Atrás y Adelante), la
    // línea de arriba lo dice. Callada, nada decía que entró, y escrita otra vez
    // volvía con «Ya hay una orden de trabajo…: revisa el número del papel»,
    // que culpa al papel (T1 de la crítica, quincuagésima pasada).
    const desde = { ...partida(), de }
    // Como en `useAccion`: «Volver a cargar», el del aviso de arriba tras un
    // despliegue, espera a que la orden vuelva, y si no entró no recarga.
    iniciar(() => mientrasSeEnvia(async (entro) => {
      const supabase = createClient()
      // El PDF viaja a la carpeta de la orden antes de que exista; la base
      // registra la orden y su PDF juntos, o ninguno.
      const ruta = `ot/${ordenId}/${crypto.randomUUID()}.pdf`
      let listo = false
      try {
        // La pestaña ya se sabe de antes del último despliegue: lo que lo
        // registraría no va a entrar, así que ni se sube (trigésima pasada).
        // Se sabe antes de esperar nada: la persona sigue aquí y lo dice el formulario.
        if (laPestanaEsDeLaVersionAnterior()) {
          setError(SE_ACTUALIZO_EL_SISTEMA)
          return
        }
        const { error: falla } = await subirARutaNueva(supabase.storage.from('adjuntos-ot'), ruta, archivo, 'application/pdf', quitarConLaCuenta)
        // Un rechazo con la sesión de otra cuenta no es «No tienes permiso»: es el corte.
        if (falla) seguirConLaCuentaDeLaPestana()
        if (falla) {
          const motivo = `No se pudo subir el PDF de la orden. ${motivoDeSubida(falla)}`
          setError(motivo)
          decirElRechazoSiSeFue(desde, motivo, SI_SE_VA, { de })
          return
        }

        datos.set('orden_id', ordenId)
        datos.set('ruta_pdf', ruta)
        datos.set('nombre_pdf', archivo.name.slice(0, 200))
        datos.set('tamano_pdf', String(archivo.size))
        // Si la base dice que no, la orden no existe y el PDF que ya viajó se
        // quita, para que no quede un archivo que ninguna orden nombra. Quien
        // lo subió lo borra mientras ninguna fila lo nombre (migración
        // 20261017402000). Sin respuesta se pregunta otra vez: si quedó, la
        // base reconoce la misma orden y no la duplica.
        const r = await anotarSinDejarloSuelto({
          bucket: 'adjuntos-ot',
          ruta,
          anotar: () => crearOrden(null, datos),
          sinRespuesta: 'No llegó la respuesta. Revisa en Órdenes de trabajo si la orden quedó registrada antes de volver a intentar.',
        })
        if (!r.ok) {
          if (/número de la (OT|orden)|^Ya hay una orden de trabajo/.test(r.error)) {
            setErrorNumero(r.error)
          } else {
            setError(r.error)
          }
          decirElRechazoSiSeFue(desde, r.error, SI_SE_VA, { de })
          return
        }
        // Registrada: el formulario queda trabado hasta que se abre la orden.
        listo = true
        entro()
        const ida = r.datos?.reclamo
          ? idaAlReclamo(r.datos.reclamo.id, r.datos.reclamo.numero, r.datos.reclamo.noSeEnlazo, r.datos.id ?? ordenId)
          : idaALaOrden(r.datos?.id ?? ordenId)
        setQuedo(ida)
        // Registrada y sin enlazar (el reclamo se cerró mientras se llenaba): no
        // se va a ningún lado, que al irse el aviso se perdía. Lo dice junto al
        // botón, con el enlace a la OT para anularla si no hace falta.
        if (r.datos?.reclamo?.noSeEnlazo) {
          setAMedias(true)
          return
        }
        const { url, ...dicho } = ida
        navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
      } catch (e) {
        // Entró otra cuenta a media cadena: no sigue, y el archivo que haya
        // subido se quita cuando vuelva la tuya (`anotarSinDejarloSuelto`). La
        // ventana dice que no se guardó: al volver, el cursor va ahí.
        if (e instanceof OtraCuentaEnLaPestana) {
          setError(NO_SE_GUARDO_OTRA_CUENTA)
          decirElRechazoSiSeFue(desde, NO_SE_GUARDO_OTRA_CUENTA, SI_SE_VA, { de })
          return
        }
        // Lo que se cae acá es la subida: la orden todavía no se registró.
        const motivo = motivoDelFallo(e, 'No se pudo subir el PDF de la orden. Revisa la señal y vuelve a intentar.')
        setError(motivo)
        decirElRechazoSiSeFue(desde, motivo, SI_SE_VA, { de })
      } finally {
        if (!listo) enCurso.current = false
      }
    }, de))
  }

  return (
    <form onSubmit={enviar} className="max-w-4xl space-y-4">
      {/* La base contesta con el formulario ya a la vista, y tras recargar el navegador
          deja la página donde estaba, abajo, junto al botón: el aviso se lleva el cursor
          y la vista, o quien vuelve a tocar «Registrar» no lo llega a ver. A quien ya
          escribe en un campo no se lo quita: lo que siguiera tecleando se perdía. */}
      {delSistema.anterior && !quedo && (
        <div data-envio-anterior>
          <AvisoEnfocado aviso sinQuitarloAQuienEscribe className="rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-texto text-pretty">
            {delSistema.anterior}{' '}
            {delSistema.idAnterior && (
              <Link href={`/ordenes/${delSistema.idAnterior}`} className="font-medium text-acento underline underline-offset-2">
                Ver la orden
              </Link>
            )}
          </AvisoEnfocado>
        </div>
      )}
      {/* Con la OT de ese reclamo recién registrada desde aquí, lo dice el aviso de
          arriba: «nace sin él» invitaba a registrarla otra vez. */}
      {!reclamo && reclamoSinEfecto && !quedo && !delSistema.anterior && (
        <p className="rounded-[var(--radius-base)] border border-borde bg-aviso-suave px-3 py-2 text-sm text-texto" data-reclamo-sin-efecto>
          Ese reclamo de garantía ya no espera su OT, o no lo puedes enlazar: esta orden nace sin él.{' '}
          <Link href={`/garantias/${reclamoSinEfecto}`} className="font-medium text-acento underline underline-offset-2">
            Ver el reclamo
          </Link>
        </p>
      )}
      {reclamo && (
        <>
          <input type="hidden" name="reclamo_id" value={reclamo.id} />
          <p className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto" data-desde-el-reclamo>
            Esta OT de garantía atiende el reclamo{' '}
            <Link href={`/garantias/${reclamo.id}`} className="tabular font-semibold text-acento hover:underline">
              {reclamo.numero}
            </Link>
            . Al registrarla queda enlazada a él y le avisamos a quien lo registró. Va con el cliente y la unidad del reclamo.
          </p>
        </>
      )}
      {/* Mientras se registra, nada se cambia: la orden sale con lo que se envió. */}
      <fieldset disabled={enviando || Boolean(quedo)} className="min-w-0 space-y-4">
        <Tarjeta>
          <TarjetaCabecera titulo="Cliente y unidad" />
          {reclamo ? (
            // Desde el reclamo, fijos: la base solo enlaza la OT de garantía de
            // su misma unidad, y una OT registrada con otra ya no se borra.
            <TarjetaCuerpo className="grid gap-4 sm:grid-cols-2" data-fijos-del-reclamo>
              <input type="hidden" name="cliente_id" value={reclamo.cliente_id} />
              <input type="hidden" name="unidad_id" value={reclamo.unidad_id} />
              <div>
                <p className="text-xs font-medium text-texto-suave">Cliente</p>
                <p className="mt-1 text-sm text-texto">{reclamo.cliente}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-texto-suave">Unidad</p>
                <p className="tabular mt-1 text-sm text-texto">{reclamo.unidad}</p>
                <p className="mt-1 text-xs text-texto-suave">Los del reclamo {reclamo.numero}: no se cambian aquí.</p>
              </div>
            </TarjetaCuerpo>
          ) : (
          <TarjetaCuerpo className="grid gap-4 sm:grid-cols-2">
            <Campo
              etiqueta="Cliente"
              htmlFor="cliente_id"
              requerido
              // El desplegable corta un nombre largo en el monitor y lo que
              // distingue a dos clientes —el número, la sigla— queda al final.
              ayudaEnIcono={false}
              ayuda={clienteElegido ? `${clienteElegido.razon_social} · ${clienteElegido.tipo_documento ?? 'N.º'} ${clienteElegido.numero_documento}` : undefined}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <SeleccionBuscable
                  id="cliente_id"
                  name="cliente_id"
                  requerido
                  permiteVaciar={false}
                  className="flex-1"
                  valor={clienteId}
                  onChange={(v) => {
                    setClienteId(v)
                    setUnidadId('')
                    setAparte(({ cliente: _, unidad: __, ...resto }) => resto)
                  }}
                  marcador="Elige el cliente"
                  marcadorBusqueda="Razón social o RUC"
                  opciones={clientes.map((c) => ({
                    valor: c.id,
                    etiqueta: c.razon_social,
                    detalle: c.numero_documento,
                  }))}
                />
                <NuevoCliente onCreado={clienteCreado} alQuedarEnDuda={clienteEnDuda} />
              </div>
              <RegistradoAparte dice={aparte.cliente} alQuitar={() => quitarAparte('cliente')} />
            </Campo>

            <Campo
              etiqueta="Unidad"
              htmlFor="unidad_id"
              requerido={esGarantia}
              // Por qué está vacía, a la vista: largo, se iba a la «i» y el pie
              // quedaba mudo (H1 de diseño, quincuagésima séptima pasada).
              ayudaEnIcono={noSeLeyeron ? false : undefined}
              ayuda={
                noSeLeyeron
                  ? listaDeAntes
                    ? noSeLeyeron.porSesion
                      ? `La lista de sus unidades es la de antes: la sesión terminó. ${VOLVER_A_ENTRAR}: se pone al día.`
                      : 'La lista de sus unidades es la de antes: no se pudo poner al día. Se vuelve a pedir sola hasta que llegue.'
                    : noSeLeyeron.porSesion
                      ? `No se pudieron leer sus unidades: la sesión terminó. ${VOLVER_A_ENTRAR}: se leen otra vez.`
                      : 'No se pudieron leer sus unidades. Se vuelven a pedir solas hasta que lleguen.'
                  : leyendoUnidades
                  ? 'Leyendo sus unidades…'
                  : clienteId && unidades.length === 0
                  ? 'Este cliente no tiene unidades registradas'
                  : esGarantia
                    ? 'La garantía va con la unidad que vuelve: su vehículo entra a la planta por el número de esta OT.'
                    : 'Vehículo sobre el que se ejecuta el trabajo'
              }
            >
              <div className="flex items-center gap-2">
                <SeleccionBuscable
                  id="unidad_id"
                  name="unidad_id"
                  deshabilitado={!clienteId}
                  className="flex-1"
                  valor={unidadId}
                  onChange={(v) => {
                    setUnidadId(v)
                    quitarAparte('unidad')
                  }}
                  marcador="Sin unidad asignada"
                  marcadorBusqueda="Placa o marca"
                  opciones={unidades.map((u) => ({
                    valor: u.id,
                    etiqueta: nombreDeUnidad(u),
                    detalle: u.marca,
                  }))}
                />
                {clienteId && (
                  <NuevaUnidad
                    key={clienteId}
                    clienteId={clienteId}
                    onCreada={unidadCreada}
                    alQuedarEnDuda={unidadEnDuda}
                    compacta
                  />
                )}
              </div>
              <RegistradoAparte dice={aparte.unidad} alQuitar={() => quitarAparte('unidad')} />
            </Campo>
          </TarjetaCuerpo>
          )}
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Trabajo a realizar" />
          <TarjetaCuerpo className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Taller" htmlFor="sede_id" requerido>
              <Seleccion id="sede_id" name="sede_id" required defaultValue={catalogos.sedes[0]?.id ?? ''}>
                {catalogos.sedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </Seleccion>
            </Campo>

            <Campo etiqueta="Tipo de carrocería" htmlFor="tipo_carroceria_id">
              <div className="flex items-center gap-2">
                <SeleccionBuscable
                  id="tipo_carroceria_id"
                  name="tipo_carroceria_id"
                  className="flex-1"
                  valor={carroceriaId}
                  onChange={(v) => {
                    setCarroceriaId(v)
                    quitarAparte('carroceria')
                    proponerPlantilla(v, tipoTrabajo)
                  }}
                  marcador="Sin especificar"
                  marcadorBusqueda="Tolva, cisterna, furgón…"
                  opciones={carrocerias.map((t) => ({ valor: t.id, etiqueta: t.nombre }))}
                />
                <NuevaCarroceria onCreada={carroceriaCreada} alQuedarEnDuda={carroceriaEnDuda} />
              </div>
              <RegistradoAparte dice={aparte.carroceria} alQuitar={() => quitarAparte('carroceria')} />
            </Campo>

            {reclamo ? (
              <div data-tipo-fijo>
                <input type="hidden" name="tipo_trabajo" value="GARANTIA" />
                <p className="text-xs font-medium text-texto-suave">Tipo de trabajo</p>
                <p className="mt-1 text-sm text-texto">{TIPOS_TRABAJO.find((o) => o.valor === 'GARANTIA')?.etiqueta ?? 'Garantía'}</p>
              </div>
            ) : (
              <Campo etiqueta="Tipo de trabajo" htmlFor="tipo_trabajo" requerido>
                <Seleccion
                  id="tipo_trabajo"
                  name="tipo_trabajo"
                  value={tipoTrabajo}
                  onChange={(e) => {
                    setTipoTrabajo(e.target.value)
                    proponerPlantilla(carroceriaId, e.target.value)
                  }}
                >
                  {TIPOS_TRABAJO.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.etiqueta}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
            )}

            <Campo etiqueta="Prioridad" htmlFor="prioridad" requerido>
              <Seleccion id="prioridad" name="prioridad" defaultValue="NORMAL">
                {PRIORIDADES.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </Seleccion>
            </Campo>

            <Campo
              etiqueta="Descripción del trabajo"
              htmlFor="descripcion"
              requerido
              className="sm:col-span-2"
            >
              <AreaTexto
                id="descripcion"
                name="descripcion"
                required
                minLength={5}
                rows={2}
                defaultValue={reclamo ? descripcionDeLaOt(reclamo.numero, reclamo.descripcion) : undefined}
                placeholder="Ej.: Fabricación de tolva de volquete de 18 m3 en acero A36 con compuerta trasera"
              />
            </Campo>

            <Campo
              etiqueta="Especificaciones técnicas"
              htmlFor="especificaciones_tecnicas"
              className="sm:col-span-2"
              ayuda="Medidas, espesores, calidad del acero, accesorios y todo lo acordado con el cliente"
            >
              <AreaTexto id="especificaciones_tecnicas" name="especificaciones_tecnicas" rows={4} />
            </Campo>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Programación y responsables" />
          <TarjetaCuerpo className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Campo etiqueta="Inicio programado" htmlFor="fecha_inicio_programada">
              <Entrada id="fecha_inicio_programada" name="fecha_inicio_programada" type="date" />
            </Campo>

            <Campo etiqueta="Fin programado" htmlFor="fecha_fin_programada">
              <Entrada id="fecha_fin_programada" name="fecha_fin_programada" type="date" />
            </Campo>

            <Campo
              etiqueta="Entrega comprometida"
              htmlFor="fecha_entrega_comprometida"
              ayuda="Fecha prometida al cliente; es la que mide el atraso"
            >
              <Entrada
                id="fecha_entrega_comprometida"
                name="fecha_entrega_comprometida"
                type="date"
              />
            </Campo>

            <Campo etiqueta="Responsable" htmlFor="responsable_id">
              <SeleccionBuscable
                id="responsable_id"
                name="responsable_id"
                valor={responsableId}
                onChange={setResponsableId}
                marcador="Sin asignar"
                marcadorBusqueda="Puesto"
                opciones={[...etiquetasDePuesto(catalogos.responsables)].map(([valor, etiqueta]) => ({
                  valor,
                  etiqueta,
                }))}
              />
            </Campo>

            <Campo etiqueta="Observaciones" htmlFor="observaciones" className="sm:col-span-2 lg:col-span-3">
              <AreaTexto id="observaciones" name="observaciones" rows={2} />
            </Campo>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="El documento de la OT"
            ayuda="En el sistema, el número lo da la serie de las OT y el PDF lo arma el sistema con la ficha técnica, sin precios. Subir el PDF de su papel sigue aquí por si pasa algo: va con el número que trae el papel. De las dos formas nace por aprobar, y la aprueba Gerencia."
          />
          <TarjetaCuerpo className="space-y-4">
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-texto-suave">Cómo se hace</legend>
              <div className="grid gap-2 sm:grid-cols-2" data-modo-de-la-ot>
                <label className={OPCION}>
                  <input type="radio" name="modo" value="sistema" checked={enSistema} onChange={() => setModo('sistema')} className={RADIO} />
                  <span>
                    <span className="font-medium">Crearla en el sistema</span>
                    <span className="block text-xs text-texto-suave">El número sale solo y el sistema arma su PDF</span>
                  </span>
                </label>
                <label className={OPCION}>
                  <input type="radio" name="modo" value="papel" checked={!enSistema} onChange={() => setModo('papel')} className={RADIO} />
                  <span>
                    <span className="font-medium">Subir el PDF de su papel</span>
                    <span className="block text-xs text-texto-suave">Con el número que trae el papel</span>
                  </span>
                </label>
              </div>
            </fieldset>

            {enSistema ? (
              <dl data-numero-del-sistema>
                <div className="space-y-1">
                  <dt className="text-xs text-texto-suave">Número de la OT</dt>
                  <dd className="font-mono text-lg font-semibold text-texto tabular" data-numero-de-la-ot>
                    {numeroDelSistema ?? 'Al registrarla'}
                  </dd>
                  <dd className="text-xs text-texto-suave">
                    {numeroDelSistema
                      ? 'El que sigue en la serie. Si mientras la llenas se emite otra OT, la tuya toma el siguiente y te lo dice.'
                      : 'No se pudo leer el que sigue en la serie: se toma al registrarla.'}
                  </dd>
                </div>
              </dl>
            ) : (
              <>
                {/* El número lo trae el papel, como en la OT de una cotización
                    (migración 20261021110000): la orden en la mano y la de la
                    pantalla son la misma. */}
                <Campo
                  etiqueta="N.º de la OT"
                  htmlFor="numero"
                  ayuda={
                    numeroFinal
                      ? `Se registrará como la OT ${numeroFinal}: revisa que sea la de su PDF`
                      : 'El que trae su PDF: 2922, o 2922-2026 si quieres escribir el año'
                  }
                  error={errorNumero ?? undefined}
                  requerido
                >
                  <Entrada
                    ref={campoNumero}
                    id="numero"
                    name="numero"
                    autoComplete="off"
                    // Texto y no `numeric`: el teclado de cifras del iPhone no trae el guion del año.
                    inputMode="text"
                    required
                    maxLength={11}
                    pattern={'\\d{1,6}(-\\d{4})?'}
                    title="El número de la OT, como 2922 o 2922-2026"
                    placeholder="2922"
                    className="sm:max-w-48"
                    onChange={(e) => {
                      setErrorNumero(null)
                      setNumeroEscrito(e.target.value)
                    }}
                  />
                </Campo>
                <Campo etiqueta="PDF de la orden" htmlFor="pdf_orden" requerido>
                  {/* Sin `name`: el archivo va a Storage, no dentro del formulario a la acción. */}
                  <ElegirArchivo
                    ref={campoPdf}
                    id="pdf_orden"
                    required
                    accept={ACEPTA_PDF}
                    texto="Elegir el PDF de la orden"
                    hastaMb={MAXIMO_ADJUNTO_MB}
                    archivo={archivo}
                    aviso={avisoPdf}
                    onChange={(e) => void elegirArchivo(e.target.files?.[0])}
                  />
                </Campo>
              </>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        {enSistema && (
          <TarjetasDeLaFicha
            editor={editor}
            plantillas={plantillas}
            tipoCarroceriaId={carroceriaId || null}
            siQuedaEnBlanco="Si la dejas en blanco, la ficha lleva la descripción del trabajo. Con una plantilla, o escribiéndola, sale lo que pongas aquí."
          />
        )}
      </fieldset>

      {rechazo && (
        <p ref={avisoError} role="alert" tabIndex={-1} className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro">
          {rechazo}
        </p>
      )}

      <YaQuedo ida={quedo} aMedias={aMedias} />

      <div className="flex justify-end gap-2">
        <EnlaceBoton href={reclamo ? `/garantias/${reclamo.id}` : '/ordenes'} variante="fantasma">
          Cancelar
        </EnlaceBoton>
        <Boton type="submit" cargando={enviando} disabled={Boolean(quedo) || (enSistema && editor.leyendo)} data-registrar-orden>
          {enSistema && numeroDelSistema ? `Registrar la OT ${numeroDelSistema}` : 'Registrar orden'}
        </Boton>
      </div>
    </form>
  )
}

type Ida = { url: string; dice: string; enlace: string }
const idaALaOrden = (id: string): Ida => ({ url: `/ordenes/${id}?creada=1`, dice: 'La orden quedó registrada.', enlace: 'Ver la orden' })
/**
 * Adónde va y qué dice la OT creada en el sistema: con su número, que puede no
 * ser el que se mostraba al enviar (lo dice la OT con `mostrado`); si ya había quedado la primera
 * vez o no se enlazó a su reclamo, en ámbar y sin irse sola.
 */
function idaDelSistema(
  o: { id: string; numero: string; mostrado?: string; yaEstaba?: boolean; reclamo?: { id: string; numero: string; noSeEnlazo: string | null } },
): Ida & { aMedias: boolean } {
  // El número mostrado lo dice la acción, y solo de la OT recién registrada: lo
  // que la pantalla muestra al volver la respuesta ya es el que sigue.
  const mostrado = o.yaEstaba ? undefined : o.mostrado
  const salioConOtro = Boolean(mostrado && mostrado !== o.numero)
  if (o.reclamo) {
    // Desde un reclamo se vuelve a él, que no dice el número: si no es el que se mostraba, se dice aquí.
    const ida = idaAlReclamo(o.reclamo.id, o.reclamo.numero, o.reclamo.noSeEnlazo, o.id)
    // El segundo toque de la que ya había quedado: lo cambiado después no se guardó, y se
    // dice también aquí. «Quedó registrada y enlazada» a secas se leía como que sí entró.
    const dice = !o.yaEstaba
      ? ida.dice
      : o.reclamo.noSeEnlazo
        ? `${ida.dice} Ya había quedado registrada la primera vez que la enviaste: si cambiaste algo después, no se guardó.`
        : `La OT ${o.numero} ya había quedado registrada la primera vez que la enviaste, enlazada al reclamo ${o.reclamo.numero}: si cambiaste algo después, no se guardó.`
    return {
      ...ida,
      dice: salioConOtro ? `${dice} Salió con el número ${o.numero}: el ${mostrado} que se mostraba ya no estaba libre.` : dice,
      aMedias: Boolean(o.reclamo.noSeEnlazo) || Boolean(o.yaEstaba),
    }
  }
  const otro = salioConOtro ? `&mostrado=${encodeURIComponent(mostrado ?? '')}` : ''
  return {
    url: `/ordenes/${o.id}?creada=1${otro}`,
    dice: o.yaEstaba
      ? `La OT ${o.numero} ya había quedado registrada la primera vez que la enviaste: si cambiaste algo después, no se guardó.`
      : `La OT ${o.numero} quedó registrada con su PDF. Gerencia la aprueba.`,
    enlace: 'Ver la OT',
    aMedias: Boolean(o.yaEstaba),
  }
}
// Las dos formas de hacer la OT, como las opciones de Trámites.
const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'
// Desde un reclamo de garantía se vuelve a él: ahí se ve la OT enlazada. Si no
// se enlazó, el enlace es a la OT, que ya está registrada y sin reclamo.
const idaAlReclamo = (id: string, numero: string, noSeEnlazo: string | null, orden: string) =>
  noSeEnlazo
    ? {
        url: `/ordenes/${orden}`,
        dice: `La orden quedó registrada, por aprobar, pero no se enlazó al reclamo ${numero}: ${noSeEnlazo} Si atiende otro reclamo de la misma unidad, enlázala desde ese reclamo; si no, Gerencia la anula al revisarla.`,
        enlace: 'Ver la orden',
      }
    : { url: `/garantias/${id}`, dice: `La orden quedó registrada y enlazada al reclamo ${numero}.`, enlace: `Ver el reclamo ${numero}` }
// Si su rechazo vuelve cuando la persona ya pidió otra pantalla, lo dice arriba (`decirElRechazoSiSeFue`).
const SI_SE_VA: SiSeVa = { que: 'la orden', enlace: 'Volver a la orden nueva' }

// Lo que se dice junto al campo cuando el alta de la unidad volvió sin decir si
// entró, y cuando además la lista no se pudo leer porque la sesión terminó.
const DUDA_UNIDAD = 'No llegó la respuesta de la unidad que registrabas: puede haber quedado. Búscala en «Unidad» antes de registrarla otra vez.'
const VOLVER_A_ENTRAR = 'Entra de nuevo en otra pestaña y vuelve a esta'
const DUDA_UNIDAD_SIN_SESION = `No se sabe si quedó la unidad que registrabas: la sesión terminó. ${VOLVER_A_ENTRAR}, y búscala en «Unidad» antes de registrarla otra vez.`

// 401 o 403 en una lectura que la cuenta sí puede hacer: la sesión ya no vale
// (el token vencido, o sin sesión, y anon no lee estas tablas). Lo que se
// escribió sigue en la pantalla, y lo que se envíe tampoco llegaría.
const sinSesion = (status: number) => status === 401 || status === 403
// Cada cuánto se vuelven a pedir las unidades que no se pudieron leer.
const REINTENTO_UNIDADES = 10_000

/** Cómo guarda la base el número del papel (migración 20261021110000); `null` si todavía no es un número. */
function comoQuedaElNumero(escrito: string): string | null {
  const m = /^(\d{1,6})(?:-(\d{4}))?$/.exec(escrito.trim())
  if (!m) return null
  const cifras = m[1].replace(/^0+/, '')
  if (!cifras) return null
  const anio = m[2] ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date())
  return `${cifras.padStart(4, '0')}-${anio}`
}

/**
 * Lo que se dio de alta en su ventana y entró después de cerrarla, o lo que
 * volvió sin decir si entró: junto a su campo, sin elegirlo (`aparte`). Siempre montada, como `YaQuedo`: una región
 * que nace con su texto el lector no la lee.
 */
function RegistradoAparte({ dice, alQuitar }: { dice: string | undefined; alQuitar: () => void }) {
  return (
    <div
      role="status"
      className={dice ? 'flex items-center gap-2 rounded-[var(--radius-base)] bg-info-suave py-1 pr-1 pl-3 text-xs text-texto' : 'sr-only'}
      data-registrado-aparte={dice ? '' : undefined}
    >
      {dice && (
        <>
          <p className="min-w-0 flex-1 text-pretty">{dice}</p>
          <Boton type="button" variante="fantasma" tamano="icono" aria-label="Quitar este aviso" onClick={alQuitar}>
            <X aria-hidden className="size-4" />
          </Boton>
        </>
      )}
    </div>
  )
}
