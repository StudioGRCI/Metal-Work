// Administración (ADMINISTRACION). Desde el 28/11: los subcontratos de mano de obra pasan a RR. HH.
// (PR 326), la OC de su oficina (PR 348, 352, 354, 358) y el aviso del código que pasa la entrega (PR 353).
// Áreas conectadas, entrega 2 (PR 394): el acta de conformidad la registra Administración y el estado de la OT
// sale de lo registrado. Entrega 5C (PR 407): enlaza con su OT el vehículo que entró «por enlazar» (regla 14).
// Entrega 6A y 6B (PR 408 y 409): carga la OT de la cotización que Contabilidad ya facturó, y la factura toma su
// código (regla 2); abre la OT de garantía cuando Diseño confirma la unidad, y el reclamo con la causa ya anotada
// se cierra al terminar la garantía (reglas 4 y 5).
const puesto = {
  archivo: 'Manual-de-Administracion',
  // En el banco no hay activos: estos tres salen en la ficha de cada uno (activos/formularios.tsx).
  // «Registrar entrega» sale en la cabecera de una OT terminada con la salida liberada.
  botonesSinVer: ['Cargar SOAT o seguro', 'Vender o traspasar', 'Adjuntar documento notarial', 'Registrar entrega'],
  cuenta: 'administracion',
  titulo: 'Administración',
  subtitulo: 'La OT de cada unidad, las garantías, los gastos y lo que compra la oficina',
  ficha: [
    ['Cuenta', 'administracion@\nmetalworkperusac.com'],
    ['Área', 'Administración'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Administración le da el código interno a cada unidad aprobada y sube su OT, atiende los reclamos de garantía, encarga los subcontratos de otros terceros, registra el tipo de cambio, y pide y compra lo que necesita la oficina. Consulta además los gastos del mes que registra Tesorería, las órdenes de servicio con la cuenta del proveedor y su control documental, los códigos internos, el stock, las tardanzas, las observaciones del personal, los vehículos, los clientes y los trámites.',
  columnas: {
    ves: [
      '**Administración**: Cotización, Órdenes de trabajo, Garantías, Trabajos sin orden, Subcontratos, Control de activos, Gastos del mes, Gasto operativo y Tipo de cambio.',
      '**Requerimiento de Administración**: Requerimientos, Atención de requerimiento, Órdenes de compra, Mis órdenes de compra y Stock en almacén.',
      '**Consultas** (plegado) y **Reportar**.',
    ],
    registras: [
      'La **OT** de cada unidad aprobada, con su código interno y su fecha de entrega; la pausas o la reanudas con su motivo.',
      'El **acta de conformidad** de la unidad que se entrega, y el aviso a Portería de que puede salir.',
      'La OT de **garantía** de un reclamo, o «No procede» con su motivo, y la garantía terminada.',
      'Los **subcontratos de otros terceros** y sus recibos; el **tipo de cambio**.',
      'Los **requerimientos de Administración** y la **OC de tu oficina**, que marcas «Recibido».',
      'Los **activos** de la empresa, con su SOAT, su seguro y su venta o traspaso con los documentos notariales.',
    ],
    noTeToca: [
      'Los subcontratos de mano de obra (soldadores y demás oficios): RR. HH.',
      'Aprobar cotizaciones, compras o servicios: Gerencia General.',
      'Pagar: Tesorería.',
      'Registrar los gastos del mes: Tesorería, al pagarlos, con su comprobante. Tú los consultas y bajas su reporte.',
      'Personal y Configuración: el administrador del sistema.',
      'Borrar: un documento numerado se anula con su motivo.',
    ],
  },
  nuevo: [
    'El **acta de conformidad la registras tú**: cuando la OT está terminada y su salida liberada, toca [[Registrar entrega]] en su cabecera, con quién recibe, su cargo, los meses de garantía y tus observaciones. La OT pasa sola a «Entregada». Si ya la entregó la salida del vehículo, el botón se llama «Registrar acta»: sin acta no se marca «Facturada».',
    'El **estado de la OT sale de lo registrado**: el primer registro del taller la pasa a «En proceso»; a «Terminada», cuando Maestranza, Producción y Acabados cierran su etapa; y el acta o la salida del vehículo, a «Entregada». La cabecera dice desde cuándo, por qué y qué le falta para terminar. Iniciarla ya no pide etapas.',
    '**La OT cuyo código no tiene etapas no termina sola**: cuando la unidad esté lista, la terminas tú con **Dar por terminada**, arriba en la OT. Si el taller no reportó el 100 %, te pide el motivo. Si te equivocaste, **Deshacer el término** la devuelve, con su motivo, mientras no se entregue.',
    'En **Órdenes de trabajo**, el filtro «Falta el acta» junta las terminadas que esperan su acta y las entregadas sin ella (por la salida del vehículo), estas con su marca «Sin acta».',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    '**Control de activos**: registras cada vehículo y equipo de la empresa con su placa, modelo y VIN, cargas su SOAT y su seguro con el vencimiento (te avisa a ti y a Gerencia a los 30, 15 y 7 días) y registras su venta o traspaso con los documentos notariales. Tesorería sube el pago; Contabilidad y Gerencia lo consultan. Bajas su reporte en Excel o PDF.',
    '**Gastos del mes**: los registra Tesorería al pagarlos, con su comprobante. Ves cuánto se va gastando en el año, el mes, la semana y el día, y bajas el reporte en Excel o PDF.',
    '**Órdenes de servicio** (en Consultas): cada OS con la cuenta del proveedor, que también sale en su PDF, y su control documental: la conformidad del supervisor, la factura, la guía, el informe y el voucher de la detracción. Sin cuenta, Gerencia la aprueba con un motivo, y Tesorería no la paga hasta que Logística la registre.',
    '**Mis órdenes de compra**: haces la OC de lo de tu oficina sin requerimiento. Gerencia la aprueba, Tesorería la paga y te avisa a ti y a tu área, y cuando llega la marcas «Recibido». No pasa por el almacén ni por el conductor.',
    'El PDF de una OC que espera a Gerencia ya se descarga, con la marca **POR APROBAR** en cada hoja: no se envía al proveedor. La franja «COMPRA PARA» dice si es para PRODUCCIÓN u OFICINA.',
    'En **Órdenes de compra** ves solo las OC que te tocan, ya no las de las otras áreas.',
    '**Subcontratos**: los de mano de obra los lleva RR. HH.; tú registras los de otros terceros y consultas los de RR. HH. en su pestaña.',
    'En **Subcontratos**, el buscador encuentra al contratista por nombre, apellido, RUC o número, y su **ficha** junta su foto, sus trabajos y sus recibos con el archivo y el voucher. El reporte de sus trabajos sale por año, mes, semana o día.',
    'Cuando el término de un código pasa la entrega al cliente, te llega un aviso con su OT. La entrega no se mueve sola.',
    'Tu menú separa **Compras de oficina** (RQ y atención de oficina, OC de oficina, Mis órdenes de compra, Insumos de oficina y Proveedores de Administración) de **Compras de planta** (RQ y OC de planta, y stock).',
    '**Órdenes de compra**: buscas por número, proveedor, RUC o código interno, con fechas y contado o crédito, y bajas el reporte del periodo en Excel, PDF o Word. Cada insumo se compara con la última compra al mismo proveedor y a otro, y el visor junta la OC, la factura y la guía.',
    '**Insumos de oficina**: tu propia base, con códigos ADM-…. Solo tú das de alta, sacas o sumas un insumo; la planta no la ve.',
    '**Cotización**: archivas la que el cliente no compró, con su motivo; sale de lo pendiente y se conserva tal cual. Tú y Gerencia la pueden desarchivar. Cada tarjeta dice cuántas unidades están en producción y cuánto falta cobrar, y el reporte sale por año, mes, semana o día en Excel y PDF.',
    'Al cargar el código y la OT de una cotización aprobada, el **código interno sale armado** desde el último de esa carrocería, con el correlativo que sigue; lo puedes corregir antes de guardar, y si otra unidad ya lo tomó te lo dice.',
    'En la **OT** subes la **OC del cliente**, descargas la OT en PDF, Word o Excel con el logo y bajas el reporte de OT por periodo. La pestaña **Documentos** junta la OT, la OC del cliente, la cotización, la ficha técnica y el cronograma.',
    'En **Subcontratos**, «Estado de cuenta» baja en Excel lo que se debe a cada contratista a una fecha de corte, con el modelo de la empresa.',
    '**La cotización que Contabilidad facturó antes de su OT**: te llega a «Te toca» y a «Entre áreas» como «Carga la OT de la cotización con su código interno». Al subir el PDF de la OT, la ventana dice que ya tiene factura y que tomará el código que pongas; al guardar, la factura lo toma sola y tu pendiente se cierra.',
    '**Garantías de una unidad por confirmar**: si Ventas registró el reclamo con la unidad «por confirmar», su OT de garantía se abre cuando Diseño la confirma en Unidades. Si Calidad ya anotó la causa con el taller trabajando, al dar por terminada la garantía el reclamo se cierra en el acto.',
    '**El vehículo que entra sin OT lo enlazas tú**: Requerimientos registra el chasis que llega a fabricación sin código ni OT, y en **Vehículos** su fila dice «OT por enlazar». Con «Enlazar con su OT» eliges su código, entre los que ya tienen OT y esperan su vehículo.',
  ],
  tareas: [
    {
      titulo: 'Registrar un activo y su SOAT',
      cuando: 'Cuando la empresa compra un vehículo o un equipo, o cuando se renueva su SOAT o su seguro.',
      pasos: [
        'En **Control de activos**, toca [[Registrar activo]]: clase, qué es, marca, modelo, año, placa y VIN.',
        'Abre su ficha y toca [[Cargar SOAT o seguro]]: aseguradora, desde y hasta cuándo vale, la prima y la póliza escaneada. A Tesorería le llega el aviso para pagarlo.',
        'Al renovarlo, cargas la póliza nueva: la que vence más tarde es la que vale. Una mal cargada se anula con su motivo.',
      ],
      captura: { ruta: '/activos', pie: 'Los activos, con lo que vence en 30 días arriba.' },
    },
    {
      titulo: 'Vender o traspasar un activo',
      cuando: 'Cuando la empresa vende o traspasa un vehículo o un equipo.',
      pasos: [
        'En su ficha, toca [[Vender o traspasar]]: a quién, su RUC o DNI, el precio y la notaría.',
        'Toca [[Adjuntar documento notarial]] y sube el acta o el contrato. Contabilidad, Tesorería y Gerencia reciben el aviso.',
      ],
    },
    {
      titulo: 'Darle código interno y OT a una cotización aprobada',
      cuando: 'Cuando Gerencia General aprueba una cotización: te llega a «Te toca».',
      pasos: [
        'Entra a **Cotización**, pestaña «Aprobadas que esperan OT», o a **Órdenes de trabajo**.',
        'Toca [[Cargar la OT]] de cada unidad. En su tarjeta, **Crear la OT** la hace en el sistema: el número sale solo, la ficha técnica parte de la plantilla de la carrocería y la ajustas a lo que pidió el cliente, con su código interno y la fecha de entrega comprometida. El PDF sale sin precios ni forma de pago. Se puede emitir sin fecha de entrega: su PDF dice «Por definir». Mientras el taller no empiece, en el Resumen de la OT **Corregir la ficha** cambia la ficha y los accesorios con su motivo; el sistema arma el PDF de la versión nueva (que también toma la fecha de entrega que tenga la OT) y avisa a Diseño, Producción y Gerencia. Los PDF de las versiones anteriores quedan como historia.',
        'Si la OT ya está hecha en papel, **Subir el PDF de la OT** sigue en la misma tarjeta, por si pasa algo.',
        'Sin la OT, el código y la fecha, Diseño, el taller y el seguimiento de entregas no tienen con qué trabajar.',
        'Si hay que detener una OT, páusala con su motivo; reanúdala igual. La supervisión del taller recibe el aviso.',
      ],
    },
    {
      titulo: 'Cargar la OT de una cotización ya facturada',
      cuando: 'Cuando Contabilidad facturó una cotización antes de su OT: te llega a «Te toca».',
      pasos: [
        'En el **Dashboard**, «Te toca» dice que un documento siguió sin tu paso: ábrelo. En **Entre áreas**, la fila dice la factura, su cotización y lo que se espera de ti; toca «Abrir».',
        'Llegas a la cotización en **Cotización**. Toca «Subir el PDF de la OT»: la ventana te dice que ya tiene factura y que tomará el código interno que pongas. «Crear la OT» te lo dice igual. Revisa bien el código: con la factura, después ya no se corrige.',
        'Pon el código interno, el PDF y el número de la OT, como siempre, y toca «Guardar código y OT».',
        'La cotización queda con su código y su OT, la factura toma el código sola y tu pendiente se cierra. Video: «Cómo cargar la OT de una cotización ya facturada».',
      ],
    },
    {
      titulo: 'Enlazar un vehículo con su OT',
      cuando: 'Cuando Requerimientos registra un chasis que entró a fabricación sin su código ni OT.',
      pasos: [
        'En **Vehículos**, arriba se dice cuántos vehículos esperan su OT. Su fila dice «OT por enlazar».',
        'Toca «Enlazar con su OT». Solo salen los códigos que ya tienen su OT y esperan su vehículo: elige el suyo y toca «Enlazar».',
        'El vehículo queda con su OT y el código entra a la planta. Tu pendiente se cierra.',
      ],
    },
    {
      titulo: 'Registrar el acta de conformidad',
      cuando: 'Cuando la OT está terminada y su salida liberada: te llega a «Te toca».',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT terminada. La cabecera dice desde cuándo está terminada y por qué: nadie la pasó a mano.',
        'Ve a la pestaña **Entrega**: la tarjeta «Salida de la unidad» dice que la salida ya está liberada y que el siguiente paso es tuyo.',
        'Toca [[Registrar entrega]], arriba a la derecha en la cabecera: quién recibe la unidad, su cargo, los meses de garantía y tus observaciones. Guárdala: la OT pasa a «Entregada».',
        'Sigue con el aviso a Portería de que la unidad puede salir. El acta queda con su número y no se borra.',
      ],
    },
    {
      titulo: 'Atender un reclamo de garantía',
      cuando: 'Cuando Ventas registra un reclamo: te llega el aviso y espera su OT.',
      pasos: [
        'Entra a **Garantías** y abre el reclamo que dice «Espera su OT». Si dice «Unidad por confirmar», primero Diseño la confirma en Unidades; entonces sí abres su OT.',
        'Si procede, abre su OT de garantía: es la OT de garantía de siempre, que aprueba Gerencia.',
        'Si no es una garantía, ciérralo como «No procede» y escribe por qué.',
        'Cuando el taller termina, en la OT da por terminada la garantía con lo que se hizo: la OT pasa sola a «Terminada». Si Calidad ya anotó la causa, el reclamo se cierra en ese momento; si no, le avisa a Calidad, que la anota y lo cierra.',
      ],
    },
    {
      titulo: 'Hacer la OC de tu oficina',
      cuando: 'Cuando la oficina compra algo sin requerimiento.',
      pasos: [
        'Entra a **Mis órdenes de compra** y toca [[Nueva OC de tu área]].',
        'Elige el proveedor, la moneda y la condición de pago, y agrega cada línea con su precio (con o sin IGV). El número OC-…-MW lo pone el sistema.',
        'Espera la aprobación de Gerencia. Mientras tanto su PDF sale con la marca POR APROBAR.',
        'Tesorería la paga y te avisa. Cuando llega, toca «Recibido».',
      ],
      captura: {
        ruta: '/compras/mi-area',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Nueva OC de tu área' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana para la OC de tu oficina.',
      },
    },
    {
      titulo: 'Encargar un subcontrato de otros terceros',
      cuando: 'Cuando un trabajo que no es mano de obra lo hace alguien de fuera.',
      pasos: [
        'Entra a **Subcontratos** y toca [[Nuevo subcontrato]].',
        'Elige el subcontratista, escribe qué trabajo se le encarga, para qué área va y el código interno.',
        'Pon lo pactado, el inicio, el término previsto y, si lo tienes, el contrato. Contra cada subcontrato subes sus recibos; Tesorería los paga.',
      ],
    },
    {
      titulo: 'Ver cuánto se gasta y bajar el reporte',
      cuando: 'Cuando quieres saber cuánto se va gastando en servicios del local y gastos de operación.',
      pasos: [
        'Entra a **Gastos del mes**: arriba, lo gastado en el año, el mes, la semana y hoy, por el día del pago.',
        'Cada gasto lleva el comprobante que subió Tesorería; ábrelo desde su fila.',
        'Abre **Reporte en Excel o PDF**, elige el periodo y descárgalo.',
      ],
    },
    {
      titulo: 'Pedir lo que necesita la oficina con un requerimiento',
      cuando: 'Cuando Administración necesita algo que puede estar en el almacén.',
      pasos: [
        'Entra a **Requerimientos** y toca [[Nuevo requerimiento de Administración]].',
        'Elige el área que lo necesita, a qué se carga y el código interno; escribe la justificación.',
        'Agrega cada insumo con su cantidad. Sale como RQA y pasa primero por Almacén.',
        'Lo que Almacén no tiene lo compras tú desde **Atención de requerimiento** ([[Lo estoy comprando]] o [[Generar OC]]).',
      ],
    },
  ],
}

export default puesto
