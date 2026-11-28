/**
 * Las capturas del recorrido completo de Logística: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (logistica.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-logistica/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir: irEsperando, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'logistica', tapar: taparDatos })
// Adquisiciones sigue pidiendo datos un buen rato: si la red no se calma, basta con la página cargada.
const ir = async (ruta) => {
  try {
    await irEsperando(ruta)
  } catch (e) {
    if (e.name !== 'TimeoutError') throw e
    await pagina.waitForLoadState('load')
    await pagina.waitForTimeout(3000)
  }
}
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/requerimientos/atencion", "menu": "Atención de requerimiento", "n": "02"},
  {"ruta": "/almacen/reposicion", "menu": "Reposición de stock", "n": "03"},
  {"ruta": "/compras/gestion", "menu": "Gestión de compras", "n": "04"},
  {"ruta": "/compras/ordenes", "menu": "Órdenes de compra", "boton": "Nueva OC directa", "ventana": true, "n": "05"},
  {"ruta": "/compras/servicios", "menu": "Órdenes de servicio", "boton": "Nueva orden de servicio", "ventana": true, "n": "06"},
  {"ruta": "/adquisiciones", "menu": "Adquisiciones", "n": "07"},
  {"ruta": "/proveedores", "menu": "Proveedores", "boton": "Nuevo proveedor", "ventana": true, "n": "08"},
  {"ruta": "/compras/valorizacion", "menu": "Valorización del almacén", "n": "09"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "10"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "11"},
])
await cerrar()
