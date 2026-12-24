import test from 'node:test'
import assert from 'node:assert/strict'
import { estaEnElMenu, menuDe, moduloDelCatalogo, modulosDelInicio, pestanasDe, rutaActiva, rutasDelMenu, rutasDeTrabajo } from './navegacion.ts'

// Los 32 permisos de Gerencia en producción el 2026-11-25 (leídos de `roles_permisos`), más
// `rrhh.tiempos_entrega`, que le da la migración 20261125100000 (Semáforo de entregas, #186), y
// `equipos.ver`, que le da la 20261125160000 (padrón de equipos, #191). Desde la 20261126310000
// tiene además los diez de lectura de las once pantallas que le faltaban, y ya no `proveedores.editar`;
// desde la 20261126100100, `averias.ver` (reportar una avería, Plan 16.2), y desde la
// 20261126700000, `calidad.ver` (Calidad, A.1), y desde la 20261126991000, `garantias.ver`
// (reclamos de garantía, A.2), y desde la 20261126997100, `tramites.ver` y `tramites.aprobar_anulacion`
// (plan «El puesto de Tramitador», entrega 1).
const GERENCIA = [
  'adquisiciones.ver', 'almacen.ver', 'averias.ver', 'asistencia.ver', 'auditoria.ver', 'calidad.ver', 'clientes.ver', 'codigos_internos.cerrar',
  'codigos_internos.ver', 'compras.configurar_aprobacion', 'compras.ver', 'costos.ver', 'cotizaciones.revisar',
  'cotizaciones.ver_aprobadas', 'cotizaciones.ver_pdf_comercial', 'diseno.revisar', 'equipos.ver', 'ordenes.anular', 'ordenes.aprobar',
  'ordenes.listar', 'ordenes.ver', 'planilla_diaria.ver', 'produccion.aprobar_sin_orden', 'produccion.cualquier_area',
  'produccion.ver', 'proveedores.ver', 'proveedores.ver_cuentas', 'reporte_diario.validar_gerencia',
  'reporte_diario.ver', 'requerimientos.ver', 'rrhh.tiempos_entrega', 'subcontratos.ver', 'tesoreria.liberar', 'tesoreria.ver_documentos',
  'vehiculos.ver',
  'codigos_internos.seguimiento', 'codigos_internos.gasto', 'configuracion.ver', 'diseno.ver_informes', 'diseno.ver_materiales',
  'diseno.ver_dxf', 'requerimientos.ver_metrado', 'compras.ver_gestion', 'tesoreria.ver_caja', 'tesoreria.ver_tipo_cambio',
  // Reportes de seguridad, desde el área de SSOMA (#192).
  'ssoma.ver',
  'garantias.ver',
  'tramites.ver', 'tramites.aprobar_anulacion',
  // El control de activos (observaciones de Administración, entrega 5, migración 20261213100000).
  'activos.ver',
  // Evalúa a los jefes a su cargo y lo envía a RR. HH. (pedido 31, migración 20261215100000).
  'evaluaciones.evaluar',
]

const rutas = (grupos) => grupos.flatMap((g) => g.items.map((i) => i.ruta))

test('Gerencia ve por área las 66 pantallas que su permiso le abre, cada una una vez', () => {
  const grupos = menuDe(GERENCIA, false, 'GERENTE')
  assert.deepEqual(grupos.map((g) => g.titulo), [
    'Principal', 'Por aprobar', 'Ventas', 'Diseño e Ingeniería', 'Requerimientos', 'Almacén', 'Logística', 'Administración',
    'Contabilidad', 'Tesorería', 'Recursos Humanos', 'SSOMA y Calidad',
  ])
  const todas = rutas(grupos)
  // 49 en main el 2026-11-26 (con Averías), más Por decidir (plan 12, entrega 12.1), el Control de compras de Almacén,
  // las inspecciones de calidad (A.1), las charlas e inducciones de SSOMA (plan 15, entrega 15.3), los reclamos de garantía (A.2),
  // los trámites (plan «El puesto de Tramitador», entrega 1),
  // las inspecciones de seguridad (plan 15, entrega 15.4), el EPP por persona (plan 15, entrega 15.5)
  // y el inventario por familia de Almacén (entrega 2, 2026-12-10), los insumos de oficina de Requerimientos
  // (entrega 3 de las observaciones de Administración, que no subió esta cuenta), el control de activos (entrega 5)
  // los préstamos entre códigos (entrega 4 del inventario por familia) y los indicadores del personal
  // (pedido 34 de Administración, entrega 7) y la evaluación de desempeño de los jefes a su cargo (pedido 31),
  // la documentación de las unidades y el reporte PRODUCE (pedidos 39 a 41, entrega 9)
  // y las reglas de la planilla que confirma el contador, en consulta (2026-12-23).
  assert.equal(todas.length, 66)
  assert.equal(new Set(todas).size, 66)
  // «Finanzas» se partió (Gerencia, 2026-12-02): Contabilidad con lo suyo y Tesorería con lo suyo, sin repetir ni perder ninguna.
  assert.ok(!grupos.some((g) => g.titulo === 'Finanzas'))
  // Con `gasto_operativo.ver`, que Gerencia tiene en la base y la lista de arriba no trae.
  assert.deepEqual(rutas(menuDe([...GERENCIA, 'gasto_operativo.ver'], false, 'GERENTE').filter((g) => g.titulo === 'Contabilidad')), [
    '/adquisiciones', '/contabilidad/facturacion', '/tesoreria/tipo-de-cambio', '/costos/gastos-generales', '/gasto-operativo',
  ])
  assert.deepEqual(rutas(grupos.filter((g) => g.titulo === 'Tesorería')), [
    '/tesoreria/por-cobrar', '/tesoreria/por-pagar', '/tesoreria/pagos-de-servicio', '/tesoreria/recibos-por-honorarios', '/tesoreria/caja-diaria',
  ])
  // Los trámites, con lo que consulta de Administración: un grupo más no entraba en el monitor.
  assert.deepEqual(rutas(grupos.filter((g) => g.titulo === 'Administración')), ['/subcontratos', '/tramites', '/tramites/documentacion', '/tramites/produce', '/activos'])
  // Los reclamos de garantía, en lo que consulta de Ventas: un grupo más no entraba en el monitor.
  assert.deepEqual(rutas(grupos.filter((g) => g.titulo === 'Ventas')), ['/clientes', '/unidades', '/carrocerias', '/garantias'])
  // Calidad la consulta con su permiso: la entrada del área (sin permiso) no la reemplaza.
  assert.equal(grupos.find((g) => g.titulo === 'SSOMA y Calidad')?.items[4]?.titulo, 'Inspecciones de calidad')
  // Las averías y los reportes de seguridad, en lo que consulta: no se repiten en «Reportar», que va al final para todos.
  // Las averías van con los equipos en Almacén: un grupo más no entraba en el monitor.
  assert.deepEqual(rutas(grupos.filter((g) => g.titulo === 'Almacén')).slice(-2), ['/equipos', '/averias'])
  assert.deepEqual(rutas(grupos.filter((g) => g.titulo === 'SSOMA y Calidad')), ['/ssoma', '/ssoma/charlas', '/ssoma/inspecciones', '/ssoma/epp', '/calidad'])
  assert.ok(!grupos.some((g) => g.titulo === 'Reportar'))
  // Las once que se le abrieron en lectura el 2026-11-26, y Proveedores sin `proveedores.editar`.
  for (const r of [
    '/carrocerias', '/seguimiento', '/requerimientos/metrado', '/materiales', '/diseno/informe-semanal', '/diseno/dxf',
    '/requerimientos/gasto-por-codigo', '/seguimiento?vista=materiales', '/compras/gestion', '/tesoreria/caja-diaria',
    '/tesoreria/tipo-de-cambio', '/proveedores',
  ]) {
    assert.ok(todas.includes(r), r)
  }
  // Las cuatro que el catálogo pide con un permiso de registro le abren con el de lectura.
  assert.ok(todas.includes('/equipos'))
  for (const r of ['/requerimientos/atencion', '/compras/ordenes', '/compras/servicios', '/contabilidad/facturacion']) {
    assert.ok(todas.includes(r), r)
  }
  // Lo reservado del personal y la administración del sistema no están. La evaluación de
  // desempeño sí, desde el 2026-12-12: evalúa a los jefes a su cargo (solo ve las suyas).
  assert.ok(todas.includes('/diseno/evaluaciones'))
  for (const r of [
    '/rrhh', '/rrhh/costeo', '/rrhh/pagos-oficina', '/rrhh/cuentas', '/personal', '/configuracion',
    // Las de trabajo de un solo puesto o área, que repiten lo que ya ve de todas (decisión 1 del plan).
    '/diseno/planos', '/diseno/materiales', '/diseno/etapas', '/planos', '/subcontratos/area', '/requerimientos/unidades', '/recojos',
  ]) {
    assert.ok(!todas.includes(r), r)
  }
})

test('lo que Gerencia consulta no es su trabajo; lo que ya tenía en su menú, sí', () => {
  const grupos = menuDe(GERENCIA, false, 'GERENTE')
  assert.deepEqual(grupos.filter((g) => !g.consulta).map((g) => g.titulo), ['Principal', 'Por aprobar'])
  // Las once rutas que su menú tenía en main, más «Por decidir» (plan 12.1), que no lleva
  // pendiente propio, las OT por aprobar (2026-11-26) y los trámites, cuya anulación aprueba
  // (plan «El puesto de Tramitador», entrega 1), y los subcontratos de mano de obra, cuyo costo
  // aprueba (observaciones de Administración, entrega 6): ni un pendiente ni una cifra de más.
  assert.deepEqual([...rutasDeTrabajo(GERENCIA, false, 'GERENTE')].sort(), [
    '/', '/adquisiciones', '/avance/trabajos', '/codigos-internos', '/compras/aprobacion', '/costos/gastos-generales',
    '/cotizaciones/pdf', '/ordenes', '/por-decidir', '/reportes-diarios', '/rrhh/tiempos-de-entrega', '/subcontratos', '/tesoreria/por-cobrar',
    '/tesoreria/por-pagar', '/tramites',
  ])
  // Las OT por aprobar son su trabajo (2026-11-26): /ordenes va en «Por aprobar» y cuenta.
  assert.ok(rutasDeTrabajo(GERENCIA, false, 'GERENTE').has('/ordenes'))
  assert.deepEqual(rutas(modulosDelInicio(GERENCIA, false, 'GERENTE')), [
    '/', '/codigos-internos', '/por-decidir', '/cotizaciones/pdf', '/ordenes', '/compras/aprobacion', '/reportes-diarios', '/avance/trabajos', '/subcontratos',
    '/tramites', '/adquisiciones', '/costos/gastos-generales', '/tesoreria/por-cobrar', '/tesoreria/por-pagar', '/rrhh/tiempos-de-entrega',
  ])
  assert.deepEqual(pestanasDe(GERENCIA, false, 'GERENTE').map((p) => p.ruta), [
    '/codigos-internos', '/cotizaciones/pdf', '/por-decidir', '/reportes-diarios',
  ])
})

test('sin el permiso de lectura, la pantalla no sale aunque el menú la nombre', () => {
  const sinCompras = GERENCIA.filter((p) => p !== 'compras.ver')
  const todas = rutas(menuDe(sinCompras, false, 'GERENTE'))
  assert.ok(!todas.includes('/compras/ordenes'))
  assert.ok(!todas.includes('/compras/servicios'))
})

test('el permiso de lectura no cuelga pantallas en el catálogo de quien no tiene menú propio', () => {
  const todas = rutas(menuDe(['compras.ver', 'cotizaciones.ver_aprobadas', 'requerimientos.ver'], false, 'PUESTO_SIN_MENU'))
  assert.ok(!todas.includes('/compras/ordenes'))
  assert.ok(!todas.includes('/contabilidad/facturacion'))
  assert.ok(!todas.includes('/requerimientos/atencion'))
})

test('el permiso de lectura no sostiene una entrada del trabajo del puesto', () => {
  // Administración tiene «Órdenes de compra» en su trabajo: sin `compras.crear`, la entrada se va aunque tenga `compras.ver`.
  const todas = rutas(menuDe(['compras.ver', 'requerimientos.ver'], false, 'ADMINISTRACION'))
  assert.ok(!todas.includes('/compras/ordenes'))
  assert.ok(!todas.includes('/requerimientos/atencion'))
})

test('un puesto sin grupos de consulta trabaja todo su menú, como antes', () => {
  const permisos = ['almacen.recibir', 'almacen.despachar', 'almacen.ver', 'almacen.stock', 'codigos_internos.seguimiento']
  const menu = new Set(rutas(menuDe(permisos, false, 'ALMACENERO')).map((r) => r.split(/[?#]/)[0]))
  assert.deepEqual([...rutasDeTrabajo(permisos, false, 'ALMACENERO')].sort(), [...menu].sort())
  assert.deepEqual(rutas(modulosDelInicio(permisos, false, 'ALMACENERO')), rutas(menuDe(permisos, false, 'ALMACENERO')))
})

test('en Gerencia, lo que espera su visto va siempre abierto y cada área nace plegada', () => {
  const grupos = menuDe(GERENCIA, false, 'GERENTE')
  assert.deepEqual(
    grupos.map((g) => [g.titulo, g.pliegue]),
    [
      ['Principal', 'fijo'], ['Por aprobar', 'fijo'], ['Ventas', 'plegado'], ['Diseño e Ingeniería', 'plegado'], ['Requerimientos', 'plegado'],
      ['Almacén', 'plegado'],
      ['Logística', 'plegado'], ['Administración', 'plegado'], ['Contabilidad', 'plegado'], ['Tesorería', 'plegado'], ['Recursos Humanos', 'plegado'],
      ['SSOMA y Calidad', 'plegado'],
    ],
  )
})

test('«Materiales por código» se marca a sí mismo, no a «Seguimiento por código»', () => {
  const rutas = ['/seguimiento', '/seguimiento?vista=materiales', '/requerimientos']
  assert.equal(rutaActiva('/seguimiento', rutas, new URLSearchParams('vista=materiales')), '/seguimiento?vista=materiales')
  assert.equal(rutaActiva('/seguimiento', rutas, new URLSearchParams('vista=planos')), '/seguimiento')
  assert.equal(rutaActiva('/seguimiento', rutas, new URLSearchParams()), '/seguimiento')
  assert.equal(rutaActiva('/seguimiento', ['/seguimiento?vista=materiales'], new URLSearchParams()), undefined)
  assert.equal(rutaActiva('/requerimientos/atencion', rutas, new URLSearchParams()), '/requerimientos')
})

test('«Reportar incidente» y «Reportar avería» están al final del menú de todo puesto, también del que no tiene ningún permiso', () => {
  for (const [rol, permisos] of [['VENDEDOR', ['cotizaciones.crear']], ['PORTERO', []], ['SUPERVISOR', ['reporte_diario.crear']]]) {
    const grupos = menuDe(permisos, false, rol)
    const ultimo = grupos.at(-1)
    assert.equal(ultimo?.titulo, 'Reportar', rol)
    assert.equal(ultimo?.pliegue, 'fijo', rol)
    assert.deepEqual(ultimo.items.map((i) => [i.ruta, i.titulo]), [['/ssoma', 'Reportar incidente'], ['/averias', 'Reportar avería']], rol)
    // Es su trabajo, no una consulta.
    assert.ok(rutasDeTrabajo(permisos, false, rol).has('/averias'), rol)
  }
  // Mantenimiento la tiene arriba, como «Averías», y no otra vez abajo.
  const mantenimiento = menuDe(['averias.atender', 'equipos.gestionar'], false, 'MANTENIMIENTO')
  assert.deepEqual(mantenimiento.map((g) => g.titulo), ['Principal', 'Mantenimiento', 'Reportar'])
  assert.deepEqual(mantenimiento[1].items.map((i) => i.titulo), ['Averías', 'Equipos'])
  assert.deepEqual(mantenimiento[2].items.map((i) => i.titulo), ['Reportar incidente'])
})

test('Mantenimiento lleva arriba las unidades de los clientes: sus OT, su reporte diario y sus requerimientos (A.3)', () => {
  const permisos = ['averias.atender', 'equipos.gestionar', 'equipos.asignar', 'equipos.ver', 'mantenimiento.ots', 'requerimientos.area', 'reporte_diario.registrar']
  const grupos = menuDe(permisos, false, 'MANTENIMIENTO')
  assert.deepEqual(grupos.map((g) => g.titulo), ['Principal', 'Unidades de clientes', 'Mantenimiento', 'Reportar'])
  assert.deepEqual(grupos[1].items.map((i) => [i.ruta, i.titulo]), [
    ['/mantenimiento', 'OT de mantenimiento'],
    ['/reportes-diarios', 'Reporte diario'],
    ['/requerimientos', 'Requerimientos'],
  ])
  assert.deepEqual(grupos[2].items.map((i) => i.titulo), ['Averías', 'Equipos'])
  // «RQ por unidad» es de los supervisores: sus unidades son las de fabricación.
  assert.ok(!rutas(grupos).includes('/requerimientos/unidades'))
  // Ningún ícono repetido en su menú.
  const iconos = grupos.flatMap((g) => g.items).map((i) => i.icono)
  assert.equal(new Set(iconos).size, iconos.length)
  assert.deepEqual(pestanasDe(permisos, false, 'MANTENIMIENTO').map((p) => [p.ruta, p.corto]), [
    ['/mantenimiento', 'OT'],
    ['/reportes-diarios', 'Reporte'],
    ['/averias', 'Averías'],
    ['/equipos', 'Equipos'],
  ])
  // Quien no es Mantenimiento no la ve aunque tenga los otros dos permisos.
  assert.ok(!rutas(menuDe(['requerimientos.area', 'reporte_diario.registrar'], false, 'SUPERVISOR')).includes('/mantenimiento'))
})

test('Calidad lleva sus inspecciones arriba y consulta los códigos y las OT sin montos', () => {
  const permisos = ['ordenes.listar', 'ordenes.ver', 'produccion.ver', 'calidad.inspeccionar', 'codigos_internos.seguimiento']
  const grupos = menuDe(permisos, false, 'CALIDAD')
  assert.deepEqual(rutas(grupos), ['/', '/calidad', '/seguimiento', '/ordenes', '/ssoma', '/averias'])
  assert.equal(grupos[0].items[1].titulo, 'Inspecciones de calidad')
  assert.deepEqual(pestanasDe(permisos, false, 'CALIDAD').map((p) => p.ruta), ['/calidad', '/seguimiento', '/'])
  // Con la causa de la garantía (A.2), como lo tiene el puesto: anota la causa en el teléfono.
  assert.deepEqual(pestanasDe([...permisos, 'garantias.causa'], false, 'CALIDAD').map((p) => p.ruta), ['/calidad', '/garantias', '/seguimiento', '/'])
  assert.ok(!rutasDeTrabajo(permisos, false, 'CALIDAD').has('/seguimiento'))
})

test('cada puesto de un área de la planta con menú propio ve lo que Calidad le observa, y la oficina no', () => {
  for (const [puesto, permisos] of [
    ['SUPERVISOR', ['reporte_diario.ver']],
    ['DISENO', ['diseno.codigos']],
    ['ALMACENERO', ['almacen.ver']],
  ]) {
    const menu = menuDe(permisos, false, puesto)
    assert.ok(rutas(menu).includes('/calidad'), puesto)
    assert.ok(menu.flatMap((g) => g.items).some((i) => i.titulo === 'Observaciones de calidad'), puesto)
    assert.ok(rutasDeTrabajo(permisos, false, puesto).has('/calidad'), `${puesto}: su globo cuenta lo que espera por el área`)
  }
  // El colaborador de Diseño, tampoco: su menú es solo su trabajo (2026-12-07).
  for (const puesto of ['TESORERIA', 'CONTABILIDAD', 'COMPRADOR', 'VENDEDOR', 'DISENO_COLABORADOR']) {
    assert.ok(!rutas(menuDe([], false, puesto)).includes('/calidad'), puesto)
  }
})

test('los reclamos de garantía: Ventas y Gerencia Comercial registran, Administración atiende, Calidad anota la causa; la oficina no', () => {
  const menu = (rol, permisos) => rutas(menuDe(permisos, false, rol))
  assert.deepEqual(menu('VENDEDOR', ['cotizaciones.crear', 'clientes.ver', 'garantias.registrar']).slice(-4), ['/carrocerias', '/garantias', '/ssoma', '/averias'])
  assert.ok(menu('GERENTE_COMERCIAL', ['cotizaciones.ver_pdf_comercial', 'clientes.ver', 'ordenes.listar', 'garantias.registrar']).includes('/garantias'))
  const administracion = menu('ADMINISTRACION', ['cotizaciones.ver_aprobadas', 'ordenes.listar', 'garantias.atender'])
  assert.equal(administracion[administracion.indexOf('/ordenes') + 1], '/garantias', 'Administración: justo después de las OT')
  // Calidad, arriba, junto a sus inspecciones: anotar la causa es su trabajo.
  const calidad = menuDe(['ordenes.listar', 'calidad.inspeccionar', 'garantias.causa'], false, 'CALIDAD')
  assert.deepEqual(rutas([calidad[0]]), ['/', '/calidad', '/garantias'])
  assert.ok(rutasDeTrabajo(['ordenes.listar', 'calidad.inspeccionar', 'garantias.causa'], false, 'CALIDAD').has('/garantias'))
  // Sin su permiso no sale: la entrada desaparece en vez de llevar a «Sin permiso».
  for (const puesto of ['TESORERIA', 'CONTABILIDAD', 'COMPRADOR', 'SUPERVISOR']) {
    assert.ok(!menu(puesto, ['reporte_diario.ver']).includes('/garantias'), puesto)
  }
  assert.ok(!menu('VENDEDOR', ['cotizaciones.crear']).includes('/garantias'))
})

test('los trámites: el Tramitador los lleva, Gerencia aprueba su anulación, Administración y Ventas los consultan; los demás no', () => {
  const menu = (rol, permisos) => rutas(menuDe(permisos, false, rol))
  // El Tramitador: su inicio, sus trámites y, como todos, lo que se reporta.
  // Con la documentación de las unidades y el reporte PRODUCE (entrega 9), junto a sus trámites.
  // Y el diseño de cada código (20261231100000), que solo pone él.
  assert.deepEqual(menu('TRAMITADOR', ['tramites.gestionar']), ['/', '/tramites', '/tramites/documentacion', '/tramites/disenos', '/tramites/produce', '/ssoma', '/averias'])
  assert.ok(!menu('GERENTE', GERENCIA).includes('/tramites/disenos'), 'Gerencia ve los diseños en Códigos internos')
  assert.deepEqual(pestanasDe(['tramites.gestionar'], false, 'TRAMITADOR').map((p) => p.ruta), ['/tramites', '/tramites/documentacion', '/tramites/produce', '/'])
  assert.ok(rutasDeTrabajo(['tramites.gestionar'], false, 'TRAMITADOR').has('/tramites'), 'su globo cuenta los vencidos')
  // Gerencia los consulta, pero aprueba la anulación: le cuentan como suyos.
  assert.ok(rutasDeTrabajo(GERENCIA, false, 'GERENTE').has('/tramites'), 'el globo de Gerencia cuenta las anulaciones por aprobar')
  // Administración los consulta: al final de sus «Consultas», que nacen plegadas.
  const administracion = menuDe(['cotizaciones.ver_aprobadas', 'ordenes.listar', 'clientes.ver', 'tramites.ver'], false, 'ADMINISTRACION')
  assert.deepEqual(rutas(administracion.filter((g) => g.titulo === 'Consultas')).slice(-4), ['/clientes', '/tramites', '/tramites/documentacion', '/tramites/produce'])
  // Contabilidad, tras su facturación: sube la factura de Metal Work de cada unidad.
  const contabilidad = rutas(menuDe(['contabilidad.facturar', 'adquisiciones.registrar'], false, 'CONTABILIDAD'))
  assert.equal(contabilidad[contabilidad.indexOf('/contabilidad/facturacion') + 1], '/tramites/documentacion')
  assert.ok(!contabilidad.includes('/tramites'), 'Contabilidad no lleva los trámites')
  assert.equal(administracion.find((g) => g.titulo === 'Consultas')?.pliegue, 'plegado')
  // Ventas y Gerencia Comercial, al final de lo suyo.
  assert.deepEqual(menu('VENDEDOR', ['cotizaciones.crear', 'clientes.ver', 'garantias.registrar', 'tramites.ver_de_unidades']).slice(-4), ['/garantias', '/tramites', '/ssoma', '/averias'])
  assert.ok(menu('GERENTE_COMERCIAL', ['cotizaciones.ver_pdf_comercial', 'clientes.ver', 'tramites.ver_de_unidades']).includes('/tramites'))
  // Sin su permiso no sale: la entrada desaparece en vez de llevar a «Sin permiso».
  for (const puesto of ['TESORERIA', 'CONTABILIDAD', 'COMPRADOR', 'SUPERVISOR', 'VENDEDOR']) {
    assert.ok(!menu(puesto, ['reporte_diario.ver']).includes('/tramites'), puesto)
    assert.ok(!menu(puesto, ['reporte_diario.ver']).includes('/tramites/documentacion'), puesto)
  }
})

test('los sueldos de la oficina: los deposita Tesorería, junto a la planilla diaria; Gerencia no abre cuánto gana cada uno', () => {
  const RUTA = '/tesoreria/sueldos-oficina'
  const permisos = ['tesoreria.registrar_pagos', 'tesoreria.caja', 'planilla_diaria.pagar']
  const tesoreria = rutas(menuDe(permisos, false, 'TESORERIA'))
  assert.equal(tesoreria[tesoreria.indexOf('/planilla-diaria') + 1], RUTA)
  assert.ok(rutasDeTrabajo(permisos, false, 'TESORERIA').has(RUTA), 'su globo cuenta los que esperan el pago')
  // Ni Gerencia, ni RR. HH. (los registra en «Pagos de la oficina»), ni quien no paga.
  assert.ok(!rutas(menuDe(GERENCIA, false, 'GERENTE')).includes(RUTA))
  assert.ok(!rutas(menuDe(['rrhh.personal'], false, 'RECURSOS_HUMANOS')).includes(RUTA))
  assert.ok(!rutas(menuDe(['tesoreria.caja'], false, 'TESORERIA')).includes(RUTA))
})

test('el gasto operativo: Gerencia y Administración ven todas las áreas, el supervisor y Mantenimiento la suya; los demás no', () => {
  const menu = (rol, permisos) => rutas(menuDe(permisos, false, rol))
  assert.ok(menu('GERENTE', [...GERENCIA, 'gasto_operativo.ver']).includes('/gasto-operativo'), 'Gerencia, en Contabilidad')
  assert.ok(menu('ADMINISTRACION', ['cotizaciones.ver_aprobadas', 'costos.ver', 'gasto_operativo.ver']).includes('/gasto-operativo'), 'Administración')
  const supervisor = menu('SUPERVISOR', ['reporte_diario.registrar', 'requerimientos.ver', 'requerimientos.area', 'gasto_operativo.area'])
  assert.equal(supervisor[supervisor.indexOf('/requerimientos') + 1], '/gasto-operativo', 'el supervisor, después de sus RQ')
  assert.ok(menu('MANTENIMIENTO', ['equipos.gestionar', 'gasto_operativo.area']).includes('/gasto-operativo'), 'Mantenimiento')
  // Sin su permiso no sale.
  for (const puesto of ['SUPERVISOR', 'ALMACENERO', 'TESORERIA', 'CONTABILIDAD', 'REQUERIMIENTOS']) {
    assert.ok(!menu(puesto, ['reporte_diario.registrar', 'requerimientos.ver', 'almacen.ver']).includes('/gasto-operativo'), puesto)
  }
})

test('el colaborador de Diseño ve solo su informe, las OT, sus requerimientos y el catálogo en consulta', () => {
  // Observaciones de los colaboradores de Diseño, lámina 1 (migración 20261207500000).
  const propios = ['diseno.preparar_informe', 'diseno.subir_pdf', 'ordenes.listar', 'ordenes.ver', 'requerimientos.emitir', 'requerimientos.ver', 'diseno.ver_materiales']
  const menu = menuDe(propios, false, 'DISENO_COLABORADOR')
  assert.deepEqual(
    menu.filter((g) => g.titulo !== 'Reportar').map((g) => [g.titulo, g.items.map((i) => i.ruta)]),
    [['Principal', ['/']], ['Diseño e Ingeniería', ['/diseno/informe-semanal', '/ordenes', '/requerimientos']], ['Consultas', ['/materiales']]],
  )
  assert.ok(menu.find((g) => g.items.some((i) => i.ruta === '/materiales'))?.consulta, 'el catálogo, solo para consultar')
  // Aunque la base le devolviera el permiso, Gestión de materiales y el stock no salen en su menú.
  const conMas = rutas(menuDe([...propios, 'diseno.materiales', 'almacen.stock'], false, 'DISENO_COLABORADOR'))
  for (const r of ['/diseno/materiales', '/almacen/stock', '/calidad', '/diseno/planos', '/diseno/etapas', '/diseno/dxf']) assert.ok(!conMas.includes(r), r)
  // El supervisor sigue entrando a su Gestión de materiales con `diseno.codigos`.
  assert.ok(rutas(menuDe(['diseno.codigos', 'diseno.planos'], false, 'DISENO')).includes('/diseno/materiales'))
})

test('las órdenes de trabajo: la Supervisión de área las consulta en un grupo propio; Almacén y Requerimientos no', () => {
  const menu = (rol, permisos) => menuDe(permisos, false, rol)
  const supervisor = menu('SUPERVISOR', ['reporte_diario.registrar', 'codigos_internos.area', 'ordenes.listar', 'ordenes.ver'])
  const consultas = supervisor.find((g) => g.titulo === 'Consultas')
  assert.deepEqual(consultas?.items.map((i) => i.ruta), ['/ordenes'], 'las OT, al final, en «Consultas»')
  assert.equal(consultas?.pliegue, 'plegado', 'es un grupo de consulta: nace plegado')
  // Sin el permiso de la base, la entrada desaparece en vez de llevar a «Sin permiso».
  assert.ok(!rutas(menu('SUPERVISOR', ['reporte_diario.registrar', 'codigos_internos.area'])).includes('/ordenes'))
  for (const puesto of ['ALMACENERO', 'REQUERIMIENTOS']) {
    assert.ok(!rutas(menu(puesto, ['almacen.ver', 'requerimientos.ver'])).includes('/ordenes'), puesto)
  }
})

test('el visto de lo que se pasa del metrado es trabajo de Requerimientos; Diseño y Gerencia lo consultan', () => {
  // Migración 20261203400000: `requerimientos.autorizar_metrado` pasa de Diseño a Requerimientos.
  const RQ = ['requerimientos.emitir', 'requerimientos.validar', 'requerimientos.ver', 'requerimientos.autorizar_metrado', 'almacen.stock', 'vehiculos.ver', 'codigos_internos.gasto']
  const requerimientos = menuDe(RQ, false, 'REQUERIMIENTOS')
  const grupo = requerimientos.find((g) => g.items.some((i) => i.ruta === '/requerimientos/metrado'))
  assert.equal(grupo?.titulo, 'Requerimientos', 'junto a sus RQ')
  assert.deepEqual(grupo?.items.map((i) => i.ruta).slice(0, 2), ['/requerimientos', '/requerimientos/metrado'])
  assert.ok(rutasDeTrabajo(RQ, false, 'REQUERIMIENTOS').has('/requerimientos/metrado'), 'su globo cuenta lo que espera su visto')
  assert.deepEqual(pestanasDe(RQ, false, 'REQUERIMIENTOS').map((p) => p.ruta).slice(0, 2), ['/requerimientos', '/requerimientos/metrado'], 'en el teléfono, al lado de sus RQ')
  // Sin el permiso de la base, la entrada desaparece en vez de llevar a «Sin permiso».
  assert.ok(!rutas(menuDe(RQ.filter((p) => p !== 'requerimientos.autorizar_metrado'), false, 'REQUERIMIENTOS')).includes('/requerimientos/metrado'))

  for (const puesto of ['DISENO', 'DISENO_LIDER']) {
    const DIS = ['diseno.codigos', 'diseno.planos', 'ordenes.listar', 'ordenes.ver', 'requerimientos.ver', 'requerimientos.ver_metrado', 'clientes.ver']
    const diseno = menuDe(DIS, false, puesto)
    assert.ok(!diseno.some((g) => g.titulo === 'Por autorizar'), `${puesto}: ya no tiene el grupo «Por autorizar»`)
    assert.equal(diseno.find((g) => g.items.some((i) => i.ruta === '/requerimientos/metrado'))?.titulo, 'Consultas', `${puesto}: lo consulta`)
    assert.ok(!pestanasDe(DIS, false, puesto).some((p) => p.ruta === '/requerimientos/metrado'), `${puesto}: no ocupa una pestaña del teléfono`)
    assert.ok(pestanasDe(DIS, false, puesto).some((p) => p.ruta === '/diseno/etapas'), `${puesto}: las etapas vuelven a su pestaña`)
    // Sin la consulta, no sale.
    assert.ok(!rutas(menuDe(DIS.filter((p) => p !== 'requerimientos.ver_metrado'), false, puesto)).includes('/requerimientos/metrado'), puesto)
  }

  const gerencia = menuDe(GERENCIA, false, 'GERENTE')
  const dondeGerencia = gerencia.find((g) => g.items.some((i) => i.ruta === '/requerimientos/metrado'))
  assert.equal(dondeGerencia?.titulo, 'Requerimientos', 'Gerencia lo consulta con lo de Requerimientos')
  assert.ok(dondeGerencia?.consulta)
  assert.ok(!rutasDeTrabajo(GERENCIA, false, 'GERENTE').has('/requerimientos/metrado'), 'a Gerencia no le cuenta pendientes')
})

test('el control de activos: Administración lo lleva, Tesorería paga, Contabilidad consulta; Almacén no lo ve', () => {
  const de = (permisos, rol) => rutas(menuDe(permisos, false, rol))
  assert.ok(menuDe(['activos.gestionar'], false, 'ADMINISTRACION').find((g) => g.titulo === 'Administración')?.items.some((i) => i.ruta === '/activos'))
  assert.ok(menuDe(['activos.pagar', 'activos.ver'], false, 'TESORERIA').find((g) => g.titulo === 'Tesorería')?.items.some((i) => i.ruta === '/activos'))
  assert.ok(menuDe(['activos.ver'], false, 'CONTABILIDAD').find((g) => g.titulo === 'Consultas')?.items.some((i) => i.ruta === '/activos'))
  assert.ok(!de(['almacen.ver'], 'ALMACEN').includes('/activos'))
  // Sin el permiso, el menú no la nombra aunque el puesto la tenga en su lista.
  assert.ok(!de([], 'TESORERIA').includes('/activos'))
})

test('«Entre áreas»: Gerencia la lleva en lo principal y es su trabajo; sin el permiso no sale, y el permiso solo no la cuelga en otro puesto', () => {
  // Sin `entre_areas.ver` (migración 20261220100000), el menú de Gerencia sigue como estaba.
  assert.ok(!rutas(menuDe(GERENCIA, false, 'GERENTE')).includes('/entre-areas'))

  const CON = [...GERENCIA, 'entre_areas.ver']
  const grupos = menuDe(CON, false, 'GERENTE')
  const principal = rutas(grupos.filter((g) => g.titulo === 'Principal'))
  assert.equal(principal.at(-1), '/entre-areas', 'va al final de «Principal», con los códigos y los resultados')
  assert.equal(rutas(grupos).filter((r) => r === '/entre-areas').length, 1, 'una sola vez')
  // Es su trabajo: el pendiente que deba su puesto le cuenta en el globo y en «Te toca».
  assert.ok(rutasDeTrabajo(CON, false, 'GERENTE').has('/entre-areas'))
  // No le quita una pestaña del teléfono a lo que aprueba todos los días.
  assert.deepEqual(pestanasDe(CON, false, 'GERENTE').map((p) => p.ruta), pestanasDe(GERENCIA, false, 'GERENTE').map((p) => p.ruta))
  // Los grupos y su pliegue no cambian: la entrada no abre un grupo nuevo.
  assert.deepEqual(grupos.map((g) => [g.titulo, g.pliegue]), menuDe(GERENCIA, false, 'GERENTE').map((g) => [g.titulo, g.pliegue]))

  // Los demás puestos llegan por «Te toca» o por el aviso: su menú no la nombra, tengan o no el permiso.
  for (const puesto of ['ADMINISTRACION', 'ALMACENERO', 'COMPRADOR', 'CONTABILIDAD', 'TESORERIA']) {
    assert.ok(!rutas(menuDe(['entre_areas.ver', 'compras.ver', 'almacen.ver'], false, puesto)).includes('/entre-areas'), puesto)
  }
  // Quien administra el sistema la tiene en su catálogo, como toda pantalla; el puesto sin menú propio, solo con el permiso.
  assert.ok(rutas(menuDe([], true, 'ADMIN')).includes('/entre-areas'))
  assert.ok(rutas(menuDe(['entre_areas.ver'], false, 'PUESTO_SIN_MENU')).includes('/entre-areas'))
  assert.ok(!rutas(menuDe(['compras.ver'], false, 'PUESTO_SIN_MENU')).includes('/entre-areas'))
})

test('«Reglas entre áreas»: en el catálogo del administrador; Gerencia llega desde «Entre áreas» y su menú no crece', () => {
  const RUTA = '/configuracion/reglas-entre-areas'
  // Quien administra el sistema las cambia: las tiene en su catálogo, en «Administración del sistema».
  const admin = menuDe([], true, 'ADMIN')
  assert.ok(rutas(admin.filter((g) => g.titulo === 'Administración del sistema')).includes(RUTA))
  // Gerencia las consulta con «Las reglas» de «Entre áreas»: su menú, que entra justo en el monitor, no suma una fila.
  const CON = [...GERENCIA, 'entre_areas.ver']
  assert.ok(!rutas(menuDe(CON, false, 'GERENTE')).includes(RUTA))
  // El puesto sin menú propio la ve solo con el permiso de «Entre áreas».
  assert.ok(rutas(menuDe(['entre_areas.ver'], false, 'PUESTO_SIN_MENU')).includes(RUTA))
  assert.ok(!rutas(menuDe(['configuracion.ver'], false, 'PUESTO_SIN_MENU')).includes(RUTA))
  // En el catálogo del administrador se marca a sí misma, no a «Configuración».
  assert.equal(rutaActiva(RUTA, rutas(admin)), RUTA)
})

test('«Mis órdenes de compra» es de quien compra para su área, no del administrador', () => {
  assert.ok(!rutas(menuDe([], true, 'ADMIN')).includes('/compras/mi-area'))
  assert.ok(rutas(menuDe([], true, 'ADMIN')).includes('/compras/ordenes'))
  assert.ok(rutas(menuDe(['compras.directa_area'], false, 'CONTABILIDAD')).includes('/compras/mi-area'))
})

test('un enlace a un documento se ofrece solo si cae en una pantalla del menú de quien mira', () => {
  // Los permisos de Logística y de Almacén en el banco el 2026-12-16 (`roles_permisos`).
  const LOGISTICA = ['adquisiciones.ver', 'almacen.stock', 'almacen.valorizar', 'compras.crear', 'compras.programar_recojo', 'compras.ver',
    'costos.registrar_gasto', 'evaluaciones.evaluar', 'ordenes.listar', 'ordenes.ver', 'proveedores.editar', 'proveedores.ver',
    'proveedores.ver_cuentas', 'requerimientos.ver']
  const ALMACEN = ['almacen.ajustar', 'almacen.despachar', 'almacen.prestar', 'almacen.recibir', 'almacen.ver', 'codigos_internos.seguimiento',
    'compras.ver', 'costos.registrar_gasto', 'equipos.asignar', 'equipos.ver', 'proveedores.ver', 'requerimientos.ver']
  const logistica = rutasDelMenu(LOGISTICA, false, 'COMPRADOR')
  const almacen = rutasDelMenu(ALMACEN, false, 'ALMACENERO')
  assert.ok(logistica.every((r) => !/[?#]/.test(r)), 'las rutas van sin búsqueda ni ancla')
  assert.equal(new Set(logistica).size, logistica.length, 'y sin repetir')

  // La OC se abre en «Órdenes de compra», que es de Logística: Almacén la ve en su propio control.
  const oc = '/compras/ordenes#oc-0b0e7a52-1c1f-4c3e-9a55-3f0a51b1a111'
  assert.ok(estaEnElMenu(oc, logistica))
  assert.ok(!estaEnElMenu(oc, almacen))
  // La ficha cuelga de su lista: quien tiene la lista llega a la ficha.
  assert.ok(estaEnElMenu('/averias/0b0e7a52-1c1f-4c3e-9a55-3f0a51b1a111', logistica))
  assert.ok(estaEnElMenu('/compras/servicios#os-0b0e7a52-1c1f-4c3e-9a55-3f0a51b1a111', logistica))
  // Tener el permiso no basta: Logística lee las OT y los RQ, pero los atiende en otras pantallas
  // («Atención de requerimiento»), y la lista de RQ y la de OT no están en su menú.
  assert.ok(!estaEnElMenu('/ordenes/0b0e7a52-1c1f-4c3e-9a55-3f0a51b1a111', logistica))
  assert.ok(!estaEnElMenu('/requerimientos?rq=0b0e7a52-1c1f-4c3e-9a55-3f0a51b1a111', logistica))
  assert.ok(estaEnElMenu('/requerimientos/atencion', logistica))
  // Una ruta que solo empieza igual no es la misma pantalla, y el Dashboard no abarca a las demás.
  assert.ok(!estaEnElMenu('/compras/ordenes-viejas', logistica))
  assert.ok(estaEnElMenu('/', almacen))
  assert.ok(!estaEnElMenu('/no-existe', almacen))
  // Gerencia consulta todas las áreas: llega a cada documento del tablero.
  const gerencia = rutasDelMenu([...GERENCIA, 'entre_areas.ver'], false, 'GERENTE')
  for (const destino of ['/compras/ordenes#oc-1', '/compras/servicios#os-1', '/requerimientos?rq=1', '/ordenes/1', '/reportes-diarios/1',
    '/averias/1', '/cotizaciones/pdf?q=9574-2026#1', '/codigos-internos/detalle?codigo=MW-0001']) {
    assert.ok(estaEnElMenu(destino, gerencia), destino)
  }
})

test('una fila de «Te toca» fuera del menú del puesto se nombra con el módulo del catálogo', () => {
  // Almacén no tiene «Entre áreas» en su menú, pero lo que hizo seguir se atiende ahí: la fila
  // del Dashboard la nombra con el título y el ícono del catálogo, con o sin ancla o búsqueda.
  const ALMACEN = ['almacen.ajustar', 'almacen.despachar', 'almacen.prestar', 'almacen.recibir', 'almacen.ver', 'codigos_internos.seguimiento',
    'compras.ver', 'costos.registrar_gasto', 'equipos.asignar', 'equipos.ver', 'proveedores.ver', 'requerimientos.ver']
  assert.ok(!rutasDelMenu(ALMACEN, false, 'ALMACENERO').includes('/entre-areas'))
  for (const ruta of ['/entre-areas', '/entre-areas#hiciste-seguir', '/entre-areas?ver=detenidos']) {
    const modulo = moduloDelCatalogo(ruta)
    assert.equal(modulo?.titulo, 'Entre áreas', ruta)
    assert.equal(modulo?.ruta, '/entre-areas', ruta)
    assert.ok(modulo?.icono, `${ruta}: con su ícono`)
  }
  // Solo nombra: no suma la pantalla al menú de nadie.
  assert.ok(!rutasDeTrabajo(ALMACEN, false, 'ALMACENERO').has('/entre-areas'))
  // Una dirección que el catálogo no conoce no se inventa, ni la que solo empieza igual.
  assert.equal(moduloDelCatalogo('/no-existe'), null)
  assert.equal(moduloDelCatalogo('/entre-areas-viejas'), null)
  assert.equal(moduloDelCatalogo('/entre-areas/otra'), null)
})
