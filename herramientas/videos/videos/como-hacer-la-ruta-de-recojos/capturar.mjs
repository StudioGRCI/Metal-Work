/**
 * Las capturas de «Cómo hacer la ruta de recojos», con la cuenta de prueba del conductor de
 * Logística (`conductor.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-hacer-la-ruta-de-recojos/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración ya trae la lista del conductor, con la
 * OC-5587-MW primera y con su guía de remisión. El conductor sale a recogerla, la marca recogida y
 * la deja en almacén. El teléfono del proveedor, el número de la guía y el código interno salen
 * borrosos (la revisión los leería como datos reales o como importes), y también las medidas de los
 * materiales. Deja la compra en almacén:
 * rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OC = 'OC-5587-MW' // de los datos de demostración del banco

const { pagina, ir, tomar: tomarSinTapar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'conductor',
  tapar: (p) =>
    p.locator('main [data-tapar]').or(p.locator('main :is(p, span, li):not(:has(*))').filter({ hasText: /\d\.\d\d x|\d\/\d"/ })),
})

// Solo el número se tapa, no el renglón entero: se envuelve el trozo de texto que lo trae. El código
// interno también, porque la revisión lee «N3_10_26» como «3.10», un importe.
const numeros = () =>
  pagina.evaluate(() => {
    const patron = /\(\d{1,2}\)\s?\d{3}[ -]?\d{4}|T\d{3}-\d{4,}|[A-Z]{3}_[A-Z]{2}_N\d_\d+_\d+\/\d+/g
    const camina = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
    const nodos = []
    while (camina.nextNode()) {
      const n = camina.currentNode
      if (!n.parentElement.hasAttribute('data-tapar') && n.nodeValue.search(patron) >= 0) nodos.push(n)
    }
    for (const n of nodos) {
      // De atrás hacia adelante, para que los lugares de los primeros no se muevan.
      for (const m of [...n.nodeValue.matchAll(patron)].reverse()) {
        const trozo = document.createRange()
        trozo.setStart(n, m.index)
        trozo.setEnd(n, m.index + m[0].length)
        const envoltura = document.createElement('span')
        envoltura.setAttribute('data-tapar', '')
        trozo.surroundContents(envoltura)
      }
    }
  })
const tomar = async (...argumentos) => {
  await numeros()
  return tomarSinTapar(...argumentos)
}

const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]')

// 1. La lista del día.
await ir('/recojos')
const tarjeta = pagina.locator('main h2', { hasText: OC }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
await tarjeta.waitFor()
const porHacer = pagina.locator('main h2', { hasText: /^Por hacer/ })
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /Recojos/ }), seccion: porHacer }, { arriba: pagina.locator('main h1') })

// 2. La primera parada: adónde, cuánto pesa y su guía.
await tomar(
  '02-parada',
  {
    orden: cenido(tarjeta.locator('h2')),
    peso: cenido(tarjeta.getByText(/^Pesa/).first()),
    guia: tarjeta.getByRole('link', { name: /Guía de remisión/ }),
  },
  { arriba: tarjeta },
)

// 3. Cómo llegar y a quién llamar.
await tomar(
  '03-mapa',
  { mapa: tarjeta.getByRole('link', { name: /Abrir en el mapa/ }), llamar: tarjeta.getByRole('link', { name: /^Llamar/ }) },
  { arriba: tarjeta },
)

// 4. Salgo a recoger.
const salgo = tarjeta.getByRole('button', { name: 'Salgo a recoger' })
await tomar('04-salgo', { salgo, noSePudo: tarjeta.getByRole('button', { name: 'No se pudo recoger' }) }, { arriba: tarjeta })
await salgo.click()

// 5. Ya la recogí: la ventana, con fotos si quiere.
const recogi = tarjeta.getByRole('button', { name: 'Ya la recogí' })
await recogi.waitFor({ timeout: 20000 })
await tomar('05-en-recojo', { estado: tarjeta.getByText('En recojo', { exact: true }), recogi }, { arriba: tarjeta })
await recogi.click()
await ventana.waitFor()
const siRecogi = ventana.getByRole('button', { name: 'Sí, ya la recogí' })
await tomar('06-fotos', { fotos: ventana.locator('fieldset'), siRecogi })
await siRecogi.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })

// 6. La dejé en almacén: pide confirmar, porque no se deshace.
const deje = tarjeta.getByRole('button', { name: 'La dejé en almacén' })
await deje.waitFor({ timeout: 20000 })
await tomar('07-recogida', { estado: tarjeta.getByText('Recogida', { exact: true }), deje }, { arriba: tarjeta })
await deje.click()
await ventana.waitFor()
const siDeje = ventana.getByRole('button', { name: 'Sí, la dejé' })
await tomar('08-confirmar', { aviso: ventana.getByText(/^Almacén recibe el ingreso/), siDeje })
await siDeje.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })

// 7. Dejada: queda en el día, con su hora.
const hoy = pagina.locator('section[aria-labelledby="recojos-de-hoy"]')
const dejada = hoy.locator('li', { hasText: OC }).filter({ hasText: 'En almacén' }).first()
await dejada.waitFor({ timeout: 20000 })
const recogida = hoy.locator('li', { hasText: OC }).filter({ hasText: 'Recogida' }).first()
await tomar('09-dejada', { recogida, dejada }, { arriba: hoy.locator('li', { hasText: 'En almacén' }).first() })

await cerrar()
console.log(`Capturas de ${formato} listas. El conductor dejó ${OC} en almacén.`)
