/**
 * Las capturas de «Cómo cargar el recibo por honorarios del personal», con la cuenta de prueba de
 * RR. HH. (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-el-recibo-por-honorarios-del-personal/capturar.mjs horizontal
 *
 * Entrega 6 de Administración (PR 381). RR. HH. marca en la hoja de una persona de la demostración
 * que emite recibo por honorarios, con un RUC de prueba (borroso) y un monto fijo INVENTADO de
 * S/ 2,000.00, y carga el recibo del mes con su PDF: queda por aprobar en Gerencia. El DNI, la
 * cuenta y los demás montos salen borrosos. Deja la ficha y el recibo en el banco.
 */
import { abrir, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'
import { cargarRxh, marcarRxh, personaSinRxh, rucDePrueba } from '../../scripts/honorarios-de-prueba.mjs'

const formato = formatoPedido()
const MONTO = 2000 // inventado
const NETO = 1840 // el monto menos la retención del 8 %
const RETENCION = 160
const persona = personaSinRxh()
const RUC = rucDePrueba('50417001')
const NUMERO = 'E001-417'

const sesion = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [{ moneda: 'PEN', valor: MONTO }, { moneda: 'PEN', valor: NETO }, { moneda: 'PEN', valor: RETENCION }],
  tapar: (p) => p.locator('[data-tapar], input[name="ruc"]'),
})
const { pagina, ir } = sesion
const tomar = tapando(pagina, sesion.tomar, { dejar: [MONTO, NETO, RETENCION] })
const tarjeta = pagina.locator('[data-rxh-de-la-persona]')
const campo = (v, nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::*[.//label][1]')
const grilla = (v, nombre) => v.locator(`[name="${nombre}"]`).locator('xpath=ancestor::div[contains(@class,"grid")][1]')

// 1. Personal › la hoja de la persona.
await ir(`/rrhh/personal/${persona.id}`)
await tarjeta.waitFor()
await tomar('01-persona', {
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Personal', exact: true }),
  nombre: pagina.locator('main h1'),
})

// 2. La tarjeta «Recibo por honorarios»: todavía no emite.
await tomar('02-tarjeta', { tarjeta, marcar: tarjeta.locator('[data-ficha-rxh]') }, { arriba: tarjeta })

// 3. Marcar que emite: RUC, monto fijo y cada cuánto.
await marcarRxh(sesion, persona.id, { ruc: RUC, monto: MONTO }, {
  async antesDeGuardar(v) {
    await tomar('03-marcar', {
      ruc: grilla(v, 'ruc'),
      frecuencia: campo(v, 'frecuencia'),
      guardar: v.locator('button[type="submit"]'),
    })
  },
})

// 4. Marcada: ya tiene «Cargar recibo».
await pagina.mouse.move(0, 0)
await tomar('04-marcada', { tarjeta, cargar: pagina.locator('[data-cargar-rxh]') }, { arriba: tarjeta })

// 5 y 6. El recibo del mes: número, periodo y monto fijo; la retención y el PDF.
await cargarRxh(sesion, persona.id, { numero: NUMERO }, {
  async antesDeGuardar(v) {
    await tomar('05-cargar', {
      numero: grilla(v, 'numero'),
      periodo: grilla(v, 'desde'),
      monto: v.locator('[name="monto"]'),
    })
    await tomar('06-archivo', {
      archivo: campo(v, 'archivo'),
      retencion: v.getByText('Tesorería paga', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]'),
      cargar: v.locator('button[type="submit"]'),
    })
  },
})

// 7. Queda por aprobar en Gerencia.
await ir(`/rrhh/personal/${persona.id}`)
await tarjeta.getByText(NUMERO).first().waitFor({ timeout: 30000 })
await tomar('07-por-aprobar', { tarjeta, recibo: tarjeta.locator('li, tr', { hasText: NUMERO }).first() }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. RR. HH. marcó a ${persona.nombre} y cargó su recibo ${NUMERO}.`)
