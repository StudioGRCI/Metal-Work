/**
 * Lo que la lista y la ficha del vehículo dicen de su salida cuando no la da el
 * avance del código sino su OT (`garantia_ot` y `garantia_estado` de
 * `vehiculos_estado_de_salida`): la garantía y el mantenimiento, que Administración
 * da por terminados, y desde la migración 20270101100000 también el vehículo
 * cuya OT anuló Gerencia con él adentro, y el de un código sin etapas que
 * Administración dio por terminado.
 */
export function comoVaLaOtDelVehiculo(motivo: string, estado: string | null): { corto: string; titulo: string; situacion: string } {
  const terminada = estado === 'TERMINADA'
  if (motivo === 'MANTENIMIENTO') {
    return {
      corto: 'Mantenimiento OT',
      titulo: 'OT de mantenimiento',
      situacion: terminada ? 'terminado' : estado === 'ANULADA' ? 'OT anulada' : 'por terminar',
    }
  }
  if (motivo === 'GARANTIA') {
    return {
      corto: 'Garantía OT',
      titulo: 'OT de garantía',
      situacion: terminada ? 'terminada' : estado === 'ANULADA' ? 'OT anulada' : 'por terminar',
    }
  }
  return {
    corto: 'OT',
    titulo: 'OT',
    situacion: terminada ? 'terminada por Administración' : estado === 'ANULADA' ? 'anulada' : 'por terminar',
  }
}

/**
 * Lo que sigue al avance en la fila: con el 100 % puede faltar todavía que un
 * área cierre su etapa (la base no deja ni pedir la revisión), y después, el
 * visto de Tesorería. Con menos del 100 %, la cifra ya lo dice.
 */
export function loQueSigueAlAvance(estado: { avance: number | null; falta_para_pedir: string | null; falta_para_salir: string | null }): string {
  if (estado.avance !== 100 || !estado.falta_para_salir) return ''
  return estado.falta_para_pedir ? 'faltan etapas por cerrar' : 'falta Tesorería'
}

/**
 * Lo que detiene la salida cuando el trabajo ya está hecho: es la excepción, y lo
 * único que la lista pinta en ámbar. Con el trabajo a medias devuelve vacío: así
 * está toda fabricación en planta, y un aviso en todas las filas deja de avisar.
 */
export function loQueDetieneLaSalida(estado: {
  avance: number | null
  falta_para_pedir: string | null
  falta_para_salir: string | null
  garantia_ot: string | null
}): string {
  if (!estado.falta_para_salir) return ''
  if (estado.garantia_ot) return estado.falta_para_pedir ? '' : 'falta Tesorería'
  return loQueSigueAlAvance(estado)
}
