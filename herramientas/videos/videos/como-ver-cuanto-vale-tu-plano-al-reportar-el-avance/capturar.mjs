/**
 * Las capturas de «Cómo ver cuánto vale tu plano al reportar el avance», con la cuenta de
 * prueba del supervisor de Producción (`sup.prd.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-cuanto-vale-tu-plano-al-reportar-el-avance/capturar.mjs horizontal
 *
 * El supervisor ve en «Planos y etapas» cuánto vale cada plano de la unidad, sube el reporte
 * del código, elige el plano en «Sobre qué» y, junto a «Va en (%)», lee «Este plano vale 40 %
 * de la unidad». Pone cuánto lleva de ese plano, su gente, y sube el reporte.
 *
 * No sale ningún monto: el reporte diario no trae importes.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de la demostración: la tolva de la OT 0001-2026
const PLANO = 'Plano P-02' // el de Producción: «Ensamble de la tolva y compuerta», 40 % de la unidad
const VALE = '40 % de la unidad'
const ASUNTO = 'Ensamble de la tolva'
const DESCRIPCION = 'Se armaron el piso y los laterales de la tolva. Falta la compuerta.'
const AVANCE = '35'
const HORAS = '8'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.prd' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Planos y etapas: cada plano dice cuánto vale de la unidad.
await ir('/planos')
const tarjeta = pagina.locator(`[data-codigo="${CODIGO}"]`).filter({ has: pagina.locator('[data-plano]') }).first()
await tarjeta.waitFor()
const plano = tarjeta.locator('[data-plano]').first()
const valeEnLista = plano.getByText(VALE).first()
await valeEnLista.waitFor()
await tomar('01-planos', { entrada: menu.getByRole('link', { name: 'Planos y etapas' }), plano, vale: cenido(valeEnLista) }, { arriba: tarjeta })

// 2. Arriba, el código que todavía no tiene reporte de hoy.
const subirElDeHoy = pagina.getByRole('link', { name: new RegExp(`Subir el reporte.*${CODIGO.replace('/', '\\/')}`) }).first()
await subirElDeHoy.waitFor()
await tomar('02-sin-reporte', { subir: subirElDeHoy }, { arriba: pagina.locator('main h1').first() })
await subirElDeHoy.click()
await pagina.waitForURL(/reportes-diarios\/nuevo/)

// 3. El reporte, con el código ya puesto: en «Sobre qué», el plano trae su porcentaje.
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
const sobre = pagina.locator('#rd-sobre-codigo-1-trabajo-1')
await sobre.waitFor({ timeout: 30000 })
await sobre.click()
const opcion = pagina.locator('#rd-sobre-codigo-1-trabajo-1-lista [role=option]').filter({ hasText: PLANO }).first()
await opcion.waitFor()
await tomar('03-sobre-que', { sobre: campo(sobre), opcion }, { arriba: sobre })
await opcion.click()

// 4. Junto a «Va en (%)»: cuánto vale ese plano de la unidad.
const vale = pagina.locator('[data-peso-del-plano]').first()
await vale.getByText(VALE).waitFor()
const avance = pagina.locator('#rd-avance-codigo-1-trabajo-1')
await pagina.locator('h1').first().click()
await tomar('04-vale', { vale, avance: campo(avance) }, { arriba: sobre })

// 5. Cuánto lleva de ese plano.
await avance.fill(AVANCE)
await pagina.locator('h1').first().click()
await tomar('05-va-en', { avance: campo(avance), vale }, { arriba: sobre })

// 6. Lo demás no cambia: la gente, sus horas y «Subir reporte».
const persona = pagina.locator('[aria-label="Personal del trabajo 1: persona 1"]')
await persona.click()
await pagina.locator('[role=listbox] [role=option]').first().click()
await pagina.getByLabel('Personal del trabajo 1: horas de la persona 1').fill(HORAS)
await pagina.fill('#rd-plan-siguiente', 'Seguir con lo que falta del mismo plano.')
await pagina.locator('#rd-plan-siguiente').blur()
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await subir.scrollIntoViewIfNeeded()
await tomar('06-subir', { subir })
await subir.click()
await pagina.getByText(/Reporte subido/).first().waitFor({ timeout: 30000 })

await cerrar()
console.log(`Capturas de ${formato} listas. Producción reportó ${AVANCE} % del ${PLANO} de ${CODIGO}, que vale ${VALE}.`)
