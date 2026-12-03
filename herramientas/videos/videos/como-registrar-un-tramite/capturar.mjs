/**
 * Las capturas de «Cómo registrar un trámite», con la cuenta de prueba del tramitador
 * (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-tramite/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. En cámara, el tramitador registra de verdad el trámite de las
 * placas de la unidad VSC_SR_O4_11_26/45, que la demostración trae todavía sin placa: el tipo, la
 * unidad, la entidad, el expediente y sus fechas. Después, en la ficha del trámite, sube el cargo
 * (un PDF inventado que se arma aquí, `pdfConTexto`: nunca un documento real) y anota una gestión.
 * El número de expediente es inventado, y el del trámite que ya trae la demostración sale borroso.
 * El reloj del banco se pone por la mañana y vuelve a la hora real al terminar. Deja un trámite
 * más, en curso: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto, relojDelBanco, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const TIPO = 'Placas'
const UNIDAD = 'VSC_SR_O4_11_26/45' // de los datos de demostración del banco: todavía sin placa
const ASUNTO = 'Placas de rodaje de la unidad nueva'
const EXPEDIENTE = 'AAP-00412' // inventado
const GESTION = 'Se presentó el expediente en la entidad. Entregan las placas en siete días hábiles.'

/** La fecha de Lima de aquí a unos días, como la pide un campo de fecha. */
function enDias(dias) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const fecha = new Date(`${hoy}T12:00:00-05:00`)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha.toISOString().slice(0, 10)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador', tapar: (p) => p.locator('[data-tapar]') })
// El expediente del trámite de la demostración tiene siete cifras seguidas: la revisión lo leería como un teléfono.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{7,}\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const tarjetaDe = (l) => l.locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')

try {
  await relojDelBanco('09:50')

  // 1. Trámites: «Registrar trámite».
  await ir('/tramites')
  if (await principal.locator('tr[data-tramite]').filter({ hasText: ASUNTO }).count()) {
    console.error('El trámite de las placas ya está registrado: corre esta captura sobre un banco recién preparado.')
    process.exit(1)
  }
  const registrar = principal.getByRole('button', { name: /Registrar trámite/ }).first()
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Trámites/ }), registrar }, { arriba: principal.locator('h1') })

  // 2. El tipo de trámite y, si es de una unidad, cuál.
  await registrar.click()
  let ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const tipo = ventana.locator('#tramite-tipo')
  await tipo.selectOption({ label: TIPO })
  const unidad = ventana.locator('#tramite-unidad')
  await unidad.waitFor()
  await unidad.click()
  await pagina.locator('[role=listbox] [role=option]').filter({ hasText: UNIDAD }).first().click()
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('02-tipo', { tipo: campo(tipo), unidad: campo(unidad) })

  // 3. Qué se tramita y ante qué entidad.
  const asunto = ventana.locator('#tramite-asunto')
  const entidad = ventana.locator('#tramite-entidad')
  await asunto.fill(ASUNTO)
  if (!(await entidad.inputValue())) await entidad.fill('Asociación Automotriz del Perú')
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-que', { asunto: campo(asunto), entidad: campo(entidad) })

  // 4. El expediente, cuándo se presentó y la fecha límite.
  const expediente = ventana.locator('#tramite-expediente')
  const inicio = ventana.locator('#tramite-inicio')
  const limite = ventana.locator('#tramite-limite')
  await expediente.fill(EXPEDIENTE)
  await inicio.fill(enDias(0))
  await limite.fill(enDias(12))
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-fechas', { expediente: campo(expediente), inicio: campo(inicio), limite: campo(limite) })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 5. Registrado: sale con su número TR.
  const fila = principal.locator('tr[data-tramite]').filter({ hasText: ASUNTO })
  await fila.waitFor({ timeout: 20000 })
  await tomar('05-registrado', { fila }, { arriba: principal.locator('h1') })

  // 6. Su ficha: en qué va y cuántos días le quedan.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/tramites\/[0-9a-f-]{36}/)
  const estado = principal.locator('[data-situacion]').first()
  await estado.waitFor()
  await tomar('06-ficha', { estado, numero: principal.locator('h1') }, { arriba: principal.locator('h1') })

  // 7. Subir el cargo que selló la entidad.
  await principal.getByRole('button', { name: /Subir archivo/ }).first().click()
  ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const cargo = ventana.locator('input[name="clase"][value="CARGO"]').locator('xpath=ancestor::label[1]')
  await cargo.click()
  await ventana.locator('input[type=file]').setInputFiles({
    name: 'cargo-placas.pdf',
    mimeType: 'application/pdf',
    buffer: pdfConTexto(['CARGO DE PRESENTACION (documento de prueba)', `Expediente ${EXPEDIENTE}`, 'Tramite: placas de rodaje', 'Recibido en mesa de partes']),
  })
  await pagina.waitForTimeout(800)
  await pagina.evaluate(() => document.activeElement?.blur())
  const elegido = ventana.getByText('cargo-placas.pdf').first()
  await tomar('07-cargo', { clase: cargo, archivo: (await elegido.count()) ? cenido(elegido) : ventana.locator('input[type=file]').locator('xpath=..') })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const archivo = principal.locator('[data-archivo="CARGO"]').first()
  await archivo.waitFor({ timeout: 20000 })
  await tomar('08-expediente', { archivo }, { arriba: tarjetaDe(archivo) })

  // 8. Anotar la gestión: queda en la bitácora, con su fecha.
  await principal.getByRole('button', { name: /Anotar gestión/ }).first().click()
  ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const detalle = ventana.locator('textarea[name="detalle"]')
  await detalle.fill(GESTION)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('09-gestion', { detalle: campo(detalle), anotar: ventana.locator('button[type=submit]') })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })
  const gestion = principal.locator('[data-gestion]').first()
  await gestion.waitFor({ timeout: 20000 })
  await tomar('10-gestiones', { gestion }, { arriba: tarjetaDe(gestion) })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. El trámite «${ASUNTO}» quedó en curso, con su cargo y una gestión.`)
