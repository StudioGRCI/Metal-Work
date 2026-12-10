// Conductor (CONDUCTOR). Sin cambios de pantalla desde el 28/11. La OC de las áreas no le llega (PR 348).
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
    noTeToca: ['Decidir qué se recoge y en qué orden: Logística.', 'Recepcionar el material: Almacén.', 'Lo que compran las áreas para su oficina: lo recibe el área, no pasa por ti.'],
  },
  tareas: [
    {
      titulo: 'Hacer tus recojos',
      cuando: 'Cada salida.',
      pasos: [
        'Entra a **Recojos**: las compras van en el orden en que tienes que recogerlas, con su peso y su guía. Desde cada parada llamas al proveedor y abres el mapa.',
        'Toca «Salgo a recoger» cuando vas al proveedor.',
        'Toca «Ya la recogí» al salir con el material; si quieres, con una foto de la guía firmada o del bulto.',
        'Toca «La dejé en almacén» al entregarla. Si no se pudo, «No se pudo recoger» con el motivo.',
      ],
    },
  ],
}

export default puesto
