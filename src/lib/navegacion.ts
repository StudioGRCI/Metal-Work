import {
  ArrowLeftRight,
  Award,
  BadgeAlert,
  BadgeCheck,
  Banknote,
  BanknoteArrowUp,
  BookUser,
  Boxes,
  Briefcase,
  Shapes,
  Calculator,
  Building2,
  CalendarClock,
  CalendarRange,
  CarFront,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Clock,
  ClockAlert,
  Cog,
  Container,
  FileChartColumnIncreasing,
  Contact,
  Coins,
  CreditCard,
  DraftingCompass,
  Drill,
  Factory,
  FileArchive,
  FileCheck2,
  FilePenLine,
  FileSpreadsheet,
  FileStack,
  FileText,
  Glasses,
  Hammer,
  HardHat,
  HandCoins,
  Handshake,
  Hash,
  IdCard,
  Images,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutList,
  PackageCheck,
  PackagePlus,
  PackageSearch,
  Percent,
  ListChecks,
  ListOrdered,
  MessageSquareWarning,
  NotebookPen,
  NotebookText,
  Presentation,
  FileUser,
  Receipt,
  Repeat,
  ReceiptText,
  Route,
  Scale,
  ScanSearch,
  ScrollText,
  SearchCheck,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Stamp,
  Tag,
  Target,
  Timer,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  Waypoints,
  TriangleAlert,
  Wrench,
  ChartColumn,
  FileChartColumn,
  FolderCheck,
} from 'lucide-react'

/**
 * `JEFE_DE_AREA` de `dominio/informes.ts`, escrito aquí: este archivo lo prueba
 * node solo (sin el alias `@/`), y el test de informes comprueba que son iguales.
 */
const JEFE_DE_AREA = 'jefe_de_area'

/**
 * Quién entra a «Por decidir» (plan 12): la Gerencia General, que revisa las
 * cotizaciones y cierra el costeo de los códigos. El menú y la puerta de la
 * pantalla piden lo mismo; los grupos de adentro, cada uno el suyo.
 */
export const PERMISOS_POR_DECIDIR = ['cotizaciones.revisar', 'codigos_internos.cerrar', 'subcontratos.aprobar_costo']

/**
 * Quién ve el tablero de «Entre áreas» (plan de áreas conectadas pero
 * independientes, entrega 1; migración 20261220100000): la Gerencia General.
 * El menú y la pantalla piden lo mismo. Sin él la pantalla abre igual, con la
 * parte de quien mira: lo que su puesto debe y lo que hizo seguir.
 */
export const PERMISO_ENTRE_AREAS = 'entre_areas.ver'

export type ItemNavegacion = {
  titulo: string
  ruta: string
  icono: typeof LayoutDashboard
  /** Con varios permisos basta con tener uno para que el módulo se vea. */
  permiso?: string | readonly string[]
  /**
   * Los permisos con los que la pantalla también abre, solo para leer. Valen
   * solo en un grupo de consulta del menú propio de un puesto (Gerencia
   * consulta las OC sin `compras.crear`): ni en su trabajo, donde quitarle el
   * permiso le quita la entrada, ni en el catálogo filtrado, donde un puesto sin
   * menú propio recibiría pantallas ajenas. Son los mismos que acepta el
   * `exigirPermiso` de la página.
   */
  lectura?: string | readonly string[]
  descripcion?: string
  /** Los módulos aún no construidos se muestran atenuados y sin enlace. */
  disponible?: boolean
  /**
   * Solo con el permiso, también para el administrador: lo que es de una
   * persona y no de un puesto («Mi informe mensual», del jefe de cada área).
   * Al administrador que no es jefe de ningún área le saldría una pantalla vacía,
   * y en «Mis órdenes de compra» la base no lo deja entrar: no tiene área.
   */
  soloConElPermiso?: boolean
}

/**
 * Cómo se pliega un grupo del menú lateral (decisión 7 del plan de orden y
 * diseño, 2026-11-25): `fijo` va siempre abierto y sin botón —«Principal», el
 * grupo único de un puesto y «Por aprobar» de Gerencia—; `abierto` nace
 * abierto y se puede plegar, y es lo que vale si falta, salvo en «Consultas» y
 * en los grupos de consulta, que nacen `plegado`. Cada persona lo deja como
 * quiera y el menú lo recuerda en una cookie por puesto; el grupo donde está la
 * pantalla abierta se abre solo.
 */
export type Pliegue = 'fijo' | 'abierto' | 'plegado'

export type GrupoNavegacion = {
  titulo: string
  items: readonly ItemNavegacion[]
  pliegue?: Pliegue
  /**
   * Un grupo que el puesto solo consulta: sale en su menú, pero no es su
   * trabajo. Sus pantallas no cuentan pendientes ni cifras para él, no le
   * traen el bloque de OT al dashboard y no van en «Tus módulos»
   * (`rutasDeTrabajo`, `modulosDelInicio`), salvo las que su puesto pone en
   * `alInicio`. Nace plegado, como «Consultas».
   */
  consulta?: boolean
}

/** La cookie con los grupos que cada persona plegó, por puesto: la escribe el menú y la lee el layout. */
export const cookieDelMenu = (rol: string) => `mw-menu-${rol.toLowerCase()}`

/**
 * El catálogo de módulos, agrupado por el área que los lleva y con las áreas en
 * el orden del circuito: Ventas cotiza → Gerencia aprueba → Diseño desglosa →
 * Requerimientos pide → Almacén revisa → Logística compra → el taller reporta →
 * Contabilidad registra, Tesorería cobra y paga, y RR. HH. arma las planillas.
 *
 * No es el menú de nadie en particular: cada puesto ve el suyo, en el orden de
 * su trabajo (`MENU_POR_PUESTO`, más abajo). Este catálogo completo, filtrado
 * por permiso, es solo el menú de ADMIN y de los puestos que todavía no tienen
 * uno propio.
 */
export const NAVEGACION = [
  {
    titulo: 'Principal',
    pliegue: 'fijo',
    items: [
      {
        titulo: 'Dashboard',
        ruta: '/',
        icono: LayoutDashboard,
        descripcion: 'Las cifras de tu área y tus módulos a un toque',
        disponible: true,
      },
      // Lo que se trabaja hoy va por código interno, no por OT: Gerencia ve cada
      // código con sus reportes de avance y su costeo (migración 20261014220000).
      // Por eso va antes que la OT.
      {
        titulo: 'Códigos internos',
        ruta: '/codigos-internos',
        icono: Hash,
        permiso: 'codigos_internos.ver',
        descripcion: 'Cada código con sus etapas, planos, materiales, avance y lo que lleva costado',
        disponible: true,
      },
      // Lo que espera la decisión de Gerencia, reunido de sus pantallas (plan 12,
      // entrega 12.1). No se aprueba ahí: cada fila salta a la suya.
      {
        titulo: 'Por decidir',
        ruta: '/por-decidir',
        icono: Inbox,
        permiso: PERMISOS_POR_DECIDIR,
        descripcion: 'Lo que espera tu decisión en cada pantalla, lo más antiguo primero',
        disponible: true,
      },
      // Lo que hoy espera a cada área, reunido de sus pantallas (plan de áreas
      // conectadas pero independientes, entrega 1). No se resuelve ahí: cada
      // fila salta a la suya.
      {
        titulo: 'Entre áreas',
        ruta: '/entre-areas',
        icono: Waypoints,
        permiso: PERMISO_ENTRE_AREAS,
        descripcion: 'Qué documento espera a qué área y hace cuántos días',
        disponible: true,
      },
      {
        titulo: 'Órdenes de trabajo',
        ruta: '/ordenes',
        icono: FileSpreadsheet,
        permiso: 'ordenes.listar',
        descripcion: 'Todas las OT y su avance',
        disponible: true,
      },
    ],
  },
  // Ventas abre el circuito: la cotización y, con ella, el cliente, su unidad y
  // la carrocería que se le cotiza. Antes eran dos grupos, «Agente de Ventas»
  // arriba y «Ventas» casi al final.
  {
    titulo: 'Ventas',
    items: [
      {
        titulo: 'Cotización',
        ruta: '/cotizaciones/pdf',
        icono: FilePenLine,
        permiso: ['cotizaciones.ver_pdf_comercial', 'cotizaciones.ver_aprobadas', 'tesoreria.ver_documentos'],
        descripcion: 'El PDF que se le mandó al cliente, y su visto de Gerencia',
        disponible: true,
      },
      { titulo: 'Clientes', ruta: '/clientes', icono: Users, permiso: 'clientes.ver', descripcion: 'Empresas y personas, con sus contactos y sus órdenes', disponible: true },
      { titulo: 'Unidades', ruta: '/unidades', icono: Truck, permiso: 'clientes.ver', descripcion: 'Los vehículos de los clientes que pasan por el taller', disponible: true },
      { titulo: 'Carrocerías', ruta: '/carrocerias', icono: Layers, permiso: ['diseno.planos', 'configuracion.ver', 'cotizaciones.crear'], descripcion: 'Los tipos de carrocería que se cotizan, con su ficha técnica', disponible: true },
      // El reclamo del cliente que vuelve por garantía (plan «Las demás áreas»,
      // A.2, migración 20261126991000): Ventas lo registra, Administración abre
      // su OT de garantía, Calidad anota la causa y Gerencia lo consulta.
      {
        titulo: 'Garantías',
        ruta: '/garantias',
        icono: BadgeAlert,
        permiso: ['garantias.registrar', 'garantias.atender', 'garantias.causa', 'garantias.ver'],
        descripcion: 'Cada reclamo de garantía, con su número RG, su OT y su causa',
        disponible: true,
      },
    ],
  },
  {
    titulo: 'Diseño e Ingeniería',
    items: [
      // Sin módulo de OT, Diseño carga por el código interno de la unidad lo
      // que cargaba en la orden (migración 20261015200000): los planos de cada
      // área, la lista de materiales y las etapas. Gerencia lo ve en Códigos
      // internos; el supervisor, en «Planos y etapas».
      {
        titulo: 'Planos',
        ruta: '/diseno/planos',
        icono: DraftingCompass,
        permiso: 'diseno.codigos',
        descripcion: 'Los planos de cada unidad por código interno, con el área de producción a la que va cada uno',
        disponible: true,
      },
      {
        titulo: 'Gestión de materiales',
        ruta: '/diseno/materiales',
        icono: ListChecks,
        // La lista la carga el colaborador de Diseño, que es quien diseña (observaciones
        // de Diseño, 2026-12-02): `diseno.materiales`. El supervisor la sigue viendo y corrigiendo.
        permiso: ['diseno.codigos', 'diseno.materiales'],
        descripcion: 'Lo que lleva cada unidad según Diseño, contra lo comprado y lo salido del almacén',
        disponible: true,
      },
      {
        titulo: 'Control de etapas',
        ruta: '/diseno/etapas',
        icono: CalendarRange,
        permiso: 'diseno.codigos',
        descripcion: 'Las etapas de cada unidad con su fecha comprometida y cómo van',
        disponible: true,
      },
      // Los DXF que Diseño genera para el corte en plasma: un acceso aparte,
      // solo de Diseño y Maestranza (observaciones de Diseño, 2026-11-06; desde
      // el 2026-12-02 Producción ya no los ve). Maestranza los baja desde «Planos y etapas».
      {
        titulo: 'Archivos DXF',
        ruta: '/diseno/dxf',
        icono: FileArchive,
        permiso: 'diseno.codigos',
        lectura: 'diseno.ver_dxf',
        descripcion: 'Los DXF de cada unidad para el corte, para Maestranza',
        disponible: true,
      },
      // El catálogo chico del que Diseño elige al desglosar los materiales de
      // la orden: nombre, unidad y especificación. Sin stock ni almacén.
      {
        titulo: 'Materiales',
        ruta: '/materiales',
        icono: Boxes,
        permiso: 'diseno.planos',
        lectura: 'diseno.ver_materiales',
        descripcion: 'El catálogo del que Diseño arma el desglose',
        disponible: true,
      },
      {
        titulo: 'Informe semanal de Diseño',
        ruta: '/diseno/informe-semanal',
        icono: NotebookText,
        // Lo llena el colaborador y lo aprueba Diseño; ahí termina (migración
        // 20261001213000). Administración ya no lo recibe.
        permiso: ['diseno.planos', 'diseno.subir_pdf', 'supervision.general'],
        lectura: 'diseno.ver_informes',
        descripcion: 'Las actividades del día de los colaboradores, en el Word del formato',
        disponible: true,
      },
      // La hace cada jefe para la gente a su cargo (Diseño desde la migración
      // 20261001190000, los demás desde la 20261215100000, pedido 31 de
      // Administración), la recibe Recursos Humanos y la consulta Administración
      // (decisión del 2026-12-12). Conserva su dirección: los avisos ya
      // enviados llevan a ella.
      {
        titulo: 'Evaluación de desempeño',
        ruta: '/diseno/evaluaciones',
        icono: Award,
        permiso: ['diseno.evaluar', 'evaluaciones.evaluar', 'evaluaciones.recibir', 'evaluaciones.consultar'],
        descripcion: 'La evaluación del personal de cada área, hecha por su jefe y enviada a Recursos Humanos',
        disponible: true,
      },
    ],
  },
  // El menú va por área, en el orden del circuito de materiales: Requerimientos
  // pide → Almacén revisa el stock → Logística compra → el conductor recoge →
  // Almacén recepciona y entrega. «Atención de requerimiento» es la misma
  // bandeja para Logística y Almacén, y por eso cuelga de las dos; a ADMIN, que
  // ve el catálogo entero, le sale una vez, en Almacén, que la revisa primero.
  {
    titulo: 'Requerimientos',
    items: [
      {
        titulo: 'Requerimientos',
        ruta: '/requerimientos',
        icono: ClipboardList,
        permiso: ['requerimientos.emitir', 'requerimientos.administracion', 'requerimientos.area', 'requerimientos.ver'],
        descripcion: 'Lo que cada área necesita, con su número RQ, y por dónde va',
        disponible: true,
      },
      // El visto a lo que un RQ pide de más sobre el metrado del código (Almacén,
      // 20/11/2026: ningún RQ sin sustento técnico). Lo da Requerimientos desde
      // la migración 20261203400000 (observación de Diseño: «le corresponde a
      // Requerimientos asumir la responsabilidad de la cantidad de material que
      // solicita»); Diseño y Gerencia la consultan con `requerimientos.ver_metrado`,
      // el mismo permiso que acepta el `exigirPermiso` de la página.
      {
        titulo: 'Insumos por autorizar',
        ruta: '/requerimientos/metrado',
        icono: FileCheck2,
        permiso: ['requerimientos.autorizar_metrado', 'requerimientos.ver_metrado'],
        descripcion: 'Lo que un requerimiento pide de más sobre el metrado del código, con el sustento de quien lo pidió',
        disponible: true,
      },
      // El supervisor pide el material de cada unidad de su área desde la
      // tarjeta de la unidad (migración 20261120300000).
      {
        titulo: 'RQ por unidad',
        ruta: '/requerimientos/unidades',
        icono: LayoutList,
        permiso: 'requerimientos.area',
        descripcion: 'Las unidades de tu área, cada una con sus requerimientos, para pedir el material de cada una',
        disponible: true,
      },
      {
        titulo: 'Vehículos',
        ruta: '/vehiculos',
        icono: CarFront,
        permiso: ['vehiculos.registrar', 'vehiculos.ver'],
        descripcion: 'Ingreso y salida de vehículos de la planta, con sus fotos',
        disponible: true,
      },
      // Requerimientos pide por código interno y ve lo que se lleva gastado en
      // cada uno, sin la mano de obra (migración 20261015160000).
      {
        titulo: 'Gasto por código interno',
        ruta: '/requerimientos/gasto-por-codigo',
        icono: Coins,
        permiso: 'codigos_internos.gasto',
        descripcion: 'Lo que salió del almacén y lo que se compró para cada código interno',
        disponible: true,
      },
    ],
  },
  // Almacén: primero lo que espera por él y después su kardex. Los cuatro
  // almacenes (EPP, consumibles, accesorios y materia prima) ya no van en el
  // menú desde el 2026-10-15, a pedido de DKS: se abren desde el tablero de
  // arriba del kardex, que es el mismo kardex filtrado por `?almacen=`.
  {
    titulo: 'Almacén',
    items: [
      {
        titulo: 'Atención de requerimiento',
        ruta: '/requerimientos/atencion',
        icono: PackageCheck,
        permiso: ['almacen.recibir', 'almacen.despachar'],
        lectura: ['requerimientos.ver', 'requerimientos.administracion'],
        descripcion: 'Los RQ por revisar, por comprar, por validar y por entregar, con lo que espera por ti primero',
        disponible: true,
      },
      // Sin la OT desde el 2026-10-15 (migración 20261016110000): lo que lleva
      // cada unidad según Diseño contra lo pedido y lo salido, para tener a
      // tiempo su material. Es «Seguimiento por código» abierto en Materiales.
      {
        titulo: 'Materiales por código',
        ruta: '/seguimiento?vista=materiales',
        icono: ListChecks,
        permiso: 'codigos_internos.seguimiento',
        descripcion: 'Lo que lleva cada unidad según Diseño, contra lo pedido por RQ, lo comprado y lo salido del almacén',
        disponible: true,
      },
      {
        titulo: 'Kardex',
        ruta: '/almacen/kardex',
        icono: ListOrdered,
        permiso: 'almacen.ver',
        descripcion: 'Saldos, ingresos, egresos por unidad y conteo físico',
        disponible: true,
      },
      // El apartado que Almacén comparte (DKS, 2026-10-20): lo mismo que ven
      // Supervisión, Requerimientos y Administración antes de pedir, sin precios
      // ni movimientos. Su entrada de Supervisión, más abajo, lleva su permiso.
      {
        titulo: 'Stock en almacén',
        ruta: '/almacen/stock',
        icono: Warehouse,
        permiso: 'almacen.ver',
        descripcion: 'Lo que ven Supervisión y quien pide: cuánto hay libre de cada material y cuánto es de cada código interno',
        disponible: true,
      },
      // El inventario por familia (entrega 2 del plan del 2026-12-09): Almacén
      // ajusta a mano la cantidad de una familia y guarda los cambios juntos.
      // Gerencia lo consulta sin los mandos.
      {
        titulo: 'Inventario por familia',
        ruta: '/almacen/inventario',
        icono: Shapes,
        permiso: 'almacen.ver',
        descripcion: 'La cantidad de cada material por familia, ajustada a mano por Almacén, con cada cambio anotado',
        disponible: true,
      },
      // El stock de seguridad de lo que más rota y la compra por mayor (Almacén,
      // 20/11/2026): lo que está por debajo y cuánto pedir, con lo que ya viene.
      {
        titulo: 'Reposición de stock',
        ruta: '/almacen/reposicion',
        icono: PackagePlus,
        permiso: ['almacen.ver', 'almacen.stock'],
        descripcion: 'Lo que está bajo su stock de seguridad y cuánto comprar, con lo que ya viene en camino',
        disponible: true,
      },
      // Lo que Almacén prestó de un código a otro y su RQ de reposición (entrega 4
      // del inventario por familia, migración 20261212150000): Requerimientos
      // registra la reposición, Almacén anula lo que no llegó a ser, Gerencia consulta.
      {
        titulo: 'Préstamos entre códigos',
        ruta: '/almacen/prestamos',
        icono: Repeat,
        permiso: ['almacen.ver', 'requerimientos.validar'],
        descripcion: 'Lo que se sacó para un código de lo separado para otro, y el RQ que se lo repone al dueño',
        disponible: true,
      },
      // El CONTROL DE FACTURAS de Almacén, ya sin Excel (25/11/2026): cada OC y
      // OS del día sale sola y Almacén anota la factura y la guía que le llegan.
      {
        titulo: 'Control de compras',
        ruta: '/almacen/compras',
        // No `FileCheck2`: en el menú de Gerencia ya lo lleva «Insumos por autorizar», y dos iguales hacen dudar.
        icono: FileStack,
        // Lo anota Almacén; lo leen Contabilidad y Tesorería, como en el Excel.
        permiso: ['almacen.ver', 'adquisiciones.ver', 'tesoreria.ver_documentos'],
        descripcion: 'Cada OC y OS del día con su destino, peso y monto; la factura y la guía que llegaron',
        disponible: true,
      },
    ],
  },
  {
    titulo: 'Logística',
    items: [
      {
        titulo: 'Atención de requerimiento',
        ruta: '/requerimientos/atencion',
        icono: PackageCheck,
        permiso: 'compras.crear',
        descripcion: 'Lo que Almacén no tiene de cada RQ, para comprarlo, y en qué va',
        disponible: true,
      },
      {
        titulo: 'Órdenes de compra',
        ruta: '/compras/ordenes',
        icono: FileText,
        permiso: 'compras.crear',
        lectura: 'compras.ver',
        descripcion: 'Cada OC con su número: directas o de requerimiento, recojo y factura',
        disponible: true,
      },
      // La OC directa de un área administrativa (migración 20261204420000): lo
      // de su oficina, sin RQ. Gerencia la aprueba, Tesorería la paga y el área
      // la marca «Recibido». Cada área ve solo las suyas.
      {
        titulo: 'Mis órdenes de compra',
        ruta: '/compras/mi-area',
        icono: ShoppingBag,
        permiso: 'compras.directa_area',
        soloConElPermiso: true,
        descripcion: 'Lo que tu área compra para su oficina: Gerencia la aprueba, Tesorería la paga y tú la recibes',
        disponible: true,
      },
      // Las compras de oficina y las de planta, en dos apartados del menú de
      // Administración (observaciones de Administración, pedido 22): la misma
      // lista de RQ y de OC, cada una con su filtro puesto.
      {
        titulo: 'RQ de oficina',
        ruta: '/requerimientos?tipo=ADMINISTRACION',
        icono: ClipboardList,
        permiso: 'requerimientos.administracion',
        descripcion: 'Tus requerimientos de Administración (RQA), con su número y por dónde van',
        disponible: true,
      },
      {
        titulo: 'OC de oficina',
        ruta: '/compras/ordenes?de=oficina',
        icono: Briefcase,
        permiso: 'compras.crear',
        lectura: 'compras.ver',
        descripcion: 'Las órdenes de compra de oficina: de tu RQ y las directas de las áreas',
        disponible: true,
      },
      {
        titulo: 'Insumos de oficina',
        ruta: '/requerimientos/insumos-de-oficina',
        icono: PackageSearch,
        permiso: 'requerimientos.administracion',
        lectura: 'compras.ver',
        descripcion: 'La base de insumos de Administración, con sus códigos ADM: lo que pide el RQ de oficina',
        disponible: true,
      },
      {
        titulo: 'Proveedores de Administración',
        ruta: '/proveedores?de=oficina',
        icono: BookUser,
        permiso: 'proveedores.oficina',
        descripcion: 'Tu padrón de proveedores, aparte del de Logística',
        disponible: true,
      },
      {
        titulo: 'RQ de planta',
        ruta: '/requerimientos?tipo=OPERACION',
        icono: ClipboardCheck,
        permiso: 'requerimientos.administracion',
        descripcion: 'Los requerimientos de operación del taller, para consultar',
        disponible: true,
      },
      {
        titulo: 'OC de planta',
        ruta: '/compras/ordenes?de=planta',
        icono: Container,
        permiso: 'compras.crear',
        lectura: 'compras.ver',
        descripcion: 'Las órdenes de compra de planta que hace Logística, para consultar',
        disponible: true,
      },
      {
        titulo: 'Órdenes de servicio',
        ruta: '/compras/servicios',
        icono: Wrench,
        permiso: 'compras.crear',
        lectura: 'compras.ver',
        descripcion: 'Trabajos de terceros con su número OS, código interno, detracción, aprobación y conformidad',
        disponible: true,
      },
      // Quien aprueba es un puesto que Gerencia elige, no un permiso: si elige
      // otro, a ese puesto le llega el aviso con el enlace aunque no lo tenga
      // en el menú.
      {
        titulo: 'Aprobación de compras',
        ruta: '/compras/aprobacion',
        icono: BadgeCheck,
        permiso: ['compras.configurar_aprobacion', 'compras.crear'],
        descripcion: 'La regla de montos y las órdenes de compra y de servicio que esperan visto',
        disponible: true,
      },
      // Logística decide qué OC recoge el conductor, en qué orden y con qué
      // peso. Es de Logística y del conductor (DKS, 2026-10-20): Contabilidad
      // carga la guía de remisión desde Adquisiciones, y quien solo emite
      // compras —Administración— no la abre. Gerencia la consulta sin programar
      // desde el 2026-11-26 (`compras.ver_gestion`).
      {
        titulo: 'Gestión de compras',
        ruta: '/compras/gestion',
        icono: Route,
        permiso: 'compras.programar_recojo',
        lectura: 'compras.ver_gestion',
        descripcion: 'Qué órdenes de compra recoge el conductor, en qué orden y con qué peso',
        disponible: true,
      },
      // El conductor de Logística: lo que tiene que recoger y dejar en almacén.
      // Logística lo sigue desde la misma pantalla, que ya la acepta.
      {
        titulo: 'Recojos',
        ruta: '/recojos',
        icono: Truck,
        permiso: ['compras.recojo', 'compras.programar_recojo'],
        descripcion: 'Compras aprobadas por recoger y dejar en almacén',
        disponible: true,
      },
      // Lo ven también Almacén, Costos y Supervisión (`proveedores.ver`), pero
      // en el menú solo de quienes llevan el padrón: Logística y Contabilidad.
      // Gerencia lo tiene en su menú desde el 2026-11-25, entre las pantallas de
      // Logística que consulta, y desde el 2026-11-26 sin editarlo (migración
      // 20261126310000).
      {
        titulo: 'Proveedores',
        ruta: '/proveedores',
        icono: Building2,
        permiso: 'proveedores.editar',
        lectura: 'proveedores.ver',
        descripcion: 'El padrón del que se elige en la orden de compra',
        disponible: true,
      },
      // Logística fija el precio de lo que nunca se compró por el sistema.
      // Costos la consulta; Almacén también puede, pero no la necesita en su
      // menú. Administración ya no la ve (ver MENU_POR_PUESTO).
      {
        titulo: 'Valorización del almacén',
        ruta: '/compras/valorizacion',
        icono: Tag,
        permiso: ['almacen.valorizar', 'costos.ver'],
        descripcion: 'Precio de los consumibles y saldos sin compra',
        disponible: true,
      },
    ],
  },
  // El taller reporta: mientras la OT no está del todo en el sistema, cada
  // supervisor sube su día por código interno y sus horas van al costeo.
  {
    titulo: 'Supervisión',
    items: [
      {
        titulo: 'Reporte diario',
        ruta: '/reportes-diarios',
        icono: NotebookPen,
        permiso: ['reporte_diario.registrar', 'reporte_diario.ver'],
        descripcion: 'Trabajos del día con su avance, el personal con sus horas y fotos; Gerencia y RR. HH. lo validan',
        disponible: true,
      },
      // DKS decidió (2026-10-20) que los reportes de las unidades que entran sin
      // OT los aprueban Administración y Gerencia (migración 20261020160000).
      {
        titulo: 'Trabajos sin orden',
        ruta: '/avance/trabajos',
        icono: Hammer,
        permiso: ['produccion.aprobar_reportes', 'produccion.aprobar_sin_orden'],
        descripcion: 'Las unidades que entraron sin OT, con lo que el taller reportó de cada una, para aprobarlo u observarlo',
        disponible: true,
      },
      {
        titulo: 'Planos y etapas',
        ruta: '/planos',
        icono: DraftingCompass,
        permiso: 'codigos_internos.area',
        descripcion: 'Los planos que Diseño cargó para tu área, para marcarlos recibidos, las etapas de tu área y los DXF para el corte',
        disponible: true,
      },
      // Maestranza pidió el 2026-10-15 ver lo que Almacén tiene antes de
      // pedirlo: el stock de cada material, sin precios ni el kardex
      // (migración 20261016950000). Desde el 2026-10-20 lo ven también
      // Requerimientos y Administración, que piden por RQ (migración
      // 20261020195000), y Almacén lo tiene en su menú (entrada de arriba).
      {
        titulo: 'Stock en almacén',
        ruta: '/almacen/stock',
        icono: Warehouse,
        permiso: 'almacen.stock',
        descripcion: 'Cuánto hay libre de cada material en los cuatro almacenes, y cuánto es de cada código interno',
        disponible: true,
      },
      // Los subcontratos que Administración registró para Maestranza, Producción o
      // Acabados (migraciones 20261017100000 y 20261020180000): el supervisor de esa
      // área los ve sin montos, con su inicio, su fin y el avance que reporta.
      {
        titulo: 'Subcontratos',
        ruta: '/subcontratos/area',
        icono: Handshake,
        permiso: 'subcontratos.area',
        descripcion: 'Los trabajos de terceros para tu área, por código interno: su inicio, su fin y el avance que reportas; sin montos',
        disponible: true,
      },
      // Supervisión general sigue todas las áreas sin la OT (2026-10-15): lo que
      // Diseño lleva en cada código, en solo lectura.
      {
        titulo: 'Seguimiento por código',
        ruta: '/seguimiento',
        icono: ScanSearch,
        permiso: 'codigos_internos.seguimiento',
        descripcion: 'Cada unidad por su código interno: etapas con su avance, materiales contra lo pedido y lo salido, y planos de cada área',
        disponible: true,
      },
    ],
  },
  // Los trabajos que se le encargan a una persona de fuera, por código interno:
  // Administración los registra y sube sus recibos por honorarios, que paga
  // Tesorería (está en su grupo, con su permiso).
  {
    titulo: 'Administración',
    items: [
      {
        titulo: 'Subcontratos',
        ruta: '/subcontratos',
        icono: Handshake,
        permiso: ['subcontratos.gestionar', 'subcontratos.ver'],
        descripcion: 'Trabajos encargados a terceros por código interno, con sus recibos por honorarios y su pago',
        disponible: true,
      },
      // Los trámites (plan «El puesto de Tramitador», entrega 1, migración
      // 20261126997100): el Tramitador, del área de Administración, los
      // registra y los lleva; Gerencia y Administración los consultan, Ventas
      // solo los de una unidad, y Gerencia aprueba la anulación.
      {
        titulo: 'Trámites',
        ruta: '/tramites',
        icono: Stamp,
        permiso: ['tramites.gestionar', 'tramites.ver', 'tramites.ver_de_unidades', 'tramites.aprobar_anulacion'],
        descripcion: 'Los trámites de las unidades y de la empresa, con su número TR, su plazo y en qué van',
        disponible: true,
      },
      // La documentación de cada unidad y el reporte trimestral de PRODUCE
      // (observaciones de Administración, entrega 9, migración 20261216200000):
      // el Tramitador la lleva, Contabilidad sube la factura de Metal Work, y
      // Gerencia y Administración la consultan.
      {
        titulo: 'Documentación de unidades',
        ruta: '/tramites/documentacion',
        icono: FolderCheck,
        permiso: ['tramites.gestionar', 'tramites.ver', 'tramites.aprobar_anulacion', 'contabilidad.facturar'],
        descripcion: 'La hoja de cada unidad con su VIN, sus medidas y sus documentos: DUA, factura del chasis, certificados, tarjeta y factura de Metal Work',
        disponible: true,
      },
      // El diseño de cada código interno (migración 20261231100000): lo pone el
      // Tramitador; los demás lo ven donde ya buscan el código.
      {
        titulo: 'Diseños por código',
        ruta: '/tramites/disenos',
        icono: Images,
        permiso: 'tramites.gestionar',
        descripcion: 'El diseño de cada código interno, en una imagen o en el PDF del plano, para reconocer la unidad de un vistazo',
        disponible: true,
      },
      {
        titulo: 'Reporte PRODUCE',
        ruta: '/tramites/produce',
        icono: FileChartColumn,
        permiso: ['tramites.gestionar', 'tramites.ver', 'tramites.aprobar_anulacion', 'contabilidad.facturar'],
        descripcion: 'El reporte trimestral de fabricación y montaje para PRODUCE, en Excel o PDF',
        disponible: true,
      },
      // Los vehículos y equipos de la empresa (observaciones de Administración,
      // entrega 5, migración 20261213100000): Administración los registra con su
      // SOAT y su seguro y su venta o traspaso, Tesorería paga con su
      // comprobante, Contabilidad y Gerencia consultan.
      {
        titulo: 'Control de activos',
        ruta: '/activos',
        icono: KeyRound,
        permiso: ['activos.gestionar', 'activos.pagar', 'activos.ver'],
        descripcion: 'Los vehículos y equipos de la empresa, con su SOAT, su seguro, sus pagos y su venta o traspaso',
        disponible: true,
      },
    ],
  },
  // La factura de venta cuelga del código interno (migración 20261015124000):
  // Contabilidad registra la factura de la cotización aprobada y Tesorería la
  // cobra con su voucher. Desde el 2026-12-02 (Gerencia: «lo que tiene como
  // finanzas, por contabilidad sus cosas y por tesorería las suyas») ya no hay
  // un área «Finanzas»: son dos grupos, cada uno con lo que trabaja ese puesto.
  {
    titulo: 'Contabilidad',
    items: [
      { titulo: 'Facturación', ruta: '/contabilidad/facturacion', icono: ReceiptText, permiso: 'contabilidad.facturar', lectura: 'cotizaciones.ver_aprobadas', descripcion: 'Las cotizaciones aprobadas, por código interno: registrar su factura', disponible: true },
      // Contabilidad responde por la detracción de cada orden de servicio.
      {
        titulo: 'Órdenes de servicio',
        ruta: '/compras/servicios',
        icono: Wrench,
        permiso: 'compras.detraccion',
        descripcion: 'Si cada orden de servicio lleva detracción y de qué tipo según SUNAT',
        disponible: true,
      },
      { titulo: 'Adquisiciones', ruta: '/adquisiciones', icono: Receipt, permiso: 'adquisiciones.ver', descripcion: 'Cada OC y OS de su RQ a su pago, con sus documentos; y cada factura con sus OC', disponible: true },
      // Contabilidad emite la orden, Gerencia la aprueba y Tesorería la paga (migración 20261230601000).
      {
        titulo: 'Pago de tributos',
        ruta: '/tributos',
        icono: Percent,
        permiso: ['tributos.emitir', 'tributos.aprobar', 'tesoreria.registrar_pagos'],
        descripcion: 'La orden de pago de cada tributo: su declaración, la aprobación de Gerencia y la constancia',
        disponible: true,
      },
      // Los registra Tesorería con el comprobante de cada pago; Administración y quien ve los costos los consultan (20261212130000).
      { titulo: 'Gastos del mes', ruta: '/costos/gastos-generales', icono: Wallet, permiso: ['tesoreria.gastos_del_mes', 'costos.gastos_generales', 'costos.ver'], descripcion: 'Servicios del local y gastos de operación, con el comprobante de cada pago', disponible: true },
      // Lo que cada área gasta para trabajar y no carga a ninguna unidad (plan del
      // gasto operativo, entrega 2, migración 20261127190000): Gerencia y
      // Administración todas las áreas; el supervisor y Mantenimiento, la suya.
      {
        titulo: 'Gasto operativo',
        ruta: '/gasto-operativo',
        // No `Wallet`: es el de «Gastos del mes», que va justo arriba.
        icono: Factory,
        permiso: ['gasto_operativo.ver', 'gasto_operativo.area'],
        descripcion: 'Lo que cada área gastó para trabajar, mes por mes, sin cargarlo a ninguna carrocería',
        disponible: true,
      },
      { titulo: 'Tipo de cambio', ruta: '/tesoreria/tipo-de-cambio', icono: ArrowLeftRight, permiso: 'tesoreria.tipo_cambio', lectura: 'tesoreria.ver_tipo_cambio', descripcion: 'El cambio del dólar de cada día, para el costo en soles', disponible: true },
      // Cada carrocería con su ingreso y su ganancia, y el total de Metal Work
      // menos el gasto operativo y el de oficina (plan del gasto operativo,
      // entrega 3, migración 20261128130000). Gerencia y Contabilidad, en lectura.
      {
        titulo: 'Resultados',
        ruta: '/resultados',
        icono: TrendingUp,
        permiso: 'resultados.ver',
        descripcion: 'El ingreso y la ganancia de cada carrocería, y el total de Metal Work, por día, mes o año',
        disponible: true,
      },
    ],
  },
  // Tesorería cobra y paga: lo que Contabilidad registra, ella lo mueve con su
  // voucher, y la caja diaria es donde termina cada pago y cada cobro.
  {
    titulo: 'Tesorería',
    items: [
      { titulo: 'Cuentas por cobrar', ruta: '/tesoreria/por-cobrar', icono: HandCoins, permiso: 'tesoreria.ver_documentos', descripcion: 'Las facturas de venta por código interno, cobradas con su voucher', disponible: true },
      { titulo: 'Cuentas por pagar', ruta: '/tesoreria/por-pagar', icono: CreditCard, permiso: 'tesoreria.ver_documentos', descripcion: 'Las facturas de compra, al contado o a crédito, pagadas con su voucher', disponible: true },
      { titulo: 'Pagos de servicio', ruta: '/tesoreria/pagos-de-servicio', icono: BanknoteArrowUp, permiso: ['tesoreria.pagar_servicios', 'tesoreria.ver_documentos'], descripcion: 'Las órdenes de servicio aprobadas, pagadas al proveedor con su voucher', disponible: true },
      // La paga Tesorería; la arma RR. HH. (está también en su grupo, con su permiso).
      { titulo: 'Planilla diaria', ruta: '/planilla-diaria', icono: Banknote, permiso: 'planilla_diaria.pagar', descripcion: 'Pagar a cada persona a su cuenta, con comprobante y boleta', disponible: true },
      // Los registra RR. HH. en «Pagos de la oficina» y los deposita Tesorería: cuánto gana cada
      // persona lo leen solo ellos dos, y Gerencia no la abre (migración 20270124100000).
      { titulo: 'Sueldos de la oficina', ruta: '/tesoreria/sueldos-oficina', icono: Coins, permiso: 'tesoreria.registrar_pagos', descripcion: 'Depositar el sueldo de cada persona de la oficina a su cuenta', disponible: true },
      // Los sube Administración contra cada subcontrato; Contabilidad los consulta por la retención.
      {
        titulo: 'Recibos por honorarios',
        ruta: '/tesoreria/recibos-por-honorarios',
        icono: ScrollText,
        // Y los del personal de la casa, ya aprobados por Gerencia (pedido 14), con `tesoreria.registrar_pagos`.
        permiso: ['subcontratos.pagar', 'subcontratos.ver', 'tesoreria.registrar_pagos'],
        descripcion: 'Pagar los recibos de los subcontratos y del personal de la casa a su cuenta, con su voucher',
        disponible: true,
      },
      // Donde termina cada pago y cada cobro: el saldo de cada cuenta día por día,
      // con el cierre contra el estado de cuenta (migración 20261017200000).
      {
        titulo: 'Caja diaria',
        ruta: '/tesoreria/caja-diaria',
        icono: Landmark,
        permiso: 'tesoreria.caja',
        lectura: 'tesoreria.ver_caja',
        descripcion: 'El saldo de cada cuenta día por día: ingresos, egresos y el cierre contra el estado de cuenta',
        disponible: true,
      },
    ],
  },
  // Recursos Humanos lleva la ficha del personal y su horario; la portería, con
  // una subcuenta de RR. HH., marca la asistencia desde el celular y de ahí
  // salen las tardanzas, que descuentan cada tres en el mes. Los permisos que
  // pide la gente se registran aquí y se justifican con sus horas extras
  // reservadas. Las planillas son suyas también: antes colgaban de Finanzas
  // con el nombre del área, y en el menú de RR. HH. se leía «Recursos
  // Humanos» dentro de «Recursos Humanos».
  {
    titulo: 'Recursos Humanos',
    items: [
      { titulo: 'Personal', ruta: '/rrhh/personal', icono: Contact, permiso: ['rrhh.personal', 'asistencia.ver'], descripcion: 'La ficha de cada persona: datos, cuenta de pago y horario', disponible: true },
      { titulo: 'DNI de las cuentas', ruta: '/rrhh/cuentas', icono: IdCard, permiso: 'rrhh.personal', descripcion: 'El DNI de cada cuenta del sistema', disponible: true },
      { titulo: 'Asistencia', ruta: '/rrhh/asistencia', icono: ClipboardCheck, permiso: ['asistencia.marcar', 'asistencia.ver'], descripcion: 'Ingreso y salida de cada persona, marcados en portería', disponible: true },
      { titulo: 'Tardanzas', ruta: '/rrhh/tardanzas', icono: Clock, permiso: ['asistencia.ver', 'rrhh.personal'], descripcion: 'Tardanzas del mes: cada tres, un descuento del sueldo', disponible: true },
      { titulo: 'Permisos', ruta: '/rrhh/permisos', icono: CalendarClock, permiso: ['rrhh.permisos', 'asistencia.ver'], descripcion: 'Las horas de permiso de cada persona: se justifican con sus horas extras, o se descuentan o reportan', disponible: true },
      { titulo: 'Tiempos de entrega', ruta: '/rrhh/tiempos-de-entrega', icono: Timer, permiso: 'rrhh.tiempos_entrega', descripcion: 'Cada código interno sin entregar, con sus etapas, sus fechas y su semáforo', disponible: true },
      { titulo: 'Horas extras', ruta: '/rrhh/horas-extras', icono: ClockAlert, permiso: ['planilla_diaria.preparar', 'planilla_diaria.ver'], descripcion: 'Lo que pasa de 8 horas al día: pagarlo o reservarlo', disponible: true },
      { titulo: 'Planilla diaria', ruta: '/planilla-diaria', icono: Banknote, permiso: ['planilla_diaria.preparar', 'planilla_diaria.ver'], descripcion: 'Las horas validadas que se pagan, enviadas a Tesorería', disponible: true },
      // Lo que confirma el contador (el domingo trabajado, quien faltó, quien entra a mitad de mes): lo cambia
      // RR. HH. con su fecha (StudioGRCI, 2026-12-23; migración 20270126100000); Gerencia lo consulta.
      { titulo: 'Reglas de la planilla', ruta: '/rrhh/reglas-de-la-planilla', icono: Scale, permiso: ['planilla_diaria.reglas', 'planilla_diaria.ver'], descripcion: 'Cómo se paga el domingo trabajado, el de quien faltó y el mes de quien entra a mitad de mes', disponible: true },
      { titulo: 'Costeo por código', ruta: '/rrhh/costeo', icono: Calculator, permiso: 'rrhh.personal', descripcion: 'Horas de cada persona por código interno y lo que cuestan', disponible: true },
      { titulo: 'Pagos de la oficina', ruta: '/rrhh/pagos-oficina', icono: Wallet, permiso: 'rrhh.personal', descripcion: 'Lo que se le paga a cada persona de la oficina, semana, quincena o mes', disponible: true },
      // Quien cobra con recibo por honorarios y monto fijo (pedido 14 de Administración,
      // migración 20261214200000): RR. HH. lo carga, Gerencia lo aprueba, Tesorería paga.
      { titulo: 'Recibos del personal', ruta: '/rrhh/recibos-por-honorarios', icono: FileUser, permiso: ['rrhh.personal', 'rrhh.aprobar_rxh', 'rrhh.ver_rxh', 'contabilidad.cargar_rxh'], descripcion: 'El recibo por honorarios de quien lo emite, con su monto fijo: cargarlo, aprobarlo y ver si se pagó', disponible: true },
      // Los soldadores y demás oficios que el taller contrata por fuera para producción
      // (StudioGRCI, 2026-12-01, migración 20261201500000): RR. HH. los registra por
      // código interno y área y sube sus recibos; Producción reporta su avance.
      { titulo: 'Subcontratos', ruta: '/rrhh/subcontratos', icono: Handshake, permiso: 'subcontratos.mano_obra', descripcion: 'Soldadores y demás oficios contratados por fuera: su padrón, su subcontrato por código interno y área, su avance y sus recibos', disponible: true },
      { titulo: 'Observaciones', ruta: '/rrhh/observaciones', icono: MessageSquareWarning, permiso: ['rrhh.personal', 'asistencia.ver'], descripcion: 'Observaciones, amonestaciones y suspensiones del personal', disponible: true },
      // Los indicadores de tardanzas, permisos y faltas sin justificar por área y persona
      // (pedido 34 de Administración, 2026-12-12): lo leen quienes ven la asistencia.
      { titulo: 'Indicadores del personal', ruta: '/rrhh/indicadores', icono: ChartColumn, permiso: ['rrhh.personal', 'asistencia.ver'], descripcion: 'Tardanzas, permisos y faltas sin justificar por área y por persona, del mes o del año', disponible: true },
      // Las funciones (MOF) y los objetivos mensuales de cada área (informes mensuales,
      // entrega 1, migración 20261201200000): los registra RR. HH.; Gerencia consulta.
      { titulo: 'Funciones y objetivos', ruta: '/rrhh/objetivos', icono: Target, permiso: ['rrhh.objetivos', 'rrhh.objetivos_ver'], descripcion: 'Lo que cada área hace según el MOF y los objetivos que mide cada mes', disponible: true },
      // El informe mensual que envía el jefe de cada área (entrega 2, migración 20261201400000).
      { titulo: 'Informes del mes', ruta: '/rrhh/informes', icono: FileChartColumnIncreasing, permiso: ['rrhh.objetivos', 'rrhh.objetivos_ver'], descripcion: 'El informe de logro de objetivos de cada área, mes por mes', disponible: true },
      { titulo: 'Planillas', ruta: '/rrhh', icono: UserCog, permiso: 'rrhh.ver_planillas', descripcion: 'Planillas del mes y su distribución por unidad', disponible: true },
    ],
  },
  // SSOMA lleva los reportes de seguridad (Plan 15, migración 20261125150100):
  // los ve enteros, con quién reportó; Gerencia los consulta. La misma pantalla
  // está otra vez en «Reportar», sin permiso: ahí reporta cualquier puesto y ve
  // los suyos. Vale la primera que la persona puede ver.
  {
    titulo: 'SSOMA',
    items: [
      {
        titulo: 'Reportes de seguridad',
        ruta: '/ssoma',
        icono: ShieldCheck,
        permiso: ['ssoma.gestionar', 'ssoma.ver'],
        descripcion: 'Cada accidente, incidente o condición insegura reportada, con su número y cómo va',
        disponible: true,
      },
      // Plan 15.3: las charlas y las inducciones, con quién no asistió en el mes.
      {
        titulo: 'Charlas e inducciones',
        ruta: '/ssoma/charlas',
        icono: Presentation,
        permiso: ['ssoma.gestionar', 'ssoma.ver'],
        descripcion: 'Cada charla de seguridad e inducción, con su foto y quiénes asistieron; quién no asistió en el mes',
        disponible: true,
      },
      // Plan 15.4: las inspecciones con lista de verificación por área; de cada hallazgo sale su acción correctiva.
      {
        titulo: 'Inspecciones de seguridad',
        ruta: '/ssoma/inspecciones',
        icono: HardHat,
        permiso: ['ssoma.gestionar', 'ssoma.ver'],
        descripcion: 'Cuándo se inspeccionó cada área, qué se encontró y cómo van las acciones que salieron de ahí',
        disponible: true,
      },
      // Plan 15.5: a quién le tocó cada equipo de protección que salió de Almacén y cuándo se renueva.
      {
        titulo: 'EPP por persona',
        ruta: '/ssoma/epp',
        icono: Glasses,
        permiso: ['ssoma.gestionar', 'ssoma.ver'],
        descripcion: 'A quién se le entregó cada equipo de protección que salió de Almacén y cuándo le toca renovarlo',
        disponible: true,
      },
    ],
  },
  // Calidad inspecciona por código interno y etapa (plan «Las demás áreas», A.1,
  // migración 20261126700000): la lleva Calidad y Gerencia la consulta. La
  // misma pantalla va otra vez sin permiso para el área que recibe lo
  // observado: ve solo lo suyo (lo decide la base) y lo marca corregido.
  {
    titulo: 'Calidad',
    items: [
      {
        titulo: 'Inspecciones de calidad',
        ruta: '/calidad',
        icono: SearchCheck,
        permiso: ['calidad.inspeccionar', 'calidad.ver'],
        descripcion: 'Cada etapa revisada por código interno, lo no conforme y cómo va su corrección',
        disponible: true,
      },
      {
        titulo: 'Observaciones de calidad',
        ruta: '/calidad',
        icono: SearchCheck,
        descripcion: 'Lo que Calidad observó en el trabajo de tu área, para corregirlo',
        disponible: true,
      },
    ],
  },
  // El padrón de equipos de la planta (Plan 16). Lo lleva Mantenimiento; Almacén
  // entra a anotar quién tiene cada equipo. Gerencia lo consulta desde su
  // grupo Almacén (2026-11-26).
  {
    titulo: 'Mantenimiento',
    items: [
      // El mantenimiento de las unidades de los clientes (plan «Las demás
      // áreas», A.3): las OT de mantenimiento, sin montos, para el puesto que
      // hace el trabajo. Gerencia las consulta en Órdenes de trabajo.
      {
        titulo: 'OT de mantenimiento',
        ruta: '/mantenimiento',
        // No la llave (Órdenes de servicio) ni el taladro (Equipos).
        icono: Cog,
        permiso: 'mantenimiento.ots',
        descripcion: 'Las órdenes de mantenimiento de las unidades de los clientes: qué hay que hacer, su RQ y su reporte',
        disponible: true,
      },
      {
        titulo: 'Equipos',
        ruta: '/equipos',
        // No la llave: es la de Órdenes de servicio, y Gerencia ve las dos.
        icono: Drill,
        permiso: ['equipos.gestionar', 'equipos.asignar', 'equipos.ver'],
        descripcion: 'El padrón de máquinas y herramientas de la planta',
        disponible: true,
      },
      // Los reportes de avería (Plan 16.2): Mantenimiento los atiende y Gerencia
      // los consulta, todos. La misma pantalla está otra vez en «Reportar», sin
      // permiso: ahí reporta cualquier puesto y ve los suyos y los de su área.
      {
        titulo: 'Averías',
        ruta: '/averias',
        icono: TriangleAlert,
        permiso: ['averias.atender', 'averias.ver'],
        descripcion: 'Cada avería o posible avería reportada, con su número y cómo va',
        disponible: true,
      },
    ],
  },
  {
    titulo: 'Administración del sistema',
    items: [
      {
        titulo: 'Personal',
        ruta: '/personal',
        icono: UserCog,
        permiso: ['usuarios.gestionar', 'usuarios.ver'],
        descripcion: 'Altas, puestos y accesos',
        disponible: true,
      },
      {
        titulo: 'Configuración',
        ruta: '/configuracion',
        icono: Settings,
        permiso: 'configuracion.ver',
        descripcion: 'Calendario laboral y catálogos del taller',
        disponible: true,
      },
      // Cada regla entre áreas con su modo, sus días y su historial (plan de
      // áreas conectadas pero independientes, entrega 7). La cambia solo quien
      // administra el sistema; Gerencia la consulta desde «Entre áreas».
      {
        titulo: 'Reglas entre áreas',
        ruta: '/configuracion/reglas-entre-areas',
        icono: SlidersHorizontal,
        permiso: PERMISO_ENTRE_AREAS,
        descripcion: 'Qué frena, qué espera y qué avisa entre áreas, con su historial',
        disponible: true,
      },
    ],
  },
  // Lo que reporta cualquier puesto, sin permiso: va al final del menú de todos
  // (`RUTAS_PARA_TODOS`). Reportar un incidente o una avería no puede depender
  // de un permiso.
  {
    titulo: 'Reportar',
    items: [
      // El jefe de cada área presenta aquí su informe mensual (entrega 2 de los
      // informes mensuales). No es de un puesto sino de quien es responsable de
      // un área: lo ve quien lo es, también si es el administrador, y nadie más.
      {
        titulo: 'Mi informe mensual',
        ruta: '/mi-informe',
        icono: ClipboardPenLine,
        permiso: JEFE_DE_AREA,
        soloConElPermiso: true,
        descripcion: 'El logro de los objetivos y funciones de tu área en el mes, para Recursos Humanos',
        disponible: true,
      },
      {
        titulo: 'Reportar incidente',
        ruta: '/ssoma',
        icono: ShieldAlert,
        descripcion: 'Un accidente, un incidente o algo inseguro que viste: le llega a SSOMA al instante',
        disponible: true,
      },
      {
        titulo: 'Reportar avería',
        ruta: '/averias',
        icono: TriangleAlert,
        descripcion: 'Una máquina o herramienta que falla o está por fallar: le llega a Mantenimiento al instante',
        disponible: true,
      },
    ],
  },
] as const satisfies readonly GrupoNavegacion[]

/** El catálogo tal cual, para recorrerlo sin los tipos literales de `as const`. */
const GRUPOS: readonly GrupoNavegacion[] = NAVEGACION
const CATALOGO: readonly ItemNavegacion[] = GRUPOS.flatMap((g) => g.items)

/** Las rutas que el catálogo conoce: un menú que nombre otra no compila. */
type RutaDeModulo = (typeof NAVEGACION)[number]['items'][number]['ruta']

type MenuDePuesto = {
  /** Lo que va arriba de todo, junto al dashboard y en su mismo grupo. */
  principal?: readonly RutaDeModulo[]
  grupos: readonly {
    titulo: string
    rutas: readonly RutaDeModulo[]
    pliegue?: Pliegue
    /** Lo que el puesto solo consulta (ver `GrupoNavegacion.consulta`). */
    consulta?: boolean
  }[]
  /** Las pestañas de abajo en el teléfono, en orden: van las cuatro primeras que la persona ve. */
  telefono: readonly RutaDeModulo[]
  /**
   * Las pantallas de un grupo de consulta que sí son del puesto: van en «Tus
   * módulos» y le cuentan pendientes y cifras como su trabajo.
   */
  alInicio?: readonly RutaDeModulo[]
}

/**
 * El menú de cada puesto, por importancia: arriba lo que espera por él cada
 * día (lo que, si no lo hace, traba a otra área), en el orden en que lo
 * trabaja; después lo que lleva o registra sin apuro; al final lo que solo
 * consulta. El dashboard va siempre arriba. Un puesto con muchas pantallas las
 * reparte en grupos con nombre, para no leer una lista de diez.
 *
 * Salió de entrar con cada cuenta de producción el 2026-10-14. Hasta entonces
 * el menú era el catálogo filtrado por permiso, y cada permiso de lectura
 * colgaba una pantalla ajena bajo el nombre del área que la lleva: a
 * Requerimientos le salían los cuatro almacenes de Almacén y «Logística ›
 * Valorización», a Contabilidad «Logística › Proveedores». En el teléfono las
 * pestañas salían de un mismo orden para todos, y a Requerimientos le tocaban
 * Kardex, Gastos y Precios en vez de su lista de RQ.
 *
 * Cada entrada se sigue mostrando solo si el permiso del catálogo la deja ver:
 * si la base le quita el permiso a un puesto, la entrada desaparece en lugar de
 * llevar a «Sin permiso». Y el menú no es el límite de acceso: lo que un puesto
 * no tiene aquí lo abre por su dirección si su permiso lo deja, y lo que su
 * permiso no deja lo rechazan la pantalla y el RLS.
 *
 * **Pantalla nueva: sumarla aquí al menú del puesto que la usa.** No entra
 * sola; solo ADMIN y los puestos sin menú propio ven el catálogo completo.
 */
const MENU_POR_PUESTO: Record<string, MenuDePuesto> = {
  // El circuito del requerimiento: Requerimientos pide → Almacén revisa el
  // stock → Logística compra → Gerencia aprueba → el conductor recoge →
  // Almacén recepciona y entrega → Supervisión lo recoge.
  // Desde el 2026-10-15 ya no ve el kardex, los gastos del mes ni la
  // valorización del almacén (la base le quitó almacen.ver y costos.ver): ve lo
  // gastado en cada código interno. Sin la OT desde el 2026-10-15: la ficha de
  // ingreso y salida del vehículo y la revisión de Tesorería para la salida van
  // en Vehículos. Desde el 2026-10-20 consulta el stock de Almacén antes de
  // pedir (migración 20261020195000): primero en «Consultas» y, en el
  // teléfono, junto a sus RQ, en lugar del dashboard.
  // Desde el 2026-12-03 da el visto a lo que un RQ pide de más sobre el metrado
  // (migración 20261203400000): «Insumos por autorizar» va junto a sus RQ, y en
  // el teléfono toma la pestaña del gasto por código, que es de consulta y
  // sigue en «Más».
  REQUERIMIENTOS: {
    grupos: [
      { titulo: 'Requerimientos', rutas: ['/requerimientos', '/requerimientos/metrado', '/almacen/prestamos', '/vehiculos'] },
      { titulo: 'Consultas', rutas: ['/almacen/stock', '/requerimientos/gasto-por-codigo'] },
    ],
    telefono: ['/requerimientos', '/requerimientos/metrado', '/almacen/stock', '/vehiculos'],
  },
  // Trabaja los RQ desde su bandeja de atención, no desde la lista de
  // Requerimientos, aunque `requerimientos.ver` le deje leerla. Sin la OT desde
  // el 2026-10-15: lo que lleva cada unidad lo ve por código, para tenerlo a
  // tiempo. Aparte, el kardex: sus cuatro almacenes se abren desde su tablero,
  // no desde el menú (2026-10-15). Después del kardex, el stock que comparte
  // con Supervisión y con quien pide (DKS, 2026-10-20).
  ALMACENERO: {
    grupos: [
      { titulo: 'Por atender', rutas: ['/requerimientos/atencion', '/seguimiento?vista=materiales'] },
      // Al final, el padrón de equipos: Almacén entrega la herramienta y anota
      // ahí quién se la lleva (Plan 16.1).
      // Y lo que Calidad le observe a Almacén (A.1), para marcarlo corregido.
      { titulo: 'Almacén', rutas: ['/almacen/kardex', '/almacen/inventario', '/almacen/prestamos', '/almacen/compras', '/almacen/reposicion', '/almacen/stock', '/equipos', '/calidad'] },
    ],
    telefono: ['/requerimientos/atencion', '/seguimiento?vista=materiales', '/almacen/kardex', '/'],
  },
  // En el orden que DKS fijó el 2026-10-15: después del dashboard, la atención
  // del RQ sin stock, la gestión de compras (qué recoge el conductor, en qué
  // orden y con qué peso) y las órdenes de compra y de servicio. Lo demás lo
  // consulta. «Recojos» la abre por su dirección: la gestión ya muestra todo lo
  // que el conductor lleva. Sin «Compras agrupadas» desde el 2026-10-15: eran
  // las compras por OT, y la OT ya no se usa.
  COMPRADOR: {
    grupos: [
      {
        titulo: 'Logística',
        rutas: ['/requerimientos/atencion', '/almacen/reposicion', '/compras/gestion', '/compras/ordenes', '/compras/servicios'],
      },
      // Las tres que DKS nombró el 2026-10-15, en su orden. Adquisiciones, en
      // lectura: qué OC ya tienen su factura y si calza. «Aprobación de
      // compras» sale del menú: el visto de cada OC se ve en Órdenes de compra.
      { titulo: 'Consultas', rutas: ['/adquisiciones', '/proveedores', '/compras/valorizacion'] },
      // La evaluación de la gente de Logística y Almacén (pedido 31 de Administración).
      { titulo: 'Personal de su área', rutas: ['/diseno/evaluaciones'] },
    ],
    telefono: ['/requerimientos/atencion', '/compras/gestion', '/compras/ordenes', '/compras/servicios'],
  },
  CONDUCTOR: {
    grupos: [{ titulo: 'Logística', rutas: ['/recojos'] }],
    telefono: ['/recojos', '/'],
  },
  // Como lo pidió Gerencia el 2026-10-15: Códigos internos va segundo, justo
  // después del dashboard (el código es el centro de todo lo que se hace para
  // una unidad; la OT ya no está). Después lo que espera su visto, en el orden
  // del circuito, siempre abierto.
  // Desde el 2026-11-25 ve además todas las pantallas que su permiso le deja
  // leer, por área y en el orden del circuito (StudioGRCI: «en gerencia
  // general verdad quieren ver todo todas las pantallas aunque sean
  // diferentes en slide bar»). Las consulta
  // sin registrar: Gerencia consulta y aprueba (migraciones 20261020206000 y
  // 20261126310000, que le abrió once más en lectura y le quitó editar
  // proveedores). Lo de las áreas no es su trabajo (`consulta`): no le cuenta
  // pendientes, cifras ni el bloque de OT, y no va en «Tus módulos», salvo las
  // cinco que ya consultaba desde su menú antes (`alInicio`). No ve los datos
  // reservados del personal (planillas, costeo, pagos de la oficina, DNI), las
  // evaluaciones de desempeño de los demás (solo las de los jefes a su cargo,
  // desde el 2026-12-12) ni la administración del sistema, ni las pantallas
  // de trabajo de un solo puesto o área que repiten lo que ya ve de todas
  // (los planos, materiales y etapas de Diseño, Planos y etapas, Subcontratos
  // del área, RQ por unidad y Recojos).
  GERENTE: {
    // Los resultados, junto a los códigos internos: cada carrocería con su ganancia
    // y el total de la empresa (DKS, 2026-11-27).
    // «Entre áreas» (2026-12-16), con ellos: qué espera a cada área y hace cuánto.
    // Con esta entrada el menú sumaba 34 px (676 de 635 a 760 px de alto). Para que
    // entre, dos cabeceras plegadas seguidas van sin el aire de entre grupos y el
    // menú del monitor lleva 4 px de borde arriba y abajo (eran 8): queda en 632,
    // y por primera vez entra entero (en main medía 642).
    principal: ['/codigos-internos', '/resultados', '/entre-areas'],
    grupos: [
      {
        titulo: 'Por aprobar',
        pliegue: 'fijo',
        // Las OT por aprobar (`ordenes.aprobar`, solo Gerencia) van aquí y no en
        // Administración, que es de consulta y no cuenta pendientes: su globo no
        // las contaba (StudioGRCI, 2026-11-26).
        rutas: ['/por-decidir', '/cotizaciones/pdf', '/ordenes', '/compras/aprobacion', '/reportes-diarios', '/avance/trabajos'],
      },
      // Los reclamos de garantía (A.2), en consulta, con lo demás de Ventas.
      { titulo: 'Ventas', consulta: true, rutas: ['/clientes', '/unidades', '/carrocerias', '/garantias'] },
      {
        titulo: 'Diseño e Ingeniería',
        consulta: true,
        rutas: ['/seguimiento', '/materiales', '/diseno/informe-semanal', '/diseno/dxf'],
      },
      // «Insumos por autorizar» va con Requerimientos, que da ese visto desde el 2026-12-03.
      // La base de insumos de oficina de Administración, para consultarla (pedido 24).
      {
        titulo: 'Requerimientos',
        consulta: true,
        rutas: ['/requerimientos', '/requerimientos/metrado', '/vehiculos', '/requerimientos/gasto-por-codigo', '/requerimientos/insumos-de-oficina'],
      },
      {
        titulo: 'Almacén',
        consulta: true,
        rutas: [
          '/requerimientos/atencion',
          '/almacen/kardex',
          '/almacen/inventario',
          '/almacen/prestamos',
          '/almacen/compras',
          '/almacen/stock',
          '/seguimiento?vista=materiales',
          '/almacen/reposicion',
          '/equipos',
          // Las averías que reporta la gente (Plan 16.2), junto a sus equipos:
          // las consulta, sin anular. Van aquí y no en un grupo «Mantenimiento»
          // propio porque su cabecera no entraba en un monitor con la OT por
          // aprobar en «Por aprobar» (648 de 635 px, 2026-11-26).
          '/averias',
        ],
      },
      {
        titulo: 'Logística',
        consulta: true,
        rutas: ['/compras/ordenes', '/compras/servicios', '/compras/gestion', '/proveedores', '/compras/valorizacion'],
      },
      // Los trámites (plan «El puesto de Tramitador»), en consulta: aprueba su
      // anulación, y por eso le cuentan como suyos (`alInicio`).
      // El control de activos, con los vencimientos de SOAT y seguro (pedido 18 de Administración).
      // La documentación de las unidades y el reporte PRODUCE (entrega 9), junto a los trámites.
      { titulo: 'Administración', consulta: true, rutas: ['/subcontratos', '/tramites', '/tramites/documentacion', '/tramites/produce', '/activos'] },
      // «Finanzas» se partió el 2026-12-02 (Gerencia): cada puesto con lo suyo.
      // Gerencia los consulta, sin registrar. Gastos del mes y Gasto operativo van en
      // Contabilidad aunque ese puesto no las abre (las lleva Administración): Gerencia
      // las tenía en Finanzas y no son de Tesorería; lo confirma DKS en el PR.
      // Con este grupo más el menú sumaba 32 px (682 de 635 a 760 px de alto); para
      // que entre, la cabecera plegada mide 24 px con ratón (era 28; con el dedo, 44):
      // queda en 642, por debajo de los 650 que ya medía en main.
      {
        titulo: 'Contabilidad',
        consulta: true,
        // Los tributos los aprueba: por eso le cuentan como suyos (`alInicio`).
        rutas: ['/adquisiciones', '/contabilidad/facturacion', '/tributos', '/tesoreria/tipo-de-cambio', '/costos/gastos-generales', '/gasto-operativo'],
      },
      {
        titulo: 'Tesorería',
        consulta: true,
        rutas: [
          '/tesoreria/por-cobrar',
          '/tesoreria/por-pagar',
          '/tesoreria/pagos-de-servicio',
          '/tesoreria/recibos-por-honorarios',
          '/tesoreria/caja-diaria',
        ],
      },
      {
        titulo: 'Recursos Humanos',
        consulta: true,
        rutas: [
          '/rrhh/personal',
          '/rrhh/asistencia',
          '/rrhh/tardanzas',
          '/rrhh/permisos',
          '/rrhh/horas-extras',
          '/planilla-diaria',
          '/rrhh/reglas-de-la-planilla',
          // Los recibos por honorarios del personal: los aprueba (pedido 14); su globo también sale en «Por decidir».
          '/rrhh/recibos-por-honorarios',
          '/rrhh/observaciones',
          '/rrhh/indicadores',
          // La de los jefes a su cargo, que hace y envía a RR. HH. (pedido 31, decisión del 2026-12-12).
          '/diseno/evaluaciones',
          '/rrhh/tiempos-de-entrega',
          // Las funciones y objetivos de cada área y sus informes del mes (informes mensuales), en consulta.
          '/rrhh/objetivos',
          '/rrhh/informes',
        ],
      },
      // Los reportes de seguridad, las charlas (Plan 15) y las inspecciones de calidad (A.1),
      // en consulta: no registra ni anula. Van en un mismo grupo porque un grupo
      // más no entra en un monitor de 1440 × 760 (ver Almacén, con Averías).
      { titulo: 'SSOMA y Calidad', consulta: true, rutas: ['/ssoma', '/ssoma/charlas', '/ssoma/inspecciones', '/ssoma/epp', '/calidad'] },
    ],
    // «Por decidir» en lugar de «Aprobar»: lo eligió DKS el 2026-11-26 (plan 12, entrega 12.1).
    telefono: ['/codigos-internos', '/cotizaciones/pdf', '/por-decidir', '/reportes-diarios'],
    // Lo que consultaba desde su menú antes del 2026-11-25 sigue en su inicio. Los
    // subcontratos, porque aprueba el costo de la mano de obra (pedido 13, D4).
    // Los recibos por honorarios del personal, porque los aprueba (pedido 14): sin esto su globo no contaba.
    alInicio: [
      '/rrhh/tiempos-de-entrega',
      '/adquisiciones',
      '/tesoreria/por-cobrar',
      '/tesoreria/por-pagar',
      '/costos/gastos-generales',
      '/tramites',
      '/subcontratos',
      '/rrhh/recibos-por-honorarios',
      '/tributos',
    ],
  },
  // Cerrado desde #28, como lo estuvo Gerencia hasta el 2026-11-25.
  // Primero Adquisiciones y después la caja diaria, con la que abre y cierra
  // cada día (DKS, 2026-10-20). Después Cuentas por cobrar, Cuentas por pagar y
  // Pagos de servicio, en el orden en que Gerencia las nombró el 2026-10-14, y
  // los otros pagos que esperan por ella (los recibos por honorarios de los
  // subcontratos y la planilla diaria). El tipo de cambio ya no: lo registra
  // Contabilidad (2026-10-20). Consulta la cotización aprobada; la OT ya no
  // (2026-10-15).
  TESORERIA: {
    grupos: [
      {
        titulo: 'Tesorería',
        rutas: [
          '/adquisiciones',
          '/tesoreria/caja-diaria',
          '/tesoreria/por-cobrar',
          '/tesoreria/por-pagar',
          '/tesoreria/pagos-de-servicio',
          '/tesoreria/recibos-por-honorarios',
          // Los tributos que Gerencia aprobó, con su constancia (2026-12-22).
          '/tributos',
          // Los pagos del local y de la operación, con su comprobante (pedido 15 de Administración).
          '/costos/gastos-generales',
          // El SOAT, el seguro y la notaría de los activos, con su comprobante (pedido 18).
          '/activos',
          '/planilla-diaria',
          '/tesoreria/sueldos-oficina',
        ],
      },
      { titulo: 'Consultas', rutas: ['/cotizaciones/pdf', '/almacen/compras'] },
    ],
    // En el teléfono, en el mismo orden; los pagos de servicio pasan a «Más» (2026-10-17).
    telefono: ['/adquisiciones', '/tesoreria/caja-diaria', '/tesoreria/por-cobrar', '/tesoreria/por-pagar'],
  },
  // Primero Adquisiciones, lo que entra de Logística por factura, y encima de
  // la facturación (DKS, 2026-10-20). Después la detracción de las órdenes de
  // servicio; la guía de remisión de cada OC que recoge el conductor la carga
  // en Adquisiciones, en la fila de la OC (la Gestión de compras ya no es suya:
  // es de Logística y el conductor, 2026-10-20). El kardex lo consulta en
  // lectura: ingresos con su guía, atenciones y egresos. Proveedores y el tipo
  // de cambio —que registra ella— van en Consultas. Sin la cotización (la abre
  // desde su factura en Facturación) ni los requerimientos, que no son de su
  // trabajo (2026-10-20).
  CONTABILIDAD: {
    grupos: [
      {
        titulo: 'Contabilidad',
        // Lo de su oficina, al final: se compra de vez en cuando (migración 20261204420000).
        // Tras la facturación, la documentación de las unidades: sube su factura de Metal Work (entrega 9).
        // El recibo por honorarios que RR. HH. no cargó, del personal y de mano de obra, lo carga ella (migración 20261227700000).
        rutas: [
          '/adquisiciones',
          '/contabilidad/facturacion',
          // La orden de pago de cada tributo que declara (2026-12-22).
          '/tributos',
          '/tramites/documentacion',
          '/compras/servicios',
          '/rrhh/recibos-por-honorarios',
          '/subcontratos',
          '/compras/mi-area',
          // El tipo de cambio lo registra cada día: con su trabajo, a la vista. Vivía en Consultas, que
          // se dejaba abierto por él; con las dos entradas de los recibos el menú ya no entraba a 760 px.
          '/tesoreria/tipo-de-cambio',
        ],
      },
      // Los recibos por honorarios, por la retención de cuarta categoría que declara cada mes.
      {
        titulo: 'Consultas',
        // Los activos de la empresa, con sus pagos y los documentos notariales de su venta (pedido 18).
        rutas: ['/resultados', '/almacen/kardex', '/almacen/compras', '/tesoreria/recibos-por-honorarios', '/proveedores', '/activos'],
      },
    ],
    telefono: ['/adquisiciones', '/contabilidad/facturacion', '/compras/servicios', '/almacen/kardex'],
  },
  // Unidades y Carrocerías las lleva Diseño e Ingeniería (pedido de la
  // empresa, 2026-10-01). Configuración la alcanza por `configuracion.ver`,
  // pero es del administrador del sistema.
  // Desde el 2026-10-15 su trabajo va por código interno: los planos de cada
  // área, la lista de materiales y las etapas, primero. Después la OT, que la
  // ve solo Diseño, y el informe de su equipo; luego los catálogos que
  // mantiene. La evaluación es de cada cierto tiempo: al final de su grupo.
  // Del 2026-11-20 al 2026-12-03 daba el visto a lo que un RQ pide de más sobre
  // el metrado, arriba de todo. Ese visto pasó a Requerimientos (migración
  // 20261203400000): Diseño lo consulta, en «Consultas», y las etapas vuelven
  // a su pestaña del teléfono.
  DISENO: {
    grupos: [
      { titulo: 'Por código interno', rutas: ['/diseno/planos', '/diseno/materiales', '/diseno/etapas', '/diseno/dxf'] },
      // Al final, lo que Calidad le observa a la etapa de diseño (A.1): lo marca corregido.
      { titulo: 'Diseño e Ingeniería', rutas: ['/ordenes', '/diseno/informe-semanal', '/diseno/evaluaciones', '/calidad'] },
      // Nace plegado desde el 2026-11-26: con «Reportar» al final, el menú de
      // Diseño no entraba a 760 px. Los catálogos se tocan poco y se abre solo
      // si la pantalla que se abre está dentro.
      // El de materiales se sumó el 2026-11-26 (A.2): con las observaciones de
      // Calidad (A.1) el menú volvió a pasar de 760 px, y también es un catálogo.
      { titulo: 'Catálogos', pliegue: 'plegado', rutas: ['/materiales', '/carrocerias', '/unidades'] },
      { titulo: 'Consultas', rutas: ['/requerimientos', '/requerimientos/metrado', '/clientes'] },
    ],
    telefono: ['/diseno/planos', '/diseno/materiales', '/diseno/etapas', '/ordenes'],
  },
  // Desde el 2026-11-06 (observaciones de Diseño): anota sus actividades del
  // día, revisa la OT y pide el material por requerimiento. Los planos ya no
  // los sube: los sube el encargado.
  // Desde el 2026-12-07 (observaciones de los colaboradores de Diseño, lámina 1:
  // «solo debe tener Informe semanal de Diseño, Órdenes de trabajo,
  // Requerimientos y Materiales»): sin Observaciones de calidad, Gestión de
  // materiales (la carga el jefe de Diseño) ni Stock en almacén (migración
  // 20261207500000). El catálogo, en consulta.
  DISENO_COLABORADOR: {
    grupos: [
      { titulo: 'Diseño e Ingeniería', rutas: ['/diseno/informe-semanal', '/ordenes', '/requerimientos'] },
      { titulo: 'Consultas', consulta: true, pliegue: 'abierto', rutas: ['/materiales'] },
    ],
    telefono: ['/diseno/informe-semanal', '/ordenes', '/requerimientos', '/'],
  },
  // Administración lee clientes, unidades, catálogos y costos porque carga la
  // OT y ve su costo; pero la valorización es de Logística (la pantalla
  // también la rechaza) y Unidades y Carrocerías las lleva Diseño. De RR. HH.
  // le tocan las tardanzas y las observaciones: la ficha y la asistencia
  // las abre por su dirección, y así no tiene dos «Personal» en el menú.
  // Desde el 2026-10-15 lleva el requerimiento de Administración (lo de
  // oficina): lo registra, Almacén lo revisa y ella hace la OC de lo que falta.
  // La evaluación de desempeño la recibe de Diseño: es consulta. Los
  // subcontratos son suyos: registra cada uno y sube sus recibos por honorarios.
  // Desde el 2026-10-19 ve los códigos internos en lectura (cerrar el costeo es
  // de Gerencia), Clientes pasa al final de Consultas, y Personal y
  // Configuración son del administrador del sistema: ya no los tiene ni en el
  // menú ni en la base (migración 20261017400000).
  ADMINISTRACION: {
    principal: ['/codigos-internos'],
    grupos: [
      {
        titulo: 'Administración',
        // Los reclamos de garantía, después de las OT: abre la de cada uno (A.2).
        // Los vehículos y equipos de la empresa, después de los subcontratos (pedidos 18 a 21, 2026-12-11).
        rutas: ['/cotizaciones/pdf', '/ordenes', '/garantias', '/avance/trabajos', '/subcontratos', '/activos', '/costos/gastos-generales', '/gasto-operativo', '/tesoreria/tipo-de-cambio'],
      },
      // El stock de Almacén, para ver qué hay antes de pedir (2026-10-20).
      // Nace plegado desde el 2026-11-26: con los reclamos de garantía (A.2) el
      // menú no entraba a 760 px. Lo de oficina se pide de vez en cuando; el
      // grupo plegado suma sus pendientes y se abre solo si la pantalla está dentro.
      // Desde la entrega 3 de las observaciones de Administración (2026-12-11,
      // pedido 22), lo de su oficina y lo de la planta van en dos apartados: su
      // RQ, su atención, sus OC (las de su RQ y las directas), su base de
      // insumos y su padrón de proveedores; y aparte, para consultar, los RQ y
      // las OC del taller y el stock. Los dos nacen plegados por el alto del menú.
      {
        titulo: 'Compras de oficina',
        pliegue: 'plegado',
        rutas: [
          '/requerimientos?tipo=ADMINISTRACION',
          '/requerimientos/atencion',
          '/compras/ordenes?de=oficina',
          '/compras/mi-area',
          '/requerimientos/insumos-de-oficina',
          '/proveedores?de=oficina',
        ],
      },
      {
        titulo: 'Compras de planta',
        pliegue: 'plegado',
        rutas: ['/requerimientos?tipo=OPERACION', '/compras/ordenes?de=planta', '/almacen/stock'],
      },
      // Al final, los trámites que lleva el Tramitador, de su misma área: los consulta todos, sin registrar.
      // Las órdenes de servicio, para revisar la cuenta del proveedor y sus documentos (pedidos 16 y 17, 2026-12-11).
      // Los recibos por honorarios del personal y su reporte por periodo, en consulta (pedido 14: «requiero descargar reportes»),
      // y la documentación de las unidades con el reporte PRODUCE (pedidos 39 a 41, entrega 9).
      {
        titulo: 'Consultas',
        rutas: [
          '/compras/servicios', '/diseno/evaluaciones', '/rrhh/tardanzas', '/rrhh/observaciones', '/rrhh/recibos-por-honorarios',
          '/rrhh/indicadores', '/vehiculos', '/clientes', '/tramites', '/tramites/documentacion', '/tramites/produce',
        ],
      },
    ],
    telefono: ['/cotizaciones/pdf', '/ordenes', '/subcontratos', '/requerimientos?tipo=ADMINISTRACION'],
  },
  // Primero lo que espera por RR. HH. cada día: los reportes diarios por
  // validar, las horas extras por decidir y la planilla diaria por enviar.
  // Después el control del personal y, al final, lo del mes: las planillas y
  // el costeo por código. La OT ya no está en su menú: solo la consultaba
  // (2026-10-15).
  RECURSOS_HUMANOS: {
    grupos: [
      // Los subcontratos de mano de obra (soldadores y demás oficios) son trabajo de todos los días: alta,
      // recibos y avance; no de fin de mes, así que no van en el grupo plegado.
      // Las evaluaciones de desempeño que envía cada jefe, por recibir (decisión del 2026-12-12).
      { titulo: 'Recursos Humanos', rutas: ['/reportes-diarios', '/rrhh/horas-extras', '/planilla-diaria', '/rrhh/subcontratos', '/diseno/evaluaciones'] },
      // Nace plegado desde el 2026-12-04, por lo mismo: se abre solo si la pantalla
      // que se abre está dentro, y cada persona lo deja como prefiera.
      {
        titulo: 'Control del personal',
        pliegue: 'plegado',
        rutas: ['/rrhh/personal', '/rrhh/cuentas', '/rrhh/asistencia', '/rrhh/tardanzas', '/rrhh/permisos', '/rrhh/observaciones', '/rrhh/indicadores'],
      },
      // Nace plegado desde el 2026-11-26: con «Reportar» al final, el menú de
      // RR. HH. no entraba a 760 px. Las planillas son trabajo de fin de mes; el
      // grupo se abre solo si la pantalla que se abre está dentro. Las funciones (MOF) y los objetivos
      // de cada área, de los que sale el informe mensual de cada jefe (StudioGRCI,
      // 2026-12-01), iban en su propio grupo «Informes de las áreas», y el
      // tablero de tiempos de entrega por código (DKS, 2026-11-25) en «Entregas».
      // Desde el 2026-12-04 van aquí: con «Compras de tu área» el menú se pasaba
      // 59 px de los 760 de alto, y 33 con «Control del personal» abierto
      // (pendiente del PR #348). Su globo sale en la cabecera del grupo.
      {
        titulo: 'Planillas, costeo e informes',
        pliegue: 'plegado',
        rutas: [
          '/rrhh',
          '/rrhh/reglas-de-la-planilla',
          '/rrhh/costeo',
          '/rrhh/pagos-oficina',
          '/rrhh/recibos-por-honorarios',
          '/rrhh/informes',
          '/rrhh/objetivos',
          '/rrhh/tiempos-de-entrega',
        ],
      },
      // Lo que RR. HH. compra para su oficina (migración 20261204420000). Plegado: con un grupo más abierto, el menú no entra a 760 px.
      { titulo: 'Compras de tu área', pliegue: 'plegado', rutas: ['/compras/mi-area'] },
    ],
    telefono: ['/reportes-diarios', '/planilla-diaria', '/rrhh/personal', '/rrhh/asistencia'],
  },
  PORTERO: {
    grupos: [{ titulo: 'Portería', rutas: ['/rrhh/asistencia'] }],
    telefono: ['/rrhh/asistencia', '/'],
  },
  // El puesto de Mantenimiento (Plan 16): lleva el padrón de equipos de la
  // planta. Las averías y el mantenimiento de las unidades de los clientes se
  // suman a este mismo menú en sus entregas, sin reemplazar este grupo.
  // Desde A.3 (2026-11-26), arriba, el mantenimiento de las unidades de los
  // clientes: sus OT, su reporte diario y sus requerimientos (pide desde la
  // tarjeta de cada OT; la lista dice cuál está listo para recoger).
  MANTENIMIENTO: {
    grupos: [
      { titulo: 'Unidades de clientes', rutas: ['/mantenimiento', '/reportes-diarios', '/requerimientos'] },
      // Al final, lo que su área gastó para trabajar (gasto operativo, entrega 2).
      { titulo: 'Mantenimiento', rutas: ['/averias', '/equipos', '/gasto-operativo'] },
    ],
    // Con cuatro pestañas el Dashboard queda en «Más».
    telefono: ['/mantenimiento', '/reportes-diarios', '/averias', '/equipos'],
  },
  // Sube su reporte diario, que es su trabajo de cada día. Desde el 2026-10-15,
  // los planos que Diseño carga para su área y las etapas que hace su área van
  // justo después de su reporte, y ya no abre la OT: su reporte diario
  // reemplaza las tareas con foto. Desde el 2026-10-20, en el orden que pidió
  // DKS: reporte diario, planos y etapas, los subcontratos de su área (su
  // inicio, su fin y su progreso, sin montos), sus requerimientos (el RQ
  // «Listo en almacén», al que también lo lleva el aviso) y al final el stock
  // de Almacén, que consulta para saber qué hay.
  SUPERVISOR: {
    grupos: [
      // Lo que Calidad le observa a su área va al final: llega también por la campana.
      {
        titulo: 'Supervisión',
        // Después de sus RQ, lo que su área gastó para trabajar (gasto operativo, entrega 2).
        rutas: ['/reportes-diarios', '/planos', '/subcontratos/area', '/requerimientos/unidades', '/requerimientos', '/gasto-operativo', '/almacen/stock', '/calidad'],
      },
      // Desde el 2026-12-02 consulta las OT (pedido del puesto de Producción), sin trabajar en ellas.
      { titulo: 'Consultas', consulta: true, rutas: ['/ordenes'] },
      // La evaluación de la gente de su área (pedido 31 de Administración): de cada cierto tiempo, al final.
      { titulo: 'Personal de su área', rutas: ['/diseno/evaluaciones'] },
    ],
    // En el teléfono, RQ abre la lista, que lleva la cifra de lo listo para
    // recoger; «Por unidad» es su primera pestaña.
    telefono: ['/reportes-diarios', '/planos', '/subcontratos/area', '/requerimientos'],
  },
  // Mira todas las áreas sin trabajar en ninguna: cada una con su nombre y en
  // el orden del circuito, después de lo suyo. La cotización ya no: desde el
  // 2026-10-15 la ven solo Administración, Gerencia, Tesorería y Contabilidad
  // (y Ventas, que la hace). La OT tampoco: sigue cada unidad por su código.
  SUPERVISOR_GENERAL: {
    grupos: [
      { titulo: 'Supervisión general', rutas: ['/seguimiento', '/diseno/informe-semanal'] },
      { titulo: 'Ventas', rutas: ['/clientes', '/unidades'] },
      { titulo: 'Requerimientos', rutas: ['/requerimientos', '/vehiculos'] },
      {
        titulo: 'Almacén',
        rutas: ['/almacen/kardex', '/compras/valorizacion'],
      },
      { titulo: 'Finanzas', rutas: ['/costos/gastos-generales'] },
      // La evaluación de los supervisores a su cargo (pedido 31 de Administración).
      { titulo: 'Personal de su área', rutas: ['/diseno/evaluaciones'] },
    ],
    telefono: ['/seguimiento', '/requerimientos', '/almacen/kardex', '/'],
  },
  // Al final, el reclamo del cliente que vuelve por garantía, que registra (A.2),
  // y los trámites de las unidades de los clientes, que consulta para decirle
  // al cliente cómo va su tarjeta y sus placas (plan «El puesto de Tramitador»).
  VENDEDOR: {
    grupos: [{ titulo: 'Ventas', rutas: ['/cotizaciones/pdf', '/clientes', '/unidades', '/carrocerias', '/garantias', '/tramites'] }],
    telefono: ['/cotizaciones/pdf', '/clientes', '/unidades', '/'],
  },
  // Desde el 2026-11-25 (migración 20261125200000): sigue el trabajo del Agente
  // de Ventas sin registrarlo. Las cotizaciones con su precio y el visto de
  // Gerencia General, los clientes y sus unidades, y las OT que salen de ellas.
  // No aprueba: eso sigue siendo de Gerencia General.
  GERENTE_COMERCIAL: {
    // Registra también el reclamo de garantía, como Ventas (A.2, aprobado el 2026-11-26).
    // Y consulta, como Ventas, los trámites de las unidades de los clientes.
    grupos: [{ titulo: 'Ventas', rutas: ['/cotizaciones/pdf', '/clientes', '/unidades', '/ordenes', '/garantias', '/tramites'] }],
    telefono: ['/cotizaciones/pdf', '/clientes', '/ordenes', '/'],
  },
  // Desde el 2026-11-25 (migración 20261125200000): valida el avance. Arriba lo
  // que espera su visto, el reporte diario de cada supervisor; después cada
  // código por sus etapas, planos y avance, sin costos. Los tiempos de entrega
  // de RR. HH. se suman a «Avance» cuando su pantalla entre al catálogo.
  GERENTE_PRODUCCION: {
    grupos: [
      { titulo: 'Por validar', rutas: ['/reportes-diarios'] },
      { titulo: 'Avance', rutas: ['/seguimiento', '/rrhh/tiempos-de-entrega'] },
      // La evaluación de la gente a su cargo (pedido 31 de Administración).
      { titulo: 'Personal de su área', rutas: ['/diseno/evaluaciones'] },
    ],
    telefono: ['/reportes-diarios', '/seguimiento', '/rrhh/tiempos-de-entrega', '/'],
  },
  // Seguridad y salud en el trabajo (Plan 15): lo que la gente reporta es lo
  // que espera por SSOMA cada día. Las acciones correctivas, las charlas, las
  // inspecciones y la entrega de EPP se suman aquí con sus entregas.
  SSOMA: {
    grupos: [{ titulo: 'SSOMA', rutas: ['/ssoma', '/ssoma/inspecciones', '/ssoma/charlas', '/ssoma/epp'] }],
    telefono: ['/ssoma', '/ssoma/inspecciones', '/ssoma/charlas', '/'],
  },
  // Control de calidad (A.1): lo que inspecciona y lo que espera su revisión
  // arriba; los códigos internos y las OT, en consulta y sin montos.
  // La causa de cada reclamo de garantía terminado, junto a sus inspecciones (A.2).
  CALIDAD: {
    principal: ['/calidad', '/garantias'],
    grupos: [{ titulo: 'Consultas', consulta: true, rutas: ['/seguimiento', '/ordenes'] }],
    // Anota la causa en el teléfono: los reclamos, en su barra (A.2).
    telefono: ['/calidad', '/garantias', '/seguimiento', '/'],
  },
  // El Tramitador (plan «El puesto de Tramitador», entrega 1): su única
  // pantalla es la de los trámites que registra y lleva. Va arriba, junto al
  // Dashboard: un grupo «Trámites» con una sola entrada «Trámites» repetía el nombre.
  TRAMITADOR: {
    // La documentación de cada unidad y el reporte PRODUCE (entrega 9), junto a sus trámites,
    // y el diseño de cada código interno.
    principal: ['/tramites', '/tramites/documentacion', '/tramites/disenos', '/tramites/produce'],
    grupos: [],
    telefono: ['/tramites', '/tramites/documentacion', '/tramites/produce', '/'],
  },
}
// El líder de Diseño hace el trabajo de Diseño y además revisa el de su equipo
// (`docs/PERMISOS.md`): lleva su mismo menú. Sin esta línea le salía el
// catálogo completo, con Configuración, y en el teléfono sin Planos ni Etapas.
MENU_POR_PUESTO.DISENO_LIDER = MENU_POR_PUESTO.DISENO

/**
 * Lo que va en el menú de todos los puestos, al final y en el grupo «Reportar»:
 * no se repite en cada entrada de `MENU_POR_PUESTO`. Una pantalla que cualquier
 * puesto usa para avisar de algo (un incidente, una avería) se suma aquí.
 */
const RUTAS_PARA_TODOS: readonly RutaDeModulo[] = ['/mi-informe', '/ssoma', '/averias']

const comoLista = (p: string | readonly string[] | undefined): readonly string[] => (p === undefined ? [] : typeof p === 'string' ? [p] : p)

/** Con `conLectura`, también la deja ver un permiso de solo lectura: solo para el menú propio de un puesto. */
function lePermite(item: ItemNavegacion, permisos: readonly string[], esAdmin: boolean, conLectura = false) {
  if (!item.permiso || (esAdmin && !item.soloConElPermiso)) return true
  const pide = [...comoLista(item.permiso), ...(conLectura ? comoLista(item.lectura) : [])]
  return pide.some((p) => permisos.includes(p))
}

/**
 * El menú de esta persona, por grupos: el de su puesto si lo tiene; si no, el
 * catálogo entero filtrado por su permiso. Lo usan la barra del monitor, el
 * cajón del teléfono y «Tus módulos» del dashboard, así que los tres dicen lo
 * mismo.
 */
export function menuDe(permisos: readonly string[], esAdmin: boolean, rolCodigo: string): GrupoNavegacion[] {
  const propio = esAdmin ? undefined : MENU_POR_PUESTO[rolCodigo]
  const grupos: GrupoNavegacion[] = propio
    ? [
        { titulo: 'Principal', rutas: ['/', ...(propio.principal ?? [])], pliegue: 'fijo' as const },
        ...propio.grupos,
        // «Reportar» va siempre abierto: reportar un incidente no puede quedar escondido en un pliegue.
        { titulo: 'Reportar', rutas: RUTAS_PARA_TODOS, pliegue: 'fijo' as const },
      ].map((g) => ({
        titulo: g.titulo,
        pliegue: g.pliegue,
        ...('consulta' in g && g.consulta ? { consulta: true } : {}),
        // Una pantalla compartida está en el catálogo una vez por cada área que
        // la usa, con el permiso de esa área: vale la que esta persona ve, y
        // en lo que solo consulta, si ninguna la deja con su permiso, la que
        // la deja leer.
        items: g.rutas.flatMap(
          (r) =>
            CATALOGO.find((i) => i.ruta === r && i.disponible && lePermite(i, permisos, esAdmin)) ??
            CATALOGO.find((i) => i.ruta === r && i.disponible && lePermite(i, permisos, esAdmin, 'consulta' in g && g.consulta === true)) ??
            [],
        ),
      }))
    : GRUPOS.map((g) => ({ titulo: g.titulo, pliegue: g.pliegue, items: g.items.filter((i) => i.disponible && lePermite(i, permisos, esAdmin)) }))
  // Una pantalla compartida sale una sola vez, en el primer grupo que la
  // muestra: a ADMIN, que lo ve todo, le salían dos «Atención de
  // requerimiento», dos «Gestión de compras» y dos «Planilla diaria».
  const vistas = new Set<string>()
  const conItems = grupos
    .map((g) => ({
      ...g,
      // «Consultas» y los grupos de consulta —lo que se mira de otras áreas—
      // nacen plegados si el puesto no dice otra cosa: a 760 px, lo que deja de
      // alto un monitor de 900 con el navegador, el menú de Administración no
      // entraba abierto, y el de Gerencia tiene siete áreas.
      pliegue: g.pliegue ?? (g.consulta || g.titulo === 'Consultas' ? ('plegado' as const) : undefined),
      items: g.items.filter((i) => {
        if (vistas.has(i.ruta)) return false
        vistas.add(i.ruta)
        return true
      }),
    }))
    .filter((g) => g.items.length > 0)
  // Con un solo grupo además de «Principal» (supervisores, conductor,
  // portería), plegarlo escondería todo su trabajo sin ahorrar nada: va fijo.
  const plegables = conItems.filter((g) => g.pliegue !== 'fijo')
  return plegables.length === 1 ? conItems.map((g) => (g === plegables[0] ? { ...g, pliegue: 'fijo' as const } : g)) : conItems
}

/**
 * Qué entradas del menú llevan el globo de su ruta: la primera que la nombra.
 * Los pendientes se cuentan por la ruta sin `?…`, y una pantalla puede estar
 * dos veces con otro filtro (Administración: «RQ de oficina» y «RQ de planta»,
 * pedido 22): sin esto, el mismo pendiente salía en las dos y el grupo plegado
 * lo sumaba dos veces.
 */
export function entradasConGlobo(items: readonly { ruta: string }[]): Set<string> {
  const vistas = new Set<string>()
  const llevan = new Set<string>()
  for (const i of items) {
    const base = i.ruta.split('?')[0]
    if (vistas.has(base)) continue
    vistas.add(base)
    llevan.add(i.ruta)
  }
  return llevan
}

/**
 * Los grupos del menú que son trabajo del puesto, sin lo que solo consulta
 * (salvo lo que su puesto pone en `alInicio`): «Tus módulos» del dashboard. A
 * Gerencia le quedan el dashboard, Códigos internos, lo que espera su visto y
 * las cuatro de Contabilidad y Tesorería que ya tenía; las demás áreas que consulta siguen en
 * la barra y en «Más».
 */
export function modulosDelInicio(permisos: readonly string[], esAdmin: boolean, rolCodigo: string): GrupoNavegacion[] {
  const alInicio: ReadonlySet<string> = new Set((esAdmin ? undefined : MENU_POR_PUESTO[rolCodigo])?.alInicio ?? [])
  return menuDe(permisos, esAdmin, rolCodigo).flatMap((g) => {
    if (!g.consulta) return [g]
    const items = g.items.filter((i) => alInicio.has(i.ruta))
    return items.length > 0 ? [{ ...g, items }] : []
  })
}

/**
 * Las rutas (sin lo de después de «?» o «#») que son trabajo del puesto: un
 * pendiente se le cuenta, una cifra del dashboard se le muestra y el bloque de
 * OT se le pinta solo si su pantalla está aquí. Lo que solo consulta no es suyo.
 */
export function rutasDeTrabajo(permisos: readonly string[], esAdmin: boolean, rolCodigo: string): Set<string> {
  return new Set(modulosDelInicio(permisos, esAdmin, rolCodigo).flatMap((g) => g.items.map((i) => i.ruta.split(/[?#]/)[0])))
}

/** Las rutas (sin lo de después de «?» o «#») de todo el menú de la persona: su trabajo y lo que consulta. */
export function rutasDelMenu(permisos: readonly string[], esAdmin: boolean, rolCodigo: string): string[] {
  return [...new Set(menuDe(permisos, esAdmin, rolCodigo).flatMap((g) => g.items.map((i) => i.ruta.split(/[?#]/)[0])))]
}

/**
 * Si una dirección cae en una pantalla de ese menú o cuelga de una
 * (`/ordenes/…` de `/ordenes`). Un enlace a un documento se ofrece solo así:
 * el mismo documento se abre en otra pantalla según el puesto, y el que lleva a
 * una que no es suya termina en «Sin permiso».
 */
export function estaEnElMenu(destino: string, rutas: readonly string[]): boolean {
  return rutaActiva(destino.split(/[?#]/)[0], [...rutas]) !== undefined
}

/**
 * El módulo del catálogo que atiende una dirección, esté o no su pantalla en
 * el menú de quien mira. Es para nombrar, con su título y su ícono, lo que es
 * de la persona y se atiende fuera de su menú (una fila de «Te toca»). No da
 * acceso a nada: solo dice cómo se llama la pantalla.
 */
export function moduloDelCatalogo(ruta: string): ItemNavegacion | null {
  const base = ruta.split(/[?#]/)[0]
  return CATALOGO.find((i) => i.ruta.split(/[?#]/)[0] === base) ?? null
}

/** «1 pendiente», «3 pendientes»: la etiqueta de los globos del menú, para el lector de pantalla. */
export function pendientesEnPalabras(n: number) {
  return `${n} ${n === 1 ? 'pendiente' : 'pendientes'}`
}

/**
 * Las pestañas de abajo en el teléfono: hasta cuatro, sacadas del menú de esta
 * persona en el orden que fija su puesto, y después «Más».
 */
export function pestanasDe(permisos: readonly string[], esAdmin: boolean, rolCodigo: string) {
  const visibles = menuDe(permisos, esAdmin, rolCodigo).flatMap((g) => g.items)
  const propio = esAdmin ? undefined : MENU_POR_PUESTO[rolCodigo]
  const orden: readonly string[] = propio ? propio.telefono : PESTANAS_TELEFONO.map((p) => p.ruta)
  return orden
    .flatMap((ruta) => {
      const item = visibles.find((i) => i.ruta === ruta)
      if (!item) return []
      return [{ ruta, corto: PESTANAS_TELEFONO.find((p) => p.ruta === ruta)?.corto ?? item.titulo, icono: item.icono }]
    })
    .slice(0, 4)
}

/**
 * Cuál de los módulos es el que se está mirando: gana el de ruta más larga que
 * encaje y comparando por segmento, así `/cotizaciones-viejas` no encaja en
 * `/cotizaciones`. Un módulo con búsqueda (`/seguimiento?vista=materiales`)
 * encaja solo si la dirección la trae, y gana al de su misma ruta sin ella:
 * Gerencia tiene los dos y «Materiales por código» marcaba «Seguimiento por
 * código».
 */
export function rutaActiva(ruta: string, rutas: string[], busqueda?: { get(nombre: string): string | null }) {
  const partes = (r: string) => {
    const [base, consulta = ''] = r.split('?')
    return { base, consulta: new URLSearchParams(consulta) }
  }
  const encaja = (r: string) => {
    const { base, consulta } = partes(r)
    const porRuta = base === '/' ? ruta === '/' : ruta === base || ruta.startsWith(`${base}/`)
    return porRuta && [...consulta].every(([k, v]) => busqueda?.get(k) === v)
  }
  return rutas
    .filter(encaja)
    .sort((a, b) => partes(b).base.length - partes(a).base.length || b.length - a.length)[0]
}

/**
 * El nombre corto de cada pestaña del teléfono, que es angosta. Para ADMIN y
 * los puestos sin menú propio, también el orden: las cuatro primeras de esta
 * lista que la persona ve, y después «Más». Los puestos con menú propio llevan
 * su orden en `MENU_POR_PUESTO`.
 */
export const PESTANAS_TELEFONO: { ruta: RutaDeModulo; corto: string }[] = [
  { ruta: '/cotizaciones/pdf', corto: 'Cotizar' },
  { ruta: '/ordenes', corto: 'Órdenes' },
  { ruta: '/almacen/kardex', corto: 'Kardex' },
  { ruta: '/diseno/informe-semanal', corto: 'Informe' },
  { ruta: '/diseno/evaluaciones', corto: 'Evaluación' },
  { ruta: '/contabilidad/facturacion', corto: 'Facturar' },
  { ruta: '/adquisiciones', corto: 'Compras' },
  { ruta: '/tesoreria/por-cobrar', corto: 'Por cobrar' },
  { ruta: '/tesoreria/por-pagar', corto: 'Por pagar' },
  { ruta: '/tesoreria/pagos-de-servicio', corto: 'Servicios' },
  { ruta: '/rrhh', corto: 'Planillas' },
  { ruta: '/costos/gastos-generales', corto: 'Gastos' },
  { ruta: '/activos', corto: 'Activos' },
  { ruta: '/compras/valorizacion', corto: 'Precios' },
  { ruta: '/clientes', corto: 'Clientes' },
  { ruta: '/', corto: 'Dashboard' },
  { ruta: '/unidades', corto: 'Unidades' },
  { ruta: '/carrocerias', corto: 'Carrocerías' },
  { ruta: '/materiales', corto: 'Materiales' },
  { ruta: '/configuracion', corto: 'Ajustes' },
  { ruta: '/personal', corto: 'Personal' },
  { ruta: '/recojos', corto: 'Recojos' },
  { ruta: '/compras/ordenes', corto: 'OC' },
  { ruta: '/compras/aprobacion', corto: 'Aprobar' },
  { ruta: '/por-decidir', corto: 'Por decidir' },
  { ruta: '/compras/gestion', corto: 'Gestión' },
  { ruta: '/compras/servicios', corto: 'OS' },
  { ruta: '/requerimientos', corto: 'RQ' },
  { ruta: '/requerimientos?tipo=ADMINISTRACION', corto: 'RQ' },
  { ruta: '/requerimientos/atencion', corto: 'Atención' },
  { ruta: '/requerimientos/metrado', corto: 'Autorizar' },
  { ruta: '/vehiculos', corto: 'Vehículos' },
  { ruta: '/requerimientos/gasto-por-codigo', corto: 'Gasto' },
  { ruta: '/rrhh/asistencia', corto: 'Asistencia' },
  { ruta: '/rrhh/personal', corto: 'Personal' },
  { ruta: '/rrhh/cuentas', corto: 'Cuentas' },
  { ruta: '/rrhh/tardanzas', corto: 'Tardanzas' },
  { ruta: '/rrhh/permisos', corto: 'Permisos' },
  { ruta: '/rrhh/costeo', corto: 'Costeo' },
  { ruta: '/rrhh/pagos-oficina', corto: 'Pagos' },
  { ruta: '/rrhh/recibos-por-honorarios', corto: 'RxH' },
  { ruta: '/rrhh/observaciones', corto: 'Observaciones' },
  { ruta: '/rrhh/indicadores', corto: 'Indicadores' },
  { ruta: '/ssoma', corto: 'Seguridad' },
  { ruta: '/ssoma/charlas', corto: 'Charlas' },
  { ruta: '/ssoma/inspecciones', corto: 'Inspecciones' },
  { ruta: '/ssoma/epp', corto: 'EPP' },
  { ruta: '/reportes-diarios', corto: 'Reporte' },
  { ruta: '/codigos-internos', corto: 'Códigos' },
  { ruta: '/diseno/planos', corto: 'Planos' },
  { ruta: '/diseno/materiales', corto: 'Materiales' },
  { ruta: '/diseno/etapas', corto: 'Etapas' },
  { ruta: '/diseno/dxf', corto: 'DXF' },
  { ruta: '/planos', corto: 'Planos' },
  { ruta: '/seguimiento', corto: 'Seguimiento' },
  { ruta: '/seguimiento?vista=materiales', corto: 'Materiales' },
  { ruta: '/planilla-diaria', corto: 'Planilla' },
  { ruta: '/rrhh/reglas-de-la-planilla', corto: 'Reglas' },
  { ruta: '/rrhh/horas-extras', corto: 'Extras' },
  { ruta: '/rrhh/tiempos-de-entrega', corto: 'Entregas' },
  { ruta: '/tesoreria/tipo-de-cambio', corto: 'Cambio' },
  { ruta: '/proveedores', corto: 'Proveedores' },
  { ruta: '/subcontratos', corto: 'Subcontratos' },
  { ruta: '/subcontratos/area', corto: 'Subcontratos' },
  { ruta: '/rrhh/subcontratos', corto: 'Mano de obra' },
  { ruta: '/tesoreria/recibos-por-honorarios', corto: 'Honorarios' },
  { ruta: '/tesoreria/sueldos-oficina', corto: 'Sueldos' },
  { ruta: '/tesoreria/caja-diaria', corto: 'Caja' },
  // Al final: así no le quita la pestaña a nadie que no tenga menú propio.
  { ruta: '/almacen/stock', corto: 'Stock' },
  { ruta: '/almacen/inventario', corto: 'Inventario' },
  { ruta: '/almacen/reposicion', corto: 'Reposición' },
  { ruta: '/almacen/prestamos', corto: 'Préstamos' },
  { ruta: '/almacen/compras', corto: 'Control' },
  { ruta: '/equipos', corto: 'Equipos' },
  { ruta: '/mantenimiento', corto: 'OT' },
  // Al final: solo el nombre corto. Antes quitaba una de las cuatro pestañas a
  // los puestos sin menú propio (Operario, Calidad, Costos…).
  { ruta: '/averias', corto: 'Averías' },
  { ruta: '/calidad', corto: 'Calidad' },
  { ruta: '/garantias', corto: 'Garantías' },
  { ruta: '/tramites', corto: 'Trámites' },
  { ruta: '/tramites/documentacion', corto: 'Unidades' },
  { ruta: '/tramites/produce', corto: 'PRODUCE' },
  { ruta: '/tributos', corto: 'Tributos' },
]
