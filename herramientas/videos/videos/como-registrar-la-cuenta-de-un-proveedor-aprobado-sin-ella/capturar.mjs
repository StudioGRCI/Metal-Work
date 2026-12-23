/**
 * Las capturas de «Cómo registrar la cuenta de un proveedor aprobado sin ella», con la cuenta de
 * prueba de Logística (`logistica.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-registrar-la-cuenta-de-un-proveedor-aprobado-sin-ella/capturar.mjs horizontal
 *
 * Regla 28 del plan de áreas conectadas (entrega 3), del lado de quien debe el paso: Gerencia aprobó
 * una OS sin la cuenta bancaria del proveedor, y a Logística le queda registrarla. El pendiente se
 * cierra solo al guardar la cuenta, y Tesorería ya puede pagar la OS.
 *
 * Sobre un banco recién preparado: la demostración trae OS que esperan la aprobación de Gerencia; se
 * toma la que tiene abierto el pendiente de la regla 28 o, si no hay, la primera por aprobar (u `OS=`).
 * El número no va escrito aquí: la serie de la demostración es la de producción. Fuera de cámara, en la base del banco, su proveedor pierde sus cuentas, y Gerencia la aprueba sin
 * la cuenta con su propia sesión (es el video «Cómo aprobar una OS sin la cuenta del proveedor»). Si
 * ese video ya corrió sobre este banco, parte de ahí. Deja la cuenta registrada: rehacer el banco
 * antes de otra corrida.
 *
 * La cuenta es inventada y va borrosa igual: un número de cuenta no se muestra. También el RUC y el
 * teléfono de demostración del proveedor, en la fila y en los campos de la ventana.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, entrar, formatoPedido, IMPORTES, NUMEROS_LARGOS, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const MOTIVO = 'El servicio es urgente; el proveedor envía su cuenta hoy.'
const BANCO = 'BCP'
const CUENTA = '1910000000000' // inventada; además sale borrosa

const fila = (sql) => enLaBaseDelBanco(sql).split('\n').filter(Boolean)
const ABIERTO_DE_LA_28 = `estado = 'ABIERTO' and regla_codigo = 'CUENTA_BANCARIA_PARA_APROBAR'`
const [OS] = process.env.OS
  ? [process.env.OS]
  : fila(`select documento_nombre from public.pendientes_entre_areas where ${ABIERTO_DE_LA_28} order by abierto_en desc limit 1`).concat(
      fila(`select numero from public.ordenes_servicio where aprobacion = 'POR_APROBAR' order by numero limit 1`),
    )
if (!OS) {
  console.error('No hay ninguna OS por aprobar ni aprobada sin la cuenta: corre esta captura sobre un banco recién preparado.')
  process.exit(1)
}
const [os] = fila(`select id || '|' || aprobacion || '|' || proveedor_id from public.ordenes_servicio where numero = '${OS}'`)
if (!os) {
  console.error(`No está la ${OS}: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
const [idOs, aprobacion, proveedor] = os.split('|')

// Fuera de cámara: el proveedor sin cuenta activa, y la OS aprobada sin ella por Gerencia. La cuenta se quita
// por la base y no con la sesión de Logística: en la historia del video la cuenta todavía no se
// registró, y quitarla desde su pantalla dejaría en el historial que Logística la dio de baja.
if (aprobacion === 'POR_APROBAR') {
  enLaBaseDelBanco(`update public.proveedor_cuentas set activo = false where proveedor_id = '${proveedor}'`)
  const gerencia = await entrar('gerencia')
  await gerencia.ir('/compras/aprobacion')
  const tarjeta = gerencia.pagina.locator(`main #OS-${idOs}`)
  await tarjeta.waitFor()
  const form = tarjeta.locator(`form[data-aprobar-sin-cuenta-form="${OS}"]`)
  await form.locator('input[name="motivo_para_seguir"]').fill(MOTIVO)
  await form.locator(`[data-aprobar-sin-cuenta="${OS}"]`).click()
  await tarjeta.locator(`[data-decidida="${OS}"]`).waitFor({ timeout: 30000 })
  await gerencia.pagina.context().close()
}
const [abierto] = fila(
  `select count(*) from public.pendientes_entre_areas where documento_id = '${idOs}' and ${ABIERTO_DE_LA_28}`,
)
if (abierto !== '1') {
  console.error(`La ${OS} no tiene su pendiente abierto para Logística: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'logistica',
  tapar: (p) => p.locator('[data-tapar]'),
})
// Los importes, el RUC, el teléfono y el correo del proveedor salen borrosos: no son de esta tarea.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|${NUMEROS_LARGOS}|\\(0?\\d{1,2}\\)\\s?\\d{3}[ -]?\\d{4}|[\\w.+-]+@[\\w.-]+` })
// Lo escrito en un campo no es texto de la página y `tapando` no lo ve: el número de cuenta, el RUC y
// el teléfono de la ventana se emborronan aparte.
const emborronarCampos = (ventana) =>
  ventana.evaluate((v) => {
    for (const c of v.querySelectorAll('input')) {
      if (/\d{6,}|\(0?\d{1,2}\)|\d{3}-\d{4}|@/.test(c.value)) c.style.filter = 'blur(7px)'
    }
  })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const principal = pagina.locator('main')

try {
  // 1. El Dashboard: «Te toca» dice que otra área siguió sin esperar tu paso.
  await ir('/')
  const teToca = principal.locator('a[href="/entre-areas"]').first()
  await teToca.waitFor({ timeout: 20000 })
  await tomar('01-te-toca', { fila: teToca }, { arriba: principal.locator('h1').first() })

  // 2. «Entre áreas»: la OS que Gerencia aprobó sin la cuenta, su motivo y lo que te toca.
  await teToca.click()
  await pagina.waitForURL(/entre-areas/)
  const tuParte = principal.locator('[data-tu-parte]').filter({ hasText: 'Te toca' }).first()
  await tuParte.waitFor()
  const pendiente = tuParte.locator('tr[data-entre-areas]').filter({ hasText: OS }).first()
  await pendiente.waitFor()
  await tomar('02-entre-areas', { lista: tuParte.locator('h2, h3').first(), fila: pendiente }, { arriba: tuParte })

  // 3. Proveedores: su fila dice «Sin cuenta».
  const [razon] = fila(`select razon_social from public.proveedores where id = '${proveedor}'`)
  await ir(`/proveedores?q=${encodeURIComponent(razon.split(' ').slice(0, 2).join(' '))}`)
  const prov = principal.locator(`tr[data-proveedor="${proveedor}"]:visible`).first()
  await prov.waitFor({ timeout: 20000 })
  const sinCuenta = prov.getByText('Sin cuenta', { exact: true }).first()
  await tomar('03-sin-cuenta', { entrada: menu.getByRole('link', { name: /^Proveedores/ }), sin: cenido(sinCuenta) }, { arriba: prov })

  // 4. «Editar» y sus cuentas bancarias.
  const editar = prov.getByRole('button', { name: 'Editar' }).first()
  await tomar('04-editar', { editar }, { arriba: prov })
  await editar.click()
  const ventana = pagina.getByRole('dialog')
  await ventana.waitFor()
  const cuentas = ventana.locator('fieldset', { hasText: 'Cuentas bancarias' }).first()
  await cuentas.scrollIntoViewIfNeeded()
  await emborronarCampos(ventana)
  await pagina.waitForTimeout(400)
  await tomar('05-cuentas', { cuentas }, { arriba: cuentas })

  // 5. La cuenta: banco, número y moneda; el titular es el mismo proveedor y queda vacío.
  await cuentas.locator('input[id$="-banco"]').first().fill(BANCO)
  await cuentas.locator('input[id$="-numero"]').first().fill(CUENTA)
  await cuentas.locator('select[id$="-moneda"]').first().selectOption('PEN')
  await cuentas.locator('input[id$="-numero"]').first().blur()
  await emborronarCampos(ventana)
  const guardar = ventana.getByRole('button', { name: 'Guardar cambios' })
  await tomar('06-escrita', { cuentas }, { arriba: cuentas })
  await guardar.scrollIntoViewIfNeeded()
  await tomar('06-guardar', { guardar }, { arriba: cuentas.locator('legend') })

  // 6. Guardada: la fila ya no dice «Sin cuenta», y el pendiente se cerró solo.
  await guardar.click()
  await ventana.waitFor({ state: 'detached', timeout: 30000 })
  await pagina.waitForTimeout(800)
  if (await prov.getByText('Sin cuenta', { exact: true }).count()) throw new Error('La fila sigue diciendo «Sin cuenta».')
  await tomar('07-guardada', { prov }, { arriba: prov })

  const [sigue] = fila(`select count(*) from public.pendientes_entre_areas where documento_id = '${idOs}' and ${ABIERTO_DE_LA_28}`)
  if (sigue !== '0') throw new Error(`El pendiente de la ${OS} sigue abierto después de registrar la cuenta.`)
  await ir('/entre-areas')
  await principal.locator('h1').waitFor()
  await pagina.waitForTimeout(500)
  const vacia = principal.locator('[data-tu-parte="vacia"]')
  await vacia.waitFor({ timeout: 20000 })
  await tomar('08-vacio', { vacia }, { arriba: principal.locator('h1') })
} finally {
  await cerrar()
}
console.log(`Capturas de ${formato} listas. El proveedor de la ${OS} quedó con su cuenta.`)
