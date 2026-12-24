/**
 * Las capturas de «Cómo registrar a una persona nueva», con la cuenta de prueba de Recursos Humanos
 * (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-a-una-persona-nueva/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. RR. HH. registra de verdad a una persona inventada: sus datos, su
 * área y su planilla, su horario, cómo se le paga y lo que gana y cuesta. El DNI y la cuenta se
 * escriben, pero salen borrosos en todas las capturas, igual que el DNI, las cuentas y el valor de
 * la hora de las demás personas de la lista. La remuneración y el costo son inventados y se declaran
 * (`montosInventados`). Deja a la persona en el personal: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const NOMBRES = 'DIEGO'
const APELLIDOS = 'FLORES HUANCA'
const DNI = '99999955' // inventado, del rango de la demostración; sale borroso
const CUENTA = '0000000000001' // inventada; sale borrosa
const REMUNERACION = 2400
const COSTO = 3120
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: [REMUNERACION, COSTO].map((valor) => ({ moneda: 'PEN', valor })),
  tapar: (p) => p.locator('[data-tapar], [role="dialog"] [name="dni"], [role="dialog"] [name="numero_cuenta"], [role="dialog"] [name="cci"]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [REMUNERACION, COSTO] })
const menu = pagina.locator('nav[aria-label="Menú principal"]')

// 1. Por dónde se entra.
await ir('/rrhh/personal')
const registrar = pagina.locator('main').getByRole('button', { name: 'Registrar persona' })
await registrar.waitFor()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: 'Personal', exact: true }), registrar }, { arriba: pagina.locator('main h1') })

// 2. La persona: nombres, apellidos, DNI, cargo y su primer día.
await registrar.click()
const ventana = pagina.locator('[role="dialog"]')
await ventana.waitFor()
const campo = (nombre) => ventana.locator(`[name="${nombre}"]`)
const parte = (titulo) => ventana.locator('fieldset').filter({ has: pagina.locator('legend', { hasText: titulo }) })
await campo('nombres').fill(NOMBRES)
await campo('apellidos').fill(APELLIDOS)
await campo('dni').fill(DNI)
await campo('cargo').fill('Soldador')
await campo('fecha_ingreso').fill(hoy)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-persona', { nombres: campo('nombres'), apellidos: campo('apellidos'), dni: campo('dni'), cargo: campo('cargo'), ingreso: campo('fecha_ingreso') })

// 3. Su área y su planilla: la planilla manda.
await campo('area_id').selectOption({ label: 'Producción' })
await campo('planilla').selectOption({ label: 'Planilla de taller' })
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-planilla', { area: campo('area_id'), planilla: campo('planilla') })

// 4. Su horario: con él, la portería sabe si llega tarde.
await tomar('04-horario', { horario: parte('Su horario'), entrada: campo('hora_entrada'), salida: campo('hora_salida') })

// 5. Cómo se le paga: «Depósito en cuenta» o «Efectivo» (PR 390). Con depósito se piden el banco y la cuenta.
const forma = (nombre) => ventana.locator('label', { has: pagina.getByRole('radio', { name: nombre, exact: true }) })
if (!(await pagina.getByRole('radio', { name: 'Depósito en cuenta', exact: true }).isChecked())) throw new Error('El registro ya no abre con «Depósito en cuenta»: revisar el guion.')
await campo('banco').fill('BCP')
await campo('tipo_cuenta').selectOption({ label: 'Cuenta sueldo' })
await campo('numero_cuenta').fill(CUENTA)
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('05-pago', { pago: parte('Cómo se le paga'), deposito: forma('Depósito en cuenta'), efectivo: forma('Efectivo'), banco: campo('banco'), cuenta: campo('numero_cuenta') })

// 6. Lo que gana y lo que cuesta, y se registra.
// Con sus decimales: «2400» y «3120», uno al lado del otro, la revisión los lee juntos como un número de ocho cifras.
await campo('remuneracion_mensual').fill(REMUNERACION.toFixed(2))
await campo('costo_mensual').fill(COSTO.toFixed(2))
await pagina.evaluate(() => document.activeElement?.blur())
const guardar = ventana.getByRole('button', { name: 'Registrar', exact: true })
await guardar.scrollIntoViewIfNeeded()
await tomar('06-sueldo', { guardar, gana: campo('remuneracion_mensual'), cuesta: campo('costo_mensual') })

// 7. Registrada: queda activa en el personal.
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const fila = pagina.locator('main tr').filter({ hasText: `${APELLIDOS}, ${NOMBRES}` }).first()
await fila.waitFor({ timeout: 20000 })
// En la lista su sueldo y su costo salen borrosos, como los de los demás: la voz ya no los nombra, y
// «S/ 2,400.00» en letra chica y con la cámara andando se leía a medias («2.40»).
await tapando(pagina, tomarEntera)('07-lista', { fila, nombre: cenido(fila.getByText(`${APELLIDOS}, ${NOMBRES}`)), estado: cenido(fila.getByText('Activo', { exact: true })) }, { arriba: fila })

await cerrar()
console.log(`Capturas de ${formato} listas. Persona registrada: ${APELLIDOS}, ${NOMBRES}.`)
