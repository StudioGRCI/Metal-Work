import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { reemplazoDeLaOrden, seccionesDeOrden, soloVeLaOrdenEnPapel, trabajaPorCodigo } from '@/lib/dominio/acceso-orden'
import type { Metadata } from 'next'

import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { Pliegue, SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { fichaTecnicaDeLaOt, otEmitidaEnSistema, porQueYaNoSeCorrige, versionesDeLosPdf } from '@/lib/datos/crear-ot'
import { enlaceDelCodigoPara, tallerDelCodigoPara } from '@/lib/dominio/enlace-del-codigo'
import { ESTADO_ETAPA, TIPO_TRABAJO, definir } from '@/lib/dominio/estados'
import { fecha, fechaHora, hoyLima, numero as fmtNumero, puesto, porcentaje } from '@/lib/format'
import { nombreDeUnidad } from '@/lib/dominio/unidades'
import { programaDeEtapa } from '@/lib/dominio/programa-etapa'
import {
  actividadParaConvertirEtapas,
  avanceDeOrdenes,
  clientesParaElegir,
  areasParaEtapas,
  estadoDeSalida,
  fechasClaveDeOrden,
  listarEtapas,
  obtenerOrden,
  responsablesDeOrden,
  timelineDeOrden,
} from '@/lib/datos/ordenes'
import { actividadesDeOrden, areasDelTaller, despachosParaReporte } from '@/lib/datos/actividades'
import { adjuntosDeOrden, fichaCompletaEnOtraOrden, ordenTienePdf } from '@/lib/datos/adjuntos'
import { loQueFaltaDeLaFicha } from '@/lib/dominio/ficha-tecnica'
import { cotizacionAprobadaDeLaOt, cotizacionPdfDeOrden } from '@/lib/datos/cotizaciones-pdf'
import { comoAvanzaLaOt } from '@/lib/datos/estado-de-la-ot'
import { quienRegistraElActa, soloCambiaDeEstadoHoy } from '@/lib/dominio/estado-de-la-ot'
import { recorridoDeCotizaciones } from '@/lib/datos/recorrido'
import { tramitesDeLaOrden } from '@/lib/datos/tramites'
import { describirRecorridoDeLaCotizacion, recorridoDeLaUnidad } from '@/lib/dominio/recorrido'
import { Recorrido } from '@/components/ui/recorrido'
import { materialesParaPantalla } from '@/lib/datos/materiales-orden'
import { controlesYSolicitudesDeOrden, costoDeOrdenes, mermaDeOrden } from '@/lib/datos/costos-ot'
import { CODIGO_SIN_AVANCE, codigoDeCosteoDeLaOt, enlaceCodigo } from '@/lib/dominio/codigos-internos'
import {
  accesoriosDeOrden,
  personalDelTaller,
  repuestosDeOrden,
  verificacionesDeOrden,
} from '@/lib/datos/ficha-ot'
import { observacionesDeOrden } from '@/lib/datos/observaciones'
import { pendientesDeOrden } from '@/lib/datos/pendientes-ot'
import { terminoDelCodigoDeLaOt } from '@/lib/datos/tiempos-entrega'
import { ultimoIngresoDeLaOt } from '@/lib/datos/vehiculos'
import {
  areasDeSuMano,
  areasParaArmar,
  exigirSesion,
  puede,
  puedeCorregirReporte,
  puedeEliminarReporte,
  puedeResolverObservacion,
} from '@/lib/sesion'

import { CabeceraDeOrden, ESTADOS_CERRADOS, veCotizacionEnOt } from './cabecera-orden'
import { ArchivosDeOrden, type AdjuntoEnPantalla } from './archivos-de-orden'
import { OcDelCliente } from './oc-del-cliente'
import { FichaPorSecciones } from '@/components/documentos/ficha-por-secciones'
import { CotizacionAprobada } from './cotizacion-aprobada'
import { VisorDeDocumentos } from '@/components/ui/visor-de-documentos'
import { documentosParaElVisor } from './documentos-del-visor'
import { ClientePuesto, PonerCliente } from './poner-cliente'
import { CambiarCliente } from './cambiar-cliente'
import { EditarOrden } from './editar-orden'
import { EditarResumenAdministracion } from './editar-resumen-administracion'
import { cotizacionesParaCambio, otsParaIntercambio, trabaDelCambioDeCliente, trabaDelCambioDeCodigo } from '@/lib/datos/edicion-ot'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { AvanceDeOrden } from '@/components/avance/avance-de-orden'

import { Bitacora } from './bitacora'
import { Observaciones } from './observaciones'
import { ActividadesDeOrden } from './actividades'
import { MaterialesDeOrden } from './materiales'
import { AtencionMaterialesDeOrden } from './atencion-materiales'
import { MermaDeOrden } from './merma'
import { CostosYControles, ControlDeSalida, type CostoDelCodigoEnOt } from './costos-y-controles'
import { EnSuCodigo, EtapasPorSuCodigo } from './en-su-codigo'
import { TareasSoloDeLaOt } from './tareas-solo-de-la-ot'
import { Etapas } from './etapas'
import { FichaTaller } from './ficha-taller'
import { VistaEtapas } from '../../codigos-internos/detalle/vistas-diseno'
import { FechasClave, SalidaDeUnidad, TramitesDeLaOt } from './salida-y-plazos'
import { queMeToca } from './te-toca'
import { esUuid } from '@/lib/utils'

export async function generateMetadata({ params }: PageProps<'/ordenes/[id]'>): Promise<Metadata> {
  const { id } = await params
  if (!esUuid(id)) notFound()
  const orden = await obtenerOrden(id)
  return { title: orden ? `Orden ${orden.numero}` : 'Orden no encontrada' }
}

const VISTAS = [
  'resumen',
  'cotizacion',
  'documentos',
  'ficha',
  'etapas',
  'materiales',
  'costos',
  'entrega',
  'actividades',
  'avance',
  'bitacora',
] as const
type Vista = (typeof VISTAS)[number]

export default async function PaginaOrden({ params, searchParams }: PageProps<'/ordenes/[id]'>) {
  const perfil = await exigirSesion()
  // Supervisión general, Almacén y Requerimientos no abren la OT (2026-10-15): un
  // aviso o un enlace viejo los lleva a lo que la reemplaza para su puesto. Va
  // antes del permiso, que la base ya no les da (migración 20261016120000). La
  // Supervisión de área sí la consulta desde el 2026-12-02 (migración
  // 20261202100000): `seccionesDeOrden` le da solo Resumen, Expediente y Planos,
  // y la Cotización aprobada sin lo comercial desde la 20261222100000.
  if (trabajaPorCodigo(perfil)) redirect(reemplazoDeLaOrden(perfil))
  if (!puede(perfil, 'ordenes.ver')) redirect('/sin-permiso')
  const { id } = await params
  if (!esUuid(id)) notFound()
  const query = await searchParams
  if (query.vista === 'cumplimiento') redirect(`/ordenes/${id}/planos`)

  const puedeVerCotizacionEnOt = veCotizacionEnOt(perfil)
  const [orden, comoAvanza, cotizacionPdf, pendientes, terminoDelCodigo, ocsDelCliente] = await Promise.all([
    obtenerOrden(id),
    // Las reglas entre áreas de la OT y si ya tiene su acta: la cabecera dice
    // con ellas por qué está en su estado y qué la hace avanzar.
    comoAvanzaLaOt(id),
    puedeVerCotizacionEnOt
      ? cotizacionPdfDeOrden(id)
      : Promise.resolve(null),
    // Lo pendiente se cuenta en todas las pestañas: es lo que las numera.
    pendientesDeOrden(id),
    // Cuándo termina su código, contra la entrega de la OT (migración 20261204900000).
    // Va en la franja de avance, que el colaborador de Diseño no ve.
    soloVeLaOrdenEnPapel(perfil) ? Promise.resolve(null) : terminoDelCodigoDeLaOt(id),
    // La OC del cliente, a quien ve lo comercial (pedido 4 de Administración): la
    // cabecera la nombra en todas las pestañas. A la planta la base no se la da.
    puedeVerCotizacionEnOt ? adjuntosDeOrden(id, 'OC_CLIENTE') : Promise.resolve(null),
  ])
  if (!orden) notFound()
  // Entregada porque se registró la salida del vehículo, y todavía sin su
  // acta: se ofrece registrarla, y hasta tenerla no se factura.
  const entregadaSinActa = orden.estado === 'ENTREGADA' && comoAvanza.tieneActa === false
  // Las pestañas dependen de la orden: la de una cotización lleva su ficha y
  // sus etapas por el código interno (`seccionesDeOrden`).
  const secciones = seccionesDeOrden(perfil, orden)
  // Sin pestaña pedida se abre el resumen, o la primera que la persona ve.
  const vista: Vista = VISTAS.includes(query.vista as Vista)
    ? (query.vista as Vista)
    : secciones.includes('resumen') ? 'resumen' : ((secciones[0] ?? 'resumen') as Vista)
  // La Supervisión de área solo consulta sus pestañas (cuatro con la cotización aprobada): un aviso viejo que la lleva a otra
  // (la hoja de su área, `?vista=actividades`) abre el resumen en vez de «Sin permiso».
  // El colaborador de Diseño, igual: un aviso viejo a Planos o Materiales abre la orden en papel.
  const soloLaOrden = soloVeLaOrdenEnPapel(perfil)
  if (!secciones.includes(vista)) redirect((perfil.rol.codigo === 'SUPERVISOR' || soloLaOrden) && secciones.length > 0 ? `/ordenes/${id}` : '/sin-permiso')
  if (orden.plan_etapas_manual && vista === 'avance') redirect(`/ordenes/${id}?vista=actividades`)
  // La ficha técnica de la OT emitida en el sistema (plan de las OT en el
  // sistema, entrega 1): lo que el taller fabrica, sin precios. Sale ya, junto
  // con lo demás; la que se subió en PDF no la tiene y la tarjeta no sale. Si
  // no se pudo leer se dice: callada, la planta creía que no había ficha.
  const fichaPedida =
    (vista === 'resumen' || vista === 'cotizacion') && !soloLaOrden
      ? fichaTecnicaDeLaOt(id).catch(() => 'no-se-pudo-leer' as const)
      : Promise.resolve(null)
  // La cotización aprobada de la OT (entrega 2): todo el que ve la OT, sin lo
  // comercial si no le toca; eso lo decide la base.
  const cotizacionAprobadaPedida =
    vista === 'cotizacion'
      ? cotizacionAprobadaDeLaOt(id).catch((e: unknown) => {
          console.error('OT: no se pudo leer la cotización aprobada.', e)
          return 'no-se-pudo-leer' as const
        })
      : Promise.resolve(null)

  // Por qué la hoja de Diseño no acepta planos: en borrador falta quien la
  // apruebe; cerrada, ya no hay qué repartir.
  const motivoInactiva =
    orden.estado === 'BORRADOR'
      ? orden.abierta_en_taller
        ? 'Falta que Administración revise la orden'
        : 'Falta que Gerencia apruebe la orden'
      : ESTADOS_CERRADOS.includes(orden.estado)
        ? 'La orden ya se cerró'
        : null


  // Cada pestaña carga solo lo suyo: la bitácora de una OT larga puede tener
  // cientos de eventos y no tiene sentido traerlos para ver el resumen.
  const verFicha = vista === 'ficha'
  // La salida importa cuando la orden se acerca a la puerta.
  const verSalida = vista === 'entrega'
  // El acta mal registrada la anula quien la registra, mientras la OT no esté
  // facturada (migración 20270120100000).
  const puedeAnularElActa = !['FACTURADA', 'ANULADA'].includes(orden.estado) && puede(perfil, 'ordenes.entregar')

  const [etapas, timeline, accesorios, repuestos, verificaciones, personal] =
    await Promise.all([
      vista === 'etapas' || (vista === 'resumen' && !soloLaOrden) || vista === 'actividades' ? listarEtapas(id) : Promise.resolve([]),
      vista === 'bitacora' ? timelineDeOrden(id) : Promise.resolve([]),
      verFicha || vista === 'cotizacion' ? accesoriosDeOrden(id) : Promise.resolve([]),
      verFicha ? repuestosDeOrden(id) : Promise.resolve([]),
      verFicha ? verificacionesDeOrden(id) : Promise.resolve([]),
      verFicha ? personalDelTaller() : Promise.resolve([]),
    ])
  const toca = queMeToca(perfil, pendientes, orden, etapas.length)
  const [areasEtapas, actividadesPorVincular] = await Promise.all([
    vista === 'etapas' ? areasParaEtapas() : Promise.resolve([]),
    vista === 'etapas' && !orden.plan_etapas_manual && orden.id === '78c95158-bddc-4398-b7b5-afa45cd0d8d0'
      && puede(perfil, 'diseno.planos') ? actividadParaConvertirEtapas(id) : Promise.resolve([]),
  ])

  // El recorrido de la OT desde su cotización (plan 8.1): lo lee quien ya ve esa
  // cotización (`recorrido_de_cotizaciones` lo vuelve a mirar). Sin él, la
  // tarjeta lo dice en su lugar (`null`); sin cotización, no hay tarjeta. De la
  // cotización de varias unidades, lo de toda la cotización y lo de la unidad
  // de esta OT, sin las otras (migración 20261126998900).
  const cotizacionDelRecorrido =
    vista === 'resumen' &&
    orden.cotizacion_pdf_id &&
    puede(perfil, ['cotizaciones.ver_pdf_comercial', 'cotizaciones.ver_aprobadas', 'tesoreria.ver_documentos'])
      ? { id: orden.cotizacion_pdf_id, numero: cotizacionPdf?.numero ?? null }
      : null
  const [salida, fechasClave, tramitesDeLaOt, recorridoDeLaCotizacion, cambioDeCliente] = await Promise.all([
    verSalida ? estadoDeSalida(id, { anulaElActa: puedeAnularElActa }) : Promise.resolve(null),
    vista === 'resumen' && !soloLaOrden && !orden.plan_etapas_manual ? fechasClaveDeOrden(id) : Promise.resolve(null),
    // Los trámites que abrió al terminar (entrega 4 del Tramitador), en todas
    // las OT: las nuevas no tienen «Fechas clave» y van en su propia tarjeta.
    // Si no se leen, la OT sale igual y lo dice (`null`), en vez de callarlo.
    vista === 'resumen' && !soloLaOrden
      ? tramitesDeLaOrden(id).catch((e: unknown) => {
          console.error('OT: no se pudieron leer sus trámites.', e)
          return null
        })
      : Promise.resolve([]),
    cotizacionDelRecorrido
      ? recorridoDeCotizaciones([cotizacionDelRecorrido.id])
          .then((r) => recorridoDeLaUnidad(describirRecorridoDeLaCotizacion(r.get(cotizacionDelRecorrido.id) ?? []), orden.numero_de_unidad ?? 1))
          .catch((e: unknown) => {
            console.error('OT: no se pudo leer el recorrido de su cotización.', e)
            return null
          })
      : Promise.resolve(undefined),
    // El último cambio de cliente, para su franja en la cabecera (entrega 3).
    ultimoCambioDeCliente({ orden: id }),
  ])

  // La orden del taller sin cliente (100): la oficina, que ve los clientes y
  // hace órdenes, se lo pone desde el resumen.
  const clientesParaPoner =
    vista === 'resumen' &&
    orden.cliente_id === null &&
    !['ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado) &&
    puede(perfil, 'ordenes.editar') &&
    puede(perfil, 'clientes.ver')
      ? await clientesParaElegir()
      : null

  const puedeEditarDatos = vista === 'resumen' && puede(perfil, 'ordenes.editar')
    && !['ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)
  // El código interno que ya lleva trabajo no se corrige: «Editar OT» lo dice al
  // abrirse. También a la unidad sin código: con otra OT, tampoco se le pone.
  // Se pide aquí y se espera abajo, junto con lo de «Cambiar de cliente».
  const pideTrabaDelCodigo = puedeEditarDatos && orden.unidad ? trabaDelCambioDeCodigo(orden.id) : Promise.resolve(null)
  // «Cambiar de cliente»: Administración, con los dos permisos que exige la base.
  // Solo la OT de una carrocería: la de reparación no tiene unidad que pasar a otra venta.
  const carroceriaDeLaOt = orden.tipo_carroceria?.id ?? null
  const cambiaCliente = puedeEditarDatos && puede(perfil, 'cotizaciones.ver_pdf_comercial')
    && orden.cliente_id !== null && carroceriaDeLaOt !== null
  // Lo que la base rechazaría al enviar (liberación, entrega, factura, otra OT viva) se dice al abrir.
  const [ventasParaCambio, trabaDelCambio, otsParaElIntercambio, avanceParaElIntercambio]: [
    Awaited<ReturnType<typeof cotizacionesParaCambio>>,
    Awaited<ReturnType<typeof trabaDelCambioDeCliente>>,
    Awaited<ReturnType<typeof otsParaIntercambio>>,
    number | null,
  ] = cambiaCliente
    ? await Promise.all([
        cotizacionesParaCambio(orden.cliente_id, carroceriaDeLaOt),
        trabaDelCambioDeCliente(orden.id),
        // El intercambio da la venta de esta OT a la otra: sin venta, no hay intercambio.
        orden.cotizacion_pdf_id ? otsParaIntercambio(orden.id) : Promise.resolve([]),
        // El avance de esta OT, para compararlo con el de la que se elige. Si no se
        // lee, la ventana no lo dice: no traba el cambio.
        orden.cotizacion_pdf_id
          ? avanceDeOrdenes([orden.id]).then((m) => m.get(orden.id)?.avance ?? null, () => null)
          : Promise.resolve(null),
      ])
    : [[], null, [], null]
  const trabaDelCodigo = await pideTrabaDelCodigo
  const responsablesDisponibles = vista === 'resumen' && perfil.rol.codigo === 'ADMINISTRACION'
    && puedeEditarDatos ? await responsablesDeOrden(orden.responsable_id) : []

  // La lista de Diseño y su catálogo.
  const listaMateriales =
    vista === 'materiales'
      ? await materialesParaPantalla(id, puede(perfil, 'requerimientos.ver'))
      : null
  // La merma la fija Diseño (`diseno.merma`) y la leen Diseño y Costos: los
  // mismos permisos que acepta la política `ver_ot_mermas`.
  const verMerma = vista === 'materiales' && puede(perfil, ['diseno.merma', 'diseno.planos', 'costos.ver'])
  const merma = verMerma ? await mermaDeOrden(id) : null
  const puedeVerControlEntrega = puede(perfil, 'costos.controlar_ot') || puede(perfil, 'costos.ver') || puede(perfil, 'costos.solicitar_pago')
  // Con código interno, la pestaña Costos muestra arriba el costo del código,
  // que es el de la unidad: lo de la OT es solo una parte. El mantenimiento y la
  // garantía, el de su OT («OT 2921-2026»). Las dos lecturas van a la vez.
  const codigoDeLaUnidad =
    codigoDeCosteoDeLaOt(orden, (orden.unidad as unknown as { codigo_interno: string | null } | null)?.codigo_interno) || null
  const conCodigo = codigoDeLaUnidad !== null && codigoDeLaUnidad !== CODIGO_SIN_AVANCE
  // La ficha de ingreso y salida va en el ingreso del vehículo: a quien ve los
  // vehículos, la pestaña Entrega le da el de esta OT si aquí no hay ficha.
  const veVehiculos = puede(perfil, ['vehiculos.ver', 'vehiculos.registrar'])
  const [datosCostos, costoDelCodigo, ingresoDelVehiculo] = await Promise.all([
    vista === 'costos' || (vista === 'entrega' && puedeVerControlEntrega)
      ? controlesYSolicitudesDeOrden(id, puede(perfil, 'costos.ver')) : null,
    vista === 'costos' && puede(perfil, 'costos.ver') && conCodigo && codigoDeLaUnidad
      ? costoDeOrdenes([{ id, codigo_interno: codigoDeLaUnidad }]).then((m) => m.get(id) ?? null) : undefined,
    vista === 'entrega' && puedeVerControlEntrega && veVehiculos ? ultimoIngresoDeLaOt(id) : 'no-lo-ve' as const,
  ])
  const areaPropiaMaterial =
    vista === 'materiales' && perfil.area_id && !puede(perfil, 'diseno.planos')
      ? ((await areasDelTaller()).find((a) => a.id === perfil.area_id)?.codigo ?? null)
      : null

  // La hoja de avance de cada area, con sus actividades y el diario.
  const hojaAreas =
    vista === 'actividades'
      ? await Promise.all([actividadesDeOrden(id), areasDelTaller()])
      : null
  const proponeMaterial = puede(perfil, 'requerimientos.crear') && !puede(perfil, 'diseno.planos') && ['MTZ', 'PRD', 'ACB'].includes(areaPropiaMaterial ?? '')
  // Diseño las arma todas (106); el jefe y el supervisor, las de su mano.
  const areasArmables = hojaAreas ? areasParaArmar(perfil, hojaAreas[1]) : []
  // Y las que ve: las que arma más las de su mano. Sin estas, el operario —que
  // reporta pero no arma— se quedaba sin su hoja y sin «Reportar día». Quien
  // revisa los reportes los ve todos: es lo que dice `puede_ver_hoja_de_area`.
  const areasVisibles = hojaAreas
    ? puede(perfil, ['supervision.general', 'produccion.aprobar_reportes']) ? hojaAreas[1] : hojaAreas[1].filter(
        (a) => areasArmables.some((x) => x.id === a.id) || areasDeSuMano(perfil, [a]).length > 0,
      )
    : []
  const areasParaCrearTarea = orden.plan_etapas_manual
    ? !ESTADOS_CERRADOS.includes(orden.estado) && orden.estado !== 'BORRADOR'
      && perfil.rol.codigo === 'SUPERVISOR' && puede(perfil, 'produccion.registrar')
      ? areasVisibles.filter((a) => a.id === perfil.area_id)
      : []
    : areasArmables
  const despachosTaller = vista === 'actividades' && orden.plan_etapas_manual && puede(perfil, 'produccion.reportar_tarea')
    ? await despachosParaReporte(id) : []
  const idsAreasVisibles = new Set(areasVisibles.map((area) => area.id))
  const actividadesVisibles = hojaAreas
    ? hojaAreas[0].actividades.filter((actividad) => idsAreasVisibles.has(actividad.area_id))
    : []
  const avancesVisibles = hojaAreas
    ? hojaAreas[0].areas.filter((area) => idsAreasVisibles.has(area.area_id))
    : []
  const diarioVisible = hojaAreas
    ? hojaAreas[0].diario.filter((reporte) => idsAreasVisibles.has(reporte.area_id))
    : []

  // Las observaciones van con la orden en papel, con las áreas a las que se
  // dirigen, y con los archivos de la orden (099) y si ya tiene su PDF aunque
  // este puesto no lo abra. Todo a la vez.
  const [observaciones, areasParaObservar, tienePdf, adjuntos] =
    vista === 'resumen'
      ? await Promise.all([observacionesDeOrden(id), areasDelTaller(), ordenTienePdf(id), adjuntosDeOrden(id)])
      : [[], [], false, null]
  // El PDF de cada versión de la ficha (OT emitida en el sistema): se nombra
  // con su versión y no se ofrece para quitar, como en la base.
  // La ficha emitida en el sistema se corrige mientras el taller no empiece
  // (entrega 1, parte 2): a quien la emite se le dice si todavía puede, y si
  // no, por qué. Lo decide la base con la misma regla que la corrección. Las
  // tres lecturas van a la vez.
  const [versionesLeidas, fichaTecnica, avanzo, emitidaLeida, cotizacionAprobada] = await Promise.all([
    adjuntos ? versionesDeLosPdf(id).catch(() => null) : new Map<string, number>(),
    fichaPedida,
    // En la ficha de taller, para ofrecer «Cambiar accesorios» junto a ellos.
    ((vista === 'resumen' && !soloLaOrden) || vista === 'ficha') && puede(perfil, 'ordenes.crear')
      ? porQueYaNoSeCorrige(id).catch(() => 'no-se-supo' as const)
      : undefined,
    // Si la OT se emitió en el sistema: para sus PDF y para la ficha de taller.
    adjuntos || vista === 'ficha' ? otEmitidaEnSistema(id).catch(() => null) : false,
    cotizacionAprobadaPedida,
  ])
  // Si no se pudo leer cuáles son de una versión, ningún PDF de la orden se
  // ofrece para quitar, y se dice: la base no deja quitar los de una versión.
  // En la OT subida en PDF no hay versiones que cuidar y no cambia nada.
  const versionesDePdf = versionesLeidas ?? new Map<string, number>()
  const versionesSinLeer = versionesLeidas === null && emitidaLeida !== false
  const creada = query.creada === '1'
  const fichaEmitida = typeof fichaTecnica === 'object' && fichaTecnica !== null && Boolean(fichaTecnica.emitida)
  const noSeSupoSiSeCorrige = fichaEmitida && avanzo === 'no-se-supo'
  const yaNoSeCorrige = fichaEmitida && avanzo !== 'no-se-supo' ? avanzo : undefined
  // Con el taller empezado, Administración cambia los accesorios con aviso a las
  // áreas (entrega 3, parte 3), mientras la OT no esté entregada, facturada ni anulada.
  const accesoriosCambian = Boolean(yaNoSeCorrige) && !['ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)
  // El aviso de «quedó en la versión N» solo si esa es la versión de la ficha:
  // la dirección sola no basta para decirlo.
  const versionDeLaFicha = typeof fichaTecnica === 'object' && fichaTecnica !== null ? (fichaTecnica.version?.numero ?? null) : null
  // Es para quien corrige: a quien llega por la campana (`?version=N`) la
  // tarjeta de la ficha le dice quién la corrigió y por qué, y se le abre.
  const corregidaA =
    puede(perfil, 'ordenes.crear') &&
    typeof query.corregida === 'string' && /^\d{1,3}$/.test(query.corregida) && Number(query.corregida) === versionDeLaFicha ? versionDeLaFicha : null
  const llegaPorElAviso = [query.version, query.corregida].some((v) => typeof v === 'string' && /^\d{1,3}$/.test(v))

  // El visor reúne lo que quien mira puede abrir (pedido 8 de Administración).
  const documentosDelVisor = vista === 'documentos' ? documentosParaElVisor(orden, await adjuntosDeOrden(id), cotizacionPdf, puedeVerCotizacionEnOt) : null

  // Quitarlos es de quien los subió, la oficina o el jefe: lo mismo que dice
  // la política. La orden sin cotización la registra Administración y su PDF
  // también lo sube ella (2026-10-19); la de una cotización nace con el suyo.
  // La orden anulada queda como evidencia: su PDF ya no cambia (migración 20261017402000).
  const anulada = orden.estado === 'ANULADA'
  // La Supervisión de área consulta la OT (desde el 2026-12-02) y no sube ni cambia su
  // PDF: antes lo hacía con `produccion.actividades`, cuando abría la OT.
  // El PDF de la OT hecha en el sistema lo arma el sistema con su ficha: cambia solo
  // con «Corregir la ficha» (migración 20261219100000, que rechaza el suelto). Subirle
  // otro dejaba vigente un papel sin versión, motivo ni aviso. Si no se pudo leer cómo
  // se hizo, no se ofrece.
  const puedeSubirArchivos = !anulada && !orden.cotizacion_pdf_id && emitidaLeida === false && puede(perfil, 'ordenes.crear')
  // Ver todas las áreas no basta para quitar lo ajeno: hace falta cargar
  // actividades (migración 20261020206000), y Gerencia solo consulta.
  const quitaCualquiera =
    puede(perfil, 'ordenes.editar') || (puede(perfil, 'produccion.cualquier_area') && puede(perfil, 'produccion.actividades'))
  // El último PDF de la orden no se quita: la base lo rechaza (migración 20261017402000).
  const pdfsDeOrden = adjuntos?.filter((a) => a.tipo === 'ORDEN').length ?? 0
  // Al colaborador de Diseño, «solo el PDF de la OT y las observaciones»
  // (observaciones de los colaboradores, 2026-12-07): ni el cronograma ni la
  // ficha técnica de la unidad.
  // La OC del cliente va en su propia tarjeta (`OcDelCliente`), no entre los papeles del taller.
  const adjuntosQueVe = soloLaOrden ? adjuntos?.filter((a) => a.tipo === 'ORDEN') ?? null : adjuntos?.filter((a) => a.tipo !== 'OC_CLIENTE') ?? null
  const archivos: AdjuntoEnPantalla[] | null = adjuntosQueVe
    ? adjuntosQueVe.map((a) => ({
        id: a.id,
        tipo: a.tipo,
        parte: a.parte,
        nombre_archivo: a.nombre_archivo,
        tamano_bytes: a.tamano_bytes,
        creado_en: a.creado_en,
        url: a.url,
        version: versionesDePdf.get(a.id) ?? null,
        quitable:
          (quitaCualquiera || a.subido_por === perfil.id) &&
          (a.tipo !== 'ORDEN' || (pdfsDeOrden > 1 && !anulada && !versionesSinLeer && !versionesDePdf.has(a.id))),
      }))
    : null
  // Sube la OC del cliente Administración (la misma llave que la política, migración
  // 20261210700000) y la quita ella o quien la subió; la orden anulada ya no recibe otra.
  const subeOc = !anulada && puede(perfil, 'ordenes.crear')
  const ocs: AdjuntoEnPantalla[] | null = ocsDelCliente
    ? ocsDelCliente.map((a) => ({
        id: a.id,
        tipo: a.tipo,
        parte: null,
        nombre_archivo: a.nombre_archivo,
        tamano_bytes: a.tamano_bytes,
        creado_en: a.creado_en,
        url: a.url,
        quitable: !anulada && (puede(perfil, 'ordenes.crear') || a.subido_por === perfil.id),
      }))
    : null
  // La ficha técnica es de la unidad: si a esta OT le falta y otra OT de la
  // unidad la tiene completa, se dice dónde está en vez de darla por pendiente.
  const unidadDeLaFicha = (orden.unidad as unknown as { id: string } | null)?.id
  const fichaEnOtra =
    !soloLaOrden && adjuntos && unidadDeLaFicha && loQueFaltaDeLaFicha(adjuntos.filter((a) => a.tipo === 'FICHA_VEHICULO').map((a) => a.parte)) !== null
      ? await fichaCompletaEnOtraOrden(id, unidadDeLaFicha)
      : null

  // Puede venir vacío: quien no tiene `clientes.ver` abre la orden igual, pero
  // sin los datos del cliente.
  const cliente = orden.cliente as unknown as {
    razon_social: string
    numero_documento: string
    telefono: string | null
  } | null
  // La placa dejó de ser obligatoria: la unidad existe desde el chasis y la
  // matrícula llega meses después, con la tarjeta de propiedad. Mientras, la
  // nombra su número FMI o su código de fábrica (`nombreDeUnidad`).
  const unidad = orden.unidad as unknown as {
    id: string
    placa: string | null
    numero_fmi: string | null
    codigo_interno: string | null
    marca: string | null
    modelo: string | null
    anio: number | null
    numero_chasis: string | null
  } | null
  const sede = orden.sede as unknown as { nombre: string }
  const delCodigoEnOt: CostoDelCodigoEnOt | null =
    costoDelCodigo !== undefined && codigoDeLaUnidad
      ? {
          codigo: codigoDeLaUnidad,
          costo: costoDelCodigo,
          enlace: puede(perfil, 'codigos_internos.ver') ? enlaceCodigo(codigoDeLaUnidad, 'costeo') : null,
        }
      : null
  const responsable = orden.responsable as unknown as { puesto: string | null } | null
  const tipoCarroceria = orden.tipo_carroceria as unknown as { nombre: string } | null

  // Diseño guarda las etapas por partes: lo que aún no reparte se avisa en el resumen.
  const faltaContemplar = Math.max(0, 100 - etapas.reduce((suma, e) => suma + Number(e.peso_pct ?? 0), 0))
  // Las etapas del código las ve quien ve lo que Diseño carga por código (`puede_ver_codigos_de_diseno`).
  const veEtapasDelCodigo = puede(perfil, ['diseno.codigos', 'codigos_internos.ver', 'codigos_internos.area', 'codigos_internos.seguimiento'])
  // Las etapas de la unidad con código, en el Resumen y en su pestaña: las del
  // código. A quien no abre ninguna pantalla del código se le dice dónde van.
  const etapasDelCodigo = !orden.avance_del_codigo ? null : veEtapasDelCodigo ? (
    <VistaEtapas codigo={orden.avance_del_codigo} />
  ) : (
    <Tarjeta>
      <TarjetaCabecera titulo="Etapas de producción" />
      <TarjetaCuerpo>
        <EtapasPorSuCodigo codigo={orden.avance_del_codigo} abreTiempos={puede(perfil, 'rrhh.tiempos_entrega')} />
      </TarjetaCuerpo>
    </Tarjeta>
  )
  // En la OT cerrada ya nada vence.
  const hoyDeLasEtapas = ESTADOS_CERRADOS.includes(orden.estado) ? null : hoyLima()
  const queHaceConLasEtapas = {
    cuenta: perfil.id,
    ordenId: orden.id,
    etapas,
    areas: areasEtapas,
    actividadesPorVincular,
    esNueva: orden.plan_etapas_manual,
    puedeDefinir: (orden.plan_etapas_manual || orden.id === '78c95158-bddc-4398-b7b5-afa45cd0d8d0')
      && puede(perfil, 'diseno.planos') && !ESTADOS_CERRADOS.includes(orden.estado),
    puedeProgramar: perfil.rol.codigo === 'ADMINISTRACION' && !ESTADOS_CERRADOS.includes(orden.estado),
  }
  // Los materiales y el trabajo del taller de la unidad con código van por él: la
  // pestaña dice dónde están, y lo propio de esta OT queda debajo, plegado.
  const porCodigo = Boolean(orden.avance_del_codigo)
  const tallerDelCodigo = orden.avance_del_codigo ? tallerDelCodigoPara(perfil, orden.avance_del_codigo) : null
  const materialesDeLaOt = listaMateriales && (
    <MaterialesDeOrden
      ordenId={orden.id}
      materiales={listaMateriales.materiales}
      catalogo={listaMateriales.catalogo}
      puedeDisenar={puede(perfil, 'diseno.planos')}
      puedeSolicitar={proponeMaterial}
      areaPropia={areaPropiaMaterial}
      ordenViva={motivoInactiva === null}
      motivoInactiva={motivoInactiva}
    />
  )
  const tareasDeLaOt = actividadesVisibles.length
  const tallerDeLaOt = hojaAreas && (
    <ActividadesDeOrden
      ordenId={orden.id}
      numeroDeOrden={orden.numero}
      esNueva={orden.plan_etapas_manual}
      despachos={despachosTaller}
      etapas={etapas.filter((e) => e.etapa_id).map((e) => ({ id: e.etapa_id!, nombre: e.etapa ?? 'Etapa', area_id: e.area_id }))}
      actividades={actividadesVisibles}
      areas={avancesVisibles}
      diario={diarioVisible}
      /* Las áreas de la lista son las que esta persona puede escribir: la
         suya, o todas si responde por el taller entero o es Diseño.
         Ofrecerle las que el RLS le va a rechazar es prometerle un botón
         que no hace nada. */
      areasDisponibles={areasParaCrearTarea}
      areasVisibles={areasVisibles}
      puedeArmar={orden.plan_etapas_manual ? areasParaCrearTarea.length > 0 : areasArmables.length > 0}
      puedeCrear={areasParaCrearTarea.length > 0}
      puedeCargarCronograma={!orden.plan_etapas_manual && !['ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)}
      puedeReportar={puede(perfil, orden.plan_etapas_manual ? 'produccion.reportar_tarea' : 'produccion.registrar')}
      areaPropia={perfil.area_id}
      aprueba={puede(perfil, 'produccion.aprobar_reportes')}
      /* Quién corrige qué lo decide el gemelo de las políticas, acá en el
         servidor: la hoja es un componente de cliente y el perfil no viaja. */
      corregibles={diarioVisible
        .filter((r) =>
          puedeCorregirReporte(
            perfil,
            { clase: 'hoja', revision: r.revision, autor: r.reportado_por, fecha: r.fecha, areaId: r.area_id },
            hoyLima(),
          ),
        )
        .map((r) => r.id)}
      eliminables={diarioVisible
        .filter((r) => puedeEliminarReporte(perfil, { revision: r.revision, autor: r.reportado_por }))
        .map((r) => r.id)}
    />
  )
  // En la OT emitida en el sistema los accesorios salen de su ficha: la ficha de
  // taller no los arma. Si no se pudo saber, tampoco: la base lo rechazaría igual.
  const accesoriosDeLaFicha = vista === 'ficha' ? (emitidaLeida ?? true) : false
  // «Cambiar accesorios» también en la tarjeta de los accesorios, donde se buscan.
  const cambiarAccesoriosDesdeLaFicha =
    vista === 'ficha' && emitidaLeida === true && typeof avanzo === 'string' && avanzo !== 'no-se-supo' &&
    !['ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)
      ? `/ordenes/${orden.id}/cambiar-accesorios`
      : undefined
  const areaSupervisor = vista === 'ficha' && perfil.rol.codigo === 'SUPERVISOR' && perfil.area_id
    ? (await areasDelTaller()).find((a) => a.id === perfil.area_id)?.codigo
    : null

  // La orden en papel con sus observaciones: lo que todos ven en el resumen, y
  // lo único que ve el colaborador de Diseño (`soloVeLaOrdenEnPapel`).
  const tarjetaDeLaOrden = (
    <ArchivosDeOrden
      ordenId={orden.id}
      adjuntos={archivos ?? []}
      puedeSubir={puedeSubirArchivos}
      tienePdf={tienePdf}
      versionesSinLeer={versionesSinLeer}
      fichaEnOtra={fichaEnOtra}
      soloElPdf={soloLaOrden}
    >
      <Observaciones
        ordenId={orden.id}
        observaciones={observaciones.map((o) => ({ ...o, resoluble: puedeResolverObservacion(perfil, o) }))}
        areas={areasParaObservar}
        puedeAnotar={orden.estado !== 'ANULADA'}
        /* «Observar» desde una pieza o una actividad llega con el área y el
           encabezado en la URL; el texto se acota porque es de la URL. */
        preseleccion={
          typeof query.observar === 'string' && /^[A-Z]{2,5}$/.test(query.observar)
            ? {
                areaCodigo: query.observar,
                texto: typeof query.sobre === 'string' ? query.sobre.slice(0, 300) : '',
              }
            : null
        }
      />
    </ArchivosDeOrden>
  )

  return (
    <>
      <CabeceraDeOrden orden={orden} perfil={perfil} vista={vista} secciones={secciones} comoAvanza={comoAvanza}
        contadores={toca.contadores} cotizacionPdf={cotizacionPdf} terminoDelCodigo={terminoDelCodigo}
        ocDelCliente={ocsDelCliente ? { ultima: ocsDelCliente[0] ? { url: ocsDelCliente[0].url, cuantas: ocsDelCliente.length } : null, falta: orden.estado !== 'ANULADA' && puede(perfil, 'ordenes.crear') } : null}
        creada={creada} corregidaA={corregidaA} abierta={query.abierta === '1'} soloLaOrden={soloLaOrden}
        cambioDeCliente={cambioDeCliente}
        emitidaEnSistema={typeof fichaTecnica === 'object' && Boolean(fichaTecnica?.emitida)}
        numeroMostrado={typeof query.mostrado === 'string' && /^\d{4,9}-\d{4}$/.test(query.mostrado) ? query.mostrado : null} />

      <div className="mt-5 space-y-5">
        <div className="min-w-0 space-y-4">
      {vista === 'documentos' && documentosDelVisor && (
        <VisorDeDocumentos documentos={documentosDelVisor} planos={secciones.includes('planos') ? `/ordenes/${id}/planos` : null} />
      )}
      {vista === 'cotizacion' && (
        <CotizacionAprobada
          cotizacion={cotizacionAprobada}
          ficha={fichaTecnica === 'no-se-pudo-leer' ? fichaTecnica : (fichaTecnica?.lineas ?? null)}
          accesorios={accesorios}
          entrega={orden.fecha_entrega_comprometida}
          pdf={cotizacionPdf ? { url: cotizacionPdf.url, revisionPendiente: cotizacionPdf.revisionPendiente } : null}
          oc={ocs && <OcDelCliente ordenId={orden.id} ocs={ocs} puedeSubir={subeOc} anulada={anulada} />}
          dondeEstaElPdfDeLaOt={secciones.includes('documentos') ? `/ordenes/${id}?vista=documentos` : `/ordenes/${id}`}
        />
      )}
      {vista === 'resumen' && soloLaOrden && <div className="max-w-2xl">{tarjetaDeLaOrden}</div>}
      {vista === 'resumen' && !soloLaOrden && (
        <>
          {/* Arriba lo que más se consulta: cómo van las etapas y, al lado, la
              orden en papel con sus observaciones, que hablan de ella (pedido
              de la empresa, 2026-10-01). La franja «Siguiente paso para ti» se
              retiró: lo pendiente ya lo numeran las pestañas. En el teléfono la
              orden va primero: es lo que el taller busca y donde se anota un
              error; en el monitor queda a la derecha. */}
          <div className="grid items-start gap-4 lg:grid-cols-3 *:min-w-0">
            <div className="space-y-4 lg:col-start-3 lg:row-start-1">
              {tarjetaDeLaOrden}
              {ocs && <OcDelCliente ordenId={orden.id} ocs={ocs} puedeSubir={subeOc} anulada={anulada} />}
              {fechasClave ? (
                <FechasClave
                  fechas={fechasClave}
                  tramites={tramitesDeLaOt}
                  disenoCumplida={pendientes.planos > 0 && pendientes.planosEntregados >= pendientes.planos}
                />
              ) : (
                (tramitesDeLaOt === null || tramitesDeLaOt.length > 0) && <TramitesDeLaOt tramites={tramitesDeLaOt} />
              )}
              {/* Sin pasos no hay tarjeta: Costos pasa el filtro por
                  `tesoreria.ver_documentos` y la base no le muestra ninguno. */}
              {cotizacionDelRecorrido && recorridoDeLaCotizacion !== undefined &&
                (recorridoDeLaCotizacion === null || recorridoDeLaCotizacion.length > 0) && (
                <Tarjeta className="overflow-hidden" data-recorrido-de-la-ot>
                  <TarjetaCabecera
                    titulo="Recorrido de su cotización"
                    descripcion={cotizacionDelRecorrido.numero ? `Cotización ${cotizacionDelRecorrido.numero}` : undefined}
                    ayuda="Por dónde pasó esta OT antes de llegar al taller y después: la cotización subida, la revisión de Gerencia, el código interno y la OT que cargó Administración, y su factura. Quién hizo cada paso y cuándo. Si la cotización es de varias unidades, la OT, la factura y el cobro son los de la unidad de esta OT."
                  />
                  <Recorrido pasos={recorridoDeLaCotizacion} className="border-t border-borde" femenino />
                </Tarjeta>
              )}
            </div>

            {orden.avance_del_codigo ? (
              // Desde el 2026-10-15 las etapas son del código interno. Las de la OT
              // ya no las mueve nadie, y mostrarlas en 0 % contradecía el avance de arriba.
              <div className="lg:col-span-2 lg:col-start-1 lg:row-start-1">{etapasDelCodigo}</div>
            ) : (
              <Tarjeta className="lg:col-span-2 lg:col-start-1 lg:row-start-1">
                <TarjetaCabecera
                  titulo="Etapas de producción"
                  descripcion={etapas.length > 0 ? `${etapas.filter((e) => e.estado === 'TERMINADA').length} de ${etapas.length} terminadas`
                    + (orden.plan_etapas_manual && hoyDeLasEtapas !== null && faltaContemplar > 0 ? ` · falta contemplar ${porcentaje(faltaContemplar)}` : '') : undefined}
                  acciones={
                    etapas.length > 0 && (
                      <EnlaceBoton href={`/ordenes/${orden.id}?vista=etapas`} variante="fantasma" tamano="sm">
                        Ver etapas
                      </EnlaceBoton>
                    )
                  }
                />
                <TarjetaCuerpo>
                  {etapas.length === 0 ? (
                    <div className="py-4 text-center">
                      <p className="text-sm text-texto-suave">
                        {orden.estado === 'BORRADOR'
                          ? 'Cuando la orden sea aprobada, Diseño definirá las etapas.'
                          : 'Diseño aún no definió las etapas de esta orden.'}
                      </p>
                      {orden.estado !== 'BORRADOR' && orden.plan_etapas_manual && puede(perfil, 'diseno.planos')
                        && !ESTADOS_CERRADOS.includes(orden.estado) && (
                        <EnlaceBoton href={`/ordenes/${orden.id}?vista=etapas`} tamano="sm" className="mt-3">
                          Definir etapas
                        </EnlaceBoton>
                      )}
                    </div>
                  ) : (
                    <ol className="divide-y divide-borde">
                      {etapas.map((etapa) => {
                        const estadoEtapa = definir(ESTADO_ETAPA, etapa.estado)
                        const programa = programaDeEtapa(etapa, hoyDeLasEtapas)
                        return (
                          <li key={etapa.etapa_id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                            <span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-superficie-2 text-xs font-semibold text-texto-suave">
                              {etapa.orden_secuencia}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-2 text-sm text-texto">
                                {etapa.etapa}
                                {/* Una etapa que pasó su fecha programada, con su nombre. */}
                                {programa.vencida && <Insignia tono="peligro">Vencida</Insignia>}
                                {programa.tocaAhora && <Insignia tono="aviso">Toca ahora</Insignia>}
                              </p>
                              {(etapa.estado !== 'PENDIENTE' || programa.fin) && (
                                <p className="text-xs text-texto-suave">
                                  {[etapa.estado !== 'PENDIENTE' ? estadoEtapa.etiqueta : null, programa.fin ? `hasta el ${fecha(programa.fin)}` : null]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                            <Progreso valor={etapa.avance_porcentaje} alto="sm" className="w-20 shrink-0 sm:w-32" />
                            <span className="tabular w-10 shrink-0 text-right text-xs text-texto-suave">
                              {porcentaje(etapa.avance_porcentaje, 0)}
                            </span>
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </TarjetaCuerpo>
              </Tarjeta>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2 *:min-w-0">
            <SeccionDesplegable titulo="Cliente y unidad" descripcion={cliente?.razon_social ?? 'Datos de identificación de esta OT'} abierta={puedeEditarDatos}>
              {puedeEditarDatos && (
                <div id="editar-ot" className="mb-2 flex scroll-mt-24 flex-wrap justify-end gap-2">
                  {cambiaCliente && (
                    <CambiarCliente
                      orden={{ id: orden.id, numero: orden.numero, actualizado_en: orden.actualizado_en, cliente: cliente?.razon_social ?? null, fecha_entrega: orden.fecha_entrega_comprometida ?? null }}
                      ventas={ventasParaCambio}
                      ots={otsParaElIntercambio}
                      avance={avanceParaElIntercambio}
                      traba={trabaDelCambio}
                      conVenta={Boolean(orden.cotizacion_pdf_id)}
                    />
                  )}
                  <EditarOrden orden={orden} trabaDelCodigo={trabaDelCodigo} />
                </div>
              )}
              <div>
                {puedeEditarDatos && <ClientePuesto ordenId={orden.id} />}
                {/* Sin cliente solo puede estar la que abrió el taller (100): la
                    oficina se lo pone acá; los demás leen que falta. */}
                {orden.cliente_id === null && clientesParaPoner ? (
                  <PonerCliente ordenId={orden.id} clientes={clientesParaPoner} />
                ) : (
                  <Dato
                    etiqueta="Cliente"
                    valor={
                      cliente?.razon_social ??
                      (orden.cliente_id === null ? 'Sin cliente todavía: lo pone la oficina' : null)
                    }
                  />
                )}
                <Dato etiqueta="Documento" valor={cliente?.numero_documento ?? null} />
                <Dato etiqueta="Teléfono" valor={cliente?.telefono ?? null} />
                {/* «Unidad» y no «Placa»: mientras no esté matriculada lo que
                    aquí sale es el código de fábrica o el chasis, y llamarlo
                    placa sería mentir. Sin unidad, la función ya lo dice. */}
                <Dato etiqueta="Unidad" valor={nombreDeUnidad(unidad)} />
                <Dato
                  etiqueta="Vehículo"
                  valor={[unidad?.marca, unidad?.modelo, unidad?.anio].filter(Boolean).join(' ') || null}
                />
                <Dato etiqueta="N.º de chasis" valor={unidad?.numero_chasis} />
                {unidad && puede(perfil, ['clientes.ver', 'produccion.ver']) && (
                  <Link href={`/unidades/${unidad.id}`} className="mt-2 inline-block text-sm text-acento hover:underline">
                    Ver todo lo que se le hizo a esta unidad
                  </Link>
                )}
              </div>
            </SeccionDesplegable>

            <SeccionDesplegable titulo="Datos del trabajo" descripcion={`${tipoCarroceria?.nombre ?? 'Carrocería'} · ${sede.nombre}`} abierta={puedeEditarDatos}>
              {perfil.rol.codigo === 'ADMINISTRACION' && puedeEditarDatos && (
                <div className="mb-2 flex justify-end">
                  <EditarResumenAdministracion orden={orden} responsables={responsablesDisponibles} />
                </div>
              )}
              <div>
                <Dato etiqueta="Tipo de trabajo" valor={definir(TIPO_TRABAJO, orden.tipo_trabajo).etiqueta} />
                <Dato etiqueta="Tipo de carrocería" valor={tipoCarroceria?.nombre} />
                <Dato etiqueta="Taller" valor={sede.nombre} />
                <Dato
                  etiqueta="Responsable"
                  valor={responsable ? puesto(responsable) : null}
                />
                <Dato etiqueta="Registrada" valor={fecha(orden.fecha_registro)} />
                <Dato etiqueta="Inicio real" valor={fechaHora(orden.fecha_inicio_real)} />
              </div>
            </SeccionDesplegable>
          </div>

          {orden.especificaciones_tecnicas && (
            <Tarjeta>
              <TarjetaCabecera titulo="Especificaciones técnicas" />
              <TarjetaCuerpo>
                <p className="text-sm whitespace-pre-wrap text-texto-suave">
                  {orden.especificaciones_tecnicas}
                </p>
              </TarjetaCuerpo>
            </Tarjeta>
          )}

          {fichaTecnica === 'no-se-pudo-leer' && (
            <p id="ficha-tecnica" role="status" className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-ficha-no-se-leyo>
              No se pudo leer la ficha técnica de la OT: vuelve a cargar la pantalla. Si sigue, avisa a Administración.
            </p>
          )}
          {/* Quien llega por el aviso de la campana desde otra pantalla cae en
              la ficha o en la observación que anuncia: la ida de Next sola lo
              dejaba arriba de la OT. */}
          {corregidaA === null && <IrALaTarjetaDelAviso />}
          {fichaTecnica && fichaTecnica !== 'no-se-pudo-leer' && fichaTecnica.lineas.length > 0 && (
            <SeccionDesplegable
              id="ficha-tecnica"
              titulo="Ficha técnica de la OT"
              /* Recibe el cursor de quien llega por el aviso: es texto, no un
                 mando, y no pinta anillo; lo marca el borde, como en Cotización. */
              className="outline-none data-del-aviso:border-acento"
              /* En borrador es lo que Gerencia mira antes de aprobar (no abre
                 el PDF): plegada y al fondo, aprobaba sin ver qué. */
              abierta={creada || corregidaA !== null || llegaPorElAviso || (orden.estado === 'BORRADOR' && Boolean(fichaTecnica.emitida))}
              descripcion={`${fichaTecnica.emitida ? `Emitida en el sistema el ${fecha(fichaTecnica.emitida.en)} · ` : ''}${fichaTecnica.version ? `versión ${fichaTecnica.version.numero} · ` : ''}${fichaTecnica.lineas.length} ${fichaTecnica.lineas.length === 1 ? 'línea' : 'líneas'}${yaNoSeCorrige === null ? ' · se corrige mientras el taller no empiece' : accesoriosCambian ? ' · los accesorios se cambian con aviso' : ''}`}
            >
              <div className="space-y-4" data-ficha-tecnica-de-la-ot>
                {(fichaTecnica.version || yaNoSeCorrige !== undefined || noSeSupoSiSeCorrige) && (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1 text-xs text-texto-suave" data-version-de-la-ficha={fichaTecnica.version?.numero ?? 1}>
                      {fichaTecnica.version ? (
                        <>
                          <p>
                            <span className="font-semibold text-texto">Versión {fichaTecnica.version.numero}</span>
                            {' · corregida el '}
                            {fecha(fichaTecnica.version.en)}
                            {fichaTecnica.version.puesto ? ` por ${fichaTecnica.version.puesto}` : ''}. Su PDF quedó en los archivos de la OT.
                          </p>
                          {/* Lo único que dice qué cambió: con el color del texto, no en gris. */}
                          <p className="text-sm text-texto text-pretty">Motivo: {fichaTecnica.version.motivo}</p>
                        </>
                      ) : (
                        <p>Versión 1, la que se emitió.</p>
                      )}
                      {yaNoSeCorrige && (
                        <p className="text-pretty" data-ficha-ya-no-se-corrige>
                          Ya no se corrige: {yaNoSeCorrige}.
                          {/* Con el taller empezado, los accesorios cambian con aviso a
                              las áreas (decisión del 16/12); lo demás, como observación. */}
                          {accesoriosCambian && ' Los accesorios se cambian con «Cambiar accesorios», con aviso a cada área.'}
                          {!anulada && (
                            <>
                              {accesoriosCambian ? ' Lo demás se anota como ' : ' Lo que haya que cambiar se anota como '}
                              <a href="#observaciones" className="font-medium text-acento underline">
                                observación
                              </a>
                              {' en la OT.'}
                            </>
                          )}
                        </p>
                      )}
                      {noSeSupoSiSeCorrige && (
                        <p className="text-pretty" data-ficha-no-se-supo>
                          No se pudo saber si la ficha todavía se corrige: vuelve a cargar la pantalla.
                        </p>
                      )}
                    </div>
                    {yaNoSeCorrige === null && (
                      <EnlaceBoton href={`/ordenes/${orden.id}/corregir-ficha`} variante="contorno" tamano="sm" className="shrink-0" data-corregir-ficha>
                        Corregir la ficha
                      </EnlaceBoton>
                    )}
                    {accesoriosCambian && (
                      <EnlaceBoton href={`/ordenes/${orden.id}/cambiar-accesorios`} variante="contorno" tamano="sm" className="shrink-0" data-cambiar-accesorios>
                        Cambiar accesorios
                      </EnlaceBoton>
                    )}
                  </div>
                )}
                {/* «Cada corrección queda en el historial»: todas las versiones, con su motivo. */}
                {fichaTecnica.versiones.length > 0 && (
                  <Pliegue titulo={`Historia de la ficha (${fichaTecnica.versiones.length + 1} versiones)`} data-historia-de-la-ficha="">
                    <ol className="divide-y divide-borde text-sm">
                      {fichaTecnica.versiones.map((v) => (
                        <li key={v.numero} className="space-y-0.5 py-2" data-version={v.numero}>
                          <p className="text-xs text-texto-suave">
                            <span className="font-semibold text-texto">Versión {v.numero}</span>
                            {' · '}
                            {fecha(v.en)}
                            {v.puesto ? ` · ${v.puesto}` : ''}
                          </p>
                          <p className="text-texto text-pretty">{v.motivo}</p>
                        </li>
                      ))}
                      <li className="py-2 text-xs text-texto-suave" data-version="1">
                        <span className="font-semibold text-texto">Versión 1</span>
                        {fichaTecnica.emitida ? ` · ${fecha(fichaTecnica.emitida.en)} · la que se emitió` : ' · la que se emitió'}
                      </li>
                    </ol>
                  </Pliegue>
                )}
                <FichaPorSecciones lineas={fichaTecnica.lineas} />
              </div>
            </SeccionDesplegable>
          )}

        </>
      )}

      {vista === 'ficha' && (
        <FichaTaller
          ordenId={orden.id}
          ficha={{
            largo_m: orden.largo_m,
            ancho_m: orden.ancho_m,
            alto_m: orden.alto_m,
            capacidad_carga: orden.capacidad_carga,
            ruedas: orden.ruedas,
            tipo_llantas: orden.tipo_llantas,
            cantidad_ejes: orden.cantidad_ejes,
            tipo_suspension: orden.tipo_suspension,
            colores: orden.colores,
            caracteristicas_especiales: orden.caracteristicas_especiales,
            correo_contacto: orden.correo_contacto,
            encargado_produccion_id: orden.encargado_produccion_id,
          }}
          accesorios={accesorios}
          repuestos={repuestos}
          verificaciones={verificaciones}
          personal={personal}
          /* La ficha la llena Administración (`ordenes.editar`, lo mismo que
             piden sus políticas); Diseño y el taller la ven. */
          puedeEditar={puede(perfil, 'ordenes.editar') && !ESTADOS_CERRADOS.includes(orden.estado)}
          puedeEscribirOrden={puede(perfil, 'ordenes.editar') && !ESTADOS_CERRADOS.includes(orden.estado)}
          puedeArmar={puede(perfil, 'ordenes.editar') && !ESTADOS_CERRADOS.includes(orden.estado)}
          accesoriosDeLaFicha={accesoriosDeLaFicha}
          cambiarAccesorios={cambiarAccesoriosDesdeLaFicha}
          rolVerificacion={
            ESTADOS_CERRADOS.includes(orden.estado) ? null :
            areaSupervisor === 'PRD' || areaSupervisor === 'MTZ' ? areaSupervisor : null
          }
          puedeCrearVerificacion={puede(perfil, 'ordenes.editar') && !ESTADOS_CERRADOS.includes(orden.estado)}
        />
      )}

      {/* La OT de una cotización lleva las etapas de su código interno (2026-10-15):
          ofrecer «Agregar etapa» aquí las duplicaba. La que ya tenía las suyas
          las guarda plegadas al final: a la vista decían «vencida» y 0 % de lo
          que su código ya terminó. */}
      {vista === 'etapas' && orden.avance_del_codigo && (
        <div className="space-y-5">
          {etapasDelCodigo}
          {etapas.length > 0 && (
            <SeccionDesplegable
              titulo="Etapas de antes del código"
              descripcion={`${etapas.length === 1 ? '1 etapa que esta OT traía' : `${etapas.length} etapas que esta OT traía`} de antes. Ya no mueven su avance: lo lleva el código.`}
            >
              <Etapas {...queHaceConLasEtapas} hoy={null} deAntes />
            </SeccionDesplegable>
          )}
        </div>
      )}

      {vista === 'etapas' && !orden.avance_del_codigo && (
        <Etapas {...queHaceConLasEtapas} hoy={hoyDeLasEtapas} />
      )}

      {vista === 'materiales' && listaMateriales && (
        <div className="space-y-5">{porCodigo ? (
          <>
            <EnSuCodigo
              titulo="Los materiales de esta unidad están en su código interno"
              descripcion="Diseño arma su lista por código, y por código los piden las áreas y los entrega el almacén."
              enlace={enlaceDelCodigoPara(perfil, orden.avance_del_codigo, 'materiales')}
              abrir={`Abrir los materiales de ${orden.avance_del_codigo}`}
            />
            {(listaMateriales.materiales.length > 0 || (motivoInactiva === null && (puede(perfil, 'diseno.planos') || proponeMaterial))) && (
              <SeccionDesplegable
                titulo="Materiales solo de esta OT"
                descripcion={listaMateriales.materiales.length === 0
                  ? 'Ninguno. Aquí va solo lo que pida esta orden aparte de su código.'
                  : `${listaMateriales.materiales.length === 1 ? '1 material puesto' : `${listaMateriales.materiales.length} materiales puestos`} en la orden, aparte de la lista de su código.`}
              >
                {materialesDeLaOt}
              </SeccionDesplegable>
            )}
          </>
        ) : materialesDeLaOt}
        <AtencionMaterialesDeOrden ordenId={orden.id} perfil={perfil} porCodigo={porCodigo} />
        {/* La merma es un dato del costeo, no del trabajo de la lista: al final. */}
        {verMerma && (
          <MermaDeOrden ordenId={orden.id}
            merma={merma ? {
              porcentaje: Number(merma.porcentaje),
              motivo: merma.motivo,
              registradoEn: merma.registrado_en,
              registradoPor: merma.registrador ? `${merma.registrador.nombres} ${merma.registrador.apellidos}`.trim() : null,
            } : null}
            puedeFijar={puede(perfil, 'diseno.merma')}
            ordenViva={!ESTADOS_CERRADOS.includes(orden.estado)} />
        )}</div>
      )}

      {vista === 'costos' && datosCostos && (
        <CostosYControles ordenId={orden.id} datos={datosCostos}
          puedeRegistrarGasto={puede(perfil, 'costos.registrar_gasto')}
          puedeRevisarGasto={puede(perfil, 'costos.revisar_gasto')}
          puedeVerCosteo={puede(perfil, 'costos.ver')}
          ordenCerrada={ESTADOS_CERRADOS.includes(orden.estado)}
          esAdministracion={perfil.rol.codigo === 'ADMINISTRACION'}
          delCodigo={delCodigoEnOt}
          conCodigo={conCodigo} />
      )}

      {vista === 'entrega' && (
        <div className="space-y-4">
          {/* Primero en qué paso va la salida y qué sigue; la ficha vehicular,
              que es un formulario largo, después. Antes el «0 de 4 pasos ·
              Siguiente…» quedaba al fondo, debajo de toda la ficha. La
              liberación no depende de la ficha: son dos caminos paralelos. */}
          {salida && <SalidaDeUnidad ordenId={orden.id} tipoTrabajo={orden.tipo_trabajo}
            soloCambiaDeEstado={soloCambiaDeEstadoHoy(orden.tipo_trabajo, comoAvanza.reglas)}
            liberacion={salida.liberacion} entrega={salida.entrega} fisica={salida.fisica}
            anuladas={salida.anuladas} dondeEsta={salida.dondeEsta} actaAnteriorAlVehiculo={salida.actaAnteriorAlVehiculo}
            puedeAnularElActa={puedeAnularElActa} estaEntregada={orden.estado === 'ENTREGADA'}
            puedeRegistrarSalida={puede(perfil, 'ordenes.entregar')}
            puedeLiberar={puede(perfil, 'tesoreria.liberar')}
            puedeConfirmar={puede(perfil, ['ordenes.entregar', 'produccion.actividades'])}
            puedeRegistrarEntrega={(orden.estado === 'TERMINADA' || entregadaSinActa) && puede(perfil, 'ordenes.entregar')}
            registraElActa={quienRegistraElActa(comoAvanza.reglas)}
            entregadaSinActa={entregadaSinActa}
            // La salida que consta en el registro del vehículo la lee todo el que
            // ve la OT; si esa lectura falla, queda lo que la base dejó escrito en
            // la OT, con las mismas palabras.
            salidaDelVehiculo={salida.salidaDelVehiculo
              ? `El vehículo salió de la planta el ${fecha(salida.salidaDelVehiculo.salida_en)}.`
              : orden.estado_segun === 'SALIDA_DEL_VEHICULO' ? orden.estado_segun_detalle : null} />}
          {datosCostos && (
            <ControlDeSalida ordenId={orden.id} datos={datosCostos}
              puedeControlar={puede(perfil, 'costos.controlar_ot')}
              puedeVerCosteo={puede(perfil, 'costos.ver')}
              puedeSolicitar={puede(perfil, 'costos.solicitar_pago')}
              ordenCerrada={ESTADOS_CERRADOS.includes(orden.estado)}
              enElVehiculo={ingresoDelVehiculo} />
          )}
        </div>
      )}

      {vista === 'actividades' && hojaAreas && (porCodigo ? (
        <div className="space-y-5">
          <EnSuCodigo
            titulo="El taller reporta esta unidad por su código interno"
            descripcion="Cada supervisor marca sus etapas y anota el avance en el reporte diario de su área."
            enlace={tallerDelCodigo?.enlace ?? null}
            abrir={tallerDelCodigo?.abrir ?? ''}
            fotos={tallerDelCodigo?.fotos ?? null}
          />
          {(tareasDeLaOt > 0 || diarioVisible.length > 0 || areasParaCrearTarea.length > 0) && (
            <TareasSoloDeLaOt tareas={tareasDeLaOt} algoEspera={(toca.contadores.actividades ?? 0) > 0}>
              {tallerDeLaOt}
            </TareasSoloDeLaOt>
          )}
        </div>
      ) : tallerDeLaOt)}

      {vista === 'avance' && (
        <AvanceDeOrden ordenId={orden.id} perfil={perfil} conCabecera />
      )}

      {vista === 'bitacora' && (
        <div className="space-y-4">
          <Bitacora ordenId={orden.id} eventos={timeline} puedeComentar={puede(perfil, 'ordenes.ver')} />
          {!orden.plan_etapas_manual && secciones.includes('avance') && (
            <Tarjeta>
              <TarjetaCabecera titulo="Registros del flujo anterior" />
              <TarjetaCuerpo className="flex flex-wrap gap-2">
                {secciones.includes('avance') && <EnlaceBoton href={`/ordenes/${orden.id}?vista=avance`} variante="secundario" tamano="sm">Ver reportes anteriores</EnlaceBoton>}
              </TarjetaCuerpo>
            </Tarjeta>
          )}
        </div>
      )}
        </div>
      </div>
    </>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor?: string | number | null }) {
  return (
    <div className="flex justify-between gap-4 border-b border-borde py-2 text-sm last:border-0">
      <span className="shrink-0 text-texto-suave">{etiqueta}</span>
      <span className="min-w-0 text-right font-medium wrap-break-word text-texto">{valor || '—'}</span>
    </div>
  )
}

