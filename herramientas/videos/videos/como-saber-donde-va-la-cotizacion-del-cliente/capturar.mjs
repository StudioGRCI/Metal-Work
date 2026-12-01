/**
 * Las capturas de «Cómo saber dónde va la cotización del cliente», con la
 * cuenta de prueba de Ventas (`ventas.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-saber-donde-va-la-cotizacion-del-cliente/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado y, sobre él, `como-aprobar-o-rechazar-una-cotizacion`
 * y `como-subir-la-correccion-de-una-cotizacion`: este parte de sus dos
 * cotizaciones INVENTADAS, la 9001-2026 aprobada y la 9002-2026 corregida, que
 * espera a Gerencia.
 *
 * Fuera de cámara, Administración carga la OT de la 9001-2026 con su código y
 * su fecha de entrega (inventados). En cámara, Ventas ve en el recorrido de
 * cada cotización quién la tiene y desde cuándo, y en la ficha del cliente cómo
 * va su unidad y para cuándo se prometió.
 *
 * La ficha del cliente de demostración trae su RUC, sus teléfonos y sus
 * correos: van tapados en todas las capturas. Las listas de cotizaciones se
 * abren buscando el número: no sale ninguna otra ni su monto.
 */
import { abrir, cenido, cerrar, entrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CLIENTE = 'TRANSPORTES ANDINOS S.A.C.' // de los datos de demostración del banco
const MONEDA = 'USD'
const APROBADA = { numero: '9001-2026', total: 52000 }
const CORREGIDA = { numero: '9002-2026', total: 48500 }
const OT = { numero: '9201-2026', codigo: 'PLA_SR_O3_12_26/901', entrega: '15 de marzo de 2027' }

const archivoOrden = {
  name: `OT ${OT.numero}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([
    `ORDEN DE TRABAJO N ${OT.numero}`,
    `CLIENTE: ${CLIENTE}`,
    'PRODUCTO: SEMIRREMOLQUE PLATAFORMA 3 EJES',
    `FECHA DE ENTREGA DE LA UNIDAD: ${OT.entrega}`,
    'Documento de prueba del banco local de Metal Work.',
  ]),
}

// Fuera de cámara: Administración carga la OT de la aprobada (si no la cargó ya una corrida anterior).
{
  const administracion = await entrar('administracion')
  await administracion.ir(`/cotizaciones/pdf?q=${APROBADA.numero}`)
  const suya = administracion.pagina.locator('li[id]', { hasText: APROBADA.numero }).first()
  await suya.waitFor()
  const cargar = suya.getByRole('button', { name: /^(Dar código y cargar la OT|Cargar la OT)/ })
  if (await cargar.count()) {
    await cargar.first().click()
    const carga = administracion.pagina.getByRole('dialog')
    await carga.waitFor()
    await carga.locator('input[type="file"]').setInputFiles(archivoOrden)
    await carga.getByText(/Datos leídos del PDF|No se reconocieron|No se pudo leer/).waitFor({ timeout: 30000 }).catch(() => {})
    await carga.locator('input[name="codigo_interno"]').fill(OT.codigo)
    const numero = carga.locator('input[name="numero"]')
    if (!(await numero.inputValue())) await numero.fill(OT.numero)
    const tipo = carga.locator('select[name="tipo_unidad"]')
    if (!(await tipo.inputValue())) await tipo.selectOption('SEMIRREMOLQUE')
    const fecha = carga.locator('input[name="fecha_entrega"]')
    if (!(await fecha.inputValue())) await fecha.fill('2027-03-15')
    await carga.getByRole('button', { name: 'Guardar código y OT' }).click()
    await carga.waitFor({ state: 'hidden', timeout: 30000 })
  }
  await administracion.contexto.close()
}

/** La tarjeta entera de un título: la cabecera lleva el borde de abajo y su padre es la tarjeta. */
const tarjetaTitulada = (p, titulo) =>
  p.getByRole('heading', { name: titulo, exact: true }).locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " border-b ")][1]/..')

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'ventas',
  montosInventados: [
    { moneda: MONEDA, valor: APROBADA.total },
    { moneda: MONEDA, valor: CORREGIDA.total },
  ],
  // La ficha del cliente: su RUC, su dirección, sus teléfonos y correos, y los de sus contactos.
  tapar: (p) =>
    p.locator('main').getByText(/^RUC \d/)
      .or(tarjetaTitulada(p, 'Datos'))
      .or(tarjetaTitulada(p, 'Contactos'))
      // El chasis de demostración («9BSR4X200000000X2») se lee como un teléfono:
      // el video no habla del chasis, va borroso.
      .or(p.locator('main').getByText(/chasis /)),
})
const tarjetaDe = (c) => pagina.locator('li[id]', { hasText: c.numero }).first()

// 1. La aprobada: cerrado, el recorrido ya dice quién la tiene y desde cuándo.
await ir(`/cotizaciones/pdf?q=${APROBADA.numero}`)
const aprobada = tarjetaDe(APROBADA)
await aprobada.waitFor()
const resumen = aprobada.locator('details[data-recorrido] summary')
await tomar('01-cerrado', {
  resumen: cenido(resumen),
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Cotización' }),
})

// 2. Abierto: cada paso, quién lo hizo y cuándo, y lo que falta.
await resumen.click()
const pasos = aprobada.locator('details[data-recorrido] ol')
await pasos.waitFor()
await tomar('02-abierto', { pasos, ahora: cenido(aprobada.locator('li[data-situacion="AHORA"]').first()) }, { arriba: aprobada })

// 3. La corregida: espera a Gerencia, desde hoy.
await ir(`/cotizaciones/pdf?q=${CORREGIDA.numero}`)
const corregida = tarjetaDe(CORREGIDA)
await corregida.waitFor()
await tomar('03-corregida', { ahora: cenido(corregida.locator('[data-recorrido-ahora]')) })

// 4. La ficha del cliente: cómo va cada unidad y para cuándo se prometió.
await ir('/clientes')
await pagina.getByRole('link', { name: CLIENTE, exact: true }).first().click()
await pagina.waitForURL(/\/clientes\/[0-9a-f-]{36}$/, { timeout: 60000 })
const unidades = tarjetaTitulada(pagina, 'Unidades')
const laUnidad = unidades.locator('li', { hasText: OT.codigo }).first()
await laUnidad.waitFor({ timeout: 30000 })
await tomar('04-unidad', {
  unidad: laUnidad,
  entrada: pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: 'Clientes' }),
}, { arriba: unidades })

// 5. Sus cotizaciones, cada una con quién la tiene y desde hace cuánto.
const cotizaciones = pagina.locator('[data-cotizaciones-del-cliente]')
await tomar('05-cotizaciones', {
  aprobada: cotizaciones.locator('li', { hasText: APROBADA.numero }).first(),
  corregida: cotizaciones.locator('li', { hasText: CORREGIDA.numero }).first(),
}, { arriba: cotizaciones })

await cerrar()
console.log(`Capturas de ${formato} listas. OT de prueba ${OT.numero} con el código ${OT.codigo}.`)
