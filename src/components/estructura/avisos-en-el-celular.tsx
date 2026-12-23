'use client'

import { BellRing, Send, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'

import {
  estadoDelAparatoDeAvisos,
  marcarAvisoLeido,
  guardarAparatoDeAvisos,
  probarAvisoEnElCelular,
  quitarAparatoDeAvisos,
  quitarAparatoDeAvisosPorId,
  soltarAparatoDeAvisos,
} from '@/app/(app)/acciones-avisos'
import { Boton } from '@/components/ui/boton'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import type { ResultadoAccion } from '@/lib/acciones'
import type { AparatoDeAvisos } from '@/lib/datos/notificaciones'
import {
  CLAVE_PUBLICA_AVISOS,
  GALLETA_DEL_APARATO,
  claveEnBytes,
  leerLaGalleta,
  nombreDelAparato,
  valorDeLaGalleta,
} from '@/lib/dominio/avisos-celular'
import {
  anotarQueHuboUnDespliegue,
  anotarQuePidioIr,
  esDeLaVersionAnterior,
  laCompilacionDeLaPestana,
  laPestanaEsDeOtraCuenta,
  navegarSiEsDeLaPestana,
  partida,
  useAccion,
} from '@/lib/envio'
import { destinoAviso } from '@/lib/dominio/destino-aviso'
import { fechaHora } from '@/lib/format'
import { hayVentanaAbierta } from '@/lib/ventanas-abiertas'

import { buscarLaFilaDelAviso } from './ir-a-la-tarjeta-del-aviso'

/**
 * Los avisos en el celular (migración 20261210200000): activarlos en este
 * aparato, probarlos y dejar de recibirlos.
 *
 * Lo que el aparato puede y lo que ya tiene activado se lee del navegador y
 * de la base, una vez por carga y después de cada cambio, y se comparte entre
 * el bloque del menú «Más», el de la página de avisos y el aviso de arriba
 * (`useSyncExternalStore`, como `instalar-app.tsx`).
 *
 *   - sin-soporte: el navegador no recibe avisos (uno muy viejo, el iPhone
 *     con iOS de antes de 16.4, o en modo incógnito).
 *   - iphone-sin-instalar: Safari del iPhone solo los recibe en la aplicación
 *     instalada (iOS 16.4 o más nuevo). Se dice cómo instalarla.
 *   - bloqueado: la persona dijo que no, y el navegador ya no vuelve a
 *     preguntar. Se dice dónde se cambia.
 *   - apagado: se puede activar con un toque.
 *   - activo: la base tiene este aparato a nombre de esta cuenta.
 *
 * Si en este celular quedó activada otra cuenta (no salió), se suelta al
 * entrar esta: el navegador demuestra que tiene el aparato con su clave.
 */
type Fase = 'sin-soporte' | 'iphone-sin-instalar' | 'bloqueado' | 'apagado' | 'activo'

let fase: Fase | null = null
let deQuien: string | null = null
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
function suscribir(f: () => void) {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}
function ponerFase(nueva: Fase) {
  fase = nueva
  // Quien los tiene activados no los descartó: si sale y vuelve a entrar, quedan
  // apagados y la banda tiene que ofrecérselos otra vez.
  if (nueva === 'activo') anotarDescarte(false)
  avisar()
}
const CLAVE_DESCARTE = 'metalwork:avisos-celular-descartado'
function descartado() {
  try {
    return localStorage.getItem(CLAVE_DESCARTE) === '1'
  } catch {
    return false
  }
}
/** La banda de arriba no se vuelve a ofrecer en este aparato, o se vuelve a ofrecer. */
function anotarDescarte(si: boolean) {
  try {
    if (si) localStorage.setItem(CLAVE_DESCARTE, '1')
    else localStorage.removeItem(CLAVE_DESCARTE)
  } catch {
    // Sin memoria en este navegador: el aviso vuelve a salir, y ya.
  }
}
/** Que el bloque vuelva a leer cómo está este aparato (se quitó desde la lista). */
function volverALeer() {
  deQuien = null
  fase = null
  avisar()
}

const enModoApp = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const puedeRecibir = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window
const nada = () => () => {}

function galleta() {
  const par = document.cookie.split('; ').find((c) => c.startsWith(`${GALLETA_DEL_APARATO}=`))
  return leerLaGalleta(par?.slice(GALLETA_DEL_APARATO.length + 1))
}
function escribirGalleta(usuario: string, endpoint: string) {
  const segura = location.protocol === 'https:' ? '; secure' : ''
  document.cookie = `${GALLETA_DEL_APARATO}=${valorDeLaGalleta(usuario, endpoint)}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax${segura}`
}
function borrarGalleta() {
  document.cookie = `${GALLETA_DEL_APARATO}=; path=/; max-age=0; samesite=lax`
}

/** El trabajador de `public/sw.js`. En desarrollo no se registra (`RegistrarTrabajador`), y sin él no hay avisos. */
async function trabajador(): Promise<ServiceWorkerRegistration | null> {
  const ya = await navigator.serviceWorker.getRegistration('/')
  if (ya) return ya
  if (process.env.NODE_ENV !== 'production') return null
  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
}

/** El trabajador listo, con tope: si no se activa en 10 s, se dice en vez de girar para siempre. */
async function trabajadorListo(): Promise<ServiceWorkerRegistration | null> {
  if (!(await trabajador())) return null
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((listo) => setTimeout(() => listo(null), 10_000)),
  ])
}

async function direccionDeEsteAparato(): Promise<PushSubscription | null> {
  const registro = await navigator.serviceWorker.getRegistration('/')
  return (await registro?.pushManager.getSubscription()) ?? null
}

function mismaClave(clave: ArrayBuffer | null | undefined) {
  if (!clave) return false
  const nuestra = claveEnBytes(CLAVE_PUBLICA_AVISOS)
  const suya = new Uint8Array(clave)
  return suya.length === nuestra.length && suya.every((b, i) => b === nuestra[i])
}

const datosDelAparato = (s: PushSubscription) => {
  const datos = s.toJSON()
  return {
    endpoint: s.endpoint,
    p256dh: datos.keys?.p256dh ?? '',
    auth: datos.keys?.auth ?? '',
    aparato: nombreDelAparato(navigator.userAgent, enModoApp()),
  }
}

async function leerFase(usuario: string): Promise<Fase> {
  if (!puedeRecibir()) return esIphone() && !enModoApp() ? 'iphone-sin-instalar' : 'sin-soporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  const actual = await direccionDeEsteAparato()
  if (!actual) return 'apagado'
  const anotado = galleta()
  const esDeEstaCuenta = anotado?.usuario === usuario && anotado.endpoint === actual.endpoint
  // Con la pantalla de otra cuenta no se escribe nada: lo dice la traba de la pestaña.
  if (laPestanaEsDeOtraCuenta()) return esDeEstaCuenta ? 'activo' : 'apagado'

  const estado = await estadoDelAparatoDeAvisos(actual.endpoint).catch(() => null)
  // Sin respuesta de la base, lo que dice la galleta.
  if (!estado?.ok) return esDeEstaCuenta && Notification.permission === 'granted' ? 'activo' : 'apagado'
  if (estado.datos?.anotado && Notification.permission === 'granted') {
    if (!esDeEstaCuenta) escribirGalleta(usuario, actual.endpoint)
    return 'activo'
  }
  if (anotado?.usuario === usuario && anotado.endpoint !== actual.endpoint && Notification.permission === 'granted') {
    // El navegador renovó la dirección del aparato: se anota la nueva, sin
    // preguntar nada, porque la persona ya los había activado.
    const r = await guardarAparatoDeAvisos(datosDelAparato(actual), laCompilacionDeLaPestana()).catch(() => null)
    if (r?.ok) {
      escribirGalleta(usuario, actual.endpoint)
      return 'activo'
    }
    return 'apagado'
  }
  // No es de esta cuenta: si era de otra que no salió, se suelta, para que a
  // este celular no le lleguen sus avisos. Si la base ya lo había quitado (el
  // servicio dijo que no existe, o se quitó desde la lista), solo se apaga.
  // Soltado, la dirección se deja: si no, se volvería a preguntar en cada carga.
  const auth = actual.toJSON().keys?.auth
  const soltado = auth ? await soltarAparatoDeAvisos(actual.endpoint, auth).catch(() => null) : null
  if (soltado?.ok) await actual.unsubscribe().catch(() => false)
  if (anotado) borrarGalleta()
  return 'apagado'
}

/** Lee la fase una vez por carga y por cuenta; los cambios la ponen al día ellos mismos. */
function useFase(usuario: string) {
  const actual = useSyncExternalStore(suscribir, () => fase, () => null)
  useEffect(() => {
    if (deQuien === usuario) return
    deQuien = usuario
    leerFase(usuario).then(ponerFase, () => ponerFase('apagado'))
  }, [usuario, actual])
  return actual
}

// El permiso se pide en el mismo toque: Safari del iPhone no lo pide si antes hubo un `await`.
let permisoPedido: Promise<NotificationPermission> = Promise.resolve('default')

const MENSAJE_BLOQUEADO = 'Los avisos están bloqueados en este celular.'
const espera = (ms: number) => new Promise((listo) => setTimeout(listo, ms))

type Dicho = { texto: string; tono: 'exito' | 'aviso' }
const NO_SE_SABE =
  'Se pidió el aviso de prueba, pero a los 20 segundos todavía no se sabe si salió. Si en un minuto no aparece, avisa al administrador: puede que el envío al celular no esté bien configurado.'

/**
 * Después de pedir la prueba, mira cómo le fue al envío en la base, hasta 20 s.
 * La función que envía anota cada intento (`ultimo_intento_en`), y si salió o
 * por qué no: «Listo» sin mirar decía que salió aunque no saliera. Cuenta solo
 * un intento distinto del que había antes de pedirla (`antes`) y no anterior al
 * aviso: la hora del intento la pone la función con su reloj y la del aviso la
 * base con el suyo, así que se dan 5 s de margen.
 */
async function comoLeFue(endpoint: string, desde: string, antes: string | null): Promise<ResultadoAccion<Dicho>> {
  const inicio = Date.parse(desde) - 5000
  for (let i = 0; i < 10; i++) {
    await espera(2000)
    const r = await estadoDelAparatoDeAvisos(endpoint).catch(() => null)
    if (!r?.ok || !r.datos) continue
    if (!r.datos.anotado) {
      ponerFase('apagado')
      borrarGalleta()
      return { ok: false, error: 'Este celular ya no recibía avisos y se quitó de la lista. Vuelve a activarlos.' }
    }
    const intento = r.datos.ultimoIntentoEn ? Date.parse(r.datos.ultimoIntentoEn) : 0
    if (r.datos.ultimoIntentoEn === antes || intento < inicio) continue
    if (r.datos.ultimoError) return { ok: false, error: `El aviso de prueba no salió. ${r.datos.ultimoError}` }
    return { ok: true, datos: { texto: 'Salió a tu celular. Si no aparece en un momento, revisa que no esté en «No molestar».', tono: 'exito' } }
  }
  return { ok: true, datos: { texto: NO_SE_SABE, tono: 'aviso' } }
}

function useAvisosEnElCelular(usuario: string) {
  const fase = useFase(usuario)
  const [dicho, setDicho] = useState<Dicho | null>(null)
  const setListo = (texto: string | null) => setDicho(texto ? { texto, tono: 'exito' } : null)

  const activar = useAccion(async (): Promise<ResultadoAccion> => {
    const permiso = await permisoPedido
    if (permiso !== 'granted') {
      ponerFase(permiso === 'denied' ? 'bloqueado' : 'apagado')
      return {
        ok: false,
        error: permiso === 'denied' ? MENSAJE_BLOQUEADO : 'No se activaron: el celular no dio el permiso. Toca otra vez y elige «Permitir».',
      }
    }
    let suscripcion: PushSubscription
    try {
      const registro = await trabajadorListo()
      if (!registro) return { ok: false, error: 'El celular no terminó de preparar la aplicación. Vuelve a cargar la pantalla e inténtalo otra vez.' }
      let actual = await registro.pushManager.getSubscription()
      // Una dirección pedida con otra clave no recibe los avisos de esta: se pide otra.
      if (actual && !mismaClave(actual.options.applicationServerKey)) {
        await actual.unsubscribe()
        actual = null
      }
      suscripcion = actual ?? (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveEnBytes(CLAVE_PUBLICA_AVISOS) }))
    } catch {
      return { ok: false, error: 'El celular no dio la dirección para los avisos. Revisa que tenga internet y vuelve a intentarlo.' }
    }
    const r = await guardarAparatoDeAvisos(datosDelAparato(suscripcion), laCompilacionDeLaPestana())
    if (!r.ok) return r
    escribirGalleta(usuario, suscripcion.endpoint)
    ponerFase('activo')
    return { ok: true }
  }, () => setListo('Listo: este celular quedó anotado para tus avisos. Toca «Enviarme uno de prueba» para comprobar que llegan.'), { refrescar: false, siSeVa: null })

  const apagar = useAccion(async (): Promise<ResultadoAccion> => {
    const actual = await direccionDeEsteAparato()
    const endpoint = actual?.endpoint ?? galleta()?.endpoint
    if (endpoint) {
      const r = await quitarAparatoDeAvisos(endpoint, laCompilacionDeLaPestana())
      if (!r.ok) return r
    }
    await actual?.unsubscribe().catch(() => false)
    borrarGalleta()
    // Los apagó la persona: la banda de arriba no se los vuelve a ofrecer.
    anotarDescarte(true)
    ponerFase('apagado')
    return { ok: true }
  }, () => setListo('Ya no te llegarán avisos a este celular. Siguen en la campana.'), { refrescar: false, siSeVa: null })

  const probar = useAccion(async (): Promise<ResultadoAccion<Dicho>> => {
    const actual = await direccionDeEsteAparato()
    if (!actual) {
      ponerFase('apagado')
      return { ok: false, error: 'Este celular ya no tiene los avisos activados. Vuelve a activarlos.' }
    }
    const previo = await estadoDelAparatoDeAvisos(actual.endpoint).catch(() => null)
    const antes = previo?.ok ? (previo.datos?.ultimoIntentoEn ?? null) : null
    const r = await probarAvisoEnElCelular(actual.endpoint, laCompilacionDeLaPestana())
    if (!r.ok) {
      if (r.error.startsWith('Primero activa')) {
        borrarGalleta()
        ponerFase('apagado')
      }
      return r
    }
    if (r.datos?.otroDespliegue) anotarQueHuboUnDespliegue()
    return comoLeFue(actual.endpoint, r.datos!.desde, antes)
  }, ({ datos }) => setDicho(datos ?? null), { refrescar: false, siSeVa: null })

  return {
    fase,
    listo: dicho?.texto ?? null,
    tono: dicho?.tono ?? 'exito',
    error: activar.error ?? apagar.error ?? probar.error,
    enviando: activar.enviando || apagar.enviando || probar.enviando,
    activar: () => {
      setListo(null)
      permisoPedido = 'Notification' in window ? Notification.requestPermission() : Promise.resolve('denied')
      activar.ejecutar(new FormData())
    },
    apagar: () => {
      setListo(null)
      apagar.ejecutar(new FormData())
    },
    probar: () => {
      setListo(null)
      probar.ejecutar(new FormData())
    },
    olvidarLoDicho: () => setListo(null),
    activando: activar.enviando,
    apagando: apagar.enviando,
    probando: probar.enviando,
  }
}

/** Dónde se cambia el permiso, según el aparato y si la aplicación está instalada. */
function ComoDesbloquear() {
  const iphone = useSyncExternalStore(nada, esIphone, () => false)
  const instalada = useSyncExternalStore(nada, enModoApp, () => false)
  return (
    <p className="text-xs text-texto-suave">
      {iphone
        ? 'Para activarlos: en el iPhone, Ajustes › Notificaciones › Metal Work › Permitir notificaciones.'
        : instalada
          ? 'Para activarlos: mantén presionado el ícono de Metal Work › Información de la aplicación › Notificaciones › Permitir.'
          : 'Para activarlos: toca el ícono junto a la dirección, arriba › Permisos › Notificaciones › Permitir.'}
    </p>
  )
}

/**
 * El bloque para activar, probar o apagar los avisos en este celular: al final
 * del menú «Más» y al pie de la página de avisos.
 */
export function AvisosEnElCelular({ usuario, titulo = false }: { usuario: string; titulo?: boolean }) {
  const a = useAvisosEnElCelular(usuario)
  const iphone = useSyncExternalStore(nada, esIphone, () => false)
  // Mientras se lee lo que el aparato tiene, nada: ni un bloque vacío.
  if (a.fase === null) return null
  // El bloqueo lo dice el bloque mismo: el aviso rojo lo repetía.
  const error = a.fase === 'bloqueado' && a.error === MENSAJE_BLOQUEADO ? null : a.error
  return (
    <div className="space-y-2" data-avisos-celular={a.fase}>
      {titulo && <h2 className="text-sm font-semibold text-texto">Avisos en el celular</h2>}

      {a.fase === 'sin-soporte' && (
        <p className="text-xs text-texto-suave">
          {iphone
            ? 'Este iPhone no recibe avisos: actualízalo a iOS 16.4 o más nuevo.'
            : 'Este navegador no recibe avisos. En el celular, abre el sistema en Chrome o instálalo como aplicación.'}
        </p>
      )}

      {a.fase === 'iphone-sin-instalar' && (
        <p className="text-xs text-texto-suave">
          En el iPhone los avisos llegan solo a la aplicación instalada: en Safari toca Compartir › «Agregar a inicio» y ábrela
          desde su ícono.
        </p>
      )}

      {a.fase === 'bloqueado' && (
        <>
          <p className="text-xs text-texto">{MENSAJE_BLOQUEADO}</p>
          <ComoDesbloquear />
        </>
      )}

      {a.fase === 'apagado' && (
        <>
          <p className="text-xs text-texto-suave">Te llegan aunque la aplicación esté cerrada o el celular bloqueado.</p>
          <Boton variante="secundario" onClick={a.activar} cargando={a.activando} disabled={a.enviando}>
            <BellRing aria-hidden className="size-4" />
            Activar avisos en este celular
          </Boton>
        </>
      )}

      {a.fase === 'activo' && (
        <>
          <p className="text-xs text-texto">Este celular está anotado para recibir tus avisos.</p>
          <div className="flex flex-wrap gap-2">
            <Boton variante="contorno" tamano="sm" onClick={a.probar} cargando={a.probando} disabled={a.enviando}>
              <Send aria-hidden className="size-3.5" />
              {a.probando ? 'Mirando si salió…' : 'Enviarme uno de prueba'}
            </Boton>
            <Boton variante="fantasma" tamano="sm" onClick={a.apagar} cargando={a.apagando} disabled={a.enviando}>
              Dejar de recibirlos
            </Boton>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-peligro-suave p-3 text-xs text-peligro">
          {error}
        </p>
      )}
      <p
        role="status"
        data-tono={a.tono}
        className={a.listo && !a.error ? (a.tono === 'aviso' ? 'rounded-xl bg-aviso-suave p-3 text-xs text-texto' : 'text-xs text-exito') : 'sr-only'}
      >
        {a.error ? '' : a.listo}
      </p>
    </div>
  )
}

// --------------------------------------------- tus aparatos, en /avisos
/**
 * Los quitados desde esta pestaña, para la lista y para «Tus celulares (N)»
 * del encabezado, que se pinta en el servidor y no se repinta al quitar.
 */
let quitadosAqui: ReadonlySet<string> = new Set()
const oyentesDeQuitados = new Set<() => void>()
function anotarQuitado(id: string) {
  quitadosAqui = new Set([...quitadosAqui, id])
  for (const avisar of oyentesDeQuitados) avisar()
}
function suscribirseAQuitados(avisar: () => void) {
  oyentesDeQuitados.add(avisar)
  return () => void oyentesDeQuitados.delete(avisar)
}
const NINGUNO_QUITADO: ReadonlySet<string> = new Set()
const useQuitados = () => useSyncExternalStore(suscribirseAQuitados, () => quitadosAqui, () => NINGUNO_QUITADO)

/** «Tus celulares (N)», arriba de /avisos: baja con cada uno que se quita y se va con el último. */
export function EnlaceATusAparatos({ ids }: { ids: string[] }) {
  const quitados = useQuitados()
  const quedan = ids.filter((id) => !quitados.has(id)).length
  if (quedan === 0) return null
  return (
    <EnlaceBoton href="#tus-aparatos" variante="contorno" tamano="sm">
      Tus celulares ({quedan})
    </EnlaceBoton>
  )
}

/**
 * Los aparatos donde la persona activó los avisos, con «Quitar»: el celular
 * perdido o el que ya no usa se quita desde cualquier otro, también desde la
 * computadora. Dice cuál es este, cuándo se activó cada uno, cuándo salió el
 * último aviso y, si el último falló, por qué.
 *
 * Lo quitado lo saca la lista misma, sin repintar la página: repintada, la
 * tarjeta se iba con el último aparato y con el aviso de que se quitó. El
 * cursor vuelve al título de la lista.
 */
export function TusAparatos({ aparatos }: { aparatos: AparatoDeAvisos[] }) {
  const [quitando, setQuitando] = useState<string | null>(null)
  // El que se está quitando, para el `alTerminar`: el estado de la pintada del toque no lo tiene todavía.
  const quitandoAhora = useRef<string | null>(null)
  const quitados = useQuitados()
  const [quitado, setQuitado] = useState<string | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const quitar = useAccion<null>(
    async (_, datos) => {
      const r = await quitarAparatoDeAvisosPorId(String(datos.get('id') ?? ''))
      return r.ok ? { ok: true, datos: null } : r
    },
    () => {
      const id = quitandoAhora.current
      const fue = aparatos.find((ap) => ap.id === id)
      if (id) anotarQuitado(id)
      // Quitó este: como «Dejar de recibirlos», la banda de arriba no se los vuelve a ofrecer.
      if (fue?.este) anotarDescarte(true)
      setQuitando(null)
      setQuitado(`Se quitó ${fue?.aparato ?? 'el aparato'}${fue?.este ? ' (este celular)' : ''}: ya no le llegan tus avisos.`)
      titulo.current?.focus()
      // El bloque de activar vuelve a leer cómo está: «Este celular» sale de la
      // galleta, y sin ella no se sabría que el quitado era este.
      volverALeer()
    },
    { refrescar: false, siSeVa: null },
  )
  const quedan = aparatos.filter((ap) => !quitados.has(ap.id))

  return (
    <div id="tus-aparatos" className="scroll-mt-24 space-y-3" data-tus-aparatos>
      <h2 ref={titulo} tabIndex={-1} className="text-sm font-semibold text-texto outline-none">
        Dónde te llegan los avisos
      </h2>
      {quedan.length === 0 ? (
        <p className="text-xs text-texto-suave">Ya no te llegan a ningún aparato. Siguen en la campana.</p>
      ) : (
        <ul className="divide-y divide-borde rounded-xl border border-borde">
          {quedan.map((ap) => {
            const nombre = `${ap.aparato ?? 'Aparato sin nombre'}${ap.este ? ' (este celular)' : ''}, activado el ${fechaHora(ap.activado_en)}`
            return (
              <li key={ap.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2" data-aparato={ap.id} data-este={ap.este || undefined}>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm text-texto">
                    {ap.aparato ?? 'Aparato sin nombre'}
                    {ap.este && <span className="ml-2 text-xs font-medium text-acento">Este celular</span>}
                  </p>
                  <p className="text-xs text-texto-suave">
                    Activado el {fechaHora(ap.activado_en)}
                    {ap.ultimo_envio_en && ` · último aviso: ${fechaHora(ap.ultimo_envio_en)}`}
                  </p>
                  {ap.ultimo_error && <p className="text-xs text-peligro">El último no salió. {ap.ultimo_error}</p>}
                </div>
                <Boton
                  variante="fantasma"
                  tamano="sm"
                  cargando={quitar.enviando && quitando === ap.id}
                  disabled={quitar.enviando}
                  aria-label={`Quitar ${nombre}`}
                  onClick={() => {
                    setQuitado(null)
                    setQuitando(ap.id)
                    quitandoAhora.current = ap.id
                    const datos = new FormData()
                    datos.set('id', ap.id)
                    quitar.ejecutar(datos)
                  }}
                >
                  Quitar
                </Boton>
              </li>
            )
          })}
        </ul>
      )}
      {quitar.error && (
        <p role="alert" className="rounded-xl bg-peligro-suave p-3 text-xs text-peligro">
          {quitar.error}
        </p>
      )}
      <p role="status" className={quitado && !quitar.error ? 'text-xs text-exito' : 'sr-only'}>
        {quitar.error ? '' : quitado}
      </p>
    </div>
  )
}

// --------------------------------------------- el aviso de arriba, en la aplicación instalada
function descartar() {
  anotarDescarte(true)
  avisar()
}

/**
 * Arriba, en el celular y solo en la aplicación instalada que todavía no los
 * activó: es el momento en que la persona ya decidió tenerla, y en el iPhone es
 * el único lugar donde se pueden activar. La invitación se descarta una vez y no
 * vuelve en ese aparato; el bloque del menú «Más» sigue ahí. Cerrar el «Los
 * avisos te llegan a este celular» no es descartarla: quien los activó, salió y
 * volvió a entrar los tiene apagados, y antes nada se lo decía.
 */
export function AvisoActivarAvisos({ usuario }: { usuario: string }) {
  const a = useAvisosEnElCelular(usuario)
  const instalada = useSyncExternalStore(nada, enModoApp, () => false)
  const yaNo = useSyncExternalStore(suscribir, descartado, () => true)
  const visible = instalada && !yaNo && (a.fase === 'apagado' || a.activando || Boolean(a.error) || Boolean(a.listo))
  if (!visible) return null

  const texto =
    a.fase === 'activo'
      ? 'Los avisos te llegan a este celular.'
      : a.fase === 'bloqueado'
        ? MENSAJE_BLOQUEADO
        : 'Activa los avisos: te llegan aunque la aplicación esté cerrada.'
  const error = a.fase === 'bloqueado' && a.error === MENSAJE_BLOQUEADO ? null : a.error
  return (
    <div className="border-b border-borde bg-acento-suave px-4 py-1 lg:hidden print:hidden" data-aviso-activar-avisos>
      <div className="flex items-center gap-3">
        <p role="status" className="min-w-0 flex-1 text-xs text-texto">
          {texto}
        </p>
        {a.fase === 'apagado' && (
          <Boton tamano="sm" onClick={a.activar} cargando={a.activando} disabled={a.enviando}>
            <BellRing aria-hidden className="size-3.5" />
            Activar
          </Boton>
        )}
        <button
          type="button"
          onClick={a.fase === 'activo' ? a.olvidarLoDicho : descartar}
          aria-label={a.fase === 'activo' ? 'Cerrar este aviso' : 'No mostrar más este aviso'}
          className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-base)] text-texto-suave hover:bg-superficie"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {error && (
        <p role="alert" className="mb-2 text-xs text-peligro">
          {error}
        </p>
      )}
      {a.fase === 'bloqueado' && (
        <div className="mb-2">
          <ComoDesbloquear />
        </div>
      )}
    </div>
  )
}

// --------------------------------------------- tocar el aviso con la aplicación abierta
type MensajeDelTrabajador = {
  tipo?: string
  id?: string
  usuario?: string
  ruta?: string | null
  origen?: string | null
}

/**
 * Con la aplicación abierta, tocar el aviso en el celular no recarga la
 * pantalla: el trabajador le pide a esta pestaña que lo abra, y se abre como
 * desde la campana, que no se lleva lo que se está escribiendo ni pisa lo que
 * está entrando (`anotarQuePidioIr`, `navegarSiEsDeLaPestana`). Se marca leído
 * y se va a su pantalla aunque marcarlo falle: lo pedido es abrirlo. El aviso de
 * otra cuenta lleva a la lista. Si la pestaña no contesta (fuera del sistema),
 * el trabajador la lleva él.
 */
export function AbrirAvisoDelCelular({ usuario }: { usuario: string }) {
  const router = useRouter()
  const alRecibir = useEffectEvent(async (evento: MessageEvent<MensajeDelTrabajador>) => {
    const m = evento.data
    if (m?.tipo !== 'metal-work:abrir-aviso' || typeof m.id !== 'string') return
    evento.ports[0]?.postMessage('abierto')
    // Con una ventana abierta no se va a ningún lado: `partida()` la tomaría
    // por la del envío y la ida se llevaría lo escrito. El aviso queda en la
    // campana. Con la pestaña de otra cuenta tampoco: está la traba encima.
    if (hayVentanaAbierta() || laPestanaEsDeOtraCuenta()) return
    anotarQuePidioIr()
    const desde = partida()
    if (m.usuario !== usuario) {
      navegarSiEsDeLaPestana(router, '/avisos', desde)
      return
    }
    // El enlace que salió al celular puede ser de antes de que se corrigiera su código: vale el de la base.
    let destino = destinoAviso(m.ruta ?? null, m.origen ?? null)
    try {
      const leido = await marcarAvisoLeido(m.id, laCompilacionDeLaPestana())
      if (leido.ok) destino = leido.datos?.destino ?? destino
      // Desde otro despliegue no se pinta leído aquí: el aviso recién llegado no
      // está en el número pintado, y restarlo dejaría la campana con uno menos.
      if (leido.ok && leido.datos?.otroDespliegue) anotarQueHuboUnDespliegue()
    } catch (e) {
      // Desde una pestaña de antes del último despliegue la anota como vieja y
      // lo dice arriba (aquí no hay aviso propio); lo demás no detiene la ida.
      esDeLaVersionAnterior(e, { sinAvisoPropio: true })
    }
    const aDonde = destino ?? '/avisos'
    buscarLaFilaDelAviso(aDonde)
    navegarSiEsDeLaPestana(router, aDonde, desde)
  })
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const oir = (evento: MessageEvent<MensajeDelTrabajador>) => void alRecibir(evento)
    navigator.serviceWorker.addEventListener('message', oir)
    return () => navigator.serviceWorker.removeEventListener('message', oir)
  }, [])
  return null
}
