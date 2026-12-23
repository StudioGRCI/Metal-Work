/**
 * Las capturas de «Cómo registrar un vehículo que todavía no tiene OT», con la cuenta de prueba de
 * Requerimientos (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-un-vehiculo-que-todavia-no-tiene-ot/capturar.mjs horizontal
 *
 * Regla 14 del plan de áreas conectadas (entrega 5C), en «Avisa»: llega a fabricación un chasis cuyo
 * código y OT todavía no cargó Administración. Requerimientos ya no lo deja en la puerta: lo registra
 * con su placa, «Todavía no tiene código ni OT», y entra «OT por enlazar». A Administración le queda
 * el pendiente de enlazarlo con su OT.
 *
 * La placa, la empresa y la foto son inventadas (la foto la dibuja `fotoDePrueba`). Deja el vehículo
 * en la planta por enlazar: el video de Administración va detrás.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, fotoDePrueba, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const PLACA = 'BNC-101'
const UNIDAD = 'Chasis Volvo FMX nuevo'
const EMPRESA = 'TRANSPORTES PRUEBA S.A.C.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
const [regla] = await consulta(`select modo from public.reglas_entre_areas where codigo = 'OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO'`)
if (regla?.modo !== 'AVISA') throw new Error('La regla 14 no está en «Avisa»: prepara el banco de nuevo.')
const guardada = PLACA.replace(/[^A-Z0-9]/g, '')
const [adentro] = await consulta(`select count(*)::int as n from public.registro_vehiculos where placa = $1 and salida_en is null and anulado_en is null`, [guardada])
if (adentro.n > 0) throw new Error(`La placa ${PLACA} ya está en la planta: prepara el banco de nuevo.`)

// ------------------------------------------------------------ la pantalla
// Los RUC de la demostración en la lista y los números de chasis de las otras unidades van borrosos.
const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'requerimientos',
  tapar: (p) => p.locator('[data-tapar]').or(p.getByText(/^Chasis\s+[0-9A-Z]{10,}$/)),
})
// Solo los números largos (los RUC): el código interno que se enlaza es de la tarea y se lee.
const tomar = tapando(pagina, tomarEntera, { patron: String.raw`\b\d{7,}\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

try {
  // 1. Vehículos: «Registrar ingreso», con el motivo Fabricación.
  await ir('/vehiculos')
  const registrar = pagina.getByRole('button', { name: 'Registrar ingreso' }).first()
  await registrar.click()
  await ventana.waitFor()
  await ventana.locator('#veh-motivo').selectOption('FABRICACION')
  const opcion = ventana.locator('[data-opcion-por-enlazar]')
  await opcion.waitFor({ timeout: 10000 })
  await quieto()
  await tomar('01-motivo', { motivo: campo(ventana.locator('#veh-motivo')), opcion })

  // 2. Todavía no tiene código ni OT: la pantalla dice de quién es ese paso.
  await opcion.click()
  const aviso = ventana.locator('[data-aviso-por-enlazar]')
  await aviso.waitFor({ timeout: 10000 })
  await aviso.scrollIntoViewIfNeeded()
  await quieto()
  await tomar('02-sin-ot', { opcion, aviso: cenido(aviso) })

  // 3. La placa, la unidad, la empresa y la foto, como en cualquier ingreso.
  await ventana.locator('#veh-placa').fill(PLACA)
  await ventana.locator('#veh-unidad').fill(UNIDAD)
  await ventana.locator('#veh-empresa').fill(EMPRESA)
  await ventana.locator('input[type="file"]:not([capture])').first().setInputFiles({ name: 'ingreso-1.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  await pagina.waitForTimeout(1500)
  await quieto()
  await ventana.locator('#veh-placa').scrollIntoViewIfNeeded()
  const confirmar = ventana.getByRole('button', { name: 'Registrar ingreso' })
  await tomar('03-datos', { placa: campo(ventana.locator('#veh-placa')), unidad: campo(ventana.locator('#veh-unidad')), boton: confirmar })

  // 4. Entra a la planta «OT por enlazar».
  await confirmar.click()
  await ventana.waitFor({ state: 'detached', timeout: 60000 })
  let fila = null
  for (let i = 0; i < 40 && !fila; i++) {
    ;[fila] = await consulta(`select id::text from public.registro_vehiculos where placa = $1 and anulado_en is null and salida_en is null`, [guardada])
    if (!fila) await pagina.waitForTimeout(500)
  }
  if (!fila) throw new Error(`El ingreso de ${PLACA} no entró.`)
  const enLaLista = pagina.locator(`#vehiculo-${fila.id}`)
  const marca = enLaLista.locator('[data-ot-por-enlazar]').filter({ visible: true }).first()
  await marca.waitFor({ timeout: 20000 })
  await pagina.waitForTimeout(600)
  await quieto()
  await tomar('04-por-enlazar', { entrada: menu.getByRole('link', { name: 'Vehículos' }), fila: enLaLista, marca: cenido(marca) }, { arriba: enLaLista })
} finally {
  await base.end()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos registró ${PLACA} «OT por enlazar».`)
