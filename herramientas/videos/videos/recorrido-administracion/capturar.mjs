/**
 * Las capturas del recorrido completo de Administración: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (administracion.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-administracion/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'administracion', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/codigos-internos", "menu": "Códigos internos", "n": "02"},
  {"ruta": "/cotizaciones/pdf", "menu": "Cotización", "n": "03"},
  {"ruta": "/ordenes", "menu": "Órdenes de trabajo", "n": "04"},
  {"ruta": "/garantias", "menu": "Garantías", "n": "05"},
  {"ruta": "/avance/trabajos", "menu": "Trabajos sin orden", "n": "06"},
  {"ruta": "/subcontratos", "menu": "Subcontratos", "boton": "Nuevo subcontrato", "ventana": true, "n": "07"},
  {"ruta": "/costos/gastos-generales", "menu": "Gastos del mes", "boton": "Registrar gasto", "ventana": true, "n": "08"},
  {"ruta": "/gasto-operativo", "menu": "Gasto operativo", "n": "09"},
  {"ruta": "/tesoreria/tipo-de-cambio", "menu": "Tipo de cambio", "n": "10"},
  {"ruta": "/requerimientos", "menu": "Requerimientos", "boton": "Nuevo requerimiento de Administración", "ventana": true, "n": "11"},
  {"ruta": "/requerimientos/atencion", "menu": "Atención de requerimiento", "n": "12"},
  {"ruta": "/compras/ordenes", "menu": "Órdenes de compra", "n": "13"},
  {"ruta": "/almacen/stock", "menu": "Stock en almacén", "n": "14"},
  {"ruta": "/diseno/evaluaciones", "menu": "Evaluación de desempeño", "n": "15"},
  {"ruta": "/rrhh/tardanzas", "menu": "Tardanzas", "n": "16"},
  {"ruta": "/rrhh/observaciones", "menu": "Observaciones", "n": "17"},
  {"ruta": "/vehiculos", "menu": "Vehículos", "n": "18"},
  {"ruta": "/clientes", "menu": "Clientes", "n": "19"},
  {"ruta": "/tramites", "menu": "Trámites", "n": "20"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "21"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "22"},
])
await cerrar()
