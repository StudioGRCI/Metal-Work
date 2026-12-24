/**
 * Las capturas de «Cómo renovar un documento que ya venció», con la cuenta de prueba del tramitador
 * (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-renovar-un-documento-que-ya-vencio/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, o detrás de cualquier otro del tramitador. Fuera de cámara, el mismo
 * tramitador registra y cierra el SOAT del camión de reparto del año pasado, con su documento vencido
 * hace quince días (el trámite, la entidad y los PDF son inventados). En cámara lo encuentra en «Por
 * renovar», abre su renovación, la presenta y la cierra con el documento nuevo; al final abre «Registrar
 * trámite» para mostrar el que no está en el sistema, y no lo envía. Un trámite no se borra: para
 * repetirlo hace falta el banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, pdfConTexto, relojDelBanco, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const TIPO = 'SOAT'
const ASUNTO = 'SOAT del camión de reparto de la empresa'
const EXPEDIENTE = 'EXP-118-2026'
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
const enDias = (n) => {
  const d = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const soat = (nombre) => ({
  name: nombre,
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['SOAT DEL CAMION DE REPARTO', 'Documento de prueba del banco local de Metal Work.']),
})

if (Number(enLaBaseDelBanco(`select count(*) from tramites where asunto = '${ASUNTO}'`))) {
  throw new Error('El SOAT del camión de reparto ya está en el banco: rehacer el banco antes de capturar.')
}

/** Cierra el trámite de la ficha abierta con su documento. */
async function llenarElCierre(v, { fecha, hasta, archivo }) {
  if (fecha) await v.locator('input[name="fecha"]').fill(fecha)
  await v.locator('input[name="vigente_hasta"]').fill(hasta)
  await v.locator('input[type="file"]').setInputFiles(soat(archivo))
}

await relojDelBanco('10:05')
try {
  // Fuera de cámara: el SOAT del año pasado, registrado y cerrado con su documento, que ya venció.
  {
    const { pagina, ir, contexto } = await entrar('tramitador', formato)
    await ir('/tramites')
    await pagina.getByRole('button', { name: /Registrar trámite/ }).first().click()
    let v = pagina.locator(VENTANA)
    await v.waitFor()
    await v.locator('#tramite-tipo').selectOption({ label: TIPO })
    await v.locator('#tramite-asunto').fill(ASUNTO)
    await v.locator('#tramite-inicio').fill(enDias(-380))
    await v.locator('#tramite-limite').fill(enDias(-376))
    await v.locator('button[type="submit"]').click()
    await v.waitFor({ state: 'hidden', timeout: 30000 })
    const id = enLaBaseDelBanco(`select id from tramites where asunto = '${ASUNTO}'`)
    await ir(`/tramites/${id}`)
    await pagina.getByRole('button', { name: 'Cerrar con el documento final' }).click()
    v = pagina.locator(VENTANA)
    await v.waitFor()
    await llenarElCierre(v, { fecha: enDias(-380), hasta: enDias(-15), archivo: 'SOAT del año pasado.pdf' })
    await v.getByRole('button', { name: 'Cerrar el trámite' }).click()
    await v.waitFor({ state: 'hidden', timeout: 30000 })
    await contexto.close()
  }
  const viejo = enLaBaseDelBanco(`select numero from tramites where asunto = '${ASUNTO}'`)

  const { pagina, tomar: tomarEntera, ir } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador', tapar: (p) => p.locator('[data-tapar]') })
  // El expediente del trámite de la demostración tiene siete cifras seguidas: la revisión lo leería como un teléfono.
  const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{7,}\b` })
  const principal = pagina.locator('main')
  const v = pagina.locator(VENTANA)
  const campo = (nombre) => v.locator(`[name="${nombre}"]`).first().locator('xpath=ancestor::*[.//label][1]')
  const listo = () => pagina.evaluate(() => document.activeElement?.blur())
  const cabeza = principal.locator('h1')
  const queSigue = principal.locator('[data-que-sigue]')

  // 1. Trámites › «Por renovar»: el concluido cuyo documento ya venció.
  await ir('/tramites')
  const vista = principal.getByRole('link', { name: /^Por renovar/ }).first()
  await vista.waitFor()
  await tomar('01-entrada', {
    entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Trámites/ }),
    vista,
  })
  await vista.click()
  await pagina.waitForURL(/vista=por-renovar/)
  const fila = principal.locator(`tr[data-tramite="${viejo}"]`)
  await fila.waitFor()
  await pagina.mouse.move(0, 0)
  await tomar('02-por-renovar', {
    fila: cenido(fila),
    tramite: cenido(fila.locator('td').first()),
    numero: fila.getByRole('link').first(),
    vencio: cenido(fila.locator('[data-cierre]:visible')),
  })

  // 2. Su ficha: dice que le toca y con qué se renueva.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/tramites\/[0-9a-f-]{36}/)
  const renovar = principal.getByRole('button', { name: 'Renovar ahora' })
  await renovar.waitFor()
  await pagina.mouse.move(0, 0)
  await tomar('03-ficha', { queSigue: cenido(queSigue), vencio: cenido(principal.locator('[data-vigencia]')), renovar }, { arriba: cabeza })

  // 3. «Renovar ahora»: abre otro trámite, enlazado.
  await renovar.click()
  await v.waitFor()
  await listo()
  await tomar('04-renovar', {
    titulo: cenido(v.locator('h2').first().locator('xpath=..')),
    vencio: cenido(v.getByText(/^Su documento venció el/)),
    abrir: v.getByRole('button', { name: 'Abrir la renovación' }),
  })
  await v.getByRole('button', { name: 'Abrir la renovación' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  const enlace = principal.locator('[data-renovacion]')
  await enlace.waitFor({ timeout: 30000 })
  await pagina.mouse.move(0, 0)
  await tomar('05-enlazado', { renovacion: cenido(enlace), numero: enlace.getByRole('link') })

  // 4. La renovación: por iniciar, y vencida desde el día en que venció el documento.
  await enlace.getByRole('link').click()
  await principal.getByRole('button', { name: 'Actualizar' }).waitFor()
  await principal.locator('[data-plazo]').waitFor()
  await pagina.mouse.move(0, 0)
  await tomar('06-renovacion', {
    estado: cenido(principal.locator('[data-situacion]').first()),
    queSigue: cenido(queSigue),
    actualizar: principal.getByRole('button', { name: 'Actualizar' }),
  }, { arriba: cabeza })

  // 5. «Actualizar»: en trámite, con el día en que se presentó. La fecha límite no se toca.
  await principal.getByRole('button', { name: 'Actualizar' }).click()
  await v.waitFor()
  const enTramite = v.locator('input[name="estado"][value="EN_TRAMITE"]')
  await enTramite.check()
  await v.locator('input[name="expediente"]').fill(EXPEDIENTE)
  await listo()
  await tomar('07-actualizar', {
    enTramite: enTramite.locator('xpath=ancestor::label[1]'),
    expediente: campo('expediente'),
    presento: v.locator('input[name="fecha_inicio"]'),
    limite: v.locator('[data-ya-vencio]').locator('xpath=..'),
  })
  const guardar = v.getByRole('button', { name: 'Guardar' })
  await guardar.scrollIntoViewIfNeeded()
  await tomar('08-guardar', { guardar })
  await guardar.click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  const cerrarlo = principal.getByRole('button', { name: 'Cerrar con el documento final' })
  await cerrarlo.waitFor()
  await principal.locator('[data-situacion="EN_TRAMITE"]').first().waitFor({ timeout: 30000 })
  await pagina.mouse.move(0, 0)
  await tomar('09-en-tramite', { estado: cenido(principal.locator('[data-situacion]').first()), cerrar: cerrarlo }, { arriba: cabeza })

  // 6. Cerrarla con el documento nuevo, y hasta cuándo vale.
  await cerrarlo.click()
  await v.waitFor()
  await llenarElCierre(v, { hasta: enDias(365), archivo: 'SOAT nuevo.pdf' })
  await listo()
  const elegido = v.getByText('SOAT nuevo.pdf').first()
  await tomar('10-cerrar', {
    fecha: campo('fecha'),
    vigente: campo('vigente_hasta'),
    archivo: (await elegido.count()) ? cenido(elegido) : v.locator('input[type="file"]').locator('xpath=..'),
    cerrar: v.getByRole('button', { name: 'Cerrar el trámite' }),
  })
  await v.getByRole('button', { name: 'Cerrar el trámite' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  const vigencia = principal.locator('[data-vigencia="vigente"]')
  await vigencia.waitFor({ timeout: 30000 })
  await pagina.mouse.move(0, 0)
  await tomar('11-concluido', {
    estado: cenido(principal.locator('[data-situacion]').first()),
    queSigue: cenido(queSigue),
    vigente: cenido(vigencia),
    renueva: cenido(principal.locator('[data-renovacion]')),
  }, { arriba: cabeza })

  // 7. «Por renovar» ya no lo trae.
  await ir('/tramites?vista=por-renovar')
  await principal.getByText('Ningún documento por renovar').waitFor({ timeout: 20000 })
  await tomar('12-al-dia', { vacio: cenido(principal.getByText('Ningún documento por renovar').locator('xpath=..')), registrar: principal.getByRole('button', { name: /Registrar trámite/ }).first() })

  // 8. El documento que no está en el sistema se registra con el día en que venció (se muestra y no se envía).
  await principal.getByRole('button', { name: /Registrar trámite/ }).first().click()
  await v.waitFor()
  await v.locator('#tramite-tipo').selectOption({ label: 'Revisión técnica vehicular' })
  await v.locator('#tramite-asunto').fill('Revisión técnica de la camioneta de la empresa')
  await v.locator('#tramite-limite').fill(enDias(-10))
  await listo()
  await v.locator('[data-ya-vencio]').scrollIntoViewIfNeeded()
  await tomar('13-registrar', { limite: v.locator('[data-ya-vencio]').locator('xpath=..'), aviso: cenido(v.locator('[data-ya-vencio]')) })
  await pagina.keyboard.press('Escape')
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El SOAT del camión de reparto quedó renovado.`)
