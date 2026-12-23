'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Minus, Plus, RotateCw, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { cajaDelDibujo, DibujoDelDxf } from '@/components/archivos/dibujo-dxf'
import { HojasPdf, usePdf } from '@/components/archivos/hojas-pdf'
import { Lienzo, PASO_DE_AUMENTO } from '@/components/archivos/lienzo'
import { NoSeAbre, traerArchivo, type Leido } from '@/components/archivos/traer-archivo'
import { guardarEnElEquipo } from '@/lib/descarga'
import { enlaceParaAparte, esEnlaceDeArchivo, prometeDescargar, seVeEnElVisor, tituloDelEnlace } from '@/lib/dominio/archivos'
import type { DibujoDxf } from '@/lib/dominio/dxf'
import { cantidad } from '@/lib/format'
import { cn } from '@/lib/utils'

type Enlace = { url: string; titulo: string; detalle: string | null; ancla: HTMLAnchorElement }
type Abierto = { enlaces: Enlace[]; indice: number }

/** Lo que se lee del enlace: su nombre puesto a propósito, el de su foto o lo que dice. */
function leerEnlace(a: HTMLAnchorElement): Enlace {
  return {
    url: a.href,
    titulo: a.dataset.visorNombre ?? tituloDelEnlace(a.querySelector('img')?.alt || loQueDice(a)),
    detalle: a.dataset.visorDetalle ?? null,
    ancla: a,
  }
}

const loQueDice = (a: HTMLAnchorElement) => a.getAttribute('aria-label') ?? a.innerText

function loAbreElVisor(a: HTMLAnchorElement): boolean {
  if (a.hasAttribute('data-visor')) return true
  if (a.dataset.visorArchivo && !seVeEnElVisor(a.dataset.visorArchivo)) return false
  if (a.hasAttribute('data-abrir-aparte') || a.hasAttribute('download') || a.target !== '_blank') return false
  return esEnlaceDeArchivo(a.href, location.href) && !prometeDescargar(loQueDice(a))
}

/**
 * El visor de archivos del sistema: un PDF, una foto o un DXF se ve encima de
 * la pantalla y al cerrarlo la persona sigue donde estaba.
 *
 * Antes cada archivo abría otra pestaña —unos setenta enlaces en todo el
 * sistema—: en el teléfono se perdía la lista, y un DXF ni siquiera se podía
 * ver. Va una vez, en el marco de la aplicación, y escucha los enlaces que ya
 * abrían otra pestaña y llevan a un archivo (`esEnlaceDeArchivo`): siguen
 * siendo enlaces, así que Ctrl y clic, el clic del medio o «abrir en otra
 * pestaña» hacen lo de siempre.
 *
 * Lo que un enlace puede decirle:
 * · `data-visor`: ábrelo aunque no tenga `target="_blank"` (el DXF, que bajaba);
 * · `data-visor-nombre` y `data-visor-detalle`: qué es, si el texto no lo dice;
 * · `data-visor-archivo`: el nombre del archivo, donde puede ser un Excel o un
 *   Word: esos bajan, y la dirección de la ruta propia no lo dice;
 * · `data-abrir-aparte`: déjalo abrir otra pestaña.
 * El que dice «Descargar…» no pasa por aquí: baja, como promete.
 * Y `data-visor-grupo="…"` en la caja que los junta: se pasa de uno a otro sin
 * cerrar, y su texto se lee arriba.
 */
export function VisorDeArchivos() {
  // Cambió la dirección (Atrás, una pestaña, una ida del sistema): el archivo
  // era de la otra pantalla. Montado de nuevo, y no solo sin pintar: al volver
  // por el menú se abría otra vez, sin que nadie lo tocara.
  return <DeEstaPantalla key={`${usePathname()}?${useSearchParams()}`} />
}

function DeEstaPantalla() {
  const [abierto, setAbierto] = useState<Abierto | null>(null)

  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]')
      if (!(a instanceof HTMLAnchorElement) || !loAbreElVisor(a)) return
      e.preventDefault()
      const caja = a.closest<HTMLElement>('[data-visor-grupo]')
      const suyos = caja ? [...caja.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((x) => x === a || loAbreElVisor(x)) : [a]
      // La misma foto puede estar dos veces: en la ficha del teléfono y en la tabla del monitor.
      const enlaces: Enlace[] = []
      for (const x of suyos) {
        if (x !== a && (x.href === a.href || enlaces.some((y) => y.url === x.href))) continue
        const leido = leerEnlace(x)
        enlaces.push({ ...leido, detalle: leido.detalle ?? (caja?.dataset.visorGrupo || null) })
      }
      setAbierto({ enlaces, indice: enlaces.findIndex((x) => x.ancla === a) })
    }
    document.addEventListener('click', alTocar)
    return () => document.removeEventListener('click', alTocar)
  }, [])

  if (!abierto) return null
  return <Visor enlaces={abierto.enlaces} indice={abierto.indice} alCambiar={(indice) => setAbierto({ ...abierto, indice })} alCerrar={() => setAbierto(null)} />
}

type Carga = { de: string; leido: Leido } | { de: string; error: string }

/** Trae el archivo elegido. Los ya vistos quedan a mano mientras el visor siga abierto. */
function useArchivo(enlace: Enlace) {
  const vistos = useRef(new Map<string, Leido>())
  const [carga, setCarga] = useState<Carga | null>(null)
  const [intento, setIntento] = useState(0)
  const { url, titulo } = enlace

  useEffect(() => {
    const corte = new AbortController()
    async function abrir() {
      try {
        const leido = vistos.current.get(url) ?? (await traerArchivo(url, titulo, corte.signal))
        if (corte.signal.aborted) return
        vistos.current.set(url, leido)
        setCarga({ de: url, leido })
      } catch (e) {
        if (!corte.signal.aborted) setCarga({ de: url, error: e instanceof NoSeAbre ? e.message : 'No se pudo abrir el archivo.' })
      }
    }
    void abrir()
    return () => corte.abort()
  }, [url, titulo, intento])

  const actual = carga?.de === url ? carga : null
  return {
    leido: actual && 'leido' in actual ? actual.leido : null,
    error: actual && 'error' in actual ? actual.error : null,
    reintentar: () => {
      setCarga(null)
      setIntento((n) => n + 1)
    },
  }
}

const AUMENTO_MINIMO = 0.5
const AUMENTO_MAXIMO = 12

function Visor({ enlaces, indice, alCambiar, alCerrar }: { enlaces: Enlace[]; indice: number; alCambiar: (i: number) => void; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const enlace = enlaces[indice]
  const { leido, error, reintentar } = useArchivo(enlace)
  const seVe = leido !== null && leido.clase !== 'otro'
  // El aumento y el giro son de cada archivo: el siguiente se abre entero y derecho.
  const [vista, setVista] = useState({ de: enlace.url, aumento: 1, giro: 0 })
  const { aumento, giro } = vista.de === enlace.url ? vista : { aumento: 1, giro: 0 }
  const [hoja, setHoja] = useState({ de: enlace.url, n: 1, total: 0 })
  const cambiar = (nuevo: Partial<{ aumento: number; giro: number }>) => {
    if (seVe) setVista({ de: enlace.url, aumento, giro, ...nuevo })
  }
  const aumentar = (a: number) => cambiar({ aumento: Math.abs(a - 1) < 0.02 ? 1 : Math.min(AUMENTO_MAXIMO, Math.max(AUMENTO_MINIMO, a)) })
  const varios = enlaces.length > 1
  // Los mandos están desde que se abre, apagados mientras no hay qué mover: si
  // salían con el archivo, «Siguiente» se corría bajo el dedo en cada uno.
  const conMandos = varios || (!error && leido?.clase !== 'otro')
  // Lo que aquí dio error (no existe, sin permiso, sin red), aparte es una página de error.
  const loMuestraElNavegador = !error && (leido ? leido.clase === 'pdf' || leido.clase === 'imagen' : !enlace.url.includes('/planos/dxf/'))

  // Un `<dialog>` modal: el navegador lo pone encima de todo —también de la
  // `Ventana` abierta—, deja inerte lo de detrás, y el «atrás» de Android lo
  // cierra en vez de salir de la pantalla.
  const alSalir = useRef(enlace.ancla)
  useEffect(() => {
    alSalir.current = enlace.ancla
  }, [enlace])
  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    const rodado = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (!d.open) d.showModal()
    // El navegador lo ponía en el primer botón, «Abrir aparte»: un Enter abría otra pestaña.
    d.focus()
    return () => {
      document.body.style.overflow = rodado
      if (d.open) d.close()
      // Al que se estaba viendo, que puede no ser el que se tocó.
      if (alSalir.current.isConnected) alSalir.current.focus()
    }
  }, [])

  // El cursor va al archivo en cuanto se ve, para recorrerlo con el teclado, si
  // no está ya en un mando: quien pasa de uno a otro sigue en «Siguiente».
  useEffect(() => {
    const con = document.activeElement
    if (!seVe || (con && con !== document.body && con !== dialogo.current)) return
    dialogo.current?.querySelector<HTMLElement>('[data-lienzo]')?.focus({ preventScroll: true })
  }, [seVe, enlace.url])

  const ir = (paso: number) => {
    const otro = indice + paso
    if (otro >= 0 && otro < enlaces.length) alCambiar(otro)
  }

  function teclear(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      alCerrar()
    } else if (e.key === '+' || e.key === '=') aumentar(aumento * PASO_DE_AUMENTO)
    else if (e.key === '-') aumentar(aumento / PASO_DE_AUMENTO)
    else if (e.key === '0') aumentar(1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // Con el archivo acercado, la flecha lo recorre; entero, pasa al otro.
      const lienzo = dialogo.current?.querySelector('[data-lienzo]')
      if (lienzo && lienzo.scrollWidth > lienzo.clientWidth + 1) return
      e.preventDefault()
      ir(e.key === 'ArrowLeft' ? -1 : 1)
    }
  }

  // En la ventana del navegador y antes que nadie, no en el `<dialog>`: si el
  // botón tocado se va o se apaga, el cursor cae a la página, y ese Escape lo
  // tomaba la `Ventana` de detrás. Con otro diálogo encima (la traba de la
  // cuenta) el cursor está en él y la tecla es suya.
  useEffect(() => {
    const alTeclado = (e: KeyboardEvent) => {
      const con = document.activeElement
      if (con && con !== document.body && !dialogo.current?.contains(con)) return
      teclear(e)
    }
    window.addEventListener('keydown', alTeclado, true)
    return () => window.removeEventListener('keydown', alTeclado, true)
  })

  const cual = varios ? `${indice + 1} de ${enlaces.length}` : null
  const pagina = leido?.clase === 'pdf' && hoja.de === enlace.url && hoja.total > 1 ? `Pág. ${hoja.n} de ${hoja.total}` : null

  return (
    <dialog
      ref={dialogo}
      tabIndex={-1}
      aria-label={enlace.titulo}
      data-visor-de-archivos=""
      onCancel={(e) => {
        e.preventDefault()
        alCerrar()
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-superficie p-0 text-texto outline-none"
    >
      <header className="flex items-center gap-2 border-b border-borde px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1" role="status">
          <h2 className="line-clamp-2 text-sm font-semibold wrap-anywhere text-texto sm:text-base">{enlace.titulo}</h2>
          {(cual || pagina || enlace.detalle) && (
            <p className="tabular line-clamp-2 text-xs wrap-anywhere text-texto-suave">
              {cual}
              {/* Cambia al deslizar: se lee, y no se anuncia en cada hoja. */}
              {pagina && (
                <span aria-live="off" data-visor-hoja="">
                  {cual && ' · '}
                  {pagina}
                </span>
              )}
              {(cual || pagina) && enlace.detalle && ' · '}
              {enlace.detalle}
            </p>
          )}
        </div>
        {leido && (
          <Mando rotulo="Descargar" onClick={() => guardarEnElEquipo(leido.archivo)} data-visor-descargar="">
            <Download aria-hidden className="size-5" />
          </Mando>
        )}
        {/* El DXF el navegador no lo muestra: aparte sería bajarlo y dejar una pestaña en blanco. */}
        {loMuestraElNavegador && (
          <a
            href={enlaceParaAparte(leido?.url ?? enlace.url)}
            target="_blank"
            rel="noreferrer"
            data-abrir-aparte=""
            aria-label="Abrir aparte (en otra pestaña)"
            title="Abrir aparte, para imprimirlo o tenerlo al lado"
            className={MANDO}
          >
            <ExternalLink aria-hidden className="size-5" />
            <span className="hidden md:inline">Abrir aparte</span>
          </a>
        )}
        <button type="button" onClick={alCerrar} className={MANDO} data-visor-cerrar="">
          <X aria-hidden className="size-5" />
          <span className="sr-only md:not-sr-only">Cerrar</span>
        </button>
      </header>

      {error ? (
        <NoSeTrajo aviso={error} alReintentar={reintentar} />
      ) : !leido ? (
        <p role="status" className="grid flex-1 place-items-center bg-superficie-2 p-6 text-sm text-texto-suave">
          Trayendo el archivo…
        </p>
      ) : leido.clase === 'pdf' ? (
        <PdfEnElLienzo key={enlace.url} leido={leido} titulo={enlace.titulo} aumento={aumento} giro={giro} alAumentar={aumentar} alVerHoja={(n, total) => setHoja({ de: enlace.url, n, total })} />
      ) : leido.clase === 'imagen' ? (
        <FotoEnElLienzo key={enlace.url} leido={leido} titulo={enlace.titulo} aumento={aumento} giro={giro} alAumentar={aumentar} />
      ) : leido.dibujo ? (
        <DxfEnElLienzo key={enlace.url} dibujo={leido.dibujo} titulo={enlace.titulo} aumento={aumento} giro={giro} alAumentar={aumentar} />
      ) : (
        <NoSeVeAqui aviso={leido.aviso} archivo={leido.archivo} />
      )}

      {conMandos && (
        <footer className="flex items-center justify-between gap-1 border-t border-borde px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:justify-center sm:gap-2">
          {varios && (
            <Mando rotulo="Anterior" onClick={() => ir(-1)} aria-disabled={indice === 0} data-visor-anterior="">
              <ChevronLeft aria-hidden className="size-5" />
            </Mando>
          )}
          <div className="mx-auto flex items-center gap-1 sm:mx-4">
            <button type="button" aria-label="Alejar" onClick={() => aumentar(aumento / PASO_DE_AUMENTO)} aria-disabled={!seVe || aumento <= AUMENTO_MINIMO} className={MANDO} data-visor-alejar="">
              <Minus aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => aumentar(1)}
              aria-label={`Aumento ${Math.round(aumento * 100)} %. Ver entero`}
              title="Ver entero"
              aria-disabled={!seVe}
              className={cn(MANDO, 'tabular min-w-16')}
              data-visor-aumento=""
            >
              {Math.round(aumento * 100)} %
            </button>
            <button type="button" aria-label="Acercar" onClick={() => aumentar(aumento * PASO_DE_AUMENTO)} aria-disabled={!seVe || aumento >= AUMENTO_MAXIMO} className={MANDO} data-visor-acercar="">
              <Plus aria-hidden className="size-5" />
            </button>
            <button type="button" aria-label="Girar" title="Girar" onClick={() => cambiar({ giro: (giro + 90) % 360 })} aria-disabled={!seVe} className={MANDO} data-visor-girar="">
              <RotateCw aria-hidden className="size-5" />
            </button>
          </div>
          {varios && (
            <Mando rotulo="Siguiente" onClick={() => ir(1)} aria-disabled={indice === enlaces.length - 1} alFinal data-visor-siguiente="">
              <ChevronRight aria-hidden className="size-5" />
            </Mando>
          )}
        </footer>
      )}
    </dialog>
  )
}

// `aria-disabled` y no `disabled`: el que se apaga al llegar al último conserva el cursor.
const MANDO =
  'inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-base)] px-2 text-sm font-medium text-texto hover:bg-superficie-2 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent'

function Mando({ rotulo, alFinal, children, ...props }: { rotulo: string; alFinal?: boolean } & React.ComponentProps<'button'>) {
  return (
    <button type="button" {...props} className={MANDO}>
      {!alFinal && children}
      <span className="sr-only md:not-sr-only">{rotulo}</span>
      {alFinal && children}
    </button>
  )
}

function NoSeTrajo({ aviso, alReintentar }: { aviso: string; alReintentar: () => void }) {
  return (
    <div className="grid flex-1 place-items-center bg-superficie-2 p-6">
      <div className="max-w-md space-y-3 text-center">
        <p role="alert" className="text-sm text-texto">
          {aviso}
        </p>
        <button
          type="button"
          onClick={(e) => {
            // Este botón se va con el aviso, y con él el cursor.
            e.currentTarget.closest('dialog')?.focus()
            alReintentar()
          }}
          className={cn(MANDO, 'border border-borde-fuerte px-4')}
        >
          Volver a intentar
        </button>
      </div>
    </div>
  )
}

function NoSeVeAqui({ aviso, archivo }: { aviso?: string; archivo: File }) {
  return (
    <div className="grid flex-1 place-items-center bg-superficie-2 p-6">
      <div className="max-w-md space-y-3 text-center">
        <p role="status" className="text-sm text-texto">
          {aviso ?? 'Este tipo de archivo no se puede ver aquí.'} Descárgalo para abrirlo en su programa.
        </p>
        <button type="button" onClick={() => guardarEnElEquipo(archivo)} className={cn(MANDO, 'border border-borde-fuerte px-4')}>
          <Download aria-hidden className="size-4" />
          Descargar
        </button>
      </div>
    </div>
  )
}

type EnElLienzo = { titulo: string; aumento: number; giro: number; alAumentar: (a: number) => void }

/** El lado más grande que cabe entero en el sitio, sin pasar de `tope`. */
function queQuepa(sitio: { ancho: number; alto: number }, ancho: number, alto: number, margen: number, tope = Infinity) {
  const escala = Math.min((sitio.ancho - margen) / ancho, (sitio.alto - margen) / alto, tope)
  return { ancho: ancho * escala, alto: alto * escala }
}

type DelPdf = EnElLienzo & { leido: Leido; alVerHoja: (n: number, total: number) => void }

function PdfEnElLienzo(props: DelPdf) {
  const [intento, setIntento] = useState(0)
  return <UnIntentoDePdf key={intento} {...props} alReintentar={() => setIntento((n) => n + 1)} />
}

function UnIntentoDePdf({ leido, titulo, aumento, giro, alAumentar, alVerHoja, alReintentar }: DelPdf & { alReintentar: () => void }) {
  const pdf = usePdf(leido.archivo)
  const [faltaAlgo, setFaltaAlgo] = useState(false)
  if (pdf && 'error' in pdf && pdf.error === 'sin-lector') return <NoSeTrajo aviso="No se pudo bajar lo que hace falta para mostrar el PDF. Revisa la conexión y vuelve a intentar." alReintentar={alReintentar} />
  if (pdf && 'error' in pdf) return <NoSeVeAqui aviso={pdf.error === 'con-clave' ? 'Este PDF pide una clave para abrirse.' : 'No se pudo mostrar este PDF.'} archivo={leido.archivo} />
  return (
    <>
      {faltaAlgo && (
        <p role="alert" className="border-b border-borde bg-aviso-suave px-3 py-2 text-center text-sm text-texto sm:px-4" data-visor-falta-algo="">
          Aquí puede faltar algo de este PDF: una parte no se pudo dibujar. Ábrelo aparte para verlo completo.
        </p>
      )}
      <Lienzo aumento={aumento} alAumentar={alAumentar} etiqueta={`Hojas de ${titulo}`}>
        {(sitio) => {
          if (!pdf) return <p role="status" className="p-6 text-sm text-texto-suave">Preparando el PDF…</p>
          const primera = pdf.hojas[0]
          const proporcion = giro % 180 === 0 ? primera.ancho / primera.alto : primera.alto / primera.ancho
          // A todo lo ancho en el teléfono; en el monitor, una hoja que se lea sin
          // tapar la mesa entera, y la apaisada del plano, completa.
          const margen = sitio.ancho < 640 ? 16 : 32
          const ancho = Math.min(sitio.ancho - margen, Math.max(960, (sitio.alto - margen) * proporcion))
          return <HojasPdf documento={pdf.documento} hojas={pdf.hojas} ancho={ancho * aumento} giro={giro} alVerHoja={(n) => alVerHoja(n, pdf.hojas.length)} alFaltarAlgo={() => setFaltaAlgo(true)} />
        }}
      </Lienzo>
    </>
  )
}

function FotoEnElLienzo({ leido, titulo, aumento, giro, alAumentar }: EnElLienzo & { leido: Leido }) {
  const [url, setUrl] = useState<string | null>(null)
  const [natural, setNatural] = useState<{ ancho: number; alto: number } | null>(null)
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    const nueva = URL.createObjectURL(leido.archivo)
    const cuadro = requestAnimationFrame(() => setUrl(nueva))
    return () => {
      cancelAnimationFrame(cuadro)
      URL.revokeObjectURL(nueva)
    }
  }, [leido.archivo])
  if (fallo) return <NoSeVeAqui aviso="Este navegador no muestra esta foto." archivo={leido.archivo} />
  const echada = giro % 180 !== 0
  return (
    <Lienzo aumento={aumento} alAumentar={alAumentar} ruedaAumenta etiqueta={titulo}>
      {(sitio) => {
        const n = natural ?? { ancho: 1, alto: 1 }
        const caja = queQuepa(sitio, echada ? n.alto : n.ancho, echada ? n.ancho : n.alto, 0, 2)
        const [ancho, alto] = [caja.ancho * aumento, caja.alto * aumento]
        return (
          <div className={cn('relative', !natural && 'invisible')} style={{ width: ancho, height: alto }}>
            {url && (
              // eslint-disable-next-line @next/next/no-img-element -- ya está en memoria: es el archivo que se acaba de traer
              <img
                src={url}
                alt={titulo}
                draggable={false}
                onLoad={(e) => setNatural({ ancho: e.currentTarget.naturalWidth, alto: e.currentTarget.naturalHeight })}
                onError={() => setFallo(true)}
                className="absolute top-1/2 left-1/2 max-w-none"
                style={{ width: echada ? alto : ancho, height: echada ? ancho : alto, transform: `translate(-50%, -50%) rotate(${giro}deg)` }}
              />
            )}
          </div>
        )
      }}
    </Lienzo>
  )
}

const NOMBRE_DE_LO_QUE_FALTA: Record<string, string> = { HATCH: 'rellenos', MLEADER: 'flechas con texto', MULTILEADER: 'flechas con texto', IMAGE: 'imágenes', MALLA: 'mallas', '3DSOLID': 'sólidos', REGION: 'regiones', WIPEOUT: 'tapados', TEXTO: 'textos' }

function DxfEnElLienzo({ dibujo, titulo, aumento, giro, alAumentar }: EnElLienzo & { dibujo: DibujoDxf }) {
  const caja = useMemo(() => cajaDelDibujo(dibujo), [dibujo])
  const echado = giro % 180 !== 0
  const { ancho, alto, unidad } = dibujo.medida
  return (
    <>
      <Lienzo aumento={aumento} alAumentar={alAumentar} ruedaAumenta etiqueta={titulo} className="bg-superficie">
        {(sitio) => {
          const cabe = queQuepa(sitio, echado ? caja.alto : caja.ancho, echado ? caja.ancho : caja.alto, 0)
          const [w, h] = [cabe.ancho * aumento, cabe.alto * aumento]
          return (
            <div className="relative" style={{ width: w, height: h }}>
              <DibujoDelDxf
                dibujo={dibujo}
                titulo={titulo}
                className="absolute top-1/2 left-1/2 max-w-none"
                style={{ width: echado ? h : w, height: echado ? w : h, transform: `translate(-50%, -50%) rotate(${giro}deg)` }}
              />
            </div>
          )
        }}
      </Lienzo>
      <p className="border-t border-borde px-3 py-2 text-center text-xs text-texto-suave sm:px-4" data-visor-medida="">
        <span className="tabular font-medium text-texto">
          {cantidad(Math.round(ancho * 100) / 100)} × {cantidad(Math.round(alto * 100) / 100)}
          {unidad ? ` ${unidad}` : ''}
        </span>{' '}
        de punta a punta{unidad ? '' : ', en la unidad del dibujo'}.
        {dibujo.sinDibujar.length > 0 && ` No se dibujan aquí: ${dibujo.sinDibujar.map((s) => `${NOMBRE_DE_LO_QUE_FALTA[s.tipo] ?? s.tipo} (${s.cuantos})`).join(', ')}.`} Para cortar vale el archivo descargado.
      </p>
    </>
  )
}
