/**
 * Clic real sobre lo que Almacén ingresa, cuenta y recibe de vuelta (punto 06 de
 * la supervisión del código del 2026-12-23, migraciones 20270106*). Con la cuenta
 * de cada puesto, nunca ADMIN, y mirando la base después de cada clic:
 *
 *   1. Almacén, en el monitor: el material con la unidad por confirmar sale en
 *      «Registrar ingreso», elige KG, escribe el precio con IGV y la base guarda
 *      la unidad confirmada y el precio sin IGV. Lo que ya se contó en UND no
 *      pasa a KG: lo dice y no entra.
 *   2. «Conteo físico»: avisa de lo registrado en otra unidad y confirma la que
 *      se elige, con 2.01 contados.
 *   3. La devolución ofrece todas las entregas del material —también la que salió
 *      con un código que se unió a él y tiene 120 salidas más nuevas de otros—,
 *      dice que no hay cuando no hay, y si no se pueden leer deja reintentar.
 *   4. Lo que dejó el conductor: 2.01 M entran.
 *   5. El conteo inicial en Excel: trae «UND por confirmar», lee 4.02 y lo confirma.
 *   6. La revisión de un RQ dice, antes de enviar, que lo contado en UND no se
 *      revisa en KG, también con el material que se elige para un insumo nuevo.
 *   7. Diseño: no retira un material con saldo y la fila dice por qué; y le llegó
 *      el aviso de que Almacén cambió la unidad de lo que está en su lista.
 *   8. Logística: corrige el precio que Almacén anotó a mano y el costeo lo usa;
 *      con una compra con OC, la ventana dice que esa manda.
 *   9. Si una lista no se puede leer, el kardex abre y lo dice, en vez de caerse.
 *  10. Lo mismo en el teléfono (390 px), sin que nada se salga.
 *
 * Siembra materiales propios (`PRB-U06-…`). La compra que valida queda recibida.
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_CHROMIUM.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import ExcelJS from 'exceljs'
import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  almacen: 'almacen.local@metalwork.test',
  logistica: 'logistica.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  conductor: 'conductor.local@metalwork.test',
  diseno: 'diseno.local@metalwork.test',
  requerimientos: 'requerimientos.local@metalwork.test',
}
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

/** Corre `sql` con la sesión de `correo`, con su rol y no como dueño de las tablas. */
async function como(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const [u] = await consulta('select id::text from public.usuarios where correo = $1', [correo])
    await base.query(
      `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [u.id],
    )
    await base.query('set local role authenticated')
    const filas = await consulta(sql, valores)
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}

// ============================================ 0. Lo que se siembra
const sufijo = Date.now().toString(36).slice(-4).toUpperCase()
const mat = {}
for (const [clave, nombre, unidad, pendiente] of [
  ['ingreso', 'Soldadura de prueba', 'UND', true],
  ['ingreso390', 'Alambre de prueba', 'UND', true],
  ['atado', 'Pintura contada en unidades', 'UND', true],
  ['atado390', 'Esmalte contado en unidades', 'UND', true],
  ['contado', 'Barniz contado en unidades', 'UND', true],
  ['conteo', 'Thinner de prueba', 'UND', true],
  ['conteo390', 'Lija de prueba', 'UND', true],
  ['inicial', 'Perno de prueba', 'UND', true],
  ['queda', 'Disco que quedó', 'UND', false],
  ['viejo', 'Disco repetido', 'UND', false],
  ['sinsalidas', 'Broca que no salió', 'UND', false],
  ['platina', 'Platina en metros', 'M', false],
  ['conoc', 'Electrodo comprado con OC', 'UND', false],
]) {
  const [m] = await consulta(
    `insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
     values ($1, $2, (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
             (select id from public.unidades_medida where codigo = $3), $4) returning id::text, codigo, descripcion, categoria_id::text`,
    [`PRB-U06-${clave.toUpperCase()}-${sufijo}`, `${nombre} ${sufijo}`, unidad, pendiente],
  )
  mat[clave] = m
}
const unidadDe = async (id) => (await consulta(
  `select u.codigo || case when m.unidad_pendiente then ' por confirmar' else '' end as u from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.id = $1`, [id]))[0].u
const saldoDe = async (id) => Number((await consulta('select existencia from public.v_existencias_materiales where material_id = $1', [id]))[0]?.existencia ?? 0)
const [{ id: usuarioAlmacen }] = await consulta('select id::text from public.usuarios where correo = $1', [CUENTAS.almacen])

// `ingreso` y `conteo390` están en la lista de Diseño de un código sin OT todavía.
const CODIGO = `BANCO-U06-${sufijo}`
await consulta(`insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por)
  select $1, x::uuid, 20, (select id from public.usuarios where correo = $3) from unnest($2::text[]) x`, [CODIGO, [mat.ingreso.id, mat.conteo390.id], CUENTAS.diseno])

// `viejo` salió hace 50 días y después se unió a `queda`; encima, 120 salidas de otro.
for (const m of [mat.queda, mat.viejo, mat.sinsalidas, mat.atado, mat.atado390]) {
  await consulta(`insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, precio_unitario, moneda, registrado_en)
    values (gen_random_uuid(), 'INGRESO', $1, 200, 'INGRESO_GENERAL', 'GR U06', $2, 7, 'PEN', now() - interval '60 days')`, [m.id, usuarioAlmacen])
}
await consulta(`insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, recibido_por_nombre, codigo_unidad, registrado_en)
  values (gen_random_uuid(), 'SALIDA', $1, 4, 'SALIDA_GENERAL', 'Corte U06', $2, 'Operario de prueba', 'UNIDAD DE PRUEBA', now() - interval '50 days')`, [mat.viejo.id, usuarioAlmacen])
await consulta(`insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, recibido_por_nombre, codigo_unidad, registrado_en)
  select gen_random_uuid(), 'SALIDA', $1, 1, 'SALIDA_GENERAL', 'Salida ' || n, $2, 'Operario de prueba', 'UNIDAD DE PRUEBA', now() - interval '20 days' + n * interval '1 hour' from generate_series(1, 120) n`, [mat.queda.id, usuarioAlmacen])
await como(CUENTAS.almacen, 'select public.almacen_unir_repetidos($1, $2, $3, $4, $5)',
  [mat.viejo.id, mat.queda.id, (await saldoDe(mat.viejo.id)) + (await saldoDe(mat.queda.id)), await saldoDe(mat.viejo.id), await saldoDe(mat.queda.id)])

// Dos compras: 2.01 M de platina que el conductor dejó en almacén, y un electrodo ya recibido con su OC.
await consulta(`insert into public.proveedores (numero_documento, razon_social)
  select r, 'PROVEEDOR DEL BANCO' from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(100000, 100200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores where activo) order by r limit 1 on conflict do nothing`)
const [prov] = await consulta('select id::text from public.proveedores where activo order by razon_social limit 1')
const oc = {}
for (const [clave, cuanto] of [['platina', 2.01], ['conoc', 3]]) {
  const [{ id }] = await como(CUENTAS.logistica,
    `select public.emitir_compra_directa(gen_random_uuid(), $1, $2, 'Reposición del almacén, prueba del punto 06', $3::jsonb, current_date + 5, 'CONTADO', 0, 'PEN', false, 'PLANTA') as id`,
    [prov.id, `COT-U06-${sufijo}-${clave}`, JSON.stringify([{ material_id: mat[clave].id, cantidad: cuanto, precio: 40 }])])
  const [{ aprobacion }] = await consulta('select aprobacion from public.ordenes_compra_materiales where id = $1', [id])
  if (aprobacion === 'POR_APROBAR') await como(CUENTAS.gerencia, 'select public.aprobar_compra($1)', [id])
  await como(CUENTAS.logistica, 'select public.programar_recojo($1, $2)', [id, 10])
  for (const f of ['marcar_compra_en_recojo', 'marcar_compra_recogida', 'marcar_compra_dejada_almacen']) await como(CUENTAS.conductor, `select public.${f}($1)`, [id])
  oc[clave] = (await consulta('select id::text, numero from public.ordenes_compra_materiales where id = $1', [id]))[0]
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
async function entrar(correo, ancho = 1440) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true })
  const pagina = await contexto.newPage()
  pagina.setDefaultTimeout(15000)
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
const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ').trim()
const ir = (pagina, ruta) => pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 120000 })
const ventana = (pagina) => pagina.locator('dialog[open], [role="dialog"]').last()
const foto = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `u06-${nombre}.png`) })
const espera = (loc, estado = 'visible') => loc.waitFor({ state: estado, timeout: 15000 }).then(() => true, () => false)
/** Elige en una `SeleccionBuscable`: la abre, busca y toca la opción. */
async function elegir(pagina, id, buscado) {
  await pagina.locator(`#${id}`).click()
  await pagina.keyboard.type(buscado)
  await pagina.locator('li[role="option"], button[role="option"]').filter({ hasText: buscado }).first().click()
}
async function abrirIngreso(pagina, m) {
  await pagina.getByRole('button', { name: 'Registrar ingreso' }).click()
  await pagina.fill('#ing-material', m.descripcion.toLowerCase())
}
const kg = (await consulta(`select id::text from public.unidades_medida where codigo = 'KG'`))[0].id
// Contado en UND, sin movimientos, y con su precio por UND.
await como(CUENTAS.almacen, `select public.registrar_ajustes_de_inventario(gen_random_uuid(), 'CONTEO', 'Conteo del banco', $1::jsonb)`,
  [JSON.stringify([{ id: crypto.randomUUID(), material: mat.contado.id, saldo_visto: 0, cantidad: 20 }])])
await como(CUENTAS.logistica, `select public.valorizar_material(gen_random_uuid(), $1, 5, 'PEN', 'Precio por UND del banco')`, [mat.contado.id])

// Un RQ en KG: lo que ya se contó en UND, y un insumo nuevo que Almacén buscará en el catálogo.
const rq = crypto.randomUUID()
await como(CUENTAS.requerimientos, `select public.emitir_requerimiento($1, 'OPERACION', (select id from public.areas where codigo = 'MTZ'), $2, 'Prueba de la unidad por confirmar', null, $3::jsonb)`,
  [rq, CODIGO, JSON.stringify([
    { material_id: mat.atado.id, cantidad: 3, unidad_medida_id: kg },
    { nuevo: true, descripcion: `Pintura nueva ${sufijo}`, cantidad: 2, unidad_medida_id: kg, categoria_id: mat.atado.categoria_id },
  ])])
const [{ numero: numeroRq }] = await consulta('select numero from public.requerimientos where id = $1', [rq])
const noSeSale = async (pagina, que) => {
  const ancho = await pagina.evaluate(() => document.documentElement.scrollWidth)
  const v = await ventana(pagina).evaluate((d) => ({ de: d.scrollWidth, en: d.clientWidth })).catch(() => ({ de: 0, en: 0 }))
  comprobar(ancho <= pagina.viewportSize().width && v.de <= v.en + 1, `${que}: nada se sale (${ancho} px; ventana ${v.de}/${v.en})`)
}

/** La lista abierta termina dentro de la caja de la ventana que rueda, sin cortarse. */
const listaCompleta = (pagina) => pagina.evaluate(() => {
  const ul = document.querySelector('[role="dialog"] ul[role="listbox"]')
  let caja = ul?.parentElement
  while (caja && !(caja !== ul && /auto|scroll/.test(getComputedStyle(caja).overflowY))) caja = caja.parentElement
  return Boolean(ul && caja) && ul.getBoundingClientRect().bottom <= caja.getBoundingClientRect().bottom + 1
})

/** Ingresa `m` en KG, con el precio con IGV. */
async function ingresaEnKilos(pagina, m, ancho) {
  await ir(pagina, '/almacen/kardex')
  await abrirIngreso(pagina, m)
  const dice = await texto(ventana(pagina))
  comprobar(dice.includes('Del catálogo') && dice.includes('UND por confirmar') && dice.includes('Unidad en que se cuenta'), `${ancho}: el material por confirmar sale en el ingreso y pregunta su unidad`)
  comprobar((await pagina.locator('#ing-unidad-confirmada').inputValue()) === '', `${ancho}: sin saldo no propone ninguna, hay que elegirla`)
  await pagina.selectOption('#ing-unidad-confirmada', kg)
  await pagina.fill('#ing-cantidad', '12.345')
  await pagina.fill('#ing-doc', 'Factura U06')
  await pagina.fill('#ing-precio', '118')
  await pagina.locator('[data-modo-del-precio]').selectOption('con')
  comprobar((await texto(ventana(pagina))).includes('Equivale a S/ 100.00 sin IGV'), `${ancho}: con IGV, dice el precio sin IGV`)
  await noSeSale(pagina, `${ancho}: el ingreso`)
  await foto(pagina, `ingreso-${ancho}`)
  await pagina.getByRole('button', { name: 'Confirmar ingreso' }).click()
  await espera(pagina.locator('#ing-material'), 'detached')
  const [mov] = await consulta(`select cantidad::numeric::float8 as c, precio_unitario::float8 as p, moneda, origen from public.movimientos_materiales where material_id = $1`, [m.id])
  comprobar(mov?.c === 12.345 && mov?.p === 100 && (await unidadDe(m.id)) === 'KG', `${ancho}: en la base, 12.345 KG confirmados a 100 sin IGV (${JSON.stringify(mov)}, ${await unidadDe(m.id)})`)
}

/** Cuenta 2.01 KG de un material por confirmar. */
async function cuentaEnKilos(pagina, m, ancho) {
  await pagina.getByRole('button', { name: 'Conteo físico' }).click()
  await elegir(pagina, 'conteo-material', m.codigo)
  comprobar((await texto(ventana(pagina))).includes('Unidad en que se cuenta'), `${ancho}: el conteo pregunta en qué se cuenta`)
  await pagina.selectOption('#conteo-unidad', kg)
  await pagina.fill('#conteo-cantidad', '0')
  comprobar((await texto(ventana(pagina))).includes('Contar 0 no confirma la unidad') && !(await texto(ventana(pagina))).includes('queda la que elijas'), `${ancho}: contar 0 no la confirma, y lo dice`)
  await pagina.fill('#conteo-cantidad', '2.01')
  await pagina.fill('#conteo-motivo', 'Conteo del banco, punto 06')
  await noSeSale(pagina, `${ancho}: el conteo`)
  await foto(pagina, `conteo-${ancho}`)
  await pagina.getByRole('button', { name: 'Guardar conteo' }).click()
  await espera(pagina.locator('#conteo-cantidad'), 'detached')
  comprobar((await saldoDe(m.id)) === 2.01 && (await unidadDe(m.id)) === 'KG', `${ancho}: en la base, 2.01 KG confirmados (${await saldoDe(m.id)} ${await unidadDe(m.id)})`)
}

// ============================================ 1 a 5. Almacén, en el monitor
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen)
  await ingresaEnKilos(pagina, mat.ingreso, 1440)

  // Con 200 UND adentro, no entra en KG.
  await abrirIngreso(pagina, mat.atado)
  comprobar((await pagina.locator('#ing-unidad-confirmada').inputValue()) !== '', 'con saldo propone la unidad en que ya se contó')
  await pagina.selectOption('#ing-unidad-confirmada', kg)
  comprobar(/Hay 200 UND en el almacén: mientras haya saldo, no pasa a KG\. Regístralo en UND o, si de verdad va en KG, haz antes un «Conteo físico» de 0/.test(await texto(ventana(pagina))), 'el ingreso avisa antes de enviar que hay 200 UND')
  await pagina.fill('#ing-cantidad', '5')
  await pagina.fill('#ing-doc', 'Factura U06')
  await pagina.getByRole('button', { name: 'Confirmar ingreso' }).click()
  const rechazo = ventana(pagina).getByRole('alert')
  comprobar((await espera(rechazo)) && (await texto(rechazo)).includes('hay 200 UND en el almacén'), `lo contado en UND no pasa a KG: «${await texto(rechazo).catch(() => '')}»`)
  await foto(pagina, 'ingreso-rechazado-1440')
  comprobar((await saldoDe(mat.atado.id)) === 200 && (await unidadDe(mat.atado.id)) === 'UND por confirmar', 'y no tocó nada')
  await pagina.keyboard.press('Escape')

  await ir(pagina, '/almacen/kardex')
  await pagina.getByRole('button', { name: 'Conteo físico' }).click()
  await elegir(pagina, 'conteo-material', mat.atado.codigo)
  await pagina.selectOption('#conteo-unidad', kg)
  await pagina.fill('#conteo-cantidad', '50')
  comprobar((await texto(ventana(pagina))).includes('Hay 200 UND en el almacén: mientras haya saldo, no pasa a KG'), 'el conteo avisa antes de que hay 200 UND')
  comprobar(!(await texto(ventana(pagina))).includes('Quedará un ajuste'), 'y no promete ningún ajuste')
  await foto(pagina, 'conteo-atado-1440')
  await pagina.fill('#conteo-cantidad', '0')
  comprobar(/Quedará un ajuste de -200 UND/.test(await texto(ventana(pagina))) && !(await texto(ventana(pagina))).includes('no pasa a'), 'contar 0 KG saca 200 UND, no 200 KG')
  await ir(pagina, `/almacen/inventario?q=${encodeURIComponent(mat.atado.codigo)}`)
  const porConfirmar = pagina.locator('[data-unidad-por-confirmar]')
  comprobar((await porConfirmar.count()) === 1 && (await texto(porConfirmar)).startsWith('UND por confirmar'), `Inventario por familia dice que su unidad está por confirmar («${await texto(porConfirmar.first()).catch(() => '')}»)`)
  await foto(pagina, 'inventario-1440')
  await porConfirmar.getByRole('link').click()
  comprobar((await espera(pagina.locator('#conteo-unidad'))) && (await texto(ventana(pagina))).includes('Saldo registrado: 200 UND'), 'y el enlace abre el conteo de ese material')
  // Lo contado en la que no era tiene salida: 0 y otra vez, y el precio por UND no pasa a KG.
  const cuenta = async (cuanto) => {
    await ir(pagina, `/almacen/kardex?contar=${mat.contado.id}`)
    await pagina.selectOption('#conteo-unidad', kg)
    await pagina.fill('#conteo-cantidad', cuanto)
    await pagina.fill('#conteo-motivo', 'Estaba en la unidad que no era')
    await pagina.getByRole('button', { name: 'Guardar conteo' }).click()
    await espera(pagina.locator('#conteo-cantidad'), 'detached')
  }
  await cuenta('0')
  comprobar((await saldoDe(mat.contado.id)) === 0 && (await unidadDe(mat.contado.id)) === 'UND por confirmar', 'contar 0 lo deja en 0 y sin confirmar')
  await cuenta('7.5')
  comprobar((await saldoDe(mat.contado.id)) === 7.5 && (await unidadDe(mat.contado.id)) === 'KG', `y el siguiente conteo lo confirma en KG (${await saldoDe(mat.contado.id)} ${await unidadDe(mat.contado.id)})`)
  const [porUnd] = await consulta('select precio::float8 as p from public.precio_de_salida($1, now())', [mat.contado.id])
  comprobar((porUnd?.p ?? null) === null, `los S/ 5 por UND ya no valen por KG (${JSON.stringify(porUnd)})`)
  await ir(pagina, `/almacen/kardex?contar=${mat.contado.id}`)
  comprobar((await pagina.locator('#conteo-unidad').count()) === 0 && (await pagina.locator('[role="dialog"]').count()) === 0, 'confirmada, la dirección ya no abre el conteo')

  // La revisión de un RQ que lo pide en KG.
  await ir(pagina, '/requerimientos/atencion')
  await pagina.locator('tr', { hasText: numeroRq }).getByRole('button', { name: 'Revisar stock' }).click()
  await espera(ventana(pagina))
  comprobar(/Ya se contó en UND: así no se puede revisar en KG\. Pide que lo anulen y lo registren en UND/.test(await texto(ventana(pagina).locator('[data-unidad-que-choca]').first()).catch(() => '')), 'la revisión del RQ dice antes que 200 UND no se revisan en KG')
  await elegir(pagina, `rq-mat-${rq}-2`, mat.atado390.codigo)
  comprobar((await ventana(pagina).locator('[data-unidad-que-choca]').count()) === 2 && (await texto(ventana(pagina).locator('[data-unidad-que-choca]').last())).includes('Elige otro material'), 'y del que se elige para el insumo nuevo, que elija otro')
  await foto(pagina, 'revisar-rq-1440')
  await ventana(pagina).getByRole('button', { name: 'No tengo nada' }).click()
  await ventana(pagina).getByRole('button', { name: 'Guardar la revisión' }).click()
  const noRevisa = ventana(pagina).getByRole('alert')
  comprobar((await espera(noRevisa.first())) && (await texto(noRevisa.first())).includes('Pide que lo anulen y lo registren en UND'), `y la base responde lo mismo: «${await texto(noRevisa.first()).catch(() => '')}»`)
  await ir(pagina, '/almacen/kardex')
  await cuentaEnKilos(pagina, mat.conteo, 1440)

  // La devolución.
  await ir(pagina, '/almacen/kardex')
  await abrirIngreso(pagina, mat.sinsalidas)
  await pagina.selectOption('#ing-origen', 'DEVOLUCION')
  comprobar(await espera(ventana(pagina).getByText('No hay ninguna entrega de este material')), 'sin salidas, dice que no hay ninguna entrega que pueda volver')
  comprobar((await pagina.locator('#ing-precio').count()) === 0, 'y la devolución no pide precio')
  comprobar(await pagina.getByRole('button', { name: 'Confirmar ingreso' }).isDisabled(), 'ni deja confirmar sin entrega')
  // La primera lectura falla: lo dice y deja volver a intentar.
  let cortar = true
  await pagina.route('**/almacen/kardex**', (r) => (r.request().method() === 'POST' && cortar ? r.abort() : r.continue()))
  await pagina.fill('#ing-material', mat.queda.descripcion)
  comprobar(await espera(ventana(pagina).getByText('No se pudieron leer las entregas')), 'sin conexión, dice que no se pudieron leer')
  comprobar(await pagina.getByRole('button', { name: 'Confirmar ingreso' }).isDisabled(), 'ni deja confirmar sin saberlas')
  await foto(pagina, 'devolucion-sin-leer-1440')
  cortar = false
  const antes = errores.length
  await pagina.getByRole('button', { name: 'Volver a intentar' }).click()
  comprobar(await espera(ventana(pagina).locator('[data-entregas-para-devolver="121"]')), 'reintenta y trae las 121 entregas del material')
  await pagina.unroute('**/almacen/kardex**')
  await pagina.locator('#ing-devolucion').click()
  await pagina.keyboard.type(mat.viejo.codigo)
  // Las `option` de los desplegables del navegador no cuentan: solo las del buscador.
  const vieja = pagina.locator('li[role="option"], button[role="option"]').first()
  comprobar((await texto(vieja)).includes(`Salieron 4 UND · recibió Operario de prueba · con el código ${mat.viejo.codigo}`), `la del código unido, la más vieja, está: «${await texto(vieja).catch(() => '')}»`)
  comprobar(await listaCompleta(pagina), 'la lista de entregas sale entera dentro de la ventana')
  await foto(pagina, 'devolucion-lista-1440')
  await vieja.click()
  await pagina.fill('#ing-cantidad', '2.01')
  await pagina.fill('#ing-doc', 'Vuelve del taller')
  await foto(pagina, 'devolucion-1440')
  const saldoAntes = await saldoDe(mat.queda.id)
  await pagina.getByRole('button', { name: 'Confirmar ingreso' }).click()
  await espera(pagina.locator('#ing-material'), 'detached')
  const [dev] = await consulta(`select x.cantidad::numeric::float8 as c, s.material_id::text as de from public.movimientos_materiales x join public.movimientos_materiales s on s.id = x.devolucion_de where x.material_id = $1 and x.origen = 'DEVOLUCION'`, [mat.queda.id])
  comprobar(dev?.c === 2.01 && dev?.de === mat.viejo.id && Math.abs((await saldoDe(mat.queda.id)) - saldoAntes - 2.01) < 1e-9, `en la base, vuelven 2.01 al que quedó, de la entrega del código unido (${JSON.stringify(dev)})`)

  // Lo que dejó el conductor.
  await ir(pagina, '/almacen/kardex')
  const bloque = pagina.locator('#por-validar form', { hasText: oc.platina.numero })
  await bloque.getByRole('button', { name: /Validar/ }).click()
  comprobar(await espera(bloque, 'detached'), 'los 2.01 M que dejó el conductor se validan')
  comprobar((await saldoDe(mat.platina.id)) === 2.01, `y entran al kardex (${await saldoDe(mat.platina.id)})`)
  await pagina.locator('#por-validar form', { hasText: oc.conoc.numero }).getByRole('button', { name: /Validar/ }).click()
  await espera(pagina.locator('#por-validar form', { hasText: oc.conoc.numero }), 'detached')

  // El conteo inicial en Excel.
  const bajada = await contexto.request.get(`${BASE}/almacen/kardex/conteo-inicial`)
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(await bajada.body())
  const hoja = libro.getWorksheet('Conteo')
  let fila = null
  hoja.eachRow((r) => { if (r.getCell(1).value === mat.inicial.codigo) fila = r })
  comprobar(fila?.getCell(3).value === 'UND por confirmar', `el formato del conteo trae el material con «${fila?.getCell(3).value}»`)
  fila.getCell(5).value = 4.02
  const archivo = Buffer.from(await libro.xlsx.writeBuffer())
  await ir(pagina, '/almacen/kardex')
  await pagina.getByRole('button', { name: 'Conteo inicial' }).click()
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
  await pagina.fill('#conteo-inicial-fecha', hoy)
  await pagina.locator('#conteo-inicial-archivo').setInputFiles({ name: 'conteo.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: archivo })
  comprobar(await espera(ventana(pagina).getByText('Su unidad seguía por confirmar')), 'al leerlo, dice que la unidad queda confirmada')
  comprobar(!(await texto(ventana(pagina))).includes('3 decimales'), 'y 4.02 no se rechaza por sus decimales')
  await foto(pagina, 'conteo-inicial-1440')
  await ventana(pagina).getByRole('button', { name: /^Registrar/ }).click()
  await espera(ventana(pagina).getByText('Se registró 1 material.'))
  comprobar((await saldoDe(mat.inicial.id)) === 4.02 && (await unidadDe(mat.inicial.id)) === 'UND', `en la base, 4.02 UND confirmadas (${await saldoDe(mat.inicial.id)} ${await unidadDe(mat.inicial.id)})`)
  const planilla = new ExcelJS.Workbook()
  await planilla.xlsx.load(await (await contexto.request.get(`${BASE}/almacen/kardex/planilla`)).body())
  let enPlanilla = null
  planilla.getWorksheet('Materiales').eachRow((r) => { if (r.getCell(1).value === mat.atado.codigo) enPlanilla = r.getCell(3).value })
  comprobar(enPlanilla === 'UND por confirmar', `la planilla sin internet también lo trae: «${enPlanilla}»`)
  // La lectura cortada a propósito deja su error en la consola; lo demás, nada.
  const propios = errores.filter((e) => !/Failed to load resource|Failed to fetch|ERR_FAILED/.test(e))
  comprobar(propios.length === 0 && antes >= 0, `sin errores de consola como Almacén ${propios.join(' | ')}`)
  await contexto.close()
}

// ============================================ 6. Diseño
{
  const { pagina, contexto } = await entrar(CUENTAS.diseno)
  await ir(pagina, `/materiales?buscar=${encodeURIComponent(mat.queda.codigo)}`)
  await pagina.getByRole('button', { name: `Retirar ${mat.queda.descripcion} del catálogo` }).click()
  const porque = pagina.getByText(/No se retira «/)
  comprobar((await espera(porque.first())) && /hay .* UND en el almacén/.test(await texto(porque.first())), `Diseño no retira lo que tiene saldo: «${await texto(porque.first()).catch(() => '')}»`)
  await foto(pagina, 'diseno-1440')
  const [aviso] = await consulta(`select titulo, cuerpo, ruta from public.notificaciones where origen_id = $1 and usuario_id = (select id from public.usuarios where correo = $2)`, [mat.ingreso.id, CUENTAS.diseno])
  comprobar(aviso?.cuerpo.includes('en KG y figuraba en UND') && aviso.cuerpo.includes(CODIGO), `y sabe que Almacén cambió la unidad de lo que está en su lista: «${aviso?.titulo} · ${aviso?.cuerpo}»`)
  await ir(pagina, aviso?.ruta ?? '/')
  const lista = await texto(pagina.locator('main'))
  comprobar(lista.includes(CODIGO) && lista.toUpperCase().includes(mat.ingreso.descripcion.toUpperCase()), `el aviso lleva a la lista de ese código, con el material (${aviso?.ruta})`)
  await foto(pagina, 'diseno-aviso-1440')
  comprobar((await consulta('select activo from public.materiales where id = $1', [mat.queda.id]))[0].activo, 'y sigue en el catálogo')
  await contexto.close()
}

// ============================================ 7. Logística
{
  await como(CUENTAS.almacen, `select public.registrar_ingreso_almacen(gen_random_uuid(), $1, 3, 'INGRESO_GENERAL', 'Factura U06', 118, 'PEN', null)`, [mat.sinsalidas.id])
  const { pagina, contexto, errores } = await entrar(CUENTAS.logistica)
  await ir(pagina, `/compras/valorizacion?q=${encodeURIComponent(mat.sinsalidas.codigo)}`)
  const fila = pagina.locator('tbody tr', { hasText: mat.sinsalidas.codigo })
  comprobar(/S\/ 118\.00 anotada a mano/.test(await texto(fila)) && (await texto(fila)).includes('Compra'), `antes: «${await texto(fila)}»`)
  await fila.getByRole('button', { name: 'Fijar precio' }).click()
  comprobar((await texto(ventana(pagina))).includes('anotada a mano al ingresar') && (await ventana(pagina).locator('[data-manda-la-oc]').count()) === 0, 'la ventana dice que se anotó a mano')
  await pagina.fill('#val-precio', '100')
  await foto(pagina, 'fijar-precio-1440')
  await pagina.getByRole('button', { name: 'Fijar precio' }).last().click()
  await espera(pagina.locator('#val-precio'), 'detached')
  await espera(fila.getByText('Logística', { exact: true }))
  const ya = await texto(fila)
  comprobar(/118\.00 anotada a mano.*S\/ 100\.00.*Logística/.test(ya), `después, el costeo usa el de Logística y se ven los dos: «${ya}»`)
  await foto(pagina, 'valorizacion-1440')
  const [r] = await consulta('select precio::float8 as p, origen from public.precio_de_salida($1, now())', [mat.sinsalidas.id])
  comprobar(r.p === 100 && r.origen === 'LOGISTICA', `y la próxima salida vale 100 (${JSON.stringify(r)})`)
  await ir(pagina, `/compras/valorizacion?q=${encodeURIComponent(mat.conoc.codigo)}`)
  await pagina.locator('tbody tr', { hasText: mat.conoc.codigo }).getByRole('button', { name: 'Fijar precio' }).click()
  comprobar((await ventana(pagina).locator('[data-manda-la-oc]').count()) === 1, 'con una compra con OC, la ventana dice que ese precio manda')
  await foto(pagina, 'fijar-precio-con-oc-1440')
  comprobar(errores.length === 0, `sin errores de consola como Logística ${errores.join(' | ')}`)
  await contexto.close()
}

// ============================================ 8. Una lista que no se puede leer
{
  const CORTADAS = ['ingresos_para_devolver()', 'devoluciones_por_reponer()', 'ingresos_por_validar()', 'unidades_para_salida_almacen()']
  const { pagina, contexto } = await entrar(CUENTAS.almacen)
  try {
    for (const f of CORTADAS) await consulta(`revoke execute on function public.${f} from authenticated`)
    await ir(pagina, '/almacen/kardex')
    const aviso = await texto(pagina.locator('[data-acciones-sin-leer]')).catch(() => '')
    comprobar(aviso.includes('«Registrar salida»') && aviso.includes('«Devolver al proveedor»') && !aviso.includes('Registrar ingreso'), `el kardex abre y dice qué falta: «${aviso}»`)
    comprobar((await pagina.getByRole('button', { name: 'Registrar salida' }).count()) === 0 && (await pagina.getByRole('button', { name: 'Registrar ingreso' }).count()) === 1, 'no ofrece la salida a medias, y el ingreso sigue')
    comprobar((await texto(pagina.locator('#por-reponer'))).includes('No se pudo leer lo que espera reposición') && (await texto(pagina.locator('#por-validar'))).includes('No se pudieron leer los ingresos por validar'), 'cada tarjeta dice lo suyo y ninguna dice que está vacía')
    comprobar((await pagina.locator('#historial tbody tr').count()) > 0, 'y el historial está')
    await foto(pagina, 'sin-leer-1440')
    await pagina.setViewportSize({ width: 390, height: 844 })
    await foto(pagina, 'sin-leer-390')
  } finally {
    for (const f of CORTADAS) await consulta(`grant execute on function public.${f} to authenticated`)
  }
  await contexto.close()
}

// ============================================ 9. Almacén y Logística, en el teléfono
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen, 390)
  await ingresaEnKilos(pagina, mat.ingreso390, 390)
  await cuentaEnKilos(pagina, mat.conteo390, 390)
  await ir(pagina, '/almacen/kardex')
  await abrirIngreso(pagina, mat.queda)
  await pagina.selectOption('#ing-origen', 'DEVOLUCION')
  await espera(ventana(pagina).locator('[data-entregas-para-devolver]'))
  await pagina.locator('#ing-devolucion').scrollIntoViewIfNeeded()
  await pagina.locator('#ing-devolucion').click()
  await noSeSale(pagina, '390: la devolución')
  await foto(pagina, 'devolucion-390')
  comprobar(errores.length === 0, `sin errores de consola en el teléfono ${errores.join(' | ')}`)
  await contexto.close()
  const l = await entrar(CUENTAS.logistica, 390)
  await ir(l.pagina, `/compras/valorizacion?q=${encodeURIComponent(mat.sinsalidas.codigo)}`)
  comprobar(/Última compra: S\/ 118\.00, anotada a mano/.test(await texto(l.pagina.locator('tbody tr', { hasText: mat.sinsalidas.codigo }))), '390: Valorización dice la última compra y que se anotó a mano')
  await noSeSale(l.pagina, '390: Valorización')
  await foto(l.pagina, 'valorizacion-390')
  await l.contexto.close()
}

await navegador.close()
await base.end()
if (fallas.length > 0) {
  console.error(`\n${fallas.length} comprobaciones fallaron.`)
  process.exit(1)
}
console.log('\nTodo pasa.')
