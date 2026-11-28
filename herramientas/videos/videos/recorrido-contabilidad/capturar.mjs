/**
 * Las capturas del recorrido completo de Contabilidad: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (contabilidad.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-contabilidad/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir: irEsperando, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'contabilidad', tapar: taparDatos })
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
  {"ruta": "/adquisiciones", "menu": "Adquisiciones", "n": "02"},
  {"ruta": "/contabilidad/facturacion", "menu": "Facturación", "boton": "Registrar factura", "ventana": true, "n": "03"},
  {"ruta": "/compras/servicios", "menu": "Órdenes de servicio", "n": "04"},
  {"ruta": "/resultados", "menu": "Resultados", "n": "05"},
  {"ruta": "/almacen/kardex", "menu": "Kardex", "n": "06"},
  {"ruta": "/almacen/compras", "menu": "Control de compras", "n": "07"},
  {"ruta": "/tesoreria/recibos-por-honorarios", "menu": "Recibos por honorarios", "n": "08"},
  {"ruta": "/proveedores", "menu": "Proveedores", "boton": "Nuevo proveedor", "ventana": true, "n": "09"},
  {"ruta": "/tesoreria/tipo-de-cambio", "menu": "Tipo de cambio", "n": "10"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "11"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "12"},
])
await cerrar()
