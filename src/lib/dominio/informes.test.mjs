import test from 'node:test'
import assert from 'node:assert/strict'

import { menuDe } from '../navegacion.ts'
import {
  JEFE_DE_AREA,
  atrasoEnPalabras,
  diasEntre,
  faltaParaEnviar,
  leerResultado,
  logroDelArea,
  logroDelObjetivo,
  plazoEnPalabras,
} from './informes.ts'

test('el logro de un objetivo es el gemelo de logro_del_objetivo', () => {
  assert.equal(logroDelObjetivo(76, 95, 'MAS'), 80)
  assert.equal(logroDelObjetivo(120, 95, 'MAS'), 100)
  assert.equal(logroDelObjetivo(0, 95, 'MAS'), 0)
  assert.equal(logroDelObjetivo(3, 0, 'MAS'), 100)
  assert.equal(logroDelObjetivo(1, 2, 'MENOS'), 100)
  assert.equal(logroDelObjetivo(2, 2, 'MENOS'), 100)
  assert.equal(logroDelObjetivo(4, 2, 'MENOS'), 50)
  assert.equal(logroDelObjetivo(5, 0, 'MENOS'), 0)
  assert.equal(logroDelObjetivo(2, 3, 'MAS'), 66.67)
  assert.equal(logroDelObjetivo(null, 2, 'MENOS'), null)
})

test('el logro del área pondera cada objetivo por su peso, y sin todos no hay', () => {
  // (80 × 60 + 50 × 40) / 100 = 68: lo mismo que da el check 512 en la base.
  assert.equal(logroDelArea([{ logro: 80, peso: 60 }, { logro: 50, peso: 40 }]), 68)
  // Pesos que no suman 100 se ponderan igual sobre lo que suman.
  assert.equal(logroDelArea([{ logro: 100, peso: 30 }, { logro: 40, peso: 30 }]), 70)
  assert.equal(logroDelArea([{ logro: 80, peso: 60 }, { logro: null, peso: 40 }]), null)
  assert.equal(logroDelArea([]), null)
})

test('el plazo y el atraso se dicen en palabras', () => {
  assert.equal(diasEntre('2027-01-01', '2027-01-05'), 4)
  assert.deepEqual(plazoEnPalabras('2027-01-05', '2026-12-01'), { texto: 'Vence en 35 días', tono: 'neutro' })
  assert.deepEqual(plazoEnPalabras('2027-01-05', '2027-01-04'), { texto: 'Vence en 1 día', tono: 'aviso' })
  assert.deepEqual(plazoEnPalabras('2027-01-05', '2027-01-05'), { texto: 'Vence hoy', tono: 'aviso' })
  assert.deepEqual(plazoEnPalabras('2027-01-05', '2027-01-08'), { texto: 'Venció hace 3 días', tono: 'peligro' })
  assert.equal(atrasoEnPalabras(0), 'A tiempo')
  assert.equal(atrasoEnPalabras(null), 'A tiempo')
  assert.equal(atrasoEnPalabras(1), '1 día de atraso')
  assert.equal(atrasoEnPalabras(3), '3 días de atraso')
})

test('lo que falta para enviar sigue el orden de informe_mensual_enviar', () => {
  const renglones = [
    { tipo: 'OBJETIVO', descripcion: 'A', resultado: null, cumplimiento: null, comentario: null },
    { tipo: 'FUNCION', descripcion: 'B', resultado: null, cumplimiento: 'PARCIAL', comentario: '  ' },
    { tipo: 'FUNCION', descripcion: 'C', resultado: null, cumplimiento: null, comentario: null },
  ]
  assert.deepEqual(faltaParaEnviar(renglones, 'corto'), [
    'El resultado de 1 objetivo',
    'Decir si se cumplió 1 función',
    'Por qué 1 función no se cumplió del todo',
    'El plan del mes siguiente',
  ])
  const completo = [
    { tipo: 'OBJETIVO', descripcion: 'A', resultado: 0, cumplimiento: null, comentario: null },
    { tipo: 'FUNCION', descripcion: 'B', resultado: null, cumplimiento: 'NO_CUMPLIDA', comentario: 'Faltó personal' },
    { tipo: 'FUNCION', descripcion: 'C', resultado: null, cumplimiento: 'CUMPLIDA', comentario: null },
  ]
  assert.deepEqual(faltaParaEnviar(completo, 'Conteo cada quincena'), [])
  assert.deepEqual(faltaParaEnviar([], 'Conteo cada quincena'), ['Recursos Humanos todavía no registra funciones ni objetivos que rijan este mes'])
})

test('el resultado se lee con coma o punto y hasta dos decimales', () => {
  assert.equal(leerResultado(''), null)
  assert.equal(leerResultado(' 76 '), 76)
  assert.equal(leerResultado('12,5'), 12.5)
  assert.equal(leerResultado('0.25'), 0.25)
  assert.equal(leerResultado('-1'), 'no-es-numero')
  assert.equal(leerResultado('1.234'), 'no-es-numero')
  assert.equal(leerResultado('muchos'), 'no-es-numero')
})

test('«Mi informe mensual» sale solo a quien es jefe de un área, en cualquier puesto, también si es administrador', () => {
  const rutas = (permisos, esAdmin, rol) => menuDe(permisos, esAdmin, rol).flatMap((g) => g.items.map((i) => i.ruta))
  assert.ok(rutas(['almacen.ver', JEFE_DE_AREA], false, 'ALMACENERO').includes('/mi-informe'))
  assert.ok(!rutas(['almacen.ver'], false, 'ALMACENERO').includes('/mi-informe'))
  assert.ok(rutas(['compras.crear', JEFE_DE_AREA], false, 'LOGISTICA').includes('/mi-informe'))
  assert.ok(!rutas([], true, 'ADMIN').includes('/mi-informe'))
  assert.ok(rutas([JEFE_DE_AREA], true, 'ADMIN').includes('/mi-informe'))
  // «Informes del mes»: RR. HH. en su trabajo, Gerencia en su consulta; un jefe, no.
  assert.ok(rutas(['rrhh.objetivos', 'rrhh.personal'], false, 'RECURSOS_HUMANOS').includes('/rrhh/informes'))
  assert.ok(rutas(['rrhh.objetivos_ver', 'asistencia.ver'], false, 'GERENTE').includes('/rrhh/informes'))
  assert.ok(!rutas(['almacen.ver', JEFE_DE_AREA], false, 'ALMACENERO').includes('/rrhh/informes'))
})
