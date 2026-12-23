// Ventas (VENTAS). Al día con los PR hasta el 23/12/2026: la cotización lleva su forma de pago (17/12); marca
// «Enterado» cuando la unidad que vendió cambia de cliente (PR 401 y 403) o de accesorios (PR 406); ve la clasificación
// y el histórico de cada cliente (PR 384). Áreas conectadas, entrega 6B (PR 409): registra el reclamo de una unidad que
// no está en la lista, «por confirmar», y Diseño la confirma (regla 4). Del 23/12: el aviso a Gerencia de la cotización
// corregida (PR 433) y el visor de PDF (PR 427).
const puesto = {
  archivo: 'Manual-de-Ventas',
  cuenta: 'ventas',
  titulo: 'Ventas',
  subtitulo: 'La cotización, los clientes y sus unidades, y los reclamos de garantía',
  ficha: [
    ['Cuenta', 'ventas@\nmetalworkperusac.com'],
    ['Área', 'Ventas'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'Ventas sube la cotización que Gerencia General aprueba, lleva los clientes con sus unidades y registra el reclamo cuando un cliente vuelve con su unidad por algo que hizo el taller. Desde su menú consulta también los trámites de las unidades de los clientes.',
  columnas: {
    ves: ['**Ventas**: Cotización, Clientes, Unidades, Carrocerías, Garantías y Trámites.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: [
      'La **cotización**: el PDF que le mandaste al cliente, con su número, sus unidades, el monto, la moneda, si incluye IGV y la forma de pago.',
      'Los **clientes** y sus unidades, y los tipos de **carrocería**.',
      'El **reclamo de garantía**, con la unidad, lo que reclama el cliente y sus fotos.',
      'Tu **«Enterado»** cuando la unidad que vendiste cambia de cliente o de accesorios.',
    ],
    noTeToca: [
      'Aprobar la cotización: Gerencia General.',
      'Dar el código interno y crear la OT: Administración.',
      'Abrir la OT de garantía o decidir que no procede: Administración.',
      'Registrar trámites: el Tramitador. Tú los consultas, con la ficha técnica de la unidad si Diseño ya la adjuntó.',
    ],
  },
  nuevo: [
    'Al subir o corregir una cotización escribes su **forma de pago**. Gerencia la ve al aprobar, y en la OT la ven Gerencia, Gerencia Comercial, Administración, Contabilidad y Tesorería, nunca la planta. Cambiarla es subir una corrección.',
    'Si corriges una cotización que Gerencia todavía no revisó, con «Editar cotización», a Gerencia le llega el aviso con la versión nueva. Ya no puede aprobar ni rechazar la de antes sin ver lo que cambiaste.',
    'El **PDF de la cotización se abre ahí mismo**, encima de la pantalla: lo acercas y, al cerrar, sigues en la lista. «Descargar» lo guarda en tu equipo y «Abrir aparte» lo abre en otra pestaña. La que subiste en Word se baja.',
    '**Si la unidad de una venta tuya pasa a otro cliente**, te llega el aviso con el motivo. Tu venta sigue vigente y espera su nueva OT. Si se **intercambia** con la de otra OT, tu venta pasa a esa otra OT, con su nueva fecha de entrega.',
    '**Si cambian los accesorios de una unidad que vendiste**, te llega el aviso con lo que cambió y el motivo.',
    'En **Clientes**, cada cliente dice si es frecuente, ocasional, potencial o sin movimiento, y su última compra. En su ficha está su histórico, y el reporte sale en Excel y PDF.',
    '**El reclamo de una unidad que no está en la lista** ya se registra: en la ventana eliges «No está: la describo», el cliente, y escribes cómo es la unidad. Sale con su número RG y «Unidad por confirmar»; Diseño la confirma en Unidades, y entonces Administración abre su OT de garantía. No esperas a nadie.',
    '**Si se anula la OT de una venta tuya**, te llega el aviso: la venta sigue vigente y espera otra OT. También si se anula la OT de garantía de un reclamo que registraste.',
  ],
  tareas: [
    {
      titulo: 'Subir una cotización',
      cuando: 'Cada vez que le mandas una cotización al cliente.',
      pasos: [
        'Entra a **Cotización** y toca [[Subir cotización]].',
        'Pon el archivo de la cotización, en PDF o Word, y su número. Indica las unidades, el monto total de venta, la moneda, si incluye IGV y la forma de pago que dice la cotización.',
        'Elige el cliente y escribe qué se fabrica.',
        'Envíala. Le llega a Gerencia General para aprobarla; su «Recorrido» te dice quién la tiene. Después dice cuántas unidades están en producción y cuántas se entregaron.',
      ],
      captura: {
        ruta: '/cotizaciones/pdf',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Subir cotización' }).first().click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Subir la cotización».',
      },
    },
    {
      titulo: 'Corregir una cotización',
      cuando: 'Cuando Gerencia la rechazó, o cuando hay que cambiarle algo.',
      pasos: [
        'Si Gerencia la rechazó, sale en tu «Te toca», y la cotización dice por qué. Toca «Subir corrección».',
        'Si no la rechazó y hay que cambiarla, toca «Editar cotización». Corriges las que subiste tú y que todavía no están facturadas.',
        'Pon el archivo nuevo, en PDF o Word, los datos que cambian y el motivo de la corrección. Conserva su número, y la versión anterior queda en su historial.',
        'Vuelve a Gerencia para que la apruebe. Si ya estaba aprobada, no se factura ni se cargan las OT que faltan hasta que Gerencia apruebe la nueva. Video: «Cómo subir la corrección de una cotización».',
      ],
    },
    {
      titulo: 'Archivar la cotización que no se vendió',
      cuando: 'Cuando el cliente no compró.',
      pasos: [
        'En **Cotización**, busca la tuya y toca «Archivar». Escribe el motivo.',
        'Sale de lo pendiente y se conserva tal cual. Desarchivarla le toca a Gerencia o a Administración.',
      ],
    },
    {
      titulo: 'Marcar «Enterado» de un cambio en una unidad que vendiste',
      cuando: 'Cuando te llega el aviso de que cambió de cliente o de accesorios.',
      pasos: [
        'Abre el aviso, o tócalo en «Te toca»: dice qué cambió, el motivo y la nueva fecha de entrega, si cambió.',
        'Si cambió la fecha, avísale a tu cliente. Si cambiaron los accesorios, revisa que sea lo que él pidió.',
        'Toca «Enterado».',
      ],
    },
    {
      titulo: 'Registrar un cliente y ver su histórico',
      cuando: 'Antes de cotizarle a un cliente nuevo, o para saber cuánto te compra uno.',
      pasos: [
        'Entra a **Clientes**, búscalo por su nombre o su documento y, si no está, toca [[Nuevo cliente]].',
        'Arriba filtras por clasificación: Frecuentes, Ocasionales, Potenciales o Sin movimiento. La calcula el sistema con sus unidades en trabajo, las entregadas y sus cotizaciones.',
        'Abre un cliente para ver su histórico. El reporte, por periodo, está al final de la lista.',
      ],
      captura: { ruta: '/clientes', pie: 'Clientes: cada uno con su clasificación y su última compra.' },
    },
    {
      titulo: 'Registrar un reclamo de garantía',
      cuando: 'Cuando un cliente vuelve con su unidad por algo que hizo el taller.',
      pasos: [
        'Entra a **Garantías** y toca [[Registrar reclamo]].',
        'Elige la unidad: el cliente sale solo de la unidad. Escribe qué reclama el cliente y anota quién lo trae y su contacto.',
        'Si la unidad no está en la lista, elige «No está: la describo»: elige el cliente y escribe cómo es (la placa, el chasis, la marca o el color). Va «por confirmar»: Diseño la confirma en Unidades. Video: «Cómo registrar un reclamo de una unidad que no está en la lista».',
        'Toma o elige hasta cuatro fotos de la falla y regístralo. Sale con su número RG y le llega a Administración.',
        'Mientras no tenga OT, puedes anularlo con su motivo. Nunca se borra.',
      ],
    },
    {
      titulo: 'Agregar un tipo de carrocería',
      cuando: 'Cuando vendes una carrocería que todavía no está en la lista.',
      pasos: [
        'Entra a **Carrocerías** y toca [[Nuevo]].',
        'Escribe el nombre y, si quieres, el tipo, la capacidad y una descripción.',
        'Para corregirla después usa [[Editar]]; si ya no se vende, [[Desactivar]]. No se borra.',
      ],
    },
  ],
}

export default puesto
