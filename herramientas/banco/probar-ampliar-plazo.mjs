/**
 * Clic real: Recursos Humanos amplía el plazo de un área y las que empiezan
 * cuando ella terminaba se corren solas (migración 20261204620000), con la
 * cuenta de cada puesto (nunca ADMIN):
 *
 *   1. RR. HH. abre «Ampliar plazo» en Habilitado, pide +3 días hábiles con su
 *      motivo y ve qué se corre: Ensamblaje con su actividad, Pintura; Piso, que
 *      va en paralelo, no sale. Ver no cambia nada en la base.
 *   2. Cambiar un dato borra la lista: lo que se confirma es lo que se vio.
 *   3. «Ampliar y correr» tocado tres veces amplía una sola vez: Habilitado
 *      termina 3 días hábiles después, Ensamblaje y su actividad se corren lo
 *      mismo, Piso no se mueve, cada movida queda en el historial con el motivo
 *      y al supervisor de Producción le llega el aviso.
 *   4. Sin motivo no deja ver la lista; una fecha anterior no se acepta.
 *   5. Si la respuesta de «Ampliar y correr» se pierde y se vuelve a pulsar,
 *      dice que ya quedó y no amplía dos veces.
 *   6. En el teléfono (390) la ventana y su lista no se salen de costado; a
 *      1024 la etapa no queda en una palabra por renglón.
 *   7. Gerencia consulta la página sin el botón.
 *
 * Siembra su propio código (AMP_PRUEBA_1) con fechas que salen de hoy; volver
 * a correrlo lo rehace (las etapas se quitan, no se borran).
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
const CODIGO = 'AMP_PRUEBA_1'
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

// ------------------------------------------------------------------ La siembra
// Habilitado (Maestranza) → Ensamblaje (Producción, con una actividad) →
// Pintura (Acabados); Piso (Producción) va en paralelo con Habilitado.
function sembrar() {
  sql(`
do $$
declare
  v_rrhh uuid := (select id from public.usuarios where correo = 'rrhh.local@metalwork.test');
  v_sup uuid := (select id from public.usuarios where correo = 'sup.prd.local@metalwork.test');
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_ens uuid;
begin
  if v_rrhh is null then raise exception 'Falta la cuenta rrhh.local@metalwork.test: corre preparar.sh'; end if;
  update public.codigo_etapas set quitada_en = now(), quitada_por = v_rrhh where codigo_interno = '${CODIGO}' and quitada_en is null and padre_id is not null;
  update public.codigo_etapas set quitada_en = now(), quitada_por = v_rrhh where codigo_interno = '${CODIGO}' and quitada_en is null;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
  values ('${CODIGO}', 1, 'Habilitado', (select id from public.areas where codigo = 'MTZ'), v_hoy + 2, v_hoy + 12, v_rrhh),
         ('${CODIGO}', 2, 'Ensamblaje', (select id from public.areas where codigo = 'PRD'), v_hoy + 13, v_hoy + 20, v_rrhh),
         ('${CODIGO}', 3, 'Pintura', (select id from public.areas where codigo = 'ACB'), v_hoy + 21, v_hoy + 25, v_rrhh),
         ('${CODIGO}', 4, 'Piso', (select id from public.areas where codigo = 'PRD'), v_hoy + 5, v_hoy + 15, v_rrhh);
  select id into v_ens from public.codigo_etapas where codigo_interno = '${CODIGO}' and nombre = 'Ensamblaje' and quitada_en is null;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, padre_id, de_area, creado_por)
  values ('${CODIGO}', 5, 'Armado del piso', (select id from public.areas where codigo = 'PRD'), v_hoy + 14, v_hoy + 16, v_ens, true, v_sup);
end $$;`)
}
sembrar()
const etapas = () =>
  Object.fromEntries(
    JSON.parse(
      sql(`select json_agg(json_build_array(nombre, json_build_object('id', id, 'inicio', inicio_plan, 'fin', fin_plan)))
             from public.codigo_etapas where codigo_interno = '${CODIGO}' and quitada_en is null`),
    ),
  )
const antes = etapas()
const habiles = (d, n) => sql(`select public.sumar_dias_habiles('${d}'::date, ${n})::text`)
// Un inicio que cae en un día sin taller se cuenta desde el día de taller siguiente.
const corrido = (d, n) => habiles(habiles(d, 0), n)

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
const PAGINA = `${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}`
const desborda = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const MOTIVO = 'Llegó tarde la plancha de 3 mm'

// ------------------------------------------------------------------ 1 a 4. Recursos Humanos en el monitor
{
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test')
  await pagina.goto(PAGINA, { waitUntil: 'networkidle' })
  const boton = pagina.locator('[data-ampliar-plazo="Habilitado"]')
  comprobar((await boton.count()) === 1, 'RR. HH. ve «Ampliar plazo» en Habilitado')
  comprobar((await pagina.locator('[data-ampliar-plazo="Armado del piso"]').count()) === 0, 'la actividad del cronograma no lleva «Ampliar plazo»')
  await boton.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()

  // Sin motivo, el navegador no deja ver la lista.
  await ventana.getByRole('spinbutton', { name: 'Días hábiles que se suman' }).fill('3')
  await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
  await pagina.waitForTimeout(600)
  comprobar((await ventana.locator('[data-vista-previa]').count()) === 0, 'sin motivo no sale la lista')

  await ventana.getByRole('textbox', { name: 'Motivo' }).fill(MOTIVO)
  await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
  await ventana.locator('[data-vista-previa]').waitFor({ timeout: 20000 })
  const filas = await ventana.locator('[data-se-corre]').evaluateAll((l) => l.map((e) => `${e.dataset.etapa}=${e.dataset.seCorre}`))
  comprobar(
    filas.join(',') === 'Habilitado=AMPLIADA,Ensamblaje=SE_CORRE,Pintura=SE_CORRE',
    `la lista dice Habilitado se amplía, Ensamblaje y Pintura se corren, y Piso (en paralelo) no sale (${filas.join(',')})`,
  )
  comprobar((await ventana.locator('[data-etapa="Ensamblaje"]').innerText()).includes('1 actividad se corre'), 'Ensamblaje dice que su actividad se corre con ella')
  comprobar(etapas().Habilitado.fin === antes.Habilitado.fin, 'ver qué se corre no cambia nada en la base')
  comprobar((await pagina.evaluate(() => document.activeElement?.tagName)) === 'H3', 'el cursor va a la lista «Qué cambia»')
  comprobar((await ventana.locator('[data-fin-del-codigo]').innerText()).includes('El código termina el'), 'la lista dice dónde termina el código ahora')
  // Corregir el motivo no borra la lista.
  await ventana.getByRole('textbox', { name: 'Motivo' }).fill(MOTIVO + '.')
  comprobar((await ventana.locator('[data-vista-previa]').count()) === 1, 'corregir el motivo no borra la lista')
  await ventana.getByRole('textbox', { name: 'Motivo' }).fill(MOTIVO)
  await pagina.screenshot({ path: `${CAPTURAS}/ampliar-plazo-previa-1440.png` })

  // Cambiar un dato borra la lista.
  await ventana.getByRole('spinbutton', { name: 'Días hábiles que se suman' }).fill('4')
  comprobar((await ventana.locator('[data-vista-previa]').count()) === 0, 'cambiar los días borra la lista: se confirma lo que se vio')
  await ventana.getByRole('spinbutton', { name: 'Días hábiles que se suman' }).fill('3')
  await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
  await ventana.locator('[data-vista-previa]').waitFor({ timeout: 20000 })

  // Tres toques: una sola ampliación.
  const confirmar = ventana.getByRole('button', { name: 'Ampliar y correr' })
  await confirmar.click()
  await confirmar.click({ timeout: 500 }).catch(() => {})
  await confirmar.click({ timeout: 500 }).catch(() => {})
  await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  comprobar((await pagina.getByRole('dialog').count()) === 0, 'al confirmar, la ventana se cierra')
  const linea = await pagina.locator('[data-lo-que-paso]').innerText()
  comprobar(/ampliado al .*Se corrieron 2 áreas/.test(linea), `la pantalla dice qué pasó («${linea}»)`)

  const despues = etapas()
  comprobar(despues.Habilitado.fin === habiles(antes.Habilitado.fin, 3) && despues.Habilitado.inicio === antes.Habilitado.inicio,
    'Habilitado termina 3 días hábiles después, con el mismo inicio')
  const n = Number(sql(`select public.dias_habiles_entre('${antes.Habilitado.fin}'::date, '${despues.Habilitado.fin}'::date)`))
  comprobar(despues.Ensamblaje.inicio === corrido(antes.Ensamblaje.inicio, n) && despues.Ensamblaje.fin === habiles(antes.Ensamblaje.fin, n),
    'Ensamblaje se corre los mismos días hábiles')
  comprobar(despues['Armado del piso'].inicio === corrido(antes['Armado del piso'].inicio, n), 'su actividad del cronograma se corre con ella')
  comprobar(despues.Pintura.inicio === corrido(antes.Pintura.inicio, n), 'Pintura se corre también')
  comprobar(despues.Piso.inicio === antes.Piso.inicio && despues.Piso.fin === antes.Piso.fin, 'Piso, en paralelo, no se mueve')
  comprobar(
    sql(`select count(*) from public.codigo_etapa_cambios_de_fecha where etapa_id = '${antes.Habilitado.id}'`) === '1',
    'tres toques ampliaron una sola vez',
  )
  comprobar(
    sql(`select count(*) from public.codigo_etapa_cambios_de_fecha
          where etapa_id in ('${antes.Ensamblaje.id}', '${antes.Pintura.id}') and motivo like '%${MOTIVO}%'`) === '2',
    'cada área corrida queda en el historial con el motivo',
  )
  comprobar(
    sql(`select count(*) from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
          where u.correo = 'sup.prd.local@metalwork.test' and n.origen_id = '${antes.Ensamblaje.id}' and n.cuerpo like '%${MOTIVO}%'`) !== '0',
    'al supervisor de Producción le llega el aviso con el motivo',
  )
  await pagina.locator('[data-etapa="Ensamblaje"]').first().scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: `${CAPTURAS}/ampliar-plazo-hecho-1440.png`, fullPage: true })

  // Una fecha anterior: el campo no la acepta.
  await pagina.locator('[data-ampliar-plazo="Pintura"]').click()
  const otra = pagina.getByRole('dialog')
  await otra.getByLabel('Hasta una fecha').check()
  const minimo = await otra.getByLabel('Nueva fecha comprometida').getAttribute('min')
  comprobar(minimo === sql(`select ('${despues.Pintura.fin}'::date + 1)::text`), 'la nueva fecha empieza el día siguiente a la comprometida')
  await otra.getByRole('button', { name: 'Cancelar' }).click()

  // La respuesta se pierde: la base escribe y la pantalla no se entera.
  const cambiosEns = () => sql(`select count(*) from public.codigo_etapa_cambios_de_fecha where etapa_id = '${antes.Ensamblaje.id}'`)
  const antesDelCorte = cambiosEns()
  await pagina.locator('[data-ampliar-plazo="Ensamblaje"]').click()
  const corte = pagina.getByRole('dialog')
  // Por fecha: tras ponerse al día, el mínimo del campo no debe trabar el reintento.
  await corte.getByLabel('Hasta una fecha').check()
  await corte.getByLabel('Nueva fecha comprometida').fill(habiles(etapas().Ensamblaje.fin, 2))
  await corte.getByRole('textbox', { name: 'Motivo' }).fill('Faltan los perfiles')
  await corte.getByRole('button', { name: 'Ver qué se corre' }).click()
  await corte.locator('[data-vista-previa]').waitFor({ timeout: 20000 })
  let cortadas = 0
  await pagina.route('**/rrhh/tiempos-de-entrega/codigo**', async (ruta) => {
    if (ruta.request().method() === 'POST' && cortadas === 0) {
      cortadas++
      await ruta.fetch()
      return ruta.abort()
    }
    return ruta.continue()
  })
  await corte.getByRole('button', { name: 'Ampliar y correr' }).click()
  await corte.getByText('No llegó la respuesta').waitFor({ timeout: 30000 })
  await pagina.unroute('**/rrhh/tiempos-de-entrega/codigo**')
  comprobar(Number(cambiosEns()) === Number(antesDelCorte) + 1, 'sin respuesta, la ampliación sí entró en la base')
  await pagina.waitForTimeout(1500)
  await corte.getByRole('button', { name: 'Ampliar y correr' }).click()
  await corte.locator('[data-ya-entro]').waitFor({ timeout: 20000 })
  comprobar(/ya quedó la primera vez/.test(await corte.locator('[data-ya-entro]').innerText()), 'volver a pulsar dice que ya quedó')
  comprobar(Number(cambiosEns()) === Number(antesDelCorte) + 1, 'volver a pulsar no amplía dos veces')
  await corte.getByRole('button', { name: 'Cerrar', exact: true }).last().click()

  // Lo que deja el corte a propósito de la respuesta no cuenta.
  const otros = errores.filter((e) => !/ERR_FAILED|Failed to fetch/.test(e))
  comprobar(otros.length === 0, `sin errores en la consola${otros.length ? `: ${otros.join(' | ')}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 5. En el teléfono
{
  const { pagina, contexto, errores } = await entrar('rrhh.local@metalwork.test', 390, 844)
  await pagina.goto(PAGINA, { waitUntil: 'networkidle' })
  await pagina.locator('[data-ampliar-plazo="Ensamblaje"]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.getByLabel('Hasta una fecha').check()
  const fin = etapas().Ensamblaje.fin
  await ventana.getByLabel('Nueva fecha comprometida').fill(habiles(fin, 2))
  await ventana.getByRole('textbox', { name: 'Motivo' }).fill('Faltan los perfiles')
  await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
  await ventana.locator('[data-vista-previa]').waitFor({ timeout: 20000 })
  const filas = await ventana.locator('[data-se-corre]').evaluateAll((l) => l.map((e) => `${e.dataset.etapa}=${e.dataset.seCorre}`))
  comprobar(filas.join(',') === 'Ensamblaje=AMPLIADA,Pintura=SE_CORRE', `en el teléfono, con fecha: Ensamblaje se amplía y Pintura se corre (${filas.join(',')})`)
  comprobar((await desborda(pagina)) <= 0, 'en el teléfono nada se sale de costado')
  await pagina.screenshot({ path: `${CAPTURAS}/ampliar-plazo-previa-390.png` })
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  comprobar(etapas().Ensamblaje.fin === fin, 'cancelar no cambia nada')
  comprobar(errores.length === 0, `sin errores en la consola del teléfono${errores.length ? `: ${errores.join(' | ')}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 6b. Una laptop (1024)
{
  const { pagina, contexto } = await entrar('rrhh.local@metalwork.test', 1024, 768)
  await pagina.goto(PAGINA, { waitUntil: 'networkidle' })
  const ancho = await pagina.locator('[data-etapa="Ensamblaje"] > div').first().evaluate((d) => d.getBoundingClientRect().width)
  comprobar(ancho > 400, `a 1024 los datos de la etapa tienen su ancho (${Math.round(ancho)} px): los botones van debajo`)
  await pagina.screenshot({ path: `${CAPTURAS}/ampliar-plazo-1024.png`, fullPage: true })
  await contexto.close()
}

// ------------------------------------------------------------------ 7. Gerencia consulta
{
  const { pagina, contexto } = await entrar('gerencia.local@metalwork.test')
  await pagina.goto(PAGINA, { waitUntil: 'networkidle' })
  comprobar((await pagina.locator('[data-etapa="Habilitado"]').count()) > 0, 'Gerencia ve las etapas')
  comprobar((await pagina.locator('[data-ampliar-plazo]').count()) === 0, 'Gerencia no tiene «Ampliar plazo»')
  await contexto.close()
}

await navegador.close()
console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
