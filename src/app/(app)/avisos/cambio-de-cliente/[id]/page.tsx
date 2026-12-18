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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un cambio de cliente de la OT, adonde lleva su aviso (migración
 * 20261226100000). Lo abre cada puesto que trabaja la unidad, también los que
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
  const alineados = cambio.frentes.length - faltan.length

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Avisos', ruta: '/avisos' }, { titulo: 'Cambio de cliente' }]}
        titulo={`La OT ${cambio.orden_numero} cambió de cliente`}
        descripcion={`${fechaHora(cambio.creado_en)} · ${cambio.hecho_por_puesto ?? 'Administración'}${cambio.hecho_por ? ` (${cambio.hecho_por})` : ''}`}
        ayuda="Cuando la unidad de una OT pasa a otro cliente, cada área que la trabaja recibe este aviso y marca «Enterado», para que todas se alineen con el cliente nuevo."
      />
      <div className="space-y-5">
        <Tarjeta>
          <TarjetaCabecera titulo="El aviso" descripcion={faltan.length === 0 ? 'Todas las áreas se alinearon' : `${alineados} de ${cambio.frentes.length} áreas se alinearon`} />
          <TarjetaCuerpo className="space-y-4">
            <p className="text-pretty" data-aviso-del-cambio>{cambio.aviso}</p>
            <div className="flex flex-wrap items-center gap-2">
              {cambio.me_toca && cambio.mi_frente && <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} />}
              {!cambio.me_toca && cambio.mi_frente && (
                <Insignia tono="exito" data-ya-enterado>{cambio.mi_frente} ya está enterado</Insignia>
              )}
              {cambio.ve_la_ot && (
                <Link href={`/ordenes/${cambio.orden_id}`} className="font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
                  Ver la OT {cambio.orden_numero}
                </Link>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Quién se alineó" descripcion={faltan.length > 0 ? `Falta: ${faltan.length}` : undefined} />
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
                    <Insignia tono="aviso">Falta</Insignia>
                  )}
                </li>
              ))}
            </ul>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera titulo="Antes y ahora" />
          <TarjetaCuerpo>
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <ConRotulo rotulo="Cliente antes">{cambio.cliente_antes}</ConRotulo>
              <ConRotulo rotulo="Cliente ahora">{cambio.cliente_despues}</ConRotulo>
              <ConRotulo rotulo="Venta antes">{cambio.cotizacion_antes ?? 'Sin cotización'}</ConRotulo>
              <ConRotulo rotulo="Venta ahora">{cambio.cotizacion_despues ?? '—'}</ConRotulo>
              <ConRotulo rotulo="Entrega antes">{cambio.fecha_entrega_antes ? fecha(cambio.fecha_entrega_antes) : 'Sin fecha'}</ConRotulo>
              <ConRotulo rotulo="Entrega ahora">{cambio.fecha_entrega_despues ? fecha(cambio.fecha_entrega_despues) : 'Sin fecha'}</ConRotulo>
              <ConRotulo rotulo="Código interno">{cambio.codigo_interno ?? 'Sin código'}</ConRotulo>
              <ConRotulo rotulo="Motivo">{cambio.motivo}</ConRotulo>
            </dl>
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}
