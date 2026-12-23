// Garantías: no es un puesto. Ventas registra, Administración atiende y Calidad cierra, cada uno con su cuenta.
// Áreas conectadas, entrega 6B (PR 409): la unidad que no está en la lista va «por confirmar» y Diseño la confirma
// (regla 4); Calidad anota la causa con el taller trabajando y el reclamo se cierra al terminar la garantía (regla 5).
// La OT de garantía se crea en el sistema desde el reclamo, con su cliente y su unidad puestos (PR 392). Las fotos, en el visor (PR 427).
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
    'Cuando un cliente reclama por una unidad, Ventas lo registra, Administración abre la OT de garantía y Calidad anota por qué falló. Si la unidad no está en la lista, Ventas la describe y Diseño confirma cuál es. El sistema le avisa a cada uno cuando le toca y guarda todo el camino del reclamo.',
  columnas: [
    { titulo: 'Ventas registra', tono: 'ves', items: ['El Agente de Ventas y Gerencia Comercial anotan el reclamo del cliente, con fotos.', 'Ven todos los reclamos y cómo va cada uno.', 'Pueden anular uno que todavía no tiene OT, con su motivo.'] },
    { titulo: 'Administración atiende', tono: 'reg', items: ['Recibe el aviso de cada reclamo.', 'Abre su OT de garantía, o lo cierra como «No procede» con su motivo.', 'Da el trabajo por terminado en la OT.'] },
    { titulo: 'Calidad cierra', tono: 'no', items: ['Anota la causa en cuanto la sabe, con el taller trabajando o con la garantía terminada.', 'El reclamo se cierra cuando están la causa y la garantía terminada.', 'Gerencia General consulta todos, sin registrar.'] },
  ],
  nota: 'Garantías no tiene una cuenta propia: cada puesto hace su parte con la cuenta que ya usa. Cada reclamo lleva su número RG y no se borra nunca: se anula con motivo o se cierra con su causa.',
  nuevo: [
    '**La unidad que no está en la lista ya no detiene el reclamo**: Ventas la describe, sale con «Unidad por confirmar» y Diseño la confirma en Unidades.',
    '**Calidad anota la causa sin esperar al taller**: el reclamo queda en «Causa anotada» y se cierra cuando la garantía se da por terminada.',
    '**La OT de garantía se crea en el sistema**, desde el reclamo: ya trae el cliente y la unidad, su número sale solo y el sistema arma su PDF.',
    'Las **fotos del reclamo se abren ahí mismo**, encima de la pantalla: las acercas, las giras y pasas de una a otra con «Siguiente».',
  ],
  tareas: [
    {
      titulo: 'Ventas: registrar el reclamo',
      cuando: 'Cuando un cliente vuelve con su unidad por algo que hizo el taller.',
      pasos: [
        'Entra a **Garantías** y toca [[Registrar reclamo]].',
        'Elige la unidad: búscala por placa, código interno o cliente. El cliente sale solo de la unidad. Si no está, elige «No está: la describo», el cliente, y escribe cómo es: va «por confirmar» y Diseño la confirma en Unidades.',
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
        'Si procede, toca «Abrir su OT de garantía»: el cliente y la unidad ya vienen del reclamo. Describe el trabajo y toca «Registrar la OT». El número sale solo, el sistema arma su PDF y la OT queda enlazada al reclamo. La aprueba Gerencia. Si la OT ya existía, enlázala.',
        'Si no es una garantía, ciérralo como «No procede» y escribe por qué.',
        'Si dice «Unidad por confirmar», espera a que Diseño la confirme: entonces abres su OT.',
        'Cuando el taller termina, en la OT toca «Dar por terminada la garantía». Si Calidad ya anotó la causa, el reclamo se cierra; si no, le avisa a Calidad.',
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
      cuando: 'En cuanto se sabe por qué falló: con la OT de garantía en el taller, o con la garantía terminada.',
      pasos: [
        'Abre el reclamo en **Garantías** y toca «Anotar la causa».',
        'Elige la causa (Fabricación, Material, Montaje, Uso del cliente, Desgaste u Otra) y escribe qué pasó. Revísalo: no se cambia después.',
        'Con el taller trabajando, el reclamo queda en «Causa anotada» hasta que Administración termine la garantía. Con la garantía terminada, «Anotar y cerrar» lo cierra. Ventas y Gerencia ven el reclamo cerrado, con su OT y su causa.',
      ],
    },
  ],
  secciones: [
    {
      titulo: 'Cómo va un reclamo',
      alFinal: true,
      tabla: [
        ['Dice', 'Quién lo tiene y qué sigue'],
        ['Unidad por confirmar', 'Diseño: confirma la unidad en Unidades, y entonces Administración abre su OT.'],
        ['Espera su OT', 'Administración: abre la OT de garantía o lo cierra como «No procede».'],
        ['En el taller', 'El taller, con su OT: se hace el trabajo y Administración lo da por terminado.'],
        ['Causa anotada', 'Administración: Calidad ya anotó la causa; se cierra cuando la garantía se da por terminada.'],
        ['Espera la causa', 'Calidad: anota la causa y se cierra.'],
        ['Cerrado', 'Nadie: queda como evidencia, con su OT y su causa.'],
        ['Su OT se anuló', 'Administración: enlaza otra OT de garantía o lo cierra como «No procede».'],
        ['No procede · Anulado', 'Nadie: quedó sin OT, con su motivo escrito. No se borra.'],
      ],
    },
  ],
}

export default puesto
