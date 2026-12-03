/**
 * Lo que pasa fuera de cámara para «Cómo autorizar los insumos de un RQ», con la sesión de cada
 * puesto (nunca como dueño de las tablas):
 *
 *   - El supervisor de Producción pide más electrodos de los que le quedan por pedir según el metrado
 *     de Diseño para la unidad VPP_CM_N3_10_26/41 (la demostración trae 45 KG metrados y 10 ya pedidos).
 *   - El supervisor escribe por qué hace falta (el sustento).
 *   - Requerimientos valida el pedido del área.
 *
 * En cámara, Requerimientos lo ve en «Insumos por autorizar» y le da su visto (desde la migración
 * 20261203400000 el visto es suyo; Diseño solo consulta). Todo es inventado y del banco local.
 */
import pg from 'pg'

export const PEDIDO = {
  unidad: 'VPP_CM_N3_10_26/41',
  justificacion: 'Soldadura del faldón trasero y del tolvín: se repite el cordón de la unión.',
  codigo: 'ELE-7018',
  pide: 60,
  sustento: 'El plano de la tolva cambió de revisión y sumó dos travesaños; se repite el cordón del faldón.',
}
const cuenta = (puesto) => `${puesto}.local@metalwork.test`

export async function sembrar() {
  const base = new pg.Client({
    host: process.env.PGHOST ?? '/tmp',
    port: Number(process.env.PGPORT ?? 5433),
    user: process.env.PGUSER ?? 'postgres',
    database: process.env.BANCO_BASE ?? 'mw_demo',
  })
  await base.connect()
  const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows
  const idDe = async (puesto) => {
    const [u] = await consulta('select id::text from public.usuarios where correo = $1', [cuenta(puesto)])
    if (!u) throw new Error(`Falta la cuenta ${cuenta(puesto)}: corre antes preparar.sh.`)
    return u.id
  }
  /** `sql` con la sesión del puesto, con su rol y su permiso. */
  async function como(puesto, sql, valores = []) {
    const yo = await idDe(puesto)
    await base.query('begin')
    try {
      await base.query(
        `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
        [yo],
      )
      await base.query('set local role authenticated')
      const filas = await consulta(sql, valores)
      await base.query('commit')
      return filas
    } catch (e) {
      await base.query('rollback')
      throw e
    }
  }

  const [mat] = await consulta('select id::text from public.materiales where codigo = $1', [PEDIDO.codigo])
  if (!mat) throw new Error(`No está el material ${PEDIDO.codigo} en el banco.`)
  const [{ id: area }] = await consulta(`select id::text from public.areas where codigo = 'PRD'`)

  const rq = crypto.randomUUID()
  await como('sup.prd', `select public.emitir_requerimiento($1, 'OPERACION', $2, $3, $4, null, $5::jsonb)`, [
    rq, area, PEDIDO.unidad, PEDIDO.justificacion, JSON.stringify([{ material_id: mat.id, cantidad: PEDIDO.pide }]),
  ])
  const [{ numero }] = await consulta('select numero from public.requerimientos where id = $1', [rq])
  // Quien lo pidió cuenta por qué hace falta (lo mismo que hace «Escribir el sustento» en su tarjeta).
  await como('sup.prd', `select public.sustentar_insumos($1, $2::jsonb)`, [rq, JSON.stringify([{ item: 1, sustento: PEDIDO.sustento }])])
  // El pedido de un área lo valida primero Requerimientos; después le da el visto, que es lo que se ve en cámara.
  await como('requerimientos', `select public.validar_requerimiento($1, null)`, [rq])
  return { rq, numero, como, cerrar: () => base.end(), consulta }
}
