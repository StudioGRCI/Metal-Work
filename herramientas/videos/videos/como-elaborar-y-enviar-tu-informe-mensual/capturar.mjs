/**
 * Las capturas de «Cómo elaborar y enviar tu informe mensual», con la cuenta
 * de prueba de Almacén (`almacen.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/como-elaborar-y-enviar-tu-informe-mensual/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`): la
 * corrida envía un informe de verdad y no se deshace.
 *
 * Fuera de cámara (`scripts/escenario-informe.mjs`): el administrador puso a
 * esta cuenta como jefe de Almacén y Recursos Humanos ya registró sus dos
 * objetivos y sus dos funciones; el informe del mes se abrió solo y le avisó.
 *
 * En cámara, el jefe hace su trabajo: ve el aviso, abre «Mi informe mensual»,
 * anota el resultado de cada objetivo, dice si cada función se cumplió (y por
 * qué si fue en parte), escribe sus dificultades y su plan, adjunta la
 * evidencia y envía a Recursos Humanos.
 */
import { abrir, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'
import { ALMACEN, sembrar } from '../../scripts/escenario-informe.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}

const s = await sembrar({ objetivos: true })
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'almacen' })
const main = pagina.locator('main')
const esperar = () => pagina.waitForLoadState('networkidle')

// Los renglones de Almacén, con el id que les puso la base.
const renglones = await s.consulta(
  `select o.id::text, o.descripcion from public.area_objetivos o join public.areas a on a.id = o.area_id where a.codigo = 'ALM' and o.retirado_desde is null`,
)
const idDe = (texto) => {
  const r = renglones.find((x) => x.descripcion === texto)
  if (!r) throw new Error(`Falta el renglón «${texto}» en Almacén.`)
  return r.id
}
const [o1, o2] = ALMACEN.objetivos
const [f1, f2] = ALMACEN.funciones

// 1. El aviso en la campana: el informe del mes ya se abrió.
await ir('/')
const campana = pagina.getByRole('button', { name: /^Avisos/ })
await campana.click()
const panel = pagina.locator('#panel-avisos')
await panel.waitFor()
await tomar('01-aviso', { aviso: panel.getByText('Tu informe mensual ya está abierto').locator('xpath=..') }, { arriba: pagina.locator('body') })
await pagina.getByRole('button', { name: 'Cerrar notificaciones' }).click()

// 2. «Mi informe mensual»: el del mes, en elaboración, con su plazo.
await ir('/mi-informe')
const menu = pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: /Mi informe mensual/ })
const elaborar = main.getByRole('link', { name: 'Elaborar el informe' })
await tomar('02-lista', { menu, informe: elaborar.locator('xpath=ancestor::div[2]') }, { arriba: main.locator('h1') })
await elaborar.click()
await pagina.waitForURL(/\/mi-informe\//)
await esperar()

// 3. El informe trae los objetivos con su meta y su peso: solo falta el resultado.
const r1 = main.locator(`#resultado-${idDe(o1.texto)}`)
const r2 = main.locator(`#resultado-${idDe(o2.texto)}`)
await tomar('03-objetivos', { resultado: r1, objetivo: main.getByText(o1.texto).first() }, { arriba: main.getByText('Objetivos', { exact: true }).first() })

// 4. Anota el resultado de cada objetivo: el logro sale al momento.
await r1.fill(String(o1.resultado))
await r2.fill(String(o2.resultado))
await main.getByText(/Logro /).first().waitFor()
await tomar('04-resultados', { primero: r1, segundo: r2 }, { arriba: main.getByText('Objetivos', { exact: true }).first() })

// 5. Las funciones del MOF: cumplida o en parte, y por qué si fue en parte.
const c1 = main.locator(`input[name="cumplimiento:${idDe(f1.texto)}"][value="${f1.cumplimiento}"]`)
const c2 = main.locator(`input[name="cumplimiento:${idDe(f2.texto)}"][value="${f2.cumplimiento}"]`)
await c1.check()
await c2.check()
const porQue = main.locator(`#comentario-${idDe(f2.texto)}`)
await porQue.fill(f2.comentario)
await tomar('05-funciones', { cumplida: c1.locator('xpath=..'), enParte: c2.locator('xpath=..'), porque: porQue }, { arriba: main.getByText('Funciones del MOF').first() })

// 6. Las dificultades y el plan del mes siguiente.
await main.locator('#dificultades').fill(ALMACEN.dificultades)
await main.locator('#plan-siguiente').fill(ALMACEN.plan)
await tomar('06-plan', { dificultades: main.locator('#dificultades'), plan: main.locator('#plan-siguiente') }, { arriba: main.getByText('Dificultades y plan').first() })

// 7. La evidencia: un PDF inventado, con lo que dice la ventana.
await main.getByRole('button', { name: 'Adjuntar evidencia' }).click()
const ventana = pagina.getByRole('dialog').last()
await ventana.waitFor()
await ventana.getByLabel('Qué muestra').fill('Reporte de RQ atendidos del mes')
await ventana.locator('input[type="file"]').setInputFiles({
  name: 'rq-atendidos.pdf',
  mimeType: 'application/pdf',
  buffer: pdfConTexto(['Reporte de ejemplo', 'RQ atendidos del mes', 'Documento inventado para el video']),
})
await tomar('07-evidencia', { descripcion: ventana.getByLabel('Qué muestra'), boton: ventana.getByRole('button', { name: 'Adjuntar' }) })
await ventana.getByRole('button', { name: 'Adjuntar' }).click()
await ventana.waitFor({ state: 'detached', timeout: 30000 })
await esperar()
await main.getByText('Reporte de RQ atendidos del mes').first().waitFor()
await tomar('08-adjunta', { evidencia: main.getByText('Reporte de RQ atendidos del mes').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]') }, { arriba: main.getByText('Evidencia', { exact: true }).first() })

// 9. Revisar y enviar: la confirmación dice el logro y el plazo.
const revisar = main.getByRole('button', { name: /Revisar y enviar/ })
await revisar.click()
const confirma = pagina.getByRole('dialog').last()
await confirma.waitFor()
const enviar = confirma.getByRole('button', { name: 'Enviar a RR. HH.' })
await tomar('09-confirmar', { resumen: confirma.getByText(/A tiempo/).first(), boton: enviar })
await enviar.click()
await main.getByText(/Enviado a Recursos Humanos el/).first().waitFor({ timeout: 30000 })
await esperar()
await tomar('10-enviado', { enviado: main.getByText(/Enviado a Recursos Humanos el/).first() }, { arriba: main.locator('h1') })

// 11. La base lo tiene: la pantalla no dice «enviado» sin haberlo hecho.
const [inf] = await s.consulta(
  `select estado, logro_pct::float as logro, dias_de_atraso from public.informes_mensuales i join public.areas a on a.id = i.area_id where a.codigo = 'ALM'`,
)
if (inf?.estado !== 'ENVIADO') throw new Error(`El informe de Almacén debería estar ENVIADO y está ${inf?.estado}.`)

await s.cerrar()
const { cerrar } = await import('../../scripts/captura.mjs')
await cerrar()
console.log(`Capturas de ${formato} listas.`)
