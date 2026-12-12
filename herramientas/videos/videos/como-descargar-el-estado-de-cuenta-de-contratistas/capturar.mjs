/**
 * Las capturas de «Cómo descargar el estado de cuenta de contratistas», con la
 * cuenta de prueba de Recursos Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' PGUSER=root node herramientas/videos/videos/como-descargar-el-estado-de-cuenta-de-contratistas/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la demostración no trae subcontratos de mano de
 * obra. Fuera de cámara, cada puesto da su paso con su sesión, como desde su pantalla:
 * RR. HH. da de alta al soldador JUAN QUISPE PRUEBA y le pacta S/ 3,000 en el código
 * FUL_CM_N3_10_26/43; el supervisor de Maestranza reporta 30 % hace siete días y 60 %
 * ayer; RR. HH. sube su recibo de S/ 900 y Tesorería lo paga en la semana del corte.
 * Si el soldador ya está, se detiene: rehacer el banco antes.
 *
 * En cámara, RR. HH. abre «Estado de cuenta», ve la fecha de corte y la semana que
 * cuenta, y baja el Excel. El Excel es el que arma el sistema, tal cual: Chromium sin
 * ventana no muestra un Excel, así que LibreOffice lo pasa a PDF (calculando sus
 * fórmulas), `pdftoppm` a imagen y va en un visor sencillo. Los recuadros salen de
 * dónde está cada palabra en el PDF (`pdftotext -bbox-layout`), no se miden a ojo.
 *
 * Los importes que el video declara son los que él mismo escribió: lo pactado
 * (S/ 3,000), lo ejecutado al 60 % (S/ 1,800) y lo pagado (S/ 900). Cualquier otro
 * importe sale borroso, en la lista y en el Excel.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, IMPORTES, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const SOLDADOR = 'JUAN QUISPE PRUEBA'
const CODIGO = 'FUL_CM_N3_10_26/43'
const PACTADO = 3000
const EJECUTADO = 1800 // el 60 % de lo pactado
const PAGADO = 900
const DECLARADOS = [PACTADO, EJECUTADO, PAGADO]

// ============================================ Fuera de cámara: cada puesto, con su sesión
const base = new pg.Client({ host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 5433), user: process.env.PGUSER ?? 'postgres', database: process.env.BANCO_BASE ?? 'mw_demo' })
await base.connect()
try {
  const { rows: [ya] } = await base.query('select count(*)::int n from public.subcontratistas where nombre = $1', [SOLDADOR])
  if (ya.n) throw new Error(`${SOLDADOR} ya está en el banco: rehazlo con preparar.sh antes de volver a tomar las capturas.`)
  await sembrar()
} finally {
  await base.end()
}

async function sembrar() {
  await base.query('begin')
  const como = (correo) =>
    base.query(
      `select set_config('request.jwt.claim.sub', id::text, true), set_config('request.jwt.claim.role', 'authenticated', true),
              set_config('request.jwt.claims', json_build_object('sub', id::text, 'role', 'authenticated')::text, true)
         from public.usuarios where correo = $1`,
      [correo],
    )
  const conRol = async (correo, sentencia, valores) => {
    await como(correo)
    await base.query('set local role authenticated')
    try {
      return await base.query(sentencia, valores)
    } finally {
      await base.query('reset role')
    }
  }
  const { rows: [ids] } = await base.query(
    `select gen_random_uuid()::text sub, gen_random_uuid()::text sc, gen_random_uuid()::text rec, gen_random_uuid()::text pago,
            (select '1073100000' || d from generate_series(0, 9) d where public.ruc_es_valido('1073100000' || d) limit 1) ruc,
            (now() at time zone 'America/Lima')::date::text hoy`,
  )
  const RRHH = 'rrhh.local@metalwork.test'
  await conRol(RRHH, 'select public.guardar_subcontratista_mano_obra($1, $2, $3, null, null, null, null, true)', [ids.sub, ids.ruc, SOLDADOR])
  await conRol(RRHH, `select public.registrar_subcontrato_mano_obra($1, $2, $3, 'Soldadura de la tolva', 'PEN', $4, $5::date - 14, null, 'MTZ')`, [ids.sc, ids.sub, CODIGO, PACTADO, ids.hoy])
  for (const [dias, avance] of [[7, 30], [1, 60]]) {
    await conRol(
      'sup.mtz.local@metalwork.test',
      `select public.registrar_reportes_diarios($1::date - $2::int, 'Avance de la soldadura', 'Sin novedad', jsonb_build_array(jsonb_build_object(
         'id', gen_random_uuid()::text, 'codigo_interno', $3::text, 'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb,
         'trabajos', jsonb_build_array(jsonb_build_object('subcontrato_id', $4::uuid, 'avance', $5::numeric, 'personal', '[]'::jsonb)))))`,
      [ids.hoy, dias, CODIGO, ids.sc, avance],
    )
  }
  // El PDF del recibo y el del voucher: en el banco basta con anotarlos en Storage, como hace la subida.
  const archivo = (correo, nombre) =>
    conRol(correo, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('subcontratos', $1, public.usuario_actual()::text, '{"mimetype":"application/pdf","size":84000}')`, [nombre])
  await archivo(RRHH, `${ids.sc}/${ids.rec}.pdf`)
  await conRol(RRHH, `select public.registrar_recibo_honorarios($1, $2, 'E001-31', $3::date - 3, 'Primer avance de la soldadura', $4, false, $5)`, [ids.rec, ids.sc, ids.hoy, PAGADO, `${ids.sc}/${ids.rec}.pdf`])
  // Desde la migración 20261214100000 el recibo de mano de obra se paga cuando Gerencia aprobó el costo.
  await conRol('gerencia.local@metalwork.test', 'select public.subcontratos_decidir_costo($1, true, $2, null)', [ids.sc, PACTADO])
  const TESORERIA = 'tesoreria.local@metalwork.test'
  await archivo(TESORERIA, `${ids.sc}/${ids.pago}.pdf`)
  await conRol(
    TESORERIA,
    `select public.registrar_pago_recibo_honorarios($1, $2, $3::date - 2, '00731001', $4, (select id from public.cajas where nombre = 'BCP soles'), null)`,
    [ids.pago, ids.rec, ids.hoy, `${ids.sc}/${ids.pago}.pdf`],
  )
  await base.query('commit')
}

// ============================================ En cámara: Recursos Humanos
const { pagina, ir, tomar: tomarEntera } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'rrhh',
  montosInventados: DECLARADOS.map((valor) => ({ moneda: 'PEN', valor })),
  // El número del subcontrato, en letra de ancho fijo, la revisión lo lee como un DNI.
  tapar: (p) => p.locator('[data-tapar], [data-numeros-tapados]'),
})
const tomar = tapando(pagina, tomarEntera, { patron: `${IMPORTES}|\\b\\d{7,}\\b`, dejar: DECLARADOS })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const ventana = pagina.locator('[role="dialog"]')

// 1. La lista de subcontratos, con el botón nuevo.
await ir('/rrhh/subcontratos')
const fila = pagina.locator('main tr').filter({ hasText: SOLDADOR }).first()
await fila.waitFor()
const boton = pagina.locator('[data-estado-de-cuenta]')
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /^Subcontratos/ }), boton, fila }, { arriba: pagina.locator('main h1') })

// 2. La ventana: la fecha de corte, hoy, y la semana que cuenta.
await boton.click()
await ventana.waitFor()
const fecha = ventana.locator('#estado-de-cuenta-corte').locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')
const semana = ventana.locator('[data-semana-del-corte]')
const descargar = ventana.locator('[data-descargar-estado-de-cuenta]')
await pagina.evaluate(() => document.activeElement?.blur())
await tomar('02-ventana', { fecha, semana: cenido(semana), descargar })

// 3. Baja el Excel, de verdad, con el botón.
const [descarga] = await Promise.all([pagina.waitForEvent('download'), descargar.click()])
const carpeta = mkdtempSync(join(tmpdir(), 'estado-de-cuenta-'))
const nombre = descarga.suggestedFilename()
await descarga.saveAs(join(carpeta, 'estado.xlsx'))
await ventana.waitFor({ state: 'hidden', timeout: 10000 })


// 4. El Excel en el visor: LibreOffice calcula las fórmulas al abrirlo, como Excel.
execFileSync('soffice', ['--headless', '--calc', '--convert-to', 'pdf', '--outdir', carpeta, join(carpeta, 'estado.xlsx')], { stdio: 'ignore', timeout: 120000 })
const cajas = execFileSync('pdftotext', ['-bbox-layout', '-f', '1', '-l', '1', join(carpeta, 'estado.pdf'), '-']).toString()
/** Cada palabra del PDF, en puntos. */
const palabras = [...cajas.matchAll(/<word ([^>]*)>([^<]*)<\/word>/g)].map(([, a, t]) => {
  const n = (c) => Number(new RegExp(`${c}="([\\d.]+)"`).exec(a)[1])
  return { x0: n('xMin'), y0: n('yMin'), x1: n('xMax'), y1: n('yMax'), texto: t.replace(/&amp;/g, '&') }
})
// Lo que ocupa la hoja (la página A4 apaisada viene casi vacía de la mitad para abajo).
const HOJA = {
  x0: Math.min(...palabras.map((p) => p.x0)) - 8,
  y0: Math.min(...palabras.map((p) => p.y0)) - 8,
  x1: Math.max(...palabras.map((p) => p.x1)) + 8,
  y1: Math.max(...palabras.map((p) => p.y1)) + 8,
}
const NITIDEZ = 7 // píxeles por punto en la imagen: alcanza para la vista más cercana con densidad 2
execFileSync('pdftoppm', [
  '-png', '-singlefile', '-f', '1', '-l', '1', '-r', String(72 * NITIDEZ),
  '-x', String(Math.round(HOJA.x0 * NITIDEZ)), '-y', String(Math.round(HOJA.y0 * NITIDEZ)),
  '-W', String(Math.round((HOJA.x1 - HOJA.x0) * NITIDEZ)), '-H', String(Math.round((HOJA.y1 - HOJA.y0) * NITIDEZ)),
  join(carpeta, 'estado.pdf'), join(carpeta, 'hoja'),
])
const imagen = readFileSync(join(carpeta, 'hoja.png')).toString('base64')
if (process.env.VER_EXCEL) execFileSync('cp', ['-r', carpeta, process.env.VER_EXCEL])
rmSync(carpeta, { recursive: true, force: true })

/**
 * Lo que sale borroso en cada vista: todo importe (con su «S/») que no esté en una de las zonas
 * que esa vista explica, y siempre un número largo. Con todos los importes a la vista, la cámara
 * a medio acercarse corta una cifra en el borde o la junta con la de al lado («900.00 S/» se leía
 * «900.007»), y la revisión la cuenta como un monto que el video no declaró.
 */
const IMPORTE = /^(S\/|-?\d[\d,]*\.\d{2})$/
const borrosas = (deja) =>
  palabras.filter((p) => {
    if (/^\d{7,}$/.test(p.texto)) return true
    if (!IMPORTE.test(p.texto)) return false
    const x = (p.x0 + p.x1) / 2
    const y = (p.y0 + p.y1) / 2
    return !deja.some((n) => x >= zonas[n].x0 && x <= zonas[n].x1 && y >= zonas[n].y0 && y <= zonas[n].y1)
  })

const donde = (texto) => {
  const p = palabras.find((q) => q.texto === texto)
  if (!p) throw new Error(`El Excel no trae «${texto}».`)
  return p
}
// Las bandas de la tabla: la cabecera, la fila del contratista y la de sus préstamos.
const CABECERA = donde('CONTRATISTA').y0 - 4
const FILA = donde('SOLDADURA').y0 - 1.5
const PRESTAMOS = donde('PRESTAMOS').y0 - 1
// La fila TOTAL: la primera «TOTAL» debajo de los préstamos (las notas de abajo también dicen «COSTO TOTAL»).
const TOTAL = palabras.filter((p) => p.texto === 'TOTAL' && p.y0 > PRESTAMOS).reduce((a, b) => (b.y0 < a.y0 ? b : a)).y0 - 1
/**
 * Las columnas, de su cabecera para abajo. Las palabras de una cabecera van casi
 * pegadas (menos de 2,5 pt entre ellas, en sus dos renglones); entre una columna y
 * la vecina hay más. El borde queda a medio camino entre una cabecera y la otra.
 */
const grupos = []
for (const p of palabras.filter((q) => q.y0 >= CABECERA && q.y1 <= FILA).sort((a, b) => a.x0 - b.x0)) {
  const ultimo = grupos.at(-1)
  if (ultimo && p.x0 <= ultimo.x1 + 2.5) {
    ultimo.x1 = Math.max(ultimo.x1, p.x1)
    ultimo.textos.push(p.texto)
  } else grupos.push({ x0: p.x0, x1: p.x1, textos: [p.texto] })
}
/**
 * Una columna: su cabecera y lo que trae debajo, hasta la fila TOTAL. Las cabeceras van
 * centradas en su celda y la celda es más ancha; los importes, en cambio, llegan a sus
 * bordes («S/» pegado a la izquierda, la cifra a la derecha). Así que la columna va de la
 * cabecera a los importes, porcentajes y guiones que caen de su lado del medio camino
 * hasta la cabecera vecina. El texto del trabajo no cuenta: corre debajo de otras.
 */
const CIFRA = /^(S\/|-|-?\d[\d,]*\.\d{2}|\d+%)$/
const columna = (texto) => {
  const i = grupos.findIndex((g) => g.textos.includes(texto))
  if (i < 0) throw new Error(`La cabecera del Excel no trae «${texto}».`)
  const g = grupos[i]
  const desde = i ? (grupos[i - 1].x1 + g.x0) / 2 : HOJA.x0
  const hasta = i < grupos.length - 1 ? (g.x1 + grupos[i + 1].x0) / 2 : HOJA.x1
  const cifras = palabras.filter((p) => CIFRA.test(p.texto) && p.y0 >= FILA && p.y0 < TOTAL + 6 && (p.x0 + p.x1) / 2 >= desde && (p.x0 + p.x1) / 2 <= hasta)
  return { x0: Math.min(g.x0, ...cifras.map((p) => p.x0)) - 1.5, x1: Math.max(g.x1, ...cifras.map((p) => p.x1)) + 1.5 }
}
/** Una zona que encierra unas palabras (y lo que se le dé de más), y que tiene que traer lo que se espera. */
const zonas = {}
const zona = (nombre, caja, debe) => {
  const centro = (p) => ({ x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2 })
  const dentro = palabras.filter((p) => centro(p).x >= caja.x0 && centro(p).x <= caja.x1 && centro(p).y >= caja.y0 && centro(p).y <= caja.y1)
  for (const texto of debe) if (!dentro.some((p) => p.texto === texto)) throw new Error(`La zona «${nombre}» del Excel no trae «${texto}».`)
  // Un importe alineado a la derecha llega hasta el borde de su celda: la zona lo encierra entero.
  zonas[nombre] = { ...caja, x0: Math.min(caja.x0, ...dentro.map((p) => p.x0 - 1)), x1: Math.max(caja.x1, ...dentro.map((p) => p.x1 + 1)) }
}
const deLasPalabras = (cual) => {
  const ps = palabras.filter(cual)
  return { x0: Math.min(...ps.map((p) => p.x0)) - 2, y0: Math.min(...ps.map((p) => p.y0)) - 1.5, x1: Math.max(...ps.map((p) => p.x1)) + 2, y1: Math.max(...ps.map((p) => p.y1)) + 1.5 }
}
const enLaFila = (col, hasta = PRESTAMOS) => ({ ...col, y0: CABECERA, y1: hasta })
zona('titulo', deLasPalabras((p) => p.y1 <= donde('FECHA').y0 + 1 && p.x0 > donde('FECHA').x1 + 100), ['ESTADO', 'CONTRATISTAS', 'S.A.C.'])
zona('fila', { x0: HOJA.x0 + 4, x1: HOJA.x1 - 4, y0: FILA - 1, y1: TOTAL }, [SOLDADOR.split(' ')[0], 'SOLDADURA', '3,000.00', '60%'])
zona('soldador', deLasPalabras((p) => SOLDADOR.split(' ').includes(p.texto) && p.y0 > FILA), SOLDADOR.split(' '))
zona('trabajo', { ...deLasPalabras((p) => p.y0 >= FILA && p.y0 < PRESTAMOS && p.x0 >= donde('SOLDADURA').x0 - 1 && p.x1 <= donde('COSTO').x0 - 4) }, ['SOLDADURA', 'CONSTRUCTORA', CODIGO])
zona('pactado', enLaFila(columna('COSTO')), ['COSTO', '3,000.00'])
zona('avance', enLaFila({ x0: columna('pasado').x0, x1: columna('DIFERENCIA').x1 }), ['pasado', '30%', '60%', 'DIFERENCIA'])
zona('ejecutado', enLaFila(columna('monto')), ['monto', '1,800.00'])
zona('pagos', enLaFila({ x0: columna('CUENTA').x0, x1: columna('DE').x1 }), ['CUENTA', 'HOY', '900.00'])
zona('sedebe', enLaFila(columna('DEBE'), TOTAL), ['DEBE', '1,800.00'])
zona('descuentos', enLaFila(columna('DESCUENTOS'), TOTAL), ['DESCUENTOS', 'SCTR'])
zona('deuda', enLaFila(columna('ACTUAL'), TOTAL), ['ACTUAL', '900.00'])
zona('prestamos', deLasPalabras((p) => p.y0 >= PRESTAMOS && p.y1 <= TOTAL && p.x1 <= donde('COSTO').x0), ['PRESTAMOS', 'FUTUROS'])

/**
 * El visor, como Excel con la hoja a cierto acercamiento: `escala` píxeles por
 * punto y `desde` el punto de la hoja que queda en el borde izquierdo (como si
 * se hubiera corrido la hoja de costado).
 */
const BARRA = 48
const visor = ({ escala, desde = HOJA.x0, deja = [] }) => {
  const ancho = (HOJA.x1 - HOJA.x0) * escala
  const alto = (HOJA.y1 - HOJA.y0) * escala
  const izquierda = 40 - (desde - HOJA.x0) * escala
  const arriba = BARRA + Math.max(24, (810 - BARRA - alto) / 2)
  const lugar = (c, h = 0) => `left:${(c.x0 - HOJA.x0) * escala - h}px;top:${(c.y0 - HOJA.y0) * escala - h}px;width:${(c.x1 - c.x0) * escala + 2 * h}px;height:${(c.y1 - c.y0) * escala + 2 * h}px`
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${nombre}</title><style>
  *{box-sizing:border-box;margin:0}
  html,body{width:1440px;height:810px;overflow:hidden;background:#e6e6e6;font:14px/1.2 system-ui,sans-serif}
  .barra{position:fixed;inset:0 0 auto 0;height:${BARRA}px;background:#1d6f42;color:#fff;display:flex;align-items:center;padding:0 24px;z-index:3;box-shadow:0 1px 4px rgba(0,0,0,.3)}
  .barra span{font-size:15px;letter-spacing:.01em}
  .hoja{position:absolute;left:${izquierda}px;top:${arriba}px;width:${ancho}px;height:${alto}px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.25)}
  .hoja img{display:block;width:100%;height:100%}
  .z{position:absolute;pointer-events:none}
  .b{position:absolute;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);background:rgba(255,255,255,.45);border-radius:3px}
</style></head><body><div class="barra"><span data-archivo>${nombre}</span></div>
<div class="hoja"><img alt="" src="data:image/png;base64,${imagen}">
${borrosas(deja).map((p) => `<div class="b" style="${lugar(p, 3)}"></div>`).join('')}
${Object.entries(zonas).map(([n, c]) => `<div class="z" data-zona="${n}" style="${lugar(c, 3)}"></div>`).join('')}
</div></body></html>`
}
const z = (n) => pagina.locator(`[data-zona="${n}"]`)
const verHoja = async (vista) => {
  await pagina.setContent(visor(vista), { waitUntil: 'load' })
  await pagina.locator('.hoja img').evaluate((img) => img.decode())
}

// La hoja entera, como abre: una fila por contratista. Los importes, borrosos: a ese tamaño no se leen.
await verHoja({ escala: (1440 - 80) / (HOJA.x1 - HOJA.x0) })
await tomarEntera('03-excel', { titulo: z('titulo'), fila: z('fila') })
// Acercada, el lado izquierdo: quién, qué trabajo, lo pactado y el avance de la semana.
await verHoja({ escala: 3.1, deja: ['pactado'] })
await tomarEntera('04-avance', { soldador: z('soldador'), trabajo: z('trabajo'), pactado: z('pactado'), avance: z('avance'), prestamos: z('prestamos') })
// Corrida a la derecha: una vista por lo que se explica, con solo sus importes a la vista.
const derecha = { escala: 3.1, desde: zonas.ejecutado.x0 - 4 }
await verHoja({ ...derecha, deja: ['ejecutado'] })
await tomarEntera('05-ganado', { ejecutado: z('ejecutado') })
await verHoja({ ...derecha, deja: ['pagos'] })
await tomarEntera('06-pagos', { pagos: z('pagos') })
await verHoja({ ...derecha, deja: ['sedebe'] })
await tomarEntera('07-se-debe', { sedebe: z('sedebe'), descuentos: z('descuentos') })
await verHoja({ ...derecha, deja: ['deuda'] })
await tomarEntera('08-deuda', { deuda: z('deuda') })

await cerrar()
console.log(`Capturas de ${formato} listas. RR. HH. bajó ${nombre}.`)
