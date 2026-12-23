/**
 * Lo que Diseño puso en las etapas de una OT y no se guardó, porque cambiaron
 * mientras las editaba (migración 20270111200000). Queda anotado encima de la
 * lista para repetirlo sobre las de ahora. Puro, sin React ni consultas: lo usan
 * la pantalla y la acción de servidor.
 */

/**
 * El rechazo de `guardar_etapas_libres` cuando las etapas ya no están como las
 * tenía a la vista quien guarda: la primera línea lo dice y las demás son los
 * cambios, uno por renglón. También el de la etapa quitada que empezó
 * entretanto: ya no se puede devolver al formulario. `null` si es otra cosa.
 */
export function lasEtapasCambiaron(mensaje: string | null | undefined): { que: string; cambios: string[] } | null {
  if (!mensaje || !/cambiaron mientras las editabas|ya tiene avance o trabajo vinculado/.test(mensaje)) return null
  const [que, ...cambios] = mensaje.split('\n').map((linea) => linea.trim()).filter(Boolean)
  return { que, cambios }
}

/**
 * Cuántas diferencias de las etapas mismas (nombre, área, porcentaje, orden, una de
 * más o de menos) dice el rechazo. 0 si están igual y lo que frena es la etapa que se
 * quita: la programó Administración o ya empezó. La base mira eso al final, solo
 * cuando lo demás coincide. `undefined` si el mensaje es otra cosa.
 */
export function cuantoCambiaron(mensaje: string | null | undefined): number | undefined {
  return lasEtapasCambiaron(mensaje)?.cambios.filter((c) => !/^Administración programó las fechas de /.test(c)).length
}

export type EtapaEscrita = { id: string; nombre: string; area: string; peso: number }

/** Un cambio que la persona pidió en el formulario. */
export type CambioPedido =
  | { tipo: 'agregar'; nombre: string; area: string; peso: number }
  | { tipo: 'cambiar'; id: string; era: string; nombre?: string; area?: string; peso?: number }
  | { tipo: 'quitar'; id: string; nombre: string }
  | { tipo: 'orden' }

/** La nota. `que` va vacío cuando ya se guardó una parte: solo queda lo que falta. */
export type EtapasSinGuardar = { que: string | null; cambios: string[]; pedidos: CambioPedido[] }

/** Los cambios del formulario contra las etapas de las que partió. */
export function loQueHabiasPuesto(antes: EtapaEscrita[], escrito: EtapaEscrita[]): CambioPedido[] {
  const eran = new Map(antes.map((e) => [e.id, e]))
  const quedan = new Set(escrito.map((e) => e.id))
  const pedidos: CambioPedido[] = []
  for (const e of escrito) {
    const nombre = e.nombre.trim()
    const era = eran.get(e.id)
    if (!era) {
      pedidos.push({ tipo: 'agregar', nombre, area: e.area, peso: e.peso })
      continue
    }
    const cambio: CambioPedido = {
      tipo: 'cambiar',
      id: e.id,
      era: era.nombre.trim(),
      ...(nombre !== era.nombre.trim() && { nombre }),
      ...(e.area !== era.area && { area: e.area }),
      ...(e.peso !== era.peso && { peso: e.peso }),
    }
    if (pideAlgo(cambio)) pedidos.push(cambio)
  }
  for (const era of antes) if (!quedan.has(era.id)) pedidos.push({ tipo: 'quitar', id: era.id, nombre: era.nombre.trim() })
  const orden = (lista: EtapaEscrita[], estan: (id: string) => boolean) => lista.filter((e) => estan(e.id)).map((e) => e.id).join()
  if (orden(antes, (id) => quedan.has(id)) !== orden(escrito, (id) => eran.has(id))) pedidos.push({ tipo: 'orden' })
  return pedidos
}

const pideAlgo = (c: Extract<CambioPedido, { tipo: 'cambiar' }>) => c.nombre !== undefined || c.area !== undefined || c.peso !== undefined
const comoSeCompara = (nombre: string) => nombre.trim().toLocaleLowerCase('es')

/**
 * De lo pedido, lo que `etapas` todavía no tiene: la etapa que falta agregar, la
 * que sigue sin quitarse, el dato que no quedó como se pidió. El orden se da por
 * visto. La etapa que ya no está no se puede cambiar: su cambio se va.
 */
export function loQueFalta(pedidos: CambioPedido[], etapas: EtapaEscrita[]): CambioPedido[] {
  const nombres = new Set(etapas.map((e) => comoSeCompara(e.nombre)))
  const porId = new Map(etapas.map((e) => [e.id, e]))
  return pedidos.flatMap((p): CambioPedido[] => {
    if (p.tipo === 'orden') return []
    if (p.tipo === 'agregar') return nombres.has(comoSeCompara(p.nombre)) ? [] : [p]
    const etapa = porId.get(p.id)
    if (!etapa) return []
    if (p.tipo === 'quitar') return [p]
    const falta: CambioPedido = { tipo: 'cambiar', id: p.id, era: etapa.nombre.trim() }
    if (p.nombre !== undefined && p.nombre !== etapa.nombre.trim()) falta.nombre = p.nombre
    if (p.area !== undefined && p.area !== etapa.area) falta.area = p.area
    if (p.peso !== undefined && p.peso !== etapa.peso) falta.peso = p.peso
    return pideAlgo(falta) ? [falta] : []
  })
}

/**
 * La nota tras otro rechazo: lo de antes que en este intento tampoco se puso
 * sigue anotado, junto con lo nuevo. Si las dos veces se pidió otra cosa para el
 * mismo dato, vale la última.
 */
export function sumarALaNota(
  anterior: EtapasSinGuardar | null,
  rechazo: { que: string; cambios: string[] },
  pedidos: CambioPedido[],
  escrito: EtapaEscrita[],
): EtapasSinGuardar {
  const nuevos = new Map(pedidos.flatMap((p) => (p.tipo === 'cambiar' ? [[p.id, p] as const] : [])))
  const deAntes = loQueFalta(anterior?.pedidos ?? [], escrito).flatMap((p): CambioPedido[] => {
    const nuevo = p.tipo === 'cambiar' ? nuevos.get(p.id) : undefined
    if (p.tipo !== 'cambiar' || !nuevo) return [p]
    const resto: CambioPedido = { tipo: 'cambiar', id: p.id, era: nuevo.era }
    if (p.nombre !== undefined && nuevo.nombre === undefined) resto.nombre = p.nombre
    if (p.area !== undefined && nuevo.area === undefined) resto.area = p.area
    if (p.peso !== undefined && nuevo.peso === undefined) resto.peso = p.peso
    return pideAlgo(resto) ? [resto] : []
  })
  return { ...rechazo, pedidos: [...deAntes, ...pedidos] }
}

/** La nota después de guardar: solo lo que lo guardado no tiene, o ninguna. */
export function trasGuardar(nota: EtapasSinGuardar | null, guardadas: EtapaEscrita[]): EtapasSinGuardar | null {
  const pedidos = loQueFalta(nota?.pedidos ?? [], guardadas)
  return pedidos.length > 0 ? { que: null, cambios: [], pedidos } : null
}

/** Un cambio pedido, como se lee en la nota. */
export function textoDelPedido(p: CambioPedido, areaPorId: (id: string) => string): string {
  switch (p.tipo) {
    case 'agregar':
      return `Agregabas ${[`«${p.nombre}»`, areaPorId(p.area), p.peso ? `${p.peso} %` : ''].filter(Boolean).join(', ')}.`
    case 'quitar':
      return `Quitabas «${p.nombre}».`
    case 'orden':
      return 'Cambiabas el orden.'
    case 'cambiar':
      return `En «${p.era}» ponías ${[
        p.nombre !== undefined ? `nombre «${p.nombre}»` : '',
        p.area !== undefined ? `área ${areaPorId(p.area) || 'sin elegir'}` : '',
        p.peso !== undefined ? `peso ${p.peso} %` : '',
      ].filter(Boolean).join(', ')}.`
  }
}

/**
 * La nota guardada en la pestaña. `null` si no hay, no se lee o tiene otra forma
 * (la dejó una versión anterior del sistema).
 */
export function leerSinGuardar(texto: string | null): EtapasSinGuardar | null {
  if (!texto) return null
  try {
    const nota = JSON.parse(texto) as EtapasSinGuardar
    const esTexto = (v: unknown) => typeof v === 'string'
    const deOtraForma =
      !(nota.que === null || esTexto(nota.que)) || !nota.cambios.every(esTexto) ||
      !nota.pedidos.every((p) => p.tipo === 'orden' || (p.tipo === 'cambiar' ? esTexto(p.era) : (p.tipo === 'agregar' || p.tipo === 'quitar') && esTexto(p.nombre)))
    return deOtraForma ? null : nota
  } catch {
    return null
  }
}
