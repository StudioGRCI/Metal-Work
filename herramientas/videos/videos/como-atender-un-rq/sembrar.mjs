/**
 * Lo que otros puestos hacen fuera de cámara para «Cómo atender un RQ», con la
 * sesión de cada uno (nunca como dueño de las tablas). Es el tercer video de la
 * cadena del RQ: antes corren «Cómo pedir material para una OT» (Diseño pide 6
 * faros ámbar y 1 alarma de retroceso para la OT 0003-2026) y «Cómo validar el
 * RQ de otra área» (Requerimientos lo valida para Maestranza). Ese pedido es el
 * que Almacén atiende aquí.
 *
 *   - En el almacén hay 4 faros y 3 alarmas: faltan 2 faros.
 *   - El supervisor de Producción pide 20 lijas de fierro para su área (hay
 *     30): gasto operativo, sin unidad ni OT. Requerimientos lo valida. No van
 *     guantes ni otro EPP, que piden además el formato de entrega firmado, ni
 *     la lija «ASA #80»: el OCR de la revisión lee «#80» como el monto «$80».
 *
 * Todo es inventado y del banco local. Devuelve el id y el número de cada RQ,
 * y `comprar()`: Logística emite la OC de lo que faltó, con su fecha.
 */
import pg from 'pg'

export const RQ_UNIDAD = {
  faros: { codigo: 'SE-AL-00010', pide: 6, hay: 4 },
  alarma: { codigo: 'SE-AL-00006', pide: 1, hay: 3 },
}
export const RQ_AREA = {
  justificacion: 'Lijas para preparar las planchas antes de pintar.',
  lijas: { codigo: 'CI-LJ-FE-CD-00016', pide: 20, hay: 30 },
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

  /** `sql` con la sesión del puesto, con su rol y su permiso. */
  async function como(puesto, sql, valores = []) {
    await base.query('begin')
    try {
      const [u] = await consulta('select id::text from public.usuarios where correo = $1', [cuenta(puesto)])
      if (!u) throw new Error(`Falta la cuenta ${cuenta(puesto)}: corre antes preparar.sh.`)
      await base.query(
        `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
                set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
        [u.id],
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

  const material = async (codigo) => {
    const [m] = await consulta('select id::text from public.materiales where codigo = $1', [codigo])
    if (!m) throw new Error(`No está el material ${codigo} en el banco.`)
    return m.id
  }
  const faros = await material(RQ_UNIDAD.faros.codigo)
  const alarma = await material(RQ_UNIDAD.alarma.codigo)
  const lijas = await material(RQ_AREA.lijas.codigo)

  // El pedido de la cadena: el que Diseño hizo y Requerimientos validó, esperando a Almacén.
  const [unidad] = await consulta(
    `select r.id::text, r.numero from public.requerimientos r
      where r.estado = 'POR_ATENDER' and r.validado_en is not null
        and exists (select 1 from public.requerimiento_lineas l where l.requerimiento_id = r.id and l.material_id = $1::uuid)
      order by r.creado_en desc limit 1`,
    [faros],
  )
  if (!unidad) throw new Error('No está el pedido validado de los faros: corre antes los videos «Cómo pedir material para una OT» y «Cómo validar el RQ de otra área».')

  // El stock del almacén: que haya exactamente lo que el video dice.
  for (const [id, quiere] of [[faros, RQ_UNIDAD.faros.hay], [alarma, RQ_UNIDAD.alarma.hay], [lijas, RQ_AREA.lijas.hay]]) {
    const [{ hay }] = await consulta('select coalesce(disponible, 0)::float as hay from public.v_existencias_materiales where material_id = $1', [id]).then(
      (f) => (f.length ? f : [{ hay: 0 }]),
    )
    if (hay > quiere) throw new Error(`Ya hay ${hay} de un material del video: rehaz el banco con preparar.sh.`)
    if (hay < quiere) {
      await consulta(
        `insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
         select gen_random_uuid(), 'INGRESO', $1::uuid, $2, 'INGRESO_GENERAL', 'Conteo del banco', u.id from public.usuarios u where u.correo = $3`,
        [id, quiere - hay, cuenta('almacen')],
      )
    }
  }

  const area = async (codigo) => (await consulta('select id::text from public.areas where codigo = $1', [codigo]))[0].id
  const delArea = { id: crypto.randomUUID() }
  await como('sup.prd', `select public.emitir_requerimiento_del_area($1, $2, $3, null, $4::jsonb)`, [
    delArea.id,
    await area('PRD'),
    RQ_AREA.justificacion,
    JSON.stringify([{ material_id: lijas, cantidad: RQ_AREA.lijas.pide }]),
  ])
  // Requerimientos lo valida y pasa a Almacén, como cualquier pedido de un área.
  await como('requerimientos', 'select public.validar_requerimiento($1, null)', [delArea.id])
  delArea.numero = (await consulta('select numero from public.requerimientos where id = $1', [delArea.id]))[0].numero

  /** Logística compra los faros que faltaron: una OC con la fecha en que llega. */
  async function comprar(dias = 3) {
    await consulta(
      `insert into public.proveedores (numero_documento, razon_social)
       select r, 'PROVEEDOR DEL BANCO'
         from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(100000, 100200) n, generate_series(0, 9) d) x
        where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores where activo)
        order by r limit 1
       on conflict do nothing`,
    )
    const [prov] = await consulta('select id::text from public.proveedores where activo order by razon_social limit 1')
    const [{ fecha }] = await consulta(`select to_char((now() at time zone 'America/Lima')::date + $1::int, 'YYYY-MM-DD') as fecha`, [dias])
    const [linea] = await consulta('select id::text from public.requerimiento_lineas where requerimiento_id = $1 and material_id = $2', [unidad.id, faros])
    const oc = crypto.randomUUID()
    const falta = RQ_UNIDAD.faros.pide - RQ_UNIDAD.faros.hay
    await como('logistica', `select public.emitir_compra_de_requerimientos($1, $2::jsonb, $3, 'Cotización del banco', $4::date, 'CONTADO', 0, 'PEN', true)`, [
      oc,
      JSON.stringify([{ material_id: faros, cantidad: falta, precio: 1, insumos: [linea.id] }]),
      prov.id,
      fecha,
    ])
    const [{ aprobacion }] = await consulta('select aprobacion from public.ordenes_compra_materiales where id = $1', [oc])
    if (aprobacion !== 'APROBADA' && aprobacion !== 'NO_REQUIERE') await como('gerencia', 'select public.aprobar_compra($1)', [oc])
    return fecha
  }

  return { unidad, delArea, comprar, cerrar: () => base.end(), consulta }
}
