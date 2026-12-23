import { Insignia } from '@/components/ui/etiqueta-estado'
import { reglasDeLaOt } from '@/lib/datos/estado-de-la-ot'
import { garantiaTerminada } from '@/lib/datos/ordenes'
import { loQueHaceTerminarElTrabajo } from '@/lib/dominio/estado-de-la-ot'
import { fechaHora, puesto } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'

import { TerminarGarantia } from './terminar-garantia'

/** Estados en los que la OT ya cuenta como terminada sin la marca. */
const YA_TERMINADA = ['TERMINADA', 'ENTREGADA', 'FACTURADA']

type OrdenDeGarantia = {
  id: string
  numero: string
  estado: string
  tipo_trabajo: string
  /** De qué registro sale su estado: `SALIDA_DEL_VEHICULO` dice que su vehículo ya salió. */
  estado_segun?: string | null
  /** La OT lleva su plan de etapas: con la regla de las etapas y fechas puesta, sin fechas no pasa a «Terminada». */
  plan_etapas_manual?: boolean | null
}

/**
 * Las OT cuyo trabajo lo da por terminado Administración, porque no van por el
 * código de una unidad: la garantía (migración 20261021120000) y el
 * mantenimiento, que va por el número de su OT (20261120500000). La que va por
 * un código sin etapas la termina también Administración, con otro botón
 * (`termino-de-la-ot.tsx`).
 */
const SE_TERMINAN_A_MANO = {
  GARANTIA: {
    terminada: 'Garantía terminada',
    porTerminar: 'Garantía por terminar',
    paraQuienTermina: 'Cuando el taller avise que terminó, dala por terminada: después, el vehículo sale con el visto de Tesorería en el registro de vehículos.',
    paraLosDemas: 'Administración la da por terminada cuando el taller avise; hasta entonces el vehículo no sale.',
  },
  MANTENIMIENTO: {
    terminada: 'Mantenimiento terminado',
    porTerminar: 'Mantenimiento por terminar',
    paraQuienTermina: 'Cuando el taller avise que terminó, dalo por terminado: después, el vehículo sale con el visto de Tesorería en el registro de vehículos.',
    paraLosDemas: 'Administración lo da por terminado cuando el taller avise; hasta entonces el vehículo no sale.',
  },
} as const

function seTerminaAMano(tipo: string): tipo is keyof typeof SE_TERMINAN_A_MANO {
  return tipo in SE_TERMINAN_A_MANO
}

/**
 * Junto al estado en el título: en una garantía o un mantenimiento no hay un
 * avance que llegue al 100 %, y lo que de verdad dice dónde está es si ya se
 * terminó. Desde la entrega 2 del plan de áreas independientes la marca
 * también mueve el estado: la OT pasa a «Terminada» sola y esta insignia deja
 * de hacer falta. Con ese candado puesto otra vez, la OT se queda «Aprobada».
 */
export async function InsigniaDeGarantia({ orden }: { orden: OrdenDeGarantia }) {
  if (!seTerminaAMano(orden.tipo_trabajo) || orden.estado === 'BORRADOR' || orden.estado === 'ANULADA') return null
  if (YA_TERMINADA.includes(orden.estado)) return null
  const textos = SE_TERMINAN_A_MANO[orden.tipo_trabajo]
  const marca = await garantiaTerminada(orden.id)
  return marca ? <Insignia tono="exito">{textos.terminada}</Insignia> : <Insignia tono="aviso">{textos.porTerminar}</Insignia>
}

/**
 * El trabajo terminado, en la cabecera de la OT de garantía o de
 * mantenimiento. Lo da por terminado Administración cuando el taller avisa,
 * y es lo que espera la salida del vehículo junto con el visto de Tesorería.
 * Con el estado saliendo de lo registrado (migración 20261221100000), esa
 * marca es además lo que termina la OT: la base la pasa a «Terminada». Antes
 * de la aprobación de Gerencia, o anulada, no hay nada que decir.
 */
export async function GarantiaDeOrden({ orden, perfil }: { orden: OrdenDeGarantia; perfil: PerfilSesion }) {
  if (!seTerminaAMano(orden.tipo_trabajo) || orden.estado === 'BORRADOR') return null
  const textos = SE_TERMINAN_A_MANO[orden.tipo_trabajo]

  // La marca se ve también si después se anuló la OT: es la que dejó salir al vehículo.
  const marca = await garantiaTerminada(orden.id)
  if (marca) {
    return (
      <p role="status" className="mb-4 rounded-[var(--radius-base)] bg-exito-suave px-3 py-2 text-sm text-exito">
        <strong>{textos.terminada}</strong> el {fechaHora(marca.terminada_en)}
        {marca.quien ? ` por ${puesto(marca.quien)}` : ''}
        {marca.nota ? `: ${marca.nota.replace(/[\s.]+$/, '')}.` : '.'}
        {/* Su vehículo ya salió (o ya se facturó): no se dice cómo sale. La
            entregada por el acta opcional puede seguir en la planta, y ahí sí. */}
        {orden.estado === 'FACTURADA' || (orden.estado === 'ENTREGADA' && orden.estado_segun === 'SALIDA_DEL_VEHICULO')
          ? null
          : ' Si su vehículo está en la planta, sale con el visto de Tesorería en el registro de vehículos.'}
      </p>
    )
  }
  if (orden.estado === 'ANULADA' || YA_TERMINADA.includes(orden.estado)) return null

  // Lo que la ventana dice del estado antes de confirmar sigue a la regla de
  // hoy: quitada, la OT pasa a «Terminada»; frenando, no cambia; y con la de las
  // etapas y fechas puesta, la que lleva su plan pasa cuando las tenga. Las
  // reglas ya las pidió la cabecera en este mismo pedido (`cache`).
  const termina = puede(perfil, 'ordenes.editar')
  const loDelEstado = termina
    ? loQueHaceTerminarElTrabajo(orden.estado, await reglasDeLaOt(), Boolean(orden.plan_etapas_manual))
    : null

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso">
      <p>
        <strong>{textos.porTerminar}.</strong>{' '}
        {termina ? textos.paraQuienTermina : textos.paraLosDemas}
      </p>
      {termina && <TerminarGarantia ordenId={orden.id} numero={orden.numero} tipo={orden.tipo_trabajo} loDelEstado={loDelEstado} />}
    </div>
  )
}
