/**
 * Lo que comparten los videos del préstamo entre códigos (PR 379, migración 20261212150000):
 * un consumible INVENTADO con 10 en el almacén, 8 de ellos separados para el código DUENO por un
 * RQ de Maestranza que Almacén ya revisó, y la salida de 5 para DESTINO que toma 3 prestados.
 *
 * Los códigos son inventados, con la forma de los de la casa, y cada video usa su propio
 * material, para que se puedan capturar en cualquier orden sobre el mismo banco.
 */
import { escribirCodigo } from '../../banco/campo-codigo.mjs'
import { enLaBaseDelBanco, fotoDePrueba } from './captura.mjs'

export const DUENO = 'PRB_CM_N3_12_26/90'
export const DESTINO = 'PRB_CM_N3_12_26/91'
export const MOTIVO_PRESTAMO = `Se necesita hoy para ${DESTINO}; lo de ${DUENO} se repone con su RQ.`

const CORREO = (puesto) => `${puesto}.local@metalwork.test`
const texto = (s) => `'${String(s).replaceAll("'", "''")}'`

/** Corre `sql` con la sesión de `puesto`, con su rol y no como dueño de las tablas. */
export function comoPuesto(puesto, sql) {
  const quien = enLaBaseDelBanco(`select id from usuarios where correo = ${texto(CORREO(puesto))}`)
  if (!quien) throw new Error(`No está la cuenta de ${puesto} en el banco.`)
  return enLaBaseDelBanco(`begin;
    select set_config('request.jwt.claims', ${texto(JSON.stringify({ sub: quien, role: 'authenticated' }))}, true),
           set_config('request.jwt.claim.sub', ${texto(quien)}, true), set_config('request.jwt.claim.role', 'authenticated', true);
    set local role authenticated;
    ${sql};
    commit;`)
}

/** El consumible con 10 en almacén y 8 separados para DUENO. Se para si ya está: rehacer el banco. */
export function sembrarMaterial({ codigo, descripcion }) {
  if (enLaBaseDelBanco(`select 1 from materiales where codigo = ${texto(codigo)}`)) {
    throw new Error(`El material ${codigo} ya está en el banco: rehacer el banco antes de capturar.`)
  }
  const id = enLaBaseDelBanco(`
    insert into materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    select ${texto(codigo)}, ${texto(descripcion)},
           (select id from categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
           (select id from unidades_medida where codigo = 'UND')
    returning id`).split('\n')[0]
  enLaBaseDelBanco(`
    insert into movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
    select gen_random_uuid(), 'INGRESO', '${id}', 10, 'INGRESO_GENERAL', 'GR PRUEBA DEL PRESTAMO', u.id
      from usuarios u where u.correo = ${texto(CORREO('almacen'))}`)
  const rq = enLaBaseDelBanco('select gen_random_uuid()')
  const area = enLaBaseDelBanco(`select id from areas where codigo = 'MTZ'`)
  comoPuesto('requerimientos', `select public.emitir_requerimiento('${rq}', 'OPERACION', '${area}', ${texto(DUENO)},
    'Discos para el armado del chasis', null, ${texto(JSON.stringify([{ material_id: id, cantidad: 8 }]))}::jsonb)`)
  comoPuesto('almacen', `select public.rq_revisar_stock('${rq}', '[{"item": 1, "en_stock": 8}]', null)`)
  return id
}

async function elegir(pagina, disparador, valor) {
  await disparador.click()
  const buscador = pagina.getByRole('searchbox')
  if (await buscador.isVisible().catch(() => false)) await buscador.fill(valor)
  await pagina.locator('[role="option"]', { hasText: valor }).first().click()
}

/** Kardex › «Registrar salida», llena para DESTINO con `cantidad`. Devuelve la ventana. */
export async function llenarSalida({ pagina, ir }, material, cantidad) {
  await ir('/almacen/kardex')
  await pagina.getByRole('button', { name: 'Registrar salida', exact: true }).click()
  const v = pagina.locator('[role="dialog"]')
  await v.waitFor()
  await elegir(pagina, v.locator('#sal-material'), material.descripcion)
  if (await v.locator('#sal-destino-codigo').isVisible().catch(() => false)) await v.locator('#sal-destino-codigo').click()
  await escribirCodigo(v.locator('#sal-codigo'), DESTINO)
  await v.locator('#sal-cantidad').fill(String(cantidad))
  await v.locator('#sal-motivo').fill('Vale de salida para el armado del chasis')
  await v.locator('#sal-recibe').fill('Soldador de prueba')
  await v.locator('#sal-foto').setInputFiles({ name: 'vale-de-prueba.png', mimeType: 'image/png', buffer: fotoDePrueba() })
  return v
}

/** La salida de 5 con 3 prestados de DUENO, de punta a punta (para el video que empieza después). */
export async function prestarFueraDeCamara(sesion, material) {
  const v = await llenarSalida(sesion, material, 5)
  const paso = v.locator('[data-prestamo]')
  await paso.waitFor({ timeout: 15000 })
  await v.locator('#sal-prestamo-motivo').fill(MOTIVO_PRESTAMO)
  await v.getByRole('button', { name: 'Confirmar salida' }).click()
  await v.waitFor({ state: 'detached', timeout: 60000 })
  return prestamoDelMaterial(material.id)
}

/** El préstamo del material en la base: estado, cantidad, de quién y para quién. */
export function prestamoDelMaterial(materialId) {
  const fila = enLaBaseDelBanco(`select id, estado, cantidad::float, codigo_dueno, codigo_destino
    from prestamos_entre_codigos where material_id = '${materialId}' order by creado_en desc limit 1`)
  if (!fila) return null
  const [id, estado, cantidad, dueno, destino] = fila.split('|')
  return { id, estado, cantidad: Number(cantidad), dueno, destino }
}
