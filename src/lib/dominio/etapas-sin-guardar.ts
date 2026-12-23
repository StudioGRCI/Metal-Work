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

/**
 * Un cambio que la persona pidió en el formulario. `orden`: las etapas que ya
 * estaban, como las puso. `lugar`: la que agregaba y no quedó al final, donde se
 * agregan siempre, con la que ya estaba y le sigue. Van aparte: poner una nueva
 * en medio no cambia el orden de las demás.
 */
export type CambioPedido =
  | { tipo: 'agregar'; id: string; nombre: string; area: string; peso: number }
  | { tipo: 'cambiar'; id: string; era: string; nombre?: string; area?: string; peso?: number }
  | { tipo: 'quitar'; id: string; nombre: string }
  | { tipo: 'orden'; ids: string[]; nombres: string[] }
  | { tipo: 'lugar'; id: string; nombre: string; antesDe: string; suNombre: string }

type Cambiar = Extract<CambioPedido, { tipo: 'cambiar' }>

/** La nota. `que` va vacío cuando ya se guardó una parte: solo queda lo que falta. */
export type EtapasSinGuardar = { que: string | null; cambios: string[]; pedidos: CambioPedido[] }

const pideAlgo = (c: Cambiar) => c.nombre !== undefined || c.area !== undefined || c.peso !== undefined
const comoSeCompara = (nombre: string) => nombre.trim().toLocaleLowerCase('es')

/** Los cambios del formulario contra las etapas de las que partió. */
export function loQueHabiasPuesto(antes: EtapaEscrita[], escrito: EtapaEscrita[]): CambioPedido[] {
  const eran = new Map(antes.map((e) => [e.id, e]))
  const quedan = new Set(escrito.map((e) => e.id))
  const pedidos: CambioPedido[] = []
  for (const e of escrito) {
    const nombre = e.nombre.trim()
    const era = eran.get(e.id)
    if (!era) {
      pedidos.push({ tipo: 'agregar', id: e.id, nombre, area: e.area, peso: e.peso })
      continue
    }
    const cambio: Cambiar = {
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
  const siguen = escrito.filter((e) => eran.has(e.id))
  if (siguen.some((e, i) => e.id !== antes.filter((era) => quedan.has(era.id))[i].id)) {
    pedidos.push({ tipo: 'orden', ids: siguen.map((e) => e.id), nombres: siguen.map((e) => e.nombre.trim()) })
  }
  escrito.forEach((e, i) => {
    const leSigue = eran.has(e.id) ? undefined : escrito.slice(i + 1).find((s) => eran.has(s.id))
    if (leSigue) pedidos.push({ tipo: 'lugar', id: e.id, nombre: e.nombre.trim(), antesDe: leSigue.id, suNombre: leSigue.nombre.trim() })
  })
  return pedidos
}

/**
 * De lo pedido, lo que `etapas` todavía no tiene: la etapa que falta agregar, la
 * que sigue sin quitarse, el dato o el orden que no quedó como se pidió. Si la
 * que se agregaba ya está (entró sin que llegara la respuesta, u otra persona
 * puso una con ese nombre), falta solo lo distinto. El cambio de una etapa que
 * ya no está se queda: es lo que se había escrito.
 */
export function loQueFalta(pedidos: CambioPedido[], etapas: EtapaEscrita[]): CambioPedido[] {
  const porId = new Map(etapas.map((e) => [e.id, e]))
  const porNombre = new Map(etapas.map((e) => [comoSeCompara(e.nombre), e]))
  const laAgregada = (id: string, nombre: string) => porId.get(id) ?? porNombre.get(comoSeCompara(nombre))
  return pedidos.flatMap((p): CambioPedido[] => {
    if (p.tipo === 'orden') {
      return etapas.filter((e) => p.ids.includes(e.id)).map((e) => e.id).join() === p.ids.filter((id) => porId.has(id)).join() ? [] : [p]
    }
    if (p.tipo === 'lugar') {
      // Sigue faltando mientras falte ella; sin la que le seguía, ya no hay dónde.
      const leSigue = porId.get(p.antesDe)
      const nueva = laAgregada(p.id, p.nombre)
      return !leSigue || (nueva && etapas.indexOf(nueva) < etapas.indexOf(leSigue)) ? [] : [p]
    }
    if (p.tipo === 'quitar') return porId.has(p.id) ? [p] : []
    const etapa = p.tipo === 'agregar' ? laAgregada(p.id, p.nombre) : porId.get(p.id)
    if (!etapa) return [p]
    const falta: Cambiar = { tipo: 'cambiar', id: etapa.id, era: etapa.nombre.trim() }
    if (p.nombre !== undefined && p.nombre !== falta.era && (p.id === etapa.id)) falta.nombre = p.nombre
    if (p.area !== undefined && p.area !== etapa.area) falta.area = p.area
    if (p.peso !== undefined && p.peso !== etapa.peso) falta.peso = p.peso
    return pideAlgo(falta) ? [falta] : []
  })
}

/** De lo que faltaba, lo que `hechos` no volvió a tocar: si la persona puso después otra cosa, vale esa. */
function loNoTocado(faltaba: CambioPedido[], hechos: CambioPedido[]): CambioPedido[] {
  return faltaba.flatMap((p): CambioPedido[] => {
    if (p.tipo === 'orden') return hechos.some((h) => h.tipo === 'orden') ? [] : [p]
    if (p.tipo === 'lugar') return hechos.some((h) => h.tipo === 'lugar' && (h.id === p.id || comoSeCompara(h.nombre) === comoSeCompara(p.nombre))) ? [] : [p]
    if (p.tipo !== 'cambiar') return [p]
    const hecho = hechos.find((h) => (h.tipo === 'agregar' || h.tipo === 'cambiar') && h.id === p.id)
    if (!hecho) return [p]
    if (hecho.tipo !== 'cambiar') return []
    const resto: Cambiar = { tipo: 'cambiar', id: p.id, era: p.era }
    if (p.nombre !== undefined && hecho.nombre === undefined) resto.nombre = p.nombre
    if (p.area !== undefined && hecho.area === undefined) resto.area = p.area
    if (p.peso !== undefined && hecho.peso === undefined) resto.peso = p.peso
    return pideAlgo(resto) ? [resto] : []
  })
}

/** Sin el cambio de una etapa que ya no está: no se puede repetir. */
const queSePuedeRepetir = (pedidos: CambioPedido[], etapas: EtapaEscrita[]) =>
  pedidos.filter((p) => p.tipo !== 'cambiar' || etapas.some((e) => e.id === p.id))

/**
 * La nota tras un rechazo: lo que se había escrito y, si ya había una, lo de antes
 * que en este intento tampoco se puso. `partida`: las etapas al abrir el
 * formulario, haya entrado o no un envío sin respuesta: contra ese envío, si no
 * entró, lo escrito no salía como cambio y se perdía. Lo que sí entró lo descuenta
 * `notaDeAhora` al pintarla.
 */
export function sumarALaNota(
  anterior: EtapasSinGuardar | null,
  rechazo: { que: string; cambios: string[] },
  partida: EtapaEscrita[],
  escrito: EtapaEscrita[],
): EtapasSinGuardar {
  const pedidos = loQueHabiasPuesto(partida, escrito)
  const deAntes = queSePuedeRepetir(loNoTocado(loQueFalta(anterior?.pedidos ?? [], escrito), pedidos), escrito)
  return { ...rechazo, pedidos: [...deAntes, ...pedidos] }
}

/** La nota después de guardar: solo lo que lo guardado no tiene ni se cambió de idea, o ninguna. */
export function trasGuardar(nota: EtapasSinGuardar | null, partida: EtapaEscrita[], guardadas: EtapaEscrita[]): EtapasSinGuardar | null {
  const pedidos = queSePuedeRepetir(loNoTocado(loQueFalta(nota?.pedidos ?? [], guardadas), loQueHabiasPuesto(partida, guardadas)), guardadas)
  return pedidos.length > 0 ? { que: null, cambios: [], pedidos } : null
}

/**
 * La nota contra las etapas de ahora: lo que ya está en la lista no se dice que
 * falta (entró sin que llegara la respuesta, se hizo desde otra pestaña, lo puso
 * otra persona). `null` si no queda nada que repetir.
 */
export function notaDeAhora(nota: EtapasSinGuardar | null, etapas: EtapaEscrita[]): EtapasSinGuardar | null {
  if (!nota) return null
  const pedidos = loQueFalta(nota.pedidos, etapas)
  return pedidos.length > 0 ? { ...nota, pedidos } : null
}

/** Sin partirse entre la cifra y el signo: en el teléfono el «%» quedaba solo en otro renglón. */
const enPorcentaje = (peso: number) => `${peso}\u00a0%`

/** Un cambio pedido, como se lee en la nota. */
export function textoDelPedido(p: CambioPedido, areaPorId: (id: string) => string): string {
  switch (p.tipo) {
    case 'agregar':
      return `Agregabas ${[`«${p.nombre}»`, areaPorId(p.area), p.peso ? enPorcentaje(p.peso) : ''].filter(Boolean).join(', ')}.`
    case 'quitar':
      return `Quitabas «${p.nombre}».`
    case 'orden':
      return `Cambiabas el orden: ${p.nombres.map((n) => `«${n}»`).join(', ')}.`
    case 'lugar':
      return `Ponías «${p.nombre}» antes de «${p.suNombre}».`
    case 'cambiar':
      return `En «${p.era}» ponías ${[
        p.nombre !== undefined ? `nombre «${p.nombre}»` : '',
        p.area !== undefined ? `área ${areaPorId(p.area) || 'sin elegir'}` : '',
        p.peso !== undefined ? `peso ${enPorcentaje(p.peso)}` : '',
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
    const seLee = (p: CambioPedido) =>
      p.tipo === 'orden' ? p.ids.every(esTexto) && p.nombres.every(esTexto)
      : p.tipo === 'lugar' ? [p.id, p.nombre, p.antesDe, p.suNombre].every(esTexto)
      : esTexto(p.id) && (p.tipo === 'cambiar' ? esTexto(p.era) : (p.tipo === 'agregar' || p.tipo === 'quitar') && esTexto(p.nombre))
    const deOtraForma = !(nota.que === null || esTexto(nota.que)) || !nota.cambios.every(esTexto) || !nota.pedidos.every(seLee)
    return deOtraForma ? null : nota
  } catch {
    return null
  }
}
