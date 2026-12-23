import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DIAS_HABILES_DETENIDO,
  SIN_PUESTO,
  agruparPorArea,
  claveDeArea,
  deQuien,
  filasDelArea,
  estaDetenida,
  juntarPartes,
  loQueDetiene,
  loQueEsperaLaOt,
  loQueSeOyeDelResponsable,
  nombrarPlanos,
  planosPorRecibir,
  plegarLoQueEsperaDetras,
  quienPuede,
  resumirTablero,
  rutaDelDocumento,
  rutaDelPendiente,
  unificadorDeAreas,
} from './entre-areas.ts'

const ROLES = [
  { codigo: 'ADMIN', nombre: 'Administrador' },
  { codigo: 'COMPRADOR', nombre: 'Compras' },
  { codigo: 'VENDEDOR', nombre: 'Agente de Ventas' },
  { codigo: 'SUPERVISOR', nombre: 'Supervisor' },
  { codigo: 'CALIDAD', nombre: 'Control de calidad' },
  { codigo: 'JEFE_PRODUCCION', nombre: 'Jefe de producción' },
  { codigo: 'JEFE_TALLER', nombre: 'Jefe de maestranza' },
  { codigo: 'ADMINISTRACION', nombre: 'Administración' },
]

const cuenta = (puesto, rol, area = null, activa = true) => ({ puesto, rol, area, activa })

const CUENTAS = [
  cuenta('Gerencia', 'ADMIN'),
  cuenta('Comprador', 'COMPRADOR', 'Logística'),
  cuenta('Ejecutiva comercial', 'VENDEDOR', 'Gerencia Comercial'),
  cuenta('Supervisor de producción', 'SUPERVISOR', 'Producción'),
  cuenta('Supervisora de acabados', 'SUPERVISOR', 'Acabados'),
  cuenta('Inspectora de calidad', 'CALIDAD', 'Calidad'),
  // El mismo cargo en dos roles: no se adivina de cuál es.
  cuenta('Asistente', 'ADMINISTRACION', 'Administración'),
  cuenta('Asistente', 'COMPRADOR', 'Logística'),
]

const fila = (mas = {}) => ({
  id: 'x',
  tipo: 'ORDEN_COMPRA',
  que: 'OC-0001-MW',
  detalle: null,
  codigo: null,
  tiene: 'Gerencia',
  comoLoDice: null,
  espera: null,
  desde: null,
  dias: null,
  habiles: null,
  ruta: null,
  detiene: [],
  sinCuenta: false,
  siguio: null,
  ...mas,
})

test('lo que el recorrido ya dice como área se queda igual', () => {
  const unificar = unificadorDeAreas(CUENTAS, ROLES)
  assert.deepEqual(unificar('Logística'), { tiene: 'Logística', comoLoDice: null })
  assert.deepEqual(unificar('Gerencia y Recursos Humanos'), { tiene: 'Gerencia y Recursos Humanos', comoLoDice: null })
  // El administrador lleva «Gerencia» de cargo: no cambia lo que es Gerencia.
  assert.deepEqual(unificar('Gerencia'), { tiene: 'Gerencia', comoLoDice: null })
  // El recorrido lo escribe en minúscula; en el título de un grupo va con mayúscula.
  assert.deepEqual(unificar('el proveedor'), { tiene: 'El proveedor', comoLoDice: null })
  // El nombre de un área que no es puesto de nadie.
  assert.deepEqual(unificar('Producción'), { tiene: 'Producción', comoLoDice: null })
})

test('el puesto de quien registró el documento pasa al área de su rol', () => {
  const unificar = unificadorDeAreas(CUENTAS, ROLES)
  assert.deepEqual(unificar('Comprador'), { tiene: 'Logística', comoLoDice: 'Comprador' })
  assert.deepEqual(unificar('  ejecutiva   comercial '), { tiene: 'Ventas', comoLoDice: 'ejecutiva comercial' })
  // La cuenta sin cargo se nombra por su rol.
  assert.deepEqual(unificar('Compras'), { tiene: 'Logística', comoLoDice: 'Compras' })
  assert.deepEqual(unificar('Agente de Ventas'), { tiene: 'Ventas', comoLoDice: 'Agente de Ventas' })
})

test('la supervisión se nombra por su área', () => {
  const unificar = unificadorDeAreas(CUENTAS, ROLES)
  assert.deepEqual(unificar('Supervisor de producción'), { tiene: 'Producción', comoLoDice: 'Supervisor de producción' })
  assert.deepEqual(unificar('Supervisora de acabados'), { tiene: 'Acabados', comoLoDice: 'Supervisora de acabados' })
  // Sin cargo no se sabe de qué área es: la del documento, y si tampoco, «Supervisión».
  assert.deepEqual(unificar('Supervisor', 'Maestranza'), { tiene: 'Maestranza', comoLoDice: 'Supervisor' })
  assert.deepEqual(unificar('Supervisor'), { tiene: 'Supervisión', comoLoDice: 'Supervisor' })
})

test('lo que no nombra el área toma la del documento', () => {
  const unificar = unificadorDeAreas(CUENTAS, ROLES)
  assert.deepEqual(unificar('El área que lo pidió', 'Producción'), { tiene: 'Producción', comoLoDice: null })
  assert.deepEqual(unificar('Quien lo pidió', 'Maestranza'), { tiene: 'Maestranza', comoLoDice: null })
  assert.deepEqual(unificar('Quien lo pidió'), { tiene: 'El área que lo pidió', comoLoDice: null })
  assert.deepEqual(unificar('Supervisión', 'Acabados'), { tiene: 'Acabados', comoLoDice: null })
  // La avería sin la cuenta de quien la reportó: se dice quién puede confirmarla.
  assert.deepEqual(unificar('Responsable del área o Mantenimiento', 'Producción'), {
    tiene: 'Producción',
    comoLoDice: 'Responsable del área o Mantenimiento',
  })
  assert.deepEqual(unificar('Responsable del área o Mantenimiento'), {
    tiene: 'Mantenimiento',
    comoLoDice: 'Responsable del área o Mantenimiento',
  })
})

test('lo que no se sabe no se adivina', () => {
  const unificar = unificadorDeAreas(CUENTAS, ROLES)
  // Un rol sin área propia se queda con su puesto.
  assert.deepEqual(unificar('Inspectora de calidad'), { tiene: 'Inspectora de calidad', comoLoDice: null })
  // El mismo cargo en dos roles.
  assert.deepEqual(unificar('Asistente'), { tiene: 'Asistente', comoLoDice: null })
  // Un puesto que ya no lleva ninguna cuenta.
  assert.deepEqual(unificar('Jefe de planta'), { tiene: 'Jefe de planta', comoLoDice: null })
  assert.deepEqual(unificar(null), { tiene: SIN_PUESTO, comoLoDice: null })
  assert.deepEqual(unificar('   '), { tiene: SIN_PUESTO, comoLoDice: null })
})

test('quién puede dar un paso: los roles con el permiso y con cuenta activa', () => {
  const cuentas = [cuenta('Administración', 'ADMINISTRACION'), cuenta('Jefe', 'JEFE_TALLER', null, false)]
  assert.deepEqual(quienPuede(['ADMINISTRACION', 'JEFE_TALLER'], ROLES, cuentas), { nombre: 'Administración', sinCuenta: false })
  // Nadie con cuenta activa: se nombran igual, y se dice.
  assert.deepEqual(quienPuede(['JEFE_PRODUCCION', 'JEFE_TALLER'], ROLES, cuentas), {
    nombre: 'Jefe de producción y Jefe de maestranza',
    sinCuenta: true,
  })
  // El administrador entra a todo: no es quien lo hace.
  assert.deepEqual(quienPuede(['ADMIN'], ROLES, [cuenta('Gerencia', 'ADMIN')]), { nombre: 'Ningún puesto', sinCuenta: true })
  assert.deepEqual(quienPuede([], ROLES, cuentas), { nombre: 'Ningún puesto', sinCuenta: true })
})

const PUEDE = {
  iniciar: { nombre: 'Jefe de producción y Jefe de maestranza', sinCuenta: true },
  entregar: { nombre: 'Administración', sinCuenta: false },
}
const etapa = (inicio, fin, creadaEn, actualizadaEn = null) => ({ inicio, fin, creadaEn, actualizadaEn })
const ot = (mas = {}) => ({ estado: 'APROBADA', planManual: true, creadaEn: '2026-12-01T15:00:00Z', terminadaEn: null, etapas: [], ...mas })

test('la OT aprobada sin etapas espera a Diseño desde que se creó', () => {
  assert.deepEqual(loQueEsperaLaOt(ot(), PUEDE), {
    tiene: 'Diseño',
    espera: 'Define las etapas de la OT: sin ellas el taller no puede empezar.',
    desde: '2026-12-01T15:00:00Z',
    sinCuenta: false,
  })
})

test('la OT con etapas sin fecha espera a Administración desde la última etapa', () => {
  const espera = loQueEsperaLaOt(
    ot({ etapas: [etapa('2026-12-05', '2026-12-08', '2026-12-02T15:00:00Z'), etapa(null, null, '2026-12-03T16:00:00Z')] }),
    PUEDE,
  )
  assert.equal(espera?.tiene, 'Administración')
  assert.equal(espera?.desde, '2026-12-03T16:00:00Z')
  // Con solo el inicio sigue faltando.
  assert.equal(loQueEsperaLaOt(ot({ etapas: [etapa('2026-12-05', null, '2026-12-02T15:00:00Z')] }), PUEDE)?.tiene, 'Administración')
})

test('la OT con el plan completo espera a quien puede iniciarla, y dice si nadie puede', () => {
  const lista = ot({
    estado: 'PROGRAMADA',
    etapas: [etapa('2026-12-05', '2026-12-08', '2026-12-02T15:00:00Z', '2026-12-04T10:00:00Z'), etapa('2026-12-09', '2026-12-10', '2026-12-02T15:00:00Z')],
  })
  assert.deepEqual(loQueEsperaLaOt(lista, PUEDE), {
    tiene: 'Jefe de producción y Jefe de maestranza',
    espera: 'La pasa a «En proceso» para que el taller empiece.',
    desde: '2026-12-04T10:00:00Z',
    sinCuenta: true,
  })
  // La que no lleva plan manual no espera ni a Diseño ni a Administración.
  assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE)?.tiene, 'Jefe de producción y Jefe de maestranza')
  assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE)?.desde, '2026-12-01T15:00:00Z')
})

test('la OT terminada espera el acta; la que está en el taller no espera a otra área', () => {
  assert.deepEqual(loQueEsperaLaOt(ot({ estado: 'TERMINADA', terminadaEn: '2026-12-10T12:00:00-05:00' }), PUEDE), {
    tiene: 'Administración',
    espera: 'Registra el acta de conformidad.',
    desde: '2026-12-10T12:00:00-05:00',
    sinCuenta: false,
  })
  for (const estado of ['BORRADOR', 'EN_PROCESO', 'PAUSADA', 'ENTREGADA', 'FACTURADA', 'ANULADA']) {
    assert.equal(loQueEsperaLaOt(ot({ estado }), PUEDE), null, estado)
  }
})

const SOLA = { estado: 'SE_QUITA', inicio: 'SE_QUITA' }

test('con el estado saliendo de lo registrado, la OT aprobada espera el primer registro del taller y no a un puesto sin cuenta', () => {
  // Sin etapas y con plan manual: ya no espera a Diseño, porque la regla de las etapas está quitada.
  assert.deepEqual(loQueEsperaLaOt(ot(), PUEDE, SOLA), {
    tiene: 'Supervisión',
    espera: 'Registra su primer avance: con eso la OT se inicia sola.',
    desde: '2026-12-01T15:00:00Z',
    sinCuenta: false,
  })
  // Programada y con fechas en sus etapas: igual, y desde que se creó (las fechas ya no la detenían).
  const lista = ot({ estado: 'PROGRAMADA', etapas: [etapa('2026-12-05', '2026-12-08', '2026-12-02T15:00:00Z', '2026-12-04T10:00:00Z')] })
  assert.equal(loQueEsperaLaOt(lista, PUEDE, SOLA)?.tiene, 'Supervisión')
  assert.equal(loQueEsperaLaOt(lista, PUEDE, SOLA)?.desde, '2026-12-01T15:00:00Z')
  assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE, SOLA)?.tiene, 'Supervisión')
})

test('si la regla de las etapas sigue frenando, la OT espera a Diseño y a Administración antes que al taller', () => {
  const frenaElPlan = { estado: 'SE_QUITA', inicio: 'FRENA' }
  assert.deepEqual(loQueEsperaLaOt(ot(), PUEDE, frenaElPlan), {
    tiene: 'Diseño',
    espera: 'Define las etapas de la OT: sin ellas la OT no se inicia sola.',
    desde: '2026-12-01T15:00:00Z',
    sinCuenta: false,
  })
  const sinFechas = ot({ etapas: [etapa(null, null, '2026-12-03T16:00:00Z')] })
  assert.equal(loQueEsperaLaOt(sinFechas, PUEDE, frenaElPlan)?.tiene, 'Administración')
  assert.equal(loQueEsperaLaOt(sinFechas, PUEDE, frenaElPlan)?.espera, 'Pone inicio y fin a todas las etapas de la OT: sin eso la OT no se inicia sola.')
  // Con el plan completo, al taller, desde la última fecha puesta.
  const lista = ot({ etapas: [etapa('2026-12-05', '2026-12-08', '2026-12-02T15:00:00Z', '2026-12-04T10:00:00Z')] })
  assert.equal(loQueEsperaLaOt(lista, PUEDE, frenaElPlan)?.tiene, 'Supervisión')
  assert.equal(loQueEsperaLaOt(lista, PUEDE, frenaElPlan)?.desde, '2026-12-04T10:00:00Z')
  // Una OT sin plan manual no espera a ninguno de los dos.
  assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE, frenaElPlan)?.tiene, 'Supervisión')
})

test('con el permiso del estado frenando, la OT sigue esperando a quien la pasa a «En proceso»', () => {
  // Con las dos reglas frenando, o sin poder leerlas, todo como antes de la entrega 2.
  for (const reglas of [{ estado: 'FRENA', inicio: 'FRENA' }, { estado: null, inicio: null }, null]) {
    assert.equal(loQueEsperaLaOt(ot(), PUEDE, reglas)?.tiene, 'Diseño')
    assert.equal(loQueEsperaLaOt(ot(), PUEDE, reglas)?.espera, 'Define las etapas de la OT: sin ellas el taller no puede empezar.')
    assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE, reglas)?.tiene, 'Jefe de producción y Jefe de maestranza')
  }
  // «Avisa» o «Espera» no es «Se quita»: sin sesión la base no la mueve, así que sigue esperando a una persona.
  assert.equal(loQueEsperaLaOt(ot({ planManual: false }), PUEDE, { estado: 'AVISA', inicio: 'SE_QUITA' })?.tiene, 'Jefe de producción y Jefe de maestranza')
  // Solo la regla de las etapas quitada: va directo a quien la inicia, sin pasar por Diseño.
  assert.deepEqual(loQueEsperaLaOt(ot(), PUEDE, { estado: 'FRENA', inicio: 'SE_QUITA' }), {
    tiene: 'Jefe de producción y Jefe de maestranza',
    espera: 'La pasa a «En proceso» para que el taller empiece.',
    desde: '2026-12-01T15:00:00Z',
    sinCuenta: true,
  })
})

test('la OT que ya salió de la planta sin su acta la espera quien la registra; con acta, nadie', () => {
  const salio = ot({ estado: 'ENTREGADA', terminadaEn: '2026-12-10T12:00:00-05:00', estadoDesde: '2026-12-12T09:30:00-05:00', sinActa: true })
  for (const reglas of [SOLA, null]) {
    assert.deepEqual(loQueEsperaLaOt(salio, PUEDE, reglas), {
      tiene: 'Administración',
      espera: 'Registra el acta de conformidad: la unidad ya salió de la planta.',
      desde: '2026-12-12T09:30:00-05:00',
      sinCuenta: false,
    })
  }
  // La entregada de antes de la entrega 2 no trae desde cuándo: se toma cuándo terminó.
  assert.equal(loQueEsperaLaOt({ ...salio, estadoDesde: null }, PUEDE, SOLA)?.desde, '2026-12-10T12:00:00-05:00')
  assert.equal(loQueEsperaLaOt({ ...salio, sinActa: false }, PUEDE, SOLA), null)
  // La terminada espera el acta igual, con las reglas en cualquier modo.
  assert.equal(loQueEsperaLaOt(ot({ estado: 'TERMINADA', terminadaEn: '2026-12-10T12:00:00-05:00' }), PUEDE, SOLA)?.espera, 'Registra el acta de conformidad.')
  for (const estado of ['BORRADOR', 'EN_PROCESO', 'PAUSADA', 'FACTURADA', 'ANULADA']) {
    assert.equal(loQueEsperaLaOt(ot({ estado }), PUEDE, SOLA), null, estado)
  }
})

test('la garantía y el mantenimiento, terminados o entregados, no esperan la liberación ni el acta', () => {
  const CON_QUIEN_LIBERA = { ...PUEDE, liberar: { nombre: 'Administración, Gerencia y Tesorería', sinCuenta: false } }
  const terminada = ot({ estado: 'TERMINADA', terminadaEn: '2026-12-10T12:00:00-05:00', liberada: false, soloCambiaDeEstado: true })
  const salio = ot({ estado: 'ENTREGADA', terminadaEn: '2026-12-10T12:00:00-05:00', estadoDesde: '2026-12-12T09:30:00-05:00', sinActa: true, liberada: false, soloCambiaDeEstado: true })
  for (const reglas of [SOLA, null]) {
    assert.equal(loQueEsperaLaOt(terminada, CON_QUIEN_LIBERA, reglas), null)
    assert.equal(loQueEsperaLaOt(salio, CON_QUIEN_LIBERA, reglas), null)
    // Tampoco con la liberación dada: el acta no se le pide.
    assert.equal(loQueEsperaLaOt({ ...salio, liberada: true, liberadaEn: '2026-12-14T08:00:00-05:00' }, CON_QUIEN_LIBERA, reglas), null)
  }
  // Sin empezar sí espera, como cualquier OT: el primer registro del taller la inicia.
  assert.equal(loQueEsperaLaOt(ot({ planManual: false, soloCambiaDeEstado: true }), PUEDE, SOLA)?.tiene, 'Supervisión')
  // Y la que no es de esos tipos sigue esperando su liberación.
  assert.equal(loQueEsperaLaOt({ ...terminada, soloCambiaDeEstado: false }, CON_QUIEN_LIBERA, SOLA)?.tiene, 'Tesorería')
})

test('mientras falte la liberación de Tesorería, la OT que espera su acta la tiene Tesorería', () => {
  const CON_QUIEN_LIBERA = { ...PUEDE, liberar: { nombre: 'Administración, Gerencia y Tesorería', sinCuenta: false } }
  // Terminada y sin liberar: el acta no entra todavía, así que no se le pide a quien la registra.
  const terminada = ot({ estado: 'TERMINADA', terminadaEn: '2026-12-10T12:00:00-05:00', liberada: false })
  assert.deepEqual(loQueEsperaLaOt(terminada, CON_QUIEN_LIBERA, SOLA), {
    tiene: 'Tesorería',
    espera: 'Libera la salida de la unidad: sin la liberación el acta de conformidad no se registra.',
    desde: '2026-12-10T12:00:00-05:00',
    sinCuenta: false,
  })
  // La que ya salió de la planta sin acta y sin liberación: lo mismo, y se dice que ya salió.
  const salio = ot({ estado: 'ENTREGADA', terminadaEn: '2026-12-10T12:00:00-05:00', estadoDesde: '2026-12-12T09:30:00-05:00', sinActa: true, liberada: false })
  for (const reglas of [SOLA, null]) {
    assert.deepEqual(loQueEsperaLaOt(salio, CON_QUIEN_LIBERA, reglas), {
      tiene: 'Tesorería',
      espera: 'Libera la salida: la unidad ya salió de la planta, y sin la liberación el acta de conformidad no se registra.',
      desde: '2026-12-12T09:30:00-05:00',
      sinCuenta: false,
    })
  }
  // Si nadie con cuenta puede liberar, se dice; sin saber quién libera, no se afirma.
  assert.equal(loQueEsperaLaOt(salio, { ...PUEDE, liberar: { nombre: 'Tesorería', sinCuenta: true } }, SOLA)?.sinCuenta, true)
  assert.equal(loQueEsperaLaOt(salio, PUEDE, SOLA)?.sinCuenta, false)
  // Liberada: la tiene quien registra el acta, desde la liberación, que es desde cuando puede.
  const liberada = { ...salio, liberada: true, liberadaEn: '2026-12-14T08:00:00-05:00' }
  assert.deepEqual(loQueEsperaLaOt(liberada, CON_QUIEN_LIBERA, SOLA), {
    tiene: 'Administración',
    espera: 'Registra el acta de conformidad: la unidad ya salió de la planta.',
    desde: '2026-12-14T08:00:00-05:00',
    sinCuenta: false,
  })
  // Liberada antes de salir (lo de siempre): espera desde que salió, no desde la liberación.
  assert.equal(loQueEsperaLaOt({ ...liberada, liberadaEn: '2026-12-11T08:00:00-05:00' }, CON_QUIEN_LIBERA, SOLA)?.desde, '2026-12-12T09:30:00-05:00')
  assert.equal(
    loQueEsperaLaOt({ ...terminada, liberada: true, liberadaEn: '2026-12-11T08:00:00-05:00' }, CON_QUIEN_LIBERA, SOLA)?.desde,
    '2026-12-11T08:00:00-05:00',
  )
  // Su acta se anuló: vuelve a faltar desde ese día, no desde que la unidad salió.
  assert.equal(loQueEsperaLaOt({ ...liberada, actaAnuladaEn: '2026-12-20T10:00:00-05:00' }, CON_QUIEN_LIBERA, SOLA)?.desde, '2026-12-20T10:00:00-05:00')
  // Sin el dato de la liberación (no se pudo leer, o no se pidió) no se afirma que falta.
  assert.equal(loQueEsperaLaOt({ ...salio, liberada: null }, CON_QUIEN_LIBERA, SOLA)?.tiene, 'Administración')
  assert.equal(loQueEsperaLaOt({ ...salio, liberada: undefined }, CON_QUIEN_LIBERA, SOLA)?.tiene, 'Administración')
  // Con su acta, la entregada no espera a nadie, liberada o no.
  assert.equal(loQueEsperaLaOt({ ...salio, sinActa: false }, CON_QUIEN_LIBERA, SOLA), null)
})

test('los planos sin recibir se juntan por área y código', () => {
  const grupos = planosPorRecibir([
    { codigo: 'A/1', numero: 'P-10', area: 'Maestranza', subidoEn: '2026-12-05T15:00:00Z' },
    { codigo: 'A/1', numero: 'P-2', area: 'Maestranza', subidoEn: '2026-12-03T15:00:00Z' },
    { codigo: 'A/1', numero: 'P-1', area: 'Producción', subidoEn: null },
    { codigo: 'B/2', numero: 'P-1', area: 'Maestranza', subidoEn: '2026-12-04T15:00:00Z' },
  ])
  assert.deepEqual(grupos, [
    // Los números en su orden (2 antes que 10) y la espera desde el más antiguo.
    { area: 'Maestranza', codigo: 'A/1', numeros: ['P-2', 'P-10'], desde: '2026-12-03T15:00:00Z' },
    { area: 'Producción', codigo: 'A/1', numeros: ['P-1'], desde: null },
    { area: 'Maestranza', codigo: 'B/2', numeros: ['P-1'], desde: '2026-12-04T15:00:00Z' },
  ])
})

test('los planos se nombran sin llenar la fila', () => {
  assert.equal(nombrarPlanos(['P-01']), '1 plano sin recibir: P-01')
  assert.equal(nombrarPlanos(['P-01', 'P-02', 'P-03']), '3 planos sin recibir: P-01, P-02 y P-03')
  assert.equal(nombrarPlanos(['P-01', 'P-02', 'P-03', 'P-04', 'P-05']), '5 planos sin recibir: P-01, P-02, P-03 y 2 más')
  // El plano sin número se cuenta, no se nombra.
  assert.equal(nombrarPlanos(['', '']), '2 planos sin recibir')
})

test('cada documento de un pendiente abre su pantalla', () => {
  assert.equal(rutaDelDocumento('ORDEN_COMPRA', 'abc', 'OC-0001-MW', null), '/compras/ordenes#oc-abc')
  assert.equal(rutaDelDocumento('ORDEN_SERVICIO', 'abc', null, null), '/compras/servicios#os-abc')
  assert.equal(rutaDelDocumento('REQUERIMIENTO', 'abc', null, null), '/requerimientos?rq=abc')
  assert.equal(rutaDelDocumento('ORDEN_TRABAJO', 'abc', null, null), '/ordenes/abc')
  assert.equal(rutaDelDocumento('VEHICULO', 'abc', 'Vehículo de placa ABC123', null), '/vehiculos#vehiculo-abc')
  assert.equal(rutaDelDocumento('AVERIA', 'abc', 'Equipo «Compresora»', null), '/averias/abc')
  assert.equal(rutaDelDocumento('MATERIAL', 'abc', 'Pintura epóxica', null), '/materiales?ver=unidad&buscar=Pintura+ep%C3%B3xica')
  assert.equal(rutaDelDocumento('COTIZACION', 'abc', '9583-2026', null), '/cotizaciones/pdf?q=9583-2026#abc')
  assert.equal(rutaDelDocumento('RECLAMO_GARANTIA', 'abc', 'Reclamo RG-0001-2026 · CLIENTE', null), '/garantias/abc')
  // Un documento que el tablero todavía no conoce: a su código; sin código, a ningún lado.
  assert.equal(rutaDelDocumento('GUIA', 'abc', null, 'FUL_CM/43'), '/codigos-internos/detalle?codigo=FUL_CM%2F43')
  assert.equal(rutaDelDocumento('GUIA', 'abc', null, null), null)
  // El pendiente abre donde se da su paso (entrega 4): Atención y Compras de Almacén.
  assert.equal(rutaDelPendiente('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', 'abc', 'RQ-0001-2026', null), '/requerimientos/atencion#rq-abc')
  assert.equal(rutaDelPendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIAL', 'abc', 'Pintura', null), '/almacen/compras?vista=pendientes')
  assert.equal(rutaDelPendiente('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', 'abc', 'RQ-0001-2026', null), '/requerimientos?rq=abc')
  // Quien está por confirmar (entrega 5): RR. HH. la confirma en su bandeja de Personal.
  assert.equal(rutaDelPendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'PERSONA', 'abc', 'Pérez Luis', null), '/rrhh/personal#por-confirmar')
  assert.equal(rutaDelPendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'PERSONA', 'abc', null, 'MW-001'), '/rrhh/personal#por-confirmar')
  // La etapa del área (reglas 9 y 10): al código en Tiempos de entrega, en su etapa.
  assert.equal(
    rutaDelPendiente('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'ETAPA', 'e1', '«Habilitado» de MW/1', 'MW/1'),
    '/rrhh/tiempos-de-entrega/codigo?codigo=MW%2F1#etapa-e1',
  )
  assert.equal(rutaDelPendiente('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'ETAPA', 'e1', null, null), '/rrhh/tiempos-de-entrega')
  // La factura antes de la OT (entrega 6A): Administración carga la OT de su cotización.
  assert.equal(
    rutaDelPendiente('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', 'f1', 'Factura E001-58 · cotización 9583-2026', null),
    '/cotizaciones/pdf?q=9583-2026',
  )
  assert.equal(rutaDelPendiente('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', 'f1', null, null), '/cotizaciones/pdf')
  // Reglas 4 y 5 (entrega 6B): Diseño confirma en Unidades; la causa anotada antes, a la ficha del reclamo.
  assert.equal(rutaDelPendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'RECLAMO_GARANTIA', 'r1', 'Reclamo RG-0001-2026 · CLIENTE', null), '/unidades#reclamo-r1')
  assert.equal(rutaDelPendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'RECLAMO_GARANTIA', 'r1', 'Reclamo RG-0001-2026 · OT 9588-2026', null), '/garantias/r1')
})

test('detenido es dos días hábiles o más, y sin días no se afirma', () => {
  assert.equal(DIAS_HABILES_DETENIDO, 2)
  assert.equal(estaDetenida({ habiles: 1 }), false)
  assert.equal(estaDetenida({ habiles: 2 }), true)
  assert.equal(estaDetenida({ habiles: null }), false)
})

test('el RQ que espera lo mismo que su OC se anota en la OC', () => {
  const filas = [
    fila({ id: 'oc', que: 'OC-0001-MW', tiene: 'Gerencia' }),
    fila({ id: 'guia', que: 'OC-0001-MW', tiene: 'Contabilidad' }),
    fila({ id: 'rq1', tipo: 'REQUERIMIENTO', que: 'RQ-0011-2026', tiene: 'Gerencia', dependeDe: 'OC-0001-MW' }),
    fila({ id: 'rq2', tipo: 'REQUERIMIENTO', que: 'RQ-0012-2026', tiene: 'Gerencia', dependeDe: 'OC-0001-MW' }),
    // Su OC no está en el tablero: se queda como fila.
    fila({ id: 'rq3', tipo: 'REQUERIMIENTO', que: 'RQ-0013-2026', tiene: 'Gerencia', dependeDe: 'OC-0009-MW' }),
    // La OC está, pero la tiene otro: se queda como fila.
    fila({ id: 'rq4', tipo: 'REQUERIMIENTO', que: 'RQ-0014-2026', tiene: 'Logística', dependeDe: 'OC-0001-MW' }),
    // No depende de ninguna compra.
    fila({ id: 'rq5', tipo: 'REQUERIMIENTO', que: 'RQ-0015-2026', tiene: 'Almacén' }),
  ]
  const plegadas = plegarLoQueEsperaDetras(filas)
  assert.deepEqual(plegadas.map((f) => f.id), ['oc', 'guia', 'rq3', 'rq4', 'rq5'])
  assert.deepEqual(plegadas[0].detiene, ['RQ-0011-2026', 'RQ-0012-2026'])
  assert.deepEqual(plegadas[1].detiene, [])
  // No toca lo que recibió.
  assert.deepEqual(filas[0].detiene, [])
  assert.equal(loQueDetiene(plegadas[0].detiene), 'Detrás esperan RQ-0011-2026 y RQ-0012-2026.')
  assert.equal(loQueDetiene(['RQ-0011-2026']), 'Detrás espera RQ-0011-2026.')
  assert.equal(loQueDetiene([]), null)
})

test('las áreas van de la que más lleva detenida a la que menos, y sus filas de la más antigua a la más nueva', () => {
  const areas = agruparPorArea([
    fila({ id: 'a', que: 'OC-0002-MW', tiene: 'Logística', desde: '2026-12-10T15:00:00Z', dias: 6, habiles: 4 }),
    fila({ id: 'b', que: 'OC-0001-MW', tiene: 'Logística', desde: '2026-12-01T15:00:00Z', dias: 15, habiles: 11 }),
    fila({ id: 'c', que: 'OC-0003-MW', tiene: 'Logística', desde: null }),
    fila({ id: 'd', que: 'Cotización 1', tiene: 'Gerencia', desde: '2026-12-15T15:00:00Z', dias: 1, habiles: 1 }),
    fila({ id: 'e', que: 'OT 1', tiene: 'Jefe de taller', desde: '2026-11-20T15:00:00Z', dias: 26, habiles: 18, sinCuenta: true }),
  ])
  assert.deepEqual(areas.map((a) => a.nombre), ['Jefe de taller', 'Logística', 'Gerencia'])
  assert.deepEqual(areas[1].filas.map((f) => f.id), ['b', 'a', 'c'])
  assert.deepEqual(
    areas.map((a) => [a.clave, a.masAntiguo, a.detenidos, a.sinCuenta]),
    [
      ['area-jefe-de-taller', 26, 1, true],
      ['area-logistica', 15, 2, false],
      ['area-gerencia', 1, 0, false],
    ],
  )
  assert.deepEqual(
    { ...resumirTablero(areas), masAntigua: resumirTablero(areas).masAntigua?.id },
    { total: 5, detenidos: 3, masAntigua: 'e' },
  )
  assert.deepEqual(resumirTablero([]), { total: 0, detenidos: 0, masAntigua: null })
})

test('el ancla de un área no lleva tildes ni espacios, y no se repite', () => {
  assert.equal(claveDeArea('Conductor de Logística'), 'area-conductor-de-logistica')
  assert.equal(claveDeArea('Gerencia y Recursos Humanos'), 'area-gerencia-y-recursos-humanos')
  assert.equal(claveDeArea('¿?'), 'area-sin-nombre')
  const areas = agruparPorArea([fila({ id: 'a', tiene: 'Diseño' }), fila({ id: 'b', tiene: 'Diseno' })])
  assert.deepEqual(areas.map((a) => a.clave).sort(), ['area-diseno', 'area-diseno-2'])
})

test('lo que sitúa un documento se junta con « · », y el punto propio de una parte no la parte en dos', () => {
  assert.equal(juntarPartes(['ACEROS DEL SUR', 'Para Almacén']), 'ACEROS DEL SUR · Para Almacén')
  assert.equal(juntarPartes([null, '  ', undefined]), null)
  assert.equal(juntarPartes([' Supervisión de Producción ', null]), 'Supervisión de Producción')
  // La pantalla parte el detalle por « · » para pintarlo: la razón social que ya trae uno sigue siendo una parte.
  const junto = juntarPartes(['FIERROS · PERNOS S.A.C.', 'Para Maestranza'])
  assert.deepEqual(junto.split(' · '), ['FIERROS\u00a0·\u00a0PERNOS S.A.C.', 'Para Maestranza'])
  // Y se lee igual: el espacio pegado se ve como un espacio.
  assert.equal(junto.replaceAll('\u00a0', ' '), 'FIERROS · PERNOS S.A.C. · Para Maestranza')
})

test('el responsable detrás de «de» lleva su artículo en minúscula, y «de el» se junta', () => {
  assert.equal(deQuien('Logística'), 'de Logística')
  assert.equal(deQuien('El proveedor'), 'del proveedor')
  assert.equal(deQuien('  El área que lo pidió '), 'del área que lo pidió')
  assert.equal(deQuien('Los supervisores'), 'de los supervisores')
  assert.equal(deQuien('La jefatura de taller'), 'de la jefatura de taller')
  // Un nombre que solo empieza con esas letras no es un artículo.
  assert.equal(deQuien('Elaboración de planos'), 'de Elaboración de planos')
  assert.equal(deQuien('Jefe de maestranza y Jefe de producción'), 'de Jefe de maestranza y Jefe de producción')
})

test('el renglón del resumen se oye como una frase: quién, cuántos y desde cuándo espera el más antiguo', () => {
  assert.equal(
    loQueSeOyeDelResponsable({ nombre: 'Contabilidad', sinCuenta: false, masAntiguo: 49, cantidad: 7 }),
    'Contabilidad: 7 pendientes; el más antiguo espera desde hace 49 días',
  )
  // Con uno solo no hay «más antiguo», y hoy no es «hace 0 días».
  assert.equal(loQueSeOyeDelResponsable({ nombre: 'Almacén', sinCuenta: false, masAntiguo: 0, cantidad: 1 }), 'Almacén: 1 pendiente; espera desde hoy')
  assert.equal(loQueSeOyeDelResponsable({ nombre: 'Logística', sinCuenta: false, masAntiguo: 1, cantidad: 3 }), 'Logística: 3 pendientes; el más antiguo espera desde hace 1 día')
  // El puesto sin cuenta lo dice junto a su nombre, antes de la cuenta.
  assert.equal(
    loQueSeOyeDelResponsable({ nombre: 'Jefe de maestranza y Jefe de producción', sinCuenta: true, masAntiguo: 0, cantidad: 1 }),
    'Jefe de maestranza y Jefe de producción, sin cuenta activa: 1 pendiente; espera desde hoy',
  )
  // Sin días contados no inventa desde cuándo.
  assert.equal(loQueSeOyeDelResponsable({ nombre: ' El proveedor ', sinCuenta: false, masAntiguo: null, cantidad: 2 }), 'El proveedor: 2 pendientes')
})

test('las filas de un responsable se toman como las junta el tablero: sin mirar mayúsculas ni espacios de más', () => {
  const filas = [
    fila({ id: 'a', tiene: 'Logística' }),
    fila({ id: 'b', tiene: 'Almacén' }),
    fila({ id: 'c', tiene: ' logística ' }),
    fila({ id: 'd', tiene: 'Conductor de Logística' }),
  ]
  assert.deepEqual(filasDelArea(filas, 'Logística').map((f) => f.id), ['a', 'c'])
  assert.deepEqual(filasDelArea(filas, 'Conductor  de  logística').map((f) => f.id), ['d'])
  assert.deepEqual(filasDelArea(filas, 'Gerencia'), [])
  // Y son las mismas que le tocan a su tarjeta.
  const deLogistica = agruparPorArea(filas).find((a) => a.nombre === 'Logística')
  assert.deepEqual(filasDelArea(filas, deLogistica.nombre).map((f) => f.id).sort(), deLogistica.filas.map((f) => f.id).sort())
})
