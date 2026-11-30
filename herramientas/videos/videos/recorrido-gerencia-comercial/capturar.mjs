/**
 * Las capturas del recorrido completo de Gerencia Comercial: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (gerencia.comercial.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-gerencia-comercial/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia.comercial', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/cotizaciones/pdf", "menu": "Cotización", "n": "02"},
  {"ruta": "/clientes", "menu": "Clientes", "n": "03"},
  {"ruta": "/unidades", "menu": "Unidades", "n": "04"},
  {"ruta": "/ordenes", "menu": "Órdenes de trabajo", "n": "05"},
  {"ruta": "/garantias", "menu": "Garantías", "boton": "Registrar reclamo", "ventana": true, "n": "06"},
  {"ruta": "/tramites", "menu": "Trámites", "n": "07"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "08"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "09"},
])
await cerrar()
