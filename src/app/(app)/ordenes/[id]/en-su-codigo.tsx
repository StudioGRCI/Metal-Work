import Link from 'next/link'

import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { enlaceDeTiempos } from '@/lib/dominio/tiempos-entrega'

const ENLACE = 'inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0'

/**
 * Lo que esta pestaña de la OT ya no guarda porque se lleva por el código
 * interno de la unidad: qué es, quién lo carga y el enlace a donde está. Va en
 * lugar de los ceros y del «todavía no hay» de la OT, que hacían creer que
 * Diseño o el taller no habían hecho su trabajo. Sin `enlace` (el puesto no
 * abre ninguna pantalla del código, `enlaceDelCodigoPara`), queda el texto.
 */
export function EnSuCodigo({ titulo, descripcion, enlace, abrir, fotos = null }: {
  titulo: string
  descripcion: string
  enlace: string | null
  /** El texto del enlace: «Abrir los planos de VPP…». */
  abrir: string
  /** Dónde están las fotos de su trabajo, si quien mira abre esa pantalla. */
  fotos?: string | null
}) {
  return (
    <Tarjeta data-en-su-codigo>
      <TarjetaCuerpo>
        {/* El chico: no es la lista vacía de la pestaña sino adónde ir, y debajo puede esperar algo (la merma de Diseño). */}
        <SinDatos
          compacto
          titulo={titulo}
          descripcion={descripcion}
          accion={enlace && (
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href={enlace} className={ENLACE}>{abrir}</Link>
              {fotos && <Link href={fotos} className={ENLACE}>Ver sus fotos y archivos</Link>}
            </span>
          )}
        />
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/** Las etapas de la unidad, para quien no abre ninguna pantalla del código: quién las reparte y, a quien lleva los tiempos de entrega, su enlace. */
export function EtapasPorSuCodigo({ codigo, abreTiempos }: { codigo: string; abreTiempos: boolean }) {
  return (
    <>
      <p className="text-sm text-texto-suave">
        Se llevan por el código interno <span className="font-mono">{codigo}</span>: Recursos Humanos las reparte por área, y
        cada supervisor las marca y reporta por código.
      </p>
      {abreTiempos && <Link href={enlaceDeTiempos(codigo)} className={`mt-2 ${ENLACE}`}>Abrir sus tiempos de entrega</Link>}
    </>
  )
}
