// Diseño e Ingeniería (DISENO). Desde el 28/11: RR. HH. reparte las etapas (PR 321), Requerimientos autoriza
// el metrado (PR 337), la ficha técnica en dos partes (PR 334), los DXF solo para Maestranza (PR 330) y la
// lista de materiales la vuelve a cargar el jefe de Diseño (PR 355). Áreas conectadas, entrega 6B (PR 409):
// confirma en Unidades la unidad del reclamo de garantía que Ventas registró «por confirmar» (regla 4).
const puesto = {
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
      'El avance de las **etapas de Diseño**.',
      'La aprobación del **informe semanal** y la **evaluación de desempeño** de tu personal.',
      'Los **catálogos** de materiales, carrocerías (y sus medidas) y unidades.',
    ],
    noTeToca: [
      'Repartir las etapas por área: Recursos Humanos.',
      'Autorizar lo que se pasa del metrado: Requerimientos (tú lo consultas).',
      'Generar requerimientos: los pide cada área.',
      'Cambiar el cliente de una unidad: Ventas.',
    ],
  },
  nuevo: [
    'La OT tiene la pestaña **Cotización aprobada**: qué cotización se aprobó y cuándo, lo que se fabrica, sus accesorios y la entrega comprometida. Sin precio ni forma de pago: eso lo ven Gerencia, Administración, Contabilidad y Tesorería.',
    'Las **etapas** de cada código las reparte RR. HH., una por área y con su plazo; cada supervisor arma su cronograma. En Control de etapas consultas y marcas solo las de Diseño.',
    '**Insumos por autorizar** pasa a Consultas: lo que se pasa del metrado lo autoriza Requerimientos. Si tu metrado estaba incompleto, amplíalo en Gestión de materiales y lo que entra ya no pide visto.',
    'La **lista de materiales** la cargas tú (el jefe de Diseño). El colaborador ya no la tiene en su menú.',
    'La **ficha técnica** se adjunta en dos partes, **medidas generales** y **vistas**, con varios archivos a la vez. «Lo que Diseño entrega» la da por entregada solo con las dos, y la ven Trámites, Acabados, Producción y la Gerencia de Producción. La supervisión da su V°B°.',
    'Los **DXF** los descarga solo Maestranza: Producción ya no los usa.',
    'En la **evaluación de desempeño** se escribe el nombre de quien evalúa.',
    '**La unidad de un reclamo de garantía la confirmas tú**: cuando Ventas registra un reclamo de una unidad que no está en la lista, te llega a «Te toca» del Dashboard y a «Entre áreas». En **Unidades**, arriba, «Reclamos de garantía con la unidad por confirmar» dice cómo la describió Ventas; con «Confirmar la unidad» eliges cuál es entre las del cliente. Entonces Administración abre su OT de garantía.',
  ],
  tareas: [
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
    {
      titulo: 'Cargar lo de un código',
      cuando: 'Cuando entra una OT nueva.',
      pasos: [
        'En **Planos** abre la unidad y sube los planos revisados: el supervisor de cada área los abre y marca «Recibido». Si su código todavía no está en la lista, ábrelo abajo, con [[Abrir un código nuevo]].',
        'En **Gestión de materiales**, carga lo que lleva la unidad: contra esa lista se mira lo pedido, lo comprado y lo salido del almacén, y lo que se pasa pide el visto de Requerimientos.',
        'Adjunta la **ficha técnica** en la OT: las medidas generales y las vistas.',
        'En **Archivos DXF**, sube los archivos para el corte en plasma de Maestranza.',
      ],
      captura: { ruta: '/diseno/materiales', pie: 'Gestión de materiales: cada código con su lista, o sin ella.' },
    },
    {
      titulo: 'Aprobar el informe semanal y evaluar',
      cuando: 'Cada semana y cuando toca evaluar.',
      pasos: [
        'En **Informe semanal de Diseño**, toca [[Ver semana]] y aprueba el informe de cada colaborador (formato MW-IF-DI-01), u obsérvalo con su motivo.',
        'En **Evaluación de desempeño**, toca [[Nueva evaluación]], escribe tu nombre como evaluador y envíala a Recursos Humanos, que la recibe. La ven tú, Recursos Humanos y Administración, que baja los reportes.',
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
        'Almacén confirma las unidades provisionales.',
      ],
    },
  ],
}

export default puesto
