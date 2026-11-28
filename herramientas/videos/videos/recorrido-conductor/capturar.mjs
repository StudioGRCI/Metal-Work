/**
 * Las capturas del recorrido completo de Conductor: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (conductor.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-conductor/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'conductor', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/recojos", "menu": "Recojos", "n": "02"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "03"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "04"},
])
await cerrar()
