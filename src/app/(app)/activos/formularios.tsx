'use client'

import { Ban, FilePlus2, HandCoins, Pencil, Plus, RotateCcw, ShieldPlus, Signature } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'

import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana, SoloCerrar } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import { ACEPTA_ARCHIVO_ACTIVO, BUCKET_ACTIVOS, TIPO_ACTIVO, TIPOS_ARCHIVO_ACTIVO } from '@/lib/dominio/activos'
import { avisoDeCajaPideAtencion, monedaDeCuenta, type CuentaParaPagar } from '@/lib/dominio/caja'
import { MARGEN_DEL_PAGO } from '@/lib/dominio/detraccion'
import type { ClaveDelEnvio } from '@/lib/dominio/envios'
import { MAXIMO_MB_FINANZAS } from '@/lib/dominio/finanzas'
import { laCompilacionDeLaPestana, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { moneda as enMoneda } from '@/lib/format'

import { adjuntarDocumento, adjuntarPoliza, anularEnActivos, guardarActivo, reactivarActivo, registrarPagoDeActivo, registrarPoliza, registrarTransferencia } from './acciones'

/*
 * Los formularios del control de activos (observaciones de Administración,
 * entrega 5). Los archivos (la póliza, el documento, el comprobante) suben
 * primero a `activos/{id}/…` y después se anotan; si la anotación no entra, se
 * quitan (`subirArchivoFinanzas`). El id de cada alta vive fuera de la ventana
 * (`useIdDelEnvio`): un reintento no registra otro, y si aquel entró, la
 * ventana lo dice al volver a abrirse.
 */

export type DatosDelActivo = {
  id: string
  tipo: string
  descripcion: string
  marca: string | null
  modelo: string | null
  anio: number | null
  color: string | null
  placa: string | null
  vin: string | null
  numero_motor: string | null
  fecha_adquisicion: string | null
  valor_adquisicion: number | null
  moneda: string | null
  a_cargo_de: string | null
  notas: string | null
}

/** El verde de lo que entró, siempre montado: la región que nace con su texto no se anuncia. */
function Listo({ resultado, enlace }: { resultado: ResultadoAccion<{ id: string }> | null | undefined; enlace?: string }) {
  return (
    <p role="status" className={resultado?.ok ? 'basis-full text-sm text-exito sm:text-right' : 'sr-only'}>
      {resultado?.ok ? resultado.mensaje : ''}
      {resultado?.ok && enlace && (
        <>
          {' '}
          <Link href={enlace} className="font-medium text-acento underline">Ver su ficha</Link>
        </>
      )}
    </p>
  )
}

/** Sube el archivo elegido (si hay) a la carpeta del envío y después anota; sin archivo, solo anota. */
async function conArchivo(
  datos: FormData,
  carpeta: string,
  salio: () => void,
  anotar: (datos: FormData) => Promise<ResultadoAccion>,
  { obligatorio, falta }: { obligatorio: boolean; falta: string },
): Promise<ResultadoAccion> {
  const archivo = datos.get('archivo')
  datos.delete('archivo')
  // El campo que nadie tocó llega sin nombre; uno de 0 bytes es un archivo elegido, y vacío.
  const hay = archivo instanceof File && archivo.name !== ''
  if (hay && archivo.size === 0) return { ok: false, error: 'El archivo está vacío: elige otro.' }
  if (!hay && obligatorio) return { ok: false, error: falta }
  // Lo que no sale no queda pendiente: solo ahora el id se da por enviado.
  salio()
  if (!hay) return anotar(datos)
  datos.set('nombre', archivo.name)
  return subirArchivoFinanzas(BUCKET_ACTIVOS, carpeta, archivo, TIPOS_ARCHIVO_ACTIVO, (ruta) => {
    datos.set('ruta', ruta)
    return anotar(datos)
  })
}

/** El alta de un activo o su corrección. Corregir cambia la ficha que se ve: va con `corrige`. */
export function FormularioActivo({ activo, hoy }: { activo?: DatosDelActivo; hoy: string }) {
  const envio = useIdDelEnvio(activo ? undefined : 'activo')
  const [abierta, setAbierta] = useState(false)
  const [tipo, setTipo] = useState(activo?.tipo ?? 'VEHICULO')
  const [registrado, setRegistrado] = useState<string | null>(null)
  const id = activo?.id ?? envio.id

  async function guardar(_previo: unknown, datos: FormData) {
    if (!id) return { ok: false as const, error: 'Vuelve a abrir el formulario.' }
    if (!activo) envio.salio()
    return guardarActivo(null, datos)
  }
  const { alEnviar, enviando, error, resultado } = useEnvio(
    guardar,
    (r) => {
      if (!activo) {
        setRegistrado(r.datos?.id ?? null)
        envio.otro()
      }
      setAbierta(false)
    },
    activo ? { corrige: true } : { alYaEntrar: envio.otro },
  )
  const prefijo = activo ? `ac-${activo.id}` : 'ac-nuevo'

  return (
    <>
      {activo ? (
        <Boton variante="secundario" onClick={() => { setTipo(activo.tipo); setAbierta(true) }} data-corregir-activo>
          <Pencil aria-hidden className="size-4" />Corregir
        </Boton>
      ) : (
        <Boton onClick={() => { setTipo('VEHICULO'); envio.abrir(); setAbierta(true) }} data-registrar-activo>
          <Plus aria-hidden className="size-4" />Registrar activo
        </Boton>
      )}
      <Listo resultado={resultado} enlace={!activo && registrado ? `/activos/${registrado}` : undefined} />
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={activo ? 'Corregir el activo' : 'Registrar activo'}
        descripcion="Los vehículos llevan su placa o su VIN. La descripción, la marca y el modelo se guardan en mayúsculas."
        ancho="lg"
      >
        {!activo && <EnvioAnterior texto={envio.anterior} />}
        <form key={id ?? 'nuevo'} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id ?? ''} />
          <input type="hidden" name="alta" value={activo ? '0' : '1'} />
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Campo etiqueta="Clase" htmlFor={`${prefijo}-tipo`} requerido>
              <Seleccion id={`${prefijo}-tipo`} name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} required>
                {Object.entries(TIPO_ACTIVO).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
              </Seleccion>
            </Campo>
            <Campo etiqueta="Qué es" htmlFor={`${prefijo}-descripcion`} requerido>
              <Entrada id={`${prefijo}-descripcion`} name="descripcion" defaultValue={activo?.descripcion} required minLength={3} maxLength={120}
                placeholder={tipo === 'VEHICULO' ? 'Camioneta pick up' : 'Compresora de aire'} />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo etiqueta="Marca" htmlFor={`${prefijo}-marca`}>
              <Entrada id={`${prefijo}-marca`} name="marca" defaultValue={activo?.marca ?? ''} maxLength={60} />
            </Campo>
            <Campo etiqueta="Modelo" htmlFor={`${prefijo}-modelo`}>
              <Entrada id={`${prefijo}-modelo`} name="modelo" defaultValue={activo?.modelo ?? ''} maxLength={80} />
            </Campo>
            <Campo etiqueta="Año" htmlFor={`${prefijo}-anio`}>
              <Entrada id={`${prefijo}-anio`} name="anio" type="number" inputMode="numeric" min={1950} max={Number(hoy.slice(0, 4)) + 1}
                defaultValue={activo?.anio ?? ''} className="tabular" />
            </Campo>
          </div>
          {tipo === 'VEHICULO' && (
            <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
              <Campo etiqueta="Placa" htmlFor={`${prefijo}-placa`} ayuda="Con guion o sin él: ABC-123.">
                <Entrada id={`${prefijo}-placa`} name="placa" defaultValue={activo?.placa ?? ''} maxLength={12} className="uppercase tabular" autoCapitalize="characters" />
              </Campo>
              <Campo etiqueta="N° de serie (VIN)" htmlFor={`${prefijo}-vin`} ayuda="17 letras y números en los vehículos de 1981 en adelante.">
                <Entrada id={`${prefijo}-vin`} name="vin" defaultValue={activo?.vin ?? ''} maxLength={25} className="uppercase tabular" autoCapitalize="characters" />
              </Campo>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta={tipo === 'VEHICULO' ? 'N° de motor' : 'N° de serie'} htmlFor={`${prefijo}-motor`}>
              <Entrada id={`${prefijo}-motor`} name="motor" defaultValue={activo?.numero_motor ?? ''} maxLength={30} className="uppercase tabular" />
            </Campo>
            <Campo etiqueta="Color" htmlFor={`${prefijo}-color`}>
              <Entrada id={`${prefijo}-color`} name="color" defaultValue={activo?.color ?? ''} maxLength={40} />
            </Campo>
          </div>
          {tipo !== 'VEHICULO' && (
            <>
              <input type="hidden" name="placa" value="" />
              <input type="hidden" name="vin" value="" />
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_8rem]">
            <Campo etiqueta="Fecha de adquisición" htmlFor={`${prefijo}-fecha`}>
              <Entrada id={`${prefijo}-fecha`} name="fecha_adquisicion" type="date" max={hoy} defaultValue={activo?.fecha_adquisicion ?? ''} className="tabular" />
            </Campo>
            <Campo etiqueta="Valor de adquisición" htmlFor={`${prefijo}-valor`}>
              <Entrada id={`${prefijo}-valor`} name="valor" type="number" inputMode="decimal" min={0.01} step="0.01"
                defaultValue={activo?.valor_adquisicion ?? ''} className="tabular" />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor={`${prefijo}-moneda`}>
              <Seleccion id={`${prefijo}-moneda`} name="moneda" defaultValue={activo?.moneda ?? 'PEN'}>
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>
          <Campo etiqueta="A cargo de" htmlFor={`${prefijo}-cargo`} ayuda="Quién lo usa o dónde está: «Logística», «Gerencia», «Planta».">
            <Entrada id={`${prefijo}-cargo`} name="a_cargo_de" defaultValue={activo?.a_cargo_de ?? ''} maxLength={120} />
          </Campo>
          <Campo etiqueta="Notas" htmlFor={`${prefijo}-notas`}>
            <AreaTexto id={`${prefijo}-notas`} name="notas" rows={2} defaultValue={activo?.notas ?? ''} maxLength={1000} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto={activo ? 'Guardar' : 'Registrar activo'} />
        </form>
      </Ventana>
    </>
  )
}

/** Un alta con su archivo y su id fuera de la ventana: la póliza, la venta, el documento y el pago. */
function useAlta(
  clave: ClaveDelEnvio,
  accion: (datos: FormData, id: string, salio: () => void) => Promise<ResultadoAccion>,
  /** De qué es la ventana (la póliza que se paga, la venta, el activo): el pendiente de una no lo toma otra. */
  donde: string,
  alEntrar?: (mensaje: string) => void,
) {
  const envio = useIdDelEnvio(clave, undefined, donde)
  const [abierta, setAbierta] = useState(false)
  async function enviar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    if (!envio.id) return { ok: false, error: 'Vuelve a abrir el formulario.' }
    return accion(datos, envio.id, envio.salio)
  }
  const { alEnviar, enviando, error, resultado } = useEnvio(
    enviar,
    (hecho) => {
      envio.otro()
      setAbierta(false)
      alEntrar?.(hecho.mensaje ?? '')
    },
    { alYaEntrar: envio.otro },
  )
  return {
    envio,
    abierta,
    abrir() {
      envio.abrir()
      setAbierta(true)
    },
    cerrar: () => setAbierta(false),
    alEnviar,
    enviando,
    error,
    resultado,
  }
}

/** Administración carga el SOAT o el seguro, con su vigencia, su prima y la póliza escaneada. */
export function NuevaPoliza({ activoId, hoy }: { activoId: string; hoy: string }) {
  const a = useAlta('poliza_activo', (datos, id, salio) =>
    conArchivo(datos, id, salio, (d) => registrarPoliza(null, d), { obligatorio: false, falta: '' }), activoId)
  return (
    <>
      <Boton variante="secundario" tamano="sm" onClick={a.abrir} data-nueva-poliza>
        <ShieldPlus aria-hidden className="size-4" />Cargar SOAT o seguro
      </Boton>
      <Listo resultado={a.resultado} />
      <Ventana abierta={a.abierta} alCerrar={a.cerrar} titulo="SOAT o seguro"
        descripcion="Con su vigencia: Gerencia y Administración reciben el aviso a los 30, 15 y 7 días del vencimiento. Tesorería recibe el aviso para pagarlo." ancho="lg">
        <EnvioAnterior texto={a.envio.anterior} />
        <form key={a.envio.id ?? 'nueva'} onSubmit={a.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={a.envio.id ?? ''} />
          <input type="hidden" name="activo" value={activoId} />
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Campo etiqueta="Póliza" htmlFor="po-tipo" requerido>
              <Seleccion id="po-tipo" name="tipo" defaultValue="SOAT" required>
                <option value="SOAT">SOAT</option>
                <option value="SEGURO">Seguro</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="Aseguradora" htmlFor="po-aseguradora" requerido>
              <Entrada id="po-aseguradora" name="aseguradora" required minLength={2} maxLength={80} placeholder="Rímac Seguros" />
            </Campo>
          </div>
          <Campo etiqueta="N° de póliza o certificado" htmlFor="po-numero">
            <Entrada id="po-numero" name="numero" maxLength={40} className="tabular" />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Vale desde" htmlFor="po-desde" requerido>
              <Entrada id="po-desde" name="desde" type="date" defaultValue={hoy} required className="tabular" />
            </Campo>
            <Campo etiqueta="Vence" htmlFor="po-hasta" requerido>
              <Entrada id="po-hasta" name="hasta" type="date" required className="tabular" />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Campo etiqueta="Prima" htmlFor="po-monto" ayuda="Lo que cuesta. Si no se sabe todavía, déjalo vacío: con un pago de Tesorería queda pagado.">
              <Entrada id="po-monto" name="monto" type="number" inputMode="decimal" min={0.01} step="0.01" className="tabular" />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor="po-moneda">
              <Seleccion id="po-moneda" name="moneda" defaultValue="PEN">
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>
          <Campo etiqueta="Póliza escaneada" htmlFor="po-archivo" ayuda="El certificado del SOAT o la póliza del seguro.">
            <ElegirArchivo id="po-archivo" name="archivo" accept={ACEPTA_ARCHIVO_ACTIVO} hastaMb={MAXIMO_MB_FINANZAS} />
          </Campo>
          <PieDeVentana error={a.error} enviando={a.enviando} alCancelar={a.cerrar} texto="Cargar póliza" />
        </form>
      </Ventana>
    </>
  )
}

/** Administración registra la venta o el traspaso. Después adjunta los documentos notariales. */
export function NuevaTransferencia({ activoId, nombre, hoy, ofrecer }: { activoId: string; nombre: string; hoy: string; ofrecer: boolean }) {
  const [tipo, setTipo] = useState('VENTA')
  const a = useAlta('transferencia_activo', (datos, _id, salio) => {
    salio()
    return registrarTransferencia(null, datos)
  }, activoId)
  // Vendido, el botón se va, pero no el componente: su verde dice qué sigue
  // (adjuntar el acta), y desmontado se perdía con la página puesta al día.
  return (
    <>
      {ofrecer && (
        <Boton variante="secundario" onClick={() => { setTipo('VENTA'); a.abrir() }} data-nueva-transferencia>
          <Signature aria-hidden className="size-4" />Vender o traspasar
        </Boton>
      )}
      <Listo resultado={a.resultado} />
      <Ventana abierta={a.abierta} alCerrar={a.cerrar} titulo={`Vender o traspasar ${nombre}`}
        descripcion="El activo pasa a «vendido» o «traspasado» y deja de avisar sus vencimientos. Contabilidad, Tesorería y Gerencia reciben el aviso." ancho="lg">
        <EnvioAnterior texto={a.envio.anterior} />
        <form key={a.envio.id ?? 'nueva'} onSubmit={a.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={a.envio.id ?? ''} />
          <input type="hidden" name="activo" value={activoId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Qué es" htmlFor="tr-tipo" requerido>
              <Seleccion id="tr-tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} required>
                <option value="VENTA">Venta</option>
                <option value="TRASPASO">Traspaso</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="Fecha" htmlFor="tr-fecha" requerido>
              <Entrada id="tr-fecha" name="fecha" type="date" defaultValue={hoy} max={hoy} required className="tabular" />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Campo etiqueta={tipo === 'VENTA' ? 'Comprador' : 'A quién se traspasa'} htmlFor="tr-adquirente" requerido ayuda="La razón social o el nombre completo, como en el contrato.">
              <Entrada id="tr-adquirente" name="adquirente" required minLength={3} maxLength={160} className="uppercase" />
            </Campo>
            <Campo etiqueta="RUC o DNI" htmlFor="tr-documento">
              <Entrada id="tr-documento" name="documento" maxLength={20} inputMode="numeric" className="tabular" />
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Campo etiqueta={tipo === 'VENTA' ? 'Precio de venta' : 'Monto (si lo hay)'} htmlFor="tr-monto" requerido={tipo === 'VENTA'}>
              <Entrada id="tr-monto" name="monto" type="number" inputMode="decimal" min={0.01} step="0.01" required={tipo === 'VENTA'} className="tabular" />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor="tr-moneda">
              <Seleccion id="tr-moneda" name="moneda" defaultValue="PEN">
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>
          <Campo etiqueta="Notaría" htmlFor="tr-notaria">
            <Entrada id="tr-notaria" name="notaria" maxLength={120} />
          </Campo>
          <Campo etiqueta="Notas" htmlFor="tr-notas">
            <AreaTexto id="tr-notas" name="notas" rows={2} maxLength={1000} />
          </Campo>
          <PieDeVentana error={a.error} enviando={a.enviando} alCancelar={a.cerrar} texto={tipo === 'VENTA' ? 'Registrar venta' : 'Registrar traspaso'} />
        </form>
      </Ventana>
    </>
  )
}

/** La tarjeta de propiedad (del activo) o un documento notarial (de la venta o el traspaso). */
export function AdjuntarDocumento({ activoId, transferenciaId }: { activoId: string; transferenciaId?: string }) {
  const notarial = Boolean(transferenciaId)
  const a = useAlta('documento_activo', (datos, id, salio) =>
    conArchivo(datos, id, salio, (d) => adjuntarDocumento(null, d), { obligatorio: true, falta: 'Falta el archivo: adjunta el PDF o la foto del documento.' }),
  `${activoId}:${transferenciaId ?? 'activo'}`)
  const prefijo = notarial ? 'dn' : 'dp'
  return (
    <>
      <Boton variante="secundario" tamano="sm" onClick={a.abrir} data-adjuntar-documento={notarial ? 'notarial' : 'activo'}>
        <FilePlus2 aria-hidden className="size-4" />{notarial ? 'Adjuntar documento notarial' : 'Adjuntar documento'}
      </Boton>
      <Listo resultado={a.resultado} />
      <Ventana abierta={a.abierta} alCerrar={a.cerrar} titulo={notarial ? 'Documento notarial' : 'Documento del activo'}
        descripcion={notarial ? 'El acta, el contrato o la constancia de la notaría. Lo ven Contabilidad, Tesorería y Gerencia.' : 'La tarjeta de propiedad u otro documento del activo.'} ancho="md">
        <EnvioAnterior texto={a.envio.anterior} />
        <form key={a.envio.id ?? 'nuevo'} onSubmit={a.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={a.envio.id ?? ''} />
          <input type="hidden" name="activo" value={activoId} />
          <input type="hidden" name="transferencia" value={transferenciaId ?? ''} />
          {notarial ? (
            <input type="hidden" name="tipo" value="NOTARIAL" />
          ) : (
            <Campo etiqueta="Documento" htmlFor={`${prefijo}-tipo`} requerido>
              <Seleccion id={`${prefijo}-tipo`} name="tipo" defaultValue="TARJETA_DE_PROPIEDAD" required>
                <option value="TARJETA_DE_PROPIEDAD">Tarjeta de propiedad</option>
                <option value="OTRO">Otro documento</option>
              </Seleccion>
            </Campo>
          )}
          <Campo etiqueta="Qué documento es" htmlFor={`${prefijo}-titulo`} requerido>
            <Entrada id={`${prefijo}-titulo`} name="titulo" required minLength={3} maxLength={120}
              placeholder={notarial ? 'Acta de transferencia vehicular' : 'Tarjeta de identificación vehicular'} />
          </Campo>
          <Campo etiqueta="Archivo" htmlFor={`${prefijo}-archivo`} requerido>
            <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA_ARCHIVO_ACTIVO} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={a.error} enviando={a.enviando} alCancelar={a.cerrar} texto="Adjuntar" />
        </form>
      </Ventana>
    </>
  )
}

/** Un destino posible del pago; el de una póliza trae su prima, para que el pago nazca con ella. */
export type DestinoDePago = {
  valor: string
  etiqueta: string
  pideDetalle: boolean
  monto?: number | null
  moneda?: string | null
  /** Lo pagado en la moneda de la prima. */
  pagado?: number
  /** Lo pagado en la otra moneda: sin tipo de cambio no se resta, pero se dice. */
  pagadoOtra?: number
  /** Ya pagada: «Pagos y cobros» no la ofrece. */
  pagada?: boolean
}

/**
 * El verde del pago hecho desde una lista de la que la fila sale al pagarse
 * («SOAT y seguro por pagar»): va en la tarjeta, siempre montado, para que no
 * se vaya con la fila.
 */
type AvisoPagado = { mensaje: string; vez: number }

export function AvisoDelPago({ clave, className = '' }: { clave: string; className?: string }) {
  const [aviso] = useEstadoCompartido<AvisoPagado | null>(clave, null)
  // El texto va con la vez del pago: el segundo pago dice lo mismo y, sin
  // cambiar de nodo, el lector de pantalla no lo volvía a leer.
  return (
    <p role="status" data-aviso-del-pago
      className={aviso ? `text-sm ${avisoDeCajaPideAtencion(aviso.mensaje) ? 'text-aviso' : 'text-exito'} ${className}` : 'sr-only'}>
      {aviso && <span key={aviso.vez}>{aviso.mensaje}</span>}
    </p>
  )
}

/**
 * Tesorería registra un pago del activo —el SOAT, el seguro, la notaría, un
 * impuesto— o el cobro de la venta, con su comprobante, obligatorio, y la cuenta
 * de la caja de la que salió o a la que entró (migración 20270104300000).
 */
export function RegistrarPago({ activoId, activo, destinos, cuentas, inicial, lugar, hoy, texto = 'Registrar pago', pequeno = false, avisoEn }: {
  activoId: string
  /** El nombre del activo («ABC-123 · TOYOTA HILUX»): va en el título, en el nombre del botón y en el verde. */
  activo: string
  destinos: DestinoDePago[]
  cuentas: CuentaParaPagar[]
  inicial?: string
  /**
   * De qué ventana es el envío: la fila de una póliza, la venta, «Pagos y
   * cobros». Dos ventanas de la misma ficha no comparten el pendiente: el
   * cobro sin respuesta lo tomaba el impuesto de la otra (funcionalidad P1).
   */
  lugar: string
  hoy: string
  texto?: string
  pequeno?: boolean
  /** La fila que se paga sale de la lista: su verde lo dice `AvisoDelPago` con esta clave, fuera de la fila. */
  avisoEn?: string
}) {
  const [destino, setDestino] = useState(inicial ?? destinos[0]?.valor ?? '')
  const elegidoAlEnviar = useRef('')
  const [, setAviso] = useEstadoCompartido<AvisoPagado | null>(avisoEn, null)
  // En la ficha, el botón de la póliza pagada se va con su fila: qué pasó en la caja lo dice la página, como al anular.
  const avisar = useAvisoDeLaCaja()
  const a = useAlta('pago_activo', (datos, id, salio) => {
    elegidoAlEnviar.current = destinos.find((d) => d.valor === datos.get('destino'))?.etiqueta ?? ''
    datos.set('compilacion', laCompilacionDeLaPestana() ?? '')
    return conArchivo(datos, id, salio, (d) => registrarPagoDeActivo(null, d), { obligatorio: true, falta: 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).' })
  },
  `${activoId}:${lugar}`,
  // En la lista se dice de qué fue, porque la fila ya no está para decirlo.
  avisoEn ? (mensaje) => setAviso({ mensaje: `${activo} · ${elegidoAlEnviar.current} — ${mensaje}`, vez: Date.now() }) : avisar)
  const elegido = destinos.find((d) => d.valor === destino)
  // Lo elegido ya no está por pagar (la póliza se pagó o se anuló con la ventana abierta): el desplegable mostraba y
  // mandaba la primera opción, y lo del SOAT quedaba en el seguro (auditoría del 2026-12-23). Se elige otra vez.
  const yaNoEsta = destinos.length > 1 && !elegido
  const esPoliza = !yaNoEsta && destino.startsWith('poliza:')
  const esCobro = destino.endsWith(':COBRO_DE_VENTA')
  const [moneda, setMoneda] = useState('PEN')
  const [importe, setImporte] = useState('')
  const [dia, setDia] = useState(hoy)
  // La marca la decide el importe hasta que Tesorería la toca: una cuota no deja la póliza pagada sola.
  const [marca, setMarca] = useState<boolean | null>(null)
  const prima = esPoliza && elegido?.monto ? elegido.monto : null
  const saldo = prima === null ? null : Math.max(0, Math.round((prima - (elegido?.pagado ?? 0)) * 100) / 100)
  const otraMoneda = Boolean(esPoliza && elegido?.moneda && elegido.moneda !== moneda)
  const pagadoOtra = esPoliza ? (elegido?.pagadoOtra ?? 0) : 0
  // Marcada a mano mirando lo pagado: si eso cambió con la ventana abierta, la marca vuelve a salir del importe.
  const pagadoAhora = `${elegido?.pagado ?? 0}|${pagadoOtra}`
  const [pagadoVisto, setPagadoVisto] = useState(pagadoAhora)
  if (pagadoVisto !== pagadoAhora) {
    setPagadoVisto(pagadoAhora)
    if (marca) setMarca(null)
  }
  // Con algo pagado en otra moneda, o pagando en otra, no se sabe si cubre: decide Tesorería con la marca.
  const cubre = prima === null || (!otraMoneda && pagadoOtra === 0 && importe !== '' && Number(importe) >= (saldo ?? 0))
  const cancela = marca ?? cubre
  // Contra la prima, en su moneda: lo que quedaría por pagar con este importe, y si pasa (la base acepta S/ 1 de más en toda la póliza, por el redondeo).
  const enSuMoneda = saldo !== null && !otraMoneda
  const tope = enSuMoneda ? Math.round(((prima ?? 0) - (elegido?.pagado ?? 0) + MARGEN_DEL_PAGO) * 100) / 100 : null
  const quedaria = enSuMoneda ? Math.max(0, Math.round((saldo - (Number(importe) || 0)) * 100) / 100) : 0
  const deLaPrima = (n: number) => enMoneda(n, elegido?.moneda === 'USD' ? 'USD' : 'PEN')
  const deLaOtra = (n: number) => enMoneda(n, elegido?.moneda === 'USD' ? 'PEN' : 'USD')
  function elegir(valor: string) {
    const d = destinos.find((x) => x.valor === valor)
    setDestino(valor)
    // El pago nace con lo que falta de la prima, en su moneda; si se paga en otra, se cambia.
    setMoneda(d?.moneda ?? 'PEN')
    const falta = valor.startsWith('poliza:') && d?.monto && !d.pagadoOtra ? Math.max(0, Math.round((d.monto - (d.pagado ?? 0)) * 100) / 100) : 0
    setImporte(falta > 0 ? String(falta) : '')
    setMarca(null)
  }
  const prefijo = `pg-${activoId.slice(0, 8)}-${lugar.replace(/[^a-zA-Z0-9]/g, '').slice(-8)}`
  const delQue = inicial ? destinos.find((d) => d.valor === inicial)?.etiqueta : undefined
  return (
    <>
      <Boton variante="secundario" tamano={pequeno ? 'sm' : undefined} onClick={() => { elegir(inicial ?? destinos[0]?.valor ?? ''); setDia(hoy); a.abrir() }}
        aria-label={`${texto}: ${activo}${delQue ? ` · ${delQue}` : ''}`} data-registrar-pago-activo={inicial ?? ''}>
        <HandCoins aria-hidden className="size-4" />{texto}
      </Boton>
      <Ventana abierta={a.abierta} alCerrar={a.cerrar} titulo={`${esCobro ? 'Cobro' : 'Pago'}: ${activo}`}
        descripcion={esCobro
          ? 'Con su comprobante: el depósito o la constancia de la transferencia del comprador.'
          : 'Con su comprobante: el voucher, la constancia de la transferencia o el recibo pagado.'} ancho="lg">
        <EnvioAnterior texto={a.envio.anterior} />
        <SinCuentasEnLaCaja cuentas={cuentas} tipo={esCobro ? 'cobro' : 'pago'} />
        <form key={a.envio.id ?? 'nuevo'} onSubmit={a.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={a.envio.id ?? ''} />
          <input type="hidden" name="activo" value={activoId} />
          {avisoEn && <input type="hidden" name="desde_la_lista" value="si" />}
          <input type="hidden" name="pagado_al_abrir" value={esPoliza ? (elegido?.pagado ?? 0) : ''} />
          <input type="hidden" name="pagado_otra_al_abrir" value={esPoliza ? pagadoOtra : ''} />
          {(() => {
            // «Prima de US$ 800.00; ya se pagó S/ 3,000.00 en soles.»: lo pagado siempre después de «ya se pagó».
            const pagadoDicho = [
              elegido?.pagado ? deLaPrima(elegido.pagado) : null,
              pagadoOtra ? `${deLaOtra(pagadoOtra)} en ${elegido?.moneda === 'USD' ? 'soles' : 'dólares'}` : null,
            ].filter(Boolean).join(' y ')
            const ayuda = prima !== null ? `Prima de ${deLaPrima(prima)}${pagadoDicho ? `; ya se pagó ${pagadoDicho}` : ''}.` : undefined
            // Con una sola opción (la fila de una póliza) va como texto: el desplegable la cortaba en el teléfono.
            return destinos.length === 1 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-texto">{esCobro ? 'Qué se cobró' : 'Qué se pagó'}</p>
                <p className="text-sm text-texto" data-destino-del-pago>{destinos[0].etiqueta}</p>
                {ayuda && <p className="text-xs text-texto-suave">{ayuda}</p>}
                <input type="hidden" name="destino" value={destino} />
              </div>
            ) : (
              <Campo etiqueta={esCobro ? 'Qué se cobró' : 'Qué se pagó'} htmlFor={`${prefijo}-destino`} requerido ayuda={ayuda}
                error={yaNoEsta ? 'Lo que elegiste ya no está por pagar: mira cómo quedó antes de registrar otro pago.' : undefined}>
                <Seleccion id={`${prefijo}-destino`} name="destino" value={yaNoEsta ? '' : destino} onChange={(e) => elegir(e.target.value)} required>
                  {yaNoEsta && <option value="">Elige qué se pagó</option>}
                  {destinos.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
                </Seleccion>
              </Campo>
            )
          })()}
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_8rem]">
            <Campo etiqueta={esCobro ? 'Día del cobro' : 'Día del pago'} htmlFor={`${prefijo}-fecha`} requerido>
              <Entrada id={`${prefijo}-fecha`} name="fecha" type="date" value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} required className="tabular" />
            </Campo>
            <Campo etiqueta="Importe" htmlFor={`${prefijo}-monto`} requerido
              error={tope !== null && Number(importe) > tope ? `Pasa de lo que falta de la prima: ${deLaPrima(saldo ?? 0)}.` : undefined}>
              <Entrada id={`${prefijo}-monto`} name="monto" type="number" inputMode="decimal" min={0.01} max={tope?.toFixed(2)} step="0.01" required className="tabular"
                value={importe} onChange={(e) => setImporte(e.target.value)} />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor={`${prefijo}-moneda`} requerido>
              <Seleccion id={`${prefijo}-moneda`} name="moneda" value={moneda} onChange={(e) => setMoneda(e.target.value)} required>
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={monedaDeCuenta(moneda)} tipo={esCobro ? 'cobro' : 'pago'} dia={dia} monto={importe} prefijo={prefijo} costeo="aparte" />
          </div>
          <Campo etiqueta="Detalle" htmlFor={`${prefijo}-descripcion`} requerido={elegido?.pideDetalle}
            ayuda={elegido?.pideDetalle ? 'Qué se pagó: «Impuesto vehicular 2026», «Revisión técnica».' : undefined}>
            <Entrada id={`${prefijo}-descripcion`} name="descripcion" maxLength={300} required={elegido?.pideDetalle} minLength={elegido?.pideDetalle ? 3 : undefined} />
          </Campo>
          {esPoliza && (
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" name="cancela" value="si" checked={cancela} onChange={(e) => setMarca(e.target.checked)} className="mt-1 size-4 accent-[var(--acento)]" />
              <span>
                Con este pago la póliza queda pagada
                <span className="block text-xs text-texto-suave">
                  {otraMoneda
                    ? 'La prima está en otra moneda: márcalo si con este pago la póliza queda pagada; sin la marca seguiría «por pagar».'
                    : pagadoOtra > 0
                    ? `Ya hay ${deLaOtra(pagadoOtra)} pagados en otra moneda: márcalo si con este pago la póliza queda pagada.`
                    : prima === null
                      ? 'La póliza no tiene prima anotada: desmárcalo si es una cuota.'
                      : cubre
                        ? 'El importe cubre lo que falta de la prima.'
                        : cancela
                          ? `Queda pagada con ${deLaPrima(quedaria)} menos que la prima: déjalo marcado solo si es así.`
                          : `Es una cuota: le quedarían ${deLaPrima(quedaria)} por pagar. Márcalo solo si con esto queda pagada.`}
                </span>
              </span>
            </label>
          )}
          <Campo etiqueta={esCobro ? 'Comprobante del cobro' : 'Comprobante del pago'} htmlFor={`${prefijo}-archivo`} requerido>
            <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA_ARCHIVO_ACTIVO} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={a.error} enviando={a.enviando} alCancelar={a.cerrar} texto={esCobro ? 'Registrar cobro' : 'Registrar pago'} />
        </form>
      </Ventana>
    </>
  )
}

const QUE_SE_ANULA = {
  poliza: { boton: 'Anular', confirmar: 'Anular póliza', placeholder: 'Ej.: se cargó con la fecha equivocada' },
  transferencia: { boton: 'Anular', confirmar: 'Anular', placeholder: 'Ej.: el comprador se retiró' },
  documento: { boton: 'Quitar', confirmar: 'Quitar documento', placeholder: 'Ej.: se adjuntó el de otro vehículo' },
  pago: { boton: 'Anular', confirmar: 'Anular pago', placeholder: 'Ej.: se registró dos veces el mismo voucher' },
  baja: { boton: 'Dar de baja', confirmar: 'Dar de baja', placeholder: 'Ej.: siniestro total, chatarra' },
} as const

/** Anular, quitar o dar de baja con motivo: nada se borra, queda a la vista con quién y cuándo. */
export function AnularConMotivo({ que, id, nombre, descripcion, impide, confirmar }: {
  que: keyof typeof QUE_SE_ANULA
  id: string
  nombre: string
  descripcion: string
  /** Por qué todavía no se puede y qué se hace antes: la ventana lo dice en vez de pedir el motivo. */
  impide?: string
  /** Lo que dice el botón que confirma, si no es lo de siempre (un cobro no es un pago). */
  confirmar?: string
}) {
  const [abierta, setAbierta] = useState(false)
  // El botón del pago se va con la anulación: qué pasó en la caja lo dice la página, como en Tesorería.
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularEnActivos, (r) => {
    if (que === 'pago') avisar(r.mensaje ?? null)
    setAbierta(false)
  }, { corrige: true })
  const t = { ...QUE_SE_ANULA[que], ...(confirmar && { confirmar }) }
  return (
    <>
      <Boton tamano="sm" variante="fantasma" onClick={() => setAbierta(true)} aria-label={`${t.boton} ${nombre}`} data-anular-activo={que}>
        <Ban aria-hidden className="size-4" />{t.boton}
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`${t.confirmar}: ${nombre}`} descripcion={impide ?? descripcion} ancho="md">
        {impide ? (
          <SoloCerrar alCerrar={() => setAbierta(false)} />
        ) : (
          <form onSubmit={alEnviar} className="space-y-4">
            <input type="hidden" name="que" value={que} />
            <input type="hidden" name="id" value={id} />
            <Campo etiqueta="Motivo" htmlFor={`anular-${que}-${id}`} requerido ayuda={que === 'pago' ? 'Con 10 caracteres o más.' : undefined}>
              <AreaTexto id={`anular-${que}-${id}`} name="motivo" rows={3} required minLength={que === 'pago' ? 10 : 5} maxLength={300} placeholder={t.placeholder} />
            </Campo>
            <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto={t.confirmar} variante="peligro" />
          </form>
        )}
      </Ventana>
    </>
  )
}

/** Si la baja fue un error: el activo vuelve a estar en uso, con su motivo, y la baja queda a la vista. */
export function ReactivarActivo({ id, nombre }: { id: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(reactivarActivo, () => setAbierta(false), { corrige: true })
  return (
    <>
      <Boton variante="secundario" onClick={() => setAbierta(true)} data-reactivar-activo>
        <RotateCcw aria-hidden className="size-4" />Reactivar
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Reactivar ${nombre}`}
        descripcion="Vuelve a estar en uso. La baja de antes, con su motivo, queda a la vista en la ficha." ancho="md">
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Por qué vuelve a usarse" htmlFor={`reactivar-${id}`} requerido>
            <AreaTexto id={`reactivar-${id}`} name="motivo" rows={3} required minLength={5} maxLength={300} placeholder="Ej.: se dio de baja por error; se reparó" />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Reactivar" />
        </form>
      </Ventana>
    </>
  )
}

/** La póliza que se cargó sin escanear recibe su escaneo después, una vez. */
export function AdjuntarPoliza({ polizaId, nombre }: { polizaId: string; nombre: string }) {
  const [abierta, setAbierta] = useState(false)
  // La carpeta es la póliza misma: su escaneo va a `activos/{póliza}/…`, como al cargarla.
  async function enviar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    return conArchivo(datos, polizaId, () => {}, (d) => adjuntarPoliza(null, d), {
      obligatorio: true,
      falta: 'Falta la póliza escaneada: elige el PDF o la foto.',
    })
  }
  const { alEnviar, enviando, error } = useEnvio(enviar, () => setAbierta(false), { corrige: true })
  return (
    <>
      <Boton tamano="sm" variante="secundario" onClick={() => setAbierta(true)} aria-label={`Adjuntar póliza escaneada: ${nombre}`} data-adjuntar-poliza={polizaId}>
        <FilePlus2 aria-hidden className="size-4" />Adjuntar póliza
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Póliza escaneada: ${nombre}`}
        descripcion="El certificado del SOAT o la póliza del seguro. Se adjunta una vez." ancho="md">
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="poliza" value={polizaId} />
          <Campo etiqueta="Póliza escaneada" htmlFor={`adp-${polizaId}`} requerido>
            <ElegirArchivo id={`adp-${polizaId}`} name="archivo" accept={ACEPTA_ARCHIVO_ACTIVO} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Adjuntar" />
        </form>
      </Ventana>
    </>
  )
}
