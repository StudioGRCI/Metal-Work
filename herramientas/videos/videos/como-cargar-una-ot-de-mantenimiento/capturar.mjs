/**
 * Las capturas de «Cómo cargar una OT de mantenimiento», con la cuenta de prueba de Mantenimiento
 * (`mantenimiento.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-una-ot-de-mantenimiento/capturar.mjs horizontal
 *
 * La demostración no trae ninguna OT de mantenimiento, así que antes hay tres pasos de otros puestos,
 * que aquí se dan fuera de cámara y con la cuenta de cada uno: Administración registra la OT de
 * mantenimiento de una unidad de la demostración (el número y el PDF son inventados), Gerencia la
 * aprueba y Requerimientos registra el ingreso del vehículo. En cámara, Mantenimiento le carga de
 * verdad lo suyo: pide el material con un RQ que ya lleva el N.º de la OT, y sube el reporte del día
 * con la tarea, el avance y las horas de su gente. Las fotos son ilustraciones que se dibujan aquí
 * (`fotoDePrueba`). El reloj del banco se pone a la hora de cada paso y vuelve a la hora real al
 * terminar. Deja la OT, su RQ y su reporte: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, fotoDePrueba, formatoPedido, pdfConTexto, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '9302' // inventado: una OT que la demostración no usa
const OT = `${NUMERO}-2026`
const CLIENTE = 'CARLOS MENDOZA QUISPE' // de los datos de demostración del banco
const PLACA = 'H5R-903' // su unidad en la demostración
const TRABAJO = 'Mantenimiento: cambiar las bisagras de la compuerta y engrasar el sistema de volteo.'
const JUSTIFICACION = 'Bisagras nuevas para la compuerta posterior: las que trae están vencidas.'
const INSUMO = { busca: 'bisagra para puerta rebatible', cantidad: '2' }
const ASUNTO = 'Cambio de bisagras de la compuerta'
const DESCRIPCION = 'Se retiraron las bisagras vencidas y se presentaron las nuevas. Falta soldar y engrasar el volteo.'
const TAREA = 'Cambio de bisagras de la compuerta posterior'
const AVANCE = '40'
const HORAS = '6'

/** Fuera de cámara: lo que hacen Administración, Gerencia y Requerimientos antes de que le toque a Mantenimiento. */
async function dejarLaOtConSuVehiculoEnLaPlanta() {
  await relojDelBanco('08:10')
  const administracion = await entrar('administracion')
  let p = administracion.pagina
  await administracion.ir('/ordenes')
  await p.locator('main h1').waitFor()
  let orden = await p.locator('main a[href^="/ordenes/"]').filter({ hasText: OT }).first().getAttribute('href').catch(() => null)
  if (!orden) {
    await administracion.ir('/ordenes/nueva')
    await p.locator('#cliente_id').click()
    await p.getByRole('option', { name: new RegExp(CLIENTE) }).click()
    await p.locator('#unidad_id').click()
    await p.getByRole('option', { name: new RegExp(PLACA) }).click()
    await p.locator('#tipo_trabajo').selectOption({ label: 'Mantenimiento' })
    await p.locator('#descripcion').fill(TRABAJO)
    await p.locator('#fecha_entrega_comprometida').fill(enDias(7))
    // El video es de la OT que sube el PDF de su papel; la orden nueva nace «en el sistema».
    await p.locator('input[name="modo"][value="papel"]').check()
    await p.locator('#numero').fill(NUMERO)
    await p.locator('#pdf_orden').setInputFiles({
      name: `OT ${OT}.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfConTexto([`ORDEN DE TRABAJO N ${OT} (documento de prueba)`, 'Banco local de Metal Work: no es una orden real.']),
    })
    await p.getByText(`OT ${OT}.pdf`).first().waitFor()
    await p.getByRole('button', { name: 'Registrar orden' }).click()
    await p.waitForURL(/ordenes\/[0-9a-f-]{36}/, { timeout: 60000 })
    orden = new URL(p.url()).pathname
    console.log(`  fuera de cámara: Administración registró la OT ${OT}`)
  }
  await administracion.contexto.close()

  const gerencia = await entrar('gerencia')
  p = gerencia.pagina
  await gerencia.ir(orden)
  await p.locator('main h1').waitFor()
  const aprobar = p.locator('main').getByRole('button', { name: 'Aprobar orden' })
  if (await aprobar.count()) {
    await aprobar.click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.getByRole('button', { name: 'Aprobar orden' }).click()
    await p.locator('main').getByText('Mantenimiento por terminar').first().waitFor({ timeout: 30000 })
    console.log('  fuera de cámara: Gerencia aprobó la OT')
  }
  await gerencia.contexto.close()

  await relojDelBanco('08:40')
  const requerimientos = await entrar('requerimientos')
  p = requerimientos.pagina
  await requerimientos.ir('/vehiculos')
  await p.getByRole('button', { name: 'Registrar ingreso' }).first().waitFor()
  if (!(await p.locator('main tr').filter({ hasText: OT }).count())) {
    await p.getByRole('button', { name: 'Registrar ingreso' }).first().click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.locator('#veh-motivo').selectOption({ label: 'Mantenimiento' })
    await ventana.locator('#veh-orden').click()
    await p.locator('[role=listbox] [role=option]').filter({ hasText: OT }).click()
    await ventana.locator('#veh-obs').fill('Llega por sus medios. La compuerta posterior no cierra bien.')
    await ventana.locator('input[type=file]').first().setInputFiles({ name: 'ingreso-1.png', mimeType: 'image/png', buffer: fotoDePrueba() })
    await p.waitForTimeout(1500)
    await ventana.getByRole('button', { name: 'Registrar ingreso' }).click()
    await ventana.waitFor({ state: 'hidden', timeout: 60000 })
    console.log('  fuera de cámara: Requerimientos registró el ingreso del vehículo')
  }
  await requerimientos.contexto.close()
}

/** La fecha de Lima de aquí a unos días, como la pide un campo de fecha. */
function enDias(dias) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const fecha = new Date(`${hoy}T12:00:00-05:00`)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha.toISOString().slice(0, 10)
}

try {
  await dejarLaOtConSuVehiculoEnLaPlanta()
  await relojDelBanco('14:30')

  const { pagina, ir, tomar } = await abrir({
    video: import.meta.url,
    formato,
    cuenta: 'mantenimiento',
    // Las medidas de los materiales del catálogo («3/8 x 4», «1/2"») las lee la revisión como importes.
    tapar: (p) => p.locator('[role="listbox"] [role="option"]').filter({ hasText: /\d\/\d|\d[.,]\d/ }),
  })
  const menu = pagina.locator('nav[aria-label="Menú principal"]')
  const principal = pagina.locator('main')
  const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

  // 1. Las OT de mantenimiento: la tarjeta de cada una.
  await ir('/mantenimiento')
  const tarjeta = principal.locator(`[data-ot-de-mantenimiento="${OT}"]`)
  await tarjeta.waitFor({ timeout: 20000 })
  if (await tarjeta.locator('[data-rq-de-la-ot]').count()) {
    console.error(`La OT ${OT} ya tiene su RQ: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /OT de mantenimiento/ }), tarjeta }, { arriba: principal.locator('h1') })

  // 2. Qué hay que hacer, y si el vehículo ya está en la planta.
  const queHacer = tarjeta.getByText('Qué hay que hacer', { exact: true }).locator('xpath=..')
  const vehiculo = tarjeta.locator('[data-vehiculo]')
  await tomar('02-ot', { que: queHacer, vehiculo: cenido(vehiculo), entrega: cenido(tarjeta.locator('[data-entrega]')) }, { arriba: tarjeta })

  // 3. El material se pide con un RQ: el N.º de la OT ya viene puesto.
  const nuevoRq = tarjeta.getByRole('button', { name: 'Nuevo RQ' })
  await tomar('03-nuevo-rq', { nuevo: nuevoRq }, { arriba: tarjeta })
  await nuevoRq.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const justificacion = ventana.locator('#rq-justificacion')
  await justificacion.fill(JUSTIFICACION)
  await justificacion.blur()
  const para = ventana.getByText('Para', { exact: true }).locator('xpath=..')
  await tomar('03-justificacion', { para, justificacion })

  // 4. El insumo del catálogo de Almacén, y la cantidad.
  const insumo = ventana.locator('[id^="rq-mat-"]').first()
  const cantidad = ventana.locator('[id^="rq-cant-"]').first()
  await insumo.click()
  await pagina.keyboard.type(INSUMO.busca, { delay: 15 })
  const lista = pagina.locator('[role="listbox"]')
  await lista.locator('[role="option"]').first().waitFor()
  await lista.locator('[role="option"]').first().click()
  await cantidad.fill(INSUMO.cantidad)
  await cantidad.blur()
  await tomar('04-insumo', { insumo, cantidad })
  const registrar = ventana.getByRole('button', { name: 'Registrar y mandar a Requerimientos' })
  await registrar.scrollIntoViewIfNeeded()
  await tomar('04-registrar', { registrar })
  await registrar.click()
  const aviso = pagina.locator('[role="status"]').filter({ hasText: /RQ-\d{4}-\d{4}/ }).first()
  await aviso.waitFor({ timeout: 20000 })
  const rq = (await aviso.innerText()).match(/RQ-\d{4}-\d{4}/)[0]
  await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})

  // 5. El RQ queda en la tarjeta de la OT.
  await ir('/mantenimiento')
  const delRq = tarjeta.locator(`[data-rq-de-la-ot="${rq}"]`)
  await delRq.waitFor({ timeout: 20000 })
  await tomar('05-rq', { rq: delRq }, { arriba: tarjeta })

  // 6. El reporte del día: el código de la OT ya viene puesto.
  const reportar = tarjeta.getByRole('link', { name: /Reportar el día/ })
  await tomar('06-reportar', { reportar }, { arriba: tarjeta })
  await reportar.click()
  await pagina.waitForURL(/reportes-diarios\/nuevo/)
  await pagina.fill('#rd-asunto', ASUNTO)
  await pagina.fill('#rd-descripcion', DESCRIPCION)
  await principal.locator('h1').first().click()
  const codigo = principal.locator('input[placeholder="Escribe parte del código"]').first()
  await tomar('07-reporte', { asunto: campo(pagina.locator('#rd-asunto')), descripcion: campo(pagina.locator('#rd-descripcion')) }, { arriba: pagina.locator('#rd-fecha') })
  await tomar('07-codigo', { codigo: campo(codigo) }, { arriba: codigo })

  // 7. La tarea, cuánto avanzó y las horas de cada persona.
  await pagina.locator('#rd-sobre-codigo-1-trabajo-1').click()
  await pagina.locator('#rd-sobre-codigo-1-trabajo-1-lista [role=option]').filter({ hasText: 'Tarea nueva' }).click()
  await pagina.fill('#rd-trabajo-codigo-1-trabajo-1', TAREA)
  await pagina.fill('#rd-avance-codigo-1-trabajo-1', AVANCE)
  const persona = pagina.locator('[aria-label="Personal del trabajo 1: persona 1"]')
  await persona.click()
  await pagina.locator('[role=listbox] [role=option]').first().click()
  const horas = pagina.getByLabel('Personal del trabajo 1: horas de la persona 1')
  await horas.fill(HORAS)
  await principal.locator('h1').first().click()
  await tomar(
    '08-trabajo',
    { tarea: campo(pagina.locator('#rd-trabajo-codigo-1-trabajo-1')), avance: campo(pagina.locator('#rd-avance-codigo-1-trabajo-1')) },
    { arriba: pagina.locator('#rd-sobre-codigo-1-trabajo-1') },
  )
  await tomar('08-gente', { persona, horas }, { arriba: persona })

  // 8. Subir el reporte: queda como el último de la OT.
  await pagina.fill('#rd-plan-siguiente', 'Seguir con lo que falta del mismo trabajo.')
  await pagina.locator('#rd-plan-siguiente').blur()
  const subir = pagina.getByRole('button', { name: 'Subir reporte' })
  await subir.scrollIntoViewIfNeeded()
  await tomar('09-subir', { subir })
  await subir.click()
  await pagina.getByText(/Reporte subido/).first().waitFor({ timeout: 30000 })
  await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/)
  await ir('/mantenimiento')
  const ultimo = tarjeta.locator('[data-ultimo-reporte]')
  await ultimo.waitFor({ timeout: 20000 })
  await tomar('10-tarjeta', { ultimo: cenido(ultimo), rq: delRq }, { arriba: tarjeta })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. La OT ${OT} quedó con su RQ y su reporte del día.`)
