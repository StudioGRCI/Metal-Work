/**
 * Las capturas de «Cómo marcar el ingreso y la salida», con la cuenta de prueba de Portería
 * (`porteria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/scripts/reloj.mjs 07:30
 *   BANCO_CLAVE='la-del-banco' ./herramientas/banco/preparar.sh
 *   BANCO_CLAVE='la-del-banco' BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/videos/como-marcar-el-ingreso-y-la-salida/capturar.mjs horizontal
 *
 * La hora de cada marca la pone la base, así que esta tarea se captura con el reloj del banco
 * (`relojDelBanco`, README › «El reloj del banco»): se prepara el banco a las 07:30, cuando todavía
 * no llegó nadie, y la portería marca de verdad un ingreso a tiempo, uno tarde y una salida, cada
 * uno a su hora. Después marca una salida a la persona equivocada y la anula con su motivo. Al
 * terminar, el reloj vuelve a la hora real. Deja marcas de hoy: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
// De los datos de demostración del banco: uno de oficina (entra 08:30) y uno de taller (entra 08:00).
const A_TIEMPO = { busca: 'cárdenas', apellidos: 'CÁRDENAS LUNA' }
const TARDE = { busca: 'vargas', apellidos: 'VARGAS LEÓN' }
const MOTIVO = 'Se marcó la salida a la persona equivocada.'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'porteria' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const buscador = pagina.getByLabel('Buscar por nombre o DNI')
const tarjetaDe = (persona) => pagina.locator('main li').filter({ hasText: persona.apellidos }).first()
const confirmacion = pagina.locator('[data-confirmacion-de-marca] section')
const buscar = async (persona) => {
  await buscador.fill(persona.busca)
  await tarjetaDe(persona).waitFor()
  await pagina.evaluate(() => document.activeElement?.blur())
}

try {
  // 1. Temprano: la lista del día, todavía sin nadie.
  await relojDelBanco('07:52', pagina)
  await ir('/rrhh/asistencia')
  const resumen = pagina.locator('main').getByText(/^\d+ de \d+ con ingreso/).first()
  await resumen.waitFor()
  if (!/^0 de /.test(await resumen.innerText())) {
    throw new Error('Hoy ya hay ingresos marcados: prepara el banco con su reloj a las 07:30 (lo dice la cabecera de este archivo).')
  }
  await tomar(
    '01-entrada',
    { entrada: menu.getByRole('link', { name: /Asistencia/ }), resumen: cenido(resumen), lista: pagina.locator('main li').first() },
    { arriba: pagina.locator('main h1') },
  )

  // 2. Llega alguien: se le busca y queda solo su tarjeta.
  await buscar(A_TIEMPO)
  const ingreso = pagina.getByRole('button', { name: /^Marcar el ingreso de/ }).first()
  await tomar('02-buscar', { buscador, tarjeta: tarjetaDe(A_TIEMPO), ingreso }, { arriba: pagina.locator('main h1') })

  // 3. Su ingreso: la hora la pone el sistema.
  await ingreso.click()
  await confirmacion.getByText('Ingreso marcado').waitFor({ timeout: 20000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-ingreso', { confirmacion, llegada: cenido(confirmacion.getByText('A tiempo')) }, { arriba: pagina.locator('main h1') })

  // 4. Otro llega tarde: los minutos se cuentan solos.
  await relojDelBanco('08:14', pagina)
  await buscar(TARDE)
  await pagina.getByRole('button', { name: /^Marcar el ingreso de/ }).first().click()
  await confirmacion.getByText(/^Tarde \d+ min/).waitFor({ timeout: 20000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-tarde', { confirmacion, tarde: cenido(confirmacion.getByText(/^Tarde \d+ min/)) }, { arriba: pagina.locator('main h1') })

  // 5. A la salida, lo mismo con «Salida».
  await relojDelBanco('17:33', pagina)
  await buscar(A_TIEMPO)
  const salida = pagina.getByRole('button', { name: /^Marcar la salida de/ }).first()
  await tomar('05-salida', { tarjeta: tarjetaDe(A_TIEMPO), salida }, { arriba: pagina.locator('main h1') })
  await salida.click()
  await confirmacion.getByText('Salida marcada').waitFor({ timeout: 20000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('06-marcada', { confirmacion }, { arriba: pagina.locator('main h1') })

  // 6. Una marca a la persona equivocada se anula con su motivo: no se borra.
  await relojDelBanco('17:35', pagina)
  await buscar(TARDE)
  await pagina.getByRole('button', { name: /^Marcar la salida de/ }).first().click()
  await confirmacion.getByText('Salida marcada').waitFor({ timeout: 20000 })
  const anular = confirmacion.getByRole('button', { name: 'Anular esta marca' })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('07-equivocada', { confirmacion, anular }, { arriba: pagina.locator('main h1') })
  await anular.click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor()
  const motivo = ventana.locator('[name="motivo"]')
  await motivo.fill(MOTIVO)
  await pagina.evaluate(() => document.activeElement?.blur())
  const confirmar = ventana.getByRole('button', { name: 'Anular', exact: true })
  await tomar('08-motivo', { motivo, confirmar })
  await confirmar.click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await confirmacion.getByText(/anulada/i).first().waitFor({ timeout: 20000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('09-anulada', { confirmacion }, { arriba: pagina.locator('main h1') })

  // 7. Quién está dentro y quién falta, de un toque.
  await buscador.fill('')
  const dentro = pagina.locator('main').getByText(/^Dentro ahora \(\d+\)$/).first()
  await dentro.click()
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.waitForTimeout(400)
  await tomar('10-dentro', { dentro, faltan: pagina.locator('main').getByText(/^Todavía no llegan \(\d+\)$/).first() }, { arriba: pagina.locator('main h1') })
} finally {
  await relojDelBanco()
  await cerrar()
}
console.log(`Capturas de ${formato} listas. El reloj del banco volvió a la hora real.`)
