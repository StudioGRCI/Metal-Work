/**
 * Clic real: Administración anula el acta mal registrada y registra la correcta
 * (punto 01 de la supervisión del 2026-12-23, migración 20270120100000). Con la
 * cuenta de cada puesto, nunca ADMIN, en el monitor (1440) y en el teléfono
 * (390), y mirando la base después de cada clic:
 *
 *   1. El vehículo ya salió. La ventana no pregunta nada: dice que la OT sigue
 *      «Entregada». Un motivo de espacios se queda en su campo; con el motivo
 *      (tres toques seguidos) el acta se anula una sola vez, conserva su número,
 *      lo dice arriba con el cursor ahí y la OT vuelve a esperar su acta: en la
 *      cabecera, en la lista «Falta el acta» y en «Entre áreas» de Gerencia, que
 *      recibe el aviso y lee la anulada sin botones. La correcta entra con otro
 *      número, la fecha de la salida, el aviso a portería y la constancia que ya
 *      estaban: 4 de 4. El expediente dice las dos.
 *   2. Ningún vehículo entró por la OT (la unidad se fabricó en la planta). La
 *      ventana pregunta si la unidad ya se entregó y no deja seguir sin decirlo.
 *      Con «Sí», la OT sigue «Entregada» y la correcta conserva la fecha. Ahí
 *      también pregunta si la constancia de salida está mal: marcada, no pasa a
 *      la correcta y se registra otra.
 *   3. El vehículo sigue en la planta: la OT vuelve a «Terminada», y la ventana
 *      lo dice antes, con el aviso y la constancia que hay que repetir.
 *      Si el registro del vehículo se anula con la ventana abierta, la ventana lo
 *      pregunta ahí mismo, con lo escrito puesto.
 *   4. En un mantenimiento, que solo cambia de estado, nada pide otra acta.
 *   5. Facturada ya no se ofrece, y la base tampoco la deja.
 *
 * Usa la OT 0004-2026 de la demostración, que está entregada con su acta, y la
 * deja como estaba: al final saca por debajo lo que creó. Solo para el banco.
 *
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE (mw_demo),
 * BANCO_CHROMIUM, CAPTURAS, ANCHOS (1440,390).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
const ANCHOS = (process.env.ANCHOS ?? '1440,390').split(',').map(Number)
const NUMERO = '0004-2026'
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

/** Espera a que `leer()` cumpla `listo`; devuelve lo último que leyó. */
async function hasta(leer, listo, ms = 20000) {
  const limite = Date.now() + ms
  let valor = await leer()
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 150))
    valor = await leer()
  }
  return valor
}

// ------------------------------------------------------------ la OT del banco
const [ot] = await consulta(
  `select t.id::text, t.unidad_id::text as unidad, t.estado::text as estado, to_jsonb(t) - 'busqueda' as fila
     from public.ordenes_trabajo t where t.numero = $1`,
  [NUMERO],
)
const actas = async () =>
  consulta(
    `select e.id::text, e.numero, e.fecha_entrega::text as fecha, e.garantia_meses as meses, e.garantia_vence::text as vence, e.recibe_nombre as recibe,
            e.anulada_en is not null as anulada, e.motivo_anulacion as motivo, e.unidad_ya_entregada as ya, e.constancia_tambien_mal as mal, r.codigo as anulada_por,
            e.salida_confirmada_en as aviso, s.constancia
       from public.ot_entregas e left join public.ot_salidas s on s.entrega_id = e.id
       left join public.usuarios u on u.id = e.anulada_por left join public.roles r on r.id = u.rol_id
      where e.orden_id = $1 order by e.creado_en, e.numero`,
    [ot.id],
  )
const [DEMO] = ot ? await actas() : []
if (!DEMO || ot.estado !== 'ENTREGADA' || DEMO.anulada || !DEMO.aviso || !DEMO.constancia) {
  throw new Error(`La OT ${NUMERO} ya no está como la deja la demostración (entregada, con su acta, su aviso y su constancia): corre preparar.sh.`)
}
const VEHICULO = (await consulta('select id::text, salida_en, to_jsonb(r) as fila from public.registro_vehiculos r where orden_id = $1 and anulado_en is null', [ot.id]))[0]
if (!VEHICULO?.salida_en) throw new Error(`El vehículo de la OT ${NUMERO} no figura con su salida: corre preparar.sh.`)
const DESDE = new Date()

const estado = async () =>
  (await consulta('select estado::text as estado, estado_segun as segun, estado_segun_detalle as detalle from public.ordenes_trabajo where id = $1', [ot.id]))[0]
const avisos = async (puesto, titulo) =>
  consulta(
    `select n.titulo, n.cuerpo, n.ruta from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
      where u.correo = $1 and n.titulo = $2 and n.creado_en >= $3`,
    [`${puesto}.local@metalwork.test`, titulo, DESDE],
  )

/** Lo que solo el dueño de la base del banco hace por debajo, sin disparadores. */
async function porDebajo(hacer) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    const dado = await hacer()
    await base.query('commit')
    return dado
  } catch (e) {
    await base.query('rollback').catch(() => {})
    throw e
  }
}

/** Deja la OT como la demostración, con su única acta, y el vehículo como se pida. */
async function comoEstaba(vehiculo = 'SALIO') {
  await porDebajo(async () => {
    await base.query('delete from public.ot_salidas where entrega_id in (select id from public.ot_entregas where orden_id = $1 and id <> $2)', [ot.id, DEMO.id])
    await base.query('delete from public.ot_entregas where orden_id = $1 and id <> $2', [ot.id, DEMO.id])
    await base.query('update public.ot_entregas set anulada_en = null, anulada_por = null, motivo_anulacion = null, unidad_ya_entregada = null, lo_dijo_su_vehiculo = null, constancia_tambien_mal = null where id = $1', [DEMO.id])
    await base.query("delete from public.ot_bitacora where orden_id = $1 and creado_en >= $2", [ot.id, DESDE])
    await base.query('delete from public.notificaciones where origen_id = $1 and creado_en >= $2', [ot.id, DESDE])
    await base.query(
      `update public.ordenes_trabajo set estado = ($2::jsonb ->> 'estado')::public.estado_ot, estado_segun = $2::jsonb ->> 'estado_segun',
              estado_segun_detalle = $2::jsonb ->> 'estado_segun_detalle', estado_desde = ($2::jsonb ->> 'estado_desde')::timestamptz,
              tipo_trabajo = ($2::jsonb ->> 'tipo_trabajo')::public.tipo_trabajo_ot
        where id = $1`,
      [ot.id, JSON.stringify(ot.fila)],
    )
    await base.query(
      `update public.registro_vehiculos set orden_id = $2, salida_en = $3, salida_por = $4 where id = $1`,
      [VEHICULO.id, vehiculo === 'SIN_REGISTRO' ? null : ot.id, vehiculo === 'EN_PLANTA' ? null : VEHICULO.fila.salida_en, vehiculo === 'EN_PLANTA' ? null : VEHICULO.fila.salida_por],
    )
  })
}

// ------------------------------------------------------------ el navegador
const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function sesion(puesto, ancho) {
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
  })
  const pagina = await contexto.newPage()
  const anotar = (texto) => errores.push(`${puesto} (${ancho}) en ${new URL(pagina.url()).pathname}: ${limpio(texto).slice(0, 400)}`)
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/_next\/hmr|WebSocket/.test(m.text())) anotar(m.text())
  })
  pagina.on('pageerror', (e) => anotar(String(e)))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${puesto}`)
  await conReact(pagina)
  return pagina
}
async function ir(pagina, ruta) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
}
async function capturar(pagina, archivo, en = null) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  if (en) await en.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
}
async function cabe(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}

const SALIDA = `/ordenes/${ot.id}?vista=entrega`
const tarjeta = (p) => p.locator('#salida-de-la-unidad')
const anular = (p) => p.locator('[data-anular-el-acta]')
const ventana = (p) => p.getByRole('dialog')
const linea = async (p) => limpio(await p.locator('[data-estado-de-la-ot]').innerText().catch(() => ''))
const comoQuedo = async (p) => {
  const region = p.locator('[data-acta-anulada-ahora]')
  await hasta(async () => limpio(await region.innerText().catch(() => '')), (x) => x !== '')
  return { texto: limpio(await region.innerText().catch(() => '')), cursor: await p.evaluate(() => document.activeElement?.hasAttribute('data-acta-anulada-ahora') ?? false) }
}
/** Abre la ventana, escribe el motivo, elige si se pregunta, y confirma con tres toques seguidos. */
async function anularCon(p, motivo, respuesta = null, constanciaMal = false) {
  await anular(p).click()
  await ventana(p).waitFor()
  if (respuesta) await ventana(p).getByText(respuesta).click()
  if (constanciaMal) await ventana(p).locator('[data-constancia-tambien-mal]').click()
  await ventana(p).locator('textarea').fill(motivo)
  await ventana(p).getByRole('button', { name: 'Anular el acta' }).evaluate((b) => {
    b.click()
    b.click()
    b.click()
  })
  await ventana(p).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  return comoQuedo(p)
}
async function registrarLaCorrecta(p, recibe, meses) {
  await p.locator('[data-registrar-acta]').first().click()
  await ventana(p).waitFor()
  const dice = limpio(await ventana(p).innerText())
  await ventana(p).locator('input[name="recibe_nombre"]').fill(recibe)
  await ventana(p).locator('input[name="garantia_meses"]').fill(String(meses))
  await ventana(p).locator('button[type="submit"]').click()
  await hasta(async () => (await actas()).filter((a) => !a.anulada).length, (n) => n === 1)
  await ventana(p).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  return dice
}

async function vuelta(ancho) {
  console.log(`\n— ${ancho} px`)
  await comoEstaba()
  const [adm, ger, tes] = await Promise.all(['administracion', 'gerencia', 'tesoreria'].map((p) => sesion(p, ancho)))
  const FECHA = DEMO.fecha.split('-').reverse().join('/')

  // ------------------------------------------------ 1. el vehículo ya salió
  await Promise.all([ir(adm, SALIDA), ir(ger, SALIDA), ir(tes, SALIDA)])
  comprobar((await anular(adm).count()) === 1, 'Administración ve «Anular el acta» en el paso del acta')
  comprobar((await anular(ger).count()) === 0 && (await anular(tes).count()) === 0, 'Gerencia y Tesorería no: consultan')
  comprobar((await adm.locator('[data-actas-anuladas]').count()) === 0, 'sin anuladas no se habla de ellas')
  if (ancho <= 480) {
    const alto = (await anular(adm).boundingBox())?.height ?? 0
    comprobar(alto >= 44, `«Anular el acta» mide ${Math.round(alto)} px en el teléfono`)
  }
  await capturar(adm, `acta-${ancho}-01-el-boton.png`, tarjeta(adm))

  await anular(adm).click()
  await ventana(adm).waitFor()
  comprobar(limpio(await ventana(adm).innerText()).includes('Su vehículo ya salió de la planta. La OT sigue «Entregada»'), 'la ventana dice que la unidad ya salió y que la OT sigue «Entregada»')
  comprobar((await ventana(adm).locator('[data-pregunta-si-se-entrego]').count()) === 0, 'y no pregunta lo que el sistema ya sabe')
  await ventana(adm).locator('textarea').fill('              ')
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  const enSuCampo = await hasta(async () => limpio(await ventana(adm).innerText()), (t) => t.includes('Escribe por qué se anula'))
  comprobar(enSuCampo.includes('Escribe por qué se anula') && (await ventana(adm).locator('textarea').getAttribute('aria-invalid')) === 'true', 'un motivo de espacios se rechaza en su campo')
  comprobar((await actas()).every((a) => !a.anulada), 'y no anula nada')
  await capturar(adm, `acta-${ancho}-02-ventana.png`)
  await ventana(adm).getByRole('button', { name: 'Cancelar' }).click()

  const MOTIVO = 'La garantía es de 12 meses y se registró con otra persona'
  const quedo = await anularCon(adm, MOTIVO)
  comprobar(quedo.texto === 'Acta anulada. La OT sigue «Entregada» y espera el acta correcta. Gerencia recibió el aviso.' && quedo.cursor, `lo dice arriba, con el cursor ahí: «${quedo.texto}»`)
  let hay = await actas()
  comprobar(hay.length === 1 && hay[0].anulada && hay[0].motivo === MOTIVO && hay[0].anulada_por === 'ADMINISTRACION' && hay[0].ya === true && hay[0].numero === DEMO.numero,
    `el acta ${DEMO.numero} queda anulada una sola vez, con su número y su motivo`)
  const e1 = await estado()
  comprobar(e1.estado === 'ENTREGADA' && e1.segun === 'SALIDA_DEL_VEHICULO', `la OT sigue «Entregada» (${JSON.stringify(e1)})`)
  comprobar((await anular(adm).count()) === 0, 'el botón se va con el acta')
  comprobar((await adm.locator('[data-entregada-sin-acta="la-registra"]').count()) === 1 && (await adm.locator('[data-registrar-acta="tardia"]').count()) === 1, 'la cabecera vuelve a pedirle el acta, con «Registrar acta»')
  const pasos = limpio(await tarjeta(adm).innerText())
  comprobar(pasos.includes('registra el acta correcta') && pasos.includes('Se dio con el acta anulada: queda hecho al registrar la correcta.') && pasos.includes('Se registró con el acta anulada: queda hecha al registrar la correcta.'), 'los pasos dicen qué conserva la correcta')
  await capturar(adm, `acta-${ancho}-03-anulada.png`, tarjeta(adm))
  await adm.locator('[data-actas-anuladas] summary').click()
  const lista = limpio(await adm.locator('[data-actas-anuladas]').innerText())
  comprobar(lista.includes(DEMO.numero) && lista.includes(`Motivo: ${MOTIVO}`) && /por .*Administra/i.test(lista) && lista.includes(`Daba ${DEMO.meses} meses de garantía`), `«Acta anulada (1)» dice cuál, por qué y quién: «${lista}»`)
  await capturar(adm, `acta-${ancho}-04-anuladas.png`, adm.locator('[data-actas-anuladas]'))
  await cabe(adm, 'la pestaña Entrega')

  const [avisoGer] = await avisos('gerencia', `Acta ${DEMO.numero} anulada`)
  comprobar(avisoGer?.cuerpo?.includes(MOTIVO) && avisoGer?.ruta === SALIDA, `Gerencia recibe el aviso: «${avisoGer?.cuerpo}»`)
  await ir(ger, SALIDA)
  comprobar((await ger.locator('[data-actas-anuladas="1"]').count()) === 1 && (await ger.locator('[data-registrar-acta]').count()) === 0, 'Gerencia lee el acta anulada y no tiene botones del acta')
  comprobar((await linea(ger)).includes('El vehículo salió de la planta'), `la línea del estado dice por qué sigue entregada: «${await linea(ger)}»`)
  await ir(ger, '/entre-areas')
  comprobar(limpio(await ger.locator('main').innerText()).includes(NUMERO), '«Entre áreas» vuelve a contar la OT, que espera su acta')
  await ir(adm, '/ordenes?acta=falta')
  comprobar(limpio(await adm.locator('main').innerText()).includes(NUMERO), 'y la lista «Falta el acta» también')
  await ir(adm, `/unidades/${ot.unidad}`)
  comprobar(limpio(await adm.locator('section[aria-label="Garantía"]').innerText()).includes('Sin acta de entrega'), 'la ficha de la unidad ya no cuenta la garantía del acta anulada')

  await ir(adm, SALIDA)
  const dice = await registrarLaCorrecta(adm, 'JUANA QUISPE HUANCA', 24)
  comprobar(dice.includes('El acta lleva esa fecha y la garantía corre desde ese día.'), 'la ventana del acta dice qué fecha lleva')
  hay = await actas()
  const buena = hay.find((a) => !a.anulada)
  comprobar(hay.length === 2 && buena && buena.numero !== DEMO.numero && buena.fecha === DEMO.fecha && buena.meses === 24, `la correcta es la ${buena?.numero}, con la fecha de la salida (${buena?.fecha}) y 24 meses`)
  comprobar(String(buena?.aviso) === String(DEMO.aviso) && buena?.constancia === DEMO.constancia, 'y conserva el aviso a portería y la constancia')
  const quedaron = await hasta(async () => limpio(await tarjeta(adm).innerText()), (t) => t.includes('4 de 4'))
  comprobar(quedaron.includes('4 de 4 pasos registrados') && quedaron.includes(buena?.numero ?? '—'), 'la tarjeta dice 4 de 4 con el acta nueva')
  comprobar(limpio(await adm.locator('[data-acta-anulada-ahora]').innerText()) === '', 'y deja de decir que la espera')
  const e2 = await estado()
  comprobar(e2.estado === 'ENTREGADA' && e2.segun === 'ACTA', `la OT queda entregada por su acta (${e2.segun})`)
  await capturar(adm, `acta-${ancho}-05-la-correcta.png`, tarjeta(adm))
  await ir(adm, `/ordenes/${ot.id}/expediente`)
  const entrega = limpio(await adm.locator('#entrega').innerText())
  comprobar(entrega.includes(`${buena?.numero} · ${FECHA}`) && entrega.includes('Acta de conformidad anulada') && entrega.includes(DEMO.numero), 'el expediente dice la vigente y, aparte, la anulada')
  await capturar(adm, `acta-${ancho}-06-expediente.png`, adm.locator('#entrega'))
  await cabe(adm, 'el expediente')

  // ------------------------------------------- 2. ningún vehículo registrado
  await comoEstaba('SIN_REGISTRO')
  await ir(adm, SALIDA)
  await anular(adm).click()
  await ventana(adm).waitFor()
  comprobar((await ventana(adm).locator('[data-pregunta-si-se-entrego] input[type="radio"]').count()) === 2, 'sin vehículo registrado, la ventana pregunta si la unidad ya se entregó')
  await ventana(adm).locator('textarea').fill('Se registró el acta de otra unidad')
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  comprobar((await actas()).every((a) => !a.anulada) && (await ventana(adm).isVisible()), 'sin decirlo no sale')
  await capturar(adm, `acta-${ancho}-07-pregunta.png`)
  comprobar((await ventana(adm).locator('[data-constancia-tambien-mal]').count()) === 0, 'mientras no se diga, no habla de la constancia')
  await ventana(adm).getByText('No, sigue en la planta').click()
  comprobar((await ventana(adm).locator('[data-constancia-tambien-mal]').count()) === 0, 'con «No» tampoco: se queda con la anulada')
  await ventana(adm).getByText('Sí, ya se entregó').click()
  comprobar(limpio(await ventana(adm).locator('[data-constancia-tambien-mal]').innerText()).includes(`Dice «${limpio(DEMO.constancia).replace(/\.$/, '')}».`), 'con «Sí» pregunta si la constancia también está mal, y dice qué dice')
  await capturar(adm, `acta-${ancho}-07b-constancia.png`)
  await ventana(adm).getByRole('button', { name: 'Cancelar' }).click()
  await anularCon(adm, 'Se registró el acta de otra unidad', 'Sí, ya se entregó')
  const e3 = await estado()
  comprobar(e3.estado === 'ENTREGADA' && e3.detalle === `Su acta ${DEMO.numero} se anuló, pero la unidad ya se entregó el ${FECHA}.`, `con «Sí», la OT sigue «Entregada»: «${e3.detalle}»`)
  await capturar(adm, `acta-${ancho}-08-ya-se-entrego.png`)
  await registrarLaCorrecta(adm, 'JUANA QUISPE HUANCA', 12)
  const otra = (await actas()).find((a) => !a.anulada)
  comprobar(otra?.fecha === DEMO.fecha && Boolean(otra?.aviso) && Boolean(otra?.constancia), `la correcta (${otra?.numero}) conserva la fecha de la entrega, el aviso y la constancia`)

  // La constancia también estaba mal: no pasa a la correcta, y se registra otra.
  await comoEstaba('SIN_REGISTRO')
  await ir(adm, SALIDA)
  await anularCon(adm, 'El acta y la constancia nombran a otra persona', 'Sí, ya se entregó', true)
  const [conLaMala] = await actas()
  comprobar(conLaMala.anulada && conLaMala.mal === true && conLaMala.constancia === DEMO.constancia, 'la base anota que su constancia también estaba mal, y la conserva')
  comprobar(limpio(await tarjeta(adm).innerText()).includes('La que se registró también estaba mal: se registra otra con el acta correcta.'), 'el paso de la constancia lo dice')
  await adm.locator('[data-actas-anuladas] summary').click()
  comprobar(limpio(await adm.locator('[data-constancia-de-la-anulada]').innerText()).includes('también estaba mal'), 'y la anulada muestra la suya')
  await capturar(adm, `acta-${ancho}-08b-constancia-mal.png`, tarjeta(adm))
  await registrarLaCorrecta(adm, 'JUANA QUISPE HUANCA', 12)
  const sinConstancia = (await actas()).find((a) => !a.anulada)
  comprobar(Boolean(sinConstancia?.aviso) && !sinConstancia?.constancia, 'la correcta nace con el aviso y sin la constancia mala')
  await adm.locator('#constancia-salida').fill('La retiró JUANA QUISPE HUANCA, se verificó su DNI')
  await tarjeta(adm).locator('input[name="confirmada"]').check()
  await adm.locator('[data-registrar-constancia]').click()
  const conLaBuena = await hasta(async () => (await actas()).find((a) => !a.anulada)?.constancia, (x) => Boolean(x))
  comprobar(conLaBuena === 'La retiró JUANA QUISPE HUANCA, se verificó su DNI', 'y se registra la buena')

  // Se nota tarde: la constancia mala ya pasó a la segunda acta. Marcada ahí, no
  // vuelve en la tercera desde la copia de la primera.
  await comoEstaba('SIN_REGISTRO')
  await ir(adm, SALIDA)
  await anularCon(adm, 'La garantía es de 12 meses', 'Sí, ya se entregó')
  await registrarLaCorrecta(adm, 'JUANA QUISPE HUANCA', 12)
  const segunda = (await actas()).find((a) => !a.anulada)
  await anular(adm).waitFor({ timeout: 20000 })
  await anularCon(adm, 'La constancia nombra a quien no la retiró', 'Sí, ya se entregó', true)
  await hasta(async () => (await actas()).filter((a) => a.anulada).length, (n) => n === 2)
  await registrarLaCorrecta(adm, 'JUANA QUISPE HUANCA', 12)
  const tercera = (await actas()).find((a) => !a.anulada)
  comprobar(segunda?.constancia === DEMO.constancia && Boolean(tercera?.aviso) && !tercera?.constancia, 'marcada mal en la segunda, la tercera nace sin ella')
  await adm.locator('#constancia-salida').waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await adm.locator('#constancia-salida').count()) === 1, 'y la tarjeta pide la buena')

  // --------------------------------------------- 3. el vehículo sigue adentro
  await comoEstaba('EN_PLANTA')
  await ir(adm, SALIDA)
  await anular(adm).click()
  await ventana(adm).waitFor()
  comprobar(limpio(await ventana(adm).innerText()).includes('Su vehículo sigue en la planta, según el registro de vehículos. La OT vuelve a «Terminada»'), 'con el vehículo adentro, la ventana dice que la OT vuelve a «Terminada»')
  comprobar(limpio(await ventana(adm).innerText()).includes('El aviso a portería y la constancia de salida que ya tenía se registran de nuevo.'), 'y que el aviso y la constancia se repiten')
  comprobar((await ventana(adm).locator('[data-constancia-tambien-mal]').count()) === 0, 'sin preguntar por la constancia')
  await capturar(adm, `acta-${ancho}-09-en-planta.png`)
  await ventana(adm).getByRole('button', { name: 'Cancelar' }).click()
  const vuelve = await anularCon(adm, 'Se registró en la OT equivocada')
  const e4 = await estado()
  comprobar(vuelve.texto.includes('La OT volvió a «Terminada»') && e4.estado === 'TERMINADA', `y vuelve (${JSON.stringify(e4)})`)
  comprobar((await adm.locator('[data-registrar-acta="entrega"]').count()) === 1, 'la cabecera ofrece «Registrar entrega»')
  await capturar(adm, `acta-${ancho}-10-terminada.png`)

  // Con la ventana abierta, el registro del vehículo se anula: ya no se sabe dónde está la unidad.
  await comoEstaba('EN_PLANTA')
  await ir(adm, SALIDA)
  await anular(adm).click()
  await ventana(adm).waitFor()
  await ventana(adm).locator('textarea').fill('Se registró en la OT equivocada')
  await porDebajo(() => base.query('update public.registro_vehiculos set orden_id = null where id = $1', [VEHICULO.id]))
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  const pregunta = ventana(adm).locator('[data-pregunta-si-se-entrego]')
  await pregunta.waitFor({ timeout: 20000 }).catch(() => {})
  const enLaPregunta = await hasta(() => adm.evaluate(() => document.activeElement?.id ?? ''), (id) => id === 'la-unidad-ya-se-entrego', 5000)
  comprobar((await pregunta.count()) === 1 && enLaPregunta === 'la-unidad-ya-se-entrego' && (await ventana(adm).locator('textarea').inputValue()) === 'Se registró en la OT equivocada',
    'si el registro del vehículo se anula con la ventana abierta, lo pregunta ahí, con el cursor en la pregunta y lo escrito puesto')
  await capturar(adm, `acta-${ancho}-10b-ya-no-se-sabe.png`)
  // Quien cierra para averiguarlo y vuelve a abrir no lee otra vez que «sigue en la planta».
  await ventana(adm).getByRole('button', { name: 'Cancelar' }).click()
  await ventana(adm).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await anular(adm).click()
  await ventana(adm).waitFor()
  await pregunta.waitFor({ timeout: 20000 }).catch(() => {})
  comprobar((await pregunta.count()) === 1 && (await ventana(adm).locator('[role="alert"]').count()) === 0 && (await ventana(adm).locator('textarea').inputValue()) === '',
    'cerrada y vuelta a abrir, pregunta desde el principio y empieza en blanco')
  await ventana(adm).locator('textarea').fill('Se registró en la OT equivocada')
  await ventana(adm).getByText('No, sigue en la planta').click()
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  await ventana(adm).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar((await actas())[0].anulada && (await estado()).estado === 'TERMINADA', 'y contestada, se anula')

  // Lo mismo con la constancia marcada como mala: la marca no se pierde al
  // contestar, ni al cambiar de respuesta. Sin guardarla, la mala pasaba a la correcta.
  await comoEstaba()
  await ir(adm, SALIDA)
  await anular(adm).click()
  await ventana(adm).waitFor()
  await ventana(adm).locator('[data-constancia-tambien-mal]').click()
  await ventana(adm).locator('textarea').fill('El acta y la constancia nombran a otra persona')
  await porDebajo(() => base.query('update public.registro_vehiculos set orden_id = null where id = $1', [VEHICULO.id]))
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  await pregunta.waitFor({ timeout: 20000 }).catch(() => {})
  comprobar(limpio(await pregunta.locator('[role="alert"]').innerText().catch(() => '')).includes('Di si la unidad ya se entregó.') && (await ventana(adm).locator('[role="alert"]').count()) === 1,
    'el porqué se dice en la pregunta, una sola vez')
  await ventana(adm).getByText('No, sigue en la planta').click()
  comprobar((await ventana(adm).locator('[role="alert"]').count()) === 0, 'y se quita al contestarla')
  await ventana(adm).getByText('Sí, ya se entregó').click()
  comprobar(await ventana(adm).locator('[data-constancia-tambien-mal] input').isChecked(), 'la marca de la constancia sigue puesta')
  await capturar(adm, `acta-${ancho}-10c-la-marca-sigue.png`)
  await ventana(adm).getByRole('button', { name: 'Anular el acta' }).click()
  await ventana(adm).waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  comprobar((await actas())[0].anulada && (await actas())[0].mal === true, 'y llega a la base')

  // ------------------------- 4. un mantenimiento, que solo cambia de estado
  await comoEstaba()
  await porDebajo(() => base.query("update public.ordenes_trabajo set tipo_trabajo = 'MANTENIMIENTO' where id = $1", [ot.id]))
  await ir(adm, SALIDA)
  await anular(adm).click()
  await ventana(adm).waitFor()
  const ventanaMant = limpio(await ventana(adm).innerText())
  comprobar(!/acta correcta|registras la correcta|con la correcta/.test(ventanaMant) && ventanaMant.includes('no necesita otra acta'), 'en un mantenimiento, la ventana no manda registrar otra')
  await capturar(adm, `acta-${ancho}-11a-mantenimiento-ventana.png`)
  await ventana(adm).getByRole('button', { name: 'Cancelar' }).click()
  const deMantenimiento = await anularCon(adm, 'El mantenimiento no lleva esta acta')
  comprobar(deMantenimiento.texto === 'Acta anulada. La OT sigue «Entregada» y no necesita otra acta. Gerencia recibió el aviso.', `en un mantenimiento no pide otra: «${deMantenimiento.texto}»`)
  const [avisoMant] = await avisos('gerencia', `Acta ${DEMO.numero} anulada`)
  comprobar(avisoMant?.cuerpo?.includes('esta OT no necesita otra acta.'), `Gerencia lo lee igual: «${avisoMant?.cuerpo}»`)
  await capturar(adm, `acta-${ancho}-11-mantenimiento.png`, tarjeta(adm))
  await tarjeta(adm).getByText('Si el cliente pide el acta de conformidad', { exact: true }).click()
  await tarjeta(adm).getByText('Aviso a portería', { exact: true }).waitFor({ timeout: 5000 }).catch(() => {})
  const pasosMant = limpio(await tarjeta(adm).innerText())
  comprobar(pasosMant.includes('queda hecho al registrar la nueva.') && !/la correcta|acta correcta/.test(pasosMant), 'y sus pasos plegados hablan de la nueva, no de la correcta')
  await capturar(adm, `acta-${ancho}-11b-mantenimiento-pasos.png`, tarjeta(adm))

  // ----------------------------------------------------------- 5. facturada
  await comoEstaba()
  await porDebajo(() => base.query("update public.ordenes_trabajo set estado = 'FACTURADA' where id = $1", [ot.id]))
  await ir(adm, SALIDA)
  comprobar((await anular(adm).count()) === 0, 'facturada, el acta ya no se ofrece anular')
  await comoEstaba()

  await Promise.all([adm, ger, tes].map((p) => p.context().close()))
}

const falla = { error: null }
try {
  for (const ancho of ANCHOS) await vuelta(ancho)
} catch (e) {
  falla.error = e
  for (const [i, p] of navegador.contexts().flatMap((c) => c.pages()).entries()) {
    await p.screenshot({ path: `${CAPTURAS}/acta-falla-${i}.png` }).catch(() => {})
  }
} finally {
  await comoEstaba()
  await navegador.close()
  await base.end()
}
if (falla.error) {
  console.log(falla.error)
  fallas.push(`se detuvo: ${limpio(String(falla.error)).slice(0, 200)}`)
}
if (errores.length) {
  console.log('\nErrores del navegador:')
  for (const e of errores) console.log('  ', e)
  fallas.push(`${errores.length} errores en el navegador`)
}
console.log(fallas.length ? `\n${fallas.length} fallas:\n- ${fallas.join('\n- ')}` : '\nTodo bien.')
process.exit(fallas.length ? 1 : 0)
