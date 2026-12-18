import { notFound, redirect } from 'next/navigation'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { seccionesDeOrden, soloVeLaOrdenEnPapel } from '@/lib/dominio/acceso-orden'
import { enlaceCodigo } from '@/lib/dominio/codigos-internos'
import { enlaceDisenoCodigo, enlaceSeguimientoCodigo } from '@/lib/dominio/diseno-codigos'
import { catalogosDePlanos, equipoDisenoNominal, planosConAutor, versionesDePlanos } from '@/lib/datos/versiones-planos'
import { cumplimientoDeOrden } from '@/lib/datos/cumplimiento'
import { areasDelTaller } from '@/lib/datos/actividades'
import { areasParaEtapas, listarEtapas, obtenerOrden } from '@/lib/datos/ordenes'
import { cotizacionPdfDeOrden } from '@/lib/datos/cotizaciones-pdf'
import { comoAvanzaLaOt } from '@/lib/datos/estado-de-la-ot'
import { pendientesDeOrden } from '@/lib/datos/pendientes-ot'
import { terminoDelCodigoDeLaOt } from '@/lib/datos/tiempos-entrega'
import { exigirPermiso, puede, puedeHojaDeArea } from '@/lib/sesion'
import { CabeceraDeOrden, veCotizacionEnOt } from '../cabecera-orden'
import { Cumplimiento } from '../cumplimiento'
import { queMeToca } from '../te-toca'
import { EquipoDiseno } from './equipo-diseno'
import { esUuid } from '@/lib/utils'

export const metadata = { title: 'Planos' }

export default async function PaginaPlanos({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ plano?: string }>
}) {
  const perfil = await exigirPermiso('ordenes.ver')
  const secciones = seccionesDeOrden(perfil)
  const { id } = await params
  if (!esUuid(id)) notFound()
  // El colaborador de Diseño solo abre la orden en papel: un enlace viejo lo lleva a ella.
  if (!secciones.includes('planos')) redirect(soloVeLaOrdenEnPapel(perfil) ? `/ordenes/${id}` : '/sin-permiso')
  const query = await searchParams
  const [orden, versiones, catalogos, cumplimiento, areas, etapas, areasEtapas, pendientes, cotizacionPdf, terminoDelCodigo, comoAvanza] = await Promise.all([
    obtenerOrden(id), versionesDePlanos(id),
    puede(perfil, ['diseno.planos', 'diseno.subir_pdf'])
      ? catalogosDePlanos(id)
      : Promise.all([equipoDisenoNominal(id), planosConAutor(id)]).then(([equipoNominal, planos]) => ({
        planos, areas: [], liderId: null, liderEntregaNombre: null,
        equipo: [], usuarios: [], equipoNominal,
      })),
    cumplimientoDeOrden(id),
    perfil.area_id ? areasDelTaller() : Promise.resolve([]),
    listarEtapas(id),
    areasParaEtapas(),
    // La cabecera es la misma de las demás pestañas: con sus contadores y,
    // para quien la consulta, la cotización.
    pendientesDeOrden(id),
    veCotizacionEnOt(perfil) ? cotizacionPdfDeOrden(id) : Promise.resolve(null),
    terminoDelCodigoDeLaOt(id),
    // Por qué está en su estado y qué la hace avanzar, como en las demás pestañas.
    comoAvanzaLaOt(id),
  ])
  if (!orden) notFound()
  const abierta = !['BORRADOR', 'ENTREGADA', 'FACTURADA', 'ANULADA'].includes(orden.estado)
  const codigoArea = areas.find(a => a.id === perfil.area_id)?.codigo
  const manoDelTaller = codigoArea === 'MTZ' || codigoArea === 'PRD' ? codigoArea : null
  const motivoInactiva = orden.estado === 'BORRADOR'
    ? 'La orden aún no está aprobada'
    : abierta ? null : 'La orden ya se cerró'
  const toca = queMeToca(perfil, pendientes, orden, etapas.length)
  // Los planos del código, en la pantalla que quien mira sí abre: Diseño en la
  // suya, Gerencia y Administración en Códigos internos, el taller en Seguimiento.
  const codigo = orden.avance_del_codigo ?? null
  const enlaceDelCodigo = !codigo
    ? null
    : puede(perfil, 'diseno.codigos')
      ? enlaceDisenoCodigo(codigo, 'planos')
      : puede(perfil, 'codigos_internos.ver')
        ? enlaceCodigo(codigo, 'planos')
        : puede(perfil, ['codigos_internos.seguimiento', 'codigos_internos.area'])
          ? enlaceSeguimientoCodigo(codigo, 'planos')
          : null
  const esSupervision = perfil.rol.codigo === 'SUPERVISOR'
  const cambioDeCliente = await ultimoCambioDeCliente({ orden: id })
  return <>
    <CabeceraDeOrden orden={orden} perfil={perfil} vista="planos" secciones={seccionesDeOrden(perfil, orden)} comoAvanza={comoAvanza}
      contadores={toca.contadores} cotizacionPdf={cotizacionPdf} terminoDelCodigo={terminoDelCodigo}
      cambioDeCliente={cambioDeCliente} />
    <div className="mt-5 space-y-5">
      <div className="min-w-0 space-y-4">
        <Cumplimiento ordenId={id} resumen={cumplimiento?.resumen ?? null} planos={cumplimiento?.planos ?? []}
          codigoInterno={codigo} enlaceDelCodigo={enlaceDelCodigo}
          versiones={versiones.map(v => ({ ...v,
            puedeRevisarDiseno: abierta && v.revision_diseno === 'PENDIENTE' && v.creado_por !== perfil.id && puede(perfil, 'diseno.planos'),
            // La Supervisión de área consulta la OT: recibir y revisar planos lo hace desde «Planos y etapas».
            puedeRevisar: !esSupervision && abierta && v.revision_diseno === 'APROBADO' && v.estado === 'POR_REVISAR' && v.creado_por !== perfil.id && puedeHojaDeArea(perfil, v.area_id) && puede(perfil, 'produccion.actividades'),
            puedeRecibir: !esSupervision && v.vigente && v.estado === 'APROBADO' && puedeHojaDeArea(perfil, v.area_id) && puede(perfil, 'produccion.actividades'),
          }))}
          catalogos={catalogos} planoSeleccionado={query.plano}
          etapas={etapas.filter(e => e.etapa_id).map(e => ({
            id: e.etapa_id!,
            nombre: `${e.etapa ?? 'Etapa'} · ${areasEtapas.find(a => a.id === e.area_id)?.nombre ?? 'Área'}`,
          }))}
          puedeDisenar={puede(perfil, 'diseno.planos')}
          // El colaborador de Diseño ya no sube planos: los planos pasan dos o tres
          // revisiones y los sube el encargado (observaciones de Diseño, 2026-11-06;
          // la base lo cierra en la migración 20261106100000). Aquí solo los consulta.
          puedeSubirPdf={false}
          areaPropia={manoDelTaller}
          ordenViva={abierta} motivoInactiva={motivoInactiva} />
        {/* Quién dibuja es configuración: se toca al empezar la OT y después
            se consulta. Va al final, como en las demás pestañas. */}
        <EquipoDiseno ordenId={id} abierta={abierta} puedeAsignar={puede(perfil, 'diseno.planos')}
          catalogos={catalogos} />
      </div>
    </div>
  </>
}
