/**
 * Lo INVENTADO de los videos de las órdenes de trabajo de Administración (PR 389, 391, 392, 401, 406
 * y 435), en el banco local. Los que siguen a «Cómo crear la OT en el sistema» usan la misma OT: la
 * segunda unidad de la cotización 9583-2026 de la demostración. Si el video anterior no corrió, el
 * que sigue hace fuera de cámara lo que falta, siempre con la cuenta del puesto que lo hace (nunca
 * ADMIN).
 */
import { randomUUID } from 'node:crypto'

import { enLaBaseDelBanco, entrar, pdfConTexto } from './captura.mjs'

export const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

/** La OT de la demostración cuyo código no tiene etapas. */
export const OT_SIN_ETAPAS = '0006-2026'

/** La cotización de la demostración, de dos unidades, que espera la OT de la segunda. */
export const COTIZACION_CON_OT_POR_CREAR = '9583-2026'
/** Cómo queda la última línea de la sección PINTURA en cada versión de la ficha. */
export const COLOR = {
  emitida: 'Acabado de pintura fina con gloss, color blanco.',
  corregida: 'Acabado de pintura fina con gloss, color azul.',
}
/** Los accesorios de la plantilla que se mueven en los videos. */
export const ACCESORIO_QUE_NO_PIDIO = 'Porta conos'
export const ACCESORIO_CON_VISTO_BUENO = 'Porta pico y porta pala'
export const ACCESORIO_NUEVO = 'Toldo de lona con estructura'

/** La venta inventada a la que pasa la unidad en «Cómo cambiar de cliente la unidad de una OT». */
export const OTRA_VENTA = { numero: '9705-2026', cliente: 'CONSTRUCTORA DEL SUR E.I.R.L.', total: 91000 }
export const CLIENTE_DE_ANTES = 'TRANSPORTES ANDINOS S.A.C.'
export const MOTIVO_DEL_CAMBIO = 'El cliente nuevo la necesita antes, y el primero acepta esperar la siguiente.'

/** El RUC y el teléfono de los clientes de la demostración, y todo importe: ninguno es de estas tareas. */
export const LO_QUE_NO_SE_MUESTRA = String.raw`(?:S\/|US\$)\s?-?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\.\d{2,3}\b|\b\d{7,}\b|\(\d{2}\)\s?\d{3}-\d{4}`

const texto = (v) => `'${String(v).replace(/'/g, "''")}'`

/** El día de hoy en Lima más `dias`, como lo pide un campo de fecha. */
export function enUnMes(dias = 30) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const d = new Date(`${hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/**
 * Una sentencia con la sesión de un puesto y el RLS puesto, para el paso de otro puesto que no tiene
 * pantalla en el camino del video. Devuelve lo que contesta la última consulta.
 */
export function comoPuesto(puesto, sentencia) {
  const id = enLaBaseDelBanco(`select id from public.usuarios where correo = '${puesto}.local@metalwork.test'`)
  if (!id) throw new Error(`El banco no tiene la cuenta de ${puesto}.`)
  const salida = enLaBaseDelBanco(`begin;
    select set_config('request.jwt.claim.sub', '${id}', true), set_config('request.jwt.claim.role', 'authenticated', true),
           set_config('request.jwt.claims', '{"sub":"${id}","role":"authenticated"}', true);
    set local role authenticated;
    ${sentencia};
    commit`)
  // El primer renglón es el de `set_config`.
  return salida.split('\n').slice(1).join('\n').trim()
}

/** El supervisor de Producción reporta hoy el avance de la unidad de ese código. */
export function reportarElAvance(codigo, { avance, trabajo, titulo, detalle }) {
  const persona = enLaBaseDelBanco(
    "select t.id from public.trabajadores t join public.areas a on a.id = t.area_id where a.codigo = 'PRD' and t.activo order by t.nombres limit 1",
  )
  const trabajos = JSON.stringify([{ descripcion: trabajo, avance, personal: [{ trabajador_id: persona, horas: 1 }] }])
  comoPuesto(
    'sup.prd',
    `select public.registrar_reporte_diario('${randomUUID()}'::uuid, (now() at time zone 'America/Lima')::date, ${texto(codigo)}, ${texto(titulo)}, ${texto(detalle)}, ${texto(trabajos)}::jsonb, null, null)`,
  )
}

/** El supervisor de Producción reporta hoy la unidad de ese código al 100 %. */
export const reportarAlCien = (codigo) =>
  reportarElAvance(codigo, { avance: 100, trabajo: 'Armado y acabado de la unidad', titulo: 'Unidad terminada', detalle: 'Se terminó la unidad.' })

/** La OT hecha en el sistema que siguen los videos: la segunda unidad de la 9583-2026. `null` si todavía no está. */
export function laOtDeLaTolva() {
  const fila = enLaBaseDelBanco(
    `select o.id, o.numero, u.codigo_interno
       from public.ot_emitidas_en_sistema e join public.ordenes_trabajo o on o.id = e.orden_id
       join public.unidades u on u.id = o.unidad_id
       join public.tipos_carroceria t on t.id = o.tipo_carroceria_id
      where o.estado <> 'ANULADA' and t.nombre = 'Tolva volquete · piso semicircular' order by o.creado_en limit 1`,
  )
  if (!fila) return null
  const [id, numero, codigo] = fila.split('|')
  return { id, numero, codigo }
}

/** La línea del color en la sección PINTURA de la ficha que se edita. */
export const lineaDelColor = (pintura) => pintura.locator('textarea').last()

/** La fila del accesorio con esa descripción: va en un campo, así que se busca por su valor. */
export async function lineaDeAccesorio(pagina, descripcion) {
  const filas = pagina.locator('[data-accesorio]')
  await filas.first().waitFor()
  const n = await filas.locator('textarea').evaluateAll((os, d) => os.findIndex((o) => o.value.trim() === d), descripcion)
  if (n < 0) throw new Error(`La ficha no tiene el accesorio «${descripcion}».`)
  return filas.nth(n)
}

/**
 * Pone un lugar de la página a `borde` px de arriba, para la OT: sus pestañas se quedan pegadas bajo
 * la barra y tapan lo que `arriba` de `tomar` deja a 76 px.
 */
export async function alBorde(lugar, borde = 128) {
  await lugar.evaluate((el, borde) => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - borde)), borde)
}

/** Administración llena la pantalla «Crear la OT» de la segunda unidad y la emite, como en su video. */
export async function asegurarLaOtDeLaTolva(formato) {
  const ya = laOtDeLaTolva()
  if (ya) return ya
  const { pagina, ir, contexto } = await entrar('administracion', formato)
  const cotizacion = enLaBaseDelBanco(`select id from public.cotizaciones_pdf where numero = '${COTIZACION_CON_OT_POR_CREAR}'`)
  await ir(`/ordenes/crear?cotizacion=${cotizacion}`)
  await pagina.locator('[data-numero-de-la-ot]').waitFor({ timeout: 30000 })
  await pagina.locator('#crear-codigo-sugerido').waitFor()
  await pagina.locator('#crear-tipo').selectOption('SEMIRREMOLQUE')
  await pagina.locator('main input[type="date"]').first().fill(enUnMes(75))
  const pintura = pagina.locator('details[data-seccion-de-ficha="PINTURA"]')
  await pintura.locator('summary').click()
  await lineaDelColor(pintura).fill(COLOR.emitida)
  await (await lineaDeAccesorio(pagina, ACCESORIO_QUE_NO_PIDIO)).getByLabel('Incluye').uncheck()
  await pagina.locator('[data-emitir-ot]').click()
  await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?creada=1/, { timeout: 60000 })
  await contexto.close()
  const ot = laOtDeLaTolva()
  if (!ot) throw new Error('La OT no quedó en el banco.')
  console.log(`  fuera de cámara: Administración creó la OT ${ot.numero} (${ot.codigo})`)
  return ot
}

/** En qué versión va la ficha de una OT: 1, la que se emitió; cada corrección y cada cambio suma una. */
export const versionDeLaFicha = (id) =>
  Number(enLaBaseDelBanco(`select coalesce(max(version), 1) from public.ot_ficha_correcciones where orden_id = '${id}'`))

/** Ventas sube la cotización de otro cliente, de la misma carrocería, y Gerencia la aprueba. */
export async function asegurarLaOtraVenta(formato) {
  if (enLaBaseDelBanco(`select count(*) from public.cotizaciones_pdf where numero = '${OTRA_VENTA.numero}'`) !== '0') return
  const ventas = await entrar('ventas', formato)
  await ventas.ir('/cotizaciones/pdf')
  await ventas.pagina.getByRole('button', { name: 'Subir cotización' }).click()
  const ventana = ventas.pagina.getByRole('dialog')
  await ventana.waitFor()
  const campo = (id) => ventana.locator(`#cot-${id}`)
  await campo('archivo').setInputFiles({
    name: `Cotización ${OTRA_VENTA.numero}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfConTexto([
      `COTIZACION N° ${OTRA_VENTA.numero.replace('-', '- ')}`,
      `Señores : ${OTRA_VENTA.cliente}`,
      'SEMIRREMOLQUE TOLVA VOLQUETE - PISO SEMICIRCULAR',
      'CANTIDAD : 01 UNIDAD',
      `TOTAL S/ ${OTRA_VENTA.total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      'PRECIO INCLUYE IGV',
      'Documento de prueba del banco local de Metal Work.',
    ]),
  })
  await ventana.locator('[role="status"]').filter({ hasText: /Leído del archivo|No se/ }).waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await campo('moneda').inputValue())) await campo('moneda').selectOption('PEN')
  if (!(await campo('igv').inputValue())) await campo('igv').selectOption('si')
  if (!(await campo('forma-pago').inputValue())) await campo('forma-pago').fill('50 % de adelanto y 50 % contra entrega')
  if (!(await campo('monto').inputValue())) await campo('monto').fill(OTRA_VENTA.total.toFixed(2))
  await campo('cliente').selectOption({ label: OTRA_VENTA.cliente })
  await campo('carroceria').selectOption({ label: 'Tolva volquete · piso semicircular' })
  await ventana.getByRole('button', { name: 'Subir y mandar a Gerencia' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  await ventas.contexto.close()

  const gerencia = await entrar('gerencia', formato)
  await gerencia.ir('/cotizaciones/pdf?estado=POR_REVISAR')
  const suya = gerencia.pagina.locator('li[id]', { hasText: OTRA_VENTA.numero }).first()
  await suya.getByRole('button', { name: 'Aprobar', exact: true }).click()
  await suya.getByText(/Falta que Administración/).waitFor({ timeout: 30000 })
  await gerencia.contexto.close()
  console.log(`  fuera de cámara: Ventas subió la ${OTRA_VENTA.numero} de ${OTRA_VENTA.cliente} y Gerencia la aprobó`)
}

/** El último cambio de cliente de una OT, o vacío si no tuvo ninguno. */
export const cambioDeCliente = (id) =>
  enLaBaseDelBanco(`select id from public.ot_cambios_de_cliente where orden_id = '${id}' order by creado_en desc limit 1`)

/** Llena «Cambiar de cliente» con la otra venta, sin enviarla. */
export async function llenarElCambioDeCliente(ventana) {
  const venta = ventana.locator('#cambio-venta')
  const opcion = await venta.locator('option', { hasText: OTRA_VENTA.numero }).getAttribute('value')
  await venta.selectOption(opcion)
  await ventana.locator('#cambio-fecha').fill(enUnMes(40))
  await ventana.locator('#cambio-motivo').fill(MOTIVO_DEL_CAMBIO)
  await ventana.locator('input[name="confirmar"]').check()
}

/** Administración pasa la unidad de la OT a la otra venta, como en su video. Devuelve el id del cambio. */
export async function asegurarElCambioDeCliente(formato) {
  const ot = await asegurarLaOtDeLaTolva(formato)
  if (cambioDeCliente(ot.id)) return { ot, cambio: cambioDeCliente(ot.id) }
  await asegurarLaOtraVenta(formato)
  const { pagina, ir, contexto } = await entrar('administracion', formato)
  await ir(`/ordenes/${ot.id}`)
  await pagina.locator('[data-cambiar-cliente]').click()
  const ventana = pagina.locator(VENTANA)
  await ventana.waitFor()
  await llenarElCambioDeCliente(ventana)
  await ventana.getByRole('button', { name: 'Cambiar de cliente y avisar' }).click()
  await pagina.locator('[data-franja-cambio-de-cliente="pendiente"]').waitFor({ timeout: 60000 })
  await contexto.close()
  console.log(`  fuera de cámara: Administración pasó la OT ${ot.numero} a ${OTRA_VENTA.cliente}`)
  return { ot, cambio: cambioDeCliente(ot.id) }
}

/**
 * El taller empieza la unidad: el supervisor de Producción reporta su primer avance, y Administración,
 * que lleva la ficha de taller del código, marca ahí el visto bueno de un accesorio ya montado.
 */
export async function empezarElTaller(ot, formato) {
  if (enLaBaseDelBanco(`select count(*) from public.reportes_diarios where codigo_interno = ${texto(ot.codigo)} and anulado_en is null`) === '0') {
    reportarElAvance(ot.codigo, { avance: 10, trabajo: 'Trazo y corte de la estructura', titulo: 'Trazo y corte', detalle: 'Se empezó la unidad.' })
  }
  if (enLaBaseDelBanco(`select count(*) from public.ot_accesorios where orden_id = '${ot.id}' and verificado`) === '0') {
    const { pagina, ir, contexto } = await entrar('administracion', formato)
    await ir(fichaDeTaller(ot))
    await pagina.getByRole('button', { name: `Visto bueno de ${ACCESORIO_CON_VISTO_BUENO}`, exact: true }).first().click()
    await pagina.locator('li', { hasText: ACCESORIO_CON_VISTO_BUENO }).getByText(/V°B°/).waitFor({ timeout: 30000 })
    await contexto.close()
  }
  console.log(`  fuera de cámara: Producción empezó la unidad ${ot.codigo} y un accesorio ya tiene su visto bueno`)
}

/** La ficha de taller de la unidad, en su código interno. */
export const fichaDeTaller = (ot) => `/codigos-internos/detalle?codigo=${encodeURIComponent(ot.codigo)}&vista=ficha`
