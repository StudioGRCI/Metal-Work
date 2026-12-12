import test from 'node:test'
import assert from 'node:assert/strict'
import { calcularIndicadores, etiquetaDelPeriodo, mesesDelPeriodo, periodoDeIndicadores, SIN_AREA } from './indicadores-rrhh.ts'

const personas = [
  { id: 'a', nombre: 'Rojas, Ana', cargo: 'Soldadora', area: 'Maestranza', activo: true },
  { id: 'b', nombre: 'Pérez, Beto', cargo: 'Pintor', area: 'Acabados', activo: true },
  { id: 'c', nombre: 'Quispe, Carla', cargo: null, area: null, activo: true },
  { id: 'd', nombre: 'Luna, Dante', cargo: 'Armador', area: 'Maestranza', activo: false },
  { id: 'e', nombre: 'Soto, Eva', cargo: 'Armadora', area: 'Maestranza', activo: false },
]

// Cada cifra se cuenta a mano: lo anulado no entra en ningún lado, y quien está
// de baja cuenta solo si tuvo algo en el periodo.
test('los indicadores cuentan por persona y por área sin lo anulado', () => {
  const r = calcularIndicadores({
    personas,
    tardanzas: [
      { trabajador_id: 'a', tardanzas: 2, minutos: 25 },
      { trabajador_id: 'a', tardanzas: 1, minutos: 5 }, // otro mes del año
      { trabajador_id: 'b', tardanzas: 0, minutos: 0 },
      { trabajador_id: 'd', tardanzas: 1, minutos: 12 },
    ],
    permisos: [
      { trabajador_id: 'a', horas: 0.1, por_justificar: 0.1, anulado: false },
      { trabajador_id: 'a', horas: 0.2, por_justificar: 0, anulado: false },
      { trabajador_id: 'b', horas: 4, por_justificar: 4, anulado: true },
      { trabajador_id: 'c', horas: 2, por_justificar: 1.5, anulado: false },
    ],
    faltas: [
      { trabajador_id: 'b', anulada: false },
      { trabajador_id: 'b', anulada: true },
      { trabajador_id: 'c', anulada: false },
    ],
  })

  const de = (id) => r.porPersona.find((p) => p.id === id)
  assert.deepEqual(
    { t: de('a').tardanzas, m: de('a').minutos, p: de('a').permisos, h: de('a').horasDePermiso, j: de('a').horasPorJustificar, f: de('a').faltas },
    { t: 3, m: 30, p: 2, h: 0.3, j: 0.1, f: 0 },
  )
  assert.equal(de('b').permisos, 0, 'el permiso anulado no cuenta')
  assert.equal(de('b').faltas, 1, 'la falta anulada no cuenta')
  assert.equal(de('d').tardanzas, 1, 'quien está de baja y tuvo algo, cuenta')
  assert.equal(de('e'), undefined, 'quien está de baja y no tuvo nada, no cuenta')

  // Primero quien tiene más faltas, después más tardanzas, minutos y permisos.
  assert.deepEqual(r.porPersona.map((p) => p.id), ['c', 'b', 'a', 'd'], 'a igual falta y tardanzas, más permisos primero')

  const area = (n) => r.porArea.find((a) => a.area === n)
  assert.deepEqual(
    { personas: area('Maestranza').personas, con: area('Maestranza').conAlguna, t: area('Maestranza').tardanzas, h: area('Maestranza').horasDePermiso },
    { personas: 2, con: 2, t: 4, h: 0.3 },
  )
  assert.equal(area(SIN_AREA).horasPorJustificar, 1.5)
  assert.deepEqual(
    { personas: r.total.personas, con: r.total.conAlguna, t: r.total.tardanzas, m: r.total.minutos, p: r.total.permisos, f: r.total.faltas },
    { personas: 4, con: 4, t: 4, m: 42, p: 3, f: 2 },
  )
})

test('lo de alguien sin ficha a la vista sale igual, sin área', () => {
  const r = calcularIndicadores({ personas: [], tardanzas: [{ trabajador_id: 'x', tardanzas: 1, minutos: 3 }], permisos: [], faltas: [] })
  assert.equal(r.porPersona.length, 1)
  assert.equal(r.porArea[0].area, SIN_AREA)
})

test('el periodo de los indicadores: mes, año, y nada fuera de lo que hay', () => {
  const hoy = '2026-12-12'
  assert.deepEqual(periodoDeIndicadores('2026-03', hoy), { anio: '2026', mes: '03', valor: '2026-03' })
  assert.deepEqual(periodoDeIndicadores('2026', hoy), { anio: '2026', mes: '', valor: '2026' })
  for (const malo of ['2027', '2027-01', '2025-12', '2026-13', '2026-1', '', null, 'x']) {
    assert.equal(periodoDeIndicadores(malo, hoy).valor, '2026-12', String(malo))
  }
  assert.deepEqual(mesesDelPeriodo({ anio: '2026', mes: '' }, '2026-03-05'), ['2026-01', '2026-02', '2026-03'])
  assert.deepEqual(mesesDelPeriodo({ anio: '2025', mes: '' }, '2026-03-05').length, 12)
  assert.deepEqual(mesesDelPeriodo({ anio: '2026', mes: '09' }, hoy), ['2026-09'])
  assert.equal(etiquetaDelPeriodo({ anio: '2026', mes: '09' }, ['2026-09']), 'Setiembre de 2026')
  assert.equal(etiquetaDelPeriodo({ anio: '2026', mes: '' }, ['2026-01', '2026-02', '2026-03']), 'Año 2026 (enero a marzo)')
})
