/**
 * Las capturas del recorrido completo de SSOMA: todo lo que tiene su puesto,
 * igual que su manual. Con la cuenta de prueba (`ssoma.local@metalwork.test`)
 * en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-ssoma/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara: el supervisor de Maestranza reporta, con su sesión, que a la
 * plegadora le falta la guarda lateral. En cámara: SSOMA lo clasifica y encarga
 * la corrección, sigue las acciones, inspecciona Maestranza, registra una
 * charla con la gente de la demostración (foto inventada) y anota a quién se le
 * entregó una salida de EPP de Almacén que trae la demostración.
 */
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { conectar, fotoInventada } from '../../scripts/banco.mjs'
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const LUGAR = 'Plegadora, guarda lateral'
const QUE_PASA = 'A la plegadora le falta la guarda lateral desde el mantenimiento del lunes.'
const CAUSA = 'La guarda se retiró en el mantenimiento y nadie la volvió a poner antes de arrancar.'
const ACCION = 'Poner la guarda lateral de la plegadora y revisar las de las otras máquinas.'
const HALLAZGO = 'El extintor de la nave no tiene su tarjeta de inspección del mes.'
const QUE_HACER = 'Revisar el extintor y ponerle su tarjeta del mes.'
const TEMA = 'Uso de guardas en las máquinas'
const EXPOSITOR = 'Área de SSOMA'

const b = await conectar()
const [{ n: ya }] = await b.consulta('select count(*)::int as n from public.ssoma_reportes where descripcion = $1', [QUE_PASA])
if (ya > 0) throw new Error('Ese reporte ya está en el banco (un reporte no se borra): rehaz el banco con preparar.sh.')
const [{ id: mtz }] = await b.consulta(`select id::text from public.areas where codigo = 'MTZ'`)
const [rep] = await b.como(
  'sup.mtz',
  `select reporte::text as id, numero_reporte as numero from public.ssoma_reportar(gen_random_uuid(), 'CONDICION_INSEGURA', $1, $2, $3, null, null, null, '[]'::jsonb)`,
  [mtz, LUGAR, QUE_PASA],
)

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'ssoma' })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
const foto = await fotoInventada(pagina, join(tmpdir(), 'ssoma-charla-video.jpg'), 'Foto de ejemplo\nCharla de seguridad', '#5b6b4e')

// Lo que tienes: las cifras de la planta y el menú.
await ir('/ssoma')
await tomar('01-cifras', { cifras: pagina.locator('[data-cifras-ssoma]'), menu: nav })
const fila = pagina.locator('main').getByText(rep.numero).first().locator('xpath=ancestor::tr[1]')
await tomar('02-lista', { fila })

// Tarea 1: clasificar y encargar.
await ir(`/ssoma/${rep.id}`)
const clasificar = pagina.locator('[data-clasificar-reporte]')
await tomar('03-ficha', { que: cenido(pagina.getByText(QUE_PASA).first()), clasificar }, { arriba: pagina.locator('main h1') })
await clasificar.click()
let v = pagina.locator('[role="dialog"]', { has: pagina.locator(`#ssoma-causa-${rep.id}`) })
await v.waitFor()
const clase = v.locator('label', { has: pagina.locator('input[name="clasificacion"][value="CONDICION_INSEGURA"]') })
await clase.click()
await v.locator(`#ssoma-causa-${rep.id}`).fill(CAUSA)
await tomar('04-clasificar', { clase, causa: v.locator(`#ssoma-causa-${rep.id}`) })
await v.getByRole('button', { name: 'Guardar la clasificación' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.locator('[data-clasificacion]').getByText(CAUSA).waitFor({ timeout: 30000 })
const agregar = pagina.getByRole('button', { name: 'Agregar acción' })
await agregar.scrollIntoViewIfNeeded()
await agregar.click()
v = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Encargar la acción' }) })
await v.waitFor()
await v.locator('textarea[name="descripcion"]').fill(ACCION)
await v.locator('[id^="ssoma-responsable-"]').click()
await pagina.getByPlaceholder('Nombre, puesto o área…').fill('maestranza')
await pagina.locator('[role="listbox"]').getByRole('option', { name: /maestranza/i }).first().click()
await tomar('05-accion', { descripcion: v.locator('textarea[name="descripcion"]'), responsable: v.locator('[id^="ssoma-responsable-"]') })
await v.getByRole('button', { name: 'Encargar la acción' }).click()
await pagina.locator('p[role="status"]').filter({ hasText: 'Acción registrada' }).first().waitFor({ timeout: 30000 })
await v.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
await ir(`/ssoma/${rep.id}`)
const laAccion = pagina.locator('main').getByText(ACCION).first()
await laAccion.scrollIntoViewIfNeeded()
await tomar('06-encargada', { accion: cenido(laAccion) })

// Tarea 2: seguir las acciones correctivas.
await ir('/ssoma?vista=acciones')
const vencida = pagina.locator('[data-accion-ssoma][data-vencida]').first()
await tomar('07-acciones', { cifras: pagina.locator('[data-cifras-ssoma]'), vencida })

// Tarea 3: una inspección de seguridad.
await ir('/ssoma/inspecciones')
const nueva = pagina.locator('[data-nueva-inspeccion]')
await tomar('08-inspecciones', { nueva, menu: nav.getByRole('link', { name: /^Inspecciones de seguridad/ }) })
await nueva.click()
v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('#inspeccion-area').selectOption(mtz)
await v.locator('[data-punto]').first().waitFor()
const puntos = await v.locator('[data-punto]').evaluateAll((p) => p.map((e) => e.dataset.punto))
const marcar = (punto, resultado) => v.locator(`[data-punto="${punto}"] label`).filter({ hasText: new RegExp(`^${resultado}$`) }).click()
await marcar(puntos[0], 'Conforme')
await marcar(puntos[1], 'Conforme')
await tomar('09-area-y-puntos', { area: v.locator('#inspeccion-area'), punto: v.locator(`[data-punto="${puntos[0]}"]`) })
for (const p of puntos.slice(3)) await marcar(p, 'Conforme')
await marcar(puntos[2], 'No conforme')
await v.locator(`#inspeccion-hallazgo-${puntos[2]}`).fill(HALLAZGO)
await v.locator(`#inspeccion-que-${puntos[2]}`).fill(QUE_HACER)
await v.locator(`#inspeccion-responsable-${puntos[2]}`).click()
await pagina.getByPlaceholder('Nombre, puesto o área…').fill('maestranza')
await pagina.locator('[role="listbox"]').getByRole('option', { name: /maestranza/i }).first().click()
await v.locator(`[data-punto="${puntos[2]}"]`).scrollIntoViewIfNeeded()
await tomar('10-no-conforme', { hallazgo: v.locator(`#inspeccion-hallazgo-${puntos[2]}`), que: v.locator(`#inspeccion-que-${puntos[2]}`) })
const registrarInspeccion = v.getByRole('button', { name: 'Registrar inspección' })
await registrarInspeccion.click()
const verdeInspeccion = pagina.locator('p[role="status"]').filter({ hasText: 'Inspección registrada' }).first()
await verdeInspeccion.waitFor({ timeout: 30000 })
await v.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
await tomar('11-inspeccion-registrada', { verde: cenido(verdeInspeccion) })

// Tarea 4: una charla.
await ir('/ssoma/charlas')
const registrarCharla = pagina.locator('[data-registrar-charla]')
await tomar('12-charlas', { registrar: registrarCharla, noAsistieron: pagina.locator('[data-no-asistieron]') })
await registrarCharla.click()
v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('#charla-tema').fill(TEMA)
await v.locator('#charla-expositor').fill(EXPOSITOR)
await tomar('13-charla', { tema: v.locator('#charla-tema'), expositor: v.locator('#charla-expositor') })
await v.getByRole('button', { name: /Marcar a .* de Maestranza/ }).click()
await v.locator('[data-marcados]').scrollIntoViewIfNeeded()
await tomar('14-asistentes', { area: v.getByRole('button', { name: /de Maestranza/ }), marcados: v.locator('[data-marcados]') })
await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 })
const registrarla = v.getByRole('button', { name: 'Registrar', exact: true })
await pagina.waitForFunction((el) => !el.disabled, await registrarla.elementHandle(), { timeout: 30000 })
await registrarla.click()
const verdeCharla = pagina.locator('p[role="status"]').filter({ hasText: 'registrada' }).first()
await verdeCharla.waitFor({ timeout: 30000 })
await v.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {})
await tomar('15-charla-registrada', { verde: cenido(verdeCharla) })

// Tarea 5: a quién se le entregó el EPP.
await ir('/ssoma/epp')
await tomar('16-epp', { menu: nav.getByRole('link', { name: /^EPP por persona/ }), porAsignar: pagina.locator('[data-epp-por-asignar]') })
await ir('/ssoma/epp?vista=salidas')
const salida = pagina.locator('tr[data-salida-epp]').filter({ has: pagina.locator('[data-asignar-epp]') }).first()
await tomar('17-salidas', { salida, asignar: salida.locator('[data-asignar-epp]') })
await salida.locator('[data-asignar-epp]').click()
v = pagina.getByRole('dialog')
await v.waitFor()
await v.locator('[data-duracion="6"]').click()
await v.locator('[data-persona-epp]').first().check()
await tomar('18-a-quien', { duracion: v.locator('[data-duracion="6"]'), persona: v.locator('[data-persona-epp]').first().locator('xpath=ancestor::label[1]') })
const anotar = v.getByRole('button', { name: 'Anotar', exact: true })
await anotar.click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await ir('/ssoma/epp')
await tomar('19-por-renovar', { porRenovar: pagina.locator('tr[data-por-renovar]').first() })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Reporte de prueba: ${rep.numero}.`)
