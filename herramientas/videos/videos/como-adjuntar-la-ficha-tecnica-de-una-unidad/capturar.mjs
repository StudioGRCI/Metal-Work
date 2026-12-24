/**
 * Las capturas de «Cómo adjuntar la ficha técnica de una unidad», con la cuenta de prueba de
 * Diseño (`diseno.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-adjuntar-la-ficha-tecnica-de-una-unidad/capturar.mjs horizontal
 *
 * Es el primero de los cuatro videos de la ficha técnica. Los tres que siguen solo consultan, y van
 * sobre un banco recién preparado, no detrás de este: adjuntan fuera de cámara sus dos hojas dibujadas
 * (`scripts/ficha-tecnica-de-prueba.mjs`), porque las abren en el visor, y las de aquí son solo texto:
 *
 *   1. como-adjuntar-la-ficha-tecnica-de-una-unidad        (Diseño)
 *   2. como-ver-la-ficha-tecnica-en-un-tramite             (Tramitador)
 *   3. como-ver-la-ficha-tecnica-en-planos-y-etapas        (Supervisor de Acabados)
 *   4. como-ver-la-ficha-tecnica-en-el-seguimiento         (Gerencia de Producción)
 *
 * Sobre un banco donde el código de la demostración todavía no tiene ficha. Diseño abre el
 * código, ve que a «Lo que Diseño entrega» le falta la ficha técnica, la adjunta en sus dos
 * partes —las medidas generales y las vistas, dos PDF inventados aquí— y la ve completa.
 */
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41' // de la demostración: la tolva de la OT 0001-2026, en proceso
const pdf = (titulo) => pdfConTexto([`${titulo} (documento de prueba)`, `Unidad ${CODIGO}`, 'Banco local de Metal Work: no es un plano real.'])

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. El código interno: arriba, su orden de trabajo y el salto a la ficha técnica; al final, la
//    ficha con sus dos partes y «Lo que Diseño entrega» (la pantalla cambió el 2026-12-23).
await ir(`/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}`)
const adjuntar = pagina.getByRole('button', { name: 'Adjuntar ficha técnica' }).first()
await adjuntar.waitFor()
const partes = pagina.locator('main [data-parte-de-ficha]')
if ((await pagina.locator('main [data-ficha]').count()) > 0) {
  console.error(`${CODIGO} ya tiene ficha técnica: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
const ficha = pagina.locator('#ficha-tecnica')
const loQueEntrega = pagina.locator('[data-tarjeta-lo-que-debe]')
const falta = ficha.getByText(/Faltan las medidas generales y las vistas/).first()
// El título de la tarjeta con su cuenta: el recuadro no corta ninguno de los dos.
const cuenta = cenido(loQueEntrega.locator('xpath=./div[1]'), { margenVertical: 0 })
/** Una parte de la ficha, ceñida a lo escrito: el renglón ocupa todo el ancho y los de al lado están muy cerca. */
const parte = (n) => cenido(partes.nth(n), { margenVertical: 2 })
await loQueEntrega.getByText(/Falta: ficha técnica/).first().waitFor()
await tomar('01-codigo', { entrada: menu.getByRole('link', { name: 'Planos', exact: true }), salto: pagina.getByRole('link', { name: 'Ir a la ficha técnica' }) })
await tomar('02-partes', { falta: cenido(falta, { margenVertical: 0 }), medidas: parte(0), vistas: parte(1), adjuntar }, { arriba: ficha })
await tomar('02-entrega', { entrega: cuenta }, { arriba: loQueEntrega })

// 2. La ventana: un campo para las medidas generales y otro para las vistas.
await adjuntar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campoDe = (parte) => ventana.locator(`input[type="file"][name="${parte}"]`).locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
await tomar('03-ventana', { medidas: campoDe('MEDIDAS'), vistas: campoDe('VISTAS') })
await ventana.locator('input[type="file"][name="MEDIDAS"]').setInputFiles({ name: 'medidas-generales.pdf', mimeType: 'application/pdf', buffer: pdf('MEDIDAS GENERALES') })
await ventana.locator('input[type="file"][name="VISTAS"]').setInputFiles({ name: 'vistas-de-la-unidad.pdf', mimeType: 'application/pdf', buffer: pdf('VISTAS DE LA UNIDAD') })
await ventana.getByText('medidas-generales.pdf').first().waitFor()
await ventana.getByText('vistas-de-la-unidad.pdf').first().waitFor()
const guardar = ventana.getByRole('button', { name: 'Adjuntar', exact: true })
await guardar.scrollIntoViewIfNeeded()
await tomar('04-archivos', { medidas: campoDe('MEDIDAS'), vistas: campoDe('VISTAS'), guardar })

// 3. Adjunta: la ficha queda completa, por partes, y «Lo que Diseño entrega» ya la cuenta.
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const completa = pagina.getByText('Medidas y vistas adjuntas', { exact: true }).first()
await completa.waitFor({ timeout: 30000 })
await tomar('05-completa', { completa: cenido(completa, { margenVertical: 2 }), medidas: parte(0), vistas: parte(1) }, { arriba: ficha })
await loQueEntrega.getByText(/^4 de 4/).first().waitFor({ timeout: 20000 })
await tomar('06-entrega', { entrega: cuenta }, { arriba: loQueEntrega })

await cerrar()
console.log(`Capturas de ${formato} listas. Diseño adjuntó la ficha técnica de ${CODIGO}: medidas generales y vistas.`)
