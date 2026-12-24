// Contabilidad (CONTABILIDAD). Al día con los PR hasta el 23/12/2026: emite la orden de pago de cada tributo
// (PR 413), carga el recibo por honorarios que RR. HH. no cargó (PR 402), sube la factura de Metal Work de una
// unidad en Documentación (PR 385), factura la cotización que todavía no tiene OT (PR 408, regla 2), el sistema le
// pide el cambio del dólar que falta (PR 430), la detracción ya depositada no cambia (PR 436), los archivos se abren en el
// visor (PR 427), el acta mal registrada se anula (PR 443) y Facturación dice quién tiene la corrección (PR 445).
// El recibo del personal dice lo que hay por sumar (PR 448) y la OC de tu oficina, por qué unidad va el precio (PR 447).
// Antes de armarlo, preparar-tributos.mjs deja una orden rechazada y otra sin pagar, con sus botones.
const puesto = {
  archivo: 'Manual-de-Contabilidad',
  cuenta: 'contabilidad',
  titulo: 'Contabilidad',
  subtitulo: 'Las facturas de compra y de venta, las guías, los tributos, la detracción y el tipo de cambio',
  ficha: [
    ['Cuenta', 'contabilidad@\nmetalworkperusac.com'],
    ['Área', 'Contabilidad'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Contabilidad registra en Adquisiciones cada factura de compra con las OC que cubre y la guía de remisión; registra la factura de venta de cada código; emite la orden de pago de cada tributo; carga el recibo por honorarios que Recursos Humanos no cargó; anota la detracción de las órdenes de servicio y el tipo de cambio del día; y hace la OC de lo que compra su oficina. Consulta los resultados, el kardex, los recibos por honorarios y los proveedores.',
  columnas: {
    ves: [
      '**Contabilidad**: Adquisiciones, Facturación, Pago de tributos, Documentación de unidades, Órdenes de servicio, Recibos del personal, Subcontratos, Mis órdenes de compra y Tipo de cambio.',
      '**Consultas** (plegado: tócalo para abrirlo): Resultados, Kardex, Control de compras, Recibos por honorarios, Proveedores y Control de activos.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'La **factura de compra** y la **guía de remisión**, en Adquisiciones.',
      'La **factura de venta** de cada código, en Facturación.',
      'La **orden de pago de cada tributo**, con su declaración.',
      'El **recibo por honorarios que falta**: el del personal y el de un contratista de mano de obra.',
      'La **detracción** de cada orden de servicio y el **tipo de cambio**.',
      'La **OC de tu oficina**, que marcas «Recibido».',
      'Los **proveedores**.',
    ],
    noTeToca: [
      'Cobrar y pagar, también los tributos: Tesorería.',
      'Emitir la OC o la OS de producción: Logística.',
      'Aprobar una compra o el pago de un tributo: Gerencia General.',
    ],
  },
  nuevo: [
    '**Lo que Tesorería pagó a cuenta lo descuenta tu factura sola**: Tesorería ya puede pagar a cuenta una OC de contado con factura antes de que la registres. En **Adquisiciones**, la OC dice cuánto sigue sin descontar; al marcarla en el comprobante nuevo, un aviso dice cuánto le pagaron a cuenta, de qué OC y cuánto descuenta. Registrada, la factura dice «Anticipo descontado», con la OC que lo pagó.',
    '**Pago de tributos**: emites la orden de pago de cada tributo (IGV, renta mensual, EsSalud, ONP…) con su monto, su vencimiento y su declaración. Sale con su número OPT, Gerencia la aprueba o la rechaza y Tesorería la paga. El sistema avisa antes del vencimiento a quien le toca. Los tributos no suben el costo de ninguna unidad.',
    '**El tributo que ya compensaste con retenciones lo cierras tú**, al emitir su orden: no pasa por Gerencia ni por Tesorería, y la caja no se mueve. Queda en la pestaña «Compensadas» de **Pago de tributos**.',
    '**Cargas el recibo por honorarios que falta**: si Recursos Humanos no lo cargó, lo cargas tú con su PDF. El del personal, en **Recibos del personal**; el de un contratista de mano de obra, en su subcontrato. Queda «lo cargó Contabilidad» y RR. HH. recibe el aviso. Contestas o anulas solo los tuyos.',
    'Al cargar el recibo del personal, la ventana dice si la persona tiene **algo por sumar**, como horas extras. No te dice cuánto es: pregúntaselo a RR. HH. antes de marcar que el monto ya lo suma.',
    '**El cambio del dólar que falta te lo pide el sistema**: en «Te toca» sale «Falta el cambio del dólar de hoy» (de lunes a viernes, sin feriados) y cuántos días pasados tienen documentos en dólares y no tienen su cambio.',
    '**Facturas sin esperar la OT**: la cotización aprobada que todavía no tiene su OT sale en **Facturación** y [[Registrar factura]] sigue activo. La factura entra a lo por cobrar de Tesorería y toma su código interno sola cuando Administración carga la OT.',
    'En **Facturación** ves siempre el precio que **Gerencia aprobó**. Si Ventas corrigió la cotización y Gerencia todavía no decide, dice «En corrección»; si Gerencia rechazó esa corrección, dice **«Corrección rechazada»** y Ventas tiene que subir otra. No se factura hasta que Gerencia apruebe.',
    'La **detracción de una OS** se corrige hasta que Tesorería la deposita o paga la orden. Después, la ventana dice cuál quedó: si está mal, Tesorería anula primero ese pago y recién ahí la corriges. De la que «No está sujeta a detracción» sí puedes corregir el porqué.',
    'Gerencia no puede **rechazar una OC** que tenga tu guía vigente o tu factura registrada, y te va a pedir ayuda: en **Adquisiciones**, la guía se quita con «Anular guía» y su motivo; la factura, con «Corregir», desmarcando esa OC.',
    '**Documentación de unidades**: ahí subes la factura de Metal Work que pide el trámite de una unidad. Al lado de su título ves su **diseño**, para reconocerla.',
    '**Una unidad facturada no cambia de cliente** hasta que anules esa factura (si ya se cobró, Tesorería anula antes el cobro). Cuando Administración cambia una unidad de cliente o le cambia los accesorios, te llega el aviso: léelo y toca «Enterado (Contabilidad)».',
    'En la **OC de tu oficina**, el precio dice por qué unidad va, por ejemplo «Precio unitario por UND».',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente.',
    '**Avisos nuevos**: «Por facturar», cuando la venta aprobada ya tiene su OT con código, y «Cobro anulado», cuando Tesorería anula el cobro de una factura.',
    '**Si Administración anula un acta de conformidad mal registrada**, la OT no se marca «Facturada» hasta que registre la correcta. Tu factura no cambia. En la OT, pestaña **Entrega**, queda el acta anulada con su motivo.',
    'Las **facturas, las guías, las declaraciones y las constancias se abren ahí mismo**, encima de la pantalla, y al cerrar sigues donde estabas. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña, para imprimirlo o tenerlo al lado.',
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
      captura: { ruta: '/contabilidad/facturacion', pie: 'Facturación: lo que falta facturar, de lo que más espera a lo que menos.' },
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
        'Con el peso que puso Logística, emite la guía de remisión y cárgala con [[Cargar guía]]: el conductor la ve antes de salir.',
        'Si la compra ya no va o la guía salió mal, toca [[Anular guía]] y escribe por qué: la anulas tú, no Logística.',
      ],
      captura: { ruta: '/adquisiciones', pie: 'Adquisiciones: cada OC y OS hasta su pago, con sus pestañas arriba.' },
    },
    {
      titulo: 'Registrar la factura de una OC pagada a cuenta',
      cuando: 'Cuando llega la factura de una OC que Tesorería ya pagó a cuenta.',
      pasos: [
        'En **Adquisiciones**, la OC dice cuánto pagó Tesorería a cuenta y cuánto sigue sin descontar.',
        'En la pestaña [[Facturas]], marca la OC en el comprobante nuevo: el aviso amarillo dice cuánto le pagaron a cuenta al proveedor y de qué OC salió.',
        'Escribe el número, la fecha y el total con IGV, como siempre: el aviso dice cuánto descuenta y cuánto le queda por pagar. No restes nada a mano.',
        'Si el aviso dice «así no se puede registrar», lee el porqué en el mismo aviso: por ejemplo, una factura parcial de varias OC no puede descontar lo pagado a cuenta.',
        'Registrada, la factura sale con su saldo ya descontado y dice «Anticipo descontado», con la OC que lo pagó y su voucher. Video: «Cómo registrar la factura de una OC pagada a cuenta».',
      ],
    },
    {
      titulo: 'Emitir la orden de pago de un tributo',
      cuando: 'Cuando declaras un tributo o te toca pagar una cuota.',
      pasos: [
        'En **Pago de tributos**, toca [[Emitir orden de pago]].',
        'Elige el tributo y el mes que se declara. En una cuota del ITAN o de fraccionamiento, o en «Otro tributo», es el mes que se paga; en la renta anual, el año. El impuesto vehicular no va aquí: se paga desde Control de activos.',
        'En «Cómo se paga», deja «Lo paga Tesorería». En EsSalud y la ONP no sale, porque siempre los paga Tesorería. Si se paga con el saldo de la cuenta de detracciones, también es esa opción: escríbelo en la nota.',
        'Copia el monto a pagar, en soles, como dice la declaración. Pon el día en que vence y adjunta la declaración, en PDF o foto.',
        'Toca [[Emitir orden de pago]]: sale con su número y dice «Espera a Gerencia». Aprobada pasa a «En Tesorería», y pagada queda en «Pagadas» con su constancia. Te llega el aviso en cada paso.',
        'Si ya hay una orden de ese tributo y ese mes, la ventana lo dice. Si la nueva es por un saldo, los intereses o una rectificatoria, escríbelo en la nota.',
        'Si Gerencia la rechaza, lee su motivo en la fila y toca [[Volver a emitir]]: sale otra, con otro número, que reemplaza a esa.',
        'Una orden emitida no se corrige. Si quedó mal y todavía no se paga, toca [[Anular]] con su motivo y emite otra. No se borra. Video: «Cómo emitir una orden de pago de tributos».',
      ],
      captura: {
        ruta: '/tributos?ver=todas',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Emitir orden de pago' }).first().click()
          await p.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'La ventana «Emitir una orden de pago de tributos».',
      },
    },
    {
      titulo: 'Cerrar un tributo compensado con retenciones',
      cuando: 'Cuando el IGV u otro tributo del mes se cubrió con las retenciones y no sale dinero.',
      pasos: [
        'En **Pago de tributos**, toca [[Emitir orden de pago]] y elige el tributo y el mes.',
        'En «Cómo se paga», marca «Ya lo compensé con retenciones». EsSalud y la ONP no se compensan así, y la ventana no lo ofrece.',
        'Pon el monto que cubrieron las retenciones, el vencimiento y la declaración. Si queda un saldo por pagar, va en otra orden, con su nota.',
        'Escribe el día y el número del comprobante de la compensación, adjúntalo y toca «Emitir y cerrar la orden».',
        'Queda en la pestaña «Compensadas». Gerencia recibe el aviso.',
        'Si ese mes ya tiene una orden por pagar, primero anúlala. Si la compensada quedó mal, se anula con su motivo. Video: «Cómo cerrar un tributo compensado con retenciones».',
      ],
    },
    {
      titulo: 'Cargar el recibo por honorarios que falta',
      cuando: 'Cuando a alguien le falta su recibo y Recursos Humanos todavía no lo cargó.',
      pasos: [
        'Entra a **Recibos del personal**. Abajo ves quiénes emiten recibo y hasta qué periodo lo tienen.',
        'Toca [[Cargar recibo]] y elige a la persona: salen solo quienes RR. HH. marcó en su ficha.',
        'Copia el «N.º del recibo» y la fecha de emisión. El periodo y el monto ya vienen puestos: cámbialos solo si el recibo dice otro. El sistema calcula la retención.',
        'Si dice «Tiene por sumar a su recibo:», pregunta a RR. HH. cuánto es. Marca la casilla solo si el monto del recibo ya lo lleva.',
        'Sube el PDF y toca «Cargar recibo». Queda esperando a Gerencia, y RR. HH. recibe el aviso.',
        'El de un contratista de mano de obra: entra a **Subcontratos**, abre el suyo y toca «Subir recibo por honorarios».',
        'Si Gerencia observa el de alguien del personal, sale en «Te toca»: ábrelo y toca «Contestar a Gerencia». Video: «Cómo cargar el recibo por honorarios que falta».',
      ],
    },
    {
      titulo: 'Anotar la detracción de una OS',
      cuando: 'Con cada orden de servicio, antes de que Tesorería la pague.',
      pasos: [
        'En **Órdenes de servicio**, toca [[Detracción]] en la orden y elige el tipo. La que no lleva IGV tampoco lleva detracción: eso lo marca Logística.',
        'Si el servicio no está sujeto, elígelo así y escribe por qué.',
        'Depositada la detracción o pagada la orden, el tipo ya no cambia.',
      ],
    },
    {
      titulo: 'Guardar el tipo de cambio',
      cuando: 'Cada día de trabajo, y cuando «Te toca» dice que hay días sin su cambio.',
      pasos: [
        'En **Tipo de cambio**, copia la compra y la venta que publica la SUNAT y toca [[Guardar cambio]]: con él se pasa a soles lo que está en dólares. Si te equivocaste, guárdalo otra vez con la misma fecha.',
        'Si faltan días pasados, sale la lista «Días que esperan su cambio», con qué documentos lo esperan. Empieza por el primero: toca «Registrar» en su fila. La fecha queda puesta.',
        'Copia el cambio que publicó la SUNAT ese día (si no publicó, el último anterior) y guárdalo. Vale también para los nueve días siguientes: por eso pueden salir varios de la lista a la vez.',
        'Toca «Registrar el siguiente» hasta que no quede ninguno.',
      ],
    },
    {
      titulo: 'Subir la factura de Metal Work de una unidad',
      cuando: 'Cuando el Tramitador la necesita para los papeles de la unidad.',
      pasos: [
        'Entra a **Documentación de unidades** y toca [[Abrir una unidad]]: búscala por placa, código interno o cliente.',
        'Toca [[Abrir su ficha]] y después «Subir documento». Si la factura ya está en Facturación, cuenta sola: no la subas otra vez.',
      ],
      captura: {
        ruta: '/tramites/documentacion',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Abrir una unidad' }).first().click()
          await p.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'La ventana para elegir la unidad.',
      },
    },
    {
      titulo: 'Hacer la OC de tu oficina',
      cuando: 'Cuando Contabilidad compra algo para su oficina.',
      pasos: [
        'Entra a **Mis órdenes de compra** y toca [[Nueva OC de tu área]].',
        'Elige el proveedor, la moneda y la condición de pago, y agrega cada línea con su cantidad y su precio, con IGV o sin IGV, en la unidad que dice al lado.',
        'Gerencia la aprueba y Tesorería la paga y te avisa. Cuando llega, márcala «Recibido».',
      ],
    },
  ],
}

export default puesto
