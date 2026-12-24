import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// `planilla-diaria.ts` importa `@/lib/format`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { avisoDeReemplazo, avisoSinRegla, comoQuedaronLasExtras, desdeCuandoRigen, montoExtras, montoOrdinarias, pedidoDeExtras, porElDescanso, porQueSinTaller, recargosDelDia, vigenciaDeLasReglas } =
  await import('./planilla-diaria.ts')

test('un domingo o un feriado son 8 horas y se dice cuál', () => {
  assert.equal(porElDescanso('2026-11-08', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2026-12-08', 8, 'feriado'), 'por feriado')
  assert.equal(porElDescanso('2026-01-31', 8, 'feriado'), 'por feriado') // fin de mes que no es febrero
  assert.equal(porElDescanso('2026-11-14', 8, 'día sin taller'), 'por día sin taller')
  assert.equal(porElDescanso('2026-12-08', 8, null), 'por descanso') // el feriado se quitó después de pagarlo
})

test('un sábado que la empresa no abre no se llama feriado', () => {
  assert.equal(porQueSinTaller('2026-11-14', false), 'día sin taller')
  assert.equal(porQueSinTaller('2026-11-08', false), 'domingo')
  assert.equal(porQueSinTaller('2026-11-08', true), 'domingo')
  assert.equal(porQueSinTaller('2026-12-08', true), 'feriado')
})

test('el último día de febrero dice que completa el mes', () => {
  assert.equal(porElDescanso('2023-02-28', 16, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2027-02-28', 24, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2027-02-28', 16, 'domingo'), 'para completar los 30 días de febrero') // el domingo ya se pagó
  assert.equal(porElDescanso('2027-02-28', 8, 'domingo'), 'por domingo') // no estuvo todo el mes
  assert.equal(porElDescanso('2027-02-21', 8, 'domingo'), 'por domingo')
})

test('en un bisiesto lo que falta son 8 horas, el día 29', () => {
  assert.equal(porElDescanso('2028-02-29', 8, null), 'para completar los 30 días de febrero') // martes de taller
  assert.equal(porElDescanso('2032-02-29', 8, 'domingo'), 'por domingo')
  assert.equal(porElDescanso('2032-02-29', 16, 'domingo'), 'por domingo y para completar los 30 días de febrero')
  assert.equal(porElDescanso('2028-02-28', 8, 'feriado'), 'por feriado')
})

test('cómo quedó cada jornada decidida: la última que vale, y con qué estaba esperando', () => {
  const d = (hora, horas, decision, anulado_en = null, fecha = '2026-12-01') => ({
    trabajador_id: 'a', fecha, horas, horas_tramo1: Math.min(horas, 2), horas_tramo2: Math.max(horas - 2, 0), decision,
    creado_en: `2026-12-02T${hora}:00+00:00`, anulado_en: anulado_en && `2026-12-02T${anulado_en}:00+00:00`,
  })
  const de = (...suyas) => comoQuedaronLasExtras(suyas).get('a-2026-12-01')
  assert.equal(comoQuedaronLasExtras([]).size, 0)
  // Decidida una vez: esperaba sin nada decidido ni anulado.
  assert.deepEqual(de(d('10:00', 2, 'PAGAR')), { anuladas: 0, quedo: { estado: 'PAGAR', pedido: '0:0', muestra: '2|2|0' } })
  // Anulada y sin decidir otra vez: no dice «se pagan».
  assert.deepEqual(de(d('10:00', 2, 'PAGAR', '11:00')), { anuladas: 1, quedo: { estado: '' } })
  // Anulada y decidida otra vez, en cualquier orden de lectura.
  const otraVez = { anuladas: 1, quedo: { estado: 'RESERVAR', pedido: '0:1', muestra: '3|2|1' } }
  assert.deepEqual(de(d('10:00', 2, 'PAGAR', '11:00'), d('12:00', 3, 'RESERVAR')), otraVez)
  assert.deepEqual(de(d('12:00', 3, 'RESERVAR'), d('10:00', 2, 'PAGAR', '11:00')), otraVez)
  // La primera se anula después de decidir las que se sumaron: entonces todavía contaba.
  assert.deepEqual(de(d('10:00', 2.1, 'PAGAR', '13:00'), d('12:00', 1, 'PAGAR')).quedo.pedido, '2.1:0')
  assert.equal(pedidoDeExtras(0.1 + 0.2, 0), '0.3:0')
  // Cada día es otra jornada.
  assert.equal(comoQuedaronLasExtras([d('10:00', 2, 'PAGAR'), d('10:00', 2, 'PAGAR', null, '2026-12-02')]).size, 2)
})

test('a quien faltó, con la regla por días, se le dice que es la parte de los días que fue', () => {
  assert.equal(porElDescanso('2026-11-08', 4, 'domingo'), 'por domingo, según los días que fue')
  assert.equal(porElDescanso('2026-12-08', 6.67, 'feriado'), 'por feriado, según los días que fue')
  // El último día de febrero suma lo que falta para los 30 días.
  assert.equal(porElDescanso('2027-02-28', 20, 'domingo'), 'por domingo y para completar los 30 días de febrero')
})

test('las horas ordinarias de un domingo llevan el recargo de la regla', () => {
  assert.equal(montoOrdinarias(10, 8), 80)
  assert.equal(montoOrdinarias(10, 8, 100), 160)
  assert.equal(montoOrdinarias(7.5, 3.5, 25), 32.81)
})

test('las extras de un domingo llevan el mayor de los dos recargos, no los dos', () => {
  const ley = { horas_tramo1: 2, recargo_tramo1: 25, recargo_tramo2: 35 }
  assert.deepEqual(recargosDelDia(ley, 0), ley)
  assert.deepEqual(recargosDelDia(ley, 30), { horas_tramo1: 2, recargo_tramo1: 30, recargo_tramo2: 35 })
  assert.deepEqual(recargosDelDia(ley, 100), { horas_tramo1: 2, recargo_tramo1: 100, recargo_tramo2: 100 })
  assert.equal(montoExtras(10, 2, 1, recargosDelDia(ley, 100)), 60)
})

test('cada regla guardada rige hasta el día antes de la que se guardó después', () => {
  // De la última guardada a la primera, como las da la base.
  const vigencia = vigenciaDeLasReglas([{ rige_desde: '2027-01-01' }, { rige_desde: '2026-12-15' }, { rige_desde: '2026-12-01' }])
  assert.deepEqual(vigencia, [
    { rige_desde: '2027-01-01', hasta: null, reemplazada: false },
    { rige_desde: '2026-12-15', hasta: '2026-12-31', reemplazada: false },
    { rige_desde: '2026-12-01', hasta: '2026-12-14', reemplazada: false },
  ])
  assert.deepEqual(vigenciaDeLasReglas([]), [])
})

test('la que se guardó después con la misma fecha o una anterior la reemplaza entera', () => {
  const vigencia = vigenciaDeLasReglas([
    { rige_desde: '2026-12-10' },
    { rige_desde: '2027-01-01' }, // iba a regir desde enero, y ya no
    { rige_desde: '2026-12-10' }, // la misma fecha
    { rige_desde: '2026-12-01' },
  ])
  assert.deepEqual(
    vigencia.map((v) => [v.rige_desde, v.hasta, v.reemplazada]),
    [
      ['2026-12-10', null, false],
      ['2027-01-01', null, true],
      ['2026-12-10', null, true],
      ['2026-12-01', '2026-12-09', false],
    ],
  )
})

test('el domingo sin regla dice qué se puede hacer: ponerla, adelantarla o, si ya se pagó hasta después, anular antes', () => {
  assert.match(avisoSinRegla({ dias: ['2026-12-20'], reglasDesde: null, ultimoPagado: null }), /hasta que pongas el que confirme el contador, en$/)
  assert.match(avisoSinRegla({ dias: ['2026-12-20'], reglasDesde: '2027-01-01', ultimoPagado: '2026-12-13' }), /recién desde el 01\/01\/2027\. Si les toca, guárdalas desde antes en$/)
  // Validado tarde: la base ya no acepta una regla para ese día, así que no se pide.
  for (const reglasDesde of [null, '2027-01-01'])
    assert.match(avisoSinRegla({ dias: ['2026-12-13'], reglasDesde, ultimoPagado: '2026-12-13' }), /ya pagan hasta el 13\/12\/2026.*primero hay que anular esas planillas/)
  // Con uno que sí se alcanza, vale pedirla.
  assert.match(avisoSinRegla({ dias: ['2026-12-13', '2026-12-20'], reglasDesde: null, ultimoPagado: '2026-12-13' }), /contador, en$/)
})

test('avisan a cuáles reemplazan, también a las que rigen hoy', () => {
  const guardadas = ['2027-01-15', '2026-12-01', '2026-11-01']
  const con = (desde) => avisoDeReemplazo(desde, guardadas, '2026-12-23')
  assert.equal(con(''), null)
  assert.equal(con('2027-01-16'), null)
  assert.equal(con('2027-01-15'), 'Reemplazan a las que iban a regir desde el 15/01/2027.')
  assert.equal(con('2026-12-10'), 'Reemplazan a las que iban a regir desde el 15/01/2027. Lo que falta enviar desde el 10/12/2026 se paga con estas.')
  assert.equal(
    con('2026-11-15'),
    'Reemplazan a las que rigen desde el 01/12/2026 y a las que iban a regir desde el 15/01/2027. Lo que falta enviar desde el 15/11/2026 se paga con estas.',
  )
  assert.match(con('2026-11-01'), /^Reemplazan a las que rigen desde el 01\/11\/2026, a las que rigen desde el 01\/12\/2026 y a las que iban/)
})

test('proponen regir desde el 1 del mes, o desde el día siguiente al último pagado', () => {
  assert.equal(desdeCuandoRigen('2026-12-23', null), '2026-12-01')
  assert.equal(desdeCuandoRigen('2026-12-23', '2026-11-28'), '2026-12-01')
  assert.equal(desdeCuandoRigen('2026-12-23', '2026-11-30'), '2026-12-01')
  assert.equal(desdeCuandoRigen('2026-12-23', '2026-12-12'), '2026-12-13')
  assert.equal(desdeCuandoRigen('2026-12-31', '2026-12-31'), '2027-01-01')
})
