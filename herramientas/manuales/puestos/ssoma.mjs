// SSOMA (SSOMA). Sin cambios de pantalla desde el 28/11.
const puesto = {
  archivo: 'Manual-de-SSOMA',
  cuenta: 'ssoma',
  titulo: 'SSOMA',
  subtitulo: 'Los reportes de seguridad, sus correcciones, las inspecciones, las charlas y el EPP',
  ficha: [
    ['Cuenta', 'ssoma@\nmetalworkperusac.com'],
    ['Área', 'SSOMA'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'SSOMA recibe los reportes de seguridad que envía cualquier persona, dice qué fue y por qué pasó, encarga a un responsable cada corrección con su fecha y anota el equipo de protección de cada persona. El sistema avisa a cada uno, pone arriba lo vencido y guarda la evidencia.',
  columnas: {
    ves: [
      '**Reportes de seguridad**: todos los accidentes, incidentes y condiciones inseguras, y quién los reportó.',
      '**Acciones correctivas**, con las vencidas arriba.',
      '**Inspecciones de seguridad**, **Charlas e inducciones** y **EPP por persona**.',
    ],
    registras: [
      'La **clasificación** y la **causa** de cada reporte.',
      'Las **acciones correctivas**: qué se hace, quién y hasta cuándo.',
      'Las **inspecciones** de cada área, punto por punto, y las **charlas** con sus asistentes y fotos.',
      'A quién se le entregó cada salida de **EPP** de Almacén, y hasta cuándo le dura.',
    ],
    noTeToca: [
      'Cerrar la acción: la cierra su responsable, con evidencia. Tú la revisas y, si no basta, la reabres.',
      'Diagnósticos médicos: no se guardan. Solo si hubo atención médica y los días perdidos.',
      'Borrar: un reporte, una charla o una inspección mal registrados se anulan con su motivo.',
      'Registrar la salida del EPP: la registra Almacén.',
    ],
  },
  tareas: [
    {
      titulo: 'Clasificar un reporte y encargar su corrección',
      cuando: 'Cuando la campana avisa un reporte nuevo. Cualquier persona lo envía con «Reportar incidente».',
      pasos: [
        'Entra a **Reportes de seguridad** y abre el reporte. Los que faltan clasificar van primero.',
        'Clasifícalo: qué fue (accidente leve, incapacitante o mortal; incidente peligroso; incidente; condición insegura), si hubo atención médica y, si fue incapacitante, los días perdidos. Escribe la causa.',
        'Agrega cada acción: qué se tiene que hacer, el responsable (una cuenta) y la fecha límite. Al responsable le llega el aviso.',
        'El responsable la cierra con lo que hizo y de una a cuatro fotos. Si la evidencia no basta, la reabres con el motivo y una fecha nueva.',
        'Cuando todas las acciones están cerradas, el reporte se cierra solo y le avisa a quien lo reportó. Quién reportó lo ven solo SSOMA y Gerencia.',
      ],
    },
    {
      titulo: 'Seguir las acciones correctivas',
      cuando: 'Todos los días.',
      pasos: [
        'Arriba de **Reportes de seguridad** mira las tres cifras: días sin accidentes, reportes abiertos y acciones vencidas. Cada una lleva a su pestaña.',
        'Las vencidas van arriba, con cuántos días llevan vencidas. Cada fila dice qué se corrige, de dónde viene, quién la tiene y hasta cuándo.',
        'Abre la que quieras para reasignarla, cambiar su fecha o reabrirla.',
      ],
    },
    {
      titulo: 'Registrar una inspección de seguridad',
      cuando: 'Cuando recorres un área, planeada o no.',
      pasos: [
        'Entra a **Inspecciones de seguridad** y toca [[Nueva inspección]].',
        'Elige el área, la fecha y si fue planeada. Marca cada punto: Conforme, No conforme o No aplica.',
        'En cada no conforme escribe qué encontraste, qué se tiene que hacer, el responsable y la fecha: nace su acción correctiva.',
      ],
    },
    {
      titulo: 'Registrar una charla o una inducción',
      cuando: 'Después de cada charla de seguridad o inducción.',
      pasos: [
        'Entra a **Charlas e inducciones** y toca [[Registrar charla]].',
        'Elige si es charla o inducción, escribe el tema, quién la dio y la fecha.',
        'Marca a los asistentes de la lista de RR. HH. y pon de una a cuatro fotos. La pantalla muestra además quién no asistió en el mes.',
      ],
    },
    {
      titulo: 'Anotar a quién se le entregó el EPP',
      cuando: 'Cuando Almacén registra una salida de equipo de protección.',
      pasos: [
        'Entra a **EPP por persona** y abre la vista de salidas de Almacén.',
        'En la salida, anota a quién: elige hasta cuándo dura, marca a cada persona y su cantidad.',
        'En «Por renovar» sale lo vencido y lo que vence en 15 días. Si Almacén ya sacó otro igual, **Anotar a quién** está en la misma fila, con la persona marcada; si no, pídeselo a Almacén. **No se renueva** es solo para quien ya no usa ese equipo. Una entrega anotada no se edita: si quedó mal, se anula con su motivo.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va un reporte',
      alFinal: true,
      tabla: [
        ['Dice', 'Quién lo tiene y qué sigue'],
        ['En SSOMA', 'SSOMA: clasificarlo, anotar la causa y encargar las acciones.'],
        ['En corrección', 'Los responsables de sus acciones: cierran cada acción con evidencia.'],
        ['Corregido', 'Nadie: se cerró solo al cerrarse todas sus acciones.'],
        ['Anulado', 'Nadie: queda como evidencia, con su motivo. Con acciones vigentes no se anula.'],
      ],
    },
  ],
}

export default puesto
