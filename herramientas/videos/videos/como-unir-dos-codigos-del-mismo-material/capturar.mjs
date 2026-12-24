/**
 * Las capturas de «Cómo unir dos códigos del mismo material», con la cuenta de prueba de Almacén
 * (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-unir-dos-codigos-del-mismo-material/capturar.mjs horizontal
 *
 * PR 412: la pestaña «Repetidos» del Inventario por familia. Los pares los trae el catálogo del banco.
 * Fuera de cámara (`scripts/almacen-de-prueba.mjs`): el saldo de los cuatro materiales, un proveedor de la
 * demostración y una foto dibujada de cada uno, que pone Almacén con su cuenta. En cámara, Almacén une los
 * trinquetes (6 y 4, que contados son 10) y deja las bisagras como distintas. Deja el banco con las dos
 * decisiones: rehacerlo antes de otra corrida.
 */
import { abrir, cenido, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { materialDelBanco, ponerFotos, proveedorDe, proveedoresDePrueba, VENTANA, yaHabia } from '../../scripts/almacen-de-prueba.mjs'

const formato = formatoPedido()
const QUEDA = 'AE-AL-00020' // TRINQUETES DE BRONCE
const SE_UNE = 'AE-AL-00009' // TRINKETES
const CON_ALETA = 'CI-AL-00015'
const SIN_ALETA = 'CI-AL-00007'
const HAY = { [QUEDA]: 6, [SE_UNE]: 4, [CON_ALETA]: 12, [SIN_ALETA]: 8 }
const CONTADOS = HAY[QUEDA] + HAY[SE_UNE]

// Fuera de cámara: lo que hay de cada uno, a quién se le compra y su foto.
proveedoresDePrueba()
for (const [codigo, cuanto] of Object.entries(HAY)) {
  const m = materialDelBanco(codigo)
  if (!m.activo) throw new Error(`${codigo} ya no está en el catálogo: rehacer el banco antes de capturar.`)
  if (m.saldo !== 0 && m.saldo !== cuanto) throw new Error(`${codigo} ya tiene otro saldo: rehacer el banco antes de capturar.`)
  if (m.saldo === 0) yaHabia(m, cuanto)
  proveedorDe(m)
}
// Un trinquete: la placa, la rueda con sus dientes y la uña que la frena.
const TRINQUETE = (giro) => {
  const dientes = Array.from({ length: 12 }, (_, i) => `<path d="M283 92l34 0-6 40-22 0z" transform="rotate(${i * 30} 300 225)" fill="#d0a455" stroke="#6f4f1c" stroke-width="6"/>`).join('')
  return `<g transform="rotate(${giro} 300 225)"><rect x="110" y="318" width="380" height="62" rx="10" fill="#b98a3c" stroke="#6f4f1c" stroke-width="8"/>${dientes}<circle cx="300" cy="225" r="104" fill="#d0a455" stroke="#6f4f1c" stroke-width="8"/><circle cx="300" cy="225" r="34" fill="#eef1f4" stroke="#6f4f1c" stroke-width="8"/><path d="M450 330l-22-150-58 28z" fill="#8a6428" stroke="#6f4f1c" stroke-width="8"/></g>`
}
const BISAGRA = (aleta) => `${aleta ? '<rect x="120" y="120" width="150" height="210" rx="8" fill="#aeb6bf" stroke="#4d5661" stroke-width="8"/><rect x="330" y="120" width="150" height="210" rx="8" fill="#aeb6bf" stroke="#4d5661" stroke-width="8"/>' : ''}<rect x="268" y="80" width="64" height="140" rx="14" fill="#7d8791" stroke="#4d5661" stroke-width="8"/><rect x="268" y="228" width="64" height="140" rx="14" fill="#7d8791" stroke="#4d5661" stroke-width="8"/>`
await ponerFotos(formato, { [QUEDA]: TRINQUETE(0), [SE_UNE]: TRINQUETE(-12), [CON_ALETA]: BISAGRA(true), [SIN_ALETA]: BISAGRA(false) })

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'almacen',
  // En «Ya revisados», el número de serie de una máquina del catálogo se leería como un DNI.
  tapar: (p) => p.locator('[data-revisado] p').filter({ hasText: /\d{6}/ }),
})
const principal = pagina.locator('main')
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const v = pagina.locator(VENTANA)
const lasFotosCargaron = () =>
  pagina.waitForFunction(() => {
    const fotos = [...document.querySelectorAll('[data-foto-material="con"] img')].filter((img) => img.getBoundingClientRect().top < innerHeight)
    return fotos.length > 0 && fotos.every((img) => img.complete && img.naturalWidth > 0)
  })

// 1. Inventario por familia › «Repetidos».
await ir('/almacen/inventario')
const pestana = principal.getByRole('link', { name: /^Repetidos/ }).first()
await tomar('01-entrada', { entrada: menu.getByRole('link', { name: 'Inventario por familia' }), pestana }, { arriba: principal.locator('h1') })

// 2. El par, uno al lado del otro.
await pestana.click()
await pagina.waitForURL(/vista=repetidos/)
await pagina.waitForLoadState('networkidle')
const trinquetes = principal.locator(`li[data-par="${QUEDA}|${SE_UNE}"]`)
await trinquetes.scrollIntoViewIfNeeded()
await lasFotosCargaron()
const lado = (par, codigo) => cenido(par.locator(`[data-lado="${codigo}"]`))
await pagina.mouse.move(0, 0)
await tomar(
  '02-par',
  { queda: lado(trinquetes, QUEDA), seUne: lado(trinquetes, SE_UNE), mismo: trinquetes.locator('[data-son-el-mismo]') },
  { arriba: trinquetes },
)

// 3. La ventana: qué código queda y cuánto hay en total.
await trinquetes.locator('[data-son-el-mismo]').click()
await v.waitFor()
const total = v.locator('input[name="total"]')
await total.fill(String(CONTADOS))
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('03-ventana', {
  titulo: cenido(v.locator('h2').first()),
  noSeBorra: cenido(v.getByText(/no se borra nada/).first()),
  codigo: v.locator('fieldset').first(),
  total: v.locator('div:has(> input[name="total"])').last(),
  pista: cenido(v.getByText(/cuenta lo que hay/).first()),
  unir: v.getByRole('button', { name: 'Unir los dos' }),
})

// 4. Unidos: en su sitio queda lo que pasó.
await v.getByRole('button', { name: 'Unir los dos' }).click()
await v.waitFor({ state: 'hidden', timeout: 30000 })
const hecho = principal.locator(`li[data-par="${QUEDA}|${SE_UNE}"][data-hecho]`)
await hecho.waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await pagina.mouse.move(0, 0)
await tomar('04-unido', { hecho: cenido(hecho), pestana: principal.getByRole('link', { name: /^Repetidos/ }).first() }, { arriba: principal.locator('h1') })

// 5. Otro par, que se parece pero no es el mismo.
const bisagras = principal.locator(`li[data-par="${CON_ALETA}|${SIN_ALETA}"]`)
await bisagras.scrollIntoViewIfNeeded()
await lasFotosCargaron()
const distintos = bisagras.locator('[data-son-distintos]')
await tomar(
  '05-distintos',
  { con: lado(bisagras, CON_ALETA), sin: lado(bisagras, SIN_ALETA), nota: cenido(bisagras.getByText(/^Antes de decidir/)), distintos },
  { arriba: bisagras },
)
await distintos.click()
await principal.locator(`li[data-par="${CON_ALETA}|${SIN_ALETA}"][data-hecho]`).waitFor({ timeout: 30000 })
await pagina.waitForLoadState('networkidle')

// 6. «Ya revisados»: las dos decisiones, con quién y cuándo.
await ir('/almacen/inventario?vista=repetidos')
const revisados = principal.locator('details', { has: pagina.locator('[data-ya-revisados]') })
if (!(await revisados.evaluate((e) => e.open))) await revisados.locator('summary').click()
const linea = (clase, codigo) => revisados.locator(`[data-revisado="${clase}"]`, { hasText: codigo }).first()
await linea('distintos', SIN_ALETA).waitFor()
await pagina.mouse.move(0, 0)
await tomar(
  '06-revisados',
  {
    unido: cenido(linea('unido', SE_UNE).locator('div').first()),
    distinto: cenido(linea('distintos', SIN_ALETA).locator('div').first()),
    volver: linea('distintos', SIN_ALETA).getByRole('button', { name: /^Volver a revisar/ }),
  },
  { arriba: revisados },
)

// 7. En el inventario queda un solo código, con lo contado.
await ir(`/almacen/inventario?q=${encodeURIComponent('trinquetes de bronce')}`)
const unico = principal.locator(`tr[data-material="${QUEDA}"]`)
await unico.waitFor()
await lasFotosCargaron()
await tomar('07-uno-solo', { material: cenido(unico.locator('td').first()), saldo: cenido(unico.getByText(new RegExp(`^${CONTADOS}\\s*UND$`)).first()) }, { arriba: principal.locator('h1') })

await cerrar()
console.log(`Capturas de ${formato} listas. Almacén unió ${SE_UNE} a ${QUEDA} y dejó distintas ${CON_ALETA} y ${SIN_ALETA}.`)
