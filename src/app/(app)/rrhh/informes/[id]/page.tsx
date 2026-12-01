import { notFound } from 'next/navigation'
import { z } from 'zod'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { informeCompleto } from '@/lib/datos/informes'
import { ESTADO_INFORME, plazoEnPalabras } from '@/lib/dominio/informes'
import { mesConMayuscula } from '@/lib/dominio/objetivos-texto'
import { fecha, hoyLima } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

import { VistaDelInforme } from '@/app/(app)/mi-informe/vista-del-informe'

export const metadata = { title: 'Informe mensual' }

/**
 * Un informe mensual, como lo leen RR. HH. y Gerencia: tal como lo envió el
 * jefe. Mientras está en elaboración no se muestra lo escrito, que todavía
 * puede cambiar: solo su plazo. La revisión y la aprobación, en la entrega 3.
 */
export default async function PaginaInformeDeArea({ params, searchParams }: PageProps<'/rrhh/informes/[id]'>) {
  await exigirPermiso(['rrhh.objetivos', 'rrhh.objetivos_ver'])
  const { id } = await params
  const busqueda = await searchParams
  if (!z.guid().safeParse(id).success) notFound()
  const informe = await informeCompleto(id)
  if (!informe) notFound()

  const estado = ESTADO_INFORME[informe.estado]
  const borrador = informe.estado === 'BORRADOR'
  const mes = informe.mes.slice(0, 7)

  return (
    <>
      <EncabezadoPagina
        titulo={`${informe.area.nombre} · ${mesConMayuscula(informe.mes)}`}
        descripcion={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="tabular">{informe.codigo}</span>
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          </span>
        }
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Informes del mes', ruta: `/rrhh/informes?mes=${mes}` }, { titulo: informe.codigo }]}
      />
      {busqueda.evidencia === 'error' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          No se pudo abrir el archivo: falló la consulta, no el archivo. Vuelve a tocar «Ver» en un momento.
        </AvisoEnfocado>
      )}
      {busqueda.evidencia === 'fallo' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          Ese archivo no está disponible: pudo quitarse del informe antes de enviarse. Recarga la pantalla y vuelve a tocar «Ver».
        </AvisoEnfocado>
      )}
      {borrador ? (
        <Tarjeta>
          <TarjetaCuerpo className="space-y-1">
            <p className="text-sm font-medium text-texto">El jefe del área todavía lo está elaborando.</p>
            <p className="text-sm text-texto-suave">
              Vence el {fecha(informe.vence_el)} ({plazoEnPalabras(informe.vence_el, hoyLima()).texto.toLowerCase()}). Te llegará un aviso cuando lo
              envíe.
            </p>
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        <VistaDelInforme informe={informe} />
      )}
    </>
  )
}
