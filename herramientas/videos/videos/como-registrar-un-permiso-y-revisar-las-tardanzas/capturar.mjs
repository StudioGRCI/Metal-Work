/**
 * Las capturas de «Cómo registrar un permiso y revisar las tardanzas», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-permiso-y-revisar-las-tardanzas/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. RR. HH. registra de verdad un permiso de dos horas para LUIS
 * TORRES CHÁVEZ, que en la demostración tiene dos horas extras reservadas, y lo justifica con ellas.
 * Después abre Tardanzas en el mes anterior, donde la demostración trae a una persona con cuatro
 * tardanzas y su descuento: las tardanzas no se registran, salen de la marca de la portería. Lo que
 * valen las horas y el descuento en soles sale borroso. Deja el permiso justificado: rehacer el
 * banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PERSONA = 'LUIS TORRES CHÁVEZ' // de la demostración: tiene 2 h extras reservadas
const HORAS = '2'
const MOTIVO = 'Cita médica en EsSalud: sale a las 10 y vuelve a las 12.'
const CON_TARDANZAS = 'VARGAS LEÓN' // de la demostración: cuatro tardanzas el mes anterior

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Por dónde se entra.
await ir('/rrhh/permisos')
const registrar = pagina.locator('[data-registrar-permiso]')
await registrar.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: 'Permisos', exact: true }), registrar }, { arriba: pagina.locator('main h1') })

// 2. El permiso: quién, qué día, cuántas horas y para qué.
await registrar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const persona = ventana.locator('button[id^="permiso-persona"]')
await persona.click()
await pagina.getByRole('option', { name: new RegExp(PERSONA) }).click()
await ventana.locator('[name="horas"]').fill(HORAS)
await ventana.locator('[name="motivo"]').fill(MOTIVO)
await pagina.evaluate(() => document.activeElement?.blur())
const guardar = ventana.getByRole('button', { name: 'Registrar', exact: true })
await tomar('02-permiso', { persona, dia: ventana.locator('[name="fecha"]'), horas: ventana.locator('[name="horas"]'), motivo: ventana.locator('[name="motivo"]'), guardar })

// 3. Registrado: queda por justificar, al lado de sus horas extras reservadas.
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const fila = pagina.locator(`main tr[data-permiso="${PERSONA}"]`)
await fila.waitFor({ timeout: 20000 })
const justificar = fila.locator('[data-justificar]')
await tomar('03-por-justificar', { fila, nombre: cenido(fila.getByText(PERSONA, { exact: true })), reservadas: fila.locator('td').last(), justificar, descontar: fila.locator('[data-descontar]'), reportar: fila.locator('[data-reportar]') }, { arriba: pagina.locator('[data-por-justificar]') })

// 4. Se justifica con sus horas extras: salen de su saldo.
await justificar.click()
await ventana.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
const confirmar = ventana.getByRole('button', { name: 'Justificar con horas extras' })
await tomar('04-justificar', { horas: ventana.locator('[name="horas"]'), confirmar })
await confirmar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const registro = pagina.locator(`main li[data-registro-permiso="${PERSONA}"]`).first()
await registro.getByText('Justificado', { exact: true }).waitFor({ timeout: 20000 })
await tomar('05-justificado', { registro, estado: cenido(registro.getByText('Justificado', { exact: true })) }, { arriba: registro })

// 5. Las tardanzas no se registran: salen de la portería. El mes anterior trae a una persona con descuento.
await ir('/rrhh/tardanzas')
await pagina.locator('main a[href*="/rrhh/tardanzas?mes="]').first().click()
await pagina.waitForURL(/tardanzas\?mes=/)
const resumen = pagina.locator('[data-resumen-tardanzas]')
await resumen.waitFor()
const conTardanzas = pagina.locator('main tr[data-tardanzas]').filter({ hasText: CON_TARDANZAS }).first()
await conTardanzas.waitFor()
await tomar('06-tardanzas', { entrada: menu.getByRole('link', { name: 'Tardanzas', exact: true }), fila: conTardanzas }, { arriba: pagina.locator('main h1') })

// 6. La regla: la tolerancia y cada cuántas tardanzas hay descuento.
const regla = pagina.getByText('La regla de tardanza', { exact: true }).locator('xpath=ancestor::*[contains(concat(" ", @class, " "), " border ")][1]')
await regla.waitFor()
await regla.locator('summary', { hasText: 'Cambiar la regla' }).click()
await tomar('07-regla', { regla }, { arriba: regla })

await cerrar()
console.log(`Capturas de ${formato} listas. Permiso de ${PERSONA} registrado y justificado.`)
