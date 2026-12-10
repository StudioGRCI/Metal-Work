'use client'

import { BellRing, Send, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { guardarAparatoDeAvisos, probarAvisoEnElCelular, quitarAparatoDeAvisos } from '@/app/(app)/acciones-avisos'
import { Boton } from '@/components/ui/boton'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { ResultadoAccion } from '@/lib/acciones'
import {
  CLAVE_PUBLICA_AVISOS,
  GALLETA_DEL_APARATO,
  claveEnBytes,
  leerLaGalleta,
  nombreDelAparato,
  valorDeLaGalleta,
} from '@/lib/dominio/avisos-celular'
import { anotarQueHuboUnDespliegue, laCompilacionDeLaPestana, useAccion } from '@/lib/envio'

/**
 * Los avisos en el celular (migración 20261209100000): activarlos en este
 * aparato, probarlos y dejar de recibirlos.
 *
 * Lo que el aparato puede y lo que ya tiene activado se lee del navegador, una
 * vez por carga y después de cada cambio, y se comparte entre el bloque del
 * menú «Más», el de la página de avisos y el aviso de arriba
 * (`useSyncExternalStore`, como `instalar-app.tsx`).
 *
 *   - sin-soporte: el navegador no recibe avisos (uno muy viejo, o en modo
 *     incógnito).
 *   - iphone-sin-instalar: Safari del iPhone solo los recibe en la aplicación
 *     instalada (iOS 16.4 o más nuevo). Se dice cómo instalarla.
 *   - bloqueado: la persona dijo que no, y el navegador ya no vuelve a
 *     preguntar. Se dice dónde se cambia.
 *   - apagado: se puede activar con un toque.
 *   - activo: este aparato recibe los avisos de esta cuenta.
 *
 * Activado por otra cuenta en el mismo celular (sin haber salido), aquí sale
 * «apagado»: la galleta dice de quién es, y activarlo lo pasa a esta.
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
  avisar()
}

const enModoApp = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const puedeRecibir = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window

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

function mismaClave(clave: ArrayBuffer | null | undefined) {
  if (!clave) return false
  const nuestra = claveEnBytes(CLAVE_PUBLICA_AVISOS)
  const suya = new Uint8Array(clave)
  return suya.length === nuestra.length && suya.every((b, i) => b === nuestra[i])
}

async function leerFase(usuario: string): Promise<Fase> {
  if (!puedeRecibir()) return esIphone() && !enModoApp() ? 'iphone-sin-instalar' : 'sin-soporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (Notification.permission !== 'granted') return 'apagado'
  const registro = await navigator.serviceWorker.getRegistration('/')
  const actual = await registro?.pushManager.getSubscription()
  const anotado = galleta()
  if (!actual || anotado?.usuario !== usuario) return 'apagado'
  if (anotado.endpoint !== actual.endpoint) {
    // El navegador renovó la dirección del aparato: se anota la nueva, sin
    // preguntar nada, porque la persona ya los había activado.
    const datos = actual.toJSON()
    const r = await guardarAparatoDeAvisos({
      endpoint: actual.endpoint,
      p256dh: datos.keys?.p256dh ?? '',
      auth: datos.keys?.auth ?? '',
      aparato: nombreDelAparato(navigator.userAgent, enModoApp()),
    }).catch(() => null)
    if (!r?.ok) return 'apagado'
    escribirGalleta(usuario, actual.endpoint)
  }
  return 'activo'
}

/** Lee la fase una vez por carga y por cuenta; los cambios la ponen al día ellos mismos. */
function useFase(usuario: string) {
  useEffect(() => {
    if (deQuien === usuario) return
    deQuien = usuario
    leerFase(usuario).then(ponerFase, () => ponerFase('apagado'))
  }, [usuario])
  return useSyncExternalStore(suscribir, () => fase, () => null)
}

// El permiso se pide en el mismo toque: Safari del iPhone no lo pide si antes hubo un `await`.
let permisoPedido: Promise<NotificationPermission> = Promise.resolve('default')

const MENSAJE_BLOQUEADO = 'Los avisos quedaron bloqueados en este celular. Abajo dice cómo activarlos.'

function useAvisosEnElCelular(usuario: string) {
  const fase = useFase(usuario)
  const [listo, setListo] = useState<string | null>(null)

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
    const datos = suscripcion.toJSON()
    const r = await guardarAparatoDeAvisos({
      endpoint: suscripcion.endpoint,
      p256dh: datos.keys?.p256dh ?? '',
      auth: datos.keys?.auth ?? '',
      aparato: nombreDelAparato(navigator.userAgent, enModoApp()),
    })
    if (!r.ok) return r
    escribirGalleta(usuario, suscripcion.endpoint)
    ponerFase('activo')
    return { ok: true }
  }, () => setListo('Listo: los avisos te llegarán a este celular. Toca «Enviarme uno de prueba» para comprobarlo.'), { refrescar: false, siSeVa: null })

  const apagar = useAccion(async (): Promise<ResultadoAccion> => {
    const registro = await navigator.serviceWorker.getRegistration('/')
    const actual = await registro?.pushManager.getSubscription()
    const endpoint = actual?.endpoint ?? galleta()?.endpoint
    if (endpoint) {
      const r = await quitarAparatoDeAvisos(endpoint)
      if (!r.ok) return r
    }
    await actual?.unsubscribe().catch(() => false)
    borrarGalleta()
    ponerFase('apagado')
    return { ok: true }
  }, () => setListo('Ya no te llegarán avisos a este celular. Siguen en la campana.'), { refrescar: false, siSeVa: null })

  const probar = useAccion(async (): Promise<ResultadoAccion> => {
    const r = await probarAvisoEnElCelular(laCompilacionDeLaPestana())
    if (!r.ok) return r
    if (r.datos?.otroDespliegue) anotarQueHuboUnDespliegue()
    return { ok: true }
  }, () => setListo('Te mandamos «Aviso de prueba». Si en un minuto no aparece, revisa que el celular no esté en No molestar.'), { refrescar: false, siSeVa: null })

  return {
    fase,
    listo,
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
    activando: activar.enviando,
    apagando: apagar.enviando,
    probando: probar.enviando,
  }
}

/** Dónde se cambia el permiso, según el aparato. */
function ComoDesbloquear() {
  const iphone = useSyncExternalStore(suscribir, esIphone, () => false)
  return (
    <p className="text-xs text-texto-suave">
      {iphone
        ? 'Para activarlos: en el iPhone, Ajustes › Notificaciones › Metal Work › Permitir notificaciones.'
        : 'Para activarlos: mantén presionado el ícono de Metal Work › Información de la aplicación › Notificaciones. En el navegador, toca el candado junto a la dirección › Notificaciones › Permitir.'}
    </p>
  )
}

/**
 * El bloque para activar, probar o apagar los avisos en este celular: al final
 * del menú «Más» y arriba de la página de avisos.
 */
export function AvisosEnElCelular({ usuario, titulo = false, enTarjeta }: { usuario: string; titulo?: boolean; enTarjeta?: string }) {
  const a = useAvisosEnElCelular(usuario)
  // Mientras se lee lo que el aparato tiene, nada: ni una tarjeta vacía.
  if (a.fase === null) return null
  if (enTarjeta) {
    return (
      <Tarjeta className={enTarjeta}>
        <TarjetaCuerpo>
          <BloqueDelCelular a={a} titulo={titulo} />
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }
  return <BloqueDelCelular a={a} titulo={titulo} />
}

function BloqueDelCelular({ a, titulo }: { a: ReturnType<typeof useAvisosEnElCelular>; titulo: boolean }) {
  return (
    <div className="space-y-2" data-avisos-celular={a.fase}>
      {titulo && <p className="text-sm font-semibold text-texto">Avisos en el celular</p>}

      {a.fase === 'sin-soporte' && (
        <p className="text-xs text-texto-suave">
          Este navegador no recibe avisos. En el celular, abre el sistema en Chrome o instálalo como aplicación.
        </p>
      )}

      {a.fase === 'iphone-sin-instalar' && (
        <p className="text-xs text-texto-suave">
          En el iPhone los avisos llegan solo a la aplicación instalada: primero agrégala a inicio y ábrela desde su ícono.
        </p>
      )}

      {a.fase === 'bloqueado' && (
        <>
          <p className="text-xs text-texto">Los avisos están bloqueados para Metal Work en este celular.</p>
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
          <p className="text-xs text-texto">Los avisos te llegan a este celular.</p>
          <div className="flex flex-wrap gap-2">
            <Boton variante="contorno" tamano="sm" onClick={a.probar} cargando={a.probando} disabled={a.enviando}>
              <Send aria-hidden className="size-3.5" />
              Enviarme uno de prueba
            </Boton>
            <Boton variante="fantasma" tamano="sm" onClick={a.apagar} cargando={a.apagando} disabled={a.enviando}>
              Dejar de recibirlos
            </Boton>
          </div>
        </>
      )}

      {a.error && (
        <p role="alert" className="rounded-xl bg-peligro-suave p-3 text-xs text-peligro">
          {a.error}
        </p>
      )}
      <p role="status" className={a.listo && !a.error ? 'text-xs text-exito' : 'sr-only'}>
        {a.error ? '' : a.listo}
      </p>
    </div>
  )
}

// --------------------------------------------- el aviso de arriba, en la aplicación instalada
const CLAVE_DESCARTE = 'metalwork:avisos-celular-descartado'
function descartado() {
  try {
    return localStorage.getItem(CLAVE_DESCARTE) === '1'
  } catch {
    return false
  }
}
function descartar() {
  try {
    localStorage.setItem(CLAVE_DESCARTE, '1')
  } catch {
    // Sin memoria en este navegador: el aviso vuelve a salir, y ya.
  }
  avisar()
}
const nada = () => () => {}

/**
 * Arriba, en el celular y solo en la aplicación instalada que todavía no los
 * activó: es el momento en que la persona ya decidió tenerla, y en el iPhone es
 * el único lugar donde se pueden activar. Se descarta una vez y no vuelve en
 * ese aparato; el bloque del menú «Más» sigue ahí.
 */
export function AvisoActivarAvisos({ usuario }: { usuario: string }) {
  const a = useAvisosEnElCelular(usuario)
  const instalada = useSyncExternalStore(nada, enModoApp, () => false)
  const yaNo = useSyncExternalStore(suscribir, descartado, () => true)
  const visible = instalada && !yaNo && (a.fase === 'apagado' || a.activando || Boolean(a.error) || Boolean(a.listo))
  if (!visible) return null

  return (
    <div className="border-b border-borde bg-acento-suave px-4 py-2.5 lg:hidden print:hidden" data-aviso-activar-avisos>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-xs text-texto">
          {a.fase === 'activo' ? 'Los avisos te llegan a este celular.' : 'Activa los avisos: te llegan aunque la aplicación esté cerrada.'}
        </p>
        {a.fase === 'apagado' && (
          <Boton tamano="sm" onClick={a.activar} cargando={a.activando} disabled={a.enviando}>
            <BellRing aria-hidden className="size-3.5" />
            Activar
          </Boton>
        )}
        <button
          type="button"
          onClick={descartar}
          aria-label="No mostrar más este aviso"
          className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-base)] text-texto-suave hover:bg-superficie"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {a.error && (
        <p role="alert" className="mt-2 text-xs text-peligro">
          {a.error}
        </p>
      )}
      {a.fase === 'bloqueado' && <ComoDesbloquear />}
    </div>
  )
}
