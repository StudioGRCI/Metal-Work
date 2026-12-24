import type { Tono } from '@/components/ui/etiqueta-estado'
import { enumerar } from '@/lib/dominio/entre-areas'
import { compradoParaSi, nadaParaSi, pasaLoDisenado, pedidoSinComprar, soloVaPorOtro, type ConReemplazos } from '@/lib/dominio/reemplazos-de-material'
import { cantidad, fecha } from '@/lib/format'

/**
 * Lo que Diseño carga por código interno de la unidad (migración
 * 20261015200000): los planos de cada área, la lista de materiales y las
 * etapas. Puro, sin consultas: lo usan las pantallas de Diseño, la del
 * supervisor y la de Gerencia.
 */

/** El bucket privado de los PDF de los planos: `{plano}/{revisión}.pdf`. */
export const BUCKET_PLANOS_CODIGO = 'planos-codigo'
export const MAXIMO_MB_PLANO = 20

/** Las áreas de producción a las que va un plano. */
export const AREAS_DE_PLANOS = ['MTZ', 'PRD', 'ACB'] as const

export function rutaPlanoCodigo(plano: string, revision: string) {
  return `${plano}/${revision}.pdf`
}

/**
 * Los DXF de cada código para el corte en plasma (`dxf-codigo/{id}.{dxf|zip|rar|7z}`):
 * el .dxf suelto, varios a la vez, o comprimidos. Los sube Diseño; los ven
 * Diseño y Maestranza (DKS, 2026-11-06 y 2026-11-20; Producción ya no los ve desde el 2026-12-02).
 */
export const BUCKET_DXF = 'dxf-codigo'
export const MAXIMO_MB_DXF = 50
/** Cuántos archivos se eligen de una vez: un juego de piezas para el corte, con holgura. */
export const MAXIMO_ARCHIVOS_DXF = 100
export const EXTENSIONES_DXF = ['dxf', 'zip', 'rar', '7z'] as const
export type ExtensionDxf = (typeof EXTENSIONES_DXF)[number]
/** Lo que acepta el campo: el .dxf o el comprimido. */
export const ACEPTA_DXF = '.dxf,.zip,.rar,.7z'

/** El tipo con que se sube cada archivo: el que el bucket acepta. */
export const TIPO_DXF: Record<ExtensionDxf, string> = {
  dxf: 'application/dxf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
}

/** La extensión del archivo por su nombre, o null si no es .dxf, .zip, .rar ni .7z. */
export function extensionDxf(nombre: string): ExtensionDxf | null {
  const ext = nombre.trim().toLowerCase().split('.').pop() ?? ''
  return (EXTENSIONES_DXF as readonly string[]).includes(ext) ? (ext as ExtensionDxf) : null
}

export function rutaDxf(id: string, ext: ExtensionDxf) {
  return `${id}.${ext}`
}

/** Las secciones del código en Diseño, en el orden de su trabajo. */
export const VISTAS_DISENO = [
  { valor: 'planos', etiqueta: 'Planos', titulo: 'Planos' },
  { valor: 'materiales', etiqueta: 'Materiales', titulo: 'Gestión de materiales' },
  { valor: 'etapas', etiqueta: 'Etapas', titulo: 'Control de etapas' },
  { valor: 'dxf', etiqueta: 'DXF', titulo: 'Archivos DXF' },
] as const

export type VistaDiseno = (typeof VISTAS_DISENO)[number]['valor']

export function vistaDisenoValida(valor: unknown): VistaDiseno {
  return VISTAS_DISENO.some((v) => v.valor === valor) ? (valor as VistaDiseno) : 'planos'
}

/** El código lleva «/»: va en la consulta, no en la ruta. */
export function enlaceDisenoCodigo(codigo: string, vista?: VistaDiseno) {
  const query = new URLSearchParams({ codigo })
  if (vista && vista !== 'planos') query.set('vista', vista)
  return `/diseno/codigo?${query}`
}

/**
 * Las mismas secciones para quien sigue el código sin cambiar nada
 * (Supervisión general y Almacén, `codigos_internos.seguimiento`; migración
 * 20261016110000), con las etapas primero: es lo que más se mira.
 */
export const VISTAS_SEGUIMIENTO = [
  { valor: 'etapas', etiqueta: 'Etapas' },
  { valor: 'materiales', etiqueta: 'Materiales' },
  { valor: 'planos', etiqueta: 'Planos' },
] as const satisfies readonly { valor: VistaDiseno; etiqueta: string }[]

export function vistaSeguimientoValida(valor: unknown): VistaDiseno {
  return VISTAS_SEGUIMIENTO.some((v) => v.valor === valor) ? (valor as VistaDiseno) : 'etapas'
}

export function enlaceSeguimientoCodigo(codigo: string, vista?: VistaDiseno) {
  const query = new URLSearchParams({ codigo })
  if (vista && vista !== 'etapas') query.set('vista', vista)
  return `/seguimiento/codigo?${query}`
}

/** Días de una fecha a otra, las dos `YYYY-MM-DD`: negativo si la segunda es antes. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000)
}

type Def = { etiqueta: string; tono: Tono }

export type EtapaConFechas = {
  inicio_real: string | null
  fin_real: string | null
  fin_plan: string | null
}

/** En qué va una etapa: por empezar, en proceso o terminada. */
export function estadoEtapa(e: EtapaConFechas): Def & { valor: 'PENDIENTE' | 'EN_PROCESO' | 'TERMINADA' } {
  if (e.fin_real) return { valor: 'TERMINADA', etiqueta: 'Terminada', tono: 'exito' }
  if (e.inicio_real) return { valor: 'EN_PROCESO', etiqueta: 'En proceso', tono: 'info' }
  return { valor: 'PENDIENTE', etiqueta: 'Por empezar', tono: 'neutro' }
}

/**
 * Cuántos días antes de la fecha comprometida se avisa que vence, si la
 * pantalla no trae el límite de la base. Desde la migración 20261125100000 son
 * días hábiles y los cuenta la base (`limite_por_vencer`): quien pinta el
 * semáforo le pasa ese `limite` a `plazoEtapa` para decir lo mismo que el
 * tablero de RR. HH. y que los avisos.
 */
export const DIAS_POR_VENCER = 3

/**
 * El semáforo de una etapa contra su fecha comprometida, como la hoja «Control
 * de plazos»: terminada a tiempo o con atraso; si no terminó, vencida, por
 * vencer, a tiempo o sin fecha. `limite` es el último día que todavía es «por
 * vencer» (hoy más tres días hábiles, de la base); sin él, tres días corridos.
 * Los días que faltan van de calendario y se dice: los plazos del código, al
 * lado, cuentan días hábiles, y «25» y «21» para la misma fecha se leían como
 * un error.
 */
export function plazoEtapa(e: EtapaConFechas, hoy: string, limite?: string | null): Def {
  if (e.fin_real) {
    const atraso = e.fin_plan ? diasEntre(e.fin_plan, e.fin_real) : 0
    return atraso > 0
      ? { etiqueta: `Terminó ${atraso} ${atraso === 1 ? 'día' : 'días'} tarde`, tono: 'aviso' }
      : { etiqueta: 'A tiempo', tono: 'exito' }
  }
  if (!e.fin_plan) return { etiqueta: 'Sin fecha comprometida', tono: 'neutro' }
  const faltan = diasEntre(hoy, e.fin_plan)
  if (faltan < 0) return { etiqueta: `Vencida hace ${-faltan} ${faltan === -1 ? 'día' : 'días'} de calendario`, tono: 'peligro' }
  if (faltan === 0) return { etiqueta: 'Vence hoy', tono: 'aviso' }
  if (limite ? e.fin_plan <= limite : faltan <= DIAS_POR_VENCER) return { etiqueta: `Vence en ${faltan} ${faltan === 1 ? 'día' : 'días'} de calendario`, tono: 'aviso' }
  return { etiqueta: `Vence el ${fecha(e.fin_plan)}`, tono: 'info' }
}

/** Lo comprado o salido contra lo que puso Diseño, en una palabra. */
export function comparacionMaterial(m: { disenado: number | null; comprado: number; salido: number; pedido: number; unidad: string | null } & ConReemplazos): Def {
  const reemplaza = m.en_lugar_de.length > 0
  // Fuera de la lista: «Reemplazo» solo si todo lo comprado va en lugar de otro.
  if (m.disenado === null) return reemplaza && compradoParaSi(m) === 0 ? { etiqueta: 'Reemplazo', tono: 'info' } : { etiqueta: 'Fuera de la lista', tono: 'aviso' }
  // Está en la lista y además va en lugar de otro: lo que va por el otro no es
  // exceso de este, y lo suyo puede no estar comprado todavía, o estarlo en otro.
  if (pasaLoDisenado(m)) return { etiqueta: 'Pasa lo diseñado', tono: 'aviso' }
  if (nadaParaSi(m)) {
    if (m.reemplazado_por.length > 0) return { etiqueta: 'Con reemplazo', tono: 'info' }
    if (reemplaza) return { etiqueta: 'Solo reemplazo', tono: 'info' }
    const pedido = pedidoSinComprar(m)
    if (pedido === 0) return { etiqueta: 'Sin pedir', tono: 'neutro' }
    return { etiqueta: pedido < m.disenado ? 'Pedido en parte' : 'Pedido', tono: 'info' }
  }
  if (reemplaza) return { etiqueta: 'También reemplaza', tono: 'info' }
  if (m.salido >= m.disenado) return { etiqueta: 'Completo', tono: 'exito' }
  return { etiqueta: 'En camino', tono: 'info' }
}

const entreComillas = (nombres: readonly string[]) => enumerar(nombres.map((n) => `«${n}»`))

/**
 * «En su lugar: 2 UND de «X».» debajo del material que puso Diseño. Con la
 * cantidad, porque el reemplazo puede no alcanzar para todo lo diseñado; y sin
 * decir «se compró», porque la OC puede estar esperando a Gerencia.
 */
export const textoDelReemplazo = ({ reemplazado_por }: ConReemplazos): string | null =>
  reemplazado_por.length === 0
    ? null
    : `En su lugar: ${enumerar(reemplazado_por.map((r) => `${cantidad(r.cantidad)}${r.unidad ? ` ${r.unidad}` : ''} de «${r.material}»`))}.`

/** «En requerimiento: 4 UND.» debajo del material que un área ya pidió y todavía no se compra ni sale del almacén. */
export function textoDeLoPedido(m: { disenado: number | null; pedido: number; unidad: string | null }): string | null {
  const pedido = pedidoSinComprar(m)
  // La cantidad no se separa de su unidad: en el teléfono «UND.» caía sola en otro renglón.
  return pedido === 0 ? null : `En requerimiento: ${cantidad(pedido)}${m.unidad ? `\u00a0${m.unidad}` : ''}.`
}

/** Lo que quiere decir cada «Cómo va», para la «i» de las dos pantallas que muestran la tabla (`AyudaDeComoVa`). */
export const COMO_VA: readonly (readonly [estado: string, quiereDecir: string])[] = [
  ['Sin pedir', 'ningún requerimiento lo trae. Si un área lo escribió a mano, está en «Lo que pidieron las áreas».'],
  ['Pedido, o Pedido en parte', 'va en un requerimiento y todavía no se compra ni sale del almacén.'],
  ['En camino', 'ya se compró o salió algo, pero no salió todo.'],
  ['Completo', 'ya salió del almacén todo lo que puso Diseño.'],
  ['Pasa lo diseñado', 'con lo que sigue en requerimiento, es más de lo que puso Diseño.'],
  ['Fuera de la lista', 'se compró o salió, y Diseño no lo puso.'],
  ['Con reemplazo', 'Logística compró otra marca u otra medida, y debajo dice cuánto.'],
  ['Reemplazo', 'el que va en su lugar. Si también está en la lista de Diseño, «Solo reemplazo» es que lo suyo todavía no se compra, y «También reemplaza», que una parte va por el otro.'],
]

/**
 * «En lugar de «A».» debajo del reemplazo; con cuánto, si no todo lo comprado va
 * por eso. Si Diseño también lo puso en su lista, dice que lo suyo falta: con
 * «diseñado 4, comprado 10» parecía cubierto.
 */
export function textoEnLugarDe(m: { disenado: number | null; comprado: number; salido: number; unidad: string | null } & ConReemplazos): string | null {
  if (m.en_lugar_de.length === 0) return null
  const otros = entreComillas(m.en_lugar_de)
  if (soloVaPorOtro(m)) return `En lugar de ${otros}. Lo que Diseño puso de este todavía no se compra.`
  return compradoParaSi(m) === 0 ? `En lugar de ${otros}.` : `${cantidad(m.cantidad_en_lugar_de)}${m.unidad ? ` ${m.unidad}` : ''} van en lugar de ${otros}.`
}

/**
 * Si la unidad ya salió del trabajo de Diseño: su OT terminó. La que está en
 * borrador o no tiene OT sigue en curso: a veces los planos van primero.
 */
export const otYaTermino = (ot: { estado: string } | null) => ot !== null && ['TERMINADA', 'ENTREGADA', 'FACTURADA'].includes(ot.estado)
