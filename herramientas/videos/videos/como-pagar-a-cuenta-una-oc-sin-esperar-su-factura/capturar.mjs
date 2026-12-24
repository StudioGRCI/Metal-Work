/**
 * Las capturas de «Cómo pagar a cuenta una OC sin esperar su factura», con la cuenta de prueba de
 * Tesorería (`tesoreria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-pagar-a-cuenta-una-oc-sin-esperar-su-factura/capturar.mjs horizontal
 *
 * Regla 24 (PR 434 y 472): la OC de contado con factura que Contabilidad todavía no registra se paga
 * a cuenta, con su voucher y un motivo. Es un anticipo del proveedor: lo toma primero la factura de esa
 * OC y, si no está, la primera factura suya con saldo. La ventana dice antes de pagar qué facturas lo
 * toman y cuánto queda a cuenta.
 *
 * Sobre un banco recién preparado. La OC y las facturas se buscan en la base, no se escriben: la serie
 * de la demostración es la de producción. Del proveedor con dos facturas con saldo y OC con factura sin
 * pagar, Tesorería paga fuera de cámara, con su sesión, la factura más nueva entera; en cámara paga a
 * cuenta 600 de la OC de más saldo: la otra factura toma lo suyo y el resto queda a cuenta, para el
 * video de Contabilidad que va detrás (`como-registrar-la-factura-de-una-oc-pagada-a-cuenta`). Se
 * declaran los 600, lo que toma la factura y lo que queda a cuenta; los demás importes, las cuentas de
 * banco salen borrosos; el número de operación se ve, y es inventado. Deja los pagos hechos: rehacer el banco antes de
 * otra corrida.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, pdfConTexto, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const IMPORTE = 600
const OPERACION = '583104' // inventado: seis cifras, para que no parezca un teléfono ni un documento
const MOTIVO = 'El proveedor no despacha sin el adelanto'

// El caso, leído de la base del banco: un proveedor con dos facturas con saldo y OC con factura sin pagar.
// Con la sesión de Tesorería, porque las funciones piden su permiso; la línea de la sesión no lleva «|».
const SESION = `select set_config('request.jwt.claims', json_build_object('sub', id::text, 'role', 'authenticated')::text, false)
  || set_config('request.jwt.claim.sub', id::text, false) from public.usuarios where correo = 'tesoreria.local@metalwork.test'`
const fila = (sql) =>
  enLaBaseDelBanco(`${SESION}; ${sql}`)
    .trim()
    .split('\n')
    .filter((l) => l.includes('|'))
    .map((l) => l.split('|'))
const casos = fila(`
  select c.id, public.nombre_de_oc(c.numero, c.referencia), c.proveedor_documento, c.moneda, c.por_pagar
    from public.ordenes_compra_materiales o
    cross join lateral (select * from public.compras_con_factura_sin_registrar() x where x.id = o.id) c
   where not c.cancelada and not c.sin_precio and c.pagado = 0 and c.facturas_parciales is null
     and c.factura_anexada is null and c.condicion_pago <> 'CREDITO' and c.proveedor_documento is not null and c.moneda = 'PEN'
   order by c.por_pagar desc`)
const facturasDe = (ruc) =>
  fila(`
    select a.id, a.numero_documento,
           (a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x where x.adquisicion_id = a.id and x.anulado_en is null), 0))::numeric(12,2)
      from public.facturas_a_cuenta_del_ruc('${ruc}', 'PEN') r join public.adquisiciones a on a.id = r.adquisicion_id
     order by a.fecha_emision, a.creado_en, a.id`).filter((f) => Number(f[2]) > 0.005)
const oc = casos.find(([, , ruc, , porPagar]) => Number(porPagar) >= IMPORTE && facturasDe(ruc).length >= 2)
if (!oc) throw new Error('El banco no tiene un proveedor con dos facturas con saldo y una OC con factura sin pagar de S/ 600 o más: prepáralo de nuevo.')
const [ocId, OC, RUC] = oc
const [primera, ultima] = [facturasDe(RUC)[0], facturasDe(RUC).at(-1)]
const TOMA = Number(primera[2])
const QUEDA = Math.round((IMPORTE - TOMA) * 100) / 100
if (QUEDA <= 0) throw new Error(`La primera factura del proveedor tiene más saldo que ${IMPORTE}: no quedaría nada a cuenta.`)

const { pagina: paginaDeTesoreria, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'tesoreria',
  montosInventados: [
    { moneda: 'PEN', valor: IMPORTE },
    { moneda: 'PEN', valor: TOMA },
    { moneda: 'PEN', valor: QUEDA },
  ],
  tapar: (p) => p.locator('[data-tapar]'),
})
const pagina = paginaDeTesoreria
const tomar = tapando(pagina, tomarEntera, { dejar: [IMPORTE, TOMA, QUEDA] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventanaAbierta = () => pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const voucher = (lineas) => ({ name: 'voucher-pago.pdf', mimeType: 'application/pdf', buffer: pdfConTexto(lineas) })
async function elegirCuentaEnSoles(ventana) {
  const caja = ventana.locator('select[name="caja_id"]')
  if (!(await caja.count()) || (await caja.inputValue())) return
  const valor = await caja.locator('option:not([value=""])', { hasText: 'soles' }).first().getAttribute('value')
  await caja.selectOption(valor)
}

// 0. Fuera de cámara: Tesorería paga entera la factura más nueva del proveedor, como un día cualquiera.
await ir('/tesoreria/por-pagar')
{
  const tarjeta = pagina.locator(`#factura-${ultima[0]}`)
  await tarjeta.waitFor()
  await tarjeta.getByRole('button', { name: 'Registrar pago' }).click()
  const v = ventanaAbierta()
  await v.waitFor()
  await v.locator('[name="referencia"]').fill('402917')
  await elegirCuentaEnSoles(v)
  await v.locator('[name="archivo"]').setInputFiles(voucher(['CONSTANCIA DE TRANSFERENCIA (documento de prueba)', 'Banco local de Metal Work: no es un voucher real.']))
  await v.getByText('voucher-pago.pdf').first().waitFor()
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
}

// 1. Dónde está: en Cuentas por pagar, la sección de las OC con factura que Contabilidad no registra.
await ir('/tesoreria/por-pagar')
const seccion = pagina.locator('#compras-a-cuenta')
await seccion.waitFor()
if (!(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').click()
const resumen = seccion.locator('summary').first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: /Cuentas por pagar/ }), seccion: cenido(resumen) }, { arriba: seccion })

// 2. La OC: aprobada, de contado, con factura que todavía no llega, y su botón «Pagar a cuenta».
const filaOc = seccion.locator(`[data-compra-a-cuenta="${OC}"]`)
const pagar = filaOc.locator(`[data-pagar-compra="${OC}"]`)
await tomar('02-oc', { oc: filaOc, pagar }, { arriba: filaOc })

// 3. La ventana dice antes de pagar qué factura del proveedor lo va a tomar.
await pagar.click()
const ventana = ventanaAbierta()
await ventana.waitFor()
const toman = ventana.locator('[data-facturas-que-toman]')
await toman.waitFor()
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-ventana', { toman, importe: ventana.locator('[name="monto"]') }, { arriba: ventana.locator('h2').first() })

// 4. Al escribir el importe, cuánto toma esa factura y cuánto queda a cuenta.
await ventana.locator('[name="monto"]').fill(String(IMPORTE))
const queda = ventana.locator('[data-queda-a-cuenta]')
await queda.filter({ hasText: /quedan a cuenta/ }).waitFor({ timeout: 10000 })
await ventana.locator('[name="monto"]').blur()
await tomar('04-reparto', { reparto: ventana.locator(`[data-factura-que-toma="${primera[1]}"]`), queda: cenido(queda) }, { arriba: toman })

// 5. El N.º de operación, la cuenta, el voucher y el motivo; y registrar.
await ventana.locator('[name="operacion"]').fill(OPERACION)
await elegirCuentaEnSoles(ventana)
await ventana.locator('[name="archivo"]').setInputFiles(voucher(['CONSTANCIA DE TRANSFERENCIA (documento de prueba)', 'Pago a cuenta de una OC de contado', 'Banco local de Metal Work: no es un voucher real.']))
await ventana.getByText('voucher-pago.pdf').first().waitFor()
const motivo = ventana.locator('[name="motivo_para_seguir"]')
await motivo.fill(MOTIVO)
await motivo.blur()
const registrar = ventana.locator('button[type="submit"]').last()
await registrar.scrollIntoViewIfNeeded()
await tomar('05-datos', { motivo, registrar })
await registrar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })

// 6. La OC dice adónde fue su pago: lo que tomó la factura y lo que sigue a cuenta.
await ir('/tesoreria/por-pagar')
await seccion.waitFor()
if (!(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').click()
const adonde = filaOc.locator('[data-adonde-fue]')
await adonde.waitFor()
await tomar('06-adonde', { adonde: cenido(adonde), oc: filaOc }, { arriba: filaOc })

// 7. Y la factura que lo tomó dice de qué OC salió el anticipo.
let factura = pagina.locator(`#factura-${primera[0]}`).locator('visible=true')
if (!(await factura.count())) {
  const pagadas = pagina.locator('main').getByText(/^Facturas pagadas \(\d+\)/).first()
  await pagadas.scrollIntoViewIfNeeded()
  await pagadas.click()
  factura = pagina.locator(`#factura-${primera[0]}`).locator('visible=true')
}
const anticipo = factura.locator('[data-anticipo-de]').first()
await anticipo.waitFor()
await tomar('07-factura', { factura: cenido(factura.getByText(new RegExp(primera[1])).first()), anticipo: cenido(anticipo) }, { arriba: factura })

await cerrar()
// Para el video de Contabilidad que va detrás: qué OC pagó a cuenta y cuánto le quedó.
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'capturas', formato, 'caso.json'), `${JSON.stringify({ oc: ocId, queda: QUEDA }, null, 2)}\n`)
console.log(`Capturas de ${formato} listas. La OC quedó con S/ ${QUEDA.toFixed(2)} a cuenta.`)
