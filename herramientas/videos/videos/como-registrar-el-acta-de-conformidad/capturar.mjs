/**
 * Las capturas de «Cómo registrar el acta de conformidad», con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-el-acta-de-conformidad/capturar.mjs horizontal
 *
 * Desde la entrega 2 del plan de áreas conectadas (regla 33), el acta la registra Administración:
 * antes era de un puesto sin cuenta activa. Y el estado de la OT sale de lo registrado: la OT
 * terminó sola cuando Maestranza, Producción y Acabados cerraron su etapa (PR 435; si el código no
 * tiene etapas, la da por terminada Administración), y queda «Entregada» al guardar el acta.
 *
 * Sobre un banco recién preparado y con `herramientas/videos/preparar/salida-de-la-unidad.sql`
 * corrido encima: la OT 0004-2026 de la demostración (código PLA_CM_N3_10_26/44) queda terminada y
 * sin liberar. La liberación de la salida es otro video («Cómo liberar una OT terminada»): aquí se
 * da fuera de cámara, con la misma cuenta, si todavía falta. Se detiene si la OT ya tiene su acta.
 * El acta es un documento que no se borra: rehacer el banco antes de otra corrida. Desde el PR 443 la
 * mal registrada se anula: aquí se dice en una frase, y su video es «Cómo anular un acta mal registrada».
 *
 * Quien recibe es una persona inventada, sin documento: un número de documento se leería como un DNI.
 */
import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '0004-2026' // de los datos de demostración del banco
const RECIBE = 'CARLOS RAMOS PRUEBA'
const CARGO = 'Jefe de flota'
const OBSERVACION = 'Unidad recibida conforme, con sus accesorios y su ficha técnica.'

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// El precio de la cotización sale en la pestaña Entrega: no es de esta tarea y va borroso.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // Fuera de cámara: la liberación de la salida, si falta (es el paso anterior, con su propio video).
  await ir('/ordenes')
  const fila = principal.locator('tr', { hasText: NUMERO }).first()
  await fila.waitFor()
  const href = await fila.getByRole('link', { name: NUMERO }).first().getAttribute('href')
  await ir(`${href.split('?')[0]}?vista=entrega`)
  await principal.getByText('Salida de la unidad', { exact: true }).first().waitFor()
  if (await pagina.getByRole('button', { name: 'Liberar salida' }).count()) {
    await pagina.locator('#observacion-liberacion').fill('Cobrada al contado; el cliente está al día.')
    await pagina.getByRole('button', { name: 'Liberar salida' }).click()
    await principal.getByText(/^1 de \d pasos registrados/).waitFor({ timeout: 30000 })
  }
  if (!(await pagina.getByRole('button', { name: 'Registrar entrega' }).count())) {
    console.error(`La OT ${NUMERO} ya tiene su acta: corre esta captura sobre un banco recién preparado con salida-de-la-unidad.sql.`)
    process.exit(1)
  }

  // 1. Órdenes de trabajo: la OT terminada.
  await ir('/ordenes')
  await fila.waitFor()
  const entrada = menu.getByRole('link', { name: /^Órdenes de trabajo/ })
  await tomar('01-lista', { entrada, orden: cenido(fila.locator('td').first(), { margenVertical: 2 }), terminada: cenido(fila.getByText('Terminada', { exact: true }).first()) }, { arriba: fila })
  await fila.getByRole('link', { name: NUMERO }).first().click()
  await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)

  // 2. La cabecera dice desde cuándo está terminada y por qué: el recuadro toma las dos cosas.
  const desde = principal.getByText(/^Terminada desde el/).first()
  await desde.waitFor()
  await tomar('02-cabecera', { estado: cenido(principal.locator('[data-estado-de-la-ot]').first(), { margenVertical: -4 }) }, { arriba: principal.locator('h1').first() })

  // 3. La pestaña Entrega: la salida ya liberada y el paso que sigue.
  const pestana = pagina.getByRole('link', { name: 'Entrega', exact: true })
  await pestana.click()
  await pagina.waitForURL(/vista=entrega/)
  await principal.getByText('Salida de la unidad', { exact: true }).first().waitFor()
  const siguiente = principal.getByText(/^Siguiente: Administración registra el acta/).first()
  await tomar('03-entrega', { pestana, siguiente: cenido(siguiente.locator('xpath=..')) }, { arriba: principal })

  // 4. «Registrar entrega»: la ventana del acta.
  const registrar = pagina.getByRole('button', { name: 'Registrar entrega' })
  await tomar('04-boton', { registrar }, { arriba: principal.locator('h1').first() })
  await registrar.click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor()
  await ventana.locator('#recibe_nombre').fill(RECIBE)
  await ventana.locator('#recibe_cargo').fill(CARGO)
  await ventana.locator('#garantia_meses').fill('12')
  await ventana.locator('#obs_entrega').fill(OBSERVACION)
  await ventana.locator('#obs_entrega').blur()
  await tomar('05-ventana', {
    // Del nombre del primer campo al último: solo con los campos, la raya pisaba «Quién recibe».
    recibe: cenido(ventana.locator('label[for="recibe_nombre"]'), { margenVertical: 2 }),
    observaciones: ventana.locator('#obs_entrega'),
    guardar: ventana.getByRole('button', { name: 'Registrar entrega' }),
  })

  // 5. Guardar: la OT queda «Entregada», y el estado dice que salió del acta.
  await ventana.getByRole('button', { name: 'Registrar entrega' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  const entregada = principal.getByText(/^Entregada desde el/).first()
  await entregada.waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(600)
  // «tarjeta» es para «Antes y ahora»: el número con su estado, sin cortar los renglones de arriba ni de abajo.
  await tomar('06-entregada', { estado: cenido(principal.locator('[data-estado-de-la-ot]').first(), { margenVertical: -4 }), tarjeta: cenido(principal.locator('h1').first().locator('xpath=..'), { margenVertical: -8 }) }, { arriba: principal })

  // 6. Lo que sigue: el aviso a portería, en la misma pestaña.
  const pasos = principal.getByText(/^2 de \d pasos registrados/).first()
  await pasos.waitFor({ timeout: 30000 })
  // El recuadro del acta lleva también «Anular el acta», que está pegado a su número (PR 443).
  const tarjeta = principal.locator('#salida-de-la-unidad')
  const acta = tarjeta.getByText(/^ACT-/).first()
  const aviso = principal.getByText(/^Aviso a portería/).first()
  await tomar(
    '07-sigue',
    {
      acta: cenido(acta.locator('xpath=../..'), { margenVertical: 2 }),
      anular: tarjeta.getByRole('button', { name: 'Anular el acta' }),
      aviso: cenido(aviso.locator('xpath=../..'), { margenVertical: 2 }),
      avisar: principal.getByRole('button', { name: 'Avisar a portería' }),
    },
    // Debajo de las pestañas, que se quedan fijas arriba: si no, tapan el título de la tarjeta.
    { arriba: { evaluate: () => tarjeta.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 122)) } },
  )
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La OT ${NUMERO} quedó entregada con su acta.`)
