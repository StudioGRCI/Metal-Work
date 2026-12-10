// Tramitador (TRAMITADOR). Desde el 28/11 ve la ficha técnica de la unidad en el trámite (PR 334 y 335).
const puesto = {
  archivo: 'Manual-del-Tramitador',
  cuenta: 'tramitador',
  titulo: 'Tramitador',
  subtitulo: 'Los trámites de las unidades y de la empresa: expediente, cierre, avisos y renovaciones',
  ficha: [
    ['Cuenta', 'tramitador@\nmetalworkperusac.com'],
    ['Área', 'Administración'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'El Tramitador guarda cada trámite con su número, su entidad, su expediente y su fecha límite, sube sus archivos y lo cierra con el documento final. El sistema le avisa lo que vence, abre solo la tarjeta y las placas de cada unidad terminada y propone las renovaciones.',
  columnas: {
    ves: [
      '**Trámites**, en siete vistas: En curso, Por vencer, Vencidos, Observados, Concluidos, Por anular y Anulados.',
      'De cada uno: su número TR, de quién es, la entidad, el expediente, la fecha límite y cuántos días le quedan.',
      'La **ficha técnica** de la unidad (medidas generales y vistas), en el trámite de una unidad.',
    ],
    registras: [
      'Cada **trámite**: de una unidad (tarjeta, placas, certificados) o de la empresa (licencias, SOAT, permisos).',
      'Su avance, los **archivos** (cargo, recibo, otro documento) y cada **gestión** con su fecha.',
      'El **cierre** con el documento final y, si se renueva, hasta cuándo vale.',
      'Los tipos de trámite y sus días de aviso.',
    ],
    noTeToca: [
      'Anular un trámite: lo pides tú y lo aprueba o no Gerencia.',
      'Borrar: ni un trámite, ni un archivo, ni una gestión. El archivo equivocado se retira con su motivo.',
      'Abrir la tarjeta y las placas de una OT de fabricación: las abre el sistema solo.',
    ],
  },
  nuevo: ['En el trámite de una unidad ves su **ficha técnica**, en dos partes (medidas generales y vistas), cuando Diseño ya la adjuntó en la OT.'],
  tareas: [
    {
      titulo: 'Registrar un trámite',
      cuando: 'Cada vez que empieza un trámite que el sistema no abrió solo.',
      pasos: [
        'Entra a **Trámites** y toca [[Registrar trámite]].',
        'Elige el tipo. Si es de una unidad, elige la unidad y su OT: el cliente sale solo.',
        'Escribe qué se tramita, revisa la entidad y anota el N.º de expediente, si ya lo tienes.',
        'Si ya se presentó, pon la fecha: queda En trámite; si no, Por iniciar. Pon la fecha límite y regístralo: sale con su número TR.',
        'La tarjeta y las placas de una OT de fabricación las abre el sistema cuando la unidad llega al 100 %, «Por iniciar» y con su fecha límite.',
      ],
      captura: {
        ruta: '/tramites',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar trámite' }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Registrar un trámite».',
      },
    },
    {
      titulo: 'Llevar el expediente: archivos y gestiones',
      cuando: 'Cada vez que presentas algo, te dan un cargo o vas a la entidad.',
      pasos: [
        'Abre el trámite desde la lista. Búscalo por TR, tipo, entidad, expediente, placa, código interno, cliente u OT.',
        'Actualiza la fecha de presentación, el expediente, la fecha límite o el estado. Si la entidad lo observó, márcalo Observado y escribe qué observó.',
        'Sube cada archivo (PDF o foto, hasta 20 MB) y anota cada gestión con su fecha. Lo anotado no se corrige: si algo cambió, se anota otra.',
        'Si subiste un archivo equivocado, retíralo y di por qué. No se borra.',
      ],
    },
    {
      titulo: 'Cerrar con el documento final',
      cuando: 'Cuando la entidad entrega lo que se tramitó.',
      pasos: [
        'En la ficha, cierra con el documento final: su fecha y el archivo. Si el tipo se renueva, hasta cuándo vale.',
        'Queda Concluido y deja de contar su plazo. No pasa por Gerencia.',
        'Si retiras el documento final, el trámite se reabre: sin documento no hay cierre.',
      ],
    },
    {
      titulo: 'Atender los avisos, renovar y pedir una anulación',
      cuando: 'Todos los días: la campana te avisa sola.',
      pasos: [
        'Cada mañana el sistema te avisa: Por vencer, Vencido (también a Gerencia) y Por renovar. Cada aviso abre su trámite.',
        'En un trámite concluido que se renueva, «Renovar ahora» abre otro del mismo tipo, enlazado al anterior.',
        'Para anular uno, pide la anulación con su motivo: espera el visto de Gerencia y mientras tanto no se puede tocar.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va un trámite',
      alFinal: true,
      tabla: [
        ['Dice', 'Qué significa'],
        ['Por iniciar', 'Registrado o abierto por el sistema; todavía no se presenta.'],
        ['En trámite', 'Presentado en la entidad. Cuenta su plazo hasta la fecha límite.'],
        ['Observado', 'La entidad pidió algo. Cuando lo subsanes, vuelve a «En trámite».'],
        ['Concluido', 'Cerrado con su documento final. Si se renueva, avisa antes de que venza.'],
        ['Anulado', 'Gerencia aprobó la anulación. Queda como evidencia, con su motivo.'],
      ],
    },
  ],
}

export default puesto
