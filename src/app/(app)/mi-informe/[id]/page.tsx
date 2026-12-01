import { notFound } from 'next/navigation'
import { z } from 'zod'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { informeCompleto } from '@/lib/datos/informes'
import { AYUDA_DEL_INFORME, diasEntre, ESTADO_INFORME, plazoEnPalabras } from '@/lib/dominio/informes'
import { mesConMayuscula } from '@/lib/dominio/objetivos-texto'
import { fecha, hoyLima, mesLargo } from '@/lib/format'
import { exigirSesion } from '@/lib/sesion'

import { EditorDelInforme } from '../editor'
import { VistaDelInforme } from '../vista-del-informe'

export const metadata = { title: 'Mi informe mensual' }

/**
 * El informe de un mes. En borrador, el jefe del área lo elabora; enviado, lo
 * ve tal como salió. Quien no es el jefe del área no lo abre aquí: RR. HH. y
 * Gerencia lo leen en «Informes del mes».
 */
export default async function PaginaDelInforme({ params, searchParams }: PageProps<'/mi-informe/[id]'>) {
  const perfil = await exigirSesion()
  const { id } = await params
  const busqueda = await searchParams
  if (!z.guid().safeParse(id).success) notFound()
  const informe = await informeCompleto(id)
  // La política deja leer a RR. HH., a Gerencia y al administrador: esta es la pantalla del jefe.
  if (!informe || informe.area.jefe_id !== perfil.id) notFound()

  const hoy = hoyLima()
  const estado = ESTADO_INFORME[informe.estado]
  const borrador = informe.estado === 'BORRADOR'
  const plazo = plazoEnPalabras(informe.vence_el, hoy)

  return (
    <>
      <EncabezadoPagina
        titulo={`${informe.area.nombre} · ${mesConMayuscula(informe.mes)}`}
        descripcion={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="tabular">{informe.codigo}</span>
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            {borrador && <Insignia tono={plazo.tono}>{plazo.texto}</Insignia>}
          </span>
        }
        ayuda={AYUDA_DEL_INFORME}
        migas={[{ titulo: 'Mi informe mensual', ruta: '/mi-informe' }, { titulo: informe.codigo }]}
      />
      {busqueda.evidencia === 'error' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          No se pudo abrir el archivo: falló la consulta, no el archivo. Vuelve a tocar «Ver» en un momento.
        </AvisoEnfocado>
      )}
      {busqueda.evidencia === 'fallo' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          Ese archivo no está disponible: pudo quitarse del informe. Recarga la pantalla y vuelve a tocar «Ver».
        </AvisoEnfocado>
      )}
      {borrador ? (
        <EditorDelInforme
          informe={{
            id: informe.id,
            codigo: informe.codigo,
            vence_el: informe.vence_el,
            atrasoSiSeEnviaHoy: Math.max(0, diasEntre(informe.vence_el, hoy)),
            mesSinTerminar: hoy.slice(0, 7) <= informe.mes.slice(0, 7),
            mesEnPalabras: mesLargo(informe.mes),
            dificultades: informe.dificultades,
            plan_siguiente: informe.plan_siguiente,
            renglones: informe.renglones,
            evidencia: informe.evidencia,
          }}
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-texto-suave">
            Enviado a Recursos Humanos el {fecha(informe.enviado_en)}. Ya no se cambia: si algo quedó mal, avísale a RR. HH.
          </p>
          <VistaDelInforme informe={informe} />
        </>
      )}
    </>
  )
}
