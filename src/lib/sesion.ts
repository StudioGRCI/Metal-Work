import { cache } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { JEFE_DE_AREA } from '@/lib/dominio/informes'
import { areaTieneObjetivos } from '@/lib/dominio/objetivos'
import { sumarDias } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { esFallaDelServicio } from '@/lib/supabase/servicio-de-cuentas'
import { DIRECCION_PEDIDA } from '@/lib/supabase/sesion-proxy'

export type PerfilSesion = {
  id: string
  nombres: string
  apellidos: string
  correo: string
  cargo: string | null
  /** Con lo que se nombra la cuenta en pantalla: el cargo, o el rol si no lo tiene. */
  puesto: string
  activo: boolean
  es_operario: boolean
  sede_id: string | null
  /** Su área del taller. La hoja de avance le propone la suya al armar la lista. */
  area_id: string | null
  rol: { codigo: string; nombre: string; nivel: number }
  permisos: string[]
}

/** La cuenta de la sesión, sin su perfil; `null` si no hay sesión o ya no vale. */
const cuentaDeLaSesion = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  // Si el servicio de cuentas no pudo contestar, no es que no haya sesión: sin
  // esto, un tropiezo suyo sacaba a la persona a la pantalla de ingreso, con «tu
  // cuenta todavía no tiene un perfil». Lo mismo que abajo con su perfil.
  if (!user && esFallaDelServicio(error)) throw new Error(`No se pudo comprobar tu sesión: ${error?.message}`)
  return user
})

/**
 * Perfil del usuario autenticado con su rol y permisos.
 * cache() lo resuelve una sola vez por petición aunque lo pidan varios componentes.
 */
export const obtenerSesion = cache(async (): Promise<PerfilSesion | null> => {
  const user = await cuentaDeLaSesion()
  if (!user) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('usuarios')
    .select(
      // Las áreas de las que es responsable: entre `usuarios` y `areas` hay dos
      // llaves, y se nombra la del jefe (la otra es su área del taller).
      'id, nombres, apellidos, correo, cargo, activo, es_operario, sede_id, area_id, rol:roles!inner(codigo, nombre, nivel, roles_permisos(permiso_codigo)), jefe_de:areas!areas_jefe_id_fkey(codigo, activo)',
    )
    .eq('id', user.id)
    .maybeSingle()

  // Si la base no respondió, no es que la cuenta no tenga perfil: sin esto, un
  // corte de un segundo sacaba a la persona con «tu cuenta todavía no tiene un
  // perfil». Con el error, sale la pantalla de error con su «Reintentar».
  if (error) throw new Error(`No se pudo leer tu perfil: ${error.message}`)
  if (!data) return null

  const rol = data.rol as unknown as {
    codigo: string
    nombre: string
    nivel: number
    roles_permisos: { permiso_codigo: string }[]
  }

  return {
    id: data.id,
    nombres: data.nombres,
    apellidos: data.apellidos,
    correo: data.correo,
    cargo: data.cargo,
    puesto: data.cargo?.trim() || rol.nombre,
    activo: data.activo,
    es_operario: data.es_operario,
    sede_id: data.sede_id,
    area_id: data.area_id,
    rol: { codigo: rol.codigo, nombre: rol.nombre, nivel: rol.nivel },
    permisos: [
      ...(rol.roles_permisos ?? []).map((p) => p.permiso_codigo),
      // El jefe de un área que presenta informe mensual (entrega 2 de los
      // informes mensuales): no es un permiso de la base, sino lo que hace que
      // el menú le muestre «Mi informe mensual». Quién lo elabora lo decide la
      // base con `es_responsable_del_area`.
      ...(esJefeDeUnAreaConInforme(data.jefe_de) ? [JEFE_DE_AREA] : []),
    ],
  }
})

function esJefeDeUnAreaConInforme(areas: unknown): boolean {
  const lista = (Array.isArray(areas) ? areas : areas ? [areas] : []) as { codigo: string; activo: boolean }[]
  return lista.some((a) => a.activo && areaTieneObjetivos(a.codigo))
}

/**
 * La pantalla de ingreso, con la dirección que se pidió para volver a ella. Lo
 * hace el proxy cuando no hay sesión; esto es para la que se cerró en el
 * servicio (le cambiaron la clave, salió en otro aparato) y cuyo pase todavía
 * vale por su firma.
 */
async function ingresarYVolver() {
  const pedida = (await headers()).get(DIRECCION_PEDIDA)
  return pedida ? `/ingresar?redirigir=${encodeURIComponent(pedida)}` : '/ingresar'
}

/**
 * Por qué la cuenta de la sesión no lee su perfil. A la dada de baja el RLS le
 * esconde su propia fila, así que llega igual que la que nunca lo tuvo, y se le
 * pregunta a la base (migración 20270112110000).
 */
async function motivoSinPerfil(): Promise<'inactivo' | 'sin-perfil'> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('mi_cuenta_esta_de_baja')
  // La base todavía no conoce la función: se dice lo de antes, que trae su «Cerrar sesión».
  if (error?.code === 'PGRST202' || error?.code === '42883') return 'sin-perfil'
  if (error) throw new Error(`No se pudo comprobar tu cuenta: ${error.message}`)
  return data ? 'inactivo' : 'sin-perfil'
}

/** Igual que obtenerSesion, pero corta la petición si no hay sesión válida. */
export async function exigirSesion(): Promise<PerfilSesion> {
  const perfil = await obtenerSesion()

  // El motivo no es solo para el mensaje: el proxy lo usa para no devolver a
  // esta persona a la aplicación. Sin él se forma un bucle -la aplicación manda
  // a ingresar, el proxy ve la sesión de Supabase y manda de vuelta- que deja al
  // usuario dando vueltas sin poder hacer nada, ni siquiera cerrar sesión.
  // Sin sesión no hay bucle, y decirle que le falta el perfil sería falso: pasa
  // cuando el proxy no pudo comprobarla y la pantalla sí, y ya no valía.
  if (!perfil) redirect((await cuentaDeLaSesion()) ? `/ingresar?motivo=${await motivoSinPerfil()}` : await ingresarYVolver())
  if (!perfil.activo) redirect('/ingresar?motivo=inactivo')

  return perfil
}

/**
 * Si el usuario tiene el permiso. Cuando se pasan varios basta con uno: hay
 * pantallas que miran distintas áreas —la orden de servicio la emite logística,
 * la acepta calidad y la mira costos— y a todas les sirve la misma lista.
 */
export function puede(perfil: PerfilSesion | null, permiso: string | string[]): boolean {
  if (!perfil) return false
  if (perfil.rol.codigo === 'ADMIN') return true
  const pedidos = Array.isArray(permiso) ? permiso : [permiso]
  return pedidos.some((p) => perfil.permisos.includes(p))
}

/**
 * Si esta persona cierra el costo de la OT: decide (`costos.controlar_ot` u
 * `ordenes.editar`) y además ve el costo que firma (`costos.ver`). Es la puerta
 * de `cerrar_costo_ot` (migración 20261128100000): hoy Administración y Costos y
 * Materiales. La usan la acción, el botón del expediente y el pendiente
 * «órdenes terminadas con el costo sin cerrar», para que los tres pidan lo mismo.
 */
export function cierraElCostoDeLaOt(perfil: PerfilSesion | null): boolean {
  return puede(perfil, 'costos.ver') && puede(perfil, ['costos.controlar_ot', 'ordenes.editar'])
}

/**
 * Si esta persona puede meterse en la hoja de un área: la suya siempre, las
 * demás solo con `produccion.cualquier_area` —el jefe de producción, el de
 * taller y Gerencia—.
 *
 * Es el gemelo exacto de `public.puede_hoja_de_area(uuid)` en la base, y tiene
 * que seguir siéndolo: si la pantalla dejara pasar lo que la política rechaza,
 * el INSERT afectaría cero filas sin error y la pantalla diría «listo» sin
 * haber hecho nada. Acá se comprueba para dar un mensaje que se entienda; quien
 * manda es el RLS.
 */
export function puedeHojaDeArea(perfil: PerfilSesion | null, areaId: string | null): boolean {
  if (!perfil) return false
  if (puede(perfil, 'produccion.cualquier_area')) return true
  return areaId !== null && perfil.area_id === areaId
}

/** Los tres reportes del día: la hoja por área, el avance con foto y el trabajo sin orden. */
export type ClaseReporte = 'hoja' | 'orden' | 'flota'

const diaAnterior = (dia: string) => sumarDias(dia, -1)

/**
 * Si esta persona ve «Corregir» en un reporte del día. Gemelo de las políticas
 * de UPDATE de las tres tablas y del disparador de la migración 097:
 *
 *   · Aprobado queda firme.
 *   · La hoja por área la corrige quien reporta en esa área.
 *   · El avance con foto y el trabajo sin orden, su autor: hasta el día
 *     siguiente, o cuando el jefe se lo observó, aunque sea de hace días.
 *
 * Y una regla que es solo de la pantalla: el jefe no reescribe lo ajeno, lo
 * observa. La base lo dejaría, pero un «Corregir» al lado de «Aprobar» en cada
 * reporte del taller es una tentación que borra lo que el supervisor escribió.
 */
export function puedeCorregirReporte(
  perfil: PerfilSesion | null,
  r: { clase: ClaseReporte; revision: string | null; autor: string | null; fecha: string; areaId?: string | null },
  hoy: string,
): boolean {
  if (!perfil) return false
  const aprueba = r.clase === 'flota' ? apruebaSinOrden(perfil) : puede(perfil, 'produccion.aprobar_reportes')
  const esAutor = r.autor === perfil.id
  if (r.revision === 'APROBADO' && !aprueba) return false
  if (aprueba && !esAutor) return false

  if (r.clase === 'hoja') {
    return puede(perfil, 'produccion.registrar') && puedeHojaDeArea(perfil, r.areaId ?? null)
  }
  const aTiempo = r.fecha >= diaAnterior(hoy) || r.revision === 'OBSERVADO'
  if (r.clase === 'flota') return esAutor && aTiempo && puedeHojaDeArea(perfil, r.areaId ?? null)
  return esAutor && aTiempo
}

/**
 * Si compra como Logística: emite la OC directa y la orden de servicio, y lleva
 * las OC que no nacen de un RQA. Administración tiene `compras.crear` solo para
 * la OC de su RQA (migraciones 20261015162000 y 20261026160000); la base le
 * rechaza lo demás con `compra_solo_su_rqa()`, y esta es su gemela en la pantalla.
 */
export function compraComoLogistica(perfil: PerfilSesion | null): boolean {
  if (!perfil) return false
  if (perfil.rol.codigo === 'ADMIN') return true
  return perfil.permisos.includes('compras.crear') && !perfil.permisos.includes('requerimientos.administracion')
}

/**
 * Si aprueba u observa los reportes de los trabajos sin orden: quien aprueba
 * todos los del taller, y Gerencia, que solo aprueba esos (migración
 * 20261020160000, `produccion.aprobar_sin_orden`).
 */
export function apruebaSinOrden(perfil: PerfilSesion | null): boolean {
  return puede(perfil, ['produccion.aprobar_reportes', 'produccion.aprobar_sin_orden'])
}

/**
 * Si escribe lo de Recursos Humanos —la ficha, el costo, el tareo, los permisos,
 * las observaciones, los pagos de la oficina, las horas extras, las planillas—:
 * solo quien tiene el permiso, no el administrador, que lo ve todo pero no lo
 * cambia (StudioGRCI, 2026-10-20; migraciones 20261020165000 y 20261020167000).
 * Gemelo de `exigir_permiso_del_puesto`; por eso no pasa por `puede`, que al
 * administrador le dice que sí a todo.
 */
export function editaComoRrhh(perfil: PerfilSesion | null, permiso: string): boolean {
  return Boolean(perfil?.permisos.includes(permiso))
}

/** Si cambia el DNI de las cuentas: solo Recursos Humanos (migración 20261020165000; el costo por hora ya no se pide). */
export function cambiaDatosReservados(perfil: PerfilSesion | null): boolean {
  return editaComoRrhh(perfil, 'rrhh.personal')
}

/**
 * Si esta persona ve «Eliminar» en un reporte del día. Gemelo de las políticas
 * de DELETE (migraciones 099 y 20261020160000): quien aprueba los reportes
 * del taller y el autor lo borran mientras no esté aprobado; el aprobado queda
 * firme, salvo para el administrador. Gerencia, que solo aprueba los trabajos
 * sin orden, no borra. El avance con foto que movió una etapa no se borra —lo
 * impide un disparador—, así que ni se ofrece.
 */
export function puedeEliminarReporte(
  perfil: PerfilSesion | null,
  r: { revision: string | null; autor: string | null; movioEtapa?: boolean },
): boolean {
  if (!perfil || r.movioEtapa) return false
  if (perfil.rol.codigo === 'ADMIN') return true
  if (r.revision === 'APROBADO') return false
  // Gerencia aprueba los trabajos sin orden, pero no borra lo ajeno.
  return puede(perfil, 'produccion.aprobar_reportes') || r.autor === perfil.id
}

/**
 * Si esta persona ve «Quitar» en una cotización en PDF. Gemelo de la política
 * de DELETE y del disparador (migraciones 102 y 20261020161000): la quita quien
 * la subió o Gerencia, solo mientras esté por revisar en su primera versión, y
 * nunca si de ella salió una orden —aunque se haya anulado—, que es su rastro.
 * La rechazada no se quita: se corrige y queda en la trazabilidad.
 */
export function puedeQuitarCotizacion(
  perfil: PerfilSesion | null,
  c: { estado: string | null; version: number | null; registrado_por: string | null; tuvo_orden: boolean | null },
): boolean {
  if (!perfil || c.tuvo_orden !== false) return false
  if (c.estado !== 'POR_REVISAR' || c.version !== 1) return false
  return c.registrado_por === perfil.id || puede(perfil, 'cotizaciones.revisar')
}

/**
 * Ventas puede subir una nueva versión; Gerencia la vuelve a revisar aunque
 * la cotización ya tenga OT o se haya liberado a Tesorería.
 */
export function puedeCorregirCotizacion(
  perfil: PerfilSesion | null,
  c: { estado: string | null; registrado_por: string | null },
): boolean {
  if (!perfil || !['POR_REVISAR', 'RECHAZADA', 'APROBADA'].includes(c.estado ?? '')) return false
  return puede(perfil, 'cotizaciones.crear') && (c.registrado_por === perfil.id || perfil.rol.codigo === 'ADMIN')
}

/** Las áreas cuya hoja puede escribir: la suya, o todas si tiene el permiso. */
export function areasDeSuMano<T extends { id: string }>(
  perfil: PerfilSesion | null,
  areas: T[],
): T[] {
  if (!perfil) return []
  if (puede(perfil, 'produccion.cualquier_area')) return areas
  return areas.filter((a) => a.id === perfil.area_id)
}

/**
 * Si esta persona puede armar la lista de actividades de un área. Gemelo de
 * `public.puede_armar_hoja_de_area` (migración 106): Diseño desglosa la unidad y
 * arma la de cualquier área; el jefe y el supervisor, la de su mano.
 */
export function puedeArmarHoja(perfil: PerfilSesion | null, areaId: string | null): boolean {
  if (!perfil) return false
  if (puede(perfil, 'diseno.planos')) return true
  return puede(perfil, 'produccion.actividades') && puedeHojaDeArea(perfil, areaId)
}

/** Las áreas cuya lista de actividades puede armar. */
export function areasParaArmar<T extends { id: string }>(perfil: PerfilSesion | null, areas: T[]): T[] {
  if (!perfil) return []
  if (puede(perfil, 'diseno.planos')) return areas
  if (!puede(perfil, 'produccion.actividades')) return []
  return areasDeSuMano(perfil, areas)
}

/**
 * Si esta persona ve «Resolver» en una observación de la orden. Gemelo de
 * `resolver_observacion_ot` (migración 106): el área a la que va, quien la
 * anotó o el jefe de producción, y solo mientras esté abierta.
 */
export function puedeResolverObservacion(
  perfil: PerfilSesion | null,
  o: { abierta: boolean; registrado_por: string; area_id: string },
): boolean {
  if (!perfil || !o.abierta) return false
  if (puede(perfil, 'produccion.aprobar_reportes')) return true
  return o.registrado_por === perfil.id || (perfil.area_id !== null && perfil.area_id === o.area_id)
}

/** Corta la petición con 403 si el usuario no tiene el permiso indicado. */
export async function exigirPermiso(permiso: string | string[]): Promise<PerfilSesion> {
  const perfil = await exigirSesion()
  if (!puede(perfil, permiso)) redirect('/sin-permiso')
  return perfil
}
