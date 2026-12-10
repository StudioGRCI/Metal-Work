/**
 * Las capturas de «Cómo enviar el reporte diario de Acabados», con la cuenta de
 * prueba del supervisor de Acabados (`sup.acb.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-enviar-el-reporte-diario-de-acabados/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Desde el PR 351, Acabados no reporta por
 * planos: reporta por las actividades de su cronograma, las que arma en «Planos
 * y etapas» dentro del plazo de RR. HH. (migración 20261204700000).
 *
 * Fuera de cámara, el supervisor de Acabados arma con su sesión, como en
 * «Planos y etapas», dos actividades en la etapa «Arenado y pintura» del código
 * VPP_CM_N3_10_26/41 de la demostración: Arenado (sus dos primeros días) y
 * Pintado de acabado (del tercero al final). En cámara sube el reporte de hoy
 * sobre el Arenado, con su avance, su gente y lo del día siguiente. Los textos
 * son inventados; las personas son las de la demostración.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'VPP_CM_N3_10_26/41'
const ACTIVIDADES = { arenado: 'Arenado de la carrocería', pintado: 'Pintado de acabado' }
const ASUNTO = 'Arenado de la carrocería'
const DESCRIPCION = 'Se arenó el lado izquierdo y el techo. Falta el lado derecho.'
const AVANCE = '40'
const HORAS = '8'
const PERSONA = /PEDRO/
const PLAN = 'Terminar el arenado del lado derecho y aplicar el fondo.'

// Fuera de cámara: el cronograma de Acabados en el código, con la sesión del supervisor.
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
try {
  const { rows: ya } = await base.query(
    `select 1 from public.codigo_etapas e join public.areas a on a.id = e.area_id and a.codigo = 'ACB'
      where e.codigo_interno = $1 and e.padre_id is not null and e.quitada_en is null`,
    [CODIGO],
  )
  if (ya.length) throw new Error(`El cronograma de Acabados en ${CODIGO} ya tiene actividades: rehaz el banco con preparar.sh.`)
  await base.query('begin')
  const { rows: [u] } = await base.query(`select id::text from public.usuarios where correo = 'sup.acb.local@metalwork.test'`)
  if (!u) throw new Error('Falta la cuenta sup.acb.local@metalwork.test: corre antes preparar.sh.')
  await base.query(
    `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
            set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
    [u.id],
  )
  await base.query('set local role authenticated')
  const { rows: [etapa] } = await base.query(
    `select e.id::text, e.inicio_plan, e.fin_plan from public.codigo_etapas e join public.areas a on a.id = e.area_id and a.codigo = 'ACB'
      where e.codigo_interno = $1 and e.padre_id is null and e.quitada_en is null`,
    [CODIGO],
  )
  if (!etapa) throw new Error(`No está la etapa de Acabados en ${CODIGO}.`)
  await base.query(`select public.guardar_actividad_cronograma(null, $1::uuid, $2, $3::date, $3::date + 1, null)`, [etapa.id, ACTIVIDADES.arenado, etapa.inicio_plan])
  await base.query(`select public.guardar_actividad_cronograma(null, $1::uuid, $2, $3::date + 2, $4::date, null)`, [etapa.id, ACTIVIDADES.pintado, etapa.inicio_plan, etapa.fin_plan])
  await base.query('commit')
} catch (e) {
  await base.query('rollback').catch(() => {})
  throw e
} finally {
  await base.end()
}

const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'sup.acb' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Reporte diario: el botón «Nuevo reporte».
await ir('/reportes-diarios')
const nuevo = pagina.getByRole('link', { name: 'Nuevo reporte' })
await tomar('01-lista', { entrada: menu.getByRole('link', { name: 'Reporte diario' }), nuevo })
await nuevo.click()
await pagina.waitForURL(/reportes-diarios\/nuevo/)

// 2. El reporte: el día, el asunto y qué pasó.
await pagina.fill('#rd-asunto', ASUNTO)
await pagina.fill('#rd-descripcion', DESCRIPCION)
await pagina.locator('h1').first().click()
await tomar('02-cabecera', { dia: campo(pagina.locator('#rd-fecha')), asunto: campo(pagina.locator('#rd-asunto')), descripcion: campo(pagina.locator('#rd-descripcion')) }, { arriba: pagina.locator('#rd-fecha') })

// 3. El código: el sistema dice qué hay para reportar en Acabados.
const codigo = pagina.locator('#rd-codigo')
await codigo.fill(CODIGO)
await pagina.keyboard.press('Escape')
await codigo.blur()
const opciones = pagina.locator('[data-opciones]')
await pagina.waitForFunction((c) => (document.querySelector('[data-opciones]')?.textContent ?? '').includes(c), CODIGO, { timeout: 30000 })
await tomar('03-codigo', { codigo: campo(codigo), opciones: cenido(opciones) }, { arriba: codigo })

// 4. «Sobre qué»: las actividades de su cronograma, con sus días, no los planos.
const sobre = pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' })
await sobre.click()
const lista = pagina.getByRole('listbox').first()
const arenado = pagina.getByRole('option', { name: new RegExp(ACTIVIDADES.arenado) })
await arenado.waitFor()
await tomar('04-cronograma', { lista, arenado }, { arriba: sobre })

// 5. La actividad y en cuánto va.
await arenado.click()
const avance = pagina.locator('fieldset[data-trabajo="1"] input[type="number"]').first()
await avance.fill(AVANCE)
await pagina.locator('h1').first().click()
await tomar('05-actividad', { sobre: campo(sobre), avance: campo(avance) }, { arriba: sobre })

// 6. La gente de Acabados y sus horas.
const persona = pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' })
await persona.click()
await pagina.getByRole('option', { name: PERSONA }).first().click()
const horas = pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' })
await horas.fill(HORAS)
await tomar('06-gente', { persona, horas }, { arriba: persona })

// 7. Lo del día siguiente, y subir.
await pagina.fill('#rd-plan-siguiente', PLAN)
await pagina.locator('h1').first().click()
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await tomar('07-siguiente', { plan: campo(pagina.locator('#rd-plan-siguiente')), subir }, { arriba: pagina.locator('#rd-siguiente') })
await subir.click()
await pagina.waitForURL(/reportes-diarios\/[0-9a-f-]{36}/, { timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 8. El reporte: el trabajo dice la actividad y su etapa, con su avance.
const trabajo = pagina.locator('main').getByText(new RegExp(`${ACTIVIDADES.arenado} · `)).first()
await trabajo.waitFor({ timeout: 30000 })
await tomar('08-subido', { trabajo: cenido(trabajo) }, { arriba: pagina.getByText('Trabajos realizados', { exact: true }).first() })

await cerrar()
console.log(`Capturas de ${formato} listas. Acabados reportó ${ACTIVIDADES.arenado} en ${CODIGO}.`)
