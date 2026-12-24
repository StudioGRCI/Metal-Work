import { ListaDxf } from '@/components/codigo-interno/dxf'
import { ListaEtapas } from '@/components/codigo-interno/etapas'
import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { AvisoSinImagenes } from '@/components/codigo-interno/miniatura-del-codigo'
import { FichaTecnicaDeLaUnidad } from '@/components/codigo-interno/ficha-tecnica'
import { LineaLoQueDebeDiseno } from '@/components/codigo-interno/lo-que-debe-diseno'
import { ListaPlanos } from '@/components/codigo-interno/planos'
import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { imagenesParaVer } from '@/lib/datos/imagenes-de-codigo'
import { limitePorVencer } from '@/lib/datos/limite-por-vencer'
import { loQueDebeDiseno } from '@/lib/datos/lo-que-debe-diseno'
import { verificacionPorMarcar } from '@/lib/datos/ficha-ot'
import { fichasTecnicasDeCodigos, puedeVerFichaTecnica } from '@/lib/datos/ficha-tecnica'
import { esDiaDeTaller } from '@/lib/datos/reportes-diarios'
import { cronogramaSigueSinEsperar } from '@/lib/datos/reglas-entre-areas'
import { codigosPausadosDeMiArea, etapasAbiertasDeMiArea, etapasEntreAreas, otTerminadasSinEtapas, responsablesDeEtapas, type EtapaAbiertaDelArea } from '@/lib/datos/tiempos-entrega'
import {
  areasParaEtapas,
  diasDeTallerDeLosTramos,
  dxfDeCodigo,
  etapasDeCodigo,
  otPorCodigo,
  planosDeActividades,
  planosDeCodigo,
  type DxfDeCodigo,
  type EtapaDeCodigo,
  type OtDeCodigo,
  type PlanoDeCodigo,
} from '@/lib/datos/diseno-codigos'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { tramosDeLasEtapas } from '@/lib/dominio/cronograma'
import { llaveParecido, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { enlaceSeguimientoCodigo } from '@/lib/dominio/diseno-codigos'
import { ESTADO_OT, definir } from '@/lib/dominio/estados'
import { REGLAS_DEL_CRONOGRAMA } from '@/lib/dominio/seguir-sin-esperar'
import { loQueSeReabrio, pideReporteHoy } from '@/lib/dominio/tiempos-entrega'
import { nombreDeUnidadOCodigo } from '@/lib/dominio/unidades'
import { cantidad, hoyLima } from '@/lib/format'
import { exigirPermiso, puede, puedeHojaDeArea } from '@/lib/sesion'

import { EsperanTuVistoBueno } from './esperan-tu-visto-bueno'
import { SinReporteDeHoy, type CodigoSinReporte } from './sin-reporte'
import { ArmarEtapaDeMiArea, MarcarEtapa, MoverEtapa, QuitarEtapa, RecibirPlano, VentanaEtapaDeArea } from '../diseno/codigo/formularios'

export const metadata = { title: 'Planos y etapas' }

/**
 * Cuántos códigos se pintan por página. Cada tarjeta lleva sus botones, y con
 * mil códigos la página tardaba medio minuto en responder: un «Recibido»
 * tocado antes se perdía.
 */
const POR_PAGINA = 50

type DelCodigo = { planos: PlanoDeCodigo[]; etapas: EtapaDeCodigo[]; dxf: DxfDeCodigo[] }

const porRecibir = (c: DelCodigo) => c.planos.some((p) => !p.anulado_en && !p.recibido_en)
/** Diseño solo dejó los DXF, todavía sin planos ni etapas: es para empezar a cortar. */
const soloDxf = (c: DelCodigo) => c.dxf.length > 0 && c.etapas.length === 0 && !c.planos.some((p) => !p.anulado_en)
/** Le falta algo al área: un plano por recibir, una etapa sin terminar o los DXF para cortar. */
const porHacer = (c: DelCodigo) => porRecibir(c) || c.etapas.some((e) => !e.fin_real) || soloDxf(c)
/** Lo que ya corre: el plano por recibir, la etapa empezada o con fecha puesta, o los DXF. */
const enMarcha = (c: DelCodigo) => porRecibir(c) || soloDxf(c) || c.etapas.some((e) => !e.fin_real && (e.inicio_real || e.inicio_plan))

/** «OT 2898 · placa · cliente»: la unidad como en «Unidades en taller». */
function deQueOt(codigo: string, ot: OtDeCodigo | undefined): string | undefined {
  if (!ot) return undefined
  return [`OT ${ot.numero} (${definir(ESTADO_OT, ot.estado).etiqueta.toLowerCase()})`, ot.unidad ? nombreDeUnidadOCodigo(ot.unidad, codigo) : null, ot.cliente]
    .filter(Boolean)
    .join(' · ')
}
/** Cuándo terminó el área con el código: lo último que recibió o terminó. */
const terminadoEn = (c: DelCodigo) =>
  [...c.planos.map((p) => (p.anulado_en ? null : p.recibido_en)), ...c.etapas.map((e) => e.fin_real)].reduce<string>(
    (ultimo, f) => (f && f > ultimo ? f : ultimo),
    '',
  )

/**
 * Lo que le toca al área, por código interno: los planos que Diseño cargó para
 * su área, para abrirlos y marcar que los recibió, las etapas que Recursos
 * Humanos le dio (migración 20261201300000), para partirlas en subetapas y
 * marcar cuándo empezó y cuándo terminó, y a Maestranza los DXF. Con cada
 * código va, además, la ficha técnica de su unidad: sus medidas generales y sus
 * vistas, en solo lectura (migración 20261203300000). Los materiales y lo
 * pedido de cada código los ve en «Materiales y pedidos»; la OT, desde el
 * 2026-12-02, solo la consulta. El supervisor ve solo lo de su
 * área (la base lo filtra); con `produccion.cualquier_area`, el de todas.
 *
 * De entrada salen solo los códigos con algo por hacer; los que ya tienen todo
 * recibido y terminado van aparte, en «Terminados» (pedido de DKS, 2026-10-20).
 */
export default async function PaginaPlanosDelArea({ searchParams }: PageProps<'/planos'>) {
  const perfil = await exigirPermiso('codigos_internos.area')
  const params = await searchParams
  const vista = params.ver === 'por-recibir' || params.ver === 'terminados' ? params.ver : null
  const q = typeof params.q === 'string' ? params.q.trim() : ''
  // La ida tras «Armar la etapa de mi área» (entrega 5B) lleva el código armado:
  // la pantalla dice qué pasó solo en ese código, y abajo se mira que la etapa
  // siga por confirmar (otra búsqueda o una recarga días después no lo repiten).
  const codigoArmado = typeof params.armada === 'string' && q !== '' ? normalizarCodigo(params.armada) : ''
  const reabrio = codigoArmado !== '' && typeof params.reabrio === 'string' ? params.reabrio.split(',').filter((n) => /^\d{1,6}-\d{4}$/.test(n)) : []
  // Como en Códigos internos: sin tildes ni orden de palabras, y «0» por «O».
  const palabras = palabrasDeBusqueda(q)
  const llave = llaveParecido(q)
  const buscado = (codigo: string) => !q || coincide(palabras, [codigo]) || (llave !== '' && llaveParecido(codigo).includes(llave))
  // También por la OT y el cliente, que la tarjeta muestra.
  const buscadoPorOt = (codigo: string) => {
    const ot = ots.get(codigo)
    return Boolean(q && ot && coincide(palabras, [ot.numero, ot.cliente]))
  }
  const hoy = hoyLima()

  const veOt = puede(perfil, 'ordenes.ver')
  const cualquierArea = puede(perfil, 'produccion.cualquier_area')
  // «Sin reporte de hoy» es del supervisor que reporta su área (Plan 1, 1.3):
  // quien ve todas las áreas no lee los reportes de las otras, y en la búsqueda
  // o en otra pestaña estorbaría. Solo en día de taller.
  const reportaSuArea = puede(perfil, 'reporte_diario.registrar') && !cualquierArea
  const conBandeja = reportaSuArea && !q && !vista
  // Las reglas 9 y 10 de «Entre áreas» (entrega 5B): sin la etapa de Recursos
  // Humanos, el supervisor arma la de su área por confirmar; y la actividad
  // que no cabe en el plazo se guarda marcada. Sin poder leerlas, como antes.
  const leerReglas = Promise.all([
    cronogramaSigueSinEsperar(REGLAS_DEL_CRONOGRAMA.etapaPorConfirmar),
    cronogramaSigueSinEsperar(REGLAS_DEL_CRONOGRAMA.actividadFueraDelPlazo),
  ])
  // Qué espera cada etapa de Recursos Humanos; `null` si no se pudo leer, y las etapas salen sin eso.
  const leerEntreAreas = etapasEntreAreas(null).catch((e: unknown) => {
    console.error('Planos y etapas: no se pudo leer qué espera cada etapa entre áreas.', e)
    return null
  })
  // Si el supervisor arma la primera etapa de un código que Administración ya dio por terminado, su OT vuelve a abrirse: se le dice antes.
  const leerTerminadas = leerReglas.then(([arma]) =>
    arma && !cualquierArea
      ? otTerminadasSinEtapas(null).catch((e: unknown) => {
          console.error('Planos y etapas: no se pudo leer qué OT dio por terminadas Administración.', e)
          return null
        })
      : {},
  )
  const [limite, responsables, planos, todasLasEtapas, dxf, ots, todasLasAreas, hayTaller, abiertasDelArea, pausados, porVerificar, veFicha] = await Promise.all([
    limitePorVencer(),
    responsablesDeEtapas(null),
    planosDeCodigo(null),
    etapasDeCodigo(null),
    // La base solo se los da a Maestranza (`puede_ver_dxf`, desde la 20261202100000): para Producción y Acabados sale vacío.
    dxfDeCodigo(null),
    // La OT la ve quien tiene `ordenes.ver`: el jefe de producción y, desde el
    // 2026-12-02, el supervisor de área (consulta). Sin el permiso no se le pregunta a la base.
    veOt ? otPorCodigo() : Promise.resolve(new Map<string, OtDeCodigo>()),
    areasParaEtapas(),
    // Si no se pudo saber, se muestra: en un feriado sobra; en un día de taller, faltaría.
    conBandeja
      ? esDiaDeTaller(hoy).catch((e: unknown) => {
          console.error('Planos y etapas: no se pudo saber si hoy hay taller; la bandeja sale igual.', e)
          return true
        })
      : Promise.resolve(false),
    // Las etapas abiertas del área con el semáforo del tablero; `null` si no se pudieron leer.
    // También en la búsqueda: la bandeja lleva a `?q=`, y la tarjeta dice el mismo plazo.
    reportaSuArea
      ? etapasAbiertasDeMiArea().catch((e: unknown) => {
          console.error('Planos y etapas: no se pudieron leer las etapas por reportar.', e)
          return null
        })
      : Promise.resolve(null),
    // Los códigos de una OT pausada no piden el reporte; `null` si no se pudieron leer.
    conBandeja
      ? codigosPausadosDeMiArea().catch((e: unknown) => {
          console.error('Planos y etapas: no se pudieron leer los códigos pausados.', e)
          return null
        })
      : Promise.resolve(new Set<string>()),
    // Supervisión de Producción y de Maestranza dan el V°B° de los pasos de la
    // ficha desde el código (2026-11-29): la tarjeta del código que tiene pasos
    // lleva a ellos y dice cuántos esperan el suyo. Vacío para los demás; si no
    // se pudo leer, la página abre sin el botón.
    verificacionPorMarcar().catch((e: unknown) => {
      console.error('Planos y etapas: no se pudo contar la verificación por marcar.', e)
      return new Map<string, { pasos: number; porMarcar: number }>()
    }),
    // Quién ve la ficha técnica de la unidad lo dice la base: Acabados y
    // Producción por su área, y hoy también Maestranza, porque consulta la OT.
    puedeVerFichaTecnica(),
  ])
  const misAreas = todasLasAreas.filter((a) => puedeHojaDeArea(perfil, a.id))
  const [[armaSinEsperar, plazoFlexible], entreAreas, otTerminadas] = await Promise.all([leerReglas, leerEntreAreas, leerTerminadas])
  // El código de la ventana del encabezado sale escrito solo si lo buscado es un código con OT.
  const codigoBuscado = q && ots.has(normalizarCodigo(q)) ? normalizarCodigo(q) : undefined

  // Lo de cada código, juntado de una pasada: buscarlo en las listas enteras por
  // cada código se nota con cientos de códigos.
  const delCodigo = new Map<string, DelCodigo>()
  const de = (codigo: string) => {
    const hay = delCodigo.get(codigo)
    if (hay) return hay
    const nuevo: DelCodigo = { planos: [], etapas: [], dxf: [] }
    delCodigo.set(codigo, nuevo)
    return nuevo
  }
  for (const p of planos) de(p.codigo).planos.push(p)
  for (const e of todasLasEtapas) if (e.area_id !== null && puedeHojaDeArea(perfil, e.area_id)) de(e.codigo).etapas.push(e)
  for (const d of dxf) de(d.codigo).dxf.push(d)
  // La verificación de la ficha llega con el trabajo del área ya terminado: el
  // código que espera el V°B° de este supervisor sigue en «Por hacer» hasta que
  // lo dé, aunque su área no tenga planos ni etapas en él. Si no, «Te toca»
  // llevaba aquí y el código estaba en «Terminados» (auditoría, 2026-11-29).
  const porMarcarEn = (codigo: string) => porVerificar.get(codigo)?.porMarcar ?? 0
  for (const [codigo, v] of porVerificar) if (v.porMarcar > 0) de(codigo)
  const recienArmada =
    codigoArmado !== '' &&
    normalizarCodigo(q) === codigoArmado &&
    (delCodigo.get(codigoArmado)?.etapas ?? []).some((e) => !e.padre_id && entreAreas?.get(e.id)?.por_confirmar)

  // Un código con solo planos anulados no le deja nada al área.
  const codigos = [...delCodigo.entries()]
    .filter(([codigo, c]) => (c.etapas.length > 0 || c.dxf.length > 0 || c.planos.some((p) => !p.anulado_en) || porMarcarEn(codigo) > 0) && (buscado(codigo) || buscadoPorOt(codigo)))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  // Primero lo que ya corre; después lo que todavía no tiene fecha; al final, lo
  // que solo espera el V°B° de la verificación.
  const abiertos = [
    ...codigos.filter(([, c]) => enMarcha(c)),
    ...codigos.filter(([, c]) => porHacer(c) && !enMarcha(c)),
    ...codigos.filter(([codigo, c]) => !porHacer(c) && porMarcarEn(codigo) > 0),
  ]
  // Lo último que se terminó, arriba.
  const terminados = codigos
    .filter(([codigo, c]) => !porHacer(c) && porMarcarEn(codigo) === 0)
    .map(([codigo, c]) => [codigo, c, terminadoEn(c)] as const)
    .sort((a, b) => (a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : 0))
    .map(([codigo, c]) => [codigo, c] as const)
  const conPorRecibir = abiertos.filter(([, c]) => porRecibir(c))

  const lista = vista === 'terminados' ? terminados : vista === 'por-recibir' ? conPorRecibir : abiertos
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Math.trunc(Number(params.pagina)) || 1), paginas)
  const enPagina = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  // El cronograma de las etapas de esta página: los planos de cada actividad y
  // los días de taller de cada plazo, de una vez (migración 20261204200000). Si
  // no se pudieron leer, la página abre sin el cronograma.
  const etapasEnPagina = enPagina.flatMap(([, c]) => c.etapas)
  // Lo que Diseño le debe a cada unidad de esta página (plan 6.1), en lectura.
  const [debe, fichas, planosDe, diasDelTramo, disenos] = await Promise.all([
    loQueDebeDiseno(enPagina.map(([codigo]) => codigo)).catch((e: unknown) => {
      console.error('[planos] lo que debe Diseño:', e)
      return null
    }),
    // Las medidas generales y las vistas de cada unidad de esta página, para
    // quien las ve; `null` si no se pudieron leer, o si no se pudo saber si las
    // ve, y la página abre igual.
    veFicha === null
      ? Promise.resolve(null)
      : veFicha
        ? fichasTecnicasDeCodigos(enPagina.map(([codigo]) => codigo)).catch((e: unknown) => {
            console.error('[planos] la ficha técnica de las unidades:', e)
            return null
          })
        : Promise.resolve(new Map<string, never[]>()),
    planosDeActividades(etapasEnPagina.filter((e) => e.padre_id).map((e) => e.id)).catch((e: unknown) => {
      console.error('[planos] los planos de las actividades:', e)
      return null
    }),
    diasDeTallerDeLosTramos(tramosDeLasEtapas(etapasEnPagina)).catch((e: unknown) => {
      console.error('[planos] los días de taller del cronograma:', e)
      return null
    }),
    // El diseño de cada código, que pone el Tramitador.
    imagenesParaVer(enPagina.map(([codigo]) => codigo)),
  ])
  // Los planos vigentes de cada código y área, para conectarlos a una actividad.
  const planosParaActividad = (codigo: string, area: string | null) =>
    area === null
      ? []
      : planos
          .filter((p) => p.codigo === codigo && p.area_id === area && !p.anulado_en)
          .map((p) => ({ id: p.id, numero: p.numero, nombre: p.nombre }))
  // Del plano que Diseño debe, el supervisor ve el de su área; quien ve todas, todos.
  const areasDelPlano = cualquierArea ? undefined : misAreas.map((a) => a.codigo)
  // Los códigos con una etapa del área que pide el reporte de hoy, y cuáles no
  // lo tienen. Las etapas, su semáforo y el último reporte del área los da la
  // base (`etapas_abiertas_de_mi_area`): ni el atraso ni el reporte se cuentan
  // aquí otra vez. Los códigos ya entregados o con el costeo cerrado no entran,
  // y los de una OT pausada no lo piden (DKS, 2026-11-26), aunque su tarjeta
  // sigue con el plazo del tablero.
  const pidenHoy = new Map<string, EtapaAbiertaDelArea[]>()
  for (const e of abiertasDelArea ?? []) {
    if (pausados?.has(e.codigo) || !pideReporteHoy(e, hoy)) continue
    pidenHoy.set(e.codigo, [...(pidenHoy.get(e.codigo) ?? []), e])
  }
  // El plazo de cada etapa abierta en su tarjeta, el mismo de la bandeja.
  const semaforos = new Map((abiertasDelArea ?? []).map((e) => [e.id, { semaforo: e.semaforo, dias_habiles: e.dias_habiles }]))
  const sinReporte: CodigoSinReporte[] | null =
    abiertasDelArea === null || pausados === null
      ? null
      : [...pidenHoy.entries()]
          .filter(([, etapas]) => !etapas.some((e) => e.ultimo_reporte === hoy))
          .map(([codigo, etapas]) => ({ codigo, etapas }))

  // El aviso de un código nuevo, o de la etapa que Recursos Humanos quitó, trae
  // aquí con un código que sí existe y no tiene nada del área: «ningún código con
  // esta búsqueda» se leía como un error.
  const vacioDelCodigo =
    codigoBuscado && !vista
      ? terminados.some(([codigo]) => codigo === codigoBuscado)
        ? { titulo: `${codigoBuscado} está en «Terminados»`, texto: 'Tu área ya recibió sus planos y terminó sus etapas.' }
        : {
            titulo: `${codigoBuscado} no tiene planos ni etapas para tu área`,
            texto: 'Cuando Diseño le cargue un plano o Recursos Humanos le dé una etapa a tu área te llega el aviso, y aparece aquí.',
          }
      : null
  const vacio = vacioDelCodigo ?? (q
    ? { titulo: 'Ningún código con esta búsqueda', texto: 'Mira en las otras pestañas o borra la búsqueda con «Limpiar».' }
    : vista === 'por-recibir'
      ? { titulo: 'Nada por recibir', texto: 'Recibiste todos los planos vigentes. Vuelve a lo que falta hacer con «Por hacer».' }
      : vista === 'terminados'
        ? { titulo: 'Ningún código terminado todavía', texto: 'Aquí pasa el código con todos sus planos recibidos y sus etapas terminadas.' }
        : terminados.length > 0
          ? { titulo: 'Nada por hacer', texto: 'Recibiste todos los planos y terminaste todas las etapas. Los códigos están en «Terminados».' }
          : {
              titulo: 'Todavía no hay planos ni etapas para tu área',
              texto: `Cuando Diseño cargue un plano o Recursos Humanos le dé una etapa a tu área te llega el aviso, y aparece aquí.${armaSinEsperar ? ' Si un código ya está en taller y tu área todavía no tiene etapa, ármala con «Armar la etapa de mi área».' : ''}`,
            })

  return (
    <>
      <EncabezadoPagina
        titulo="Planos y etapas"
        ayuda={`Los planos que Diseño cargó para ${cualquierArea ? 'cada área' : 'tu área'} en cada código interno: ábrelos y marca «Recibido». Y las etapas que Recursos Humanos le dio a ${cualquierArea ? 'cada área' : 'tu área'}, con su fecha comprometida: arma en ellas el cronograma de tu área, con las actividades de cada día dentro del plazo y, si te ayuda, los planos de Diseño que toca cada una, y marca cuándo empezó y cuándo terminó cada una. ${areasDelPlano === undefined || areasDelPlano.includes('MTZ') ? 'Maestranza descarga aquí los DXF. ' : ''}${veFicha ? 'Con cada código va la ficha técnica de su unidad, cuando Diseño ya la adjuntó: las medidas generales y las vistas, para consultarlas. ' : ''}${armaSinEsperar ? 'Si Recursos Humanos todavía no le dio una etapa a tu área en un código, la armas tú con su plazo y queda por confirmar: Recursos Humanos la confirma, la ajusta o la quita. ' : ''}${plazoFlexible ? 'Una actividad que no cabe en el plazo se guarda igual, marcada «Fuera del plazo del área», y Recursos Humanos decide si lo amplía. ' : ''}Cuando un código tiene todos sus planos recibidos y sus etapas terminadas, pasa a «Terminados».${conBandeja ? ' Arriba, en día de taller, los códigos con una etapa en marcha que todavía no tienen el reporte diario de hoy de tu área.' : ''}`}
        migas={[{ titulo: 'Supervisión' }, { titulo: 'Planos y etapas' }]}
        acciones={
          armaSinEsperar && misAreas.length > 0 ? (
            <ArmarEtapaDeMiArea areas={misAreas} codigoSugerido={codigoBuscado} codigos={[...ots.keys()].sort()} otTerminadas={otTerminadas} />
          ) : undefined
        }
      />
      {/* El aviso ya trae su código buscado: si no sale ninguno, la lista vacía dice dónde está. */}
      <IrALaTarjetaDelAviso
        siNoEsta={
          !codigoBuscado
            ? 'Lo que anunciaba el aviso no está en lo que se ve aquí: puede estar en «Terminados», en otra página, o ya no es de tu área. Búscalo por su código.'
            : enPagina.length > 0
              ? 'Lo que anunciaba el aviso ya no está en este código: se quitó, se cambió o pasó a otra área.'
              : undefined
        }
      />

      {conBandeja && hayTaller && (
        <SinReporteDeHoy codigos={sinReporte} piden={pidenHoy.size} hoy={hoy} sinArea={perfil.area_id === null} />
      )}
      {/* Como la de arriba: en la búsqueda o en otra pestaña manda lo que se pidió ver. */}
      {!q && !vista && (
        <EsperanTuVistoBueno
          codigos={[...porVerificar]
            .filter(([, v]) => v.porMarcar > 0)
            .map(([codigo, v]) => ({ codigo, porMarcar: v.porMarcar, deQueOt: deQueOt(codigo, ots.get(codigo)) }))}
        />
      )}

      {/* 20 px entre bloques, 12 entre el buscador y sus filtros (la escala de la skill diseno). */}
      <div className="mb-5 space-y-3">
        <BuscadorSimple ruta="/planos" etiqueta="Buscar código interno" marcador={veOt ? 'Código, OT o cliente' : 'Código interno'} />
        <PastillaFiltro
          ruta="/planos"
          clave="ver"
          params={params}
          activo={vista}
          etiqueta="Qué códigos mostrar"
          opciones={[
            { valor: null, etiqueta: `Por hacer (${cantidad(abiertos.length)})` },
            { valor: 'por-recibir', etiqueta: `Con planos por recibir (${cantidad(conPorRecibir.length)})` },
            { valor: 'terminados', etiqueta: `Terminados (${cantidad(terminados.length)})` },
          ]}
        />
        {disenos === null && <AvisoSinImagenes />}
      </div>

      {/* Una vez, arriba de la lista, y no en cada código: lo demás de la página sí se leyó. */}
      {(planosDe === null || diasDelTramo === null) && enPagina.length > 0 && (
        <p role="status" className="mb-5 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-cronograma-sin-leer>
          No se pudo leer el cronograma de las actividades. Recarga la página para verlo.
        </p>
      )}
      {/* Donde está su tarjeta: en otra pestaña («Terminados») no señalaría a nada. */}
      {recienArmada && enPagina.some(([codigo]) => codigo === codigoArmado) && (
        <AvisoEnfocado className="mb-5">
          Etapa armada en {codigoArmado}, por confirmar por Recursos Humanos. Ya puedes armar el cronograma de tu área en ella.{loQueSeReabrio(reabrio)}
        </AvisoEnfocado>
      )}
      {entreAreas === null && enPagina.length > 0 && (
        <p role="status" className="mb-5 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-entre-areas-sin-leer>
          No se pudo leer qué etapas esperan a Recursos Humanos (por confirmar o fuera del plazo). Recarga la página para verlo.
        </p>
      )}
      {fichas === null && enPagina.length > 0 && (
        <p role="status" className="mb-5 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-ficha-sin-leer>
          No se pudo leer la ficha técnica de las unidades. Recarga la página para verla.
        </p>
      )}

      {enPagina.length === 0 ? (
        <Tarjeta>
          <SinDatos enTabla={false} titulo={vacio.titulo} descripcion={vacio.texto} />
        </Tarjeta>
      ) : (
        <ul className="space-y-5">
          {enPagina.map(([codigo, { planos: deCodigo, etapas: susEtapas, dxf: susDxf }]) => (
            <li key={codigo} data-codigo={codigo} data-fila-de={ots.get(codigo)?.id ?? undefined}>
              <Tarjeta>
                <TarjetaCabecera
                  imagen={disenos?.has(codigo) && <ImagenDelCodigo codigo={codigo} unidad={deQueOt(codigo, ots.get(codigo))} imagen={disenos.get(codigo) ?? null} forma="cabecera" />}
                  titulo={<span className="font-mono break-all">{codigo}</span>}
                  descripcion={deQueOt(codigo, ots.get(codigo))}
                  acciones={
                    // Lo que Diseño puso en la lista y lo que las áreas pidieron por RQ para este código.
                    <div className="flex flex-wrap gap-2">
                      {(porVerificar.get(codigo)?.pasos ?? 0) > 0 && (
                        <EnlaceBoton
                          href={`/seguimiento/codigo?${new URLSearchParams({ codigo, vista: 'verificacion' })}#seccion-elegida`}
                          variante={porMarcarEn(codigo) > 0 ? 'contorno' : 'secundario'}
                          tamano="sm"
                        >
                          {porVerificar.get(codigo)?.porMarcar
                            ? `Verificación (${porVerificar.get(codigo)?.porMarcar} por marcar)`
                            : 'Verificación'}
                        </EnlaceBoton>
                      )}
                      <EnlaceBoton href={enlaceSeguimientoCodigo(codigo, 'materiales')} variante="secundario" tamano="sm">
                        Materiales y pedidos
                      </EnlaceBoton>
                    </div>
                  }
                />
                <TarjetaCuerpo className="space-y-4">
                  {deCodigo.length > 0 && (
                    <ListaPlanos
                      planos={deCodigo}
                      acciones={(p) =>
                        !p.anulado_en && !p.recibido_en && p.revision_id ? <RecibirPlano revision={p.revision_id} numero={p.numero} /> : null
                      }
                    />
                  )}
                  {susEtapas.length > 0 && (
                    <section aria-label="Etapas de tu área">
                      <h3 className="mb-2 text-sm font-semibold text-texto">{susEtapas.length === 1 ? 'Etapa' : 'Etapas'}</h3>
                      <ListaEtapas
                        etapas={susEtapas}
                        hoy={hoy}
                        limite={limite}
                        responsables={responsables}
                        semaforos={semaforos}
                        cronograma={diasDelTramo ? { dias: diasDelTramo } : undefined}
                        planosDe={planosDe ?? undefined}
                        editable
                        entreAreas={entreAreas ?? undefined}
                        acciones={(e, lugar) => {
                          // La etapa de arriba de una actividad: su plazo, para el formulario.
                          const arriba = e.padre_id ? susEtapas.find((x) => x.id === e.padre_id) : e
                          const plazo = { inicio: arriba?.inicio_plan ?? null, fin: arriba?.fin_plan ?? null }
                          return (
                          <>
                            <MarcarEtapa etapa={e} hoy={hoy} />
                            {/* Debajo de cualquier etapa de arriba de su área, el supervisor arma su cronograma. */}
                            {!e.padre_id && (
                              <VentanaEtapaDeArea
                                padre={{ id: e.id, nombre: e.nombre }}
                                codigo={codigo}
                                plazo={plazo}
                                hoy={hoy}
                                planos={planosParaActividad(codigo, e.area_id)}
                                plazoFlexible={plazoFlexible}
                                porConfirmar={entreAreas?.get(e.id)?.por_confirmar}
                              />
                            )}
                            {/* Lo que agregó el área lo corrige, lo mueve y lo quita su supervisor; lo de Diseño, Diseño. */}
                            {(e.de_area || e.padre_id) && (
                              <>
                                <MoverEtapa id={e.id} nombre={e.nombre} primera={lugar.primera} ultima={lugar.ultima} />
                                <VentanaEtapaDeArea
                                  etapa={e}
                                  codigo={codigo}
                                  plazo={e.padre_id ? plazo : undefined}
                                  hoy={hoy}
                                  // Sin los planos de la actividad leídos, corregirla no los ofrece: no se sueltan sin querer.
                                  planos={e.padre_id && planosDe ? planosParaActividad(codigo, e.area_id) : undefined}
                                  elegidos={planosDe?.get(e.id)?.map((p) => p.plano_id)}
                                  anulados={planosDe?.get(e.id)?.filter((p) => p.anulado)}
                                  plazoFlexible={plazoFlexible && Boolean(e.padre_id)}
                                  porConfirmar={!e.padre_id && entreAreas?.get(e.id)?.por_confirmar}
                                />
                                {lugar.subetapas.length === 0 && <QuitarEtapa id={e.id} nombre={e.nombre} />}
                              </>
                            )}
                          </>
                          )
                        }}
                        conPlanosConPeso={deCodigo.some((p) => !p.anulado_en && (p.peso ?? 0) > 0)}
                      />
                    </section>
                  )}
                  {/* Regla 9: el área sin etapa de Recursos Humanos en el código la arma por confirmar.
                      Queda montado con la etapa ya armada, para decir lo que pasó. */}
                  {armaSinEsperar && !cualquierArea && (
                    <ArmarEtapaDeMiArea
                      codigo={codigo}
                      areas={misAreas.filter((a) => !susEtapas.some((e) => !e.padre_id && e.area_id === a.id))}
                      enLaTarjeta
                      irAlCodigo={vista === 'terminados'}
                      otTerminadas={otTerminadas}
                    />
                  )}
                  {susDxf.length > 0 && (
                    <section aria-label="DXF para cortar">
                      <h3 className="mb-2 text-sm font-semibold text-texto">DXF para cortar</h3>
                      <ListaDxf archivos={susDxf} />
                    </section>
                  )}
                  {/* Para consultar: las medidas y las vistas de la unidad, a quien la base deja verlas. */}
                  {(fichas?.get(normalizarCodigo(codigo))?.length ?? 0) > 0 && (
                    <section aria-label="Ficha técnica de la unidad" className="border-t border-borde pt-4" data-ficha-de-la-unidad>
                      <h3 className="mb-2 text-sm font-semibold text-texto">Ficha técnica de la unidad</h3>
                      <FichaTecnicaDeLaUnidad archivos={fichas?.get(normalizarCodigo(codigo)) ?? []} />
                    </section>
                  )}
                  {/* Después del trabajo del supervisor; del plano, solo el de su área. */}
                  <section aria-label="Lo que Diseño entrega" className="border-t border-borde pt-4">
                    <h3 className="mb-2 text-sm font-semibold text-texto">Lo que Diseño entrega</h3>
                    <LineaLoQueDebeDiseno d={debe === null ? null : debe.get(codigo)} areas={areasDelPlano} />
                  </section>
                </TarjetaCuerpo>
              </Tarjeta>
            </li>
          ))}
        </ul>
      )}

      <Paginacion ruta="/planos" pagina={pagina} paginas={paginas} total={lista.length} porPagina={POR_PAGINA} params={params} />
    </>
  )
}
