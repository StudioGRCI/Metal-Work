/**
 * Las capturas de «Cómo reportar una avería de un equipo que no está en la lista». La avería la
 * reporta cualquier puesto; aquí, la cuenta de prueba del supervisor de Maestranza
 * (`sup.mtz.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-reportar-una-averia-de-un-equipo-que-no-esta-en-la-lista/capturar.mjs horizontal
 *
 * Regla 35 del plan de áreas conectadas (entrega 5C), en «Avisa»: si el equipo que falla no está en
 * el padrón, ya no se espera a que Mantenimiento lo dé de alta. Se toca «No está en la lista», se
 * escribe qué equipo es y de qué área, y el reporte entra con el equipo «por confirmar». A
 * Mantenimiento le queda el pendiente de confirmar cuál es del padrón.
 *
 * El equipo escrito y lo que hace son inventados; la foto la dibuja `fotoDePrueba`. El reloj del
 * banco se pone a media mañana y vuelve a la hora real al terminar. Deja el reporte: el video de
 * Mantenimiento va detrás.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const ESCRITO = 'Amoladora vieja del patio de Maestranza'
const QUE_HACE = 'No prende y huele a quemado desde la mañana. La desenchufé y avisé al área.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [regla] = (await base.query(`select modo from public.reglas_entre_areas where codigo = 'EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA'`)).rows
const [ya] = (await base.query(`select count(*)::int as n from public.averias where equipo_por_confirmar = $1`, [ESCRITO])).rows
const [area] = (await base.query(`select id::text from public.areas where activo and codigo = 'MTZ'`)).rows
await base.end()
if (regla?.modo !== 'AVISA') throw new Error('La regla 35 no está en «Avisa»: prepara el banco de nuevo.')
if (ya.n > 0) throw new Error(`Ya hay un reporte de «${ESCRITO}»: prepara el banco de nuevo.`)
if (!area) throw new Error('El banco no tiene el área de Maestranza: prepáralo de nuevo.')

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.mtz' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

try {
  await relojDelBanco('10:40')

  // 1. «Reportar avería», como siempre: el equipo no aparece en la lista.
  await ir('/averias')
  const reportar = principal.locator('[data-reportar-averia]').locator('visible=true').first()
  await reportar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.locator('#averia-equipo').click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill('amoladora vieja')
  await pagina.waitForTimeout(500)
  const lista = pagina.getByRole('listbox').first()
  await tomar('01-no-sale', { entrada: menu.getByRole('link', { name: /Reportar avería/ }), lista })
  await pagina.keyboard.press('Escape')
  await pagina.waitForTimeout(300)

  // 2. «No está en la lista»: se escribe qué equipo es y de qué área.
  const noEsta = ventana.locator('[data-no-esta-en-la-lista]')
  await quieto()
  await tomar('02-boton', { equipo: campo(ventana.locator('#averia-equipo')), boton: noEsta })
  await noEsta.click()
  await ventana.locator('#averia-escrito').fill(ESCRITO)
  await ventana.locator('#averia-area').selectOption(area.id)
  await quieto()
  await tomar('03-escrito', { escrito: campo(ventana.locator('#averia-escrito')), area: campo(ventana.locator('#averia-area')) })

  // 3. Lo demás, como en cualquier reporte.
  await ventana.locator('input[name="tipo"][value="AVERIA"]').check()
  await ventana.locator('input[name="detiene"][value="SI"]').check()
  await ventana.locator('input[name="riesgo"][value="NO"]').check()
  await ventana.locator('#averia-descripcion').fill(QUE_HACE)
  await ventana.locator('input[type=file]').first().setInputFiles({ name: 'averia.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  await ventana.locator('section[aria-label="Fotos"] img').first().waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(1500)
  await quieto()
  const enviar = ventana.getByRole('button', { name: 'Enviar el reporte' })
  const aviso = ventana.locator('[data-aviso-por-confirmar]')
  await enviar.scrollIntoViewIfNeeded()
  await tomar('04-enviar', { aviso: cenido(aviso), enviar })
  await enviar.click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 4. Registrado, con el equipo por confirmar: Mantenimiento ya lo sabe.
  const registrado = principal.getByText(/Reporte AV-\d+-\d+ registrado/).first()
  await registrado.waitFor({ timeout: 20000 })
  const fila = principal.locator('tr[data-averia]').filter({ hasText: 'Amoladora' }).first()
  await fila.waitFor({ timeout: 20000 })
  const marca = fila.locator('[data-equipo-por-confirmar]').filter({ visible: true }).first()
  await quieto()
  await tomar('05-registrado', { registrado: cenido(registrado), fila, marca: cenido(marca) }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Avería de «${ESCRITO}» reportada con el equipo por confirmar.`)
