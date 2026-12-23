// Requerimientos (REQUERIMIENTOS). Valida los pedidos de las áreas (PR 320), autoriza lo que se
// pasa del metrado (PR 337) y completa el RQ corto del colaborador de Diseño (PR 357). Áreas conectadas,
// entrega 4 (PR 399): el pedido que no valida en 2 días hábiles, Almacén lo revisa igual (regla 15). Entrega 5
// (PR 407): el vehículo que llega a fabricación sin OT entra «por enlazar» (regla 14).
const abrirPrimerPedido = async (p) => {
  await p.getByRole('button', { name: /^Validar el pedido/ }).first().click()
  await p.waitForTimeout(1000)
}

const puesto = {
  archivo: 'Manual-de-Requerimientos',
  // En el banco no hay hoy insumos por autorizar: «No autorizar» sale con el primero (visto.tsx).
  botonesSinVer: ['Autorizar', 'No autorizar'],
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
      '**Vehículos** en la planta, cuántos días llevan y qué les falta para salir.',
      '**Consultas**: el stock del almacén y lo que se gastó en cada código.',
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
    'El RQ de un área nace como **pedido** y te llega a «Por validar». Lo validas, lo corriges o lo rechazas; solo validado pasa a Almacén.',
    'Si **no validas un pedido en 2 días hábiles**, Almacén lo revisa sin esperar, con un motivo corto. El RQ sale «Sin validar» y te queda en «Te toca» con ese motivo; al validarlo se cierra el pendiente, y lo que corrijas al validar le llega a quien lo pidió.',
    'Lo que se pasa del metrado lo **autorizas tú** en «Insumos por autorizar» (antes era Diseño, que ahora solo consulta).',
    'El colaborador de Diseño pide **solo los insumos y su cantidad** desde la OT. Al validarlo, tú pones el área que lo necesita, la justificación y, si quieres, la fecha.',
    'El colaborador ya no corrige ni anula sus RQ: si algo salió mal, te lo pide a ti.',
    'Si un RQ se frena esperando el visto, Almacén y Logística no reciben avisos de él hasta que lo autorices.',
    '**Préstamos entre códigos**: cuando Almacén presta material de un código a otro, te llega el aviso y sale en «Te toca». Registras el **RQ de reposición** del dueño, con el mismo material y la misma cantidad, o enlazas uno ya registrado. Cuando ese RQ queda listo en almacén, el préstamo queda repuesto.',
    'En **Stock en almacén** el dueño de lo prestado ve «Le deben N: prestado a …».',
    '**El chasis que llega a fabricación sin OT entra igual**: al registrar su ingreso eliges «Todavía no tiene código ni OT». Entra a la planta «OT por enlazar» y Administración lo enlaza con su OT cuando la tiene.',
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
        'Elige el motivo: fabricación (con su código interno), mantenimiento o garantía (con el N.º de su OT), o vuelta del arenado. Pon la fecha y hora y las fotos de cómo entró.',
        'Si un chasis de fabricación todavía no tiene su código ni su OT, elige «Todavía no tiene código ni OT» y escribe la placa o el N.º de chasis, la unidad y la empresa. Entra «OT por enlazar» y Administración recibe el aviso.',
        'Al salir, registra su salida con fotos. En planta va primero el que lleva más días, y cada uno dice qué le falta para salir.',
      ],
    },
  ],
}

export default puesto
