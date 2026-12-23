// Calidad (CALIDAD). Las etapas por área las arma RR. HH. (PR 321). Áreas conectadas, entrega 6B (PR 409): anota
// la causa de la garantía antes de que el taller termine, y el reclamo se cierra cuando Administración la termina (regla 5).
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
      'La **causa** de cada reclamo de garantía, cuando su trabajo está terminado.',
    ],
    noTeToca: [
      'Corregir el trabajo: lo corrige el área y lo marca «Corregido».',
      'Detener una etapa: la observación avisa, no bloquea la etapa siguiente.',
      'Abrir la OT de garantía: la abre Administración.',
      'Borrar: una inspección mal registrada se anula con su motivo y queda como evidencia.',
    ],
  },
  nuevo: [
    'La OT tiene la pestaña **Cotización aprobada**: qué cotización se aprobó y cuándo, lo que se fabrica, sus accesorios y la entrega comprometida. Sin precio ni forma de pago: eso lo ven Gerencia, Administración, Contabilidad y Tesorería.',
    'Las etapas de cada código las arma ahora **RR. HH.**, por área y con su plazo; cada área arma dentro su cronograma de actividades. Al inspeccionar eliges la etapa como siempre.',
    'En **Seguimiento por código** ves también el término del código y si pasa la entrega al cliente.',
    '**La causa de una garantía la anotas cuando la sabes**, sin esperar al taller: con la OT de garantía en el taller, la ficha del reclamo ofrece «Anotar la causa». El reclamo dice «Causa anotada» y se cierra solo cuando Administración da por terminada la garantía. Si la anotas después de terminada, se cierra en el acto, como antes.',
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
  ],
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
