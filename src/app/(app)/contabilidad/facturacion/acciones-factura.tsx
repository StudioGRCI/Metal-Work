'use client'

import { Ban, FilePlus2 } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import { BUCKET_FACTURAS_VENTA, MAXIMO_MB_FINANZAS, parteDeUnidad } from '@/lib/dominio/finanzas'
import { useEnvio, useIdDelEnvio } from '@/lib/envio'
import { moneda } from '@/lib/format'

import { anularFactura, registrarFactura } from './acciones'

/** El archivo del campo, o `null` si no eligieron ninguno. Se saca del FormData: a la acción viaja solo su ruta. */
function sacarArchivo(datos: FormData): File | null {
  const archivo = datos.get('archivo')
  datos.delete('archivo')
  // Uno vacío también cuenta como elegido: lo rechaza la subida diciendo que está vacío.
  return archivo instanceof File && archivo.name !== '' ? archivo : null
}

/** Una unidad de la cotización de varias, como la ofrece el formulario de la factura. */
export type UnidadPorFacturar = {
  numero: number
  /** El código interno de su OT; nulo mientras no la tenga. */
  codigo: string | null
  /** Lo que le toca del total con IGV, si se sabe. */
  parte: number | null
  /** Lo ya facturado de esta unidad en la moneda de la cotización. */
  facturado: number
  /** Pasó a otro comprador: ya no espera OT ni factura en esta cotización. */
  paso?: boolean
  /** El número de su OT, aunque se haya quedado sin código (entrega 3). */
  ot?: string | null
}

/** El valor de «toda la cotización» en el campo de la unidad: así lo espera `registrar_factura_venta_de_unidad`. */
const TODA = '0'
/** El pedido de «Facturar» de una unidad: lo oye la ventana de su cotización, que lleva el id del envío. */
const PEDIR_FACTURA = 'metalwork:facturar-unidad'
type PedidoDeFactura = { cotizacion: string; unidad: number }

/**
 * «Facturar», junto a la unidad que espera su factura: abre la ventana de su
 * cotización con esa unidad ya elegida. Sin él, quien venía de la fila de la
 * unidad 3 tenía que acordarse de cuál era y volver a elegirla entre cuatro
 * opciones (auditoría de diseño del 26/11). La ventana es una por cotización
 * (su envío lleva un solo id): este botón solo se la pide.
 */
export function FacturarUnidad({ cotizacionId, unidad, codigo }: { cotizacionId: string; unidad: number; codigo: string | null }) {
  return (
    <Boton
      type="button"
      variante="contorno"
      tamano="sm"
      data-facturar-unidad={unidad}
      aria-label={codigo ? `Facturar la unidad ${unidad}, código ${codigo}` : `Facturar la unidad ${unidad} antes de su OT`}
      onClick={() => window.dispatchEvent(new CustomEvent<PedidoDeFactura>(PEDIR_FACTURA, { detail: { cotizacion: cotizacionId, unidad } }))}
    >
      <FilePlus2 aria-hidden className="size-4" />
      Facturar
    </Boton>
  )
}

/**
 * Contabilidad registra la factura que emitió en SUNAT. El PDF sube primero a
 * Storage, en la carpeta de la factura, y si la factura no entra se retira.
 * El id de la factura vive fuera de la ventana (`useIdDelEnvio`): un reintento
 * no registra otra, y si aquella entró, la ventana lo dice al volver a abrirse y
 * la siguiente lleva otro. Si con ella lo facturado pasa del total de la
 * cotización, avisa sin impedirlo (pedido de Gerencia del 2026-10-14).
 *
 * Con `unidades`, la cotización es de varias (migración 20261126998000): la
 * factura dice de cuál es, o que es por toda la cotización, y entonces la base
 * la reparte en partes iguales. La unidad sin OT no se puede elegir, y «toda la
 * cotización» tampoco mientras falte alguna OT: la base rechaza las dos.
 *
 * Con `antesDeLaOt` (la regla 2 de «Entre áreas» en «Avisa», entrega 6A), sí: la
 * factura se registra contra la cotización aprobada y toma su código cuando
 * Administración carga la OT. La OT que se quedó sin código y la unidad que
 * pasó a otro comprador siguen sin poder elegirse.
 */
export function RegistrarFactura({
  cotizacionId,
  numeroCotizacion,
  codigoInterno,
  hoy,
  monedaCotizacion,
  totalCotizacion,
  facturado,
  unidadesAOtroComprador = null,
  unidades,
  antesDeLaOt = false,
  principal = true,
}: {
  cotizacionId: string
  numeroCotizacion: string
  /** El código de la primera unidad que lo tiene; nulo si ninguna tiene su OT todavía. */
  codigoInterno: string | null
  hoy: string
  monedaCotizacion: 'PEN' | 'USD'
  /** El total de la cotización con IGV, si se sabe. */
  totalCotizacion: number | null
  /** Lo ya facturado en la moneda de la cotización, sin las anuladas. */
  facturado: number
  /**
   * De una cotización de varias unidades, cuántas pasaron a otro comprador: esas
   * ya no se facturan aquí y cada una de las que quedan lleva su factura
   * (StudioGRCI, 2026-11-26). Se repite aquí, donde se escribe el monto.
   */
  unidadesAOtroComprador?: { pasaron: number; unidades: number } | null
  /** Solo si la cotización es de varias unidades. */
  unidades?: UnidadPorFacturar[]
  /** La regla 2 deja facturar sin esperar la OT, y a esta cotización le falta alguna. */
  antesDeLaOt?: boolean
  /** Lleno solo donde falta facturar algo; en la que ya se facturó entera, con contorno. */
  principal?: boolean
}) {
  const factura = useIdDelEnvio('factura_venta', undefined, cotizacionId)
  const [abierta, setAbierta] = useState(false)
  const [total, setTotal] = useState('')
  const [monedaFactura, setMonedaFactura] = useState<'PEN' | 'USD'>(monedaCotizacion)
  const conOt = (unidades ?? []).filter((u) => u.codigo)
  const todasConOt = unidades !== undefined && conOt.length === unidades.length
  const cuantasPasaron = (unidades ?? []).filter((u) => u.paso).length
  const algunaPaso = cuantasPasaron > 0
  // La que se puede elegir: con su código, o sin OT todavía si la regla 2 no espera la OT.
  // La OT que se quedó sin código la sigue frenando la base.
  const sePuedeElegir = (u: UnidadPorFacturar) => Boolean(u.codigo) || (antesDeLaOt && !u.paso && !u.ot)
  const elegibles = (unidades ?? []).filter(sePuedeElegir)
  // La OT que ya está y se quedó sin código no es una OT por cargar: su parte no se factura
  // hasta que Administración le devuelva el código, y la de toda la cotización tampoco.
  const otSinCodigo = (unidades ?? []).find((u) => u.ot && !u.codigo)
  const todaVa = todasConOt || (antesDeLaOt && unidades !== undefined && !algunaPaso && !otSinCodigo)
  // Con una sola unidad que se puede elegir no hay qué elegir: va esa.
  const unidadInicial = elegibles.length === 1 && !todaVa ? String(elegibles[0]?.numero ?? '') : ''
  const [unidad, setUnidad] = useState(unidadInicial)
  const elegida = unidades?.find((u) => String(u.numero) === unidad) ?? null
  // Lo que se factura ahora todavía no tiene su OT. La descripción de la ventana, que el lector oye
  // al abrirla, dice la regla y no cambia (cambiando, corría el formulario bajo el dedo); lo de la
  // unidad elegida va en la ayuda de su campo, debajo de la lista.
  const sinOtAhora = antesDeLaOt && (unidades ? (unidad === TODA ? !todasConOt : Boolean(elegida && !elegida.codigo)) : !codigoInterno)
  const notaSinOt = !antesDeLaOt
    ? ''
    : unidades
      ? ' Se factura sin esperar la OT: la carga Administración, y la factura toma su código interno.'
      : ' Todavía no tiene su OT: la factura entra igual y toma su código interno cuando Administración la cargue.'
  const notaDeLaUnidad = !sinOtAhora
    ? ''
    : unidad === TODA
      ? 'Las que todavía no tienen su OT toman su código cuando Administración la cargue. '
      : 'Esta unidad todavía no tiene su OT: la factura entra igual y toma su código cuando Administración la cargue. '
  const idNota = `nota-factura-${cotizacionId}`
  // Contra qué se compara el total: lo que le toca a la unidad elegida, o la cotización entera.
  const tope = elegida ? elegida.parte : totalCotizacion
  const yaFacturado = elegida ? elegida.facturado : facturado
  const conEsta = yaFacturado + (Number(total) || 0)
  const pasa = tope !== null && monedaFactura === monedaCotizacion && conEsta > tope + 0.005
  // La de toda la cotización se reparte en partes iguales: una unidad que ya lleva lo suyo
  // facturado se puede pasar aunque la cotización entera no se pase.
  const sePasan =
    unidad === TODA && unidades && monedaFactura === monedaCotizacion && Number(total) > 0
      ? unidades.filter((u) => u.parte !== null && u.facturado + parteDeUnidad(Number(total), unidades.length, u.numero) > u.parte + 0.005)
      : []

  function abrir(unidadPedida?: string) {
    setTotal('')
    setMonedaFactura(monedaCotizacion)
    setUnidad(unidadPedida ?? unidadInicial)
    factura.abrir()
    setAbierta(true)
  }
  // «Facturar» de una unidad de esta cotización: se abre con esa unidad elegida.
  const alPedirla = useEffectEvent((e: Event) => {
    const pedido = (e as CustomEvent<PedidoDeFactura>).detail
    if (pedido?.cotizacion !== cotizacionId || abierta) return
    if (!unidades?.some((u) => u.numero === pedido.unidad && sePuedeElegir(u))) return
    abrir(String(pedido.unidad))
  })
  useEffect(() => {
    const oir = (e: Event) => alPedirla(e)
    window.addEventListener(PEDIR_FACTURA, oir)
    return () => window.removeEventListener(PEDIR_FACTURA, oir)
  }, [])

  async function registrar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = sacarArchivo(datos)
    if (!archivo) return { ok: false, error: 'Adjunta el PDF de la factura.' }
    if (!factura.id) return { ok: false, error: 'Vuelve a abrir el formulario de la factura.' }
    factura.salio()
    return subirArchivoFinanzas(BUCKET_FACTURAS_VENTA, factura.id, archivo, { 'application/pdf': 'pdf' }, (ruta) => {
      datos.set('ruta', ruta)
      datos.set('nombre_archivo', archivo.name)
      return registrarFactura(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    registrar,
    () => {
      setAbierta(false)
      factura.otro()
    },
    { alYaEntrar: factura.otro },
  )
  const campo = (nombre: string) => `${nombre}-${cotizacionId}`

  return (
    <>
      {/* En «Avisa» se dice junto al botón qué falta y de quién, y que se sigue igual (decisión del plan). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Boton
          type="button"
          variante={principal ? 'primario' : 'contorno'}
          tamano="sm"
          onClick={() => abrir()}
          data-registrar-factura={cotizacionId}
          aria-describedby={antesDeLaOt ? idNota : undefined}
        >
          <FilePlus2 aria-hidden className="size-4" />
          Registrar factura
        </Boton>
        {antesDeLaOt && (
          <p id={idNota} className="text-xs text-texto-suave" data-factura-antes-de-la-ot>
            {unidades
              ? 'Se factura igual, sin esperar las OT que faltan: cada unidad toma su código cuando Administración la cargue.'
              : 'Se factura igual, sin esperar la OT: toma su código cuando Administración la cargue.'}
          </p>
        )}
      </div>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={unidades || !codigoInterno ? `Factura de la cotización ${numeroCotizacion}` : `Factura del código ${codigoInterno}`}
        descripcion={
          unidades
            ? `La cotización es de ${unidades.length} unidades: di de cuál es la factura${
                algunaPaso ? '' : ', o si es por toda la cotización'
              }. Los datos como salen en la factura que emitiste en SUNAT, con su PDF.${notaSinOt}`
            : `Por la cotización ${numeroCotizacion}. Los datos como salen en la factura que emitiste en SUNAT, con su PDF; entra sola a las cuentas por cobrar de Tesorería.${notaSinOt}`
        }
        ancho="md"
      >
        <EnvioAnterior texto={factura.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={factura.id ?? ''} />
          <input type="hidden" name="cotizacion_id" value={cotizacionId} />
          {unidades && (
            <Campo
              etiqueta="De qué unidad es"
              htmlFor={campo('unidad')}
              requerido
              ayuda={
                notaDeLaUnidad +
                (todasConOt
                  ? 'La factura por toda la cotización (un adelanto, por ejemplo) se reparte en partes iguales entre sus unidades.'
                  : antesDeLaOt
                    ? algunaPaso
                      ? 'También se elige la unidad que todavía no tiene su OT. Ya no hay factura por toda la cotización: cada unidad que queda lleva la suya.'
                      : otSinCodigo
                        ? `También se elige la unidad que todavía no tiene su OT. La de toda la cotización va cuando la OT ${otSinCodigo.ot} tenga otra vez su código.`
                        : 'También se elige la unidad que todavía no tiene su OT, y la factura por toda la cotización se reparte en partes iguales entre sus unidades.'
                  : algunaPaso
                    ? 'Se elige la unidad que ya tiene su OT. Ya no hay factura por toda la cotización: cada unidad que queda lleva la suya.'
                    : 'Se elige la unidad que ya tiene su OT con código. La factura por toda la cotización se registra cuando todas lo tengan.')
              }
              ayudaEnIcono={false}
            >
              <Seleccion id={campo('unidad')} name="unidad" required value={unidad} onChange={(e) => setUnidad(e.target.value)}>
                <option value="" disabled>
                  Elige la unidad…
                </option>
                {unidades.map((u) => (
                  <option key={u.numero} value={u.numero} disabled={!sePuedeElegir(u)}>
                    {u.codigo
                      ? `Unidad ${u.numero} · código ${u.codigo}`
                      : sePuedeElegir(u)
                        ? `Unidad ${u.numero} · todavía sin OT`
                        : u.paso
                        ? `Unidad ${u.numero} · pasó a otro comprador`
                        : u.ot
                          ? `Unidad ${u.numero} · su OT ${u.ot} sin código`
                          : `Unidad ${u.numero} · falta su OT`}
                  </option>
                ))}
                <option value={TODA} disabled={!todaVa}>
                  {todaVa
                    ? `Toda la cotización · ${unidades.length} unidades, en partes iguales`
                    : algunaPaso
                      ? `Toda la cotización · no va: ${cuantasPasaron === 1 ? 'una unidad pasó' : `${cuantasPasaron} unidades pasaron`} a otro comprador`
                      : antesDeLaOt && otSinCodigo
                        ? `Toda la cotización · no va: la OT ${otSinCodigo.ot} se quedó sin código`
                        : 'Toda la cotización · cuando estén todas las OT'}
                </option>
              </Seleccion>
            </Campo>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Número de factura" htmlFor={campo('numero')} requerido ayuda="La serie, un guion y el número: E001-626.">
              <Entrada id={campo('numero')} name="numero" required maxLength={20} autoComplete="off" placeholder="E001-626" className="tabular uppercase" />
            </Campo>
            <Campo
              etiqueta="Concepto"
              htmlFor={campo('concepto')}
              ayuda={unidades ? 'Opcional: «Inicial 50 %», «Saldo». Cada unidad puede llevar varias facturas.' : 'Opcional: «Inicial 50 %», «Saldo». Una cotización puede llevar varias: la inicial y el saldo.'}
            >
              <Entrada id={campo('concepto')} name="concepto" maxLength={200} autoComplete="off" />
            </Campo>
            <Campo etiqueta="Fecha de emisión" htmlFor={campo('emision')} requerido>
              <Entrada id={campo('emision')} name="fecha_emision" type="date" required defaultValue={hoy} max={hoy} />
            </Campo>
            <Campo etiqueta="Vencimiento" htmlFor={campo('vencimiento')} requerido ayuda="Al contado, la misma fecha de emisión.">
              <Entrada id={campo('vencimiento')} name="fecha_vencimiento" type="date" required defaultValue={hoy} />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor={campo('moneda')} requerido>
              <Seleccion
                id={campo('moneda')}
                name="moneda"
                value={monedaFactura}
                onChange={(e) => setMonedaFactura(e.target.value === 'USD' ? 'USD' : 'PEN')}
              >
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
            <Campo
              etiqueta="Total con IGV"
              htmlFor={campo('total')}
              requerido
              ayuda={
                elegida && elegida.parte !== null
                  ? `A la unidad ${elegida.numero} le tocan ${moneda(elegida.parte, monedaCotizacion)}${elegida.facturado > 0 ? `; ya se le facturó ${moneda(elegida.facturado, monedaCotizacion)}` : ''}.`
                  : totalCotizacion !== null
                    ? `La cotización es por ${moneda(totalCotizacion, monedaCotizacion)}${facturado > 0 ? `; ya se facturó ${moneda(facturado, monedaCotizacion)}` : ''}.`
                    : undefined
              }
            >
              <Entrada
                id={campo('total')}
                name="total"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                className="tabular"
              />
            </Campo>
          </div>
          {/* A la vista, no detrás de la «i» del total: la ventana tapa la nota de la tarjeta. */}
          {unidadesAOtroComprador && (
            <p data-unidades-a-otro-comprador className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso">
              {unidadesAOtroComprador.pasaron} de sus {unidadesAOtroComprador.unidades} unidades{' '}
              {unidadesAOtroComprador.pasaron === 1 ? 'pasó' : 'pasaron'} a otro comprador: se factura cada una de las que quedan, por su parte.
            </p>
          )}
          {pasa && tope !== null && (
            <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso">
              {elegida
                ? `Con esta factura lo facturado de la unidad ${elegida.numero} llega a ${moneda(conEsta, monedaCotizacion)} y le tocan ${moneda(tope, monedaCotizacion)}.`
                : `Con esta factura lo facturado llega a ${moneda(conEsta, monedaCotizacion)} y la cotización es por ${moneda(tope, monedaCotizacion)}.`}{' '}
              Revisa el total; si está bien, regístrala igual.
            </p>
          )}
          {!pasa && sePasan.length > 0 && (
            <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso" data-se-pasan>
              {/* Con sus cifras, como el aviso de la unidad sola: la tarjeta que las dice queda detrás de la ventana. */}
              Con su parte de esta factura,{' '}
              {sePasan
                .map(
                  (u) =>
                    `lo facturado de la unidad ${u.numero} llega a ${moneda(u.facturado + parteDeUnidad(Number(total), unidades?.length ?? 1, u.numero), monedaCotizacion)} y le tocan ${moneda(u.parte ?? 0, monedaCotizacion)}`,
                )
                .join('; ')}
              .{' '}
              Revisa el total; si está bien, regístrala igual.
            </p>
          )}
          <Campo etiqueta="PDF de la factura" htmlFor={campo('archivo')} requerido ayuda="El que descargaste de SUNAT.">
            <ElegirArchivo id={campo('archivo')} name="archivo" accept="application/pdf,.pdf" hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar la factura" />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con su motivo una factura mal registrada, mientras Tesorería no tenga un cobro vigente de ella. */
export function AnularFactura({ facturaId, numero }: { facturaId: string; numero: string }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(anularFactura, () => setAbierta(false))
  return (
    <>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setAbierta(true)} data-anular-factura={numero}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular la factura ${numero}`}
        descripcion="Sale de las cuentas por cobrar de Tesorería, que recibe el aviso, y queda en el historial con su motivo. Si Tesorería ya registró un cobro, primero lo anula ella. El número queda libre para registrarla bien."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={facturaId} />
          <Campo etiqueta="Motivo" htmlFor={`anular-factura-${facturaId}`} requerido>
            <AreaTexto id={`anular-factura-${facturaId}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
