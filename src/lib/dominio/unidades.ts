/**
 * Cómo se llama una unidad cuando todavía no tiene placa.
 *
 * La empresa fabrica carrocerías sobre chasis que muchas veces no están
 * matriculados: la placa llega meses después, con la tarjeta de propiedad, que
 * es un trámite del final del trabajo. Hasta entonces la unidad existe igual —se
 * cotiza, se le abre orden, se le compra material— y hay que poder nombrarla.
 *
 * El orden no es caprichoso, es el de lo que identifica de verdad:
 *
 *   1. La placa, cuando la tiene: es como la llama todo el mundo.
 *   2. El código interno de fabricación, que es como la llama el taller
 *      mientras se construye.
 *   3. El FMI histórico, para las unidades registradas antes del cambio.
 *   4. El número de chasis, que es lo único que trae un camión recién comprado.
 *   5. La marca y el modelo, que al menos dicen qué camión es.
 *
 * Una sola función para las veinticinco pantallas que la muestran: si cada una
 * resolviera lo suyo, la misma unidad se llamaría distinto en el tablero y en la
 * orden, y nadie sabría que son la misma.
 */
export type UnidadNombrable = {
  placa?: string | null
  numero_fmi?: string | null
  codigo_interno?: string | null
  numero_chasis?: string | null
  marca?: string | null
  modelo?: string | null
}

function limpio(valor?: string | null) {
  const t = valor?.trim()
  return t ? t : null
}

/**
 * La placa como la dice la gente: «V2G-841». El ingreso a la planta la guarda
 * pegada («V2G841») y la OT, los planos y el seguimiento la escriben con guion.
 * Solo a las de seis con la forma de hoy —una letra, dos letras o números y tres
 * números—; una con guion, de moto o de prueba queda como está.
 */
export function placaConGuion(placa: string): string {
  const t = placa.trim()
  return /^[A-Z][A-Z0-9]{2}\d{3}$/i.test(t) ? `${t.slice(0, 3)}-${t.slice(3)}` : t
}

/** El nombre de la unidad para una lista o un renglón. */
export function nombreDeUnidad(unidad: UnidadNombrable | null | undefined): string {
  if (!unidad) return 'Sin unidad asignada'

  const placa = limpio(unidad.placa)
  if (placa) return placa

  const codigo = limpio(unidad.codigo_interno)
  if (codigo) return codigo

  const fmi = limpio(unidad.numero_fmi)
  if (fmi) return fmi

  const chasis = limpio(unidad.numero_chasis)
  if (chasis) return `Chasis ${chasis}`

  const marca = [limpio(unidad.marca), limpio(unidad.modelo)].filter(Boolean).join(' ')
  if (marca) return `${marca}, sin placa`

  return 'Unidad sin placa'
}

/**
 * El nombre de un trabajo sin orden: la placa si es una unidad, y si no, qué
 * es. La base garantiza que al menos uno de los dos existe.
 */
export function nombreDeFlota(unidad: { placa?: string | null; descripcion?: string | null }): string {
  return limpio(unidad.placa) ?? limpio(unidad.descripcion) ?? 'Trabajo sin nombre'
}

/**
 * Como `nombreDeUnidad`, pero la unidad que no tiene placa ni código a la vista
 * —o que el puesto no ve— toma el código del que sale su avance: el colaborador
 * de Diseño no ve la unidad y leía «Unidad sin placa» o «Sin unidad asignada»
 * (DKS, 15/10/2026: todo se ve por código).
 */
export function nombreDeUnidadOCodigo(unidad: UnidadNombrable | null | undefined, codigo: string | null | undefined): string {
  const nombre = nombreDeUnidad(unidad)
  return (!unidad || nombre === 'Unidad sin placa') && codigo ? codigo : nombre
}

/**
 * `true` cuando lo que se está mostrando NO es la placa. Sirve para que la
 * pantalla lo diga en vez de dejar creer que ese texto es una matrícula: quien
 * lee «Chasis 9BM…» tiene que saber que esa unidad todavía no está matriculada.
 */
export function todaviaSinPlaca(unidad: UnidadNombrable | null | undefined): boolean {
  return Boolean(unidad) && !limpio(unidad?.placa)
}

/**
 * Si el nombre que muestra `nombreDeUnidadOCodigo` va tenue: solo cuando es el
 * FMI o el chasis, que se pueden leer de lejos como matrícula. El código interno
 * es como se busca la unidad en el taller y va con el color del texto.
 */
export function nombreVaTenue(unidad: UnidadNombrable | null | undefined, codigo: string | null | undefined): boolean {
  if (!todaviaSinPlaca(unidad) || limpio(unidad?.codigo_interno)) return false
  return nombreDeUnidadOCodigo(unidad, codigo) !== codigo
}

/**
 * Los tipos de vehículo como los dice la gente. La base guarda el código sin
 * tilde («CAMION»); la pantalla escribe «Camión», igual que el formulario.
 */
export const TIPOS_VEHICULO = [
  ['VOLQUETE', 'Volquete'],
  ['TRACTO', 'Tracto'],
  ['SEMIRREMOLQUE', 'Semirremolque'],
  ['CAMION', 'Camión'],
  ['REMOLQUE', 'Remolque'],
  ['FURGON', 'Furgón'],
  ['OTRO', 'Otro'],
] as const

const NOMBRE_DE_TIPO: Record<string, string> = Object.fromEntries(TIPOS_VEHICULO)

/** «Camión» para «CAMION»; un código que no está en la lista sale tal cual. */
export function tipoDeVehiculo(codigo: string | null | undefined): string | null {
  if (!codigo) return null
  return NOMBRE_DE_TIPO[codigo] ?? codigo
}

/**
 * Lo que se dice cuando el cliente ya tiene una unidad con esa placa
 * (`uq_unidades_cliente_placa`). La desactivada choca igual y no sale en
 * ninguna lista: se dice dónde se reactiva. Va en el campo de la placa
 * (`esPlacaRepetida`), que agrega dónde está la que se ve.
 */
export function placaRepetida(placa: string, { editando, desactivada }: { editando: boolean; desactivada: boolean }) {
  const cual = `Este cliente ya tiene ${editando ? 'otra unidad' : 'una unidad'} con la placa ${placa}`
  if (!desactivada) return `${cual}.`
  return editando ? `${cual}, desactivada.` : `${cual}, desactivada: Ventas o Diseño la reactivan en Unidades, sin registrarla otra vez.`
}

export const esPlacaRepetida = (texto: string | null) => Boolean(texto && /^Este cliente ya tiene (una|otra) unidad con la placa /.test(texto))
