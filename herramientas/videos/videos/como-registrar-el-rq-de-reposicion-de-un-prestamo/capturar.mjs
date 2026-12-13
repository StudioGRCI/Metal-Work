/**
 * Las capturas de «Cómo registrar el RQ de reposición de un préstamo», con la cuenta de prueba de
 * Requerimientos (`requerimientos.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-el-rq-de-reposicion-de-un-prestamo/capturar.mjs horizontal
 *
 * Préstamo entre códigos (PR 379, inventario por familia, entrega 4). Fuera de cámara, Almacén
 * saca 5 de un disco de desbaste INVENTADO para PRB_CM_N3_12_26/91 y toma 3 de lo separado para
 * PRB_CM_N3_12_26/90. Requerimientos lo ve en «Te toca», registra el RQ de reposición del dueño
 * y el préstamo pasa a «Reposición pedida». Fuera de cámara, llega lo comprado y Almacén deja el
 * RQ listo: el préstamo queda repuesto. Se para si el material ya está en el banco.
 */
import { abrir, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { comoPuesto, DUENO, prestamoDelMaterial, prestarFueraDeCamara, sembrarMaterial } from '../../scripts/prestamo-de-prueba.mjs'

const formato = formatoPedido()
const MATERIAL = { codigo: 'PRB-DD-00702', descripcion: 'Disco de desbaste 7" x 1/4" (prueba)' }
MATERIAL.id = sembrarMaterial(MATERIAL)

// Fuera de cámara: Almacén presta 3 de DUENO.
const almacen = await entrar('almacen', formato)
const prestado = await prestarFueraDeCamara(almacen, MATERIAL)
await almacen.contexto.close()
if (prestado?.estado !== 'PENDIENTE' || prestado.cantidad !== 3) throw new Error(`El préstamo no quedó: ${JSON.stringify(prestado)}`)
console.log(`  fuera de cámara: Almacén prestó 3 de ${DUENO}`)

const sesion = await abrir({ video: import.meta.url, formato, cuenta: 'requerimientos', tapar: (p) => p.locator('[data-tapar]') })
const { pagina, ir } = sesion
// Ningún monto ni número largo a la vista; los códigos de prueba se ven, son el tema del video.
const tomar = tapando(pagina, sesion.tomar, { patron: String.raw`(?:S\/|US\$)\s?-?\d[\d,]*(?:\.\d+)?|\b\d{7,}\b` })
const campo = (ventana, id) => ventana.locator(`#${id}`).locator('xpath=ancestor::*[.//label][1]')
const fila = () => pagina.locator('tr[data-prestamo]', { hasText: MATERIAL.descripcion })

// 1. «Te toca» le cuenta el préstamo sin RQ.
await ir('/')
const teToca = pagina.locator('main').getByText(/préstamos? entre códigos sin su RQ de reposición/).first()
await teToca.waitFor({ timeout: 30000 })
await tomar('01-te-toca', {
  aviso: teToca.locator('xpath=ancestor::*[self::a or self::li][1]'),
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Préstamos entre códigos/ }).first(),
})

// 2. La lista: por reponer, con «Registrar RQ».
await ir('/almacen/prestamos')
await fila().waitFor()
const registrar = fila().locator('[data-registrar-reposicion]')
await tomar('02-por-reponer', { fila: fila(), registrar })

// 3. El RQ de reposición: lleva el material y la cantidad; se elige el área.
await registrar.click()
const v = pagina.locator('[role="dialog"]')
await v.waitFor()
await v.locator('select[name="area_id"]').selectOption({ label: 'Maestranza' })
await pagina.evaluate(() => document.activeElement?.blur())
const areaId = await v.locator('select[name="area_id"]').getAttribute('id')
const justId = areaId.replace('rep-area-', 'rep-just-')
await tomar('03-rq', {
  explica: v.getByText(/El RQ lleva ese material/).first(),
  area: campo(v, areaId),
  justificacion: campo(v, justId),
  boton: v.getByRole('button', { name: 'Registrar el RQ' }),
})

// 4. Registrado: el aviso de arriba y la vista «Reposición pedida».
await v.getByRole('button', { name: 'Registrar el RQ' }).click()
await v.waitFor({ state: 'detached', timeout: 60000 })
const listo = pagina.locator('main p[role="status"]').first()
await listo.waitFor({ timeout: 30000 })
const p = prestamoDelMaterial(MATERIAL.id)
if (p?.estado !== 'REPOSICION_PEDIDA') throw new Error(`En la base, el préstamo está ${p?.estado}, no en REPOSICION_PEDIDA.`)
await tomar('04-registrado', { listo })
await ir('/almacen/prestamos?vista=pedida')
await fila().waitFor()
await tomar('05-pedida', {
  pestana: pagina.locator('main').getByRole('link', { name: /^Reposición pedida/ }).first(),
  fila: fila(),
})

// Fuera de cámara: llega lo comprado y Almacén deja el RQ listo.
const rq = enLaBaseDelBanco(`select requerimiento_reposicion_id from prestamos_entre_codigos where id = '${p.id}'`)
enLaBaseDelBanco(`
  insert into movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
  select gen_random_uuid(), 'INGRESO', '${MATERIAL.id}', 3, 'INGRESO_GENERAL', 'GR PRUEBA DE LA REPOSICION', u.id
    from usuarios u where u.correo = 'almacen.local@metalwork.test'`)
comoPuesto('almacen', `select public.rq_revisar_stock('${rq}', '[{"item": 1, "en_stock": 3}]', null)`)
if (prestamoDelMaterial(MATERIAL.id)?.estado !== 'REPUESTO') throw new Error('Con el RQ listo, el préstamo debería quedar repuesto.')
console.log('  fuera de cámara: llegó lo comprado y Almacén dejó el RQ listo')

// 6. «Repuestos»: el préstamo queda cerrado, con su fecha.
await ir('/almacen/prestamos?vista=repuestos')
await fila().waitFor()
await tomar('06-repuesto', {
  pestana: pagina.locator('main').getByRole('link', { name: /^Repuestos/ }).first(),
  fila: fila(),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Requerimientos registró el RQ de reposición de ${DUENO} y quedó repuesto.`)
