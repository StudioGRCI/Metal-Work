'use client'

import { FileText } from 'lucide-react'

import { rehacerPdfDelCambioDeCliente } from '@/app/(app)/ordenes/[id]/acciones-cambio-cliente'
import { Boton } from '@/components/ui/boton'
import { useAccion } from '@/lib/envio'

/**
 * Cuando el PDF de la OT emitida en el sistema no salió con el cambio de
 * cliente, Administración lo rehace desde la franja: sin esto el visor de
 * Diseño y del taller seguía con el cliente y la fecha de antes.
 */
export function RehacerPdfDelCambio({ cambioId, ordenId }: { cambioId: string; ordenId: string }) {
  const rehacer = useAccion(rehacerPdfDelCambioDeCliente, undefined, { corrige: true })
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-2" data-pdf-del-cambio-pendiente>
      <p className="text-pretty font-medium text-texto">El PDF de la OT todavía dice el cliente y la fecha de antes.</p>
      <Boton
        type="button"
        tamano="sm"
        variante="secundario"
        cargando={rehacer.enviando}
        onClick={() => {
          const datos = new FormData()
          datos.set('cambio_id', cambioId)
          datos.set('orden_id', ordenId)
          rehacer.ejecutar(datos)
        }}
      >
        <FileText aria-hidden className="size-4" />
        Rehacer el PDF con el cliente nuevo
      </Boton>
      {rehacer.error && <p role="alert" className="basis-full text-sm text-peligro">{rehacer.error}</p>}
    </div>
  )
}
