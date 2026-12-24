// preparar-mantenimiento.mjs : deja en el banco lo que el manual de Mantenimiento de unidades necesita ver.
//
//   BANCO_CLAVE='…' node herramientas/manuales/preparar-mantenimiento.mjs
//
// La demostración no trae ninguna OT de mantenimiento abierta, y sin ella la pantalla sale vacía y no hay
// botón «Nuevo RQ». Aquí se dan los pasos que en el taller dan otros puestos, cada uno con su cuenta:
// Administración registra la OT, Gerencia la aprueba y Requerimientos registra el ingreso del vehículo.
// Es lo mismo que el video «Cómo cargar una OT de mantenimiento» hace fuera de cámara. El número y el PDF
// son inventados; el cliente y la placa, de la demostración. Correrlo otra vez no repite nada.
import { cerrar, entrar, fotoDePrueba, pdfConTexto } from '../videos/scripts/captura.mjs'

const NUMERO = '9302' // el del video: una OT que la demostración no usa
const OT = `${NUMERO}-2026`
const CLIENTE = 'CARLOS MENDOZA QUISPE' // de los datos de demostración del banco
const PLACA = 'H5R-903' // su unidad en la demostración
const TRABAJO = 'Mantenimiento: cambiar las bisagras de la compuerta y engrasar el sistema de volteo.'
const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

/** La fecha de Lima de aquí a unos días, como la pide un campo de fecha. */
function enDias(dias) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const fecha = new Date(`${hoy}T12:00:00Z`)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha.toISOString().slice(0, 10)
}

/** 1. Administración registra la OT de mantenimiento, con el PDF de su papel. Devuelve su dirección. */
async function registrarLaOt() {
  const { pagina: p, ir, contexto } = await entrar('administracion')
  await ir(`/ordenes?q=${OT}`)
  await p.locator('main h1').waitFor()
  let orden = await p.locator('main a[href^="/ordenes/"]').filter({ hasText: OT }).first().getAttribute('href', { timeout: 3000 }).catch(() => null)
  if (!orden) {
    await ir('/ordenes/nueva')
    await p.locator('#cliente_id').click()
    await p.getByRole('option', { name: new RegExp(CLIENTE) }).click()
    await p.locator('#unidad_id').click()
    await p.getByRole('option', { name: new RegExp(PLACA) }).click()
    await p.locator('#tipo_trabajo').selectOption({ label: 'Mantenimiento' })
    await p.locator('#descripcion').fill(TRABAJO)
    await p.locator('#fecha_entrega_comprometida').fill(enDias(7))
    await p.locator('input[name="modo"][value="papel"]').check()
    await p.locator('#numero').fill(NUMERO)
    await p.locator('#pdf_orden').setInputFiles({
      name: `OT ${OT}.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfConTexto([`ORDEN DE TRABAJO N ${OT} (documento de prueba)`, 'Banco local de Metal Work: no es una orden real.']),
    })
    await p.getByText(`OT ${OT}.pdf`).first().waitFor()
    await p.getByRole('button', { name: 'Registrar orden' }).click()
    await p.waitForURL(/ordenes\/[0-9a-f-]{36}/, { timeout: 60000 })
    orden = new URL(p.url()).pathname
    console.log(`   Administración registró la OT ${OT}`)
  }
  await contexto.close()
  return orden
}

/** 2. Gerencia la aprueba. */
async function aprobarla(orden) {
  const { pagina: p, ir, contexto } = await entrar('gerencia')
  await ir(orden)
  await p.locator('main h1').waitFor()
  const aprobar = p.locator('main').getByRole('button', { name: 'Aprobar orden' })
  if (await aprobar.count()) {
    await aprobar.click()
    const ventana = p.locator(VENTANA)
    await ventana.waitFor()
    await ventana.getByRole('button', { name: 'Aprobar orden' }).click()
    await p.locator('main').getByText('Mantenimiento por terminar').first().waitFor({ timeout: 30000 })
    console.log('   Gerencia aprobó la OT')
  }
  await contexto.close()
}

/** 3. Requerimientos registra el ingreso del vehículo a la planta. */
async function ingresarElVehiculo() {
  const { pagina: p, ir, contexto } = await entrar('requerimientos')
  await ir('/vehiculos')
  await p.getByRole('button', { name: 'Registrar ingreso' }).first().waitFor()
  if (!(await p.locator('main tr').filter({ hasText: OT }).count())) {
    await p.getByRole('button', { name: 'Registrar ingreso' }).first().click()
    const ventana = p.locator(VENTANA)
    await ventana.waitFor()
    await ventana.locator('#veh-motivo').selectOption({ label: 'Mantenimiento' })
    await ventana.locator('#veh-orden').click()
    await p.locator('[role=listbox] [role=option]').filter({ hasText: OT }).click()
    await ventana.locator('#veh-obs').fill('Llega por sus medios. La compuerta posterior no cierra bien.')
    await ventana.locator('input[type=file]').first().setInputFiles({ name: 'ingreso-1.png', mimeType: 'image/png', buffer: fotoDePrueba() })
    await p.waitForTimeout(1500)
    await ventana.getByRole('button', { name: 'Registrar ingreso' }).click()
    await ventana.waitFor({ state: 'hidden', timeout: 60000 })
    console.log('   Requerimientos registró el ingreso del vehículo')
  }
  await contexto.close()
}

try {
  await aprobarla(await registrarLaOt())
  await ingresarElVehiculo()
  // Lo que el manual necesita: la tarjeta de la OT, con su «Nuevo RQ», en la cuenta de Mantenimiento.
  const { pagina: p, ir, contexto } = await entrar('mantenimiento')
  await ir('/mantenimiento')
  await p.locator(`[data-ot-de-mantenimiento="${OT}"]`).getByRole('button', { name: 'Nuevo RQ' }).waitFor({ timeout: 20000 })
  await contexto.close()
  console.log(`Listo: la OT de mantenimiento ${OT} está abierta y su vehículo, en la planta.`)
} finally {
  await cerrar()
}
