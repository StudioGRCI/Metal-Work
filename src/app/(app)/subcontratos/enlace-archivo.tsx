import { FileText } from 'lucide-react'

import { cn } from '@/lib/utils'

/** El enlace temporal a un recibo o un voucher. Sin enlace (el almacenamiento no respondió), lo dice. */
export function EnlaceArchivo({ enlace, texto, de, className }: { enlace: string | null; texto: string; /** De quién o de qué es, para leerlo arriba en el visor. */ de?: string; className?: string }) {
  if (!enlace) return <span className="text-xs text-texto-suave">{texto} (no se pudo abrir ahora)</span>
  return (
    <a
      href={enlace}
      target="_blank"
      rel="noreferrer"
      data-visor-detalle={de}
      className={cn('inline-flex min-h-9 items-center gap-1 rounded-lg border border-borde px-2 text-xs font-medium text-acento hover:bg-superficie-2', className)}
    >
      <FileText aria-hidden className="size-3.5" />
      {texto}
    </a>
  )
}
