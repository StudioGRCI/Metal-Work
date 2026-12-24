// Almacén (ALMACEN). Desde el 28/11: no recibe el RQ que espera el visto (PR 340 y 343), revisa
// el material que Logística dio de alta (PR 328) y filtra su stock por familia y subfamilia (PR 359).
// Áreas conectadas, entrega 3 (PR 398): recibe la compra que llegó aunque Logística no marcara la entrega.
// Entrega 4 (PR 399): revisa el pedido que Requerimientos no validó en 2 días hábiles (regla 15), Logística
// compra el RQ que no revisó a tiempo (regla 17) y le queda confirmar la unidad «por confirmar» (regla 20).
const puesto = {
  archivo: 'Manual-de-Almacen',
  // «Revisar sin validar» sale solo en el pedido que ya esperó dos días hábiles: el banco recién preparado no tiene ninguno.
  botonesSinVer: ['Revisar sin validar'],
  cuenta: 'almacen',
  titulo: 'Almacén',
  subtitulo: 'Atender los requerimientos, el kardex, lo que llega de las compras y el stock',
  ficha: [
    ['Cuenta', 'almacen@\nmetalworkperusac.com'],
    ['Área', 'Almacén'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Almacén revisa cada requerimiento validado insumo por insumo: lo que tiene lo separa y solo lo que falta se compra. Lleva el kardex (ingresos, salidas, devoluciones y conteos), anota lo que llega de cada compra, cuida el stock mínimo y anota quién tiene cada equipo.',
  columnas: {
    ves: [
      '**Por atender**: Atención de requerimiento y Materiales por código.',
      '**Almacén**: Kardex, Control de compras, Reposición de stock, Stock en almacén, Equipos y Observaciones de calidad.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'La **revisión de stock** de cada RQ, «Listo en almacén» y la entrega.',
      'Los **ingresos, salidas, devoluciones y conteos** del kardex.',
      'Lo que llegó de cada OC y OS en **Control de compras**: facturas, guía, si es local o enviado, y la **recepción** de la OC que Logística no marcó.',
      'La **revisión del material nuevo** que dio de alta Logística.',
      'El **stock mínimo** de cada material y quién tiene cada equipo.',
    ],
    noTeToca: [
      'Validar el pedido de un área: Requerimientos, antes de que te llegue.',
      'Autorizar lo que se pasa del metrado: Requerimientos.',
      'Comprar: Logística (o el área, lo de su oficina).',
      'Fijar precios de los consumibles: Logística, en Valorización.',
    ],
  },
  nuevo: [
    '**Recibes la compra que llegó aunque Logística no haya marcado la entrega**: en Control de compras, esa OC ofrece [[Recibir]]. La ventana dice qué falta y de quién, y pide la guía, la cantidad y un motivo corto. El material entra al kardex y Logística recibe el aviso para revisarla.',
    '**Control de compras reemplaza al Excel CONTROL DE FACTURAS**: una orden lleva todas sus facturas, la compra de caja chica se cierra sin comprobante y anotas si el producto es local o enviado por agencia. La descarga sale con las columnas del Excel.',
    'En **«Te toca»** del Dashboard ves lo que hiciste seguir sin esperar a otra área, con tu motivo, hasta que esa área lo revisa. Y lo que otra área espera de ti, con el paso que debes.',
    '**El pedido que Requerimientos no validó en 2 días hábiles lo revisas igual**: en Atención, el pedido de hoy dice desde qué día puedes revisarlo sin esperar, y pasado el plazo ofrece [[Revisar sin validar]]. Anotas lo que tienes y un motivo corto; el RQ queda «Sin validar» y Requerimientos recibe el aviso para validarlo.',
    'Si **no revisas el stock de un RQ en 2 días hábiles**, Logística puede comprarlo sin esperar, y a ti te queda el pendiente. El RQ dice «Sin revisión de stock»: revísalo igual, y lo que tenías queda separado para ese RQ. Gerencia ve qué tenías antes de aprobar.',
    'Logística puede comprar un material con la **unidad por confirmar**. Te queda el pendiente, que se cierra solo cuando lo recibes (confirmas la unidad) o la confirmas en el catálogo.',
    'Al registrar un ingreso general o «Llegó material», si ese material ya tiene una **OC abierta**, la ventana te ofrece unirte a ella; si solo tiene **RQ abiertos**, te los muestra para atenderlos en Atención. No frena el registro.',
    'Solo te llega el RQ que **Requerimientos ya validó**, o el que ya esperó su validación 2 días hábiles. El que espera el visto por pasarse del metrado no te llega, ni sus avisos de «corregido» o «anulado», hasta que lo autoricen.',
    '**Materiales por revisar**, en el Kardex: el material que Logística dio de alta porque no estaba en el catálogo. Lo confirmas, lo corriges o lo unes al que ya estaba.',
    '**Stock en almacén** se filtra por familia (la del catálogo, como CONSUMIBLES E INSUMOS) y, dentro de ella, por subfamilia (PERNERIA, PINTURA, NEUMATICO…). «Sin subfamilia» es lo que todavía falta clasificar.',
    'El precio de un ingreso se escribe **con IGV o sin IGV**, como lo da el proveedor, con hasta diez decimales.',
    '**Inventario por familia**: las familias en tarjetas, por almacén. Ajustas cada material con − y + o escribes la cantidad; al guardar dices qué pasó (Llegó material, Se consumió, Conteo o Corrección) y todo entra junto al kardex, con el saldo de antes, quién y cuándo. «Clasificar» pone la subfamilia de cada material y «Cambios» lista lo ajustado entre dos fechas.',
    'Cada material del inventario lleva su **foto**: «Tomar foto» con la cámara del teléfono o «De la galería». La cambias o la quitas, y nunca se borra. El inventario abre con los que tienen foto; los demás esperan en «Falta la foto» y pasan a la lista apenas se la pones.',
    '**Repetidos**, en el mismo inventario: el mismo producto con dos códigos, uno al lado del otro. «Son el mismo» los une: eliges qué código queda y cuánto hay en total; el otro sale del catálogo y conserva su historial en el kardex. «Son distintos» los deja a los dos.',
    'Cada material dice su **proveedor**: el de su última orden de compra o, si nunca se compró por el sistema, el que Almacén tenía anotado. También se busca por él.',
    'Una familia se **comparte sola en PDF o Excel**, sin precios y tal como la ves filtrada: en el teléfono, «Compartir» la manda por WhatsApp o correo.',
    '**Préstamo entre códigos**: si a un código no le alcanza lo suyo, la salida ofrece «Prestar de otro código», con su motivo. La salida y su costo van al código que lo usa; Requerimientos registra el RQ que lo repone. Si la salida volvió entera, anulas el préstamo con su motivo.',
  ],
  tareas: [
    {
      titulo: 'Atender un requerimiento',
      cuando: 'Cuando llega un RQ validado: te avisa «Te toca».',
      pasos: [
        'En **Atención de requerimiento**, toca [[Revisar stock]] en el RQ.',
        'Por cada insumo, anota cuánto tienes; si es un material nuevo, dile cuál es en el catálogo. Lo que falta pasa a compra.',
        'Cuando está todo, toca [[Listo en almacén]]; si entregas sin completar, [[Entregar con faltante]].',
        'Al entregar, [[Registrar la salida en el kardex]] deja la salida unida al RQ.',
      ],
      captura: {
        ruta: '/requerimientos/atencion',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Revisar stock' }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Revisar stock».',
      },
    },
    {
      titulo: 'Revisar un pedido que Requerimientos no validó',
      cuando: 'Cuando un pedido lleva 2 días hábiles esperando la validación de Requerimientos.',
      pasos: [
        'En **Atención de requerimiento**, el pedido de hoy dice desde qué día puedes revisarlo sin esperar.',
        'Pasado el plazo, la fila ofrece [[Revisar sin validar]]. La ventana dice qué falta y de quién.',
        'Anota cuánto tienes de cada insumo y, junto al botón, en una línea, por qué sigues sin esperar. Toca [[Guardar la revisión]].',
        'El RQ sigue su camino marcado «Sin validar». En tu Dashboard, «Te toca» lo cuenta como algo que hiciste seguir, hasta que Requerimientos lo valida.',
      ],
    },
    {
      titulo: 'Registrar una salida',
      cuando: 'Cada vez que entregas material.',
      pasos: [
        'En **Kardex**, toca [[Registrar salida]].',
        'Elige el requerimiento que atiende, el material y la cantidad; escribe el motivo o vale.',
        'Di a qué unidad va y el vehículo, el nombre de quien recibe, y toma la foto de la salida.',
        'Sin internet, usa [[Sin internet]]; el vale firmado se carga con [[Cargar firmado]].',
      ],
      captura: {
        ruta: '/almacen/kardex',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar salida' }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Salida de almacén».',
      },
    },
    {
      titulo: 'Registrar un ingreso y contar',
      cuando: 'Cuando entra material o haces un conteo.',
      pasos: [
        'En **Kardex**, toca [[Registrar ingreso]]: material, tipo de ingreso, cantidad, guía o documento, moneda y precio (con o sin IGV).',
        'Para un ingreso de compra, [[Validar ingreso]] u [[Observar]]. Para devolver, [[Devolver al proveedor]].',
        'Para contar, [[Conteo físico]]: material, cantidad contada y el motivo o acta. El kardex guarda la diferencia.',
      ],
    },
    {
      titulo: 'Revisar un material nuevo de Logística',
      cuando: 'Cuando «Te toca» dice que hay materiales por revisar.',
      pasos: [
        'En **Kardex**, abre la tarjeta «Materiales por revisar».',
        'Si está bien, confírmalo; si tiene un error, corrígelo; si ya existía con otro nombre, únelo al que ya estaba.',
        'A quien hizo la OC donde está ese material le llega el aviso.',
      ],
    },
    {
      titulo: 'Recibir una compra que Logística no marcó',
      cuando: 'Cuando llega una OC aprobada y Logística todavía no marcó su entrega.',
      pasos: [
        'En **Control de compras**, busca la OC. La fila dice «Por llegar», que el conductor todavía no la trajo, y ofrece [[Recibir]].',
        'Toca Recibir: la ventana dice qué falta y de quién. Tu recepción deja hecha la entrega.',
        'Escribe cuánto llegó, con su guía, y junto al botón, en una línea, por qué sigues sin esperar. Toca Recibir.',
        'El material entra al kardex. En tu Dashboard, «Te toca» lo cuenta como algo que hiciste seguir, hasta que Logística lo da por revisado.',
      ],
    },
    {
      titulo: 'Anotar lo que llegó de una compra',
      cuando: 'Cuando llega una OC u OS.',
      pasos: ['En **Control de compras**, cada OC y OS del día sale sola.', 'Toca [[Anotar]] en la fila: la factura, la guía de remisión y si el producto es **local o enviado** por agencia.', 'Si la orden vino con varias facturas, usa [[Agregar otra factura]].', 'Si es una compra de caja chica y no hay comprobante, marca **Caja chica, sin comprobante**: así ya no queda pendiente.'],
    },
    {
      titulo: 'Buscar el stock por familia y cuidar el mínimo',
      cuando: 'Cuando buscas un material, y una vez por semana para el mínimo.',
      pasos: [
        'En **Stock en almacén**, elige la familia y, dentro de ella, la subfamilia. También puedes escribir lo que buscas: «neumáticos» encuentra NEUMATICO.',
        'En **Reposición de stock**: «Hay» es la existencia del kardex, «libre» lo que no está separado y «En camino» lo que una OC ya pidió. «Sin contar todavía» junta lo que nadie contó: haz su conteo inicial en el Kardex.',
        'Cambia el mínimo de un material con [[Cambiar]]. Lo que baja del mínimo le avisa a Almacén y a Logística.',
      ],
      captura: { ruta: '/almacen/stock', pie: 'Stock en almacén, con las pastillas de familia y subfamilia arriba.' },
    },
  ],
}

export default puesto
