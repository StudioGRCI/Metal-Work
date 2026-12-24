import { CalendarDays, CalendarOff, ChevronRight, Percent, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { TituloConAyuda } from '@/components/estructura/titulo-con-ayuda'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { reglaHorasExtras } from '@/lib/datos/planilla-diaria'
import { reglasGuardadas, ultimoDiaPagado, type ReglasGuardadas } from '@/lib/datos/reglas-planilla'
import { reglaTardanza } from '@/lib/datos/rrhh'
import {
  AYUDA_DE_LAS_REGLAS,
  DESCANSO_CON_FALTAS,
  DIAS_ADELANTE_DE_LAS_REGLAS,
  MES_INCOMPLETO,
  REGLAS_DE_SIEMPRE,
  desdeCuandoRigen,
  type ReglasDeLaPlanilla,
} from '@/lib/dominio/planilla-diaria'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, hoyLima, porcentajeCorto, sumarDias } from '@/lib/format'
import { editaComoRrhh, exigirPermiso, puede } from '@/lib/sesion'

import { CambiarReglas, Ejemplo, EstadoDeLasReglas } from './formulario'

export const metadata = { title: 'Reglas de la planilla' }

/**
 * Las tres reglas de la planilla diaria que confirma el contador, para que RR.
 * HH. las cambie sin pedirlo a nadie (StudioGRCI, 2026-12-23; migración
 * 20270126100000). Quien ve la planilla diaria las consulta.
 */
export default async function PaginaReglasDeLaPlanilla() {
  const perfil = await exigirPermiso(['planilla_diaria.reglas', 'planilla_diaria.preparar', 'planilla_diaria.pagar', 'planilla_diaria.ver'])
  const cambia = editaComoRrhh(perfil, 'planilla_diaria.reglas')
  // Las mismas puertas que las pantallas donde se cambian.
  const veTardanzas = puede(perfil, ['asistencia.ver', 'rrhh.personal'])
  const veExtras = puede(perfil, ['planilla_diaria.preparar', 'planilla_diaria.ver'])
  const hoy = hoyLima()
  const [guardadas, ultimoPagado, tardanza, extras] = await Promise.all([
    reglasGuardadas(),
    ultimoDiaPagado(),
    veTardanzas ? reglaTardanza() : Promise.resolve(null),
    veExtras ? reglaHorasExtras() : Promise.resolve(null),
  ])
  const vigentes = guardadas.find((g) => estadoDe(g, hoy) === 'vigente')
  // De la más cercana a la más lejana.
  const proximas = guardadas.filter((g) => estadoDe(g, hoy) === 'futura').reverse()
  // Con otras esperando su fecha, se propone la misma: ponerles una de antes las reemplaza.
  const propuesta = desdeCuandoRigen(hoy, ultimoPagado)
  const desde = proximas.reduce((d, p) => (p.rige_desde > d ? p.rige_desde : d), propuesta)

  return (
    <>
      <EncabezadoPagina
        titulo="Reglas de la planilla"
        descripcion={
          vigentes
            ? `Rigen desde el ${fecha(vigentes.rige_desde)}`
            : proximas.length > 0
              ? `Empiezan a regir el ${fecha(proximas[0].rige_desde)}`
              : 'Todavía sin confirmar con el contador'
        }
        ayuda="Cómo paga la planilla diaria tres cosas que confirma el contador de la empresa: las horas trabajadas en domingo o feriado, el domingo de quien faltó esa semana y el mes de quien entra a mitad de mes. Cada cambio rige desde la fecha que se elija, queda con quién lo hizo y cuándo, y no toca lo ya enviado a Tesorería."
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Reglas de la planilla' }]}
        acciones={
          cambia && (
            <CambiarReglas
              id={crypto.randomUUID()}
              reglas={guardadas[0] ?? REGLAS_DE_SIEMPRE}
              desde={desde}
              guardadas={guardadas.filter((g) => !g.reemplazada).map((g) => g.rige_desde)}
              hoy={hoy}
              hasta={sumarDias(hoy, DIAS_ADELANTE_DE_LAS_REGLAS)}
              ultimoPagado={ultimoPagado}
              primeraVez={guardadas.length === 0}
            />
          )
        }
        estado={cambia ? <EstadoDeLasReglas /> : undefined}
      />

      <div className="space-y-5">
        <Tarjeta className="overflow-hidden" data-reglas-de-hoy>
          <TarjetaCabecera titulo="Cómo paga hoy la planilla" />
          {guardadas.length === 0 && (
            <p className="border-b border-borde bg-aviso-suave px-4 py-2 text-sm text-texto" data-sin-confirmar>
              {cambia
                ? 'Falta que el contador las confirme. Mientras tanto la planilla paga así. Cuando te conteste, toca «Confirmar las reglas», aunque queden iguales.'
                : 'Falta que el contador las confirme. Mientras tanto la planilla paga así.'}
            </p>
          )}
          <LasTres reglas={vigentes ?? REGLAS_DE_SIEMPRE} />
          {proximas.map((p) => (
            <p key={p.id} className="border-t border-borde bg-info-suave px-4 py-2 text-sm text-texto" data-reglas-proximas>
              <span className="font-medium">Desde el {fecha(p.rige_desde)}:</span> {enUnaLinea(p)}.
            </p>
          ))}
        </Tarjeta>

        {(tardanza || extras) && (
          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera titulo="Las otras reglas de pago" ayuda="Cada una se cambia en su pantalla, junto a lo que decide." />
            <ul className="divide-y divide-borde">
              {tardanza && (
                <OtraRegla
                  ruta="/rrhh/tardanzas"
                  titulo="Tardanzas"
                  regla={`${tardanza.tolerancia_minutos} ${tardanza.tolerancia_minutos === 1 ? 'minuto' : 'minutos'} de tolerancia; cada ${tardanza.tardanzas_por_descuento} tardanzas del mes, ${porcentajeCorto(tardanza.porcentaje_descuento)} de descuento`}
                />
              )}
              {extras && (
                <OtraRegla
                  ruta="/rrhh/horas-extras"
                  titulo="Horas extras"
                  regla={`Las ${horasCortas(extras.horas_tramo1)} primeras de cada día con ${porcentajeCorto(extras.recargo_tramo1)} de recargo y las siguientes con ${porcentajeCorto(extras.recargo_tramo2)}`}
                />
              )}
            </ul>
          </Tarjeta>
        )}

        <Tarjeta className="overflow-hidden">
          <TarjetaCabecera titulo="Cambios guardados" ayuda="No se corrigen ni se borran: se guardan otras, que mandan desde su fecha." />
          {guardadas.length === 0 ? (
            <TarjetaCuerpo>
              <SinDatos compacto titulo="Todavía no se guardó ninguna" descripcion="La primera que se guarde queda aquí, con quién la puso y cuándo." />
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {guardadas.map((g) => {
                const estado = estadoDe(g, hoy)
                return (
                  <li key={g.id} className="px-4 py-3" data-reglas-guardadas={estado}>
                    <div className="flex items-start justify-between gap-3">
                      <p className={`text-sm font-medium ${g.reemplazada ? 'text-texto-suave' : 'text-texto'}`}>{cuandoRige(g, hoy)}</p>
                      {estado === 'vigente' && <Insignia tono="exito">Rige hoy</Insignia>}
                      {estado === 'futura' && <Insignia tono="info">Todavía no rige</Insignia>}
                    </div>
                    <p className="mt-1 text-sm text-texto first-letter:uppercase">{enUnaLinea(g)}</p>
                    <p className="mt-1 text-xs text-texto-suave">
                      {g.quien} · <span className="tabular">{fechaHora(g.registrado_en)}</span>
                    </p>
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>
      </div>
    </>
  )
}

/** Si rige hoy, si todavía no llega su fecha, o si ya pasó (o no llegó a regir). */
function estadoDe(g: ReglasGuardadas, hoy: string): 'vigente' | 'futura' | 'pasada' {
  if (g.reemplazada || (g.hasta !== null && g.hasta < hoy)) return 'pasada'
  return g.rige_desde > hoy ? 'futura' : 'vigente'
}

/** «Del 01/12/2026 al 31/12/2026», «Desde el 01/01/2027», o que otra la reemplazó antes de regir. */
function cuandoRige(g: ReglasGuardadas, hoy: string): string {
  if (g.reemplazada) return `Para el ${fecha(g.rige_desde)}: otra la reemplazó y no rige ningún día`
  if (g.hasta === null) return `Desde el ${fecha(g.rige_desde)}`
  return `${g.hasta < hoy ? 'Rigió del' : 'Del'} ${fecha(g.rige_desde)} al ${fecha(g.hasta)}`
}

/** Las tres en una línea, para el historial. */
function enUnaLinea(r: Omit<ReglasDeLaPlanilla, 'rige_desde'>): string {
  return [
    `domingo o feriado trabajado ${r.recargo_descanso > 0 ? `con ${porcentajeCorto(r.recargo_descanso).replace(' ', '\u00a0')} de recargo` : 'sin recargo'}`,
    `domingo de quien faltó, ${r.descanso_con_faltas === 'ENTERO' ? 'entero' : 'según los días que fue'}`,
    `mes de quien entra a la mitad, ${r.mes_incompleto === 'CALENDARIO' ? 'por los días del calendario' : 'como uno de 30 días'}`,
  ].join(' · ')
}

function LasTres({ reglas }: { reglas: Omit<ReglasDeLaPlanilla, 'rige_desde'> }) {
  return (
    <div className="grid divide-y divide-borde md:grid-cols-3 md:divide-x md:divide-y-0">
      <Regla
        icono={Percent}
        titulo="Horas trabajadas en domingo o feriado"
        valor={reglas.recargo_descanso > 0 ? `Con ${porcentajeCorto(reglas.recargo_descanso)} de recargo` : 'Sin recargo'}
        ejemplo={<Ejemplo recargo={reglas.recargo_descanso} />}
        ayuda={AYUDA_DE_LAS_REGLAS.recargo_descanso}
      />
      <Regla
        icono={CalendarOff}
        titulo="Domingo o feriado de quien faltó esa semana"
        valor={DESCANSO_CON_FALTAS[reglas.descanso_con_faltas].etiqueta}
        ejemplo={DESCANSO_CON_FALTAS[reglas.descanso_con_faltas].ejemplo}
        ayuda={AYUDA_DE_LAS_REGLAS.descanso_con_faltas}
      />
      <Regla
        icono={CalendarDays}
        titulo="Mes de quien entra a mitad de mes"
        valor={MES_INCOMPLETO[reglas.mes_incompleto].etiqueta}
        ejemplo={MES_INCOMPLETO[reglas.mes_incompleto].ejemplo}
        ayuda={AYUDA_DE_LAS_REGLAS.mes_incompleto}
      />
    </div>
  )
}

function Regla({ icono: Icono, titulo, valor, ejemplo, ayuda }: { icono: LucideIcon; titulo: string; valor: string; ejemplo: ReactNode; ayuda: string }) {
  return (
    <section className="space-y-1 p-4" data-regla={titulo}>
      <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-acento-suave text-acento">
        <Icono aria-hidden className="size-4" />
      </div>
      <TituloConAyuda ayuda={ayuda} nombre={titulo} claseAyuda="text-xs">
        <h3 className="text-xs font-medium text-texto-suave">{titulo}</h3>
      </TituloConAyuda>
      <p className="text-base font-semibold text-texto" data-valor>
        {valor}
      </p>
      <p className="text-xs text-pretty text-texto-suave">{ejemplo}</p>
    </section>
  )
}

function OtraRegla({ ruta, titulo, regla }: { ruta: string; titulo: string; regla: string }) {
  return (
    <li>
      <Link href={ruta} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-superficie-2">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-texto">{titulo}</span>
          <span className="block text-xs text-texto-suave">{regla}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-texto-suave" />
      </Link>
    </li>
  )
}
