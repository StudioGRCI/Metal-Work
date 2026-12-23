// Mantenimiento de unidades: la cuenta MANTENIMIENTO, su grupo «Unidades de clientes». Desde el 28/11 su RQ
// pasa primero por Requerimientos (PR 320).
const puesto = {
  archivo: 'Manual-de-Mantenimiento-de-unidades',
  cuenta: 'mantenimiento',
  titulo: 'Mantenimiento de unidades',
  subtitulo: 'Las OT de mantenimiento de los clientes: su pedido de materiales y su reporte diario',
  soloRutas: ['/mantenimiento', '/reportes-diarios', '/requerimientos', '/gasto-operativo'],
  ficha: [
    ['Cuenta', 'mantenimiento@\nmetalworkperusac.com'],
    ['Área', 'Mantenimiento'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Mantenimiento ve las órdenes de trabajo de las unidades que los clientes traen a mantenimiento, pide sus materiales con el N.º de la OT, reporta cada día lo trabajado y pide lo que el área necesita para trabajar como gasto operativo. Es la misma cuenta que lleva los equipos de la planta: son dos grupos del mismo menú.',
  columnas: {
    ves: [
      '**OT de mantenimiento**: las órdenes de las unidades de los clientes, desde que Gerencia las aprueba. Abiertas y Terminadas.',
      '**Requerimientos**: solo los de tu área, y cómo va cada insumo.',
      '**Reporte diario**: los que subiste.',
      '**Gasto operativo**: lo que salió del almacén para tu área en el mes.',
    ],
    registras: [
      'El **requerimiento** de materiales de cada OT, con el N.º de la OT como código.',
      'El **reporte diario** del trabajo: tarea, avance, personal, horas y fotos.',
      'El **RQ para tu área** (gasto operativo): herramientas e insumos con que trabaja Mantenimiento.',
    ],
    noTeToca: [
      'Validar tu RQ: Requerimientos, antes de que llegue a Almacén.',
      'Los montos de las OT: la pantalla de OT no muestra precios ni costos.',
      'Crear la OT ni darla por terminada: Administración.',
      'Registrar el ingreso del vehículo: Requerimientos. Validar el reporte diario: Gerencia y RR. HH.',
    ],
  },
  nuevo: [
    'Tu RQ nace como **pedido** y pasa primero por **Requerimientos**, que lo valida, lo corrige o lo rechaza con su motivo. Validado, llega a Almacén.',
    'Mientras Requerimientos no lo valida, lo puedes corregir; validado, solo puedes bajar la cantidad.',
  ],
  tareas: [
    {
      titulo: 'Ver tus OT de mantenimiento',
      cuando: 'Al empezar el día.',
      pasos: [
        'Entra a **OT de mantenimiento**. En Abiertas están las que tienen trabajo pendiente.',
        'Cada tarjeta dice qué hay que hacer y cómo va: espera el vehículo, en la planta, pausada o urgente. La fecha de entrega sale en rojo cuando ya pasó.',
        'Busca por N.º de OT, placa o cliente. Las que Administración dio por terminadas pasan a Terminadas.',
      ],
      captura: { ruta: '/mantenimiento', pie: 'Las OT de mantenimiento abiertas.' },
    },
    {
      titulo: 'Pedir los materiales de una OT',
      cuando: 'Cuando el trabajo necesita repuestos o insumos. El mantenimiento se pide por el N.º de su OT.',
      pasos: [
        'En la tarjeta de la OT toca [[Nuevo RQ]]. La ventana ya trae el área y el N.º de la OT.',
        'Escribe la justificación y, si hay fecha, para cuándo se necesita.',
        'Agrega cada insumo del catálogo de Almacén, con su cantidad, y envíalo. El número lo pone el sistema.',
        'Le llega primero a **Requerimientos**, que lo valida; después Almacén separa lo que tiene y Logística compra lo que falta. Cuando el insumo llega, te avisa la campana.',
      ],
      captura: {
        ruta: '/mantenimiento',
        antes: async (p) => {
          await p.getByRole('button', { name: /Nuevo RQ/ }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana del RQ desde la tarjeta de la OT.',
      },
    },
    {
      titulo: 'Reportar el día',
      cuando: 'Al terminar la jornada, por cada OT en la que se trabajó.',
      pasos: [
        'En la tarjeta de la OT toca [[Reportar el día]]. El reporte ya trae el N.º de la OT.',
        'Escribe el asunto, lo que se hizo, la tarea y en cuánto va (%).',
        'En «Personal del trabajo» elige a cada persona y sus horas. Quien marcó Portería sin ficha sale dicho por confirmar; si alguien no está en ninguna lista, toca «No está en la lista» y escribe sus nombres, sus apellidos y sus horas: RR. HH. lo confirma después.',
        'Pon las fotos del trabajo y súbelo. Lo validan Gerencia y RR. HH., como a las demás áreas.',
      ],
    },
    {
      titulo: 'Pedir herramientas para el área (gasto operativo)',
      cuando: 'Cuando lo que falta no es para una unidad sino para trabajar: una amoladora, discos, guantes.',
      pasos: [
        'Entra a **Requerimientos** y toca [[Nuevo requerimiento]].',
        'En «Es para» elige Mantenimiento (gasto operativo). No pide código ni OT.',
        'Escribe la justificación, agrega cada insumo y envíalo. Pasa por Requerimientos y Almacén lo entrega a PLANTA como gasto del área.',
        'Lo que salió para tu área lo ves en **Gasto operativo**, mes por mes.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Lo que conviene saber',
      alFinal: true,
      tabla: [
        ['Si pasa esto', 'Qué significa'],
        ['La OT no aparece', 'Gerencia todavía no la aprueba, o no es de mantenimiento.'],
        ['Dice «Espera el vehículo»', 'Requerimientos todavía no registra su ingreso a la planta. Puedes pedir el material antes de que llegue.'],
        ['La OT está «Pausada»', 'Administración la pausó. Mientras tanto no pide reporte diario.'],
        ['Tu RQ dice «En Requerimientos»', 'Espera que Requerimientos lo valide. Si lo rechaza, queda anulado con su motivo.'],
        ['Tu gente no aparece en el reporte', 'Solo salen las personas que RR. HH. registró con área Mantenimiento y planilla de taller. Pídele que la registre.'],
      ],
    },
  ],
}

export default puesto
