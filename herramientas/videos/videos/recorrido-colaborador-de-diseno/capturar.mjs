/**
 * Las capturas del recorrido completo de Colaborador de Diseño: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (colaborador.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-colaborador-de-diseno/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'colaborador', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/diseno/informe-semanal", "menu": "Informe semanal de Diseño", "n": "02"},
  {"ruta": "/ordenes", "menu": "Órdenes de trabajo", "n": "03"},
  {"ruta": "/calidad", "menu": "Observaciones de calidad", "n": "04"},
  {"ruta": "/requerimientos", "menu": "Requerimientos", "boton": "Nuevo requerimiento", "ventana": true, "n": "05"},
  {"ruta": "/almacen/stock", "menu": "Stock en almacén", "n": "06"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "07"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "08"},
])
await cerrar()
