/**
 * Las capturas de «Cómo anotar la causa de una garantía sin esperar al taller», con la cuenta de prueba
 * de Control de calidad (`calidad.local@metalwork.test`) en el banco local.
 *
 * Regla 5 del plan de áreas conectadas (entrega 6B): Calidad ya no espera a que el taller termine la
 * garantía para anotar su causa. La anota cuando la sabe; el reclamo sigue abierto y se cierra solo
 * cuando Administración da por terminada la garantía en su OT.
 *
 * Va detrás de «Cómo confirmar la unidad de un reclamo de garantía», que deja el reclamo de la plataforma
 * sin placa con su unidad. Fuera de cámara y con la cuenta de cada uno: Administración le abre su OT de
 * garantía (número y PDF inventados aquí) y Gerencia la aprueba, así que el taller la está trabajando.
 * En cámara, Calidad anota la causa. El reloj del banco se pone por la tarde y vuelve a la hora real al
 * terminar.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, entrar, formatoPedido, IMPORTES, pdfConTexto, relojDelBanco, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const ESCRITA = 'Plataforma blanca de tres ejes, llegó sin placa a la vista' // la que escribió Ventas
const NUMERO = '9361' // la OT de garantía, inventada
const TRABAJO = 'Garantía: cambiar el pestillo de la baranda lateral y reforzar su soporte.'
const DETALLE = 'El pestillo se soldó con un solo punto y se abrió con la vibración del camino.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [reclamo] = (
  await base.query(
    `select id::text, numero from public.garantia_reclamos
      where unidad_por_confirmar = $1 and unidad_id is not null and causa is null order by creado_en desc limit 1`,
    [ESCRITA],
  )
).rows
await base.end()
if (!reclamo) throw new Error('No está el reclamo de la plataforma sin placa con su unidad confirmada: corre antes el video de Diseño.')

/** Fuera de cámara: Administración abre su OT de garantía y Gerencia la aprueba. */
async function dejarLaGarantiaEnElTaller() {
  const administracion = await entrar('administracion')
  let p = administracion.pagina
  await administracion.ir(`/garantias/${reclamo.id}`)
  await p.locator('[data-que-sigue]').waitFor()
  if (await p.locator('[data-abrir-ot]').count()) {
    await p.locator('[data-abrir-ot]').click()
    await p.waitForURL(/ordenes\/nueva\?reclamo=/)
    await p.locator('#descripcion').fill(TRABAJO)
    // Con el número del papel, inventado: la serie de las OT del banco no se gasta para un video.
    await p.locator('input[name="modo"][value="papel"]').check()
    await p.locator('#numero').fill(NUMERO)
    await p.locator('#pdf_orden').setInputFiles({
      name: `OT ${NUMERO}-2026.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfConTexto([`ORDEN DE TRABAJO N ${NUMERO}-2026 (documento de prueba)`, 'Banco local de Metal Work: no es una orden real.']),
    })
    await p.getByText(`OT ${NUMERO}-2026.pdf`).first().waitFor()
    await p.getByRole('button', { name: 'Registrar orden' }).click()
    await p.waitForURL(/garantias\/[0-9a-f-]{36}/, { timeout: 60000 })
    console.log(`  fuera de cámara: Administración abrió la OT ${NUMERO}-2026`)
  }
  const enlace = p.locator('[data-ot-del-reclamo] a[href^="/ordenes/"]').first()
  await enlace.waitFor({ timeout: 20000 })
  const orden = await enlace.getAttribute('href')
  await administracion.contexto.close()

  const gerencia = await entrar('gerencia')
  p = gerencia.pagina
  await gerencia.ir(orden)
  await p.locator('main h1').waitFor()
  const aprobar = p.locator('main').getByRole('button', { name: 'Aprobar orden' })
  if (await aprobar.count()) {
    await aprobar.click()
    const ventana = p.getByRole('dialog')
    await ventana.waitFor()
    await ventana.getByRole('button', { name: 'Aprobar orden' }).click()
    await p.locator('main').getByText('Garantía por terminar').first().waitFor({ timeout: 30000 })
    console.log('  fuera de cámara: Gerencia aprobó la OT')
  }
  await gerencia.contexto.close()
}

try {
  await relojDelBanco('14:10')
  await dejarLaGarantiaEnElTaller()
  await relojDelBanco('15:30')

  const { pagina, ir, tomar: tomarEntera } = await abrir({
    video: import.meta.url,
    formato,
    cuenta: 'calidad',
    tapar: (p) => p.getByText(/^\(?0\d\)?[ \d-]{6,}$/).or(p.locator('[data-tapar]')),
  })
  // La hora del reclamo («10:20 a. m.») la lee el OCR de la revisión como un monto: va borrosa.
  const HORA = String.raw`\b\d{1,2}:\d{2}\s?[ap]\.\s?m\.`
  const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${HORA}` })
  const principal = pagina.locator('main')
  const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()

  // 1. La ficha del reclamo: el taller trabaja, y ya puedes anotar la causa.
  await ir(`/garantias/${reclamo.id}`)
  const sigue = principal.locator('[data-que-sigue]')
  await sigue.waitFor()
  const boton = principal.locator('[data-accion="anotar-causa-antes"]')
  await boton.waitFor({ timeout: 20000 })
  await tomar('01-ficha', { sigue: cenido(sigue), boton }, { arriba: principal.locator('h1') })

  // 2. La ventana dice qué pasa: la garantía no está terminada, y el reclamo se cierra solo después.
  await boton.click()
  await ventana.waitFor()
  const nota = ventana.locator('[data-causa-antes-de-terminar]')
  await nota.waitFor()
  await tomar('02-ventana', { titulo: cenido(ventana.locator('h2').first()), nota: cenido(nota) })

  // 3. La causa y qué pasó, como siempre.
  const fabricacion = ventana.locator('label', { hasText: 'Fabricación' }).first()
  await fabricacion.click()
  const detalle = ventana.locator(`#causa-detalle-${reclamo.id}`)
  await detalle.fill(DETALLE)
  await pagina.evaluate(() => document.activeElement?.blur())
  const anotar = ventana.getByRole('button', { name: 'Anotar la causa', exact: true })
  await tomar('03-causa', { causa: fabricacion, detalle, anotar })
  await anotar.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })

  // 4. «Causa anotada»: el reclamo sigue abierto hasta que Administración termine la garantía.
  const verde = principal.locator('p[role="status"]').filter({ hasText: 'Causa anotada' }).first()
  await verde.waitFor({ timeout: 20000 })
  const situacion = principal.locator('[data-situacion="CAUSA_ANOTADA"]').first()
  await situacion.waitFor({ timeout: 20000 })
  await tomar('04-anotada', { verde: cenido(verde), situacion: cenido(situacion) }, { arriba: principal.locator('h1') })

  await cerrar()
} finally {
  await relojDelBanco()
}
console.log(`Capturas de ${formato} listas. Calidad anotó la causa de ${reclamo.numero} con la garantía en el taller.`)
