// Tesorería (TESORERIA). Desde el 28/11: paga los recibos de los subcontratos de mano de obra de RR. HH.
// Desde la entrega 6 de Administración, cuando Gerencia aprobó su costo.
// (PR 326) y la OC de cada área administrativa (PR 348, 352 y 354).
// Áreas conectadas, entrega 6A (PR 408): la factura de una cotización sin OT entra igual a lo por cobrar (regla 2).
const puesto = {
  archivo: 'Manual-de-Tesoreria',
  cuenta: 'tesoreria',
  // Sale en la ventana de un cobro o de un pago, solo si en esa cuenta ya hay un movimiento igual anotado a mano.
  botonesSinVer: ['Es este que ya anoté'],
  titulo: 'Tesorería',
  subtitulo: 'Cobrar, pagar, la planilla diaria y la caja de cada día',
  ficha: [
    ['Cuenta', 'tesoreria@\nmetalworkperusac.com'],
    ['Área', 'Tesorería'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Tesorería cobra las facturas de venta, paga las facturas de compra, la OC de cada área, los servicios, los recibos por honorarios, la planilla diaria y los sueldos de la oficina, y lleva la caja diaria de cada cuenta, con su cierre contra el estado de cuenta del banco. Registra además cada gasto del mes que paga, con su comprobante.',
  columnas: {
    ves: [
      '**Tesorería**: Adquisiciones, Caja diaria, Cuentas por cobrar, Cuentas por pagar, Pagos de servicio, Recibos por honorarios, Pago de tributos, Gastos del mes, Control de activos, Planilla diaria y Sueldos de la oficina.',
      '**Consultas**: Cotización y Control de compras.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'Cada **cobro** y cada **pago**, con su voucher.',
      'Los ingresos, egresos y transferencias de la **caja diaria**, y el cierre de cada día.',
      'El pago de la **planilla diaria**, con su comprobante y su boleta.',
      'El depósito de los **sueldos de la oficina** que registra RR. HH.',
      'Los **gastos del mes** que pagas (luz, agua, internet…), con su comprobante.',
      'El pago del **SOAT, el seguro y la notaría** de cada activo, y el cobro de su venta, con su comprobante.',
    ],
    noTeToca: ['Registrar las facturas: Contabilidad (o el área que anexó la suya).', 'Aprobar compras: Gerencia General.', 'Armar la planilla: RR. HH.', 'Registrar el tipo de cambio: Contabilidad.'],
  },
  nuevo: [
    '**Reglas de la planilla**: con el botón de Planilla diaria ves cómo paga el domingo trabajado, el de quien faltó y el mes de quien entra a la mitad, desde qué fecha y quién lo cambió. Las cambia Recursos Humanos; la planilla que ya recibiste no cambia.',
    '**Sueldos de la oficina**: cuando RR. HH. registra el sueldo de una persona de la oficina te llega el aviso y sale en esta pantalla, con su cuenta de banco. Registras de qué cuenta salió, qué día y cuánto se depositó, y su egreso sale solo en la **Caja diaria**, sin el nombre de la persona. No lo anotes a mano.',
    'Gerencia puede aprobar una **OS sin la cuenta bancaria del proveedor**: el pago al proveedor se rechaza hasta que Logística registre la cuenta, y lo dice al registrarlo.',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    '**Control de activos**: cuando Administración carga el SOAT o el seguro de un vehículo, te llega el aviso y sale en «SOAT y seguro por pagar»; registras el pago con su comprobante. También el cobro de una venta y los pagos de la notaría.',
    '**Gastos del mes**: ahora los registras tú al pagarlos, con su comprobante; antes los registraba Administración. Pones el día del pago y el mes del consumo: la luz de noviembre pagada en diciembre es de noviembre.',
    '**Gastos del mes** y **Control de activos** ya mueven la caja solos: al registrar el pago (o el cobro de una venta) eliges la cuenta y su movimiento sale en la **Caja diaria**. No lo anotes a mano. La depreciación no pide cuenta.',
    '**«Es este que ya anoté»**: si ya habías escrito a mano ese ingreso o egreso, la ventana del cobro o del pago te pregunta si es el mismo. Al decir que sí, la caja no lo suma otra vez y los días cerrados quedan como están. Un solo movimiento puede ser de varios: un depósito que paga tres facturas.',
    'Pagas también la **OC de cada área administrativa** (Administración, RR. HH. y Contabilidad): te llega cuando Gerencia la aprueba, y tu pago le avisa a toda el área. Si falta su boleta, dice «Lo tiene» y el área.',
    'Los **recibos de los subcontratos de mano de obra** ahora los carga RR. HH.; los pagas igual en Recibos por honorarios y RR. HH. ve tu voucher.',
    'El recibo de mano de obra se paga cuando **Gerencia aprobó el costo** de su subcontrato: mientras tanto dice «Espera la aprobación de Gerencia», no cuenta en lo que tienes por pagar y te llega el aviso cuando lo aprueba.',
    'Una OC que llegó con precios con IGV puede pasar a **boleta**: se paga como boleta.',
    'Las **cotizaciones archivadas** salen de tu «Por cobrar».',
    'Contabilidad ya puede **facturar una cotización aprobada antes de que Administración cargue su OT**: la factura entra igual a tus **Cuentas por cobrar**, colgada de su cotización, y la cobras como cualquier otra. Cuando se carga la OT, toma su código interno sola. Sin factura, la cotización dice «Contabilidad aún no la factura».',
  ],
  tareas: [
    {
      titulo: 'Registrar un cobro',
      cuando: 'Cuando el cliente paga una factura.',
      pasos: [
        'En **Cuentas por cobrar**, toca [[Registrar cobro]] en la factura.',
        'Pon el día del cobro, el importe, si con este cobro queda cancelada, el N.º de operación, la cuenta a la que entró y el voucher.',
        'Entra solo a la caja diaria. Si ya lo habías anotado a mano, elige [[Es este que ya anoté]] y no se suma otra vez.',
      ],
    },
    {
      titulo: 'Pagar una factura, la OC de un área, un servicio o un recibo',
      cuando: 'Cuando vence o cuando corresponde.',
      pasos: [
        'En **Cuentas por pagar**, toca [[Registrar pago]]: día, importe, N.º de operación, cuenta de la que salió y voucher. La OC de un área dice cuál es; al pagarla, le avisa a esa área.',
        'En **Pagos de servicio**, primero las OS que volvieron conformes: di qué pagas y si cancela la orden.',
        'En **Recibos por honorarios**, paga el neto (el bruto menos la retención) y adjunta el voucher: RR. HH. o Administración lo ven en su subcontrato. El de mano de obra espera a que Gerencia apruebe su costo.',
      ],
    },
    {
      titulo: 'Registrar un gasto del mes',
      cuando: 'Cuando pagas un servicio del local o un gasto de operación.',
      pasos: [
        'Entra a **Gastos del mes** y toca [[Registrar gasto]].',
        'Elige el concepto, el día del pago y el mes del consumo; escribe el detalle, el importe y la moneda, elige la cuenta de la que salió y adjunta el comprobante.',
        'Su egreso sale solo en la **Caja diaria**. La depreciación no pide cuenta: no es un pago.',
        'Se reparte solo por horas entre las unidades que trabajaron ese mes. Uno mal registrado se anula con su motivo.',
      ],
    },
    {
      titulo: 'Pagar el SOAT o el seguro de un activo',
      cuando: 'Cuando te llega el aviso de Administración.',
      pasos: [
        'En **Control de activos**, en «SOAT y seguro por pagar», toca [[Registrar pago]].',
        'Pon el día del pago, el importe, la moneda y la cuenta de la que salió, y adjunta el comprobante. Sale de la lista, queda «Pagado» para todos y su egreso entra solo a la **Caja diaria**.',
        'El cobro de una venta y la notaría, desde la ficha del activo, en «Venta».',
      ],
    },
    {
      titulo: 'Pagar la planilla diaria',
      cuando: 'Cuando RR. HH. te manda la planilla.',
      pasos: ['En **Planilla diaria**, paga a cada persona a su cuenta.', 'Adjunta el comprobante y su boleta de pago.'],
    },
    {
      titulo: 'Pagar los sueldos de la oficina',
      cuando: 'Cuando RR. HH. registra el sueldo y te llega el aviso.',
      pasos: [
        'En **Sueldos de la oficina**, toca [[Registrar pago]] en la persona. La ventana repite su cuenta; si cobra en efectivo o no tiene cuenta, lo dice.',
        'Pon el día, el N.º de operación, lo que se depositó y la cuenta de la que salió. Si se le retuvo AFP, ONP o renta, pon lo que recibió, que es menos que el sueldo.',
        'Su egreso entra solo a la **Caja diaria** y RR. HH. recibe el aviso. Si ya lo habías anotado a mano, elige [[Es este que ya anoté]] y no se suma otra vez.',
        'Uno mal registrado se anula con su motivo en «Pagados», y el sueldo vuelve a quedar por pagar.',
      ],
      captura: { ruta: '/tesoreria/sueldos-oficina', pie: 'Los sueldos de la oficina por pagar, con la cuenta de cada persona.' },
    },
    {
      titulo: 'Llevar y cerrar la caja del día',
      cuando: 'Cada día.',
      pasos: [
        'En **Caja diaria**, los pagos y cobros del sistema entran solos.',
        'Lo demás, como ingreso o egreso; entre cuentas, como transferencia. Lo que anotaste a mano y después reconociste como un pago o un cobro dice de cuál es, y se anula desde ahí.',
        'Cierra el día de cada cuenta contra el estado de cuenta del banco. Los días cerrados quedan con su captura.',
      ],
      captura: { ruta: '/tesoreria/caja-diaria', pie: 'La caja diaria de cada cuenta.' },
    },
  ],
}

export default puesto
