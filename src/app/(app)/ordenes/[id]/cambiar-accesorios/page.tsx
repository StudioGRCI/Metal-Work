import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { accesoriosParaCambiar } from '@/lib/datos/cambios-de-accesorios'
import { otParaCorregir, porQueYaNoSeCorrige } from '@/lib/datos/crear-ot'
import { exigirPermiso } from '@/lib/sesion'
import { esUuid } from '@/lib/utils'

import { FormularioCambiarAccesorios } from './formulario'

export const metadata = { title: 'Cambiar los accesorios de la OT' }

const CERRADA: Record<string, string> = { ENTREGADA: 'entregada', FACTURADA: 'facturada', ANULADA: 'anulada' }

/**
 * Administración cambia los accesorios de una OT emitida en el sistema cuando
 * el taller ya empezó (decisión del 16/12: «Administración lo cambia con aviso
 * y «Enterado», como el cambio de cliente»). Cada accesorio se agrega, quita o
 * cambia, también el que tiene el visto bueno del taller: si cambia, lo pierde y
 * queda «Por revisar» en la ficha de taller. Cada área que trabaja la unidad
 * recibe el aviso. Mientras el taller no empiece, esto va con
 * «Corregir la ficha».
 */
export default async function PaginaCambiarAccesorios({ params }: PageProps<'/ordenes/[id]/cambiar-accesorios'>) {
  await exigirPermiso('ordenes.crear')
  const { id } = await params
  if (!esUuid(id)) notFound()

  const [ot, accesorios, avanzo] = await Promise.all([
    otParaCorregir(id).catch(() => 'no-se-pudo-leer' as const),
    accesoriosParaCambiar(id).catch(() => 'no-se-pudo-leer' as const),
    porQueYaNoSeCorrige(id).catch(() => 'no-se-supo' as const),
  ])

  const migas = [
    { titulo: 'Órdenes de trabajo', ruta: '/ordenes' },
    ...(typeof ot === 'object' && ot ? [{ titulo: ot.numero, ruta: `/ordenes/${id}` }] : []),
    { titulo: 'Cambiar accesorios' },
  ]

  const motivo =
    ot === 'no-se-pudo-leer' || accesorios === 'no-se-pudo-leer' || (ot && avanzo === 'no-se-supo')
      ? { titulo: 'No se pudo leer la OT', descripcion: 'No se supo si sus accesorios todavía cambian. Revisa la conexión y vuelve a cargar la pantalla.', corregir: false }
      : !ot
        ? {
            titulo: 'Esta OT no se emitió en el sistema',
            descripcion: 'Se registró con su PDF: sus accesorios se cambian en la ficha de taller, sin aviso. Aquí se cambian solo los de las OT emitidas en el sistema.',
            corregir: false,
          }
        : CERRADA[ot.estado]
          ? { titulo: `Los accesorios de la OT ${ot.numero} ya no cambian`, descripcion: `La OT está ${CERRADA[ot.estado]}.`, corregir: false }
          : !avanzo
            ? {
                titulo: `El taller todavía no empezó la OT ${ot.numero}`,
                descripcion: 'Mientras no empiece, sus accesorios se cambian con «Corregir la ficha», junto con la ficha técnica.',
                corregir: true,
              }
            : null

  if (motivo || typeof ot !== 'object' || !ot || typeof accesorios !== 'object') {
    return (
      <>
        <EncabezadoPagina migas={migas} titulo="Cambiar los accesorios de la OT" />
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo={motivo?.titulo ?? 'No se pudo leer la OT'}
            descripcion={motivo?.descripcion}
            accion={
              <div className="flex flex-wrap justify-center gap-2">
                {motivo?.corregir && (
                  <EnlaceBoton href={`/ordenes/${id}/corregir-ficha`} variante="primario">
                    Corregir la ficha
                  </EnlaceBoton>
                )}
                <EnlaceBoton href={`/ordenes/${id}`} variante="contorno">
                  Volver a la OT
                </EnlaceBoton>
              </div>
            }
          />
        </Tarjeta>
      </>
    )
  }

  return (
    <>
      <EncabezadoPagina
        migas={migas}
        titulo={`Cambiar los accesorios de la OT ${ot.numero}`}
        descripcion={
          <>
            <span className="font-medium text-texto uppercase">{ot.cliente}</span>
            {ot.carroceria !== '—' ? ` · ${ot.carroceria}` : ''}
            {ot.codigoInterno ? (
              <>
                {' · '}
                <span className="font-mono slashed-zero">{ot.codigoInterno}</span>
              </>
            ) : null}
          </>
        }
        ayuda="Con el taller ya empezado, la ficha técnica queda como está y aquí cambian solo los accesorios. Lo que ya tiene el visto bueno del taller también se cambia o se quita: si cambia, pierde el visto bueno y queda «Por revisar» en la ficha de taller hasta que se lo vuelvan a dar. Si ese visto bueno es lo único que el taller registró, no se cambia por aquí: la OT volvería a «Aprobada». Al guardar, el sistema arma el PDF de la versión nueva y avisa a cada área que trabaja la unidad, que marca «Enterado»."
      />
      <FormularioCambiarAccesorios ot={{ id: ot.id, numero: ot.numero, versionQueSigue: ot.versionQueSigue, avanzo: avanzo ?? '' }} accesorios={accesorios} />
    </>
  )
}
