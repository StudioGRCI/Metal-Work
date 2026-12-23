/**
 * Aplica con psql, a la base del banco, una siembra de esta carpeta
 * (`sembrar-*.sql`): la que un recorrido necesita y la demo no trae. Va con el
 * mismo servidor y la misma base que el recorrido (PGHOST, PGPORT, PGUSER y
 * BANCO_BASE) y se corta en el primer error, con lo que dijo psql.
 *
 * El recorrido mira antes si su siembra ya está: casi todas se niegan a entrar
 * dos veces en la misma base.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function aplicarSiembra(archivo) {
  const ruta = fileURLToPath(new URL(`./${archivo}`, import.meta.url))
  try {
    execFileSync(
      'psql',
      [
        '-X', '-q', '-v', 'ON_ERROR_STOP=1',
        '-h', process.env.PGHOST ?? '/tmp',
        '-p', process.env.PGPORT ?? '5433',
        '-U', process.env.PGUSER ?? 'postgres',
        '-d', process.env.BANCO_BASE ?? 'mw_demo',
        '-f', ruta,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] },
    )
  } catch (e) {
    throw new Error(`No entró la siembra ${archivo}: ${(e.stderr || e.message).trim()}`)
  }
  console.log(`  ·  sembrado ${archivo}`)
}
