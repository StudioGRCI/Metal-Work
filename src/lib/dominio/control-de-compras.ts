/** «Producto local o enviado», la columna del CONTROL DE FACTURAS. */
export const LLEGADAS = ['LOCAL', 'ENVIADO'] as const
export type Llegada = (typeof LLEGADAS)[number]

/** Las opciones del campo «Producto local o enviado». */
export const LLEGADA: Record<Llegada, string> = {
  LOCAL: 'Local',
  ENVIADO: 'Enviado por agencia',
}

/** En la fila, donde nada dice de qué se habla. */
export const LLEGADA_EN_LA_FILA: Record<Llegada, string> = {
  LOCAL: 'Producto local',
  ENVIADO: 'Enviado por agencia',
}

export const esLlegada = (v: unknown): v is Llegada => LLEGADAS.includes(v as Llegada)

/**
 * Los comprobantes escritos en un solo campo, uno por uno. En el Excel iban
 * juntos en la misma celda, con « / » o con espacios, y así se siguen pegando:
 * «F001-12 / F001-13», «F002-1  F002-2». El espacio separa solo si lo que sigue
 * es otra serie: «F001 - 123» es un número, no dos. Los nombra y los rechaza la
 * base (`anotar_documentos_recibidos`), no esto.
 */
export function separarComprobantes(escrito: string): string[] {
  return escrito
    .split(/[/,;\n]+|\s+(?=[a-z0-9]{4}\s*-)/i)
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/** Como nombra la base el comprobante que no pudo leer: sin espacios y en mayúsculas. */
const comoLoNombraLaBase = (escrito: string) => escrito.replace(/\s+/g, '').toUpperCase().slice(0, 40)

/** «CAJA CHICA» en el lugar del número, como en el Excel: aquí es una casilla. */
export const diceCajaChica = (escrito: string) => /caja\s*chica/i.test(escrito)

/**
 * En cuál de los campos se escribió lo que se rechazó, para decirlo ahí: el
 * comprobante que la base nombra («Revisa «FACTURA12»: …»), el que dice «caja
 * chica» o, si son demasiados, el que trae más. Si no se sabe, el último escrito.
 */
export function campoDelComprobante(rechazo: string, escritos: string[]): number {
  const nombrado = /^Revisa «(.+?)»:/.exec(rechazo)?.[1]
  const suyo = nombrado
    ? escritos.findIndex((e) => separarComprobantes(e).some((c) => comoLoNombraLaBase(c) === nombrado))
    : escritos.findIndex(diceCajaChica)
  if (suyo !== -1) return suyo
  const cuantos = escritos.map((e) => separarComprobantes(e).length)
  const mas = Math.max(0, ...cuantos)
  return mas === 0 ? -1 : cuantos.lastIndexOf(mas)
}

/** El mismo comprobante aunque uno lleve ceros, espacios o minúsculas, como lo guarda la base. */
const claveDe = (escrito: string) => escrito.replace(/\s+/g, '').toUpperCase().replace(/^([A-Z0-9]{4}-)0+(?=\d)/, '$1')
const clavesDe = (escritos: string[]) => new Set(escritos.flatMap(separarComprobantes).map(claveDe))
/** Cuántos comprobantes distintos se escribieron: la base guarda una vez el repetido. */
export const cuantosDistintos = (escritos: string[]) => clavesDe(escritos).size
/**
 * Un texto con sus comprobantes sin los ceros de adelante, para buscarlos: el
 * papel dice «E001-00000321» y la base lo guarda «E001-321».
 */
export const sinCerosDeSerie = (texto: string) => texto.replace(/\b([a-z0-9]{4}\s*-\s*)0+(?=\d)/gi, '$1')
/** Un texto como lo guarda la base: sin espacios de más. */
const enLimpio = (texto: string) => texto.replace(/\s+/g, ' ').trim()

/** Lo que se anota de una compra, como está en la ventana. */
export type LoAnotado = {
  facturas: string[]
  sinComprobante: boolean
  guia: string
  llegada: Llegada | ''
  observacion: string
}

/**
 * Dos personas anotaron la misma compra a la vez. `base` es lo que la ventana
 * mostraba al abrirse, `ahora` lo que guardó la otra y `escrito` lo que hay en
 * los campos: queda lo que cada una cambió. Con varias facturas por orden las
 * dos suelen ser ciertas, y guardar lo escrito a secas borraba la de la otra.
 * Donde las dos tocaron lo mismo manda lo escrito (`loQueSeQuita` lo dice).
 */
export function juntarConLoDeAhora(base: LoAnotado, ahora: LoAnotado, escrito: LoAnotado): LoAnotado {
  const deBase = clavesDe(base.facturas)
  const deAhora = clavesDe(ahora.facturas)
  const mias = clavesDe(escrito.facturas)
  const facturas = [
    ...escrito.facturas.flatMap((campo) => {
      const suyos = separarComprobantes(campo)
      // La que ya estaba y la otra persona quitó, se va; lo demás queda como se escribió.
      const quedan = suyos.filter((c) => !deBase.has(claveDe(c)) || deAhora.has(claveDe(c)))
      return quedan.length === suyos.length ? (suyos.length > 0 ? [campo] : []) : quedan
    }),
    // La que sumó la otra persona, si no la escribí yo también ni la quité yo.
    ...ahora.facturas.filter((c) => !mias.has(claveDe(c)) && !deBase.has(claveDe(c))),
  ]
  // La que quedó escrita debajo de la casilla marcada no cuenta: esa no se guarda.
  const escribiUna = !escrito.sinComprobante && [...mias].some((c) => !deBase.has(c))
  const deQuien = <T,>(mio: T, antes: T, suyo: T, igual: (a: T, b: T) => boolean) => (igual(mio, antes) ? suyo : mio)
  const mismoTexto = (a: string, b: string) => enLimpio(a).toUpperCase() === enLimpio(b).toUpperCase()
  return {
    facturas,
    sinComprobante: !escribiUna && deQuien(escrito.sinComprobante, base.sinComprobante, ahora.sinComprobante, Object.is),
    guia: deQuien(escrito.guia, base.guia, ahora.guia, mismoTexto),
    llegada: deQuien(escrito.llegada, base.llegada, ahora.llegada, Object.is),
    observacion: deQuien(escrito.observacion, base.observacion, ahora.observacion, (a, b) => enLimpio(a) === enLimpio(b)),
  }
}

/** Lo que dice la fila es lo que mandó esta ventana: el envío entró aunque su respuesta no llegara. */
export const esLoMismo = (fila: LoAnotado, enviado: LoAnotado) =>
  loQueSeQuita(fila, enviado).length === 0 &&
  loQueSeQuita({ ...enviado, facturas: enviado.facturas.flatMap(separarComprobantes) }, fila).length === 0

/** Lo que está anotado y se pierde si se guarda lo escrito, para decirlo antes. */
export function loQueSeQuita(ahora: LoAnotado, escrito: LoAnotado): string[] {
  const mias = escrito.sinComprobante ? new Set<string>() : clavesDe(escrito.facturas)
  const facturas = ahora.facturas.filter((c) => !mias.has(claveDe(c)))
  const seQuitan: string[] = []
  if (facturas.length > 0) seQuitan.push(`${facturas.length > 1 ? 'las facturas' : 'la factura'} ${facturas.join(' / ')}`)
  if (ahora.sinComprobante && !escrito.sinComprobante) seQuitan.push('la marca de caja chica')
  if (ahora.guia && enLimpio(ahora.guia).toUpperCase() !== enLimpio(escrito.guia).toUpperCase()) seQuitan.push(`la guía ${ahora.guia}`)
  if (ahora.llegada && ahora.llegada !== escrito.llegada) seQuitan.push(`«${LLEGADA_EN_LA_FILA[ahora.llegada]}»`)
  if (ahora.observacion && enLimpio(ahora.observacion) !== enLimpio(escrito.observacion)) seQuitan.push(`la nota «${ahora.observacion}»`)
  return seQuitan
}
