/**
 * Recorre con clic real el cronograma sin esperar a Recursos Humanos (entrega 5B
 * del plan de áreas conectadas, reglas 9 y 10), con la cuenta de cada puesto y
 * nunca ADMIN:
 *
 *   1. El supervisor de Maestranza, en el monitor, abre un código donde su área
 *      tiene planos pero ninguna etapa: la tarjeta dice qué falta y de quién, y
 *      arma ahí la etapa de su área. Tres toques dan una etapa, por confirmar, y
 *      a Recursos Humanos le queda el pendiente.
 *   2. Debajo agrega una actividad que no cabe en el plazo: el calendario ya no
 *      la limita, junto al botón se dice qué pasa, y se guarda marcada.
 *   3. Desde el encabezado arma la de otro código que todavía no sale en su
 *      lista: un código mal escrito lo dice la base; el bueno entra.
 *   4. En el teléfono (390) la tarjeta se lee entera y nada se sale de costado.
 *   5. Recursos Humanos, en «Entre áreas», tiene los dos pendientes con su
 *      enlace al código; en Tiempos de entrega ve la etapa por confirmar y con el
 *      plazo por decidir. Dice «No ampliar» con su motivo, y «Confirmar».
 *   6. Gerencia consulta la misma pantalla, sin esos botones.
 *   7. El supervisor ve la etapa confirmada, ya sin el lápiz.
 *
 * Trabaja sobre REP_CM_N3_10_26/42 (aparta mientras dura la etapa de Maestranza
 * que trae la demostración y la devuelve al final) y VSC_SR_O4_11_26/45.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CLAVE = process.env.BANCO_CLAVE
const CUENTAS = {
  mtz: process.env.SUPERVISOR_MTZ ?? 'sup.mtz.local@metalwork.test',
  rrhh: process.env.RRHH ?? 'rrhh.local@metalwork.test',
  gerencia: process.env.GERENCIA ?? 'gerencia.local@metalwork.test',
}
const CODIGO = 'REP_CM_N3_10_26/42'
const OTRO = 'VSC_SR_O4_11_26/45'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE: la clave de las cuentas del banco local.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport) {
  const contexto = await navegador.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, timezoneId: 'America/Lima' })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  pagina.on('pageerror', (e) => errores.push(String(e).slice(0, 300)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const MTZ = (await consulta(`select id from areas where codigo = 'MTZ'`))[0].id
const yo = async (correo) => (await consulta(`select id from usuarios where correo = $1`, [correo]))[0].id

// ------------------------------------------------ Lo de la vuelta anterior, y los dos códigos sin etapa de Maestranza
// Solo lo que arma esta prueba, por su nombre: las etapas que dejó otra vuelta
// se quitan (no se borran) con sus actividades, y el disparador cierra sus
// pendientes. Lo que dejó otra prueba en los mismos códigos no se toca: la etapa
// de Maestranza que haya (la de la demostración, o la que dejó
// probar-rrhh-reparte-etapas) se aparta sin disparadores y vuelve al final.
const NOMBRES = ['Habilitado por confirmar', 'Habilitado del otro código']
await consulta(
  `update codigo_etapas set quitada_en = now(), quitada_por = $3
    where codigo_interno = any($1) and area_id = $2 and quitada_en is null and creado_por = $3
      and (nombre = any($4) or padre_id in (select id from codigo_etapas where nombre = any($4) and codigo_interno = any($1)))`,
  [[CODIGO, OTRO], MTZ, await yo(CUENTAS.mtz), NOMBRES],
)
const apartadas = (
  await consulta(
    `select id from codigo_etapas where codigo_interno = any($1) and area_id = $2 and padre_id is null and quitada_en is null`,
    [[CODIGO, OTRO], MTZ],
  )
).map((f) => f.id)
// Lo que había antes de esta vuelta en los dos códigos: al final se quita solo lo nuevo.
const antes = (await consulta(`select id from codigo_etapas where codigo_interno = any($1)`, [[CODIGO, OTRO]])).map((f) => f.id)
async function sinDisparadores(sql, valores) {
  await consulta('begin')
  await consulta(`set local session_replication_role = replica`)
  await consulta(sql, valores)
  await consulta('commit')
}
if (apartadas.length > 0) await sinDisparadores(`update codigo_etapas set quitada_en = now(), quitada_por = creado_por where id = any($1)`, [apartadas])

const reglas = await consulta(
  `select codigo, modo from reglas_entre_areas where codigo in ('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD') order by codigo`,
)
comprobar(reglas.length === 2 && reglas.every((r) => r.modo === 'AVISA'), `las reglas 9 y 10 están en «Avisa» (${reglas.map((r) => `${r.codigo} ${r.modo}`).join(', ')})`)
const dia = async (n) => (await consulta(`select ((now() at time zone 'America/Lima')::date + $1::int)::text as d`, [n]))[0].d
const [inicio, fin, finFuera] = [await dia(2), await dia(12), await dia(16)]
// La del otro código va lejos: al ampliarla no se corre ninguna etapa de otra área (no se tocan datos ajenos).
const [lejosInicio, lejosFin] = [await dia(300), await dia(310)]
const etapasDe = (codigo) =>
  consulta(
    `select e.id, e.nombre, e.por_confirmar, e.confirmada_por, e.plazo_no_ampliado_motivo, e.de_area
       from codigo_etapas e where e.codigo_interno = $1 and e.area_id = $2 and e.padre_id is null and e.quitada_en is null`,
    [codigo, MTZ],
  )
const pendientes = (regla, etapa, estado) =>
  consulta(`select count(*)::int as n from pendientes_entre_areas where regla_codigo = $1 and documento_id = $2 and estado = $3`, [regla, etapa, estado]).then(
    (f) => f[0].n,
  )
const avisosDe = (correo, titulo) =>
  consulta(`select count(*)::int as n from notificaciones n join usuarios u on u.id = n.usuario_id where u.correo = $1 and n.titulo like $2`, [correo, titulo]).then(
    (f) => f[0].n,
  )

let etapa = null
try {
  // ------------------------------------------------ 1. El supervisor arma la etapa en la tarjeta del código
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, MONITOR)
    // Con sus planos ya recibidos y sin etapa, el código está en «Terminados».
    await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: CODIGO, ver: 'terminados' })}`, { waitUntil: 'networkidle' })
    const tarjeta = pagina.locator(`li[data-codigo="${CODIGO}"]`)
    const bloque = tarjeta.locator(`[data-armar-etapa="${CODIGO}"]`)
    comprobar((await bloque.count()) === 1, 'la tarjeta del código sin etapa de su área ofrece armarla')
    const dice = limpio(await bloque.textContent())
    comprobar(/Recursos Humanos todavía no le dio a Maestranza una etapa/.test(dice) && /queda\s+por confirmar/.test(dice), `dice qué falta, de quién, y que queda por confirmar («${dice.slice(0, 120)}…»)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-supervisor-1440-antes.png'), fullPage: true })
    await bloque.getByRole('button', { name: 'Armar la etapa de mi área' }).click()
    const ventana = pagina.getByRole('dialog', { name: 'Armar la etapa de mi área' })
    await ventana.waitFor({ timeout: 10000 })
    comprobar((await ventana.getByLabel('Código interno').count()) === 0, 'en la tarjeta no pide el código: ya va puesto')
    await ventana.getByLabel('Etapa').fill('Habilitado por confirmar')
    await ventana.getByLabel('Empieza').fill(inicio)
    await ventana.getByLabel('Tu área termina').fill(fin)
    comprobar(/Queda por confirmar/.test(limpio(await ventana.textContent())), 'junto al botón dice que queda por confirmar y quién la confirma')
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-supervisor-1440-ventana.png') })
    const boton = ventana.getByRole('button', { name: 'Armar la etapa' })
    await boton.click()
    await boton.click({ timeout: 400 }).catch(() => {})
    await boton.click({ timeout: 400 }).catch(() => {})
    // Ya no está «Terminado»: la pantalla lleva al código en «Por hacer», con su etapa.
    await pagina.waitForURL((u) => !u.search.includes('terminados'), { timeout: 20000 }).catch(() => {})
    comprobar(!pagina.url().includes('terminados'), `lleva al código en «Por hacer» (${pagina.url().replace(BASE, '')})`)
    const armada = pagina.getByRole('status').filter({ hasText: 'Etapa armada en' })
    await armada.first().waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await armada.count()) === 1, 'y dice arriba que la etapa quedó armada, por confirmar')
    comprobar(
      await pagina.evaluate(() => document.activeElement?.textContent?.includes('Etapa armada en') ?? false),
      'con el cursor en ese aviso',
    )
    const filas = await etapasDe(CODIGO)
    comprobar(filas.length === 1 && filas[0].por_confirmar && filas[0].de_area, `tres toques dan una etapa, por confirmar (${filas.length})`)
    etapa = filas[0]
    comprobar((await pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', etapa.id, 'ABIERTO')) === 1, 'a Recursos Humanos le queda el pendiente de confirmarla')
    comprobar((await avisosDe(CUENTAS.rrhh, '%siguió sin tu paso')) > 0, 'y le llega el aviso')
    const fila = tarjeta.locator('[data-etapa="Habilitado por confirmar"]')
    await fila.waitFor({ timeout: 10000 }).catch(() => {})
    comprobar((await fila.locator('[data-por-confirmar]').count()) === 1, 'la etapa sale con «Por confirmar por RR. HH.»')
    comprobar((await bloque.getByRole('button', { name: 'Armar la etapa de mi área' }).count()) === 0, 'y ya no ofrece armar otra')

    // ---------------------------------------------- 2. Una actividad fuera del plazo
    await fila.getByRole('button', { name: 'Actividad' }).click()
    const act = pagina.getByRole('dialog', { name: /^Actividad de/ })
    await act.waitFor({ timeout: 10000 })
    comprobar((await act.getByLabel('Termina').getAttribute('max')) === null, 'el calendario ya no limita la actividad al plazo')
    await act.getByLabel('Actividad').fill('Corte que se pasa')
    await act.getByLabel('Empieza').fill(inicio)
    await act.getByLabel('Termina').fill(finFuera)
    const nota = act.locator('[data-sale-del-plazo]')
    comprobar((await nota.count()) === 1 && /Recursos Humanos/.test(limpio(await nota.textContent())), 'junto al botón dice que sale del plazo y quién decide')
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-actividad-fuera-1440.png') })
    await act.getByRole('button', { name: 'Agregar actividad' }).click()
    await act.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const subetapa = tarjeta.locator('[data-subetapa][data-etapa="Corte que se pasa"]')
    await subetapa.waitFor({ timeout: 20000 }).catch(() => {})
    comprobar((await subetapa.count()) === 1, 'la actividad se guarda')
    comprobar((await pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', etapa.id, 'ABIERTO')) === 1, 'y a Recursos Humanos le queda decidir el plazo')
    comprobar((await subetapa.getByText('Fuera del plazo del área').count()) === 1, 'la actividad sale marcada «Fuera del plazo del área»')
    comprobar((await fila.locator('[data-plazo-pendiente]').count()) === 1, 'la etapa dice que Recursos Humanos decide si amplía')
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-supervisor-1440.png'), fullPage: true })

    // ---------------------------------------------- 3. Desde el encabezado, otro código
    await pagina.goto(`${BASE}/planos`, { waitUntil: 'networkidle' })
    await pagina.getByRole('button', { name: 'Armar la etapa de mi área' }).first().click()
    const otra = pagina.getByRole('dialog', { name: 'Armar la etapa de mi área' })
    await otra.waitFor({ timeout: 10000 })
    comprobar((await otra.locator('datalist option').count()) > 0, 'el campo del código ofrece los códigos con OT')
    await otra.getByLabel('Código interno').fill('NO_EXISTE_1_26/99')
    await otra.getByLabel('Etapa').fill('Habilitado del otro código')
    await otra.getByLabel('Empieza').fill(lejosInicio)
    await otra.getByLabel('Tu área termina').fill(lejosFin)
    await otra.getByRole('button', { name: 'Armar la etapa' }).click()
    await otra.getByText('Ninguna unidad tiene el código', { exact: false }).waitFor({ timeout: 20000 }).catch(() => {})
    comprobar((await otra.getByText('Ninguna unidad tiene el código', { exact: false }).count()) === 1, 'un código mal escrito lo dice la base, en la ventana')
    await otra.getByLabel('Código interno').fill(OTRO)
    await otra.getByRole('button', { name: 'Armar la etapa' }).click()
    await otra.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const deOtro = await etapasDe(OTRO)
    comprobar(deOtro.length === 1 && deOtro[0].por_confirmar, 'el bueno entra, por confirmar')
    await pagina.waitForURL((u) => u.searchParams.get('armada') === OTRO, { timeout: 20000 }).catch(() => {})
    comprobar((await pagina.getByRole('status').filter({ hasText: 'Etapa armada en' }).count()) === 1, 'lleva al código y dice que quedó armada')
    // El aviso es de ese código: con otra búsqueda no se repite.
    await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: CODIGO, armada: OTRO })}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.getByRole('status').filter({ hasText: 'Etapa armada en' }).count()) === 0, 'con otro código buscado, no dice «Etapa armada»')
    await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: OTRO })}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator(`li[data-codigo="${OTRO}"] [data-por-confirmar]`).count()) === 1, 'y ese código ya sale en su lista, con su etapa por confirmar')
    comprobar(errores.length === 0, `sin errores en la consola del supervisor (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------ 4. En el teléfono
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, CELULAR)
    await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: CODIGO })}`, { waitUntil: 'networkidle' })
    comprobar((await desborda(pagina)) <= 0, 'a 390 nada se sale de costado')
    const fila = pagina.locator('[data-etapa="Habilitado por confirmar"]').first()
    comprobar((await fila.locator('[data-por-confirmar]').count()) === 1, 'a 390 se ve «Por confirmar por RR. HH.»')
    await fila.scrollIntoViewIfNeeded()
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-supervisor-390.png'), fullPage: true })
    comprobar(errores.length === 0, `sin errores en la consola a 390 (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------ 5. Recursos Humanos
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, MONITOR)
    await pagina.goto(`${BASE}/entre-areas`, { waitUntil: 'networkidle' })
    const enlace = pagina.locator(`a[href*="/rrhh/tiempos-de-entrega/codigo?codigo="][href*="#etapa-${etapa.id}"]`)
    comprobar((await enlace.count()) >= 1, `«Entre áreas» lleva a la etapa en su código (${await enlace.count()} enlaces)`)
    const ruta = `${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}#etapa-${etapa.id}`
    await pagina.goto(ruta, { waitUntil: 'networkidle' })
    const fila = pagina.locator(`#etapa-${etapa.id}`)
    comprobar((await fila.count()) === 1, 'el ancla lleva a la fila de la etapa')
    comprobar((await fila.locator('[data-por-confirmar]').count()) === 1 && (await fila.locator('[data-plazo-pendiente]').count()) === 1, 'la fila dice «Por confirmar» y «Decide si amplías el plazo»')
    comprobar(/La armó Supervisor/.test(limpio(await fila.locator('[data-armada-por]').textContent().catch(() => ''))), 'y quién la armó')
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-rrhh-1440.png'), fullPage: true })

    // No ampliar, con su motivo.
    await fila.getByRole('button', { name: /No ampliar el plazo de/ }).click()
    const ventana = pagina.getByRole('dialog', { name: /No ampliar el plazo de/ })
    await ventana.waitFor({ timeout: 10000 })
    await ventana.getByLabel('Motivo').fill('Corto')
    await ventana.getByLabel('Motivo').fill('La entrega no se mueve: reparte el corte en tu plazo')
    await ventana.getByRole('button', { name: 'No ampliar el plazo' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const [despues] = await etapasDe(CODIGO)
    comprobar(/reparte el corte/.test(despues?.plazo_no_ampliado_motivo ?? ''), 'queda anotado el motivo')
    comprobar((await pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', etapa.id, 'CERRADO')) >= 1, 'y se cierra lo pendiente del plazo')
    comprobar((await avisosDe(CUENTAS.mtz, 'Plazo sin ampliar:%')) > 0, 'al supervisor le llega el aviso con el motivo')
    await fila.locator('[data-plazo-no-ampliado]').waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await fila.locator('[data-plazo-no-ampliado]').count()) === 1, 'la fila dice que no se amplió, con su motivo')
    comprobar(/Plazo sin ampliar/.test(limpio(await pagina.locator('[data-lo-que-paso]').textContent())), 'la línea de las etapas dice lo que pasó')

    // Confirmar.
    const confirmar = fila.getByRole('button', { name: /Confirmar «Habilitado por confirmar»/ })
    await confirmar.click()
    await confirmar.click({ timeout: 400 }).catch(() => {})
    await fila.locator('[data-confirmada]').waitFor({ timeout: 20000 }).catch(() => {})
    const [confirmada] = await etapasDe(CODIGO)
    comprobar(confirmada && !confirmada.por_confirmar && confirmada.confirmada_por === (await yo(CUENTAS.rrhh)) && !confirmada.de_area, 'la etapa queda confirmada por Recursos Humanos, como etapa suya')
    comprobar((await pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', etapa.id, 'CERRADO')) === 1, 'se cierra su pendiente')
    comprobar((await avisosDe(CUENTAS.mtz, 'Etapa confirmada:%')) > 0, 'al supervisor le llega «Etapa confirmada»')
    comprobar((await fila.getByRole('button', { name: /Confirmar «/ }).count()) === 0, 'ya no ofrece «Confirmar»')
    comprobar(errores.length === 0, `sin errores en la consola de Recursos Humanos (${errores.join(' | ')})`)
    await contexto.close()
  }
  {
    // Ampliar el plazo de una etapa por confirmar no la confirma (auditoría de la 5B).
    const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, MONITOR)
    const [otraEtapa] = await etapasDe(OTRO)
    const despuesDeElla = await consulta(
      `select count(*)::int as n from codigo_etapas where codigo_interno = $1 and padre_id is null and quitada_en is null and id <> $2 and coalesce(inicio_plan, fin_plan) >= $3`,
      [OTRO, otraEtapa.id, lejosFin],
    )
    comprobar(despuesDeElla[0].n === 0, 'ninguna otra etapa del código va después: ampliar no corre nada ajeno')
    await pagina.goto(`${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: OTRO })}`, { waitUntil: 'networkidle' })
    const fila = pagina.locator(`#etapa-${otraEtapa.id}`)
    await fila.getByRole('button', { name: 'Ampliar plazo de «Habilitado del otro código»' }).click()
    const ventana = pagina.getByRole('dialog', { name: /Ampliar el plazo de/ })
    await ventana.waitFor({ timeout: 10000 })
    await ventana.locator('input[name="dias"]').fill('2')
    await ventana.locator('input[name="motivo"]').fill('Llegó tarde la plancha')
    await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
    const ampliar = ventana.getByRole('button', { name: /^Ampliar/ })
    await ampliar.waitFor({ timeout: 15000 })
    // Va lejos (días +300), después de la entrega de la OT: la vista previa lo dice antes de confirmar.
    const porConfirmarEnLaPrevia = limpio(await ventana.locator('[data-amplia-por-confirmar]').textContent().catch(() => ''))
    comprobar(
      /sigue por confirmar: su fecha no cuenta en el término/.test(porConfirmarEnLaPrevia) && /Si la confirmas, el código termina el .* pasa .*la entrega/.test(porConfirmarEnLaPrevia),
      `la vista previa dice que sigue por confirmar y que, al confirmarla, pasa la entrega («${porConfirmarEnLaPrevia}»)`,
    )
    await ampliar.click()
    await ventana.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
    const [ampliada] = await etapasDe(OTRO)
    comprobar(
      ampliada && ampliada.por_confirmar && ampliada.de_area && ampliada.confirmada_por === null,
      `ampliar su plazo no la confirma: sigue del área y por confirmar (${JSON.stringify(ampliada && { por_confirmar: ampliada.por_confirmar, de_area: ampliada.de_area })})`,
    )
    comprobar((await pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', otraEtapa.id, 'ABIERTO')) === 1, 'su pendiente sigue abierto')
    await pagina.goto(`${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: OTRO })}`, { waitUntil: 'networkidle' })
    comprobar((await fila.getByRole('button', { name: /Confirmar «/ }).count()) === 1, 'y sigue ofreciendo «Confirmar»')
    comprobar((await fila.getByRole('button', { name: /Subir|Bajar/ }).count()) === 0, 'sin flechas: se ordena al confirmarla')
    comprobar(
      /Si la confirmas, el código termina el .* y pasa la entrega al cliente/.test(limpio(await fila.locator('[data-confirmar-pasa-la-entrega]').textContent().catch(() => ''))),
      'junto a «Confirmar» dice que confirmarla pasa la entrega y a quién le llega el aviso',
    )
    comprobar(
      ((await fila.getByRole('button', { name: /Confirmar «/ }).getAttribute('aria-describedby')) ?? '') ===
        ((await fila.locator('[data-confirmar-pasa-la-entrega]').getAttribute('id')) ?? 'sin id'),
      'y el botón «Confirmar» lo anuncia (aria-describedby)',
    )
    comprobar(errores.length === 0, `sin errores en la consola al ampliar (${errores.join(' | ')})`)
    await contexto.close()
  }
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, CELULAR)
    await pagina.goto(`${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: OTRO })}`, { waitUntil: 'networkidle' })
    comprobar((await desborda(pagina)) <= 0, 'Tiempos de entrega a 390: nada se sale de costado')
    comprobar((await pagina.locator('[data-por-confirmar]').count()) === 1, 'a 390 la etapa del otro código sale por confirmar, con su botón')
    await pagina.screenshot({ path: join(CAPTURAS, 'etapa-pc-rrhh-390.png'), fullPage: true })
    comprobar(errores.length === 0, `sin errores en la consola a 390 (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------ 6. Gerencia consulta
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.gerencia, MONITOR)
    await pagina.goto(`${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: OTRO })}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-por-confirmar]').count()) === 1, 'Gerencia ve que la etapa está por confirmar')
    comprobar((await pagina.getByRole('button', { name: /Confirmar «|No ampliar/ }).count()) === 0, 'sin «Confirmar» ni «No ampliar»: consulta')
    comprobar(errores.length === 0, `sin errores en la consola de Gerencia (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------ 6b. Diseño la ve por confirmar en su pantalla de consulta
  {
    const { pagina, contexto, errores } = await entrar(process.env.DISENO ?? 'diseno.local@metalwork.test', MONITOR)
    await pagina.goto(`${BASE}/diseno/codigo?${new URLSearchParams({ codigo: OTRO, vista: 'etapas' })}`, { waitUntil: 'networkidle' })
    comprobar((await pagina.locator('[data-por-confirmar]').count()) === 1, 'Diseño ve que la etapa del otro código está por confirmar')
    comprobar(errores.length === 0, `sin errores en la consola de Diseño (${errores.join(' | ')})`)
    await contexto.close()
  }

  // ------------------------------------------------ 7. El supervisor la ve confirmada
  {
    const { pagina, contexto, errores } = await entrar(CUENTAS.mtz, MONITOR)
    await pagina.goto(`${BASE}/planos?${new URLSearchParams({ q: CODIGO })}`, { waitUntil: 'networkidle' })
    const fila = pagina.locator('[data-etapa="Habilitado por confirmar"]:not([data-subetapa])').first()
    comprobar((await fila.locator('[data-confirmada]').count()) === 1, 'dice que Recursos Humanos la confirmó')
    comprobar((await fila.getByRole('button', { name: /Corregir Habilitado/ }).count()) === 0, 'y ya no la corrige: ahora es de Recursos Humanos')
    comprobar((await fila.locator('[data-plazo-no-ampliado]').count()) === 1, 'y lee el motivo de no ampliar el plazo')
    comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
    await contexto.close()
  }
} finally {
  // Lo de esta vuelta se quita (solo lo nuevo), y vuelven las etapas apartadas.
  await consulta(
    `update codigo_etapas set quitada_en = now(), quitada_por = $3
      where codigo_interno = any($1) and area_id = $2 and quitada_en is null and creado_por = $3 and not (id = any($4))`,
    [[CODIGO, OTRO], MTZ, await yo(CUENTAS.mtz), antes],
  )
  if (apartadas.length > 0) await sinDisparadores(`update codigo_etapas set quitada_en = null, quitada_por = null where id = any($1)`, [apartadas])
  await navegador.close()
  await base.end()
}

console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}`)
process.exit(fallas.length === 0 ? 0 : 1)
