/**
 * Las capturas de «Cómo ver la ficha técnica en Planos y etapas», con la cuenta de prueba del
 * supervisor de Acabados (`sup.acb.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-planos-y-etapas/capturar.mjs horizontal
 *
 * Es el tercero de los cuatro videos de la ficha técnica (el orden, en
 * `como-adjuntar-la-ficha-tecnica-de-una-unidad`): usa la ficha que Diseño adjuntó en ese video
 * a la tolva de la OT 0001-2026, que Acabados tiene por arenar y pintar. Si la unidad todavía
 * no la tiene, Diseño la adjunta aquí mismo, fuera de cámara, con dos PDF inventados.
 *
 * El supervisor solo consulta: en «Planos y etapas», con el código de la unidad, encuentra la
 * sección «Ficha técnica de la unidad» con las medidas generales y las vistas. Lo mismo ven los
 * supervisores de Producción y de Maestranza.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de la demostración: la tolva de la OT 0001-2026
const pdf = (titulo) => pdfConTexto([`${titulo} (documento de prueba)`, `Unidad ${CODIGO}`, 'Banco local de Metal Work: no es un plano real.'])

// Fuera de cámara: Diseño adjunta la ficha de esa unidad, si todavía no la tiene.
{
  const diseno = await entrar('diseno', formato)
  await diseno.ir(`/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}`)
  const adjuntar = diseno.pagina.getByRole('button', { name: 'Adjuntar ficha técnica' }).first()
  await adjuntar.waitFor()
  if ((await diseno.pagina.locator('main [data-ficha]').count()) === 0) {
    await adjuntar.click()
    const ventana = diseno.pagina.locator('[role="dialog"]')
    await ventana.locator('input[type="file"][name="MEDIDAS"]').setInputFiles({ name: 'medidas-generales.pdf', mimeType: 'application/pdf', buffer: pdf('MEDIDAS GENERALES') })
    await ventana.locator('input[type="file"][name="VISTAS"]').setInputFiles({ name: 'vistas-de-la-unidad.pdf', mimeType: 'application/pdf', buffer: pdf('VISTAS DE LA UNIDAD') })
    await ventana.getByRole('button', { name: 'Adjuntar', exact: true }).click()
    await ventana.waitFor({ state: 'detached', timeout: 30000 })
  }
  await diseno.contexto.close()
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.acb' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Planos y etapas: los códigos que su área tiene por hacer.
await ir('/planos')
const tarjeta = pagina.locator(`[data-codigo="${CODIGO}"]`)
await tarjeta.waitFor()
const ficha = tarjeta.locator('[data-ficha-de-la-unidad]')
await ficha.waitFor()
await tomar('01-planos', { entrada: menu.getByRole('link', { name: 'Planos y etapas' }), codigo: cenido(tarjeta.getByText(CODIGO, { exact: true }).first()) }, { arriba: pagina.locator('main h1').first() })

// 2. Con el código, su etapa, como siempre.
const etapa = tarjeta.getByText('Arenado y pintura').first()
await tomar('02-etapa', { etapa: cenido(etapa), codigo: cenido(tarjeta.getByText(CODIGO, { exact: true }).first()) }, { arriba: tarjeta })

// 3. Y la ficha técnica de la unidad: las medidas generales y las vistas.
const partes = ficha.locator('[data-parte-de-ficha]')
await tomar('03-ficha', { ficha }, { arriba: ficha })
await tomar('04-partes', { medidas: partes.nth(0), vistas: partes.nth(1) }, { arriba: ficha })

// 4. Cada archivo se abre con un toque, en otra pestaña.
const archivo = ficha.locator('[data-ficha] a').first()
await tomar('05-abrir', { archivo, ficha }, { arriba: ficha })

await cerrar()
console.log(`Capturas de ${formato} listas. El supervisor de Acabados vio la ficha técnica de ${CODIGO}.`)
