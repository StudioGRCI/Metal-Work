#!/usr/bin/env node
// Dos migraciones no llevan el mismo número: producción guarda una sola por
// número, y de cada par repetido la segunda queda sin anotar aunque se aplique.
// Pasa cuando dos hilos toman el mismo a la vez. Lo corre la verificación.
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Los tres pares de antes de este control ya están en producción: cambiarles el
// número ahora las haría parecer nuevas.
const YA_REPETIDAS = new Set(['20261126160000', '20261202100000', '20261203100000'])

const porNumero = new Map()
for (const archivo of readdirSync(fileURLToPath(new URL('../supabase/migrations', import.meta.url))).sort()) {
  if (!archivo.endsWith('.sql')) continue
  const numero = archivo.split('_')[0]
  porNumero.set(numero, [...(porNumero.get(numero) ?? []), archivo])
}

const repetidas = [...porNumero].filter(([numero, archivos]) => archivos.length > (YA_REPETIDAS.has(numero) ? 2 : 1))
for (const [numero, archivos] of repetidas) {
  console.error(`El número ${numero} lo llevan ${archivos.length} migraciones: ${archivos.join(', ')}. Cambia el de la que no esté en producción.`)
}
process.exitCode = repetidas.length > 0 ? 1 : 0
