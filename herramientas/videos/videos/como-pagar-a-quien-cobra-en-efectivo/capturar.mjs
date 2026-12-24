/**
 * Las capturas de «Cómo pagar a quien cobra en efectivo», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-a-quien-cobra-en-efectivo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: usa la planilla PD-0002-2026 de la demostración, que está pagada en
 * parte. Fuera de cámara, RR. HH. abre la ficha de una de las cuatro personas que faltan y elige
 * «Efectivo» (la demostración paga a todos en su cuenta). En cámara, Tesorería ve la insignia, marca solo
 * a esa persona y le paga desde «Caja chica», con la constancia que firmó (un PDF inventado, sin DNI ni
 * teléfono). Lo de esa persona es de la demostración y se declara (`montosInventados`); los demás
 * importes y las cuentas salen borrosos. No va detrás de `como-pagar-la-planilla-diaria`, que paga a
 * los cuatro en un lote.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLANILLA = 'PD-0002-2026' // de los datos de demostración del banco
const PERSONA = 'JULIO PARI CONDORI' // una de las cuatro que faltan pagar
const DE_LA_PERSONA = 106.66
const CUENTA = 'Caja chica · soles'
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const faltan = enLaBaseDelBanco(
  `select count(*) from planilla_diaria_personas pp join planillas_diarias p on p.id = pp.planilla_id
    where p.numero = '${PLANILLA}' and pp.nombre = '${PERSONA}' and pp.pago_id is null`,
)
if (faltan !== '1') throw new Error(`${PERSONA} ya está pagado en ${PLANILLA}: rehacer el banco antes de capturar.`)

// Fuera de cámara: RR. HH. elige «Efectivo» en su ficha.
{
  const { pagina, ir, contexto } = await entrar('rrhh', formato)
  await ir('/rrhh/personal')
  await pagina.getByRole('button', { name: `Corregir la ficha de ${PERSONA}` }).first().click()
  const v = pagina.locator(VENTANA)
  await v.waitFor()
  await v.getByLabel('Efectivo').check()
  await v.getByRole('button', { name: 'Guardar la ficha' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
  await contexto.close()
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: DE_LA_PERSONA }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [DE_LA_PERSONA] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Las planillas que mandó RR. HH.
await ir('/planilla-diaria')
const enlace = pagina.locator(`main a[data-planilla="${PLANILLA}"]`)
await enlace.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Planilla diaria/ }), planilla: enlace }, { arriba: pagina.locator('main h1') })

// 2. La persona que cobra en efectivo lo dice en su renglón.
await enlace.click()
await pagina.waitForURL(/planilla-diaria\/[0-9a-f-]{36}/)
const persona = pagina.locator(`main li[data-persona="${PERSONA}"]`)
await persona.waitFor()
await quieta()
await tomar('02-persona', { persona, efectivo: cenido(persona.locator('[data-pago-efectivo]')) }, { arriba: persona })
const registrar = pagina.locator('[data-registrar-pago]')
await tomar('03-registrar', { registrar }, { arriba: pagina.locator('main h1') })

// 3. En la ventana del pago no viene marcada con los demás.
await registrar.click()
const v = pagina.locator(VENTANA)
await v.waitFor()
const campo = (nombre) => v.locator(`[name="${nombre}"]`)
const quienes = v.locator('fieldset').filter({ hasText: 'A quién le pagaste' })
const suCasilla = quienes.locator('label', { hasText: PERSONA })
await quieta()
await tomar('04-ventana', { suya: suCasilla, quienes })

// 4. Se marca solo a esa persona: sale el aviso de la constancia.
for (const casilla of await campo('personas').all()) await casilla.uncheck()
await suCasilla.locator('input').check()
const aviso = v.locator('[data-aviso-efectivo]')
await quieta()
await tomar('05-solo', { suya: suCasilla, aviso, total: cenido(quienes.getByText(/^Total marcado/)) })

// 5. La cuenta de efectivo de la caja, y como comprobante el papel que firmó.
await campo('caja_id').selectOption({ label: CUENTA })
await campo('archivo').setInputFiles({
  name: 'constancia-firmada.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['CONSTANCIA DE PAGO EN EFECTIVO (documento de prueba)', `Planilla diaria ${PLANILLA}`, 'Banco local de Metal Work: no es una constancia real.']),
})
const comprobante = v.getByText('constancia-firmada.pdf').first()
await comprobante.waitFor()
const guardar = v.getByRole('button', { name: 'Registrar el pago' })
await guardar.scrollIntoViewIfNeeded()
await quieta()
await tomar('06-datos', { cuenta: campo('caja_id'), comprobante: cenido(comprobante), guardar, dia: campo('fecha_pago') })
await guardar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })

// 6. Pagada, con su constancia; los demás siguen por pagar en su lote.
await persona.getByText(/^Pagado el/).waitFor({ timeout: 30000 })
await quieta()
await tomar('07-pagada', { persona, pagado: cenido(persona.getByText(/^Pagado el/)) }, { arriba: persona })

// 7. El egreso salió solo de «Caja chica».
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: PLANILLA }).filter({ hasText: /106\.66/ }).first()
await egreso.waitFor({ timeout: 20000 })
await tomar('08-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), egreso }, { arriba: egreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. ${PERSONA} cobró en efectivo su parte de ${PLANILLA}.`)
