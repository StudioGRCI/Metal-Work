import 'server-only'

import { cache } from 'react'

import type { Tono } from '@/components/ui/etiqueta-estado'
import { leerCuentasDelMenu, type CuentaDelMenu, type CuentasDelMenu, type LeerCuenta } from '@/lib/datos/cuentas-del-menu'
import { loQueLeTocaAlArea } from '@/lib/dominio/compras-del-area'
import { FILTRO_FALTA_EL_ACTA, conLasQueYaSalieron } from '@/lib/dominio/estado-de-la-ot'
import { FILTRO_COSTO_POR_CERRAR } from '@/lib/dominio/expediente'
import { esperaFactura } from '@/lib/dominio/finanzas'
import { DIAS_DE_AVISO_DEL_INFORME, JEFE_DE_AREA } from '@/lib/dominio/informes'
import { PERMISO_OTS_DE_MANTENIMIENTO, tieneTrabajoHoy } from '@/lib/dominio/mantenimiento'
import { pedidoPorUnArea } from '@/lib/dominio/metrado-rq'
import { devueltaEntera } from '@/lib/dominio/pago-de-boleta'
import { loTieneQuienAtiende, quienAtiende, tieneParaRecoger, tipoDeRequerimiento } from '@/lib/dominio/requerimientos'
import { esperaDeGerencia } from '@/lib/dominio/subcontratos'
import { esperaEtapas } from '@/lib/dominio/tiempos-entrega'
import { esDiaDeCambio } from '@/lib/dominio/tipo-de-cambio'
import { hoyLima, sumarDias } from '@/lib/format'
import { PERMISO_ENTRE_AREAS, rutasDeTrabajo } from '@/lib/navegacion'
import { apruebaSinOrden, cierraElCostoDeLaOt, editaComoRrhh, puede, type PerfilSesion } from '@/lib/sesion'

/**
 * Lo que espera a quien mira en cada módulo, en todo el sistema: los globos del
 * menú y de la barra del teléfono, y «Te toca» arriba del Dashboard, cada
 * cuenta con el enlace a donde se atiende (decisión 4 del plan de orden y
 * diseño, 2026-11-25: lo pendiente era una cifra más entre ocho o diez). Cada
 * cuenta se pide solo si el puesto tiene el permiso que la resuelve —a quien no
 * puede aprobar no se le cuentan reportes por aprobar— y la base las contesta
 * juntas, con el RLS de quien mira. Una cuenta que falle deja su ruta en
 * `sinComprobar` y el globo sale con «!»: nunca se presenta como si no hubiera
 * nada pendiente.
 */
export type PendientesGlobales = {
  /** Cuántos pendientes cuelgan de cada módulo del menú, por su ruta base. */
  porRuta: Record<string, number>
  /** Las rutas con alguna cuenta que no se pudo leer: su globo dice «!», no cero. */
  sinComprobar: string[]
  /** Cada cuenta con algo, con su texto: el Dashboard arma con ellas la cifra de lo que espera por el puesto. */
  tareas: TareaPendiente[]
  /** Las claves cuya cuenta no se pudo leer: la cifra del Dashboard que las suma no puede decir «nada por ahora». */
  clavesSinComprobar: string[]
}

/**
 * Lo que vale lo que espera, en cada moneda, para las cuentas que son dinero,
 * y cómo se dice junto al monto: «sin IGV» (compras), «con IGV» (lo por
 * facturar), lo que falta saber, o nada (la planilla, que no lleva IGV). Cada
 * cuenta lo dice: la tarjeta que lo muestra no lo adivina.
 */
export type MontoPendiente = { PEN: number; USD: number; rotulo?: string }

/**
 * Una fila de «Te toca». `ruta` es adónde lleva; `pantalla`, la del menú que
 * lleva su globo: la de la cuenta, aunque el enlace afine adónde ir (un código,
 * un mes). El Dashboard nombra la fila con esa pantalla cuando el enlace va a
 * una que no es un módulo.
 */
export type TareaPendiente = { clave: string; ruta: string; pantalla: string; tono: Tono; cantidad: number; texto: string; monto?: MontoPendiente }

/**
 * Cuántos hay; con `ruta`, el enlace afina adónde llevar (el mes del más
 * antiguo, por ejemplo); con `monto`, cuánto vale (DKS, 27/10/2026: toda la
 * matemática en porcentaje y costo); con `texto`, lo que la cuenta dice en vez
 * de su texto de siempre, cuando sabe algo más que cuántos son.
 */
type Contada = number | { cantidad: number; ruta?: string; monto?: MontoPendiente; texto?: string }

/**
 * Una cuenta que lleva el puesto, todavía sin contar: `lee` dice qué se le pide
 * a la base y `contar` saca de ahí cuántos son. Todas las del puesto van en una
 * sola consulta (`cuentas_de_mi_puesto`, migración 20270126101500): eran hasta
 * treinta, y se ponían en fila delante de lo que la persona abrió (supervisión
 * del 2026-12-23).
 *
 * Una cuenta nueva puede nacer con su propia consulta (`lee: []` y un `contar`
 * que espera), sin tocar esa función; pasa a ella cuando su migración salga.
 */
type TareaPorContar = {
  clave: string
  ruta: string
  tono: Tono
  texto: (n: number) => string
  lee: CuentaDelMenu[]
  contar: (leer: LeerCuenta) => Contada | Promise<Contada>
}

/** Cuenta con lo que la base contestó de una sola de sus cuentas, que es lo de casi todas. */
const de = <K extends CuentaDelMenu>(cuenta: K, contar: (dato: CuentasDelMenu[K]) => Contada): Pick<TareaPorContar, 'lee' | 'contar'> => ({
  lee: [cuenta],
  contar: (leer) => contar(leer(cuenta)),
})

/**
 * Pasado este rato no se le vuelve a preguntar a la base por las cuentas que no
 * alcanzó a dar: las que faltan salen con «!», en vez de «contando» sin fin.
 * Alcanza para dos cuentas trabadas (8 segundos cada una) sin que arrastren a las
 * demás, y con la última llamada queda por debajo de lo que espera el navegador
 * (`SE_ESPERA_MS`).
 */
const PREGUNTAR_HASTA_MS = 18_000

const rutaBase = (ruta: string) => ruta.split(/[?#]/)[0]

const enMonedas = <T,>(filas: T[], moneda: (f: T) => string | null, monto: (f: T) => number): MontoPendiente =>
  filas.reduce((m, f) => (moneda(f) === 'USD' ? { ...m, USD: m.USD + monto(f) } : { ...m, PEN: m.PEN + monto(f) }), { PEN: 0, USD: 0 })

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Pendientes que son de la persona y no de su puesto: se cuentan aunque su pantalla no esté en su menú de trabajo. */
const DE_CUALQUIER_PUESTO = new Set(['ssoma_acciones_vencidas', 'ssoma_acciones_abiertas', 'averias_por_confirmar', 'informes_mensuales_vencidos', 'informes_mensuales_por_vencer', 'evaluaciones_devueltas', 'entre_areas_te_toca', 'entre_areas_hiciste_seguir', 'cambios_de_cliente_por_enterarme', 'cambios_de_accesorios_por_enterarme'])

/**
 * A quién se le lista en «Te toca» lo que hizo seguir sin esperar a otra área:
 * a todo puesto menos al administrador, que no debe pasos, y a quien ve el
 * tablero «Entre áreas» entero, que lo tiene ahí. La usa también la ayuda de
 * «Te toca», para no prometerle esa fila a quien no la recibe.
 */
export const listaLoQueHizoSeguir = (perfil: PerfilSesion) => perfil.rol.codigo !== 'ADMIN' && !puede(perfil, PERMISO_ENTRE_AREAS)

/**
 * Las cuentas que lleva el puesto, sin contar ninguna: no pregunta nada a la
 * base. Con esto el menú dice «contando» en cada pantalla que lleva globo antes
 * de saber cuántos son (`rutasConCuenta`).
 */
const cuentasDelPuesto = cache(function cuentasDelPuesto(perfil: PerfilSesion): TareaPorContar[] {
  const hoy = hoyLima()

  const aprueba = puede(perfil, 'produccion.aprobar_reportes')
  const todoElTaller = aprueba || puede(perfil, 'produccion.cualquier_area')

  const tareas: TareaPorContar[] = []

  const tramitesMateriales = [
    { permiso: 'diseno.planos', campo: 'por_aprobar', texto: 'materiales propuestos por revisar', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.recibir', campo: 'por_revisar_stock', texto: 'solicitudes de materiales por revisar en Almacén', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.recibir', campo: 'por_recibir', texto: 'insumos comprados por recibir', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.despachar', campo: 'por_despachar', texto: 'materiales por despachar con foto', ruta: '/ordenes?estado=ABIERTAS' },
  ] as const
  for (const tramite of tramitesMateriales) {
    if (puede(perfil, tramite.permiso)) tareas.push({
      clave: tramite.campo, ruta: tramite.ruta, tono: 'aviso', texto: n => `${n} ${tramite.texto}`,
      ...de('materiales_de_la_ot', (m) => m[tramite.campo]),
    })
  }
  if (puede(perfil, 'diseno.revisar_informe')) tareas.push({
    clave: 'informe_EN_REVISION', ruta: '/diseno/informe-semanal', tono: 'aviso', texto: n => `${n} informes semanales por revisar`,
    ...de('informes_por_revisar', (n) => n),
  })

  // La gestión de compras (migración 20261015140000): Logística y el conductor
  // cuentan cosas distintas de la misma lista.

  // Logística: lo que Gerencia aprobó y todavía no está en la lista del conductor.
  if (puede(perfil, 'compras.programar_recojo')) tareas.push({
    clave: 'compras_por_programar', ruta: '/compras/gestion', tono: 'aviso',
    texto: n => plural(n, 'compra aprobada por programar con el conductor', 'compras aprobadas por programar con el conductor'),
    ...de('compras_en_gestion', (c) => c.por_programar),
  })

  // Contabilidad: las que ya tienen peso y esperan su guía de remisión. La carga
  // en Adquisiciones: la gestión ya no es suya (migración 20261020171000).
  if (puede(perfil, 'compras.guia_remision')) tareas.push({
    clave: 'guias_por_cargar', ruta: '/adquisiciones?situacion=guia', tono: 'aviso',
    texto: n => plural(n, 'guía de remisión por cargar', 'guías de remisión por cargar'),
    ...de('guias_por_emitir', (n) => n),
  })

  // El conductor de Logística: lo que Logística le programó o lleva en camino.
  if (puede(perfil, 'compras.recojo')) tareas.push({
    clave: 'compras_por_recoger', ruta: '/recojos', tono: 'aviso',
    texto: n => plural(n, 'compra por recoger o dejar en almacén', 'compras por recoger o dejar en almacén'),
    ...de('compras_en_gestion', (c) => c.por_recoger),
  })

  // El cambio de cliente de una OT que el puesto de quien mira todavía no marcó
  // «Enterado» (migración 20261226200000). Lo cuenta la base por el puesto: a
  // quien no trabaja esas unidades le da cero. Va en cualquier menú: el aviso
  // se abre desde la campana, y abrirlo ya lo da por leído.
  tareas.push({
    clave: 'cambios_de_cliente_por_enterarme', ruta: '/avisos', tono: 'aviso',
    texto: n => plural(n, 'cambio de cliente de una OT espera el «Enterado» de tu área', 'cambios de cliente de OT esperan el «Enterado» de tu área'),
    ...de('cambios_de_cliente', (c) => ({ cantidad: c.cantidad, ruta: c.cantidad > 0 && c.primero ? `/avisos/cambio-de-cliente/${c.primero}` : '/avisos' })),
  })

  // Lo mismo con los accesorios que Administración cambió con el taller ya
  // empezado (migración 20261229100000): cada cambio pide su «Enterado».
  tareas.push({
    clave: 'cambios_de_accesorios_por_enterarme', ruta: '/avisos', tono: 'aviso',
    texto: n => plural(n, 'cambio de accesorios de una OT espera el «Enterado» de tu área', 'cambios de accesorios de OT esperan el «Enterado» de tu área'),
    ...de('cambios_de_accesorios', (c) => ({ cantidad: c.cantidad, ruta: c.cantidad > 0 && c.primero ? `/avisos/cambio-de-accesorios/${c.primero}` : '/avisos' })),
  })

  // Requerimientos: lo que Almacén prestó de un código a otro y espera su RQ
  // de reposición (migración 20261212150000).
  if (puede(perfil, 'requerimientos.validar')) tareas.push({
    clave: 'prestamos_por_reponer', ruta: '/almacen/prestamos', tono: 'aviso',
    texto: n => plural(n, 'préstamo entre códigos sin su RQ de reposición', 'préstamos entre códigos sin su RQ de reposición'),
    ...de('prestamos_por_reponer', (n) => n),
  })

  // La OC de un área administrativa ya aprobada: le toca adjuntar su comprobante
  // y marcarla «Recibido» cuando llega (migración 20261204420000). El administrador
  // no es de ningún área que compre: la función lo rechaza y su menú llevaba «!» siempre.
  if (puede(perfil, 'compras.directa_area') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'compras_de_mi_area', ruta: '/compras/mi-area', tono: 'aviso',
    texto: n => plural(n, 'OC de tu área por recibir o sin su comprobante', 'OC de tu área por recibir o sin su comprobante'),
    ...de('compras_de_mi_area', (compras) =>
      compras.filter((c) => loQueLeTocaAlArea({
        aprobacion: c.aprobacion ?? '', recibida_en: c.recibida_en, comprobantes: Number(c.comprobantes ?? 0), con_factura: c.con_factura === true,
      }) !== null).length),
  })

  if (puede(perfil, 'cotizaciones.revisar')) {
    tareas.push({
      clave: 'pdf_por_revisar',
      ruta: '/cotizaciones/pdf?estado=POR_REVISAR',
      tono: 'aviso',
      texto: (n) => plural(n, 'cotización por revisar', 'cotizaciones por revisar'),
      ...de('cotizaciones_por_revisar', (n) => n),
    })
  }

  // Las que Gerencia aprobó y esperan su código interno y su OT: las carga
  // Administración (migración 20261027200000).
  if (puede(perfil, 'ordenes.crear')) {
    tareas.push({
      clave: 'pdf_sin_ot',
      ruta: '/cotizaciones/pdf?estado=APROBADA_SIN_OT',
      tono: 'acento',
      texto: (n) => plural(n, 'cotización aprobada que espera su OT', 'cotizaciones aprobadas que esperan OT'),
      ...de('cotizaciones_sin_ot', (n) => n),
    })
  }

  if (puede(perfil, 'ordenes.editar') && puede(perfil, 'clientes.ver')) {
    tareas.push({
      clave: 'ot_sin_cliente',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden sin cliente', 'órdenes sin cliente'),
      ...de('ordenes_abiertas', (o) => o.sin_cliente),
    })
  }

  if (puede(perfil, 'ordenes.aprobar')) {
    tareas.push({
      clave: 'ot_por_aprobar',
      ruta: '/ordenes?estado=BORRADOR',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden por aprobar', 'órdenes por aprobar'),
      ...de('ordenes_abiertas', (o) => o.por_aprobar),
    })
  }

  if (puede(perfil, 'ordenes.revisar_taller')) {
    tareas.push({
      clave: 'ot_del_taller',
      ruta: '/ordenes?estado=BORRADOR',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden abierta por el taller por revisar', 'órdenes abiertas por el taller por revisar'),
      ...de('ordenes_abiertas', (o) => o.del_taller),
    })
  }

  if (aprueba) {
    tareas.push({
      clave: 'reportes_por_aprobar',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'reporte por aprobar', 'reportes por aprobar'),
      ...de('reportes_por_aprobar', (n) => n),
    })
  } else if (puede(perfil, 'produccion.registrar')) {
    tareas.push({
      clave: 'mios_observados',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'peligro',
      texto: (n) => plural(n, 'reporte tuyo observado por corregir', 'reportes tuyos observados por corregir'),
      ...de('mis_reportes_observados', (n) => n),
    })
  }

  // Los de los trabajos sin orden van aparte: viven en otra pantalla, y
  // contarlos con los de las OT mandaba a buscarlos donde no están. Los ve
  // también Gerencia, que aprueba solo esos.
  if (apruebaSinOrden(perfil)) {
    tareas.push({
      clave: 'reportes_sin_orden_por_aprobar',
      ruta: '/avance/trabajos',
      tono: 'aviso',
      texto: (n) =>
        plural(n, 'reporte de un trabajo sin orden por aprobar', 'reportes de trabajos sin orden por aprobar'),
      ...de('reportes_sin_orden_por_aprobar', (n) => n),
    })
  }

  if (puede(perfil, 'produccion.registrar') && perfil.area_id && !todoElTaller) {
    tareas.push({
      clave: 'hojas_sin_reporte',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'hoja de tu área sin reporte de hoy', 'hojas de tu área sin reporte de hoy'),
      ...de('hojas_sin_reporte', (n) => n),
    })
  }

  // Las observaciones van a un área: el jefe las ve todas, cada área las suyas.
  if (todoElTaller || perfil.area_id) {
    tareas.push({
      clave: 'observaciones',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) =>
        `${plural(n, 'observación abierta', 'observaciones abiertas')}${todoElTaller ? '' : ' para tu área'}`,
      ...de('observaciones', (o) => (todoElTaller ? o.todas : o.de_mi_area)),
    })
  }

  if (puede(perfil, 'diseno.planos')) {
    tareas.push({
      clave: 'ot_sin_planos',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'acento',
      texto: (n) => plural(n, 'orden sin planos que desglosar', 'órdenes sin planos que desglosar'),
      ...de('ordenes_sin_planos', (n) => n),
    })
  }

  // Sin etapas con fecha no hay plan contra real ni
  // avance que medir: Diseño las define y Administración las programa.
  if (puede(perfil, 'diseno.planos')) {
    tareas.push({
      clave: 'ot_sin_etapas',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden sin etapas definidas', 'órdenes sin etapas definidas'),
      ...de('plan_de_etapas', (p) => p.sin_etapas),
    })
  }

  if (puede(perfil, 'ordenes.editar')) {
    tareas.push({
      clave: 'etapas_sin_programar',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden con etapas sin programar', 'órdenes con etapas sin programar'),
      ...de('plan_de_etapas', (p) => p.sin_programar),
    })
  }

  // Una OT terminada con el costo abierto sigue cambiando con cada factura que
  // llega: quien lo cierra lo firma para que quede la cifra con la que se
  // entregó. Le llega a quien lo puede cerrar, con las mismas llaves que
  // `cerrar_costo_ot` (migración 20261128100000): Administración y Costos y
  // Materiales. Antes pedía `costos.controlar_ot`, que Administración no tiene
  // (cierra por `ordenes.editar`): sin ninguna cuenta activa de Costos, no le
  // llegaba a nadie. Cuenta solo las que se cierran en el expediente y lleva a
  // esas mismas, también las entregadas y facturadas (`ordenesConCostoPorCerrar`).
  if (cierraElCostoDeLaOt(perfil)) {
    tareas.push({
      clave: 'costo_por_cerrar',
      ruta: `/ordenes?costo=${FILTRO_COSTO_POR_CERRAR}`,
      tono: 'aviso',
      texto: (n) => plural(n, 'orden terminada con el costo sin cerrar', 'órdenes terminadas con el costo sin cerrar'),
      ...de('costo_por_cerrar', (n) => n),
    })
  }

  // La evaluación de desempeño que un jefe envió y Recursos Humanos todavía no
  // recibe ni devuelve (la base además le avisa al enviarla; desde la migración
  // 20261215100000 la recibe RR. HH. y no Administración).
  if (puede(perfil, 'evaluaciones.recibir')) {
    tareas.push({
      clave: 'evaluaciones_por_recibir',
      ruta: '/diseno/evaluaciones',
      tono: 'aviso',
      texto: (n) => plural(n, 'evaluación de desempeño por recibir', 'evaluaciones de desempeño por recibir'),
      ...de('evaluaciones_por_recibir', (n) => n),
    })
  }
  // Y la que RR. HH. le devolvió a quien la hizo: espera que la corrija y la reenvíe.
  if (puede(perfil, ['diseno.evaluar', 'evaluaciones.evaluar'])) {
    tareas.push({
      clave: 'evaluaciones_devueltas',
      ruta: '/diseno/evaluaciones',
      tono: 'aviso',
      texto: (n) => plural(n, 'evaluación de desempeño devuelta para corregir', 'evaluaciones de desempeño devueltas para corregir'),
      ...de('evaluaciones_devueltas', (n) => n),
    })
  }

  // La planilla de taller de un mes que ya pasó, creada y sin cerrar: al
  // cerrarla, la diferencia entre el costo real de cada persona y lo que entró
  // por sus horas se reparte entre los códigos (migración 20261026210000).
  // Mientras siga en preparación, la mano de obra de esos códigos sale corta.
  // No cuenta la que todavía no se crea: la de un mes sin planilla no tiene
  // nada que cerrar hasta que RR. HH. la importe. Tampoco la de antes de
  // noviembre de 2026, que queda como registro (`planilla_ajuste_desde()`,
  // migración 20261026230000).
  if (puede(perfil, 'rrhh.gestionar_planillas')) {
    tareas.push({
      clave: 'planilla_por_cerrar',
      ruta: '/rrhh',
      tono: 'aviso',
      texto: (n) =>
        plural(n, 'planilla de taller por cerrar: su ajuste no entra a los códigos', 'planillas de taller por cerrar: su ajuste no entra a los códigos'),
      ...de('planillas_por_cerrar', (n) => n),
    })
  }

  // Un permiso de un día que ya pasó, sin justificar, descontar ni reportar, no
  // tiene ninguna consecuencia hasta que RR. HH. decida (migración 20261026200000).
  // Los de antes de octubre de 2026 solo se reportan: también cuentan.
  if (puede(perfil, 'rrhh.permisos')) {
    tareas.push({
      clave: 'permisos_sin_decidir',
      ruta: '/rrhh/permisos',
      tono: 'aviso',
      texto: (n) =>
        plural(n, 'permiso de un día pasado sin justificar, descontar ni reportar', 'permisos de días pasados sin justificar, descontar ni reportar'),
      ...de('permisos_sin_decidir', (n) => n),
    })
  }

  // Las que esperan a Tesorería o el acta: las terminadas y, desde la entrega 2
  // del plan de áreas independientes, las que ya salieron de la planta y siguen
  // sin su acta (las mismas que `ordenesQueEsperanElActa`). El enlace lleva a
  // ellas, con el filtro «Falta el acta»: con el de «Terminada», la que ya
  // salió quedaba contada y sin listar. Si alguna ya salió, la fila lo dice.
  // La garantía y el mantenimiento no se cuentan en ninguna de las tres: su OT
  // solo cambia de estado.
  const faltaElActa = `/ordenes?acta=${FILTRO_FALTA_EL_ACTA}`
  if (puede(perfil, 'tesoreria.liberar')) {
    tareas.push({
      clave: 'liberar',
      ruta: faltaElActa,
      tono: 'aviso',
      texto: (n) => plural(n, 'orden terminada espera la liberación de Tesorería', 'órdenes terminadas esperan la liberación de Tesorería'),
      ...de('ordenes_por_cerrar', (o) => ({
        cantidad: o.sin_liberar,
        texto: o.sin_liberar_ya_salieron > 0
          ? conLasQueYaSalieron(plural(o.sin_liberar, 'orden espera la liberación de Tesorería', 'órdenes esperan la liberación de Tesorería'), o.sin_liberar, o.sin_liberar_ya_salieron)
          : undefined,
      })),
    })
  }
  if (puede(perfil, 'ordenes.entregar')) {
    tareas.push({
      clave: 'acta',
      ruta: faltaElActa,
      tono: 'acento',
      texto: (n) => plural(n, 'orden liberada espera el acta de entrega', 'órdenes liberadas esperan el acta de entrega'),
      ...de('ordenes_por_cerrar', (o) => ({
        cantidad: o.liberadas,
        texto: o.liberadas_ya_salieron > 0
          ? conLasQueYaSalieron(plural(o.liberadas, 'orden liberada espera el acta de entrega', 'órdenes liberadas esperan el acta de entrega'), o.liberadas, o.liberadas_ya_salieron)
          : undefined,
      })),
    })
  }

  if (puede(perfil, 'ordenes.editar')) {
    tareas.push({
      clave: 'facturar',
      ruta: '/ordenes?estado=ENTREGADA',
      tono: 'neutro',
      texto: (n) => plural(n, 'orden entregada sin facturar', 'órdenes entregadas sin facturar'),
      // La entregada sin acta todavía no se factura (la base lo rechaza): esa
      // espera su acta, y se cuenta allí. Y a la garantía y al mantenimiento no
      // se les pide la factura mientras la regla 7 esté quitada: entregados, no
      // les falta nada.
      ...de('ordenes_por_cerrar', (o) => o.entregadas_por_facturar),
    })
  }

  if (puede(perfil, 'contabilidad.facturar')) {
    // La factura de venta y su cobro cuelgan del código interno (migración 20261015124000).
    // La cuenta es de unidades con su OT: la cotización de varias unidades lleva una factura por
    // unidad (migración 20261126998000). Mientras todas sean de una unidad se dice «cotización»,
    // como siempre; con alguna de varias a la vista, «unidad».
    tareas.push({
      clave: 'por_facturar',
      ruta: '/contabilidad/facturacion',
      tono: 'acento',
      texto: (n) => plural(n, 'cotización aprobada por facturar', 'cotizaciones aprobadas por facturar'),
      lee: ['facturacion', 'unidades_por_facturar'],
      contar: (leer) => {
        // La cuenta es la de la base; lo que vale sale de las mismas unidades que lista
        // Facturación: las que tienen su OT y no tienen factura vigente o están facturadas en
        // parte (Plan 10.1), por lo que les falta facturar de su parte, con IGV.
        const cantidad = leer('facturacion').por_facturar ?? 0
        let unidades: CuentasDelMenu['unidades_por_facturar']
        try {
          unidades = leer('unidades_por_facturar')
        } catch (e) {
          // El monto es un dato más: si la bandeja no se lee, el globo sigue con su cuenta.
          console.error('[pendientes] No se pudieron leer las unidades por facturar:', e)
          return cantidad
        }
        const porFacturar = unidades.filter((u) => esperaFactura({
          codigo: u.codigo, parte: u.parte, facturas: u.facturas ?? 0, facturado: u.facturado ?? 0, facturadoOtraMoneda: u.facturado_otra_moneda ?? 0,
        }))
        const texto = porFacturar.some((u) => (u.de ?? 1) > 1)
          ? plural(cantidad, 'unidad con su OT por facturar', 'unidades con su OT por facturar')
          : undefined
        // La bandeja trae las 300 más nuevas: si no son las mismas unidades que cuenta la base,
        // un monto corto mentiría; va solo la cuenta.
        if (porFacturar.length !== cantidad) return { cantidad, texto }
        // Como lo dice Facturación: «con IGV», o que falta confirmarlo si alguna no lo tiene.
        const sinConfirmar = porFacturar.some((u) => u.incluye_igv === null)
        return {
          cantidad,
          texto,
          monto: {
            ...enMonedas(porFacturar, (u) => u.moneda, (u) => Math.max(0, (u.parte ?? 0) - (u.facturado ?? 0))),
            rotulo: sinConfirmar ? 'falta confirmar si incluye IGV' : 'con IGV',
          },
        }
      },
    })
  }

  if (puede(perfil, 'tesoreria.registrar_cobros')) {
    tareas.push({
      clave: 'por_cobrar',
      ruta: '/tesoreria/por-cobrar',
      tono: 'acento',
      texto: (n) => plural(n, 'factura por cobrar', 'facturas por cobrar'),
      ...de('facturacion', (f) => f.por_cobrar ?? 0),
    })
  }

  // Las órdenes de servicio conformes que Tesorería no ha pagado (migración 20261015120000).
  if (puede(perfil, 'tesoreria.pagar_servicios')) {
    tareas.push({
      clave: 'servicios_por_pagar',
      ruta: '/tesoreria/pagos-de-servicio',
      tono: 'aviso',
      texto: (n) => plural(n, 'servicio conforme por pagar', 'servicios conformes por pagar'),
      ...de('servicios_por_pagar', (n) => n),
    })
  }

  // La salida de un vehículo de la planta (migración 20261016110000): Requerimientos
  // pide la revisión con la ficha cerrada y escaneada, y Tesorería la responde.
  if (puede(perfil, 'tesoreria.liberar') && puede(perfil, 'tesoreria.registrar_cobros')) {
    tareas.push({
      clave: 'salidas_por_revisar',
      ruta: '/tesoreria/por-cobrar',
      tono: 'aviso',
      texto: (n) => plural(n, 'salida de vehículo por revisar', 'salidas de vehículo por revisar'),
      ...de('salidas_por_revisar', (n) => n),
    })
  }
  if (puede(perfil, 'vehiculos.registrar')) {
    tareas.push({
      clave: 'salidas_observadas',
      ruta: '/vehiculos',
      tono: 'peligro',
      texto: (n) => plural(n, 'salida de vehículo observada por Tesorería', 'salidas de vehículo observadas por Tesorería'),
      ...de('salidas_observadas', (n) => n),
    })
  }

  if (puede(perfil, 'cotizaciones.crear')) {
    tareas.push({
      clave: 'pdf_rechazadas',
      ruta: '/cotizaciones/pdf?estado=RECHAZADA',
      tono: 'peligro',
      texto: (n) => plural(n, 'cotización tuya rechazada por corregir', 'cotizaciones tuyas rechazadas por corregir'),
      ...de('mis_cotizaciones_rechazadas', (n) => n),
    })
    // La venta que se reabrió: su OT pasó a otro comprador y allí se anuló. Espera
    // a que quien la registró diga si sigue o la cancele (migración 20261126988000).
    tareas.push({
      clave: 'pdf_ventas_reabiertas',
      ruta: '/cotizaciones/pdf?estado=APROBADA_SIN_OT&de=mias',
      tono: 'aviso',
      texto: (n) => plural(n, 'venta tuya que volvió a esperar su OT: decide si sigue', 'ventas tuyas que volvieron a esperar su OT: decide si siguen'),
      ...de('mis_ventas_reabiertas', (n) => n),
    })
  }

  // ── Lo que cada puesto atiende desde que el trabajo va por código interno ──

  // Gerencia: las compras y servicios que esperan su visto. Quién aprueba lo
  // decide la base con la regla de aprobación, como en la pantalla.
  tareas.push({
    clave: 'compras_por_aprobar', ruta: '/compras/aprobacion', tono: 'aviso',
    texto: n => plural(n, 'compra o servicio por aprobar', 'compras y servicios por aprobar'),
    ...de('compras_por_aprobar', (espera) => ({
      cantidad: espera.length,
      // En soles al cambio de su fecha, como la pantalla; sin cambio, en su moneda.
      monto: { ...enMonedas(espera, (d) => (d.monto_pen === null ? d.moneda : 'PEN'), (d) => Number(d.monto_pen ?? d.monto ?? 0)), rotulo: 'sin IGV' },
    })),
  })

  // El reporte diario lo validan Gerencia y RR. HH., cada uno su visto: a cada
  // uno se le cuentan los que esperan el suyo, de cualquier mes. El enlace abre
  // el mes del más antiguo, que es el primero que hay que validar.
  for (const visto of [
    // Gerencia va a «Falta Gerencia»: «Por validar» trae también los que ya
    // tienen su visto y esperan a RR. HH. RR. HH. no tiene filtro propio.
    { permiso: 'reporte_diario.validar_gerencia', clave: 'reportes_visto_gerencia_en', lado: 'gerencia', estado: 'falta-gerencia' },
    { permiso: 'reporte_diario.validar_rrhh', clave: 'reportes_visto_rrhh_en', lado: 'rrhh', estado: 'por-validar' },
  ] as const) {
    if (!puede(perfil, visto.permiso) || perfil.rol.codigo === 'ADMIN') continue
    tareas.push({
      clave: visto.clave,
      ruta: `/reportes-diarios?estado=${visto.estado}`,
      tono: 'aviso',
      texto: n => plural(n, 'reporte diario espera tu visto', 'reportes diarios esperan tu visto'),
      ...de('reportes_por_validar', (r) => {
        const primero = r[`${visto.lado}_desde`]
        return { cantidad: r[visto.lado], ruta: primero ? `/reportes-diarios?mes=${primero.slice(0, 7)}&estado=${visto.estado}` : undefined }
      }),
    })
  }

  // El supervisor: lo que Gerencia o RR. HH. le observó y el reporte de hoy.
  if (puede(perfil, 'reporte_diario.registrar') && perfil.rol.codigo !== 'ADMIN') {
    tareas.push({
      clave: 'reportes_observados', ruta: '/reportes-diarios?estado=observados', tono: 'peligro',
      texto: n => plural(n, 'reporte diario observado por corregir', 'reportes diarios observados por corregir'),
      ...de('mis_reportes_diarios', (r) => r.observados),
    })
    // Mantenimiento no trabaja unidades todos los días: se le pide el reporte
    // solo el día en que tiene el vehículo de una OT de mantenimiento en la
    // planta, sin pausa (plan «Las demás áreas», A.3). Lleva a su lista de OT,
    // donde cada tarjeta trae «Reportar el día» con su número ya puesto.
    const porOt = puede(perfil, PERMISO_OTS_DE_MANTENIMIENTO)
    // El domingo no se trabaja: no se le pide reporte.
    if (new Date(`${hoy}T12:00:00Z`).getUTCDay() !== 0) tareas.push({
      clave: 'reporte_de_hoy', ruta: porOt ? '/mantenimiento' : '/reportes-diarios', tono: 'acento',
      texto: () => 'Tu reporte diario de hoy todavía no está subido',
      lee: porOt ? ['mis_reportes_diarios', 'ots_de_mantenimiento'] : ['mis_reportes_diarios'],
      contar: (leer) => {
        if (leer('mis_reportes_diarios').de_hoy > 0) return 0
        if (!porOt) return 1
        return leer('ots_de_mantenimiento').some(tieneTrabajoHoy) ? 1 : 0
      },
    })
  }

  // Los planos que Diseño cargó para el área del supervisor y él no recibió.
  if (puede(perfil, 'codigos_internos.area') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'planos_por_recibir', ruta: '/planos?ver=por-recibir', tono: 'aviso',
    texto: n => plural(n, 'plano de tu área por recibir', 'planos de tu área por recibir'),
    ...de('planos_por_recibir', (n) => n),
  })

  // Los pasos de la ficha que esperan el V°B° de Supervisión de Producción o de
  // Maestranza (migración 20261129100000). La verificación llega con el trabajo
  // del área ya terminado, cuando el código está en «Terminados»: sin esta
  // cuenta no la veía nadie. Con un solo código, el enlace va directo a él.
  if (puede(perfil, 'codigos_internos.area') && perfil.rol.codigo === 'SUPERVISOR') tareas.push({
    clave: 'verificacion_por_marcar', ruta: '/planos', tono: 'aviso',
    texto: n => plural(n, 'paso de verificación espera tu V°B°', 'pasos de verificación esperan tu V°B°'),
    ...de('verificacion_por_marcar', (v) => ({
      cantidad: v.pasos,
      ruta: v.codigos === 1 && v.codigo
        ? `/seguimiento/codigo?${new URLSearchParams({ codigo: v.codigo, vista: 'verificacion' })}#seccion-elegida`
        : undefined,
    })),
  })

  const atiende = quienAtiende(perfil)

  // Requerimientos: el pedido de un área espera que lo valide antes de pasar a
  // Almacén (migración 20261201100000). ADMIN no: lo registra directo.
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'requerimientos.validar')) tareas.push({
    clave: 'rq_por_validar', ruta: '/requerimientos?ver=validar', tono: 'aviso',
    texto: n => plural(n, 'pedido de un área espera que lo valides', 'pedidos de las áreas esperan que los valides'),
    ...de('rq_por_validar', (n) => n),
  })
  if (atiende.recibe) tareas.push({
    clave: 'rq_por_revisar', ruta: '/requerimientos/atencion', tono: 'aviso',
    texto: n => plural(n, 'requerimiento por revisar insumo por insumo', 'requerimientos por revisar insumo por insumo'),
    // El que espera el visto de Requerimientos todavía no le toca a Almacén.
    ...de('rq_por_revisar', (n) => n),
  })
  // Quien registró el RQ escribe por qué un insumo se pasa del metrado: quien
  // lleva su tipo, y el supervisor que pide por unidad, solo los suyos.
  const sustentaDe = {
    OPERACION: puede(perfil, 'requerimientos.emitir'),
    ADMINISTRACION: puede(perfil, 'requerimientos.administracion'),
  }
  const sustentaLosSuyos = puede(perfil, 'requerimientos.area')
  // El colaborador de Diseño pide con `requerimientos.emitir`, pero sustenta solo los suyos (20261106100000).
  const soloLosSuyos = perfil.rol.codigo === 'DISENO_COLABORADOR'
  // Quien da el visto (Requerimientos, 20261203400000): el sustento del pedido de un área lo escribe quien
  // lo pidió; a él le toca autorizarlo, que es otra cuenta de más abajo.
  const daElVisto = puede(perfil, 'requerimientos.autorizar_metrado')
  const leTocaSustentar = (r: { estado: string; tipo: string | null; creado_por: string | null; validado_en: string | null }) =>
    (sustentaDe[tipoDeRequerimiento(r)] &&
      (!soloLosSuyos || r.creado_por === perfil.id) &&
      (!daElVisto || r.creado_por === perfil.id || !pedidoPorUnArea(r))) ||
    (sustentaLosSuyos && tipoDeRequerimiento(r) === 'OPERACION' && r.creado_por === perfil.id)
  if (perfil.rol.codigo !== 'ADMIN' && (sustentaDe.OPERACION || sustentaDe.ADMINISTRACION || sustentaLosSuyos)) tareas.push({
    clave: 'rq_por_sustentar', ruta: '/requerimientos?ver=sustentar', tono: 'peligro',
    texto: n => plural(n, 'requerimiento se pasa del metrado y espera tu sustento', 'requerimientos se pasan del metrado y esperan tu sustento'),
    ...de('rq_sin_sustento', (lista) => lista.filter(leTocaSustentar).length),
  })
  // Requerimientos (migración 20261203400000; antes, Diseño): lo que se pasa del metrado y ya tiene su sustento.
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'requerimientos.autorizar_metrado')) tareas.push({
    clave: 'rq_por_autorizar', ruta: '/requerimientos/metrado', tono: 'aviso',
    texto: n => plural(n, 'requerimiento pide más que el metrado y espera tu visto', 'requerimientos piden más que el metrado y esperan tu visto'),
    ...de('rq_por_autorizar', (n) => n),
  })
  // Lo que tiene su puesto después de la revisión del stock: a quien compra, lo
  // que falta comprar, programar o volver a traer; a Almacén, lo que llegó y
  // falta validar o dejar listo, y lo que ya salió del kardex y falta marcar
  // entregado. Lo que espera a Gerencia, al conductor o al área que lo recoge no
  // cuenta: es el mismo «N esperan por ti» de la bandeja (DKS, 2026-11-26). La
  // revisión va en su propia línea.
  const almacen = atiende.recibe || atiende.despacha
  const compra = atiende.compraDe.OPERACION || atiende.compraDe.ADMINISTRACION
  if (almacen || compra) tareas.push({
    clave: 'rq_te_esperan', ruta: '/requerimientos/atencion', tono: 'aviso',
    texto: n =>
      almacen && compra ? plural(n, 'requerimiento espera por ti', 'requerimientos esperan por ti')
      : almacen ? plural(n, 'requerimiento por validar, dejar listo o entregar espera por ti', 'requerimientos por validar, dejar listos o entregar esperan por ti')
      // Programar el recojo es solo de Logística: a la administradora, lo que falta comprar.
      // El RQ listo de su propia área también es suyo: lo recoge.
      : atiende.compraDe.OPERACION
        ? perfil.area_id
          ? plural(n, 'requerimiento por comprar, programar o recoger espera por ti', 'requerimientos por comprar, programar o recoger esperan por ti')
          : plural(n, 'requerimiento por comprar o programar espera por ti', 'requerimientos por comprar o programar esperan por ti')
        : perfil.area_id
          ? plural(n, 'requerimiento por comprar o recoger espera por ti', 'requerimientos por comprar o recoger esperan por ti')
          : plural(n, 'requerimiento por comprar espera por ti', 'requerimientos por comprar esperan por ti'),
    ...de('rq_en_camino', (grupos) =>
      grupos.filter((g) => loTieneQuienAtiende(g.espera, g, atiende, perfil.area_id ?? null)).reduce((suma, g) => suma + g.cuantos, 0)),
  })
  // Las notas de las entregas que Almacén todavía no responde (plan 2, entrega
  // 2.2): las cierra quien despacha (`atender_conformidad_salida`), y DKS
  // decidió que sumen en su globo, no solo en la campana. ADMIN no: la
  // bandeja no le ofrece «Responder» (`puede_atender` mira el permiso, no
  // `es_admin()`), y el globo no invita a lo que la pantalla no da.
  if (atiende.despacha && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'notas_por_responder', ruta: '/requerimientos/atencion', tono: 'peligro',
    texto: n => plural(n, 'nota de entrega por responder', 'notas de entrega por responder'),
    ...de('notas_por_responder', (n) => n),
  })
  // El supervisor recoge de Almacén lo que su área pidió. Cuenta lo mismo que
  // la lista a la que lleva (`?ver=recoger`): los RQ con algún insumo que ya
  // se puede recoger, aunque el resto siga en compra, no solo los que están
  // listos enteros.
  if (puede(perfil, 'reporte_diario.registrar') && perfil.area_id && perfil.rol.codigo !== 'ADMIN') {
    tareas.push({
      clave: 'rq_por_recoger', ruta: '/requerimientos?ver=recoger', tono: 'acento',
      texto: n => plural(n, 'requerimiento de tu área con algo para recoger en almacén', 'requerimientos de tu área con algo para recoger en almacén'),
      ...de('rq_de_mi_area', (lista) => lista.filter(tieneParaRecoger).length),
    })
  }

  // Almacén: lo que el conductor dejó y falta validar, y las salidas de materia
  // prima y EPP que esperan su formato firmado.
  if (puede(perfil, 'almacen.recibir')) tareas.push({
    clave: 'ingresos_por_validar', ruta: '/almacen/kardex', tono: 'aviso',
    texto: n => plural(n, 'compra dejada en almacén por validar', 'compras dejadas en almacén por validar'),
    ...de('ingresos_por_validar', (n) => n),
  })
  // Almacén: el material que Logística dio de alta porque no estaba en el catálogo y falta revisar.
  if (puede(perfil, 'almacen.recibir')) tareas.push({
    clave: 'materiales_por_revisar', ruta: '/almacen/kardex#materiales-por-revisar', tono: 'aviso',
    texto: n => plural(n, 'material nuevo de Logística por revisar', 'materiales nuevos de Logística por revisar'),
    ...de('materiales_por_revisar', (n) => n),
  })
  if (puede(perfil, 'almacen.despachar')) tareas.push({
    clave: 'salidas_por_cerrar', ruta: '/almacen/kardex', tono: 'aviso',
    texto: n => plural(n, 'salida espera su formato firmado', 'salidas esperan su formato firmado'),
    ...de('salidas_por_cerrar', (n) => n),
  })

  // Tesorería: las facturas de compra con saldo (las vencidas aparte), los
  // recibos por honorarios y las planillas diarias por pagar.
  if (puede(perfil, 'tesoreria.registrar_pagos')) {
    tareas.push({
      clave: 'facturas_vencidas', ruta: '/tesoreria/por-pagar', tono: 'peligro',
      texto: n => plural(n, 'factura de compra vencida por pagar', 'facturas de compra vencidas por pagar'),
      ...de('facturas_por_pagar', (f) => f.vencidas),
    })
    tareas.push({
      clave: 'facturas_por_pagar', ruta: '/tesoreria/por-pagar', tono: 'aviso',
      texto: n => plural(n, 'factura de compra por pagar', 'facturas de compra por pagar'),
      ...de('facturas_por_pagar', (f) => f.resto),
    })
    // Las OC con boleta, que Tesorería paga directo (migración 20261020210000);
    // la que tiene líneas sin precio espera a Logística, y la que trae su
    // comprobante o ya tiene su factura registrada se paga por ella, en las
    // facturas: ninguna se paga aquí. La que se pagó por su boleta y cuya
    // factura la dejó pagada de más (o va en otra moneda y no toma ese pago
    // sola) espera a Tesorería, que pide la devolución, la registra o la
    // descuenta de otra factura, o pasa la factura en otra moneda al cambio:
    // va aparte.
    tareas.push({
      clave: 'compras_con_boleta_pagadas_de_mas', ruta: '/tesoreria/por-pagar', tono: 'peligro',
      texto: n => plural(n, 'OC con boleta pagada de más o con factura en otra moneda', 'OC con boleta pagadas de más o con factura en otra moneda'),
      ...de('compras_con_boleta', (boletas) => boletas.filter((c) => Number(c.de_mas ?? 0) > 0 || c.otra_moneda).length),
    })
    tareas.push({
      clave: 'compras_con_boleta_por_pagar', ruta: '/tesoreria/por-pagar', tono: 'aviso',
      texto: n => plural(n, 'OC con boleta por pagar', 'OC con boleta por pagar'),
      ...de('compras_con_boleta', (boletas) =>
        // La que el proveedor devolvió entera no se debe hasta que la vuelva a cobrar.
        boletas.filter((c) => !c.cancelada && !c.sin_precio && !c.comprobante_en_camino && !c.factura && !devueltaEntera(c)).length),
    })
    // Las boletas de una parte de la OC que llega en partes (migración
    // 20261022200000): la OC con boleta que llegó en partes ya no sale arriba, y
    // sin esta cuenta solo las avisaba la notificación, una vez.
    tareas.push({
      clave: 'partes_con_boleta_por_pagar', ruta: '/tesoreria/por-pagar#partes-con-boleta', tono: 'aviso',
      texto: n => plural(n, 'boleta de una parte por pagar', 'boletas de una parte por pagar'),
      ...de('partes_con_boleta_por_pagar', (n) => n),
    })
  }
  // Las cuentas con un día anterior a hoy sin cerrar, como la cifra «Caja de hoy»
  // del Dashboard y el aviso «Días sin cerrar» de la caja: de todas las cuentas.
  if (puede(perfil, 'tesoreria.caja')) tareas.push({
    clave: 'cajas_sin_cerrar', ruta: '/tesoreria/caja-diaria', tono: 'aviso',
    texto: n => plural(n, 'cuenta con días sin cerrar', 'cuentas con días sin cerrar'),
    ...de('cajas_sin_cerrar', (n) => n),
  })
  if (puede(perfil, 'subcontratos.pagar')) tareas.push({
    clave: 'recibos_por_pagar', ruta: '/tesoreria/recibos-por-honorarios', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios por pagar', 'recibos por honorarios por pagar'),
    ...de('recibos_por_honorarios', (grupos) =>
      // El que espera a Gerencia (o que Gerencia observó) todavía no se puede pagar (migración 20261214100000).
      grupos.filter((g) => esperaDeGerencia(g.estado === null ? null : { estado: g.estado, costo_estado: g.costo_estado }) === null).reduce((suma, g) => suma + g.cuantos, 0)),
  })
  // Los recibos por honorarios del personal de la casa (pedido 14, migración 20261214200000):
  // Gerencia aprueba lo que carga RR. HH., RR. HH. contesta lo observado y Tesorería paga.
  // El conteo de cada uno se lee con su sesión: la política ya le deja ver solo lo suyo.
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) tareas.push({
    clave: 'rxh_personal_por_pagar', ruta: '/tesoreria/recibos-por-honorarios?de=personal', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios del personal por pagar', 'recibos por honorarios del personal por pagar'),
    ...de('recibos_del_personal', (r) => r.por_pagar),
  })
  // Los sueldos de la oficina que registró RR. HH. y Tesorería deposita (migración 20270124100000).
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) tareas.push({
    clave: 'sueldos_oficina_por_pagar', ruta: '/tesoreria/sueldos-oficina', tono: 'aviso',
    texto: n => plural(n, 'sueldo de la oficina por pagar', 'sueldos de la oficina por pagar'),
    ...de('sueldos_oficina_por_pagar', (n) => n),
  })
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'rrhh.aprobar_rxh')) tareas.push({
    clave: 'rxh_personal_por_aprobar', ruta: '/rrhh/recibos-por-honorarios?ver=por-aprobar', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios del personal por aprobar', 'recibos por honorarios del personal por aprobar'),
    ...de('recibos_del_personal', (r) => r.por_aprobar),
  })
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'rrhh.personal')) tareas.push({
    clave: 'rxh_personal_observados', ruta: '/rrhh/recibos-por-honorarios?ver=observados', tono: 'peligro',
    texto: n => plural(n, 'recibo por honorarios observado por Gerencia', 'recibos por honorarios observados por Gerencia'),
    ...de('recibos_del_personal', (r) => r.observados),
  })
  // Contabilidad contesta lo observado de los recibos que cargó ella (migración 20261227700000).
  if (perfil.rol.codigo !== 'ADMIN' && !puede(perfil, 'rrhh.personal') && puede(perfil, 'contabilidad.cargar_rxh')) tareas.push({
    clave: 'rxh_personal_observados_suyos', ruta: '/rrhh/recibos-por-honorarios?ver=observados', tono: 'peligro',
    texto: n => plural(n, 'recibo por honorarios que cargaste, observado por Gerencia', 'recibos por honorarios que cargaste, observados por Gerencia'),
    ...de('recibos_del_personal', (r) => r.observados_mios),
  })
  // El cambio del dólar (punto 09 de la supervisión, 2026-12-23): nadie se lo
  // pedía a quien lo registra. El recordatorio es de Contabilidad; Administración
  // también puede registrarlo, y ve los días que faltan en su pantalla (decisión
  // 21). El de hoy no se pide en fin de semana ni feriado; los días pasados
  // cuentan solo si algún documento en dólares los espera.
  if (puede(perfil, 'tesoreria.tipo_cambio') && perfil.rol.codigo === 'CONTABILIDAD') {
    tareas.push({
      clave: 'cambio_de_hoy', ruta: '/tesoreria/tipo-de-cambio', tono: 'aviso',
      texto: () => 'Falta el cambio del dólar de hoy',
      ...de('falta_el_cambio_de_hoy', (falta) => (falta && esDiaDeCambio(hoy) ? 1 : 0)),
    })
    tareas.push({
      clave: 'dias_sin_cambio', ruta: '/tesoreria/tipo-de-cambio#dias-sin-cambio', tono: 'aviso',
      texto: n => plural(n, 'día con documentos en dólares y sin su cambio', 'días con documentos en dólares y sin su cambio'),
      ...de('dias_sin_cambio', (n) => n),
    })
  }

  // Las órdenes de pago de tributos (migración 20261230601000): Gerencia aprueba
  // lo que emite Contabilidad, Tesorería paga (la vencida, aparte y en rojo) y
  // Contabilidad vuelve a emitir la rechazada. Sin el atajo del administrador:
  // no da ninguno de los tres pasos.
  if (perfil.permisos.includes('tributos.aprobar')) {
    tareas.push({
      clave: 'tributos_vencidos_por_aprobar', ruta: '/tributos?ver=por-aprobar', tono: 'peligro',
      texto: n => plural(n, 'orden de tributos vencida por aprobar', 'órdenes de tributos vencidas por aprobar'),
      ...de('tributos_por_aprobar', (t) => ({ cantidad: t.vencidas, monto: { PEN: t.monto_vencidas, USD: 0 } })),
    })
    tareas.push({
      clave: 'tributos_por_aprobar', ruta: '/tributos?ver=por-aprobar', tono: 'aviso',
      texto: n => plural(n, 'orden de pago de tributos por aprobar', 'órdenes de pago de tributos por aprobar'),
      ...de('tributos_por_aprobar', (t) => ({ cantidad: t.resto, monto: { PEN: t.monto_resto, USD: 0 } })),
    })
  }
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) {
    tareas.push({
      clave: 'tributos_vencidos', ruta: '/tributos?ver=por-pagar', tono: 'peligro',
      texto: n => plural(n, 'tributo vencido por pagar', 'tributos vencidos por pagar'),
      ...de('tributos_por_pagar', (t) => ({ cantidad: t.vencidas, monto: { PEN: t.monto_vencidas, USD: 0 } })),
    })
    tareas.push({
      clave: 'tributos_por_pagar', ruta: '/tributos?ver=por-pagar', tono: 'aviso',
      texto: n => plural(n, 'tributo por pagar', 'tributos por pagar'),
      ...de('tributos_por_pagar', (t) => ({ cantidad: t.resto, monto: { PEN: t.monto_resto, USD: 0 } })),
    })
  }
  if (perfil.permisos.includes('tributos.emitir')) tareas.push({
    clave: 'tributos_rechazados', ruta: '/tributos?ver=rechazadas', tono: 'peligro',
    texto: n => plural(n, 'orden de tributos rechazada por Gerencia', 'órdenes de tributos rechazadas por Gerencia'),
    ...de('tributos_rechazados', (n) => n),
  })
  // Gerencia aprueba el costo del subcontrato de mano de obra antes de que se pague (D4).
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'subcontratos.aprobar_costo')) tareas.push({
    clave: 'costos_de_subcontratos', ruta: '/subcontratos?tipo=MANO_OBRA&estado=costo', tono: 'aviso',
    texto: n => plural(n, 'costo de subcontrato por aprobar', 'costos de subcontratos por aprobar'),
    ...de('costos_de_subcontratos', (n) => n),
  })
  // RR. HH. responde lo que Gerencia observó del costo.
  if (puede(perfil, 'subcontratos.mano_obra')) tareas.push({
    clave: 'costos_observados', ruta: '/rrhh/subcontratos?estado=observado', tono: 'peligro',
    texto: n => plural(n, 'subcontrato con el costo observado por Gerencia', 'subcontratos con el costo observado por Gerencia'),
    ...de('costos_observados', (n) => n),
  })
  if (puede(perfil, 'planilla_diaria.pagar')) tareas.push({
    clave: 'planillas_por_pagar', ruta: '/planilla-diaria', tono: 'aviso',
    texto: n => plural(n, 'planilla diaria por pagar', 'planillas diarias por pagar'),
    ...de('planillas_por_pagar', (p) => ({ cantidad: p.cantidad, monto: { PEN: p.falta, USD: 0 } })),
  })

  // RR. HH.: las horas extras por decidir y lo que ya puede ir a la planilla diaria.
  if (puede(perfil, 'planilla_diaria.preparar')) {
    tareas.push({
      clave: 'extras_por_decidir', ruta: '/rrhh/horas-extras', tono: 'aviso',
      texto: n => plural(n, 'día con horas extras por decidir', 'días con horas extras por decidir'),
      ...de('extras_por_decidir', (n) => n),
    })
    tareas.push({
      clave: 'planilla_por_enviar', ruta: '/planilla-diaria', tono: 'acento',
      texto: n => plural(n, 'persona con horas por enviar a la planilla diaria', 'personas con horas por enviar a la planilla diaria'),
      ...de('planilla_por_enviar', (n) => n),
    })
  }

  // Contabilidad: la factura de una OC que se dio por pagada fuera espera que
  // diga si ya se pagó (migración 20261022175000); hasta entonces Tesorería no la paga.
  if (puede(perfil, 'adquisiciones.registrar')) tareas.push({
    clave: 'facturas_por_confirmar', ruta: '/adquisiciones?vista=por-confirmar', tono: 'aviso',
    texto: n => plural(n, 'factura espera que digas si su OC ya se pagó', 'facturas esperan que digas si su OC ya se pagó'),
    ...de('facturas_por_confirmar', (n) => n),
  })

  // Contabilidad: las compras que todavía no tienen su factura registrada.
  if (puede(perfil, 'adquisiciones.registrar')) tareas.push({
    clave: 'compras_sin_factura', ruta: '/adquisiciones?situacion=por-facturar', tono: 'aviso',
    texto: n => plural(n, 'compra sin factura registrada', 'compras sin factura registrada'),
    ...de('compras_sin_factura', (n) => n),
  })

  // Recursos Humanos reparte las etapas por área y mueve sus fechas (migración
  // 20261201300000): le esperan los códigos sin repartir y los vencidos. Diseño
  // ya no: las etapas las consulta.
  if (editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) {
    tareas.push({
      clave: 'codigos_sin_etapas_rrhh', ruta: '/rrhh/tiempos-de-entrega?ver=sin-etapas', tono: 'aviso',
      texto: n => plural(n, 'código sin etapas repartidas', 'códigos sin etapas repartidas'),
      ...de('tiempos_de_entrega', (t) =>
        t.sin_etapas.filter((g) => esperaEtapas({ etapas: 0, ...g })).reduce((suma, g) => suma + g.cuantos, 0)),
    })
    tareas.push({
      clave: 'codigos_vencidos_rrhh', ruta: '/rrhh/tiempos-de-entrega?ver=vencidos', tono: 'peligro',
      texto: n => plural(n, 'código con una etapa o la entrega vencida', 'códigos con una etapa o la entrega vencida'),
      ...de('tiempos_de_entrega', (t) => t.vencidos),
    })
  }

  // Supervisión general: los códigos con una etapa que pasó su fecha.
  if (puede(perfil, 'supervision.general')) {
    tareas.push({
      clave: 'etapas_vencidas_supervision.general', ruta: '/seguimiento?ver=vencidas', tono: 'peligro',
      texto: n => plural(n, 'código con etapas vencidas', 'códigos con etapas vencidas'),
      ...de('codigos_con_etapas_vencidas', (n) => n),
    })
  }

  // Averías (Plan 16.3): a Mantenimiento, las que esperan su atención; a quien
  // reportó, las que Mantenimiento cerró y esperan que diga si quedaron bien.
  // Sin esto, el circuito dependía de que la persona viera la campana.
  if (puede(perfil, 'averias.atender')) tareas.push({
    clave: 'averias_por_atender', ruta: '/averias', tono: 'peligro',
    texto: n => plural(n, 'avería por atender', 'averías por atender'),
    ...de('averias_por_atender', (n) => n),
  })
  // A quién le toca lo dice la base (`puede_confirmar`), con la regla de la
  // función que confirma: quien la reportó o, si ya no tiene cuenta, el
  // responsable del área o Mantenimiento (Plan 16.4).
  tareas.push({
    clave: 'averias_por_confirmar', ruta: '/averias', tono: 'aviso',
    texto: n => plural(n, 'avería cerrada espera que digas si quedó bien', 'averías cerradas esperan que digas si quedaron bien'),
    // Va en el menú de toda pantalla: la base cuenta solo las cerradas
    // (`averias_por_confirmar`), sin calcular todas las averías visibles.
    ...de('averias_por_confirmar', (n) => n),
  })

  // Entre áreas (plan de áreas conectadas pero independientes, entrega 1): el
  // paso que un documento no esperó y que debe este puesto, y lo que esta
  // cuenta hizo seguir y otra área todavía debe. A quién le toca lo dice la
  // base (`pendientes_entre_areas_de_mi_puesto`, con el permiso del paso que
  // falta), no el menú: por eso van en DE_CUALQUIER_PUESTO. Al administrador
  // no se le cuentan: no es un puesto que deba pasos.
  if (perfil.rol.codigo !== 'ADMIN') {
    tareas.push({
      clave: 'entre_areas_te_toca', ruta: '/entre-areas', tono: 'aviso',
      texto: n => plural(n, 'documento siguió sin tu paso y todavía lo espera', 'documentos siguieron sin tu paso y todavía lo esperan'),
      ...de('entre_areas', (e) => e.me_tocan),
    })
    // Lo que hizo seguir no espera por su puesto: va en tono neutro, para que
    // sepa que sigue abierto y tenga cómo volver a su lista, que no está en su
    // menú. A quien ve el tablero entero no se le suma: ahí lo tiene, y su
    // globo cuenta solo lo que espera su paso.
    if (listaLoQueHizoSeguir(perfil)) tareas.push({
      clave: 'entre_areas_hiciste_seguir', ruta: '/entre-areas#hiciste-seguir', tono: 'neutro',
      texto: n => plural(n, 'documento que hiciste seguir espera el paso de otra área', 'documentos que hiciste seguir esperan el paso de otra área'),
      ...de('entre_areas', (e) => e.hice_seguir),
    })
  }

  // Calidad (A.1): al área, lo que Calidad le observó y espera su corrección; a
  // Calidad, lo que el área dice que corrigió y espera su revisión. Cuál le toca
  // a quien mira lo dice la base (`puede_corregir`), con la misma regla que la
  // función que escribe; la cuenta del área no pide permiso, y solo corre si
  // `/calidad` está en el menú del puesto (abajo).
  if (puede(perfil, 'calidad.inspeccionar')) {
    tareas.push({
      clave: 'calidad_por_revisar', ruta: '/calidad', tono: 'aviso',
      texto: n => plural(n, 'corrección de calidad espera tu revisión', 'correcciones de calidad esperan tu revisión'),
      ...de('inspecciones_de_calidad', (c) => c.por_revisar),
    })
  } else {
    tareas.push({
      clave: 'calidad_por_corregir', ruta: '/calidad', tono: 'peligro',
      texto: n => plural(n, 'observación de calidad por corregir', 'observaciones de calidad por corregir'),
      ...de('inspecciones_de_calidad', (c) => c.por_corregir),
    })
  }
  // Garantías (A.2): a Administración, los reclamos que esperan su OT de
  // garantía (o otra, si la suya se anuló); a Calidad, los que tienen la
  // garantía terminada y esperan su causa. Cuál le toca a quien mira lo dice la
  // base (`puede_enlazar`, `puede_causa`), con la misma regla que la función que escribe.
  for (const paso of [
    { permiso: 'garantias.atender', campo: 'por_abrir_ot', clave: 'garantias_por_abrir_ot', uno: 'reclamo de garantía espera su OT', varios: 'reclamos de garantía esperan su OT' },
    { permiso: 'garantias.causa', campo: 'por_causa', clave: 'garantias_por_causa', uno: 'reclamo de garantía espera tu causa', varios: 'reclamos de garantía esperan tu causa' },
  ] as const) {
    if (!puede(perfil, paso.permiso)) continue
    tareas.push({
      clave: paso.clave, ruta: '/garantias', tono: 'aviso',
      texto: n => plural(n, paso.uno, paso.varios),
      ...de('reclamos_de_garantia', (g) => g[paso.campo]),
    })
  }
  // La unidad del reclamo que Ventas registró «por confirmar» (regla 4 de
  // «Entre áreas», entrega 6B), a Diseño. Con la regla en «Avisa» cada uno ya
  // tiene su pendiente de Entre áreas, que cuenta en «Te toca»: aquí van solo
  // los que no lo tienen (la regla en «Se quita» no abre pendiente ni avisa), para
  // no contar dos veces el mismo reclamo ni dejar a Diseño sin enterarse.
  if (puede(perfil, 'diseno.unidades')) {
    tareas.push({
      clave: 'garantias_unidades_por_confirmar', ruta: '/unidades#por-confirmar', tono: 'aviso',
      texto: n => plural(n, 'reclamo de garantía espera que confirmes su unidad', 'reclamos de garantía esperan que confirmes su unidad'),
      ...de('unidades_de_garantia_por_confirmar', (n) => n),
    })
  }
  // Trámites (plan «El puesto de Tramitador», entrega 1): a Gerencia, las
  // anulaciones que esperan su visto; a quien los lleva, los que pasaron su
  // fecha límite y los que la entidad observó. Cuál le toca a quien mira lo
  // dice la base (`puede_resolver_anulacion`, `puede_actualizar`), con la misma
  // regla que la función que escribe. El observado que además venció se cuenta
  // una vez, con los vencidos, que es lo más urgente.
  // El visto es de quien tiene el permiso: al administrador no se le cuenta, como en «Por decidir».
  if (puede(perfil, 'tramites.aprobar_anulacion') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'tramites_por_anular', ruta: '/tramites?vista=por-anular', tono: 'aviso',
    texto: n => plural(n, 'anulación de trámite espera tu visto', 'anulaciones de trámite esperan tu visto'),
    ...de('tramites', (t) => t.por_anular),
  })
  if (puede(perfil, 'tramites.gestionar')) {
    tareas.push({
      clave: 'tramites_vencidos', ruta: '/tramites?vista=vencidos', tono: 'peligro',
      texto: n => plural(n, 'trámite pasó su fecha límite', 'trámites pasaron su fecha límite'),
      ...de('tramites', (t) => t.vencidos),
    })
    tareas.push({
      clave: 'tramites_observados', ruta: '/tramites?vista=observados', tono: 'aviso',
      texto: n => plural(n, 'trámite observado por la entidad', 'trámites observados por la entidad'),
      ...de('tramites', (t) => t.observados),
    })
  }
  // SSOMA (15.2): las acciones correctivas a cargo de quien mira, que puede ser
  // cualquier cuenta; la política de `ssoma_acciones` le deja contar las suyas.
  // Las vencidas aparte y en rojo: son las que la pantalla pone arriba.
  for (const grupo of [
    { clave: 'ssoma_acciones_vencidas', tono: 'peligro', campo: 'vencidas', uno: 'acción correctiva vencida a tu cargo', varios: 'acciones correctivas vencidas a tu cargo' },
    { clave: 'ssoma_acciones_abiertas', tono: 'aviso', campo: 'abiertas', uno: 'acción correctiva a tu cargo', varios: 'acciones correctivas a tu cargo' },
  ] as const) {
    tareas.push({
      clave: grupo.clave, ruta: '/ssoma', tono: grupo.tono,
      texto: n => plural(n, grupo.uno, grupo.varios),
      ...de('mis_acciones_de_seguridad', (a) => a[grupo.campo]),
    })
  }
  // SSOMA: los reportes por clasificar y las acciones de otros que pasaron su fecha.
  if (puede(perfil, 'ssoma.gestionar')) {
    tareas.push({
      clave: 'ssoma_por_clasificar', ruta: '/ssoma', tono: 'aviso',
      texto: n => plural(n, 'reporte de seguridad por clasificar', 'reportes de seguridad por clasificar'),
      ...de('seguridad', (s) => s.por_clasificar),
    })
    // El clasificado sin ninguna acción viva: se quedaría quieto sin que nadie se entere.
    tareas.push({
      clave: 'ssoma_sin_accion', ruta: '/ssoma', tono: 'aviso',
      texto: n => plural(n, 'reporte clasificado sin acción', 'reportes clasificados sin acción'),
      ...de('seguridad', (s) => s.sin_accion),
    })
    tareas.push({
      clave: 'ssoma_vencidas_de_otros', ruta: '/ssoma?vista=acciones', tono: 'peligro',
      texto: n => plural(n, 'acción correctiva vencida por seguir', 'acciones correctivas vencidas por seguir'),
      ...de('seguridad', (s) => s.vencidas_de_otros),
    })
    // SSOMA (15.5): el equipo que Almacén ya entregó y nadie anotó a quién, y el EPP ya vencido.
    // Sin esto solo se veía entrando a la pantalla.
    tareas.push({
      clave: 'ssoma_epp_por_asignar', ruta: '/ssoma/epp?vista=salidas', tono: 'aviso',
      texto: n => plural(n, 'salida de EPP por anotar a quién le tocó', 'salidas de EPP por anotar a quién les tocó'),
      ...de('equipos_de_proteccion', (e) => e.por_asignar),
    })
    tareas.push({
      clave: 'ssoma_epp_vencidos', ruta: '/ssoma/epp', tono: 'peligro',
      texto: n => plural(n, 'equipo de protección vencido por renovar', 'equipos de protección vencidos por renovar'),
      ...de('equipos_de_proteccion', (e) => e.vencidos),
    })
  }

  // El informe mensual del jefe de área (plan de informes mensuales, entrega 2):
  // el que sigue en elaboración cuando faltan cinco días o menos para su día 5,
  // y aparte, en rojo, el que ya venció. Fuera de eso solo lo recordaba la
  // campana del día en que se abrió. Lo es de la persona, no del puesto: el jefe
  // de un área puede tener cualquier puesto.
  if (perfil.permisos.includes(JEFE_DE_AREA)) {
    const limite = sumarDias(hoy, DIAS_DE_AVISO_DEL_INFORME)
    tareas.push({
      clave: 'informes_mensuales_vencidos', ruta: '/mi-informe', tono: 'peligro',
      texto: n => plural(n, 'informe mensual vencido por enviar', 'informes mensuales vencidos por enviar'),
      ...de('mis_informes_mensuales', (vencen) => vencen.filter((dia) => dia < hoy).length),
    })
    tareas.push({
      clave: 'informes_mensuales_por_vencer', ruta: '/mi-informe', tono: 'aviso',
      texto: n => plural(n, 'informe mensual por enviar antes de su día 5', 'informes mensuales por enviar antes de su día 5'),
      ...de('mis_informes_mensuales', (vencen) => vencen.filter((dia) => dia >= hoy && dia <= limite).length),
    })
  }

  // Un pendiente se cuenta solo si su pantalla está en el menú del puesto: lo
  // que se resuelve donde el puesto ya no entra no es suyo. Así Supervisión,
  // Almacén y Requerimientos dejaron de ver lo que se resolvía en la OT (desde
  // el 2026-10-15), y Tesorería, Gerencia y Contabilidad tampoco lo ven. Lo
  // que el puesto solo consulta tampoco es suyo: Gerencia ve todas las áreas
  // desde el 2026-11-25, y sus globos siguen siendo lo que espera su visto.
  const enMenu = rutasDeTrabajo(perfil.permisos, perfil.rol.codigo === 'ADMIN', perfil.rol.codigo)
  // Salvo la acción correctiva a su cargo: SSOMA se la puede encargar a cualquier
  // cuenta, también a una que solo consulta `/ssoma` (Gerencia), y es suya igual.
  return tareas.filter((t) => DE_CUALQUIER_PUESTO.has(t.clave) || enMenu.has(rutaBase(t.ruta)))
})

/** Las rutas del menú que llevan globo en este puesto, se haya contado o no. */
export function rutasConCuenta(perfil: PerfilSesion): string[] {
  return [...new Set(cuentasDelPuesto(perfil).map((t) => rutaBase(t.ruta)))]
}

/**
 * Con `cache`: el layout lo lee para los globos y el Dashboard para «Te toca»,
 * en la misma carga, y las consultas se hacen una sola vez.
 */
export const pendientesGlobales = cache(async function pendientesGlobales(perfil: PerfilSesion): Promise<PendientesGlobales> {
  const suyas = cuentasDelPuesto(perfil)
  const leer = await leerCuentasDelMenu(suyas.flatMap((t) => t.lee), Date.now() + PREGUNTAR_HASTA_MS)

  const cuentas = await Promise.all(
    suyas.map(async (t) => {
      try {
        return await t.contar(leer)
      } catch (e) {
        console.error(`Pendientes: no se pudo contar «${t.clave}».`, e)
        return null
      }
    }),
  )

  const porRuta: Record<string, number> = {}
  const sinComprobar = new Set<string>()
  const clavesSinComprobar: string[] = []
  const conAlgo: TareaPendiente[] = []
  suyas.forEach((t, i) => {
    const cuenta = cuentas[i]
    if (cuenta === null) {
      sinComprobar.add(rutaBase(t.ruta))
      clavesSinComprobar.push(t.clave)
      return
    }
    const n = typeof cuenta === 'number' ? cuenta : cuenta.cantidad
    if (n <= 0) return
    const base = rutaBase(t.ruta)
    porRuta[base] = (porRuta[base] ?? 0) + n
    conAlgo.push({
      clave: t.clave,
      ruta: typeof cuenta === 'number' ? t.ruta : (cuenta.ruta ?? t.ruta),
      pantalla: base,
      tono: t.tono,
      cantidad: n,
      // Lo que la cuenta sabe decir mejor que su texto de siempre (que algunas ya salieron de la planta).
      texto: (typeof cuenta === 'number' ? undefined : cuenta.texto) ?? t.texto(n),
      monto: typeof cuenta === 'number' ? undefined : cuenta.monto,
    })
  })

  return { porRuta, sinComprobar: [...sinComprobar], tareas: conAlgo, clavesSinComprobar }
})
