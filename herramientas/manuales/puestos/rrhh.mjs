// Recursos Humanos (RRHH). Desde el 28/11: las funciones del MOF, los objetivos y los informes del mes (PR 318 y
// 323), las etapas por área (PR 321), los subcontratos de mano de obra (PR 326), el plazo de cada área y su
// ampliación (PR 347 y 349), el término del código (PR 353) y la OC de su oficina (PR 348). Desde la entrega 6
// de Administración: el buscador y la ficha del contratista, su reporte, y Gerencia aprueba el costo.
// Áreas conectadas, entrega 5 (PR 404 y 405): la bandeja «Por confirmar» de Personal (reglas 30 y 11) y la
// etapa que arma un área (reglas 9 y 10).
// Al 23/12/2026: el área que falta o que la unidad no lleva (PR 435), los recibos por honorarios del personal (PR 381 y
// 402), las evaluaciones y los indicadores (PR 383), el pago en efectivo (PR 390) y la OT del estado de cuenta (PR 425);
// también el visor de PDF y fotos (PR 427) y la primera etapa que reabre la OT ya terminada por Administración (PR 435).
// La planilla del mes completo, el recibo que suma las extras, la tardanza justificada, los pagos de la oficina sin repetir días
// y la planilla que se quita (PR 448); y el precio por unidad en la OC de tu oficina (PR 447).
const puesto = {
  archivo: 'Manual-de-Recursos-Humanos',
  cuenta: 'rrhh',
  // «Contestar a Gerencia» sale en un recibo observado, y el banco no tiene recibos del personal; «Quitar la marca», en un
  // código con un área que la unidad no lleva; «Quitar planilla», en una planilla del mes en preparación y sin personas.
  botonesSinVer: ['Contestar a Gerencia', 'Quitar la marca', 'Quitar planilla'],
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
      '**Recursos Humanos**: Reporte diario, Horas extras, Planilla diaria, Subcontratos y Evaluación de desempeño.',
      '**Control del personal**: Personal, DNI de las cuentas, Asistencia, Tardanzas, Permisos, Observaciones e Indicadores del personal.',
      '**Planillas, costeo e informes**: Planillas, Costeo por código, Pagos de la oficina, Recibos del personal, Informes del mes, Funciones y objetivos y Tiempos de entrega.',
      '**Compras de tu área**: Mis órdenes de compra.',
    ],
    registras: [
      'La ficha del personal y el DNI de las cuentas.',
      'El **visto de RR. HH.** del reporte diario, las horas extras y la planilla diaria.',
      'Las **etapas por área** de cada código, con su inicio y su fecha comprometida, la **ampliación del plazo** y el **área que una unidad no lleva**.',
      'Los **subcontratos de mano de obra** y sus recibos por honorarios, y los **recibos del personal** que cobra así.',
      'Las **evaluaciones de desempeño** que te envían los jefes: las recibes o las devuelves.',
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
    '**La planilla diaria paga el mes completo**: entran solos los domingos y feriados de quien fue al menos un día de esa semana, y quien no falta cobra su remuneración entera. Si alguien trabajó un domingo o un feriado, la pantalla lo nombra: esas horas van sin recargo hasta que el contador confirme cuánto se le suma.',
    '**Quien cobra con recibo por honorarios ya no entra en la planilla diaria**: la pantalla dice a quién deja fuera. Al cargar su recibo ves lo que tiene por sumar, como sus horas extras, y marcas si el monto ya lo lleva.',
    '**Justificas una tardanza** con su motivo, en **Tardanzas**, tarjeta «Cada llegada tarde». La hora queda como se marcó y deja de contar para el descuento; si ya se le había restado, se le devuelve en su próximo pago.',
    '**Pagos de la oficina no paga dos veces un día**: si la persona trabajó antes en el taller, la ventana dice qué días le paga la planilla diaria y propone empezar en su primer día sin pago.',
    '**La planilla del mes creada por error se quita** con «Quitar planilla», mientras no tenga personas. Todas van en soles, y no se crea la de un mes que no empezó.',
    '**Personal por confirmar**: Portería marca y el supervisor reporta a quien todavía no tiene ficha, y te llega en la bandeja «Por confirmar» de Personal, con de dónde vino y sus marcas y horas. Lo confirmas con su ficha o lo descartas con su motivo: no se borra.',
    '**La etapa que arma un área**: si un área no espera tu etapa, la arma por confirmar. Desde «Te toca» del Dashboard entras a **Entre áreas**, que dice cuál, con el enlace a la etapa en Tiempos de entrega: decides el plazo y la confirmas. Una actividad que sale del plazo del área también espera tu decisión.',
    '**El área que falta en un código**: la OT termina sola cuando Maestranza, Producción y Acabados cierran su etapa. Si a un área le falta la suya, el código lo dice, y si llega así al 100 % te llega el aviso: dale su etapa, o marca que esa unidad no la lleva (por ejemplo, el cliente la pinta por su cuenta). Sin eso, la OT no termina y el vehículo no sale. Si el código no tiene ninguna etapa, la OT la da por terminada Administración.',
    '**Evaluación de desempeño**: cada jefe evalúa a su gente y te la envía. Tú la recibes, o la devuelves para que la corrija.',
    '**Recibos del personal**: a quien cobra por recibo por honorarios lo marcas en su hoja, con su RUC y su monto fijo. Cargas su recibo, Gerencia lo aprueba y Tesorería lo paga. Si no cargaste uno, Contabilidad puede cargarlo: te llega el aviso y la fila dice «lo cargó Contabilidad».',
    '**Pago en efectivo**: en la ficha de la persona, «Cómo se le paga», eliges «Depósito en cuenta» o «Efectivo». En la lista de Personal sale quién cobra en efectivo.',
    '**Indicadores del personal**: las tardanzas, los permisos y las faltas sin justificar, por área y por persona, del mes o del año. En la hoja de cada persona bajas su perfil en Excel, PDF o Word.',
    'En **Subcontratos**, el «Estado de cuenta» nombra la OT de cada trabajo: el de fabricación ya no sale con el número de la OT de garantía.',
    '**Si Tesorería anula el pago de una planilla diaria**, te llega el aviso «Pago anulado de la planilla…»: no entregues esas boletas hasta que vuelva a pagar.',
    'En la **OC de tu oficina**, el precio dice por qué unidad va, por ejemplo «Precio unitario por UND».',
    'La **OC de tu oficina suma al costo de su código cuando Gerencia la aprueba**: elige bien el código interno. Al pagarla o recibirla no se cuenta otra vez.',
    'Los **recibos por honorarios, los vouchers y las fotos se abren ahí mismo**, encima de la pantalla, y al cerrar sigues donde estabas. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña.',
  ],
  tareas: [
    {
      titulo: 'Validar el reporte diario y decidir las horas extras',
      cuando: 'Cada día.',
      pasos: [
        'En **Reporte diario**, da el visto de RR. HH. a cada reporte de «Esperan tu visto», arriba, u obsérvalo.',
        'En **Horas extras**, lo que pasa de 8 horas en un día: [[Pagar]] (entra a la próxima planilla con su recargo) o [[Reservar]] (pasa al saldo de la persona).',
        'Las de quien cobra con recibo por honorarios salen en su propia tarjeta, sin «Pagar»: van en su próximo recibo. También las puedes reservar.',
      ],
    },
    {
      titulo: 'Armar la planilla diaria',
      cuando: 'Cuando hay horas validadas por Gerencia y RR. HH.',
      pasos: [
        'En **Planilla diaria**, ármala: hasta 8 horas por día son ordinarias, y las extras, las que decidiste pagar. Los domingos y feriados entran solos: quien no falta cobra su remuneración entera.',
        'Quien cobra con recibo por honorarios no entra: la pantalla dice a quién deja fuera, y sus horas las paga su recibo. Si esos días no van en ningún recibo, toca su nombre y marca «Ya no emite»: entran a la próxima planilla.',
        'Mándala a Tesorería, que paga y adjunta comprobante y boleta.',
        'Entrega cada boleta a su persona y toca «Entregué la boleta».',
      ],
    },
    {
      titulo: 'Poner o cambiar las reglas de la planilla',
      cuando: 'Cuando el contador confirma cómo se paga, o cuando cambia.',
      pasos: [
        'En **Reglas de la planilla**, toca «Confirmar las reglas», o «Cambiar las reglas» si ya había unas guardadas.',
        'Pon el recargo del domingo o feriado trabajado (sin recargo es 0), y elige cómo van el domingo de quien faltó y el mes de quien entra a la mitad. Debajo del recargo sale un ejemplo en soles.',
        'Pon desde qué día rigen: puede ser desde el día siguiente al último que ya pagó una planilla. Al guardar, lo que falta por enviar se calcula con ellas.',
        'No se corrigen ni se borran: si algo cambió, guarda otras con su fecha. Abajo queda la lista de todas. Video: «Cómo poner las reglas de la planilla».',
      ],
      captura: { ruta: '/rrhh/reglas-de-la-planilla', pie: 'Reglas de la planilla: cómo paga hoy, desde cuándo y los cambios guardados.' },
    },
    {
      titulo: 'Repartir las etapas de un código y ampliar un plazo',
      cuando: 'Cuando entra un código nuevo, y cuando un área necesita más días.',
      pasos: [
        'En **Tiempos de entrega**, abre el código que dice «Te toca repartir sus etapas» y da a cada área la suya, con su inicio y su fecha comprometida. Al área le llega el aviso.',
        'Si Administración ya dio por terminada la OT de un código sin etapas, el formulario te lo dice: con la primera etapa, la OT vuelve a abrirse hasta que Maestranza, Producción y Acabados cierren la suya.',
        'Cada supervisor arma dentro su cronograma de actividades. A ti te llega el aviso de cada etapa terminada.',
        'Si a la unidad le falta un área, el código lo dice con la marca «Sin etapa». Toca [[Darle su etapa]] y pon sus fechas, o [[Marcar que no la lleva]] y escribe el motivo. Si te equivocaste, [[Quitar la marca]]. Un área con planos que tienen porcentaje no se puede marcar: primero Diseño los anula o les quita el porcentaje.',
        'Si un área necesita más días, toca [[Ampliar plazo]] en su etapa: por días hábiles o hasta una fecha, con el motivo. Revisa la vista previa y confirma: las áreas siguientes se corren solas.',
        'La etapa que un área armó sin esperarte dice quién la armó y con qué fechas, y que está por confirmar. Decide el plazo: amplíalo si hace falta; si el área tiene actividades fuera del plazo y la entrega no se mueve, toca «No ampliar» y escribe el motivo en una línea. Después toca «Confirmar»: al supervisor le llega el aviso.',
      ],
      captura: { ruta: '/rrhh/tiempos-de-entrega/codigo?codigo=FUL_CM_N3_10_26/43', pie: 'Un código en Tiempos de entrega: sus etapas, y un área que todavía no tiene la suya.' },
    },
    {
      titulo: 'Registrar a una persona',
      cuando: 'Cuando entra alguien nuevo.',
      pasos: [
        'En **Personal**, toca [[Registrar persona]].',
        'Escribe nombres, apellidos, DNI, cargo, fecha de ingreso, área y planilla; su horario; cómo se le paga; y lo que gana y lo que cuesta al mes.',
        'En «Cómo se le paga» elige «Depósito en cuenta», con su banco y su número, o «Efectivo», que no pide cuenta. En cada pago en efectivo la persona firma un papel de que lo recibió, con su nombre, su DNI y su teléfono escritos por ella: es el respaldo ante SUNAFIL.',
        'Con el horario la portería sabe si llegó tarde; con el costo se calcula la hora que va a cada código (el costo mensual entre 240). Los dos montos se corrigen después, pero ya no se dejan vacíos.',
        'Si alguien pasa de la oficina al taller, registra primero su pago de la oficina hasta su último día y después cambia su planilla: cambiada, ya no sale en Pagos de la oficina.',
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
        'Si la ventana dice que unos días se los paga la planilla diaria, no los pongas en ese pago; si dice que otros nadie se los paga y estuvo en la oficina, regístralos aparte.',
        'Si los días ya pasaron, contesta si ya se depositó. El que falta le llega a Tesorería; el que ya se depositó, no.',
        'A quien cobra con recibo por honorarios le paga su recibo: su sueldo se registra igual, solo para el costeo. Si unos días de antes de sus recibos se le depositaron como sueldo, elige «Ya se depositó» y ningún recibo los paga otra vez.',
      ],
    },
    {
      titulo: 'Permisos, tardanzas, observaciones, planillas y costeo',
      cuando: 'Cuando hace falta, y cada mes.',
      pasos: [
        'En **Permisos**, [[Registrar permiso]]: se justifica con horas extras reservadas; lo que no, se descuenta. A quien cobra con recibo por honorarios ningún pago se lo resta.',
        'En **Tardanzas**, [[Justificar]] la de quien llegó tarde con permiso, con su motivo: la marca queda y deja de contar para el descuento. El día con permiso dice «Con permiso ese día»: confirma que era para entrar más tarde. El motivo no se cambia después.',
        'En **Observaciones**, [[Registrar observación]]. No se borran: se anulan con su motivo.',
        'En **Planillas**, [[Importar del Excel]] la planilla del mes y [[Cerrar planilla]]. La que creaste con otro mes u otro tipo, y todavía no tiene personas, se quita con [[Quitar planilla]].',
        'En **Costeo por código**, [[Cargar horas]] las que no vienen del reporte diario.',
      ],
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
      titulo: 'Cargar el recibo por honorarios de una persona',
      cuando: 'Cada vez que emite su recibo alguien del personal que cobra así. El de un subcontratista se sube en su subcontrato.',
      pasos: [
        'La primera vez: en **Personal**, abre la hoja de la persona y toca [[Marcar que emite RxH]]. Pon su RUC, su monto fijo y cada cuánto emite. Si es del taller y sus horas validadas van por la planilla diaria, envíala antes: marcado, ya no entra en ella.',
        'En **Recibos del personal**, toca [[Cargar recibo]], elige a la persona y sube su PDF.',
        'Si la ventana dice que tiene algo por sumar (horas extras, o lo que se le restó de más), mira si el monto del recibo ya lo lleva. Si lo lleva, marca «El monto de este recibo ya lo suma»; si no, sigue esperando al siguiente.',
        'Gerencia lo aprueba y Tesorería lo paga. Si Gerencia lo observa, toca [[Contestar a Gerencia]]. No se borra: se anula con su motivo.',
      ],
      captura: {
        ruta: '/rrhh/personal',
        antes: async (p) => {
          await p.locator('main').getByRole('link', { name: /CÁRDENAS LUNA/ }).first().click()
          await p.waitForURL(/personal\/.+/)
          await p.waitForTimeout(900)
          await p.getByRole('button', { name: 'Marcar que emite RxH' }).first().scrollIntoViewIfNeeded()
          await p.waitForTimeout(500)
        },
        pie: 'La hoja de una persona, con «Marcar que emite RxH».',
      },
    },
    {
      titulo: 'Recibir las evaluaciones de desempeño',
      cuando: 'Cuando un jefe te envía la evaluación de alguien de su área.',
      pasos: [
        'En **Evaluación de desempeño**, en «Por recibir», abre cada una.',
        'Toca [[Marcar como recibida]], o [[Devolver para corregir]] y escribe qué falta. Recibida, ya no se devuelve.',
        'Las que ya atendiste quedan en «Recibidas y devueltas». Abajo, el reporte en Excel o PDF por año, mes, semana o día.',
      ],
      captura: {
        ruta: '/diseno/evaluaciones',
        antes: async (p) => {
          await p.getByRole('link', { name: /DIANA SOTO/ }).first().click()
          await p.waitForTimeout(1500)
          await p.getByRole('button', { name: 'Marcar como recibida' }).scrollIntoViewIfNeeded()
          await p.waitForTimeout(500)
        },
        pie: 'Una evaluación por recibir, con sus dos botones a la derecha.',
      },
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
  ],
  pantallas: {
    '/rrhh/subcontratos': { nota: 'Cada subcontrato espera que Gerencia apruebe su costo; el filtro «Costo observado» junta los que te devolvió. Cuando el supervisor marca que el trabajo terminó, te llega el aviso para cerrarlo. La ficha del contratista junta su foto, su cuenta, sus trabajos y sus recibos con el voucher. «Estado de cuenta» baja en Excel lo que se le debe a una fecha de corte; los descuentos y préstamos se llenan a mano.' },
    '/rrhh/tiempos-de-entrega': { nota: 'El filtro «Pasan la entrega» junta los códigos que terminan después de la entrega. Al ampliar un plazo ves primero la vista previa, y queda el historial. Diseño solo consulta.' },
    '/rrhh/costeo': { nota: 'La mano de obra subcontratada entra al costeo de cada código desde que la registras.' },
  },
}

export default puesto
