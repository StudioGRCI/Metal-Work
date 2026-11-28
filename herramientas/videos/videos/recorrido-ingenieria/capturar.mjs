/**
 * Las capturas del recorrido completo de Ingeniería: todo lo que le llega a
 * esa área, igual que su manual. Ingeniería no tiene cuenta propia: la lleva
 * la cuenta de Diseño (`diseno.local@metalwork.test`), en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-ingenieria/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara: la cuenta de Diseño queda como responsable del área ING
 * (configuración, como en la empresa); Calidad le observa una etapa de
 * Ingeniería; el supervisor de Maestranza reporta un riesgo, SSOMA lo
 * clasifica y le encarga la corrección a la cuenta de Diseño; y Mantenimiento
 * atiende y cierra la avería que Diseño reporta en cámara sobre su laptop.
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
const OBSERVACION = 'El soporte del tanque no lleva el refuerzo que pide el plano de ingeniería.'
const NOTA = 'Se agregó el refuerzo al plano y se avisó a Maestranza para soldarlo.'
const LUGAR = 'Mesa de trazado, junto al plotter'
const RIESGO = 'El cable del plotter cruza el pasillo y alguien puede tropezar.'
const CAUSA = 'El plotter se movió de sitio y su cable quedó suelto por el piso.'
const ACCION = 'Llevar el cable del plotter por la canaleta de la pared.'
const HECHO = 'Se pasó el cable por la canaleta y el pasillo quedó libre.'
const FALLA = 'La laptop se apaga sola al abrir los planos grandes.'
const dia = (n) => new Date(Date.now() + n * 86400000 - 5 * 3600000).toISOString().slice(0, 10)

const b = await conectar()
const [orden] = await b.consulta(
  `select u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0003-2026'`,
)
if (!orden?.codigo) throw new Error('La OT 0003-2026 del banco no tiene código interno: rehaz el banco con preparar.sh.')
const CODIGO = orden.codigo
const [{ n: ya }] = await b.consulta('select count(*)::int as n from public.calidad_inspecciones where codigo_interno = $1', [CODIGO])
if (ya > 0) throw new Error(`${CODIGO} ya tiene inspecciones en el banco (una inspección no se borra): rehaz el banco con preparar.sh.`)
await b.consulta(`update public.areas set jefe_id = (select id from public.usuarios where correo = 'diseno.local@metalwork.test') where codigo = 'ING'`)
const [{ id: ing }] = await b.consulta(`select id::text from public.areas where codigo = 'ING'`)
const ins = crypto.randomUUID()
await b.como('calidad', `select * from public.calidad_inspeccionar($1, $2, null, $3, 'NO_CONFORME', $4, '[]'::jsonb)`, [ins, CODIGO, ing, OBSERVACION])
const [rep] = await b.como(
  'sup.mtz',
  `select reporte::text as id, numero_reporte as numero from public.ssoma_reportar(gen_random_uuid(), 'CONDICION_INSEGURA', $1, $2, $3, null, null, null, '[]'::jsonb)`,
  [ing, LUGAR, RIESGO],
)
await b.como('ssoma', `select public.ssoma_clasificar($1, 'CONDICION_INSEGURA', null, null, $2)`, [rep.id, CAUSA])
const accion = crypto.randomUUID()
await b.como('ssoma', 'select public.ssoma_crear_accion($1, $2, $3, $4, $5)', [accion, rep.id, ACCION, await b.idDe('diseno'), dia(5)])

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno' })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
const foto = await fotoInventada(pagina, join(tmpdir(), 'ingenieria-foto-video.jpg'), 'Foto de ejemplo\nCable por la canaleta', '#4e6b5b')

// Lo que tienes: el Dashboard y el menú de siempre, con lo que llega a Ingeniería.
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })

// Tarea 1: la observación de Calidad.
await ir('/calidad')
const campana = pagina.locator('button[aria-label^="Avisos"]').first()
await campana.click()
const panel = pagina.locator('#panel-avisos')
await panel.waitFor()
const aviso = panel.locator('li, a, article', { hasText: 'Calidad observó' }).last()
await aviso.waitFor()
await tomar('02-campana', { aviso, campana })
await pagina.keyboard.press('Escape')
await ir('/calidad')
await tomar('03-lista', { menu: nav.getByRole('link', { name: /^Observaciones de calidad/ }), fila: pagina.locator(`[data-inspeccion-calidad="${ins}"]`) })
await ir(`/calidad/${ins}`)
const marcar = pagina.getByRole('button', { name: 'Marcar corregido' })
await tomar('04-observacion', { que: cenido(pagina.getByText(OBSERVACION).first()), marcar }, { arriba: pagina.locator('main h1') })
await marcar.click()
let v = pagina.locator('[role="dialog"]', { has: pagina.locator('#calidad-nota') }).last()
await v.waitFor()
await v.locator('#calidad-nota').fill(NOTA)
await tomar('05-nota', { nota: v.locator('#calidad-nota'), enviar: v.getByRole('button', { name: 'Marcar corregido' }) })
await v.getByRole('button', { name: 'Marcar corregido' }).click()
await v.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
await pagina.waitForLoadState('networkidle')
await ir(`/calidad/${ins}`)
await tomar('06-por-revisar', { estado: cenido(pagina.locator('main').getByText('Por revisar').first()) }, { arriba: pagina.locator('main h1') })

// Tarea 2: la acción correctiva que encargó SSOMA.
await ir('/ssoma')
const tus = pagina.locator('[data-tus-acciones]')
await tomar('07-tus-acciones', { tus, menu: nav.getByRole('link', { name: /^Reportar incidente/ }) }, { arriba: tus })
await ir(`/ssoma/${rep.id}`)
const conEvidencia = pagina.getByRole('button', { name: 'Cerrar con evidencia' }).first()
await tomar('08-accion', { que: cenido(pagina.locator('main').getByText(ACCION).first()), conEvidencia })
await conEvidencia.click()
v = pagina.locator('[role="dialog"]', { has: pagina.locator(`#ssoma-hecho-${accion}`) })
await v.waitFor()
await v.locator(`#ssoma-hecho-${accion}`).fill(HECHO)
await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…') && !document.body.innerText.includes('Esperando las fotos'), null, { timeout: 60000 })
const cerrarla = v.getByRole('button', { name: 'Cerrar la acción' })
await cerrarla.waitFor()
await tomar('09-evidencia', { hecho: v.locator(`#ssoma-hecho-${accion}`), cerrarla })
await cerrarla.click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const [{ estado: estadoAccion }] = await b.consulta('select estado from public.ssoma_acciones where id = $1', [accion])
await tomar('10-cerrada', { hecho: cenido(pagina.locator('main').getByText(HECHO).first()) })

// Tarea 3: la avería de un equipo del área.
await ir('/averias')
const reportar = pagina.getByRole('button', { name: 'Reportar avería', exact: true }).last()
await tomar('11-averias', { reportar, menu: nav.getByRole('link', { name: /^Reportar avería/ }) })
await reportar.click()
v = pagina.locator('[role="dialog"]', { has: pagina.locator('#averia-descripcion') })
await v.waitFor()
await v.locator('#averia-equipo').click()
await pagina.getByPlaceholder('Código, nombre o área…').fill('PC-01')
await pagina.getByRole('option', { name: /PC-01/ }).first().click()
await v.locator('label', { has: pagina.locator('input[name="tipo"][value="AVERIA"]') }).click()
await v.locator('label', { has: pagina.locator('input[name="detiene"][value="SI"]') }).click()
await v.locator('label', { has: pagina.locator('input[name="riesgo"][value="NO"]') }).click()
await v.locator('#averia-descripcion').fill(FALLA)
const enviarAveria = v.getByRole('button', { name: 'Enviar el reporte' })
await tomar('12-reporte', { equipo: v.locator('#averia-equipo'), falla: v.locator('#averia-descripcion') })
await tomar('12b-enviar', { enviar: enviarAveria })
await enviarAveria.click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const [av] = await b.consulta('select id::text, numero from public.averias where descripcion = $1 order by creado_en desc limit 1', [FALLA])

// Fuera de cámara: Mantenimiento la atiende y la cierra.
await b.como('mantenimiento', 'select public.averias_atender($1, $2)', [av.id, 'Ventilador tapado de polvo: se recalienta.'])
await b.como('mantenimiento', 'select public.averias_cerrar($1, $2, $3)', [av.id, 'Se limpió el ventilador y se cambió la pasta térmica.', 2])

await ir(`/averias/${av.id}`)
const confirmar = pagina.locator('[data-confirmar-averia]')
await tomar('13-quedo-bien', { confirmar, trabajo: cenido(pagina.locator('main').getByText('Se limpió el ventilador').first()) }, { arriba: pagina.locator('main h1') })
await confirmar.click()
v = pagina.locator('[role="dialog"]', { has: pagina.locator('input[name="quedo"]') })
await v.waitFor()
const si = v.locator('label', { has: pagina.locator('input[name="quedo"][value="SI"]') })
await si.click()
await tomar('14-confirmar', { si, enviar: v.getByRole('button', { name: 'Enviar' }) })
await v.getByRole('button', { name: 'Enviar' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Observación en ${CODIGO}, reporte ${rep.numero} (acción ${estadoAccion}), avería ${av.numero}.`)
