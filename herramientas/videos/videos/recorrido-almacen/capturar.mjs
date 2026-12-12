/**
 * Las capturas del recorrido completo de Almacén: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (almacen.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-almacen/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'almacen', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/requerimientos/atencion", "menu": "Atención de requerimiento", "boton": "Revisar stock", "ventana": true, "n": "02"},
  {"ruta": "/seguimiento?vista=materiales", "menu": "Materiales por código", "n": "03"},
  {"ruta": "/almacen/kardex", "menu": "Kardex", "boton": "Registrar salida", "ventana": true, "n": "04"},
  {"ruta": "/almacen/inventario", "menu": "Inventario por familia", "n": "05"},
  {"ruta": "/almacen/prestamos", "menu": "Préstamos entre códigos", "n": "06"},
  {"ruta": "/almacen/compras", "menu": "Control de compras", "n": "07"},
  {"ruta": "/almacen/reposicion", "menu": "Reposición de stock", "n": "08"},
  {"ruta": "/almacen/stock", "menu": "Stock en almacén", "n": "09"},
  {"ruta": "/equipos", "menu": "Equipos", "n": "10"},
  {"ruta": "/calidad", "menu": "Observaciones de calidad", "n": "11"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "12"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "13"},
])
await cerrar()
