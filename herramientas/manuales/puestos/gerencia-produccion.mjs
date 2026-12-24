// Gerencia de Producción (GERENCIA_PRODUCCION). Desde el 28/11: el reporte diario con el plan del día
// siguiente y su PDF (PR 346), Acabados por cronograma (PR 351), la ficha técnica (PR 335) y el término del código (PR 353).
// Al 23/12/2026: evaluar a su gente (PR 383), la cotización aprobada por código (PR 396), el cambio de cliente y de accesorios
// (PR 401 a 406), el diseño del código (PR 420), la etapa vencida que cuenta una vez (PR 422), las áreas de la unidad (PR 435)
// el reemplazo de material (PR 437) y el visor de planos, PDF y fotos (PR 427).
const puesto = {
  archivo: 'Manual-de-Gerencia-de-Produccion',
  cuenta: 'gerencia.produccion',
  // «Descargar PDF» está en el detalle de cada reporte diario (/reportes-diarios/[id]), que el recorrido del menú no abre;
  // «Enviar a RR. HH.» sale en una evaluación guardada, y el banco no tiene ninguna de este puesto.
  botonesSinVer: ['Descargar PDF', 'Enviar a RR. HH.'],
  titulo: 'Gerencia de Producción',
  subtitulo: 'El visto de Gerencia al reporte diario y el avance de cada código',
  ficha: [
    ['Cuenta', 'gerencia.produccion@\nmetalworkperusac.com'],
    ['Área', 'Gerencia de Operaciones'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Gerencia de Producción da el visto de Gerencia al reporte diario de cada supervisor y sigue cada código por sus etapas, cronogramas, planos y avance, sin costo, precio ni margen.',
  columnas: {
    ves: ['**Por validar**: Reporte diario.', '**Avance**: Seguimiento por código y Tiempos de entrega.', '**Personal de su área**: Evaluación de desempeño.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: ['El **visto de Gerencia** del reporte diario de cada supervisor, o su observación para que lo corrija.', 'La **evaluación de desempeño** de la gente a tu cargo.'],
    noTeToca: [
      'El visto de RR. HH.: lo da Recursos Humanos.',
      'Ver costos, precios, márgenes o la forma de pago: no son de tu puesto. De la cotización ves solo la aprobada, sin precio.',
      'Dar o mover las etapas de un código: Recursos Humanos.',
      'Cambiar el visto que ya dio Gerencia General: la pantalla dice de quién es.',
    ],
  },
  nuevo: [
    '**Evalúas a la gente a tu cargo** en **Evaluación de desempeño** y la envías a RR. HH., que la recibe o te la devuelve para corregir.',
    'En **Seguimiento por código**, cada unidad tiene la sección **Cotización aprobada**: lo que se fabrica, sus accesorios y la entrega comprometida. Sin precio ni forma de pago.',
    '**Una unidad puede cambiar de cliente o de accesorios** con el trabajo empezado: te llega el aviso y en el seguimiento del código sale una franja con lo que cambió, el motivo y la nueva fecha de entrega, si cambió. Toca **Enterado (Gerencia de Producción)**. «Ver quién se alineó» dice qué áreas faltan.',
    'La **OT termina sola** cuando Maestranza, Producción y Acabados cierran su etapa; ya no basta con llegar al 100 %. En **Tiempos de entrega**, al abrir el código, ves si a la unidad le falta la etapa de un área («Sin etapa») o si no la lleva («No la lleva», con su motivo).',
    'Al abrir un código ves su **diseño** al lado del número: el plano general o una imagen de la unidad. Tócalo para verlo en grande. Si es un plano en PDF, ahí mismo toca «Abrir el PDF completo».',
    '**Una etapa vencida cuenta una sola vez**, aunque tenga varias actividades pasadas de fecha.',
    'En **Materiales** del código, «Con reemplazo» quiere decir que Logística compró otra marca u otra medida, y debajo dice cuánto. «Pedido» es lo que ya va en un requerimiento y falta comprar. La OC que junta varios códigos sale en cada uno, con su parte.',
    'Los **planos, la ficha técnica y las fotos de los reportes se abren ahí mismo**, encima de la pantalla: acercas, giras y pasas de uno a otro. Al cerrar, sigues en el reporte o en el código.',
  ],
  tareas: [
    {
      titulo: 'Dar el visto al reporte diario',
      cuando: 'Cada día, cuando los supervisores reportan.',
      pasos: [
        'Entra a **Reporte diario**: los que esperan el tuyo van arriba, en «Esperan tu visto».',
        'Abre cada reporte: los trabajos con su avance, el personal con sus horas, las fotos y lo que se hará el día siguiente. Con [[Descargar PDF]] lo tienes en el formato de la empresa.',
        'Toca «Dar visto bueno», u «Observar» y escribe lo que falta para que el supervisor lo corrija.',
        'Si Gerencia General ya dio el visto, la pantalla dice de quién es y no lo cambia. Con el de RR. HH., las horas pasan a la planilla diaria.',
      ],
    },
    {
      titulo: 'Seguir el avance de un código',
      cuando: 'Para saber cómo va cada unidad.',
      pasos: [
        'En **Seguimiento por código**, busca el código interno: ves sus etapas con su avance, la lista de materiales contra lo comprado y lo salido del almacén, los planos de cada área, su Cotización aprobada y su ficha técnica.',
        'En **Tiempos de entrega**, el semáforo: rojo si una etapa o la entrega ya venció, ámbar si vence pronto o si el término pasa la entrega, verde si va a tiempo. «Sin etapas» es el código que Recursos Humanos todavía no reparte.',
      ],
      captura: { ruta: '/seguimiento/codigo?codigo=VPP_CM_N3_10_26/41', pie: 'Un código en el seguimiento: arriba sus secciones; debajo, cada etapa con su plazo y su avance.' },
    },
    {
      titulo: 'Evaluar a la gente a tu cargo',
      cuando: 'Cuando toca calificar el trabajo de alguien a tu cargo.',
      pasos: [
        'En **Evaluación de desempeño**, toca [[Nueva evaluación]] y elige a la persona: se llenan su puesto, su área y su ingreso. Escribe tu nombre en «Evaluador».',
        'Califica cada punto del 1 al 5 y toca «Guardar evaluación».',
        'Ábrela y toca [[Enviar a RR. HH.]]: guardada sola, queda en borrador. Si RR. HH. la devuelve, corrígela y envíala otra vez. Ves solo las tuyas.',
      ],
    },
  ],
  pantallas: {
    '/reportes-diarios': { nota: 'Cada reporte termina con lo que hará la gente el día siguiente. Acabados reporta por las actividades de su cronograma, no por planos.' },
    '/rrhh/tiempos-de-entrega': { nota: 'El filtro «Pasan la entrega» junta los códigos que terminan después de la entrega al cliente.' },
  },
}

export default puesto
