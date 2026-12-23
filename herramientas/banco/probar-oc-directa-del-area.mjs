/**
 * La OC directa de las áreas administrativas (migración 20261204420000), con
 * clic real y la cuenta de cada puesto, nunca ADMIN. El proveedor y el insumo
 * salen de la base de Administración (migración 20261212100000): los siembra ella,
 * con su sesión.
 *
 *   1. RR. HH. halla «Mis órdenes de compra» en su menú, abre «Nueva OC de tu
 *      área» (el código interno nace OFICINA) y emite con tres toques: queda una
 *      sola OC, de Recursos Humanos, esperando a Gerencia.
 *   2. Contabilidad emite la suya (por la función, con su sesión): RR. HH. no la
 *      ve, y Contabilidad no ve la de RR. HH.
 *   3. Gerencia, en Aprobación, ve «Oficina de Recursos Humanos: la recibe el área» y la
 *      aprueba con su botón: no va a recojo, y a Tesorería le llega el aviso.
 *   4. Tesorería la ve en Cuentas por pagar (es con boleta).
 *   5. Logística la ve en Órdenes de compra con «La recibe Recursos Humanos» y
 *      sin «Mandar a recojo».
 *   6. RR. HH. adjunta la boleta, descarga el PDF de la OC y marca «Recibido»
 *      con tres toques: queda recibida una vez, a su nombre.
 *   7. En el teléfono (390) nada se desliza de costado; Almacén no entra.
 *   8. Lo que faltaba (migración 20261204800000): Administración no ve la OC de
 *      RR. HH. en Órdenes de compra; el aviso del pago le llega a RR. HH. y la
 *      lleva a su fila; y tras un rechazo en otra fila, «Recibido» deja el
 *      cursor en la fila recibida.
 *   9. El pago avisa a toda el área (migración 20261207100000): el aviso le llega
 *      también a la otra cuenta de RR. HH., que entra y llega a la fila; y en
 *      Cuentas por pagar la boleta que falta la tiene Recursos Humanos, no
 *      Logística.
 *
 * Capturas en CAPTURAS/oc-directa-del-area. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_CHROMIUM, CAPTURAS, BANCO_BASE (mw_demo) y el
 * correo de cada cuenta si no es `<puesto>.local@metalwork.test`.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { esperarReactAlNavegar } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = join(process.env.CAPTURAS ?? '/tmp/banco-capturas', 'oc-directa-del-area')
const cuenta = (puesto) => process.env[puesto.toUpperCase()] ?? `${puesto}.local@metalwork.test`
const PUESTOS = ['rrhh', 'contabilidad', 'administracion', 'gerencia', 'tesoreria', 'logistica', 'almacen']
const CUENTAS = Object.fromEntries(PUESTOS.map((p) => [p, cuenta(p)]))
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let v = await leer()
  while (!cumple(v) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 250))
    v = await leer()
  }
  return v
}

const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'
const MONITOR = { width: 1440, height: 900 }
const TELEFONO = { width: 390, height: 844 }
const errores = []
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

/**
 * La red quieta, sin colgarse: Chromium deja a veces una precarga del menú abierta
 * para siempre y `networkidle` no llega nunca (ver probar-oc-de-varios-rq.mjs). Se
 * espera la carga completa y, a lo sumo diez segundos, la red quieta.
 */
const quieta = (pagina) => pagina.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
async function ir(pagina, url) {
  const respuesta = await pagina.goto(url, { waitUntil: 'load' })
  await quieta(pagina)
  return respuesta
}

async function entrar(puesto, viewport = MONITOR) {
  const contexto = await navegador.newContext({ viewport, deviceScaleFactor: 2, timezoneId: 'America/Lima', hasTouch: viewport.width < 500, acceptDownloads: true })
  const pagina = esperarReactAlNavegar(await contexto.newPage())
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${puesto}: ${m.text().slice(0, 300)}`)
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', CUENTAS[puesto])
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${CUENTAS[puesto]}`)
  await quieta(pagina)
  return { pagina, contexto }
}
const captura = (pagina, nombre) => pagina.screenshot({ path: join(CAPTURAS, nombre), fullPage: true, animations: 'disabled' })
async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate((selector) => {
    const de = (el) => (el ? el.scrollWidth - el.clientWidth : 0)
    return { pagina: de(document.documentElement), ventana: de(document.querySelector(selector)) }
  }, VENTANA)
  comprobar(sobra.pagina <= 1 && sobra.ventana <= 1, `${donde}: nada se desliza de costado (${JSON.stringify(sobra)})`)
}
async function elegir(pagina, disparador, texto) {
  await disparador.click()
  const caja = pagina.locator('input[type="search"]:focus')
  await caja.waitFor({ timeout: 10000 })
  await caja.fill(texto)
  await pagina.locator('[role="option"]', { hasText: texto }).first().click()
}

// ---------------------------------------------------------------- siembra
const SUFIJO = String(100000 + (Date.now() % 900000))
const PROVEEDOR = `LIBRERIA OFICINA ${SUFIJO} S.A.C.`
const MOTIVO_RRHH = `Papel y tóner para la oficina de RR. HH. (${SUFIJO})`
const MOTIVO_CONTA = `Archivadores para Contabilidad (${SUFIJO})`
const ids = Object.fromEntries((await consulta(`select correo, id from usuarios where correo = any($1)`, [Object.values(CUENTAS)])).map((f) => [f.correo, f.id]))
for (const [p, c] of Object.entries(CUENTAS)) if (!ids[c]) throw new Error(`Falta la cuenta de ${p} (${c}) en la base del banco: preparar.sh crea las cuentas locales.`)
async function como(puesto) {
  const sub = puesto ? ids[CUENTAS[puesto]] : ''
  await consulta(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $3, false),
                         set_config('request.jwt.claims', $2, false)`, [sub, puesto ? JSON.stringify({ sub, role: 'authenticated' }) : '', puesto ? 'authenticated' : ''])
}
async function rucLibre() {
  for (;;) {
    const cuerpo = `20${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    const [fila] = await consulta(
      `select n from (select $1 || d as n from generate_series(0, 9) d) x
        where public.ruc_es_valido(n) and not exists (select 1 from proveedores t where t.numero_documento = n) limit 1`,
      [cuerpo],
    )
    if (fila) return fila.n
  }
}
// Quien da de alta el proveedor es quien lleva el padrón; Administración lo suma a su base, y ahí mismo da de alta su
// insumo de oficina: la OC del área elige solo de esa base (migración 20261212100000).
const [{ id: proveedor }] = await consulta(
  `insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Jr. de prueba 120, Trujillo', '999 120 120') returning id`,
  [await rucLibre(), PROVEEDOR],
)
const [{ id: und }] = await consulta(`select id from unidades_medida where codigo = 'UND'`)
const PAPEL = `Papel bond A4 oficina ${SUFIJO}`
await como('administracion')
await consulta('select * from public.proveedor_de_oficina($1, true)', [proveedor])
const [{ material_id: papel }] = await consulta(
  `select material_id from public.registrar_insumo_de_oficina(gen_random_uuid(), $1, 'MAT', (select id from categorias_material where codigo = 'ADM_PAP'), $2)`,
  [PAPEL, und],
)
// Y uno de planta, del padrón de Logística: no se ofrece en la OC de la oficina.
await como(null)
const DE_PLANTA = `ACEROS DE PLANTA ${SUFIJO} S.A.C.`
await consulta(`insert into proveedores (numero_documento, razon_social, direccion, telefono) values ($1, $2, 'Jr. de prueba 121, Trujillo', '999 120 121')`,
  [await rucLibre(), DE_PLANTA])
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
const rutaPdf = join(CAPTURAS, 'boleta.pdf')
writeFileSync(rutaPdf, PDF)

let ocRrhh = null
try {
  // ---------------------------------------------------------------- 1. RR. HH. emite
  {
    const { pagina, contexto } = await entrar('rrhh')
    comprobar((await pagina.locator('nav a[href="/compras/mi-area"]').count()) > 0, '[RR. HH.] «Mis órdenes de compra» está en su menú')
    await ir(pagina, `${BASE}/compras/mi-area`)
    comprobar(limpio(await pagina.locator('h1').first().innerText()) === 'Mis órdenes de compra', '[RR. HH.] la pantalla abre con su título')
    const v = pagina.locator(VENTANA)
    await pagina.getByRole('button', { name: /Nueva OC de tu área/ }).click()
    await v.waitFor()
    comprobar(limpio(await v.innerText()).includes('Gerencia la aprueba, Tesorería la paga'), '[RR. HH.] la ventana dice el camino: Gerencia aprueba, Tesorería paga')
    comprobar((await v.locator('#ocd-codigo').inputValue().catch(() => '')) === 'OFICINA', '[RR. HH.] el código interno nace OFICINA')
    comprobar(limpio(await v.innerText()).includes('Si no está en la base de Administración, pídele a Administración que lo registre o lo sume.'),
      '[RR. HH.] sin permiso de proveedores, la ventana dice a quién pedir el proveedor que falta')
    {
      // Y lo dice donde se busca: escribió uno que solo está en el padrón de Logística.
      await v.locator('#ocd-proveedor').click()
      const caja = pagina.locator('input[type="search"]:focus')
      await caja.waitFor({ timeout: 10000 })
      await caja.fill(DE_PLANTA)
      const lista = limpio(await pagina.locator('[role="listbox"]').last().innerText().catch(() => ''))
      comprobar(!lista.includes(DE_PLANTA) && lista.includes('pídele a Administración que lo registre o lo sume'),
        `[RR. HH.] al buscar uno que es solo de Logística no sale, y la lista dice a quién pedirlo (${lista.slice(0, 160)})`)
      await caja.press('Escape')
    }
    await elegir(pagina, v.locator('#ocd-proveedor'), PROVEEDOR)
    await v.locator('#ocd-motivo').fill(MOTIVO_RRHH)
    await elegir(pagina, v.locator('[id^="ocd-mat-"]').first(), PAPEL)
    await v.locator('[id^="ocd-cant-"]').first().fill('10')
    await v.locator('[id^="ocd-precio-"]').first().fill('18.50')
    // Con boleta: Tesorería la paga directo en Cuentas por pagar.
    await v.locator('#ocd-comprobante').selectOption('false')
    await sinDesborde(pagina, '[RR. HH.] ventana en monitor')
    await v.screenshot({ path: join(CAPTURAS, 'rrhh-nueva-oc-1440.png'), animations: 'disabled' })
    const emitir = v.getByRole('button', { name: 'Emitir orden de compra' })
    await emitir.click()
    await emitir.click({ timeout: 500 }).catch(() => {})
    await emitir.click({ timeout: 500 }).catch(() => {})
    const filas = await hasta(
      () => consulta(
        `select o.id, o.numero, o.aprobacion, o.codigo_interno, o.recojo, o.con_factura, a.codigo as area
           from ordenes_compra_materiales o left join areas a on a.id = o.area_id where o.motivo = $1`,
        [MOTIVO_RRHH],
      ),
      (f) => f.length > 0,
    )
    comprobar(filas.length === 1, `[RR. HH.] tres toques dejan una sola OC (${filas.map((f) => f.numero).join(', ') || 'ninguna'})`)
    ocRrhh = filas[0] ?? null
    comprobar(ocRrhh?.area === 'RRH' && ocRrhh?.aprobacion === 'POR_APROBAR' && ocRrhh?.codigo_interno === 'OFICINA' && ocRrhh?.con_factura === false,
      `[RR. HH.] es de Recursos Humanos, con boleta, espera a Gerencia y va a OFICINA (${JSON.stringify(ocRrhh)})`)
    if (ocRrhh) {
      const fila = pagina.locator(`tr[data-compra="${ocRrhh.numero}"]`)
      await fila.waitFor({ timeout: 20000 }).catch(() => {})
      comprobar(limpio(await fila.innerText().catch(() => '')).includes('Espera a Gerencia'), '[RR. HH.] la fila dice «Espera a Gerencia»')
      comprobar((await fila.getByRole('button', { name: /Recibido/ }).count()) === 0, '[RR. HH.] sin «Recibido» mientras no la aprueban')
      // La que espera a Gerencia también se descarga, con la marca POR APROBAR
      // (antes no tenía enlace y la ruta daba 409: Logística no podía descargar
      // sus OC recién hechas, 2026-12-09).
      const [descarga] = await Promise.all([
        pagina.waitForEvent('download', { timeout: 30000 }),
        fila.locator('a[href$="/pdf"]', { hasText: 'PDF' }).click(),
      ])
      const ruta = join(CAPTURAS, descarga.suggestedFilename())
      await descarga.saveAs(ruta)
      comprobar(descarga.suggestedFilename().endsWith('-POR-APROBAR.pdf'), `[RR. HH.] descarga la OC por aprobar (${descarga.suggestedFilename()})`)
      const textoPdf = limpio(execFileSync('pdftotext', ['-layout', ruta, '-']).toString())
      comprobar(textoPdf.includes('NO ENVIAR AL PROVEEDOR') && textoPdf.includes('PENDIENTE DE GERENCIA') && textoPdf.includes('OFICINA · RECURSOS HUMANOS'),
        '[RR. HH.] el PDF por aprobar lleva la marca, la firma pendiente y «COMPRA PARA: OFICINA · RECURSOS HUMANOS»')
    }
    await contexto.close()
  }
  if (!ocRrhh) throw new Error('Sin la OC de RR. HH. no se puede seguir.')

  // ---------------------------------------------------------------- 2. Contabilidad emite la suya
  await como('contabilidad')
  const [{ id: ocConta }] = await consulta(
    `select public.emitir_compra_del_area(gen_random_uuid(), $1, $2, $3, $4::jsonb, null, 'CONTADO', 0, 'PEN', false, 'OFICINA') as id`,
    [proveedor, `COT-CON-${SUFIJO}`, MOTIVO_CONTA, JSON.stringify([{ material_id: papel, cantidad: 4, precio: 12 }])],
  )
  await como(null)
  await consulta('set constraints all immediate')
  const [{ numero: numeroConta }] = await consulta(`select numero from ordenes_compra_materiales where id = $1`, [ocConta])
  {
    const { pagina, contexto } = await entrar('contabilidad', TELEFONO)
    await ir(pagina, `${BASE}/compras/mi-area`)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(texto.includes(numeroConta) && !texto.includes(ocRrhh.numero), `[Contabilidad] ve su ${numeroConta} y no la ${ocRrhh.numero} de RR. HH.`)
    await sinDesborde(pagina, '[Contabilidad] teléfono')
    await captura(pagina, 'contabilidad-mis-oc-390.png')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 3. Gerencia aprueba
  {
    const { pagina, contexto } = await entrar('gerencia')
    await ir(pagina, `${BASE}/compras/aprobacion`)
    const tarjeta = pagina.locator(`[id="OC-${ocRrhh.id}"]`)
    await tarjeta.waitFor({ timeout: 20000 }).catch(() => {})
    const dicho = limpio(await tarjeta.innerText().catch(() => ''))
    comprobar(dicho.includes('Oficina de Recursos Humanos: la recibe el área'), `[Gerencia] ve para qué oficina es: «${dicho.slice(0, 200)}»`)
    await tarjeta.screenshot({ path: join(CAPTURAS, 'gerencia-aprobacion-1440.png'), animations: 'disabled' }).catch(() => {})
    await tarjeta.getByRole('button', { name: 'Aprobar', exact: true }).click()
    const estado = await hasta(
      async () => (await consulta(`select aprobacion, recojo from ordenes_compra_materiales where id = $1`, [ocRrhh.id]))[0],
      (f) => f?.aprobacion === 'APROBADA',
    )
    comprobar(estado?.aprobacion === 'APROBADA' && estado?.recojo === null, `[Gerencia] la aprueba y no va a recojo (${JSON.stringify(estado)})`)
    await contexto.close()
  }
  const avisos = await hasta(
    () => consulta(
      `select u.correo, n.titulo, n.ruta as enlace from notificaciones n join usuarios u on u.id = n.usuario_id where n.origen_id = $1`,
      [ocRrhh.id],
    ),
    (f) => f.some((a) => a.correo === CUENTAS.tesoreria),
  )
  const aTesoreria = avisos.find((a) => a.correo === CUENTAS.tesoreria)
  comprobar(Boolean(aTesoreria) && aTesoreria.titulo.includes('Recursos Humanos') && aTesoreria.enlace === '/tesoreria/por-pagar',
    `[Tesorería] le llegó el aviso con su enlace (${JSON.stringify(aTesoreria)})`)
  const aRrhh = avisos.find((a) => a.correo === CUENTAS.rrhh)
  comprobar(Boolean(aRrhh) && aRrhh.enlace === '/compras/mi-area', `[RR. HH.] le llegó el aviso de la aprobación a su pantalla (${JSON.stringify(aRrhh)})`)
  comprobar(!avisos.some((a) => a.correo === CUENTAS.logistica && /recojo|conductor/i.test(a.titulo)), '[Logística] no recibe un aviso de recojo')

  // ---------------------------------------------------------------- 4. Tesorería la ve por pagar
  {
    const { pagina, contexto } = await entrar('tesoreria')
    await ir(pagina, `${BASE}/tesoreria/por-pagar`)
    comprobar(limpio(await pagina.locator('main').innerText()).includes(ocRrhh.numero), `[Tesorería] la ${ocRrhh.numero} está en Cuentas por pagar`)
    // La boleta que falta la adjunta el área que la emitió, no Logística.
    const ficha = pagina.locator(`[id="compra-${ocRrhh.id}"]`)
    const deQuien = await ficha.locator('[data-falta-de]').evaluateAll((li) => li.map((x) => `${x.getAttribute('data-falta-de')}: ${x.textContent.replace(/\s+/g, ' ').trim()}`))
    comprobar(deQuien.some((t) => t.startsWith('Recursos Humanos:') && t.includes('la boleta del proveedor') && t.includes('Lo tiene Recursos Humanos'))
      && !deQuien.some((t) => t.startsWith('Logística:')),
      `[Tesorería] la boleta que falta la tiene Recursos Humanos, no Logística (${JSON.stringify(deQuien)})`)
    await ficha.scrollIntoViewIfNeeded().catch(() => {})
    await captura(pagina, 'tesoreria-boleta-la-tiene-el-area-1440.png')
    await contexto.close()
  }

  // ---------------------------------------------------------------- 5. Logística
  {
    const { pagina, contexto } = await entrar('logistica')
    await ir(pagina, `${BASE}/compras/ordenes`)
    const fila = pagina.locator(`tr[data-compra="${ocRrhh.numero}"]`)
    const texto = limpio(await fila.innerText().catch(() => ''))
    comprobar(texto.includes('La recibe Recursos Humanos'), `[Logística] la fila dice «La recibe Recursos Humanos» (${texto.slice(0, 200)})`)
    comprobar((await fila.getByRole('button', { name: /Mandar a recojo/ }).count()) === 0, '[Logística] sin «Mandar a recojo»')
    comprobar((await fila.getByRole('button', { name: /Adjuntar|Corregir/ }).count()) === 0,
      '[Logística] la consulta: sin «Adjuntar» ni «Corregir» (los hace el área)')
    // El recorrido (plegado: se lee el texto entero de la fila) no pasa por el conductor ni el almacén.
    const recorrido = limpio(await fila.textContent().catch(() => ''))
    comprobar(recorrido.includes('Cuando llegue, la marca «Recibido»') && !/Mandarla a recojo|Programar el recojo|Llegada al almacén|Validación de Almacén/.test(recorrido),
      `[Logística] el recorrido espera que el área la marque «Recibido», sin recojo ni almacén (${recorrido.slice(recorrido.indexOf("Recorrido"), recorrido.indexOf("Recorrido") + 500)})`)
    await contexto.close()
  }

  // ---------------------------------------------------------------- 6. RR. HH. adjunta, descarga y recibe
  {
    const { pagina, contexto } = await entrar('rrhh')
    await ir(pagina, `${BASE}/compras/mi-area`)
    const fila = pagina.locator(`tr[data-compra="${ocRrhh.numero}"]`)
    const globo = limpio(await pagina.locator('nav a[href="/compras/mi-area"]').first().innerText().catch(() => ''))
    comprobar(/\d/.test(globo), `[RR. HH.] el menú cuenta lo que le toca en «Mis órdenes de compra» (${globo})`)
    const texto = limpio(await fila.innerText())
    comprobar(texto.includes('Aprobada · en Tesorería') && texto.includes('Te falta adjuntar la boleta y marcar «Recibido» cuando llegue.'),
      `[RR. HH.] la fila dice en qué va y lo que le falta (${texto.slice(0, 220)})`)

    const [descarga] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 30000 }),
      fila.locator('a[href$="/pdf"]', { hasText: 'PDF' }).click(),
    ])
    const ruta = join(CAPTURAS, descarga.suggestedFilename())
    await descarga.saveAs(ruta)
    comprobar(Boolean(ruta.endsWith('.pdf')), `[RR. HH.] descarga el PDF de su OC (${descarga.suggestedFilename()})`)
    const textoPdf = limpio(execFileSync('pdftotext', ['-layout', ruta, '-']).toString())
    comprobar(textoPdf.includes('Se entrega en la oficina de Recursos Humanos') && !textoPdf.includes('Logística coordina'),
      '[RR. HH.] el PDF le dice al proveedor que se entrega en la oficina de Recursos Humanos')
    comprobar(textoPdf.includes('OFICINA · RECURSOS HUMANOS') && !textoPdf.includes('POR APROBAR'),
      '[RR. HH.] aprobada, el PDF sale sin la marca y dice «COMPRA PARA: OFICINA · RECURSOS HUMANOS»')
    // La firma es del puesto, no de la persona, y el archivo se guarda por proveedor (DKS, 2026-12-10).
    comprobar(/APROBADO POR:\s+GERENCIA · \d{2}\/\d{2}\/\d{4}/.test(textoPdf),
      `[RR. HH.] «APROBADO POR: GERENCIA», sin el nombre de quien aprobó (${textoPdf.slice(textoPdf.indexOf('APROBADO POR'), textoPdf.indexOf('APROBADO POR') + 60)})`)
    comprobar(new RegExp(`^MW-LIBRERIA-OFICINA-[A-Z0-9-]+-${ocRrhh.numero.replace(/-MW$/, '')}\\.pdf$`).test(descarga.suggestedFilename()),
      `[RR. HH.] el archivo se llama MW-(PROVEEDOR)-OC-… (${descarga.suggestedFilename()})`)

    await fila.getByRole('button', { name: `Adjuntar el comprobante de la ${ocRrhh.numero}` }).click()
    const v = pagina.locator(VENTANA)
    await v.waitFor()
    await v.locator('input[type="file"]').setInputFiles(rutaPdf)
    await v.getByRole('button', { name: 'Adjuntar', exact: true }).click()
    const docs = await hasta(
      () => consulta(`select tipo, subido_por from documentos_compra_material where orden_compra_id = $1 and anulado_en is null`, [ocRrhh.id]),
      (f) => f.length > 0,
    )
    comprobar(docs.length === 1 && docs[0].tipo === 'COMPROBANTE' && docs[0].subido_por === ids[CUENTAS.rrhh], `[RR. HH.] adjunta la boleta a su nombre (${JSON.stringify(docs)})`)
    const errorVentana = limpio(await v.locator('[role="alert"]').innerText().catch(() => ''))
    comprobar(errorVentana === '', `[RR. HH.] la ventana no dice error (${errorVentana})`)
    await v.getByRole('button', { name: 'Cerrar' }).first().click().catch(() => {})
    await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})

    // «Recibido» no se deshace: pide confirmarlo, y «Cancelar» no marca nada.
    await fila.getByRole('button', { name: `Marcar recibida la ${ocRrhh.numero}` }).click()
    await v.waitFor()
    comprobar(limpio(await v.innerText()).includes('no se deshace'), '[RR. HH.] «Recibido» pide confirmarlo y dice que no se deshace')
    await v.getByRole('button', { name: 'Cancelar' }).click()
    await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
    const [{ recibida_en: tras }] = await consulta(`select recibida_en from ordenes_compra_materiales where id = $1`, [ocRrhh.id])
    comprobar(tras === null, '[RR. HH.] con «Cancelar» no queda recibida')
    await fila.getByRole('button', { name: `Marcar recibida la ${ocRrhh.numero}` }).click()
    await v.waitFor()
    const recibido = v.getByRole('button', { name: 'Sí, ya llegó' })
    await recibido.click()
    await recibido.click({ timeout: 500 }).catch(() => {})
    await recibido.click({ timeout: 500 }).catch(() => {})
    const recibida = await hasta(
      async () => (await consulta(`select recibida_en, recibida_por from ordenes_compra_materiales where id = $1`, [ocRrhh.id]))[0],
      (f) => f?.recibida_en !== null,
    )
    comprobar(recibida?.recibida_por === ids[CUENTAS.rrhh], '[RR. HH.] la marca «Recibido» a su nombre')
    await fila.getByText('Recibida · falta el pago').waitFor({ timeout: 20000 }).catch(() => {})
    comprobar(limpio(await fila.innerText()).includes('Recibida · falta el pago'), '[RR. HH.] la fila pasa a «Recibida · falta el pago»')
    await quieta(pagina)
    await sinDesborde(pagina, '[RR. HH.] monitor')
    await captura(pagina, 'rrhh-mis-oc-1440.png')
    await contexto.close()
  }

  {
    const { pagina, contexto } = await entrar('gerencia')
    await ir(pagina, `${BASE}/compras/aprobacion`)
    comprobar((await pagina.locator(`tr[data-anulable="${ocRrhh.numero}"]`).count()) === 0, '[Gerencia] la OC recibida no tiene «Anular»')
    const detalle = pagina.locator('details', { hasText: 'ya no se anul' })
    if (await detalle.count()) await detalle.locator('summary').click()
    const razon = limpio(await detalle.locator('li', { hasText: ocRrhh.numero }).innerText().catch(() => ''))
    comprobar(razon.includes('ya la recibió Recursos Humanos'), `[Gerencia] y la ve aparte, con el porqué: «${razon}»`)
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('logistica')
    await ir(pagina, `${BASE}/compras/ordenes`)
    const texto = limpio(await pagina.locator(`tr[data-compra="${ocRrhh.numero}"]`).innerText().catch(() => ''))
    comprobar(texto.includes('Recibida por Recursos Humanos') && !texto.includes('Sin fecha prometida'),
      `[Logística] la ve «Recibida por Recursos Humanos», sin el plazo de Logística (${texto.slice(0, 200)})`)
    const fila = pagina.locator(`tr[data-compra="${ocRrhh.numero}"]`)
    const recorrido = limpio(await fila.textContent().catch(() => ''))
    comprobar(recorrido.includes('Recibida en la oficina') && !recorrido.includes('Completa: llegó todo'),
      `[Logística] el recorrido lo cierra «Recibida en la oficina», no «Completa» del almacén (${recorrido.slice(recorrido.indexOf("Recorrido"), recorrido.indexOf("Recorrido") + 500)})`)
    comprobar((await fila.getByRole('button', { name: /Corregir/ }).count()) === 0, '[Logística] la recibida ya no se corrige: sin «Corregir»')
    await contexto.close()
  }
  {
    // En el código interno (Códigos internos › Costeo y Gasto por código) decía «Por mandar a recojo».
    const { pagina, contexto } = await entrar('gerencia')
    const [{ codigo_interno: codigo }] = await consulta(`select codigo_interno from ordenes_compra_materiales where id = $1`, [ocRrhh.id])
    for (const ruta of [`/codigos-internos/detalle?${new URLSearchParams({ codigo, vista: 'costeo' })}`,
                        `/requerimientos/gasto-por-codigo/detalle?${new URLSearchParams({ codigo })}`]) {
      await ir(pagina, `${BASE}${ruta}`)
      const texto = limpio(await pagina.locator(`tr[data-compra="${ocRrhh.id}"]`).first().innerText().catch(() => ''))
      comprobar(texto.includes('Recibida por Recursos Humanos') && !texto.includes('Por mandar a recojo'),
        `[Gerencia] en ${ruta.split('?')[0]} dice «Recibida por Recursos Humanos» (${texto.slice(0, 200)})`)
    }
    await contexto.close()
  }

  // ---------------------------------------------------------------- 7. Teléfono, Administración y quien no entra
  {
    const { pagina, contexto } = await entrar('rrhh', TELEFONO)
    await ir(pagina, `${BASE}/compras/mi-area`)
    await sinDesborde(pagina, '[RR. HH.] teléfono')
    await captura(pagina, 'rrhh-mis-oc-390.png')
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('administracion')
    await ir(pagina, `${BASE}/compras/mi-area`)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(!texto.includes(ocRrhh.numero) && !texto.includes(numeroConta), '[Administración] no ve las OC de RR. HH. ni de Contabilidad')
    comprobar((await pagina.getByRole('button', { name: /Nueva OC de tu área/ }).count()) === 1, '[Administración] tiene «Nueva OC de tu área»')
    await captura(pagina, 'administracion-mis-oc-1440.png')
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('almacen')
    await ir(pagina, `${BASE}/compras/mi-area`)
    comprobar(pagina.url().includes('/sin-permiso'), `[Almacén] no entra (${pagina.url()})`)
    await contexto.close()
  }
  // ---------------------------------------------------------------- 8. Lo que faltaba (migración 20261204800000)
  // Administración ya no ve la OC de RR. HH. en Órdenes de compra.
  {
    const { pagina, contexto } = await entrar('administracion')
    await ir(pagina, `${BASE}/compras/ordenes`)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(!texto.includes(ocRrhh.numero) && !texto.includes(numeroConta),
      `[Administración] en Órdenes de compra no ve las OC de RR. HH. (${ocRrhh.numero}) ni de Contabilidad (${numeroConta})`)
    await contexto.close()
  }

  // Ni en el costeo del código OFICINA, donde sí ve la de su área.
  {
    const { pagina, contexto } = await entrar('administracion')
    await ir(pagina, `${BASE}/codigos-internos/detalle?${new URLSearchParams({ codigo: 'OFICINA', vista: 'costeo' })}`)
    const filas = await pagina.locator(`tr[data-compra="${ocRrhh.id}"], tr[data-compra="${ocConta}"]`).count()
    comprobar(filas === 0, `[Administración] en Códigos internos › OFICINA no ve las OC de RR. HH. ni de Contabilidad (${filas} filas)`)
    await contexto.close()
  }

  // Almacén no la espera: no sale en su Control de compras.
  {
    const { pagina, contexto } = await entrar('almacen')
    await ir(pagina, `${BASE}/almacen/compras`)
    const texto = limpio(await pagina.locator('main').innerText())
    comprobar(!texto.includes(ocRrhh.numero) && !texto.includes(numeroConta),
      `[Almacén] en Control de compras no espera las OC de RR. HH. (${ocRrhh.numero}) ni de Contabilidad (${numeroConta})`)
    await contexto.close()
  }

  // Tesorería paga la OC de RR. HH. (por la función, con su sesión): el aviso le llega
  // a RR. HH. y la lleva a su fila.
  {
    await como('tesoreria')
    const rutaVoucher = `${ocRrhh.id}/${crypto.randomUUID()}.pdf`
    await consulta(
      `insert into storage.objects (bucket_id, name, owner_id, metadata)
       values ('pagos-compras', $1, $2, '{"mimetype": "application/pdf", "size": 2048}')`,
      [rutaVoucher, ids[CUENTAS.tesoreria]],
    )
    const [{ id: caja }] = await consulta(`select id from cajas where moneda = 'PEN' and activa order by creado_en limit 1`)
    const [{ total }] = await consulta(`select sum(cantidad * precio_unitario) as total from orden_compra_material_detalles where orden_compra_id = $1`, [ocRrhh.id])
    await consulta(
      `select public.registrar_pago_compra(gen_random_uuid(), $1, (now() at time zone 'America/Lima')::date, $2, true, 'OP-BANCO', 'B001-120', $3, $4, null)`,
      [ocRrhh.id, total, rutaVoucher, caja],
    )
    await como(null)
    const pagos = await consulta(
      `select u.correo, n.ruta from notificaciones n join usuarios u on u.id = n.usuario_id
        where n.origen_id = $1 and n.titulo like 'OC pagada:%' order by u.correo`,
      [ocRrhh.id],
    )
    // Toda el área: las cuentas activas de RR. HH. que emiten OC directas (migración 20261207100000).
    const delArea = (await consulta(
      `select u.correo from usuarios u join roles r on r.id = u.rol_id
        where u.activo and coalesce(u.area_id, (select id from areas where codigo = 'RRH')) = (select id from areas where codigo = 'RRH')
          and r.codigo = 'RECURSOS_HUMANOS' order by u.correo`,
    )).map((f) => f.correo)
    comprobar(delArea.length >= 2 && delArea.includes(CUENTAS.rrhh), `[RR. HH.] el banco tiene más de una cuenta de RR. HH. (${delArea.length})`)
    comprobar(JSON.stringify(pagos.map((p) => p.correo)) === JSON.stringify(delArea)
      && pagos.every((p) => p.ruta === `/compras/mi-area#oc-${ocRrhh.id}`),
      `[RR. HH.] el aviso «OC pagada» le llega a todas las cuentas de RR. HH., no a Logística, con el ancla de su fila (${pagos.length}: ${[...new Set(pagos.map((p) => p.ruta))].join(', ')})`)
    const companero = delArea.find((c) => c !== CUENTAS.rrhh)

    const { pagina, contexto } = await entrar('rrhh')
    await ir(pagina, `${BASE}/`)
    await pagina.getByRole('button', { name: /^Avisos/ }).first().click()
    const aviso = pagina.locator('#panel-avisos li', { hasText: `OC pagada: ${ocRrhh.numero}` }).locator('button').first()
    await aviso.waitFor({ timeout: 10000 }).catch(() => {})
    await aviso.click().catch(() => {})
    await pagina.waitForURL((u) => u.pathname === '/compras/mi-area', { timeout: 20000 }).catch(() => {})
    await quieta(pagina)
    await pagina.locator(`[id="oc-${ocRrhh.id}"]`).waitFor({ timeout: 20000 }).catch(() => {})
    await pagina.waitForTimeout(800)
    const llego = await pagina.evaluate((id) => {
      const fila = document.getElementById(`oc-${id}`)
      if (!fila) return { hash: location.hash, fila: false }
      const r = fila.getBoundingClientRect()
      return { hash: location.hash, fila: true, aLaVista: r.top >= 0 && r.top < innerHeight }
    }, ocRrhh.id)
    comprobar(llego.fila && llego.aLaVista && llego.hash === `#oc-${ocRrhh.id}`,
      `[RR. HH.] el aviso abre «Mis órdenes de compra» en la fila de la OC pagada (${JSON.stringify(llego)})`)
    await captura(pagina, 'rrhh-aviso-en-su-fila-1440.png')
    await contexto.close()

    // La otra cuenta de RR. HH. (sin clave en el banco: se le pone la del banco, solo en esta base local)
    // entra, ve el aviso y llega a la misma fila, en el teléfono.
    if (companero) {
      await consulta(`update auth.users set encrypted_password = crypt($2, gen_salt('bf')) where email = $1`, [companero, CLAVE])
      CUENTAS.rrhh2 = companero
      const otro = await entrar('rrhh2', TELEFONO)
      await ir(otro.pagina, `${BASE}/`)
      await otro.pagina.getByRole('button', { name: /^Avisos/ }).first().click()
      const suyo = otro.pagina.locator('#panel-avisos li', { hasText: `OC pagada: ${ocRrhh.numero}` }).locator('button').first()
      await suyo.waitFor({ timeout: 10000 }).catch(() => {})
      comprobar((await suyo.count()) > 0, `[RR. HH., la otra cuenta] ve el aviso «OC pagada: ${ocRrhh.numero}»`)
      await otro.pagina.waitForTimeout(400)
      await captura(otro.pagina, 'rrhh-companero-aviso-390.png')
      await suyo.click().catch(() => {})
      await otro.pagina.waitForURL((u) => u.pathname === '/compras/mi-area', { timeout: 20000 }).catch(() => {})
      await quieta(otro.pagina)
      await otro.pagina.locator(`[id="oc-${ocRrhh.id}"]`).waitFor({ timeout: 20000 }).catch(() => {})
      await otro.pagina.waitForTimeout(800)
      const llegoOtro = await otro.pagina.evaluate((id) => {
        const fila = document.getElementById(`oc-${id}`)
        if (!fila) return { hash: location.hash, fila: false }
        const r = fila.getBoundingClientRect()
        return { hash: location.hash, fila: true, aLaVista: r.top < innerHeight && r.bottom > 0 }
      }, ocRrhh.id)
      comprobar(llegoOtro.fila && llegoOtro.aLaVista, `[RR. HH., la otra cuenta] el aviso la lleva a la fila de la OC (${JSON.stringify(llegoOtro)})`)
      await captura(otro.pagina, 'rrhh-companero-en-la-fila-390.png')
      await sinDesborde(otro.pagina, '[RR. HH., la otra cuenta] Mis órdenes de compra en el teléfono')
      await otro.contexto.close()
    }
  }

  // El cursor tras «Recibido»: una fila rechazada antes no se lleva el cursor de la siguiente.
  {
    const nuevas = []
    for (const n of [1, 2]) {
      await como('rrhh')
      const [{ id }] = await consulta(
        `select public.emitir_compra_del_area(gen_random_uuid(), $1, $2, $3, $4::jsonb, null, 'CONTADO', 0, 'PEN', false, 'OFICINA') as id`,
        [proveedor, `COT-CUR-${SUFIJO}-${n}`, `Útiles para el cursor ${n} (${SUFIJO})`, JSON.stringify([{ material_id: papel, cantidad: 2, precio: 5 }])],
      )
      await como('gerencia')
      await consulta(`select public.aprobar_compra($1)`, [id])
      await como(null)
      const [{ numero }] = await consulta(`select numero from ordenes_compra_materiales where id = $1`, [id])
      nuevas.push({ id, numero })
    }
    const [a, b] = nuevas
    const { pagina, contexto } = await entrar('rrhh')
    await ir(pagina, `${BASE}/compras/mi-area`)
    // Gerencia anula la A mientras RR. HH. tiene la pantalla abierta.
    await como('gerencia')
    await consulta(`select public.anular_orden_compra($1, 'Se compró por otro lado')`, [a.id])
    await como(null)
    const v = pagina.locator(VENTANA)
    await pagina.getByRole('button', { name: `Marcar recibida la ${a.numero}` }).click()
    await v.waitFor()
    await v.getByRole('button', { name: 'Sí, ya llegó' }).click()
    const rechazo = await hasta(() => v.locator('[role="alert"]').innerText().catch(() => ''), (t) => limpio(t) !== '', 15000)
    comprobar(limpio(rechazo) !== '', `[RR. HH.] la OC anulada no se marca «Recibido» y lo dice (${limpio(rechazo).slice(0, 160)})`)
    await v.getByRole('button', { name: 'Cancelar' }).click()
    await v.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
    await pagina.getByRole('button', { name: `Marcar recibida la ${b.numero}` }).click()
    await v.waitFor()
    await v.getByRole('button', { name: 'Sí, ya llegó' }).click()
    await hasta(
      async () => (await consulta(`select recibida_en from ordenes_compra_materiales where id = $1`, [b.id]))[0],
      (f) => f?.recibida_en !== null,
    )
    await pagina.locator(`tr[data-compra="${b.numero}"]`).getByText('Recibida · falta el pago').waitFor({ timeout: 20000 }).catch(() => {})
    await pagina.waitForTimeout(2500)
    const foco = await pagina.evaluate(() => {
      const el = document.activeElement
      return { etiqueta: el?.tagName, nombre: el?.getAttribute('aria-label') ?? el?.textContent?.trim().slice(0, 80), fila: el?.closest('tr')?.getAttribute('data-compra') ?? null }
    })
    comprobar(foco.fila === b.numero && foco.etiqueta === 'BUTTON',
      `[RR. HH.] tras «Recibido» el cursor queda en la fila de la ${b.numero}, no en el principio de la página (${JSON.stringify(foco)})`)
    await contexto.close()
  }

  comprobar(errores.length === 0, `sin errores de consola (${errores.join(' | ')})`)
} finally {
  await navegador.close()
  await base.end()
}

console.log(fallas.length ? `\n${fallas.length} fallas.` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
