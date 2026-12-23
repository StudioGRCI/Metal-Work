import { Download, X } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'

import { SeparadoPara } from '@/components/almacen/separado-para'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { TituloConAyuda } from '@/components/estructura/titulo-con-ayuda'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { catalogoDeAlmacen } from '@/lib/datos/atencion-materiales'
import { codigosParaElegir } from '@/lib/datos/codigos-para-elegir'
import { CONTEOS_POR_PAGINA, conteosFisicos, type ConteoFisico } from '@/lib/datos/conteos'
import { ingresosPorValidar, ingresosRecienValidados } from '@/lib/datos/ingresos-por-validar'
import { catalogosDeMateriales } from '@/lib/datos/materiales'
import { materialesPorRevisar, materialesRecienRevisados } from '@/lib/datos/materiales-por-revisar'
import { cargarKardex, devolucionesPorReponer, FILAS_POR_PAGINA, filtrosDeKardex, ingresosParaDevolver, lineasDeRequerimientoParaSalida, materialesDelKardex, minimosDeStock, requerimientosConSalidaCargada, salidasPorCerrar, unidadesParaSalida } from '@/lib/datos/kardex'
import { separadoEnAlmacen, stockEnAlmacen } from '@/lib/datos/stock-almacen'
import { ALMACENES, MOVIMIENTO_KARDEX, ORDEN_ALMACENES, ORIGEN_KARDEX, almacenEnFrase, exigeFormato, topeDeCantidad } from '@/lib/dominio/almacen'
import { normalizarCodigo, vehiculosDeLaPlaca } from '@/lib/dominio/codigos-internos'
import { cantidad, fecha, fechaHora } from '@/lib/format'
import { seccionesDeOrden } from '@/lib/dominio/acceso-orden'
import { exigirPermiso, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'
import { cn } from '@/lib/utils'

import { ConteoFisico as RegistrarConteo } from './conteo'
import { ConteosFisicos } from './conteos-fisicos'
import { ConteoInicial } from './conteo-inicial'
import { DevolverAlProveedor, EsperanReposicion } from './devolucion-proveedor'
import { FiltroMaterial } from './filtro-material'
import { IrALaConsulta } from './ir-a-la-consulta'
import { NuevoIngreso } from './ingreso'
import { SalidasPorCerrar } from './por-cerrar'
import { BandejaPorRevisar } from './por-revisar'
import { BandejaPorValidar } from './por-validar'
import { NuevaSalida } from './salida'
import { SinInternet } from './sin-internet'
import { FijarStockMinimo } from './stock-minimo'

export const metadata = { title: 'Kardex de Almacén' }

const TIPOS = [
  { valor: null, etiqueta: 'Todo' },
  { valor: 'INGRESO', etiqueta: 'Ingresos' },
  { valor: 'SALIDA', etiqueta: 'Egresos' },
  { valor: 'AJUSTE', etiqueta: 'Ajustes' },
]

/** Lo que no se pudo leer es `null`: esa parte del kardex lo dice y el resto sigue. */
function siSePuede<T>(que: string, lectura: PromiseLike<T>): Promise<T | null> {
  return Promise.resolve(lectura).catch((e: unknown) => {
    console.error(`Kardex: no se pudo leer ${que}.`, e instanceof Error ? e.message : e)
    return null
  })
}

/**
 * El kardex del almacenero: cada ingreso, cada egreso y cada ajuste de conteo,
 * con el saldo que queda después. Elegido un material se lee como la ficha de
 * papel; sin material es el historial de movimientos de todo el almacén.
 */
export default async function PaginaKardex({ searchParams }: PageProps<'/almacen/kardex'>) {
  const perfil = await exigirPermiso('almacen.ver')
  const params = await searchParams

  const filtros = filtrosDeKardex(params)
  // «Atención de requerimiento» manda aquí con el RQ para registrar su salida.
  const rqInicial = typeof params.rq === 'string' && /^[0-9a-f-]{36}$/i.test(params.rq) ? params.rq : undefined

  // «Inventario por familia» manda aquí el material con la unidad por confirmar, para contarlo.
  const contarInicial = typeof params.contar === 'string' && /^[0-9a-f-]{36}$/i.test(params.contar) ? params.contar : undefined

  const puedeSalida = puede(perfil, 'almacen.despachar')
  const puedeIngreso = puede(perfil, 'almacen.recibir')
  // Almacén y Supervisión general ya no abren la OT (2026-10-15): el número queda como referencia.
  // Y el enlace va a la pestaña de materiales: quien no la tiene (Contabilidad) terminaba en «No tienes acceso».
  const abreOt = seccionesDeOrden(perfil).includes('materiales')
  const db = await createClient()

  // Los movimientos y los saldos son la pantalla: sin ellos no hay kardex. Lo
  // demás no puede tumbarla: antes, una sola lista que fallaba dejaba a Almacén
  // sin nada. Lo que no se lee llega `null` y se dice donde iba, nunca vacío.
  const [kardex, materiales, unidadesLeidas, catalogo, minimosLeidos, unidadesMedida, porValidarLeido, porCerrarLeidas, lineasRqLeidas, codigos, stock, paraDevolver, porReponerLeidas, conteos, porRevisar, catalogoDeRevision, validados, revisados] = await Promise.all([
    cargarKardex(filtros),
    materialesDelKardex(),
    puedeSalida ? siSePuede('las unidades para la salida', unidadesParaSalida()) : Promise.resolve([]),
    // También lo que tiene la unidad por confirmar: Almacén la confirma al ingresarlo o al contarlo.
    puedeIngreso ? siSePuede('el catálogo de materiales', catalogoDeAlmacen({ conUnidadPorConfirmar: true })) : Promise.resolve([]),
    siSePuede('el stock mínimo', minimosDeStock()),
    // Un material escrito a mano entra con la unidad que se elija.
    puedeIngreso
      ? db.from('unidades_medida').select('id,codigo,nombre').eq('activo', true).order('nombre').then((r) => {
          if (r.error) console.error('Kardex: no se pudieron leer las unidades de medida.', r.error.message)
          return r.data
        })
      : Promise.resolve([]),
    // Lo que el conductor de Logística dejó y falta validar.
    siSePuede('los ingresos por validar', ingresosPorValidar()),
    // Salidas de materia prima y EPP que esperan su formato firmado.
    siSePuede('las salidas por cerrar', salidasPorCerrar()),
    // Lo que piden los requerimientos vivos, para atenderlo desde la salida.
    puedeSalida ? siSePuede('los requerimientos por atender', lineasDeRequerimientoParaSalida()) : Promise.resolve([]),
    // La lista de códigos internos para la salida sin RQ, la misma del RQ.
    puedeSalida ? codigosParaElegir(db) : Promise.resolve(null),
    // Lo que ya es de cada código, con la cuenta de «Stock en almacén»: la
    // salida lo necesita de todo material que tenga algo separado o apartado
    // para un pedido de OT; la ficha de quien solo mira, del elegido. Un
    // material que no viene no tiene nada de nadie. Si no se puede leer, la
    // pantalla lo dice y muestra lo del kardex.
    siSePuede('lo separado del stock', puedeSalida ? separadoEnAlmacen() : filtros.material ? stockEnAlmacen([filtros.material]) : Promise.resolve(null)),
    // Lo que llegó de una compra y se puede devolver al proveedor, y lo devuelto que espera reposición.
    puedeIngreso ? siSePuede('los ingresos que se pueden devolver', ingresosParaDevolver()) : Promise.resolve([]),
    siSePuede('lo que espera reposición', devolucionesPorReponer()),
    // Los últimos conteos físicos, con su diferencia, quién contó y cuándo (plan 2,
    // entrega 2.3); elegido un material, los suyos. Sin ellos el kardex sigue y lo dice.
    siSePuede('los conteos físicos', conteosFisicos({ material: filtros.material })),
    // Lo que Logística dio de alta y Almacén todavía tiene que revisar. Sin leerlo, el kardex sigue y lo dice.
    puedeIngreso ? siSePuede('los materiales por revisar', materialesPorRevisar()) : Promise.resolve([]),
    // Las categorías y unidades para corregirlos. Si no se leen, la pantalla lo dice aparte.
    puedeIngreso ? siSePuede('las categorías y unidades para revisar materiales', catalogosDeMateriales()) : Promise.resolve(null),
    // Cómo quedó lo que se acaba de validar o revisar: sigue a la vista, en su sitio. Sin leerlo, dice solo que ya no espera.
    puedeIngreso ? siSePuede('cómo quedaron los ingresos validados', ingresosRecienValidados()) : Promise.resolve(null),
    puedeIngreso ? siSePuede('cómo quedaron los materiales revisados', materialesRecienRevisados()) : Promise.resolve(null),
  ])
  const unidades = unidadesLeidas ?? []
  const lineasRq = lineasRqLeidas ?? []
  const minimos = minimosLeidos ?? new Map<string, number>()
  const porCerrar = porCerrarLeidas ?? []
  const porReponer = porReponerLeidas ?? []
  const porValidar = porValidarLeido?.entregas ?? []
  const porValidarSinLeer = porValidarLeido?.sinLeer ?? ['No se pudieron leer los ingresos por validar.']
  // Un formulario al que le falta una de sus listas no se ofrece: sin los RQ, la
  // salida se registraba suelta, y sin el catálogo el material entraba repetido.
  const saleCompleto = unidadesLeidas !== null && lineasRqLeidas !== null
  const entraCompleto = catalogo !== null && unidadesMedida !== null
  const sinSusListas = [
    puedeSalida && !saleCompleto && '«Registrar salida»',
    puedeIngreso && !entraCompleto && '«Registrar ingreso» y «Conteo físico»',
    puedeIngreso && paraDevolver === null && '«Devolver al proveedor»',
  ].filter((x): x is string => Boolean(x))
  // Un RQ cuyo código es la placa de un vehículo que tiene otro código: la
  // salida avisa que el gasto no va al de él y, si todavía se puede, que
  // Requerimientos corrija el RQ a ese código. Con una salida cargada a otro ya
  // no se puede. El vehículo se busca como en la salida: la placa tal cual y,
  // si ninguno la tiene así, por sus letras y números. Casi nunca hay uno: sin
  // él no se consulta nada.
  const rqEnPlacaAjena = new Map<string, string>()
  for (const l of lineasRq) {
    const c = normalizarCodigo(l.codigo_interno)
    if (unidades.some((u) => u.codigo_interno && normalizarCodigo(u.codigo_interno) === c)) continue
    const suyos = vehiculosDeLaPlaca(unidades, c)
    const codigo = suyos.length === 1 ? normalizarCodigo(suyos[0].codigo_interno ?? '') : ''
    if (codigo) rqEnPlacaAjena.set(l.requerimiento_id, codigo)
  }
  const rqConSalida = await requerimientosConSalidaCargada([...rqEnPlacaAjena].map(([requerimiento_id, codigo]) => ({ requerimiento_id, codigo })))
  const lineasPorValidar = porValidar.reduce((s, e) => s + e.lineas.length, 0)

  const { filas, total, cronologico, pagina } = kardex
  const saldoPorMaterial = new Map(materiales.map((m) => [m.material_id, m.existencia]))
  const catalogoConSaldo = (catalogo ?? []).map((m) => ({ ...m, saldo: saldoPorMaterial.get(m.id) ?? 0 }))
  const elegido = filtros.material ? materiales.find((m) => m.material_id === filtros.material) : undefined
  const minimoElegido = elegido ? minimos.get(elegido.material_id) ?? null : null
  const stockLeido = stock !== null
  const stockPorMaterial = new Map((stock ?? []).map((s) => [s.material_id, s]))
  // El elegido, si tiene algo separado o apartado; si no viene, todo lo que hay está libre.
  const stockElegido = elegido && stockLeido ? stockPorMaterial.get(elegido.material_id) : undefined
  // Cómo sale lo que tiene dueño: lo de un RQ solo se descuenta con una salida de ese RQ.
  const notaDeDueno = stockElegido
    ? [
        stockElegido.por_codigo.some((c) => c.de_requerimientos > 0) && 'Lo separado para un RQ sale con ese RQ.',
        stockElegido.por_codigo.some((c) => c.cantidad > c.de_requerimientos) && 'Lo de una unidad sin RQ sale para esa unidad.',
        stockElegido.reservado_ot > 0 && 'Lo de pedidos de OT sale con su despacho.',
      ].filter(Boolean).join(' ')
    : ''
  // Los que están por debajo de su mínimo, el más corto primero (en proporción).
  const bajoMinimo = materiales
    .filter((m) => minimos.has(m.material_id) && m.existencia < (minimos.get(m.material_id) ?? 0))
    .sort((a, b) => a.existencia / (minimos.get(a.material_id) || 1) - b.existencia / (minimos.get(b.material_id) || 1))
  // El tablero: cuántos materiales con saldo, bajo mínimo y salidas abiertas tiene cada almacén.
  // Las salidas abiertas del almacén elegido (o de todos): el título y la lista salen de aquí.
  const porCerrarDelAlmacen = porCerrar.filter((s): s is typeof s & { id: string } => Boolean(s.id) && (!filtros.almacen || s.almacen === filtros.almacen))
  const tablero = ORDEN_ALMACENES.map((a) => ({
    almacen: a,
    def: ALMACENES[a],
    conSaldo: materiales.filter((m) => m.almacen === a && m.existencia > 0).length,
    bajoMinimo: bajoMinimo.filter((m) => m.almacen === a).length,
    porCerrar: porCerrar.filter((s) => s.almacen === a).length,
  }))
  const porClasificar = materiales.filter((m) => !m.almacen && m.existencia > 0).length
  const paginas = Math.max(1, Math.ceil(total / FILAS_POR_PAGINA))
  const entradas = filas.reduce((s, f) => s + Number(f.entrada ?? 0), 0)
  const salidas = filas.reduce((s, f) => s + Number(f.salida ?? 0), 0)
  const primera = filas[0]
  const saldoAnterior = cronologico && primera
    ? Number(primera.saldo ?? 0) - Number(primera.entrada ?? 0) + Number(primera.salida ?? 0)
    : null
  // El Excel baja con los mismos filtros que la pantalla, sin la página.
  const consultaExcel = new URLSearchParams(Object.entries({
    material: filtros.material, tipo: filtros.tipo, desde: filtros.desde, hasta: filtros.hasta, unidad: filtros.unidad, almacen: filtros.almacen,
  }).filter((e): e is [string, string] => Boolean(e[1]))).toString()
  const hayFiltros = Boolean(filtros.material || filtros.tipo || filtros.desde || filtros.hasta || filtros.unidad || filtros.almacen)

  return (
    <>
      <EncabezadoPagina
        titulo="Kardex de Almacén"
        ayuda="Ingresos, egresos e historial de movimientos con el saldo de cada material. Toda salida queda vinculada a un vehículo o al código de su unidad."
      />
      <IrALaTarjetaDelAviso siNoEsta="El ingreso del aviso ya no está por validar: ya se validó o la compra se anuló." />

      {/* Las acciones van en su propia fila, a todo el ancho, y no en las del
          encabezado: así «Sin internet» queda en la esquina derecha. Primero lo
          de todos los días —salida e ingreso—, después lo de vez en cuando; el
          conteo inicial, que se hace una vez, va al final (iba segundo y
          empujaba «Registrar ingreso» al cuarto lugar). */}
      {(puedeSalida || puedeIngreso) && (
        <div className="-mt-3 mb-5 flex [[data-aviso-sin-su-fila]+&]:mt-0 flex-wrap items-start gap-2">
          {puedeSalida && saleCompleto && (
            <NuevaSalida
              materiales={materiales.map((m) => {
                const s = stockPorMaterial.get(m.material_id)
                return {
                  id: m.material_id, codigo: m.codigo, descripcion: m.descripcion, unidad: m.unidad, almacen: m.almacen,
                  // Lo apartado para pedidos de OT no sale por aquí (la base lo
                  // rechaza): la cuenta de la función, porque la del kardex no
                  // se lo cuenta a Almacén, que no ve las OT. A tres decimales,
                  // cortado: la salida no lleva cuatro.
                  disponible: s ? s.disponible : topeDeCantidad(m.disponible),
                  reservadoOt: s ? s.reservado_ot : 0,
                  libre: s ? s.libre : m.disponible,
                  separado: s ? s.separado : 0,
                  deMas: s ? s.de_mas : 0,
                  porCodigo: s ? s.por_codigo : [],
                }
              })}
              stockLeido={stockLeido}
              presta={puede(perfil, 'almacen.prestar')}
              lineasRq={lineasRq}
              rqConSalida={rqConSalida}
              codigos={codigos}
              rqInicial={rqInicial}
              unidades={unidades.filter((u): u is typeof u & { id: string } => Boolean(u.id)).map((u) => ({
                id: u.id, nombre: u.nombre ?? 'Unidad', vehiculo: u.vehiculo, ordenes: u.ordenes, codigo_interno: u.codigo_interno, placa: u.placa,
              }))}
            />
          )}
          {puedeIngreso && catalogo && unidadesMedida && <NuevoIngreso materiales={catalogoConSaldo} unidades={unidadesMedida} />}
          {puedeIngreso && paraDevolver && <DevolverAlProveedor ingresos={paraDevolver} />}
          {puedeIngreso && catalogo && unidadesMedida && (
            <RegistrarConteo key={contarInicial} unidades={unidadesMedida} materiales={catalogoConSaldo} inicial={contarInicial} />
          )}
          {puedeIngreso && <ConteoInicial />}
          {/* En la esquina, aparte del trabajo diario: se usa solo cuando se cae la señal. */}
          <div className="ml-auto">
            <SinInternet />
          </div>
          {sinSusListas.length > 0 && (
            <p role="alert" className="basis-full rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-acciones-sin-leer>
              No se pudo leer lo que necesita {new Intl.ListFormat('es').format(sinSusListas)}. Vuelve a cargar la pantalla en un momento.
            </p>
          )}
        </div>
      )}

      {/* Primero lo que espera al almacenero, después lo que se consulta. El
          tablero y los filtros iban arriba: en el teléfono lo pendiente empezaba
          a 1 230 px, tres pantallas más abajo (revisión de diseño del 2026-11-25). */}
      {!elegido && (porValidar.length > 0 || puedeIngreso || !porValidarLeido) && (
        <Tarjeta id="por-validar" className="mb-5">
          <TarjetaCabecera
            titulo={porValidar.length === 0 ? 'Ingresos por validar' : `Ingresos por validar · ${porValidar.length === 1 ? '1 compra' : `${porValidar.length} compras`}`}
            ayuda="Lo que el conductor de Logística dejó en almacén. Revisa lo que llegó y valídalo: entra al kardex sin volver a registrarlo."
            acciones={lineasPorValidar > 0 ? <Insignia tono="aviso">{lineasPorValidar === 1 ? '1 material' : `${lineasPorValidar} materiales`}</Insignia> : undefined}
          />
          <TarjetaCuerpo>
            {porValidarSinLeer.length > 0 && (
              <p role="status" className={cn('rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto', porValidarLeido && 'mb-3')} data-por-validar-sin-leer>
                {porValidarSinLeer.join(' ')}{porValidarLeido && ' La bandeja sigue sin eso.'} Vuelve a cargar la pantalla en un momento.
              </p>
            )}
            {porValidarLeido && <BandejaPorValidar entregas={porValidar} validadas={validados ?? {}} puedeValidar={puedeIngreso} abreOt={abreOt} />}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {/* Lo que Logística dio de alta para una orden de compra: Almacén lo confirma, lo corrige o lo une al que ya estaba.
          Siempre puesta para quien recibe: al confirmar el último, el aviso de que quedó se queda aquí. */}
      {!elegido && puedeIngreso && (
        <Tarjeta id="materiales-por-revisar" className="mb-5 scroll-mt-20">
          <TarjetaCabecera
            titulo={!porRevisar || porRevisar.length === 0 ? 'Materiales por revisar' : `Materiales por revisar · ${porRevisar.length === 1 ? '1 material' : `${porRevisar.length} materiales`}`}
            ayuda="Lo que Logística dio de alta porque no estaba en el catálogo. Confírmalo si está bien, corrige su nombre, categoría, unidad, especificación o código, o únelo al que ya existía con otro nombre. Queda con tu nombre."
          />
          <TarjetaCuerpo>
            {porRevisar === null ? (
              <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-por-revisar-sin-leer>
                No se pudieron leer los materiales por revisar. Vuelve a cargar la pantalla en un momento.
              </p>
            ) : porRevisar.length > 0 && !catalogoDeRevision ? (
              <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-por-revisar-sin-leer>
                Hay {porRevisar.length === 1 ? '1 material por revisar' : `${porRevisar.length} materiales por revisar`}, pero no se pudieron leer las categorías y unidades para corregirlos. Vuelve a cargar la pantalla en un momento.
              </p>
            ) : (
              <BandejaPorRevisar
                materiales={porRevisar}
                revisados={revisados ?? {}}
                catalogos={catalogoDeRevision ?? { categorias: [], unidades: [] }}
                existentes={materiales.map((x) => ({ id: x.material_id, codigo: x.codigo, descripcion: x.descripcion, unidad: x.unidad }))}
              />
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {!elegido && (porReponer.length > 0 || puedeIngreso || !porReponerLeidas) && (
        <Tarjeta id="por-reponer" className="mb-5">
          <TarjetaCabecera
            titulo={porReponer.length === 0 ? 'Esperan reposición' : `Esperan reposición · ${porReponer.length === 1 ? '1 devolución' : `${porReponer.length} devoluciones`}`}
            ayuda="Lo devuelto al proveedor que dijo que lo repone. Cuando llegue, recíbelo aquí; si ya no viene, lo que falta vuelve a la lista de Logística."
            acciones={porReponer.length > 0 ? <Insignia tono="aviso">Por reponer</Insignia> : undefined}
          />
          <TarjetaCuerpo>
            {!porReponerLeidas && <SinLeer>No se pudo leer lo que espera reposición.</SinLeer>}
            {porReponerLeidas?.length === 0 && (
              <SinDatos compacto titulo="Nada devuelto espera reposición" descripcion="Cuando devuelvas algo que el proveedor repone, aparece aquí para recibirlo." />
            )}
            <EsperanReposicion devoluciones={porReponer} puedeRecibir={puedeIngreso} puedeDejar={puedeIngreso} />
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {!elegido && (porCerrar.length > 0 || puedeSalida || !porCerrarLeidas) && (
        <Tarjeta id="por-cerrar" className="mb-5">
          {/* El título y el cuerpo cuentan lo mismo: lo del almacén elegido (decía «2 salidas» y abajo «ninguna»). */}
          <TarjetaCabecera
            titulo={porCerrarDelAlmacen.length === 0 ? 'Salidas por cerrar' : `Salidas por cerrar · ${porCerrarDelAlmacen.length === 1 ? '1 salida' : `${porCerrarDelAlmacen.length} salidas`}`}
            ayuda="Materia prima y EPP salen con formato: imprímelo, fírmenlo el almacenero y quien recibe, y carga el escaneo para cerrar la salida."
            acciones={porCerrarDelAlmacen.length > 0 ? <Insignia tono="aviso">Formato pendiente</Insignia> : undefined}
          />
          <TarjetaCuerpo>
            {porCerrarLeidas
              ? <SalidasPorCerrar puedeCerrar={puedeSalida} salidas={porCerrarDelAlmacen} almacen={filtros.almacen ?? null} />
              : <SinLeer>No se pudieron leer las salidas por cerrar.</SinLeer>}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {!minimosLeidos && <div className="mb-5"><SinLeer>No se pudo leer el stock mínimo: no se sabe qué está por debajo.</SinLeer></div>}
      {!elegido && bajoMinimo.length > 0 && (
        <Tarjeta className="mb-5">
          <TarjetaCabecera
            titulo={bajoMinimo.length === 1 ? '1 material bajo su stock mínimo' : `${bajoMinimo.length} materiales bajo su stock mínimo`}
            ayuda="Almacén y Logística recibieron el aviso al cruzar la línea. Elige uno para ver su ficha."
            acciones={<Insignia tono="peligro">Reponer</Insignia>}
          />
          <TarjetaCuerpo>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {bajoMinimo.slice(0, 30).map((m) => (
                <li key={m.material_id} className="rounded-[var(--radius-base)] border border-borde px-3 py-2">
                  <Link href={`/almacen/kardex?material=${m.material_id}`} className="line-clamp-1 text-sm font-medium text-acento hover:underline">{m.descripcion}</Link>
                  <p className="tabular text-xs text-texto-suave">
                    <span className="font-mono">{m.codigo}</span> · quedan <span className="font-semibold text-peligro">{cantidad(m.existencia)}</span> de un mínimo de {cantidad(minimos.get(m.material_id))} {m.unidad ?? ''}
                  </p>
                </li>
              ))}
            </ul>
            {bajoMinimo.length > 30 && <p className="mt-2 text-xs text-texto-suave">Y {bajoMinimo.length - 30} más.</p>}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {/* Los conteos ya hechos se consultan, no esperan a nadie: plegados, para que
          en el teléfono no empujen el tablero y los filtros (plan 2, entrega 2.3). */}
      {!elegido && (conteos === null || conteos.length > 0 || puedeIngreso) && (
        <SeccionDesplegable id="conteos" className="mb-5 scroll-mt-20" titulo={filtros.material ? 'Conteos físicos del material elegido' : 'Conteos físicos'} descripcion={resumenDeConteos(conteos, filtros.almacen)}>
          <p className="mb-3 text-xs text-texto-suave">
            Lo que contó Almacén, lo que decía el sistema y la diferencia, que quedó como ajuste en el kardex; quién contó, cuándo y por
            qué. Elige un material para ver los suyos.
          </p>
          {conteos === null ? (
            <p role="status" className="text-sm text-aviso">No se pudieron leer los conteos físicos. Vuelve a cargar la pantalla en un momento.</p>
          ) : (
            <ConteosFisicos conteos={conteos} conMaterial />
          )}
        </SeccionDesplegable>
      )}

      {/* Donde empieza lo que se consulta: `IrALaConsulta` baja hasta aquí al filtrar. */}
      <div id="consulta" className="scroll-mt-20">
      {!elegido && (
        <section aria-label="Los cuatro almacenes" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tablero.map((t) => {
            const activo = filtros.almacen === t.almacen
            return (
              // La tarjeta entera lleva al almacén (el `::after` del enlace la
              // cubre) y la «i» queda encima: un botón no puede ir dentro de un
              // enlace. La regla de cada almacén va detrás de la «i» —sigue
              // escrita en la salida, donde se aplica—: a la vista, las cuatro
              // sumaban 450 px en el teléfono antes de llegar al trabajo.
              <div key={t.almacen} data-almacen={t.almacen}
                className={cn('relative rounded-[var(--radius-base)] border bg-superficie px-3 py-2 hover:bg-superficie-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-acento', activo ? 'border-acento ring-1 ring-acento' : 'border-borde')}>
                <TituloConAyuda
                  nombre={t.def.etiqueta}
                  ayuda={t.def.regla}
                  claseAyuda="relative text-xs"
                  descripcion={
                    <p id={`almacen-${t.almacen}`} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <Insignia tono={t.def.tono}>{t.conSaldo === 1 ? '1 material' : `${t.conSaldo} materiales`}</Insignia>
                      <span>
                        {t.bajoMinimo > 0 && <span className="font-medium text-peligro">{t.bajoMinimo} bajo mínimo</span>}
                        {t.bajoMinimo > 0 && t.porCerrar > 0 && <span className="text-texto-tenue"> · </span>}
                        {t.porCerrar > 0 && <span className="font-medium text-aviso">{t.porCerrar === 1 ? '1 salida por cerrar' : `${t.porCerrar} salidas por cerrar`}</span>}
                        {t.bajoMinimo === 0 && t.porCerrar === 0 && minimosLeidos && porCerrarLeidas && <span className="text-texto-tenue">Sin pendientes</span>}
                      </span>
                    </p>
                  }
                >
                  <Link href={activo ? '/almacen/kardex' : `/almacen/kardex?almacen=${t.almacen}`} aria-current={activo ? 'page' : undefined}
                    // El lector de pantalla lee el almacén con sus cuentas, como cuando la tarjeta entera era el enlace.
                    aria-describedby={`almacen-${t.almacen}`}
                    className="text-sm font-semibold outline-none after:absolute after:inset-0 after:content-['']">
                    {t.def.etiqueta}
                  </Link>
                </TituloConAyuda>
              </div>
            )
          })}
          {porClasificar > 0 && (
            <p className="col-span-2 text-xs text-texto-suave lg:col-span-4">
              {porClasificar === 1 ? '1 material con saldo sigue' : `${porClasificar} materiales con saldo siguen`} por clasificar: su categoría no tiene almacén y salen como consumibles hasta que se le asigne uno.
            </p>
          )}
        </section>
      )}

      <Tarjeta className="mb-5">
        <TarjetaCuerpo>
          {/* Con `key`, el formulario se rehace cuando cambian los filtros: sus
              campos no son controlados y «Limpiar» dejaba lo escrito sin «Ver». */}
          <form key={JSON.stringify(filtros)} method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.5fr_auto] lg:items-end">
            {filtros.tipo && <input type="hidden" name="tipo" value={filtros.tipo} />}
            {filtros.almacen && <input type="hidden" name="almacen" value={filtros.almacen} />}
            <Campo etiqueta="Material" htmlFor="k-material">
              <FiltroMaterial key={filtros.material ?? ''} id="k-material" inicial={filtros.material ?? ''}
                materiales={materiales.map((m) => ({ valor: m.material_id, etiqueta: m.descripcion, detalle: m.codigo }))} />
            </Campo>
            <Campo etiqueta="Desde" htmlFor="k-desde">
              <Entrada id="k-desde" name="desde" type="date" defaultValue={filtros.desde ?? ''} />
            </Campo>
            <Campo etiqueta="Hasta" htmlFor="k-hasta">
              <Entrada id="k-hasta" name="hasta" type="date" defaultValue={filtros.hasta ?? ''} />
            </Campo>
            <Campo etiqueta="Unidad o código" htmlFor="k-unidad">
              <Entrada id="k-unidad" name="unidad" type="search" defaultValue={filtros.unidad ?? ''} placeholder="Placa o código interno" autoComplete="off" />
            </Campo>
            <div className="flex items-center gap-3">
              <Boton type="submit">Ver</Boton>
              {hayFiltros && (
                <EnlaceBoton href="/almacen/kardex" variante="fantasma" className="px-3">
                  <X aria-hidden className="size-3.5" />
                  Limpiar
                </EnlaceBoton>
              )}
            </div>
          </form>
          <PastillaFiltro
            ruta="/almacen/kardex"
            clave="tipo"
            opciones={TIPOS}
            params={params}
            activo={filtros.tipo ?? null}
            etiqueta="Tipo de movimiento"
            className="mt-3"
          />
        </TarjetaCuerpo>
      </Tarjeta>
      </div>
      <IrALaConsulta
        filtro={[filtros.almacen, filtros.tipo, filtros.desde, filtros.hasta, filtros.unidad].some(Boolean)
          ? [filtros.almacen, filtros.tipo, filtros.desde, filtros.hasta, filtros.unidad].join('|')
          : ''}
        pagina={pagina}
      />

      {elegido && (
        <>
          <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Cifra etiqueta={`Saldo en almacén (${elegido.unidad ?? 's/u'})`} valor={cantidad(elegido.existencia)}
              alerta={minimoElegido !== null && elegido.existencia < minimoElegido ? `Bajo el mínimo de ${cantidad(minimoElegido)}` : undefined} />
            {/* Lo libre con la misma cuenta que «Stock en almacén»: lo que no es de ningún código. */}
            {stockLeido
              ? <Cifra etiqueta="Libre, sin código" valor={cantidad(stockElegido ? stockElegido.libre : elegido.disponible)} acento />
              : <Cifra etiqueta="Libre para salidas" valor={cantidad(elegido.disponible)} acento />}
            <Cifra etiqueta={total > filas.length ? 'Entradas en lo mostrado' : 'Entradas del periodo'} valor={cantidad(entradas)} />
            <Cifra etiqueta={total > filas.length ? 'Egresos en lo mostrado' : 'Egresos del periodo'} valor={cantidad(salidas)} />
          </dl>
          {/* De quién es lo que no está libre, igual que en «Stock en almacén». */}
          {stockElegido && (stockElegido.separado > 0 || stockElegido.reservado_ot > 0) && (
            <div className="-mt-1 mb-4 rounded-[var(--radius-base)] border border-borde px-3 py-2" data-ya-tiene-dueno>
              <p className="mb-1 text-xs font-medium text-texto">Ya tiene dueño</p>
              <SeparadoPara material={stockElegido} className="text-sm" />
              {notaDeDueno && <p className="mt-1 text-xs text-texto-suave">{notaDeDueno}</p>}
            </div>
          )}
          {!stockLeido && (
            <p className="-mt-1 mb-4 text-xs text-aviso">No se pudo leer lo separado para cada código: «Libre para salidas» incluye lo que ya es de algún RQ.</p>
          )}
          {/* Sin leer el mínimo no se ofrece cambiarlo: el campo saldría vacío y guardarlo lo borraría. */}
          {!minimosLeidos ? null : puedeIngreso ? (
            <div className="mb-4">
              <FijarStockMinimo key={`${elegido.material_id}-${minimoElegido}`} materialId={elegido.material_id} minimo={minimoElegido} unidad={elegido.unidad} />
            </div>
          ) : (
            <p className="mb-4 text-sm text-texto-suave">
              {minimoElegido === null ? 'Sin stock mínimo: no avisa cuando baja.' : `Stock mínimo: ${cantidad(minimoElegido)} ${elegido.unidad ?? ''}.`}
            </p>
          )}
          {/* Los conteos de este material, si tiene (plan 2, entrega 2.3). */}
          {(conteos === null || conteos.length > 0) && (
            <SeccionDesplegable id="conteos" className="mb-4 scroll-mt-20" titulo="Conteos físicos de este material" descripcion={resumenDeConteos(conteos, undefined)}>
              <p className="mb-3 text-xs text-texto-suave">
                Lo que contó Almacén, lo que decía el sistema y la diferencia que quedó como ajuste; quién contó, cuándo y por qué.
              </p>
              {conteos === null ? (
                <p role="status" className="text-sm text-aviso">No se pudieron leer los conteos físicos. Vuelve a cargar la pantalla en un momento.</p>
              ) : (
                <ConteosFisicos conteos={conteos} conMaterial={false} />
              )}
            </SeccionDesplegable>
          )}
        </>
      )}

      <Tarjeta id="historial" className="scroll-mt-20 overflow-hidden">
        <TarjetaCabecera
          titulo={elegido ? `${elegido.descripcion} · ${elegido.codigo}` : filtros.almacen ? `Historial de ${almacenEnFrase(filtros.almacen)}` : 'Historial de movimientos'}
          ayuda={elegido
            ? 'En orden de fecha, como la ficha de kardex. El saldo es lo que quedó en almacén tras cada movimiento.'
            : 'Lo último primero. El saldo es el del material en ese momento; elige un material para ver su ficha.'}
          acciones={
            <a href={`/almacen/kardex/excel${consultaExcel ? `?${consultaExcel}` : ''}`} download
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-base)] border border-borde-fuerte px-3 text-sm font-medium text-texto hover:bg-superficie-2 sm:min-h-9">
              <Download aria-hidden className="size-4" />Descargar Excel
            </a>
          }
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              {/* En el teléfono quedan la fecha y las tres cifras: el material, el
                  movimiento y la unidad bajan a la celda de la fecha. Con sus
                  columnas la tabla medía el doble de la pantalla. */}
              <TH>Fecha</TH>
              {!elegido && <TH className="hidden sm:table-cell">Material</TH>}
              <TH className="hidden sm:table-cell">Movimiento</TH>
              {/* Desde 1280 px: a 1024 (una laptop con el zoom de Windows) la tabla
                  medía 841 px en 718 y se deslizaba de costado. Hasta ahí, el
                  documento y quién lo registró bajan a la celda del movimiento. */}
              <TH className="hidden xl:table-cell">Documento o motivo</TH>
              <TH className="hidden sm:table-cell">Código interno</TH>
              <TH className="px-2 text-right sm:px-3">Entrada</TH>
              <TH className="px-2 text-right sm:px-3">Salida</TH>
              <TH className="px-2 text-right sm:px-3">Saldo</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {saldoAnterior !== null && (
              // Celda por celda, como las demás filas: un colSpan fijo contaba
              // columnas que en el teléfono están escondidas y corría el saldo.
              <TR>
                <TD className="text-xs text-texto-suave">Saldo anterior</TD>
                {!elegido && <TD className="hidden sm:table-cell" />}
                <TD className="hidden sm:table-cell" />
                <TD className="hidden xl:table-cell" />
                <TD className="hidden sm:table-cell" />
                <TD />
                <TD />
                <TD className="tabular px-2 text-right sm:px-3 font-semibold">{cantidad(saldoAnterior)}</TD>
              </TR>
            )}
            {filas.length === 0 ? (
              <SinDatos
                colSpan={elegido ? 7 : 8}
                titulo={hayFiltros ? 'Ningún movimiento con esos filtros' : 'Todavía no hay movimientos'}
                descripcion={hayFiltros
                  ? 'Prueba con otro rango de fechas, otro tipo o borra el texto de la unidad.'
                  : puedeIngreso
                    ? 'Registra el saldo inicial o el primer ingreso con el botón de arriba; cada salida quedará aquí con su unidad.'
                    : 'Almacén registra el saldo inicial y cada ingreso; aparecen aquí apenas lo haga.'}
              />
            ) : filas.map((f) => {
              const def = MOVIMIENTO_KARDEX[f.movimiento ?? ''] ?? { etiqueta: f.movimiento ?? 'Movimiento', tono: 'neutro' as const }
              const origen = ORIGEN_KARDEX[f.origen ?? ''] ?? f.origen
              const material = (
                <>
                  <Link href={`/almacen/kardex?material=${f.material_id}`} className="line-clamp-2 text-sm text-acento hover:underline">{f.material ?? 'Material'}</Link>
                  <span className="block font-mono text-xs text-texto-tenue">{f.material_codigo}</span>
                </>
              )
              const unidadYOt = (
                <>
                  {/* La columna dice «Código interno»: el código, y si la salida no lo tiene, el nombre de la unidad. */}
                  {f.codigo_interno
                    ? <span className="block font-mono text-sm font-medium [overflow-wrap:anywhere]">{f.codigo_interno}</span>
                    : f.codigo_unidad
                      ? <span className="block text-sm break-words">{f.codigo_unidad}</span>
                      : <span className="text-xs text-texto-tenue">—</span>}
                  {f.orden_id && f.orden_numero && (abreOt
                    ? <Link href={`/ordenes/${f.orden_id}?vista=materiales`} className="text-xs text-acento hover:underline">OT {f.orden_numero}</Link>
                    : <span className="block text-xs text-texto-suave">OT {f.orden_numero}</span>)}
                  {f.requerimiento_numero && (
                    <span className="block text-xs text-texto-suave">{f.requerimiento_numero}</span>
                  )}
                  {/* Enlaces de 12 px de alto no se tocan con el guante: 24 px, como pide WCAG 2.5.8 (auditoría del 27/10/2026). */}
                  {f.con_foto && (
                    <a href={`/almacen/movimientos/${f.id}/evidencia`} target="_blank" rel="noopener" data-visor-nombre={`Foto: ${f.material ?? 'movimiento'}`} className="ml-2 inline-flex min-h-6 items-center text-xs text-acento hover:underline">Ver foto</a>
                  )}
                  {f.formato_pendiente && (
                    <Link href={`/almacen/movimientos/${f.id}/formato`} target="_blank" className="ml-2 inline-flex min-h-6 items-center text-xs font-medium text-aviso hover:underline">Formato pendiente</Link>
                  )}
                  {f.con_formato && exigeFormato(f.almacen) && (
                    <a href={`/almacen/movimientos/${f.id}/formato-firmado`} target="_blank" rel="noopener" data-visor-nombre={`Formato firmado: ${f.material ?? 'movimiento'}`} className="ml-2 text-xs text-acento hover:underline">Ver formato</a>
                  )}
                </>
              )
              return (
                <TR key={f.id}>
                  <TD className="text-xs text-texto-suave">
                    {/* En el teléfono, la fecha sobre la hora: en una línea ensanchaba la tabla 14 px (auditoría del 27/10/2026). */}
                    {/* El espacio entre la fecha y la hora va fuera de las partes que no
                        se parten: dentro, la fecha con su hora era un solo bloque
                        de 126 px y a 1024 la tabla se salía de su tarjeta. */}
                    {fechaHora(f.fecha).split(', ').map((parte, i, partes) => (
                      <Fragment key={i}>
                        <span className="block whitespace-nowrap sm:inline">
                          {parte}
                          {i < partes.length - 1 && <span className="hidden sm:inline">,</span>}
                        </span>
                        {i < partes.length - 1 && ' '}
                      </Fragment>
                    ))}
                    <div className="mt-1 min-w-32 space-y-1 text-texto sm:hidden">
                      {!elegido && <div>{material}</div>}
                      <div className="flex flex-wrap items-center gap-1">
                        <Insignia tono={def.tono}>{def.etiqueta}</Insignia>
                        <span className="text-xs text-texto-suave">{origen}</span>
                      </div>
                      {f.documento && <span className="block text-xs text-texto-suave">{f.documento}</span>}
                      <div>{unidadYOt}</div>
                    </div>
                  </TD>
                  {!elegido && (
                    <TD className="hidden max-w-56 sm:table-cell">
                      {material}
                    </TD>
                  )}
                  <TD className="hidden sm:table-cell">
                    <Insignia tono={def.tono}>{def.etiqueta}</Insignia>
                    <span className="block text-xs text-texto-suave">{origen}</span>
                    <span className="block text-xs text-texto-suave xl:hidden">
                      {f.documento}
                      {(f.recibido_por_nombre || f.registrado_por_nombre) && (
                        <span className="block">
                          {f.recibido_por_nombre ? `Recibió ${f.recibido_por_nombre}` : null}
                          {f.recibido_por_nombre && f.registrado_por_nombre ? ' · ' : null}
                          {f.registrado_por_nombre ? `Registró ${f.registrado_por_nombre}` : null}
                        </span>
                      )}
                      {f.desde_planilla && <span className="block text-acento">Desde planilla · cargado el {fechaHora(f.cargado_en)}</span>}
                    </span>
                  </TD>
                  <TD className="hidden max-w-60 xl:table-cell">
                    {/* El nombre de una OC sin número es largo: entero al pasar el puntero. */}
                    <span className="line-clamp-2 text-sm" title={f.documento ?? undefined}>{f.documento ?? '—'}</span>
                    {(f.recibido_por_nombre || f.registrado_por_nombre) && (
                      <span className="block text-xs text-texto-suave">
                        {f.recibido_por_nombre ? `Recibió ${f.recibido_por_nombre}` : null}
                        {f.recibido_por_nombre && f.registrado_por_nombre ? ' · ' : null}
                        {f.registrado_por_nombre ? `Registró ${f.registrado_por_nombre}` : null}
                      </span>
                    )}
                    {f.desde_planilla && (
                      <span className="block text-xs text-acento">Desde planilla · cargado el {fechaHora(f.cargado_en)}</span>
                    )}
                  </TD>
                  <TD className="hidden max-w-52 sm:table-cell">{unidadYOt}</TD>
                  <TD className="tabular px-2 text-right sm:px-3 text-exito">{Number(f.entrada) > 0 ? cantidad(f.entrada) : ''}</TD>
                  <TD className="tabular px-2 text-right sm:px-3 text-peligro">{Number(f.salida) > 0 ? cantidad(f.salida) : ''}</TD>
                  <TD className="tabular px-2 text-right sm:px-3 font-semibold">
                    {cantidad(f.saldo)}
                    {!elegido && f.unidad_medida && <span className="block text-xs font-normal text-texto-tenue sm:ml-1 sm:inline">{f.unidad_medida}</span>}
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Tabla>
      </Tarjeta>
      <Paginacion ruta="/almacen/kardex" pagina={pagina} paginas={paginas} total={total} porPagina={FILAS_POR_PAGINA} params={params} />
    </>
  )
}

/** Lo que dice la sección plegada de los conteos: cuántos, el último y de qué almacén. */
function resumenDeConteos(conteos: ConteoFisico[] | null, almacen: string | undefined) {
  if (conteos === null) return 'No se pudieron leer.'
  if (conteos.length === 0) return 'Todavía no hay conteos.'
  const cuantos = conteos.length === CONTEOS_POR_PAGINA ? `Los últimos ${CONTEOS_POR_PAGINA}` : conteos.length === 1 ? '1 conteo' : `${conteos.length} conteos`
  const descuadres = conteos.filter((c) => c.diferencia !== 0).length
  return [
    cuantos,
    descuadres === 0 ? 'todos cuadran' : descuadres === 1 ? '1 con diferencia' : `${descuadres} con diferencia`,
    `el último el ${fecha(conteos[0].en)}`,
    // Los conteos son de todos los almacenes aunque se haya elegido uno arriba.
    almacen ? 'de todos los almacenes' : null,
  ].filter(Boolean).join(' · ')
}

/** Donde iba una lista que no se pudo leer: decir que está vacía sería mentir. */
function SinLeer({ children }: { children: string }) {
  return (
    <p role="status" className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-sin-leer>
      {children} Vuelve a cargar la pantalla en un momento.
    </p>
  )
}

function Cifra({ etiqueta, valor, acento, alerta }: { etiqueta: string; valor: string; acento?: boolean; alerta?: string }) {
  return (
    <div className={`rounded-[var(--radius-base)] border bg-superficie px-3 py-2 ${alerta ? 'border-peligro' : 'border-borde'}`}>
      <dt className="text-xs text-texto-suave">{etiqueta}</dt>
      <dd className={`tabular mt-1 text-lg font-semibold ${alerta ? 'text-peligro' : acento ? 'text-acento' : 'text-texto'}`}>{valor}</dd>
      {alerta && <dd className="text-xs font-medium text-peligro">{alerta}</dd>}
    </div>
  )
}
