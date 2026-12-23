/**
 * Clic real sobre «Reglas entre áreas» (plan «áreas conectadas pero
 * independientes», entrega 7: las reglas a la vista).
 *
 *   1. Gerencia llega desde «Entre áreas» con «Las reglas» y ve las reglas que
 *      tiene la base, cada una con su modo de hoy; los filtros por modo cuentan
 *      lo mismo que la base y la búsqueda filtra; el historial de una regla
 *      cambiada dice de qué a qué y quién. La 24 (Tesorería espera a
 *      Contabilidad) ya avisa, desde la migración 20270112100000. No tiene
 *      ningún «Cambiar modo», y en Configuración ve la tarjeta que lleva a las
 *      reglas.
 *   2. Contabilidad y Diseño (sin `entre_areas.ver`) no entran: van a
 *      /sin-permiso. Diseño, que entra a Configuración, no ve la tarjeta.
 *   3. Quien administra el sistema (la decisión 6 del plan lo deja solo a él)
 *      cambia una regla que avisa a «Frena» con su motivo: el botón se apaga
 *      mientras no cambie nada, tres toques dejan un solo cambio, la fila y la
 *      base dicen «Frena», el historial guarda el motivo con su puesto y su
 *      cuenta, y el candado vuelve a frenar (`entre_areas_deja_seguir` da no).
 *      Después la devuelve a «Avisa». Una regla que espera cambia sus días y
 *      vuelve a los de antes.
 *   4. En el teléfono (390) nada se sale de la pantalla. Capturas en 390 y 1440.
 *
 * Solo en el banco. Al terminar, las reglas vuelven a su modo y el historial
 * que dejó esta corrida (motivos que empiezan por «Sonda 7 <corrida>:») se quita, también
 * si falla: en el banco, con `session_replication_role = replica`, porque la
 * base no deja borrarlo.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS y BANCO_CORREO, la cuenta del administrador: sin
 * ella, la que dejó preparar.sh (la ADMIN que entra con BANCO_CLAVE).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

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

const RUTA = '/configuracion/reglas-entre-areas'
const QUE_AVISA = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA'
const QUE_ESPERA = 'PEDIDO_VALIDADO_PARA_ALMACEN'
// Una marca por corrida: la limpieza quita solo lo de esta, no lo de otra que
// corra a la vez contra el mismo banco.
const MARCA = `Sonda 7 ${Date.now().toString(36)}:`

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
const errores = []
const afirmar = (condicion, mensaje) => {
  if (condicion) console.log(`  ok    ${mensaje}`)
  else {
    console.log(`  FALLA ${mensaje}`)
    fallas.push(mensaje)
  }
}
// La cuenta del administrador que preparó el banco. Su correo no se escribe en el registro.
const ADMIN =
  process.env.BANCO_CORREO ??
  (
    await consulta(
      `select u.correo from public.usuarios u join public.roles r on r.id = u.rol_id join auth.users a on a.id = u.id
        where r.codigo = 'ADMIN' and u.activo and a.encrypted_password = crypt($1, a.encrypted_password)
        order by u.creado_en limit 1`,
      [CLAVE],
    )
  )[0]?.correo
if (!ADMIN) {
  console.error('El banco no tiene una cuenta ADMIN que entre con BANCO_CLAVE: ponla en BANCO_CORREO o corre preparar.sh.')
  process.exit(1)
}
const correoDe = (puesto) => (puesto === 'admin' ? ADMIN : `${puesto}.local@metalwork.test`)

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, ancho = 1440) {
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${puesto}: ${String(e).slice(0, 300)}`))
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correoDe(puesto))
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await quieta(pagina)
  return { pagina, contexto }
}

/**
 * Quita lo que dejó esta corrida: el historial con su marca, su copia en la
 * auditoría (de las tablas de las reglas, desde que empezó) y el modo de las
 * dos reglas.
 */
async function limpiar(antes) {
  await base.query('begin')
  await base.query("set local session_replication_role = 'replica'")
  await base.query('delete from public.reglas_entre_areas_cambios where motivo like $1', [`${MARCA}%`])
  await base.query("delete from public.audit_log where id > $1 and tabla in ('reglas_entre_areas', 'reglas_entre_areas_cambios')", [auditoriaAntes])
  for (const r of antes) {
    await base.query('update public.reglas_entre_areas set modo = $2, dias_de_espera = $3 where codigo = $1', [r.codigo, r.modo, r.dias_de_espera])
  }
  await base.query('commit')
}

const auditoriaAntes = (await consulta('select coalesce(max(id), 0)::bigint as n from public.audit_log'))[0].n
const antes = await consulta('select codigo, modo, dias_de_espera from public.reglas_entre_areas where codigo = any($1)', [[QUE_AVISA, QUE_ESPERA]])
if (antes.find((r) => r.codigo === QUE_AVISA)?.modo !== 'AVISA' || antes.find((r) => r.codigo === QUE_ESPERA)?.modo !== 'ESPERA') {
  console.error('El banco no tiene las reglas como las deja la entrega 4: corre preparar.sh.')
  process.exit(1)
}
await limpiar(antes)

const reglas = await consulta('select codigo, modo from public.reglas_entre_areas')
const cuantas = (m) => reglas.filter((r) => r.modo === m).length

try {
  // 1. Gerencia consulta.
  console.log('1. Gerencia llega desde «Entre áreas» y consulta')
  {
    const { pagina, contexto } = await entrar('gerencia')
    await abrir(pagina, `${BASE}/entre-areas`)
    await pagina.getByRole('link', { name: 'Las reglas' }).click()
    await pagina.waitForURL((u) => u.pathname === RUTA, { timeout: 20000 })
    await pagina.locator('[data-regla]').first().waitFor()
    afirmar((await pagina.locator('[data-regla]').count()) === reglas.length, `ve las ${reglas.length} reglas de la base`)
    afirmar((await pagina.locator('[data-grupo-de-reglas]').count()) === 6, 'en los seis grupos del plan')
    afirmar((await pagina.locator('[data-cambiar-regla]').count()) === 0, 'sin ningún «Cambiar modo»')
    const encabezado = await pagina.locator('main').first().innerText()
    afirmar(encabezado.includes(`${reglas.length} reglas: ${cuantas('FRENA')} frenan`), 'el encabezado cuenta los modos como la base')
    const fila = pagina.locator(`[data-regla="${QUE_AVISA}"]`)
    afirmar((await fila.locator('[data-modo]').innerText()).trim() === 'Avisa', 'la regla que avisa dice «Avisa»')
    await fila.locator('[data-historial] summary').click()
    const historial = await fila.locator('[data-historial]').innerText()
    afirmar(/De Frena a Avisa/.test(historial) && historial.includes('Entrega del sistema'), 'su historial dice de qué a qué y que fue una entrega del sistema')
    afirmar((await pagina.locator('[data-distintas]').count()) === 0, 'con todas como se aprobaron, no hay aviso arriba')
    // La 24 frenaba hasta su entrega propia: es la 24A, el pago a cuenta por el RUC (migración 20270112100000).
    const la24 = pagina.locator('#regla-24')
    await la24.locator('[data-historial] summary').click()
    const fila24 = await la24.innerText()
    afirmar(
      (await la24.locator('[data-modo]').innerText()).trim() === 'Avisa' && !/Sigue en «Frena»|Distinto de lo aprobado/.test(fila24) && !fila24.includes('no se cambia desde aquí'),
      'la 24 ya dice «Avisa», como se aprobó, y sin la nota de que sigue frenando',
    )
    afirmar(/De Frena a Avisa/.test(fila24) && fila24.includes('Entrega 24A'), 'y su historial dice qué entrega la cambió')
    const sinPreparar = (await consulta(`select count(*)::int n from public.reglas_entre_areas where not gobernada and modo_aprobado <> 'FRENA'`))[0].n
    const notas = (await pagina.locator('main').first().innerText()).split('hasta que su propia entrega la prepare').length - 1
    afirmar(notas === sinPreparar, `la nota de «sigue hasta su entrega» sale en las ${sinPreparar} que la base todavía no gobierna (${notas})`)
    await pagina.evaluate(() => window.scrollTo(0, 0))
    await pagina.screenshot({ path: `${CAPTURAS}/reglas-gerencia-1440.png`, fullPage: false })

    await pagina.getByRole('group', { name: 'Modo de hoy' }).getByRole('link', { name: `Avisa (${cuantas('AVISA')})` }).click()
    await pagina.waitForURL((u) => u.searchParams.get('modo') === 'AVISA')
    await pagina.locator('[data-regla]').first().waitFor()
    afirmar((await pagina.locator('[data-regla]').count()) === cuantas('AVISA'), `«Avisa» deja las ${cuantas('AVISA')} que avisan`)
    await abrir(pagina, `${BASE}${RUTA}?q=almacen`)
    const conAlmacen = await pagina.locator('[data-regla]').count()
    afirmar(conAlmacen > 0 && conAlmacen < reglas.length, `la búsqueda sin tilde filtra (${conAlmacen} con «almacen»)`)

    await abrir(pagina, `${BASE}/configuracion`)
    afirmar((await pagina.locator('[data-reglas-entre-areas]').count()) === 1, 'en Configuración ve la tarjeta de las reglas')
    await contexto.close()
  }

  // 2. Los demás no entran.
  console.log('2. Sin «entre_areas.ver» no se entra')
  for (const puesto of ['contabilidad', 'diseno']) {
    const { pagina, contexto } = await entrar(puesto)
    await abrir(pagina, `${BASE}${RUTA}`)
    afirmar(new URL(pagina.url()).pathname === '/sin-permiso', `${puesto} va a /sin-permiso`)
    if (puesto === 'diseno') {
      await abrir(pagina, `${BASE}/configuracion`)
      afirmar(new URL(pagina.url()).pathname === '/configuracion', 'Diseño sí entra a Configuración')
      afirmar((await pagina.locator('[data-reglas-entre-areas]').count()) === 0, 'y no ve la tarjeta de las reglas')
    }
    await contexto.close()
  }

  // 3. El administrador cambia una regla, con motivo, y la devuelve.
  console.log('3. El administrador cambia una regla y la devuelve')
  {
    const { pagina, contexto } = await entrar('admin')
    await abrir(pagina, `${BASE}${RUTA}`)
    const gobernadas = (await consulta('select count(*)::int n from public.reglas_entre_areas where gobernada'))[0].n
    afirmar((await pagina.locator('[data-cambiar-regla]').count()) === gobernadas, `«Cambiar modo» en las ${gobernadas} que gobiernan su candado, y en ninguna otra`)

    const fila = pagina.locator(`[data-regla="${QUE_AVISA}"]`)
    const modosOfrecidos = async (filaDeRegla) => {
      await filaDeRegla.locator('[data-cambiar-regla]').click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor()
      const valores = await ventana.locator('input[name="modo"]').evaluateAll((rs) => rs.map((r) => r.value))
      await ventana.getByRole('button', { name: 'Cancelar' }).click()
      await ventana.waitFor({ state: 'detached' })
      return valores.join(',')
    }
    afirmar((await modosOfrecidos(fila)) === 'FRENA,AVISA', 'la que avisa ofrece solo «Frena» y «Avisa», lo aprobado')
    afirmar(
      (await modosOfrecidos(pagina.locator(`[data-regla="${QUE_ESPERA}"]`))) === 'FRENA,ESPERA',
      'la que espera ofrece solo «Frena» y «Espera»',
    )

    // La acción rechaza otro modo aunque el formulario se lo mande.
    {
      await fila.locator('[data-cambiar-regla]').click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor()
      // Se elige «Frena» y, ya escrito el motivo, se le cambia el valor en la
      // página: es lo que mandaría quien arma el envío a mano.
      await ventana.getByLabel(/^Frena/).check()
      await ventana.getByLabel('Por qué cambia').fill(`${MARCA} un modo que la pantalla no ofrece.`)
      await ventana.locator('input[name="modo"][value="FRENA"]').evaluate((r) => {
        r.value = 'SE_QUITA'
      })
      await ventana.getByRole('button', { name: 'Guardar el cambio' }).click()
      await ventana.getByText('el sistema está preparado solo para esos dos').waitFor({ timeout: 15000 })
      const [r] = await consulta('select modo from public.reglas_entre_areas where codigo = $1', [QUE_AVISA])
      afirmar(r.modo === 'AVISA', '«Se quita» mandado a mano se rechaza y la regla sigue en «Avisa»')
      await ventana.getByRole('button', { name: 'Cancelar' }).click()
      await ventana.waitFor({ state: 'detached' })
    }

    // Otra pestaña la cambió con esta ventana abierta: no se pisa.
    {
      await fila.locator('[data-cambiar-regla]').click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor()
      await base.query('begin')
      await base.query("set local session_replication_role = 'replica'")
      await base.query("update public.reglas_entre_areas set modo = 'FRENA' where codigo = $1", [QUE_AVISA])
      await base.query('commit')
      await ventana.getByLabel(/^Frena/).check()
      await ventana.getByLabel('Por qué cambia').fill(`${MARCA} desde una pestaña que no se puso al día.`)
      await ventana.getByRole('button', { name: 'Guardar el cambio' }).click()
      await ventana.getByText('La regla cambió desde que abriste la pantalla').waitFor({ timeout: 15000 })
      const n = (await consulta('select count(*)::int n from public.reglas_entre_areas_cambios where motivo like $1', [`${MARCA}%`]))[0].n
      afirmar(n === 0, 'con la regla cambiada en otra pestaña, no guarda nada y lo dice')
      await ventana.getByRole('button', { name: 'Cancelar' }).click()
      await ventana.waitFor({ state: 'detached' })
      await limpiar(antes)
      await recargar(pagina)
    }

    const cambiarA = async (modo, motivo, toques = 1, dias = null) => {
      await fila.locator('[data-cambiar-regla]').click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor()
      const guardar = ventana.getByRole('button', { name: 'Guardar el cambio' })
      afirmar(await guardar.isDisabled(), 'sin cambiar nada, «Guardar el cambio» está apagado')
      await ventana.getByLabel(new RegExp(`^${modo}`)).check()
      if (dias !== null) await ventana.getByLabel('Días hábiles de espera').fill(String(dias))
      await ventana.getByLabel('Por qué cambia').fill(motivo)
      for (let i = 0; i < toques; i++) await guardar.click({ force: true, noWaitAfter: true }).catch(() => {})
      await ventana.waitFor({ state: 'detached', timeout: 20000 })
    }

    const motivoFrena = `${MARCA} vuelve a frenar mientras se revisa la entrega de compras.`
    await cambiarA('Frena', motivoFrena, 3)
    await fila.locator('[data-modo]', { hasText: 'Frena' }).waitFor({ timeout: 15000 })
    const [regla] = await consulta('select modo from public.reglas_entre_areas where codigo = $1', [QUE_AVISA])
    afirmar(regla.modo === 'FRENA', 'la base dice «Frena»')
    const cambios = await consulta(
      `select c.modo_antes, c.modo_despues, c.cambiado_puesto, u.correo from public.reglas_entre_areas_cambios c
         left join public.usuarios u on u.id = c.cambiado_por where c.motivo = $1`,
      [motivoFrena],
    )
    afirmar(cambios.length === 1, 'tres toques dejan un solo cambio en el historial')
    afirmar(
      cambios[0]?.modo_antes === 'AVISA' && cambios[0]?.modo_despues === 'FRENA' && cambios[0]?.cambiado_puesto === 'Administrador del sistema' && cambios[0]?.correo === correoDe('admin'),
      'el historial guarda de qué a qué, el puesto y la cuenta',
    )
    const [candado] = await consulta('select public.entre_areas_deja_seguir($1, null, null, null, null, now(), null) as deja', [QUE_AVISA])
    afirmar(candado.deja === false, 'vuelta a «Frena», el candado vuelve a frenar como antes')
    await fila.locator('[data-historial] summary').click()
    afirmar((await fila.locator('[data-historial]').innerText()).includes(motivoFrena), 'la fila muestra el motivo en su historial')
    const numero = (await consulta('select numero from public.reglas_entre_areas where codigo=$1', [QUE_AVISA]))[0].numero
    const aviso = await pagina.locator('[data-distintas]').innerText()
    afirmar(
      aviso.startsWith('Una regla está distinta de lo aprobado') && aviso.includes(`Regla ${numero}:`),
      'arriba dice que la regla quedó distinta de lo aprobado, con su número y su nombre',
    )
    const alto = await pagina.locator('[data-distintas] a').evaluate((a) => a.getBoundingClientRect().height)
    afirmar(alto >= 44, `su enlace se toca con el dedo (${alto} px)`)
    await pagina.locator('[data-distintas] a').click()
    afirmar(new URL(pagina.url()).hash === `#regla-${numero}`, 'y el enlace baja a su fila')

    await cambiarA('Avisa', `${MARCA} vuelve a avisar como lo aprobó el plan.`)
    await fila.locator('[data-modo]', { hasText: 'Avisa' }).waitFor({ timeout: 15000 })
    afirmar((await consulta('select modo from public.reglas_entre_areas where codigo = $1', [QUE_AVISA]))[0].modo === 'AVISA', 'y vuelve a «Avisa»')

    const filaEspera = pagina.locator(`[data-regla="${QUE_ESPERA}"]`)
    const cambiarDias = async (dias, motivo) => {
      await filaEspera.locator('[data-cambiar-regla]').click()
      const ventana = pagina.getByRole('dialog')
      await ventana.waitFor()
      await ventana.getByLabel('Días hábiles de espera').fill(String(dias))
      await ventana.getByLabel('Por qué cambia').fill(motivo)
      await ventana.getByRole('button', { name: 'Guardar el cambio' }).click()
      await ventana.waitFor({ state: 'detached', timeout: 20000 })
      await filaEspera.locator('[data-modo]', { hasText: `Espera ${dias} días hábiles` }).waitFor({ timeout: 15000 })
    }
    await cambiarDias(3, `${MARCA} un día más de espera para validar.`)
    afirmar((await consulta('select dias_de_espera from public.reglas_entre_areas where codigo = $1', [QUE_ESPERA]))[0].dias_de_espera === 3, 'la que espera pasa a 3 días hábiles')
    await cambiarDias(2, `${MARCA} vuelve a los 2 días aprobados.`)
    afirmar((await consulta('select dias_de_espera from public.reglas_entre_areas where codigo = $1', [QUE_ESPERA]))[0].dias_de_espera === 2, 'y vuelve a 2')
    await contexto.close()
  }

  // 4. En el teléfono.
  console.log('4. En el teléfono')
  {
    const { pagina, contexto } = await entrar('gerencia', 390)
    await abrir(pagina, `${BASE}${RUTA}`)
    const sale = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    afirmar(sale <= 0, `a 390 px nada se sale de costado (${sale} px)`)
    const tarjetas = await pagina.locator('[data-grupo-de-reglas]').evaluateAll((ts) => ts.map((t) => t.scrollWidth - t.clientWidth))
    afirmar(tarjetas.every((x) => x <= 0), 'ninguna tarjeta se sale de su ancho')
    await pagina.screenshot({ path: `${CAPTURAS}/reglas-gerencia-390.png`, fullPage: false })
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('admin', 390)
    await abrir(pagina, `${BASE}${RUTA}`)
    await pagina.locator(`[data-regla="${QUE_AVISA}"] [data-cambiar-regla]`).click()
    await pagina.getByRole('dialog').waitFor()
    await pagina.screenshot({ path: `${CAPTURAS}/reglas-admin-ventana-390.png`, fullPage: false })
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('admin', 1440)
    await abrir(pagina, `${BASE}${RUTA}`)
    await pagina.locator(`[data-regla="${QUE_AVISA}"] [data-cambiar-regla]`).click()
    await pagina.getByRole('dialog').waitFor()
    await pagina.screenshot({ path: `${CAPTURAS}/reglas-admin-ventana-1440.png`, fullPage: false })
    await contexto.close()
  }
} finally {
  await limpiar(antes)
  await navegador.close()
  await base.end()
}

afirmar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`)
if (fallas.length) {
  console.log(`\n${fallas.length} fallas.`)
  process.exit(1)
}
console.log('\nTodo en orden.')
