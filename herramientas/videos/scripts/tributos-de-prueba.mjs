/**
 * Lo INVENTADO de los tres videos de la orden de pago de tributos (PR 413): Contabilidad la emite,
 * Gerencia la aprueba y Tesorería la paga. Los tres siguen la misma orden, la del IGV; si el video
 * anterior no corrió, el que sigue hace fuera de cámara lo que falta, siempre con la cuenta del
 * puesto que lo hace (nunca ADMIN) y en el banco local.
 */
import { cenido, enLaBaseDelBanco, entrar, pdfConTexto } from './captura.mjs'

/** La orden que siguen los tres videos. El monto es inventado: cada video lo declara en `montosInventados`. */
export const IGV = { tributo: 'IGV', monto: 3450, dias: 5 }
export const VENTANA = '[role="dialog"]:not([data-nextjs-dialog])'

const HOY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
/** El día de hoy en Lima más `dias`, como lo pide un campo de fecha. */
export function dentroDe(dias) {
  const d = new Date(`${HOY()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** La declaración inventada, sin RUC ni número de formulario. */
export const DECLARACION = (nombre) => ({
  name: `Declaración ${nombre}.pdf`,
  mimeType: 'application/pdf',
  buffer: pdfConTexto([`DECLARACIÓN DEL MES: ${nombre}`, 'Documento de prueba del banco local de Metal Work.']),
})

/** El número de la orden vigente de ese tributo que está en ese paso, o vacío. */
export const ordenDeTributo = (tributo, enQueVa) =>
  enLaBaseDelBanco(
    `select o.numero from ordenes_tributo o
      where o.tributo = '${tributo}' and o.anulada_en is null
        and case '${enQueVa}'
              when 'POR_APROBAR' then o.estado = 'POR_APROBAR'
              when 'RECHAZADA' then o.estado = 'RECHAZADA'
              when 'POR_PAGAR' then o.estado = 'APROBADA' and not exists (
                select 1 from ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null)
              when 'PAGADA' then exists (
                select 1 from ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null)
            end
      order by o.creado_en desc limit 1`,
  )

/**
 * Lo que dice la fila de una orden, sin su ancho entero: su nombre con su número, y en qué va. Con la
 * fila de lado a lado la cámara no se acerca y en el teléfono la letra no se lee.
 */
export const loQueDice = (fila) => ({
  nombre: cenido(fila.locator('div.min-w-0').first()),
  va: cenido(fila.locator('div.flex.min-w-0').first()),
})

/** Llena la ventana «Emitir una orden de pago de tributos», sin enviarla. */
export async function llenarLaOrden(v, { tributo, monto, dias }, archivo) {
  await v.locator('select[name="tributo"]').selectOption(tributo)
  await v.locator('input[name="monto"]').fill(monto.toFixed(2))
  await v.locator('input[name="vence"]').fill(dentroDe(dias))
  await v.locator('input[name="archivo"]').setInputFiles(archivo)
}

/** Contabilidad emite una orden, fuera de cámara. Devuelve su número. */
export async function emitirFueraDeCamara(formato, datos, nombre) {
  const { pagina, ir, contexto } = await entrar('contabilidad', formato)
  await ir('/tributos')
  await pagina.locator('[data-emitir-orden=""]').click()
  const v = pagina.locator(VENTANA)
  await v.waitFor()
  await llenarLaOrden(v, datos, DECLARACION(nombre))
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await contexto.close()
  const numero = ordenDeTributo(datos.tributo, 'POR_APROBAR')
  if (!numero) throw new Error(`La orden de ${nombre} no quedó en el banco.`)
  return numero
}

/** Gerencia aprueba la orden o, con `motivo`, la rechaza, fuera de cámara. */
export async function decidirFueraDeCamara(formato, numero, { motivo = null } = {}) {
  const { pagina, ir, contexto } = await entrar('gerencia', formato)
  await ir('/tributos?ver=por-aprobar')
  await pagina.locator(motivo ? `[data-rechazar-orden="${numero}"]` : `[data-aprobar-orden="${numero}"]`).click()
  const v = pagina.locator(VENTANA)
  await v.waitFor()
  if (motivo) await v.locator('textarea[name="motivo"]').fill(motivo)
  await v.locator('button[type="submit"]').click()
  await v.waitFor({ state: 'hidden', timeout: 30000 })
  await contexto.close()
}
