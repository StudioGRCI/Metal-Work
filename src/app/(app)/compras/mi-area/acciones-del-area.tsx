'use client'

import { FileUp, PackageCheck } from 'lucide-react'
import { useState } from 'react'

import { SubirDocumentoCompra } from '@/app/(app)/materiales/atencion/subir-documento-compra'
import { Boton } from '@/components/ui/boton'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { Ventana } from '@/components/ui/ventana'
import { useAccion, useIdDelEnvio } from '@/lib/envio'

import { recibirCompraDelArea } from '../ordenes/acciones'

/**
 * Lo que el área hace con su OC aprobada: adjuntar la boleta o la factura que
 * le dio el proveedor y marcar «Recibido» cuando llega a la oficina. No va al
 * conductor ni al almacén (migración 20261204200000).
 */
export function AccionesDelArea({
  id,
  numero,
  conFactura,
  recibida,
  total,
  moneda,
}: {
  id: string
  numero: string
  conFactura: boolean
  recibida: boolean
  total: number
  moneda: string
}) {
  const [documentos, setDocumentos] = useState(false)
  // El documento lleva un id fijo por envío: un reintento no lo duplica (ver `AccionesCompra`).
  const documento = useIdDelEnvio('documento_compra', undefined, id)
  const recibir = useAccion(recibirCompraDelArea, undefined, { documento: id })

  // `contents`: sus botones entran al renglón de la fila (`AccionesDeFila`).
  return (
    <div className="contents">
      {!recibida && (
        <Boton
          type="button"
          variante="secundario"
          tamano="sm"
          cargando={recibir.enviando}
          aria-label={`Marcar recibida la ${numero}`}
          onClick={() => {
            const datos = new FormData()
            datos.set('id', id)
            recibir.ejecutar(datos)
          }}
        >
          <PackageCheck aria-hidden className="size-4" />
          Recibido
        </Boton>
      )}
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        aria-label={`Adjuntar el comprobante de la ${numero}`}
        onClick={() => {
          documento.abrir()
          setDocumentos(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Adjuntar
      </Boton>
      {recibir.error && (
        <p role="alert" className="order-last basis-full text-xs text-peligro md:text-right">
          {recibir.error}
        </p>
      )}
      {recibir.resultado?.ok && (
        <p role="status" className="order-last basis-full text-xs text-exito md:text-right">
          {recibir.resultado.mensaje}
        </p>
      )}
      <Ventana
        abierta={documentos}
        alCerrar={() => setDocumentos(false)}
        titulo={`Adjuntar a la compra ${numero}`}
        descripcion={
          conFactura
            ? 'La factura que te dio el proveedor, en PDF. Queda en la compra: Tesorería la ve para pagar y Contabilidad la registra.'
            : 'Es sin factura: la boleta, nota de venta o recibo, en PDF. Queda en la compra y Tesorería la ve para pagar.'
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
            orden={{ numero, nombre: numero, total, moneda }}
            verAdquisiciones={false}
          />
        )}
      </Ventana>
    </div>
  )
}
