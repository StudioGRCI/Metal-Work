/**
 * «Entre áreas» (plan de áreas conectadas pero independientes, entrega 1): qué
 * documento espera a qué área y hace cuántos días. Aquí vive lo que no es
 * consulta: a qué área corresponde cada etiqueta del recorrido, qué espera una
 * OT (que no tiene recorrido), cómo se agrupa y qué se cuenta como detenido. La
 * lectura está en `src/lib/datos/entre-areas.ts`.
 */

// Sin imports de valores: `entre-areas.test.mjs` lo carga con `node --test`, que
// no resuelve el alias `@/` ni las rutas sin extensión.

/**
 * Días hábiles desde los que un documento cuenta como detenido. Con menos está
 * en su trámite de siempre, y marcarlo sería avisar de casi todo. Es también el
 * plazo que el plan le dio al modo «espera» (decisión 2).
 */
export const DIAS_HABILES_DETENIDO = 2

/**
 * De qué documento es un pendiente (`pendientes_entre_areas.documento_tipo`). El
 * candado que deja seguir lo escribe con una de estas palabras, para que el
 * tablero sepa abrirlo.
 */
export const TIPOS_DE_DOCUMENTO = [
  'COTIZACION',
  'REQUERIMIENTO',
  'ORDEN_COMPRA',
  'ORDEN_SERVICIO',
  'ORDEN_TRABAJO',
  'REPORTE_DIARIO',
  'AVERIA',
] as const
export type TipoDeDocumento = (typeof TIPOS_DE_DOCUMENTO)[number]

/**
 * Lo que es cada fila del tablero: un documento, los planos de un código, un
 * pendiente del registro o lo que un área todavía debe para cerrar el costeo
 * de una unidad terminada.
 */
export type TipoDeFila = TipoDeDocumento | 'PLANOS' | 'PENDIENTE' | 'COSTEO'

export type FilaEntreAreas = {
  /** Única en el tablero: el documento y, si espera a dos a la vez, el paso. */
  id: string
  tipo: TipoDeFila
  /** El documento con su número, como lo dice su pantalla. */
  que: string
  /** Lo que lo distingue: el proveedor, el cliente, el área que lo pidió. */
  detalle: string | null
  codigo: string | null
  /** El área que lo tiene, ya unificada (`unificadorDeAreas`). */
  tiene: string
  /** Como lo dice el recorrido cuando no es el nombre del área: «Comprador», «Ejecutiva comercial». */
  comoLoDice: string | null
  /** Qué se espera de quien lo tiene. */
  espera: string | null
  desde: string | null
  /** Días de calendario, por fecha de Lima: los mismos del resto del sistema. */
  dias: number | null
  /** Días hábiles, con el calendario de la empresa: con ellos se decide si está detenido. */
  habiles: number | null
  /** Adónde se abre; vacío si quien mira no tiene pantalla para ese documento. */
  ruta: string | null
  /** Lo que espera detrás de este documento: el RQ que no avanza mientras su OC no se apruebe. */
  detiene: string[]
  /** Nadie con cuenta activa puede dar el paso. */
  sinCuenta: boolean
  /** Del registro de pendientes: quién siguió sin esperar este paso y por qué. */
  siguio: { puesto: string; motivo: string } | null
  /** El documento del que depende, por su nombre: con él se pliega (`plegarLoQueEsperaDetras`). */
  dependeDe?: string | null
}

export type AreaEntreAreas = {
  /** Para el ancla de su tarjeta. */
  clave: string
  nombre: string
  /** Del que más espera al más nuevo. */
  filas: FilaEntreAreas[]
  /** Los días de calendario del que más espera. */
  masAntiguo: number | null
  detenidos: number
  /** Todo lo suyo espera a un puesto sin cuenta activa. */
  sinCuenta: boolean
}

/** Una cuenta, con lo que hace falta para saber de qué área es. Nunca su nombre. */
export type CuentaDelOrganigrama = {
  puesto: string | null
  /** El código de su rol. */
  rol: string | null
  area: string | null
  activa: boolean
}

export type RolDelOrganigrama = { codigo: string; nombre: string }

/**
 * El área con la que se nombra cada rol en los recorridos. El recorrido escribe
 * unas veces el área («Logística») y otras el puesto de quien registró el
 * documento («Comprador»): sin esto la misma área salía partida en dos grupos.
 * Los roles que no están (supervisión, calidad, SSOMA, portería, trámites, las
 * dos gerencias de área) se nombran por su puesto o por su área.
 */
export const AREA_DEL_ROL: Record<string, string> = {
  GERENTE: 'Gerencia',
  ADMINISTRACION: 'Administración',
  ALMACENERO: 'Almacén',
  COMPRADOR: 'Logística',
  CONDUCTOR: 'Conductor de Logística',
  CONTABILIDAD: 'Contabilidad',
  TESORERIA: 'Tesorería',
  REQUERIMIENTOS: 'Requerimientos',
  RECURSOS_HUMANOS: 'Recursos Humanos',
  VENDEDOR: 'Ventas',
  MANTENIMIENTO: 'Mantenimiento',
  DISENO: 'Diseño',
  DISENO_LIDER: 'Diseño',
  DISENO_COLABORADOR: 'Colaborador de Diseño',
}

/** Lo que el recorrido escribe a mano y ya es el nombre del área. */
const ETIQUETAS_FIJAS = [
  'Gerencia',
  'Gerencia y Recursos Humanos',
  'Administración',
  'Contabilidad',
  'Tesorería',
  'Ventas',
  'Diseño',
  'Colaborador de Diseño',
  'Requerimientos',
  'Almacén',
  'Logística',
  'Conductor de Logística',
  'Recursos Humanos',
  'Mantenimiento',
  'El proveedor',
]

/**
 * Lo que el recorrido dice sin nombrar el área, y qué se pone si el documento
 * tampoco la dice. `seDice`: si la etiqueta se muestra además del área.
 */
const ETIQUETAS_SIN_AREA: Record<string, { sinArea: string; seDice: boolean }> = {
  'el área que lo pidió': { sinArea: 'El área que lo pidió', seDice: false },
  'quien lo pidió': { sinArea: 'El área que lo pidió', seDice: false },
  supervisión: { sinArea: 'Supervisión', seDice: false },
  // La avería cuyo autor ya no tiene cuenta: la confirma el responsable de su área, o Mantenimiento.
  'responsable del área o mantenimiento': { sinArea: 'Mantenimiento', seDice: true },
}

/** El área que se pone cuando el paso no dice quién lo tiene. */
export const SIN_PUESTO = 'Sin puesto a la vista'

const ROLES_DE_SUPERVISION = new Set(['SUPERVISOR', 'SUPERVISOR_GENERAL'])

/** Para comparar etiquetas: sin espacios de más ni mayúsculas. */
const llave = (texto: string) => texto.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')

const unicos = (valores: readonly string[]) => [...new Set(valores)]

/** «Gerencia», «Diseño y Administración», «A, B y C». Como `enumerar` de recorrido.ts, que aquí no se puede importar. */
export function enumerar(nombres: readonly string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? ''
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

/**
 * Junta lo que sitúa un documento («el proveedor · Para Almacén») con « · ». La
 * pantalla lo vuelve a partir por ese mismo separador, para que cada parte vaya
 * entera en su renglón (`tramos`): la parte que ya trae un « · » propio (una
 * razón social, un asunto escrito a mano) lleva pegados los espacios de ese
 * punto (U+00A0), y así sigue siendo una sola parte en vez de salir en dos.
 */
export function juntarPartes(partes: readonly (string | null | undefined)[]): string | null {
  const dichas = partes.flatMap((p) => {
    const limpia = p?.trim()
    return limpia ? [limpia.replaceAll(' · ', '\u00a0·\u00a0')] : []
  })
  return dichas.length > 0 ? dichas.join(' · ') : null
}

/**
 * Arma, con las cuentas y los roles, la función que dice de qué área es cada
 * etiqueta del recorrido. En orden: lo que ya es un área se queda; lo que no la
 * nombra («Quien lo pidió») toma la del documento; y el puesto de una cuenta
 * («Comprador») pasa al área de su rol, o al área de la cuenta si es de
 * supervisión. Un puesto que llevan cuentas de roles distintos no se adivina:
 * se queda como lo dijo el recorrido.
 *
 * Las cuentas del administrador del sistema no cuentan: su puesto es un texto
 * libre y no es de ningún área.
 */
export function unificadorDeAreas(cuentas: readonly CuentaDelOrganigrama[], roles: readonly RolDelOrganigrama[]) {
  const fijas = new Map(ETIQUETAS_FIJAS.map((e) => [llave(e), e]))
  const porPuesto = new Map<string, { roles: Set<string>; areas: Set<string> }>()
  const anotar = (puesto: string | null, rol: string | null, area: string | null) => {
    if (!puesto?.trim() || !rol || rol === 'ADMIN') return
    const k = llave(puesto)
    const entrada = porPuesto.get(k) ?? { roles: new Set<string>(), areas: new Set<string>() }
    entrada.roles.add(rol)
    if (area?.trim()) entrada.areas.add(area.trim())
    porPuesto.set(k, entrada)
  }
  // La cuenta sin cargo se nombra por su rol: el nombre del rol también es un puesto.
  for (const r of roles) anotar(r.nombre, r.codigo, null)
  for (const c of cuentas) anotar(c.puesto, c.rol, c.area)

  return function unificar(etiqueta: string | null | undefined, areaDelDocumento?: string | null): { tiene: string; comoLoDice: string | null } {
    const dicha = etiqueta?.trim().replace(/\s+/g, ' ')
    if (!dicha) return { tiene: SIN_PUESTO, comoLoDice: null }
    const k = llave(dicha)
    const delDocumento = areaDelDocumento?.trim() || null

    const fija = fijas.get(k)
    if (fija) return { tiene: fija, comoLoDice: null }

    const sinArea = ETIQUETAS_SIN_AREA[k]
    if (sinArea) {
      const tiene = delDocumento ?? sinArea.sinArea
      return { tiene, comoLoDice: sinArea.seDice && llave(tiene) !== k ? dicha : null }
    }

    const entrada = porPuesto.get(k)
    let tiene = dicha
    if (entrada?.roles.size === 1) {
      const [rol] = entrada.roles
      if (AREA_DEL_ROL[rol]) tiene = AREA_DEL_ROL[rol]
      else if (ROLES_DE_SUPERVISION.has(rol)) tiene = entrada.areas.size === 1 ? [...entrada.areas][0] : (delDocumento ?? 'Supervisión')
    }
    return { tiene, comoLoDice: llave(tiene) === k ? null : dicha }
  }
}

export type QuienPuede = {
  /** Los puestos que pueden, ya nombrados: «Jefe de producción y Jefe de maestranza». */
  nombre: string
  /** Ninguno de esos puestos tiene una cuenta activa: hoy no lo puede hacer nadie. */
  sinCuenta: boolean
}

/**
 * Quién puede dar un paso que la base cuida con un permiso: los roles que lo
 * tienen y cuentan con alguna cuenta activa. Si ninguno la tiene, se nombran
 * igual y se dice que no hay cuenta: es lo que detiene el documento. El
 * administrador del sistema no cuenta, que entra a todo.
 */
export function quienPuede(
  rolesConElPermiso: readonly string[],
  roles: readonly RolDelOrganigrama[],
  cuentas: readonly CuentaDelOrganigrama[],
): QuienPuede {
  const delPermiso = unicos(rolesConElPermiso.filter((c) => c !== 'ADMIN'))
  const conCuenta = delPermiso.filter((c) => cuentas.some((u) => u.activa && u.rol === c))
  const nombre = (codigo: string) => AREA_DEL_ROL[codigo] ?? roles.find((r) => r.codigo === codigo)?.nombre ?? codigo
  if (conCuenta.length > 0) return { nombre: enumerar(unicos(conCuenta.map(nombre))), sinCuenta: false }
  if (delPermiso.length > 0) return { nombre: enumerar(unicos(delPermiso.map(nombre))), sinCuenta: true }
  return { nombre: 'Ningún puesto', sinCuenta: true }
}

export type OtDelTablero = {
  estado: string
  /** Las etapas las define Diseño y las fecha Administración (`plan_etapas_manual`). */
  planManual: boolean
  creadaEn: string | null
  terminadaEn: string | null
  etapas: readonly { inicio: string | null; fin: string | null; creadaEn: string | null; actualizadaEn: string | null }[]
  /** Desde cuándo está en su estado (`estado_desde`); vacío en los estados de antes de la entrega 2. */
  estadoDesde?: string | null
  /** Entregada y sin su acta de conformidad: la entregó la salida del vehículo, registrada antes que el acta. */
  sinActa?: boolean
  /** Tesorería ya liberó su salida: sin eso el acta no entra. Sin el dato (`null`) no se afirma que falta. */
  liberada?: boolean | null
  /** Cuándo la liberó: desde entonces la tiene quien registra el acta. */
  liberadaEn?: string | null
  /** Cuándo se anuló su última acta: desde entonces vuelve a faltar la correcta. */
  actaAnuladaEn?: string | null
  /**
   * Es una garantía o un mantenimiento (`soloCambiaDeEstado` de
   * `estado-de-la-ot.ts`): su OT solo cambia de estado, y terminada o entregada
   * no espera la liberación ni el acta.
   */
  soloCambiaDeEstado?: boolean
}

/**
 * El modo de las dos reglas entre áreas que deciden qué espera una OT sin
 * iniciar: la del estado (n.º 7) y la de las etapas y sus fechas (n.º 8). Como
 * `ReglasDeLaOt` de `estado-de-la-ot.ts`; `null` en la que no se pudo leer.
 */
export type ReglasDelInicio = { estado: string | null; inicio: string | null }

const masReciente = (horas: readonly (string | null)[]) =>
  horas.reduce<string | null>((mayor, h) => (h && (!mayor || Date.parse(h) > Date.parse(mayor)) ? h : mayor), null)

/**
 * Qué espera una OT que todavía no empezó, o que terminó y le falta su acta,
 * con las mismas reglas de la base (`fn_ot_exigir_plan_de_etapas`,
 * `fn_ot_permiso_por_estado`, `ot_poner_al_dia_su_estado`,
 * `fn_entrega_antes_insert`) y en el modo en que estén hoy (`reglas`):
 *
 * - Mientras la regla de las etapas no esté quitada, la OT con plan de etapas
 *   espera a Diseño (sin etapas) y a Administración (etapas sin fecha).
 * - Con el plan completo, o sin esa regla: si el estado sale de lo registrado
 *   (la regla del estado quitada, entrega 2 del plan de áreas independientes),
 *   espera el primer registro del taller, que la inicia solo; si no, a quien
 *   puede pasarla a «En proceso».
 * - Terminada, a quien registra el acta; también la que ya está entregada sin
 *   ella, porque la entregó la salida del vehículo, registrada antes que el acta.
 *   En las dos, mientras falte la liberación de Tesorería (`liberada` en falso)
 *   la tiene Tesorería: sin la liberación el acta no entra, y decir «registra
 *   el acta» mandaba a un paso que la base rechaza.
 * - La garantía y el mantenimiento, terminados o entregados, no esperan a
 *   nadie aquí: su OT solo cambia de estado, con la salida de su vehículo, y
 *   no se le pide la liberación ni el acta (`soloCambiaDeEstado`).
 *
 * Sin las reglas a la vista (`null`) se toma lo de siempre: las dos frenan. La
 * que está en proceso, pausada o cerrada no espera a otra área: `null`.
 */
export function loQueEsperaLaOt(
  ot: OtDelTablero,
  puede: { iniciar: QuienPuede; entregar: QuienPuede; liberar?: QuienPuede },
  reglas: ReglasDelInicio | null = null,
): { tiene: string; espera: string; desde: string | null; sinCuenta: boolean } | null {
  if (ot.estado === 'TERMINADA' || ot.estado === 'ENTREGADA') {
    if (ot.soloCambiaDeEstado) return null
    const yaSalio = ot.estado === 'ENTREGADA'
    if (yaSalio && !ot.sinActa) return null
    // La terminada espera desde que terminó; la que ya salió, desde ese día, que es cuando pasó a «Entregada».
    const desde = yaSalio ? (ot.estadoDesde ?? ot.terminadaEn) : ot.terminadaEn
    if (ot.liberada === false) {
      return {
        // El paso se llama «liberación de Tesorería» en toda la aplicación: el área es esa.
        tiene: 'Tesorería',
        espera: yaSalio
          ? 'Libera la salida: la unidad ya salió de la planta, y sin la liberación el acta de conformidad no se registra.'
          : 'Libera la salida de la unidad: sin la liberación el acta de conformidad no se registra.',
        desde,
        sinCuenta: puede.liberar?.sinCuenta ?? false,
      }
    }
    return {
      tiene: puede.entregar.nombre,
      espera: yaSalio ? 'Registra el acta de conformidad: la unidad ya salió de la planta.' : 'Registra el acta de conformidad.',
      // Con la liberación a la vista, desde que Tesorería liberó: antes no la podía registrar.
      // Y desde que se anuló la mala, si la tuvo: hasta ese día no faltaba.
      desde: masReciente([desde, ot.liberadaEn ?? null, ot.actaAnuladaEn ?? null]) ?? desde,
      sinCuenta: puede.entregar.sinCuenta,
    }
  }
  if (ot.estado !== 'APROBADA' && ot.estado !== 'PROGRAMADA') return null

  const seIniciaSola = reglas?.estado === 'SE_QUITA'
  // Con la regla de las etapas quitada, la OT se inicia sin esperarlas.
  const elPlanFrena = ot.planManual && reglas?.inicio !== 'SE_QUITA'
  const sinEso = seIniciaSola ? 'la OT no se inicia sola' : 'el taller no puede empezar'
  if (elPlanFrena && ot.etapas.length === 0) {
    return { tiene: 'Diseño', espera: `Define las etapas de la OT: sin ellas ${sinEso}.`, desde: ot.creadaEn, sinCuenta: false }
  }
  if (elPlanFrena && ot.etapas.some((e) => !e.inicio || !e.fin)) {
    return {
      tiene: 'Administración',
      espera: `Pone inicio y fin a todas las etapas de la OT: sin eso ${sinEso}.`,
      // Desde que Diseño dejó la última etapa: antes no había qué fechar.
      desde: masReciente(ot.etapas.map((e) => e.creadaEn)) ?? ot.creadaEn,
      sinCuenta: false,
    }
  }
  // Desde la última fecha puesta a sus etapas: antes la base no dejaba empezar.
  const desde = (elPlanFrena ? masReciente(ot.etapas.map((e) => e.actualizadaEn ?? e.creadaEn)) : null) ?? ot.creadaEn
  if (seIniciaSola) {
    // Ya no espera a quien cambia el estado: la inicia el taller con lo que registra.
    return { tiene: 'Supervisión', espera: 'Registra su primer avance: con eso la OT se inicia sola.', desde, sinCuenta: false }
  }
  return { tiene: puede.iniciar.nombre, espera: 'La pasa a «En proceso» para que el taller empiece.', desde, sinCuenta: puede.iniciar.sinCuenta }
}

/** «1 plano sin recibir: P-01», «3 planos sin recibir: P-01, P-02 y P-03», «5 planos sin recibir: P-01, P-02, P-03 y 2 más». */
export function nombrarPlanos(numeros: readonly string[]): string {
  const n = numeros.length
  const cuantos = `${n} ${n === 1 ? 'plano' : 'planos'} sin recibir`
  const conNumero = numeros.filter((x) => x.trim() !== '')
  if (conNumero.length === 0) return cuantos
  const cuales = conNumero.length <= 3 ? enumerar(conNumero) : `${conNumero.slice(0, 3).join(', ')} y ${conNumero.length - 3} más`
  return `${cuantos}: ${cuales}`
}

/**
 * Los planos que Diseño envió y el área todavía no marcó recibidos, juntos por
 * área y código: veinte filas del mismo código no dicen más que una. Espera
 * desde el más antiguo.
 */
export function planosPorRecibir(
  planos: readonly { codigo: string; numero: string; area: string; subidoEn: string | null }[],
): { area: string; codigo: string; numeros: string[]; desde: string | null }[] {
  const grupos = new Map<string, { area: string; codigo: string; numeros: string[]; desde: string | null }>()
  for (const p of planos) {
    const k = `${llave(p.area)}\u0000${p.codigo}`
    const g = grupos.get(k) ?? { area: p.area.trim(), codigo: p.codigo, numeros: [], desde: null }
    g.numeros.push(p.numero)
    if (p.subidoEn && (!g.desde || Date.parse(p.subidoEn) < Date.parse(g.desde))) g.desde = p.subidoEn
    grupos.set(k, g)
  }
  return [...grupos.values()].map((g) => ({ ...g, numeros: [...g.numeros].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) }))
}

/**
 * Adónde se abre el documento de un pendiente. Sin pantalla conocida, a su código interno; sin código, a ningún lado.
 *
 * Es la pantalla del documento, no la del paso que se debe: el pendiente no
 * sabe dónde se da su paso. Un tipo que no está aquí sale con su código
 * interno, o sin «Abrir»: la entrega que conecte su candado suma su caso. El
 * equipo por confirmar de una avería (regla 35) se confirma en su reporte.
 */
export function rutaDelDocumento(tipo: string, id: string, numero: string | null, codigo: string | null): string | null {
  switch (tipo) {
    case 'ORDEN_COMPRA':
      return `/compras/ordenes#oc-${id}`
    case 'ORDEN_SERVICIO':
      return `/compras/servicios#os-${id}`
    case 'REQUERIMIENTO':
      return `/requerimientos?rq=${id}`
    case 'ORDEN_TRABAJO':
      return `/ordenes/${id}`
    case 'REPORTE_DIARIO':
      return `/reportes-diarios/${id}`
    case 'AVERIA':
      return `/averias/${id}`
    case 'MATERIAL':
      // La lista de materiales con la unidad por confirmar, buscando este (regla 20).
      return numero ? `/materiales?${new URLSearchParams({ ver: 'unidad', buscar: numero })}` : '/materiales?ver=unidad'
    case 'COTIZACION':
      return numero ? `/cotizaciones/pdf?${new URLSearchParams({ q: numero })}#${id}` : `/cotizaciones/pdf#${id}`
    case 'PERSONA':
      // Quien Portería o la supervisión registró sin ficha (reglas 30 y 11): RR. HH. la confirma en Personal.
      return '/rrhh/personal#por-confirmar'
    case 'VEHICULO':
      // El vehículo que entró a fabricación con la OT por enlazar (regla 14):
      // Administración lo enlaza desde su fila en Vehículos.
      return `/vehiculos#vehiculo-${id}`
    case 'RECLAMO_GARANTIA':
      // El reclamo con la unidad por confirmar o con su causa anotada antes de
      // terminar (reglas 4 y 5): su ficha, desde donde Administración va a su OT.
      return `/garantias/${id}`
    case 'ETAPA':
      // La etapa que armó el área o la que tiene actividades fuera del plazo
      // (reglas 9 y 10): RR. HH. la confirma o decide el plazo en su código.
      return codigo ? `/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo })}#etapa-${id}` : '/rrhh/tiempos-de-entrega'
    default:
      return codigo ? `/codigos-internos/detalle?${new URLSearchParams({ codigo })}` : null
  }
}

/**
 * Adónde se abre un pendiente: donde se da el paso que se debe, si la regla lo
 * sabe; si no, la pantalla de su documento. La revisión de stock que se debe
 * (regla 17) se hace en Atención, y la unidad por confirmar (regla 20) se
 * confirma al recibir la compra: Almacén no entra al catálogo de materiales.
 */
export function rutaDelPendiente(regla: string, tipo: string, id: string, numero: string | null, codigo: string | null): string | null {
  switch (regla) {
    case 'STOCK_REVISADO_PARA_COMPRAR':
      return `/requerimientos/atencion#rq-${id}`
    case 'UNIDAD_CONFIRMADA_DEL_MATERIAL':
      return '/almacen/compras?vista=pendientes'
    case 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA':
      // Diseño confirma la unidad en su bandeja de Unidades (regla 4): no abre los reclamos de garantía.
      return `/unidades#reclamo-${id}`
    case 'CODIGO_INTERNO_PARA_FACTURAR': {
      // La factura que Contabilidad registró antes de la OT (regla 2): Administración da el paso
      // cargando la OT de su cotización, que se nombra al final («Factura E001-58 · cotización 9583-2026»).
      const cotizacion = numero?.match(/· cotización (\S+)$/)?.[1]
      return cotizacion ? `/cotizaciones/pdf?${new URLSearchParams({ q: cotizacion })}` : '/cotizaciones/pdf'
    }
    default:
      return rutaDelDocumento(tipo, id, numero, codigo)
  }
}

/** Detenido: lleva dos días hábiles o más con la misma área. Sin días contados no se afirma. */
export function estaDetenida(f: Pick<FilaEntreAreas, 'habiles'>): boolean {
  return f.habiles !== null && f.habiles >= DIAS_HABILES_DETENIDO
}

/**
 * Un RQ que espera lo mismo que su orden de compra, del mismo puesto, no es
 * otra espera: es la consecuencia. Se quita como fila y queda anotado en la de
 * la OC («Detrás espera RQ-0011-2026»). Si la OC no está en el tablero, o la
 * tiene otro, el RQ se queda como fila.
 */
export function plegarLoQueEsperaDetras(filas: readonly FilaEntreAreas[]): FilaEntreAreas[] {
  const copias = filas.map((f) => ({ ...f, detiene: [...f.detiene] }))
  const compras = copias.filter((f) => f.tipo === 'ORDEN_COMPRA')
  return copias.filter((f) => {
    if (f.tipo !== 'REQUERIMIENTO' || !f.dependeDe) return true
    const oc = compras.find((c) => c.que === f.dependeDe && c.tiene === f.tiene)
    if (!oc) return true
    if (!oc.detiene.includes(f.que)) oc.detiene.push(f.que)
    return false
  })
}

/** «Detrás espera RQ-0011-2026.», «Detrás esperan RQ-0011-2026 y RQ-0013-2026.» */
export function loQueDetiene(detiene: readonly string[]): string | null {
  if (detiene.length === 0) return null
  return `Detrás ${detiene.length === 1 ? 'espera' : 'esperan'} ${enumerar(detiene)}.`
}

/**
 * El nombre de un responsable detrás de «de»: «de Logística», «del proveedor».
 * Casi todos son nombres de área y van como están; los que traen su artículo
 * («El proveedor», «El área que lo pidió») lo llevan en minúscula dentro de la
 * frase, y «de el» se junta.
 */
export function deQuien(nombre: string): string {
  const limpio = nombre.trim()
  if (/^El\s/u.test(limpio)) return `del ${limpio.slice(2).trimStart()}`
  if (/^(La|Los|Las)\s/u.test(limpio)) return `de ${limpio[0].toLowerCase()}${limpio.slice(1)}`
  return `de ${limpio}`
}

/**
 * Lo que oye, en un renglón del resumen por responsable, quien usa lector de
 * pantalla: una frase entera y en su orden, quién, si no tiene cuenta, cuántos
 * pendientes y desde cuándo espera el más antiguo. Empieza por el nombre que se
 * ve, para quien pide el enlace por voz. Los días, con las palabras de
 * `DiasEnEspera` («desde hoy», «desde hace 3 días»).
 */
export function loQueSeOyeDelResponsable(a: Pick<AreaEntreAreas, 'nombre' | 'sinCuenta' | 'masAntiguo'> & { cantidad: number }): string {
  const quien = `${a.nombre.trim()}${a.sinCuenta ? ', sin cuenta activa' : ''}`
  const cuantos = a.cantidad === 1 ? '1 pendiente' : `${a.cantidad} pendientes`
  if (a.masAntiguo === null) return `${quien}: ${cuantos}`
  const desde = a.masAntiguo <= 0 ? 'desde hoy' : a.masAntiguo === 1 ? 'desde hace 1 día' : `desde hace ${a.masAntiguo} días`
  return `${quien}: ${cuantos}; ${a.cantidad === 1 ? 'espera' : 'el más antiguo espera'} ${desde}`
}

/** Las filas de un responsable, por su nombre: como las junta `agruparPorArea`, sin mirar mayúsculas ni espacios de más. */
export function filasDelArea<F extends Pick<FilaEntreAreas, 'tiene'>>(filas: readonly F[], nombre: string): F[] {
  const k = llave(nombre)
  return filas.filter((f) => llave(f.tiene) === k)
}

/** El ancla de la tarjeta de un área: «area-conductor-de-logistica». */
export function claveDeArea(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `area-${limpio || 'sin-nombre'}`
}

const hora = (h: string | null) => (h ? Date.parse(h) : Infinity)

/**
 * Las filas por el área que las tiene. Dentro, la que más espera primero (sin
 * hora, al final). Las áreas, de la que más lleva detenida a la que menos: lo
 * que primero necesita verse, arriba.
 */
export function agruparPorArea(filas: readonly FilaEntreAreas[]): AreaEntreAreas[] {
  const grupos = new Map<string, FilaEntreAreas[]>()
  for (const f of filas) {
    const k = llave(f.tiene)
    grupos.set(k, [...(grupos.get(k) ?? []), f])
  }
  const usadas = new Map<string, number>()
  const areas = [...grupos.values()].map((delArea): AreaEntreAreas => {
    const ordenadas = [...delArea].sort((a, b) => hora(a.desde) - hora(b.desde) || a.que.localeCompare(b.que, 'es', { numeric: true }))
    const dias = ordenadas.flatMap((f) => (f.dias === null ? [] : [f.dias]))
    return {
      clave: claveDeArea(ordenadas[0].tiene),
      nombre: ordenadas[0].tiene,
      filas: ordenadas,
      masAntiguo: dias.length > 0 ? Math.max(...dias) : null,
      detenidos: ordenadas.filter(estaDetenida).length,
      sinCuenta: ordenadas.every((f) => f.sinCuenta),
    }
  })
  areas.sort(
    (a, b) => (b.masAntiguo ?? -1) - (a.masAntiguo ?? -1) || b.filas.length - a.filas.length || a.nombre.localeCompare(b.nombre, 'es'),
  )
  // Dos nombres que dan la misma ancla («Diseño» y «Diseno») no pueden compartirla.
  for (const a of areas) {
    const veces = usadas.get(a.clave) ?? 0
    usadas.set(a.clave, veces + 1)
    if (veces > 0) a.clave = `${a.clave}-${veces + 1}`
  }
  return areas
}

/** Lo que se dice arriba: cuánto espera, cuánto está detenido y cuál es el más antiguo. */
export function resumirTablero(areas: readonly AreaEntreAreas[]): {
  total: number
  detenidos: number
  masAntigua: FilaEntreAreas | null
} {
  const filas = areas.flatMap((a) => a.filas)
  const conDias = filas.filter((f) => f.dias !== null)
  return {
    total: filas.length,
    detenidos: filas.filter(estaDetenida).length,
    masAntigua: conDias.length > 0 ? conDias.reduce((a, b) => ((b.dias ?? 0) > (a.dias ?? 0) ? b : a)) : null,
  }
}
