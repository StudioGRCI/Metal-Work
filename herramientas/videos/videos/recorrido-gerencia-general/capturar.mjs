/**
 * Las capturas del recorrido completo de Gerencia General: lo que espera su
 * decisión y, de las consultas, una pantalla por área (son más de cincuenta: el
 * manual las trae todas). Con la cuenta de prueba (gerencia.local@metalwork.test)
 * en el banco local, sin aprobar ni registrar nada. Los montos, documentos y
 * teléfonos salen borrosos (taparDatos).
 *
 *   BANCO_CLAVE='la-del-banco' node herramientas/videos/videos/recorrido-gerencia-general/capturar.mjs horizontal
 */
import { abrir, cerrar, formatoPedido } from '../../scripts/captura.mjs'
import { recorrer, taparDatos } from '../../scripts/recorrer-pantallas.mjs'

const formato = formatoPedido()
if (formato !== 'horizontal') {
  console.error('Este video se entrega solo en horizontal.')
  process.exit(2)
}
const { pagina, ir, tomar } = await abrir({ video: import.meta.url, formato, cuenta: 'gerencia', tapar: taparDatos })
const nav = pagina.locator('nav[aria-label="Menú principal"]')
await ir('/')
await tomar('01-dashboard', { teToca: pagina.locator('[data-te-toca]'), menu: nav.getByRole('link', { name: /^Dashboard/ }) })
await recorrer({ pagina, ir, tomar }, [
  { n: '02', ruta: '/codigos-internos', menu: 'Códigos internos' },
  { n: '03', ruta: '/resultados', menu: 'Resultados' },
  { n: '04', ruta: '/por-decidir', menu: 'Por decidir' },
  { n: '05', ruta: '/cotizaciones/pdf', menu: 'Cotización' },
  { n: '06', ruta: '/ordenes', menu: 'Órdenes de trabajo' },
  { n: '07', ruta: '/compras/aprobacion', menu: 'Aprobación de compras' },
  { n: '08', ruta: '/reportes-diarios', menu: 'Reporte diario' },
  { n: '09', ruta: '/avance/trabajos', menu: 'Trabajos sin orden' },
  { n: '10', ruta: '/garantias', menu: 'Garantías' },
  { n: '11', ruta: '/seguimiento', menu: 'Seguimiento por código' },
  { n: '12', ruta: '/almacen/stock', menu: 'Stock en almacén' },
  { n: '13', ruta: '/compras/ordenes', menu: 'Órdenes de compra' },
  { n: '14', ruta: '/tesoreria/caja-diaria', menu: 'Caja diaria' },
  { n: '15', ruta: '/gasto-operativo', menu: 'Gasto operativo' },
  { n: '16', ruta: '/rrhh/tiempos-de-entrega', menu: 'Tiempos de entrega' },
  { n: '17', ruta: '/ssoma', menu: 'Reportes de seguridad' },
  { n: '18', ruta: '/calidad', menu: 'Inspecciones de calidad' },
  { n: '19', ruta: '/equipos', menu: 'Equipos' },
  { n: '20', ruta: '/tramites', menu: 'Trámites' },
])
await cerrar()
