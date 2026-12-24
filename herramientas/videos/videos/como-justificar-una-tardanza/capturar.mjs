/**
 * Las capturas de «Cómo justificar una tardanza», con la cuenta de prueba de Recursos Humanos
 * (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-justificar-una-tardanza/capturar.mjs horizontal
 *
 * Desde el PR 448, RR. HH. justifica una tardanza con su motivo: la marca queda con su hora y deja de contar
 * para el descuento. Va sobre un banco recién preparado. La demostración trae a CARLOS VARGAS LEÓN con tardanzas:
 * aquí se le dejan tres en el mes, las que hacen el descuento (`tresTardanzas`; en diciembre de 2026 ya vienen
 * así). Fuera de cámara, RR. HH. registra en «Permisos» el permiso INVENTADO del día de la última. En cámara, la
 * justifica con clic real. Lo que vale el descuento en soles sale borroso.
 *
 * El motivo no lo lee Portería (su propia tabla, migración 20270107110000): se comprueba al final con su cuenta.
 * La justificación no se deshace: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { comoPuesto } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const APELLIDOS = 'VARGAS LEÓN' // de la demostración: el que llega tarde
const PERSONA = `CARLOS ${APELLIDOS}`
const MOTIVO = 'Cita médica en EsSalud a primera hora: avisó que entraba más tarde'

const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const deCarlos = `trabajador_id = (select id from trabajadores where apellidos = '${APELLIDOS}') and tipo = 'INGRESO' and anulado_en is null`
/** El mes que se muestra: el de hoy o, si recién empieza, el anterior. */
const MES = (() => {
  const dias = (mes) => Number(enLaBaseDelBanco(`select count(*) from asistencias where ${deCarlos} and to_char(fecha, 'YYYY-MM') = '${mes}' and fecha < '${HOY}'`))
  const este = HOY.slice(0, 7)
  return dias(este) >= 6 ? este : enLaBaseDelBanco(`select to_char('${este}-01'::date - 1, 'YYYY-MM')`)
})()
const delMes = `${deCarlos} and to_char(fecha, 'YYYY-MM') = '${MES}'`
const tardanzas = () => enLaBaseDelBanco(`select id || ' ' || fecha from asistencias where ${delMes} and es_tardanza order by fecha`).split('\n').filter(Boolean).map((l) => l.split(' '))

/** Tres tardanzas en el mes, ni una más ni una menos: las marcas ya hechas no se corrigen, así que se ponen en la base del banco. */
function tresTardanzas() {
  const faltan = 3 - tardanzas().length
  if (faltan === 0) return
  const [tarde, hora, cuales] = faltan > 0 ? [30, '08:30', `not es_tardanza and fecha < '${HOY}' order by fecha desc`] : [0, '07:55', 'es_tardanza order by fecha']
  enLaBaseDelBanco(`begin; set local session_replication_role = replica;
    update asistencias set es_tardanza = ${faltan > 0}, tardanza_minutos = ${tarde}, hora = '${hora}', marcado_en = (fecha + time '${hora}') at time zone 'America/Lima'
     where id in (select id from asistencias where ${delMes} and ${cuales} limit ${Math.abs(faltan)}); commit;`)
}

if (Number(enLaBaseDelBanco(`select count(*) from asistencias where ${delMes} and tardanza_justificada_en is not null`))) {
  throw new Error(`${PERSONA} ya tiene una tardanza justificada: corre esta captura sobre un banco recién preparado.`)
}
tresTardanzas()
const [marca, dia] = tardanzas().at(-1)
const diaEscrito = dia.split('-').reverse().join('/')

// ------------------------------------------------------------ fuera de cámara: el permiso de ese día
{
  const { pagina, contexto, ir } = await entrar('rrhh', formato)
  await ir('/rrhh/permisos')
  await pagina.locator('[data-registrar-permiso]').click()
  const ventana = pagina.locator('[role="dialog"]')
  await ventana.waitFor()
  await ventana.locator('button[id^="permiso-persona"]').click()
  await pagina.getByRole('option', { name: new RegExp(PERSONA) }).click()
  await ventana.locator('[name="fecha"]').fill(dia)
  await ventana.locator('[name="horas"]').fill('1')
  await ventana.locator('[name="motivo"]').fill(MOTIVO)
  await ventana.getByRole('button', { name: 'Registrar', exact: true }).click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await contexto.close()
  console.log(`  fuera de cámara: RR. HH. registró el permiso de ${PERSONA} del ${diaEscrito}`)
}

// ------------------------------------------------------------ en cámara
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera)
const principal = pagina.locator('main')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Tardanzas: el aviso de que hay una con permiso y lo que lleva la persona.
await ir('/rrhh/tardanzas')
if (MES !== HOY.slice(0, 7)) await ir(`/rrhh/tardanzas?mes=${MES}`)
const entrada = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Tardanzas', exact: true })
const aviso = principal.locator('[data-por-justificar]')
await aviso.waitFor()
const resumen = principal.locator('tr[data-tardanzas]').filter({ hasText: APELLIDOS })
if (!/^\s*5\s*%/.test(await resumen.locator('td').last().innerText())) throw new Error('Con tres tardanzas tenía que salir el descuento del 5 %.')
// La fila entera no cabe en el acercamiento: el recuadro va de la persona a sus tardanzas.
const persona = cenido(resumen.locator('td').nth(0), { margenVertical: 4 })
const susTardanzas = cenido(resumen.locator('td').nth(2), { margenVertical: 4 })
await tomar('01-tardanzas', { entrada, aviso: cenido(aviso, { margenVertical: 4 }), persona, tardanzas: susTardanzas }, { arriba: principal.locator('h1') })

// 2. «Revisarla»: cada llegada tarde, primero la que tenía permiso ese día.
await aviso.getByRole('link', { name: /^Revisar/ }).click()
const tarjeta = principal.locator('[data-cada-tardanza]')
const llegada = principal.locator(`[data-llegada="${marca}"]`)
await llegada.waitFor()
await quieto()
const justificar = pagina.locator(`[data-justificar="${marca}"]`)
const aLaVista = { arriba: { evaluate: () => tarjeta.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90)) } }
await tomar('02-llegadas', { llegada: cenido(llegada.locator('> div').first(), { margenVertical: 2 }), permiso: cenido(llegada.locator('[data-permiso-del-dia]'), { margenVertical: 2 }), justificar }, aLaVista)

// 3. La ventana: confirma el permiso y trae el motivo escrito.
await justificar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const motivo = ventana.locator('textarea[name="motivo"]')
if (!(await motivo.inputValue()).includes(MOTIVO)) throw new Error('La ventana no trajo el motivo del permiso.')
await quieto()
const guardar = ventana.getByRole('button', { name: 'Justificar', exact: true })
await tomar('03-ventana', { confirma: cenido(ventana.locator('[data-confirma-el-permiso]'), { margenVertical: 4 }), etiqueta: ventana.locator('label[for="tardanza-motivo"]'), motivo, guardar, marca: cenido(ventana.getByText(/marcó a las/).first(), { margenVertical: 4 }) })
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })

// 4. Justificada: lo dice la tarjeta, y la marca queda aparte con su hora.
const dicho = tarjeta.locator('[role="status"]')
await dicho.waitFor({ timeout: 20000 })
await tarjeta.locator('[data-justificadas] summary').click()
await llegada.getByText('Justificada', { exact: true }).waitFor()
await quieto()
await tomar(
  '04-justificada',
  {
    dicho: cenido(dicho, { margenVertical: 4 }),
    llegada: cenido(llegada.locator('> div').first(), { margenVertical: 2 }),
    hora: cenido(llegada.getByText(/marcó a las/), { margenVertical: 1 }),
    motivo: cenido(llegada.getByText(/^Justificó/), { margenVertical: 1 }),
  },
  aLaVista,
)

// 5. Arriba, con dos ya no hay descuento.
const cuentaDeHoy = (await resumen.innerText()).replace(/\s+/g, ' ')
if (/%/.test(cuentaDeHoy) || !/Le falta 1 para el descuento/.test(cuentaDeHoy)) throw new Error(`Con dos tardanzas no tenía que haber descuento: «${cuentaDeHoy}»`)
await tomar('05-sin-descuento', { persona, tardanzas: susTardanzas, descuento: cenido(resumen.locator('td').last(), { margenVertical: 2 }) }, { arriba: principal.locator('h1') })

// 6. Portería lee la marca con su hora, y el motivo no le llega.
const loQueLee = comoPuesto('porteria', `select (select count(*) from asistencias where id = '${marca}' and tardanza_justificada_en is not null) || ' marca y ' || (select count(*) from tardanzas_justificadas) || ' motivos'`)
if (!loQueLee.endsWith('1 marca y 0 motivos')) throw new Error(`Portería tenía que leer la marca y no el motivo: ${loQueLee}`)

await cerrar()
console.log(`Capturas de ${formato} listas. La tardanza de ${PERSONA} del ${diaEscrito} quedó justificada.`)
