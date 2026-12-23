import { ArrowDown } from 'lucide-react'
import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EnlaceAlAncla } from '@/components/estructura/enlace-al-ancla'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { tramos } from '@/components/ui/indicador'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { miParteEntreAreas, tableroEntreAreas, type TableroEntreAreas } from '@/lib/datos/entre-areas'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { enlaceCodigo } from '@/lib/dominio/codigos-internos'
import {
  agruparPorArea,
  deQuien,
  DIAS_HABILES_DETENIDO,
  enumerar,
  estaDetenida,
  filasDelArea,
  loQueDetiene,
  loQueSeOyeDelResponsable,
  type AreaEntreAreas,
  type FilaEntreAreas,
} from '@/lib/dominio/entre-areas'
import { haceDias } from '@/lib/dominio/recorrido'
import { fecha } from '@/lib/format'
import { estaEnElMenu, PERMISO_ENTRE_AREAS, PERMISOS_POR_DECIDIR, rutasDelMenu } from '@/lib/navegacion'
import { exigirSesion, puede, type PerfilSesion } from '@/lib/sesion'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Entre áreas' }

const RUTA = '/entre-areas'

/** Con todas las áreas a la vista, cuántas filas muestra cada una: las que más esperan. El resto, eligiendo el área. */
const FILAS_POR_AREA = 5

/**
 * En el teléfono, menos: ahí cada fila es una ficha de cuatro o cinco renglones,
 * y con cinco por área el tablero pasaba de nueve mil píxeles de alto.
 */
const FILAS_POR_AREA_EN_TELEFONO = 3

/** «2 días hábiles o más»: el nombre del filtro y de lo que cuenta como detenido. */
const DETENIDO = `${DIAS_HABILES_DETENIDO} días hábiles o más`

/** En la ficha del teléfono, lo que se espera: lo primero que se lee bajo el documento. */
const LO_QUE_SE_ESPERA_EN_TELEFONO = 'mt-1 text-sm wrap-anywhere text-texto md:hidden'

/** El porqué va después de lo que se espera: en el teléfono se separa de él; en el monitor sigue al documento. */
const TRAS_LO_QUE_SE_ESPERA = 'mt-1 md:mt-0'

/**
 * La sección de una tarjeta a la que se baja por su ancla: deja libre la barra
 * de arriba y, mientras es la elegida, su tarjeta lleva el borde de acento,
 * para que se vea a cuál se llegó.
 */
const SECCION_CON_ANCLA = 'scroll-mt-20 [&:target>div]:border-acento'

/**
 * «Desde cuándo» como columna: a 1280 px con 256 apretaba el documento; hasta
 * 1440 lleva lo justo. El corte va en rem (90rem son 1440 px): escrito en px,
 * Tailwind lo ordena antes que `xl:` y el ancho de `xl:` le ganaba.
 */
const COLUMNA_DESDE_CUANDO = 'hidden xl:table-cell xl:w-48 min-[90rem]:w-64'

type Params = Record<string, string | string[] | undefined>

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * Lo que resume una tarjeta: «3 pendientes · el más antiguo, hace 9 días · 2 con
 * 2 días hábiles o más». Con un solo documento no hay «el más antiguo» ni cuenta
 * de detenidos que dar: su fila ya lo dice.
 */
function resumir(cantidad: number, masAntiguo: number | null, detenidos = 0): string {
  const uno = cantidad === 1
  return [
    plural(cantidad, 'pendiente', 'pendientes'),
    masAntiguo === null ? null : uno ? haceDias(masAntiguo) : `el más antiguo, ${haceDias(masAntiguo)}`,
    !uno && detenidos > 0 ? `${detenidos} con ${DETENIDO}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

const texto = (valor: string | string[] | undefined) => (typeof valor === 'string' ? valor : '')

/**
 * Las pantallas del menú de quien mira. «Abrir» se ofrece solo si el documento
 * cae en una de ellas: el mismo documento se atiende en otra pantalla según el
 * puesto, y un enlace a la de otro terminaría en «Sin permiso».
 */
const menuDeQuienMira = (perfil: PerfilSesion) => rutasDelMenu(perfil.permisos, perfil.rol.codigo === 'ADMIN', perfil.rol.codigo)

/** La misma pantalla con otro filtro, conservando lo demás: la búsqueda, lo detenido y el área. */
function conFiltro(params: Params, cambios: { ver?: string | null; area?: string | null }) {
  const query = new URLSearchParams()
  const q = texto(params.q)
  const ver = 'ver' in cambios ? cambios.ver : texto(params.ver)
  const area = 'area' in cambios ? cambios.area : texto(params.area)
  if (q) query.set('q', q)
  if (ver) query.set('ver', ver)
  if (area) query.set('area', area)
  const cadena = query.toString()
  return cadena ? `${RUTA}?${cadena}` : RUTA
}

/**
 * «Entre áreas» (plan de áreas conectadas pero independientes, entrega 1).
 * Gerencia ve cada documento que hoy espera a un área, con lo que se espera de
 * ella y hace cuántos días. Los demás puestos ven solo su parte del registro de
 * pendientes: el paso que deben y lo que ellos siguieron sin esperar. Aquí no
 * se resuelve nada: cada fila abre su pantalla, donde vive su regla.
 */
export default async function PaginaEntreAreas({ searchParams }: PageProps<'/entre-areas'>) {
  const perfil = await exigirSesion()
  if (!puede(perfil, PERMISO_ENTRE_AREAS)) return <TuParte perfil={perfil} />

  const [params, tablero] = await Promise.all([searchParams, tableroEntreAreas(perfil)])

  // Solo signos («%») no es una búsqueda, como en las demás listas.
  const palabras = palabrasDeBusqueda(texto(params.q))
  const buscando = palabras.length > 0
  const soloDetenidos = params.ver === 'detenidos'

  const todas = tablero.areas.flatMap((a) => a.filas)
  const buscadas = buscando
    ? todas.filter((f) => coincide(palabras, [f.que, f.detalle, f.codigo, f.tiene, f.comoLoDice, f.espera, f.siguio?.puesto, f.siguio?.motivo, ...f.detiene]))
    : todas
  const detenidas = buscadas.filter(estaDetenida)
  const vistas = soloDetenidos ? detenidas : buscadas
  const areas = agruparPorArea(vistas)

  // El área elegida puede no tener nada con el filtro puesto: se nombra igual, con lo que sí tiene sin él.
  const pedida = texto(params.area)
  const elegida = pedida ? (areas.find((a) => a.clave === pedida) ?? tablero.areas.find((a) => a.clave === pedida) ?? null) : null
  const deLaElegida = elegida ? (areas.find((a) => a.clave === elegida.clave) ?? null) : null
  const aLaVista = elegida ? (deLaElegida ? [deLaElegida] : []) : areas
  // Con todo a la vista cada área muestra lo que más espera; filtrando, todo lo que coincide.
  const recortar = !elegida && !buscando && !soloDetenidos
  // Las cuentas de «Qué ver» son las del responsable elegido, si hay uno: junto a sus filas, las de todos no cuadraban.
  const delElegido = elegida ? filasDelArea(buscadas, elegida.nombre) : buscadas
  const detenidasDelElegido = elegida ? delElegido.filter(estaDetenida) : detenidas

  const sinLeer = tablero.fuentes.filter((f) => f.estado === 'SIN_LEER')
  const { resumen } = tablero
  const mas = resumen.masAntigua
  const descripcion =
    resumen.total === 0
      ? sinLeer.length > 0
        ? 'No se pudo leer todo lo que espera: mira las notas de abajo.'
        : // Que no hay nada lo dice la tarjeta de abajo: aquí arriba sería decirlo dos veces.
          undefined
      : // Se cuentan pendientes, no documentos: el que espera a dos áreas sale en las dos. Y «responsables», no
        // «áreas»: quien debe el paso puede ser el proveedor o un puesto que hoy no tiene cuenta.
        `${plural(resumen.total, 'pendiente', 'pendientes')} de ${plural(tablero.areas.length, 'responsable', 'responsables')}` +
        (resumen.detenidos > 0 ? `; ${plural(resumen.detenidos, 'lleva', 'llevan')} ${DETENIDO} esperando el mismo paso` : '') +
        '.' +
        (mas && mas.dias !== null ? ` El más antiguo: ${mas.que} (${mas.tiene}), ${haceDias(mas.dias)}.` : '')

  const veCodigos = puede(perfil, 'codigos_internos.ver')
  const decide = puede(perfil, PERMISOS_POR_DECIDIR)
  const veReglas = puede(perfil, PERMISO_ENTRE_AREAS)
  const menu = menuDeQuienMira(perfil)

  return (
    <>
      <EncabezadoPagina
        titulo="Entre áreas"
        descripcion={descripcion}
        ayuda={`Cada documento que hoy espera el paso de un área, con lo que se espera de ella y hace cuántos días: cotizaciones, requerimientos, órdenes de compra y de servicio, órdenes de trabajo, reportes diarios, averías, los planos que un área todavía no marcó recibidos y lo que cada área todavía debe para cerrar el costeo de una unidad terminada. El que espera a dos áreas sale en las dos. Va agrupado por responsable (el área, el puesto o el proveedor que debe el paso), del que más lleva esperando al que menos. «${DETENIDO}» cuenta los días de trabajo de la empresa, sin feriados, que el documento lleva esperando el mismo paso. Aquí no se resuelve nada: cada fila abre su pantalla, donde se atiende con su regla de siempre.`}
        acciones={
          decide || veReglas ? (
            <>
              {decide && (
                <EnlaceBoton href="/por-decidir" variante="contorno" tamano="sm">
                  Por decidir
                </EnlaceBoton>
              )}
              {/* Las reglas que deciden qué frena y qué avisa (entrega 7): Gerencia las consulta aquí. */}
              {veReglas && (
                <EnlaceBoton href="/configuracion/reglas-entre-areas" variante="contorno" tamano="sm">
                  Las reglas
                </EnlaceBoton>
              )}
            </>
          ) : undefined
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="El paso que pedía el aviso ya no está pendiente: ya se dio." />

      <div className="space-y-5">
        {todas.length > 0 && (
          <div className="space-y-3" data-filtros-entre-areas="">
            {/* El responsable va en una lista y no en pastillas: con doce áreas eran tres renglones antes del primer
                documento. `items-end`: el buscador no lleva rótulo a la vista y se alinea con la caja de la lista. */}
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end lg:max-w-3xl">
              <BuscadorSimple ruta={RUTA} etiqueta="Buscar en lo que espera" marcador="Documento, código, área o proveedor" />
              {(areas.length > 1 || elegida) && (
                <SeleccionDeFiltro
                  etiqueta="Responsable"
                  opciones={[
                    { etiqueta: `Todos (${vistas.length})`, href: conFiltro(params, { area: null }), activa: !elegida },
                    ...areas.map((a) => ({
                      etiqueta: `${a.nombre} (${a.filas.length})`,
                      href: conFiltro(params, { area: a.clave }),
                      activa: elegida?.clave === a.clave,
                    })),
                    // El elegido sin nada con el filtro puesto sigue en la lista, para que se vea cuál es.
                    ...(elegida && !deLaElegida
                      ? [{ etiqueta: `${elegida.nombre} (0)`, href: conFiltro(params, { area: elegida.clave }), activa: true }]
                      : []),
                  ]}
                />
              )}
            </div>
            <PastillaFiltro
              ruta={RUTA}
              clave="ver"
              params={params}
              activo={soloDetenidos ? 'detenidos' : null}
              etiqueta="Qué ver"
              opciones={[
                { valor: null, etiqueta: `Todo (${delElegido.length})` },
                { valor: 'detenidos', etiqueta: `${DETENIDO} (${tablero.habilesSinLeer ? '—' : detenidasDelElegido.length})` },
              ]}
            />
          </div>
        )}

        <Notas tablero={tablero} />

        {todas.length === 0 ? (
          sinLeer.length === 0 && (
            <Tarjeta>
              <SinDatos
                enTabla={false}
                titulo="Nada espera entre áreas"
                descripcion="Cuando un documento quede esperando a un área, aparece aquí con los días que lleva."
              />
            </Tarjeta>
          )
        ) : aLaVista.length === 0 ? (
          <Tarjeta data-entre-areas-vacio="">
            <SinDatos
              enTabla={false}
              titulo={
                elegida
                  ? `Nada ${deQuien(elegida.nombre)} con ese filtro`
                  : buscando
                    ? `Nada coincide con «${texto(params.q)}»`
                    : `Nada lleva ${DETENIDO} esperando el mismo paso`
              }
              descripcion={
                buscando
                  ? 'Prueba con el número del documento, el código interno o el nombre del área.'
                  : soloDetenidos
                    ? 'Lo que espera está dentro de su plazo de siempre.'
                    : undefined
              }
              accion={
                // Con un responsable elegido, la salida se queda con él: quita la búsqueda y lo detenido, que es
                // lo que dejó la lista vacía. Sin uno, vuelve a todo.
                <EnlaceBoton
                  href={elegida ? conFiltro({}, { area: elegida.clave }) : RUTA}
                  variante="secundario"
                  tamano="sm"
                  data-filtro-quitar=""
                >
                  {elegida ? `Ver todo lo ${deQuien(elegida.nombre)}` : 'Ver todo lo que espera'}
                </EnlaceBoton>
              }
            />
          </Tarjeta>
        ) : (
          <>
            {/* Con un solo responsable a la vista no hay qué resumir: su tarjeta es lo que sigue. */}
            {!elegida && aLaVista.length > 1 && <ResumenPorResponsable areas={aLaVista} />}
            {aLaVista.map((a) => (
              <TarjetaDeArea
                key={a.clave}
                area={a}
                tope={recortar ? FILAS_POR_AREA : null}
                verTodas={conFiltro(params, { area: a.clave })}
                veCodigos={veCodigos}
                menu={menu}
                conDetenidos={!soloDetenidos}
                porDecidir={decide && a.nombre === 'Gerencia'}
              />
            ))}
          </>
        )}
      </div>
    </>
  )
}

/** Lo que la lista no pudo traer, dicho: nunca sale como «no hay nada». */
function Notas({ tablero }: { tablero: TableroEntreAreas }) {
  const sinLeer = tablero.fuentes.filter((f) => f.estado === 'SIN_LEER').map((f) => f.nombre)
  const sinPermiso = tablero.fuentes.filter((f) => f.estado === 'SIN_PERMISO').map((f) => f.nombre)
  const topes = tablero.fuentes.flatMap((f) => (f.nota ? [f.nota] : []))
  if (sinLeer.length + sinPermiso.length + topes.length === 0 && !tablero.diasSinLeer && !tablero.habilesSinLeer && !tablero.organigramaSinLeer) {
    return null
  }
  return (
    <div className="space-y-1" data-notas-entre-areas="">
      {sinLeer.length > 0 && (
        <p role="status" className="text-sm text-aviso" data-sin-leer={sinLeer.length}>
          No se pudieron leer {enumerar(sinLeer)}: lo que espera ahí no está en esta lista. Recarga la página; si continúa, avisa al
          administrador.
        </p>
      )}
      {tablero.habilesSinLeer && (
        <p role="status" className="text-xs text-aviso">
          No se pudieron contar los días hábiles: no se puede decir qué lleva {DETENIDO}.
        </p>
      )}
      {tablero.diasSinLeer && (
        <p role="status" className="text-xs text-aviso">
          No se pudieron contar los días en espera de algunas filas: van por su fecha, sin el número de días.
        </p>
      )}
      {tablero.organigramaSinLeer && (
        <p role="status" className="text-xs text-aviso">
          No se pudieron leer los puestos de las cuentas: las áreas salen como las nombra cada documento, sin juntar.
        </p>
      )}
      {sinPermiso.length > 0 && (
        <p className="text-xs text-texto-suave">Tu puesto no lee {enumerar(sinPermiso)}: lo que espera ahí no está en esta lista.</p>
      )}
      {topes.map((nota) => (
        <p key={nota} className="text-xs text-texto-suave">
          {nota}
        </p>
      ))}
    </div>
  )
}

/**
 * El índice del tablero: cada responsable con cuántos pendientes tiene y desde
 * cuándo espera el más antiguo, en el orden de sus tarjetas, y cada renglón
 * baja a la suya. En el teléfono el tablero mide miles de píxeles, y sin esto no
 * se sabía quién tenía qué sin recorrerlo entero (tercera auditoría de diseño).
 * Va como «Te toca» del Dashboard: baja por la primera columna y sigue en la
 * otra.
 */
function ResumenPorResponsable({ areas }: { areas: readonly AreaEntreAreas[] }) {
  return (
    <Tarjeta data-resumen-por-responsable={areas.length}>
      <TarjetaCabecera
        titulo="Resumen por responsable"
        ayuda="Cada responsable con cuántos pendientes tiene y desde cuándo espera el más antiguo, del que más lleva esperando al que menos. Cada renglón baja a la tarjeta de ese responsable, en esta misma página."
      />
      <TarjetaCuerpo className="p-2">
        <nav aria-label="Ir a la tarjeta de un responsable">
          <ul className="gap-x-4 sm:columns-2 xl:columns-3">
            {areas.map((a) => {
              const n = a.filas.length
              return (
                <li key={a.clave} className="break-inside-avoid">
                  {/* Baja a su tarjeta sin dejar a «Atrás» sin pantalla (`EnlaceAlAncla`). Quien lo oye recibe una
                      frase entera y en su orden: quién, si no tiene cuenta, cuántos y desde cuándo espera el más antiguo. */}
                  <EnlaceAlAncla
                    ancla={a.clave}
                    data-ir-a={a.clave}
                    data-cantidad={n}
                    aria-label={loQueSeOyeDelResponsable({ ...a, cantidad: n })}
                    className="group flex min-h-11 items-center gap-2 rounded-[var(--radius-base)] px-2 py-2 hover:bg-superficie-2"
                  >
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium wrap-anywhere text-texto">
                      <span>
                        <span data-nombre="">{a.nombre}</span>
                        {/* La cuenta, como en la lista «Responsable» de arriba, pegada al nombre con un espacio que
                            no parte: sola en otro renglón no decía de quién era. */}
                        <span className="tabular font-normal text-texto-suave">
                          {'\u00a0'}({n})
                        </span>
                      </span>
                      {a.sinCuenta && <Insignia tono="aviso">Sin cuenta activa</Insignia>}
                    </span>
                    {/* La primera fila de cada responsable es la que más espera: de ella sale la hora de la nota. */}
                    <DiasEnEspera dias={a.masAntiguo} desde={a.filas[0]?.desde} className="shrink-0" />
                    <ArrowDown aria-hidden className="size-4 shrink-0 text-texto-tenue group-hover:text-acento" />
                  </EnlaceAlAncla>
                </li>
              )
            })}
          </ul>
        </nav>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function TarjetaDeArea({
  area,
  tope,
  verTodas,
  veCodigos,
  menu,
  conDetenidos,
  porDecidir,
}: {
  area: AreaEntreAreas
  /** Cuántas filas se muestran; `null`, todas. */
  tope: number | null
  /** La misma pantalla con solo esta área. */
  verTodas: string
  veCodigos: boolean
  /** Las pantallas del menú de quien mira (`menuDeQuienMira`). */
  menu: readonly string[]
  /** Si la cabecera cuenta lo detenido: con el filtro puesto, todo lo es. */
  conDetenidos: boolean
  /** Lo de Gerencia se decide en «Por decidir». */
  porDecidir: boolean
}) {
  const filas = tope !== null ? area.filas.slice(0, tope) : area.filas
  const restantes = area.filas.length - filas.length
  // Con el recorte puesto, el teléfono muestra menos filas que el monitor; las demás van en la página y se
  // esconden hasta `md`, que es donde la tabla deja de ser una lista de fichas.
  const enTelefono = tope !== null ? Math.min(filas.length, FILAS_POR_AREA_EN_TELEFONO) : filas.length
  const restantesEnTelefono = area.filas.length - enTelefono
  const resumen = resumir(area.filas.length, area.masAntiguo, conDetenidos ? area.detenidos : 0)
  return (
    <section id={area.clave} aria-labelledby={`titulo-${area.clave}`} className={SECCION_CON_ANCLA}>
      <Tarjeta className="overflow-hidden" data-area-entre-areas={area.nombre} data-cantidad={area.filas.length}>
        <TarjetaCabecera
          titulo={
            <span className="inline-flex flex-wrap items-center gap-2">
              <span id={`titulo-${area.clave}`}>{area.nombre}</span>
              {/* El espacio es para quien lo oye: sin él, el título se lee pegado a la insignia. */}
              {area.sinCuenta && ' '}
              {area.sinCuenta && <Insignia tono="aviso">Sin cuenta activa</Insignia>}
            </span>
          }
          descripcion={area.sinCuenta ? `${resumen} · hoy ninguna cuenta activa puede dar ese paso` : resumen}
          acciones={
            porDecidir ? (
              <EnlaceBoton href="/por-decidir" variante="contorno" tamano="sm">
                Ver en Por decidir
              </EnlaceBoton>
            ) : undefined
          }
        />
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Documento</TH>
              <TH className="md:w-[40%] xl:w-[32%]">Paso que falta</TH>
              <TH className={COLUMNA_DESDE_CUANDO}>Desde cuándo</TH>
              <TH className="md:w-24">
                <span className="sr-only">Abrir</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {filas.map((f, i) => (
              <Fila
                key={f.id}
                f={f}
                veCodigos={veCodigos}
                menu={menu}
                sinCuentaDicho={area.sinCuenta}
                // La última ficha del teléfono no lleva su raya: debajo va la del renglón «Van los…».
                className={i >= enTelefono ? 'hidden md:table-row' : i === enTelefono - 1 && filas.length > enTelefono ? 'border-b-0 md:border-b' : undefined}
              />
            ))}
          </tbody>
        </Tabla>
        {restantesEnTelefono > 0 && (
          <p
            className={cn('border-t border-borde px-3 py-2 text-xs text-texto-suave', restantes === 0 && 'md:hidden')}
            data-restantes={restantes}
            data-restantes-en-telefono={restantesEnTelefono}
          >
            <span className="md:hidden">
              Van los {enTelefono} que más esperan de {area.filas.length}.
            </span>
            {restantes > 0 && (
              <span className="hidden md:inline">
                Van los {filas.length} que más esperan de {area.filas.length}.
              </span>
            )}{' '}
            {/* 44 px mientras la tabla es una lista de fichas (hasta 767 px) y siempre que se toque con el dedo. */}
            <Link
              href={verTodas}
              data-filtro=""
              className="inline-flex min-h-11 items-center font-medium text-acento hover:underline md:pointer-fine:min-h-0"
            >
              Ver los {area.filas.length}
              {/* Para quien lo oye: en la página hay un «Ver los N» por responsable. */}
              <span className="sr-only">{` ${deQuien(area.nombre)}`}</span>
            </Link>
          </p>
        )}
      </Tarjeta>
    </section>
  )
}

function Fila({
  f,
  veCodigos,
  menu,
  sinCuentaDicho,
  className,
}: {
  f: FilaEntreAreas
  veCodigos: boolean
  menu: readonly string[]
  sinCuentaDicho: boolean
  className?: string
}) {
  const detras = loQueDetiene(f.detiene)
  return (
    <TR className={className} data-entre-areas={f.id} data-fila-de={f.id.split(':')[1]} data-tipo={f.tipo} data-detenida={estaDetenida(f) ? '' : undefined}>
      <TD>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium wrap-anywhere text-texto">
          {f.que}
          {/* Un espacio delante de cada insignia, para quien lo oye: en la fila flexible no se ve. */}
          {f.siguio && ' '}
          {f.siguio && <Insignia tono="aviso">Siguió sin esperar</Insignia>}
          {f.sinCuenta && !sinCuentaDicho && ' '}
          {f.sinCuenta && !sinCuentaDicho && <Insignia tono="aviso">Sin cuenta activa</Insignia>}
        </p>
        <CodigoYDetalle f={f} veCodigos={veCodigos} />
        {/* En el teléfono, qué se espera va bajo el documento y antes del porqué: en columnas, la ficha medía el doble. */}
        {f.espera && <p className={LO_QUE_SE_ESPERA_EN_TELEFONO}>{f.espera}</p>}
        {(f.siguio || detras) && (
          <div className={f.espera ? TRAS_LO_QUE_SE_ESPERA : undefined}>
            {f.siguio && <p className="text-xs wrap-anywhere text-texto-suave">{quienLoHizoSeguir(f.siguio)}</p>}
            {detras && <p className="text-xs wrap-anywhere text-texto-suave">{detras}</p>}
          </div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 md:hidden">
          <Espera f={f} />
          {f.comoLoDice && <span className="text-xs text-texto-suave">Puesto: {f.comoLoDice}</span>}
        </div>
      </TD>
      <TD className="hidden md:table-cell">
        <p className="wrap-anywhere">{f.espera ?? '—'}</p>
        {f.comoLoDice && <p className="text-xs text-texto-suave">Puesto: {f.comoLoDice}</p>}
        {/* Hasta 1279 px «Desde cuándo» no cabe como columna sin apretar la primera: baja aquí. */}
        <div className="mt-1 xl:hidden">
          <Espera f={f} />
        </div>
      </TD>
      <TD className="hidden xl:table-cell">
        <Espera f={f} />
      </TD>
      <TD>
        <Abrir f={f} menu={menu} />
      </TD>
    </TR>
  )
}

/** Quién hizo seguir el documento y por qué, cada dato con su rótulo: el puesto pegado al verbo se leía como parte de la frase. */
const quienLoHizoSeguir = (siguio: NonNullable<FilaEntreAreas['siguio']>) => `Lo hizo seguir: ${siguio.puesto}. Motivo: ${siguio.motivo}`

/** El código interno, enlazado para quien puede abrirlo, y lo que sitúa el documento. */
function CodigoYDetalle({ f, veCodigos }: { f: FilaEntreAreas; veCodigos: boolean }) {
  if (!f.codigo && !f.detalle) return null
  return (
    <p className="text-xs wrap-anywhere text-texto-suave">
      {f.codigo &&
        (veCodigos ? (
          <Link href={enlaceCodigo(f.codigo)} className="-my-3.5 inline-block py-3.5 font-mono break-all text-acento hover:underline">
            {f.codigo}
          </Link>
        ) : (
          <span className="font-mono break-all">{f.codigo}</span>
        ))}
      {f.detalle && tramos(f.detalle, Boolean(f.codigo))}
    </p>
  )
}

/**
 * El nombre de «Abrir» para quien lo oye: el documento y, si lo lleva, su
 * código. Los planos de un código y los de otro se llaman igual («Planos de
 * Diseño») y abren pantallas distintas: sin el código eran el mismo enlace.
 */
const nombreDeAbrir = (f: FilaEntreAreas) => `Abrir ${f.que}${f.codigo ? ` del código ${f.codigo}` : ''}`

/** «Abrir» lleva al documento, y se ofrece solo si su pantalla está en el menú de quien mira. */
function Abrir({ f, menu }: { f: FilaEntreAreas; menu: readonly string[] }) {
  return (
    <AccionesDeFila>
      {f.ruta && estaEnElMenu(f.ruta, menu) && (
        <EnlaceBoton href={f.ruta} variante="contorno" tamano="sm" aria-label={nombreDeAbrir(f)}>
          Abrir
        </EnlaceBoton>
      )}
    </AccionesDeFila>
  )
}

/**
 * Cuánto lleva esperando: los días de calendario, como en el resto del sistema,
 * y los hábiles cuando son otros y siempre que la fila cuenta como detenida,
 * que son los que lo deciden: así cada fila dice por qué entra, o no, en «2 días
 * hábiles o más». Sin días contados, la fecha desde la que espera.
 *
 * Quién lo tiene no va en la nota: lo dice el título de su tarjeta o su propia
 * celda, y «Lo tiene…» no concordaba cuando son dos puestos o es el proveedor.
 */
function Espera({ f }: { f: FilaEntreAreas }) {
  if (f.dias === null) return <span className="tabular text-xs text-texto-suave">{f.desde ? `desde el ${fecha(f.desde)}` : '—'}</span>
  const conHabiles = f.habiles !== null && (f.habiles !== f.dias || estaDetenida(f))
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <DiasEnEspera dias={f.dias} desde={f.desde} />
      {conHabiles && (
        <span className="tabular text-xs text-texto-suave" data-dias-habiles={f.habiles ?? undefined}>
          {f.habiles === 1 ? '1 día hábil' : `${f.habiles} días hábiles`}
        </span>
      )}
    </span>
  )
}

/**
 * La parte de quien no es Gerencia: lo que el registro de pendientes dice de su
 * puesto. La política de la base ya se lo recorta a lo suyo.
 */
async function TuParte({ perfil }: { perfil: PerfilSesion }) {
  const { teToca, seguiste, sinLeer, diasSinLeer } = await miParteEntreAreas(perfil)
  const veCodigos = puede(perfil, 'codigos_internos.ver')
  const menu = menuDeQuienMira(perfil)
  const nada = teToca.length + seguiste.length === 0
  const descripcion = sinLeer
    ? 'No se pudo leer lo pendiente entre tu puesto y las demás áreas.'
    : nada
      ? // Que no hay nada lo dice la tarjeta de abajo: aquí arriba sería decirlo dos veces.
        undefined
      : // Las mismas palabras que «Te toca» del Dashboard, de donde se llega aquí.
        [
          teToca.length > 0 ? plural(teToca.length, 'documento siguió sin tu paso y todavía lo espera', 'documentos siguieron sin tu paso y todavía lo esperan') : null,
          seguiste.length > 0
            ? plural(seguiste.length, 'documento que hiciste seguir espera el paso de otra área', 'documentos que hiciste seguir esperan el paso de otra área')
            : null,
        ]
          .filter(Boolean)
          .join('; ') + '.'

  return (
    <>
      <EncabezadoPagina
        titulo="Entre áreas"
        descripcion={descripcion}
        ayuda="Cuando un documento sigue su camino sin esperar el paso de otra área, ese paso no se pierde: queda anotado aquí hasta que el área lo dé. «Te toca» es el paso que debe tu puesto. «Hiciste seguir» es lo que tú hiciste avanzar y otra área todavía debe. Cada fila abre su documento."
      />
      <IrALaTarjetaDelAviso siNoEsta="El paso que pedía el aviso ya no está pendiente: ya se dio." />

      <div className="space-y-5">
        {sinLeer && (
          <p role="status" className="text-sm text-aviso" data-sin-leer="pendientes">
            No se pudo leer el registro de pendientes. Recarga la página; si continúa, avisa al administrador.
          </p>
        )}
        {diasSinLeer && (
          <p role="status" className="text-xs text-aviso">
            No se pudieron contar los días en espera: la lista va por fecha, sin el número de días.
          </p>
        )}

        {nada ? (
          !sinLeer && (
            <Tarjeta data-tu-parte="vacia">
              <SinDatos
                enTabla={false}
                titulo="Nada pendiente entre tu puesto y las demás áreas"
                descripcion="Si un documento sigue sin esperar un paso de tu puesto, o tú haces seguir uno sin esperar a otra área, aparece aquí con los días que lleva."
                accion={
                  // A esta pantalla se llega desde «Te toca» del Dashboard, y casi ningún puesto la tiene en su menú.
                  <EnlaceBoton href="/" variante="secundario" tamano="sm" data-volver-al-dashboard="">
                    Volver al Dashboard
                  </EnlaceBoton>
                }
              />
            </Tarjeta>
          )
        ) : (
          <>
            {teToca.length > 0 && (
              <Pendientes
                clave="te-toca"
                titulo="Te toca"
                filas={teToca}
                veCodigos={veCodigos}
                menu={menu}
              />
            )}
            {seguiste.length > 0 && (
              <Pendientes
                clave="hiciste-seguir"
                titulo="Hiciste seguir"
                filas={seguiste}
                veCodigos={veCodigos}
                menu={menu}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}

function Pendientes({
  clave,
  titulo,
  filas,
  veCodigos,
  menu,
}: {
  clave: 'te-toca' | 'hiciste-seguir'
  titulo: string
  filas: FilaEntreAreas[]
  veCodigos: boolean
  menu: readonly string[]
}) {
  // Qué es cada tarjeta ya lo dice el encabezado de la página: aquí va lo que cambia, como en el tablero.
  const dias = filas.flatMap((f) => (f.dias === null ? [] : [f.dias]))
  const resumen = resumir(filas.length, dias.length > 0 ? Math.max(...dias) : null)
  return (
    <section id={clave} aria-labelledby={`titulo-${clave}`} className={SECCION_CON_ANCLA}>
      <Tarjeta className="overflow-hidden" data-tu-parte={clave} data-cantidad={filas.length}>
        <TarjetaCabecera titulo={<span id={`titulo-${clave}`}>{titulo}</span>} descripcion={resumen} />
        {/* Las mismas columnas y los mismos cortes que el tablero de Gerencia. */}
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Documento</TH>
              <TH className="md:w-[40%] xl:w-[32%]">{clave === 'te-toca' ? 'Qué se espera de tu puesto' : 'Quién debe el paso'}</TH>
              <TH className={COLUMNA_DESDE_CUANDO}>Desde cuándo</TH>
              <TH className="md:w-24">
                <span className="sr-only">Abrir</span>
              </TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {filas.map((f) => (
              <TR key={f.id} data-entre-areas={f.id} data-fila-de={f.id.split(':')[1]} data-tipo={f.tipo}>
                <TD>
                  <p className="font-medium wrap-anywhere text-texto">{f.que}</p>
                  <CodigoYDetalle f={f} veCodigos={veCodigos} />
                  {/* En el teléfono, el paso va bajo el documento y antes del motivo: es lo que la fila viene a decir. */}
                  {clave === 'te-toca' ? (
                    f.espera && <p className={LO_QUE_SE_ESPERA_EN_TELEFONO}>{f.espera}</p>
                  ) : (
                    <div className="mt-1 md:hidden">
                      {/* Con su rótulo y no como frase: «Lo debe» no concordaba con dos puestos ni con «El proveedor». */}
                      <p className="text-sm wrap-anywhere text-texto">Debe el paso: {f.tiene}</p>
                      {f.espera && <p className="text-xs wrap-anywhere text-texto-suave">{f.espera}</p>}
                    </div>
                  )}
                  {f.siguio && (
                    <p className={`text-xs wrap-anywhere text-texto-suave ${TRAS_LO_QUE_SE_ESPERA}`}>
                      {clave === 'te-toca' ? quienLoHizoSeguir(f.siguio) : `Tu motivo: ${f.siguio.motivo}`}
                    </p>
                  )}
                  <div className="mt-1 md:hidden">
                    <Espera f={f} />
                  </div>
                </TD>
                <TD className="hidden md:table-cell">
                  {clave === 'te-toca' ? (
                    <p className="wrap-anywhere">{f.espera ?? '—'}</p>
                  ) : (
                    <>
                      <p className="wrap-anywhere">{f.tiene}</p>
                      {f.espera && <p className="text-xs wrap-anywhere text-texto-suave">{f.espera}</p>}
                    </>
                  )}
                  <div className="mt-1 xl:hidden">
                    <Espera f={f} />
                  </div>
                </TD>
                <TD className="hidden xl:table-cell">
                  <Espera f={f} />
                </TD>
                <TD>
                  <Abrir f={f} menu={menu} />
                </TD>
              </TR>
            ))}
          </tbody>
        </Tabla>
      </Tarjeta>
    </section>
  )
}
