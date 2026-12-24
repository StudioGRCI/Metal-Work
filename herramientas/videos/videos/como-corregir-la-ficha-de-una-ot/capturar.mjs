/**
 * Las capturas de «Cómo corregir la ficha de una OT» (PR 391), con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-corregir-la-ficha-de-una-ot/capturar.mjs horizontal
 *
 * Detrás de «Cómo crear la OT en el sistema», sobre la misma OT; si no corrió, Administración la crea
 * fuera de cámara. En cámara, corrige el color de la pintura y vuelve a incluir un accesorio, con su
 * motivo, y guarda la versión 2. Se detiene si la ficha ya se corrigió.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import {
  ACCESORIO_QUE_NO_PIDIO, alBorde, asegurarLaOtDeLaTolva, COLOR, lineaDeAccesorio, lineaDelColor, versionDeLaFicha,
} from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const MOTIVO = 'El cliente cambió el color de blanco a azul y pidió también el porta conos.'

const ot = await asegurarLaOtDeLaTolva(formato)
if (versionDeLaFicha(ot.id) !== 1) {
  throw new Error(`La ficha de la OT ${ot.numero} ya no está en su versión 1: rehaz el banco con preparar.sh antes de otra corrida.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// El importe de la cotización, el RUC de prueba y los espesores con dos decimales no son de la tarea.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Órdenes de trabajo: la OT.
await ir('/ordenes')
const fila = pagina.locator('main tr', { hasText: ot.numero }).first()
await fila.waitFor()
await tomar('01-lista', {
  entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }),
  numero: cenido(fila.locator('td').first().locator('a').first(), { margenVertical: 2 }),
}, { arriba: pagina.locator('main table').first() })

// 2. En el Resumen, la ficha técnica y su botón.
await fila.getByRole('link', { name: ot.numero }).click()
await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)
const ficha = pagina.locator('#ficha-tecnica')
await ficha.waitFor({ timeout: 30000 })
if (!(await ficha.evaluate((d) => d.open))) await ficha.locator('> summary').click()
const corregir = ficha.locator('a[data-corregir-ficha]')
await quieto()
await alBorde(ficha)
await tomar('02-ficha', {
  titulo: cenido(ficha.locator('> summary').getByText(/^Emitida en el sistema/), { margenVertical: -4 }),
  version: cenido(ficha.locator('[data-version-de-la-ficha]')),
  corregir,
})

// 3. El motivo de la corrección.
await corregir.click()
await pagina.waitForURL(/\/corregir-ficha$/, { timeout: 30000 })
await pagina.locator('[data-version-que-sigue]').waitFor({ timeout: 30000 })
const motivo = pagina.locator('#corregir-motivo')
await motivo.fill(MOTIVO)
await quieto()
await tomar('03-motivo', {
  motivo: motivo.locator('xpath=ancestor::div[contains(@class,"space-y")][1]'),
}, { arriba: pagina.locator('main').first() })

// 4. La línea que cambia.
const pintura = pagina.locator('details[data-seccion-de-ficha="PINTURA"]')
await pintura.locator('summary').click()
const detalle = lineaDelColor(pintura)
if ((await detalle.inputValue()) !== COLOR.emitida) throw new Error(`La línea del color dice «${await detalle.inputValue()}».`)
await detalle.fill(COLOR.corregida)
await quieto()
await tomar('04-linea', { linea: detalle }, { arriba: pintura })

// 5. El accesorio que ahora sí va, y «Guardar la versión 2».
const accesorio = await lineaDeAccesorio(pagina, ACCESORIO_QUE_NO_PIDIO)
await accesorio.getByLabel('Incluye').check()
await quieto()
const guardar = pagina.locator('[data-guardar-version]')
await tomar('05-accesorio', { accesorio, guardar }, { arriba: pagina.locator('main').getByRole('heading', { name: 'Accesorios', exact: true }) })

// 6. La OT dice que quedó en la versión 2.
await guardar.click()
await pagina.waitForURL(/\/ordenes\/[0-9a-f-]{36}\?corregida=2/, { timeout: 60000 })
const aviso = pagina.locator('[data-ficha-corregida]')
await aviso.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await quieto()
await tomar('06-guardada', { aviso: cenido(aviso) }, { arriba: pagina.locator('main').first() })

// 7. La ficha: la versión 2, su motivo y la historia.
if (!(await ficha.evaluate((d) => d.open))) await ficha.locator('> summary').click()
await alBorde(ficha)
await tomar('07-version', { version: cenido(ficha.locator('[data-version-de-la-ficha="2"]')) })
const historia = ficha.locator('[data-historia-de-la-ficha]')
if (!(await historia.evaluate((d) => d.open))) await historia.locator('summary').click()
await quieto()
await historia.evaluate((el) => el.scrollIntoView({ block: 'center' }))
await tomar('08-historia', { historia: cenido(historia) })

await cerrar()
console.log(`Capturas de ${formato} listas. La ficha de la OT ${ot.numero} quedó en la versión 2.`)
