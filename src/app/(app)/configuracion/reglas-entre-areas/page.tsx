import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { reglasALaVista, type CambioDeRegla, type ReglaALaVista } from '@/lib/datos/reglas-entre-areas'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import {
  esModoDeRegla,
  GRUPOS_DE_REGLA,
  MODOS_DE_REGLA,
  modoConSusDias,
  seCambiaDesdeLaPantalla,
  ORDEN_DE_LOS_MODOS,
  resumenDeModos,
} from '@/lib/dominio/reglas-entre-areas'
import { fechaHora } from '@/lib/format'
import { PERMISO_ENTRE_AREAS } from '@/lib/navegacion'
import { exigirPermiso } from '@/lib/sesion'

import { CambiarRegla } from './cambiar-regla'

export const metadata = { title: 'Reglas entre áreas' }

const RUTA = '/configuracion/reglas-entre-areas'

/**
 * Las reglas entre áreas a la vista (plan de áreas conectadas pero
 * independientes, entrega 7): cada una con su modo de hoy, sus días de espera,
 * lo que se aprobó en el plan y su historial de cambios.
 *
 * La consulta Gerencia (`entre_areas.ver`, el mismo permiso que pide la
 * política del historial) y la cambia solo quien administra el sistema, con un
 * motivo que queda en el historial (decisión 6). A los demás puestos no les
 * sirve: cada uno ve en su pantalla lo que la regla le dice.
 */
export default async function PaginaReglasEntreAreas({ searchParams }: PageProps<'/configuracion/reglas-entre-areas'>) {
  const perfil = await exigirPermiso(PERMISO_ENTRE_AREAS)
  const params = await searchParams
  const cambia = perfil.rol.codigo === 'ADMIN'

  const reglas = await reglasALaVista()
  const modo = typeof params.modo === 'string' && esModoDeRegla(params.modo) ? params.modo : null
  const termino = typeof params.q === 'string' ? params.q : ''
  const palabras = palabrasDeBusqueda(termino)

  const cuenta = (m: string) => reglas.filter((r) => r.modo === m).length
  const resumen = resumenDeModos(reglas.map((r) => r.modo))
  // Las que alguien dejó en otro modo que el aprobado. La que todavía no gobierna
  // su candado (la 24) espera su propia entrega: lo dice su fila, sin alarma.
  const distintas = reglas.filter((r) => r.gobernada && distintaDeLoAprobado(r))
  const ultimo = reglas
    .flatMap((r) => r.cambios.map((c) => ({ ...c, regla: r })))
    .sort((a, b) => b.cuando.localeCompare(a.cuando))[0]

  const vistas = reglas.filter(
    (r) => (!modo || r.modo === modo) && coincide(palabras, [String(r.numero), r.nombre, r.espera, r.debe, r.que_dice, r.que_pasara]),
  )

  return (
    <>
      <EncabezadoPagina
        titulo="Reglas entre áreas"
        migas={cambia ? [{ titulo: 'Configuración', ruta: '/configuracion' }, { titulo: 'Reglas entre áreas' }] : [{ titulo: 'Entre áreas', ruta: '/entre-areas' }, { titulo: 'Reglas entre áreas' }]}
        descripcion={
          reglas.length === 0 ? undefined : (
            <>
              {reglas.length} reglas: {resumen}.
              {ultimo && (
                <>
                  {' '}
                  Último cambio: {fechaHora(ultimo.cuando)}, en la{' '}
                  {/* Sin la búsqueda: con un filtro puesto, la fila podría no estar. */}
                  <a href={`${RUTA}#regla-${ultimo.regla.numero}`} className="text-acento underline underline-offset-2">
                    regla {ultimo.regla.numero}
                  </a>
                  .
                </>
              )}
            </>
          )
        }
        ayuda={
          'Cada regla dice quién espera a quién y qué hace el sistema mientras tanto. Frena: no deja seguir hasta que el área dé su paso. Espera: frena unos días hábiles y después deja seguir con un motivo. Avisa: deja seguir con un motivo corto y el paso le queda pendiente al área. Se quita: ya no frena. ' +
          'Solo la firma, la plata y la evidencia siguen frenando. Cada cambio queda en el historial de la regla, con su motivo, quién y cuándo. ' +
          (cambia
            ? 'Las cambias tú, como administrador del sistema; Gerencia las consulta.'
            : 'Las cambia solo el administrador del sistema; Gerencia las consulta.')
        }
      />

      <div className="space-y-5">
        {distintas.length > 0 && (
          <div className="rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-4 py-3 text-sm text-texto" data-distintas>
            <p>
              {distintas.length === 1
                ? 'Una regla está distinta de lo aprobado en el plan:'
                : `${distintas.length} reglas están distintas de lo aprobado en el plan:`}
            </p>
            <ul className="mt-1">
              {distintas.map((r) => (
                <li key={r.codigo}>
                  {/* Sin la búsqueda: con un filtro puesto, la fila podría no estar. */}
                  <a
                    href={`${RUTA}#regla-${r.numero}`}
                    className="inline-flex min-h-11 items-center font-medium text-acento underline underline-offset-2"
                  >
                    Regla {r.numero}: {r.nombre}
                  </a>
                  <span className="text-texto-suave">
                    {' '}
                    · hoy {modoConSusDias(r.modo, r.dias_de_espera)}, aprobado {modoConSusDias(r.modo_aprobado, r.dias_aprobados)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {reglas.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end lg:max-w-4xl">
            <BuscadorSimple ruta={RUTA} etiqueta="Buscar una regla" marcador="Número, área o lo que dice" />
            <PastillaFiltro
              ruta={RUTA}
              clave="modo"
              params={params}
              activo={modo}
              etiqueta="Modo de hoy"
              opciones={[
                { valor: null, etiqueta: `Todas (${reglas.length})` },
                ...ORDEN_DE_LOS_MODOS.filter((m) => cuenta(m) > 0).map((m) => ({
                  valor: m,
                  etiqueta: `${MODOS_DE_REGLA[m].etiqueta} (${cuenta(m)})`,
                })),
              ]}
            />
          </div>
        )}

        {vistas.length === 0 ? (
          <Tarjeta>
            <TarjetaCuerpo>
              {reglas.length === 0 ? (
                <SinDatos enTabla={false} titulo="Todavía no hay reglas" descripcion="Las siembra la entrega 1 del plan de áreas conectadas pero independientes." />
              ) : (
                <SinDatos
                  enTabla={false}
                  titulo="Ninguna regla con eso"
                  descripcion={modo ? 'Prueba con «Todas» o con otras palabras.' : 'Prueba con otras palabras, o busca por el número de la regla.'}
                />
              )}
            </TarjetaCuerpo>
          </Tarjeta>
        ) : (
          GRUPOS_DE_REGLA.map((g) => {
            const delGrupo = vistas.filter((r) => r.grupo === g.valor)
            if (delGrupo.length === 0) return null
            return (
              <Tarjeta key={g.valor} id={`grupo-${g.valor.toLowerCase()}`} data-grupo-de-reglas={g.valor}>
                <TarjetaCabecera
                  titulo={g.etiqueta}
                  descripcion={`${delGrupo.length === 1 ? '1 regla' : `${delGrupo.length} reglas`}, de la ${delGrupo[0].numero} a la ${delGrupo.at(-1)!.numero}.`}
                />
                <TarjetaCuerpo className="p-0">
                  <ul className="divide-y divide-borde">
                    {delGrupo.map((r) => (
                      <FilaDeRegla key={r.codigo} regla={r} cambia={cambia} />
                    ))}
                  </ul>
                </TarjetaCuerpo>
              </Tarjeta>
            )
          })
        )}
      </div>
    </>
  )
}

function distintaDeLoAprobado(r: ReglaALaVista) {
  return r.modo !== r.modo_aprobado || r.dias_de_espera !== r.dias_aprobados
}

/** Una regla: quién espera a quién, su modo de hoy, lo aprobado y su historial. */
function FilaDeRegla({ regla: r, cambia }: { regla: ReglaALaVista; cambia: boolean }) {
  const hoy = MODOS_DE_REGLA[r.modo]
  const seCambia = cambia && r.gobernada && seCambiaDesdeLaPantalla(r.modo, r.modo_aprobado)
  const distinta = r.gobernada && distintaDeLoAprobado(r)
  return (
    <li id={`regla-${r.numero}`} className="scroll-mt-20 grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-4 sm:grid-cols-[2rem_minmax(0,1fr)] md:grid-cols-[2rem_minmax(0,1fr)_auto]" data-regla={r.codigo}>
      {/* En el teléfono el número va delante del título: su columna le quitaba ancho al texto. */}
      <span className="tabular hidden pt-0.5 text-sm font-semibold text-texto-suave sm:block" aria-hidden>
        {r.numero}
      </span>

      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-sm font-semibold text-texto">
            <span className="tabular text-texto-suave sm:sr-only">
              <span className="sr-only">Regla </span>
              {r.numero}
              <span aria-hidden> · </span>
            </span>
            {r.nombre}
          </h3>
          <Insignia tono={hoy.tono} data-modo={r.modo}>
            {modoConSusDias(r.modo, r.dias_de_espera)}
          </Insignia>
          {distinta && <Insignia tono="aviso">Distinto de lo aprobado</Insignia>}
        </div>

        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
          {/* La que se quitó ya no frena: lo que diría no lo lee nadie. */}
          {r.modo !== 'SE_QUITA' && (
            <>
              <dt className="text-xs font-medium text-texto-suave sm:pt-0.5">Cuando frena, dice</dt>
              <dd className="text-pretty text-texto-suave">{r.que_dice}</dd>
            </>
          )}

          <dt className="text-xs font-medium text-texto-suave sm:pt-0.5">Aprobado en el plan</dt>
          <dd className="text-pretty text-texto">
            <span className="font-medium">{modoConSusDias(r.modo_aprobado, r.dias_aprobados)}</span>
            {r.entrega ? ` (entrega ${r.entrega})` : ''}. {r.que_pasara}
          </dd>
        </dl>

        {/* La que se aprobó para dejar de frenar y todavía frena (la 24) lo dice a
            todos: sin eso Gerencia vería un desacuerdo sin motivo. «No se cambia
            desde aquí», solo a quien la cambiaría. */}
        {!r.gobernada && r.modo_aprobado !== 'FRENA' && (
          <p className="text-xs text-texto-suave">
            Sigue en «{MODOS_DE_REGLA[r.modo].etiqueta}» hasta que su propia entrega la prepare para «
            {MODOS_DE_REGLA[r.modo_aprobado].etiqueta}».{cambia ? ' Hasta entonces no se cambia desde aquí.' : ''}
          </p>
        )}
        {cambia && !r.gobernada && r.modo_aprobado === 'FRENA' && (
          <p className="text-xs text-texto-suave">Se queda frenando: no se cambia desde aquí.</p>
        )}

        {r.cambios.length > 0 && (
          <Pliegue titulo={`Historial (${r.cambios.length === 1 ? '1 cambio' : `${r.cambios.length} cambios`})`} data-historial={r.codigo}>
            <ol className="space-y-3 border-l border-borde pl-3">
              {r.cambios.map((c) => (
                <CambioDelHistorial key={c.id} cambio={c} />
              ))}
            </ol>
          </Pliegue>
        )}
      </div>

      {seCambia && (
        <div className="sm:col-start-2 md:col-start-3 md:row-start-1">
          <CambiarRegla
            codigo={r.codigo}
            numero={r.numero}
            nombre={r.nombre}
            debe={r.debe}
            modo={r.modo}
            dias={r.dias_de_espera}
            modoAprobado={r.modo_aprobado}
            diasAprobados={r.dias_aprobados}
          />
        </div>
      )}
    </li>
  )
}

function CambioDelHistorial({ cambio: c }: { cambio: CambioDeRegla }) {
  return (
    <li className="space-y-1">
      <p className="text-sm text-texto">
        De <span className="font-medium">{modoConSusDias(c.modo_antes, c.dias_antes)}</span> a{' '}
        <span className="font-medium">{modoConSusDias(c.modo_despues, c.dias_despues)}</span>
      </p>
      <p className="text-xs text-texto-suave">
        {fechaHora(c.cuando)} · {c.puesto ?? 'Entrega del sistema'}
      </p>
      <p className="text-sm text-pretty text-texto-suave">{c.motivo}</p>
    </li>
  )
}
