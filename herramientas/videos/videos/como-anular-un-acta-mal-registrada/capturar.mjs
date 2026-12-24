/**
 * Las capturas de «Cómo anular un acta mal registrada», con la cuenta de prueba de Administración
 * (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-anular-un-acta-mal-registrada/capturar.mjs horizontal
 *
 * Desde el PR 443 (migración 20270120100000) el acta de conformidad mal registrada se anula con su
 * motivo, mientras la OT no esté facturada: conserva su número y se registra otra.
 *
 * Sobre un banco recién preparado y con `herramientas/videos/preparar/salida-de-la-unidad.sql`
 * corrido encima, como «Cómo registrar el acta de conformidad»: la OT 0004-2026 de la demostración
 * queda terminada, sin acta y con su vehículo todavía en la planta. Fuera de cámara, con la misma
 * cuenta y en su pantalla, se libera la salida y se registra el acta mala: 1 mes de garantía en vez
 * de 12. Por eso la ventana dice que la OT vuelve a «Terminada»; con la unidad ya afuera seguiría
 * «Entregada». Se detiene si la OT ya tiene un acta, vigente o anulada: volver a correr el `.sql`.
 *
 * Quien recibe es una persona inventada, sin documento: un número de documento se leería como un DNI.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NUMERO = '0004-2026' // de los datos de demostración del banco
const RECIBE = 'CARLOS RAMOS PRUEBA'
const CARGO = 'Jefe de flota'
const OBSERVACION = 'Unidad recibida conforme, con sus accesorios y su ficha técnica.'
const MOTIVO = 'La garantía es de 12 meses y se registró solo 1 mes'

const comoEsta = enLaBaseDelBanco(
  `select o.estado || ',' || (select count(*) from public.ot_entregas e where e.orden_id = o.id) from public.ordenes_trabajo o where o.numero = '${NUMERO}'`,
)
if (comoEsta !== 'TERMINADA,0') {
  console.error(`La OT ${NUMERO} no está terminada y sin actas (${comoEsta}): corre antes preparar/salida-de-la-unidad.sql en el banco.`)
  process.exit(1)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// El precio de la cotización sale en la pestaña Entrega: no es de esta tarea y va borroso.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const principal = pagina.locator('main')
const ventana = pagina.locator('[role="dialog"]')
const tarjeta = principal.locator('#salida-de-la-unidad')
const estadoDeLaOt = principal.locator('[data-estado-de-la-ot]').first()
const elActa = tarjeta.getByText(/^ACT-/).first()
const registrar = principal.getByRole('button', { name: 'Registrar entrega' })
/** La tarjeta debajo de las pestañas, que se quedan fijas arriba: si no, tapan su título. */
const bajoLasPestanas = (lugar) => ({ evaluate: () => lugar.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 122)) })
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

/** Abre «Registrar entrega» y llena el acta, sin guardarla. */
async function llenarElActa(meses, observacion) {
  await registrar.click()
  await ventana.waitFor()
  await ventana.locator('#recibe_nombre').fill(RECIBE)
  await ventana.locator('#recibe_cargo').fill(CARGO)
  await ventana.locator('#garantia_meses').fill(meses)
  await ventana.locator('#obs_entrega').fill(observacion)
  await quieta()
}
/** La guarda y espera a que la OT diga que se entregó con ella. */
async function guardarElActa() {
  await ventana.getByRole('button', { name: 'Registrar entrega' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await principal.getByText(/^Entregada desde el/).first().waitFor({ timeout: 30000 })
  await elActa.waitFor({ timeout: 30000 })
  await quieta()
  await pagina.waitForTimeout(600)
}

try {
  // Fuera de cámara: la liberación de la salida y el acta mala, con un mes de garantía.
  await ir('/ordenes')
  const fila = principal.locator('tr', { hasText: NUMERO }).first()
  await fila.waitFor()
  const href = await fila.getByRole('link', { name: NUMERO }).first().getAttribute('href')
  await ir(`${href.split('?')[0]}?vista=entrega`)
  await tarjeta.waitFor()
  await pagina.locator('#observacion-liberacion').fill('Cobrada al contado; el cliente está al día.')
  await pagina.getByRole('button', { name: 'Liberar salida' }).click()
  await tarjeta.getByText(/^1 de \d pasos registrados/).waitFor({ timeout: 30000 })
  await llenarElActa('1', '')
  await guardarElActa()

  // 1. Órdenes de trabajo: la OT que se entregó con el acta mala.
  await ir('/ordenes')
  await fila.waitFor()
  await tomar('01-lista', { orden: cenido(fila.locator('td').first(), { margenVertical: 2 }) }, { arriba: fila })
  await fila.getByRole('link', { name: NUMERO }).first().click()
  await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)

  // 2. La pestaña Entrega: el acta, su botón y la OT todavía sin facturar.
  const pestana = pagina.getByRole('link', { name: 'Entrega', exact: true })
  await pestana.click()
  await pagina.waitForURL(/vista=entrega/)
  await elActa.waitFor()
  await quieta()
  const anular = tarjeta.getByRole('button', { name: 'Anular el acta' })
  await tomar('02-entrega', { pestana, acta: cenido(elActa.locator('xpath=../..'), { margenVertical: 2 }), anular }, { arriba: principal })

  // 3. La ventana: cómo queda la OT, el motivo y a quién le llega.
  await anular.click()
  await ventana.waitFor()
  await ventana.locator('#motivo-de-anular-el-acta').fill(MOTIVO)
  await quieta()
  await tomar('03-ventana', {
    queda: cenido(ventana.locator('[data-como-queda-la-ot="EN_PLANTA"]'), { margenVertical: 4 }),
    // El nombre del campo entra al recuadro: solo con el campo, la raya le pisaba las letras.
    etiqueta: cenido(ventana.locator('label[for="motivo-de-anular-el-acta"]'), { margenVertical: 2 }),
    motivo: ventana.locator('#motivo-de-anular-el-acta'),
    aviso: cenido(ventana.getByText(/Gerencia lo recibe en su aviso/).first(), { margenVertical: 2 }),
    anular: ventana.getByRole('button', { name: 'Anular el acta' }),
  })

  // 4. Anulada: lo dice arriba, y abajo queda la mala con su número y su motivo.
  await ventana.getByRole('button', { name: 'Anular el acta' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  const mensaje = principal.locator('[data-acta-anulada-ahora]')
  await mensaje.filter({ hasText: 'volvió a «Terminada»' }).waitFor({ timeout: 30000 })
  await registrar.waitFor({ timeout: 30000 })
  const anuladas = tarjeta.locator('[data-actas-anuladas="1"]')
  await anuladas.locator('summary').click()
  const mala = anuladas.locator('[data-acta-anulada]')
  await mala.waitFor()
  await quieta()
  await tomar('04-anulada', {
    mensaje: cenido(mensaje, { margenVertical: 4 }),
    titulo: cenido(anuladas.locator('summary > span').first(), { margenVertical: 2 }),
    mala: cenido(mala, { margenVertical: 2 }),
  }, { arriba: bajoLasPestanas(tarjeta) })

  // 5. Registrar la correcta: el mismo botón de siempre, en la cabecera.
  await tomar('05-boton', { registrar }, { arriba: principal })
  await llenarElActa('12', OBSERVACION)
  await tomar('06-correcta', {
    etiqueta: cenido(ventana.locator('label[for="garantia_meses"]'), { margenVertical: 2 }),
    garantia: ventana.locator('#garantia_meses'),
    guardar: ventana.getByRole('button', { name: 'Registrar entrega' }),
  })

  // 6. Queda entregada con otro número, y ya se puede marcar facturada.
  await guardarElActa()
  await tomar('07-entregada', { orden: cenido(principal.locator('h1').first().locator('xpath=..'), { margenVertical: -4 }), estado: cenido(estadoDeLaOt), facturada: principal.getByRole('button', { name: 'Marcar facturada' }) }, { arriba: principal })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La OT ${NUMERO} quedó con su acta mala anulada y la correcta registrada.`)
