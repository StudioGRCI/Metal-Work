/**
 * Las capturas del recorrido completo de Requerimientos: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (requerimientos.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-requerimientos/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'requerimientos', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/requerimientos", "menu": "Requerimientos", "boton": "Nuevo requerimiento", "ventana": true, "n": "02"},
  {"ruta": "/requerimientos/metrado", "menu": "Insumos por autorizar", "n": "03"},
  {"ruta": "/almacen/prestamos", "menu": "Préstamos entre códigos", "n": "04"},
  {"ruta": "/vehiculos", "menu": "Vehículos", "boton": "Registrar ingreso", "ventana": true, "n": "05"},
  {"ruta": "/almacen/stock", "menu": "Stock en almacén", "n": "06"},
  {"ruta": "/requerimientos/gasto-por-codigo", "menu": "Gasto por código interno", "n": "07"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "08"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "09"},
])
await cerrar()
