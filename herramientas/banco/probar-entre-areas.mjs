/**
 * Clic real sobre «Entre áreas» (plan «áreas conectadas pero independientes»,
 * entrega 1). Con la cuenta de cada puesto, nunca ADMIN:
 *
 *   1. Gerencia ve el tablero: arriba, el resumen por responsable (cuántos
 *      pendientes tiene cada uno y desde cuándo espera el más antiguo; cada
 *      renglón baja a su tarjeta y la marca, con el ratón o con el teclado, y
 *      quien lo oye recibe una frase entera que empieza por el nombre que se
 *      ve; tras abrir un documento de esa tarjeta, «Atrás» trae el tablero en
 *      ella); debajo, una tarjeta por responsable con lo que espera su paso,
 *      lo más antiguo primero; las cuentas de arriba cuadran con las filas,
 *      los filtros (lo detenido, el responsable, la búsqueda) filtran y, con un
 *      responsable elegido, «Qué ver» cuenta lo suyo; la fila detenida dice sus
 *      días hábiles; el vacío con un responsable elegido vuelve a lo suyo, cada
 *      «Abrir» lleva a su documento y se oye con su código, y no hay nada que
 *      se resuelva desde aquí. El reporte diario que espera el visto de
 *      Gerencia y el de Recursos Humanos sale en las dos, cada una con su
 *      visto, y no en una tarjeta aparte.
 *   2. La pantalla está en lo principal de su menú, y en el teléfono se llega
 *      por «Más».
 *   3. Un documento que siguió sin esperar a otra área: Gerencia lo ve en la
 *      tarjeta del área que debe; al puesto que debe le sale en «Te toca» del
 *      Dashboard (con el nombre y el ícono de la pantalla, que no está en su
 *      menú) y de la pantalla, con su aviso; a quien lo hizo seguir, en una
 *      fila aparte de su Dashboard que lo lleva a «Hiciste seguir»; a los
 *      demás, nada: su pantalla lo dice una vez y los devuelve al Dashboard.
 *      Tampoco a Administración, que tiene `compras.crear` solo para la OC de
 *      su RQA. Otro puesto no puede hacerlo seguir.
 *   4. Cuando el área hace su paso, el pendiente se cierra, sale de las tres y
 *      su aviso queda leído.
 *   5. En el teléfono (390) nada se sale de la pantalla, lo primero con datos
 *      es el resumen por responsable (renglones de 44 px; un toque baja a la
 *      tarjeta), cada responsable muestra hasta 3 fichas (en el monitor, 5)
 *      con «Ver los N» para el resto (y «Atrás» devuelve el tablero entero), y
 *      el paso que se debe se lee antes que el motivo. A 640 px, donde el
 *      resumen va en dos columnas angostas, la cuenta de cada responsable no
 *      baja sola a otro renglón. Capturas en 390 y 1440.
 *   6. Con el paso y el motivo más largos que admite la base, y un trozo que no
 *      se puede partir, nada se sale de su tarjeta de 320 a 1440 px.
 *   7. Si el registro no se puede leer para una cuenta (una política que le da
 *      error solo a Portería, y se quita al terminar), su «Te toca» lo dice con
 *      una fila que nombra «Entre áreas», aunque esa pantalla no esté en su
 *      menú, y la pantalla también: nunca «Nada te espera».
 *
 * Solo en el banco. En esta entrega ninguna de las 38 reglas gobierna todavía
 * su candado, así que el pendiente se arma con una regla de esta sonda
 * (SONDA_ENTRE_AREAS: Almacén espera a Logística) sobre una OC de la demo, con
 * las funciones de verdad y la sesión de cada puesto: Almacén dice por qué
 * sigue (`entre_areas_seguir`), el candado lo deja seguir
 * (`entre_areas_deja_seguir`) y Logística lo cierra al hacer su paso
 * (`entre_areas_cerrar`). La regla nace como las de verdad: frena, se conecta
 * y pasa a avisar con `cambiar_regla_entre_areas`. Dice con qué función se sabe
 * si quien sigue ve la OC (`sonda_ve_la_oc`): la sonda la arma con las
 * políticas de lectura de esa tabla y comprueba que contesta lo mismo que lee
 * cada cuenta. Que nadie haga seguir una OC que no ve se prueba aquí solo si
 * el banco tiene una que Almacén no vea; si las ve todas, lo dice y queda para
 * el check 580, que lo prueba con una tabla suya. Al
 * terminar se quita todo, también si falla. Lo de una corrida anterior se
 * quita antes. Variables: BANCO_CLAVE, BASE
 * (http://localhost:3111), BANCO_BASE (mw_demo), BANCO_CHROMIUM, CAPTURAS y
 * TEMA (`oscuro` repite todo con el tema oscuro del sistema).
 */
import { mkdirSync } from 'node:fs'

import pg from 'pg'
import { chromium } from 'playwright-core'

import { conReact } from './con-react.mjs'

const BASE = process.env.BASE ?? 'http://localhost:3111'
const CLAVE = process.env.BANCO_CLAVE
const NAVEGADOR = process.env.BANCO_CHROMIUM ?? '/opt/pw-browsers/chromium'
const CAPTURAS = process.env.CAPTURAS ?? '/tmp/banco-capturas'
if (!CLAVE) {
  console.error('Falta BANCO_CLAVE.')
  process.exit(1)
}
mkdirSync(CAPTURAS, { recursive: true })

const base = new pg.Client({
  host: process.env.PGHOST ?? '/tmp',
  port: Number(process.env.PGPORT ?? 5433),
  user: process.env.PGUSER ?? 'postgres',
  database: process.env.BANCO_BASE ?? 'mw_demo',
})
await base.connect()
const consulta = async (sql, valores = []) => (await base.query(sql, valores)).rows

const fallas = []
function comprobar(cond, texto) {
  console.log(`${cond ? '  ok' : 'FALLA'} · ${texto}`)
  if (!cond) fallas.push(texto)
}
const correoDe = (puesto) => `${puesto}.local@metalwork.test`
const idDe = async (puesto) => (await consulta('select id from public.usuarios where correo = $1', [correoDe(puesto)]))[0]?.id

/** Pone la sesión de esa cuenta en la transacción abierta. */
async function sesionDe(puesto) {
  const id = await idDe(puesto)
  if (!id) throw new Error(`El banco no tiene la cuenta ${correoDe(puesto)}: corre preparar.sh.`)
  await base.query(
    `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true),
            set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
    [id],
  )
  return id
}

/** Lo que da la base con la sesión de esa cuenta y el rol authenticated. */
async function comoCuenta(puesto, sql, valores = []) {
  await base.query('begin')
  try {
    await sesionDe(puesto)
    await base.query('set local role authenticated')
    return (await base.query(sql, valores)).rows
  } finally {
    await base.query('rollback')
  }
}

// ------------------------------------------------ armazón
const REGLA = 'SONDA_ENTRE_AREAS'
// La función con la que la regla de la sonda sabe si quien sigue ve la OC.
const FUNCION_QUE_VE = 'sonda_ve_la_oc'
const MOTIVO = 'Llegó el camión con la plancha y hay que descargar'
// El paso que queda debiendo Logística: lo que leen su «Te toca» y su aviso.
const PASO = 'Marca la entrega de la compra a Almacén.'
// Lo más largo que admite la base (200 y 300 letras), con un trozo que no se puede partir.
const PASO_LARGO =
  'Marca la entrega de la compra a Almacén, con la guía del proveedor adjunta y el número de la factura, y avisa a Contabilidad si la factura llegó con un monto distinto del de la orden de compra.'
const MOTIVO_LARGO =
  'Llegó el camión con la plancha de 6 mm y hay que descargar antes de las 5 p. m. porque el transportista no espera; la guía es GR_T001_00012345_REMITENTE_ELECTRONICA_2026_XYZ_0000000000000000 y Logística no contesta desde la mañana, así que recibo y dejo anotado el pendiente para que marque hoy.'
if (PASO_LARGO.length > 200 || MOTIVO_LARGO.length > 300) throw new Error('Los textos largos de la sonda pasan del tope de la base.')

/** Quita lo que dejó esta sonda: los avisos, la bitácora, el pendiente y la regla. */
async function limpiar() {
  await base.query('begin')
  try {
    // Sin disparadores: el registro no se borra desde la aplicación, y esto es el armazón de una prueba.
    await base.query('set local session_replication_role = replica')
    await base.query(
      `delete from public.notificaciones where origen_tabla = 'pendientes_entre_areas'
          and origen_id in (select id from public.pendientes_entre_areas where regla_codigo = $1)`,
      [REGLA],
    )
    await base.query(
      `delete from public.audit_log where (tabla = 'pendientes_entre_areas' and registro_id in (select id from public.pendientes_entre_areas where regla_codigo = $1))
                                       or (tabla = 'reglas_entre_areas' and registro_id in (select id from public.reglas_entre_areas where codigo = $1))
                                       or (tabla = 'reglas_entre_areas_cambios' and registro_id in (select id from public.reglas_entre_areas_cambios where regla_codigo = $1))`,
      [REGLA],
    )
    await base.query('delete from public.pendientes_entre_areas where regla_codigo = $1', [REGLA])
    await base.query('delete from public.reglas_entre_areas_cambios where regla_codigo = $1', [REGLA])
    await base.query('delete from public.reglas_entre_areas where codigo = $1', [REGLA])
    await base.query(`drop function if exists public.${FUNCION_QUE_VE}(uuid)`)
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

await limpiar()

// La OC de la demo que sigue: aprobada, sin anular y con su número.
const [oc] = await consulta(
  `select id, numero, codigo_interno from public.ordenes_compra_materiales
    where aprobacion = 'APROBADA' and anulada_en is null and numero is not null and recibida_en is null
    order by creado_en, numero limit 1`,
)
if (!oc) throw new Error('El banco no tiene una OC aprobada: corre preparar.sh.')

let pendiente = null
{
  await base.query('begin')
  try {
    // `entre_areas_seguir` corre como dueña: no puede leer la OC y fiarse del RLS. La regla nombra una
    // función que contesta si quien llama la ve. La de la sonda repite las políticas de lectura de la
    // tabla, tomadas del catálogo para que diga lo que ellas dicen hoy; la entrega que conecte este
    // candado escribe la suya. Como corre como dueña, su `search_path` termina en `pg_temp`: una tabla
    // temporal con el nombre de la de las OC no contesta por ella.
    const politicas = (
      await base.query(
        `select permissive, qual from pg_policies
          where schemaname = 'public' and tablename = 'ordenes_compra_materiales' and cmd in ('SELECT', 'ALL') and qual is not null
            and roles && array['authenticated', 'public']::name[]`,
      )
    ).rows
    const dejan = politicas.filter((p) => p.permissive === 'PERMISSIVE').map((p) => `(${p.qual})`)
    const recortan = politicas.filter((p) => p.permissive !== 'PERMISSIVE').map((p) => `(${p.qual})`)
    if (dejan.length === 0) throw new Error('Las órdenes de compra no tienen política de lectura: corre preparar.sh.')
    await base.query(
      `create or replace function public.${FUNCION_QUE_VE}(p_id uuid) returns boolean
         language sql stable set search_path to 'public', 'pg_temp'
         as $f$ select exists (select 1 from public.ordenes_compra_materiales
                                where id = p_id and ${[`(${dejan.join(' or ')})`, ...recortan].join(' and ')}) $f$`,
    )
    await base.query(`revoke all on function public.${FUNCION_QUE_VE}(uuid) from public, anon, authenticated`)
    // Por el camino que seguirá cada entrega: la regla nace frenando, se conecta a su candado y su modo
    // se lo pone `cambiar_regla_entre_areas`, que comprueba todo lo anterior y deja la fila del historial.
    // Sin sesión y fuera de la API es «una entrega del sistema», como una migración.
    await base.query(
      `insert into public.reglas_entre_areas
         (numero, codigo, grupo, nombre, espera, debe, que_dice, modo_aprobado, que_pasara, entrega)
       values (998, $1, 'COMPRAS_Y_PAGOS', 'Prueba: Almacén espera a Logística', 'Almacén', 'Logística',
               '«Prueba: Logística todavía no marca la entrega.»', 'AVISA',
               'Prueba: Almacén recibe y el pendiente queda a nombre de Logística.', 3)`,
      [REGLA],
    )
    await base.query(
      `update public.reglas_entre_areas
          set gobernada = true, permiso_que_debe = 'compras.crear', paso = $2, documento_tipo = 'ORDEN_COMPRA',
              documento_tabla = 'ordenes_compra_materiales', permiso_que_espera = 'almacen.recibir', funcion_que_ve = $3
        where codigo = $1`,
      [REGLA, PASO, FUNCION_QUE_VE],
    )
    await base.query(`select public.cambiar_regla_entre_areas($1, 'AVISA', null, 'Prueba: la sonda conecta su candado')`, [REGLA])
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Lo que contesta la función de la regla con la sesión de esa cuenta, corriendo como dueña: así la llama `entre_areas_seguir`. */
async function loVeSegunLaRegla(puesto, documento) {
  await base.query('begin')
  try {
    await sesionDe(puesto)
    return (await base.query(`select public.${FUNCION_QUE_VE}($1) as ve`, [documento])).rows[0].ve === true
  } finally {
    await base.query('rollback')
  }
}

/** Cambia el paso de la regla de la sonda: el pendiente que nazca después lo lleva anotado. */
async function ponerElPaso(paso) {
  await base.query('begin')
  try {
    await base.query('set local session_replication_role = replica')
    await base.query('update public.reglas_entre_areas set paso = $2 where codigo = $1', [REGLA, paso])
    await base.query('commit')
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Almacén dice por qué sigue y el candado lo deja seguir: queda el pendiente, con su aviso. */
async function seguirSinEsperar(motivo = MOTIVO) {
  await base.query('begin')
  try {
    await sesionDe('almacen')
    await base.query('set local role authenticated')
    const [{ p, ya }] = (
      await base.query(`select pendiente as p, ya_seguia as ya from public.entre_areas_seguir($1, 'ORDEN_COMPRA', $2, $3)`, [REGLA, oc.id, motivo])
    ).rows
    // El candado es interno: lo llama la función del paso, que corre como su dueña.
    await base.query('reset role')
    const [{ siguio }] = (
      await base.query(`select public.entre_areas_deja_seguir($1, 'ORDEN_COMPRA', $2, $3, $4, now() - interval '3 days') as siguio`, [
        REGLA,
        oc.id,
        oc.numero,
        oc.codigo_interno,
      ])
    ).rows
    await base.query('commit')
    return { id: p, yaSeguia: ya, siguio }
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

/** Logística hace su paso: la función del paso cierra el pendiente. */
async function hacerElPaso() {
  await base.query('begin')
  try {
    await sesionDe('logistica')
    const [{ n }] = (await base.query(`select public.entre_areas_cerrar($1, 'ORDEN_COMPRA', $2) as n`, [REGLA, oc.id])).rows
    await base.query('commit')
    return Number(n)
  } catch (e) {
    await base.query('rollback')
    throw e
  }
}

const navegador = await chromium.launch({ executablePath: NAVEGADOR, args: ['--no-sandbox'] })
const errores = []

async function entrar(puesto, ancho = 1440) {
  const correo = correoDe(puesto)
  const telefono = ancho <= 480
  const contexto = await navegador.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    timezoneId: 'America/Lima',
    colorScheme: process.env.TEMA === 'oscuro' ? 'dark' : 'light',
  })
  const pagina = await contexto.newPage()
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('_next/hmr') && !m.text().includes('WebSocket')) errores.push(`${correo}: ${m.text().slice(0, 300)}`)
  })
  pagina.on('pageerror', (e) => errores.push(`${correo}: ${String(e).slice(0, 300)}`))
  await pagina.goto(`${BASE}/ingresar`, { waitUntil: 'networkidle' })
  await pagina.fill('input[type="email"]', correo)
  await pagina.fill('input[type="password"]', CLAVE)
  await Promise.all([
    pagina.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: 30000 }).catch(() => {}),
    pagina.click('button[type="submit"]'),
  ])
  if (pagina.url().includes('/ingresar')) throw new Error(`No se pudo entrar como ${correo}`)
  await pagina.waitForLoadState('networkidle')
  return { pagina, contexto }
}

async function ir(pagina, ruta) {
  const respuesta = await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle' })
  await conReact(pagina)
  return respuesta
}

async function capturar(pagina, archivo) {
  await pagina.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  const ventana = pagina.viewportSize()
  const alto = await pagina.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))
  await pagina.setViewportSize({ width: ventana.width, height: Math.max(alto, ventana.height) })
  await pagina.evaluate(() => window.scrollTo(0, 0))
  // El puntero fuera de la lista: se queda donde fue el último clic y pinta esa fila como señalada.
  await pagina.mouse.move(0, 0)
  await pagina.screenshot({ path: `${CAPTURAS}/${archivo}` })
  await pagina.setViewportSize(ventana)
}

async function sinDesborde(pagina, donde) {
  const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  comprobar(sobra <= 0, `${donde}: nada se sale de la pantalla (sobran ${sobra} px)`)
}

/**
 * Lo que se sale, medido en cada tarjeta y no en la página: la tarjeta recorta
 * lo que no cabe y la tabla se desliza dentro de su caja, así que la página no
 * se entera. Da los píxeles de más y de qué son.
 */
const loQueSeSale = (pagina) =>
  pagina.evaluate(() => {
    let maximo = document.documentElement.scrollWidth - document.documentElement.clientWidth
    let que = maximo > 0 ? 'la página' : ''
    const anotar = (px, texto) => {
      if (px > maximo) {
        maximo = px
        que = texto
      }
    }
    for (const t of document.querySelectorAll('main [data-area-entre-areas], main [data-tu-parte], main [data-resumen-por-responsable]')) {
      const nombre = t.dataset.areaEntreAreas ?? t.dataset.tuParte ?? 'el resumen por responsable'
      const borde = t.getBoundingClientRect().right
      anotar(t.scrollWidth - t.clientWidth, `la tarjeta ${nombre}`)
      for (const caja of t.querySelectorAll('.tabla-con-corte')) anotar(caja.scrollWidth - caja.clientWidth, `la tabla de ${nombre}`)
      for (const e of t.querySelectorAll('p, span, a')) {
        if (e.closest('.sr-only')) continue
        const r = e.getBoundingClientRect()
        if (r.width > 0) anotar(Math.round(r.right - borde), `«${e.textContent.trim().slice(0, 30)}» en ${nombre}`)
      }
    }
    return { maximo, que }
  })

/** Cada tarjeta de área con sus filas: qué es, los días y adónde lleva. */
const areas = (pagina) =>
  pagina.locator('[data-area-entre-areas]').evaluateAll((ts) =>
    ts.map((t) => ({
      nombre: t.dataset.areaEntreAreas,
      cantidad: Number(t.dataset.cantidad),
      restantes: Number(t.querySelector('[data-restantes]')?.dataset.restantes ?? 0),
      // El renglón «Van los N que más esperan…», como se lee en este ancho; vacío si no se ve.
      nota: [...t.querySelectorAll('[data-restantes]')]
        .filter((n) => getComputedStyle(n).display !== 'none')
        .map((n) => n.innerText.replace(/\s+/g, ' ').trim())
        .join(' '),
      altoDeVerTodos: t.querySelector('[data-restantes] a')?.getBoundingClientRect().height ?? 0,
      filas: [...t.querySelectorAll('tr[data-entre-areas]')].map((f) => {
        const dias = f.querySelector('[data-dias-en-espera]')
        return {
          id: f.dataset.entreAreas,
          tipo: f.dataset.tipo,
          // En el teléfono las fichas que pasan de la tercera están en la página, sin verse.
          visible: getComputedStyle(f).display !== 'none',
          detenida: f.dataset.detenida !== undefined,
          que: f.querySelector('td p')?.textContent.trim() ?? '',
          texto: f.textContent,
          dias: dias ? Number(dias.dataset.diasEnEspera) : null,
          // Los días hábiles que la fila dice; sin decirlos, `null`.
          habiles: f.querySelector('[data-dias-habiles]') ? Number(f.querySelector('[data-dias-habiles]').dataset.diasHabiles) : null,
          href: f.querySelector('td:last-child a')?.getAttribute('href') ?? null,
          // Como lo oye quien no ve la pantalla.
          abrir: f.querySelector('td:last-child a')?.getAttribute('aria-label') ?? null,
        }
      }),
    })),
  )

/** «de Logística», «del proveedor»: como `deQuien` de `src/lib/dominio/entre-areas.ts`. */
const deQuien = (nombre) => (/^El\s/u.test(nombre) ? `del ${nombre.slice(2).trimStart()}` : /^(La|Los|Las)\s/u.test(nombre) ? `de ${nombre[0].toLowerCase()}${nombre.slice(1)}` : `de ${nombre}`)

/**
 * El resumen por responsable: cada renglón con su nombre, su cuenta, los días
 * del que más espera, adónde baja, cuánto mide y cómo se oye. Sin el resumen,
 * una lista vacía.
 */
const resumenPorResponsable = (pagina) =>
  pagina.locator('[data-resumen-por-responsable] a[data-ir-a]').evaluateAll((as) =>
    as.map((a) => {
      const dias = a.querySelector('[data-dias-en-espera]')
      const destino = document.getElementById(a.dataset.irA)
      const nombre = a.querySelector('[data-nombre]')
      // La cuenta va pegada al nombre: en el renglón donde el nombre termina, no sola en el siguiente.
      const renglones = nombre ? nombre.getClientRects() : []
      const cuenta = nombre?.nextElementSibling?.getBoundingClientRect()
      return {
        clave: a.dataset.irA,
        cantidad: Number(a.dataset.cantidad),
        nombre: nombre?.textContent.trim() ?? '',
        sinCuenta: [...a.querySelectorAll('span')].some((n) => n.textContent.trim() === 'Sin cuenta activa'),
        // Lo que oye quien no ve la pantalla: el nombre accesible del enlace.
        seOye: a.getAttribute('aria-label') ?? '',
        cuentaConSuNombre: Boolean(cuenta) && renglones.length > 0 && Math.abs(cuenta.top - renglones[renglones.length - 1].top) <= 3,
        dias: dias ? Number(dias.dataset.diasEnEspera) : null,
        href: a.getAttribute('href'),
        // La tarjeta a la que baja, por su nombre: la sección con esa ancla.
        llevaA: destino?.querySelector('[data-area-entre-areas]')?.dataset.areaEntreAreas ?? null,
        alto: a.getBoundingClientRect().height,
      }
    }),
  )

/** Lo que dicen las dos pastillas de «Qué ver». */
const pastillasDeQueVer = (pagina) =>
  pagina.locator('[data-filtros-entre-areas] [role="group"] a').evaluateAll((as) => as.map((a) => a.textContent.trim()))

/**
 * Toca un renglón del resumen y dice dónde quedó su tarjeta: si es la elegida
 * (`:target`), a cuántos píxeles del borde de arriba, si su borde cambió y si
 * la entrada del historial a la que se llegó conserva su estado.
 */
async function bajarDesdeElResumen(pagina, clave) {
  const bordeAntes = await pagina.evaluate((id) => getComputedStyle(document.getElementById(id).firstElementChild).borderTopColor, clave)
  await pagina.locator(`[data-resumen-por-responsable] a[data-ir-a="${clave}"]`).click()
  // Se espera lo que cambia: que esa sección sea la elegida y haya quedado a la vista.
  await pagina
    .waitForFunction(
      (id) => {
        const seccion = document.getElementById(id)
        const arriba = seccion?.getBoundingClientRect().top ?? -1
        return Boolean(seccion?.matches(':target')) && arriba >= 0 && arriba < innerHeight / 2
      },
      clave,
      { timeout: 10000 },
    )
    .catch(() => {})
  return pagina.evaluate(
    ({ id, bordeAntes }) => {
      const seccion = document.getElementById(id)
      const barra = document.querySelector('[data-barra-superior]')?.getBoundingClientRect().bottom ?? 0
      return {
        elegida: Boolean(seccion?.matches(':target')),
        hash: location.hash,
        // Next no atiende el «Atrás» que llega a una entrada sin su estado: cambia la dirección y no la pantalla.
        conEstado: history.state !== null,
        arriba: Math.round(seccion?.getBoundingClientRect().top ?? -1),
        barra: Math.round(barra),
        alto: innerHeight,
        resaltada: getComputedStyle(seccion.firstElementChild).borderTopColor !== bordeAntes,
      }
    },
    { id: clave, bordeAntes },
  )
}

/** La parte de un puesto que no es Gerencia: sus dos tarjetas, o la vacía. */
const miParte = (pagina) =>
  pagina.locator('[data-tu-parte]').evaluateAll((ts) =>
    ts.map((t) => ({
      clave: t.dataset.tuParte,
      cantidad: Number(t.dataset.cantidad ?? 0),
      cabecera: t.firstElementChild?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      filas: [...t.querySelectorAll('tr[data-entre-areas]')].map((f) => ({
        id: f.dataset.entreAreas,
        texto: f.textContent,
        href: f.querySelector('td:last-child a')?.getAttribute('href') ?? null,
      })),
    })),
  )

/** Una fila de «Te toca» del Dashboard por su enlace, si está: cuánto cuenta, qué dice y si lleva ícono. */
const filaDe = (pagina, href) =>
  pagina
    .locator(`[data-te-toca] a[href="${href}"]`)
    .evaluateAll((as) => as.map((a) => ({ cantidad: Number(a.dataset.cantidad), texto: a.textContent.trim(), conIcono: a.querySelector('svg.lucide') !== null })))

/** La fila del paso que otra área espera de este puesto. */
const filaDelDashboard = (pagina) => filaDe(pagina, '/entre-areas')

/** La fila de lo que esta cuenta hizo seguir y otra área todavía debe. */
const filaDeLoQueSiguio = (pagina) => filaDe(pagina, '/entre-areas#hiciste-seguir')

/** Lo que dice la cabecera de «Te toca» del Dashboard, y en cuántas pantallas esperan sus filas. */
const cabeceraDeTeToca = (pagina) =>
  pagina.locator('[data-te-toca]').evaluate((tarjeta) => ({
    texto: tarjeta.firstElementChild?.innerText.replace(/\s+/g, ' ').trim() ?? '',
    // Por la pantalla de cada cuenta (`data-pantalla`), no por su enlace, que puede afinar adónde ir.
    pantallas: new Set([...tarjeta.querySelectorAll('li a[data-cantidad]')].map((a) => a.dataset.pantalla ?? a.getAttribute('href').split(/[?#]/)[0])).size,
  }))

/**
 * Lo que «Te toca» del Dashboard dice de lo que no pudo contar: las filas «No
 * se pudo contar», la cabecera y si dice que no hay nada. Sin la tarjeta, nada.
 */
const loQueNoSeConto = (pagina) =>
  pagina.locator('[data-te-toca]').evaluateAll((ts) =>
    ts.map((t) => ({
      cabecera: t.firstElementChild?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      vacio: t.querySelector('[data-sin-datos]') !== null,
      sinContar: [...t.querySelectorAll('li a')]
        .filter((a) => a.innerText.includes('No se pudo contar'))
        .map((a) => ({
          href: a.getAttribute('href'),
          texto: a.innerText.replace(/\s+/g, ' ').trim(),
          conIcono: a.querySelector('svg.lucide') !== null,
          alto: a.getBoundingClientRect().height,
        })),
    })),
  )

/** Lo que la base le cuenta a un puesto, con su sesión: los pasos que debe y lo que hizo seguir. */
const cuentaDe = async (puesto) => {
  const [c] = await comoCuenta(puesto, 'select me_tocan, hice_seguir from public.pendientes_entre_areas_de_mi_puesto()')
  return { meTocan: Number(c.me_tocan), hiceSeguir: Number(c.hice_seguir) }
}

const enteroDe = (texto, patron) => {
  const m = patron.exec(texto ?? '')
  return m ? Number(m[1]) : null
}

// Desde aquí, pase lo que pase, lo que dejó la sonda se quita al terminar.
try {
  // ------------------------------------------------ 1: Gerencia, el tablero
  {
    const { pagina, contexto } = await entrar('gerencia', 1440)
    await ir(pagina, '/entre-areas')
    comprobar((await pagina.locator('h1').textContent())?.trim() === 'Entre áreas', 'Gerencia: abre «Entre áreas»')
    const tarjetas = await areas(pagina)
    const total = tarjetas.reduce((n, t) => n + t.cantidad, 0)
    const cabecera = (await pagina.locator('main').textContent()) ?? ''
    comprobar(tarjetas.length > 0 && total > 0, `Gerencia: ${tarjetas.length} responsables con ${total} pendientes en el tablero`)
    comprobar(
      enteroDe(cabecera, /(\d+) pendientes? de \d+ responsables?/) === total && enteroDe(cabecera, /\d+ pendientes? de (\d+) responsables?/) === tarjetas.length,
      `Gerencia: arriba dice ${total} pendientes de ${tarjetas.length} responsables, lo que suman las tarjetas`,
    )
    comprobar(enteroDe(cabecera, /Todo \((\d+)\)/) === total, 'Gerencia: el filtro «Todo» lleva la misma cuenta')
    comprobar(
      tarjetas.every((t) => t.filas.length === Math.min(t.cantidad, 5) && t.filas.every((f) => f.visible) && t.restantes === t.cantidad - t.filas.length),
      'Gerencia: cada área muestra hasta 5, las que más esperan, y dice cuántas quedan',
    )
    comprobar(
      tarjetas.every((t) => t.nota === (t.cantidad > 5 ? `Van los 5 que más esperan de ${t.cantidad}. Ver los ${t.cantidad} ${deQuien(t.nombre)}` : '')),
      `Gerencia: donde hay más de 5 lo dice con «Ver los N» y de quién son, para quien lo oye (${tarjetas.filter((t) => t.cantidad > 5).length} áreas), y donde no, no lleva nota`,
    )
    // Lo más antiguo primero, dentro de cada área y entre áreas.
    const conDias = (fs) => fs.map((f) => f.dias).filter((d) => d !== null)
    comprobar(
      tarjetas.every((t) => conDias(t.filas).every((d, i, ds) => i === 0 || ds[i - 1] >= d)),
      'Gerencia: en cada área, lo que más espera va primero',
    )
    const primeros = tarjetas.map((t) => conDias(t.filas)[0]).filter((d) => d !== undefined)
    comprobar(primeros.every((d, i) => i === 0 || primeros[i - 1] >= d), 'Gerencia: las áreas van de la que más lleva esperando a la que menos')
    // Los días son los de la base, con su sesión.
    const muestra = tarjetas.flatMap((t) => t.filas).find((f) => f.dias !== null)
    if (muestra) {
      const desde = await pagina.locator(`tr[data-entre-areas="${muestra.id}"] [data-dias-en-espera]`).first().getAttribute('data-desde')
      const [{ dias }] = await comoCuenta('gerencia', 'select dias from public.dias_en_espera_de(array[$1::timestamptz])', [desde])
      comprobar(muestra.dias === Number(dias), `Gerencia: «${muestra.que}» espera ${muestra.dias} días, la base dice ${dias}`)
    }
    comprobar((await pagina.locator('main form, main button[type="submit"]').count()) === 0, 'Gerencia: no hay nada que se resuelva desde aquí')
    const todas = tarjetas.flatMap((t) => t.filas)
    comprobar(todas.every((f) => f.href), `Gerencia: cada fila lleva a su documento (${todas.filter((f) => !f.href).length} sin enlace)`)
    // «Abrir» se oye con su documento y, si lo lleva, su código: dos reportes del mismo día, uno por código,
    // se llamaban igual y abrían pantallas distintas.
    {
      const porNombre = new Map()
      const sinElCodigo = new Map()
      for (const f of todas.filter((f) => f.href)) {
        porNombre.set(f.abrir, new Set([...(porNombre.get(f.abrir) ?? []), f.href]))
        const corto = (f.abrir ?? '').replace(/ del código .*$/u, '')
        sinElCodigo.set(corto, new Set([...(sinElCodigo.get(corto) ?? []), f.href]))
      }
      const iguales = [...sinElCodigo.entries()].filter(([, hrefs]) => hrefs.size > 1)
      comprobar(
        todas.every((f) => !f.href || /^Abrir \S/u.test(f.abrir ?? '')) && [...porNombre.values()].every((hrefs) => hrefs.size === 1) && iguales.length > 0,
        `Gerencia: cada «Abrir» se oye con su documento y su código, y ninguno se llama igual que otro que abre otra pantalla (sin el código, «${iguales[0]?.[0]}» serían ${iguales[0]?.[1].size} pantallas)`,
      )
    }
    // La fila que cuenta como detenida lo dice con sus días hábiles, y la que no, no dice dos o más.
    comprobar(
      todas.every((f) => (f.detenida ? f.habiles !== null && f.habiles >= 2 : f.habiles === null || f.habiles < 2)),
      `Gerencia: cada fila detenida dice sus días hábiles (${todas.filter((f) => f.detenida).length} de ${todas.length} a la vista), y ninguna otra dice dos o más`,
    )

    // El resumen por responsable: los mismos responsables que las tarjetas, en su orden, con su cuenta y
    // los días del que más espera, y cada renglón apunta a su tarjeta.
    const resumen = await resumenPorResponsable(pagina)
    comprobar(
      resumen.length === tarjetas.length &&
        resumen.every((r, i) => r.nombre === tarjetas[i].nombre && r.cantidad === tarjetas[i].cantidad && r.llevaA === tarjetas[i].nombre && r.href === `#${r.clave}`),
      `Gerencia: el resumen trae los ${tarjetas.length} responsables de las tarjetas, en su orden y con su cuenta, y cada renglón apunta a la suya`,
    )
    comprobar(
      resumen.every((r, i) => r.dias === (conDias(tarjetas[i].filas)[0] ?? null)),
      'Gerencia: en el resumen, cada responsable lleva los días del que más espera en su tarjeta',
    )
    comprobar(
      resumen.every((r) => {
        const empieza = `${r.nombre}${r.sinCuenta ? ', sin cuenta activa' : ''}: ${r.cantidad} ${r.cantidad === 1 ? 'pendiente' : 'pendientes'}`
        if (r.dias === null) return r.seOye === empieza
        const desde = r.dias <= 0 ? 'desde hoy' : r.dias === 1 ? 'desde hace 1 día' : `desde hace ${r.dias} días`
        return r.seOye === `${empieza}; ${r.cantidad === 1 ? 'espera' : 'el más antiguo espera'} ${desde}`
      }),
      `Gerencia: y a quien lo oye le dice, en una frase que empieza por el nombre que se ve, quién, cuántos pendientes y desde cuándo («${resumen[0]?.seOye}»)`,
    )
    comprobar(
      resumen.every((r) => r.cuentaConSuNombre),
      'Gerencia: en el resumen, la cuenta de cada responsable va en el renglón donde termina su nombre',
    )
    comprobar((await pagina.locator('nav a[href="/entre-areas"][aria-current="page"]').count()) === 1, 'Gerencia: «Entre áreas» está en su menú, y es la marcada')
    await capturar(pagina, 'entre-areas-gerencia-1440.png')
    {
      // Uno de la mitad: su tarjeta no está a la vista antes de tocarlo, y la página alcanza para subirla.
      const elegido = resumen[Math.floor(resumen.length / 2)]
      const antes = await pagina.evaluate((id) => Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? 0), elegido.clave)
      const quedo = await bajarDesdeElResumen(pagina, elegido.clave)
      comprobar(
        antes > quedo.alto && quedo.elegida && quedo.hash === `#${elegido.clave}` && quedo.arriba >= quedo.barra && quedo.arriba < quedo.alto / 2 && quedo.resaltada,
        `Gerencia: tocar ${elegido.nombre} en el resumen baja a su tarjeta (estaba a ${antes} px y queda a ${quedo.arriba}, bajo la barra de ${quedo.barra}) y la marca`,
      )
      comprobar(quedo.conEstado, 'Gerencia: la entrada del historial a la que se baja conserva su estado, para que «Atrás» sepa volver a ella')
      await sinDesborde(pagina, 'Gerencia, tras bajar desde el resumen')

      // Lo que se viene a hacer: abrir un documento de esa tarjeta y volver. «Atrás» trae el tablero, en esa
      // tarjeta; con el enlace a secas cambiaba la dirección y seguía a la vista el documento. Va con el
      // primero, desde la mitad, cuya tarjeta tiene un documento que abrir.
      const mitad = Math.floor(resumen.length / 2)
      const claveConAbrir = await pagina.evaluate(
        (claves) => claves.find((c) => [...(document.getElementById(c)?.querySelectorAll('a') ?? [])].some((a) => a.textContent.trim() === 'Abrir')) ?? null,
        [...resumen.slice(mitad), ...resumen.slice(0, mitad)].map((r) => r.clave),
      )
      const conAbrir = resumen.find((r) => r.clave === claveConAbrir)
      comprobar(Boolean(conAbrir), `Gerencia: hay una tarjeta con un documento que abrir (${conAbrir?.nombre ?? 'ninguna'})`)
      if (conAbrir) {
        if (conAbrir.clave !== elegido.clave) {
          await ir(pagina, '/entre-areas')
          await bajarDesdeElResumen(pagina, conAbrir.clave)
        }
        const abrir = pagina.locator(`section#${conAbrir.clave} a`, { hasText: /^Abrir$/ }).first()
        await abrir.scrollIntoViewIfNeeded()
        const alSalir = await pagina.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), conAbrir.clave)
        await abrir.click()
        await pagina.locator('[data-resumen-por-responsable]').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
        const fuera = await pagina.evaluate(() => location.pathname)
        await pagina.goBack({ waitUntil: 'commit' }).catch(() => {})
        // Se espera lo que cambia: el tablero otra vez, con esa tarjeta a la vista.
        await pagina
          .waitForFunction(
            (id) => {
              const arriba = document.getElementById(id)?.getBoundingClientRect().top
              return document.querySelector('[data-resumen-por-responsable]') !== null && arriba !== undefined && arriba > -innerHeight && arriba < innerHeight
            },
            conAbrir.clave,
            { timeout: 15000 },
          )
          .catch(() => {})
        const vuelta = await pagina.evaluate(
          (id) => ({
            direccion: location.pathname + location.search + location.hash,
            titulo: document.querySelector('h1')?.textContent.trim() ?? '',
            tarjetas: document.querySelectorAll('[data-area-entre-areas]').length,
            arriba: Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? -9999),
          }),
          conAbrir.clave,
        )
        comprobar(
          fuera !== '/entre-areas' &&
            vuelta.direccion === `/entre-areas#${conAbrir.clave}` &&
            vuelta.titulo === 'Entre áreas' &&
            vuelta.tarjetas === tarjetas.length &&
            Math.abs(vuelta.arriba - alSalir) <= 8,
          `Gerencia: tras abrir un documento de ${conAbrir.nombre} (${fuera}), «Atrás» vuelve al tablero (${vuelta.titulo}, ${vuelta.tarjetas} tarjetas) y a su tarjeta (estaba a ${alSalir} px y queda a ${vuelta.arriba})`,
        )
      }
      await ir(pagina, '/entre-areas')

      // Con el teclado: Enter en el renglón baja igual, y el tabulador sigue dentro de esa tarjeta.
      await pagina.locator(`[data-resumen-por-responsable] a[data-ir-a="${elegido.clave}"]`).focus()
      await pagina.keyboard.press('Enter')
      await pagina.waitForFunction((id) => location.hash === `#${id}` && Boolean(document.getElementById(id)?.matches(':target')), elegido.clave, { timeout: 10000 }).catch(() => {})
      await pagina.keyboard.press('Tab')
      const conTeclado = await pagina.evaluate(
        (id) => ({
          hash: location.hash,
          dentro: document.activeElement?.closest('section')?.id === id,
          enfocado: (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim().slice(0, 60),
          conEstado: history.state !== null,
        }),
        elegido.clave,
      )
      comprobar(
        conTeclado.hash === `#${elegido.clave}` && conTeclado.dentro && conTeclado.conEstado,
        `Gerencia: con el teclado, Enter en ${elegido.nombre} baja a su tarjeta y el tabulador sigue dentro de ella («${conTeclado.enfocado}»)`,
      )
      await ir(pagina, '/entre-areas')
    }

    // El reporte diario que espera el visto de Gerencia y el de Recursos Humanos sale en las dos, cada una
    // con su visto: en una tarjeta aparte ninguna de las dos lo encontraba entre lo suyo.
    comprobar(!tarjetas.some((t) => /Gerencia y Recursos Humanos/i.test(t.nombre)), 'Gerencia: no hay una tarjeta aparte «Gerencia y Recursos Humanos»')
    {
      const deLosDos = await consulta(
        `select id from public.reportes_diarios
          where anulado_en is null and observado_en is null and visto_rrhh_en is null and visto_gerencia_en is null`,
      )
      // Buscando no hay recorte: salen todas las filas de reportes de cada área.
      await ir(pagina, `/entre-areas?q=${encodeURIComponent('Reporte diario')}`)
      const conReportes = await areas(pagina)
      // Buscando, el resumen sigue a lo que queda: con un solo responsable no hace falta.
      comprobar(
        (await resumenPorResponsable(pagina)).length === (conReportes.length > 1 ? conReportes.length : 0),
        `Gerencia: buscando, el resumen sigue a lo que queda (${conReportes.length} responsables con reportes)`,
      )
      const filaEn = (nombre, id) => conReportes.find((t) => t.nombre === nombre)?.filas.find((f) => f.id === id)
      comprobar(
        deLosDos.length > 0 && deLosDos.every((r) => filaEn('Gerencia', `reporte:${r.id}:VISTO_GERENCIA`) && filaEn('Recursos Humanos', `reporte:${r.id}:VISTO_RRHH`)),
        `Gerencia: cada reporte que espera los dos vistos (${deLosDos.length}) sale en Gerencia y en Recursos Humanos`,
      )
      const deGerencia = deLosDos[0] && filaEn('Gerencia', `reporte:${deLosDos[0].id}:VISTO_GERENCIA`)
      const deRrhh = deLosDos[0] && filaEn('Recursos Humanos', `reporte:${deLosDos[0].id}:VISTO_RRHH`)
      comprobar(
        Boolean(deGerencia?.texto.includes('falta también el visto bueno de Recursos Humanos')) &&
          Boolean(deRrhh?.texto.includes('falta también el visto bueno de Gerencia')),
        'Gerencia: y cada fila dice que al reporte le falta también el visto de la otra',
      )
      await ir(pagina, '/entre-areas')
    }

    // Lo detenido: el filtro deja solo lo que lleva dos días hábiles o más, y su cuenta es la de las filas.
    const detenidasArriba = enteroDe(cabecera, /días hábiles o más \((\d+)\)/)
    await ir(pagina, '/entre-areas?ver=detenidos')
    const detenidas = (await areas(pagina)).flatMap((t) => t.filas)
    comprobar(detenidas.length === detenidasArriba && detenidas.every((f) => f.detenida), `Gerencia: «2 días hábiles o más» deja ${detenidas.length} filas, las ${detenidasArriba} que anuncia`)
    // Un responsable solo: se elige en la lista, y salen todas sus filas, sin recorte.
    await ir(pagina, '/entre-areas')
    const mayor = [...tarjetas].sort((a, b) => b.cantidad - a.cantidad)[0]
    const claveDelMayor = await pagina.evaluate((nombre) => document.querySelector(`[data-area-entre-areas="${nombre}"]`)?.closest('section')?.id ?? null, mayor.nombre)
    const lista = pagina.locator('[data-filtros-entre-areas] select')
    const opciones = await lista.locator('option').evaluateAll((os) => os.map((o) => ({ texto: o.textContent.trim(), valor: o.value })))
    comprobar(
      (await lista.count()) === 1 && opciones.length === tarjetas.length + 1 && opciones[0].texto === `Todos (${total})`,
      `Gerencia: el responsable se elige en una lista, con «Todos (${total})» y sus ${tarjetas.length} responsables`,
    )
    comprobar(
      (await pagina.locator('[data-filtros-entre-areas] [role="group"] a').count()) === 2,
      'Gerencia: en pastillas queda solo qué ver (todo o lo detenido)',
    )
    const laDelMayor = opciones.find((o) => o.texto === `${mayor.nombre} (${mayor.cantidad})`)
    comprobar(Boolean(laDelMayor), `Gerencia: la lista trae a ${mayor.nombre} con su cuenta (${mayor.cantidad})`)
    if (laDelMayor) {
      await lista.selectOption(laDelMayor.valor)
      // Se espera lo que cambia: la tarjeta de ese responsable sola.
      await pagina.waitForFunction(() => document.querySelectorAll('[data-area-entre-areas]').length === 1, null, { timeout: 15000 }).catch(() => {})
    }
    const sola = await areas(pagina)
    comprobar(
      new URL(pagina.url()).searchParams.get('area') === claveDelMayor && sola.length === 1 && sola[0].nombre === mayor.nombre && sola[0].filas.length === mayor.cantidad,
      `Gerencia: eligiendo ${mayor.nombre} en la lista salen sus ${mayor.cantidad} filas`,
    )
    // Con un responsable elegido no hay resumen, y «Qué ver» cuenta lo suyo, no lo de todos.
    const detenidasDelMayor = sola[0]?.filas.filter((f) => f.detenida).length ?? -1
    const deQueVer = await pastillasDeQueVer(pagina)
    comprobar(
      (await resumenPorResponsable(pagina)).length === 0 && deQueVer[0] === `Todo (${mayor.cantidad})` && deQueVer[1] === `2 días hábiles o más (${detenidasDelMayor})`,
      `Gerencia: con ${mayor.nombre} elegido no hay resumen, y «Qué ver» cuenta lo suyo: ${deQueVer.join(' y ')} (de todos son ${total} y ${detenidasArriba})`,
    )
    if (detenidasDelMayor > 0 && detenidasDelMayor < mayor.cantidad) {
      await pagina.locator('[data-filtros-entre-areas] [role="group"] a').nth(1).click()
      await pagina.waitForFunction((n) => document.querySelectorAll('tr[data-entre-areas]').length === n, detenidasDelMayor, { timeout: 15000 }).catch(() => {})
      const [soloDetenidas] = await areas(pagina)
      comprobar(
        soloDetenidas?.nombre === mayor.nombre && soloDetenidas.filas.length === detenidasDelMayor && soloDetenidas.filas.every((f) => f.detenida),
        `Gerencia: y esa pastilla deja las ${detenidasDelMayor} filas detenidas de ${mayor.nombre}, las que anuncia`,
      )
    }
    // Con ese responsable elegido, una búsqueda sin resultados: la salida se queda con él.
    await ir(pagina, `/entre-areas?area=${claveDelMayor ?? ''}&q=zzzzqqq`)
    const salida = pagina.locator('[data-entre-areas-vacio] a[data-filtro-quitar]')
    comprobar(
      (await salida.count()) === 1 && (await salida.textContent())?.trim() === `Ver todo lo ${deQuien(mayor.nombre)}` && (await salida.getAttribute('href')) === `/entre-areas?area=${claveDelMayor}`,
      `Gerencia: sin resultados en ${mayor.nombre}, la salida es «Ver todo lo ${deQuien(mayor.nombre)}» y se queda con él`,
    )
    if ((await salida.count()) === 1) {
      await salida.click()
      await pagina.waitForFunction(() => document.querySelectorAll('[data-area-entre-areas]').length === 1, null, { timeout: 15000 }).catch(() => {})
      const deVuelta = await areas(pagina)
      comprobar(deVuelta.length === 1 && deVuelta[0].nombre === mayor.nombre && deVuelta[0].filas.length === mayor.cantidad, `Gerencia: y vuelve a las ${mayor.cantidad} filas de ${mayor.nombre}`)
    }
    await ir(pagina, '/entre-areas?q=zzzzqqq')
    const salidaATodo = pagina.locator('[data-entre-areas-vacio] a[data-filtro-quitar]')
    comprobar(
      (await salidaATodo.count()) === 1 && (await salidaATodo.textContent())?.trim() === 'Ver todo lo que espera' && (await salidaATodo.getAttribute('href')) === '/entre-areas',
      'Gerencia: una búsqueda sin resultados lo dice, con la salida para ver todo',
    )

    // Cada clase de documento abre su pantalla, y el que lleva ancla cae en su fila.
    const porTipo = new Map()
    for (const f of todas) if (f.href && !porTipo.has(f.tipo)) porTipo.set(f.tipo, f)
    for (const [tipo, f] of porTipo) {
      const respuesta = await ir(pagina, f.href)
      const ruta = new URL(pagina.url()).pathname
      const ancla = f.href.split('#')[1]
      const cae = ancla ? (await pagina.locator(`[id="${ancla}"]`).count()) === 1 : true
      comprobar(
        (respuesta?.status() ?? 500) < 400 && ruta !== '/sin-permiso' && ruta !== '/ingresar' && (await pagina.locator('h1').count()) > 0 && cae,
        `Gerencia: «Abrir» de ${tipo} lleva a ${f.href.split(/[?#]/)[0]}${ancla ? ' y cae en su fila' : ''}`,
      )
    }

    await contexto.close()
  }

  // ------------------------------------------------ 3: un documento sigue sin esperar a otra área
  const antes = {
    logistica: (await cuentaDe('logistica')).meTocan,
    administracion: (await cuentaDe('administracion')).meTocan,
    almacen: (await cuentaDe('almacen')).hiceSeguir,
  }
  // Solo el puesto que registra ese paso puede decir por qué sigue: Contabilidad no recibe compras.
  {
    let rechazo = null
    try {
      await comoCuenta('contabilidad', `select pendiente from public.entre_areas_seguir($1, 'ORDEN_COMPRA', $2, $3)`, [REGLA, oc.id, MOTIVO])
    } catch (e) {
      rechazo = e.message
    }
    comprobar(
      /Tu puesto no registra este paso/.test(rechazo ?? '') && (await consulta('select 1 from public.pendientes_entre_areas where regla_codigo = $1', [REGLA])).length === 0,
      `Contabilidad no puede hacer seguir una compra que no recibe («${(rechazo ?? 'sin rechazo').slice(0, 60)}»)`,
    )
  }
  // La función de la regla contesta lo mismo que lee cada cuenta con su sesión: ni más ni menos.
  {
    const cuentas = ['almacen', 'logistica', 'gerencia', 'administracion', 'contabilidad', 'tesoreria', 'requerimientos', 'ventas', 'porteria', 'diseno', 'sup.prd', 'mantenimiento']
    const distintas = []
    const laVen = []
    for (const puesto of cuentas) {
      const [{ n }] = await comoCuenta(puesto, 'select count(*)::int as n from public.ordenes_compra_materiales where id = $1', [oc.id])
      const segunLaRegla = await loVeSegunLaRegla(puesto, oc.id)
      if (segunLaRegla !== (n === 1)) distintas.push(puesto)
      if (n === 1) laVen.push(puesto)
    }
    comprobar(
      distintas.length === 0 && laVen.includes('almacen') && laVen.length < cuentas.length,
      `la función de la regla dice lo mismo que lee cada cuenta: ven ${oc.numero} ${laVen.length} de ${cuentas.length}${distintas.length ? ` (distintas: ${distintas.join(', ')})` : ''}`,
    )
  }
  // Tener el permiso del paso no alcanza: sobre una OC que Almacén no ve, no puede dejar un motivo.
  {
    const todas = (await consulta(`select id from public.ordenes_compra_materiales where anulada_en is null order by creado_en, id`)).map((o) => o.id)
    const suyas = new Set((await comoCuenta('almacen', 'select id from public.ordenes_compra_materiales')).map((o) => o.id))
    const ajena = todas.find((id) => !suyas.has(id))
    if (ajena) {
      let rechazo = null
      try {
        await comoCuenta('almacen', `select pendiente from public.entre_areas_seguir($1, 'ORDEN_COMPRA', $2, $3)`, [REGLA, ajena, MOTIVO])
      } catch (e) {
        rechazo = e.message
      }
      comprobar(
        /no existe o no es de los que ve tu puesto/.test(rechazo ?? ''),
        `Almacén no puede hacer seguir una OC que no ve («${(rechazo ?? 'sin rechazo').slice(0, 60)}»)`,
      )
    } else {
      console.log('   · Almacén ve todas las OC del banco: el documento que no se ve lo prueba el check 580.')
    }
  }
  const seguido = await seguirSinEsperar()
  pendiente = seguido.id
  const [registro] = await consulta('select estado, avanzo_puesto, debe, documento_nombre from public.pendientes_entre_areas where id = $1', [pendiente])
  comprobar(seguido.siguio === true && registro?.estado === 'ABIERTO', `Almacén dice por qué sigue y el candado deja seguir ${oc.numero}: el pendiente queda abierto a nombre de ${registro?.debe}`)
  comprobar(seguido.yaSeguia === false, 'y la base contesta que es la primera vez que sigue: su motivo quedó anotado')
  {
    // Con el pendiente abierto vale el motivo de entonces: la base lo dice, para que nadie dé por anotado el nuevo.
    const [otra] = await comoCuenta('almacen', `select pendiente, ya_seguia from public.entre_areas_seguir($1, 'ORDEN_COMPRA', $2, $3)`, [REGLA, oc.id, 'Otro motivo, dado después'])
    comprobar(otra?.pendiente === pendiente && otra.ya_seguia === true, 'si Almacén da otro motivo con el pendiente abierto, la base contesta que ya había seguido, con el mismo pendiente')
  }
  // Lo que la base le cuenta a cada puesto, con su sesión.
  const cuenta = {}
  const siguieron = {}
  for (const puesto of ['logistica', 'almacen', 'administracion', 'contabilidad', 'gerencia']) {
    const c = await cuentaDe(puesto)
    cuenta[puesto] = c.meTocan
    siguieron[puesto] = c.hiceSeguir
  }
  comprobar(cuenta.logistica === antes.logistica + 1, `la base le cuenta a Logística ${cuenta.logistica} (uno más que antes)`)
  comprobar(
    cuenta.almacen === 0 && cuenta.contabilidad === 0 && cuenta.gerencia === 0 && cuenta.administracion === antes.administracion,
    'y no le cuenta a Almacén, que lo hizo seguir, ni a Contabilidad, Gerencia o Administración',
  )
  comprobar(
    siguieron.almacen === antes.almacen + 1 && siguieron.logistica === 0 && siguieron.contabilidad === 0 && siguieron.gerencia === 0 && siguieron.administracion === 0,
    `a Almacén le cuenta ${siguieron.almacen} que hizo seguir (uno más que antes), y a nadie más`,
  )
  const [{ tiene }] = await comoCuenta('administracion', `select public.tiene_permiso('compras.crear') as tiene`)
  comprobar(tiene === true, 'aunque Administración tiene compras.crear: es solo para la OC de su RQA')

  // Gerencia: en la tarjeta del área que debe, dicho quién lo hizo seguir y por qué.
  {
    const { pagina, contexto } = await entrar('gerencia', 1440)
    await ir(pagina, `/entre-areas?q=${encodeURIComponent(oc.numero)}`)
    const fila = (await areas(pagina)).flatMap((t) => t.filas.map((f) => ({ ...f, area: t.nombre }))).find((f) => f.id === `pendiente:${pendiente}`)
    comprobar(Boolean(fila) && fila.area === registro.debe, `Gerencia: ${oc.numero} sale en la tarjeta de ${registro.debe}`)
    comprobar(
      Boolean(fila) && fila.texto.includes('Siguió sin esperar') && fila.texto.includes(`Lo hizo seguir: ${registro.avanzo_puesto}. Motivo: ${MOTIVO}`),
      'Gerencia: dice «Siguió sin esperar», quién lo hizo seguir (su puesto) y por qué',
    )
    comprobar(Boolean(fila) && fila.texto.includes(PASO), `Gerencia: y qué paso debe ${registro.debe} («${PASO}»)`)
    comprobar(fila?.href === `/compras/ordenes#oc-${oc.id}`, 'Gerencia: y su «Abrir» lleva a la OC')
    await ir(pagina, '/')
    comprobar(
      (await filaDelDashboard(pagina)).length === 0 && (await filaDeLoQueSiguio(pagina)).length === 0,
      'Gerencia: su «Te toca» no lo cuenta: lo consulta, no lo debe',
    )
    // La ayuda de «Te toca» no le promete una fila que no recibe: lo que hizo seguir lo tiene en el tablero.
    comprobar(
      !((await pagina.locator('[data-te-toca]').textContent()) ?? '').includes('También lista lo que hiciste seguir'),
      'Gerencia: la ayuda de su «Te toca» no dice que lista lo que hizo seguir, porque a quien ve el tablero no se le lista',
    )
    await contexto.close()
  }

  // Logística: en «Te toca» del Dashboard y de la pantalla, y con su aviso.
  {
    const { pagina, contexto } = await entrar('logistica', 1440)
    await ir(pagina, '/')
    const [fila] = await filaDelDashboard(pagina)
    comprobar(fila?.cantidad === cuenta.logistica, `Logística: su «Te toca» del Dashboard cuenta ${fila?.cantidad}, lo que da la base`)
    comprobar(
      /documentos? sigui(ó|eron) sin tu paso y todavía lo esperan?/.test(fila?.texto ?? ''),
      `Logística: y dice qué espera («${(fila?.texto ?? '').slice(0, 70)}»)`,
    )
    // La pantalla no está en su menú: la fila la nombra igual, con su ícono, y no con un punto suelto.
    comprobar(
      (await pagina.locator('nav a[href="/entre-areas"]').count()) === 0 && fila?.conIcono === true && (fila?.texto ?? '').includes('Entre áreas'),
      'Logística: la fila dice que se atiende en «Entre áreas», con su ícono, aunque no esté en su menú',
    )
    comprobar((await filaDeLoQueSiguio(pagina)).length === 0, 'Logística: no lleva la fila de lo que hizo seguir')
    // La tarjeta dice que esa pantalla va fuera de su menú: los globos no la cuentan.
    const cabecera = await cabeceraDeTeToca(pagina)
    comprobar(
      cabecera.pantallas > 1 ? cabecera.texto.includes(`En ${cabecera.pantallas} pantallas, 1 fuera de tu menú`) : !/pantallas/.test(cabecera.texto),
      `Logística: la tarjeta dice en cuántas pantallas espera algo y que una va fuera de su menú («${cabecera.texto.slice(0, 60)}»)`,
    )
    await capturar(pagina, 'entre-areas-te-toca-dashboard-logistica-1440.png')
    await pagina.locator('[data-te-toca] a[href="/entre-areas"]').click()
    // Se espera lo que cambia: la dirección cambia antes de que llegue la pantalla.
    await pagina.locator('[data-tu-parte]').first().waitFor({ state: 'visible', timeout: 15000 })
    comprobar(new URL(pagina.url()).pathname === '/entre-areas', 'Logística: la fila de «Te toca» abre «Entre áreas»')
    const partes = await miParte(pagina)
    const teToca = partes.find((p) => p.clave === 'te-toca')
    const suya = teToca?.filas.find((f) => f.id === `pendiente:${pendiente}`)
    comprobar(teToca?.cantidad === cuenta.logistica && Boolean(suya), `Logística: la fila lleva a «Entre áreas», con «Te toca» y sus ${teToca?.cantidad} pendientes`)
    // Arriba, las mismas palabras que la fila del Dashboard; en la tarjeta, solo lo que cambia.
    const arriba = (await pagina.locator('main').innerText()).replace(/\s+/g, ' ')
    comprobar(
      new RegExp(`${teToca?.cantidad} documentos? sigui(ó|eron) sin tu paso y todavía lo esperan?[.;]`).test(arriba),
      'Logística: arriba dice lo mismo que la fila de su Dashboard, con su cuenta',
    )
    comprobar(
      new RegExp(`^Te toca ${teToca?.cantidad} pendientes?( ·|$)`).test(teToca?.cabecera ?? ''),
      `Logística: la tarjeta resume lo que cambia, sin repetir la frase de arriba («${teToca?.cabecera ?? ''}»)`,
    )
    comprobar(
      Boolean(suya) && suya.texto.includes(oc.numero) && suya.texto.includes(`Lo hizo seguir: ${registro.avanzo_puesto}. Motivo: ${MOTIVO}`),
      'Logística: dice qué documento siguió, quién lo hizo seguir y por qué',
    )
    comprobar(Boolean(suya) && suya.texto.includes(PASO), `Logística: y cuál es el paso que debe su puesto («${PASO}»)`)
    comprobar(!partes.some((p) => p.clave === 'hiciste-seguir'), 'Logística: no tiene nada en «Hiciste seguir»')
    comprobar((await pagina.locator('main form, main button[type="submit"]').count()) === 0, 'Logística: aquí tampoco se resuelve nada: se atiende en su pantalla')
    await capturar(pagina, 'entre-areas-te-toca-logistica-1440.png')
    comprobar(suya?.href === `/compras/ordenes#oc-${oc.id}`, 'Logística: «Abrir» lleva a su pantalla de órdenes de compra')
    if (suya?.href) {
      await ir(pagina, suya.href)
      comprobar(
        new URL(pagina.url()).pathname === '/compras/ordenes' && (await pagina.locator(`[id="oc-${oc.id}"]`).count()) === 1,
        'Logística: y cae en la fila de esa OC',
      )
    }
    // El aviso: le llegó, y abre «Entre áreas».
    const avisos = await comoCuenta('logistica', `select titulo, cuerpo, ruta from public.notificaciones where origen_tabla = 'pendientes_entre_areas' and origen_id = $1`, [pendiente])
    comprobar(avisos.length === 1 && avisos[0].titulo === `${oc.numero} siguió sin tu paso` && avisos[0].ruta === '/entre-areas', 'Logística: recibió su aviso, que abre «Entre áreas»')
    comprobar(
      avisos[0]?.cuerpo === `${PASO} ${registro.avanzo_puesto} siguió sin esperar a ${registro.debe}: «${MOTIVO}».`,
      'Logística: el aviso dice primero su paso, y después quién siguió y por qué',
    )
    await ir(pagina, '/avisos')
    const aviso = pagina.locator('button', { hasText: `${oc.numero} siguió sin tu paso` }).first()
    if ((await aviso.count()) === 1) {
      await aviso.click()
      await pagina.locator('[data-tu-parte]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
      comprobar(new URL(pagina.url()).pathname === '/entre-areas', 'Logística: el aviso de la campana la lleva a «Entre áreas»')
    } else {
      comprobar(false, 'Logística: el aviso está en su lista de avisos')
    }
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('logistica', 390)
    await ir(pagina, '/entre-areas')
    await sinDesborde(pagina, 'Logística en 390')
    comprobar((await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).count()) === 1, 'Logística en 390: su pendiente está')
    // Lo que se ve, en el orden en que se lee: el paso que debe, y después quién siguió y por qué.
    const leido = await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).innerText()
    comprobar(
      leido.includes(PASO) && leido.indexOf(PASO) < leido.indexOf('Lo hizo seguir'),
      'Logística en 390: el paso que debe se lee antes que el motivo',
    )
    await capturar(pagina, 'entre-areas-te-toca-logistica-390.png')
    await contexto.close()
  }

  // Almacén: lo que hizo seguir, y quién debe el paso. Llega desde su Dashboard: la pantalla no está en su menú.
  {
    const { pagina, contexto } = await entrar('almacen', 1440)
    await ir(pagina, '/')
    const [suFila] = await filaDeLoQueSiguio(pagina)
    comprobar(
      suFila?.cantidad === siguieron.almacen && /documentos? que hiciste seguir esperan? el paso de otra área/.test(suFila?.texto ?? ''),
      `Almacén: su Dashboard dice que ${suFila?.cantidad} documento que hizo seguir espera a otra área, lo que da la base`,
    )
    comprobar(suFila?.conIcono === true && (suFila?.texto ?? '').includes('Entre áreas'), 'Almacén: con el nombre y el ícono de «Entre áreas»')
    const tono = await pagina.locator('[data-te-toca] a[href="/entre-areas#hiciste-seguir"] > span').first().getAttribute('class')
    comprobar(!/aviso|peligro/.test(tono ?? ''), 'Almacén: en tono neutro: no es algo que espere por su puesto')
    comprobar((await filaDelDashboard(pagina)).length === 0, 'Almacén: y no lleva la fila del paso que se debe')
    comprobar(
      ((await pagina.locator('[data-te-toca]').textContent()) ?? '').includes('También lista lo que hiciste seguir'),
      'Almacén: y la ayuda de su «Te toca» dice que ahí se lista lo que hizo seguir',
    )
    await capturar(pagina, 'entre-areas-hiciste-seguir-dashboard-almacen-1440.png')
    await pagina.locator('[data-te-toca] a[href="/entre-areas#hiciste-seguir"]').click()
    await pagina.locator('[data-tu-parte="hiciste-seguir"]').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    comprobar(
      new URL(pagina.url()).pathname === '/entre-areas' && new URL(pagina.url()).hash === '#hiciste-seguir',
      'Almacén: la fila lo lleva a «Hiciste seguir»',
    )
    const partes = await miParte(pagina)
    const siguio = partes.find((p) => p.clave === 'hiciste-seguir')
    const suya = siguio?.filas.find((f) => f.id === `pendiente:${pendiente}`)
    comprobar(Boolean(suya) && !partes.some((p) => p.clave === 'te-toca'), 'Almacén: lo ve en «Hiciste seguir», y no en «Te toca»')
    comprobar(
      new RegExp(`^Hiciste seguir ${siguio?.cantidad} pendientes?( ·|$)`).test(siguio?.cabecera ?? ''),
      `Almacén: la tarjeta resume lo que cambia («${siguio?.cabecera ?? ''}»)`,
    )
    comprobar(
      Boolean(suya) && suya.texto.includes(`Tu motivo: ${MOTIVO}`) && suya.texto.includes(registro.debe) && suya.texto.includes(PASO),
      `Almacén: dice su motivo, que el paso lo debe ${registro.debe} y cuál es`,
    )
    await capturar(pagina, 'entre-areas-hiciste-seguir-almacen-1440.png')
    // «Abrir» se ofrece solo si el documento está en una pantalla de su menú: nunca lleva a «Sin permiso».
    if (suya?.href) {
      await ir(pagina, suya.href)
      comprobar(new URL(pagina.url()).pathname !== '/sin-permiso', `Almacén: su «Abrir» abre (${new URL(pagina.url()).pathname})`)
    } else {
      comprobar(true, 'Almacén: la lista de OC no es de su menú, así que no se le ofrece un «Abrir» que no abriría')
    }
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('almacen', 390)
    await ir(pagina, '/')
    await sinDesborde(pagina, 'Almacén en 390, su Dashboard')
    comprobar((await filaDeLoQueSiguio(pagina)).length === 1, 'Almacén en 390: su Dashboard lleva la fila de lo que hizo seguir')
    await capturar(pagina, 'entre-areas-hiciste-seguir-dashboard-almacen-390.png')
    await ir(pagina, '/entre-areas')
    await sinDesborde(pagina, 'Almacén en 390, «Hiciste seguir»')
    await capturar(pagina, 'entre-areas-hiciste-seguir-almacen-390.png')
    await contexto.close()
  }

  // Administración y Contabilidad: nada.
  for (const [puesto, nombre] of [['administracion', 'Administración'], ['contabilidad', 'Contabilidad']]) {
    const { pagina, contexto } = await entrar(puesto, 1440)
    await ir(pagina, '/entre-areas')
    const partes = await miParte(pagina)
    comprobar(
      partes.length === 1 && partes[0].clave === 'vacia' && (await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).count()) === 0,
      `${nombre}: entra, y no ve el pendiente que debe Logística`,
    )
    // Que no hay nada se dice una vez, en la tarjeta, y de ahí se vuelve al Dashboard: la pantalla no está en su menú.
    const loQueDice = ((await pagina.locator('main').innerText()) ?? '').replace(/\s+/g, ' ')
    const volver = pagina.locator('[data-tu-parte="vacia"] a[data-volver-al-dashboard]')
    comprobar(
      (loQueDice.match(/Nada pendiente entre/g) ?? []).length === 1 && (await volver.count()) === 1 && (await volver.getAttribute('href')) === '/',
      `${nombre}: la pantalla vacía lo dice una sola vez y ofrece «${((await volver.textContent().catch(() => '')) ?? '').trim()}»`,
    )
    if ((await volver.count()) === 1) {
      await volver.click()
      await pagina.locator('[data-te-toca]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
      comprobar(new URL(pagina.url()).pathname === '/' && (await pagina.locator('[data-te-toca]').count()) === 1, `${nombre}: y ese botón lleva a su Dashboard`)
    }
    await ir(pagina, '/')
    const filas = await filaDelDashboard(pagina)
    comprobar(filas.length === (cuenta[puesto] > 0 ? 1 : 0) && (await filaDeLoQueSiguio(pagina)).length === 0, `${nombre}: su «Te toca» no lo cuenta`)
    await contexto.close()
  }

  // ------------------------------------------------ 7: el registro que no se puede leer
  // Va aquí, con el pendiente abierto: la política se evalúa fila por fila, y con el registro vacío no
  // daría error. Portería no debe pasos ni hizo seguir nada, y «Entre áreas» no está en su menú: es la
  // cuenta a la que «Te toca» le diría que nada la espera cuando en verdad no se pudo contar.
  {
    const antesDeLaFalla = errores.length
    const porteria = await idDe('porteria')
    // Si una corrida anterior se cortó con la política puesta, se quita antes.
    await base.query('drop policy if exists prb_entre_areas_falla on public.pendientes_entre_areas')
    await base.query(`create policy prb_entre_areas_falla on public.pendientes_entre_areas as restrictive for select to authenticated
      using (auth.uid() is distinct from '${porteria}'::uuid or (auth.uid()::text || 'x')::int = 0)`)
    try {
      let falla = null
      try {
        await cuentaDe('porteria')
      } catch (e) {
        falla = e.message
      }
      comprobar(falla !== null, `con la política de prueba, a Portería la base no le puede contar lo pendiente entre áreas («${(falla ?? 'sin error').slice(0, 50)}»)`)
      for (const ancho of [1440, 390]) {
        const { pagina, contexto } = await entrar('porteria', ancho)
        await ir(pagina, '/')
        const [te] = await loQueNoSeConto(pagina)
        const [fila] = te?.sinContar ?? []
        comprobar(Boolean(te) && !te.vacio, `Portería en ${ancho}: su «Te toca» no dice «Nada te espera por ahora»`)
        comprobar(
          te?.sinContar.length === 1 && fila?.href === '/entre-areas' && fila.texto.includes('No se pudo contar lo que te espera') && fila.texto.includes('Entre áreas'),
          `Portería en ${ancho}: una fila dice que no se pudo contar y nombra «Entre áreas», aunque no esté en su menú («${(fila?.texto ?? 'sin fila').slice(0, 70)}»)`,
        )
        comprobar(fila?.conIcono === true && (fila?.alto ?? 0) >= 44, `Portería en ${ancho}: con su ícono y 44 px para el dedo (${Math.round(fila?.alto ?? 0)} px)`)
        comprobar(/1 sin comprobar/.test(te?.cabecera ?? ''), `Portería en ${ancho}: la cabecera dice que falta comprobar una («${te?.cabecera ?? ''}»)`)
        await sinDesborde(pagina, `Portería en ${ancho}, con la cuenta sin leer`)
        await capturar(pagina, `entre-areas-sin-contar-dashboard-porteria-${ancho}.png`)
        if (fila) {
          await pagina.locator('[data-te-toca] a[href="/entre-areas"]').click()
          // Se espera lo que cambia: la nota de que el registro no se pudo leer.
          await pagina.locator('[data-sin-leer="pendientes"]').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
          comprobar(
            new URL(pagina.url()).pathname === '/entre-areas' &&
              (await pagina.locator('[data-sin-leer="pendientes"]').count()) === 1 &&
              (await pagina.locator('[data-tu-parte="vacia"]').count()) === 0,
            `Portería en ${ancho}: la fila abre «Entre áreas», que dice que no se pudo leer el registro y no que no hay nada`,
          )
        }
        await contexto.close()
      }
      // La falla es solo de esa cuenta: Logística sigue contando su paso.
      const { pagina, contexto } = await entrar('logistica', 1440)
      await ir(pagina, '/')
      const [suTeToca] = await loQueNoSeConto(pagina)
      comprobar(
        suTeToca?.sinContar.length === 0 && (await filaDelDashboard(pagina))[0]?.cantidad === cuenta.logistica,
        'la falla es solo de Portería: Logística sigue contando el paso que debe',
      )
      await contexto.close()
    } finally {
      await base.query('drop policy if exists prb_entre_areas_falla on public.pendientes_entre_areas')
      // Lo que el servidor avisó a la consola con la lectura rota es lo esperado: no cuenta como error de la pantalla.
      errores.length = antesDeLaFalla
    }
    const [{ puesta }] = await consulta(`select count(*)::int as puesta from pg_policies where policyname = 'prb_entre_areas_falla'`)
    comprobar(puesta === 0, 'la política de prueba se quitó')
  }

  // ------------------------------------------------ 4: Logística hace su paso
  const cerrados = await hacerElPaso()
  const [cerrado] = await consulta('select estado, cerrado_puesto, dias_habiles_que_tardo from public.pendientes_entre_areas where id = $1', [pendiente])
  comprobar(
    cerrados === 1 && cerrado?.estado === 'CERRADO' && cerrado.dias_habiles_que_tardo !== null,
    `Logística hace su paso: el pendiente se cierra solo, con su puesto (${cerrado?.cerrado_puesto}) y los días hábiles que tardó (${cerrado?.dias_habiles_que_tardo})`,
  )
  {
    const sinLeer = await consulta(
      `select count(*) filter (where leida_en is null) as sin_leer, count(*) as todos from public.notificaciones
        where origen_tabla = 'pendientes_entre_areas' and origen_id = $1`,
      [pendiente],
    )
    comprobar(Number(sinLeer[0].todos) > 0 && Number(sinLeer[0].sin_leer) === 0, `y su aviso queda leído para quien lo recibió (${sinLeer[0].todos} de ${sinLeer[0].todos})`)
  }
  {
    const { pagina, contexto } = await entrar('logistica', 1440)
    await ir(pagina, '/')
    comprobar((await filaDelDashboard(pagina)).length === (antes.logistica > 0 ? 1 : 0), 'Logística: cerrado, sale de su «Te toca»')
    await ir(pagina, '/entre-areas')
    comprobar((await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).count()) === 0, 'Logística: y de «Entre áreas»')
    await contexto.close()
  }
  {
    const { pagina, contexto } = await entrar('almacen', 1440)
    await ir(pagina, '/entre-areas')
    comprobar((await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).count()) === 0, 'Almacén: ya no lo tiene en «Hiciste seguir»')
    await ir(pagina, '/')
    comprobar((await filaDeLoQueSiguio(pagina)).length === (antes.almacen > 0 ? 1 : 0), 'Almacén: y la fila sale de su Dashboard')
    await contexto.close()
  }

  // ------------------------------------------------ 6: con los textos más largos que admite la base
  // Otro pendiente sobre la misma OC, con el paso y el motivo al tope. Se mide en la tarjeta de cada
  // cuenta: a 1024 y 768 las columnas se aprietan, y a 320 la ficha es lo más angosta que llega a ser.
  await ponerElPaso(PASO_LARGO)
  const largo = await seguirSinEsperar(MOTIVO_LARGO)
  const alTope = async (pagina, donde) => {
    const esta = (await pagina.locator(`tr[data-entre-areas="pendiente:${largo.id}"]`).count()) === 1
    const sale = await loQueSeSale(pagina)
    comprobar(
      esta && sale.maximo <= 0,
      `${donde}: con el paso y el motivo al tope, nada se sale de su tarjeta${sale.maximo > 0 ? ` (${sale.maximo} px de ${sale.que})` : ''}`,
    )
  }
  for (const [puesto, nombre, anchos] of [
    ['logistica', 'Logística', [1440, 1024, 768]],
    ['logistica', 'Logística', [320]],
    ['almacen', 'Almacén', [1024]],
    ['almacen', 'Almacén', [320]],
  ]) {
    const { pagina, contexto } = await entrar(puesto, anchos[0])
    for (const ancho of anchos) {
      if (ancho !== anchos[0]) await pagina.setViewportSize({ width: ancho, height: 900 })
      await ir(pagina, '/entre-areas')
      await alTope(pagina, `${nombre} en ${ancho}`)
    }
    await contexto.close()
  }
  for (const ancho of [1024, 320]) {
    const { pagina, contexto } = await entrar('gerencia', ancho)
    // El tablero entero, con los datos de la demo: cada tarjeta.
    await ir(pagina, '/entre-areas')
    const sale = await loQueSeSale(pagina)
    comprobar(
      sale.maximo <= 0,
      `Gerencia en ${ancho}: en el tablero entero nada se sale de su tarjeta${sale.maximo > 0 ? ` (${sale.maximo} px de ${sale.que})` : ''}`,
    )
    // Su área sola, con todas sus filas: en el tablero entero la del pendiente puede quedar detrás del «Ver los N».
    const area = await pagina.evaluate((nombre) => document.querySelector(`[data-area-entre-areas="${nombre}"]`)?.closest('section')?.id ?? '', registro.debe)
    await ir(pagina, `/entre-areas?area=${encodeURIComponent(area)}`)
    await alTope(pagina, `Gerencia en ${ancho}`)
    await contexto.close()
  }
  // A 640 px el resumen va en dos columnas angostas, y es donde un nombre largo se parte: la cuenta sigue
  // en el renglón donde termina su nombre, no sola en el siguiente.
  {
    const { pagina, contexto } = await entrar('gerencia', 640)
    await ir(pagina, '/entre-areas')
    const enDosColumnas = await resumenPorResponsable(pagina)
    const solas = enDosColumnas.filter((r) => !r.cuentaConSuNombre).map((r) => r.nombre)
    comprobar(
      enDosColumnas.length > 1 && solas.length === 0,
      `Gerencia en 640: en el resumen ninguna cuenta baja sola a otro renglón${solas.length > 0 ? ` (${solas.join(', ')})` : ` (${enDosColumnas.length} renglones)`}`,
    )
    const sale = await loQueSeSale(pagina)
    comprobar(sale.maximo <= 0, `Gerencia en 640: nada se sale de su tarjeta ni del resumen${sale.maximo > 0 ? ` (${sale.que}, ${sale.maximo} px)` : ''}`)
    await contexto.close()
  }
  // El aviso de este pendiente no lo abrió nadie: al cerrarse el pendiente, queda leído solo.
  const sinLeerDelLargo = async () =>
    Number(
      (await consulta(`select count(*) filter (where leida_en is null) as n from public.notificaciones where origen_tabla = 'pendientes_entre_areas' and origen_id = $1`, [largo.id]))[0].n,
    )
  const sinLeerAntes = await sinLeerDelLargo()
  comprobar((await hacerElPaso()) === 1, 'Logística hace su paso otra vez, y el pendiente de los textos largos también se cierra')
  comprobar(sinLeerAntes > 0 && (await sinLeerDelLargo()) === 0, `y su aviso, que nadie había abierto (${sinLeerAntes} sin leer), queda leído`)

  // ------------------------------------------------ 2 y 5: Gerencia, en el teléfono
  {
    const { pagina, contexto } = await entrar('gerencia', 390)
    await ir(pagina, '/entre-areas')
    comprobar((await pagina.locator(`tr[data-entre-areas="pendiente:${pendiente}"]`).count()) === 0, 'Gerencia: el pendiente cerrado ya no está en el tablero')
    await sinDesborde(pagina, 'Gerencia en 390')
    // Lo primero con datos es el resumen por responsable: empieza dentro de la pantalla, cada renglón mide
    // lo que pide el dedo y ninguno se sale de su tarjeta.
    const resumenEnTelefono = await resumenPorResponsable(pagina)
    const arriba = await pagina.locator('[data-resumen-por-responsable] a[data-ir-a]').first().evaluate((a) => a.getBoundingClientRect().top).catch(() => 9999)
    comprobar(
      resumenEnTelefono.length > 1 && arriba < 844,
      `Gerencia en 390: el resumen por responsable (${resumenEnTelefono.length} renglones) empieza a ${Math.round(arriba)} px, dentro de la pantalla`,
    )
    comprobar(
      resumenEnTelefono.every((r) => r.alto >= 44),
      `Gerencia en 390: cada renglón del resumen mide 44 px o más para el dedo (el más bajo, ${Math.round(Math.min(...resumenEnTelefono.map((r) => r.alto)))} px)`,
    )
    {
      const sale = await loQueSeSale(pagina)
      comprobar(sale.maximo <= 0, `Gerencia en 390: nada se sale de su tarjeta ni del resumen${sale.maximo > 0 ? ` (${sale.que}, ${sale.maximo} px)` : ''}`)
    }
    // En el teléfono cada fila es una ficha de varios renglones: cada responsable muestra hasta 3, las que
    // más esperan, y el resto se pide con «Ver los N».
    const enTelefono = await areas(pagina)
    comprobar(
      enTelefono.every((t) => t.filas.every((f, i) => f.visible === i < 3)),
      `Gerencia en 390: cada responsable muestra hasta 3 fichas, las que más esperan (${enTelefono.reduce((n, t) => n + t.filas.filter((f) => f.visible).length, 0)} a la vista de ${enTelefono.reduce((n, t) => n + t.cantidad, 0)})`,
    )
    comprobar(
      enTelefono.every((t) =>
        t.cantidad > 3 ? t.nota === `Van los 3 que más esperan de ${t.cantidad}. Ver los ${t.cantidad} ${deQuien(t.nombre)}` && t.altoDeVerTodos >= 44 : t.nota === '',
      ),
      `Gerencia en 390: donde hay más de 3 lo dice (${enTelefono.filter((t) => t.cantidad > 3).length} áreas), con «Ver los N» de 44 px para el dedo`,
    )
    comprobar(
      enTelefono
        .flatMap((t) => t.filas)
        .filter((f) => f.visible)
        .every((f) => (f.detenida ? f.habiles !== null && f.habiles >= 2 : f.habiles === null || f.habiles < 2)),
      'Gerencia en 390: cada ficha detenida dice sus días hábiles',
    )
    console.log(`   · el tablero mide ${await pagina.evaluate(() => document.documentElement.scrollHeight)} px de alto en 390`)
    await capturar(pagina, 'entre-areas-gerencia-390.png')
    // Con el dedo: un responsable de la mitad del resumen tiene su tarjeta a miles de píxeles, y un toque baja a ella.
    {
      const elegido = resumenEnTelefono[Math.floor(resumenEnTelefono.length / 2)]
      const antes = await pagina.evaluate((id) => Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? 0), elegido.clave)
      await pagina.locator(`[data-resumen-por-responsable] a[data-ir-a="${elegido.clave}"]`).scrollIntoViewIfNeeded()
      const quedo = await bajarDesdeElResumen(pagina, elegido.clave)
      comprobar(
        antes > quedo.alto && quedo.elegida && quedo.arriba >= quedo.barra && quedo.arriba < quedo.alto / 2 && quedo.resaltada,
        `Gerencia en 390: tocar ${elegido.nombre} en el resumen baja a su tarjeta (estaba a ${antes} px y queda a ${quedo.arriba}, bajo la barra de ${quedo.barra}) y la marca`,
      )
      comprobar(quedo.conEstado, 'Gerencia en 390: la entrada del historial a la que se baja conserva su estado')
      await sinDesborde(pagina, 'Gerencia en 390, tras bajar desde el resumen')
      await ir(pagina, '/entre-areas')
    }
    // «Ver los N» deja a ese responsable solo, con todas sus fichas a la vista; y «Atrás» devuelve el tablero entero.
    const conMas = [...enTelefono].sort((a, b) => b.cantidad - a.cantidad)[0]
    if (conMas && conMas.cantidad > 3) {
      // Se llega a su tarjeta por el resumen, como con el dedo: esa entrada es la que «Atrás» tiene que saber pintar.
      const claveDeConMas = resumenEnTelefono.find((r) => r.nombre === conMas.nombre)?.clave
      await pagina.locator(`[data-resumen-por-responsable] a[data-ir-a="${claveDeConMas}"]`).scrollIntoViewIfNeeded()
      await bajarDesdeElResumen(pagina, claveDeConMas)
      await pagina.locator(`[data-area-entre-areas="${conMas.nombre}"] [data-restantes] a`).click()
      await pagina.waitForFunction(() => document.querySelectorAll('[data-area-entre-areas]').length === 1, null, { timeout: 15000 }).catch(() => {})
      const [sola] = await areas(pagina)
      comprobar(
        sola?.nombre === conMas.nombre && sola.filas.length === conMas.cantidad && sola.filas.every((f) => f.visible) && sola.nota === '',
        `Gerencia en 390: «Ver los ${conMas.cantidad}» de ${conMas.nombre} muestra sus ${conMas.cantidad} fichas`,
      )
      await sinDesborde(pagina, `Gerencia en 390, todo lo de ${conMas.nombre}`)
      await pagina.goBack({ waitUntil: 'commit' }).catch(() => {})
      await pagina.waitForFunction((n) => document.querySelectorAll('[data-area-entre-areas]').length === n, enTelefono.length, { timeout: 15000 }).catch(() => {})
      const vuelta = await pagina.evaluate(() => ({
        direccion: location.pathname + location.search + location.hash,
        tarjetas: document.querySelectorAll('[data-area-entre-areas]').length,
        resumen: document.querySelectorAll('[data-resumen-por-responsable] a[data-ir-a]').length,
      }))
      comprobar(
        vuelta.direccion === `/entre-areas#${claveDeConMas}` && vuelta.tarjetas === enTelefono.length && vuelta.resumen === resumenEnTelefono.length,
        `Gerencia en 390: tras «Ver los ${conMas.cantidad}», «Atrás» devuelve el tablero entero (${vuelta.tarjetas} tarjetas) con su resumen (${vuelta.resumen} renglones)`,
      )
      await ir(pagina, '/entre-areas')
    }
    // No le quita una pestaña a lo que aprueba todos los días: se llega por «Más».
    const pestanas = await pagina.locator('[data-barra-inferior] ul > li > a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
    comprobar(!pestanas.includes('/entre-areas'), `Gerencia en 390: sus pestañas siguen siendo las de siempre (${pestanas.join(', ')})`)
    await pagina.locator('[data-barra-inferior] button[aria-haspopup="dialog"]').click()
    const enMas = pagina.locator('[role="dialog"] a[href="/entre-areas"]')
    await enMas.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
    comprobar((await enMas.count()) === 1 && (await enMas.first().getAttribute('aria-current')) === 'page', 'Gerencia en 390: «Entre áreas» está en «Más», y es la marcada')
    await contexto.close()
  }
} finally {
  await navegador.close()
  await limpiar().catch((e) => {
    console.error('No se pudo quitar lo que dejó la sonda:', e.message)
    fallas.push('quitar lo que dejó la sonda')
  })
  const [{ quedan }] = await consulta(
    `select (select count(*) from public.reglas_entre_areas where codigo = $1) + (select count(*) from public.pendientes_entre_areas where regla_codigo = $1) as quedan`,
    [REGLA],
  )
  comprobar(Number(quedan) === 0, 'la sonda no deja nada en el banco')
  await base.end()
}
comprobar(errores.length === 0, `sin errores de consola${errores.length ? `: ${errores.join(' | ')}` : ''}`)
console.log(fallas.length ? `\n${fallas.length} falla(s).` : '\nTodo pasa.')
process.exit(fallas.length ? 1 : 0)
