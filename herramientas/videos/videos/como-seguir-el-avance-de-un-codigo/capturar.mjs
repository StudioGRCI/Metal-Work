/**
 * Las capturas de «Cómo seguir el avance de un código», con la cuenta de prueba
 * de Gerencia de Producción (`gerencia.produccion.local@metalwork.test`) en el
 * banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-seguir-el-avance-de-un-codigo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado, con o sin los videos del reporte diario antes:
 * lee, sin escribir nada, el código REP_CM_N3_10_26/42 de la demostración, que
 * trae su etapa Ensamblaje vencida.
 *
 * En cámara, Gerencia entra a Seguimiento por código, filtra las etapas
 * vencidas, abre el código y mira sus etapas, sus planos y sus materiales.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'REP_CM_N3_10_26/42' // de los datos de demostración del banco: el código de la OT 0002-2026

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia.produccion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjetaTitulada = (titulo) =>
  pagina.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

// 1. Seguimiento por código: arriba, los filtros. Las vencidas, primero.
await ir('/seguimiento')
const vencidas = pagina.getByRole('link', { name: /^Con etapas vencidas \(1\)/ })
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Seguimiento por código' }), vencidas })
await vencidas.click()
await pagina.waitForURL(/ver=vencidas/)
const fila = pagina.locator(`a[href*="seguimiento/codigo?codigo=${encodeURIComponent(CODIGO)}"]`).first()
await fila.waitFor()
await tomar('02-fila', { fila })
await fila.click()
await pagina.waitForURL(/seguimiento\/codigo/)

// 2. El código: cuántas etapas van, y cuál se atrasó.
const etapas = tarjetaTitulada('Etapas de la unidad')
await etapas.waitFor()
const resumen = pagina.getByText('1 vencida', { exact: true }).first()
await tomar('03-resumen', { resumen: cenido(resumen) }, { arriba: pagina.locator('main') })
const vencida = pagina.getByText(/^Vencida hace/).first()
await tomar('04-etapas', { etapas: cenido(vencida) }, { arriba: etapas })

// 3. Sus planos y sus materiales, sin salir del código.
await pagina.getByRole('link', { name: 'Planos', exact: true }).click()
await pagina.waitForURL(/vista=planos/)
const planos = pagina.getByRole('heading', { name: 'Planos', exact: true }).first()
await planos.waitFor()
await tomar('05-planos', { planos: cenido(planos) }, { arriba: pagina.locator('main') })
await pagina.getByRole('link', { name: 'Materiales', exact: true }).click()
await pagina.waitForURL(/vista=materiales/)
const materiales = pagina.getByRole('heading', { name: 'Lo que lleva la unidad contra lo comprado y lo salido' })
await materiales.waitFor()
await tomar('06-materiales', { materiales: cenido(materiales) }, { arriba: pagina.locator('main') })

await cerrar()
console.log(`Capturas de ${formato} listas. Código ${CODIGO}: etapas, planos y materiales vistos, sin escribir nada.`)
