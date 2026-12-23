import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia, type Tono } from '@/components/ui/etiqueta-estado'
import { tramos } from '@/components/ui/indicador'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { costoDeOrdenes } from '@/lib/datos/costos-ot'
import { historiaDeUnidad, obtenerUnidad, type HistoriaDeUnidad } from '@/lib/datos/unidades'
import { TIPO_TRABAJO, definir, estadoDeOrden } from '@/lib/dominio/estados'
import { dias, diasEntre } from '@/lib/dominio/expediente'
import { CODIGO_SIN_AVANCE, codigoDeCosteoDeLaOt, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { nombreDeUnidad, tipoDeVehiculo } from '@/lib/dominio/unidades'
import { fecha, hoyLima, moneda, numero, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'
import { esUuid } from '@/lib/utils'

export async function generateMetadata({ params }: PageProps<'/unidades/[id]'>): Promise<Metadata> {
  const { id } = await params
  if (!esUuid(id)) notFound()
  const unidad = await obtenerUnidad(id)
  return { title: unidad ? nombreDeUnidad(unidad) : 'Unidad no encontrada' }
}

/**
 * La ficha de una unidad: el vehículo, su garantía y todo lo que pasó con él en
 * el taller —la fabricación de la carrocería, las garantías, las reparaciones—,
 * con lo que costó cada trabajo para quien ve el costo. Es la pregunta de
 * Gerencia sobre una carrocería ya entregada: «¿qué le hicimos y cuánto nos
 * costó, garantías incluidas?».
 */
export default async function PaginaUnidad({ params }: PageProps<'/unidades/[id]'>) {
  const perfil = await exigirPermiso(['clientes.ver', 'produccion.ver'])
  const { id } = await params
  if (!esUuid(id)) notFound()

  const unidad = await obtenerUnidad(id)
  if (!unidad) notFound()

  const verOrdenes = puede(perfil, 'ordenes.ver')
  const verCosto = puede(perfil, 'costos.ver')
  const verMargen = verCosto && puede(perfil, 'cotizaciones.ver_pdf_comercial')

  const historia = await historiaDeUnidad(unidad)
  // Con código interno, la unidad tiene un solo costo, el de su código: su fabricación y sus
  // reparaciones cargan ahí y no se reparten. La garantía y el mantenimiento no: cada uno cuesta
  // en el código de su OT (`codigoDeCosteoDeLaOt`, migración 20261120500000), y van aparte.
  const codigo = normalizarCodigo(unidad.codigo_interno ?? '') || null
  const porCodigo = codigo !== null && codigo !== CODIGO_SIN_AVANCE
  const codigoDe = (o: (typeof historia.ordenes)[number]) => codigoDeCosteoDeLaOt({ tipo_trabajo: o.tipo_trabajo ?? '', numero: o.numero }, codigo)
  const costos =
    verCosto && historia.ordenes.length > 0
      ? await costoDeOrdenes(
          [
            // El del código va por la unidad y no por una de sus OT: la única puede ser una garantía.
            ...(porCodigo ? [{ id: unidad.id, codigo_interno: codigo }] : []),
            ...historia.ordenes.map((o) => ({ id: o.id, codigo_interno: codigoDe(o) })),
          ],
          { conMargen: verMargen },
        )
      : null
  const delCodigo = porCodigo ? (costos?.get(unidad.id) ?? null) : null

  const hoy = hoyLima()
  const nombre = nombreDeUnidad(unidad)
  const cliente = unidad.cliente as unknown as { id: string; razon_social: string } | null
  const carroceria = unidad.tipo_carroceria as unknown as { nombre: string } | null
  const vehiculo = [unidad.marca, unidad.modelo, unidad.anio].filter(Boolean).join(' ')
  const capacidad = [
    unidad.capacidad_m3 ? `${numero(unidad.capacidad_m3, 1)} m³` : null,
    unidad.capacidad_toneladas ? `${numero(unidad.capacidad_toneladas, 1)} t` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  // Lo que costó la unidad en el taller, y cuánto de eso fueron garantías.
  let costoTotal = 0
  let costoGarantias = 0
  let sinCosto = 0
  for (const o of porCodigo ? [] : historia.ordenes) {
    const c = costos?.get(o.id)
    if (!c) {
      sinCosto += 1
      continue
    }
    costoTotal += c.pen
    if (o.tipo_trabajo === 'GARANTIA') costoGarantias += c.pen
  }
  const garantias = historia.ordenes.filter((o) => o.tipo_trabajo === 'GARANTIA').length

  // Las que cuestan en su propia OT, para que la cifra del código no se lea como todo lo que costó la unidad.
  const aparte = porCodigo ? historia.ordenes.filter((o) => codigoDe(o) !== codigo) : []
  const mantenimientos = aparte.filter((o) => o.tipo_trabajo !== 'GARANTIA').length
  const costosAparte = aparte.map((o) => costos?.get(o.id) ?? null)
  const costoAparte = costosAparte.reduce((s, c) => s + (c?.pen ?? 0), 0)
  const aparteSinCifra = costosAparte.filter((c) => c === null).length
  const aparteIncompleto = costosAparte.some((c) => c !== null && c.sinPrecio + c.sinCambio + c.sinCosto > 0)
  // En ámbar, solo lo gastado en garantías, como en la unidad sin código: el mantenimiento es un trabajo más.
  const garantiaConCosto = aparte.some((o) => o.tipo_trabajo === 'GARANTIA' && (costos?.get(o.id)?.pen ?? 0) > 0)
  const nombreDeLoAparte = garantias === 0 ? 'mantenimientos' : mantenimientos === 0 ? 'garantías' : 'garantías y mantenimientos'
  const cuantasAparte = [
    garantias > 0 && `${garantias} ${garantias === 1 ? 'garantía' : 'garantías'}`,
    mantenimientos > 0 && `${mantenimientos} ${mantenimientos === 1 ? 'mantenimiento' : 'mantenimientos'}`,
  ]
    .filter(Boolean)
    .join(' y ')
  const conColumnaDeCosto = verCosto && (!porCodigo || aparte.length > 0)

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Unidades', ruta: '/unidades' }, { titulo: nombre }]}
        titulo={nombre}
        descripcion={[vehiculo || null, carroceria?.nombre ?? null, unidad.activo ? null : 'Desactivada']
          .filter(Boolean)
          .join(' · ')}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta>
          <TarjetaCabecera titulo="El vehículo" />
          <TarjetaCuerpo>
            <Dato etiqueta="Cliente" valor={cliente?.razon_social ?? (unidad.cliente_id ? null : 'Del taller, sin cliente')} enlace={cliente ? `/clientes/${cliente.id}` : undefined} />
            <Dato etiqueta="Placa" valor={unidad.placa} />
            <Dato etiqueta="Código interno" valor={unidad.codigo_interno} />
            <Dato etiqueta="FMI" valor={unidad.numero_fmi} />
            <Dato etiqueta="N.º de chasis" valor={unidad.numero_chasis} />
            <Dato etiqueta="N.º de motor" valor={unidad.numero_motor} />
            <Dato etiqueta="Vehículo" valor={vehiculo} />
            <Dato etiqueta="Tipo" valor={tipoDeVehiculo(unidad.tipo_vehiculo)} />
            <Dato etiqueta="Carrocería" valor={carroceria?.nombre} />
            <Dato etiqueta="Capacidad" valor={capacidad} />
            <Dato etiqueta="Color" valor={unidad.color} />
          </TarjetaCuerpo>
        </Tarjeta>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          {verOrdenes && <Garantia historia={historia} hoy={hoy} />}

          {verCosto && historia.ordenes.length > 0 && porCodigo && (
            <section
              aria-label="Costo de la unidad"
              className={cn('grid grid-cols-2 gap-3', Number(verMargen) + Number(aparte.length > 0) === 1 && 'sm:grid-cols-3', verMargen && aparte.length > 0 && 'xl:grid-cols-4')}
            >
              <Cifra
                etiqueta="Costo hasta hoy"
                valor={delCodigo ? moneda(delCodigo.pen) : '—'}
                pie={
                  !delCodigo
                    ? 'No se pudo calcular el costo del código'
                    : delCodigo.cierre
                      ? `Lo cargado al código ${codigo}. Cerrado el ${fecha(delCodigo.cierre.en)} en ${moneda(delCodigo.cierre.costo)}`
                      : delCodigo.sinPrecio + delCodigo.sinCambio + delCodigo.sinCosto > 0
                        ? 'Incompleto: hay salidas sin precio, horas sin costo o dólares sin cambio'
                        : `Lo cargado al código ${codigo}${aparte.length > 0 ? `; sus ${nombreDeLoAparte} van aparte` : ''}`
                }
                tono={!delCodigo || delCodigo.sinPrecio + delCodigo.sinCambio + delCodigo.sinCosto > 0 ? 'aviso' : undefined}
              />
              {verMargen && (
                <Cifra
                  etiqueta={delCodigo?.cierre ? 'Margen al cierre' : 'Margen a hoy'}
                  valor={delCodigo?.margenPct != null ? porcentaje(delCodigo.margenPct, 1) : '—'}
                  pie={[
                    delCodigo?.margenPct != null
                      ? `${delCodigo.margenPen != null ? `${moneda(delCodigo.margenPen)} · ` : ''}sobre la cotización aprobada sin IGV`
                      : delCodigo?.cierre
                        ? 'Se cerró sin margen: no tenía cotización aprobada con precio'
                        : 'Sin cotización aprobada con precio, o sin costo todavía',
                    delCodigo?.margenDeHoy && `hoy sería ${porcentaje(delCodigo.margenDeHoy.pct, 1)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  tono={delCodigo?.margenPct != null && delCodigo.margenPct < 0 ? 'peligro' : undefined}
                />
              )}
              {aparte.length > 0 && (
                <Cifra
                  etiqueta="Costo aparte"
                  valor={aparteSinCifra === aparte.length ? '—' : moneda(costoAparte)}
                  pie={
                    aparteSinCifra > 0
                      ? `No se pudo calcular el costo de ${aparteSinCifra} de ${aparte.length}`
                      : [
                          `En sus ${nombreDeLoAparte}, cada OT con el suyo`,
                          delCodigo && `con lo del código, la unidad suma ${moneda(delCodigo.pen + costoAparte)}`,
                          aparteIncompleto && 'incompleto',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                  }
                  tono={garantiaConCosto || aparteIncompleto || aparteSinCifra > 0 ? 'aviso' : undefined}
                />
              )}
              <Cifra etiqueta="Órdenes" valor={String(historia.ordenes.length)} pie={cuantasAparte || 'Ninguna garantía'} />
            </section>
          )}
          {verCosto && historia.ordenes.length > 0 && !porCodigo && (
            <section aria-label="Costo en el taller" className={cn('grid grid-cols-2 gap-3', sinCosto > 0 && 'sm:grid-cols-3')}>
              <Cifra etiqueta="Costo en el taller" valor={moneda(costoTotal)} pie={`${historia.ordenes.length} ${historia.ordenes.length === 1 ? 'orden' : 'órdenes'}, en soles`} />
              <Cifra
                etiqueta="En garantías"
                valor={moneda(costoGarantias)}
                pie={garantias === 0 ? 'Ninguna garantía' : `${garantias} ${garantias === 1 ? 'garantía' : 'garantías'}`}
                tono={costoGarantias > 0 ? 'aviso' : undefined}
              />
              {sinCosto > 0 && (
                <Cifra etiqueta="Sin cifra" valor={String(sinCosto)} pie="Órdenes cuyo costo no se pudo calcular" tono="aviso" />
              )}
            </section>
          )}

          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera
              titulo="Historia en el taller"
              // Sin acceso a órdenes la tarjeta no trae lista: el porqué va a la
              // vista, o se lee como una unidad sin historia.
              ayuda={verOrdenes ? 'Cada trabajo que se le hizo, del más reciente al primero.' : undefined}
              descripcion={verOrdenes ? undefined : 'Las órdenes de trabajo las ve quien tiene acceso a órdenes.'}
            />
            {verOrdenes && (
              <Tabla>
                <TablaCabecera>
                  <tr>
                    <TH>OT</TH>
                    <TH>Trabajo</TH>
                    <TH className="hidden sm:table-cell lg:hidden xl:table-cell">Entrega</TH>
                    <TH className="text-right">Avance</TH>
                    {conColumnaDeCosto && <TH className="hidden text-right xl:table-cell">Costo</TH>}
                  </tr>
                </TablaCabecera>
                <tbody>
                  {historia.ordenes.length === 0 ? (
                    <SinDatos
                      colSpan={conColumnaDeCosto ? 5 : 4}
                      titulo="Todavía sin órdenes"
                      descripcion="Cuando se le abra una orden de trabajo, aparece aquí con su avance y su entrega."
                    />
                  ) : (
                    historia.ordenes.map((o) => {
                      const estado = estadoDeOrden(o.estado, o.abierta_en_taller)
                      const trabajo = definir(TIPO_TRABAJO, o.tipo_trabajo)
                      const costo = costos?.get(o.id) ?? null
                      const enElCodigo = porCodigo && codigoDe(o) === codigo
                      // El costo es columna desde 1280 px. La entrega, donde cabe: no en el teléfono ni entre 1024
                      // y 1279 px, con la ficha en dos columnas. Donde no son columna van bajo el trabajo.
                      // Cada monto va entero y la línea del margen se parte entre los dos: sin partirse, la tabla se salía a 1280.
                      const elCosto = costo ? (
                        <>
                          <span className={cn('whitespace-nowrap', costo.pen > 0 ? 'text-texto' : 'text-texto-tenue')}>{moneda(costo.pen)}</span>
                          {costo.margenPct !== null && (
                            <span className={cn('block text-xs', costo.margenPct < 0 ? 'text-peligro' : 'text-texto-suave')}>
                              <span className="whitespace-nowrap">
                                {costo.cierre ? 'Margen al cierre' : 'Margen a hoy'} {porcentaje(costo.margenPct, 1)}
                              </span>
                              {costo.margenPen !== null && (
                                <>
                                  {' '}
                                  <span className="whitespace-nowrap">· {moneda(costo.margenPen)}</span>
                                </>
                              )}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-texto-tenue" title="No se pudo calcular el costo de esta orden">
                          —
                        </span>
                      )
                      return (
                        <TR key={o.id}>
                          <TD className="whitespace-nowrap">
                            <Link href={`/ordenes/${o.id}`} className="font-medium text-acento hover:underline">
                              {o.numero}
                            </Link>
                            <span className="tabular block text-xs text-texto-tenue">Registro {fecha(o.fecha_registro)}</span>
                          </TD>
                          <TD className="max-w-64">
                            <span className="flex flex-wrap gap-1">
                              <Insignia tono={trabajo.tono}>{trabajo.etiqueta}</Insignia>
                              <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                            </span>
                            {o.descripcion && <span className="mt-1 line-clamp-2 text-xs text-texto-suave">{o.descripcion}</span>}
                            <DetalleEnTelefono className={cn('tabular text-xs text-texto-suave xl:hidden', conColumnaDeCosto ? 'sm:block' : 'lg:block')}>
                              <p className="sm:hidden lg:block">
                                {o.acta ? (
                                  <>
                                    Entregada el {fecha(o.acta.fecha_entrega)} <span className="whitespace-nowrap">· Acta {o.acta.numero}</span>
                                  </>
                                ) : o.fecha_entrega_comprometida ? (
                                  `Entrega prometida ${fecha(o.fecha_entrega_comprometida)}`
                                ) : (
                                  'Sin fecha de entrega'
                                )}
                              </p>
                              {conColumnaDeCosto && <div>{enElCodigo ? 'Costo en el código' : <>Costo {elCosto}</>}</div>}
                            </DetalleEnTelefono>
                          </TD>
                          <TD className="tabular hidden whitespace-nowrap sm:table-cell lg:hidden xl:table-cell">
                            {o.acta ? (
                              <>
                                {fecha(o.acta.fecha_entrega)}
                                <span className="block text-xs text-texto-tenue">Acta {o.acta.numero}</span>
                              </>
                            ) : o.fecha_entrega_comprometida ? (
                              <span className="text-texto-suave">Prometida {fecha(o.fecha_entrega_comprometida)}</span>
                            ) : (
                              <span className="text-texto-tenue">—</span>
                            )}
                          </TD>
                          <TD className="tabular text-right whitespace-nowrap">{porcentaje(o.avance_porcentaje ?? 0, 0)}</TD>
                          {conColumnaDeCosto && (
                            <TD className="tabular hidden text-right xl:table-cell">
                              {enElCodigo ? <span className="text-xs whitespace-nowrap text-texto-suave">En el código</span> : elCosto}
                            </TD>
                          )}
                        </TR>
                      )
                    })
                  )}
                </tbody>
              </Tabla>
            )}
          </Tarjeta>

          {historia.gemelas.length > 0 && (
            <Tarjeta>
              <TarjetaCabecera
                titulo="Otras fichas del mismo vehículo"
                ayuda="Tienen el mismo chasis, placa, código interno o FMI: el vehículo cambió de dueño o se registró dos veces."
              />
              <TarjetaCuerpo className="p-0">
                <ul className="divide-y divide-[var(--borde)]">
                  {historia.gemelas.map((g) => {
                    const dueno = g.cliente as unknown as { razon_social: string } | null
                    return (
                      <li key={g.id}>
                        <Link href={`/unidades/${g.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-superficie-2">
                          <span className="text-sm font-medium text-acento">{nombreDeUnidad(g)}</span>
                          <span className="text-xs text-texto-suave">
                            {dueno?.razon_social ?? (g.cliente_id ? 'Cliente reservado' : 'Del taller, sin cliente')}
                          </span>
                          {!g.activo && <Insignia tono="neutro">Desactivada</Insignia>}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </TarjetaCuerpo>
            </Tarjeta>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * La garantía vigente de la unidad: la del acta que vence más tarde. Sin acta,
 * la garantía todavía no empieza; con acta de cero meses, se entregó sin ella.
 */
function Garantia({ historia, hoy }: { historia: HistoriaDeUnidad; hoy: string }) {
  const actas = historia.ordenes.filter((o) => o.acta)
  const conVencimiento = actas
    .filter((o) => o.acta?.garantia_vence)
    .sort((a, b) => (b.acta!.garantia_vence! > a.acta!.garantia_vence! ? 1 : -1))
  const ultima = conVencimiento[0] ?? null

  let tono: Tono = 'neutro'
  let titulo = 'Sin acta de entrega'
  let detalle = 'La garantía empieza el día que se entrega la unidad con su acta.'
  if (ultima?.acta?.garantia_vence) {
    const restan = diasEntre(hoy, ultima.acta.garantia_vence)
    if (restan >= 0) {
      tono = 'exito'
      titulo = `En garantía hasta el ${fecha(ultima.acta.garantia_vence)}`
      detalle = `Quedan ${dias(restan)}. ${ultima.acta.garantia_meses} meses desde la entrega del ${fecha(ultima.acta.fecha_entrega)} (OT ${ultima.numero}).`
    } else {
      tono = 'aviso'
      titulo = `Garantía vencida el ${fecha(ultima.acta.garantia_vence)}`
      detalle = `Venció hace ${dias(-restan)}: un trabajo nuevo ya no es garantía de la OT ${ultima.numero}.`
    }
  } else if (actas.length > 0) {
    titulo = 'Entregada sin garantía'
    detalle = 'El acta de entrega se registró con cero meses de garantía.'
  }

  return (
    <section aria-label="Garantía" className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-base)] border border-borde bg-superficie p-4">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-texto">Garantía</h2>
        <p className="mt-1 text-sm text-texto-suave">{detalle}</p>
      </div>
      <Insignia tono={tono}>{titulo}</Insignia>
    </section>
  )
}

function Cifra({ etiqueta, valor, pie, tono }: { etiqueta: string; valor: string; pie: string; tono?: 'aviso' | 'peligro' }) {
  return (
    <div className="rounded-[var(--radius-base)] border border-borde bg-superficie p-4">
      <p className="text-xs text-texto-suave">{etiqueta}</p>
      <p className={cn('tabular mt-1 text-lg font-semibold', tono === 'aviso' ? 'text-aviso' : tono === 'peligro' ? 'text-peligro' : 'text-texto')}>{valor}</p>
      <p className="text-xs text-texto-tenue">{tramos(pie)}</p>
    </div>
  )
}

function Dato({ etiqueta, valor, enlace }: { etiqueta: string; valor?: string | number | null; enlace?: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-borde py-2 text-sm last:border-0">
      <span className="text-texto-suave">{etiqueta}</span>
      {enlace && valor ? (
        <Link href={enlace} className="text-right font-medium text-acento hover:underline">
          {valor}
        </Link>
      ) : (
        <span className="text-right font-medium text-texto">{valor || '—'}</span>
      )}
    </div>
  )
}
