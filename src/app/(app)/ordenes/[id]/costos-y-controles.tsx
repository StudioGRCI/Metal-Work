'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { ComposicionDelCosto } from '@/components/expediente/composicion-costo'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { Pliegue, SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import { yaEntroLaPrimeraVez } from '@/lib/acciones'
import type { CostoDeOrden, controlesYSolicitudesDeOrden } from '@/lib/datos/costos-ot'
import { ESTADO_GASTO_AREA, ESTADO_SOLICITUD_TESORERIA, TIPO_GASTO_AREA, definir } from '@/lib/dominio/estados'
import { faltanteDelCosto } from '@/lib/dominio/codigos-internos'
import { composicionDelCosto } from '@/lib/dominio/expediente'
import { fecha, fechaHora, moneda } from '@/lib/format'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { solicitarTesoreria } from './acciones-costos'
import { adjuntarControlFirmado, guardarControlVehicular, registrarGastoArea, revisarGastoArea } from './acciones-control-y-gastos'

type Datos = Awaited<ReturnType<typeof controlesYSolicitudesDeOrden>>

/** El costo del código de la unidad, que es el costo de verdad cuando la OT tiene código. `costo` nulo: no se pudo leer. */
export type CostoDelCodigoEnOt = { codigo: string; costo: CostoDeOrden | null; enlace: string | null }

export function CostosYControles({ ordenId, datos, puedeRegistrarGasto, puedeRevisarGasto, puedeVerCosteo, ordenCerrada, esAdministracion = false, delCodigo = null, conCodigo = false }: {
  ordenId: string
  datos: Datos
  puedeRegistrarGasto: boolean
  puedeRevisarGasto: boolean
  puedeVerCosteo: boolean
  ordenCerrada: boolean
  /** Administración además carga los trámites de placas y la comisión de venta de la OT. */
  esAdministracion?: boolean
  delCodigo?: CostoDelCodigoEnOt | null
  /** La unidad tiene código interno (no PLANTA): sus OS y recibos ya suman a ese código. Va aparte de `delCodigo`, que solo llega con `costos.ver`. */
  conCodigo?: boolean
}) {
  return <div className="space-y-5">
    {puedeVerCosteo && <ResumenCosteo ordenId={ordenId} lineas={datos.costeo} delCodigo={delCodigo} />}
    <GastosDeAreas ordenId={ordenId} datos={datos} puedeRegistrar={puedeRegistrarGasto && !ordenCerrada} puedeRevisar={puedeRevisarGasto} esAdministracion={esAdministracion} conCodigo={conCodigo} />
  </div>
}

/** El ingreso del vehículo de la OT, donde va hoy su ficha: `enlace` nulo si quien mira no ve los vehículos o no hay ingreso. */
/** El ingreso donde va la ficha: `null` si la OT no tiene ninguno enlazado; `'sin-leer'` si la base no contestó; `'no-lo-ve'` a quien no abre Vehículos. */
export type FichaEnElVehiculo = { id: string; ingreso_en: string } | null | 'sin-leer' | 'no-lo-ve'

export function ControlDeSalida({ ordenId, datos, puedeControlar, puedeVerCosteo, puedeSolicitar, ordenCerrada, enElVehiculo }: {
  ordenId: string
  datos: Datos
  puedeControlar: boolean
  puedeVerCosteo: boolean
  puedeSolicitar: boolean
  ordenCerrada: boolean
  enElVehiculo: FichaEnElVehiculo
}) {
  const salidaCompleta = Boolean(datos.control?.salida_cerrada_en && datos.control.escaneo_ruta)
  return <div className="space-y-4">
    {puedeControlar && !ordenCerrada
      ? <FichaVehicular ordenId={ordenId} datos={datos} />
      : (puedeControlar || puedeVerCosteo) && <FichaEnLectura ordenId={ordenId} datos={datos} enElVehiculo={enElVehiculo} />}
    <RevisionDeSalida ordenId={ordenId} datos={datos}
      puedeSolicitar={puedeSolicitar && !ordenCerrada} salidaCompleta={salidaCompleta} />
  </div>
}

/**
 * Lo único que Costos le pide a Tesorería desde la OT: revisar la salida. La
 * tarjeta de «Pagos solicitados a Tesorería» de la pestaña Costos se retiró el
 * 2026-10-01 a pedido de la empresa.
 */
function RevisionDeSalida({ ordenId, datos, puedeSolicitar, salidaCompleta }: {
  ordenId: string
  datos: Datos
  puedeSolicitar: boolean
  salidaCompleta: boolean
}) {
  const solicitudes = datos.solicitudes.filter((solicitud) => solicitud.tipo === 'SALIDA_OT')
  return (
    <Tarjeta>
      <TarjetaCabecera titulo="Revisión financiera para la salida"
        ayuda="Se solicita después de cerrar la ficha de salida y adjuntar el escaneo firmado." />
      <TarjetaCuerpo className="space-y-4">
        {puedeSolicitar && salidaCompleta && <NuevaSolicitud ordenId={ordenId} />}
        {puedeSolicitar && !salidaCompleta &&
          <p className="text-sm text-texto-suave">Completa la ficha de salida y adjunta el escaneo firmado para solicitar la revisión a Tesorería.</p>}
        {solicitudes.length === 0 ? <SinDatos compacto titulo="Todavía no hay solicitudes de este paso" /> :
          <ol className="space-y-2">{solicitudes.map(s => <li key={s.id} className="rounded-[var(--radius-base)] border border-borde p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>Revisión para salida</strong><Insignia tono={definir(ESTADO_SOLICITUD_TESORERIA, s.estado).tono}>{definir(ESTADO_SOLICITUD_TESORERIA, s.estado).etiqueta}</Insignia></div>
            <p className="mt-1 whitespace-pre-wrap">{s.concepto}</p>
            <p className="mt-1 text-xs text-texto-suave">{fechaHora(s.creado_en)} · {s.solicitante ? `${s.solicitante.nombres} ${s.solicitante.apellidos}` : 'Costos y Materiales'}</p>
            {s.respuesta && <p className="mt-2 rounded-[var(--radius-base)] bg-superficie-2 p-2">Tesorería: {s.respuesta}</p>}
          </li>)}</ol>}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * El costo a la fecha, con la misma barra repartida del expediente: antes eran
 * dos cajas fijas —soles y dólares— con cada fuente en renglones, y la de
 * dólares salía llena de ceros en casi todas las órdenes. El detalle línea por
 * línea vive en el expediente. Con código interno, lo grande es el costo del
 * código, que es el de la unidad; lo de la OT queda plegado debajo, como en el
 * expediente, para que nadie se lleve esa parte como el costo.
 */
function ResumenCosteo({ ordenId, lineas, delCodigo }: { ordenId: string; lineas: Datos['costeo']; delCodigo: CostoDelCodigoEnOt | null }) {
  const { monedas, sinPrecio } = composicionDelCosto(lineas)
  const enlaceDetalle = <Link href={`/ordenes/${ordenId}/expediente#costo`} className="inline-flex min-h-11 items-center text-xs text-acento hover:underline sm:min-h-0">Ver el detalle línea por línea</Link>
  const deLaOt = <>
    {monedas.length === 0
      ? <SinDatos compacto titulo="Todavía no hay costo" descripcion="Se suma al despachar o sacar material a la unidad, al cerrar la planilla del mes, al aprobar un gasto de área y al cargar los gastos del mes." />
      : monedas.map(c => <ComposicionDelCosto key={c.moneda} composicion={c} rotulo={delCodigo ? 'Cargado a esta OT' : undefined} />)}
    {sinPrecio > 0 && <p role="status" className="text-sm text-aviso">
      {sinPrecio === 1 ? 'Un material entregado sigue sin precio' : `${sinPrecio} materiales entregados siguen sin precio`}: el costo está incompleto hasta que Logística los valorice.
    </p>}
    <p className="text-xs text-texto-suave">El material vale su último precio de compra al momento de la entrega; si no tiene compra, el precio que fijó Logística en la valorización del almacén.</p>
  </>
  if (!delCodigo) {
    return <Tarjeta>
      <TarjetaCabecera titulo="Costo acumulado de la OT" ayuda="Material despachado y sacado a la unidad, merma de Diseño, planilla repartida por RR. HH., gastos aprobados de las áreas, servicios del local y gastos de operación de Administración."
        acciones={enlaceDetalle} />
      <TarjetaCuerpo className="space-y-4">{deLaOt}</TarjetaCuerpo>
    </Tarjeta>
  }
  const c = delCodigo.costo
  const falta = c ? faltanteDelCosto({ sinPrecio: c.sinPrecio, horasSinCosto: c.sinCosto, sinCambio: c.sinCambio }) : null
  return <Tarjeta>
    <TarjetaCabecera titulo="Costo de la unidad"
      ayuda={`Se costea por su código interno, ${delCodigo.codigo}: la mano de obra del reporte diario, la mano de obra subcontratada (lo pactado con cada soldador u oficio que lleva RR. HH.), las salidas del almacén con su merma, lo que un área compró para ella, las OS, los demás subcontratos, los gastos del mes, los gastos aprobados en esta OT y la caja. Es el mismo costo que ve Gerencia en Códigos internos.`}
      acciones={delCodigo.enlace ? <Link href={delCodigo.enlace} className="inline-flex min-h-11 items-center text-xs text-acento hover:underline sm:min-h-0">Ver el costo del código</Link> : undefined} />
    <TarjetaCuerpo className="space-y-4">
      {c
        ? <Indicador className="sm:max-w-sm" titulo="Costo hasta hoy" tono={falta ? 'aviso' : 'neutro'}
            valor={<span data-costo-del-codigo-en-ot={c.pen}>{moneda(c.pen)}</span>}
            pie={falta
              ?? (c.cierre
                ? `Cerrado el ${fecha(c.cierre.en)} en ${moneda(c.cierre.costo)}`
                : c.pen <= 0
                  ? 'Todavía nada costeado: suma con el reporte diario, las salidas del almacén, las OS y los gastos'
                  : 'Todo en soles, con lo que está en dólares al cambio de Contabilidad')} />
        : <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso">
            No se pudo leer el costo del código {delCodigo.codigo}. Recarga la pantalla; si sigue igual, avisa a Sistemas.
          </p>}
      <SeccionDesplegable titulo="Lo cargado solo a esta OT"
        descripcion="No es el costo de la unidad: ese es el de su código.">
        <div className="space-y-4">
          <p className="text-sm text-texto-suave">
            Como se costeaba la OT antes del código. Los gastos aprobados y la merma de esta OT ya están en el costo del código; la planilla
            repartida no, porque el código cuenta las horas de cada persona.
          </p>
          {deLaOt}{enlaceDetalle}
        </div>
      </SeccionDesplegable>
    </TarjetaCuerpo>
  </Tarjeta>
}

function GastosDeAreas({ ordenId, datos, puedeRegistrar, puedeRevisar, esAdministracion, conCodigo }: {
  ordenId: string; datos: Datos; puedeRegistrar: boolean; puedeRevisar: boolean; esAdministracion: boolean; conCodigo: boolean
}) {
  const [id, setId] = useState(() => crypto.randomUUID())
  const formulario = useRef<HTMLFormElement>(null)
  // Al entrar, el formulario se vacía junto con el id nuevo: lleno, un toque
  // tardío tras el verde registraba el mismo gasto otra vez (duodécima pasada).
  const vaciar = () => {
    formulario.current?.reset()
    setId(crypto.randomUUID())
  }
  // Si el envío ya había entrado la primera vez, lo escrito después no se
  // guardó: el formulario se vacía igual, con un id nuevo, para que el próximo
  // gasto no choque con ese.
  const { alEnviar, enviando, resultado, error } = useEnvio(async (previo: unknown, datos: FormData) => {
    const salida = await registrarGastoArea(previo, datos)
    if (!salida.ok && yaEntroLaPrimeraVez(salida.error)) vaciar()
    return salida
  }, vaciar, { siSeVa: { que: 'el gasto', enlace: 'Volver al gasto' } })
  const yaEntro = yaEntroLaPrimeraVez(error)
  // El cursor va al aviso: con el formulario vacío, caía a la página y el «ya
  // quedó» no se anunciaba (decimotercera pasada).
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  return <Tarjeta>
    <TarjetaCabecera titulo="Gastos de las áreas" ayuda="Cada área adjunta el comprobante de su OT. Administración aprueba; solo entonces se suma al costo." />
    <TarjetaCuerpo className="space-y-4">
      {puedeRegistrar && <Pliegue titulo="Registrar gasto de mi área" enCaja>
        <form ref={formulario} onSubmit={alEnviar} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="orden_id" value={ordenId} />
          {conCodigo && <p className="sm:col-span-2 text-sm text-texto-suave">Un servicio que ya tiene su orden de servicio, una compra de tu área con su orden de compra, un subcontrato de Administración con su recibo por honorarios registrado, o un subcontrato de mano de obra que Recursos Humanos ya registró (suma lo pactado desde que se registra, con recibo o sin él) ya suma al costo del código: no lo registres aquí, que se contaría dos veces.</p>}
          <Campo etiqueta="Tipo" htmlFor="gasto-tipo" requerido><Seleccion id="gasto-tipo" name="tipo" defaultValue="SERVICIO"><option value="SERVICIO">Servicio</option><option value="TRANSPORTE">Transporte</option><option value="VIATICO">Viático</option><option value="SUBCONTRATO">Subcontrato</option><option value="OTRO">Otro</option>{esAdministracion && <><option value="TRAMITE">Trámites de placas y documentación</option><option value="COMISION">Comisión de venta</option></>}</Seleccion></Campo>
          <Campo etiqueta="Fecha" htmlFor="gasto-fecha" requerido><Entrada id="gasto-fecha" type="date" name="fecha" required /></Campo>
          <Campo etiqueta="Importe" htmlFor="gasto-monto" requerido ayuda="Sin el IGV si el comprobante es factura; completo si es boleta, ticket o recibo por honorarios."><Entrada id="gasto-monto" type="number" min="0.01" step="0.01" name="monto" required /></Campo>
          <Campo etiqueta="Moneda" htmlFor="gasto-moneda" requerido><Seleccion id="gasto-moneda" name="moneda" defaultValue="PEN"><option value="PEN">Soles</option><option value="USD">Dólares</option></Seleccion></Campo>
          <div className="sm:col-span-2"><Campo etiqueta="Descripción y referencia" htmlFor="gasto-descripcion" requerido><AreaTexto id="gasto-descripcion" name="descripcion" minLength={10} maxLength={500} required rows={2} /></Campo></div>
          <div className="sm:col-span-2"><Campo etiqueta="Comprobante PDF" htmlFor="gasto-pdf" requerido><ElegirArchivo id="gasto-pdf" name="pdf" accept="application/pdf,.pdf" hastaMb={15} required /></Campo></div>
          {error && <p ref={aviso} tabIndex={-1} role="alert" data-ya-entro={yaEntro || undefined} className={yaEntro ? 'sm:col-span-2 rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto' : 'sm:col-span-2 text-sm text-peligro'}>{error}</p>}
          {resultado?.ok && <p role="status" className="sm:col-span-2 text-sm text-exito">{resultado.mensaje}</p>}
          <Boton type="submit" cargando={enviando}>Enviar para revisión</Boton>
        </form>
      </Pliegue>}
      {datos.gastos.length === 0 ? <SinDatos compacto titulo="Todavía no hay gastos registrados en esta OT" descripcion={puedeRegistrar ? 'Regístralo con «Registrar gasto de mi área».' : 'Cada área registra el suyo con su comprobante.'} /> :
        <ol className="space-y-3">{datos.gastos.map(g => <li key={g.id} className="rounded-[var(--radius-base)] border border-borde p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><strong>{g.descripcion}</strong><Insignia tono={definir(ESTADO_GASTO_AREA, g.estado).tono}>{definir(ESTADO_GASTO_AREA, g.estado).etiqueta}</Insignia></div>
          <p className="mt-1 text-texto-suave">{g.area?.nombre ?? 'Área'} · {definir(TIPO_GASTO_AREA, g.tipo).etiqueta} · {fecha(g.fecha)} · {moneda(g.monto, g.moneda === 'USD' ? 'USD' : 'PEN')}</p>
          {g.url && <a className="text-acento underline" href={g.url} target="_blank" rel="noopener noreferrer" data-visor-nombre={`Comprobante: ${g.descripcion}`}>Ver comprobante</a>}
          {g.observacion_revision && <p className="mt-2 text-peligro">Observación: {g.observacion_revision}</p>}
          {conCodigo && puedeRevisar && g.estado === 'PENDIENTE' && (g.tipo === 'SERVICIO' || g.tipo === 'SUBCONTRATO' || g.tipo === 'OTRO') &&
            <p className="mt-2 text-aviso" data-aviso-doble-conteo>Antes de aprobar: si este {g.tipo === 'SERVICIO' ? 'servicio ya tiene su orden de servicio' : g.tipo === 'OTRO' ? 'gasto es una compra que el área ya hizo con su orden de compra' : 'subcontrato ya tiene su recibo por honorarios registrado, o es mano de obra que Recursos Humanos ya registró como subcontrato'}, obsérvalo; aprobado, se sumaría dos veces al costo del código.</p>}
          {puedeRevisar && g.estado === 'PENDIENTE' && <RevisionGasto id={g.id} ordenId={ordenId} />}
        </li>)}</ol>}
    </TarjetaCuerpo>
  </Tarjeta>
}

function RevisionGasto({ id, ordenId }: { id: string; ordenId: string }) {
  const { alEnviar, enviando, resultado, error } = useEnvio(revisarGastoArea, undefined, { siSeVa: { que: 'la revisión del gasto', enlace: 'Volver al gasto' }, documento: id })
  return <form onSubmit={alEnviar} className="mt-3 space-y-2 border-t border-borde pt-3">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="orden_id" value={ordenId} />
    <Campo etiqueta="Decisión de Administración" htmlFor={'decision-' + id}><Seleccion id={'decision-' + id} name="estado" defaultValue="APROBADO"><option value="APROBADO">Aprobar</option><option value="OBSERVADO">Observar</option></Seleccion></Campo>
    <Campo etiqueta="Motivo si observas" htmlFor={'motivo-' + id}><Entrada id={'motivo-' + id} name="observacion_revision" maxLength={1000} /></Campo>
    {error && <p role="alert" className="text-peligro">{error}</p>}{resultado?.ok && <p role="status" className="text-exito">{resultado.mensaje}</p>}
    <Boton type="submit" tamano="sm" cargando={enviando}>Guardar revisión</Boton>
  </form>
}

function estadoDeItem(valor: unknown, fase: 'ingreso' | 'salida'): string {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return ''
  const dato = Reflect.get(valor, fase)
  return typeof dato === 'string' ? dato : ''
}

const CATEGORIAS_DE_LA_FICHA: [string, string][] = [
  ['CABINA_EXTERIOR', 'Cabina exterior'], ['ACCESORIOS', 'Accesorios'], ['CABINA_INTERIOR', 'Cabina interior'], ['HERRAMIENTAS', 'Herramientas'],
]
const ESTADO_DE_ITEM: Record<string, string> = { CONFORME: 'Conforme', NO_TIENE: 'No tiene', OBSERVADO: 'Observado' }

/**
 * La ficha para quien solo la consulta. Salía como un formulario apagado y
 * vacío, sin botón de guardar, y parecía que faltaba llenarlo: desde el
 * 2026-10-15 la ficha va en el ingreso de cada vehículo. La que sí se llenó en
 * la OT se lee aquí con lo que tiene.
 */
function FichaEnLectura({ ordenId, datos, enElVehiculo }: { ordenId: string; datos: Datos; enElVehiculo: FichaEnElVehiculo }) {
  const c = datos.control
  if (!c) {
    const ingreso = typeof enElVehiculo === 'string' ? null : enElVehiculo
    return <Tarjeta data-ficha-en-el-vehiculo>
      <TarjetaCabecera titulo="Ficha única de ingreso y salida" />
      <TarjetaCuerpo>
        <SinDatos compacto titulo="Se llena en el ingreso del vehículo, no en la OT"
          descripcion={ingreso
            ? `El vehículo de esta OT entró a la planta el ${fecha(ingreso.ingreso_en)}.`
            : `${enElVehiculo === 'sin-leer' ? 'No se pudo leer su ingreso: vuelve a cargar la pantalla. ' : enElVehiculo === null ? 'Esta OT todavía no tiene enlazado el ingreso de su vehículo. ' : ''}Requerimientos la lleva en «Vehículos», con las fotos de cómo entró y cómo salió la unidad.`}
          accion={ingreso && <Link href={`/vehiculos/${ingreso.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0">Ver su ficha en Vehículos</Link>} />
      </TarjetaCuerpo>
    </Tarjeta>
  }
  const partes: [string, string | null][] = [
    ['Placa', c.placa], ['Marca', c.marca],
    ['Ingreso', [c.fecha_ingreso && fecha(c.fecha_ingreso), c.conductor_ingreso, c.dni_ingreso && `DNI ${c.dni_ingreso}`].filter(Boolean).join(' · ')],
    ['Combustible al ingreso', c.combustible_ingreso],
    ['Salida', [c.fecha_salida && fecha(c.fecha_salida), c.conductor_salida, c.dni_salida && `DNI ${c.dni_salida}`].filter(Boolean).join(' · ')],
    ['Combustible a la salida', c.combustible_salida],
    ['Accesorios adicionales', c.adicionales], ['Trabajos realizados', c.trabajos],
    ['Observación de ingreso', c.observacion_ingreso], ['Observación de salida', c.observacion_salida],
  ]
  const items = c.items && typeof c.items === 'object' && !Array.isArray(c.items) ? c.items : {}
  return <Tarjeta>
    <TarjetaCabecera titulo="Ficha única de ingreso y salida"
      descripcion={`Ingreso: ${c.ingreso_cerrado_en ? `cerrado el ${fechaHora(c.ingreso_cerrado_en)}` : 'sin cerrar'} · Salida: ${c.salida_cerrada_en ? `cerrada el ${fechaHora(c.salida_cerrada_en)}` : 'sin cerrar'}`}
      acciones={<span className="flex flex-wrap items-center gap-x-4 text-sm">
        <a className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0" href={`/ordenes/${ordenId}/control-vehicular/pdf`} target="_blank" rel="noopener noreferrer">Descargar ficha PDF</a>
        {datos.escaneoUrl && <a className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0" href={datos.escaneoUrl} target="_blank" rel="noopener noreferrer">Ver escaneo firmado</a>}
      </span>} />
    <TarjetaCuerpo className="space-y-4">
      <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {partes.filter(([, valor]) => valor?.trim()).map(([rotulo, valor]) => <ConRotulo key={rotulo} rotulo={rotulo}><span className="whitespace-pre-wrap">{valor}</span></ConRotulo>)}
      </dl>
      {CATEGORIAS_DE_LA_FICHA.map(([clave, titulo]) => {
        const marcados = datos.items.filter((i) => i.categoria === clave)
          .map((i) => ({ ...i, ingreso: estadoDeItem(Reflect.get(items, i.codigo), 'ingreso'), salida: estadoDeItem(Reflect.get(items, i.codigo), 'salida') }))
          .filter((i) => i.ingreso || i.salida)
        return marcados.length > 0 && <Pliegue key={clave} enCaja titulo={`${titulo} (${marcados.length})`}>
          <ul className="divide-y divide-borde text-sm">
            {marcados.map((i) => <li key={i.codigo} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span>{i.nombre}</span>
              <span className="text-xs text-texto-suave">Ingreso: {ESTADO_DE_ITEM[i.ingreso] ?? 'pendiente'} · Salida: {ESTADO_DE_ITEM[i.salida] ?? 'pendiente'}</span>
            </li>)}
          </ul>
        </Pliegue>
      })}
    </TarjetaCuerpo>
  </Tarjeta>
}

/** El formulario, solo para quien la llena: a quien consulta, `FichaEnLectura`. */
function FichaVehicular({ ordenId, datos }: { ordenId: string; datos: Datos }) {
  const c = datos.control
  const ingresoCerrado = Boolean(c?.ingreso_cerrado_en)
  const salidaCerrada = Boolean(c?.salida_cerrada_en)
  const { alEnviar, enviando, resultado, error } = useEnvio(guardarControlVehicular, undefined, { siSeVa: { que: 'el control vehicular', enlace: 'Volver al control' } })
  const escaneo = useEnvio(adjuntarControlFirmado, undefined, { siSeVa: { que: 'el escaneo firmado', enlace: 'Volver al control' } })
  function enviar(evento: React.FormEvent<HTMLFormElement>) {
    const boton = (evento.nativeEvent as SubmitEvent).submitter
    const accion = boton instanceof HTMLButtonElement ? boton.value : 'GUARDAR'
    if (accion !== 'GUARDAR' && !window.confirm(accion === 'CERRAR_INGRESO' ? '¿Cerrar el ingreso de esta OT? Sus datos quedarán fijos.' : '¿Cerrar la salida? Solo podrás adjuntar el escaneo firmado.')) {
      evento.preventDefault(); return
    }
    alEnviar(evento, d => d.set('accion', accion))
  }
  return <Tarjeta>
    <TarjetaCabecera titulo="Ficha única de ingreso y salida" ayuda="Usa el formato de inspección vehicular de Metal Work. Guarda avances, cierra cada etapa y descarga la misma ficha para firmarla." />
    <TarjetaCuerpo className="space-y-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <span>Ingreso: {ingresoCerrado ? fechaHora(c?.ingreso_cerrado_en ?? '') : 'pendiente'}</span>
        <span>Salida: {salidaCerrada ? fechaHora(c?.salida_cerrada_en ?? '') : 'pendiente'}</span>
        <a className="text-acento underline" href={'/ordenes/' + ordenId + '/control-vehicular/pdf'} target="_blank" rel="noopener noreferrer">Descargar ficha PDF</a>
        {datos.escaneoUrl && <a className="text-acento underline" href={datos.escaneoUrl} target="_blank" rel="noopener noreferrer">Ver escaneo firmado</a>}
      </div>
      <form onSubmit={enviar} className="space-y-5">
        <input type="hidden" name="orden_id" value={ordenId} />
        <fieldset disabled={enviando || salidaCerrada} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo etiqueta="Placa" htmlFor="cv-placa"><Entrada id="cv-placa" name="placa" maxLength={30} defaultValue={c?.placa ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Marca" htmlFor="cv-marca"><Entrada id="cv-marca" name="marca" maxLength={80} defaultValue={c?.marca ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Conductor al ingreso" htmlFor="cv-ci"><Entrada id="cv-ci" name="conductor_ingreso" maxLength={120} defaultValue={c?.conductor_ingreso ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="DNI al ingreso" htmlFor="cv-di"><Entrada id="cv-di" name="dni_ingreso" maxLength={20} defaultValue={c?.dni_ingreso ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Fecha de ingreso" htmlFor="cv-fi"><Entrada id="cv-fi" name="fecha_ingreso" type="date" defaultValue={c?.fecha_ingreso ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Combustible al ingreso" htmlFor="cv-combi"><Entrada id="cv-combi" name="combustible_ingreso" maxLength={40} defaultValue={c?.combustible_ingreso ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Conductor a la salida" htmlFor="cv-cs"><Entrada id="cv-cs" name="conductor_salida" maxLength={120} defaultValue={c?.conductor_salida ?? ''} /></Campo>
            <Campo etiqueta="DNI a la salida" htmlFor="cv-ds"><Entrada id="cv-ds" name="dni_salida" maxLength={20} defaultValue={c?.dni_salida ?? ''} /></Campo>
            <Campo etiqueta="Fecha de salida" htmlFor="cv-fs"><Entrada id="cv-fs" name="fecha_salida" type="date" defaultValue={c?.fecha_salida ?? ''} /></Campo>
            <Campo etiqueta="Combustible a la salida" htmlFor="cv-combs"><Entrada id="cv-combs" name="combustible_salida" maxLength={40} defaultValue={c?.combustible_salida ?? ''} /></Campo>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Accesorios adicionales" htmlFor="cv-ad"><AreaTexto id="cv-ad" name="adicionales" rows={2} defaultValue={c?.adicionales ?? ''} /></Campo>
            <Campo etiqueta="Trabajos realizados" htmlFor="cv-tr"><AreaTexto id="cv-tr" name="trabajos" rows={2} defaultValue={c?.trabajos ?? ''} /></Campo>
            <Campo etiqueta="Observación de ingreso" htmlFor="cv-oi"><AreaTexto id="cv-oi" name="observacion_ingreso" rows={2} defaultValue={c?.observacion_ingreso ?? ''} readOnly={ingresoCerrado} /></Campo>
            <Campo etiqueta="Observación de salida" htmlFor="cv-os"><AreaTexto id="cv-os" name="observacion_salida" rows={2} defaultValue={c?.observacion_salida ?? ''} /></Campo>
          </div>
          {CATEGORIAS_DE_LA_FICHA.map(([cat, titulo]) => <Pliegue key={cat} enCaja titulo={titulo}>
            <div className="space-y-3">{datos.items.filter(i => i.categoria === cat).map(i => {
              const estados = c?.items && typeof c.items === 'object' && !Array.isArray(c.items) ? Reflect.get(c.items, i.codigo) : null
              return <div key={i.codigo} className="grid gap-2 border-b border-borde pb-3 sm:grid-cols-[1fr_10rem_10rem]">
                <span className="self-center text-sm">{i.nombre}</span>
                {(['ingreso','salida'] as const).map(fase => <label key={fase} className="text-xs text-texto-suave">{fase === 'ingreso' ? 'Ingreso' : 'Salida'}
                  <Seleccion aria-label={i.nombre + ' al ' + fase} name={fase + '_' + i.codigo} defaultValue={estadoDeItem(estados, fase)} disabled={fase === 'ingreso' && ingresoCerrado}>
                    <option value="">Pendiente</option><option value="CONFORME">Conforme</option><option value="NO_TIENE">No tiene</option><option value="OBSERVADO">Observado</option>
                  </Seleccion>
                </label>)}
              </div>
            })}</div>
          </Pliegue>)}
        </fieldset>
        {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
        {resultado?.ok && <p role="status" className="text-sm text-exito">{resultado.mensaje}</p>}
        {!salidaCerrada && <div className="flex flex-wrap gap-2">
          <Boton type="submit" value="GUARDAR" cargando={enviando} variante="secundario">Guardar avance</Boton>
          {!ingresoCerrado && <Boton type="submit" value="CERRAR_INGRESO" cargando={enviando}>Cerrar ingreso</Boton>}
          {ingresoCerrado && <Boton type="submit" value="CERRAR_SALIDA" cargando={enviando}>Cerrar salida</Boton>}
        </div>}
      </form>
      {salidaCerrada && !c?.escaneo_ruta && <form onSubmit={escaneo.alEnviar} className="space-y-2 rounded-[var(--radius-base)] border border-borde p-3">
        <input type="hidden" name="orden_id" value={ordenId} />
        <Campo etiqueta="Escaneo firmado en PDF" htmlFor="cv-scan" requerido><ElegirArchivo id="cv-scan" name="pdf" accept="application/pdf,.pdf" hastaMb={15} required /></Campo>
        {escaneo.error && <p role="alert" className="text-peligro">{escaneo.error}</p>}
        {escaneo.resultado?.ok && <p role="status" className="text-exito">{escaneo.resultado.mensaje}</p>}
        <Boton type="submit" cargando={escaneo.enviando}>Adjuntar escaneo firmado</Boton>
      </form>}
    </TarjetaCuerpo>
  </Tarjeta>
}

/** Solo se pinta con la salida cerrada y su escaneo firmado adjunto. */
function NuevaSolicitud({ ordenId }: { ordenId: string }) {
  const { alEnviar, enviando, resultado, error } = useEnvio(solicitarTesoreria, undefined, { siSeVa: { que: 'el pedido a Tesorería', enlace: 'Volver al pedido' } })
  return <form onSubmit={alEnviar} className="grid gap-3 rounded-[var(--radius-base)] border border-borde p-4">
    <input type="hidden" name="orden_id" value={ordenId} />
    <p className="text-xs text-texto-suave">Lista de salida completada.</p>
    <Campo etiqueta="Concepto y referencia" htmlFor="solicitud-concepto" requerido ayuda="Indica el motivo de la revisión."><AreaTexto id="solicitud-concepto" name="concepto" minLength={10} maxLength={1000} required rows={3} /></Campo>
    {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
    {resultado?.ok && <p role="status" className="text-sm text-exito">{resultado.mensaje}</p>}
    <div><Boton type="submit" tamano="sm" cargando={enviando}>Enviar a Tesorería</Boton></div>
  </form>
}
