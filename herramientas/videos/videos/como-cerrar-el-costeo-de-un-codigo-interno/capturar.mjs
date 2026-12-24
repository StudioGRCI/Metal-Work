/**
 * Las capturas de «Cómo cerrar el costeo de un código interno», con la cuenta de prueba de
 * Gerencia (`gerencia.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-cerrar-el-costeo-de-un-codigo-interno/capturar.mjs horizontal
 *
 * Sobre un banco recién preparado: la OT 0004-2026 de la demostración (código PLA_CM_N3_10_26/44) está
 * entregada con su acta. Si el costeo ya está cerrado, se detiene y lo dice.
 *
 * Fuera de cámara: el costeo no se cierra mientras el código tenga horas en el mes en curso, y la
 * demostración carga las suyas en los días de antes de hoy. Si caen en este mes, se corren al mes
 * anterior (solo en el banco, con `enLaBaseDelBanco`), junto con un reporte de otro código para que los
 * gastos de ese mes no se carguen todos a esta unidad. La base tiene que quedar sin nada por completar;
 * si no, se detiene y dice qué falta.
 *
 * En cámara, Gerencia abre el código, mira el cierre y su acta, revisa cómo y cuándo se entregó la
 * unidad (viene escrito con la fecha del acta) y cierra el costeo: el costo y el margen de ese día quedan
 * congelados. Lo único que se ve sin borrar es el costo que el sistema dice al cerrar y el que queda
 * congelado (`montosInventados`: los suma la base del banco con los datos inventados de la
 * demostración); el resto de los importes de la pantalla sale borroso.
 */
import { abrir, cenido, cerrar, enLaBaseDelBanco, formatoPedido } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const CODIGO = 'PLA_CM_N3_10_26/44' // de los datos de demostración del banco: la OT 0004-2026

enLaBaseDelBanco(`
  do $$
  declare v_reportes uuid[];
  begin
    if current_database() <> 'mw_demo' then raise exception 'Solo para el banco local (mw_demo).'; end if;
    if not exists (select 1 from public.horas_por_codigo_del_mes((now() at time zone 'America/Lima')::date) h where h.codigo = '${CODIGO}') then
      return;
    end if;
    set local session_replication_role = replica;
    v_reportes := array(select id from public.reportes_diarios where codigo_interno = '${CODIGO}')
      || array(select id from public.reportes_diarios where codigo_interno = 'FUL_CM_N3_10_26/43' order by fecha limit 1);
    update public.tareos t set fecha = t.fecha - interval '1 month'
      from public.reporte_diario_personal l where t.reporte_linea_id = l.id and l.reporte_id = any(v_reportes);
    update public.reporte_diario_personal set fecha = fecha - interval '1 month' where reporte_id = any(v_reportes);
    update public.reportes_diarios set fecha = fecha - interval '1 month' where id = any(v_reportes);
  end $$`)
const falta = enLaBaseDelBanco(`select string_agg(que, '; ') from public.costeo_lo_que_falta_calculado('${CODIGO}')`)
if (falta) {
  console.error(`El costeo de ${CODIGO} no se puede cerrar todavía: falta ${falta}.`)
  process.exit(1)
}
/** Lo que suma el código en el banco: inventado por la demostración, y distinto según el día en que se preparó. */
const COSTO = Number(enLaBaseDelBanco(`select costo_pen from public.codigos_internos_costo_calculado('${CODIGO}') where codigo = '${CODIGO}'`))

const { pagina, ir, tomar } = await abrir({
  video: import.meta.url,
  formato,
  cuenta: 'gerencia',
  montosInventados: [{ moneda: 'PEN', valor: COSTO }],
  // Los importes de la pantalla no son parte de esta tarea, salvo los del cierre mismo.
  tapar: (p) => p.locator('main :is(.tabular, :not(:has(*))):not([data-cierre] *)').filter({ hasText: /S\/\s*-?\d/ }),
})
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const campo = (l) => l.locator('xpath=ancestor::div[contains(@class,"space-y-1.5")][1]')

// 1. Códigos internos: el código de la unidad que ya salió.
await ir('/codigos-internos')
const fila = pagina.locator('article', { has: pagina.getByText(CODIGO, { exact: true }) }).first()
await fila.waitFor()
await tomar('01-lista', { entrada: menu.getByRole('link', { name: /^Códigos internos/ }), codigo: cenido(pagina.getByText(CODIGO, { exact: true }).first().locator('xpath=..'), { margenVertical: -3 }) }, { arriba: fila })
await ir(`/codigos-internos/detalle?codigo=${encodeURIComponent(CODIGO)}`)

// 2. El cierre: lo que dice el código y el botón.
const bloque = pagina.locator('#cierre-del-costeo')
await bloque.waitFor()
if ((await bloque.getAttribute('data-cierre')) === 'cerrado') {
  console.error(`El costeo de ${CODIGO} ya está cerrado: corre esta captura sobre un banco recién preparado.`)
  process.exit(1)
}
const boton = pagina.locator(`[data-cerrar-costeo="${CODIGO}"]`)
const sobre = pagina.getByText('Costo hasta hoy', { exact: true }).first()
await tomar('02-codigo', { cierre: bloque, boton, acta: cenido(bloque.locator('[data-acta]'), { margenVertical: -4 }) }, { arriba: sobre })

// 3. La ventana: cuánto suma hoy, y cómo y cuándo se entregó la unidad.
await boton.click()
const ventana = pagina.getByRole('dialog')
await ventana.waitFor()
const observacion = ventana.locator('#cierre-observacion')
if (!/Entregada al cliente con su acta/.test(await observacion.inputValue())) {
  throw new Error('La ventana ya no trae escrita la entrega con la fecha del acta: el guion dice que sí.')
}
await ventana.locator('h2').first().click()
// Dos tomas de la misma ventana: el recuadro no puede salir del resumen caminando, porque cortaría el
// importe a medio camino y la revisión leería otro.
await tomar('03-ventana', { resumen: cenido(ventana.getByText(/^Hoy suma/), { margenVertical: -3 }) })
await tomar('03-entrega', { observacion: campo(observacion), confirmar: ventana.getByRole('button', { name: 'Cerrar el costeo' }) })

// 4. Cerrar: el costo queda congelado, con quién y cuándo.
await ventana.getByRole('button', { name: 'Cerrar el costeo' }).click()
await ventana.waitFor({ state: 'hidden', timeout: 60000 })
const cerrado = pagina.locator('[data-cierre="cerrado"]')
await cerrado.waitFor({ timeout: 30000 })
await pagina.waitForTimeout(600)
await tomar('04-cerrado', { cerrado: cenido(cerrado.getByText('Costeo cerrado', { exact: true })), reabrir: pagina.locator(`[data-reabrir-costeo="${CODIGO}"]`) }, { arriba: sobre })

await cerrar()
console.log(`Capturas de ${formato} listas. El costeo de ${CODIGO} quedó cerrado.`)
