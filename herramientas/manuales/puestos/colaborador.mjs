// Colaborador de Diseño (DISENO_COLABORADOR). Menú corto desde el 2026-12-07 (PR 355 a 357).
// Al 23/12/2026: el informe se envía aparte de guardarlo, la observación en la OT y el aviso de cambio de cliente o de
// accesorios (PR 401 a 406). El PDF de la orden se abre en el visor (PR 427). La «Ficha técnica de la OT» (PR 389) no le sale: abre solo la orden en papel.
const puesto = {
  archivo: 'Manual-de-Colaborador-de-Diseno',
  cuenta: 'colaborador',
  // «Enviar a Diseño» sale con un informe guardado y sin enviar: los del banco ya se enviaron.
  botonesSinVer: ['Enviar a Diseño'],
  titulo: 'Colaborador de Diseño',
  subtitulo: 'Tu informe semanal, tus OT y el material que pides para ellas',
  ficha: [
    ['Cuenta', 'colaborador.diseno@\nmetalworkperusac.com'],
    ['Área', 'Diseño'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'El colaborador de Diseño llena su informe semanal, que aprueba Diseño e Ingeniería; consulta cada OT como la orden en papel; y pide el material de una OT con un requerimiento corto: solo los insumos y su cantidad. Requerimientos completa el resto y lo pasa a Almacén.',
  columnas: {
    ves: [
      '**Diseño e Ingeniería**: Informe semanal de Diseño, Órdenes de trabajo y Requerimientos.',
      '**Consultas**: Materiales, el catálogo de Almacén.',
      '**Reportar**: Reportar incidente y Reportar avería.',
    ],
    registras: [
      'Tu **informe semanal**.',
      'El **requerimiento** de material de una OT: los insumos y su cantidad.',
      'El **sustento** de lo que pediste por encima del metrado, si Requerimientos te lo pide.',
      'Una **observación** en la OT, si encuentras un error en la orden.',
    ],
    noTeToca: [
      'Aprobar el informe: lo aprueba Diseño e Ingeniería.',
      'Poner el área y para qué es el RQ: lo completa Requerimientos al validarlo.',
      'Corregir o anular un RQ ya enviado: se lo pides a Requerimientos.',
      'Cargar la lista de materiales, planos o etapas: Diseño e Ingeniería.',
    ],
  },
  nuevo: [
    '**Si una unidad cambia de cliente o de accesorios** con el trabajo empezado, la OT lo dice arriba, en una franja, con el motivo. Léela y toca **Enterado (Diseño)**: vale por toda tu área, así que si ya lo marcó un compañero no hace falta otra vez.',
    'Si Almacén **une dos códigos** del mismo material, en **Materiales** queda uno solo: pide con ese.',
    'El **PDF de la orden se abre ahí mismo**, encima de la pantalla: lo acercas, lo giras y, al cerrarlo, sigues en la OT. «Descargar» lo guarda en tu equipo.',
  ],
  tareas: [
    {
      titulo: 'Llenar tu informe semanal',
      cuando: 'Cada semana.',
      pasos: [
        'Entra a **Informe semanal de Diseño** y toca [[Ver semana]].',
        'En «Actividades diarias» elige la OT, tu nombre en «Responsable», la actividad, el componente y el día, y toca [[Anotar actividad]]. Si la OT no te sale, pídele a Diseño que te agregue en «Personas que elaboran los planos».',
        'Llena «Contenido del informe», una idea por línea. Si dudas qué va en «Resumen», toca la «i» que está a su lado.',
        'Toca [[Guardar informe]]: queda en borrador y todavía no le llega a nadie.',
        'Cuando esté completo, toca [[Enviar a Diseño]]. Lo revisa Diseño e Ingeniería. Si te lo devuelve, te llega el aviso y el motivo sale arriba: corrige, toca [[Guardar informe]] y otra vez [[Enviar a Diseño]].',
        'Los que dejaste sin enviar salen en «Tus informes por terminar».',
      ],
      captura: {
        ruta: '/diseno/informe-semanal',
        antes: async (p) => {
          await p.locator('#actividades-diarias').evaluate((e) => e.scrollIntoView({ block: 'start' }))
          await p.waitForTimeout(600)
        },
        pie: 'Informe semanal: aquí anotas cada actividad con su OT y su día.',
      },
    },
    {
      titulo: 'Pedir material para una OT',
      cuando: 'Cuando necesitas algo para la unidad de una OT.',
      pasos: [
        'Entra a **Requerimientos** y toca el N.º de la OT. Arriba ves su código, la placa y el cliente; abajo, lo que ya se pidió para ella.',
        'Toca [[Añadir requerimiento]]. El código de la OT ya viene puesto.',
        'Elige cada insumo del catálogo (puedes filtrar por grupo) y escribe su cantidad. Con [[Agregar insumo]] sumas otro.',
        'Toca [[Registrar y mandar a Requerimientos]]. Requerimientos lo valida, pone el área y lo pasa a Almacén.',
        'Si algo pasa del metrado de Diseño, te llega el aviso para escribir su sustento en la misma OT.',
      ],
      captura: {
        ruta: '/requerimientos',
        antes: async (p) => {
          await p.locator('main a', { hasText: '0001-2026' }).first().click()
          await p.waitForLoadState('networkidle')
          await p.getByRole('button', { name: 'Añadir requerimiento' }).click()
          await p.waitForTimeout(1200)
        },
        pie: 'La ventana «Añadir requerimiento» de una OT: solo los insumos y su cantidad.',
      },
    },
    {
      titulo: 'Ver la orden de trabajo',
      cuando: 'Cuando necesitas los datos de la unidad para tu informe o tu diseño.',
      pasos: ['Entra a **Órdenes de trabajo**: la última que ingresó sale primero, con el cliente y la unidad.', 'Busca por cliente, placa o código, y toca el N.º de la OT.', 'Abre el PDF de la orden: es la misma OT en papel.', 'Si encuentras un error, toca [[Anotar observación]] debajo del PDF: elige el área y escribe qué está mal. A esa área le llega el aviso.'],
      captura: {
        ruta: '/ordenes',
        antes: async (p) => {
          await p.locator('main a[href*="/ordenes/"]:visible', { hasText: '0001-2026' }).first().click()
          await p.waitForURL(/ordenes\/.+/)
          await p.waitForTimeout(1200)
        },
        pie: 'Una OT abierta: el PDF de la orden y, debajo, sus observaciones.',
      },
    },
  ],
  pantallas: {
    '/ordenes': { nota: 'Eso es la tarjeta de arriba, «Tu trabajo por OT». Debajo está la lista de todas las OT. Al abrir una ves solo la orden en PDF y sus observaciones.' },
    '/requerimientos': { nota: 'El requerimiento lleva solo los insumos y su cantidad, del catálogo de Almacén. Un RQ enviado no se corrige ni se anula desde tu cuenta: si algo salió mal, o el material no está en el catálogo, avísale a Requerimientos.' },
  },
}

export default puesto
