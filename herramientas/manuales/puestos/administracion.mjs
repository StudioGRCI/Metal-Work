// Administración (ADMINISTRACION). Desde el 28/11: los subcontratos de mano de obra pasan a RR. HH.
// (PR 326), la OC de su oficina (PR 348, 352, 354, 358) y el aviso del código que pasa la entrega (PR 353).
// Áreas conectadas, entrega 2 (PR 394): el acta de conformidad la registra Administración y el estado de la OT
// sale de lo registrado. Entrega 5C (PR 407): enlaza con su OT el vehículo que entró «por enlazar» (regla 14).
// Entrega 6A y 6B (PR 408 y 409): carga la OT de la cotización que Contabilidad ya facturó, y la factura toma su
// código (regla 2); abre la OT de garantía cuando Diseño confirma la unidad, y el reclamo con la causa ya anotada
// se cierra al terminar la garantía (reglas 4 y 5).
// Al 23/12/2026: la OT creada en el sistema y su ficha (PR 389, 391, 392), el cambio de cliente y el intercambio
// (PR 401 y 403), los accesorios con el taller empezado (PR 406), el término de la OT sin etapas (PR 435), los días
// que esperan su cambio (PR 430) y el diseño de cada código (PR 420). Lo anterior al 12/12 pasó a la nota de su pantalla.
// También del 23/12: el visor de PDF y fotos (PR 427), el acta mal registrada que se anula (PR 443), y el margen al cierre,
// el costo aparte y los códigos sin unidad registrada (PR 445).
// El código que se confirma antes de guardar la OT (PR 442), el precio por unidad en la OC (PR 447), las tardanzas justificadas
// (PR 448), y la pestaña «Archivos» con la lista más corta de Códigos internos (PR 453).
const puesto = {
  archivo: 'Manual-de-Administracion',
  // En el banco no hay activos: estos tres salen en la ficha de cada uno (activos/formularios.tsx).
  // «Registrar entrega» sale en la cabecera de una OT terminada con la salida liberada.
  // «Corregir la ficha» y «Cambiar accesorios» salen en la OT creada en el sistema: las del banco se cargaron en PDF.
  // «Liberar salida» sale en una OT terminada sin liberar: el banco no tiene ninguna.
  botonesSinVer: ['Cargar SOAT o seguro', 'Vender o traspasar', 'Adjuntar documento notarial', 'Registrar entrega', 'Corregir la ficha', 'Cambiar accesorios', 'Liberar salida'],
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
    'Administración le da el código interno a cada unidad aprobada y crea su OT en el sistema, atiende los reclamos de garantía, encarga los subcontratos de otros terceros, registra el tipo de cambio, y pide y compra lo que necesita la oficina. Consulta además los gastos del mes que registra Tesorería, las órdenes de servicio con la cuenta del proveedor y su control documental, los códigos internos, el stock, las tardanzas, las observaciones del personal, los vehículos, los clientes y los trámites.',
  columnas: {
    ves: [
      '**Códigos internos**, arriba del menú.',
      '**Administración**: Cotización, Órdenes de trabajo, Garantías, Trabajos sin orden, Subcontratos, Control de activos, Gastos del mes, Gasto operativo y Tipo de cambio.',
      '**Compras de oficina** (plegado): RQ de oficina, Atención de requerimiento, OC de oficina, Mis órdenes de compra, Insumos de oficina y Proveedores de Administración.',
      '**Compras de planta** (plegado): RQ de planta, OC de planta y Stock en almacén.',
      '**Consultas**: Órdenes de servicio, Evaluación de desempeño, Tardanzas, Observaciones, Recibos del personal, Indicadores del personal, Vehículos, Clientes, Trámites, Documentación de unidades y Reporte PRODUCE.',
      '**Reportar**.',
    ],
    registras: [
      'La **OT** de cada unidad aprobada, con su código interno y su fecha de entrega, y la orden sin cotización; la pausas con su motivo y la reanudas.',
      'Los cambios de una OT: su **ficha**, sus **accesorios** o su **cliente**, siempre con su motivo.',
      'El **término de la OT** cuyo código no tiene etapas.',
      'El **acta de conformidad** de la unidad que se entrega, su anulación si salió mal, y el aviso a Portería de que puede salir.',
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
    '**La OT se hace en el sistema**: en la tarjeta de la cotización aprobada, toca **Crear la OT**. El número sale solo y el sistema arma el PDF, sin precios. La **orden sin cotización** (una reparación, una garantía, un trabajo suelto) también. Subir el PDF del papel queda por si pasa algo.',
    '**Corriges la ficha de una OT** mientras el taller no empiece, con su motivo. Con el taller ya empezado, cambias solo los **accesorios**, con aviso a cada área.',
    '**El código interno que ya tiene trabajo no se cambia**: en «Editar OT» sale con un candado y te dice qué tiene registrado (requerimientos, compras, horas, etapas). Con otro código, ese trabajo quedaría suelto. Si nadie lo usó todavía, lo corriges como siempre. Lo demás de la OT se sigue corrigiendo.',
    '**Al cargar una OT, el código se confirma antes de guardar**: si ya tiene cosas registradas, si es de la unidad de otra OT o si lo registrado quedó en el código de una OT anulada, la pantalla te pregunta. Así una unidad no queda partida en dos códigos.',
    '**Le pones el cliente a la OT que abrió el taller**, con «Poner el cliente», en su Resumen. Si ese cliente ya tenía una unidad con la misma placa, la OT pasa a ella con su código, y la pantalla te lo dice.',
    '**Cambias de cliente la unidad de una OT**: pasa a otra venta aprobada, o se intercambia con otra OT de la misma carrocería. La OT conserva su número y su código, y cada área marca «Enterado».',
    'El **estado de la OT sale de lo registrado**: el primer registro del taller la pasa a «En proceso»; a «Terminada», cuando Maestranza, Producción y Acabados cierran su etapa; y el acta o la salida del vehículo, a «Entregada». La cabecera dice desde cuándo, por qué y qué le falta para terminar.',
    '**La OT cuyo código no tiene etapas no termina sola**: cuando la unidad esté lista, la terminas tú con **Dar por terminada**. Si te equivocaste, la deshaces con su motivo mientras no se entregue.',
    'El **acta de conformidad la registras tú**, cuando la OT está terminada y su salida liberada. Si ya la entregó la salida del vehículo, el botón se llama «Registrar acta»: sin acta no se marca «Facturada». El filtro «Falta el acta» las junta.',
    '**El acta mal registrada la anulas tú**, con su motivo, y registras la correcta. Se puede mientras la OT no esté «Facturada». El acta anulada conserva su número y a Gerencia le llega el aviso.',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    '**La cotización que Contabilidad facturó antes de su OT** te llega a «Te toca» y a «Entre áreas». Al guardar su OT, la factura toma el código sola.',
    '**Garantías**: el reclamo de una unidad «por confirmar» espera a que Diseño la confirme en Unidades. Si Calidad ya anotó la causa, el reclamo se cierra al dar por terminada la garantía.',
    '**El vehículo que entra sin OT lo enlazas tú**: en **Vehículos**, su fila dice «OT por enlazar».',
    'En **Tipo de cambio**, la lista «Días que esperan su cambio» trae los días pasados con documentos en dólares que no lo tienen. El recordatorio le llega a Contabilidad; tú también los puedes registrar.',
    'Cada código interno lleva su **diseño**: el plano general o una imagen de la unidad, que pone el Tramitador. Lo ves al lado del código en **Códigos internos**; abre el código y tócalo para verlo en grande. Si falta o está equivocado, avísale.',
    '**Órdenes de servicio** (en Consultas): si el proveedor no tiene cuenta, Gerencia la aprueba con un motivo y Tesorería no la paga hasta que Logística la registre.',
    'En «Por comprar» de **Atención de requerimiento**, cada insumo dice su **proveedor**: así juntas en una orden lo del mismo proveedor.',
    '**En la OC, el precio dice por qué unidad va**, por ejemplo «Precio unitario por KG». Si el material se cuenta en otra unidad que la pedida, la cantidad viene vacía y al lado dice en cuál escribirla.',
    '**La OC de un área ya suma al costo**: desde que Gerencia la aprueba entra en **Códigos internos**, en «Gastos y caja». Al cerrar el costeo, el sistema te avisa si queda alguna esperando a Gerencia.',
    '**Evaluación de desempeño**: evalúas a la gente de tu oficina y la envías a RR. HH.; las de los demás jefes las consultas. **Indicadores del personal** junta las tardanzas, los permisos y las faltas, por área y por persona. **Recibos del personal** se consulta.',
    'En **Clientes**, cada uno lleva su clasificación (frecuente, ocasional, potencial o sin movimiento), que calcula el sistema, y su última compra.',
    '**Documentación de unidades** y **Reporte PRODUCE** (en Consultas): la hoja de cada unidad y el reporte del trimestre. En **Trámites**, la vista «Por renovar» junta los documentos que ya vencieron y nadie renovó. Los lleva el Tramitador.',
    'Los **PDF y las fotos se abren ahí mismo**, encima de la pantalla: acercas, giras y pasas de uno a otro. En **Documentos** de la OT y de la OC, el que eliges se ve al lado y «Ampliar» lo pone a pantalla completa; en el teléfono se abre directo en grande. «Descargar» lo baja y «Abrir aparte» lo abre en otra pestaña.',
    '**Margen al cierre**: con el costeo ya cerrado, Códigos internos, el Expediente de la OT y la ficha de la unidad muestran el margen de ese día, que ya no se mueve. Si algo cambió después, debajo dice «hoy sería» y el porcentaje.',
    'La **garantía y el mantenimiento salen con su propio costo**, ya no con el de la fabricación: en tu Dashboard, cada OT lleva el suyo. En la ficha de la unidad, «Costo aparte» los suma; la abres desde el Resumen de la OT, con «Ver todo lo que se le hizo a esta unidad».',
    'En **Códigos internos**, el filtro **Sin unidad registrada** junta los códigos con costo o documentos que ninguna unidad ni OT lleva. Revísalos uno por uno: su costo queda suelto.',
    'Cada código interno tiene la pestaña **Archivos**: sus planos, la OT, la cotización, las facturas, los trámites y las fotos del ingreso y la salida, juntos. Los DXF y las fotos de los reportes diarios no te salen: los abren otras áreas.',
    'La lista de **Códigos internos es más corta**: en el teléfono, cada uno muestra lo principal y «Más» abre el resto. Dentro del código, las cifras van enteras en Avance y Costeo; en las demás pestañas, en una línea que se abre al tocarla.',
    '**Tardanzas** muestra cada llegada tarde del mes y, en «Justificadas», las que justificó RR. HH., con su motivo. Esas ya no cuentan para el descuento.',
    '**Avisos nuevos**: cuando se anula una OT y su venta espera otra, cuando Tesorería libera una salida y falta el acta, cuando se anula la OT de garantía de un reclamo y cuando Tesorería paga un SOAT o un seguro.',
  ],
  tareas: [
    {
      titulo: 'Darle código interno y OT a una cotización aprobada',
      cuando: 'Cuando Gerencia General aprueba una cotización: te llega a «Te toca».',
      pasos: [
        'Entra a **Cotización** y elige el filtro «Aprobadas que esperan OT». Desde **Órdenes de trabajo**, [[Cargar la OT]] te lleva a la misma tarjeta.',
        'En la tarjeta de la venta, toca [[Crear la OT]]. Si son varias unidades, el botón dice cuál falta: «Crear la OT 2 de 2».',
        'Revisa el **código interno**: sale sugerido desde el último de esa carrocería, con el correlativo que sigue. Corrígelo si hace falta.',
        'Pon el tipo de unidad y la fecha de entrega al cliente. Se puede emitir sin fecha: queda pendiente en Órdenes de trabajo y el PDF dice «Por definir».',
        'Revisa la **ficha técnica** y los accesorios: parten de la plantilla de la carrocería y los ajustas a lo que pidió el cliente.',
        'Toca **Emitir la OT**. El número sale solo y el sistema arma el PDF, sin precios ni forma de pago. La OT ya nace aprobada: Diseño la recibe y a Gerencia le llega el aviso.',
        'Si en su lugar dice «La OT todavía no se emitió: confirma el código.», lee la pregunta. Marca la casilla si lo que dice es cierto, o toca «Cambiar el código». Si te ofrece «Usar» el código de una OT anulada y es el mismo vehículo, úsalo. Después toca otra vez **Emitir la OT**.',
        'Si la OT ya está hecha en papel, usa **Subir el PDF de la OT**, en la misma tarjeta. Te hace las mismas preguntas del código.',
        'Si hay que detener una OT en proceso, toca «Pausar» y escribe el motivo; para seguir, «Reanudar». La supervisión del taller recibe el aviso.',
      ],
      captura: {
        ruta: '/cotizaciones/pdf',
        antes: async (p) => {
          await p.getByRole('link', { name: 'Crear la OT' }).first().click()
          await p.waitForURL('**/ordenes/crear**')
          await p.waitForTimeout(1200)
        },
        pie: 'Crear la OT: el número y el código sugerido arriba; abajo, la ficha técnica de la plantilla.',
      },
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
      titulo: 'Crear una OT sin cotización',
      cuando: 'Cuando entra una reparación, una garantía o un trabajo que no salió de una cotización.',
      pasos: [
        'En **Órdenes de trabajo**, toca [[Orden sin cotización]].',
        'Elige el cliente y su unidad. En «Trabajo a realizar», pon el tipo de trabajo y escribe qué se va a hacer.',
        'En «El documento de la OT» viene marcado «Crearla en el sistema»: el número sale solo y el sistema arma el PDF con la ficha técnica, sin precios.',
        'Si ya está hecha en papel, elige «Subir el PDF de su papel», con el número que trae.',
        'Toca **Registrar la OT** (con el PDF del papel dice «Registrar orden»). Queda en borrador hasta que Gerencia la aprueba; entonces Diseño define las etapas.',
      ],
    },
    {
      titulo: 'Corregir los datos de una OT',
      cuando: 'Cuando una OT tiene mal el trabajo, la prioridad, la fecha de entrega, el código interno o los datos del vehículo.',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT. En el Resumen, tarjeta «Cliente y unidad», toca [[Editar OT]].',
        'Corrige lo que haga falta. El número de la OT no cambia.',
        'El **código interno** se corrige solo si nadie registró nada con él. Si sale con candado, la pantalla te dice por qué; «Ver todo lo registrado» muestra la lista completa.',
        'Si el código nuevo ya tiene cosas registradas y no es de ninguna unidad, revisa que sean de esta y marca «Sí, lo registrado en … es de esta unidad.». Si ya es de otra unidad, no se guarda: el mensaje dice de qué OT y de qué cliente es.',
        'Escribe el motivo y toca **Guardar con historial**.',
        'La marca, el modelo, el año y el responsable se corrigen aparte, en «Datos del trabajo», con «Editar vehículo y responsable». El chasis lo corrige Ventas o Diseño, en Unidades.',
      ],
    },
    {
      titulo: 'Corregir la ficha o los accesorios de una OT',
      cuando: 'Cuando el cliente cambia algo de una OT creada en el sistema.',
      pasos: [
        'Abre la OT. En el Resumen, busca «Ficha técnica de la OT» y ábrela.',
        'Si el taller **no ha empezado**, toca [[Corregir la ficha]]: escribe el motivo, cambia lo que haga falta y toca **Guardar la versión 2** (o la que siga). Les avisa a Diseño, Producción y Gerencia.',
        'Si el taller **ya empezó**, toca [[Cambiar accesorios]]: escribe el motivo, corrige la lista, revisa «Lo que va a cambiar» y toca **Guardar y avisar a las áreas**. Cada área marca «Enterado». Lo demás de la ficha ya no se corrige: anótalo como observación en la OT.',
        'El accesorio que ya tenía el visto bueno del taller y cambia lo pierde: queda «Por revisar» en la ficha de taller.',
        'El número de la OT no cambia y el sistema arma el PDF de la versión nueva. «Historia de la ficha» guarda cada versión con su motivo.',
      ],
    },
    {
      titulo: 'Cambiar de cliente la unidad de una OT',
      cuando: 'Cuando un cliente ya no se lleva la unidad y otro sí, o cuando dos clientes cambian de unidad entre sí.',
      pasos: [
        'Abre la OT. En el Resumen, tarjeta «Cliente y unidad», toca [[Cambiar de cliente]].',
        'Elige **Pasar a otra venta** y la cotización aprobada del nuevo cliente, de la misma carrocería y que todavía espera su OT.',
        'O elige **Intercambiar con otra OT** y la OT del otro cliente. La pantalla compara el avance y la entrega de las dos. Se mueven juntas o ninguna.',
        'Pon la fecha de entrega (las dos, si es un intercambio) y el «Motivo del cambio»: lo leen todas las áreas.',
        'Marca «Confirmo…» y toca **Cambiar de cliente y avisar** o **Intercambiar y avisar**. Cada OT conserva su número y su código. La venta del primer cliente sigue vigente y espera su nueva OT.',
        'En «Ver quién se alineó» ves qué áreas ya marcaron «Enterado».',
        'No se puede si Tesorería ya liberó la salida o si la unidad ya se entregó. Si está facturada, Contabilidad anula primero esa factura.',
      ],
    },
    {
      titulo: 'Dar por terminada una OT sin etapas',
      cuando: 'Cuando la unidad está lista y su código no tiene etapas. Si el taller ya reportó el 100 %, te llega el aviso.',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT. Con el 100 % reportado, arriba dice «Por terminar».',
        'Comprueba con el taller que la unidad está lista y toca [[Dar por terminada]].',
        'Si el taller reportó menos del 100 %, escribe «Por qué la das por terminada». Con el 100 %, la nota es opcional.',
        'Confirma en la ventana. Se abren los trámites de la unidad para el Tramitador. Si su vehículo está en la planta, a Requerimientos le llega el aviso.',
        'Si te equivocaste, toca **Deshacer el término** y escribe por qué. Se puede mientras la unidad no se entregue.',
        'Si después el código recibe su primera etapa, la OT vuelve a abrirse hasta que las tres áreas cierren la suya.',
      ],
      captura: {
        ruta: '/ordenes',
        antes: async (p) => {
          await p.getByRole('link', { name: '0006-2026' }).first().click()
          await p.getByRole('button', { name: 'Dar por terminada' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana dice cuánto reportó el taller. Con menos del 100 %, pide el motivo.',
      },
    },
    {
      titulo: 'Registrar el acta de conformidad',
      cuando: 'Cuando la OT está terminada y su salida liberada: te llega a «Te toca».',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT terminada. La cabecera dice desde cuándo está terminada y por qué: las áreas cerraron sus etapas, o la diste por terminada tú.',
        'Ve a la pestaña **Entrega**: la tarjeta «Salida de la unidad» dice cuál es el siguiente paso y de quién.',
        'Si falta la liberación, la hace Tesorería. Si ya comprobaste que el cliente está al día, también la puedes registrar tú: escribe la «Constancia» (cómo se comprobó) y toca [[Liberar salida]].',
        'Con la salida liberada, toca [[Registrar entrega]], arriba a la derecha en la cabecera: quién recibe la unidad, su cargo, los meses de garantía y tus observaciones. Guárdala: la OT pasa a «Entregada».',
        'En la misma tarjeta, toca **Avisar a portería**: la unidad ya puede salir. El acta queda con su número y no se borra: si salió mal, se anula y se registra otra (la tarea que sigue).',
        'Cuando la unidad salió, escribe ahí mismo quién la retiró, marca la casilla de confirmación y toca **Registrar salida física**. Si Requerimientos ya registró la salida del vehículo, el botón dice «Registrar constancia».',
      ],
    },
    {
      titulo: 'Anular un acta mal registrada y registrar la correcta',
      cuando: 'Cuando el acta se registró en otra OT, con otra garantía o con otro nombre. Se puede mientras la OT no esté «Facturada».',
      pasos: [
        'Abre la OT y ve a la pestaña **Entrega**. En «Salida de la unidad», debajo de «Acta de entrega», toca [[Anular el acta]].',
        'La ventana dice dónde está la unidad, según el registro de su vehículo, y cómo queda la OT. Si no hay registro, te pregunta: responde «Sí, ya se entregó» o «No, sigue en la planta».',
        'Si te pregunta por la constancia de salida y también está mal, márcala. Escribe **Por qué se anula**, con 10 letras o más: queda a la vista en la OT, y a Gerencia le llega en su aviso. Confirma con «Anular el acta».',
        'Si la unidad **ya se entregó**, la OT sigue «Entregada». Toca «Registrar acta», arriba, y llena la correcta: conserva la fecha de entrega y los pasos de la salida. Si hay que repetir alguno, la ventana te lo dijo.',
        'Si la unidad **sigue en la planta**, la OT vuelve a «Terminada». Registra la correcta con «Registrar entrega» y da otra vez el aviso a portería.',
        'El acta anulada queda con su número y su motivo en «Acta anulada (1)», en la misma pestaña, y en el Expediente. Ahí la ven también Tesorería y Contabilidad. Mientras falte la correcta, la OT no se marca «Facturada».',
        'La OT de garantía o de mantenimiento no necesita otra acta. La registras solo si el cliente la pide.',
      ],
      captura: {
        ruta: '/ordenes?estado=ENTREGADA',
        antes: async (p) => {
          await p.getByRole('link', { name: '0004-2026' }).first().click()
          await p.waitForURL(/\/ordenes\/[0-9a-f-]{36}/)
          await p.goto(`${p.url().split('?')[0]}?vista=entrega`)
          await p.getByRole('button', { name: 'Anular el acta' }).first().click()
          await p.getByRole('dialog').getByText('Por qué se anula').waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'La ventana dice dónde está la unidad y cómo queda la OT. El motivo es obligatorio.',
      },
    },
    {
      titulo: 'Atender un reclamo de garantía',
      cuando: 'Cuando Ventas registra un reclamo: te llega el aviso y espera su OT.',
      pasos: [
        'Entra a **Garantías** y abre el reclamo que dice «Espera su OT». Si dice «Unidad por confirmar», primero Diseño la confirma en Unidades; entonces sí abres su OT.',
        'Si procede, toca [[Abrir su OT de garantía]]: el cliente y la unidad ya vienen del reclamo. Describe el trabajo y regístrala. El número sale solo y el sistema arma su PDF. La aprueba Gerencia.',
        'Si no es una garantía, ciérralo como «No procede» y escribe por qué.',
        'Cuando el taller termina, en la OT toca «Dar por terminada la garantía»: la OT pasa a «Terminada» y no se deshace. Si Calidad ya anotó la causa, el reclamo se cierra en ese momento; si no, le avisa a Calidad, que la anota y lo cierra.',
      ],
      captura: {
        ruta: '/garantias',
        antes: async (p) => {
          await p.getByRole('link', { name: 'RG-0001-2026' }).first().click()
          await p.waitForURL('**/garantias/**')
          await p.waitForTimeout(900)
        },
        pie: 'Un reclamo que espera su OT: arriba, «Abrir su OT de garantía» y «No procede».',
      },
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
      titulo: 'Hacer la OC de tu oficina',
      cuando: 'Cuando la oficina compra algo sin requerimiento.',
      pasos: [
        'Entra a **Mis órdenes de compra** y toca [[Nueva OC de tu área]].',
        'Elige el proveedor, la moneda y la condición de pago, y agrega cada línea con su cantidad y su precio (con o sin IGV), en la unidad que dice al lado, como «Precio unitario por UND». El número OC-…-MW lo pone el sistema.',
        'Espera la aprobación de Gerencia: desde ese momento suma al costo del código que pusiste. Mientras tanto su PDF sale con la marca POR APROBAR.',
        'Tesorería la paga y te avisa. Con «Adjuntar» subes la factura o la boleta, y cuando llegue todo, toca «Recibido»: no se deshace.',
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
      titulo: 'Pedir lo que necesita la oficina con un requerimiento',
      cuando: 'Cuando Administración necesita algo que puede estar en el almacén.',
      pasos: [
        'Entra a **RQ de oficina** (en Compras de oficina) y toca [[Nuevo requerimiento de Administración]].',
        'Elige el área que lo necesita, a qué se carga y el código interno; escribe la justificación.',
        'Agrega cada insumo con su cantidad. Sale como RQA y pasa primero por Almacén.',
        'Lo que Almacén no tiene lo compras tú desde **Atención de requerimiento** ([[Lo estoy comprando]] o [[Generar OC]]). Si la cantidad viene vacía, el material se cuenta en otra unidad que la pedida: escríbela en la que dice al lado.',
      ],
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
      titulo: 'Registrar el tipo de cambio',
      cuando: 'Cada día, y cuando falta el de un día pasado con documentos en dólares.',
      pasos: [
        'En **Tipo de cambio**, copia la compra y la venta que publica la SUNAT y toca [[Guardar cambio]].',
        'Si arriba de los últimos 60 días sale «Días que esperan su cambio», toca **Registrar** en el primero: la fecha queda puesta. Cada cambio vale también para los nueve días siguientes.',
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
      titulo: 'Registrar un activo y su SOAT',
      cuando: 'Cuando la empresa compra un vehículo o un equipo, o cuando se renueva su SOAT o su seguro.',
      pasos: [
        'En **Control de activos**, toca [[Registrar activo]]: clase, qué es, marca, modelo, año, placa y VIN.',
        'Abre su ficha y toca [[Cargar SOAT o seguro]]: aseguradora, desde y hasta cuándo vale, la prima y la póliza escaneada. A Tesorería le llega el aviso para pagarlo.',
        'Al renovarlo, cargas la póliza nueva: la que vence más tarde es la que vale. Una mal cargada se anula con su motivo.',
      ],
    },
    {
      titulo: 'Vender o traspasar un activo',
      cuando: 'Cuando la empresa vende o traspasa un vehículo o un equipo.',
      pasos: [
        'En su ficha, toca [[Vender o traspasar]]: a quién, su RUC o DNI, el precio y la notaría. Contabilidad, Tesorería y Gerencia reciben el aviso.',
        'Toca [[Adjuntar documento notarial]] y sube el acta o el contrato: queda en su ficha.',
      ],
    },
  ],
  // Lo que ya estaba en el manual del 12/12, con su pantalla.
  pantallas: {
    '/codigos-internos': { nota: 'Con **Sin unidad registrada**: si la unidad existe, pon ese mismo código al cargar su OT o con «Editar OT», y todo se junta solo. Si el código está mal escrito, se corrige en su documento; la salida de almacén se devuelve en el kardex y se registra otra vez. En **Materiales** de un código, «Con reemplazo» quiere decir que Logística compró otra marca u otra medida, y «Pedido», que ya va en un requerimiento y falta comprarlo.' },
    '/cotizaciones/pdf': { nota: 'Archivas la cotización que el cliente no compró, con su motivo: sale de lo pendiente y se conserva tal cual. Tú y Gerencia la pueden desarchivar. Cada tarjeta dice cuántas unidades están en producción y cuánto falta cobrar.' },
    '/ordenes': { nota: 'En cada OT subes la OC del cliente y descargas la OT en PDF, Word o Excel. La pestaña **Documentos** junta la OT, la OC del cliente, la cotización, la ficha técnica y el cronograma. Cuando el término de un código pasa la entrega al cliente, te llega un aviso: la entrega no se mueve sola.' },
    '/subcontratos': { nota: 'Los de mano de obra los lleva RR. HH.: los consultas en su pestaña. El buscador encuentra al contratista por nombre, apellido, RUC o número, y su **ficha** junta su foto, sus trabajos y sus recibos con el voucher. «Estado de cuenta» baja en Excel lo que se le debe a cada uno a una fecha de corte.' },
    '/activos': { nota: 'El SOAT y el seguro te avisan a ti y a Gerencia a los 30, 15 y 7 días de vencer. Tesorería sube el pago; Contabilidad y Gerencia lo consultan.' },
    '/compras/ordenes?de=oficina': { nota: 'Aquí y en **OC de planta** ves solo las OC que te tocan. Cada insumo se compara con la última compra al mismo proveedor y a otro, y «Documentos», en su fila, junta la OC, la factura y la guía. El PDF de la OC que espera a Gerencia sale con la marca **POR APROBAR**: no se envía al proveedor. La franja «COMPRA PARA» dice si es para PRODUCCIÓN u OFICINA.' },
    '/compras/mi-area': { nota: 'La OC de lo de tu oficina sin requerimiento. No pasa por el almacén ni por el conductor: cuando llega, la marcas «Recibido».' },
    '/requerimientos/insumos-de-oficina': { nota: 'Es tu propia base, con códigos ADM-…. Solo tú das de alta, sacas o sumas un insumo; la planta no la ve.' },
    '/compras/servicios': { nota: 'Cada OS lleva la cuenta del proveedor y su control documental: la conformidad del supervisor, la factura, la guía, el informe y el voucher de la detracción.' },
    '/clientes': { nota: 'La clasificación la calcula el sistema con las OT de cada cliente. Tú y Gerencia cambian la regla al final de la pantalla, en «Cómo se clasifica».' },
  },
}

export default puesto
