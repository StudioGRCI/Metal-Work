import 'server-only'

import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  Banknote,
  Boxes,
  CalendarClock,
  CarFront,
  ClipboardList,
  Clock,
  Coins,
  DraftingCompass,
  FileText,
  HandCoins,
  Handshake,
  Hash,
  Landmark,
  Layers,
  ListChecks,
  PackageCheck,
  Receipt,
  ReceiptText,
  Route,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react'

import type { TonoIndicador } from '@/components/ui/indicador'
import { controlDeFacturas } from '@/lib/datos/adquisiciones'
import { leerListaDeCodigos, sumarCodigosDeDiseno } from '@/lib/datos/codigos-internos'
import { loQueNoLlego } from '@/lib/datos/compras-incompletas'
import { codigosDeDiseno, etapasDeCodigo, planosDeCodigo } from '@/lib/datos/diseno-codigos'
import { listarGastoPorCodigo } from '@/lib/datos/gasto-por-codigo'
import { facturasQueNoSePagan } from '@/lib/datos/lo-que-falta'
import { pendientesGlobales } from '@/lib/datos/pendientes-globales'
import { reposicionDeStock } from '@/lib/datos/reposicion'
import { cargarRequerimientos } from '@/lib/datos/requerimientos'
import { todasLasFilas } from '@/lib/datos/todas-las-filas'
import { consolidado, sumaEnLaCaja } from '@/lib/dominio/caja'
import { CODIGO_SIN_AVANCE, costoDelCodigo, enlaceCodigo } from '@/lib/dominio/codigos-internos'
import { faltaDelServicio } from '@/lib/dominio/detraccion'
import { conLoQueSePaga, loQueSeDebe } from '@/lib/dominio/por-pagar'
import { estadoDeReporte } from '@/lib/dominio/reporte-diario'
import { decirReposicion, repartirReposicion } from '@/lib/dominio/reposicion'
import { ESTADOS_RQ_ABIERTOS, todoPrestado, type TipoRequerimiento } from '@/lib/dominio/requerimientos'
import { esperaDeGerencia } from '@/lib/dominio/subcontratos'
import { tardanzasDelMes } from '@/lib/datos/rrhh'
import { hoyLima, moneda, numero, parteDe, porcentaje, porcentajeCorto, sumarDias } from '@/lib/format'
import { rutasDeTrabajo } from '@/lib/navegacion'
import { puede, puedeHojaDeArea, type PerfilSesion } from '@/lib/sesion'
import { unaVez } from '@/lib/datos/una-vez'
import { createClient } from '@/lib/supabase/server'

/**
 * Las cifras clave del dashboard de cada puesto: lo que dice cómo va su área, cada una con el enlace a la pantalla donde se mira o
 * se atiende. Cada puesto tiene las suyas (`CIFRAS_POR_PUESTO`), en el orden de
 * su trabajo, como su menú.
 *
 * Dos reglas para no abrir lo que el puesto no ve:
 *   1. Una cifra sale solo si la pantalla a la que lleva está en el menú del
 *      puesto, que ya se filtra por su permiso. Es la misma regla de los globos
 *      del menú.
 *   2. Todo se lee con la sesión de quien mira: el RLS y las funciones de la
 *      base filtran lo que no es suyo. Ningún monto sale de una lectura que el
 *      puesto no podría hacer en su pantalla.
 *
 * Una lectura que falla no tumba el dashboard: su cifra sale con «—» y lo dice.
 */
export type Cifra = {
  clave: string
  titulo: string
  valor: string
  pie?: string
  href: string
  tono?: TonoIndicador
  icono?: LucideIcon
}

/** Un código con movimiento, para la lista corta de Gerencia. */
export type CodigoEnCurso = { codigo: string; href: string; /** null: no lleva avance (PLANTA). */ avance: number | null; costo: string | null; ultima: string | null }

export type DashboardDelPuesto = {
  /** El nombre del bloque: «Tu área», «Logística»… */
  titulo: string
  cifras: Cifra[]
  /** Gerencia: los códigos que se movieron hace poco, con su avance y su costo. */
  codigos: CodigoEnCurso[] | null
}

type Contexto = {
  perfil: PerfilSesion
  supabase: Awaited<ReturnType<typeof createClient>>
  hoy: string
  /** El día 1 del mes en curso (YYYY-MM-DD). */
  mes: string
  /** Una vez por lectura: varias cifras salen de la misma lista. */
  una: <T>(clave: string, leer: () => Promise<T>) => Promise<T>
}

type Generador = {
  ruta: string
  /** Si devuelve null, la cifra no aplica a este puesto (y no se muestra). */
  calcular: (c: Contexto) => Promise<Omit<Cifra, 'clave' | 'href'> & { href?: string } | null>
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const num = (v: number | string | null | undefined) => Number(v ?? 0)

/** «S/ 1 200,00»; con dólares, en el pie. */
function soles(pen: number, usd: number, pie?: string) {
  const extra = usd > 0 ? `y ${moneda(usd, 'USD')}` : null
  return { valor: moneda(pen), pie: [extra, pie].filter(Boolean).join(' · ') || undefined }
}

function fallo(lectura: { error: unknown }) {
  if (lectura.error) throw new Error('No se pudo leer la cifra.')
}

/**
 * Todas las filas de una lectura, de a 1000: lo que el servicio entrega por
 * consulta aunque se pida más. Para las cifras que suman dinero, que con un
 * tope salían cortas sin avisar en cuanto había más de mil documentos.
 */
async function todas<T>(
  leer: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ data: T[]; error: null }> {
  const filas: T[] = []
  for (let desde = 0; ; desde += 1000) {
    const r = await leer(desde, desde + 999)
    fallo(r)
    filas.push(...(r.data ?? []))
    if ((r.data ?? []).length < 1000) return { data: filas, error: null }
  }
}

// ── Las lecturas compartidas ────────────────────────────────────────────────

const rqAbiertos = (c: Contexto) =>
  c.una('rq', async () => {
    const r = await c.supabase.from('requerimientos').select('id, estado, tipo, area_id').in('estado', [...ESTADOS_RQ_ABIERTOS]).limit(1000)
    fallo(r)
    return r.data ?? []
  })

/**
 * De esos RQ listos, cuántos tienen todo prestado a otro código: no hay nada
 * que recoger hasta que se reponga. Casi nunca hay ninguno, y entonces no se
 * lee nada más.
 */
async function todosPrestados(c: Contexto, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const r = await c.supabase.rpc('prestado_de_requerimientos', { p_ids: ids })
  fallo(r)
  const conPrestamo = [...new Set((r.data ?? []).flatMap((p) => (p.requerimiento_id && Number(p.prestado) > 0 ? [p.requerimiento_id] : [])))]
  if (conPrestamo.length === 0) return 0
  return (await cargarRequerimientos({ ids: conPrestamo, conEntregado: true, sinFechaCorregida: true })).filter(todoPrestado).length
}

/** Los RQ que lleva este puesto: Requerimientos los de operación; la administradora los suyos; el supervisor los de su área. */
function rqDelPuesto<T extends { tipo: string | null; area_id: string | null }>(c: Contexto, filas: T[]): T[] {
  const tipos: TipoRequerimiento[] = [
    ...(puede(c.perfil, 'requerimientos.emitir') ? (['OPERACION'] as const) : []),
    ...(puede(c.perfil, 'requerimientos.administracion') ? (['ADMINISTRACION'] as const) : []),
  ]
  return filas.filter((r) => {
    if (c.perfil.rol.codigo === 'SUPERVISOR') return r.area_id === c.perfil.area_id
    if (tipos.length === 1) return (r.tipo === 'ADMINISTRACION' ? 'ADMINISTRACION' : 'OPERACION') === tipos[0]
    return true
  })
}

const enGestion = (c: Contexto) =>
  c.una('gestion', async () => {
    const r = await unaVez('compras_en_gestion')
    fallo(r)
    return r.data ?? []
  })

const ordenesDeCompra = (c: Contexto) =>
  c.una('oc', async () => {
    const r = await c.supabase.rpc('ordenes_compra_listado')
    fallo(r)
    return r.data ?? []
  })

/**
 * Las cifras de Ventas cuentan lo del Agente que las subió; quien no cotiza
 * (Gerencia Comercial, desde el 2026-11-25) las ve de todo el equipo.
 */
const deVentas = (c: Contexto) => !puede(c.perfil, 'cotizaciones.crear')
const deDiseno = (c: Contexto) => c.una('diseno', () => codigosDeDiseno())

const trabajadoresActivos = (c: Contexto) =>
  c.una('personal', async () => {
    const r = await c.supabase.from('trabajadores').select('id', { count: 'exact', head: true }).eq('activo', true)
    fallo(r)
    return r.count ?? 0
  })

const marcasDeHoy = (c: Contexto) =>
  c.una('marcas', async () => {
    const r = await c.supabase.from('asistencias').select('trabajador_id, tipo, es_tardanza').eq('fecha', c.hoy).is('anulado_en', null).limit(1000)
    fallo(r)
    return r.data ?? []
  })


// ── El catálogo de cifras ───────────────────────────────────────────────────

const CIFRAS = {
  // Requerimientos
  rq_abiertos: {
    ruta: '/requerimientos',
    calcular: async (c) => {
      const mios = rqDelPuesto(c, await rqAbiertos(c))
      // Al supervisor, lo que puede recoger se cuenta como su pendiente y como
      // la lista `?ver=recoger`: los RQ con algún insumo ya en almacén, aunque
      // el resto siga en compra. Contarlo por el estado del RQ daba otra cifra.
      if (c.perfil.rol.codigo === 'SUPERVISOR') {
        const { tareas, clavesSinComprobar } = await c.una('pendientes', () => pendientesGlobales(c.perfil))
        const recoger = tareas.find((t) => t.clave === 'rq_por_recoger')?.cantidad ?? 0
        const sinLeer = clavesSinComprobar.includes('rq_por_recoger')
        return {
          titulo: 'Requerimientos de tu área',
          valor: String(mios.length),
          pie: sinLeer
            ? 'no se pudo saber qué hay para recoger'
            : recoger > 0
              ? `${recoger} con algo para recoger en almacén`
              : 'nada para recoger en almacén',
          ...(recoger > 0 ? { href: '/requerimientos?ver=recoger' } : {}),
          icono: ClipboardList,
          tono: mios.length > 0 ? 'acento' : 'neutro',
        }
      }
      const enAlmacen = mios.filter((r) => r.estado === 'LISTO_EN_ALMACEN')
      const listos = enAlmacen.length - (await todosPrestados(c, enAlmacen.map((r) => r.id)))
      const enListos = listos > 0 ? `${plural(listos, 'listo', 'listos')} en almacén` : 'ninguno listo en almacén'
      // A Requerimientos, cuántos pedidos de las áreas esperan su validación (migración 20261201100000).
      const porValidar = puede(c.perfil, 'requerimientos.validar') ? mios.filter((r) => r.estado === 'PEDIDO').length : 0
      return {
        // La administradora lleva solo el RQA: que la cifra lo diga, o «0» con tres RQ en Atención se leía como un error.
        titulo: c.perfil.rol.codigo === 'ADMINISTRACION' ? 'Requerimientos de Administración' : 'Requerimientos abiertos',
        valor: String(mios.length),
        // La cifra cuenta todos y lleva a todos; el camino a los pedidos va en «Te toca».
        pie: porValidar > 0 ? `${porValidar} por validar, ${enListos}` : enListos,
        icono: ClipboardList,
        tono: mios.length > 0 ? 'acento' : 'neutro',
      }
    },
  },
  rq_por_comprar: {
    ruta: '/requerimientos',
    calcular: async (c) => {
      const mios = rqDelPuesto(c, await rqAbiertos(c))
      const sinStock = mios.filter((r) => r.estado === 'SIN_STOCK').length
      const enCompra = mios.filter((r) => r.estado === 'EN_ATENCION').length
      return { titulo: 'Esperan compra', valor: String(sinStock + enCompra), pie: `${sinStock} sin stock · ${enCompra} en compra`, icono: Truck }
    },
  },
  rq_en_compra: {
    ruta: '/requerimientos/atencion',
    calcular: async (c) => {
      const todos = await rqAbiertos(c)
      const sinStock = todos.filter((r) => r.estado === 'SIN_STOCK').length
      const enCompra = todos.filter((r) => r.estado === 'EN_ATENCION').length
      return { titulo: 'Por llegar al almacén', valor: String(sinStock + enCompra), pie: `${enCompra} en compra · ${sinStock} por comprar`, icono: Truck }
    },
  },
  gasto_por_codigo: {
    ruta: '/requerimientos/gasto-por-codigo',
    calcular: async (c) => {
      const codigos = await c.una('gasto', () => listarGastoPorCodigo())
      const pen = codigos.reduce((n, g) => n + g.materiales_pen, 0)
      const usd = codigos.reduce((n, g) => n + g.materiales_usd, 0)
      // Cuenta los códigos de los que salió algo; la lista trae también los que solo tienen un RQ o una compra.
      const conSalidas = codigos.filter((g) => g.salidas > 0 || g.materiales_pen !== 0 || g.materiales_usd !== 0).length
      return { titulo: 'Salido del almacén por código', ...soles(pen, usd, `en ${plural(conSalidas, 'código', 'códigos')}`), icono: Hash }
    },
  },

  // Vehículos
  vehiculos_en_planta: {
    ruta: '/vehiculos',
    calcular: async (c) => {
      const r = await c.supabase.from('registro_vehiculos').select('id', { count: 'exact', head: true }).is('salida_en', null).is('anulado_en', null)
      fallo(r)
      return { titulo: 'Vehículos en la planta', valor: String(r.count ?? 0), pie: 'entraron y no han salido', icono: CarFront }
    },
  },

  // Almacén
  por_reponer: {
    ruta: '/almacen/kardex',
    // La misma cuenta, con las mismas palabras, que Reposición y el Kardex.
    calcular: async (c) => {
      const { porReponer, yaVienen, sinContar } = repartirReposicion(await reposicionDeStock())
      const aparte = [
        yaVienen.length > 0 && decirReposicion('ya-viene', yaVienen.length),
        sinContar.length > 0 && decirReposicion('sin-contar', sinContar.length),
      ].filter(Boolean)
      // Supervisión general no tiene Reposición en su menú: ve lo mismo en el Kardex.
      const enMenu = rutasDeTrabajo(c.perfil.permisos, c.perfil.rol.codigo === 'ADMIN', c.perfil.rol.codigo)
      return {
        titulo: 'Por reponer',
        valor: String(porReponer.length),
        pie: aparte.length > 0 ? aparte.join(' · ') : porReponer.length > 0 ? 'no llegan a su mínimo' : 'todo sobre su mínimo',
        ...(enMenu.has('/almacen/reposicion') ? { href: '/almacen/reposicion' } : {}),
        icono: AlertTriangle,
        tono: porReponer.length > 0 ? 'peligro' : aparte.length > 0 ? 'neutro' : 'exito',
      }
    },
  },
  materiales_con_saldo: {
    ruta: '/almacen/kardex',
    calcular: async (c) => {
      const r = await c.supabase.from('v_existencias_materiales').select('material_id', { count: 'exact', head: true }).gt('existencia', 0)
      fallo(r)
      return { titulo: 'Materiales con saldo', valor: String(r.count ?? 0), pie: 'en los cuatro almacenes', icono: Boxes }
    },
  },
  salidas_del_mes: {
    ruta: '/almacen/kardex',
    calcular: async (c) => {
      const r = await c.supabase
        .from('v_kardex_almacen')
        .select('id', { count: 'exact', head: true })
        .in('movimiento', ['DESPACHO', 'SALIDA'])
        .gte('fecha', c.mes)
      fallo(r)
      return { titulo: 'Salidas este mes', valor: String(r.count ?? 0), pie: 'despachos y salidas del kardex', icono: Route }
    },
  },

  // Logística
  oc_por_aprobar: {
    ruta: '/compras/ordenes',
    calcular: async (c) => {
      const oc = (await ordenesDeCompra(c)).filter((o) => o.aprobacion === 'POR_APROBAR')
      // Cuánto es lo que espera, sin IGV, como lo lleva la lista.
      const pen = oc.reduce((n, o) => n + num(o.monto_pen ?? (o.moneda === 'USD' ? 0 : o.monto)), 0)
      // La OC en dólares sin cambio no entra a los soles: se dice, para que la suma no parezca completa.
      const sinCambio = oc.filter((o) => o.moneda === 'USD' && o.monto_pen === null).length
      const espera = oc.length === 1 ? 'espera su aprobación' : 'esperan su aprobación'
      return {
        titulo: 'OC en Gerencia',
        valor: String(oc.length),
        pie: [
          espera,
          pen > 0 ? `${moneda(pen)} sin IGV` : null,
          sinCambio > 0 ? `${sinCambio} en dólares sin cambio` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        icono: Clock,
        tono: oc.length > 0 ? 'aviso' : 'neutro',
        ...(oc.length > 0 ? { href: '/compras/ordenes?ver=gerencia' } : {}),
      }
    },
  },
  compras_del_mes: {
    ruta: '/compras/ordenes',
    calcular: async (c) => {
      const delMes = (await ordenesDeCompra(c)).filter(
        (o) => o.creado_en && o.creado_en.slice(0, 10) >= c.mes && o.aprobacion !== 'RECHAZADA' && o.aprobacion !== 'ANULADA',
      )
      // Todo en soles al cambio de su fecha, como en la lista; sin cambio, en su moneda.
      const pen = delMes.reduce((n, o) => n + num(o.monto_pen ?? (o.moneda === 'USD' ? 0 : o.monto)), 0)
      const sinCambio = delMes.filter((o) => o.moneda === 'USD' && o.monto_pen === null).reduce((n, o) => n + num(o.monto), 0)
      // Dice que es sin IGV y qué parte todavía espera a Gerencia (Adquisiciones suma con IGV y no cuadraba).
      const enGerencia = delMes.filter((o) => o.aprobacion === 'POR_APROBAR').reduce((n, o) => n + num(o.monto_pen ?? (o.moneda === 'USD' ? 0 : o.monto)), 0)
      const parteEnGerencia = parteDe(enGerencia, pen)
      const pie = [
        `${plural(delMes.length, 'orden de compra', 'órdenes de compra')}, sin IGV`,
        parteEnGerencia !== null && enGerencia > 0 ? `${porcentaje(parteEnGerencia)} espera a Gerencia` : null,
      ]
        .filter(Boolean)
        .join(' · ')
      return { titulo: 'Comprado este mes', ...soles(pen, sinCambio, pie), icono: Wallet }
    },
  },
  en_recojo: {
    ruta: '/compras/gestion',
    calcular: async (c) => {
      const lista = await enGestion(c)
      const enCamino = lista.filter((g) => g.recojo === 'EN_RECOJO' || g.recojo === 'RECOGIDO').length
      const programadas = lista.filter((g) => g.recojo === 'POR_RECOGER' && g.en_lista).length
      return { titulo: 'Con el conductor', valor: String(enCamino + programadas), pie: `${programadas} programadas · ${enCamino} en camino`, icono: Truck }
    },
  },
  os_abiertas: {
    ruta: '/compras/servicios',
    calcular: async (c) => {
      const r = await c.supabase.rpc('ordenes_servicio_listado')
      fallo(r)
      const abiertas = (r.data ?? []).filter((s) => s.estado === 'EMITIDA' || s.estado === 'EN_EJECUCION')
      const atrasadas = abiertas.filter((s) => s.atrasada).length
      return {
        titulo: 'Servicios en curso',
        valor: String(abiertas.length),
        pie: atrasadas > 0 ? plural(atrasadas, 'atrasado', 'atrasados') : 'ninguno atrasado',
        icono: Wrench,
        tono: atrasadas > 0 ? 'aviso' : 'neutro',
        ...(atrasadas > 0 ? { href: '/compras/servicios?ver=atrasadas' } : {}),
      }
    },
  },

  // Conductor
  por_recoger: {
    ruta: '/recojos',
    calcular: async (c) => {
      const lista = await enGestion(c)
      const n = lista.filter((g) => g.recojo === 'POR_RECOGER' && g.en_lista).length
      return { titulo: 'Por recoger', valor: String(n), pie: 'en tu lista de hoy', icono: ListChecks, tono: n > 0 ? 'acento' : 'neutro' }
    },
  },
  en_camino: {
    ruta: '/recojos',
    calcular: async (c) => {
      const n = (await enGestion(c)).filter((g) => g.recojo === 'EN_RECOJO' || g.recojo === 'RECOGIDO').length
      return { titulo: 'En camino', valor: String(n), pie: 'por dejar en almacén', icono: Truck }
    },
  },
  dejadas_del_mes: {
    ruta: '/recojos',
    calcular: async (c) => {
      const n = (await enGestion(c)).filter((g) => g.dejado_en && g.dejado_en.slice(0, 10) >= c.mes).length
      // Recojos lista las de la semana: el pie lo dice para que las dos cifras no parezcan contradecirse.
      return { titulo: 'Dejadas este mes', valor: String(n), pie: 'en el almacén; Recojos muestra solo esta semana', icono: PackageCheck }
    },
  },

  // Gerencia: los códigos internos
  codigos_en_trabajo: {
    // Cuenta abiertos y cerrados: la lista, también.
    ruta: '/codigos-internos?costeo=todos',
    calcular: async (c) => {
      // Con los que solo tienen planos o etapas de Diseño, como la lista.
      const lista = await c.una('codigos', () => leerListaDeCodigos())
      const codigos = sumarCodigosDeDiseno(lista.codigos, lista.diseno)
      const desde = sumarDias(c.hoy, -30)
      const activos = codigos.filter((k) => k.ultima_actividad && k.ultima_actividad.slice(0, 10) >= desde).length
      return { titulo: 'Códigos con movimiento', valor: String(activos), pie: `en 30 días · ${codigos.length} en total`, icono: Hash, tono: 'acento' }
    },
  },
  costo_de_codigos: {
    // La tarjeta suma abiertos y cerrados: la lista, también.
    ruta: '/codigos-internos?costeo=todos&ver=costo',
    calcular: async (c) => {
      const { codigos } = await c.una('codigos', () => leerListaDeCodigos())
      const pen = codigos.reduce((n, k) => n + costoDelCodigo(k).pen, 0)
      const usd = codigos.reduce((n, k) => n + costoDelCodigo(k).usd, 0)
      // Contra el presupuesto de los que lo tienen: el mismo «% gastado» de cada código, sumado.
      const conPresupuesto = codigos.filter((k) => k.venta?.presupuesto_pen)
      const presupuesto = conPresupuesto.reduce((n, k) => n + (k.venta?.presupuesto_pen ?? 0), 0)
      const gastadoConPresupuesto = conPresupuesto.reduce((n, k) => n + costoDelCodigo(k).pen, 0)
      const parte = parteDe(gastadoConPresupuesto, presupuesto)
      const pie = [
        usd > 0 ? `y ${moneda(usd, 'USD')} sin tipo de cambio` : null,
        parte === null
          ? 'todo lo que suma cada código, en soles'
          : `${porcentaje(parte)} del presupuesto de ${moneda(presupuesto)} (${plural(conPresupuesto.length, 'código con cotización', 'códigos con cotización')})`,
      ]
        .filter(Boolean)
        .join(' · ')
      return { titulo: 'Costo acumulado', valor: moneda(pen), pie, icono: Coins }
    },
  },
  codigos_por_completar: {
    ruta: '/codigos-internos?costeo=todos&ver=por-completar',
    calcular: async (c) => {
      const { codigos } = await c.una('codigos', () => leerListaDeCodigos())
      const n = codigos.filter((k) => k.horas_sin_costo > 0 || k.materiales_sin_precio > 0 || k.compras_sin_precio > 0 || k.lineas_sin_cambio > 0).length
      return { titulo: 'Costo por completar', valor: String(n), pie: 'horas sin costo, materiales sin precio o dólares sin cambio', icono: AlertTriangle, tono: n > 0 ? 'aviso' : 'exito' }
    },
  },
  facturado_y_cobrado: {
    ruta: '/codigos-internos?costeo=todos',
    calcular: async (c) => {
      const r = await todas((d, h) => c.supabase.from('v_facturas_venta').select('moneda, total, cobrado, saldo').is('anulada_en', null).order('id').range(d, h))
      fallo(r)
      // Cada moneda con su suma: no se convierten ni se juntan. Lo que falta
      // cobrar es el saldo de cada factura y no la resta: la que se dio por
      // cancelada con un cobro menor ya no debe nada.
      const monedas = (['PEN', 'USD'] as const).map((codigo) => {
        const suyas = r.data.filter((f) => (f.moneda === 'USD' ? 'USD' : 'PEN') === codigo)
        const suma = (columna: 'total' | 'cobrado' | 'saldo') => suyas.reduce((n, f) => n + num(f[columna]), 0)
        return { codigo, facturado: suma('total'), cobrado: suma('cobrado'), saldo: suma('saldo') }
      })
      const [pen, usd] = monedas
      const conFacturas = monedas.filter((m) => m.facturado > 0)
      const enCadaMoneda = (texto: (m: (typeof monedas)[number]) => string) => conFacturas.map(texto).join(' y ')
      const pie =
        conFacturas.length === 0
          ? 'nada facturado todavía'
          : [
              conFacturas.some((m) => m.cobrado > 0)
                ? `cobrado ${enCadaMoneda((m) => `${moneda(m.cobrado, m.codigo)} (${porcentaje(parteDe(m.cobrado, m.facturado))})`)}`
                : 'sin cobros todavía',
              `por cobrar ${enCadaMoneda((m) => moneda(m.saldo, m.codigo))}`,
            ].join(' · ')
      const cifra = soles(pen.facturado, usd.facturado, pie)
      // Con las dos monedas el tramo pasa del renglón: que no se parta entre «US$» y su monto, ni entre el número y su «%».
      return { titulo: 'Facturado', ...cifra, pie: cifra.pie?.replace(/(S\/|US\$) /g, '$1\u00a0').replace(/ %/g, '\u00a0%'), icono: ReceiptText }
    },
  },

  // Tesorería
  // Lo primero que abre Tesorería: cuánto hay hoy en sus cuentas y si quedó un día sin cerrar.
  caja_de_hoy: {
    ruta: '/tesoreria/caja-diaria',
    calcular: async (c) => {
      const [cuentas, cambio] = await Promise.all([
        unaVez('caja_del_dia', { p_fecha: c.hoy }),
        c.supabase.rpc('cambio_del_dia', { p_fecha: c.hoy, p_operacion: 'COMPRA' }),
      ])
      fallo(cuentas)
      fallo(cambio)
      const todas = (cuentas.data ?? []).filter((k) => k.caja_id)
      // Las mismas que suma la caja diaria.
      const filas = todas.filter((k) => sumaEnLaCaja(k, c.hoy))
      if (filas.length === 0) {
        return todas.length > 0
          ? // Una cuenta no puede empezar después de hoy: si ninguna suma, todas están desactivadas y en cero.
            { titulo: 'Caja de hoy', valor: 'Sin cuentas activas', pie: 'Todas las cuentas están desactivadas', icono: Landmark, tono: 'aviso' }
          : { titulo: 'Caja de hoy', valor: 'Sin cuentas', pie: 'Da de alta las cuentas de la caja', icono: Landmark, tono: 'aviso' }
      }
      const total = consolidado(
        filas.map((k) => ({ moneda: k.moneda ?? 'PEN', saldo_final: k.saldo_final === null ? null : num(k.saldo_final) })),
        cambio.data === null ? null : num(cambio.data),
      )
      // Como el aviso «Días sin cerrar» de la caja: de todas las cuentas.
      const sinCerrar = todas.filter((k) => k.primer_dia_sin_cerrar && k.primer_dia_sin_cerrar < c.hoy).length
      // Los dólares nunca se callan: pasados a soles, o aparte si falta el cambio.
      const dolares =
        total.dolares === 0
          ? null
          : total.totalEnSoles !== null
            ? `Con los dólares a ${numero(num(cambio.data), 3)}`
            : `y ${moneda(total.dolares, 'USD')}, falta el cambio de hoy`
      const pie = [dolares, sinCerrar > 0 ? plural(sinCerrar, 'cuenta con días sin cerrar', 'cuentas con días sin cerrar') : plural(filas.length, 'cuenta', 'cuentas')]
        .filter(Boolean)
        .join(' · ')
      return {
        titulo: 'Caja de hoy',
        valor: moneda(total.totalEnSoles ?? total.soles),
        pie,
        icono: Landmark,
        tono: sinCerrar > 0 ? 'aviso' : 'neutro',
      }
    },
  },
  por_cobrar: {
    ruta: '/tesoreria/por-cobrar',
    calcular: async (c) => {
      const r = await todas((d, h) =>
        c.supabase.from('v_facturas_venta').select('moneda, total, saldo, cancelada, fecha_vencimiento').is('anulada_en', null)
          .eq('cancelada', false).gt('saldo', 0).order('id').range(d, h))
      fallo(r)
      const pendientes = (r.data ?? []).filter((f) => !f.cancelada && num(f.saldo) > 0)
      const vencidas = pendientes.filter((f) => f.fecha_vencimiento && f.fecha_vencimiento < c.hoy).length
      const enSoles = pendientes.filter((f) => f.moneda !== 'USD')
      const saldoPen = enSoles.reduce((n, f) => n + num(f.saldo), 0)
      // Qué parte de lo facturado en esas facturas falta cobrar: el saldo contra su total.
      const parte = parteDe(saldoPen, enSoles.reduce((n, f) => n + num(f.total), 0))
      return {
        titulo: 'Por cobrar',
        ...soles(
          saldoPen,
          pendientes.filter((f) => f.moneda === 'USD').reduce((n, f) => n + num(f.saldo), 0),
          [
            vencidas > 0 ? plural(vencidas, 'factura vencida', 'facturas vencidas') : plural(pendientes.length, 'factura', 'facturas'),
            parte === null ? null : `falta cobrar el ${porcentaje(parte)} de ${enSoles.length === 1 ? 'esa factura' : 'esas facturas'}`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
        icono: HandCoins,
        tono: vencidas > 0 ? 'aviso' : 'neutro',
      }
    },
  },
  por_pagar: {
    ruta: '/tesoreria/por-pagar',
    calcular: async (c) => {
      const [r, boletas, partes] = await Promise.all([
        todas((d, h) => c.supabase.from('v_cuentas_pagar').select('id, moneda, total, saldo, fecha_vencimiento').gt('saldo', 0).order('id').range(d, h)),
        unaVez('compras_con_boleta_por_pagar'),
        unaVez('partes_con_boleta_por_pagar'),
      ])
      for (const lectura of [r, boletas, partes]) fallo(lectura)
      const facturas = r.data ?? []
      const ids = facturas.flatMap((f) => (f.id ? [f.id] : []))
      // Lo que Logística dijo que ya no llega no se paga: baja la boleta, y la factura que lo cobra espera su nota.
      const [noSePagan, control, noLlegan] = await Promise.all([
        facturasQueNoSePagan(ids),
        controlDeFacturas(ids),
        loQueNoLlego((boletas.data ?? []).flatMap((b) => (b.id ? [b.id] : []))),
      ])
      // El mismo cálculo que la pantalla: la que espera a Contabilidad o a Gerencia no suma, y las OC con boleta sí.
      const { documentos, vencidos } = loQueSeDebe({
        facturas: facturas.map((f) => ({ ...f, control: control.get(f.id ?? '') })),
        boletas: (boletas.data ?? []).map((b) => conLoQueSePaga(b, noLlegan.get(b.id ?? ''))),
        partes: partes.data ?? [],
        noSePagan,
        hoy: c.hoy,
      })
      const enSoles = documentos.filter((d) => d.moneda !== 'USD')
      const saldoPen = enSoles.reduce((n, d) => n + d.monto, 0)
      const parte = parteDe(saldoPen, enSoles.reduce((n, d) => n + d.total, 0))
      return {
        titulo: 'Por pagar',
        ...soles(
          saldoPen,
          documentos.filter((d) => d.moneda === 'USD').reduce((n, d) => n + d.monto, 0),
          [
            vencidos > 0 ? plural(vencidos, 'vencido', 'vencidos') : plural(documentos.length, 'documento', 'documentos'),
            parte === null ? null : `falta pagar el ${porcentaje(parte)} de ${enSoles.length === 1 ? 'ese documento' : 'esos documentos'}`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
        icono: Banknote,
        tono: vencidos > 0 ? 'peligro' : 'neutro',
      }
    },
  },
  servicios_por_pagar: {
    ruta: '/tesoreria/pagos-de-servicio',
    calcular: async (c) => {
      const r = await c.supabase.rpc('servicios_por_pagar')
      fallo(r)
      const pendientes = (r.data ?? []).filter((s) => !s.cancelada)
      // Lo que falta de cada una, con IGV y con su detracción (migración 20261026100000).
      const ids = pendientes.flatMap((s) => (s.id ? [s.id] : []))
      const saldos = ids.length ? await c.supabase.rpc('saldos_de_servicios', { p_ids: ids }) : { data: [], error: null }
      fallo(saldos)
      const falta = (s: NonNullable<typeof saldos.data>[number]) =>
        faltaDelServicio({
          total: num(s.total), detraccion: num(s.detraccion), detraccionEnMoneda: num(s.detraccion_en_moneda), alProveedor: num(s.al_proveedor),
          pagadoProveedor: num(s.pagado_proveedor), pagadoDetraccion: num(s.pagado_detraccion),
          saldoProveedor: num(s.saldo_proveedor), saldoDetraccion: num(s.saldo_detraccion),
        })
      const filas = saldos.data ?? []
      const saldo = (m: string) => filas.filter((s) => (s.moneda === 'USD') === (m === 'USD')).reduce((n, s) => n + falta(s), 0)
      // La tarea «N servicios conformes por pagar» cuenta solo las conformes; la cifra, todas las aprobadas
      // sin cancelar. Se dicen las dos para que no parezcan contradecirse (plan 11.2).
      const conformes = pendientes.filter((s) => s.estado === 'CONFORME').length
      const pie = `${plural(pendientes.length, 'orden de servicio', 'órdenes de servicio')} · ${conformes === 0 ? 'ninguna conforme' : plural(conformes, 'conforme', 'conformes')}`
      return { titulo: 'Servicios por pagar', ...soles(saldo('PEN'), saldo('USD'), pie), icono: Wrench }
    },
  },
  recibos_por_pagar: {
    ruta: '/tesoreria/recibos-por-honorarios',
    calcular: async (c) => {
      const r = await c.supabase
        .from('recibos_honorarios')
        .select('moneda, monto_neto, pagos:pagos_recibo_honorarios!pagos_recibo_honorarios_recibo_id_fkey(anulado_en), subcontrato:subcontratos!recibos_honorarios_subcontrato_id_fkey(estado, costo_estado)')
        .is('anulado_en', null)
        .limit(1000)
      fallo(r)
      const pagos = (f: { pagos: unknown }) => ([] as { anulado_en: string | null }[]).concat((f.pagos ?? []) as never)
      // El de mano de obra que espera a Gerencia todavía no se paga (migración 20261214100000): como en «Te toca».
      const espera = (f: { subcontrato: unknown }) =>
        esperaDeGerencia(([] as { estado: string; costo_estado: string | null }[]).concat((f.subcontrato ?? []) as never)[0]) !== null
      const pendientes = (r.data ?? []).filter((f) => !pagos(f).some((p) => !p.anulado_en) && !espera(f))
      return {
        titulo: 'Honorarios por pagar',
        ...soles(
          pendientes.filter((f) => f.moneda !== 'USD').reduce((n, f) => n + num(f.monto_neto), 0),
          pendientes.filter((f) => f.moneda === 'USD').reduce((n, f) => n + num(f.monto_neto), 0),
          `${plural(pendientes.length, 'recibo', 'recibos')}, por su neto`,
        ),
        icono: Handshake,
      }
    },
  },

  // Contabilidad
  facturado_del_mes: {
    ruta: '/contabilidad/facturacion',
    calcular: async (c) => {
      const r = await todas((d, h) => c.supabase.from('v_facturas_venta').select('moneda, total').is('anulada_en', null).gte('fecha_emision', c.mes).order('id').range(d, h))
      fallo(r)
      const filas = r.data ?? []
      return {
        titulo: 'Facturado este mes',
        ...soles(
          filas.filter((f) => f.moneda !== 'USD').reduce((n, f) => n + num(f.total), 0),
          filas.filter((f) => f.moneda === 'USD').reduce((n, f) => n + num(f.total), 0),
          plural(filas.length, 'factura de venta', 'facturas de venta'),
        ),
        icono: ReceiptText,
      }
    },
  },
  adquisiciones_del_mes: {
    ruta: '/adquisiciones?vista=facturas',
    calcular: async (c) => {
      const r = await c.supabase.from('adquisiciones').select('id', { count: 'exact', head: true }).neq('estado', 'ANULADA').gte('creado_en', c.mes)
      fallo(r)
      return { titulo: 'Facturas de compra del mes', valor: String(r.count ?? 0), pie: 'registradas en Adquisiciones', icono: Receipt }
    },
  },
  // Contabilidad las carga en Adquisiciones (migración 20261020171000).
  guias_del_mes: {
    ruta: '/adquisiciones?situacion=todas',
    calcular: async (c) => {
      const r = await c.supabase
        .from('guias_remision_compra')
        .select('id', { count: 'exact', head: true })
        .is('anulada_en', null)
        .gte('cargada_en', c.mes)
      fallo(r)
      return { titulo: 'Guías cargadas este mes', valor: String(r.count ?? 0), pie: 'de las compras que recoge el conductor', icono: FileText }
    },
  },

  // Diseño y seguimiento por código
  etapas_en_curso: {
    ruta: '/diseno/etapas?ver=en-curso',
    calcular: async (c) => {
      const codigos = await deDiseno(c)
      const n = codigos.filter((k) => k.etapas > 0 && k.etapas_terminadas < k.etapas).length
      const vencidas = codigos.filter((k) => k.etapas_vencidas > 0).length
      return {
        titulo: 'Con etapas por terminar',
        valor: String(n),
        pie: vencidas > 0 ? `${vencidas} con etapas vencidas` : 'ninguno con etapas vencidas',
        icono: CalendarClock,
        tono: vencidas > 0 ? 'peligro' : 'acento',
      }
    },
  },
  codigos_sin_etapas: {
    ruta: '/diseno/etapas?ver=sin',
    calcular: async (c) => {
      const n = (await deDiseno(c)).filter((k) => k.etapas === 0).length
      return { titulo: 'Sin etapas', valor: String(n), pie: 'las reparte Recursos Humanos', icono: CalendarClock }
    },
  },
  planos_sin_recibir: {
    ruta: '/diseno/planos?ver=por-recibir',
    calcular: async (c) => {
      const codigos = await deDiseno(c)
      const planos = codigos.reduce((n, k) => n + k.planos, 0)
      const porRecibir = codigos.reduce((n, k) => n + k.planos_por_recibir, 0)
      const parte = parteDe(porRecibir, planos)
      return {
        titulo: 'Planos sin recibir',
        valor: String(porRecibir),
        pie: parte === null ? `de ${planos} vigentes` : `de ${planos} vigentes · ${porcentaje(parte)}`,
        icono: DraftingCompass,
        tono: porRecibir > 0 ? 'aviso' : 'neutro',
      }
    },
  },
  codigos_sin_materiales: {
    ruta: '/diseno/materiales?ver=sin',
    calcular: async (c) => {
      const n = (await deDiseno(c)).filter((k) => k.materiales === 0).length
      return { titulo: 'Sin lista de materiales', valor: String(n), pie: 'códigos', icono: Layers }
    },
  },
  seguimiento_en_curso: {
    ruta: '/seguimiento?ver=en-curso',
    calcular: async (c) => {
      const codigos = await deDiseno(c)
      const n = codigos.filter((k) => k.etapas > 0 && k.etapas_terminadas < k.etapas).length
      const vencidas = codigos.filter((k) => k.etapas_vencidas > 0).length
      return {
        titulo: 'Con etapas por terminar',
        valor: String(n),
        pie: vencidas > 0 ? `${vencidas} con etapas vencidas` : 'ninguno con etapas vencidas',
        icono: CalendarClock,
        tono: vencidas > 0 ? 'peligro' : 'acento',
      }
    },
  },

  // Supervisión
  reportes_del_mes: {
    ruta: '/reportes-diarios',
    calcular: async (c) => {
      // El supervisor ve los suyos; RR. HH. y Gerencia, los de todos.
      const soloLosSuyos = !puede(c.perfil, 'reporte_diario.ver')
      const r = await todasLasFilas(() => {
        const consulta = c.supabase
          .from('reportes_diarios')
          .select('anulado_en, observado_en, visto_gerencia_en, visto_rrhh_en')
          .gte('fecha', c.mes)
          .is('anulado_en', null)
        return soloLosSuyos ? consulta.eq('registrado_por', c.perfil.id) : consulta
      }, ['id'])
      fallo(r)
      const filas = r.data
      // Cada estado con su cuenta: el supervisor ve su observado y RR. HH. lo que espera validar.
      const cuenta = (estado: ReturnType<typeof estadoDeReporte>) => filas.filter((f) => estadoDeReporte(f) === estado).length
      const observados = cuenta('OBSERVADO')
      const porValidar = cuenta('POR_VALIDAR')
      const validados = cuenta('VALIDADO')
      // Quien da solo el visto de Gerencia (Gerencia General y la de Producción)
      // ve primero lo que espera el suyo: «por validar» cuenta también lo que ya
      // tiene su visto y espera a RR. HH.
      const soloGerencia = puede(c.perfil, 'reporte_diario.validar_gerencia') && !puede(c.perfil, 'reporte_diario.validar_rrhh')
      const faltaGerencia = filas.filter((f) => estadoDeReporte(f) === 'POR_VALIDAR' && !f.visto_gerencia_en).length
      const pie = [
        soloGerencia ? `${plural(faltaGerencia, 'espera', 'esperan')} el visto de Gerencia` : null,
        observados > 0 ? plural(observados, 'observado', 'observados') : null,
        porValidar > 0 ? `${porValidar} por validar` : null,
        plural(validados, 'validado', 'validados'),
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        titulo: 'Reportes diarios del mes',
        valor: String(filas.length),
        pie,
        icono: ClipboardList,
        tono: observados > 0 || (soloGerencia && faltaGerencia > 0) ? 'aviso' : 'neutro',
        ...(soloGerencia && faltaGerencia > 0 ? { href: '/reportes-diarios?estado=falta-gerencia' } : {}),
      }
    },
  },
  planos_del_area: {
    ruta: '/planos',
    calcular: async (c) => {
      const [planos, etapas] = await Promise.all([planosDeCodigo(null, { conPeso: false }), etapasDeCodigo(null)])
      // La misma cuenta con que abre la pantalla: los códigos con un plano por recibir o una etapa sin terminar.
      const porRecibir = planos.filter((p) => !p.anulado_en && !p.recibido_en)
      const abiertas = etapas.filter((e) => e.area_id !== null && puedeHojaDeArea(c.perfil, e.area_id) && !e.fin_real)
      const porHacer = new Set([...porRecibir.map((p) => p.codigo), ...abiertas.map((e) => e.codigo)]).size
      return {
        titulo: 'Códigos por hacer',
        valor: String(porHacer),
        pie: `${plural(porRecibir.length, 'plano por recibir', 'planos por recibir')} · ${plural(abiertas.length, 'etapa abierta', 'etapas abiertas')}`,
        icono: DraftingCompass,
      }
    },
  },

  // Recursos Humanos y portería
  personal_activo: {
    ruta: '/rrhh/personal',
    calcular: async (c) => ({ titulo: 'Personal activo', valor: String(await trabajadoresActivos(c)), pie: 'en la ficha de RR. HH.', icono: Users }),
  },
  entraron_hoy: {
    ruta: '/rrhh/asistencia',
    calcular: async (c) => {
      const [marcas, total] = await Promise.all([marcasDeHoy(c), trabajadoresActivos(c)])
      const entraron = new Set(marcas.filter((m) => m.tipo === 'INGRESO').map((m) => m.trabajador_id)).size
      return { titulo: 'Marcaron ingreso hoy', valor: `${entraron} de ${total}`, pie: total > 0 ? `${porcentaje((entraron / total) * 100)} del personal activo` : 'sin personal activo', icono: UserCheck, tono: 'acento' }
    },
  },
  salieron_hoy: {
    ruta: '/rrhh/asistencia',
    calcular: async (c) => {
      const marcas = await marcasDeHoy(c)
      const salieron = new Set(marcas.filter((m) => m.tipo === 'SALIDA').map((m) => m.trabajador_id)).size
      return { titulo: 'Marcaron salida hoy', valor: String(salieron), icono: Clock }
    },
  },
  tardanzas_de_hoy: {
    ruta: '/rrhh/asistencia',
    calcular: async (c) => {
      const n = (await marcasDeHoy(c)).filter((m) => m.es_tardanza).length
      return { titulo: 'Tardanzas de hoy', valor: String(n), pie: 'pasaron la tolerancia', icono: AlertTriangle, tono: n > 0 ? 'aviso' : 'neutro' }
    },
  },
  tardanzas_del_mes: {
    ruta: '/rrhh/tardanzas',
    calcular: async (c) => {
      // La misma cuenta que la pantalla de Tardanzas: cuántas personas ya llevan descuento y cuánto es.
      // Los soles solo para quien ve el sueldo (RR. HH.); Gerencia y Administración ven el porcentaje.
      const veSueldo = puede(c.perfil, ['rrhh.personal', 'planilla_diaria.preparar'])
      const [r, { personas, regla }] = await Promise.all([
        c.supabase.from('asistencias').select('id', { count: 'exact', head: true }).eq('es_tardanza', true).gte('fecha', c.mes).is('anulado_en', null),
        // `c.mes` es el día 1 (YYYY-MM-DD); el resumen pide el mes (YYYY-MM), como la pantalla de Tardanzas.
        tardanzasDelMes(c.mes.slice(0, 7), { sueldo: veSueldo, recibos: puede(c.perfil, 'rrhh.personal') }),
      ])
      fallo(r)
      const conDescuento = personas.filter((t) => t.porcentaje > 0 || (t.le_resta ?? 0) > 0)
      const porRestar = conDescuento.reduce((n, t) => n + (t.le_resta ?? 0), 0)
      const cada = regla?.tardanzas_por_descuento ?? 3
      const pct = regla?.porcentaje_descuento ?? 5
      const pie =
        conDescuento.length === 0
          ? `cada ${cada}, el ${porcentajeCorto(pct)} del sueldo`
          : `${plural(conDescuento.length, 'persona', 'personas')} con descuento${veSueldo && porRestar > 0 ? ` · ${moneda(porRestar)}` : ` · ${porcentajeCorto(pct)} por cada ${cada}`}`
      return { titulo: 'Tardanzas del mes', valor: String(r.count ?? 0), pie, icono: AlertTriangle, tono: conDescuento.length > 0 ? 'aviso' : 'neutro' }
    },
  },

  // Administración
  subcontratos_vigentes: {
    ruta: '/subcontratos',
    calcular: async (c) => {
      // Los de mano de obra los lleva Recursos Humanos: la lista a la que lleva esta cifra abre en los de Administración.
      const r = await c.supabase.from('subcontratos').select('id', { count: 'exact', head: true }).eq('estado', 'VIGENTE').eq('tipo', 'OTRO')
      fallo(r)
      return { titulo: 'Subcontratos vigentes', valor: String(r.count ?? 0), icono: Handshake }
    },
  },
  gastos_del_mes: {
    ruta: '/costos/gastos-generales',
    calcular: async (c) => {
      const r = await c.supabase.from('gastos_generales_mes').select('monto, moneda').eq('periodo', c.mes).is('anulado_en', null).limit(2000)
      fallo(r)
      const filas = r.data ?? []
      return {
        titulo: 'Gastos generales del mes',
        ...soles(
          filas.filter((f) => f.moneda !== 'USD').reduce((n, f) => n + num(f.monto), 0),
          filas.filter((f) => f.moneda === 'USD').reduce((n, f) => n + num(f.monto), 0),
        ),
        icono: Wallet,
      }
    },
  },

  // Ventas
  // Las dos cifras de Ventas cuentan las cotizaciones que subió quien mira: con
  // más de un vendedor, la de la empresa entera no le decía nada de lo suyo. El
  // enlace abre la lista con el mismo recorte («de=mias»).
  cotizaciones_en_gerencia: {
    ruta: '/cotizaciones/pdf?estado=POR_REVISAR&de=mias',
    calcular: async (c) => {
      const deTodos = deVentas(c)
      let consulta = c.supabase.from('v_cotizaciones_pdf').select('id', { count: 'exact', head: true }).eq('estado', 'POR_REVISAR').is('archivada_en', null)
      if (!deTodos) consulta = consulta.eq('registrado_por', c.perfil.id)
      const r = await consulta
      fallo(r)
      return {
        titulo: 'En revisión de Gerencia',
        valor: String(r.count ?? 0),
        pie: deTodos ? 'de todo Ventas' : 'de las que subiste',
        icono: Clock,
        ...(deTodos ? { href: '/cotizaciones/pdf?estado=POR_REVISAR' } : {}),
      }
    },
  },
  aprobadas_del_mes: {
    ruta: '/cotizaciones/pdf?estado=APROBADA_MES&de=mias',
    calcular: async (c) => {
      const deTodos = deVentas(c)
      let aprobadas = c.supabase
        .from('v_cotizaciones_pdf')
        .select('moneda, monto_venta')
        .eq('estado', 'APROBADA')
        .gte('revisado_en', `${c.mes}T00:00:00-05:00`)
        .limit(500)
      // Las que se subieron este mes y cuántas de ellas ya se aprobaron (DKS, 27/10/2026: porcentaje y costo).
      // Se cuenta dentro de las mismas: una subida en septiembre y aprobada ahora pasaba del 100 %.
      let delMesConsulta = c.supabase.from('v_cotizaciones_pdf').select('estado').gte('creado_en', `${c.mes}T00:00:00-05:00`).limit(500)
      if (!deTodos) {
        aprobadas = aprobadas.eq('registrado_por', c.perfil.id)
        delMesConsulta = delMesConsulta.eq('registrado_por', c.perfil.id)
      }
      const [r, subidas] = await Promise.all([aprobadas, delMesConsulta])
      fallo(r)
      fallo(subidas)
      const filas = r.data ?? []
      const delMes = subidas.data ?? []
      const parteAprobada = parteDe(delMes.filter((f) => f.estado === 'APROBADA').length, delMes.length)
      // Cada moneda con su total: sumar solo los soles decía «por S/ 0.00» en
      // un mes de cotizaciones en dólares.
      const soles = filas.filter((f) => f.moneda !== 'USD').reduce((n, f) => n + num(f.monto_venta), 0)
      const dolares = filas.filter((f) => f.moneda === 'USD').reduce((n, f) => n + num(f.monto_venta), 0)
      const montos = [soles > 0 ? moneda(soles) : null, dolares > 0 ? moneda(dolares, 'USD') : null].filter(Boolean)
      return {
        titulo: 'Aprobadas este mes',
        valor: String(filas.length),
        pie: [
          montos.length > 0 ? `${deTodos ? 'de todo Ventas' : 'de las que subiste'}, por ${montos.join(' y ')}` : deTodos ? 'de todo Ventas' : 'de las que subiste',
          parteAprobada !== null ? `${porcentaje(parteAprobada)} de ${plural(delMes.length, 'subida', 'subidas')} este mes` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        icono: FileText,
        tono: filas.length > 0 ? 'exito' : 'neutro',
        ...(deTodos ? { href: '/cotizaciones/pdf?estado=APROBADA_MES' } : {}),
      }
    },
  },
  // Los reportes de avería que esperan a Mantenimiento: reportados y en atención
  // (Plan 16.2 y 16.3). Se cuentan por `averias_visibles`, la misma lectura que la
  // bandeja: Mantenimiento las ve todas.
  averias_por_atender: {
    ruta: '/averias',
    calcular: async (c) => {
      const r = await c.supabase
        .rpc('averias_visibles', { p_id: null })
        .in('estado', ['REPORTADA', 'EN_ATENCION'])
        .select('detiene_trabajo')
      fallo(r)
      const filas = r.data ?? []
      const detienen = filas.filter((f) => f.detiene_trabajo).length
      return {
        titulo: 'Averías por atender',
        valor: String(filas.length),
        pie: detienen > 0 ? `${plural(detienen, 'detiene', 'detienen')} el trabajo` : 'reportadas o en atención',
        icono: Wrench,
        tono: detienen > 0 ? 'peligro' : filas.length > 0 ? 'aviso' : 'neutro',
        href: '/averias',
      }
    },
  },
  // El padrón de equipos de la planta (Plan 16), para Mantenimiento.
  equipos_parados: {
    ruta: '/equipos',
    calcular: async (c) => {
      const r = await c.supabase.from('equipos').select('id', { count: 'exact', head: true }).eq('activo', true).eq('estado', 'PARADO')
      fallo(r)
      const n = r.count ?? 0
      return { titulo: 'Equipos parados', valor: String(n), pie: 'no se pueden usar', icono: AlertTriangle, tono: n > 0 ? 'peligro' : 'neutro', href: '/equipos?estado=parados' }
    },
  },
  equipos_con_observacion: {
    ruta: '/equipos',
    calcular: async (c) => {
      const r = await c.supabase.from('equipos').select('id', { count: 'exact', head: true }).eq('activo', true).eq('estado', 'CON_OBSERVACION')
      fallo(r)
      const n = r.count ?? 0
      return { titulo: 'Con observación', valor: String(n), pie: 'trabajan, pero hay que verlos', icono: Wrench, tono: n > 0 ? 'aviso' : 'neutro', href: '/equipos?estado=con-observacion' }
    },
  },
  equipos_en_el_padron: {
    ruta: '/equipos',
    calcular: async (c) => {
      const r = await c.supabase.from('equipos').select('id', { count: 'exact', head: true }).eq('activo', true)
      fallo(r)
      return { titulo: 'Equipos en el padrón', valor: String(r.count ?? 0), pie: 'en el padrón, sin los dados de baja', icono: Wrench }
    },
  },
  clientes: {
    ruta: '/clientes',
    calcular: async (c) => {
      const r = await c.supabase.from('clientes').select('id', { count: 'exact', head: true }).eq('activo', true)
      fallo(r)
      return { titulo: 'Clientes', valor: String(r.count ?? 0), pie: 'en la cartera', icono: Users }
    },
  },

  // SSOMA (Plan 15): lo que la gente reportó. Se lee con su sesión: la política
  // de `ssoma_reportes` le deja ver todos.
  ssoma_en_revision: {
    ruta: '/ssoma',
    calcular: async () => {
      // Los por clasificar y, aparte, los clasificados sin ninguna acción: los dos esperan por SSOMA.
      const r = await unaVez('ssoma_por_atender')
      fallo(r)
      const n = r.data?.[0]?.por_clasificar ?? 0
      const sin = r.data?.[0]?.sin_accion ?? 0
      const pie = [
        n > 0 ? 'reportes que esperan su causa' : 'todos clasificados',
        sin > 0 && plural(sin, 'clasificado sin acción', 'clasificados sin acción'),
      ].filter(Boolean).join(' · ')
      return { titulo: 'Por clasificar', valor: String(n), pie, icono: ShieldAlert, tono: n + sin > 0 ? 'aviso' : 'neutro' }
    },
  },
  // 15.2: las acciones correctivas que pasaron su fecha límite (en Lima), de todos.
  ssoma_acciones_vencidas: {
    ruta: '/ssoma?vista=acciones',
    calcular: async (c) => {
      const [vencidas, abiertas] = await Promise.all([
        c.supabase.from('ssoma_acciones').select('id', { count: 'exact', head: true }).eq('estado', 'ABIERTA').lt('fecha_limite', c.hoy),
        c.supabase.from('ssoma_acciones').select('id', { count: 'exact', head: true }).eq('estado', 'ABIERTA'),
      ])
      fallo(vencidas)
      fallo(abiertas)
      const n = vencidas.count ?? 0
      const total = abiertas.count ?? 0
      return {
        titulo: 'Acciones vencidas',
        valor: String(n),
        pie: total > 0 ? `de ${plural(total, 'acción abierta', 'acciones abiertas')}` : 'ninguna abierta',
        icono: ClipboardList,
        tono: n > 0 ? 'peligro' : 'neutro',
      }
    },
  },
  ssoma_del_mes: {
    ruta: '/ssoma',
    calcular: async (c) => {
      // El mes es el de Lima, que no cambia de hora.
      const r = await c.supabase.from('ssoma_reportes').select('tipo').neq('estado', 'ANULADO').gte('ocurrido_en', `${c.mes}T00:00:00-05:00`).limit(2000)
      fallo(r)
      const filas = r.data ?? []
      const accidentes = filas.filter((f) => f.tipo === 'ACCIDENTE').length
      return {
        titulo: 'Reportados este mes',
        valor: String(filas.length),
        pie: accidentes > 0 ? plural(accidentes, 'accidente', 'accidentes') : 'ningún accidente',
        icono: ShieldCheck,
        tono: accidentes > 0 ? 'peligro' : 'neutro',
      }
    },
  },
} satisfies Record<string, Generador>

type ClaveCifra = keyof typeof CIFRAS

/**
 * Las cifras de cada puesto, en el orden de su trabajo: cómo va su área. Lo
 * que espera por el puesto lo lista «Te toca», arriba de ellas (decisión 4 del
 * plan de orden y diseño, 2026-11-25). Ninguna cifra lo repite: «Por aprobar»
 * de Gerencia, «Aprobadas sin código» de Administración, «Por facturar» de
 * Contabilidad y «Planillas por pagar» de Tesorería sumaban las mismas cuentas
 * de «Te toca» y se quitaron (DKS, 2026-11-26).
 */
const CIFRAS_POR_PUESTO: Record<string, { titulo: string; cifras: ClaveCifra[] }> = {
  REQUERIMIENTOS: { titulo: 'Requerimientos', cifras: ['rq_abiertos', 'rq_por_comprar', 'vehiculos_en_planta', 'gasto_por_codigo'] },
  ALMACENERO: { titulo: 'Almacén', cifras: ['rq_en_compra', 'por_reponer', 'materiales_con_saldo', 'salidas_del_mes'] },
  COMPRADOR: { titulo: 'Logística', cifras: ['oc_por_aprobar', 'en_recojo', 'os_abiertas', 'compras_del_mes'] },
  CONDUCTOR: { titulo: 'Tus recojos', cifras: ['por_recoger', 'en_camino', 'dejadas_del_mes'] },
  GERENTE: { titulo: 'Códigos internos', cifras: ['codigos_en_trabajo', 'costo_de_codigos', 'facturado_y_cobrado', 'codigos_por_completar'] },
  TESORERIA: { titulo: 'Tesorería', cifras: ['caja_de_hoy', 'por_cobrar', 'por_pagar', 'servicios_por_pagar', 'recibos_por_pagar'] },
  CONTABILIDAD: { titulo: 'Contabilidad', cifras: ['facturado_del_mes', 'adquisiciones_del_mes', 'guias_del_mes'] },
  DISENO: { titulo: 'Por código interno', cifras: ['etapas_en_curso', 'codigos_sin_etapas', 'planos_sin_recibir', 'codigos_sin_materiales'] },
  ADMINISTRACION: { titulo: 'Administración', cifras: ['rq_abiertos', 'subcontratos_vigentes', 'gastos_del_mes', 'clientes'] },
  RECURSOS_HUMANOS: { titulo: 'Recursos Humanos', cifras: ['personal_activo', 'entraron_hoy', 'tardanzas_del_mes', 'reportes_del_mes'] },
  PORTERO: { titulo: 'Portería hoy', cifras: ['entraron_hoy', 'salieron_hoy', 'tardanzas_de_hoy'] },
  MANTENIMIENTO: { titulo: 'Equipos de la planta', cifras: ['averias_por_atender', 'equipos_parados', 'equipos_con_observacion', 'equipos_en_el_padron'] },
  SUPERVISOR: { titulo: 'Tu área', cifras: ['reportes_del_mes', 'planos_del_area', 'rq_abiertos'] },
  SUPERVISOR_GENERAL: { titulo: 'Seguimiento', cifras: ['seguimiento_en_curso', 'rq_abiertos', 'vehiculos_en_planta', 'por_reponer'] },
  VENDEDOR: { titulo: 'Ventas', cifras: ['cotizaciones_en_gerencia', 'aprobadas_del_mes', 'clientes'] },
  // Las mismas cifras de Ventas, pero de todo el equipo (`deVentas`).
  GERENTE_COMERCIAL: { titulo: 'Ventas', cifras: ['cotizaciones_en_gerencia', 'aprobadas_del_mes', 'clientes'] },
  GERENTE_PRODUCCION: { titulo: 'Avance', cifras: ['reportes_del_mes', 'seguimiento_en_curso'] },
  SSOMA: { titulo: 'SSOMA', cifras: ['ssoma_en_revision', 'ssoma_acciones_vencidas', 'ssoma_del_mes'] },
}
// El líder de Diseño ve las cifras de Diseño (mismo menú, `navegacion.ts`).
CIFRAS_POR_PUESTO.DISENO_LIDER = CIFRAS_POR_PUESTO.DISENO

export async function dashboardDelPuesto(perfil: PerfilSesion): Promise<DashboardDelPuesto | null> {
  const esAdmin = perfil.rol.codigo === 'ADMIN'
  // ADMIN mira como Gerencia: es quien lo ve todo.
  const propio = CIFRAS_POR_PUESTO[esAdmin ? 'GERENTE' : perfil.rol.codigo]
  if (!propio) return null

  const supabase = await createClient()
  const hoy = hoyLima()
  const lecturas = new Map<string, Promise<unknown>>()
  const contexto: Contexto = {
    perfil,
    supabase,
    hoy,
    mes: `${hoy.slice(0, 7)}-01`,
    una: <T,>(clave: string, leer: () => Promise<T>) => {
      if (!lecturas.has(clave)) lecturas.set(clave, leer())
      return lecturas.get(clave) as Promise<T>
    },
  }

  // Solo lo que es trabajo del puesto: lo que consulta no le trae cifras.
  const enMenu = rutasDeTrabajo(perfil.permisos, esAdmin, perfil.rol.codigo)
  const suyas = propio.cifras.filter((clave) => enMenu.has(CIFRAS[clave].ruta.split('?')[0]))

  const cifras = await Promise.all(
    suyas.map(async (clave): Promise<Cifra | null> => {
      const g: Generador = CIFRAS[clave]
      try {
        const c = await g.calcular(contexto)
        return c ? { clave, href: c.href ?? g.ruta, ...c } : null
      } catch {
        return { clave, titulo: 'No se pudo leer', valor: '—', pie: 'Abre el módulo o vuelve a cargar', href: g.ruta, tono: 'aviso' }
      }
    }),
  )

  return {
    titulo: propio.titulo,
    cifras: cifras.filter((c): c is Cifra => c !== null),
    codigos: enMenu.has('/codigos-internos') && puede(perfil, 'codigos_internos.ver') ? await codigosEnCurso(contexto) : null,
  }
}

/** Los seis códigos que se movieron hace menos, con su avance y su costo: lo primero que Gerencia abre. */
async function codigosEnCurso(c: Contexto): Promise<CodigoEnCurso[]> {
  try {
    const { codigos, avances } = await c.una('codigos', () => leerListaDeCodigos())
    return [...codigos]
      .filter((k) => k.ultima_actividad)
      .sort((a, b) => (b.ultima_actividad ?? '').localeCompare(a.ultima_actividad ?? ''))
      .slice(0, 6)
      .map((k) => {
        const costo = costoDelCodigo(k)
        return {
          codigo: k.codigo,
          href: enlaceCodigo(k.codigo),
          // PLANTA es el trabajo de la planta, no una unidad: no lleva avance.
          avance: k.codigo === CODIGO_SIN_AVANCE ? null : (avances.get(k.codigo)?.avance ?? 0),
          costo:
            costo.pen + costo.usd > 0
              ? [costo.pen > 0 ? moneda(costo.pen) : null, costo.usd > 0 ? `${moneda(costo.usd, 'USD')} sin cambio` : null].filter(Boolean).join(' y ')
              : null,
          ultima: k.ultima_actividad,
        }
      })
  } catch {
    return []
  }
}
