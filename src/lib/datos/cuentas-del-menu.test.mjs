import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

import { TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO } from '../dominio/estado-de-la-ot.ts'
import { ESTADOS_ACTIVOS_OT } from '../dominio/estados.ts'
import { ESTADOS_CON_ALGO_POR_ENTREGAR } from '../dominio/plazo-rq.ts'

/*
 * El menú pide sus cuentas a una sola función de la base (`cuentas_de_mi_puesto`).
 * Dos trabajos que la redefinan a la vez se pisan sin aviso: la última migración
 * manda, y la cuenta que agregó la otra saldría con «!». Aquí se cruza lo que la
 * aplicación pide con lo que la última migración contesta.
 */
const raiz = new URL('../../../', import.meta.url)
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8')

const conLaFuncion = readdirSync(new URL('supabase/migrations/', raiz))
  .sort()
  .filter((archivo) => /create or replace function public\.cuentas_de_mi_puesto\(/.test(leer(`supabase/migrations/${archivo}`)))
const sql = leer(`supabase/migrations/${conLaFuncion.at(-1)}`)
const contesta = [...sql.matchAll(/^ {6}when '([a-z_]+)' then$/gm)].map((m) => m[1])

const tipos = leer('src/lib/datos/cuentas-del-menu.ts')
const declara = [...tipos.slice(tipos.indexOf('export type CuentasDelMenu = {'), tipos.indexOf('export type CuentaDelMenu')).matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1])

const menu = leer('src/lib/datos/pendientes-globales.ts')
const pide = new Set([
  ...[...menu.matchAll(/\.\.\.de\('([a-z_]+)'/g)].map((m) => m[1]),
  ...[...menu.matchAll(/lee: (?:\w+ \? )?(\[[^\n]*\])/g)].flatMap((m) => [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])),
])

const ordenadas = (lista) => [...lista].sort()

test('cada cuenta que la aplicación conoce la contesta la última migración de la función, y al revés', () => {
  assert.ok(contesta.length > 50, `la prueba lee mal la migración: encontró ${contesta.length} cuentas`)
  assert.equal(new Set(contesta).size, contesta.length, 'hay una cuenta repetida en la función')
  assert.deepEqual(ordenadas(contesta), ordenadas(declara))
})

test('el menú pide todas las cuentas que la función sabe contar, y ninguna que no exista', () => {
  assert.deepEqual(ordenadas(pide), ordenadas(contesta))
})

test('la función usa los mismos estados que la aplicación', () => {
  const listas = [...sql.matchAll(/ in \(([^()]*)\)/g)].map((m) => [...m[1].matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]))
  const conTodos = (estados) => listas.filter((l) => estados.every((e) => l.includes(e)))
  // Las OT activas: solas, o con el borrador donde además se cuentan las que esperan su visto.
  const activas = conTodos(ESTADOS_ACTIVOS_OT)
  assert.equal(activas.length, 4)
  for (const lista of activas) assert.deepEqual(ordenadas(lista.filter((e) => e !== 'BORRADOR')), ordenadas(ESTADOS_ACTIVOS_OT))
  // Y ninguna otra lista de estados de la OT se quedó con una activa de menos.
  assert.equal(listas.filter((l) => l.includes('CONTROL_CALIDAD')).length, activas.length)

  const abiertos = conTodos(ESTADOS_CON_ALGO_POR_ENTREGAR)
  assert.equal(abiertos.length, 2)
  for (const lista of abiertos) assert.deepEqual(ordenadas(lista), ordenadas(ESTADOS_CON_ALGO_POR_ENTREGAR))
  // Lo que ya pasó la revisión del stock: los abiertos menos el pedido por validar y el que Almacén revisa.
  const enCamino = listas.filter((l) => l.includes('SIN_STOCK') && !l.includes('POR_ATENDER'))
  assert.deepEqual(enCamino.map(ordenadas), [ordenadas(ESTADOS_CON_ALGO_POR_ENTREGAR.filter((e) => e !== 'PEDIDO' && e !== 'POR_ATENDER'))])

  for (const lista of listas.filter((l) => l.includes('GARANTIA'))) assert.deepEqual(ordenadas(lista), ordenadas(TIPOS_QUE_SOLO_CAMBIAN_DE_ESTADO))
})
