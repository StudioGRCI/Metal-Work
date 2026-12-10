// Portería (PORTERIA). Sin cambios de pantalla desde el 28/11.
const puesto = {
  archivo: 'Manual-de-Porteria',
  cuenta: 'porteria',
  titulo: 'Portería',
  subtitulo: 'El ingreso y la salida de cada persona',
  ficha: [
    ['Cuenta', 'porteria@\nmetalworkperusac.com'],
    ['Área', 'Portería'],
    ['Se entra por', 'metalworkperu.app'],
    ['Contraseña', 'En el PDF «Accesos por puesto»', 'Se puede cambiar con «Restablecer contraseña»'],
  ],
  intro: 'La portería marca el ingreso y la salida de cada persona. La hora la pone el sistema; si entra después de su hora, queda la tardanza.',
  columnas: {
    ves: ['**Portería**: Asistencia.', '**Reportar**: Reportar incidente y Reportar avería.'],
    registras: ['El **ingreso** y la **salida** de cada persona, y la anulación de una marca de hoy que no era.'],
    noTeToca: ['Anular marcas de otros días: RR. HH.', 'Descontar tardanzas: sale solo, en Tardanzas, que lleva RR. HH.'],
  },
  tareas: [
    {
      titulo: 'Marcar el ingreso y la salida',
      cuando: 'Cada vez que alguien entra o sale.',
      pasos: [
        'Entra a **Asistencia**.',
        'Toca «Ingreso» cuando la persona entra y «Salida» cuando se va. La hora la pone el sistema.',
        'Apenas entra la marca, arriba sale de quién fue y a qué hora, con el botón para anularla si no era.',
        '«Dentro ahora» y «Todavía no llegan» son para mirar: se marca en «Todos». Sin señal, «Reintentar» no marca dos veces.',
      ],
    },
  ],
}

export default puesto
