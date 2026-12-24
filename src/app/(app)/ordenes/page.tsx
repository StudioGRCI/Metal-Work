import Link from 'next/link'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { Plus } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia, Punto } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cantidad, fecha, hoyLima } from '@/lib/format'
import { ESTADO_OT, PRIORIDAD, TIPO_TRABAJO, definir, estadoDeOrden } from '@/lib/dominio/estados'
import { palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { nombreDeUnidadOCodigo, nombreVaTenue } from '@/lib/dominio/unidades'
import {
  ORDENES_POR_PAGINA,
  TOPE_BUSQUEDA_DE_DISENO,
  comoEstado,
  comoPrioridad,
  datosParaElInformeDeDiseno,
  listarOrdenes,
  ordenesQueBuscaDiseno,
} from '@/lib/datos/ordenes'
import { reemplazoDeLaOrden, soloVeLaOrdenEnPapel, trabajaPorCodigo } from '@/lib/dominio/acceso-orden'
import { cierraElCostoDeLaOt, exigirSesion, puede } from '@/lib/sesion'

import { ordenesConCostoPorCerrar } from '@/lib/datos/costos-ot'
import { ordenesQueEsperanElActa } from '@/lib/datos/estado-de-la-ot'
import { FILTRO_FALTA_EL_ACTA } from '@/lib/dominio/estado-de-la-ot'
import { FILTRO_COSTO_POR_CERRAR } from '@/lib/dominio/expediente'
import { pendientesDeLasOt } from '@/lib/datos/pendientes-de-las-ot'

import { FiltrosOrdenes } from './filtros-ordenes'
import { PendientesDeLasOt } from './pendientes-de-las-ot'
import { TrabajoPorOtCargando, TrabajoPorOtDeLaCuenta } from './trabajo-por-ot'
import { paginaPedida } from '@/lib/dominio/paginas'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Órdenes de trabajo' }

/**
 * Cuántas de las órdenes de un filtro que se arma con sus id (el costo por
 * cerrar, las que esperan su acta) se listan a la vez: los id van en la
 * dirección de la consulta.
 */
const TOPE_COSTO_POR_CERRAR = 200

/**
 * Lo que va debajo de la barra: el código del que sale el avance o, sin código,
 * cuántas etapas lleva. Si el código ya nombra a la unidad en la misma fila, nada.
 */
function deDondeSaleElAvance(
  orden: { avance_del_codigo: string | null; etapas_terminadas: number | null; etapas_total: number | null },
  unidad: string,
): string | null {
  if (!orden.avance_del_codigo) return `${orden.etapas_terminadas ?? 0} de ${orden.etapas_total ?? 0} etapas`
  return orden.avance_del_codigo === unidad ? null : orden.avance_del_codigo
}

function texto(valor: unknown) {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : undefined
}

export default async function PaginaOrdenes({ searchParams }: PageProps<'/ordenes'>) {
  // `ordenes.listar` y no `ordenes.ver`: el segundo es la llave de lectura que
  // ventas necesita para sus garantías y sus documentos; entrar al módulo es
  // otra cosa, y ahí ventas no pinta nada.
  const perfil = await exigirSesion()
  // Supervisión, Almacén y Requerimientos trabajan por código interno desde el
  // 2026-10-15: van a lo que reemplaza la OT antes de pedirles un permiso que la
  // base ya no les da (migración 20261016120000).
  if (trabajaPorCodigo(perfil)) redirect(reemplazoDeLaOrden(perfil))
  if (!puede(perfil, 'ordenes.listar')) redirect('/sin-permiso')
  const params = await searchParams

  // Las terminadas con el costo por cerrar, adonde lleva el pendiente: solo para
  // quien lo cierra, que es quien ve el costo. A otro, todas le saldrían sin
  // cierre (`ot_cierres_costo` pide `costos.ver`), así que el filtro no se aplica.
  const cierraCosto = cierraElCostoDeLaOt(perfil)
  const costoPorCerrar = cierraCosto && params.costo === FILTRO_COSTO_POR_CERRAR
  // Las que esperan su acta de conformidad, adonde llevan los pendientes de la
  // liberación y del acta: las terminadas y las que ya salieron de la planta sin
  // ella (entrega 2 del plan de áreas independientes). Solo para quien libera o
  // registra el acta, que es quien las atiende.
  const atiendeLaSalida = puede(perfil, ['tesoreria.liberar', 'ordenes.entregar'])
  const faltaElActa = atiendeLaSalida && params.acta === FILTRO_FALTA_EL_ACTA
  // A quien atiende la salida, la lista le marca además cuál de las entregadas
  // sigue sin acta: es la misma lectura que cuenta su menú, una por pedido. Con
  // el filtro puesto, si no se puede leer la lista falla, como siempre; sin él
  // es solo la marca, y la lista sale igual sin ella.
  const [porCerrar, lasQueEsperanElActa] = await Promise.all([
    costoPorCerrar ? ordenesConCostoPorCerrar() : Promise.resolve(undefined),
    !atiendeLaSalida
      ? Promise.resolve(undefined)
      : faltaElActa
        ? ordenesQueEsperanElActa()
        : ordenesQueEsperanElActa().catch((e: unknown) => {
            // La lista sale sin la marca «Sin acta», y queda anotado por qué.
            console.error('[ordenes] No se pudo leer cuáles esperan su acta:', e)
            return undefined
          }),
  ])
  const esperanElActa = faltaElActa ? lasQueEsperanElActa?.map((o) => o.id) : undefined
  // Si la lectura falló, la lista lo dice arriba: sin eso, la entregada sin
  // acta salía igual que las demás y nada decía que faltaba la marca.
  const sinLaMarcaDelActa = atiendeLaSalida && !faltaElActa && lasQueEsperanElActa === undefined
  const entregadasSinActa = new Set((lasQueEsperanElActa ?? []).filter((o) => o.estado === 'ENTREGADA').map((o) => o.id))
  // Los id van en la dirección de la consulta: con cientos, la lista fallaría.
  // Se listan las más recientes y el encabezado dice cuántas quedan fuera. Con
  // los dos filtros, las que están en las dos listas.
  const porSusIds = porCerrar && esperanElActa ? porCerrar.filter((id) => esperanElActa.includes(id)) : (porCerrar ?? esperanElActa)
  const filtros = {
    busqueda: texto(params.q),
    estado: comoEstado(params.estado),
    prioridad: comoPrioridad(params.prioridad),
    atrasadas: params.atrasadas === '1',
    ids: porSusIds?.slice(0, TOPE_COSTO_POR_CERRAR),
    pagina: paginaPedida(params.pagina),
  }

  // Una búsqueda de solo signos no filtra nada: no cuenta como filtro, o la
  // lista entera decía «3 órdenes con los filtros aplicados».
  const hayFiltros = Boolean(
    palabrasDeBusqueda(filtros.busqueda).length > 0 || filtros.estado || filtros.prioridad || filtros.atrasadas || costoPorCerrar || faltaElActa,
  )
  // Lo que falta completar (plan 8.1) lo ve quien carga las OT, arriba de la
  // lista y sin filtros: quien filtra está consultando, no atendiendo. Solo
  // `ordenes.crear`: quien solo corrige OT no ve las cotizaciones y la tarjeta
  // le diría que no falta ninguna.
  const verPendientes = puede(perfil, 'ordenes.crear') && !hayFiltros && filtros.pagina <= 1
  // El colaborador de Diseño ve arriba su trabajo reunido por OT (Plan 7,
  // entrega 7.2), en su propio `<Suspense>`: la lista no lo espera. Si no se
  // lee, la lista sigue y la tarjeta lo dice. Por su permiso propio, no por
  // `puede`: el administrador no anota actividades y vería una tarjeta vacía.
  const veSuTrabajo = perfil.permisos.includes('diseno.preparar_informe')
  // Sin `clientes.ver`, `ot_resumen` le da vacíos el cliente y la unidad, y
  // buscar «TRANSPORTES ANDINOS» decía «Ninguna orden coincide» con la OT a la
  // vista: busca en la base por su función (migración 20261207500000).
  const buscaComoDiseno = veSuTrabajo && !puede(perfil, 'clientes.ver') && palabrasDeBusqueda(filtros.busqueda).length > 0
  const hallados = buscaComoDiseno ? await ordenesQueBuscaDiseno(filtros.busqueda ?? '') : undefined
  // Si la búsqueda no se pudo hacer, la lista sale vacía y lo dice: con todas
  // las OT parecería que no filtró.
  const idsHallados = hallados === null ? [] : hallados
  const filtrosDeLaLista = idsHallados
    ? { ...filtros, busqueda: undefined, ids: filtros.ids ? filtros.ids.filter((id) => idsHallados.includes(id)) : idsHallados }
    : filtros
  const [{ ordenes: listadas, total, pagina, paginas }, pendientes] = await Promise.all([
    listarOrdenes(filtrosDeLaLista),
    verPendientes
      ? pendientesDeLasOt().catch((e: unknown) => {
          // No se esconde: la tarjeta dice que no se pudo leer.
          console.error(e)
          return null
        })
      : Promise.resolve(undefined),
  ])
  // El colaborador no tiene `clientes.ver`, pero anota en su informe «la
  // numeración y código interno, nombre de la unidad, cliente y fechas»
  // (observación de los colaboradores de Diseño, 2026-12-07): recibe solo la
  // razón social y el nombre de la unidad de las OT de la página. Si no se
  // pudo leer, la lista sigue y lo dice arriba.
  const sinLeer = listadas.filter(
    (o) =>
      o.id &&
      ((o.cliente_id && !o.cliente) || (o.unidad_id && !o.placa && !o.codigo_interno && !o.numero_chasis && !o.marca && !o.modelo)),
  )
  const datosDelInforme = veSuTrabajo && sinLeer.length > 0 ? await datosParaElInformeDeDiseno(sinLeer.map((o) => o.id as string)) : undefined
  const ordenes = datosDelInforme
    ? listadas.map((o) => {
        const d = o.id ? datosDelInforme.get(o.id) : undefined
        return d
          ? {
              ...o,
              cliente: o.cliente ?? d.cliente,
              placa: o.placa ?? d.placa,
              codigo_interno: o.codigo_interno ?? d.codigo_interno,
              numero_chasis: o.numero_chasis ?? d.numero_chasis,
              marca: o.marca ?? d.marca,
              modelo: o.modelo ?? d.modelo,
            }
          : o
      })
    : listadas
  const puedeCrear = puede(perfil, 'ordenes.crear')
  const puedeAbrirEnTaller = puede(perfil, 'ordenes.abrir_taller')

  // Cero con filtros puestos y cero de verdad no son lo mismo: al que busca le
  // importa saber si el vacío lo produjo su propio filtro.
  // Con solo el filtro del costo, el vacío es la buena noticia: no queda ninguno por cerrar.
  const sinOtrosFiltros = !(palabrasDeBusqueda(filtros.busqueda).length > 0 || filtros.estado || filtros.prioridad || filtros.atrasadas)
  const soloCosto = costoPorCerrar && !faltaElActa && sinOtrosFiltros
  // Lo mismo con el del acta: vacío, ninguna espera la suya.
  const soloActa = faltaElActa && !costoPorCerrar && sinOtrosFiltros
  const vacio = soloCosto
    ? 'Ninguna orden terminada con el costo por cerrar'
    : soloActa
      ? 'Ninguna orden espera su acta de conformidad'
      : hayFiltros
        ? 'Ninguna orden coincide con los filtros aplicados'
        : 'Ninguna orden registrada todavía'
  // Con el filtro del costo, cada orden lleva adonde se cierra: la tarjeta del
  // costo de su expediente. El Resumen no lo dice y el cierre queda en otra pestaña.
  // Con el del acta, a su pestaña «Entrega»: ahí está la liberación, y el acta se
  // registra desde su cabecera.
  const enlaceDeOrden = (id: string | null) =>
    costoPorCerrar ? `/ordenes/${id}/expediente#costo` : faltaElActa ? `/ordenes/${id}?vista=entrega` : `/ordenes/${id}`

  // Lo que cada orden muestra se calcula una vez: la misma fila sale como
  // tarjeta en el teléfono y como renglón de tabla en el monitor, y si cada una
  // lo resolviera por su lado terminarían diciendo cosas distintas.
  const filas = ordenes.map((orden) => {
    const atraso = orden.dias_atraso ?? 0
    // Los días que el taller tiene por delante, ya descontados los domingos y
    // los feriados: es el número con el que se programa.
    const habiles =
      orden.dias_habiles_restantes === null || orden.dias_habiles_restantes === undefined
        ? null
        : Number(orden.dias_habiles_restantes)
    // La unidad se nombra en un solo sitio. `unidad_id` distingue la orden que
    // no tiene unidad —esa sí es «sin unidad asignada»— de la que la tiene y
    // todavía no está matriculada.
    const unidad = orden.unidad_id
      ? {
          placa: orden.placa,
          codigo_interno: orden.codigo_interno,
          numero_chasis: orden.numero_chasis,
          marca: orden.marca,
          modelo: orden.modelo,
        }
      : null
    return {
      orden,
      estado: estadoDeOrden(orden.estado, orden.abierta_en_taller),
      // Entregada porque la unidad ya salió, y sin su acta de conformidad: la
      // excepción entre las entregadas, que si no se ve igual a las demás.
      sinActa: orden.estado === 'ENTREGADA' && entregadasSinActa.has(orden.id ?? ''),
      prioridad: definir(PRIORIDAD, orden.prioridad),
      atraso,
      habiles,
      unidad,
      bajoElAvance: deDondeSaleElAvance(orden, nombreDeUnidadOCodigo(unidad, orden.avance_del_codigo)),
      plazo:
        atraso > 0
          ? { texto: `${atraso} ${atraso === 1 ? 'día' : 'días'} de calendario de atraso`, clase: 'font-medium text-peligro' }
          : habiles === null
            ? null
            : {
                texto:
                  habiles === 0
                    ? 'se entrega hoy'
                    : // Terminada, el taller ya acabó: los días que quedan son para entregarla.
                      `${habiles === 1 ? 'falta' : 'faltan'} ${habiles} ${habiles === 1 ? 'día hábil' : 'días hábiles'} ${orden.estado === 'TERMINADA' ? 'para entregarla' : 'de taller'}`,
                clase: habiles <= 3 ? 'font-medium text-aviso' : 'text-texto-suave',
              },
    }
  })
  // La OT que llega de una cotización no lleva responsable: con todas así, la
  // columna eran 24 rayas y el cliente, a su lado, salía cortado. Y con alguno,
  // hasta 1700 px la tabla se salía de costado: hasta ahí va junto a la unidad.
  const conResponsable = filas.some(({ orden }) => orden.responsable)

  return (
    <>
      <EncabezadoPagina
        titulo="Órdenes de trabajo"
        descripcion={
          (total === 0
            ? vacio
            : `${total.toLocaleString('es-PE')} ${total === 1 ? 'orden' : 'órdenes'}${hayFiltros ? ' con los filtros aplicados' : ''}`) +
          (porSusIds && porSusIds.length > TOPE_COSTO_POR_CERRAR
            ? `. Se buscan solo las ${TOPE_COSTO_POR_CERRAR} más recientes de las ${porSusIds.length.toLocaleString('es-PE')} ${costoPorCerrar && faltaElActa ? 'con el costo por cerrar que esperan su acta' : costoPorCerrar ? 'con el costo por cerrar' : 'que esperan su acta'}.`
            : '') +
          (hallados && hallados.length >= TOPE_BUSQUEDA_DE_DISENO
            ? `. La búsqueda trae solo las ${TOPE_BUSQUEDA_DE_DISENO} últimas que ingresaron: escribe algo más para encontrar una anterior.`
            : '') +
          // Los avisos de tope terminan en punto; sin ellos, la cuenta no.
          (sinLaMarcaDelActa
            ? `${(porSusIds && porSusIds.length > TOPE_COSTO_POR_CERRAR) || (hallados && hallados.length >= TOPE_BUSQUEDA_DE_DISENO) ? ' ' : '. '}No se pudo leer cuáles entregadas no tienen su acta: esta vez la lista no las marca «Sin acta»; vuelve a cargarla.`
            : '')
        }
        acciones={
          (puedeCrear || puedeAbrirEnTaller) && (
            <>
              {/* La OT de una unidad la carga Administración con su código
                  interno, sobre la cotización que Gerencia aprobó (migración
                  20261027200000): aquí ya no se emite. Queda la orden suelta —reparación,
                  garantía—, que nace en borrador y la aprueba Gerencia. */}
              {puedeCrear && (
                <EnlaceBoton href="/ordenes/nueva" variante="contorno">
                  Orden sin cotización
                </EnlaceBoton>
              )}
              {/* La del taller queda por revisar y la aprueba el jefe de
                  producción; la de la oficina, Gerencia. Son dos puertas. */}
              {puedeAbrirEnTaller && (
                <EnlaceBoton href="/avance/abrir-orden" variante={puedeCrear ? 'secundario' : 'primario'}>
                  <Plus aria-hidden className="size-4" />
                  Abrir OT por revisar
                </EnlaceBoton>
              )}
            </>
          )
        }
      />

      {pendientes !== undefined && <PendientesDeLasOt pendientes={pendientes} corrige={puede(perfil, 'ordenes.editar')} />}

      {veSuTrabajo && (
        <div className="mb-5">
          <Suspense fallback={<TrabajoPorOtCargando />}>
            <TrabajoPorOtDeLaCuenta />
          </Suspense>
        </div>
      )}

      <FiltrosOrdenes costoPorCerrar={cierraCosto} faltaElActa={atiendeLaSalida} />

      {/* El reporte de las OT por periodo, con el filtro de estado y la búsqueda
          de la lista (pedido 7 de Administración). El colaborador de Diseño, que
          solo ve la OT en papel, no lo baja. */}
      {!soloVeLaOrdenEnPapel(perfil) && (
        <div className="mt-4">
          <ReportePorPeriodo
            ruta="/ordenes/reporte"
            hoy={hoyLima()}
            que="las órdenes de trabajo registradas"
            filtros={{
              ...(filtros.estado ? { estado: filtros.estado } : {}),
              ...(filtros.prioridad ? { prioridad: filtros.prioridad } : {}),
              ...(filtros.atrasadas ? { atrasadas: '1' } : {}),
              ...(palabrasDeBusqueda(filtros.busqueda).length > 0 && filtros.busqueda ? { q: filtros.busqueda } : {}),
            }}
            detalle={[
              filtros.estado ? `con el estado «${filtros.estado === 'ABIERTAS' ? 'En taller' : definir(ESTADO_OT, filtros.estado).etiqueta}»` : 'sin las anuladas',
              filtros.prioridad ? `la prioridad «${definir(PRIORIDAD, filtros.prioridad).etiqueta}»` : null,
              filtros.atrasadas ? 'solo las que van con atraso' : null,
              // Ese filtro es de la lista: el reporte no lo toma, y lo dice.
              costoPorCerrar ? 'sin el filtro «costo por cerrar», que es solo de la lista' : null,
              faltaElActa ? 'sin el filtro «falta el acta», que es solo de la lista' : null,
              palabrasDeBusqueda(filtros.busqueda).length > 0 && filtros.busqueda ? `la búsqueda «${filtros.busqueda}»` : null,
            ].filter(Boolean).join(' y ')}
          />
        </div>
      )}

      {hallados === null && (
        <p role="alert" className="mt-4 text-sm text-peligro">
          No se pudo buscar en las órdenes. Vuelve a intentarlo en un momento.
        </p>
      )}
      {datosDelInforme === null && (
        <p role="alert" className="mt-4 text-sm text-peligro">
          No se pudo leer el cliente y la unidad de las órdenes. Vuelve a cargar la página.
        </p>
      )}

      {/* En el teléfono, una tarjeta por orden que se toca entera: la tabla no
          cabía y solo se leía el número y medio cliente. Hasta 768 px: entre 640
          y 767 la tabla tampoco cabía y se deslizaba de costado. */}
      {filas.length > 0 && (
        <ul className="mt-4 space-y-3 md:hidden">
          {filas.map(({ orden, estado, sinActa, prioridad, unidad, bajoElAvance, plazo }) => (
            <li key={orden.id}>
              <Link
                href={enlaceDeOrden(orden.id)}
                className="block rounded-[var(--radius-base)] border border-borde bg-superficie p-4 shadow-[var(--sombra)] active:bg-superficie-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-acento">{orden.numero}</span>
                  <span className="flex items-center gap-2">
                    <span className="flex items-center gap-1 text-xs text-texto-suave">
                      <Punto tono={prioridad.tono} />
                      {prioridad.etiqueta}
                    </span>
                    <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                    {sinActa && <Insignia tono="aviso" data-sin-acta>Sin acta</Insignia>}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-texto">
                  {orden.cliente ??
                    (orden.cliente_id === null ? <span className="text-aviso">Sin cliente todavía</span> : null)}
                </p>
                <p className="text-xs text-texto-suave">
                  <span className={nombreVaTenue(unidad, orden.avance_del_codigo) ? 'text-texto-tenue' : undefined}>{nombreDeUnidadOCodigo(unidad, orden.avance_del_codigo)}</span>
                  {orden.tipo_carroceria ? ` · ${orden.tipo_carroceria}` : ''}
                </p>
                {veSuTrabajo && <p className="text-xs text-texto-suave">Ingresó el {fecha(orden.fecha_registro)}</p>}
                {/* Entre 640 y 767 px antes se veía la tabla, con el trabajo y el
                    responsable: la ficha los lleva en ese ancho para no perderlos. */}
                <p className="mt-1 hidden text-xs text-texto-suave sm:block" data-trabajo-en-ficha>
                  {orden.descripcion && <span className="text-texto">{orden.descripcion} · </span>}
                  {definir(TIPO_TRABAJO, orden.tipo_trabajo).etiqueta}
                  {orden.responsable && ` · ${orden.responsable}`}
                </p>
                <div className="mt-3 flex items-end justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <Progreso valor={orden.avance_porcentaje} mostrarValor alto="sm" />
                    {/* Sin la cabecera de la tabla, el código suelto no decía qué es. */}
                    {bajoElAvance && <p className="mt-1 text-xs break-words text-texto-suave">{orden.avance_del_codigo && 'Código '}{bajoElAvance}</p>}
                  </div>
                  {/* Ancho fijo: si la columna medía lo que su texto, cada
                      tarjeta tenía la barra de avance de otro largo. */}
                  <div className="w-32 shrink-0 text-right">
                    <p className="text-sm text-texto">{fecha(orden.fecha_entrega_comprometida)}</p>
                    {plazo && <p className={`text-xs ${plazo.clase}`}>{plazo.texto}</p>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Tarjeta className={filas.length > 0 ? 'mt-4 hidden overflow-hidden md:block' : 'mt-4 overflow-hidden'}>
        {/* Sin órdenes no hay tabla: con su cabecera, el aviso se centraba en el
            ancho de las columnas y en el teléfono salía cortado. */}
        {ordenes.length === 0 ? (
          <SinDatos
            enTabla={false}
            titulo={soloCosto ? 'No queda ninguna por cerrar' : soloActa ? 'Ninguna espera su acta' : hayFiltros ? 'Ninguna orden con estos filtros' : 'Aún no hay órdenes de trabajo'}
            descripcion={
              soloCosto
                ? 'Las terminadas que se costean por su código interno se cierran en Códigos internos, no aquí.'
                : soloActa
                  ? 'No hay ninguna orden terminada, ni ya salida de la planta, sin su acta de conformidad.'
                  : hayFiltros
                    ? 'Con los filtros puestos no aparece ninguna. Prueba con otro estado, otra prioridad, o quita la búsqueda.'
                    : 'La OT llega cuando Gerencia aprueba la cotización con su código interno.'
            }
            accion={
              hayFiltros && (
                <EnlaceBoton href="/ordenes" variante="secundario" tamano="sm">
                  Quitar los filtros
                </EnlaceBoton>
              )
            }
          />
        ) : (
          <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Orden</TH>
              <TH>Cliente / unidad</TH>
              {/* «Trabajo» espera a 1400 px y «Responsable», a 1700: a 1024 la
                  tabla se salía 348 px de su tarjeta, a 1280 todavía 114 y a 1366
                  (la laptop de siempre) 28, con el responsable fuera de la vista.
                  Hasta ahí van bajo el cliente. */}
              <TH className="hidden min-[1400px]:table-cell">Trabajo</TH>
              <TH>Estado</TH>
              <TH className="w-36 min-[1400px]:w-40">Avance</TH>
              <TH>Entrega</TH>
              {conResponsable && <TH className="hidden min-[1700px]:table-cell">Responsable</TH>}
            </tr>
          </TablaCabecera>
          <tbody>
            {filas.map(({ orden, estado, sinActa, prioridad, unidad, bajoElAvance, plazo }) => {
                return (
                  <TR key={orden.id}>
                    <TD className="whitespace-nowrap">
                      {/* Blanco de dedo —y de guante— en el teléfono; en el
                          monitor vuelve a ser una línea de texto y nada más. */}
                      <Link
                        href={enlaceDeOrden(orden.id)}
                        className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0"
                      >
                        {orden.numero}
                      </Link>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-texto-suave">
                        <Punto tono={prioridad.tono} />
                        {prioridad.etiqueta}
                      </p>
                      {/* El orden de la lista es el de ingreso: quien anota su
                          informe ve cuándo entró cada OT. */}
                      {veSuTrabajo && <p className="mt-0.5 text-xs text-texto-suave">Ingresó el {fecha(orden.fecha_registro)}</p>}
                    </TD>

                    <TD>
                      {/* Sin `cliente_id` es de verdad sin cliente: la abrió el
                          taller (100). Con él y sin nombre, es que quien mira
                          no tiene clientes.ver, y ahí no se dice nada. */}
                      <p
                        className={cn(
                          'max-w-44 text-texto xl:max-w-64 min-[100rem]:max-w-72',
                          // Quien lo copia a su informe lo lee entero, en los renglones que haga falta.
                          !veSuTrabajo && 'line-clamp-2 min-[1400px]:block min-[1400px]:truncate',
                        )}
                        title={orden.cliente ?? undefined}
                      >
                        {orden.cliente ?? (orden.cliente_id === null ? (
                          <span className="text-aviso">Sin cliente todavía</span>
                        ) : null)}
                      </p>
                      <p className="text-xs text-texto-suave">
                        {/* Sin placa el nombre lo pone el código de fábrica o
                            el chasis: va más tenue para que nadie lo lea de
                            lejos como si fuera una matrícula. */}
                        <span className={nombreVaTenue(unidad, orden.avance_del_codigo) ? 'text-texto-tenue' : undefined}>
                          {nombreDeUnidadOCodigo(unidad, orden.avance_del_codigo)}
                        </span>
                        {/* El responsable no tiene columna propia hasta 1700 px:
                            viaja aquí, pegado a la unidad. */}
                        {orden.responsable && (
                          <span className="min-[1700px]:hidden"> · {orden.responsable}</span>
                        )}
                      </p>
                      {/* Lo mismo que la columna «Trabajo», hasta que cabe. */}
                      <p className="max-w-44 truncate xl:max-w-64 text-xs text-texto-suave min-[1400px]:hidden" title={orden.descripcion ?? undefined} data-trabajo-en-fila>
                        {orden.descripcion}
                      </p>
                      <p className="max-w-44 truncate xl:max-w-64 text-xs text-texto-suave min-[1400px]:hidden">
                        {definir(TIPO_TRABAJO, orden.tipo_trabajo).etiqueta}
                        {orden.tipo_carroceria ? ` · ${orden.tipo_carroceria}` : ''}
                      </p>
                    </TD>

                    <TD className="hidden min-[1400px]:table-cell">
                      <p className="max-w-64 truncate min-[1600px]:max-w-96" title={orden.descripcion ?? undefined}>{orden.descripcion}</p>
                      <p className="text-xs text-texto-suave">
                        {definir(TIPO_TRABAJO, orden.tipo_trabajo).etiqueta}
                        {orden.tipo_carroceria ? ` · ${orden.tipo_carroceria}` : ''}
                      </p>
                    </TD>

                    {/* «Sin acta» va debajo del estado, no al lado: al lado ensanchaba
                        la columna y la tabla se salía de costado en el monitor. */}
                    <TD>
                      <span className="flex flex-col items-start gap-1">
                        <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                        {sinActa && <Insignia tono="aviso" data-sin-acta>Sin acta</Insignia>}
                      </span>
                    </TD>

                    <TD>
                      <Progreso valor={orden.avance_porcentaje} mostrarValor alto="sm" />
                      {bajoElAvance && <p className="mt-1 text-xs text-texto-suave">{bajoElAvance}</p>}
                    </TD>

                    <TD className="whitespace-nowrap">
                      {fecha(orden.fecha_entrega_comprometida)}
                      {/* A 12 px, «faltan 22 días hábiles de taller» en un renglón ensanchaba la
                          columna y la tabla se deslizaba 6 px en un monitor de 1440: parte en dos. */}
                      {plazo && <p className={`max-w-28 text-xs whitespace-normal min-[1400px]:max-w-36 ${plazo.clase}`}>{plazo.texto}</p>}
                    </TD>

                    {conResponsable && (
                      <TD className="hidden whitespace-nowrap text-texto-suave min-[1700px]:table-cell">{orden.responsable ?? '—'}</TD>
                    )}
                  </TR>
                )
              })}
          </tbody>
          </Tabla>
        )}
      </Tarjeta>

      <Paginacion
        ruta="/ordenes"
        pagina={pagina}
        paginas={paginas}
        total={total}
        porPagina={ORDENES_POR_PAGINA}
        params={params}
      />
    </>
  )
}
