// Ingeniería: un área sin cuenta propia; la lleva la cuenta de Diseño. Sin cambios desde el 28/11.
const puesto = {
  archivo: 'Manual-de-Ingenieria',
  cuenta: 'diseno',
  titulo: 'Ingeniería',
  subtitulo: 'El área de Ingeniería responde con la cuenta de Diseño',
  soloRutas: ['/calidad'],
  sinDashboard: true,
  sinReportar: true,
  ficha: [
    ['Cuenta', 'diseno@\nmetalworkperusac.com', 'La misma de Diseño e Ingeniería'],
    ['Áreas', 'Diseño e Ingeniería'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'No cambió'],
  ],
  intro:
    'Ingeniería es un área del organigrama sin puesto ni cuenta aparte. Para que sus avisos no se pierdan, la cuenta de Diseño responde también por Ingeniería: recibe lo que Calidad, SSOMA y Mantenimiento le dirigen a esa área y lo atiende con las mismas pantallas.',
  columnas: {
    ves: [
      'El menú de **Diseño e Ingeniería** de siempre: planos, materiales, DXF e informe semanal.',
      '**Observaciones de calidad**: lo no conforme que Calidad anotó a las etapas de Diseño y de Ingeniería.',
      'Los avisos de lo que llega al área de Ingeniería, en la campana y en «Te toca».',
    ],
    registras: [
      '«Corregido» en cada observación de Calidad, con una nota o una foto.',
      'El cierre con evidencia de las acciones correctivas que SSOMA le encargue a la cuenta.',
      'La confirmación de una avería de un equipo del área, cuando quien la reportó ya no tiene cuenta.',
    ],
    noTeToca: [
      'Levantar la observación: la levanta Calidad cuando revisa la corrección.',
      'Asignar al responsable de un área: el administrador del sistema.',
      'Un menú aparte de Ingeniería: no hay. Todo llega a la cuenta de Diseño.',
    ],
  },
  nota: 'Ingeniería no tiene cuenta propia. En el organigrama es un área aparte (ING), pero en el sistema la lleva Diseño. Si más adelante Ingeniería tiene su propia persona, el administrador le asigna su cuenta en Configuración y deja de heredarla. Desde diciembre RR. HH. fija también las funciones y los objetivos del área de Ingeniería.',
  tareas: [
    {
      titulo: 'Corregir una observación de Calidad',
      cuando: 'Cuando la campana avisa que Calidad dejó algo «No conforme» en una etapa de Diseño o de Ingeniería.',
      pasos: [
        'Entra a **Observaciones de calidad**. En «Por corregir» está lo que espera a tu área.',
        'Abre la observación: lee qué está no conforme y mira las fotos de Calidad.',
        'Corrige el trabajo y márcalo corregido: escribe qué se hizo o pon una foto.',
        'Vuelve a Calidad, que la levanta o la vuelve a observar. La observación no detiene la etapa siguiente.',
      ],
    },
    {
      titulo: 'Cerrar una acción correctiva de SSOMA',
      cuando: 'Cuando SSOMA le encarga una corrección a la cuenta.',
      pasos: [
        'Entra a **Reportar incidente**. Arriba está «Tus acciones correctivas», con las vencidas primero.',
        'Abre la acción: dice qué se tiene que hacer y hasta cuándo.',
        'Cuando esté hecho, ciérrala con evidencia: qué se hizo y de una a cuatro fotos. SSOMA la revisa y, si no basta, la reabre.',
      ],
    },
    {
      titulo: 'Atender lo que llega por las averías de equipos del área',
      cuando: 'Cuando un equipo de Diseño o de Ingeniería se reporta con avería.',
      pasos: [
        'La avería le llega a Mantenimiento y, como aviso, a la cuenta responsable del área.',
        'En **Reportar avería** ves tus reportes y los de los equipos de tu área, y cómo va cada uno.',
        'Si quien reportó ya no tiene cuenta, te toca confirmar: prueba el equipo y di si quedó bien.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Lo que conviene saber',
      alFinal: true,
      tabla: [
        ['Pregunta', 'Respuesta'],
        ['¿Con qué usuario entra Ingeniería?', 'Con el de Diseño e Ingeniería (diseno@metalworkperusac.com). Los colaboradores siguen con su cuenta de Colaborador de Diseño.'],
        ['¿Qué cambia en el trabajo diario de Diseño?', 'Nada por Ingeniería: solo se suman los avisos del área. Lo que cambió en diciembre está en el manual de Diseño e Ingeniería.'],
        ['¿Y si Ingeniería tiene su propio encargado?', 'El administrador crea su cuenta y la asigna como responsable del área. Desde ese momento los avisos de Ingeniería le llegan a esa cuenta.'],
      ],
    },
  ],
}

export default puesto
