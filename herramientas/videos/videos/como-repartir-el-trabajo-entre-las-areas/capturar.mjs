/**
 * Las capturas de «Cómo repartir el trabajo entre las áreas», con la cuenta de
 * prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-repartir-el-trabajo-entre-las-areas/capturar.mjs horizontal
 *
 * Fuera de cámara (`sembrar.mjs`): la unidad del video queda sin etapas.
 *
 * En cámara, RR. HH. hace su trabajo de verdad (migración 20261201300000):
 * abre el código, le da su etapa a cada área con su fecha comprometida, mueve
 * la fecha de una con «Cambiar», escribe el motivo y ve de cuál a cuál se movió
 * y el historial.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { CODIGO, ETAPAS, MOTIVO, NUEVA_COMPROMETIDA, sembrar } from './sembrar.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}

const s = await sembrar()
const dia = (n) => {
  const d = new Date(`${s.hoy}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh' })
const main = pagina.locator('main')

// 1. El tablero: el menú y la fila de la unidad, todavía sin etapas.
await ir('/rrhh/tiempos-de-entrega')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Tiempos de entrega/ })
const fila = main.locator(`a[data-codigo="${CODIGO}"]`)
await fila.waitFor()
await fila.scrollIntoViewIfNeeded() // con más códigos en la demostración, la fila quedaba al pie, cortada
await tomar('01-tablero', { menu, fila })

// 2. El código sin etapas: el formulario para repartir, lleno con la primera.
await fila.click()
await pagina.waitForURL(/\/rrhh\/tiempos-de-entrega\/codigo/)
await pagina.waitForLoadState('networkidle')
const tarjeta = main.locator('#repartir')
const form = main.locator('[data-formulario-etapa="agregar"]')
async function llenar(e) {
  await form.getByLabel('Etapa').fill(e.nombre)
  await form.getByLabel('Área que la hace').selectOption({ label: e.area })
  await form.getByLabel('Empieza').fill(dia(e.empieza))
  await form.getByLabel('Fecha comprometida').fill(dia(e.comprometida))
}
await llenar(ETAPAS[0])
await tomar(
  '02-formulario',
  {
    tarjeta,
    nombre: form.getByLabel('Etapa'),
    area: form.getByLabel('Área que la hace'),
    comprometida: form.getByLabel('Fecha comprometida'),
    boton: form.getByRole('button', { name: 'Agregar etapa' }),
  },
  { arriba: tarjeta },
)

// 3. Las tres etapas, una por área.
for (const [i, e] of ETAPAS.entries()) {
  if (i > 0) await llenar(e)
  await form.getByRole('button', { name: 'Agregar etapa' }).click()
  await main.locator(`[data-etapa="${e.nombre}"]`).waitFor({ timeout: 30000 })
}
const lista = main.locator('[data-etapa]')
if ((await lista.count()) !== ETAPAS.length) throw new Error(`Se esperaban ${ETAPAS.length} etapas y salen ${await lista.count()}.`)
const habilitado = main.locator('[data-etapa="Habilitado"]')
await tomar(
  '03-repartidas',
  {
    etapas: habilitado.locator('xpath=..'),
    aviso: cenido(main.locator('[data-lo-que-paso]')),
    cambiar: habilitado.getByRole('button', { name: /Corregir o mover la fecha/ }),
  },
  { arriba: tarjeta },
)

// 4. Mover la fecha comprometida de Habilitado con «Cambiar».
const cambiar = habilitado.getByRole('button', { name: /Corregir o mover la fecha/ })
await cambiar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
await ventana.getByLabel('Fecha comprometida').fill(dia(NUEVA_COMPROMETIDA))
const motivo = ventana.getByRole('textbox', { name: 'Motivo del cambio' })
await motivo.fill(MOTIVO)
const guardar = ventana.getByRole('button', { name: 'Guardar' })
await tomar('04-ventana', { comprometida: ventana.getByLabel('Fecha comprometida'), motivo, guardar, ventana })
await guardar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
const movida = habilitado.locator('[data-fecha-movida]')
await movida.waitFor({ timeout: 30000 })
const historial = habilitado.locator('[data-historial-fechas]')
await historial.locator('summary').click()

// La base lo tiene: la primera fecha guardada, la nueva puesta y el aviso al área.
const [r] = await s.consulta(
  `select to_char(fin_plan_inicial, 'YYYY-MM-DD') as primera, to_char(fin_plan, 'YYYY-MM-DD') as fin,
          (select count(*)::int from public.notificaciones n where n.origen_id = e.id and n.titulo like 'Cambió la fecha%'
              and n.cuerpo like '%' || $2 || '%') as avisos,
          (select count(*)::int from public.codigo_etapa_cambios_de_fecha c where c.etapa_id = e.id and c.motivo = $2) as historial
     from public.codigo_etapas e where codigo_interno = $1 and nombre = 'Habilitado' and quitada_en is null`,
  [CODIGO, MOTIVO],
)
if (r.primera !== dia(ETAPAS[0].comprometida) || r.fin !== dia(NUEVA_COMPROMETIDA) || r.avisos < 1 || r.historial !== 1) {
  throw new Error(`El cambio de fecha no quedó como se esperaba: ${JSON.stringify(r)}`)
}
await tomar('05-movida', { movida: cenido(movida), historial, etapa: habilitado, cambiar }, { arriba: habilitado })

await s.cerrar()
await cerrar()
console.log(`Capturas de ${formato} listas. Código de prueba: ${CODIGO}.`)
