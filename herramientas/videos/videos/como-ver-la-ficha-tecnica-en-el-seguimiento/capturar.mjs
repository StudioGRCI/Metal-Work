/**
 * Las capturas de «Cómo ver la ficha técnica en el seguimiento por código», con la cuenta de
 * prueba de la Gerencia de Producción (`gerencia.produccion.local@metalwork.test`) en el banco
 * local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-el-seguimiento/capturar.mjs horizontal
 *
 * Es el último de los cuatro videos de la ficha técnica (el orden, en
 * `como-adjuntar-la-ficha-tecnica-de-una-unidad`): usa la ficha que Diseño adjuntó en ese video
 * a la tolva de la OT 0001-2026. Si la unidad todavía no la tiene, Diseño la adjunta aquí mismo,
 * fuera de cámara, con dos PDF inventados.
 *
 * La Gerencia de Producción solo consulta: abre el código en «Seguimiento por código», toca la
 * sección «Ficha técnica», junto a Etapas, Materiales y Planos, y ve las medidas generales y
 * las vistas.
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

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia.produccion' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Seguimiento: la lista de códigos, y el de la unidad.
await ir('/seguimiento')
const enLista = pagina.locator('main').getByRole('link', { name: new RegExp(CODIGO.replace('/', '\\/')) }).first()
await enLista.waitFor()
await tomar('01-seguimiento', { entrada: menu.getByRole('link', { name: /Seguimiento/ }).first(), codigo: enLista })

// 2. El código: se abre en «Etapas», y a su lado está «Ficha técnica».
await ir(`/seguimiento/codigo?codigo=${encodeURIComponent(CODIGO)}`)
const secciones = pagina.locator('nav[aria-label^="Secciones del código"]')
const seccion = secciones.getByRole('link', { name: 'Ficha técnica', exact: true })
await seccion.waitFor()
await tomar('02-secciones', { secciones, seccion })

// 3. La ficha: las dos partes, con sus archivos.
await seccion.click()
await pagina.waitForURL((u) => u.searchParams.get('vista') === 'ficha', { timeout: 30000 })
const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
await tarjeta.waitFor({ timeout: 30000 })
const partes = tarjeta.locator('[data-parte-de-ficha]')
const estado = tarjeta.getByText(/Medidas generales y vistas adjuntas/).first()
await tomar('03-ficha', { seccion: secciones.getByRole('link', { name: 'Ficha técnica', exact: true }), tarjeta, estado: cenido(estado) })
await tomar('04-partes', { medidas: partes.nth(0), vistas: partes.nth(1) })

// 4. Cada archivo se abre con un toque, en otra pestaña.
const archivo = tarjeta.locator('[data-ficha] a').first()
await tomar('05-abrir', { archivo, tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. La Gerencia de Producción vio la ficha técnica de ${CODIGO}.`)
