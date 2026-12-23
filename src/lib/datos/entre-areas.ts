import 'server-only'

import { diasEnEspera, diasHabilesEnEspera } from '@/lib/datos/dias-en-espera'
import { reglasDeLaOt } from '@/lib/datos/estado-de-la-ot'
import {
  recorridoDeAverias,
  recorridoDeCotizaciones,
  recorridoDeOrdenesCompra,
  recorridoDeOrdenesServicio,
  recorridoDeReportesDiarios,
  recorridoDeRequerimientos,
} from '@/lib/datos/recorrido'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { enlaceCodigo } from '@/lib/dominio/codigos-internos'
import { soloCambiaDeEstadoHoy } from '@/lib/dominio/estado-de-la-ot'
import {
  agruparPorArea,
  juntarPartes,
  loQueEsperaLaOt,
  nombrarPlanos,
  planosPorRecibir,
  plegarLoQueEsperaDetras,
  quienPuede,
  resumirTablero,
  rutaDelDocumento,
  rutaDelPendiente,
  SIN_PUESTO,
  unificadorDeAreas,
  type AreaEntreAreas,
  type CuentaDelOrganigrama,
  type FilaEntreAreas,
  type RolDelOrganigrama,
  type TipoDeFila,
} from '@/lib/dominio/entre-areas'
import {
  describirRecorridoDeLaAveria,
  describirRecorridoDeLaCotizacion,
  describirRecorridoDeLaOrdenDeCompra,
  describirRecorridoDeLaOrdenDeServicio,
  describirRecorridoDelReporte,
  describirRecorridoDelRequerimiento,
  porCadaVistoDelReporte,
  type PasoDescrito,
} from '@/lib/dominio/recorrido'
import { definir, ESTADO_OT } from '@/lib/dominio/estados'
import { ESTADOS_RQ_ABIERTOS } from '@/lib/dominio/requerimientos'
import { fecha } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

/**
 * «Entre áreas» (plan de áreas conectadas pero independientes, entrega 1): lo
 * que hoy espera a cada área, reunido de sus pantallas. No se resuelve aquí:
 * cada fila lleva a la suya. Quién tiene cada documento lo dice su recorrido,
 * el mismo que se lee en su pantalla; la OT y los planos, que no tienen
 * recorrido, con las reglas de la base (`loQueEsperaLaOt`, `planosPorRecibir`).
 *
 * Cada fuente se lee con la sesión de quien mira y solo si su puesto la lee
 * entera: una parte presentada como el todo es peor que decir que falta. La que
 * no se pudo leer lo dice; nunca sale como «no hay nada».
 */
export type ClaveFuente =
  | 'cotizaciones'
  | 'requerimientos'
  | 'compras'
  | 'servicios'
  | 'reportes'
  | 'averias'
  | 'ordenes'
  | 'planos'
  | 'costeos'
  | 'pendientes'

export type FuenteEntreAreas = {
  clave: ClaveFuente
  /** Como se nombra en las notas de la pantalla: «las cotizaciones». */
  nombre: string
  /** LEIDA; SIN_LEER: falló la lectura; SIN_PERMISO: el puesto de quien mira no la lee entera. */
  estado: 'LEIDA' | 'SIN_LEER' | 'SIN_PERMISO'
  /** Llegó a su tope: puede haber más de lo que se ve. */
  nota: string | null
}

export type TableroEntreAreas = {
  areas: AreaEntreAreas[]
  resumen: { total: number; detenidos: number; masAntigua: FilaEntreAreas | null }
  fuentes: FuenteEntreAreas[]
  /** No se pudieron contar los días de las filas que no los traen de su recorrido. */
  diasSinLeer: boolean
  /** No se pudieron contar los días hábiles: no se puede decir qué está detenido. */
  habilesSinLeer: boolean
  /** No se pudieron leer las cuentas: las áreas salen como las nombra cada recorrido, sin juntar. */
  organigramaSinLeer: boolean
}

/** Una fila como la da su fuente, antes de saber de qué área es y cuántos días lleva. */
type Lectura = {
  id: string
  tipo: TipoDeFila
  que: string
  detalle: string | null
  codigo: string | null
  /** Quién la tiene, como lo dice el recorrido o la regla. */
  etiqueta: string | null
  /** El área del documento, para lo que el recorrido no nombra («Quien lo pidió»). */
  areaDelDocumento?: string | null
  /** La etiqueta ya es el área (la OT, los planos, el registro): no pasa por el organigrama. */
  yaEsArea?: boolean
  espera: string | null
  desde: string | null
  /** Los días que ya contó la base con su recorrido; sin ellos se cuentan aparte. */
  dias: number | null
  ruta: string | null
  sinCuenta?: boolean
  siguio?: { puesto: string; motivo: string } | null
  dependeDe?: string | null
}

type Leido = { filas: Lectura[]; nota?: string | null }

type Organigrama = {
  roles: RolDelOrganigrama[]
  cuentas: CuentaDelOrganigrama[]
  /** Los roles que tienen cada permiso de los que cuidan un paso de la OT. */
  rolesCon: (permiso: string) => string[]
}

const PERMISO_INICIAR_OT = 'ordenes.cambiar_estado'
const PERMISO_ENTREGAR_OT = 'ordenes.entregar'
const PERMISO_LIBERAR_OT = 'tesoreria.liberar'

/** Una incrustación llega como objeto o como lista de uno, según la llave. */
const uno = <T,>(valor: T | T[] | null | undefined): T | null => (Array.isArray(valor) ? (valor[0] ?? null) : (valor ?? null))

/** Si la lectura llegó a su tope, lo dice: la cuenta de esa fuente no puede pasar por el total. */
const siLlegoAlTope = (leidas: number, tope: number, cuales: string) =>
  leidas >= tope ? `Se leyeron ${cuales} y hay más: lo que falta está en su pantalla.` : null

/** Los pasos que alguien tiene ahora, ya en palabras. */
const ahora = (pasos: readonly PasoDescrito[]) => pasos.filter((p) => p.situacion === 'AHORA')

/**
 * Las cuentas y los roles, para saber de qué área es cada puesto y quién puede
 * dar los pasos que la base cuida con un permiso. Solo puestos, roles y áreas:
 * ningún nombre de persona.
 */
async function leerOrganigrama(): Promise<Organigrama> {
  const supabase = await createClient()
  // `puesto` es una columna calculada (el cargo, o el rol si no lo tiene): los tipos generados no la traen.
  type Cuenta = { id: string; puesto: string | null; rol_id: string | null; area_id: string | null; activo: boolean }
  const [roles, areas, leidas, permisos] = await Promise.all([
    supabase.from('roles').select('id, codigo, nombre'),
    supabase.from('areas').select('id, nombre'),
    todasLasFilas(() => supabase.from('usuarios').select('id, puesto, rol_id, area_id, activo'), ['id']),
    supabase.from('roles_permisos').select('rol_id, permiso_codigo').in('permiso_codigo', [PERMISO_INICIAR_OT, PERMISO_ENTREGAR_OT, PERMISO_LIBERAR_OT]),
  ])
  const cuentas = { data: leidas.data as unknown as Cuenta[], error: leidas.error }
  if (roles.error) throw new Error(`No se pudieron leer los roles: ${roles.error.message}`)
  if (areas.error) throw new Error(`No se pudieron leer las áreas: ${areas.error.message}`)
  if (cuentas.error) throw new Error(`No se pudieron leer los puestos de las cuentas: ${cuentas.error.message}`)
  if (permisos.error) throw new Error(`No se pudo leer quién pasa la OT a «En proceso», quién libera su salida y quién la entrega: ${permisos.error.message}`)
  const codigoDelRol = new Map((roles.data ?? []).map((r) => [r.id, r.codigo]))
  const nombreDelArea = new Map((areas.data ?? []).map((a) => [a.id, a.nombre]))
  return {
    roles: (roles.data ?? []).map((r) => ({ codigo: r.codigo, nombre: r.nombre })),
    cuentas: cuentas.data.map((c) => ({
      puesto: c.puesto,
      rol: c.rol_id ? (codigoDelRol.get(c.rol_id) ?? null) : null,
      area: c.area_id ? (nombreDelArea.get(c.area_id) ?? null) : null,
      activa: c.activo,
    })),
    rolesCon: (permiso) =>
      (permisos.data ?? []).flatMap((p) => (p.permiso_codigo === permiso && codigoDelRol.has(p.rol_id) ? [codigoDelRol.get(p.rol_id) as string] : [])),
  }
}

/** Cuántas cotizaciones lee su lista: las mismas, para que toda fila se encuentre allá. */
const TOPE_COTIZACIONES = 200
/** El tope de las listas de compras, de servicios y de lo demás. */
const TOPE = 300

/**
 * Las cotizaciones vivas: la que espera la revisión de Gerencia, la corrección
 * de Ventas, su código y su OT, su factura o su cobro. Con varias unidades, cada
 * unidad espera lo suyo y va en su fila.
 */
async function leerCotizaciones(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('v_cotizaciones_pdf')
    .select('id, numero, estado, cliente, carroceria, cantidad_unidades, codigo_interno, archivada_en, creado_en')
    .order('creado_en', { ascending: false })
    .limit(TOPE_COTIZACIONES)
  if (error) throw new Error(`No se pudieron leer las cotizaciones: ${error.message}`)
  const vivas = (data ?? []).filter((c): c is typeof c & { id: string } => Boolean(c.id) && !c.archivada_en && c.estado !== 'ANULADA')
  const recorridos = await recorridoDeCotizaciones(vivas.map((c) => c.id))
  return {
    nota: siLlegoAlTope(data?.length ?? 0, TOPE_COTIZACIONES, `las ${TOPE_COTIZACIONES} cotizaciones más recientes`),
    filas: vivas.flatMap((c) =>
      ahora(describirRecorridoDeLaCotizacion(recorridos.get(c.id) ?? [])).map((p): Lectura => {
        const deUnidad = p.unidad != null && (p.unidades ?? 1) > 1
        return {
          id: `cotizacion:${c.id}:${p.paso}:${p.unidad ?? 0}`,
          tipo: 'COTIZACION',
          que: `Cotización ${c.numero ?? 'sin número'}${deUnidad ? ` · unidad ${p.unidad} de ${p.unidades}` : ''}`,
          detalle: juntarPartes([c.cliente, c.carroceria]),
          // El código de la cotización es el de su única unidad: con varias, cada una lleva el suyo en su OT.
          codigo: (c.cantidad_unidades ?? 1) > 1 ? null : c.codigo_interno,
          etiqueta: p.puesto,
          espera: p.nota ?? p.titulo,
          desde: p.en,
          dias: p.dias,
          ruta: rutaDelDocumento('COTIZACION', c.id, c.numero, null),
        }
      }),
    ),
  }
}

/** Lo que el RQ espera cuando ya va en una orden de compra: su detalle es esa OC. */
const ESPERAS_DEL_RQ_POR_SU_OC = new Set(['POR_PROGRAMAR', 'OC_POR_APROBAR', 'PENDIENTE_RECOJO', 'EN_RECOJO', 'RECOGIDO', 'POR_VALIDAR', 'OBSERVADO', 'POR_REPONER'])

/** Los requerimientos abiertos, del más antiguo al más nuevo. */
async function leerRequerimientos(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('requerimientos')
    .select('id, numero, codigo_interno, creado_en, area:areas!requerimientos_area_id_fkey(nombre)')
    .in('estado', [...ESTADOS_RQ_ABIERTOS])
    .order('creado_en')
    .limit(TOPE)
  if (error) throw new Error(`No se pudieron leer los requerimientos: ${error.message}`)
  type Fila = { id: string; numero: string; codigo_interno: string | null; area: { nombre: string } | { nombre: string }[] | null }
  const abiertos = (data ?? []) as unknown as Fila[]
  const recorridos = await recorridoDeRequerimientos(abiertos.map((r) => r.id))
  return {
    nota: siLlegoAlTope(abiertos.length, TOPE, `los ${TOPE} requerimientos abiertos más antiguos`),
    filas: abiertos.flatMap((r) => {
      const area = uno(r.area)?.nombre ?? null
      return ahora(describirRecorridoDelRequerimiento(recorridos.get(r.id) ?? [])).map((p): Lectura => ({
        id: `requerimiento:${r.id}:${p.paso}`,
        tipo: 'REQUERIMIENTO',
        que: r.numero,
        detalle: area ? `Para ${area}` : null,
        codigo: r.codigo_interno,
        etiqueta: p.puesto,
        areaDelDocumento: area,
        espera: p.nota ?? p.titulo,
        desde: p.en,
        dias: p.dias,
        ruta: rutaDelDocumento('REQUERIMIENTO', r.id, r.numero, r.codigo_interno),
        dependeDe: p.espera && ESPERAS_DEL_RQ_POR_SU_OC.has(p.espera) ? p.detalle : null,
      }))
    }),
  }
}

/** Las órdenes de compra que todavía no llegaron completas, de las 300 más recientes: las de su lista. */
async function leerCompras(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ordenes_compra_materiales')
    .select('id, numero, referencia, proveedor, codigo_interno, aprobacion, anulada_en, creado_en, area:areas!ordenes_compra_materiales_area_id_fkey(nombre)')
    .order('creado_en', { ascending: false })
    .limit(TOPE)
  if (error) throw new Error(`No se pudieron leer las órdenes de compra: ${error.message}`)
  type Fila = {
    id: string
    numero: string | null
    referencia: string | null
    proveedor: string | null
    codigo_interno: string | null
    aprobacion: string
    anulada_en: string | null
    area: { nombre: string } | { nombre: string }[] | null
  }
  const leidas = (data ?? []) as unknown as Fila[]
  const vivas = leidas.filter((o) => o.aprobacion !== 'RECHAZADA' && o.aprobacion !== 'ANULADA' && !o.anulada_en)
  const recorridos = await recorridoDeOrdenesCompra(vivas.map((o) => o.id))
  return {
    nota: siLlegoAlTope(leidas.length, TOPE, `las ${TOPE} órdenes de compra más recientes`),
    filas: vivas.flatMap((o) => {
      const area = uno(o.area)?.nombre ?? null
      return ahora(describirRecorridoDeLaOrdenDeCompra(recorridos.get(o.id) ?? [])).map((p): Lectura => ({
        id: `compra:${o.id}:${p.paso}`,
        tipo: 'ORDEN_COMPRA',
        que: nombreDeOc(o),
        detalle: juntarPartes([o.proveedor, area ? `Para ${area}` : null]),
        codigo: o.codigo_interno,
        etiqueta: p.puesto,
        areaDelDocumento: area,
        espera: p.nota ?? p.titulo,
        desde: p.en,
        dias: p.dias,
        ruta: rutaDelDocumento('ORDEN_COMPRA', o.id, o.numero, o.codigo_interno),
      }))
    }),
  }
}

/** Las órdenes de servicio emitidas o en ejecución. */
async function leerServicios(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('ordenes_servicio')
    .select('id, numero, proveedor, descripcion, codigo_interno, aprobacion, creado_en, area:areas!ordenes_servicio_area_id_fkey(nombre)')
    .in('estado', ['EMITIDA', 'EN_EJECUCION'])
    .order('creado_en', { ascending: false })
    .limit(TOPE)
  if (error) throw new Error(`No se pudieron leer las órdenes de servicio: ${error.message}`)
  type Fila = {
    id: string
    numero: string
    proveedor: string | null
    descripcion: string | null
    codigo_interno: string | null
    aprobacion: string
    area: { nombre: string } | { nombre: string }[] | null
  }
  const leidas = (data ?? []) as unknown as Fila[]
  const vivas = leidas.filter((s) => s.aprobacion !== 'RECHAZADA')
  const recorridos = await recorridoDeOrdenesServicio(vivas.map((s) => s.id))
  return {
    nota: siLlegoAlTope(leidas.length, TOPE, `las ${TOPE} órdenes de servicio abiertas más recientes`),
    filas: vivas.flatMap((s) => {
      const area = uno(s.area)?.nombre ?? null
      return ahora(describirRecorridoDeLaOrdenDeServicio(recorridos.get(s.id) ?? [])).map((p): Lectura => ({
        id: `servicio:${s.id}:${p.paso}`,
        tipo: 'ORDEN_SERVICIO',
        que: `Orden de servicio ${s.numero}`,
        detalle: juntarPartes([s.proveedor, s.descripcion]),
        codigo: s.codigo_interno,
        etiqueta: p.puesto,
        areaDelDocumento: area,
        espera: p.nota ?? p.titulo,
        desde: p.en,
        dias: p.dias,
        ruta: rutaDelDocumento('ORDEN_SERVICIO', s.id, s.numero, s.codigo_interno),
      }))
    }),
  }
}

/**
 * Los reportes diarios que esperan un visto o su corrección. El observado que
 * ya se corrigió queda anulado, así que todo lo que sale de aquí espera a alguien.
 */
async function leerReportes(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reportes_diarios')
    .select('id, fecha, codigo_interno, asunto, creado_en, area:areas!reportes_diarios_area_id_fkey(nombre)')
    .is('anulado_en', null)
    .or('observado_en.not.is.null,visto_gerencia_en.is.null,visto_rrhh_en.is.null')
    .order('fecha')
    .order('creado_en')
    .limit(TOPE)
  if (error) throw new Error(`No se pudieron leer los reportes diarios: ${error.message}`)
  type Fila = { id: string; fecha: string; codigo_interno: string | null; asunto: string | null; area: { nombre: string } | { nombre: string }[] | null }
  const leidos = (data ?? []) as unknown as Fila[]
  const recorridos = await recorridoDeReportesDiarios(leidos.map((r) => r.id))
  return {
    nota: siLlegoAlTope(leidos.length, TOPE, `los ${TOPE} reportes diarios más antiguos que esperan`),
    filas: leidos.flatMap((r) => {
      const area = uno(r.area)?.nombre ?? null
      // El que espera a Gerencia y a Recursos Humanos a la vez sale en las dos, cada una con su visto: en una
      // tarjeta aparte («Gerencia y Recursos Humanos») ninguna de las dos lo encontraba entre lo suyo.
      return ahora(describirRecorridoDelReporte(recorridos.get(r.id) ?? [])).flatMap(porCadaVistoDelReporte).map((p): Lectura => ({
        id: `reporte:${r.id}:${p.paso}`,
        tipo: 'REPORTE_DIARIO',
        que: `Reporte diario del ${fecha(r.fecha)}`,
        detalle: juntarPartes([area ? `Supervisión de ${area}` : null, r.asunto]),
        codigo: r.codigo_interno,
        etiqueta: p.puesto,
        areaDelDocumento: area,
        espera: p.nota ?? p.titulo,
        desde: p.en,
        dias: p.dias,
        ruta: rutaDelDocumento('REPORTE_DIARIO', r.id, null, r.codigo_interno),
      }))
    }),
  }
}

/** Los reportes de avería que esperan a Mantenimiento o a quien los reportó. */
async function leerAverias(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc('averias_visibles', { p_id: null })
    .select('id, numero, estado, equipo_codigo, equipo_descripcion, area, creado_en')
    .in('estado', ['REPORTADA', 'EN_ATENCION', 'CERRADA'])
    .order('creado_en')
    .order('numero')
    .limit(TOPE)
  if (error) throw new Error(`No se pudieron leer los reportes de avería: ${error.message}`)
  const vivas = (data ?? []).filter((a): a is typeof a & { id: string } => Boolean(a.id))
  const recorridos = await recorridoDeAverias(vivas.map((a) => a.id))
  return {
    nota: siLlegoAlTope(vivas.length, TOPE, `los ${TOPE} reportes de avería más antiguos que esperan`),
    filas: vivas.flatMap((a) =>
      ahora(describirRecorridoDeLaAveria(recorridos.get(a.id) ?? [])).map((p): Lectura => ({
        id: `averia:${a.id}:${p.paso}`,
        tipo: 'AVERIA',
        que: `Avería ${a.numero ?? 'sin número'}`,
        detalle: juntarPartes([a.equipo_codigo, a.equipo_descripcion, a.area]),
        codigo: null,
        etiqueta: p.puesto,
        areaDelDocumento: a.area,
        espera: p.nota ?? p.titulo,
        desde: p.en,
        dias: p.dias,
        ruta: rutaDelDocumento('AVERIA', a.id, a.numero, null),
      })),
    ),
  }
}

/**
 * Las OT que no empezaron, las que terminaron y no se entregaron, y las que ya
 * salieron de la planta y siguen sin su acta. No tienen recorrido: qué esperan
 * sale de las reglas de la base en el modo en que estén hoy (`loQueEsperaLaOt`
 * con `reglasDeLaOt`), y quién puede pasarlas a «En proceso» o registrar su
 * acta, de los permisos de cada rol.
 *
 * Con cada una viene la liberación de Tesorería (`ver_liberaciones` la da a
 * quien ve la orden): mientras falte, la OT que espera su acta la tiene
 * Tesorería, porque sin la liberación el acta no entra.
 *
 * De las entregadas se traen solo las que la base no dejó marcadas «con acta»
 * (`estado_segun`), y el acta se confirma en su tabla, como en
 * `ordenesQueEsperanElActa`: la lee quien tiene `ordenes.ver`, lo mismo que
 * pide esta fuente. El filtro va plano, como allá (los cuatro estados, y de
 * ellos la que no está entregada o no tiene la marca del acta): un `and(…)`
 * anidado dentro del `or` no lo sabe traducir el banco local.
 *
 * La garantía y el mantenimiento, terminados o entregados, no salen mientras la
 * regla 7 esté quitada: su OT solo cambia de estado y no se le pide la
 * liberación ni el acta (`loQueEsperaLaOt` con `soloCambiaDeEstadoHoy`). Sin
 * empezar esperan su primer registro, como toda OT.
 */
async function leerOrdenes(organigrama: Promise<Organigrama>): Promise<Leido> {
  const supabase = await createClient()
  const [org, reglas, { data, error }] = await Promise.all([
    organigrama,
    reglasDeLaOt(),
    supabase
      .from('ordenes_trabajo')
      .select(
        'id, numero, estado, estado_segun, estado_desde, tipo_trabajo, plan_etapas_manual, creado_en, fecha_fin_real, cliente:clientes(razon_social), unidad:unidades(codigo_interno), tipo_carroceria:tipos_carroceria(nombre),' +
          ' etapas:ot_etapas!ot_etapas_orden_id_fkey(fecha_inicio_programada, fecha_fin_programada, creado_en, actualizado_en),' +
          ' actas:ot_entregas!ot_entregas_orden_id_fkey(id, anulada_en),' +
          ' liberacion:liberaciones_tesoreria!liberaciones_tesoreria_orden_id_fkey(liberado_en)',
      )
      .in('estado', ['APROBADA', 'PROGRAMADA', 'TERMINADA', 'ENTREGADA'])
      .or('estado.neq.ENTREGADA,estado_segun.is.null,estado_segun.neq.ACTA')
      .order('creado_en')
      .limit(TOPE),
  ])
  if (error) throw new Error(`No se pudieron leer las órdenes de trabajo: ${error.message}`)
  type Fila = {
    id: string
    numero: string
    estado: string
    estado_segun: string | null
    estado_desde: string | null
    tipo_trabajo: string | null
    plan_etapas_manual: boolean
    creado_en: string | null
    fecha_fin_real: string | null
    cliente: { razon_social: string | null } | { razon_social: string | null }[] | null
    unidad: { codigo_interno: string | null } | { codigo_interno: string | null }[] | null
    tipo_carroceria: { nombre: string | null } | { nombre: string | null }[] | null
    etapas: { fecha_inicio_programada: string | null; fecha_fin_programada: string | null; creado_en: string | null; actualizado_en: string | null }[] | null
    actas: { id: string; anulada_en: string | null } | { id: string; anulada_en: string | null }[] | null
    liberacion: { liberado_en: string | null } | { liberado_en: string | null }[] | null
  }
  const ordenes = (data ?? []) as unknown as Fila[]
  const puedeDar = {
    iniciar: quienPuede(org.rolesCon(PERMISO_INICIAR_OT), org.roles, org.cuentas),
    entregar: quienPuede(org.rolesCon(PERMISO_ENTREGAR_OT), org.roles, org.cuentas),
    liberar: quienPuede(org.rolesCon(PERMISO_LIBERAR_OT), org.roles, org.cuentas),
  }
  return {
    nota: siLlegoAlTope(ordenes.length, TOPE, `las ${TOPE} órdenes de trabajo más antiguas que esperan`),
    filas: ordenes.flatMap((o): Lectura[] => {
      const espera = loQueEsperaLaOt(
        {
          estado: o.estado,
          planManual: o.plan_etapas_manual,
          creadaEn: o.creado_en,
          terminadaEn: o.fecha_fin_real,
          etapas: (o.etapas ?? []).map((e) => ({
            inicio: e.fecha_inicio_programada,
            fin: e.fecha_fin_programada,
            creadaEn: e.creado_en,
            actualizadaEn: e.actualizado_en,
          })),
          estadoDesde: o.estado_desde,
          // La anulada no cuenta: la OT vuelve a esperar su acta.
          sinActa: o.estado === 'ENTREGADA' && ![o.actas ?? []].flat().some((a) => !a.anulada_en),
          liberada: Boolean(uno(o.liberacion)),
          liberadaEn: uno(o.liberacion)?.liberado_en ?? null,
          actaAnuladaEn: [o.actas ?? []].flat().map((a) => a.anulada_en).sort().at(-1) ?? null,
          soloCambiaDeEstado: soloCambiaDeEstadoHoy(o.tipo_trabajo, reglas),
        },
        puedeDar,
        reglas,
      )
      if (!espera) return []
      const codigo = uno(o.unidad)?.codigo_interno ?? null
      return [
        {
          id: `orden:${o.id}`,
          tipo: 'ORDEN_TRABAJO',
          que: `OT ${o.numero}`,
          detalle: juntarPartes([uno(o.cliente)?.razon_social, uno(o.tipo_carroceria)?.nombre]),
          codigo,
          etiqueta: espera.tiene,
          yaEsArea: true,
          espera: espera.espera,
          desde: espera.desde,
          dias: null,
          ruta: rutaDelDocumento('ORDEN_TRABAJO', o.id, o.numero, codigo),
          sinCuenta: espera.sinCuenta,
        },
      ]
    }),
  }
}

/**
 * Los planos que Diseño envió y el área todavía no marcó recibidos, juntos por
 * área y código. Lo detenido sin candado: nada frena, pero nadie confirmó que llegó.
 */
async function leerPlanos(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () =>
      supabase
        .rpc('codigo_interno_planos', { p_codigo: null })
        .select('id, codigo, numero, area, subido_en, creado_en')
        .is('anulado_en', null)
        .is('recibido_en', null)
        .not('revision_id', 'is', null),
    ['codigo', 'area', 'numero', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer los planos sin recibir: ${error.message}`)
  const grupos = planosPorRecibir(
    data.flatMap((p) => (p.codigo && p.area ? [{ codigo: p.codigo, numero: p.numero ?? '', area: p.area, subidoEn: p.subido_en ?? p.creado_en }] : [])),
  )
  return {
    filas: grupos.map((g): Lectura => ({
      id: `planos:${g.area}:${g.codigo}`,
      tipo: 'PLANOS',
      que: 'Planos de Diseño',
      detalle: nombrarPlanos(g.numeros),
      codigo: g.codigo,
      etiqueta: g.area,
      yaEsArea: true,
      espera: 'Marca recibidos los planos que Diseño le envió.',
      desde: g.desde,
      dias: null,
      ruta: enlaceCodigo(g.codigo, 'planos'),
    })),
  }
}

/**
 * Lo que todavía falta para cerrar el costeo de cada unidad con su OT
 * terminada, entregada o facturada (regla 38, que sigue en «Frena»: es plata).
 * Lo dice la base (`costeos_por_cerrar`), con la misma lista que da el cierre
 * cuando se niega: aquí se ve antes, a nombre del área que lo debe y dicho
 * como lo que ella hace. Una fila por código y por área. Lo que todavía no es
 * de nadie («que termine el mes») no va a nombre de nadie: lo dice cada fila
 * del código, porque sin eso la última que se va parece dejar el cierre libre.
 */
async function leerCosteos(): Promise<Leido> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('costeos_por_cerrar')
  if (error) throw new Error(`No se pudo leer lo que falta para cerrar los costeos: ${error.message}`)
  const filas = data ?? []
  const esperanElMes = new Set(filas.filter((f) => f.codigo && !f.area).map((f) => f.codigo))
  type Grupo = { codigo: string; area: string; ot: string; estado: string; desde: string | null; pasos: string[] }
  const grupos = new Map<string, Grupo>()
  for (const f of filas) {
    if (!f.codigo || !f.area || !f.paso) continue
    const clave = `${f.codigo}|${f.area}`
    const g = grupos.get(clave)
    if (g) {
      g.pasos.push(f.paso)
      // Espera desde que se le pudo pedir lo primero que debe.
      if (f.desde && (!g.desde || f.desde < g.desde)) g.desde = f.desde
    } else grupos.set(clave, { codigo: f.codigo, area: f.area, ot: f.ot_numero ?? '', estado: f.ot_estado ?? '', desde: f.desde, pasos: [f.paso] })
  }
  return {
    filas: [...grupos.values()].map(
      (g): Lectura => ({
        id: `costeo:${g.codigo}:${g.area}`,
        tipo: 'COSTEO',
        que: 'Cierre del costeo',
        detalle: [g.ot && `OT ${g.ot}`, g.estado && definir(ESTADO_OT, g.estado).etiqueta.toLowerCase()].filter(Boolean).join(' '),
        codigo: g.codigo,
        etiqueta: g.area,
        yaEsArea: true,
        espera: [...g.pasos, esperanElMes.has(g.codigo) && 'Aparte, el cierre espera que termine el mes.'].filter(Boolean).join(' '),
        desde: g.desde,
        dias: null,
        // A la línea del cierre, que en la pestaña Costeo queda más abajo.
        ruta: `${enlaceCodigo(g.codigo, 'costeo')}#cierre-del-costeo`,
      }),
    ),
    nota: siLlegoAlTope(filas.length, 1000, 'los primeros 1000 pasos de los costeos por cerrar'),
  }
}

type Pendiente = Lectura & { avanzoPor: string }

/**
 * Los pendientes abiertos del registro (`pendientes_entre_areas`): un documento
 * que siguió sin esperar a otra área, y el paso que esa área todavía debe. La
 * política decide qué ve cada quien: Gerencia todo, cada puesto lo que debe y
 * lo que él mismo siguió.
 */
async function leerPendientes(): Promise<Pendiente[]> {
  const supabase = await createClient()
  const { data, error } = await todasLasFilas(
    () =>
      supabase
        .from('pendientes_entre_areas')
        .select(
          'id, regla_codigo, documento_tipo, documento_id, documento_nombre, codigo_interno, motivo, avanzo_por, avanzo_puesto, debe, paso, esperaba_desde, abierto_en,' +
            ' regla:reglas_entre_areas!pendientes_entre_areas_regla_codigo_fkey(nombre)',
        )
        .eq('estado', 'ABIERTO'),
    ['abierto_en', 'id'],
  )
  if (error) throw new Error(`No se pudieron leer los pendientes entre áreas: ${error.message}`)
  type Fila = {
    id: string
    regla_codigo: string
    documento_tipo: string
    documento_id: string
    documento_nombre: string | null
    codigo_interno: string | null
    motivo: string
    avanzo_por: string
    avanzo_puesto: string
    debe: string
    paso: string
    esperaba_desde: string | null
    abierto_en: string | null
    regla: { nombre: string } | { nombre: string }[] | null
  }
  return (data as unknown as Fila[]).map((p) => ({
    id: `pendiente:${p.id}`,
    tipo: 'PENDIENTE',
    que: p.documento_nombre ?? 'Documento sin nombre',
    detalle: uno(p.regla)?.nombre ?? null,
    codigo: p.codigo_interno,
    etiqueta: p.debe,
    yaEsArea: true,
    // El paso que quedó debiendo el área, como se anotó cuando el documento siguió.
    espera: p.paso,
    // Como lo cuenta la base al cerrarlo: desde que esperaba, o desde que siguió.
    desde: p.esperaba_desde ?? p.abierto_en,
    dias: null,
    ruta: rutaDelPendiente(p.regla_codigo, p.documento_tipo, p.documento_id, p.documento_nombre, p.codigo_interno),
    siguio: { puesto: p.avanzo_puesto, motivo: p.motivo },
    avanzoPor: p.avanzo_por,
  }))
}

/**
 * Cuáles de esos pendientes debe el puesto de quien mira. A quién le toca lo
 * dice la base (`entre_areas_me_toca`), con la misma regla que su aviso y que
 * la cuenta de «Te toca»: la aplicación no la repite con sus permisos.
 */
async function leerLosQueLeTocan(): Promise<Set<string>> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('pendientes_entre_areas_que_me_tocan')
  if (error) throw new Error(`No se pudo leer qué pendientes entre áreas le tocan al puesto: ${error.message}`)
  return new Set((data ?? []).map((f) => `pendiente:${f.pendiente}`))
}

type DefFuente = {
  clave: ClaveFuente
  nombre: string
  /**
   * Con qué permiso se lee entera: el que pide su función o su política en la
   * base para verlo todo, no solo lo propio. `null`: lo decide la política.
   */
  permiso: string[] | null
  leer: (organigrama: Promise<Organigrama>) => Promise<Leido>
}

const FUENTES: DefFuente[] = [
  {
    clave: 'cotizaciones',
    nombre: 'las cotizaciones',
    permiso: ['cotizaciones.ver_pdf_comercial', 'cotizaciones.ver_aprobadas'],
    leer: leerCotizaciones,
  },
  { clave: 'requerimientos', nombre: 'los requerimientos', permiso: ['requerimientos.ver', 'requerimientos.emitir', 'requerimientos.administracion', 'compras.crear', 'almacen.recibir', 'almacen.despachar'], leer: leerRequerimientos },
  { clave: 'compras', nombre: 'las órdenes de compra', permiso: ['compras.ver'], leer: leerCompras },
  { clave: 'servicios', nombre: 'las órdenes de servicio', permiso: ['compras.ver', 'compras.crear'], leer: leerServicios },
  { clave: 'reportes', nombre: 'los reportes diarios', permiso: ['reporte_diario.ver'], leer: leerReportes },
  { clave: 'averias', nombre: 'los reportes de avería', permiso: ['averias.ver', 'averias.atender'], leer: leerAverias },
  { clave: 'ordenes', nombre: 'las órdenes de trabajo', permiso: ['ordenes.ver'], leer: leerOrdenes },
  { clave: 'planos', nombre: 'los planos sin recibir', permiso: ['codigos_internos.ver', 'codigos_internos.seguimiento', 'diseno.codigos', 'diseno.materiales'], leer: leerPlanos },
  // Lo lee quien cierra el costeo: la base pide lo mismo (`costeos_por_cerrar`).
  { clave: 'costeos', nombre: 'los costeos por cerrar', permiso: ['codigos_internos.cerrar'], leer: leerCosteos },
  { clave: 'pendientes', nombre: 'los pendientes entre áreas', permiso: null, leer: async () => ({ filas: await leerPendientes() }) },
]

const SIN_FILAS: Leido = { filas: [] }

/** De la fila como la dio su fuente a la del tablero: su área, y los días que ya trae. */
function aFila(l: Lectura, unificar: ReturnType<typeof unificadorDeAreas>): FilaEntreAreas {
  const area = l.yaEsArea ? { tiene: l.etiqueta?.trim() || SIN_PUESTO, comoLoDice: null } : unificar(l.etiqueta, l.areaDelDocumento)
  return {
    id: l.id,
    tipo: l.tipo,
    que: l.que,
    detalle: l.detalle,
    codigo: l.codigo?.trim() || null,
    tiene: area.tiene,
    comoLoDice: area.comoLoDice,
    espera: l.espera,
    desde: l.desde,
    dias: l.dias,
    habiles: null,
    ruta: l.ruta,
    detiene: [],
    sinCuenta: l.sinCuenta ?? false,
    siguio: l.siguio ?? null,
    dependeDe: l.dependeDe ?? null,
  }
}

/**
 * Pone los días que faltan: los de calendario a las filas que no los traen de
 * su recorrido, y los hábiles a todas. Lo que no se pudo contar queda vacío y
 * se dice; un «detenido» no se afirma con días que no se contaron.
 */
async function conSusDias(filas: FilaEntreAreas[], de: string): Promise<{ filas: FilaEntreAreas[]; diasSinLeer: boolean; habilesSinLeer: boolean }> {
  const sinDias = filas.filter((f) => f.dias === null && f.desde)
  let diasSinLeer = false
  let habilesSinLeer = false
  const [contados, habiles] = await Promise.all([
    diasEnEspera(sinDias.map((f) => f.desde)).catch((e: unknown) => {
      console.error(`${de}: no se pudieron contar los días en espera.`, e)
      diasSinLeer = sinDias.length > 0
      return sinDias.map(() => null)
    }),
    diasHabilesEnEspera(filas.map((f) => f.desde)).catch((e: unknown) => {
      console.error(`${de}: no se pudieron contar los días hábiles en espera.`, e)
      habilesSinLeer = filas.some((f) => f.desde)
      return filas.map(() => null)
    }),
  ])
  const dias = new Map(sinDias.map((f, i) => [f.id, contados[i] ?? null]))
  return {
    filas: filas.map((f, i) => ({ ...f, dias: f.dias ?? dias.get(f.id) ?? null, habiles: habiles[i] ?? null })),
    diasSinLeer,
    habilesSinLeer,
  }
}

/**
 * El tablero de Gerencia: cada documento que espera, con el área que lo tiene,
 * qué se espera de ella y hace cuántos días. Las fuentes se leen a la vez; el
 * RQ que espera lo mismo que su orden de compra queda anotado en ella.
 */
export async function tableroEntreAreas(perfil: PerfilSesion): Promise<TableroEntreAreas> {
  // Una sola lectura de las cuentas: la usan las OT y la unificación de áreas.
  const organigrama = leerOrganigrama()
  // Si nadie la espera todavía y falla, que no quede como rechazo sin atender: se atiende abajo.
  organigrama.catch(() => undefined)

  const lecturas = await Promise.all(
    FUENTES.map(async (f): Promise<{ fuente: FuenteEntreAreas; leido: Leido }> => {
      if (f.permiso && !puede(perfil, f.permiso)) {
        return { fuente: { clave: f.clave, nombre: f.nombre, estado: 'SIN_PERMISO', nota: null }, leido: SIN_FILAS }
      }
      try {
        const leido = await f.leer(organigrama)
        return { fuente: { clave: f.clave, nombre: f.nombre, estado: 'LEIDA', nota: leido.nota ?? null }, leido }
      } catch (e) {
        console.error(`Entre áreas: no se pudieron leer ${f.nombre}.`, e)
        return { fuente: { clave: f.clave, nombre: f.nombre, estado: 'SIN_LEER', nota: null }, leido: SIN_FILAS }
      }
    }),
  )

  let org: Organigrama | null = null
  try {
    org = await organigrama
  } catch (e) {
    console.error('Entre áreas: no se pudieron leer las cuentas para juntar los puestos por área.', e)
  }
  const unificar = unificadorDeAreas(org?.cuentas ?? [], org?.roles ?? [])

  const crudas = lecturas.flatMap((l) => l.leido.filas).map((l) => aFila(l, unificar))
  const { filas, diasSinLeer, habilesSinLeer } = await conSusDias(crudas, 'Entre áreas')
  const areas = agruparPorArea(plegarLoQueEsperaDetras(filas))
  return {
    areas,
    resumen: resumirTablero(areas),
    fuentes: lecturas.map((l) => l.fuente),
    diasSinLeer,
    habilesSinLeer,
    organigramaSinLeer: org === null,
  }
}

/** Lo de una persona en el registro: el paso que su puesto debe, y lo que ella siguió sin esperar. */
export type MiParteEntreAreas = {
  /** Otra área ya siguió sin esperar el paso de este puesto: le toca darlo. */
  teToca: FilaEntreAreas[]
  /** Lo que esta persona siguió sin esperar a otra área, y esa área todavía debe. */
  seguiste: FilaEntreAreas[]
  /** No se pudo leer el registro: no es que no haya nada. */
  sinLeer: boolean
  diasSinLeer: boolean
}

/**
 * La parte de quien mira, para el puesto que no es Gerencia: solo el registro
 * de pendientes, que la política ya le recorta a lo suyo. Lo que debe su puesto
 * va primero; lo que siguió por su cuenta, después.
 */
export async function miParteEntreAreas(perfil: PerfilSesion): Promise<MiParteEntreAreas> {
  let pendientes: Pendiente[]
  let deSuPuesto: Set<string>
  try {
    ;[pendientes, deSuPuesto] = await Promise.all([leerPendientes(), leerLosQueLeTocan()])
  } catch (e) {
    console.error('Entre áreas: no se pudieron leer los pendientes de quien mira.', e)
    return { teToca: [], seguiste: [], sinLeer: true, diasSinLeer: false }
  }
  // El registro ya nombra al área que debe: no hace falta el organigrama.
  const sinUnificar = unificadorDeAreas([], [])
  const { filas, diasSinLeer } = await conSusDias(pendientes.map((p) => aFila(p, sinUnificar)), 'Entre áreas, tu parte')
  const masAntiguoPrimero = (a: FilaEntreAreas, b: FilaEntreAreas) =>
    (a.desde ? Date.parse(a.desde) : Infinity) - (b.desde ? Date.parse(b.desde) : Infinity)
  const queSiguio = new Set(pendientes.filter((p) => p.avanzoPor === perfil.id).map((p) => p.id))
  return {
    teToca: filas.filter((f) => deSuPuesto.has(f.id)).sort(masAntiguoPrimero),
    seguiste: filas.filter((f) => queSiguio.has(f.id) && !deSuPuesto.has(f.id)).sort(masAntiguoPrimero),
    sinLeer: false,
    diasSinLeer,
  }
}
