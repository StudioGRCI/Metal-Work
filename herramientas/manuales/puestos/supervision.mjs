// Supervisión de área (SUPERVISION de Maestranza, Producción y Acabados). Desde el 28/11: el V°B° de la ficha
// (PR 315), el RQ pasa por Requerimientos (PR 320), Producción sin DXF y el % del plano (PR 330), el reporte con
// el plan del día siguiente y su PDF (PR 346), el cronograma de actividades (PR 347) y Acabados por cronograma (PR 351).
// Áreas conectadas, entrega 5 (PR 404 y 405): el reporte con quien no está en la lista (regla 11), la etapa del área
// sin esperar a RR. HH. (regla 9) y la actividad que sale del plazo (regla 10).
// Al 23/12/2026: empezar y terminar la etapa del área (PR 435), la ficha de la OT (PR 389 y 391), el cambio de cliente y de
// accesorios (PR 401 a 406), el diseño del código (PR 420), los planos y los DXF en el visor (PR 427) y las tareas que faltaban:
// subcontratos, Calidad y evaluaciones.
const puesto = {
  archivo: 'Manual-de-Supervision',
  cuenta: 'sup.mtz',
  // «Descargar PDF» está en el detalle de cada reporte diario (/reportes-diarios/[id]), que el recorrido del menú no abre.
  // «Marcar fin real» sale cuando el trabajo ya tiene su inicio; «Enviar a RR. HH.», en una evaluación guardada; «Enterado»,
  // cuando una unidad cambia de cliente o de accesorios; «¿No llegó…?», en el RQ con una salida: el banco no los tiene a la vista.
  botonesSinVer: ['Descargar PDF', 'Marcar fin real', 'Enviar a RR. HH.', '¿No llegó o llegó incompleto?'],
  titulo: 'Supervisión de área',
  subtitulo: 'El reporte del día, los planos, el cronograma de tu área y el material de cada unidad',
  ficha: [
    ['Cuentas', 'supervisor.maestranza@\nsupervisor.produccion@\nsupervisor.acabados@\nmetalworkperusac.com'],
    ['Áreas', 'Maestranza, Producción y Acabados'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Cada supervisor reporta el día de su área por código interno, recibe los planos de Diseño, arma el cronograma de actividades de su área dentro del plazo de RR. HH., pide el material de cada unidad, sigue sus subcontratos y corrige lo que Calidad observa. Las tres cuentas tienen el mismo menú; las capturas son de Maestranza y de Producción.',
  columnas: {
    ves: [
      '**Supervisión**: Reporte diario, Planos y etapas, Subcontratos, RQ por unidad, Requerimientos, Gasto operativo, Stock en almacén y Observaciones de calidad.',
      'Las **órdenes de trabajo**, en consulta y sin precios.',
      '**Personal de su área**: Evaluación de desempeño.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'El **reporte diario**: trabajos con su avance, quién trabajó y cuántas horas, fotos y **lo que se hará el día siguiente**.',
      '«Recibido» en cada plano, el **cronograma de actividades** de tu área y cuándo **empezó y terminó** su etapa.',
      'El **V°B°** de los pasos de verificación de la ficha (Producción y Maestranza).',
      'El **RQ** de cada unidad y el del área (gasto operativo).',
      'La corrección de una observación de Calidad y las fechas reales de tus **subcontratos**.',
      'La **evaluación de desempeño** de la gente de tu área.',
    ],
    noTeToca: [
      'Validar tu reporte: Gerencia y RR. HH.',
      'Fijar el plazo de tu área: RR. HH. (y lo amplía si hace falta).',
      'Validar tu RQ o autorizar lo que se pasa del metrado: Requerimientos.',
      'Cargar los planos: Diseño. Ver montos de los subcontratos: no.',
    ],
  },
  nuevo: [
    'La **OT avanza sola** con lo que tu gente registra: el primer registro del taller la pasa a «En proceso», y termina cuando Maestranza, Producción y Acabados cierran su etapa. Por eso, al acabar, **da por terminada tu etapa**: sin eso la OT sigue abierta y el vehículo no sale.',
    '**Una unidad puede cambiar de cliente** con el trabajo empezado, o intercambiarlo con otra. Te llega el aviso y sale una franja en la OT y en el código con el cliente nuevo, el motivo y la fecha de entrega. Mira si cambia lo que va primero y toca **Enterado**, con el nombre de tu área. El código no cambia: sigues reportando con el mismo.',
    '**También pueden cambiar los accesorios**: la franja dice qué se agrega, qué se quita y por qué. Si lo que se quita ya está montado, se retira. El que cambia pierde su visto bueno. Toca **Enterado**.',
    'En el Resumen de la OT está la **Ficha técnica de la OT**: lo que hay que fabricar, sección por sección, y sus accesorios, sin precios. Sale en las OT que Administración crea en el sistema. Si la corrige antes de que empieces, te llega el aviso: trabaja con la última versión.',
    'La OT tiene la pestaña **Cotización aprobada**: lo que se fabrica, sus accesorios y la entrega comprometida, sin precio ni forma de pago.',
    'En **Planos y etapas**, cada código muestra su **diseño** al lado del número: el plano general o una imagen de la unidad, que pone el Tramitador. Tócalo para verlo en grande. Si es un PDF ves solo la primera hoja; el completo se lo pides a Diseño.',
    'Si Administración corrige el código interno de una unidad que nadie había usado, te llega el aviso «El código … ahora es …». Reporta con el código nuevo. Un código con trabajo registrado ya no se cambia.',
    '**Pones en el reporte a quien no está en la lista**: quien marcó Portería sin ficha ya sale, dicho por confirmar; y con «No está en la lista» escribes a cualquier otro con sus horas. No van a planilla ni a costos hasta que RR. HH. lo confirma.',
    '**Armas la etapa de tu área sin esperar a RR. HH.** Queda «Por confirmar» y RR. HH. recibe el aviso.',
    'Una **actividad que no cabe en el plazo** ya no se frena: entra marcada «Fuera del plazo del área» y RR. HH. decide si amplía el plazo o no, con su motivo, que te llega en el aviso.',
    '**Evalúas a la gente de tu área** en **Evaluación de desempeño** y la envías a RR. HH.',
    'El aviso de un plano o de una etapa te lleva a **su código** en Planos y etapas.',
    '**Avisos nuevos**: cuando se anula una OT en la que trabaja tu área, cuando RR. HH. anula un reporte diario tuyo y cuando un subcontrato tuyo se anula o pasa a otra área.',
    'Los **planos, la ficha técnica y las fotos se abren ahí mismo**, encima de la pantalla: acercas, giras y, al cerrar, sigues donde estabas. En **Maestranza**, cada **DXF** sale dibujado en la lista y, al tocarlo, dice cuánto mide; para cortar vale el archivo descargado.',
  ],
  tareas: [
    {
      titulo: 'Reportar el día',
      cuando: 'Al terminar cada jornada.',
      pasos: [
        'Entra a **Reporte diario** y toca [[Nuevo reporte]]. Pon el día, el asunto y una breve descripción.',
        'Escribe el código interno donde trabajó tu gente (de un mantenimiento o una garantía, el N.º de su OT; si no fue para una unidad, PLANTA). En «Sobre qué» elige el plano (en Acabados, la actividad de tu cronograma), el subcontrato o «Tarea nueva», y en «Va en (%)» su avance.',
        'Con [[Agregar persona]] pones quién trabajó y cuántas horas. Quien marcó Portería sin ficha sale en la lista, dicho por confirmar. Si alguien no aparece, toca [[No está en la lista]] y escribe sus nombres, sus apellidos y sus horas.',
        'Suma lo demás con [[Agregar trabajo]] y [[Agregar otro código interno]], y pon hasta 3 fotos por código.',
        'Escribe qué hará tu gente el siguiente día de taller y toca [[Subir reporte]]. Las horas pasan solas al costeo.',
        'Gerencia y RR. HH. lo validan, o te lo observan: lo corriges y lo vuelves a subir. Con [[Descargar PDF]] lo tienes en el formato de la empresa.',
      ],
      captura: { ruta: '/reportes-diarios/nuevo?codigo=FUL_CM_N3_10_26/43', pie: 'El reporte nuevo: el día, el código, el trabajo con su avance y quién trabajó.' },
    },
    {
      titulo: 'Recibir los planos y armar tu cronograma',
      cuando: 'Cuando Diseño carga planos para tu área y RR. HH. fija tu plazo.',
      pasos: [
        'En **Planos y etapas**, toca [[Abrir PDF]] para ver el plano ahí mismo, ciérralo y toca [[Marcar recibido]]. El % que ves es lo que ese plano vale en la unidad.',
        'En la etapa de tu área, toca [[Actividad]] y agrega lo que tu gente va a hacer, con su inicio y su fin, dentro del plazo de RR. HH. Si te ayuda, únele sus planos.',
        'Si RR. HH. todavía no le dio una etapa a tu área, la tarjeta del código lo dice: toca «Armar la etapa de mi área», escribe su nombre y cuándo empieza y termina tu área. Queda por confirmar y ya puedes armar tus actividades. Si la ventana avisa que la OT ya estaba terminada, tu etapa la vuelve a abrir: ármala solo si falta trabajo.',
        'Si una actividad no cabe en el plazo, entra igual, marcada «Fuera del plazo del área». RR. HH. decide si amplía el plazo.',
        'Producción y Maestranza dan aquí el V°B° de la ficha: los códigos que lo esperan salen arriba, en «Esperan tu V°B°». En la tarjeta del código toca «Verificación», que dice cuántos pasos faltan por marcar. Maestranza mira aquí cada DXF y lo descarga.',
      ],
      captura: {
        ruta: '/planos',
        cuenta: 'sup.prd',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Marcar recibido' }).first().scrollIntoViewIfNeeded()
          await p.waitForTimeout(600)
        },
        pie: 'Planos y etapas de Producción: un plano por recibir y la etapa del área.',
      },
    },
    {
      titulo: 'Empezar y terminar la etapa de tu área',
      cuando: 'Cuando tu área empieza y cuando acaba su trabajo en una unidad. Si el código ya tiene el 100 % y tu etapa sigue abierta, te llega el aviso «Falta cerrar la etapa».',
      pasos: [
        'En **Planos y etapas**, busca el código. En la etapa de tu área toca [[Empezó]] y confirma con «Marcar empezada». En Acabados sale empezada sola con la primera actividad que empieza.',
        'Cuando tu área acabó, toca [[Terminó]], revisa la fecha y toca [[Marcar terminada]].',
        'Si terminó después de su fecha, escribe por qué se atrasó. Lo ve Gerencia.',
        'Cuando las tres áreas cerraron la suya y el avance llega a 100 %, la OT pasa sola a «Terminada». Si te equivocaste, toca «Reabrir» y escribe por qué.',
      ],
      captura: {
        ruta: '/planos',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Terminó' }).first().click()
          await p.waitForTimeout(900)
        },
        pie: 'La ventana para dar por terminada la etapa de tu área.',
      },
    },
    {
      titulo: 'Pedir el material de una unidad',
      cuando: 'Cuando una unidad de tu área necesita material.',
      pasos: [
        'Mira antes **Stock en almacén**.',
        'En **RQ por unidad**, toca [[Nuevo RQ]] en la tarjeta de la unidad: el código y el área ya van puestos.',
        'Escribe la justificación, para cuándo se necesita, y agrega cada insumo con su cantidad.',
        'Le llega primero a **Requerimientos**, que lo valida. Si se pasa del metrado, escribe por qué: espera el visto de Requerimientos. Lo sigues en Requerimientos: verde es lo que ya puedes recoger.',
        'Si Almacén dice que entregó algo y no llegó, o llegó incompleto, abre tu requerimiento y toca [[¿No llegó o llegó incompleto?]]: dices qué pasó y Almacén te responde.',
        'Lo que necesita el área y no una unidad se pide en la tarjeta «Gasto operativo del área»: no se carga a ninguna OT.',
      ],
      captura: { ruta: '/requerimientos/unidades', pie: 'RQ por unidad: cada código con su botón «Nuevo RQ» y cómo va lo que ya pediste.' },
    },
    {
      titulo: 'Corregir una observación de Calidad',
      cuando: 'Cuando Calidad encuentra algo no conforme en el trabajo de tu área: te llega el aviso.',
      pasos: [
        'Entra a **Observaciones de calidad** y abre la que está «Por corregir»: lee qué está mal y mira las fotos.',
        'Corrige el trabajo y toca [[Marcar corregido]]: escribe qué se hizo o pon una foto.',
        'Calidad la levanta, o la vuelve a observar con lo que falta.',
      ],
      captura: {
        ruta: '/calidad',
        cuenta: 'sup.prd',
        antes: async (p) => {
          await p.getByRole('link', { name: /VPP_CM_N3_10_26\/41/ }).first().click()
          await p.waitForTimeout(1800)
        },
        pie: 'Una observación por corregir, en la cuenta de Producción.',
      },
    },
    {
      titulo: 'Seguir los subcontratos de tu área',
      cuando: 'Mientras alguien de fuera trabaja en una unidad de tu área. Los encarga RR. HH. o Administración; tú no ves los montos.',
      pasos: [
        'En **Subcontratos**, toca [[Marcar inicio real]] el día que empieza.',
        'Con [[Reportar avance]] subes su avance: se abre el reporte diario con el subcontrato ya elegido.',
        'Cuando termina, toca [[Marcar fin real]]: a RR. HH. o a Administración le llega el aviso para cerrarlo.',
      ],
    },
    {
      titulo: 'Evaluar a la gente de tu área',
      cuando: 'Cuando toca calificar el trabajo de alguien de tu área.',
      pasos: [
        'En **Evaluación de desempeño**, toca [[Nueva evaluación]] y elige a la persona: se llenan su puesto, su área y su ingreso. Escribe tu nombre en «Evaluador».',
        'Califica cada punto del 1 al 5 y toca «Guardar evaluación».',
        'Ábrela y toca [[Enviar a RR. HH.]]: guardada sola, queda en borrador. Si RR. HH. la devuelve, corrígela y envíala otra vez. Ves solo las tuyas.',
      ],
    },
  ],
  pantallas: {
    '/reportes-diarios': { nota: 'Termina con lo que hará tu gente el siguiente día de taller: es obligatorio. Acabados no reporta por planos, sino por las actividades de su cronograma: el primer reporte pone el inicio real y el 100 % el fin.' },
    '/planos': { nota: 'Si RR. HH. amplía el plazo de un área, las siguientes se corren solas, con su cronograma. Los DXF los descarga solo Maestranza.' },
    '/requerimientos': { nota: 'Lo que se pasa del metrado lo autoriza Requerimientos, no Diseño.' },
  },
}

export default puesto
