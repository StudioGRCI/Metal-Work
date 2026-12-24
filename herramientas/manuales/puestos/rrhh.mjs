// Recursos Humanos (RRHH). Desde el 28/11: las funciones del MOF, los objetivos y los informes del mes (PR 318 y
// 323), las etapas por área (PR 321), los subcontratos de mano de obra (PR 326), el plazo de cada área y su
// ampliación (PR 347 y 349), el término del código (PR 353) y la OC de su oficina (PR 348). Desde la entrega 6
// de Administración: el buscador y la ficha del contratista, su reporte, y Gerencia aprueba el costo.
// Áreas conectadas, entrega 5 (PR 404 y 405): la bandeja «Por confirmar» de Personal (reglas 30 y 11) y la
// etapa que arma un área (reglas 9 y 10).
const puesto = {
  archivo: 'Manual-de-Recursos-Humanos',
  cuenta: 'rrhh',
  titulo: 'Recursos Humanos',
  subtitulo: 'El personal, las horas, la planilla, los plazos de cada área y los informes del mes',
  ficha: [
    ['Cuenta', 'rrhh@\nmetalworkperusac.com'],
    ['Área', 'Recursos Humanos'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Recursos Humanos lleva la ficha de cada persona, valida las horas del reporte diario, decide las horas extras y arma la planilla diaria que paga Tesorería. Controla la asistencia, las tardanzas, los permisos y las observaciones; importa las planillas del mes y lleva el costeo por código. Reparte las etapas de cada código entre las áreas con su plazo, encarga los subcontratos de mano de obra y fija las funciones y los objetivos que cada jefe presenta en su informe mensual.',
  columnas: {
    ves: [
      '**Recursos Humanos**: Reporte diario, Horas extras, Planilla diaria y Subcontratos.',
      '**Control del personal**: Personal, DNI de las cuentas, Asistencia, Tardanzas, Permisos y Observaciones.',
      '**Planillas, costeo e informes**: Planillas, Costeo por código, Pagos de la oficina, Informes del mes, Funciones y objetivos y Tiempos de entrega.',
      '**Compras de tu área**: Mis órdenes de compra.',
    ],
    registras: [
      'La ficha del personal y el DNI de las cuentas.',
      'El **visto de RR. HH.** del reporte diario, las horas extras y la planilla diaria.',
      'Las **etapas por área** de cada código, con su inicio y su fecha comprometida, y la **ampliación del plazo**.',
      'Los **subcontratos de mano de obra** y sus recibos por honorarios.',
      'Las **funciones del MOF** y los **objetivos del mes** de cada área.',
      'Permisos, observaciones, planillas del mes, horas del costeo, pagos de la oficina y la OC de tu oficina.',
    ],
    noTeToca: [
      'Marcar la asistencia: la portería.',
      'Pagar: Tesorería.',
      'Dar el visto de Gerencia: Gerencia General o de Producción.',
      'Aprobar el costo de un subcontrato de mano de obra: Gerencia General.',
      'Armar el cronograma de actividades de un área: su supervisor, dentro del plazo que pones tú.',
    ],
  },
  nuevo: [
    '**Reglas de la planilla**: cuánto más se paga el domingo o feriado trabajado, cómo va el domingo de quien faltó algún día y el mes de quien entra a la mitad. Las pones tú cuando te las confirme el contador, con la fecha desde la que rigen; lo que ya mandaste a Tesorería no cambia y queda quién las cambió y cuándo.',
    '**Los sueldos de la oficina los paga Tesorería desde el sistema**: registras el sueldo en Pagos de la oficina como siempre y a Tesorería le llega el aviso para depositarlo. Ahí mismo, y en la hoja de la persona, ves si ya se pagó, qué día y cuánto se depositó. El que Tesorería ya pagó se anula después de que ella anule su pago.',
    '**Personal por confirmar**: Portería marca y el supervisor reporta a quien todavía no tiene ficha, y te llega en la bandeja «Por confirmar» de Personal, con de dónde vino y sus marcas y horas. Lo confirmas con su ficha (sus marcas pasan a su asistencia y sus horas al tareo con su costo) o lo descartas con su motivo: no se borra.',
    '**La etapa que arma un área**: si un área no espera tu etapa, la arma por confirmar. Desde «Te toca» del Dashboard entras a **Entre áreas**, que dice cuál, con el enlace a la etapa en Tiempos de entrega: decides el plazo y la confirmas. Una actividad que sale del plazo del área también espera tu decisión.',
    '**Costo del subcontrato por Gerencia**: cada subcontrato de mano de obra que registras espera que Gerencia apruebe su costo; Tesorería paga sus recibos después. Si Gerencia lo observa, lo corriges y le respondes desde el subcontrato; el filtro «Costo observado» los junta.',
    '**Ficha del contratista**: su foto, su cuenta, sus trabajos y sus recibos con el archivo y el voucher; el buscador encuentra por nombre, apellido, RUC o número, y el reporte de sus trabajos sale por año, mes, semana o día, en Excel o PDF.',
    '**Etapas por área**: en Tiempos de entrega das a cada área su etapa del código, con inicio y fecha comprometida; la mueves con su motivo y queda el historial. Diseño solo consulta.',
    '**El área que la unidad no lleva**: la OT termina sola cuando Maestranza, Producción y Acabados cierran su etapa. Si la unidad no lleva una (por ejemplo, el cliente la pinta por su cuenta), márcalo con **Marcar que no la lleva** y su motivo, en Tiempos de entrega; si no, la OT la sigue esperando.',
    '**Ampliar plazo** en cada etapa: por días hábiles o hasta una fecha, con motivo. Primero ves la vista previa; al confirmar, las áreas que empezaban cuando ella terminaba se corren solas, con su cronograma.',
    'Cada área arma su **cronograma de actividades** dentro de tu plazo. El **término del código** sale de sus etapas, y Tiempos de entrega filtra «Pasan la entrega».',
    '**Subcontratos de mano de obra**: los soldadores y demás oficios que se contratan por fuera los registras tú, con sus recibos; Tesorería los paga.',
    '**Funciones y objetivos**: las funciones del MOF y los objetivos del mes de cada área, con meta y peso. No se borran: se retiran desde un mes, con su motivo.',
    '**Informes del mes**: el informe de logro de objetivos que envía cada jefe; vence el día 5 del mes siguiente.',
    '**Mis órdenes de compra**: la OC de lo de tu oficina, sin requerimiento.',
    'La **mano de obra subcontratada** entra al costeo de cada código desde que la registras. Cuando el supervisor marca que el trabajo terminó, te llega el aviso para cerrarlo.',
    'En **Subcontratos**, «Estado de cuenta» baja en Excel lo que se debe a cada contratista a una fecha de corte, con el modelo de la empresa; los descuentos y préstamos se llenan a mano.',
  ],
  tareas: [
    {
      titulo: 'Validar el reporte diario y decidir las horas extras',
      cuando: 'Cada día.',
      pasos: [
        'En **Reporte diario**, da el visto de RR. HH. a cada reporte, u obsérvalo.',
        'En **Horas extras**, lo que pasa de 8 horas en un día: [[Pagar]] (entra a la próxima planilla con su recargo) o [[Reservar]] (pasa al saldo de la persona).',
      ],
    },
    {
      titulo: 'Armar la planilla diaria',
      cuando: 'Cuando hay horas validadas por Gerencia y RR. HH.',
      pasos: [
        'En **Planilla diaria**, ármala: hasta 8 horas por día son ordinarias, y las extras, las que decidiste pagar. Los domingos y feriados entran solos: quien no falta cobra su remuneración entera.',
        'Quien cobra con recibo por honorarios no entra: la pantalla dice a quién deja fuera, y sus horas las paga su recibo.',
        'Mándala a Tesorería, que paga y adjunta comprobante y boleta.',
      ],
    },
    {
      titulo: 'Poner o cambiar las reglas de la planilla',
      cuando: 'Cuando el contador confirma cómo se paga, o cuando cambia.',
      pasos: [
        'En **Reglas de la planilla**, toca «Confirmar las reglas», o «Cambiar las reglas» si ya había unas guardadas.',
        'Pon el recargo del domingo o feriado trabajado (sin recargo es 0), y elige cómo van el domingo de quien faltó y el mes de quien entra a la mitad. Debajo del recargo sale un ejemplo en soles.',
        'Pon desde qué día rigen: puede ser desde el día siguiente al último que ya pagó una planilla. Al guardar, lo que falta por enviar se calcula con ellas.',
        'No se corrigen ni se borran: si algo cambió, guarda otras con su fecha. Abajo queda la lista de todas.',
      ],
      captura: { ruta: '/rrhh/reglas-de-la-planilla', pie: 'Reglas de la planilla: cómo paga hoy, desde cuándo y los cambios guardados.' },
    },
    {
      titulo: 'Repartir las etapas de un código y ampliar un plazo',
      cuando: 'Cuando entra un código nuevo, y cuando un área necesita más días.',
      pasos: [
        'En **Tiempos de entrega**, abre el código y da a cada área su etapa, con su inicio y su fecha comprometida. Al área le llega el aviso.',
        'Cada supervisor arma dentro su cronograma de actividades. A ti te llega el aviso de cada etapa terminada.',
        'Si un área necesita más días, toca «Ampliar plazo» en su etapa: por días hábiles o hasta una fecha, con el motivo. Revisa la vista previa y confirma: las áreas siguientes se corren solas.',
        'La etapa que un área armó sin esperarte dice quién la armó y con qué fechas, y que está por confirmar. Decide el plazo: amplíalo si hace falta; si el área tiene actividades fuera del plazo y la entrega no se mueve, toca «No ampliar» y escribe el motivo en una línea. Después toca «Confirmar»: al supervisor le llega el aviso.',
      ],
      captura: { ruta: '/rrhh/tiempos-de-entrega', pie: 'Tiempos de entrega: cada código con su semáforo, sus etapas y su término.' },
    },
    {
      titulo: 'Registrar un subcontrato de mano de obra',
      cuando: 'Cuando el taller contrata a un soldador u otro oficio por fuera.',
      pasos: [
        'En **Subcontratos**, toca [[Nuevo subcontrato]].',
        'Elige el subcontratista, el trabajo, el área (Maestranza, Producción o Acabados) y el código interno; pon lo pactado, el inicio y el término.',
        'Gerencia aprueba su costo; contra cada subcontrato subes sus recibos por honorarios y Tesorería los paga cuando el costo está aprobado. El supervisor lo ve sin montos y reporta su avance.',
        'Si Gerencia lo observa, ábrelo: si hay que cambiar lo pactado, corrígelo con **Corregir** y vuelve solo a Gerencia; si estaba bien, toca **Responder a Gerencia** y explícale por qué.',
      ],
    },
    {
      titulo: 'Fijar las funciones y los objetivos, y leer los informes',
      cuando: 'Al empezar el mes, y cuando llegan los informes.',
      pasos: [
        'En **Funciones y objetivos**, elige el área y registra sus funciones del MOF y sus objetivos con meta y peso.',
        'El jefe de cada área los presenta en su informe mensual, que vence el día 5 del mes siguiente.',
        'En **Informes del mes** lees cada informe: el logro de cada objetivo, las funciones, las dificultades, el plan y la evidencia. Gerencia los consulta.',
      ],
    },
    {
      titulo: 'Registrar a una persona',
      cuando: 'Cuando entra alguien nuevo.',
      pasos: [
        'En **Personal**, toca [[Registrar persona]].',
        'Escribe nombres, apellidos, DNI, cargo, fecha de ingreso, área y planilla; su horario; dónde se le paga; y lo que gana y lo que cuesta al mes.',
        'Con el horario la portería sabe si llegó tarde; con el costo se calcula la hora que va a cada código (el costo mensual entre 240).',
      ],
    },
    {
      titulo: 'Confirmar al personal por confirmar',
      cuando: 'Cuando Portería o un supervisor registra a alguien que todavía no tiene ficha.',
      pasos: [
        'En **Personal**, arriba, está la bandeja «Por confirmar». Cada fila dice de dónde vino la persona y qué marcas y horas tiene.',
        'Toca «Confirmar»: va elegida la ficha con su mismo nombre. Si es ella, toca «Confirmar con esta ficha»; si todavía no tiene ficha, regístrala primero con [[Registrar persona]].',
        'Sus marcas pasan a su asistencia y sus horas al tareo con su costo.',
        'Si no es del personal (un visitante), toca «Descartar» y escribe el motivo. No se borra: queda con su motivo y sus marcas no pasan a nadie.',
      ],
    },
    {
      titulo: 'Registrar el sueldo de una persona de la oficina',
      cuando: 'Cada vez que se le paga: por semana, por quincena o por mes.',
      pasos: [
        'En **Pagos de la oficina**, toca [[Registrar pago]] y elige a la persona y sus días.',
        'Escribe su sueldo de esos días, antes de descuentos: las tardanzas y los permisos se restan solos. A quien cobra con recibo por honorarios no se le resta nada aquí.',
        'Si los días ya pasaron, contesta si ya se depositó. El que falta le llega a Tesorería; el que ya se depositó, no.',
        'A quien cobra con recibo por honorarios le paga su recibo: su sueldo se registra igual, solo para el costeo. Si unos días de antes de sus recibos se le depositaron como sueldo, elige «Ya se depositó» y ningún recibo los paga otra vez.',
      ],
    },
    {
      titulo: 'Permisos, tardanzas, observaciones, planillas y costeo',
      cuando: 'Cuando hace falta, y cada mes.',
      pasos: [
        'En **Permisos**, [[Registrar permiso]]: se justifica con horas extras reservadas; lo que no, se descuenta.',
        'En **Tardanzas**, [[Justificar]] la de quien llegó tarde con permiso, con su motivo: la marca queda y deja de contar para el descuento.',
        'En **Observaciones**, [[Registrar observación]]. No se borran: se anulan con su motivo.',
        'En **Planillas**, [[Importar del Excel]] la planilla del mes y [[Cerrar planilla]]. En **Costeo por código**, [[Cargar horas]] las que no vienen del reporte diario.',
      ],
    },
  ],
}

export default puesto
