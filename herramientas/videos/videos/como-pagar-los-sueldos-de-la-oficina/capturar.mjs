/**
 * Las capturas de «Cómo pagar los sueldos de la oficina», con la cuenta de prueba de Tesorería
 * (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-los-sueldos-de-la-oficina/capturar.mjs horizontal
 *
 * Desde el PR 461, el sueldo que RR. HH. registra en «Pagos de la oficina» le llega a Tesorería, que lo
 * deposita y lo registra: su egreso sale solo en Caja diaria. Va sobre un banco recién preparado: la
 * demostración deja uno por pagar, el de RENZO CÁRDENAS LUNA. El sueldo y lo depositado (menos el 13 % de
 * ONP) son de la demostración y se declaran; la cuenta de banco y los demás importes salen borrosos.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const APELLIDOS = 'CÁRDENAS LUNA' // de la demostración
const SUELDO = 2300
const DEPOSITADO = 2001 // el sueldo menos el 13 % de ONP
const CUENTA = 'BCP soles · soles'

const id = enLaBaseDelBanco(
  `select p.id from oficina_pagos p join trabajadores t on t.id = p.trabajador_id
    where t.apellidos = '${APELLIDOS}' and p.anulado_en is null and p.monto = ${SUELDO}
      and not exists (select 1 from oficina_pagos_tesoreria d where d.pago_id = p.id and d.anulado_en is null)`,
)
if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`El sueldo de ${APELLIDOS} no está por pagar: rehacer el banco antes de capturar.`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [{ moneda: 'PEN', valor: SUELDO }, { moneda: 'PEN', valor: DEPOSITADO }],
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [SUELDO, DEPOSITADO] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const titulo = pagina.locator('main h1')
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Los sueldos que registró RR. HH.
await ir('/tesoreria/sueldos-oficina')
const fila = pagina.locator(`li[data-sueldo="${id}"]`)
await fila.waitFor()
await quieta()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Sueldos de la oficina/ }), sueldo: fila }, { arriba: titulo })
const registrar = fila.locator('[data-pagar-sueldo]')
await tomar('02-fila', { sueldo: fila, cuenta: cenido(fila.locator('[data-cuenta]')), registrar }, { arriba: titulo })

// 2. La ventana del pago.
await registrar.click()
const v = pagina.locator('[role="dialog"]:not([data-nextjs-dialog])')
await v.waitFor()
const campo = (nombre) => v.locator(`[name="${nombre}"]`)
const conRotulo = (nombre) => campo(nombre).locator('xpath=ancestor::*[.//label][1]')
await campo('operacion').fill('4139')
await quieta()
await tomar('03-dia', { dia: conRotulo('fecha_pago'), operacion: conRotulo('operacion'), cuenta: v.locator('[data-a-donde-va]') })
await campo('monto').fill(DEPOSITADO.toFixed(2))
await quieta()
await tomar('04-monto', { monto: conRotulo('monto'), cuenta: v.locator('[data-a-donde-va]') })
await campo('caja_id').selectOption({ label: CUENTA })
const guardar = v.getByRole('button', { name: 'Registrar el pago' })
await guardar.scrollIntoViewIfNeeded()
await quieta()
await tomar('05-caja', { caja: conRotulo('caja_id'), guardar })
await guardar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })
await fila.waitFor({ state: 'detached', timeout: 30000 })

// 3. En «Pagados», con su día y lo que se depositó.
await ir('/tesoreria/sueldos-oficina?ver=pagados')
await fila.getByText(/^Pagado el/).waitFor()
await quieta()
await tomar('06-pagado', { sueldo: fila, anular: fila.locator('[data-anular-pago-sueldo]') }, { arriba: titulo })

// 4. El egreso salió solo, sin el nombre.
await ir('/tesoreria/caja-diaria')
const egreso = pagina.locator('main tr').filter({ hasText: /sueldo de la oficina/i }).filter({ hasText: /2,001\.00/ }).first()
await egreso.waitFor({ timeout: 20000 })
if ((await egreso.innerText()).toUpperCase().includes(APELLIDOS)) throw new Error('El egreso dice de quién es el sueldo: no debe.')
await tomar('07-caja', { entrada: menu.getByRole('link', { name: /Caja diaria/ }), egreso }, { arriba: egreso.locator('xpath=ancestor::*[starts-with(@id,"cuenta-")][1]') })

await cerrar()
console.log(`Capturas de ${formato} listas. El sueldo de ${APELLIDOS} quedó pagado.`)
