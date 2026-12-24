import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

import { TituloConAyuda } from '@/components/estructura/titulo-con-ayuda'

export function EncabezadoPagina({
  titulo,
  descripcion,
  ayuda,
  rotuloDeAyuda,
  migas,
  acciones,
  estado,
  imagen,
}: {
  titulo: ReactNode
  /** Lo que cambia y hay que ver de un vistazo: la fecha, el área, un total. */
  descripcion?: ReactNode
  /**
   * Para qué sirve la pantalla: queda detrás del botón «i». No es la `ayuda`
   * de `Campo`, que se ve siempre bajo el campo.
   */
  ayuda?: ReactNode
  /**
   * Cómo se anuncia la «i» cuando el título no es un texto (la OT lleva su
   * número y sus insignias) o la ayuda explica otra cosa que la pantalla.
   */
  rotuloDeAyuda?: string
  migas?: { titulo: string; ruta?: string }[]
  acciones?: ReactNode
  /**
   * Lo que dice cómo va lo que se envió con un botón de `acciones` (que sigue
   * en camino, que entró, por qué no): en su propio renglón, debajo. Junto al
   * botón lo corría de lugar y, si no cabía, bajaba las acciones a otra fila:
   * quien volvía a tocar donde estaba no lo encontraba (diseño H3 de la
   * trigesimoquinta pasada).
   */
  estado?: ReactNode
  /** La imagen de lo que es la pantalla, a la izquierda del título (el diseño de un código interno). */
  imagen?: ReactNode
}) {
  // Unas migas sin ningún enlace no llevan a ninguna parte y casi siempre
  // repiten el título de abajo («Requerimientos» sobre «Requerimientos»): son
  // un renglón más antes del trabajo. Se muestran cuando dejan volver a algo.
  const conMigas = migas?.some((miga) => miga.ruta) ?? false
  const texto = descripcion && <p className="mt-1 text-sm text-texto-suave">{descripcion}</p>
  const h1 = <h1 className="text-xl font-semibold tracking-tight text-texto sm:text-2xl">{titulo}</h1>
  // La descripción se corta a un ancho que se lee de un tirón: a todo lo
  // ancho de un monitor, un renglón medía 180 caracteres y al volver
  // al comienzo del siguiente se perdía la línea.
  const textos = (
    <div className="min-w-0 max-w-3xl">
      {ayuda ? (
        <TituloConAyuda ayuda={ayuda} nombre={typeof titulo === 'string' ? titulo : undefined} rotulo={rotuloDeAyuda} descripcion={texto}>
          {h1}
        </TituloConAyuda>
      ) : (
        <>
          {h1}
          {texto}
        </>
      )}
    </div>
  )

  return (
    <div className="mb-6">
      {conMigas && migas && (
        // Con el dedo el enlace mide 44 px de alto y los márgenes se lo descuentan:
        // el texto y el título quedan donde estaban.
        <nav
          aria-label="Ruta de navegación"
          className="-mt-3.5 -mb-1.5 flex flex-wrap items-center gap-1 text-xs text-texto-suave sm:mt-0 sm:mb-2 sm:pointer-coarse:-mt-3.5 sm:pointer-coarse:-mb-1.5"
        >
          {migas.map((miga, i) => (
            <span key={`${miga.titulo}-${i}`} className="flex items-center gap-1">
              {i > 0 && <ChevronRight aria-hidden className="size-3 text-texto-tenue" />}
              {miga.ruta ? (
                <Link href={miga.ruta} className="inline-flex min-h-11 items-center hover:text-texto hover:underline sm:min-h-0 sm:pointer-coarse:min-h-11">
                  {miga.titulo}
                </Link>
              ) : (
                // Solo la última es la pantalla actual; una miga sin enlace en
                // medio («Recursos Humanos») es el nombre del área y va suave.
                <span className={i === migas.length - 1 ? 'text-texto' : undefined}>{miga.titulo}</span>
              )}
            </span>
          ))}
        </nav>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        {imagen ? (
          <div className="flex min-w-0 items-start gap-3">
            {imagen}
            {textos}
          </div>
        ) : (
          textos
        )}
        {/* Sin `shrink-0`: cuando las acciones bajan a su propia línea y no caben
            —tres botones en el teléfono—, se acomodan en dos filas en vez de
            empujar la pantalla de costado. */}
        {acciones && <div className="flex min-w-0 flex-wrap items-center gap-2">{acciones}</div>}
      </div>
      {/* Sin margen mientras no dice nada: las regiones van montadas y vacías, fuera de la vista. */}
      {estado && (
        <div data-estado-del-encabezado className="flex flex-col gap-1 text-pretty has-[>:not(.sr-only)]:mt-2 sm:items-end sm:text-right">
          {estado}
        </div>
      )}
    </div>
  )
}
