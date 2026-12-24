import type { Tono } from '@/components/ui/etiqueta-estado'

/**
 * Adquisiciones de punta a punta: una fila por OC y por OS, de dónde salió
 * hasta si se pagó (migración 20261020170000). Aquí van los nombres de cada
 * estado y los filtros, que leen tanto la página como sus tarjetas.
 */

type Def = { etiqueta: string; tono: Tono; descripcion: string }

/** Si ya se pagó, como lo calcula `trazabilidad_de_compras()`. */
export const ESTADO_PAGO: Record<string, Def> = {
  PAGADA: { etiqueta: 'Pagada', tono: 'exito', descripcion: 'Tesorería pagó todo lo facturado.' },
  PAGO_PARCIAL: { etiqueta: 'Pagada en parte', tono: 'info', descripcion: 'Hay un pago, pero falta pagar o facturar otra parte.' },
  // La OC con boleta que Tesorería pagó directo y cuya factura, que llegó después, no tomó todo ese pago:
  // ya estaba pagada o es por menos (migración 20261020210000). No se anula nada: se pide la devolución y se
  // registra, o se descuenta de otra factura.
  PAGADA_DE_MAS: {
    etiqueta: 'Pagada de más',
    tono: 'peligro',
    descripcion:
      'Tesorería la pagó por su boleta y se pagó de más: la factura que el proveedor entregó después ya estaba pagada o es por menos, o una parte ya no va a llegar. Tesorería pide al proveedor la devolución y la registra cuando entra, o la descuenta de otra factura suya. No se anula ningún pago.',
  },
  // La OC con boleta a la que Logística anexó una factura registrada para otras OC que no alcanza también para esta.
  // La base no liga una OC con boleta a una factura ya registrada: la salida es anular el anexo o corregir el total.
  ANEXO_POR_REVISAR: {
    etiqueta: 'Anexo por revisar',
    tono: 'aviso',
    descripcion:
      'Le anexaron una factura que Contabilidad registró para otras OC y que no alcanza para esta: no se paga ni por ella ni por su boleta hasta que Logística anule ese anexo o Contabilidad corrija el total de la factura, si lo escribió mal.',
  },
  POR_PAGAR: { etiqueta: 'Por pagar', tono: 'aviso', descripcion: 'Lista para que Tesorería la pague.' },
  // La OC con boleta cuyo pago el proveedor devolvió entero (migración 20261020210000): no se le debe, como
  // dice «Devuelta» en Cuentas por pagar. No está entre las por pagar ni entre las pagadas.
  DEVUELTA: {
    etiqueta: 'Devuelta',
    tono: 'neutro',
    descripcion: 'El proveedor devolvió todo lo que Tesorería le pagó por su boleta: no se le debe. Tesorería la paga de nuevo solo si se la vuelve a cobrar.',
  },
  POR_FACTURAR: { etiqueta: 'Espera su factura', tono: 'aviso', descripcion: 'Contabilidad todavía no registra su factura.' },
  // La OC con boleta de antes de que Tesorería registrara esos pagos (migración 20261020210000).
  SIN_FACTURA: {
    etiqueta: 'Pago fuera del sistema',
    tono: 'neutro',
    descripcion:
      'Va con boleta y es de antes de que Tesorería registrara el pago de las OC con boleta: se dio por pagada fuera del sistema. Si no se pagó, Tesorería la pasa a Cuentas por pagar con «No se pagó».',
  },
  ESPERA_APROBACION: { etiqueta: 'Espera a Gerencia', tono: 'neutro', descripcion: 'No se paga hasta que Gerencia la apruebe.' },
  NO_SE_PAGA: { etiqueta: 'No se paga', tono: 'neutro', descripcion: 'Rechazada, anulada o que no llegó nada de ella.' },
}

/** Los PDF que Logística adjunta a una OC. */
export const TIPO_DOCUMENTO_COMPRA: Record<string, string> = {
  COTIZACION: 'Cotización',
  ORDEN_COMPRA: 'Orden de compra',
  ORDEN_PAGO: 'Orden de pago',
  ORDEN_SERVICIO: 'Orden de servicio',
  FACTURA: 'Factura',
  COMPROBANTE: 'Boleta, nota de venta o recibo',
  OTRO: 'Otro documento',
}

/** Los documentos de una OS (migración 20261020210000): los adjunta quien pasa `puede_adjuntar_documento_servicio`. */
export const TIPO_DOCUMENTO_SERVICIO: Record<string, string> = {
  FACTURA: 'Factura',
  BOLETA: 'Boleta',
  RECIBO: 'Recibo',
  CONTRATO: 'Contrato',
  // El control documental de la OS (pedido 17, migración 20261212140000).
  CONFORMIDAD: 'Conformidad del supervisor',
  GUIA: 'Guía de remisión',
  INFORME: 'Informe del servicio',
  OTRO: 'Otro documento',
}

/** La factura, la boleta y el recibo llevan su número; el contrato y lo demás, no. */
export const COMPROBANTES_DE_SERVICIO = ['FACTURA', 'BOLETA', 'RECIBO'] as const

/** Cómo se nombra un documento de la OS: «Factura F001-123», «Contrato». La usan el servidor y el navegador. */
export function etiquetaDocumentoServicio(d: { tipo: string; numero: string | null }) {
  const tipo = TIPO_DOCUMENTO_SERVICIO[d.tipo] ?? 'Documento'
  return d.numero ? `${tipo} ${d.numero}` : tipo
}

/**
 * Cómo se nombra una OC en una frase o en una lista. Las de antes de la serie
 * OC-…-MW no tienen número de la casa, y su referencia es la cotización o la
 * proforma del proveedor: escrita sola pasa por un número de OC (en
 * Adquisiciones › Facturas salía «OC-0001», visto en producción el 2026-10-22).
 */
export function nombreDeOc(o: { numero: string | null; referencia?: string | null }): string {
  if (o.numero) return o.numero
  const referencia = o.referencia?.trim()
  return referencia ? `OC sin número (ref. del proveedor ${referencia})` : 'OC sin número'
}

/**
 * El pago de una factura que tomó lo pagado a cuenta al proveedor (regla 24): la base lo anota con la
 * referencia «Pago a cuenta de la <OC> del <día>» (`conciliar_pago_directo`, migración 20270112100000).
 */
export function esAnticipo(referencia: string | null | undefined): boolean {
  return Boolean(referencia?.startsWith('Pago a cuenta de la '))
}

/** La OC que pagó a cuenta el anticipo: la que se ve en la pantalla y, si no, la que dice su referencia. */
export function ocDelAnticipo(p: { ordenCompraDeLaBoleta?: string | null; referencia: string | null }, nombresOc?: Map<string, string>): string {
  return (
    (p.ordenCompraDeLaBoleta && nombresOc?.get(p.ordenCompraDeLaBoleta)) ||
    p.referencia?.match(/^Pago a cuenta de la (.+?) del \d/)?.[1] ||
    'OC del proveedor'
  )
}

/**
 * Lo inverso de `nombreDeOc`, para lo que la base ya da armado con `nombre_de_oc`
 * (`ingresos_por_validar`, las compras del Costeo): el título lleva el número o
 * «OC sin número», y la referencia del proveedor va en su línea, debajo. Sin
 * esto, el título largo ocupaba tres líneas en el teléfono y partía la referencia.
 */
export function partesDeNombreDeOc(nombre: string): { numero: string | null; referencia: string | null } {
  if (!nombre.startsWith('OC sin número')) return { numero: nombre, referencia: null }
  return { numero: null, referencia: /^OC sin número \(ref\. del proveedor (.+)\)$/.exec(nombre)?.[1] ?? null }
}

/**
 * La OC como la busca el detector de facturas: por su número, y la de antes de
 * la serie por su referencia, que es lo que cita la factura del proveedor. Sin
 * esto, la factura de una OC sin número decía «menciona la OC 8602 y no está
 * entre sus OC» siendo la suya. Lleva su nombre para el aviso.
 */
export function ocParaDetector(o: { numero: string | null; referencia: string }) {
  return { numero: o.numero ?? o.referencia, referencia: o.referencia, nombre: nombreDeOc(o) }
}

/** Lo que necesitan los filtros de cada fila. */
export type FilaParaFiltrar = {
  tipo: 'OC' | 'OS'
  aprobacion: string
  con_factura: boolean | null
  facturada_entera: boolean | null
  pago: string
  recojo: string | null
  en_lista: boolean
  peso_kg: number | null
  guia: unknown
  /** Cuántos de sus documentos faltan o están en parte (`documentos_de_las_compras`, Plan 10). */
  incompletos?: number
}

/**
 * La OC que ya tiene su peso en la lista del conductor (o que él ya lleva) y
 * todavía no tiene guía de remisión: la que Contabilidad tiene que cargar. La
 * misma regla que `guias_por_emitir()`.
 */
export function guiaPorCargar(f: FilaParaFiltrar): boolean {
  if (f.tipo !== 'OC' || f.guia || f.peso_kg === null) return false
  return f.recojo === 'EN_RECOJO' || f.recojo === 'RECOGIDO' || (f.recojo === 'POR_RECOGER' && f.en_lista)
}

/** Los filtros de «En qué va»: la clave va en la URL como `situacion`. */
export const SITUACIONES = [
  { valor: 'incompletas', etiqueta: 'Incompletas' },
  { valor: 'por-aprobar', etiqueta: 'Esperan a Gerencia' },
  { valor: 'por-facturar', etiqueta: 'Esperan su factura' },
  { valor: 'por-pagar', etiqueta: 'Por pagar' },
  { valor: 'pagadas', etiqueta: 'Pagadas' },
  { valor: 'guia', etiqueta: 'Guía por cargar' },
  { valor: 'no-se-pagan', etiqueta: 'No se pagan' },
] as const
export type Situacion = (typeof SITUACIONES)[number]['valor']

export function enSituacion(f: FilaParaFiltrar, situacion: Situacion): boolean {
  switch (situacion) {
    case 'incompletas':
      return (f.incompletos ?? 0) > 0
    case 'por-aprobar':
      return f.pago === 'ESPERA_APROBACION'
    case 'por-facturar':
      // Como `compras_sin_factura()`: aprobada, con factura y sin una que la complete.
      // Y la OC con boleta a la que el proveedor entregó factura: espera que Contabilidad la registre.
      return (
        (f.tipo === 'OC' && f.con_factura === true && (f.aprobacion === 'APROBADA' || f.aprobacion === 'NO_REQUERIDA') && !f.facturada_entera &&
          // Aprobada y sin nada que pagar: la compra de la que no llegó nada.
          f.pago !== 'NO_SE_PAGA') ||
        (f.tipo === 'OC' && f.con_factura === false && f.pago === 'POR_FACTURAR')
      )
    case 'por-pagar':
      // La pagada de más también: Tesorería tiene que pedir la devolución.
      return f.pago === 'POR_PAGAR' || f.pago === 'PAGO_PARCIAL' || f.pago === 'ANEXO_POR_REVISAR' || f.pago === 'PAGADA_DE_MAS'
    case 'pagadas':
      return f.pago === 'PAGADA' || f.pago === 'PAGADA_DE_MAS'
    case 'guia':
      return guiaPorCargar(f)
    case 'no-se-pagan':
      return f.pago === 'NO_SE_PAGA'
  }
}

/** Lo que muestra la lista: una situación, todas las que siguen en pie, o todas sin excepción (al buscar). */
export type VistaDeCompras = Situacion | 'todas' | 'sin-excepcion'

/**
 * Qué se ve según la dirección. Sin `situacion` ni búsqueda, cada puesto abre en
 * lo suyo (`propia`: Contabilidad, las que esperan su factura; Tesorería, las
 * por pagar) y los demás en todas. Al buscar se busca en todas, también las
 * rechazadas y las pagadas: una orden no puede faltar por su propio número.
 */
export function vistaDeCompras(
  { pedida, busca, propia }: { pedida: string | null; busca: boolean; propia: Situacion | null },
  ofrecidas: readonly { valor: Situacion }[] = SITUACIONES,
): VistaDeCompras {
  const elegida = ofrecidas.find((s) => s.valor === pedida)
  if (elegida) return elegida.valor
  if (busca) return 'sin-excepcion'
  return pedida === 'todas' ? 'todas' : (propia ?? 'todas')
}

/** Las rechazadas y las anuladas no esperan a nadie: salen solo en su filtro y al buscar. */
export function enLaVista(f: FilaParaFiltrar, vista: VistaDeCompras): boolean {
  if (vista === 'sin-excepcion') return true
  return vista === 'todas' ? f.pago !== 'NO_SE_PAGA' : enSituacion(f, vista)
}

/**
 * Si los documentos de la orden ya no le piden nada a nadie: en la ficha del
 * teléfono van plegados con su origen. Con algo que falta, la guía por cargar, un
 * anexo por revisar o sin poder leer qué falta (`sePudoLeer`), quedan a la vista.
 */
export function documentosAlDia(
  f: FilaParaFiltrar & { papeles: readonly DocumentoDeLaCompra[]; comprobantes: number },
  sePudoLeer: boolean,
): boolean {
  if (!sePudoLeer || guiaPorCargar(f) || f.pago === 'ANEXO_POR_REVISAR' || documentosQueFaltan(f.papeles).length > 0) return false
  const aprobada = f.aprobacion === 'APROBADA' || f.aprobacion === 'NO_REQUERIDA'
  if (f.tipo !== 'OC' || !aprobada) return true
  // Lo mismo que dicen sus líneas «Falta facturar» y «Falta la boleta».
  return f.con_factura === false ? f.comprobantes > 0 || f.pago === 'SIN_FACTURA' : Boolean(f.facturada_entera)
}

/**
 * Por qué Adquisiciones no ofrece «Anular» la factura que Logística anexó a una
 * OC con boleta, con la misma regla de `anular_documento_compra` (migración
 * 20261020210000): la factura que alcanza para esa OC, si ya se pagó ella o la
 * OC directo. Anulado el anexo, nada ataba los dos caminos y la compra se pagaba
 * otra vez. `neto` es lo pagado por la boleta menos lo que el proveedor
 * devolvió: devuelto todo, la boleta no aportó nada. Al administrador del
 * sistema no se le aplica.
 */
export function bloqueoDelAnexo(
  oc: { con_factura: boolean | null; neto: number },
  anexo: { tipo: string; factura?: { numero: string; estado: string; alcanza: boolean; pagado: number } | null },
  /** Si esa factura tomó algo de lo que se pagó por la boleta de esta OC. */
  tomoDeLaBoleta: boolean,
): string | null {
  const factura = anexo.factura
  if (anexo.tipo !== 'FACTURA' || oc.con_factura !== false || !factura?.alcanza) return null
  if (factura.pagado <= 0 && oc.neto <= 0) return null
  // En el orden de la base: la que tomó el pago por la boleta, la que tiene pagos, el borrador que lo tomaría y la de otra moneda.
  const motivo = tomoDeLaBoleta
    ? `la factura ${factura.numero} tomó lo que Tesorería pagó por la boleta`
    : factura.pagado > 0
      ? `la factura ${factura.numero} ya tiene pagos`
      : factura.estado === 'BORRADOR'
        ? `la OC ya se pagó por su boleta y la factura ${factura.numero}, al registrarla, toma ese pago`
        : `la OC ya se pagó por su boleta y la factura ${factura.numero} ya está registrada`
  return `No se anula: ${motivo}. Si el número está mal, Contabilidad corrige la factura; si no es de esta OC, la anula el administrador del sistema.`
}

/**
 * Lo que dice la ventana «Anular» del anexo por revisar: la factura registrada
 * es de otras OC y no alcanza también para esta, así que lo más
 * probable es que el anexo esté mal. No se manda a nadie a «ligar» la OC a la
 * factura: `corregir_factura_compra` no acepta una OC con boleta, y el anexo por
 * revisar no se paga por ningún lado mientras siga. Si la factura ya tiene
 * pagos y sí incluía esta OC (un descuento grande, una factura parcial), se
 * anula igual y Tesorería paga por la boleta solo lo que la factura no cubrió,
 * o pide la devolución si ya la pagó (octava auditoría). Anulado, la OC con
 * pagos directos sigue con ellos; la que no tiene, se paga por su boleta (no
 * «vuelve a pagarse»: se leía como pagarla otra vez).
 */
export function anexoPorRevisarAlAnular(
  oc: { nombre: string; pagos: unknown[] },
  factura: { numero: string; estado: string; alcanza: boolean; pagado: number },
): string | null {
  if (factura.estado !== 'REGISTRADA' || factura.alcanza) return null
  const queda = oc.pagos.length > 0 ? 'la OC sigue con su pago directo' : 'la OC se paga por su boleta'
  const base = `La factura ${factura.numero}, que Contabilidad registró para otras OC, no alcanza para esta: lo más probable es que el anexo esté mal. Anúlalo y ${queda}. No se borra: queda tachado en la ${oc.nombre} con su PDF, el motivo, quién y cuándo.`
  if (factura.pagado > 0) {
    return `${base} Si la factura sí incluía esta OC, anúlalo igual: Tesorería recibe el aviso, paga por la boleta solo lo que la factura no cubrió o pide la devolución si ya la pagó. El sistema no deja ligar una OC con boleta a una factura ya registrada.`
  }
  return `${base} Si es de otra OC, después se anexa a la buena; si Contabilidad escribió mal su total, que lo corrija y el anexo deja de estar por revisar.`
}

/**
 * Los documentos que lleva cada OC y cada OS, como los da
 * `documentos_de_las_compras()` (migración 20261126480000, Plan 10). Cada uno
 * dice cómo se nombra cuando falta, cuando está a medias y cuando ya está.
 */
export const DOCUMENTO_DE_COMPRA: Record<
  string,
  { nombre: string; falta: string; enParte: string; esta: string; porRegistrar?: (numeros: string | null) => string }
> = {
  // POR_REGISTRAR: el papel está, falta registrarlo (la factura que anexó Logística o quedó en borrador).
  FACTURA: {
    nombre: 'Factura',
    falta: 'Falta la factura',
    enParte: 'Facturada en parte',
    esta: 'Factura',
    porRegistrar: (n) => (n ? `Factura ${n} por registrar` : 'Factura por registrar'),
  },
  BOLETA: {
    nombre: 'Boleta, nota de venta o recibo',
    falta: 'Falta la boleta, nota de venta o recibo',
    enParte: 'Boleta en parte',
    esta: 'Boleta o factura',
    // Solo el borrador de Contabilidad, sin PDF adjunto: está, falta registrarlo.
    porRegistrar: (n) => (n ? `Comprobante ${n} por registrar` : 'Comprobante por registrar'),
  },
  COMPROBANTE: {
    nombre: 'Factura, boleta o recibo',
    falta: 'Falta la factura, boleta o recibo',
    enParte: 'Comprobante en parte',
    esta: 'Comprobante',
    // Tesorería anotó su número al pagar; falta adjuntar el PDF.
    porRegistrar: (n) => (n ? `Falta el PDF del comprobante ${n} (anotado al pagar)` : 'Falta el PDF del comprobante (anotado al pagar)'),
  },
  GUIA: { nombre: 'Guía de remisión', falta: 'Falta la guía de remisión', enParte: 'Guía de remisión en parte', esta: 'Guía de remisión' },
  DETRACCION: {
    nombre: 'Detracción',
    falta: 'Falta depositar la detracción',
    enParte: 'Detracción depositada en parte',
    esta: 'Detracción depositada',
  },
  NOTA_CREDITO: {
    nombre: 'Nota de crédito',
    falta: 'Falta la nota de crédito de lo devuelto',
    enParte: 'Falta la nota de crédito de otra devolución',
    esta: 'Nota de crédito',
  },
}

/** El orden en que se leen, el mismo en la pantalla y en el Excel. */
export const ORDEN_DE_DOCUMENTOS = ['FACTURA', 'BOLETA', 'COMPROBANTE', 'GUIA', 'DETRACCION', 'NOTA_CREDITO'] as const

export type SituacionDeDocumento = 'ESTA' | 'EN_PARTE' | 'POR_REGISTRAR' | 'FALTA'
export type DocumentoDeLaCompra = {
  documento: string
  situacion: SituacionDeDocumento
  desde: string | null
  dias: number | null
  numeros: string | null
}

/** Lo que dice un documento en una línea: «Falta la factura», «Guía de remisión T001-12». */
export function textoDelDocumento(d: Pick<DocumentoDeLaCompra, 'documento' | 'situacion' | 'numeros'>): string {
  const def = DOCUMENTO_DE_COMPRA[d.documento] ?? { nombre: d.documento, falta: `Falta: ${d.documento}`, enParte: d.documento, esta: d.documento }
  if (d.situacion === 'FALTA') return def.falta
  if (d.situacion === 'POR_REGISTRAR') return def.porRegistrar ? def.porRegistrar(d.numeros) : `${def.nombre} por registrar`
  if (!d.numeros) return d.situacion === 'EN_PARTE' ? def.enParte : def.esta
  // La detracción no tiene número propio: lo que se anota es la operación del depósito.
  const numeros = d.documento === 'DETRACCION' ? `(operación ${d.numeros})` : d.numeros
  if (d.situacion === 'ESTA') return `${def.esta} ${numeros}`
  // La nota a medias es la de otra devolución de la misma OC: lo que ya está va entre paréntesis.
  return d.documento === 'NOTA_CREDITO' ? `${def.enParte} (ya está la ${numeros})` : `${def.enParte} · ${numeros}`
}

/** Los que faltan o están a medias, el más antiguo primero. */
export function documentosQueFaltan<T extends DocumentoDeLaCompra>(docs: readonly T[]): T[] {
  return docs
    .filter((d) => d.situacion !== 'ESTA')
    .sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1) || ORDEN_DE_DOCUMENTOS.indexOf(a.documento as never) - ORDEN_DE_DOCUMENTOS.indexOf(b.documento as never))
}

/**
 * Los filtros de la lista de Adquisiciones que la ruta del Excel devuelve si el
 * archivo no sale (Plan 10): vuelve a la misma lista con el aviso. Aquí y no en el
 * formulario, que es del navegador: una constante de un archivo `'use client'` no
 * llega como tal a la pantalla del servidor.
 */
export const FILTROS_QUE_VUELVEN = ['q', 'tipo', 'situacion', 'pagina'] as const
