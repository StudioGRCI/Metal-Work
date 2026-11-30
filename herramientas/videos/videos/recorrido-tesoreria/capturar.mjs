/**
 * Las capturas del recorrido completo de Tesorería: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (tesoreria.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-tesoreria/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'tesoreria', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/adquisiciones", "menu": "Adquisiciones", "n": "02"},
  {"ruta": "/tesoreria/caja-diaria", "menu": "Caja diaria", "boton": "Transferir entre cuentas", "ventana": true, "n": "03"},
  {"ruta": "/tesoreria/por-cobrar", "menu": "Cuentas por cobrar", "boton": "Registrar cobro", "ventana": true, "n": "04"},
  {"ruta": "/tesoreria/por-pagar", "menu": "Cuentas por pagar", "boton": "Registrar pago", "ventana": true, "n": "05"},
  {"ruta": "/tesoreria/pagos-de-servicio", "menu": "Pagos de servicio", "boton": "Registrar pago", "ventana": true, "n": "06"},
  {"ruta": "/tesoreria/recibos-por-honorarios", "menu": "Recibos por honorarios", "boton": "Registrar pago", "ventana": true, "n": "07"},
  {"ruta": "/planilla-diaria", "menu": "Planilla diaria", "n": "08"},
  {"ruta": "/cotizaciones/pdf", "menu": "Cotización", "n": "09"},
  {"ruta": "/almacen/compras", "menu": "Control de compras", "n": "10"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "11"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "12"},
])
await cerrar()
