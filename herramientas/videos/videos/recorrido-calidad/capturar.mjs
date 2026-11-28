/**
 * Las capturas del recorrido completo de Calidad: todo lo que tiene su puesto,
 * igual que su manual. Con la cuenta de prueba (`calidad.local@metalwork.test`)
 * en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-calidad/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara: Diseño le pone al código de la OT 0001 su par de etapas;
 * Ventas registra un reclamo de garantía de la unidad G9K-284, Administración
 * le enlaza una OT de garantía y la da por terminada; y, después de la
 * inspección, el supervisor de Maestranza la marca corregida. En cámara,
 * Calidad registra una observación con su foto (una imagen inventada), la
 * levanta cuando vuelve corregida y anota la causa del reclamo.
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
const OBSERVACION = 'Soldadura con poros en la unión del larguero trasero, lado izquierdo.'
const CORREGIDO = 'Se esmeriló la unión y se volvió a soldar.'
const RECLAMO = 'La compuerta trasera no cierra bien: queda una luz de dos dedos.'
const CAUSA = 'La bisagra se soldó desalineada en la fabricación; se cambió y se alineó.'

const b = await conectar()
const [orden] = await b.consulta(
  `select u.codigo_interno as codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0001-2026'`,
)
if (!orden?.codigo) throw new Error('La OT 0001-2026 del banco no tiene código interno: rehaz el banco con preparar.sh.')
const CODIGO = orden.codigo
const [{ n: ya }] = await b.consulta('select count(*)::int as n from public.calidad_inspecciones where codigo_interno = $1', [CODIGO])
if (ya > 0) throw new Error(`${CODIGO} ya tiene inspecciones en el banco (una inspección no se borra): rehaz el banco con preparar.sh.`)
const [{ n: etapas }] = await b.consulta('select count(*)::int as n from public.codigo_etapas where codigo_interno = $1 and quitada_en is null', [CODIGO])
if (etapas === 0) await b.como('diseno', `select public.par_de_etapas_codigo($1, 'Chasis y piso')`, [CODIGO])

// El reclamo de garantía, ya con su OT terminada.
const [unidad] = await b.consulta(`select u.id::text, u.cliente_id::text as cliente, o.sede_id::text as sede from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id where u.placa = 'G9K-284' limit 1`)
const [rg] = await b.como('ventas', `select reclamo::text as id, numero_reclamo as numero from public.garantias_registrar(gen_random_uuid(), $1, $2, null, null, '[]'::jsonb)`, [unidad.id, RECLAMO])
const [otg] = await b.consulta(
  `insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
   values ('0006-2026', $1, $2, $3, 'GARANTIA', 'NORMAL', 'GARANTÍA: COMPUERTA TRASERA QUE NO CIERRA', 'APROBADA') returning id::text`,
  [unidad.cliente, unidad.id, unidad.sede],
)
await b.como('administracion', 'select public.garantias_enlazar_ot($1, $2)', [rg.id, otg.id])
await b.como('administracion', 'select public.dar_por_terminada_la_garantia($1, $2)', [otg.id, 'El taller cambió la bisagra y la compuerta ya cierra.'])

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'calidad' })
const foto = await fotoInventada(pagina, join(tmpdir(), 'calidad-foto-video.jpg'), 'Foto de ejemplo\nUnión del larguero')

// Lo que tienes: el Dashboard, el menú y lo que consultas.
await ir('/')
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await tomar('00-dashboard', { menu: nav, teToca: pagina.locator('[data-te-toca]') })

// Tarea 1: registrar una inspección.
await ir('/calidad')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /^Inspecciones de calidad/ })
const registrar = pagina.getByRole('button', { name: 'Registrar inspección' })
await tomar('01-entrada', { menu, registrar })

// 2. El código y su etapa.
await registrar.click()
const v = pagina.locator('[role="dialog"]', { has: pagina.locator('form') }).last()
await v.waitFor()
await v.locator('#calidad-codigo').click()
await pagina.getByPlaceholder('Código, OT, cliente o unidad…').fill(CODIGO.slice(0, 6))
await pagina.getByRole('option', { name: new RegExp(CODIGO.replace(/[/.]/g, '\\$&')) }).first().click()
await tomar('02-codigo', { codigo: v.locator('#calidad-codigo') })
const etapa = await v.locator('#calidad-etapa option', { hasText: 'Maestranza' }).first().getAttribute('value')
await v.locator('#calidad-etapa').selectOption(etapa ?? '')
await tomar('03-etapa', { etapa: v.locator('#calidad-etapa') })

// 3. No conforme, qué está mal y la foto.
await v.locator('input[name="resultado"][value="NO_CONFORME"]').check()
const resultado = v.locator('label', { has: pagina.locator('input[name="resultado"][value="NO_CONFORME"]') })
const ambos = v.locator('fieldset', { has: pagina.locator('input[name="resultado"]') }).last()
await tomar('04-resultado', { resultado, ambos })
await v.locator('#calidad-observacion').fill(OBSERVACION)
await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 })
const enviar = v.getByRole('button', { name: 'Registrar', exact: true })
await enviar.waitFor()
await tomar('05-observacion', { observacion: v.locator('#calidad-observacion'), enviar })

// 4. Registrar: dice a quién le llegó.
await enviar.click()
const verde = pagina.locator('p[role="status"]', { hasText: /registrada/ }).first()
await verde.waitFor({ timeout: 30000 })
await tomar('06-registrada', { verde: cenido(verde) })

// 5. La lista: queda «Por corregir».
const [ins] = await b.consulta(`select id::text from public.calidad_inspecciones where observacion = $1 order by creado_en desc limit 1`, [OBSERVACION])
await ir('/calidad')
const fila = pagina.locator(`[data-inspeccion-calidad="${ins.id}"]`)
await tomar('07-lista', { fila })

// Fuera de cámara: Maestranza la corrige.
await b.como('sup.mtz', `select public.calidad_registrar_paso(gen_random_uuid(), $1, 'CORREGIDA', $2, '[]'::jsonb)`, [ins.id, CORREGIDO])

// 6. Vuelve corregida: Calidad la levanta o la vuelve a observar.
await ir(`/calidad/${ins.id}`)
const levantar = pagina.getByRole('button', { name: 'Levantar' })
const deNuevo = pagina.getByRole('button', { name: 'Volver a observar' })
await tomar('08-corregida', { levantar, deNuevo }, { arriba: pagina.locator('main h1') })
const recorrido = pagina.locator('main').getByText(CORREGIDO).first()
await recorrido.scrollIntoViewIfNeeded()
await tomar('09-recorrido', { nota: cenido(recorrido) })
await ir(`/calidad/${ins.id}`)
await levantar.click()
const vl = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Levantar', exact: true }) })
await vl.waitFor()
await tomar('10-levantar', { enviar: vl.getByRole('button', { name: 'Levantar', exact: true }) })
await vl.getByRole('button', { name: 'Levantar', exact: true }).click()
await vl.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const anular = pagina.getByRole('button', { name: 'Anular la inspección' })
await tomar('11-levantada', { estado: pagina.locator('main').getByText('Levantada', { exact: true }).first(), anular }, { arriba: pagina.locator('main h1') })

// Tarea 3: la causa del reclamo de garantía (Ventas lo registró, Administración la dio por terminada).
await ir('/garantias')
const filaRg = pagina.locator(`[data-reclamo="${rg.numero}"]`)
await tomar('12-garantias', { menu: nav.getByRole('link', { name: /^Garantías/ }), fila: filaRg })
await ir(`/garantias/${rg.id}`)
const causa = pagina.getByRole('button', { name: 'Anotar la causa' })
await tomar('13-reclamo', { causa }, { arriba: pagina.locator('main h1') })
await causa.click()
const vc = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Anotar y cerrar' }) })
await vc.waitFor()
const fabricacion = vc.locator('label', { has: pagina.locator('input[name="causa"][value="FABRICACION"]') })
await fabricacion.click()
await vc.locator(`#causa-detalle-${rg.id}`).fill(CAUSA)
await tomar('14-causa', { causa: fabricacion, detalle: vc.locator(`#causa-detalle-${rg.id}`) })
await tomar('15-cerrar', { enviar: vc.getByRole('button', { name: 'Anotar y cerrar' }) })
await vc.getByRole('button', { name: 'Anotar y cerrar' }).click()
await vc.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const cerrado = pagina.locator('main').getByText(CAUSA).first()
await cerrado.waitFor({ timeout: 30000 })
await tomar('16-cerrado', { causa: cenido(cerrado) }, { arriba: pagina.locator('main h1') })

// Lo que consultas: el seguimiento por código, sin montos.
await ir('/seguimiento')
await tomar('17-seguimiento', { menu: nav.getByRole('link', { name: /^Seguimiento/ }) })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Inspección de prueba en ${CODIGO}.`)
