'use client'

import { Ban, Check, FilePlus2, RotateCcw, Wallet, X } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState, type FormEvent, type MouseEvent } from 'react'

import { EstadoDelEnvio, loQueDiceElEnvio, useFotosDelEnvio, useLoQueDiceLaVentana } from '@/components/avance/selector-fotos'
import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { useSubirLoJusto } from '@/components/estructura/a-la-vista'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoTributo } from '@/lib/archivos-tributos'
import { SALVO_LO_ANOTADO, type CuentaParaPagar } from '@/lib/dominio/caja'
import { MAXIMO_MB_SUBCONTRATOS } from '@/lib/dominio/subcontratos'
import {
  BUCKET_TRIBUTOS,
  compensableDesde,
  laDelMismoComprobante,
  laDelMismoMes,
  mesAnterior,
  mesSiguiente,
  porQueNoSeCompensaAun,
  rutaDeLaOrden,
  seCompensaConRetenciones,
  sigueSinPagarse,
  SI_TU_TAMBIEN_LA_PAGASTE,
  siYaLaPagoOtro,
  sinDeclaracion,
  textosDeLaOrden,
  tributoEnTexto,
  TRIBUTOS,
  type OtraOrden,
} from '@/lib/dominio/tributos'
import { useEnvio, useIdDelEnvio } from '@/lib/envio'
import { olvidarLoGuardado, useClavesConAlgo, useEstadoCompartido } from '@/lib/estado-compartido'
import { fecha, moneda, sumarDias } from '@/lib/format'
import { cn } from '@/lib/utils'

import { anularOrden, anularPagoDeOrden, decidirOrden, emitirOrden, pagarOrden } from './acciones'

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'
const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/** El archivo del campo, o `null` si no eligieron ninguno. Se saca del FormData: a la acción viaja solo su ruta. */
function sacarArchivo(datos: FormData, campo: 'archivo' | 'comprobante' = 'archivo'): File | null {
  const archivo = datos.get(campo)
  datos.delete(campo)
  return archivo instanceof File && archivo.name !== '' ? archivo : null
}

/**
 * Lo último que se hizo con una orden, en el renglón de estado del encabezado:
 * al decidirla o anularla, su fila se va de la lista con lo que dijera ella.
 */
const AVISO = 'tributos:aviso'
type Aviso = { mensaje: string; numero?: string; emitida?: string }

/** El envío de «Emitir orden de pago»: el botón y el renglón de estado lo comparten. */
const CLAVE_NUEVA = 'tributos:nueva'
const ID_DEL_ESTADO = 'estado-de-la-orden-de-tributo'

export function EstadoDeLasOrdenes() {
  const [aviso] = useEstadoCompartido<Aviso | null>(AVISO, null)
  const { desenlace, sigue } = useLoQueDiceLaVentana(CLAVE_NUEVA)
  return (
    <>
      <p role="status" className={aviso ? 'text-sm text-exito' : 'sr-only'} data-aviso-tributos>
        {aviso?.numero && <span className="tabular">{aviso.numero} · </span>}
        {aviso?.mensaje}
        {aviso?.emitida && (
          <>
            {' '}
            <Link href={rutaDeLaOrden(aviso.emitida)} className="font-medium underline underline-offset-2">
              Ver la orden
            </Link>
          </>
        )}
      </p>
      <EstadoDelEnvio id={ID_DEL_ESTADO} sigue={sigue} desenlace={desenlace} registro="La orden" femenino className="text-sm" />
    </>
  )
}

/** El envío de cada orden: lo comparten su botón y, donde el botón no está, el encabezado. */
const claveDelPago = (ordenId: string) => `tributos:paga:${ordenId}`
const claveDeLaReemision = (ordenId: string) => `tributos:corrige:${ordenId}`
/** Cómo terminó el último envío de una ventana: se calla cuando deja de ser cierto o la persona lo quita. */
const olvidarElDesenlace = (clave: string) => olvidarLoGuardado(`${clave}:desenlace`)

/** Una orden que en la pestaña que se ve no tiene el botón de su envío, y en qué quedó. */
export type OrdenSinBoton = { id: string; numero: string; va?: 'ANULADA' | 'PAGADA' }

/**
 * Lo que ningún botón de la pestaña que se ve puede decir de un pago o de una
 * reemisión: que sigue en camino o que no entró. Su botón se va con la orden que
 * otra persona anuló, pagó o volvió a emitir mientras iba, y no está en las
 * otras pestañas. Tesorería pagaba en el banco una orden ya pagada y nada decía
 * que aquí su pago no quedó (lo encontraron los tres auditores de los avisos al
 * salir de la pantalla). Se queda hasta que se quita: «Recarga la pantalla», que pedía el
 * motivo, se llevaba el único rastro.
 */
export function EnviosSinBoton({ pagos, emisiones }: { pagos: OrdenSinBoton[]; emisiones: OrdenSinBoton[] }) {
  const envios = [
    ...pagos.map((orden) => ({ orden, clave: claveDelPago(orden.id), registro: `El pago de la orden ${orden.numero}`, pago: true })),
    ...emisiones.map((orden) => ({ orden, clave: claveDeLaReemision(orden.id), registro: `La nueva emisión de la orden ${orden.numero}`, pago: false })),
  ]
  const conAlgo = new Set(useClavesConAlgo(envios.flatMap(({ clave }) => [`${clave}:desenlace`, `${clave}:sigue`])))
  const hay = envios.filter(({ clave }) => conAlgo.has(`${clave}:desenlace`) || conAlgo.has(`${clave}:sigue`))
  // Al volver a la pestaña la página se pone al día con la lista bajada: el aviso nacía debajo de la barra.
  const region = useRef<HTMLDivElement>(null)
  useSubirLoJusto(region, [...conAlgo].sort().join(' '))
  return (
    <div
      ref={region}
      role="status"
      aria-atomic="false"
      className={hay.length > 0 ? 'w-full space-y-2 text-left [:not(.sr-only)~&]:mt-1' : 'sr-only'}
      data-envios-sin-boton
    >
      {hay.map((envio) => (
        <EnvioSinBoton key={envio.clave} {...envio} />
      ))}
    </div>
  )
}

/** Quita el aviso, y el cursor pasa al de otra orden o a la pantalla: con el botón que se va, caía fuera de ella. */
function quitarElAviso(e: MouseEvent<HTMLButtonElement>, clave: string) {
  const otros = [...(e.currentTarget.closest('[data-envios-sin-boton]')?.querySelectorAll('button') ?? [])].filter((b) => b !== e.currentTarget)
  const sigue = otros.find((b) => e.currentTarget.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ?? otros.at(-1) ?? e.currentTarget.closest('main')
  sigue?.focus({ preventScroll: true })
  olvidarElDesenlace(clave)
}

function EnvioSinBoton({ orden, clave, registro, pago }: { orden: OrdenSinBoton; clave: string; registro: string; pago: boolean }) {
  const { desenlace, sigue } = useLoQueDiceLaVentana(clave)
  // Ya pagada, el motivo no vale: «vuelve a enviarlo», el de la sesión cerrada, mandaba a registrar otro pago.
  const yaPagada = pago && desenlace?.tono === 'no-entro' && orden.va === 'PAGADA'
  const { estado, alerta } = loQueDiceElEnvio({
    sigue,
    desenlace: yaPagada ? { ...desenlace, motivo: 'la orden ya figura pagada.' } : desenlace,
    registro,
    femenino: !pago,
    lejos: true,
  })
  // El egreso de la caja no quedó: si el dinero ya salió, alguien tiene que saberlo.
  const loQueToca = !pago
    ? ''
    : alerta && orden.va === 'ANULADA'
      ? 'Si el dinero ya salió del banco, avísale a Contabilidad.'
      : yaPagada
        ? SI_TU_TAMBIEN_LA_PAGASTE
        : ''
  return (
    <div
      className={cn('flex items-center gap-3 rounded-[var(--radius-base)] px-3 py-1.5', alerta ? 'bg-peligro-suave' : sigue ? 'bg-superficie-2' : 'bg-info-suave')}
      data-envio-sin-boton={orden.numero}
    >
      <p className="min-w-0 flex-1 text-sm text-texto text-pretty">
        <span className={alerta ? 'font-medium text-peligro' : 'font-medium'}>{alerta || estado}</span>
        {loQueToca && ` ${loQueToca}`}
        {!sigue && (
          <>
            {' '}
            <Link href={rutaDeLaOrden(orden.id)} className="font-medium text-acento underline underline-offset-2">
              Ver la orden
            </Link>
          </>
        )}
      </p>
      {!sigue && (
        <Boton type="button" variante="fantasma" tamano="icono" aria-label={`Quitar el aviso de la orden ${orden.numero}`} onClick={(e) => quitarElAviso(e, clave)}>
          <X aria-hidden className="size-4" />
        </Boton>
      )}
    </div>
  )
}

/** La orden que Gerencia rechazó: la nueva sale con sus datos, para cambiar lo que estaba mal. */
export type OrdenRechazada = {
  id: string
  numero: string
  tributo: string
  detalle: string | null
  periodo: string
  monto: number
  vence: string
  nota: string | null
  motivo: string | null
}

/** Emite la orden. Si reemplaza a una rechazada, el «no se registró» de su «Volver a emitir» ya no va. */
async function emitir(datos: FormData): Promise<ResultadoAccion> {
  const r = await emitirOrden(null, datos)
  const rechazada = String(datos.get('corrige') ?? '')
  if (r.ok && rechazada) olvidarElDesenlace(claveDeLaReemision(rechazada))
  return r
}

/**
 * Contabilidad emite la orden de pago de un tributo: cuál es, el mes, el monto,
 * cuándo vence y la declaración. La que se compensó con retenciones lleva además
 * su comprobante y queda cerrada. Con `corrige`, es la que reemplaza a una que
 * Gerencia rechazó. El envío y su id viven aquí y no en la ventana: tras «No
 * llegó la respuesta», volver a abrirla pregunta si aquella entró; y cerrada en
 * vuelo, junto al botón se dice cómo terminó (`useFotosDelEnvio`, sin fotos).
 */
export function EmitirOrden({
  hoy,
  vigentes,
  rechazadas = [],
  corrige,
}: {
  hoy: string
  vigentes: OtraOrden[]
  /** Las que Gerencia rechazó y nadie volvió a emitir, la última primero: la ventana pregunta si la nueva reemplaza a la del mismo tributo y mes. */
  rechazadas?: OtraOrden[]
  corrige?: OrdenRechazada
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [, setAviso] = useEstadoCompartido<Aviso | null>(AVISO, null)
  const id = useIdDelEnvio('orden_tributo', undefined, corrige?.id ?? 'nueva')
  const envio = useFotosDelEnvio(BUCKET_TRIBUTOS, corrige ? claveDeLaReemision(corrige.id) : CLAVE_NUEVA, corrige ? undefined : ID_DEL_ESTADO, { guardar: true })
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    envio.conFotos(async (_previo: unknown, datos: FormData): Promise<ResultadoAccion> => {
      const archivo = sacarArchivo(datos)
      if (!archivo) return { ok: false, error: 'Adjunta el documento que dice el monto.' }
      const compensada = datos.get('forma') === 'retenciones'
      const comprobante = sacarArchivo(datos, 'comprobante')
      if (compensada && !comprobante) return { ok: false, error: 'Adjunta el comprobante de la compensación.' }
      id.salio()
      const carpeta = String(datos.get('id'))
      return subirArchivoTributo(carpeta, archivo, (ruta) => {
        datos.set('ruta', ruta)
        if (!compensada || !comprobante) return emitir(datos)
        // Si la orden no entra, cada subida retira su archivo: primero este, después la declaración.
        return subirArchivoTributo(carpeta, comprobante, (rutaDelComprobante) => {
          datos.set('compensacion_ruta', rutaDelComprobante)
          return emitir(datos)
        })
      })
    }),
    (r) => {
      const emitida = id.id
      id.otro()
      // «…usa «Volver a emitir» en ella»: hecho, el rechazo de la otra ventana ya no va.
      olvidarElDesenlace(CLAVE_NUEVA)
      if (!envio.seCerroAlEnviar()) setAbierta(false)
      setAviso({ mensaje: r.mensaje ?? 'Orden emitida.', emitida: emitida ?? undefined })
    },
    { alYaEntrar: id.otro },
  )
  function cerrar() {
    envio.cerrar()
    setAbierta(false)
  }
  const ocupado = envio.sigue || (enviando && !abierta)
  return (
    <>
      <Boton
        type="button"
        tamano={corrige ? 'sm' : 'md'}
        ocupado={ocupado}
        aria-describedby={envio.sigue ? envio.idDelEstado : undefined}
        onClick={() => {
          limpiar()
          setAviso(null)
          envio.abrir()
          id.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-emitir-orden={corrige?.numero ?? ''}
      >
        {!ocupado && (corrige ? <RotateCcw aria-hidden className="size-4" /> : <FilePlus2 aria-hidden className="size-4" />)}
        {corrige ? 'Volver a emitir' : 'Emitir orden de pago'}
      </Boton>
      {corrige && (
        <EstadoDelEnvio
          id={envio.idDelEstado}
          sigue={envio.sigue}
          desenlace={envio.desenlace}
          registro="La orden"
          femenino
          className="order-last basis-full md:text-right"
        />
      )}
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={corrige ? `Volver a emitir la orden ${corrige.numero}` : 'Emitir una orden de pago de tributos'}
        descripcion={
          corrige
            ? `Gerencia la rechazó: «${corrige.motivo ?? ''}». La nueva toma otro número y la reemplaza.`
            : 'Copia los datos de la declaración, la cuota o el recibo, y adjunta el documento. Gerencia la aprueba y Tesorería la paga; la que compensaste con retenciones la cierras tú.'
        }
        ancho="md"
      >
        <EnvioAnterior texto={id.anterior} />
        {id.id && (
          <FormularioOrden
            key={`${vez}:${id.id}`}
            id={id.id}
            hoy={hoy}
            vigentes={vigentes}
            rechazadas={rechazadas}
            corrige={corrige}
            alEnviar={alEnviar}
            enviando={enviando}
            error={error}
            alCancelar={cerrar}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioOrden({
  id,
  hoy,
  vigentes,
  rechazadas,
  corrige,
  alEnviar,
  enviando,
  error,
  alCancelar,
}: {
  id: string
  hoy: string
  vigentes: OtraOrden[]
  rechazadas: OtraOrden[]
  corrige?: OrdenRechazada
  alEnviar: (evento: FormEvent<HTMLFormElement>) => void
  enviando: boolean
  error: string | null
  alCancelar: () => void
}) {
  const [tributo, setTributo] = useState(corrige?.tributo ?? '')
  const [detalle, setDetalle] = useState(corrige?.detalle ?? '')
  // Mientras nadie lo escriba, el que toca: el que ya terminó o, en una cuota, el de ahora.
  const [mesEscrito, setMes] = useState<string | null>(corrige?.periodo.slice(0, 7) ?? null)
  const suelto = sinDeclaracion(tributo)
  const mes = mesEscrito ?? (suelto ? hoy.slice(0, 7) : mesAnterior(hoy))
  // La renta anual se declara del año que ya terminó.
  const [anio, setAnio] = useState(corrige?.periodo.slice(0, 4) ?? String(Number(hoy.slice(0, 4)) - 1))
  const [vence, setVence] = useState(corrige?.vence ?? '')
  const anual = tributo === 'RENTA_ANUAL'
  const textos = textosDeLaOrden(tributo)
  const escrita = { tributo, detalle, mes: anual ? anio : mes }
  // La que Gerencia rechazó de ese tributo y mes: si esta la reemplaza lo dice la
  // persona. De entrada, sí; con otra vigente, esta suele ser por otra parte.
  const rechazada = corrige ? null : laDelMismoMes(escrita, rechazadas)
  // La que se compensó con retenciones no espera pago: la cierra quien la emite.
  const seCompensa = seCompensaConRetenciones(tributo)
  const [forma, setForma] = useState<'tesoreria' | 'retenciones'>('tesoreria')
  const compensada = seCompensa && forma === 'retenciones'
  // Si lo mismo ya salió para que Tesorería lo pague, es la que hay que nombrar: sin anularla, se paga lo compensado.
  const sinPagar = compensada ? laDelMismoMes(escrita, vigentes.filter(sigueSinPagarse)) : null
  const choca = sinPagar ?? laDelMismoMes(escrita, vigentes)
  const [marca, setMarca] = useState<{ de: string; reemplaza: boolean } | null>(null)
  const reemplaza = rechazada !== null && (marca?.de === rechazada.id ? marca.reemplaza : !choca)
  const porOtraParte = Boolean(choca) || (rechazada !== null && !reemplaza)
  const [comprobante, setComprobante] = useState('')
  const repetido = compensada ? laDelMismoComprobante(comprobante, vigentes) : null
  const periodo = anual ? `${anio}-12-01` : /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : null
  const desde = periodo ? compensableDesde(tributo, periodo) : undefined
  const aunNo = compensada && periodo ? porQueNoSeCompensaAun(tributo, periodo, hoy) : null
  const vencida = vence !== '' && vence < hoy && !compensada
  const prefijo = `orden-${id.slice(0, 8)}`
  const esteAnio = Number(hoy.slice(0, 4))

  return (
    <form onSubmit={(e) => alEnviar(e)} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      {(corrige || reemplaza) && <input type="hidden" name="corrige" value={corrige?.id ?? rechazada?.id} />}
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            etiqueta="Tributo"
            htmlFor={`${prefijo}-tributo`}
            requerido
            ayuda={tributo && !seCompensa ? 'No se compensa con retenciones: lo paga Tesorería.' : undefined}
          >
            <Seleccion id={`${prefijo}-tributo`} name="tributo" required value={tributo} onChange={(e) => setTributo(e.target.value)}>
              <option value="">Elige el tributo</option>
              {Object.entries(TRIBUTOS).map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </Seleccion>
          </Campo>
          {anual ? (
            <Campo etiqueta="Año que se declara" htmlFor={`${prefijo}-anio`} requerido>
              <Seleccion id={`${prefijo}-anio`} name="anio" required value={anio} onChange={(e) => setAnio(e.target.value)} className="tabular">
                {Array.from({ length: 10 }, (_, i) => String(esteAnio - i)).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Seleccion>
            </Campo>
          ) : (
            <Campo etiqueta={textos.mes} htmlFor={`${prefijo}-mes`} requerido>
              {/* El navegador que no tiene calendario de meses lo deja escribir: 2026-12. */}
              <Entrada
                id={`${prefijo}-mes`}
                name="mes"
                type="month"
                required
                pattern="\d{4}-\d{2}"
                placeholder="2026-12"
                max={suelto ? mesSiguiente(hoy) : hoy.slice(0, 7)}
                value={mes}
                onChange={(e) => setMes(e.target.value)}
                className="tabular"
              />
            </Campo>
          )}
          {tributo === 'OTRO' && (
            <Campo
              etiqueta="Qué tributo es y a quién se le paga"
              htmlFor={`${prefijo}-detalle`}
              requerido
              ayuda="Por ejemplo, arbitrios a la municipalidad. El impuesto vehicular se paga desde Control de activos."
              className="sm:col-span-2"
            >
              <Entrada
                id={`${prefijo}-detalle`}
                name="detalle"
                required
                minLength={3}
                maxLength={80}
                value={detalle}
                onChange={(e) => setDetalle(e.target.value)}
                autoComplete="off"
                className="uppercase placeholder:normal-case"
              />
            </Campo>
          )}
        </div>
        {seCompensa && (
          <fieldset data-como-se-paga>
            <legend className="mb-2 text-sm font-medium text-texto">Cómo se paga</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={OPCION}>
                <input type="radio" name="forma" value="tesoreria" checked={!compensada} onChange={() => setForma('tesoreria')} className={RADIO} />
                <span>
                  <span className="font-medium">Lo paga Tesorería</span>
                  <span className="block text-xs text-texto-suave">Gerencia aprueba la orden y Tesorería la paga desde una cuenta, también la de detracciones.</span>
                </span>
              </label>
              <label className={OPCION}>
                <input type="radio" name="forma" value="retenciones" checked={compensada} onChange={() => setForma('retenciones')} className={RADIO} />
                <span>
                  <span className="font-medium">Ya lo compensé con retenciones</span>
                  <span className="block text-xs text-texto-suave">
                    {tributo === 'OTRO' && 'Solo si lo cobra SUNAT, como una multa. '}No sale dinero: la cierras tú con su comprobante. Gerencia recibe el aviso.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            etiqueta={compensada ? 'Monto compensado' : 'Monto a pagar'}
            htmlFor={`${prefijo}-monto`}
            requerido
            ayuda={compensada ? 'En soles, lo que cubrieron las retenciones. Si queda un saldo, va en otra orden.' : textos.monto}
            ayudaEnIcono={compensada ? false : undefined}
          >
            <Entrada
              id={`${prefijo}-monto`}
              name="monto"
              type="number"
              inputMode="decimal"
              min={0.01}
              max={9999999.99}
              step="0.01"
              required
              defaultValue={corrige?.monto ?? ''}
              className="tabular"
            />
          </Campo>
          <Campo etiqueta="Vence" htmlFor={`${prefijo}-vence`} requerido ayuda={textos.vence}>
            <Entrada
              id={`${prefijo}-vence`}
              name="vence"
              type="date"
              required
              max={sumarDias(hoy, 366)}
              value={vence}
              onChange={(e) => setVence(e.target.value)}
            />
          </Campo>
        </div>
        <p role="status" className={vencida ? 'text-xs text-aviso' : 'sr-only'} data-ya-vencio>
          {vencida && 'Ese día ya pasó: la orden sale vencida.'}
        </p>
        <Campo etiqueta={textos.documento} htmlFor={`${prefijo}-archivo`} requerido>
          <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
        </Campo>
        {/* Escondido y apagado sin quitarlo: cambiar de opción no borra lo escrito, y lo apagado no viaja ni se exige. */}
        <fieldset hidden={!compensada} disabled={!compensada} className="min-w-0 space-y-4" data-compensacion>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              etiqueta="Día en que se compensó"
              htmlFor={`${prefijo}-compensada`}
              requerido
              error={aunNo ?? undefined}
              ayuda="El que dice el comprobante."
            >
              {/* Sin día que sirva, el envío se queda aquí con el porqué, antes de subir los archivos. */}
              <Entrada
                id={`${prefijo}-compensada`}
                ref={(campo) => campo?.setCustomValidity(aunNo ?? '')}
                name="compensada_el"
                type="date"
                required
                min={aunNo ? undefined : desde}
                max={hoy}
              />
            </Campo>
            <Campo etiqueta="N.º del comprobante" htmlFor={`${prefijo}-numero`} requerido ayuda="El número de orden de SUNAT o el de la resolución.">
              <Entrada
                id={`${prefijo}-numero`}
                name="compensacion_numero"
                required
                maxLength={60}
                value={comprobante}
                onChange={(e) => setComprobante(e.target.value)}
                autoComplete="off"
                className="tabular uppercase"
              />
            </Campo>
          </div>
          <p role="status" className={repetido ? 'text-xs text-aviso' : 'sr-only'} data-comprobante-repetido>
            {repetido && (
              <>
                Ese número ya está en la orden <span className="tabular">{repetido.numero}</span>, {tributoEnTexto(repetido)}. Sigue solo si el mismo comprobante
                cubre las dos.
              </>
            )}
          </p>
          <Campo
            etiqueta="Comprobante de la compensación"
            htmlFor={`${prefijo}-comprobante`}
            requerido
            ayuda="Si la compensación sale en la misma declaración, adjúntala también aquí."
            ayudaEnIcono={false}
          >
            <ElegirArchivo id={`${prefijo}-comprobante`} name="comprobante" accept={ACEPTA} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
          </Campo>
        </fieldset>
        <div className="space-y-2">
          <p role="status" className={choca || rechazada ? 'text-xs text-aviso' : 'sr-only'} data-ya-hay-orden>
            {choca && (
              <>
                Ya está la orden <span className="tabular">{choca.numero}</span> por <span className="tabular">{moneda(choca.monto)}</span>
                {choca.enQueVa === 'COMPENSADA' && ', compensada con retenciones'}
                {sinPagar && ', que sigue por pagar. Si es la misma que compensaste, anúlala primero para que Tesorería no la pague'}.{' '}
              </>
            )}
            {rechazada && (
              <>
                Gerencia rechazó la orden <span className="tabular">{rechazada.numero}</span> por <span className="tabular">{moneda(rechazada.monto)}</span>.{' '}
              </>
            )}
            {porOtraParte && 'Si esta es por otra parte (un saldo, los intereses, una rectificatoria), dilo en la nota.'}
            {reemplaza && !choca && 'Si esta es por otra parte (un saldo, los intereses, una rectificatoria), quita la marca y dilo en la nota.'}
          </p>
          {rechazada && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-texto sm:min-h-0">
              <input
                type="checkbox"
                checked={reemplaza}
                onChange={(e) => setMarca({ de: rechazada.id, reemplaza: e.target.checked })}
                className="size-4 accent-[var(--acento)]"
                data-reemplaza
              />
              <span>
                Esta reemplaza a la <span className="tabular">{rechazada.numero}</span>
              </span>
            </label>
          )}
          <Campo etiqueta="Nota" htmlFor={`${prefijo}-nota`} requerido={porOtraParte} ayuda={porOtraParte ? undefined : compensada ? 'Solo si Gerencia tiene que saber algo más.' : 'Si se paga con la cuenta de detracciones, dilo aquí.'}>
            <Entrada
              id={`${prefijo}-nota`}
              name="nota"
              required={porOtraParte}
              maxLength={300}
              defaultValue={corrige?.nota ?? ''}
              autoComplete="off"
              className="uppercase"
            />
          </Campo>
        </div>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto={compensada ? 'Emitir y cerrar la orden' : 'Emitir orden de pago'} />
    </form>
  )
}

/** Lo que cada ventana dice de la orden: su número, qué se paga y cuánto. */
type DatosDeLaOrden = { id: string; numero: string; texto: string; monto: number }

/** Gerencia aprueba o rechaza. Corrige lo que la fila muestra: la ventana espera a la pantalla al día. */
export function DecidirOrden({ orden, vence, vencida, nota }: { orden: DatosDeLaOrden; vence: string; vencida: boolean; nota: string | null }) {
  const [abierta, setAbierta] = useState<'aprobar' | 'rechazar' | null>(null)
  const [, setAviso] = useEstadoCompartido<Aviso | null>(AVISO, null)
  const { alEnviar, enviando, error } = useEnvio(
    decidirOrden,
    (r) => {
      setAbierta(null)
      setAviso({ mensaje: r.mensaje ?? 'Decisión guardada.', numero: orden.numero })
    },
    { corrige: true },
  )
  const aprobar = abierta === 'aprobar'
  function abrir(que: 'aprobar' | 'rechazar') {
    setAviso(null)
    setAbierta(que)
  }
  return (
    <>
      <Boton type="button" tamano="sm" onClick={() => abrir('aprobar')} data-aprobar-orden={orden.numero}>
        <Check aria-hidden className="size-4" />
        Aprobar
      </Boton>
      <Boton type="button" tamano="sm" variante="contornoPeligro" onClick={() => abrir('rechazar')} data-rechazar-orden={orden.numero}>
        <X aria-hidden className="size-4" />
        Rechazar
      </Boton>
      <Ventana
        abierta={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={aprobar ? `Aprobar la orden ${orden.numero}` : `Rechazar la orden ${orden.numero}`}
        descripcion={
          aprobar
            ? `${orden.texto}: ${moneda(orden.monto)}, ${vencida ? 'venció' : 'vence'} el ${fecha(vence)}. Con tu aprobación, Tesorería recibe el aviso para pagarla.`
            : `${orden.texto}: ${moneda(orden.monto)}. Contabilidad recibe tu motivo para emitirla de nuevo; esta no se paga.`
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={orden.id} />
          <input type="hidden" name="decision" value={aprobar ? 'aprobar' : 'rechazar'} />
          {nota && (
            <p className="text-sm text-texto" data-nota-de-la-orden>
              Nota de Contabilidad: {nota}
            </p>
          )}
          {!aprobar && (
            <Campo etiqueta="Por qué la rechazas" htmlFor={`rechazar-${orden.id}`} requerido>
              <AreaTexto id={`rechazar-${orden.id}`} name="motivo" rows={3} required minLength={10} maxLength={500} />
            </Campo>
          )}
          <PieDeVentana
            error={error}
            enviando={enviando}
            alCancelar={() => setAbierta(null)}
            texto={aprobar ? 'Aprobar' : 'Rechazar'}
            variante={aprobar ? 'primario' : 'peligro'}
          />
        </form>
      </Ventana>
    </>
  )
}

/** Contabilidad anula, con su motivo, una orden que todavía no se paga o la que compensó con retenciones. */
export function AnularOrden({ orden, compensada = false }: { orden: DatosDeLaOrden; compensada?: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [, setAviso] = useEstadoCompartido<Aviso | null>(AVISO, null)
  const { alEnviar, enviando, error } = useEnvio(
    anularOrden,
    (r) => {
      setAbierta(false)
      setAviso({ mensaje: r.mensaje ?? 'Orden anulada.', numero: orden.numero })
    },
    { corrige: true },
  )
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="fantasma"
        onClick={() => {
          setAviso(null)
          setAbierta(true)
        }}
        data-anular-orden={orden.numero}
      >
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular la orden ${orden.numero}`}
        descripcion={`${orden.texto}: ${moneda(orden.monto)}. No se borra: queda con su número y su motivo, ${
          compensada ? 'y deja de contar como compensada. Gerencia recibe el aviso.' : 'y ya no se paga.'
        }`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={orden.id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-${orden.id}`} requerido>
            <AreaTexto id={`anular-${orden.id}`} name="motivo" rows={3} required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

/**
 * Tesorería paga la orden entera, desde una cuenta de la caja, y adjunta la
 * constancia. La constancia sube primero y, si el pago no entra, se retira. El
 * envío y su id viven en el botón, como en `EmitirOrden`: cancelada en vuelo, el
 * botón gira y a su lado se dice cómo terminó.
 */
export function PagarOrden({
  orden,
  nota,
  emitida,
  aSunat,
  hoy,
  cuentas,
}: {
  orden: DatosDeLaOrden
  /** Lo que escribió Contabilidad: ahí dice, por ejemplo, que va con la cuenta de detracciones. */
  nota: string | null
  /** El día en que se emitió: el pago no puede ser de antes. */
  emitida: string
  aSunat: boolean
  hoy: string
  cuentas: CuentaParaPagar[]
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const pago = useIdDelEnvio('pago_tributo', undefined, orden.id)
  const avisar = useAvisoDeLaCaja()
  const envio = useFotosDelEnvio(BUCKET_TRIBUTOS, claveDelPago(orden.id), undefined, { guardar: true })
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    envio.conFotos(async (_previo: unknown, datos: FormData): Promise<ResultadoAccion> => {
      const archivo = sacarArchivo(datos)
      if (!archivo) return { ok: false, error: 'Adjunta la constancia del pago.' }
      pago.salio()
      const r = await subirArchivoTributo(orden.id, archivo, (ruta) => {
        datos.set('ruta', ruta)
        return pagarOrden(null, datos)
      })
      return r.ok ? r : { ...r, error: siYaLaPagoOtro(r.error) }
    }),
    (r) => {
      pago.otro()
      if (!envio.seCerroAlEnviar()) setAbierta(false)
      avisar(r.mensaje ?? null)
    },
    { alYaEntrar: pago.otro },
  )
  function cerrar() {
    envio.cerrar()
    setAbierta(false)
  }
  const ocupado = envio.sigue || (enviando && !abierta)
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        ocupado={ocupado}
        aria-describedby={envio.sigue ? envio.idDelEstado : undefined}
        onClick={() => {
          limpiar()
          avisar(null)
          envio.abrir()
          pago.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        data-pagar-orden={orden.numero}
      >
        {!ocupado && <Wallet aria-hidden className="size-4" />}
        Registrar el pago
      </Boton>
      <EstadoDelEnvio
        id={envio.idDelEstado}
        sigue={envio.sigue}
        desenlace={envio.desenlace}
        registro="El pago"
        className="order-last basis-full md:text-right"
      />
      <Ventana
        abierta={abierta}
        alCerrar={cerrar}
        titulo={`Pagar la orden ${orden.numero}`}
        descripcion={`${orden.texto}: ${moneda(orden.monto)}.${aSunat ? ' El NPS de SUNAT vence el mismo día en que se genera: sácalo cuando vayas a pagar.' : ''}`}
        ancho="sm"
      >
        <EnvioAnterior texto={pago.anterior} />
        {nota && (
          <p className="mb-4 text-sm text-texto" data-nota-de-la-orden>
            Nota de Contabilidad: {nota}
          </p>
        )}
        {pago.id && (
          <FormularioPago
            key={`${vez}:${pago.id}`}
            id={pago.id}
            ordenId={orden.id}
            monto={orden.monto}
            emitida={emitida}
            hoy={hoy}
            cuentas={cuentas}
            alEnviar={alEnviar}
            enviando={enviando}
            error={error}
            alCancelar={cerrar}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioPago({
  id,
  ordenId,
  monto,
  emitida,
  hoy,
  cuentas,
  alEnviar,
  enviando,
  error,
  alCancelar,
}: {
  id: string
  ordenId: string
  /** Lo que se paga: el total de la orden. */
  monto: number
  emitida: string
  hoy: string
  cuentas: CuentaParaPagar[]
  alEnviar: (evento: FormEvent<HTMLFormElement>) => void
  enviando: boolean
  error: string | null
  alCancelar: () => void
}) {
  const [dia, setDia] = useState(hoy)
  const prefijo = `pago-tributo-${id.slice(0, 8)}`

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="orden_id" value={ordenId} />
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
        <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Día del pago" htmlFor={`${prefijo}-fecha`} requerido ayuda={`Desde el ${fecha(emitida)}, cuando se emitió.`}>
            <Entrada
              id={`${prefijo}-fecha`}
              name="fecha_pago"
              type="date"
              required
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              min={emitida}
              max={hoy}
            />
          </Campo>
          <Campo etiqueta="N.º de operación" htmlFor={`${prefijo}-operacion`} requerido ayuda="El que sale en la constancia.">
            <Entrada id={`${prefijo}-operacion`} name="operacion" required maxLength={60} autoComplete="off" className="tabular" />
          </Campo>
          <CuentaDeLaCaja cuentas={cuentas} monedaDocumento="PEN" tipo="pago" dia={dia} monto={monto} prefijo={prefijo} costeo="aparte" />
        </div>
        <Campo etiqueta="Constancia del pago" htmlFor={`${prefijo}-archivo`} requerido>
          <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
        </Campo>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Registrar el pago" disabled={cuentas.length === 0} />
    </form>
  )
}

/** Tesorería anula, con su motivo, un pago mal registrado: la orden vuelve a quedar por pagar. */
export function AnularPagoDeOrden({ ordenId, pagoId, numero }: { ordenId: string; pagoId: string; numero: string }) {
  const [abierta, setAbierta] = useState(false)
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularPagoDeOrden, (r) => {
    setAbierta(false)
    // «Mira si quedó»: quedó, y ahora se anula.
    olvidarElDesenlace(claveDelPago(ordenId))
    avisar(r.mensaje ?? null)
  })
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-pago-orden={numero}>
        <Ban aria-hidden className="size-4" />
        Anular pago
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular el pago de la orden ${numero}`}
        descripcion={`No se borra: queda con su motivo y su constancia, y la orden vuelve a quedar por pagar. Contabilidad recibe el aviso. La caja diaria anula su egreso, ${SALVO_LO_ANOTADO}.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={pagoId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-pago-${pagoId}`} requerido>
            <AreaTexto id={`anular-pago-${pagoId}`} name="motivo" rows={3} required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
