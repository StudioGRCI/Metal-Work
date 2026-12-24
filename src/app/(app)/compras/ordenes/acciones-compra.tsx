'use client'

import { FileUp, Pencil, Truck } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { SubirDocumentoCompra } from '@/app/(app)/materiales/atencion/subir-documento-compra'
import { PrecioConOSinIgv, problemaDelPrecio } from '@/components/compras/precio-con-o-sin-igv'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { CamposDeCorreccion, useCorreccion } from '@/components/correcciones/justificante'
import { partesDeNombreDeOc } from '@/lib/dominio/adquisiciones'
import { AYUDA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { cuentaDelMaterial, loQueNoSeCompra, loQueVuelve, losRequerimientos, repartoPorRequerimiento, type Resto } from '@/lib/dominio/compra-a-medias'
import { precioConIgv, precioSinIgv } from '@/lib/dominio/compra-materiales'
import { comprobantePedido } from '@/lib/dominio/proveedores'
import { motivoDelFallo, useAccion, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { cantidad as formatoCantidad, precioUnitario } from '@/lib/format'

import { corregirCompra, lineasDeLaCompra, mandarARecojo, type DatosParaCorregir, type LineaParaCorregir } from './acciones'
import { LoQueNoSeCompra, RepartoPorRequerimiento } from './lo-que-no-se-compra'

/**
 * Lo que Logística hace con una compra desde la lista: mandarla a recojo,
 * adjuntarle el comprobante y corregir si viene con factura o su código interno.
 * Solo para la OC vigente: la rechazada y la anulada no llevan ninguno, y la
 * lista no pinta este componente para ellas.
 */
export function AccionesCompra({
  id,
  oc,
  recojo,
  conFactura,
  codigoInterno,
  codigosDeInsumos,
  tieneComprobante,
  total,
  moneda,
  verAdquisiciones,
}: {
  id: string
  /** Como la busca el detector (el número, o la referencia en la OC sin número) y como se nombra. */
  oc: { numero: string; nombre: string }
  /** Quien adjunta entra a Adquisiciones: el aviso de un anexo por revisar enlaza a la OC. */
  verAdquisiciones: boolean
  /** El total con IGV (si va con factura) y la moneda: el detector compara la factura con ellos. */
  total: number
  moneda: string
  /** Se puede mandar a recojo: aprobada (o sin aprobación) y nadie la llevó todavía. */
  recojo: boolean
  conFactura: boolean
  codigoInterno: string | null
  /** Compra insumos de RQ: el código es el de cada insumo y se corrige en su RQ, no aquí. */
  codigosDeInsumos: string[] | null
  /** Con el comprobante ya adjunto, lo de la factura queda fijo; el código interno no. */
  tieneComprobante: boolean
}) {
  const [documentos, setDocumentos] = useState(false)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [lineas, setLineas] = useState<DatosParaCorregir | string | null>(null)
  async function abrirCorreccion() {
    setCorrigiendo(true)
    setLineas(null)
    const r = await lineasDeLaCompra(id).catch((e: unknown) => ({ ok: false as const, error: motivoDelFallo(e, 'No se pudieron leer las líneas. Vuelve a abrir la corrección.') }))
    setLineas(r.ok ? (r.datos ?? { lineas: [], facturaEnContabilidad: null }) : r.error)
  }
  // El documento lleva un identificador fijo: un reintento no lo duplica. La
  // ventana desmonta el formulario al cerrarse, así que se guarda aquí, y cambia
  // cuando uno entró: si no, el segundo documento de la OC volvía con el id y la
  // ruta del primero. Al volver a abrir tras «No llegó la respuesta», la base
  // dice si aquel entró (`useIdDelEnvio`).
  const documento = useIdDelEnvio('documento_compra', undefined, id)
  const envio = useAccion(mandarARecojo, undefined, { documento: id })
  // En la OC sin número, el título dice eso y la referencia va en la línea de
  // abajo: con todo en el título, en el teléfono ocupaba tres líneas.
  const { numero: titulo, referencia } = partesDeNombreDeOc(oc.nombre)
  const deLaReferencia = referencia ? `Ref. del proveedor: ${referencia} · ` : ''

  // `contents`: sus botones entran al renglón de la fila (`AccionesDeFila`).
  return (
    <div className="contents">
      {recojo && (
        <Boton
          type="button"
          variante="secundario"
          tamano="sm"
          cargando={envio.enviando}
          onClick={() => {
            const datos = new FormData()
            datos.set('id', id)
            envio.ejecutar(datos)
          }}
        >
          <Truck aria-hidden className="size-4" />
          Mandar a recojo
        </Boton>
      )}
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => {
          documento.abrir()
          setDocumentos(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Adjuntar
      </Boton>
      <Boton type="button" variante="fantasma" tamano="sm" onClick={() => void abrirCorreccion()} aria-label={`Corregir la compra ${oc.nombre}`}>
        <Pencil aria-hidden className="size-4" />
        Corregir
      </Boton>
      {envio.error && (
        <p role="alert" className="order-last basis-full text-xs md:text-right text-peligro">
          {envio.error}
        </p>
      )}
      {envio.resultado?.ok && (
        <p role="status" className="order-last basis-full text-xs md:text-right text-exito">
          {envio.resultado.mensaje}
        </p>
      )}
      <Ventana
        abierta={documentos}
        alCerrar={() => setDocumentos(false)}
        titulo={`Adjuntar a la compra ${titulo ?? 'OC sin número'}`}
        descripcion={
          deLaReferencia + (conFactura
            ? 'La factura, o cualquier PDF de la compra. Queda en la compra y Tesorería lo ve para pagar.'
            : 'Es sin factura: adjunta la boleta, nota de venta o recibo. Queda en la compra y Tesorería lo ve para pagar.')
        }
        ancho="lg"
      >
        <EnvioAnterior texto={documento.anterior} />
        {documento.id && (
          <SubirDocumentoCompra
            ordenCompraId={id}
            solicitudId={documento.id}
            alSalir={documento.salio}
            alAdjuntar={documento.otro}
            alCerrar={() => setDocumentos(false)}
            tipoInicial={conFactura ? 'FACTURA' : 'COMPROBANTE'}
            orden={{ numero: oc.numero, nombre: oc.nombre, total, moneda }}
            verAdquisiciones={verAdquisiciones}
          />
        )}
      </Ventana>
      <Ventana
        abierta={corrigiendo}
        alCerrar={() => setCorrigiendo(false)}
        titulo={`Corregir la compra ${titulo ?? 'OC sin número'}`}
        descripcion={`${deLaReferencia}Cambia solo lo que estaba mal. Queda en su historial con el motivo, quién y cuándo.`}
        ancho="lg"
      >
        {corrigiendo && (
          <CorregirCompra
            id={id}
            conFactura={conFactura}
            codigoInterno={codigoInterno}
            codigosDeInsumos={codigosDeInsumos}
            tieneComprobante={tieneComprobante}
            moneda={moneda}
            lineas={lineas}
            alTerminar={() => setCorrigiendo(false)}
          />
        )}
      </Ventana>
    </div>
  )
}

function CorregirCompra({
  id,
  conFactura,
  codigoInterno,
  codigosDeInsumos,
  tieneComprobante,
  moneda,
  lineas,
  alTerminar,
}: {
  id: string
  conFactura: boolean
  codigoInterno: string | null
  codigosDeInsumos: string[] | null
  tieneComprobante: boolean
  moneda: string
  /** null mientras se leen; un texto si no se pudieron leer. */
  lineas: DatosParaCorregir | string | null
  alTerminar: () => void
}) {
  const [factura, setFactura] = useState(conFactura)
  const [codigo, setCodigo] = useState(codigoInterno ?? '')
  const [valores, setValores] = useState<Record<string, ValorDeLinea>>({})
  const { corregir, otra } = useCorreccion(id, corregirCompra, { conJustificante: false })
  // Corrige lo que la OC muestra: se cierra con la OC ya al día (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(
    corregir,
    () => {
      otra()
      alTerminar()
    },
    { corrige: true },
  )
  const lista: LineaParaCorregir[] = lineas !== null && typeof lineas === 'object' ? lineas.lineas : []
  // Con la factura ya en Contabilidad, registrada o en borrador, el IGV se
  // recupera con ella: la OC ya no pasa a sin factura (`fn_compra_sin_factura_precio_final`).
  const facturaEnContabilidad = lineas !== null && typeof lineas === 'object' && conFactura ? lineas.facturaEnContabilidad : null
  // Lo que entró al almacén ya no se corrige aquí: si cambia el comprobante, la
  // base lo pasa sola y lo que se paga no cambia (`fn_compra_sin_factura_precio_final`,
  // migración 20261203520000). Aquí se dice antes de enviar.
  // Cada línea que entró dice abajo con qué precio queda.
  const avisoDelKardex =
    factura === conFactura || !lista.some((l) => l.recibida)
      ? ''
      : factura
        ? 'Con factura el IGV se recupera: lo que ya entró al almacén toma su precio de ahora como precio con IGV, y eso se paga igual.'
        : 'Sin factura el IGV es costo: lo que ya entró al almacén queda con su precio con IGV como precio final, y eso se paga igual.'
  const unidadDeMoneda = moneda === 'USD' ? 'USD' : 'PEN'
  // Cada monto en una pieza: «(S/» y el número no se separan en el teléfono.
  const monto = (valor: string | null) => <span className="whitespace-nowrap">{precioUnitario(valor, unidadDeMoneda)}</span>
  const notaDeLaRecibida = (l: LineaParaCorregir): ReactNode => {
    if (factura === conFactura) return 'Entró al almacén: su cantidad y su precio quedaron en el kardex y no se corrigen aquí.'
    // La base no mueve una línea sin precio (`fn_compra_sin_factura_precio_final`).
    if (l.precio_unitario === null) return 'Entró al almacén sin precio: no cambia con el comprobante.'
    if (!factura) {
      return <>Entró al almacén: queda en {monto(l.precio_con_igv ?? precioConIgv(l.precio_unitario))}, precio final, también en el kardex.</>
    }
    return (
      <>
        Entró al almacén: queda en {monto(l.precio_unitario)} con IGV ({monto(precioSinIgv(l.precio_unitario))} sin IGV), también en el
        kardex.
      </>
    )
  }
  // Lo que no entró se corrige aquí, y cambiar el comprobante sí cambia lo que se paga por ello.
  const notaDeLaPendiente = (l: LineaParaCorregir, v: ValorDeLinea): ReactNode => {
    if (factura === conFactura || v.precio.trim() === '' || problemaDelPrecio(v.precio) !== null) return null
    if (!factura) {
      if (l.precio_con_igv !== null || l.precio_unitario === null || !mismoNumero(v.precio, l.precio_unitario)) return null
      return (
        <>
          No entró todavía: sin factura {monto(v.precio)} es el precio final; con factura se pagaba {monto(precioConIgv(v.precio))} con IGV.
          Si la boleta cobra eso, escríbelo.
        </>
      )
    }
    if (v.conIgv) return null
    return 'No entró todavía: con factura este precio va sin IGV y se le suma el IGV. Si el proveedor cobra lo mismo, elige «Con IGV».'
  }
  // El precio se muestra como se escribió: con IGV si la línea lo guarda así.
  const inicial = (l: LineaParaCorregir): ValorDeLinea => ({
    cantidad: String(l.cantidad),
    precio: l.precio_con_igv ?? l.precio_unitario ?? '',
    conIgv: conFactura && l.precio_con_igv !== null,
    // A la que ya compraba menos se le había dicho que con eso alcanza: sigue así si no se cambia.
    resto: (l.pedido?.corto ?? 0) > 0 && !l.pedido?.insumos.some((i) => i.aparte) ? 'ALCANZA' : 'DESPUES',
  })
  const cambioLaCantidad = (l: LineaParaCorregir, v: ValorDeLinea) => v.cantidad !== '' && Number(v.cantidad) !== l.cantidad
  // Lo que piden sus requerimientos y la cantidad nueva no compra. En otra unidad no se sabe cuánto falta.
  const noSeCompra = (l: LineaParaCorregir, v: ValorDeLinea) =>
    l.recibida || l.pedido === null || l.pedido.corto === null || !cambioLaCantidad(l, v) ? 0 : loQueNoSeCompra(v.cantidad, l.pedido.insumos)
  // Al subirla, lo que había quedado por comprar en otra orden vuelve a esta: si no, se compraba dos veces.
  const vuelve = (l: LineaParaCorregir, v: ValorDeLinea) =>
    l.recibida || l.pedido === null || l.pedido.corto === null || !cambioLaCantidad(l, v)
      ? 0
      : noSeCompra(l, v) > 0 && v.resto === 'ALCANZA'
        ? cuentaDelMaterial(l.pedido).aparte
        : loQueVuelve(v.cantidad, l.pedido.insumos)
  const valor = (l: LineaParaCorregir) => valores[l.detalle_id] ?? inicial(l)

  // Solo viaja lo que cambió: la base anota antes y después.
  const cambios: Record<string, unknown> = {}
  if (factura !== conFactura) cambios.con_factura = factura
  if (!codigosDeInsumos && codigo.trim() !== (codigoInterno ?? '')) cambios.codigo_interno = codigo.trim()
  const lineasCambiadas = lista.flatMap((l) => {
    const v = valor(l)
    const antes = inicial(l)
    const c: { detalle_id: string; cantidad?: number; precio_unitario?: string; precio_con_igv?: string; resto?: Resto } = { detalle_id: l.detalle_id }
    if (cambioLaCantidad(l, v)) {
      c.cantidad = Number(v.cantidad)
      if (noSeCompra(l, v) > 0) c.resto = v.resto
    }
    // Sin factura no hay IGV que separar: el precio es el final. El precio
    // viaja como texto, por `precio_con_igv` si ya trae el IGV y por
    // `precio_unitario` si no; la base saca el otro.
    const conIgv = factura && v.conIgv
    const precio = v.precio.trim()
    if (precio !== '' && (!mismoNumero(precio, antes.precio) || (factura && conIgv !== antes.conIgv))) {
      if (conIgv) c.precio_con_igv = precio
      else c.precio_unitario = precio
    }
    return c.cantidad !== undefined || c.precio_unitario !== undefined || c.precio_con_igv !== undefined ? [c] : []
  })
  const precioMalo = lista.some((l) => problemaDelPrecio(valor(l).precio) !== null)
  if (lineasCambiadas.length) cambios.lineas = lineasCambiadas
  const sinCambios = Object.keys(cambios).length === 0

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="cambios" value={JSON.stringify(cambios)} />
      {codigosDeInsumos ? (
        <div className="text-sm">
          <p className="font-medium text-texto">Código interno</p>
          <p className="tabular text-texto">{codigosDeInsumos.join(', ') || '—'}</p>
          <p className="text-xs text-texto-suave">Cada insumo lleva el código de su requerimiento: si está mal, corrige el requerimiento.</p>
        </div>
      ) : (
        <Campo etiqueta="Código interno" htmlFor={`corregir-codigo-${id}`} requerido ayuda={AYUDA_CODIGO_INTERNO}>
          <Entrada
            id={`corregir-codigo-${id}`}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            required
            minLength={2}
            maxLength={60}
            autoComplete="off"
          />
        </Campo>
      )}
      <Campo
        etiqueta="Comprobante"
        htmlFor={`corregir-factura-${id}`}
        ayuda={
          tieneComprobante
            ? 'El comprobante ya está adjunto: esto ya no se cambia.'
            : facturaEnContabilidad
              ? `Contabilidad ya tiene la factura ${facturaEnContabilidad}: ya no pasa a sin factura. Si el proveedor la cambió por una boleta, consúltalo con Contabilidad: mientras esa factura siga en Adquisiciones, la OC va con factura.`
              : comprobantePedido(factura).pide
        }
        ayudaEnIcono={false}
      >
        <Seleccion
          id={`corregir-factura-${id}`}
          value={factura ? 'true' : 'false'}
          onChange={(e) => setFactura(e.target.value === 'true')}
          disabled={tieneComprobante || facturaEnContabilidad !== null}
        >
          <option value="true">Con factura</option>
          <option value="false">Sin factura</option>
        </Seleccion>
      </Campo>
      {/* Siempre montado: el lector de pantalla anuncia el aviso cuando aparece. */}
      <p role="status" className={avisoDelKardex ? 'text-xs text-aviso' : 'sr-only'}>
        {avisoDelKardex}
      </p>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-texto">Líneas</legend>
        <p className="text-xs text-texto-suave">
          {factura
            ? `Precio unitario en ${moneda === 'USD' ? 'dólares' : 'soles'}, con IGV o sin IGV, como lo da el proveedor.`
            : `Precio unitario final, en ${moneda === 'USD' ? 'dólares' : 'soles'}: sin factura no hay IGV que separar.`}
        </p>
        {lineas === null && <p className="text-sm text-texto-suave">Leyendo las líneas…</p>}
        {typeof lineas === 'string' && (
          <p role="alert" className="text-sm text-peligro">
            {lineas}
          </p>
        )}
        {lista.map((l, i) => {
          const v = valor(l)
          const poner = (parcial: Partial<ValorDeLinea>) =>
            setValores((todos) => ({ ...todos, [l.detalle_id]: { ...v, ...parcial } }))
          return (
            // El material va arriba y a todo el ancho: al lado, el precio quedaba en una
            // casilla de 70 px y uno de diez decimales no se leía entero.
            <div key={l.detalle_id} className="space-y-2 rounded-[var(--radius-base)] border border-borde p-3">
              <div className="text-sm">
                <p className="text-texto">{l.material}</p>
                <p className="text-xs text-texto-suave">{[l.codigo, `línea ${i + 1}`].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
              <Campo etiqueta={`Cantidad${l.unidad ? ` (${l.unidad})` : ''}`} htmlFor={`corregir-cant-${l.detalle_id}`}>
                <Entrada
                  id={`corregir-cant-${l.detalle_id}`}
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  step="0.001"
                  value={v.cantidad}
                  onChange={(e) => poner({ cantidad: e.target.value })}
                  required
                  disabled={l.recibida}
                />
              </Campo>
              <PrecioConOSinIgv
                id={`corregir-precio-${l.detalle_id}`}
                de={l.material}
                valor={v.precio}
                conIgv={v.conIgv}
                // Lo que entró se muestra como está guardado; la nota de abajo dice con qué queda.
                conFactura={l.recibida ? conFactura : factura}
                // Si cambia el comprobante, de la línea que entró habla solo la nota de abajo.
                sinEquivalencia={l.recibida && factura !== conFactura}
                moneda={unidadDeMoneda}
                alCambiar={(precio) => poner({ precio })}
                alCambiarIgv={(conIgv) => poner({ conIgv })}
                disabled={l.recibida}
              />
              </div>
              {l.pedido && !l.recibida && (
                <>
                  <RepartoPorRequerimiento
                    partes={repartoPorRequerimiento(noSeCompra(l, v) > 0 && v.resto === 'DESPUES' ? v.cantidad : null, l.pedido.insumos)}
                    unidad={l.pedido.corto === null ? '' : l.pedido.unidad}
                  />
                  <LoQueNoSeCompra
                    nombre={`corregir-resto-${l.detalle_id}`}
                    compra={v.cantidad}
                    falta={cuentaDelMaterial(l.pedido).pedido}
                    queda={noSeCompra(l, v)}
                    unidad={l.pedido.unidad}
                    deOficina={l.pedido.insumos.every((i) => i.deOficina)}
                    valor={v.resto}
                    alCambiar={(resto) => poner({ resto })}
                  />
                  {/* Siempre montado: el lector de pantalla lo anuncia al subir la cantidad. */}
                  <p role="status" className={vuelve(l, v) > 0 ? 'text-xs text-aviso' : 'sr-only'}>
                    {vuelve(l, v) > 0 &&
                      `Con esto la orden toma también ${formatoCantidad(vuelve(l, v))} ${l.pedido.unidad} que ${vuelve(l, v) === 1 ? 'había' : 'habían'} quedado por comprar en otra (${losRequerimientos(l.pedido.insumos.filter((i) => i.aparte))}).`}
                  </p>
                </>
              )}
              {l.recibida ? (
                <p className={factura === conFactura ? 'text-xs text-texto-suave' : 'text-xs text-aviso'}>{notaDeLaRecibida(l)}</p>
              ) : (
                notaDeLaPendiente(l, v) && <p className="text-xs text-aviso">{notaDeLaPendiente(l, v)}</p>
              )}
            </div>
          )
        })}
      </fieldset>

      <CamposDeCorreccion id={id} disabled={enviando} conJustificante={false} />
      <PieDeVentana
        error={error}
        enviando={enviando}
        alCancelar={alTerminar}
        texto="Corregir"
        disabled={sinCambios || precioMalo}
        nota={sinCambios && 'Todavía no cambiaste nada.'}
      />
    </form>
  )
}

/** Lo que la ventana tiene escrito de una línea: su precio va como texto, con todos sus decimales. */
type ValorDeLinea = { cantidad: string; precio: string; conIgv: boolean; resto: Resto }

/** «25.00» y «25» son el mismo precio; se comparan como números escritos, sin pasar por coma flotante. */
function mismoNumero(a: string, b: string) {
  const limpio = (t: string) => (t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t).replace(/^0+(?=\d)/, '')
  return limpio(a.trim()) === limpio(b.trim())
}
