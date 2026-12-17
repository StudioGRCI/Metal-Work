import type { PerfilSesion } from '../sesion'

/**
 * Los puestos que desde el 2026-10-15 trabajan por código interno y ya no abren
 * la OT, que queda como documento de Diseño (decisión de Gerencia, migración
 * 20261016110000): Supervisión general y Almacén siguen cada código en
 * «Seguimiento por código»; Requerimientos lleva la ficha del vehículo y la
 * revisión de Tesorería en Vehículos. Desde la migración 20261016120000 la
 * base tampoco les da ningún permiso de la OT; aquí se decide adónde van si
 * llegan a una por un aviso o un enlace viejo.
 *
 * La Supervisión de Producción, Maestranza y Acabados salió de esta lista el
 * 2026-12-02 (pedido del puesto de Producción; migración 20261202100000): vuelve
 * a **consultar** la OT —resumen, expediente y planos—, sin tareas con foto ni
 * vistos buenos, que siguen siendo del reporte diario y de su código. Desde la
 * 20261222100000 también la «Cotización aprobada», sin lo comercial (lo tapa la
 * base), cuando la OT salió de una cotización.
 */
export const PUESTOS_POR_CODIGO = ['SUPERVISOR_GENERAL', 'ALMACENERO', 'REQUERIMIENTOS'] as const

/** Los supervisores de área consultan la OT, sin trabajar en ella. */
const CONSULTA_DEL_SUPERVISOR = ['resumen', 'expediente', 'planos']

export function trabajaPorCodigo(perfil: Pick<PerfilSesion, 'rol'>): boolean {
  return (PUESTOS_POR_CODIGO as readonly string[]).includes(perfil.rol.codigo)
}

/** Adónde va quien trabaja por código si llega a una OT: lo que la reemplaza para su puesto. */
export function reemplazoDeLaOrden(perfil: Pick<PerfilSesion, 'rol'>): string {
  switch (perfil.rol.codigo) {
    case 'ALMACENERO':
      return '/seguimiento?vista=materiales'
    case 'REQUERIMIENTOS':
      return '/vehiculos'
    default:
      return '/seguimiento'
  }
}

/**
 * El colaborador de Diseño abre la OT solo para leer su PDF y anotar una
 * observación (observaciones de los colaboradores de Diseño, láminas 2 y 5,
 * 2026-12-07): sin pestañas, ni avance, etapas, cliente y unidad o datos del
 * trabajo. Su resumen es la tarjeta «Orden de trabajo» y nada más.
 */
export function soloVeLaOrdenEnPapel(perfil: Pick<PerfilSesion, 'rol'>): boolean {
  return perfil.rol.codigo === 'DISENO_COLABORADOR'
}

/**
 * El colaborador de Diseño pide material por OT: Requerimientos le abre la
 * lista de OT y, en cada una, lo pedido para ella, sin corregir ni anular
 * (observaciones de los colaboradores de Diseño, 2026-12-07, láminas 3 y 4).
 */
export function pideMaterialPorOt(perfil: { rol: { codigo: string } }) {
  return perfil.rol.codigo === 'DISENO_COLABORADOR'
}

/** Un mismo criterio para los enlaces de la OT y la entrada por URL.
 * La lectura de filas y archivos continúa sometida a RLS y al área asignada.
 */
export function seccionesDeOrden(
  perfil: Pick<PerfilSesion, 'permisos' | 'rol'>,
  orden?: { avance_del_codigo?: string | null; cotizacion_pdf_id?: string | null } | null,
): string[] {
  const tiene = (...permisos: string[]) =>
    perfil.rol.codigo === 'ADMIN' || permisos.some(p => perfil.permisos.includes(p))
  if (!tiene('ordenes.ver') || trabajaPorCodigo(perfil)) return []
  // La cotización aprobada va unida a su OT y la ve todo el que ve la OT, la
  // planta también (plan de las OT en el sistema, entrega 2): qué se vendió y
  // cuándo se aprobó. El precio y la forma de pago los tapa la base
  // (`cotizacion_aprobada_de_la_ot`). La OT sin cotización no la lleva.
  const conCotizacion = Boolean(orden?.cotizacion_pdf_id)
  if (perfil.rol.codigo === 'SUPERVISOR') {
    return conCotizacion ? [...CONSULTA_DEL_SUPERVISOR.slice(0, 1), 'cotizacion', ...CONSULTA_DEL_SUPERVISOR.slice(1)] : CONSULTA_DEL_SUPERVISOR
  }
  if (soloVeLaOrdenEnPapel(perfil)) return ['resumen']
  const tecnico = tiene('diseno.planos', 'diseno.revisar', 'diseno.subir_pdf', 'produccion.registrar', 'produccion.cualquier_area', 'supervision.general')
    || ['COMPRADOR', 'CALIDAD'].includes(perfil.rol.codigo)
  // En la OT de una cotización, Administración lleva la ficha de taller y ve
  // las etapas desde el código interno (Códigos internos › Ficha de taller y
  // Etapas), y los reportes del taller ya los aprueba Gerencia en Supervisión
  // (decisión de DKS, 2026-10-26; migración 20261026160000). La orden sin
  // cotización (garantía, trabajo directo) no tiene esa vista por código:
  // ahí conserva sus pestañas.
  const porCodigo = perfil.rol.codigo === 'ADMINISTRACION' && Boolean(orden?.avance_del_codigo)
  return [
    'resumen',
    ...(conCotizacion ? ['cotizacion'] : []),
    // El expediente lo ve quien ve la orden: cada bloque se lee con su propio
    // RLS, y el costo solo se pide con `costos.ver`.
    'expediente',
    // Los documentos de la OT juntos, con su vista previa (pedido 8 de
    // Administración, 2026-12-10): cada uno llega solo si el RLS lo deja ver.
    'documentos',
    ...(!porCodigo && tiene('ordenes.editar', 'produccion.ver', 'diseno.planos') ? ['ficha'] : []),
    ...(!porCodigo && tiene('ordenes.listar', 'produccion.ver') ? ['etapas'] : []),
    ...(tecnico ? ['planos'] : []),
    ...(tiene('diseno.planos', 'cotizaciones.costear', 'produccion.ver', 'requerimientos.ver') || tecnico ? ['materiales'] : []),
    ...(tiene('costos.ver', 'costos.registrar_gasto') ? ['costos'] : []),
    // Quien aprueba los reportes del taller (`produccion.aprobar_reportes`) los
    // revisa aquí: sin la pestaña, el aviso de «reportes por aprobar» no tenía
    // adónde llevarlo. Administración ya no los aprueba (2026-10-26).
    ...(!porCodigo && tiene('produccion.ver', 'diseno.planos', 'produccion.aprobar_reportes') ? ['actividades'] : []),
    'entrega',
    ...(tiene('produccion.ver') ? ['avance'] : []),
    'bitacora',
  ]
}
