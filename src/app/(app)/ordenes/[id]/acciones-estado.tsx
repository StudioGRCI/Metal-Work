'use client'

import { useCallback, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import {
  loQueHaceTerminarElTrabajo,
  loQueSigueAlAprobar,
  mesesDeGarantiaQueProponeElActa,
  porQueElActaNoProponeGarantia,
  seDaPorTerminadaAMano,
  seDeshaceSuTermino,
  soloCambiaDeEstadoHoy,
  type ComoTerminaLaOt,
  type ReglasDeLaOt,
} from '@/lib/dominio/estado-de-la-ot'
import { ESTADO_OT, definir } from '@/lib/dominio/estados'
import { useEnvio } from '@/lib/envio'

import { cambiarEstadoOrden, registrarEntrega } from '../acciones'
import { DarPorTerminada, DeshacerElTermino } from './termino-de-la-ot'

type Transicion = {
  estado: string
  etiqueta: string
  /** Basta con uno de estos, que es lo mismo que exige la base. */
  permisos: string[]
  /** Pide un motivo, que queda en la trazabilidad. */
  motivo?: boolean
  /** Pregunta antes, diciendo qué pasa: el cambio no se deshace con otro toque. */
  confirmar?: string
}

/**
 * Transiciones que la interfaz ofrece desde cada estado. Es un espejo de
 * ot_transicion_valida y de fn_ot_permiso_por_estado en la base: aquí solo
 * decide qué botones se ven, y la base sigue siendo la que garantiza que el
 * cambio es legítimo.
 *
 * Desde la entrega 2 del plan de áreas independientes el estado sale de lo
 * registrado: el primer registro del taller la inicia y las tres áreas la
 * terminan al cerrar su etapa, sin estos botones. Quedan para quien tiene el
 * permiso, porque la base sigue aceptando el cambio a mano; lo que «Aprobar
 * orden» confirma se arma con las reglas de hoy (`loQueSigueAlAprobar`). La OT
 * de un código sin etapas la da por terminada Administración con su propio
 * botón (`termino-de-la-ot.tsx`), que no es un cambio de estado a mano sino un
 * registro más.
 */
const SIGUIENTES: Record<string, Transicion[]> = {
  BORRADOR: [
    {
      estado: 'APROBADA',
      etiqueta: 'Aprobar orden',
      permisos: ['ordenes.aprobar'],
      // Lo que se confirma depende de las reglas entre áreas: lo pone `AccionesEstado`.
      confirmar: '',
    },
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  APROBADA: [
    { estado: 'PROGRAMADA', etiqueta: 'Programar', permisos: ['ordenes.cambiar_estado'] },
    { estado: 'EN_PROCESO', etiqueta: 'Iniciar trabajo', permisos: ['ordenes.cambiar_estado'] },
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  PROGRAMADA: [
    { estado: 'EN_PROCESO', etiqueta: 'Iniciar trabajo', permisos: ['ordenes.cambiar_estado'] },
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  EN_PROCESO: [
    // Pausar y reanudar los hace también Administración, con su permiso propio
    // (DKS, 2026-11-26; migración 20261126337000).
    { estado: 'PAUSADA', etiqueta: 'Pausar', permisos: ['ordenes.pausar', 'ordenes.cambiar_estado'], motivo: true },
    {
      estado: 'TERMINADA',
      etiqueta: 'Terminar',
      permisos: ['ordenes.cambiar_estado'],
      confirmar: 'La orden queda terminada y deja de correr su plazo. Si después falta algo, se reabre como retrabajo.',
    },
    // Anular también en marcha: el cliente que desiste a mitad de obra es un
    // caso real, y la base lo admite desde EN_PROCESO, PAUSADA y TERMINADA
    // (ot_transicion_valida). Sin el botón, la orden quedaba viva para siempre.
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  PAUSADA: [
    { estado: 'EN_PROCESO', etiqueta: 'Reanudar', permisos: ['ordenes.pausar', 'ordenes.cambiar_estado'] },
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  // CONTROL_CALIDAD sigue en el enum de la base pero ya no se llega a él:
  // el módulo de calidad se retiró. Si una orden vieja lo tuviera, se termina.
  CONTROL_CALIDAD: [
    {
      estado: 'TERMINADA',
      etiqueta: 'Terminar',
      permisos: ['ordenes.cambiar_estado'],
      confirmar: 'La orden queda terminada y deja de correr su plazo.',
    },
  ],
  TERMINADA: [
    { estado: 'EN_PROCESO', etiqueta: 'Reabrir para retrabajo', permisos: ['ordenes.cambiar_estado'] },
    { estado: 'ANULADA', etiqueta: 'Anular', permisos: ['ordenes.anular'], motivo: true },
  ],
  // ENTREGADA no figura como transición a propósito: no se alcanza cambiando el
  // estado -la base rechaza ese UPDATE- sino registrando el acta de conformidad
  // o, desde la entrega 2, con la salida del vehículo que queda en su registro.
  // Facturada la marca la oficina (migración 110); el taller que ya cambiaba
  // estados sigue pudiendo. Sin acta no se ofrece: la base no la deja facturar.
  ENTREGADA: [
    {
      estado: 'FACTURADA',
      etiqueta: 'Marcar facturada',
      permisos: ['ordenes.editar', 'ordenes.cambiar_estado'],
      confirmar: 'Facturada es el último estado de la orden: no tiene vuelta atrás.',
    },
  ],
}

function Falla({ texto }: { texto: string | null }) {
  if (!texto) return null
  return (
    <p role="alert" className="w-full rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
      {texto}
    </p>
  )
}

export function AccionesEstado({
  orden,
  permisos,
  esAdmin,
  reglas,
}: {
  orden: {
    id: string
    estado: string
    /** La abrió el taller; por revisar, la aprueba o rechaza el jefe de producción. */
    abiertaEnTaller?: boolean | null
    /** Entregada y sin acta de conformidad: la entregó la salida del vehículo. Se ofrece el acta y todavía no la factura. */
    sinActa?: boolean
    /** Lo que dejó escrito la base de esa salida («El vehículo salió de la planta el …»). */
    salidaDelVehiculo?: string | null
    /**
     * Tesorería todavía no libera su salida: la base no acepta el acta, así que
     * no se ofrece —ni «Registrar entrega» en la terminada ni «Registrar acta»
     * en la que ya salió— hasta que esté la liberación. La cabecera dice que
     * el acta la espera. Sin el dato no se afirma, y el botón se ofrece.
     */
    sinLiberar?: boolean
    /** Tesorería ya liberó su salida: la ventana del acta no vuelve a pedirlo. Sin el dato no se afirma. */
    yaLiberada?: boolean
    /** El tipo de trabajo, para los meses de garantía que propone el acta. */
    tipoTrabajo?: string | null
    /** De qué salió su estado: la reabierta para retrabajo no se da por terminada aquí. */
    estadoSegun?: string | null
    /** Lleva su plan de etapas: con la regla de las etapas y fechas puesta, sin fechas no pasa a «Terminada». */
    planDeEtapas?: boolean | null
    /** Cómo termina la que va por su código: sin etapas, la da por terminada Administración. */
    termino?: ComoTerminaLaOt | null
  }
  permisos: string[]
  esAdmin: boolean
  /** Las reglas entre áreas de la OT, para lo que confirma «Aprobar orden». */
  reglas: ReglasDeLaOt | null
}) {
  // Lo que pide motivo o confirmación se hace en una ventana. Cada apertura la
  // monta de nuevo (`vez`): así no arrastra el error ni el texto de la anterior.
  const [pendiente, setPendiente] = useState<Transicion | null>(null)
  const [entregando, setEntregando] = useState(false)
  const [vez, setVez] = useState(0)
  // Dar o deshacer el término cambia el botón que se tocó por otro: el cursor se
  // quedaba sin lugar y nadie decía cómo había quedado. Se dice aquí, en una
  // región siempre puesta, mientras la OT siga en el estado del que habla.
  const [paso, setPaso] = useState<{ texto: string; estado: string | null } | null>(null)
  const region = useRef<HTMLParagraphElement>(null)
  const alQuedar = useCallback((texto: string, estado: string | null) => {
    setPaso({ texto, estado })
    requestAnimationFrame(() => region.current?.focus())
  }, [])
  const loQuePaso = paso && (paso.estado === null || paso.estado === orden.estado) ? paso.texto : null

  // Por revisar: el jefe de producción la aprueba o la rechaza con
  // `ordenes.revisar_taller`, el mismo atajo que tiene la base (migración 098).
  // Rechazarla es anularla con motivo, pero se dice como lo que es.
  const porRevisar = Boolean(orden.abiertaEnTaller) && orden.estado === 'BORRADOR'
  const revisa = porRevisar && permisos.includes('ordenes.revisar_taller')

  const sinActa = orden.estado === 'ENTREGADA' && Boolean(orden.sinActa)

  // El código sin etapas: la da por terminada Administración, y lo deshace.
  const termino = orden.termino ?? null
  const delTermino = { estado: orden.estado, estado_segun: orden.estadoSegun ?? null, termino }
  const editaLaOt = esAdmin || permisos.includes('ordenes.editar')
  const daPorTerminada = editaLaOt && seDaPorTerminadaAMano(delTermino, reglas)
  const deshaceElTermino = editaLaOt && seDeshaceSuTermino(delTermino)

  const disponibles = (SIGUIENTES[orden.estado] ?? [])
    .filter(
      (t) =>
        esAdmin ||
        t.permisos.some((p) => permisos.includes(p)) ||
        (revisa && (t.estado === 'APROBADA' || t.estado === 'ANULADA')),
    )
    // Sin acta no se factura (la base lo rechaza): primero el acta, que se ofrece aquí mismo.
    .filter((t) => !(sinActa && t.estado === 'FACTURADA'))
    // Con «Dar por terminada» a la vista, «Terminar» sería otro botón para lo mismo, sin su nota ni su aviso.
    .filter((t) => !(daPorTerminada && t.estado === 'TERMINADA'))
    .map((t) => (porRevisar && t.estado === 'ANULADA' ? { ...t, etiqueta: 'Rechazar' } : t))
    .map((t) => (orden.estado === 'BORRADOR' && t.estado === 'APROBADA' ? { ...t, confirmar: loQueSigueAlAprobar(reglas) } : t))

  // El acta es la única acción que no cambia el estado sino que registra un
  // documento. Va con la orden terminada, que con ella queda entregada, y con la
  // que ya salió de la planta y todavía no la tiene. Mientras Tesorería no
  // libere su salida no se ofrece en ninguna de las dos: la base la rechaza, y
  // la cabecera ya dice que el acta espera la liberación.
  const puedeEntregar =
    (orden.estado === 'TERMINADA' || sinActa) && !orden.sinLiberar && (esAdmin || permisos.includes('ordenes.entregar'))
  // En la garantía y el mantenimiento, con la regla 7 quitada, el acta no se
  // pide: la entrega la salida del vehículo. Si Tesorería liberó por si acaso,
  // el acta se ofrece igual, en segundo plano y con su nombre, «Registrar
  // acta»: «Registrar entrega» en primario se leía como la forma de entregar
  // la unidad, y la tarjeta de abajo dice que no necesita acta.
  const actaOpcional = soloCambiaDeEstadoHoy(orden.tipoTrabajo, reglas)

  if (disponibles.length === 0 && !puedeEntregar && !daPorTerminada && !deshaceElTermino) return null

  function abrir(t: Transicion) {
    setVez((v) => v + 1)
    setPendiente(t)
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {/* Anular va al final y sin borde (decisión 6 del plan de orden y diseño), también
            después de «Registrar entrega». «Rechazar» de la OT por revisar no es un anular de
            una vez sino la otra salida de la decisión de Administración: conserva su borde. */}
        {[
          ...disponibles.filter((t) => t.estado !== 'ANULADA'),
          ...(daPorTerminada ? ['terminar' as const] : []),
          ...(puedeEntregar ? ['entrega' as const] : []),
          ...(deshaceElTermino ? ['deshacer' as const] : []),
          ...disponibles.filter((t) => t.estado === 'ANULADA'),
        ].map((t) =>
          t === 'terminar' ? (
            termino && (
              <DarPorTerminada
                key="terminar"
                ordenId={orden.id}
                termino={termino}
                loDelEstado={loQueHaceTerminarElTrabajo(orden.estado, reglas, Boolean(orden.planDeEtapas))}
                conTramites={orden.tipoTrabajo === 'FABRICACION'}
                alQuedar={alQuedar}
              />
            )
          ) : t === 'deshacer' ? (
            <DeshacerElTermino key="deshacer" ordenId={orden.id} conTramites={orden.tipoTrabajo === 'FABRICACION'} alQuedar={alQuedar} />
          ) : t === 'entrega' ? (
            <Boton
              key="entrega"
              id="registrar-el-acta"
              variante={actaOpcional ? 'secundario' : 'primario'}
              tamano="sm"
              data-registrar-acta={sinActa ? 'tardia' : 'entrega'}
              data-acta-opcional={actaOpcional ? 'si' : undefined}
              onClick={() => {
                setVez((v) => v + 1)
                setEntregando(true)
              }}
            >
              {sinActa || actaOpcional ? 'Registrar acta' : 'Registrar entrega'}
            </Boton>
          ) : t.motivo || t.confirmar ? (
            <Boton
              key={t.estado}
              tamano="sm"
              variante={t.estado === 'ANULADA' ? (porRevisar ? 'contornoPeligro' : 'fantasma') : t.estado === 'APROBADA' ? 'primario' : 'secundario'}
              onClick={() => abrir(t)}
            >
              {t.etiqueta}
            </Boton>
          ) : (
            <BotonDirecto key={t.estado} ordenId={orden.id} transicion={t} />
          ),
        )}
      </div>
      <p
        ref={region}
        role="status"
        tabIndex={-1}
        className={loQuePaso ? 'text-right text-sm text-pretty text-texto focus:outline-none' : 'sr-only'}
        data-como-quedo=""
      >
        {loQuePaso}
      </p>

      <VentanaEntrega
        key={`entrega-${vez}`}
        ordenId={orden.id}
        abierta={entregando}
        alCerrar={() => setEntregando(false)}
        yaSalio={sinActa ? { salida: orden.salidaDelVehiculo ?? null, liberada: orden.yaLiberada === true } : null}
        tipoTrabajo={orden.tipoTrabajo ?? null}
        opcional={actaOpcional}
      />

      <VentanaCambio
        key={`cambio-${vez}`}
        ordenId={orden.id}
        estadoActual={orden.estado}
        transicion={pendiente}
        alCerrar={() => setPendiente(null)}
      />
    </div>
  )
}

/** Un cambio de estado de un toque, con su propio «enviando» y su propio error. */
function BotonDirecto({ ordenId, transicion: t }: { ordenId: string; transicion: Transicion }) {
  const { alEnviar, enviando, error } = useEnvio(cambiarEstadoOrden)

  return (
    <form onSubmit={alEnviar} className="contents">
      <input type="hidden" name="orden_id" value={ordenId} />
      <input type="hidden" name="estado" value={t.estado} />
      <Boton type="submit" tamano="sm" cargando={enviando} variante={t.estado === 'EN_PROCESO' ? 'primario' : 'secundario'}>
        {t.etiqueta}
      </Boton>
      <Falla texto={error} />
    </form>
  )
}

/**
 * El cambio que pide motivo o confirmación. La ventana se cierra solo cuando la
 * base aceptó: si rechaza —una etapa sin terminar, un permiso que no alcanza—
 * el error sale acá, junto al motivo, y el motivo se queda escrito.
 */
function VentanaCambio({
  ordenId,
  estadoActual,
  transicion: t,
  alCerrar,
}: {
  ordenId: string
  estadoActual: string
  transicion: Transicion | null
  alCerrar: () => void
}) {
  const { alEnviar, enviando, error } = useEnvio(cambiarEstadoOrden, alCerrar)

  return (
    <Ventana
      abierta={t !== null}
      alCerrar={alCerrar}
      titulo={t ? `${t.etiqueta} · ${definir(ESTADO_OT, estadoActual).etiqueta}` : ''}
      descripcion={
        t?.motivo
          ? t.estado === 'PAUSADA'
            ? 'Indica el motivo. Queda en la trazabilidad de la orden y les llega a los supervisores de las áreas con una etapa abierta en su código.'
            : 'Este cambio queda registrado en la trazabilidad de la orden. Indica el motivo.'
          : (t?.confirmar ?? '')
      }
      ancho="sm"
    >
      <form onSubmit={alEnviar} className="space-y-3">
        <input type="hidden" name="orden_id" value={ordenId} />
        <input type="hidden" name="estado" value={t?.estado ?? ''} />

        {t?.motivo && (
          <Campo etiqueta="Motivo" htmlFor="motivo" requerido>
            <AreaTexto
              id="motivo"
              name="motivo"
              required
              minLength={3}
              autoFocus
              placeholder="Ej.: falta plancha de 6 mm, se espera ingreso el lunes"
            />
          </Campo>
        )}

        <Falla texto={error} />

        <div className="flex justify-end gap-2">
          <Boton type="button" variante="fantasma" tamano="sm" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            tamano="sm"
            cargando={enviando}
            variante={t?.estado === 'ANULADA' ? 'peligro' : 'primario'}
          >
            {t?.motivo ? 'Confirmar' : (t?.etiqueta ?? 'Confirmar')}
          </Boton>
        </div>
      </form>
    </Ventana>
  )
}

/**
 * El acta de conformidad. Igual que arriba: la ventana se cierra cuando la base
 * aceptó el acta. Antes se cerraba al enviar, y si faltaba la liberación de
 * tesorería se perdían el nombre, el documento y las observaciones de quien
 * recibía, con el error lejos, en la cabecera.
 */
function VentanaEntrega({
  ordenId,
  abierta,
  alCerrar,
  yaSalio,
  tipoTrabajo,
  opcional,
}: {
  ordenId: string
  abierta: boolean
  alCerrar: () => void
  /** El tipo de trabajo de la OT: una garantía o un mantenimiento proponen 0 meses. */
  tipoTrabajo: string | null
  /**
   * La OT ya está entregada y le falta su acta. Si la entregó la salida del
   * vehículo, `salida` es lo que dejó escrito la base y el acta toma la
   * fecha de esa salida (`fn_acta_pone_al_dia_la_ot`); en una entregada de
   * antes, sin esa salida, va `null` y el acta lleva la fecha de hoy.
   * `liberada`: Tesorería ya liberó su salida, y la ventana no lo vuelve a
   * pedir; mientras no se sepa, lo recuerda, porque sin eso la base no la acepta.
   */
  yaSalio: { salida: string | null; liberada: boolean } | null
  /**
   * Garantía o mantenimiento con la regla 7 quitada: no necesitan acta, y la
   * ventana no la presenta como el paso que falta para entregar.
   */
  opcional: boolean
}) {
  const { alEnviar, enviando, error } = useEnvio(registrarEntrega, alCerrar)

  return (
    <Ventana
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Acta de conformidad"
      descripcion={
        yaSalio
          ? yaSalio.salida
            ? `${yaSalio.salida} El acta lleva esa fecha y la garantía corre desde ese día.${yaSalio.liberada ? '' : ' La orden debe estar liberada por Tesorería.'}`
            : `La orden ya figura entregada y le falta su acta de conformidad.${yaSalio.liberada ? '' : ' Debe estar liberada por Tesorería.'}`
          : opcional
            ? 'Es opcional, para cuando el cliente la pide. Al guardarla la OT queda entregada; después se avisa a portería desde la pestaña «Entrega».'
            : 'La orden debe estar terminada y liberada por Tesorería. Al guardar el acta queda entregada; después falta avisar a portería desde la pestaña «Entrega».'
      }
      ancho="sm"
    >
      <form onSubmit={alEnviar} className="space-y-3">
        <input type="hidden" name="orden_id" value={ordenId} />

        {/* `autoComplete="off"` en los tres: quien llena el acta es el
            del taller, y el navegador le ofrece su propio nombre y su
            propio DNI para el campo de quien retira la unidad. Ese dato
            mal puesto queda firmado en el acta de conformidad. */}
        <Campo etiqueta="Quién recibe" htmlFor="recibe_nombre" requerido>
          <Entrada
            id="recibe_nombre"
            name="recibe_nombre"
            required
            autoComplete="off"
            placeholder="Nombre completo de quien retira la unidad"
          />
        </Campo>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Documento" htmlFor="recibe_documento">
            <Entrada id="recibe_documento" name="recibe_documento" autoComplete="off" inputMode="numeric" placeholder="DNI" />
          </Campo>
          <Campo etiqueta="Cargo" htmlFor="recibe_cargo">
            <Entrada id="recibe_cargo" name="recibe_cargo" autoComplete="off" placeholder="Ej.: jefe de flota" />
          </Campo>
        </div>

        {/* Doce meses para la carrocería que se entrega; cero en una atención de
            garantía o un mantenimiento, que no vuelven a empezar la garantía de
            la unidad. El porqué del cero va a la vista: sin él parece un olvido. */}
        <Campo
          etiqueta="Garantía (meses)"
          htmlFor="garantia_meses"
          ayuda={porQueElActaNoProponeGarantia(tipoTrabajo) ?? undefined}
          ayudaEnIcono={false}
        >
          <Entrada
            id="garantia_meses"
            name="garantia_meses"
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            defaultValue={mesesDeGarantiaQueProponeElActa(tipoTrabajo)}
          />
        </Campo>

        <Campo etiqueta="Observaciones" htmlFor="obs_entrega">
          <AreaTexto id="obs_entrega" name="observaciones" rows={2} placeholder="Novedades de la entrega, si las hubo" />
        </Campo>

        <Falla texto={error} />

        <div className="flex justify-end gap-2">
          <Boton type="button" variante="fantasma" tamano="sm" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" tamano="sm" variante="primario" cargando={enviando}>
            {yaSalio || opcional ? 'Registrar acta' : 'Registrar entrega'}
          </Boton>
        </div>
      </form>
    </Ventana>
  )
}
