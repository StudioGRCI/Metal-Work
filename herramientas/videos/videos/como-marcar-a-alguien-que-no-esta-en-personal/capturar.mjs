/**
 * Las capturas de «Cómo marcar a alguien que no está en Personal», con la cuenta de prueba de
 * Portería (`porteria.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/videos/como-marcar-a-alguien-que-no-esta-en-personal/capturar.mjs horizontal
 *
 * Regla 30 del plan de áreas conectadas (entrega 5A), en «Avisa»: llega a trabajar alguien que
 * Recursos Humanos todavía no registró. Portería lo busca, escribe su nombre y marca su ingreso
 * «por confirmar»: la marca queda aparte, no entra a la asistencia ni al pago, y a Recursos Humanos
 * le queda el pendiente de hacerle su ficha.
 *
 * La hora de la marca la pone la base: se captura con el reloj del banco a las 07:56 (README, «El
 * reloj del banco») y vuelve a la hora real al terminar. El nombre es inventado y lleva «Prueba».
 * Deja la marca: el video de Supervisión y el de Recursos Humanos van detrás.
 */
import pg from 'pg'

import { abrir, cenido, cerrar, formatoPedido, relojDelBanco } from '../../scripts/captura.mjs'

const PERSONA = { nombres: 'Elmer', apellidos: 'Ríos Prueba' }

const formato = formatoPedido()

// ------------------------------------------------------------ el banco, fuera de cámara
const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const [regla] = (await base.query(`select modo from public.reglas_entre_areas where codigo = 'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA'`)).rows
const [ya] = (await base.query(`select count(*)::int as n from public.personas_por_confirmar where nombres = $1 and apellidos = $2`, [PERSONA.nombres, PERSONA.apellidos])).rows
await base.end()
if (regla?.modo !== 'AVISA') throw new Error('La regla 30 no está en «Avisa»: prepara el banco de nuevo.')
if (ya.n > 0) throw new Error(`${PERSONA.nombres} ${PERSONA.apellidos} ya está por confirmar: prepara el banco de nuevo.`)

// ------------------------------------------------------------ la pantalla
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'porteria' })
const menu = pagina.locator('nav[aria-label="Menú principal"]')
const buscador = pagina.getByLabel('Buscar por nombre o DNI')
const seccion = pagina.locator('section[data-por-confirmar]')
const titulo = pagina.locator('main h1').first()

try {
  await relojDelBanco('07:56', pagina)
  // 1. Lo busca como a cualquiera: no está en el personal.
  await ir('/rrhh/asistencia')
  await buscador.fill(`${PERSONA.nombres} ${PERSONA.apellidos}`)
  const form = pagina.locator('form[data-marcar-por-confirmar]')
  await form.waitFor({ timeout: 15000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  const noEsta = form.locator('p').first()
  await tomar('01-buscar', { entrada: menu.getByRole('link', { name: /Asistencia/ }), buscador, aviso: cenido(noEsta) }, { arriba: titulo })

  // 2. Su nombre como en su DNI, y la marca por confirmar.
  await pagina.fill('#pc-nombres', PERSONA.nombres)
  await pagina.fill('#pc-apellidos', PERSONA.apellidos)
  await pagina.evaluate(() => document.activeElement?.blur())
  const boton = form.getByRole('button', { name: 'Marcar su ingreso por confirmar' })
  const aparte = form.getByText(/queda aparte y no cuenta para su asistencia/)
  await tomar('02-nombre', { nombres: pagina.locator('#pc-nombres'), apellidos: pagina.locator('#pc-apellidos') }, { arriba: titulo })
  await tomar('03-boton', { boton, aparte: cenido(aparte) }, { arriba: titulo })

  // 3. Marcado: su tarjeta «Por confirmar», con la hora del sistema.
  await boton.click()
  const tarjeta = seccion.locator('[data-persona-por-confirmar]').filter({ hasText: PERSONA.nombres }).first()
  await tarjeta.waitFor({ timeout: 20000 })
  const estado = seccion.locator('[role="status"]')
  await pagina.waitForFunction(() => /marcado por confirmar/.test(document.querySelector('section[data-por-confirmar] [role="status"]')?.textContent ?? ''), null, { timeout: 15000 })
  await pagina.evaluate(() => document.activeElement?.blur())
  await tomar('04-marcado', { tarjeta, estado: cenido(estado) }, { arriba: titulo })
  await tomar('05-insignia', { insignia: cenido(tarjeta.getByText('Por confirmar', { exact: true })) }, { arriba: titulo })
} finally {
  await relojDelBanco()
}

await cerrar()
console.log(`Capturas de ${formato} listas. Portería marcó por confirmar a ${PERSONA.nombres} ${PERSONA.apellidos}.`)
