/**
 * Las capturas de «Cómo dar por terminada una OT sin etapas» (PR 435), con la cuenta de prueba de
 * Administración (`administracion.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-dar-por-terminada-una-ot-sin-etapas/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. Usa la OT 0006-2026 de la demostración, cuyo código no tiene
 * etapas: fuera de cámara, el supervisor de Producción reporta su 100 % (con su cuenta). En cámara,
 * Administración abre la OT, la da por terminada con su nota y abre «Deshacer el término» para
 * mostrar que pide el motivo, sin enviarlo. Se detiene si la OT ya está terminada o si alguien le
 * dio etapas a su código.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'
import { comoPuesto, OT_SIN_ETAPAS, reportarAlCien, VENTANA } from '../../scripts/ordenes-de-prueba.mjs'

const formato = formatoPedido()
const NOTA = 'Unidad revisada con el supervisor de Acabados'

const [id, estado, codigo, etapas] = enLaBaseDelBanco(
  `select o.id, o.estado, u.codigo_interno,
          (select count(*) from public.codigo_etapas e where e.codigo_interno = u.codigo_interno and e.quitada_en is null)
     from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '${OT_SIN_ETAPAS}'`,
).split('|')
if (!['APROBADA', 'PROGRAMADA', 'EN_PROCESO'].includes(estado) || etapas !== '0') {
  throw new Error(`La OT ${OT_SIN_ETAPAS} está «${estado}» y su código tiene ${etapas} etapas: rehaz el banco con preparar.sh antes de otra corrida.`)
}
// Fuera de cámara: el supervisor de Producción reporta la unidad al 100 %.
if (Number(comoPuesto('administracion', `select avance from public.ot_como_termina('${id}')`)) < 100) {
  reportarAlCien(codigo)
  console.log(`  fuera de cámara: Producción reportó el 100 % de ${codigo}`)
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'administracion',
  tapar: (p) => p.locator('[data-tapar]'),
})
// El importe de la cotización no es de la tarea; el código interno sí se ve.
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b` })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const quieto = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}

// 1. Órdenes de trabajo: la OT que ya llegó al 100 % y sigue «En proceso».
await ir('/ordenes')
const fila = pagina.locator('main tr', { hasText: OT_SIN_ETAPAS }).first()
await fila.waitFor()
await tomar(
  '01-lista',
  {
    entrada: menu.getByRole('link', { name: /^Órdenes de trabajo/ }),
    numero: cenido(fila.getByRole('link', { name: OT_SIN_ETAPAS }), { margenVertical: 2 }),
    estado: cenido(fila.getByText('En proceso', { exact: true })),
    avance: cenido(fila.getByText('100 %', { exact: true }).first().locator('xpath=ancestor::td[1]')),
  },
  { arriba: pagina.locator('main table').first() },
)

// 2. La OT: la línea dice que no termina sola, y la franja, que está por terminar.
await fila.getByRole('link', { name: OT_SIN_ETAPAS }).click()
await pagina.waitForURL(/ordenes\/[0-9a-f-]{36}/)
const franja = pagina.locator('[data-por-terminar]')
await franja.waitFor({ timeout: 30000 })
const dar = pagina.locator('[data-dar-por-terminada]').first()
await quieto()
await tomar('02-ot', {
  linea: cenido(pagina.locator('[data-estado-de-la-ot]'), { margenVertical: -4 }),
  franja: cenido(franja),
  dar,
})

// 3. La ventana, con su nota.
await dar.click()
const v = pagina.locator(VENTANA)
await v.waitFor()
const nota = v.locator('#nota-del-termino')
await nota.fill(NOTA)
await quieto()
const enviar = v.getByRole('button', { name: 'Dar por terminada' })
await tomar('03-ventana', {
  dice: cenido(v.getByText(/^El taller lleva reportado/)),
  nota: nota.locator('xpath=ancestor::div[contains(@class,"space-y")][1]'),
  enviar,
})

// 4. Terminada, con la nota a la vista.
await enviar.click()
await v.waitFor({ state: 'detached', timeout: 30000 })
const anotada = pagina.locator('[data-nota-del-termino]')
await anotada.waitFor({ timeout: 30000 })
const deshacer = pagina.locator('[data-deshacer-el-termino]')
await deshacer.waitFor()
await quieto()
await tomar('04-terminada', {
  estado: cenido(pagina.locator('main').getByText('Terminada', { exact: true }).first()),
  nota: cenido(anotada),
  deshacer,
})

// 5. «Deshacer el término» pide el motivo. No se envía.
await deshacer.click()
await v.waitFor()
await quieto()
await tomar('05-deshacer', {
  motivo: v.locator('#motivo-de-deshacer').locator('xpath=ancestor::div[contains(@class,"space-y")][1]'),
  ventana: cenido(v),
})

await cerrar()
console.log(`Capturas de ${formato} listas. Administración dio por terminada la OT ${OT_SIN_ETAPAS}.`)
