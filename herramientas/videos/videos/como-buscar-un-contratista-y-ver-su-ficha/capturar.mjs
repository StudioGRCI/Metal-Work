/**
 * Las capturas de «Cómo buscar un contratista y ver su ficha», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-buscar-un-contratista-y-ver-su-ficha/capturar.mjs horizontal
 *
 * Entrega 6 de Administración (PR 381). Fuera de cámara, RR. HH. da de alta a un contratista de
 * prueba (CARLOS RAMÍREZ PRUEBA, RUC de prueba), le registra un subcontrato de mano de obra por un
 * monto INVENTADO de S/ 2,800.00 y le sube un recibo de S/ 1,400.00. En cámara, lo busca sin tilde,
 * abre su ficha, le pone una foto (una silueta dibujada aquí, nunca una cara real), mira sus
 * trabajos y sus recibos y baja el reporte del año en PDF. RUC y cuentas salen borrosos.
 * Sobre un banco recién preparado.
 */
import { abrir, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { altaContratista, reciboDeContratista, rucDePrueba, subcontratoDeManoDeObra } from '../../scripts/honorarios-de-prueba.mjs'
import { bajar, mostrarPdf, reportePorPeriodo } from '../../scripts/visor-pdf.mjs'

const formato = formatoPedido()
const NOMBRE = 'CARLOS RAMÍREZ PRUEBA'
const RUC = rucDePrueba('70417001')
const PACTADO = 2800 // inventado
const RECIBO = 1400 // inventado

if (enLaBaseDelBanco(`select count(*) from subcontratistas where ruc = '${RUC}'`) !== '0')
  throw new Error(`${NOMBRE} ya está en el banco: corre este video sobre un banco recién preparado.`)

// Fuera de cámara: el contratista, su trabajo y un recibo.
const rrhh = await entrar('rrhh', formato)
await altaContratista(rrhh, { ruc: RUC, nombre: NOMBRE })
const sc = await subcontratoDeManoDeObra(rrhh, { ruc: RUC, descripcion: 'ARMADO DE PISO DE FURGÓN', monto: PACTADO, codigo: 'FUL_CM_N3_10_26/43' })
await reciboDeContratista(rrhh, sc.id, { numero: 'E001-71', bruto: RECIBO })
await rrhh.contexto.close()
console.log(`  fuera de cámara: ${NOMBRE}, ${sc.numero} y su recibo E001-71`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [{ moneda: 'PEN', valor: PACTADO }, { moneda: 'PEN', valor: RECIBO }],
  tapar: (p) => p.locator('[data-tapar], [data-cuenta]'),
})
const { pagina, ir, contexto } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [PACTADO, RECIBO] })
const titulo = pagina.locator('main h1')

// La foto: una silueta gris dibujada aquí, nunca la cara de una persona.
const lienzo = await contexto.newPage()
await lienzo.setContent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" style="display:block">
  <rect width="400" height="400" fill="#dfe5ee"/>
  <circle cx="200" cy="150" r="78" fill="#8a96a8"/>
  <path d="M60 400c0-92 63-150 140-150s140 58 140 150z" fill="#8a96a8"/></svg>`)
const silueta = await lienzo.locator('svg').screenshot({ type: 'png' })
await lienzo.close()

// 1. Recursos Humanos › Subcontratos › Subcontratistas.
await ir('/rrhh/subcontratos?vista=subcontratistas')
const pestana = pagina.locator('main').getByRole('link', { name: 'Subcontratistas', exact: true })
await pestana.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Subcontratos/ }),
  pestana,
}, { arriba: titulo })

// 2. Buscar sin tilde: «ramirez» lo encuentra igual.
const buscar = pagina.locator('main').getByRole('searchbox').first()
await buscar.fill('ramirez')
await pagina.waitForURL((u) => u.searchParams.get('q') === 'ramirez', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const fila = pagina.locator('main tbody tr', { hasText: NOMBRE })
await fila.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await pagina.mouse.move(0, 0)
await tomar('02-buscar', { buscar, fila }, { arriba: titulo })

// 3. Su ficha: cuántos trabajos, lo pactado, lo pagado y los recibos.
await fila.locator('[data-ficha-contratista]').click()
await pagina.waitForURL(/\/rrhh\/subcontratos\/contratistas\/[0-9a-f-]{36}$/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const cifras = pagina.locator('[data-cifras-contratista]')
await cifras.waitFor()
await pagina.mouse.move(0, 0)
await tomar('03-ficha', { titulo, cifras }, { arriba: titulo })

// 4. Ponerle la foto, para reconocerlo en el taller.
await pagina.locator('[data-cambiar-foto]').click()
const v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('input[type="file"]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: silueta })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-foto', {
  titulo: v.locator('h2').first(),
  foto: v.locator('input[type="file"]').locator('xpath=ancestor::*[.//label][1]'),
  guardar: v.getByRole('button', { name: 'Guardar foto' }),
})
await v.getByRole('button', { name: 'Guardar foto' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const foto = pagina.locator('[data-foto-contratista]')
await foto.waitFor({ timeout: 30000 })
await pagina.waitForFunction(() => {
  const i = document.querySelector('img[data-foto-contratista]')
  return i && i.complete && i.naturalWidth > 0
}, null, { timeout: 30000 })
await pagina.evaluate(() => window.scrollTo(0, 0))
await pagina.mouse.move(0, 0)
await tomar('05-con-foto', { foto }, { arriba: titulo })

// 5. Sus trabajos y sus recibos.
const trabajos = pagina.locator(`tr[data-subcontrato="${sc.numero}"]`)
const recibo = pagina.locator('li[data-recibo="E001-71"]')
await recibo.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('06-trabajos', { trabajos, recibo })

// 6. El reporte de sus trabajos, del año, en PDF.
await pagina.evaluate(() => window.scrollTo(0, 0))
const reporte = reportePorPeriodo(pagina)
await reporte.abrir()
await reporte.periodo.selectOption('anio')
await pagina.mouse.move(0, 0)
await tomar('07-reporte', { titulo: reporte.titulo, periodo: reporte.periodo, pdf: reporte.pdf })
const pdf = await bajar(pagina, reporte.pdf)
console.log(`  bajó ${pdf.nombre}`)
// El nombre del archivo lleva el RUC: en la barra del visor sale con puntos.
const hoja = await mostrarPdf(pagina, { ...pdf, nombre: pdf.nombre.replace(/\d{8,}/, (d) => '•'.repeat(d.length)) }, { ancho: 1300, dejar: [PACTADO, RECIBO], tapar: /^[A-Z]{2,4}_(CM|SR)_/ })
console.log(`  renglones del PDF: ${hoja.renglones.slice(0, 12).join(' | ')}`)
await sesion.tomar('08-pdf', {
  nombre: hoja.nombre,
  titulo: await hoja.zona('titulo', (t) => /^REPORTE DE|^AÑO \d|^solo /.test(t)),
}, { arriba: hoja.hoja })
const filas = await hoja.zona('filas', (t) => /^DÍA|^\d{2}\/\d{2}\/\d{4}/.test(t))
await sesion.tomar('09-filas', { filas }, { arriba: hoja.hoja })

await cerrar()
console.log(`Capturas de ${formato} listas. RR. HH. vio la ficha de ${NOMBRE}.`)
