import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { listarPermisos, tardanzasDelMes, type TardanzaDelMes } from '@/lib/datos/rrhh'
import { mesDeLima, mesValido, mesVecino, minutosLargos, porcentajeCorto } from '@/lib/dominio/rrhh'
import { hoyLima, mesLargo, moneda } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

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

  const [{ personas, llegadas: tarde, regla }, permisos] = await Promise.all([
    tardanzasDelMes(mes, { sueldo: veSueldo, recibos: puede(perfil, 'rrhh.personal') }),
    // Los permisos los lee la misma gente que esta pantalla (`rrhh.permisos` o `asistencia.ver`).
    puede(perfil, ['rrhh.permisos', 'asistencia.ver']) ? listarPermisos(mes) : Promise.resolve([]),
  ])
  const llegadas: LlegadaConPermiso[] = tarde.map((l) => ({
    ...l,
    permisos: permisos
      .filter((p) => !p.anulado_en && p.trabajador_id === l.trabajador_id && p.fecha === l.fecha)
      .map((p) => ({ horas: p.horas, motivo: p.motivo })),
  }))
  // Las de los días que paga un recibo no restan nada, salvo que se le restara antes de cobrar con él: justificada, se le devuelve.
  const leRestaron = new Set(personas.filter((r) => (r.restada?.descontado ?? 0) > 0).map((r) => r.trabajador.id))
  const conPermiso = tarde.filter(
    (l) => !l.justificada && (!l.del_recibo || leRestaron.has(l.trabajador_id)) && llegadas.some((x) => x.id === l.id && x.permisos.length > 0),
  ).length
  const cada = regla?.tardanzas_por_descuento ?? 3
  const pct = regla?.porcentaje_descuento ?? 5
  const seLeResta = personas.filter((r) => r.porcentaje > 0 || (r.le_resta ?? 0) > 0)
  // Las de los días que paga un recibo no las resta nadie: se cuentan aparte, sin monto.
  const sinRestar = personas.filter((r) => r.del_recibo >= cada && !seLeResta.includes(r)).length
  const total = seLeResta.reduce((n, r) => n + (r.le_resta ?? 0), 0)
  const sinRemuneracion = seLeResta.filter((r) => r.le_resta === null).length
  // Sin tardanzas y sin nada restado ni por devolver: en el teléfono van juntas, para no tapar a quien sí tiene.
  const enCero = personas.filter((r) => r.tardanzas === 0 && r.porcentaje === 0 && nadaRestado(r))
  const enCeroIds = new Set(enCero.map((r) => r.trabajador.id))

  return (
    <>
      <EncabezadoPagina
        titulo="Tardanzas"
        descripcion={`Cada ${cada} tardanzas del mes se descuenta el ${porcentajeCorto(pct)} de la remuneración mensual`}
        ayuda="Por cada persona, cuántas veces llegó después de su hora y su tolerancia en el mes. El mes siguiente empieza de cero. El descuento se resta solo del pago: a la gente de taller, en la planilla diaria; a la de la oficina, en su pago. A quien cobra con recibo por honorarios no se le resta. Si después se anula o se justifica una tardanza, el siguiente pago devuelve lo restado de más; a quien ahora cobra con recibo se le suma a su próximo recibo."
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
          {sinRestar > 0 && ` · a ${sinRestar} más no se ${sinRestar === 1 ? 'le' : 'les'} resta: sus tardanzas son de días que paga un recibo`}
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
          {/* Apilada: en columnas, el nombre quedaba en 121 px y tres renglones en el teléfono. */}
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Persona</TH>
                <TH className="hidden text-right md:table-cell">Días</TH>
                <TH className="text-right">Tardanzas</TH>
                <TH className="hidden text-right md:table-cell">Minutos</TH>
                <TH className="text-right">Descuento</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {personas.length === 0 ? (
                <SinDatos titulo="No hay personal registrado" descripcion="Recursos Humanos registra al personal en «Personal»." />
              ) : (
                personas.map((r) => {
                  const cuentan = r.tardanzas - r.del_recibo
                  const faltan = cada - (cuentan % cada)
                  return (
                    <TR
                      key={r.trabajador.id}
                      className={cn(!r.trabajador.activo && 'opacity-60', enCeroIds.has(r.trabajador.id) && 'hidden md:table-row')}
                      data-tardanzas={r.trabajador.id}
                    >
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
                        <p className="tabular text-xs text-texto-suave md:hidden">
                          {conIngreso(r.dias_con_ingreso)}
                          {r.minutos > 0 && ` · ${minutosLargos(r.minutos)} tarde`}
                        </p>
                      </TD>
                      <TD className="tabular hidden text-right md:table-cell">{r.dias_con_ingreso}</TD>
                      <TD className="max-md:inline-block max-md:w-1/2 max-md:align-top md:text-right" data-rotulo="Tardanzas">
                        <p className={`tabular ${r.tardanzas > 0 ? 'font-semibold text-peligro' : ''}`}>{r.tardanzas}</p>
                        {cuentan > 0 && (
                          <p className="text-xs text-texto-suave">
                            {faltan === 1 ? 'Le falta 1' : `Le faltan ${faltan}`} para {r.porcentaje > 0 ? 'otro' : 'el'} descuento
                          </p>
                        )}
                      </TD>
                      <TD className="tabular hidden text-right md:table-cell">{minutosLargos(r.minutos)}</TD>
                      <TD className="max-md:inline-block max-md:w-1/2 max-md:align-top md:text-right" data-rotulo="Descuento">
                        {r.porcentaje > 0 ? (
                          <>
                            <p className="tabular font-semibold text-texto">{porcentajeCorto(r.porcentaje)}</p>
                            {veSueldo && (
                              <p className="text-xs text-texto-suave">
                                {r.descuento === null ? 'Falta su remuneración' : <span className="tabular">{moneda(r.descuento)}</span>}
                              </p>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                        {r.del_recibo > 0 && (
                          <p className="text-xs text-texto-suave" data-con-recibo>
                            {r.cobra_con_recibo
                              ? // Quien no ve los montos tampoco sabe si algo se le restó antes: «más» vale en los dos casos.
                                veSueldo && !r.restada?.descontado
                                ? 'Cobra con recibo: no se le resta'
                                : 'Ahora cobra con recibo: no se le resta más'
                              : `${r.del_recibo === 1 ? '1 es de un día que pagó' : `${r.del_recibo} son de días que pagó`} su recibo: no ${r.del_recibo === 1 ? 'resta' : 'restan'}`}
                          </p>
                        )}
                        <Restado r={r} />
                      </TD>
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
          {enCero.length > 0 && (
            <Pliegue
              titulo={`${enCero.length} sin tardanzas`}
              className={cn('px-3 md:hidden', enCero.length < personas.length && 'border-t border-borde')}
              data-sin-tardanzas={String(enCero.length)}
            >
              <ul className="divide-y divide-borde border-t border-borde">
                {enCero.map((r) => (
                  <li key={r.trabajador.id} className={cn('py-2', !r.trabajador.activo && 'opacity-60')}>
                    <Link
                      href={`/rrhh/personal/${r.trabajador.id}?mes=${mes}`}
                      className="flex min-h-11 flex-col justify-center text-sm font-medium text-acento underline-offset-2 hover:underline"
                    >
                      {r.trabajador.apellidos}, {r.trabajador.nombres}
                      <span className="text-xs font-normal text-texto-suave">
                        {r.trabajador.cargo ?? 'Sin cargo'}
                        {!r.trabajador.activo && ' · de baja'} · {conIngreso(r.dias_con_ingreso)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Pliegue>
          )}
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
              <Pliegue titulo="Cambiar la regla">
                <FormularioRegla tolerancia={regla?.tolerancia_minutos ?? 5} tardanzasPorDescuento={cada} porcentajeDescuento={pct} />
              </Pliegue>
            </TarjetaCuerpo>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

const conIngreso = (dias: number) => `${dias} ${dias === 1 ? 'día' : 'días'} con ingreso`

/** Nada restado del pago, ni por restar o devolver. */
const nadaRestado = ({ restada, por_devolver }: TardanzaDelMes) =>
  (restada?.descontado ?? 0) === 0 && (restada?.por_descontar ?? 0) === 0 && por_devolver === 0

/** Lo que ya se restó del pago por las tardanzas del mes, y lo que falta restar o devolver. */
function Restado({ r }: { r: TardanzaDelMes }) {
  if (nadaRestado(r)) return null
  const { restada, por_devolver, trabajador } = r
  const descontado = restada?.descontado ?? 0
  const falta = restada?.por_descontar ?? 0
  // De baja ya no tiene próximo pago: lo que falta no se va a restar solo.
  const cuando = trabajador.activo ? ' en su próximo pago' : ': está de baja, ya no tiene próximo pago'
  return (
    <div className="text-xs" data-restado>
      {descontado !== 0 && (
        <p className="text-texto-suave">
          Restado <span className="tabular whitespace-nowrap text-texto">{moneda(descontado)}</span>
          {restada?.documentos && ` en ${restada.documentos}`}
        </p>
      )}
      {falta > 0 && (
        <p className="text-aviso">
          Por restar <span className="tabular whitespace-nowrap">{moneda(falta)}</span>
          {cuando}
        </p>
      )}
      {falta < 0 && (
        <p className="text-exito">
          {trabajador.activo ? 'Se le devuelven' : 'Por devolver'} <span className="tabular whitespace-nowrap">{moneda(-falta)}</span>
          {cuando}
        </p>
      )}
      {por_devolver > 0 && (
        <p className="text-aviso" data-en-su-recibo>
          Por devolver <span className="tabular whitespace-nowrap">{moneda(por_devolver)}</span>: va en su próximo recibo
        </p>
      )}
    </div>
  )
}
