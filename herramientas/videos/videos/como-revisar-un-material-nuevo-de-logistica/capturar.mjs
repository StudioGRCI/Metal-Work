/**
 * Las capturas de «Cómo revisar un material nuevo de Logística», con la cuenta de prueba de
 * Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-revisar-un-material-nuevo-de-logistica/capturar.mjs horizontal
 *
 * Va después de `como-comprar-un-material-que-no-esta-en-el-catalogo`, sobre el mismo banco: la
 * lona que Logística dio de alta en ese video es la que aquí se corrige. Si no está (banco
 * recién preparado), se da de alta aquí mismo, fuera de cámara. Logística da de alta además,
 * fuera de cámara y con su botón «Nuevo material», otros dos: una cinta que está bien y un
 * disco que ya estaba en el catálogo con otro nombre. Almacén enseña las tres salidas:
 * «Confirmar tal cual», «Corregir» y «Ya está en el catálogo».
 *
 * Los materiales son inventados; el código que Almacén escribe, también. El código provisional
 * que pone el sistema sale borroso: son letras y cifras al azar, y la revisión las lee como un DNI.
 */
import { abrir, cerrar, entrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const LONA = { nombre: 'Lona impermeable para furgón', categoria: 'Accesorios', unidad: 'M · Metro' }
const CINTA = { nombre: 'Cinta reflectiva para carrocería', categoria: 'Accesorios', unidad: 'ROLLO · Rollo' }
const DISCO = { nombre: 'Disco de corte de 7 pulgadas', categoria: 'Consumibles', unidad: 'UND · Unidad' }
const CODIGO_DE_LA_HOJA = 'AE-AL-00022'
const YA_EXISTIA = 'Disco de corte 7" x 1/8"'

// Fuera de cámara: Logística da de alta lo que Almacén va a revisar.
{
  const logistica = await entrar('logistica', formato)
  await logistica.ir('/compras/ordenes')
  for (const m of [LONA, CINTA, DISCO]) {
    await logistica.pagina.getByRole('button', { name: 'Nuevo material' }).click()
    const ventana = logistica.pagina.getByRole('dialog', { name: 'Material nuevo' })
    await ventana.waitFor()
    await ventana.getByLabel('Nombre').fill(m.nombre)
    await ventana.getByLabel('Categoría').selectOption({ label: m.categoria })
    await ventana.getByLabel('Unidad').selectOption({ label: m.unidad })
    await ventana.getByRole('button', { name: 'Dar de alta el material' }).click()
    await ventana.waitFor({ state: 'detached', timeout: 20000 })
    // «quedó en el catálogo» o «ya estaba en el catálogo» (la lona del video anterior): las dos valen.
    await logistica.pagina.getByRole('status').filter({ hasText: m.nombre }).waitFor({ timeout: 20000 })
  }
  await logistica.contexto.close()
}

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'almacen',
  // Fuera de la tarjeta, la medida «5/8» de un perno se lee «S/8» y un decimal como un importe.
  tapar: (p) =>
    p
      .locator('main :not(:has(*))')
      .filter({ hasText: /[5S]\/\s?\d|\d\.\d{2}/ })
      .and(p.locator(':not(#materiales-por-revisar *)'))
      .or(p.locator('[data-tapar]')),
})
// El código provisional es letras y cifras al azar: ocho cifras seguidas se leen como un DNI. Sale borroso.
const tomar = tapando(pagina, tomarEntera, { patron: 'PROV-[0-9A-F]{6,}' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const tarjeta = pagina.locator('#materiales-por-revisar')
const bloque = (nombre) => tarjeta.locator('section', { has: pagina.getByRole('heading', { name: nombre, exact: true }) })
// El decidido se queda en su sitio y lo dice ahí mismo: cada bloque, su aviso.
const aviso = (dentro) => dentro.getByRole('status')

// 1. El Kardex: la tarjeta «Materiales por revisar», con los tres que dio de alta Logística.
await ir('/almacen/kardex')
await tarjeta.waitFor()
for (const m of [LONA, CINTA, DISCO]) await bloque(m.nombre).waitFor()
const titulo = tarjeta.getByRole('heading', { name: /^Materiales por revisar/ })
await tomar('01-kardex', { entrada: menu.getByRole('link', { name: 'Kardex' }), titulo, tarjeta: bloque(CINTA.nombre) }, { arriba: tarjeta })

// 2. La cinta está bien: «Confirmar tal cual».
const cinta = bloque(CINTA.nombre)
const confirmar = cinta.getByRole('button', { name: 'Confirmar tal cual' })
await tomar('02-esta-bien', { datos: cinta.locator('dl'), confirmar, bloque: cinta }, { arriba: tarjeta })
await confirmar.click()
await aviso(cinta).filter({ hasText: 'confirmado' }).waitFor({ timeout: 20000 })
await confirmar.waitFor({ state: 'detached', timeout: 20000 })
await tomar('03-confirmado', { aviso: aviso(cinta), tarjeta: cinta }, { arriba: tarjeta })

// 3. La lona: «Corregir», con el código de la hoja de almacén.
const lona = bloque(LONA.nombre)
const corregir = lona.getByRole('button', { name: 'Corregir' })
await tomar('04-corregir', { corregir, bloque: lona }, { arriba: tarjeta })
await corregir.click()
const codigo = lona.getByRole('textbox', { name: /^Código/ })
await codigo.fill(CODIGO_DE_LA_HOJA)
await codigo.blur()
const guardar = lona.getByRole('button', { name: 'Guardar y confirmar' })
await tomar('05-codigo', { codigo, unidad: lona.getByRole('combobox', { name: /^Unidad/ }), guardar, bloque: lona }, { arriba: tarjeta })
await guardar.click()
await aviso(lona).filter({ hasText: LONA.nombre }).waitFor({ timeout: 20000 })
await guardar.waitFor({ state: 'detached', timeout: 20000 })

// 4. El disco ya estaba en el catálogo con otro nombre: «Ya está en el catálogo».
const disco = bloque(DISCO.nombre)
const yaEsta = disco.getByRole('button', { name: 'Ya está en el catálogo' })
await tomar('06-ya-esta', { yaEsta, bloque: disco }, { arriba: tarjeta })
await yaEsta.click()
const elegir = disco.getByRole('combobox')
await elegir.click()
await disco.getByRole('searchbox').fill('disco de corte')
const opcion = pagina.getByRole('option', { name: new RegExp(`^${YA_EXISTIA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first()
await opcion.waitFor()
await tomar('07-buscar', { opcion, elegir }, { arriba: tarjeta })
await opcion.click()
const unir = disco.getByRole('button', { name: 'Unir al del catálogo' })
await tomar('08-unir', { elegir, unir, bloque: disco }, { arriba: tarjeta })
await unir.click()
await aviso(disco).filter({ hasText: 'unido' }).waitFor({ timeout: 20000 })
await unir.waitFor({ state: 'detached', timeout: 20000 })

// 5. Nada por revisar: al volver a entrar, los decididos ya no están.
await tarjeta.getByText('Nada por revisar').waitFor({ timeout: 20000 })
await ir('/almacen/kardex')
await tomar('09-nada', { vacio: tarjeta.getByText('Nada por revisar'), tarjeta }, { arriba: tarjeta })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén confirmó «${CINTA.nombre}», corrigió «${LONA.nombre}» y unió «${DISCO.nombre}».`)
