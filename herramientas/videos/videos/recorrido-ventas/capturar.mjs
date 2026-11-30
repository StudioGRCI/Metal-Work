/**
 * Las capturas del recorrido completo del Agente de Ventas: todo su menú, como
 * su manual. Con la cuenta de prueba (`ventas.local@metalwork.test`) en el banco
 * local, sin registrar nada: las ventanas se abren y se cierran.
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-ventas/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'ventas', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav })
await recorrer({ pagina, ir, tomar }, [
  { n: '02', ruta: '/cotizaciones/pdf', menu: 'Cotización', boton: 'Subir cotización', ventana: true },
  { n: '03', ruta: '/clientes', menu: 'Clientes', filas: 'tbody tr' },
  { n: '04', ruta: '/unidades', menu: 'Unidades', filas: 'tbody tr' },
  { n: '05', ruta: '/carrocerias', menu: 'Carrocerías', boton: 'Nuevo tipo de carrocería', ventana: true },
  { n: '06', ruta: '/garantias', menu: 'Garantías', boton: 'Registrar reclamo', ventana: true },
  { n: '07', ruta: '/tramites', menu: 'Trámites' },
  { n: '08', ruta: '/ssoma', menu: 'Reportar incidente', boton: 'Reportar incidente' },
  { n: '09', ruta: '/averias', menu: 'Reportar avería', boton: 'Reportar avería' },
])
await cerrar()
