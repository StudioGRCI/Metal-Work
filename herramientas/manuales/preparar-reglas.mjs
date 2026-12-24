#!/usr/bin/env node
/**
 * Deja el banco con las reglas como están en producción, para que las capturas de los manuales digan lo
 * mismo que ve cada puesto:
 *
 *   BANCO_CLAVE='…' node herramientas/manuales/preparar-reglas.mjs
 *
 * - La regla de aprobación de compras, encendida y desde S/ 0: la demostración la trae apagada, y Cuentas
 *   por pagar lo dice en su cabecera.
 * - La revisión diaria de los tiempos de entrega, corrida: en el banco no hay tarea de las 7:00, y la
 *   pantalla avisa en rojo que nunca corrió.
 *
 * Correrlo otra vez no repite nada.
 */
import { enLaBaseDelBanco } from '../videos/scripts/captura.mjs'

enLaBaseDelBanco(`update regla_aprobacion_compras set activa = true, monto_desde = 0`)
enLaBaseDelBanco(`select count(*) from revisar_tiempos_de_entrega()`)
const regla = enLaBaseDelBanco(`select activa from regla_aprobacion_compras`)
const revision = enLaBaseDelBanco(`select count(*) from tiempos_entrega_avisos where tipo = 'REVISION'`)
if (!/^t/.test(String(regla).trim()) || Number(revision) < 1) {
  console.error('No quedaron las reglas como en producción.')
  process.exit(1)
}
console.log('Listo: la regla de aprobación encendida y la revisión diaria corrida.')
process.exit(0)
