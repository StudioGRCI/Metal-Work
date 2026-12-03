/**
 * Las capturas de «Cómo atender una avería», con la cuenta de prueba de Mantenimiento
 * (`mantenimiento.local@metalwork.test`) en el banco local.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-atender-una-averia/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración trae la avería AV-0003-2026, de una amoladora de
 * Producción, que detiene el trabajo y espera a Mantenimiento. En cámara, Mantenimiento anota de
 * verdad su diagnóstico y después la cierra con el trabajo hecho y las horas que el equipo estuvo
 * parado. El enlace con el RQ del repuesto se muestra, pero no se hace: la demostración no trae un
 * RQ de ese repuesto. El reloj del banco se pone por la mañana y vuelve a la hora real al terminar.
 * Deja la avería «Por confirmar»: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const AVERIA = 'AV-0003-2026' // de los datos de demostración del banco
const DIAGNOSTICO = 'El interruptor de encendido está sulfatado y corta la corriente. Los carbones están gastados.'
const TRABAJO = 'Se cambió el interruptor y el juego de carbones. Se probó diez minutos con carga y no se apaga.'
const HORAS = '3'

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'mantenimiento' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')
const tarjetaDe = (l) => l.locator('xpath=ancestor::*[contains(@class, "shadow-[var(--sombra)]")][1]')

try {
  await relojDelBanco('09:20')

  // 1. Averías: arriba, las que esperan a Mantenimiento.
  await ir('/averias')
  const fila = principal.locator(`tr[data-averia="${AVERIA}"]`)
  await fila.waitFor()
  if (!(await fila.getByText('Por atender', { exact: true }).count())) {
    console.error(`La avería ${AVERIA} ya no está por atender: corre esta captura sobre un banco recién preparado.`)
    process.exit(1)
  }
  await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /^Averías/ }), fila }, { arriba: principal.locator('h1') })

  // 2. El reporte: qué equipo es, qué le pasa y que ya figura parado.
  await fila.getByRole('link').first().click()
  await pagina.waitForURL(/averias\/[0-9a-f-]{36}/)
  const que = tarjetaDe(principal.getByText('Qué hace el equipo', { exact: true }))
  await que.waitFor()
  const parado = principal.locator('[data-dejo-parado]')
  const atender = pagina.locator('[data-atender-averia]').locator('visible=true').first()
  // Con el pliegue «Recorrido» abierto, la página alcanza para subir y el número de la avería queda a
  // la altura de las demás tomas. Con la página corta quedaba junto a un rótulo del menú, y la
  // revisión lo leía sin sus guiones, como dos números de cuatro cifras. Después se vuelve a cerrar.
  const pliegue = principal.locator('[data-recorrido] > summary').first()
  await pliegue.click()
  await pagina.waitForTimeout(300)
  await tomar('02-reporte', { que, parado: cenido(parado) }, { arriba: principal.locator('h1') })
  await tomar('02-atender', { atender }, { arriba: principal.locator('h1') })
  await pliegue.click()
  await pagina.waitForTimeout(300)

  // 3. Atender: el diagnóstico.
  await atender.click()
  let ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const diagnostico = ventana.locator('textarea[name="diagnostico"]')
  await diagnostico.fill(DIAGNOSTICO)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('03-diagnostico', { diagnostico, enviar: ventana.locator('button[type=submit]') })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 4. En atención: quien la reportó lo ve en su recorrido.
  await principal.getByText(/Diagnóstico anotado/).waitFor({ timeout: 20000 })
  const estado = principal.getByText('En atención', { exact: true }).first()
  const atencion = principal.locator('[data-atencion]')
  await tomar('04-en-atencion', { estado: cenido(estado), atencion }, { arriba: principal.locator('h1') })

  // 5. El RQ del repuesto se enlaza aquí, para que se vea cómo va el pedido.
  const enlazar = pagina.locator('[data-enlazar-rq]').locator('visible=true').first()
  await tomar('05-rq', { enlazar }, { arriba: atencion })

  // 6. Cerrar: el trabajo hecho y las horas que estuvo parado.
  const cerrarla = pagina.locator('[data-cerrar-averia]').locator('visible=true').first()
  await cerrarla.click()
  ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const trabajo = ventana.locator('textarea[name="trabajo"]')
  const horas = ventana.locator('input[name="horas"]')
  await trabajo.fill(TRABAJO)
  await horas.fill(HORAS)
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('06-cerrar', { trabajo, horas, enviar: ventana.locator('button[type=submit]') })
  await ventana.locator('button[type=submit]').click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 })

  // 7. Cerrada: el equipo vuelve a operativo.
  const aviso = principal.getByText(/Avería cerrada/)
  await aviso.waitFor({ timeout: 20000 })
  const operativo = principal.getByText('Operativo', { exact: true }).first()
  await tomar('07-cerrada', { trabajo: principal.locator('[data-atencion]'), operativo: cenido(operativo), aviso: cenido(aviso) }, { arriba: principal.locator('h1') })

  // 8. Ahora la tiene quien la reportó: confirma si quedó bien.
  const quien = principal.locator('[data-quien-la-tiene]').first()
  await tomar('08-confirma', { quien }, { arriba: principal.locator('h1') })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. La avería ${AVERIA} quedó por confirmar.`)
