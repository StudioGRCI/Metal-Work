'use client'

import { ChevronsDownUp, ChevronsUpDown, ExternalLink, Plus, Undo2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { memo, useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from 'react'

import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { AccesorioDeFicha, CotizacionParaCrearOt, FichaDePlantilla, LineaDeFicha, PlantillaParaLaOt } from '@/lib/datos/crear-ot'
import { avisoDeLaFormaDelCodigo } from '@/lib/dominio/codigo-interno'
import { esDeLaVersionAnterior, navegarSiEsDeLaPestana, SE_ACTUALIZO_EL_SISTEMA, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { crearOtEnElSistema, leerFichaDePlantilla } from './acciones'

const TIPOS_UNIDAD = [
  ['SEMIRREMOLQUE', 'Semirremolque'],
  ['CARROCERIA_MONTADA', 'Carrocería montada'],
] as const

/** `grupo`: la sección a la que nació, fija aunque se renombre o se quite su primera línea. */
type Linea = LineaDeFicha & { clave: string; grupo: string }
type Accesorio = AccesorioDeFicha & { clave: string }

const SECCION_EN_BLANCO = 'DESCRIPCIÓN DEL TRABAJO'

const recortar = (texto: string, hasta: number) => (texto.length > hasta ? `${texto.slice(0, hasta).trimEnd()}…` : texto)

// Las claves nacen del orden de la plantilla, no al azar: el servidor pinta la
// misma pantalla que el navegador y los `id` de los campos tienen que coincidir.
// El guion separa el prefijo del orden: sin él, «n1»+«0» daba «n10», la misma
// clave que la décima línea agregada, y las dos se editaban y se quitaban juntas.
const conClave = <T,>(lista: T[], prefijo: string) => lista.map((x, i) => ({ ...x, clave: `${prefijo}-${i}` }))

function lineasDe(ficha: FichaDePlantilla | null, prefijo: string): Linea[] {
  if (ficha && ficha.lineas.length > 0) {
    const grupos = new Map<string, string>()
    return conClave(ficha.lineas, prefijo).map((l) => {
      const nombre = l.seccion.trim().toLocaleUpperCase('es-PE')
      if (!grupos.has(nombre)) grupos.set(nombre, `${prefijo}-g${grupos.size}`)
      return { ...l, grupo: grupos.get(nombre)! }
    })
  }
  return [{ clave: `${prefijo}-0`, grupo: `${prefijo}-g0`, seccion: SECCION_EN_BLANCO, etiqueta: null, detalle: '' }]
}

/** Las secciones en el orden en que aparecen, cada una con sus líneas. */
function porSeccion(lineas: Linea[]) {
  // La clave de la sección es el grupo con que nació: no cambia al renombrarla ni
  // al quitar o devolver una línea, y React no la vuelve a montar (perdía el foco y se plegaba).
  const secciones: { clave: string; nombre: string; lineas: Linea[] }[] = []
  for (const l of lineas) {
    const nombre = l.seccion.trim().toLocaleUpperCase('es-PE')
    const ultima = secciones.find((s) => s.nombre === nombre)
    if (ultima) ultima.lineas.push(l)
    else secciones.push({ clave: l.grupo, nombre, lineas: [l] })
  }
  return secciones
}

/**
 * La OT hecha en el sistema (plan de las OT en el sistema, entrega 1). Los datos
 * del trabajo, la ficha técnica que sale de la plantilla y se ajusta aquí, y sus
 * accesorios. El número no se escribe: lo da la serie al emitir. El id de la OT
 * se decide al abrir, así que un segundo toque tras perder la señal encuentra la
 * OT ya emitida en vez de crear otra.
 */
export function FormularioCrearOt({
  cotizacion,
  numero,
  unidad: unidadAlAbrir,
  plantillas,
  plantillaInicial,
  fichaInicial,
  fichaQueFallo = null,
}: {
  cotizacion: CotizacionParaCrearOt
  /** El que tendrá si nadie emite otra antes; null si no se pudo leer (sale al emitir). */
  numero: string | null
  unidad: number
  /** null: no se pudieron leer. */
  plantillas: PlantillaParaLaOt[] | null
  plantillaInicial: string | null
  fichaInicial: FichaDePlantilla | null
  /** La plantilla propuesta que no se pudo leer al abrir. */
  fichaQueFallo?: string | null
}) {
  const router = useRouter()
  const [ordenId] = useState(() => crypto.randomUUID())
  const [unidad, setUnidad] = useState(unidadAlAbrir)
  const sugerido = cotizacion.sugerido
  const [codigo, setCodigo] = useState(sugerido?.codigo ?? '')
  const [escribiendoCodigo, setEscribiendoCodigo] = useState(false)
  const [tipo, setTipo] = useState(cotizacion.tipoUnidad ?? '')
  const [plantillaId, setPlantillaId] = useState(plantillaInicial ?? '')
  const [lineas, setLineas] = useState<Linea[]>(() => lineasDe(fichaInicial, 'l'))
  const [accesorios, setAccesorios] = useState<Accesorio[]>(() => conClave(fichaInicial?.accesorios ?? [], 'a'))
  // Lo escrito a mano en la ficha: cambiar de plantilla lo reemplazaría, y se pregunta antes.
  const [tocada, setTocada] = useState(false)
  const [porCambiar, setPorCambiar] = useState<string | null>(null)
  const [leyendo, leer] = useTransition()
  const [avisoPlantilla, setAvisoPlantilla] = useState<{ texto: string; falla: boolean } | null>(() =>
    fichaQueFallo ? { texto: `No se pudo leer la plantilla «${fichaQueFallo}»: elígela en la lista para cargarla, o escribe la ficha a mano.`, falla: true } : null,
  )
  // Tras el primer intento de emitir con algo vacío, cada campo dice lo suyo.
  const [intentado, setIntentado] = useState(false)
  // Lo último que se quitó, para deshacerlo: un toque de más se llevaba una sección entera.
  const [quitado, setQuitado] = useState<Quitado | null>(null)
  const quitadoRef = useRef<Quitado | null>(null)
  const [todasAbiertas, setTodasAbiertas] = useState(false)
  const fichaRef = useRef<HTMLDivElement>(null)
  const actual = useRef({ lineas: [] as Linea[], accesorios: [] as Accesorio[] })
  const nuevas = useRef(0)
  const nuevaClave = useCallback(() => `n${nuevas.current++}`, [])

  const { alEnviar, enviando, resultado, error } = useEnvio(
    crearOtEnElSistema,
    (r, desde) => {
      // Si ya había quedado la primera vez, la pantalla se queda trabada con su
      // «Ver la OT»: yéndose sola, el aviso de que lo cambiado no se guardó no se leía.
      if (r.datos && !r.datos.yaEstaba) {
        const { url, ...dicho } = idaALaOt(r.datos, numero)
        navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
      }
    },
    { refrescar: false, siSeVa: { que: 'la OT', enlace: 'Volver a crear la OT' } },
  )
  const emitida = resultado?.ok && resultado.datos ? idaALaOt(resultado.datos, numero) : null
  const trabado = enviando || Boolean(emitida)

  const campoCodigo = useRef<HTMLInputElement>(null)
  const campoUnidad = useRef<HTMLSelectElement>(null)
  const avisoError = useRef<HTMLParagraphElement>(null)
  const errorCodigo = error && /^(Escribe el código interno|El código|PLANTA no es una unidad)/.test(error) ? error : null
  const errorUnidad = error && /^La unidad \d+ de la cotización|^La cotización .* es de (\d+ unidades|una sola unidad)/.test(error) ? error : null
  useCursorAlRechazo(enviando, error, () => (errorCodigo ? campoCodigo.current : errorUnidad ? campoUnidad.current : avisoError.current))

  const contexto = { anio: sugerido?.anio, siguiente: sugerido?.siguiente, tipo }
  const avisoForma = avisoDeLaFormaDelCodigo(codigo, { ...contexto, escribiendo: escribiendoCodigo })
  const avisoReservado = avisoDeLaFormaDelCodigo(codigo, contexto)
  const secciones = porSeccion(lineas)
  // Dónde se dice lo quitado: en su sección si sigue, si no al pie de la ficha.
  const lugarDeshacer = !quitado ? null : quitado.donde === 'accesorios' ? 'accesorios' : secciones.some((x) => x.clave === quitado.donde) ? quitado.donde : 'ficha'
  const esDeEsta = (p: PlantillaParaLaOt) => p.tipoCarroceriaId !== null && p.tipoCarroceriaId === cotizacion.tipoCarroceriaId
  const deEstaCarroceria = (plantillas ?? []).filter(esDeEsta)
  const deOtras = (plantillas ?? []).filter((p) => !esDeEsta(p))
  const nombreDePlantilla = (id: string) => plantillas?.find((p) => p.id === id)?.nombre ?? 'la plantilla'

  useEffect(() => {
    actual.current = { lineas, accesorios }
    quitadoRef.current = quitado
  })

  // Estables, para que cada línea se vuelva a pintar solo cuando cambia ella.
  // Escribir después de quitar algo apaga «Deshacer»: devolver la foto de antes
  // se llevaba lo escrito entre medio (segunda pasada del auditor de diseño).
  const tocar = useCallback((cambio: (antes: Linea[]) => Linea[]) => {
    setTocada(true)
    setQuitado(null)
    setLineas(cambio)
  }, [])
  const tocarAccesorios = useCallback((cambio: (antes: Accesorio[]) => Accesorio[]) => {
    setTocada(true)
    setQuitado(null)
    setAccesorios(cambio)
  }, [])
  /**
   * Quita líneas o accesorios dejando a mano cómo estaba, para «Deshacer». El
   * aviso sale donde estaba lo quitado (`donde`: la sección, la ficha o los
   * accesorios) y el cursor va a su «Deshacer»: en `body` no sabía dónde seguir.
   */
  const quitar = useCallback((texto: string, claves: Set<string>, donde: string) => {
    const [primera] = claves
    setQuitado({ texto, donde, primera, ...actual.current })
    setTocada(true)
    setLineas((antes) => antes.filter((l) => !claves.has(l.clave)))
    setAccesorios((antes) => antes.filter((a) => !claves.has(a.clave)))
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-deshacer] button')?.focus())
  }, [])
  const deshacer = useCallback(() => {
    const q = quitadoRef.current
    if (!q) return
    setLineas(q.lineas)
    setAccesorios(q.accesorios)
    setQuitado(null)
    // «Deshacer» desaparece al pulsarlo: el cursor va a lo que volvió, y no a
    // la página, lejos de lo devuelto (tercera pasada del auditor de diseño).
    const id = q.lineas.some((l) => l.clave === q.primera) ? `ficha-detalle-${q.primera}` : `acc-descripcion-${q.primera}`
    requestAnimationFrame(() => {
      const campo = document.getElementById(id)
      const pliegue = campo?.closest('details')
      if (pliegue) pliegue.open = true
      campo?.focus()
      campo?.scrollIntoView({ block: 'nearest' })
    })
  }, [])

  function usarPlantilla(id: string) {
    setPorCambiar(null)
    if (!id) {
      setPlantillaId('')
      setLineas(lineasDe(null, nuevaClave()))
      setAccesorios([])
      setTocada(false)
      setQuitado(null)
      setAvisoPlantilla({ texto: 'La ficha quedó en blanco: escríbela desde cero.', falla: false })
      return
    }
    leer(async () => {
      let r: Awaited<ReturnType<typeof leerFichaDePlantilla>>
      try {
        r = await leerFichaDePlantilla(id)
      } catch (e) {
        // Sin red, o la pantalla es de antes del último despliegue: lo escrito se queda.
        setAvisoPlantilla({
          texto: esDeLaVersionAnterior(e)
            ? SE_ACTUALIZO_EL_SISTEMA
            : 'No se pudo leer la plantilla: revisa la conexión y vuelve a elegirla. Lo que escribiste sigue aquí.',
          falla: true,
        })
        return
      }
      if (!r.ok || !r.datos) {
        setAvisoPlantilla({ texto: r.ok ? 'No se pudo leer la plantilla.' : r.error, falla: true })
        return
      }
      const prefijo = nuevaClave()
      setPlantillaId(id)
      setLineas(lineasDe(r.datos, `${prefijo}l`))
      setAccesorios(conClave(r.datos.accesorios, `${prefijo}a`))
      setTocada(false)
      setQuitado(null)
      setAvisoPlantilla({ texto: `La ficha y los accesorios salen ahora de «${r.datos.nombre}».`, falla: false })
    })
  }

  function elegirPlantilla(id: string) {
    if (id === plantillaId) return
    if (tocada) setPorCambiar(id)
    else usarPlantilla(id)
  }

  /**
   * El primer campo que falta, en el orden de la pantalla. El navegador no ve el
   * vacío dentro de una sección plegada: se abre y el cursor va ahí, y el campo
   * dice qué le falta (`intentado`).
   */
  function primeroQueFalta(): string | null {
    for (const [i, s] of secciones.entries()) {
      if (!s.nombre) return `ficha-seccion-${i}`
      const vacia = s.lineas.find((l) => !l.detalle.trim())
      if (vacia) return `ficha-detalle-${vacia.clave}`
    }
    for (const a of accesorios) {
      if (!a.descripcion.trim()) return `acc-descripcion-${a.clave}`
      if (!cantidadValida(a.cantidad)) return `acc-cantidad-${a.clave}`
    }
    return null
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    const falta = primeroQueFalta()
    if (falta) {
      evento.preventDefault()
      setIntentado(true)
      requestAnimationFrame(() => {
        const campo = document.getElementById(falta)
        campo?.closest('details')?.setAttribute('open', '')
        campo?.focus()
        campo?.scrollIntoView({ block: 'center' })
      })
      return
    }
    alEnviar(evento, (datos) => {
      datos.set('cotizacion_id', cotizacion.id)
      datos.set('orden_id', ordenId)
      datos.set('numero', numero ?? '')
      datos.set('plantilla_id', plantillaId)
      datos.set('unidad', cotizacion.cantidadUnidades > 1 ? String(unidad) : '')
      datos.set('ficha', JSON.stringify(secciones.flatMap((x) => x.lineas).map(({ seccion, etiqueta, detalle }) => ({ seccion, etiqueta: etiqueta?.trim() || null, detalle }))))
      datos.set('accesorios', JSON.stringify(accesorios.map(({ descripcion, cantidad, unidad: u, incluye }) => ({ descripcion, cantidad, unidad: u, incluye }))))
      if (sugerido?.calculadoEn) datos.set('sugerido_desde', sugerido.calculadoEn)
    })
  }

  const aviso = errorCodigo || errorUnidad ? null : error

  return (
    <form onSubmit={enviar} className="max-w-4xl space-y-5" data-crear-ot>
      <fieldset disabled={trabado} className="min-w-0 space-y-5">
        <Tarjeta>
          <TarjetaCabecera
            titulo="Datos de la OT"
            ayuda="El número lo da la serie de las OT: no se escribe. Si mientras la llenas se emite otra, la tuya toma el siguiente y te lo dice al emitirla."
            acciones={
              cotizacion.urlPdf ? (
                <EnlaceBoton href={cotizacion.urlPdf} target="_blank" rel="noopener noreferrer" variante="contorno" tamano="sm" data-ver-cotizacion>
                  <ExternalLink aria-hidden className="size-3.5" />
                  Ver la cotización
                </EnlaceBoton>
              ) : undefined
            }
          />
          <TarjetaCuerpo className="space-y-4">
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Número de la OT</dt>
                <dd className="font-mono text-lg font-semibold text-texto tabular" data-numero-de-la-ot>
                  {numero ?? 'Al emitirla'}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Cliente</dt>
                <dd className="text-sm font-medium text-texto uppercase">{cotizacion.cliente ?? 'Sin nombre'}</dd>
                {cotizacion.clienteDocumento && <dd className="text-xs text-texto-suave tabular">{cotizacion.clienteDocumento}</dd>}
              </div>
            </dl>

            {cotizacion.cantidadUnidades > 1 && (
              <Campo
                etiqueta={`Unidad · ${cotizacion.libres.length === 1 ? 'falta 1 OT' : `faltan ${cotizacion.libres.length} OT`} de ${cotizacion.cantidadUnidades}`}
                htmlFor="crear-unidad"
                ayuda="Cada unidad de la cotización lleva su OT y su código interno"
                error={errorUnidad ?? undefined}
                requerido
              >
                <Seleccion ref={campoUnidad} id="crear-unidad" value={String(unidad)} onChange={(e) => setUnidad(Number(e.target.value))} required>
                  {cotizacion.libres.map((k) => (
                    <option key={k} value={k}>
                      {`Unidad ${k} de ${cotizacion.cantidadUnidades}`}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
            )}

            <div className="space-y-1.5">
              <Campo
                etiqueta="Código interno"
                htmlFor="crear-codigo"
                ayuda="El que tendrá la unidad, como VSC_SR_O4_6_26/30. Si ya existe para este cliente, la OT se suma a esa unidad."
                error={errorCodigo ?? undefined}
                requerido
              >
                <Entrada
                  ref={campoCodigo}
                  id="crear-codigo"
                  name="codigo_interno"
                  autoComplete="off"
                  autoCapitalize="characters"
                  required
                  minLength={2}
                  maxLength={40}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  onFocus={() => setEscribiendoCodigo(true)}
                  onBlur={() => setEscribiendoCodigo(false)}
                  aria-describedby="crear-codigo-sugerido crear-codigo-forma"
                  className="font-mono slashed-zero"
                />
              </Campo>
              <p id="crear-codigo-sugerido" className="text-xs text-texto-suave" data-codigo-sugerido={sugerido?.codigo ?? ''}>
                {!sugerido ? (
                  cotizacion.sinSugerencia ? 'No se pudo armar el código sugerido: escríbelo a mano.' : null
                ) : sugerido.codigo ? (
                  <>
                    Sugerido: <span className="font-mono text-texto slashed-zero">{sugerido.codigo}</span>
                    {sugerido.anterior && (
                      <>
                        {' '}· sale de <span className="font-mono slashed-zero">{sugerido.anterior}</span>
                      </>
                    )}
                    {codigo.trim().toUpperCase() !== sugerido.codigo && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          className="inline-flex items-center font-medium text-acento hover:underline pointer-coarse:min-h-11"
                          onClick={() => {
                            setCodigo(sugerido.codigo ?? '')
                            campoCodigo.current?.focus()
                          }}
                        >
                          Volver al sugerido
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    Esta carrocería todavía no tiene un código anterior
                    {sugerido.inicio ? (
                      <>
                        : según el catálogo empieza como <span className="font-mono text-texto slashed-zero">{sugerido.inicio}_</span>
                      </>
                    ) : null}
                    . El correlativo que sigue en 20{sugerido.anio} es{' '}
                    <span className="font-mono text-texto slashed-zero">/{sugerido.siguiente}</span>.
                  </>
                )}
              </p>
              <p id="crear-codigo-forma" role="status" className={avisoReservado ? 'text-xs text-aviso' : 'sr-only'}>
                {avisoForma ?? (avisoReservado ? <span className="invisible" aria-hidden="true">{avisoReservado}</span> : '')}
              </p>
              {cotizacion.otrasConCodigo.length > 0 && (
                <p className="text-xs text-texto-suave">
                  Ya tienen código:{' '}
                  {cotizacion.otrasConCodigo.map((o, i) => (
                    <span key={o.unidad}>
                      {i > 0 && ' · '}
                      unidad {o.unidad} <span className="font-mono text-texto">{o.codigo}</span>
                    </span>
                  ))}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Tipo de unidad" htmlFor="crear-tipo" ayuda={cotizacion.tipoUnidad ? 'Propuesto por la carrocería de la cotización' : undefined} requerido>
                <Seleccion id="crear-tipo" name="tipo_unidad" required value={tipo} onChange={(e) => setTipo(e.target.value)}>
                  <option value="" disabled>
                    Elige el tipo
                  </option>
                  {TIPOS_UNIDAD.map(([valor, etiqueta]) => (
                    <option key={valor} value={valor}>
                      {etiqueta}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Campo
                etiqueta="Fecha de entrega al cliente"
                htmlFor="crear-fecha"
                ayuda="El día prometido al cliente. Si todavía no está, emítela sin fecha: queda pendiente en Órdenes de trabajo, y el PDF dice «Por definir» aunque después se ponga"
              >
                <Entrada id="crear-fecha" name="fecha_entrega" type="date" />
              </Campo>
              <Campo etiqueta="Marca del chasis" htmlFor="crear-marca">
                <Entrada id="crear-marca" name="marca" autoComplete="off" placeholder="Volvo" maxLength={80} />
              </Campo>
              <Campo etiqueta="Modelo del chasis" htmlFor="crear-modelo">
                <Entrada id="crear-modelo" name="modelo" autoComplete="off" placeholder="FMX 8x4" maxLength={80} />
              </Campo>
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="Ficha técnica"
            descripcion={`${lineas.length} ${lineas.length === 1 ? 'línea' : 'líneas'} en ${secciones.length} ${secciones.length === 1 ? 'sección' : 'secciones'}`}
            ayuda="Parte de la plantilla de la carrocería y la ajustas a lo que pidió el cliente: cada cambio queda solo en esta OT, la plantilla no se toca. Es lo que el taller fabrica, sin precios."
            acciones={
              secciones.length > 1 ? (
                <Boton
                  type="button"
                  variante="contorno"
                  tamano="sm"
                  aria-expanded={todasAbiertas}
                  data-abrir-todas
                  onClick={() => {
                    const abrir = !todasAbiertas
                    fichaRef.current?.querySelectorAll('details').forEach((d) => {
                      d.open = abrir
                    })
                    setTodasAbiertas(abrir)
                  }}
                >
                  {todasAbiertas ? <ChevronsDownUp aria-hidden className="size-3.5" /> : <ChevronsUpDown aria-hidden className="size-3.5" />}
                  {todasAbiertas ? 'Plegar todas' : 'Abrir todas'}
                </Boton>
              ) : undefined
            }
          />
          <TarjetaCuerpo className="space-y-4">
            {plantillas === null ? (
              <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto">
                No se pudieron leer las plantillas de la ficha: escríbela a mano o vuelve a cargar la pantalla.
              </p>
            ) : (
              <Campo
                etiqueta="Plantilla"
                htmlFor="crear-plantilla"
                ayuda={deEstaCarroceria.length === 0 ? 'Esta carrocería todavía no tiene plantilla: elige la de otra parecida o escríbela desde cero' : undefined}
                ayudaEnIcono={false}
              >
                <Seleccion id="crear-plantilla" value={porCambiar ?? plantillaId} onChange={(e) => elegirPlantilla(e.target.value)} disabled={leyendo}>
                  <option value="">Sin plantilla: escribirla desde cero</option>
                  {deEstaCarroceria.length > 0 && (
                    <optgroup label="De esta carrocería">
                      {deEstaCarroceria.map((p) => (
                        <option key={p.id} value={p.id}>
                          {`${p.nombre}${p.predeterminada ? ' · la de siempre' : ''}`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {deOtras.length > 0 && (
                    <optgroup label="De otras carrocerías">
                      {deOtras.map((p) => (
                        <option key={p.id} value={p.id}>
                          {`${p.nombre} · ${p.carroceria}`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Seleccion>
              </Campo>
            )}

            {porCambiar !== null && (
              <div role="alert" className="space-y-2 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-cambiar-plantilla>
                <p>
                  {porCambiar
                    ? `Usar «${nombreDePlantilla(porCambiar)}» reemplaza la ficha y los accesorios que ya ajustaste.`
                    : 'Empezar desde cero borra la ficha y los accesorios que ya ajustaste.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Boton type="button" tamano="sm" onClick={() => usarPlantilla(porCambiar)}>
                    Reemplazar
                  </Boton>
                  <Boton type="button" tamano="sm" variante="contorno" onClick={() => setPorCambiar(null)}>
                    Dejar lo que tengo
                  </Boton>
                </div>
              </div>
            )}
            <p role="status" className={avisoPlantilla ? (avisoPlantilla.falla ? 'text-xs text-peligro' : 'text-xs text-texto-suave') : 'sr-only'}>
              {leyendo ? 'Leyendo la plantilla…' : (avisoPlantilla?.texto ?? '')}
            </p>
            <div ref={fichaRef} className="space-y-3" aria-busy={leyendo || undefined}>
              {secciones.map((s, i) => (
                <SeccionDeFicha
                  key={s.clave}
                  clave={s.clave}
                  quitado={lugarDeshacer === s.clave ? quitado : null}
                  alDeshacer={deshacer}
                  indice={i}
                  nombre={s.nombre}
                  lineas={s.lineas}
                  alCambiar={tocar}
                  alQuitar={quitar}
                  intentado={intentado}
                  nuevaClave={nuevaClave}
                />
              ))}
            </div>
            {lugarDeshacer === 'ficha' && <Deshacer quitado={quitado} alDeshacer={deshacer} />}
            <NuevaSeccion
              alAgregar={(nombre) => {
                const clave = nuevaClave()
                tocar((antes) => [...antes, { clave, grupo: clave, seccion: nombre, etiqueta: null, detalle: '' }])
                requestAnimationFrame(() => {
                  const campo = document.getElementById(`ficha-detalle-${clave}`)
                  campo?.closest('details')?.setAttribute('open', '')
                  campo?.focus()
                })
              }}
            />
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="Accesorios"
            descripcion={
              accesorios.length === 0
                ? 'Sin accesorios'
                : `${accesorios.filter((a) => a.incluye).length} incluidos de ${accesorios.length}`
            }
            ayuda="Lo que lleva la unidad además de la carrocería. Desmarca «Incluye» si el cliente no lo pidió: sale en la OT como «No incluye»."
          />
          <TarjetaCuerpo className="space-y-3">
            {lugarDeshacer === 'accesorios' && <Deshacer quitado={quitado} alDeshacer={deshacer} />}
            {accesorios.length > 0 && (
              <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
                {accesorios.map((a, i) => (
                  <FilaDeAccesorio key={a.clave} numero={i + 1} accesorio={a} alCambiar={tocarAccesorios} alQuitar={quitar} intentado={intentado} />
                ))}
              </ul>
            )}
            <Boton
              type="button"
              variante="contorno"
              tamano="sm"
              onClick={() => {
                const clave = nuevaClave()
                tocarAccesorios((antes) => [...antes, { clave, descripcion: '', cantidad: '1', unidad: 'unid', incluye: true }])
                requestAnimationFrame(() => document.getElementById(`acc-descripcion-${clave}`)?.focus())
              }}
            >
              <Plus aria-hidden className="size-3.5" />
              Agregar un accesorio
            </Boton>
          </TarjetaCuerpo>
        </Tarjeta>
      </fieldset>

      {aviso && (
        <p ref={avisoError} tabIndex={-1} role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro outline-none">
          {aviso}
        </p>
      )}

      <YaQuedo ida={emitida} aMedias={emitida?.yaEstaba} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-texto-suave text-pretty" data-revisala-antes>
          La OT sale sin precios ni forma de pago: el taller la ve tal cual. Revísala antes de emitir: por ahora la ficha y su PDF no se corrigen después.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <EnlaceBoton href="/cotizaciones/pdf" variante="contorno">
            Cancelar
          </EnlaceBoton>
          <Boton type="submit" tamano="lg" cargando={enviando} disabled={Boolean(emitida) || leyendo} className="w-full sm:w-auto" data-emitir-ot>
            {numero ? `Emitir la OT ${numero}` : 'Emitir la OT'}
          </Boton>
        </div>
      </div>
    </form>
  )
}

/** Adónde va y qué dice al emitir: si salió con otro número que el mostrado, lo dice la OT. */
function idaALaOt(o: { id: string; numero: string; yaEstaba?: boolean }, mostrado: string | null) {
  const otro = mostrado && mostrado !== o.numero ? `&mostrado=${encodeURIComponent(mostrado)}` : ''
  return {
    url: `/ordenes/${o.id}?creada=1${otro}`,
    dice: o.yaEstaba
      ? `La OT ${o.numero} ya había quedado emitida la primera vez que la enviaste: lo que cambiaste después no se guardó.`
      : `La OT ${o.numero} quedó emitida.`,
    enlace: 'Ver la OT',
    yaEstaba: Boolean(o.yaEstaba),
  }
}

const cantidadValida = (c: string) => c.trim() === '' || (/^\d{1,6}(\.\d{1,2})?$/.test(c.trim()) && Number(c) > 0)

type Quitado = { texto: string; donde: string; primera: string | undefined; lineas: Linea[]; accesorios: Accesorio[] }

/** «Se quitó PINTURA · Deshacer», donde estaba lo quitado; el cursor llega a su botón, que lo lee. */
function Deshacer({ quitado, alDeshacer }: { quitado: { texto: string } | null; alDeshacer: () => void }) {
  if (!quitado) return null
  return (
    <p className="flex flex-wrap items-center gap-x-2 rounded-[var(--radius-base)] bg-neutro-suave px-3 py-1 text-xs text-texto-suave" data-deshacer>
      <span id="ficha-quitado">{quitado.texto}</span>
      <button
        type="button"
        onClick={alDeshacer}
        aria-describedby="ficha-quitado"
        className="inline-flex min-h-11 items-center gap-1 font-medium text-acento hover:underline sm:min-h-8"
      >
        <Undo2 aria-hidden className="size-3.5" />
        Deshacer
      </button>
    </p>
  )
}

/** Una sección de la ficha: su título, que se puede corregir, y sus líneas. */
const SeccionDeFicha = memo(function SeccionDeFicha({
  indice,
  nombre,
  lineas,
  clave,
  quitado,
  alDeshacer,
  alCambiar,
  alQuitar,
  intentado,
  nuevaClave,
}: {
  indice: number
  nombre: string
  lineas: Linea[]
  clave: string
  quitado: Quitado | null
  alDeshacer: () => void
  alCambiar: (cambio: (antes: Linea[]) => Linea[]) => void
  alQuitar: (texto: string, claves: Set<string>, donde: string) => void
  intentado: boolean
  nuevaClave: () => string
}) {
  const claves = new Set(lineas.map((l) => l.clave))
  const idTitulo = `ficha-seccion-${indice}`
  return (
    <Pliegue
      enCaja
      data-seccion-de-ficha={nombre}
      titulo={
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-texto">{nombre || 'Sección sin título'}</span>
          <span className="text-xs font-normal text-texto-suave">
            {lineas.length} {lineas.length === 1 ? 'línea' : 'líneas'}
          </span>
        </span>
      }
    >
      <div className="space-y-3">
        <Campo etiqueta="Título de la sección" htmlFor={idTitulo} error={intentado && !nombre ? 'Escribe el título de la sección.' : undefined}>
          <Entrada
            id={idTitulo}
            defaultValue={nombre}
            maxLength={120}
            autoCapitalize="characters"
            onBlur={(e) => {
              const nuevo = e.target.value.trim().toLocaleUpperCase('es-PE')
              if (nuevo && nuevo !== nombre) alCambiar((antes) => antes.map((l) => (claves.has(l.clave) ? { ...l, seccion: nuevo } : l)))
              else e.target.value = nombre
            }}
          />
        </Campo>
        <ul className="divide-y divide-borde">
          {lineas.map((l) => (
            <LineaDeLaFicha key={l.clave} linea={l} seccion={clave} alCambiar={alCambiar} alQuitar={alQuitar} intentado={intentado} />
          ))}
        </ul>
        <Deshacer quitado={quitado} alDeshacer={alDeshacer} />
        <div className="flex flex-wrap gap-2">
          <Boton
            type="button"
            variante="contorno"
            tamano="sm"
            onClick={() => {
              const claveNueva = nuevaClave()
              const ultima = lineas[lineas.length - 1]?.clave
              alCambiar((antes) => {
                const donde = antes.findIndex((l) => l.clave === ultima)
                const nueva = { clave: claveNueva, grupo: clave, seccion: nombre, etiqueta: null, detalle: '' }
                return donde < 0 ? [...antes, nueva] : [...antes.slice(0, donde + 1), nueva, ...antes.slice(donde + 1)]
              })
              requestAnimationFrame(() => document.getElementById(`ficha-detalle-${claveNueva}`)?.focus())
            }}
          >
            <Plus aria-hidden className="size-3.5" />
            Agregar una línea
          </Boton>
          <Boton type="button" variante="fantasma" tamano="sm" onClick={() => alQuitar(`Se quitó la sección ${nombre || 'sin título'}.`, claves, 'ficha')}>
            Quitar la sección
          </Boton>
        </div>
      </div>
    </Pliegue>
  )
})

const LineaDeLaFicha = memo(function LineaDeLaFicha({
  linea,
  seccion,
  alCambiar,
  alQuitar,
  intentado,
}: {
  linea: Linea
  /** La clave de su sección, donde se dice «Se quitó…». */
  seccion: string
  alCambiar: (cambio: (antes: Linea[]) => Linea[]) => void
  alQuitar: (texto: string, claves: Set<string>, donde: string) => void
  intentado: boolean
}) {
  const poner = (cambio: Partial<Linea>) => alCambiar((antes) => antes.map((l) => (l.clave === linea.clave ? { ...l, ...cambio } : l)))
  const id = `ficha-detalle-${linea.clave}`
  const falta = intentado && !linea.detalle.trim()
  return (
    // En el teléfono el título y la ✕ van en un renglón y el detalle debajo, a lo ancho.
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-start" data-linea-de-ficha>
      <Entrada
        aria-label="Título de la línea (opcional)"
        placeholder="Título (opcional)"
        value={linea.etiqueta ?? ''}
        maxLength={120}
        onChange={(e) => poner({ etiqueta: e.target.value })}
      />
      <Boton
        type="button"
        variante="fantasma"
        tamano="icono"
        aria-label={linea.etiqueta ? `Quitar la línea «${linea.etiqueta}»` : 'Quitar esta línea'}
        onClick={() => alQuitar(linea.etiqueta ? `Se quitó la línea «${recortar(linea.etiqueta, 40)}».` : 'Se quitó una línea.', new Set([linea.clave]), seccion)}
        className="justify-self-end sm:order-last"
      >
        <X aria-hidden className="size-4" />
      </Boton>
      <div className="col-span-2 space-y-1 sm:col-span-1">
        <AreaTexto
          id={id}
          aria-label={linea.etiqueta ? `Detalle de «${linea.etiqueta}»` : 'Detalle'}
          placeholder="Qué se fabrica o instala"
          value={linea.detalle}
          maxLength={2000}
          rows={2}
          className="min-h-11 [field-sizing:content]"
          aria-invalid={falta || undefined}
          aria-describedby={falta ? `${id}-falta` : undefined}
          onChange={(e) => poner({ detalle: e.target.value })}
        />
        {falta && (
          <p id={`${id}-falta`} className="text-xs text-peligro">
            Escribe el detalle o quita la línea.
          </p>
        )}
      </div>
    </li>
  )
})

const FilaDeAccesorio = memo(function FilaDeAccesorio({
  numero,
  accesorio,
  alCambiar,
  alQuitar,
  intentado,
}: {
  numero: number
  accesorio: Accesorio
  alCambiar: (cambio: (antes: Accesorio[]) => Accesorio[]) => void
  alQuitar: (texto: string, claves: Set<string>, donde: string) => void
  intentado: boolean
}) {
  const poner = (cambio: Partial<Accesorio>) =>
    alCambiar((antes) => antes.map((a) => (a.clave === accesorio.clave ? { ...a, ...cambio } : a)))
  const id = `acc-${accesorio.clave}`
  const sinDescripcion = intentado && !accesorio.descripcion.trim()
  const malaCantidad = intentado && !cantidadValida(accesorio.cantidad)
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 p-3 sm:grid-cols-[auto_minmax(0,1fr)_5rem_5rem_auto_auto] sm:items-center" data-accesorio>
      <span className="pt-2.5 text-xs text-texto-suave tabular sm:pt-0">{numero}.</span>
      <div className="space-y-1">
        {/* Un renglón que crece: en el teléfono la descripción entera se lee sin desplazar dentro del campo. */}
        <AreaTexto
          id={`acc-descripcion-${accesorio.clave}`}
          aria-label={`Descripción del accesorio ${numero}`}
          placeholder="Descripción"
          value={accesorio.descripcion}
          maxLength={300}
          rows={1}
          aria-invalid={sinDescripcion || undefined}
          aria-describedby={sinDescripcion ? `${id}-falta` : undefined}
          onChange={(e) => poner({ descripcion: e.target.value })}
          className={cn('min-h-11 resize-none [field-sizing:content] sm:min-h-9', !accesorio.incluye && 'text-texto-suave line-through')}
        />
        {sinDescripcion && (
          <p id={`${id}-falta`} className="text-xs text-peligro">
            Escribe la descripción o quita el accesorio.
          </p>
        )}
      </div>
      <Boton
        type="button"
        variante="fantasma"
        tamano="icono"
        aria-label={`Quitar el accesorio ${numero}`}
        onClick={() => alQuitar(accesorio.descripcion.trim() ? `Se quitó el accesorio «${recortar(accesorio.descripcion.trim(), 40)}».` : 'Se quitó un accesorio.', new Set([accesorio.clave]), 'accesorios')}
        className="sm:order-last"
      >
        <X aria-hidden className="size-4" />
      </Boton>
      <div className="col-span-3 grid grid-cols-[5rem_5rem_minmax(0,1fr)] items-center gap-2 sm:contents">
        <Entrada
          id={`acc-cantidad-${accesorio.clave}`}
          aria-label={`Cantidad del accesorio ${numero}`}
          inputMode="decimal"
          value={accesorio.cantidad}
          maxLength={10}
          aria-invalid={malaCantidad || undefined}
          aria-describedby={malaCantidad ? `${id}-cantidad` : undefined}
          onChange={(e) => poner({ cantidad: e.target.value })}
          className="tabular"
        />
        <Entrada
          aria-label={`Unidad del accesorio ${numero}`}
          value={accesorio.unidad}
          maxLength={20}
          onChange={(e) => poner({ unidad: e.target.value })}
        />
        <label htmlFor={`${id}-incluye`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-texto sm:min-h-9">
          <input
            id={`${id}-incluye`}
            type="checkbox"
            checked={accesorio.incluye}
            onChange={(e) => poner({ incluye: e.target.checked })}
            className="size-4 accent-[var(--acento)]"
          />
          Incluye
        </label>
        {malaCantidad && (
          <p id={`${id}-cantidad`} className="col-span-3 text-xs text-peligro sm:order-last sm:col-span-full">
            La cantidad va mayor que cero y con hasta dos decimales, como 1 o 2.50.
          </p>
        )}
      </div>
    </li>
  )
})

/** «Agregar una sección»: el título primero, y la sección nace con una línea vacía. */
function NuevaSeccion({ alAgregar }: { alAgregar: (nombre: string) => void }) {
  const [nombre, setNombre] = useState('')
  const agregar = () => {
    const limpio = nombre.trim().toLocaleUpperCase('es-PE')
    if (!limpio) return
    alAgregar(limpio)
    setNombre('')
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <Campo etiqueta="Agregar una sección" htmlFor="crear-nueva-seccion" className="flex-1">
        <Entrada
          id="crear-nueva-seccion"
          value={nombre}
          maxLength={120}
          placeholder="PINTURA, SISTEMA ELÉCTRICO…"
          autoCapitalize="characters"
          onChange={(e) => setNombre(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              agregar()
            }
          }}
        />
      </Campo>
      <Boton type="button" variante="contorno" onClick={agregar} disabled={!nombre.trim()}>
        <Plus aria-hidden className="size-3.5" />
        Agregar
      </Boton>
    </div>
  )
}
