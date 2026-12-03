/**
 * Las capturas de «Cómo registrar un subcontrato de mano de obra», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-subcontrato-de-mano-de-obra/capturar.mjs horizontal
 *
 * Es el primero de los cinco videos del subcontrato de mano de obra, que van en este orden sobre
 * el mismo banco, recién preparado:
 *
 *   1. como-registrar-un-subcontrato-de-mano-de-obra            (Recursos Humanos)
 *   2. como-reportar-el-avance-de-un-subcontrato-de-mano-de-obra (Supervisor de Producción)
 *   3. como-cargar-el-recibo-de-un-subcontrato-de-mano-de-obra   (Recursos Humanos)
 *   4. como-pagar-el-recibo-de-un-subcontrato-de-mano-de-obra    (Tesorería)
 *   5. como-revisar-los-recibos-por-honorarios-de-mano-de-obra   (Contabilidad)
 *
 * Recursos Humanos da de alta al soldador en su padrón y registra su subcontrato, con el código
 * interno y el área para la que va. El soldador, su RUC, su cuenta y lo pactado son inventados;
 * el RUC, la cuenta y los importes salen borrosos. Deja un subcontrato vigente (el siguiente
 * número SC-… de la serie) que usan los cuatro videos que siguen.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
export const SOLDADOR = 'LUIS ROJAS PRUEBA'
export const CODIGO = 'PLA_CM_N3_10_26/44' // de la demostración: la plataforma que Producción ya está armando
const TRABAJO = 'Soldadura de la estructura y los travesaños de la plataforma, con el material que entrega Metal Work.'
const PACTADO = '2800'
const INICIO = '2026-12-03'
const FIN = '2026-12-17'

/** Un RUC de persona natural (empieza con 10) con su dígito de control: inventado, y nunca se ve. */
function rucDePrueba(cuerpo) {
  const base10 = `10${cuerpo}`.slice(0, 10)
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  const suma = pesos.reduce((t, p, i) => t + Number(base10[i]) * p, 0)
  let d = 11 - (suma % 11)
  if (d === 10) d = 0
  if (d === 11) d = 1
  return `${base10}${d}`
}
const RUC = rucDePrueba('60000017')

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  // El RUC y la cuenta del soldador se escriben, pero no se leen; lo pactado, tampoco.
  tapar: (p) => p.locator('[data-tapar], input[name="ruc"], input[name="numero_cuenta"], input[name="cci"], input[name="monto"]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Subcontratos de mano de obra, en el menú de Recursos Humanos, con sus dos pestañas.
await ir('/rrhh/subcontratos')
const pestana = pagina.locator('main').getByRole('link', { name: 'Subcontratistas', exact: true })
await pestana.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Subcontratos/ }), pestana })

// 2. El soldador, en el padrón de Recursos Humanos.
await pestana.click()
await pagina.waitForURL(/vista=subcontratistas/)
const nuevoSubcontratista = pagina.locator('[data-nuevo-subcontratista]')
await nuevoSubcontratista.waitFor()
await tomar('02-padron', { pestana: pagina.locator('main').getByRole('link', { name: 'Subcontratistas', exact: true }), nuevo: nuevoSubcontratista })
await nuevoSubcontratista.click()
await ventana.waitFor()
await ventana.locator('input[name="ruc"]').fill(RUC)
await ventana.locator('input[name="nombre"]').fill(SOLDADOR)
await ventana.locator('input[name="banco"]').fill('BCP')
await ventana.locator('input[name="numero_cuenta"]').fill('19160000017099')
await ventana.locator('input[name="cci"]').fill('00219116000001709955')
await pagina.evaluate(() => document.activeElement?.blur())
const darDeAlta = ventana.getByRole('button', { name: 'Dar de alta' })
await tomar('03-alta', {
  ruc: campo(ventana.locator('input[name="ruc"]')),
  nombre: campo(ventana.locator('input[name="nombre"]')),
  cuenta: campo(ventana.locator('input[name="numero_cuenta"]')),
  darDeAlta,
})
await darDeAlta.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
const fila = pagina.locator(`[data-subcontratista="${RUC}"]`)
await fila.waitFor({ timeout: 20000 })
await tomar('04-en-el-padron', { fila })

// 3. Su subcontrato: quién, qué trabajo, para qué área y de qué código interno.
await ir('/rrhh/subcontratos')
const nuevo = pagina.locator('[data-nuevo-subcontrato]')
await nuevo.waitFor()
await tomar('05-nuevo', { nuevo })
await nuevo.click()
await ventana.waitFor()
await pagina.getByRole('combobox', { name: 'Subcontratista' }).click()
await pagina.keyboard.type('rojas')
await pagina.getByRole('option', { name: new RegExp(SOLDADOR) }).first().click()
await ventana.locator('textarea[name="descripcion"]').fill(TRABAJO)
await ventana.locator('select[name="area"]').selectOption('PRD')
const codigo = ventana.locator('input[name="codigo_interno"]')
await codigo.fill(CODIGO)
await codigo.blur()
await ventana.locator('input[name="monto"]').fill(PACTADO)
await ventana.locator('input[name="fecha_inicio"]').fill(INICIO)
await ventana.locator('input[name="fecha_fin"]').fill(FIN)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('06-quien-y-que', {
  quien: campo(pagina.locator('#sc-subcontratista')),
  trabajo: campo(ventana.locator('textarea[name="descripcion"]')),
})
await tomar('07-area-y-codigo', { area: campo(ventana.locator('#sc-area')), codigo: campo(ventana.locator('#sc-codigo')) })
const registrar = ventana.getByRole('button', { name: 'Registrar subcontrato' })
await registrar.scrollIntoViewIfNeeded()
await tomar('08-pactado', {
  pactado: campo(ventana.locator('#sc-monto')),
  inicio: campo(ventana.locator('#sc-inicio')),
  fin: campo(ventana.locator('#sc-fin')),
  registrar,
})

// 4. Registrado: el sistema le pone su número y lo abre.
await registrar.click()
await pagina.waitForURL(/\/rrhh\/subcontratos\/[0-9a-f-]{36}$/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const numero = (await pagina.locator('main h1').first().innerText()).trim().split(/\s/)[0]
if (!/^SC-\d{4}-\d{4}$/.test(numero)) {
  console.error(`El subcontrato no quedó registrado con su número (se leyó «${numero}»).`)
  process.exit(1)
}
await pagina.locator('[data-avance]').first().waitFor()

// 5. En la lista: con su número, su código, su área y, todavía, sin avance reportado. (El número
// se enseña aquí y no en el título del subcontrato: en esa letra, la revisión lo lee como un DNI.)
await ir('/rrhh/subcontratos')
const enLista = pagina.locator(`[data-subcontrato="${numero}"]`)
await enLista.waitFor()
await tomar('09-en-la-lista', {
  fila: enLista,
  numero: enLista.getByRole('link', { name: numero }).first(),
  avance: cenido(enLista.getByText(/Todavía nadie reportó su avance/)),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Recursos Humanos registró ${numero} para ${SOLDADOR}, código ${CODIGO}.`)
