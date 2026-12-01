/**
 * Las capturas de «Cómo llenar el informe semanal», con la cuenta de prueba del
 * colaborador de Diseño (`colaborador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-llenar-el-informe-semanal/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la semana de hoy todavía sin actividades ni
 * informe. Si ya tiene informe, se detiene y lo dice.
 *
 * En cámara, el colaborador anota la actividad del día en una OT de la
 * demostración, llena el contenido del informe y se lo envía a Diseño. Todos
 * los textos son inventados.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OT = 'FUL_CM_N3_10_26/43' // de los datos de demostración del banco: el código de la OT 0003-2026
const ACTIVIDAD = { tipo: 'Creación de planos', componente: 'Paneles laterales del furgón', observacion: 'Falta la revisión del encargado.' }
const CONTENIDO = {
  resumen: 'Se terminaron los planos de los paneles laterales del furgón.\nSe dio soporte a Maestranza en el corte de los marcos.',
  incidencias: 'Una medida del techo no cuadraba con el chasis.',
  acciones: 'Se corrigió el plano y se volvió a subir.',
  no_conformidades: 'No hubo no conformidades.',
  indicadores: 'Planos programados cumplidos: 2 de 2.',
  plan_siguiente: 'Planos de la puerta posterior.',
  conclusiones: 'Revisar las medidas del chasis antes de modelar.',
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'colaborador' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (id) => pagina.locator(`#${id}`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

// 1. El informe de la semana: número, semana y área los pone el sistema.
await ir('/diseno/informe-semanal')
const numero = pagina.getByText('Aún no guardado', { exact: true })
if (!(await numero.count())) {
  console.error('La semana de hoy ya tiene informe: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
const datos = numero.locator('xpath=ancestor::dl[1]')
await tomar('01-semana', { entrada: menu.getByRole('link', { name: /Informe semanal/ }), semana: (await datos.count()) ? datos : cenido(numero) })

// 2. Cada día, la actividad: en qué OT, quién, qué hizo y en qué componente.
const anotar = pagina.locator('form').filter({ has: pagina.locator('#tarea-ot') })
await pagina.locator('#tarea-ot').selectOption({ label: new RegExp(OT.replace(/\//g, '\\/')) }).catch(async () => {
  const valor = await pagina.locator('#tarea-ot option', { hasText: OT }).first().getAttribute('value')
  await pagina.locator('#tarea-ot').selectOption(valor)
})
await pagina.locator('#tarea-persona:not([disabled])').waitFor({ timeout: 30000 })
await pagina.locator('#tarea-persona').selectOption({ index: 1 })
await pagina.locator('#tarea-tipo').selectOption({ label: ACTIVIDAD.tipo })
await pagina.fill('#tarea-componente', ACTIVIDAD.componente)
await pagina.fill('#tarea-observacion', ACTIVIDAD.observacion)
await tomar('02-actividad', { ot: campo('tarea-ot'), persona: campo('tarea-persona'), tipo: campo('tarea-tipo'), componente: campo('tarea-componente') }, { arriba: anotar })
const botonAnotar = anotar.getByRole('button', { name: 'Anotar actividad' })
await tomar('03-anotar', { dia: campo('tarea-fecha'), anotar: botonAnotar }, { arriba: anotar })
await botonAnotar.click()
await pagina.getByText('Actividad anotada en el informe de su semana.').waitFor({ timeout: 30000 })
const actividades = tarjetaTitulada('Actividades diarias')
const fila = actividades.locator('tr', { hasText: ACTIVIDAD.componente }).first()
await fila.waitFor({ timeout: 30000 })
await tomar('04-anotada', { fila }, { arriba: actividades })

// 3. El contenido, en el orden del formato: una idea por línea.
const contenido = tarjetaTitulada('Contenido del informe')
for (const [clave, texto] of Object.entries(CONTENIDO)) await pagina.fill(`#inf-${clave}`, texto)
await tomar('05-contenido', { responsable: campo('inf-responsable'), resumen: campo('inf-resumen') }, { arriba: contenido })
const guardar = contenido.getByRole('button', { name: 'Guardar informe' })
await tomar('06-secciones', { incidencias: campo('inf-incidencias'), acciones: campo('inf-acciones'), guardar }, { arriba: pagina.locator('#inf-incidencias') })
await guardar.click()
const guardado = pagina.getByText(/guardado\. Todavía no le llega a Diseño/)
await guardado.waitFor({ timeout: 30000 })

// 4. Guardado no es enviado: se lo envía a Diseño.
await ir('/diseno/informe-semanal')
const enviar = pagina.getByRole('button', { name: 'Enviar a Diseño' })
await enviar.waitFor({ timeout: 30000 })
await tomar('07-enviar', { enviar }, { arriba: enviar.locator('xpath=ancestor::form[1]') })
await enviar.click()
await pagina.getByText('Informe enviado a Diseño.').waitFor({ timeout: 30000 })
await ir('/diseno/informe-semanal')
const semanas = tarjetaTitulada('Tus semanas')
await semanas.waitFor()
await tomar('08-enviado', { semana: semanas.locator('li').first() }, { arriba: semanas })
await tomar('09-word', { descargar: pagina.getByRole('link', { name: /Descargar Word/ }) }, { arriba: pagina.locator('main') })

await cerrar()
console.log(`Capturas de ${formato} listas. Informe de la semana enviado a Diseño.`)
