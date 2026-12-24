// Almacén (ALMACEN). Desde el 28/11: no recibe el RQ que espera el visto (PR 340 y 343), revisa
// el material que Logística dio de alta (PR 328) y filtra su stock por familia y subfamilia (PR 359).
// Áreas conectadas, entrega 3 (PR 398): recibe la compra que llegó aunque Logística no marcara la entrega.
// Entrega 4 (PR 399): revisa el pedido que Requerimientos no validó en 2 días hábiles (regla 15), Logística
// compra el RQ que no revisó a tiempo (regla 17) y le queda confirmar la unidad «por confirmar» (regla 20).
// Al 23/12/2026: lo que falta de una compra (PR 423), la unidad por confirmar y lo que devuelve el taller (PR 431),
// las fotos y los repetidos del inventario (PR 412), el cambio de cliente y de accesorios (PR 401 y 406) y los archivos en el visor
// (PR 427). Lo que Logística compra sin la revisión de stock llega en la unidad en que lo pidió el RQ (PR 447).
const puesto = {
  archivo: 'Manual-de-Almacen',
  // «Revisar sin validar» sale solo en el pedido que ya esperó dos días hábiles: el banco recién preparado no tiene ninguno.
  // «Recibir lo que falta», «Entregado» y «Responder» salen con una compra que llegó incompleta, un RQ que ya salió entero y
  // una nota de entrega: el banco tampoco los tiene. «Validar con observación» sale al bajar la cantidad que llegó.
  // «Enterado (Almacén)» sale cuando una unidad cambia de cliente o de accesorios.
  botonesSinVer: ['Revisar sin validar', 'Recibir lo que falta', 'Entregado', 'Responder', 'Validar con observación', 'Enterado (Almacén)'],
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
      '**Almacén**: Kardex, Inventario por familia, Préstamos entre códigos, Control de compras, Reposición de stock, Stock en almacén, Equipos y Observaciones de calidad.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'La **revisión de stock** de cada RQ, «Listo en almacén» y la entrega.',
      'Los **ingresos, salidas, devoluciones y conteos** del kardex.',
      'Lo que llegó de cada OC y OS en **Control de compras**: facturas, guía, si es local o enviado, y la **recepción** de la OC que Logística no marcó o que llegó incompleta.',
      'La **revisión del material nuevo** que dio de alta Logística.',
      'La cantidad, la foto y la subfamilia de cada material en **Inventario por familia**, y los códigos repetidos que unes.',
      'El **stock mínimo** de cada material y quién tiene cada equipo.',
    ],
    noTeToca: [
      'Validar el pedido de un área: Requerimientos, antes de que te llegue.',
      'Autorizar lo que se pasa del metrado: Requerimientos.',
      'Comprar: Logística (o el área, lo de su oficina).',
      'Fijar o corregir precios: Logística, en Valorización.',
    ],
  },
  nuevo: [
    '**Recibes la compra que llegó aunque Logística no haya marcado la entrega**: en Control de compras, esa OC ofrece [[Recibir]], con la guía y un motivo corto. Si llegó **incompleta**, ofrece [[Recibir lo que falta]], sin motivo y contra la misma orden.',
    '**Lo que Logística dijo que ya no va a llegar** deja de esperarse: Control de compras te ofrece recibir solo lo que sí viene, y dice el motivo. Si llega de todas formas, no lo recibas: avísale a Logística.',
    '**Lo que prestaste a otro código ya no cuenta como separado**: «Stock en almacén» descuenta lo prestado, y no puedes devolver al proveedor lo que ya prestaste.',
    '**El pedido que Requerimientos no validó en 2 días hábiles lo revisas igual**, con un motivo corto. El RQ queda «Sin validar» y Requerimientos recibe el aviso.',
    'Si **no revisas el stock de un RQ en 2 días hábiles**, Logística puede comprarlo sin esperar, y a ti te queda el pendiente. El RQ dice «Sin revisión de stock»: revísalo igual, y lo que tenías queda separado para ese RQ.',
    'En **«Te toca»** ves lo que hiciste seguir sin esperar a otra área, hasta que esa área lo revisa, y lo que otra área espera de ti.',
    '**La unidad por confirmar la confirmas tú**: el material que nadie dijo en qué se cuenta sale como «por confirmar» en [[Registrar ingreso]] y en [[Conteo físico]]. Eliges su unidad y queda esa. No lo des de alta otra vez. Lo que Logística compró para un RQ sin tu revisión llega en la unidad que pidió ese RQ: al recibirlo, queda confirmada.',
    '**Lo contado en una unidad no pasa a otra**: 20 UND no son 20 KG. Si dice «por confirmar» y solo tiene conteos, cuenta 0 primero y después cuéntalo en la buena. Si su unidad ya está confirmada, o ya tiene movimientos o un RQ u OC abiertos, no cambia, y la pantalla dice por qué.',
    '**Lo que devuelve el taller** entra con [[Registrar ingreso]] y «Devolución de una entrega»: eliges de qué entrega vuelve, y entra con el precio con que salió.',
    'Al registrar un ingreso, si ese material ya tiene una **OC abierta**, la ventana te ofrece unirte a ella; si solo tiene **RQ abiertos**, te los muestra. Cada uno dice su cantidad con su unidad. No frena el registro.',
    'El **precio que anotas en un ingreso** vale hasta que Logística fije otro en Valorización. Si su última compra fue con OC, manda el de la OC.',
    'Cada material del inventario lleva su **foto**, y el inventario abre con los que ya la tienen. Los demás esperan en «Falta la foto».',
    '**Repetidos**, en el mismo inventario: el mismo producto con dos códigos, uno al lado del otro. Los unes o dices que son distintos.',
    'Cada material dice su **proveedor**: el de su última orden de compra o, si nunca se compró por el sistema, el que Almacén tenía anotado. También se busca por él.',
    '**Control de compras reemplaza al Excel CONTROL DE FACTURAS**: una orden lleva todas sus facturas, la compra de caja chica se cierra sin comprobante y anotas si el producto es local o enviado por agencia. La descarga sale con las columnas del Excel.',
    '**Control de compras** dice cómo va el material mientras falta anotar la factura y la guía: si ya entró, si no está completo o si quedó observado.',
    'En **Materiales por código**, cada código lleva su **diseño** (el plano general o una imagen, que pone el Tramitador) y la pestaña **Cotización aprobada**: qué se vendió, sus accesorios y para cuándo, sin precios. Lo comprado en otra marca u otra medida dice «Con reemplazo», y lo que ya va en un requerimiento, «Pedido» y cuánto.',
    '**Si una unidad cambia de cliente o de accesorios**, te llega el aviso y sale en «Te toca». Ábrelo, léelo y toca [[Enterado (Almacén)]]. El código no cambia: el material se sigue entregando al mismo código.',
    'La **observación de una OT para Almacén** te llega entera en el aviso, porque tú no abres la OT. El aviso dice a quién avisarle cuando ya está hecho.',
    'En el **Kardex**, «Ver foto» y «Ver formato» se abren ahí mismo, encima de la pantalla: acercas, giras y, al cerrar, sigues donde estabas.',
  ],
  tareas: [
    {
      titulo: 'Atender un requerimiento',
      cuando: 'Cuando llega un RQ validado: te avisa «Te toca».',
      pasos: [
        'En **Atención de requerimiento**, toca [[Revisar stock]] en el RQ.',
        'Por cada insumo, anota cuánto tienes; si es un material nuevo, dile cuál es en el catálogo. Lo que falta pasa a compra.',
        'Si lo tienes todo, el RQ queda listo solo. Si faltaba algo, toca [[Listo en almacén]] cuando llegue.',
        'Al entregar, [[Registrar la salida en el kardex]] deja la salida unida al RQ. Si algo ya no va a salir, ciérralo con [[Entregar con faltante]].',
        'Cuando ya salió todo, la fila ofrece [[Entregado]]: escribe quién lo recogió y toca **Registrar entrega**. Con eso se cierra el requerimiento.',
        'Si quien pidió anota que algo no llegó, arriba sale «Notas de las entregas». Toca [[Responder]], escribe qué hiciste y toca **Cerrar la nota**.',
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
        'Si elegiste un requerimiento, él ya dice a dónde va. Si no, elige el vehículo o el código de la unidad. Pon el nombre de quien recibe y toma la foto de la salida.',
        'La materia prima y los EPP salen con formato: en «Salidas por cerrar» lo imprimes, lo firman tú y quien recibe, y lo subes con [[Cargar firmado]]. Si se va la señal, usa la planilla de [[Sin internet]].',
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
      titulo: 'Validar lo que trajo el conductor',
      cuando: 'Cuando «Te toca» dice que hay compras dejadas en almacén por validar.',
      pasos: [
        'En **Kardex**, abre «Ingresos por validar». Cuenta lo que llegó y compáralo con lo que dice la fila.',
        'Si está completo, pon la guía de remisión y toca [[Validar ingreso]].',
        'Si llegó menos, corrige la cantidad en «Llegó» y escribe «Qué faltó». Si llegó completo pero con un problema, toca [[Observar]] y cuéntalo. El botón pasa a [[Validar con observación]].',
        'Al kardex entra solo lo que llegó. Lo que falta lo recibes después en **Control de compras**.',
        'Si algo llegó malo, sácalo con [[Devolver al proveedor]]. Si lo va a reponer, queda en «Esperan reposición», ahí mismo.',
      ],
      captura: { ruta: '/almacen/kardex', pie: 'El Kardex: arriba los botones; debajo, los ingresos por validar.' },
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
      titulo: 'Recibir lo que falta de una compra',
      cuando: 'Cuando una compra llegó incompleta y después traen el resto.',
      pasos: [
        'En **Control de compras**, pestaña «Pendientes», busca la OC. La fila dice «Cuando llegue lo que falta, recíbelo aquí».',
        'Toca [[Recibir lo que falta]]. Escribe cuánto llegó de cada material (deja 0 lo que no llegó) y la guía o el documento. Toca Recibir.',
        'Entra al kardex contra la misma orden y con su precio, sin pedirte motivo. Si todavía falta algo, la fila lo sigue ofreciendo.',
      ],
    },
    {
      titulo: 'Anotar lo que llegó de una compra',
      cuando: 'Cuando llega una OC u OS.',
      pasos: ['En **Control de compras**, cada OC y OS del día sale sola. La columna «Material» dice si llegó, si llegó una parte, si falta verificarla o si quedó observada.', 'Toca [[Anotar]] en la fila: la factura, la guía de remisión y si el producto es **local o enviado** por agencia.', 'Si la orden vino con varias facturas, usa [[Agregar otra factura]].', 'Si es una compra de caja chica y no hay comprobante, marca **Caja chica, sin comprobante**: así ya no queda pendiente.'],
      captura: {
        ruta: '/almacen/compras?vista=pendientes',
        antes: async (p) => {
          await p.getByRole('button', { name: /^Anotar/ }).first().click()
          await p.waitForTimeout(900)
        },
        lugar: '[role="dialog"]',
        pie: 'La ventana de «Anotar»: las facturas, la guía y si es local o enviado.',
      },
    },
    {
      titulo: 'Registrar un ingreso y contar',
      cuando: 'Cuando entra material que no vino en una compra por validar, o cuando haces un conteo.',
      pasos: [
        'En **Kardex**, toca [[Registrar ingreso]] y escribe el material. Si aparece en la lista, elígelo.',
        'Pon el tipo de ingreso, la cantidad y la guía o documento. El precio va **con IGV o sin IGV**, como lo da el proveedor; si no lo sabes, déjalo vacío.',
        'Para contar, toca [[Conteo físico]]: material, cantidad contada y el motivo o acta. El kardex guarda la diferencia.',
        'Si el material dice «por confirmar», elige en «Unidad en que se cuenta» cómo lo cuentas: queda confirmada. Contar 0 no la confirma. En **Inventario por familia**, «contarlo y confirmarla» te trae hasta aquí.',
      ],
      captura: {
        ruta: '/almacen/kardex',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar ingreso' }).first().click()
          await p.waitForTimeout(900)
        },
        pie: 'La ventana «Ingreso a Almacén».',
      },
    },
    {
      titulo: 'Recibir lo que devuelve el taller',
      cuando: 'Cuando vuelve al almacén material que ya había salido.',
      pasos: [
        'En **Kardex**, toca [[Registrar ingreso]] y elige el material.',
        'En «Tipo de ingreso», elige «Devolución de una entrega».',
        'En «Entrega o salida que se devuelve», elige de cuál vuelve: por la unidad, quién recibió o la fecha. Te dice cuánto falta volver.',
        'Escribe la cantidad y el documento, y toca **Confirmar ingreso**. El precio no se escribe: entra con el que salió.',
        'Si dice que no hay ninguna entrega que pueda volver, regístralo como «Ingreso general».',
      ],
    },
    {
      titulo: 'Ajustar el inventario por familia y poner la foto',
      cuando: 'Cuando la cantidad del sistema no es la que hay, o cuando a un material le falta su foto.',
      pasos: [
        'En **Inventario por familia**, elige la familia. Los materiales sin foto están en «Falta la foto»; en «Todo» salen juntos.',
        'Para la foto, toca el cuadro de la cámara al lado del nombre: tómala con el teléfono o elígela de la galería.',
        'Para la cantidad, usa − y + o escríbela. Puedes cambiar varios materiales antes de guardar.',
        'Toca **Guardar** y di qué pasó: Llegó material, Se consumió, Conteo o Corrección. Confirma y todo entra junto al kardex.',
        'En «Cambios» queda el saldo de antes, quién y cuándo. No se borra: si algo quedó mal, se corrige con otro cambio.',
      ],
      captura: {
        ruta: '/almacen/inventario',
        antes: async (p) => {
          await p.getByRole('link', { name: /^Consumibles/ }).first().click()
          await p.waitForURL('**familia=**')
          await p.waitForTimeout(900)
        },
        pie: 'Una familia del inventario: la foto, la cantidad con − y +, y el saldo.',
      },
    },
    {
      titulo: 'Unir dos códigos del mismo material',
      cuando: 'Cuando en Inventario por familia la pestaña «Repetidos» muestra pares por revisar.',
      pasos: [
        'En **Inventario por familia**, toca la pestaña «Repetidos». Compara el nombre, la foto, el saldo y el proveedor. Si puedes, mira los dos en el estante.',
        'Si son el mismo producto, toca [[Son el mismo]]. Elige qué código queda, escribe cuánto hay en total y toca **Unir los dos**. El otro sale del catálogo y su historial queda en el kardex.',
        'Si son productos distintos, toca [[Son distintos]]: los dos siguen en el catálogo.',
        'Si alguien espera ese material (un RQ, la lista de una unidad o una compra que llegó a medias o falta validar), el sistema no lo une y te dice qué falta primero.',
      ],
      captura: {
        ruta: '/almacen/inventario?vista=repetidos',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Son el mismo' }).first().click()
          await p.waitForTimeout(900)
        },
        lugar: '[role="dialog"]',
        pie: 'La ventana para unir: qué código queda y cuánto hay en total.',
      },
    },
    {
      titulo: 'Revisar un material nuevo de Logística',
      cuando: 'Cuando «Te toca» dice que hay materiales por revisar.',
      pasos: [
        'En **Kardex**, abre la tarjeta «Materiales por revisar».',
        'Llegan los que Logística dio de alta porque no estaban en el catálogo. Si está bien, confírmalo; si tiene un error, corrígelo; si ya existía con otro nombre, únelo al que ya estaba.',
        'A quien hizo la OC donde está ese material le llega el aviso.',
      ],
    },
    {
      titulo: 'Buscar el stock por familia y cuidar el mínimo',
      cuando: 'Cuando buscas un material, y una vez por semana para el mínimo.',
      pasos: [
        'En **Stock en almacén**, elige la familia y, dentro de ella, la subfamilia. También puedes escribir lo que buscas: «neumáticos» encuentra NEUMATICO.',
        'En **Reposición de stock**: «Hay» es la existencia del kardex, «libre» lo que no está separado y «En camino» lo que pidió una OC aprobada y todavía no entró, también lo que el proveedor debe reponer. «Sin contar todavía» junta lo que nadie contó: haz su conteo inicial en el Kardex.',
        'Cambia el mínimo de un material con [[Cambiar]]. Lo que baja del mínimo le avisa a Almacén y a Logística.',
      ],
      captura: { ruta: '/almacen/stock', pie: 'Stock en almacén, con las pastillas de familia y subfamilia arriba.' },
    },
  ],
  pantallas: {
    '/requerimientos/atencion': { nota: 'Solo te llega el RQ que Requerimientos ya validó, o el que ya esperó su validación 2 días hábiles. El que espera el visto por pasarse del metrado no te llega hasta que lo autoricen. Si un insumo se pidió en una unidad y el material ya se contó en otra, la ventana lo dice y no deja revisarlo: pide que lo anulen y lo registren en la unidad correcta.' },
    '/almacen/inventario': { nota: '«Clasificar» pone la subfamilia de cada material y «Cambios» lista lo ajustado entre dos fechas. Una familia se comparte sola en PDF o Excel, sin precios y tal como la ves filtrada: en el teléfono, «Compartir» la manda por WhatsApp o correo.' },
    '/almacen/prestamos': { nota: 'Si a un código no le alcanza lo suyo, la salida del kardex ofrece «Prestar de otro código», con su motivo. La salida y su costo van al código que lo usa, y Requerimientos registra el RQ que lo repone. Si la salida volvió entera, anulas el préstamo con su motivo.' },
    // El catálogo trae proveedores anotados por Almacén: la captura muestra un material del banco.
    '/almacen/reposicion': {
      antes: async (p) => {
        await p.goto(new URL('/almacen/reposicion?vista=todos&q=perno', p.url()).href, { waitUntil: 'networkidle' })
        await p.waitForTimeout(600)
      },
    },
    '/equipos': { nota: 'Con «A cargo de» anotas quién tiene cada equipo.' },
  },
}

export default puesto
