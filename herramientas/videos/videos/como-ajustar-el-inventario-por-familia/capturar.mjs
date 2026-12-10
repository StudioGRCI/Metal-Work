/**
 * Las capturas de «Cómo ajustar el inventario por familia», con la cuenta de
 * prueba de Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ajustar-el-inventario-por-familia/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. La pantalla es la del PR 362 (inventario por
 * familia, entrega 2): Almacén deja el Excel, entra por familia, filtra por
 * subfamilia, sube o baja lo que contó y guarda todo junto, diciendo qué pasó.
 *
 * Fuera de cámara, el banco recibe un ingreso de cuatro pinturas (la
 * demostración no trae pintura en almacén). En cámara, Almacén cuenta: el
 * blanco tiene uno menos y el negro uno más, y lo guarda como «Conteo».
 * Después clasifica la BASE AL ACEITE en PINTURA y mira «Cambios». Deja el
 * banco con esos movimientos: rehacerlo antes de otra corrida.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const FAMILIA = 'PINTURAS Y QUIMICOS'
const SUBFAMILIA = 'PINTURA'
/** Lo que hay en el estante antes del video, en galones. */
const PINTURAS = [
  { codigo: 'PQ-PT-LQ-GL-00006', nombre: 'PINTURA GLOSS X3 - BLANCO', hay: 6 },
  { codigo: 'PQ-PT-LQ-GL-00004', nombre: 'PINTURA GLOSS X3 - NEGRO', hay: 3 },
  { codigo: 'PQ-PT-LQ-GL-00005', nombre: 'PINTURA GLOSS X3 - GRIS CLARO', hay: 4 },
  { codigo: 'PQ-PT-LQ-GL-00001', nombre: 'PINTURA GLOSS X3-AZUL ULTRAMAR', hay: 2 },
]
const [BLANCO, NEGRO] = PINTURAS
const NEGRO_CONTADO = NEGRO.hay + 1
const SIN_CLASIFICAR = 'BASE AL ACEITE'

// Fuera de cámara: la pintura que ya estaba en el estante, como un ingreso del banco.
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
let familiaId
try {
  const { rows: [f] } = await base.query('select id::text from public.categorias_material where nombre = $1', [FAMILIA])
  if (!f) throw new Error(`No está la familia ${FAMILIA} en el banco.`)
  familiaId = f.id
  for (const p of PINTURAS) {
    const { rows: [m] } = await base.query(
      `select m.id::text, coalesce((select sum(case when tipo = 'INGRESO' then cantidad else -cantidad end) from public.movimientos_materiales where material_id = m.id), 0)::numeric as hay
         from public.materiales m where m.codigo = $1`,
      [p.codigo],
    )
    if (!m) throw new Error(`No está el material ${p.codigo} en el banco.`)
    if (Number(m.hay) === p.hay) continue
    if (Number(m.hay) !== 0) throw new Error(`${p.codigo} ya tiene otro saldo: rehaz el banco con preparar.sh.`)
    await base.query(
      `insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
       select gen_random_uuid(), 'INGRESO', $1::uuid, $2, 'INGRESO_GENERAL', 'Conteo del banco', u.id from public.usuarios u where u.correo = 'almacen.local@metalwork.test'`,
      [m.id, p.hay],
    )
  }
} finally {
  await base.end()
}

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'almacen',
  // «GRIS 3.8L» del kit epóxico: a medio fundido la revisión lo lee como el monto «3.81».
  tapar: (p) => p.locator('main :not(:has(*))').filter({ hasText: /\d\.\dL\b/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const titulo = pagina.locator('main h1')

// 1. Las familias, en tarjetas.
await ir('/almacen/inventario')
const tarjeta = pagina.locator('main a', { hasText: FAMILIA }).first()
await tomar('01-familias', { entrada: menu.getByRole('link', { name: 'Inventario por familia' }), familia: tarjeta }, { arriba: titulo })

// 2. Dentro de la familia, la subfamilia y lo que se quiere ver.
await tarjeta.click()
await pagina.waitForURL(/familia=/)
await pagina.waitForLoadState('networkidle')
const chip = pagina.locator('main a, main button').filter({ hasText: new RegExp(`^${SUBFAMILIA} \\(\\d+\\)$`) }).first()
await chip.click()
await pagina.waitForLoadState('networkidle')
const fila = (nombre) => pagina.locator('main tr', { hasText: nombre }).filter({ has: pagina.getByLabel(`Cantidad de ${nombre}`, { exact: false }) }).first()
await fila(BLANCO.nombre).waitFor()
const mostrar = pagina.getByText('Mostrar', { exact: true }).locator('xpath=..')
await tomar('02-subfamilia', { subfamilia: chip, mostrar }, { arriba: titulo })

// 3. El conteo: el blanco con uno menos, el negro escrito.
const blanco = fila(BLANCO.nombre)
const tabla = pagina.locator('main table').first()
const negro = fila(NEGRO.nombre)
await tomar('03-fila', { fila: blanco, saldo: cenido(blanco.getByText(`${BLANCO.hay}`, { exact: true }).first()) }, { arriba: tabla })
await pagina.getByRole('button', { name: `Bajar 1 de ${BLANCO.nombre}` }).click()
const campoNegro = pagina.getByLabel(`Cantidad de ${NEGRO.nombre}`, { exact: false })
await campoNegro.fill(String(NEGRO_CONTADO))
await campoNegro.blur()
const cuenta = pagina.locator('[data-cuenta-cambios="2"]')
await cuenta.waitFor()
await tomar(
  '04-ajuste',
  { bajar: pagina.getByRole('button', { name: `Bajar 1 de ${BLANCO.nombre}` }), campo: campoNegro, cuenta },
  { arriba: tabla },
)

// 4. Guardar pide qué pasó.
const guardar = pagina.getByRole('button', { name: 'Guardar', exact: true })
await tomar('05-barra', { cuenta, guardar }, { arriba: tabla })
await guardar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const conteo = ventana.locator('label', { hasText: 'Conteo' })
await conteo.click()
await ventana.getByLabel('Nota').fill('Conteo del estante de pinturas.')
await tomar('06-que-paso', { resumen: ventana.locator('[data-resumen-cambios]'), clases: ventana.locator('fieldset'), conteo })
await ventana.getByRole('button', { name: 'Guardar en el kardex' }).click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const listo = pagina.locator('main [role="status"]').filter({ hasText: /\S/ })
await listo.waitFor({ timeout: 20000 })
await tomar('07-guardado', { listo, negro: cenido(negro.getByText(`${NEGRO_CONTADO}`, { exact: true }).first()) }, { arriba: titulo })

// 5. Clasificar lo que no tiene subfamilia.
await ir(`/almacen/inventario?familia=${familiaId}&clasificar=1`)
const sinClasificar = pagina.locator('main tr', { hasText: SIN_CLASIFICAR }).first()
await sinClasificar.waitFor()
const selector = pagina.getByLabel(`Subfamilia de ${SIN_CLASIFICAR}`)
await selector.selectOption({ label: SUBFAMILIA })
const clasificar = sinClasificar.getByRole('button', { name: 'Clasificar' })
await tomar('08-clasificar', { selector, clasificar }, { arriba: sinClasificar })
await clasificar.click()
await pagina.waitForLoadState('networkidle')
await sinClasificar.getByRole('button', { name: 'Cambiar' }).waitFor({ timeout: 20000 })

// 6. «Cambios»: lo guardado, con qué pasó, quién y cuándo.
await ir(`/almacen/inventario?vista=cambios&familia=${familiaId}`)
const lote = pagina.locator('main').getByText('Conteo', { exact: false }).first()
await lote.waitFor()
await tomar('09-cambios', { pestana: pagina.getByRole('link', { name: 'Cambios' }), lote: cenido(lote) }, { arriba: titulo })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén contó ${BLANCO.nombre} y ${NEGRO.nombre} y clasificó ${SIN_CLASIFICAR}.`)
