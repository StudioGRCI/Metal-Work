import 'server-only'

import { cache } from 'react'

import type { Tono } from '@/components/ui/etiqueta-estado'
import { ordenesConCostoPorCerrar } from '@/lib/datos/costos-ot'
import { codigosDeDiseno, planosDeCodigo } from '@/lib/datos/diseno-codigos'
import { ordenesQueEsperanElActa, reglasDeLaOt } from '@/lib/datos/estado-de-la-ot'
import { unidadesDeCotizaciones } from '@/lib/datos/facturacion'
import { verificacionPorMarcar } from '@/lib/datos/ficha-ot'
import { comprasObservadasPorResolver } from '@/lib/datos/logistica'
import { codigosConOtSinPlanos, codigosConPlanoVencido } from '@/lib/datos/lo-que-debe-diseno'
import { facturasQueNoSePagan } from '@/lib/datos/lo-que-falta'
import { otsDeMantenimiento } from '@/lib/datos/mantenimiento'
import { recorridoDeRequerimientos } from '@/lib/datos/recorrido'
import { cargarRequerimientos } from '@/lib/datos/requerimientos'
import { planillaAjusteDesde } from '@/lib/datos/rrhh'
import { codigosConTiempos } from '@/lib/datos/tiempos-entrega'
import { diasSinCambio, faltaElCambioDe } from '@/lib/datos/tipo-de-cambio'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { loQueLeTocaAlArea } from '@/lib/dominio/compras-del-area'
import { FILTRO_FALTA_EL_ACTA, TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO, conLasQueYaSalieron, elEstadoSaleDeLoRegistrado } from '@/lib/dominio/estado-de-la-ot'
import { ESTADOS_ACTIVOS_OT } from '@/lib/dominio/estados'
import { FILTRO_COSTO_POR_CERRAR } from '@/lib/dominio/expediente'
import { DIAS_DE_AVISO_DEL_INFORME, JEFE_DE_AREA } from '@/lib/dominio/informes'
import { esperaFactura, totalConIgv } from '@/lib/dominio/finanzas'
import { esperaDeGerencia } from '@/lib/dominio/subcontratos'
import { PERMISO_OTS_DE_MANTENIMIENTO, tieneTrabajoHoy } from '@/lib/dominio/mantenimiento'
import { pedidoPorUnArea } from '@/lib/dominio/metrado-rq'
import { devueltaEntera } from '@/lib/dominio/pago-de-boleta'
import { estadoDePlanilla } from '@/lib/dominio/planilla-diaria'
import { ESTADOS_RQ_ABIERTOS, leTocaAtender, loTieneQuienAtiende, quienAtiende, tieneParaRecoger, tipoDeRequerimiento } from '@/lib/dominio/requerimientos'
import { esperaEtapas } from '@/lib/dominio/tiempos-entrega'
import { hoyLima, sumarDias } from '@/lib/format'
import { PERMISO_ENTRE_AREAS, rutasDeTrabajo } from '@/lib/navegacion'
import { apruebaSinOrden, cierraElCostoDeLaOt, compraComoLogistica, editaComoRrhh, puede, type PerfilSesion } from '@/lib/sesion'
import { unaVez } from '@/lib/datos/una-vez'
import { deAPocos } from '@/lib/de-a-pocos'
import { createClient } from '@/lib/supabase/server'

/**
 * Lo que espera a quien mira en cada módulo, en todo el sistema: los globos del
 * menú y de la barra del teléfono, y «Te toca» arriba del Dashboard, cada
 * cuenta con el enlace a donde se atiende (decisión 4 del plan de orden y
 * diseño, 2026-11-25: lo pendiente era una cifra más entre ocho o diez). Cada
 * cuenta se pide solo si el puesto tiene el permiso que la resuelve —a quien no
 * puede aprobar no se le cuentan reportes por aprobar— y cada una es un `count`
 * de cabecera sobre las vistas que ya existen, que el RLS filtra solo. Una
 * lectura que falle deja su ruta en `sinComprobar` y el globo sale con «!»:
 * nunca se presenta como si no hubiera nada pendiente.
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
type Cuenta = () => Promise<number | { cantidad: number; ruta?: string; monto?: MontoPendiente; texto?: string }>

/** Una cuenta que lleva el puesto, todavía sin contar. */
type TareaPorContar = { clave: string; ruta: string; tono: Tono; texto: (n: number) => string; contar: Cuenta }

/**
 * Cuántas cuentas van a la vez. Un puesto lleva hasta treinta, y todas juntas
 * se ponían en fila delante de lo que la persona abrió: la base del plan de hoy
 * atiende pocas consultas a la vez (supervisión del 2026-12-23).
 */
const CUENTAS_A_LA_VEZ = 5

/**
 * Pasado este rato no empieza ninguna cuenta más: con la base sin contestar,
 * cada una espera sus 8 s y de a cinco serían casi un minuto de «contando». Las
 * que faltan salen con «!», y la base deja de recibir más preguntas.
 */
const EMPEZAR_HASTA_MS = 12_000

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
const cuentasDelPuesto = cache(async function cuentasDelPuesto(perfil: PerfilSesion): Promise<TareaPorContar[]> {
  const supabase = await createClient()
  const hoy = hoyLima()

  const cabeza = async (consulta: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count, error } = await consulta
    if (error) throw new Error('No se pudo consultar el pendiente.')
    return count ?? 0
  }

  const aprueba = puede(perfil, 'produccion.aprobar_reportes')
  const todoElTaller = aprueba || puede(perfil, 'produccion.cualquier_area')

  const tareas: TareaPorContar[] = []

  const tramitesMateriales = [
    { permiso: 'diseno.planos', campo: 'por_aprobar', uno: 'material propuesto por revisar', varios: 'materiales propuestos por revisar', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.recibir', campo: 'por_revisar_stock', uno: 'solicitud de materiales por revisar en Almacén', varios: 'solicitudes de materiales por revisar en Almacén', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.recibir', campo: 'por_recibir', uno: 'insumo comprado por recibir', varios: 'insumos comprados por recibir', ruta: '/ordenes?estado=ABIERTAS' },
    { permiso: 'almacen.despachar', campo: 'por_despachar', uno: 'material por despachar con foto', varios: 'materiales por despachar con foto', ruta: '/ordenes?estado=ABIERTAS' },
  ]
  for (const tramite of tramitesMateriales) {
    if (puede(perfil, tramite.permiso)) tareas.push({
      clave: tramite.campo, ruta: tramite.ruta, tono: 'aviso', texto: n => plural(n, tramite.uno, tramite.varios),
      contar: () => cabeza(supabase.from('v_pendientes_materiales').select('detalle_id', { count: 'exact', head: true }).eq(tramite.campo, true)),
    })
  }
  for (const tramite of [
    { permiso: 'diseno.revisar_informe', estado: 'EN_REVISION', uno: 'informe semanal por revisar', varios: 'informes semanales por revisar' },
  ]) {
    if (puede(perfil, tramite.permiso)) tareas.push({
      clave: `informe_${tramite.estado}`, ruta: '/diseno/informe-semanal', tono: 'aviso', texto: n => plural(n, tramite.uno, tramite.varios),
      contar: () => cabeza(supabase.from('diseno_informes').select('id', { count: 'exact', head: true }).eq('estado', tramite.estado)),
    })
  }

  // La gestión de compras (migración 20261015140000): Logística y el conductor
  // cuentan cosas distintas de la misma lista, que se lee una vez.
  async function enGestion() {
    const { data, error } = await unaVez('compras_en_gestion')
    if (error) throw new Error('No se pudo consultar el pendiente.')
    return data ?? []
  }

  // Logística: lo que Gerencia aprobó y todavía no está en la lista del conductor.
  if (puede(perfil, 'compras.programar_recojo')) tareas.push({
    clave: 'compras_por_programar', ruta: '/compras/gestion', tono: 'aviso',
    texto: n => plural(n, 'compra aprobada por programar con el conductor', 'compras aprobadas por programar con el conductor'),
    contar: async () => (await enGestion()).filter((c) => c.recojo === 'POR_RECOGER' && !c.en_lista).length,
  })

  // Lo que Almacén recibió anotando que faltó o llegó mal: las de planta las
  // resuelve Logística, y las de un RQA, Administración, que es quien las compra.
  if (compraComoLogistica(perfil) || puede(perfil, 'compras.crear')) {
    const de = compraComoLogistica(perfil) ? 'planta' : 'oficina'
    tareas.push({
      clave: 'compras_observadas', ruta: `/compras/ordenes?de=${de}&ver=observadas`, tono: 'peligro',
      texto: n => plural(n, 'compra observada por Almacén', 'compras observadas por Almacén'),
      contar: () => comprasObservadasPorResolver(de),
    })
  }

  // Contabilidad: las que ya tienen peso y esperan su guía de remisión. La carga
  // en Adquisiciones: la gestión ya no es suya (migración 20261020171000).
  if (puede(perfil, 'compras.guia_remision')) tareas.push({
    clave: 'guias_por_cargar', ruta: '/adquisiciones?situacion=guia', tono: 'aviso',
    texto: n => plural(n, 'guía de remisión por cargar', 'guías de remisión por cargar'),
    contar: async () => {
      const { data, error } = await supabase.rpc('guias_por_emitir')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).length
    },
  })

  // El conductor de Logística: lo que Logística le programó o lleva en camino.
  if (puede(perfil, 'compras.recojo')) tareas.push({
    clave: 'compras_por_recoger', ruta: '/recojos', tono: 'aviso',
    texto: n => plural(n, 'compra por recoger o dejar en almacén', 'compras por recoger o dejar en almacén'),
    contar: async () => (await enGestion()).filter((c) => c.recojo === 'EN_RECOJO' || c.recojo === 'RECOGIDO' || (c.recojo === 'POR_RECOGER' && c.en_lista)).length,
  })

  // El cambio de cliente de una OT que el puesto de quien mira todavía no marcó
  // «Enterado» (migración 20261226200000). Lo cuenta la base por el puesto: a
  // quien no trabaja esas unidades le da cero. Va en cualquier menú: el aviso
  // se abre desde la campana, y abrirlo ya lo da por leído.
  tareas.push({
    clave: 'cambios_de_cliente_por_enterarme', ruta: '/avisos', tono: 'aviso',
    texto: n => plural(n, 'cambio de cliente de una OT espera el «Enterado» de tu área', 'cambios de cliente de OT esperan el «Enterado» de tu área'),
    contar: async () => {
      const { data, error } = await supabase.rpc('cambios_de_cliente_por_enterarme')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      const fila = (data ?? [])[0]
      const cantidad = fila?.cantidad ?? 0
      return { cantidad, ruta: cantidad > 0 && fila?.primero ? `/avisos/cambio-de-cliente/${fila.primero}` : '/avisos' }
    },
  })

  // Lo mismo con los accesorios que Administración cambió con el taller ya
  // empezado (migración 20261229100000): cada cambio pide su «Enterado».
  tareas.push({
    clave: 'cambios_de_accesorios_por_enterarme', ruta: '/avisos', tono: 'aviso',
    texto: n => plural(n, 'cambio de accesorios de una OT espera el «Enterado» de tu área', 'cambios de accesorios de OT esperan el «Enterado» de tu área'),
    contar: async () => {
      const { data, error } = await supabase.rpc('cambios_de_accesorios_por_enterarme')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      const fila = (data ?? [])[0]
      const cantidad = fila?.cantidad ?? 0
      return { cantidad, ruta: cantidad > 0 && fila?.primero ? `/avisos/cambio-de-accesorios/${fila.primero}` : '/avisos' }
    },
  })

  // Requerimientos: lo que Almacén prestó de un código a otro y espera su RQ
  // de reposición (migración 20261212150000).
  if (puede(perfil, 'requerimientos.validar')) tareas.push({
    clave: 'prestamos_por_reponer', ruta: '/almacen/prestamos', tono: 'aviso',
    texto: n => plural(n, 'préstamo entre códigos sin su RQ de reposición', 'préstamos entre códigos sin su RQ de reposición'),
    contar: async () => {
      const { count, error } = await supabase.from('prestamos_entre_codigos')
        .select('id', { count: 'exact', head: true }).eq('estado', 'PENDIENTE')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return count ?? 0
    },
  })

  // La OC de un área administrativa ya aprobada: le toca adjuntar su comprobante
  // y marcarla «Recibido» cuando llega (migración 20261204420000). El administrador
  // no es de ningún área que compre: la función lo rechaza y su menú llevaba «!» siempre.
  if (puede(perfil, 'compras.directa_area') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'compras_de_mi_area', ruta: '/compras/mi-area', tono: 'aviso',
    texto: n => plural(n, 'OC de tu área por recibir o sin su comprobante', 'OC de tu área por recibir o sin su comprobante'),
    contar: async () => {
      const { data, error } = await unaVez('compras_de_mi_area')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).filter((c) => loQueLeTocaAlArea({
        aprobacion: c.aprobacion ?? '', recibida_en: c.recibida_en, comprobantes: Number(c.comprobantes ?? 0), con_factura: c.con_factura === true,
      }) !== null).length
    },
  })

  if (puede(perfil, 'cotizaciones.revisar')) {
    tareas.push({
      clave: 'pdf_por_revisar',
      ruta: '/cotizaciones/pdf?estado=POR_REVISAR',
      tono: 'aviso',
      texto: (n) => plural(n, 'cotización por revisar', 'cotizaciones por revisar'),
      contar: () =>
        // La archivada ya no espera a nadie (migración 20261210600000).
        cabeza(supabase.from('v_cotizaciones_pdf').select('id', { count: 'exact', head: true }).eq('estado', 'POR_REVISAR').is('archivada_en', null)),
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
      contar: () =>
        cabeza(
          supabase
            .from('v_cotizaciones_pdf')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'APROBADA')
            .is('archivada_en', null)
            // Le falta alguna OT: una por unidad (migración 20261126760000).
            .gt('ordenes_faltantes', 0),
        ),
    })
  }

  if (puede(perfil, 'ordenes.editar') && puede(perfil, 'clientes.ver')) {
    tareas.push({
      clave: 'ot_sin_cliente',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden sin cliente', 'órdenes sin cliente'),
      contar: () =>
        cabeza(
          supabase
            .from('ordenes_trabajo')
            .select('id', { count: 'exact', head: true })
            .is('cliente_id', null)
            .in('estado', [...ESTADOS_ACTIVOS_OT, 'BORRADOR']),
        ),
    })
  }

  if (puede(perfil, 'ordenes.aprobar')) {
    tareas.push({
      clave: 'ot_por_aprobar',
      ruta: '/ordenes?estado=BORRADOR',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden por aprobar', 'órdenes por aprobar'),
      contar: () =>
        cabeza(
          supabase
            .from('ordenes_trabajo')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'BORRADOR')
            .eq('abierta_en_taller', false),
        ),
    })
  }

  if (puede(perfil, 'ordenes.revisar_taller')) {
    tareas.push({
      clave: 'ot_del_taller',
      ruta: '/ordenes?estado=BORRADOR',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden abierta por el taller por revisar', 'órdenes abiertas por el taller por revisar'),
      contar: () =>
        cabeza(
          supabase
            .from('ordenes_trabajo')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'BORRADOR')
            .eq('abierta_en_taller', true),
        ),
    })
  }

  if (aprueba) {
    tareas.push({
      clave: 'reportes_por_aprobar',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'reporte por aprobar', 'reportes por aprobar'),
      contar: async () => {
        const [hoja, foto] = await Promise.all([
          cabeza(supabase.from('v_ot_avance_diario').select('id', { count: 'exact', head: true }).eq('revision', 'PENDIENTE')),
          cabeza(supabase.from('ot_avance_resumen').select('id', { count: 'exact', head: true }).eq('revision', 'PENDIENTE')),
        ])
        return hoja + foto
      },
    })
  } else if (puede(perfil, 'produccion.registrar')) {
    tareas.push({
      clave: 'mios_observados',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'peligro',
      texto: (n) => plural(n, 'reporte tuyo observado por corregir', 'reportes tuyos observados por corregir'),
      contar: async () => {
        const [hoja, foto, flota] = await Promise.all([
          cabeza(
            supabase
              .from('v_ot_avance_diario')
              .select('id', { count: 'exact', head: true })
              .eq('revision', 'OBSERVADO')
              .eq('reportado_por', perfil.id),
          ),
          cabeza(
            supabase
              .from('ot_avance_resumen')
              .select('id', { count: 'exact', head: true })
              .eq('revision', 'OBSERVADO')
              .eq('registrado_por', perfil.id),
          ),
          cabeza(
            supabase
              .from('v_flota_avance_diario')
              .select('id', { count: 'exact', head: true })
              .eq('revision', 'OBSERVADO')
              .eq('registrado_por', perfil.id),
          ),
        ])
        return hoja + foto + flota
      },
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
      contar: () =>
        cabeza(supabase.from('v_flota_avance_diario').select('id', { count: 'exact', head: true }).eq('revision', 'PENDIENTE')),
    })
  }

  if (puede(perfil, 'produccion.registrar') && perfil.area_id && !todoElTaller) {
    const area = perfil.area_id
    tareas.push({
      clave: 'hojas_sin_reporte',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'hoja de tu área sin reporte de hoy', 'hojas de tu área sin reporte de hoy'),
      contar: async () => {
        const { data, error } = await supabase
          .from('v_ot_avance_areas')
          .select('ultimo_reporte, orden_estado')
          .eq('area_id', area)
          .in('orden_estado', [...ESTADOS_ACTIVOS_OT])
          .limit(200)
        if (error) throw new Error('No se pudo leer el avance por área.')
        return (data ?? []).filter((h) => !h.ultimo_reporte || h.ultimo_reporte < hoy).length
      },
    })
  }

  // Las observaciones van a un área: el jefe las ve todas, cada área las suyas.
  if (todoElTaller || perfil.area_id) {
    const area = perfil.area_id
    tareas.push({
      clave: 'observaciones',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) =>
        `${plural(n, 'observación abierta', 'observaciones abiertas')}${todoElTaller ? '' : ' para tu área'}`,
      contar: () => {
        let consulta = supabase.from('v_ot_observaciones').select('id', { count: 'exact', head: true }).eq('abierta', true)
        if (!todoElTaller && area) consulta = consulta.eq('area_id', area)
        return cabeza(consulta)
      },
    })
  }

  // Los planos que Diseño debe, por código interno. Se contaban los del flujo
  // anterior de la OT (`ot_planos`) y toda OT nueva salía como «sin planos». La
  // cuenta es la de la pastilla adonde lleva cada enlace.
  if (puede(perfil, 'diseno.planos') && puede(perfil, 'diseno.codigos')) {
    tareas.push({
      clave: 'planos_vencidos',
      ruta: '/diseno/planos?ver=vencidos',
      tono: 'peligro',
      texto: (n) => plural(n, 'código con un plano vencido', 'códigos con un plano vencido'),
      contar: async () => (await codigosConPlanoVencido()).size,
    })
    tareas.push({
      clave: 'ot_sin_planos',
      ruta: '/diseno/planos?ver=ot-sin-planos',
      tono: 'acento',
      texto: (n) => plural(n, 'OT abierta sin planos', 'OT abiertas sin planos'),
      contar: async () => (await codigosConOtSinPlanos()).size,
    })
  }

  // Sin etapas con fecha no hay plan contra real ni
  // avance que medir: Diseño las define y Administración las programa. Las dos
  // cuentas salen de la misma lectura.
  const planDeEtapas = (() => {
    let lectura: Promise<{ sinEtapas: number; sinProgramar: number }> | null = null
    return () =>
      (lectura ??= (async () => {
        const { data: ordenes, error } = await supabase
          .from('ordenes_trabajo')
          .select('id')
          .in('estado', [...ESTADOS_ACTIVOS_OT])
          .eq('plan_etapas_manual', true)
          .limit(500)
        if (error) throw new Error('No se pudieron leer las órdenes.')
        const ids = (ordenes ?? []).map((o) => o.id)
        if (ids.length === 0) return { sinEtapas: 0, sinProgramar: 0 }
        const { data: etapas, error: errorEtapas } = await supabase
          .from('ot_etapas')
          .select('orden_id, estado, fecha_inicio_programada, fecha_fin_programada')
          .in('orden_id', ids)
        if (errorEtapas) throw new Error('No se pudieron leer las etapas.')
        const conEtapas = new Set((etapas ?? []).map((e) => e.orden_id))
        const sinProgramar = new Set(
          (etapas ?? [])
            .filter((e) => e.estado !== 'OMITIDA' && (!e.fecha_inicio_programada || !e.fecha_fin_programada))
            .map((e) => e.orden_id),
        )
        return { sinEtapas: ids.filter((id) => !conEtapas.has(id)).length, sinProgramar: sinProgramar.size }
      })())
  })()

  if (puede(perfil, 'diseno.planos')) {
    tareas.push({
      clave: 'ot_sin_etapas',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden sin etapas definidas', 'órdenes sin etapas definidas'),
      contar: async () => (await planDeEtapas()).sinEtapas,
    })
  }

  if (puede(perfil, 'ordenes.editar')) {
    tareas.push({
      clave: 'etapas_sin_programar',
      ruta: '/ordenes?estado=ABIERTAS',
      tono: 'aviso',
      texto: (n) => plural(n, 'orden con etapas sin programar', 'órdenes con etapas sin programar'),
      contar: async () => (await planDeEtapas()).sinProgramar,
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
      contar: async () => (await ordenesConCostoPorCerrar()).length,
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
      contar: () => cabeza(supabase.from('diseno_evaluaciones').select('id', { count: 'exact', head: true }).eq('estado', 'ENVIADA')),
    })
  }
  // Y la que RR. HH. le devolvió a quien la hizo: espera que la corrija y la reenvíe.
  if (puede(perfil, ['diseno.evaluar', 'evaluaciones.evaluar'])) {
    tareas.push({
      clave: 'evaluaciones_devueltas',
      ruta: '/diseno/evaluaciones',
      tono: 'aviso',
      texto: (n) => plural(n, 'evaluación de desempeño devuelta para corregir', 'evaluaciones de desempeño devueltas para corregir'),
      contar: () =>
        cabeza(
          supabase.from('diseno_evaluaciones').select('id', { count: 'exact', head: true }).eq('estado', 'OBSERVADA').eq('evaluador_id', perfil.id),
        ),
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
    const esteMes = `${hoy.slice(0, 7)}-01`
    tareas.push({
      clave: 'planilla_por_cerrar',
      ruta: '/rrhh',
      tono: 'aviso',
      texto: (n) =>
        plural(n, 'planilla de taller por cerrar: su ajuste no entra a los códigos', 'planillas de taller por cerrar: su ajuste no entra a los códigos'),
      contar: async () => {
        const desde = await planillaAjusteDesde()
        const { count, error } = await supabase
          .from('planillas')
          .select('id', { count: 'exact', head: true })
          .eq('tipo', 'TALLER')
          .eq('moneda', 'PEN')
          .eq('estado', 'BORRADOR')
          .gte('periodo', desde)
          .lt('periodo', esteMes)
        if (error) throw new Error('No se pudo leer la planilla.')
        return count ?? 0
      },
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
      contar: async () => {
        const { data, error } = await unaVez('rrhh_permisos_con_estado')
        if (error) throw new Error('No se pudieron leer los permisos.')
        return (data ?? []).filter((p) => p.fecha && p.fecha < hoy && Number(p.por_justificar ?? 0) > 0 && !p.reportado && !p.anulado_en).length
      },
    })
  }

  // Las que esperan a Tesorería o el acta: las terminadas y, desde la entrega 2
  // del plan de áreas independientes, las que ya salieron de la planta y siguen
  // sin su acta (`ordenesQueEsperanElActa`, que se lee una vez por pedido y solo
  // si alguna de estas tareas queda en el menú del puesto). El enlace lleva a
  // las mismas, con el filtro «Falta el acta»: con el de «Terminada», la que ya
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
      contar: async () => {
        const sinLiberar = (await ordenesQueEsperanElActa()).filter((o) => !o.liberada)
        const yaSalieron = sinLiberar.filter((o) => o.estado === 'ENTREGADA').length
        return {
          cantidad: sinLiberar.length,
          texto: yaSalieron > 0
            ? conLasQueYaSalieron(plural(sinLiberar.length, 'orden espera la liberación de Tesorería', 'órdenes esperan la liberación de Tesorería'), sinLiberar.length, yaSalieron)
            : undefined,
        }
      },
    })
  }
  if (puede(perfil, 'ordenes.entregar')) {
    tareas.push({
      clave: 'acta',
      ruta: faltaElActa,
      tono: 'acento',
      texto: (n) => plural(n, 'orden liberada espera el acta de entrega', 'órdenes liberadas esperan el acta de entrega'),
      contar: async () => {
        const liberadas = (await ordenesQueEsperanElActa()).filter((o) => o.liberada)
        const yaSalieron = liberadas.filter((o) => o.estado === 'ENTREGADA').length
        return {
          cantidad: liberadas.length,
          texto: yaSalieron > 0 ? conLasQueYaSalieron(plural(liberadas.length, 'orden liberada espera el acta de entrega', 'órdenes liberadas esperan el acta de entrega'), liberadas.length, yaSalieron) : undefined,
        }
      },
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
      contar: async () => {
        const fueraDelCircuito = elEstadoSaleDeLoRegistrado(await reglasDeLaOt())
        const entregadasDe = supabase.from('ordenes_trabajo').select('id', { count: 'exact', head: true }).eq('estado', 'ENTREGADA')
        const [entregadas, esperan] = await Promise.all([
          cabeza(fueraDelCircuito ? entregadasDe.not('tipo_trabajo', 'in', `(${TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO.join(',')})`) : entregadasDe),
          ordenesQueEsperanElActa(),
        ])
        return Math.max(0, entregadas - esperan.filter((o) => o.estado === 'ENTREGADA').length)
      },
    })
  }

  // La factura de venta y su cobro cuelgan del código interno (migración
  // 20261015124000): las dos cuentas salen de una sola lectura, y la base deja
  // en nulo la que no es de quien mira.
  const facturacion = (() => {
    let lectura: Promise<{ por_facturar: number | null; por_cobrar: number | null }> | null = null
    return () =>
      (lectura ??= (async () => {
        const { data, error } = await supabase.rpc('facturacion_pendientes')
        if (error || !data?.[0]) throw new Error('No se pudo consultar el pendiente.')
        return data[0]
      })())
  })()

  if (puede(perfil, 'contabilidad.facturar')) {
    // La cuenta es de unidades con su OT: la cotización de varias unidades lleva una factura por
    // unidad (migración 20261126998000). Mientras todas sean de una unidad se dice «cotización»,
    // como siempre; con alguna de varias a la vista, «unidad».
    let hayDeVarias = false
    tareas.push({
      clave: 'por_facturar',
      ruta: '/contabilidad/facturacion',
      tono: 'acento',
      texto: (n) =>
        hayDeVarias
          ? plural(n, 'unidad con su OT por facturar', 'unidades con su OT por facturar')
          : plural(n, 'cotización aprobada por facturar', 'cotizaciones aprobadas por facturar'),
      contar: async () => {
        // La cuenta es la de la base; lo que vale sale de las mismas unidades que lista
        // Facturación: las que tienen su OT y no tienen factura vigente o están facturadas en
        // parte (Plan 10.1), por lo que les falta facturar de su parte, con IGV.
        const [cuenta, bandeja] = await Promise.all([facturacion(), unaVez('cotizaciones_para_facturar')])
        const cantidad = cuenta.por_facturar ?? 0
        // El monto es un dato más: si la bandeja no se lee, el globo sigue con su cuenta.
        if (bandeja.error) return cantidad
        const cotizaciones = bandeja.data ?? []
        const unidades = await unidadesDeCotizaciones(cotizaciones.flatMap((c) => (c.cotizacion_id ? [c.cotizacion_id] : []))).catch((e: unknown) => {
          console.error('[pendientes] No se pudieron leer las unidades por facturar:', e)
          return null
        })
        if (!unidades) return cantidad
        const porFacturar = cotizaciones.flatMap((c) =>
          ((c.cotizacion_id && unidades.get(c.cotizacion_id)) || []).filter(esperaFactura).map((u) => ({ c, u })),
        )
        hayDeVarias = porFacturar.some((f) => f.u.de > 1)
        // La bandeja trae las 300 más nuevas: si no son las mismas unidades que cuenta la base,
        // un monto corto mentiría; va solo la cuenta.
        if (porFacturar.length !== cantidad) return cantidad
        // Como lo dice Facturación: «con IGV», o que falta confirmarlo si alguna no lo tiene.
        const sinConfirmar = porFacturar.some((f) => f.c.incluye_igv === null)
        return {
          cantidad,
          monto: {
            ...enMonedas(porFacturar, (f) => f.c.moneda, (f) => Math.max(0, (f.u.parte ?? 0) - f.u.facturado)),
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
      contar: async () => (await facturacion()).por_cobrar ?? 0,
    })
  }

  // Las órdenes de servicio conformes que Tesorería no ha pagado (migración 20261015120000).
  if (puede(perfil, 'tesoreria.pagar_servicios')) {
    tareas.push({
      clave: 'servicios_por_pagar',
      ruta: '/tesoreria/pagos-de-servicio',
      tono: 'aviso',
      texto: (n) => plural(n, 'servicio conforme por pagar', 'servicios conformes por pagar'),
      contar: async () => {
        const { data, error } = await supabase.rpc('servicios_pendientes_de_pago')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return data ?? 0
      },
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
      contar: async () => {
        const { data, error } = await unaVez('revisiones_de_salida_pendientes')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return (data ?? []).length
      },
    })
  }
  if (puede(perfil, 'vehiculos.registrar')) {
    tareas.push({
      clave: 'salidas_observadas',
      ruta: '/vehiculos',
      tono: 'peligro',
      texto: (n) => plural(n, 'salida de vehículo observada por Tesorería', 'salidas de vehículo observadas por Tesorería'),
      contar: async () => {
        // El último pedido de cada vehículo que sigue en la planta: cuenta si Tesorería lo observó.
        const { data, error } = await supabase
          .from('registro_vehiculo_revisiones')
          .select('registro_id, estado, registro_vehiculos!inner(salida_en, anulado_en)')
          .is('registro_vehiculos.salida_en', null)
          .is('registro_vehiculos.anulado_en', null)
          .order('creado_en', { ascending: false })
          .limit(300)
        if (error) throw new Error('No se pudo consultar el pendiente.')
        const ultimo = new Map<string, string>()
        for (const r of data ?? []) if (!ultimo.has(r.registro_id)) ultimo.set(r.registro_id, r.estado)
        return [...ultimo.values()].filter((e) => e === 'OBSERVADA').length
      },
    })
  }

  if (puede(perfil, 'cotizaciones.crear')) {
    tareas.push({
      clave: 'pdf_rechazadas',
      ruta: '/cotizaciones/pdf?estado=RECHAZADA',
      tono: 'peligro',
      texto: (n) => plural(n, 'cotización tuya rechazada por corregir', 'cotizaciones tuyas rechazadas por corregir'),
      contar: () =>
        cabeza(
          supabase
            .from('v_cotizaciones_pdf')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'RECHAZADA')
            .is('archivada_en', null)
            .eq('registrado_por', perfil.id),
        ),
    })
    // La venta que se reabrió: su OT pasó a otro comprador y allí se anuló. Espera
    // a que quien la registró diga si sigue o la cancele (migración 20261126988000).
    tareas.push({
      clave: 'pdf_ventas_reabiertas',
      ruta: '/cotizaciones/pdf?estado=APROBADA_SIN_OT&de=mias',
      tono: 'aviso',
      texto: (n) => plural(n, 'venta tuya que volvió a esperar su OT: decide si sigue', 'ventas tuyas que volvieron a esperar su OT: decide si siguen'),
      contar: () =>
        cabeza(
          supabase
            .from('v_cotizaciones_pdf')
            .select('id', { count: 'exact', head: true })
            .eq('estado', 'APROBADA')
            .eq('registrado_por', perfil.id)
            .is('archivada_en', null)
            .not('reabierta_por_ot_anulada', 'is', null),
        ),
    })
  }

  // ── Lo que cada puesto atiende desde que el trabajo va por código interno ──

  // Gerencia: las compras y servicios que esperan su visto. Quién aprueba lo
  // decide la base con la regla de aprobación, como en la pantalla.
  tareas.push({
    clave: 'compras_por_aprobar', ruta: '/compras/aprobacion', tono: 'aviso',
    texto: n => plural(n, 'compra o servicio por aprobar', 'compras y servicios por aprobar'),
    contar: async () => {
      const aprueba = await unaVez('es_aprobador_compras')
      if (aprueba.error) throw new Error('No se pudo consultar el pendiente.')
      if (aprueba.data !== true) return 0
      const { data, error } = await unaVez('documentos_por_aprobar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      const espera = (data ?? []).filter((d) => d.aprobacion === 'POR_APROBAR')
      // En soles al cambio de su fecha, como la pantalla; sin cambio, en su moneda.
      return {
        cantidad: espera.length,
        monto: { ...enMonedas(espera, (d) => (d.monto_pen === null ? d.moneda : 'PEN'), (d) => Number(d.monto_pen ?? d.monto ?? 0)), rotulo: 'sin IGV' },
      }
    },
  })

  // El reporte diario lo validan Gerencia y RR. HH., cada uno su visto: a cada
  // uno se le cuentan los que esperan el suyo, de cualquier mes, que son los que
  // la pantalla le pone arriba. Va sin mes ni estado: con ellos esa bandeja no
  // sale, y la lista era la de un solo mes.
  for (const lado of [
    { permiso: 'reporte_diario.validar_gerencia', columna: 'visto_gerencia_en' },
    { permiso: 'reporte_diario.validar_rrhh', columna: 'visto_rrhh_en' },
  ] as const) {
    if (!puede(perfil, lado.permiso) || perfil.rol.codigo === 'ADMIN') continue
    tareas.push({
      clave: `reportes_${lado.columna}`,
      ruta: '/reportes-diarios',
      tono: 'aviso',
      texto: n => plural(n, 'reporte diario espera tu visto', 'reportes diarios esperan tu visto'),
      contar: () => cabeza(
        supabase.from('reportes_diarios').select('id', { count: 'exact', head: true })
          .is('anulado_en', null).is('observado_en', null).is(lado.columna, null),
      ),
    })
  }

  // El supervisor: lo que Gerencia o RR. HH. le observó y el reporte de hoy.
  if (puede(perfil, 'reporte_diario.registrar') && perfil.rol.codigo !== 'ADMIN') {
    tareas.push({
      clave: 'reportes_observados', ruta: '/reportes-diarios?estado=observados', tono: 'peligro',
      texto: n => plural(n, 'reporte diario observado por corregir', 'reportes diarios observados por corregir'),
      contar: () => cabeza(
        supabase.from('reportes_diarios').select('id', { count: 'exact', head: true })
          .eq('registrado_por', perfil.id).is('anulado_en', null).not('observado_en', 'is', null),
      ),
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
      contar: async () => {
        const n = await cabeza(
          supabase.from('reportes_diarios').select('id', { count: 'exact', head: true })
            .eq('registrado_por', perfil.id).eq('fecha', hoy).is('anulado_en', null),
        )
        if (n > 0) return 0
        if (!porOt) return 1
        return (await otsDeMantenimiento()).some(tieneTrabajoHoy) ? 1 : 0
      },
    })
  }

  // Los planos que Diseño cargó para el área del supervisor y él no recibió.
  if (puede(perfil, 'codigos_internos.area') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'planos_por_recibir', ruta: '/planos?ver=por-recibir', tono: 'aviso',
    texto: n => plural(n, 'plano de tu área por recibir', 'planos de tu área por recibir'),
    contar: async () => (await planosDeCodigo(null, { conPeso: false })).filter((p) => !p.anulado_en && !p.recibido_en).length,
  })

  // Los pasos de la ficha que esperan el V°B° de Supervisión de Producción o de
  // Maestranza (migración 20261129100000). La verificación llega con el trabajo
  // del área ya terminado, cuando el código está en «Terminados»: sin esta
  // cuenta no la veía nadie. Con un solo código, el enlace va directo a él; con
  // varios, a la bandeja que los junta.
  if (puede(perfil, 'codigos_internos.area') && perfil.rol.codigo === 'SUPERVISOR') tareas.push({
    clave: 'verificacion_por_marcar', ruta: '/planos', tono: 'aviso',
    texto: n => plural(n, 'paso de verificación espera tu V°B°', 'pasos de verificación esperan tu V°B°'),
    contar: async () => {
      const conAlgo = [...(await verificacionPorMarcar()).entries()].filter(([, v]) => v.porMarcar > 0)
      const cantidad = conAlgo.reduce((suma, [, v]) => suma + v.porMarcar, 0)
      const [primero] = conAlgo
      return {
        cantidad,
        ruta: conAlgo.length === 1 && primero
          ? `/seguimiento/codigo?${new URLSearchParams({ codigo: primero[0], vista: 'verificacion' })}#seccion-elegida`
          : '/planos#esperan-tu-visto-bueno',
      }
    },
  })

  // Los requerimientos abiertos se leen una vez: Almacén, Logística, la
  // administradora y el supervisor cuentan cosas distintas de la misma lista.
  let abiertos: Promise<{ id: string; estado: string; tipo: string | null; area_id: string | null; creado_por: string | null; validado_en: string | null }[]> | null = null
  const rqAbiertos = () =>
    (abiertos ??= (async () => {
      const { data, error } = await supabase
        .from('requerimientos')
        .select('id, estado, tipo, area_id, creado_por, validado_en')
        .in('estado', [...ESTADOS_RQ_ABIERTOS])
        .limit(1000)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return data ?? []
    })())
  const atiende = quienAtiende(perfil)
  // Qué espera hoy cada RQ abierto después de la revisión del stock, según su
  // recorrido: el globo cuenta solo lo que tiene el puesto de quien mira, igual
  // que «N esperan por ti» en la bandeja (DKS, 2026-11-26). Los por revisar van
  // en su propia línea y no se piden: el recorrido cuesta por cada RQ. Si no se
  // puede leer, el error sube y el globo sale con «!» en vez de contar otra cosa.
  let esperas: Promise<{ tipo: string | null; area_id: string | null; espera: string | undefined }[]> | null = null
  const queEspera = () =>
    (esperas ??= (async () => {
      // El pedido que Requerimientos todavía valida tampoco: no lo tiene nadie de la bandeja.
      const despues = (await rqAbiertos()).filter((r) => r.estado !== 'POR_ATENDER' && r.estado !== 'PEDIDO')
      if (despues.length === 0) return []
      const recorridos = await recorridoDeRequerimientos(despues.map((r) => r.id))
      return despues.map((r) => ({
        tipo: r.tipo,
        area_id: r.area_id,
        espera: recorridos.get(r.id)?.find((p) => p.situacion === 'AHORA')?.espera ?? undefined,
      }))
    })())
  // Los RQ con algún insumo que se pasa del metrado de Diseño sin su visto
  // (migración 20261120400000), y con cuál falta el sustento de quien pidió.
  let frenados: Promise<{ frenados: Set<string>; sinSustento: Set<string> }> | null = null
  const rqFrenados = () =>
    (frenados ??= (async () => {
      const ids = (await rqAbiertos()).map((r) => r.id)
      if (ids.length === 0) return { frenados: new Set<string>(), sinSustento: new Set<string>() }
      // Una fila por insumo: pasa de mil antes que los RQ, y Supabase corta en mil sin avisar.
      const { data: filas, error } = await todasLasFilas(
        () => supabase.rpc('metrado_de_requerimientos', { p_requerimientos: ids }),
        ['linea_id'],
      )
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return {
        frenados: new Set(filas.filter((m) => ['SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO'].includes(m.estado ?? '')).map((m) => m.requerimiento_id ?? '')),
        sinSustento: new Set(filas.filter((m) => m.estado === 'SIN_SUSTENTO' || m.estado === 'RECHAZADO').map((m) => m.requerimiento_id ?? '')),
      }
    })())

  // Requerimientos: el pedido de un área espera que lo valide antes de pasar a
  // Almacén (migración 20261201100000). ADMIN no: lo registra directo.
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'requerimientos.validar')) tareas.push({
    clave: 'rq_por_validar', ruta: '/requerimientos?ver=validar', tono: 'aviso',
    texto: n => plural(n, 'pedido de un área espera que lo valides', 'pedidos de las áreas esperan que los valides'),
    contar: async () => (await rqAbiertos()).filter((r) => r.estado === 'PEDIDO').length,
  })
  if (atiende.recibe) tareas.push({
    clave: 'rq_por_revisar', ruta: '/requerimientos/atencion', tono: 'aviso',
    texto: n => plural(n, 'requerimiento por revisar insumo por insumo', 'requerimientos por revisar insumo por insumo'),
    // El que espera el visto de Requerimientos todavía no le toca a Almacén.
    contar: async () => {
      const [lista, { frenados }] = await Promise.all([rqAbiertos(), rqFrenados()])
      return lista.filter((r) => r.estado === 'POR_ATENDER' && leTocaAtender(r, atiende) && !frenados.has(r.id)).length
    },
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
    contar: async () => {
      const [lista, { sinSustento }] = await Promise.all([rqAbiertos(), rqFrenados()])
      return lista.filter((r) => sinSustento.has(r.id) && leTocaSustentar(r)).length
    },
  })
  // Requerimientos (migración 20261203400000; antes, Diseño): lo que se pasa del metrado y ya tiene su sustento.
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'requerimientos.autorizar_metrado')) tareas.push({
    clave: 'rq_por_autorizar', ruta: '/requerimientos/metrado', tono: 'aviso',
    texto: n => plural(n, 'requerimiento pide más que el metrado y espera tu visto', 'requerimientos piden más que el metrado y esperan tu visto'),
    contar: async () => {
      const { data, error } = await unaVez('requerimientos_por_autorizar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).length
    },
  })
  // Lo que tiene su puesto después de la revisión del stock: a quien compra, lo
  // que falta comprar, programar o volver a traer; a Almacén, lo que llegó y
  // falta validar o dejar listo, y lo que ya salió del kardex y falta marcar
  // entregado. Lo que espera a Gerencia, al conductor o al área que lo recoge no
  // cuenta (DKS, 2026-11-26). La revisión va en su propia línea.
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
    contar: async () => (await queEspera()).filter((r) => loTieneQuienAtiende(r.espera, r, atiende, perfil.area_id ?? null)).length,
  })
  // Las notas de las entregas que Almacén todavía no responde (plan 2, entrega
  // 2.2): las cierra quien despacha (`atender_conformidad_salida`), y DKS
  // decidió que sumen en su globo, no solo en la campana. ADMIN no: la
  // bandeja no le ofrece «Responder» (`puede_atender` mira el permiso, no
  // `es_admin()`), y el globo no invita a lo que la pantalla no da.
  if (atiende.despacha && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'notas_por_responder', ruta: '/requerimientos/atencion', tono: 'peligro',
    texto: n => plural(n, 'nota de entrega por responder', 'notas de entrega por responder'),
    contar: () => cabeza(supabase.from('conformidad_salidas').select('id', { count: 'exact', head: true }).is('atendido_en', null)),
  })
  // El supervisor recoge de Almacén lo que su área pidió. Cuenta lo mismo que
  // la lista a la que lleva (`?ver=recoger`): los RQ con algún insumo que ya
  // se puede recoger, aunque el resto siga en compra, no solo los que están
  // listos enteros.
  if (puede(perfil, 'reporte_diario.registrar') && perfil.area_id && perfil.rol.codigo !== 'ADMIN') {
    const area = perfil.area_id
    tareas.push({
      clave: 'rq_por_recoger', ruta: '/requerimientos?ver=recoger', tono: 'acento',
      texto: n => plural(n, 'requerimiento de tu área con algo para recoger en almacén', 'requerimientos de tu área con algo para recoger en almacén'),
      contar: async () => (await cargarRequerimientos({ soloAbiertos: true, area, conEntregado: true, sinFechaCorregida: true })).filter(tieneParaRecoger).length,
    })
  }

  // Almacén: lo que el conductor dejó y falta validar, y las salidas de materia
  // prima y EPP que esperan su formato firmado.
  if (puede(perfil, 'almacen.recibir')) tareas.push({
    clave: 'ingresos_por_validar', ruta: '/almacen/kardex', tono: 'aviso',
    texto: n => plural(n, 'compra dejada en almacén por validar', 'compras dejadas en almacén por validar'),
    contar: async () => {
      const { data, error } = await unaVez('ingresos_por_validar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return new Set((data ?? []).map((l) => l.orden_compra_id)).size
    },
  })
  // Almacén: el material que Logística dio de alta porque no estaba en el catálogo y falta revisar.
  if (puede(perfil, 'almacen.recibir')) tareas.push({
    clave: 'materiales_por_revisar', ruta: '/almacen/kardex#materiales-por-revisar', tono: 'aviso',
    texto: n => plural(n, 'material nuevo de Logística por revisar', 'materiales nuevos de Logística por revisar'),
    contar: async () => {
      const { data, error } = await unaVez('materiales_por_revisar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).length
    },
  })
  if (puede(perfil, 'almacen.despachar')) tareas.push({
    clave: 'salidas_por_cerrar', ruta: '/almacen/kardex#por-cerrar', tono: 'aviso',
    texto: n => plural(n, 'salida espera su formato firmado', 'salidas esperan su formato firmado'),
    contar: () => cabeza(supabase.from('v_kardex_almacen').select('id', { count: 'exact', head: true }).eq('formato_pendiente', true)),
  })

  // Tesorería: las facturas de compra con saldo (las vencidas aparte), los
  // recibos por honorarios y las planillas diarias por pagar.
  if (puede(perfil, 'tesoreria.registrar_pagos')) {
    let saldos: Promise<{ vencidas: number; resto: number }> | null = null
    const porPagar = () =>
      (saldos ??= (async () => {
        // La que solo cobra lo que no llegó (migración 20270122100500) espera la nota de crédito, no un pago.
        const [{ data, error }, noLlego] = await Promise.all([
          todasLasFilas(() => supabase.from('v_cuentas_pagar').select('id, saldo, fecha_vencimiento').gt('saldo', 0), ['id']),
          supabase.rpc('facturas_que_solo_cobran_lo_que_no_llego'),
        ])
        if (error || noLlego.error) throw new Error('No se pudo consultar el pendiente.')
        // La que espera a Contabilidad o a Gerencia no se le pide a Tesorería, como en la cifra «Por pagar».
        const noSePagan = await facturasQueNoSePagan(data.flatMap((c) => (c.id ? [c.id] : [])))
        for (const f of noLlego.data ?? []) if (f.adquisicion_id) noSePagan.add(f.adquisicion_id)
        const exigibles = data.filter((c) => !c.id || !noSePagan.has(c.id))
        const vencidas = exigibles.filter((c) => c.fecha_vencimiento && c.fecha_vencimiento < hoy).length
        return { vencidas, resto: exigibles.length - vencidas }
      })())
    tareas.push({
      clave: 'facturas_vencidas', ruta: '/tesoreria/por-pagar', tono: 'peligro',
      texto: n => plural(n, 'factura de compra vencida por pagar', 'facturas de compra vencidas por pagar'),
      contar: async () => (await porPagar()).vencidas,
    })
    tareas.push({
      clave: 'facturas_por_pagar', ruta: '/tesoreria/por-pagar', tono: 'aviso',
      texto: n => plural(n, 'factura de compra por pagar', 'facturas de compra por pagar'),
      contar: async () => (await porPagar()).resto,
    })
    // Las OC con boleta, que Tesorería paga directo (migración 20261020210000);
    // la que tiene líneas sin precio espera a Logística, y la que trae su
    // comprobante o ya tiene su factura registrada se paga por ella, en las
    // facturas: ninguna se paga aquí. La que se pagó por su boleta y cuya
    // factura la dejó pagada de más (o va en otra moneda y no toma ese pago
    // sola) espera a Tesorería, que pide la devolución, la registra o la
    // descuenta de otra factura, o pasa la factura en otra moneda al cambio:
    // va aparte.
    let boletas: Promise<{ porPagar: number; deMas: number }> | null = null
    const conBoleta = () =>
      (boletas ??= (async () => {
        const { data, error } = await unaVez('compras_con_boleta_por_pagar')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        const filas = data ?? []
        return {
          // La que el proveedor devolvió entera no se debe hasta que la vuelva a cobrar.
          porPagar: filas.filter((c) => !c.cancelada && !c.sin_precio && !c.comprobante_en_camino && !c.factura && !devueltaEntera(c)).length,
          deMas: filas.filter((c) => Number(c.de_mas ?? 0) > 0 || c.otra_moneda).length,
        }
      })())
    tareas.push({
      clave: 'compras_con_boleta_pagadas_de_mas', ruta: '/tesoreria/por-pagar#compras-con-boleta', tono: 'peligro',
      texto: n => plural(n, 'OC con boleta pagada de más o con factura en otra moneda', 'OC con boleta pagadas de más o con factura en otra moneda'),
      contar: async () => (await conBoleta()).deMas,
    })
    tareas.push({
      clave: 'compras_con_boleta_por_pagar', ruta: '/tesoreria/por-pagar#compras-con-boleta', tono: 'aviso',
      texto: n => plural(n, 'OC con boleta por pagar', 'OC con boleta por pagar'),
      contar: async () => (await conBoleta()).porPagar,
    })
    // Las boletas de una parte de la OC que llega en partes (migración
    // 20261022200000): la OC con boleta que llegó en partes ya no sale arriba, y
    // sin esta cuenta solo las avisaba la notificación, una vez.
    tareas.push({
      clave: 'partes_con_boleta_por_pagar', ruta: '/tesoreria/por-pagar#partes-con-boleta', tono: 'aviso',
      texto: n => plural(n, 'boleta de una parte por pagar', 'boletas de una parte por pagar'),
      contar: async () => {
        const { data, error } = await unaVez('partes_con_boleta_por_pagar')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return (data ?? []).filter((x) => Number(x.saldo ?? 0) > 0).length
      },
    })
  }
  // Las cuentas con un día anterior a hoy sin cerrar, como la cifra «Caja de hoy»
  // del Dashboard y el aviso «Días sin cerrar» de la caja: de todas las cuentas.
  if (puede(perfil, 'tesoreria.caja')) tareas.push({
    clave: 'cajas_sin_cerrar', ruta: '/tesoreria/caja-diaria', tono: 'aviso',
    texto: n => plural(n, 'cuenta con días sin cerrar', 'cuentas con días sin cerrar'),
    contar: async () => {
      const { data, error } = await unaVez('caja_del_dia', { p_fecha: hoy })
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).filter((k) => k.caja_id && k.primer_dia_sin_cerrar && k.primer_dia_sin_cerrar < hoy).length
    },
  })
  if (puede(perfil, 'subcontratos.pagar')) tareas.push({
    clave: 'recibos_por_pagar', ruta: '/tesoreria/recibos-por-honorarios', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios por pagar', 'recibos por honorarios por pagar'),
    contar: async () => {
      const { data, error } = await supabase
        .from('recibos_honorarios')
        .select('id, pagos:pagos_recibo_honorarios!pagos_recibo_honorarios_recibo_id_fkey(anulado_en), subcontrato:subcontratos!recibos_honorarios_subcontrato_id_fkey(estado, costo_estado)')
        .is('anulado_en', null)
        .limit(1000)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      // El tipo generado lo da por uno solo; la pantalla lo lee como lista.
      const pagosDe = (r: { pagos: unknown }) => ([] as { anulado_en: string | null }[]).concat((r.pagos ?? []) as never)
      // El que espera a Gerencia (o que Gerencia observó) todavía no se puede pagar (migración 20261214100000).
      const espera = (r: { subcontrato: unknown }) =>
        esperaDeGerencia(([] as { estado: string; costo_estado: string | null }[]).concat((r.subcontrato ?? []) as never)[0]) !== null
      return (data ?? []).filter((r) => !pagosDe(r).some((p) => !p.anulado_en) && !espera(r)).length
    },
  })
  // Los recibos por honorarios del personal de la casa (pedido 14, migración 20261214200000):
  // Gerencia aprueba lo que carga RR. HH., RR. HH. contesta lo observado y Tesorería paga.
  // El conteo de cada uno se lee con su sesión: la política ya le deja ver solo lo suyo.
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) tareas.push({
    clave: 'rxh_personal_por_pagar', ruta: '/tesoreria/recibos-por-honorarios?de=personal', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios del personal por pagar', 'recibos por honorarios del personal por pagar'),
    contar: async () => {
      const { data, error } = await supabase
        .from('rxh_personal')
        .select('id, pagos:rxh_personal_pagos!rxh_personal_pagos_rxh_id_fkey(anulado_en)')
        .eq('estado', 'APROBADO')
        .is('anulado_en', null)
        .limit(1000)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      const pagosDe = (r: { pagos: unknown }) => ([] as { anulado_en: string | null }[]).concat((r.pagos ?? []) as never)
      return (data ?? []).filter((r) => !pagosDe(r).some((p) => !p.anulado_en)).length
    },
  })
  // Los sueldos de la oficina que registró RR. HH. y Tesorería deposita (migración 20270124100000).
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) tareas.push({
    clave: 'sueldos_oficina_por_pagar', ruta: '/tesoreria/sueldos-oficina', tono: 'aviso',
    texto: n => plural(n, 'sueldo de la oficina por pagar', 'sueldos de la oficina por pagar'),
    contar: async () => {
      const { data, error } = await supabase.rpc('tesoreria_sueldos_por_pagar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return data ?? 0
    },
  })
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'rrhh.aprobar_rxh')) tareas.push({
    clave: 'rxh_personal_por_aprobar', ruta: '/rrhh/recibos-por-honorarios?ver=por-aprobar', tono: 'aviso',
    texto: n => plural(n, 'recibo por honorarios del personal por aprobar', 'recibos por honorarios del personal por aprobar'),
    contar: async () => {
      const { count, error } = await supabase
        .from('rxh_personal')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'POR_APROBAR')
        .is('anulado_en', null)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return count ?? 0
    },
  })
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'rrhh.personal')) tareas.push({
    clave: 'rxh_personal_observados', ruta: '/rrhh/recibos-por-honorarios?ver=observados', tono: 'peligro',
    texto: n => plural(n, 'recibo por honorarios observado por Gerencia', 'recibos por honorarios observados por Gerencia'),
    contar: async () => {
      const { count, error } = await supabase
        .from('rxh_personal')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'OBSERVADO')
        .is('anulado_en', null)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return count ?? 0
    },
  })
  // Contabilidad contesta lo observado de los recibos que cargó ella (migración 20261227700000).
  if (perfil.rol.codigo !== 'ADMIN' && !puede(perfil, 'rrhh.personal') && puede(perfil, 'contabilidad.cargar_rxh')) tareas.push({
    clave: 'rxh_personal_observados_suyos', ruta: '/rrhh/recibos-por-honorarios?ver=observados', tono: 'peligro',
    texto: n => plural(n, 'recibo por honorarios que cargaste, observado por Gerencia', 'recibos por honorarios que cargaste, observados por Gerencia'),
    contar: async () => {
      const { count, error } = await supabase
        .from('rxh_personal')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'OBSERVADO')
        .eq('registrado_por', perfil.id)
        .is('anulado_en', null)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return count ?? 0
    },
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
      contar: async () => ((await faltaElCambioDe(hoy)) ? 1 : 0),
    })
    tareas.push({
      clave: 'dias_sin_cambio', ruta: '/tesoreria/tipo-de-cambio#dias-sin-cambio', tono: 'aviso',
      texto: n => plural(n, 'día con documentos en dólares y sin su cambio', 'días con documentos en dólares y sin su cambio'),
      contar: async () => (await diasSinCambio()).length,
    })
  }

  // Las órdenes de pago de tributos (migración 20261230601000): Gerencia aprueba
  // lo que emite Contabilidad, Tesorería paga (la vencida, aparte y en rojo) y
  // Contabilidad vuelve a emitir la rechazada. Sin el atajo del administrador:
  // no da ninguno de los tres pasos.
  const montoDeTributos = (filas: { monto: number }[]): MontoPendiente => ({ PEN: filas.reduce((n, f) => n + Number(f.monto), 0), USD: 0 })
  const cuentaDeTributos = (filas: { monto: number }[]) => ({ cantidad: filas.length, monto: montoDeTributos(filas) })
  if (perfil.permisos.includes('tributos.aprobar')) {
    let esperan: Promise<{ monto: number; vence: string }[]> | null = null
    const porAprobar = () =>
      (esperan ??= (async () => {
        const { data, error } = await supabase.from('ordenes_tributo').select('monto, vence').eq('estado', 'POR_APROBAR').is('anulada_en', null).limit(1000)
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return data ?? []
      })())
    tareas.push({
      clave: 'tributos_vencidos_por_aprobar', ruta: '/tributos?ver=por-aprobar', tono: 'peligro',
      texto: n => plural(n, 'orden de tributos vencida por aprobar', 'órdenes de tributos vencidas por aprobar'),
      contar: async () => cuentaDeTributos((await porAprobar()).filter((o) => o.vence < hoy)),
    })
    tareas.push({
      clave: 'tributos_por_aprobar', ruta: '/tributos?ver=por-aprobar', tono: 'aviso',
      texto: n => plural(n, 'orden de pago de tributos por aprobar', 'órdenes de pago de tributos por aprobar'),
      contar: async () => cuentaDeTributos((await porAprobar()).filter((o) => o.vence >= hoy)),
    })
  }
  if (perfil.permisos.includes('tesoreria.registrar_pagos')) {
    let aprobadas: Promise<{ vencidas: { monto: number }[]; resto: { monto: number }[] }> | null = null
    const porPagar = () =>
      (aprobadas ??= (async () => {
        const { data, error } = await supabase
          .from('ordenes_tributo')
          .select('monto, vence, pagos:ordenes_tributo_pagos!ordenes_tributo_pagos_orden_id_fkey(anulado_en)')
          .eq('estado', 'APROBADA')
          .is('anulada_en', null)
          // Las aprobadas se quedan aprobadas también pagadas: unas cien al año.
          .order('creado_en', { ascending: false })
          .limit(1000)
        if (error) throw new Error('No se pudo consultar el pendiente.')
        const pagosDe = (o: { pagos: unknown }) => ([] as { anulado_en: string | null }[]).concat((o.pagos ?? []) as never)
        const sinPagar = (data ?? []).filter((o) => !pagosDe(o).some((p) => !p.anulado_en))
        return { vencidas: sinPagar.filter((o) => o.vence < hoy), resto: sinPagar.filter((o) => o.vence >= hoy) }
      })())
    tareas.push({
      clave: 'tributos_vencidos', ruta: '/tributos?ver=por-pagar', tono: 'peligro',
      texto: n => plural(n, 'tributo vencido por pagar', 'tributos vencidos por pagar'),
      contar: async () => cuentaDeTributos((await porPagar()).vencidas),
    })
    tareas.push({
      clave: 'tributos_por_pagar', ruta: '/tributos?ver=por-pagar', tono: 'aviso',
      texto: n => plural(n, 'tributo por pagar', 'tributos por pagar'),
      contar: async () => cuentaDeTributos((await porPagar()).resto),
    })
  }
  if (perfil.permisos.includes('tributos.emitir')) tareas.push({
    clave: 'tributos_rechazados', ruta: '/tributos?ver=rechazadas', tono: 'peligro',
    texto: n => plural(n, 'orden de tributos rechazada por Gerencia', 'órdenes de tributos rechazadas por Gerencia'),
    contar: async () => {
      // La que ya se volvió a emitir (otra vigente la nombra) no espera a nadie.
      const [rechazadas, nuevas] = await Promise.all([
        supabase.from('ordenes_tributo').select('id').eq('estado', 'RECHAZADA').is('anulada_en', null).limit(1000),
        supabase.from('ordenes_tributo').select('corrige_a').not('corrige_a', 'is', null).is('anulada_en', null).limit(1000),
      ])
      if (rechazadas.error || nuevas.error) throw new Error('No se pudo consultar el pendiente.')
      const reemplazadas = new Set((nuevas.data ?? []).map((o) => o.corrige_a))
      return (rechazadas.data ?? []).filter((o) => !reemplazadas.has(o.id)).length
    },
  })
  // Gerencia aprueba el costo del subcontrato de mano de obra antes de que se pague (D4).
  if (perfil.rol.codigo !== 'ADMIN' && puede(perfil, 'subcontratos.aprobar_costo')) tareas.push({
    clave: 'costos_de_subcontratos', ruta: '/subcontratos?tipo=MANO_OBRA&estado=costo', tono: 'aviso',
    texto: n => plural(n, 'costo de subcontrato por aprobar', 'costos de subcontratos por aprobar'),
    contar: async () => {
      const { data, error } = await supabase.rpc('subcontratos_costo_por_aprobar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return Number(data ?? 0)
    },
  })
  // RR. HH. responde lo que Gerencia observó del costo.
  if (puede(perfil, 'subcontratos.mano_obra')) tareas.push({
    clave: 'costos_observados', ruta: '/rrhh/subcontratos?estado=observado', tono: 'peligro',
    texto: n => plural(n, 'subcontrato con el costo observado por Gerencia', 'subcontratos con el costo observado por Gerencia'),
    contar: async () => {
      const { count, error } = await supabase
        .from('subcontratos')
        .select('id', { count: 'exact', head: true })
        .eq('tipo', 'MANO_OBRA')
        .eq('costo_estado', 'OBSERVADO')
        .neq('estado', 'ANULADO')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return count ?? 0
    },
  })
  if (puede(perfil, 'planilla_diaria.pagar')) tareas.push({
    clave: 'planillas_por_pagar', ruta: '/planilla-diaria', tono: 'aviso',
    texto: n => plural(n, 'planilla diaria por pagar', 'planillas diarias por pagar'),
    contar: async () => {
      const { data, error } = await supabase
        .from('planillas_diarias')
        .select('anulado_en, gente:planilla_diaria_personas!planilla_diaria_personas_planilla_id_fkey(pago_id, boleta_entregada_en, total)')
        .is('anulado_en', null)
        .limit(200)
      if (error) throw new Error('No se pudo consultar el pendiente.')
      const porPagar = (data ?? []).filter((p) => ['POR_PAGAR', 'PAGO_PARCIAL'].includes(estadoDePlanilla(p.anulado_en, p.gente ?? [])))
      // Lo que falta pagar: las personas de esas planillas sin su pago.
      const falta = porPagar.flatMap((p) => (p.gente ?? []).filter((g) => !g.pago_id))
      return { cantidad: porPagar.length, monto: { PEN: falta.reduce((n, g) => n + Number(g.total ?? 0), 0), USD: 0 } }
    },
  })

  // RR. HH.: las horas extras por decidir y lo que ya puede ir a la planilla diaria.
  if (puede(perfil, 'planilla_diaria.preparar')) {
    tareas.push({
      clave: 'extras_por_decidir', ruta: '/rrhh/horas-extras', tono: 'aviso',
      texto: n => plural(n, 'día con horas extras por decidir', 'días con horas extras por decidir'),
      contar: async () => {
        const { data, error } = await unaVez('horas_extras_por_decidir')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        // Las de quien cobra con recibo por honorarios van en su recibo: no esperan una decisión.
        return (data ?? []).filter((f) => Number(f.por_decidir ?? 0) > 0 && !f.cobra_con_recibo).length
      },
    })
    tareas.push({
      clave: 'planilla_por_enviar', ruta: '/planilla-diaria', tono: 'acento',
      texto: n => plural(n, 'persona con horas por enviar a la planilla diaria', 'personas con horas por enviar a la planilla diaria'),
      contar: async () => {
        const { data, error } = await unaVez('planilla_diaria_por_enviar')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return new Set((data ?? []).map((f) => f.trabajador_id)).size
      },
    })
  }

  // Contabilidad: la factura de una OC que se dio por pagada fuera espera que
  // diga si ya se pagó (migración 20261022175000); hasta entonces Tesorería no la paga.
  if (puede(perfil, 'adquisiciones.registrar')) tareas.push({
    clave: 'facturas_por_confirmar', ruta: '/adquisiciones?vista=por-confirmar', tono: 'aviso',
    texto: n => plural(n, 'factura espera que digas si su OC ya se pagó', 'facturas esperan que digas si su OC ya se pagó'),
    contar: async () => {
      const { data, error } = await unaVez('facturas_en_espera')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).length
    },
  })

  // Contabilidad: las compras que todavía no tienen su factura registrada.
  if (puede(perfil, 'adquisiciones.registrar')) tareas.push({
    clave: 'compras_sin_factura', ruta: '/adquisiciones?situacion=por-facturar', tono: 'aviso',
    texto: n => plural(n, 'compra sin factura registrada', 'compras sin factura registrada'),
    contar: async () => {
      const { data, error } = await supabase.rpc('compras_sin_factura')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return (data ?? []).length
    },
  })

  // Recursos Humanos reparte las etapas por área y mueve sus fechas (migración
  // 20261201300000): le esperan los códigos sin repartir y los vencidos. Diseño
  // ya no: las etapas las consulta.
  if (editaComoRrhh(perfil, 'rrhh.tiempos_entrega_asignar')) {
    tareas.push({
      clave: 'codigos_sin_etapas_rrhh', ruta: '/rrhh/tiempos-de-entrega?ver=sin-etapas', tono: 'aviso',
      texto: n => plural(n, 'código sin etapas repartidas', 'códigos sin etapas repartidas'),
      contar: async () => (await codigosConTiempos()).filter(esperaEtapas).length,
    })
    tareas.push({
      clave: 'codigos_vencidos_rrhh', ruta: '/rrhh/tiempos-de-entrega?ver=vencidos', tono: 'peligro',
      texto: n => plural(n, 'código con una etapa o la entrega vencida', 'códigos con una etapa o la entrega vencida'),
      contar: async () => (await codigosConTiempos()).filter((c) => c.semaforo === 'ROJO').length,
    })
  }

  // Supervisión general: los códigos con una etapa que pasó su fecha.
  if (puede(perfil, 'supervision.general')) {
    tareas.push({
      clave: 'etapas_vencidas_supervision.general', ruta: '/seguimiento?ver=vencidas', tono: 'peligro',
      texto: n => plural(n, 'código con etapas vencidas', 'códigos con etapas vencidas'),
      contar: async () => {
        return (await codigosDeDiseno()).filter((c) => c.etapas_vencidas > 0).length
      },
    })
  }

  // Averías (Plan 16.3): a Mantenimiento, las que esperan su atención; a quien
  // reportó, las que Mantenimiento cerró y esperan que diga si quedaron bien.
  // Sin esto, el circuito dependía de que la persona viera la campana.
  if (puede(perfil, 'averias.atender')) tareas.push({
    clave: 'averias_por_atender', ruta: '/averias', tono: 'peligro',
    texto: n => plural(n, 'avería por atender', 'averías por atender'),
    contar: () =>
      cabeza(supabase.from('averias').select('id', { count: 'exact', head: true }).in('estado', ['REPORTADA', 'EN_ATENCION'])),
  })
  // A quién le toca lo dice la base (`puede_confirmar`), con la regla de la
  // función que confirma: quien la reportó o, si ya no tiene cuenta, el
  // responsable del área o Mantenimiento (Plan 16.4).
  tareas.push({
    clave: 'averias_por_confirmar', ruta: '/averias', tono: 'aviso',
    texto: n => plural(n, 'avería cerrada espera que digas si quedó bien', 'averías cerradas esperan que digas si quedaron bien'),
    // Va en el menú de toda pantalla: la base cuenta solo las cerradas
    // (`averias_por_confirmar`), sin calcular todas las averías visibles.
    contar: async () => {
      const { data, error } = await supabase.rpc('averias_por_confirmar')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      if (typeof data !== 'number') throw new Error('No se pudo consultar el pendiente.')
      return data
    },
  })

  // Entre áreas (plan de áreas conectadas pero independientes, entrega 1): el
  // paso que un documento no esperó y que debe este puesto, y lo que esta
  // cuenta hizo seguir y otra área todavía debe. A quién le toca lo dice la
  // base (`pendientes_entre_areas_de_mi_puesto`, con el permiso del paso que
  // falta), no el menú: por eso van en DE_CUALQUIER_PUESTO. Las dos cuentas
  // salen de una sola consulta. Al administrador no se le cuentan: no es un
  // puesto que deba pasos.
  if (perfil.rol.codigo !== 'ADMIN') {
    let entreAreas: Promise<{ me_tocan: number; hice_seguir: number }> | null = null
    const contarEntreAreas = () =>
      (entreAreas ??= (async () => {
        const { data, error } = await supabase.rpc('pendientes_entre_areas_de_mi_puesto').single()
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return { me_tocan: data?.me_tocan ?? 0, hice_seguir: data?.hice_seguir ?? 0 }
      })())
    tareas.push({
      clave: 'entre_areas_te_toca', ruta: '/entre-areas', tono: 'aviso',
      texto: n => plural(n, 'documento siguió sin tu paso y todavía lo espera', 'documentos siguieron sin tu paso y todavía lo esperan'),
      contar: async () => (await contarEntreAreas()).me_tocan,
    })
    // Lo que hizo seguir no espera por su puesto: va en tono neutro, para que
    // sepa que sigue abierto y tenga cómo volver a su lista, que no está en su
    // menú. A quien ve el tablero entero no se le suma: ahí lo tiene, y su
    // globo cuenta solo lo que espera su paso.
    if (listaLoQueHizoSeguir(perfil)) tareas.push({
      clave: 'entre_areas_hiciste_seguir', ruta: '/entre-areas#hiciste-seguir', tono: 'neutro',
      texto: n => plural(n, 'documento que hiciste seguir espera el paso de otra área', 'documentos que hiciste seguir esperan el paso de otra área'),
      contar: async () => (await contarEntreAreas()).hice_seguir,
    })
  }

  // Calidad (A.1): al área, lo que Calidad le observó y espera su corrección; a
  // Calidad, lo que el área dice que corrigió y espera su revisión. Cuál le toca
  // a quien mira lo dice la base (`puede_corregir`), con la misma regla que la
  // función que escribe; la cuenta del área no pide permiso, y solo corre si
  // `/calidad` está en el menú del puesto (abajo).
  const inspeccionesDeCalidad = async (filtro: 'puede_corregir' | 'por_revisar') => {
    const consulta = supabase.rpc('calidad_inspecciones_visibles', { p_id: null }).select('id')
    const { data, error } = await (filtro === 'puede_corregir' ? consulta.eq('puede_corregir', true) : consulta.eq('estado', 'CORREGIDA'))
    if (error) throw new Error('No se pudo consultar el pendiente.')
    return (data ?? []).length
  }
  if (puede(perfil, 'calidad.inspeccionar')) {
    tareas.push({
      clave: 'calidad_por_revisar', ruta: '/calidad', tono: 'aviso',
      texto: n => plural(n, 'corrección de calidad espera tu revisión', 'correcciones de calidad esperan tu revisión'),
      contar: () => inspeccionesDeCalidad('por_revisar'),
    })
  } else {
    tareas.push({
      clave: 'calidad_por_corregir', ruta: '/calidad', tono: 'peligro',
      texto: n => plural(n, 'observación de calidad por corregir', 'observaciones de calidad por corregir'),
      contar: () => inspeccionesDeCalidad('puede_corregir'),
    })
  }
  // Garantías (A.2): a Administración, los reclamos que esperan su OT de
  // garantía (o otra, si la suya se anuló); a Calidad, los que tienen la
  // garantía terminada y esperan su causa. Cuál le toca a quien mira lo dice la
  // base (`puede_enlazar`, `puede_causa`), con la misma regla que la función que escribe.
  for (const de of [
    { permiso: 'garantias.atender', columna: 'puede_enlazar' as const, clave: 'garantias_por_abrir_ot', uno: 'reclamo de garantía espera su OT', varios: 'reclamos de garantía esperan su OT' },
    { permiso: 'garantias.causa', columna: 'puede_causa' as const, clave: 'garantias_por_causa', uno: 'reclamo de garantía espera tu causa', varios: 'reclamos de garantía esperan tu causa' },
  ]) {
    if (!puede(perfil, de.permiso)) continue
    tareas.push({
      clave: de.clave, ruta: '/garantias', tono: 'aviso',
      texto: n => plural(n, de.uno, de.varios),
      contar: async () => {
        const { data, error } = await supabase.rpc('garantias_reclamos_visibles', { p_id: null }).select('id').eq(de.columna, true)
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return (data ?? []).length
      },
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
      contar: async () => {
        const { data, error } = await supabase.rpc('garantias_unidades_por_confirmar').select('reclamo').eq('puede_confirmar', true)
        if (error) throw new Error('No se pudo consultar el pendiente.')
        const reclamos = (data ?? []).map(f => f.reclamo).filter((id): id is string => Boolean(id))
        if (reclamos.length === 0) return 0
        const { data: abiertos, error: errorAbiertos } = await supabase
          .from('pendientes_entre_areas')
          .select('documento_id')
          .eq('regla_codigo', 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA')
          .eq('estado', 'ABIERTO')
          .in('documento_id', reclamos)
        if (errorAbiertos) throw new Error('No se pudo consultar el pendiente.')
        const conPendiente = new Set((abiertos ?? []).map(f => f.documento_id))
        return reclamos.filter(id => !conPendiente.has(id)).length
      },
    })
  }
  // Trámites (plan «El puesto de Tramitador», entrega 1): a Gerencia, las
  // anulaciones que esperan su visto; a quien los lleva, los que pasaron su
  // fecha límite, los que están por vencer y los que la entidad observó. Cuál le toca a quien mira lo
  // dice la base (`puede_resolver_anulacion`, `puede_actualizar`), con la misma
  // regla que la función que escribe. Cada trámite se cuenta una vez, en lo más
  // urgente: el que venció, con los vencidos aunque esté observado; el observado
  // que además está por vencer, con los observados.
  const tramites = async (filtro: 'por_resolver' | 'vencidos' | 'por_vencer' | 'observados') => {
    const consulta = supabase.rpc('tramites_visibles', { p_id: null }).select('id')
    const { data, error } = await (filtro === 'por_resolver'
      ? consulta.eq('puede_resolver_anulacion', true)
      : filtro === 'vencidos'
        ? consulta.eq('puede_actualizar', true).eq('vencido', true)
        : filtro === 'por_vencer'
          ? consulta.eq('puede_actualizar', true).eq('por_vencer', true).eq('vencido', false).neq('estado', 'OBSERVADO')
        : consulta.eq('puede_actualizar', true).eq('estado', 'OBSERVADO').eq('vencido', false))
    if (error) throw new Error('No se pudo consultar el pendiente.')
    return (data ?? []).length
  }
  // El visto es de quien tiene el permiso: al administrador no se le cuenta, como en «Por decidir».
  if (puede(perfil, 'tramites.aprobar_anulacion') && perfil.rol.codigo !== 'ADMIN') tareas.push({
    clave: 'tramites_por_anular', ruta: '/tramites?vista=por-anular', tono: 'aviso',
    texto: n => plural(n, 'anulación de trámite espera tu visto', 'anulaciones de trámite esperan tu visto'),
    contar: () => tramites('por_resolver'),
  })
  if (puede(perfil, 'tramites.gestionar')) {
    tareas.push({
      clave: 'tramites_vencidos', ruta: '/tramites?vista=vencidos', tono: 'peligro',
      texto: n => plural(n, 'trámite pasó su fecha límite', 'trámites pasaron su fecha límite'),
      contar: () => tramites('vencidos'),
    })
    tareas.push({
      clave: 'tramites_por_vencer', ruta: '/tramites?vista=por-vencer', tono: 'aviso',
      texto: n => plural(n, 'trámite por vencer', 'trámites por vencer'),
      contar: () => tramites('por_vencer'),
    })
    tareas.push({
      clave: 'tramites_observados', ruta: '/tramites?vista=observados', tono: 'aviso',
      texto: n => plural(n, 'trámite observado por la entidad', 'trámites observados por la entidad'),
      contar: () => tramites('observados'),
    })
  }
  // SSOMA (15.2): las acciones correctivas a cargo de quien mira, que puede ser
  // cualquier cuenta; la política de `ssoma_acciones` le deja contar las suyas.
  // Las vencidas aparte y en rojo: son las que la pantalla pone arriba.
  for (const de of [
    { clave: 'ssoma_acciones_vencidas', tono: 'peligro' as const, vencidas: true, uno: 'acción correctiva vencida a tu cargo', varios: 'acciones correctivas vencidas a tu cargo' },
    { clave: 'ssoma_acciones_abiertas', tono: 'aviso' as const, vencidas: false, uno: 'acción correctiva a tu cargo', varios: 'acciones correctivas a tu cargo' },
  ]) {
    tareas.push({
      clave: de.clave, ruta: '/ssoma', tono: de.tono,
      texto: n => plural(n, de.uno, de.varios),
      contar: () => {
        const q = supabase.from('ssoma_acciones').select('id', { count: 'exact', head: true })
          .eq('responsable_id', perfil.id).eq('estado', 'ABIERTA')
        return cabeza(de.vencidas ? q.lt('fecha_limite', hoy) : q.gte('fecha_limite', hoy))
      },
    })
  }
  // SSOMA: los reportes por clasificar y las acciones de otros que pasaron su fecha.
  if (puede(perfil, 'ssoma.gestionar')) {
    tareas.push({
      clave: 'ssoma_por_clasificar', ruta: '/ssoma', tono: 'aviso',
      texto: n => plural(n, 'reporte de seguridad por clasificar', 'reportes de seguridad por clasificar'),
      contar: () => cabeza(supabase.from('ssoma_reportes').select('id', { count: 'exact', head: true }).eq('estado', 'REPORTADO')),
    })
    // El clasificado sin ninguna acción viva: se quedaría quieto sin que nadie se entere.
    tareas.push({
      clave: 'ssoma_sin_accion', ruta: '/ssoma', tono: 'aviso',
      texto: n => plural(n, 'reporte clasificado sin acción', 'reportes clasificados sin acción'),
      contar: async () => {
        const { data, error } = await unaVez('ssoma_por_atender')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return data?.[0]?.sin_accion ?? 0
      },
    })
    tareas.push({
      clave: 'ssoma_vencidas_de_otros', ruta: '/ssoma?vista=acciones', tono: 'peligro',
      texto: n => plural(n, 'acción correctiva vencida por seguir', 'acciones correctivas vencidas por seguir'),
      contar: () => cabeza(supabase.from('ssoma_acciones').select('id', { count: 'exact', head: true })
        .eq('estado', 'ABIERTA').lt('fecha_limite', hoy).neq('responsable_id', perfil.id)),
    })
    // SSOMA (15.5): el equipo que Almacén ya entregó y nadie anotó a quién, y el EPP ya vencido.
    // Sin esto solo se veía entrando a la pantalla. Las dos cuentas salen de una sola consulta.
    const contarEpp = async () => {
      const { data, error } = await unaVez('ssoma_epp_por_atender')
      if (error) throw new Error('No se pudo consultar el pendiente.')
      return { por_asignar: data?.[0]?.por_asignar ?? 0, vencidos: data?.[0]?.vencidos ?? 0 }
    }
    tareas.push({
      clave: 'ssoma_epp_por_asignar', ruta: '/ssoma/epp?vista=salidas', tono: 'aviso',
      texto: n => plural(n, 'salida de EPP por anotar a quién le tocó', 'salidas de EPP por anotar a quién les tocó'),
      contar: async () => (await contarEpp()).por_asignar,
    })
    tareas.push({
      clave: 'ssoma_epp_vencidos', ruta: '/ssoma/epp', tono: 'peligro',
      texto: n => plural(n, 'equipo de protección vencido por renovar', 'equipos de protección vencidos por renovar'),
      contar: async () => (await contarEpp()).vencidos,
    })
  }

  // El informe mensual del jefe de área (plan de informes mensuales, entrega 2):
  // el que sigue en elaboración cuando faltan cinco días o menos para su día 5,
  // y aparte, en rojo, el que ya venció. Fuera de eso solo lo recordaba la
  // campana del día en que se abrió. Lo es de la persona, no del puesto: el jefe
  // de un área puede tener cualquier puesto.
  if (perfil.permisos.includes(JEFE_DE_AREA)) {
    let borradores: Promise<{ vence_el: string }[]> | null = null
    const leerBorradores = () =>
      (borradores ??= (async () => {
        const { data: areas, error: e1 } = await supabase.from('areas').select('id').eq('jefe_id', perfil.id)
        if (e1) throw new Error('No se pudo consultar el pendiente.')
        const ids = (areas ?? []).map((a) => a.id)
        if (ids.length === 0) return []
        const { data, error } = await supabase.from('informes_mensuales').select('vence_el').in('area_id', ids).eq('estado', 'BORRADOR')
        if (error) throw new Error('No se pudo consultar el pendiente.')
        return data ?? []
      })())
    const limite = sumarDias(hoy, DIAS_DE_AVISO_DEL_INFORME)
    tareas.push({
      clave: 'informes_mensuales_vencidos', ruta: '/mi-informe', tono: 'peligro',
      texto: n => plural(n, 'informe mensual vencido por enviar', 'informes mensuales vencidos por enviar'),
      contar: async () => (await leerBorradores()).filter((i) => i.vence_el < hoy).length,
    })
    tareas.push({
      clave: 'informes_mensuales_por_vencer', ruta: '/mi-informe', tono: 'aviso',
      texto: n => plural(n, 'informe mensual por enviar antes de su día 5', 'informes mensuales por enviar antes de su día 5'),
      contar: async () => (await leerBorradores()).filter((i) => i.vence_el >= hoy && i.vence_el <= limite).length,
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
export async function rutasConCuenta(perfil: PerfilSesion): Promise<string[]> {
  return [...new Set((await cuentasDelPuesto(perfil)).map((t) => rutaBase(t.ruta)))]
}

/**
 * Con `cache`: el layout lo lee para los globos y el Dashboard para «Te toca»,
 * en la misma carga, y las consultas se hacen una sola vez.
 */
export const pendientesGlobales = cache(async function pendientesGlobales(perfil: PerfilSesion): Promise<PendientesGlobales> {
  const suyas = await cuentasDelPuesto(perfil)
  const hasta = Date.now() + EMPEZAR_HASTA_MS

  const cuentas = await deAPocos(suyas, CUENTAS_A_LA_VEZ, async (t) => {
    try {
      if (Date.now() > hasta) throw new Error('La base no contesta: esta cuenta no se llegó a pedir.')
      return await t.contar()
    } catch (e) {
      console.error(`Pendientes: no se pudo contar «${t.clave}».`, e)
      return null
    }
  })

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
