import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// El módulo importa `@/lib/format` y `@/lib/dominio/…`: el alias es de Next, y aquí se resuelve a mano.
registerHooks({
  resolve: (ruta, contexto, siguiente) =>
    siguiente(ruta.startsWith('@/') ? new URL(`../../${ruta.slice(2)}.ts`, import.meta.url).href : ruta, contexto),
})
const { areasSinSuPlano, puntosDeDiseno, resumenDeLoQueFalta, tienePlanoVencido } = await import('./lo-que-debe-diseno.ts')

const compromiso = (area, areaNombre, situacion) => ({
  area, areaNombre, situacion, tieneEtapa: true, etapa: 'Habilitado', comprometido: '2026-11-18', entregadoEn: null, dias: 35, porVencer: false,
})
const debe = (planos, mtz, prd) => ({
  codigo: 'SR-101', tieneOt: true, fichaEn: null, fichaMedidasEn: null, fichaVistasEn: null,
  planos, planosEn: planos > 0 ? '2026-11-10T15:00:00Z' : null, materiales: 0, materialesEn: null, etapas: 0, etapasEn: null, dxf: 0, dxfEn: null,
  compromisos: [compromiso('MTZ', 'Maestranza', mtz), compromiso('PRD', 'Producción', prd)],
})
const planos = (d, areas) => puntosDeDiseno(d, areas).find((p) => p.clave === 'planos')

test('con un plano cargado y otro vencido, el punto Planos no va hecho y dice cuál falta', () => {
  const p = planos(debe(1, 'TARDE', 'VENCIDO'))
  assert.equal(p.hecho, false)
  assert.match(p.detalle, /^1 vigente desde el .*; falta el de Producción$/)
  assert.equal(p.falta, 'plano de Producción')
})

test('lo que todavía no vence también falta; lo que no tiene fecha, no', () => {
  assert.equal(planos(debe(1, 'A_TIEMPO', 'PENDIENTE')).hecho, false)
  assert.equal(planos(debe(1, 'A_TIEMPO', 'SIN_FECHA')).hecho, true)
  assert.equal(planos(debe(2, 'TARDE', 'ENTREGADO_SIN_FECHA')).hecho, true)
})

test('con uno cargado para otra área y los dos por entregar, se nombran los dos', () => {
  const p = planos(debe(1, 'VENCIDO', 'PENDIENTE'))
  assert.match(p.detalle, /; faltan los de Maestranza y de Producción$/)
  assert.equal(p.falta, 'planos de Maestranza y de Producción')
})

test('sin ninguno cargado sigue diciendo que no hay, y no cuál falta', () => {
  const p = planos(debe(0, 'VENCIDO', 'PENDIENTE'))
  assert.deepEqual([p.hecho, p.detalle, p.falta], [false, 'Ninguno cargado', undefined])
  assert.equal(planos(undefined).hecho, false)
})

test('al supervisor se le mide solo el plano de su área', () => {
  const d = debe(1, 'A_TIEMPO', 'VENCIDO')
  assert.equal(planos(d, ['MTZ']).hecho, true)
  assert.equal(planos(d, ['PRD']).hecho, false)
  assert.deepEqual(areasSinSuPlano(d, ['MTZ']), [])
  assert.deepEqual(areasSinSuPlano(d), ['Producción'])
})

test('el resumen nombra el plano que falta y no dice que Diseño no entregó nada', () => {
  assert.equal(resumenDeLoQueFalta(puntosDeDiseno(debe(1, 'A_TIEMPO', 'VENCIDO'))), 'Falta: ficha técnica, plano de Producción, materiales y DXF')
  assert.equal(resumenDeLoQueFalta(puntosDeDiseno(debe(0, 'SIN_FECHA', 'SIN_FECHA'))), 'Diseño todavía no entregó ninguno de los cuatro puntos')
})

test('un plano vencido es solo el que pasó su día', () => {
  assert.equal(tienePlanoVencido(debe(1, 'TARDE', 'VENCIDO')), true)
  assert.equal(tienePlanoVencido(debe(1, 'TARDE', 'PENDIENTE')), false)
  assert.equal(tienePlanoVencido(undefined), false)
})
