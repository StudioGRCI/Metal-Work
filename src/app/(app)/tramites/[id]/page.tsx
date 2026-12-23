import type { ReactNode } from 'react'
import Link from 'next/link'
import { FranjaCambioDeAccesorios } from '@/components/documentos/franja-cambio-de-accesorios'
import { FranjaCambioDeCliente } from '@/components/documentos/franja-cambio-de-cliente'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { notFound, redirect } from 'next/navigation'

import { FichaTecnicaDeLaUnidad } from '@/components/codigo-interno/ficha-tecnica'
import { CotizacionDelCodigo } from '@/components/documentos/cotizacion-del-codigo'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { AccionesDeFila, SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cotizacionAprobadaDelCodigo } from '@/lib/datos/cotizaciones-pdf'
import { fichaTecnicaDeUnidad, puedeVerFichaTecnica } from '@/lib/datos/ficha-tecnica'
import { archivosDelTramite, cargarTramite, gestionesDelTramite, type ArchivoDelTramite, type GestionDelTramite, type Tramite } from '@/lib/datos/tramites'
import { loQueFaltaDeLaFicha } from '@/lib/dominio/ficha-tecnica'
import { AMBITO_TRAMITE, CLASE_DE_ARCHIVO, faltaRenovar, nombreDeLaUnidad, ORIGEN_TRAMITE, PERMISOS_TRAMITES, plazoDelTramite, SITUACION_TRAMITE, vigenciaDelDocumento } from '@/lib/dominio/tramites'
import { diaLima, fecha, fechaHora, hoyLima, tamanoArchivo } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'

import { ActualizarTramite, AprobarAnulacion, AvisoDelTramite, NoAprobarAnulacion, PedirAnulacion, RenovarTramite } from './controles'
import { AnotarGestion, CerrarTramite, RetirarArchivo, SubirArchivo } from './expediente'

export const metadata = { title: 'Trámite' }

const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un trámite: en qué va, su plazo, su expediente (los archivos y las gestiones,
 * entrega 2), de quién es y lo que se sabe de él. Si es de una unidad, su ficha
 * técnica (las medidas generales y las vistas que adjunta Diseño, migración
 * 20261203300000), para consultarla sin abrir la OT. Al Tramitador, además, la
 * cotización aprobada de esa unidad sin lo comercial (plan de las OT en el
 * sistema, entrega 2; StudioGRCI, 2026-12-17: «Sí, en su pantalla por
 * código»): qué se vendió y con qué accesorios, sin el precio ni la forma de
 * pago, que la base no le da (`cotizacion_aprobada_del_codigo`). Arriba, lo que le toca a
 * quien mira, como lo dice la base (`puede_*`), con el mismo permiso que la
 * función que escribe.
 */
export default async function PaginaTramite({ params }: PageProps<'/tramites/[id]'>) {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_TRAMITES])) redirect('/sin-permiso')
  const { id } = await params
  if (!FORMA_DE_ID.test(id)) notFound()
  const elTramite = cargarTramite(id)
  // Las medidas y las vistas de la unidad, para llenar el trámite: las de la OT
  // del trámite si las tiene. Sale apenas se sabe de qué unidad es, sin esperar
  // al expediente. `undefined` si no lleva ficha (de la empresa, o quien mira no
  // la ve) y `null` si no se pudo leer.
  const laFicha = Promise.all([elTramite, puedeVerFichaTecnica()]).then(([tramite, ve]) => {
    if (!tramite || tramite.ambito !== 'UNIDAD' || !tramite.unidad_id || ve === false) return undefined
    if (ve === null) return null
    return fichaTecnicaDeUnidad(tramite.unidad_id, tramite.orden_id).catch((e: unknown) => {
      console.error('Trámite: no se pudo leer la ficha técnica de la unidad.', e)
      return null
    })
  })
  // La cotización de la unidad, al Tramitador: quien más ve los trámites la
  // tiene en la OT. `undefined` si no le toca, el trámite no es de una unidad
  // con código o está anulado (la base ya no se la da por un trámite anulado).
  const laCotizacion = elTramite.then((tramite) =>
    tramite && tramite.ambito === 'UNIDAD' && tramite.estado !== 'ANULADO' && tramite.codigo_interno && puede(perfil, 'tramites.gestionar')
      ? cotizacionAprobadaDelCodigo(tramite.codigo_interno).catch((e: unknown) => {
          console.error('Trámite: no se pudo leer la cotización aprobada de la unidad.', e)
          return 'no-se-pudo-leer' as const
        })
      : undefined,
  )
  // El último cambio de cliente de la unidad, para su franja (entrega 3).
  const elCambio = elTramite.then((tramite) =>
    tramite && tramite.ambito === 'UNIDAD' && tramite.codigo_interno ? ultimoCambioDeCliente({ codigo: tramite.codigo_interno }) : null,
  )
  const [t, archivos, gestiones, ficha, cotizacion, cambioDeCliente] = await Promise.all([
    elTramite,
    archivosDelTramite(id),
    gestionesDelTramite(id),
    laFicha,
    laCotizacion,
    elCambio,
  ])
  if (!t) notFound()
  const faltaDeLaFicha = ficha ? loQueFaltaDeLaFicha(ficha.archivos.map((a) => a.parte)) : null
  // El trámite nace de una OT: si su ficha es de otra OT de la unidad, se dice.
  const fichaDeOtraOt = Boolean(ficha && ficha.archivos.length > 0 && t.orden_numero && ficha.deLaOrden === false)
  const hoy = hoyLima()
  const enPie = archivos.filter((a) => !a.retirado_en)
  const retirados = archivos.filter((a) => a.retirado_en)
  const documentoFinal = enPie.find((a) => a.clase === 'DOCUMENTO_FINAL') ?? null
  // El número de la OT lleva a ella solo si quien mira abre las OT.
  const veOt = puede(perfil, ['ordenes.ver', 'ordenes.listar'])
  const s = SITUACION_TRAMITE[t.situacion]
  const plazo = plazoDelTramite(t.dias_para_limite, t.por_vencer)
  const vigencia = vigenciaDelDocumento(t, hoy)
  const deQuien = t.ambito === 'UNIDAD' ? nombreDeLaUnidad(t) : 'De la empresa'

  const acciones = (
    <>
      {/* La respuesta lleva la hora del pedido que esta ficha muestra: si se volvió a pedir, la base no responde por ella. */}
      {t.puede_resolver_anulacion && t.anulacion_pedida_en && (
        <AprobarAnulacion id={t.id} numero={t.numero} motivo={t.motivo_anulacion} pidio={t.anulacion_pidio} pedido={t.anulacion_pedida_en} />
      )}
      {t.puede_resolver_anulacion && t.anulacion_pedida_en && <NoAprobarAnulacion id={t.id} numero={t.numero} pedido={t.anulacion_pedida_en} />}
      {t.puede_actualizar && <ActualizarTramite tramite={t} hoy={hoy} />}
      {t.puede_concluir && <CerrarTramite tramite={t} hoy={hoy} />}
      {t.puede_renovar && <RenovarTramite id={t.id} numero={t.numero} vigenteHasta={t.vigente_hasta} vencido={vigencia === 'vencido'} leToca={faltaRenovar(t, hoy)} />}
      {t.puede_pedir_anulacion && <PedirAnulacion id={t.id} numero={t.numero} />}
    </>
  )

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="tabular">{t.numero}</span>}
        descripcion={[t.tipo, deQuien, t.cliente].filter(Boolean).join(' · ')}
        migas={[{ titulo: 'Trámites', ruta: '/tramites' }, { titulo: t.numero }]}
        acciones={acciones}
        estado={<AvisoDelTramite />}
      />

      {cambioDeCliente && <FranjaCambioDeCliente cambio={cambioDeCliente} />}
      {t.ambito === 'UNIDAD' && t.codigo_interno && <FranjaCambioDeAccesorios codigo={t.codigo_interno} />}

      <div className="space-y-5">
        <Tarjeta>
          <TarjetaCuerpo className="space-y-4">
            <div className="flex flex-wrap items-center gap-2" data-situacion={t.situacion}>
              {s ? <Insignia tono={s.tono}>{s.etiqueta}</Insignia> : t.situacion}
              {plazo && (
                <Insignia tono={plazo.tono} className="tabular" data-plazo={t.dias_para_limite ?? undefined}>
                  {plazo.texto}
                </Insignia>
              )}
              {t.se_renueva && t.situacion !== 'ANULADO' && <Insignia tono="info">Se renueva</Insignia>}
              {t.origen !== 'MANUAL' && ORIGEN_TRAMITE[t.origen] && (
                <Insignia tono="neutro" data-origen={t.origen}>
                  {ORIGEN_TRAMITE[t.origen].etiqueta}
                </Insignia>
              )}
            </div>
            <QueSigue tramite={t} />
            {/* El cierre: cuándo, quién y el documento que lo prueba, a un toque. */}
            {t.concluido_en && (
              <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm" data-concluido>
                <p className="font-medium text-texto">
                  {/* «Concluido» ya lo dice la insignia: aquí, de cuándo es su documento. */}
                  {t.estado === 'ANULADO' ? 'Estaba concluido: el ' : 'El '}
                  documento final es del {fecha(t.fecha_conclusion)}
                </p>
                {vigencia && (
                  // En rojo solo lo que falta renovar: del anulado, y del que tuvo su renovación y se anuló, no se espera nada.
                  <p className={faltaRenovar(t, hoy) ? 'mt-1 font-medium text-peligro' : 'mt-1 text-texto'} data-vigencia={vigencia}>
                    {vigencia === 'vigente' ? 'Vale hasta el' : 'Venció el'} {fecha(t.vigente_hasta)}.
                  </p>
                )}
                <p className="mt-1 text-xs text-texto-suave">
                  Lo cerró {t.concluyo ?? 'quien lo lleva'}, {fechaHora(t.concluido_en)}
                </p>
                {documentoFinal && (
                  <Link
                    href={`/tramites/archivo/${documentoFinal.id}`}
                    target="_blank"
                    prefetch={false}
                    className="mt-1 inline-flex min-h-11 items-center font-medium text-acento hover:underline"
                    data-ver-documento-final
                  >
                    Ver el documento final
                    <span className="sr-only"> (se abre en otra pestaña)</span>
                  </Link>
                )}
              </div>
            )}
            {/* La renovación y lo que renueva, a un toque: es la misma historia en dos trámites. */}
            {(t.renueva_a || t.renovado_con) && (
              <div className="space-y-1 text-sm" data-renovacion>
                {t.renueva_a && t.renueva_numero && (
                  <p className="text-texto">
                    Renueva el documento del{' '}
                    <Link href={`/tramites/${t.renueva_a}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
                      {t.renueva_numero}
                    </Link>
                    .
                  </p>
                )}
                {t.renovado_con && t.renovado_numero && (
                  <p className="text-texto">
                    {t.renovado_estado === 'ANULADO' ? 'Su renovación, el ' : 'Se renueva con el '}
                    <Link href={`/tramites/${t.renovado_con}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
                      {t.renovado_numero}
                    </Link>
                    {t.renovado_estado === 'ANULADO'
                      ? ', se anuló: no se abre otra sola.'
                      : `, ${(SITUACION_TRAMITE[t.renovado_estado ?? '']?.etiqueta ?? '').toLowerCase()}.`}
                  </p>
                )}
              </div>
            )}
            {t.situacion === 'POR_ANULAR' && (
              <div className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm" data-pedido-de-anulacion>
                <p className="font-medium text-texto">
                  {t.anulacion_pidio ?? 'Quien lo lleva'} pidió anularlo{t.anulacion_pedida_en ? `, ${fechaHora(t.anulacion_pedida_en)}` : ''}
                </p>
                {t.motivo_anulacion && <p className="mt-1 whitespace-pre-wrap text-texto">{t.motivo_anulacion}</p>}
              </div>
            )}
            {/* Por qué se anuló, o por qué no: arriba, junto a cómo va. En el teléfono quedaba al fondo. */}
            {t.anulado_en && (
              <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm" data-anulado>
                <p className="font-medium text-texto">
                  Anulado con el visto de {t.anulo ?? 'Gerencia'}, {fechaHora(t.anulado_en)}
                </p>
                {t.motivo_anulacion && <p className="mt-1 whitespace-pre-wrap text-texto">{t.motivo_anulacion}</p>}
                <p className="mt-1 text-xs text-texto-suave">
                  Lo pidió {t.anulacion_pidio ?? 'quien lo lleva'}
                  {t.anulacion_pedida_en ? `, ${fechaHora(t.anulacion_pedida_en)}` : ''}
                </p>
              </div>
            )}
            {t.anulacion_rechazada_en && (
              <div className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm" data-anulacion-no-aprobada>
                <p className="font-medium text-texto">
                  {t.anulacion_rechazo ?? 'Gerencia'} no aprobó anularlo, {fechaHora(t.anulacion_rechazada_en)}
                </p>
                {t.anulacion_rechazo_motivo && <p className="mt-1 whitespace-pre-wrap text-texto">{t.anulacion_rechazo_motivo}</p>}
                <p className="mt-1 text-xs text-texto-suave">
                  Lo había pedido {t.anulacion_pidio ?? 'quien lo lleva'}
                  {t.motivo_anulacion ? `: «${t.motivo_anulacion}»` : ''}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-texto-suave">Qué se tramita</p>
              <p className="mt-1 max-w-3xl text-sm whitespace-pre-wrap text-texto">{t.asunto}</p>
            </div>
            <div className="flex flex-wrap items-start gap-x-8 gap-y-3 text-sm">
              <Dato titulo="Entidad">{t.entidad}</Dato>
              <Dato titulo="N.º de expediente">{t.expediente ?? <Falta>Sin número todavía</Falta>}</Dato>
              <Dato titulo="Se presentó el">{t.fecha_inicio ? fecha(t.fecha_inicio) : <Falta>Todavía no se presenta</Falta>}</Dato>
              <Dato titulo="Fecha límite">{t.fecha_limite ? fecha(t.fecha_limite) : <Falta>Sin fecha límite</Falta>}</Dato>
            </div>
            {t.nota && (
              <div data-nota>
                <p className="text-xs text-texto-suave">{t.estado === 'OBSERVADO' ? 'Qué observó la entidad' : 'Nota'}</p>
                <p className="mt-1 max-w-3xl text-sm whitespace-pre-wrap text-texto">{t.nota}</p>
              </div>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta id="expediente">
          <TarjetaCabecera
            titulo="Expediente"
            // Vacío, lo dice el cuerpo de la tarjeta: aquí sería repetirlo.
            descripcion={enPie.length === 0 ? undefined : `${enPie.length} ${enPie.length === 1 ? 'archivo' : 'archivos'}`}
            ayuda="El cargo de presentación, los recibos de las tasas, lo que haga falta guardar y, al final, el documento que entrega la entidad. PDF o foto, hasta 20 MB cada uno. Un archivo no se borra: el que se subió por error se retira, con su motivo."
            acciones={t.puede_llevar_expediente ? <SubirArchivo tramiteId={t.id} numero={t.numero} /> : undefined}
          />
          {/* El verde de subir y de retirar, junto a su botón: en el teléfono el encabezado queda lejos. */}
          <AvisoDelTramite donde="expediente" className="border-b border-borde px-4 py-2" />
          <TarjetaCuerpo className="space-y-4">
            {enPie.length === 0 ? (
              <SinDatos
                compacto
                titulo="El expediente está vacío"
                descripcion={
                  t.puede_llevar_expediente
                    ? t.estado === 'POR_INICIAR'
                      ? 'Sube el cargo cuando presentes el trámite, y cada recibo que pagues.'
                      : 'Sube el cargo de presentación y cada recibo que pagues.'
                    : t.situacion === 'ANULADO'
                      ? 'El trámite se anuló sin archivos.'
                      : 'Quien lleva el trámite todavía no subió ningún archivo.'
                }
              />
            ) : (
              <ul className="divide-y divide-borde" data-archivos>
                {enPie.map((a) => (
                  <FilaDeArchivo key={a.id} archivo={a} cierraElTramite={a.clase === 'DOCUMENTO_FINAL' && t.estado === 'CONCLUIDO'} />
                ))}
              </ul>
            )}
            {retirados.length > 0 && (
              <Pliegue titulo={`Retirados (${retirados.length})`} data-archivos-retirados="">
                <ul className="divide-y divide-borde">
                  {retirados.map((a) => (
                    <FilaDeArchivo key={a.id} archivo={a} cierraElTramite={false} />
                  ))}
                </ul>
              </Pliegue>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta id="gestiones">
          <TarjetaCabecera
            titulo="Gestiones"
            descripcion={gestiones.length === 0 ? undefined : `${gestiones.length} ${gestiones.length === 1 ? 'anotada' : 'anotadas'}`}
            ayuda="La bitácora del trámite: cada ida a la entidad, cada llamada, cada entrega, con su fecha. Lo anotado no se corrige ni se borra."
            acciones={t.puede_llevar_expediente ? <AnotarGestion tramiteId={t.id} numero={t.numero} hoy={hoy} /> : undefined}
          />
          <AvisoDelTramite donde="gestiones" className="border-b border-borde px-4 py-2" />
          <TarjetaCuerpo>
            {gestiones.length === 0 ? (
              <SinDatos
                compacto
                titulo="Todavía no hay gestiones"
                descripcion={
                  t.puede_llevar_expediente
                    ? 'Anota cada vez que vayas a la entidad o te respondan: así se sabe qué se hizo y cuándo.'
                    : 'Quien lleva el trámite todavía no anotó ninguna.'
                }
              />
            ) : (
              <ol className="divide-y divide-borde" data-gestiones>
                {gestiones.map((g) => (
                  <FilaDeGestion key={g.id} gestion={g} />
                ))}
              </ol>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        {ficha !== undefined && (
          <Tarjeta id="ficha-tecnica" data-ficha-de-la-unidad>
            <TarjetaCabecera
              titulo="Ficha técnica de la unidad"
              // A la vista, solo lo que cambia: si ya está completa o qué le falta, y de qué OT es.
              descripcion={
                ficha === null || ficha.archivos.length === 0
                  ? undefined
                  : [
                      faltaDeLaFicha ? `Faltan ${faltaDeLaFicha}` : 'Medidas generales y vistas adjuntas',
                      t.orden_numero && ficha.deLaOrden ? `De la OT ${t.orden_numero}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
              }
              ayuda="Las medidas generales y las vistas de la unidad, que Diseño adjunta a su OT. Sirven para llenar los datos del trámite. Aquí solo se consultan: las adjunta y las cambia Diseño."
            />
            <TarjetaCuerpo className="space-y-3">
              {ficha === null ? (
                <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-ficha-sin-leer>
                  No se pudo leer la ficha técnica. Recarga la página para verla.
                </p>
              ) : ficha.archivos.length === 0 ? (
                <SinDatos
                  compacto
                  titulo="Todavía no hay ficha técnica de esta unidad"
                  descripcion="Cuando Diseño adjunte las medidas generales y las vistas de la unidad a su OT, aparecen aquí. Si las necesitas antes, pídeselas a Diseño."
                />
              ) : (
                <>
                  {fichaDeOtraOt && (
                    <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-ficha-de-otra-ot>
                      Esta ficha técnica es de otra OT de la misma unidad, no de la OT {t.orden_numero} de este trámite. Confirma con Diseño que las medidas
                      valen para este trabajo.
                    </p>
                  )}
                  <FichaTecnicaDeLaUnidad archivos={ficha.archivos} />
                </>
              )}
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        <Tarjeta>
          <TarjetaCabecera titulo="De quién es" />
          <TarjetaCuerpo>
            <div className="flex flex-wrap items-start gap-x-8 gap-y-3 text-sm">
              <Dato titulo="Tipo">
                {t.tipo}
                <span className="block text-xs text-texto-suave">{AMBITO_TRAMITE[t.ambito]?.etiqueta ?? t.ambito}</span>
              </Dato>
              {t.ambito === 'UNIDAD' && <Dato titulo="Unidad">{nombreDeLaUnidad(t)}</Dato>}
              {t.cliente && <Dato titulo="Cliente">{t.cliente}</Dato>}
              {t.orden_numero && (
                <Dato titulo="OT">
                  {veOt && t.orden_id ? (
                    <Link href={`/ordenes/${t.orden_id}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
                      {t.orden_numero}
                    </Link>
                  ) : (
                    <span className="tabular font-semibold">{t.orden_numero}</span>
                  )}
                </Dato>
              )}
              <Dato titulo={t.origen === 'MANUAL' ? 'Registró' : 'Lo abrió'}>
                {t.registro
                  ? [t.registro, t.registro_puesto].filter(Boolean).join(' · ')
                  : t.origen === 'OT'
                    ? `El sistema, al terminar la unidad de la OT ${t.orden_numero ?? ''}`.trim()
                    : 'El sistema, al acercarse el vencimiento'}
                <span className="block text-xs text-texto-suave">{fechaHora(t.creado_en)}</span>
              </Dato>
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        {/* Al final: es de consulta, y lo del trámite va primero. */}
        {cotizacion !== undefined && t.codigo_interno && (
          <section id="cotizacion" aria-labelledby="titulo-cotizacion" className="space-y-3">
            <h2 id="titulo-cotizacion" className="text-base font-semibold text-texto">
              Lo que se vendió para esta unidad
            </h2>
            <CotizacionDelCodigo codigo={t.codigo_interno} cotizacion={cotizacion} />
          </section>
        )}

      </div>
    </>
  )
}

/** Qué sigue y quién lo hace, en una línea: lo que le toca a quien mira, o a quién espera. */
function QueSigue({ tramite: t }: { tramite: Tramite }) {
  let texto: string | null = null
  let enlace: ReactNode = null
  if (t.puede_resolver_anulacion) {
    texto = 'Te toca: aprueba la anulación o di por qué no. Mientras tanto el trámite no se cambia.'
  } else if (t.situacion === 'POR_ANULAR') {
    texto = 'Espera el visto de Gerencia para anularse. Hasta que responda, no se cambia.'
  } else if (t.situacion === 'ANULADO') {
    texto = null
  } else if (t.situacion === 'CONCLUIDO') {
    texto = t.puede_llevar_expediente
      ? 'El expediente sigue abierto para lo que venga después: el cargo de entrega al cliente, una gestión.'
      : 'El documento que entregó la entidad está en el expediente.'
    // Lo que se renueva y todavía no tiene renovación: quién la abre y cuándo.
    // Con la renovación anulada no se abre otra sola: lo dice el bloque de la renovación.
    // Solo a quien la puede abrir (su tipo sigue en uso y no tiene otra) y si su
    // documento todavía vale: la revisión no abre la de uno ya vencido.
    // La de uno vencido se abre a mano, y eso va primero. Pudo renovarse con un
    // trámite aparte, que la base no enlaza: por eso «si todavía no lo renuevas».
    if (vigenciaDelDocumento(t, hoyLima()) === 'vencido') {
      // Con la renovación anulada ya se decidió algo: no le toca, solo puede.
      const anulada = Boolean(t.renovado_con)
      if (t.puede_renovar) {
        texto = anulada
          ? 'Su documento ya venció y su renovación se anuló. Si todavía hace falta, abre otra con «Renovar ahora».'
          : 'Te toca: su documento ya venció. Si todavía no lo renuevas, ábrele su renovación con «Renovar ahora».'
      } else if (t.puede_llevar_expediente) {
        // Quien lo lleva no la puede abrir solo por esto: su tipo está fuera de uso.
        texto = `Su documento ya venció${anulada ? ' y su renovación se anuló' : ''}. Su tipo está fuera de uso: para renovarlo, actívalo primero en `
        enlace = (
          <Link href={`/tramites?tipos=ver#tipo-${t.tipo_id}`} className="font-medium text-acento hover:underline" data-ir-al-tipo>
            «Tipos de trámite»
          </Link>
        )
      } else {
        texto = anulada
          ? 'Su documento ya venció y su renovación se anuló.'
          : 'Su documento ya venció y no tiene una renovación abierta: la abre quien lleva los trámites.'
      }
    } else if (t.puede_renovar && !t.renovado_con && t.vigente_hasta) {
      texto += ' Al llegar el primer día de aviso de su tipo, el sistema abre su renovación.'
    }
  } else if (t.puede_actualizar && t.vencido) {
    // Pasada la fecha límite se sigue igual: se presenta, se subsana y se cierra. Solo se dice cómo.
    // La de una renovación es el día en que venció su documento: no se corre, o dejaría de salir vencido.
    // Lo mismo la registrada a mano con ese día ya pasado: es la del documento que el sistema no tenía.
    const renovacion = t.origen === 'RENOVACION'
    const yaHabiaVencido = Boolean(t.fecha_limite && t.creado_en && t.fecha_limite < diaLima(t.creado_en))
    const porQue = renovacion ? 'el documento que renueva ya venció' : 'ya pasó su fecha límite'
    const otroPlazo = renovacion || yaHabiaVencido ? '' : ' Si te dieron más plazo, cambia la fecha con «Actualizar».'
    texto =
      t.estado === 'POR_INICIAR'
        ? `${t.origen === 'OT' ? 'Lo abrió el sistema al terminar la unidad de la OT. ' : ''}Te toca: ${porQue}, y se tramita igual. Cuando lo presentes ante la entidad, anota la fecha y su número de expediente con «Actualizar», y sube el cargo.`
        : t.estado === 'OBSERVADO'
          ? `Te toca: ${porQue}. Subsana lo que observó la entidad y vuelve a ponerlo «En trámite».${otroPlazo}`
          : `En la entidad, y ${porQue}. Anota cada gestión y, cuando te entreguen el documento, ciérralo subiéndolo.${otroPlazo}`
  } else if (t.puede_actualizar) {
    texto =
      t.estado === 'POR_INICIAR'
        ? (t.origen === 'OT' ? 'Lo abrió el sistema al terminar la unidad de la OT. ' : t.origen === 'RENOVACION' ? 'Es una renovación. ' : '') +
          'Te toca: cuando lo presentes ante la entidad, anota la fecha y su número de expediente, y sube el cargo.'
        : t.estado === 'OBSERVADO'
          ? 'Te toca: subsana lo que observó la entidad y vuelve a ponerlo «En trámite».'
          : 'En la entidad. Anota cada gestión y, cuando te entreguen el documento, ciérralo subiéndolo.'
  } else {
    texto = SITUACION_TRAMITE[t.situacion]?.descripcion ?? null
    if (texto && t.vencido && t.origen === 'RENOVACION') texto += ' El documento que renueva ya venció.'
  }
  if (!texto) return null
  return (
    <p className="max-w-3xl text-sm text-texto" data-que-sigue>
      {texto}
      {enlace}
      {enlace && '.'}
    </p>
  )
}

/** Un archivo del expediente: qué es, quién lo subió y cuándo, y abrirlo. El retirado dice por qué. */
function FilaDeArchivo({ archivo: a, cierraElTramite }: { archivo: ArchivoDelTramite; cierraElTramite: boolean }) {
  const clase = CLASE_DE_ARCHIVO[a.clase]
  // Cómo se lee: su descripción, o el nombre con que se subió.
  const nombre = a.descripcion ?? a.nombre ?? clase?.etiqueta ?? 'Archivo'
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0" data-archivo={a.clase} data-retirado={a.retirado_en ? '' : undefined}>
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {clase ? <Insignia tono={a.retirado_en ? 'neutro' : clase.tono}>{clase.etiqueta}</Insignia> : a.clase}
          {a.retirado_en && <Insignia tono="neutro">Retirado</Insignia>}
        </div>
        <p className={a.retirado_en ? 'text-sm break-words text-texto-suave line-through' : 'text-sm font-medium break-words text-texto'}>{nombre}</p>
        <p className="text-xs break-words text-texto-suave">
          {[a.descripcion ? a.nombre : null, tamanoArchivo(a.tamano), `Lo subió ${a.subio}, ${fechaHora(a.subido_en)}`].filter(Boolean).join(' · ')}
        </p>
        {a.retirado_en && (
          <p className="text-xs break-words text-texto" data-motivo-del-retiro>
            Lo retiró {a.retiro ?? 'quien lleva el trámite'}, {fechaHora(a.retirado_en)}: {a.retiro_motivo}
          </p>
        )}
      </div>
      <AccionesDeFila>
        <EnlaceBoton href={`/tramites/archivo/${a.id}`} target="_blank" prefetch={false} variante="contorno" tamano="sm" aria-label={`Ver ${nombre} (se abre en otra pestaña)`} data-ver-archivo>
          Ver
        </EnlaceBoton>
        {a.puede_retirar && <RetirarArchivo id={a.id} nombre={nombre} esElFinal={cierraElTramite} />}
      </AccionesDeFila>
    </li>
  )
}

/** Una gestión de la bitácora: su fecha, qué se hizo y quién la anotó. */
function FilaDeGestion({ gestion: g }: { gestion: GestionDelTramite }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0" data-gestion>
      <p className="tabular text-xs font-medium text-texto-suave">{fecha(g.fecha)}</p>
      <p className="mt-1 max-w-3xl text-sm break-words whitespace-pre-wrap text-texto">{g.detalle}</p>
      <p className="mt-1 text-xs text-texto-suave">
        Anotó {g.anoto}, {fechaHora(g.anotado_en)}
      </p>
    </li>
  )
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-texto-suave">{titulo}</p>
      <div className="tabular text-texto">{children}</div>
    </div>
  )
}

function Falta({ children }: { children: React.ReactNode }) {
  return <span className="text-texto-suave">{children}</span>
}
