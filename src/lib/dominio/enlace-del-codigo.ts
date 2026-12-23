import { enlaceCodigo } from './codigos-internos'
import { enlaceDisenoCodigo, enlaceSeguimientoCodigo } from './diseno-codigos'
import type { PerfilSesion } from '../sesion'

/** Lo que las tres pantallas del código tienen con el mismo nombre. */
export type VistaDelCodigo = 'planos' | 'materiales' | 'etapas'

type QuienMira = Pick<PerfilSesion, 'permisos' | 'rol'>
const tiene = (perfil: QuienMira, ...permisos: string[]) => perfil.rol.codigo === 'ADMIN' || permisos.some((p) => perfil.permisos.includes(p))

/**
 * Adónde abre una sección del código interno quien mira, en la pantalla que su
 * puesto sí abre: Diseño en la suya, Gerencia y Administración en Códigos
 * internos, el taller en Seguimiento. `null` si no abre ninguna: el texto va
 * sin enlace, porque un enlace fijo llevaba a «No tienes acceso».
 */
export function enlaceDelCodigoPara(
  perfil: QuienMira,
  codigo: string | null | undefined,
  vista: VistaDelCodigo,
): string | null {
  if (!codigo) return null
  if (tiene(perfil, 'diseno.codigos')) return enlaceDisenoCodigo(codigo, vista)
  if (tiene(perfil, 'codigos_internos.ver')) return enlaceCodigo(codigo, vista)
  if (tiene(perfil, 'codigos_internos.seguimiento', 'codigos_internos.area')) return enlaceSeguimientoCodigo(codigo, vista)
  return null
}

/**
 * El trabajo del taller de un código: a quien ve Códigos internos, su Avance, con
 * los reportes diarios, y sus fotos, que están en Archivos; a los demás, las
 * etapas, que es lo que abren.
 */
export function tallerDelCodigoPara(perfil: QuienMira, codigo: string): { enlace: string | null; abrir: string; fotos: string | null } {
  // El Avance va debajo de las cifras del código: el enlace baja hasta él, como el de su pestaña.
  if (tiene(perfil, 'codigos_internos.ver')) return { enlace: `${enlaceCodigo(codigo)}#seccion-elegida`, abrir: `Abrir los reportes de ${codigo}`, fotos: enlaceCodigo(codigo, 'archivos') }
  return { enlace: enlaceDelCodigoPara(perfil, codigo, 'etapas'), abrir: `Abrir las etapas de ${codigo}`, fotos: null }
}
