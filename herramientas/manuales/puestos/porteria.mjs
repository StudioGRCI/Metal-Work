// Portería (PORTERIA). Áreas conectadas, entrega 5A (PR 404): marca por confirmar a quien todavía no está
// en Personal (regla 30), y RR. HH. lo confirma después.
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
    registras: ['El **ingreso** y la **salida** de cada persona, también de quien todavía no está en Personal, y la anulación de una marca de hoy que no era.'],
    noTeToca: ['Anular marcas de otros días: RR. HH.', 'Descontar tardanzas: sale solo, en Tardanzas, que lleva RR. HH.'],
  },
  nuevo: [
    '**Marcas a quien todavía no está en Personal**: si no sale al buscarlo, la pantalla te ofrece marcar su ingreso por confirmar con sus nombres y apellidos. Esa marca queda aparte, en «Por confirmar»: no cuenta para su asistencia ni su pago hasta que RR. HH. la confirma con su ficha. Su salida la marcas desde su misma tarjeta.',
  ],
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
    {
      titulo: 'Marcar a alguien que no está en Personal',
      cuando: 'Cuando llega alguien nuevo y RR. HH. todavía no hizo su ficha.',
      pasos: [
        'En **Asistencia**, búscalo por su nombre, como a cualquiera. Si no está, la pantalla te lo dice y te ofrece marcarlo igual.',
        'Escribe sus nombres y sus apellidos como figuran en su DNI, y toca «Marcar su ingreso por confirmar».',
        'Su tarjeta aparece en «Por confirmar», con la hora que puso el sistema. A la salida lo marcas igual, desde su misma tarjeta.',
        'RR. HH. recibe el aviso. Cuando lo confirma con su ficha, sus marcas pasan a su asistencia; si no era del personal (un visitante), lo descarta con su motivo.',
      ],
    },
  ],
}

export default puesto
