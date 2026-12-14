/**
 * La evaluación de desempeño de prueba que comparten los videos de la entrega 7 de Administración
 * (PR 382): el supervisor de Maestranza evalúa a una persona de su área de la demostración y la
 * envía a RR. HH. Los videos que la necesitan fuera de cámara la llaman con la sesión del supervisor.
 *
 *   const sup = await entrar('sup.mtz', formato)
 *   const id = await evaluarYEnviar(sup, { persona: PERSONA })
 */
import { enLaBaseDelBanco } from './captura.mjs'

/** La persona de Maestranza de la demostración que evalúan los videos. */
export const PERSONA = 'NÚÑEZ PAREDES, ÓSCAR'
export const EVALUADOR = 'SUPERVISOR DE PRUEBA'

/** El puntaje de cada criterio: cinco y cuatro alternados (90 de 100). */
export const puntaje = (i) => (i % 2 ? 4 : 5)

/** Elige a la persona en la lista del formulario nuevo y devuelve su id. */
export async function elegirPersona(pagina, persona = PERSONA) {
  const valor = await pagina
    .locator('#ev-persona option')
    .filter({ hasText: persona })
    .first()
    .getAttribute('value')
  if (!valor) throw new Error(`${persona} no está en la lista del personal para evaluar.`)
  await pagina.selectOption('#ev-persona', valor)
  return valor
}

/** Marca los veinte criterios. */
export async function calificar(pagina) {
  for (let i = 0; i < 20; i++) await pagina.locator(`input[name="puntaje_${i}"][value="${puntaje(i)}"]`).check()
}

/** El supervisor llena, guarda y envía a RR. HH. Devuelve el id de la evaluación. */
export async function evaluarYEnviar({ pagina, ir }, { persona = PERSONA } = {}) {
  await ir('/diseno/evaluaciones/nueva')
  await elegirPersona(pagina, persona)
  await pagina.fill('#ev-evaluador', EVALUADOR)
  await pagina.fill('#ev-cargo', 'Supervisor de Maestranza')
  await calificar(pagina)
  await Promise.all([
    pagina.waitForURL(/\/diseno\/evaluaciones\/[0-9a-f-]{36}$/, { timeout: 30000 }),
    pagina.getByRole('button', { name: 'Guardar evaluación' }).click(),
  ])
  const id = pagina.url().match(/evaluaciones\/([0-9a-f-]{36})$/)[1]
  await pagina.getByRole('button', { name: 'Enviar a RR. HH.' }).click()
  await pagina.getByRole('dialog').getByRole('button', { name: 'Enviar', exact: true }).click()
  await pagina.getByRole('dialog').waitFor({ state: 'hidden', timeout: 30000 })
  const estado = enLaBaseDelBanco(`select estado from diseno_evaluaciones where id = '${id}'`)
  if (estado !== 'ENVIADA') throw new Error(`La evaluación no quedó enviada (${estado}).`)
  return id
}
