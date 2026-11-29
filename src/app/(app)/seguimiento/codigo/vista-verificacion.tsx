import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { verificacionDelCodigo } from '@/lib/datos/ficha-ot'

import { Verificacion } from '../../ordenes/[id]/ficha-taller'

/**
 * La verificación y funcionamiento de la ficha (sección 11 del formato), desde
 * el código: aquí la Supervisión de Producción y la de Maestranza dan su V°B°
 * sin leer la OT, que desde el 2026-10-15 es un documento de Diseño
 * (migración 20261129100000). Cada uno marca solo su columna; los
 * pasos y sus observaciones los escribe Administración en la ficha.
 */
export async function VistaVerificacion({ codigo }: { codigo: string }) {
  const verificacion = await verificacionDelCodigo(codigo)

  if (!verificacion) {
    return (
      <Tarjeta>
        <SinDatos
          enTabla={false}
          titulo="Este código todavía no tiene su OT"
          descripcion="Los pasos de verificación aparecen cuando Administración le da su código y carga su OT."
        />
      </Tarjeta>
    )
  }

  const { orden, miAvance, pasos } = verificacion
  if (pasos.length === 0) {
    return (
      <Tarjeta>
        <SinDatos
          enTabla={false}
          titulo="Todavía no hay pasos de verificación"
          descripcion="Administración los agrega en la ficha de la unidad; cuando estén, márcalos aquí."
        />
      </Tarjeta>
    )
  }
  const columna = miAvance === 1 ? 'Producción' : miAvance === 2 ? 'Maestranza' : null

  return (
    <div className="space-y-3">
      <p className="pt-2 text-sm text-texto-suave">
        {/* Sin el número de la OT: la supervisión trabaja por código y no la lee. */}
        {orden.cerrada
          ? 'La OT ya está cerrada: los vistos buenos quedan como están.'
          : columna
            ? `Marca tu V°B° en la columna de ${columna} cuando hayas comprobado cada paso en la unidad.`
            : 'Los vistos buenos de los pasos de verificación de esta unidad.'}
      </p>
      <Verificacion
        ordenId={orden.id}
        pasos={pasos}
        puedeEditar={false}
        sinArmar={false}
        rolVerificacion={orden.cerrada ? null : miAvance === 1 ? 'PRD' : miAvance === 2 ? 'MTZ' : null}
        puedeCrear={false}
      />
    </div>
  )
}
