/**
 * Las capturas de «Cómo registrar el sueldo de una persona de la oficina», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-el-sueldo-de-una-persona-de-la-oficina/capturar.mjs horizontal
 *
 * Desde el PR 461, lo que RR. HH. registra en «Pagos de la oficina» le llega a Tesorería para depositarlo.
 * Va sobre un banco recién preparado: la demostración trae pagado el mes pasado de MILAGROS SALAZAR RÍOS;
 * aquí se le registra la primera quincena de este mes (sueldo y aportes INVENTADOS). Del 1 al 15 del mes, la
 * quincena todavía no terminó y la pantalla no pregunta si ya se depositó: correrlo del 16 en adelante.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const APELLIDOS = 'SALAZAR RÍOS' // de la demostración
const SUELDO = 1150 // inventado: la mitad de su mes
const APORTES = 103.5 // inventado
const TOTAL = SUELDO + APORTES
const DEPOSITADO = 2001 // de la demostración: su mes pasado, menos la ONP

const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const MES = HOY.slice(0, 7)
if (Number(HOY.slice(8)) < 16) throw new Error('La quincena todavía no terminó: correr esta captura del 16 en adelante.')
const persona = enLaBaseDelBanco(`select id from trabajadores where apellidos = '${APELLIDOS}'`)
if (enLaBaseDelBanco(`select count(*) from oficina_pagos where trabajador_id = '${persona}' and anulado_en is null and desde >= '${MES}-01'`) !== '0') {
  throw new Error(`${APELLIDOS} ya tiene un pago de este mes: rehacer el banco antes de capturar.`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [SUELDO, APORTES, TOTAL, DEPOSITADO].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [SUELDO, APORTES, TOTAL, DEPOSITADO] })
const titulo = pagina.locator('main h1')
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Pagos de la oficina.
await ir('/rrhh/pagos-oficina')
const registrar = pagina.locator('main').getByRole('button', { name: 'Registrar pago' })
await registrar.waitFor()
await quieta()
await tomar('01-entrada', { entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Pagos de la oficina/ }), registrar }, { arriba: titulo })

// 2. A quién y qué días.
await registrar.click()
const v = pagina.locator('[role="dialog"]:not([data-nextjs-dialog])')
await v.waitFor()
const campo = (nombre) => v.locator(`[name="${nombre}"]`)
const conRotulo = (lugar) => lugar.locator('xpath=ancestor::*[.//label][1]')
await campo('trabajador_id').selectOption(persona)
await quieta()
await tomar('02-persona', { persona: conRotulo(campo('trabajador_id')) })
const frecuencia = v.getByLabel('Cada cuánto se le paga')
await frecuencia.selectOption('QUINCENA')
await campo('desde').fill(`${MES}-01`)
await quieta()
await tomar('03-dias', { dias: campo('desde').locator('xpath=ancestor::div[contains(@class,"grid")][1]') })

// 3. Su sueldo y los aportes.
await campo('monto').fill(SUELDO.toFixed(2))
await campo('aportes').fill(APORTES.toFixed(2))
await campo('aportes').scrollIntoViewIfNeeded()
await quieta()
await tomar('04-sueldo', { sueldo: conRotulo(campo('monto')), aportes: conRotulo(campo('aportes')) })

// 4. Esos días ya pasaron: falta depositarlo.
await campo('deposito').selectOption('falta')
const guardar = v.getByRole('button', { name: 'Registrar', exact: true })
await guardar.scrollIntoViewIfNeeded()
await quieta()
await tomar('05-deposito', { deposito: conRotulo(campo('deposito')), guardar })
await guardar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })

// 5. Queda por pagar en Tesorería, y todavía se puede anular.
const fila = pagina.locator('main tr[data-fila-de]').filter({ hasText: APELLIDOS }).filter({ has: pagina.locator('[data-deposito="por-pagar"]') })
await fila.waitFor({ timeout: 30000 })
await quieta()
await tomar('06-por-pagar', { fila, porPagar: cenido(fila.locator('[data-deposito]')), anular: fila.getByRole('button', { name: /Anular/ }) }, { arriba: fila })

// 6. El del mes pasado ya lo pagó Tesorería: el día y lo que se depositó.
await pagina.getByRole('link', { name: 'Mes anterior' }).click()
await pagina.waitForURL((u) => u.searchParams.has('mes'), { timeout: 30000 })
const pagada = pagina.locator('main tr[data-fila-de]').filter({ hasText: APELLIDOS }).filter({ has: pagina.locator('[data-deposito="pagado"]') })
await pagada.waitFor({ timeout: 30000 })
await quieta()
await tomar('07-pagado', { fila: pagada, deposito: cenido(pagada.locator('[data-deposito]')) }, { arriba: pagada })

await cerrar()
console.log(`Capturas de ${formato} listas. El sueldo de ${APELLIDOS} espera en Tesorería.`)
