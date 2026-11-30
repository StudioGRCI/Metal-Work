/**
 * Las capturas del recorrido completo de Recursos Humanos: todo su menú, pantalla por
 * pantalla, como su manual. Con la cuenta de prueba (rrhh.local@metalwork.test)
 * en el banco local, sin registrar nada: las ventanas se abren y se cierran con
 * Escape. Los montos, documentos y teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-recursos-humanos/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'rrhh', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  {"ruta": "/reportes-diarios", "menu": "Reporte diario", "n": "02"},
  {"ruta": "/rrhh/horas-extras", "menu": "Horas extras", "n": "03"},
  {"ruta": "/planilla-diaria", "menu": "Planilla diaria", "n": "04"},
  {"ruta": "/rrhh/tiempos-de-entrega", "menu": "Tiempos de entrega", "n": "05"},
  {"ruta": "/rrhh/personal", "menu": "Personal", "boton": "Registrar persona", "ventana": true, "n": "06"},
  {"ruta": "/rrhh/asistencia", "menu": "Asistencia", "n": "07"},
  {"ruta": "/rrhh/tardanzas", "menu": "Tardanzas", "n": "08"},
  {"ruta": "/rrhh/permisos", "menu": "Permisos", "boton": "Registrar permiso", "ventana": true, "n": "09"},
  {"ruta": "/rrhh/observaciones", "menu": "Observaciones", "boton": "Registrar observación", "ventana": true, "n": "10"},
  {"ruta": "/rrhh", "menu": "Planillas", "boton": "Importar del Excel", "ventana": true, "n": "11"},
  {"ruta": "/rrhh/costeo", "menu": "Costeo por código", "boton": "Cargar horas", "ventana": true, "n": "12"},
  {"ruta": "/rrhh/pagos-oficina", "menu": "Pagos de la oficina", "boton": "Registrar pago", "ventana": true, "n": "13"},
  {"ruta": "/ssoma", "menu": "Reportar incidente", "boton": "Reportar incidente", "n": "14"},
  {"ruta": "/averias", "menu": "Reportar avería", "boton": "Reportar avería", "n": "15"},
])
await cerrar()
