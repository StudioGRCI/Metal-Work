// Logística (LOGISTICA). Desde el 28/11: da de alta el material que falta (PR 328), el precio con o sin IGV
// (PR 339), la OC con IGV que pasa a boleta (PR 344), la OC de las áreas en consulta (PR 348 y 352) y el PDF de
// la OC por aprobar con la marca POR APROBAR (PR 358). Áreas conectadas, entrega 3 (PR 398): Almacén recibe
// sin la entrega marcada y Gerencia aprueba la OS sin la cuenta; a Logística le queda revisar y registrar.
// Entrega 4 (PR 399): compra el RQ que Almacén no revisó en 2 días hábiles (regla 17), el material con la
// unidad por confirmar (regla 20) y ve lo abierto del mismo material en la OC directa.
// Al 23/12/2026: la OC corregida que vuelve a Gerencia y lo observado por Almacén (PR 423), la OS ya pagada (PR 436),
// el precio que fija en Valorización (PR 431), el proveedor de cada material (PR 412), la evaluación de su gente (PR 383),
// lo corregido mientras Gerencia lo mira (PR 433) y el visor de PDF y fotos (PR 427). Lo que se compra para un RQ va en la
// unidad en que se pidió, y la cantidad y el precio dicen su unidad (PR 447).
const puesto = {
  // «Dar por revisada» sale solo en la OC que Almacén recibió sin la entrega marcada: el banco de hoy no tiene ninguna.
  // «Enviar a RR. HH.» sale al abrir una evaluación ya guardada, y el banco no tiene ninguna de Logística.
  botonesSinVer: ['Dar por revisada', 'Enviar a RR. HH.'],
  archivo: 'Manual-de-Logistica',
  cuenta: 'logistica',
  titulo: 'Logística',
  subtitulo: 'Comprar lo que falta, las órdenes de compra y de servicio, y el recojo',
  ficha: [
    ['Cuenta', 'logistica@\nmetalworkperusac.com'],
    ['Área', 'Logística'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Logística compra lo que Almacén no tiene, emite las órdenes de compra y de servicio, decide qué recoge el conductor y en qué orden, lleva el padrón de proveedores, da de alta el material que falta en el catálogo, fija el precio de los consumibles del almacén y corrige el que se anotó a mano al ingresar.',
  columnas: {
    ves: [
      '**Logística**: Atención de requerimiento, Reposición de stock, Gestión de compras, Órdenes de compra y Órdenes de servicio.',
      '**Consultas**: Adquisiciones, Proveedores y Valorización del almacén.',
      '**Personal de su área**: Evaluación de desempeño.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'Las **órdenes de compra** (de un RQ o directas) y las **órdenes de servicio**.',
      'El **material nuevo** que no está en el catálogo, para que Almacén lo revise.',
      'La **lista de recojo** del conductor, con el peso de cada OC.',
      'Los **proveedores** y el **precio** de los consumibles y de lo que Almacén anotó a mano al ingresar.',
      'La **evaluación de desempeño** de tu gente.',
    ],
    noTeToca: [
      'Aprobar la OC o la OS: Gerencia General.',
      'La OC de oficina de Administración, RR. HH. y Contabilidad: la hace cada área; tú la consultas.',
      'Pagar: Tesorería. Registrar la factura, y cargar o anular la guía: Contabilidad.',
      'Recepcionar el material: Almacén.',
    ],
  },
  nuevo: [
    '**Compras el RQ que Almacén no revisó en 2 días hábiles**: la fila de Atención lo dice y ofrece [[Generar OC]]. La orden pide un motivo corto y llega a Gerencia marcada «Sin revisión de stock».',
    'El material con la **unidad por confirmar** se compra igual, sin motivo, y va **en la unidad en que lo pidió el RQ**: si lo pidió en KG, la orden sale en KG. Almacén la confirma al recibirlo.',
    '**La cantidad y el precio dicen su unidad**: «Cantidad (KG)» y «Precio unitario por KG». Si el RQ pidió en una unidad y el material se cuenta en otra, la cantidad sale vacía para que la escribas en la correcta.',
    'En la **OC directa**, si el material ya tiene un RQ o una OC abiertos, la ventana te los muestra para unirte a ellos, cada uno con su cantidad y su unidad. No frena la orden.',
    'Cada material dice su **proveedor**: el de su última orden de compra o, si nunca se compró por el sistema, el que Almacén tenía anotado. Sale en «Por comprar», en Reposición de stock y en la OC directa.',
    'Si **corriges una OC ya aprobada** y su total sube, vuelve a Gerencia. El conductor no sale por ella hasta que la apruebe; al aprobarla se le avisa, y no tienes que programarla otra vez. Si Gerencia la rechaza, sale de la lista del conductor y te llega el motivo.',
    'Si corriges una OC o una OS que **espera a Gerencia**, Gerencia decide sobre lo corregido: si la estaba mirando, su pantalla le dice qué cambió antes de aprobarla o rechazarla.',
    '**Órdenes de compra** dice en qué quedó lo que llegó: si Almacén la observó, debajo sale «Almacén anotó: …»; cuando llega lo que faltaba, dice «Llegó completa».',
    '**Lo que ya no va a llegar de una compra lo cierras tú**: en Órdenes de compra, «Llegaron incompletas» dice qué falta de cada OC y para quién es. Toca [[Ya no va a llegar]] y escribe el motivo. Lo que era de un requerimiento sin entregar vuelve a «por comprar».',
    '**La orden de servicio dice si lleva IGV**: quita la marca cuando el proveedor no lo cobra, y el total es el monto, sin 18 % ni detracción.',
    'Si compras **otra marca u otra medida** para un insumo de un RQ, Diseño, Almacén y Gerencia lo ven en la lista del código como «Con reemplazo». Ya no parece que falta pedirlo.',
    'Si **Almacén recibe una compra que no marcaste como entregada**, te llega a «Te toca» con su motivo. La cierras con [[Dar por revisada]].',
    'Si **Gerencia aprueba una OS sin la cuenta del proveedor**, te queda registrarla en el padrón de proveedores. Tesorería no paga hasta entonces.',
    'La **OS que Tesorería ya pagó**, toda o una parte, no se anula: primero Tesorería anula sus pagos. Con la detracción depositada o la orden pagada, el tipo de detracción tampoco cambia.',
    '**El precio que fijas en Valorización vale desde ese día**, también sobre el que Almacén anotó a mano. Si la última compra fue con OC, manda el precio de la OC. Si Almacén confirma otra unidad para el material, tu precio anterior deja de valer y lo fijas de nuevo.',
    '**Evaluación de desempeño**: evalúas a la gente de tu área y la envías a RR. HH.',
    'Las **facturas, las guías y los documentos de cada OC y OS se abren ahí mismo**, encima de la pantalla, y al cerrar sigues donde estabas. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña.',
    'En **«Te toca»** ves lo que otra área hizo seguir sin esperar tu paso, con el paso que debes y desde cuándo; tócalo para verlo en Entre áreas.',
    '**Avisos nuevos**: cuando Tesorería anula el pago de una OC o de una OS y vuelve a estar por pagar, y cuando Gerencia rechaza o anula una OC, aunque la haya emitido otra persona de Logística.',
  ],
  tareas: [
    {
      titulo: 'Comprar lo que falta de un RQ',
      cuando: 'Cuando Almacén pasa a compra lo que no tiene.',
      pasos: [
        'En **Atención de requerimiento**, en la fila del RQ, toca [[Lo estoy comprando]] para avisar que ya lo compras. Queda «En compra».',
        'La orden de compra sale con [[Generar OC]]. Para juntar en una sola orden lo de varios RQ, usa la pestaña «Por comprar»: marca lo que le compras al mismo proveedor.',
        'La orden sale con su número OC-…-MW y su código interno. El precio de cada línea es por la unidad que dice al lado («Precio unitario por KG») y va con IGV o sin IGV, como lo da el proveedor: el sistema saca el otro.',
        'Si sale una nota junto a la cantidad, léela: dice en qué unidad se compra. Si la cantidad salió vacía, escríbela en esa unidad. Si pide que Almacén confirme en qué se cuenta el material, avísale: mientras tanto la orden no sale.',
        'Si Almacén no revisó el stock en 2 días hábiles, la fila lo dice y la orden pide, junto al botón, un motivo corto: va a Gerencia marcada «Sin revisión de stock».',
        'Si necesita aprobación, espera a Gerencia. Mientras tanto ya puedes descargar su [[PDF]] con la marca POR APROBAR, para revisarlo: no se envía al proveedor.',
        'En **Órdenes de compra** ves si espera a Gerencia, si el conductor ya la recogió y si falta el comprobante; adjunta lo que falte. Si Almacén la observó, lee lo que anotó y resuélvelo con el proveedor.',
      ],
    },
    {
      titulo: 'Cerrar lo que ya no va a llegar de una compra',
      cuando: 'Cuando una OC llegó incompleta y el proveedor ya no trae lo que falta.',
      pasos: [
        'En **Órdenes de compra**, busca la tarjeta «Llegaron incompletas»: cada OC dice lo que falta, para quién es y lo que anotó Almacén.',
        'Si el proveedor todavía lo va a traer, no toques nada: Almacén lo recibe contra la misma orden.',
        'Si ya no lo trae, toca [[Ya no va a llegar]] en ese material. La ventana dice qué va a pasar. Escribe por qué, con 10 letras o más: lo leen quien lo pidió, Almacén y quien lleva el pago.',
        'Confirma con [[Ya no va a llegar]]. No vuelve atrás, y el total de la OC no cambia.',
        'Si era de un requerimiento que todavía no se entregó, vuelve a «por comprar» en **Atención de requerimiento**: cómpralo a otro proveedor. Tesorería paga solo lo que sí llegó. Video: «Cómo cerrar lo que ya no va a llegar de una compra».',
      ],
      captura: {
        ruta: '/compras/ordenes',
        antes: async (p) => {
          await p.locator('[data-ya-no-llega]').first().click()
          await p.locator('[role="dialog"]:not([data-nextjs-dialog])').waitFor()
          await p.waitForTimeout(800)
        },
        pie: 'La ventana «Ya no va a llegar», con lo que pasa antes de confirmar.',
      },
    },
    {
      titulo: 'Una OC directa para el almacén',
      cuando: 'Cuando compras sin requerimiento, para reponer stock.',
      pasos: [
        'En **Órdenes de compra**, toca [[Nueva OC directa]].',
        'Elige el proveedor, escribe por qué se compra sin requerimiento y el código interno.',
        'Pon el comprobante, la entrega estimada, la moneda, el pago y los días de crédito, y cada material con su cantidad y su precio por unidad, con o sin IGV.',
        'Bajo cada material sale a quién se le compró la última vez. Si todavía no elegiste proveedor, «Elegirlo para esta orden» lo pone.',
        'Si el material no está en el catálogo, dalo de alta desde la lista: Almacén lo revisa después.',
        'Si su unidad está por confirmar, la orden lo dice y se compra igual: Almacén la confirma al recibirlo. Si ya hay un RQ o una OC abiertos de ese material, la ventana te los muestra para unirte.',
      ],
      captura: {
        ruta: '/compras/ordenes',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Nueva OC directa' }).click()
          await p.waitForTimeout(1000)
          // Con un material elegido, la cantidad y el precio dicen su unidad (PR 447).
          await p.locator('[role="dialog"] [id^="ocd-mat-"]').first().click()
          await p.keyboard.type('WUAIPE')
          await p.getByRole('option', { name: /WUAIPE/ }).first().click()
          await p.getByText('Precio unitario por KG').waitFor()
          await p.waitForTimeout(900)
        },
        pie: 'La ventana «Nueva orden de compra directa», con un material que se compra en KG.',
      },
    },
    {
      titulo: 'Una orden de servicio',
      cuando: 'Cuando un tercero hace un trabajo: torno, pintura, doblez.',
      pasos: [
        'En **Órdenes de servicio**, toca [[Nueva orden de servicio]].',
        'Elige el proveedor, escribe qué se hace, el código interno, el monto y la detracción.',
        'Si el proveedor no cobra IGV (caja chica sin comprobante, boleta del RUS o recibo por honorarios), quita la marca de «Lleva IGV»: el total es el monto y no hay detracción.',
        'Gerencia la aprueba. Márcala [[En ejecución]] cuando empieza y [[Conforme]] cuando vuelve bien: con la conformidad, Tesorería puede pagarla.',
        'Si te equivocaste, corrígelo con [[Corregir]], en la fila de la orden: el código, antes de la conformidad; la detracción, hasta que Tesorería la deposite o pague la orden; la marca de IGV, también después de pagada si no se depositó detracción.',
      ],
    },
    {
      titulo: 'Revisar una compra que Almacén recibió sin tu entrega',
      cuando: 'Cuando «Te toca» dice que un documento siguió sin tu paso, y es una OC que Almacén ya recibió.',
      pasos: [
        'En tu Dashboard, toca la fila de «Te toca»: en Entre áreas ves el documento, quién siguió sin esperarte, su motivo y desde cuándo.',
        'Abre la OC en **Órdenes de compra**: dice que Almacén la recibió sin tu entrega marcada, cuándo y con qué motivo.',
        'Si todo está en orden, toca [[Dar por revisada]]: el aviso se va de la OC y el pendiente se cierra con sus días.',
      ],
    },
    {
      titulo: 'Registrar la cuenta de un proveedor que Gerencia aprobó sin ella',
      cuando: 'Cuando «Te toca» dice que un documento siguió sin tu paso, y es una OS que Gerencia aprobó sin la cuenta bancaria del proveedor.',
      pasos: [
        'En tu Dashboard, toca la fila de «Te toca»: en Entre áreas ves la OS, el motivo de Gerencia y que te toca registrar la cuenta.',
        'Entra a **Proveedores** y busca al proveedor: su fila dice «Sin cuenta». Toca [[Editar]].',
        'En sus cuentas bancarias, escribe el banco, el número de cuenta o CCI y la moneda, y el titular si no es el mismo proveedor; guarda.',
        'El pendiente se cierra solo, con sus días, y Tesorería ya puede pagar la OS.',
      ],
    },
    {
      titulo: 'Programar el recojo',
      cuando: 'Cuando hay OC por recoger.',
      pasos: [
        'En **Gestión de compras**, escribe el peso de cada OC que recoge el conductor y toca [[Poner en la lista]].',
        'Ordénalas con las flechas: el orden se guarda solo. Con ese peso Contabilidad emite la guía, y el conductor la ve en su lista antes de salir.',
      ],
    },
    {
      titulo: 'Fijar o corregir el precio de un material',
      cuando: 'Cuando un material tiene saldo y no tiene precio, o cuando el que se anotó a mano está mal.',
      pasos: [
        'Entra a **Valorización del almacén**. En «Sin precio» están los que faltan. El que se puede corregir dice «anotada a mano» en su última compra.',
        'Toca [[Fijar precio]], o **Cambiar** si ya fijaste uno. Escribe el precio por unidad, con o sin IGV, la moneda y «De dónde sale el precio».',
        'Vale desde ahora: lo que ya salió conserva su costo. Si su última compra fue con OC, manda ese precio.',
      ],
      captura: { ruta: '/compras/valorizacion', pie: 'Valorización: de dónde sale el precio de cada material y cuáles no tienen.' },
    },
    {
      titulo: 'Evaluar a la gente de tu área',
      cuando: 'Cuando toca calificar el trabajo de alguien de tu área.',
      pasos: [
        'En **Evaluación de desempeño**, toca [[Nueva evaluación]], elige a la persona y marca cada punto.',
        'Toca **Guardar evaluación**. Después ábrela y toca [[Enviar a RR. HH.]]: enviada, ya no se corrige, salvo que RR. HH. te la devuelva.',
      ],
    },
  ],
  pantallas: {
    '/compras/ordenes': { nota: 'El PDF de la OC que espera a Gerencia sale con la marca **POR APROBAR** en cada hoja: no se envía al proveedor. La franja «COMPRA PARA» dice si es para PRODUCCIÓN u OFICINA. Una OC que ya llegó con precios con IGV puede pasar a **Sin factura**, si te dieron boleta: el IGV queda como costo. Las OC que hacen las áreas para su oficina salen aquí solo para consultar.' },
    '/proveedores': { nota: 'Cada proveedor lleva su marca: Logística, Administración o ambas, sin duplicar el padrón. Las cuentas bancarias las llevan tú y Contabilidad.' },
    // El catálogo trae proveedores anotados por Almacén: la captura muestra un material del banco.
    '/almacen/reposicion': {
      nota: '«En camino» cuenta también lo devuelto que el proveedor debe reponer: no lo compres otra vez. Los insumos de oficina (códigos ADM-…) van aparte y no salen aquí ni en tus OC.',
      antes: async (p) => {
        await p.goto(new URL('/almacen/reposicion?vista=todos&q=perno', p.url()).href, { waitUntil: 'networkidle' })
        await p.waitForTimeout(600)
      },
    },
  },
}

export default puesto
