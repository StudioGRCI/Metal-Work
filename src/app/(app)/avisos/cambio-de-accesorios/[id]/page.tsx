import Link from 'next/link'
import { notFound } from 'next/navigation'

import { MarcarEnterado } from '@/components/documentos/marcar-enterado'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cambiosDeAccesorios, dondeSeVeLaFicha } from '@/lib/datos/cambios-de-accesorios'
import { seccionesDeOrden } from '@/lib/dominio/acceso-orden'
import { comoVa, queCambia } from '@/lib/dominio/cambio-de-accesorios'
import { fechaHora } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'

import { marcarEnteradoDeLosAccesorios } from '../acciones'

export const metadata = { title: 'Cambio de accesorios' }

const ENLACE = 'font-medium text-acento underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un cambio de accesorios de la OT con el taller ya empezado, adonde lleva su
 * aviso (migración 20261229100000). Lo abre cada puesto que trabaja la unidad,
 * también los que no ven la OT (Almacén, Requerimientos, Trámites): qué se
 * agregó, quitó o cambió, su «Enterado» y quién se alineó.
 */
export default async function PaginaCambioDeAccesorios({ params }: PageProps<'/avisos/cambio-de-accesorios/[id]'>) {
  const perfil = await exigirSesion()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const [cambio] = await cambiosDeAccesorios({ cambio: id })
  if (!cambio) notFound()

  const faltan = cambio.frentes.filter((f) => !f.enterado_en)
  const alineados = cambio.frentes.length - faltan.length
  const vale = !cambio.ot_anulada
  // Adónde se mira la lista nueva, con las mismas pestañas que abre la OT
  // (`seccionesDeOrden`): su ficha de taller; para Administración, en la OT de
  // una cotización, la del código interno; si no, la OT.
  const fichaDeTaller = cambio.ve_la_ot ? await adondeLleva() : null
  async function adondeLleva() {
    const ot = await dondeSeVeLaFicha(cambio.orden_id)
    const texto = `Ver la ficha de taller de la OT ${cambio.orden_numero}`
    const secciones = seccionesDeOrden(perfil, ot)
    if (secciones.includes('ficha')) return { href: `/ordenes/${cambio.orden_id}?vista=ficha`, texto }
    if (perfil.rol.codigo === 'ADMINISTRACION' && ot.avance_del_codigo && puede(perfil, 'ordenes.editar')) {
      return { href: `/codigos-internos/detalle?codigo=${encodeURIComponent(ot.avance_del_codigo)}&vista=ficha`, texto }
    }
    return { href: `/ordenes/${cambio.orden_id}`, texto: `Ver la OT ${cambio.orden_numero}` }
  }

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Avisos', ruta: '/avisos' }, { titulo: 'Cambio de accesorios' }]}
        titulo={`Cambiaron los accesorios de la OT ${cambio.orden_numero}`}
        descripcion={
          <>
            {cambio.codigo_interno && (
              <>
                Código <span className="font-mono text-texto">{cambio.codigo_interno}</span> ·{' '}
              </>
            )}
            {fechaHora(cambio.creado_en)} · {cambio.hecho_por_puesto ?? 'Administración'}
            {cambio.hecho_por ? ` (${cambio.hecho_por})` : ''} · versión {cambio.version} de la ficha
          </>
        }
        ayuda="Cuando Administración cambia los accesorios de una OT con el taller ya empezado, cada área que trabaja la unidad recibe este aviso y marca «Enterado», para que todas trabajen con la lista nueva. La ficha pasa a otra versión, con su PDF nuevo en los archivos de la OT."
      />
      <div className="space-y-5">
        <Tarjeta>
          <TarjetaCabecera
            titulo="Lo que cambió"
            descripcion={!vale ? 'Ya no vale' : faltan.length === 0 ? 'Todas las áreas se alinearon' : `${alineados} de ${cambio.frentes.length} ${cambio.frentes.length === 1 ? 'área se alineó' : 'áreas se alinearon'}`}
          />
          <TarjetaCuerpo className="space-y-4">
            <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde text-sm" data-lo-que-cambio>
              {cambio.agregados.map((a, i) => (
                <li key={`a${i}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2" data-agregado>
                  <Insignia tono="exito">Se agrega</Insignia>
                  <span className="font-medium uppercase">{a.descripcion}</span>
                  <span className="text-texto-suave tabular">{comoVa(a)}</span>
                </li>
              ))}
              {cambio.quitados.map((a, i) => (
                <li key={`q${i}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2" data-quitado>
                  <Insignia tono="peligro">Se quita</Insignia>
                  <span className="font-medium uppercase line-through decoration-texto-suave">{a.descripcion}</span>
                  <span className="text-texto-suave tabular">{comoVa(a)}</span>
                  {a.teniaVistoBueno && <span className="text-texto-suave">· tenía el visto bueno del taller: si ya está montado, se retira</span>}
                </li>
              ))}
              {cambio.cambiados.map((c, i) => (
                <li key={`c${i}`} className="space-y-1 px-3 py-2" data-cambiado>
                  <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <Insignia tono="aviso">Cambia</Insignia>
                    <span className="font-medium uppercase">{c.despues.descripcion}</span>
                    <span className="text-texto-suave tabular">{mayuscula(queCambia(c))}</span>
                  </p>
                  {c.teniaVistoBueno && (
                    <p className="text-texto-suave text-pretty" data-perdio-el-visto-bueno>
                      Tenía el visto bueno del taller: lo perdió, y hay que volver a dárselo en la ficha de taller.
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-pretty">
              <span className="text-texto-suave">Motivo: </span>
              {cambio.motivo}
            </p>
            {!vale && (
              <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto text-pretty" data-cambio-ya-no-vale>
                La OT {cambio.orden_numero} se anuló: este cambio ya no pide «Enterado».
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {cambio.mi_frente && vale && (
                <MarcarEnterado cambioId={cambio.id} puesto={cambio.mi_frente} yaEnterado={!cambio.me_toca} accion={marcarEnteradoDeLosAccesorios} />
              )}
              {fichaDeTaller && (
                <Link href={fichaDeTaller.href} className={ENLACE} data-ver-la-ficha>
                  {fichaDeTaller.texto}
                </Link>
              )}
            </div>
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta>
          <TarjetaCabecera
            titulo="Quién se alineó"
            descripcion={!vale ? 'Este cambio ya no pide «Enterado»' : faltan.length > 0 ? `${faltan.length === 1 ? 'Falta 1 área' : `Faltan ${faltan.length} áreas`}` : undefined}
          />
          <TarjetaCuerpo>
            <ul className="divide-y divide-borde" data-frentes>
              {cambio.frentes.map((f) => (
                <li key={f.frente} className="flex flex-wrap items-center justify-between gap-2 py-2" data-frente={f.frente}>
                  <span className="font-medium">{f.nombre}</span>
                  {f.enterado_en ? (
                    <span className="text-sm text-texto-suave">
                      <Insignia tono="exito">Enterado</Insignia> {f.enterado_por ?? ''} · {fechaHora(f.enterado_en)}
                    </span>
                  ) : vale ? (
                    <Insignia tono="aviso">Falta</Insignia>
                  ) : (
                    <Insignia tono="neutro">No marcó</Insignia>
                  )}
                </li>
              ))}
            </ul>
          </TarjetaCuerpo>
        </Tarjeta>

        {/* Dice lo mismo que «Lo que cambió»: plegado, para quien quiera ver el texto exacto. */}
        <Pliegue titulo="Ver el aviso tal como llegó a cada área" enCaja data-el-aviso="">
          <p className="text-sm text-pretty" data-aviso-del-cambio>{cambio.aviso}</p>
        </Pliegue>
      </div>
    </>
  )
}

function mayuscula(texto: string) {
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`
}
