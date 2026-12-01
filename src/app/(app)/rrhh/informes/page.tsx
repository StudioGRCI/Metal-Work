import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { informesDelMes, type InformeResumen } from '@/lib/datos/informes'
import { areasConObjetivos, type AreaConObjetivos } from '@/lib/datos/objetivos'
import { atrasoEnPalabras, ESTADO_INFORME, plazoEnPalabras } from '@/lib/dominio/informes'
import { diaUno } from '@/lib/dominio/objetivos'
import { mesDeLima, mesValido, mesVecino } from '@/lib/dominio/rrhh'
import { fecha, hoyLima, mesLargo, porcentajeCorto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

export const metadata = { title: 'Informes del mes' }

/** El primer mes con informe (decisión 8 del plan). */
const PRIMER_MES = '2026-12'

const AYUDA =
  'El informe mensual de logro de objetivos que envía el jefe de cada área: cuánto logró de cada objetivo, si cumplió cada función del MOF, sus dificultades, su plan y su evidencia. Se abre solo al empezar el mes y vence el día 5 del siguiente; el que llega después queda con sus días de atraso. Lo lee Recursos Humanos y lo consulta Gerencia. La revisión y la aprobación llegan en la siguiente entrega.'

type Fila = { area: AreaConObjetivos; informe: InformeResumen | undefined }

/** Por qué un área no tiene informe del mes: lo que falta para que se abra. */
function motivoSinAbrir(area: AreaConObjetivos): string {
  if (!area.responsable) return 'Sin jefe asignado'
  if (!area.responsable.activo) return 'Su jefe tiene la cuenta inactiva'
  return 'Sin funciones ni objetivos que rijan'
}

function Estado({ area, informe, hoy }: { area: AreaConObjetivos; informe: InformeResumen | undefined; hoy: string }) {
  if (!informe)
    return (
      <span className="inline-flex flex-col items-end">
        <span className="text-texto-suave">Sin abrir</span>
        <span className="text-xs text-texto-tenue">{motivoSinAbrir(area)}</span>
      </span>
    )
  if (informe.estado === 'BORRADOR') {
    const plazo = plazoEnPalabras(informe.vence_el, hoy)
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1">
        <Insignia tono={ESTADO_INFORME.BORRADOR.tono}>{ESTADO_INFORME.BORRADOR.etiqueta}</Insignia>
        {plazo.tono !== 'neutro' && <Insignia tono={plazo.tono}>{plazo.texto}</Insignia>}
      </span>
    )
  }
  return <Insignia tono={ESTADO_INFORME[informe.estado].tono}>{ESTADO_INFORME[informe.estado].etiqueta}</Insignia>
}

export default async function PaginaInformesDelMes({ searchParams }: PageProps<'/rrhh/informes'>) {
  await exigirPermiso(['rrhh.objetivos', 'rrhh.objetivos_ver'])
  const params = await searchParams
  const hoy = hoyLima()
  const actual = mesDeLima(hoy) < PRIMER_MES ? PRIMER_MES : mesDeLima(hoy)
  const mes = mesValido(params.mes) && params.mes >= PRIMER_MES && params.mes <= actual ? params.mes : actual

  const [areas, informes] = await Promise.all([areasConObjetivos(), informesDelMes(diaUno(mes))])
  // Una versión por área: la más alta (la 2 llega con la anulación, en la entrega 3).
  const porArea = new Map<string, InformeResumen>()
  for (const i of informes) if (!porArea.has(i.area_id)) porArea.set(i.area_id, i)
  // Las áreas sin informe de un mes pasado que no tenían jefe ni renglones no cuentan: se listan igual, «Sin abrir».
  // Primero las que tienen informe, en el orden del organigrama; las sin abrir, al final, con lo que les falta.
  const todas: Fila[] = areas.map((a) => ({ area: a, informe: porArea.get(a.id) }))
  const filas = [...todas.filter((f) => f.informe), ...todas.filter((f) => !f.informe)]
  const enviados = filas.filter((f) => f.informe && f.informe.estado !== 'BORRADOR')
  const abiertos = filas.filter((f) => f.informe).length
  const conAtraso = enviados.filter((f) => (f.informe?.dias_de_atraso ?? 0) > 0).length
  const conLogro = enviados.map((f) => f.informe?.logro_pct).filter((v): v is number => v !== null && v !== undefined)
  const promedio = conLogro.length > 0 ? Math.round((conLogro.reduce((s, v) => s + v, 0) / conLogro.length) * 100) / 100 : null

  return (
    <>
      <EncabezadoPagina
        titulo="Informes del mes"
        descripcion={`${enviados.length} de ${abiertos} ${abiertos === 1 ? 'informe enviado' : 'informes enviados'} de ${mesLargo(diaUno(mes))}`}
        ayuda={AYUDA}
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Informes del mes' }]}
      />

      {params.evidencia === 'error' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          No se pudo abrir el archivo: falló la consulta, no el archivo. Vuelve a intentarlo en un momento.
        </AvisoEnfocado>
      )}
      {params.evidencia === 'fallo' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          Ese archivo no está disponible: pudo quitarse del informe antes de enviarse.
        </AvisoEnfocado>
      )}
      <div className="mb-3 flex items-center gap-1">
        {mes > PRIMER_MES ? (
          <Link
            href={`/rrhh/informes?mes=${mesVecino(mes, -1)}`}
            aria-label="Mes anterior"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
        ) : (
          <span aria-hidden className="size-11 sm:size-9" />
        )}
        <p className="px-1 text-sm font-medium text-texto first-letter:uppercase">{mesLargo(diaUno(mes))}</p>
        {mes < actual && (
          <Link
            href={`/rrhh/informes?mes=${mesVecino(mes, 1)}`}
            aria-label="Mes siguiente"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto sm:size-9"
          >
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>

      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Indicador titulo="Enviados" valor={`${enviados.length} de ${abiertos}`} pie="Informes abiertos del mes" />
          <Indicador titulo="En elaboración" valor={abiertos - enviados.length} tono={abiertos - enviados.length > 0 ? 'aviso' : 'neutro'} pie="Todavía con el jefe" />
          <Indicador titulo="Con atraso" valor={conAtraso} tono={conAtraso > 0 ? 'peligro' : 'neutro'} pie="Enviados después del plazo" />
          <Indicador titulo="Logro promedio" valor={promedio === null ? '—' : porcentajeCorto(promedio)} pie="De los informes enviados" />
        </div>

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Áreas" descripcion="Abre un informe enviado para leerlo. Las áreas sin informe van al final, con lo que les falta para abrirse." />
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Área</TH>
                <TH className="hidden md:table-cell">Responsable</TH>
                <TH className="hidden text-right sm:table-cell">Logro</TH>
                <TH className="hidden lg:table-cell">Envío</TH>
                <TH className="text-right">Estado</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {filas.length === 0 ? (
                <SinDatos colSpan={5} titulo="No hay áreas activas" descripcion="El administrador las activa en Configuración." />
              ) : (
                filas.map(({ area, informe }) => {
                  const enviado = informe && informe.estado !== 'BORRADOR'
                  return (
                    <TR key={area.id} className={enviado ? 'relative' : undefined}>
                      <TD>
                        {enviado ? (
                          <Link
                            href={`/rrhh/informes/${informe.id}`}
                            className="inline-flex min-h-11 items-center gap-1 font-medium text-acento after:absolute after:inset-0 hover:underline sm:min-h-0"
                          >
                            {area.nombre}
                            <ChevronRight aria-hidden className="size-4" />
                          </Link>
                        ) : (
                          <span className="font-medium text-texto">{area.nombre}</span>
                        )}
                        {informe && <p className="tabular text-xs text-texto-suave">{informe.codigo}</p>}
                        <DetalleEnTelefono className="md:hidden">
                          <p className="text-xs text-texto-suave">
                            {area.responsable?.etiqueta ?? 'Sin cuenta responsable'}
                            {enviado && informe.logro_pct !== null && <span className="sm:hidden"> · logro {porcentajeCorto(informe.logro_pct)}</span>}
                          </p>
                        </DetalleEnTelefono>
                      </TD>
                      <TD className="hidden text-texto-suave md:table-cell">
                        {area.responsable?.etiqueta ?? <span className="text-texto-tenue">Sin cuenta responsable</span>}
                      </TD>
                      <TD className="tabular hidden text-right sm:table-cell">
                        {enviado && informe.logro_pct !== null ? porcentajeCorto(informe.logro_pct) : '—'}
                      </TD>
                      <TD className="hidden text-texto-suave lg:table-cell">
                        {enviado ? (
                          <>
                            {fecha(informe.enviado_en)} ·{' '}
                            <span className={informe.dias_de_atraso ? 'text-peligro' : undefined}>{atrasoEnPalabras(informe.dias_de_atraso)}</span>
                          </>
                        ) : informe ? (
                          `Vence el ${fecha(informe.vence_el)}`
                        ) : (
                          '—'
                        )}
                      </TD>
                      <TD className="text-right">
                        <Estado area={area} informe={informe} hoy={hoy} />
                      </TD>
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
        </Tarjeta>
      </div>
    </>
  )
}
