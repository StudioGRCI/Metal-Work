/**
 * Las capturas de «Cómo registrar el ingreso de un vehículo», con la cuenta de
 * prueba de Requerimientos (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-el-ingreso-de-un-vehiculo/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: de los códigos con su OT, el REP_CM_N3_10_26/42
 * de la demostración todavía no tiene su vehículo en la planta. Si ya entró, se
 * detiene y lo dice.
 *
 * En cámara, Requerimientos registra la entrada: el motivo (fabricación), el código
 * interno de su OT, lo que se ve al llegar y las fotos. La foto es una ilustración
 * que se dibuja aquí (`fotoDePrueba`): nunca una foto ni una placa reales.
 */
import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'REP_CM_N3_10_26/42' // de los datos de demostración del banco: el código de la OT 0002-2026
const OBSERVACION = 'Llega remolcado. Trae un golpe en la puerta derecha de la cabina.'

// El número de chasis de la demostración parece un RUC o un teléfono para la revisión: sale borroso.
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  tapar: (p) => p.locator('#veh-chasis').or(p.getByText(/^Chasis\s+\S+/)),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Vehículos: el botón «Registrar ingreso».
await ir('/vehiculos')
if (await pagina.getByText(CODIGO).count()) {
  console.error(`El código ${CODIGO} ya tiene su vehículo en la planta: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
const registrar = pagina.getByRole('button', { name: 'Registrar ingreso' }).first()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Vehículos' }), registrar })
await registrar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()

// 2. El motivo: de él depende lo que se pide después.
const motivo = ventana.locator('#veh-motivo')
await motivo.selectOption({ label: 'Fabricación' })
await ventana.getByText('Chasis o unidad para fabricarle la carrocería.').waitFor()
await ventana.locator('h2').first().click()
await tomar('02-motivo', { motivo: campo(motivo) })

// 3. El código interno: solo salen los que ya tienen su OT.
await ventana.locator('#veh-codigo').click()
await pagina.locator('[role=listbox] [role=option]').filter({ hasText: CODIGO }).click()
const codigo = campo(ventana.locator('#veh-codigo'))
await ventana.getByText('El cliente y el vehículo se cargan solos').waitFor()
await tomar('03-codigo', { codigo })

// 4. Lo que se ve al llegar, y las fotos.
await ventana.locator('#veh-obs').fill(OBSERVACION)
await ventana.locator('input[type=file]').first().setInputFiles({ name: 'ingreso-1.png', mimeType: 'image/png', buffer: fotoDePrueba() })
const fotos = ventana.getByText('Fotos al entrar')
await pagina.waitForTimeout(1200)
await tomar('04-fotos', { observacion: campo(ventana.locator('#veh-obs')), fotos: cenido(fotos) })

// 5. Registrar: el vehículo queda en la planta.
const confirmar = ventana.getByRole('button', { name: 'Registrar ingreso' })
await confirmar.click()
await ventana.waitFor({ state: 'hidden', timeout: 60000 })
const fila = pagina.locator('tr', { hasText: CODIGO })
await fila.waitFor({ timeout: 30000 })
await tomar('05-ingresado', { fila: cenido(fila.getByText(CODIGO)) }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. El vehículo del código ${CODIGO} entró a la planta.`)
