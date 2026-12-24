'use client'

import { FileCheck2, Plus, X } from 'lucide-react'
import { useRef, useState, type ClipboardEvent, type ComponentProps } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import {
  campoDelComprobante,
  esLlegada,
  esLoMismo,
  juntarConLoDeAhora,
  LLEGADA,
  LLEGADAS,
  loQueSeQuita,
  separarComprobantes,
  type Llegada,
  type LoAnotado,
} from '@/lib/dominio/control-de-compras'
import { motivoDelFallo, useCursorAlRechazo, useEnvio } from '@/lib/envio'

import { anotarDocumentosRecibidos, leerRecepcionDeAhora, type RecepcionDeAhora } from './acciones'
import { useLoUltimoAnotado } from './lo-que-salio'

const CAMBIO_DESPUES = /cambió después de que lo abriste/
/** El tope de la base (`anotar_documentos_recibidos`). */
const HASTA = 10

type FilaDeFactura = { clave: string; numero: string; nueva?: boolean }

/** Un campo por comprobante anotado; sin ninguno, uno vacío. */
const filasDe = (facturas: string[]): FilaDeFactura[] =>
  (facturas.length > 0 ? facturas : ['']).map((numero, i) => ({ clave: `f${i}`, numero }))

/** De qué campo es el rechazo de la base, para decirlo en su campo y llevar el cursor ahí. */
function campoDelRechazo(error: string | null): 'factura' | 'guia' | 'llegada' | 'observacion' | null {
  // Lo que anotó otra pantalla se dice en el aviso de abajo, aunque nombre el comprobante.
  if (!error || CAMBIO_DESPUES.test(error)) return null
  if (/comprobante/i.test(error)) return 'factura'
  if (/La guía va/i.test(error)) return 'guia'
  if (/local o enviado/i.test(error)) return 'llegada'
  if (/observación/i.test(error)) return 'observacion'
  return null
}

/** Lo anotado, como va en los campos de la ventana. */
const enCampos = (r: Omit<RecepcionDeAhora, 'factura' | 'mostrado'>): LoAnotado => ({
  facturas: r.facturas,
  sinComprobante: r.sinComprobante,
  guia: r.guia ?? '',
  llegada: r.llegada ?? '',
  observacion: r.observacion ?? '',
})

/** Lo que hay anotado, en una frase, para compararlo con lo escrito. */
function enUnaFrase(r: RecepcionDeAhora): string {
  return [
    r.sinComprobante
      ? 'caja chica, sin comprobante'
      : `${r.facturas.length > 1 ? 'facturas' : 'factura'} ${r.facturas.join(' / ') || 'sin anotar'}`,
    `guía ${r.guia ?? 'sin anotar'}`,
    r.llegada && `producto ${LLEGADA[r.llegada].toLowerCase()}`,
    r.observacion ? `nota «${r.observacion}»` : 'sin nota',
  ]
    .filter(Boolean)
    .join(', ')
}

/** «la guía T001-1», «la guía T001-1 y la nota «…»». */
const enumerar = (cosas: string[]) => (cosas.length > 1 ? `${cosas.slice(0, -1).join(', ')} y ${cosas.at(-1)}` : cosas[0])

/**
 * El número de un comprobante y, desde el segundo, su «Quitar» al lado. Es el
 * hijo de `Campo`: lo que el campo describe pasa a la entrada, no al botón.
 */
function NumeroDeFactura({
  alQuitar,
  nombre,
  ...entrada
}: ComponentProps<typeof Entrada> & { alQuitar?: () => void; nombre: string }) {
  return (
    <div className="flex gap-2">
      <Entrada {...entrada} name="factura" autoComplete="off" autoCapitalize="characters" maxLength={300} className="min-w-0 flex-1" />
      {alQuitar && (
        <Boton type="button" variante="fantasma" tamano="icono" disabled={entrada.disabled} aria-label={`Quitar ${nombre}`} onClick={alQuitar}>
          <X aria-hidden className="size-4" />
        </Boton>
      )}
    </div>
  )
}

/**
 * La casilla «Recepción de Almacén» del CONTROL DE FACTURAS, con el número: las
 * facturas y la guía que trajo el proveedor (o que es de caja chica, sin
 * comprobante), si es local o enviado, y la nota de la fila. Corrige lo
 * que la fila muestra, así que espera a que la pantalla se ponga al día; y
 * manda cuándo cambió esa fila, para no pisar lo que otra pantalla anotó.
 */
export function AnotarRecibido({
  tipo,
  ordenId,
  nombre,
  compra,
  proveedor,
  monto,
  facturas,
  sinComprobante,
  guia,
  llegada,
  observacion,
  mostrado,
  lista,
  tras,
  ver,
}: {
  tipo: 'OC' | 'OS'
  ordenId: string
  /** Cómo se nombra la orden: «OC-0001-MW», «OS-001-MW». */
  nombre: string
  /** Lo que se compró, para no anotar en la fila equivocada. */
  compra: string | null
  proveedor: string | null
  /** El monto ya escrito con su moneda. */
  monto: string | null
  facturas: string[]
  /** Almacén la marcó de caja chica, sin comprobante. */
  sinComprobante: boolean
  guia: string | null
  llegada: Llegada | null
  observacion: string | null
  /** Cuándo cambió la fila que se muestra, como la dio la base; vacío si no hay. */
  mostrado: string | null
  /** La vista, el día y la búsqueda de la lista, la fila de arriba y adónde se ve esta compra: para decir que se guardó si su fila sale de ahí. */
  lista: string
  tras: string | null
  ver: string
}) {
  const [abierta, setAbierta] = useState(false)
  const [listo, setListo] = useState<{ texto: string; n: number } | null>(null)
  const [, setUltima] = useLoUltimoAnotado(lista)
  const [filas, setFilas] = useState(() => filasDe(facturas))
  const enLaFila = enCampos({ facturas, sinComprobante, guia, llegada, observacion })
  const [campos, setCampos] = useState(enLaFila)
  // Lo anotado sobre lo que se está escribiendo: lo que mostraba la fila o, tras
  // «Ver lo de ahora», lo que se leyó.
  const [base, setBase] = useState(enLaFila)
  // Cuándo cambió eso, que es lo que se manda: con el de la fila, una pantalla que
  // se ponía al día con la ventana ya abierta mandaba la versión nueva con los
  // campos de antes, y guardar borraba lo de la otra persona sin aviso.
  const [version, setVersion] = useState(mostrado)
  const escribir = (cambio: Partial<LoAnotado>) => setCampos((c) => ({ ...c, ...cambio }))
  const cajaChica = campos.sinComprobante
  const escrito: LoAnotado = { ...campos, facturas: filas.map((f) => f.numero) }
  // Lo que salió en el último envío: el rechazo nombra un número, y su campo es
  // el que lo llevaba entonces, aunque ya lo estén corrigiendo.
  const [enviadas, setEnviadas] = useState<FilaDeFactura[]>([])
  // Y todo lo que se mandó: si no llegó la respuesta y la fila, puesta al día,
  // dice eso mismo, entró. Es lo propio, no de otra pantalla: corregirlo no choca.
  const [enviado, setEnviado] = useState<LoAnotado | null>(null)
  const entroLoMio = enviado !== null && mostrado !== version && esLoMismo(enLaFila, enviado)
  const laVersion = entroLoMio ? mostrado : version
  const laBase = entroLoMio ? enLaFila : base
  const { alEnviar, enviando, error } = useEnvio(
    anotarDocumentosRecibidos,
    (r) => {
      setAbierta(false)
      const texto = r.mensaje ?? 'Guardado.'
      setListo((previo) => ({ texto, n: (previo?.n ?? 0) + 1 }))
      setUltima({ id: ordenId, tras, nombre, texto, ver, n: Date.now() })
    },
    { documento: `recepcion:${tipo}:${ordenId}`, corrige: true },
  )
  const delCampo = campoDelRechazo(error)
  const rechazada =
    delCampo === 'factura'
      ? (enviadas[campoDelComprobante(error ?? '', enviadas.map((f) => f.numero))] ?? enviadas.at(-1))?.clave
      : undefined
  useCursorAlRechazo(enviando, delCampo, () =>
    document.getElementById(delCampo === 'factura' ? `factura-${ordenId}-${rechazada}` : `${delCampo}-${ordenId}`),
  )
  const anotado = facturas.length > 0 || sinComprobante || guia !== null || llegada !== null || observacion !== null
  // Con la guía o «local o enviado» ya anotados (también al recibir sin esperar a Logística), lo que falta es la factura: el botón lo dice.
  const faltaLaFactura = facturas.length === 0 && !sinComprobante && (guia !== null || llegada !== null)
  const rotulo = faltaLaFactura ? 'Anotar la factura' : anotado ? 'Corregir' : 'Anotar'
  const descripcion = [compra, proveedor, monto].filter(Boolean).join(' · ')
  // La base dijo que otra pantalla anotó después: se lee lo de ahora de esa
  // fila sin refrescar la lista (en «Pendientes» la fila podía salir y llevarse
  // la ventana con lo escrito). Los campos quedan con lo de las dos
  // (`juntarConLoDeAhora`) y la versión oculta se pone al día, para que guardar
  // después sea una decisión con lo de ahora, y lo que se quita, a la vista.
  const deOtraPantalla = Boolean(error && CAMBIO_DESPUES.test(error))
  // Lo de ahora vale para el envío al que respondió: si otro «Guardar» choca de
  // nuevo, se vuelve a mostrar el rechazo con su botón, aunque diga lo mismo.
  const [envios, setEnvios] = useState(0)
  const [ahora, setAhora] = useState<(RecepcionDeAhora & { delEnvio: number }) | null>(null)
  // Las facturas que se quitan por marcar la caja chica las dice su casilla.
  const seQuita = ahora ? loQueSeQuita({ ...enCampos(ahora), facturas: cajaChica ? [] : ahora.facturas }, escrito) : []
  const [leyendo, setLeyendo] = useState(false)
  // Cada vez que se abre: lo que conteste para una ventana ya cerrada no se pone
  // en la siguiente, que volvía con lo cancelado y la versión al día.
  const apertura = useRef(0)
  const [errorAlLeer, setErrorAlLeer] = useState<string | null>(null)
  async function verLoDeAhora() {
    const esta = apertura.current
    setLeyendo(true)
    setErrorAlLeer(null)
    try {
      const r = await leerRecepcionDeAhora(tipo, ordenId)
      if (esta !== apertura.current) return
      if (r.ok && r.datos) {
        const deAhora = enCampos(r.datos)
        const junto = juntarConLoDeAhora(laBase, deAhora, escrito)
        setFilas(filasDe(junto.facturas))
        setCampos(junto)
        setBase(deAhora)
        setVersion(r.datos.mostrado)
        setAhora({ ...r.datos, delEnvio: envios })
      } else setErrorAlLeer(r.ok ? 'No se pudo leer lo de ahora.' : r.error)
    } catch (e) {
      if (esta === apertura.current) setErrorAlLeer(motivoDelFallo(e, 'No se pudo leer lo de ahora. Revisa la conexión y vuelve a tocar.'))
    } finally {
      if (esta === apertura.current) setLeyendo(false)
    }
  }
  // Varias pegadas en un campo vacío van cada una al suyo, donde se leen y se
  // quitan. Si no caben, se queda todo ahí y la base dice cuántas son.
  function pegar(i: number, e: ClipboardEvent<HTMLInputElement>) {
    const numeros = separarComprobantes(e.clipboardData.getData('text'))
    if (numeros.length < 2 || filas[i].numero.trim() !== '' || filas.length - 1 + numeros.length > HASTA) return
    e.preventDefault()
    const nuevas = numeros.slice(1).map((numero) => ({ clave: crypto.randomUUID(), numero }))
    setFilas((fs) => [...fs.slice(0, i), { ...fs[i], numero: numeros[0] }, ...nuevas, ...fs.slice(i + 1)])
  }
  function quitar(i: number) {
    // El cursor pasa al campo de al lado antes de que el suyo se vaya.
    document.getElementById(`factura-${ordenId}-${(filas[i + 1] ?? filas[i - 1])?.clave}`)?.focus()
    setFilas((fs) => fs.filter((_, j) => j !== i))
  }
  return (
    <div className="space-y-1">
      <Boton
        type="button"
        tamano="sm"
        variante="contorno"
        onClick={() => {
          apertura.current += 1
          setLeyendo(false)
          setEnviado(null)
          setListo(null)
          setAhora(null)
          setErrorAlLeer(null)
          setFilas(filasDe(facturas))
          setCampos(enLaFila)
          setBase(enLaFila)
          setVersion(mostrado)
          setAbierta(true)
        }}
        aria-label={`${faltaLaFactura ? 'Anotar la factura recibida' : anotado ? 'Corregir lo recibido' : 'Anotar lo recibido'} de ${nombre}`}
      >
        <FileCheck2 aria-hidden className="size-4" />
        {rotulo}
      </Boton>
      <p role="status" className={listo ? 'text-xs text-exito' : 'sr-only'}>
        {listo && <span key={listo.n}>{listo.texto}</span>}
      </p>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Lo que llegó · ${nombre}`}
        descripcion={descripcion || undefined}
        ancho="md"
      >
        <form
          onSubmit={(e) => {
            setEnviadas(filas)
            setEnviado(cajaChica ? { ...escrito, facturas: [] } : escrito)
            setVersion(laVersion)
            setBase(laBase)
            setEnvios((n) => n + 1)
            alEnviar(e)
          }}
          className="space-y-4"
        >
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="orden_id" value={ordenId} />
          <input type="hidden" name="mostrado" value={laVersion ?? ''} />
          {/* La ventana de una pestaña de antes no lo trae: manda una sola factura. */}
          <input type="hidden" name="ventana" value="varias-facturas" />
          <p className="text-sm text-texto-suave">
            Anota el comprobante y la guía que trajo el proveedor, como están impresos. Si te equivocaste de fila, borra el
            número y guarda.
          </p>
          {/* También mientras se lee lo de ahora: lo que se escribiera entonces se perdería al juntarlo. */}
          <fieldset disabled={enviando || leyendo} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-3">
                {filas.map((f, i) => (
                  <Campo
                    key={f.clave}
                    etiqueta={i === 0 ? 'Factura o comprobante' : `Factura o comprobante ${i + 1}`}
                    htmlFor={`factura-${ordenId}-${f.clave}`}
                    ayuda={i === 0 ? 'Serie de 4 y número: F001-0123, E001-45; en papel, 0001-123.' : undefined}
                    ayudaEnIcono={false}
                    error={!cajaChica && rechazada === f.clave ? (error ?? undefined) : undefined}
                  >
                    <NumeroDeFactura
                      id={`factura-${ordenId}-${f.clave}`}
                      // Marcada de caja chica, va vacía: lo que se ve es lo que se guarda, y al desmarcar vuelve lo escrito.
                      value={cajaChica ? '' : f.numero}
                      disabled={cajaChica}
                      placeholder={cajaChica ? 'No lleva' : 'F001-0123'}
                      onChange={(e) => {
                        const numero = e.target.value
                        setFilas((fs) => fs.map((x) => (x.clave === f.clave ? { ...x, numero } : x)))
                      }}
                      onPaste={(e) => pegar(i, e)}
                      autoFocus={f.nueva}
                      alQuitar={i === 0 ? undefined : () => quitar(i)}
                      nombre={f.numero.trim() || `el comprobante ${i + 1}`}
                    />
                  </Campo>
                ))}
                {filas.length < HASTA && (
                  <Boton
                    type="button"
                    variante="contorno"
                    tamano="sm"
                    disabled={cajaChica}
                    onClick={() => setFilas((fs) => [...fs, { clave: crypto.randomUUID(), numero: '', nueva: true }])}
                  >
                    <Plus aria-hidden className="size-3.5" />
                    Agregar otra factura
                  </Boton>
                )}
                <div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-texto">
                    <input
                      type="checkbox"
                      name="sin_comprobante"
                      checked={cajaChica}
                      onChange={(e) => escribir({ sinComprobante: e.target.checked })}
                      aria-describedby={`se-quitan-${ordenId}`}
                      className="size-4 shrink-0 accent-[var(--acento)]"
                    />
                    Caja chica, sin comprobante
                  </label>
                  <p id={`se-quitan-${ordenId}`} role="status" className={cajaChica && laBase.facturas.length > 0 ? 'text-xs text-aviso' : 'sr-only'}>
                    {cajaChica &&
                      laBase.facturas.length > 0 &&
                      (laBase.facturas.length > 1
                        ? `Al guardar se quitan las ${laBase.facturas.length} facturas anotadas.`
                        : 'Al guardar se quita la factura anotada.')}
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <Campo
                  etiqueta="Guía de remisión"
                  htmlFor={`guia-${ordenId}`}
                  ayuda="Vacía si no llegó."
                  ayudaEnIcono={false}
                  error={delCampo === 'guia' ? (error ?? undefined) : undefined}
                >
                  <Entrada
                    id={`guia-${ordenId}`}
                    name="guia"
                    value={campos.guia}
                    onChange={(e) => escribir({ guia: e.target.value })}
                    placeholder="T001-0456"
                    autoComplete="off"
                    autoCapitalize="characters"
                    maxLength={40}
                  />
                </Campo>
                <Campo
                  etiqueta="Producto local o enviado"
                  htmlFor={`llegada-${ordenId}`}
                  error={delCampo === 'llegada' ? (error ?? undefined) : undefined}
                >
                  <Seleccion
                    id={`llegada-${ordenId}`}
                    name="llegada"
                    value={campos.llegada}
                    onChange={(e) => escribir({ llegada: esLlegada(e.target.value) ? e.target.value : '' })}
                  >
                    <option value="">Sin anotar</option>
                    {LLEGADAS.map((l) => (
                      <option key={l} value={l}>
                        {LLEGADA[l]}
                      </option>
                    ))}
                  </Seleccion>
                </Campo>
              </div>
            </div>
            <Campo
              etiqueta="Observación"
              htmlFor={`observacion-${ordenId}`}
              ayuda="Falta guía, nota de crédito, quién la recogió."
              ayudaEnIcono={false}
              error={delCampo === 'observacion' ? (error ?? undefined) : undefined}
            >
              <AreaTexto
                id={`observacion-${ordenId}`}
                name="observacion"
                value={campos.observacion}
                onChange={(e) => escribir({ observacion: e.target.value })}
                rows={2}
                maxLength={500}
                aria-invalid={delCampo === 'observacion' || undefined}
              />
            </Campo>
          </fieldset>
          {error && !delCampo && deOtraPantalla && ahora && (enviando || ahora.delEnvio === envios) ? (
            <div className="space-y-1">
              <AvisoEnfocado key={ahora.mostrado ?? 'nada'} aviso>
                Ahora dice: {enUnaFrase(ahora)}. Arriba quedó junto con lo que escribiste: revísalo y guarda.
              </AvisoEnfocado>
              {seQuita.length > 0 && (
                <p className="text-sm text-texto">
                  Al guardar {seQuita.length > 1 || seQuita[0].startsWith('las ') ? 'se quitan' : 'se quita'} {enumerar(seQuita)}.
                </p>
              )}
            </div>
          ) : (
            error &&
            !delCampo && (
              <div className="space-y-2">
                <AvisoEnfocado rol="alert">{error}</AvisoEnfocado>
                {deOtraPantalla && (
                  <Boton type="button" variante="secundario" tamano="sm" cargando={leyendo} onClick={verLoDeAhora}>
                    Ver lo de ahora
                  </Boton>
                )}
                {errorAlLeer && <p className="text-xs text-peligro">{errorAlLeer}</p>}
              </div>
            )
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" disabled={enviando} onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando} disabled={leyendo}>
              Guardar
            </Boton>
          </div>
        </form>
      </Ventana>
    </div>
  )
}
