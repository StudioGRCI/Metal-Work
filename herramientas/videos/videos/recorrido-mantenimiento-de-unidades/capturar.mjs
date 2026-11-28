/**
 * Las capturas del recorrido completo de Mantenimiento de unidades: las OT de
 * mantenimiento de los clientes, igual que su manual. Con la cuenta de prueba
 * (`mantenimiento.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-mantenimiento-de-unidades/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 * Fuera de cámara, como dueño de la base del banco (es lo que en la empresa
 * hacen Administración, Gerencia y Requerimientos): dos OT de mantenimiento
 * aprobadas de la unidad H5R-903, una con el vehículo ya en la planta y otra
 * que lo espera. En cámara: la lista, su RQ con el N.º de la OT, el reporte
 * del día con la gente de Mantenimiento de la demostración, y el RQ para el
 * área (gasto operativo).
 */
import { conectar } from '../../scripts/banco.mjs'
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const OT = { enPlanta: '0006-2026', espera: '0007-2026' }
const CODIGO = `OT ${OT.enPlanta}`
const PERSONA = 'WILMER'
const JUSTIFICACION_OT = 'Pernos para fijar las bocinas del eje posterior.'
const JUSTIFICACION_AREA = 'Brocas para el taladro de banco: las de la caja se gastaron.'
const INSUMO = 'BROCA 1/4'
const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10)

const b = await conectar()
const [{ n: ya }] = await b.consulta('select count(*)::int as n from public.ordenes_trabajo where numero = any($1)', [Object.values(OT)])
if (ya > 0) throw new Error('Las OT de este video ya están en el banco: rehaz el banco con preparar.sh.')
const [u] = await b.consulta(
  `select u.id::text, u.placa, u.cliente_id::text as cliente, c.razon_social, (select o.sede_id::text from public.ordenes_trabajo o limit 1) as sede
     from public.unidades u join public.clientes c on c.id = u.cliente_id where u.placa = 'H5R-903'`,
)
const sembrar = (numero, descripcion, dias, prioridad) =>
  b.consulta(
    `insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_entrega_comprometida)
     values ($1, $2, $3, $4, 'MANTENIMIENTO', $5, $6, 'APROBADA', $7::date + $8::int) returning id::text`,
    [numero, u.cliente, u.id, u.sede, prioridad, descripcion, hoy, dias],
  )
const [enPlanta] = await sembrar(OT.enPlanta, 'CAMBIO DE BOCINAS DEL EJE POSTERIOR Y ENGRASE GENERAL.', 6, 'NORMAL')
await sembrar(OT.espera, 'CAMBIO DE ZAPATAS DE FRENO Y REGULACIÓN.', 9, 'NORMAL')
await b.consulta(
  `insert into public.registro_vehiculos (unidad, empresa, motivo, ingreso_en, ingreso_por, placa, orden_id, unidad_id)
   values ('Unidad ' || $1, $2, 'MANTENIMIENTO', now() - interval '1 day', $3, $4, $5, $6)`,
  [u.placa, u.razon_social, await b.idDe('requerimientos'), u.placa.replace('-', ''), enPlanta.id, u.id],
)

const { pagina, ir: irQuieta, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'mantenimiento' })
// Con un RQ de la OT, la lista de Requerimientos deja abierta la precarga de su enlace y nunca queda en «networkidle».
const ir = (ruta) =>
  ruta.startsWith('/requerimientos')
    ? pagina.goto(`${new URL(pagina.url()).origin}${ruta}`, { waitUntil: 'load' }).then(() => pagina.waitForTimeout(1500))
    : irQuieta(ruta)
const nav = pagina.locator('nav[aria-label="Menú principal"]')
const tarjeta = (numero) => pagina.locator(`[data-ot-de-mantenimiento="${numero}"]`)

// Lo que tienes.
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })

// Tarea 1: tus OT de mantenimiento.
await ir('/mantenimiento')
await tarjeta(OT.enPlanta).waitFor()
await tomar('02-lista', { menu: nav.getByRole('link', { name: /^OT de mantenimiento/ }), espera: tarjeta(OT.espera) }, { arriba: pagina.locator('main h1') })
await tomar('03-en-planta', { tarjeta: tarjeta(OT.enPlanta), vehiculo: tarjeta(OT.enPlanta).locator('[data-vehiculo]') })

// Tarea 2: el RQ de la OT.
const nuevoRq = tarjeta(OT.enPlanta).getByRole('button', { name: `Nuevo RQ para ${CODIGO}` })
await tomar('04-nuevo-rq', { nuevoRq })
await nuevoRq.click()
let v = pagina.locator('[role="dialog"]')
await v.locator('#rq-para').waitFor({ timeout: 10000 })
await v.locator('#rq-justificacion').fill(JUSTIFICACION_OT)
await v.locator('[id^="rq-mat-"]').first().click()
await pagina.keyboard.type('PERNO HEXAGONAL GRADO-8 1/2', { delay: 15 })
await pagina.locator('[role="listbox"] [role="option"]').first().click()
await v.locator('[id^="rq-cant-"]').first().fill('2')
await v.locator('[id^="rq-cant-"]').first().blur()
await tomar('05-rq-para', { para: v.locator('#rq-para'), justificacion: v.locator('#rq-justificacion') })
await tomar('06-rq-insumo', { insumo: v.locator('[id^="rq-mat-"]').first(), enviar: v.getByRole('button', { name: 'Registrar y mandar a Almacén' }) })
await v.getByRole('button', { name: 'Registrar y mandar a Almacén' }).click()
await v.waitFor({ state: 'detached', timeout: 20000 })
const verdeRq = tarjeta(OT.enPlanta).locator('p[role="status"]', { hasText: /RQ-/ })
await verdeRq.waitFor({ timeout: 20000 })
await tomar('07-rq-en-la-ot', { verde: cenido(verdeRq) })

// Tarea 3: el reporte del día.
await ir('/mantenimiento')
const reportar = tarjeta(OT.enPlanta).getByRole('link', { name: /Reportar el día/ })
await tomar('08-reportar', { reportar })
await reportar.click()
await pagina.waitForURL('**/reportes-diarios/nuevo?codigo=*')
await pagina.locator('#rd-codigo').waitFor({ timeout: 20000 })
await pagina.waitForLoadState('networkidle')
await pagina.fill('#rd-asunto', 'Cambio de bocinas del eje posterior')
await pagina.fill('#rd-descripcion', 'Se cambiaron las bocinas del eje posterior; mañana se engrasa.')
await tomar('09-reporte', { codigo: pagina.locator('#rd-codigo'), asunto: pagina.locator('#rd-asunto'), descripcion: pagina.locator('#rd-descripcion') })
const trabajo = pagina.locator('fieldset[data-trabajo="1"]')
if ((await pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' }).count()) > 0) {
  await pagina.getByRole('combobox', { name: 'Trabajo 1: sobre qué' }).click()
  await pagina.locator('input[type="search"]:focus').fill('Tarea nueva')
  await pagina.getByRole('option', { name: /Tarea nueva/ }).first().click()
}
await trabajo.locator('textarea').fill('Cambio de bocinas del eje posterior')
await trabajo.locator('input[type="number"]').first().fill('50')
await pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' }).click()
await pagina.locator('input[type="search"]:focus').fill(PERSONA)
await pagina.getByRole('option', { name: new RegExp(PERSONA) }).first().click()
await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).fill('6')
await pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }).blur()
await tomar('10-trabajo', { tarea: trabajo.locator('textarea'), avance: trabajo.locator('input[type="number"]').first() }, { arriba: trabajo })
await tomar('11-personal', {
  persona: pagina.getByRole('combobox', { name: 'Personal del trabajo 1: persona 1' }),
  horas: pagina.getByRole('spinbutton', { name: 'Personal del trabajo 1: horas de la persona 1' }),
})
const subir = pagina.getByRole('button', { name: 'Subir reporte' })
await subir.scrollIntoViewIfNeeded()
await tomar('12-subir', { subir })
await subir.click()
await pagina.waitForURL((x) => !x.pathname.endsWith('/nuevo'), { timeout: 30000 })
await ir('/mantenimiento')
await tomar('13-ultimo-reporte', { ultimo: tarjeta(OT.enPlanta).locator('[data-ultimo-reporte]') })

// Tarea 4: lo que el área necesita para trabajar (gasto operativo).
await ir('/requerimientos')
const nuevo = pagina.getByRole('button', { name: 'Nuevo requerimiento', exact: true })
await nuevo.click()
v = pagina.locator('[role="dialog"]')
await v.waitFor()
const paraElArea = v.locator('label', { hasText: /gasto operativo\)/ }).first()
await paraElArea.click()
await v.locator('#rq-justificacion').fill(JUSTIFICACION_AREA)
await v.locator('[id^="rq-mat-"]').first().click()
await pagina.keyboard.type(INSUMO, { delay: 15 })
await pagina.locator('[role="listbox"] [role="option"]', { hasText: INSUMO }).first().click()
await v.locator('[id^="rq-cant-"]').first().fill('4')
await v.locator('[id^="rq-cant-"]').first().blur()
await tomar('14-para-el-area', { area: paraElArea, justificacion: v.locator('#rq-justificacion') })
await v.getByRole('button', { name: 'Registrar y mandar a Almacén' }).click()
const verde = pagina.locator('p[role="status"]', { hasText: /RQ-/ }).first()
await verde.waitFor({ timeout: 30000 })
await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
const numero = (await verde.innerText()).match(/RQ-[\w-]+/)[0]
await ir('/requerimientos')
const tarjetaRq = pagina.locator(`[data-rq="${numero}"]`)
await tomar('15-gasto-operativo', { insignia: tarjetaRq.locator('[data-gasto-operativo]'), gasto: nav.getByRole('link', { name: /^Gasto operativo/ }) }, { arriba: tarjetaRq })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. OT de prueba ${OT.enPlanta} y ${OT.espera}; RQ del área ${numero}.`)
