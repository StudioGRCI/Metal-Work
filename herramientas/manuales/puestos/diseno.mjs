// Diseño e Ingeniería (DISENO). Desde el 28/11: RR. HH. reparte las etapas (PR 321), Requerimientos autoriza
// el metrado (PR 337), la ficha técnica en dos partes (PR 334), los DXF solo para Maestranza (PR 330) y la
// lista de materiales la vuelve a cargar el jefe de Diseño (PR 355). Áreas conectadas, entrega 6B (PR 409):
// confirma en Unidades la unidad del reclamo de garantía que Ventas registró «por confirmar» (regla 4).
// Al 23/12/2026: las etapas de la OT que no salió de una cotización se guardan por partes (PR 422 y 437), el reemplazo de
// marca o medida (PR 437), la ficha de la OT (PR 389 y 391), el cambio de cliente y de accesorios (PR 401 a 406), los
// materiales con saldo (PR 431), los repetidos (PR 412) y los planos y los DXF en el visor (PR 427). Después: el código por
// dentro con las pestañas arriba y la ficha técnica al final (PR 453), y la unidad que pone Logística al comprar (PR 447).
const puesto = {
  // «Guardar etapas» sale en una OT aprobada sin cotización y «Enviar a RR. HH.» en una evaluación guardada: el banco recién
  // preparado no tiene ninguna. «Enterado (Diseño)» sale cuando una unidad cambia de cliente o de accesorios.
  botonesSinVer: ['Guardar etapas', 'Enviar a RR. HH.', 'Enterado (Diseño)'],
  archivo: 'Manual-de-Diseno-e-Ingenieria',
  cuenta: 'diseno',
  titulo: 'Diseño e Ingeniería',
  subtitulo: 'Los planos, la lista de materiales, la ficha técnica y los DXF de cada código',
  ficha: [
    ['Cuenta', 'diseno@\nmetalworkperusac.com'],
    ['Área', 'Diseño · responde también por Ingeniería'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Diseño e Ingeniería carga por cada código interno sus planos, la lista de materiales (el metrado), la ficha técnica y los DXF para el corte en plasma; aprueba el informe semanal de sus colaboradores y los evalúa. Las etapas las reparte RR. HH. y lo que se pasa del metrado lo autoriza Requerimientos: Diseño los consulta. Responde también por Ingeniería.',
  columnas: {
    ves: [
      '**Por código interno**: Planos, Gestión de materiales, Control de etapas y Archivos DXF.',
      '**Diseño e Ingeniería**: Órdenes de trabajo, Informe semanal, Evaluación de desempeño y Observaciones de calidad.',
      '**Catálogos**: Materiales, Carrocerías y Unidades.',
      '**Consultas**: Requerimientos, Insumos por autorizar y Clientes.',
    ],
    registras: [
      'Los **planos**, la **lista de materiales** (metrado) y los **DXF** de cada código.',
      'La **ficha técnica** de la OT, en dos partes: medidas generales y vistas.',
      'Las **etapas de una OT que no salió de una cotización** (garantía, mantenimiento o trabajo directo).',
      'Las **personas de Diseño** que trabajan en cada OT.',
      'La aprobación del **informe semanal** y la **evaluación de desempeño** de tu personal.',
      'Los **catálogos** de materiales, carrocerías (y sus medidas) y unidades.',
    ],
    noTeToca: [
      'Repartir las etapas de cada código por área, y marcarlas: Recursos Humanos y el supervisor de cada área.',
      'Autorizar lo que se pasa del metrado: Requerimientos (tú lo consultas).',
      'Generar requerimientos: los pide cada área.',
      'Cambiar de cliente la unidad de una OT: Administración.',
    ],
  },
  nuevo: [
    '**La pantalla de cada código cambió de orden**: arriba, y siempre a la vista al bajar, van las pestañas Planos, Materiales, Etapas y DXF, cada una con cuánto hay cargado. Debajo está la OT con lo que te falta cargar. La **ficha técnica** y «Lo que Diseño entrega» van al final.',
    '**El plano que va para Acabados se carga en 0 %**: esa área avanza por su cronograma, no por lo que vale el plano.',
    'La OT que Administración **crea en el sistema** te llega al momento, ya aprobada. En su Resumen está la **Ficha técnica de la OT**: lo que se vendió, sección por sección, y sus accesorios, sin precios. No es la ficha técnica que tú adjuntas a la unidad: esa sigue igual. Si Administración la corrige, te llega el aviso con la versión que vale.',
    'La OT tiene la pestaña **Cotización aprobada**: lo que se fabrica, sus accesorios y la entrega comprometida, sin precio ni forma de pago.',
    '**Una unidad puede cambiar de cliente o de accesorios** con el trabajo empezado: te llega el aviso y sale una franja en la OT y en el código. Revisa si afecta tus planos o tu lista y toca [[Enterado (Diseño)]]: basta con que lo marque uno de Diseño. El código y la OT no cambian.',
    '**Las etapas de una OT sin cotización se guardan por partes**: pones las que ya sabes y completas después. Si alguien las cambió mientras las editabas, no se guarda nada y la pantalla dice qué cambió.',
    'En **Gestión de materiales**, lo que Logística compró en **otra marca u otra medida** ya no sale «Sin pedir»: dice «Con reemplazo» y cuánto. También cuenta la OC que junta varios códigos y la que espera a Gerencia.',
    'Lo que ya va en un requerimiento dice **«Pedido»** o **«Pedido en parte»**, y debajo cuánto: así nadie lo pide otra vez. Si se pidió dos veces, dice «Pasa lo diseñado». Lo devuelto al proveedor sin reposición ya no cuenta como comprado.',
    '**Una etapa con tareas o materiales del taller no cambia de área**: la pantalla te dice que la dejes donde está y agregues otra etapa para la otra área.',
    '**Un plano sin PDF ni trabajo del taller se puede quitar** de la OT aunque tenga materiales: ellos se quedan en la lista, sin plano. Si no se puede, dice por qué. Con PDF, la corrección va como nueva versión del mismo plano.',
    '**Un material con saldo no se retira ni cambia de unidad**: tampoco el que está pedido en un RQ o comprado en una OC que todavía no llega. El sistema no deja y dice por qué. Si va en otra unidad, regístralo como otro material.',
    'Si Almacén confirma que un material de tu lista se cuenta en otra unidad, o Logística lo compra en otra porque así lo pidió el RQ, te llega el aviso «Revisa una cantidad»: mira si la cantidad sigue bien.',
    'Almacén **une los códigos repetidos** del mismo material: el que se une sale de tu catálogo. Si fue por error, búscalo en **Materiales** con «También los retirados» y toca «Devolver».',
    '**La unidad de un reclamo de garantía la confirmas tú** en **Unidades**, cuando Ventas registró el reclamo de una unidad que no está en la lista.',
    'Si Administración corrige el código interno de una unidad que nadie había usado, te llega el aviso «El código … ahora es …». Trabaja con el código nuevo. Un código con trabajo registrado ya no se cambia.',
    'Cada código lleva su **diseño**: el plano general o una imagen de la unidad, que pone el **Tramitador**. Sale al lado del código en tus listas. Cuando cambie el plano general, pásaselo.',
    'Si una unidad **no lleva un área** (por ejemplo, el cliente la pinta por su cuenta), RR. HH. lo marca. Si esa área tiene planos con porcentaje, no puede marcarlo hasta que los anules o les quites el porcentaje.',
    '**Si se anula una OT**, te llega el aviso: no sigas con sus planos ni con su lista.',
    'Los **planos y los DXF se ven sin salir de la pantalla**: tocas uno y se abre encima, para acercarlo o girarlo. Cada DXF sale dibujado en la lista y, al abrirlo, dice cuánto mide: así compruebas que subiste el correcto. Con «Siguiente» pasas al otro DXF del mismo envío.',
  ],
  tareas: [
    {
      titulo: 'Cargar lo de un código',
      cuando: 'Cuando entra una OT nueva.',
      pasos: [
        'En **Planos** abre la unidad; si su código todavía no está en la lista, ábrelo abajo, con [[Abrir un código nuevo]]. Arriba están las pestañas Planos, Materiales, Etapas y DXF. Debajo, la OT de la unidad y los cuatro puntos que entregas: en verde, lo que ya está; en gris, lo que falta.',
        'En la pestaña «Planos» sube los planos revisados: el supervisor de cada área los abre y toca «Marcar recibido». Cada plano lleva su área y su % de la unidad.',
        'En la pestaña «Materiales», carga lo que lleva la unidad: contra esa lista se mira lo pedido, lo comprado y lo salido del almacén, y lo que se pasa pide el visto de Requerimientos. Más abajo, cada material dice cómo va.',
        'En la pestaña «DXF», sube los archivos para el corte en plasma de Maestranza.',
        'La ficha técnica está al final de la pantalla; mientras falte, el enlace «Ir a la ficha técnica», debajo de la OT, te lleva. Toca [[Adjuntar ficha técnica]] y sube las dos partes: las **medidas generales** y las **vistas**, con varios archivos a la vez. Se da por entregada solo con las dos.',
      ],
      captura: { ruta: '/diseno/codigo?codigo=VPP_CM_N3_10_26/41', pie: 'Un código abierto: arriba sus pestañas; debajo, su OT y los cuatro puntos que entrega Diseño.' },
    },
    {
      titulo: 'Poner a tu gente en la OT',
      cuando: 'Cuando un colaborador va a trabajar en una OT: sin esto, la OT no le aparece en su informe semanal.',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT y entra a la pestaña «Planos y revisiones».',
        'En «Personas que elaboran los planos», escribe su nombre, elige la función «Colaborador» y toca [[Agregar persona]]. Al «Responsable» la OT no le sale en su informe.',
      ],
      captura: {
        ruta: '/ordenes',
        antes: async (p) => {
          await p.getByRole('link', { name: '0003-2026' }).first().click()
          await p.getByText('Planos y revisiones', { exact: true }).first().click()
          await p.waitForTimeout(1500)
          const s = p.locator('#equipo-diseno')
          if (!(await p.getByRole('button', { name: 'Agregar persona' }).isVisible())) await s.locator('button, summary').first().click()
          await s.scrollIntoViewIfNeeded()
          await p.waitForTimeout(700)
        },
        pie: 'Las personas que elaboran los planos de la OT.',
      },
    },
    {
      titulo: 'Definir las etapas de una OT sin cotización',
      cuando: 'Cuando entra una OT de garantía, de mantenimiento o de trabajo directo, ya aprobada. Las de cada código las reparte RR. HH.',
      pasos: [
        'En **Órdenes de trabajo**, abre la OT y entra a su pestaña «Etapas».',
        'Toca «+ Agregar etapa» y pon su nombre, su área responsable y su peso. Repite con cada una.',
        'Toca [[Guardar etapas]]. No hace falta llegar al 100 %: la pantalla dice cuánto falta y lo completas después. Pasar de 100 % no se puede. Administración pone las fechas.',
        'Si una etapa ya tiene tareas o materiales, no la pases a otra área: agrega otra etapa para esa área.',
        'Si dice que las etapas cambiaron mientras las editabas, toca «Ver cómo están ahora», repite lo que diga la nota de arriba y guarda otra vez.',
      ],
    },
    {
      titulo: 'Consultar lo que se pasa del metrado',
      cuando: 'Cuando un RQ pide más de lo que metraste.',
      pasos: [
        'Entra a **Insumos por autorizar**: cada insumo dice cuánto se pasa, quién lo pidió y por qué.',
        'El visto lo da Requerimientos. Si el metrado estaba incompleto, amplíalo en **Gestión de materiales**.',
      ],
    },
    {
      titulo: 'Agregar un material al catálogo',
      cuando: 'Cuando falta un material.',
      pasos: [
        'En **Materiales**, toca [[Nuevo material]].',
        'Escribe el nombre, la categoría, la unidad y, si quieres, la especificación y el código.',
        'La unidad «por confirmar» la confirma Almacén al contar el material o al recibirlo. Tú la confirmas con «Corregir» solo si todavía no hay saldo.',
      ],
    },
    {
      titulo: 'Aprobar el informe semanal y evaluar',
      cuando: 'Cada semana y cuando toca evaluar.',
      pasos: [
        'En **Informe semanal de Diseño**, abre la semana desde «Informes por revisar», o elige un día y toca [[Ver semana]].',
        'Toca [[Aprobar informe]], o [[Devolver con observaciones]] y escribe qué debe corregir el colaborador (formato MW-IF-DI-01).',
        'En **Evaluación de desempeño**, toca [[Nueva evaluación]] y elige a la persona: se llenan su puesto, su área y su ingreso. Escribe tu nombre en «Evaluador», califica y toca [[Guardar evaluación]].',
        'Después toca [[Enviar a RR. HH.]]: guardada sola, queda en borrador. Si RR. HH. la devuelve, corrígela y envíala otra vez.',
      ],
      captura: {
        ruta: '/diseno/evaluaciones/nueva',
        antes: async (p) => {
          await p.goto(new URL('/diseno/informe-semanal', p.url()).href, { waitUntil: 'networkidle' })
          await p.getByRole('link', { name: /^Informe N/ }).first().click()
          await p.waitForTimeout(1500)
        },
        pie: 'Un informe semanal por revisar: «Aprobar informe» y «Devolver con observaciones».',
      },
    },
    {
      titulo: 'Confirmar la unidad de un reclamo de garantía',
      cuando: 'Cuando Ventas registra un reclamo con la unidad «por confirmar»: te llega a «Te toca».',
      pasos: [
        'En el **Dashboard**, «Te toca» dice que un documento siguió sin tu paso: ábrelo y, en **Entre áreas**, toca «Abrir» en el reclamo.',
        'Llegas a **Unidades**: arriba está el reclamo, con el cliente y cómo describió Ventas la unidad. Toca «Confirmar la unidad».',
        'Elige la unidad entre las activas del cliente y toca «Confirmar». Si no está, Ventas la agrega en la ficha del cliente.',
        'El reclamo queda con su unidad, tu pendiente se cierra y Administración ya puede abrir su OT de garantía. Video: «Cómo confirmar la unidad de un reclamo de garantía».',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va cada material de tu lista',
      alFinal: true,
      parrafos: ['En **Gestión de materiales**, al abrir un código, la lista se compara con lo comprado y lo salido del almacén:'],
      tabla: [
        ['Dice', 'Qué significa'],
        ['Sin pedir', 'Ningún requerimiento lo trae. Lo escrito a mano sale en «Lo que pidieron las áreas».'],
        ['Pedido o Pedido en parte', 'Va en un requerimiento y todavía no se compra ni sale del almacén. Debajo dice cuánto.'],
        ['En camino', 'Ya hay una compra o ya salió una parte; falta para completar lo que pusiste.'],
        ['Completo', 'Ya salió del almacén todo lo que pusiste.'],
        ['Pasa lo diseñado', 'Lo comprado o salido, con lo que sigue en requerimiento, es más de lo que pusiste.'],
        ['Fuera de la lista', 'Se compró o salió algo que no está en tu lista.'],
        ['Con reemplazo', 'Logística compró otra marca u otra medida. Debajo dice cuánto; mira si alcanza.'],
        ['Reemplazo, Solo reemplazo o También reemplaza', 'Lo comprado, todo o una parte, va en lugar de otro material de tu lista.'],
      ],
    },
  ],
  pantallas: {
    '/diseno/materiales': { nota: 'La lista la cargas tú, el jefe de Diseño: el colaborador no la tiene en su menú.' },
    '/diseno/etapas': { nota: 'Hoy tu cuenta no marca ninguna, tampoco las de Diseño: solo las consultas.' },
  },
}

export default puesto
