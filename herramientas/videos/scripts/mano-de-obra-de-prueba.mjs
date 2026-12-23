/**
 * El recibo por honorarios de un contratista de mano de obra, ya PAGADO, para el video que solo lo
 * consulta: así no depende de haber capturado antes los cuatro videos del subcontrato. Todo se hace
 * fuera de cámara, en el banco local y con la cuenta del puesto que lo hace: RR. HH. da de alta al
 * soldador, registra su subcontrato y sube su recibo; Gerencia aprueba el costo; Tesorería lo paga.
 * El soldador, su RUC, su cuenta y los importes son los mismos INVENTADOS de esos cuatro videos.
 */
import { enLaBaseDelBanco, entrar } from './captura.mjs'
import { altaContratista, PDF_DE_PRUEBA, reciboDeContratista, rucDePrueba, subcontratoDeManoDeObra } from './honorarios-de-prueba.mjs'

export const SOLDADOR = 'LUIS ROJAS PRUEBA'
export const RECIBO = { numero: 'E001-25', bruto: 1800, retencion: 144, neto: 1656 }
const CODIGO = 'PLA_CM_N3_10_26/44'
const PACTADO = 2800

const estadoDelRecibo = () =>
  enLaBaseDelBanco(
    `select case when exists (select 1 from pagos_recibo_honorarios p where p.recibo_id = r.id and p.anulado_en is null) then 'PAGADO' else 'POR_PAGAR' end
       from recibos_honorarios r where r.numero = '${RECIBO.numero}' and r.anulado_en is null`,
  )

/** Deja pagado el recibo del soldador. Si los videos anteriores ya lo pagaron, no hace nada. */
export async function reciboDeManoDeObraPagado(formato) {
  if (estadoDelRecibo() === 'PAGADO') return
  if (estadoDelRecibo()) throw new Error(`El recibo ${RECIBO.numero} está a medio camino en el banco: rehacer el banco, o correr antes el video de Tesorería que lo paga.`)

  const rrhh = await entrar('rrhh', formato)
  const ruc = rucDePrueba('45170990')
  await altaContratista(rrhh, { ruc, nombre: SOLDADOR })
  const sc = await subcontratoDeManoDeObra(rrhh, {
    ruc,
    descripcion: 'Soldadura de la estructura y los travesaños de la plataforma, con el material que entrega Metal Work.',
    monto: PACTADO,
    codigo: CODIGO,
  })
  await reciboDeContratista(rrhh, sc.id, { numero: RECIBO.numero, bruto: RECIBO.bruto })
  await rrhh.contexto.close()

  // Sin la aprobación de Gerencia, Tesorería no lo puede pagar (migración 20261214100000).
  const gerencia = await entrar('gerencia', formato)
  await gerencia.ir(`/subcontratos/${sc.id}`)
  await gerencia.pagina.locator('[data-aprobar-costo]').click()
  await gerencia.pagina.getByRole('dialog').getByRole('button', { name: 'Aprobar', exact: true }).click()
  await gerencia.pagina.locator('[data-costo="APROBADO"]').waitFor({ timeout: 30000 })
  await gerencia.contexto.close()

  const tesoreria = await entrar('tesoreria', formato)
  await tesoreria.ir('/tesoreria/recibos-por-honorarios')
  await tesoreria.pagina.locator(`main li[data-recibo="${RECIBO.numero}"]`).getByRole('button', { name: 'Registrar pago' }).click()
  const v = tesoreria.pagina.getByRole('dialog')
  await v.waitFor()
  await v.locator('[name="operacion"]').fill('527318')
  await v.locator('[name="caja_id"]').selectOption({ label: 'BCP soles · soles' })
  await v.locator('[name="archivo"]').setInputFiles({ name: 'voucher-recibo.pdf', mimeType: 'application/pdf', buffer: PDF_DE_PRUEBA(`CONSTANCIA DEL PAGO DEL RECIBO ${RECIBO.numero}`) })
  await v.getByRole('button', { name: 'Registrar el pago' }).click()
  await v.waitFor({ state: 'detached', timeout: 30000 })
  await tesoreria.contexto.close()
  if (estadoDelRecibo() !== 'PAGADO') throw new Error(`El recibo ${RECIBO.numero} no quedó pagado en la base.`)
  console.log(`  fuera de cámara: RR. HH. registró el ${sc.numero} y su recibo ${RECIBO.numero}, Gerencia aprobó el costo y Tesorería lo pagó`)
}
