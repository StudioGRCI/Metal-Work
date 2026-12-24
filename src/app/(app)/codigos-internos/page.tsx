import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { LineaDeDiseno } from '@/components/codigo-interno/linea-diseno'
import { LineaLoQueDebeDiseno } from '@/components/codigo-interno/lo-que-debe-diseno'
import { AvisoSinImagenes, MiniaturaDelCodigo } from '@/components/codigo-interno/miniatura-del-codigo'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { DETRAS_DE_MAS } from '@/components/ui/detras-de-mas'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PorcentajeYCosto } from '@/components/ui/porcentaje-y-costo'
import { Progreso } from '@/components/ui/progreso'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { TarjetaConMas } from '@/components/ui/tarjeta-con-mas'
import { leerListaDeCodigos, sumarCodigosDeDiseno, type AvanceDeCodigo, type ResumenCodigo } from '@/lib/datos/codigos-internos'
import type { CodigoDeDiseno } from '@/lib/datos/diseno-codigos'
import { imagenesDeCodigos } from '@/lib/datos/imagenes-de-codigo'
import { loQueDebeDiseno } from '@/lib/datos/lo-que-debe-diseno'
import { planoMasUrgente, type LoQueDebeDiseno } from '@/lib/dominio/lo-que-debe-diseno'
import {
  CODIGO_TODOS_LOS_ACTIVOS,
  costoDelCodigo,
  dondeAparece,
  enlaceCodigo,
  esCodigoDeOt,
  faltaElPrecio,
  llaveParecido,
  lugaresDelCodigo,
  montoMixto,
  esUnidadDeDiseno,
  noEsUnidad,
  origenDelAvance,
  parecidos,
} from '@/lib/dominio/codigos-internos'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { dondeVanLasCompras } from '@/lib/dominio/compras-del-codigo'
import { margenDelCodigo } from '@/lib/dominio/margen-del-cierre'
import { horasCortas } from '@/lib/dominio/rrhh'
import { cantidad, fecha, moneda, parteDe, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Códigos internos' }

const tieneCosto = (c: ResumenCodigo) => {
  const costo = costoDelCodigo(c)
  return costo.pen + costo.usd > 0
}
const porCompletar = (c: ResumenCodigo) =>
  c.horas_sin_costo > 0 || c.materiales_sin_precio > 0 || c.compras_sin_precio > 0 || c.lineas_sin_cambio > 0

/**
 * Cuántos códigos se pintan por página. Con mil códigos la lista tardaba medio
 * minuto en pintarse, aunque la base respondía en milisegundos.
 */
const POR_PAGINA = 50

/**
 * Abierto o cerrado según el costeo: Gerencia lo cierra al entregar la unidad.
 * De entrada salen los abiertos (pedido de DKS, 2026-10-20).
 */
const ESTADOS: Record<string, (c: ResumenCodigo) => boolean> = {
  cerrados: (c) => c.cierre !== null,
  todos: () => true,
}
const abierto = (c: ResumenCodigo) => c.cierre === null

/**
 * Un código escrito en un requerimiento, una salida o un subcontrato que no lleva
 * ninguna unidad ni ninguna OT: o la unidad está por registrar, o está mal
 * escrito. Su costo no llega a ninguna OT y nadie lo tenía como pendiente
 * (supervisión del 23/12/2026). El «OT N» es el de una garantía o un
 * mantenimiento, no el de una unidad.
 */
const sinUnidad = (c: ResumenCodigo, d: CodigoDeDiseno | undefined) =>
  c.unidades === 0 &&
  c.ordenes === 0 &&
  esUnidadDeDiseno(c.codigo) &&
  !esCodigoDeOt(c.codigo) &&
  // Anular el documento es la forma de arreglar un código mal escrito: lo que solo quedó ahí ya no espera a nadie.
  (lugaresDelCodigo(c, d).length > 0 || tieneCosto(c))

/**
 * Los filtros de la lista. «Parecidos» es lo que Gerencia tiene que verificar a
 * mano. «Sin nada de Diseño» junta lo que cada fila dice con sus cinco puntos
 * vacíos (antes del plan 6.1, «Diseño todavía no cargó planos ni etapas»):
 * repetido en casi todas dejaba de avisar (hallazgo 4 del plan de orden y
 * diseño; entrega 5).
 */
const FILTROS: Record<string, (c: ResumenCodigo, parecido: boolean, diseno: CodigoDeDiseno | undefined) => boolean> = {
  reportes: (c) => c.reportes > 0,
  costo: (c) => tieneCosto(c),
  parecidos: (_, parecido) => parecido,
  'por-completar': (c) => porCompletar(c),
  'sin-unidad': (c, _, d) => sinUnidad(c, d),
  'sin-diseno': (c, _, d) => esUnidadDeDiseno(c.codigo) && (!d || d.planos + d.etapas + d.materiales === 0),
}

export default async function PaginaCodigosInternos({ searchParams }: PageProps<'/codigos-internos'>) {
  const perfil = await exigirPermiso('codigos_internos.ver')
  const verMargen = puede(perfil, 'cotizaciones.ver_pdf_comercial')
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q.trim() : ''
  const filtro = typeof params.ver === 'string' && Object.hasOwn(FILTROS, params.ver) ? params.ver : null
  const estado = typeof params.costeo === 'string' && Object.hasOwn(ESTADOS, params.costeo) ? params.costeo : null

  const { codigos: conDocumentos, diseno: deDiseno, avances } = await leerListaDeCodigos()
  // Un código puede tener planos o etapas antes que cualquier documento.
  const todos = sumarCodigosDeDiseno(conDocumentos, deDiseno)
  const diseno = new Map(deDiseno.map((d) => [d.codigo, d]))
  // Los parecidos se buscan entre todos, no solo entre los que deja la búsqueda.
  const parecidosDe = parecidos(todos.map((c) => c.codigo))
  const llave = llaveParecido(q)
  // También por la placa y el vehículo que muestra cada fila.
  const palabras = palabrasDeBusqueda(q)
  const buscados = q
    ? todos.filter((c) => c.codigo.includes(q.toUpperCase()) || (llave && llaveParecido(c.codigo).includes(llave)) || coincide(palabras, [c.codigo, diseno.get(c.codigo)?.unidad]))
    : todos
  const enEstado = buscados.filter(estado ? ESTADOS[estado] : abierto)
  const cumple = (clave: string) => (c: ResumenCodigo) => FILTROS[clave](c, parecidosDe.has(c.codigo), diseno.get(c.codigo))
  const cuantos = (clave: string) => enEstado.filter(cumple(clave)).length
  const codigos = filtro ? enEstado.filter(cumple(filtro)) : enEstado
  const paginas = Math.max(1, Math.ceil(codigos.length / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Math.trunc(Number(params.pagina)) || 1), paginas)
  const mostrar = codigos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  // Lo que Diseño le debe a cada unidad de esta página (plan 6.1), en lectura.
  // Si no se puede leer, cada fila lo dice y la lista sigue. Y la imagen de su
  // diseño, que pone el Tramitador.
  const deUnidad = mostrar.filter((c) => esUnidadDeDiseno(c.codigo)).map((c) => c.codigo)
  const [debe, imagenes] = await Promise.all([
    loQueDebeDiseno(deUnidad).catch((e: unknown) => {
      console.error('[codigos-internos] lo que debe Diseño:', e)
      return null
    }),
    imagenesDeCodigos(deUnidad).catch((e: unknown) => {
      console.error('[codigos-internos] las imágenes:', e)
      return null
    }),
  ])
  // Con pocas, el hueco de las demás se leía como algo que falta: se guarda cuando la mitad ya la tiene.
  const conHueco = mostrar.filter((c) => imagenes?.has(c.codigo)).length * 2 >= mostrar.length
  const cerrados = buscados.filter(ESTADOS.cerrados).length
  // El «Todos» del segundo grupo es de lo elegido en el primero: dicho a secas se leía como todos los códigos.
  const todosDelEstado = estado === 'cerrados' ? 'Todos los cerrados' : estado === 'todos' ? 'Todos' : 'Todos los abiertos'

  const costo = codigos.reduce((n, c) => n + costoDelCodigo(c).pen, 0)
  const dolares = codigos.reduce((n, c) => n + costoDelCodigo(c).usd, 0)
  const horas = codigos.reduce((n, c) => n + c.horas, 0)

  const sinBuscarNiFiltrar = !q && !filtro
  const vacio =
    todos.length === 0
      ? {
          titulo: 'Todavía no hay códigos internos',
          texto: 'Aparecen aquí apenas un requerimiento, una salida del almacén, un reporte diario o una carga de horas lleva uno.',
        }
      : sinBuscarNiFiltrar && estado === 'cerrados'
        ? { titulo: 'Ningún código con el costeo cerrado', texto: 'Gerencia lo cierra en el detalle del código, con «Cerrar el costeo», al entregar la unidad.' }
        : sinBuscarNiFiltrar && !estado
          ? { titulo: 'Ningún código abierto', texto: 'Todos los códigos tienen el costeo cerrado. Los ves en «Costeo cerrado».' }
          : {
              titulo: 'Ningún código con esta búsqueda o filtro',
              texto:
                !estado && cerrados > 0
                  ? `Mira en «Costeo cerrado» (${cantidad(cerrados)}), borra la búsqueda con «Limpiar» o quita el filtro con «${todosDelEstado}».`
                  : `Borra la búsqueda con «Limpiar» o quita el filtro con «${todosDelEstado}».`,
            }

  return (
    <>
      <EncabezadoPagina
        titulo="Códigos internos"
        ayuda="Cada código interno con cómo va, lo que lleva costado y lo que deja de margen. De entrada salen los abiertos: el código cuyo costeo cerró Gerencia al entregar la unidad está en «Costeo cerrado»."
        migas={[{ titulo: 'Códigos internos' }]}
      />

      {/* 20 px entre los bloques y 12 entre el buscador, los filtros y la cuenta
          (la escala de la skill diseno). */}
      <div className="space-y-5">
        <div className="space-y-3">
          <BuscadorSimple ruta="/codigos-internos" etiqueta="Buscar código interno" marcador="Código, placa o vehículo" />
          <PastillaFiltro
            ruta="/codigos-internos"
            clave="costeo"
            params={params}
            activo={estado}
            etiqueta="Abiertos o con el costeo cerrado"
            opciones={[
              { valor: null, etiqueta: `Abiertos (${cantidad(buscados.length - cerrados)})` },
              { valor: 'cerrados', etiqueta: `Costeo cerrado (${cantidad(cerrados)})` },
              { valor: 'todos', etiqueta: `Abiertos y cerrados (${cantidad(buscados.length)})` },
            ]}
          />
          <PastillaFiltro
            ruta="/codigos-internos"
            clave="ver"
            params={params}
            activo={filtro}
            etiqueta="Qué códigos mostrar"
            opciones={[
              { valor: null, etiqueta: `${todosDelEstado} (${cantidad(enEstado.length)})` },
              { valor: 'reportes', etiqueta: `Con reporte diario (${cantidad(cuantos('reportes'))})` },
              { valor: 'costo', etiqueta: `Con costo (${cantidad(cuantos('costo'))})` },
              { valor: 'parecidos', etiqueta: `Parecidos a otro (${cantidad(cuantos('parecidos'))})` },
              { valor: 'por-completar', etiqueta: `Sin precio, sin costo o sin cambio (${cantidad(cuantos('por-completar'))})` },
              { valor: 'sin-unidad', etiqueta: `Sin unidad registrada (${cantidad(cuantos('sin-unidad'))})` },
              { valor: 'sin-diseno', etiqueta: `Sin planos, materiales ni etapas (${cantidad(cuantos('sin-diseno'))})` },
            ]}
          />
          <p className="text-xs text-texto-suave">
            <span className="tabular">{cantidad(codigos.length)}</span> {codigos.length === 1 ? 'código' : 'códigos'} ·{' '}
            <span className="tabular">{moneda(costo)}</span>
            {dolares > 0 && (
              <>
                {' '}
                + <span className="tabular">{moneda(dolares, 'USD')}</span> sin tipo de cambio
              </>
            )}{' '}
            costados · <span className="tabular">{horasCortas(horas)}</span> de personal
          </p>
          {filtro === 'sin-unidad' && codigos.length > 0 && (
            <p className="text-sm text-texto" data-que-hacer-sin-unidad>
              Ninguna unidad ni OT lleva estos códigos: su costo queda suelto. Si la unidad existe, Administración le pone ese mismo código al cargar su OT o
              con «Editar OT», y todo se junta solo. Si está mal escrito, se corrige en su documento; la salida de almacén se devuelve en el kardex y se
              registra otra vez con el código correcto.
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
            {mostrar.map((c) => (
              <li key={c.codigo}>
                <FilaCodigo
                  codigo={c}
                  parecidos={parecidosDe.get(c.codigo) ?? []}
                  diseno={diseno.get(c.codigo)}
                  debe={debe === null ? null : debe.get(c.codigo)}
                  avance={avances.get(c.codigo)}
                  imagen={imagenes?.get(c.codigo)}
                  hueco={conHueco}
                  verMargen={verMargen}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Paginacion
        ruta="/codigos-internos"
        pagina={pagina}
        paginas={paginas}
        total={codigos.length}
        porPagina={POR_PAGINA}
        params={params}
      />

      {/* Lo que solo explica, al final: arriba empujaba la lista. */}
      <SeccionDesplegable titulo="Cómo se calcula" className="mt-5">
        <div className="space-y-2 text-sm text-texto-suave">
          <p>
            Aparece cada código que está en el sistema: reportes diarios, horas de RR. HH., salidas del almacén, requerimientos, compras,
            órdenes de servicio, subcontratos, unidades e ingresos a la planta.
          </p>
          <p>
            <strong className="text-texto">El avance</strong> sale de lo que arma Diseño. Si puso a cada plano el porcentaje de la unidad que
            representa, cada plano aporta ese porcentaje por lo que avanzó: lo último que reportó su área, o 100 % si la etapa de su área ya
            terminó. Lo que no se repartió en planos se mide por el promedio de las etapas, donde la terminada vale 100 % y la que no, el
            promedio de las actividades de su área que no son de un plano (el plano ya contó por su lado); si no hay etapas, por el promedio
            de las actividades del reporte diario que no son de un plano. Sin planos con porcentaje, el avance es el promedio de las etapas,
            con lo que su área reporta en el reporte diario; sin etapas, el promedio del último avance de cada trabajo del reporte diario,
            área por área. En el detalle de cada código, la pestaña Avance muestra cómo sale el suyo.
          </p>
          <p>
            <strong className="text-texto">El costo</strong> suma, en soles, la mano de obra con los recargos que pagó la planilla diaria, los
            materiales que salieron del almacén con la merma que Diseño evaluó en la OT, la mano de obra subcontratada (lo pactado con
            cada soldador u oficio que lleva Recursos Humanos, o lo facturado si se pasó o ya terminó), las órdenes de servicio aprobadas, los recibos por
            honorarios de los demás subcontratos, los gastos del mes, los gastos que Administración aprobó en la OT y los egresos de caja con el
            código. La orden de servicio en dólares pesa el monto en soles que guarda, el mismo de Compras y de Tesorería; lo demás que está en dólares pasa a soles con el tipo de cambio que Contabilidad registró para el día de cada línea. Las compras de
            Logística se muestran aparte y no se suman: lo comprado se cuenta cuando sale del almacén. Lo que un área compra para el código sí se
            suma, desde que Gerencia lo aprueba, porque no pasa por el almacén.
          </p>
          <p>
            <strong className="text-texto">El margen</strong> es la cotización aprobada sin IGV menos ese costo.
          </p>
        </div>
      </SeccionDesplegable>
    </>
  )
}

function FilaCodigo({
  codigo: c,
  parecidos,
  diseno,
  debe,
  avance,
  imagen,
  hueco,
  verMargen,
}: {
  codigo: ResumenCodigo
  parecidos: string[]
  diseno: CodigoDeDiseno | undefined
  /** `null`: no se pudo leer. */
  debe: LoQueDebeDiseno | undefined | null
  avance: AvanceDeCodigo | undefined
  imagen: { id: string } | undefined
  /** Las demás filas de la página tienen imagen: esta guarda su ancho en el monitor. */
  hueco: boolean
  /** Quien no ve el precio recibe todo margen vacío: no se le dice que se cerró sin él. */
  verMargen: boolean
}) {
  const costo = costoDelCodigo(c)
  const sinPrecio = faltaElPrecio(costo.pen + costo.usd, c.materiales_sin_precio + c.horas_sin_costo)
  const presupuesto = c.venta?.presupuesto_pen ?? null
  // Con el costeo cerrado, el margen que quedó congelado; el de hoy, solo si ya es otro.
  const margen = margenDelCodigo(
    { pct: c.venta?.margen_pct ?? null, pen: c.venta?.margen_pen ?? null },
    c.cierre && { pct: c.cierre.margen_pct, pen: c.cierre.margen_pen },
  )
  // Cada parte del costo con lo que pesa en el total en soles: se lee de un
  // vistazo qué se lleva la plata (DKS, 27/10/2026: porcentaje y costo).
  const partes = [
    {
      clave: 'mano-obra',
      etiqueta: 'Mano de obra propia',
      pen: c.mano_obra + c.recargo_extras,
      usd: 0,
      texto: faltaElPrecio(c.mano_obra + c.recargo_extras, c.horas_sin_costo, 'sin costo'),
      extra: c.horas > 0 ? horasCortas(c.horas) : null,
    },
    {
      clave: 'mano-obra-subcontratada',
      etiqueta: 'Mano de obra subcontratada',
      pen: c.mano_obra_subcontratada.pen,
      usd: c.mano_obra_subcontratada.usd,
      texto: null,
      extra: c.mano_obra_subcontratada.por_recibir > 0 ? 'con lo pactado sin recibo' : null,
    },
    {
      clave: 'materiales',
      etiqueta: 'Materiales',
      pen: c.materiales_pen + c.merma_pen,
      usd: c.materiales_usd + c.merma_usd,
      texto: faltaElPrecio(c.materiales_pen + c.materiales_usd, c.materiales_sin_precio, 'sin precio'),
      extra: c.merma_pen + c.merma_usd > 0 ? 'con su merma' : null,
    },
    { clave: 'servicios', etiqueta: 'Servicios', pen: c.servicios_pen, usd: c.servicios_usd, texto: null, extra: null },
    { clave: 'subcontratos', etiqueta: 'Otros subcontratos', pen: c.subcontratos_pen, usd: c.subcontratos_usd, texto: null, extra: null },
    {
      clave: 'gastos',
      etiqueta: 'Gastos y caja',
      pen: c.gastos_mes_pen + c.gastos_ot_pen + c.caja_pen + c.compras_area.pen,
      usd: c.gastos_mes_usd + c.gastos_ot_usd + c.caja_usd + c.compras_area.usd,
      texto: null,
      extra: c.compras_area.pen + c.compras_area.usd <= 0 ? null : c.compras_area.compras === 1 ? 'con lo que compró un área' : 'con lo que compraron las áreas',
    },
  ].filter((p) => p.pen > 0 || p.usd > 0 || p.texto !== null)

  const avisos =
    c.horas_sin_costo + c.materiales_sin_precio + c.servicios_por_aprobar + c.compras_area.por_aprobar + c.subcontratos_por_pagar + c.mano_obra_subcontratada.por_pagar + c.compras_sin_precio + c.lineas_sin_cambio > 0
  const conCompras = c.compras_pen > 0 || c.compras_usd > 0
  const conPartes = partes.length > 0 || conCompras || c.usd_al_cambio > 0
  // En el teléfono lo de Diseño espera a «Más», salvo cuando algo se está pasando o no se pudo leer.
  const atrasado = debe === null || (diseno?.etapas_vencidas ?? 0) + (diseno?.planos_por_recibir ?? 0) > 0 || Boolean(planoMasUrgente(debe?.compromisos ?? []))

  return (
    <TarjetaConMas de={c.codigo} data-codigo={c.codigo}>
      {/* El código, cómo va y cuánto cuesta: en columnas en el monitor, para
          comparar una fila con otra, y uno debajo del otro en el teléfono. */}
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-y-3 xl:grid-cols-[minmax(0,1fr)_17rem_18rem] xl:grid-rows-[auto_1fr] xl:gap-y-2">
        <div className="flex min-w-0 items-start gap-3 xl:row-span-2">
          <MiniaturaDelCodigo imagen={imagen} hueco={hueco} />
          <div className="min-w-0 space-y-1">
            <p className="pr-16 font-mono font-semibold break-all text-texto sm:pr-0">
              {/* El enlace cubre la tarjeta entera, y quien la escucha oye solo el código. */}
              <Link href={enlaceCodigo(c.codigo)} className="after:absolute after:inset-0 after:rounded-[var(--radius-base)] hover:text-acento">
                {c.codigo}
              </Link>
            </p>
            {diseno?.unidad && <p className="text-xs text-texto">{diseno.unidad}</p>}
            <p className={cn('text-xs text-texto-suave', DETRAS_DE_MAS)}>{dondeAparece(c, diseno)}</p>
            {parecidos.length > 0 && (
              <p className="text-xs text-aviso">
                Se escribe casi igual que <span className="font-mono">{parecidos.join(', ')}</span>: ¿es el mismo código?
              </p>
            )}
            {esUnidadDeDiseno(c.codigo) && (
              <div className={cn('space-y-1', !atrasado && DETRAS_DE_MAS)}>
                <LineaDeDiseno d={diseno} />
                <LineaLoQueDebeDiseno d={debe} conFecha />
              </div>
            )}
          </div>
        </div>

        {noEsUnidad(c.codigo) ? (
          <p className={cn('text-xs text-texto-suave sm:order-1 sm:col-span-2 xl:order-none xl:col-span-1', DETRAS_DE_MAS)}>{origenDelAvance(c.codigo, avance)}.</p>
        ) : (
          // Entre 640 y 1 279 px la frase y la barra van en un renglón: uno debajo del otro, cada fila crecía 40 px.
          <div
            className="space-y-1 text-xs sm:order-1 sm:col-span-2 sm:grid sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center sm:gap-x-4 sm:space-y-0 xl:order-none xl:col-span-1 xl:block xl:space-y-1"
            data-avance={avance?.avance ?? 0}
          >
            {/* Solo el %: con los soles al lado se leía como un segundo costo (auditoría 27/10/2026); en plata va en el detalle. */}
            <div className="flex items-center gap-2">
              {/* En el teléfono la frase de abajo espera a «Más»: sin su nombre, la barra no decía de qué era. */}
              <span aria-hidden className="shrink-0 text-texto-suave sm:hidden">Avance</span>
              <Progreso valor={avance?.avance ?? 0} mostrarValor className="min-w-0 flex-1" etiqueta={`Avance de ${c.codigo}`} />
            </div>
            <p className={cn(avance ? 'text-texto' : 'text-texto-suave', DETRAS_DE_MAS)}>
              {origenDelAvance(c.codigo, avance)}
              {c.ultimo_reporte && <span className="text-texto-suave"> · último reporte el {fecha(c.ultimo_reporte)}</span>}
            </p>
          </div>
        )}

        {/* Las tres cifras del código, cada una en sus dos unidades. */}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 gap-y-1 text-xs sm:justify-items-end sm:text-right">
          <dt className="text-texto-suave">Costo hasta hoy</dt>
          <dd className="tabular font-semibold text-texto">
            {sinPrecio ?? (
              <>
                {moneda(costo.pen)}
                {presupuesto !== null && c.venta?.consumido_pct !== null && c.venta?.consumido_pct !== undefined && (
                  <span
                    className={`font-normal ${c.venta.semaforo === 'EXCEDIDO' ? 'text-peligro' : c.venta.semaforo === 'AJUSTADO' ? 'text-aviso' : 'text-texto-suave'}`}
                    data-consumido={c.venta.consumido_pct}
                  >
                    {' '}
                    · {porcentaje(c.venta.consumido_pct)} del presupuesto
                  </span>
                )}
              </>
            )}
            {costo.usd > 0 && <span className="block font-normal text-texto">+ {moneda(costo.usd, 'USD')} sin cambio</span>}
          </dd>
          {(margen.pct !== null || (margen.alCierre && verMargen)) && (
            <>
              <dt className="text-texto-suave">{margen.alCierre ? 'Margen al cierre' : 'Margen a hoy'}</dt>
              <dd data-margen={margen.pct ?? 'sin-margen'}>
                {margen.pct === null ? (
                  <span className="text-texto-suave">Se cerró sin margen</span>
                ) : (
                  <>
                    <PorcentajeYCosto porcentaje={margen.pct} costo={margen.pen} decimales={1} tono={margen.pct < 0 ? 'text-peligro' : 'text-texto'} />
                    <span className="sr-only">, sobre la venta sin IGV</span>
                  </>
                )}
                {margen.hoy && (
                  <span className="tabular block text-texto-suave" data-margen-hoy={margen.hoy.pct}>
                    hoy sería {porcentaje(margen.hoy.pct, 1)}
                  </span>
                )}
              </dd>
            </>
          )}
          {presupuesto !== null && (
            <>
              <dt className="text-texto-suave">Presupuesto</dt>
              <dd className="tabular text-texto" data-presupuesto={presupuesto}>
                {moneda(presupuesto)}
                {c.venta?.presupuesto_fijado && <span className="text-texto-suave"> · fijado en la OT</span>}
              </dd>
            </>
          )}
          {c.cierre && (
            <>
              <dt className="text-texto-suave">
                <Insignia tono="exito">Costeo cerrado</Insignia>
              </dt>
              {/* Lo congelado al entregar; si después entró algo, el costo de arriba ya no es el mismo. */}
              <dd className="tabular text-texto-suave" data-cerrado={c.cierre.costo_pen}>
                en {moneda(c.cierre.costo_pen)} el {fecha(c.cierre.cerrado_en)}
              </dd>
            </>
          )}
        </dl>

        {/* En qué se fue el costo y lo que le falta, en el mismo renglón. */}
        {(conPartes || avisos) && (
          <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-texto-suave sm:order-2 sm:col-span-2 xl:order-none', !avisos && DETRAS_DE_MAS)}>
            {conPartes && (
              <p className={cn('contents max-sm:flex max-sm:w-full max-sm:flex-col max-sm:gap-1', DETRAS_DE_MAS)}>
                {partes.map((p) => {
                  // Con dólares en la parte, su % contra el total al cambio saldría corto: no se dice.
                  const parte = p.texto === null && p.usd <= 0 ? parteDe(p.pen, costo.pen) : null
                  return (
                    <span key={p.clave} data-costo-parte={p.clave}>
                      {p.etiqueta}{' '}
                      <span className="tabular text-texto">{p.texto ?? montoMixto(p.pen, p.usd)}</span>
                      {parte !== null && costo.pen > 0 && <span className="tabular"> · {porcentaje(parte)}</span>}
                      {p.extra && <span className="tabular"> ({p.extra})</span>}
                    </span>
                  )
                })}
                {c.usd_al_cambio > 0 && (
                  <span>
                    Los <span className="tabular">{moneda(c.usd_al_cambio, 'USD')}</span> suman{' '}
                    <span className="tabular text-texto">{moneda(c.usd_en_soles)}</span> al cambio
                  </span>
                )}
                {conCompras && (
                  <span>
                    Compras <span className="tabular">{moneda(c.compras_pen)}</span>
                    {c.compras_usd > 0 && <span className="tabular"> + {moneda(c.compras_usd, 'USD')}</span>} sin IGV,{' '}
                    {/* Lo que compró un área y Gerencia aprobó ya está en «Gastos y caja»; lo demás, cuando sale del almacén o se apruebe. */}
                    <span className="tabular" data-donde-van-las-compras>
                      {dondeVanLasCompras({
                        compras: c.compras,
                        importe: { pen: c.compras_pen, usd: c.compras_usd },
                        area: { ...c.compras_area, monto: montoMixto(c.compras_area.pen, c.compras_area.usd) },
                        seReparte: c.codigo === CODIGO_TODOS_LOS_ACTIVOS,
                      })}
                    </span>
                  </span>
                )}
              </p>
            )}
            {avisos && (
              <p className="contents">
                {c.horas_sin_costo > 0 && <Insignia tono="aviso">{horasCortas(c.horas_sin_costo)} sin costo</Insignia>}
                {c.materiales_sin_precio > 0 && (
                  <Insignia tono="aviso">
                    {c.materiales_sin_precio} {c.materiales_sin_precio === 1 ? 'salida sin precio' : 'salidas sin precio'}
                  </Insignia>
                )}
                {c.servicios_por_aprobar > 0 && (
                  <Insignia tono="aviso">
                    {c.servicios_por_aprobar} OS por aprobar
                  </Insignia>
                )}
                {c.compras_area.por_aprobar > 0 && (
                  <Insignia tono="aviso">
                    {c.compras_area.por_aprobar} OC de {c.compras_area.por_aprobar === 1 ? 'un área' : 'áreas'} por aprobar
                  </Insignia>
                )}
                {c.subcontratos_por_pagar + c.mano_obra_subcontratada.por_pagar > 0 && (
                  <Insignia tono="aviso">
                    {c.subcontratos_por_pagar + c.mano_obra_subcontratada.por_pagar} RxH por pagar
                  </Insignia>
                )}
                {c.compras_sin_precio > 0 && (
                  <Insignia tono="aviso">
                    {c.compras_sin_precio} {c.compras_sin_precio === 1 ? 'línea de OC sin precio' : 'líneas de OC sin precio'}
                  </Insignia>
                )}
                {c.lineas_sin_cambio > 0 && <Insignia tono="aviso">Dólares sin tipo de cambio</Insignia>}
              </p>
            )}
          </div>
        )}
      </div>
    </TarjetaConMas>
  )
}
