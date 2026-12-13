/**
 * Las capturas de «Cómo evaluar a una persona de tu área», con la cuenta de prueba del supervisor
 * de Maestranza (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-evaluar-a-una-persona-de-tu-area/capturar.mjs horizontal
 *
 * Entrega 7 de Administración, pedido 31 (PR 382). En cámara, el supervisor abre Evaluación de
 * desempeño, elige a una persona de su área de la demostración (se llenan su nombre, su puesto y su
 * área), marca los veinte criterios, la guarda y la envía a RR. HH. Sobre un banco recién preparado:
 * la persona no debe tener una evaluación de hoy.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido } from '../../scripts/captura.mjs'
import { EVALUADOR, PERSONA, calificar, elegirPersona, puntaje } from '../../scripts/evaluaciones-de-prueba.mjs'

const formato = formatoPedido()
if (enLaBaseDelBanco(`select count(*) from diseno_evaluaciones where fecha_evaluacion = current_date`) !== '0')
  throw new Error('Ya hay evaluaciones de hoy en el banco: corre este video sobre un banco recién preparado.')

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const titulo = pagina.locator('main h1')
const campo = (id) => pagina.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')

// 1. Personal de su área › Evaluación de desempeño › Nueva evaluación.
await ir('/diseno/evaluaciones')
const nueva = pagina.locator('main').getByRole('link', { name: /Nueva evaluación/ })
await nueva.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Evaluación de\s*desempeño/ }),
  nueva,
}, { arriba: titulo })

// 2. Elegir a la persona: se llenan su nombre, su puesto, su ingreso y su área.
await ir('/diseno/evaluaciones/nueva')
await pagina.locator('#ev-persona').waitFor()
await elegirPersona(pagina, PERSONA)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-persona', {
  persona: campo('ev-persona'),
  nombre: campo('ev-nombre'),
  puesto: campo('ev-puesto'),
  ingreso: campo('ev-ingreso'),
}, { arriba: titulo })

// 3. Quién evalúa.
await pagina.fill('#ev-evaluador', EVALUADOR)
await pagina.fill('#ev-cargo', 'Supervisor de Maestranza')
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-evaluador', { evaluador: campo('ev-evaluador'), cargo: campo('ev-cargo'), area: campo('ev-area') }, { arriba: titulo })

// 4. Los veinte criterios, de 1 a 5: debajo dice el nivel elegido y arriba suma el puntaje.
const criterio = (i) => pagina.locator(`input[name="puntaje_${i}"]`).first().locator('xpath=ancestor::*[.//p[@data-nivel-elegido]][1]')
for (let i = 0; i < 3; i++) await pagina.locator(`input[name="puntaje_${i}"][value="${puntaje(i)}"]`).check()
await criterio(0).scrollIntoViewIfNeeded()
await pagina.evaluate(() => window.scrollBy(0, -260))
await pagina.mouse.move(0, 0)
const total = pagina.getByText(/^Puntaje total/).first().locator('xpath=..')
await tomar('04-criterios', { criterio: criterio(0), nivel: cenido(pagina.locator('[data-nivel-elegido="0"]')), total })

// 5. Todos calificados: el puntaje total y «Guardar evaluación».
await calificar(pagina)
await pagina.mouse.move(0, 0)
const guardar = pagina.getByRole('button', { name: 'Guardar evaluación' })
await tomar('05-total', { total, guardar })

// 6. Guardada: su hoja, con el estado y «Enviar a RR. HH.».
await Promise.all([pagina.waitForURL(/\/diseno\/evaluaciones\/[0-9a-f-]{36}$/, { timeout: 30000 }), guardar.click()])
await pagina.waitForLoadState('networkidle')
const id = pagina.url().match(/evaluaciones\/([0-9a-f-]{36})$/)[1]
const enviar = pagina.getByRole('button', { name: 'Enviar a RR. HH.' })
const estado = pagina.getByRole('heading', { name: 'Estado', exact: true }).locator('xpath=ancestor::*[.//ol][1]')
await estado.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('06-guardada', { estado, enviar })

// 7. Enviar: después ya no se corrige, salvo que RR. HH. la devuelva.
await enviar.click()
const v = pagina.getByRole('dialog')
await v.waitFor()
await tomar('07-enviar', { titulo: cenido(v.locator('h2').first()), enviar: v.getByRole('button', { name: 'Enviar', exact: true }) })

// 8. Enviada.
await v.getByRole('button', { name: 'Enviar', exact: true }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.getByText('Marcado').first().waitFor({ state: 'attached' }).catch(() => {})
await pagina.waitForLoadState('networkidle')
if (enLaBaseDelBanco(`select estado from diseno_evaluaciones where id = '${id}'`) !== 'ENVIADA')
  throw new Error('La pantalla dice enviada, pero la base no.')
await estado.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('08-enviada', { estado })

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor evaluó y envió a ${PERSONA}.`)
