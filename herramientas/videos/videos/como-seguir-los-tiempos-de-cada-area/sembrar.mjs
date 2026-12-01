/**
 * Lo que otros puestos hacen fuera de cámara para «Cómo seguir los tiempos de
 * cada área por código», con la sesión de cada uno (nunca como dueño de las
 * tablas):
 *
 *   - El supervisor de Producción sube hoy su reporte diario del código
 *     vencido (REP_CM_N3_10_26/42): la plataforma va al 70 %.
 *   - Recursos Humanos ya puso quién lleva dos etapas de otros códigos: el
 *     Habilitado del furgón (por vencer) y el Ensamblaje de la tolva (a
 *     tiempo). Así «Por persona» muestra los tres colores.
 *
 * Todo sale de los datos de demostración del banco local: códigos, clientes,
 * placas y personas inventados. Devuelve los códigos y el nombre de quien se
 * asigna en cámara.
 */
import pg from 'pg'

export const VENCIDO = 'REP_CM_N3_10_26/42'
export const POR_VENCER = 'FUL_CM_N3_10_26/43'
export const A_TIEMPO = 'VPP_CM_N3_10_26/41'
export const ACTIVIDAD = { descripcion: 'Armado del chasis y la plataforma', avance: 70 }
/** A quién asigna RR. HH. en cámara: un soldador de Producción de la demostración. */
export const EN_CAMARA = { nombres: 'JORGE', apellidos: 'QUISPE MAMANI' }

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

  const trabajador = async (apellidos) => {
    const [t] = await consulta('select id::text from public.trabajadores where apellidos = $1 and activo', [apellidos])
    if (!t) throw new Error(`No está ${apellidos} en el personal del banco: rehaz el banco con preparar.sh.`)
    return t.id
  }
  const etapa = async (codigo, nombre) => {
    const [e] = await consulta(
      'select id::text from public.codigo_etapas where codigo_interno = $1 and nombre = $2 and quitada_en is null and padre_id is null',
      [codigo, nombre],
    )
    if (!e) throw new Error(`Falta la etapa «${nombre}» de ${codigo}: rehaz el banco con preparar.sh.`)
    return e.id
  }

  // Que el banco esté como lo dejan los datos de demostración.
  const [{ n: asignadas }] = await consulta(
    `select count(*)::int as n from public.codigo_etapas e
      where e.codigo_interno = $1 and exists (select 1 from public.etapa_responsables r where r.etapa_id = e.id and r.quitado_en is null)`,
    [VENCIDO],
  )
  if (asignadas > 0) throw new Error(`${VENCIDO} ya tiene personas asignadas: rehaz el banco con preparar.sh.`)

  // 1. El reporte diario de hoy del supervisor de Producción, si no está.
  const [{ n: reportes }] = await consulta(
    `select count(*)::int as n from public.reportes_diarios where codigo_interno = $1 and fecha = current_date and anulado_en is null`,
    [VENCIDO],
  )
  if (reportes === 0) {
    const personal = [await trabajador('TORRES CHÁVEZ'), await trabajador('HUAMÁN ROJAS')].map((id) => ({ trabajador_id: id, horas: 8 }))
    await como(
      'sup.prd',
      `select public.registrar_reporte_diario(gen_random_uuid(), current_date, $1, 'Avance de la plataforma',
              'Armado del chasis y montaje de travesaños de la plataforma.', $2::jsonb, null, null)`,
      [VENCIDO, JSON.stringify([{ descripcion: ACTIVIDAD.descripcion, avance: ACTIVIDAD.avance, personal }])],
    )
  }

  // 2. Las dos etapas que RR. HH. ya repartió antes del video.
  const repartir = [
    [await etapa(POR_VENCER, 'Habilitado'), await trabajador('NÚÑEZ PAREDES')],
    [await etapa(A_TIEMPO, 'Ensamblaje'), await trabajador('TORRES CHÁVEZ')],
  ]
  for (const [etapaId, trabajadorId] of repartir) {
    await como('rrhh', 'select public.asignar_responsable_de_etapa($1::uuid, $2::uuid)', [etapaId, trabajadorId])
  }

  // 3. La revisión diaria de las 7:00 a. m., que en producción corre sola (pg_cron, como dueño):
  //    deja los avisos de hoy en la campana y la hora de su corrida en el tablero.
  await consulta('select * from public.revisar_tiempos_de_entrega(current_date)')

  return { consulta, cerrar: () => base.end() }
}
