/**
 * Las capturas de «Cómo cargar el recibo por honorarios que falta», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-el-recibo-por-honorarios-que-falta/capturar.mjs horizontal
 *
 * Contabilidad carga el recibo que RR. HH. dejó vacío (migración 20261227700000, PR 402). Fuera de
 * cámara, RR. HH. marca a dos personas de la demostración que emiten recibo, con RUC de prueba
 * (borrosos) y un monto fijo INVENTADO de S/ 2,000.00, y carga el de diciembre de la primera; a la
 * segunda le falta. También da de alta a un contratista de prueba y le registra un subcontrato de
 * mano de obra por S/ 4,000.00 inventados. En cámara, Contabilidad carga el de la segunda persona y
 * sube el recibo de S/ 2,000.00 del contratista. Los demás importes, el RUC y la cuenta salen
 * borrosos. Sobre un banco recién preparado.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import {
  altaContratista,
  cargarRxh,
  marcarRxh,
  PDF_DE_PRUEBA,
  personaSinRxh,
  rucDePrueba,
  subcontratoDeManoDeObra,
} from '../../scripts/honorarios-de-prueba.mjs'

const formato = formatoPedido()
const FIJO = 2000 // inventado
const RETENCION = 160 // el 8 %
const NETO = 1840
const POR_APROBAR = 4000 // los dos recibos de S/ 2,000
const UMBRAL = 1500 // desde cuánto pide SUNAT la retención: una regla pública, no un dato de la casa
// La revisión admite hasta cuatro montos inventados: el contratista cobra lo mismo que la persona
// y su subcontrato se pactó por lo mismo que suman los dos recibos por aprobar.
const PACTADO = POR_APROBAR
const BRUTO_MO = FIJO
const DE_RRHH = 'E001-418'
const NUMERO = 'E001-419'
const NUMERO_MO = 'E001-73'
const CONTRATISTA = 'PEDRO SALAS PRUEBA'
const RUC_MO = rucDePrueba('70419001')

if (enLaBaseDelBanco(`select count(*) from rxh_personal`) !== '0' || enLaBaseDelBanco(`select count(*) from subcontratistas where ruc = '${RUC_MO}'`) !== '0')
  throw new Error('El banco ya tiene recibos del personal o el contratista de prueba: corre este video sobre un banco recién preparado.')

// Fuera de cámara: RR. HH. marca a dos personas, carga el recibo de la primera y registra el subcontrato.
const primera = personaSinRxh()
const segunda = personaSinRxh([primera.id])
const rrhh = await entrar('rrhh', formato)
await marcarRxh(rrhh, primera.id, { ruc: rucDePrueba('50418001'), monto: FIJO })
await cargarRxh(rrhh, primera.id, { numero: DE_RRHH })
await marcarRxh(rrhh, segunda.id, { ruc: rucDePrueba('50418002'), monto: FIJO })
await altaContratista(rrhh, { ruc: RUC_MO, nombre: CONTRATISTA })
const sc = await subcontratoDeManoDeObra(rrhh, { ruc: RUC_MO, descripcion: 'PINTADO DE CHASIS', monto: PACTADO, codigo: 'FUL_CM_N3_10_26/43' })
await rrhh.contexto.close()
console.log(`  fuera de cámara: ${primera.nombre} con su recibo ${DE_RRHH}; a ${segunda.nombre} le falta; ${sc.numero} de ${CONTRATISTA}`)

const montos = [FIJO, RETENCION, NETO, POR_APROBAR]
const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  montosInventados: montos.map((valor) => ({ moneda: 'PEN', valor })),
  // El número del subcontrato, en la letra de su título, la revisión lo lee como un DNI: ahí sale borroso.
  tapar: (p) => p.locator('[data-tapar], [data-cuenta], input[name="ruc"], main h1 .font-mono'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [...montos, UMBRAL] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.getByRole('dialog')
const campo = (v, nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')
const grilla = (v, nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::div[contains(@class,"grid")][1]')

// 1. Recibos del personal: quiénes emiten, y a la segunda persona le falta el suyo.
await ir('/rrhh/recibos-por-honorarios')
const quienes = pagina.locator('#quienes-emiten')
const persona = pagina.locator(`[data-persona-rxh="${segunda.id}"]`)
await persona.waitFor()
await pagina.mouse.move(0, 0)
await tomar('01-quienes', { entrada: menu.getByRole('link', { name: /^Recibos del personal/ }), persona }, { arriba: quienes })

// 2. El botón de arriba.
const cargar = pagina.locator('[data-cargar-rxh]')
await tomar('02-boton', { cargar }, { arriba: pagina.locator('main h1') })

// 3. La persona y el número.
await cargar.click()
await ventana.waitFor()
await ventana.locator('select[name="trabajador_id"]').selectOption(segunda.id)
await ventana.locator('input[name="numero"]').fill(NUMERO)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-persona', { persona: campo(ventana, 'trabajador_id'), numero: grilla(ventana, 'numero') })

// 4. El periodo que le falta, su monto fijo y la retención.
const retencion = ventana.getByText('Tesorería paga', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]')
await tomar('04-periodo', { periodo: grilla(ventana, 'desde'), monto: campo(ventana, 'monto'), retencion })

// 5. El PDF y cargar.
await ventana.locator('input[name="archivo"]').setInputFiles({ name: `RxH ${NUMERO}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`RECIBO POR HONORARIOS ${NUMERO}`) })
await pagina.evaluate(() => document.activeElement?.blur())
const enviar = ventana.locator('button[type="submit"]')
await tomar('05-archivo', {
  archivo: campo(ventana, 'archivo'),
  cargar: enviar,
})
await enviar.click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })
if (enLaBaseDelBanco(`select u.correo from rxh_personal r join usuarios u on u.id = r.registrado_por where r.numero = '${NUMERO}'`) !== 'contabilidad.local@metalwork.test')
  throw new Error(`El recibo ${NUMERO} no quedó a nombre de Contabilidad.`)

// 7. Por aprobar: el suyo, con «lo cargó Contabilidad», y el de RR. HH., que lleva RR. HH.
await ir('/rrhh/recibos-por-honorarios?ver=por-aprobar')
const suyo = pagina.locator(`[data-rxh="${NUMERO}"]`)
const deRrhh = pagina.locator(`[data-rxh="${DE_RRHH}"]`)
await suyo.getByText('lo cargó Contabilidad').first().waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('07-cargado', { recibo: suyo, deRrhh }, { arriba: pagina.locator('main h1') })

// 8. El subcontrato de mano de obra del contratista, con su botón.
await ir(`/subcontratos/${sc.id}`)
const subir = pagina.locator('[data-subir-recibo]')
await subir.waitFor()
await tomar('08-subcontrato', { entrada: menu.getByRole('link', { name: /^Subcontratos/ }), subir }, { arriba: pagina.locator('main h1') })

// 9. El recibo del contratista: número y monto en bruto.
await subir.click()
await ventana.waitFor()
await ventana.locator('input[name="numero"]').fill(NUMERO_MO)
await ventana.locator('input[name="monto_bruto"]').fill(String(BRUTO_MO))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('09-recibo', { numero: campo(ventana, 'numero'), bruto: campo(ventana, 'monto_bruto') })
await ventana.locator('input[type="file"]').setInputFiles({ name: `RxH ${NUMERO_MO}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`RECIBO POR HONORARIOS ${NUMERO_MO}`) })
await ventana.getByRole('button', { name: 'Registrar recibo' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 30000 })

// 10. Queda en el subcontrato, con «lo cargó Contabilidad».
const recibo = pagina.locator(`[data-recibo="${NUMERO_MO}"]`)
await recibo.locator('[data-subido-por-contabilidad]').waitFor({ timeout: 30000 })
await pagina.mouse.move(0, 0)
await tomar('10-subido', { recibo, marca: cenido(recibo.locator('[data-subido-por-contabilidad]')) }, { arriba: recibo })

await cerrar()
console.log(`Capturas de ${formato} listas. Contabilidad cargó ${NUMERO} de ${segunda.nombre} y subió ${NUMERO_MO} de ${CONTRATISTA}.`)
