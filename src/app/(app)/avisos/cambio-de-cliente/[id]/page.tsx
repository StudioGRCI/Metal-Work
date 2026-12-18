import Link from 'next/link'
import { notFound } from 'next/navigation'

import { MarcarEnterado } from '@/components/documentos/marcar-enterado'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cambiosDeCliente } from '@/lib/datos/cambios-de-cliente'
import { fecha, fechaHora } from '@/lib/format'
import { exigirSesion } from '@/lib/sesion'

export const metadata = { title: 'Cambio de cliente' }

const ENLACE = 'font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un cambio de cliente de la OT, adonde lleva su aviso (migración
 * 20261226200000). Lo abre cada puesto que trabaja la unidad, también los que
 * no ven la OT (Almacén, Requerimientos, Trámites): el aviso entero, su
 * «Enterado» y, para Administración, quién se alineó y quién falta.
 */
export default async function PaginaCambioDeCliente({ params }: PageProps<'/avisos/cambio-de-cliente/[id]'>) {
  await exigirSesion()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const [cambio] = await cambiosDeCliente({ cambio: id })
  if (!cambio) notFound()

  const faltan = cambio.frentes.filter((f) => !f.enterado_en)
  const pareja = cambio.pareja
  const alineados = cambio.frentes.length - faltan.length

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Avisos', ruta: '/avisos' }, { titulo: 'Cambio de cliente' }]}
        titulo={pareja
          ? `Las OT ${cambio.orden_numero} y ${pareja.orden_numero} intercambiaron sus unidades`
          : cambio.tipo === 'INTERCAMBIO'
            ? `La OT ${cambio.orden_numero} intercambió su unidad con otra OT`
            : `La OT ${cambio.orden_numero} cambió de cliente`}
        descripcion={`${fechaHora(cambio.creado_en)} · ${cambio.hecho_por_puesto ?? 'Administración'}${cambio.hecho_por ? ` (${cambio.hecho_por})` : ''}`}
        ayuda="Cuando la unidad de una OT pasa a otro cliente, cada área que la trabaja recibe este aviso y marca «Enterado», para que todas se alineen con el cliente nuevo. En un intercambio entre dos OT, un solo «Enterado» vale para las dos."
      />
      <div className="space-y-5">
        <Tarjeta>
          <TarjetaCabecera titulo="El aviso"
            descripcion={!cambio.vigente ? 'Ya no vale' : faltan.length === 0 ? 'Todas las áreas se alinearon' : `${alineados} de ${cambio.frentes.length} áreas se alinearon`} />
          <TarjetaCuerpo className="space-y-4">
            <p className="text-pretty" data-aviso-del-cambio>{cambio.aviso}</p>
            {/* El aviso viejo ya no pide «Enterado»: se alinea con el que vale.
                Sin esto, «Te toca» llevaba aquí y el área se daba por enterada
                de un cliente que ya no era el de la unidad. */}
            {!cambio.vigente && (
              <div className="space-y-1 rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-cambio-ya-no-vale>
                <p className="text-pretty">
                  {cambio.ot_anulada
                    ? `La OT ${cambio.orden_numero} se anuló: este cambio ya no pide «Enterado».`
                    : 'La unidad volvió a cambiar de cliente después de este aviso: lo que vale es el cambio más reciente.'}
                </p>
                {!cambio.ot_anulada && cambio.vigente_id && (
                  <Link href={`/avisos/cambio-de-cliente/${cambio.vigente_id}`} className={ENLACE}>
                    Ver el cambio vigente
                  </Link>
                )}
                {/* La otra OT del intercambio puede seguir con este cambio: ahí se marca. */}
                {pareja?.vigente && (
                  <Link href={`/avisos/cambio-de-cliente/${pareja.id}`} className={`${ENLACE} block`} data-ir-a-la-pareja>
                    La OT {pareja.orden_numero} sigue con este intercambio: marca «Enterado» ahí
                  </Link>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {cambio.mi_frente && cambio.vigente && <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} yaEnterado={!cambio.me_toca} />}
              {cambio.ve_la_ot && (
                <Link href={`/ordenes/${cambio.orden_id}`} className={ENLACE}>
                  Ver la OT {cambio.orden_numero}
                </Link>
              )}
              {pareja?.ve_la_ot && (
                <Link href={`/ordenes/${pareja.orden_id}`} className={ENLACE}>
                  Ver la OT {pareja.orden_numero}
                </Link>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Quién se alineó"
            descripcion={!cambio.vigente ? 'Este cambio ya no pide «Enterado»' : faltan.length > 0 ? `Falta: ${faltan.length}` : undefined} />
          <TarjetaCuerpo>
            <ul className="divide-y divide-borde" data-frentes>
              {cambio.frentes.map((f) => (
                <li key={f.frente} className="flex flex-wrap items-center justify-between gap-2 py-2" data-frente={f.frente}>
                  <span className="font-medium">{f.nombre}</span>
                  {f.enterado_en ? (
                    <span className="text-sm text-texto-suave">
                      <Insignia tono="exito">Enterado</Insignia> {f.enterado_por ?? ''} · {fechaHora(f.enterado_en)}
                    </span>
                  ) : (
                    cambio.vigente ? <Insignia tono="aviso">Falta</Insignia> : <Insignia tono="neutro">No marcó</Insignia>
                  )}
                </li>
              ))}
            </ul>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo={pareja ? `El cambio de la OT ${cambio.orden_numero}` : 'El cambio'}
            acciones={pareja ? (
              <Link href={`/avisos/cambio-de-cliente/${pareja.id}`} className={ENLACE} data-cambio-de-la-pareja>
                Ver el de la OT {pareja.orden_numero}
              </Link>
            ) : undefined} />
          <TarjetaCuerpo>
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              {/* «Pasó a» y no «ahora»: si la unidad volvió a cambiar, este ya no es el cliente de hoy. */}
              <ConRotulo rotulo="Cliente antes">{cambio.cliente_antes}</ConRotulo>
              <ConRotulo rotulo="Pasó a">{cambio.cliente_despues}</ConRotulo>
              <ConRotulo rotulo="Cotización antes">{cambio.cotizacion_antes ?? 'Sin cotización'}</ConRotulo>
              <ConRotulo rotulo="Pasó a la cotización">{cambio.cotizacion_despues ?? '—'}</ConRotulo>
              <ConRotulo rotulo="Entrega antes">{cambio.fecha_entrega_antes ? fecha(cambio.fecha_entrega_antes) : 'Sin fecha'}</ConRotulo>
              <ConRotulo rotulo="Entrega con el cambio">{cambio.fecha_entrega_despues ? fecha(cambio.fecha_entrega_despues) : 'Sin fecha'}</ConRotulo>
              <ConRotulo rotulo="Código interno">{cambio.codigo_interno ?? 'Sin código'}</ConRotulo>
              <ConRotulo rotulo="Motivo">{cambio.motivo}</ConRotulo>
            </dl>
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}
