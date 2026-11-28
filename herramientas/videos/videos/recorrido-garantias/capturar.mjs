/**
 * Las capturas del recorrido completo de Garantías: todo el camino de un
 * reclamo, igual que su manual. Garantías no tiene cuenta propia: cada puesto
 * hace su parte con la suya, así que el recorrido entra con cuatro cuentas de
 * prueba del banco local: Ventas registra, Administración atiende, Calidad
 * cierra y Gerencia consulta.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-garantias/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara: la OT de garantía se arma aprobada directamente en la base
 * (abrirla en pantalla pide su PDF y el visto de Gerencia) y Administración la
 * enlaza al reclamo con su sesión.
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
const RECLAMA = 'La compuerta trasera no cierra bien y entra agua a la tolva cuando llueve.'
const TRAE = 'El chofer de la unidad'
const TERMINADA = 'Se cambió la bisagra de la compuerta y ya cierra bien.'
const CAUSA = 'La bisagra se soldó desalineada en la fabricación; se cambió y se alineó.'

const b = await conectar()
const [unidad] = await b.consulta(
  `select u.id::text, u.placa, u.cliente_id::text as cliente, o.sede_id::text as sede
     from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0004-2026'`,
)
if (!unidad?.placa) throw new Error('La OT 0004-2026 del banco no tiene unidad con placa: rehaz el banco con preparar.sh.')
const [{ n: ya }] = await b.consulta('select count(*)::int as n from public.garantia_reclamos where descripcion = $1', [RECLAMA])
if (ya > 0) throw new Error('Ese reclamo ya está en el banco (un reclamo no se borra): rehaz el banco con preparar.sh.')
const PLACA = unidad.placa

// ------------------------------------------------------------------ Ventas
let { pagina, ir, tomar, cambiarA } = await abrir({ video: import.meta.url, formato, cuenta: 'ventas' })
const foto = await fotoInventada(pagina, join(tmpdir(), 'garantia-foto-video.jpg'), 'Foto de ejemplo\nCompuerta trasera', '#6b5b4e')
const nav = () => pagina.locator('nav[aria-label="Menú principal"]')

await ir('/garantias')
const registrar = pagina.getByRole('button', { name: 'Registrar reclamo' })
await tomar('01-entrada', { menu: nav().getByRole('link', { name: /^Garantías/ }), registrar })
await registrar.click()
let v = pagina.locator('[role="dialog"]', { has: pagina.locator('form') }).last()
await v.waitFor()
await v.locator('#reclamo-unidad').click()
await pagina.getByPlaceholder('Placa, código interno o cliente…').fill(PLACA)
await pagina.getByRole('option', { name: new RegExp(PLACA) }).first().click()
const cliente = v.locator('[data-cliente-de-la-unidad]')
await cliente.waitFor()
await tomar('02-unidad', { unidad: v.locator('#reclamo-unidad'), cliente: cenido(cliente) })
await v.locator('#reclamo-descripcion').fill(RECLAMA)
await v.locator('#reclamo-trae').fill(TRAE)
await tomar('03-reclamo', { reclama: v.locator('#reclamo-descripcion'), trae: v.locator('#reclamo-trae') })
await v.locator('input[type="file"]:not([capture])').setInputFiles(foto)
await pagina.waitForFunction(() => !document.body.innerText.includes('subiendo…'), null, { timeout: 60000 })
const enviar = v.getByRole('button', { name: 'Registrar el reclamo' })
await enviar.waitFor()
const fotos = v.locator('input[type="file"]:not([capture])').locator('xpath=ancestor::*[.//img][1]')
await tomar('04-foto', { fotos, enviar })
await enviar.click()
const verde = pagina.locator('p[role="status"]', { hasText: /registrado/ }).first()
await verde.waitFor({ timeout: 30000 })
await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('05-registrado', { verde: cenido(verde) })
const [rg] = await b.consulta('select numero, id::text from public.garantia_reclamos where descripcion = $1 order by creado_en desc limit 1', [RECLAMA])
await ir('/garantias')
await tomar('06-lista', { fila: pagina.locator(`[data-reclamo="${rg.numero}"]`) })

// ------------------------------------------------------------------ Administración
;({ pagina, ir } = await cambiarA('administracion'))
await ir(`/garantias/${rg.id}`)
const abrirOt = pagina.locator('[data-abrir-ot]')
const noProcede = pagina.getByRole('button', { name: 'No procede' })
await tomar('07-administracion', { abrirOt, noProcede, estado: cenido(pagina.locator('main').getByText('Espera su OT').first()) }, { arriba: pagina.locator('main h1') })

// Fuera de cámara: la OT de garantía, aprobada, y enlazada por Administración.
const [otg] = await b.consulta(
  `insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
   values ('0006-2026', $1, $2, $3, 'GARANTIA', 'NORMAL', 'GARANTÍA: COMPUERTA TRASERA QUE NO CIERRA', 'APROBADA') returning id::text`,
  [unidad.cliente, unidad.id, unidad.sede],
)
await b.como('administracion', 'select public.garantias_enlazar_ot($1, $2)', [rg.id, otg.id])
await ir(`/garantias/${rg.id}`)
await tomar('08-con-ot', { ot: pagina.locator('main').locator(`a[href="/ordenes/${otg.id}"]`).first() })

// Cuando el taller termina: «Dar por terminada la garantía», en la OT.
await ir(`/ordenes/${otg.id}`)
const terminar = pagina.getByRole('button', { name: 'Dar por terminada la garantía' })
await tomar('09-terminar', { terminar })
await terminar.click()
v = pagina.locator('[role="dialog"]', { has: pagina.locator('#nota_garantia') })
await v.waitFor()
await v.locator('#nota_garantia').fill(TERMINADA)
const darla = v.getByRole('button', { name: 'Dar por terminada' })
await tomar('10-terminada', { nota: v.locator('#nota_garantia'), darla })
await darla.click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// ------------------------------------------------------------------ Calidad
;({ pagina, ir } = await cambiarA('calidad'))
await ir(`/garantias/${rg.id}`)
const anotar = pagina.getByRole('button', { name: 'Anotar la causa' })
await tomar('11-calidad', { anotar, estado: cenido(pagina.locator('main').getByText('Espera la causa').first()) }, { arriba: pagina.locator('main h1') })
await anotar.click()
v = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Anotar y cerrar' }) })
await v.waitFor()
const fabricacion = v.locator('label', { has: pagina.locator('input[name="causa"][value="FABRICACION"]') })
await fabricacion.click()
await v.locator(`#causa-detalle-${rg.id}`).fill(CAUSA)
await tomar('12-causa', { causa: fabricacion, detalle: v.locator(`#causa-detalle-${rg.id}`), enviar: v.getByRole('button', { name: 'Anotar y cerrar' }) })
await v.getByRole('button', { name: 'Anotar y cerrar' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.locator('main').getByText(CAUSA).first().waitFor({ timeout: 30000 })

// ------------------------------------------------------------------ Gerencia consulta
;({ pagina, ir } = await cambiarA('gerencia'))
await ir(`/garantias/${rg.id}`)
await tomar('13-cerrado', { causa: cenido(pagina.locator('main').getByText(CAUSA).first()), estado: cenido(pagina.locator('main').getByText('Cerrado', { exact: true }).first()) }, { arriba: pagina.locator('main h1') })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Reclamo de prueba: ${rg.numero}.`)
