// Gerencia de Producción (GERENCIA_PRODUCCION). Desde el 28/11: el reporte diario con el plan del día
// siguiente y su PDF (PR 346), Acabados por cronograma (PR 351), la ficha técnica (PR 335) y el término del código (PR 353).
const puesto = {
  archivo: 'Manual-de-Gerencia-de-Produccion',
  cuenta: 'gerencia.produccion',
  // Está en el detalle de cada reporte diario (/reportes-diarios/[id]), que el recorrido del menú no abre.
  botonesSinVer: ['Descargar PDF'],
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
    ves: ['**Por validar**: Reporte diario.', '**Avance**: Seguimiento por código y Tiempos de entrega.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: ['El **visto de Gerencia** del reporte diario de cada supervisor, o su observación para que lo corrija.'],
    noTeToca: [
      'El visto de RR. HH.: lo da Recursos Humanos.',
      'Ver costos, precios, márgenes, cotizaciones o clientes: no son de tu puesto.',
      'Cambiar el visto que ya dio Gerencia General: la pantalla dice de quién es.',
    ],
  },
  nuevo: [
    'El **reporte diario** termina con lo que hará la gente el día siguiente (obligatorio) y se descarga en **PDF** con el formato de la empresa, sin costos.',
    '**Acabados** reporta por las actividades de su cronograma, no por planos: el primer reporte pone el inicio real y el 100 % el fin.',
    'Cada área arma su **cronograma de actividades** dentro del plazo que fija RR. HH.; si RR. HH. amplía el plazo de un área, las siguientes se corren solas.',
    'El **término de cada código** sale de sus etapas y Tiempos de entrega filtra «Pasan la entrega».',
    'Ves la **ficha técnica** de cada unidad (medidas generales y vistas) en el seguimiento.',
  ],
  tareas: [
    {
      titulo: 'Dar el visto al reporte diario',
      cuando: 'Cada día, cuando los supervisores reportan.',
      pasos: [
        'Entra a **Reporte diario**: los que esperan el tuyo van arriba, en «Esperan tu visto».',
        'Abre cada reporte: los trabajos con su avance, el personal con sus horas, las fotos y lo que se hará el día siguiente. Con [[Descargar PDF]] lo tienes en el formato de la empresa.',
        'Da el visto de Gerencia, u obsérvalo con lo que falta para que el supervisor lo corrija.',
        'Si Gerencia General ya dio el visto, la pantalla dice de quién es y no lo cambia. Con el de RR. HH., las horas pasan a la planilla diaria.',
      ],
    },
    {
      titulo: 'Seguir el avance de un código',
      cuando: 'Para saber cómo va cada unidad.',
      pasos: [
        'En **Seguimiento por código**, busca el código interno: ves sus etapas con su avance, la lista de materiales contra lo pedido, los planos de cada área y su ficha técnica.',
        'En **Tiempos de entrega**, el semáforo: rojo si una etapa o la entrega ya venció, ámbar si vence pronto o si el término pasa la entrega, verde si va a tiempo. «Sin etapas» es el código que Recursos Humanos todavía no reparte.',
      ],
      captura: { ruta: '/rrhh/tiempos-de-entrega', pie: 'Tiempos de entrega: el semáforo de cada código y su término.' },
    },
  ],
}

export default puesto
