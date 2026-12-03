/**
 * Las capturas de «Cómo armar la planilla diaria», con la cuenta de prueba de Recursos Humanos
 * (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-armar-la-planilla-diaria/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Fuera de cámara, Gerencia de Producción y RR. HH. dan su visto a
 * los dos reportes diarios que la demostración deja por validar: con los dos vistos, sus horas pasan
 * a la planilla. En cámara, RR. HH. revisa lo que hay por enviar, decide pagar las dos horas extras
 * que esperaban en «Horas extras» y manda la planilla a Tesorería, que sale con su número. El total
 * que se envía, lo de la persona con horas extras (antes y después de sumarlas) y el valor de esas
 * horas son de la demostración y se declaran (`montosInventados`); los demás importes salen
 * borrosos. Va antes de «como-registrar-un-permiso-y-revisar-las-tardanzas» si comparten banco: el
 * permiso justificado de esa persona entra a la planilla y cambia sus importes. Deja una planilla
 * enviada: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CON_EXTRAS = 'LUIS TORRES CHÁVEZ' // de la demostración: 2 h extras por decidir
const EXTRAS = 27.08 // lo que valen esas 2 h con su recargo
const ORDINARIAS = 86.67 // sus 8 h ordinarias
const DE_LA_PERSONA = 113.75 // las ordinarias más las extras
const TOTAL = 463.75 // las 6 personas (436.67) más las extras

// Fuera de cámara: los dos vistos de cada reporte que espera.
async function darVistos(cuenta) {
  const { pagina, contexto, ir } = await entrar(cuenta, formato)
  await ir('/reportes-diarios')
  const reportes = await pagina
    .locator('a[href^="/reportes-diarios/"]')
    .evaluateAll((enlaces) => [...new Set(enlaces.map((a) => a.getAttribute('href')).filter((h) => /\/[0-9a-f-]{36}$/.test(h)))])
  let dados = 0
  for (const reporte of reportes) {
    await ir(reporte)
    const visto = pagina.getByRole('button', { name: 'Dar visto bueno' })
    if (!(await visto.count())) continue
    await visto.click()
    await pagina.getByText(/Visto bueno registrado|Validado por las dos áreas/).first().waitFor({ timeout: 30000 })
    dados += 1
  }
  await contexto.close()
  return dados
}
const deGerencia = await darVistos('gerencia.produccion')
const deRrhh = await darVistos('rrhh')
console.log(`  fuera de cámara: ${deGerencia} visto(s) de Gerencia y ${deRrhh} de RR. HH.`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [TOTAL, DE_LA_PERSONA, EXTRAS, ORDINARIAS].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL, DE_LA_PERSONA, EXTRAS, ORDINARIAS] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const porEnviar = pagina.locator('[data-por-enviar]')

// 1. Lo validado ya está en la planilla, por persona.
await ir('/planilla-diaria')
await porEnviar.locator('tbody tr').first().waitFor()
if (!(await porEnviar.locator('[data-enviar-planilla]').count())) {
  console.error('No hay nada por enviar: esta captura va sobre un banco recién preparado.')
  process.exit(1)
}
const filaDe = (nombre) => porEnviar.locator('tbody tr').filter({ hasText: nombre }).first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Planilla diaria/ }), tabla: porEnviar.locator('table') }, { arriba: pagina.locator('main h1') })
await tomar('02-persona', { fila: filaDe(CON_EXTRAS), dias: cenido(filaDe(CON_EXTRAS).getByText(/h ordinarias/).first()) }, { arriba: pagina.locator('main h1') })

// 2. El aviso: hay horas extras por decidir.
const aviso = porEnviar.getByText(/horas extras por decidir/).first()
const enlace = porEnviar.getByRole('link', { name: 'Horas extras' })
await tomar('03-aviso', { aviso: cenido(aviso), enlace }, { arriba: pagina.locator('main h1') })

// 3. En «Horas extras»: pagarlas o reservarlas.
await enlace.click()
await pagina.waitForURL(/\/rrhh\/horas-extras/)
const extras = pagina.locator(`main tr[data-extras="${CON_EXTRAS}"]`).first()
await extras.waitFor()
const pagar = extras.getByRole('button', { name: 'Pagar', exact: true })
await tomar('04-extras', { fila: extras, pagar, reservar: extras.getByRole('button', { name: 'Reservar', exact: true }) }, { arriba: pagina.locator('main h1') })
await pagar.click()
const decidido = pagina.locator('main li').filter({ hasText: /espera la próxima planilla/ }).first()
await decidido.waitFor({ timeout: 20000 })
await tomar('05-decidido', { decidido }, { arriba: decidido })

// 4. De vuelta: las extras ya están en la planilla, y se envía.
await ir('/planilla-diaria')
await filaDe(CON_EXTRAS).getByText(/extras/).first().waitFor()
const enviar = porEnviar.locator('[data-enviar-planilla]')
await tomar('06-lista', { fila: filaDe(CON_EXTRAS), enviar }, { arriba: pagina.locator('main h1') })
await enviar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const confirmar = ventana.getByRole('button', { name: 'Enviar', exact: true })
await tomar('07-confirmar', { ventana, confirmar })

// 5. Enviada: sale con su número y le toca a Tesorería.
await confirmar.click()
await pagina.waitForURL(/planilla-diaria\/[0-9a-f-]{36}/, { timeout: 30000 })
const numero = pagina.locator('main h1')
await numero.waitFor()
await tomar('08-enviada', { numero, estado: cenido(pagina.locator('main').getByText('Por pagar', { exact: true }).first()) }, { arriba: pagina.locator('main h1') })
const persona = pagina.locator(`main li[data-persona="${CON_EXTRAS}"]`)
await tomar('09-persona', { persona }, { arriba: persona })
const enviada = (await numero.innerText()).trim()

await cerrar()
console.log(`Capturas de ${formato} listas. Planilla enviada: ${enviada}.`)
