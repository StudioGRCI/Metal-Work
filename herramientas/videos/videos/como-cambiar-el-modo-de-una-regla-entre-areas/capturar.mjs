/**
 * Las capturas de «Cómo cambiar el modo de una regla entre áreas», con la cuenta de prueba del
 * administrador del sistema (`admin.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cambiar-el-modo-de-una-regla-entre-areas/capturar.mjs horizontal
 *
 * Entrega 7 del plan de áreas conectadas (decisión 6): solo el administrador del sistema cambia una
 * regla, con motivo y con historial, y solo entre «Frena» y lo aprobado en el plan. Gerencia consulta.
 *
 * El banco tiene que estar preparado con `BANCO_CORREO=admin.local@metalwork.test`: así la cuenta
 * del administrador es de prueba y no la de una persona. Fuera de cámara, en la base del banco, su
 * nombre y su cargo pasan a «Administrador del sistema» (el menú muestra el cargo), para que la
 * pantalla no diga los de la demostración. Lo que dice una regla puede llevar un importe: va borroso.
 *
 * En cámara pasa la regla 18 (Almacén espera a Logística) a «Frena» y la devuelve a «Avisa», lo
 * aprobado: la regla queda como estaba, con sus dos cambios en el historial. Se detiene si la regla
 * no está en «Avisa» al empezar.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const REGLA = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA'
const A_FRENA = 'Se revisa con Logística cómo marcar las entregas esta semana.'
const A_AVISA = 'Revisado con Logística: vuelve a lo aprobado en el plan.'

if (enLaBaseDelBanco(`select modo from public.reglas_entre_areas where codigo = '${REGLA}'`) !== 'AVISA') {
  console.error('La regla 18 no está en «Avisa»: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
if (!enLaBaseDelBanco(`select 1 from public.usuarios where correo = 'admin.local@metalwork.test'`)) {
  console.error('El banco no tiene la cuenta admin.local@metalwork.test: prepáralo con BANCO_CORREO=admin.local@metalwork.test.')
  process.exit(1)
}
// Fuera de cámara: el nombre y el cargo de la cuenta de prueba, sin los de la demostración (el menú
// muestra el cargo).
enLaBaseDelBanco(`update public.usuarios set nombres = 'Administrador', apellidos = 'del sistema', cargo = 'Administrador del sistema' where correo = 'admin.local@metalwork.test'`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'admin',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Lo que dice una regla puede llevar un importe («desde S/ 0.00»): no es de esta tarea y va borroso.
const tomar = tapando(pagina, tomarEntera, { patron: IMPORTES })
const principal = pagina.locator('main')

const fila = principal.locator(`[data-regla="${REGLA}"]`)
async function cambiarA(modo, motivo, nombre) {
  await fila.locator('[data-cambiar-regla]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await ventana.getByLabel(new RegExp(`^${modo}`)).check()
  const campo = ventana.getByLabel('Por qué cambia')
  await campo.fill(motivo)
  await campo.blur()
  const guardar = ventana.getByRole('button', { name: 'Guardar el cambio' })
  if (nombre) await tomar(nombre, { modos: ventana.getByRole('radiogroup').or(ventana.locator('fieldset')).first(), motivo: campo, guardar })
  await guardar.click()
  await ventana.waitFor({ state: 'detached', timeout: 20000 })
  await fila.locator('[data-modo]', { hasText: modo }).waitFor({ timeout: 15000 })
  await pagina.waitForTimeout(500)
}

try {
  // 1. Configuración: la tarjeta de las reglas.
  await ir('/configuracion')
  const tarjeta = principal.locator('[data-reglas-entre-areas]')
  await tarjeta.waitFor()
  await tomar('01-configuracion', { tarjeta }, { arriba: tarjeta })

  // 2. La lista: cada regla con su modo de hoy, sus días y lo aprobado.
  await tarjeta.getByRole('link').first().click()
  await fila.waitFor()
  await tomar('02-lista', { regla: fila, modo: cenido(fila.locator('[data-modo]')) }, { arriba: fila })

  // 3. «Cambiar modo»: solo «Frena» o lo aprobado, con un motivo.
  await fila.locator('[data-cambiar-regla]').click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  await tomar('03-ventana', { ventana: ventana.locator('form').first() })
  await ventana.getByRole('button', { name: 'Cancelar' }).click()
  await ventana.waitFor({ state: 'detached' })
  await cambiarA('Frena', A_FRENA, '04-motivo')

  // 4. Ya frena: la fila lo dice, y arriba se avisa que una regla quedó distinta de lo aprobado.
  const distintas = principal.locator('[data-distintas]')
  await distintas.waitFor()
  await tomar('05-frena', { modo: cenido(fila.locator('[data-modo]')) }, { arriba: fila })
  await tomar('05-distinta', { aviso: distintas }, { arriba: principal.locator('h1') })

  // 5. El historial de la regla: de qué a qué, quién, cuándo y por qué.
  await fila.locator('[data-historial] summary').click()
  await pagina.waitForTimeout(400)
  await tomar('06-historial', { historial: fila.locator('[data-historial]') }, { arriba: fila })

  // 6. De vuelta a lo aprobado: el aviso de arriba se va.
  await cambiarA('Avisa', A_AVISA, null)
  await distintas.waitFor({ state: 'detached', timeout: 15000 })
  if (!(await fila.locator('[data-historial]').evaluate((d) => d.open))) await fila.locator('[data-historial] summary').click()
  await pagina.waitForTimeout(400)
  await tomar('07-vuelta', { modo: cenido(fila.locator('[data-modo]')), historial: fila.locator('[data-historial]') }, { arriba: fila })
} finally {
  await cerrar()
}
if (enLaBaseDelBanco(`select modo from public.reglas_entre_areas where codigo = '${REGLA}'`) !== 'AVISA') {
  throw new Error('La regla 18 no volvió a «Avisa».')
}
console.log(`Capturas de ${formato} listas. La regla 18 pasó a «Frena» y volvió a «Avisa».`)
