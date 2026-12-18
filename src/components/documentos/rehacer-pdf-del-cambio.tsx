'use client'

import { Check, FileText } from 'lucide-react'
import { useState } from 'react'

import { rehacerPdfDelCambioDeCliente } from '@/app/(app)/ordenes/[id]/acciones-cambio-cliente'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { useAccion } from '@/lib/envio'

/**
 * Cuando el PDF de la OT emitida en el sistema no salió con el cambio de
 * cliente, Administración lo rehace desde la franja: sin esto el visor de
 * Diseño y del taller seguía con el cliente y la fecha de antes.
 */
export function RehacerPdfDelCambio({ cambioId, ordenId, pendiente }: { cambioId: string; ordenId: string; pendiente: boolean }) {
  const [recien, setRecien] = useState(false)
  // Hecho, el aviso se va con la pantalla puesta al día: queda dicho aquí, con
  // el cursor encima, que el PDF ya cambió (si no, caía a la página sin nada).
  const rehacer = useAccion(rehacerPdfDelCambioDeCliente, () => setRecien(true), { corrige: true })
  if (!pendiente) {
    return recien ? (
      <AvisoEnfocado>
        <span className="inline-flex items-center gap-1 font-medium text-texto" data-pdf-del-cambio-rehecho>
          <Check aria-hidden className="size-4 shrink-0 text-exito" />
          El PDF de la OT ya dice el cliente nuevo.
        </span>
      </AvisoEnfocado>
    ) : null
  }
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
