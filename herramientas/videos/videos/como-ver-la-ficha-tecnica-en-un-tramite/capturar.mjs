/**
 * Las capturas de «Cómo ver la ficha técnica en un trámite», con la cuenta de prueba del
 * Tramitador (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ver-la-ficha-tecnica-en-un-tramite/capturar.mjs horizontal
 *
 * Es el segundo de los cuatro videos de la ficha técnica (el orden, en
 * `como-adjuntar-la-ficha-tecnica-de-una-unidad`). El trámite TR-0002-2026 de la demostración
 * es de la unidad de la OT 0004-2026: si esa unidad todavía no tiene ficha, Diseño la adjunta
 * aquí mismo, fuera de cámara, con dos PDF inventados.
 *
 * El Tramitador solo consulta: abre su trámite, baja a «Ficha técnica de la unidad» y ve las
 * medidas generales y las vistas, sin pedirlas a Diseño. El número de expediente sale borroso.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const TRAMITE = 'TR-0002-2026' // de la demostración: la tarjeta de propiedad de la plataforma
const CODIGO = 'PLA_CM_N3_10_26/44'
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

const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador', tapar: (p) => p.locator('[data-tapar]') })
// El número de expediente de la demostración es largo: se lee como un teléfono. Sale borroso.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{4}-\d{6,}\b|\b\d{7,}\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Trámites: el de la unidad.
await ir('/tramites')
const fila = pagina.locator('main').getByRole('link', { name: new RegExp(TRAMITE) }).first()
await fila.waitFor()
await tomar('01-tramites', { entrada: menu.getByRole('link', { name: 'Trámites', exact: true }), fila })

// 2. El trámite, como siempre: qué se tramita y sus gestiones.
await fila.click()
await pagina.waitForURL(/\/tramites\/[0-9a-f-]{36}$/)
await pagina.waitForLoadState('networkidle')
const tarjeta = pagina.locator('[data-ficha-de-la-unidad]')
await tarjeta.waitFor()
await tomar('02-tramite', { titulo: cenido(pagina.locator('main h1').first()), unidad: cenido(pagina.getByText(new RegExp(CODIGO.replace('/', '\\/'))).first()) })

// 3. Más abajo, la ficha técnica de la unidad: las dos partes, con sus archivos.
const partes = tarjeta.locator('[data-parte-de-ficha]')
const estado = tarjeta.getByText(/Medidas generales y vistas adjuntas/).first()
await estado.waitFor()
await tomar('03-ficha', { tarjeta, estado: cenido(estado) }, { arriba: tarjeta })
await tomar('04-partes', { medidas: partes.nth(0), vistas: partes.nth(1) }, { arriba: tarjeta })

// 4. Cada archivo se abre con un toque.
const archivo = tarjeta.locator('[data-ficha] a').first()
await tomar('05-abrir', { archivo, tarjeta }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. El Tramitador vio la ficha técnica de ${CODIGO} en ${TRAMITE}.`)
