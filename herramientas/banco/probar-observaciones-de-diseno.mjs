/**
 * Clic real sobre las observaciones de Diseño (migración 20261106100000), con
 * la cuenta de cada puesto (nunca ADMIN), y la base mirada después de cada paso:
 *
 *   1. El colaborador de Diseño tiene en el menú su informe y los
 *      requerimientos; pide por la OT solo insumos del catálogo (desde la
 *      migración 20261209100000); anota una actividad del día (una sola fecha,
 *      sin planificar) y ya no registra avance de planos; en la OT no tiene
 *      dónde subir un plano.
 *   2. Diseño ve la lista de Planos con la OT y el cliente, en el orden en que
 *      entraron las OT; adjunta la ficha técnica del vehículo junto a la OT;
 *      sube un DXF comprimido; carga el par Habilitado y Ensamblaje de otro
 *      juego de planos, que no hereda el avance del área, y no agrega etapas sueltas.
 *   3. El supervisor de Maestranza descarga los DXF, consulta la OT (desde la
 *      migración 20261202100000) y le agrega una actividad al Habilitado; el de
 *      Producción y el de Acabados no ven los DXF (Producción, desde el
 *      2026-12-02); el de Acabados ya no agrega etapas sueltas donde
 *      Recursos Humanos le dio la suya, y donde no, la arma por confirmar.
 *   4. Gerencia consulta los DXF, sin subir ni abrir códigos.
 *
 * Va sobre la demostración recién preparada (`mw_demo`): toma la OT en proceso
 * que ya tiene DXF y el Habilitado en marcha, y le pone lo que le falta con la
 * sesión de su puesto: las medidas de la ficha técnica (Diseño) y dos
 * actividades del cronograma en Maestranza y dos en Producción (sus supervisores).
 * Variables: BANCO_CLAVE, BASE (http://localhost:3111), BANCO_BASE,
 * BANCO_CHROMIUM, CODIGO_A y CODIGO_C (los dos, por omisión, el de esa OT).
 */
import { mkdirSync, writeFileSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { AVISO_RQ, REGISTRAR_RQ } from './pedido-de-area.mjs'
import { abrir } from './red-quieta.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas/observaciones-diseno'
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
/** `sql` con la sesión de un puesto del banco, con su rol: nunca como dueño de las tablas. */
async function como(correo, sql, valores = []) {
  await base.query('begin')
  try {
    const u = await uno('select id::text from usuarios where correo = $1', [correo])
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
const limpio = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const sello = Date.now().toString().slice(-6)
const hoy = (await uno(`select (now() at time zone 'America/Lima')::date::text as d`)).d

// Los archivos de prueba: una foto JPG mínima y un .zip vacío (con su firma «PK»).
const FOTO = `${CAPTURAS}/ficha-${sello}.jpg`
writeFileSync(FOTO, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]))
const ZIP = `${CAPTURAS}/dxf-${sello}.zip`
writeFileSync(ZIP, Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]))

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })

async function entrar(puesto, ancho = 1280) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 900 } })
  const pagina = await contexto.newPage()
  const errores = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(m.text().slice(0, 300))
  })
  await abrir(pagina, `${BASE}/ingresar`)
  await pagina.fill('input[type="email"]', `${puesto}.local@metalwork.test`)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  return { pagina, contexto, errores }
}

const ir = (pagina, ruta) => abrir(pagina, `${BASE}${ruta}`)
const codigoEn = (ruta, codigo, vista) => `${ruta}?${new URLSearchParams({ codigo, ...(vista ? { vista } : {}) })}`
const estado = async (pagina) =>
  limpio(await pagina.locator('[role="status"], [role="alert"]').filter({ hasText: /\S/ }).first().innerText({ timeout: 20000 }).catch(() => ''))

// El código de la demostración: con OT en proceso, dos DXF o más y el Habilitado en marcha.
const deLaDemostracion = (await uno(
  `select u.codigo_interno codigo from ordenes_trabajo o join unidades u on u.id = o.unidad_id
    where o.estado = 'EN_PROCESO'
      and (select count(*) from codigo_dxf d where d.codigo_interno = u.codigo_interno and d.quitado_en is null) >= 2
      and exists (select 1 from codigo_etapas e where e.codigo_interno = u.codigo_interno and e.nombre = 'Habilitado'
                     and e.padre_id is null and e.quitada_en is null and e.inicio_real is not null and e.fin_real is null)
    order by o.numero limit 1`,
))?.codigo
const A = process.env.CODIGO_A ?? deLaDemostracion
const C = process.env.CODIGO_C ?? A
if (!A) throw new Error('El banco necesita una OT en proceso con DXF y su Habilitado en marcha: corre preparar.sh.')
const { id: otA, numero: numeroA } = await uno(
  `select o.id, o.numero from ordenes_trabajo o join unidades u on u.id = o.unidad_id where u.codigo_interno = $1 and o.estado <> 'ANULADA' order by o.creado_en limit 1`,
  [A],
)
const idDe = async (correo) => (await uno(`select id from usuarios where correo = $1`, [`${correo}.local@metalwork.test`])).id

// ------------------------------------------------ 0. Lo que la demostración no trae, con la sesión de su puesto
if (Number((await uno(`select count(*) n from ot_adjuntos where orden_id = $1 and tipo = 'FICHA_VEHICULO'`, [otA])).n) === 0) {
  // Como la pantalla: el archivo a su bucket y la fila después, las dos como Diseño.
  const diseno = await idDe('diseno')
  const ruta = `ot/${otA}/ficha-${crypto.randomUUID()}.pdf`
  await como('diseno.local@metalwork.test',
    `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('adjuntos-ot', $1, $2, '{"mimetype":"application/pdf","size":4096}')`, [ruta, diseno])
  await como('diseno.local@metalwork.test',
    `insert into ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes)
     values ($1, 'FICHA_VEHICULO', 'MEDIDAS', 'medidas-del-chasis.pdf', $2, 'application/pdf', 4096)`, [otA, ruta])
}
for (const [puesto, etapa, actividades] of [
  ['sup.mtz', 'Habilitado', ['Corte de planchas del piso', 'Doblez de los refuerzos']],
  ['sup.prd', 'Ensamblaje', ['Armado del piso', 'Armado de los laterales']],
]) {
  const e = await uno(`select id, coalesce(inicio_plan, (now() at time zone 'America/Lima')::date)::text dia from codigo_etapas
                        where codigo_interno = $1 and nombre = $2 and padre_id is null and quitada_en is null`, [A, etapa])
  const tiene = Number((await uno(`select count(*) n from codigo_etapas where padre_id = $1 and quitada_en is null`, [e.id])).n)
  for (const nombre of actividades.slice(tiene)) {
    await como(`${puesto}.local@metalwork.test`, 'select public.guardar_actividad_cronograma(null, $1, $2, $3::date, $3::date, null)', [e.id, nombre, e.dia])
  }
}

// ------------------------------------------------ 1. El colaborador de Diseño
{
  const { pagina, contexto, errores } = await entrar('colaborador')
  const menu = await pagina.locator('nav').first().innerText()
  // Desde la migración 20261207500000 (observaciones de los colaboradores, 2026-12-07) ya no mira el stock.
  comprobar(['Informe', 'Requerimientos'].every((t) => menu.includes(t)) && !menu.includes('Stock'), `el menú del colaborador trae informe y requerimientos, sin stock: ${limpio(menu).slice(0, 200)}`)

  // Pide material por OT (migración 20261207510000): elige la OT del código A y añade su
  // requerimiento. Desde la 20261209100000 van solo los insumos, y solo del catálogo de
  // Almacén: el área, la justificación y la fecha los completa Requerimientos al validarlo.
  const colaborador = await idDe('colaborador')
  const rqAntes = Number((await uno(`select count(*) n from requerimientos where creado_por = $1`, [colaborador])).n)
  await ir(pagina, `/requerimientos?ot=${otA}`)
  await pagina.getByRole('button', { name: 'Añadir requerimiento' }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.locator('[data-solo-insumos]').waitFor({ timeout: 15000 })
  const ventana = limpio(await v.innerText())
  comprobar(ventana.includes(`OT ${numeroA}`) && ventana.includes(A) && (await v.locator('#rq-area, #rq-justificacion, #rq-fecha').count()) === 0,
    `la ventana trae la OT ${numeroA} y su código, y pide solo los insumos`)
  comprobar((await v.getByRole('button', { name: 'Pedirlo como material nuevo' }).count()) === 0, 'sin «Pedirlo como material nuevo»: solo el catálogo de Almacén')
  const material = await uno(`select m.codigo from materiales m where m.activo and not m.unidad_pendiente and not m.de_oficina
                                 and not exists (select 1 from requerimiento_lineas i join requerimientos r on r.id = i.requerimiento_id
                                                  where i.material_id = m.id and r.codigo_interno = $1)
                               order by m.codigo limit 1`, [A])
  await v.locator('[id^="rq-mat-"]').first().click()
  await pagina.keyboard.type(material.codigo)
  await pagina.getByRole('option').filter({ hasText: material.codigo }).first().click()
  await v.locator('[id^="rq-cant-"]').first().fill('4')
  await v.getByRole('button', { name: REGISTRAR_RQ }).click()
  const avisoRq = await estado(pagina)
  comprobar(AVISO_RQ.test(avisoRq), `el colaborador emite su RQ: «${avisoRq}»`)
  await pagina.waitForTimeout(800)
  const rqDespues = Number((await uno(`select count(*) n from requerimientos where creado_por = $1`, [colaborador])).n)
  const suyo = await uno(`select r.codigo_interno, r.justificacion, r.estado from requerimientos r where r.creado_por = $1 order by r.creado_en desc limit 1`, [colaborador])
  comprobar(rqDespues === rqAntes + 1 && suyo.codigo_interno === A && suyo.estado === 'PEDIDO' && suyo.justificacion === `Material para la OT ${numeroA}`,
    `y queda en la base a su nombre, para ${A} (${rqAntes} → ${rqDespues}, ${JSON.stringify(suyo)})`)

  // No corrige ni anula ninguno, tampoco el suyo: la OT no trae esos botones.
  await ir(pagina, `/requerimientos?ot=${otA}`)
  comprobar((await pagina.getByRole('button', { name: /^(Anular|Corregir)(?! el sustento)/ }).count()) === 0,
    'en lo pedido para la OT no tiene Anular ni Corregir, ni en lo suyo')

  await ir(pagina, '/almacen/stock')
  comprobar(pagina.url().includes('sin-permiso'), 'el stock ya no es suyo: «Sin permiso» (migración 20261207500000)')

  // Anota una actividad del día.
  await ir(pagina, '/diseno/informe-semanal')
  const main = await pagina.locator('main').innerText()
  comprobar(main.includes('Actividades diarias') && !main.includes('Planificación de modelado'), 'la tabla se llama «Actividades diarias»')
  comprobar(!main.includes('Registrar una entrega de planos'), 'ya no registra el avance de planos')
  comprobar((await pagina.locator('#tarea-inicio, #tarea-fin').count()) === 0 && (await pagina.locator('#tarea-fecha').getAttribute('max')) === hoy,
    'una sola fecha, y no deja elegir un día que no llegó')
  const componente = `Soporte del guardafango ${sello}`
  await pagina.locator('#tarea-ot').selectOption({ index: 1 })
  await pagina.locator('#tarea-persona').selectOption({ index: 1 })
  await pagina.locator('#tarea-tipo').selectOption('MODELADO_3D')
  await pagina.locator('#tarea-componente').fill(componente)
  await pagina.getByRole('button', { name: 'Anotar actividad' }).click()
  const avisoTarea = await estado(pagina)
  comprobar(avisoTarea.includes('Actividad anotada'), `aviso: «${avisoTarea}»`)
  const tarea = await uno(`select fecha_inicio::text i, fecha_entrega::text e from diseno_tareas where componente = $1`, [componente])
  comprobar(tarea && tarea.i === hoy && tarea.e === hoy, `la actividad queda con el día de hoy como inicio y entrega (${JSON.stringify(tarea)})`)
  await pagina.screenshot({ path: `${CAPTURAS}/colaborador-informe.png`, fullPage: true })

  // En la OT, los planos se consultan: no hay dónde subir uno.
  await ir(pagina, `/ordenes/${otA}/planos`)
  const planosOt = await pagina.locator('main').innerText()
  comprobar(!pagina.url().includes('sin-permiso') && (await pagina.locator('main input[type="file"]').count()) === 0
    && !planosOt.includes('Adjunta el PDF en tu plano asignado'), 'en la OT el colaborador ve los planos y no tiene dónde subir uno')
  comprobar(errores.length === 0, `sin errores de consola como colaborador ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 2. Diseño
{
  const { pagina, contexto, errores } = await entrar('diseno')
  // La lista de Planos, con la OT y el cliente, en el orden en que entraron las OT.
  await ir(pagina, '/diseno/planos')
  const filas = await pagina.locator('[data-codigo]').evaluateAll((a) => a.map((x) => [x.getAttribute('data-codigo'), x.innerText]))
  const esperado = (await consulta(
    `select distinct on (upper(u.codigo_interno)) upper(u.codigo_interno) codigo, o.numero, o.fecha_registro::text fecha_registro
       from ordenes_trabajo o join unidades u on u.id = o.unidad_id
      where o.estado in ('APROBADA','PROGRAMADA','EN_PROCESO','PAUSADA','CONTROL_CALIDAD')
      order by upper(u.codigo_interno), o.fecha_registro, o.numero`,
  )).sort((x, y) => x.fecha_registro.localeCompare(y.fecha_registro) || x.numero.localeCompare(y.numero))
  const conOt = filas.filter(([, t]) => /OT \d/.test(t)).map(([c]) => c)
  comprobar(conOt.length > 0 && conOt.slice(0, esperado.length).join() === esperado.map((e) => e.codigo).join(),
    `las unidades con OT abierta van primero, en el orden de ingreso de la OT (${conOt.slice(0, 4).join(', ')})`)
  const filaA = filas.find(([c]) => c === A)?.[1] ?? ''
  const cliente = (await uno(`select c.razon_social from ordenes_trabajo o join clientes c on c.id = o.cliente_id where o.id = $1`, [otA])).razon_social
  comprobar(/OT \d/.test(filaA) && filaA.includes(cliente), `la fila dice la OT y el cliente: ${limpio(filaA).slice(0, 160)}`)
  await pagina.screenshot({ path: `${CAPTURAS}/diseno-planos.png`, fullPage: true })

  // La ficha técnica junto a la OT.
  await ir(pagina, codigoEn('/diseno/codigo', A))
  const fichasAntes = await pagina.locator('[data-ficha]').count()
  comprobar(fichasAntes >= 1, 'la OT ya trae la ficha técnica que se adjuntó')
  await pagina.getByRole('button', { name: 'Adjuntar ficha técnica' }).first().click()
  const vf = pagina.locator('[role="dialog"]')
  // La ficha va en dos partes (migración 20261203200000): esta foto, como vistas.
  await vf.locator('input[type="file"][name="VISTAS"]').setInputFiles(FOTO)
  await vf.getByRole('button', { name: 'Adjuntar' }).click()
  await vf.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await pagina.waitForTimeout(800)
  const fichas = await consulta(`select ruta_storage, parte from ot_adjuntos where orden_id = $1 and tipo = 'FICHA_VEHICULO' order by creado_en`, [otA])
  comprobar(fichas.at(-1)?.parte === 'VISTAS', `la foto queda anotada como vistas (${fichas.at(-1)?.parte})`)
  comprobar(fichas.length === fichasAntes + 1 && /\/ficha-[0-9a-f-]{36}\.jpg$/.test(fichas.at(-1).ruta_storage), `la foto de la ficha queda en la OT (${fichas.map((f) => f.ruta_storage.split('/').pop()).join(', ')})`)
  await ir(pagina, codigoEn('/diseno/codigo', A))
  comprobar((await pagina.locator('[data-ficha]').count()) === fichasAntes + 1, 'y se ve junto a la OT')
  await pagina.screenshot({ path: `${CAPTURAS}/diseno-ficha.png`, fullPage: true })

  // Los DXF comprimidos.
  await ir(pagina, codigoEn('/diseno/codigo', A, 'dxf'))
  const dxfAntes = await pagina.locator('[data-dxf]').count()
  comprobar(dxfAntes >= 2, 'el código trae sus comprimidos de DXF')
  const descripcion = `Refuerzos de la compuerta ${sello}`
  await pagina.locator('#dxf-descripcion').fill(descripcion)
  await pagina.locator('#dxf-archivos').setInputFiles(ZIP)
  await pagina.getByRole('button', { name: 'Cargar DXF', exact: true }).click()
  const avisoDxf = await estado(pagina)
  comprobar(avisoDxf.includes('DXF cargado'), `aviso: «${avisoDxf}»`)
  const dxf = await uno(`select ruta, tamano_bytes from codigo_dxf where descripcion = $1`, [descripcion])
  comprobar(dxf && /^[0-9a-f-]{36}\.zip$/.test(dxf.ruta), `el comprimido queda registrado (${dxf?.ruta})`)
  const avisoMtz = await uno(`select count(*) n from notificaciones n join usuarios u on u.id = n.usuario_id
                               where u.correo = 'sup.mtz.local@metalwork.test' and n.titulo = $1`, [`DXF nuevos: ${A}`])
  comprobar(Number(avisoMtz.n) >= 1, 'al supervisor de Maestranza le llega el aviso')
  await pagina.screenshot({ path: `${CAPTURAS}/diseno-dxf.png`, fullPage: true })

  // Las etapas las reparte Recursos Humanos (migración 20261201300000): Diseño
  // las consulta, sin botones para armarlas.
  await ir(pagina, codigoEn('/diseno/codigo', A, 'etapas'))
  comprobar((await pagina.locator('#etapa-area-nueva, #par-juego').count()) === 0
      && (await pagina.getByRole('button', { name: /Cargar Habilitado y Ensamblaje|Agregar una etapa/ }).count()) === 0,
    'Diseño ya no arma etapas: las consulta')
  comprobar((await pagina.locator('[data-subetapa]').count()) >= 4, 'las subetapas de Maestranza y Producción salen debajo de su etapa')
  // El par de otro juego de planos, con la sesión de Recursos Humanos.
  const juego = `Caja ${sello}`
  await como('rrhh.local@metalwork.test', 'select public.par_de_etapas_codigo($1, $2)', [A, juego])
  const par = await consulta(`select e.nombre, a.codigo area from codigo_etapas e join areas a on a.id = e.area_id
                               where e.codigo_interno = $1 and e.nombre like '%: ' || $2 and e.quitada_en is null order by e.orden`, [A, juego])
  comprobar(par.map((p) => `${p.nombre}/${p.area}`).join() === `Habilitado: ${juego}/MTZ,Ensamblaje: ${juego}/PRD`, `el par del juego «${juego}» (${par.map((p) => p.nombre).join(', ')})`)
  // El reporte diario es del área: el Habilitado del juego nuevo, sin empezar, no
  // hereda el avance que Maestranza reportó para el que ya empezó.
  const avances = Object.fromEntries((await consulta(
    `select nombre, avance_reportado::float a from codigo_interno_etapas_calculado($1) where nombre in ('Habilitado', $2)`,
    [A, `Habilitado: ${juego}`],
  )).map((r) => [r.nombre, r.a]))
  comprobar(avances['Habilitado'] > 0 && avances[`Habilitado: ${juego}`] === null,
    `el Habilitado nuevo no hereda el avance del área (${JSON.stringify(avances)})`)
  await ir(pagina, codigoEn('/diseno/codigo', A, 'etapas'))
  comprobar((await pagina.locator(`[data-etapa="Habilitado: ${juego}"]`).innerText()).includes('Todavía no empieza'),
    'y la pantalla dice que todavía no empieza, sin la barra del área')
  await pagina.screenshot({ path: `${CAPTURAS}/diseno-etapas.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola como Diseño ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 3. Los supervisores
{
  const { pagina, contexto, errores } = await entrar('sup.mtz')
  await ir(pagina, `/planos?q=${encodeURIComponent(A)}`)
  const tarjeta = pagina.locator(`[data-codigo="${A}"]`)
  const dxfA = Number((await uno(`select count(*) n from codigo_dxf where codigo_interno = $1 and quitado_en is null`, [A])).n)
  comprobar((await tarjeta.locator('[data-dxf]').count()) === dxfA, `Maestranza ve los ${dxfA} DXF del código`)
  const enlace = await tarjeta.locator('[data-dxf] a').first().getAttribute('href')
  // El enlace es una ruta del sistema (`/planos/dxf/…`), que lo baja con su sesión.
  const descarga = await pagina.request.get(new URL(enlace, BASE).href)
  comprobar(descarga.ok(), `y los descarga (${descarga.status()})`)
  // Desde las migraciones 20261202100000 y 20261202110000 la Supervisión de área
  // consulta la OT (`ordenes.ver`), solo para mirar: la tarjeta la nombra, sin importes.
  const enSuTarjeta = limpio(await tarjeta.innerText())
  comprobar(enSuTarjeta.includes(`OT ${numeroA}`) && !/S\/|US\$/.test(enSuTarjeta), `el supervisor ve la OT ${numeroA} de su código, sin importes`)

  // Una actividad del cronograma debajo del Habilitado de C (migración 20261204200000).
  await ir(pagina, `/planos?q=${encodeURIComponent(C)}`)
  const habilitado = pagina.locator(`[data-codigo="${C}"] [data-etapa="Habilitado"]`).first()
  await habilitado.getByRole('button', { name: 'Actividad' }).click()
  const v = pagina.locator('[role="dialog"]')
  const nombre = `Corte de la tolva ${sello}`
  await v.locator('input[name="nombre"]').fill(nombre)
  // Nace con sus dos fechas, dentro del plazo de su etapa: el día en que empieza la etapa, o hoy si no tiene.
  const empieza = (await v.locator('input[name="inicio_plan"]').inputValue()) || hoy
  await v.locator('input[name="inicio_plan"]').fill(empieza)
  await v.locator('input[name="fin_plan"]').fill(empieza)
  await v.getByRole('button', { name: 'Agregar actividad' }).click()
  await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
  await pagina.waitForTimeout(800)
  const sub = await uno(`select s.de_area, p.nombre padre from codigo_etapas s join codigo_etapas p on p.id = s.padre_id where s.nombre = $1`, [nombre])
  comprobar(sub?.padre === 'Habilitado' && sub.de_area, `la subetapa queda debajo del Habilitado, como del área (${JSON.stringify(sub)})`)
  await ir(pagina, `/planos?q=${encodeURIComponent(C)}`)
  comprobar((await pagina.locator(`[data-codigo="${C}"] [data-subetapa][data-etapa="${nombre}"]`).count()) === 1, 'y se ve debajo de su etapa')
  await pagina.screenshot({ path: `${CAPTURAS}/sup-mtz.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola como Maestranza ${errores.join(' | ')}`)
  await contexto.close()
}
{
  const { pagina, contexto } = await entrar('sup.prd')
  await ir(pagina, `/planos?q=${encodeURIComponent(A)}`)
  const dxfA = Number((await uno(`select count(*) n from codigo_dxf where codigo_interno = $1 and quitado_en is null`, [A])).n)
  comprobar(dxfA > 0 && (await pagina.locator('[data-dxf]').count()) === 0, `Producción no ve ninguno de los ${dxfA} DXF del código`)
  const aviso = await uno(`select count(*) n from notificaciones n join usuarios u on u.id = n.usuario_id
                           where u.correo = 'sup.prd.local@metalwork.test' and n.titulo = $1`, [`DXF nuevos: ${A}`])
  comprobar(Number(aviso.n) === 0, 'y no le llegó el aviso')
  await contexto.close()
}
{
  const { pagina, contexto, errores } = await entrar('sup.acb')
  await ir(pagina, `/planos?q=${encodeURIComponent(A)}`)
  comprobar((await pagina.locator('[data-dxf]').count()) === 0, 'Acabados no ve los DXF')
  await ir(pagina, '/planos')
  // Desde la migración 20261201300000 las etapas las reparte Recursos Humanos y el
  // supervisor parte la suya en actividades: no hay cómo sumarle otra suelta.
  comprobar((await pagina.locator('summary', { hasText: 'Agregar una etapa de' }).count()) === 0,
    'Acabados ya no agrega etapas sueltas: las reparte Recursos Humanos')
  const armar = (codigo, nombre, dia) => como('sup.acb.local@metalwork.test',
    `select public.guardar_etapa_de_area(null, $1, null, (select id from areas where codigo = 'ACB'), $2, $3::date, $3::date) id`,
    [codigo, nombre, dia]).then(([f]) => ({ id: f.id, error: '' }), (e) => ({ id: null, error: e.message }))
  const arenado = `Arenado de la tolva ${sello}`
  const suya = await uno(`select e.codigo_interno codigo, e.nombre from codigo_etapas e join areas a on a.id = e.area_id
                           where a.codigo = 'ACB' and e.padre_id is null and e.quitada_en is null and e.fin_real is null and not e.de_area
                             and e.codigo_interno <> $1 order by e.codigo_interno limit 1`, [C])
  const rechazo = await armar(suya?.codigo, arenado, hoy)
  comprobar(rechazo.id === null && rechazo.error.includes(`ya tiene la etapa «${suya?.nombre}» que le dio Recursos Humanos`),
    `y donde ya le dieron la suya, la base tampoco lo deja («${rechazo.error}»)`)
  // Donde Recursos Humanos todavía no le da etapa, desde la 20261228100000 (regla 9 de
  // «Entre áreas») la arma el supervisor con su plazo, y queda por confirmar.
  const sinPlazo = await armar(C, arenado, null)
  comprobar(sinPlazo.id === null && /Pon el día en que empieza/.test(sinPlazo.error), `en ${C}, sin etapa de Acabados, no la arma sin su plazo («${sinPlazo.error}»)`)
  const armada = await armar(C, arenado, hoy)
  const quedo = armada.id && (await uno(
    `select e.por_confirmar, e.de_area, (select count(*)::int from pendientes_entre_areas p where p.regla_codigo = 'ETAPA_DEL_AREA_ARMADA_POR_RRHH'
        and p.documento_id = e.id and p.estado = 'ABIERTO') pendientes from codigo_etapas e where e.id = $1`, [armada.id]))
  comprobar(quedo?.por_confirmar && quedo.de_area && quedo.pendientes === 1,
    `con su plazo sí: queda por confirmar y a Recursos Humanos le queda el pendiente (${armada.error || JSON.stringify(quedo)})`)
  if (armada.id) await como('sup.acb.local@metalwork.test', 'select public.quitar_etapa_codigo($1)', [armada.id])
  await pagina.screenshot({ path: `${CAPTURAS}/sup-acb.png`, fullPage: true })
  comprobar(errores.length === 0, `sin errores de consola como Acabados ${errores.join(' | ')}`)
  await contexto.close()
}

// ------------------------------------------------ 4. Gerencia
{
  const { pagina, contexto } = await entrar('gerencia')
  await ir(pagina, '/diseno/dxf')
  // Los consulta desde la 20261126310000 (`diseno.ver_dxf`), sin subir ni abrir códigos.
  comprobar(!pagina.url().includes('sin-permiso'), 'Gerencia consulta los DXF')
  comprobar(!/Cargar DXF|Abrir un código/.test(await pagina.locator('main').innerText()), 'sin subir ni abrir códigos')
  await contexto.close()
}

await navegador.close()
await base.end()
console.log(fallas.length === 0 ? '\nTodo pasa.' : `\n${fallas.length} fallan.`)
process.exit(fallas.length === 0 ? 0 : 1)
