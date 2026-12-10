'use client'

import { FileSpreadsheet, FileText, Share2 } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'

import { Boton } from '@/components/ui/boton'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { cn } from '@/lib/utils'

import { useCuantosSinGuardar } from './lista-ajustable'

const RUTA = '/almacen/inventario'
/**
 * Lo preparado para compartir vale medio minuto: el segundo toque que pide
 * Safari llega enseguida, y después se vuelve a pedir con el saldo de ese
 * momento (otra pestaña pudo guardar un ajuste).
 */
const VALE_POR_MS = 30_000

type Estado =
  | { tipo: 'nada' }
  | { tipo: 'preparando'; que: 'pdf' | 'excel' | 'compartir' }
  /** El PDF ya bajó pero el navegador no dejó abrir el menú (pasó mucho desde el toque). */
  | { tipo: 'listo'; archivo: File; en: number }
  | { tipo: 'error'; texto: string }
  /** Salió, pero hay algo que decir: lo escrito sin guardar no fue, o el menú no abrió y se bajó. */
  | { tipo: 'aviso'; texto: string }
const NADA: Estado = { tipo: 'nada' }

/**
 * Si este navegador comparte archivos. Antes de saberlo (el servidor y la
 * primera pintada) el botón ya está, para que al hidratar no aparezca y corra
 * los otros bajo el dedo (auditoría de diseño, P2); si resulta que no, se va.
 */
type Comparte = 'no-se-sabe' | 'si' | 'no'
function comparteArchivos(): Comparte {
  try {
    return typeof navigator.canShare === 'function' &&
      typeof navigator.share === 'function' &&
      navigator.canShare({ files: [new File(['%PDF'], 'prueba.pdf', { type: 'application/pdf' })] })
      ? 'si'
      : 'no'
  } catch {
    return 'no'
  }
}
const nadaQueOir = () => () => {}

/** El nombre que el servidor le puso al archivo, de su `Content-Disposition`. */
function nombreDe(respuesta: Response, porOmision: string) {
  const crudo = respuesta.headers.get('content-disposition') ?? ''
  return /filename="([^"]+)"/.exec(crudo)?.[1] ?? porOmision
}

const TIPOS = {
  pdf: { ruta: 'pdf', tipo: 'application/pdf', nombre: 'el PDF', archivo: 'MW-Inventario.pdf' },
  excel: { ruta: 'excel', tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre: 'el Excel', archivo: 'MW-Inventario.xlsx' },
} as const

/**
 * Pide el archivo y mira que sea él: sin sesión o sin permiso la ruta lleva a
 * otra pantalla y llegaría su HTML; un `<a download>` lo guardaba como archivo
 * sin decir nada (auditoría de funcionamiento, P2). Devuelve el archivo o por
 * qué no se pudo.
 */
async function pedir(direccion: string, cual: keyof typeof TIPOS): Promise<File | string> {
  const t = TIPOS[cual]
  try {
    const respuesta = await fetch(`${RUTA}/${t.ruta}?${direccion}`, { credentials: 'same-origin', cache: 'no-store' })
    if (respuesta.status === 404) return `No se pudo preparar ${t.nombre}: esa familia ya no está en el inventario. Vuelve a cargar la pantalla.`
    if (!respuesta.ok || !(respuesta.headers.get('content-type') ?? '').startsWith(t.tipo)) {
      return respuesta.redirected
        ? `No se pudo preparar ${t.nombre}: la sesión venció o cambió. Vuelve a cargar la pantalla.`
        : `No se pudo preparar ${t.nombre}. Vuelve a intentar en un momento.`
    }
    return new File([await respuesta.blob()], nombreDe(respuesta, t.archivo), { type: t.tipo })
  } catch {
    return `No se pudo preparar ${t.nombre}: revisa la conexión y vuelve a intentar.`
  }
}

/** Lo guarda con un enlace del mismo origen con `download`: no abre otra ventana ni sale de la lista. */
function guardarEnElEquipo(archivo: File) {
  const url = URL.createObjectURL(archivo)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo.name
  enlace.hidden = true
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), VALE_POR_MS)
}

/**
 * Compartir lo que se ve de una familia (entrega 3 del plan del 2026-12-09):
 * «Compartir» abre el menú del teléfono (WhatsApp, correo) con el PDF adjunto;
 * «PDF» y «Excel» lo bajan. Sale lo guardado, sin precios, con el mismo filtro
 * que la lista. Lo que pasa lo dice `EstadoDeCompartir`, en su renglón bajo la
 * cabecera: junto a los botones, el aviso los corría de sitio.
 *
 * «Compartir» va solo en las pantallas táctiles: en el monitor, «PDF» lo baja
 * y se adjunta desde el correo o WhatsApp Web.
 *
 * `version` es la dirección y la huella de la lista: cuando se guarda un
 * ajuste cambia, y lo preparado antes deja de valer (auditoría de
 * funcionamiento, P0). Quien lo usa le pone también `key={version}`.
 */
export function CompartirInventario({
  direccion,
  version,
  familia,
  vacio,
  clave,
  ids,
}: {
  direccion: string
  version: string
  familia: string
  vacio: boolean
  /** La de la lista ajustable, para saber si hay cambios sin guardar. */
  clave: string
  /** Los materiales que salen en el documento: lo escrito en otro no cuenta. */
  ids: string[]
}) {
  const comparte = useSyncExternalStore<Comparte>(nadaQueOir, comparteArchivos, () => 'no-se-sabe')
  const [estado, setEstado] = useEstadoCompartido<Estado>(`compartir-inventario:${version}`, NADA)
  const sinGuardar = useCuantosSinGuardar(clave, ids)
  // Varios toques en el mismo instante: un solo pedido.
  const ocupado = useRef(false)
  // Al guardar un ajuste la lista cambia y este componente se va (`key`): lo que
  // se pidió antes y llega después tiene el saldo viejo, y no se baja ni se comparte.
  const vigente = useRef(true)
  useEffect(() => {
    vigente.current = true
    return () => {
      vigente.current = false
    }
  }, [])
  /**
   * Lo que se dice al terminar: si había cambios escritos y sin guardar, que no
   * fueron. Se dice después del toque y no antes, fijo arriba de la lista: al
   * aparecer con el primer «+», la corría bajo el dedo (diseño, segunda vuelta).
   */
  const alTerminar = () =>
    setEstado(
      sinGuardar > 0
        ? { tipo: 'aviso', texto: `Salió lo guardado: ${sinGuardar === 1 ? 'el cambio que no guardaste no fue' : `los ${sinGuardar} cambios que no guardaste no fueron`}.` }
        : NADA,
    )

  async function abrirElMenu(archivo: File) {
    try {
      await navigator.share({ files: [archivo], title: `Inventario · ${familia}` })
      alTerminar()
    } catch (e) {
      const nombre = e instanceof DOMException ? e.name : ''
      // Cerró el menú sin elegir: no es un error.
      if (nombre === 'AbortError') setEstado(NADA)
      // Safari y algunos Android piden que el menú se abra con el toque mismo, y
      // preparar el PDF tomó un momento: queda listo y el toque siguiente lo abre.
      else if (nombre === 'NotAllowedError') setEstado({ tipo: 'listo', archivo, en: Date.now() })
      else {
        // Si el menú no abre por otra causa, el PDF se baja igual.
        guardarEnElEquipo(archivo)
        setEstado({ tipo: 'aviso', texto: 'No se pudo abrir el menú para compartir: el PDF se bajó a tu equipo, envíalo desde tus archivos.' })
      }
    }
  }

  async function compartir() {
    if (ocupado.current) return
    ocupado.current = true
    try {
      if (estado.tipo === 'listo' && Date.now() - estado.en < VALE_POR_MS) return await abrirElMenu(estado.archivo)
      setEstado({ tipo: 'preparando', que: 'compartir' })
      const archivo = await pedir(direccion, 'pdf')
      if (!vigente.current) return
      if (typeof archivo === 'string') return setEstado({ tipo: 'error', texto: archivo })
      await abrirElMenu(archivo)
    } finally {
      ocupado.current = false
    }
  }

  async function bajar(cual: 'pdf' | 'excel') {
    if (ocupado.current) return
    ocupado.current = true
    try {
      setEstado({ tipo: 'preparando', que: cual })
      const archivo = await pedir(direccion, cual)
      if (!vigente.current) return
      if (typeof archivo === 'string') return setEstado({ tipo: 'error', texto: archivo })
      guardarEnElEquipo(archivo)
      alTerminar()
    } finally {
      ocupado.current = false
    }
  }

  const preparando = estado.tipo === 'preparando' ? estado.que : null
  const listo = estado.tipo === 'listo'
  const apagado = (cual: 'pdf' | 'excel' | 'compartir') => vacio || (preparando !== null && preparando !== cual)
  return (
    // `contents`: sus botones entran al renglón de la cabecera, junto a «Clasificar».
    <div className="contents" data-compartir-inventario="">
      {comparte !== 'no' && (
        <Boton
          type="button"
          variante={listo ? 'primario' : 'contorno'}
          tamano="sm"
          className="hidden pointer-coarse:inline-flex"
          cargando={preparando === 'compartir'}
          disabled={apagado('compartir')}
          onClick={compartir}
          aria-label={`Compartir el PDF de ${familia}`}
          data-compartir=""
        >
          {/* El giro toma el lugar del ícono, y lo listo se dice con el color y el renglón de abajo: el botón no cambia de ancho. */}
          {preparando !== 'compartir' && <Share2 className="size-4" aria-hidden="true" />}
          Compartir
        </Boton>
      )}
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        cargando={preparando === 'pdf'}
        disabled={apagado('pdf')}
        onClick={() => bajar('pdf')}
        aria-label={`Bajar el PDF de ${familia}`}
        data-bajar-pdf=""
      >
        {preparando !== 'pdf' && <FileText className="size-4" aria-hidden="true" />}
        PDF
      </Boton>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        cargando={preparando === 'excel'}
        disabled={apagado('excel')}
        onClick={() => bajar('excel')}
        aria-label={`Bajar el Excel de ${familia}`}
        data-bajar-excel=""
      >
        {preparando !== 'excel' && <FileSpreadsheet className="size-4" aria-hidden="true" />}
        Excel
      </Boton>
    </div>
  )
}

/**
 * El renglón de lo que pasa al compartir o bajar, entre la cabecera y la
 * lista: siempre montado y vacío hasta que hace falta, para que se anuncie.
 * Solo dice algo después de un toque: nada de lo que se escribe en la lista lo
 * hace aparecer.
 */
export function EstadoDeCompartir({ version }: { version: string }) {
  const [estado] = useEstadoCompartido<Estado>(`compartir-inventario:${version}`, NADA)
  const texto =
    estado.tipo === 'preparando'
      ? estado.que === 'excel'
        ? 'Preparando el Excel…'
        : 'Preparando el PDF…'
      : estado.tipo === 'listo'
        ? 'El PDF está listo: toca «Compartir» otra vez para elegir a quién enviarlo.'
        : estado.tipo === 'error' || estado.tipo === 'aviso'
          ? estado.texto
          : ''
  return (
    <p
      role="status"
      data-estado-compartir=""
      className={cn(
        texto ? 'border-b border-borde px-4 py-2 text-xs' : 'sr-only',
        estado.tipo === 'error' ? 'text-peligro' : estado.tipo === 'aviso' ? 'bg-aviso-suave text-texto' : 'text-texto-suave',
      )}
    >
      {texto}
    </p>
  )
}
