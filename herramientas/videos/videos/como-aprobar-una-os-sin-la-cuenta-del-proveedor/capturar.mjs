/**
 * Las capturas de «Cómo aprobar una OS sin la cuenta del proveedor», con la cuenta de prueba de
 * Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-aprobar-una-os-sin-la-cuenta-del-proveedor/capturar.mjs horizontal
 *
 * Regla 28 del plan de áreas conectadas (entrega 3), en «Avisa»: la OS por aprobar es de un
 * proveedor sin cuenta bancaria activa. Gerencia la aprueba igual con un motivo; a Logística le
 * queda el pendiente, que se cierra solo cuando registra la cuenta. Tesorería sigue sin pagarle sin
 * ella (eso es plata, y frena).
 *
 * Sobre un banco recién preparado: la demostración trae OS que esperan la aprobación de Gerencia; se
 * toma la primera (u `OS=`). El número no va escrito aquí: la serie de la demostración es la de producción.
 * Su proveedor tiene cuenta en la demostración: fuera de cámara, en la base del banco, se le
 * desactiva, como el día en que Logística todavía no la registra. Se detiene si la OS ya no está por
 * aprobar. Deja la OS aprobada: rehacer el banco antes de otra corrida.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const OS =
  process.env.OS ??
  enLaBaseDelBanco(`select numero from public.ordenes_servicio where aprobacion = 'POR_APROBAR' order by numero limit 1`).trim()
if (!OS) {
  console.error('No hay ninguna OS por aprobar: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
const MOTIVO = 'El servicio es urgente; el proveedor envía su cuenta hoy.'

const [id] = enLaBaseDelBanco(`select id from public.ordenes_servicio where numero = '${OS}' and aprobacion = 'POR_APROBAR'`).split('\n').filter(Boolean)
if (!id) {
  console.error(`La ${OS} ya no está por aprobar: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
// Fuera de cámara: el proveedor sin cuenta activa, como cuando Logística todavía no la registra. Se hace
// por la base y no con la sesión de Logística: en la historia del video la cuenta todavía no se
// registró, y quitarla desde su pantalla dejaría en el historial que Logística la dio de baja.
enLaBaseDelBanco(
  `update public.proveedor_cuentas set activo = false where proveedor_id = (select proveedor_id from public.ordenes_servicio where id = '${id}')`,
)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Los importes, el RUC del proveedor y los códigos internos salen borrosos: no son de esta tarea.
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. Aprobación de compras: la OS por aprobar.
  await ir('/compras/aprobacion')
  const tarjeta = principal.locator(`#OS-${id}`)
  await tarjeta.waitFor()
  const entrada = menu.getByRole('link', { name: /^Aprobación de compras/ })
  await tomar('01-entrada', { entrada, os: cenido(tarjeta.getByText(OS).first()) }, { arriba: tarjeta })

  // 2. La tarjeta dice que el proveedor no tiene cuenta, y que se puede aprobar igual con un motivo.
  const nota = tarjeta.locator('[data-sin-cuenta-proveedor]')
  await tomar('02-nota', { nota }, { arriba: tarjeta })

  // 3. El motivo, junto al botón, en la misma tarjeta.
  const form = tarjeta.locator(`form[data-aprobar-sin-cuenta-form="${OS}"]`)
  const campo = form.locator('input[name="motivo_para_seguir"]')
  await campo.fill(MOTIVO)
  await campo.blur()
  const aprobar = form.locator(`[data-aprobar-sin-cuenta="${OS}"]`)
  await tomar('03-motivo', { motivo: campo, aprobar }, { arriba: tarjeta })

  // 4. Aprobada: la OS ya no espera tu firma, y su tarjeta lo dice.
  await aprobar.click()
  await tarjeta.locator(`[data-decidida="${OS}"]`).waitFor({ timeout: 30000 })
  await pagina.waitForTimeout(600)
  await tomar('04-aprobada', { titulo: cenido(principal.locator('h1')) }, { arriba: principal.locator('h1') })

  // 5. «Entre áreas»: a Logística le queda registrar la cuenta, con tu motivo.
  await ir('/entre-areas')
  const logistica = principal.locator('[data-area-entre-areas="Logística"]')
  await logistica.waitFor()
  const fila = logistica.locator('tr[data-entre-areas]').filter({ hasText: OS }).first()
  await fila.waitFor({ timeout: 20000 })
  await fila.scrollIntoViewIfNeeded()
  await tomar('05-logistica', { fila }, { arriba: fila })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. La ${OS} quedó aprobada sin la cuenta del proveedor.`)
