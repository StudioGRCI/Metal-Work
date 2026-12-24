import Link from 'next/link'
import { notFound } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  cargarFichaDeVehiculo,
  cargarVehiculo,
  codigosParaEnlazar,
  estadosDeSalida,
  idDeLaOtDeLaSalida,
  puntosDeFicha,
  revisionesDeSalida,
  type EstadoDeSalida,
  type FichaDeVehiculo,
  type FotoVehiculo,
  type RevisionDeSalida,
} from '@/lib/datos/vehiculos'
import { esCodigoDeOt } from '@/lib/dominio/codigos-internos'
import { definirRevisionSalida } from '@/lib/dominio/ficha-vehiculo'
import { conQueVuelveDelArenado, MOTIVO_VEHICULO } from '@/lib/dominio/requerimientos'
import { enlaceDelCodigoPara } from '@/lib/dominio/enlace-del-codigo'
import { comoVaLaOtDelVehiculo } from '@/lib/dominio/salida-del-vehiculo'
import { placaConGuion } from '@/lib/dominio/unidades'
import { fechaHora, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AccionesDeFila } from '@/components/ui/tabla'
import { ControlesVehiculo } from '../controles'
import { AvisoDelEnlace, EnlazarConSuOt } from '../enlazar'
import { AdjuntarEscaneo, DescargarFicha, FichaDelVehiculo, PedirRevision } from './ficha'

export const metadata = { title: 'Vehículo en la planta' }

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Un ingreso a la planta: la ficha única de ingreso y salida, la revisión de
 * Tesorería para que salga y las fotos de cómo entró y cómo salió. La ficha y
 * la revisión vivían en la OT; desde el 2026-10-15 van aquí, con el código
 * interno del vehículo (migración 20261016110000).
 */
export default async function PaginaVehiculo({ params }: PageProps<'/vehiculos/[id]'>) {
  const perfil = await exigirPermiso(['vehiculos.registrar', 'vehiculos.ver'])
  const { id } = await params
  if (!GUID.test(id)) notFound()
  const r = await cargarVehiculo(id)
  if (!r) notFound()

  const placa = r.placa ? placaConGuion(r.placa) : null
  const nombre = placa ?? (r.chasis ? `Chasis ${r.chasis}` : (r.codigo_interno ?? 'Vehículo'))
  const motivo = MOTIVO_VEHICULO[r.motivo]
  const anulado = r.anulado_en !== null
  const registra = puede(perfil, 'vehiculos.registrar')
  const alEntrar = r.fotos.filter((f) => f.momento === 'INGRESO')
  const alSalir = r.fotos.filter((f) => f.momento === 'SALIDA')
  const enPlanta = !r.salida_en && !anulado
  // Entró a fabricación sin su OT (regla 14): la enlaza Administración, que carga las OT.
  const esperaSuOt = r.ot_por_enlazar && enPlanta
  const enlaza = esperaSuOt && puede(perfil, 'ordenes.crear')
  const [{ ficha, escaneo }, puntos, revisiones, estados, paraEnlazar] = await Promise.all([
    cargarFichaDeVehiculo(r.id),
    puntosDeFicha(),
    revisionesDeSalida(r.id),
    estadosDeSalida(enPlanta ? [r.id] : []),
    // Sin los códigos la ficha sigue: lo dice junto al dato de la OT.
    enlaza
      ? codigosParaEnlazar().catch((e: unknown) => {
          console.error('Vehículo: no se pudieron leer los códigos para enlazar.', e)
          return null
        })
      : Promise.resolve(null),
  ])
  const estado = estados.get(r.id)
  // Por qué va en ese avance se ve en las etapas del código, si su puesto lo abre.
  const enlaceDelCodigo = enlaceDelCodigoPara(perfil, r.codigo_interno, 'etapas')
  const verOt = puede(perfil, 'ordenes.ver')
  const otDeLaSalida = verOt && estado?.garantia_ot ? await idDeLaOtDeLaSalida(estado.garantia_ot) : null

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="tabular">{nombre}</span>}
        descripcion={`${r.unidad} · ${r.empresa}`}
        migas={[{ titulo: 'Vehículos', ruta: '/vehiculos' }, { titulo: nombre }]}
        acciones={
          ((registra && enPlanta) || (enlaza && paraEnlazar)) && (
            <AccionesDeFila>
              {enlaza && paraEnlazar && (
                <EnlazarConSuOt id={r.id} nombre={nombre} placa={placa} chasis={r.chasis} codigos={paraEnlazar} />
              )}
              {registra && enPlanta && (
              <ControlesVehiculo
                id={r.id}
                nombre={nombre}
                cuentaId={perfil.id}
                bloqueoSalida={estado?.falta_para_salir ?? null}
                // Al arenado sale solo el de una unidad del padrón: la base lo exige (20261020168000).
                alArenado={Boolean(estado?.exige) && r.unidad_id !== null}
                vuelveDelArenado={conQueVuelveDelArenado(r.motivo, r.codigo_interno)}
              />
              )}
            </AccionesDeFila>
          )
        }
      />

      <div className="space-y-5">
        {/* Con el permiso y no con «espera su OT»: al enlazar, la ficha se pone al día y el aviso se iba con el texto. */}
        {puede(perfil, 'ordenes.crear') && <AvisoDelEnlace />}
        <Tarjeta>
          <TarjetaCuerpo className="flex flex-wrap items-start gap-x-8 gap-y-3 text-sm">
            <Dato titulo="Motivo">{motivo ? <Insignia tono={motivo.tono}>{motivo.etiqueta}</Insignia> : r.motivo}</Dato>
            <Dato titulo="Situación">
              {anulado ? (
                <Insignia tono="peligro">Anulado</Insignia>
              ) : r.salida_en ? (
                <Insignia tono="neutro">{r.sale_al_arenado ? 'Salió al arenado' : 'Salió'}</Insignia>
              ) : (
                <span className="flex flex-wrap gap-2">
                  <Insignia>En planta</Insignia>
                  {esperaSuOt && (
                    <Insignia tono="aviso" data-ot-por-enlazar>
                      OT por enlazar
                    </Insignia>
                  )}
                </span>
              )}
            </Dato>
            {r.placa && r.chasis && <Dato titulo="Chasis">{r.chasis}</Dato>}
            {/* El de una OT no es un código interno: lo dice el dato de su OT, debajo. */}
            {r.codigo_interno && (r.placa || r.chasis) && !esCodigoDeOt(r.codigo_interno) && (
              <Dato titulo="Código interno">
                {enlaceDelCodigo ? (
                  <Link href={enlaceDelCodigo} className="text-acento underline-offset-2 hover:underline">
                    {r.codigo_interno}
                  </Link>
                ) : (
                  r.codigo_interno
                )}
              </Dato>
            )}
            {/* La salida que da su OT y no el avance: la garantía y el mantenimiento, que Administración da por
                terminados, la OT anulada y la de un código sin etapas que Administración dio por terminada. */}
            {estado?.exige && estado.garantia_ot ? (
              <Dato titulo={comoVaLaOtDelVehiculo(r.motivo, estado.garantia_estado).titulo}>
                <span data-garantia-salida={estado.garantia_estado ?? ''}>
                  <OtDelIngreso codigo={estado.garantia_ot} orden={otDeLaSalida} /> ·{' '}
                  {comoVaLaOtDelVehiculo(r.motivo, estado.garantia_estado).situacion}
                </span>
              </Dato>
            ) : (
              // Ya salió o se anuló: la OT con que entró sigue a la vista, para saber a qué trabajo fue.
              r.codigo_interno &&
              esCodigoDeOt(r.codigo_interno) && (
                <Dato titulo={r.motivo === 'MANTENIMIENTO' ? 'OT de mantenimiento' : r.motivo === 'GARANTIA' ? 'OT de garantía' : 'OT'}>
                  <OtDelIngreso codigo={r.codigo_interno.replace(/^OT[^0-9]*/i, '')} orden={verOt ? r.orden_id : null} />
                </Dato>
              )
            )}
            {estado?.exige && !estado.garantia_ot && !r.ot_por_enlazar && (
              <Dato titulo="Avance del código">
                <span data-avance-salida={estado.avance ?? 0}>{porcentaje(estado.avance ?? 0)}</span>
              </Dato>
            )}
            {/* A quien enlaza le basta su línea, abajo: la de la base habla de Administración en tercera persona. */}
            {estado?.exige && estado.falta_para_salir && !(enlaza && !registra) && (
              <p id={`veh-bloqueo-${r.id}`} className="basis-full text-sm text-texto-suave" data-bloqueo-salida>
                {estado.falta_para_salir}
              </p>
            )}
            {/* Lo que le toca a Administración; lo de todos lo dice la base, arriba. */}
            {enlaza && (
              <p className="basis-full text-sm text-texto" data-espera-su-ot>
                {paraEnlazar
                  ? 'Entró a fabricación sin código interno ni OT. Con su OT cargada, enlázalo con «Enlazar con su OT»: sale como los demás, con su avance y Tesorería.'
                  : 'No se pudieron leer los códigos para enlazarlo. Vuelve a cargar la pantalla en un rato.'}
              </p>
            )}
            {r.motivo_anulacion && (
              <p className="basis-full text-sm text-peligro">Anulado: {r.motivo_anulacion}. Sus fotos quedan como evidencia.</p>
            )}
          </TarjetaCuerpo>
        </Tarjeta>

        <Tarjeta id="ficha">
          <TarjetaCabecera
            titulo="Ficha de ingreso y salida"
            ayuda="El formato de inspección vehicular de Metal Work (SIG-FCLIV-001). Se llena al entrar, se completa al salir y se adjunta firmado."
            acciones={
              <span className="flex flex-wrap gap-2">
                {/* Salió sin ficha: no se ofrece bajar una en blanco. */}
                {(ficha || !r.salida_en) && <DescargarFicha registro={r.id} />}
                {escaneo && (
                  <a href={escaneo} target="_blank" rel="noreferrer" data-visor-nombre={`Ficha firmada de ${nombre}`} className="inline-flex min-h-11 items-center text-sm text-acento hover:underline sm:min-h-0">
                    Ver escaneo firmado
                  </a>
                )}
              </span>
            }
          />
          <TarjetaCuerpo className="space-y-4">
            {!ficha && r.salida_en ? (
              <p className="text-sm text-texto-suave">El vehículo salió de la planta sin que se llenara su ficha.</p>
            ) : !ficha && !registra ? (
              <p className="text-sm text-texto-suave">Requerimientos todavía no llenó la ficha de este ingreso.</p>
            ) : (
              <FichaDelVehiculo
                registro={r.id}
                ficha={ficha}
                puntos={puntos}
                editable={registra && !anulado && !r.salida_en}
                salio={Boolean(r.salida_en)}
              />
            )}
            {registra && !anulado && ficha?.salida_cerrada_en && !ficha.escaneo_ruta && <AdjuntarEscaneo registro={r.id} />}
          </TarjetaCuerpo>
        </Tarjeta>

        <RevisionDeTesoreria
          registro={r.id}
          ficha={ficha}
          revisiones={revisiones}
          puedePedir={registra && enPlanta}
          salio={Boolean(r.salida_en)}
          alArenado={r.sale_al_arenado}
          estado={estado}
          motivo={r.motivo}
          porEnlazar={esperaSuOt}
        />

        <Momento
          titulo="Al entrar"
          cuando={r.ingreso_en}
          puesto={r.ingreso_puesto}
          observacion={r.observacion_ingreso}
          fotos={alEntrar}
          sinFotos="Entró antes de que el ingreso llevara fotos."
        />
        {r.salida_en ? (
          <Momento
            titulo="Al salir"
            cuando={r.salida_en}
            puesto={r.salida_puesto}
            observacion={r.observacion_salida}
            fotos={alSalir}
            sinFotos="Salió antes de que la salida llevara fotos."
          />
        ) : (
          !anulado && (
            <Tarjeta>
              <TarjetaCabecera titulo="Al salir" />
              <TarjetaCuerpo>
                <p className="text-sm text-texto-suave">Sigue en la planta. Al marcar su salida se le toman las fotos de cómo sale.</p>
              </TarjetaCuerpo>
            </Tarjeta>
          )
        )}
      </div>
    </>
  )
}

/** El código de la OT del ingreso, con su enlace si la cuenta puede ver las órdenes. */
function OtDelIngreso({ codigo, orden }: { codigo: string; orden: string | null }) {
  return orden ? (
    <Link href={`/ordenes/${orden}`} className="text-acento underline-offset-2 hover:underline">
      {codigo}
    </Link>
  ) : (
    <>{codigo}</>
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

function Momento({
  titulo,
  cuando,
  puesto,
  observacion,
  fotos,
  sinFotos,
}: {
  titulo: string
  cuando: string
  /** El puesto de quien lo registró, nunca su nombre. */
  puesto: string | null
  observacion: string | null
  fotos: FotoVehiculo[]
  sinFotos: string
}) {
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo={`${titulo}${fotos.length > 0 ? ` · ${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}` : ''}`}
        descripcion={`${fechaHora(cuando)}${puesto ? ` · lo registró ${puesto}` : ''}`}
      />
      <TarjetaCuerpo className="space-y-3">
        {observacion && <p className="text-sm text-texto">{observacion}</p>}
        {fotos.length === 0 ? (
          <p className="text-sm text-texto-suave">{sinFotos}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" data-visor-grupo="">
            {fotos.map((f) => (
              <li key={f.id}>
                {f.enlace ? (
                  <a href={f.enlace} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-borde">
                    {/* eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage, no pasa por el optimizador */}
                    <img src={f.enlace} alt={`Foto ${f.orden} ${titulo.toLowerCase()}`} className="aspect-square w-full object-cover" loading="lazy" />
                  </a>
                ) : (
                  <p className="flex aspect-square items-center justify-center rounded-lg border border-borde p-2 text-center text-xs text-texto-suave">
                    La foto {f.orden} no se pudo abrir ahora
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * El pedido a Tesorería para que el vehículo salga: se pide con la ficha de
 * salida cerrada y su escaneo firmado, y Tesorería lo da por revisado o lo
 * observa. Si lo observa, se vuelve a pedir; cada pedido queda en el historial.
 */
function RevisionDeTesoreria({
  registro,
  ficha,
  revisiones,
  puedePedir,
  salio,
  alArenado,
  estado,
  motivo,
  porEnlazar,
}: {
  registro: string
  ficha: FichaDeVehiculo | null
  revisiones: RevisionDeSalida[]
  puedePedir: boolean
  salio: boolean
  alArenado: boolean
  estado: EstadoDeSalida | undefined
  motivo: string
  /** Entró sin su OT (regla 14): todavía no tiene código del que medir el avance. */
  porEnlazar: boolean
}) {
  const ultima = revisiones[0]
  const esperando = ultima?.estado === 'PENDIENTE'
  const revisada = ultima?.estado === 'ATENDIDA'
  const lista = Boolean(ficha?.salida_cerrada_en && ficha.escaneo_ruta)
  // Con el visto y algo más pendiente (otra OT de la unidad por terminar), «puede salir» no es cierto.
  const etiqueta = ultima && (revisada && !salio && estado?.falta_para_salir ? 'Revisada por Tesorería' : definirRevisionSalida(ultima.estado).etiqueta)
  return (
    <Tarjeta id="revision-salida">
      <TarjetaCabecera
        titulo="Revisión de Tesorería para la salida"
        ayuda="Antes de entregar el vehículo, Tesorería revisa lo que le pidas (por ejemplo, si el cliente pagó). Se pide con la ficha de salida cerrada y su escaneo firmado."
        acciones={ultima && <Insignia tono={definirRevisionSalida(ultima.estado).tono}>{etiqueta}</Insignia>}
      />
      <TarjetaCuerpo className="space-y-4">
        {puedePedir && esperando && (
          <p className="text-sm text-texto">Pedido enviado: Tesorería tiene el aviso. Su respuesta te llega como aviso y queda aquí abajo.</p>
        )}
        {puedePedir && revisada && !estado?.falta_para_salir && (
          <p className="text-sm text-texto">Tesorería la dio por revisada: ya puedes marcar la salida del vehículo.</p>
        )}
        {puedePedir && !esperando && !revisada && (estado?.falta_para_pedir ? (
          // El porqué ya está arriba, junto al avance: aquí no se repite.
          <p className="text-sm text-texto-suave">
            {estado.garantia_ot
              ? motivo === 'MANTENIMIENTO'
                ? 'Se pide cuando Administración dé por terminado el mantenimiento.'
                : 'Se pide cuando Administración dé por terminada la garantía.'
              : porEnlazar
                ? 'Se pide cuando tenga su OT y su código esté terminado.'
                : 'Se pide cuando el código esté terminado.'}
          </p>
        ) : lista ? (
          <PedirRevision registro={registro} solicitud={crypto.randomUUID()} />
        ) : (
          <p className="text-sm text-texto-suave">
            Para pedirla, cierra la salida de la ficha y adjunta su escaneo firmado (arriba, en la ficha).
          </p>
        ))}
        {!puedePedir && !salio && revisiones.length === 0 && (
          <p className="text-sm text-texto-suave">Requerimientos todavía no pidió la revisión.</p>
        )}
        {revisiones.length > 0 ? (
          <ol className="space-y-2">
            {revisiones.map((v) => {
              const estado = definirRevisionSalida(v.estado)
              return (
                <li key={v.id} className="rounded-[var(--radius-base)] border border-borde p-3 text-sm" data-estado={v.estado}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-texto-suave">
                      {fechaHora(v.creado_en)}
                      {v.solicitante && ` · ${v.solicitante}`}
                    </span>
                    <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-texto">{v.concepto}</p>
                  {v.respuesta && (
                    <p className="mt-2 rounded-[var(--radius-base)] bg-superficie-2 p-2 text-texto">
                      Tesorería{v.atendio ? ` (${v.atendio})` : ''}
                      {v.atendido_en ? `, ${fechaHora(v.atendido_en)}` : ''}: {v.respuesta}
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        ) : (
          salio && (
            <p className="text-sm text-texto-suave">
              {alArenado ? 'Salió al arenado: esa salida no pide revisión a Tesorería.' : 'Salió sin pedido de revisión a Tesorería.'}
            </p>
          )
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
