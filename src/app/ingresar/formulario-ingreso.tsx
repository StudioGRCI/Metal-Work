'use client'

import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { createClient } from '@/lib/supabase/client'

/**
 * A dónde mandar al usuario después de entrar.
 *
 * `redirigir` viene de la dirección, así que lo elige quien arma el enlace. Sin
 * mirarlo, un `?redirigir=https://otro-sitio` mandaría a la gente fuera del
 * sistema justo después de escribir su contraseña, con la confianza de venir de
 * la pantalla de la empresa.
 *
 * Se arma con la casa y la ruta ya resuelta, no con el texto que llegó: la ruta
 * de `/.//otro-sitio` es `//otro-sitio`, que el navegador volvía a leer como otro
 * sitio (auditoría del 2026-12-23). Lleva al inicio lo que no es una pantalla: una
 * ruta con `//` delante, un `blob:` de la casa, `/auth/…` y el ingreso mismo, que
 * con `?motivo=` diría algo falso de la cuenta.
 */
function destinoSeguro(ruta: string): string {
  const casa = window.location.origin
  try {
    const { origin, pathname, search, hash } = new URL(ruta, casa)
    if (origin === casa && /^\/(?!\/|auth\/|ingresar)/.test(pathname)) return casa + pathname + search + hash
  } catch {
    // Lo que no es una dirección lleva al inicio.
  }
  return `${casa}/`
}

export function FormularioIngreso({ redirigir }: { redirigir: string }) {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const [verClave, setVerClave] = useState(false)
  const [sigueAqui, setSigueAqui] = useState(false)

  // El número sobre el ícono es de la cuenta que salió: en un celular compartido
  // se quedaba el suyo. Al entrar lo vuelve a poner la campana (`campana.tsx`).
  useEffect(() => {
    const aparato = navigator as Navigator & { clearAppBadge?: () => Promise<void> }
    aparato.clearAppBadge?.().catch(() => {})
  }, [])

  async function ingresar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    setCargando(true)

    const supabase = createClient()
    const { error: fallo } = await supabase.auth.signInWithPassword({
      email: correo.trim(),
      password: clave,
    })

    if (fallo) {
      // El mensaje de Supabase llega en inglés; se traduce lo que el usuario puede corregir.
      setError(
        fallo.message === 'Invalid login credentials'
          ? 'Correo o contraseña incorrectos.'
          : fallo.message === 'Email not confirmed'
            ? 'La cuenta aún no ha sido confirmada.'
            : 'No se pudo iniciar sesión. Inténtalo nuevamente.',
      )
      setCargando(false)
      return
    }

    // Navegación completa a propósito, no `router.replace()`.
    //
    // Antes había un `router.replace()` seguido de `router.refresh()`, y el
    // refresh cancelaba la navegación que el replace acababa de empezar: en la
    // red se veían dos peticiones al destino abortadas y el usuario se quedaba
    // en esta pantalla con el botón girando para siempre. No fallaba siempre
    // —depende de cuál de las dos gane la carrera— y por eso se veía como
    // «a veces no entra». La sesión sí quedaba iniciada: reintentar funcionaba,
    // lo que hacía pensar que era la clave mal escrita.
    //
    // Una navegación del navegador entero no compite con nada: descarta la
    // caché de rutas de Next y hace que el proxy vuelva a leer la cookie recién
    // escrita, que es lo que el refresh intentaba conseguir. Cuesta una carga
    // completa, una sola vez al entrar.
    window.location.assign(destinoSeguro(redirigir))
    // Un archivo que se baja no cambia de pantalla: quien pidió un Excel o un PDF
    // sin sesión se quedaba aquí, ya adentro y con el botón girando para siempre.
    // El navegador no avisa si lo que abre es un archivo, así que se dice lo que
    // vale también para una pantalla o un archivo que tardan.
    setTimeout(() => setSigueAqui(true), 4000)
  }

  if (sigueAqui) {
    return (
      // La marca esconde en la página lo que es solo para quien todavía no ingresa.
      <div className="space-y-4" data-ya-ingreso>
        <AvisoEnfocado>
          Ya ingresaste. Se está abriendo lo que pediste; si es un archivo, espera a que se descargue.
        </AvisoEnfocado>
        {/* Como al ingresar: el navegador entero, para que el servidor lea la sesión nueva. */}
        <Boton type="button" className="w-full justify-center" onClick={() => window.location.assign('/')}>
          Ir al inicio
        </Boton>
      </div>
    )
  }

  return (
    <form onSubmit={ingresar} className="space-y-4">
      <Campo etiqueta="Correo electrónico" htmlFor="correo" requerido>
        <Entrada
          id="correo"
          type="email"
          autoComplete="username"
          required
          autoFocus
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          placeholder="usuario@empresa.com.pe"
        />
      </Campo>

      <Campo etiqueta="Contraseña" htmlFor="clave" requerido>
        {/* El ojo evita el ida y vuelta de escribir a ciegas una contraseña larga. */}
        <div className="relative">
          <Entrada
            id="clave"
            type={verClave ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setVerClave((v) => !v)}
            aria-label={verClave ? 'Ocultar la contraseña' : 'Ver la contraseña'}
            aria-pressed={verClave}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[var(--radius-base)] text-texto-tenue hover:text-texto aria-pressed:bg-acento-suave aria-pressed:text-acento"
          >
            {verClave ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Campo>

      {error && (
        <p
          role="alert"
          className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro"
        >
          {error}
        </p>
      )}

      <Boton type="submit" cargando={cargando} className="w-full justify-center">
        Ingresar
      </Boton>
    </form>
  )
}
