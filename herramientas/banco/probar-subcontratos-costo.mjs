// Entrega 6 de las observaciones de Administración (pedidos 10 a 13), con clic
// real en el banco local y cada puesto con su cuenta, nunca ADMIN:
//   - el buscador amplio de la lista (nombre, apellido sin tilde, RUC, número);
//   - Gerencia aprueba el costo de un subcontrato de mano de obra en su ficha, y
//     observa otro con motivo; RR. HH. responde; Tesorería no ve «Pagar» mientras espera;
//   - la ficha del contratista con su foto, subida con clic, y sus recibos;
//   - el reporte en Excel y PDF por periodo, como lo baja cada puesto;
//   - «Por decidir» de Gerencia trae el grupo de los costos.
// La demostración no trae mano de obra: la siembra él mismo, con las funciones de
// la base y la sesión de cada puesto. RR. HH. da de alta un contratista inventado,
// le registra dos subcontratos con su recibo, y Gerencia observa el costo de uno.
// Consulta la base después de cada clic.
//
// Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
// PGHOST, PGPORT, PGUSER, BANCO_CHROMIUM.
//
//   BANCO_CLAVE=… BANCO_CHROMIUM=/opt/pw-browsers/chromium node herramientas/banco/probar-subcontratos-costo.mjs
import pg from 'pg'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
if (!CLAVE) throw new Error('Falta BANCO_CLAVE')
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
const q = async (s, v = []) => (await base.query(s, v)).rows
/** Corre `sql` con la sesión de la cuenta y el rol authenticated, y lo deja hecho. */
async function como(correo, sql, valores = []) {
  const [cuenta] = await q('select id from public.usuarios where correo = $1', [correo])
  if (!cuenta) throw new Error(`El banco no tiene la cuenta ${correo}: corre preparar.sh.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                             set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`, [cuenta.id])
    await base.query('set local role authenticated')
    const r = (await base.query(sql, valores)).rows
    await base.query('commit')
    return r
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const res = []
const ok = (c, t) => res.push(`${c ? '  ok' : 'FALLA'} · ${t}`)
// Un JPG mínimo válido (1×1).
const JPG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AP//Z',
  'base64',
)

const nav = await chromium.launch({ executablePath: process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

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

async function entrar(correo) {
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima', acceptDownloads: true })
  const p = await ctx.newPage()
  const errores = []
  p.on('console', (m) => {
    if (m.type() === 'error' && !/hmr|WebSocket|Failed to load resource/.test(m.text())) errores.push(m.text().slice(0, 200))
  })
  await ir(p, `${BASE}/ingresar`)
  await p.fill('input[type="email"]', correo)
  await p.fill('input[type="password"]', CLAVE)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}), p.click('button[type="submit"]')])
  return { p, ctx, errores }
}
async function bajar(p, ruta) {
  return p.evaluate(async (r) => {
    const x = await fetch(r, { credentials: 'same-origin' })
    return { estado: x.status, tipo: x.headers.get('content-type'), bytes: (await x.arrayBuffer()).byteLength }
  }, ruta)
}

/**
 * El contratista y sus dos subcontratos de mano de obra, cada uno con su recibo:
 * uno espera a Gerencia y el otro lo observó. Lo hace cada puesto con su función.
 */
async function sembrar() {
  const RRHH = 'rrhh.local@metalwork.test'
  const sello = String(Date.now()).slice(-6)
  // Un apellido con tilde y eñe, para el buscador; las letras del final lo hacen único en cada corrida.
  const nombre = `Ramiro Ñáñez${[...sello].map((d) => 'bcdfghjklm'[Number(d)]).join('')}`
  const [{ ruc }] = await q(
    `select n::text as ruc from generate_series(10000000000 + $1::bigint * 10, 10000000000 + $1::bigint * 10 + 99) n
      where public.ruc_es_valido(n::text) and not exists (select 1 from subcontratistas s where s.ruc = n::text) limit 1`,
    [sello],
  )
  const [{ codigo }] = await q(
    `select normalizar_codigo_interno(codigo_interno) as codigo from unidades u where activo and codigo_interno is not null
        and not exists (select 1 from codigo_interno_cierres k where k.codigo = normalizar_codigo_interno(u.codigo_interno) and k.reabierto_en is null)
      order by codigo_interno limit 1`,
  )
  const [{ id: autor }] = await q('select id from usuarios where correo = $1', [RRHH])
  const [{ id: contratista }] = await q('select gen_random_uuid() as id')
  await como(RRHH, `select public.guardar_subcontratista_mano_obra($1, $2, $3, null, 'BCP', $4, null, true)`, [contratista, ruc, nombre, `19100000${sello}`])
  const sc = {}
  for (const [i, estado] of ['POR_APROBAR', 'OBSERVADO'].entries()) {
    const [{ id }] = await q('select gen_random_uuid() as id')
    await como(
      RRHH,
      `select public.registrar_subcontrato_mano_obra($1, $2, $3, $4, 'PEN', $5, (now() at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date + 5, 'PRD')`,
      [id, contratista, codigo, `Soldadura de travesaños, tramo ${i + 1} (${sello})`, 1000 * (i + 1)],
    )
    const ruta = `${id}/${crypto.randomUUID()}.pdf`
    await q(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('subcontratos', $1, $2::uuid, $2::text, '{"mimetype": "application/pdf", "size": 50000}')`, [ruta, autor])
    await como(RRHH, `select public.registrar_recibo_honorarios(gen_random_uuid(), $1, $2, (now() at time zone 'America/Lima')::date, 'Avance', $3, false, $4)`, [
      id, `E001-${Number(sello) + i}`, 400 * (i + 1), ruta,
    ])
    sc[estado] = (await q('select id, numero from subcontratos where id = $1', [id]))[0]
  }
  await como('gerencia.local@metalwork.test', `select public.subcontratos_decidir_costo($1, false, 2000, 'El metro lineal sale por encima de lo pactado.')`, [sc.OBSERVADO.id])
  return { sc, contratista: { id: contratista, nombre, ruc } }
}
/** Los subcontratos de mano de obra que la base tiene con ese costo: lo que tiene que traer el filtro. */
const conCosto = async (estado) =>
  (await q(`select numero from subcontratos where tipo = 'MANO_OBRA' and estado <> 'ANULADO' and costo_estado = $1 order by numero`, [estado])).map((r) => r.numero)

try {
  const { sc, contratista } = await sembrar()
  ok((await conCosto('POR_APROBAR')).includes(sc.POR_APROBAR.numero) && (await conCosto('OBSERVADO')).includes(sc.OBSERVADO.numero),
    `RR. HH. registró ${sc.POR_APROBAR.numero} y ${sc.OBSERVADO.numero}, y Gerencia observó el segundo`)

  // ---- Tesorería: no paga lo que espera a Gerencia
  const tes = await entrar('tesoreria.local@metalwork.test')
  await ir(tes.p, `${BASE}/tesoreria/recibos-por-honorarios`)
  const esperan = await tes.p.locator('[data-espera-gerencia]').count()
  ok(esperan >= 1, `Tesorería ve «Espera la aprobación de Gerencia» (${esperan})`)
  const filaEspera = tes.p.locator('li[data-recibo]', { has: tes.p.locator('[data-espera-gerencia]') }).first()
  ok((await filaEspera.locator('[data-pagar-recibo]').count()) === 0, 'y en ese recibo no hay «Registrar pago»')
  const encabezado = await tes.p.locator('[data-total-por-pagar]').innerText()
  ok(/espera la aprobación de Gerencia|esperan la aprobación de Gerencia/.test(encabezado), `el «Por pagar» de arriba no lo suma y lo dice aparte: ${encabezado}`)

  // ---- RR. HH.: el buscador amplio y la ficha con foto
  const rh = await entrar('rrhh.local@metalwork.test')
  const apellido = contratista.nombre.split(' ')[1].normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  await ir(rh.p, `${BASE}/rrhh/subcontratos?estado=todos&q=${encodeURIComponent(apellido)}`)
  const filas = await rh.p.locator('tr[data-subcontrato]').allTextContents()
  ok(filas.length >= 1 && filas.every((t) => t.includes(contratista.nombre)), `buscar «${apellido}» (sin tilde) trae solo los de ${contratista.nombre}: ${filas.length}`)
  await ir(rh.p, `${BASE}/rrhh/subcontratos?estado=todos&q=${contratista.ruc}`)
  ok((await rh.p.locator('tr[data-subcontrato]').count()) >= 1, 'buscar por RUC encuentra sus subcontratos')
  await ir(rh.p, `${BASE}/rrhh/subcontratos?estado=todos&q=${sc.OBSERVADO.numero}`)
  ok((await rh.p.locator('tr[data-subcontrato]').allTextContents()).length === 1, `buscar por número ${sc.OBSERVADO.numero} trae uno`)
  await ir(rh.p, `${BASE}/rrhh/subcontratos?estado=costo`)
  ok((await rh.p.locator('[data-recibos-esperan-gerencia]').count()) === 1, 'la lista de RR. HH. dice qué recibos esperan a Gerencia, aparte de los de Tesorería')
  const numerosDe = async () => (await rh.p.locator('tr[data-subcontrato]').evaluateAll((l) => l.map((f) => f.getAttribute('data-subcontrato')))).sort()
  const porAprobar = await rh.p.locator('tr[data-subcontrato]').allTextContents()
  ok(!porAprobar.some((t) => /Por pagar S\//.test(t)), 'la fila que espera a Gerencia no dice «Por pagar»')
  const esperanCosto = await numerosDe()
  ok(esperanCosto.includes(sc.POR_APROBAR.numero) && esperanCosto.join() === (await conCosto('POR_APROBAR')).join(),
    `«Costo por aprobar» trae solo los que esperan a Gerencia, los de la base (${esperanCosto.join(', ')})`)
  await ir(rh.p, `${BASE}/rrhh/subcontratos?estado=observado`)
  const observados = await numerosDe()
  ok(observados.includes(sc.OBSERVADO.numero) && observados.join() === (await conCosto('OBSERVADO')).join(),
    `«Costo observado» trae solo los que Gerencia observó, los de la base (${observados.join(', ')})`)
  await ir(rh.p, `${BASE}/rrhh/subcontratos?vista=subcontratistas&q=${apellido}`)
  ok((await rh.p.locator('tr[data-subcontratista]').count()) === 1, 'el padrón también busca por apellido')
  // Con un subcontrato que sigue con Gerencia, la ventana del pase dice cuál lo traba y no ofrece enviar.
  await rh.p.locator('tr[data-subcontratista] [data-pasar="OTRO"]').click()
  const pase = rh.p.locator('[role="dialog"]')
  await pase.locator('[data-traban-el-pase]').waitFor({ timeout: 10000 })
  const traba = await pase.locator('[data-traban-el-pase]').innerText()
  const enviarPase = pase.getByRole('button', { name: 'Pasar a Administración' })
  ok(traba.includes(sc.POR_APROBAR.numero) && (await enviarPase.isDisabled()),
    `la ventana del pase nombra lo que lo traba y no deja enviar: ${traba.replace(/\s+/g, ' ').slice(0, 120)}`)
  await rh.p.keyboard.press('Escape')
  await rh.p.locator('[data-ficha-contratista]').first().click()
  await rh.p.waitForURL(/\/rrhh\/subcontratos\/contratistas\//, { timeout: 15000 })
  ok((await rh.p.locator('[data-recibo]').count()) >= 1, 'la ficha del contratista lista sus recibos por honorarios')
  const enEsperaFicha = await rh.p.locator('[data-recibo] [data-espera-gerencia]').count()
  const cifraRecibos = await rh.p.locator('[data-cifras-contratista]').innerText()
  ok(enEsperaFicha >= 1 && /esperan? a Gerencia/.test(cifraRecibos), `la ficha dice qué recibos esperan a Gerencia, como Tesorería (${enEsperaFicha}): ${cifraRecibos.replace(/\s+/g, ' ')}`)
  await rh.p.locator('[data-cambiar-foto]').click()
  const dlg = rh.p.locator('[role="dialog"]')
  await dlg.locator('input[type="file"]').setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: JPG })
  await dlg.getByRole('button', { name: 'Guardar foto' }).click()
  await rh.p.locator('[data-foto-contratista]').waitFor({ timeout: 15000 }).catch(() => {})
  const foto = (await q('select foto_ruta from subcontratistas where id = $1', [contratista.id]))[0].foto_ruta
  ok(foto?.startsWith(`${contratista.id}/`), `la foto queda anotada: ${foto}`)
  ok((await rh.p.locator('[data-foto-contratista]').count()) === 1, 'y la ficha la muestra')
  // Cambiarla quita la anterior de Storage.
  await rh.p.locator('[data-cambiar-foto]').click()
  await dlg.locator('input[type="file"]').setInputFiles({ name: 'foto2.jpg', mimeType: 'image/jpeg', buffer: JPG })
  await dlg.getByRole('button', { name: 'Guardar foto' }).click()
  await rh.p.waitForTimeout(3500)
  const foto2 = (await q('select foto_ruta from subcontratistas where id = $1', [contratista.id]))[0].foto_ruta
  const restos = (await q(`select count(*)::int n from storage.objects where bucket_id = 'subcontratistas' and name like $1`, [`${contratista.id}/%`]))[0].n
  ok(foto2 !== foto && restos === 1, `cambiar la foto deja una sola en Storage (${restos})`)
  const xlsx = await bajar(rh.p, `/subcontratos/reporte?periodo=mes&formato=excel&subcontratista=${contratista.id}`)
  ok(xlsx.estado === 200 && xlsx.tipo?.includes('spreadsheet') && xlsx.bytes > 3000, `RR. HH. baja el Excel del contratista (${xlsx.bytes} bytes)`)
  ok(rh.errores.length === 0, `sin errores de consola (RR. HH.): ${rh.errores.join(' | ')}`)

  // ---- Gerencia: «Por decidir», aprobar y observar
  const ger = await entrar('gerencia.local@metalwork.test')
  await ir(ger.p, `${BASE}/por-decidir`)
  ok((await ger.p.getByText('Costos de subcontratos de mano de obra por aprobar').count()) >= 1, '«Por decidir» trae el grupo de los costos')
  ok((await ger.p.getByText(`Costo del subcontrato ${sc.POR_APROBAR.numero}`).count()) === 1, `con ${sc.POR_APROBAR.numero}`)
  await ir(ger.p, `${BASE}/subcontratos/${sc.POR_APROBAR.id}`)
  const esperaEnFicha = await ger.p.locator('[data-recibo] [data-espera-gerencia]').count()
  const porPagarDetalle = await ger.p.getByText('Cuando Gerencia apruebe el costo').count()
  ok(esperaEnFicha >= 1 && porPagarDetalle === 1, `en el subcontrato que espera, el recibo y la cifra dicen que esperan a Gerencia, no «por pagar» (${esperaEnFicha}, ${porPagarDetalle})`)
  await ger.p.locator('[data-aprobar-costo]').click()
  await ger.p.locator('[role="dialog"]').getByRole('button', { name: 'Aprobar', exact: true }).click()
  await ger.p.locator('[data-costo="APROBADO"]').waitFor({ timeout: 15000 }).catch(() => {})
  const tras = (await q('select costo_estado, costo_decidido_por from subcontratos where id = $1', [sc.POR_APROBAR.id]))[0]
  ok(tras.costo_estado === 'APROBADO', `Gerencia aprueba con un clic: ${tras.costo_estado}`)
  ok((await ger.p.locator('[data-costo="APROBADO"]').count()) === 1, 'la ficha lo dice sin recargar')
  const avisoTes = (await q(`select count(*)::int n from notificaciones n join usuarios u on u.id = n.usuario_id
                              where u.correo = 'tesoreria.local@metalwork.test' and n.origen_id = $1 and n.titulo like 'Recibos por pagar%'`, [sc.POR_APROBAR.id]))[0].n
  ok(avisoTes === 1, `a Tesorería le llega el aviso de que ya puede pagar (${avisoTes})`)
  const pdf = await bajar(ger.p, '/subcontratos/reporte?periodo=anio&formato=pdf&tipo=MANO_OBRA')
  ok(pdf.estado === 200 && pdf.tipo === 'application/pdf' && pdf.bytes > 2000, `Gerencia baja el PDF del año (${pdf.bytes} bytes)`)
  ok(ger.errores.length === 0, `sin errores de consola (Gerencia): ${ger.errores.join(' | ')}`)

  // ---- RR. HH. responde lo observado; vuelve a Gerencia
  await ir(rh.p, `${BASE}/rrhh/subcontratos/${sc.OBSERVADO.id}`)
  ok((await rh.p.locator('[data-observacion]').count()) === 1, 'RR. HH. ve lo que observó Gerencia')
  await rh.p.locator('[data-responder-costo]').click()
  await rh.p.locator('[role="dialog"] textarea[name="respuesta"]').fill('Se conversó con el contratista: el precio incluye los materiales de soldadura.')
  await rh.p.locator('[role="dialog"]').getByRole('button', { name: 'Enviar a Gerencia' }).click()
  await rh.p.locator('[data-costo="POR_APROBAR"]').waitFor({ timeout: 15000 }).catch(() => {})
  const resp = (await q('select costo_estado from subcontratos where id = $1', [sc.OBSERVADO.id]))[0]
  const hist = (await q(`select accion from subcontrato_costo_historial where subcontrato_id = $1 order by en desc, creado_en desc limit 1`, [sc.OBSERVADO.id]))[0]
  ok(resp.costo_estado === 'POR_APROBAR' && hist.accion === 'REENVIADO', `la respuesta lo devuelve a Gerencia (${resp.costo_estado}, ${hist.accion})`)

  // ---- Gerencia vuelve a observar lo respondido: el motivo es obligatorio y tres toques dan una sola observación
  const observadasAntes = (await q(`select count(*)::int n from subcontrato_costo_historial where subcontrato_id = $1 and accion = 'OBSERVADO'`, [sc.OBSERVADO.id]))[0].n
  await ir(ger.p, `${BASE}/subcontratos/${sc.OBSERVADO.id}`)
  await ger.p.locator('[data-observar-costo]').click()
  const vObs = ger.p.locator('[role="dialog"]')
  await vObs.getByRole('button', { name: 'Observar', exact: true }).click()
  ok((await q('select costo_estado from subcontratos where id = $1', [sc.OBSERVADO.id]))[0].costo_estado === 'POR_APROBAR', 'observar sin motivo no sale')
  await vObs.locator('textarea[name="motivo"]').fill('El precio por metro está por encima de lo pactado con el cliente.')
  const botonObs = vObs.getByRole('button', { name: 'Observar', exact: true })
  await botonObs.click()
  await Promise.all([botonObs.click({ force: true, timeout: 2000 }).catch(() => {}), botonObs.click({ force: true, timeout: 2000 }).catch(() => {})])
  await ger.p.locator('[data-costo="OBSERVADO"]').waitFor({ timeout: 15000 }).catch(() => {})
  const observadasDespues = (await q(`select count(*)::int n from subcontrato_costo_historial where subcontrato_id = $1 and accion = 'OBSERVADO'`, [sc.OBSERVADO.id]))[0].n
  const obs = (await q('select costo_estado, costo_motivo from subcontratos where id = $1', [sc.OBSERVADO.id]))[0]
  ok(obs.costo_estado === 'OBSERVADO' && obs.costo_motivo?.startsWith('El precio por metro'), `Gerencia lo observa con su motivo (${obs.costo_estado})`)
  ok(observadasDespues === observadasAntes + 1, `tres toques, una sola observación (${observadasDespues - observadasAntes})`)
  ok(ger.errores.length === 0, `sin errores de consola (Gerencia, al observar): ${ger.errores.join(' | ')}`)

  // ---- Tesorería ya puede pagar el aprobado
  await ir(tes.p, `${BASE}/tesoreria/recibos-por-honorarios`)
  const recAprobado = (await q(`select numero from recibos_honorarios where subcontrato_id = $1 and anulado_en is null limit 1`, [sc.POR_APROBAR.id]))[0]
  const filaAprobada = tes.p.locator(`li[data-recibo="${recAprobado.numero}"]`)
  ok((await filaAprobada.locator(`[data-pagar-recibo="${recAprobado.numero}"]`).count()) === 1, `con el costo aprobado, el recibo ${recAprobado.numero} ya tiene «Registrar pago»`)
  ok(tes.errores.length === 0, `sin errores de consola (Tesorería): ${tes.errores.join(' | ')}`)

  // ---- Contabilidad consulta, sin botones
  const con = await entrar('contabilidad.local@metalwork.test')
  await ir(con.p, `${BASE}/subcontratos/contratistas/${contratista.id}`)
  ok((await con.p.locator('h1').textContent())?.includes(contratista.nombre), 'Contabilidad abre la ficha del contratista')
  ok((await con.p.locator('[data-cambiar-foto]').count()) === 0, 'sin «Cambiar la foto»')
  await ir(con.p, `${BASE}/subcontratos/${sc.OBSERVADO.id}`)
  ok((await con.p.locator('[data-aprobar-costo], [data-responder-costo]').count()) === 0, 'ni aprobar ni responder')
} catch (e) {
  res.push('ERROR · ' + e.message.slice(0, 400))
}
console.log(res.join('\n'))
await nav.close()
await base.end()
process.exit(res.some((r) => !r.startsWith('  ok')) ? 1 : 0)
