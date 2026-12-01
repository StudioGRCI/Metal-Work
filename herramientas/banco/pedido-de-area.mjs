/**
 * Desde la migración 20261201100000, el RQ de operación que registra un área
 * que no es Requerimientos nace como pedido («En Requerimientos») y no llega a
 * Almacén hasta que Requerimientos lo valida. Las pruebas que registran un RQ
 * con la cuenta de un área y siguen con Almacén o Logística usan esto:
 *
 * - `REGISTRAR_RQ`: el botón del formulario, que dice «Registrar y mandar a
 *   Requerimientos» o «… a Almacén» según quién registra.
 * - `AVISO_RQ`: el aviso de registrado, «Requerimiento RQ-… registrado» o
 *   «Pedido RQ-… registrado».
 * - `validarElPedido(consulta, numero)`: Requerimientos lo valida en la base,
 *   con su cuenta, por la misma función que llama el botón «Validar»
 *   (`validar_requerimiento`), con `set local role authenticated`. Si no es un
 *   pedido no hace nada. Lo que valida la pantalla lo prueba
 *   `probar-rq-pasa-por-requerimientos.mjs`; aquí solo se da el paso para
 *   seguir con lo que cada prueba mira.
 */

export const REGISTRAR_RQ = /^Registrar y mandar a (Almacén|Requerimientos)$/

export const AVISO_RQ = /(Requerimiento|Pedido) RQ-\d{4}-\d{4} registrado/

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function validarElPedido(consulta, numero) {
  const [rq] = await consulta(`select id, estado from public.requerimientos where numero = $1`, [numero])
  if (!rq) throw new Error(`No existe el ${numero} para validarlo`)
  if (rq.estado !== 'PEDIDO') return false
  const [quien] = await consulta(`select id from public.usuarios where correo = 'requerimientos.local@metalwork.test'`)
  if (!quien || !GUID.test(quien.id) || !GUID.test(rq.id)) throw new Error('Falta la cuenta de Requerimientos del banco')
  await consulta(
    `begin;
     select set_config('request.jwt.claim.sub', '${quien.id}', true),
            set_config('request.jwt.claim.role', 'authenticated', true),
            set_config('request.jwt.claims', '{"sub":"${quien.id}","role":"authenticated"}', true);
     set local role authenticated;
     select public.validar_requerimiento('${rq.id}', null);
     commit;`,
  ).catch(async (e) => {
    await consulta('rollback').catch(() => {})
    throw e
  })
  const [despues] = await consulta(`select estado from public.requerimientos where id = $1`, [rq.id])
  if (despues?.estado === 'PEDIDO') throw new Error(`Requerimientos no pudo validar el ${numero}`)
  return true
}
