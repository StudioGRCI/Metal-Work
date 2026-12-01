import { ChevronRight, ClipboardPenLine, Eye } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { misAreasConInformes, type InformeResumen } from '@/lib/datos/informes'
import { atrasoEnPalabras, AYUDA_DEL_INFORME, ESTADO_INFORME, plazoEnPalabras } from '@/lib/dominio/informes'
import { mesConMayuscula } from '@/lib/dominio/objetivos-texto'
import { fecha, hoyLima, mesLargo, porcentajeCorto } from '@/lib/format'
import { exigirSesion } from '@/lib/sesion'

export const metadata = { title: 'Mi informe mensual' }

/**
 * Los informes que esperan al jefe: los que están en elaboración, el que vence
 * antes primero. Del 1 al 5 de cada mes son dos —el del mes que terminó y el
 * del que empieza— y el que vence primero va arriba (auditoría de la entrega
 * 2). Si no hay ninguno, el más reciente.
 */
function losDeAhora(informes: InformeResumen[]): InformeResumen[] {
  const enElaboracion = informes.filter((i) => i.estado === 'BORRADOR').sort((a, b) => a.vence_el.localeCompare(b.vence_el))
  if (enElaboracion.length > 0) return enElaboracion
  return informes.length > 0 ? [informes[0]] : []
}

export default async function PaginaMiInforme({ searchParams }: PageProps<'/mi-informe'>) {
  const perfil = await exigirSesion()
  const params = await searchParams
  const areas = await misAreasConInformes(perfil.id)
  const hoy = hoyLima()

  return (
    <>
      <EncabezadoPagina
        titulo="Mi informe mensual"
        descripcion={
          areas.length > 0
            ? `Responsable de ${areas.map((a) => a.area.nombre).join(' y ')}`
            : 'El logro de los objetivos de tu área, cada mes'
        }
        ayuda={AYUDA_DEL_INFORME}
        migas={[{ titulo: 'Mi informe mensual' }]}
      />
      {params.evidencia === 'error' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          No se pudo abrir el archivo: falló la consulta, no el archivo. Vuelve a tocar «Ver» en un momento.
        </AvisoEnfocado>
      )}
      {params.evidencia === 'fallo' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          Ese archivo no está disponible: pudo quitarse del informe, o no te corresponde verlo.
        </AvisoEnfocado>
      )}
      {areas.length === 0 ? (
        <Tarjeta>
          <TarjetaCuerpo>
            <SinDatos
              enTabla={false}
              titulo="No eres responsable de ningún área que presente informe"
              descripcion="El informe mensual lo elabora el jefe de cada área. El administrador asigna los responsables en Configuración › Áreas."
            />
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        <div className="space-y-5">
          {areas.map(({ area, informes }) => {
            const ahora = losDeAhora(informes)
            const anteriores = informes.filter((i) => !ahora.includes(i))
            return (
              <section key={area.id} aria-labelledby={`area-${area.codigo}`} className="space-y-3">
                <Tarjeta>
                  <TarjetaCabecera
                    titulo={<span id={`area-${area.codigo}`}>{area.nombre}</span>}
                    descripcion={
                      ahora.length === 0
                        ? 'Todavía sin informe'
                        : ahora.length === 1
                          ? `${ahora[0].codigo} · ${mesLargo(ahora[0].mes)}`
                          : `${ahora.length} informes en elaboración`
                    }
                  />
                  <TarjetaCuerpo className="space-y-0 divide-y divide-borde">
                    {ahora.length === 0 ? (
                      <p className="text-sm text-pretty text-texto-suave">
                        El informe se abre solo el primer día de cada mes, cuando tu área tiene funciones u objetivos que rigen ese mes. Si
                        Recursos Humanos todavía no los registra, se abre en cuanto lo haga. Te llegará un aviso a la campana.
                      </p>
                    ) : (
                      ahora.map((i) => (
                        <div key={i.id} className="py-4 first:pt-0 last:pb-0">
                          {ahora.length > 1 && (
                            <p className="mb-2 text-sm font-medium text-texto first-letter:uppercase">
                              {mesLargo(i.mes)} <span className="tabular font-normal text-texto-suave">· {i.codigo}</span>
                            </p>
                          )}
                          <InformeDeAhora informe={i} hoy={hoy} />
                        </div>
                      ))
                    )}
                  </TarjetaCuerpo>
                </Tarjeta>
                {anteriores.length > 0 && <Anteriores informes={anteriores} area={area.nombre} />}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

function InformeDeAhora({ informe: i, hoy }: { informe: InformeResumen; hoy: string }) {
  const estado = ESTADO_INFORME[i.estado]
  if (i.estado === 'BORRADOR') {
    const plazo = plazoEnPalabras(i.vence_el, hoy)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            <Insignia tono={plazo.tono}>{plazo.texto}</Insignia>
          </p>
          <p className="text-sm text-texto-suave">Vence el {fecha(i.vence_el)}.</p>
        </div>
        <EnlaceBoton href={`/mi-informe/${i.id}`} className="w-full sm:w-auto">
          <ClipboardPenLine aria-hidden className="size-4" />
          Elaborar el informe
        </EnlaceBoton>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          {i.logro_pct !== null && <span className="tabular text-sm font-semibold text-texto">Logro {porcentajeCorto(i.logro_pct)}</span>}
        </p>
        <p className="text-sm text-texto-suave">
          Enviado el {fecha(i.enviado_en)} · {atrasoEnPalabras(i.dias_de_atraso)}
        </p>
      </div>
      <EnlaceBoton href={`/mi-informe/${i.id}`} variante="contorno" className="w-full sm:w-auto">
        <Eye aria-hidden className="size-4" />
        Ver el informe
      </EnlaceBoton>
    </div>
  )
}

function Anteriores({ informes, area }: { informes: InformeResumen[]; area: string }) {
  return (
    <Tarjeta className="overflow-hidden">
      <TarjetaCabecera titulo={`Informes anteriores de ${area}`} />
      <Tabla>
        <TablaCabecera>
          <tr>
            <TH>Mes</TH>
            <TH className="hidden sm:table-cell">Estado</TH>
            <TH className="hidden text-right sm:table-cell">Logro</TH>
            <TH className="hidden md:table-cell">Envío</TH>
          </tr>
        </TablaCabecera>
        <tbody>
          {informes.length === 0 ? (
            <SinDatos colSpan={4} titulo="Sin informes anteriores" />
          ) : (
            informes.map((i) => (
              <TR key={i.id} className="relative">
                <TD>
                  <Link
                    href={`/mi-informe/${i.id}`}
                    className="inline-flex min-h-11 items-center gap-1 font-medium text-acento after:absolute after:inset-0 hover:underline sm:min-h-0"
                  >
                    {mesConMayuscula(i.mes)}
                    <ChevronRight aria-hidden className="size-4" />
                  </Link>
                  <p className="text-xs text-texto-suave">{i.codigo}</p>
                  <DetalleEnTelefono className="sm:hidden">
                    <p className="text-xs text-texto-suave">
                      {ESTADO_INFORME[i.estado].etiqueta}
                      {i.logro_pct !== null && ` · logro ${porcentajeCorto(i.logro_pct)}`}
                    </p>
                  </DetalleEnTelefono>
                </TD>
                <TD className="hidden sm:table-cell">
                  <Insignia tono={ESTADO_INFORME[i.estado].tono}>{ESTADO_INFORME[i.estado].etiqueta}</Insignia>
                </TD>
                <TD className="tabular hidden text-right sm:table-cell">{i.logro_pct === null ? '—' : porcentajeCorto(i.logro_pct)}</TD>
                <TD className="hidden text-texto-suave md:table-cell">
                  {i.enviado_en ? `${fecha(i.enviado_en)} · ${atrasoEnPalabras(i.dias_de_atraso)}` : '—'}
                </TD>
              </TR>
            ))
          )}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}
