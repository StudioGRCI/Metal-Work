// Gerencia Comercial (GERENCIA_COMERCIAL). Áreas conectadas, entrega 6B (PR 409): registra el reclamo de una
// unidad que no está en la lista, «por confirmar», y Diseño la confirma (regla 4).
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
    'Gerencia Comercial sigue el trabajo del Agente de Ventas sin registrarlo: ve cada cotización con su precio y el visto de Gerencia General, los clientes y sus unidades, y las OT con su documento comercial. Registra los reclamos de garantía, igual que Ventas.',
  columnas: {
    ves: ['**Ventas**: Cotización, Clientes, Unidades, Órdenes de trabajo, Garantías y Trámites.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: ['El **reclamo de garantía**, como Ventas: la unidad, qué reclama el cliente y sus fotos.', 'Una **observación** en la bitácora de la OT, como Gerencia General.'],
    noTeToca: [
      'Aprobar o rechazar la cotización: Gerencia General.',
      'Registrar o corregir clientes y cotizaciones: Ventas.',
      'Registrar trámites: solo consultas los de las unidades.',
    ],
  },
  nuevo: [
    '**El reclamo de una unidad que no está en la lista** ya se registra: en la ventana eliges «No está: la describo», el cliente, y escribes cómo es la unidad. Sale con su número RG y «Unidad por confirmar»; Diseño la confirma en Unidades, y entonces Administración abre su OT de garantía.',
    'La OT tiene la pestaña **Cotización aprobada**: la cotización de la que salió, con su precio, su forma de pago, su PDF y la OC del cliente. Si Ventas sube una corrección, sigue la versión aprobada hasta que Gerencia apruebe la nueva. La planta la ve sin lo comercial.',
    'La OT dice cuándo termina su código y si pasa la entrega al cliente.',
    'En Trámites ves también la ficha técnica de la unidad, cuando Diseño ya la adjuntó.',
  ],
  tareas: [
    {
      titulo: 'Seguir una cotización hasta su OT',
      cuando: 'Para saber en qué va una venta.',
      pasos: [
        'Entra a **Cotización**: cada una dice su precio, si Gerencia General ya la aprobó y en qué paso va.',
        'Ábrela: su recorrido dice cuántos días lleva en cada paso. Cada cotización aprobada lleva a su OT.',
        'En **Órdenes de trabajo** ves la OT con su documento comercial y puedes anotar una observación en su bitácora.',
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
