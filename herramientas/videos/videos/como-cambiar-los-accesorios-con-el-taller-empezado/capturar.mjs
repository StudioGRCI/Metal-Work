/**
 * Las capturas de «Cómo cambiar los accesorios con el taller empezado» (PR 406), con la cuenta de
 * prueba de Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cambiar-los-accesorios-con-el-taller-empezado/capturar.mjs horizontal
 *
 * Detrás de «Cómo crear la OT en el sistema», «Cómo corregir la ficha de una OT» y «Cómo cambiar de
 * cliente la unidad de una OT», sobre la misma OT; si no corrieron, Administración la crea fuera de
 * cámara. También fuera de cámara, Producción reporta su primer avance y un accesorio recibe su
 * visto bueno. Se detiene si la OT ya tiene un cambio de accesorios.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'
import {
  ACCESORIO_CON_VISTO_BUENO, ACCESORIO_NUEVO, alBorde, asegurarLaOtDeLaTolva, empezarElTaller, fichaDeTaller, LO_QUE_NO_SE_MUESTRA,
} from '../../scripts/ordenes-de-prueba.mjs'

const MOTIVO = 'El cliente pidió un toldo y ya no quiere el porta pico y porta pala.'

const formato = formatoPedido()
const ot = await asegurarLaOtDeLaTolva(formato)
if (enLaBaseDelBanco(`select count(*) from public.ot_cambios_de_accesorios where orden_id = '${ot.id}'`) !== '0') {
  throw new Error(`La OT ${ot.numero} ya tiene un cambio de accesorios: rehaz el banco con preparar.sh antes de otra corrida.`)
}
await empezarElTaller(ot, formato)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: LO_QUE_NO_SE_MUESTRA })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Órdenes de trabajo: la OT, ya en proceso.
await ir('/ordenes')
const fila = pagina.locator('main tr', { hasText: ot.numero }).first()
await fila.waitFor()
await tomar('01-lista', {
  entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }),
  numero: cenido(fila.locator('td').first().locator('a').first(), { margenVertical: 2 }),
  estado: fila.getByText('En proceso', { exact: true }),
}, { arriba: pagina.locator('main table').first() })

// 2. En el Resumen, la ficha dice que ya no se corrige y ofrece «Cambiar accesorios».
await fila.getByRole('link', { name: ot.numero }).click()
await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)
const ficha = pagina.locator('#ficha-tecnica')
await ficha.waitFor({ timeout: 30000 })
if (!(await ficha.evaluate((el) => el.open))) await ficha.locator('> summary').click()
const cambiar = ficha.locator('a[data-cambiar-accesorios]')
await cambiar.waitFor()
await quieto()
await alBorde(ficha)
await tomar('02-ficha', {
  titulo: cenido(ficha.locator('> summary').getByText('Ficha técnica de la OT')),
  aviso: cenido(ficha.locator('[data-ficha-ya-no-se-corrige]')),
  cambiar,
})

// 3. El motivo.
await cambiar.click()
await pagina.waitForURL(/\/cambiar-accesorios$/)
const formulario = pagina.locator('[data-cambiar-accesorios-form]')
await formulario.waitFor({ timeout: 30000 })
const motivo = formulario.locator('#cambio-motivo')
await motivo.fill(MOTIVO)
await quieto()
await tomar('03-motivo', {
  motivo: motivo.locator('xpath=ancestor::div[contains(@class,"space-y")][1]'),
}, { arriba: pagina.locator('main').first() })

// 4. Un accesorio que ya no va y uno nuevo.
const filas = formulario.locator('[data-accesorio-del-cambio]')
const sitio = await filas.locator('textarea').evaluateAll((os, d) => os.findIndex((o) => o.value.trim() === d), ACCESORIO_CON_VISTO_BUENO)
if (sitio < 0) throw new Error(`La OT no tiene el accesorio «${ACCESORIO_CON_VISTO_BUENO}».`)
const elQueYaNoVa = filas.nth(sitio)
const incluye = elQueYaNoVa.getByRole('checkbox', { name: 'Incluye' })
await incluye.uncheck()
await formulario.getByRole('button', { name: 'Agregar un accesorio' }).click()
const nuevo = formulario.locator('[data-accesorio-del-cambio="agrega"]')
await nuevo.locator('textarea').fill(ACCESORIO_NUEVO)
await quieto()
const tarjeta = filas.first().locator('xpath=ancestor::ul[1]')
await alBorde(tarjeta, 150)
await tomar('04-accesorios', {
  incluye: elQueYaNoVa.locator('label', { hasText: 'Incluye' }),
  fila: elQueYaNoVa,
  agregar: formulario.getByRole('button', { name: 'Agregar un accesorio' }),
  nuevo,
})

// 5. «Lo que va a cambiar», y guardar.
const loQueCambia = formulario.locator('[data-lo-que-va-a-cambiar]')
const guardar = formulario.locator('[data-guardar-cambio]')
await guardar.scrollIntoViewIfNeeded()
await pagina.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
await tomar('05-lo-que-cambia', { cambios: cenido(loQueCambia), guardar })

// 6. La OT, con la franja del cambio.
await guardar.click()
await pagina.waitForURL((u) => u.pathname === `/ordenes/${ot.id}`, { timeout: 60000 })
const franja = pagina.locator('[data-franja-cambio-de-accesorios]')
await franja.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await quieto()
await tomar('06-franja', {
  franja: cenido(franja),
  quien: franja.getByRole('link', { name: 'Ver el detalle y quién se alineó' }),
}, { arriba: pagina.locator('main').first() })

// 7. En la ficha de taller, el que cambió queda «Por revisar».
await ir(fichaDeTaller(ot))
const porRevisar = pagina.locator('[data-por-revisar]')
await porRevisar.waitFor({ timeout: 30000 })
await quieto()
const accesorios = porRevisar.locator('xpath=ancestor::ul[1]')
await alBorde(accesorios, 230)
await tomar('07-por-revisar', {
  revisar: porRevisar.locator('xpath=ancestor::li[1]'),
  nuevo: accesorios.locator('li', { hasText: ACCESORIO_NUEVO }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. La OT ${ot.numero} cambió sus accesorios.`)
