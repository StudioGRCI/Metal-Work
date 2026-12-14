/**
 * Las capturas de «Cómo recibir la evaluación y bajar el perfil del trabajador», con la cuenta de
 * prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-recibir-la-evaluacion-y-bajar-el-perfil-del-trabajador/capturar.mjs horizontal
 *
 * Entrega 7 de Administración, pedidos 31 y 33 (PR 382). Fuera de cámara, el supervisor de
 * Maestranza evalúa a una persona de la demostración y la envía. En cámara, RR. HH. la ve en «Por
 * recibir», la revisa y la marca recibida; después abre la hoja de la persona en Personal y baja su
 * perfil del año en PDF, que se muestra en un visor. DNI, cuentas e importes salen borrosos.
 * Sobre un banco recién preparado.
 */
import { abrir, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { evaluarYEnviar, PERSONA } from '../../scripts/evaluaciones-de-prueba.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
if (enLaBaseDelBanco(`select count(*) from diseno_evaluaciones where fecha_evaluacion = current_date`) !== '0')
  throw new Error('Ya hay evaluaciones de hoy en el banco: corre este video sobre un banco recién preparado.')

// Fuera de cámara: el supervisor evalúa y la envía.
const sup = await entrar('sup.mtz', formato)
const evaluacion = await evaluarYEnviar(sup, { persona: PERSONA })
await sup.contexto.close()
const persona = enLaBaseDelBanco(`select trabajador_id from diseno_evaluaciones where id = '${evaluacion}'`)
if (!persona) throw new Error('La evaluación no quedó enlazada a la persona.')
console.log(`  fuera de cámara: el supervisor envió la evaluación de ${PERSONA}`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  tapar: (p) => p.locator('[data-tapar]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar)
const titulo = pagina.locator('main h1')
const fila = pagina.locator(`[data-evaluacion="${evaluacion}"]`)

// 1. Evaluación de desempeño › Por recibir.
await ir('/diseno/evaluaciones')
await fila.waitFor()
const porRecibir = pagina.getByRole('heading', { name: 'Por recibir', exact: true })
await pagina.mouse.move(0, 0)
await tomar('01-por-recibir', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Evaluación de\s*desempeño/ }),
  porRecibir,
  fila,
}, { arriba: titulo })

// 2. La evaluación: los veinte criterios, el puntaje y recibir o devolver.
await fila.getByRole('link').first().click()
await pagina.waitForURL(new RegExp(`/diseno/evaluaciones/${evaluacion}$`), { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const recibir = pagina.getByRole('button', { name: 'Marcar como recibida' })
const devolver = pagina.getByRole('button', { name: 'Devolver para corregir' })
await recibir.waitFor()
await pagina.mouse.move(0, 0)
await tomar('02-evaluacion', {
  datos: pagina.locator('main dl').first(),
  recibir,
  devolver,
}, { arriba: titulo })
const total = pagina.locator('tfoot')
await total.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('03-puntaje', { total })

// 3. Recibida.
await pagina.evaluate(() => window.scrollTo(0, 0))
await recibir.click()
const estado = pagina.getByRole('heading', { name: 'Estado', exact: true }).locator('xpath=ancestor::*[.//ol][1]')
await recibir.waitFor({ state: 'detached', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
if (enLaBaseDelBanco(`select estado from diseno_evaluaciones where id = '${evaluacion}'`) !== 'RECIBIDA')
  throw new Error('La pantalla dice recibida, pero la base no.')
await pagina.mouse.move(0, 0)
await tomar('04-recibida', { estado }, { arriba: titulo })

// 4. Personal: la hoja de la persona y su perfil del año.
await ir(`/rrhh/personal/${persona}`)
const reporte = reportePorPeriodo(pagina)
await reporte.caja.waitFor()
await pagina.mouse.move(0, 0)
await tomar('05-hoja', { titulo, cifras: pagina.locator('[data-cifras-hoja]') }, { arriba: titulo })
await reporte.caja.scrollIntoViewIfNeeded()
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await reporte.caja.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('06-perfil', { titulo: reporte.titulo, periodo: reporte.periodo, pdf: reporte.pdf, word: reporte.word, excel: reporte.excel })

// 5. El perfil en PDF, con la evaluación de desempeño.
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
const hoja = await mostrarPdf(pagina, { ...pdf, nombre: pdf.nombre.replace(/\d{8,}/, (d) => '•'.repeat(d.length)) }, { ancho: 1300 })
console.log(`  renglones del PDF: ${hoja.renglones.join(' | ').slice(0, 1500)}`)
await sesion.tomar('07-pdf', {
  nombre: hoja.nombre,
  titulo: await hoja.zona('titulo', (t) => /^PERFIL|NÚÑEZ PAREDES|^AÑO \d/i.test(t)),
}, { arriba: hoja.hoja })
const enElPerfil = await hoja.zona('evaluacion', (t) => /^Evaluación de desempeño: \d+|evaluó SUPERVISOR/.test(t))
await enElPerfil.scrollIntoViewIfNeeded()
await sesion.tomar('08-evaluacion', { evaluacion: enElPerfil })

await cerrar()
console.log(`Capturas de ${formato} listas. RR. HH. recibió la evaluación y bajó el perfil de ${PERSONA}.`)
