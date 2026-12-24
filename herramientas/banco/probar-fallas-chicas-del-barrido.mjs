/**
 * Las fallas chicas que salieron al correr todos los recorridos del banco
 * el 2026-12-23 y en sus revisiones, con clic real y la cuenta de cada puesto
 * (la del administrador, solo en la 8, que es suya):
 *
 *   1. Diseño carga un plano para Acabados, que avanza por su cronograma: el
 *      «% de la unidad» queda en 0, trabado, y dice por qué. La base rechazaba
 *      cualquier otro número y nada decía que iba 0. Los planos de las demás
 *      áreas se cargan y se corrigen como siempre.
 *   2. Administración compra lo de un RQA cuyo insumo salió de la base de
 *      oficina: la orden trae su material. Antes venía vacío y «Emitir orden de
 *      compra» quedaba apagado sin decir nada. Si el material se dio de baja, la
 *      línea lo dice.
 *   3. Diseño corrige la cantidad de un material de la OT que ya no está en el
 *      catálogo, sin que se le cambie de material.
 *   4. La lista de Subcontratos cabe en su tarjeta a 1024 px (y a 390, 768 y
 *      1280), también la de Recursos Humanos con sus dos recibos sin pagar, y
 *      «Recibido» se lee en todos los anchos.
 *   5. En la documentación de las unidades, «Trámites» es un enlace solo para
 *      quien puede entrar a Trámites: a Contabilidad la llevaba a «sin permiso».
 *      Lo mismo «Órdenes de trabajo» en la OT, que Ventas abre desde sus
 *      garantías sin entrar a la lista.
 *   6. «Limpiar» de los buscadores, «Quitar» de los filtros de fecha y «Ya se
 *      destrabó» del reporte desaparecen al tocarlos, y el foco queda en su
 *      campo y no en la página. Con Enter sostenido el reporte no se manda, y
 *      con el dedo no se abre el teclado del teléfono sobre la lista.
 *   7. La descarga que se pide sin sesión: al ingresar se baja el archivo y la
 *      pantalla lo dice, con «Ir al inicio». Se quedaba en el ingreso con el
 *      botón girando.
 *   8. «Mis órdenes de compra» no está en el menú del administrador, que no es
 *      de ningún área: la pantalla daba error y su inicio decía que no pudo
 *      contar. Si abre el enlace, llega a las órdenes de oficina de todos.
 *
 * Prepara lo que le falta a la demostración. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), PGHOST, PGPORT, PGUSER, CAPTURAS.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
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
const uno = async (sql, valores = []) => (await consulta(sql, valores))[0]
/** Prepara la fila tal como quedaría, sin pasar por los disparadores: es el armado, no lo que se prueba. */
async function armar(sql, valores = []) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Una función de la base con la sesión de ese puesto, como la llama la aplicación. */
async function como(cuenta, sql, valores = []) {
  const { id } = await uno('select id from public.usuarios where correo = $1', [`${cuenta}.local@metalwork.test`])
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [id, JSON.stringify({ sub: id, role: 'authenticated' })])
    await base.query('set local role authenticated')
    const { rows } = await base.query(sql, valores)
    await base.query('commit')
    return rows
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()

const navegador = await chromium.launch({ executablePath: process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'load', timeout: 60000 })
  await quieta(pagina)
}
async function entrar(cuenta, ancho = 1440, mas = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 1000 }, timezoneId: 'America/Lima', locale: 'es-PE', ...mas })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
  pagina.on('pageerror', (e) => errores.push(e.message))
  await ir(pagina, '/ingresar')
  await pagina.fill('input[type="email"]', cuenta.includes('@') ? cuenta : `${cuenta}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 60000 }), pagina.click('button[type="submit"]')])
  return { pagina, contexto, errores }
}
const foto = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`) })
const sello = Date.now().toString().slice(-6)

// ------------------------------------------------ 1. El plano de Acabados va en 0 %
console.log('\n1. El plano de Acabados')
{
  const pdf = join(CAPTURAS, 'plano.pdf')
  writeFileSync(pdf, '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\ntrailer\n<< /Size 4 /Root 1 0 R >>\n%%EOF\n')
  const areas = Object.fromEntries((await consulta(`select codigo, id, nombre from public.areas where codigo in ('ACB', 'MTZ')`)).map((a) => [a.codigo, a]))
  comprobar((await uno(`select reporta_por from public.areas where codigo = 'ACB'`)).reporta_por === 'CRONOGRAMA', 'Acabados avanza por su cronograma (si no, este paso no prueba nada)')
  // Un código con planos y con algo por repartir.
  const { codigo, repartido } = await uno(
    `select codigo_interno as codigo, sum(coalesce(peso, 0))::float as repartido from public.codigo_planos where anulado_en is null
      group by 1 having sum(coalesce(peso, 0)) between 1 and 90 order by 1 limit 1`,
  )
  const plano = (numero) => uno(`select p.id, p.peso::float as peso, a.codigo as area from public.codigo_planos p join public.areas a on a.id = p.area_id where p.codigo_interno = $1 and p.numero = $2 and p.anulado_en is null`, [codigo, numero])
  const { pagina, contexto, errores } = await entrar('diseno')
  await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(codigo)}&vista=planos`)
  const peso = pagina.locator('#plano-peso')
  const ayuda = () => pagina.locator('#plano-peso').locator('xpath=ancestor::div[.//label][1]').innerText().then(limpio)

  comprobar((await peso.isEditable()) && (await ayuda()).includes(`Quedan ${100 - repartido} % por repartir`), 'sin elegir el área, el % se escribe y dice cuánto queda')
  await peso.fill('7')
  await pagina.selectOption('#plano-area', areas.ACB.id)
  comprobar((await peso.inputValue()) === '0' && !(await peso.isEditable()), 'al elegir Acabados, el % queda en 0 y no se escribe')
  comprobar((await ayuda()).includes(`${areas.ACB.nombre} avanza por su cronograma: su plano va en 0 %.`), 'y dice por qué')
  await foto(pagina, '1-plano-de-acabados-1440')
  await pagina.selectOption('#plano-area', areas.MTZ.id)
  comprobar((await peso.inputValue()) === '7' && (await peso.isEditable()), 'al pasar a otra área vuelve lo que se había escrito')

  await pagina.selectOption('#plano-area', areas.ACB.id)
  await pagina.fill('#plano-numero', `A${sello}`)
  await pagina.fill('#plano-nombre', 'Pintura de prueba')
  await pagina.setInputFiles('#plano-pdf', pdf)
  await pagina.getByRole('button', { name: 'Cargar plano' }).click()
  await pagina.getByRole('status').filter({ hasText: /cargado/i }).first().waitFor({ timeout: 30000 }).catch(() => {})
  await quieta(pagina)
  const acabados = await plano(`A${sello}`)
  comprobar(acabados?.area === 'ACB' && acabados.peso === 0, `el plano de Acabados entra, en 0 % (${JSON.stringify(acabados ?? null)})`)
  await pagina.waitForFunction(() => document.querySelector('#plano-numero')?.value === '' && !document.querySelector('#plano-numero').disabled, null, { timeout: 15000 }).catch(() => {})
  const vacio = { numero: await pagina.inputValue('#plano-numero'), area: await pagina.inputValue('#plano-area'), peso: await peso.inputValue(), escribe: await peso.isEditable() }
  comprobar(vacio.numero === '' && vacio.area === '' && vacio.peso === '' && vacio.escribe, `el formulario queda vacío para el siguiente, también el área y el % (${JSON.stringify(vacio)})`)

  await pagina.fill('#plano-numero', `M${sello}`)
  await pagina.fill('#plano-nombre', 'Estructura de prueba')
  await pagina.selectOption('#plano-area', areas.MTZ.id)
  await peso.fill('5')
  await pagina.setInputFiles('#plano-pdf', pdf)
  await pagina.getByRole('button', { name: 'Cargar plano' }).click()
  await pagina.getByRole('button', { name: `Cambiar el % de la unidad del plano M${sello}` }).waitFor({ timeout: 30000 }).catch(() => {})
  comprobar((await plano(`M${sello}`))?.peso === 5, 'el de Maestranza entra con su 5 %')
  comprobar((await pagina.getByRole('button', { name: `Cambiar el % de la unidad del plano M${sello}` }).count()) === 1, 'y se le puede cambiar el %')
  comprobar((await pagina.getByRole('button', { name: new RegExp(`el % de la unidad del plano A${sello}`) }).count()) === 0, 'al de Acabados, ya en 0, no se le ofrece cambiarlo')

  // Uno de Acabados de antes de la regla, sin porcentaje: solo puede quedar en 0.
  await armar('update public.codigo_planos set peso = null where id = $1', [acabados?.id])
  await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(codigo)}&vista=planos`)
  await pagina.getByRole('button', { name: `Poner el % de la unidad del plano A${sello}` }).click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const campo = ventana.locator('input[name="peso"]')
  comprobar((await campo.inputValue()) === '0' && !(await campo.isEditable()), 'al que no tenía %, la ventana le ofrece 0 y nada más')
  comprobar(limpio(await ventana.innerText()).includes('su plano va en 0 %') && !limpio(await ventana.innerText()).includes('puede llegar a'), 'y no le promete un tope')
  await ventana.getByRole('button', { name: 'Guardar' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  comprobar((await plano(`A${sello}`))?.peso === 0, 'guardarlo lo deja en 0')
  await pagina.setViewportSize({ width: 390, height: 844 })
  await ir(pagina, `/diseno/codigo?codigo=${encodeURIComponent(codigo)}&vista=planos`)
  await pagina.selectOption('#plano-area', areas.ACB.id)
  await peso.scrollIntoViewIfNeeded()
  await foto(pagina, '1-plano-de-acabados-390')
  comprobar(errores.length === 0, `sin errores de consola en Diseño ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. El RQA cuyo insumo salió de la base de oficina
console.log('\n2. El requerimiento de oficina')
{
  // Un requerimiento de Administración propio, que Almacén ya revisó: no hay nada y espera la compra.
  const insumo = await uno(
    `select m.id, m.descripcion from public.materiales m where m.de_oficina and m.activo and not m.unidad_pendiente
        and not exists (select 1 from public.requerimiento_lineas l where l.material_id = m.id) order by m.descripcion limit 1`,
  )
  const rqaId = crypto.randomUUID()
  await como('administracion', `select public.emitir_requerimiento($1, 'ADMINISTRACION', (select id from public.areas where codigo = 'ADM'), 'PLANTA', 'Para la oficina, prueba del banco', null, $2::jsonb)`, [
    rqaId,
    JSON.stringify([{ material_id: insumo.id, cantidad: 2 }]),
  ])
  await como('almacen', `select public.rq_revisar_stock($1, '[{"item": 1, "en_stock": 0}]', null)`, [rqaId])
  const rqa = await uno(
    `select r.id, r.numero, l.id as linea, l.cantidad::float as cantidad, m.id as material, m.descripcion as nombre
       from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id join public.materiales m on m.id = l.material_id where r.id = $1`,
    [rqaId],
  )
  const ruc = (await uno(`select n::text as ruc from generate_series(20100045300::bigint, 20100045399::bigint) n where public.ruc_es_valido(n::text) limit 1`)).ruc
  const proveedor = `LIBRERIA DE PRUEBA ${sello}`
  await consulta(
    `insert into public.proveedores (numero_documento, razon_social, direccion, telefono, de_administracion) values ($1, $2, 'Av. de Prueba 100, Lima', '999 000 111', true)
     on conflict (tipo_documento, numero_documento) do update set razon_social = excluded.razon_social, activo = true, de_administracion = true`,
    [ruc, proveedor],
  )
  const { pagina, contexto, errores } = await entrar('administracion')
  // Entra a su base y lo saca de ella, como lo haría cualquier día.
  const codigoDelMaterial = (await uno('select codigo from public.materiales where id = $1', [rqa.material])).codigo
  await ir(pagina, '/requerimientos/insumos-de-oficina')
  await pagina.locator(`tr[data-insumo-de-oficina="${codigoDelMaterial}"] [data-sacar-insumo-de-oficina]`).click()
  // Pregunta antes, con el nombre del insumo.
  await pagina.getByRole('dialog').getByRole('button', { name: 'Sí, sacar' }).click()
  await pagina.locator('p[role="status"]', { hasText: 'salió de tu base' }).waitFor({ timeout: 20000 })
  comprobar((await uno('select de_oficina from public.materiales where id = $1', [rqa.material])).de_oficina === false, `${rqa.nombre} salió de la base de oficina con ${rqa.numero} abierto`)

  const abrirLaOrden = async () => {
    await ir(pagina, '/requerimientos/atencion?vista=comprar')
    await pagina.getByRole('checkbox', { name: new RegExp(`del ${rqa.numero}$`) }).first().check()
    await pagina.getByRole('button', { name: /Generar OC · 1 insumo/ }).click()
    const v = pagina.getByRole('dialog')
    await v.waitFor()
    return v
  }
  let ventana = await abrirLaOrden()
  comprobar(limpio(await ventana.locator('[id^="ocd-mat-"]').first().innerText()).includes(rqa.nombre), 'la orden trae puesto el material que se pidió')
  comprobar((await ventana.locator('[data-sin-su-material]').count()) === 0, 'y no avisa nada')
  await foto(pagina, '2-orden-con-su-material-1440')
  // Quitado con su ×, sigue en el catálogo: no se dice que ya no está.
  await ventana.getByRole('button', { name: 'Quitar la selección' }).first().click()
  comprobar(limpio(await ventana.locator('[data-sin-su-material]').innerText().catch(() => '')) === 'Elige con qué material se compra.', 'si lo quita la persona, solo pide elegir uno')
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await ventana.waitFor({ state: 'detached' })

  // Dado de baja del catálogo: ahí sí hay que elegir otro, y la línea lo dice.
  await armar('update public.materiales set activo = false where id = $1', [rqa.material])
  ventana = await abrirLaOrden()
  comprobar(limpio(await ventana.locator('[data-sin-su-material]').innerText()).startsWith('El material que se pidió no se puede elegir: está de baja'), 'si se dio de baja, la línea dice que hay que elegir otro')
  comprobar(((await ventana.locator('[id^="ocd-mat-"]').first().getAttribute('aria-describedby')) ?? '').includes((await ventana.locator('[data-sin-su-material]').getAttribute('id')) ?? 'sin id'), 'y el campo del material lo lleva como descripción')
  comprobar(await ventana.getByRole('button', { name: 'Emitir orden de compra' }).isDisabled(), 'y no deja emitir sin él')
  await foto(pagina, '2-orden-sin-su-material-1440')
  await pagina.setViewportSize({ width: 390, height: 844 })
  await ventana.locator('[data-sin-su-material]').scrollIntoViewIfNeeded()
  await foto(pagina, '2-orden-sin-su-material-390')
  await pagina.setViewportSize({ width: 1440, height: 1000 })
  await armar('update public.materiales set activo = true where id = $1', [rqa.material])

  ventana = await abrirLaOrden()
  await ventana.locator('#ocd-proveedor').click()
  await pagina.keyboard.type(ruc)
  await pagina.getByRole('option', { name: new RegExp(proveedor) }).first().click()
  await ventana.locator('[id^="ocd-precio-"]').first().fill('55')
  await ventana.getByRole('button', { name: 'Emitir orden de compra' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {})
  const oc = await uno(
    `select c.numero, d.material_id, d.cantidad::float as cantidad from public.requerimiento_lineas l
       join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
       join public.orden_compra_material_detalles d on d.orden_compra_id = c.id where l.id = $1`,
    [rqa.linea],
  )
  comprobar(oc?.material_id === rqa.material && oc.cantidad === rqa.cantidad, `la orden ${oc?.numero ?? '—'} sale por ese material y su cantidad`)
  comprobar(errores.length === 0, `sin errores de consola en Administración ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. La línea de la OT con un material dado de baja
console.log('\n3. El material de la OT')
{
  const ot = await uno(`select id, numero from public.ordenes_trabajo where estado = 'EN_PROCESO' order by numero limit 1`)
  const material = await uno(`select m.id, m.descripcion from public.materiales m join public.categorias_material c on c.id = m.categoria_id where m.activo and c.codigo not like 'ADM%' and not m.de_oficina order by m.descripcion offset 5 limit 1`)
  const [linea] = await armar(
    `insert into public.ot_materiales (orden_id, material_id, cantidad, area_destino, creado_por)
     values ($1, $2, 3, 'MTZ', (select id from public.usuarios where correo = 'diseno.local@metalwork.test')) returning id`,
    [ot.id, material.id],
  )
  await armar('update public.materiales set activo = false where id = $1', [material.id])
  const { pagina, contexto, errores } = await entrar('diseno')
  // En la unidad con código, lo que está puesto en la orden va plegado bajo su enlace (#454).
  const editar = async () => {
    const boton = pagina.getByRole('button', { name: `Editar ${material.descripcion}`, includeHidden: true })
    await boton.waitFor({ state: 'attached' })
    if (!(await boton.isVisible())) await pagina.getByText('Materiales solo de esta OT', { exact: true }).click()
    await boton.click()
  }
  await ir(pagina, `/ordenes/${ot.id}?vista=materiales`)
  await editar()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  comprobar(limpio(await ventana.locator(`#material-${linea.id}`).innerText()).includes(material.descripcion), 'la ventana trae el material de la línea aunque ya no esté en el catálogo')
  comprobar(limpio(await ventana.innerText()).includes('Ya no está en el catálogo: puedes dejarlo o elegir otro.'), 'y lo dice junto al campo')
  // El que se elige y se cancela no queda puesto: corregir la cantidad cambiaba la línea de material.
  await ventana.locator(`#material-${linea.id}`).click()
  await pagina.getByRole('option').nth(3).click()
  comprobar(!limpio(await ventana.locator(`#material-${linea.id}`).innerText()).includes(material.descripcion), 'se elige otro material')
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await ventana.waitFor({ state: 'detached' })
  await editar()
  await ventana.waitFor()
  comprobar(limpio(await ventana.locator(`#material-${linea.id}`).innerText()).includes(material.descripcion), 'y al cancelar y volver a abrir trae el de la línea')
  await foto(pagina, '3-material-dado-de-baja-1440')
  await ventana.locator('input[name="cantidad"]').fill('4.5')
  await ventana.getByRole('button', { name: 'Guardar material' }).click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  const quedo = await uno('select material_id, cantidad::float as cantidad from public.ot_materiales where id = $1', [linea.id])
  comprobar(quedo.cantidad === 4.5 && quedo.material_id === material.id, `la cantidad se corrige y el material es el mismo (${quedo.cantidad})`)
  await pagina.setViewportSize({ width: 390, height: 844 })
  await ir(pagina, `/ordenes/${ot.id}?vista=materiales`)
  await editar()
  await ventana.waitFor()
  await foto(pagina, '3-material-dado-de-baja-390')
  comprobar(errores.length === 0, `sin errores de consola en la OT ${errores.join(' | ')}`)
  await contexto.close()
  await armar('delete from public.ot_materiales where id = $1', [linea.id])
  await armar('update public.materiales set activo = true where id = $1', [material.id])
}

// ------------------------------------------------ 4. Subcontratos cabe en su tarjeta
console.log('\n4. La lista de Subcontratos')
{
  // Uno de mano de obra con el costo por aprobar y dos recibos sin pagar: la fila más ancha que hay.
  const sc = await uno(`select id, numero, tipo::text as tipo, costo_estado::text as costo, costo_pedido_en as pedido, monto from public.subcontratos where estado = 'VIGENTE' order by monto desc limit 1`)
  await armar(`update public.subcontratos set tipo = 'MANO_OBRA', costo_estado = 'POR_APROBAR', costo_pedido_en = now(), monto = 12500 where id = $1`, [sc.id])
  const mirar = async (cuenta, ruta) => {
    const { pagina, contexto, errores } = await entrar(cuenta)
    for (const ancho of [390, 768, 1024, 1093, 1280, 1440]) {
      await pagina.setViewportSize({ width: ancho, height: 1000 })
      await ir(pagina, ruta)
      const m = await pagina.locator('table').first().evaluate((t) => {
        const seVe = (e) => Boolean(e && e.offsetParent !== null)
        const caja = t.parentElement
        return {
          sale: caja.scrollWidth - caja.clientWidth,
          filas: t.querySelectorAll('tbody tr[data-subcontrato]').length,
          columna: [...t.querySelectorAll('thead th')].some((h) => seVe(h) && h.textContent.trim() === 'Recibido'),
          debajo: [...t.querySelectorAll('[data-recibido]')].filter(seVe).length,
        }
      })
      comprobar(m.filas > 0 && m.sale <= 0, `${cuenta} ${ruta} a ${ancho}: la tabla cabe (${m.sale} px de más, ${m.filas} filas)`)
      comprobar(ancho >= 1280 ? m.columna && m.debajo === 0 : !m.columna && m.debajo === m.filas, `${cuenta} a ${ancho}: «Recibido» se lee ${ancho >= 1280 ? 'en su columna' : 'debajo del subcontrato'}, una vez por fila`)
      if ([390, 1024, 1440].includes(ancho) && cuenta !== 'gerencia') await foto(pagina, `4-subcontratos-${cuenta}-${ancho}`)
    }
    comprobar(errores.length === 0, `sin errores de consola en ${ruta} como ${cuenta} ${errores.join(' | ')}`)
    await contexto.close()
  }
  await mirar('administracion', '/subcontratos')
  await mirar('gerencia', '/subcontratos')
  await mirar('rrhh', '/rrhh/subcontratos')
  await armar('update public.subcontratos set tipo = $2, costo_estado = $3, costo_pedido_en = $4, monto = $5 where id = $1', [sc.id, sc.tipo, sc.costo, sc.pedido, sc.monto])
}

// ------------------------------------------------ 5. «Trámites» en la ruta de la documentación
console.log('\n5. La ruta de la documentación y la de la OT')
{
  const rutas = ['/tramites/documentacion', '/tramites/produce']
  for (const [cuenta, entra] of [['contabilidad', false], ['tramitador', true], ['administracion', true]]) {
    const { pagina, contexto } = await entrar(cuenta)
    await ir(pagina, '/tramites/documentacion')
    const unidad = await pagina.locator('a[href^="/tramites/documentacion/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => /documentacion\/[0-9a-f-]{36}/.test(h)))
    for (const ruta of [...rutas, ...(unidad ? [unidad.split('?')[0]] : [])]) {
      await ir(pagina, ruta)
      const migas = pagina.getByRole('navigation', { name: 'Ruta de navegación' })
      const enlace = await migas.locator('a[href="/tramites"]').count()
      const nombre = ruta.replace(/[0-9a-f-]{36}/, '<unidad>')
      if (entra) {
        await migas.locator('a[href="/tramites"]').click().catch(() => {})
        await pagina.waitForURL((u) => u.pathname !== ruta, { timeout: 15000 }).catch(() => {})
        comprobar(new URL(pagina.url()).pathname === '/tramites', `${cuenta} en ${nombre}: «Trámites» lo lleva a Trámites`)
      } else {
        const texto = (await migas.count()) > 0 ? limpio(await migas.innerText()) : ''
        comprobar(enlace === 0, `${cuenta} en ${nombre}: «Trámites» no es un enlace${texto ? ` («${texto}»)` : ''}`)
      }
      if (ruta === '/tramites/produce' && !entra) await foto(pagina, '5-ruta-contabilidad-1440')
    }
    await contexto.close()
  }
}

{
  const { id } = await uno(`select id from public.ordenes_trabajo where estado not in ('ANULADA', 'BORRADOR') order by creado_en limit 1`)
  for (const [cuenta, entra] of [['ventas', false], ['administracion', true]]) {
    const { pagina, contexto } = await entrar(cuenta)
    for (const ruta of [`/ordenes/${id}`, `/ordenes/${id}/expediente`]) {
      await ir(pagina, ruta)
      const nombre = ruta.replace(id, '<ot>')
      const migas = pagina.getByRole('navigation', { name: 'Ruta de navegación' })
      if (new URL(pagina.url()).pathname !== ruta) {
        console.log(`  --  ${cuenta} no abre ${nombre}: esa pantalla no es de su puesto`)
        continue
      }
      const enlace = migas.locator('a[href="/ordenes"]')
      if (entra) {
        await enlace.click().catch(() => {})
        await pagina.waitForURL((u) => u.pathname !== ruta, { timeout: 15000 }).catch(() => {})
        comprobar(new URL(pagina.url()).pathname === '/ordenes', `${cuenta} en ${nombre}: «Órdenes de trabajo» lo lleva a la lista`)
      } else {
        // Una ruta sin ningún enlace no se pinta: en la OT queda solo su título.
        await pagina.locator('main h1').first().waitFor({ timeout: 15000 })
        comprobar((await enlace.count()) === 0, `${cuenta} en ${nombre}: «Órdenes de trabajo» no es un enlace`)
      }
    }
    await contexto.close()
  }
}

// ------------------------------------------------ 6. Quitar un filtro o la traba no pierde el teclado
console.log('\n6. «Limpiar», «Quitar» y «Ya se destrabó» no pierden el teclado')
{
  /** Dónde está el foco, dicho como lo diría la persona. */
  const foco = (pagina) =>
    pagina.evaluate(() => {
      const e = document.activeElement
      return !e || e === document.body ? 'la página' : `${e.tagName.toLowerCase()} «${e.getAttribute('aria-label') || e.id || e.textContent?.trim().slice(0, 30)}»`
    })
  const enfocado = (localizador) => localizador.evaluate((e) => e === document.activeElement)
  /** Con el foco en el botón, lo toca con esa tecla y espera a que el botón se vaya. */
  async function tocar(pagina, boton, tecla) {
    await boton.focus()
    if (tecla === 'clic') await boton.click()
    else if (tecla === 'dedo') await boton.tap()
    else if (tecla === 'Enter sostenido') {
      for (let i = 0; i < 6; i++) {
        await pagina.keyboard.down('Enter')
        await pagina.waitForTimeout(60)
      }
      await pagina.keyboard.up('Enter')
    } else await pagina.keyboard.press(tecla === 'Espacio' ? 'Space' : tecla)
    await boton.waitFor({ state: 'detached', timeout: 20000 })
    await quieta(pagina)
  }

  for (const [cuenta, ruta, campo, boton, nombre] of [
    ['administracion', '/clientes?q=an', 'input[type="search"]', 'Limpiar', 'el buscador de clientes'],
    ['administracion', '/ordenes?q=an', 'input[type="search"]', 'Limpiar', 'el buscador de órdenes'],
    ['almacen', '/almacen/kardex?unidad=an', '#k-material', 'Limpiar', 'el filtro del kardex'],
    ['rrhh', `/rrhh/personal?ingreso=${new Date().getFullYear()}`, 'select[id$="-anio"]', 'Quitar el filtro de ingresó en', 'el filtro de fecha de Personal'],
    ['administracion', '/vehiculos?periodo=mes&dia=2026-12-01', '[data-filtro-periodo]', 'Quitar el filtro de fecha de ingreso', 'el filtro de periodo de Vehículos'],
  ]) {
    const { pagina, contexto, errores } = await entrar(cuenta)
    for (const tecla of ['Enter', 'Espacio', 'clic', 'Enter sostenido']) {
      // «Limpiar» del kardex es un enlace, y Espacio no toca un enlace: baja la página.
      if (tecla === 'Espacio' && ruta.startsWith('/almacen/kardex')) continue
      await ir(pagina, ruta)
      await tocar(pagina, pagina.locator('main').getByRole('button', { name: boton, exact: true }).or(pagina.locator('main').getByRole('link', { name: boton, exact: true })), tecla).catch((e) => console.log(`  --  ${nombre}, ${tecla}: ${e.message.split('\n')[0]}`))
      // El botón se va al tocarlo; la dirección cambia cuando llega la lista.
      await pagina.waitForURL((u) => u.search === '', { timeout: 20000 }).catch(() => {})
      await quieta(pagina)
      const caja = pagina.locator('main').locator(campo).first()
      const url = new URL(pagina.url())
      comprobar(
        (await enfocado(caja)) && url.search === '' && url.pathname === ruta.split('?')[0],
        `${nombre}, con ${tecla}: se quita y el foco queda en su campo (está en ${await foco(pagina)}, ${url.pathname}${url.search})`,
      )
    }
    comprobar(errores.length === 0, `sin errores de consola en ${nombre} ${errores.slice(0, 2).join(' | ')}`)
    await contexto.close()
  }

  // Desde «Limpiar» se sigue escribiendo: la búsqueda nueva sale con lo que se teclea.
  {
    const { pagina, contexto } = await entrar('administracion')
    await ir(pagina, '/clientes?q=an')
    await tocar(pagina, pagina.locator('main').getByRole('button', { name: 'Limpiar', exact: true }), 'Enter')
    await pagina.keyboard.type('sac')
    await pagina.waitForURL((u) => u.searchParams.get('q') === 'sac', { timeout: 15000 }).catch(() => {})
    comprobar(new URL(pagina.url()).searchParams.get('q') === 'sac', `y lo que se escribe enseguida se busca (${new URL(pagina.url()).search})`)
    await foto(pagina, '6-limpiar-1440')
    await contexto.close()
  }

  // Con el dedo la lista queda a la vista: enfocar la caja abriría el teclado encima.
  {
    const { pagina, contexto } = await entrar('administracion', 390, { hasTouch: true, isMobile: true })
    await ir(pagina, '/clientes?q=an')
    const limpiar = pagina.locator('main').getByRole('button', { name: 'Limpiar', exact: true })
    await limpiar.tap()
    await limpiar.waitFor({ state: 'detached', timeout: 20000 })
    comprobar(!(await enfocado(pagina.locator('main input[type="search"]').first())), 'con el dedo, el teclado del teléfono no se abre encima de la lista')
    await contexto.close()
  }

  // «Ya se destrabó» en el reporte de un trabajo sin orden.
  {
    const marca = `Prueba del banco ${sello}`
    const { pagina, contexto, errores } = await entrar('sup.mtz')
    await ir(pagina, '/avance/trabajos/nueva')
    await pagina.fill('#descripcion', `Cabina de pintura ${sello}`)
    await pagina.fill('#trabajo', marca)
    await pagina.getByRole('button', { name: 'Registrar el trabajo' }).click()
    await pagina.waitForURL((u) => /\/avance\/trabajos\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 })
    await quieta(pagina)
    const { id } = await uno('select id from public.flota_unidades where trabajo = $1', [marca])
    await pagina.getByRole('button', { name: 'Reportar', exact: true }).click()
    const ventana = pagina.getByRole('dialog')
    await ventana.waitFor()
    const traba = ventana.locator('input[name="impedimento"]')
    const destrabar = ventana.getByRole('button', { name: 'Ya se destrabó' })
    for (const tecla of ['Enter', 'Espacio', 'clic', 'Enter sostenido']) {
      // Con todo lo obligatorio puesto: si el Enter mandara el reporte, entraría.
      await ventana.locator('#rf-descripcion').fill('Se cortó el refuerzo rajado')
      await traba.fill('Falta la plancha')
      await tocar(pagina, destrabar, tecla)
      comprobar(await enfocado(traba), `la traba del reporte, con ${tecla}: se vacía y el foco queda en su campo (está en ${await foco(pagina)})`)
      comprobar((await traba.inputValue()) === '' && (await ventana.isVisible()), 'y la ventana sigue abierta')
    }
    await foto(pagina, '6-ya-se-destrabo-1440')
    comprobar((await uno('select count(*)::int as n from public.flota_avances where flota_id = $1', [id])).n === 0, 'ningún Enter mandó el reporte')
    comprobar(errores.length === 0, `sin errores de consola en el reporte ${errores.slice(0, 2).join(' | ')}`)
    await contexto.close()
  }
}

{
  // Con la red lenta, «Limpiar» del kardex no le quita el cursor a quien ya escribe en otra ventana.
  const { pagina, contexto } = await entrar('almacen')
  await ir(pagina, '/almacen/kardex?unidad=an')
  await pagina.route((u) => u.pathname === '/almacen/kardex' && !u.searchParams.has('unidad'), async (ruta) => {
    await new Promise((r) => setTimeout(r, 4000))
    await ruta.continue().catch(() => {})
  })
  await pagina.getByRole('link', { name: 'Limpiar' }).click()
  await pagina.getByRole('button', { name: 'Registrar salida' }).first().click()
  const recibe = pagina.getByRole('dialog').locator('#sal-motivo')
  await recibe.fill('Vale 12')
  await pagina.waitForURL((u) => !u.searchParams.has('unidad'), { timeout: 30000 })
  await pagina.waitForTimeout(800)
  await pagina.keyboard.type('34')
  comprobar((await recibe.inputValue()) === 'Vale 1234', `con la red lenta, lo que se escribe en la salida no se corta (${await recibe.inputValue()})`)
  await contexto.close()
}

// ------------------------------------------------ 7. La descarga que se pide sin sesión
console.log('\n7. Una descarga pedida sin sesión')
{
  for (const ancho of [1440, 390]) {
    const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 }, timezoneId: 'America/Lima', locale: 'es-PE', acceptDownloads: true })
    const pagina = await contexto.newPage()
    const errores = []
    pagina.on('pageerror', (e) => errores.push(e.message))
    await ir(pagina, '/almacen/kardex/excel')
    comprobar(new URL(pagina.url()).pathname === '/ingresar', `a ${ancho}, sin sesión, el Excel del kardex manda a ingresar`)
    await pagina.fill('input[type="email"]', 'almacen.local@metalwork.test')
    await pagina.fill('input[type="password"]', CLAVE)
    const [bajada] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }).catch(() => null), pagina.click('button[type="submit"]')])
    comprobar(/\.xlsx$/.test(bajada?.suggestedFilename() ?? ''), `al ingresar se baja el archivo (${bajada?.suggestedFilename() ?? 'ninguno'})`)
    const seguir = pagina.getByRole('button', { name: 'Ir al inicio' })
    await seguir.waitFor({ timeout: 15000 }).catch(() => {})
    comprobar((await pagina.getByText('Ya ingresaste. Se está abriendo lo que pediste; si es un archivo, espera a que se descargue.').count()) === 1 && (await seguir.count()) === 1, 'y la pantalla dice que ya ingresó, sin el botón girando')
    comprobar(await pagina.evaluate(() => document.activeElement?.getAttribute('role') === 'status'), 'el cursor queda en ese aviso')
    comprobar(!(await pagina.getByText('Usa el correo que te dio').isVisible()) && !(await pagina.getByText('Restablecer contraseña').isVisible()), 'y ya no pide el correo ni la contraseña')
    await foto(pagina, `7-descarga-sin-sesion-${ancho}`)
    await Promise.all([pagina.waitForURL((u) => u.pathname === '/', { timeout: 30000 }).catch(() => {}), seguir.click({ timeout: 5000 }).catch(() => {})])
    comprobar(new URL(pagina.url()).pathname === '/' && (await pagina.locator('main h1').first().isVisible().catch(() => false)), '«Ir al inicio» lo lleva a su inicio')
    comprobar(errores.length === 0, `sin errores en el ingreso ${errores.slice(0, 2).join(' | ')}`)
    await contexto.close()
  }
  // A una pantalla se llega como siempre, sin ese aviso.
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima', locale: 'es-PE' })
  const pagina = await contexto.newPage()
  await ir(pagina, '/almacen/kardex?unidad=an')
  await pagina.fill('input[type="email"]', 'almacen.local@metalwork.test')
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([pagina.waitForURL((u) => u.pathname === '/almacen/kardex', { timeout: 30000 }).catch(() => {}), pagina.click('button[type="submit"]')])
  comprobar(new URL(pagina.url()).pathname + new URL(pagina.url()).search === '/almacen/kardex?unidad=an', 'y a una pantalla se llega como siempre, con su filtro')
  await contexto.close()
}

// ------------------------------------------------ 8. «Mis órdenes de compra» y el administrador
console.log('\n8. «Mis órdenes de compra» no es del administrador, que no tiene área')
{
  const { correo } = await uno(`select u.correo from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo limit 1`)
  for (const [quien, cuenta, suya] of [['el administrador', correo, false], ['Contabilidad', 'contabilidad.local@metalwork.test', true]]) {
    const { pagina, contexto, errores } = await entrar(cuenta)
    await ir(pagina, '/')
    const texto = limpio(await pagina.locator('body').innerText())
    comprobar(!/No se pudo contar/.test(texto) && !/sin comprobar/.test(texto), `el inicio de ${quien} cuenta todo lo que le toca`)
    comprobar((await pagina.locator('nav a[href="/compras/mi-area"]').count()) > 0 === suya, `«Mis órdenes de compra» ${suya ? 'está' : 'no está'} en el menú de ${quien}`)
    await ir(pagina, '/compras/mi-area')
    await pagina.waitForURL((u) => suya || u.pathname === '/compras/ordenes', { timeout: 15000 }).catch(() => {})
    await quieta(pagina)
    const titulo = limpio(await pagina.locator('main h1').first().innerText())
    comprobar(titulo === (suya ? 'Mis órdenes de compra' : 'Órdenes de compra de oficina'), `al abrirla, ${quien} ve «${titulo}»`)
    comprobar(errores.length === 0, `sin errores de consola para ${quien} ${errores.slice(0, 2).join(' | ')}`)
    await contexto.close()
  }
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} ${fallas.length === 1 ? 'falla' : 'fallas'}:\n - ${fallas.join('\n - ')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
