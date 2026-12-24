// Mantenimiento de equipos y averías: la cuenta MANTENIMIENTO, su grupo «Mantenimiento». Áreas conectadas,
// entrega 5C (PR 407): la avería de un equipo que no está en el padrón llega «Equipo por confirmar» (regla 35).
// Las fotos de la avería, en el visor (PR 427).
const puesto = {
  archivo: 'Manual-de-Mantenimiento-de-equipos-y-averias',
  cuenta: 'mantenimiento',
  titulo: 'Mantenimiento de equipos y averías',
  subtitulo: 'El padrón de equipos de la planta y las averías que reporta cualquier puesto',
  soloRutas: ['/averias', '/equipos'],
  sinReportar: true,
  ficha: [
    ['Cuenta', 'mantenimiento@\nmetalworkperusac.com'],
    ['Área', 'Mantenimiento'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Mantenimiento lleva el padrón de equipos y atiende las averías que reporta cualquier persona desde su teléfono. El sistema ordena la bandeja por gravedad, avisa a cada uno cuando le toca y guarda la historia de cada equipo. Las OT de mantenimiento de las unidades de los clientes van en su propio manual.',
  columnas: {
    ves: [
      '**Equipos**: el padrón de máquinas y herramientas de la planta, con su estado y quién lo tiene.',
      '**Averías**: todos los reportes, ordenados por gravedad y por días en espera.',
      'La **historia** de cada equipo: sus averías, horas parado y las que se repiten.',
    ],
    registras: [
      'El **alta** de un equipo, sus datos, su estado y su baja con motivo.',
      'Quién tiene **a cargo** cada equipo (también lo cambia Almacén).',
      'La **atención** de cada avería: diagnóstico, repuestos, trabajo hecho y horas parado.',
      'La **anulación** de un reporte que no corresponde, con su motivo.',
    ],
    noTeToca: [
      'Confirmar que el equipo quedó bien: lo confirma quien reportó la avería.',
      'Borrar un equipo o un reporte: el equipo se da de baja y el reporte se anula, con motivo.',
      'Comprar el repuesto: se pide con un RQ, que primero valida Requerimientos.',
    ],
  },
  nuevo: [
    '**La avería de un equipo que no está en el padrón te llega igual**: quien la reporta escribe qué equipo es y de qué área. El reporte dice «Equipo por confirmar»: primero confirmas cuál es del padrón (o lo das de alta) y después la atiendes.',
    'Las **fotos de la avería se abren ahí mismo**, encima de la pantalla: acercas para ver la falla, giras y pasas de una a otra con «Siguiente».',
  ],
  tareas: [
    {
      titulo: 'Llevar el padrón de equipos',
      cuando: 'Cuando llega un equipo nuevo, cambia de área o de persona, se malogra o se da de baja.',
      pasos: [
        'Entra a **Equipos**. Filtra por estado (Operativos, Con observación, Parados) o por categoría, o busca por código, nombre, marca o serie.',
        '[[Nuevo equipo]]: elige la categoría y el sistema propone el código que sigue. Si el equipo ya lleva otro grabado, escríbelo.',
        'Editar: corrige descripción, marca, series, área y ubicación. El área sirve para avisarle a su responsable cuando se reporte una avería.',
        'Estado: Operativo, Con observación o Parado. Los dos últimos piden decir qué tiene. «A cargo de»: el operario, contratista o área que lo tiene.',
        'Para retirarlo del padrón, dentro de Editar dale de baja con su motivo. Si fue un error, se reactiva.',
      ],
    },
    {
      titulo: 'Atender una avería',
      cuando: 'Cuando la campana avisa «Avería AV-…». Cualquier puesto la reporta con «Reportar avería».',
      pasos: [
        'Entra a **Averías**. En «Por atender» van arriba las que detienen el trabajo o son un riesgo para las personas.',
        'Si dice «Equipo por confirmar», abre su ficha: lees lo que escribió quien la reportó. Toca «Confirmar el equipo», elige cuál es del padrón y toca «Confirmar». Si todavía no está, dalo de alta primero.',
        'Abre el reporte, revisa el equipo y toca Atender: escribe tu diagnóstico. Pasa a «En atención».',
        'Si necesitas repuestos, pídelos con un RQ y enlázalo: pasa primero por Requerimientos, que lo valida y lo pasa a Almacén. Quien reportó ve el número y cómo va, sin precios.',
        'Al terminar, cierra la avería con el trabajo hecho y las horas parado. Si el equipo estaba parado por ella, vuelve a Operativo.',
        'Quien la reportó confirma con «¿Quedó bien?». Si elige «No, sigue fallando», la avería vuelve a tu bandeja con la marca «No quedó bien» y lo que sigue fallando.',
      ],
    },
    {
      titulo: 'Leer la historia de un equipo',
      cuando: 'Para saber qué equipo falla más y si un arreglo aguantó.',
      pasos: [
        'Entra a **Equipos**. Arriba están «Parados hoy» y «Los que más fallan». Toca el código del equipo que quieras ver.',
        'Arriba lees cuántas averías tuvo, el tiempo parado, las repetidas (otra avería a menos de 30 días del cierre de la anterior) y cuántas veces no quedó bien.',
        'Abajo está cada reporte con lo que hizo Mantenimiento. Gerencia lee lo mismo.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va una avería',
      alFinal: true,
      tabla: [
        ['Dice', 'Quién la tiene y qué sigue'],
        ['Por atender', 'Mantenimiento: revisa el equipo y anota el diagnóstico.'],
        ['En atención', 'Mantenimiento: hace el trabajo, enlaza el RQ si pidió repuestos y la cierra.'],
        ['Por confirmar', 'Quien la reportó: prueba el equipo y dice si quedó bien. Si ya no tiene cuenta, confirma el responsable del área o Mantenimiento.'],
        ['Quedó bien', 'Nadie: queda en la historia del equipo.'],
        ['Anulada', 'Nadie: queda como evidencia, con su motivo.'],
      ],
      parrafos: ['La avería que detiene el trabajo pone el equipo en «Parado» con el número del reporte. La que es un riesgo para las personas también le avisa a SSOMA.'],
    },
  ],
}

export default puesto
