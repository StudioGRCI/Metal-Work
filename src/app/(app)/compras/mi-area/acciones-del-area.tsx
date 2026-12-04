'use client'

import { FileUp, PackageCheck } from 'lucide-react'
import { useCallback, useState } from 'react'

import { SubirDocumentoCompra } from '@/app/(app)/materiales/atencion/subir-documento-compra'
import { Boton } from '@/components/ui/boton'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { Ventana } from '@/components/ui/ventana'
import { useAccion, useCursorAlRechazo, useIdDelEnvio } from '@/lib/envio'

import { recibirCompraDelArea } from '../ordenes/acciones'

/**
 * Lo que el área hace con su OC aprobada: adjuntar la boleta o la factura que
 * le dio el proveedor y marcar «Recibido» cuando llega a la oficina. No va al
 * conductor ni al almacén (migración 20261204420000).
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
  // «Recibido» no se deshace (la base no lo deja corregir): se confirma antes.
  const [confirmando, setConfirmando] = useState(false)
  // `corrige`: la ventana espera a la fila al día (ya con «Recibida por…») antes de cerrarse.
  const recibir = useAccion(recibirCompraDelArea, () => setConfirmando(false), { documento: id, corrige: true })
  useCursorAlRechazo(recibir.enviando, recibir.error ?? null, useCallback(() => document.getElementById(`recibir-error-${id}`), [id]))

  // `contents`: sus botones entran al renglón de la fila (`AccionesDeFila`).
  return (
    <div className="contents">
      {!recibida && (
        <Boton
          type="button"
          variante="contorno"
          tamano="sm"
          // Al marcarla, este botón se va: el cursor vuelve a «Adjuntar», que tiene la misma marca.
          data-cursor-vuelve={`compra-${id}`}
          aria-label={`Marcar recibida la ${numero}`}
          onClick={() => setConfirmando(true)}
        >
          <PackageCheck aria-hidden className="size-4" />
          Recibido
        </Boton>
      )}
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        data-cursor-vuelve={`compra-${id}`}
        aria-label={`Adjuntar el comprobante de la ${numero}`}
        onClick={() => {
          documento.abrir()
          setDocumentos(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Adjuntar
      </Boton>
      {/* No es «quitar»: la confirmación va con el botón principal, no el rojo de `ConfirmarAccion`. */}
      <Ventana abierta={confirmando} alCerrar={() => setConfirmando(false)} titulo={`¿Llegó la ${numero}?`} ancho="sm" cerrarAlTocarFuera>
        <p className="text-sm text-texto-suave">
          Márcala solo cuando lo comprado ya esté en tu oficina, completo. Queda a tu nombre y no se deshace.
        </p>
        {recibir.error && (
          <p id={`recibir-error-${id}`} role="alert" tabIndex={-1} className="mt-3 text-sm text-peligro">
            {recibir.error}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Boton type="button" variante="contorno" disabled={recibir.enviando} onClick={() => setConfirmando(false)}>
            Cancelar
          </Boton>
          <Boton
            type="button"
            cargando={recibir.enviando}
            onClick={() => {
              const datos = new FormData()
              datos.set('id', id)
              recibir.ejecutar(datos)
            }}
          >
            <PackageCheck aria-hidden className="size-4" />
            Sí, ya llegó
          </Boton>
        </div>
      </Ventana>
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
