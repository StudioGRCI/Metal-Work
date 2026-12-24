import Link from 'next/link'

import { ListaDxf } from '@/components/codigo-interno/dxf'
import { LineaLoQueDebeDiseno } from '@/components/codigo-interno/lo-que-debe-diseno'
import { AvisoSinImagenes, MiniaturaDelCodigo } from '@/components/codigo-interno/miniatura-del-codigo'
import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { codigosDeDiseno, dxfDeCodigo, otPorCodigo, type CodigoDeDiseno, type DxfDeCodigo, type OtDeCodigo } from '@/lib/datos/diseno-codigos'
import { imagenesDeCodigos } from '@/lib/datos/imagenes-de-codigo'
import { codigosConOtSinPlanos, codigosConPlanoVencido, loQueDebeDiseno } from '@/lib/datos/lo-que-debe-diseno'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { esUnidadDeDiseno, llaveParecido } from '@/lib/dominio/codigos-internos'
import { VISTAS_DISENO, VISTAS_SEGUIMIENTO, enlaceDisenoCodigo, enlaceSeguimientoCodigo, otYaTermino, type VistaDiseno } from '@/lib/dominio/diseno-codigos'
import { ESTADO_OT, definir } from '@/lib/dominio/estados'
import { areasSinSuPlano } from '@/lib/dominio/lo-que-debe-diseno'
import { paginaPedida } from '@/lib/dominio/paginas'
import { nombreDeUnidadOCodigo, nombreVaTenue } from '@/lib/dominio/unidades'
import { fecha, parteDe, porcentaje } from '@/lib/format'

import { AbrirCodigo } from './formularios'

/** El código con su OT y cuántos DXF tiene: lo que cada fila muestra. */
type Fila = CodigoDeDiseno & { ot: OtDeCodigo | null; dxf: number }

type Filtro = { valor: string; etiqueta: string; cumple: (c: Fila) => boolean }

/** Cuántos códigos se pintan por página, como en Códigos internos. */
const POR_PAGINA = 50

/** Los filtros de cada lista: primero lo que espera por Diseño. */
const FILTROS: Record<VistaDiseno, Filtro[]> = {
  planos: [
    { valor: 'por-recibir', etiqueta: 'Planos sin recibir', cumple: (c) => c.planos_por_recibir > 0 },
    { valor: 'con', etiqueta: 'Con planos', cumple: (c) => c.planos > 0 },
    { valor: 'sin', etiqueta: 'Sin planos', cumple: (c) => c.planos === 0 },
  ],
  materiales: [
    { valor: 'con', etiqueta: 'Con lista', cumple: (c) => c.materiales > 0 },
    { valor: 'sin', etiqueta: 'Sin lista', cumple: (c) => c.materiales === 0 },
  ],
  etapas: [
    { valor: 'vencidas', etiqueta: 'Con etapas vencidas', cumple: (c) => c.etapas_vencidas > 0 },
    { valor: 'en-curso', etiqueta: 'Con etapas por terminar', cumple: (c) => c.etapas > 0 && c.etapas_terminadas < c.etapas },
    { valor: 'sin', etiqueta: 'Sin etapas', cumple: (c) => c.etapas === 0 },
  ],
  dxf: [
    { valor: 'con', etiqueta: 'Con DXF', cumple: (c) => c.dxf > 0 },
    { valor: 'sin', etiqueta: 'Sin DXF', cumple: (c) => c.dxf === 0 },
  ],
}

const DESCRIPCION: Record<VistaDiseno, string> = {
  planos:
    'Los planos de cada unidad por su código interno, con su OT y su cliente, en el orden en que entraron las OT. Los sube el encargado de Diseño cuando ya están revisados; el supervisor del área los ve, los abre y marca que los recibió.',
  materiales:
    'Lo que lleva cada unidad según Diseño, por código interno: contra esa lista se mira lo que Logística compró y lo que salió del almacén. No genera requerimientos: los sigue pidiendo cada área.',
  etapas:
    'Las etapas de cada unidad, para consultar: las reparte Recursos Humanos, una por área, con su fecha comprometida, y cada supervisor arma dentro su cronograma de actividades y marca su avance. Diseño marca solo las de Diseño.',
  dxf: 'Los DXF de cada unidad para el corte en plasma, sueltos o comprimidos. Los sube Diseño y los descarga Maestranza; Gerencia los consulta. Nadie más los ve.',
}

const DESCRIPCION_SEGUIMIENTO =
  'Lo que Diseño lleva en cada unidad por su código interno: las etapas con su avance, la lista de materiales contra lo pedido, lo comprado y lo salido del almacén, y los planos de cada área. Para consultar: lo cargan Diseño, Recursos Humanos (las etapas) y el supervisor de cada área.'

/**
 * La lista de códigos de Diseño, la misma para Planos, Gestión de materiales y
 * Control de etapas: cambia qué cuenta cada fila y adónde lleva. Con
 * `seguimiento` es la de Supervisión general y Almacén: una sola pantalla con
 * las tres secciones, sin abrir códigos nuevos, y cada fila lleva a la ficha de
 * solo lectura.
 *
 * Con `soloLectura` (Gerencia en Archivos DXF, migración 20261126310000) es la
 * misma lista sin abrir códigos y sin entrar a la pantalla de trabajo de
 * Diseño: cada código trae debajo sus DXF para descargarlos.
 */
export async function ListaDeCodigosDeDiseno({
  vista,
  params,
  seguimiento = false,
  soloLectura = false,
  completo = true,
}: {
  vista: VistaDiseno
  params: Record<string, string | string[] | undefined>
  seguimiento?: boolean
  soloLectura?: boolean
  /**
   * `false` para quien solo carga la lista de materiales (el colaborador de Diseño,
   * `diseno.materiales`): no lee la OT de cada código, y lo que Diseño
   * entrega en planos, DXF y ficha no es suyo; la fila dice solo cuántos materiales lleva.
   */
  completo?: boolean
}) {
  // Almacén entra por «Materiales por código» del menú: el título dice lo mismo que el menú.
  const titulo = seguimiento
    ? vista === 'materiales' ? 'Materiales por código' : 'Seguimiento por código'
    : (VISTAS_DISENO.find((v) => v.valor === vista)?.titulo ?? 'Códigos internos')
  const ruta = seguimiento ? '/seguimiento' : `/diseno/${vista}`
  const enlace = seguimiento ? enlaceSeguimientoCodigo : enlaceDisenoCodigo
  const q = typeof params.q === 'string' ? params.q.trim() : ''
  // Almacén y Supervisión (seguimiento) no leen la OT: no se pregunta, para no
  // decirles «Sin OT todavía» de una unidad que sí la tiene.
  const veOt = !seguimiento && completo
  // Quien solo consulta no abre códigos nuevos ni entra a la pantalla de Diseño.
  const consulta = seguimiento || soloLectura
  // Lo que Diseño debe en planos, solo en su lista de Planos. Si no se puede
  // leer, su pastilla no sale —con (0) diría que no falta nada— y la lista lo dice.
  const debePlanos = vista === 'planos' && !consulta && completo
  const leerParaFiltrar = (leer: () => Promise<ReadonlySet<string>>) =>
    debePlanos
      ? leer().catch((e: unknown) => {
          console.error('[diseno] los planos que debe Diseño:', e)
          return null
        })
      : Promise.resolve(null)
  const [codigosSueltos, ots, dxf, conPlanoVencido, conOtSinPlanos] = await Promise.all([
    codigosDeDiseno(),
    veOt ? otPorCodigo() : Promise.resolve(new Map<string, OtDeCodigo>()),
    vista === 'dxf' && !seguimiento ? dxfDeCodigo(null) : Promise.resolve([]),
    leerParaFiltrar(codigosConPlanoVencido),
    leerParaFiltrar(codigosConOtSinPlanos),
  ])
  const sinLeerLoQueDebe = debePlanos && (!conPlanoVencido || !conOtSinPlanos)
  const filtros: Filtro[] = [
    ...(conPlanoVencido ? [{ valor: 'vencidos', etiqueta: 'Con un plano vencido', cumple: (c: Fila) => conPlanoVencido.has(c.codigo) }] : []),
    ...(conOtSinPlanos ? [{ valor: 'ot-sin-planos', etiqueta: 'OT abierta sin planos', cumple: (c: Fila) => conOtSinPlanos.has(c.codigo) }] : []),
    ...FILTROS[vista],
    ...(veOt ? [{ valor: 'terminados', etiqueta: 'Terminados y entregados', cumple: (c: Fila) => otYaTermino(c.ot) }] : []),
  ]
  const filtro = filtros.find((f) => f.valor === params.ver) ?? null
  const dxfPorCodigo = new Map<string, number>()
  for (const d of dxf) dxfPorCodigo.set(d.codigo, (dxfPorCodigo.get(d.codigo) ?? 0) + 1)
  const archivosDe = (codigo: string): DxfDeCodigo[] => dxf.filter((d) => d.codigo === codigo)
  const todos = ordenarPorIngresoDeOt(codigosSueltos.map((c) => ({ ...c, ot: ots.get(c.codigo) ?? null, dxf: dxfPorCodigo.get(c.codigo) ?? 0 })))
  const llave = llaveParecido(q)
  const palabras = palabrasDeBusqueda(q)
  // Por código, con su llave de parecidos (SR-04, SR 4…), o por lo que la fila
  // muestra —la OT, el cliente, la placa y el vehículo—: quien busca «v2g841» la está viendo ahí.
  const buscados = q
    ? todos.filter(
        (c) =>
          c.codigo.includes(q.toUpperCase()) ||
          (llave && llaveParecido(c.codigo).includes(llave)) ||
          coincide(palabras, [c.codigo, c.unidad, c.ot?.numero, c.ot?.cliente]),
      )
    : todos
  // De entrada, lo que está en curso; al buscar, en todos: quien escribe un
  // código entregado lo está pidiendo. Sin leer la OT no se sabe cuál terminó.
  const deEntrada = veOt && !q ? { etiqueta: 'En curso', cumple: (c: Fila) => !otYaTermino(c.ot) } : { etiqueta: 'Todos', cumple: () => true }
  const filtrados = buscados.filter(filtro ? filtro.cumple : deEntrada.cumple)
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const pagina = Math.min(paginaPedida(params.pagina), paginas)
  const codigos = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  // Lo que Diseño le debe a cada unidad (plan 6.1), solo en sus propias listas:
  // el seguimiento es de Almacén y del Gerente de producción, que el plan no
  // nombra, y Gerencia en Archivos DXF solo descarga. Si no se puede leer, cada
  // fila lo dice y la lista sigue.
  const deUnidad = codigos.filter((c) => esUnidadDeDiseno(c.codigo)).map((c) => c.codigo)
  const [debe, imagenes] = await Promise.all([
    !consulta && completo
      ? loQueDebeDiseno(deUnidad).catch((e: unknown) => {
          console.error('[diseno] lo que debe Diseño:', e)
          return 'sin-leer' as const
        })
      : null,
    // La imagen de cada diseño, que pone el Tramitador: la ven todos los que abren esta lista.
    imagenesDeCodigos(deUnidad).catch((e: unknown) => {
      console.error('[diseno] las imágenes de los códigos:', e)
      return null
    }),
  ])
  // Cuando la mitad ya la tiene, las demás filas guardan su ancho en el monitor: los códigos quedan en columna.
  const conHueco = codigos.filter((c) => imagenes?.has(c.codigo)).length * 2 >= codigos.length

  // La búsqueda que no encontró nada puede ser de una unidad nueva: se ofrece abrirla.
  const sinEncontrar = buscados.length === 0
  const vacio =
    todos.length === 0
      ? {
          titulo: 'Todavía no hay códigos internos',
          texto: consulta
            ? 'Aparecen aquí apenas Diseño cargue algo para una unidad o un área pida con su código.'
            : 'Escribe el código de la unidad en «Abrir un código nuevo», aquí abajo, y ábrelo para empezar.',
        }
      : !q && !filtro
        ? { titulo: 'Ningún código en curso', texto: 'Los de una OT que ya terminó están en «Terminados y entregados».' }
        : {
            titulo: 'Ningún código con esta búsqueda o filtro',
            texto: !sinEncontrar
              ? `Quita el filtro con «${deEntrada.etiqueta}».`
              : consulta
                ? 'Borra la búsqueda con «Limpiar».'
                : 'Borra la búsqueda con «Limpiar». Si es una unidad nueva, ábrela con su código aquí abajo.',
          }

  return (
    <>
      <EncabezadoPagina
        titulo={titulo}
        ayuda={seguimiento ? DESCRIPCION_SEGUIMIENTO : DESCRIPCION[vista]}
        migas={seguimiento ? [{ titulo }] : [{ titulo: 'Diseño e Ingeniería' }, { titulo }]}
      />

      {/* 20 px entre los bloques, 12 entre el buscador y sus filtros y entre las
          fichas de la lista (la escala de la skill diseno; entrega 5). */}
      <div className="space-y-5">
        {seguimiento && (
          <PastillaFiltro
            ruta={ruta}
            clave="vista"
            params={params}
            activo={vista === 'etapas' ? null : vista}
            etiqueta="Qué mirar de cada código"
            opciones={VISTAS_SEGUIMIENTO.map((v) => ({ valor: v.valor === 'etapas' ? null : v.valor, etiqueta: v.etiqueta }))}
          />
        )}

        <div className="space-y-3">
          <BuscadorSimple ruta={ruta} etiqueta="Buscar código interno" marcador={veOt ? 'Código, OT, cliente o placa' : 'Código, placa o vehículo'} />
          <PastillaFiltro
            ruta={ruta}
            clave="ver"
            params={params}
            activo={filtro?.valor ?? null}
            etiqueta="Qué códigos mostrar"
            opciones={[
              { valor: null, etiqueta: `${deEntrada.etiqueta} (${buscados.filter(deEntrada.cumple).length})` },
              ...filtros.map((f) => ({ valor: f.valor, etiqueta: `${f.etiqueta} (${buscados.filter(f.cumple).length})` })),
            ]}
          />
          {sinLeerLoQueDebe && (
            <p className="text-xs text-texto-suave" data-sin-lo-que-debe="">
              No se pudo leer qué planos están vencidos o faltan: recarga la pantalla para poder filtrarlos.
            </p>
          )}
          {imagenes === null && <AvisoSinImagenes />}
        </div>

        {codigos.length === 0 ? (
          <Tarjeta>
            <SinDatos enTabla={false} titulo={vacio.titulo} descripcion={vacio.texto} />
          </Tarjeta>
        ) : (
          <ul className="space-y-3">
            {codigos.map((c) => (
              <li key={c.codigo}>
                {soloLectura ? (
                  <div className="rounded-[var(--radius-base)] border border-borde bg-superficie p-3" data-codigo={c.codigo}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3">
                        <MiniaturaDelCodigo imagen={imagenes?.get(c.codigo)} hueco={conHueco} />
                        <Nombre c={c} veOt={veOt} />
                      </div>
                      <Resumen c={c} vista={vista} faltaPlano={false} />
                    </div>
                    {vista === 'dxf' && c.dxf > 0 && (
                      <div className="mt-3">
                        <ListaDxf archivos={archivosDe(c.codigo)} />
                      </div>
                    )}
                    {/* La ficha de Diseño no es suya: lo del código lo consulta en Seguimiento. */}
                    <Link
                      href={enlaceSeguimientoCodigo(c.codigo)}
                      className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
                    >
                      Ver el seguimiento de {c.codigo}
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-[var(--radius-base)] border border-borde bg-superficie p-3 has-[a:hover]:border-acento">
                    <Link href={enlace(c.codigo, vista)} className="block" data-codigo={c.codigo}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-3">
                          <MiniaturaDelCodigo imagen={imagenes?.get(c.codigo)} hueco={conHueco} />
                          <Nombre c={c} veOt={veOt} />
                        </div>
                        <Resumen c={c} vista={vista} faltaPlano={debe === 'sin-leer' || areasSinSuPlano(debe?.get(c.codigo)).length > 0} />
                      </div>
                    </Link>
                    {/* Fuera del enlace: dentro, el lector leía los cinco puntos como parte de su nombre. */}
                    {debe !== null && esUnidadDeDiseno(c.codigo) && (
                      <LineaLoQueDebeDiseno className="mt-2" propia d={debe === 'sin-leer' ? null : debe.get(c.codigo)} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <Paginacion ruta={ruta} pagina={pagina} paginas={paginas} total={filtrados.length} porPagina={POR_PAGINA} params={params} />

        {/* Debajo: arriba, con su botón lleno, se tomaba por el buscador de la lista. */}
        {!consulta && (
          <SeccionDesplegable titulo="Abrir un código nuevo" abierta={sinEncontrar}>
            <AbrirCodigo key={sinEncontrar ? q : ''} codigos={todos.map((c) => c.codigo)} vista={vista} inicial={sinEncontrar && pareceCodigo(q) ? q : ''} />
          </SeccionDesplegable>
        )}
      </div>
    </>
  )
}

/** «PLA_SR_O4_1_26/28» sí; «toyota» o «transportes andinos» no: solo lo primero se propone como código nuevo. */
const pareceCodigo = (texto: string) => /\d/.test(texto) && !/\s/.test(texto)

/**
 * Primero las OT abiertas, en el orden en que entraron; después los códigos
 * cuya OT ya cerró, la más nueva primero; al final los que no tienen OT, con
 * lo que Diseño movió hace poco arriba (como venían).
 */
function ordenarPorIngresoDeOt(filas: Fila[]): Fila[] {
  const grupo = (f: Fila) => (f.ot === null ? 2 : f.ot.abierta ? 0 : 1)
  const ingreso = (f: Fila) => f.ot?.fecha_registro ?? ''
  return filas
    .map((f, i) => ({ f, i }))
    .sort((a, b) => {
      const g = grupo(a.f) - grupo(b.f)
      if (g !== 0) return g
      if (grupo(a.f) === 0) return ingreso(a.f).localeCompare(ingreso(b.f)) || (a.f.ot?.numero ?? '').localeCompare(b.f.ot?.numero ?? '')
      if (grupo(a.f) === 1) return ingreso(b.f).localeCompare(ingreso(a.f))
      return a.i - b.i
    })
    .map(({ f }) => f)
}

/**
 * La fila se nombra como en «Unidades en taller»: la OT con su estado, y debajo
 * la unidad y el cliente. El código va al lado, que es por donde se busca.
 */
function Nombre({ c, veOt }: { c: Fila; veOt: boolean }) {
  if (!c.ot) {
    return (
      <div className="min-w-0">
        <p className="font-mono font-semibold break-all text-texto">{c.codigo}</p>
        <p className="text-xs text-texto-suave">
          {c.unidad && veOt ? `${c.unidad} · ` : c.unidad}
          {veOt && <span className="text-texto-tenue">Sin OT todavía</span>}
        </p>
      </div>
    )
  }
  const estado = definir(ESTADO_OT, c.ot.estado)
  // Sin placa ni nombre, la unidad se llama por su código, que ya va arriba.
  const unidad = c.ot.unidad ? nombreDeUnidadOCodigo(c.ot.unidad, c.codigo) : null
  const conUnidad = unidad !== null && unidad !== c.codigo
  return (
    <div className="min-w-0 space-y-0.5">
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold tabular text-texto">OT {c.ot.numero}</span>
        <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
        <span className="font-mono text-xs break-all text-texto-suave">{c.codigo}</span>
      </p>
      <p className="line-clamp-2 text-xs text-texto-suave sm:line-clamp-1">
        {conUnidad && (
          <span className={nombreVaTenue(c.ot.unidad, c.codigo) ? 'text-texto-tenue' : 'text-texto'}>
            {unidad}
            {(c.ot.cliente || c.ot.cliente_id === null) && ' · '}
          </span>
        )}
        {c.ot.cliente ?? (c.ot.cliente_id === null ? <span className="text-aviso">Sin cliente todavía</span> : null)}
      </p>
    </div>
  )
}

function Resumen({ c, vista, faltaPlano }: {
  c: Fila
  vista: VistaDiseno
  /** Si un área todavía espera su plano, o no se pudo saber: los cargados llegaron, pero «todos» no se afirma. */
  faltaPlano: boolean
}) {
  if (vista === 'dxf') {
    return c.dxf === 0 ? (
      <span className="text-xs text-texto-suave">Sin DXF</span>
    ) : (
      <span className="text-xs text-texto">
        {c.dxf} {c.dxf === 1 ? 'archivo' : 'archivos'}
      </span>
    )
  }
  if (vista === 'planos') {
    if (c.planos === 0) return <span className="text-xs text-texto-suave">Sin planos</span>
    return (
      <span className="flex flex-wrap items-center gap-2 text-xs text-texto">
        {c.planos} {c.planos === 1 ? 'plano' : 'planos'}
        {c.planos_por_recibir > 0 ? (
          <Insignia tono="aviso">{c.planos_por_recibir} por recibir</Insignia>
        ) : faltaPlano ? (
          <Insignia>{c.planos === 1 ? 'Recibido' : 'Recibidos'}</Insignia>
        ) : (
          <Insignia tono="exito">Todos recibidos</Insignia>
        )}
      </span>
    )
  }
  if (vista === 'materiales') {
    return (
      <span className="text-xs text-texto">
        {c.materiales === 0 ? <span className="text-texto-suave">Sin lista</span> : `${c.materiales} ${c.materiales === 1 ? 'material' : 'materiales'} en la lista`}
      </span>
    )
  }
  if (c.etapas === 0) return <span className="text-xs text-texto-suave">Sin etapas</span>
  return (
    <span className="flex flex-col items-start gap-1 text-xs text-texto sm:items-end">
      <span>
        {c.etapas_terminadas} de {c.etapas} {c.etapas === 1 ? 'terminada' : 'terminadas'}{' '}
        <span className="tabular text-texto-suave">({porcentaje(parteDe(c.etapas_terminadas, c.etapas))})</span>
        {c.etapas_vencidas > 0 && (
          <>
            {' '}
            <Insignia tono="peligro">
              {c.etapas_vencidas} {c.etapas_vencidas === 1 ? 'vencida' : 'vencidas'}
            </Insignia>
          </>
        )}
      </span>
      {c.etapa_actual && (
        <span className="text-texto-suave">
          Ahora: {c.etapa_actual}
          {c.etapa_actual_area && ` (${c.etapa_actual_area})`}
          {c.etapa_actual_fin && ` · hasta el ${fecha(c.etapa_actual_fin)}`}
        </span>
      )}
    </span>
  )
}
