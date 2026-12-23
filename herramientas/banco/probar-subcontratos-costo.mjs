// Entrega 6 de las observaciones de Administración (pedidos 10 a 13), con clic
// real en el banco local y cada puesto con su cuenta, nunca ADMIN:
//   - el buscador amplio de la lista (nombre, apellido sin tilde, RUC, número);
//   - Gerencia aprueba el costo de un subcontrato de mano de obra en su ficha, y
//     observa otro con motivo; RR. HH. responde; Tesorería no ve «Pagar» mientras espera;
//   - la ficha del contratista con su foto, subida con clic, y sus recibos;
//   - el reporte en Excel y PDF por periodo, como lo baja cada puesto;
//   - «Por decidir» de Gerencia trae el grupo de los costos.
// Necesita mano de obra en mw_demo (la carga /tmp o la sección de la entrega:
// un subcontrato por aprobar, uno observado y uno aprobado). Consulta la base
// después de cada clic.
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
const res = []
const ok = (c, t) => res.push(`${c ? '  ok' : 'FALLA'} · ${t}`)
// Un JPG mínimo válido (1×1).
const JPG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AP//Z',
  'base64',
)

const nav = await chromium.launch({ executablePath: process.env.BANCO_CHROMIUM, args: ['--no-sandbox'] })
async function entrar(correo) {
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Lima', acceptDownloads: true })
  const p = await ctx.newPage()
  const errores = []
  p.on('console', (m) => {
    if (m.type() === 'error' && !/hmr|WebSocket|Failed to load resource/.test(m.text())) errores.push(m.text().slice(0, 200))
  })
  await p.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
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

try {
  const sc = Object.fromEntries(
    (await q(`select costo_estado, id, numero from subcontratos where tipo = 'MANO_OBRA' and estado <> 'ANULADO' order by numero`)).map((r) => [r.costo_estado, r]),
  )
  if (!sc.POR_APROBAR || !sc.OBSERVADO) throw new Error('Falta un subcontrato de mano de obra por aprobar y otro observado en la base')
  const contratista = (await q(`select s.id, s.nombre, s.ruc from subcontratistas s join subcontratos c on c.subcontratista_id = s.id where c.id = $1`, [sc.POR_APROBAR.id]))[0]

  // ---- Tesorería: no paga lo que espera a Gerencia
  const tes = await entrar('tesoreria.local@metalwork.test')
  await tes.p.goto(`${BASE}/tesoreria/recibos-por-honorarios`, { waitUntil: 'networkidle' })
  const esperan = await tes.p.locator('[data-espera-gerencia]').count()
  ok(esperan >= 1, `Tesorería ve «Espera la aprobación de Gerencia» (${esperan})`)
  const filaEspera = tes.p.locator('li[data-recibo]', { has: tes.p.locator('[data-espera-gerencia]') }).first()
  ok((await filaEspera.locator('[data-pagar-recibo]').count()) === 0, 'y en ese recibo no hay «Registrar pago»')
  const encabezado = await tes.p.locator('[data-total-por-pagar]').innerText()
  ok(/espera la aprobación de Gerencia|esperan la aprobación de Gerencia/.test(encabezado), `el «Por pagar» de arriba no lo suma y lo dice aparte: ${encabezado}`)

  // ---- RR. HH.: el buscador amplio y la ficha con foto
  const rh = await entrar('rrhh.local@metalwork.test')
  const apellido = contratista.nombre.split(' ')[1].normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  await rh.p.goto(`${BASE}/rrhh/subcontratos?estado=todos&q=${encodeURIComponent(apellido)}`, { waitUntil: 'networkidle' })
  const filas = await rh.p.locator('tr[data-subcontrato]').allTextContents()
  ok(filas.length >= 1 && filas.every((t) => t.includes(contratista.nombre)), `buscar «${apellido}» (sin tilde) trae solo los de ${contratista.nombre}: ${filas.length}`)
  await rh.p.goto(`${BASE}/rrhh/subcontratos?estado=todos&q=${contratista.ruc}`, { waitUntil: 'networkidle' })
  ok((await rh.p.locator('tr[data-subcontrato]').count()) >= 1, 'buscar por RUC encuentra sus subcontratos')
  await rh.p.goto(`${BASE}/rrhh/subcontratos?estado=todos&q=${sc.OBSERVADO.numero}`, { waitUntil: 'networkidle' })
  ok((await rh.p.locator('tr[data-subcontrato]').allTextContents()).length === 1, `buscar por número ${sc.OBSERVADO.numero} trae uno`)
  await rh.p.goto(`${BASE}/rrhh/subcontratos?estado=costo`, { waitUntil: 'networkidle' })
  ok((await rh.p.locator('[data-recibos-esperan-gerencia]').count()) === 1, 'la lista de RR. HH. dice qué recibos esperan a Gerencia, aparte de los de Tesorería')
  const porAprobar = await rh.p.locator('tr[data-subcontrato]').allTextContents()
  ok(!porAprobar.some((t) => /Por pagar S\//.test(t)), 'la fila que espera a Gerencia no dice «Por pagar»')
  ok(porAprobar.length === 1 && porAprobar[0].includes(sc.POR_APROBAR.numero), `«Costo por aprobar» trae solo el que espera a Gerencia (${porAprobar.length})`)
  await rh.p.goto(`${BASE}/rrhh/subcontratos?estado=observado`, { waitUntil: 'networkidle' })
  const observados = await rh.p.locator('tr[data-subcontrato]').allTextContents()
  ok(observados.length === 1 && observados[0].includes(sc.OBSERVADO.numero), `«Costo observado» trae solo el que Gerencia observó (${observados.length})`)
  await rh.p.goto(`${BASE}/rrhh/subcontratos?vista=subcontratistas&q=${apellido}`, { waitUntil: 'networkidle' })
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
  await ger.p.goto(`${BASE}/por-decidir`, { waitUntil: 'networkidle' })
  ok((await ger.p.getByText('Costos de subcontratos de mano de obra por aprobar').count()) >= 1, '«Por decidir» trae el grupo de los costos')
  ok((await ger.p.getByText(`Costo del subcontrato ${sc.POR_APROBAR.numero}`).count()) === 1, `con ${sc.POR_APROBAR.numero}`)
  await ger.p.goto(`${BASE}/subcontratos/${sc.POR_APROBAR.id}`, { waitUntil: 'networkidle' })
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
  await rh.p.goto(`${BASE}/rrhh/subcontratos/${sc.OBSERVADO.id}`, { waitUntil: 'networkidle' })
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
  await ger.p.goto(`${BASE}/subcontratos/${sc.OBSERVADO.id}`, { waitUntil: 'networkidle' })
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
  await tes.p.goto(`${BASE}/tesoreria/recibos-por-honorarios`, { waitUntil: 'networkidle' })
  const recAprobado = (await q(`select numero from recibos_honorarios where subcontrato_id = $1 and anulado_en is null limit 1`, [sc.POR_APROBAR.id]))[0]
  if (recAprobado) {
    const fila = tes.p.locator(`li[data-recibo="${recAprobado.numero}"]`)
    ok((await fila.locator(`[data-pagar-recibo="${recAprobado.numero}"]`).count()) === 1, `con el costo aprobado, el recibo ${recAprobado.numero} ya tiene «Registrar pago»`)
  }
  ok(tes.errores.length === 0, `sin errores de consola (Tesorería): ${tes.errores.join(' | ')}`)

  // ---- Contabilidad consulta, sin botones
  const con = await entrar('contabilidad.local@metalwork.test')
  await con.p.goto(`${BASE}/subcontratos/contratistas/${contratista.id}`, { waitUntil: 'networkidle' })
  ok((await con.p.locator('h1').textContent())?.includes(contratista.nombre), 'Contabilidad abre la ficha del contratista')
  ok((await con.p.locator('[data-cambiar-foto]').count()) === 0, 'sin «Cambiar la foto»')
  await con.p.goto(`${BASE}/subcontratos/${sc.OBSERVADO.id}`, { waitUntil: 'networkidle' })
  ok((await con.p.locator('[data-aprobar-costo], [data-responder-costo]').count()) === 0, 'ni aprobar ni responder')
} catch (e) {
  res.push('ERROR · ' + e.message.slice(0, 400))
}
console.log(res.join('\n'))
await nav.close()
await base.end()
process.exit(res.some((r) => !r.startsWith('  ok')) ? 1 : 0)
