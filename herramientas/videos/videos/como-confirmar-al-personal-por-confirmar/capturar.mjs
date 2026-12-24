/**
 * Las capturas de «Cómo confirmar al personal por confirmar», con la cuenta de prueba de Recursos
 * Humanos (`rrhh.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-confirmar-al-personal-por-confirmar/capturar.mjs horizontal
 *
 * Reglas 30 y 11 del plan de áreas conectadas (entrega 5A): Portería y la supervisión ya no esperan
 * a Recursos Humanos para registrar a alguien nuevo. Lo registran por confirmar, y a Recursos
 * Humanos le queda la bandeja «Por confirmar» de Personal: une a cada persona a su ficha (sus
 * marcas pasan a su asistencia y sus horas al tareo) o la descarta con su motivo, sin borrarla.
 *
 * Va detrás de los videos de Portería y de Supervisión, que dejan a Elmer marcado y en un reporte, y
 * a Fabio escrito en ese reporte. Fuera de cámara: si Elmer no está, lo marca Portería con su sesión;
 * Portería marca además a un visitante (Raúl), y la ficha de taller de Elmer se registra como la
 * haría Recursos Humanos con «Registrar persona» (esa ventana tiene su propio video). Los nombres
 * «Prueba» son inventados; el DNI de la ficha también, y no sale en el video.
 */
import { randomUUID } from 'node:crypto'

import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, tapando } from '../../scripts/captura.mjs'

const formato = formatoPedido()
const ELMER = { nombres: 'Elmer', apellidos: 'Ríos Prueba' }
const VISITA = { nombres: 'Raúl', apellidos: 'Vega Prueba' }
// Se queda en la bandeja: vacía, ya no sale.
const SIN_FICHA = { nombres: 'Nilda', apellidos: 'Soto Prueba' }
const MOTIVO = 'Era un visitante del proveedor, no trabaja en el taller.'

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
async function comoPuesto(puesto, sql, valores = []) {
  const [u] = await consulta('select id::text from public.usuarios where correo = $1', [`${puesto}.local@metalwork.test`])
  if (!u) throw new Error(`No hay cuenta ${puesto} en el banco: prepáralo de nuevo.`)
  await base.query('begin')
  try {
    await base.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
      JSON.stringify({ sub: u.id, role: 'authenticated' }),
      u.id,
    ])
    await base.query('set local role authenticated')
    const filas = (await base.query(sql, valores)).rows
    await base.query('commit')
    return filas
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}
const porConfirmar = async (p) =>
  (await consulta(`select id from public.personas_por_confirmar where nombres = $1 and apellidos = $2 and descartada_en is null and trabajador_id is null`, [p.nombres, p.apellidos]))[0]
for (const p of [ELMER, VISITA, SIN_FICHA]) {
  if (!(await porConfirmar(p))) {
    await comoPuesto('porteria', `select * from public.marcar_asistencia_por_confirmar($1::uuid, null, $2, $3, 'INGRESO')`, [randomUUID(), p.nombres, p.apellidos])
  }
}
const [ficha] = await consulta(`select id from public.trabajadores where nombres = $1 and apellidos = $2`, [ELMER.nombres, ELMER.apellidos])
if (!ficha) {
  // La ficha de taller de Elmer, en Maestranza, con su costo: lo que deja «Registrar persona», con la
  // sesión de RR. HH. y las mismas funciones. El DNI es inventado, de la serie de la demostración
  // (999999xx), que el RENIEC no asigna; en la pantalla sale borroso.
  const id = randomUUID()
  await comoPuesto(
    'rrhh',
    `select public.rrhh_guardar_trabajador(p_id => $1::uuid, p_nombres => $2, p_apellidos => $3, p_dni => '99999956', p_cargo => 'Ayudante',
       p_area_id => (select id from public.areas where codigo = 'MTZ'), p_hora_entrada => '08:00', p_hora_salida => '17:00',
       p_banco => null, p_tipo_cuenta => 'EFECTIVO', p_numero_cuenta => null, p_cci => null)`,
    [id, ELMER.nombres, ELMER.apellidos],
  )
  await comoPuesto('rrhh', `select public.rrhh_guardar_planilla_trabajador(p_trabajador_id => $1::uuid, p_planilla => 'TALLER')`, [id])
  await comoPuesto('rrhh', `select public.rrhh_guardar_costo_trabajador(p_trabajador_id => $1::uuid, p_costo_mensual => 1900)`, [id])
}
await base.end()

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar: tomarEntera } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh', tapar: (p) => p.locator('[data-tapar]') })
const tomar = tapando(pagina, tomarEntera)
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const bandeja = pagina.locator('[data-por-confirmar]').first()
const filaDe = (p) => bandeja.locator('tr[data-persona-por-confirmar]').filter({ hasText: p.nombres }).first()
const ventana = pagina.locator('[role="dialog"][aria-modal="true"]:not([data-nextjs-dialog])').last()
const quieto = () => pagina.evaluate(() => document.activeElement?.blur())

await ir('/rrhh/personal')
await bandeja.waitFor({ timeout: 20000 })
const cabecera = bandeja.locator('h2, h3').first()

// 1. La bandeja: quién espera, de dónde vino y lo que tiene.
await tomar('01-bandeja', { entrada: menu.getByRole('link', { name: /^Personal/ }), cabecera: cenido(cabecera), bandeja }, { arriba: bandeja })
const elmer = filaDe(ELMER)
await tomar('02-fila', { fila: elmer }, { arriba: bandeja })

// 2. Confirmar: va elegida la ficha con su mismo nombre.
await elmer.getByRole('button', { name: `Confirmar a ${ELMER.nombres} ${ELMER.apellidos}` }).click()
await ventana.waitFor()
const elegida = ventana.getByRole('combobox').first()
const confirmar = ventana.getByRole('button', { name: 'Confirmar con esta ficha' })
await quieto()
await tomar('03-confirmar', { ficha: elegida, boton: confirmar })
await confirmar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await elmer.waitFor({ state: 'detached', timeout: 20000 })
const aviso = bandeja.locator('[role="status"]').first()
await pagina.waitForFunction(() => /Confirmad/.test(document.querySelector('[data-por-confirmar] [role="status"]')?.textContent ?? ''), null, { timeout: 15000 })
await quieto()
await tomar('04-confirmado', { aviso: cenido(aviso) }, { arriba: bandeja })

// 3. El visitante no es del personal: se descarta con su motivo, sin borrarse.
const visita = filaDe(VISITA)
await visita.getByRole('button', { name: `Descartar a ${VISITA.nombres} ${VISITA.apellidos}` }).click()
await ventana.waitFor()
await ventana.locator('textarea').fill(MOTIVO)
await quieto()
const descartar = ventana.getByRole('button', { name: 'Descartar' })
await tomar('05-descartar', { motivo: ventana.locator('textarea'), boton: descartar })
await descartar.click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await visita.waitFor({ state: 'detached', timeout: 20000 })
await pagina.waitForTimeout(600)
await quieto()
await tomar('06-queda', { bandeja }, { arriba: bandeja })

await cerrar()
console.log(`Capturas de ${formato} listas. Recursos Humanos confirmó a ${ELMER.nombres} y descartó a ${VISITA.nombres}.`)
