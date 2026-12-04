/**
 * Clic real: el código dice cuándo termina y avisa si pasa la entrega al cliente
 * (migración 20261204800000, entrega 3 del plan del 2026-12-04), con la cuenta
 * de cada puesto (nunca ADMIN):
 *
 *   1. RR. HH. amplía Ensamblaje con «Ampliar plazo»: antes de confirmar, la
 *      lista dice que el código pasa la entrega al cliente y que a
 *      Administración y a Gerencia les llega el aviso. Confirma.
 *   2. A Administración, a Gerencia y a Gerencia de Producción les llega un
 *      aviso; a RR. HH., que amplió, no. La entrega de la OT no se movió.
 *   3. Gerencia ve en el tablero el término junto a la entrega, con los días
 *      hábiles que la pasa, en ámbar, y el filtro «Pasan la entrega» lo deja solo; en el
 *      código, el indicador «Término del código». En el teléfono (390) nada se
 *      sale de costado.
 *   4. Administración abre la OT desde su aviso y ve en la cabecera cuándo
 *      termina el código y por cuánto pasa la entrega, en el monitor y en el
 *      teléfono.
 *
 * Trabaja sobre AMP_V3_OT (si la demostración no trae su OT, la crea): al empezar
 * quita sus etapas (no se borran) y siembra Ensamblaje terminando tres días
 * antes de la entrega: al quitar las de antes, el código deja de pasarla y la
 * ampliación de esta vuelta vuelve a avisar.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo), CAPTURAS.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const BASE_DE_DATOS = process.env.BANCO_BASE ?? 'mw_demo'
const CODIGO = 'AMP_V3_OT'
const RRHH = 'rrhh.local@metalwork.test'
const ADMINISTRACION = 'administracion.local@metalwork.test'
const GERENCIA = 'gerencia.local@metalwork.test'
const GERENCIA_PRODUCCION = 'gerencia.produccion.local@metalwork.test'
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
function sql(texto) {
  return execFileSync(
    'psql',
    ['-h', process.env.PGHOST ?? '/tmp', '-p', process.env.PGPORT ?? '5433', '-U', process.env.PGUSER ?? 'postgres', '-d', BASE_DE_DATOS, '-AtqX', '-v', 'ON_ERROR_STOP=1', '-c', texto],
    { encoding: 'utf8' },
  ).trim()
}

// ------------------------------------------------------------------ La siembra
// Si la demostración no trae la OT de AMP_V3_OT (una base recién preparada), se
// le crea una, con su unidad, para un cliente de la demostración y con la
// entrega en 15 días hábiles.
sql(`
do $$
declare
  v_cli uuid := (select id from public.clientes order by creado_en limit 1);
  v_uni uuid;
begin
  if not exists (select 1 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
                  where u.codigo_interno = '${CODIGO}' and o.estado::text not in ('ANULADA', 'ENTREGADA', 'FACTURADA')
                    and o.fecha_entrega_comprometida is not null) then
    insert into public.unidades (cliente_id, codigo_interno, marca) values (v_cli, '${CODIGO}', 'Prueba') returning id into v_uni;
    insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
    values (v_cli, v_uni, true, (select id from public.sedes order by creado_en limit 1), 'PRUEBA DEL TÉRMINO DEL CÓDIGO',
            public.sumar_dias_habiles((now() at time zone 'America/Lima')::date, 15));
  end if;
end $$;`)
const ot = JSON.parse(
  sql(`select json_build_object('id', o.id, 'numero', o.numero, 'entrega', o.fecha_entrega_comprometida)
         from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
        where u.codigo_interno = '${CODIGO}' and o.estado::text not in ('ANULADA', 'ENTREGADA', 'FACTURADA') limit 1`) || 'null',
)
if (!ot?.entrega) throw new Error(`${CODIGO} no tiene una OT abierta con fecha de entrega: corre preparar.sh`)
const inicio = Date.now()
sql(`
do $$
declare
  v_rrhh uuid := (select id from public.usuarios where correo = '${RRHH}');
  v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  update public.codigo_etapas set quitada_en = now(), quitada_por = v_rrhh
   where codigo_interno = '${CODIGO}' and quitada_en is null and padre_id is not null;
  update public.codigo_etapas set quitada_en = now(), quitada_por = v_rrhh
   where codigo_interno = '${CODIGO}' and quitada_en is null;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
  values ('${CODIGO}', 1, 'Ensamblaje', (select id from public.areas where codigo = 'PRD'), v_hoy + 1, date '${ot.entrega}' - 3, v_rrhh);
end $$;`)
const finAntes = sql(`select fin_plan::text from public.codigo_etapas where codigo_interno = '${CODIGO}' and quitada_en is null`)
const terminoEsperado = sql(`select public.sumar_dias_habiles('${finAntes}'::date, 5)::text`)
const diasPasa = Number(sql(`select public.dias_habiles_entre('${ot.entrega}'::date, '${terminoEsperado}'::date)`))
const ddmmaaaa = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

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
const DEL_CODIGO = `${BASE}/rrhh/tiempos-de-entrega/codigo?${new URLSearchParams({ codigo: CODIGO })}`
const TABLERO = `${BASE}/rrhh/tiempos-de-entrega`
const pasaEnPalabras = `pasa la entrega por ${diasPasa} ${diasPasa === 1 ? 'día hábil' : 'días hábiles'}`

// ------------------------------------------------------------------ 1. RR. HH. amplía
{
  const { pagina, contexto, errores } = await entrar(RRHH)
  await pagina.goto(DEL_CODIGO, { waitUntil: 'networkidle' })
  await pagina.locator('[data-ampliar-plazo="Ensamblaje"]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.getByRole('spinbutton', { name: 'Días hábiles que se suman' }).fill('5')
  await ventana.getByRole('textbox', { name: 'Motivo' }).fill('El cliente cambió el piso del furgón')
  await ventana.getByRole('button', { name: 'Ver qué se corre' }).click()
  await ventana.locator('[data-vista-previa]').waitFor({ timeout: 20000 })
  const aviso = limpio(await ventana.locator('[data-pasa-la-entrega]').innerText().catch(() => ''))
  comprobar(aviso.includes('Pasa la entrega al cliente') && aviso.includes('a Administración y a Gerencia les llega el aviso'),
    `antes de confirmar, la lista dice que pasa la entrega y a quién le llega el aviso («${aviso.slice(0, 120)}»)`)
  await pagina.screenshot({ path: join(CAPTURAS, 'termino-rrhh-previa-1440.png') })
  await ventana.getByRole('button', { name: /^Ampliar (y correr|plazo)$/ }).click()
  await pagina.getByRole('dialog').waitFor({ state: 'detached', timeout: 20000 })
  comprobar(errores.length === 0, `RR. HH. sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}
comprobar(sql(`select fin_plan::text from public.codigo_etapas where codigo_interno = '${CODIGO}' and quitada_en is null and nombre = 'Ensamblaje'`) === terminoEsperado,
  `Ensamblaje termina ahora el ${terminoEsperado}`)

// ------------------------------------------------------------------ 2. Los avisos
const avisos = JSON.parse(
  sql(`select coalesce(json_object_agg(u.correo, json_build_object('n', x.n, 'ruta', x.ruta, 'cuerpo', x.cuerpo)), '{}')
         from (select n.usuario_id, count(*) as n, max(n.ruta) as ruta, max(n.cuerpo) as cuerpo from public.notificaciones n
                where n.titulo like 'El código ${CODIGO} pasa la entrega prometida%' and n.creado_en >= to_timestamp(${inicio / 1000}) group by n.usuario_id) x
         join public.usuarios u on u.id = x.usuario_id`),
)
comprobar(avisos[ADMINISTRACION]?.n === 1 && avisos[ADMINISTRACION].ruta === `/ordenes/${ot.id}`, 'a Administración le llega un aviso, con la OT')
comprobar(avisos[GERENCIA]?.n === 1 && avisos[GERENCIA].ruta.startsWith('/rrhh/tiempos-de-entrega/codigo?codigo='), 'a Gerencia le llega uno, con el código en el tablero')
comprobar(avisos[GERENCIA_PRODUCCION]?.n === 1, 'a Gerencia de Producción, también')
comprobar(!avisos[RRHH], 'a RR. HH., que amplió, no')
const laPasa = `la pasa por ${diasPasa} ${diasPasa === 1 ? 'día hábil' : 'días hábiles'}`
comprobar((avisos[GERENCIA]?.cuerpo ?? '').includes(laPasa), `el aviso dice que ${laPasa}`)
comprobar(sql(`select fecha_entrega_comprometida::text from public.ordenes_trabajo where id = '${ot.id}'`) === ot.entrega, 'la entrega de la OT no se movió sola')

// ------------------------------------------------------------------ 3. Gerencia en el tablero y en el código
for (const ancho of [1440, 390]) {
  const { pagina, contexto, errores } = await entrar(GERENCIA, ancho, ancho === 390 ? 844 : 900)
  await pagina.goto(`${TABLERO}?ver=pasan-la-entrega`, { waitUntil: 'networkidle' })
  const fila = pagina.locator(`[data-codigo="${CODIGO}"]`)
  comprobar((await fila.count()) === 1, `${ancho}: con «Pasan la entrega» sale el código`)
  comprobar((await fila.getAttribute('data-semaforo')) === 'AMBAR', `${ancho}: el código que pasa la entrega va en ámbar («Por vencer»)`)
  const termino = limpio(await fila.locator('[data-termino]').innerText().catch(() => ''))
  const terminaDespues = `Termina ${diasPasa} ${diasPasa === 1 ? 'día hábil' : 'días hábiles'} después de la entrega`
  const textoFila = limpio(await fila.innerText())
  comprobar(termino.includes(`El código termina el ${ddmmaaaa(terminoEsperado)}`) && textoFila.includes(terminaDespues),
    `${ancho}: la fila dice el término y, junto al semáforo, «${terminaDespues}» («${termino}»)`)
  comprobar((await fila.locator('.text-peligro').count()) === 0 && (await fila.locator('[data-termino] .text-aviso').count()) === 1,
    `${ancho}: el término va en ámbar, como el semáforo, no en rojo`)
  const sinTermino = await pagina.locator('[data-codigo]').evaluateAll((l) => l.filter((e) => !e.querySelector('[data-pasa-la-entrega]:not([data-pasa-la-entrega=""])')).length)
  comprobar(sinTermino === 0, `${ancho}: el filtro deja solo los códigos que pasan la entrega`)
  comprobar((await desborda(pagina)) <= 0, `${ancho}: el tablero no se sale de costado`)
  await fila.scrollIntoViewIfNeeded()
  await pagina.screenshot({ path: join(CAPTURAS, `termino-tablero-gerencia-${ancho}.png`) })

  await pagina.goto(DEL_CODIGO, { waitUntil: 'networkidle' })
  const indicador = limpio(await pagina.getByText('Término del código', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]').innerText().catch(() => ''))
  comprobar(indicador.includes(ddmmaaaa(terminoEsperado)) && indicador.toLowerCase().includes(pasaEnPalabras),
    `${ancho}: el código muestra «Término del código» con lo que pasa («${indicador}»)`)
  const rojoEnIndicador = await pagina.getByText('Término del código', { exact: true }).locator('xpath=ancestor::*[contains(@class,"rounded")][1]')
    .evaluate((e) => e.querySelectorAll('.text-peligro').length).catch(() => -1)
  comprobar(rojoEnIndicador === 0, `${ancho}: el indicador del término va en ámbar, no en rojo`)
  comprobar((await pagina.locator('[data-ampliar-plazo]').count()) === 0, `${ancho}: Gerencia consulta, sin «Ampliar plazo»`)
  comprobar((await desborda(pagina)) <= 0, `${ancho}: la página del código no se sale de costado`)
  await pagina.screenshot({ path: join(CAPTURAS, `termino-codigo-gerencia-${ancho}.png`) })
  comprobar(errores.length === 0, `${ancho}: Gerencia sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ------------------------------------------------------------------ 4. Administración en la OT
for (const ancho of [1440, 390]) {
  const { pagina, contexto, errores } = await entrar(ADMINISTRACION, ancho, ancho === 390 ? 844 : 900)
  await pagina.goto(`${BASE}${avisos[ADMINISTRACION]?.ruta ?? `/ordenes/${ot.id}`}`, { waitUntil: 'networkidle' })
  const linea = limpio(await pagina.locator('[data-termino-del-codigo]').innerText().catch(() => ''))
  comprobar(linea.includes(`El código termina el ${ddmmaaaa(terminoEsperado)}`) && linea.includes(pasaEnPalabras),
    `${ancho}: la cabecera de la OT dice cuándo termina el código y que ${pasaEnPalabras} («${linea}»)`)
  comprobar((await desborda(pagina)) <= 0, `${ancho}: la OT no se sale de costado`)
  const enlace = pagina.locator('[data-ir-a-editar-ot]')
  comprobar((await enlace.count()) === 1, `${ancho}: la línea lleva «Cambia la entrega en «Editar OT»»`)
  if (ancho === 1440) {
    await enlace.click()
    await pagina.waitForTimeout(600)
    const visible = await pagina.getByRole('button', { name: 'Editar OT / cambiar cliente' }).isVisible()
    const enVista = await pagina.locator('#editar-ot').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight })
    comprobar(visible && enVista, '1440: el enlace lleva a «Editar OT / cambiar cliente», a la vista')
    await pagina.goto(`${BASE}/ordenes/${ot.id}`, { waitUntil: 'networkidle' })
  }
  await pagina.locator('[data-termino-del-codigo]').scrollIntoViewIfNeeded().catch(() => {})
  await pagina.screenshot({ path: join(CAPTURAS, `termino-ot-administracion-${ancho}.png`) })
  comprobar(errores.length === 0, `${ancho}: Administración sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

await navegador.close()
console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} falla(s).`)
process.exit(fallas.length === 0 ? 0 : 1)
