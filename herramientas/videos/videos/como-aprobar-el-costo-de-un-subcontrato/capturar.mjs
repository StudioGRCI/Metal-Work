/**
 * Las capturas de «Cómo aprobar el costo de un subcontrato», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-el-costo-de-un-subcontrato/capturar.mjs horizontal
 *
 * Entrega 6 de Administración (PR 381). Fuera de cámara, RR. HH. da de alta a un contratista de
 * prueba (JUAN QUISPE PRUEBA, RUC de prueba), le registra un subcontrato de mano de obra por un
 * monto INVENTADO de S/ 3,500.00 y le sube un recibo de S/ 1,750.00. En cámara, Gerencia lo ve en
 * «Por decidir», abre el subcontrato, revisa el costo y lo aprueba; queda aprobado y el recibo ya
 * puede pagarse. Los importes de la demostración, RUC y cuentas salen borrosos.
 * Sobre un banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { altaContratista, reciboDeContratista, rucDePrueba, subcontratoDeManoDeObra } from '../../scripts/honorarios-de-prueba.mjs'

const formato = formatoPedido()
const NOMBRE = 'JUAN QUISPE PRUEBA'
const RUC = rucDePrueba('70418001')
const PACTADO = 3500 // inventado
const RECIBO = 1750 // inventado

if (enLaBaseDelBanco(`select count(*) from subcontratistas where ruc = '${RUC}'`) !== '0')
  throw new Error(`${NOMBRE} ya está en el banco: corre este video sobre un banco recién preparado.`)

// Fuera de cámara: RR. HH. registra el trabajo y su recibo; el costo queda por aprobar.
const rrhh = await entrar('rrhh', formato)
await altaContratista(rrhh, { ruc: RUC, nombre: NOMBRE })
const sc = await subcontratoDeManoDeObra(rrhh, { ruc: RUC, descripcion: 'FORRADO DE PAREDES DE FURGÓN', monto: PACTADO, codigo: 'FUL_CM_N3_10_26/43' })
await reciboDeContratista(rrhh, sc.id, { numero: 'E001-72', bruto: RECIBO })
await rrhh.contexto.close()
if (enLaBaseDelBanco(`select costo_estado from subcontratos where id = '${sc.id}'`) !== 'POR_APROBAR')
  throw new Error(`El costo del ${sc.numero} no quedó por aprobar.`)
console.log(`  fuera de cámara: ${NOMBRE}, ${sc.numero} por aprobar y su recibo E001-72`)

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: PACTADO }, { moneda: 'PEN', valor: RECIBO }],
  tapar: (p) => p.locator('[data-tapar], [data-cuenta]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [PACTADO, RECIBO] })
const titulo = pagina.locator('main h1')

// 1. Por decidir: la cifra de subcontratos.
await ir('/por-decidir')
const cifra = pagina.locator('main a, main div', { hasText: /^Subcontratos\s*\d/ }).last()
await cifra.waitFor()
await pagina.mouse.move(0, 0)
await tomar('01-por-decidir', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Por decidir/ }),
  cifra,
}, { arriba: titulo })

// 2. Más abajo, el costo que espera, con quién lo pide y desde cuándo.
const fila = pagina.locator('main tr', { hasText: sc.numero })
await fila.scrollIntoViewIfNeeded()
await pagina.evaluate(() => window.scrollBy(0, 200))
await pagina.mouse.move(0, 0)
const boton = fila.getByRole('link', { name: 'Aprobar u observar' }).or(fila.getByRole('button', { name: 'Aprobar u observar' }))
await tomar('02-fila', { fila, boton })

// 3. El subcontrato: el costo frente a Gerencia.
await boton.click()
await pagina.waitForURL(/\/subcontratos\/[0-9a-f-]{36}/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const costo = pagina.locator('[data-costo]')
await costo.waitFor()
await costo.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('03-costo', {
  costo,
  espera: costo.getByText(/^Espera desde/),
  aprobar: pagina.locator('[data-aprobar-costo]'),
  observar: pagina.locator('[data-observar-costo]'),
})

// 4. Aprobar, con una nota opcional para RR. HH.
await pagina.locator('[data-aprobar-costo]').click()
const v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('textarea[name="motivo"]').fill('Conforme con lo pactado.')
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('04-aprobar', {
  titulo: cenido(v.locator('h2').first()),
  nota: v.locator('textarea[name="motivo"]').locator('xpath=ancestor::*[.//label][1]'),
  boton: v.getByRole('button', { name: 'Aprobar', exact: true }),
})

// 5. Aprobado: queda con quién, cuándo y por cuánto; el recibo ya puede pagarse.
await v.getByRole('button', { name: 'Aprobar', exact: true }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const aprobado = pagina.locator('[data-costo="APROBADO"]')
await aprobado.waitFor({ timeout: 30000 })
if (enLaBaseDelBanco(`select costo_estado from subcontratos where id = '${sc.id}'`) !== 'APROBADO')
  throw new Error(`La pantalla dice aprobado, pero la base no: el ${sc.numero} no cambió.`)
await aprobado.scrollIntoViewIfNeeded()
await pagina.mouse.move(0, 0)
await tomar('05-aprobado', {
  costo: aprobado,
  historial: aprobado.locator('[data-historial-costo]'),
  recibo: pagina.locator('li[data-recibo="E001-72"]'),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia aprobó el costo del ${sc.numero}.`)
