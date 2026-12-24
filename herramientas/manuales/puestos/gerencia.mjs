// Gerencia General (GERENCIA). Al día con los PR hasta el 23/12/2026: la orden de pago de tributos (PR 413), el
// recibo por honorarios del personal (PR 381 y 402), la OT de una cotización que ya nace aprobada (PR 389 y 392),
// los cambios de cliente y de accesorios con su «Enterado» (PR 401, 403 y 406), Entre áreas con sus reglas y el
// cierre del costeo (PR 393, 410 y 411), la OC corregida que vuelve y la que ya no se rechaza (PR 423), el costeo
// con el precio aprobado (PR 425) y el diseño de cada código (PR 420); decidir sobre lo que se ve y las decisiones tomadas
// (PR 433), el visor (PR 427), el acta anulada (PR 443), y el margen al cierre y el costo aparte (PR 445).
// La pestaña «Archivos» y la lista más corta de Códigos internos (PR 453), y la planilla del mes completo, el recibo que suma
// las extras y la tardanza justificada (PR 448).
// Antes de armarlo, preparar-tributos.mjs deja una orden de tributos por aprobar.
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
    'Gerencia General aprueba lo que mueve dinero (cotizaciones, compras, servicios, tributos y los recibos por honorarios del personal), valida el reporte diario, aprueba los trabajos sin orden y cierra el costeo de cada código. Además consulta, sin registrar, todas las pantallas que su permiso le abre, ordenadas por área en el orden del circuito.',
  columnas: {
    ves: [
      '**Códigos internos**, **Resultados** y **Entre áreas**, arriba del menú.',
      '**Por aprobar**: Por decidir, Cotización, Órdenes de trabajo, Aprobación de compras, Reporte diario y Trabajos sin orden.',
      'Debajo, plegadas, las **consultas de cada área** en el orden del circuito: Ventas, Diseño e Ingeniería, Requerimientos, Almacén (con Equipos y Averías), Logística, Administración, **Contabilidad**, **Tesorería**, Recursos Humanos, y SSOMA y Calidad.',
    ],
    registras: [
      'La aprobación de **cotizaciones, compras y órdenes de servicio**, también la OC de cada área administrativa, y la de cada **OT sin cotización**.',
      'La aprobación de cada **orden de pago de tributos** y de cada **recibo por honorarios del personal**, antes de que Tesorería los pague.',
      'La aprobación del **costo de cada subcontrato de mano de obra** que registra RR. HH.',
      'El **visto de Gerencia** del reporte diario y la aprobación de los **trabajos sin orden**.',
      'El **cierre del costeo** de cada código interno, y la anulación de los trámites que te piden.',
      'La **evaluación** de los jefes a tu cargo.',
    ],
    noTeToca: [
      'Registrar en las pantallas de consulta: ahí solo lees, cada área registra lo suyo.',
      'Pagar: Tesorería. Comprar: Logística o el área, lo de su oficina.',
      'Borrar: un documento numerado se anula con su motivo.',
    ],
  },
  nuevo: [
    '**Reglas de la planilla**: en tu menú ves cómo paga la planilla diaria el domingo trabajado, el de quien faltó y el mes de quien entra a la mitad, desde qué fecha y quién lo cambió. Las cambia Recursos Humanos.',
    '**Decides sobre lo que tienes en la pantalla**: si Logística corrige una compra o un servicio, o Ventas una cotización, mientras la miras, no se aprueba ni se rechaza. La tarjeta dice qué cambió, por ejemplo «el monto sin IGV pasó de … a …». Toca «Ver lo de ahora», revísala y decide. Lo que habías escrito se queda.',
    'Si Ventas corrige una cotización que todavía no revisaste, te llega el aviso **Cotización corregida**, con la versión en que va.',
    '**Decisiones tomadas**, en «Por decidir», suma lo que decidiste sobre las órdenes de tributos, el costo de los subcontratos de mano de obra, los recibos por honorarios del personal y la anulación de los trámites, con su fecha y su motivo.',
    '**Pago de tributos** (en Contabilidad): Contabilidad emite una orden por cada tributo (IGV, renta, EsSalud…) con su declaración y te llega a «Por decidir». La apruebas o la rechazas; Tesorería paga lo que apruebas. Si espera tu decisión, te avisa a los 5, 3 y 1 días de vencer, el mismo día y cuando vence.',
    '**La OC que hace un área suma al costo cuando la apruebas**: antes de decidir lees a qué código se carga (una unidad, PLANTA, OFICINA o TODOS LOS ACTIVOS) y si ese costeo ya está cerrado. La de TODOS LOS ACTIVOS se resta en Resultados y no se reparte entre las unidades. La que espera, la rechazada y la anulada no suman.',
    '**Recibos del personal** (en Recursos Humanos): el recibo por honorarios de quien trabaja aquí lo carga RR. HH. o, si le faltó, Contabilidad. Tú lo apruebas u observas antes de que Tesorería lo pague. Si su monto suma horas extras, la fila lo dice.',
    '**La planilla diaria paga el mes completo**: quien no falta cobra su remuneración entera, con sus domingos y feriados. Quien cobra con recibo por honorarios ya no entra en ella.',
    '**RR. HH. justifica una tardanza** con su motivo, y deja de contar para el descuento. Las ves en **Tardanzas**, en «Justificadas».',
    '**La OT de una cotización que aprobaste ya nace aprobada**: Administración la crea en el sistema y a ti te llega el aviso. Solo apruebas la orden sin cotización (reparación, garantía, trabajo suelto). La OT lleva su «Ficha técnica de la OT»; si Administración la corrige, te avisa, y «Historia de la ficha» guarda cada versión.',
    '**Cambios en una unidad en trabajo**: Administración puede pasarla a otro cliente, intercambiar las unidades de dos OT o cambiar sus accesorios, con su motivo. Te llega el aviso: lo lees y tocas «Enterado (Gerencia General)».',
    '**Entre áreas**, en tu menú: cada documento que espera el paso de un área, con sus días. Si un área siguió sin esperar a otra, el pendiente queda a nombre de la que debe hasta que da su paso. Solo siguen frenando la firma, la plata y la evidencia. Ahí mismo sale lo que falta para cerrar cada costeo y están [[Las reglas]].',
    '**La OC que Logística corrige vuelve a ti** si le sube el monto. La que ya se recogió, ya está en Almacén o ya tiene guía, factura o pago no se rechaza: el mensaje dice a quién pedirle qué, y tu motivo no queda guardado.',
    'La **OC sin la revisión de stock** de Almacén (pasados 2 días hábiles) llega marcada «Sin revisión de stock». Si Almacén revisó después, la tarjeta dice cuánto tenía; si ya lo dio por listo, «Puede sobrar».',
    'Apruebas una **OS aunque su proveedor no tenga cuenta bancaria**, con un motivo corto. A Logística le queda registrar la cuenta, y Tesorería no paga sin ella.',
    'El **estado de la OT sale de lo registrado**: el primer registro del taller la pasa a «En proceso»; a «Terminada», cuando Maestranza, Producción y Acabados cierran su etapa; y el acta o la salida del vehículo, a «Entregada». Si el código no tiene etapas, la da por terminada Administración. Si **anulas una OT** con su vehículo en la planta, el vehículo sale con el visto de Tesorería.',
    'Si **Administración anula un acta de conformidad** mal registrada, te llega el aviso con su motivo y con cómo queda la OT. El acta conserva su número: la ves en la pestaña **Entrega** de la OT.',
    'La OT tiene la pestaña **Cotización aprobada**, con el precio, la **forma de pago** que escribió Ventas, su PDF y la OC del cliente. Si Ventas sube una corrección, vale la aprobada hasta que apruebes la nueva: también para el margen y el presupuesto del **costeo**.',
    '**Con el costeo de un código cerrado, el presupuesto de su OT no se cambia**: el sistema no deja y dice que primero tienes que reabrir el costeo.',
    '**El margen con que cerraste un costeo ya no se mueve**: Códigos internos, el Expediente de la OT y la ficha de la unidad dicen «Margen al cierre» y, si algo cambió después, «hoy sería» con el porcentaje. El que se cerró sin precio dice «Se cerró sin margen».',
    'La **garantía y el mantenimiento se costean aparte**, en su propia OT, ya no con el costo de la fabricación. En la ficha de la unidad, «Costo aparte» los suma.',
    'En **Códigos internos**, el filtro **Sin unidad registrada** junta los códigos con costo o documentos que ninguna unidad ni OT lleva. Los revisa Administración.',
    'Cada código interno tiene la pestaña **Archivos**: sus planos, los DXF, la OT, la cotización, las facturas, los trámites y las fotos de los reportes, del ingreso y de la salida, juntos.',
    'La lista de **Códigos internos es más corta**: en el teléfono, cada uno muestra lo principal y «Más» abre el resto. Dentro del código, las cifras van enteras en Avance y Costeo; en las demás pestañas, en una línea que se abre al tocarla.',
    '**Facturación** (en Contabilidad) separa la cotización «En corrección», que espera tu aprobación, de la «Corrección rechazada», que espera otra de Ventas. No se factura hasta que apruebes la nueva.',
    'El **precio que fija Logística** en Valorización cuenta en el costeo desde el día en que lo fija. Lo que ya salió no cambia, y si la última compra fue con OC, manda la OC.',
    'Contabilidad ya **factura una cotización aprobada antes de su OT**, Ventas registra el **reclamo de una unidad que no está en la lista** y Calidad anota la causa sin esperar al taller. Lo que queda por hacer lo ves en Entre áreas.',
    'En tu **Dashboard**, «Facturado» suma también las facturas en **dólares**: cada moneda va aparte, con lo cobrado y lo que falta.',
    'Cada **código interno** lleva su **diseño** al lado: el plano general o una imagen que pone el Tramitador. Abre el código y tócalo para verlo en grande. En su pestaña **Materiales**, lo comprado en otra marca o medida dice «Con reemplazo», lo que ya va en un requerimiento dice «Pedido», y una OC de varios códigos cuenta solo la parte de cada uno.',
    'Los **PDF y las fotos se abren ahí mismo**, encima de la pantalla: la cotización, la OC, la factura, un plano. Acercas, giras y, al cerrar, sigues donde estabas para decidir. En **Documentos** de la OT, «Ampliar» lo pone a pantalla completa. «Descargar» lo baja y «Abrir aparte» lo abre en otra pestaña.',
  ],
  tareas: [
    {
      titulo: 'Decidir lo que te espera',
      cuando: 'Cada día, empezando por «Por decidir».',
      pasos: [
        'Entra a **Por decidir**: cotizaciones, órdenes de trabajo, compras y servicios, pagos detenidos por una OC sin aprobar, reportes diarios, trabajos sin orden, cierre de códigos, trámites por anular, costos de subcontratos, recibos del personal y tributos. Va lo más antiguo primero, con sus días; los tributos, por su vencimiento.',
        'Toca el botón de cada fila: te lleva a su pantalla, donde apruebas o rechazas. En «Por decidir» no se aprueba.',
        'Lo que ya decidiste está en [[Decisiones tomadas]], arriba a la derecha: mes por mes, con su documento, su fecha y su motivo. Puedes filtrar por tipo de documento o por decisión, y «Abrir» te lleva al documento. Es solo lectura.',
      ],
      captura: { ruta: '/por-decidir', pie: 'Por decidir: cuánto te espera de cada cosa y desde cuándo.' },
    },
    {
      titulo: 'Aprobar una cotización',
      cuando: 'Cuando Ventas sube una cotización o la corrige.',
      pasos: [
        'En **Cotización**, está en «Por revisar». Abre su PDF y mira el total y la forma de pago.',
        'Toca [[Aprobar]]; si es la corrección de una que ya tiene OT, el botón dice «Aprobar la corrección».',
        'Si no va, toca [[Rechazar]], escribe por qué y confirma con «Rechazar la cotización»: Ventas lo ve arriba.',
        'Si dice que cambió mientras la mirabas, Ventas la corrigió: toca «Ver lo de ahora», mira en qué versión va y su total, y decide.',
        'Aprobada, Administración le da su código interno y crea su OT, que ya nace aprobada: solo te llega el aviso.',
      ],
    },
    {
      titulo: 'Aprobar una orden sin cotización',
      cuando: 'Cuando Administración registra una reparación, una garantía, un mantenimiento o un trabajo suelto.',
      pasos: [
        'En **Por decidir**, toca su fila; o en **Órdenes de trabajo**, filtra por «Borrador» y ábrela. Son las que suman en tu globo.',
        'Lee qué se va a hacer: si se hizo en el sistema, está en su «Ficha técnica de la OT», en el Resumen; si vino en papel, lo dice arriba, junto a la placa, y el PDF lo abren Diseño y los supervisores.',
        'Toca [[Aprobar orden]]: desde ahí el taller la puede trabajar. Si no va, toca «Anular» y escribe el motivo.',
      ],
      captura: {
        ruta: '/ordenes?estado=BORRADOR',
        antes: async (p) => {
          await p.locator('main table a[href^="/ordenes/"]').filter({ hasText: '0005-2026' }).first().click()
          await p.getByRole('button', { name: 'Aprobar orden' }).first().waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'Una orden sin cotización, en borrador, con «Aprobar orden» arriba.',
      },
    },
    {
      titulo: 'Aprobar compras y servicios',
      cuando: 'Cuando Logística o un área emite una OC u OS que necesita tu aprobación.',
      pasos: [
        'Entra a **Aprobación de compras**: cada tarjeta dice cuántos días espera. La OC sin requerimiento dice «Directa»; la de un área, para qué oficina es.',
        'Revisa el proveedor, la moneda, el pago y las líneas. Si después Logística corrige la OC y sube el monto, vuelve a ti para que la decidas otra vez.',
        'Si algo cambia mientras la miras, tu decisión no entra y la tarjeta dice qué cambió: toca «Ver lo de ahora» y revísala otra vez.',
        'Toca [[Aprobar]] o [[Rechazar]]. Un pago se detiene mientras su OC no esté aprobada; aprobada la del área, le llega a Tesorería.',
        'Si dice que no se puede rechazar, ya se recogió o ya tiene guía, factura o pago: el mensaje dice a quién pedirle que la corrija o qué anular antes.',
        'Si dice «Sin revisión de stock», Almacén no revisó el pedido en 2 días hábiles y ya tiene el aviso. Si revisó después, la tarjeta dice cuánto tenía: mira si la orden compra de más.',
        'Si la OS dice que su proveedor no tiene cuenta para el pago y el servicio urge, escribe por qué en una línea y toca [[Aprobar sin la cuenta]]. Tesorería no paga hasta que Logística registre la cuenta.',
      ],
      captura: { ruta: '/compras/aprobacion', pie: 'Aprobación de compras: cada OC y OS con sus días de espera.' },
    },
    {
      titulo: 'Aprobar una orden de pago de tributos',
      cuando: 'Cuando Contabilidad emite una: te llega el aviso y sale en «Por decidir».',
      pasos: [
        'En **Por decidir**, toca la cifra «Tributos»: cada fila dice qué se paga, cuánto y cuándo vence. Toca «Aprobar o rechazar».',
        'Se abre **Pago de tributos**. Abre su [[Declaración]] y compara el tributo, el mes y el monto.',
        'Si está bien, toca [[Aprobar]] y confirma: pasa a «En Tesorería», y Tesorería recibe el aviso para pagarla.',
        'Si algo no cuadra, toca [[Rechazar]] y escribe por qué. Contabilidad la emite de nuevo, con otro número.',
        'Tu decisión no se cambia después. Video: «Cómo aprobar una orden de pago de tributos».',
      ],
      captura: { ruta: '/tributos?ver=por-aprobar', pie: 'Pago de tributos: la orden que espera tu decisión, con su declaración y su vencimiento.' },
    },
    {
      titulo: 'Aprobar un recibo por honorarios del personal',
      cuando: 'Cuando RR. HH. o Contabilidad carga el recibo de alguien que trabaja aquí por honorarios.',
      pasos: [
        'En **Por decidir**, toca su fila, o entra a **Recibos del personal**, en Recursos Humanos.',
        'Abre el PDF y mira el periodo y el monto: la fila dice si se aparta de su monto fijo, si suma horas extras y si lo cargó Contabilidad.',
        'Toca «Aprobar»: Tesorería recibe el aviso para pagarlo. Si algo no cuadra, toca «Observar» y escribe qué revisar: te contesta quien lo cargó, y mientras no se paga.',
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
    {
      titulo: 'Validar el reporte diario y los trabajos sin orden',
      cuando: 'Cuando los supervisores reportan su día.',
      pasos: [
        'En **Reporte diario**, abre cada reporte de «Esperan tu visto», arriba, con lo que se hará el día siguiente, y toca «Dar visto bueno», u «Observar» para que el supervisor lo corrija. Vale el primero que lo da: tú o Gerencia de Producción.',
        'Con el visto de Gerencia y el de RR. HH., las horas pasan a la planilla diaria.',
        'En **Trabajos sin orden**, lo que el taller hace sin OT: abre el trabajo y aprueba u observa el reporte de cada día.',
      ],
    },
    {
      titulo: 'Marcar «Enterado» de un cambio en una unidad',
      cuando: 'Cuando te llega el aviso de que una unidad cambió de cliente o de accesorios.',
      pasos: [
        'Abre el aviso, o tócalo en «Te toca»: la OT muestra una franja con lo que cambió, el motivo y la nueva fecha de entrega, si cambió.',
        'Léelo y toca «Enterado (Gerencia General)». En un intercambio, uno solo vale para las dos OT.',
        '«Ver quién se alineó» dice qué áreas todavía no lo marcaron. Si la unidad pasó a otra venta, la del primer cliente sigue vigente y espera otra OT.',
      ],
    },
    {
      titulo: 'Ver lo que espera entre áreas',
      cuando: 'Cuando quieres saber qué está detenido y por quién; una vez al día, con «2 días hábiles o más».',
      pasos: [
        'Entra a **Entre áreas**: arriba, cuántos pendientes hay, de cuántos responsables y cuál es el más antiguo.',
        'En el **resumen por responsable**, toca un área: baja a su tarjeta, con cada documento, el paso que falta y hace cuántos días.',
        'Para ver solo lo detenido, toca «2 días hábiles o más»; para un área, elígela en «Responsable».',
        'Toca **Abrir** en una fila para ir a la pantalla donde se atiende. Aquí no se resuelve nada.',
        'En [[Las reglas]] ves qué área espera a cuál, si hoy frena, espera, avisa o se quitó, y su historial. Las cambia solo el administrador del sistema.',
      ],
      captura: { ruta: '/entre-areas', pie: 'Entre áreas: lo que espera a cada área, con sus días.' },
    },
    {
      titulo: 'Cerrar el costeo de un código',
      cuando: 'Cuando la unidad ya se entregó y terminó el mes.',
      pasos: [
        'Para saber qué falta, en **Entre áreas** escribe «Cierre del costeo» en el buscador: cada fila dice el código, su OT y qué área debe algo. Cuando el área cumple, la fila se va sola.',
        'Los que ya están completos salen en **Por decidir**, en «Cierre de códigos».',
        'En el **Costeo** del código, debajo de las cifras, se dice si todavía falta algo. Con todo completo, toca «Cerrar el costeo» y escribe cómo y cuándo se entregó la unidad. Si la OC de un área todavía espera tu aprobación, la ventana te lo dice: el costo se congela sin ella.',
        'Queda congelado con la fecha, y su margen sale como «Margen al cierre». Si hay que corregir algo, «Reabrir», con su motivo. Video: «Cómo ver lo que falta para cerrar un costeo».',
      ],
      captura: { ruta: '/codigos-internos/detalle?codigo=PLA_CM_N3_10_26/44&vista=costeo', pie: 'El Costeo de un código entregado: qué falta para cerrarlo, debajo de las cifras.' },
    },
    {
      titulo: 'Decidir la anulación de un trámite',
      cuando: 'Cuando el Tramitador pide anular uno.',
      pasos: [
        'En **Por decidir**, toca el trámite: su ficha dice por qué lo pide.',
        'Toca «Aprobar la anulación» y confirma: queda anulado, con su motivo, y no se deshace. Si no va, toca «No aprobar» y escribe por qué: el trámite sigue como estaba.',
      ],
    },
    {
      titulo: 'Evaluar a los jefes a tu cargo',
      cuando: 'Cuando toca la evaluación de desempeño.',
      pasos: [
        'Entra a **Evaluación de desempeño**, en Recursos Humanos, y toca [[Nueva evaluación]].',
        'Elige a la persona, llena la evaluación y envíala a RR. HH. Aquí ves solo las tuyas.',
        'Si RR. HH. te la devuelve, sale en «Te toca»: la corriges y la envías otra vez.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Qué consultas, y dónde',
      alFinal: true,
      tabla: [
        ['Si quieres saber', 'Mira en'],
        ['Cuánto deja cada código', '**Códigos internos**, su Costeo y su Margen; y **Resultados**, por periodo.'],
        ['Los planos, las facturas y las fotos de una unidad', '**Códigos internos**: abre su código, pestaña **Archivos**.'],
        ['Si una unidad llega a su fecha', '**Tiempos de entrega** (Recursos Humanos), con «Pasan la entrega».'],
        ['Qué se vendió y qué falta cobrar', '**Cotización** y **Cuentas por cobrar**. La que no se vendió la archivan Ventas o Administración con su motivo; tú la puedes desarchivar.'],
        ['Quién es un cliente frecuente', '**Clientes** (Ventas): su clasificación y su histórico. La regla la cambias al final de la lista, en «Cómo se clasifica».'],
        ['Qué hay en el almacén', '**Inventario por familia** y **Stock en almacén**. El inventario abre con lo que tiene foto; «Repetidos» muestra el mismo producto con dos códigos, y Almacén decide si los une.'],
        ['Qué documentos vencieron', '**Trámites**, en «Por renovar» («Vencidos» son los trámites que pasaron su fecha); y **Control de activos**, el SOAT y el seguro de cada vehículo.'],
        ['Cuánto se debe a cada contratista', '**Subcontratos** (Administración), con «Estado de cuenta», en Excel.'],
        ['Cómo le va a cada área', '**Funciones y objetivos** e **Informes del mes** (Recursos Humanos).'],
      ],
    },
  ],
  pantallas: {
    // El catálogo trae proveedores anotados por Almacén: la captura muestra un material del banco.
    '/almacen/reposicion': {
      antes: async (p) => {
        await p.goto(new URL('/almacen/reposicion?vista=todos&q=perno', p.url()).href, { waitUntil: 'networkidle' })
        await p.waitForTimeout(600)
      },
    },
  },
}

export default puesto
