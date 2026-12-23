// Ventas (VENTAS). Desde el 17/12/2026 la cotización lleva su forma de pago. Áreas conectadas, entrega 6B
// (PR 409): registra el reclamo de una unidad que no está en la lista, «por confirmar», y Diseño la confirma (regla 4).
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
    ],
    noTeToca: [
      'Aprobar la cotización: Gerencia General.',
      'Dar el código interno y subir la OT: Administración.',
      'Abrir la OT de garantía o decidir que no procede: Administración.',
      'Registrar trámites: el Tramitador. Tú solo los consultas.',
    ],
  },
  nuevo: [
    'Al subir o corregir una cotización escribes su **forma de pago**. Gerencia la ve al aprobar, y en la OT la ven Gerencia, Administración, Contabilidad y Tesorería, nunca la planta. Cambiarla es subir una corrección.',
    'En **Trámites** ves también la ficha técnica de la unidad, cuando Diseño ya la adjuntó.',
    'En **Cotización** archivas la que registraste y el cliente no compró, con su motivo: sale de lo pendiente y se conserva tal cual. Desarchivarla le toca a Gerencia o a Administración.',
    'Cada cotización dice cuántas unidades están **en producción** y cuántas se entregaron, y el reporte sale por año, mes, semana o día en Excel y PDF.',
    '**El reclamo de una unidad que no está en la lista** ya se registra: en la ventana eliges «No está: la describo», el cliente, y escribes cómo es la unidad. Sale con su número RG y «Unidad por confirmar»; Diseño la confirma en Unidades, y entonces Administración abre su OT de garantía. No esperas a nadie.',
  ],
  tareas: [
    {
      titulo: 'Subir una cotización',
      cuando: 'Cada vez que le mandas una cotización al cliente.',
      pasos: [
        'Entra a **Cotización** y toca [[Subir cotización]].',
        'Pon el PDF de la cotización y su número. Indica las unidades, el monto total de venta, la moneda, si incluye IGV y la forma de pago que dice la cotización.',
        'Elige el cliente y escribe qué se fabrica.',
        'Envíala. Le llega a Gerencia General para aprobarla; su recorrido te dice en qué paso va.',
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
