// Tramitador (TRAMITADOR). Desde el 28/11 ve la ficha técnica de la unidad en el trámite (PR 334 y 335) y
// desde el 23/12 pone el diseño de cada código interno: el PDF del plano o una imagen.
const puesto = {
  // Van en la ficha de un trámite, y el armador recorre solo las pantallas del menú.
  // Los del diseño salen dentro de su ventana, con un código que ya lo tiene.
  botonesSinVer: ['Renovar ahora', 'Actualizar', 'Guardar el diseño', 'Cambiar el diseño', 'Quitar el diseño', 'Abrir el PDF completo'],
  archivo: 'Manual-del-Tramitador',
  cuenta: 'tramitador',
  titulo: 'Tramitador',
  subtitulo: 'Los trámites de las unidades y de la empresa, y el diseño de cada código interno',
  version: '23 de diciembre de 2026',
  ficha: [
    ['Cuenta', 'tramitador@\nmetalworkperusac.com'],
    ['Área', 'Administración'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'El Tramitador guarda cada trámite con su número, su entidad, su expediente y su fecha límite, sube sus archivos y lo cierra con el documento final. El sistema le avisa lo que vence, abre solo la tarjeta y las placas de cada unidad terminada y propone las renovaciones. También pone el diseño de cada código interno, para que todos reconozcan la unidad sin leer el código.',
  columnas: {
    ves: [
      '**Trámites**, en ocho vistas: En curso, Por vencer, Vencidos, Por renovar, Observados, Concluidos, Por anular y Anulados.',
      'De cada uno: su número TR, de quién es, la entidad, el expediente, la fecha límite y cuántos días le quedan.',
      'La **ficha técnica** de la unidad (medidas generales y vistas), en el trámite de una unidad.',
      '**Diseños por código**: cada código interno con su placa, su cliente y su diseño, y cuáles faltan.',
    ],
    registras: [
      'Cada **trámite**: de una unidad (tarjeta, placas, certificados) o de la empresa (licencias, SOAT, permisos).',
      'Su avance, los **archivos** (cargo, recibo, otro documento) y cada **gestión** con su fecha.',
      'El **cierre** con el documento final y, si se renueva, hasta cuándo vale.',
      'Los tipos de trámite y sus días de aviso.',
      'El **diseño** de cada código interno: ponerlo, cambiarlo o quitarlo.',
    ],
    noTeToca: [
      'Anular un trámite: lo pides tú y lo aprueba o no Gerencia.',
      'Borrar: ni un trámite, ni un archivo, ni una gestión. El archivo equivocado se retira con su motivo.',
      'Abrir la tarjeta y las placas de una OT de fabricación: las abre el sistema solo.',
    ],
  },
  nuevo: [
    'En **Diseños por código** pones el diseño de cada código interno: el PDF del plano o una imagen (el dibujo o el render). Se ve en la lista y en la ficha del código.',
    'Un **documento que ya venció** también se renueva: se registra, se presenta y se cierra igual, con el día en que venció como fecha límite. Los que falta renovar salen en la vista **Por renovar**.',
    'En el trámite de una unidad ves su **ficha técnica**, en dos partes (medidas generales y vistas), cuando Diseño ya la adjuntó en la OT.',
  ],
  tareas: [
    {
      titulo: 'Registrar un trámite',
      cuando: 'Cada vez que empieza un trámite que el sistema no abrió solo.',
      pasos: [
        'Entra a **Trámites** y toca [[Registrar trámite]].',
        'Elige el tipo. Si es de una unidad, elige la unidad y su OT: el cliente sale solo.',
        'Escribe qué se tramita, revisa la entidad y anota el N.º de expediente, si ya lo tienes.',
        'Si ya se presentó, pon la fecha: queda En trámite; si no, Por iniciar. Pon la fecha límite y regístralo: sale con su número TR.',
        'Si renuevas un documento que el sistema no tiene, la fecha límite es el día en que vence. Si ya venció, pon el día en que venció: la ventana te avisa que sale en Vencidos hasta que lo cierres.',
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
      titulo: 'Renovar un documento que ya venció',
      cuando: 'Cuando venció un documento que se renueva (el SOAT, el ITSE, la revisión técnica, un permiso del MTC) y todavía no tiene su renovación.',
      pasos: [
        'Búscalo en **Trámites**, vista **Por renovar**. Si no está ahí, regístralo con el día en que venció como fecha límite.',
        'Abre el trámite y toca [[Renovar ahora]]. Se abre otro, enlazado a este, con el día en que venció como fecha límite.',
        'Cuando lo presentes, toca [[Actualizar]], ponlo En trámite y anota la fecha. Sale en Vencidos, y Gerencia lo ve, hasta que lo cierres.',
        'Ciérralo con el documento nuevo y pon hasta cuándo vale.',
        'Si ya lo habías renovado con un trámite aparte, no abras otro: el viejo sigue en Por renovar, porque el sistema no sabe que es el mismo.',
      ],
    },
    {
      titulo: 'Poner el diseño de un código',
      cuando: 'Cuando llega una unidad nueva, o cuando Diseño cambia el plano.',
      pasos: [
        'Entra a **Diseños por código**. Con el filtro «Sin diseño» ves los que faltan; también puedes buscar por código, placa, vehículo o cliente.',
        'Toca el cuadro del código y elige un solo archivo: el PDF del plano general (hasta 20 MB) o una imagen JPG, PNG o WebP. Del PDF se ve la primera hoja y se guarda completo; la imagen se achica sola.',
        'Míralo antes de guardarlo y toca [[Guardar el diseño]]. Queda en el código, y cada puesto lo ve donde lo busca. El PDF entero se abre con [[Abrir el PDF completo]]; la supervisión de un área ve solo la primera hoja.',
        'Si cambió el plano, abre el diseño y toca [[Cambiar el diseño]]. Si te equivocaste de código, [[Quitar el diseño]]. El anterior no se borra: queda como registro.',
        'También se pone desde la documentación de la unidad, al lado del título.',
        'Si a la unidad le corrigieron el código, el diseño se queda en el de antes: quítalo de ahí y ponlo en el nuevo.',
      ],
      captura: {
        ruta: '/tramites/disenos',
        antes: async (p) => {
          await p.locator('[data-imagen-codigo="sin"]').first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana para poner el diseño de un código.',
      },
    },
    {
      titulo: 'Atender los avisos, renovar y pedir una anulación',
      cuando: 'Todos los días: la campana te avisa sola.',
      pasos: [
        'Cada mañana el sistema te avisa lo que está por vencer, lo que venció (también a Gerencia) y la renovación que abrió. Cada aviso abre su trámite. Lo de la vista **Por renovar** no avisa: se mira en la lista.',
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
