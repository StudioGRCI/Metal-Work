/**
 * Pone el reloj de la base del banco a una hora de hoy en Lima, o lo devuelve a
 * la hora real. Para preparar el banco «de mañana» antes de capturar la tarea de
 * la portería: la demostración solo carga las marcas de hoy que ya pasaron.
 *
 *   BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/scripts/reloj.mjs 07:30
 *   BANCO_RELOJ=/tmp/mw-reloj node herramientas/videos/scripts/reloj.mjs real
 *
 * El Postgres del banco tiene que haberse levantado con `libfaketime` leyendo
 * ese archivo: el README dice cómo, en «El reloj del banco».
 */
import { writeFileSync } from 'node:fs'

const archivo = process.env.BANCO_RELOJ
const hora = process.argv[2]
if (!archivo || !hora || !/^(real|\d{2}:\d{2})$/.test(hora)) {
  console.error('Uso: BANCO_RELOJ=/ruta/del/archivo node reloj.mjs HH:MM | real')
  process.exit(2)
}
if (hora === 'real') {
  writeFileSync(archivo, '+0\n')
  console.log('El reloj del banco vuelve a la hora real.')
} else {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
  const segundos = Math.round((new Date(`${hoy}T${hora}:00-05:00`).getTime() - Date.now()) / 1000)
  writeFileSync(archivo, `${segundos < 0 ? '' : '+'}${segundos}\n`)
  console.log(`El reloj del banco queda en las ${hora} de hoy en Lima (${segundos} s).`)
}
