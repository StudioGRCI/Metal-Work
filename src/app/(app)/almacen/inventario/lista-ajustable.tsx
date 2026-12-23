'use client'

import { Minus, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'

import { AbiertosDelMaterial } from '@/components/compras/abiertos-del-material'
import { AvisosSinRespuesta, useEnDuda } from '@/components/ui/aviso-sin-respuesta'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Ventana } from '@/components/ui/ventana'
import { yaEntroLaPrimeraVez } from '@/lib/acciones'
import { TOPE_DE_UN_GUARDADO, redondearCantidad } from '@/lib/dominio/almacen'
import { useEnvio } from '@/lib/envio'
import { cantidad } from '@/lib/format'
import { cn } from '@/lib/utils'

import { clasificarMaterial, guardarAjustes } from './acciones'
import { FotoDelMaterial, type FotoDeLaFila } from './foto-del-material'

/** Lo que la lista necesita de cada material: la pantalla ya lo filtró y lo ordenó. */
export type FilaDelInventario = {
  id: string
  codigo: string
  descripcion: string
  unidad: string
  /** Nadie confirmó todavía en qué se cuenta. */
  unidadPorConfirmar: boolean
  subfamiliaId: string | null
  subfamilia: string | null
  existencia: number
  libre: number
  separado: number
  /** Los códigos internos a los que ya es algo, para avisar si se baja de ahí. */
  codigos: string[]
  stockMinimo: number | null
  enCamino: number
  enCaminoOcs: string | null
  /** Su foto vigente, o null si no tiene. */
  foto: FotoDeLaFila | null
  /** «ACEROS SAC · OC-0001-MW», o null si no se sabe a quién se le compra. */
  proveedor: string | null
  /** En la búsqueda de todas las familias: el enlace a la suya, donde se ajusta. */
  ir?: { href: string; texto: string }
}

/**
 * Un material que Almacén tocó: lo escrito y cómo estaba el material cuando
 * empezó a editarlo. El saldo de esa foto es el «saldo visto» que va a la base:
 * si la pantalla se repinta con otro saldo (otra pestaña guardó, se volvió a la
 * pestaña), la base lo rechaza en vez de aceptar el nuevo sin que nadie lo vea.
 * Vive aparte de la lista a la vista: buscar o filtrar no se lleva lo escrito
 * (auditoría de la entrega 2, 2026-12-10).
 */
type Editado = { texto: string; m: FilaDelInventario }

/*
 * Lo escrito se guarda en la pestaña (`sessionStorage`), por cuenta y familia:
 * «Atrás» —también el gesto del teléfono— y volver con «Adelante» lo devuelven
 * con la barra que lo cuenta (segunda pasada de la auditoría). Se lee con
 * `useSyncExternalStore`: el servidor pinta sin nada y la pestaña, al hidratar,
 * pinta lo suyo, sin desajuste. Si la pestaña no deja guardar (modo privado
 * lleno), queda en la memoria mientras siga abierta.
 */
const enMemoria = new Map<string, string>()
const oyentes = new Set<() => void>()
function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}
function leerGuardado(clave: string): string {
  if (!enMemoria.has(clave)) {
    let valor = '{}'
    try {
      valor = window.sessionStorage.getItem(clave) ?? '{}'
    } catch {}
    enMemoria.set(clave, valor)
  }
  return enMemoria.get(clave) as string
}
function escribirGuardado(clave: string, editados: Record<string, Editado>) {
  const valor = Object.keys(editados).length ? JSON.stringify(editados) : '{}'
  enMemoria.set(clave, valor)
  try {
    if (valor === '{}') window.sessionStorage.removeItem(clave)
    else window.sessionStorage.setItem(clave, valor)
  } catch {}
  for (const oyente of oyentes) oyente()
}
/**
 * Cuántos cambios hay escritos y sin guardar entre `ids`, con la regla de la
 * barra: una cantidad que se lee y difiere del saldo. Lo que se comparte sale
 * de la base, y quien comparte con cambios a medio escribir lo tiene que saber
 * (entrega 3). «+» y «−» de vuelta al saldo dejan la entrada, y no es un cambio.
 */
export function useCuantosSinGuardar(clave: string, ids: string[]): number {
  const guardado = useSyncExternalStore(suscribir, () => leerGuardado(clave), () => '{}')
  return useMemo(() => {
    const deEstos = new Set(ids)
    return Object.values(aEditados(guardado)).filter((e) => {
      const n = leer(e.texto)
      return deEstos.has(e.m.id) && n !== null && n !== e.m.existencia
    }).length
  }, [guardado, ids])
}

function aEditados(valor: string): Record<string, Editado> {
  try {
    const crudo = JSON.parse(valor) as Record<string, Editado>
    return Object.fromEntries(
      Object.entries(crudo).filter(([, e]) => e && typeof e.texto === 'string' && e.m && typeof e.m.id === 'string' && typeof e.m.existencia === 'number'),
    )
  } catch {
    return {}
  }
}

const CLASES = [
  { valor: 'LLEGO', etiqueta: 'Llegó material', detalle: 'Entró algo que no pasó por una compra. Solo sube.' },
  { valor: 'CONSUMO', etiqueta: 'Se consumió', detalle: 'Se usó en el taller sin una salida registrada. Solo baja.' },
  { valor: 'CONTEO', etiqueta: 'Conteo', detalle: 'Contaste la familia y pones lo que hay.' },
  { valor: 'CORRECCION', etiqueta: 'Corrección', detalle: 'Se registró mal antes. Cuenta qué se corrige.' },
] as const

/** El texto escrito, como número de hasta tres decimales; `null` si no se lee. */
function leer(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (limpio === '' || !/^\d+(\.\d{0,3})?$/.test(limpio)) return null
  return Number(limpio)
}

const conSigno = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${cantidad(Math.abs(n))}`
const cambiosEnPalabras = (n: number) => (n === 1 ? '1 cambio' : `${n} cambios`)

/**
 * La lista de una familia con su cantidad. Con `ajusta`, cada fila lleva − y +
 * y la cantidad escrita a mano; los cambios se guardan juntos desde la barra de
 * abajo, con lo que pasó y una nota. Sin `ajusta` (Gerencia y quien consulta),
 * la misma lista sin mandos.
 */
export function ListaAjustable({
  clave,
  verTodos,
  materiales,
  ajusta,
  confirma,
  clasifica,
  subfamilias,
  vacio,
  fotos,
}: {
  /** Dónde se guarda lo escrito en la pestaña: la cuenta y la familia. */
  clave: string
  /** La lista de la familia sin filtros: donde se ve lo escrito que este filtro esconde. */
  verTodos?: string
  materiales: FilaDelInventario[]
  ajusta: boolean
  /** Quien cuenta en el kardex (`almacen.recibir`): el enlace para confirmar la unidad. */
  confirma: boolean
  /** Con el modo de clasificar: cada fila ofrece poner o cambiar su subfamilia. */
  clasifica: boolean
  /** Las de la familia elegida, para clasificar. */
  subfamilias: { id: string; nombre: string }[]
  vacio: { titulo: string; descripcion: string; accion?: React.ReactNode }
  /**
   * El cuadro de la foto al lado de cada material: `pone` si es Almacén
   * (`almacen.recibir`), con su cuenta para la carpeta de la subida. Sin
   * foto en la lista y sin poder poner, no se pinta el cuadro.
   */
  fotos: { pone: boolean; cuentaId: string }
}) {
  const router = useRouter()
  const conCuadro = fotos.pone || materiales.some((m) => m.foto)
  // Lo que se guardó de una foto, para el lector: una región para toda la lista.
  const [dichoDeFoto, setDichoDeFoto] = useState('')
  const { enDuda, anotar } = useEnDuda()
  const guardado = useSyncExternalStore(suscribir, () => leerGuardado(clave), () => '{}')
  const editados = useMemo(() => aEditados(guardado), [guardado])
  const setEditados = useCallback(
    (cambio: Record<string, Editado> | ((e: Record<string, Editado>) => Record<string, Editado>)) =>
      escribirGuardado(clave, typeof cambio === 'function' ? cambio(aEditados(leerGuardado(clave))) : cambio),
    [clave],
  )
  const [abierta, setAbierta] = useState(false)
  const [envio, setEnvio] = useState<{ lote: string; ids: Record<string, string>; firma: string } | null>(null)
  const [clase, setClase] = useState('')
  const [salida, setSalida] = useState<string | null>(null)
  const [descartando, setDescartando] = useState(false)

  const aLaVista = new Set(materiales.map((m) => m.id))
  const lista = Object.values(editados)
  const invalidos = lista.filter((e) => leer(e.texto) === null).map((e) => e.m.id)
  const cambios = lista.flatMap((e) => {
    const n = leer(e.texto)
    return n !== null && n !== e.m.existencia ? [{ material: e.m, cantidad: n }] : []
  })
  const fuera = cambios.filter((c) => !aLaVista.has(c.material.id)).length
  const firma = JSON.stringify(cambios.map((c) => [c.material.id, c.material.existencia, c.cantidad]))
  const hayAlgo = cambios.length > 0 || invalidos.length > 0
  const demasiados = cambios.length > TOPE_DE_UN_GUARDADO
  // Una fila a la vista cuyo saldo se movió mientras se editaba: así no se guarda.
  const movidos = materiales.filter((m) => editados[m.id] && editados[m.id].m.existencia !== m.existencia).length
  // «Llegó material» solo sube y «Se consumió» solo baja: con un guardado
  // mixto no se ofrecen, en vez de rechazarlo después de enviar.
  const sube = cambios.some((c) => c.cantidad > c.material.existencia)
  const baja = cambios.some((c) => c.cantidad < c.material.existencia)
  const noCabe = (valor: string) => (valor === 'LLEGO' && baja ? 'Hay cambios que bajan.' : valor === 'CONSUMO' && sube ? 'Hay cambios que suben.' : null)
  const claseElegida = clase && !noCabe(clase) ? clase : ''

  const { alEnviar, enviando, error, resultado } = useEnvio(
    guardarAjustes,
    () => {
      setEditados({})
      setEnvio(null)
      setClase('')
      setAbierta(false)
    },
    { corrige: true },
  )

  // Salir con cambios sin guardar: la pestaña avisa al cerrarse o recargarse, y
  // un enlace a otra pantalla se detiene y la barra pregunta. Buscar y filtrar
  // dentro de la familia no: lo escrito se queda y la barra lo sigue contando.
  useEffect(() => {
    if (!hayAlgo) return
    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    const alTocarEnlace = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const enlace = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!enlace || enlace.target === '_blank' || enlace.hasAttribute('download')) return
      const url = new URL(enlace.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const aqui = new URL(window.location.href)
      const mismaLista =
        url.pathname === aqui.pathname &&
        url.searchParams.get('familia') === aqui.searchParams.get('familia') &&
        url.searchParams.get('vista') !== 'cambios'
      if (mismaLista) return
      e.preventDefault()
      e.stopPropagation()
      setSalida(url.pathname + url.search + url.hash)
    }
    window.addEventListener('beforeunload', alSalir)
    document.addEventListener('click', alTocarEnlace, true)
    return () => {
      window.removeEventListener('beforeunload', alSalir)
      document.removeEventListener('click', alTocarEnlace, true)
    }
  }, [hayAlgo])

  function poner(m: FilaDelInventario, texto: string) {
    setSalida(null)
    setDescartando(false)
    setEditados((e) => ({ ...e, [m.id]: { texto, m: e[m.id]?.m ?? m } }))
  }
  function mover(m: FilaDelInventario, paso: number) {
    const e = editados[m.id]
    const desde = (e ? leer(e.texto) : null) ?? e?.m.existencia ?? m.existencia
    poner(m, String(Math.max(redondearCantidad(desde + paso), 0)))
  }
  function soltar(id: string) {
    setEditados((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)))
  }
  function cerrar() {
    // Si ya había entrado la primera vez, lo escrito ya está en el kardex: con
    // «Cancelar», la X o Escape.
    if (yaEntroLaPrimeraVez(error)) {
      setEditados({})
      setEnvio(null)
      setClase('')
    }
    setAbierta(false)
  }
  function descartar() {
    setEditados({})
    setSalida(null)
    setDescartando(false)
  }
  function abrir() {
    // El mismo guardado otra vez lleva los mismos ids: si el primero entró y no
    // llegó la respuesta, la base devuelve lo que ya quedó en vez de duplicar.
    if (!envio || envio.firma !== firma) {
      setEnvio({ lote: crypto.randomUUID(), ids: Object.fromEntries(cambios.map((c) => [c.material.id, crypto.randomUUID()])), firma })
    }
    setAbierta(true)
  }

  const avisos = cambios.flatMap(({ material: m, cantidad: n }) => [
    ...(m.enCamino > 0 && n > m.existencia
      ? [
          {
            id: `${m.id}-camino`,
            texto: `${m.descripcion}: tiene ${cantidad(m.enCamino)} ${m.unidad} por llegar${m.enCaminoOcs ? ` (${m.enCaminoOcs})` : ''}. Si es eso lo que llegó, no lo ajustes aquí: quítalo de este guardado y recíbelo en el kardex, en «Ingresos por validar», para que la compra se cierre.`,
          },
        ]
      : []),
    ...(m.separado > 0 && n < m.separado
      ? [
          {
            id: `${m.id}-separado`,
            texto: `${m.descripcion}: ${cantidad(m.separado)} ${m.unidad} ya están separados${m.codigos.length ? ` para ${m.codigos.join(', ')}` : ''} y quedarían ${cantidad(n)}.`,
          },
        ]
      : []),
  ])

  return (
    <div className="space-y-3">
      {/* Siempre montada: la que nace con su texto no se anuncia. */}
      <p role="status" className="sr-only" data-dicho-de-foto="">
        {dichoDeFoto}
      </p>
      <AvisosSinRespuesta enDuda={enDuda} enLaLista={(id) => materiales.some((m) => m.id === id)} />
      <Tabla apilada>
        <TablaCabecera>
          <tr>
            <TH>Material</TH>
            <TH className="text-right md:w-36">En almacén</TH>
            <TH className="hidden text-right md:table-cell md:w-28">Libre</TH>
            {ajusta && <TH className="md:w-72">Ajuste</TH>}
          </tr>
        </TablaCabecera>
        <tbody>
          {materiales.length === 0 ? (
            <SinDatos colSpan={ajusta ? 4 : 3} titulo={vacio.titulo} descripcion={vacio.descripcion} accion={vacio.accion} />
          ) : (
            materiales.map((m) => {
              const e = editados[m.id]
              const base = e?.m.existencia ?? m.existencia
              const nuevo = e ? leer(e.texto) : null
              const cambio = nuevo !== null && nuevo !== base ? nuevo - base : 0
              const invalido = e !== undefined && nuevo === null
              const movido = e !== undefined && m.existencia !== base
              return (
                <TR key={m.id} data-material={m.codigo} data-cambiado={cambio !== 0 ? '' : undefined} className={cn(cambio !== 0 && 'bg-acento-suave/40')}>
                  <TD className="align-top">
                    <div className="flex items-start gap-3">
                    {conCuadro && (
                      <FotoDelMaterial
                        material={m.id}
                        descripcion={m.descripcion}
                        codigo={m.codigo}
                        foto={m.foto}
                        pone={fotos.pone}
                        cuentaId={fotos.cuentaId}
                        alDecir={(texto, sinRespuesta = false) => {
                          setDichoDeFoto(sinRespuesta ? '' : texto)
                          anotar(m.id, sinRespuesta ? { texto, href: `/almacen/inventario?q=${encodeURIComponent(m.codigo)}` } : null)
                        }}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                    <p className="font-medium text-texto">{m.descripcion}</p>
                    <p className="text-xs text-texto-suave">
                      <span className="tabular">{m.codigo}</span>
                      {m.subfamilia ? ` · ${m.subfamilia}` : clasifica ? '' : ' · Sin subfamilia'}
                    </p>
                    {m.proveedor && (
                      <p className="mt-1 text-xs break-words text-texto-suave" data-proveedor="">
                        Proveedor: {m.proveedor}
                      </p>
                    )}
                    {m.unidadPorConfirmar && (
                      <p className="mt-1 text-xs text-texto-suave" data-unidad-por-confirmar="">
                        {m.unidad} por confirmar
                        {/* Aquí se cuenta en la unidad que figura; en el conteo del kardex, además, se confirma. */}
                        {confirma && (
                          <>
                            {' · '}
                            <Link href={`/almacen/kardex?contar=${m.id}`} aria-label={`Contar ${m.descripcion} para confirmar su unidad`}
                              className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline md:min-h-0">
                              contarlo y confirmarla
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                    {m.ir && (
                      <Link href={m.ir.href} className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-acento underline-offset-2 hover:underline md:min-h-0" data-ir-familia="">
                        {m.ir.texto}
                      </Link>
                    )}
                    {m.separado > 0 && (
                      <p className="mt-1 text-xs text-texto-suave">
                        <span className="tabular">{cantidad(m.separado)}</span> separado{m.codigos.length ? ` para ${m.codigos.join(', ')}` : ''}
                        <span className="md:hidden"> · libre <span className="tabular">{cantidad(m.libre)}</span></span>
                      </p>
                    )}
                    {clasifica && subfamilias.length > 0 && <Clasificar key={m.subfamiliaId ?? 'sin'} material={m} subfamilias={subfamilias} />}
                    </div>
                    </div>
                  </TD>
                  {/* Con mandos, en el teléfono el saldo es el del campo: la celda aparte duplicaba el número y alargaba cada ficha. */}
                  <TD data-rotulo="En almacén" className={cn('align-top md:text-right', ajusta && 'hidden md:table-cell')}>
                    <p className="tabular font-semibold text-texto" data-existencia={m.existencia}>
                      {cantidad(m.existencia)} <span className="font-normal text-texto-suave">{m.unidad}</span>
                    </p>
                    {/* En letra suave: casi media familia está bajo su mínimo, y un color en cada fila deja de avisar.
                        Lo que está bajo el mínimo tiene su filtro arriba. */}
                    {m.stockMinimo !== null && <p className="tabular text-xs text-texto-suave">mínimo {cantidad(m.stockMinimo)}</p>}
                  </TD>
                  <TD className="hidden text-right align-top md:table-cell">
                    <span className="tabular">{cantidad(m.libre)}</span>
                  </TD>
                  {ajusta && (
                    <TD data-rotulo="En almacén" className="align-top">
                      <div className="flex items-center gap-2">
                        <Boton type="button" variante="contorno" tamano="icono" aria-label={`Bajar 1 de ${m.descripcion}`}
                          onClick={() => mover(m, -1)} disabled={enviando || (nuevo ?? base) <= 0}>
                          <Minus aria-hidden className="size-4" />
                        </Boton>
                        <Entrada
                          aria-label={`Cantidad de ${m.descripcion}${m.unidad ? ` en ${m.unidad}` : ''}`}
                          aria-invalid={invalido || undefined}
                          inputMode="decimal"
                          className="w-28 text-right tabular"
                          value={e?.texto ?? String(m.existencia)}
                          onChange={(ev) => poner(m, ev.target.value)}
                          disabled={enviando}
                          data-cantidad=""
                        />
                        <Boton type="button" variante="contorno" tamano="icono" aria-label={`Subir 1 de ${m.descripcion}`}
                          onClick={() => mover(m, 1)} disabled={enviando}>
                          <Plus aria-hidden className="size-4" />
                        </Boton>
                        <span className="text-sm text-texto-suave md:hidden">{m.unidad}</span>
                      </div>
                      {m.stockMinimo !== null && <p className="tabular mt-1 text-xs text-texto-suave md:hidden">mínimo {cantidad(m.stockMinimo)}</p>}
                      {invalido ? (
                        <p className="mt-1 text-xs text-peligro">Escribe una cantidad de 0 en adelante, con hasta 3 decimales.</p>
                      ) : cambio !== 0 && !movido ? (
                        <p className="tabular mt-1 text-xs text-texto-suave" data-antes-ahora="">
                          antes {cantidad(base)} → ahora {cantidad(nuevo)}{' '}
                          <span className={cambio > 0 ? 'text-exito' : 'text-peligro'}>({conSigno(cambio)})</span>{' '}
                          <button type="button" className="ml-1 inline-flex min-h-11 items-center px-1 font-medium text-acento underline-offset-2 hover:underline md:min-h-0"
                            onClick={() => soltar(m.id)} disabled={enviando} aria-label={`Deshacer el cambio de ${m.descripcion}`}>
                            Deshacer
                          </button>
                        </p>
                      ) : null}
                      {movido && (
                        <div className="mt-1 space-y-1 text-xs text-peligro" data-saldo-movido="">
                          <p>Mientras editabas, el saldo pasó de {cantidad(base)} a {cantidad(m.existencia)}: así no se guarda.</p>
                          <Boton type="button" variante="contorno" tamano="sm" onClick={() => soltar(m.id)}>
                            Empezar de nuevo con {cantidad(m.existencia)}
                          </Boton>
                        </div>
                      )}
                    </TD>
                  )}
                </TR>
              )
            })
          )}
        </tbody>
      </Tabla>

      {ajusta && (hayAlgo || resultado?.ok) && (
        <div
          className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 mx-2 mb-2 rounded-[var(--radius-base)] border border-borde-fuerte bg-superficie p-3 shadow-lg lg:bottom-4"
          data-barra-de-cambios={hayAlgo ? '' : undefined}
        >
          {salida && (
            <div role="alert" className="mb-3 space-y-2 text-sm text-texto">
              <p>Tienes cambios sin guardar. Si sales ahora, se pierden.</p>
              <div className="flex flex-wrap gap-2">
                <Boton type="button" variante="contorno" tamano="sm" onClick={() => setSalida(null)}>Quedarme</Boton>
                <Boton type="button" variante="fantasma" tamano="sm" onClick={() => {
                  const destino = salida
                  setEditados({})
                  setSalida(null)
                  router.push(destino)
                }}>Salir sin guardar</Boton>
              </div>
            </div>
          )}
          {hayAlgo && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="basis-full text-sm font-medium text-texto sm:mr-auto sm:basis-auto" data-cuenta-cambios={cambios.length}>
                {cambiosEnPalabras(cambios.length)} sin guardar
                {fuera > 0 && (
                  <span className="font-normal text-texto-suave">
                    , {fuera} fuera de este filtro
                    {verTodos && (
                      <>
                        {' · '}
                        <Link href={verTodos} className="font-medium text-acento underline-offset-2 hover:underline">verlos</Link>
                      </>
                    )}
                  </span>
                )}
                {movidos > 0 && (
                  <span className="block text-xs font-normal text-peligro">
                    {movidos === 1 ? 'Un saldo se movió' : `${movidos} saldos se movieron`} mientras editabas: en su fila, «Empezar de nuevo».
                  </span>
                )}
                {invalidos.length > 0 && <span className="block text-xs font-normal text-peligro">Corrige la cantidad marcada en rojo.</span>}
                {demasiados && (
                  <span className="block text-xs font-normal text-peligro">
                    Se guardan hasta {TOPE_DE_UN_GUARDADO} a la vez: deshaz {cambios.length - TOPE_DE_UN_GUARDADO} en su fila, guarda y vuelve a escribirlos.
                  </span>
                )}
              </p>
              {descartando ? (
                <div className="ml-auto flex flex-wrap items-center gap-2" role="group" aria-label="Descartar los cambios">
                  <span className="text-sm text-texto">¿Descartar {cambiosEnPalabras(cambios.length + invalidos.length)}?</span>
                  <Boton type="button" variante="contorno" onClick={() => setDescartando(false)}>No</Boton>
                  <Boton type="button" variante="peligro" onClick={descartar}>Sí, descartar</Boton>
                </div>
              ) : (
                // Los dos botones juntos y a la derecha: en el teléfono la cuenta va en su renglón.
                <div className="ml-auto flex gap-2">
                  <Boton type="button" variante="fantasma" disabled={enviando}
                    onClick={() => (cambios.length + invalidos.length > 1 ? setDescartando(true) : descartar())}>
                    Descartar
                  </Boton>
                  <Boton type="button" onClick={abrir} disabled={cambios.length === 0 || invalidos.length > 0 || demasiados || movidos > 0} ocupado={enviando && !abierta}>
                    Guardar
                  </Boton>
                </div>
              )}
            </div>
          )}
          {/* Donde estaba la barra, y montado mientras ella está: el que nace con su texto no se anuncia. */}
          <p role="status" className={!hayAlgo && resultado?.ok ? 'text-sm text-exito' : 'sr-only'}>
            {!hayAlgo && resultado?.ok ? resultado.mensaje : ''}
          </p>
        </div>
      )}

      {ajusta && (
        <Ventana
          abierta={abierta}
          alCerrar={cerrar}
          titulo={`Guardar ${cambiosEnPalabras(cambios.length)}`}
          descripcion="Cada cambio queda en el kardex como ajuste, con lo que pasó, tu nombre y la hora."
          ancho="lg"
        >
          <form onSubmit={(ev) => alEnviar(ev)} className="space-y-4">
            <input type="hidden" name="lote" value={envio?.lote ?? ''} />
            <input
              type="hidden"
              name="cambios"
              value={JSON.stringify(
                cambios.map((c) => ({ id: envio?.ids[c.material.id] ?? '', material: c.material.id, saldo_visto: c.material.existencia, cantidad: c.cantidad })),
              )}
            />
            <ul className="max-h-56 space-y-1 overflow-y-auto rounded-[var(--radius-base)] border border-borde p-3 text-sm" data-resumen-cambios="">
              {cambios.map(({ material: m, cantidad: n }) => (
                <li key={m.id} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 text-texto">{m.descripcion}</span>
                  <span className="tabular whitespace-nowrap text-texto-suave">
                    {cantidad(m.existencia)} → {cantidad(n)} {m.unidad}{' '}
                    <span className={n > m.existencia ? 'text-exito' : 'text-peligro'}>({conSigno(n - m.existencia)})</span>
                  </span>
                </li>
              ))}
            </ul>

            {/* Antes de elegir qué pasó: una compra por llegar cambia la decisión. */}
            {avisos.length > 0 && (
              <ul className="space-y-1 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-avisos-ajuste="">
                {avisos.map((a) => (
                  <li key={a.id}>{a.texto}</li>
                ))}
              </ul>
            )}

            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-medium text-texto-suave">¿Qué pasó?<span className="ml-0.5 text-peligro">*</span></legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {CLASES.map((c) => {
                  const motivo = noCabe(c.valor)
                  return (
                    <label key={c.valor} className={cn('flex min-h-11 gap-3 rounded-[var(--radius-base)] border p-3', motivo ? 'cursor-not-allowed opacity-60' : 'cursor-pointer', claseElegida === c.valor ? 'border-acento bg-acento-suave' : 'border-borde')}>
                      <input type="radio" name="clase" value={c.valor} required disabled={Boolean(motivo)} checked={claseElegida === c.valor} onChange={() => setClase(c.valor)} className="mt-0.5" />
                      <span>
                        <span className="block text-sm font-medium text-texto">{c.etiqueta}</span>
                        <span className="block text-xs text-texto-suave">{motivo ? `${c.detalle} ${motivo}` : c.detalle}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            {/* Lo que llegó por fuera de una compra y lo espera un RQ abierto (entrega 4); lo que está por llegar de una OC ya lo dicen los avisos de arriba. */}
            {claseElegida === 'LLEGO' && (
              <AbiertosDelMaterial
                para="ingreso"
                sinCompras
                materiales={cambios.map((c) => c.material.id)}
                nombres={Object.fromEntries(cambios.map((c) => [c.material.id, c.material.descripcion]))}
                unidades={Object.fromEntries(cambios.map((c) => [c.material.id, c.material.unidad]))}
              />
            )}

            <Campo
              etiqueta="Nota"
              htmlFor="ajuste-nota"
              requerido={claseElegida === 'CORRECCION'}
              ayuda={claseElegida === 'CORRECCION' ? 'De 10 a 250 caracteres: qué se registró mal y cómo queda.' : 'Opcional. Hasta 250 caracteres: de dónde vino o en qué se usó.'}
            >
              <AreaTexto id="ajuste-nota" name="nota" rows={2} maxLength={250} minLength={claseElegida === 'CORRECCION' ? 10 : undefined} required={claseElegida === 'CORRECCION'} />
            </Campo>

            <PieDeVentana
              error={error}
              enviando={enviando}
              texto="Guardar en el kardex"
              alCancelar={cerrar}
            />
          </form>
        </Ventana>
      )}
    </div>
  )
}

/** La subfamilia de un material, desde su misma fila: ponerla si entró sin ella, o cambiarla (las llantas aparte de los aros). */
function Clasificar({ material, subfamilias }: { material: FilaDelInventario; subfamilias: { id: string; nombre: string }[] }) {
  const { alEnviar, enviando, error } = useEnvio(clasificarMaterial, undefined, { documento: `material:${material.id}`, corrige: true })
  return (
    <form onSubmit={alEnviar} className="mt-2 flex flex-wrap items-center gap-2" data-clasificar="">
      <input type="hidden" name="material" value={material.id} />
      <Seleccion name="subfamilia" required defaultValue={material.subfamiliaId ?? ''} aria-label={`Subfamilia de ${material.descripcion}`} className="w-auto min-w-0 flex-1 sm:max-w-64">
        <option value="" disabled>Elige la subfamilia</option>
        {subfamilias.map((s) => (
          <option key={s.id} value={s.id}>{s.nombre}</option>
        ))}
      </Seleccion>
      <Boton type="submit" variante="contorno" tamano="sm" cargando={enviando}>{material.subfamiliaId ? 'Cambiar' : 'Clasificar'}</Boton>
      {error && <p role="alert" className="w-full text-xs text-peligro">{error}</p>}
    </form>
  )
}
