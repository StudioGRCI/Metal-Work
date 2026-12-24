'use client'

import { Camera, FileText, Images, RotateCcw, X } from 'lucide-react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from 'react'

import { revisarArchivo } from '@/components/ui/elegir-archivo'
import { pudoHaberEntrado, yaEntroLaPrimeraVez, type ResultadoAccion } from '@/lib/acciones'
import { comprimirFoto } from '@/lib/comprimir-foto'
import {
  decirElRechazoSiSeFue,
  deLaFila,
  dichoJuntoAlBoton,
  esDeLaVersionAnterior,
  FALLO_DEL_SERVIDOR,
  laPestanaEsDeLaVersionAnterior,
  laPestanaEsDeOtraCuenta,
  LO_DICE_LA_LINEA,
  OtraCuentaEnLaPestana,
  partida,
  pidioOtraPantalla,
  quitarConLaCuenta,
  SE_ACTUALIZO_EL_SISTEMA,
  SE_ACTUALIZO_SIN_VENTANA,
  SE_CERRO_SIN_VENTANA,
  seCerroLaSesion,
  SesionCerrada,
  sigueDondeSalio,
  SIN_RESPUESTA,
  sinNadaQueCopiar,
  sinPedirRecargar,
  useFormularioMontado,
  vigilarLaVersion,
  yaSeResolvio,
} from '@/lib/envio'
import { useDecirEnLaPantalla, useEstadoCompartido } from '@/lib/estado-compartido'
import { tamanoArchivo } from '@/lib/format'
import { HojaEnBlanco, primeraHojaDelPdf, SinLectorDePdf } from '@/lib/primera-hoja-del-pdf'
import { subirARutaNueva } from '@/lib/ruta-nueva'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export type FotoLista = {
  archivo: File
  /** Cómo se llamaba el que eligió la persona, si se achicó: «REV 02.png» sube como «REV 02.jpg». */
  elegido?: string
  vistaPrevia: string
  ruta?: string
  subiendo: boolean
  error?: string
  /** El PDF que no se pudo abrir por la señal: se ofrece «Reintentar» aunque no tenga miniatura. */
  sinAbrir?: boolean
  /** El PDF del que salió la imagen (`hastaMbPdf`): sube con ella, y las dos rutas llegan a la vez. */
  pdf?: { archivo: File; ruta?: string }
}

/** Lo que esa foto dejó en Storage: ella y, si salió de un PDF, el PDF. */
const rutasDe = (f: FotoLista) => [f.ruta, f.pdf?.ruta].filter((r) => r !== undefined)

/** Con qué nombre se dice: el del archivo que la persona eligió. */
const nombreDe = (f: FotoLista) => f.elegido ?? f.archivo.name

const esPdf = (archivo: File) => archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name)

const MAXIMO_MB = 10
// Lo que puede pesar la foto tal como sale de la cámara cuando se va a achicar antes de subirla.
const MAXIMO_ORIGINAL_MB = 40
const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
// Los mismos que acepta el bucket (migración 078); el mensaje sale de esta lista.
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
const TIPOS_TEXTO = 'JPG, PNG, WEBP o HEIC'

/** Lo que viaja a la acción: solo las que llegaron a Storage, con su ruta. */
export function fotosParaEnviar(fotos: FotoLista[]) {
  return fotos
    .filter((f) => f.ruta)
    .map((f) => ({
      ruta_storage: f.ruta as string,
      nombre_archivo: f.archivo.name,
      mime_type: f.archivo.type,
      tamano_bytes: f.archivo.size,
    }))
}

/** Mientras haya una en vuelo el formulario no se manda: se iría sin ella y en silencio. */
export function haySubiendo(fotos: FotoLista[]) {
  return fotos.some((f) => f.subiendo)
}

/** Las que no llegaron: el reporte no debería salir sin decirlo. */
export function hayFallidas(fotos: FotoLista[]) {
  return fotos.some((f) => f.error)
}

/** Si alguna se puede volver a intentar: la que no sirve (no es una imagen, pesa de más) ya dice que se elija otra. */
export function hayPorReintentar(fotos: FotoLista[]) {
  return fotos.some((f) => f.error && f.vistaPrevia)
}

// Las que se retiraron mientras subían o se achicaban: al terminar, se quitan de Storage.
const retiradas = new WeakSet<FotoLista>()
// De ellas, las que se quitaron una por una (✕): la cola sigue con las demás.
const quitadas = new WeakSet<FotoLista>()
// Las que se eligieron y todavía no se achicaron: «Reintentar» las achica antes de subirlas.
const sinAchicar = new WeakSet<FotoLista>()
// Las que ya se volvieron a intentar: tres toques en el mismo instante la subían tres veces.
const reintentadas = new WeakSet<FotoLista>()

const NO_SUBIO_OTRA_CUENTA = 'No se subió: en otra pestaña entró otra cuenta. Cuando vuelva la tuya, usa «Reintentar».'
const NO_SUBIO_SIN_SESION = 'No se subió: tu sesión se cerró. Entra con tu contraseña en otra pestaña y usa «Reintentar».'
// La pestaña ya se sabe de antes del último despliegue: lo que se envíe desde
// ella no va a entrar, y al recargar, como pide el aviso de arriba, la foto
// subida quedaría suelta. No se sube, y sin «Reintentar», que daría lo mismo.
const NO_SUBIO_SE_ACTUALIZO = 'No se subió: el sistema se actualizó. Vuelve a cargar la pantalla y elígela otra vez.'
// Lo que abre el PDF se baja al elegirlo: si no llega es la señal, o una pantalla
// de antes del último despliegue que nadie sabe vieja todavía.
const NO_SE_ABRIO_AHORA = 'No se pudo abrir el PDF ahora: revisa la señal y usa «Reintentar». Si sigue igual, vuelve a cargar la pantalla.'

/**
 * Las fotos ya subidas que ningún registro va a nombrar: se retiran de Storage
 * (la política deja a su dueño quitar las que ningún registro nombra) y se
 * sueltan sus miniaturas. Sin esperar: si falla, la foto queda suelta y nadie
 * más la ve. Con la sesión de otra cuenta el borrado volvía vacío: se deja para
 * cuando vuelva la de la pantalla (`quitarConLaCuenta`).
 *
 * La que todavía sube se anota (`retiradas`): cuando termina, se quita sola.
 * Antes llegaba a Storage después de cerrar y quedaba suelta (vigesimosegunda
 * pasada). Devuelve el borrado, para quien tiene que esperarlo antes de
 * recargar (`alVolverACargar`).
 */
export function quitarFotosSueltas(bucket: string, fotos: FotoLista[]) {
  // La que ya se está quitando no se pide dos veces: al saberse vieja la
  // pestaña el reporte diario quita las suyas, y su envío cortado, otra vez.
  const nuevas = fotos.filter((f) => !quitandose.has(f))
  retirarLasQueSuben(nuevas)
  const rutas = nuevas.flatMap(rutasDe)
  const borrado = rutas.length > 0 ? quitarConLaCuenta(() => createClient().storage.from(bucket).remove(rutas)) : Promise.resolve()
  soltarMiniaturas(nuevas)
  for (const f of nuevas) quitandose.set(f, borrado)
  return Promise.all(fotos.map((f) => quitandose.get(f)))
}

const quitandose = new WeakMap<FotoLista, Promise<unknown>>()

// La que ya estaba subida, o subiendo, cuando la pestaña se supo de antes del
// último despliegue (`quitarAlSaberseVieja`).
const SE_QUITO_SE_ACTUALIZO = 'Se quitó: el sistema se actualizó.'
// La que no sirve, sin miniatura y sin «Reintentar».
const noEntro = (f: FotoLista) => Boolean(f.error) && !f.vistaPrevia && !f.sinAbrir && f.error !== SE_QUITO_SE_ACTUALIZO

/**
 * La pestaña se supo de antes del último despliegue (`vigilarLaVersion`) con
 * fotos ya subidas o subiendo: desde aquí nada las va a nombrar, y al recargar,
 * como pide el aviso, quedaban sueltas. Se quitan de Storage en el acto y se
 * quedan en la lista con «Se quitó» sobre su miniatura, con una sola alerta que
 * pide elegirlas otra vez al volver a cargar (trigésima pasada). Sin miniatura,
 * con tres eran tres cuadros iguales y no se sabía cuáles volver a elegir
 * (trigesimoprimera). Devuelve con qué cambiar la lista, o `null` si no había
 * ninguna.
 */
export function quitarAlSaberseVieja(bucket: string, fotos: FotoLista[]) {
  const van = fotos.filter((f) => f.ruta || f.subiendo)
  if (van.length === 0) return null
  void quitarFotosSueltas(bucket, van)
  // La de antes la soltó `quitarFotosSueltas`: se pinta otra con el mismo archivo.
  // La del PDF que todavía se dibujaba no tiene: se queda sin ella.
  const miniaturas = new Map(van.map((f) => [f, esPdf(f.archivo) ? '' : URL.createObjectURL(f.archivo)]))
  return (lista: FotoLista[]) =>
    lista.map((f): FotoLista => {
      const vistaPrevia = miniaturas.get(f)
      return vistaPrevia === undefined ? f : { ...f, ruta: undefined, pdf: undefined, subiendo: false, vistaPrevia, error: SE_QUITO_SE_ACTUALIZO }
    })
}

/** Un envío con fotos: con cuáles salió, si su ventana se cerró mientras iba y si ya terminó. */
type Intento = { fotos: FotoLista[]; sinVentana: boolean; termino: boolean; alIrse?: () => void }

/**
 * Lo que contestó un envío con su ventana abierta y la persona ya en otra
 * dirección, o con un enlace pedido que Next deja en cola (`alIrse`). Desde Next
 * 16.4 «Atrás» cambia la dirección en el acto, pero la pantalla se va recién
 * cuando vuelve el envío: la ventana alcanzaba a recibir el rechazo y se iba
 * con él, y al volver nada lo decía. Se dice al desmontarse. Si la pantalla
 * pedida se pintó y esto sigue montado (otra búsqueda de la misma lista), la
 * ventana sigue a la vista y lo dice ella.
 */
function useLoQueDiceAlIrse(elEnvio: () => { termino: boolean; alIrse?: () => void } | null | undefined) {
  const envio = useRef(elEnvio)
  useEffect(() => {
    envio.current = elEnvio
  })
  const ruta = usePathname()
  const busqueda = useSearchParams()
  useEffect(() => {
    const este = envio.current()
    if (este?.termino) este.alIrse = undefined
  }, [ruta, busqueda])
  useEffect(
    () => () => {
      const este = envio.current()
      // Fuera de la pintada que lo desmonta: no se avisa a quien se va.
      if (este?.termino && este.alIrse) queueMicrotask(este.alIrse)
    },
    [],
  )
}

/**
 * Cómo terminó el envío que salió con la ventana ya cerrada, cuando no entró:
 * no se registró (la base lo rechazó, o la traba lo cortó antes de salir), no
 * se sabe (no llegó la respuesta), o ya había quedado la primera vez. Y, donde
 * nada más lo dice, que entró (`useEnvioDeLaVentana` con `alEntrar`).
 */
export type Desenlace = {
  tono: 'no-entro' | 'en-duda' | 'ya-entro' | 'entro'
  motivo: string
  /** Lo que entró vale mientras la pantalla siga así (`useEnvioDeLaVentana` con `ahora`). */
  mientras?: string
}

const CORTADO_OTRA_CUENTA = 'en otra pestaña entró otra cuenta. Cuando vuelva la tuya, vuelve a enviarlo.'

// La pestaña es de antes del último despliegue (`SE_ACTUALIZO_EL_SISTEMA`): en
// la ventana, y junto al botón si se cerró mientras se enviaba. Las fotos se
// quitan, así que se dice que hay que elegirlas otra vez. También el reporte diario.
export const SE_ACTUALIZO_CON_FOTOS =
  'El sistema se actualizó mientras tenías la pantalla abierta: no se registró. Copia lo escrito, vuelve a cargar la pantalla y elige las fotos otra vez.'

/** El registro entró, pero sus fotos no (`fotosSueltas` de la acción): ninguna fila las nombra. */
const entroSinFotos = (datos: unknown) =>
  typeof datos === 'object' && datos !== null && 'fotosSueltas' in datos && Boolean(datos.fotosSueltas)

/**
 * Las fotos de una ventana que las sube al elegirlas y las nombra al registrar:
 * el reporte del trabajo, el avance, el reporte del día, el ingreso y la salida
 * del vehículo. Una foto ya subida se quita de Storage solo cuando se sabe que
 * ningún registro la va a nombrar:
 * - se cierra la ventana sin enviar, o el envío que salió con la ventana ya
 *   cerrada vuelve con un rechazo de la base;
 * - el registro entró sin ellas (`fotosSueltas`), o ya había entrado la primera
 *   vez (las que ese nombra, la política del bucket no deja quitarlas);
 * - la pestaña es de antes del último despliegue: la acción no corrió, y desde
 *   ella no va a correr. Se quitan también las de la ventana abierta.
 *
 * Si no se sabe cómo terminó —no llegó la respuesta, el servidor cayó—, se
 * quedan, también al cerrar después: el registro pudo entrar con ellas, y la
 * política solo protege la que una fila ya nombra. Una pausa ciega antes de
 * quitarlas borraba la foto de un reporte que sí entró si el servidor tardaba
 * (vigesimosexta pasada). Una foto suelta no la ve nadie; un reporte con su foto
 * borrada, sí.
 *
 * Cerrar mientras se envía deja las fotos en manos de ese envío. Lo de cada
 * envío va con él y no con la ventana: volver a abrirla mientras el anterior
 * seguía en camino lo soltaba, y su foto quedaba suelta sin aviso (vigesimosexta
 * pasada). Mientras ese envío siga en camino, el botón que abre la ventana gira
 * y no la abre (`EstadoDelEnvio`): la ventana nueva salía vacía, con «Registrar»
 * girando sin decir por qué, y el «Reporte registrado.» del primero quedaba
 * debajo de ella (vigesimoséptima). Si no entra, se dice junto a ese botón
 * (`desenlace`).
 *
 * Uso: `conFotos(accion)` va a `useEnvio`; `abrir()` y `cerrar()`, con la
 * ventana; `EstadoDelEnvio` con `idDelEstado`, `sigue` y `desenlace`, junto al
 * botón que la abre, que lleva `ocupado` mientras `sigue` (y mientras la página
 * se pone al día tras el ok) y, mientras `sigue`, `aria-describedby` con
 * `idDelEstado`. En el ok, la ventana se cierra solo si no se cerró mientras se
 * enviaba (`seCerroAlEnviar()`).
 *
 * `clave`: la misma ventana pintada dos veces (la tarjeta del teléfono y la fila
 * del monitor) comparte `sigue` y `desenlace` (`useEstadoCompartido`); y con
 * ella, `EstadoDelEnvio` puede ir lejos del botón (el renglón de estado del
 * encabezado), con `idDelEstado` el que lleva allí. Con `guardar`, cómo terminó
 * se dice también al volver, si la persona cerró la ventana y pasó a otra pestaña
 * o pantalla (`useEstadoCompartido`): el pago de un tributo que no entró no se
 * decía en ningún lado. Si se desmonta con la ventana abierta y el envío en
 * camino («Atrás»), cuenta como cerrada, como en `useEnvioDeLaVentana`. Si la
 * persona se fue a otra pantalla, allí lo dice la línea de arriba (`useAccion`);
 * con `guardar`, hasta que vuelve. Las fotos de un rechazo se quitan al
 * desmontarse la ventana. `seActualizo`, lo que se dice en una pestaña de antes del último despliegue
 * donde no hay nada escrito que copiar (`VentanaDeFoto`).
 */
export function useFotosDelEnvio(bucket: string, clave?: string, aparte?: string, { guardar = false, seActualizo = SE_ACTUALIZO_CON_FOTOS }: { guardar?: boolean; seActualizo?: string } = {}) {
  const [fotos, setFotos] = useState<FotoLista[]>([])
  // Cómo terminó el envío que salió con la ventana ya cerrada, si no entró.
  const [desenlace, setDesenlace] = useEstadoCompartido<Desenlace | null>(clave && `${clave}:desenlace`, null, { guardar })
  // Ese envío sigue en camino. No es el `enviando` de useEnvio: ese sigue
  // encendido mientras la página se pone al día tras el ok, y junto al verde
  // asomaba «se sigue enviando» (vigesimoctava pasada).
  const [sigue, setSigue] = useEstadoCompartido(clave && `${clave}:sigue`, false, { guardar })
  const propio = useId()
  const idDelEstado = aparte ?? propio
  // El envío en curso, o el último.
  const intento = useRef<Intento | null>(null)
  // Las rutas que salieron en un envío de esta ventana que no se sabe cómo terminó.
  const enDuda = useRef(new Set<string>())
  // Las que van en un envío que sigue en camino.
  const enCamino = useRef(new Set<FotoLista>())
  // Las de la ventana ahora: el envío vuelve después de que se pintaron otras.
  const actuales = useRef<FotoLista[]>([])
  useEffect(() => {
    actuales.current = fotos
  })

  // Con la ventana abierta, al saberse vieja la pestaña se quitan sus fotos
  // subidas (`quitarAlSaberseVieja`), menos las de un envío en camino, que son
  // de ese envío, y las de uno que no se sabe cómo terminó, que pudo nombrarlas.
  useEffect(
    () =>
      vigilarLaVersion(() => {
        if (!laPestanaEsDeLaVersionAnterior()) return
        const marcar = quitarAlSaberseVieja(
          bucket,
          actuales.current.filter((f) => !enCamino.current.has(f) && !(f.ruta && enDuda.current.has(f.ruta))),
        )
        if (marcar) setFotos(marcar)
      }),
    [bucket],
  )

  // Entró, o ya había entrado: las del envío ya no son de la ventana.
  function alEntrar(este: Intento, sinNombrar: boolean) {
    if (sinNombrar) quitarFotosSueltas(bucket, este.fotos)
    else soltarMiniaturas(este.fotos)
    if (este.sinVentana) return
    // Las que se eligieron mientras se enviaba no fueron con el registro.
    quitarFotosSueltas(bucket, actuales.current.filter((f) => !este.fotos.includes(f)))
    setFotos([])
  }

  function conFotos<T>(accion: (previo: unknown, datos: FormData) => Promise<ResultadoAccion<T>>) {
    // Cómo terminó con la ventana cerrada lo dice `EstadoDelEnvio`: el aviso de arriba manda aquí.
    const enviar = async (previo: unknown, datos: FormData): Promise<ResultadoAccion<T>> => {
      const este: Intento = { fotos, sinVentana: false, termino: false }
      const desde = partida()
      intento.current = este
      const decir = (como: Desenlace) => {
        if (este.sinVentana) return setDesenlace(como)
        if (!pidioOtraPantalla(desde)) return
        este.alIrse = () => {
          // Rechazado, y la ventana se fue con sus fotos: nadie las va a nombrar.
          if (como.tono === 'no-entro') quitarFotosSueltas(bucket, este.fotos.filter((f) => !(f.ruta && enDuda.current.has(f.ruta))))
          if (guardar) setDesenlace(como)
        }
      }
      for (const f of fotos) enCamino.current.add(f)
      const dudar = () => {
        for (const f of este.fotos) if (f.ruta) enDuda.current.add(f.ruta)
      }
      try {
        const r = await accion(previo, datos)
        const yaEntro = !r.ok && yaEntroLaPrimeraVez(r.error)
        const enDudaR = !r.ok && !yaEntro && pudoHaberEntrado(r.error)
        if (r.ok) alEntrar(este, entroSinFotos(r.datos))
        else if (yaEntro) alEntrar(este, true)
        else if (enDudaR) dudar()
        else if (este.sinVentana) quitarFotosSueltas(bucket, este.fotos)
        // «Ya quedó la primera vez» no es un rechazo: se dice sin rojo, y que lo
        // cambiado al reenviarlo no se guardó (vigesimoséptima pasada).
        // Con `guardar`, sin «Recarga la pantalla»: recargarla se lleva este aviso.
        if (!r.ok) decir({ tono: yaEntro ? 'ya-entro' : enDudaR ? 'en-duda' : 'no-entro', motivo: guardar ? sinPedirRecargar(sinNadaQueCopiar(r.error)) : sinNadaQueCopiar(r.error) })
        return r
      } catch (e) {
        // Una pestaña de antes del último despliegue: el servidor no conoce la
        // acción y no la corrió, y desde aquí no va a entrar. Las fotos se quitan,
        // también las de la ventana abierta, que ya no tienen con qué enviarse.
        // Antes quedaban «en duda», sueltas para siempre, y el desenlace mandaba a
        // revisar la conexión (crítica de la vigesimoctava pasada).
        if (esDeLaVersionAnterior(e)) {
          // La anulación del vehículo va por aquí sin fotos.
          const conFotosQueElegir = este.fotos.length > 0 || actuales.current.length > 0
          if (este.sinVentana) quitarFotosSueltas(bucket, este.fotos)
          else {
            quitarFotosSueltas(bucket, [...new Set([...este.fotos, ...actuales.current])])
            setFotos([])
          }
          decir({ tono: 'no-entro', motivo: SE_ACTUALIZO_SIN_VENTANA })
          return { ok: false, error: conFotosQueElegir ? seActualizo : SE_ACTUALIZO_EL_SISTEMA }
        }
        // Lo cortó la traba antes de salir, o la sesión se cerró: no se envió nada. Lo demás no se sabe.
        const corte = e instanceof OtraCuentaEnLaPestana ? CORTADO_OTRA_CUENTA : e instanceof SesionCerrada ? SE_CERRO_SIN_VENTANA : null
        if (!corte) dudar()
        else if (este.sinVentana) quitarFotosSueltas(bucket, este.fotos)
        decir(corte ? { tono: 'no-entro', motivo: corte } : { tono: 'en-duda', motivo: SIN_RESPUESTA })
        throw e
      } finally {
        este.termino = true
        for (const f of este.fotos) enCamino.current.delete(f)
        if (este.sinVentana) setSigue(false)
      }
    }
    return dichoJuntoAlBoton(enviar, clave ?? propio)
  }

  function cerrar() {
    const enCurso = intento.current && !intento.current.termino ? intento.current : null
    if (enCurso) {
      enCurso.sinVentana = true
      setSigue(true)
    } else if (intento.current) intento.current.alIrse = undefined
    const quedan = new Set(enDuda.current)
    for (const f of enCurso?.fotos ?? []) if (f.ruta) quedan.add(f.ruta)
    quitarFotosSueltas(bucket, fotos.filter((f) => !(f.ruta && quedan.has(f.ruta))))
    soltarMiniaturas(fotos)
    setFotos([])
  }

  // Cada vez que se abre empieza limpia: es un evento, no un efecto.
  function abrir() {
    enDuda.current = new Set()
    setDesenlace(null)
    setFotos([])
  }

  // Va después de `cerrar`: la regla de React no deja tocar el envío una vez que un efecto lo usa.
  useEffect(
    () => () => {
      const enCurso = intento.current
      if (!guardar || !enCurso || enCurso.termino || enCurso.sinVentana) return
      enCurso.sinVentana = true
      // Fuera de la pintada que lo desmonta: no se avisa a quien se va.
      queueMicrotask(() => {
        if (!enCurso.termino) setSigue(true)
      })
    },
    [guardar, setSigue],
  )
  useLoQueDiceAlIrse(() => intento.current)
  useDecirEnLaPantalla(clave ?? propio, desenlace !== null)

  return {
    fotos,
    setFotos,
    conFotos,
    abrir,
    cerrar,
    desenlace,
    sigue,
    idDelEstado,
    seCerroAlEnviar: () => Boolean(intento.current?.sinVentana),
  }
}

/**
 * Lo de `useFotosDelEnvio` para una cadena escrita a mano que envía desde una
 * ventana (subir y anotar la cotización, su corrección, el código y la OT, el
 * cronograma): si la ventana se cierra mientras va, el botón que la abre gira y
 * `EstadoDelEnvio` dice junto a él que sigue y, si no entró, por qué. Su rechazo
 * se quedaba dentro de la ventana cerrada, y «Volver a cargar» mandaba a leer
 * un aviso junto a su botón que no estaba (A, H7 y R2 de la trigesimocuarta
 * pasada). Ese desenlace se queda hasta que vuelve el envío siguiente: reabrir
 * la ventana no lo borra.
 *
 * `clave` es la de esa ventana en la pantalla (`cronograma:<orden>`): lo del
 * envío vive con ella y no con el botón. «Nueva tarea», una búsqueda o una
 * pestaña de la orden desmontaban el botón con el envío en camino, y lo que
 * contestaba no se decía en ningún lado (diseño H1 y crítica X2 de la
 * trigesimoquinta pasada): ahora, cuando el botón vuelve, gira si sigue y dice
 * cómo terminó. Si se desmonta con la ventana abierta, cuenta como cerrada.
 * `alEntrar`, para la que no tiene otro aviso de que entró: lo que se dice
 * junto al botón cuando entra con la ventana cerrada («La corrección que se
 * estaba enviando quedó guardada…»; diseño H2 y funcionalidad H4), y
 * `mientras`, cómo queda la pantalla con eso: el verde se calla en cuanto
 * `ahora` dice otra cosa. «Gerencia revisa esta versión» seguía en verde junto a
 * la cotización que Gerencia ya había rechazado (D1 de la trigesimosexta pasada).
 *
 * Con la persona en otra pantalla, lo que no entró lo dice la línea de arriba,
 * como lo de `useAccion`, con el nombre de `que` («la OT de la cotización 0012»;
 * `ancla`, su tarjeta): el PDF de la OT rechazado no se decía hasta volver, y si
 * otra persona la había cargado entretanto, su botón ya no estaba y tampoco
 * (realización, segunda vuelta de los avisos al salir de la pantalla).
 *
 * Uso: `empezar()` al salir la cadena devuelve con qué decir cómo terminó
 * (`null` si entró); `cerrar()` va en todo lo que cierra la ventana (también su
 * «Cancelar»: sin él, el desenlace se perdía; realización H1); el botón que la
 * abre lleva `ocupado` mientras `sigue` y `aria-describedby` con `idDelEstado`.
 * Si `EstadoDelEnvio` va en otro lugar (el renglón de estado del encabezado,
 * con `useLoQueDiceLaVentana`), `idDelEstado` es el que lleva allí.
 */
export function useEnvioDeLaVentana(
  clave: string,
  {
    que,
    ancla,
    alEntrar,
    ahora,
    idDelEstado: aparte,
  }: { que: string; ancla?: string; alEntrar?: { dice: string; mientras?: string }; ahora?: string; idDelEstado?: string },
) {
  const [desenlace, setDesenlace] = useEstadoCompartido<Desenlace | null>(`${clave}:desenlace`, null, { guardar: true })
  const [sigue, setSigue] = useEstadoCompartido(`${clave}:sigue`, false, { guardar: true })
  const propio = useId()
  const idDelEstado = aparte ?? propio
  const instancia = useFormularioMontado()

  // Se desmonta con el envío en camino y la ventana abierta: cuenta como
  // cerrada, y el botón que vuelva a montarse gira hasta que conteste.
  useEffect(
    () => () => {
      const enCurso = intentosDeLaVentana.get(clave)
      if (!enCurso || enCurso.termino) return
      enCurso.sinVentana = true
      enCurso.cerradaEn ??= performance.now()
      // Fuera de la pintada que lo desmonta: no se avisa a quien se va.
      queueMicrotask(() => {
        if (!enCurso.termino) setSigue(true)
      })
    },
    [clave, setSigue],
  )
  useLoQueDiceAlIrse(() => intentosDeLaVentana.get(clave))

  // El desenlace de antes se cambia cuando este vuelve, no al salir: lo de la
  // transición que envía React lo pinta recién después de ponerse al día, y el
  // verde de este salía junto al rechazo del anterior.
  //
  // `decirArriba`, el `noEntro` de `mientrasSeEnvia`: lo que no entró con la
  // ventana cerrada lo dice también el aviso de arriba, si espera para volver a
  // cargar. Mandaba a leer «el aviso junto a su botón» con el botón desmontado
  // por «Nueva tarea» o una búsqueda (D4 de la trigesimosexta pasada).
  function empezar(decirArriba?: (motivo: string) => void) {
    const este: IntentoDeLaVentana = { sinVentana: false, termino: false }
    const desde = partida()
    intentosDeLaVentana.set(clave, este)
    // Sale otra vez: lo que conteste ahora lo dice este.
    yaSeResolvio(clave)
    return (motivo: string | null) => {
      este.termino = true
      const seFue = !este.sinVentana && pidioOtraPantalla(desde)
      if (!seFue && intentosDeLaVentana.get(clave) === este) intentosDeLaVentana.delete(clave)
      if (este.sinVentana) setSigue(false)
      else setDesenlace(null)
      if (!este.sinVentana && !seFue) return
      const alla = partida()
      const decir = (como: Desenlace | null) => {
        if (!seFue) return setDesenlace(como)
        // Lo que entró ya se dijo en verde: si la persona se fue a otro lado antes
        // de que se pintara lo que pidió con «Atrás», al volver salía otra vez.
        este.alIrse = () => {
          if (como?.tono !== 'entro' || sigueDondeSalio(alla)) setDesenlace(como)
        }
      }
      if (!motivo) return decir(alEntrar ? { tono: 'entro', motivo: alEntrar.dice, mientras: alEntrar.mientras } : null)
      // La pestaña es de antes del último despliegue: «copia lo escrito» no
      // tiene dónde, la ventana se abre vacía (funcionalidad H5).
      const dicho = sinNadaQueCopiar(motivo)
      const enOtraRuta = window.location.pathname !== desde.direccion.split('?')[0]
      decirArriba?.(enOtraRuta ? LO_DICE_LA_LINEA : dicho)
      if (pidioOtraPantalla(desde)) {
        const de = { instancia, campos: clave, ventana: desde.ventana ?? undefined }
        decirElRechazoSiSeFue(desde, motivo, deLaFila(clave, que).siSeVa, { de, documento: clave, seDiceAlla: clave, ancla })
      }
      if (dicho !== motivo) return decir({ tono: 'no-entro', motivo: dicho })
      // Sin respuesta, o el servidor cayó a medio camino: pudo entrar.
      const enDuda = pudoHaberEntrado(motivo) || motivo === FALLO_DEL_SERVIDOR
      decir({ tono: enDuda ? 'en-duda' : 'no-entro', motivo: sinPedirRecargar(motivo) })
    }
  }

  function cerrar() {
    const enCurso = intentosDeLaVentana.get(clave)
    if (enCurso?.termino) enCurso.alIrse = undefined
    if (!enCurso || enCurso.termino) return
    enCurso.sinVentana = true
    enCurso.cerradaEn = performance.now()
    setSigue(true)
  }

  // Lo que entró ya no es como quedó: se calla. No vuelve, porque `ahora` no
  // regresa a lo de antes.
  const vigente = desenlace?.tono === 'entro' && desenlace.mientras !== undefined && desenlace.mientras !== ahora ? null : desenlace

  useDecirEnLaPantalla(clave, vigente !== null)

  // Cuándo se cerró la ventana del envío en curso (`performance.now()`), o
  // `null` si sigue abierta: lo que la persona hizo después es de otra cosa.
  const cerradaMientrasIba = () => intentosDeLaVentana.get(clave)?.cerradaEn ?? null

  return { desenlace: vigente, sigue, idDelEstado, empezar, cerrar, cerradaMientrasIba }
}

/** Lo que `useEnvioDeLaVentana(clave)` dice, o `useFotosDelEnvio` con `guardar`, para pintarlo lejos del botón (el encabezado). */
export function useLoQueDiceLaVentana(clave: string) {
  const [desenlace] = useEstadoCompartido<Desenlace | null>(`${clave}:desenlace`, null, { guardar: true })
  const [sigue] = useEstadoCompartido(`${clave}:sigue`, false, { guardar: true })
  useDecirEnLaPantalla(clave, desenlace !== null)
  return { desenlace, sigue }
}

/**
 * Lo que `EstadoDelEnvio` dice, para quien lo pinta con otra forma. `lejos`: sin
 * el botón al lado (los avisos del encabezado de Tributos), `registro` ya dice de
 * cuál es, y que el sistema se actualizó lo dice el aviso de encima
 * (`RefrescoAlVolver`), con su botón.
 */
export function loQueDiceElEnvio({
  sigue,
  desenlace,
  registro,
  femenino = false,
  lejos = false,
}: {
  sigue: boolean
  desenlace: Desenlace | null
  registro: string
  femenino?: boolean
  lejos?: boolean
}): { estado: string; alerta: string } {
  if (sigue) return { estado: `${registro} se sigue enviando: lo que conteste se dice aquí.`, alerta: '' }
  switch (desenlace?.tono) {
    case 'ya-entro':
      return { estado: `${registro} ya había quedado ${femenino ? 'registrada' : 'registrado'} la primera vez: lo que cambiaste al reenviar no se guardó.`, alerta: '' }
    case 'entro':
      return { estado: `${registro} que se estaba enviando ${desenlace.motivo}`, alerta: '' }
    case 'no-entro':
      if (lejos) {
        const cargarla = desenlace.motivo === SE_ACTUALIZO_SIN_VENTANA
        return { estado: '', alerta: `${registro} no se registró${cargarla ? '. Después de volver a cargar la pantalla, hazlo otra vez.' : `: ${desenlace.motivo}`}` }
      }
      return { estado: '', alerta: `${registro} que se estaba enviando no se registró: ${desenlace.motivo}` }
    case 'en-duda':
      return { estado: '', alerta: `${registro} que se estaba enviando: ${desenlace.motivo}` }
    default:
      return { estado: '', alerta: '' }
  }
}

type IntentoDeLaVentana = { sinVentana: boolean; termino: boolean; cerradaEn?: number; alIrse?: () => void }
// El envío en curso de cada ventana, por su clave: el botón que la abre puede
// desmontarse y volver mientras va.
const intentosDeLaVentana = new Map<string, IntentoDeLaVentana>()

/**
 * Junto al botón que abre la ventana, lo del envío que salió con ella cerrada:
 * que sigue en camino —y por eso el botón gira (`ocupado`)— y, si no entró,
 * cómo terminó. `registro` es lo que se envía, con su artículo («El reporte»,
 * «La salida»), y `femenino` concuerda el «registrado». Lo que sí entró lo dice
 * el aviso verde de cada pantalla, o este si no hay otro (`entro`).
 *
 * La región que avisa está siempre montada, vacía y fuera de la vista mientras
 * no hay nada que decir: una que nace con su texto el lector no la lee, y al
 * llegar al botón se oía «no disponible» sin el porqué (vigesimoctava pasada).
 * `id` es el `idDelEstado` del hook, al que apunta el botón ocupado.
 */
export function EstadoDelEnvio({
  id,
  sigue,
  desenlace,
  registro,
  femenino = false,
  className,
}: {
  id: string
  sigue: boolean
  desenlace: Desenlace | null
  registro: string
  femenino?: boolean
  className?: string
}) {
  const { estado, alerta } = loQueDiceElEnvio({ sigue, desenlace, registro, femenino })
  const entro = !sigue && desenlace?.tono === 'entro'
  return (
    <>
      <span
        id={id}
        role="status"
        className={estado ? cn('text-xs', entro ? 'font-medium text-exito' : 'text-texto-suave', className) : 'sr-only'}
      >
        {estado}
      </span>
      {alerta && (
        <span role="alert" className={cn('text-xs text-peligro', className)}>
          {alerta}
        </span>
      )}
    </>
  )
}

/** La que todavía sube, o se achica, se quita de Storage sola cuando termina. */
export function retirarLasQueSuben(fotos: FotoLista[]) {
  for (const f of fotos) if (f.subiendo) retiradas.add(f)
}

/** Las miniaturas viven en la memoria del navegador hasta que se sueltan. */
export function soltarMiniaturas(fotos: FotoLista[]) {
  for (const f of fotos) if (f.vistaPrevia) URL.revokeObjectURL(f.vistaPrevia)
}

// El campo de verdad está oculto: el anillo de foco del teclado lo lleva el
// mosaico, igual que la caja de ElegirArchivo.
const MOSAICO =
  'flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-base)] border border-dashed border-borde text-texto-suave hover:bg-superficie-2 hover:text-texto has-[:focus-visible]:border-acento has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-anillo-foco has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50'

/** Qué le pasó a la subida, en palabras del taller. */
function explicarFalla(mensaje: string, topeMb = MAXIMO_MB) {
  const m = mensaje.toLowerCase()
  if (m.includes('mime') || m.includes('type')) return 'El servidor no acepta este tipo de archivo.'
  if (m.includes('size') || m.includes('large') || m.includes('too big')) return `Pesa más de ${topeMb} MB.`
  if (m.includes('row-level') || m.includes('policy') || m.includes('unauthorized')) return 'No tienes permiso para subirla aquí.'
  return 'No se pudo subir: revisa la señal y vuelve a intentar.'
}

/**
 * El selector de fotos del taller, uno solo para el avance de las órdenes y
 * para las unidades sin orden.
 *
 * Dos entradas: «Tomar foto» abre la cámara y «De la galería» abre las que ya
 * se tomaron durante el día, que es como trabaja el supervisor —fotografía a
 * la mañana y reporta a la tarde—. Con `capture` puesto en una sola entrada el
 * teléfono no ofrecía la galería y las fotos del día no se podían adjuntar.
 * Con ratón no hay cámara (las dos abrían el mismo explorador): queda una sola,
 * «Elegir fotos», decidido por el puntero como en `ElegirArchivo`.
 *
 * No es `ElegirArchivo` porque es otra cosa: varias fotos a la vez, cada una
 * con su miniatura, su subida y su «Reintentar», y en HEIC si viene del iPhone.
 * Lo que dice sí es lo mismo: formatos y tope antes de elegir, y el motivo con
 * las mismas palabras cuando una no sirve.
 *
 * La foto viaja del navegador a Storage sin pasar por el servidor de la
 * aplicación; acá solo se guarda su ruta, y la acción la escribe cuando se
 * registra el reporte. El estado vive en el padre —es un componente
 * controlado— porque es el padre quien decide si puede enviar (`haySubiendo`)
 * y quien vacía la lista al abrir de nuevo, sin efectos.
 *
 * `prefijoRuta` es la carpeta: las políticas de Storage leen la ruta para
 * decidir quién ve la foto (`ot/{orden}/…` hereda la orden; `flota/{unidad}/…`
 * queda para quien ve el taller; en el reporte diario, `{cuenta}/{reporte}/…`).
 *
 * Con `comprimir`, la foto se achica en el teléfono antes de subirla (ver
 * `comprimirFoto`) y sube siempre como JPEG; `maximoMb` es entonces lo que puede
 * pesar ya achicada. Con `comprimir="siempre"` se vuelve a guardar también la
 * JPEG chica que no hace falta achicar: así sale sin lo que la cámara anota
 * dentro (la ubicación, entre otras cosas). Lo pide el recojo del conductor,
 * cuya ubicación no se sigue. `ladoMaximo` es a cuántos píxeles se achica: un
 * dibujo con sus cotas pide más que una foto del taller.
 *
 * `cosa` es cómo se llama lo que se elige. El diseño de una unidad es una
 * «imagen»: pedirle una «foto» a quien exporta un dibujo lo hacía dudar.
 *
 * Con `hastaMbPdf` también entra un PDF de hasta ese peso: su primera hoja se
 * dibuja aquí y es la imagen, y el PDF completo sube con ella (`FotoLista.pdf`).
 * O entran los dos o ninguno: si uno no sube, el otro se quita. Se usa con
 * `maximo` 1 y `cosa` «imagen».
 */
export function SelectorFotos({
  fotos,
  alCambiar,
  prefijoRuta,
  maximo,
  bucket = 'fotos-avance',
  comprimir = false,
  maximoMb = MAXIMO_MB,
  titulo = 'Fotos',
  cosa = 'foto',
  ladoMaximo,
  hastaMbPdf,
}: {
  fotos: FotoLista[]
  alCambiar: Dispatch<SetStateAction<FotoLista[]>>
  prefijoRuta: string
  maximo?: number
  bucket?: string
  comprimir?: boolean | 'siempre'
  maximoMb?: number
  /** `null` cuando el formulario ya le pone su propio título a la sección. */
  titulo?: string | null
  cosa?: 'foto' | 'imagen'
  /** Con `comprimir`: el lado más largo, en píxeles, con que se guarda (1600 si no se dice). */
  ladoMaximo?: number
  /** También entra un PDF, de hasta este peso: su primera hoja es la imagen. */
  hastaMbPdf?: number
}) {
  /**
   * Sube la foto con la sesión que haya. La sesión se mira justo antes de que
   * salga, no solo al elegir: subir varias, o achicarlas, toma segundos, y si
   * en ese rato entraba otra cuenta en otra pestaña, las que seguían en la cola
   * salían a su nombre —y a la vuelta decían «No tienes permiso», que no era
   * cierto— (vigesimotercera pasada). `false` si no salió por eso.
   */
  async function subir(foto: FotoLista) {
    if (laPestanaEsDeOtraCuenta()) {
      alCambiar((f) => f.map((item) => (item === foto ? { ...item, subiendo: false, error: NO_SUBIO_OTRA_CUENTA } : item)))
      return false
    }
    if (laPestanaEsDeLaVersionAnterior()) {
      alCambiar((f) => f.map((item) => (item === foto ? { ...item, subiendo: false, error: NO_SUBIO_SE_ACTUALIZO } : item)))
      return true
    }
    const supabase = createClient()
    const extension = comprimir
      ? (EXTENSION[foto.archivo.type] ?? 'jpg')
      : (foto.archivo.name.split('.').pop() ?? 'jpg').toLowerCase()
    const ruta = `${prefijoRuta}/${crypto.randomUUID()}.${extension}`

    const cubeta = supabase.storage.from(bucket)
    const rutaPdf = foto.pdf && `${prefijoRuta}/${crypto.randomUUID()}.pdf`
    const [deLaFoto, delPdf] = await Promise.all([
      subirARutaNueva(cubeta, ruta, foto.archivo, foto.archivo.type, quitarConLaCuenta),
      foto.pdf && rutaPdf ? subirARutaNueva(cubeta, rutaPdf, foto.pdf.archivo, 'application/pdf', quitarConLaCuenta) : null,
    ])
    const error = deLaFoto.error ?? delPdf?.error ?? null
    // Se cerró sin registrar mientras subía, o entró uno solo de los dos: nada los va a nombrar.
    if (retiradas.has(foto) || error) {
      const solos = [...(deLaFoto.error ? [] : [ruta]), ...(rutaPdf && !delPdf?.error ? [rutaPdf] : [])]
      if (solos.length > 0) void quitarConLaCuenta(() => cubeta.remove(solos))
    }
    if (retiradas.has(foto)) return true

    alCambiar((f) =>
      f.map((item) =>
        item === foto
          ? {
              ...item,
              subiendo: false,
              ruta: error ? undefined : ruta,
              pdf: item.pdf && { ...item.pdf, ruta: error ? undefined : rutaPdf },
              // Si la sesión cambió mientras subía, el rechazo es por eso y no por el permiso.
              error: error
                ? laPestanaEsDeOtraCuenta()
                  ? NO_SUBIO_OTRA_CUENTA
                  : seCerroLaSesion()
                    ? NO_SUBIO_SIN_SESION
                    : explicarFalla(error.message, deLaFoto.error ? undefined : hastaMbPdf)
                : undefined,
            }
          : item,
      ),
    )
    return true
  }

  /**
   * Achica la que hace falta achicar y la sube. `retirada` si se cerró la
   * ventana mientras tanto, `quitada` si se quitó esa sola con ✕, `cortada` si
   * la sesión ya es de otra cuenta.
   */
  async function prepararYSubir(foto: FotoLista): Promise<'sigue' | 'retirada' | 'quitada' | 'cortada'> {
    let lista = foto
    if (sinAchicar.has(foto)) {
      // Mientras se achica, la miniatura ya está con «subiendo…» encima; la del
      // PDF llega cuando se dibuja su primera hoja.
      const delPdf = hastaMbPdf !== undefined && esPdf(foto.archivo)
      let achicada: File | null = null
      let enBlanco = false
      let sinLector = false
      try {
        achicada = delPdf
          ? await primeraHojaDelPdf(foto.archivo, { ladoMaximo })
          : await comprimirFoto(foto.archivo, { siempre: comprimir === 'siempre', ladoMaximo })
      } catch (e) {
        enBlanco = e instanceof HojaEnBlanco
        sinLector = e instanceof SinLectorDePdf
      }
      if (retiradas.has(foto)) return quitadas.has(foto) ? 'quitada' : 'retirada'
      if (sinLector) {
        const vieja = laPestanaEsDeLaVersionAnterior()
        const queda: FotoLista = { ...foto, subiendo: false, sinAbrir: !vieja, error: vieja ? NO_SUBIO_SE_ACTUALIZO : NO_SE_ABRIO_AHORA }
        sinAchicar.add(queda)
        alCambiar((f) => f.map((item) => (item === foto ? queda : item)))
        return 'sigue'
      }
      const falla = !achicada
        ? enBlanco
          ? 'La primera hoja de este PDF sale en blanco: elige otro, o una imagen del dibujo.'
          : porQueNoSeAbrio(delPdf)
        : achicada.size > maximoMb * 1024 * 1024
          ? `Aun achicada pesa más de ${maximoMb} MB.`
          : null
      if (!achicada || falla) {
        // Sin miniatura no se ofrece «Reintentar»: volvería a fallar igual.
        if (foto.vistaPrevia) URL.revokeObjectURL(foto.vistaPrevia)
        alCambiar((f) => f.map((item) => (item === foto ? { ...item, vistaPrevia: '', subiendo: false, error: falla ?? undefined } : item)))
        return 'sigue'
      }
      lista = delPdf
        ? { ...foto, archivo: achicada, elegido: nombreDe(foto), vistaPrevia: URL.createObjectURL(achicada), pdf: { archivo: foto.archivo } }
        : { ...foto, archivo: achicada, elegido: nombreDe(foto) }
      alCambiar((f) => f.map((item) => (item === foto ? lista : item)))
    }
    const salio = await subir(lista)
    if (retiradas.has(lista)) return quitadas.has(lista) ? 'quitada' : 'retirada'
    return salio ? 'sigue' : 'cortada'
  }

  // «Elige otra» con el botón de elegir escondido no se podía cumplir: donde va
  // una sola, la que no sirvió (un PDF, una muy pesada) no ocupa el lugar.
  const ocupan = maximo === 1 ? fotos.filter((f) => !noEntro(f)).length : fotos.length

  /** Con las mismas palabras que el campo de los documentos (ElegirArchivo). */
  function porQueNoSirve(archivo: File) {
    const tope = comprimir ? MAXIMO_ORIGINAL_MB : maximoMb
    if (!TIPOS.includes(archivo.type)) return `No es una ${cosa} ${TIPOS_TEXTO}${hastaMbPdf ? ' ni un PDF: elige otro archivo.' : ': elige otra.'}`
    if (archivo.size === 0) return 'Está vacía: elige otra.'
    if (archivo.size > tope * 1024 * 1024) return `Pesa ${tamanoArchivo(archivo.size)} y el tope es ${tope} MB: elige otra.`
    return null
  }

  /** La que no se pudo achicar: la del PDF, porque no se pudo abrir. */
  function porQueNoSeAbrio(delPdf: boolean) {
    if (delPdf) return 'No se pudo abrir este PDF: puede tener clave o estar dañado. Elige otro.'
    return cosa === 'imagen' ? 'No se pudo abrir esta imagen: elige otra.' : 'No se pudo abrir esta foto: tómala de nuevo o elige otra.'
  }

  async function agregar(lista: FileList | null) {
    // Cada foto sube al elegirla, con la sesión que haya: si es de otra cuenta,
    // no se sube y la pantalla se traba (vigesimosegunda pasada).
    if (!lista || laPestanaEsDeOtraCuenta()) return

    // Donde va una sola, la que no sirvió deja su lugar a la que se elige ahora.
    if (maximo === 1) alCambiar((f) => f.filter((item) => !noEntro(item)))
    const disponibles = Math.max(0, (maximo ?? Number.POSITIVE_INFINITY) - ocupan)
    // Si a media cola entra otra cuenta, las que faltan se quedan elegidas, sin
    // subir y con «Reintentar» para cuando vuelva la de la pantalla.
    let cortada = false
    for (const elegido of Array.from(lista).slice(0, disponibles)) {
      const delPdf = hastaMbPdf !== undefined && esPdf(elegido)
      // Desde algunos teléfonos el PDF llega sin su tipo: Storage guarda el del archivo, y la base no lo reconocía al guardar.
      const archivo = delPdf ? new File([elegido], elegido.name, { type: 'application/pdf', lastModified: elegido.lastModified }) : elegido
      const noSirve = delPdf
        ? // Aquí el campo no se toca para cambiarlo: el botón de elegir queda al lado.
          (await revisarArchivo(archivo, 'application/pdf,.pdf', hastaMbPdf))?.replace(/toca para elegir otro$/, 'elige otro.')
        : porQueNoSirve(archivo)
      if (noSirve) {
        alCambiar((f) => [...f, { archivo, vistaPrevia: '', subiendo: false, error: noSirve }])
        continue
      }

      const vistaPrevia = delPdf ? '' : URL.createObjectURL(archivo)
      const foto: FotoLista = cortada
        ? { archivo, vistaPrevia, subiendo: false, error: NO_SUBIO_OTRA_CUENTA }
        : { archivo, vistaPrevia, subiendo: true }
      if (comprimir) sinAchicar.add(foto)
      alCambiar((f) => [...f, foto])
      if (cortada) continue
      const resultado = await prepararYSubir(foto)
      // Se cerró mientras subía: las que siguen ya no tienen ventana.
      if (resultado === 'retirada') break
      if (resultado === 'cortada') cortada = true
    }
  }

  /** Volver a intentar con el mismo archivo: solo tiene sentido si falló la subida, no el tipo o el peso. */
  function reintentar(foto: FotoLista) {
    if (reintentadas.has(foto) || laPestanaEsDeOtraCuenta()) return
    reintentadas.add(foto)
    const otraVez: FotoLista = { ...foto, subiendo: true, error: undefined, sinAbrir: undefined }
    if (sinAchicar.has(foto)) sinAchicar.add(otraVez)
    alCambiar((f) => f.map((item) => (item === foto ? otraVez : item)))
    void prepararYSubir(otraVez)
  }

  async function quitar(foto: FotoLista) {
    // Quitada mientras sube o se achica: la subida termina después y la quita
    // de Storage. Antes llegaba igual y quedaba suelta, sin nada en la pantalla
    // que la nombrara (vigesimotercera pasada).
    if (foto.subiendo) {
      retiradas.add(foto)
      quitadas.add(foto)
    }
    const rutas = rutasDe(foto)
    if (rutas.length > 0) await quitarConLaCuenta(() => createClient().storage.from(bucket).remove(rutas))
    if (foto.vistaPrevia) URL.revokeObjectURL(foto.vistaPrevia)
    alCambiar((f) => f.filter((item) => item !== foto))
  }

  const fallidas = fotos.filter((f) => f.error && f.error !== SE_QUITO_SE_ACTUALIZO)
  // Se quitan todas a la vez: una alerta por foto se leía una tras otra.
  const quitadasAlActualizar = fotos.filter((f) => f.error === SE_QUITO_SE_ACTUALIZO).length

  return (
    <div>
      {titulo && <p className="mb-1.5 text-sm font-medium text-texto">{titulo}</p>}
      <div className="flex flex-wrap gap-2">
        {fotos.map((foto, i) => (
          <div
            key={`${foto.archivo.name}-${i}`}
            className={cn(
              'relative overflow-hidden rounded-[var(--radius-base)] border',
              // El dibujo se ve entero antes de guardarlo: recortado al cuadro no se sabía si era ese.
              cosa === 'imagen' && (foto.vistaPrevia || foto.subiendo || foto.sinAbrir) ? 'h-40 w-full max-w-72' : 'size-24',
              cosa === 'imagen' && (foto.sinAbrir ? 'bg-superficie-2' : (foto.vistaPrevia || foto.subiendo) && 'bg-white'),
              foto.error ? 'border-peligro' : 'border-borde',
            )}
          >
            {foto.vistaPrevia ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={foto.vistaPrevia} alt={nombreDe(foto)} className={cn('size-full', cosa === 'imagen' ? 'object-contain' : 'object-cover')} />
            ) : (
              // El PDF que se está abriendo todavía no tiene su primera hoja: lo dice la franja de encima.
              !foto.subiendo && <p className="p-1.5 text-xs text-peligro">{foto.error === SE_QUITO_SE_ACTUALIZO ? 'Se quitó' : foto.sinAbrir ? 'No se abrió' : 'No entró'}</p>
            )}

            {foto.subiendo && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-xs font-medium text-white">
                {!foto.vistaPrevia && <FileText aria-hidden className="size-6" />}
                {foto.vistaPrevia ? 'subiendo…' : 'abriendo el PDF…'}
              </div>
            )}

            {foto.error === SE_QUITO_SE_ACTUALIZO && foto.vistaPrevia && (
              <p className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs font-medium text-white">Se quitó</p>
            )}

            {foto.error && !foto.subiendo && (foto.vistaPrevia || foto.sinAbrir) && foto.error !== NO_SUBIO_SE_ACTUALIZO && foto.error !== SE_QUITO_SE_ACTUALIZO && (
              <button
                type="button"
                onClick={() => reintentar(foto)}
                aria-label={`Volver a ${foto.sinAbrir ? 'abrir' : 'subir'} ${nombreDe(foto)}`}
                className="absolute inset-x-0 bottom-0 flex min-h-11 items-center justify-center gap-1 bg-black/60 text-xs font-medium text-white hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:py-1"
              >
                <RotateCcw aria-hidden className="size-3.5" />
                Reintentar
              </button>
            )}

            {/* Sin confirmación a propósito: la foto es de lo que se está armando
                y se vuelve a poner con el mismo botón de al lado. Mientras se
                envía, la ventana traba el selector entero (`fieldset disabled`):
                la ✕ quitaba de Storage una foto que el envío en curso nombraba
                (vigesimoséptima pasada). Blanco de 44 px en el teléfono: con
                guante se fallaba o se quitaba la de al lado. */}
            <button
              type="button"
              onClick={() => quitar(foto)}
              aria-label={`Quitar ${nombreDe(foto)}`}
              className="absolute top-0 right-0 flex size-11 items-center justify-center text-white drop-shadow hover:text-peligro-suave disabled:cursor-not-allowed disabled:opacity-50 sm:size-6"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-black/60 sm:size-5">
                <X aria-hidden className="size-3.5" />
              </span>
            </button>
          </div>
        ))}

        {(maximo === undefined || ocupan < maximo) && <label className={cn(MOSAICO, 'pointer-fine:hidden')}>
          <Camera aria-hidden className="size-5" />
          <span className="text-xs">Tomar foto</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void agregar(e.target.files)
              e.target.value = ''
            }}
          />
        </label>}

        {(maximo === undefined || ocupan < maximo) && <label className={MOSAICO}>
          <Images aria-hidden className="size-5" />
          <span className="px-1 text-center text-xs pointer-fine:hidden">{hastaMbPdf ? 'Imagen o PDF' : 'De la galería'}</span>
          <span className="hidden px-1 text-center text-xs pointer-fine:inline">{maximo === 1 ? `Elegir ${cosa}${hastaMbPdf ? ' o PDF' : ''}` : cosa === 'imagen' ? 'Elegir imágenes' : 'Elegir fotos'}</span>
          <input
            type="file"
            accept={hastaMbPdf ? 'image/*,application/pdf,.pdf' : 'image/*'}
            multiple={maximo !== 1}
            className="sr-only"
            onChange={(e) => {
              void agregar(e.target.files)
              e.target.value = ''
            }}
          />
        </label>}
      </div>

      {/* Del dibujo no se sabe si es la REV 02 o la 03: antes de guardarlo se dice cuál se eligió. */}
      {cosa === 'imagen' &&
        fotos
          .filter((f) => (f.vistaPrevia || f.subiendo) && !f.error)
          .map((f, i) => {
            // El PDF que todavía se abre es el archivo mismo.
            const pdf = f.pdf?.archivo ?? (esPdf(f.archivo) ? f.archivo : null)
            return (
              <p key={`${nombreDe(f)}-nombre-${i}`} className="mt-1 text-xs break-words text-texto" data-archivo-elegido="">
                {nombreDe(f)}
                {pdf && ` · ${tamanoArchivo(pdf.size)}`}
              </p>
            )
          })}

      {(fallidas.length > 0 || quitadasAlActualizar > 0) && (
        <ul className="mt-2 space-y-1" aria-label={cosa === 'imagen' ? 'Lo que no entró' : 'Fotos que no entraron'}>
          {fallidas.map((f, i) => (
            <li key={`${f.archivo.name}-falla-${i}`} role="alert" className="text-xs text-peligro">
              <span className="font-medium">{nombreDe(f)}:</span> {f.error}
            </li>
          ))}
          {quitadasAlActualizar > 0 && (
            <li role="alert" className="text-xs text-peligro" data-fotos-quitadas>
              {quitadasAlActualizar === 1
                ? `La ${cosa} ya subida se quitó: el sistema se actualizó. Vuelve a cargar la pantalla y elígela otra vez.`
                : `Las ${quitadasAlActualizar} fotos ya subidas se quitaron: el sistema se actualizó. Vuelve a cargar la pantalla y elígelas otra vez.`}
            </li>
          )}
        </ul>
      )}

      <p className="mt-1 text-xs text-texto-tenue">
        {comprimir
          ? maximo === 1
            ? hastaMbPdf
              ? `Una ${cosa}, en ${TIPOS_TEXTO}, de hasta ${MAXIMO_ORIGINAL_MB} MB, o un PDF de hasta ${hastaMbPdf} MB. Del PDF se muestra la primera hoja, y se guarda completo.`
              : `Una ${cosa}, en ${TIPOS_TEXTO}, de hasta ${MAXIMO_ORIGINAL_MB} MB. Se achica ${cosa === 'imagen' ? 'sola' : 'en el teléfono'} antes de subir.`
            : `${maximo ? `Hasta ${maximo} fotos` : 'Varias a la vez desde la galería'}, en ${TIPOS_TEXTO}, de hasta ${MAXIMO_ORIGINAL_MB} MB cada una. Se achican en el teléfono antes de subir.`
          : `${maximo === 1 ? 'Una foto' : 'Varias a la vez desde la galería'}. Hasta ${maximoMb} MB por foto, en ${TIPOS_TEXTO}.`}
      </p>
    </div>
  )
}
