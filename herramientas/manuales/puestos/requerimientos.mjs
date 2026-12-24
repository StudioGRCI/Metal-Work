// Requerimientos (REQUERIMIENTOS). Valida los pedidos de las áreas (PR 320), autoriza lo que se
// pasa del metrado (PR 337) y completa el RQ corto del colaborador de Diseño (PR 357). Áreas conectadas,
// entrega 4 (PR 399): el pedido que no valida en 2 días hábiles, Almacén lo revisa igual (regla 15). Entrega 5
// (PR 407): el vehículo que llega a fabricación sin OT entra «por enlazar» (regla 14). Al 23/12/2026: el vehículo sale
// cuando la unidad de verdad acabó (PR 435), el cambio de cliente y de accesorios (PR 401 y 406) y las fotos en el visor (PR 427).
// Después: Logística compra en la unidad del RQ (PR 447) y el pedido a Tesorería que ya había quedado (PR 448).
const abrirPrimerPedido = async (p) => {
  await p.getByRole('button', { name: /^Validar el pedido/ }).first().click()
  await p.waitForTimeout(1000)
}

const puesto = {
  archivo: 'Manual-de-Requerimientos',
  // En el banco no hay hoy insumos por autorizar: «No autorizar» sale con el primero (visto.tsx). Tampoco préstamos por
  // reponer, ni un vehículo con la unidad terminada («Cerrar salida», «Adjuntar escaneo», «Pedir revisión a Tesorería»),
  // ni un cambio de cliente o de accesorios («Enterado»).
  botonesSinVer: ['Autorizar', 'No autorizar', 'Registrar RQ', 'Enlazar RQ', 'Cerrar salida', 'Adjuntar escaneo', 'Pedir revisión a Tesorería', 'Enterado (Requerimientos)'],
  cuenta: 'requerimientos',
  titulo: 'Requerimientos',
  subtitulo: 'Los pedidos de las áreas, lo que se pasa del metrado y el ingreso y la salida de vehículos',
  ficha: [
    ['Cuenta', 'requerimientos@\nmetalworkperusac.com'],
    ['Área', 'Requerimientos'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Todo pedido de material de un área pasa primero por Requerimientos: lo valida, lo corrige o lo rechaza, y solo validado llega a Almacén y a Logística. Requerimientos responde por la cantidad que se pide: autoriza lo que se pasa del metrado de Diseño. También registra sus propios requerimientos y lleva el ingreso y la salida de cada vehículo de la planta.',
  columnas: {
    ves: [
      '**Requerimientos**: los de todas las áreas, con «Por validar» arriba.',
      '**Insumos por autorizar**: lo que se pasa del metrado, con el sustento de quien lo pidió.',
      '**Préstamos entre códigos**: el material que Almacén prestó de un código a otro y espera su RQ de reposición.',
      '**Vehículos** en la planta, cuántos días llevan y qué les falta para salir.',
      '**Consultas**: el stock del almacén, y en cada código lo que se gastó y su cotización aprobada, sin precio de venta.',
    ],
    registras: [
      'La **validación** de cada pedido: validar, corregir o rechazar con su motivo.',
      'El área, para qué es y la justificación del RQ corto del **colaborador de Diseño**.',
      'El **visto** de lo que se pasa del metrado: autorizar o no autorizar.',
      'Tus propios **requerimientos** y el **ingreso y la salida** de cada vehículo, con fotos.',
    ],
    noTeToca: [
      'Revisar el stock y entregar: Almacén.',
      'Comprar: Logística.',
      'Escribir el sustento del pedido de otra área: lo escribe quien lo pidió.',
      'Cargar o ampliar el metrado: Diseño e Ingeniería.',
    ],
  },
  nuevo: [
    'Si **no validas un pedido en 2 días hábiles**, Almacén lo revisa sin esperar, con un motivo corto. El RQ sale «Sin validar» y te queda en «Te toca» con ese motivo; al validarlo se cierra el pendiente, y lo que corrijas al validar le llega a quien lo pidió.',
    '**El vehículo sale cuando la unidad de verdad acabó**: con el 100 % del avance y las etapas de las áreas cerradas. Si dice «faltan etapas por cerrar», un área todavía no cerró la suya. Si el código no tiene ninguna etapa, sale con el 100 % de lo reportado, o cuando Administración da por terminada su OT.',
    '**El chasis que llega a fabricación sin OT entra igual**: al registrar su ingreso eliges «Todavía no tiene código ni OT». Queda «OT por enlazar» y Administración lo enlaza con su OT cuando la tiene.',
    'En **Vehículos** buscas por cliente, RUC o DNI, placa, chasis, código o tipo, y filtras por fecha y motivo. El reporte de un periodo se baja en Excel o PDF.',
    '**Si una unidad cambia de cliente o de accesorios**, te llega el aviso y sale una franja al abrir su código en **Gasto por código**. Revisa si hay un requerimiento por ajustar y toca [[Enterado (Requerimientos)]]. El código no cambia: sus requerimientos siguen donde están.',
    'En **Gasto por código**, la pestaña **Cotización aprobada** dice qué se vendió: la carrocería, la ficha, los accesorios con su cantidad y la entrega comprometida. Sin precio de venta. Míralo antes de validar un pedido.',
    'También ahí, lo que se devolvió al proveedor y no se repone ya no cuenta como comprado, y lo de una garantía o un mantenimiento va en su propia OT.',
    'Un insumo que Almacén recibió incompleto dice «Observado en almacén» **solo mientras falte llegar algo**. Cuando llega el resto, el RQ sigue su camino solo.',
    '**Lo que ya no va a llegar de una compra** lo dice Logística, con su motivo: a quien lo pidió le llega el aviso, y el insumo vuelve a «por comprar» en ese mismo requerimiento. Si el requerimiento ya se había entregado y todavía hace falta, se pide en otro.',
    'El **material con la unidad por confirmar** se pide igual: déjalo en la unidad que sale, si no sabes que se cuenta en otra. Si Logística lo compra sin la revisión de Almacén, la orden sale en la unidad que pusiste. Si Almacén te dice que un insumo se pidió en una unidad equivocada, anula ese RQ y regístralo en la correcta.',
    '**Si la OT de un vehículo que está en la planta termina o se anula**, te llega el aviso de que ya puede salir, o de que pidas antes la revisión de Tesorería.',
    'Si al **pedir la revisión a Tesorería** se cortó la señal y lo mandas otra vez con otro texto, la pantalla dice que el primero ya había quedado. Toca «Ver cómo quedó»: Tesorería tiene el primer texto, no el nuevo.',
    'En **Vehículos**, las fotos y «Ver escaneo firmado» se abren ahí mismo, encima de la pantalla: pasas de una foto a otra y, al cerrar, sigues en la ficha del vehículo. «Descargar» lo guarda en tu equipo.',
  ],
  tareas: [
    {
      titulo: 'Validar el pedido de un área',
      cuando: 'Cada vez que «Te toca» dice que un pedido espera que lo valides.',
      pasos: [
        'En **Requerimientos**, toca el aviso de arriba o la cifra «Por validar»: ves solo esos pedidos.',
        'Revisa el código, los insumos y las cantidades. Si algo está mal, toca [[Corregir]] antes; si no procede, [[Rechazar]] con su motivo (queda anulado como evidencia).',
        'Toca [[Validar]]. Si lo pidió el colaborador de Diseño, pon el área que lo necesita y la justificación.',
        'Toca [[Validar y pasar a Almacén]]. A quien lo pidió le llega que lo validaste; si se pasa del metrado, Almacén lo revisa cuando tenga su sustento y tu visto.',
        'Si el pedido dice «Sin validar», Almacén ya lo revisó porque pasaron 2 días hábiles: la ventana cita su motivo. Valídalo igual y el pendiente se cierra.',
      ],
      captura: { ruta: '/requerimientos', antes: abrirPrimerPedido, pie: 'La ventana para validar un pedido y pasarlo a Almacén.' },
    },
    {
      titulo: 'Autorizar lo que se pasa del metrado',
      cuando: 'Cuando un insumo pide más de lo que Diseño metró para su código.',
      pasos: [
        'Entra a **Insumos por autorizar**. Cada insumo dice cuánto metró Diseño, cuánto ya se pidió y el sustento de quien lo pidió.',
        'Marca los insumos y toca [[Autorizar]], o [[No autorizar]] con su motivo.',
        'Mientras no lo autorices, Almacén no revisa ese RQ ni Logística lo compra. Si el metrado estaba incompleto, pídele a Diseño que lo amplíe.',
      ],
    },
    {
      titulo: 'Registrar un requerimiento',
      cuando: 'Cuando el pedido lo haces tú.',
      pasos: [
        'En **Requerimientos**, toca [[Nuevo requerimiento]].',
        'Elige el área que lo necesita y para qué es: una unidad (se carga a su código o su OT) o el área.',
        'Elige el código interno, para cuándo se necesita, y escribe la justificación.',
        'Agrega cada insumo con su cantidad y envíalo. Va directo a Almacén, que lo revisa insumo por insumo.',
      ],
      captura: {
        ruta: '/requerimientos',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Nuevo requerimiento' }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Nuevo requerimiento».',
      },
    },
    {
      titulo: 'Registrar el ingreso de un vehículo',
      cuando: 'Cada vez que un vehículo entra a la planta.',
      pasos: [
        'En **Vehículos**, toca [[Registrar ingreso]].',
        'Elige el motivo: fabricación o retorno de arenado (con su código interno), o mantenimiento o garantía (con el N.º de su OT). Pon la fecha y hora y las fotos de cómo entró.',
        'Si un chasis de fabricación todavía no tiene su código ni su OT, elige «Todavía no tiene código ni OT» y escribe la placa o el N.º de chasis, el vehículo y la empresa. Entra «OT por enlazar» y Administración recibe el aviso.',
        'Abre el vehículo y llena su «Ficha de ingreso y salida»: el conductor, los puntos de inspección y lo que trae. Al terminar, toca [[Cerrar ingreso]].',
      ],
      captura: {
        ruta: '/vehiculos',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar ingreso' }).first().click()
          await p.locator('[role="dialog"]').getByRole('combobox', { name: /Motivo/ }).first().selectOption({ label: 'Fabricación' })
          await p.waitForTimeout(900)
        },
        pie: 'La ventana «Ingreso de vehículo», con el motivo Fabricación.',
      },
    },
    {
      titulo: 'Registrar la salida de un vehículo',
      cuando: 'Cuando la unidad está terminada y el cliente la va a recoger.',
      pasos: [
        'En **Vehículos**, mira qué le falta para salir. En fabricación, el 100 % del avance y las etapas cerradas; en mantenimiento o garantía, que Administración dé por terminada su OT.',
        'Abre el vehículo, completa lo de «Al salir» en su ficha y toca [[Cerrar salida]].',
        'Toca [[Descargar ficha PDF]], hazla firmar y súbela con [[Adjuntar escaneo]].',
        'En «Revisión de Tesorería para la salida», escribe qué tiene que revisar y toca [[Pedir revisión a Tesorería]]. Su respuesta te llega como aviso.',
        'Cuando dice «Puede salir», toca [[Marcar salida]], pon las fotos de cómo sale y toca **Registrar salida**. Queda en el Historial.',
        'Si la unidad va al arenado de afuera, toca [[Sale al arenado]]: sale a medio trabajo, con fotos, sin esperar a Tesorería. Al volver, registra su ingreso con el motivo «Retorno de arenado»; el de mantenimiento o garantía vuelve con su mismo motivo y su OT.',
      ],
      captura: {
        ruta: '/vehiculos',
        antes: async (p) => {
          await p.locator('main').getByRole('link', { name: 'F3P-772' }).first().click()
          await p.waitForURL(/vehiculos\/.+/)
          await p.waitForTimeout(900)
          await p.getByText('Ficha de ingreso y salida', { exact: true }).first().evaluate((e) => {
            e.style.scrollMarginTop = '90px' // la barra de arriba es fija y lo tapaba
            e.scrollIntoView({ block: 'start' })
          })
          await p.waitForTimeout(500)
        },
        pie: 'Un vehículo abierto: su ficha de ingreso y salida, que se llena, se descarga y se firma.',
      },
    },
    {
      titulo: 'Reponer un préstamo entre códigos',
      cuando: 'Cuando Almacén presta material de un código a otro: te llega el aviso y sale en «Te toca».',
      pasos: [
        'En **Préstamos entre códigos**, busca el préstamo que espera su reposición.',
        'Toca [[Registrar RQ]]: sale el RQ del dueño, con el mismo material y la misma cantidad. Si ya registraste uno después del préstamo y pide solo eso, toca [[Enlazar RQ]].',
        'Cuando ese RQ queda listo en almacén, el préstamo queda repuesto.',
      ],
    },
  ],
  pantallas: {
    '/requerimientos': { nota: 'El colaborador de Diseño pide solo los insumos y su cantidad, y no corrige ni anula sus RQ: si algo salió mal, te lo pide a ti.' },
    '/requerimientos/metrado': { nota: 'Si un RQ se frena esperando tu visto, Almacén y Logística no reciben avisos de él hasta que lo autorices. El aviso «Por autorizar» se quita solo cuando ya decidiste, o cuando Diseño amplía el metrado y el pedido ya entra.' },
    '/almacen/stock': { nota: 'El dueño de lo prestado ve «Le deben N: prestado a …».' },
  },
}

export default puesto
