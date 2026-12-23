/**
 * Las capturas de «Cómo encontrar los archivos de un código», con la cuenta de prueba de Gerencia
 * (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-encontrar-los-archivos-de-un-codigo/capturar.mjs horizontal
 *
 * La pestaña «Archivos» de un código interno (PR 453) la abren Gerencia y Administración
 * (`codigos_internos.ver`). Va con Gerencia porque es la única de las dos que ve también los DXF y las fotos
 * de los reportes: se comprueba al final con la cuenta de Administración.
 *
 * Sobre un banco recién preparado, con el código FUL_CM_N3_10_26/43 de la demostración, que ya trae dos
 * planos, tres DXF, la OT, la cotización y una factura. Fuera de cámara, cada puesto agrega lo suyo con clic
 * real: Diseño sube una revisión del plano P-01, el supervisor de Maestranza la recibe y manda el reporte de
 * hoy con tres fotos, y el tramitador sube la tarjeta de propiedad. En cámara, Gerencia solo mira.
 *
 * El plano, las fotos y la tarjeta son INVENTADOS (`diseno-de-prueba.mjs` y los dibujos de abajo): no son de
 * ninguna unidad. Los importes que trae la pantalla salen borrosos.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import { planoDePrueba } from '../../scripts/diseno-de-prueba.mjs'
import { PDF_DE_PRUEBA, unidadPorCodigo } from '../../scripts/documentacion-de-prueba.mjs'
import { comoPuesto } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const CODIGO = 'FUL_CM_N3_10_26/43' // de los datos de demostración: el furgón de la OT 0003-2026
const ASUNTO = 'Armado de los paneles del furgón'
const PLANO = 'P-01'

// ------------------------------------------------------------ las fotos del reporte, dibujadas

const PISO = '<rect width="1200" height="900" fill="#c9d2da"/><rect y="640" width="1200" height="260" fill="#8d959c"/>'
const FOTOS = {
  'plancha-cortada.jpg': `${PISO}<path d="M150 560 H1050 L1110 660 H90 Z" fill="#5c646c"/><rect x="130" y="660" width="40" height="170" fill="#444b52"/><rect x="1030" y="660" width="40" height="170" fill="#444b52"/>
    <path d="M250 330 H950 V560 H250 Z" fill="#e4e8ec" stroke="#6d757d" stroke-width="6"/>${[340, 500, 660, 820].map((x) => `<circle cx="${x}" cy="445" r="26" fill="#8d959c"/>`).join('')}`,
  'panel-armado.jpg': `${PISO}<rect x="170" y="180" width="860" height="520" fill="#dfe4e8" stroke="#4f575f" stroke-width="16"/>${[330, 490, 650, 810].map((x) => `<rect x="${x}" y="188" width="26" height="504" fill="#7b848c"/>`).join('')}
    <rect x="178" y="420" width="844" height="24" fill="#7b848c"/>`,
  'caja-en-el-chasis.jpg': `${PISO}<rect x="380" y="200" width="690" height="400" fill="#eef1f4" stroke="#4f575f" stroke-width="12"/>${[552, 724, 896].map((x) => `<rect x="${x}" y="206" width="12" height="388" fill="#9aa3ab"/>`).join('')}
    <path d="M130 600 V400 L210 290 H350 V600 Z" fill="#1b4f9e"/><path d="M165 410 L225 325 H320 V410 Z" fill="#aacde8"/><rect x="110" y="600" width="970" height="44" fill="#3c4147"/>
    ${[240, 820, 960].map((x) => `<circle cx="${x}" cy="680" r="66" fill="#22262a"/><circle cx="${x}" cy="680" r="28" fill="#a5adb4"/>`).join('')}`,
}
async function fotosDibujadas(contexto) {
  const lienzo = await contexto.newPage()
  await lienzo.setViewportSize({ width: 1200, height: 900 })
  const fotos = []
  for (const [name, dibujo] of Object.entries(FOTOS)) {
    await lienzo.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" style="display:block">${dibujo}</svg></body>`)
    fotos.push({ name, mimeType: 'image/jpeg', buffer: await lienzo.screenshot({ type: 'jpeg', quality: 88 }) })
  }
  await lienzo.close()
  return fotos
}

// ------------------------------------------------------------ fuera de cámara: lo que sube cada área

if (Number(enLaBaseDelBanco(`select count(*) from reporte_diario_fotos f join reportes_diarios r on r.id = f.reporte_id where r.codigo_interno = '${CODIGO}'`))) {
  throw new Error(`${CODIGO} ya tiene fotos en sus reportes: corre esta captura sobre un banco recién preparado.`)
}
{
  // Diseño: una revisión del plano P-01, con el dibujo.
  const { pagina, contexto, ir } = await entrar('diseno', formato)
  await ir(`/diseno/codigo?codigo=${encodeURIComponent(CODIGO)}`)
  await pagina.getByRole('button', { name: 'Subir revisión' }).first().click()
  const ventana = pagina.getByRole('dialog', { name: `Revisión del plano ${PLANO}` })
  await ventana.waitFor()
  await ventana.locator('textarea[name="cambios"]').fill('Se agrega el plano general del furgón.')
  await ventana.locator('input[type="file"]').setInputFiles(await planoDePrueba(contexto, 'FURGÓN DE PRUEBA'))
  await ventana.getByRole('button', { name: 'Subir revisión' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 60000 })
  await contexto.close()
}
{
  // El supervisor de Maestranza: recibe el plano y manda el reporte de hoy, con sus fotos.
  const { pagina, contexto, ir } = await entrar('sup.mtz', formato)
  await ir(`/planos?q=${encodeURIComponent(CODIGO)}`)
  const recibir = pagina.getByRole('button', { name: `Marcar recibido el plano ${PLANO}` })
  await recibir.click()
  await recibir.waitFor({ state: 'detached', timeout: 30000 })
  await ir('/reportes-diarios/nuevo')
  await pagina.fill('#rd-asunto', ASUNTO)
  await pagina.fill('#rd-descripcion', 'Se cortaron las planchas y se armaron los paneles laterales.')
  const codigo = pagina.locator('input[placeholder="Escribe parte del código"]').first()
  await codigo.fill(CODIGO)
  await pagina.keyboard.press('Escape')
  await codigo.blur()
  await pagina.getByText(/cosas para reportar en tu área/).waitFor({ timeout: 30000 })
  await pagina.locator('#rd-sobre-codigo-1-trabajo-1').click()
  await pagina.locator('#rd-sobre-codigo-1-trabajo-1-lista [role=option]').filter({ hasText: `Plano ${PLANO}` }).click()
  await pagina.fill('#rd-avance-codigo-1-trabajo-1', '35')
  await pagina.locator('[aria-label="Personal del trabajo 1: persona 1"]').click()
  await pagina.locator('[role=listbox] [role=option]').first().click()
  await pagina.getByLabel('Personal del trabajo 1: horas de la persona 1').fill('8')
  await pagina.locator('input[type="file"][multiple]').first().setInputFiles(await fotosDibujadas(contexto))
  await pagina.fill('#rd-plan-siguiente', 'Soldar los paneles al chasis.')
  await pagina.waitForTimeout(4000)
  await pagina.getByRole('button', { name: 'Subir reporte' }).click()
  await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/, { timeout: 60000 })
  await contexto.close()
}
{
  // El tramitador: la tarjeta de propiedad de la unidad.
  const { pagina, contexto, ir } = await entrar('tramitador', formato)
  await ir(`/tramites/documentacion/${unidadPorCodigo(CODIGO)}`)
  await pagina.locator('[data-accion="subir-documento"]').first().click()
  const ventana = pagina.getByRole('dialog')
  await ventana.locator('input[name="clase"][value="TARJETA_PROPIEDAD"]').check()
  await ventana.locator('input[type="file"][name="archivo"]').setInputFiles({ name: 'tarjeta-de-prueba.pdf', mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA('TARJETA DE PROPIEDAD DE PRUEBA') })
  await ventana.getByRole('button', { name: 'Guardar en la unidad' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await contexto.close()
}
const deLaBase = (sql) => Number(enLaBaseDelBanco(sql))
if (deLaBase(`select count(*) from reporte_diario_fotos f join reportes_diarios r on r.id = f.reporte_id where r.codigo_interno = '${CODIGO}'`) !== Object.keys(FOTOS).length) {
  throw new Error('El reporte del supervisor no quedó con sus tres fotos.')
}
console.log(`  fuera de cámara: Diseño, Maestranza y Trámites subieron lo suyo a ${CODIGO}`)

// ------------------------------------------------------------ en cámara: Gerencia
const { pagina, contexto, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const principal = pagina.locator('main')
const visor = pagina.locator('[data-visor-de-archivos]')
const quieto = async (espera = 700) => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
  await pagina.waitForTimeout(espera)
}
/** Sube un lugar hasta debajo de la barra y de la fila de secciones, que se queda pegada arriba. */
const debajoDeLasPestanas = (lugar) => ({ arriba: { evaluate: () => lugar.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 132)) } })

// 1. Códigos internos: se busca la unidad y se abre.
await ir(`/codigos-internos?${new URLSearchParams({ q: CODIGO })}`)
const ficha = principal.locator(`article[data-codigo="${CODIGO}"]`)
await ficha.waitFor()
await quieto()
await tomar('01-lista', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Códigos internos' }),
  buscador: principal.locator(`input[value="${CODIGO}"]`),
  codigo: cenido(ficha.getByRole('link', { name: CODIGO }), { margenVertical: -2 }),
}, { arriba: principal.locator('h1') })
await ficha.getByRole('link', { name: CODIGO }).click()
await pagina.waitForURL((u) => u.pathname === '/codigos-internos/detalle')
const secciones = pagina.getByRole('navigation', { name: `Secciones del código ${CODIGO}` })
const pestana = secciones.getByRole('link', { name: 'Archivos', exact: true })
await pestana.waitFor()
await quieto()
// En «Avance» las cifras van con letra grande: con el borroso de siempre todavía se adivinan.
await pagina.addStyleTag({ content: '[data-tapar]{filter:blur(13px)!important}' })
await tomar('02-codigo', { pestana }, { arriba: principal.locator('h1') })

// 2. La pestaña «Archivos»: cuántos hay de cada uno.
await pestana.click()
await pagina.waitForURL((u) => u.searchParams.get('vista') === 'archivos')
const documentos = principal.locator('#archivos-documentos')
await documentos.waitFor()
const hoja = documentos.locator('[data-vista-previa] canvas').first()
await hoja.waitFor({ timeout: 60000 })
await quieto(1500)
const cuantos = principal.getByRole('navigation', { name: 'Archivos de este código' })
await tomar('03-archivos', { pestana, documentos: cuantos.getByRole('link').first(), fotos: cuantos.getByRole('link').last() }, { arriba: principal.locator('h1') })

// 3. Los documentos, por grupo, con el elegido dibujado al lado.
const grupo = (nombre) => documentos.locator('nav > div').filter({ has: pagina.getByText(nombre, { exact: true }) })
/** Para «Antes y ahora»: la lista con el plano dibujado al lado, en un recorte que se lee. */
const listaYPlano = {
  first: () => ({
    boundingBox: async () => {
      const { x, y } = await grupo('Orden de trabajo').boundingBox()
      return { x, y: y + 10, width: 840, height: 357 }
    },
  }),
}
await tomar('04-documentos', {
  planos: grupo('Planos'),
  ot: grupo('Orden de trabajo'),
  cotizacion: grupo('Cotización'),
  factura: grupo('Factura y cobro'),
  unidad: grupo('Trámites y documentos de la unidad'),
  ampliar: documentos.locator('[data-ampliar]'),
  listaYPlano,
}, debajoDeLasPestanas(documentos))

// 4. «Ampliar»: en grande, y se cierra sin haber salido.
const antes = contexto.pages().length
await documentos.locator('[data-ampliar]').scrollIntoViewIfNeeded()
await documentos.locator('[data-ampliar]').click()
await visor.locator('[data-hoja="1"][data-estado="lista"] canvas').waitFor({ timeout: 60000 })
if (contexto.pages().length !== antes) throw new Error('«Ampliar» abrió otra pestaña: tenía que verse encima de la pantalla.')
await quieto()
await tomar('05-visor', {
  titulo: cenido(visor.locator('h2').first().locator('xpath=..'), { margenVertical: 0 }),
  siguiente: cenido(visor.locator('[data-visor-siguiente]')),
  cerrar: visor.locator('[data-visor-cerrar]'),
})
await visor.locator('[data-visor-cerrar]').click()
await visor.waitFor({ state: 'detached' })

// 5. Los DXF, ya dibujados.
const dxf = principal.locator('#archivos-dxf')
await dxf.scrollIntoViewIfNeeded()
await pagina.waitForFunction(() => {
  const m = [...document.querySelectorAll('#archivos-dxf [data-miniatura-dxf]')]
  return m.length === 3 && m.every((e) => e.getAttribute('data-miniatura-dxf') === 'lista')
}, null, { timeout: 30000 })
await quieto()
await tomar('06-dxf', {
  titulo: cenido(dxf.getByRole('heading', { name: 'DXF para el corte' }), { margenVertical: 4 }),
  pedido: cenido(dxf.getByText(/^3 archivos · /).last(), { margenVertical: 2 }),
  techo: cenido(dxf.locator('[data-dxf="techo.dxf"] a[data-visor]')),
}, debajoDeLasPestanas(dxf))

// 6. Las fotos de los reportes y las del ingreso; una, en grande.
const fotos = principal.locator('#archivos-fotos')
const delReporte = fotos.locator('[data-fotos-de]').filter({ hasText: ASUNTO })
await fotos.scrollIntoViewIfNeeded()
await delReporte.locator('img').last().evaluate((i) => (i.complete ? undefined : new Promise((ok) => { i.onload = ok; i.onerror = ok })))
await quieto()
await tomar('07-fotos', {
  reporte: cenido(delReporte, { margenVertical: 6 }),
  foto: delReporte.locator('li').last(),
}, debajoDeLasPestanas(fotos))
await delReporte.locator('li a').last().click()
await visor.locator('img').first().waitFor({ timeout: 30000 })
await quieto(1200)
await tomar('08-foto', { titulo: cenido(visor.locator('h2').first().locator('xpath=..'), { margenVertical: 0 }), cerrar: visor.locator('[data-visor-cerrar]') })
await visor.locator('[data-visor-cerrar]').click()

// 7. Lo que el video dice de Administración: tiene la pestaña, y no le llegan los DXF ni las fotos de los reportes.
const deAdministracion = comoPuesto('administracion', `select (select count(*) from codigo_planos where codigo_interno = '${CODIGO}') || ' planos, ' || (select count(*) from codigo_dxf where codigo_interno = '${CODIGO}') || ' DXF y ' || (select count(*) from reporte_diario_fotos) || ' fotos de reportes'`)
if (!deAdministracion.endsWith('2 planos, 0 DXF y 0 fotos de reportes')) throw new Error(`Administración no tenía que ver los DXF ni las fotos de los reportes: ${deAdministracion}`)

await cerrar()
console.log(`Capturas de ${formato} listas. Gerencia abrió los archivos de ${CODIGO} sin salir del código.`)
