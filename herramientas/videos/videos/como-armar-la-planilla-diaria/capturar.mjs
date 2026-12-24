/**
 * Las capturas de «Cómo armar la planilla diaria», con la cuenta de prueba de Recursos Humanos
 * (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-armar-la-planilla-diaria/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Fuera de cámara, el supervisor de Producción sube el reporte del
 * último sábado de dos personas del taller; RR. HH. marca a una de ellas como que cobra con recibo por
 * honorarios (con un RUC de prueba que no sale en el video), y Gerencia de Producción y RR. HH. dan su
 * visto a los reportes por validar: con los dos vistos, sus horas pasan a la planilla. Así se ven las
 * dos cosas que trajo el PR 448: a Wilmer, que no tenía otras horas, le entra solo el domingo de esa
 * semana, que nadie reportó, y Raúl sale en el aviso de quien no entra. En cámara,
 * RR. HH. revisa lo que hay por enviar, decide pagar las dos horas extras que esperaban en «Horas
 * extras» y manda la planilla a Tesorería, que sale con su número. El total que se envía, lo de la
 * persona con horas extras (antes y después de sumarlas) y el valor de esas horas son de la
 * demostración: cambian con el día en que se preparó el banco, así que se leen de la pantalla antes de
 * empezar, y se declaran (`montosInventados`); los demás importes salen borrosos. Va antes de
 * «como-registrar-un-permiso-y-revisar-las-tardanzas» si comparten banco: el permiso justificado de esa
 * persona entra a la planilla y cambia sus importes. También antes de los del recibo por honorarios del
 * personal: marcan a la primera persona con cuenta que no esté en una planilla, que en un banco recién
 * preparado es Wilmer, y desde ahí ya no entra. Deja una planilla enviada: rehacer el banco antes de
 * otra corrida.
 */
import { randomUUID } from 'node:crypto'

import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { marcarRxh, rucDePrueba } from '../../scripts/honorarios-de-prueba.mjs'
import { comoPuesto } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const CON_EXTRAS = 'LUIS TORRES CHÁVEZ' // de la demostración: 2 h extras por decidir
const CON_DOMINGO = 'WILMER CHOQUE APAZA' // fue el sábado: su domingo entra solo
const CON_RECIBO = 'RAÚL MENDOZA SALAS' // cobra con recibo por honorarios: no entra

const idDe = (nombre) => {
  const id = enLaBaseDelBanco(`select id from public.trabajadores where nombres || ' ' || apellidos = '${nombre}' and activo`)
  if (!id) throw new Error(`El banco no tiene a ${nombre}: va sobre un banco recién preparado.`)
  return id
}

// Fuera de cámara: el reporte del último sábado, que se puede subir hasta siete días después.
const domingo = enLaBaseDelBanco("select (hoy - extract(isodow from hoy)::int % 7)::text from (select (now() at time zone 'America/Lima')::date as hoy) h")
const dia = enLaBaseDelBanco(`select max(d)::date from generate_series('${domingo}'::date - 6, '${domingo}'::date - 1, interval '1 day') d where public.es_laborable(d::date)`)
const trabajo = JSON.stringify([
  { descripcion: 'Orden del taller y revisión del tablero eléctrico', avance: 100, personal: [CON_DOMINGO, CON_RECIBO].map((n) => ({ trabajador_id: idDe(n), horas: 8 })) },
])
comoPuesto(
  'sup.prd',
  `select public.registrar_reporte_diario('${randomUUID()}'::uuid, '${dia}'::date, 'PLANTA', 'Orden del taller', 'Orden del taller y revisión del tablero eléctrico.', '${trabajo}'::jsonb, null, null)`,
)

// Fuera de cámara: los dos vistos de cada reporte que espera.
async function darVistos(cuenta) {
  const { pagina, contexto, ir } = await entrar(cuenta, formato)
  await ir('/reportes-diarios')
  const reportes = await pagina
    .locator('a[href^="/reportes-diarios/"]')
    .evaluateAll((enlaces) => [...new Set(enlaces.map((a) => a.getAttribute('href')).filter((h) => /\/[0-9a-f-]{36}$/.test(h)))])
  let dados = 0
  for (const reporte of reportes) {
    await ir(reporte)
    const visto = pagina.getByRole('button', { name: 'Dar visto bueno' })
    if (!(await visto.count())) continue
    await visto.click()
    await pagina.getByText(/Visto bueno registrado|Validado por las dos áreas/).first().waitFor({ timeout: 30000 })
    dados += 1
  }
  await contexto.close()
  return dados
}
const deGerencia = await darVistos('gerencia.produccion')
const deRrhh = await darVistos('rrhh')
console.log(`  fuera de cámara: ${deGerencia} visto(s) de Gerencia y ${deRrhh} de RR. HH.`)

// Fuera de cámara, RR. HH. marca a quien cobra con recibo y se leen los importes de la demostración.
const importe = (texto) => Number(texto.match(/S\/\s?([\d,]+\.\d{2})/)[1].replace(/,/g, ''))
const redondo = (n) => Math.round(n * 100) / 100
const deAntes = await entrar('rrhh', formato)
await marcarRxh(deAntes, idDe(CON_RECIBO), { ruc: rucDePrueba('77000048'), monto: 2600 })
await deAntes.ir('/planilla-diaria')
const tarjeta = deAntes.pagina.locator('[data-por-enviar]')
await tarjeta.locator('tbody tr').first().waitFor()
const TOTAL_ANTES = importe(await tarjeta.getByText(/personas · S\//).first().innerText())
const ORDINARIAS = importe(await tarjeta.locator('tbody tr').filter({ hasText: CON_EXTRAS }).first().locator('td').last().innerText())
await deAntes.ir('/rrhh/horas-extras')
const EXTRAS = importe(await deAntes.pagina.locator(`main tr[data-extras="${CON_EXTRAS}"]`).first().getByText(/Pagarlas: S\//).innerText())
await deAntes.contexto.close()
const DE_LA_PERSONA = redondo(ORDINARIAS + EXTRAS)
const TOTAL = redondo(TOTAL_ANTES + EXTRAS)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [TOTAL, DE_LA_PERSONA, EXTRAS, ORDINARIAS].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [TOTAL, DE_LA_PERSONA, EXTRAS, ORDINARIAS] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const porEnviar = pagina.locator('[data-por-enviar]')

// 1. Lo validado ya está en la planilla, por persona.
await ir('/planilla-diaria')
await porEnviar.locator('tbody tr').first().waitFor()
if (!(await porEnviar.locator('[data-enviar-planilla]').count())) {
  console.error('No hay nada por enviar: esta captura va sobre un banco recién preparado.')
  process.exit(1)
}
const filaDe = (nombre) => porEnviar.locator('tbody tr').filter({ hasText: nombre }).first()
await tomar(
  '01-entrada',
  { entrada: menu.getByRole('link', { name: /Planilla diaria/ }), tabla: porEnviar.locator('table'), conRecibo: cenido(porEnviar.locator('[data-fuera-por-recibo]')) },
  { arriba: pagina.locator('main h1') },
)
await tomar('02-persona', { fila: filaDe(CON_EXTRAS), dias: cenido(filaDe(CON_EXTRAS).locator('td').nth(1)) }, { arriba: pagina.locator('main h1') })
// El domingo que nadie reportó, con sus 8 horas.
await filaDe(CON_DOMINGO).getByText(/8 h por domingo/).waitFor()
await tomar('03-domingo', { dias: cenido(filaDe(CON_DOMINGO).locator('td').nth(1)) }, { arriba: pagina.locator('main h1') })

// 2. El aviso: hay horas extras por decidir.
const aviso = porEnviar.getByText(/horas extras por decidir/).first()
const enlace = porEnviar.getByRole('link', { name: 'Horas extras' })
await tomar('04-aviso', { aviso: cenido(aviso), enlace }, { arriba: pagina.locator('main h1') })

// 3. En «Horas extras»: pagarlas o reservarlas.
await enlace.click()
await pagina.waitForURL(/\/rrhh\/horas-extras/)
const extras = pagina.locator(`main tr[data-extras="${CON_EXTRAS}"]`).first()
await extras.waitFor()
const pagar = extras.getByRole('button', { name: 'Pagar', exact: true })
await tomar('05-extras', { fila: extras, pagar, reservar: extras.getByRole('button', { name: 'Reservar', exact: true }) }, { arriba: pagina.locator('main h1') })
await pagar.click()
const decidido = pagina.locator('main li').filter({ hasText: /espera la próxima planilla/ }).first()
await decidido.waitFor({ timeout: 20000 })
await tomar('06-decidido', { decidido }, { arriba: decidido })

// 4. De vuelta: las extras ya están en la planilla, y se envía.
await ir('/planilla-diaria')
await filaDe(CON_EXTRAS).getByText(/extras/).first().waitFor()
const enviar = porEnviar.locator('[data-enviar-planilla]')
await tomar('07-lista', { fila: filaDe(CON_EXTRAS), enviar }, { arriba: pagina.locator('main h1') })
await enviar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const confirmar = ventana.getByRole('button', { name: 'Enviar', exact: true })
await tomar('08-confirmar', { ventana, confirmar })

// 5. Enviada: sale con su número y le toca a Tesorería.
await confirmar.click()
await pagina.waitForURL(/planilla-diaria\/[0-9a-f-]{36}/, { timeout: 30000 })
const numero = pagina.locator('main h1')
await numero.waitFor()
await pagina.evaluate(() => window.scrollTo(0, 0))
await tomar('09-enviada', { numero: cenido(numero, { margenVertical: 0 }), estado: cenido(pagina.locator('main').getByText('Por pagar', { exact: true }).first()) })
const persona = pagina.locator(`main li[data-persona="${CON_EXTRAS}"]`)
await tomar('10-persona', { persona }, { arriba: persona })
const enviada = (await numero.innerText()).trim()

await cerrar()
console.log(`Capturas de ${formato} listas. Planilla enviada: ${enviada}.`)
