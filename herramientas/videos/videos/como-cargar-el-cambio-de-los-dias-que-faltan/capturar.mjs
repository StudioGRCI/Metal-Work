/**
 * Las capturas de «Cómo cargar el cambio de los días que faltan», con la cuenta de prueba de
 * Contabilidad (`contabilidad.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cargar-el-cambio-de-los-dias-que-faltan/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado. La demostración no tiene ningún documento en dólares; fuera de
 * cámara se ponen en la base una cotización aprobada en dólares y sus tres facturas, de hace mes y
 * medio, en días que no tienen cambio (`enLaBaseDelBanco`: con la fecha de emisión de entonces, y sin
 * tocar los datos de la demostración). El segundo día cae a menos de nueve del primero, así que con dos
 * cambios se cubren los tres. En cámara, Contabilidad los carga de verdad. La compra y la venta son
 * inventadas y llevan tres decimales: la revisión no las lee como importes y no se declaran. Los
 * cambios de los otros días salen borrosos. Las facturas en dólares quedan en la base.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const RUTA = '/tesoreria/tipo-de-cambio'
const COTIZACION = '9561-2026'
const CODIGO = 'FUL_CM_N3_09_26/36'
// Inventados, con los tres decimales con que se publica el cambio.
const PRIMERO = { compra: '3.752', venta: '3.761' }
const SEGUNDO = { compra: '3.764', venta: '3.773' }

if (enLaBaseDelBanco(`select 1 from cotizaciones_pdf where numero = '${COTIZACION}'`)) {
  throw new Error(`La cotización ${COTIZACION} ya está en la base: rehacer el banco antes de capturar.`)
}

/** El último día en que se publica cambio (de lunes a viernes, sin feriado) hasta hace `n` días. */
const diaHabil = (n) =>
  enLaBaseDelBanco(
    `select to_char(max(d), 'YYYY-MM-DD') from generate_series(((now() at time zone 'America/Lima')::date - ${n + 8})::timestamp,
       ((now() at time zone 'America/Lima')::date - ${n})::timestamp, interval '1 day') d
      where extract(isodow from d) < 6 and not exists (select 1 from feriados f where f.fecha = d::date)`,
  )
const DIAS = [diaHabil(45), diaHabil(39), diaHabil(28)]
const dma = (iso) => iso.split('-').reverse().join('/')
if (enLaBaseDelBanco(`select count(*) from tipos_de_cambio where fecha <= '${DIAS[2]}'`) !== '0') {
  throw new Error('Esos días ya tienen cambio: rehacer el banco antes de capturar.')
}

// Fuera de cámara: la cotización en dólares, aprobada, y una factura en cada uno de esos días.
enLaBaseDelBanco(`
  begin;
  set local session_replication_role = replica;
  with quien as (select id from usuarios where correo = 'contabilidad.local@metalwork.test'),
  cliente as (select id, razon_social from clientes where razon_social = 'CONSTRUCTORA DEL SUR E.I.R.L.'),
  cotizacion as (
    insert into cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                  registrado_por, monto_venta, moneda, estado, revisado_por, revisado_en, creado_en, archivo_subido_en)
    select x.id, '${COTIZACION}', cliente.id, (select id from tipos_carroceria where activo order by orden_secuencia limit 1), 'cotizacion.pdf',
           'cot/' || x.id || '/cotizacion.pdf', 'application/pdf', 900, quien.id, 59000, 'USD', 'APROBADA', quien.id, x.t, x.t, x.t
      from (select gen_random_uuid() as id, ('${DIAS[0]}'::date + time '12:00') at time zone 'America/Lima' as t) x, cliente, quien
    returning id, cliente_id),
  factura as (
    insert into facturas_venta (codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision,
                                fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por, creado_en)
    select '${CODIGO}', cotizacion.id, '${COTIZACION}', cliente.id, cliente.razon_social, 'E001-' || f.numero, f.dia, f.dia + 30, 'USD', f.total,
           cotizacion.id || '/' || f.numero || '.pdf', 'factura.pdf', 900, quien.id, f.dia + time '12:00'
      from (values (9391, '${DIAS[0]}'::date, 29500), (9393, '${DIAS[1]}'::date, 17700), (9397, '${DIAS[2]}'::date, 11800)) f (numero, dia, total),
           cotizacion, cliente, quien
    returning id, total)
  insert into facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  select id, 1, 1, '${CODIGO}', total from factura;
  commit;`)
console.log(`  fuera de cámara: facturas en dólares del ${DIAS.map(dma).join(', ')}, sin su cambio`)

const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'contabilidad',
  tapar: (p) => p.locator('[data-tapar]'),
})
const tomar = tapando(pagina, tomarEntera, { dejar: [PRIMERO, SEGUNDO].flatMap((c) => [Number(c.compra), Number(c.venta)]) })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const entrada = menu.getByRole('link', { name: /Tipo de cambio/ })
const titulo = pagina.locator('main h1')
const campo = (nombre) => pagina.locator(`main #tc-${nombre}`)
const guardar = pagina.locator('main').getByRole('button', { name: 'Guardar cambio' })
const lista = pagina.locator('[data-dias-sin-cambio]')
const fila = (dia) => lista.locator(`[data-dia="${dia}"]`)
const formulario = pagina.locator('#registrar-cambio')
const aviso = pagina.locator(`[data-te-toca] a[href="${RUTA}#dias-sin-cambio"]`)
const quieta = async () => {
  await pagina.evaluate(() => document.activeElement?.blur())
  await pagina.mouse.move(0, 0)
}
/** El formulario quedó con ese día puesto. */
const conElDia = (dia) => pagina.waitForFunction((d) => document.querySelector('#registrar-cambio input[name="fecha"]')?.value === d, dia, { timeout: 20000 })

// 1. «Te toca» le dice cuántos días faltan.
await ir('/')
await aviso.waitFor()
await quieta()
await tomar('01-te-toca', { aviso, entrada }, { arriba: titulo })

// 2. Los días que esperan su cambio, del más antiguo al más reciente.
await aviso.click()
await pagina.waitForURL(new RegExp(RUTA))
await fila(DIAS[0]).waitFor()
await quieta()
await tomar(
  '02-dias',
  { lista, primero: fila(DIAS[0]), espera: cenido(fila(DIAS[0]).locator('td').nth(1)), registrar: fila(DIAS[0]).getByRole('link'), regla: cenido(lista.getByText(/^3 días con documentos/)) },
  { arriba: lista },
)

// 3. «Registrar» deja puesta la fecha de ese día.
await fila(DIAS[0]).getByRole('link').click()
await conElDia(DIAS[0])
await quieta()
await tomar('03-fecha', { titulo: cenido(formulario.getByText(`Registrar el cambio del ${dma(DIAS[0])}`)), fecha: campo('fecha') }, { arriba: titulo })

// 4. La compra y la venta que la SUNAT publicó ese día.
await campo('compra').fill(PRIMERO.compra)
await campo('venta').fill(PRIMERO.venta)
await quieta()
await tomar('04-cambio', { compra: campo('compra'), venta: campo('venta'), fuente: campo('fuente'), guardar }, { arriba: titulo })

// 5. Guardado: salen de la lista ese día y el que cae en los nueve siguientes.
await guardar.click()
await fila(DIAS[0]).waitFor({ state: 'detached', timeout: 30000 })
await fila(DIAS[1]).waitFor({ state: 'detached', timeout: 30000 })
const siguiente = pagina.locator('[data-registrar-siguiente]')
await siguiente.waitFor()
await quieta()
await tomar(
  '05-guardado',
  { registrado: cenido(formulario.getByText(`Cambio del ${dma(DIAS[0])} registrado`, { exact: true })), siguiente, queda: fila(DIAS[2]), lista },
  { arriba: titulo },
)

// 6. El siguiente, igual.
await siguiente.click()
await conElDia(DIAS[2])
await campo('compra').fill(SEGUNDO.compra)
await campo('venta').fill(SEGUNDO.venta)
await quieta()
await tomar('06-siguiente', { fecha: campo('fecha'), compra: campo('compra'), venta: campo('venta'), guardar }, { arriba: titulo })

// 7. Ya no queda ninguno: la lista se va y los dos cambios quedan registrados.
await guardar.click()
await lista.waitFor({ state: 'detached', timeout: 30000 })
await quieta()
const registrada = (dia) => pagina.locator('main tbody tr').filter({ hasText: dma(dia) })
await registrada(DIAS[2]).waitFor()
await tomar(
  '07-listo',
  { registrado: cenido(formulario.getByText(`Cambio del ${dma(DIAS[2])} registrado`, { exact: true })), tarjeta: formulario },
  { arriba: titulo },
)
await registrada(DIAS[0]).scrollIntoViewIfNeeded()
await tomar('08-lista', { ultimo: registrada(DIAS[2]), primero: registrada(DIAS[0]) })

// 8. Y «Te toca» ya no lo pide.
await ir('/')
await pagina.locator('[data-te-toca]').waitFor()
if (await aviso.count()) throw new Error('«Te toca» sigue pidiendo el cambio de los días.')
await quieta()
await tomar('09-sin-aviso', { teToca: pagina.locator('[data-te-toca]'), entrada }, { arriba: titulo })

await cerrar()
console.log(`Capturas de ${formato} listas. Cambio del ${dma(DIAS[0])} y del ${dma(DIAS[2])}; el del ${dma(DIAS[1])} toma el primero.`)
