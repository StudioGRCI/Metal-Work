// Tesorería (TESORERIA). Al día con los PR hasta el 23/12/2026: paga la orden de cada tributo que Gerencia
// aprueba (PR 413), revisa la salida de cada vehículo y libera la de la unidad terminada (PR 435), paga el recibo
// del personal de la casa (PR 381 y 402) y a quien cobra en efectivo (PR 390), y lo cobrado y lo pagado cuadra con
// su documento: nada de más, y se anula en orden (PR 436). La factura de una cotización sin OT entra igual a lo
// por cobrar (PR 408, regla 2). Los archivos se abren en el visor (PR 427) y el acta mal registrada se anula (PR 443).
// La planilla diaria trae los domingos y feriados, y ya no a quien cobra con recibo (PR 448). Antes de armarlo, preparar-tributos.mjs deja una orden de tributos por pagar.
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
    'Tesorería cobra las facturas de venta, paga las facturas de compra, la OC de cada área, los servicios, los recibos por honorarios, los tributos, la planilla diaria y los sueldos de la oficina, y lleva la caja diaria de cada cuenta, con su cierre contra el estado de cuenta del banco. Registra además cada gasto del mes que paga, con su comprobante, y revisa que el cliente esté al día antes de que salga su vehículo.',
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
      'El pago de cada **orden de tributos**, con su constancia.',
      'La **revisión de la salida** de cada vehículo y la liberación de la unidad terminada.',
      'Los **gastos del mes** que pagas (luz, agua, internet…), con su comprobante.',
      'El pago del **SOAT, el seguro y la notaría** de cada activo, y el cobro de su venta.',
    ],
    noTeToca: [
      'Registrar las facturas y emitir la orden de un tributo: Contabilidad (o el área, la factura que anexó).',
      'Aprobar compras y tributos: Gerencia General.',
      'Armar la planilla: RR. HH.',
      'Registrar el tipo de cambio: Contabilidad.',
    ],
  },
  nuevo: [
    '**Pagar a cuenta sin esperar la factura**: la OC de contado con factura que Contabilidad todavía no registra se paga a cuenta en **Cuentas por pagar**, con su voucher y, el primer pago de esa OC, el motivo. Es un adelanto al proveedor: antes de pagar, la ventana dice qué factura suya con saldo lo toma y cuánto queda a cuenta, y en «Facturas por pagar» esa factura sale con el anticipo descontado y la OC de la que salió.',
    '**Reglas de la planilla**: con el botón de Planilla diaria ves cómo paga el domingo trabajado, el de quien faltó y el mes de quien entra a la mitad, desde qué fecha y quién lo cambió. Las cambia Recursos Humanos; la planilla que ya recibiste no cambia.',
    '**Sueldos de la oficina**: cuando RR. HH. registra el sueldo de una persona de la oficina te llega el aviso y sale en esta pantalla, con su cuenta de banco. Registras de qué cuenta salió, qué día y cuánto se depositó, y su egreso sale solo en la **Caja diaria**, sin el nombre de la persona. No lo anotes a mano.',
    '**Pago de tributos**: cada tributo que declara Contabilidad te llega con su propia orden, ya aprobada por Gerencia. La pagas entera, con su número de operación y su constancia, y el egreso sale solo en tu caja diaria. El sistema te avisa antes del vencimiento.',
    '**No se paga más de lo que se debe**: en Pagos de servicio y en el SOAT o el seguro, un importe mayor a lo que falta no se registra. Se puede pagar menos: la ventana dice cuánto quedaría. Si otra persona cambió lo que falta mientras tenías la ventana abierta, te lo dice y conserva lo que escribiste.',
    '**Un cobro o un pago mal registrado se anula en orden**: si otro dejó cerrado el documento contando ese, la ventana dice cuál anular primero, con su importe y su fecha.',
    '**La OC con boleta que diste por pagada con menos**: si anulas un pago con el que contabas, la OC vuelve a deber lo que falta. La ventana «Anular» dice cuánto, y al pagarla decides otra vez si queda pagada.',
    '**El recibo por honorarios de quien trabaja aquí** está en **Recibos por honorarios**, pestaña [[Personal de la casa]]. Lo carga RR. HH. (o Contabilidad, el que falta), lo aprueba Gerencia y lo pagas tú. Contabilidad puede cargar también el que falte de un contratista de mano de obra.',
    '**La planilla diaria trae también los domingos y feriados** de cada persona: quien no faltó cobra su remuneración entera. Quien cobra con recibo por honorarios ya no viene en ella: le pagas su recibo.',
    '**Hay personas que cobran en efectivo**: llevan la marca «Efectivo». Págales aparte, desde la cuenta de efectivo de la caja, y sube como comprobante el papel que firmaron con su nombre, DNI y teléfono, escritos de su puño. Es el respaldo ante SUNAFIL.',
    '**El vehículo de una OT anulada también te llega a revisar**: la tarjeta dice «Gerencia anuló su OT». Mira lo cobrado de esa venta antes de responder. Si dice que la cotización ya no está entre las aprobadas, revisa si quedó una factura o un cobro.',
    'Gerencia puede aprobar una **OS sin la cuenta bancaria del proveedor**: el pago al proveedor se rechaza hasta que Logística registre la cuenta, y lo dice al registrarlo.',
    '**Gastos del mes** y **Control de activos** ya mueven la caja solos: al registrar el pago (o el cobro de una venta) eliges la cuenta y su movimiento sale en la **Caja diaria**. No lo anotes a mano. La depreciación no pide cuenta.',
    '**«Es este que ya anoté»**: si ya habías escrito a mano ese ingreso o egreso, la ventana del cobro o del pago te pregunta si es el mismo. Al decir que sí, la caja no lo suma otra vez y los días cerrados quedan como están. Un solo movimiento puede ser de varios: un depósito que paga tres facturas.',
    'Contabilidad ya puede **facturar una cotización aprobada antes de que Administración cargue su OT**: la factura entra igual a tus **Cuentas por cobrar** y la cobras como cualquier otra. Toma su código interno sola. Sin factura, la cotización dice «Contabilidad aún no la factura».',
    '**Una unidad con la salida liberada ya no cambia de cliente.** Si está facturada y cobrada, primero anulas el cobro y después Contabilidad anula la factura. Cuando Administración cambia una unidad de cliente o le cambia los accesorios, te llega el aviso: léelo y toca «Enterado (Tesorería)».',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente.',
    '**Avisos nuevos**: cuando Gerencia aprueba un servicio que ya tenía su comprobante, porque ya lo puedes pagar, y cuando se anula un recibo por honorarios o una póliza que ibas a pagar.',
    '**Si Administración anula un acta de conformidad mal registrada**, la OT no se marca «Facturada» hasta que registre la correcta. Tu liberación de la salida sigue valiendo: no la repites. En la OT, pestaña **Entrega**, queda el acta anulada con su motivo.',
    'Las **facturas, los vouchers y las constancias se abren ahí mismo**, encima de la pantalla, y al cerrar sigues donde estabas. Al pagar, pasas de la factura a la OC con «Siguiente», y el PDF de la OC ya no se baja solo. «Descargar» lo guarda y «Abrir aparte» lo abre en otra pestaña, para imprimirlo.',
  ],
  tareas: [
    {
      titulo: 'Registrar un cobro',
      cuando: 'Cuando el cliente paga una factura.',
      pasos: [
        'En **Cuentas por cobrar**, toca [[Registrar cobro]] en la factura.',
        'Pon el día del cobro, el importe, si con este cobro queda cancelada, el N.º de operación, la cuenta a la que entró y el voucher.',
        'Si cobraste menos que el saldo, la ventana dice cuánto quedaría. Elige «Sí, queda cobrada» solo si lo que falta es la detracción, la retención u otro descuento.',
        'Entra solo a la caja diaria: no lo anotes ahí a mano. Si ya lo habías anotado, elige «Es este que ya anoté» y no se suma otra vez.',
      ],
      captura: {
        ruta: '/tesoreria/por-cobrar',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar cobro' }).first().click()
          await p.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'La ventana del cobro de una factura.',
      },
    },
    {
      titulo: 'Pagar una factura, la OC de un área, un servicio o un recibo',
      cuando: 'Cuando vence o cuando corresponde.',
      pasos: [
        'En **Cuentas por pagar**, toca [[Registrar pago]]: día, importe, N.º de operación, cuenta de la que salió y voucher. La OC de un área dice cuál es; al pagarla, le avisa a esa área.',
        'En **Pagos de servicio**, primero las OS que volvieron conformes: di qué pagas (al proveedor o la detracción) y si la orden queda pagada. El importe no puede pasar de lo que falta de esa parte.',
        'En **Recibos por honorarios**, paga el neto (el bruto menos la retención) y adjunta el voucher. El de mano de obra dice «Espera la aprobación de Gerencia» hasta que apruebe su costo. En «Personal de la casa», solo los que Gerencia aprobó.',
      ],
      captura: { ruta: '/tesoreria/por-pagar', pie: 'Cuentas por pagar: primero lo vencido, con la factura, la OC y la cuenta del proveedor.' },
    },
    {
      titulo: 'Pagar a cuenta una OC con factura que Contabilidad no registra',
      cuando: 'Cuando el proveedor pide el pago antes de que Contabilidad registre su factura. Solo la OC de contado y aprobada.',
      pasos: [
        'En **Cuentas por pagar**, abre «OC con factura que Contabilidad no registra» y toca **Pagar a cuenta** en la OC.',
        'Si el proveedor ya tiene una factura con saldo, la ventana lo dice antes de pagar: lo que pagues se descuenta primero de ella, sea de esa OC o de otra. Al escribir el importe ves cuánto toma cada factura y cuánto queda a cuenta.',
        'Pon el día, el N.º de operación, la cuenta de la que salió, el voucher y, la primera vez que pagas a cuenta esa OC, por qué no esperas la factura. El egreso sale solo en la **Caja diaria**, y Contabilidad recibe el aviso para registrar la factura.',
        'La OC dice de qué factura se descontó y cuánto sigue a cuenta. Lo que sigue a cuenta lo descuenta sola la próxima factura del proveedor que registre Contabilidad: no lo restes a mano. Video: «Cómo pagar a cuenta una OC sin esperar su factura».',
      ],
      captura: {
        ruta: '/tesoreria/por-pagar',
        antes: async (p) => {
          const seccion = p.locator('#compras-a-cuenta')
          if (!(await seccion.evaluate((d) => d.open))) await seccion.locator('summary').click()
          await seccion.locator('[data-pagar-compra]').first().click()
          await p.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor()
          await p.waitForTimeout(800)
        },
        // Solo el aviso de la ventana: la ventana entera es más alta que la hoja, salía cortada y sola en la página siguiente.
        lugar: '[role="dialog"] [data-facturas-que-toman]',
        pie: 'En la ventana de «Pagar a cuenta», antes de pagar: qué factura del proveedor toma el pago y cuánto le falta.',
      },
    },
    {
      titulo: 'Pagar una orden de tributos',
      cuando: 'Cuando Gerencia aprueba una: te llega el aviso «Tributo por pagar».',
      pasos: [
        'En **Pago de tributos**, pestaña [[En Tesorería]], está lo que falta pagar; lo que vence primero va arriba.',
        'Si se paga a SUNAT, saca el código de pago (NPS) cuando vayas a pagar: vence el mismo día en que se genera.',
        'Paga en el banco y toca [[Registrar el pago]]: el día del pago, el N.º de operación, la cuenta de la que salió y la constancia, en PDF o foto. Se paga entera, por el monto que aprobó Gerencia.',
        'La orden queda en «Pagadas» y Contabilidad recibe el aviso. El egreso ya está en la caja diaria: no lo anotes otra vez.',
        'Si registraste mal un pago, toca «Anular pago» con su motivo: también se anula su egreso, y la orden vuelve a quedar por pagar. Video: «Cómo pagar una orden de tributos».',
      ],
      captura: { ruta: '/tributos', pie: 'Pago de tributos: la orden aprobada, con su vencimiento y «Registrar el pago».' },
    },
    {
      titulo: 'Anular un cobro o un pago mal registrado',
      cuando: 'Cuando te equivocaste en el importe, en la fecha o en el documento.',
      pasos: [
        'Busca el documento: la factura en **Cuentas por cobrar** (la cobrada, abajo, en «Cobradas») o en **Cuentas por pagar**; la OS en **Pagos de servicio** (la pagada, abajo, en «Pagados»); o la ficha del activo en **Control de activos**, en «Pagos y cobros».',
        'Toca [[Anular]] en el cobro o el pago que está mal y escribe el motivo. Queda en el historial con su voucher, y la caja diaria anula también su movimiento. Si ese día ya estaba cerrado, la corrección entra en la caja de hoy. Lo que habías anotado a mano y reconociste con «Es este que ya anoté» se queda en la caja.',
        'Si la ventana dice «Anula primero ese», otro dejó cerrado el documento contando este: anula ese y después el que está mal.',
        'Registra otra vez lo que de verdad se cobró o se pagó.',
      ],
    },
    {
      titulo: 'Revisar la salida de un vehículo',
      cuando: 'Cuando Requerimientos te la pide: te llega el aviso.',
      pasos: [
        'Entra a **Cuentas por cobrar**. Arriba está «Salidas de vehículos por revisar».',
        'Lee qué te piden revisar y mira cuánto se facturó y se cobró de esa unidad.',
        'Elige el resultado: «Revisada: puede salir», u «Observada» si falta algo.',
        'En «Respuesta a Requerimientos» escribe el comprobante o lo que falta, y toca «Responder». A Requerimientos le llega el aviso. Sin tu revisión, el vehículo no sale. Video: «Cómo revisar la salida de una unidad».',
      ],
    },
    {
      titulo: 'Liberar la salida de una unidad terminada',
      cuando: 'Cuando te llega el aviso «Orden … terminada: falta liberar la salida».',
      pasos: [
        'Abre el aviso y ve a la pestaña **Entrega** de la OT, tarjeta «Salida de la unidad».',
        'En «Constancia», escribe cómo comprobaste que el cliente está al día y toca «Liberar salida».',
        'Sin eso, Administración no puede registrar el acta de conformidad.',
      ],
    },
    {
      titulo: 'Pagar la planilla diaria',
      cuando: 'Cuando RR. HH. te manda la planilla.',
      pasos: [
        'En **Planilla diaria**, abre la planilla: cada persona trae sus horas, sus domingos y feriados y lo que se le paga. Toca «Registrar pago». Marca a quién le pagaste a su cuenta: a una persona o a varias, con un solo comprobante.',
        'Quien cobra en efectivo lleva la marca «Efectivo» y no sale marcado: págale aparte, desde la cuenta de efectivo de la caja, y sube como comprobante el papel que firmó. Un papel por persona.',
        'Después adjunta la boleta de pago de cada persona.',
      ],
    },
    {
      titulo: 'Registrar un gasto del mes',
      cuando: 'Cuando pagas un servicio del local o un gasto de operación.',
      pasos: [
        'Entra a **Gastos del mes** y toca [[Registrar gasto]].',
        'Elige el concepto, el «Día del pago» y el «Mes del gasto», que es el del consumo: la luz de noviembre pagada en diciembre es de noviembre. Escribe el detalle, el importe y la moneda, elige la cuenta de la que salió y adjunta el comprobante.',
        'Su egreso sale solo en la **Caja diaria**. La depreciación no pide cuenta: no es un pago.',
        'Se reparte solo por horas entre las unidades que trabajaron ese mes. Uno mal registrado se anula con su motivo.',
      ],
    },
    {
      titulo: 'Pagar el SOAT o el seguro de un activo',
      cuando: 'Cuando te llega el aviso de Administración.',
      pasos: [
        'En **Control de activos**, en «SOAT y seguro por pagar», toca «Registrar pago».',
        'Pon el día del pago, el importe, la moneda y la cuenta de la que salió, y adjunta el comprobante. El importe no puede pasar de lo que falta de la prima. Su egreso entra solo a la **Caja diaria**.',
        'Si la cubre, sale de la lista y queda «Pagado» para todos. Si es una cuota, sigue por pagar y la ventana dice cuánto le quedaría.',
        'El cobro de una venta y la notaría, desde la ficha del activo, en «Venta».',
      ],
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
        'En **Caja diaria** entran solos los cobros y los pagos de facturas, órdenes, recibos, tributos, planilla diaria, sueldos de la oficina, gastos del mes y activos. No los anotes a mano.',
        'Lo demás lo anotas tú, como ingreso o egreso: por ejemplo, las comisiones del banco. Entre cuentas, como transferencia. Lo que anotaste a mano y después reconociste como un pago o un cobro dice de cuál es, y se anula desde ahí.',
        'Cierra el día de cada cuenta contra el estado de cuenta del banco, del más antiguo al más reciente. Los días cerrados quedan con su captura.',
      ],
      captura: { ruta: '/tesoreria/caja-diaria', pie: 'La caja diaria de cada cuenta.' },
    },
  ],
}

export default puesto
