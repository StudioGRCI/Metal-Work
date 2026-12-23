import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cobranConRecibo, listarPermisos, llegadasTardeDelMes, reglaTardanza, resumenTardanzas, tardanzasRestadas, type TardanzasRestadas } from '@/lib/datos/rrhh'
import { DESCUENTOS_DESDE, mesDeLima, mesValido, mesVecino, minutosLargos, porcentajeCorto } from '@/lib/dominio/rrhh'
import { hoyLima, mesLargo, moneda } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { LlegadasDelMes, type LlegadaConPermiso } from './llegadas'
import { FormularioRegla } from './regla'

export const metadata = { title: 'Tardanzas del personal' }

export default async function PaginaTardanzas({ searchParams }: PageProps<'/rrhh/tardanzas'>) {
  const perfil = await exigirPermiso(['asistencia.ver', 'rrhh.personal'])
  const ajusta = editaComoRrhh(perfil, 'rrhh.personal')
  // El monto sale de la remuneración, que solo ve RR. HH. (la misma regla que
  // aplica `rrhh_tardanzas_del_mes`). Gerencia y Administración ven el porcentaje.
  const veSueldo = puede(perfil, ['rrhh.personal', 'planilla_diaria.preparar'])
  const params = await searchParams
  const mesActual = mesDeLima(hoyLima())
  const mes = mesValido(params.mes) ? params.mes : mesActual

  // Desde octubre de 2026 el descuento se resta solo del pago (migración 20261026200000).
  const seResta = mes >= DESCUENTOS_DESDE
  const [resumen, regla, restadas, tarde, permisos, conRecibo] = await Promise.all([
    resumenTardanzas(mes),
    reglaTardanza(),
    veSueldo && seResta ? tardanzasRestadas(mes) : Promise.resolve(null),
    llegadasTardeDelMes(mes),
    // Los permisos los lee la misma gente que esta pantalla (`rrhh.permisos` o `asistencia.ver`).
    puede(perfil, ['rrhh.permisos', 'asistencia.ver']) ? listarPermisos(mes) : Promise.resolve([]),
    // Los tres puestos que entran leen quién cobra con recibo: sin eso, a Gerencia y Administración les salía el 5 % sin la nota.
    cobranConRecibo({ soloTaller: true }),
  ])
  const llegadas: LlegadaConPermiso[] = tarde.map((l) => ({
    ...l,
    permisos: permisos
      .filter((p) => !p.anulado_en && p.trabajador_id === l.trabajador_id && p.fecha === l.fecha)
      .map((p) => ({ horas: p.horas, motivo: p.motivo })),
  }))
  const conPermiso = llegadas.filter((l) => !l.justificada && l.permisos.length > 0).length
  const cada = regla?.tardanzas_por_descuento ?? 3
  const pct = regla?.porcentaje_descuento ?? 5
  const conDescuento = resumen.filter((r) => r.porcentaje > 0)
  // A la gente de taller que cobra con recibo no hay planilla que le reste nada: su monto no entra al total.
  const seLeResta = conDescuento.filter((r) => !conRecibo.personas.has(r.trabajador.id))
  const sinRestar = conDescuento.length - seLeResta.length
  const total = seLeResta.reduce((n, r) => n + (r.descuento ?? 0), 0)
  const sinRemuneracion = seLeResta.filter((r) => r.remuneracion_mensual === null).length

  return (
    <>
      <EncabezadoPagina
        titulo="Tardanzas"
        descripcion={`Cada ${cada} tardanzas del mes se descuenta el ${porcentajeCorto(pct)} de la remuneración mensual`}
        ayuda="Por cada persona, cuántas veces llegó después de su hora y su tolerancia en el mes. El mes siguiente empieza de cero. El descuento se resta solo del pago: a la gente de taller, en la planilla diaria; a la de la oficina, en su pago. A la gente de taller que cobra con recibo por honorarios no se le resta: no está en la planilla. Si se anula o se justifica una tardanza después, la siguiente planilla o el siguiente pago devuelve lo restado de más; a quien ahora cobra con recibo se le suma a su recibo, y su fila dice cuánto."
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Tardanzas' }]}
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={`/rrhh/tardanzas?mes=${mesVecino(mes, -1)}`}
            aria-label="Mes anterior"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Link>
          <p className="px-1 text-sm font-medium text-texto first-letter:uppercase">{mesLargo(`${mes}-01`)}</p>
          {mes < mesActual && (
            <Link
              href={`/rrhh/tardanzas?mes=${mesVecino(mes, 1)}`}
              aria-label="Mes siguiente"
              className="inline-flex size-9 items-center justify-center rounded-lg border border-borde text-texto-suave hover:text-texto"
            >
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          )}
        </div>
        <p className="text-xs text-texto-suave" data-resumen-tardanzas>
          <span className="tabular">{seLeResta.length}</span> {seLeResta.length === 1 ? 'persona' : 'personas'} con descuento
          {veSueldo && seLeResta.length > 0 && (
            <>
              {' '}
              · <span className="tabular">{moneda(total)}</span>
              {sinRemuneracion > 0 && ` (${sinRemuneracion} sin remuneración en su ficha)`}
            </>
          )}
          {sinRestar > 0 && ` · ${sinRestar} más ${sinRestar === 1 ? 'cobra' : 'cobran'} con recibo: no se ${sinRestar === 1 ? 'le' : 'les'} resta`}
        </p>
      </div>

      <div className="space-y-5">
        {conPermiso > 0 && ajusta && (
          <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-por-justificar>
            {conPermiso === 1 ? '1 tardanza es de un día con permiso' : `${conPermiso} tardanzas son de días con permiso`} y cuenta
            {conPermiso === 1 ? '' : 'n'} para el descuento.{' '}
            <a href="#cada-tardanza" className="font-medium text-acento underline-offset-2 hover:underline">
              Revisar{conPermiso === 1 ? 'la' : 'las'}
            </a>
          </p>
        )}
        <Tarjeta className="overflow-hidden">
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden text-right sm:table-cell">Días</TH>
                <TH className="text-right">Tardanzas</TH>
                <TH className="hidden text-right sm:table-cell">Minutos</TH>
                <TH className="text-right">Descuento</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {resumen.length === 0 ? (
                <SinDatos titulo="No hay personal registrado" descripcion="Recursos Humanos registra al personal en «Personal»." />
              ) : (
                resumen.map((r) => {
                  const faltan = cada - (r.tardanzas % cada)
                  const restada = restadas?.get(r.trabajador.id)
                  const emiteRecibo = conRecibo.personas.has(r.trabajador.id)
                  return (
                    <TR key={r.trabajador.id} className={r.trabajador.activo ? undefined : 'opacity-60'} data-tardanzas={r.trabajador.id}>
                      <TD>
                        <Link
                          href={`/rrhh/personal/${r.trabajador.id}?mes=${mes}`}
                          className="inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline sm:min-h-0"
                        >
                          {r.trabajador.apellidos}, {r.trabajador.nombres}
                        </Link>
                        <p className="text-xs text-texto-suave">
                          {r.trabajador.cargo ?? 'Sin cargo'}
                          {!r.trabajador.activo && ' · de baja'}
                        </p>
                      </TD>
                      <TD className="tabular hidden text-right sm:table-cell">{r.dias_con_ingreso}</TD>
                      <TD className="text-right">
                        <p className={`tabular ${r.tardanzas > 0 ? 'font-semibold text-peligro' : ''}`}>{r.tardanzas}</p>
                        {r.tardanzas > 0 && (
                          <p className="text-xs text-texto-suave">
                            {faltan === 1 ? 'Le falta 1' : `Le faltan ${faltan}`} para {r.porcentaje > 0 ? 'otro' : 'el'} descuento
                          </p>
                        )}
                      </TD>
                      <TD className="tabular hidden text-right sm:table-cell">{minutosLargos(r.minutos)}</TD>
                      <TD className="text-right">
                        {r.porcentaje > 0 ? (
                          <>
                            <p className="tabular font-semibold text-texto">{porcentajeCorto(r.porcentaje)}</p>
                            {emiteRecibo ? (
                              <p className="text-xs text-texto-suave" data-con-recibo>
                                Cobra con recibo: no se le resta
                              </p>
                            ) : veSueldo && (
                              <p className="text-xs text-texto-suave">
                                {r.descuento === null ? 'Falta su remuneración' : <span className="tabular">{moneda(r.descuento)}</span>}
                              </p>
                            )}
                            <Restado r={restada} activo={r.trabajador.activo} enSuRecibo={emiteRecibo ? deMas(restada, r) : 0} />
                          </>
                        ) : (
                          <>
                            —
                            <Restado r={restada} activo={r.trabajador.activo} enSuRecibo={emiteRecibo ? deMas(restada, r) : 0} />
                          </>
                        )}
                      </TD>
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
        </Tarjeta>

        <LlegadasDelMes key={mes} llegadas={llegadas} mes={mes} justifica={ajusta} />

        <Tarjeta>
          <TarjetaCabecera
            titulo="La regla de tardanza"
            descripcion={
              regla
                ? `Hoy: ${regla.tolerancia_minutos} ${regla.tolerancia_minutos === 1 ? 'minuto' : 'minutos'} de tolerancia · cada ${cada} tardanzas del mes, ${porcentajeCorto(pct)} de descuento`
                : 'Todavía no hay regla: se usa la de la base.'
            }
            ayuda="Si una marca fue tardanza queda fijo al marcar; el descuento del mes se calcula con la regla de hoy, y un mes que ya se empezó a restar se queda con la regla con que se restó. Las tardanzas no se compensan con horas extras: eso es para los permisos."
          />
          {ajusta && (
            <TarjetaCuerpo>
              <FormularioRegla tolerancia={regla?.tolerancia_minutos ?? 5} tardanzasPorDescuento={cada} porcentajeDescuento={pct} />
            </TarjetaCuerpo>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

/**
 * Lo que la planilla le restó de más a quien después pasó a cobrar con recibo: la
 * base ya no se lo devuelve, porque ninguna planilla le paga. Sin su remuneración
 * no se sabe cuánto le toca, y no se dice nada.
 */
function deMas(restada: TardanzasRestadas | undefined, r: { porcentaje: number; descuento: number | null }): number {
  const toca = r.porcentaje === 0 ? 0 : r.descuento
  if (!restada || toca === null) return 0
  return Math.max(0, Math.round((restada.descontado - toca) * 100) / 100)
}

/** Lo que ya se restó del pago por las tardanzas del mes, y lo que falta restar o devolver. */
function Restado({
  r,
  activo,
  enSuRecibo,
}: {
  r: TardanzasRestadas | undefined
  /** De baja ya no tiene próximo pago: lo que falta no se va a restar solo. */
  activo: boolean
  /** Cobra con recibo y se le restó de más cuando cobraba por la planilla. */
  enSuRecibo: number
}) {
  if (!r || (r.descontado === 0 && r.por_descontar === 0)) return null
  const cuando = activo ? ' en su próximo pago' : ': está de baja, ya no tiene próximo pago'
  return (
    <div className="text-xs" data-restado>
      {r.descontado !== 0 && (
        <p className="text-texto-suave">
          Restado <span className="tabular whitespace-nowrap text-texto">{moneda(r.descontado)}</span>
          {r.documentos && ` en ${r.documentos}`}
        </p>
      )}
      {r.por_descontar > 0 && (
        <p className="text-aviso">
          Por restar <span className="tabular whitespace-nowrap">{moneda(r.por_descontar)}</span>
          {cuando}
        </p>
      )}
      {r.por_descontar < 0 && (
        <p className="text-exito">
          {activo ? 'Se le devuelven' : 'Por devolver'} <span className="tabular whitespace-nowrap">{moneda(-r.por_descontar)}</span>
          {cuando}
        </p>
      )}
      {enSuRecibo > 0 && (
        <p className="text-aviso" data-en-su-recibo>
          Por devolver <span className="tabular whitespace-nowrap">{moneda(enSuRecibo)}</span>: súmalo a su recibo, la planilla ya no le paga
        </p>
      )}
    </div>
  )
}
