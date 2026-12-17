/**
 * El estado de la OT sale de lo registrado (plan de áreas conectadas pero
 * independientes, entrega 2; candados 7, 8 y 33; migración
 * `20261221100000_la_ot_avanza_sola`). La base mueve el estado sola —el primer
 * registro del taller la inicia, el avance al 100 % la termina, el acta o la
 * salida del vehículo la entregan— y deja escrito desde cuándo y por qué
 * (`estado_desde`, `estado_segun`, `estado_segun_detalle`).
 *
 * Aquí vive lo que las pantallas dicen de eso y no es consulta: la línea de la
 * cabecera, lo que confirma «Aprobar orden», quién registra el acta y cómo se
 * cuenta en el historial un cambio que dio el sistema. La lectura de las reglas
 * está en `src/lib/datos/estado-de-la-ot.ts`.
 */

// Sin imports de valores: `estado-de-la-ot.test.mjs` lo carga con `node --test`,
// que no resuelve el alias `@/` ni las rutas sin extensión.

/** Las tres reglas entre áreas de las que depende cómo avanza una OT. */
export const REGLAS_DE_LA_OT = {
  /** N.º 7: quitada, el estado sale de lo registrado; si frena, lo cambia quien tiene el permiso. */
  estado: 'PERMISO_PARA_EL_ESTADO_DE_LA_OT',
  /** N.º 8: quitada, la OT se inicia sin esperar las etapas ni sus fechas. */
  inicio: 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT',
  /** N.º 33: quitada, el acta de conformidad la registra Administración. */
  acta: 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD',
} as const

export type ModoDeRegla = 'FRENA' | 'ESPERA' | 'AVISA' | 'SE_QUITA'

/** El modo de cada regla hoy; `null` en una que no se pudo leer. */
export type ReglasDeLaOt = Record<keyof typeof REGLAS_DE_LA_OT, ModoDeRegla | null>

const MODOS: readonly string[] = ['FRENA', 'ESPERA', 'AVISA', 'SE_QUITA']

/** Arma los modos con las filas de `reglas_entre_areas`; la regla que falta queda en `null`. */
export function reglasDeLaOtDesde(filas: readonly { codigo: string; modo: string }[]): ReglasDeLaOt {
  const modo = (codigo: string) => {
    const m = filas.find((f) => f.codigo === codigo)?.modo
    return m && MODOS.includes(m) ? (m as ModoDeRegla) : null
  }
  return { estado: modo(REGLAS_DE_LA_OT.estado), inicio: modo(REGLAS_DE_LA_OT.inicio), acta: modo(REGLAS_DE_LA_OT.acta) }
}

/**
 * El estado se mueve solo únicamente con la regla quitada: en cualquier otro
 * modo la base espera a una persona (`entre_areas_deja_seguir` sin sesión no
 * deja seguir). Sin las reglas a la vista no se promete nada.
 */
export function elEstadoSaleDeLoRegistrado(reglas: ReglasDeLaOt | null): boolean {
  return reglas?.estado === 'SE_QUITA'
}

/** Lo que la cabecera necesita de la OT para decir cómo va su estado. */
export type OtParaSuEstado = {
  estado: string
  estado_segun: string | null
  estado_segun_detalle: string | null
  tipo_trabajo: string | null
  plan_etapas_manual: boolean | null
  /** El avance es el de su código interno (`avance_del_codigo`): termina con él, no con sus etapas. */
  porCodigo: boolean
}

/** La garantía y el mantenimiento no tienen un avance que llegue al 100 %: los da por terminados Administración. */
const SE_TERMINAN_A_MANO: readonly string[] = ['GARANTIA', 'MANTENIMIENTO']

/**
 * Por qué la OT está en su estado y qué la hace avanzar.
 *
 * `motivo` es lo que dejó escrito la base, tal cual («Empezó una etapa del
 * código … el 27/10/2026.»). En pausa no se dice: la base conserva el motivo
 * del «En proceso» para cuando se reanude, y el de la pausa ya va en su aviso.
 * `sigue` es el paso que la mueve sin que nadie cambie el estado; con la regla
 * frenando no se dice nada, porque entonces la mueven los botones de siempre.
 */
export function comoVaElEstado(ot: OtParaSuEstado, reglas: ReglasDeLaOt | null): { motivo: string | null; sigue: string | null } {
  const sola = elEstadoSaleDeLoRegistrado(reglas)
  const reabierta = ot.estado === 'EN_PROCESO' && ot.estado_segun === 'REABIERTA'

  let motivo: string | null = null
  if (reabierta) motivo = 'Reabierta para retrabajo.'
  else if (ot.estado !== 'PAUSADA' && ot.estado_segun && ot.estado_segun !== 'A_MANO') {
    motivo = ot.estado_segun_detalle?.trim() || null
  }

  let sigue: string | null = null
  if (ot.estado === 'APROBADA' || ot.estado === 'PROGRAMADA') {
    if (sola) {
      // La regla 8 todavía frenando: la base no la inicia mientras a la OT con
      // plan de etapas le falten las etapas o sus fechas.
      sigue = reglas?.inicio !== 'SE_QUITA' && ot.plan_etapas_manual
        ? 'Se inicia sola con el primer registro del taller, una vez que sus etapas tengan fechas.'
        : 'Se inicia sola con el primer registro del taller.'
    }
  } else if (ot.estado === 'EN_PROCESO') {
    if (reabierta) sigue = 'Vuelve a «Terminada» cuando la dé por terminada quien la reabrió.'
    // La garantía y el mantenimiento ya lo dicen en su aviso («Garantía por terminar…»).
    else if (sola && !SE_TERMINAN_A_MANO.includes(ot.tipo_trabajo ?? '')) {
      sigue = ot.porCodigo
        ? 'Se termina sola cuando el avance llega al 100 %.'
        : 'Se termina sola cuando el avance llega al 100 % y sus etapas quedan terminadas.'
    }
  } else if (ot.estado === 'TERMINADA') {
    sigue = sola
      ? 'Se entrega con el acta de conformidad, o sola cuando se registra la salida del vehículo.'
      : 'Se entrega con el acta de conformidad.'
  }

  return { motivo, sigue }
}

/**
 * Lo que explica la «i» de la cabecera de la OT. Solo con la regla quitada: es
 * la única forma en que el estado se mueve solo.
 */
export const AYUDA_DEL_ESTADO_DE_LA_OT =
  'El estado de la OT sale de lo que cada área registra, sin esperar a que alguien lo cambie: el primer registro del taller la inicia; el avance al 100 % la termina (la garantía y el mantenimiento, cuando Administración da por terminado el trabajo); y el acta de conformidad, o la salida del vehículo registrada en «Ingreso y salida de vehículos», la entregan. Si ese registro se anula o se corrige, la OT vuelve sola al estado que le toca. Aprobarla, pausarla, anularla y marcarla facturada lo sigue decidiendo su puesto.'

/** Lo que confirma «Aprobar orden»: qué pasa después de aprobarla, según las reglas de hoy. */
export function loQueSigueAlAprobar(reglas: ReglasDeLaOt | null): string {
  if (!reglas || reglas.inicio === null) return 'Tras aprobarla, la orden queda lista para que el taller empiece.'
  if (reglas.inicio !== 'SE_QUITA') {
    return 'Tras aprobarla, Diseño define las etapas y Administración programa sus fechas antes de iniciar el trabajo.'
  }
  if (reglas.estado === 'SE_QUITA') {
    return 'Tras aprobarla no hace falta iniciarla: pasa a «En proceso» sola con el primer registro del taller.'
  }
  return 'Tras aprobarla, la orden queda lista para que el taller empiece.'
}

/**
 * Lo que le pasa al estado de la OT cuando Administración da por terminado el
 * trabajo de una garantía o de un mantenimiento, para decirlo en la ventana
 * antes de confirmar. Con la regla quitada la base la pasa a «Terminada»; la
 * que está en pausa no se mueve hasta que se reanude, y entonces pasa sola.
 * Con la regla frenando no cambia. Sin las reglas a la vista no se promete
 * nada (`null`).
 */
export function loQueHaceTerminarElTrabajo(estado: string, reglas: ReglasDeLaOt | null): string | null {
  if (!reglas || reglas.estado === null) return null
  if (!elEstadoSaleDeLoRegistrado(reglas)) return 'La OT no cambia de estado.'
  return estado === 'PAUSADA' ? 'La OT está en pausa: pasa a «Terminada» cuando se reanude.' : 'La OT pasa a «Terminada».'
}

/**
 * Quién registra el acta, para decírselo a quien no la registra. Con la regla
 * 33 quitada la tiene Administración; si vuelve a frenar, solo quien lleva la
 * entrega en el taller.
 */
export function quienRegistraElActa(reglas: ReglasDeLaOt | null): string {
  return reglas?.acta === 'SE_QUITA' ? 'Administración' : 'el responsable de la entrega'
}

/**
 * El filtro de la lista de órdenes con las que esperan su acta de conformidad
 * (`/ordenes?acta=falta`, `ordenesQueEsperanElActa`): adonde llevan los
 * pendientes «espera la liberación de tesorería» y «espera el acta de entrega».
 */
export const FILTRO_FALTA_EL_ACTA = 'falta'

/**
 * Cómo dice un pendiente que algunas de sus órdenes ya salieron de la planta:
 * la unidad cruzó la puerta sin esperar el acta, y esas van primero.
 */
export function conLasQueYaSalieron(texto: string, total: number, yaSalieron: number): string {
  if (yaSalieron <= 0) return texto
  if (yaSalieron >= total) return `${texto}: ${total === 1 ? 'su unidad ya salió' : 'sus unidades ya salieron'} de la planta`
  return `${texto}: ${yaSalieron === 1 ? '1 ya salió' : `${yaSalieron} ya salieron`} de la planta`
}

/** Lo que la base antepone a la fila del historial de un cambio que dio ella. */
export const PREFIJO_POR_LO_REGISTRADO = 'El estado salió de lo registrado.'

/** Con lo que empieza la fila de siempre de un cambio de estado de la OT (no de una etapa). */
const PREFIJO_DEL_PASO = 'Estado de la OT:'

/** Una fila de `v_ot_timeline`, con lo que hace falta para reconocer un cambio del sistema. */
export type FilaDelHistorial = {
  categoria: string | null
  ocurrido_en: string | null
  detalle: string | null
  datos: unknown
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor !== '' ? valor : null
}

/**
 * Los cambios de estado que dio el sistema, para contarlos una sola vez.
 *
 * Cada uno deja dos clases de fila con la misma hora: la de siempre, una por
 * paso («Estado de la OT: EN_PROCESO → TERMINADA»), a nombre de quien registró
 * lo que la movió, y una más con el porqué («El estado salió de lo registrado.
 * El avance del código … llegó al 100 % …»). Leídas sueltas parece que esa
 * persona cambió el estado. Aquí se dice cuáles son del sistema (`automaticos`,
 * por su índice, con de dónde a dónde y la frase) y qué filas de paso quedan
 * dichas en ellas (`pasos`), para no pintarlas.
 *
 * Un paso que dio una persona en la misma transacción —el acta que entrega una
 * OT que el sistema acaba de terminar— no entra en la cadena: se queda.
 */
export function cambiosPorLoRegistrado(filas: readonly FilaDelHistorial[]): {
  automaticos: Map<number, { anterior: string; nuevo: string; frase: string | null }>
  pasos: Set<number>
} {
  const automaticos = new Map<number, { anterior: string; nuevo: string; frase: string | null }>()
  const pasos = new Set<number>()

  filas.forEach((fila, i) => {
    const datos = objeto(fila.datos)
    if (fila.categoria !== 'BITACORA' || datos?.automatico !== true) return
    const anterior = texto(datos.estado_anterior)
    const nuevo = texto(datos.estado_nuevo)
    if (!anterior || !nuevo) return
    const detalle = fila.detalle?.trim() ?? ''
    const frase = (detalle.startsWith(PREFIJO_POR_LO_REGISTRADO) ? detalle.slice(PREFIJO_POR_LO_REGISTRADO.length) : detalle).trim()
    automaticos.set(i, { anterior, nuevo, frase: frase || null })

    // La cadena de pasos de ese cambio: misma hora (una transacción), de un
    // estado al siguiente, hasta llegar al estado en que quedó.
    let desde = anterior
    for (let vuelta = 0; vuelta < 8 && desde !== nuevo; vuelta += 1) {
      const paso = filas.findIndex((f, j) => {
        if (j === i || pasos.has(j) || automaticos.has(j)) return false
        if (f.categoria !== 'BITACORA' || f.ocurrido_en !== fila.ocurrido_en) return false
        if (!f.detalle?.startsWith(PREFIJO_DEL_PASO)) return false
        const d = objeto(f.datos)
        return d !== null && d.automatico !== true && texto(d.estado_anterior) === desde && texto(d.estado_nuevo) !== null
      })
      if (paso < 0) break
      pasos.add(paso)
      desde = texto(objeto(filas[paso].datos)?.estado_nuevo) as string
    }
  })

  return { automaticos, pasos }
}
