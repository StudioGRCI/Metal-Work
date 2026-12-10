// Garantías: no es un puesto. Ventas registra, Administración atiende y Calidad cierra, cada uno con su cuenta.
// Sin cambios desde el 28/11.
const puesto = {
  archivo: 'Manual-de-Garantias',
  cuenta: 'ventas',
  titulo: 'Garantías',
  subtitulo: 'El reclamo del cliente, desde que llega hasta que se cierra con su causa',
  soloRutas: ['/garantias'],
  sinDashboard: true,
  sinReportar: true,
  ficha: [
    ['Cuentas', 'Ventas, Gerencia Comercial, Administración y Calidad', 'Cada una con su propio usuario'],
    ['Consulta', 'Gerencia General'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseñas', 'En el PDF «Accesos por puesto»'],
  ],
  intro:
    'Cuando un cliente reclama por una unidad, Ventas lo registra, Administración abre la OT de garantía y Calidad anota por qué falló. El sistema le avisa a cada uno cuando le toca y guarda todo el camino del reclamo.',
  columnas: [
    { titulo: 'Ventas registra', tono: 'ves', items: ['El Agente de Ventas y Gerencia Comercial anotan el reclamo del cliente, con fotos.', 'Ven todos los reclamos y cómo va cada uno.', 'Pueden anular uno que todavía no tiene OT, con su motivo.'] },
    { titulo: 'Administración atiende', tono: 'reg', items: ['Recibe el aviso de cada reclamo.', 'Abre su OT de garantía, o lo cierra como «No procede» con su motivo.', 'Da el trabajo por terminado en la OT.'] },
    { titulo: 'Calidad cierra', tono: 'no', items: ['Con la garantía terminada, anota la causa: por qué falló.', 'Con la causa, el reclamo queda cerrado.', 'Gerencia General consulta todos, sin registrar.'] },
  ],
  nota: 'Garantías no tiene una cuenta propia: cada puesto hace su parte con la cuenta que ya usa. Cada reclamo lleva su número RG y no se borra nunca: se anula con motivo o se cierra con su causa.',
  tareas: [
    {
      titulo: 'Ventas: registrar el reclamo',
      cuando: 'Cuando un cliente vuelve con su unidad por algo que hizo el taller.',
      pasos: [
        'Entra a **Garantías** y toca [[Registrar reclamo]].',
        'Elige la unidad: búscala por placa, código interno o cliente. El cliente sale solo de la unidad. Si no está, regístrala primero en Unidades.',
        'Escribe qué reclama el cliente, con sus palabras: qué falla, dónde y desde cuándo. Anota quién lo trae y su contacto, y pon hasta 4 fotos.',
        'Regístralo. Sale con su número RG y le llega a Administración.',
      ],
      captura: {
        ruta: '/garantias',
        antes: async (p) => {
          await p.getByRole('button', { name: 'Registrar reclamo' }).click()
          await p.waitForTimeout(1000)
        },
        pie: 'La ventana «Registrar un reclamo de garantía», con la cuenta de Ventas.',
      },
    },
    {
      titulo: 'Administración: abrir la OT de garantía, o cerrarlo',
      cuando: 'Cuando llega el aviso «Reclamo de garantía RG-…». El reclamo dice «Espera su OT».',
      pasos: [
        'Abre el reclamo desde el aviso o desde Garantías.',
        'Si procede, abre su OT de garantía: es la OT de garantía de siempre, que aprueba Gerencia, ya enlazada al reclamo. Si la OT ya existía, enlázala.',
        'Si no es una garantía, ciérralo como «No procede» y escribe por qué.',
        'Cuando el taller termina, da la garantía por terminada en la orden de trabajo. Eso le avisa a Calidad.',
      ],
      captura: {
        cuenta: 'administracion',
        ruta: '/garantias',
        antes: async (p) => {
          await p.locator('main a', { hasText: /^RG-/ }).first().click()
          await p.waitForLoadState('networkidle')
          await p.waitForTimeout(800)
        },
        pie: 'El reclamo como lo ve Administración, con sus botones arriba.',
      },
    },
    {
      titulo: 'Calidad: anotar la causa y cerrar',
      cuando: 'Cuando la garantía de la OT está terminada.',
      pasos: [
        'Abre el reclamo en **Garantías**.',
        'Elige la causa (Fabricación, Material, Montaje, Uso del cliente, Desgaste u Otra) y escribe qué pasó.',
        'Anota y cierra. Ventas y Gerencia ven el reclamo cerrado, con su OT y su causa.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va un reclamo',
      alFinal: true,
      tabla: [
        ['Dice', 'Quién lo tiene y qué sigue'],
        ['Espera su OT', 'Administración: abre la OT de garantía o lo cierra como «No procede».'],
        ['En el taller', 'El taller, con su OT: se hace el trabajo y Administración lo da por terminado.'],
        ['Espera la causa', 'Calidad: anota la causa y se cierra.'],
        ['Cerrado', 'Nadie: queda como evidencia, con su OT y su causa.'],
        ['Su OT se anuló', 'Administración: enlaza otra OT de garantía o lo cierra como «No procede».'],
        ['No procede · Anulado', 'Nadie: quedó sin OT, con su motivo escrito. No se borra.'],
      ],
    },
  ],
}

export default puesto
