/**
 * Las capturas de «Cómo poner quién evalúa en la evaluación de desempeño», con la cuenta de
 * prueba de Diseño e Ingeniería (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-poner-quien-evalua-en-la-evaluacion-de-desempeno/capturar.mjs horizontal
 *
 * Diseño abre «Nueva evaluación», pone a quién evalúa y escribe el nombre y el cargo de quien
 * evalúa, que ya no es el de la cuenta. Califica los veinte criterios, guarda, y la ficha
 * muestra a esa persona como evaluador. La evaluación queda en borrador: no se envía a
 * Administración.
 *
 * Los nombres son inventados (terminan en PRUEBA). No sale ningún monto.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const EVALUADO = { nombre: 'PEDRO LAZO PRUEBA', puesto: 'Dibujante proyectista', ingreso: '2025-03' }
const EVALUADOR = { nombre: 'ROSA CAMPOS PRUEBA', cargo: 'Supervisora de Diseño' }
// Un puntaje por criterio, del 1 al 5: veinte criterios.
const PUNTAJES = [4, 5, 4, 4, 5, 4, 5, 5, 5, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5]

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (id) => pagina.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Evaluación de desempeño: la lista y «Nueva evaluación».
await ir('/diseno/evaluaciones')
const nueva = pagina.locator('main').getByRole('link', { name: 'Nueva evaluación' }).first()
await nueva.waitFor()
await tomar('01-evaluaciones', { entrada: menu.getByRole('link', { name: 'Evaluación de desempeño' }), nueva })

// 2. A quién se evalúa.
await ir('/diseno/evaluaciones/nueva')
await pagina.locator('#ev-nombre').waitFor()
await pagina.fill('#ev-nombre', EVALUADO.nombre)
await pagina.fill('#ev-puesto', EVALUADO.puesto)
await pagina.fill('#ev-ingreso', EVALUADO.ingreso)
await pagina.locator('#ev-ingreso').blur()
await tomar('02-evaluado', { evaluado: campo('ev-nombre'), puesto: campo('ev-puesto') })

// 3. Quién evalúa: su nombre y su cargo, como van bajo su firma.
await pagina.fill('#ev-evaluador', EVALUADOR.nombre)
await pagina.fill('#ev-cargo', EVALUADOR.cargo)
await pagina.locator('#ev-cargo').blur()
await tomar('03-evaluador', { evaluador: campo('ev-evaluador'), cargo: campo('ev-cargo') })

// 4. Los veinte criterios, del 1 al 5.
for (const [indice, valor] of PUNTAJES.entries()) {
  // El radio va invisible sobre su número y la barra del total lo puede tapar: se marca sin puntero.
  const radio = pagina.locator(`input[name="puntaje_${indice}"][value="${valor}"]`)
  await radio.evaluate((r) => r.click())
  if (!(await radio.isChecked())) throw new Error(`No se marcó el criterio ${indice + 1}.`)
}
const escala = pagina.locator('ul[aria-label="La escala"]')
const grupo = pagina.locator('form fieldset fieldset').filter({ has: pagina.locator('#ev-criterio-0') }).first()
await tomar('04-criterios', { escala, grupo }, { arriba: escala })

// 5. El puntaje total y «Guardar evaluación».
const guardar = pagina.getByRole('button', { name: 'Guardar evaluación', exact: true })
const total = pagina.getByText(/^Puntaje total/).first()
await guardar.scrollIntoViewIfNeeded()
await tomar('05-guardar', { total: cenido(total), guardar })
await guardar.click()
await pagina.waitForURL((u) => /^\/diseno\/evaluaciones\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 })

// 6. La ficha: el evaluador es quien se escribió, no la cuenta.
const dato = pagina.locator('dt', { hasText: /^Evaluador$/ }).locator('xpath=..')
await dato.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const hecha = pagina.getByText(`Hecha por ${EVALUADOR.nombre}`).first()
await tomar('06-ficha', { dato, hecha: cenido(hecha) })

// 7. Mientras no se envía, se corrige; después va a Administración.
const corregir = pagina.locator('main').getByRole('link', { name: 'Corregir' }).first()
const enviar = pagina.getByRole('button', { name: 'Enviar a Administración' })
await tomar('07-enviar', { corregir, enviar })

await cerrar()
console.log(`Capturas de ${formato} listas. Evaluación de ${EVALUADO.nombre}, hecha por ${EVALUADOR.nombre}: queda en borrador.`)
