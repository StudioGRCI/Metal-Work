import { notFound } from 'next/navigation'

import { AvisoSinCronograma, CronogramaDeEtapa } from '@/components/codigo-interno/cronograma'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { Progreso } from '@/components/ui/progreso'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import type { OpcionBuscable } from '@/components/ui/seleccion-buscable'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  actividadesConAvance,
  areasDeLaUnidad,
  areasParaRepartir,
  cambiosDeFechaDeEtapas,
  codigoConTiempos,
  etapasConTiempos,
  otTerminadasSinEtapas,
  etapasEntreAreas,
  personasParaAsignar,
  primerasFechasDeEtapas,
  responsablesDeEtapas,
  type ActividadConAvance,
  type CambioDeFechaDeEtapa,
  type EtapaEntreAreas,
  type EtapaConTiempos,
  type ResponsableDeEtapa,
} from '@/lib/datos/tiempos-entrega'
import { datosDelCronograma, type PlanoDeActividad } from '@/lib/datos/diseno-codigos'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { fueraDelPlazo } from '@/lib/dominio/cronograma'
import { RUTA_TIEMPOS, SEMAFORO_DE_CODIGO, comoTermino, insigniasDelCodigo, pasaLaEntregaEnPalabras, plazoEnPalabras, yaNoEsperaEtapas } from '@/lib/dominio/tiempos-entrega'
import { fecha, fechaHora, hoyLima } from '@/lib/format'
import { editaComoRrhh, exigirPermiso } from '@/lib/sesion'

import { AmpliarPlazoDeEtapa } from '../ampliar-plazo'
import { AreasDeLaUnidad } from '../areas-de-la-unidad'
import { AsignarResponsable } from '../asignar-responsable'
import { ConfirmarEtapaDelArea, NoAmpliarElPlazo } from '../entre-areas'
import {
  CorregirEtapaDelCodigo,
  LineaDeLoQuePaso,
  LoQuePasoConLasEtapas,
  MoverEtapaDelCodigo,
  QuitarEtapaDelCodigo,
  SeccionAgregarEtapa,
  type AreaParaEtapa,
} from '../etapas-del-codigo'

export const metadata = { title: 'Tiempos de entrega del código' }

const AYUDA_REPARTIR =
  'Una etapa por área, con el día en que empieza y la fecha comprometida. Va al final de la lista; con las flechas la cambias de lugar. Al área le llega el aviso, y su supervisor arma dentro su cronograma de actividades.'

/**
 * Los tiempos de un código interno, para Recursos Humanos: la entrega al
 * cliente, cada etapa contra su fecha comprometida y lo que cada área reporta.
 * Recursos Humanos arma aquí las etapas por área con sus fechas, las mueve y
 * asigna quién lleva cada una (migraciones 20261125310000 y 20261201300000);
 * el supervisor del área las parte en subetapas y marca cuándo empezó y
 * terminó. Gerencia consulta.
 */
export default async function PaginaTiemposDelCodigo({ searchParams }: PageProps<'/rrhh/tiempos-de-entrega/codigo'>) {
  const perfil = await exigirPermiso('rrhh.tiempos_entrega')
  // Arma las etapas y asigna solo Recursos Humanos; Gerencia consulta.
  const asigna = editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')
  const params = await searchParams
  if (typeof params.codigo !== 'string' || !params.codigo.trim()) notFound()
  const codigo = normalizarCodigo(params.codigo)

  // El cronograma que cada área armó dentro de su plazo (migración 20261204200000),
  // encadenado a sus etapas: Recursos Humanos lo consulta y ve cuántos planos
  // lleva cada actividad, no cuáles.
  const leerEtapas = etapasConTiempos(codigo)
  const [resumen, etapas, cronograma, actividades, responsables, personas, primeras, areas, cambios, entreAreas, areasQueEspera, otTerminadas] = await Promise.all([
    codigoConTiempos(codigo),
    leerEtapas,
    leerEtapas.then(datosDelCronograma, () => null),
    actividadesConAvance(codigo),
    responsablesDeEtapas(codigo),
    asigna ? personasParaAsignar() : Promise.resolve([]),
    primerasFechasDeEtapas(codigo),
    asigna ? areasParaRepartir() : Promise.resolve([]),
    cambiosDeFechaDeEtapas(codigo),
    // Qué espera de Recursos Humanos cada etapa que un área armó o desbordó (reglas 9 y 10).
    // Sin poder leerlo, las etapas salen como antes y se dice arriba de la lista.
    etapasEntreAreas(codigo).catch((e: unknown) => {
      console.error('Tiempos de entrega: no se pudo leer qué espera cada etapa entre áreas.', e)
      return null
    }),
    // Las áreas que la OT espera para terminar. Sin poder leerlo, se dice, y lo demás sale igual.
    areasDeLaUnidad(codigo).catch((e: unknown) => {
      console.error('Tiempos de entrega: no se pudo leer qué áreas lleva la unidad.', e)
      return null
    }),
    // Las OT que la primera etapa volvería a abrir: se dice antes de agregarla.
    asigna
      ? otTerminadasSinEtapas(codigo)
          .then((ots) => Object.values(ots).flat())
          .catch((e: unknown) => {
            console.error('Tiempos de entrega: no se pudo leer si Administración dio por terminada la OT.', e)
            return null
          })
      : Promise.resolve([]),
  ])
  const opciones = personas.map((p) => ({ valor: p.id, etiqueta: p.nombre, detalle: p.detalle }))
  // Ni está por entregar ni tiene etapas ni reportes. Aquí lleva el aviso de una
  // entrega por vencer, y la unidad pudo entregarse después: un «no encontrada»
  // parecía un error del aviso.
  if (!resumen && etapas.length === 0 && actividades.length === 0) {
    return (
      <>
        <EncabezadoPagina
          titulo={<span className="font-mono break-all">{codigo}</span>}
          migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Tiempos de entrega', ruta: RUTA_TIEMPOS }, { titulo: codigo }]}
        />
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo="Este código no tiene nada por entregar"
            descripcion="No quedan etapas ni reportes suyos: su orden ya se entregó, se anuló, o ninguna lleva este código. Los que siguen por entregar están en «Tiempos de entrega»."
          />
        </Tarjeta>
      </>
    )
  }

  const hoy = hoyLima()
  const arriba = etapas.filter((e) => !e.padre_id)
  const terminadas = arriba.filter((e) => e.fin_real).length
  // Como el tablero: la etapa cuenta una vez, con lo peor de ella y de sus subetapas.
  const conLoSuyo = arriba.map((e) => [e, ...etapas.filter((s) => s.padre_id === e.id)].map((x) => x.semaforo))
  const vencidas = conLoSuyo.filter((s) => s.includes('ROJO')).length
  const porVencer = conLoSuyo.filter((s) => s.includes('AMBAR') && !s.includes('ROJO')).length
  const semaforoEntrega = resumen?.semaforo_entrega ?? 'SIN_FECHA'
  // El término del código: la fecha más tardía de sus etapas, la comprometida o la de
  // término si ya terminó (migración 20261204900000).
  const termino = resumen?.termino ?? null
  const pasa = resumen?.dias_pasa_entrega ?? null
  // Lo que el área armó por confirmar no cuenta en el término hasta confirmarlo (decisión 5): se dice al pie.
  // La que ya terminó sí cuenta, como en la base.
  const porConfirmar = arriba.filter((e) => !e.fin_real && entreAreas?.get(e.id)?.por_confirmar)
  const hayPorConfirmar = porConfirmar.length > 0
  const laPorConfirmar = porConfirmar.length > 1 ? 'las etapas por confirmar' : 'la etapa por confirmar'
  // Si confirmarla mueve el término más allá de la entrega, se dice antes del toque.
  const finPorConfirmar = porConfirmar.reduce<string | null>((max, e) => (e.fin_plan && (!max || e.fin_plan > max) ? e.fin_plan : max), null)
  const pasariaAlConfirmar =
    finPorConfirmar && resumen?.fecha_entrega && finPorConfirmar > resumen.fecha_entrega && (!termino || finPorConfirmar > termino) ? finPorConfirmar : null

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="font-mono break-all">{codigo}</span>}
        descripcion={
          resumen
            ? [resumen.ot_numero ? `OT ${resumen.ot_numero}${resumen.ots_abiertas > 1 ? ` y ${resumen.ots_abiertas - 1} OT más` : ''}` : 'Sin OT abierta', resumen.cliente, resumen.unidad].filter(Boolean).join(' · ')
            : 'Ya no está entre los códigos por entregar'
        }
        migas={[{ titulo: 'Recursos Humanos' }, { titulo: 'Tiempos de entrega', ruta: RUTA_TIEMPOS }, { titulo: codigo }]}
        acciones={
          resumen &&
          insigniasDelCodigo(resumen).map((i) => (
            <Insignia key={i.etiqueta} tono={i.tono}>
              {i.etiqueta}
            </Insignia>
          ))
        }
      />
      <IrALaTarjetaDelAviso />

      <LoQuePasoConLasEtapas>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Indicador
            titulo="Entrega al cliente"
            valor={resumen?.fecha_entrega ? fecha(resumen.fecha_entrega) : 'Sin fecha'}
            tono={semaforoEntrega === 'ROJO' ? 'peligro' : semaforoEntrega === 'AMBAR' ? 'aviso' : 'neutro'}
            pie={
              resumen?.fecha_entrega
                ? plazoEnPalabras(semaforoEntrega, resumen.dias_habiles_entrega, { fechaPlan: resumen.fecha_entrega, hoy })
                : 'La pone Administración al cargar la OT'
            }
          />
          <Indicador
            titulo="Término del código"
            valor={termino ? fecha(termino) : 'Sin fecha'}
            // La cifra en ámbar solo si ya pasa la entrega; lo que haría confirmar va en ámbar en el pie.
            tono={pasa !== null ? 'aviso' : 'neutro'}
            pie={
              // Primero cómo está; después lo que haría confirmar lo por confirmar.
              pasariaAlConfirmar && pasa === null ? (
                <span className="text-aviso">{`Con ${laPorConfirmar}, termina el ${fecha(pasariaAlConfirmar)} y pasa la entrega`}</span>
              ) : `${
              !termino
                ? hayPorConfirmar
                  ? 'Sus etapas siguen por confirmar: cuentan al confirmarlas'
                  : 'Sale de las fechas comprometidas de sus etapas'
                : (resumen?.etapas_sin_fecha ?? 0) > 0
                  ? `${pasa !== null ? `${pasaLaEntregaEnPalabras(pasa).replace(/^./, (l) => l.toUpperCase())}, o más` : 'Puede ser después'}: ${resumen?.etapas_sin_fecha === 1 ? '1 etapa sigue' : `${resumen?.etapas_sin_fecha} etapas siguen`} sin fecha`
                : pasa !== null
                  ? `${pasaLaEntregaEnPalabras(pasa).replace(/^./, (l) => l.toUpperCase())}: la mueve Administración en la OT`
                  : resumen?.fecha_entrega
                    ? hayPorConfirmar
                      ? 'Antes de la entrega, sin contar lo por confirmar'
                      : 'Antes de la entrega al cliente'
                    : hayPorConfirmar
                      ? 'La fecha más tardía de sus etapas confirmadas'
                      : 'La fecha más tardía de sus etapas'
                }${pasariaAlConfirmar ? `; con ${laPorConfirmar}, termina el ${fecha(pasariaAlConfirmar)}` : ''}`
            }
          />
          <Indicador
            titulo="Etapas"
            valor={arriba.length > 0 ? `${terminadas} de ${arriba.length}` : '0'}
            pie={arriba.length > 0 ? 'Terminadas' : resumen && yaNoEsperaEtapas(resumen) ? 'Su OT ya está terminada' : 'Todavía no se reparten'}
            className="col-span-2 sm:col-span-1"
          />
          <Indicador titulo="Etapas vencidas" valor={String(vencidas)} tono={vencidas > 0 ? 'peligro' : 'neutro'} pie="Ellas o una actividad pasaron su fecha" />
          <Indicador titulo="Etapas por vencer" valor={String(porVencer)} tono={porVencer > 0 ? 'aviso' : 'neutro'} pie="Hoy o en 3 días hábiles" />
        </div>

        {asigna && <SeccionAgregarEtapa codigo={codigo} areas={areas} hayEtapas={arriba.length > 0} ayuda={AYUDA_REPARTIR} otTerminadas={otTerminadas} />}

        <Tarjeta>
          <TarjetaCabecera
            titulo="Etapas de la unidad"
            ayuda="Las arma Recursos Humanos, una por área, con su fecha comprometida, y la puede mover con su motivo: la etapa dice de cuál a cuál se movió y guarda el historial. Con «Ampliar plazo» le da más días a un área, y las que empiezan cuando ella terminaba se corren solas los mismos días hábiles. El supervisor de cada área arma dentro su cronograma de actividades y marca cuándo empezó y terminó cada una, y el avance sale de su reporte diario. Recursos Humanos pone también a la persona que lleva cada una. La OT termina sola cuando Maestranza, Producción y Acabados cierran su etapa; si la unidad no lleva una de esas áreas, Recursos Humanos lo marca aquí."
          />
          <TarjetaCuerpo className="space-y-3">
            <LineaDeLoQuePaso />
            {cronograma === null && etapas.length > 0 && <AvisoSinCronograma />}
            {entreAreas === null && etapas.length > 0 && (
              <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-entre-areas-sin-leer>
                No se pudo leer qué etapas armó un área por confirmar o tienen actividades fuera del plazo. Recarga la página para verlo.
              </p>
            )}
            {areasQueEspera === null && etapas.length > 0 && (
              <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-areas-sin-leer>
                No se pudo leer si a la unidad le falta la etapa de un área. Recarga la página para verlo.
              </p>
            )}
            {areasQueEspera && <AreasDeLaUnidad codigo={codigo} areas={areasQueEspera} conSupervisor={areas} espera={resumen !== null && arriba.length > 0} asigna={asigna} />}
            {etapas.length === 0 ? (
              <SinDatos
                enTabla={false}
                titulo="Este código todavía no tiene etapas"
                descripcion={
                  resumen && yaNoEsperaEtapas(resumen)
                    ? 'Su OT ya está terminada: no hace falta repartir nada.'
                    : asigna
                      ? 'Reparte el trabajo con el formulario de arriba: una etapa por área, con su fecha comprometida. Hasta entonces el semáforo sale solo de la fecha de entrega al cliente, y la OT la da por terminada Administración.'
                      : 'Las reparte Recursos Humanos, una por área, con su fecha comprometida. Hasta entonces el semáforo sale solo de la fecha de entrega al cliente, y la OT la da por terminada Administración.'
                }
              />
            ) : (
              <ListaDeEtapas
                etapas={etapas}
                hoy={hoy}
                responsables={responsables}
                opciones={asigna ? opciones : null}
                primeras={primeras}
                cambios={cambios}
                arma={asigna ? { codigo, areas, entrega: resumen?.fecha_entrega ?? null, termino } : null}
                cronograma={cronograma}
                entreAreas={entreAreas ?? new Map()}
              />
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="Actividades reportadas"
            descripcion={
              actividades.length > 0
                ? `${actividades.filter((a) => a.avance >= 100).length} de ${actividades.length} terminadas`
                : undefined
            }
            ayuda="Lo que cada área reportó para este código en su reporte diario, con su último avance. Primero lo que falta terminar."
          />
          <TablaDeActividades actividades={actividades} />
        </Tarjeta>
      </div>
      </LoQuePasoConLasEtapas>
    </>
  )
}

type PropsDeLista = {
  hoy: string
  responsables: Map<string, ResponsableDeEtapa>
  /** El personal para elegir; vacío si quien mira no asigna. */
  opciones: OpcionBuscable[] | null
  /** La primera fecha comprometida de cada etapa, para decir si se movió. */
  primeras: Map<string, string>
  /** Cada fecha que se movió, con su motivo, por etapa. */
  cambios: Map<string, CambioDeFechaDeEtapa[]>
  /** Con qué arma las etapas Recursos Humanos; `null` para quien consulta. */
  arma: { codigo: string; areas: AreaParaEtapa[]; entrega: string | null; termino: string | null } | null
  /** El cronograma de cada área: los días de taller y los planos de cada actividad; `null` si no se pudo leer. */
  cronograma?: { dias: string[]; planosDe: Map<string, PlanoDeActividad[]> } | null
  /** Lo de las reglas 9 y 10 de cada etapa de arriba: por confirmar, o esperando la decisión de su plazo. */
  entreAreas: Map<string, EtapaEntreAreas>
}

type LugarDeLaEtapa = { primera: boolean; ultima: boolean; conSubetapas: boolean }

function ListaDeEtapas({ etapas, ...props }: { etapas: EtapaConTiempos[] } & PropsDeLista) {
  const ids = new Set(etapas.map((e) => e.id))
  const arriba = etapas.filter((e) => !e.padre_id || !ids.has(e.padre_id))
  return (
    <ol className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
      {arriba.map((etapa, i) => {
        const subetapas = etapas.filter((s) => s.padre_id === etapa.id)
        return (
          <li key={etapa.id}>
            <FilaDeEtapa
              e={etapa}
              numero={`${i + 1}.`}
              lugar={{ primera: i === 0, ultima: i === arriba.length - 1, conSubetapas: subetapas.length > 0 }}
              {...props}
            />
            {subetapas.length > 0 && (
              <ol aria-label={`Actividades de ${etapa.nombre}`} className="ml-6 border-l-2 border-borde pb-1">
                {subetapas.map((s, j) => (
                  <li key={s.id} className="border-t border-borde first:border-t-0">
                    <FilaDeEtapa e={s} numero={`${i + 1}.${j + 1}`} {...props} sub fuera={fueraDelPlazo(s, etapa)} />
                  </li>
                ))}
              </ol>
            )}
            {props.cronograma && subetapas.length > 0 && (
              <CronogramaDeEtapa
                etapa={etapa}
                actividades={subetapas}
                diasDeTaller={props.cronograma.dias}
                hoy={props.hoy}
                entreAreas={props.entreAreas.get(etapa.id) ?? null}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

function FilaDeEtapa({
  e,
  numero,
  hoy,
  responsables,
  opciones,
  primeras,
  cambios,
  arma,
  lugar,
  sub = false,
  fuera = false,
  cronograma,
  entreAreas,
}: { e: EtapaConTiempos; numero: string; sub?: boolean; fuera?: boolean; lugar?: LugarDeLaEtapa } & PropsDeLista) {
  const planosDeLaActividad = sub ? (cronograma?.planosDe.get(e.id) ?? []) : []
  const responsable = responsables.get(e.id) ?? null
  const ea = sub ? undefined : entreAreas.get(e.id)
  // Confirmarla mueve el término más allá de la entrega al cliente: se dice antes del toque.
  const pasaAlConfirmarla = Boolean(
    arma && ea?.por_confirmar && !e.fin_real && e.fin_plan && arma.entrega && e.fin_plan > arma.entrega && (!arma.termino || e.fin_plan > arma.termino),
  )
  const primera = primeras.get(e.id) ?? null
  const seMovio = primera !== null && e.fin_plan !== primera
  // Una sola insignia por etapa: cómo terminó, o cómo va contra su fecha.
  const estado = e.fin_real
    ? comoTermino(e.fin_plan, e.fin_real)
    : { etiqueta: plazoEnPalabras(e.semaforo, e.dias_habiles, { fechaPlan: e.fin_plan, hoy }), tono: SEMAFORO_DE_CODIGO[e.semaforo].tono }
  return (
    // El aviso de la etapa por confirmar o fuera de plazo lleva aquí, con su ancla (`rutaDelDocumento`).
    <div
      id={sub ? undefined : `etapa-${e.id}`}
      className="flex scroll-mt-20 flex-col gap-3 p-3 xl:flex-row xl:items-start xl:justify-between"
      data-etapa={e.nombre}
      data-fila-de={e.id}
      data-semaforo={e.semaforo}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular text-xs text-texto-suave">{numero}</span>
          <p className={sub ? 'text-sm text-texto' : 'font-medium text-texto'}>{e.nombre}</p>
          {!sub && <span className="text-xs text-texto-suave">{e.area ?? 'Sin área del taller'}</span>}
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          {fuera && (
            <Insignia tono="aviso" data-fuera-del-plazo-de-la-actividad>
              Fuera del plazo del área
            </Insignia>
          )}
          {!e.fin_real && <span className="text-xs text-texto-suave">{e.inicio_real ? 'En proceso' : 'Por empezar'}</span>}
          {/* Regla 9: la armó el área sin esperar; Recursos Humanos la confirma, la ajusta o la quita. */}
          {ea?.por_confirmar && (
            <Insignia tono="aviso" data-por-confirmar>
              Por confirmar
            </Insignia>
          )}
          {/* Regla 10: actividades fuera del plazo; Recursos Humanos decide si lo amplía. */}
          {ea?.plazo_pendiente && (
            <Insignia tono="aviso" data-plazo-pendiente>
              Decide si amplías el plazo
            </Insignia>
          )}
        </div>
        {ea?.por_confirmar && (
          <p className="text-xs text-texto" data-armada-por>
            La armó {ea.armada_por_puesto ?? 'el supervisor del área'} porque el área no tenía etapa en este código.{' '}
            {arma
              ? `Confírmala tal como está o cámbiala (eso también la confirma)${lugar?.conSubetapas ? '' : ', o quítala'}. Ampliar su plazo no la confirma.`
              : 'La confirma Recursos Humanos.'}
          </p>
        )}
        {pasaAlConfirmarla && arma?.entrega && e.fin_plan && (
          <p id={`confirmar-pasa-la-entrega-${e.id}`} className="text-xs text-aviso" data-confirmar-pasa-la-entrega={arma.entrega}>
            Si la confirmas, el código termina el {fecha(e.fin_plan)}
            {arma.termino && arma.termino > arma.entrega ? `, en vez del ${fecha(arma.termino)}, y pasa todavía más` : ' y pasa'} la entrega al cliente del{' '}
            {fecha(arma.entrega)}: a Administración y a Gerencia les llega el aviso.
          </p>
        )}
        {ea && !ea.por_confirmar && ea.confirmada_en && (
          <p className="text-xs text-texto-suave" data-confirmada={ea.confirmada_en}>
            La armó {ea.armada_por_puesto ?? 'el área'}; confirmada el {fecha(ea.confirmada_en)}.
          </p>
        )}
        {ea?.plazo_pendiente && (
          <p className="text-xs text-texto" data-plazo-pendiente-texto>
            El área guardó actividades fuera de este plazo.{' '}
            {arma ? '«Ampliar plazo» le da los días; si no, «No ampliar» le dice por qué.' : 'Recursos Humanos decide si lo amplía.'}
          </p>
        )}
        {ea?.plazo_no_ampliado_en && !ea.plazo_pendiente && (
          <p className="text-xs text-texto" data-plazo-no-ampliado>
            <span className="text-texto-suave">No se amplió el plazo el {fecha(ea.plazo_no_ampliado_en)}: </span>
            {ea.plazo_no_ampliado_motivo}
          </p>
        )}
        <p className="text-xs text-texto-suave">
          Plan: {e.inicio_plan ? fecha(e.inicio_plan) : 'sin inicio'} → {e.fin_plan ? fecha(e.fin_plan) : 'sin fecha comprometida'}
          {(e.inicio_real || e.fin_real) && (
            <span className="text-texto">
              {' '}
              · Real: {e.inicio_real ? fecha(e.inicio_real) : '—'} → {e.fin_real ? fecha(e.fin_real) : 'en curso'}
            </span>
          )}
        </p>
        {planosDeLaActividad.length > 0 && (
          <p className="text-xs text-texto-suave" data-planos-de-la-actividad={planosDeLaActividad.length}>
            {planosDeLaActividad.length === 1 ? 'Con 1 plano de Diseño' : `Con ${planosDeLaActividad.length} planos de Diseño`}
          </p>
        )}
        {seMovio && (
          <p className="text-xs text-aviso" data-fecha-movida={primera}>
            Fecha movida: era el {fecha(primera)}
            {e.fin_plan ? `, ahora el ${fecha(e.fin_plan)}` : ', ahora sin fecha'}
          </p>
        )}
        {(cambios.get(e.id)?.length ?? 0) > 0 && <HistorialDeFechas nombre={e.nombre} cambios={cambios.get(e.id) ?? []} />}
        {!e.fin_real && e.avance_reportado !== null && (
          <div className="flex max-w-sm items-center gap-2">
            <Progreso valor={e.avance_reportado} mostrarValor alto="sm" etiqueta={`Avance de ${e.nombre}`} className="flex-1" />
            {e.ultimo_reporte && <span className="shrink-0 text-xs text-texto-suave">al {fecha(e.ultimo_reporte)}</span>}
          </div>
        )}
        {e.nota && <p className="text-xs text-texto-suave">Nota: {e.nota}</p>}
        {(responsable || !e.fin_real) && (
          <p className="text-xs" data-responsable={responsable?.nombre ?? ''}>
            {responsable ? (
              <>
                <span className="text-texto-suave">La lleva: </span>
                <span className="font-medium text-texto">{responsable.nombre}</span>
                {responsable.area && <span className="text-texto-suave"> ({responsable.area})</span>}
              </>
            ) : (
              <span className="text-texto-suave">Nadie a cargo todavía</span>
            )}
          </p>
        )}
      </div>
      {((opciones && !e.fin_real) || (arma && !sub && lugar)) && (
        // Hasta 1279 px los botones van debajo de los datos: al lado dejaban la
        // columna de la etapa en una palabra por renglón (auditoría de diseño).
        <AccionesDeFila className="md:justify-start xl:justify-end">
          {arma && !sub && ea?.por_confirmar && (
            <ConfirmarEtapaDelArea
              codigo={arma.codigo}
              etapa={{ id: e.id, nombre: e.nombre, inicio_plan: e.inicio_plan, fin_plan: e.fin_plan }}
              pasaLaEntrega={pasaAlConfirmarla ? `confirmar-pasa-la-entrega-${e.id}` : undefined}
            />
          )}
          {arma && !sub && !e.fin_real && (
            <CorregirEtapaDelCodigo
              codigo={arma.codigo}
              areas={arma.areas}
              etapa={{ id: e.id, nombre: e.nombre, area_id: e.area_id, area: e.area, inicio_plan: e.inicio_plan, fin_plan: e.fin_plan }}
              porConfirmar={Boolean(ea?.por_confirmar)}
              pasaLaEntrega={pasaAlConfirmarla && arma.entrega ? fecha(arma.entrega) : undefined}
            />
          )}
          {arma && !sub && !e.fin_real && e.fin_plan && <AmpliarPlazoDeEtapa etapa={{ id: e.id, nombre: e.nombre, fin_plan: e.fin_plan, entrega: arma.entrega, porConfirmar: Boolean(ea?.por_confirmar) }} />}
          {arma && !sub && ea?.plazo_pendiente && <NoAmpliarElPlazo etapa={{ id: e.id, nombre: e.nombre }} />}
          {opciones && !e.fin_real && (
            <AsignarResponsable
              etapa={{ id: e.id, nombre: e.nombre }}
              actual={responsable ? { trabajador_id: responsable.trabajador_id, nombre: responsable.nombre } : null}
              personas={opciones}
            />
          )}
          {/* La por confirmar se ordena con las de Recursos Humanos recién al confirmarla: la base mueve cada una entre las de su dueño. */}
          {arma && !sub && lugar && !ea?.por_confirmar && <MoverEtapaDelCodigo id={e.id} nombre={e.nombre} primera={lugar.primera} ultima={lugar.ultima} />}
          {arma && !sub && lugar && !lugar.conSubetapas && <QuitarEtapaDelCodigo id={e.id} nombre={e.nombre} />}
          {arma && !sub && lugar?.conSubetapas && !e.fin_real && (
            <p className="order-last w-0 min-w-full basis-full text-pretty text-xs text-texto-suave xl:text-right" data-sin-quitar>
              Para quitarla, su supervisor quita antes las actividades de su cronograma.
            </p>
          )}
        </AccionesDeFila>
      )}
    </div>
  )
}

/** Cada vez que se movió una fecha de la etapa, del más nuevo al más viejo, con su motivo. */
function HistorialDeFechas({ nombre, cambios }: { nombre: string; cambios: CambioDeFechaDeEtapa[] }) {
  const tramo = (antes: string | null, despues: string | null) => `${antes ? fecha(antes) : 'sin fecha'} → ${despues ? fecha(despues) : 'sin fecha'}`
  return (
    <Pliegue titulo={`Historial de fechas (${cambios.length} ${cambios.length === 1 ? 'cambio' : 'cambios'})`} data-historial-fechas={nombre}>
      <ol className="space-y-3 text-xs">
        {cambios.map((c) => (
          <li key={c.cambiado_en} className="space-y-1">
            <p className="text-texto-suave">
              {fechaHora(c.cambiado_en)}
              {c.puesto ? ` · ${c.puesto}` : ''}
            </p>
            {c.fin_antes !== c.fin_despues && <p className="text-texto">Comprometida: {tramo(c.fin_antes, c.fin_despues)}</p>}
            {c.inicio_antes !== c.inicio_despues && <p className="text-texto">Inicio: {tramo(c.inicio_antes, c.inicio_despues)}</p>}
            <p className="text-texto">Motivo: {c.motivo}</p>
          </li>
        ))}
      </ol>
    </Pliegue>
  )
}

function TablaDeActividades({ actividades }: { actividades: ActividadConAvance[] }) {
  return (
    <Tabla>
      <TablaCabecera>
        <tr>
          <TH>Actividad</TH>
          <TH className="hidden sm:table-cell">Área</TH>
          <TH className="w-40">Avance</TH>
          <TH className="hidden sm:table-cell">Último reporte</TH>
        </tr>
      </TablaCabecera>
      <tbody>
        {actividades.length === 0 ? (
          <SinDatos
            titulo="Ningún área reportó trabajo para este código"
            descripcion="Las actividades aparecen con el primer reporte diario que el supervisor sube para el código."
          />
        ) : (
          actividades.map((a) => (
            <TR key={a.clave}>
              <TD>
                <p className="text-texto">{a.descripcion}</p>
                <p className="text-xs text-texto-suave sm:hidden">
                  {[a.area ?? 'Sin área', a.ultima_fecha ? `al ${fecha(a.ultima_fecha)}` : null].filter(Boolean).join(' · ')}
                </p>
              </TD>
              <TD className="hidden sm:table-cell">{a.area ?? 'Sin área'}</TD>
              <TD>
                <Progreso valor={a.avance} mostrarValor alto="sm" etiqueta={`Avance de ${a.descripcion}`} />
              </TD>
              <TD className="hidden whitespace-nowrap sm:table-cell">
                {a.ultima_fecha ? fecha(a.ultima_fecha) : '—'}
                <span className="text-xs text-texto-suave"> · {a.reportes} {a.reportes === 1 ? 'reporte' : 'reportes'}</span>
              </TD>
            </TR>
          ))
        )}
      </tbody>
    </Tabla>
  )
}
