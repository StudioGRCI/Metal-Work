/**
 * Las capturas de «Cómo sumar un proveedor a Administración», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-sumar-un-proveedor-a-administracion/capturar.mjs horizontal
 *
 * Entrega 3 de Administración (PR 376): cada proveedor lleva su marca (Administración, Logística o
 * las dos), sin duplicar el padrón. Administración abre su padrón, mira los de Logística, suma uno
 * con «Sumar a Administración» y lo ve en el suyo con la marca de los dos. El RUC, el contacto y las
 * cuentas de los proveedores de la demostración salen borrosos. Deja la marca en el banco:
 * rehacerlo antes de otra corrida (el script se para si el proveedor ya es de Administración).
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PROVEEDOR = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.' // de los datos de demostración del banco

if (enLaBaseDelBanco(`select de_administracion from proveedores where razon_social = '${PROVEEDOR}'`) !== 'f') {
  throw new Error(`${PROVEEDOR} ya es de Administración o no está: rehacer el banco antes de capturar.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  // Documento, contacto y cuentas de cada proveedor; y lo mismo donde bajan a la celda del nombre
  // (hasta 1700 px el contacto y las cuentas, y en el teléfono también el RUC).
  tapar: (p) =>
    p.locator(
      'tr[data-proveedor] td:nth-child(2), tr[data-proveedor] td:nth-child(3), tr[data-proveedor] td:nth-child(6), [data-cuentas-en-ficha], [data-contacto-en-ficha], [data-documento-en-ficha]',
    ),
})
const tomar = tapando(pagina, tomarEntera)
const main = pagina.locator('main')
const pestana = (nombre) => main.getByRole('link', { name: nombre, exact: true })
const fila = () => pagina.locator('tr[data-proveedor]', { hasText: PROVEEDOR }).first()

// 1. Compras de oficina › Proveedores de Administración: su padrón, todavía vacío.
await ir('/proveedores?de=oficina')
await pagina.getByRole('heading', { name: 'Proveedores de Administración' }).waitFor()
const vacio = pagina.getByText('Aún no hay proveedores de Administración')
await vacio.waitFor()
await tomar('01-entrada', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Proveedores de\s*Administración/ }),
  vacio: vacio.locator('xpath=ancestor::td[1]'),
  nuevo: main.getByRole('button', { name: /Nuevo proveedor de oficina/ }),
})

// 2. «De Logística»: el padrón de Logística, sin copiarlo. Se busca al proveedor por su nombre.
await pestana('De Logística').click()
await pagina.waitForURL((u) => u.searchParams.get('de') === 'logistica', { timeout: 30000 })
const buscador = pagina.getByRole('searchbox', { name: 'Buscar proveedores' })
await buscador.fill('San Jorge')
await pagina.waitForURL((u) => u.searchParams.get('q') === 'San Jorge', { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await fila().waitFor()
await buscador.blur()
await pagina.mouse.move(0, 0)
await tomar('02-logistica', {
  pestana: pestana('De Logística'),
  buscador,
  proveedor: cenido(fila().getByText(PROVEEDOR, { exact: true })),
})

// 3. «Sumar a Administración» en su fila. A 1440 px la tabla ya cabe entera; correrla al fondo queda por si
// otro formato la hace pasar del borde, como lo haría la persona.
const alFondo = () => fila().locator('xpath=ancestor::div[contains(@class,"overflow-x-auto")][1]').evaluate((d) => { d.scrollLeft = d.scrollWidth })
await alFondo()
const sumar = fila().locator('[data-proveedor-de-oficina="sumar"]')
await sumar.hover()
await tomar('03-sumar', { sumar }, { arriba: fila() })

// 4. Lleva la marca de los dos.
await sumar.click()
const sacar = fila().locator('[data-proveedor-de-oficina="sacar"]')
await sacar.waitFor({ timeout: 30000 })
if (enLaBaseDelBanco(`select de_administracion and de_logistica from proveedores where razon_social = '${PROVEEDOR}'`) !== 't') {
  throw new Error('La base no marcó al proveedor como de Administración y de Logística.')
}
await alFondo()
await pagina.mouse.move(0, 0)
await tomar('04-sumado', {
  marca: fila().getByText('Administración y Logística', { exact: true }),
  sacar,
}, { arriba: fila() })

// 5. En su padrón, listo para la OC de oficina.
await ir('/proveedores?de=oficina')
await fila().waitFor()
await tomar('05-tu-padron', {
  pestana: pestana('De Administración'),
  proveedor: fila().locator('td').first().locator('p').first(),
  nuevo: main.getByRole('button', { name: /Nuevo proveedor de oficina/ }),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Administración sumó ${PROVEEDOR} a su padrón.`)
