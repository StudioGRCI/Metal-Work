'use client'

import { Ban, ReceiptText } from 'lucide-react'
import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoFinanzas } from '@/lib/archivos-finanzas'
import { BUCKET_NOTAS_CREDITO, MAXIMO_MB_FINANZAS, TIPOS_COMPROBANTE_PAGO } from '@/lib/dominio/finanzas'
import { deLaFila, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { fecha, moneda } from '@/lib/format'

import { anularNotaCredito, registrarNotaCredito } from './acciones-nota-credito'
import { useAvisoDeLoAnotado } from './pago-de-boleta'

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'

/** «S.A.C.» ya termina en punto: no lleva otro. */
const conPunto = (texto: string) => (texto.endsWith('.') ? texto : `${texto}.`)

/** Lo que Almacén devolvió sin reposición de una OC de esta factura y espera su nota. */
export type DevolucionParaLaNota = { id: string; texto: string; importe: number }

/** Por qué es la nota. */
type PorQueEsLaNota = 'DEVOLUCION' | 'NO_LLEGO' | 'DESCUENTO'
const POR_QUE_ES: Record<PorQueEsLaNota, string> = {
  DEVOLUCION: 'Lo que se devolvió al proveedor',
  NO_LLEGO: 'Lo que se compró y no llegó',
  DESCUENTO: 'Un descuento o un cobro de más',
}

/** Lo anotado, arriba de la lista si la hay (la fila puede irse de la vista); si no, a su lado. */
export function useAvisar() {
  const arriba = useAvisoDeLoAnotado()
  const [aqui, setAqui] = useState<{ mensaje: string; enDuda: boolean; n: number } | null>(null)
  // `enDuda`: no es un éxito, no se sabe cómo quedó.
  const avisar = (mensaje: string, enDuda = false) => (arriba ? arriba(mensaje, enDuda) : setAqui((p) => ({ mensaje, enDuda, n: (p?.n ?? 0) + 1 })))
  const aviso = aqui ? (
    <AvisoEnfocado key={aqui.n} aviso={aqui.enDuda} className="mt-1 max-w-72 text-xs">
      {aqui.mensaje}
    </AvisoEnfocado>
  ) : null
  return { avisar, aviso }
}

/**
 * Contabilidad registra la nota de crédito del proveedor contra esta factura
 * (decisiones de DKS del 22/10, migración 20261022190000): por lo que Almacén
 * devolvió, ligada a esa devolución, o por un descuento. El PDF sube primero a
 * `notas-credito/{factura}/…`. La factura baja sola; lo que no cabe en ella
 * queda a favor y le llega a Tesorería. El id vive fuera de la ventana
 * (`useIdDelEnvio`): un reintento del mismo envío no registra otra, y si aquella
 * entró, la ventana lo dice al volver a abrirse y la siguiente lleva otro.
 */
export function RegistrarNotaCredito({
  factura,
  devoluciones,
  devolucionInicial,
  hoy,
  principal = false,
}: {
  factura: { id: string; numero: string; proveedor: string; moneda: string; fecha: string }
  devoluciones: DevolucionParaLaNota[]
  /** Desde «Esperan nota de crédito», la devolución de esa fila ya elegida. */
  devolucionInicial?: string
  hoy: string
  principal?: boolean
}) {
  const m = factura.moneda === 'USD' ? 'USD' : 'PEN'
  const nota = useIdDelEnvio('nota_credito', undefined, factura.id)
  const [abierta, setAbierta] = useState(false)
  const [tipo, setTipo] = useState<PorQueEsLaNota>('DEVOLUCION')
  const [devolucion, setDevolucion] = useState('')
  const { avisar, aviso } = useAvisar()

  async function registrar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Adjunta la nota de crédito.' }
    if (!nota.id) return { ok: false, error: 'Vuelve a abrir el formulario de la nota.' }
    nota.salio()
    return subirArchivoFinanzas(BUCKET_NOTAS_CREDITO, factura.id, archivo, TIPOS_COMPROBANTE_PAGO, (ruta) => {
      datos.set('ruta', ruta)
      return registrarNotaCredito(null, datos)
    })
  }
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    registrar,
    (r) => {
      setAbierta(false)
      nota.otro()
      if (r.mensaje) avisar(r.mensaje)
    },
    { alYaEntrar: nota.otro, ...deLaFila(factura.id, `la nota de crédito de la factura ${factura.numero} de ${factura.proveedor}`) },
  )

  function abrir() {
    limpiar()
    const inicial = devolucionInicial ?? (devoluciones.length === 1 ? devoluciones[0].id : '')
    setTipo(devolucionInicial || devoluciones.length > 0 ? 'DEVOLUCION' : 'DESCUENTO')
    setDevolucion(inicial)
    nota.abrir()
    setAbierta(true)
  }
  const campo = (nombre: string) => `${nombre}-nota-${factura.id}${devolucionInicial ? `-${devolucionInicial}` : ''}`
  const elegida = devoluciones.find((d) => d.id === devolucion)

  return (
    <>
      {aviso}
      <Boton
        type="button"
        tamano="sm"
        variante={principal ? 'primario' : 'contorno'}
        onClick={abrir}
        data-registrar-nota={factura.numero}
        aria-label={`Registrar nota de crédito de la factura ${factura.numero}`}
      >
        <ReceiptText aria-hidden className="size-4" />
        Nota de crédito
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Nota de crédito de la factura ${factura.numero}`}
        descripcion={`${conPunto(factura.proveedor)} La factura baja sola por el total de la nota; si ya estaba pagada, lo que sobra queda a favor y Tesorería lo descuenta de otra factura o registra que el proveedor lo devolvió.`}
        ancho="md"
      >
        <EnvioAnterior texto={nota.anterior} />
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={nota.id ?? ''} />
          <input type="hidden" name="factura" value={factura.id} />
          <Campo etiqueta="Es por" htmlFor={campo('tipo')} requerido>
            <Seleccion
              id={campo('tipo')}
              name="tipo"
              required
              value={tipo}
              onChange={(e) => {
                const t = (Object.keys(POR_QUE_ES) as PorQueEsLaNota[]).find((k) => k === e.target.value) ?? 'DEVOLUCION'
                setTipo(t)
                if (t !== 'DEVOLUCION') setDevolucion('')
              }}
            >
              {Object.entries(POR_QUE_ES).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </Seleccion>
          </Campo>
          {tipo === 'DEVOLUCION' && (
            <Campo
              etiqueta="Qué devolución cubre"
              htmlFor={campo('devolucion')}
              ayuda="Lo que Almacén devolvió de una OC de esta factura y el proveedor no repone. Si la nota cubre algo que el proveedor iba a reponer, primero Almacén o Logística marcan «No lo repone» en esa devolución: entonces sale aquí, y lo que falta vuelve a Logística."
            >
              <Seleccion id={campo('devolucion')} name="devolucion" value={devolucion} onChange={(e) => setDevolucion(e.target.value)}>
                <option value="">Ninguna en particular</option>
                {devoluciones.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.texto}
                  </option>
                ))}
              </Seleccion>
              {elegida && (
                <p className="mt-1 text-xs text-texto-suave">Lo devuelto, al precio de la OC: {moneda(elegida.importe, m)} antes de IGV si la OC lo lleva aparte.</p>
              )}
            </Campo>
          )}
          {tipo !== 'DEVOLUCION' && <input type="hidden" name="devolucion" value="" />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Número de la nota" htmlFor={campo('numero')} requerido ayuda="Como viene en ella: la serie de cuatro y el número, por ejemplo FC01-123.">
              <Entrada id={campo('numero')} name="numero" required maxLength={20} autoComplete="off" className="tabular uppercase" placeholder="FC01-123" />
            </Campo>
            <Campo etiqueta="Fecha de la nota" htmlFor={campo('fecha')} requerido>
              <Entrada id={campo('fecha')} name="fecha" type="date" required defaultValue={hoy} min={factura.fecha} max={hoy} />
            </Campo>
            <Campo etiqueta={`Total de la nota (${m === 'USD' ? 'dólares' : 'soles'})`} htmlFor={campo('monto')} requerido ayuda="Con IGV, como dice la nota.">
              <Entrada id={campo('monto')} name="monto" type="number" inputMode="decimal" min="0.01" step="0.01" required className="tabular" />
            </Campo>
          </div>
          <Campo etiqueta="Qué corrige" htmlFor={campo('motivo')} requerido ayuda="Lo que dice la nota: qué se devolvió, qué no llegó o por qué se descuenta.">
            <AreaTexto id={campo('motivo')} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          <Campo etiqueta="La nota de crédito" htmlFor={campo('archivo')} requerido ayuda="El PDF que envió el proveedor, o una foto legible.">
            <ElegirArchivo id={campo('archivo')} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_FINANZAS} required />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Registrar la nota" />
        </form>
      </Ventana>
    </>
  )
}

/** Anular con su motivo una nota mal registrada: su factura vuelve a deber lo que ella bajaba. */
export function AnularNotaCredito({ nota }: { nota: { id: string; numero: string; fecha: string } }) {
  const [abierta, setAbierta] = useState(false)
  const { avisar, aviso } = useAvisar()
  const { alEnviar, enviando, error, limpiar } = useEnvio(anularNotaCredito, (r) => {
    setAbierta(false)
    if (r.mensaje) avisar(r.mensaje)
  }, deLaFila(nota.id, `la anulación de la nota de crédito ${nota.numero} del ${fecha(nota.fecha)}`))
  return (
    <>
      {aviso}
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        onClick={() => {
          limpiar()
          setAbierta(true)
        }}
        data-anular-nota={nota.numero}
        aria-label={`Anular la nota de crédito ${nota.numero}`}
      >
        <Ban aria-hidden className="size-4" />
        Anular nota
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular la nota ${nota.numero}`}
        descripcion={`Del ${fecha(nota.fecha)}. Queda en el historial con su motivo y su PDF. La factura vuelve a deber lo que la nota bajaba, y lo que Tesorería descontó de otras facturas se quita. Si el proveedor ya devolvió dinero de ella, Tesorería anula antes esa devolución.`}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={nota.id} />
          <Campo etiqueta="Motivo" htmlFor={`anular-nota-${nota.id}`} requerido>
            <AreaTexto id={`anular-nota-${nota.id}`} name="motivo" required minLength={10} maxLength={500} />
          </Campo>
          {error && (
            <p role="alert" className="text-sm text-peligro">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={enviando}>
              Anular
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
