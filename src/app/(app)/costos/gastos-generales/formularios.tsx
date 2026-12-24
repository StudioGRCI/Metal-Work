'use client'

import { Ban, Plus } from 'lucide-react'
import { useState } from 'react'

import { useAvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CuentaDeLaCaja, SinCuentasEnLaCaja } from '@/components/finanzas/cuenta-de-la-caja'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import { avisoDeCajaPideAtencion, monedaDeCuenta, type CuentaParaPagar } from '@/lib/dominio/caja'
import { MAXIMO_MB_FINANZAS, TIPOS_COMPROBANTE_PAGO } from '@/lib/dominio/finanzas'
import { deLaFila, useEnvio, useIdDelEnvio } from '@/lib/envio'

import { anularGastoDelMes, registrarGastoDelMes } from './acciones'

export type ConceptoParaElegir = { codigo: string; nombre: string; grupo: string }

const GRUPOS = [
  { grupo: 'LOCAL', titulo: 'Servicios del local' },
  { grupo: 'OPERACION', titulo: 'Gastos de operación' },
]

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'
/** El bucket del comprobante: la ruta es `{gasto}/{archivo}` (migración 20261212130000). */
const BUCKET = 'gastos-del-mes'

/** La depreciación no es un pago: no lleva comprobante (la base lo pide a todo lo demás). */
const esDepreciacion = (concepto: string) => concepto.startsWith('DEPRECIACION_')

/**
 * Tesorería registra un pago del mes con su comprobante (observaciones de
 * Administración, pedido 15). El archivo sube primero a `gastos-del-mes/{id}/…`
 * y después se anota; si la anotación no entra, se quita
 * (`subirArchivoFinanzas`). El id vive fuera de la ventana (`useIdDelEnvio`):
 * un reintento no registra otro, y si aquel entró, la ventana lo dice al
 * volver a abrirse y el siguiente lleva otro. El pago sale de la cuenta que se
 * elige y la caja diaria se mueve sola (migración 20270104300000).
 */
export function NuevoGastoDelMes({ conceptos, cuentas, hoy, mes }: {
  conceptos: ConceptoParaElegir[]
  cuentas: CuentaParaPagar[]
  hoy: string
  mes: string
}) {
  const envio = useIdDelEnvio('gasto_del_mes')
  const [abierta, setAbierta] = useState(false)
  const [concepto, setConcepto] = useState('')
  // Con el día, el importe y la moneda se busca si ese pago ya está anotado a mano en la caja.
  const [dia, setDia] = useState(hoy)
  const [importe, setImporte] = useState('')
  const [moneda, setMoneda] = useState('PEN')
  const pideComprobante = !esDepreciacion(concepto)

  async function registrar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!envio.id) return { ok: false, error: 'Vuelve a abrir el formulario.' }
    // El campo que nadie tocó llega sin nombre; uno de 0 bytes es un archivo elegido, y vacío.
    const conArchivo = archivo instanceof File && archivo.name !== ''
    if (conArchivo && archivo.size === 0) return { ok: false, error: 'El archivo del comprobante está vacío: elige otro.' }
    if (!conArchivo && !esDepreciacion(String(datos.get('concepto') ?? ''))) {
      return { ok: false, error: 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).' }
    }
    envio.salio()
    if (!conArchivo) return registrarGastoDelMes(null, datos)
    datos.set('nombre', archivo.name)
    return subirArchivoFinanzas(BUCKET, envio.id, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarGastoDelMes(null, datos)
    })
  }

  const { alEnviar, enviando, error, resultado } = useEnvio(
    registrar,
    () => {
      envio.otro()
      setAbierta(false)
    },
    { alYaEntrar: envio.otro },
  )

  return (
    <>
      <Boton
        onClick={() => {
          setConcepto('')
          setDia(hoy)
          setImporte('')
          setMoneda('PEN')
          envio.abrir()
          setAbierta(true)
        }}
        data-registrar-gasto-del-mes
      >
        <Plus aria-hidden className="size-4" />Registrar gasto
      </Boton>
      {/* Siempre montada: la región que nace con su texto no se anuncia. */}
      <p role="status" className={resultado?.ok ? `mt-2 basis-full text-sm ${avisoDeCajaPideAtencion(resultado.mensaje ?? '') ? 'text-aviso' : 'text-exito'}` : 'sr-only'}>
        {resultado?.ok ? resultado.mensaje : ''}
      </p>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Gasto del mes"
        descripcion="Un pago de los servicios del local o de la operación, con su comprobante. Se reparte entre las unidades por sus horas del mes del gasto."
        ancho="lg"
      >
        <EnvioAnterior texto={envio.anterior} />
        {pideComprobante && <SinCuentasEnLaCaja cuentas={cuentas} tipo="pago" />}
        <form key={envio.id ?? 'nuevo'} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={envio.id ?? ''} />

          <Campo etiqueta="Concepto" htmlFor="gm-concepto" requerido>
            <Seleccion id="gm-concepto" name="concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} required>
              <option value="" disabled>Elige el concepto</option>
              {GRUPOS.map((g) => (
                <optgroup key={g.grupo} label={g.titulo}>
                  {conceptos.filter((c) => c.grupo === g.grupo).map((c) => (
                    <option key={c.codigo} value={c.codigo}>{c.nombre}</option>
                  ))}
                </optgroup>
              ))}
            </Seleccion>
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* La depreciación no es un pago: su fecha es la del registro. */}
            <Campo etiqueta={pideComprobante ? 'Día del pago' : 'Fecha del registro'} htmlFor="gm-fecha" requerido>
              <Entrada id="gm-fecha" name="fecha_pago" type="date" value={dia} onChange={(e) => setDia(e.target.value)} max={hoy} required className="tabular" />
            </Campo>
            <Campo
              etiqueta="Mes del gasto"
              htmlFor="gm-periodo"
              requerido
              ayuda="El mes del consumo: la luz de noviembre pagada en diciembre es de noviembre. Se reparte entre las unidades que trabajaron ese mes."
            >
              <Entrada id="gm-periodo" name="periodo" type="month" defaultValue={mes > hoy.slice(0, 7) ? hoy.slice(0, 7) : mes} max={hoy.slice(0, 7)} required className="tabular" />
            </Campo>
          </div>

          <Campo etiqueta="Detalle" htmlFor="gm-descripcion" requerido ayuda="El recibo o el documento: «Recibo de luz de noviembre, suministro 123».">
            <Entrada id="gm-descripcion" name="descripcion" required minLength={3} maxLength={300} />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Campo etiqueta="Importe pagado" htmlFor="gm-monto" requerido>
              <Entrada id="gm-monto" name="monto" type="number" inputMode="decimal" min={0.01} step="0.01" required className="tabular"
                value={importe} onChange={(e) => setImporte(e.target.value)} />
            </Campo>
            <Campo etiqueta="Moneda" htmlFor="gm-moneda" requerido>
              <Seleccion id="gm-moneda" name="moneda" value={moneda} onChange={(e) => setMoneda(e.target.value)} required>
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>

          {pideComprobante && (
            <div className="grid gap-4 sm:grid-cols-2">
              <CuentaDeLaCaja cuentas={cuentas} monedaDocumento={monedaDeCuenta(moneda)} tipo="pago" dia={dia} monto={importe} prefijo="gasto-del-mes" costeo="horas" />
            </div>
          )}

          {pideComprobante ? (
            <Campo etiqueta="Comprobante del pago" htmlFor="gm-archivo" requerido ayuda="El voucher, la constancia de la transferencia o el recibo pagado.">
              <ElegirArchivo id="gm-archivo" name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
            </Campo>
          ) : (
            <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-sm text-texto-suave" data-sin-comprobante>
              La depreciación no es un pago: va sin comprobante y no sale de ninguna cuenta.
            </p>
          )}

          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar gasto" />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con motivo. El gasto se queda en la lista, tachado, con quién y cuándo; `caja` dice qué pasa con lo suyo en la caja diaria. */
export function AnularGastoDelMes({ id, nombre, monto, caja }: { id: string; nombre: string; monto: string; caja: string }) {
  const [abierta, setAbierta] = useState(false)
  // El botón se va con la anulación: lo que pasó lo dice la página.
  const avisar = useAvisoDeLaCaja()
  const { alEnviar, enviando, error } = useEnvio(anularGastoDelMes, (r) => {
    avisar(r.mensaje ?? null)
    setAbierta(false)
  }, deLaFila(id, `la anulación de «${nombre}» por ${monto}`))

  return (
    <>
      <Boton tamano="sm" variante="fantasma" onClick={() => setAbierta(true)} aria-label={`Anular ${nombre}`} data-anular-gasto-del-mes={id}>
        <Ban aria-hidden className="size-4" />Anular
      </Boton>
      <Ventana abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Anular ${nombre}`}
        descripcion={`Deja de sumar en lo gastado y en el costo de los códigos internos. ${caja} No se borra: queda a la vista con su comprobante y el motivo.`} ancho="md">
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-${id}`} requerido ayuda="Con 10 caracteres o más.">
            <AreaTexto id={`anular-${id}`} name="motivo" rows={3} required minLength={10} maxLength={300}
              placeholder="Ej.: se registró dos veces el mismo recibo" />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular gasto" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
