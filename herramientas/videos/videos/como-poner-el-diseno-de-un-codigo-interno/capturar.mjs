/**
 * Las capturas de «Cómo poner el diseño de un código interno», con la cuenta de prueba del tramitador
 * (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-poner-el-diseno-de-un-codigo-interno/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, o detrás de cualquier otro que no le ponga diseño a FUL_CM_N3_10_26/43.
 * En cámara, el tramitador le pone a ese código un plano general en PDF (un furgón dibujado en
 * `scripts/diseno-de-prueba.mjs`, sin medidas: no es el plano de ninguna unidad). Al final entra la cuenta
 * del supervisor de Maestranza, para mostrar cómo lo ve el taller en «Planos y etapas». Un diseño puesto
 * no se borra del registro: para repetirlo hace falta el banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido } from '../../scripts/captura.mjs'
import { planoDePrueba } from '../../scripts/diseno-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración: el furgón de la OT 0003-2026

if (Number(enLaBaseDelBanco(`select count(*) from codigo_imagenes where codigo_interno = '${CODIGO}' and quitada_en is null`))) {
  throw new Error(`${CODIGO} ya tiene su diseño: rehacer el banco antes de capturar.`)
}

const { pagina, contexto, tomar, ir, cambiarA } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador' })
const plano = await planoDePrueba(contexto, 'FURGÓN DE PRUEBA')
const principal = pagina.locator('main')
const v = pagina.getByRole('dialog', { name: CODIGO })
const tarjeta = principal.locator(`li[data-codigo="${CODIGO}"]`)
const cuadro = tarjeta.locator('[data-imagen-codigo]')
/** Una imagen que ya bajó: sin esto, el cuadro sale vacío en la captura. */
const cargada = async (img) => {
  await img.waitFor({ timeout: 30000 })
  await img.evaluate((i) => (i.complete ? undefined : new Promise((ok) => { i.onload = ok; i.onerror = ok })))
  if (!(await img.evaluate((i) => i.naturalWidth))) throw new Error('El diseño no se ve en la pantalla.')
}

// 1. Diseños por código › «Sin diseño».
await ir('/tramites/disenos')
await tarjeta.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Diseños por código' }),
  sin: principal.getByRole('link', { name: /^Sin diseño/ }).first(),
}, { arriba: principal.locator('h1') })
await principal.getByRole('link', { name: /^Sin diseño/ }).first().click()
await pagina.waitForURL(/ver=sin/)
await tarjeta.waitFor()
await pagina.mouse.move(0, 0)
await tomar('02-sin-diseno', { cuadro, tarjeta }, { arriba: principal.locator('h1') })

// 2. La ventana del código: el plano general en PDF, o una imagen.
await cuadro.click()
await v.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-ventana', {
  elegir: v.getByText('Elegir imagen o PDF').locator('xpath=ancestor-or-self::label[1]'),
  consejo: cenido(v.getByText(/^Uno solo: el plano general/)),
  titulo: cenido(v.locator('h2').first().locator('xpath=..')),
})
await v.locator('input[type="file"]:not([capture])').setInputFiles(plano)
const guardar = v.getByRole('button', { name: 'Guardar el diseño' })
await guardar.waitFor()
await v.locator('[data-estado-de-la-subida]').filter({ hasText: 'Diseño listo para guardar.' }).waitFor({ state: 'attached', timeout: 60000 })
await cargada(v.getByAltText(plano.name))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-elegido', {
  hoja: v.getByAltText(plano.name).locator('xpath=..'),
  archivo: cenido(v.locator('[data-archivo-elegido]')),
  guardar,
})
await guardar.click()
await v.waitFor({ state: 'detached', timeout: 60000 })

// 3. El código ya tiene su diseño: salió de «Sin diseño» y está en «Con diseño».
await ir('/tramites/disenos?ver=con')
await tarjeta.waitFor()
await cargada(cuadro.locator('img'))
await pagina.mouse.move(0, 0)
await tomar('05-con-diseno', { tarjeta, cuadro, con: principal.getByRole('link', { name: /^Con diseño/ }).first() }, { arriba: principal.locator('h1') })

// 4. En grande: desde ahí se cambia o se quita.
await cuadro.click()
await v.waitFor()
await cargada(v.locator('[data-foto-grande]'))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('06-en-grande', {
  diseno: v.locator('[data-foto-grande]'),
  cambiar: v.locator('[data-cambiar-foto]'),
  quitar: v.locator('[data-quitar-foto]'),
})
await v.locator('[data-quitar-foto]').click()
await v.getByText('¿Quitar el diseño?').first().waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('07-quitar', { pregunta: cenido(v.getByText('¿Quitar el diseño?').first()) })
await v.getByRole('button', { name: 'No', exact: true }).click()
await pagina.keyboard.press('Escape')

// 5. Cómo lo ve el taller: el supervisor de Maestranza, en «Planos y etapas».
const taller = await cambiarA('sup.mtz')
await taller.ir(`/planos?q=${encodeURIComponent(CODIGO)}`)
const suTarjeta = taller.pagina.locator('main').locator('[data-imagen-codigo="con"]').first()
await cargada(suTarjeta.locator('img'))
await tomar('08-taller', {
  cuadro: suTarjeta,
  codigo: cenido(suTarjeta.locator('xpath=..')),
}, { arriba: taller.pagina.locator('main h1') })
await suTarjeta.click()
const suVentana = taller.pagina.getByRole('dialog', { name: CODIGO })
await suVentana.waitFor()
await cargada(suVentana.locator('[data-foto-grande]'))
await taller.pagina.evaluate(() => document.activeElement?.blur())
await tomar('09-taller-en-grande', { diseno: suVentana.locator('[data-foto-grande]'), nota: cenido(suVentana.locator('[data-nota-del-diseno]')) })

await cerrar()
console.log(`Capturas de ${formato} listas. ${CODIGO} quedó con su diseño.`)
