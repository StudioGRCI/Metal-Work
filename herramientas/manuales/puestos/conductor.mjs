// Conductor (CONDUCTOR). La OC de las áreas no le llega (PR 348). Desde el PR 423, la compra que Logística corrige y
// vuelve a esperar a Gerencia no se sale a recoger: se lo dice la pantalla y le avisa la campana. La guía, en el visor (PR 427).
const puesto = {
  archivo: 'Manual-del-Conductor',
  cuenta: 'conductor',
  titulo: 'Conductor',
  subtitulo: 'Los recojos del día, en orden, desde el teléfono',
  ficha: [
    ['Cuenta', 'conductor@\nmetalworkperusac.com'],
    ['Área', 'Logística'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro:
    'El conductor ve las compras que Logística le programó, en el orden en que tiene que recogerlas, con su peso y su guía de remisión, y marca cada paso: salgo, la recogí, la dejé en almacén.',
  columnas: {
    ves: ['**Logística**: Recojos.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: ['Cada **paso del recojo**, con la foto de la guía firmada o del bulto si quieres.', '«**No se pudo recoger**», con su motivo.'],
    noTeToca: ['Decidir qué se recoge y en qué orden: Logística.', 'Aprobar la compra: Gerencia General.', 'Recepcionar el material: Almacén.', 'Lo que compran las áreas para su oficina: lo recibe el área, no pasa por ti.'],
  },
  nuevo: [
    '**La compra que Logística corrige después de aprobada** espera otra vez a Gerencia. Mientras tanto no salgas por ella: si tocas «Salgo a recoger», la pantalla te lo dice.',
    'La campana te avisa qué hacer: «Ya puedes recoger la OC…» cuando Gerencia la aprueba, o «No recojas la OC…» si la rechaza. En ese caso sale de tu lista.',
    'La **guía de remisión se abre ahí mismo**, encima de tus recojos: la acercas con los dedos y, al cerrarla, sigues en la misma parada.',
  ],
  tareas: [
    {
      titulo: 'Hacer tus recojos',
      cuando: 'Cada salida.',
      pasos: [
        'Entra a **Recojos**: las compras van en el orden en que tienes que recogerlas, con su peso y su guía. Desde cada parada llamas al proveedor y abres el mapa.',
        'Toca «Salgo a recoger» cuando vas al proveedor. Si te dice que la compra espera la aprobación de Gerencia, no vayas por ella: déjala en tu lista.',
        'Toca «Ya la recogí» al salir con el material; si quieres, con una foto de la guía firmada o del bulto. Si no te la dieron, toca «No se pudo recoger» y escribe el motivo: vuelve a Logística.',
        'Toca «La dejé en almacén» solo cuando ya la entregaste: pasa a Almacén, que la valida, y no se deshace.',
      ],
      captura: { ruta: '/recojos', pie: 'Recojos: cada parada con su dirección, su peso, su guía y su botón.' },
    },
    {
      titulo: 'Cuando Logística corrige una compra de tu lista',
      cuando: 'Si la pantalla dice que la compra espera la aprobación de Gerencia.',
      pasos: [
        'Si todavía no sales, no vayas por ella. Sigue con las otras y espera el aviso «Ya puedes recoger la OC…».',
        'Si ya ibas en camino, termina de recogerla y toca «Ya la recogí». Para dejarla en almacén, espera el aviso «Ya puedes dejar la OC…».',
        'Si te llega «No recojas la OC…», Gerencia la rechazó: ya salió de tu lista.',
      ],
    },
  ],
}

export default puesto
