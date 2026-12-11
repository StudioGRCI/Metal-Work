/**
 * El código interno se sugiere al cargar la OT (observaciones de
 * Administración, pedido 9, 2026-12-11), con clic real y la cuenta del puesto
 * (nunca ADMIN):
 *
 *   1. Gerencia aprueba dos cotizaciones (con su sesión y el RLS puesto): una
 *      de una carrocería que ya tiene código y otra que nunca tuvo.
 *   2. Administración, en el monitor, abre «Dar código y cargar la OT» de la
 *      primera: el campo nace con el código que da la base para su puesto
 *      (las partes del último código de esa carrocería y el correlativo que
 *      sigue), y lo dice debajo.
 *   3. Escribe la categoría con cero y el correlativo con guion bajo: la línea
 *      ámbar dice qué corregir; «Volver al sugerido» lo repone y la línea se
 *      calla.
 *   4. La segunda nace vacía y dice que no hay código anterior y el
 *      correlativo que sigue.
 *   5. Mientras la ventana está abierta, otra unidad toma ese código (otra
 *      pestaña): «Guardar» se rechaza junto al campo con el correlativo que
 *      sigue, también la segunda vez sin tocar nada; la línea pasa al sugerido
 *      de ahora y «Volver al sugerido» lo pone, con el cursor en el campo. Si
 *      ese correlativo lo toma otra carrocería, también se rechaza, y el mismo
 *      código escrito con guion también. No entra ninguna OT ni queda el PDF
 *      suelto.
 *   6. En el teléfono (390) nada se sale de costado; capturas en 390 y 1440.
 *
 * No carga ninguna OT. Deja las dos cotizaciones como estaban, quita la unidad
 * que puso y los avisos que la aprobación dejó.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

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

/** Corre `sql` con la sesión de la cuenta y el RLS puesto, y confirma. */
async function comoCuenta(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [{ id }] = await consulta('select id from public.usuarios where correo = $1', [correo])
    await consulta(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [
      id,
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ])
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

// La carrocería con el último código bien formado del banco, y dos cotizaciones por revisar sin OT.
const [conHistoria] = await consulta(
  `select c.tipo_carroceria_id as id, u.codigo_interno
     from public.ordenes_trabajo o
     join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
     join public.unidades u on u.id = o.unidad_id
    where o.estado <> 'ANULADA' and u.codigo_interno ~ '^[A-Z]{2,4}_(CM|SR)_[NO][1-4]_[0-9]{1,2}_[0-9]{2}/[0-9]+$'
    order by u.creado_en desc limit 1`,
)
const porRevisar = await consulta(
  `select c.id, c.numero, c.estado, c.tipo_carroceria_id, c.revisado_por, c.revisado_en::text, c.version, c.actualizado_en::text, c.observacion, c.cliente_id
     from public.cotizaciones_pdf c
     join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
    where c.estado = 'POR_REVISAR' and c.archivada_en is null and coalesce(c.cantidad_unidades, 1) = 1
      and not exists (select 1 from public.ordenes_trabajo o where o.cotizacion_pdf_id = c.id)
      and not exists (select 1 from public.ordenes_trabajo o join public.cotizaciones_pdf c2 on c2.id = o.cotizacion_pdf_id
                       where c2.tipo_carroceria_id = c.tipo_carroceria_id and o.estado <> 'ANULADA')
      and coalesce(tc.tipo_unidad::text, '') = ''
    order by c.creado_en limit 2`,
)
if (!conHistoria || porRevisar.length < 2) throw new Error('El banco no tiene una carrocería con código y dos cotizaciones por revisar sin OT: rehazlo con preparar.sh.')
const [primera, segunda] = porRevisar
const [{ ahora: inicio }] = await consulta('select clock_timestamp()::text as ahora')
const [{ a: unidadDeOtraPestana, b: unidadDeOtraCarroceria }] = await consulta('select gen_random_uuid() as a, gen_random_uuid() as b')

async function dejarComoEstaban() {
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await consulta('delete from public.unidades where id = any($1::uuid[])', [[unidadDeOtraPestana, unidadDeOtraCarroceria]])
  // Lo que la aprobación de esta corrida dejó en la auditoría.
  await consulta(`delete from public.audit_log where creado_en >= $1::timestamptz and tabla = 'cotizaciones_pdf' and registro_id = any($2::uuid[])`, [
    inicio,
    porRevisar.map((c) => c.id),
  ])
  // Los avisos que dejó la aprobación de esta corrida.
  await consulta(`delete from public.notificaciones where creado_en >= $1::timestamptz and origen_id = any($2::uuid[])`, [
    inicio,
    porRevisar.map((c) => c.id),
  ])
  for (const c of porRevisar) {
    await consulta(
      `update public.cotizaciones_pdf set estado = $2, tipo_carroceria_id = $3, revisado_por = $4, revisado_en = $5::timestamptz,
              version = $6, actualizado_en = $7::timestamptz, observacion = $8 where id = $1`,
      [c.id, c.estado, c.tipo_carroceria_id, c.revisado_por, c.revisado_en, c.version, c.actualizado_en, c.observacion],
    )
  }
  await base.query('commit')
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 900 }

async function entrar(correo, viewport = MONITOR) {
  const movil = viewport.width < 500
  const contexto = await navegador.newContext({ viewport, isMobile: movil, hasTouch: movil, deviceScaleFactor: 2, timezoneId: 'America/Lima' })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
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

/** Abre la ventana de la cotización desde su tarjeta. */
async function abrirVentana(pagina, cot) {
  await pagina.goto(`${BASE}/cotizaciones/pdf?q=${encodeURIComponent(cot.numero)}`, { waitUntil: 'networkidle' })
  const tarjeta = pagina.locator(`li[id="${cot.id}"]`)
  await tarjeta.getByRole('button', { name: 'Dar código y cargar la OT' }).click()
  const campo = pagina.locator('#eo-codigo-interno')
  await campo.waitFor({ state: 'visible', timeout: 15000 })
  return campo
}

try {
  // 1. La primera pasa a ser de la carrocería con código, y Gerencia aprueba las dos.
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await consulta('update public.cotizaciones_pdf set tipo_carroceria_id = $2 where id = $1', [primera.id, conHistoria.id])
  await base.query('commit')
  const aprobadas = await comoCuenta(
    'gerencia.local@metalwork.test',
    `update public.cotizaciones_pdf set estado = 'APROBADA' where id = any($1::uuid[]) returning id`,
    [[primera.id, segunda.id]],
  )
  comprobar(aprobadas.length === 2, `Gerencia aprueba las dos cotizaciones con su sesión (${aprobadas.length} filas)`)

  // Lo que la base da a Administración, con su sesión.
  const sugeridas = await comoCuenta(
    'administracion.local@metalwork.test',
    'select * from public.codigos_internos_sugeridos($1::uuid[])',
    [[primera.id, segunda.id]],
  )
  const deLaPrimera = sugeridas.find((s) => s.cotizacion === primera.id)
  const deLaSegunda = sugeridas.find((s) => s.cotizacion === segunda.id)
  const partes = /^([A-Z]{2,4}_(?:CM|SR)_[NO][1-4]_[0-9]{1,2})_/.exec(conHistoria.codigo_interno)[1]
  comprobar(
    deLaPrimera?.sugerido?.startsWith(`${partes}_${deLaPrimera.anio}/`) && deLaPrimera.de_donde === 'ANTERIOR',
    `la base sugiere ${deLaPrimera?.sugerido} a partir de ${conHistoria.codigo_interno}`,
  )
  comprobar(deLaSegunda?.sugerido === null && deLaSegunda?.de_donde === 'NINGUNO', `sin código anterior no hay código entero (${deLaSegunda?.de_donde})`)

  // 2. Administración en el monitor.
  const oficina = await entrar('administracion.local@metalwork.test')
  const { pagina } = oficina
  let campo = await abrirVentana(pagina, primera)
  comprobar((await campo.inputValue()) === deLaPrimera.sugerido, `el campo nace con ${await campo.inputValue()}`)
  const linea = pagina.locator('[data-codigo-sugerido]')
  comprobar((await linea.innerText()).includes(`Sugerido: ${deLaPrimera.sugerido}`), `debajo dice «${await linea.innerText()}»`)
  comprobar((await pagina.locator('[data-volver-al-sugerido]').count()) === 0, 'sin cambios no ofrece «Volver al sugerido»')
  const describe = await campo.getAttribute('aria-describedby')
  comprobar(describe?.includes(`eo-sugerido-${primera.id}`), 'el lector oye la sugerencia al llegar al campo')
  await pagina.screenshot({ path: join(CAPTURAS, 'codigo-sugerido-1440.png') })

  // 3. Lo mal escrito se avisa, y se vuelve al sugerido.
  const forma = pagina.locator('[data-forma-del-codigo]')
  comprobar((await forma.innerText()).trim() === '', 'con el sugerido no hay aviso de forma')
  const conCero = deLaPrimera.sugerido.replace(/_O([1-4])_/, '_0$1_')
  await campo.fill(conCero)
  comprobar((await forma.innerText()).includes('letra O'), `«${conCero}» avisa: ${await forma.innerText()}`)
  await pagina.screenshot({ path: join(CAPTURAS, 'codigo-con-cero-1440.png') })
  const conGuion = deLaPrimera.sugerido.replace('/', '_')
  await campo.fill(conGuion)
  comprobar((await forma.innerText()).includes('barra'), `«${conGuion}» avisa: ${await forma.innerText()}`)
  comprobar((await forma.getAttribute('role')) === 'status', 'el aviso de forma es una región que se anuncia')
  await pagina.locator('[data-volver-al-sugerido]').click()
  comprobar((await campo.inputValue()) === deLaPrimera.sugerido && (await forma.innerText()).trim() === '', '«Volver al sugerido» lo repone y el aviso se calla')
  comprobar(await campo.evaluate((e) => e === document.activeElement), 'el cursor sigue en el campo tras «Volver al sugerido»')
  const deDonde = await linea.innerText()
  comprobar(deDonde.includes(`sale de ${conHistoria.codigo_interno}`), `la línea dice de qué código sale: «${deDonde}»`)
  await campo.fill('PL')
  comprobar((await forma.innerText()).trim() === '', 'a medio escribir («PL») no avisa nada')
  await campo.fill(deLaPrimera.sugerido.replace(/\/\d+$/, '/9999'))
  comprobar((await forma.innerText()).includes('se saltan números'), `un correlativo de más avisa: ${await forma.innerText()}`)
  await campo.fill(deLaPrimera.sugerido.replace('_SR_', '_CM_'))
  await pagina.locator('#eo-tipo').selectOption('SEMIRREMOLQUE')
  comprobar((await forma.innerText()).includes('CM (carrocería montada)'), `CM con tipo semirremolque avisa: ${await forma.innerText()}`)
  await pagina.locator('#eo-tipo').selectOption('CARROCERIA_MONTADA')
  await campo.fill('PLA_CM_1_26/30')
  await campo.blur()
  comprobar((await forma.innerText()).trim() === '', 'un código de la casa sin categoría (PLA_CM_1_26/30) no avisa')
  await pagina.keyboard.press('Escape')

  // Al volver a abrir, nace otra vez con el sugerido.
  campo = await abrirVentana(pagina, primera)
  comprobar((await campo.inputValue()) === deLaPrimera.sugerido, 'al volver a abrir nace otra vez con el sugerido')
  await pagina.keyboard.press('Escape')

  // 4. La segunda: vacía, con el correlativo que sigue.
  campo = await abrirVentana(pagina, segunda)
  comprobar((await campo.inputValue()) === '', 'la cotización sin código anterior nace vacía')
  const texto = await pagina.locator('[data-codigo-sugerido]').innerText()
  comprobar(
    texto.includes('no tiene un código anterior') && texto.includes(`/${deLaSegunda.siguiente}`),
    `y dice «${texto}»`,
  )
  await pagina.screenshot({ path: join(CAPTURAS, 'codigo-sin-anterior-1440.png') })
  await pagina.keyboard.press('Escape')

  // 5. Otra pestaña toma el correlativo mientras la ventana está abierta.
  campo = await abrirVentana(pagina, primera)
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await consulta('insert into public.unidades (id, cliente_id, codigo_interno) values ($1, $2, $3)', [
    unidadDeOtraPestana,
    primera.cliente_id,
    deLaPrimera.sugerido,
  ])
  await base.query('commit')
  const pdf = join(CAPTURAS, 'OT-PRUEBA-CODIGO.pdf')
  writeFileSync(pdf, '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')
  await pagina.locator(`#aprobar-pdf-${primera.id}`).setInputFiles(pdf)
  await pagina.locator('#eo-numero').fill('99460')
  await pagina.locator('#eo-tipo').selectOption('SEMIRREMOLQUE')
  await campo.fill(deLaPrimera.sugerido)
  const otAntes = Number((await consulta('select count(*) from public.ordenes_trabajo'))[0].count)
  await pagina.getByRole('button', { name: 'Guardar código y OT' }).click()
  const guardar = pagina.getByRole('button', { name: 'Guardar código y OT' })
  /** Espera el rechazo de «ya no está libre» que menciona `texto`. */
  async function rechazoCon(texto) {
    const r = pagina.locator('[role="alert"]', { hasText: texto })
    await r.waitFor({ timeout: 30000 })
    return r.innerText()
  }
  let textoRechazo = await rechazoCon('ya no está libre')
  const siguienteAhora = deLaPrimera.sugerido.replace(/\/(\d+)$/, (_, n) => `/${Number(n) + 1}`)
  comprobar(textoRechazo.includes(`El correlativo que sigue es /${deLaPrimera.siguiente + 1}`), `«Guardar» con el código tomado se rechaza: ${textoRechazo}`)
  comprobar((await campo.getAttribute('aria-invalid')) === 'true', 'el rechazo va junto al campo del código')
  await pagina.locator('[data-codigo-sugerido]', { hasText: siguienteAhora }).waitFor({ timeout: 15000 })
  comprobar(true, `la línea pasa al sugerido de ahora (${siguienteAhora})`)
  // Otra vez, sin tocar nada: sigue sin entrar.
  await pagina.waitForTimeout(500)
  await guardar.click()
  await pagina.waitForTimeout(3000)
  textoRechazo = await rechazoCon('ya no está libre')
  comprobar(Number((await consulta('select count(*) from public.ordenes_trabajo'))[0].count) === otAntes, `el segundo «Guardar» sin tocar nada tampoco entra: ${textoRechazo}`)
  await pagina.locator('[data-volver-al-sugerido]').click()
  comprobar((await campo.inputValue()) === siguienteAhora, `«Volver al sugerido» pone ${await campo.inputValue()}`)
  comprobar(await campo.evaluate((e) => e === document.activeElement), 'y el cursor queda en el campo del código')
  // Otra carrocería toma ese correlativo del año.
  const deOtraCarroceria = `QAP_CM_N3_1_${deLaPrimera.anio}/${deLaPrimera.siguiente + 1}`
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await consulta('insert into public.unidades (id, cliente_id, codigo_interno) values ($1, $2, $3)', [unidadDeOtraCarroceria, primera.cliente_id, deOtraCarroceria])
  await base.query('commit')
  await guardar.click()
  textoRechazo = await rechazoCon(`lo tiene ${deOtraCarroceria}`)
  comprobar(textoRechazo.includes(`/${deLaPrimera.siguiente + 2}`), `el mismo correlativo con otra carrocería también se rechaza: ${textoRechazo}`)
  // El mismo código tomado, escrito con guion en vez de barra.
  const conGuionTomado = deLaPrimera.sugerido.replace('/', '-')
  await campo.fill(conGuionTomado)
  // Sale del campo con el mismo clic: el aviso de la forma no corre el botón.
  const antesDelClic = await guardar.boundingBox()
  await campo.blur()
  const despuesDelClic = await guardar.boundingBox()
  comprobar(antesDelClic.y === despuesDelClic.y, `«Guardar» no se mueve al salir del campo (${antesDelClic.y} → ${despuesDelClic.y})`)
  await campo.focus()
  await guardar.click()
  textoRechazo = await rechazoCon(`El código ${conGuionTomado} ya no está libre`)
  comprobar(textoRechazo.includes(`lo tiene ${deLaPrimera.sugerido}`), `con guion también se rechaza: ${textoRechazo}`)
  const otDespues = Number((await consulta('select count(*) from public.ordenes_trabajo'))[0].count)
  comprobar(otDespues === otAntes, `no entró ninguna OT (${otAntes} → ${otDespues})`)
  await pagina.waitForTimeout(1500)
  const sueltos = await consulta(
    `select name from storage.objects where bucket_id = 'adjuntos-ot' and created_at >= $1::timestamptz
        and not exists (select 1 from public.ot_adjuntos a where a.ruta_storage = name)`,
    [inicio],
  )
  comprobar(sueltos.length === 0, `no quedó el PDF suelto (${sueltos.map((x) => x.name).join(', ')})`)
  await pagina.screenshot({ path: join(CAPTURAS, 'codigo-tomado-1440.png') })
  await pagina.keyboard.press('Escape')
  // Al cerrar, el sugerido se pone al día: vuelta a abrir no ofrece el código tomado.
  const yaLibre = deLaPrimera.sugerido.replace(/\/(\d+)$/, `/${deLaPrimera.siguiente + 2}`)
  let reabierto = ''
  // Sin volver a cargar la página: la tarjeta que queda es la misma.
  for (let i = 0; i < 20 && reabierto !== yaLibre; i++) {
    await pagina.waitForTimeout(500)
    await pagina.locator(`li[id="${primera.id}"]`).getByRole('button', { name: 'Dar código y cargar la OT' }).click()
    await campo.waitFor({ state: 'visible', timeout: 15000 })
    reabierto = await campo.inputValue()
    await pagina.keyboard.press('Escape')
  }
  comprobar(reabierto === yaLibre, `cerrada tras el rechazo y vuelta a abrir, nace con ${reabierto} (el libre: ${yaLibre})`)
  comprobar(oficina.errores.length === 0, `sin errores de consola en el monitor (${oficina.errores.join(' | ')})`)
  await oficina.contexto.close()
  await base.query('begin')
  await base.query('set local session_replication_role = replica')
  await consulta('delete from public.unidades where id = any($1::uuid[])', [[unidadDeOtraPestana, unidadDeOtraCarroceria]])
  await base.query('commit')

  // 6. En el teléfono.
  const celular = await entrar('administracion.local@metalwork.test', CELULAR)
  campo = await abrirVentana(celular.pagina, primera)
  comprobar((await campo.inputValue()) === deLaPrimera.sugerido, 'en el teléfono también nace con el sugerido')
  await campo.fill(conCero)
  const sobra = await celular.pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `en 390 nada se sale de costado (${sobra} px)`)
  const boton = await celular.pagina.locator('[data-volver-al-sugerido]').boundingBox()
  comprobar((boton?.height ?? 0) >= 44, `«Volver al sugerido» mide ${boton?.height} px de alto para el dedo`)
  await celular.pagina.locator('[data-codigo-sugerido]').scrollIntoViewIfNeeded()
  await celular.pagina.screenshot({ path: join(CAPTURAS, 'codigo-sugerido-390.png') })
  comprobar(celular.errores.length === 0, `sin errores de consola en el teléfono (${celular.errores.join(' | ')})`)
  await celular.contexto.close()
} finally {
  await dejarComoEstaban()
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
