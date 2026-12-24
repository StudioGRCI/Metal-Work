// Tramitador (TRAMITADOR). Desde el 28/11 ve la ficha técnica de la unidad en el trámite (PR 334 y 335). Desde el
// 23/12 pone el diseño de cada código interno: el PDF del plano o una imagen (PR 420). Lleva la hoja y los documentos
// de cada unidad y saca el reporte PRODUCE (PR 385), ve lo que se vendió sin precios (PR 396) y marca «Enterado»
// cuando una unidad cambia de cliente o de accesorios (PR 401, 403 y 406). Los archivos se abren en el visor (PR 427).
// Administración sabe, al corregir un código, si basta con quitar su diseño (PR 442).
const puesto = {
  // Van en la ficha de un trámite, y el armador recorre solo las pantallas del menú.
  // Los del diseño salen dentro de su ventana, con un código que ya lo tiene.
  botonesSinVer: ['Renovar ahora', 'Actualizar', 'Guardar el diseño', 'Cambiar el diseño', 'Quitar el diseño', 'Abrir el PDF completo'],
  archivo: 'Manual-del-Tramitador',
  cuenta: 'tramitador',
  titulo: 'Tramitador',
  subtitulo: 'Los trámites de las unidades y de la empresa, sus documentos y el diseño de cada código interno',
  ficha: [
    ['Cuenta', 'tramitador@\nmetalworkperusac.com'],
    ['Área', 'Administración'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'El Tramitador guarda cada trámite con su número, su entidad, su expediente y su fecha límite, sube sus archivos y lo cierra con el documento final. El sistema le avisa lo que vence y abre solo la tarjeta y las placas de cada unidad terminada, y también las renovaciones. También llena la hoja de datos de cada unidad con sus documentos, saca de ahí el reporte trimestral de PRODUCE y pone el diseño de cada código interno, para que todos reconozcan la unidad sin leer el código.',
  columnas: {
    ves: [
      '**Trámites**, en ocho vistas: En curso, Por vencer, Vencidos, Por renovar, Observados, Concluidos, Por anular y Anulados.',
      'De cada uno: su número TR, de quién es, la entidad, el expediente, la fecha límite y cuántos días le quedan.',
      'La **ficha técnica** de la unidad (medidas generales y vistas) y lo que se vendió (carrocería, ficha y accesorios, sin precio), en el trámite de una unidad.',
      '**Documentación de unidades**: la hoja de datos de cada unidad y sus documentos, y qué le falta.',
      '**Reporte PRODUCE**: lo que se fabricó y se modificó en cada trimestre.',
      '**Diseños por código**: cada código interno con su placa, su cliente y su diseño, y cuáles faltan.',
    ],
    registras: [
      'Cada **trámite**: de una unidad (tarjeta, placas, certificados) o de la empresa (licencias, SOAT, permisos).',
      'Su avance, los **archivos** (cargo, recibo, otro documento) y cada **gestión** con su fecha.',
      'El **cierre** con el documento final y, si se renueva, hasta cuándo vale.',
      'La **hoja de cada unidad** y sus documentos: DUA, factura del chasis, DNI y poder, certificados y tarjeta de propiedad.',
      'Los tipos de trámite y sus días de aviso.',
      'El **diseño** de cada código interno: ponerlo, cambiarlo o quitarlo.',
    ],
    noTeToca: [
      'Anular un trámite: lo pides tú y lo aprueba o no Gerencia.',
      'Borrar: ni un trámite, ni un archivo, ni una gestión. El archivo equivocado se retira con su motivo.',
      'Abrir la tarjeta y las placas de una OT de fabricación: las abre el sistema solo.',
      'La factura de Metal Work de una unidad: la sube Contabilidad.',
    ],
  },
  nuevo: [
    'En **Diseños por código** pones el diseño de cada código interno: el PDF del plano o una imagen (el dibujo o el render). Se ve en la lista y en la ficha del código.',
    'Un **documento que ya venció** también se renueva: se registra, se presenta y se cierra igual, con el día en que venció como fecha límite. Los que falta renovar salen en la vista **Por renovar**.',
    '**Documentación de unidades**: ahí va la hoja de cada unidad (los datos para la placa, la plaqueta, la tarjeta y los certificados) con todos sus documentos. De esa hoja sale solo el **Reporte PRODUCE** del trimestre, en Excel o PDF.',
    'Al final del trámite de una unidad está **Lo que se vendió para esta unidad**: la cotización que Gerencia aprobó, con la carrocería, la ficha, los accesorios y la entrega comprometida. Sin precio ni forma de pago.',
    '**Si una unidad cambia de cliente o de accesorios**, te llega el aviso y su trámite muestra una franja con el cambio. El trámite que ya estaba abierto se queda a nombre del primer cliente.',
    'Los archivos del trámite, los documentos de cada unidad y la **ficha técnica** se abren ahí mismo, encima de la pantalla: acercas, giras y, al cerrar, sigues donde estabas. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña, para imprimirlo.',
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
        'La tarjeta de una OT de fabricación, y las placas si la unidad no tiene, las abre el sistema cuando la OT termina, «Por iniciar» y con su fecha límite.',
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
        'Abre el trámite, toca [[Renovar ahora]] y confirma con «Abrir la renovación». Se abre otro, «Por iniciar», enlazado a este, con el día en que venció como fecha límite.',
        'Cuando lo presentes, toca [[Actualizar]], ponlo En trámite y anota la fecha. Sale en Vencidos, y Gerencia lo ve, hasta que lo cierres.',
        'Ciérralo con el documento nuevo y pon hasta cuándo vale.',
        'Si ya lo habías renovado con un trámite aparte, no abras otro: el viejo sigue en Por renovar, porque el sistema no sabe que es el mismo.',
      ],
    },
    {
      titulo: 'Llenar la hoja y los documentos de una unidad',
      cuando: 'Cuando hay que hacer la placa, la plaqueta, la tarjeta o un certificado de una unidad.',
      pasos: [
        'Entra a **Documentación de unidades** y toca [[Registrar la hoja de una unidad]]. Elige la unidad y toca [[Abrir su ficha]].',
        'Toca «Registrar la hoja» y llena sus datos: la actividad (fabricación, montaje o modificación), el cliente, el producto, las medidas, los pesos y el VIN. Después se cambia con «Corregir la hoja».',
        'Con «Subir documento» pones cada archivo, en PDF o foto: DUA, factura del chasis, DNI y vigencia de poder, certificados y tarjeta de propiedad.',
        'Si subiste uno equivocado, toca «Retirar» y escribe el motivo: no se borra.',
        'Los filtros «Faltan documentos», «Sin VIN» y «Sin hoja» te dicen qué unidades están incompletas. Video: «Cómo llenar la hoja de documentación de una unidad».',
      ],
      captura: {
        ruta: '/tramites/documentacion',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar la hoja de una unidad' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana para elegir la unidad.',
      },
    },
    {
      titulo: 'Sacar el reporte PRODUCE',
      cuando: 'Cada trimestre, cuando la empresa lo presenta a PRODUCE.',
      pasos: [
        'Entra a **Reporte PRODUCE** y elige el año y el trimestre.',
        'Salen las unidades en dos tablas: «I. Fabricación» y «II. Vehículos modificados», que lleva los montajes y las modificaciones. Todas van marcadas: quita la que no corresponde.',
        'Toca [[Descargar en Excel]] o [[Descargar en PDF]].',
        'Si falta una unidad, revisa su hoja en Documentación de unidades: su fecha de fabricación o de montaje decide el trimestre.',
      ],
    },
    {
      titulo: 'Poner el diseño de un código',
      cuando: 'Cuando llega una unidad nueva, o cuando Diseño cambia el plano.',
      pasos: [
        'Entra a **Diseños por código**. Con el filtro «Sin diseño» ves los que faltan; también puedes buscar por código, placa, vehículo o cliente.',
        'Toca el cuadro del código y elige un solo archivo: el PDF del plano general (hasta 20 MB) o una imagen JPG, PNG, WEBP o HEIC. Del PDF se ve la primera hoja y se guarda completo; la imagen se achica sola.',
        'Míralo antes de guardarlo y toca [[Guardar el diseño]]. Queda en el código, y cada puesto lo ve donde lo busca. El PDF entero se abre con [[Abrir el PDF completo]]; la supervisión de un área ve solo la primera hoja.',
        'Si cambió el plano, abre el diseño y toca [[Cambiar el diseño]]. Si te equivocaste de código, [[Quitar el diseño]]. El anterior no se borra: queda como registro.',
        'También se pone desde la documentación de la unidad, al lado del título.',
        'Un código que ya tiene su diseño no se puede corregir. Si Administración necesita corregirlo y te lo pide, quita el diseño: a ella el sistema le dice cuándo basta con eso. Cuando la unidad tenga el código nuevo, pon el diseño ahí.',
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
        'Cada mañana laborable el sistema te avisa lo que está por vencer, lo que venció (también a Gerencia) y la renovación que abrió. Cada aviso abre su trámite. El de un plazo se quita solo cuando concluyes el trámite o cambias su fecha límite; el de una renovación, cuando la presentas. No esperes un aviso por lo que está en **Por renovar**: míralo en la lista.',
        'En un trámite concluido que se renueva, «Renovar ahora» abre otro del mismo tipo, enlazado al anterior.',
        'Para anular uno, pide la anulación con su motivo: espera el visto de Gerencia y mientras tanto no se puede tocar.',
      ],
    },
    {
      titulo: 'Marcar «Enterado» de un cambio en una unidad',
      cuando: 'Cuando te llega el aviso de que una unidad cambió de cliente o de accesorios.',
      pasos: [
        'Abre el aviso, o tócalo en «Te toca»: dice qué cambió. El trámite de la unidad también lo muestra, en una franja arriba.',
        'Si cambió el cliente, el trámite abierto sigue a nombre del primero: revisa si hay que hacer otro para el nuevo.',
        'Si cambiaron los accesorios, revisa si toca tus papeles.',
        'Toca «Enterado (Trámites)».',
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
