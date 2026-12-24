// Portería (PORTERIA). Áreas conectadas, entrega 5A (PR 404): marca por confirmar a quien todavía no está
// en Personal (regla 30), y RR. HH. lo confirma después. PR 448: la tardanza que RR. HH. justifica se lee en su marca.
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
    noTeToca: ['Anular marcas de otros días: RR. HH.', 'Descontar tardanzas: sale solo, en Tardanzas, que lleva RR. HH. Ahí también se justifican.'],
  },
  nuevo: [
    '**Marcas a quien todavía no está en Personal**: si no sale al buscarlo, la pantalla te ofrece marcar su ingreso por confirmar con sus nombres y apellidos. Esa marca queda aparte, en «Por confirmar»: no cuenta para su asistencia ni su pago hasta que RR. HH. la confirma con su ficha. Su salida la marcas desde su misma tarjeta.',
    '**Si tu sesión se cierra mientras marcas**, la marca no se pierde de vista: sale arriba, en «Lo que no se envió», con el aviso «Tu sesión se cerró». Entra con tu contraseña en otra pestaña, vuelve a esta y toca «Reintentar», sin recargar.',
    'Si RR. HH. **justifica una tardanza** de hoy, la marca dice «Tarde …, justificada». La hora no cambia: tú marcas igual que siempre.',
  ],
  tareas: [
    {
      titulo: 'Marcar el ingreso y la salida',
      cuando: 'Cada vez que alguien entra o sale.',
      pasos: [
        'Entra a **Asistencia** y busca a la persona por su nombre o por los 8 dígitos de su DNI.',
        'Toca «Ingreso» cuando la persona entra y «Salida» cuando se va. La hora la pone el sistema.',
        'Apenas entra la marca, arriba sale de quién fue y a qué hora, con el botón para anularla si no era.',
        '«Dentro ahora» y «Todavía no llegan» son para mirar: se marca en «Todos». Si no hay señal, la marca queda en «Sin confirmar»: no cierres la pantalla y, cuando vuelva, toca «Reintentar». No marca dos veces.',
      ],
    },
    {
      titulo: 'Marcar a alguien que no está en Personal',
      cuando: 'Cuando llega alguien nuevo y RR. HH. todavía no hizo su ficha.',
      pasos: [
        'En **Asistencia**, búscalo por su apellido, como a cualquiera. Si no está, la pantalla te lo dice y te ofrece marcarlo igual.',
        'Escribe sus nombres y sus apellidos como figuran en su DNI, y toca [[Marcar su ingreso por confirmar]].',
        'Su tarjeta aparece en «Por confirmar», con la hora que puso el sistema. A la salida lo marcas igual, desde su misma tarjeta.',
        'RR. HH. recibe el aviso. Cuando lo confirma con su ficha, sus marcas pasan a su asistencia; si no era del personal (un visitante), lo descarta con su motivo.',
      ],
      captura: {
        ruta: '/rrhh/asistencia',
        antes: async (p) => {
          await p.getByRole('searchbox', { name: 'Buscar por nombre o DNI' }).fill('Zevallos')
          await p.getByRole('button', { name: 'Marcar su ingreso por confirmar' }).waitFor()
        },
        pie: 'Cuando nadie coincide, abajo se marca su ingreso por confirmar.',
      },
    },
  ],
}

export default puesto
