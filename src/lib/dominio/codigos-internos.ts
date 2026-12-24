import type { Tono } from '@/components/ui/etiqueta-estado'
import { hoyLima, moneda, periodo } from '@/lib/format'
import { horasCortas } from './rrhh'

/**
 * Lo que comparten las pantallas de los códigos internos de Gerencia. Puro, sin
 * consultas: las cuentas y las etiquetas que no son de la base.
 */

/** El código como lo guarda la base: sin espacios de más y en mayúsculas (`normalizar_codigo_interno`). */
export function normalizarCodigo(codigo: string): string {
  return codigo.trim().replace(/\s+/g, ' ').toUpperCase()
}

/**
 * Si lo escrito tiene la forma del número de una OT: «OT 2921-2026», también a
 * medias o con otros separadores, o el número solo, como viene en el papel
 * («2921-2026», «2921»). El mantenimiento y la garantía se costean por el
 * número de su OT, y ningún código de unidad empieza así (todos empiezan con
 * letras). La base mira lo mismo (`es_codigo_de_ot`, migración 20261120500000)
 * y no acepta uno que no sea el de una OT que existe.
 */
export function esCodigoDeOt(codigo: string): boolean {
  return /^(OT[^A-Z0-9]*[0-9]|[0-9]{1,6}([^A-Z0-9]+[0-9]{2,4})?$)/.test(codigo.trim().toUpperCase())
}

/**
 * El código con que se costea una OT. La de mantenimiento o de garantía no
 * tiene código interno: va por el de su OT («OT 2921-2026», `codigo_de_la_ot`),
 * aunque su unidad tenga el de su fabricación; sus materiales, su caja, sus
 * horas y los gastos de su pestaña Costos se cargan ahí (migración
 * 20261120500000). Las demás, por el código de su unidad. Vacío si no tiene.
 */
export function codigoDeCosteoDeLaOt(orden: { tipo_trabajo: string; numero: string }, codigoDeLaUnidad: string | null | undefined): string {
  if (orden.tipo_trabajo === 'MANTENIMIENTO' || orden.tipo_trabajo === 'GARANTIA') return normalizarCodigo(`OT ${orden.numero}`)
  return normalizarCodigo(codigoDeLaUnidad ?? '')
}

/**
 * La placa solo por sus letras y números, como la compara la base al vincular
 * la salida a una unidad (registrar_salida_material): «W22MQ0» y «W22 MQ0» son
 * la W22-MQ0.
 */
export function llavePlaca(placa: string): string {
  return placa.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * Los vehículos de una placa ya normalizada: los que la tienen tal cual y, si
 * ninguno, los que tienen sus mismas letras y números, como los vincula la base
 * a la salida. La usan la salida del kardex y su página (para el aviso del RQ
 * cuyo código es una placa): eran dos copias de la misma búsqueda.
 */
export function vehiculosDeLaPlaca<T extends { placa: string | null }>(unidades: readonly T[], placa: string): T[] {
  const talCual = unidades.filter((u) => u.placa !== null && normalizarCodigo(u.placa) === placa)
  return talCual.length > 0 || llavePlaca(placa) === '' ? talCual : unidades.filter((u) => llavePlaca(u.placa ?? '') === llavePlaca(placa))
}

/**
 * La llave para ver si dos códigos son el mismo mal escrito: solo letras y
 * números, y la O como cero. En el sistema conviven `PLA_SR_O4_1_26/28` (con O)
 * y `PLA_SR_04_1_26/27` (con cero), y `ABR_CM_N1_1_26-12` junto a
 * `ABR_CM_N1_1_26/12`: la base no puede saber si son uno, Gerencia sí.
 */
export function llaveParecido(codigo: string): string {
  return codigo.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0')
}

/** Para cada código, los otros que se escriben casi igual. */
export function parecidos(codigos: string[]): Map<string, string[]> {
  const grupos = new Map<string, string[]>()
  for (const c of codigos) {
    const llave = llaveParecido(c)
    grupos.set(llave, [...(grupos.get(llave) ?? []), c])
  }
  const resultado = new Map<string, string[]>()
  for (const c of codigos) {
    const otros = (grupos.get(llaveParecido(c)) ?? []).filter((o) => o !== c)
    if (otros.length > 0) resultado.set(c, otros)
  }
  return resultado
}

/**
 * Lo que lleva costado un código, en soles: mano de obra con los recargos de sus
 * horas extras y de sus domingos y feriados, materiales salidos del almacén, órdenes de servicio aprobadas
 * sin IGV, recibos por honorarios por su bruto, gastos del mes, egresos de
 * caja con el código, gastos aprobados en la OT y su merma (migración
 * 20261017300000), y lo que compró un área, que no pasa por el almacén
 * (20270123100000). Las demás compras NO entran: lo comprado se cuenta cuando
 * sale del almacén para el código. Los dólares van a soles al cambio que registra Contabilidad; los de una línea sin cambio cargado quedan
 * aparte (`usd`) y no suman, porque sin cambio no se adivinan.
 */
export function costoDelCodigo(c: { costo_pen: number; usd_sin_cambio: number }) {
  return { pen: c.costo_pen, usd: c.usd_sin_cambio }
}

/** «S/ 230.00 + US$ 10.00», o una sola moneda cuando la otra está en cero. */
export function montoMixto(pen: number, usd: number) {
  if (usd > 0 && pen === 0) return moneda(usd, 'USD')
  return usd > 0 ? `${moneda(pen)} + ${moneda(usd, 'USD')}` : moneda(pen)
}

/**
 * Por qué las partes no dan el total a ojo: cada parte va en su moneda y el
 * total en soles. Con la línea, Gerencia suma y cuadra. `null` sin dólares.
 */
/** Cuánto cambió el costo de hoy desde el que se congeló al cerrar el costeo, en soles y al céntimo. */
export function cambioDesdeElCierre(costoDeHoy: number, cerrado: number) {
  return Math.round((costoDeHoy - cerrado) * 100) / 100
}

/** Lo que deja incompleto un costo, contado («2 salidas sin precio · 8 h sin costo»); `null` si nada. */
export function faltanteDelCosto(f: { sinPrecio: number; horasSinCosto: number; sinCambio: number }) {
  const partes = [
    f.sinPrecio > 0 && `${f.sinPrecio} ${f.sinPrecio === 1 ? 'salida' : 'salidas'} sin precio`,
    f.horasSinCosto > 0 && `${horasCortas(f.horasSinCosto)} sin costo`,
    f.sinCambio > 0 && `${f.sinCambio} ${f.sinCambio === 1 ? 'línea' : 'líneas'} en dólares sin cambio`,
  ].filter(Boolean)
  return partes.length > 0 ? `Incompleto: ${partes.join(' · ')}` : null
}

export function dolaresAlCambio(c: { usd_al_cambio: number; usd_en_soles: number }) {
  if (c.usd_al_cambio <= 0) return null
  return `Lo que está en dólares (${moneda(c.usd_al_cambio, 'USD')}) suma ${moneda(c.usd_en_soles)}: cada orden de servicio con el monto en soles que guarda, y lo demás al cambio de Contabilidad del día de cada línea. Con eso, las partes en soles dan el costo hasta hoy.`
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

type DondeAparece = {
  reportes: number
  salidas: number
  requerimientos: number
  compras: number
  unidades: number
  ordenes: number
  servicios: number
  subcontratos: number
  vehiculos: number
  horas: number
  /** Del costo completo: un código que solo está en la caja o en un gasto de la OT no está «solo en anulados». */
  egresos_caja?: number
  gastos_ot_pen?: number
  gastos_ot_usd?: number
  /** Los subcontratos de mano de obra de RR. HH.: cuestan desde que se registran, con recibo o sin él. */
  mano_obra_subcontratada?: { subcontratos: number }
}

/**
 * Lo que Diseño cargó en el código: un código puede tener planos antes que
 * cualquier documento. `ultimo_cambio` sale solo de lo vigente, DXF incluidos.
 */
type DeDiseno = { planos: number; materiales: number; etapas: number; ultimo_cambio: string | null }

/** Dónde aparece un código, en una línea: «4 reportes · 3 salidas del almacén · 1 RQ». */
export function dondeAparece(c: DondeAparece, diseno?: DeDiseno): string {
  const partes = lugaresDelCodigo(c, diseno)
  return partes.length > 0 ? partes.join(' · ') : 'Solo en documentos anulados'
}

/** Cada lugar vigente donde está escrito el código; ninguno si solo quedó en documentos anulados. */
export function lugaresDelCodigo(c: DondeAparece, diseno?: DeDiseno): string[] {
  // La lista no trae cuántos DXF hay: se sabe porque algo vigente hay, y no es lo demás.
  const soloDxf = Boolean(diseno?.ultimo_cambio) && diseno!.planos + diseno!.materiales + diseno!.etapas === 0
  return [
    diseno && diseno.planos > 0 && plural(diseno.planos, 'plano', 'planos'),
    diseno && diseno.etapas > 0 && plural(diseno.etapas, 'etapa', 'etapas'),
    diseno && diseno.materiales > 0 && 'lista de materiales',
    soloDxf && 'archivos DXF',
    c.reportes > 0 && plural(c.reportes, 'reporte diario', 'reportes diarios'),
    c.reportes === 0 && c.horas > 0 && 'horas de RR. HH.',
    c.salidas > 0 && plural(c.salidas, 'salida del almacén', 'salidas del almacén'),
    c.requerimientos > 0 && plural(c.requerimientos, 'RQ', 'RQ'),
    c.compras > 0 && plural(c.compras, 'OC', 'OC'),
    c.servicios > 0 && plural(c.servicios, 'OS', 'OS'),
    c.subcontratos > 0 && plural(c.subcontratos, 'recibo por honorarios', 'recibos por honorarios'),
    (c.mano_obra_subcontratada?.subcontratos ?? 0) > 0 &&
      plural(c.mano_obra_subcontratada?.subcontratos ?? 0, 'subcontrato de mano de obra', 'subcontratos de mano de obra'),
    c.unidades > 0 && plural(c.unidades, 'unidad', 'unidades'),
    c.ordenes > 0 && plural(c.ordenes, 'OT', 'OT'),
    c.vehiculos > 0 && plural(c.vehiculos, 'ingreso a la planta', 'ingresos a la planta'),
    (c.gastos_ot_pen ?? 0) + (c.gastos_ot_usd ?? 0) > 0 && 'gastos aprobados en la OT',
    (c.egresos_caja ?? 0) > 0 && plural(c.egresos_caja ?? 0, 'egreso de caja', 'egresos de caja'),
  ].filter((parte): parte is string => Boolean(parte))
}

/**
 * Lo que va en lugar de «S/ 0.00» cuando no hay nada con precio pero sí cosas sin
 * él: un cero ahí se lee como «no costó nada», y lo que pasa es que falta el precio.
 */
export function faltaElPrecio(monto: number, pendientes: number, etiqueta = 'Sin precio'): string | null {
  return monto === 0 && pendientes > 0 ? etiqueta : null
}

/** PLANTA agrupa el trabajo de la planta que no es de una unidad: no tiene avance. */
export const CODIGO_SIN_AVANCE = 'PLANTA'

/**
 * El código del requerimiento de Administración que es de todas las unidades:
 * lo que sale del almacén con él se reparte en partes iguales entre los códigos
 * que trabajaron ese mes (migración 20261017401000). No es una unidad.
 */
export const CODIGO_TODOS_LOS_ACTIVOS = 'TODOS LOS ACTIVOS'

/**
 * Un código que ofrece el buscador de código interno (`EntradaCodigoInterno`),
 * como lo da `codigos_internos_para_elegir` (migración 20261020190000).
 */
export type CodigoParaElegir = {
  codigo: string
  /** La placa y la marca y modelo, o el vehículo que anotó la portería; vacío si el sistema no lo sabe. */
  unidad: string | null
  /** Gerencia cerró su costeo al entregar la unidad: no se ofrece, pero se reconoce si alguien lo escribe. */
  cerrado: boolean
  /** Es el código de una unidad del padrón: entre dos casi iguales, el bueno. */
  registrada: boolean
}

/** Los que no son de una unidad y van primero en la lista: PLANTA, OFICINA. */
export type CodigoFijo = { codigo: string; detalle: string }

/**
 * Los códigos que no son de una unidad, primeros en el buscador de código: lo
 * de la planta y lo de la oficina.
 */
export const CODIGO_FIJO_PLANTA = { codigo: 'PLANTA', detalle: 'No es para una unidad: lo de la planta' }
export const CODIGO_FIJO_OFICINA = { codigo: 'OFICINA', detalle: 'No es para una unidad: lo de la oficina' }
/** Los dos que no son de una unidad, para los formularios de gastos: la caja, la compra directa, el servicio. */
export const CODIGOS_FIJOS: CodigoFijo[] = [CODIGO_FIJO_PLANTA, CODIGO_FIJO_OFICINA]

/** PLANTA y TODOS LOS ACTIVOS no son una unidad: no avanzan, no se venden y su costeo no se cierra. */
export function noEsUnidad(codigo: string) {
  return codigo === CODIGO_SIN_AVANCE || codigo === CODIGO_TODOS_LOS_ACTIVOS
}

/** Si al código le toca lo que Diseño entrega por unidad: ni PLANTA, ni «todos los activos», ni OFICINA. */
export function esUnidadDeDiseno(codigo: string) {
  return !noEsUnidad(codigo) && codigo !== CODIGO_FIJO_OFICINA.codigo
}

/**
 * De dónde sale el porcentaje de un código, en una línea, con lo que devuelve
 * `codigos_internos_avance`. Sin fila, el código no tiene etapas ni reportes y
 * va en 0 %.
 */
export function origenDelAvance(
  codigo: string,
  a: { fuente: 'PLANOS' | 'ETAPAS' | 'REPORTES'; etapas: number; etapas_terminadas: number; trabajos: number; trabajos_terminados: number } | undefined,
): string {
  if (codigo === CODIGO_SIN_AVANCE) return 'PLANTA no es una unidad: no lleva avance'
  if (codigo === CODIGO_TODOS_LOS_ACTIVOS) return 'No es una unidad: lo que sale con él se reparte entre los códigos que trabajaron ese mes'
  if (!a) return 'Sin etapas ni reporte diario: todavía no avanza'
  if (a.fuente === 'PLANOS') {
    return `Por los planos de Diseño, cada uno con su % de la unidad${a.etapas > 0 ? `, y el resto por sus ${plural(a.etapas, 'etapa', 'etapas')}` : ''}`
  }
  if (a.fuente === 'ETAPAS') {
    return `Por sus ${plural(a.etapas, 'etapa', 'etapas')}: ${a.etapas_terminadas} ${a.etapas_terminadas === 1 ? 'terminada' : 'terminadas'}`
  }
  return `Por el reporte diario, sin etapas: ${a.trabajos_terminados} de ${plural(a.trabajos, 'trabajo terminado', 'trabajos terminados')}`
}

type Def = { etiqueta: string; tono: Tono }

/**
 * Lo que devuelve `codigo_interno_documentos` en `tipo`, en el orden en que se
 * muestra: primero la OT y la cotización, que es lo que Gerencia busca.
 */
export const TIPO_DOCUMENTO_CODIGO: Record<string, { titulo: string; vacio: string }> = {
  OT: { titulo: 'Órdenes de trabajo', vacio: 'Sin OT: hoy solo se llega a la OT si su unidad lleva este código en Unidades.' },
  COTIZACION: { titulo: 'Cotizaciones', vacio: 'Sin cotización: hoy solo se llega a ella por la OT de la unidad.' },
  UNIDAD: { titulo: 'Unidades', vacio: 'Ninguna unidad de Unidades lleva este código.' },
  REQUERIMIENTO: { titulo: 'Requerimientos', vacio: 'Ningún requerimiento pidió insumos para este código.' },
  SERVICIO: { titulo: 'Órdenes de servicio', vacio: 'Logística no emitió órdenes de servicio con este código.' },
  VEHICULO: { titulo: 'Ingresos a la planta', vacio: 'Portería no registró ingresos de un vehículo con este código.' },
}

/** El estado de un ingreso a la planta, de una unidad y de una cotización PDF. */
export const ESTADO_DOCUMENTO_CODIGO: Record<string, Def> = {
  EN_PLANTA: { etiqueta: 'En la planta', tono: 'info' },
  SALIO: { etiqueta: 'Salió', tono: 'neutro' },
  ACTIVA: { etiqueta: 'Activa', tono: 'exito' },
  INACTIVA: { etiqueta: 'Desactivada', tono: 'neutro' },
  POR_REVISAR: { etiqueta: 'Por revisar', tono: 'aviso' },
  APROBADA: { etiqueta: 'Aprobada', tono: 'exito' },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'peligro' },
  ANULADA: { etiqueta: 'Anulada', tono: 'peligro' },
}

/** En qué va una orden de servicio del código: la decisión de Gerencia y, después, el trabajo. */
export const ESTADO_SERVICIO_CODIGO: Record<string, Def> = {
  POR_APROBAR: { etiqueta: 'Por aprobar', tono: 'aviso' },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'peligro' },
  // El mismo nombre que en Órdenes de servicio y Pagos de servicio: «Aprobada» aquí y «Emitida» allá era el mismo dato con dos nombres.
  EMITIDA: { etiqueta: 'Emitida', tono: 'neutro' },
  EN_EJECUCION: { etiqueta: 'En ejecución', tono: 'info' },
  CONFORME: { etiqueta: 'Conforme', tono: 'exito' },
  ANULADA: { etiqueta: 'Anulada', tono: 'peligro' },
}

/** Las pestañas del detalle de un código. */
export const VISTAS_CODIGO = [
  { valor: 'avance', etiqueta: 'Avance' },
  // Planos, DXF, la OT, la cotización, la factura y las fotos, juntos (2026-12-23).
  { valor: 'archivos', etiqueta: 'Archivos' },
  // Lo que carga Diseño por código (migración 20261015200000).
  { valor: 'etapas', etiqueta: 'Etapas' },
  // La ficha de taller de la unidad se llena desde el código (2026-10-26); se guarda en su OT.
  { valor: 'ficha', etiqueta: 'Ficha de taller' },
  { valor: 'planos', etiqueta: 'Planos' },
  { valor: 'materiales', etiqueta: 'Materiales' },
  { valor: 'costeo', etiqueta: 'Costeo' },
  { valor: 'personal', etiqueta: 'Personal' },
  { valor: 'documentos', etiqueta: 'RQ, OT y cotización' },
  // La factura de venta y su cobro cuelgan del código (migración 20261015124000).
  { valor: 'facturacion', etiqueta: 'Factura y cobro' },
] as const

export type VistaCodigo = (typeof VISTAS_CODIGO)[number]['valor']

export function vistaValida(valor: unknown): VistaCodigo {
  return VISTAS_CODIGO.some((v) => v.valor === valor) ? (valor as VistaCodigo) : 'avance'
}

/** El enlace al detalle: el código lleva «/», así que va en la consulta y no en la ruta. */
export function enlaceCodigo(codigo: string, vista?: VistaCodigo) {
  const query = new URLSearchParams({ codigo })
  if (vista && vista !== 'avance') query.set('vista', vista)
  return `/codigos-internos/detalle?${query}`
}

/** El detalle del gasto de un código para Requerimientos: como el de Gerencia, el código va en la consulta. */
export function enlaceGastoCodigo(codigo: string) {
  return `/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo })}`
}

/**
 * Lo que falta para cerrar el costeo de un código, con las palabras de su
 * pantalla. Vacío: se puede cerrar hoy. Lo usan el detalle del código (la línea
 * del cierre) y «Por decidir», para que la regla se lea en un solo lugar: el
 * código que espera a Logística, RR. HH. o Contabilidad no se le pide a Gerencia.
 * Su gemela en la base es `costeo_lo_que_falta_calculado` (migración
 * 20261230100000), la que usan el cierre y «Entre áreas»: si cambia una
 * condición aquí, cambia allá también.
 */
export function faltaParaCerrar(
  // Estructural, como el resumen del código: el dominio no importa de `datos`, que es solo del servidor.
  c: {
    materiales_sin_precio: number
    horas_sin_costo: number
    lineas_sin_cambio: number
    venta: { sin_igv: number; sin_cambio: number } | null
  },
  espera: { esperaElMes: boolean; faltaOficina: string[]; faltaPlanilla: string[] },
): string[] {
  const { esperaElMes, faltaOficina, faltaPlanilla } = espera
  // El pago de la oficina del mes en curso todavía no se le debe a RR. HH.: se
  // paga al terminar el mes. Solo los meses ya terminados van a su nombre.
  const mesEnCurso = `${hoyLima().slice(0, 7)}-01`
  const oficinaVencida = faltaOficina.filter((m) => m.slice(0, 10) < mesEnCurso)
  // Si el cierre ya espera que termine el mes, esa línea nombra el sueldo de la
  // oficina: el mes en curso no se repite.
  const oficinaEnCurso = esperaElMes ? [] : faltaOficina.filter((m) => m.slice(0, 10) >= mesEnCurso)
  const oficina = [
    oficinaVencida.length > 0 &&
      `registrar los pagos de la oficina de ${oficinaVencida.map((m) => periodo(m)).join(', ')} (RR. HH.: los pagos, o la fecha de ingreso de quien entró después)`,
    oficinaEnCurso.length > 0 &&
      `${oficinaVencida.length > 0 ? 'los de' : 'registrar los pagos de la oficina de'} ${oficinaEnCurso.map((m) => periodo(m)).join(', ')} cuando termine el mes`,
  ].filter((x): x is string => Boolean(x))
  return [
    c.materiales_sin_precio > 0 && `${c.materiales_sin_precio} ${c.materiales_sin_precio === 1 ? 'salida' : 'salidas'} del almacén sin precio`,
    c.horas_sin_costo > 0 && `${horasCortas(c.horas_sin_costo)} de personal sin costo`,
    c.lineas_sin_cambio > 0 && `${c.lineas_sin_cambio} ${c.lineas_sin_cambio === 1 ? 'línea' : 'líneas'} en dólares sin tipo de cambio`,
    // Con cotización, el cierre congela el margen: sin el IGV o el cambio de la venta saldría sin él.
    c.venta && c.venta.sin_igv > 0 &&
      `${c.venta.sin_igv === 1 ? 'confirmar si la cotización incluye IGV' : `confirmar si ${c.venta.sin_igv} cotizaciones incluyen IGV`} (Gerencia o Administración en el expediente de la OT, o Ventas al corregir la cotización)`,
    c.venta && c.venta.sin_cambio > 0 && 'el tipo de cambio del día en que se aprobó la cotización en dólares (lo registran Contabilidad o Administración)',
    esperaElMes && 'que termine el mes: los gastos del mes y el sueldo de la oficina se reparten por las horas del mes entero',
    oficina.length > 0 && oficina.join(', y '),
    faltaPlanilla.length > 0 &&
      `cerrar la planilla de taller de ${faltaPlanilla.map((m) => periodo(m)).join(', ')} (RR. HH., en Planillas: al cerrarla entra el ajuste de la mano de obra)`,
  ].filter((x): x is string => Boolean(x))
}
