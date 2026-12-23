/**
 * El informe mensual del jefe de cada área (informes mensuales, entrega 2,
 * migración 20261201400000), con la cuenta de cada puesto, en monitor y en
 * teléfono:
 *
 *  - El jefe de Almacén, que también lo es de Requerimientos, lo encuentra en su
 *    menú y ve sus dos áreas en la misma pantalla. Entra al de Almacén: «Revisar
 *    y enviar» dice lo que falta; anota los resultados (el logro sale al
 *    momento), marca las funciones, guarda con tres toques (un solo envío),
 *    adjunta evidencia y lo envía. Queda enviado, con su logro, y a RR. HH. le
 *    llega el aviso.
 *  - RR. HH. lo ve en «Informes del mes», enviado, y lo lee; el de
 *    Requerimientos sigue en elaboración y no muestra lo escrito.
 *  - Gerencia lo consulta. El administrador lo lee y no tiene «Mi informe
 *    mensual». Ventas no es jefe: no lo ve ni entra.
 *  - En el teléfono nada se desliza de costado.
 *
 * Solo en el banco: pone de responsables a sus cuentas, registra con la cuenta
 * de RR. HH. las funciones y los objetivos de Almacén y de Requerimientos si no
 * tienen (la demo no los trae) y devuelve a borrador los informes de este mes
 * que dejó una vuelta anterior (la base no deja borrarlos).
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), CAPTURAS, BANCO_BASE, BANCO_CHROMIUM y BANCO_CORREO,
 * la cuenta del administrador; si no se pone, la toma de la base (la de rol ADMIN que entra con BANCO_CLAVE).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { abrir as ir, quieta } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const CUENTAS = {
  rrhh: 'rrhh.local@metalwork.test',
  gerencia: 'gerencia.local@metalwork.test',
  almacen: 'almacen.local@metalwork.test',
  logistica: 'logistica.local@metalwork.test',
  ventas: 'ventas.local@metalwork.test',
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

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
async function hasta(leer, cumple, ms = 20000) {
  const fin = Date.now() + ms
  let ultimo = await leer()
  while (!cumple(ultimo) && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, 300))
    ultimo = await leer()
  }
  return ultimo
}

// ------------------------------------------------------------------ preparación
// Los responsables, como en Configuración: Almacén y Requerimientos, la misma cuenta.
await consulta(
  `update public.areas a set jefe_id = u.id from public.usuarios u
    where (a.codigo, u.correo) in (('ALM', $1), ('REQ', $1), ('LOG', $2))`,
  [CUENTAS.almacen, CUENTAS.logistica],
)
const [{ mes }] = await consulta(`select public.mes_en_curso_lima()::text as mes`)
// Las funciones y los objetivos los registra RR. HH., con su función. La demo no
// los trae: se registran aquí si el área no tiene ninguno que rija este mes.
const RENGLONES = {
  ALM: [
    ['OBJETIVO', 'Atender los requerimientos aprobados dentro de su plazo', 'RQ atendidos en plazo entre RQ aprobados', 95, 'PORCENTAJE', 'MAS', 60],
    ['OBJETIVO', 'Bajar las diferencias del conteo físico', 'Materiales con diferencia en el conteo del mes', 5, 'UNIDADES', 'MENOS', 40],
    ['FUNCION', 'Registrar cada ingreso y cada salida el mismo día, con su foto', null, null, null, null, null],
    ['FUNCION', 'Entregar cada salida con su guía firmada por quien la recibe', null, null, null, null, null],
  ],
  REQ: [
    ['OBJETIVO', 'Emitir los requerimientos completos a la primera', 'RQ sin observaciones entre RQ emitidos', 90, 'PORCENTAJE', 'MAS', 100],
    ['FUNCION', 'Llevar el seguimiento de cada requerimiento hasta que llega al taller', null, null, null, null, null],
  ],
}
for (const [area, renglones] of Object.entries(RENGLONES)) {
  const [{ hay }] = await consulta(
    `select exists (select 1 from public.area_objetivos o join public.areas a on a.id = o.area_id
                     where a.codigo = $1 and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, $2)) as hay`,
    [area, mes],
  )
  if (hay) continue
  await base.query('begin')
  try {
    await base.query(
      `select set_config('request.jwt.claim.sub', u.id::text, true), set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true)
         from public.usuarios u where u.correo = $1`,
      [CUENTAS.rrhh],
    )
    await base.query('set local role authenticated')
    for (const r of renglones)
      await base.query(
        `select public.rrhh_registrar_objetivo_area(gen_random_uuid(), (select id from public.areas where codigo = $1), $2, $3, $4, $5, $6, $7, $8, $9)`,
        [area, ...r, mes],
      )
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
// Lo que abre cada mañana pg_cron, aquí a mano.
await consulta(`select public.abrir_informes_mensuales()`)
// Lo que dejó una vuelta anterior vuelve a borrador y en blanco (solo en el banco).
await consulta(`update public.informe_mensual_archivos f set retirado_en = now(), retirado_por = (select id from public.usuarios where correo = $1)
                  from public.informes_mensuales i where i.id = f.informe_id and i.mes = $2 and f.retirado_en is null`, [CUENTAS.almacen, mes])
await consulta(`update public.informe_mensual_renglones r set resultado = null, cumplimiento = null, comentario = null, en_el_informe = false,
                       tipo = null, descripcion = null, indicador = null, meta = null, unidad = null, sentido = null, peso = null, orden = null, logro_pct = null
                  from public.informes_mensuales i where i.id = r.informe_id and i.mes = $1`, [mes])
await consulta(`update public.informes_mensuales set estado = 'BORRADOR', enviado_por = null, enviado_en = null, logro_pct = null, dias_de_atraso = null,
                       dificultades = null, plan_siguiente = null where mes = $1`, [mes])
const [alm] = await consulta(`select i.id, i.codigo from public.informes_mensuales i join public.areas a on a.id = i.area_id where a.codigo = 'ALM' and i.mes = $1`, [mes])
const [req] = await consulta(`select i.id from public.informes_mensuales i join public.areas a on a.id = i.area_id where a.codigo = 'REQ' and i.mes = $1`, [mes])
if (!alm || !req) throw new Error('Falta el informe de Almacén o de Requerimientos de este mes: ¿RR. HH. registró sus renglones?')
const objetivos = await consulta(
  `select o.id, o.descripcion, o.meta::float, o.sentido, o.peso::float from public.area_objetivos o join public.areas a on a.id = o.area_id
    where a.codigo = 'ALM' and o.tipo = 'OBJETIVO' and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, $1) order by o.orden`,
  [mes],
)
const funciones = await consulta(
  `select o.id, o.descripcion from public.area_objetivos o join public.areas a on a.id = o.area_id
    where a.codigo = 'ALM' and o.tipo = 'FUNCION' and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, $1) order by o.orden`,
  [mes],
)
if (objetivos.length === 0 || funciones.length < 2) throw new Error('Almacén necesita al menos un objetivo y dos funciones que rijan este mes.')
// El resultado de cada objetivo: el 85 % de la meta si «más es mejor»; el 160 % si «menos».
const resultado = (o) => (o.sentido === 'MAS' ? Math.round(o.meta * 0.85 * 100) / 100 : Math.round(o.meta * 1.6 * 100) / 100)
const logro = (o) => {
  const r = resultado(o)
  if (o.sentido === 'MENOS') return r <= o.meta ? 100 : Math.round(Math.min(100, (o.meta / r) * 100) * 100) / 100
  return o.meta === 0 ? 100 : Math.round(Math.min(100, (r / o.meta) * 100) * 100) / 100
}
const peso = objetivos.reduce((s, o) => s + o.peso, 0)
const esperado = Math.round((objetivos.reduce((s, o) => s + logro(o) * o.peso, 0) / peso) * 100) / 100
const enTexto = (n) => `${n.toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const CELULAR = { width: 390, height: 844 }
const MONITOR = { width: 1440, height: 1000 }

async function entrar(correo, viewport = MONITOR) {
  const celular = viewport.width < 500
  const contexto = await navegador.newContext({
    viewport,
    isMobile: celular,
    hasTouch: celular,
    deviceScaleFactor: 2,
    timezoneId: 'America/Lima',
    locale: 'es-PE',
  })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    const t = m.text()
    if (m.type() === 'error' && !t.includes('_next/hmr') && !t.includes('WebSocket')) errores.push(t.slice(0, 300))
  })
  const acciones = { n: 0 }
  pagina.on('request', (r) => {
    if (r.method() === 'POST' && r.headers()['next-action'] && /plan_siguiente/.test(r.postData() ?? '')) acciones.n++
  })
  await ir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo === ADMIN ? 'el administrador' : correo}`)
  await quieta(pagina)
  return { pagina, contexto, errores, acciones }
}

async function captura(pagina, nombre) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  const entera = (pagina.viewportSize()?.width ?? 0) >= 500
  if (entera) await pagina.evaluate(() => window.scrollTo(0, 0))
  await pagina.screenshot({ path: join(CAPTURAS, nombre), fullPage: entera })
}
const anchoDe = (pagina) => pagina.evaluate(() => document.documentElement.scrollWidth)
const textoDe = async (pagina) => limpio(await pagina.locator('main').innerText().catch(() => ''))
const aparece = (pagina, cumple) => hasta(() => textoDe(pagina), cumple)
const menuDe = async (pagina) => limpio(await pagina.locator('nav').first().innerText().catch(() => ''))
const informe = async (id) => (await consulta(`select * from public.informes_mensuales where id = $1`, [id]))[0]

// ============================================================ 1. El jefe elabora y envía
{
  const { pagina, contexto, errores, acciones } = await entrar(CUENTAS.almacen)
  comprobar(/Mi informe mensual/.test(await menuDe(pagina)), '[Almacén 1440] su menú trae «Mi informe mensual»')
  await ir(pagina, `${BASE}/mi-informe`)
  let t = await textoDe(pagina)
  comprobar(/Almacén/.test(t) && /Requerimientos/.test(t), '[Almacén] ve sus dos áreas en la misma pantalla')
  comprobar(t.includes(alm.codigo) && /En elaboración/.test(t) && /Vence/.test(t), '[Almacén] el de este mes, con su código, «En elaboración» y su plazo')
  await captura(pagina, 'informe-jefe-lista-1440.png')

  await pagina.locator(`a[href="/mi-informe/${alm.id}"]`).first().click()
  await pagina.waitForURL(new RegExp(`/mi-informe/${alm.id}`))
  await quieta(pagina)
  t = await textoDe(pagina)
  comprobar(objetivos.every((o) => t.includes(o.descripcion)) && funciones.every((f) => t.includes(f.descripcion)),
    '[Almacén] el informe trae los objetivos y las funciones que rigen este mes')
  await captura(pagina, 'informe-jefe-vacio-1440.png')

  // «Revisar y enviar» sin nada: dice lo que falta y lleva el cursor al primero.
  await pagina.getByRole('button', { name: /Revisar y enviar/ }).click()
  t = await aparece(pagina, (x) => /Para enviarlo, falta/.test(x))
  comprobar(/Para enviarlo, falta/.test(t) && /resultado de/.test(t) && /plan del mes siguiente/.test(t), '[Almacén] «Revisar y enviar» dice lo que falta')
  const enfocado = await pagina.evaluate(() => document.activeElement?.id ?? '')
  comprobar(enfocado === `resultado-${objetivos[0].id}`, `[Almacén] el cursor va al primer resultado (${enfocado})`)
  // Y ese campo dice qué le falta, no solo la lista del fondo (auditoría de diseño de la entrega 2).
  const delCampo = await pagina.evaluate((id) => {
    const campo = document.getElementById(id)
    const ayuda = document.getElementById(campo?.getAttribute('aria-describedby') ?? '')
    return { invalido: campo?.getAttribute('aria-invalid'), texto: ayuda?.textContent ?? '' }
  }, `resultado-${objetivos[0].id}`)
  comprobar(delCampo.invalido === 'true' && /Falta el resultado/.test(delCampo.texto), `[Almacén] el campo al que va el cursor dice qué falta («${delCampo.texto}»)`)
  await captura(pagina, 'informe-jefe-falta-1440.png')

  // Los resultados: el logro sale al momento.
  for (const o of objetivos) await pagina.locator(`#resultado-${o.id}`).fill(String(resultado(o)))
  t = await textoDe(pagina)
  comprobar(t.includes(enTexto(esperado)), `[Almacén] el logro del área sale al momento: ${enTexto(esperado)}`)
  await pagina.locator(`#resultado-${objetivos[0].id}`).fill('abc')
  comprobar(/Escribe un número/.test(await textoDe(pagina)), '[Almacén] un resultado que no es número lo dice junto al campo')
  await pagina.locator(`#resultado-${objetivos[0].id}`).fill(String(resultado(objetivos[0])))

  // Funciones: la primera cumplida; la segunda en parte, sin comentario todavía.
  await pagina.locator(`input[name="cumplimiento:${funciones[0].id}"][value="CUMPLIDA"]`).check()
  await pagina.locator(`input[name="cumplimiento:${funciones[1].id}"][value="PARCIAL"]`).check()
  comprobar(/Por qué no se cumplió del todo/.test(await textoDe(pagina)), '[Almacén] «En parte» pide por qué')
  await pagina.locator('#dificultades').fill('Dos días sin sistema por el corte de luz de la planta.')
  await pagina.locator('#plan-siguiente').fill('Conteo cíclico cada quincena y guía firmada en cada entrega.')

  // Guardar con tres toques: un solo envío.
  const antes = acciones.n
  await pagina.getByRole('button', { name: 'Guardar borrador' }).evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  t = await aparece(pagina, (x) => /Borrador guardado/.test(x))
  comprobar(/Borrador guardado/.test(t), '[Almacén] «Borrador guardado»')
  comprobar(acciones.n - antes === 1, `[Almacén] tres toques, un solo envío (${acciones.n - antes})`)
  const guardados = await consulta(`select objetivo_id, resultado::float, cumplimiento, comentario from public.informe_mensual_renglones where informe_id = $1`, [alm.id])
  comprobar(objetivos.every((o) => guardados.find((g) => g.objetivo_id === o.id)?.resultado === resultado(o))
    && guardados.find((g) => g.objetivo_id === funciones[1].id)?.cumplimiento === 'PARCIAL',
    '[Almacén] la base guarda cada resultado y cada cumplimiento')
  comprobar((await informe(alm.id)).estado === 'BORRADOR', '[Almacén] guardar no lo envía')

  // Volver a la pantalla conserva lo guardado.
  await ir(pagina, `${BASE}/mi-informe/${alm.id}`)
  comprobar((await pagina.locator(`#resultado-${objetivos[0].id}`).inputValue()) === String(resultado(objetivos[0])), '[Almacén] al volver, lo guardado sigue ahí')

  // Falta el porqué de la función en parte.
  await pagina.getByRole('button', { name: /Revisar y enviar/ }).click()
  t = await aparece(pagina, (x) => /Para enviarlo, falta/.test(x))
  const falta = limpio(await pagina.locator('[role="alert"]', { hasText: 'Para enviarlo, falta' }).innerText())
  comprobar(/no se cumplió del todo/.test(falta) && !/resultado de/i.test(falta) && !/plan del mes/.test(falta), `[Almacén] ahora solo falta el porqué de la función en parte (${falta})`)
  await pagina.locator(`#comentario-${funciones[1].id}`).fill('Dos entregas salieron sin la guía firmada.')

  // La evidencia.
  await pagina.getByRole('button', { name: 'Adjuntar evidencia' }).click()
  const v = pagina.locator('[role="dialog"]', { has: pagina.locator('form') }).last()
  await v.getByLabel('Qué muestra').fill('Reporte de RQ atendidos del mes')
  await v.locator('input[type="file"]').setInputFiles({ name: 'rq-atendidos.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n') })
  await v.getByRole('button', { name: 'Adjuntar' }).click()
  await hasta(() => v.isVisible(), (x) => !x)
  const archivos = await hasta(() => consulta(`select id from public.informe_mensual_archivos where informe_id = $1 and retirado_en is null`, [alm.id]), (x) => x.length > 0)
  comprobar(archivos.length === 1, `[Almacén] la evidencia queda en el informe (${archivos.length})`)
  t = await aparece(pagina, (x) => x.includes('Reporte de RQ atendidos del mes'))
  comprobar(t.includes('Reporte de RQ atendidos del mes'), '[Almacén] la evidencia aparece en la pantalla')
  comprobar((await pagina.locator(`#comentario-${funciones[1].id}`).inputValue()).includes('guía firmada'), '[Almacén] adjuntar no borra lo escrito sin guardar')
  const abrir = await pagina.request.get(`${BASE}/informe-mensual/evidencia/${archivos[0].id}`, { maxRedirects: 0 })
  comprobar(abrir.status() === 303 && !/evidencia=fallo/.test(abrir.headers().location ?? ''), `[Almacén] «Ver» abre la evidencia (${abrir.status()})`)
  await captura(pagina, 'informe-jefe-lleno-1440.png')

  // Enviar: confirma con el resumen y queda enviado.
  await pagina.getByRole('button', { name: /Revisar y enviar/ }).click()
  const confirma = pagina.locator('[role="dialog"]').last()
  await confirma.waitFor()
  t = limpio(await confirma.innerText())
  comprobar(t.includes(enTexto(esperado)) && /A tiempo/.test(t), '[Almacén] la confirmación dice el logro y que va a tiempo')
  comprobar(/El mes todavía no termina/.test(t), '[Almacén] y avisa que el mes todavía no termina')
  await pagina.screenshot({ path: join(CAPTURAS, 'informe-jefe-confirmar-1440.png') })
  await confirma.getByRole('button', { name: 'Enviar a RR. HH.' }).click()
  const enviado = await hasta(() => informe(alm.id), (x) => x.estado === 'ENVIADO')
  comprobar(enviado.estado === 'ENVIADO' && Number(enviado.logro_pct) === esperado && enviado.dias_de_atraso === 0,
    `[Almacén] la base lo da por enviado, con ${enviado.logro_pct} % y ${enviado.dias_de_atraso} días de atraso`)
  const [com] = await consulta(`select comentario from public.informe_mensual_renglones where informe_id = $1 and objetivo_id = $2`, [alm.id, funciones[1].id])
  comprobar(com?.comentario?.includes('guía firmada'), '[Almacén] lo escrito sin guardar entró con el envío')
  t = await aparece(pagina, (x) => /Enviado a Recursos Humanos el/.test(x))
  comprobar(/Enviado a Recursos Humanos el/.test(t) && !/(Guardar borrador)/.test(t), '[Almacén] la pantalla pasa a solo lectura')
  const avisos = await consulta(
    `select count(*)::int as n from public.notificaciones n join public.usuarios u on u.id = n.usuario_id where u.correo = $1 and n.origen_id = $2`,
    [CUENTAS.rrhh, alm.id],
  )
  comprobar(avisos[0].n >= 1, '[Almacén] a RR. HH. le llega el aviso')
  await captura(pagina, 'informe-jefe-enviado-1440.png')
  comprobar(errores.length === 0, `[Almacén] sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ============================================================ 2. El jefe en el teléfono
{
  const { pagina, contexto, errores } = await entrar(CUENTAS.almacen, CELULAR)
  await ir(pagina, `${BASE}/mi-informe`)
  comprobar((await anchoDe(pagina)) <= 390, '[Almacén 390] la lista no se desliza de costado')
  await captura(pagina, 'informe-jefe-lista-390.png')
  await ir(pagina, `${BASE}/mi-informe/${req.id}`)
  comprobar((await anchoDe(pagina)) <= 390, '[Almacén 390] el informe de Requerimientos no se desliza de costado')
  await captura(pagina, 'informe-jefe-borrador-390.png')
  await pagina.evaluate(() => window.scrollTo(0, 900))
  await pagina.screenshot({ path: join(CAPTURAS, 'informe-jefe-borrador-funciones-390.png') })
  await ir(pagina, `${BASE}/mi-informe/${alm.id}`)
  comprobar((await anchoDe(pagina)) <= 390, '[Almacén 390] el enviado no se desliza de costado')
  await captura(pagina, 'informe-jefe-enviado-390.png')
  comprobar(errores.length === 0, `[Almacén 390] sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ============================================================ 3. RR. HH. lo lee
for (const viewport of [MONITOR, CELULAR]) {
  const ancho = viewport.width
  const { pagina, contexto, errores } = await entrar(CUENTAS.rrhh, viewport)
  // El grupo «Planillas, costeo e informes» nace plegado: se mira el enlace, no el texto.
  if (ancho > 500)
    comprobar((await pagina.locator('nav a[href="/rrhh/informes"]').count()) > 0 && (await pagina.locator('nav a[href="/mi-informe"]').count()) === 0,
      '[RR. HH. 1440] su menú trae «Informes del mes» y no «Mi informe mensual»')
  await ir(pagina, `${BASE}/rrhh/informes`)
  let t = await textoDe(pagina)
  comprobar(/Almacén/.test(t) && /Enviado a RR\. HH\./.test(t) && /Requerimientos/.test(t) && /En elaboración/.test(t),
    `[RR. HH. ${ancho}] Almacén enviado y Requerimientos en elaboración`)
  if (ancho > 500) comprobar(t.includes(enTexto(esperado)), `[RR. HH. 1440] con el logro de Almacén`)
  comprobar((await anchoDe(pagina)) <= ancho, `[RR. HH. ${ancho}] la lista no se desliza de costado`)
  await captura(pagina, `informe-rrhh-lista-${ancho}.png`)
  await pagina.locator(`a[href="/rrhh/informes/${alm.id}"]`).first().click()
  await pagina.waitForURL(new RegExp(`/rrhh/informes/${alm.id}`))
  await quieta(pagina)
  t = await textoDe(pagina)
  comprobar(objetivos.every((o) => t.includes(o.descripcion)) && /guía firmada/.test(t) && /Conteo cíclico/.test(t) && /Reporte de RQ atendidos/.test(t),
    `[RR. HH. ${ancho}] lee el informe con sus resultados, comentarios, plan y evidencia`)
  comprobar(!/Guardar borrador|Revisar y enviar/.test(t), `[RR. HH. ${ancho}] sin botones del jefe`)
  comprobar((await anchoDe(pagina)) <= ancho, `[RR. HH. ${ancho}] el informe no se desliza de costado`)
  await captura(pagina, `informe-rrhh-detalle-${ancho}.png`)
  await ir(pagina, `${BASE}/rrhh/informes/${req.id}`)
  t = await textoDe(pagina)
  comprobar(/todavía lo está elaborando/.test(t), `[RR. HH. ${ancho}] el de Requerimientos, en elaboración, no muestra lo escrito`)
  await ir(pagina, `${BASE}/mi-informe/${alm.id}`)
  comprobar(/No encontramos lo que buscas/.test(await textoDe(pagina)), `[RR. HH. ${ancho}] la pantalla del jefe no es suya`)
  comprobar(errores.length === 0, `[RR. HH. ${ancho}] sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ============================================================ 4. Gerencia y el administrador consultan
for (const [quien, correo] of [['Gerencia', CUENTAS.gerencia], ['Administrador', ADMIN]]) {
  const { pagina, contexto, errores } = await entrar(correo)
  comprobar((await pagina.locator('nav a[href="/mi-informe"]').count()) === 0, `[${quien}] no tiene «Mi informe mensual»`)
  await ir(pagina, `${BASE}/rrhh/informes/${alm.id}`)
  const t = await textoDe(pagina)
  comprobar(objetivos.every((o) => t.includes(o.descripcion)) && !/Guardar borrador|Revisar y enviar/.test(t), `[${quien}] lee el informe, sin botones`)
  if (quien === 'Gerencia') await captura(pagina, 'informe-gerencia-detalle-1440.png')
  comprobar(errores.length === 0, `[${quien}] sin errores en la consola${errores.length ? `: ${errores[0]}` : ''}`)
  await contexto.close()
}

// ============================================================ 5. Ventas no es jefe
{
  const { pagina, contexto } = await entrar(CUENTAS.ventas)
  comprobar((await pagina.locator('nav a[href="/mi-informe"]').count()) === 0, '[Ventas] no tiene «Mi informe mensual»')
  await ir(pagina, `${BASE}/mi-informe`)
  comprobar(/No eres responsable de ningún área/.test(await textoDe(pagina)), '[Ventas] su «Mi informe mensual» dice que no es responsable de ningún área')
  await ir(pagina, `${BASE}/mi-informe/${alm.id}`)
  comprobar(/No encontramos lo que buscas/.test(await textoDe(pagina)), '[Ventas] no abre el informe de Almacén')
  await ir(pagina, `${BASE}/rrhh/informes`)
  comprobar(pagina.url().includes('/sin-permiso'), '[Ventas] no entra a «Informes del mes»')
  const archivo = await consulta(`select id from public.informe_mensual_archivos where informe_id = $1 and retirado_en is null`, [alm.id])
  const abrir = await pagina.request.get(`${BASE}/informe-mensual/evidencia/${archivo[0].id}`, { maxRedirects: 0 })
  comprobar(/evidencia=fallo/.test(abrir.headers().location ?? ''), '[Ventas] no abre la evidencia')
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length ? `\n${fallas.length} fallan:\n- ${fallas.join('\n- ')}` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
