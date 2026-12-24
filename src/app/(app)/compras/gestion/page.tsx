import { FileText, MapPin, Scale } from 'lucide-react'
import Link from 'next/link'

import { FotosDelRecojo, NoSeLogroRecoger } from '@/components/compras/evidencia-del-recojo'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cargarRecojos, type CompraParaRecojo } from '@/lib/datos/logistica'
import { plazosDeCompras } from '@/lib/datos/plazos-compras'
import { RECOJO_COMPRA, VALIDACION_INGRESO, sigueObservada } from '@/lib/dominio/logistica'
import { cantidad, fecha, fechaHora } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { MoverEnLista, ProgramarRecojo, QuitarDeLaLista } from './controles'

export const metadata = { title: 'Gestión de compras' }

type Quien = { programa: boolean }

/**
 * Las compras que recoge el conductor, en tres tiempos: las aprobadas que
 * Logística todavía no programa, la lista del conductor en su orden y las que
 * ya salió a recoger. Logística pone el peso y el lugar; Contabilidad, con ese
 * peso, carga la guía de remisión desde Adquisiciones; el conductor ve las dos
 * cosas en «Recojos» (migración 20261015140000).
 *
 * Desde la migración 20261020171000 la gestión es de Logística
 * (`compras.programar_recojo`) y del conductor (`compras.recojo`, que la ve sin
 * programar nada): ni Contabilidad ni quien solo emite compras la abren.
 * Gerencia la consulta sin programar (`compras.ver_gestion`, migración
 * 20261126310000).
 */
export default async function PaginaGestionCompras() {
  const perfil = await exigirPermiso(['compras.programar_recojo', 'compras.recojo', 'compras.ver_gestion'])
  const conduce = puede(perfil, 'compras.recojo')
  const quien: Quien = { programa: puede(perfil, 'compras.programar_recojo') }
  const compras = await cargarRecojos()
  const porProgramar = compras.filter((c) => c.recojo === 'POR_RECOGER' && !c.en_lista)
  const enLista = compras.filter((c) => c.recojo === 'POR_RECOGER' && c.en_lista).sort((a, b) => (a.lugar ?? 0) - (b.lugar ?? 0))
  const enCamino = compras.filter((c) => c.recojo === 'EN_RECOJO' || c.recojo === 'RECOGIDO')
  // La observada deja de estarlo cuando llegó lo que faltaba, como en Órdenes de compra.
  const conNota = compras.filter((c) => c.recojo === 'DEJADO' && c.validacion === 'OBSERVADO')
  const plazos = await plazosDeCompras(conNota.map((c) => c.id)).catch((e: unknown) => {
    console.error(e)
    return null
  })
  const observadas = new Set(conNota.filter((c) => sigueObservada(c, Boolean(plazos?.get(c.id)?.completa_en))).map((c) => c.id))
  const dejadas = compras.filter((c) => c.recojo === 'DEJADO').sort((a, b) => Number(observadas.has(b.id)) - Number(observadas.has(a.id)))
  const sinGuia = [...enLista, ...enCamino].filter((c) => !c.guia).length

  return (
    <>
      <EncabezadoPagina
        titulo="Gestión de compras"
        migas={[{ titulo: 'Logística' }, { titulo: 'Gestión de compras' }]}
        ayuda={
          quien.programa
            ? 'Decide qué órdenes de compra recoge el conductor y en qué orden, con el peso de cada una. Con ese peso Contabilidad emite la guía de remisión y la carga en Adquisiciones, y el conductor la ve en su lista antes de salir.'
            : conduce
              ? 'Las órdenes de compra que recoges, en el orden que fijó Logística y con su peso. Para salir y marcar cada paso, usa tu lista de Recojos.'
              : 'Las órdenes de compra que Logística programa para el conductor, en su orden y con su peso, las que ya salió a recoger y las que dejó en el almacén. Con ese peso Contabilidad emite la guía de remisión.'
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="La compra del aviso ya no está en esta lista: ya llegó al almacén, se anuló o no va con el conductor." />

      {/* El resumen y cada sección, a 20 px: bloques de la pantalla (escala de
          separaciones, entrega 4 del plan de orden y diseño). Eran 16 y 32. */}
      <div className="space-y-5">
        <p className="text-sm text-texto-suave">
          <span className="tabular font-semibold text-texto">{enLista.length}</span> en la lista del conductor ·{' '}
          <span className="tabular font-semibold text-texto">{enCamino.length}</span> en camino ·{' '}
          <span className={sinGuia > 0 ? 'tabular font-semibold text-aviso' : 'tabular font-semibold text-texto'}>{sinGuia}</span> sin guía de
          remisión · <span className="tabular font-semibold text-texto">{porProgramar.length}</span> por programar
          {observadas.size > 0 && (
            <>
              {' · '}
              {puede(perfil, ['compras.crear', 'compras.ver']) ? (
                <Link href="/compras/ordenes?ver=observadas" className="font-medium text-peligro underline underline-offset-2" data-observadas>
                  <span className="tabular font-semibold">{observadas.size}</span> {observadas.size === 1 ? 'observada' : 'observadas'} por Almacén en 7 días
                </Link>
              ) : (
                <span className="font-medium text-peligro" data-observadas>
                  <span className="tabular font-semibold">{observadas.size}</span> {observadas.size === 1 ? 'observada' : 'observadas'} por Almacén en 7 días
                </span>
              )}
            </>
          )}
        </p>

        <section className="space-y-3" aria-labelledby="titulo-por-programar">
          <h2 id="titulo-por-programar" className="text-base font-semibold text-texto">
            Por programar <span className="tabular text-texto-suave">({porProgramar.length})</span>
          </h2>
          {porProgramar.length === 0 ? (
            <Tarjeta>
              <SinDatos
                enTabla={false}
                titulo="Nada por programar"
                descripcion={
                  quien.programa || conduce
                    ? 'Cuando Gerencia apruebe una orden de compra que va con el conductor, aparece aquí para ponerle su peso y su lugar en la lista.'
                    : 'Cuando apruebes una orden de compra que va con el conductor, aparece aquí hasta que Logística le ponga su peso y su lugar en la lista.'
                }
              />
            </Tarjeta>
          ) : (
            porProgramar.map((c) => <TarjetaGestion key={c.id} compra={c} quien={quien} cuantas={enLista.length + 1} />)
          )}
        </section>

        <section className="space-y-3" aria-labelledby="titulo-lista">
          <h2 id="titulo-lista" className="text-base font-semibold text-texto">
            Lista del conductor <span className="tabular text-texto-suave">({enLista.length})</span>
          </h2>
          <p className="text-sm text-texto-suave">En este orden las recoge. Sale a recoger solo las que están aquí.</p>
          {enLista.length === 0 ? (
            <Tarjeta>
              <SinDatos
                enTabla={false}
                titulo="El conductor no tiene nada programado"
                descripcion={
                  quien.programa
                    ? 'Ponle su peso a una orden de «Por programar» y elige su lugar: le llega el aviso al conductor y a Contabilidad.'
                    : 'Cuando Logística programe una orden con su peso, aparece aquí en su lugar.'
                }
              />
            </Tarjeta>
          ) : (
            enLista.map((c) => <TarjetaGestion key={c.id} compra={c} quien={quien} cuantas={enLista.length} />)
          )}
        </section>

        {enCamino.length > 0 && (
          <section className="space-y-3" aria-labelledby="titulo-en-camino">
            <h2 id="titulo-en-camino" className="text-base font-semibold text-texto">
              En camino <span className="tabular text-texto-suave">({enCamino.length})</span>
            </h2>
            {enCamino.map((c) => (
              <TarjetaGestion key={c.id} compra={c} quien={quien} cuantas={0} />
            ))}
          </section>
        )}

        {dejadas.length > 0 && (
          // Ya no esperan nada del conductor: plegadas, para que lo que falta recoger quede a la vista.
          <SeccionDesplegable
            id="dejadas"
            titulo={`Dejadas en almacén esta semana (${dejadas.length})`}
            descripcion={
              observadas.size > 0
                ? `${observadas.size === 1 ? '1 observada' : `${observadas.size} observadas`} por Almacén, con lo que anotó.`
                : undefined
            }
          >
            <div className="space-y-3">
              {dejadas.map((c) => (
                <TarjetaGestion key={c.id} compra={c} quien={quien} cuantas={0} observada={observadas.has(c.id)} />
              ))}
            </div>
          </SeccionDesplegable>
        )}
      </div>
    </>
  )
}

function TarjetaGestion({ compra: c, quien, cuantas, observada = false }: { compra: CompraParaRecojo; quien: Quien; cuantas: number; observada?: boolean }) {
  const estado = observada ? VALIDACION_INGRESO.OBSERVADO : RECOJO_COMPRA[c.recojo]
  const pendiente = c.recojo === 'POR_RECOGER'
  // La devolvió el conductor y Logística no la volvió a programar desde entonces
  // (si la programó y después la sacó ella de la lista, no es «devuelta»).
  const devuelta =
    pendiente && !c.en_lista && c.no_logrado !== null && (!c.programado_en || new Date(c.no_logrado.registrado_en).getTime() >= new Date(c.programado_en).getTime())
  // La OC de antes de la serie no tiene número: «OC sin número», y su referencia abajo.
  const titulo = `${c.lugar ? `${c.lugar}.º · ` : ''}${c.numero ?? 'OC sin número'} · ${c.proveedor}`
  return (
    <Tarjeta data-fila-de={c.id}>
      <TarjetaCabecera
        titulo={titulo}
        descripcion={[
          c.numero ? null : `Ref. del proveedor: ${c.referencia}`,
          c.proveedor_documento ? `RUC ${c.proveedor_documento}` : null,
          c.codigo_interno ? `Para ${c.codigo_interno}` : c.codigos.length ? `Para ${c.codigos.join(', ')}` : null,
          c.requerimientos.length ? c.requerimientos.join(', ') : c.ordenes.length ? 'Solicitud de antes de los RQ' : null,
          c.pedido_en ? `Aprobada ${fecha(c.pedido_en)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        acciones={
          <>
            {/* Entre las que esperan programarse, la que devolvió el conductor se distingue sin leer el recuadro. */}
            {devuelta ? (
              <Insignia tono="aviso">Devuelta por el conductor</Insignia>
            ) : (
              estado && <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            )}
            {c.recojo !== 'DEJADO' &&
              (c.guia ? <Insignia tono="exito">Con guía</Insignia> : c.peso_kg !== null ? <Insignia tono="aviso">Sin guía</Insignia> : null)}
          </>
        }
      />
      <TarjetaCuerpo className="space-y-4">
        {/* El conductor la devolvió: el porqué, para volver a programarla. */}
        {pendiente && <NoSeLogroRecoger compra={c} />}
        {observada && c.observaciones.length > 0 && (
          <p className="text-sm text-peligro" data-observado-por-almacen>
            <span className="font-medium">Almacén anotó:</span> {c.observaciones.join(' · ')}
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <ul className="space-y-1.5 text-sm text-texto">
            <li className="flex items-start gap-2">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-texto-suave" />
              <span>
                <span className="text-texto-suave">Recoge en </span>
                {c.proveedor_direccion ?? <span className="text-aviso">el proveedor no tiene dirección en el padrón</span>}
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Scale aria-hidden className="size-4 shrink-0 text-texto-suave" />
              {c.peso_kg !== null ? (
                <span>
                  <span className="text-texto-suave">Peso </span>
                  <span className="tabular font-semibold">{cantidad(c.peso_kg)} kg</span>
                  {!c.en_lista && pendiente && <span className="text-texto-suave"> (fuera de la lista)</span>}
                </span>
              ) : (
                <span className="text-texto-suave">Sin peso todavía: lo pone Logística al programarla.</span>
              )}
            </li>
            <li className="flex items-start gap-2">
              <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-texto-suave" />
              {c.guia ? (
                <span>
                  <Link className="font-medium text-acento hover:underline" href={`/compras/guia/${c.guia.id}`} target="_blank" prefetch={false}>
                    Guía de remisión {c.guia.numero}
                  </Link>
                  <span className="text-texto-suave"> · emitida {fecha(c.guia.fecha)}, cargada {fechaHora(c.guia.cargada_en)}</span>
                </span>
              ) : (
                <span className="text-texto-suave">
                  {c.peso_kg === null ? 'Sin guía de remisión: se emite cuando Logística ponga el peso.' : 'Sin guía de remisión todavía.'}
                </span>
              )}
              {c.guias_anuladas > 0 && (
                <span className="text-xs text-texto-tenue">
                  ({c.guias_anuladas} {c.guias_anuladas === 1 ? 'anulada' : 'anuladas'})
                </span>
              )}
            </li>
          </ul>

          <ul className="divide-y divide-borde rounded-md border border-borde text-sm">
            {c.lineas.length === 0 ? (
              <li className="px-3 py-2 text-texto-suave">Sin líneas.</li>
            ) : (
              c.lineas.map((l, i) => (
                <li key={`${l.material_codigo}-${i}`} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span className="min-w-0 truncate text-texto">{l.material ?? 'Material sin nombre'}</span>
                  <span className="tabular shrink-0 font-medium text-texto">
                    {cantidad(l.cantidad)} {l.unidad}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>

        <FotosDelRecojo compra={c} />

        {quien.programa && pendiente && (
          <div className="space-y-3 border-t border-borde pt-3">
            <ProgramarRecojo id={c.id} peso={c.peso_kg} lugar={c.en_lista ? c.lugar : null} cuantas={cuantas} pesoFijo={c.guia !== null} />
            {c.en_lista && c.lugar !== null && c.peso_kg !== null && (
              <div className="flex flex-wrap items-center gap-2">
                <MoverEnLista id={c.id} peso={c.peso_kg} lugar={c.lugar} cuantas={cuantas} nombre={c.nombre} />
                <QuitarDeLaLista id={c.id} nombre={c.nombre} />
              </div>
            )}
          </div>
        )}

        {(c.en_recojo_en || c.recogido_en || c.dejado_en) && (
          <p className="text-xs text-texto-suave">
            {[
              c.en_recojo_en && `salió a recogerla ${fechaHora(c.en_recojo_en)}`,
              c.recogido_en && `recogida ${fechaHora(c.recogido_en)}`,
              c.dejado_en && `dejada en almacén ${fechaHora(c.dejado_en)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
