/**
 * Las capturas del recorrido completo de Diseño e Ingeniería: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (diseno.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-diseno/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'diseno', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/diseno/planos", "menu": "Planos", "n": "02"},
  {"ruta": "/diseno/materiales", "menu": "Gestión de materiales", "n": "03"},
  {"ruta": "/diseno/etapas", "menu": "Control de etapas", "n": "04"},
  {"ruta": "/diseno/dxf", "menu": "Archivos DXF", "n": "05"},
  {"ruta": "/ordenes?estado=ABIERTAS", "menu": "Órdenes de trabajo", "n": "06"},
  {"ruta": "/diseno/informe-semanal", "menu": "Informe semanal de Diseño", "n": "07"},
  {"ruta": "/diseno/evaluaciones", "menu": "Evaluación de desempeño", "n": "08"},
  {"ruta": "/calidad", "menu": "Observaciones de calidad", "n": "09"},
  {"ruta": "/materiales", "menu": "Materiales", "boton": "Nuevo material", "ventana": true, "n": "10"},
  {"ruta": "/carrocerias", "menu": "Carrocerías", "boton": "Nuevo tipo de carrocería", "ventana": true, "n": "11"},
  {"ruta": "/unidades", "menu": "Unidades", "n": "12"},
  {"ruta": "/requerimientos", "menu": "Requerimientos", "n": "13"},
  {"ruta": "/requerimientos/metrado", "menu": "Insumos por autorizar", "n": "14"},
  {"ruta": "/clientes", "menu": "Clientes", "n": "15"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "16"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "17"},
])
await cerrar()
