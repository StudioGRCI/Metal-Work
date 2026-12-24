/**
 * Las capturas de «Cómo hacer la OC de tu área» para Administración, con la cuenta de prueba
 * `administracion.local@metalwork.test` en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-hacer-la-oc-de-tu-area-en-administracion/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. El área emite una OC de su oficina desde «Mis órdenes de
 * compra», Gerencia la aprueba fuera de cámara, el área adjunta la boleta (un PDF inventado con
 * `pdfConTexto`) y la marca «Recibido». El precio y el total son inventados y se declaran
 * (`montosInventados`); el RUC del proveedor sale borroso. Deja una OC nueva en el banco: rehacerlo
 * antes de otra corrida, o correrlo después del de otra área: cada área ve solo sus órdenes. Es el
 * mismo camino que el video de Recursos Humanos, con otra cuenta, otro material y otros montos.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CUENTA = 'administracion'
const PROVEEDOR = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.'
const MOTIVO = 'Detergente para la limpieza de las oficinas de este mes.'
const MATERIAL = 'DETERGENTE'
const CANTIDAD = '2'
const PRECIO = '35.00' // por saco, inventado: 2 SACO → S/ 70.00, con boleta es el precio final
const MONTOS = [{ moneda: 'PEN', valor: 35 }, { moneda: 'PEN', valor: 70 }]

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: CUENTA,
  montosInventados: MONTOS,
  // El RUC del proveedor no es parte de esta tarea.
  tapar: (p) =>
    p.locator(':is(main, [role="dialog"], [role="listbox"]) :is(.tabular, p, span, strong, li, td, div):not(:has(*))').filter({ hasText: /RUC\s*\d|\b\d{11}\b/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]')

async function elegir(disparador, texto) {
  await disparador.click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  await pagina.locator('[role="option"]', { hasText: texto }).first().click()
}

// El padrón de las áreas lo lleva Administración (PR 376): el proveedor de la demostración se suma aquí, solo en el banco.
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
await base.query('update public.proveedores set de_administracion = true where razon_social = $1', [PROVEEDOR])
await base.query('update public.materiales set de_oficina = true where descripcion = $1', [MATERIAL])
await base.end()

// 1. Mis órdenes de compra, en el menú del área.
await ir('/compras/mi-area')
const nueva = pagina.getByRole('button', { name: /Nueva OC de tu área/ })
await nueva.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Mis órdenes de compra/ }), nueva })

// Hasta que se pone el precio, los totales dicen «S/ 0.00»: la revisión los leería como importes sin
// declarar. Se esconden (no se tapan: borroso se funde con la toma del precio) y vuelven en el paso 4.
const ceros = () => ventana.locator(':is(p, span, strong, div)').filter({ hasText: /^(Subtotal sin IGV|IGV|Total con IGV|Total)\s*S\/\s*0\.00$/ })
const esconderCeros = (si) => ceros().evaluateAll((lugares, si) => { for (const el of lugares) el.style.visibility = si ? 'hidden' : '' }, si)

// 2. El proveedor y para qué se compra.
await nueva.click()
await ventana.waitFor()
await elegir(ventana.locator('#ocd-proveedor'), PROVEEDOR)
await ventana.locator('#ocd-motivo').fill(MOTIVO)
await ventana.locator('#ocd-motivo').blur()
await ventana.locator('#ocd-comprobante').selectOption('false')
await esconderCeros(true)
await tomar('02-proveedor', { proveedor: ventana.locator('#ocd-proveedor'), motivo: ventana.locator('#ocd-motivo') })

// 3. El código interno ya viene OFICINA; el comprobante, con boleta.
await esconderCeros(true)
await tomar('03-codigo', { codigo: ventana.locator('#ocd-codigo'), comprobante: ventana.locator('#ocd-comprobante') })

// 4. El material, la cantidad y el precio.
await esconderCeros(false)
await elegir(ventana.locator('[id^="ocd-mat-"]').first(), MATERIAL)
const cantidad = ventana.locator('[id^="ocd-cant-"]').first()
await cantidad.fill(CANTIDAD)
const precio = ventana.locator('[id^="ocd-precio-"]').first()
await precio.fill(PRECIO)
await precio.blur()
await tomar('04-material', { material: ventana.locator('[id^="ocd-mat-"]').first(), cantidad, precio })

// 5. El total, y emitir.
const total = ventana.getByText(/^Total\s/).last()
const emitir = ventana.getByRole('button', { name: 'Emitir orden de compra' })
await tomar('05-emitir', { emitir, total: cenido(total) })
await emitir.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const filaNueva = pagina.locator('tbody tr[data-compra^="OC-"]').first()
await filaNueva.getByText('Espera a Gerencia').last().waitFor({ timeout: 30000 })
const numero = await filaNueva.getAttribute('data-compra')
const id = (await filaNueva.getAttribute('id')).replace(/^oc-/, '')
const fila = pagina.locator(`tbody tr[data-compra="${numero}"]`)
await pagina.waitForLoadState('networkidle')
await tomar('06-espera', { orden: cenido(fila.getByText(numero, { exact: true }).first()), espera: fila.getByText('Espera a Gerencia').last() })

// Fuera de cámara: Gerencia la aprueba.
{
  const gerencia = await entrar('gerencia', formato)
  await gerencia.ir('/compras/aprobacion')
  const tarjeta = gerencia.pagina.locator(`[id="OC-${id}"]`)
  await tarjeta.waitFor({ timeout: 30000 })
  await tarjeta.getByRole('button', { name: 'Aprobar', exact: true }).click()
  await tarjeta.locator(`[data-decidida="${numero}"]`).waitFor({ timeout: 30000 })
  await gerencia.contexto.close()
  console.log(`  fuera de cámara: Gerencia aprobó la ${numero}`)
}

// 6. Aprobada: el área adjunta la boleta.
await ir('/compras/mi-area')
const adjuntar = fila.getByRole('button', { name: `Adjuntar el comprobante de la ${numero}` })
await adjuntar.waitFor({ timeout: 30000 })
await tomar('07-aprobada', { estado: fila.locator('td').nth(2), adjuntar })
await adjuntar.click()
await ventana.waitFor()
await ventana.locator('input[type="file"]').setInputFiles({
  name: 'boleta.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['BOLETA DE VENTA (documento de prueba)', `Para la ${numero}`, 'Banco local de Metal Work: no es una boleta real.']),
})
const subir = ventana.getByRole('button', { name: 'Adjuntar', exact: true })
await tomar('08-boleta', { archivo: ventana.locator('[class*="group/archivo"]').first(), subir })
await subir.click()
await ventana.getByText('boleta.pdf').last().waitFor({ timeout: 30000 }).catch(() => {})
await pagina.waitForTimeout(1500)
await ventana.getByRole('button', { name: 'Cerrar' }).first().click().catch(() => {})
await ventana.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})

// 7. Cuando llega, «Recibido».
await ir('/compras/mi-area')
const recibido = fila.getByRole('button', { name: `Marcar recibida la ${numero}` })
await recibido.waitFor({ timeout: 30000 })
await recibido.click()
await ventana.waitFor()
const ya = ventana.getByRole('button', { name: 'Sí, ya llegó' })
await tomar('09-recibido', { confirmar: ventana.getByText(/no se deshace/).first(), ya })
await ya.click()
await fila.getByText('Recibida · falta el pago').last().waitFor({ timeout: 30000 })
await ventana.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)
await tomar('10-recibida', { orden: cenido(fila.getByText(numero, { exact: true }).first()), estado: fila.getByText('Recibida · falta el pago').last() })

await cerrar()
console.log(`Capturas de ${formato} listas. ${CUENTA} emitió y recibió la ${numero}.`)
