import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'

import { LogoMetalWork } from '@/components/marca/logo-metal-work'

import { FormularioIngreso } from './formulario-ingreso'

export const metadata: Metadata = { title: 'Ingresar' }

export default async function PaginaIngreso({ searchParams }: PageProps<'/ingresar'>) {
  const params = await searchParams
  const redirigir = typeof params.redirigir === 'string' ? params.redirigir : '/'
  const motivo = typeof params.motivo === 'string' ? params.motivo : null

  const AVISOS: Record<string, string> = {
    'sin-perfil':
      'Tu cuenta existe pero todavía no tiene un perfil en el sistema. Pídele al administrador que te dé de alta y vuelve a entrar.',
    inactivo:
      'Tu cuenta está dada de baja. Si crees que es un error, comunícate con el administrador. Si ya te reactivaron, vuelve a entrar.',
  }
  const aviso = motivo ? AVISOS[motivo] : null

  return (
    <main className="relative min-h-dvh">
      {/* El taller de fondo. `priority` porque es lo primero que se ve. */}
      <Image
        src="/marca/taller.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover object-center"
      />
      {/* Velo oscuro: sin él, ni el texto blanco ni la tarjeta se leen sobre la foto. */}
      <div
        aria-hidden
        className="absolute inset-0 bg-black/55 lg:bg-gradient-to-r lg:from-black/80 lg:via-black/55 lg:to-black/25"
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col justify-center gap-10 px-5 py-12 lg:flex-row lg:items-center lg:gap-16 lg:px-8">
        {/* La marca identifica el sistema; los trabajadores solo necesitan ver el ingreso. */}
        <section className="lg:flex-1">
          {/* Sobre la foto va la versión de fondos oscuros, sin placa: el
              recuadro blanco recortaba el logotipo del resto de la pantalla. */}
          <LogoMetalWork
            variante="claro"
            className="mx-auto h-12 w-auto drop-shadow-lg lg:mx-0 lg:h-16"
          />
        </section>

        {/* Ingreso */}
        <section className="w-full lg:w-[26rem] lg:shrink-0">
          <div className="group/tarjeta rounded-[calc(var(--radius-base)*2)] bg-superficie p-6 shadow-2xl shadow-black/30 sm:p-7">
            <h2 className="text-base font-semibold text-texto">Ingresar al sistema</h2>
            <p className="mt-1 text-xs text-texto-suave group-has-data-ya-ingreso/tarjeta:hidden">
              Usa el correo que te dio administración.
            </p>

            {aviso && (
              <div
                role="status"
                className="mt-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-xs text-aviso"
              >
                {aviso}
              </div>
            )}

            <div className="mt-5">
              <FormularioIngreso redirigir={redirigir} />
            </div>
            <p className="mt-3 text-center text-xs group-has-data-ya-ingreso/tarjeta:hidden">
              <Link href="/restablecer-clave" className="text-acento underline underline-offset-2">
                Restablecer contraseña
              </Link>
            </p>

            {motivo && (
              // Formulario y no enlace: /auth/salir solo acepta POST —un cierre
              // de sesión por GET lo dispara cualquier página de fuera con una
              // etiqueta de imagen— y con un enlace esta cuenta encerrada
              // recibía 405 del único botón que se le ofrece.
              <form action="/auth/salir" method="post" className="mt-4 text-center text-xs">
                <button type="submit" className="text-acento underline underline-offset-2">
                  Cerrar sesión y entrar con otra cuenta
                </button>
              </form>
            )}

            <p className="mt-5 border-t border-borde pt-4 text-center text-xs text-texto-tenue group-has-data-ya-ingreso/tarjeta:hidden">
              ¿Problemas para ingresar? Comunícate con el administrador del sistema.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
