/**
 * Las capturas de «Cómo ajustar el inventario por familia», con la cuenta de
 * prueba de Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-ajustar-el-inventario-por-familia/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. La pantalla es la del PR 412 (el inventario
 * abre con los materiales que tienen foto y cada uno dice su proveedor):
 * Almacén deja el Excel, entra por familia, filtra por subfamilia, sube o baja
 * lo que contó y guarda todo junto, diciendo qué pasó.
 *
 * Fuera de cámara, el banco recibe un ingreso de cuatro pinturas (la
 * demostración no trae pintura en almacén), su proveedor pasa a ser el de la
 * demostración (el catálogo trae el nombre real) y Almacén les pone a algunos
 * materiales una foto dibujada aquí (nunca una real), con su cuenta y en la
 * misma pantalla. En cámara, Almacén cuenta: el blanco tiene uno menos y el
 * negro uno más, y lo guarda como «Conteo». Después clasifica la BASE AL ACEITE
 * en PINTURA y mira «Cambios». Deja el banco con todo eso: rehacerlo antes de
 * otra corrida.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, entrar, formatoPedido } from '../../scripts/captura.mjs'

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
/** El de la demostración, inventado: el catálogo trae el nombre real de cada proveedor. */
const PROVEEDOR = 'PINTURAS Y RECUBRIMIENTOS DEL NORTE S.A.'
/** Quién tiene foto, con el color de su dibujo. Los demás de la familia quedan en «Falta la foto». */
const CON_FOTO = [
  { codigo: BLANCO.codigo, color: '#f7f7f4' },
  { codigo: NEGRO.codigo, color: '#22262b' },
  { codigo: 'PQ-PT-LQ-GL-00005', color: '#b9bec4' },
  { codigo: 'PQ-PT-LQ-GL-00001', color: '#1d3f9b' },
  { codigo: 'PQ-PT-LQ-GL-00003', color: '#c8321f' },
  { codigo: 'PQ-PT-LQ-GL-00008', color: '#f2b705' },
  { codigo: 'PQ-PT-LQ-TH-00001', color: '#8fb7c9' },
  { codigo: 'PQ-AL-00002', color: '#8a5a3c' },
]
/** Otras familias, para que la entrada se vea como la de Almacén: con varias que ya tienen alguna. */
const OTRAS_FAMILIAS = 5

// Fuera de cámara: la pintura que ya estaba en el estante, como un ingreso del banco.
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
let familiaId
let deOtras
try {
  const { rows: [f] } = await base.query('select id::text from public.categorias_material where nombre = $1', [FAMILIA])
  if (!f) throw new Error(`No está la familia ${FAMILIA} en el banco.`)
  familiaId = f.id
  await base.query(
    `update public.catalogo_almacen_fuente f set proveedor_original = $1
       from public.materiales m where m.id = f.material_id and nullif(btrim(f.proveedor_original), '') is not null`,
    [PROVEEDOR],
  )
  const { rows } = await base.query(
    `select distinct on (c.nombre) c.id::text as familia, m.codigo
       from public.categorias_material c join public.materiales m on m.categoria_id = c.id and m.activo and not m.de_oficina
      where c.nombre <> $1 order by c.nombre, m.codigo limit $2`,
    [FAMILIA, OTRAS_FAMILIAS],
  )
  deOtras = rows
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

// Fuera de cámara: Almacén pone las fotos desde la fila de cada material, como en un día cualquiera.
{
  const { pagina, contexto, ir } = await entrar('almacen', formato)
  const lienzo = await contexto.newPage()
  await lienzo.setViewportSize({ width: 600, height: 450 })
  const balde = (color) =>
    `<path d="M185 130h230l-22 240H207z" fill="#dfe3e8" stroke="#59626e" stroke-width="8"/><ellipse cx="300" cy="130" rx="115" ry="28" fill="${color}" stroke="#59626e" stroke-width="8"/><path d="M196 195h208l-11 112H207z" fill="${color}" stroke="#59626e" stroke-width="4"/>`
  const caja = '<path d="M150 170l150-60 150 60v150l-150 60-150-60z" fill="#d9b98a" stroke="#8a6a3e" stroke-width="8"/><path d="M150 170l150 60 150-60M300 230v150" fill="none" stroke="#8a6a3e" stroke-width="8"/>'
  async function dibujar(dibujo) {
    await lienzo.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" style="display:block"><rect width="600" height="450" fill="#eef1f4"/>${dibujo}</svg></body>`)
    return lienzo.screenshot({ type: 'jpeg', quality: 88 })
  }
  async function ponerFoto(codigo, dibujo) {
    const fila = pagina.locator(`tr[data-material="${codigo}"]`)
    const sinFoto = fila.locator('[data-foto-material="sin"]')
    await sinFoto.click()
    const ventana = pagina.getByRole('dialog')
    await ventana.locator('input[type="file"]:not([capture])').setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await dibujar(dibujo) })
    await ventana.getByRole('button', { name: 'Guardar la foto' }).and(pagina.locator(':enabled')).click({ timeout: 30000 })
    await ventana.waitFor({ state: 'detached', timeout: 20000 })
    await fila.locator('[data-foto-material="con"]').waitFor({ timeout: 20000 })
  }
  await ir(`/almacen/inventario?familia=${familiaId}&ver=todo`)
  for (const { codigo, color } of CON_FOTO) await ponerFoto(codigo, balde(color))
  for (const { familia, codigo } of deOtras) {
    await ir(`/almacen/inventario?familia=${familia}&ver=todo`)
    await ponerFoto(codigo, caja)
  }
  await contexto.close()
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

// 2. La familia abre con los que tienen foto; los demás, en «Falta la foto».
await tarjeta.click()
await pagina.waitForURL(/familia=/)
await pagina.waitForLoadState('networkidle')
const pastilla = (texto) => pagina.locator('main a').filter({ hasText: new RegExp(`^${texto} \\(\\d+\\)$`) }).first()
const lasFotosCargaron = () =>
  pagina.waitForFunction(() => {
    const fotos = [...document.querySelectorAll('[data-foto-material="con"] img')].filter((img) => img.getBoundingClientRect().top < innerHeight)
    return fotos.length > 0 && fotos.every((img) => img.complete && img.naturalWidth > 0)
  })
await lasFotosCargaron()
await tomar('02-familia', { conFoto: pastilla('Con foto'), faltaLaFoto: pastilla('Falta la foto'), todo: pastilla('Todo') }, { arriba: titulo })

// 3. La subfamilia y lo que se quiere ver.
const chip = pastilla(SUBFAMILIA)
await chip.click()
await pagina.waitForURL(/sub=/)
await pagina.waitForLoadState('networkidle')
const fila = (nombre) => pagina.locator('main tr', { hasText: nombre }).filter({ has: pagina.getByLabel(`Cantidad de ${nombre}`, { exact: false }) }).first()
await fila(BLANCO.nombre).waitFor()
await lasFotosCargaron()
await tomar('03-subfamilia', { subfamilia: chip, minimo: pastilla('Bajo el mínimo') }, { arriba: titulo })

// 4. El conteo: el blanco con uno menos, el negro escrito.
const blanco = fila(BLANCO.nombre)
const tabla = pagina.locator('main table').first()
const negro = fila(NEGRO.nombre)
/** «6 GAL», la cifra de «En almacén»: el número solo también está en «Libre». */
const enAlmacen = (suFila, cuanto) => suFila.getByText(new RegExp(`^${cuanto}\\s*GAL$`)).first()
await tomar(
  '04-fila',
  { fila: blanco, saldo: cenido(enAlmacen(blanco, BLANCO.hay)), proveedor: cenido(blanco.locator('[data-proveedor]')) },
  { arriba: tabla },
)
await pagina.getByRole('button', { name: `Bajar 1 de ${BLANCO.nombre}` }).click()
const campoNegro = pagina.getByLabel(`Cantidad de ${NEGRO.nombre}`, { exact: false })
await campoNegro.fill(String(NEGRO_CONTADO))
await campoNegro.blur()
const cuenta = pagina.locator('[data-cuenta-cambios="2"]')
await cuenta.waitFor()
await tomar(
  '05-ajuste',
  { bajar: pagina.getByRole('button', { name: `Bajar 1 de ${BLANCO.nombre}` }), campo: campoNegro, cuenta },
  { arriba: tabla },
)

// 5. Guardar pide qué pasó.
const guardar = pagina.getByRole('button', { name: 'Guardar', exact: true })
await tomar('06-barra', { cuenta, guardar }, { arriba: tabla })
await guardar.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const conteo = ventana.locator('label', { hasText: 'Conteo' })
await conteo.click()
await ventana.getByLabel('Nota').fill('Conteo del estante de pinturas.')
await tomar('07-que-paso', { resumen: ventana.locator('[data-resumen-cambios]'), clases: ventana.locator('fieldset'), conteo })
await ventana.getByRole('button', { name: 'Guardar en el kardex' }).click()
await ventana.waitFor({ state: 'detached', timeout: 20000 })
const listo = pagina.locator('main [role="status"]').filter({ hasText: /\S/ })
await listo.waitFor({ timeout: 20000 })
await tomar('08-guardado', { listo, negro: cenido(enAlmacen(negro, NEGRO_CONTADO)) }, { arriba: titulo })

// 6. Clasificar lo que no tiene subfamilia.
await ir(`/almacen/inventario?familia=${familiaId}&clasificar=1`)
const sinClasificar = pagina.locator('main tr', { hasText: SIN_CLASIFICAR }).first()
await sinClasificar.waitFor()
const selector = pagina.getByLabel(`Subfamilia de ${SIN_CLASIFICAR}`)
await selector.selectOption({ label: SUBFAMILIA })
const clasificar = sinClasificar.getByRole('button', { name: 'Clasificar' })
await tomar('09-clasificar', { selector, clasificar }, { arriba: sinClasificar })
await clasificar.click()
await pagina.waitForLoadState('networkidle')
await sinClasificar.getByRole('button', { name: 'Cambiar' }).waitFor({ timeout: 20000 })

// 7. «Cambios»: lo guardado, con qué pasó, quién y cuándo.
await ir(`/almacen/inventario?vista=cambios&familia=${familiaId}`)
const lote = pagina.locator('main').getByText('Conteo', { exact: false }).first()
await lote.waitFor()
await tomar('10-cambios', { pestana: pagina.getByRole('link', { name: 'Cambios' }), lote: cenido(lote) }, { arriba: titulo })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén contó ${BLANCO.nombre} y ${NEGRO.nombre} y clasificó ${SIN_CLASIFICAR}.`)
