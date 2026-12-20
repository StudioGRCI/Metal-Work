/**
 * Seguir sin esperar a otra área (plan de áreas conectadas pero independientes,
 * entrega 3; migración `20261225100000_compras_y_pagos_sin_esperar`). Cuando una
 * regla entre áreas «avisa», el paso que antes frenaba deja seguir con un motivo
 * corto de quien sigue: la base lo anota (`entre_areas_seguir`), el área que
 * no dio su paso recibe el aviso y el pendiente se cierra solo cuando lo da.
 *
 * Aquí vive lo que no es consulta: los códigos de las reglas que usan las
 * pantallas de compras y pagos, el nombre del campo del motivo y su largo. Las
 * reglas se leen en `src/lib/datos/reglas-entre-areas.ts`, y el motivo se
 * anota en `src/lib/entre-areas/seguir.ts`.
 */

// Sin imports de valores: `seguir-sin-esperar.test.mjs` lo carga con `node --test`.

/** Las tres reglas de la entrega 3, por lo que dejan hacer. */
export const REGLAS_DE_COMPRAS = {
  /** N.º 18: Almacén recibe la compra aunque Logística no haya marcado la entrega. */
  recibirSinEntrega: 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA',
  /** N.º 24: Tesorería paga a cuenta la OC con factura que Contabilidad todavía no registra. */
  pagarACuenta: 'FACTURA_REGISTRADA_PARA_PAGAR',
  /** N.º 28: Gerencia aprueba la OS aunque el proveedor no tenga cuenta bancaria. */
  aprobarSinCuenta: 'CUENTA_BANCARIA_PARA_APROBAR',
} as const

export type ReglaDeCompras = (typeof REGLAS_DE_COMPRAS)[keyof typeof REGLAS_DE_COMPRAS]

/**
 * Las tres reglas de la entrega 4 (materiales; migración
 * `20261226100000_materiales_sin_esperar`). Las dos primeras esperan dos días
 * hábiles y después dejan seguir con un motivo; la de la unidad avisa sin
 * pedirlo: Almacén la confirma al recibir.
 */
export const REGLAS_DE_MATERIALES = {
  /** N.º 15: Almacén revisa el pedido que Requerimientos todavía no valida. */
  pedidoSinValidar: 'PEDIDO_VALIDADO_PARA_ALMACEN',
  /** N.º 17: Logística compra el RQ cuyo stock Almacén todavía no revisa. */
  comprarSinRevision: 'STOCK_REVISADO_PARA_COMPRAR',
  /** N.º 20: Logística usa un material con la unidad por confirmar. */
  unidadPorConfirmar: 'UNIDAD_CONFIRMADA_DEL_MATERIAL',
} as const

export type ReglaDeMateriales = (typeof REGLAS_DE_MATERIALES)[keyof typeof REGLAS_DE_MATERIALES]

/** Las de personal (entrega 5A): la persona «por confirmar», sin motivo escrito. */
export const REGLAS_DE_PERSONAL = {
  /** N.º 30: Portería marca a quien no tiene ficha en Personal. */
  asistenciaPorConfirmar: 'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA',
  /** N.º 11: el supervisor pone en su reporte a quien no está en la lista del taller. */
  reportePorConfirmar: 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO',
} as const

export type ReglaDePersonal = (typeof REGLAS_DE_PERSONAL)[keyof typeof REGLAS_DE_PERSONAL]

/**
 * Las dos reglas del cronograma de cada área (entrega 5B), que gobiernan su
 * candado desde la migración 20261228100000.
 */
export const REGLAS_DEL_CRONOGRAMA = {
  /** N.º 9: sin la etapa de Recursos Humanos, el supervisor arma la de su área por confirmar. */
  etapaPorConfirmar: 'ETAPA_DEL_AREA_ARMADA_POR_RRHH',
  /** N.º 10: la actividad fuera del plazo del área se guarda marcada, y RR. HH. decide si amplía. */
  actividadFueraDelPlazo: 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD',
} as const

export type ReglaDelCronograma = (typeof REGLAS_DEL_CRONOGRAMA)[keyof typeof REGLAS_DEL_CRONOGRAMA]

/**
 * El vehículo y la avería (entrega 5C), que gobiernan su candado desde la
 * migración 20261229500000.
 */
export const REGLAS_DEL_VEHICULO_Y_LA_AVERIA = {
  /** N.º 14: a fabricación entra con su placa o su chasis, «OT por enlazar», y Administración la enlaza. */
  vehiculoPorEnlazar: 'OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO',
  /** N.º 35: el equipo que no está en el padrón se reporta «por confirmar», y Mantenimiento lo confirma. */
  equipoPorConfirmar: 'EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA',
} as const

export type ReglaDelVehiculoYLaAveria = (typeof REGLAS_DEL_VEHICULO_Y_LA_AVERIA)[keyof typeof REGLAS_DEL_VEHICULO_Y_LA_AVERIA]

/** Las de venta y garantías del plan (entregas 6A y 6B). */
export const REGLAS_DE_LA_VENTA = {
  /** N.º 2: Contabilidad factura contra la cotización aprobada antes de la OT, y la factura toma su código cuando Administración la carga. */
  facturaAntesDeLaOt: 'CODIGO_INTERNO_PARA_FACTURAR',
  /** N.º 4: Ventas registra el reclamo con la unidad «por confirmar» (escrita), y Diseño la confirma en Unidades. */
  unidadPorConfirmar: 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA',
  /** N.º 5: Calidad anota la causa antes de que la garantía esté terminada; el reclamo se cierra cuando Administración la da por terminada. */
  causaAntesDeTerminar: 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA',
} as const

export type ReglaDeLaVenta = (typeof REGLAS_DE_LA_VENTA)[keyof typeof REGLAS_DE_LA_VENTA]

/** Toda regla que una pantalla deja seguir con un motivo. */
export type ReglaQueDejaSeguir = ReglaDeCompras | ReglaDeMateriales

/** Si el rechazo es del motivo para seguir: entonces va junto a su campo, no al pie. */
export function esRechazoDelMotivo(error: string | null | undefined): boolean {
  return Boolean(error) && /por qué sigues sin esperar|El motivo va en una línea/.test(error ?? '')
}

/** El nombre del campo del motivo en todo formulario que deja seguir sin esperar. */
export const CAMPO_MOTIVO_PARA_SEGUIR = 'motivo_para_seguir'

/** Lo que acepta la base (`entre_areas_seguir`): de 5 a 300 letras, en una línea. */
export const LARGO_DEL_MOTIVO = { minimo: 5, maximo: 300 } as const

/**
 * El motivo tal como lo guarda la base: sin espacios de más a los lados ni
 * saltos de línea. `null` si no se escribió nada.
 */
export function limpiarMotivo(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const limpio = valor.replace(/\s+/g, ' ').trim()
  return limpio === '' ? null : limpio
}

/** Por qué el motivo no sirve, con las palabras de la base; `null` si sirve. */
export function problemaDelMotivo(motivo: string | null, espera: string): string | null {
  if (motivo === null || motivo.length < LARGO_DEL_MOTIVO.minimo) {
    return `Escribe en pocas palabras por qué sigues sin esperar a ${espera}.`
  }
  if (motivo.length > LARGO_DEL_MOTIVO.maximo) return 'El motivo va en una línea: hasta 300 letras.'
  return null
}
