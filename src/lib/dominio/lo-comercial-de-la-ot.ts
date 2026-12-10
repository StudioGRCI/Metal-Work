import type { PerfilSesion } from '../sesion'

/**
 * Si quien mira ve lo comercial de una OT: su cotización, su monto de venta y la
 * OC del cliente. Lo ven Administración, Contabilidad, Tesorería y Gerencia (la
 * General y la Comercial); la planta no (observaciones de Administración, pedido
 * 5, entrega 2, 2026-12-10: «montos solo para Administración, Contabilidad y
 * Gerencia»). Ventas registra cotizaciones y conserva su propia pantalla.
 *
 * Es la misma regla que `ve_lo_comercial_de_la_ot()` en la base (migración
 * 20261210700000), que es la que tapa la OC del cliente: si cambia una, cambia
 * la otra. Hasta el 2026-12-10 era una lista de puestos sin Contabilidad.
 */
export function veLoComercialDeLaOt(perfil: Pick<PerfilSesion, 'permisos' | 'rol'>) {
  if (perfil.rol.codigo === 'ADMIN') return true
  const tiene = (p: string) => perfil.permisos.includes(p)
  return tiene('cotizaciones.ver_aprobadas') || tiene('cotizaciones.revisar') || (tiene('cotizaciones.ver_pdf_comercial') && !tiene('cotizaciones.crear'))
}
