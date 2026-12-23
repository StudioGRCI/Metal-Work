// Supervisión de área (SUPERVISION de Maestranza, Producción y Acabados). Desde el 28/11: el V°B° de la ficha
// (PR 315), el RQ pasa por Requerimientos (PR 320), Producción sin DXF y el % del plano (PR 330), el reporte con
// el plan del día siguiente y su PDF (PR 346), el cronograma de actividades (PR 347) y Acabados por cronograma (PR 351).
// Áreas conectadas, entrega 5 (PR 404 y 405): el reporte con quien no está en la lista (regla 11), la etapa del área
// sin esperar a RR. HH. (regla 9) y la actividad que sale del plazo (regla 10).
const puesto = {
  archivo: 'Manual-de-Supervision',
  cuenta: 'sup.mtz',
  // Está en el detalle de cada reporte diario (/reportes-diarios/[id]), que el recorrido del menú no abre.
  botonesSinVer: ['Descargar PDF'],
  titulo: 'Supervisión de área',
  subtitulo: 'El reporte del día, los planos, el cronograma de tu área y el material de cada unidad',
  ficha: [
    ['Cuentas', 'supervisor.maestranza@\nsupervisor.produccion@\nsupervisor.acabados@\nmetalworkperusac.com'],
    ['Áreas', 'Maestranza, Producción y Acabados'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Cada supervisor reporta el día de su área por código interno, recibe los planos de Diseño, arma el cronograma de actividades de su área dentro del plazo de RR. HH., pide el material de cada unidad, sigue sus subcontratos y corrige lo que Calidad observa. Las tres cuentas tienen el mismo menú; las capturas son de Maestranza.',
  columnas: {
    ves: [
      '**Supervisión**: Reporte diario, Planos y etapas, Subcontratos, RQ por unidad, Requerimientos, Gasto operativo, Stock en almacén y Observaciones de calidad.',
      'Las **órdenes de trabajo** de tu área, en consulta.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'El **reporte diario**: trabajos con su avance, quién trabajó y cuántas horas, fotos y **lo que se hará el día siguiente**.',
      '«Recibido» en cada plano y el **cronograma de actividades** de tu área, con su inicio y su fin.',
      'El **V°B°** de los pasos de verificación de la ficha (Producción y Maestranza).',
      'El **RQ** de cada unidad y el del área (gasto operativo), y la corrección de una observación de calidad.',
    ],
    noTeToca: [
      'Validar tu reporte: Gerencia y RR. HH.',
      'Fijar el plazo de tu área: RR. HH. (y lo amplía si hace falta).',
      'Validar tu RQ o autorizar lo que se pasa del metrado: Requerimientos.',
      'Cargar los planos: Diseño. Ver montos de los subcontratos: no.',
    ],
  },
  nuevo: [
    'La **OT avanza sola** con lo que tu gente registra: el primer registro del taller la pasa a «En proceso», y termina cuando Maestranza, Producción y Acabados cierran su etapa. Por eso, al acabar, **da por terminada tu etapa**: sin eso la OT sigue abierta y el vehículo no sale. Ya no espera a que un jefe la inicie ni pide etapas para empezar.',
    'La OT tiene la pestaña **Cotización aprobada**: qué cotización se aprobó y cuándo, lo que se fabrica, sus accesorios y la entrega comprometida. Sin precio ni forma de pago: eso lo ven Gerencia, Administración, Contabilidad y Tesorería.',
    'El **reporte diario** termina con lo que hará tu gente el siguiente día de taller: es obligatorio. El detalle tiene [[Descargar PDF]], en el formato de la empresa y sin costos.',
    'Junto a «Va en (%)» ves cuánto vale el plano en la unidad. **Acabados** no reporta por planos: reporta las actividades de su cronograma; el primer reporte pone el inicio real y el 100 % el fin.',
    'RR. HH. fija el **plazo de tu área** en cada código; dentro de él armas tu **cronograma de actividades** con los planos de Diseño. Si RR. HH. amplía el plazo de un área, las siguientes se corren solas.',
    'Tu **RQ** nace como pedido y pasa primero por **Requerimientos**, que lo valida. Lo que se pasa del metrado lo autoriza Requerimientos, no Diseño.',
    'Los **DXF** los descarga solo Maestranza. Supervisión de Producción y de Maestranza da el **V°B° de la ficha** desde Planos y etapas.',
    'Consultas las **órdenes de trabajo** (Resumen, Cotización aprobada, Expediente y Planos) y la **ficha técnica** de cada unidad. Los subcontratos de mano de obra los encarga RR. HH.',
    '**Pones en el reporte a quien no está en la lista**: quien marcó Portería sin ficha ya sale, dicho por confirmar; y con «No está en la lista» escribes a cualquier otro con sus horas. Sus horas quedan en el reporte, pero no van a planilla ni a costos hasta que RR. HH. lo confirma.',
    '**Armas la etapa de tu área sin esperar a RR. HH.**: si RR. HH. todavía no le dio una etapa a tu área en un código, la tarjeta ofrece «Armar la etapa de mi área», con su nombre y sus fechas. Queda «Por confirmar» y RR. HH. recibe el aviso.',
    'Una **actividad que no cabe en el plazo** ya no se frena: entra marcada «Fuera del plazo del área» y RR. HH. decide si amplía el plazo o no, con su motivo, que te llega en el aviso.',
  ],
  tareas: [
    {
      titulo: 'Reportar el día',
      cuando: 'Al terminar cada jornada.',
      pasos: [
        'Entra a **Reporte diario** y crea el reporte de cada código interno donde trabajó tu área.',
        'Anota los trabajos con su avance (Acabados, cada actividad de su cronograma), quién trabajó y cuántas horas, y las fotos. Para un subcontrato, elígelo en «Sobre qué».',
        'Quien marcó Portería sin ficha sale en la lista dicho por confirmar: elígelo como a cualquiera. Si alguien no está en ninguna lista, toca «No está en la lista» y escribe sus nombres, sus apellidos y sus horas.',
        'Al final escribe lo que se hará el día siguiente y envíalo. Las horas pasan solas al costeo.',
        'Gerencia y RR. HH. lo validan, o te lo observan: lo corriges y lo vuelves a enviar.',
      ],
    },
    {
      titulo: 'Recibir los planos y armar tu cronograma',
      cuando: 'Cuando Diseño carga planos para tu área y RR. HH. fija tu plazo.',
      pasos: [
        'En **Planos y etapas**, abre el plano y marca «Recibido».',
        'Arma las actividades de tu área dentro del plazo que puso RR. HH., cada una con su inicio y su fin, y únele sus planos.',
        'Si RR. HH. todavía no le dio una etapa a tu área, la tarjeta del código lo dice: toca «Armar la etapa de mi área», escribe su nombre y cuándo empieza y termina tu área. Queda por confirmar y ya puedes armar tus actividades.',
        'Si una actividad no cabe en el plazo, entra igual, marcada «Fuera del plazo del área». RR. HH. decide si amplía el plazo.',
        'Producción y Maestranza dan aquí el V°B° de los pasos de verificación de la ficha: los códigos que lo esperan salen arriba, en «Esperan tu V°B°». Maestranza descarga los DXF.',
      ],
      captura: { ruta: '/planos', pie: 'Planos y etapas: los códigos de tu área con sus planos y su cronograma.' },
    },
    {
      titulo: 'Pedir el material de una unidad',
      cuando: 'Cuando una unidad de tu área necesita material.',
      pasos: [
        'Mira antes **Stock en almacén**.',
        'En **RQ por unidad**, toca [[Nuevo RQ]] en la tarjeta de la unidad: el código y el área ya van puestos.',
        'Escribe la justificación, para cuándo se necesita, y agrega cada insumo con su cantidad.',
        'Le llega primero a **Requerimientos**, que lo valida. Si se pasa del metrado, escribe por qué: espera el visto de Requerimientos. Lo sigues en Requerimientos: verde es lo que ya puedes recoger.',
        'Para lo que necesita el área y no una unidad, en Requerimientos elige que es para el área: va a Gasto operativo.',
      ],
    },
  ],
}

export default puesto
