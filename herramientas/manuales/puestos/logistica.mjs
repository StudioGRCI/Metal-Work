// Logística (LOGISTICA). Desde el 28/11: da de alta el material que falta (PR 328), el precio con o sin IGV
// (PR 339), la OC con IGV que pasa a boleta (PR 344), la OC de las áreas en consulta (PR 348 y 352) y el PDF de
// la OC por aprobar con la marca POR APROBAR (PR 358). Áreas conectadas, entrega 3 (PR 398): Almacén recibe
// sin la entrega marcada y Gerencia aprueba la OS sin la cuenta; a Logística le queda revisar y registrar.
// Entrega 4 (PR 399): compra el RQ que Almacén no revisó en 2 días hábiles (regla 17), el material con la
// unidad por confirmar (regla 20) y ve lo abierto del mismo material en la OC directa.
const puesto = {
  // Sale solo en la OC que Almacén recibió sin la entrega marcada: el banco de hoy no tiene ninguna.
  botonesSinVer: ['Dar por revisada'],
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
    'Logística compra lo que Almacén no tiene, emite las órdenes de compra y de servicio, decide qué recoge el conductor y en qué orden, lleva el padrón de proveedores, da de alta el material que falta en el catálogo y fija el precio de los consumibles del almacén.',
  columnas: {
    ves: [
      '**Logística**: Atención de requerimiento, Reposición de stock, Gestión de compras, Órdenes de compra y Órdenes de servicio.',
      '**Consultas**: Adquisiciones, Proveedores y Valorización del almacén.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'Las **órdenes de compra** (de un RQ o directas) y las **órdenes de servicio**.',
      'El **material nuevo** que no está en el catálogo, para que Almacén lo revise.',
      'La **lista de recojo** del conductor, con el peso de cada OC.',
      'Los **proveedores** y el **precio** de los consumibles.',
    ],
    noTeToca: [
      'Aprobar la OC o la OS: Gerencia General.',
      'La OC de oficina de Administración, RR. HH. y Contabilidad: la hace cada área; tú la consultas.',
      'Pagar: Tesorería. Registrar la factura y la guía: Contabilidad.',
      'Recepcionar el material: Almacén.',
    ],
  },
  nuevo: [
    '**Compras el RQ que Almacén no revisó en 2 días hábiles**: la fila de Atención lo dice y ofrece [[Generar OC]]. La orden pide un motivo corto, llega a Gerencia marcada «Sin revisión de stock» y Almacén recibe el aviso para revisarlo. Si Almacén revisa tarde, lo que tenía queda separado y Gerencia lo ve.',
    'El material con la **unidad por confirmar** se compra igual, sin motivo: la orden lo dice, y Almacén confirma la unidad al recibirlo.',
    'En la **OC directa**, si el material ya tiene un RQ o una OC abiertos, la ventana te los muestra para unirte a ellos (se abren en otra pestaña, sin perder lo escrito). No frena la orden.',
    'Si **Almacén recibe una compra que no marcaste como entregada**, te llega a «Te toca» con su motivo. La OC dice cuándo y por qué, y que la entrega quedó hecha con su recepción. La cierras con [[Dar por revisada]].',
    'Si **Gerencia aprueba una OS sin la cuenta del proveedor**, te queda registrarla en el padrón de proveedores: el pendiente se cierra solo al registrarla, y Tesorería no paga hasta entonces.',
    'En **«Te toca»** ves lo que otra área hizo seguir sin esperar tu paso, con el paso que debes y desde cuándo; tócalo para verlo en Entre áreas.',
    'El **PDF de la OC que espera a Gerencia** ya se descarga, con la marca **POR APROBAR** en cada hoja, «NO ENVIAR AL PROVEEDOR» en el pie y «PENDIENTE DE GERENCIA» en la firma. La rechazada sigue sin papel.',
    'El formato lleva la franja **COMPRA PARA**: PRODUCCIÓN, OFICINA o PRODUCCIÓN Y OFICINA, según el código interno de la OC o de sus insumos.',
    'El precio de cada línea se escribe **con IGV o sin IGV**, como lo da el proveedor, con hasta diez decimales; el sistema saca el otro y el total de la OC es el de la factura.',
    'Si el material **no está en el catálogo**, lo das de alta desde la misma lista al elegirlo; Almacén solo se entera y lo revisa.',
    'Una OC que ya llegó con precios con IGV puede **pasar a boleta**: el IGV queda como costo.',
    'Las OC que hacen las **áreas administrativas** para su oficina salen en tu lista para consultar: no las corriges ni les adjuntas nada.',
    'El PDF de la OC y de la OS firma **«APROBADO POR: GERENCIA»** con la fecha, sin el nombre de quien aprobó, y se descarga como **MW-PROVEEDOR-OC-0001.pdf** (o -OS-…). La que espera a Gerencia termina en -POR-APROBAR.',
    'Cada proveedor lleva su marca: **Logística, Administración o ambas**, sin duplicar el padrón. Las cuentas bancarias las sigues llevando tú.',
    'Los **insumos de oficina** de Administración (códigos ADM-…) van aparte: no salen en tu catálogo ni en tus OC.',
  ],
  tareas: [
    {
      titulo: 'Comprar lo que falta de un RQ',
      cuando: 'Cuando Almacén pasa a compra lo que no tiene.',
      pasos: [
        'En **Atención de requerimiento**, toca [[Lo estoy comprando]] en el insumo, o [[Generar OC]].',
        'Emite su orden de compra: sale con su número OC-…-MW y su código interno. El precio de cada línea, con o sin IGV.',
        'Si Almacén no revisó el stock en 2 días hábiles, la fila lo dice y la orden pide, junto al botón, un motivo corto: va a Gerencia marcada «Sin revisión de stock».',
        'Si necesita aprobación, espera a Gerencia. Mientras tanto ya puedes descargar su [[PDF]] con la marca POR APROBAR, para revisarlo: no se envía al proveedor.',
        'En **Órdenes de compra** ves si espera a Gerencia, si el conductor ya la recogió y si falta el comprobante; adjunta lo que falte.',
      ],
    },
    {
      titulo: 'Una OC directa para el almacén',
      cuando: 'Cuando compras sin requerimiento, para reponer stock.',
      pasos: [
        'En **Órdenes de compra**, toca [[Nueva OC directa]].',
        'Elige el proveedor, escribe por qué se compra sin requerimiento y el código interno.',
        'Pon el comprobante, la entrega estimada, la moneda, el pago y los días de crédito, y cada material con su cantidad y su precio, con o sin IGV.',
        'Bajo cada material sale a quién se le compró la última vez. Si todavía no elegiste proveedor, «Elegirlo para esta orden» lo pone.',
        'Si el material no está en el catálogo, dalo de alta desde la lista: Almacén lo revisa después.',
        'Si su unidad está por confirmar, la orden lo dice y se compra igual: Almacén la confirma al recibirlo. Si ya hay un RQ o una OC abiertos de ese material, la ventana te los muestra para unirte.',
      ],
      captura: {
        ruta: '/compras/ordenes',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Nueva OC directa' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Nueva orden de compra directa».',
      },
    },
    {
      titulo: 'Una orden de servicio',
      cuando: 'Cuando un tercero hace un trabajo: torno, pintura, doblez.',
      pasos: [
        'En **Órdenes de servicio**, toca [[Nueva orden de servicio]].',
        'Elige el proveedor, escribe qué se hace, el código interno, el monto y la detracción.',
        'Si el proveedor no cobra IGV (caja chica sin comprobante, boleta del RUS o recibo por honorarios), quita la marca de [[Lleva IGV]]: el total es el monto y no hay detracción. Si te das cuenta después, corrígelo con [[Corregir]], en la fila de la orden.',
        'Gerencia la aprueba. Márcala en ejecución cuando empieza y conforme cuando vuelve bien.',
      ],
    },
    {
      titulo: 'Revisar una compra que Almacén recibió sin tu entrega',
      cuando: 'Cuando «Te toca» dice que otra área siguió sin esperar tu paso.',
      pasos: [
        'En tu Dashboard, toca la fila de «Te toca»: en Entre áreas ves el documento, quién siguió sin esperarte, su motivo y desde cuándo.',
        'Abre la OC en **Órdenes de compra**: dice que Almacén la recibió sin tu entrega marcada, cuándo y con qué motivo.',
        'Si todo está en orden, toca [[Dar por revisada]]: el aviso se va de la OC y el pendiente se cierra con sus días.',
      ],
    },
    {
      titulo: 'Registrar la cuenta de un proveedor que Gerencia aprobó sin ella',
      cuando: 'Cuando «Te toca» dice que Gerencia aprobó una OS sin la cuenta bancaria del proveedor.',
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
        'En **Gestión de compras**, pon en la lista cada OC que recoge el conductor y pon su peso.',
        'Ordénalas con las flechas y guarda. Con ese peso Contabilidad emite la guía, y el conductor la ve en su lista antes de salir.',
      ],
    },
  ],
}

export default puesto
