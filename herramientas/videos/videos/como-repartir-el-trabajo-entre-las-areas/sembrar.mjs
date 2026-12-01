/**
 * Lo que se hace fuera de cámara para «Cómo repartir el trabajo entre las
 * áreas», con la sesión de cada puesto (nunca como dueño de las tablas):
 *
 *   - Deja sin etapas la unidad del video (VSC_SR_O4_11_26/45, la OT 0006-2026
 *     de la demostración): el supervisor quita las subetapas que hubiera puesto
 *     y Recursos Humanos, las etapas. Quitar no borra: quedan en el historial.
 *
 * Todo sale de los datos de demostración del banco local: códigos, clientes y
 * unidades inventados.
 */
import pg from 'pg'

export const CODIGO = 'VSC_SR_O4_11_26/45'
/** Lo que RR. HH. reparte en cámara: nombre, área y días desde hoy para empezar y comprometer. */
export const ETAPAS = [
  { nombre: 'Habilitado', area: 'Maestranza', empieza: 0, comprometida: 5 },
  { nombre: 'Ensamblaje', area: 'Producción', empieza: 5, comprometida: 12 },
  { nombre: 'Arenado y pintura', area: 'Acabados', empieza: 12, comprometida: 16 },
]
/** A cuántos días pasa la fecha comprometida de Habilitado al moverla. */
export const NUEVA_COMPROMETIDA = 7
/** Por qué se mueve: va al área con el aviso y queda en el historial. */
export const MOTIVO = 'Falta la plancha de 6 mm'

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

  // Las subetapas, cada una con el supervisor de su área; después, las etapas con RR. HH.
  const subetapas = await consulta(
    `select e.id::text, a.codigo as area from public.codigo_etapas e join public.areas a on a.id = e.area_id
      where e.codigo_interno = $1 and e.quitada_en is null and e.padre_id is not null`,
    [CODIGO],
  )
  for (const s of subetapas) await como(`sup.${s.area.toLowerCase()}`, 'select public.quitar_etapa_codigo($1::uuid)', [s.id])
  const etapas = await consulta(`select id::text from public.codigo_etapas where codigo_interno = $1 and quitada_en is null`, [CODIGO])
  for (const e of etapas) await como('rrhh', 'select public.quitar_etapa_codigo($1::uuid)', [e.id])

  const [{ hoy }] = await consulta(`select to_char(current_date, 'YYYY-MM-DD') as hoy`)
  return { consulta, hoy, cerrar: () => base.end() }
}
