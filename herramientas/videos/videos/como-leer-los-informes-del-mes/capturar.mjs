/**
 * Las capturas de «Cómo leer los informes del mes», con la cuenta de prueba de
 * Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-leer-los-informes-del-mes/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 *
 * Fuera de cámara (`scripts/escenario-informe.mjs`): Recursos Humanos ya
 * registró los objetivos y las funciones de Almacén y de Logística; el jefe de
 * Almacén elaboró su informe y lo envió; el de Logística lo tiene en
 * elaboración.
 *
 * En cámara, Recursos Humanos lee: abre «Informes del mes», mira el resumen del
 * mes y la fila de cada área, abre el informe enviado de Almacén (logro,
 * objetivos, funciones, dificultades, plan y evidencia) y ve que el de
 * Logística, en elaboración, todavía no muestra lo escrito.
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { sembrar } from '../../scripts/escenario-informe.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}

const s = await sembrar({ objetivos: true, enviar: true })
// El organigrama de la lista trae nombres de personas: el video no los muestra, salen borrosos.
const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  tapar: (p) => p.locator('main td', { hasText: /\(organigrama:/ }),
})
const main = pagina.locator('main')
const esperar = () => pagina.waitForLoadState('networkidle')
const tarjeta = (titulo) => main.getByText(titulo, { exact: true }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]')

// 1. La lista del mes: el menú y el resumen.
await ir('/rrhh/informes')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Informes del mes/ })
await tomar('01-resumen', { menu, enviados: tarjeta('Enviados'), logro: tarjeta('Logro promedio') }, { arriba: main.locator('h1') })

// 2. Cada área con su estado: el enviado de Almacén y el de Logística en elaboración.
const filaAlmacen = main.locator('tr', { hasText: 'Almacén' }).first()
const filaLogistica = main.locator('tr', { hasText: 'Logística' }).first()
await filaAlmacen.getByText('Enviado a RR. HH.').waitFor()
await tomar('02-areas', { enviado: filaAlmacen, elaboracion: filaLogistica }, { arriba: tarjeta('Áreas') })

// 3. El informe enviado de Almacén.
await filaAlmacen.getByRole('link').first().click()
await pagina.waitForURL(/\/rrhh\/informes\//)
await esperar()
await tomar('03-informe', { logro: tarjeta('Logro del área'), envio: tarjeta('Envío') }, { arriba: main.locator('h1') })
await tomar('04-objetivos', { tabla: tarjeta('Objetivos') }, { arriba: tarjeta('Objetivos') })
await tomar('05-funciones', { tabla: tarjeta('Funciones del MOF') }, { arriba: tarjeta('Funciones del MOF') })
await tomar(
  '06-plan',
  { dificultades: tarjeta('Dificultades del mes'), plan: tarjeta('Plan para el mes siguiente') },
  { arriba: tarjeta('Dificultades del mes') },
)

// 4. El de Logística, todavía con su jefe: sin lo escrito, solo el plazo.
// (la lista solo enlaza los enviados: el de Logística se abre por su dirección)
const [{ id: enElaboracion }] = await s.consulta(
  `select i.id::text from public.informes_mensuales i join public.areas a on a.id = i.area_id where a.codigo = 'LOG'`,
)
await ir(`/rrhh/informes/${enElaboracion}`)
await main.getByText('El jefe del área todavía lo está elaborando.').waitFor()
await tomar('07-elaboracion', { aviso: main.getByText('El jefe del área todavía lo está elaborando.').locator('xpath=ancestor::*[contains(@class,"rounded")][1]') }, { arriba: main.locator('h1') })

// 5. La base lo tiene como se ve.
const [{ n }] = await s.consulta(`select count(*)::int as n from public.informes_mensuales where estado = 'ENVIADO'`)
if (n !== 1) throw new Error(`Debería haber 1 informe enviado y hay ${n}.`)

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas.`)
