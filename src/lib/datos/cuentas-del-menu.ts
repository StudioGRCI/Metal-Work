import 'server-only'

import { pedirPorTandas } from '@/lib/datos/pedir-por-tandas'
import { createClient } from '@/lib/supabase/server'

/** Cuántas hay vencidas y cuántas no, con lo que suma cada grupo. */
type PorVencimiento = { vencidas: number; monto_vencidas: number; resto: number; monto_resto: number }

/**
 * Lo que la base contesta por cada cuenta del menú (`cuentas_de_mi_puesto`,
 * migración 20270126101500): un número cuando la regla es un filtro, y filas
 * mínimas cuando la regla vive en `lib/dominio` porque la usa también la
 * pantalla que las lista. Cada clave de aquí es un `when` de esa función: la
 * prueba `cuentas-del-menu.test.mjs` falla si una queda sin la otra.
 */
export type CuentasDelMenu = {
  // La orden de trabajo.
  materiales_de_la_ot: { por_aprobar: number; por_revisar_stock: number; por_recibir: number; por_despachar: number }
  ordenes_abiertas: { sin_cliente: number; por_aprobar: number; del_taller: number }
  ordenes_sin_planos: number
  plan_de_etapas: { sin_etapas: number; sin_programar: number }
  costo_por_cerrar: number
  ordenes_por_cerrar: { sin_liberar: number; sin_liberar_ya_salieron: number; liberadas: number; liberadas_ya_salieron: number; entregadas_por_facturar: number }
  cambios_de_cliente: { cantidad: number; primero: string | null }
  cambios_de_accesorios: { cantidad: number; primero: string | null }
  // El avance del taller.
  reportes_por_aprobar: number
  mis_reportes_observados: number
  reportes_sin_orden_por_aprobar: number
  hojas_sin_reporte: number
  observaciones: { todas: number; de_mi_area: number }
  // Diseño, calidad y garantías.
  informes_por_revisar: number
  evaluaciones_por_recibir: number
  evaluaciones_devueltas: number
  planos_por_recibir: number
  verificacion_por_marcar: { pasos: number; codigos: number; codigo: string | null }
  codigos_con_etapas_vencidas: number
  tiempos_de_entrega: { vencidos: number; sin_etapas: { ot_estado: string | null; ots_abiertas: number; cuantos: number }[] }
  inspecciones_de_calidad: { por_revisar: number; por_corregir: number }
  reclamos_de_garantia: { por_abrir_ot: number; por_causa: number }
  unidades_de_garantia_por_confirmar: number
  // Requerimientos y almacén.
  rq_por_validar: number
  rq_por_revisar: number
  rq_sin_sustento: { estado: string; tipo: string | null; creado_por: string | null; validado_en: string | null }[]
  rq_por_autorizar: number
  rq_en_camino: { tipo: string | null; area_id: string | null; espera: string; cuantos: number }[]
  rq_de_mi_area: {
    estado: string
    lineas: { cantidad: number; en_stock: number | null; etapa: string | null; entregado: number; llegado: number | null; sin_salida: number | null }[]
  }[]
  notas_por_responder: number
  prestamos_por_reponer: number
  ingresos_por_validar: number
  materiales_por_revisar: number
  salidas_por_cerrar: number
  // Compras.
  compras_en_gestion: { por_programar: number; por_recoger: number }
  guias_por_emitir: number
  compras_de_mi_area: { aprobacion: string | null; recibida_en: string | null; comprobantes: number | null; con_factura: boolean | null }[]
  compras_por_aprobar: { moneda: string | null; monto: number | null; monto_pen: number | null }[]
  facturas_por_confirmar: number
  compras_sin_factura: number
  // Ventas.
  cotizaciones_por_revisar: number
  cotizaciones_sin_ot: number
  mis_cotizaciones_rechazadas: number
  mis_ventas_reabiertas: number
  /** En nulo, la cuenta que no es de quien mira. */
  facturacion: { por_facturar: number | null; por_cobrar: number | null }
  unidades_por_facturar: {
    de: number | null
    codigo: string | null
    parte: number | null
    facturas: number | null
    facturado: number | null
    facturado_otra_moneda: number | null
    moneda: string | null
    incluye_igv: boolean | null
  }[]
  // Tesorería.
  servicios_por_pagar: number
  salidas_por_revisar: number
  salidas_observadas: number
  facturas_por_pagar: { vencidas: number; resto: number }
  compras_con_boleta: {
    cancelada: boolean | null
    sin_precio: boolean | null
    comprobante_en_camino: string | null
    factura: string | null
    devuelto: number | null
    pagado: number | null
    de_mas: number | null
    otra_moneda: boolean | null
  }[]
  partes_con_boleta_por_pagar: number
  cajas_sin_cerrar: number
  recibos_por_honorarios: { estado: string | null; costo_estado: string | null; cuantos: number }[]
  recibos_del_personal: { por_pagar: number; por_aprobar: number; observados: number; observados_mios: number }
  sueldos_oficina_por_pagar: number
  falta_el_cambio_de_hoy: boolean
  dias_sin_cambio: number
  tributos_por_aprobar: PorVencimiento
  tributos_por_pagar: PorVencimiento
  tributos_rechazados: number
  costos_de_subcontratos: number
  costos_observados: number
  planillas_por_pagar: { cantidad: number; falta: number }
  // Recursos Humanos y los reportes.
  planillas_por_cerrar: number
  permisos_sin_decidir: number
  extras_por_decidir: number
  planilla_por_enviar: number
  reportes_por_validar: { gerencia: number; gerencia_desde: string | null; rrhh: number; rrhh_desde: string | null }
  mis_reportes_diarios: { observados: number; de_hoy: number }
  ots_de_mantenimiento: { abierta: boolean; estado: string; en_planta: boolean }[]
  /** El día en que vence cada informe mensual en elaboración de las áreas de quien mira. */
  mis_informes_mensuales: string[]
  // Averías, trámites, seguridad y lo que siguió sin esperar.
  averias_por_atender: number
  averias_por_confirmar: number
  entre_areas: { me_tocan: number; hice_seguir: number }
  tramites: { por_anular: number; vencidos: number; observados: number }
  mis_acciones_de_seguridad: { vencidas: number; abiertas: number }
  seguridad: { por_clasificar: number; sin_accion: number; vencidas_de_otros: number }
  equipos_de_proteccion: { por_asignar: number; vencidos: number }
}

export type CuentaDelMenu = keyof CuentasDelMenu

/** Lo que la base contestó de una cuenta. Lanza si no la pudo contar: su globo dice «!», no cero. */
export type LeerCuenta = <K extends CuentaDelMenu>(cuenta: K) => CuentasDelMenu[K]

/** Pide esas cuentas de una vez, y las que no alcanzaron a contarse, hasta `hasta` (`pedirPorTandas`). */
export async function leerCuentasDelMenu(cuentas: CuentaDelMenu[], hasta: number): Promise<LeerCuenta> {
  const { leidas, fallas } = await pedirPorTandas(
    cuentas,
    async (tanda) => {
      const supabase = await createClient()
      const { data, error } = await supabase.rpc('cuentas_de_mi_puesto', { p_cuentas: tanda })
      if (error) throw new Error(error.message)
      return (data ?? []).flatMap(({ cuenta, dato, fallo }) => (cuenta ? [{ cuenta, dato, fallo }] : []))
    },
    hasta,
  )
  return (cuenta) => {
    if (!leidas.has(cuenta)) throw new Error(fallas.get(cuenta) ?? 'La base no contesta: esta cuenta no se llegó a contar.')
    return leidas.get(cuenta) as CuentasDelMenu[typeof cuenta]
  }
}
