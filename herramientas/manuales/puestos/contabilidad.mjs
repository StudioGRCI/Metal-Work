// Contabilidad (CONTABILIDAD). Desde el 28/11: la OC de su oficina (PR 348, 352, 354), el precio con o
// sin IGV (PR 339) y la OC con IGV que pasa a boleta (PR 344). Áreas conectadas, entrega 6A (PR 408): factura
// la cotización aprobada que todavía no tiene OT, y la factura toma su código cuando Administración carga la OT (regla 2).
const puesto = {
  archivo: 'Manual-de-Contabilidad',
  cuenta: 'contabilidad',
  titulo: 'Contabilidad',
  subtitulo: 'Las facturas de compra y de venta, las guías, la detracción y el tipo de cambio',
  ficha: [
    ['Cuenta', 'contabilidad@\nmetalworkperusac.com'],
    ['Área', 'Contabilidad'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Contabilidad registra en Adquisiciones cada factura de compra con las OC que cubre y la guía de remisión; registra la factura de venta de cada código; anota la detracción de las órdenes de servicio y el tipo de cambio del día; y hace la OC de lo que compra su oficina. Consulta los resultados, el kardex, los recibos por honorarios y los proveedores.',
  columnas: {
    ves: [
      '**Contabilidad**: Adquisiciones, Facturación, Órdenes de servicio y Mis órdenes de compra.',
      '**Consultas**: Resultados, Kardex, Control de compras, Recibos por honorarios, Proveedores, Control de activos y Tipo de cambio.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'La **factura de compra** y la **guía de remisión**, en Adquisiciones.',
      'La **factura de venta** de cada código, en Facturación.',
      'La **detracción** de cada orden de servicio y el **tipo de cambio**.',
      'La **OC de tu oficina**, que marcas «Recibido».',
      'Los **proveedores**.',
    ],
    noTeToca: ['Cobrar y pagar: Tesorería.', 'Emitir la OC o la OS de producción: Logística.', 'Aprobar una compra: Gerencia General.'],
  },
  nuevo: [
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    '**Control de activos** (en Consultas): los vehículos y equipos de la empresa, sus pagos con su comprobante y, si se venden o traspasan, los documentos notariales. Te llega un aviso con cada venta o traspaso.',
    '**Mis órdenes de compra**: haces la OC de lo de tu oficina sin requerimiento. Gerencia la aprueba, Tesorería la paga y te avisa, y cuando llega la marcas «Recibido».',
    'En **Adquisiciones** ves qué área anexó cada factura: Logística o el área que hizo su propia OC.',
    'El precio de cada línea va **con IGV o sin IGV**, como lo da el proveedor, con hasta diez decimales: el total de la OC es el de la factura.',
    'Una OC que ya llegó con precios con IGV puede **pasar a boleta**: el IGV queda como costo, también en su kardex y su costeo.',
    'En la **OT** y en su reporte ves el cliente junto a la venta.',
    'Las **cotizaciones archivadas** salen de tu Facturación.',
    '**Facturas sin esperar la OT**: la cotización aprobada que todavía no tiene su OT con el código interno sale en **Facturación** con «Falta que Administración cargue la OT…», y [[Registrar factura]] sigue activo. La factura entra a lo por cobrar de Tesorería, la tarjeta dice «Facturada antes de su OT», y cuando Administración carga la OT la factura toma su código sola. A Administración le queda el pendiente en «Entre áreas».',
  ],
  tareas: [
    {
      titulo: 'Registrar la factura de venta de una unidad',
      cuando: 'Cuando emites la factura en SUNAT.',
      pasos: [
        'En **Facturación**, busca el código y toca [[Registrar factura]].',
        'Escribe el número, el concepto, la fecha de emisión, el vencimiento, la moneda y el total con IGV, y sube el PDF. Si la cotización tiene varias unidades, di de cuál es.',
        'Tesorería la tiene por cobrar.',
      ],
    },
    {
      titulo: 'Facturar una cotización que todavía no tiene OT',
      cuando: 'Cuando emites la factura de una cotización aprobada y Administración todavía no carga su OT.',
      pasos: [
        'En **Facturación**, la cotización sale como «Sin código interno», con «Falta que Administración cargue la OT con el código interno de la unidad».',
        'Toca [[Registrar factura]]: la ventana te recuerda que la factura entra igual a lo por cobrar de Tesorería y toma su código cuando Administración cargue la OT.',
        'Escribe el número, el concepto, las fechas, la moneda y el total con IGV, sube el PDF y toca «Registrar la factura».',
        'La tarjeta dice «Facturada antes de su OT». No tienes que volver: el código llega solo. Video: «Cómo facturar una cotización que todavía no tiene OT».',
      ],
    },
    {
      titulo: 'Registrar la factura de compra y la guía',
      cuando: 'Cuando llega la factura de un proveedor o sale un recojo.',
      pasos: [
        'En **Adquisiciones**, pestaña [[Facturas]], registra cada factura con las OC que cubre: ves si su total calza con el de sus OC. Tesorería la paga.',
        'Con el peso que puso Logística, emite la guía de remisión y cárgala: el conductor la ve antes de salir.',
      ],
      captura: { ruta: '/adquisiciones', pie: 'Adquisiciones: cada OC y OS hasta su pago, con sus pestañas arriba.' },
    },
    {
      titulo: 'La detracción y el tipo de cambio',
      cuando: 'Con cada OS y cada día.',
      pasos: [
        'En **Órdenes de servicio**, anota la [[Detracción]] de cada una. La que no lleva IGV tampoco lleva detracción: eso lo marca Logística.',
        'En **Tipo de cambio**, guarda el cambio del día con [[Guardar cambio]]: con él se pasa a soles lo comprado en dólares.',
      ],
    },
    {
      titulo: 'Hacer la OC de tu oficina',
      cuando: 'Cuando Contabilidad compra algo para su oficina.',
      pasos: [
        'Entra a **Mis órdenes de compra** y toca [[Nueva OC de tu área]].',
        'Elige el proveedor, la moneda y la condición de pago, y agrega cada línea con su precio.',
        'Gerencia la aprueba y Tesorería la paga. Cuando llega, márcala «Recibido».',
      ],
    },
  ],
}

export default puesto
