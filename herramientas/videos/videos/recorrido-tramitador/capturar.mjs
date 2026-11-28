/**
 * Las capturas del recorrido completo del Tramitador: todo lo que tiene su
 * puesto, igual que su manual. Con la cuenta de prueba
 * (`tramitador.local@metalwork.test`) en el banco local.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-tramitador/capturar.mjs horizontal
 *
 * Antes, el banco recién preparado (`herramientas/banco/preparar.sh`).
 *
 * Fuera de cámara, con la sesión del Tramitador, siembra lo que un tramitador
 * tiene en una semana cualquiera: un certificado de Defensa Civil concluido que
 * vence pronto (para «Renovar ahora»), una licencia que vence en cinco días, un
 * permiso que ya pasó su fecha límite y unas placas registradas por error (para
 * pedir su anulación). Luego corre la revisión de cada mañana, que deja los
 * avisos en su campana. En cámara: su Dashboard y su menú, y las cinco tareas
 * del manual, de registrar un trámite a pedir su anulación.
 */
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { conectar } from '../../scripts/banco.mjs'
import { abrir, cenido, cerrar, formatoPedido, pdfConTexto } from '../../scripts/captura.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const PLACA = 'D8M-506'
const ASUNTO = `Tarjeta de propiedad de la unidad ${PLACA}`
const EXPEDIENTE = 'T-4521'
const GESTION = 'Se presentó el expediente en ventanilla; queda para revisión.'
const OBSERVACION = 'Falta la copia legalizada de la factura de la carrocería.'
const ITSE = 'Certificado de Defensa Civil del taller'
const LICENCIA = 'Licencia de funcionamiento del taller'
const PERMISO = 'Renovación del permiso del MTC'
const PLACAS = 'Placas de la unidad B7T-329'
const MOTIVO = 'La unidad ya tiene placa: se registró por error.'
const dia = (n) => {
  const d = new Date(Date.now() + n * 86400000 - 5 * 3600000)
  return d.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------- fuera de cámara
const b = await conectar()
// Si ya están (una corrida anterior), se usan los mismos: un trámite no se borra.
const yaEsta = async (asunto) => (await b.consulta('select id::text, numero from public.tramites where asunto = $1 order by creado_en limit 1', [asunto]))[0]
const tipo = async (nombre) => (await b.consulta('select id::text from public.tramite_tipos where nombre = $1', [nombre]))[0].id
const registrar = async (tipoNombre, unidad, asunto, entidad, inicio, limite) => {
  const hay = await yaEsta(asunto)
  if (hay) return hay
  const [r] = await b.como(
    'tramitador',
    `select tramite::text as id, numero_tramite as numero from public.tramites_registrar(gen_random_uuid(), $1, $2, null, $3, $4, null, $5, $6, null)`,
    [await tipo(tipoNombre), unidad, asunto, entidad, inicio, limite],
  )
  return r
}
const itseYa = await yaEsta(ITSE)
const itse = await registrar('Certificado de Defensa Civil (ITSE)', null, ITSE, 'Municipalidad', dia(-370), dia(-340))
const tra = await b.idDe('tramitador')
const ruta = `${itse.id}/${crypto.randomUUID()}.pdf`
if (!itseYa) await b.consulta(`insert into storage.objects (bucket_id, name, owner_id, metadata) values ('tramites', $1, $2, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048))`, [ruta, tra])
if (!itseYa) await b.como('tramitador', 'select public.tramites_concluir(gen_random_uuid(), $1, $2, $3, $4, $5)', [itse.id, ruta, 'certificado-itse.pdf', dia(-345), dia(45)])
await registrar('Licencia de funcionamiento', null, LICENCIA, 'Municipalidad', dia(-20), dia(5))
const permiso = await registrar('Permiso del MTC', null, PERMISO, 'MTC', dia(-40), dia(-1))
const [{ id: unidadB7T }] = await b.consulta(`select id::text from public.unidades where placa = 'B7T-329'`)
const placas = await registrar('Placas', unidadB7T, PLACAS, 'SUNARP', null, dia(30))
await b.consulta('select * from public.revisar_tramites()')

// ---------------------------------------------------------------- en cámara
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'tramitador' })
const menuDe = (nombre) => pagina.locator('nav[aria-label="Menú principal"]').getByRole('link', { name: nombre })

// Lo que tienes: el Dashboard dice qué te toca, el menú y la campana.
await ir('/')
const teToca = pagina.locator('[data-te-toca]')
const campana = pagina.locator('button[aria-label^="Avisos"]')
await tomar('01-dashboard', { teToca, menu: menuDe(/^Trámites/), campana })

// La lista, en sus siete vistas.
await ir('/tramites')
const vistas = pagina.locator('main').getByRole('link', { name: /^En curso/ }).locator('xpath=..')
const vencido = pagina.locator('main').getByText(permiso.numero).first().locator('xpath=ancestor::tr[1]')
await tomar('02-lista', { vistas: cenido(vistas), vencido })

// Tarea 1: registrar un trámite.
const botonRegistrar = pagina.getByRole('button', { name: 'Registrar trámite' })
await tomar('03-registrar', { registrar: botonRegistrar })
await botonRegistrar.click()
const v = pagina.locator('[role="dialog"]')
await v.waitFor()
await v.locator('#tramite-tipo').selectOption({ label: 'Tarjeta de propiedad' })
await v.locator('#tramite-unidad').click()
await pagina.getByPlaceholder('Placa, código interno o cliente…').fill(PLACA)
await pagina.getByRole('option', { name: new RegExp(PLACA) }).first().click()
const cliente = v.locator('[data-cliente-de-la-unidad]')
await cliente.waitFor()
await tomar('04-tipo-y-unidad', { tipo: v.locator('#tramite-tipo'), unidad: v.locator('#tramite-unidad'), cliente: cenido(cliente) })
await v.locator('#tramite-asunto').fill(ASUNTO)
await v.locator('#tramite-expediente').fill(EXPEDIENTE)
await v.locator('#tramite-limite').fill(dia(20))
await v.locator('#tramite-limite').blur()
const enviar = v.getByRole('button', { name: 'Registrar el trámite' })
await tomar('05-datos', { asunto: v.locator('#tramite-asunto'), expediente: v.locator('#tramite-expediente'), fechas: v.locator('#tramite-limite') })
await tomar('05-enviar', { enviar })
await enviar.click()
const aviso = pagina.getByText(/Trámite TR-\d{4}-\d{4} registrado/).first()
await aviso.waitFor({ timeout: 30000 })
const numero = (await aviso.innerText()).match(/TR-\d{4}-\d{4}/)[0]
await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await tomar('06-registrado', { aviso: cenido(aviso) })

// Tarea 2: llevar el expediente.
const [{ id: nuevo }] = await b.consulta('select id::text from public.tramites where numero = $1', [numero])
await ir(`/tramites/${nuevo}`)
const actualizar = pagina.getByRole('button', { name: 'Actualizar', exact: true })
await tomar('07-ficha', { titulo: pagina.locator('main h1'), actualizar }, { arriba: pagina.locator('main h1') })
await actualizar.click()
const va = pagina.locator('[role="dialog"]', { has: pagina.locator(`#actualizar-nota-${nuevo}`) })
await va.waitFor()
await va.locator('label', { has: pagina.locator('input[name="estado"][value="OBSERVADO"]') }).click()
await va.locator(`#actualizar-inicio-${nuevo}`).fill(dia(0))
await va.locator(`#actualizar-nota-${nuevo}`).fill(OBSERVACION)
await va.locator(`#actualizar-nota-${nuevo}`).blur()
const observado = va.locator('label', { has: pagina.locator('input[name="estado"][value="OBSERVADO"]') })
await tomar('08-observado', { estado: observado, nota: va.locator(`#actualizar-nota-${nuevo}`) })
await va.getByRole('button', { name: 'Guardar' }).click()
await va.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')

const subir = pagina.getByRole('button', { name: 'Subir archivo' })
const anotar = pagina.getByRole('button', { name: 'Anotar gestión' })
await tomar('09-expediente', { subir, anotar }, { arriba: pagina.getByRole('heading', { name: 'Expediente' }) })
await subir.click()
const vs = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Guardar en el expediente' }) })
await vs.waitFor()
await vs.locator('label', { has: pagina.locator('input[name="clase"][value="CARGO"]') }).click()
const cargo = join(tmpdir(), 'cargo-de-presentacion.pdf')
writeFileSync(cargo, pdfConTexto(['CARGO DE PRESENTACION (documento de prueba)', `Expediente ${EXPEDIENTE}`, ASUNTO]))
await vs.locator('input[type="file"]').setInputFiles(cargo)
await tomar('10-subir', { clase: vs.locator('label', { has: pagina.locator('input[name="clase"][value="CARGO"]') }), guardar: vs.getByRole('button', { name: 'Guardar en el expediente' }) })
await vs.getByRole('button', { name: 'Guardar en el expediente' }).click()
await vs.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')

await anotar.click()
const vg = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Anotar la gestión' }) })
await vg.waitFor()
await vg.locator('[id^="gestion-detalle-"]').fill(GESTION)
await tomar('11-gestion', { fecha: vg.locator('[id^="gestion-fecha-"]'), detalle: vg.locator('[id^="gestion-detalle-"]') })
await vg.getByRole('button', { name: 'Anotar la gestión' }).click()
await vg.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const retirar = pagina.getByRole('button', { name: /^Retirar / }).first()
const gestionAnotada = pagina.locator('main').getByText(GESTION).first()
await tomar('12-con-todo', { retirar, gestion: cenido(gestionAnotada) }, { arriba: pagina.getByRole('heading', { name: 'Expediente' }) })

// Tarea 3: cerrar con el documento final.
await ir(`/tramites/${nuevo}`)
const cerrarCon = pagina.getByRole('button', { name: 'Cerrar con el documento final' })
await tomar('13-cerrar', { cerrarCon }, { arriba: pagina.locator('main h1') })
await cerrarCon.click()
const vc = pagina.locator('[role="dialog"]', { has: pagina.getByRole('button', { name: 'Cerrar el trámite' }) })
await vc.waitFor()
const final = join(tmpdir(), 'tarjeta-de-propiedad.pdf')
writeFileSync(final, pdfConTexto(['TARJETA DE PROPIEDAD (documento de prueba)', `Unidad ${PLACA}`]))
await vc.locator('input[type="file"]').setInputFiles(final)
await tomar('14-documento-final', { fecha: vc.locator('[id^="cierre-fecha-"]'), archivo: vc.locator('[id^="cierre-archivo-"]').locator('xpath=ancestor::div[1]'), enviar: vc.getByRole('button', { name: 'Cerrar el trámite' }) })
await vc.getByRole('button', { name: 'Cerrar el trámite' }).click()
await vc.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
const concluido = pagina.locator('main').getByText('Concluido', { exact: true }).first()
await concluido.waitFor({ timeout: 30000 })
await tomar('15-concluido', { estado: concluido }, { arriba: pagina.locator('main h1') })

// Tarea 4: los avisos de la campana y la renovación.
await ir('/')
await campana.click()
const panel = pagina.locator('#panel-avisos')
await panel.waitFor()
await pagina.waitForTimeout(600)
await tomar('16-avisos', { panel })
await pagina.keyboard.press('Escape')
await ir(`/tramites/${itse.id}`)
const renovar = pagina.getByRole('button', { name: 'Renovar ahora' })
await tomar('17-renovar', { renovar, vigencia: cenido(pagina.locator('main').getByText(/^Vale hasta el/).first()) }, { arriba: pagina.locator('main h1') })
await renovar.click()
const vr = pagina.getByRole('dialog', { name: /Renovar el trámite/ })
await vr.waitFor()
await tomar('18-abrir-renovacion', { abrir: vr.getByRole('button', { name: 'Abrir la renovación' }) })
await vr.getByRole('button', { name: 'Abrir la renovación' }).click()
await vr.waitFor({ state: 'hidden', timeout: 30000 })
await pagina.waitForLoadState('networkidle')
await ir('/tramites')
const tipos = pagina.locator('#tipos-de-tramite')
await tipos.evaluate((el) => { el.open = true })
await pagina.waitForTimeout(300)
await tomar('19-tipos', { tipos: tipos.locator('summary').first(), agregar: pagina.getByRole('button', { name: 'Agregar tipo' }) }, { arriba: tipos })

// Tarea 5: pedir la anulación.
await ir(`/tramites/${placas.id}`)
const pedir = pagina.getByRole('button', { name: 'Pedir anulación' })
await tomar('20-pedir', { pedir }, { arriba: pagina.locator('main h1') })
await pedir.click()
const vp = pagina.locator('[role="dialog"]', { has: pagina.locator(`#pedir-anulacion-${placas.id}`) })
await vp.waitFor()
await vp.locator(`#pedir-anulacion-${placas.id}`).fill(MOTIVO)
await tomar('21-motivo', { motivo: vp.locator(`#pedir-anulacion-${placas.id}`), enviar: vp.getByRole('button', { name: 'Pedir la anulación' }) })
await vp.getByRole('button', { name: 'Pedir la anulación' }).click()
await vp.waitFor({ state: 'hidden', timeout: 30000 })
await ir('/tramites?vista=por-anular')
const porAnular = pagina.locator('main').getByText(placas.numero).first().locator('xpath=ancestor::tr[1]')
await tomar('22-por-anular', { fila: porAnular })

await cerrar()
await b.cerrar()
console.log(`Capturas de ${formato} listas. Trámite de prueba: ${numero}.`)
