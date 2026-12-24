// Calidad (CALIDAD). Las etapas por área las arma RR. HH. (PR 321). Áreas conectadas, entrega 6B (PR 409): anota
// la causa de la garantía antes de que el taller termine, y el reclamo se cierra cuando Administración la termina (regla 5).
// Al 23/12/2026: la ficha de la OT (PR 389), el cambio de cliente y de accesorios (PR 401 a 406), el diseño del código (PR 420),
// la etapa vencida que cuenta una vez (PR 422), el término del código, que Calidad ve en la OT y no en el seguimiento, y las
// fotos y los planos en el visor (PR 427).
const puesto = {
  archivo: 'Manual-de-Calidad',
  cuenta: 'calidad',
  titulo: 'Calidad',
  subtitulo: 'Inspecciones por código interno y etapa, y la causa de las garantías',
  ficha: [
    ['Cuenta', 'calidad@\nmetalworkperusac.com'],
    ['Área', 'Calidad'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Calidad revisa cada etapa de fabricación y anota si está conforme. Lo no conforme le llega al área que hizo el trabajo, que lo corrige; Calidad lo levanta o lo vuelve a observar. El sistema guía ese ir y venir y guarda quién hizo cada paso.',
  columnas: {
    ves: [
      '**Inspecciones de calidad**: todas, en tres pestañas: Abiertas, Vigentes y Anuladas.',
      '**Garantías**: los reclamos de los clientes, para anotar su causa.',
      '**Seguimiento por código** y **Órdenes de trabajo**, solo para consultar. No ves montos.',
      '**Reportar incidente** y **Reportar avería**, como todos los puestos.',
    ],
    registras: [
      'La **inspección** de una etapa: Conforme o No conforme, con hasta 4 fotos.',
      '**Levantar** la observación cuando el área la corrigió, o volver a observarla.',
      'La **causa** de cada reclamo de garantía, en cuanto la sabes: con la OT de garantía en el taller o ya terminada.',
    ],
    noTeToca: [
      'Corregir el trabajo: lo corrige el área y toca «Marcar corregido».',
      'Detener una etapa: la observación avisa, no bloquea la etapa siguiente.',
      'Abrir la OT de garantía: la abre Administración.',
      'Borrar: una inspección mal registrada se anula con su motivo y queda como evidencia.',
    ],
  },
  nuevo: [
    '**La causa de una garantía la anotas cuando la sabes**, sin esperar al taller. El reclamo dice «Causa anotada» y se cierra solo cuando Administración da por terminada la garantía. Si la anotas después de terminada, se cierra en el acto, como antes.',
    '**Una unidad puede cambiar de cliente o de accesorios** con el trabajo empezado: te llega el aviso, y en la OT y en **Seguimiento por código** sale una franja con lo que cambió y el motivo. Léela y toca **Enterado (Calidad)**. El código no cambia; inspecciona con la lista nueva de accesorios.',
    'En el Resumen de la OT está la **Ficha técnica de la OT**: lo que se vendió, sección por sección, y sus accesorios, sin precios. Úsala para comparar la unidad con lo que pidió el cliente. Sale en las OT que Administración crea en el sistema.',
    'La **Cotización aprobada** está en su pestaña de la OT y en **Seguimiento por código**, al abrir el código: lo que se fabrica, sus accesorios y la entrega comprometida, sin precio ni forma de pago.',
    'En **Seguimiento por código**, al abrir un código ves su **diseño** al lado del número: el plano general o una imagen de la unidad, que pone el Tramitador. Tócalo para verlo en grande.',
    'En el seguimiento, **una etapa vencida cuenta una sola vez**, aunque tenga varias actividades pasadas de fecha.',
    'Las **fotos de cada inspección y los planos se abren ahí mismo**, encima de la pantalla: acercas para ver el detalle, giras y, al cerrar, sigues donde estabas.',
  ],
  tareas: [
    {
      titulo: 'Registrar una inspección',
      cuando: 'Cada vez que revisas una etapa de un código interno.',
      pasos: [
        'Entra a **Inspecciones de calidad** y toca [[Registrar inspección]].',
        'Elige el código interno y la etapa que revisaste. Si el código no tiene etapas armadas, eliges el área que hizo el trabajo.',
        'Marca el resultado. Conforme queda anotado y no le llega nada al área.',
        'Si es No conforme, escribe qué está no conforme (al menos 10 caracteres: es lo que el área va a corregir) y, si puedes, pon fotos.',
        'Toca Registrar. Al área le llega el aviso por la campana, a su cuenta responsable.',
      ],
      captura: {
        ruta: '/calidad',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar inspección' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Registrar inspección».',
      },
    },
    {
      titulo: 'Levantar la observación o volver a observar',
      cuando: 'Cuando el área dice que ya corrigió. La inspección pasa a «Por revisar» y aparece en la pestaña Abiertas.',
      pasos: [
        'Abre la inspección desde Abiertas o desde el aviso de la campana.',
        'Lee en Recorrido lo que hizo el área y mira su foto, si la puso. Ve a revisar el trabajo.',
        'Si quedó bien, toca **Levantar**: la observación se cierra.',
        'Si no quedó bien, toca **Volver a observar** y escribe qué falta: vuelve al área.',
      ],
    },
    {
      titulo: 'Anotar la causa de un reclamo de garantía',
      cuando: 'En cuanto sepas por qué falló: con la OT de garantía en el taller, o cuando Administración da por terminada la garantía (te llega el aviso).',
      pasos: [
        'Entra a **Garantías** y abre el reclamo. Con la garantía en el taller, la ficha dice que ya puedes anotar la causa y ofrece «Anotar la causa».',
        'Elige la causa: Fabricación, Material, Montaje, Uso del cliente, Desgaste u Otra.',
        'En «Qué pasó» escribe lo que encontraste al revisarla: qué falló y por qué.',
        'Con el taller trabajando, toca «Anotar la causa»: el reclamo dice «Causa anotada» y se cierra solo cuando Administración termine la garantía. Con la garantía ya terminada, toca **Anotar y cerrar**: queda cerrado en el acto. La causa ya no se cambia. Video: «Cómo anotar la causa de una garantía sin esperar al taller».',
      ],
    },
    {
      titulo: 'Consultar una unidad antes de inspeccionarla',
      cuando: 'Cuando quieres saber qué lleva la unidad y en qué va.',
      pasos: [
        'En **Seguimiento por código**, busca el código y ábrelo: ves sus etapas, sus planos, sus materiales y su Cotización aprobada.',
        'En **Órdenes de trabajo**, abre su OT: arriba, junto a la fecha de entrega, dice cuándo termina el código y si pasa la entrega al cliente.',
      ],
    },
  ],
  pantallas: {
    '/seguimiento': { nota: 'Las etapas de cada código las reparte RR. HH., por área y con su plazo; cada área arma dentro su cronograma. Tú las consultas y las eliges al inspeccionar.' },
  },
  secciones: [
    {
      titulo: 'Lo que conviene saber',
      alFinal: true,
      tabla: [
        ['Si pasa esto', 'Qué significa'],
        ['Una inspección está «Por corregir» hace días', 'El área todavía no la marca corregida. La pantalla dice desde cuándo espera; Gerencia también lo ve.'],
        ['No encuentras el código interno', 'Solo aparecen los códigos que ya existen en el sistema. Si falta, lo registra Administración con su orden de trabajo.'],
        ['Registraste una inspección por error', 'Ábrela y anúlala con su motivo. No se borra: queda en la pestaña Anuladas.'],
        ['No puedes anotar la causa de una garantía', 'Todavía no tiene su OT de garantía, o se anuló: Administración la abre o enlaza otra. Desde que la tiene ya puedes anotarla.'],
      ],
    },
  ],
}

export default puesto
