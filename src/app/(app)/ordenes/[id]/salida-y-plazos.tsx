'use client'

import { Check, DoorOpen, Landmark } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { useEnvio } from '@/lib/envio'
import { fecha as formatearFecha, fechaHora, hoyLima, puesto } from '@/lib/format'
import { cn } from '@/lib/utils'

import { confirmarSalida, liberarTesoreria, registrarSalidaFisica } from '../acciones'
import { ActasAnuladas, AnularActa } from './anular-acta'
import type { estadoDeSalida } from '@/lib/datos/ordenes'
import type { TramiteDeLaOrden } from '@/lib/datos/tramites'
import { SITUACION_TRAMITE } from '@/lib/dominio/tramites'

type Liberacion = {
  liberado_en: string
  observacion: string | null
  liberador: { puesto: string | null } | null
} | null

type Entrega = {
  id: string
  numero: string
  fecha_entrega: string
  salida_confirmada_en: string | null
  confirmador: { puesto: string | null } | null
} | null

function Aviso({ resultado }: { resultado: { ok?: boolean; error?: string; mensaje?: string } | null }) {
  if (!resultado?.mensaje && resultado?.ok !== false) return null
  const malo = resultado.ok === false
  return (
    <p
      role={malo ? 'alert' : 'status'}
      className={cn(
        'rounded-[var(--radius-base)] px-3 py-2 text-xs',
        malo ? 'bg-peligro-suave text-peligro' : 'bg-exito-suave text-exito',
      )}
    >
      {malo ? resultado.error : resultado.mensaje}
    </p>
  )
}

function Compuerta({
  cumplida,
  titulo,
  detalle,
}: {
  cumplida: boolean
  titulo: string
  detalle: React.ReactNode
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
          cumplida ? 'border-exito bg-exito-suave text-exito' : 'border-borde-fuerte text-transparent',
        )}
      >
        <Check className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-texto">{titulo}<span className="sr-only">{cumplida ? ': completado' : ': pendiente'}</span></p>
        <div className="text-xs text-texto-suave">{detalle}</div>
      </div>
    </div>
  )
}

/**
 * Tesorería, acta y aviso a portería. Los sellos reales determinan qué falta;
 * el estado FACTURADA por sí solo no demuestra que se haya avisado la salida.
 *
 * Desde la entrega 2 del plan de áreas independientes la unidad puede haber
 * salido antes de que el circuito termine: la salida del vehículo se registra
 * sin esperar el acta, y con eso la OT queda entregada. Los cuatro pasos son
 * los mismos; lo que cambia es lo que dicen cuando la unidad ya cruzó la
 * puerta (`salidaDelVehiculo`): no piden avisar a portería que puede cruzar
 * ni esperar a que salga, y el cuarto paso se llama «Constancia de salida»,
 * porque la salida ya consta en el registro del vehículo y lo que falta es
 * quién retiró la unidad.
 *
 * En la garantía y el mantenimiento, con la regla 7 quitada
 * (`soloCambiaDeEstado`), la OT solo cambia de estado: la entrega la salida de
 * su vehículo y el acta no se le pide. Mientras no tenga acta, la tarjeta lo
 * dice en vez de «0 de 4» y de un «Siguiente» que nadie tiene que dar, y los
 * cuatro pasos van plegados bajo «Si el cliente pide el acta de conformidad»,
 * con «Liberar salida» en segundo plano: abiertos y con el botón principal,
 * invitaban a liberar para que el vehículo saliera, que es otro visto de
 * Tesorería, el del registro de vehículos. Una liberación hecha por si acaso no
 * convierte el acta en obligatoria: los pasos se cuentan desde que hay acta.
 *
 * El acta mal registrada se anula desde su paso (migración 20270120100000). Si
 * la unidad ya se había entregado, la correcta nace con la fecha, el aviso y la
 * constancia de la anulada: los pasos lo dicen mientras se espera. Las anuladas
 * quedan al final de la tarjeta, con su motivo.
 */
export function SalidaDeUnidad({
  ordenId,
  liberacion,
  entrega,
  fisica,
  anuladas,
  dondeEsta,
  actaAnteriorAlVehiculo,
  puedeAnularElActa,
  estaEntregada,
  puedeRegistrarSalida,
  puedeLiberar,
  puedeConfirmar,
  puedeRegistrarEntrega,
  registraElActa,
  entregadaSinActa,
  salidaDelVehiculo,
  tipoTrabajo,
  soloCambiaDeEstado,
}: {
  ordenId: string
  /** El tipo de trabajo de la OT, para nombrarla («Esta garantía», «Este mantenimiento»). */
  tipoTrabajo: string | null
  /** Garantía o mantenimiento con la regla 7 quitada (`soloCambiaDeEstadoHoy`): estos pasos no son obligatorios. */
  soloCambiaDeEstado: boolean
  liberacion: Liberacion
  entrega: Entrega
  fisica: Awaited<ReturnType<typeof estadoDeSalida>>['fisica']
  /** Las actas que se anularon, la última primero; `null` si no se pudieron leer. */
  anuladas: Awaited<ReturnType<typeof estadoDeSalida>>['anuladas']
  /** Dónde está la unidad según el registro de vehículos; solo le llega a quien puede anular el acta. */
  dondeEsta: Awaited<ReturnType<typeof estadoDeSalida>>['dondeEsta']
  /** La última acta se registró antes de que entrara el vehículo: su aviso y su constancia no pasan a la que la reemplace. */
  actaAnteriorAlVehiculo: boolean
  /** Tiene el permiso del acta y la OT no está facturada ni anulada, como lo exige la base. */
  puedeAnularElActa: boolean
  estaEntregada: boolean
  /** Tiene el permiso del acta y de la constancia de salida (`ordenes.entregar`). */
  puedeRegistrarSalida: boolean
  puedeLiberar: boolean
  puedeConfirmar: boolean
  /** Tiene el permiso del acta y la OT ya la admite: terminada, o entregada sin ella. */
  puedeRegistrarEntrega: boolean
  /** Quién registra el acta hoy, para decírselo a quien no la registra («Administración»). */
  registraElActa: string
  /** La OT ya está entregada y le falta su acta: el botón de la cabecera se llama «Registrar acta». */
  entregadaSinActa: boolean
  /** Lo que se sabe de la salida del vehículo, según su registro («El vehículo salió de la planta el …»); `null` si no consta que salió. */
  salidaDelVehiculo: string | null
}) {
  // Con `useEnvio` la constancia se queda escrita si tesorería no puede liberar
  // todavía; antes el formulario se vaciaba con el rechazo.
  const liberar = useEnvio(liberarTesoreria)
  const confirmar = useEnvio(confirmarSalida)
  const salidaFisica = useEnvio(registrarSalidaFisica)
  // Anular el acta se lleva el botón que lo hizo: lo que pasó se dice aquí
  // arriba, donde cambian los pasos, y el cursor va a eso. Deja de decirse en
  // cuanto hay otra acta.
  const [anulada, setAnulada] = useState<string | null>(null)
  const actaAnulada = entrega ? null : anulada
  const loQuePaso = useRef<HTMLParagraphElement>(null)
  const alAnularElActa = useCallback((texto: string) => {
    setAnulada(texto)
    requestAnimationFrame(() => loQuePaso.current?.focus())
  }, [])
  const completados = Number(Boolean(liberacion)) + Number(Boolean(entrega)) + Number(Boolean(entrega?.salida_confirmada_en)) + Number(Boolean(fisica))
  // La unidad ya cruzó la puerta: lo dice una vez, arriba, con su fecha; cada
  // paso que falta dice solo lo suyo.
  const yaSalio = Boolean(salidaDelVehiculo)
  const completo = Boolean(liberacion && entrega?.salida_confirmada_en && fisica)
  // Garantía o mantenimiento sin acta: no hay nada pendiente, aunque Tesorería
  // haya liberado por si acaso.
  const sinObligacion = soloCambiaDeEstado && !entrega
  // La unidad se entregó con un acta que después se anuló: la correcta conserva
  // lo que esa ya tenía hecho, y nadie lo registra dos veces.
  const porReemplazar = !entrega && entregadaSinActa && !actaAnteriorAlVehiculo && anuladas?.[0]?.unidad_ya_entregada ? anuladas[0] : null
  // La constancia que recibe la correcta: la última que hubo de esa salida, aunque el
  // acta de después no la llevara (sin conformidad). La misma que `fn_acta_recoge_la_constancia`.
  const suConstancia = porReemplazar?.aviso_en
    ? (anuladas?.find((a) => a.constancia && a.unidad_ya_entregada && a.aviso_en === porReemplazar.aviso_en) ?? null)
    : null
  // Se anuló con la unidad todavía en la planta, o su vehículo entró después: lo
  // que esa acta ya tenía hecho se queda con ella, y el paso lo dice para que no
  // parezca que se perdió.
  const deLaAnulada = !entrega && !porReemplazar ? (anuladas?.[0] ?? null) : null
  // La garantía y el mantenimiento no esperan otra: es la que se registre, si el cliente la pide.
  const cual = soloCambiaDeEstado ? 'nueva' : 'correcta'

  // Los cuatro pasos: a la vista, o plegados en la garantía y el mantenimiento
  // que no tienen acta (`sinObligacion`).
  const pasos = (
    <>
        <Compuerta
          cumplida={Boolean(liberacion)}
          titulo="Liberación de Tesorería"
          detalle={
            liberacion ? (
              <>
                {liberacion.liberador
                  ? puesto(liberacion.liberador)
                  : 'Tesorería'}
                {' · '}
                {fechaHora(liberacion.liberado_en)}
                {liberacion.observacion && <span className="block">{liberacion.observacion}</span>}
              </>
            ) : soloCambiaDeEstado ? (
              // Garantía o mantenimiento: su vehículo no la espera para salir.
              'Solo hace falta para registrar el acta de conformidad.'
            ) : yaSalio ? (
              // La unidad ya salió: lo que la liberación destraba ahora es el acta.
              'Falta confirmar que el cliente está al día: sin eso el acta no se registra.'
            ) : (
              'El cliente tiene que estar al día antes de que la unidad salga.'
            )
          }
        />

        {!liberacion && puedeLiberar && (
          /* La sangría alinea el formulario con el texto de su compuerta; en el
             teléfono esos 32 px son casi un décimo del ancho y se sueltan. */
          <form onSubmit={liberar.alEnviar} className="flex flex-wrap items-end gap-2 sm:ml-8">
            <input type="hidden" name="orden_id" value={ordenId} />
            <Campo etiqueta="Constancia" htmlFor="observacion-liberacion" ayuda="Cómo se comprobó" className="min-w-64 flex-1">
              <Entrada
                id="observacion-liberacion"
                name="observacion"
                placeholder="Canceló el saldo con la factura F001-…"
              />
            </Campo>
            {/* En la garantía y el mantenimiento no es el paso que se espera: va
                en segundo plano, para no confundirlo con el visto de la salida
                del vehículo. */}
            <Boton type="submit" tamano="sm" variante={soloCambiaDeEstado ? 'secundario' : 'primario'} cargando={liberar.enviando}>
              <Landmark aria-hidden className="size-3.5" />
              Liberar salida
            </Boton>
            <div className="w-full">
              <Aviso resultado={liberar.resultado} />
            </div>
          </form>
        )}

        <Compuerta
          cumplida={Boolean(entrega)}
          titulo="Acta de entrega"
          detalle={entrega
            // El número y la fecha del acta, no «registrada el»: la que se
            // registra con la unidad ya afuera lleva la fecha de esa salida.
            ? `${entrega.numero} del ${formatearFecha(entrega.fecha_entrega)}`
            : liberacion
              ? puedeRegistrarEntrega
                ? <>
                    Salida liberada. Usa{' '}
                    <Link href={`/ordenes/${ordenId}?vista=entrega#registrar-el-acta`} className="font-medium text-acento underline-offset-2 hover:underline">
                      «{entregadaSinActa || soloCambiaDeEstado ? 'Registrar acta' : 'Registrar entrega'}»
                    </Link>{' '}
                    en la cabecera para guardar la conformidad del cliente.
                  </>
                // Tiene el permiso y la OT todavía no admite el acta: no le falta otra persona, le falta que termine.
                : puedeRegistrarSalida
                  ? 'Salida liberada. El acta se registra cuando la OT esté terminada.'
                  : `Salida liberada. Falta que ${registraElActa} registre el acta de conformidad del cliente.`
              : 'Primero se necesita la liberación de Tesorería.'}
        />
        {entrega && puedeAnularElActa && dondeEsta && (
          // Es del paso de arriba: va pegado a su texto, con la misma sangría.
          <div className="-mt-2 ml-8">
            <AnularActa ordenId={ordenId} acta={entrega} conAviso={Boolean(entrega.salida_confirmada_en)} constancia={fisica?.constancia ?? null} entregada={estaEntregada} soloCambiaDeEstado={soloCambiaDeEstado} dondeEsta={dondeEsta} actaAnteriorAlVehiculo={actaAnteriorAlVehiculo} alQuedar={alAnularElActa} />
          </div>
        )}

        <Compuerta
          cumplida={Boolean(entrega?.salida_confirmada_en)}
          titulo="Aviso a portería"
          detalle={
            entrega?.salida_confirmada_en ? (
              <>
                {entrega.confirmador
                  ? puesto(entrega.confirmador)
                  : 'Confirmada'}
                {' · '}
                {fechaHora(entrega.salida_confirmada_en)}
              </>
            ) : entrega ? (
              yaSalio
                ? 'La unidad ya cruzó la puerta: confirmar el aviso deja el circuito completo.'
                : 'El acta está registrada; falta avisar a portería que la unidad puede cruzar.'
            ) : porReemplazar?.aviso_en ? (
              `Se dio con el acta anulada: queda hecho al registrar la ${cual}.`
            ) : deLaAnulada?.aviso_en ? (
              `El que se dio quedó con el acta anulada: se da de nuevo con la ${cual}.`
            ) : (
              'Se habilita al registrar el acta de entrega.'
            )
          }
        />

        {entrega && !entrega.salida_confirmada_en && puedeConfirmar && (
          <form onSubmit={confirmar.alEnviar} className="sm:ml-8">
            <input type="hidden" name="entrega_id" value={entrega.id} />
            <input type="hidden" name="orden_id" value={ordenId} />
            <Boton type="submit" tamano="sm" cargando={confirmar.enviando}>
              <DoorOpen aria-hidden className="size-3.5" />
              Avisar a portería
            </Boton>
            <div className="mt-1">
              <Aviso resultado={confirmar.resultado} />
            </div>
          </form>
        )}
        {/* Con la unidad ya afuera el paso no registra la salida, que consta en
            el registro del vehículo: deja la constancia de quién la retiró. */}
        <Compuerta cumplida={Boolean(fisica)} titulo={yaSalio ? 'Constancia de salida' : 'Salida física del vehículo'}
          detalle={fisica ? <>{fechaHora(fisica.creado_en)} · {fisica.responsable?.cargo || 'Responsable de entrega'}<span className="block">{fisica.constancia}</span></>
            : suConstancia?.constancia_tambien_mal ? `La que se registró también estaba mal: se registra otra con el acta ${cual}.`
            : suConstancia ? `Se registró con el acta anulada: queda hecha al registrar la ${cual}.`
            : deLaAnulada?.constancia ? `La que se registró quedó con el acta anulada: se registra de nuevo ${yaSalio ? `con la ${cual}` : 'cuando el vehículo salga'}.`
            : yaSalio
              // Quién retiró la unidad lo pide el campo de abajo: aquí no se repite.
              ? 'La unidad ya salió. Falta la constancia de quien entregó.'
              : 'El aviso a portería no sustituye la constancia de que el vehículo salió.'} />
        {entrega?.salida_confirmada_en && !fisica && puedeRegistrarSalida && <form onSubmit={salidaFisica.alEnviar} className="space-y-3 sm:ml-8">
          <input type="hidden" name="entrega_id" value={entrega.id} />
          <input type="hidden" name="orden_id" value={ordenId} />
          {/* Con la unidad ya afuera el paso ya se llama «Constancia de salida»: el
              campo dice qué se escribe, para no repetir el título. */}
          <Campo
            etiqueta={yaSalio ? 'Quién retiró la unidad' : 'Constancia de salida'}
            htmlFor="constancia-salida"
            requerido
            ayuda={yaSalio ? 'Su nombre y cómo se comprobó; 10 a 500 caracteres.' : 'Quién retiró la unidad y cómo se verificó la salida; 10 a 500 caracteres.'}
          >
            <Entrada id="constancia-salida" name="constancia" required minLength={10} maxLength={500} />
          </Campo>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirmada" required className="mt-1 accent-acento" />{yaSalio ? 'Confirmo que la unidad de esta orden ya salió de la planta.' : 'Confirmo que observé la salida del vehículo de esta orden.'}</label>
          <Boton type="submit" tamano="sm" cargando={salidaFisica.enviando} data-registrar-constancia={yaSalio ? 'ya-salio' : 'salida'}>{yaSalio ? 'Registrar constancia' : 'Registrar salida física'}</Boton>
          <Aviso resultado={salidaFisica.resultado} />
        </form>}
    </>
  )

  return (
    // El aviso «Entregada sin acta» de la cabecera baja hasta aquí con su ancla.
    <Tarjeta id="salida-de-la-unidad" data-ya-salio={yaSalio ? 'si' : 'no'}>
      <TarjetaCabecera
        titulo="Salida de la unidad"
        ayuda="Liberación, acta, aviso y constancia de salida física."
      />
      <TarjetaCuerpo className="space-y-4">
        <p
          ref={loQuePaso}
          role="status"
          tabIndex={-1}
          data-acta-anulada-ahora=""
          className={cn('scroll-mt-20 outline-none', actaAnulada ? 'rounded-[var(--radius-base)] bg-exito-suave px-3 py-2 text-sm text-pretty text-exito' : 'sr-only')}
        >
          {actaAnulada}
        </p>
        <div className="rounded-[var(--radius-base)] bg-acento-suave px-3 py-2 text-sm text-acento">
          {sinObligacion ? (
            <>
              <p className="font-semibold">{tipoTrabajo === 'GARANTIA' ? 'Esta garantía no necesita acta' : 'Este mantenimiento no necesita acta'}</p>
              <p className="mt-0.5 text-xs" data-siguiente-de-la-salida="sin-obligacion">
                {yaSalio ? `${salidaDelVehiculo} ` : 'La OT pasa a «Entregada» sola cuando se registra la salida de su vehículo. '}
                {liberacion
                  ? `Tesorería ya liberó la salida: si el cliente pide el acta de conformidad, la registra ${registraElActa}.`
                  : 'Si el cliente pide el acta de conformidad, sus pasos empiezan con la liberación de Tesorería.'}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold">{completados} de 4 pasos registrados</p>
              <p className="mt-0.5 text-xs" data-siguiente-de-la-salida>
                {yaSalio && !completo ? `${salidaDelVehiculo} ` : null}
                {/* Los pasos se nombran como en sus títulos de abajo («Aviso a
                    portería», «Constancia de salida»), y cada uno con el área
                    que lo da, la misma que dicen la cabecera y «Entre áreas». */}
                {!liberacion ? 'Siguiente: Tesorería libera la salida.'
                  : !entrega ? `Siguiente: ${registraElActa} registra el acta ${porReemplazar || deLaAnulada ? 'correcta' : 'de conformidad'}.`
                    : !entrega.salida_confirmada_en ? (yaSalio ? 'Siguiente: quien coordina la entrega confirma el aviso a portería.' : 'Siguiente: quien coordina la entrega avisa a portería.')
                      : !fisica ? (yaSalio ? 'Siguiente: el responsable de entrega deja la constancia de salida.' : 'Siguiente: el responsable de entrega registra la salida física cuando el vehículo haya salido.')
                        : yaSalio ? 'Constancia de salida registrada. El circuito de entrega está completo.'
                          : 'Salida física registrada. El circuito de entrega está completo.'}
              </p>
            </>
          )}
        </div>
        {sinObligacion ? (
          <Pliegue titulo="Si el cliente pide el acta de conformidad" enCaja data-pasos-del-acta="plegados">
            <div className="space-y-4">{pasos}</div>
          </Pliegue>
        ) : (
          pasos
        )}
        <ActasAnuladas actas={anuladas} constanciaVigente={fisica?.constancia ?? null} />
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/** Las fechas límite de las reglas de plazo, con su semáforo contra hoy. */
export function FechasClave({
  fechas,
  disenoCumplida,
  tramites,
}: {
  fechas: {
    limite_os_produccion: string | null
    limite_diseno: string | null
    limite_os_acabados: string | null
    limite_certificados: string | null
    limite_tarjeta_placas: string | null
    primera_os: string | null
    fecha_entrega: string | null
  }
  /** Diseño entregó todos los planos de la hoja de cumplimiento. */
  disenoCumplida: boolean
  /** Los trámites sin anular de la OT (`tramites_de_la_orden`); `null` si no se pudieron leer. */
  tramites: TramiteDeLaOrden[] | null
}) {
  // La tarjeta y las placas: los trámites que la OT abrió al terminar (entrega 4
  // del Tramitador). Se cumple cuando todos están concluidos; si alguno se
  // concluyó pasada su fecha límite, se cumplió con atraso.
  const {
    visibles: tramitesVisibles,
    deLaRegla,
    cumplida: tarjetaCumplida,
    conAtraso: tarjetaConAtraso,
    limite: limiteDeLaTarjeta,
  } = estadoDeLaTarjeta(tramites ?? [])
  // `semaforo` en falso: el sistema no sabe si esa regla se cumplió —la OS de
  // acabados se tramita fuera, y la tarjeta antes de que la OT termine— y
  // pintarla en rojo era mentir.
  const filas = [
    {
      titulo: 'OS de producción',
      regla: '3 días hábiles desde la emisión',
      limite: fechas.limite_os_produccion,
      cumplida: Boolean(fechas.primera_os),
      semaforo: true,
    },
    {
      titulo: 'Diseño de la unidad',
      regla: '4 días hábiles desde la emisión',
      limite: fechas.limite_diseno,
      cumplida: disenoCumplida,
      semaforo: true,
    },
    {
      titulo: 'OS de acabados',
      regla: '1 día hábil antes del arenado',
      limite: fechas.limite_os_acabados,
      cumplida: false,
      semaforo: false,
    },
    {
      titulo: 'Certificados',
      regla: '2 días hábiles desde el término',
      limite: fechas.limite_certificados,
      cumplida: Boolean(fechas.fecha_entrega),
      semaforo: true,
    },
    {
      titulo: 'Tarjeta de propiedad y placas',
      regla: '15 días hábiles desde el término',
      // Con sus trámites abiertos, la fecha es la de ellos: la calcula la base al terminar.
      limite: limiteDeLaTarjeta ?? fechas.limite_tarjeta_placas,
      cumplida: tarjetaCumplida,
      conAtraso: tarjetaConAtraso,
      semaforo: deLaRegla.length > 0,
    },
  ]

  // La fecha de hoy solo pinta el semáforo. En hora del taller, no en UTC:
  // de noche UTC ya va un día adelante y marcaba vencido lo que no lo estaba.
  const hoy = hoyLima()

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Fechas clave"
        ayuda="Las reglas de plazo que la empresa tiene escritas, calculadas en días de taller. La OS de acabados se tramita fuera: acá solo va su fecha límite. La tarjeta de propiedad y las placas las lleva el Tramitador: al terminar la unidad se abren solas, y acá se ve si se cumplieron."
      />
      <TarjetaCuerpo className="space-y-0">
        {filas.map((f) => {
          const vencida = f.semaforo && !f.cumplida && f.limite !== null && f.limite < hoy
          const conAtraso = 'conAtraso' in f && f.conAtraso
          return (
            <div
              key={f.titulo}
              className="flex items-center justify-between gap-3 border-b border-borde py-2 text-sm last:border-0"
            >
              <span>
                <span className="text-texto">{f.titulo}</span>
                <span className="block text-xs text-texto-tenue">{f.regla}</span>
              </span>
              <span
                className={cn(
                  'tabular whitespace-nowrap',
                  conAtraso ? 'text-aviso' : f.cumplida ? 'text-exito' : vencida ? 'font-medium text-peligro' : 'text-texto-suave',
                )}
                suppressHydrationWarning
              >
                {conAtraso ? 'Cumplida con atraso' : f.cumplida ? 'Cumplida' : f.limite ? formatearFecha(f.limite) : 'Por programar'}
              </span>
            </div>
          )
        })}
        {tramites === null ? (
          <p className="pt-3 text-sm text-aviso" role="status" data-tramites-sin-leer>
            No se pudieron leer los trámites de la OT: la tarjeta y las placas no dicen si se cumplieron. Recarga la pantalla.
          </p>
        ) : (
          tramitesVisibles.length > 0 && (
            <div className="pt-3">
              <ListaDeTramitesDeLaOt tramites={tramitesVisibles} />
            </div>
          )
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * La tarjeta y las placas de la OT: cumplidas cuando todos sus trámites
 * concluyeron, con atraso si alguno pasó su límite. Cuentan los de los tipos
 * que abre la OT, también el que se registró a mano con ella.
 */
function estadoDeLaTarjeta(tramites: TramiteDeLaOrden[]) {
  const enPie = tramites.filter((t) => t.estado !== 'ANULADO')
  const deLaRegla = enPie.filter((t) => t.de_la_regla)
  // Uno de la regla que se anuló y no se volvió a abrir: la regla no se cumplió.
  const anuladosSinOtro = tramites.filter(
    (t) => t.estado === 'ANULADO' && t.de_la_regla && !deLaRegla.some((v) => v.tipo === t.tipo) && !tramites.some((v) => v !== t && v.estado === 'ANULADO' && v.tipo === t.tipo && v.numero > t.numero),
  )
  const cumplida = deLaRegla.length > 0 && anuladosSinOtro.length === 0 && deLaRegla.every((t) => t.estado === 'CONCLUIDO')
  return {
    // Lo que se lista: lo que está en pie y el anulado que dejó su tipo sin trámite.
    visibles: [...enPie, ...anuladosSinOtro],
    deLaRegla,
    anuladosSinOtro,
    cumplida,
    conAtraso: cumplida && deLaRegla.some((t) => t.fecha_conclusion !== null && t.fecha_limite !== null && t.fecha_conclusion > t.fecha_limite),
    limite: deLaRegla.reduce<string | null>((max, t) => (t.fecha_limite && (!max || t.fecha_limite > max) ? t.fecha_limite : max), null),
  }
}

function ListaDeTramitesDeLaOt({ tramites, conRotulo = true }: { tramites: TramiteDeLaOrden[]; conRotulo?: boolean }) {
  return (
    <div data-tramites-de-la-ot>
      {conRotulo && <p className="text-xs font-medium text-texto-suave">Trámites de la OT</p>}
      <ul className={cn('divide-y divide-borde', conRotulo && 'mt-1')}>
        {tramites.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm" data-tramite={t.numero}>
            <span className="min-w-0">
              {t.ve ? (
                <Link href={`/tramites/${t.id}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
                  {t.numero}
                </Link>
              ) : (
                <span className="tabular font-semibold text-texto">{t.numero}</span>
              )}
              <span className="text-texto"> · {t.tipo}</span>
            </span>
            <span
              className={cn('tabular text-xs whitespace-nowrap', t.estado === 'CONCLUIDO' ? 'text-exito' : t.vencido ? 'font-medium text-peligro' : 'text-texto-suave')}
            >
              {t.estado === 'CONCLUIDO'
                ? `Concluido el ${formatearFecha(t.fecha_conclusion)}`
                : t.estado === 'ANULADO'
                  ? 'Anulado'
                : [SITUACION_TRAMITE[t.situacion]?.etiqueta ?? t.situacion, t.fecha_limite ? `${t.vencido ? 'venció' : 'vence'} el ${formatearFecha(t.fecha_limite)}` : null]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Los trámites de la OT cuando no hay «Fechas clave» (las OT con plan de
 * etapas de Diseño, que son todas las nuevas): la tarjeta y las placas que
 * abrió al terminar, si se cumplieron, y cada trámite con su plazo.
 */
export function TramitesDeLaOt({ tramites }: { tramites: TramiteDeLaOrden[] | null }) {
  if (tramites === null) {
    return (
      <Tarjeta>
        <TarjetaCabecera titulo="Trámites de la OT" />
        <TarjetaCuerpo>
          <p className="text-sm text-aviso" role="status" data-tramites-sin-leer>
            No se pudieron leer los trámites de la OT. Recarga la pantalla; si sigue, avisa a quien administra el sistema.
          </p>
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }
  const { visibles, deLaRegla, anuladosSinOtro, cumplida, conAtraso, limite } = estadoDeLaTarjeta(tramites)
  const vencida = deLaRegla.length > 0 && !cumplida && limite !== null && limite < hoyLima()
  const sinTramitar = anuladosSinOtro.length > 0
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Trámites de la OT"
        ayuda="Los lleva el Tramitador. Cuando la unidad completa su avance y sus áreas cierran sus etapas (o la OT se termina) se abren solos la tarjeta de propiedad y, si la unidad no tiene placa, las placas, con la fecha límite que fija su tipo en días hábiles desde el término; se cumplen cuando todos concluyen."
      />
      <TarjetaCuerpo className="space-y-3">
        {(deLaRegla.length > 0 || sinTramitar) && (
          <p className="flex items-center justify-between gap-3 border-b border-borde pb-3 text-sm" data-cumplimiento-tarjeta>
            <span>
              <span className="text-texto">Tarjeta de propiedad y placas</span>
              <span className="block text-xs text-texto-tenue">Hasta la fecha límite de sus trámites</span>
            </span>
            <span
              className={cn(
                'tabular whitespace-nowrap',
                sinTramitar || conAtraso ? 'text-aviso' : cumplida ? 'text-exito' : vencida ? 'font-medium text-peligro' : 'text-texto-suave',
              )}
              suppressHydrationWarning
            >
              {sinTramitar
                ? `${anuladosSinOtro.map((t) => t.tipo).join(' y ')}: anulado, sin otro`
                : conAtraso
                  ? 'Cumplida con atraso'
                  : cumplida
                    ? 'Cumplida'
                    : limite
                      ? `${vencida ? 'Venció el' : 'Vence el'} ${formatearFecha(limite)}`
                      : 'Por programar'}
            </span>
          </p>
        )}
        <ListaDeTramitesDeLaOt tramites={visibles} conRotulo={false} />
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
