// Colaborador de Diseño (DISENO_COLABORADOR). Menú corto desde el 2026-12-07 (PR 355 a 357).
const puesto = {
  archivo: 'Manual-de-Colaborador-de-Diseno',
  cuenta: 'colaborador',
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
    registras: ['Tu **informe semanal**.', 'El **requerimiento** de material de una OT: los insumos y su cantidad.', 'El **sustento** de lo que pediste por encima del metrado, si Requerimientos te lo pide.'],
    noTeToca: [
      'Aprobar el informe: lo aprueba Diseño e Ingeniería.',
      'Poner el área y para qué es el RQ: lo completa Requerimientos al validarlo.',
      'Corregir o anular un RQ ya enviado: se lo pides a Requerimientos.',
      'Cargar la lista de materiales, planos o etapas: Diseño e Ingeniería.',
    ],
  },
  nuevo: [
    'Tu menú es más corto: **Informe semanal**, **Órdenes de trabajo**, **Requerimientos** y **Materiales** en consulta. Ya no tienes Observaciones de calidad, Gestión de materiales ni Stock en almacén.',
    '**Órdenes de trabajo** sale por ingreso, la última primero, con el cliente y la unidad; al abrir una ves solo la orden en PDF, como en papel.',
    '**Requerimientos** te abre la lista de OT. En cada una, [[Añadir requerimiento]] con el código ya puesto, y debajo todo lo que se pidió para esa OT.',
    'El requerimiento lleva **solo los insumos y su cantidad**, del catálogo de Almacén. Requerimientos pone el área, para qué es y la justificación al validarlo. Lo que no está en el catálogo se lo pides a Requerimientos.',
    'Un RQ enviado **no se corrige ni se anula** desde tu cuenta: si algo salió mal, avísale a Requerimientos.',
  ],
  tareas: [
    {
      titulo: 'Llenar tu informe semanal',
      cuando: 'Cada semana.',
      pasos: [
        'Entra a **Informe semanal de Diseño** y toca [[Ver semana]].',
        'Anota cada actividad con su OT. Si dudas qué va en «Resumen», toca «Qué es Resumen».',
        'Toca [[Guardar informe]]. Lo revisa Diseño e Ingeniería; si lo observa, el motivo sale arriba y te llega el aviso.',
      ],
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
      pasos: ['Entra a **Órdenes de trabajo**: la última que ingresó sale primero, con el cliente y la unidad.', 'Busca por cliente, placa o código, y toca el N.º de la OT.', 'Abre el PDF de la orden: es la misma OT en papel.'],
    },
  ],
}

export default puesto
