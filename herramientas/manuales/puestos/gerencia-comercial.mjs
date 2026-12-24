// Gerencia Comercial (GERENCIA_COMERCIAL). Al día con los PR hasta el 23/12/2026: la OT lleva su ficha técnica
// (PR 389); marca «Enterado» cuando una unidad cambia de cliente (PR 401 y 403) o de accesorios (PR 406); consulta la
// clasificación y el histórico de cada cliente (PR 384). Áreas conectadas, entrega 6B (PR 409): registra el reclamo
// de una unidad que no está en la lista, «por confirmar», y Diseño la confirma (regla 4). El visor de PDF (PR 427).
const puesto = {
  archivo: 'Manual-de-Gerencia-Comercial',
  cuenta: 'gerencia.comercial',
  titulo: 'Gerencia Comercial',
  subtitulo: 'Seguir las ventas hasta su OT y registrar los reclamos de garantía',
  ficha: [
    ['Cuenta', 'gerencia.comercial@\nmetalworkperusac.com'],
    ['Área', 'Gerencia Comercial'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Gerencia Comercial sigue el trabajo del Agente de Ventas sin registrarlo: ve cada cotización con su precio y el visto de Gerencia General, los clientes con su clasificación y sus unidades, y las OT con su documento comercial. Registra los reclamos de garantía, igual que Ventas, y marca que ya sabe cuando una unidad en trabajo cambia de cliente o de accesorios.',
  columnas: {
    ves: ['**Ventas**: Cotización, Clientes, Unidades, Órdenes de trabajo, Garantías y Trámites.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: [
      'El **reclamo de garantía**, como Ventas: la unidad, qué reclama el cliente y sus fotos.',
      'Tu **«Enterado»** cuando una unidad en trabajo cambia de cliente o de accesorios.',
      'Una **observación** en la bitácora de la OT, como Gerencia General.',
    ],
    noTeToca: [
      'Aprobar o rechazar la cotización: Gerencia General.',
      'Registrar o corregir clientes y cotizaciones: Ventas.',
      'Dar el código interno y crear la OT: Administración.',
      'Registrar trámites: solo consultas los de las unidades, con su ficha técnica si Diseño ya la adjuntó.',
    ],
  },
  nuevo: [
    '**La OT lleva su «Ficha técnica de la OT»**, en el Resumen: lo que se va a fabricar y sus accesorios. Sirve para comprobar que la OT lleva lo que se le vendió al cliente. Sale en las OT que Administración crea en el sistema.',
    '**Si una unidad cambia de cliente**, te llega el aviso, y la OT muestra los dos clientes, el motivo y la nueva fecha de entrega. La venta del primer cliente sigue vigente y espera su nueva OT. Dos OT también pueden intercambiar sus unidades.',
    '**Si cambian los accesorios de una unidad en trabajo**, te llega el aviso con lo que cambió y el motivo.',
    'En **Clientes**, cada cliente dice si es frecuente, ocasional, potencial o sin movimiento, y su última compra. En su ficha está su histórico, y el reporte sale en Excel y PDF.',
    '**El reclamo de una unidad que no está en la lista** ya se registra: en la ventana eliges «No está: la describo», el cliente, y escribes cómo es la unidad. Sale con su número RG y «Unidad por confirmar»; Diseño la confirma en Unidades, y entonces Administración abre su OT de garantía.',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    'El **PDF de la cotización y los documentos de la OT se abren ahí mismo**, encima de la pantalla, y al cerrar sigues donde estabas. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña.',
  ],
  tareas: [
    {
      titulo: 'Seguir una cotización hasta su OT',
      cuando: 'Para saber en qué va una venta.',
      pasos: [
        'Entra a **Cotización**: cada una dice su precio, si Gerencia General ya la aprobó y quién la tiene ahora.',
        'Abre su «Recorrido»: dice cuántos días lleva en cada paso. Cada cotización aprobada lleva a su OT.',
        'En **Órdenes de trabajo**, abre la OT. En el Resumen está su ficha técnica; en la pestaña «Cotización aprobada», lo que se vendió. La OT dice también cuándo termina su código y si pasa la entrega al cliente.',
        'Si encuentras un error en la OT, toca «Anotar observación», en el Resumen: se le avisa al área que lo corrige.',
      ],
      captura: { ruta: '/cotizaciones/pdf', pie: 'Cotización: cada una con su precio, su visto y quién la tiene.' },
    },
    {
      titulo: 'Marcar «Enterado» de un cambio en una unidad',
      cuando: 'Cuando te llega el aviso de que una unidad cambió de cliente o de accesorios.',
      pasos: [
        'Abre el aviso, o tócalo en «Te toca»: la OT muestra una franja con lo que cambió, el motivo y la nueva fecha de entrega, si cambió.',
        'Si toca a un cliente tuyo, asegúrate de que Ventas le avise la fecha.',
        'Toca «Enterado (Gerencia Comercial)».',
      ],
    },
    {
      titulo: 'Saber quién es un cliente frecuente',
      cuando: 'Para decidir a quién atender primero o qué cliente se está perdiendo.',
      pasos: [
        'Entra a **Clientes** y elige la clasificación: Frecuentes, Ocasionales, Potenciales o Sin movimiento.',
        'Abre un cliente para ver su histórico: sus unidades, sus OT y sus cotizaciones.',
        'Al final de la lista está el reporte en Excel o PDF, por periodo, y «Cómo se clasifica». La regla la cambian Gerencia General o Administración.',
      ],
    },
    {
      titulo: 'Registrar un reclamo de garantía',
      cuando: 'Cuando un cliente vuelve con su unidad por algo que hizo el taller.',
      pasos: [
        'Entra a **Garantías** y toca [[Registrar reclamo]].',
        'Elige la unidad, escribe qué reclama el cliente, quién lo trae y su contacto.',
        'Si la unidad no está en la lista, elige «No está: la describo»: elige el cliente y escribe cómo es (la placa, el chasis, la marca o el color). Va «por confirmar»: Diseño la confirma en Unidades. Video (de Ventas, la misma ventana): «Cómo registrar un reclamo de una unidad que no está en la lista».',
        'Pon hasta cuatro fotos y regístralo: sale con su número RG y le llega a Administración.',
      ],
      captura: {
        ruta: '/garantias',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar reclamo' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Registrar un reclamo de garantía».',
      },
    },
  ],
}

export default puesto
