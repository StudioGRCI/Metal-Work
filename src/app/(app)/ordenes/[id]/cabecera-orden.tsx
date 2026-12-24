import { CalendarDays, FileText, ReceiptText, Truck, Upload } from 'lucide-react'
import Link from 'next/link'

import { FranjaCambioDeAccesorios } from '@/components/documentos/franja-cambio-de-accesorios'
import { FranjaCambioDeCliente } from '@/components/documentos/franja-cambio-de-cliente'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Insignia, Punto } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { UltimoCambio } from '@/lib/datos/cambios-de-cliente'
import type { cotizacionPdfDeOrden } from '@/lib/datos/cotizaciones-pdf'
import type { ComoAvanzaLaOt } from '@/lib/datos/estado-de-la-ot'
import type { obtenerOrden } from '@/lib/datos/ordenes'
import type { TerminoDelCodigo } from '@/lib/datos/tiempos-entrega'
import {
  AYUDA_DEL_ESTADO_DE_LA_OT,
  comoSeDiceQueFaltaElActa,
  comoVaElEstado,
  elEstadoSaleDeLoRegistrado,
  lineaDeQueFaltaElActa,
  loQueEsperaSuTermino,
  loQueFaltaParaElActa,
  seDaPorTerminadaAMano,
  sinRepetirElDia,
} from '@/lib/dominio/estado-de-la-ot'
import { situacionDeEntrega } from '@/lib/dominio/expediente'
import { veLoComercialDeLaOt } from '@/lib/dominio/lo-comercial-de-la-ot'
import { PRIORIDAD, TIPO_TRABAJO, definir, estadoDeOrden } from '@/lib/dominio/estados'
import { pasaLaEntregaEnPalabras } from '@/lib/dominio/tiempos-entrega'
import { nombreDeUnidad } from '@/lib/dominio/unidades'
import { fecha, hoyLima, moneda, numero as fmtNumero, porcentaje } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { AccionesEstado } from './acciones-estado'
import { DescargarOt } from './descargar-ot'
import { GarantiaDeOrden, InsigniaDeGarantia } from './garantia-de-orden'
import { Pestanas } from './pestanas'

/** Estados en los que la orden ya no corre plazo: no puede estar atrasada. */
export const ESTADOS_CERRADOS: string[] = ['ENTREGADA', 'FACTURADA', 'ANULADA']

/**
 * En la OT consultan el documento comercial Gerencia (la General y la Comercial),
 * Administración, Tesorería y, desde el 2026-12-10, Contabilidad
 * (`veLoComercialDeLaOt`). Ventas conserva su propia pantalla de cotizaciones.
 */
export function veCotizacionEnOt(perfil: PerfilSesion) {
  return veLoComercialDeLaOt(perfil)
}

/** Lo que se dice bajo la fecha prometida: cuánto falta, o hace cuánto venció. */
function pieDeEntrega(finReal: string | null, comprometida: string | null, cerrada: boolean) {
  if (finReal) return `Trabajo terminado el ${fecha(finReal)}`
  if (cerrada) return 'Fecha prometida al cliente'
  return situacionDeEntrega(comprometida, null, hoyLima()).pie
}

type Orden = NonNullable<Awaited<ReturnType<typeof obtenerOrden>>>

/**
 * Lo primero de cada pestaña de la OT, y lo mismo en todas: de quién es, en qué
 * estado está, sus avisos, cuánto avanzó y cuándo se entrega. Antes Planos tenía
 * otra cabecera —sin estado, sin cliente, sin avance— y al pasar de una pestaña
 * a otra cambiaba todo lo de arriba, no solo el contenido.
 */
export function CabeceraDeOrden({ orden, perfil, vista, secciones, contadores, cotizacionPdf, comoAvanza, terminoDelCodigo = null, creada = false, corregidaA = null, abierta = false, soloLaOrden = false, ocDelCliente = null, emitidaEnSistema = false, numeroMostrado = null, cambioDeCliente = null }: {
  orden: Orden
  perfil: PerfilSesion
  /**
   * Las reglas entre áreas de la OT, si ya tiene su acta y si Tesorería liberó
   * su salida (`comoAvanzaLaOt`), pedidas junto con la orden: con ellas la
   * cabecera dice desde cuándo está en su estado, por qué y qué la hace
   * avanzar, y en la entregada sin acta, qué paso falta primero (plan de áreas
   * independientes, entrega 2).
   */
  comoAvanza: ComoAvanzaLaOt
  vista: string
  secciones: string[]
  contadores?: Record<string, number>
  cotizacionPdf: Awaited<ReturnType<typeof cotizacionPdfDeOrden>> | null
  /** Cuándo termina el código de la OT y si pasa su entrega; `null` sin código o sin etapas con fecha. */
  terminoDelCodigo?: TerminoDelCodigo | 'no-se-pudo-leer' | null
  /** Se llega recién registrada (`?creada=1`). */
  creada?: boolean
  /** Se llega de corregir la ficha (`?corregida=N`): la versión que quedó. */
  corregidaA?: number | null
  /** La OT se emitió en el sistema (tiene su ficha técnica): solo entonces el aviso de `creada` la nombra. */
  emitidaEnSistema?: boolean
  /** El número que mostraba la pantalla de crear, si la OT salió con otro (`?mostrado=`). */
  numeroMostrado?: string | null
  /** El último cambio de cliente de la OT, para su franja (entrega 3, migración 20261226200000). */
  cambioDeCliente?: UltimoCambio
  /** Se llega recién abierta por el taller (`?abierta=1`). */
  abierta?: boolean
  /**
   * Quien solo abre la orden en papel (el colaborador de Diseño, `soloVeLaOrdenEnPapel`):
   * sin pestañas ni la franja de avance y entrega, que no le tocan.
   */
  soloLaOrden?: boolean
  /**
   * La OC del cliente, a quien ve lo comercial (pedido 4 de Administración): la
   * última que se subió, o `null` si falta; `falta` dice si quien mira la sube.
   * Sin la prop (la planta, Planos) no se nombra.
   */
  ocDelCliente?: { ultima: { url: string | null; cuantas: number } | null; falta: boolean } | null
}) {
  const estado = estadoDeOrden(orden.estado, orden.abierta_en_taller)
  const porRevisar = orden.abierta_en_taller && orden.estado === 'BORRADOR'
  const prioridad = definir(PRIORIDAD, orden.prioridad)
  // Puede venir vacío: quien no tiene `clientes.ver` abre la orden igual, pero
  // sin los datos del cliente.
  const cliente = orden.cliente as unknown as { razon_social: string } | null
  const unidad = orden.unidad as unknown as {
    placa: string | null
    numero_fmi: string | null
    codigo_interno: string | null
  } | null
  const tipoCarroceria = orden.tipo_carroceria as unknown as { nombre: string } | null
  const esResumen = vista === 'resumen'

  // El estado sale de lo registrado: la base deja escrito desde cuándo y por
  // qué, y aquí se le suma qué registro la mueve después.
  const como = comoVaElEstado(
    {
      estado: orden.estado,
      estado_segun: orden.estado_segun,
      estado_segun_detalle: orden.estado_segun_detalle,
      tipo_trabajo: orden.tipo_trabajo,
      plan_etapas_manual: orden.plan_etapas_manual,
      porCodigo: Boolean(orden.avance_del_codigo),
      termino: comoAvanza.termino,
      terminoSinLeer: comoAvanza.terminoSinLeer,
      liberada: comoAvanza.liberada,
    },
    comoAvanza.reglas,
  )
  // La base escribe el día del registro al final de su frase; cuando es el
  // mismo desde el que la OT está en su estado, la línea no lo dice dos veces.
  const motivo = sinRepetirElDia(como.motivo, orden.estado_desde ? fecha(orden.estado_desde) : null)
  // Entregada porque se registró la salida del vehículo, y sin su acta de
  // conformidad: la OT no se factura hasta tenerla (la base lo rechaza). Si no
  // se pudo leer el acta (`null`) no se dice que falta.
  const sinActa = orden.estado === 'ENTREGADA' && comoAvanza.tieneActa === false
  const registraElActa = puede(perfil, 'ordenes.entregar')
  const libera = puede(perfil, 'tesoreria.liberar')
  // El acta pide antes la liberación de Tesorería: si falta, eso es lo primero
  // que se dice y el botón del acta espera (la base la rechazaría).
  const faltaParaElActa = sinActa
    ? loQueFaltaParaElActa({ liberada: comoAvanza.liberada }, { registraElActa, libera }, comoAvanza.reglas)
    : null
  // A quién se le dice: en ámbar, con su paso, a quien libera (mientras falte
  // la liberación), registra el acta o marca la OT facturada; a los demás, en
  // la línea del estado, sin color. Y a nadie en la garantía y el
  // mantenimiento, que con la regla 7 quitada no piden acta.
  const seDiceQueFaltaElActa = faltaParaElActa
    ? comoSeDiceQueFaltaElActa(
        orden.tipo_trabajo,
        {
          registraElActa,
          libera,
          marcaFacturada: puede(perfil, ['ordenes.editar', 'ordenes.cambiar_estado']),
        },
        { reglas: comoAvanza.reglas, liberada: comoAvanza.liberada },
      )
    : null
  const faltaElActaEnLaLinea =
    seDiceQueFaltaElActa === 'linea' ? lineaDeQueFaltaElActa(comoAvanza.reglas, comoAvanza.liberada) : null
  const porQueYQueSigue = [motivo, como.sigue, faltaElActaEnLaLinea].filter(Boolean).join(' ')
  // El código sin etapas: con el 100 % reportado, a quien la da por terminada
  // se le pide; y ya dada por terminada, lo que anotó va a la vista de todos.
  // Si después el código recibió etapas, mandan ellas y la nota ya no vale.
  const termino = comoAvanza.termino
  const esperaQueLaTermine =
    termino !== null && termino.avance >= 100 && puede(perfil, 'ordenes.editar') && seDaPorTerminadaAMano({ ...orden, termino }, comoAvanza.reglas)
  // Ya la dieron por terminada y sigue sin cambiar: sin decirlo, parecía que faltaba darla por terminada.
  const esperaSuTermino = loQueEsperaSuTermino({ ...orden, termino }, comoAvanza.reglas)
  const notaDelTermino =
    termino && !termino.conEtapas && ['TERMINADA', 'ENTREGADA', 'FACTURADA'].includes(orden.estado) ? termino.porAdministracion : null
  // En el teléfono, fuera del Resumen, la cabecera se acorta: cada pestaña
  // empezaba casi al final de la pantalla y al cambiar de una a otra parecía que
  // no había pasado nada. Qué la mueve después («Se termina sola cuando…»), el
  // código que termina a tiempo, la nota de quien la dio por terminada, la OC y la
  // cotización se leen en el Resumen; con qué se entrega, además, en Entrega, que
  // es de lo que trata.
  const enElResumen = esResumen ? undefined : 'hidden sm:block'

  // Comparación de texto contra la fecha de hoy en el taller: son fechas planas
  // YYYY-MM-DD y `hoyLima()` da la del taller, no la de UTC, que de noche ya va
  // un día adelante y pintaba de rojo lo que todavía estaba en plazo. Esto es un
  // componente de servidor, así que el navegador no lo vuelve a calcular y no
  // hay error de hidratación que suprimir.
  const entregaVencida = Boolean(
    orden.fecha_entrega_comprometida &&
      !orden.fecha_fin_real &&
      !ESTADOS_CERRADOS.includes(orden.estado) &&
      orden.fecha_entrega_comprometida < hoyLima(),
  )

  // Ventas abre la OT desde sus garantías y no la lista: para Ventas la ruta no es un enlace, que la dejaba en «sin permiso».
  const lista = { titulo: 'Órdenes de trabajo', ...(puede(perfil, 'ordenes.listar') && { ruta: '/ordenes' }) }

  return (
    <>
      <EncabezadoPagina
        migas={[lista, { titulo: orden.numero }]}
        titulo={
          <span className="flex flex-wrap items-center gap-3">
            {orden.numero}
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            <InsigniaDeGarantia orden={orden} />
            {/* «Normal» es lo de casi todas: decirlo en cada orden es ruido.
                Se dice cuando se sale de lo normal. */}
            {orden.prioridad !== 'NORMAL' && (
              <span className="flex items-center gap-1 text-xs font-normal text-texto-suave">
                <Punto tono={prioridad.tono} />
                {prioridad.etiqueta}
              </span>
            )}
          </span>
        }
        descripcion={
          /* Quien abre una orden busca primero de quién es y qué unidad: el
             número solo no lo dice. Van en <span> porque la descripción ya es
             un <p>. */
          <>
            {cliente?.razon_social && (
              <span className="block font-medium text-texto">{cliente.razon_social}</span>
            )}
            {/* El código de la unidad aparte del texto: es lo que se busca y se
                dicta en el taller, y pegado a la descripción se perdía. */}
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              {unidad && (
                <span className="tabular rounded-[var(--radius-base)] bg-superficie-2 px-1.5 py-0.5 text-xs font-medium text-texto">
                  {nombreDeUnidad(unidad)}
                </span>
              )}
              {orden.descripcion && <span>{orden.descripcion}</span>}
            </span>
            {/* Desde cuándo está en su estado, por qué y qué la mueve: cambia con
                cada OT, así que va a la vista. La regla, que no cambia, detrás de
                la «i». Una OT de antes de la migración no tiene la fecha: se dice
                solo lo que sigue. */}
            {(orden.estado_desde || porQueYQueSigue) && (
              <span
                className="mt-1 block text-xs text-pretty"
                data-estado-de-la-ot={orden.estado}
                data-estado-segun={orden.estado_segun ?? ''}
                data-le-falta-el-acta={faltaElActaEnLaLinea ? '' : undefined}
              >
                {orden.estado_desde && (
                  <span className="font-medium text-texto">
                    {estado.etiqueta} desde el <span className="tabular">{fecha(orden.estado_desde)}</span>
                  </span>
                )}
                {esResumen || vista === 'entrega' || !como.sigue ? (
                  <>
                    {orden.estado_desde && porQueYQueSigue ? ' · ' : null}
                    {porQueYQueSigue}
                  </>
                ) : (
                  <>
                    {motivo && <>{orden.estado_desde ? ' · ' : null}{motivo}</>}
                    <span className="hidden sm:inline">{orden.estado_desde && !motivo ? ' · ' : ' '}{como.sigue}</span>
                    {faltaElActaEnLaLinea && <> {faltaElActaEnLaLinea}</>}
                  </>
                )}
              </span>
            )}
          </>
        }
        // La «i» explica la regla solo cuando vale: con el candado puesto el
        // estado lo cambia una persona, como siempre.
        ayuda={elEstadoSaleDeLoRegistrado(comoAvanza.reglas) ? AYUDA_DEL_ESTADO_DE_LA_OT : undefined}
        rotuloDeAyuda="Cómo cambia el estado de la OT"
        acciones={
          <AccionesEstado
            orden={{
              id: orden.id,
              estado: orden.estado,
              abiertaEnTaller: orden.abierta_en_taller,
              sinActa,
              salidaDelVehiculo: orden.estado_segun === 'SALIDA_DEL_VEHICULO' ? orden.estado_segun_detalle : null,
              sinLiberar: comoAvanza.liberada === false,
              yaLiberada: comoAvanza.liberada === true,
              tipoTrabajo: orden.tipo_trabajo,
              estadoSegun: orden.estado_segun,
              planDeEtapas: orden.plan_etapas_manual,
              termino,
            }}
            permisos={perfil.permisos}
            esAdmin={perfil.rol.codigo === 'ADMIN'}
            reglas={comoAvanza.reglas}
          />
        }
      />

      {/* La pantalla a la que lleva «Registrar orden» dice qué pasó y recibe el
          cursor: con un <p> sin rol, el cursor quedaba en la página y no se oía
          nada (vigesimosexta pasada). */}
      {creada && orden.estado === 'BORRADOR' && (
        <AvisoEnfocado className="mb-4 rounded-[var(--radius-base)] bg-exito-suave px-3 py-2">
          <span data-orden-registrada>
            {/* La creada en el sistema toma el número al registrarse: si no es el que se mostró, se dice. */}
            {emitidaEnSistema && numeroMostrado && numeroMostrado !== orden.numero
              ? `Salió con el número ${orden.numero}: el ${numeroMostrado} que se mostraba ya no estaba libre al registrarla. `
              : ''}
            {/* A quien no aprueba no se le pide que apruebe: se le dice quién lo hace. */}
            {puede(perfil, 'ordenes.aprobar')
              ? 'Orden registrada con su PDF. Apruébala para que Diseño pueda definir las etapas.'
              : 'Orden registrada con su PDF. Gerencia la aprueba para que Diseño pueda definir las etapas.'}
          </span>
        </AvisoEnfocado>
      )}
      {/* A quien la aprueba se le dice dónde está lo que aprueba: el PDF no lo
          abre, y la ficha va al final del resumen. */}
      {!creada && vista === 'resumen' && orden.estado === 'BORRADOR' && emitidaEnSistema && puede(perfil, 'ordenes.aprobar') && (
        <p className="mb-4 rounded-[var(--radius-base)] bg-info-suave px-3 py-2 text-sm text-texto text-pretty" data-revisa-la-ficha>
          Esta OT se hizo en el sistema y espera la aprobación. Lo que se va a trabajar está en su{' '}
          <a href="#ficha-tecnica" className="font-medium text-acento underline">
            ficha técnica
          </a>
          .
        </p>
      )}
      {/* La emitida en el sistema desde su cotización (plan de las OT en el
          sistema, entrega 1) nace aprobada: Diseño ya la tiene. */}
      {creada && orden.estado === 'APROBADA' && emitidaEnSistema && (
        <AvisoEnfocado className="mb-4 rounded-[var(--radius-base)] bg-exito-suave px-3 py-2">
          <span data-ot-emitida>
            {numeroMostrado && numeroMostrado !== orden.numero
              ? `Salió con el número ${orden.numero}: el ${numeroMostrado} que se mostraba ya no estaba libre al registrarla. `
              : ''}
            OT emitida con su PDF y su{' '}
            <a href="#ficha-tecnica" className="font-medium text-acento underline">
              ficha técnica
            </a>
            . Diseño ya la tiene para definir las etapas, y Gerencia recibió el aviso.
          </span>
        </AvisoEnfocado>
      )}

      {/* La ficha corregida (entrega 1, parte 2): la OT dice a qué versión
          pasó y a quién se le avisó, con el cursor ahí. */}
      {corregidaA !== null && emitidaEnSistema && (
        <AvisoEnfocado className="mb-4 rounded-[var(--radius-base)] bg-exito-suave px-3 py-2">
          <span data-ficha-corregida={corregidaA}>
            La{' '}
            <a href="#ficha-tecnica" className="font-medium text-acento underline">
              ficha técnica
            </a>{' '}
            quedó en la versión {corregidaA}, con su PDF nuevo.{' '}
            {/* En borrador la OT todavía no se le anunció a Diseño ni al taller. */}
            {orden.estado === 'BORRADOR' ? 'Gerencia, que la tiene por aprobar, recibió el aviso.' : 'Diseño, Producción y Gerencia recibieron el aviso.'}
          </span>
        </AvisoEnfocado>
      )}

      {/* La que abrió el taller: se dice quién la revisa y que el trabajo no
          espera. Al abrirla se llega acá, a la pestaña de actividades. */}
      {porRevisar && (
        <p
          role={abierta ? 'status' : undefined}
          className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso"
        >
          {abierta ? <strong>Orden abierta. </strong> : <strong>Por revisar. </strong>}
          La abrió el taller y espera que Administración la apruebe o la rechace; ya se le
          avisó. Administración revisará sus datos; después Diseño definirá las etapas y Administración programará las fechas.
        </p>
      )}

      <FranjaCambioDeCliente cambio={cambioDeCliente}
        puedeRehacerPdf={puede(perfil, 'ordenes.editar') && puede(perfil, 'cotizaciones.ver_pdf_comercial')} />
      <FranjaCambioDeAccesorios orden={orden.id} />

      {orden.estado === 'PAUSADA' && orden.motivo_pausa && (
        <p className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso">
          <strong>Orden pausada:</strong> {orden.motivo_pausa}
        </p>
      )}
      {orden.estado === 'ANULADA' && orden.motivo_anulacion && (
        <p className="mb-4 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro">
          <strong>Orden anulada:</strong> {orden.motivo_anulacion}
        </p>
      )}
      {/* La unidad salió de la planta y la OT quedó entregada sola: lo que falta
          es su acta, y se dice a quién le toca. Si Tesorería todavía no libera
          la salida, eso va primero: sin la liberación el acta no entra. El
          porqué de «Entregada» ya va en la línea del estado; aquí solo lo que
          hay que hacer, y solo a quien tiene un paso que dar: a los demás se
          lo dice esa línea, sin color (`comoSeDiceQueFaltaElActa`). */}
      {faltaParaElActa && seDiceQueFaltaElActa === 'aviso' && (
        <p
          className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso"
          data-entregada-sin-acta={registraElActa ? 'la-registra' : 'la-espera'}
          data-falta-primero={faltaParaElActa.falta}
        >
          <strong>Entregada sin acta de conformidad.</strong> {faltaParaElActa.texto}
          {secciones.includes('entrega') && !soloLaOrden && (
            <>
              {' '}
              {/* Con el dedo, el enlace baja a su renglón y mide 44 px: dentro
                  del párrafo era una palabra de 20 px de alto. */}
              <Link
                href={`/ordenes/${orden.id}?vista=entrega#salida-de-la-unidad`}
                className="font-medium text-acento underline pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:w-fit pointer-coarse:items-center"
                data-ir-a-la-salida
              >
                {faltaParaElActa.enlace}
              </Link>
            </>
          )}
        </p>
      )}

      {esperaQueLaTermine && (
        <p className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso" data-por-terminar="">
          <strong>Por terminar.</strong> El taller lleva reportado el 100 %. Cuando la unidad esté lista, usa «Dar por terminada».
        </p>
      )}
      {esperaSuTermino && termino?.porAdministracion && (
        <p className="mb-4 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-aviso" data-espera-su-termino="">
          <strong>
            {termino.porAdministracion.puesto ?? 'Administración'} ya la dio por terminada el{' '}
            <span className="tabular">{fecha(termino.porAdministracion.en)}</span>, y su estado todavía no cambia.
          </strong>{' '}
          {esperaSuTermino}
        </p>
      )}
      {notaDelTermino?.nota && (
        <p className={cn('mb-4 rounded-[var(--radius-base)] bg-superficie-2 px-3 py-2 text-sm text-texto', enElResumen)} data-nota-del-termino={notaDelTermino.avance}>
          <strong>{notaDelTermino.puesto ?? 'Administración'} la dio por terminada con el {notaDelTermino.avance} % reportado:</strong>{' '}
          {notaDelTermino.nota}
        </p>
      )}

      <GarantiaDeOrden orden={orden} perfil={perfil} />

      {!soloLaOrden && <>
      {/* Sin envoltorio: la fila se pega bajo la barra mientras dura la página. */}
      <Pestanas className="mb-4" ordenId={orden.id} numero={orden.numero} activa={vista} contadores={contadores} visibles={secciones} />
      <Tarjeta data-cabecera-de-la-ot={vista} className={esResumen?'overflow-hidden border-acento/20':'border-borde shadow-none'}>
        <TarjetaCuerpo className={esResumen?'grid items-center gap-6 bg-gradient-to-r from-acento-suave/50 to-superficie p-5 sm:grid-cols-[minmax(0,1fr)_auto]':'flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:gap-x-6 sm:gap-y-3'}>
          <div className={esResumen?'flex min-w-0 items-center gap-4':'flex min-w-36 flex-1 items-center gap-3 sm:min-w-44'}>
            {esResumen&&<span className="hidden size-14 shrink-0 items-center justify-center rounded-2xl bg-acento-suave text-acento sm:flex"><Truck aria-hidden className="size-7"/></span>}
            <div className="min-w-0 flex-1">
              <div className={esResumen?'mb-2 flex items-baseline justify-between gap-4':'mb-1 flex items-baseline justify-between gap-2 sm:mb-2 sm:gap-4'}>
                <span className="text-xs font-medium text-texto-suave">Avance<span className={esResumen?undefined:'hidden sm:inline'}> de la unidad</span></span>
                <strong className={esResumen?'tabular text-lg text-texto':'tabular text-base text-texto sm:text-lg'}>{porcentaje(orden.avance_porcentaje)}</strong>
              </div>
              <Progreso valor={orden.avance_porcentaje} etiqueta="Avance de la orden de trabajo" alto={esResumen?'md':'sm'}/>
              {/* Desde el 2026-10-15 el avance es el del código interno: las
                  etapas que marca Diseño y lo que reporta Supervisión por código
                  (migración 20261026160000). La orden sin cotización sigue con
                  el de sus etapas. */}
              {esResumen&&<div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-texto-suave"><p className="min-w-0">{orden.avance_del_codigo?<>El del código <span className="font-mono">{orden.avance_del_codigo}</span>: etapas por área y reportes de Supervisión</>:'Según lo que reportan las áreas'} · {tipoCarroceria?.nombre??definir(TIPO_TRABAJO,orden.tipo_trabajo).etiqueta}</p><Link href={`/ordenes/${orden.id}/expediente`} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0 sm:pointer-coarse:min-h-11">Ver expediente</Link></div>}
              {/* La OT para llevar, en PDF, Word o Excel (pedido 6 de Administración):
                  con lo que quien la baja ve en esta pantalla. */}
              {esResumen&&<DescargarOt className="mt-3" ordenId={orden.id} numero={orden.numero}/>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex items-center gap-2">
              <CalendarDays aria-hidden className="size-4 shrink-0 text-texto-suave"/>
              <div><p className="text-xs text-texto-suave">Entrega<span className={esResumen?undefined:'hidden sm:inline'}> comprometida</span></p><p className={entregaVencida?'tabular font-semibold text-peligro':'tabular font-semibold text-texto'}>{fecha(orden.fecha_entrega_comprometida)}</p>
                {(esResumen||entregaVencida)&&<p className={entregaVencida?'mt-1 max-w-48 text-xs text-peligro':'mt-1 max-w-48 text-xs text-texto-suave'}>{pieDeEntrega(orden.fecha_fin_real,orden.fecha_entrega_comprometida,ESTADOS_CERRADOS.includes(orden.estado))}</p>}
                {/* El término del código sale de las etapas que reparte RR. HH.; la
                    entrega no se mueve sola: si la pasa, se dice aquí, donde
                    Administración la cambia (migración 20261204900000). */}
                {terminoDelCodigo==='no-se-pudo-leer'&&!ESTADOS_CERRADOS.includes(orden.estado)&&<p className="mt-1 max-w-64 text-xs text-aviso" data-termino-del-codigo="">No se pudo leer cuándo termina el código. Vuelve a cargar la página.</p>}
                {/* Ámbar, como el semáforo del tablero (DKS: «Por vencer»). Terminado,
                    en pasado; con etapas sin fecha, puede ser después. */}
                {terminoDelCodigo&&terminoDelCodigo!=='no-se-pudo-leer'&&!ESTADOS_CERRADOS.includes(orden.estado)&&<p className={cn('mt-1 max-w-64 text-xs',terminoDelCodigo.dias_pasa_entrega!==null?'text-aviso':cn('text-texto-suave',enElResumen))} data-termino-del-codigo={terminoDelCodigo.termino} data-pasa-la-entrega={terminoDelCodigo.dias_pasa_entrega??''}>
                  {terminoDelCodigo.terminado?'El código terminó el ':'El código termina el '}<span className="tabular font-medium">{fecha(terminoDelCodigo.termino)}</span>
                  {terminoDelCodigo.dias_pasa_entrega!==null?<>: {terminoDelCodigo.terminado?pasaLaEntregaEnPalabras(terminoDelCodigo.dias_pasa_entrega).replace(/^pasa /,'pasó ').replace(/^termina /,'terminó '):pasaLaEntregaEnPalabras(terminoDelCodigo.dias_pasa_entrega)}</>:null}
                  {terminoDelCodigo.etapas_sin_fecha>0&&!terminoDelCodigo.terminado?<>{terminoDelCodigo.dias_pasa_entrega!==null?', o más':', o después'}: {terminoDelCodigo.etapas_sin_fecha===1?'1 etapa sigue':`${terminoDelCodigo.etapas_sin_fecha} etapas siguen`} sin fecha</>:null}
                  {terminoDelCodigo.dias_pasa_entrega!==null&&puede(perfil,'ordenes.editar')?<>. <Link href={`/ordenes/${orden.id}#editar-ot`} className="font-medium text-acento hover:underline" data-ir-a-editar-ot>Cambia la entrega en «Editar OT»</Link></>:null}
                </p>}
              </div>
            </div>
            {ocDelCliente&&(ocDelCliente.ultima||ocDelCliente.falta)&&<div className={cn('sm:border-l sm:border-borde sm:pl-4',enElResumen)} data-oc-en-la-cabecera={ocDelCliente.ultima?'si':'falta'}><p className="text-xs text-texto-suave">OC del cliente</p>
              {ocDelCliente.ultima?.url?<a href={ocDelCliente.ultima.url} target="_blank" rel="noreferrer" data-visor-nombre="OC del cliente" data-visor-detalle={`OT ${orden.numero}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-acento hover:underline"><ReceiptText aria-hidden className="size-4"/>{ocDelCliente.ultima.cuantas>1?`Abrir la última (${ocDelCliente.ultima.cuantas})`:'Abrir OC'}</a>
                :ocDelCliente.ultima?<p className="text-xs text-aviso">Archivo no disponible</p>
                :<Link href={`/ordenes/${orden.id}#oc-del-cliente`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-acento hover:underline"><Upload aria-hidden className="size-4"/>Subir OC</Link>}
            </div>}
            {cotizacionPdf&&<div className={cn('sm:border-l sm:border-borde sm:pl-4',enElResumen)}><p className="text-xs text-texto-suave">Cotización {cotizacionPdf.numero}</p>
              {/* El monto de la venta, a quien ve lo comercial de la OT (pedido 5 de
                  Administración): la planta no llega aquí, `cotizacionPdf` le llega vacío. */}
              {cotizacionPdf.venta&&<p className="tabular text-sm font-semibold text-texto" data-monto-de-la-ot>{moneda(cotizacionPdf.venta.monto,cotizacionPdf.venta.moneda)}{(cotizacionPdf.venta.unidades??1)>1&&<span className="font-normal text-texto-suave"> · por {cotizacionPdf.venta.unidades} unidades</span>}</p>}
              {cotizacionPdf.url?<a href={cotizacionPdf.url} target="_blank" rel="noreferrer" data-visor-nombre={`Cotización ${cotizacionPdf.numero}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-acento hover:underline"><FileText aria-hidden className="size-4"/>{cotizacionPdf.revisionPendiente?'Abrir la versión aprobada':'Abrir cotización'}</a>:<p className="text-xs text-aviso">PDF no disponible</p>}
            </div>}
          </div>
        </TarjetaCuerpo>
      </Tarjeta>
      </>}
    </>
  )
}
