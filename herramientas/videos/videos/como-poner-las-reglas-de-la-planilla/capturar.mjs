/**
 * Las capturas de «Cómo poner las reglas de la planilla», con la cuenta de prueba de Recursos Humanos
 * (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-poner-las-reglas-de-la-planilla/capturar.mjs horizontal
 *
 * PR 464. Sobre un banco recién preparado, donde nadie guardó reglas todavía. El recargo de 100 % es un
 * ejemplo y el video lo dice: el que vale es el que confirme el contador. Los soles que se ven son los del
 * ejemplo que la misma pantalla trae escrito (una hora de S/ 10.00). Deja unas reglas guardadas, que
 * no se borran: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RECARGO = '100'

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [10, 80, 160].map((valor) => ({ moneda: 'PEN', valor })),
})
const principal = pagina.locator('main')
const titulo = principal.locator('h1')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const sinCursor = () => pagina.evaluate(() => document.activeElement?.blur())

// 1. Las tres reglas, como se pagan hoy.
await ir('/rrhh/reglas-de-la-planilla')
const tarjeta = principal.locator('[data-reglas-de-hoy]')
await tarjeta.waitFor()
const regla = (texto) => tarjeta.locator('[data-regla]', { hasText: texto })
const entrada = menu.getByRole('link', { name: /^Reglas de la planilla/ })
await entrada.scrollIntoViewIfNeeded()
await tomar('01-entrada', {
  entrada,
  sinConfirmar: tarjeta.locator('[data-sin-confirmar]'),
  recargo: regla('Horas trabajadas en domingo o feriado'),
  faltas: regla('Domingo o feriado de quien faltó esa semana'),
  mitad: regla('Mes de quien entra a mitad de mes'),
}, { arriba: titulo })
const confirmar = principal.locator('[data-cambiar-reglas]')
await tomar('02-boton', { confirmar }, { arriba: titulo })

// 2. La ventana: el recargo con su ejemplo, las otras dos y la fecha.
await confirmar.click()
const f = pagina.locator('[data-formulario-reglas]')
await f.waitFor()
await f.locator('#reglas-recargo').fill(RECARGO)
await f.locator('[data-ejemplo-recargo]').getByText(/100/).waitFor()
await sinCursor()
await tomar('03-recargo', { campo: f.locator('#reglas-recargo'), ejemplo: cenido(f.locator('[data-ejemplo-recargo]')) })
await f.locator('input[name="descanso_con_faltas"][value="PROPORCIONAL"]').check()
await sinCursor()
const grupo = (nombre) => f.locator('[role="radiogroup"]', { has: pagina.locator(`input[name="${nombre}"]`) })
await tomar('04-opciones', { faltas: grupo('descanso_con_faltas'), mitad: grupo('mes_incompleto') })
const guardar = f.getByRole('button', { name: 'Guardar', exact: true })
await guardar.scrollIntoViewIfNeeded()
await tomar('05-desde', { desde: f.locator('#reglas-desde'), guardar })

// 3. Guardadas: la tarjeta de hoy y la lista de los cambios.
await guardar.click()
await pagina.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await principal.locator('[data-reglas-guardadas]').first().waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('06-guardadas', { tarjeta }, { arriba: titulo })
await tomar('07-historial', { historial: principal.locator('[data-reglas-guardadas]').first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Quedaron guardadas unas reglas con ${RECARGO} % de recargo.`)
