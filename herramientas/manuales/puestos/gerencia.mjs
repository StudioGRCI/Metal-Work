// Gerencia General (GERENCIA). Desde el 28/11: Finanzas se parte en Contabilidad y Tesorería (PR 327), aprueba
// la OC de cada área (PR 348), la OC por aprobar en PDF (PR 358), el término del código (PR 353), los informes
// mensuales (PR 318 y 323) y el reporte diario con el plan del día siguiente (PR 346). Desde la entrega 6 de
// Administración: aprueba el costo de cada subcontrato de mano de obra antes de que Tesorería pague.
// Áreas conectadas (entregas 1, 2, 3 y 7, PR 393, 394, 398 y 411): «Entre áreas», el estado de la OT que sale
// de lo registrado, la OS sin la cuenta del proveedor y las reglas a la vista. Entrega 4 (PR 399): la OC que
// Logística compró sin la revisión de stock de Almacén llega marcada, con lo que Almacén tenía si revisó tarde.
// Entrega 6 (PR 408, 409 y 410): la factura antes de la OT, el reclamo de una unidad por confirmar, la causa antes
// de terminar la garantía, y lo que falta para cerrar cada costeo, en Entre áreas como «Cierre del costeo» (regla 38).
const puesto = {
  // Sale solo cuando una OS espera tu firma y su proveedor no tiene cuenta: el banco de hoy no tiene ninguna.
  botonesSinVer: ['Aprobar sin la cuenta'],
  archivo: 'Manual-de-Gerencia-General',
  cuenta: 'gerencia',
  titulo: 'Gerencia General',
  subtitulo: 'Aprobar lo que mueve dinero, validar el día del taller y consultar todas las áreas',
  ficha: [
    ['Cuenta', 'gerencia@\nmetalworkperusac.com'],
    ['Área', 'Gerencia General'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Gerencia General aprueba lo que mueve dinero (cotizaciones, compras y servicios), valida el reporte diario, aprueba los trabajos sin orden y cierra el costeo de cada código. Además consulta, sin registrar, todas las pantallas que su permiso le abre, ordenadas por área en el orden del circuito.',
  columnas: {
    ves: [
      '**Por aprobar**: Por decidir, Cotización, Órdenes de trabajo, Aprobación de compras, Reporte diario y Trabajos sin orden.',
      'Debajo, plegadas, las **consultas de cada área** en el orden del circuito: Ventas, Diseño, Requerimientos, Almacén, Logística, **Contabilidad**, **Tesorería**, RR. HH., SSOMA y Calidad, y Mantenimiento.',
    ],
    registras: [
      'La aprobación de **cotizaciones, OT, compras y órdenes de servicio**, también la OC de cada área administrativa.',
      'El **visto de Gerencia** del reporte diario y la aprobación de los **trabajos sin orden**.',
      'El **cierre del costeo** de cada código interno, y la anulación de trámites que te piden.',
      'La aprobación del **costo de cada subcontrato de mano de obra** que registra RR. HH., antes de que Tesorería pague sus recibos.',
    ],
    noTeToca: [
      'Registrar en las pantallas de consulta: ahí solo lees, cada área registra lo suyo.',
      'Pagar: Tesorería. Comprar: Logística o el área, lo de su oficina.',
      'Borrar: un documento numerado se anula con su motivo.',
    ],
  },
  nuevo: [
    '**Reglas de la planilla**: en tu menú ves cómo paga la planilla diaria el domingo trabajado, el de quien faltó y el mes de quien entra a la mitad, desde qué fecha y quién lo cambió. Las cambia Recursos Humanos.',
    '**Entre áreas**, en tu menú: cada documento que espera el paso de un área, con el paso que falta y hace cuántos días. Arriba, cuántos pendientes hay y cuál es el más antiguo; el resumen por responsable baja a su tarjeta, y el filtro «2 días hábiles o más» deja solo lo detenido. Es de consulta: cada documento se atiende en su pantalla.',
    'Cuando un área sigue sin esperar a otra (con un **motivo**, si la regla lo pide), el pendiente queda a nombre del área que debe hasta que da su paso. Lo ves en Entre áreas con sus días. Solo siguen frenando la firma, la plata y la evidencia.',
    'El **estado de la OT sale de lo registrado**: el primer registro del taller la pasa a «En proceso»; a «Terminada», cuando Maestranza, Producción y Acabados cierran su etapa; y el acta o la salida del vehículo, a «Entregada». La cabecera dice desde cuándo y por qué. Iniciarla ya no pide etapas.',
    'La **OC que Logística compró sin la revisión de stock** de Almacén (pasados 2 días hábiles) llega marcada «Sin revisión de stock», con el RQ que va así. Si Almacén revisó después, la tarjeta dice cuánto tenía, para que mires si la orden compra de más; si ya lo dio por listo, dice «Puede sobrar».',
    'Apruebas una **OS aunque su proveedor no tenga cuenta bancaria**, con un motivo corto: a Logística le queda registrar la cuenta, y Tesorería no paga sin ella.',
    '**Lo que falta para cerrar un costeo**: en **Entre áreas**, busca «Cierre del costeo». Cada código con su unidad terminada o entregada y el costeo abierto sale en la tarjeta del área que debe algo (por ejemplo, Logística, que valoriza una salida del almacén sin precio), con su OT y el paso que falta; «Abrir» lleva a su Costeo, que dice lo mismo debajo de las cifras. Si solo espera que termine el mes, no sale como pendiente de nadie. La fila se va sola cuando el área cumple: el cierre sigue frenando hasta que esté todo.',
    'Contabilidad ya **factura una cotización aprobada antes de su OT** (la factura toma su código cuando Administración la carga), y Ventas registra el **reclamo de una unidad que no está en la lista**, que confirma Diseño. Calidad anota la causa de la garantía sin esperar al taller. Cada paso que queda lo ves en Entre áreas.',
    '**Las reglas entre áreas**: en Entre áreas, [[Las reglas]] muestra cada una con su modo de hoy (Frena, Espera, Avisa o Se quita), lo aprobado en el plan y su historial. Las cambia solo el administrador del sistema, con motivo; tú las consultas.',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    'Al aprobar una cotización ves su **forma de pago** en su tarjeta: la escribe Ventas al subirla, y cambiarla es una corrección que vuelve a ti.',
    '**Costo de la mano de obra subcontratada**: cada subcontrato de mano de obra que RR. HH. registra espera tu aprobación antes de que Tesorería pague sus recibos. Lo apruebas o lo observas con su motivo desde «Por decidir»; si sus recibos pasan lo que aprobaste, vuelve a pedírtela.',
    '**Control de activos** (en Administración): los vehículos y equipos de la empresa con su SOAT y su seguro. Te avisa a los 30, 15 y 7 días de cada vencimiento y cuando vence, y con cada venta o traspaso; ves si Tesorería ya pagó, con su comprobante, y bajas el reporte en Excel o PDF.',
    'El grupo **Finanzas** de tu menú se partió en **Contabilidad** y **Tesorería**, cada uno con sus pantallas. Ningún permiso cambió.',
    'Apruebas también la **OC de cada área administrativa** (Administración, RR. HH. y Contabilidad): en Aprobación de compras dice «Directa de» y el área.',
    'Logística ya descarga el PDF de la OC que espera tu aprobación, con la marca **POR APROBAR** y «PENDIENTE DE GERENCIA» en la firma. La franja «COMPRA PARA» dice si es para PRODUCCIÓN u OFICINA.',
    'El **término de cada código** sale de sus etapas; si pasa la entrega al cliente te llega un aviso con el código, y Tiempos de entrega filtra «Pasan la entrega».',
    'El **reporte diario** dice qué hará la gente el día siguiente y se descarga en PDF. Acabados reporta por las actividades de su cronograma.',
    'Consultas los **objetivos del mes** y las **funciones del MOF** de cada área que fija RR. HH., y lees los **informes mensuales** de los jefes en «Informes del mes».',
    '**Cotizaciones archivadas**: Ventas o Administración archivan la que no se vendió, con su motivo; tú la puedes desarchivar. Cada una dice cuántas unidades están en producción y cuánto falta cobrar, y el reporte sale por periodo en Excel y PDF.',
    'La **OT** se descarga en PDF, Word o Excel con el logo, y su pestaña **Documentos** junta la OT, la OC del cliente, la cotización, la ficha técnica y el cronograma. El reporte de OT sale por año, mes, semana o día.',
    '**Inventario por familia** y **Préstamos entre códigos** (Almacén): los consultas sin botones, y bajas una familia en PDF o Excel. Te llega el aviso de cada préstamo.',
    'La **mano de obra subcontratada** entra al costeo de cada código, aparte de la mano de obra propia y de los otros subcontratos. En Subcontratos, «Estado de cuenta» baja en Excel lo que se debe a cada contratista.',
  ],
  tareas: [
    {
      titulo: 'Ver lo que espera entre áreas',
      cuando: 'Cuando quieres saber qué está detenido y por quién; una vez al día, con «2 días hábiles o más».',
      pasos: [
        'Entra a **Entre áreas**: arriba, cuántos pendientes hay, de cuántos responsables y cuál es el más antiguo.',
        'En el **resumen por responsable**, toca un área: baja a su tarjeta, con cada documento, el paso que falta y hace cuántos días.',
        'Para ver solo lo detenido, toca «2 días hábiles o más»; para un área, elígela en «Responsable».',
        'Toca **Abrir** en una fila para ir a la pantalla donde se atiende. Aquí no se resuelve nada.',
      ],
      captura: { ruta: '/entre-areas', pie: 'Entre áreas: lo que espera a cada área, con sus días.' },
    },
    {
      titulo: 'Ver lo que falta para cerrar un costeo',
      cuando: 'Cuando una unidad ya se terminó o se entregó y su costeo sigue abierto.',
      pasos: [
        'En **Entre áreas**, escribe «Cierre del costeo» en el buscador.',
        'Cada fila dice el código interno, su OT y lo que falta, en la tarjeta del área que lo debe.',
        'Toca «Abrir»: en el **Costeo** del código, debajo de las cifras, se dice lo mismo, junto con lo que espera al fin de mes.',
        'Cuando el área cumple, la fila se va sola. No marcas nada. Video: «Cómo ver lo que falta para cerrar un costeo».',
      ],
    },
    {
      titulo: 'Aprobar una OS sin la cuenta del proveedor',
      cuando: 'Cuando un servicio urge y su proveedor todavía no tiene cuenta bancaria registrada.',
      pasos: [
        'En **Aprobación de compras**, la tarjeta de la OS dice que el proveedor no tiene una cuenta para el pago.',
        'Junto al botón, escribe en una línea por qué la apruebas sin la cuenta y toca [[Aprobar sin la cuenta]].',
        'La OS queda aprobada. A Logística le queda registrar la cuenta: lo ves en Entre áreas, y se cierra solo cuando la registra. Tesorería no paga hasta entonces.',
      ],
    },
    {
      titulo: 'Aprobar una OC sin revisión de stock',
      cuando: 'Cuando Logística compró un RQ que Almacén no revisó en 2 días hábiles.',
      pasos: [
        'En **Aprobación de compras**, la tarjeta de la OC dice «Sin revisión de stock» y qué requerimiento va así. Almacén ya tiene el aviso.',
        'Si Almacén revisó después, la tarjeta dice cuánto tenía, ya separado para ese RQ: mira si la orden compra de más.',
        'Con eso a la vista, decides: [[Aprobar]] o [[Rechazar]]. En Entre áreas ves lo que le queda a Almacén.',
      ],
    },
    {
      titulo: 'Consultar las reglas entre áreas',
      cuando: 'Cuando quieres saber qué frena, qué avisa y quién cambió una regla.',
      pasos: [
        'En **Entre áreas**, toca [[Las reglas]]: arriba, cuántas frenan, esperan, avisan o se quitaron, y el último cambio.',
        'Cada regla dice qué área espera a cuál, qué dice cuando frena y lo aprobado en el plan. Filtra por «Modo de hoy».',
        'Abre su **historial**: de qué modo a cuál, quién, cuándo y por qué. Si alguna quedó distinta de lo aprobado, un aviso en ámbar lo dice arriba.',
      ],
      captura: { ruta: '/configuracion/reglas-entre-areas', pie: 'Las reglas entre áreas, con su modo de hoy y lo aprobado.' },
    },
    {
      titulo: 'Decidir lo que te espera',
      cuando: 'Cada día, empezando por «Por decidir».',
      pasos: [
        'Entra a **Por decidir**: cotizaciones, compras y servicios, pagos detenidos por una OC sin aprobar, reportes diarios, trabajos sin orden y cierre de códigos, lo más antiguo primero y con sus días.',
        'Toca cada fila: te lleva a su pantalla, donde apruebas o rechazas. En «Por decidir» no se aprueba.',
        'Lo que ya decidiste queda abajo, en lectura.',
      ],
    },
    {
      titulo: 'Aprobar una cotización y su OT',
      cuando: 'Cuando Ventas sube una cotización y cuando Administración sube su OT.',
      pasos: [
        'En **Cotización**, ábrela, revisa el PDF y apruébala, u obsérvala con su motivo: Ventas lo ve arriba.',
        'En **Órdenes de trabajo**, aprueba la OT que subió Administración. Las OT por aprobar suman en tu globo.',
      ],
    },
    {
      titulo: 'Aprobar compras y servicios',
      cuando: 'Cuando Logística o un área emite una OC u OS que necesita tu aprobación.',
      pasos: [
        'Entra a **Aprobación de compras**: cada fila dice cuántos días espera y si es de Logística o «Directa de» un área.',
        'Revisa el proveedor, la moneda, el pago y las líneas. Lo que apruebas ya no cambia para nadie.',
        'Aprueba o rechaza cada una. Un pago se detiene mientras su OC no esté aprobada; aprobada la del área, le llega a Tesorería.',
      ],
      captura: { ruta: '/compras/aprobacion', pie: 'Aprobación de compras: cada OC y OS con sus días de espera.' },
    },
    {
      titulo: 'Validar el reporte diario y los trabajos sin orden',
      cuando: 'Cuando los supervisores reportan su día.',
      pasos: [
        'En **Reporte diario**, revisa cada reporte, con lo que se hará el día siguiente, y da el visto de Gerencia, u obsérvalo para que el supervisor lo corrija. Vale el primero que lo da: tú o Gerencia de Producción.',
        'Con el visto de Gerencia y el de RR. HH., las horas pasan a la planilla diaria.',
        'En **Trabajos sin orden**, aprueba lo que el taller hace sin OT.',
      ],
    },
    {
      titulo: 'Aprobar el costo de un subcontrato de mano de obra',
      cuando: 'Cuando RR. HH. registra uno, corrige lo pactado o sus recibos pasan lo que aprobaste.',
      pasos: [
        'En **Por decidir**, toca el subcontrato: se abre su ficha con el contratista, el código, lo pactado y sus recibos.',
        'Toca **Aprobar costo**, con una nota si quieres: le llega a RR. HH. con el aviso, y Tesorería ya puede pagar sus recibos.',
        'Si algo no cuadra, toca **Observar** y escribe qué tiene que revisar RR. HH.: no se paga hasta que lo responda y lo apruebes.',
        'Los que esperan están también en **Subcontratos**, en «Costo por aprobar» y «Costo observado».',
      ],
    },
  ],
}

export default puesto
