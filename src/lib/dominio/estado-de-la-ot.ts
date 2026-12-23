/**
 * El estado de la OT sale de lo registrado (plan de áreas conectadas pero
 * independientes, entrega 2; candados 7, 8 y 33; migración
 * `20261221100000_la_ot_avanza_sola`). La base mueve el estado sola —el primer
 * registro del taller la inicia; Maestranza, Producción y Acabados la terminan
 * al cerrar su etapa, o Administración si el código no tiene etapas (migración
 * `20270101100000`); el acta o la salida del vehículo la entregan— y deja
 * escrito desde cuándo y por qué (`estado_desde`, `estado_segun`,
 * `estado_segun_detalle`).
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

/**
 * Cómo termina la OT que va por el código de su unidad (`ot_como_termina`,
 * migración `20270101100000`). Con etapas, sola: cuando Maestranza, Producción
 * y Acabados cierran la suya. Sin etapas no hay áreas que la cierren, y la da
 * por terminada Administración.
 */
export type ComoTerminaLaOt = {
  codigo: string
  conEtapas: boolean
  /** El avance del código, de 0 a 100. */
  avance: number
  /** Qué falta cerrar y con quién, en la frase de la base («falta que Acabados dé por terminada su etapa «…»»). */
  falta: string | null
  /** Lo que marcó Administración, si la dio por terminada y no lo deshizo. */
  porAdministracion: { en: string; puesto: string | null; avance: number; nota: string | null } | null
}

/** Lo que la cabecera necesita de la OT para decir cómo va su estado. */
export type OtParaSuEstado = {
  estado: string
  estado_segun: string | null
  estado_segun_detalle: string | null
  tipo_trabajo: string | null
  plan_etapas_manual: boolean | null
  /** El avance es el de su código interno (`avance_del_codigo`): termina con las etapas del código, no con las suyas. */
  porCodigo: boolean
  /** Cómo termina la que va por su código (`ot_como_termina`); `null` o nada si no va por uno. */
  termino?: ComoTerminaLaOt | null
  /** No se pudo leer cómo termina: se dice, en vez de callar que quizá la espera Administración. */
  terminoSinLeer?: boolean
  /**
   * `false`: Tesorería todavía no libera su salida, y sin eso el acta de
   * conformidad no entra. Sin el dato (`null` o nada) no se dice que falta.
   */
  liberada?: boolean | null
}

/**
 * La garantía y el mantenimiento. No tienen un avance que llegue al 100 %: los
 * da por terminados Administración. Y su OT solo cambia de estado —«Terminada»
 * con eso, «Entregada» con la salida de su vehículo—: no pide la liberación de
 * Tesorería, ni el acta de conformidad, ni la factura (entrega 2 del plan de
 * áreas independientes; la base tampoco manda esos avisos,
 * `fn_ot_avisa_de_estado`). El acta queda para cuando el cliente la pide, con
 * la liberación de Tesorería, como toda acta.
 */
export const TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO: readonly string[] = ['GARANTIA', 'MANTENIMIENTO']

/** Si la OT es de las que solo cambian de estado (`TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO`). */
export function soloCambiaDeEstado(tipoTrabajo: string | null | undefined): boolean {
  return TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO.includes(tipoTrabajo ?? '')
}

/**
 * Si hoy la garantía o el mantenimiento quedan fuera del circuito liberación,
 * acta y factura: solo con la regla 7 quitada, que es la que hace que su estado
 * salga de lo registrado. Si el administrador la vuelve a «Frena», vuelve lo de
 * antes y su OT se atiende como todas (decisión 6 del plan; la base hace lo
 * mismo en `fn_ot_avisa_de_estado`). Sin las reglas a la vista, como todas.
 */
export function soloCambiaDeEstadoHoy(tipoTrabajo: string | null | undefined, reglas: ReglasDeLaOt | null): boolean {
  return soloCambiaDeEstado(tipoTrabajo) && elEstadoSaleDeLoRegistrado(reglas)
}

/**
 * Qué termina la OT en proceso que va por su código. Lo que falta cerrar va
 * con el nombre de quien lo cierra, tal como lo escribe la base.
 */
function comoTerminaLaDelCodigo(termino: ComoTerminaLaOt | null, sinLeer: boolean): string {
  // La regla la explica la «i» de la cabecera; en la línea va lo que falta, que es lo que cambia.
  const lasTresAreas = 'Se termina sola cuando Maestranza, Producción y Acabados cierran su etapa'
  if (sinLeer) return `${lasTresAreas}, o la da por terminada Administración si su código no tiene etapas. No se pudo leer qué le falta: vuelve a cargar la pantalla.`
  // La base todavía no tiene la regla nueva (`comoTerminaLaOt`): vale la de antes.
  if (!termino) return 'Se termina sola cuando el avance llega al 100 %.'
  if (!termino.conEtapas) return 'No termina sola, porque su código no tiene etapas: la da por terminada Administración.'
  if (termino.falta) return `No termina todavía: ${termino.falta}.`
  return 'Sus áreas ya cerraron sus etapas: se termina sola cuando el avance llega al 100 %.'
}

/**
 * Si a quien mira se le ofrece «Dar por terminada» (`dar_por_terminada_la_ot`,
 * con `ordenes.editar`): la OT de un código sin etapas, aprobada y sin terminar.
 * Es lo mismo que mira la base: en pausa primero se reanuda, la reabierta es de
 * quien la reabrió, y con la regla del estado en «Frena» se termina con el botón
 * de siempre. Sin las reglas a la vista no se ofrece.
 */
export function seDaPorTerminadaAMano(
  ot: { estado: string; estado_segun: string | null; termino: ComoTerminaLaOt | null },
  reglas: ReglasDeLaOt | null,
): boolean {
  if (!ot.termino || ot.termino.conEtapas || ot.termino.porAdministracion) return false
  if (!reglas || reglas.estado === null || reglas.estado === 'FRENA') return false
  if (ot.estado === 'EN_PROCESO') return ot.estado_segun !== 'REABIERTA'
  return ot.estado === 'APROBADA' || ot.estado === 'PROGRAMADA'
}

/**
 * Administración ya la dio por terminada y la OT todavía no figura así. Es raro
 * —la base la mueve en el acto—, pero si una regla la detiene o el cambio falló,
 * callarlo dejaba la pantalla diciendo que nadie la había terminado. La
 * reabierta para retrabajo no es este caso: la termina quien la reabrió.
 */
function terminadaSinCambiarDeEstado(ot: { estado: string; estado_segun: string | null; termino?: ComoTerminaLaOt | null }): boolean {
  if (!ot.termino?.porAdministracion || ot.termino.conEtapas) return false
  if (ot.estado === 'EN_PROCESO') return ot.estado_segun !== 'REABIERTA'
  return ot.estado === 'APROBADA' || ot.estado === 'PROGRAMADA'
}

/** Qué espera la que Administración ya dio por terminada y no cambió de estado; `null` si no es el caso. */
export function loQueEsperaSuTermino(
  ot: { estado: string; estado_segun: string | null; plan_etapas_manual: boolean | null; termino: ComoTerminaLaOt | null },
  reglas: ReglasDeLaOt | null,
): string | null {
  if (!terminadaSinCambiarDeEstado(ot)) return null
  if (!elEstadoSaleDeLoRegistrado(reglas)) return 'Hoy el estado de la OT lo cambia una persona, así lo dice la regla en «Entre áreas».'
  if (ot.estado !== 'EN_PROCESO' && ot.plan_etapas_manual && reglas?.inicio !== 'SE_QUITA') {
    return 'Pasa a «Terminada» en cuanto las etapas de la OT tengan fechas.'
  }
  return 'El sistema lo vuelve a intentar cada hora; si mañana sigue igual, avísale al administrador del sistema.'
}

/**
 * Si se ofrece «Deshacer el término» que dio Administración: mientras la OT
 * siga «Terminada» por eso, o espere pasar a «Terminada». Entregada ya no se
 * deshace, y si después el código recibió etapas, mandan ellas. La que se
 * reabrió para un retrabajo y se volvió a terminar a mano ya no depende de este
 * término: deshacerlo no la movería.
 */
export function seDeshaceSuTermino(ot: { estado: string; estado_segun: string | null; termino: ComoTerminaLaOt | null }): boolean {
  if (terminadaSinCambiarDeEstado(ot)) return true
  return ot.estado === 'TERMINADA' && ot.estado_segun !== 'A_MANO' && Boolean(ot.termino?.porAdministracion) && !ot.termino?.conEtapas
}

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
  if (terminadaSinCambiarDeEstado(ot)) {
    // Lo que espera va en su aviso (`loQueEsperaSuTermino`): aquí decía que falta darla por terminada.
  } else if (ot.estado === 'APROBADA' || ot.estado === 'PROGRAMADA') {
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
    else if (sola && !soloCambiaDeEstado(ot.tipo_trabajo)) {
      sigue = ot.porCodigo
        ? comoTerminaLaDelCodigo(ot.termino ?? null, Boolean(ot.terminoSinLeer))
        : 'Se termina sola cuando el avance llega al 100 % y sus etapas quedan terminadas.'
    }
  } else if (ot.estado === 'TERMINADA') {
    if (sola && soloCambiaDeEstado(ot.tipo_trabajo)) {
      // La garantía y el mantenimiento solo cambian de estado: no se les pide el acta.
      sigue = 'Pasa a «Entregada» sola cuando se registra la salida de su vehículo; no necesita acta de conformidad, salvo que el cliente la pida.'
    } else {
      // Sin la liberación de Tesorería la base no acepta el acta: se dice aquí,
      // porque «Registrar entrega» no se ofrece hasta que esté.
      const conElActa = ot.liberada === false
        ? 'Se entrega con el acta de conformidad, que espera la liberación de Tesorería'
        : 'Se entrega con el acta de conformidad'
      sigue = sola ? `${conElActa}, o sola cuando se registra la salida del vehículo.` : `${conElActa}.`
    }
  }

  return { motivo, sigue }
}

/**
 * Lo que explica la «i» de la cabecera de la OT. Solo con la regla quitada: es
 * la única forma en que el estado se mueve solo.
 */
export const AYUDA_DEL_ESTADO_DE_LA_OT =
  'El estado de la OT sale de lo que cada área registra, sin esperar a que alguien lo cambie: el primer registro del taller la inicia; Maestranza, Producción y Acabados la terminan al cerrar su etapa (si la unidad no lleva una de ellas, lo marca Recursos Humanos); y el acta de conformidad, o la salida del vehículo registrada en «Ingreso y salida de vehículos», la entregan. Si el código no tiene etapas, y en la garantía y el mantenimiento, la da por terminada Administración. Si ese registro se anula o se corrige, la OT vuelve sola al estado que le toca. La garantía y el mantenimiento se entregan con la salida de su vehículo, sin necesidad de acta. Aprobarla, pausarla, anularla y marcarla facturada lo sigue decidiendo su puesto.'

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
 * Con la regla frenando no cambia. Y la que todavía no empezó, tiene plan de
 * etapas (`planDeEtapas`) y la regla de las etapas sigue frenando, espera sus
 * fechas. Sin las reglas a la vista no se promete nada (`null`).
 */
export function loQueHaceTerminarElTrabajo(estado: string, reglas: ReglasDeLaOt | null, planDeEtapas = false): string | null {
  if (!reglas || reglas.estado === null) return null
  // En control de calidad, un estado de antes al que ya no se llega, la base no la mueve.
  if (!elEstadoSaleDeLoRegistrado(reglas) || estado === 'CONTROL_CALIDAD') return 'La OT no cambia de estado.'
  if (estado === 'PAUSADA') return 'La OT está en pausa: pasa a «Terminada» cuando se reanude.'
  // Sin iniciar, con plan de etapas y la regla de las etapas todavía frenando:
  // la base no la inicia, y por eso tampoco la termina, mientras le falten las
  // etapas o sus fechas (`ot_poner_al_dia_su_estado`).
  if ((estado === 'APROBADA' || estado === 'PROGRAMADA') && planDeEtapas && reglas.inicio !== 'SE_QUITA') {
    return 'La OT pasa a «Terminada» en cuanto sus etapas tengan fechas; si ya las tienen, ahora mismo.'
  }
  return 'La OT pasa a «Terminada».'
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
 * Lo que le falta a la OT que ya figura entregada y no tiene su acta de
 * conformidad, en el orden en que la base lo acepta: primero la liberación de
 * Tesorería —sin ella el acta no entra (`registrarEntrega`)— y después el acta.
 * Con esto la cabecera le dice a cada quien su paso y no ofrece un acta que la
 * base va a rechazar.
 *
 * `liberada` en `null` es que no se pudo leer: no se afirma que falta, y se
 * dice lo del acta, como cuando ya está liberada.
 */
export function loQueFaltaParaElActa(
  ot: { liberada: boolean | null },
  quienMira: { registraElActa: boolean; libera: boolean },
  reglas: ReglasDeLaOt | null,
): {
  /** El paso que falta primero. */
  falta: 'liberacion' | 'acta'
  /** Lo que se le dice a quien mira, después de «Entregada sin acta de conformidad.». */
  texto: string
  /** Si a quien mira se le ofrece «Registrar acta»: tiene el permiso y la base ya la acepta. */
  ofreceElActa: boolean
  /** Cómo se llama el enlace a la tarjeta «Salida de la unidad». */
  enlace: string
} {
  const quien = quienRegistraElActa(reglas)
  const sinActa = 'Sin acta la OT no se marca facturada.'
  if (ot.liberada === false) {
    const texto = quienMira.libera
      ? quienMira.registraElActa
        ? `Primero falta la liberación de Tesorería: libera la salida y después registra el acta con «Registrar acta». ${sinActa}`
        : `Primero falta la liberación de Tesorería: libera la salida para que ${quien} registre el acta. ${sinActa}`
      : quienMira.registraElActa
        ? `Primero falta la liberación de Tesorería: cuando esté, registra el acta con «Registrar acta». ${sinActa}`
        : `Primero falta la liberación de Tesorería; después la registra ${quien}. ${sinActa}`
    return { falta: 'liberacion', texto, ofreceElActa: false, enlace: quienMira.libera ? 'Ir a liberar la salida' : 'Ver la salida de la unidad' }
  }
  return {
    falta: 'acta',
    texto: quienMira.registraElActa
      ? 'Regístrala con «Registrar acta»: sin ella la OT no se marca facturada.'
      : `La registra ${quien}: sin ella la OT no se marca facturada.`,
    ofreceElActa: quienMira.registraElActa,
    enlace: 'Ver la salida de la unidad',
  }
}

/**
 * Cómo se le dice a quien mira que la OT entregada no tiene su acta de
 * conformidad:
 *
 * - `aviso`, en ámbar y con su paso (`loQueFaltaParaElActa`), a quien tiene
 *   algo que hacer: libera la salida, registra el acta, o marca la OT
 *   facturada, que sin acta no se puede.
 * - `linea`, sin color, en la línea del estado (`lineaDeQueFaltaElActa`), a los
 *   demás: es un dato de la OT, no algo que les toque. Un aviso en ámbar para
 *   todo el que abre la OT deja de avisar.
 * - `null`, a nadie, en la garantía y el mantenimiento: su OT solo cambia de
 *   estado y el acta no se le pide (`soloCambiaDeEstadoHoy`, con la regla 7
 *   quitada).
 *
 * Quien libera tiene un paso solo mientras la liberación falte
 * (`liberada === false`; si no se pudo leer, se le dice igual): ya liberada,
 * a Tesorería y a Gerencia, que también tiene el permiso, ya no les toca nada.
 */
export function comoSeDiceQueFaltaElActa(
  tipoTrabajo: string | null | undefined,
  quienMira: { registraElActa: boolean; libera: boolean; marcaFacturada: boolean },
  laOt: { reglas: ReglasDeLaOt | null; liberada: boolean | null },
): 'aviso' | 'linea' | null {
  if (soloCambiaDeEstadoHoy(tipoTrabajo, laOt.reglas)) return null
  const leTocaLiberar = quienMira.libera && laOt.liberada !== true
  return quienMira.registraElActa || leTocaLiberar || quienMira.marcaFacturada ? 'aviso' : 'linea'
}

/**
 * Lo que la línea del estado le dice, de la OT entregada sin acta, a quien no
 * tiene un paso que dar. Si todavía falta la liberación, lo dice primero: es lo
 * mismo que dicen «Entre áreas» y la tarjeta de la salida.
 */
export function lineaDeQueFaltaElActa(reglas: ReglasDeLaOt | null, liberada: boolean | null = null): string {
  const quien = quienRegistraElActa(reglas)
  return liberada === false
    ? `Le falta su acta de conformidad: primero espera la liberación de Tesorería, y después la registra ${quien}.`
    : `Le falta su acta de conformidad: la registra ${quien}.`
}

/**
 * Los meses de garantía que propone el acta de conformidad. Una carrocería
 * sale con doce. El acta de un trabajo de garantía o de un mantenimiento
 * propone cero: esa entrega no vuelve a empezar la garantía de la unidad, y la
 * ficha de la unidad toma la del acta que vence más tarde, así que con doce
 * quedaba un año más en garantía por una reparación. Quien registra el acta lo
 * cambia si se acordó otra cosa.
 */
export function mesesDeGarantiaQueProponeElActa(tipoTrabajo: string | null | undefined): number {
  return soloCambiaDeEstado(tipoTrabajo) ? 0 : 12
}

/**
 * Por qué el acta propone cero meses, para decirlo bajo el campo: sin eso, un
 * cero ya escrito parece un olvido y se corrige a doce. `null` cuando propone
 * los doce de siempre, que no necesitan explicación.
 */
export function porQueElActaNoProponeGarantia(tipoTrabajo: string | null | undefined): string | null {
  if (tipoTrabajo === 'GARANTIA') return 'Es una atención de garantía: con 0 la unidad sigue con la garantía que ya tenía.'
  if (tipoTrabajo === 'MANTENIMIENTO') return 'Es un mantenimiento: con 0 la unidad sigue con la garantía que ya tenía.'
  return null
}

/**
 * La frase de por qué la OT está en su estado, sin repetir el día que la
 * cabecera acaba de decir: «Entregada desde el 15/12/2026 · El vehículo salió
 * de la planta ese día.». La base escribe el día del registro al final de la
 * frase («… el 15/12/2026.»); cuando es el mismo día desde el que la OT está en
 * su estado, que es lo de casi siempre, se dice «ese día». `desdeElDia` llega
 * ya con el formato de la pantalla (DD/MM/AAAA). Si no calza, la frase queda
 * como vino: el acta («… del 15/12/2026.») no se toca, es la fecha del documento.
 */
export function sinRepetirElDia(motivo: string | null, desdeElDia: string | null): string | null {
  if (!motivo || !desdeElDia) return motivo
  const cola = ` el ${desdeElDia}.`
  return motivo.endsWith(cola) ? `${motivo.slice(0, -cola.length)} ese día.` : motivo
}

/**
 * El día que la base dejó escrito al final de su frase («… el 15/12/2026.»),
 * como AAAA-MM-DD; `null` si la frase no termina así. Es el día del registro
 * (la salida del vehículo, el primer reporte), que no siempre es el día en que
 * la OT cambió de estado: una salida se puede registrar con fecha de ayer.
 */
export function elDiaQueDiceLaFrase(frase: string | null | undefined): string | null {
  const partes = / el (\d{2})\/(\d{2})\/(\d{4})\.$/.exec(frase ?? '')
  return partes ? `${partes[3]}-${partes[2]}-${partes[1]}` : null
}

/**
 * Cuándo salió la unidad de la planta, para decirlo con una sola fecha en todo
 * el expediente (la tarjeta «Entrega y salida» y la línea de tiempo). En orden:
 *
 * 1. La salida que consta en el registro del vehículo: es el hecho, y la lee
 *    todo el que ve la OT (`ot_salida_del_vehiculo`).
 * 2. La constancia de salida física, que deja quien entregó.
 * 3. El aviso confirmado en portería.
 * 4. Lo que la OT misma dice cuando la entregó la salida del vehículo, por si
 *    la primera lectura falló: su frase, con el día que esa frase dice, que es
 *    el mismo del registro del vehículo. Si la frase no trae el día, desde
 *    cuándo quedó entregada.
 *
 * Sin nada de eso, `null`: todavía no salió, o no consta.
 */
export function cuandoSalioDePlanta(fuentes: {
  vehiculo: string | null
  constancia: string | null
  aviso: string | null
  segunLaOt: { desde: string | null; detalle: string | null } | null
}): { segun: 'VEHICULO' | 'CONSTANCIA' | 'AVISO' | 'LA_OT'; cuando: string | null; detalle: string | null } | null {
  if (fuentes.vehiculo) return { segun: 'VEHICULO', cuando: fuentes.vehiculo, detalle: null }
  if (fuentes.constancia) return { segun: 'CONSTANCIA', cuando: fuentes.constancia, detalle: null }
  if (fuentes.aviso) return { segun: 'AVISO', cuando: fuentes.aviso, detalle: null }
  if (fuentes.segunLaOt) {
    return { segun: 'LA_OT', cuando: elDiaQueDiceLaFrase(fuentes.segunLaOt.detalle) ?? fuentes.segunLaOt.desde, detalle: fuentes.segunLaOt.detalle }
  }
  return null
}

/**
 * El filtro de la lista de órdenes con las que esperan su acta de conformidad
 * (`/ordenes?acta=falta`, `ordenesQueEsperanElActa`): adonde llevan los
 * pendientes «espera la liberación de Tesorería» y «espera el acta de entrega».
 * La garantía y el mantenimiento no entran: no se les pide el acta.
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
 * El código … completó su avance …»). Leídas sueltas parece que esa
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
