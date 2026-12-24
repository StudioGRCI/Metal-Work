import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Vistas } from '@/components/estructura/vistas'
import { FiltrosPlegables } from '@/components/ui/filtros-plegables'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { correccionesDe } from '@/lib/datos/correcciones'
import { conformidadDeRequerimientos } from '@/lib/datos/conformidad'
import { metradoDeRequerimientos } from '@/lib/datos/metrado-rq'
import { recorridoDeRequerimientos } from '@/lib/datos/recorrido'
import { pasosSinEsperar } from '@/lib/datos/reglas-entre-areas'
import { REGLAS_DE_MATERIALES } from '@/lib/dominio/seguir-sin-esperar'
import { PERMISO_OTS_DE_MANTENIMIENTO } from '@/lib/dominio/mantenimiento'
import { esperaSuSustento, pedidoPorUnArea } from '@/lib/dominio/metrado-rq'
import { esFiltroDePlazo, fechasDelFiltro, FILTROS_DE_PLAZO, type FiltroDePlazo } from '@/lib/dominio/plazo-rq'
import { describirRecorridoDelRequerimiento } from '@/lib/dominio/recorrido'
import { areasQuePiden, cargarRequerimientos, catalogosDelRequerimiento, contarRequerimientosAbiertos } from '@/lib/datos/requerimientos'
import { normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { CODIGO_DEL_GASTO_OPERATIVO, tieneParaRecoger, TIPO_REQUERIMIENTO, type TipoRequerimiento } from '@/lib/dominio/requerimientos'
import { hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { esUuid } from '@/lib/utils'

import { pideMaterialPorOt } from '@/lib/dominio/acceso-orden'
import { paginaPedida } from '@/lib/dominio/paginas'

import { AvisoDelPedido } from './controles'
import { OrdenesParaPedir, PedidosDeLaOt } from './por-ot'
import { NuevoRequerimiento } from './formulario'
import { ResumenDeRequerimientos, TarjetaRequerimiento, tieneNotaAbierta } from './tarjeta'

export const metadata = { title: 'Requerimientos' }

// Planta y oficina son dos apartados, cada uno con su título (pedido 22 de
// Administración, entrega 3): el de operación es el de la planta.
const VISTAS = [
  { valor: 'todos', titulo: 'Todos' },
  { valor: 'OPERACION', titulo: 'Planta' },
  { valor: 'ADMINISTRACION', titulo: 'Oficina' },
] as const

const TITULO_DE_LA_VISTA = { todos: 'Requerimientos', OPERACION: 'Requerimientos de planta', ADMINISTRACION: 'Requerimientos de oficina' } as const

export default async function PaginaRequerimientos({ searchParams }: PageProps<'/requerimientos'>) {
  const perfil = await exigirPermiso([
    'requerimientos.emitir',
    'requerimientos.administracion',
    'requerimientos.area',
    'requerimientos.ver',
    'compras.crear',
    'almacen.recibir',
  ])
  // Cada requerimiento lo lleva su dueño: el de operación, Requerimientos; el
  // de Administración, la administradora (migración 20261015162000). El
  // supervisor registra el de operación de su propia área (20261120300000).
  const soloSuArea = !puede(perfil, 'requerimientos.emitir') && puede(perfil, 'requerimientos.area')
  const pideSuArea = soloSuArea && perfil.area_id !== null
  // Mantenimiento pide por el N.º de la OT de mantenimiento, no por unidad de
  // fabricación (plan «Las demás áreas», A.3): su primera pestaña es su lista
  // de OT, y aquí ve solo lo de su área.
  const porOt = pideSuArea && puede(perfil, PERMISO_OTS_DE_MANTENIMIENTO)
  const tipos: TipoRequerimiento[] = [
    ...(puede(perfil, 'requerimientos.emitir') || pideSuArea ? (['OPERACION'] as const) : []),
    ...(puede(perfil, 'requerimientos.administracion') ? (['ADMINISTRACION'] as const) : []),
  ]
  const emite = tipos.length > 0
  // Requerimientos valida el pedido de cada área antes de que pase a Almacén (migración 20261201100000).
  const valida = puede(perfil, 'requerimientos.validar')
  // Quien da el visto a lo que se pasa del metrado (Requerimientos, migración 20261203400000).
  const autoriza = puede(perfil, 'requerimientos.autorizar_metrado')
  // Quien lleva uno solo abre en el suyo; los demás, en todos.
  const params = await searchParams
  // El colaborador de Diseño pide por OT y no ve el trayecto del RQ: la lista de
  // OT, o lo pedido para una. Lo que espera su sustento va arriba de las dos,
  // con «Escribir el sustento»; un enlace viejo (`?rq=`, `?ver=sustentar`,
  // `?codigo=`) abre la lista de OT con ese aviso.
  if (pideMaterialPorOt(perfil)) {
    if (typeof params.ot === 'string' && esUuid(params.ot)) return <PedidosDeLaOt ordenId={params.ot} usuarioId={perfil.id} />
    return (
      <OrdenesParaPedir
        busqueda={typeof params.q === 'string' && params.q.trim() ? params.q.trim().slice(0, 120) : undefined}
        pagina={paginaPedida(params.pagina)}
        usuarioId={perfil.id}
      />
    )
  }
  const pedida = VISTAS.find((v) => v.valor === params.tipo)?.valor
  const vista = pedida ?? (tipos.length === 1 ? tipos[0] : 'todos')
  // `?rq=` muestra un solo RQ: es el enlace con que Adquisiciones abre el RQ de cada OC.
  const soloUno = typeof params.rq === 'string' && esUuid(params.rq) ? params.rq : undefined
  // `?codigo=` muestra los RQ de un código interno: el que se presiona en cada fila.
  const codigo = typeof params.codigo === 'string' && params.codigo.trim().length >= 2 ? params.codigo.trim().slice(0, 60) : undefined
  // Con PLANTA, `?gasto=area` deja el gasto operativo del área y `?gasto=antes`
  // los de PLANTA de antes de esa opción: la tarjeta de «RQ por unidad» los separa.
  const gasto = codigo && normalizarCodigo(codigo) === CODIGO_DEL_GASTO_OPERATIVO && (params.gasto === 'area' || params.gasto === 'antes')
    ? params.gasto
    : undefined
  // El supervisor de área ve primero los RQ de su área, como en su dashboard;
  // `?area=todas` muestra los de todas. Los de Administración no son de ningún taller.
  // Mantenimiento, lo mismo, sin «Todas las áreas»: las demás no son lo suyo.
  const supervisaArea = (perfil.rol.codigo === 'SUPERVISOR' || porOt) && perfil.area_id !== null
  const deSuArea = supervisaArea && (porOt || params.area !== 'todas') ? (perfil.area_id ?? undefined) : undefined
  // El buscador de la lista: por el área que pidió (`?del=`) y por parte del
  // código interno (`?buscar=`), para hallar el gasto de oficina de un área o
  // de un código (pedido 23 de Administración). El supervisor ya tiene sus pestañas de área.
  const delArea = !supervisaArea && typeof params.del === 'string' && esUuid(params.del) ? params.del : undefined
  const buscar = typeof params.buscar === 'string' && params.buscar.trim() ? params.buscar.trim().slice(0, 60) : undefined
  // `?plazo=` deja los RQ en camino que se necesitan de hoy al domingo, o los
  // vencidos (plan 3, entrega 3.1). Los pide a la base por su fecha, con los
  // demás filtros (tipo, área, código): con la lista de los 300 más nuevos los
  // vencidos más viejos quedaban fuera. No se suma a «para recoger» ni a «esperan
  // tu sustento»: son otra pregunta, y sus cifras no contarían lo que se ve.
  const plazo = !soloUno && esFiltroDePlazo(params.plazo) ? params.plazo : null
  const hoy = hoyLima()
  // `?ver=validar` deja solo los pedidos que esperan a Requerimientos: el enlace
  // del pendiente y de la cifra del inicio. Se piden aparte, sin el tope de la lista.
  const soloValidar = valida && !soloUno && !plazo && params.ver === 'validar'
  const filtrosDeLista = { tipo: supervisaArea || vista === 'todos' ? undefined : vista, area: deSuArea ?? delArea, codigo, buscar, paraElArea: gasto ? gasto === 'area' : undefined } as const
  const [requerimientos, catalogos, enPlazo, cuentasDePlazo, pedidosSinPasar, areasDelBuscador, sinValidacion] = await Promise.all([
    cargarRequerimientos(soloUno ? { id: soloUno, conEntregado: true } : { ...filtrosDeLista, conEntregado: true }),
    // Quien valida necesita las áreas para completar el pedido del colaborador de Diseño.
    emite || valida ? catalogosDelRequerimiento() : Promise.resolve(null),
    plazo
      ? cargarRequerimientos({
          ...filtrosDeLista,
          soloAbiertos: true,
          conEntregado: true,
          necesitadoDesde: fechasDelFiltro(plazo, hoy).desde,
          necesitadoHasta: fechasDelFiltro(plazo, hoy).hasta,
        })
      : Promise.resolve(null),
    // Las cifras de las pastillas, contadas por la base con los mismos filtros.
    soloUno
      ? Promise.resolve(null)
      : Promise.all(
          (Object.keys(FILTROS_DE_PLAZO) as FiltroDePlazo[]).map(async (f) => {
            const { desde, hasta } = fechasDelFiltro(f, hoy)
            return [f, await contarRequerimientosAbiertos({ ...filtrosDeLista, necesitadoDesde: desde, necesitadoHasta: hasta })] as const
          }),
        ).then((cuentas) => new Map(cuentas)),
    valida && !soloUno ? cargarRequerimientos({ soloPedidos: true, conEntregado: true }) : Promise.resolve([]),
    !supervisaArea && !soloUno ? areasQuePiden() : Promise.resolve([]),
    // Los que Almacén revisó sin esperar tu validación (regla 15, entrega 4):
    // siguen por validar, aunque ya no sean pedidos. Sin poder leerlos, la lista
    // sigue con los pedidos; el aviso igual llega a «Entre áreas».
    valida ? pasosSinEsperar(REGLAS_DE_MATERIALES.pedidoSinValidar) : Promise.resolve(null),
  ])
  const validaDespues = sinValidacion ?? new Map<string, { motivo: string; puesto: string; cuando: string }>()
  const pedidosTardeLeidos =
    valida && !soloUno && validaDespues.size > 0
      ? await cargarRequerimientos({ ids: [...validaDespues.keys()].slice(0, 300), conEntregado: true }).catch((e: unknown) => {
          console.error('Requerimientos: no se pudieron leer los que Almacén revisó sin la validación.', e)
          return null
        })
      : []
  const pedidosTardeSinLeer = pedidosTardeLeidos === null
  const pedidosTarde = pedidosTardeLeidos ?? []
  // Primero lo que ya revisó Almacén sin esperar: es lo que más tiempo lleva.
  const pedidos = [...pedidosTarde.filter((r) => r.estado !== 'ANULADO'), ...pedidosSinPasar]
  // `?ver=recoger` deja solo los que tienen algo para recoger en Almacén: es la
  // cifra verde de arriba. Las cifras siguen contando todos.
  const soloRecoger = !soloUno && !plazo && params.ver === 'recoger'
  const recogen = soloValidar ? pedidos : (enPlazo ?? (soloRecoger ? requerimientos.filter(tieneParaRecoger) : requerimientos))
  // Cómo va cada insumo del RQ de Administración, de principio a fin (plan 8,
  // entrega 8.3), para quien lo lleva.
  const llevaElRqa = puede(perfil, 'requerimientos.administracion')
  const [correcciones, metrado, recorridos, conformidad] = await Promise.all([
    correccionesDe('REQUERIMIENTO', recogen.map((r) => r.id)),
    // De todos, no solo de los mostrados: las cifras de arriba y «esperan tu sustento» los cuentan.
    // Sin el metrado, la tarjeta sigue: solo no dice qué insumo se pasa, y arriba se avisa.
    metradoDeRequerimientos([...new Set([...requerimientos, ...(enPlazo ?? []), ...pedidos].map((r) => r.id))]).catch((e: unknown) => {
      console.error('Requerimientos: no se pudo leer el metrado de Diseño.', e)
      return null
    }),
    // Sin el recorrido, la tarjeta sigue con todo lo demás y lo dice en su lugar.
    recorridoDeRequerimientos(recogen.map((r) => r.id)).catch((e: unknown) => {
      console.error('Requerimientos: no se pudo leer el recorrido.', e)
      return null
    }),
    // Las salidas de cada insumo con su foto y lo que quien pidió anotó de ellas
    // (plan 2, entrega 2.2). Sin ellas, la tarjeta sigue y lo dice en su lugar.
    conformidadDeRequerimientos(recogen.map((r) => r.id)).catch((e: unknown) => {
      console.error('Requerimientos: no se pudieron leer las salidas.', e)
      return null
    }),
  ])
  // El supervisor pide para su área y nada más: el formulario no le ofrece otra.
  const areaFija = pideSuArea ? catalogos?.areas.find((a) => a.id === perfil.area_id && a.requerimiento === 'OPERACION') : undefined
  // Lo corrige, lo sustenta y lo anula quien lleva su tipo; el supervisor, solo los que registró él.
  const loLleva = (r: (typeof requerimientos)[number]) =>
    pideSuArea ? r.tipo === 'OPERACION' && r.creado_por === perfil.id : tipos.includes(r.tipo as TipoRequerimiento)
  // `?ver=sustentar` deja solo los que esperan el sustento de quien mira: es el
  // enlace del pendiente «se pasa del metrado y espera tu sustento».
  // El colaborador de Diseño no llega aquí: pide por OT y sustenta desde ahí (arriba).
  const esSuyo = loLleva
  // A quien da el visto no se le pide el sustento del pedido de un área (el que pasó por su validación):
  // lo escribe quien lo pidió, y él lo autoriza o no. Si no, dos puestos creerían que la tarea es suya, y el
  // mismo puesto escribiría el porqué de otra área y lo autorizaría. Los que registró su puesto, sí. ADMIN no cambia.
  const loSustenta = (r: (typeof requerimientos)[number]) =>
    esSuyo(r) && (!autoriza || perfil.rol.codigo === 'ADMIN' || r.creado_por === perfil.id || !pedidoPorUnArea(r))
  const porSustentar = metrado ? requerimientos.filter((r) => loSustenta(r) && esperaSuSustento(r, metrado)) : []
  // Los de esta lista que ya tienen su sustento y esperan el visto de quien mira.
  const esperanSuVisto =
    autoriza && metrado
      ? requerimientos.filter(
          (r) => r.estado !== 'ENTREGADO' && r.estado !== 'ANULADO' && r.lineas.some((l) => metrado.get(l.id)?.estado === 'POR_AUTORIZAR'),
        )
      : []
  const soloSustentar = !soloUno && !plazo && !soloRecoger && !soloValidar && params.ver === 'sustentar'
  const mostrados = soloSustentar ? porSustentar : recogen
  // La dirección de esta misma lista, sin el filtro de recoger ni el de la fecha: para quitarlos y para ponerlos.
  const filtros = new URLSearchParams()
  if (pedida) filtros.set('tipo', pedida)
  if (supervisaArea && !deSuArea) filtros.set('area', 'todas')
  if (codigo) filtros.set('codigo', codigo)
  if (gasto) filtros.set('gasto', gasto)
  if (delArea) filtros.set('del', delArea)
  if (buscar) filtros.set('buscar', buscar)
  const sinRecoger = `/requerimientos${filtros.size > 0 ? `?${filtros}` : ''}`
  filtros.set('ver', 'sustentar')
  const conSustentar = `/requerimientos?${filtros}`
  filtros.set('ver', 'recoger')
  const conRecoger = `/requerimientos?${filtros}`
  // Los pedidos son de operación y de cualquier código: su lista va sin la pestaña ni el código puestos.
  const conValidar = '/requerimientos?ver=validar'
  const verTodos = supervisaArea && !deSuArea ? '/requerimientos?area=todas' : '/requerimientos'
  // La lista del apartado sin lo buscado: para «Quitar la búsqueda».
  const sinBusqueda = `/requerimientos${pedida ? `?tipo=${pedida}` : ''}`
  const vacio = listaVacia({
    plazo,
    soloRecoger,
    soloSustentar,
    soloValidar,
    codigo,
    buscando: Boolean(delArea || buscar),
    sinBusqueda,
    deSuArea: Boolean(deSuArea),
    emite,
    pideSuArea,
    porOt,
    sinRecoger,
    verTodos,
  })
  const titulo = supervisaArea ? 'Requerimientos' : TITULO_DE_LA_VISTA[vista]
  // Las áreas del apartado que se mira: las de oficina en Oficina, las de planta en Planta.
  const areasDelApartado = areasDelBuscador.filter((a) => vista === 'todos' || a.requerimiento === vista)
  const areaBuscada = delArea ? areasDelBuscador.find((a) => a.id === delArea)?.nombre : undefined
  // El reporte es de un apartado: el de oficina y el de planta salen por separado (pedido 25).
  const reporteDe = !supervisaArea && !soloUno && vista !== 'todos' ? vista : null
  // Las pestañas y el «Ver todos» del código conservan la fecha elegida.
  const conPlazo = (href: string) => (plazo ? `${href}${href.includes('?') ? '&' : '?'}plazo=${plazo}` : href)
  // La pastilla de la fecha quita «para recoger» y «esperan tu sustento»: no se suman.
  const { ver: _ver, ...sinVer } = params
  const vencidos = cuentasDePlazo?.get('vencidos') ?? 0
  const porFecha = (
    <PastillaFiltro
      etiqueta="Por la fecha en que se necesita"
      ruta="/requerimientos"
      clave="plazo"
      params={sinVer}
      activo={plazo}
      opciones={[
        { valor: null, etiqueta: 'Cualquier fecha' },
        ...(Object.keys(FILTROS_DE_PLAZO) as FiltroDePlazo[]).map((f) => ({
          valor: f,
          etiqueta: cuentasDePlazo ? `${FILTROS_DE_PLAZO[f]} (${cuentasDePlazo.get(f) ?? 0})` : FILTROS_DE_PLAZO[f],
        })),
      ]}
    />
  )

  return (
    <>
      <EncabezadoPagina
        titulo={titulo}
        ayuda={
          porOt
            ? 'Lo que pidió tu área. Pide los materiales de cada OT de mantenimiento desde «Por OT», con su número ya puesto, o aquí con «Nuevo requerimiento». La barra de cada insumo dice cuánto ya puedes recoger en Almacén (verde), cuánto falta que traiga Logística y en qué va, y cuánto ya se entregó. Lo que pides le llega primero a Requerimientos, que lo valida y lo pasa a Almacén. Corriges y anulas solo los que registraste tú.'
            : pideSuArea
            ? 'Lo que pidió tu área, y con «Todas las áreas» lo de las demás. Registra el requerimiento de cada unidad desde «Por unidad», o aquí con «Nuevo requerimiento». La materia prima y los accesorios de una unidad se comparan con el metrado de Diseño de su código, si Diseño ya lo cargó: lo que se pasa necesita tu sustento y el visto de Requerimientos antes de que Almacén lo revise. Lo que pides le llega primero a Requerimientos, que lo valida y lo pasa a Almacén. La barra de cada insumo dice cuánto ya puedes recoger en Almacén (verde), cuánto falta que traiga Logística y en qué va, y cuánto ya se entregó. Corriges, sustentas y anulas solo los que registraste tú.'
            : emite
            ? (valida ? 'El requerimiento que registra un área (la supervisión, Mantenimiento, el colaborador de Diseño) te llega primero como pedido: valídalo para que pase a Almacén, corrígelo o recházalo con su motivo. ' : '') + `Lo que cada área necesita, con el código interno y su justificación. La materia prima y los accesorios de una unidad se comparan con el metrado de Diseño de su código, si Diseño ya lo cargó: lo que se pasa necesita su sustento y ${autoriza ? 'tu visto, que das en «Insumos por autorizar»,' : 'el visto de Requerimientos'} antes de que Almacén lo revise. Almacén lo revisa insumo por insumo: lo que tiene lo separa y solo lo que falta se compra. La barra de cada insumo dice cuánto ya se puede recoger en Almacén (verde) y cuánto falta que llegue. El «Avance %» de cada RQ es el promedio de las etapas de sus insumos, no lo recibido.`
            : supervisaArea
              ? 'Lo que pidió tu área, y con «Todas las áreas» lo de las demás. La barra de cada insumo dice cuánto ya puedes recoger en Almacén (verde), cuánto falta que traiga Logística y en qué va, y cuánto ya se entregó. El código interno muestra solo los RQ de esa unidad. El «Avance %» de cada RQ es el promedio de las etapas de sus insumos, no lo recibido.'
              : 'Los requerimientos de operación y de Administración. La barra de cada insumo dice cuánto ya se puede recoger en Almacén (verde), cuánto falta que llegue y en qué va, y cuánto ya se entregó. El «Avance %» de cada RQ es el promedio de las etapas de sus insumos, no lo recibido.'
        }
        migas={[{ titulo }]}
        acciones={
          // Sin un área que pida por el RQ de operación, el supervisor no tiene
          // para quién pedir: la base le rechazaría cualquier otra.
          catalogos && !(pideSuArea && !areaFija) && <NuevoRequerimiento {...catalogos} tipos={tipos} areaFija={areaFija} pasaPorRequerimientos={!valida} />
        }
      />

      {/* 20 px entre bloques, como dice la escala de la skill diseno (iban a 12).
          Las tarjetas de la lista siguen a 12: son filas de una misma lista. */}
      <div className="space-y-5">
      {valida && <AvisoDelPedido />}
      {valida && !soloUno && (sinValidacion === null || pedidosTardeSinLeer) && (
        <p role="status" className="text-sm text-aviso" data-sin-validacion-sin-leer>
          No se pudo leer qué pedidos revisó Almacén sin tu validación: igual te esperan en la pantalla Entre áreas. Vuelve a cargar la pantalla en un rato.
        </p>
      )}
      <Vistas
        etiqueta="Requerimiento"
        vistas={(supervisaArea
          ? [
              ...(porOt
                ? [{ clave: 'unidades', titulo: 'Por OT', href: '/mantenimiento', activa: false, descripcion: 'Las OT de mantenimiento, para pedir por cada una' }]
                : pideSuArea
                  ? [{ clave: 'unidades', titulo: 'Por unidad', href: '/requerimientos/unidades', activa: false, descripcion: 'Las unidades de tu área, para pedir por cada una' }]
                  : []),
              { clave: 'mia', titulo: 'De tu área', href: '/requerimientos', activa: Boolean(deSuArea), descripcion: undefined },
              ...(porOt
                ? []
                : [{ clave: 'todas', titulo: 'Todas las áreas', href: '/requerimientos?area=todas', activa: !deSuArea, descripcion: undefined }]),
            ]
          : VISTAS.map((v) => ({
              clave: v.valor,
              titulo: v.titulo,
              href: `/requerimientos?tipo=${v.valor}`,
              activa: vista === v.valor,
              descripcion: v.valor === 'todos' ? undefined : TIPO_REQUERIMIENTO[v.valor]?.descripcion,
            }))
        ).map((v) => ({
          ...v,
          href:
            v.clave === 'unidades'
              ? v.href
              : conPlazo(codigo ? `${v.href}${v.href.includes('?') ? '&' : '?'}codigo=${encodeURIComponent(codigo)}` : v.href),
          activa: !soloUno && v.activa,
          cuenta: !soloUno && v.activa ? mostrados.length : undefined,
        }))}
      />

      {!supervisaArea && !soloUno && !soloValidar && (
        <div className="space-y-3" data-buscador-rq>
          <BuscadorSimple ruta="/requerimientos" etiqueta="Buscar por código interno" marcador="Código: OFICINA, PLA_SR_04…" clave="buscar" />
          {(buscar || areaBuscada) && (
            <p className="text-sm text-texto-suave" data-busqueda-rq>
              Solo los {[areaBuscada ? `de ${areaBuscada}` : null, buscar ? `con el código que lleva «${buscar}»` : null].filter(Boolean).join(' y ')}.{' '}
              <Link href={conPlazo(sinBusqueda)} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                Quitar la búsqueda
              </Link>
            </p>
          )}
        </div>
      )}

      {!soloUno && codigo && (
        <p className="text-sm text-texto-suave">
          {gasto === 'area' ? (
            <>Solo el gasto operativo del área (<span className="font-mono text-texto">{codigo}</span>).{' '}</>
          ) : gasto === 'antes' ? (
            <>Solo los pedidos con <span className="font-mono text-texto">{codigo}</span> antes del 27/11: no son gasto operativo.{' '}</>
          ) : (
            <>Solo los del código interno <span className="font-mono text-texto">{codigo}</span>.{' '}</>
          )}
          <Link href={conPlazo(verTodos)} className="font-medium text-acento hover:underline">
            Ver todos
          </Link>
        </p>
      )}

      {soloUno && (
        <p className="text-sm text-texto-suave">
          {requerimientos.length === 1 ? `Solo el ${requerimientos[0].numero}.` : 'Ese requerimiento no está o no lo puedes ver.'}{' '}
          <Link href="/requerimientos" className="font-medium text-acento hover:underline">
            Ver todos
          </Link>
        </p>
      )}

      {metrado === null && requerimientos.length > 0 && (
        <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-metrado-sin-leer>
          No se pudo leer el metrado de Diseño: las tarjetas no dicen qué insumo se pasa ni cuál espera tu sustento. Vuelve a cargar la
          pantalla en un momento.
        </p>
      )}

      {!soloUno && !soloSustentar && porSustentar.length > 0 && (
        <p className="rounded-[var(--radius-base)] border border-peligro bg-peligro-suave px-3 py-2 text-sm text-texto" data-esperan-sustento>
          {porSustentar.length === 1
            ? `El ${porSustentar[0].numero} se pasa del metrado de Diseño y espera tu sustento.`
            : `${porSustentar.length} requerimientos se pasan del metrado de Diseño y esperan tu sustento.`}{' '}
          <Link href={conSustentar} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
            {porSustentar.length === 1 ? 'Ver solo ese' : 'Ver solo esos'}
          </Link>
        </p>
      )}

      {!soloUno && esperanSuVisto.length > 0 && (
        <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-esperan-tu-visto>
          {esperanSuVisto.length === 1
            ? `El ${esperanSuVisto[0].numero} se pasa del metrado de Diseño, ya tiene su sustento y espera tu visto.`
            : `${esperanSuVisto.length} requerimientos se pasan del metrado de Diseño, ya tienen su sustento y esperan tu visto.`}{' '}
          <Link href="/requerimientos/metrado" className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
            Ir a Insumos por autorizar
          </Link>
        </p>
      )}

      {!soloUno && !soloValidar && pedidos.length > 0 && (
        <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-pedidos-por-validar>
          {pedidos.length === 1
            ? pedidosTarde.length === 1
              ? `El pedido ${pedidos[0].numero} de ${pedidos[0].area} espera que lo valides: Almacén ya lo revisó sin esperar.`
              : `El pedido ${pedidos[0].numero} de ${pedidos[0].area} espera que lo valides para pasar a Almacén.`
            : `${pedidos.length} pedidos de las áreas esperan que los valides${pedidosTarde.length > 0 ? `; ${pedidosTarde.length === 1 ? 'uno ya pasó' : `${pedidosTarde.length} ya pasaron`} a Almacén sin esperar` : ' para pasar a Almacén'}.`}{' '}
          <Link href={conValidar} className="flex min-h-11 items-center font-medium text-acento hover:underline sm:inline sm:min-h-0">
            {pedidos.length === 1 ? 'Ver solo ese' : 'Ver solo esos'}
          </Link>
        </p>
      )}

      {soloValidar && (
        <p className="text-sm text-texto-suave">
          Solo los pedidos de las áreas que esperan tu validación.{' '}
          <Link href={sinRecoger} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
            Ver todos
          </Link>
        </p>
      )}

      {soloSustentar && (
        <p className="text-sm text-texto-suave">
          Solo los que se pasan del metrado y esperan tu sustento.{' '}
          <Link href={sinRecoger} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
            Ver todos
          </Link>
        </p>
      )}

      {soloRecoger && (
        <p className="text-sm text-texto-suave">
          Solo los que tienen algo para recoger en Almacén.{' '}
          <Link href={sinRecoger} className="font-medium text-acento hover:underline">
            Ver todos
          </Link>
        </p>
      )}

      {/* En «Por validar» lo que espera va primero: las cifras de todos los RQ y la fecha son para consultar, no para validar (en el teléfono la lista empezaba bajo el borde). */}
      {!soloUno && !soloValidar && requerimientos.length > 0 && (
        <ResumenDeRequerimientos
          requerimientos={requerimientos}
          enlaceRecoger={soloRecoger ? null : conRecoger}
          metrado={metrado}
          enlaceValidar={valida ? conValidar : null}
          autoriza={autoriza}
        />
      )}

      {/* El supervisor solo filtra por la fecha: queda a la vista. Los demás suman área y reporte, que en el
          teléfono empujaban el primer requerimiento a la segunda pantalla. */}
      {!soloUno && !soloValidar && supervisaArea && requerimientos.length > 0 && porFecha}
      {!soloUno && !soloValidar && !supervisaArea && (requerimientos.length > 0 || delArea || plazo) && (
        <FiltrosPlegables
          activos={(delArea ? 1 : 0) + (plazo ? 1 : 0)}
          etiqueta={reporteDe ? 'Área, fecha y reporte' : 'Área y fecha'}
          nota={vencidos > 0 ? (vencidos === 1 ? '1 vencido' : `${vencidos} vencidos`) : null}
          data-filtrar-rq
        >
          {areasDelApartado.length > 1 && (
            <PastillaFiltro
              etiqueta="Área que pidió"
              ruta="/requerimientos"
              clave="del"
              params={sinVer}
              activo={delArea ?? null}
              opciones={[{ valor: null, etiqueta: 'Todas las áreas' }, ...areasDelApartado.map((a) => ({ valor: a.id, etiqueta: a.nombre }))]}
            />
          )}
          {porFecha}
          {reporteDe && (
            <ReportePorPeriodo
              ruta="/requerimientos/reporte"
              hoy={hoy}
              filtros={{ tipo: reporteDe, ...(delArea ? { del: delArea } : {}), ...(buscar ? { buscar } : {}) }}
              detalle={[areaBuscada ? `de ${areaBuscada}` : null, buscar ? `con el código que lleva «${buscar}»` : null].filter(Boolean).join(' y ') || null}
              que={reporteDe === 'ADMINISTRACION' ? 'los requerimientos de oficina registrados' : 'los requerimientos de planta registrados'}
            />
          )}
        </FiltrosPlegables>
      )}

      {mostrados.length === 0 ? (
        !soloUno && (
          <Tarjeta>
            <SinDatos enTabla={false} titulo={vacio.titulo} descripcion={vacio.descripcion} accion={vacio.accion} />
          </Tarjeta>
        )
      ) : (
        <div className="space-y-3">
          {mostrados.map((r) => (
            <TarjetaRequerimiento
              key={r.id}
              rq={r}
              // Lo que va en camino se ve desplegado, para ver de un vistazo qué
              // se recoge y qué falta; lo entregado y lo anulado, al presionar.
              // Lo entregado también, si una salida tiene una nota que Almacén no cerró.
              insumosAbiertos={
                Boolean(soloUno) || (r.estado !== 'ENTREGADO' && r.estado !== 'ANULADO') || Boolean(conformidad && tieneNotaAbierta(r, conformidad))
              }
              enlaceCodigo={supervisaArea && !deSuArea ? '/requerimientos?area=todas&codigo=' : '/requerimientos?codigo='}
              anula={esSuyo(r)}
              sustenta={loSustenta(r)}
              valida={valida}
              validaDespues={valida ? validaDespues.get(r.id) : undefined}
              autoriza={autoriza}
              materiales={catalogos?.materiales ?? []}
              codigos={catalogos?.codigos ?? null}
              areas={catalogos?.areas}
              correcciones={correcciones.get(r.id)}
              metrado={metrado}
              recorrido={recorridos ? describirRecorridoDelRequerimiento(recorridos.get(r.id) ?? []) : null}
              conformidad={conformidad}
              pasosPorInsumo={llevaElRqa && r.tipo === 'ADMINISTRACION'}
            />
          ))}
        </div>
      )}
      </div>
    </>
  )
}

/**
 * Qué decir cuando la lista sale vacía: con un filtro puesto no es que no haya
 * requerimientos, es que ese filtro no trae ninguno, y se dice cómo quitarlo.
 */
function listaVacia({
  plazo,
  soloRecoger,
  soloSustentar,
  soloValidar,
  codigo,
  buscando,
  sinBusqueda,
  deSuArea,
  emite,
  pideSuArea,
  porOt,
  sinRecoger,
  verTodos,
}: {
  /** El filtro por la fecha en que se necesita, si hay uno puesto. */
  plazo: FiltroDePlazo | null
  soloRecoger: boolean
  soloSustentar: boolean
  soloValidar: boolean
  codigo: string | undefined
  /** Con el área o el código del buscador puestos. */
  buscando: boolean
  sinBusqueda: string
  deSuArea: boolean
  emite: boolean
  /** El supervisor que pide para su área: lo invita a pedir por unidad. */
  pideSuArea: boolean
  /** Mantenimiento: pide por el N.º de su OT, desde su lista de OT. */
  porOt: boolean
  sinRecoger: string
  /** La lista sin el código: la del área, o la de todas si se miraban todas. */
  verTodos: string
}): { titulo: string; descripcion: string; accion?: React.ReactNode } {
  const enlace = (href: string, texto: string) => (
    <Link href={href} className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0">
      {texto}
    </Link>
  )
  if (plazo) {
    // Quita solo este filtro: los demás (el tipo, el área, el código) siguen puestos.
    return {
      titulo: plazo === 'vencidos' ? 'Ninguno vencido sin entregar' : 'Ninguno se necesita esta semana',
      descripcion:
        plazo === 'vencidos'
          ? `Ningún requerimiento en camino${deSuArea ? ' de tu área' : ''} tiene su fecha vencida.`
          : `Ningún requerimiento en camino${deSuArea ? ' de tu área' : ''} se necesita entre hoy y el domingo.`,
      accion: enlace(sinRecoger, 'Ver de cualquier fecha'),
    }
  }
  if (soloValidar) {
    return {
      titulo: 'Ningún pedido por validar',
      descripcion: 'El requerimiento que registra un área te llega aquí antes de pasar a Almacén.',
      accion: enlace(sinRecoger, 'Ver todos'),
    }
  }
  if (soloSustentar) {
    return {
      titulo: 'Ninguno espera tu sustento',
      descripcion: 'Lo que pediste entra en el metrado de Diseño, o ya lo sustentaste y espera el visto de Requerimientos.',
      accion: enlace(sinRecoger, 'Ver todos'),
    }
  }
  if (soloRecoger) {
    return {
      titulo: 'Nada para recoger en Almacén todavía',
      descripcion: 'Cuando Almacén tenga algo de lo pedido, el requerimiento aparece aquí.',
      accion: enlace(sinRecoger, 'Ver todos'),
    }
  }
  if (buscando) {
    return {
      titulo: 'Ningún requerimiento con esa búsqueda',
      descripcion: 'Revisa el código o el área, o quita la búsqueda para ver todos.',
      accion: enlace(sinBusqueda, 'Quitar la búsqueda'),
    }
  }
  if (codigo) {
    return {
      titulo: `Ningún requerimiento con el código ${codigo}`,
      descripcion: 'Revisa el código o mira todos los requerimientos.',
      accion: enlace(verTodos, 'Ver todos'),
    }
  }
  if (deSuArea && porOt) {
    return {
      titulo: 'Tu área todavía no tiene requerimientos',
      descripcion: 'Pide los materiales de cada OT de mantenimiento desde «Por OT», con su número ya puesto.',
      accion: enlace('/mantenimiento', 'Pedir por OT'),
    }
  }
  if (deSuArea && pideSuArea) {
    return {
      titulo: 'Tu área todavía no tiene requerimientos',
      descripcion: 'Pide el material de cada unidad desde «Por unidad», con el código ya puesto. Los de las demás áreas están en «Todas las áreas».',
      accion: enlace('/requerimientos/unidades', 'Pedir por unidad'),
    }
  }
  if (deSuArea) {
    return {
      titulo: 'Tu área todavía no tiene requerimientos',
      descripcion: 'Los de las demás áreas están en «Todas las áreas».',
      accion: enlace('/requerimientos?area=todas', 'Ver todas las áreas'),
    }
  }
  return {
    titulo: 'Todavía no hay requerimientos',
    descripcion: emite ? 'Registra el primero con «Nuevo requerimiento».' : 'Requerimientos y la administradora los registran; aparecen aquí con su número.',
  }
}
