/**
 * Clic real: cada área arma su cronograma de actividades dentro del plazo que
 * Recursos Humanos le dio, conectado o no a los planos de Diseño (migración
 * 20261204200000), con la cuenta de cada puesto (nunca ADMIN):
 *
 *   1. El supervisor de Producción abre «Actividad» debajo de Ensamblaje: la
 *      ventana dice el plazo del área y ofrece los planos de Producción del
 *      código. Agrega una actividad con un plano (tres toques dejan una) y otra
 *      sin plano.
 *   2. Una actividad que se sale del plazo la rechaza la base, y lo dice.
 *   3. El cronograma sale debajo de la etapa: una barra por actividad y los días
 *      sin actividad; la actividad dice su plano. Corrige una actividad.
 *   4. En el teléfono (390) el cronograma va día por día y nada se sale de costado.
 *   5. Diseño lo consulta con el plano; Recursos Humanos, con cuántos planos.
 *   6. Maestranza no ve la etapa de Producción.
 *
 * Trabaja sobre FUL_CM_N3_10_26/43 de la demostración (Ensamblaje, del 09/12 al
 * 28/12): al empezar quita las actividades que dejó la vuelta anterior.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const BASE_DE_DATOS = process.env.BANCO_BASE ?? 'mw_demo'
const CODIGO = 'FUL_CM_N3_10_26/43'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
function sql(texto) {
  return execFileSync(
    'psql',
    ['-h', process.env.PGHOST ?? '/tmp', '-p', process.env.PGPORT ?? '5433', '-U', process.env.PGUSER ?? 'postgres', '-d', BASE_DE_DATOS, '-AtqX', '-v', 'ON_ERROR_STOP=1', '-c', texto],
    { encoding: 'utf8' },
  ).trim()
}

// Lo que dejó la vuelta anterior: las actividades se quitan (no se borran) y sus planos se sueltan.
sql(`
update public.codigo_etapa_planos set soltado_en = now()
 where soltado_en is null and etapa_id in (select id from public.codigo_etapas where codigo_interno = '${CODIGO}' and padre_id is not null);
update public.codigo_etapas set quitada_en = now(), quitada_por = (select id from public.usuarios where correo = 'sup.prd.local@metalwork.test')
 where codigo_interno = '${CODIGO}' and quitada_en is null and padre_id is not null;`)
const ensamblaje = JSON.parse(
  sql(`select json_build_object('id', e.id, 'inicio', e.inicio_plan, 'fin', e.fin_plan,
         'planos', (select count(*) from public.codigo_planos p where p.codigo_interno = e.codigo_interno and p.area_id = e.area_id and p.anulado_en is null))
         from public.codigo_etapas e join public.areas a on a.id = e.area_id
        where e.codigo_interno = '${CODIGO}' and a.codigo = 'PRD' and e.padre_id is null and e.quitada_en is null`),
)
const dia = (n) => sql(`select ('${ensamblaje.inicio}'::date + ${n})::text`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(correo, ancho = 1440, alto = 900) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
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
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const PLANOS = `${BASE}/planos?${new URLSearchParams({ q: CODIGO })}`
const actividades = () =>
  JSON.parse(
    sql(`select coalesce(json_agg(json_build_object('nombre', s.nombre, 'inicio', s.inicio_plan, 'fin', s.fin_plan,
           'planos', (select count(*) from public.codigo_etapa_planos x where x.etapa_id = s.id and x.soltado_en is null)) order by s.orden), '[]')
           from public.codigo_etapas s where s.padre_id = '${ensamblaje.id}' and s.quitada_en is null`),
  )

// ------------------------------------------------------------------ 1 a 3. El supervisor de Producción
{
  const { pagina, contexto, errores } = await entrar('sup.prd.local@metalwork.test')
  await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
  const etapa = pagina.locator('[data-etapa="Ensamblaje"]').first()
  comprobar((await etapa.count()) === 1, 'el supervisor de Producción ve Ensamblaje en Planos y etapas')
  comprobar((await pagina.locator('[data-cronograma="Ensamblaje"]').count()) === 1, 'sin actividades, el cronograma ya está con su plazo y dice qué hacer')
  comprobar(/Agrega la primera actividad con «Actividad»/.test(await pagina.locator('[data-cronograma="Ensamblaje"]').innerText()), 'el vacío dice cómo empezar')

  await etapa.getByRole('button', { name: 'Actividad' }).click()
  const ventana = pagina.getByRole('dialog')
  const plazo = await ventana.locator('[data-plazo-del-area]').innerText()
  comprobar(plazo.includes('Plazo de tu área'), `la ventana dice el plazo del área («${plazo}»)`)
  const ofrecidos = Number(await ventana.locator('[data-planos-para-elegir]').getAttribute('data-planos-para-elegir'))
  comprobar(ofrecidos === Number(ensamblaje.planos) && ofrecidos > 0, `ofrece los ${ensamblaje.planos} planos vigentes de Producción del código (${ofrecidos})`)
  await pagina.screenshot({ path: `${CAPTURAS}/cronograma-actividad-nueva-1440.png` })
  await ventana.getByLabel('Actividad').fill('Armado del chasis')
  await ventana.getByLabel('Empieza').fill(dia(0))
  await ventana.getByLabel('Termina').fill(dia(3))
  await ventana.locator('input[name="planos"]').first().check()
  const boton = ventana.getByRole('button', { name: 'Agregar actividad' })
  await boton.click()
  await boton.click({ force: true, timeout: 2000 }).catch(() => {})
  await boton.click({ force: true, timeout: 2000 }).catch(() => {})
  await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
  await pagina.locator('[data-subetapa][data-etapa="Armado del chasis"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  let lista = actividades()
  comprobar(lista.length === 1 && lista[0].nombre === 'Armado del chasis' && lista[0].planos === 1, `tres toques dejan una actividad, con su plano (${JSON.stringify(lista)})`)

  // Otra, sin plano.
  await etapa.getByRole('button', { name: 'Actividad' }).click()
  await ventana.getByLabel('Actividad').fill('Forrado de paredes')
  await ventana.getByLabel('Empieza').fill(dia(5))
  await ventana.getByLabel('Termina').fill(dia(6))
  await ventana.getByRole('button', { name: 'Agregar actividad' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
  await pagina.locator('[data-subetapa][data-etapa="Forrado de paredes"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  lista = actividades()
  comprobar(lista.length === 2 && lista[1].planos === 0, 'la segunda entra sin plano: es opcional')

  // 2. Fuera del plazo. Con la regla 10 en «Frena» (como antes de la entrega 5B), el calendario
  //    no deja elegir el día y, si llega igual, la base la rechaza y lo dice.
  const REGLA_PLAZO = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD'
  const modoAntes = sql(`select modo from public.reglas_entre_areas where codigo = '${REGLA_PLAZO}'`)
  const ponerModo = (modo) =>
    sql(`select public.cambiar_regla_entre_areas('${REGLA_PLAZO}', '${modo}', null, 'Prueba del banco: probar-cronograma-del-area')`)
  if (modoAntes !== 'FRENA') ponerModo('FRENA')
  await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
  await etapa.getByRole('button', { name: 'Actividad' }).click()
  comprobar(
    (await ventana.getByLabel('Termina').getAttribute('max')) === ensamblaje.fin,
    'con la regla en «Frena», el campo de fecha no deja elegir un día después de la fecha comprometida',
  )
  await ventana.getByLabel('Actividad').fill('Se pasa del plazo')
  await ventana.getByLabel('Empieza').fill(dia(0))
  await ventana.evaluate((v) => v.querySelectorAll('input[type="date"]').forEach((i) => (i.removeAttribute('max'), i.removeAttribute('min'))))
  await ventana.getByLabel('Termina').fill(sql(`select ('${ensamblaje.fin}'::date + 3)::text`))
  await ventana.getByRole('button', { name: 'Agregar actividad' }).click()
  await ventana.getByText('fuera del plazo', { exact: false }).first().waitFor({ timeout: 30000 }).catch(() => {})
  const aviso = await ventana.innerText()
  comprobar(/queda fuera del plazo de «Ensamblaje»/.test(aviso) && /Recursos Humanos/.test(aviso), 'la base la rechaza y la ventana dice entre qué fechas va y a quién pedir más plazo')
  comprobar(actividades().length === 2, 'y no entra')
  await pagina.screenshot({ path: `${CAPTURAS}/cronograma-fuera-del-plazo-1440.png` })
  await ventana.getByRole('button', { name: /Cancelar|Cerrar/ }).first().click()

  //    Con la regla en «Avisa» (la 5B), entra marcada y Recursos Humanos decide si amplía.
  ponerModo('AVISA')
  try {
    await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
    await etapa.getByRole('button', { name: 'Actividad' }).click()
    comprobar((await ventana.getByLabel('Termina').getAttribute('max')) === null, 'con la regla en «Avisa», el calendario deja elegir pasado el plazo')
    await ventana.getByLabel('Actividad').fill('Se pasa del plazo')
    await ventana.getByLabel('Empieza').fill(dia(0))
    await ventana.getByLabel('Termina').fill(sql(`select ('${ensamblaje.fin}'::date + 3)::text`))
    const sale = await ventana.locator('[data-sale-del-plazo]').innerText().catch(() => '')
    comprobar(/Sale del plazo de tu área/.test(sale) && /Recursos Humanos/.test(sale), `junto al botón dice que sale del plazo y quién decide («${sale}»)`)
    await ventana.getByRole('button', { name: 'Agregar actividad' }).click()
    await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
    await pagina.locator('[data-subetapa][data-etapa="Se pasa del plazo"]').first().waitFor({ timeout: 30000 }).catch(() => {})
    comprobar(actividades().length === 3, 'y entra')
    const pendiente = sql(`select count(*) from public.pendientes_entre_areas
       where regla_codigo = '${REGLA_PLAZO}' and documento_id = '${ensamblaje.id}' and estado = 'ABIERTO'`)
    comprobar(pendiente === '1', `queda un pendiente abierto para Recursos Humanos (${pendiente})`)
    const fuera = await pagina.locator('[data-cronograma="Ensamblaje"]').locator('xpath=..').locator('[data-fuera-del-plazo]').innerText().catch(() => '')
    comprobar(/Recursos Humanos ya tiene el aviso y decide si lo amplía/.test(fuera), `el cronograma dice que RR. HH. ya tiene el aviso («${fuera}»)`)
    await pagina.locator(`[data-codigo="${CODIGO}"]`).screenshot({ path: `${CAPTURAS}/cronograma-fuera-del-plazo-avisa-1440.png` })
  } finally {
    // Se quita para que lo que sigue cuente dos actividades, y se cierra su pendiente.
    sql(`set session_replication_role = replica;
         update public.codigo_etapas set quitada_en = now(), quitada_por = creado_por
          where padre_id = '${ensamblaje.id}' and nombre = 'Se pasa del plazo' and quitada_en is null;
         set session_replication_role = origin;
         select public.entre_areas_cerrar('${REGLA_PLAZO}', 'ETAPA', '${ensamblaje.id}')`)
    if (modoAntes !== 'AVISA') ponerModo(modoAntes)
  }

  // 3. El cronograma.
  await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
  const crono = pagina.locator('[data-cronograma="Ensamblaje"]')
  comprobar((await crono.locator('[data-actividad]').count()) === 2, 'el cronograma pinta una barra por actividad')
  const libres = Number(await crono.locator('[data-dias-libres]').getAttribute('data-dias-libres'))
  const diasPlazo = Number(sql(`select count(*) from public.dias_de_taller_de_los_tramos(array['${ensamblaje.inicio}'::date], array['${ensamblaje.fin}'::date])`))
  const ocupados = Number(sql(`select count(*) from public.dias_de_taller_de_los_tramos(array['${ensamblaje.inicio}'::date], array['${ensamblaje.fin}'::date]) d
     where exists (select 1 from public.codigo_etapas s where s.padre_id = '${ensamblaje.id}' and s.quitada_en is null and d.dia between s.inicio_plan and s.fin_plan)`))
  comprobar(libres === diasPlazo - ocupados, `dice los días de taller sin actividad, como la base (${libres} de ${diasPlazo})`)
  const fila = await pagina.locator('[data-subetapa][data-etapa="Armado del chasis"]').innerText()
  comprobar(/Plano: \S+/.test(fila), `la actividad dice su plano («${fila.split('\n').find((l) => l.startsWith('Plano')) ?? ''}»)`)
  comprobar((await desborda(pagina)) <= 0, 'en 1440 la página no se sale de costado')
  await pagina.locator(`[data-codigo="${CODIGO}"]`).screenshot({ path: `${CAPTURAS}/cronograma-supervisor-1440.png` })

  // Corrige: cambia el nombre y le pone el plano también a la segunda.
  await pagina.locator('[data-subetapa][data-etapa="Forrado de paredes"]').getByRole('button', { name: 'Corregir Forrado de paredes' }).click()
  await ventana.getByLabel('Actividad').fill('Forrado de paredes y techo')
  await ventana.locator('input[name="planos"]').first().check()
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  await ventana.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {})
  await pagina.locator('[data-subetapa][data-etapa="Forrado de paredes y techo"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  lista = actividades()
  comprobar(lista[1]?.nombre === 'Forrado de paredes y techo' && lista[1]?.planos === 1, `corregir cambia el nombre y los planos (${JSON.stringify(lista[1])})`)
  comprobar(errores.length === 0, `sin errores en la consola (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------------ 4. En el teléfono
{
  const { pagina, contexto, errores } = await entrar('sup.prd.local@metalwork.test', 390, 844)
  await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
  const crono = pagina.locator('[data-cronograma="Ensamblaje"]')
  comprobar((await crono.locator('li[data-dia]').count()) > 0 && (await crono.locator('[role="table"]').isVisible()) === false, 'en el teléfono el cronograma va día por día, sin la tabla de columnas')
  comprobar((await desborda(pagina)) <= 0, 'en 390 nada se sale de costado')
  await crono.scrollIntoViewIfNeeded()
  await pagina.locator(`[data-codigo="${CODIGO}"]`).screenshot({ path: `${CAPTURAS}/cronograma-supervisor-390.png` })
  comprobar(errores.length === 0, `sin errores en la consola en 390 (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------------ 5. Diseño, Gerencia y Recursos Humanos consultan
{
  const { pagina, contexto, errores } = await entrar('diseno.local@metalwork.test')
  await pagina.goto(`${BASE}/diseno/codigo?${new URLSearchParams({ codigo: CODIGO, vista: 'etapas' })}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-cronograma="Ensamblaje"] [data-actividad]').count()) === 2, 'Diseño ve el cronograma de Producción')
  comprobar(/Plano: \S+/.test(await pagina.locator('[data-subetapa][data-etapa="Armado del chasis"]').innerText()), 'y qué plano suyo toca cada actividad')
  comprobar((await pagina.getByRole('button', { name: 'Actividad' }).count()) === 0, 'sin botón para armarlo')
  await pagina.screenshot({ path: `${CAPTURAS}/cronograma-diseno-1440.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores en la consola como Diseño (${errores.join(' | ')})`)
  await contexto.close()
}
for (const [ancho, alto] of [
  [1440, 900],
  [390, 844],
]) {
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test', ancho, alto)
  await pagina.goto(`${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-cronograma="Ensamblaje"]').count()) === 1, `RR. HH. ve el cronograma de Producción (${ancho})`)
  const fila = await pagina.locator('[data-etapa="Armado del chasis"]').first().innerText()
  comprobar(/Con 1 plano de Diseño/.test(fila) && !/Plano: /.test(fila), 'y cuántos planos lleva cada actividad, sin cuál')
  comprobar((await desborda(pagina)) <= 0, `sin salirse de costado en ${ancho}`)
  await pagina.screenshot({ path: `${CAPTURAS}/cronograma-rrhh-${ancho}.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores en la consola como RR. HH. (${errores.join(' | ')})`)
  await contexto.close()
}

for (const [ancho, alto] of [
  [1440, 900],
  [390, 844],
]) {
  const { pagina, contexto, errores } = await entrar('gerencia.local@metalwork.test', ancho, alto)
  await pagina.goto(`${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: CODIGO, vista: 'etapas' })}`, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-cronograma="Ensamblaje"]').count()) === 1, `Gerencia consulta el cronograma de Producción (${ancho})`)
  comprobar(/Plano: \S+/.test(await pagina.locator('[data-subetapa][data-etapa="Armado del chasis"]').innerText()), 'y qué plano toca cada actividad')
  comprobar((await pagina.getByRole('button', { name: 'Actividad', exact: true }).count()) === 0, 'sin botón para armarlo')
  comprobar((await desborda(pagina)) <= 0, `sin salirse de costado en ${ancho}`)
  await pagina.screenshot({ path: `${CAPTURAS}/cronograma-gerencia-${ancho}.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores en la consola como Gerencia (${errores.join(' | ')})`)
  await contexto.close()
}

// ------------------------------------------------------------------ 6. Maestranza
{
  const { pagina, contexto } = await entrar('sup.mtz.local@metalwork.test')
  await pagina.goto(PLANOS, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-etapa="Ensamblaje"]').count()) === 0, 'Maestranza no ve la etapa ni el cronograma de Producción')
  await contexto.close()
}

await navegador.close()
console.log(fallas.length === 0 ? '\nTodo en orden.' : `\n${fallas.length} falla(s).`)
process.exit(fallas.length === 0 ? 0 : 1)
