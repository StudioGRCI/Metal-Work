/**
 * Lo que pasa fuera de cámara en los tres videos del informe mensual («Cómo
 * fijar las funciones y objetivos de cada área», «Cómo elaborar y enviar tu
 * informe mensual» y «Cómo leer los informes del mes»), con la sesión de cada
 * puesto y nunca como dueño de las tablas.
 *
 * Todo sale de los datos de demostración del banco local: áreas, cuentas y
 * textos inventados. Cada video pide el banco recién preparado
 * (`herramientas/banco/preparar.sh`): lo que registra queda y no se borra.
 *
 *   const s = await sembrar({ objetivos: true, enviar: true })
 *   … en cámara …
 *   await s.cerrar()
 *
 * - Siempre: el administrador pone como responsables de Almacén y Logística a
 *   sus cuentas (lo que hace en Configuración).
 * - `objetivos`: RR. HH. registra las funciones y los objetivos de Almacén y de
 *   Logística. Al registrarlos, cada informe del mes se abre solo y le avisa a
 *   su jefe.
 * - `enviar`: el jefe de Almacén escribe su informe y lo envía; el de Logística
 *   lo deja en elaboración.
 */
import pg from 'pg'

/** Lo que RR. HH. registra en Almacén. Los videos lo escriben con estas mismas constantes. */
export const ALMACEN = {
  objetivos: [
    { texto: 'Atender a tiempo los requerimientos de las áreas', indicador: 'RQ atendidos en 48 horas entre RQ recibidos', meta: 95, unidad: 'PORCENTAJE', sentido: 'MAS', peso: 60, resultado: 76 },
    { texto: 'Mantener el inventario cuadrado con el sistema', indicador: 'Diferencias del conteo físico', meta: 3, unidad: 'UNIDADES', sentido: 'MENOS', peso: 40, resultado: 2 },
  ],
  funciones: [
    { texto: 'Recibir, guardar y entregar los materiales con su documento', cumplimiento: 'CUMPLIDA', comentario: null },
    { texto: 'Llevar el kardex de cada material al día', cumplimiento: 'PARCIAL', comentario: 'Faltó personal los dos últimos viernes' },
  ],
  dificultades: 'Faltó personal en las dos últimas semanas del mes.',
  plan: 'Repartir el conteo del kardex entre dos personas cada viernes.',
}

/** Lo de Logística: su informe queda en elaboración. */
export const LOGISTICA = {
  objetivos: [
    { texto: 'Programar las compras aprobadas en el día', indicador: 'Compras programadas el mismo día entre compras aprobadas', meta: 90, unidad: 'PORCENTAJE', sentido: 'MAS', peso: 100 },
  ],
  funciones: [{ texto: 'Cotizar con tres proveedores cada compra mayor', cumplimiento: null, comentario: null }],
}

const cuenta = (puesto) => `${puesto}.local@metalwork.test`

export async function sembrar({ objetivos = false, enviar = false } = {}) {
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

  const [{ n }] = await consulta('select count(*)::int as n from public.area_objetivos')
  if (n > 0) throw new Error('El banco ya tiene funciones y objetivos registrados: rehazlo con preparar.sh.')

  // 1. El administrador pone a los responsables, como en Configuración.
  await consulta(
    `update public.areas a set jefe_id = u.id from public.usuarios u
      where (a.codigo, u.correo) in (('ALM', $1), ('LOG', $2))`,
    [cuenta('almacen'), cuenta('logistica')],
  )

  const [{ mes }] = await consulta(`select public.mes_en_curso_lima()::text as mes`)
  const areaDe = async (codigo) => (await consulta('select id::text from public.areas where codigo = $1', [codigo]))[0].id

  if (objetivos) {
    // 2. RR. HH. registra lo que rige este mes en Almacén y en Logística.
    const registrar = async (codigo, tipo, r) =>
      como(
        'rrhh',
        `select public.rrhh_registrar_objetivo_area(gen_random_uuid(), $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::date)`,
        [await areaDe(codigo), tipo, r.texto, r.indicador ?? null, r.meta ?? null, r.unidad ?? null, r.sentido ?? null, r.peso ?? null, mes],
      )
    for (const [codigo, datos] of [['ALM', ALMACEN], ['LOG', LOGISTICA]]) {
      for (const o of datos.objetivos) await registrar(codigo, 'OBJETIVO', o)
      for (const f of datos.funciones) await registrar(codigo, 'FUNCION', f)
    }
  }

  if (enviar) {
    // 3. El jefe de Almacén escribe su informe y lo envía.
    const [inf] = await consulta(`select id::text from public.informes_mensuales where area_id = $1::uuid and mes = $2::date`, [await areaDe('ALM'), mes])
    if (!inf) throw new Error('El informe de Almacén no se abrió: faltan funciones u objetivos que rijan este mes.')
    const renglones = await consulta(
      `select id::text, tipo, descripcion from public.area_objetivos where area_id = $1::uuid and retirado_desde is null`,
      [await areaDe('ALM')],
    )
    const lista = renglones.map((r) => {
      const o = ALMACEN.objetivos.find((x) => x.texto === r.descripcion)
      if (o) return { objetivo: r.id, resultado: String(o.resultado), comentario: null }
      const f = ALMACEN.funciones.find((x) => x.texto === r.descripcion)
      return { objetivo: r.id, cumplimiento: f.cumplimiento, comentario: f.comentario }
    })
    await como('almacen', `select public.informe_mensual_guardar($1::uuid, $2::jsonb, $3, $4)`, [inf.id, JSON.stringify(lista), ALMACEN.dificultades, ALMACEN.plan])
    await como('almacen', `select public.informe_mensual_enviar($1::uuid)`, [inf.id])
  }

  return { consulta, mes, cerrar: () => base.end() }
}
