/**
 * Lo INVENTADO de los videos de la entrega 6 de Administración (PR 380 y 381): contratistas de mano
 * de obra, sus subcontratos y recibos, y el recibo por honorarios del personal de la casa. Todo con
 * la cuenta del puesto que lo hace (RR. HH. o Gerencia), en el banco local. Los RUC llevan su dígito
 * de control para que la base los acepte, pero son de prueba y salen borrosos en el video.
 */
import { escribirCodigo } from '../../banco/campo-codigo.mjs'
import { enLaBaseDelBanco, pdfConTexto } from './captura.mjs'

export const PDF_DE_PRUEBA = (titulo) => pdfConTexto([titulo, 'Documento de prueba del banco local de Metal Work.'])

/** Un RUC de persona natural (10…) con su dígito de control de SUNAT, como `public.ruc_es_valido`. */
export function rucDePrueba(cuerpo) {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  const diez = `10${cuerpo}`.slice(0, 10)
  const suma = [...diez].reduce((t, d, i) => t + Number(d) * pesos[i], 0)
  const dv = (11 - (suma % 11)) % 10
  return `${diez}${dv}`
}

const dialogo = (pagina) => pagina.getByRole('dialog')

// ------------------------------------------------------------------ contratistas de mano de obra

/** RR. HH. da de alta a un contratista de mano de obra (persona natural). Devuelve su id. */
export async function altaContratista({ pagina, ir }, { ruc, nombre }) {
  await ir('/rrhh/subcontratos?vista=subcontratistas')
  await pagina.locator('[data-nuevo-subcontratista]').click()
  const v = dialogo(pagina)
  await v.waitFor()
  await v.locator('input[name="ruc"]').fill(ruc)
  await v.locator('input[name="nombre"]').fill(nombre)
  await v.locator('input[name="banco"]').fill('BCP')
  await v.locator('input[name="numero_cuenta"]').fill(`191${ruc.slice(-8)}`)
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  const id = enLaBaseDelBanco(`select id from subcontratistas where ruc = '${ruc}'`)
  if (!id) throw new Error(`El contratista ${nombre} no quedó en la base.`)
  return id
}

/** RR. HH. registra un subcontrato de mano de obra del contratista. Devuelve { id, numero }. */
export async function subcontratoDeManoDeObra({ pagina, ir }, { ruc, descripcion, monto, codigo }) {
  await ir('/rrhh/subcontratos')
  await pagina.locator('[data-nuevo-subcontrato]').click()
  const v = dialogo(pagina)
  await v.waitFor()
  await pagina.getByRole('combobox', { name: 'Subcontratista' }).click()
  await pagina.keyboard.type(ruc)
  await pagina.getByRole('option', { name: new RegExp(ruc) }).first().click()
  await v.locator('textarea[name="descripcion"]').fill(descripcion)
  await escribirCodigo(v.locator('input[name="codigo_interno"]'), codigo)
  await v.locator('input[name="monto"]').fill(String(monto))
  await v.locator('select[name="area"]').selectOption('PRD')
  await v.getByRole('button', { name: 'Registrar subcontrato' }).click()
  await pagina.waitForURL(/\/rrhh\/subcontratos\/[0-9a-f-]{36}$/, { timeout: 30000 })
  await pagina.waitForLoadState('networkidle')
  const id = pagina.url().match(/subcontratos\/([0-9a-f-]{36})/)[1]
  return { id, numero: enLaBaseDelBanco(`select numero from subcontratos where id = '${id}'`) }
}

/** RR. HH. sube un recibo por honorarios del contratista desde la ficha del subcontrato. */
export async function reciboDeContratista({ pagina, ir }, subcontratoId, { numero, bruto }) {
  await ir(`/rrhh/subcontratos/${subcontratoId}`)
  await pagina.locator('[data-subir-recibo]').click()
  const v = dialogo(pagina)
  await v.waitFor()
  await v.locator('input[name="numero"]').fill(numero)
  await v.locator('input[name="monto_bruto"]').fill(String(bruto))
  await v.locator('input[type="file"]').setInputFiles({ name: `RxH ${numero}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`RECIBO POR HONORARIOS ${numero}`) })
  await v.getByRole('button', { name: 'Registrar recibo' }).click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
}

// ------------------------------------------------------------------ recibo por honorarios del personal

/**
 * Una persona activa, con cuenta para el pago y sin ficha de recibo por honorarios. Que tampoco
 * cobre días en una planilla diaria: desde el PR 448 el recibo no paga los mismos días.
 */
export function personaSinRxh(excepto = []) {
  const fuera = excepto.length ? `and t.id not in (${excepto.map((i) => `'${i}'`).join(',')})` : ''
  const fila = enLaBaseDelBanco(
    `select t.id || '|' || trim(t.nombres || ' ' || t.apellidos) from trabajadores t
      where t.activo and exists (select 1 from trabajador_cuentas c where c.trabajador_id = t.id)
        and not exists (select 1 from trabajador_rxh x where x.trabajador_id = t.id)
        and not exists (select 1 from planilla_diaria_detalle d join planilla_diaria_personas pp on pp.id = d.persona_id
                          join planillas_diarias p on p.id = pp.planilla_id
                         where d.trabajador_id = t.id and p.anulado_en is null) ${fuera}
      order by t.apellidos limit 1`,
  )
  if (!fila) throw new Error('No queda una persona activa con cuenta y sin ficha de recibo por honorarios: rehacer el banco.')
  const [id, nombre] = fila.split('|')
  return { id, nombre }
}

/** RR. HH. marca en la hoja de la persona que emite recibo, con su RUC y su monto fijo mensual. */
export async function marcarRxh({ pagina, ir }, personaId, { ruc, monto }, { antesDeGuardar } = {}) {
  await ir(`/rrhh/personal/${personaId}`)
  await pagina.locator('[data-rxh-de-la-persona] [data-ficha-rxh]').click()
  const v = dialogo(pagina)
  await v.waitFor()
  await v.locator('input[name="ruc"]').fill(ruc)
  await v.locator('input[name="monto_fijo"]').fill(String(monto))
  await v.locator('select[name="frecuencia"]').selectOption('MENSUAL')
  await pagina.evaluate(() => document.activeElement?.blur())
  if (antesDeGuardar) await antesDeGuardar(v)
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await pagina.locator('[data-cargar-rxh]').waitFor({ timeout: 30000 })
}

/** RR. HH. carga el recibo del periodo con su PDF. Devuelve el id del recibo. */
export async function cargarRxh({ pagina, ir }, personaId, { numero }, { antesDeGuardar } = {}) {
  await ir(`/rrhh/personal/${personaId}`)
  await pagina.locator('[data-cargar-rxh]').click()
  const v = dialogo(pagina)
  await v.waitFor()
  await v.locator('input[name="numero"]').fill(numero)
  await v.locator('input[name="archivo"]').setInputFiles({ name: `RxH ${numero}.pdf`, mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`RECIBO POR HONORARIOS ${numero}`) })
  await pagina.evaluate(() => document.activeElement?.blur())
  if (antesDeGuardar) await antesDeGuardar(v)
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  const id = enLaBaseDelBanco(`select id from rxh_personal where numero = '${numero}'`)
  if (!id) throw new Error(`El recibo ${numero} no quedó en la base.`)
  return id
}

/** Gerencia aprueba el recibo del personal desde su lista. */
export async function aprobarRxh({ pagina, ir }, numero) {
  await ir('/rrhh/recibos-por-honorarios?ver=por-aprobar')
  await pagina.locator(`[data-aprobar-rxh="${numero}"]`).click()
  const v = dialogo(pagina)
  await v.waitFor()
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  if (enLaBaseDelBanco(`select estado from rxh_personal where numero = '${numero}'`) !== 'APROBADO') throw new Error(`El recibo ${numero} no quedó aprobado.`)
}
