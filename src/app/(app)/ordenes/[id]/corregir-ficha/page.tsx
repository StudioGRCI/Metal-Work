import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { otParaCorregir, plantillasParaLaOt, porQueYaNoSeCorrige } from '@/lib/datos/crear-ot'
import { exigirPermiso } from '@/lib/sesion'
import { esUuid } from '@/lib/utils'

import { FormularioCorregirFicha } from './formulario'

export const metadata = { title: 'Corregir la ficha de la OT' }

const CERRADAS = ['ENTREGADA', 'FACTURADA', 'ANULADA']

/**
 * Administración corrige la ficha técnica y los accesorios de una OT emitida en
 * el sistema mientras el taller no empiece (plan de las OT en el sistema,
 * entrega 1, parte 2). Cada corrección queda en la historia con su motivo, y
 * el sistema vuelve a armar el PDF con su número de versión. Cuando el taller
 * ya empezó, se dice por qué ya no y a quién acudir.
 */
export default async function PaginaCorregirFicha({ params }: PageProps<'/ordenes/[id]/corregir-ficha'>) {
  await exigirPermiso('ordenes.crear')
  const { id } = await params
  if (!esUuid(id)) notFound()

  const [ot, plantillas, avanzo] = await Promise.all([
    otParaCorregir(id).catch(() => 'no-se-pudo-leer' as const),
    plantillasParaLaOt().catch(() => null),
    porQueYaNoSeCorrige(id).catch(() => 'no-se-supo' as const),
  ])

  const migas = [
    { titulo: 'Órdenes de trabajo', ruta: '/ordenes' },
    ...(typeof ot === 'object' && ot ? [{ titulo: ot.numero, ruta: `/ordenes/${id}` }] : []),
    { titulo: 'Corregir la ficha' },
  ]

  if (ot === 'no-se-pudo-leer' || !ot || avanzo) {
    const motivo =
      ot === 'no-se-pudo-leer' || (ot && avanzo === 'no-se-supo')
        ? { titulo: 'No se pudo leer la OT', descripcion: 'No se supo si su ficha todavía se corrige. Revisa la conexión y vuelve a cargar la pantalla.' }
        : !ot
          ? {
              titulo: 'Esta OT no se emitió en el sistema',
              descripcion: 'Su ficha es la del PDF con que se registró: aquí se corrigen solo las fichas emitidas en el sistema.',
            }
          : {
              titulo: `La ficha de la OT ${ot.numero} ya no se corrige`,
              descripcion: `${mayuscula(avanzo ?? '')}.${
                ot.estado === 'ANULADA'
                  ? ''
                  : CERRADAS.includes(ot.estado)
                    ? ' Lo que haya que cambiar se anota como observación en la OT.'
                    : ' Los accesorios se cambian con «Cambiar accesorios», con aviso a cada área; lo demás se anota como observación en la OT.'
              }`,
              accesorios: !CERRADAS.includes(ot.estado),
            }
    return (
      <>
        <EncabezadoPagina migas={migas} titulo="Corregir la ficha de la OT" />
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo={motivo.titulo}
            descripcion={motivo.descripcion}
            accion={
              <div className="flex flex-wrap justify-center gap-2">
                {'accesorios' in motivo && motivo.accesorios && (
                  <EnlaceBoton href={`/ordenes/${id}/cambiar-accesorios`} variante="primario">
                    Cambiar accesorios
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
        titulo={`Corregir la ficha de la OT ${ot.numero}`}
        descripcion={
          <>
            <span className="font-medium text-texto uppercase">{ot.cliente}</span>
            {/* La OT sin cotización puede no llevar carrocería: sin ella no va el separador. */}
            {ot.carroceria !== '—' ? ` · ${ot.carroceria}` : ''}
            {ot.codigoInterno ? (
              <>
                {' · '}
                <span className="font-mono slashed-zero">{ot.codigoInterno}</span>
              </>
            ) : null}
          </>
        }
        ayuda="Mientras el taller no empiece, la ficha técnica y los accesorios se corrigen aquí. Al guardar, el sistema arma el PDF de la versión nueva con el mismo formato y avisa a Diseño, Producción y Gerencia (si la OT sigue en borrador, solo a Gerencia, que la tiene por aprobar). La versión de antes queda en la historia de la OT, con su motivo."
      />
      <FormularioCorregirFicha ot={ot} plantillas={plantillas} />
    </>
  )
}

function mayuscula(texto: string) {
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`
}
