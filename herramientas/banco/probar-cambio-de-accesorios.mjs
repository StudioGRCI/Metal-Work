/**
 * Administración cambia los accesorios de una OT con el taller ya empezado
 * (entrega 3, parte 3: «en la entrega 3 Administración lo cambia con aviso y
 * «Enterado», como el cambio de cliente»), con clic real y la cuenta de cada
 * puesto (nunca ADMIN):
 *
 *   1. En el teléfono (390), el Resumen de la OT ya no ofrece «Corregir la
 *      ficha» y sí «Cambiar accesorios»; la pantalla cabe y el accesorio con
 *      visto bueno del taller lo dice y también se cambia.
 *   2. En el monitor (1440): sin motivo el cursor va al motivo; sin cambios no
 *      sale y lo dice. Se cambia uno, se quita otro (y se vuelve a poner y a
 *      quitar), se agrega uno nuevo y al de visto bueno se le quita «Incluye»;
 *      «Lo que va a cambiar» lo dice, con lo de antes y lo de ahora. Tres
 *      toques guardan un solo cambio: la lista queda en su orden, el de visto
 *      bueno cambiado lo pierde, los demás lo conservan, la ficha pasa de
 *      versión con su PDF y no queda PDF suelto. En la ficha de taller, la
 *      tarjeta de los accesorios ofrece «Cambiar accesorios».
 *   3. Almacén lo tiene en «Te toca», abre el aviso y marca «Enterado».
 *   4. Diseño ve la franja en ámbar en la OT y marca ahí mismo.
 *   5. Supervisión de Producción la ve en el seguimiento del código y marca.
 *   6. Ventas no entra a «Cambiar accesorios».
 *   7. En otra OT, aprobada: el visto bueno la pone en proceso y entra también al
 *      accesorio escrito en dos renglones; cambiar el único visto bueno no entra
 *      y lo dice.
 *
 * Las dos OT las siembra solo, una vez por base, con sembrar-ot-en-el-sistema.sql:
 * la demostración no trae ninguna emitida en el sistema. Deja el cambio guardado
 * (la historia de una OT no se borra): para repetirlo, rehacer el banco con
 * preparar.sh, o pasar OT=<número> de otra emitida en el sistema y en proceso.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { aplicarSiembra } from './aplicar-siembra.mjs'
import { esperarReactAlNavegar } from './con-react.mjs'
import { abrir, quieta, recargar } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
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

/** Corre `sql` con la sesión de la cuenta y el RLS puesto, y deshace. */
async function comoCuenta(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      id,
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    return await consulta(sql, valores)
  } finally {
    await base.query('rollback')
  }
}

const ADMINISTRACION = 'administracion.local@metalwork.test'
const ALMACEN = 'almacen.local@metalwork.test'
const DISENO = 'diseno.local@metalwork.test'
const SUP_PRD = 'sup.prd.local@metalwork.test'
const VENTAS = 'ventas.local@metalwork.test'

// Las dos OT que se prueban, la del taller empezado y la aprobada sin nada suyo.
const [{ sembradas }] = await consulta(`select exists (select 1 from public.unidades where codigo_interno = 'BANCO_SISTEMA_26/71') as sembradas`)
if (!sembradas) aplicarSiembra('sembrar-ot-en-el-sistema.sql')

// Una OT emitida en el sistema, con el taller ya empezado (lo dice la base con
// la cuenta del puesto), con accesorios y sin cambio de accesorios todavía.
const candidatas = await consulta(
  `select o.id, o.numero, un.codigo_interno from public.ot_emitidas_en_sistema e
     join public.ordenes_trabajo o on o.id = e.orden_id
     left join public.unidades un on un.id = o.unidad_id
    where ($1::text = '' or o.numero = $1)
      and o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
      and (select count(*) from public.ot_accesorios a where a.orden_id = o.id) >= 3
      and not exists (select 1 from public.ot_cambios_de_accesorios c where c.orden_id = o.id)
    order by (select count(*) from public.ot_accesorios a where a.orden_id = o.id and a.verificado) desc, o.numero`,
  [process.env.OT ?? ''],
)
let ot = null
for (const c of candidatas) {
  const [{ motivo }] = await comoCuenta(ADMINISTRACION, 'select public.la_ot_avanzo($1) as motivo', [c.id])
  if (motivo) {
    ot = c
    break
  }
}
if (!ot) throw new Error('No queda una OT emitida en el sistema, en proceso y sin cambio de accesorios (la que se siembra ya tiene el suyo): rehaz el banco con preparar.sh o pasa OT=<número> de otra.')
console.log(`OT ${ot.numero} (${ot.codigo_interno})`)

// Que haya uno con visto bueno del taller: si no lo hay, se le da al primero
// como lo da el taller (es la preparación de la prueba, no lo que se prueba).
const [{ n: conVobo }] = await consulta('select count(*)::int as n from public.ot_accesorios where orden_id = $1 and verificado', [ot.id])
if (conVobo === 0) {
  await consulta(`update public.ot_accesorios set verificado = true, verificado_en = now() where id = (select id from public.ot_accesorios where orden_id = $1 order by orden limit 1)`, [ot.id])
}
const accesoriosAntes = await consulta('select id, descripcion, cantidad, unidad, verificado, verificado_en, observacion from public.ot_accesorios where orden_id = $1 order by orden', [ot.id])
const [{ v: versionAntes }] = await consulta('select coalesce(max(version), 1)::int as v from public.ot_ficha_correcciones where orden_id = $1', [ot.id])
const pdfsAntes = await consulta(`select ruta_storage from public.ot_adjuntos where orden_id = $1 and tipo = 'ORDEN'`, [ot.id])

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket') && !m.text().includes('Pendientes: no se pudo contar') && !m.text().includes('etapas_sin_programar')) errores.push(m.text().slice(0, 300))
  })
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  return { pagina, contexto, errores }
}

const seSaleDeCostado = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const cambios = async () => consulta('select id, version, motivo, cambios, aviso from public.ot_cambios_de_accesorios where orden_id = $1', [ot.id])
const frentes = async (cambio) => consulta('select frente, nombre, enterado_en from public.ot_cambio_de_accesorios_frentes where cambio_id = $1 order by frente', [cambio])

let cambio = null
try {
  // 1. En el teléfono: la OT ofrece cambiar los accesorios y la pantalla cabe.
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, CELULAR)
    await abrir(pagina, `${BASE}/ordenes/${ot.id}?vista=resumen`)
    const tarjeta = pagina.locator('#ficha-tecnica')
    await tarjeta.locator('> summary').click()
    comprobar((await tarjeta.locator('a[data-corregir-ficha]').count()) === 0, '[390] la OT ya no ofrece «Corregir la ficha»')
    const texto = (await tarjeta.locator('[data-ficha-ya-no-se-corrige]').innerText().catch(() => '')) ?? ''
    comprobar(texto.includes('«Cambiar accesorios»'), `[390] y dice que los accesorios se cambian con «Cambiar accesorios» («${texto.slice(0, 120)}»)`)
    const boton = tarjeta.locator('a[data-cambiar-accesorios]')
    comprobar((await boton.count()) === 1, '[390] y ofrece «Cambiar accesorios»')
    await tarjeta.screenshot({ path: join(CAPTURAS, 'ficha-con-cambiar-accesorios-390.png') })
    await boton.click()
    await pagina.waitForURL(/\/cambiar-accesorios$/, { timeout: 30000 })
    await pagina.locator('[data-cambiar-accesorios-form]').waitFor({ timeout: 30000 })
    const filas = await pagina.locator('[data-accesorio-del-cambio]').count()
    comprobar(filas === accesoriosAntes.length, `[390] salen los ${accesoriosAntes.length} accesorios de la OT (${filas})`)
    const conVb = pagina.locator('[data-accesorio-del-cambio="vobo"]').first()
    comprobar((await conVb.count()) === 1 && (await conVb.innerText()).includes('Visto bueno del taller'), '[390] el que tiene visto bueno lo dice')
    comprobar((await conVb.locator('textarea').count()) === 1 && (await conVb.getByRole('button', { name: /Quitar el accesorio/ }).count()) === 1, '[390] y también se cambia o se quita')
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] nada se sale de costado (${await seSaleDeCostado(pagina)} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'cambiar-accesorios-390.png'), fullPage: true })
    comprobar(errores.length === 0, `[390] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 2. En el monitor: cambia, quita, agrega y guarda.
  {
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
    // La ficha de taller abierta antes del cambio, en otra pestaña: su visto bueno
    // no puede caer sobre un accesorio que cambió mientras tanto.
    const urlDeLaFicha = ot.codigo_interno ? `${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(ot.codigo_interno)}&vista=ficha` : `${BASE}/ordenes/${ot.id}?vista=ficha`
    const vieja = await contexto.newPage()
    await abrir(vieja, urlDeLaFicha)
    await abrir(pagina, `${BASE}/ordenes/${ot.id}/cambiar-accesorios`)
    await pagina.locator('[data-cambiar-accesorios-form]').waitFor({ timeout: 30000 })

    await pagina.locator('[data-guardar-cambio]').click()
    comprobar(await pagina.evaluate(() => document.activeElement?.id === 'cambio-motivo'), 'sin motivo, el cursor va al motivo')
    await pagina.locator('#cambio-motivo').fill('Prueba del banco: el cliente pidió dos toldos y otra barra')
    await pagina.locator('[data-guardar-cambio]').click()
    await pagina.getByRole('alert').filter({ hasText: 'No cambiaste ningún accesorio' }).waitFor({ timeout: 5000 }).catch(() => {})
    comprobar((await pagina.getByRole('alert').filter({ hasText: 'No cambiaste ningún accesorio' }).count()) === 1, 'sin cambios no sale y lo dice')
    comprobar((await cambios()).length === 0, 'y no entró ningún cambio')

    const editables = pagina.locator('[data-accesorio-del-cambio="igual"]')
    const nEditables = await editables.count()
    comprobar(nEditables >= 2, `hay al menos dos sin visto bueno para cambiar y quitar (${nEditables})`)
    // Cambia la cantidad del primero sin visto bueno.
    const aCambiar = editables.nth(0)
    const descCambia = (await aCambiar.locator('textarea').inputValue()).trim()
    await aCambiar.locator('input[inputmode="decimal"]').fill('2')
    // Quita el segundo, lo vuelve a poner y lo quita de nuevo.
    const aQuitar = pagina.locator('[data-accesorio-del-cambio="igual"]').nth(0)
    const descQuita = (await aQuitar.locator('textarea').inputValue()).trim()
    await aQuitar.getByRole('button', { name: /Quitar el accesorio/ }).click()
    const quitado = pagina.locator('[data-accesorio-del-cambio="quita"]')
    comprobar((await quitado.count()) === 1, 'el quitado queda tachado con «Se quita»')
    await quitado.getByRole('button', { name: /Volver a poner/ }).click()
    comprobar((await pagina.locator('[data-accesorio-del-cambio="quita"]').count()) === 0, '«Volver a ponerlo» lo devuelve')
    await pagina.locator('[data-accesorio-del-cambio="igual"]').filter({ has: pagina.locator(`textarea`) }).nth(0).getByRole('button', { name: /Quitar el accesorio/ }).click()
    // Agrega uno nuevo.
    await pagina.getByRole('button', { name: 'Agregar un accesorio' }).click()
    await pagina.locator('[data-accesorio-del-cambio="agrega"] textarea').fill('Barra antiempotramiento')
    const conVb = pagina.locator('[data-accesorio-del-cambio="vobo"]').first()
    const descVb = (await conVb.locator('textarea').inputValue()).trim()
    const idVb = accesoriosAntes.find((a) => a.verificado && a.descripcion.trim() === descVb)?.id
    // Se le cambia «Incluye» (al revés de como esté): lo pierde, y lo dice.
    const incluyeVb = conVb.getByRole('checkbox', { name: 'Incluye' })
    const yaNoIncluye = await incluyeVb.isChecked()
    await incluyeVb.click()
    const filaVb = pagina.locator('[data-accesorio-del-cambio="cambia"]').filter({ hasText: 'Pierde el visto bueno' })
    comprobar((await filaVb.count()) === 1, 'la fila del de visto bueno dice que lo pierde')
    const resumen = await pagina.locator('[data-lo-que-va-a-cambiar]').innerText()
    const M = (t) => t.toLocaleUpperCase('es-PE')
    comprobar(/Se agrega:.*BARRA ANTIEMPOTRAMIENTO \(1 unid\)/.test(resumen), `«Lo que va a cambiar» dice lo que se agrega, en mayúsculas y con su cantidad`)
    comprobar(resumen.includes(`Se quita: ${M(descQuita)}`), `y lo que se quita (${descQuita})`)
    comprobar(new RegExp(`Cambia: .*${M(descCambia).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\([\\d.,]+ \\S+ → 2 `).test(resumen), `y lo que cambia, con lo de antes y lo de ahora («${resumen.split('\n').find((l) => l.startsWith('Cambia')) ?? ''}»)`)
    comprobar(resumen.includes(`${M(descVb)} (${yaNoIncluye ? 'ya no incluye' : 'ahora incluye'}, pierde el visto bueno: hay que volver a dárselo en la ficha de taller)`), `y que el de visto bueno lo pierde (${descVb})`)
    comprobar((await pagina.locator('[data-lo-que-va-a-cambiar]').getAttribute('role')) === null, 'el resumen no es una región que se relea con cada letra')
    await pagina.screenshot({ path: join(CAPTURAS, 'cambiar-accesorios-1440.png'), fullPage: true })

    // Tres toques seguidos: un solo cambio.
    const guardar = pagina.locator('[data-guardar-cambio]')
    await guardar.click()
    await guardar.click({ timeout: 1000 }).catch(() => {})
    await guardar.click({ timeout: 1000 }).catch(() => {})
    await pagina.waitForURL((u) => u.pathname === `/ordenes/${ot.id}`, { timeout: 60000 })
    await pagina.locator('[data-franja-cambio-de-accesorios]').waitFor({ timeout: 30000 })

    const hechos = await cambios()
    comprobar(hechos.length === 1, `entró un solo cambio (${hechos.length})`)
    cambio = hechos[0]
    comprobar(cambio?.version === versionAntes + 1, `la ficha pasó a la versión ${versionAntes + 1} (${cambio?.version})`)
    const despues = await consulta('select id, descripcion, cantidad, verificado, verificado_en, observacion from public.ot_accesorios where orden_id = $1 order by orden', [ot.id])
    comprobar(despues.length === accesoriosAntes.length, `quedan ${accesoriosAntes.length} accesorios: uno menos y uno más (${despues.length})`)
    comprobar(despues.at(-1)?.descripcion === 'Barra antiempotramiento', 'el nuevo va al final')
    comprobar(!despues.some((a) => a.descripcion === descQuita) || accesoriosAntes.filter((a) => a.descripcion === descQuita).length > 1, 'el quitado ya no está')
    const cambiado = despues.find((a) => a.descripcion === descCambia)
    comprobar(Number(cambiado?.cantidad) === 2, `el cambiado quedó en 2 (${cambiado?.cantidad})`)
    const conVoboAntes = accesoriosAntes.filter((a) => a.verificado && a.id !== idVb)
    comprobar(conVoboAntes.every((a) => despues.some((d) => d.id === a.id && d.verificado && String(d.verificado_en) === String(a.verificado_en))), 'lo demás que tenía visto bueno lo conserva, con su fecha')
    const vbDespues = despues.find((d) => d.id === idVb)
    comprobar(Boolean(vbDespues) && !vbDespues.verificado && vbDespues.verificado_en === null, 'el de visto bueno que cambió conserva su fila y lo pierde')
    comprobar(cambio?.cambios?.agregados?.length === 1 && cambio?.cambios?.quitados?.length === 1 && cambio?.cambios?.cambiados?.length === 2, 'el cambio anota uno agregado, uno quitado y dos cambiados')
    comprobar(cambio?.aviso?.includes('perdió el visto bueno: hay que volver a dárselo en la ficha de taller'), `el aviso le pide al taller que lo vuelva a revisar («${cambio?.aviso}»)`)
    const pdfs = await consulta(`select ruta_storage from public.ot_adjuntos where orden_id = $1 and tipo = 'ORDEN'`, [ot.id])
    comprobar(pdfs.length === pdfsAntes.length + 1, `hay un PDF más en los archivos de la OT (${pdfsAntes.length} → ${pdfs.length})`)
    const sueltos = await consulta(
      `select s.name from storage.objects s where s.bucket_id = 'adjuntos-ot' and s.name like $1
          and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = s.name)`,
      [`ot/${ot.id}/%`],
    )
    comprobar(sueltos.length === 0, `no queda ningún PDF suelto (${sueltos.length})`)
    const franja = pagina.locator('[data-franja-cambio-de-accesorios]')
    comprobar((await franja.getAttribute('data-franja-cambio-de-accesorios')) === 'pendiente' && (await franja.getAttribute('data-me-toca')) === null, 'en la OT, a quien cambió le sale la línea suave, sin «Enterado»')
    await franja.screenshot({ path: join(CAPTURAS, 'franja-de-quien-cambio-1440.png') })
    // En la ficha de taller, «Cambiar accesorios» va en la tarjeta de los accesorios.
    // La de Administración, en la OT de una cotización, está en el código interno.
    await abrir(pagina, urlDeLaFicha)
    const enLaFicha = pagina.locator('a[data-cambiar-accesorios-desde-la-ficha]')
    comprobar((await enLaFicha.count()) === 1 && (await enLaFicha.getAttribute('href')) === `/ordenes/${ot.id}/cambiar-accesorios`, 'la tarjeta de los accesorios de la ficha de taller ofrece «Cambiar accesorios»')
    const porRevisar = pagina.locator('[data-por-revisar]')
    comprobar((await porRevisar.count()) === 1 && (await porRevisar.innerText()).includes('falta volver a dárselo'), `la ficha marca «Por revisar» el que perdió su visto bueno (${await porRevisar.count()})`)
    if ((await porRevisar.count()) > 0) await porRevisar.first().locator('xpath=ancestor::ul[1]').screenshot({ path: join(CAPTURAS, 'ficha-por-revisar-1440.png') })
    // En la pestaña de antes, el visto bueno al que cambió no entra y lo dice.
    await vieja.getByRole('button', { name: `Visto bueno de ${descCambia}`, exact: true }).first().click()
    const avisoViejo = vieja.getByRole('alert').filter({ hasText: 'cambió mientras lo mirabas' })
    await avisoViejo.waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await avisoViejo.count()) === 1, 'desde la pestaña de antes, el visto bueno al accesorio que cambió no entra y lo dice')
    const sigue = await consulta('select verificado from public.ot_accesorios where id = $1', [cambiado?.id])
    comprobar(sigue[0]?.verificado === false, 'y en la base sigue sin visto bueno')
    // Con la pantalla al día sí entra, y deja de decir «Por revisar».
    await recargar(pagina)
    await pagina.getByRole('button', { name: `Visto bueno de ${despues.find((d) => d.id === idVb)?.descripcion}`, exact: true }).first().click()
    await pagina.locator('[data-por-revisar]').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
    const vbOtraVez = await consulta('select verificado, vuelve_a_revisarse_desde from public.ot_accesorios where id = $1', [idVb])
    comprobar(vbOtraVez[0]?.verificado === true && vbOtraVez[0]?.vuelve_a_revisarse_desde === null && (await pagina.locator('[data-por-revisar]').count()) === 0,
      'con la pantalla al día, el visto bueno vuelve a entrar y la ficha deja de decir «Por revisar»')
    comprobar(errores.length === 0, `[1440] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  const losFrentes = await frentes(cambio.id)
  console.log(`  frentes: ${losFrentes.map((f) => f.frente).join(', ')}`)
  comprobar(['ALMACEN', 'DISENO'].every((f) => losFrentes.some((x) => x.frente === f)), 'se alinean al menos Almacén y Diseño')

  // 3. Almacén: «Te toca», el aviso y su «Enterado».
  {
    const { pagina, contexto, errores } = await entrar(ALMACEN, CELULAR)
    await abrir(pagina, `${BASE}/`)
    const fila = pagina.locator('a', { hasText: /cambios? de accesorios de (una )?OT esper/ })
    comprobar((await fila.count()) >= 1, 'Almacén lo tiene en «Te toca»')
    await abrir(pagina, `${BASE}/avisos/cambio-de-accesorios/${cambio.id}`)
    comprobar((await pagina.locator('[data-agregado]').count()) === 1 && (await pagina.locator('[data-quitado]').count()) === 1 && (await pagina.locator('[data-cambiado]').count()) === 2, 'el aviso dice lo agregado, lo quitado y lo cambiado')
    comprobar((await pagina.locator('[data-cambiado]').filter({ hasText: 'hay que volver a dárselo en la ficha de taller' }).count()) === 1, 'y cuál tenía visto bueno y hay que volver a revisar')
    // Almacén no ve la OT: no se le ofrece un enlace que lo mande a «Sin permiso».
    const aLaFicha = pagina.locator('a[data-ver-la-ficha]')
    if (await aLaFicha.count()) {
      await aLaFicha.click()
      await pagina.waitForLoadState('load')
      await quieta(pagina)
      comprobar(!pagina.url().includes('/sin-permiso'), `el enlace a la OT no lleva a «Sin permiso» (${new URL(pagina.url()).pathname})`)
      await pagina.goBack({ waitUntil: 'load' })
      await quieta(pagina)
    }
    comprobar((await seSaleDeCostado(pagina)) <= 0, `[390] el aviso cabe (${await seSaleDeCostado(pagina)} px)`)
    await pagina.screenshot({ path: join(CAPTURAS, 'aviso-cambio-de-accesorios-390.png'), fullPage: true })
    await pagina.locator('[data-marcar-enterado]').click()
    await pagina.locator('[data-enterado]').first().waitFor({ timeout: 20000 })
    const almacen = (await frentes(cambio.id)).find((f) => f.frente === 'ALMACEN')
    comprobar(Boolean(almacen?.enterado_en), 'Almacén quedó enterado en la base')
    comprobar(errores.length === 0, `[Almacén] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 4. Diseño: la franja en ámbar en la OT, y marca ahí.
  {
    const { pagina, contexto, errores } = await entrar(DISENO, MONITOR)
    await abrir(pagina, `${BASE}/ordenes/${ot.id}`)
    const franja = pagina.locator('[data-franja-cambio-de-accesorios]')
    comprobar((await franja.getAttribute('data-me-toca')) === '', 'a Diseño la franja le sale en ámbar')
    const enLaFranja = await franja.innerText()
    comprobar(enLaFranja.includes('BARRA ANTIEMPOTRAMIENTO (1 unid)'), 'y dice lo que se agregó, en mayúsculas')
    comprobar(enLaFranja.includes('perdió el visto bueno: hay que volver a dárselo en la ficha de taller') && /→ 2 /.test(enLaFranja), `y lo que cambió, con lo de antes y lo de ahora («${enLaFranja.slice(0, 300)}»)`)
    comprobar((await franja.getByRole('link', { name: 'Ver el detalle y quién se alineó' }).count()) === 1, 'su enlace lleva al detalle y a quién se alineó')
    await franja.screenshot({ path: join(CAPTURAS, 'franja-de-diseno-1440.png') })
    await franja.locator('[data-marcar-enterado]').click()
    await franja.locator('[data-enterado]').waitFor({ timeout: 20000 })
    comprobar(Boolean((await frentes(cambio.id)).find((f) => f.frente === 'DISENO')?.enterado_en), 'Diseño quedó enterado en la base')
    comprobar(errores.length === 0, `[Diseño] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 5. Supervisión de Producción, en el seguimiento del código.
  if (ot.codigo_interno && losFrentes.some((f) => f.frente.startsWith('SUPERVISION'))) {
    const { pagina, contexto, errores } = await entrar(SUP_PRD, CELULAR)
    await abrir(pagina, `${BASE}/seguimiento/codigo?codigo=${encodeURIComponent(ot.codigo_interno)}`)
    const franja = pagina.locator('[data-franja-cambio-de-accesorios]')
    comprobar((await franja.count()) === 1, 'Supervisión ve la franja en el seguimiento del código')
    await pagina.screenshot({ path: join(CAPTURAS, 'franja-seguimiento-390.png'), fullPage: false })
    if ((await franja.getAttribute('data-me-toca')) === '') {
      await franja.locator('[data-marcar-enterado]').click()
      await franja.locator('[data-enterado]').waitFor({ timeout: 20000 })
    }
    comprobar(Boolean((await frentes(cambio.id)).find((f) => f.frente.startsWith('SUPERVISION') && f.enterado_en)), 'Supervisión quedó enterada en la base')
    comprobar(errores.length === 0, `[Supervisión] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }

  // 6. Ventas no entra a «Cambiar accesorios».
  {
    const { pagina, contexto } = await entrar(VENTAS, MONITOR)
    await abrir(pagina, `${BASE}/ordenes/${ot.id}/cambiar-accesorios`)
    comprobar((await pagina.locator('[data-cambiar-accesorios-form]').count()) === 0, `Ventas no entra a «Cambiar accesorios» (${new URL(pagina.url()).pathname})`)
    await contexto.close()
  }

  // 7. Si el visto bueno es lo único que el taller registró, no se cambia por
  // aquí (la OT volvería a «Aprobada»); y el visto bueno entra también al
  // accesorio que se escribió en dos renglones. En otra OT, aprobada y sin
  // nada del taller.
  const [unica] = await consulta(
    `select o.id, o.numero, un.codigo_interno from public.ot_emitidas_en_sistema e
       join public.ordenes_trabajo o on o.id = e.orden_id join public.unidades un on un.id = o.unidad_id
      where o.estado = 'APROBADA' and o.id <> $1
        and (select count(*) from public.ot_accesorios a where a.orden_id = o.id) >= 2
        and not exists (select 1 from public.ot_accesorios a where a.orden_id = o.id and a.verificado)
        and not exists (select 1 from public.reportes_diarios r where r.codigo_interno = un.codigo_interno)
        and not exists (select 1 from public.ot_cambios_de_accesorios c where c.orden_id = o.id)
      order by o.numero limit 1`,
    [ot.id],
  )
  comprobar(Boolean(unica), 'hay otra OT aprobada, sin nada del taller, para el paso 7')
  if (unica) {
    console.log(`  paso 7 con la OT ${unica.numero}`)
    const { pagina, contexto, errores } = await entrar(ADMINISTRACION, MONITOR)
    const urlFicha = unica.codigo_interno ? `${BASE}/codigos-internos/detalle?codigo=${encodeURIComponent(unica.codigo_interno)}&vista=ficha` : `${BASE}/ordenes/${unica.id}?vista=ficha`
    const [primero, segundo] = await consulta('select id, descripcion from public.ot_accesorios where orden_id = $1 order by orden limit 2', [unica.id])
    // El segundo, escrito en dos renglones (como puede venir de la emisión).
    await consulta(`set session_replication_role = replica`)
    await consulta(`update public.ot_accesorios set descripcion = $2 where id = $1`, [segundo.id, `${segundo.descripcion}\nreforzado`])
    await consulta(`set session_replication_role = origin`)
    await abrir(pagina, urlFicha)
    await pagina.getByRole('button', { name: `Visto bueno de ${primero.descripcion}`, exact: true }).first().click()
    const esperar = async (sql, valores, cond, ms = 15000) => {
      const hasta = Date.now() + ms
      let filas = await consulta(sql, valores)
      while (!cond(filas) && Date.now() < hasta) {
        await pagina.waitForTimeout(300)
        filas = await consulta(sql, valores)
      }
      return filas
    }
    const [conVb] = await esperar('select verificado from public.ot_accesorios where id = $1', [primero.id], (f) => f[0]?.verificado)
    const [estado1] = await consulta('select estado from public.ordenes_trabajo where id = $1', [unica.id])
    comprobar(conVb?.verificado && estado1?.estado === 'EN_PROCESO', `el visto bueno en la ficha pone la OT en proceso (${estado1?.estado})`)
    // Con dos renglones: el navegador manda «\r\n», y el visto bueno entra igual.
    await pagina.getByRole('button', { name: /^Visto bueno de .*reforzado$/ }).first().click()
    const [vb2] = await esperar('select verificado from public.ot_accesorios where id = $1', [segundo.id], (f) => f[0]?.verificado)
    comprobar(vb2?.verificado === true, 'el visto bueno entra también al accesorio escrito en dos renglones')
    await pagina.getByRole('button', { name: /^Visto bueno de .*reforzado$/ }).first().click()
    await esperar('select verificado from public.ot_accesorios where id = $1', [segundo.id], (f) => f[0]?.verificado === false)
    // Ahora cambiar el único visto bueno: no entra, y la OT sigue en proceso.
    await abrir(pagina, `${BASE}/ordenes/${unica.id}/cambiar-accesorios`)
    await pagina.locator('[data-cambiar-accesorios-form]').waitFor({ timeout: 30000 })
    await pagina.locator('#cambio-motivo').fill('Prueba del banco: cambia el único visto bueno')
    // Una cantidad distinta de la que tiene, para que de verdad haya un cambio que enviar.
    const cantidadVb = pagina.locator('[data-accesorio-del-cambio="vobo"]').first().locator('input[inputmode="decimal"]')
    await cantidadVb.fill(String(Math.floor(Number((await cantidadVb.inputValue()) || '1')) + 1))
    comprobar((await pagina.locator('[data-accesorio-del-cambio="cambia"]').count()) === 1, 'el único visto bueno aparece como «Cambia» antes de guardar')
    await pagina.locator('[data-guardar-cambio]').click()
    const rechazo = pagina.locator('[data-cambiar-accesorios-form] [role="alert"]').filter({ hasText: 'es lo único que el taller registró' })
    await rechazo.waitFor({ timeout: 30000 }).catch(() => {})
    comprobar((await rechazo.count()) === 1, `cambiar el único visto bueno no entra y lo dice (${(await pagina.locator('[data-cambiar-accesorios-form] [role="alert"]').allInnerTexts()).join(' | ')})`)
    const [estado2] = await consulta('select estado from public.ordenes_trabajo where id = $1', [unica.id])
    const [sinCambio] = await consulta('select count(*)::int as n from public.ot_cambios_de_accesorios where orden_id = $1', [unica.id])
    const [sigueVb] = await consulta('select verificado from public.ot_accesorios where id = $1', [primero.id])
    comprobar(estado2?.estado === 'EN_PROCESO' && sinCambio.n === 0 && sigueVb?.verificado, `y en la base nada cambió: la OT en proceso, sin cambio, con su visto bueno (${estado2?.estado}, ${sinCambio.n})`)
    comprobar(errores.length === 0, `[paso 7] sin errores de consola (${errores.join(' | ')})`)
    await contexto.close()
  }
} finally {
  await navegador.close()
  await base.end()
}

if (fallas.length) {
  console.error(`\n${fallas.length} fallas.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
