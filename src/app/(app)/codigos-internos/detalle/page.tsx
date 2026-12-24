import Link from 'next/link'
import { FranjaCambioDeAccesorios } from '@/components/documentos/franja-cambio-de-accesorios'
import { FranjaCambioDeCliente } from '@/components/documentos/franja-cambio-de-cliente'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { notFound } from 'next/navigation'

import { Download, FileText } from 'lucide-react'
import type { ReactNode } from 'react'

import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { LineaDeDiseno } from '@/components/codigo-interno/linea-diseno'
import { LineaLoQueDebeDiseno } from '@/components/codigo-interno/lo-que-debe-diseno'
import { DelDocumento } from '@/components/estructura/del-documento'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { SeccionesDelDocumento } from '@/components/estructura/secciones-del-documento'
import { FacturaDeVenta } from '@/components/finanzas/factura-de-venta'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { Progreso } from '@/components/ui/progreso'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  actividadesDelCodigo,
  ajusteDePlanilla,
  aporteDeLosPlanos,
  avanceDelCodigo,
  comprasDelCodigo,
  cambioDeServiciosDelCodigo,
  costeoDelCodigo,
  documentosDelCodigo,
  recorridoDelCodigo,
  type RecorridoDelCodigoBase,
  partesDelAvance,
  leerListaDeCodigos,
  personalDelCodigo,
  repartoATodosLosActivos,
  sumarCodigosDeDiseno,
  type AvanceDeCodigo,
  type RepartoATodos as RepartoATodosFila,
  type ResumenCodigo,
} from '@/lib/datos/codigos-internos'
import { etapasDeCodigo } from '@/lib/datos/diseno-codigos'
import { imagenDelCodigo } from '@/lib/datos/imagenes-de-codigo'
import { loQueDebeDiseno } from '@/lib/datos/lo-que-debe-diseno'
import { cotizacionesAprobadas, facturadoDelCodigo, facturasDelCodigo } from '@/lib/datos/facturacion'
import { mesesSinPagosDeOficina, mesesSinPlanillaDeTaller, repartoDelMes } from '@/lib/datos/gastos-generales'
import { recorridoDeCotizaciones } from '@/lib/datos/recorrido'
import { PERMISOS_BAJAR_COTIZACION, rutaParaBajarCotizacion } from '@/lib/descarga'
import { partesDeNombreDeOc } from '@/lib/dominio/adquisiciones'
import { nombreMoneda } from '@/lib/dominio/caja'
import {
  CODIGO_SIN_AVANCE,
  CODIGO_TODOS_LOS_ACTIVOS,
  ESTADO_DOCUMENTO_CODIGO,
  ESTADO_SERVICIO_CODIGO,
  TIPO_DOCUMENTO_CODIGO,
  VISTAS_CODIGO,
  CODIGO_FIJO_OFICINA,
  cambioDesdeElCierre,
  costoDelCodigo,
  dolaresAlCambio,
  dondeAparece,
  enlaceCodigo,
  esCodigoDeOt,
  faltaElPrecio,
  faltaParaCerrar,
  montoMixto,
  esUnidadDeDiseno,
  noEsUnidad,
  normalizarCodigo,
  origenDelAvance,
  parecidos,
  vistaValida,
  type VistaCodigo,
} from '@/lib/dominio/codigos-internos'
import { SOLO_LA_DIFERENCIA, comoSumanLasCompras, comprasDeOtrasAreas } from '@/lib/dominio/compras-del-codigo'
import { ESTADO_OT, definir } from '@/lib/dominio/estados'
import { totalConIgv } from '@/lib/dominio/finanzas'
import { situacionCompra, validacionDeCompra } from '@/lib/dominio/logistica'
import { margenDelCodigo } from '@/lib/dominio/margen-del-cierre'
import { describirRecorridoDeLaCotizacion, quienTieneLaCorreccion, recorridoDeLaUnidad, type PasoDescrito } from '@/lib/dominio/recorrido'
import { ESTADO_REPORTE, type EstadoReporte } from '@/lib/dominio/reporte-diario'
import { ESTADO_REQUERIMIENTO_DEL_CODIGO } from '@/lib/dominio/requerimientos'
import { horasCortas } from '@/lib/dominio/rrhh'
import { cantidad, fecha, fechaLarga, hoyLima, moneda, parteDe, periodo, porcentaje, porcentajeCorto, precioUnitario, type CodigoMoneda } from '@/lib/format'
import { exigirPermiso, puede, type PerfilSesion } from '@/lib/sesion'

import { CerrarCosteo, ReabrirCosteo } from './cierre-costeo'
import { VistaEtapas, VistaMateriales, VistaPlanos } from './vistas-diseno'
import { RecorridoDelCodigo } from './recorrido-del-codigo'
import { VistaArchivos } from './vista-archivos'
import { VistaFicha } from './vista-ficha'

export const metadata = { title: 'Código interno' }

export default async function PaginaCodigoInterno({ searchParams }: PageProps<'/codigos-internos/detalle'>) {
  const perfil = await exigirPermiso('codigos_internos.ver')
  const params = await searchParams
  const codigo = typeof params.codigo === 'string' ? normalizarCodigo(params.codigo) : ''
  if (!codigo) notFound()
  // La factura y el cobro los ve quien lee las cotizaciones aprobadas (Gerencia) o las factura y cobra.
  const veFacturas = puede(perfil, ['cotizaciones.ver_aprobadas', 'contabilidad.facturar', 'tesoreria.ver_documentos'])
  // TODOS LOS ACTIVOS no es una unidad: no tiene etapas, planos, materiales, costeo propio, personal ni factura.
  // Solo a dónde fue lo que se le cargó y sus requerimientos.
  const aTodos = codigo === CODIGO_TODOS_LOS_ACTIVOS
  // La ficha de taller la ve quien la veía en la OT (`seccionesDeOrden`) y es solo de una unidad.
  // De la cotización al cobro es de la unidad que se vende. PLANTA, TODOS LOS ACTIVOS y OFICINA no se venden, y
  // el código de una OT de mantenimiento o garantía (`OT 2921-2026`) se costea aparte, sin cotización ni factura:
  // la tarjeta les diría «Sin OT» o «Sin factura» de algo que no les toca (auditoría de la 12.3).
  const tieneRecorrido = !noEsUnidad(codigo) && codigo !== CODIGO_FIJO_OFICINA.codigo && !esCodigoDeOt(codigo)
  const veFicha = !noEsUnidad(codigo) && puede(perfil, ['ordenes.editar', 'produccion.ver', 'diseno.planos'])
  const vistas = VISTAS_CODIGO.filter((v) =>
    aTodos
      ? v.valor === 'avance' || v.valor === 'documentos'
      : (v.valor !== 'facturacion' || veFacturas) && (v.valor !== 'ficha' || veFicha),
  )
  // Quien cierra el costeo sabe antes de intentarlo si la unidad espera a que termine el mes
  // (cerrar_costeo_codigo lo exige: sus gastos del mes se reparten por las horas del mes entero).
  const cierra = puede(perfil, 'codigos_internos.cerrar')
  const miraMes = cierra && !aTodos && puede(perfil, ['costos.gastos_generales', 'costos.ver'])
  const pedida = vistaValida(params.vista)
  const vista = vistas.some((v) => v.valor === pedida) ? pedida : 'avance'
  // El último cambio de cliente de la unidad, para su franja (entrega 3), a la par de lo demás.
  const elCambio = aTodos ? Promise.resolve(null) : ultimoCambioDeCliente({ codigo })
  // Su diseño, que pone el Tramitador.
  const laImagen = esUnidadDeDiseno(codigo) ? imagenDelCodigo(codigo) : Promise.resolve(null)

  const [{ codigos: conDocumentos, diseno: deDiseno, avances }, facturado, reparto, horasDelMes, faltaOficina, faltaPlanilla, lineas, delRecorrido, debe] = await Promise.all([
    leerListaDeCodigos(),
    // Lo facturado va en el recorrido de arriba, que solo tiene la unidad que se vende.
    veFacturas && tieneRecorrido
      ? facturadoDelCodigo(codigo, puede(perfil, ['contabilidad.facturar', 'cotizaciones.ver_aprobadas']))
      : Promise.resolve(null),
    aTodos ? repartoATodosLosActivos() : Promise.resolve<RepartoATodosFila[]>([]),
    miraMes ? repartoDelMes(`${hoyLima().slice(0, 7)}-01`) : Promise.resolve([]),
    // Quien cierra ve antes de intentarlo los meses que esperan los pagos de la oficina.
    cierra && !aTodos && !noEsUnidad(codigo) ? mesesSinPagosDeOficina(codigo) : Promise.resolve<string[]>([]),
    // Y los que esperan la planilla de taller cerrada: su ajuste es parte de la mano de obra.
    cierra && !aTodos && !noEsUnidad(codigo) ? mesesSinPlanillaDeTaller(codigo) : Promise.resolve<string[]>([]),
    // El resumen dice cuánto de la mano de obra es el ajuste de la planilla (la vista de costeo reusa la lectura).
    aTodos ? Promise.resolve([]) : costeoDelCodigo(codigo),
    // La cotización y la OT del recorrido de arriba, que elige la base, y el recorrido de esa cotización
    // para quien la abre. Si no se leen, el recorrido lo dice en esos pasos y la página sigue.
    !tieneRecorrido ? Promise.resolve(null) : leerElRecorrido(codigo, puede(perfil, 'cotizaciones.ver_pdf_comercial')),
    // Lo que Diseño le debe a la unidad (plan 6.1), en lectura; si no se lee, se dice.
    !esUnidadDeDiseno(codigo)
      ? Promise.resolve(undefined)
      : loQueDebeDiseno([codigo])
          .then((m) => m.get(codigo))
          .catch((e: unknown) => {
            console.error('[codigos-internos/detalle] lo que debe Diseño:', e)
            return null
          }),
  ])
  const ajuste = ajusteDePlanilla(lineas)
  const esperaElMes = horasDelMes.some((r) => r.codigo === codigo)
  const avance = avances.get(codigo)
  const todos = sumarCodigosDeDiseno(conDocumentos, deDiseno)
  const resumen = todos.find((c) => c.codigo === codigo)
  const diseno = deDiseno.find((d) => d.codigo === codigo)
  const otros = parecidos(todos.map((c) => c.codigo)).get(codigo) ?? []
  // Un código que no está en el sistema puede ser uno mal escrito: se ofrecen los parecidos.
  const sugeridos = resumen ? [] : (parecidos([...todos.map((c) => c.codigo), codigo]).get(codigo) ?? [])
  const cambioDeCliente = await elCambio
  const imagen = await laImagen

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="font-mono break-all">{codigo}</span>}
        descripcion={resumen ? `${diseno?.unidad ? `${diseno.unidad} · ` : ''}Aparece en ${dondeAparece(resumen, diseno)}.` : undefined}
        migas={[{ titulo: 'Códigos internos', ruta: '/codigos-internos' }, { titulo: codigo }]}
        imagen={imagen && <ImagenDelCodigo codigo={codigo} unidad={diseno?.unidad} imagen={imagen} />}
      />

      {cambioDeCliente && <FranjaCambioDeCliente cambio={cambioDeCliente} />}
      {!aTodos && <FranjaCambioDeAccesorios codigo={codigo} />}

      {!resumen ? (
        <Tarjeta>
          <TarjetaCuerpo>
            <p className="text-sm font-medium text-texto">Este código no aparece en el sistema</p>
            <p className="text-sm text-texto-suave">
              Ningún reporte diario, salida del almacén, requerimiento, compra, unidad ni carga de horas lo lleva, Diseño no le cargó planos, DXF
              ni materiales, y Recursos Humanos no le repartió etapas.
            </p>
            {sugeridos.length > 0 && (
              <p className="mt-2 text-sm text-texto">
                Se parece a{' '}
                {sugeridos.map((s, i) => (
                  <span key={s}>
                    {i > 0 && ', '}
                    <Link href={enlaceCodigo(s)} className="font-mono text-acento hover:underline">
                      {s}
                    </Link>
                  </span>
                ))}
                .
              </p>
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      ) : (
        // El código lo elige la búsqueda: con otro, la ficha y lo demás se montan
        // de nuevo y no se llevan lo escrito para el anterior (X1, cuadragésima quinta pasada).
        <DelDocumento documento={`codigo:${codigo}`}>
          <div className="space-y-5">
            {otros.length > 0 && (
              <Tarjeta className="border-aviso">
                <TarjetaCuerpo className="text-sm">
                  <p className="font-medium text-texto">¿Es el mismo código que {otros.length === 1 ? 'este' : 'estos'}?</p>
                  <p className="text-texto-suave">
                    Se escribe casi igual que{' '}
                    {otros.map((o, i) => (
                      <span key={o}>
                        {i > 0 && ', '}
                        <Link href={enlaceCodigo(o, vista)} className="font-mono text-acento hover:underline">
                          {o}
                        </Link>
                      </span>
                    ))}
                    . Si es el mismo, cada uno lleva su parte del avance y del costo por separado: hay que pedir que se corrija donde se escribió.
                  </p>
                </TarjetaCuerpo>
              </Tarjeta>
            )}

            {/* La fila de secciones común a los documentos, como la de la OT,
                arriba de las cifras y pegada bajo la barra al deslizar. Bajo las
                cifras, en el teléfono empezaba a 1 028 px: quien entraba veía seis
                tarjetas y nada le decía que había nueve secciones (auditoría de
                diseño de la entrega 2). Cada enlace baja a #seccion-elegida, pasadas
                las cifras, que valen para todas las secciones. */}
            <SeccionesDelDocumento
              etiqueta={`Secciones del código ${codigo}`}
              activa={vista}
              pegada
              className="mb-4"
              secciones={vistas.map((v) => ({
                clave: v.valor,
                titulo: aTodos && v.valor === 'avance' ? 'Reparto' : v.etiqueta,
                // Con las cifras enteras arriba, baja a la sección; con ellas plegadas, la sección ya está a la vista.
                href: `${enlaceCodigo(codigo, v.valor)}${!aTodos && conCifras(v.valor) ? '#seccion-elegida' : ''}`,
              }))}
            />

            {aTodos ? (
              <CifrasDelReparto filas={reparto} />
            ) : (
              <CifrasDeLaUnidad enteras={conCifras(vista)} avance={avance} c={resumen} codigo={codigo}>
                {/* De la cotización al cobro, en una fila: cada paso lleva a donde se ve entero (plan 12, entrega 12.3). */}
                {/* PLANTA, OFICINA y el código de una OT no se cotizan ni se facturan: no tienen recorrido. */}
                {tieneRecorrido && (
                  <RecorridoDelCodigo
                    codigo={codigo}
                    c={resumen}
                    base={delRecorrido?.base ?? null}
                    recorridoDeLaCotizacion={delRecorrido?.cotizacion}
                    facturado={facturado}
                    abreOrden={puede(perfil, 'ordenes.ver')}
                    abreCotizacion={puede(perfil, 'cotizaciones.ver_pdf_comercial')}
                  />
                )}
                <ComoVa
                  c={resumen}
                  avance={avance}
                  codigo={codigo}
                  verPrecio={puede(perfil, 'cotizaciones.ver_pdf_comercial')}
                  cierra={cierra}
                  esperaElMes={esperaElMes}
                  faltaOficina={faltaOficina}
                  faltaPlanilla={faltaPlanilla}
                  ajuste={ajuste}
                />
                {esUnidadDeDiseno(codigo) && (
                  <div className="space-y-1">
                    <LineaDeDiseno d={diseno} />
                    <LineaLoQueDebeDiseno d={debe} />
                  </div>
                )}
              </CifrasDeLaUnidad>
            )}

            <div id="seccion-elegida" className="space-y-5">
              {aTodos && vista === 'avance' ? (
                <RepartoPorMes filas={reparto} c={resumen} />
              ) : (
                <Vista vista={vista} codigo={codigo} perfil={perfil} avance={avance} />
              )}
            </div>
          </div>
        </DelDocumento>
      )}
    </>
  )
}

/** Las secciones que se leen con las cifras de la unidad delante; en las demás van plegadas. */
const conCifras = (vista: VistaCodigo) => vista === 'avance' || vista === 'costeo'

/**
 * El recorrido y las cifras de la unidad. Van enteras en «Avance» y «Costeo»; en
 * las demás secciones, en una línea que se abre: eran unos 850 px entre la fila
 * de secciones y lo que se había pedido, en el teléfono casi dos pantallas.
 */
function CifrasDeLaUnidad({
  enteras,
  avance,
  c,
  codigo,
  children,
}: {
  enteras: boolean
  avance: AvanceDeCodigo | undefined
  c: ResumenCodigo
  codigo: string
  children: ReactNode
}) {
  if (enteras) return children
  const esUnidad = esUnidadDeDiseno(codigo)
  const costo = costoDelCodigo(c)
  // Lo mismo que dicen la lista y la cifra entera: sin precio no es lo mismo que sin costo.
  const sinPrecio = faltaElPrecio(costo.pen + costo.usd, c.materiales_sin_precio + c.horas_sin_costo) !== null
  const enCorto = [
    esUnidad && `Avance ${porcentaje(avance?.avance ?? 0)}`,
    // PLANTA, OFICINA y «todos los activos» solo llevan su costo: el título ya dice de qué es la cifra.
    sinPrecio ? `${esUnidad ? 'costo hasta hoy ' : ''}sin precio` : `${esUnidad ? 'costo hasta hoy ' : ''}${montoMixto(costo.pen, costo.usd)}`,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Pliegue
      data-como-va=""
      titulo={
        <>
          {esUnidad ? 'Cómo va la unidad' : 'Costo hasta hoy'} <span className="tabular block font-normal text-texto-suave sm:inline">{enCorto}</span>
        </>
      }
    >
      <div className="space-y-5">{children}</div>
    </Pliegue>
  )
}

/** Las cifras de arriba: lo mismo que la fila de la lista, con más aire. */
function ComoVa({
  c,
  avance,
  codigo,
  verPrecio,
  cierra,
  esperaElMes,
  faltaOficina,
  faltaPlanilla,
  ajuste,
}: {
  c: ResumenCodigo
  avance: AvanceDeCodigo | undefined
  codigo: string
  /** Quien ve el precio de venta (`cotizaciones.ver_pdf_comercial`) ve el margen. */
  verPrecio: boolean
  /** Quien cierra el costeo (`codigos_internos.cerrar`). */
  cierra: boolean
  /** La unidad tiene horas en el mes en curso: el cierre espera a que termine. */
  esperaElMes: boolean
  /** Los meses con horas de la unidad a los que les faltan pagos de la oficina. */
  faltaOficina: string[]
  /** Los meses terminados con horas de la unidad cuya planilla de taller sigue sin cerrar. */
  faltaPlanilla: string[]
  /** Lo que la mano de obra trae del ajuste de la planilla de taller (ya va en `c.mano_obra`). */
  ajuste: number
}) {
  const costo = costoDelCodigo(c)
  const manoObra = c.mano_obra + c.recargo_extras
  const gastosPen = c.gastos_mes_pen + c.gastos_ot_pen + c.caja_pen + c.compras_area.pen
  const gastosUsd = c.gastos_mes_usd + c.gastos_ot_usd + c.caja_usd + c.compras_area.usd
  const presupuesto = c.venta?.presupuesto_pen ?? null
  // Cada parte del costo, con lo que pesa en el total en soles (DKS, 27/10/2026: porcentaje y costo).
  // Con dólares en la parte, su % contra el total al cambio saldría corto: no se dice.
  const delCosto = (pen: number, usd = 0) => {
    const parte = parteDe(pen, costo.pen)
    return parte === null || pen <= 0 || usd > 0 ? null : `${porcentaje(parte)} del costo`
  }
  return (
    <div className="space-y-3">
      {/* Primero cómo va y cuánto deja; debajo, de qué está hecho el costo. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Indicador
          className="col-span-2 lg:col-span-1"
          titulo="Avance"
          valor={
            noEsUnidad(codigo) ? (
              'No aplica'
            ) : (
              <span data-avance={avance?.avance ?? 0}>
                {/* Lo que vale lo hecho en plata va en el pie, con su frase: al lado de la barra se leía como otro costo (auditoría 27/10/2026). */}
                <Progreso
                  valor={avance?.avance ?? 0}
                  mostrarValor
                  etiqueta="Avance del código"
                />
              </span>
            )
          }
          pie={[origenDelAvance(codigo, avance), presupuesto !== null && verPrecio && !noEsUnidad(codigo) && (avance?.avance ?? 0) > 0 && `lo hecho vale ${moneda((presupuesto * (avance?.avance ?? 0)) / 100)} de los ${moneda(presupuesto)} del presupuesto`]
            .filter(Boolean)
            .join(' · ')}
        />
        <Indicador
          className={verPrecio ? undefined : 'col-span-2 lg:col-span-1'}
          titulo="Costo hasta hoy"
          valor={
            faltaElPrecio(costo.pen + costo.usd, c.materiales_sin_precio + c.horas_sin_costo) ?? (
              <span data-costo={costo.pen}>
                {moneda(costo.pen)}
                {costo.usd > 0 && <span className="block text-sm">+ {moneda(costo.usd, 'USD')} sin cambio</span>}
              </span>
            )
          }
          tono={c.lineas_sin_cambio > 0 ? 'aviso' : 'neutro'}
          pie={
            c.lineas_sin_cambio > 0
              ? 'Falta el tipo de cambio de Contabilidad para pasar los dólares a soles'
              : costo.pen === 0
                ? 'Todavía nada costeado'
                : [
                    c.usd_al_cambio > 0 ? `Con ${moneda(c.usd_al_cambio, 'USD')} pasados a soles` : 'Todo en soles',
                    // Lo gastado contra lo que se podía gastar, en sus dos unidades.
                    verPrecio && presupuesto !== null && c.venta?.consumido_pct !== null && c.venta?.consumido_pct !== undefined
                      ? `${porcentaje(c.venta.consumido_pct)} del presupuesto de ${moneda(presupuesto)}: ${c.venta.semaforo === 'EXCEDIDO' ? 'se pasó en' : 'quedan'} ${moneda(Math.abs(presupuesto - costo.pen))}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
          }
        />
        {verPrecio && <IndicadorMargen c={c} codigo={codigo} />}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Indicador
          titulo="Mano de obra propia"
          valor={faltaElPrecio(manoObra, c.horas_sin_costo, 'Sin costo') ?? moneda(manoObra)}
          tono={c.horas_sin_costo > 0 ? 'aviso' : 'neutro'}
          pie={[
            delCosto(manoObra),
            `${horasCortas(c.horas)} de personal`,
            c.horas_sin_costo > 0 && `${horasCortas(c.horas_sin_costo)} sin costo`,
            c.recargo_extras > 0 && `${moneda(c.recargo_extras)} de recargos`,
            ajuste !== 0 && `${moneda(ajuste)} de ajuste de la planilla de taller`,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Indicador
          titulo="Mano de obra subcontratada"
          valor={
            <span data-mano-obra-subcontratada={c.mano_obra_subcontratada.pen}>
              {moneda(c.mano_obra_subcontratada.pen)}
              {c.mano_obra_subcontratada.usd > 0 && <span className="block text-sm">+ {moneda(c.mano_obra_subcontratada.usd, 'USD')}</span>}
            </span>
          }
          pie={[delCosto(c.mano_obra_subcontratada.pen, c.mano_obra_subcontratada.usd), piesDeManoObraSubcontratada(c)].filter(Boolean).join(' · ')}
        />
        <Indicador
          titulo="Materiales"
          valor={
            faltaElPrecio(c.materiales_pen + c.materiales_usd, c.materiales_sin_precio) ?? (
              <>
                {moneda(c.materiales_pen + c.merma_pen)}
                {c.materiales_usd + c.merma_usd > 0 && <span className="block text-sm">+ {moneda(c.materiales_usd + c.merma_usd, 'USD')}</span>}
              </>
            )
          }
          tono={c.materiales_sin_precio > 0 ? 'aviso' : 'neutro'}
          pie={[
            delCosto(c.materiales_pen + c.merma_pen, c.materiales_usd + c.merma_usd),
            `${c.salidas} ${c.salidas === 1 ? 'salida' : 'salidas'} del almacén`,
            c.materiales_sin_precio > 0 && `${c.materiales_sin_precio} sin precio`,
            c.merma_pen + c.merma_usd > 0 && `${montoMixto(c.merma_pen, c.merma_usd)} de merma`,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Indicador
          titulo="Servicios"
          valor={
            <>
              {moneda(c.servicios_pen)}
              {c.servicios_usd > 0 && <span className="block text-sm">+ {moneda(c.servicios_usd, 'USD')}</span>}
            </>
          }
          pie={[delCosto(c.servicios_pen, c.servicios_usd), piesDeServicios(c)].filter(Boolean).join(' · ')}
        />
        <Indicador
          titulo="Otros subcontratos"
          valor={
            <>
              {moneda(c.subcontratos_pen)}
              {c.subcontratos_usd > 0 && <span className="block text-sm">+ {moneda(c.subcontratos_usd, 'USD')}</span>}
            </>
          }
          tono={c.subcontratos_por_pagar > 0 ? 'aviso' : 'neutro'}
          pie={[delCosto(c.subcontratos_pen, c.subcontratos_usd), piesDeSubcontratos(c)].filter(Boolean).join(' · ')}
        />
        <Indicador
          titulo="Gastos y caja"
          valor={
            <>
              {moneda(gastosPen)}
              {gastosUsd > 0 && <span className="block text-sm">+ {moneda(gastosUsd, 'USD')}</span>}
            </>
          }
          pie={
            gastosPen + gastosUsd === 0
              ? 'Gastos del mes, trámites aprobados en la OT, compras de un área y egresos de caja con este código'
              : [
                  delCosto(gastosPen, gastosUsd),
                  c.gastos_mes_pen + c.gastos_mes_usd > 0 && `${montoMixto(c.gastos_mes_pen, c.gastos_mes_usd)} de gastos del mes`,
                  c.gastos_ot_pen + c.gastos_ot_usd > 0 && `${montoMixto(c.gastos_ot_pen, c.gastos_ot_usd)} aprobados en la OT`,
                  c.compras_area.compras > 0 &&
                    `${montoMixto(c.compras_area.pen, c.compras_area.usd)} en ${c.compras_area.compras} ${c.compras_area.compras === 1 ? 'compra de un área' : 'compras de las áreas'}`,
                  c.egresos_caja > 0 &&
                    `${montoMixto(c.caja_pen, c.caja_usd)} en ${c.egresos_caja} ${c.egresos_caja === 1 ? 'egreso' : 'egresos'} de caja`,
                ]
                  .filter(Boolean)
                  .join(' · ')
          }
        />
      </div>
      {dolaresAlCambio(c) && (
        <p className="text-xs text-texto-suave" data-dolares-al-cambio={c.usd_en_soles}>
          {dolaresAlCambio(c)}
        </p>
      )}
      {(c.compras_pen > 0 || c.compras_usd > 0 || c.compras > 0) && (
        <p className="text-xs text-texto-suave">
          Compras con este código: <span className="tabular text-texto">{moneda(c.compras_pen)}</span>
          {c.compras_usd > 0 && <span className="tabular text-texto"> + {moneda(c.compras_usd, 'USD')}</span>} sin IGV en {c.compras}{' '}
          {c.compras === 1 ? 'OC' : 'OC'}. {comoSumanLasCompras(lasCompras(c))}
        </p>
      )}
      {!noEsUnidad(codigo) && (
        <LineaCierre
          c={c}
          codigo={codigo}
          verPrecio={verPrecio}
          cierra={cierra}
          esperaElMes={esperaElMes}
          faltaOficina={faltaOficina}
          faltaPlanilla={faltaPlanilla}
        />
      )}
    </div>
  )
}

/**
 * TODOS LOS ACTIVOS no guarda costo: cada salida del almacén con él se reparte
 * entre los códigos que trabajaron ese mes. Arriba, cuánto se repartió y cuánto
 * espera porque ese mes no trabajó ninguno (migración 20261017401000).
 */
function CifrasDelReparto({ filas }: { filas: RepartoATodosFila[] }) {
  const repartido = filas.filter((f) => f.codigo !== CODIGO_TODOS_LOS_ACTIVOS)
  const enEspera = filas.filter((f) => f.codigo === CODIGO_TODOS_LOS_ACTIVOS)
  const repartidoPen = sumar(repartido, 'monto_pen')
  const repartidoUsd = sumar(repartido, 'monto_usd')
  const esperaPen = sumar(enEspera, 'monto_pen')
  const esperaUsd = sumar(enEspera, 'monto_usd')
  const codigos = new Set(repartido.map((f) => f.codigo)).size
  return (
    <div className="grid grid-cols-2 gap-3">
      <Indicador
        titulo="Repartido"
        valor={
          <span data-repartido={repartidoPen}>
            {moneda(repartidoPen)}
            {repartidoUsd > 0 && <span className="block text-sm">+ {moneda(repartidoUsd, 'USD')}</span>}
          </span>
        }
        pie={codigos === 0 ? 'Todavía nada' : `Entre ${codigos} ${codigos === 1 ? 'código' : 'códigos'}, cada uno en su costeo`}
      />
      <Indicador
        titulo="Por repartir"
        valor={montoMixto(esperaPen, esperaUsd)}
        tono={esperaPen + esperaUsd > 0 || enEspera.some((f) => f.sin_precio > 0) ? 'aviso' : 'neutro'}
        pie={enEspera.length === 0 ? 'Nada esperando' : 'De un mes en que todavía no trabajó ningún código'}
      />
    </div>
  )
}

function sumar(lista: RepartoATodosFila[], campo: 'monto_pen' | 'monto_usd' | 'sin_precio') {
  return lista.reduce((n, f) => n + f[campo], 0)
}

/** La pestaña «Reparto»: mes por mes, lo que salió y lo que le tocó a cada código. */
function RepartoPorMes({ filas, c }: { filas: RepartoATodosFila[]; c: ResumenCodigo }) {
  const meses = new Map<string, RepartoATodosFila[]>()
  for (const f of filas) meses.set(f.periodo, [...(meses.get(f.periodo) ?? []), f])
  const sinPrecio = sumar(filas, 'sin_precio')
  return (
    <div className="space-y-3">
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="A dónde fue"
          ayuda="Lo que salió del almacén con este código se reparte en partes iguales entre los códigos que trabajaron ese mes: con horas en el reporte diario o el tareo, o con una salida del almacén. PLANTA y OFICINA no reciben."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Código</TH>
              <TH className="text-right">Le tocó</TH>
            </tr>
          </TablaCabecera>
          {meses.size === 0 ? (
            <tbody>
              <SinDatos
                titulo="Todavía no salió nada con este código"
                descripcion="Se reparte cuando Almacén entrega lo de un requerimiento de Administración cargado a todos los activos."
              />
            </tbody>
          ) : (
            [...meses].map(([mes, lista]) => {
              // Cada salida del mes se reparte entre todos los códigos de ese mes: todas las filas cuentan las mismas.
              const salidas = Math.max(...lista.map((f) => f.salidas))
              return (
                <tbody key={mes} data-mes={mes}>
                  <tr className="border-b border-borde bg-superficie-2">
                    <th scope="rowgroup" className="px-3 py-2 text-left text-xs font-semibold text-texto">
                      {periodo(mes)}
                      <span className="font-normal text-texto-suave">
                        {' '}
                        · {salidas} {salidas === 1 ? 'salida' : 'salidas'}
                      </span>
                    </th>
                    <td className="tabular px-3 py-2 text-right text-xs font-semibold whitespace-nowrap text-texto">
                      {montoMixto(sumar(lista, 'monto_pen'), sumar(lista, 'monto_usd'))}
                    </td>
                  </tr>
                  {lista.map((f) => (
                    <TR key={f.codigo} data-reparto={f.codigo}>
                      <TD className="align-top">
                        {f.codigo === CODIGO_TODOS_LOS_ACTIVOS ? (
                          <span className="text-aviso">Esperando un código que trabaje ese mes</span>
                        ) : (
                          <Link href={enlaceCodigo(f.codigo, 'costeo')} className="font-mono break-all text-acento hover:underline">
                            {f.codigo}
                          </Link>
                        )}
                      </TD>
                      <TD className="tabular text-right align-top whitespace-nowrap">
                        {montoMixto(f.monto_pen, f.monto_usd)}
                        {f.sin_precio > 0 && <p className="text-xs text-aviso">{f.sin_precio} sin precio</p>}
                      </TD>
                    </TR>
                  ))}
                </tbody>
              )
            })
          )}
        </Tabla>
      </Tarjeta>
      {sinPrecio > 0 && (
        <p className="text-xs text-texto-suave">
          Lo que sale sin precio se cuenta en cuanto Logística le pone uno o entra con precio al almacén.
        </p>
      )}
      {(c.compras_pen > 0 || c.compras_usd > 0 || c.compras > 0) && (
        <p className="text-xs text-texto-suave">
          Compras con este código: <span className="tabular text-texto">{montoMixto(c.compras_pen, c.compras_usd)}</span> sin IGV en {c.compras} OC.{' '}
          {comoSumanLasCompras({ ...lasCompras(c), seReparte: true })}
        </p>
      )}
    </div>
  )
}

/** El margen: la cotización aprobada sin IGV menos el costo, con el presupuesto de la hoja. */
function IndicadorMargen({ c, codigo }: { c: ResumenCodigo; codigo: string }) {
  const v = c.venta
  if (codigo === CODIGO_SIN_AVANCE) return <Indicador titulo="Margen" valor="No aplica" pie="PLANTA no se vende" />
  if (codigo === CODIGO_TODOS_LOS_ACTIVOS) return <Indicador titulo="Margen" valor="No aplica" pie="No se vende: se reparte entre las unidades" />
  const z = c.cierre
  if (z) {
    // Cerrado, manda lo congelado, aunque la cotización o el costo hayan cambiado después.
    const m = margenDelCodigo({ pct: v?.margen_pct ?? null, pen: v?.margen_pen ?? null }, { pct: z.margen_pct, pen: z.margen_pen })
    const hoy = m.hoy && `hoy sería ${porcentaje(m.hoy.pct, 1)}`
    if (m.pct === null || m.pen === null) {
      return (
        <Indicador
          titulo="Margen al cierre"
          valor={<span data-margen="sin-margen">—</span>}
          pie={['Se cerró sin margen: el código no tenía cotización aprobada con precio', hoy].filter(Boolean).join(' · ')}
        />
      )
    }
    // El margen se congeló con su costo: los dos dan la venta de ese día.
    const venta = m.pen + z.costo_pen
    // El presupuesto de ese día no se guarda, y el fijado a mano se podía cambiar después hasta la 20270121100000: vale solo el de la cotización, si la venta es la misma.
    const presupuesto = v && !v.presupuesto_fijado && Math.abs((v.precio_neto_pen ?? 0) - venta) < 0.01 ? v.presupuesto_pen : null
    const sePaso = presupuesto !== null && z.costo_pen > presupuesto
    return (
      <Indicador
        titulo="Margen al cierre"
        valor={<span data-margen={m.pct}>{porcentaje(m.pct, 1)}</span>}
        tono={m.pct < 0 || sePaso ? 'peligro' : 'exito'}
        pie={[`${moneda(m.pen)} de ${moneda(venta)} sin IGV`, sePaso && 'se pasó del presupuesto', hoy].filter(Boolean).join(' · ')}
      />
    )
  }
  if (!v) return <Indicador titulo="Margen" valor="Sin cotización" pie="Sale cuando Gerencia aprueba la cotización con este código" />
  if (v.precio_neto_pen !== null && c.costo_pen <= 0) {
    // Sin nada costeado saldría 100 %: la base no da margen hasta que algo cueste.
    return (
      <Indicador
        titulo="Margen"
        valor={<span data-margen="sin-costo">Sin costo todavía</span>}
        pie={`Vendido en ${moneda(v.precio_neto_pen)} sin IGV; el margen sale con el primer costo`}
      />
    )
  }
  if (v.precio_neto_pen === null || v.margen_pct === null) {
    return (
      <Indicador
        titulo="Margen"
        valor="Falta el precio"
        tono="aviso"
        pie={
          v.sin_igv > 0
            ? 'Falta confirmar si la cotización incluye IGV'
            : v.sin_cambio > 0
              ? 'Falta el tipo de cambio del día en que se aprobó la cotización'
              : 'La cotización no tiene monto de venta'
        }
      />
    )
  }
  const incompleto = c.materiales_sin_precio > 0 || c.horas_sin_costo > 0 || c.lineas_sin_cambio > 0
  // Sin verde: con el costeo abierto un 98 % no es una buena noticia, es que falta costear (auditoría 27/10/2026).
  const tono = v.margen_pct < 0 || v.semaforo === 'EXCEDIDO' ? 'peligro' : v.semaforo === 'AJUSTADO' || incompleto ? 'aviso' : 'neutro'
  // Lo que se espera dejar si se gasta el presupuesto entero: ancla el margen a hoy.
  const previsto = v.presupuesto_pen === null ? null : parteDe(v.precio_neto_pen - v.presupuesto_pen, v.precio_neto_pen)
  return (
    <Indicador
      // «A hoy»: es la venta menos lo costado hasta ahora, no lo que va a dejar la unidad (auditoría 27/10/2026).
      titulo="Margen a hoy"
      valor={<span data-margen={v.margen_pct}>{porcentaje(v.margen_pct, 1)}</span>}
      tono={tono}
      pie={[
        `${moneda(v.margen_pen)} de ${moneda(v.precio_neto_pen)} sin IGV`,
        v.consumido_pct !== null && `${porcentaje(v.consumido_pct, 0)} gastado del presupuesto${v.presupuesto_fijado ? ' fijado en la OT' : ''}`,
        previsto !== null && `previsto al cotizar: ${porcentaje(previsto, 1)}`,
        incompleto && 'con el costo incompleto',
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  )
}

/** El cierre del costeo: congelado al entregar la unidad, o el botón para cerrarlo. */
function LineaCierre({
  c,
  codigo,
  verPrecio,
  cierra,
  esperaElMes,
  faltaOficina,
  faltaPlanilla,
}: {
  c: ResumenCodigo
  codigo: string
  verPrecio: boolean
  cierra: boolean
  esperaElMes: boolean
  faltaOficina: string[]
  faltaPlanilla: string[]
}) {
  const z = c.cierre
  if (!z) {
    if (!cierra) return null
    const falta = faltaParaCerrar(c, { esperaElMes, faltaOficina, faltaPlanilla })
    if (falta.length > 0) {
      return (
        <div id="cierre-del-costeo" className="scroll-mt-20 space-y-1 rounded-[var(--radius-base)] border border-borde p-3 text-xs text-texto-suave" data-cierre="incompleto">
          <p>El costeo se cierra al entregar la unidad, con todo completo. Hoy falta: {falta.join(', ')}.</p>
          {c.venta && c.venta.sin_igv > 0 && (
            <Link href={enlaceCodigo(codigo, 'documentos')} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
              Abrir la OT desde «RQ, OT y cotización»
            </Link>
          )}
        </div>
      )
    }
    if (c.costo_pen <= 0) {
      return (
        <p className="rounded-[var(--radius-base)] border border-borde p-3 text-xs text-texto-suave" data-cierre="sin-costo">
          El costeo se cierra al entregar la unidad. Todavía no tiene nada costeado: no hay qué congelar.
        </p>
      )
    }
    const precio = verPrecio && c.venta?.margen_pct !== null && c.venta?.margen_pct !== undefined
    // Lo que un área pidió comprar y Gerencia no decidió no traba el cierre, pero se congela sin él: se dice antes.
    const espera = c.compras_area
    const esperaAGerencia =
      espera.por_aprobar === 0
        ? ''
        : ` No incluye ${espera.por_aprobar} OC de ${espera.por_aprobar === 1 ? 'un área que espera' : 'las áreas que esperan'} a Gerencia (${montoMixto(espera.por_aprobar_pen, espera.por_aprobar_usd)}).`
    return (
      <div id="cierre-del-costeo" className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-base)] border border-borde p-3 text-xs text-texto-suave" data-cierre="abierto">
        <div className="space-y-1">
          <p>
            {c.entregada_el
              ? `Se entregó el ${fecha(c.entregada_el)}. Al cerrar el costeo, el costo y el margen de hoy quedan congelados como el costo de la unidad.`
              : 'Cuando se entregue la unidad, cierra el costeo: el costo y el margen de ese día quedan congelados como el costo de la unidad.'}
          </p>
          <p data-acta={c.entregada_el ?? 'pendiente'}>
            {c.entregada_el ? (
              <Insignia tono="exito">Acta de entrega del {fecha(c.entregada_el)}</Insignia>
            ) : (
              <>
                <Insignia tono="aviso">Acta de entrega pendiente</Insignia> El taller todavía no registró la entrega en la OT.
              </>
            )}
          </p>
        </div>
        <CerrarCosteo
          codigo={codigo}
          resumen={`Hoy suma ${moneda(c.costo_pen)}${precio ? ` y deja un margen de ${porcentaje(c.venta?.margen_pct, 1)}` : ''}.${
            verPrecio && !c.venta ? ' Se congela sin margen: el código no tiene cotización aprobada.' : ''
          }${esperaAGerencia}`}
          sugerida={c.entregada_el ? `Entregada al cliente con su acta del ${fecha(c.entregada_el)}.` : ''}
        />
      </div>
    )
  }
  const diferencia = cambioDesdeElCierre(c.costo_pen, z.costo_pen)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-base)] border border-exito p-3 text-xs" data-cierre="cerrado">
      <div>
        <p className="text-texto">
          <Insignia tono="exito">Costeo cerrado</Insignia> el {fechaLarga(z.cerrado_en)}
          {z.cerrado_por && ` por ${z.cerrado_por}`}: <span className="tabular font-medium">{moneda(z.costo_pen)}</span>
          {verPrecio && z.margen_pct !== null && (
            <>
              , margen <span className="tabular font-medium">{porcentaje(z.margen_pct, 1)}</span>
            </>
          )}
          .
        </p>
        {verPrecio && z.margen_pct === null && c.venta?.margen_pct != null && (
          <p className="mt-1 text-aviso" data-margen-despues-del-cierre>
            La cotización tiene precio desde después del cierre, que quedó sin margen: reabre el costeo y ciérralo otra vez para congelarlo.
          </p>
        )}
        {diferencia !== 0 && (
          <p className="mt-1 text-aviso" data-despues-del-cierre={diferencia}>
            Desde el cierre el costo {diferencia > 0 ? 'subió' : 'bajó'} <span className="tabular">{moneda(Math.abs(diferencia))}</span>: hoy suma{' '}
            <span className="tabular">{moneda(c.costo_pen)}</span>. Si ese cambio es de la unidad, reabre el costeo y ciérralo otra vez.
          </p>
        )}
      </div>
      {cierra && <ReabrirCosteo codigo={codigo} />}
    </div>
  )
}

/** Las compras del código, en las partes que `comoSumanLasCompras` distingue. */
function lasCompras(c: ResumenCodigo) {
  const a = c.compras_area
  return {
    compras: c.compras,
    area: { compras: a.compras, monto: montoMixto(a.pen, a.usd), enCero: a.pen <= 0 && a.usd <= 0, enDolares: a.en_dolares > 0 },
    porAprobar: { compras: a.por_aprobar, monto: montoMixto(a.por_aprobar_pen, a.por_aprobar_usd) },
  }
}

/** «2 OS aprobadas · 1 por aprobar (S/ 700.00)»: lo que espera a Gerencia no suma todavía. */
function piesDeServicios(c: ResumenCodigo) {
  const aprobadas = c.servicios - c.servicios_por_aprobar
  if (c.servicios === 0) return 'Ninguna orden de servicio'
  const partes = [`${aprobadas} ${aprobadas === 1 ? 'OS aprobada' : 'OS aprobadas'}`]
  if (c.servicios_por_aprobar > 0) {
    const espera = [c.servicios_por_aprobar_pen > 0 && moneda(c.servicios_por_aprobar_pen), c.servicios_por_aprobar_usd > 0 && moneda(c.servicios_por_aprobar_usd, 'USD')]
      .filter(Boolean)
      .join(' + ')
    partes.push(`${c.servicios_por_aprobar} por aprobar${espera ? ` (${espera})` : ''}`)
  }
  return partes.join(' · ')
}

/** «2 RxH pagados · 1 por pagar (S/ 900.00)»: el que espera a Tesorería ya suma, porque se debe. */
function piesDeSubcontratos(c: ResumenCodigo) {
  if (c.subcontratos === 0) return 'Ningún recibo por honorarios'
  const pagados = c.subcontratos - c.subcontratos_por_pagar
  const partes = [`${pagados} RxH ${pagados === 1 ? 'pagado' : 'pagados'}`]
  if (c.subcontratos_por_pagar > 0) {
    const falta = [
      c.subcontratos_por_pagar_pen > 0 && moneda(c.subcontratos_por_pagar_pen),
      c.subcontratos_por_pagar_usd > 0 && moneda(c.subcontratos_por_pagar_usd, 'USD'),
    ]
      .filter(Boolean)
      .join(' + ')
    partes.push(`${c.subcontratos_por_pagar} por pagar${falta ? ` (${falta})` : ''}`)
  }
  return partes.join(' · ')
}

/** El detalle de una línea sin el número que ya va como su documento («SC-0012-2026 · Soldador» → «Soldador»). */
function sinElDocumento(detalle: string | null, documento: string | null) {
  if (!detalle || !documento) return detalle
  return detalle.startsWith(`${documento} · `) ? detalle.slice(documento.length + 3) : detalle
}

/**
 * «2 subcontratos · S/ 2,000.00 pagados · S/ 1,000.00 sin recibo»: lo pactado sin
 * recibo ya suma, como la OS aprobada que todavía no se paga (migración 20261210610000).
 */
function piesDeManoObraSubcontratada(c: ResumenCodigo) {
  const m = c.mano_obra_subcontratada
  if (m.subcontratos === 0 && m.pen + m.usd === 0) return 'Ningún subcontrato de mano de obra'
  return [
    m.subcontratos > 0 && `${m.subcontratos} ${m.subcontratos === 1 ? 'subcontrato' : 'subcontratos'}`,
    m.pagado_pen + m.pagado_usd > 0 && `${montoMixto(m.pagado_pen, m.pagado_usd)} pagado`,
    m.por_pagar > 0 && `${montoMixto(m.por_pagar_pen, m.por_pagar_usd)} con recibo por pagar`,
    m.por_recibir > 0 && `${montoMixto(m.por_recibir_pen, m.por_recibir_usd)} pactado sin recibo`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Cada pestaña carga solo lo suyo. */
async function Vista({
  vista,
  codigo,
  perfil,
  avance,
}: {
  vista: VistaCodigo
  codigo: string
  perfil: PerfilSesion
  avance: AvanceDeCodigo | undefined
}) {
  if (vista === 'archivos') return <VistaArchivos codigo={codigo} perfil={perfil} />
  if (vista === 'etapas') return <VistaEtapas codigo={codigo} />
  if (vista === 'ficha') return <VistaFicha codigo={codigo} perfil={perfil} />
  if (vista === 'planos') return <VistaPlanos codigo={codigo} />
  if (vista === 'materiales') return <VistaMateriales codigo={codigo} />
  if (vista === 'costeo') return <VistaCosteo codigo={codigo} perfil={perfil} />
  if (vista === 'personal') return <VistaPersonal codigo={codigo} />
  if (vista === 'documentos') return <VistaDocumentos codigo={codigo} perfil={perfil} />
  if (vista === 'facturacion') return <VistaFacturacion codigo={codigo} perfil={perfil} />
  return <VistaAvance codigo={codigo} perfil={perfil} avance={avance} />
}

/**
 * Cómo sale el porcentaje de arriba, con las mismas filas que la pestaña
 * «Etapas»: cada etapa con lo que vale. El número lo da la base
 * (`codigos_internos_avance`); aquí solo se muestra de dónde sale.
 */
async function ComoSaleElAvance({ codigo, avance }: { codigo: string; avance: AvanceDeCodigo | undefined }) {
  if (codigo === CODIGO_SIN_AVANCE) {
    return (
      <Tarjeta>
        <TarjetaCuerpo>
          <p className="text-sm font-medium text-texto">PLANTA no lleva avance</p>
          <p className="text-sm text-texto-suave">
            Agrupa el trabajo de la planta que no es de una unidad. Sus reportes diarios suman horas al costeo, pero no tiene etapas ni un final.
          </p>
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }
  if (!avance) {
    return (
      <Tarjeta>
        <TarjetaCuerpo>
          <p className="text-sm font-medium text-texto">Avance en {porcentaje(0)}</p>
          <p className="text-sm text-texto-suave">
            Recursos Humanos todavía no repartió las etapas de este código y ningún supervisor subió un reporte diario de él. El avance sale de
            las etapas que Recursos Humanos le da a cada área en «Tiempos de entrega» y de lo que cada área reporta.
          </p>
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }
  if (avance.fuente === 'REPORTES') {
    return (
      <Tarjeta>
        <TarjetaCuerpo>
          <p className="text-sm font-medium text-texto">Cómo sale el {porcentaje(avance.avance)}</p>
          <p className="text-sm text-texto-suave">
            Recursos Humanos todavía no repartió las etapas de este código, así que el avance es el promedio del último avance de cada trabajo
            del reporte diario, área por área (abajo). Cuando las reparta, el avance saldrá de ellas.
          </p>
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }
  const porPlanos = avance.fuente === 'PLANOS'
  const [etapas, planos, partes] = await Promise.all([
    etapasDeCodigo(codigo),
    porPlanos ? aporteDeLosPlanos(codigo) : Promise.resolve([]),
    porPlanos ? partesDelAvance(codigo) : Promise.resolve(null),
  ])
  // La etapa ya viene sin las actividades de un plano con porcentaje: ese cuenta por su lado.
  // Como en la base (migraciones 20261106100000 y 20261204700000): cuentan las etapas de
  // arriba, y la que tiene subetapas vale el promedio de ellas, salvo que ya terminó. La del
  // área que reporta por cronograma ya viene pesada por los días de sus actividades.
  const valeSola = (e: (typeof etapas)[number]) => (e.fin_real ? 100 : (e.avance_reportado ?? 0))
  const subetapasDe = (id: string) => etapas.filter((s) => s.padre_id === id)
  const valeDe = (e: (typeof etapas)[number]) => {
    const subs = subetapasDe(e.id)
    if (e.fin_real || subs.length === 0 || e.por_cronograma) return valeSola(e)
    return subs.reduce((t, s) => t + valeSola(s), 0) / subs.length
  }
  const listaEtapas = (
    <ul className="space-y-2">
      {etapas
        .filter((e) => !e.padre_id)
        .map((e, i) => {
          const vale = valeDe(e)
          const subs = subetapasDe(e.id)
          return (
            <li key={e.id} className="grid grid-cols-[1fr_8rem] items-center gap-3 text-sm" data-etapa={e.nombre} data-vale={Math.round(vale)}>
              <span className="min-w-0">
                <span className="text-texto">
                  {i + 1}. {e.nombre}
                </span>{' '}
                <span className="text-xs text-texto-suave">
                  {e.area ?? 'Sin área del taller'} ·{' '}
                  {e.fin_real
                    ? `terminada el ${fecha(e.fin_real)}`
                    : subs.length > 0
                      ? `sin terminar: el promedio de sus ${subs.length} actividades del cronograma${
                          e.por_cronograma ? ', por sus días de taller' : ''
                        } (${subs.map((x) => `${x.nombre} ${porcentaje(valeSola(x))}`).join(', ')})`
                      : e.avance_reportado !== null
                        ? porPlanos
                          ? 'sin terminar: lo que reporta su área fuera de los planos'
                          : 'sin terminar: lo que reporta su área'
                        : e.reportes > 0 && porPlanos
                          ? 'sin terminar: su área solo reportó planos con %, que cuentan arriba'
                          : e.reportes > 0 && !e.inicio_real
                            ? 'todavía no empieza'
                            : 'sin terminar y sin reporte diario'}
                </span>
              </span>
              <Progreso valor={vale} mostrarValor etiqueta={`Lo que vale ${e.nombre}`} />
            </li>
          )
        })}
    </ul>
  )
  if (avance.fuente !== 'PLANOS') {
    return (
      <Tarjeta data-como-sale>
        <TarjetaCabecera
          titulo={`Cómo sale el ${porcentaje(avance.avance)}`}
          ayuda="Es el promedio de las etapas de la unidad (las que Recursos Humanos le dio a cada área), todas con el mismo peso. La etapa terminada vale 100 %; la que tiene actividades en su cronograma, el promedio de ellas (si su área avanza por su cronograma, pesadas por sus días de taller); las demás, lo que su área reporta de este código en el reporte diario (el promedio del último avance de cada trabajo que reporta); sin reporte, o sin empezar cuando el área tiene otras etapas, 0 %. Cuando Diseño ponga a cada plano su porcentaje de la unidad, lo repartido en planos se medirá plano por plano."
        />
        <TarjetaCuerpo>{listaEtapas}</TarjetaCuerpo>
      </Tarjeta>
    )
  }

  // Lo que Diseño repartió en planos cuenta plano por plano; el resto, por las etapas.
  // Las cifras son las de la base, que es la que saca el porcentaje: aquí solo se pintan.
  const deLosPlanos = partes?.de_planos ?? 0
  const resto = Math.max(0, 100 - (partes?.peso ?? 0))
  const avanceResto = partes?.resto ?? 0
  const deLasEtapas = (resto * avanceResto) / 100
  const porEtapas = partes?.resto_por === 'ETAPAS'
  return (
    <Tarjeta data-como-sale>
      <TarjetaCabecera
        titulo={`Cómo sale el ${porcentaje(avance.avance)}`}
        descripcion={`${porcentaje(deLosPlanos, 1)} por los planos${resto > 0 ? ` + ${porcentaje(deLasEtapas, 1)} por ${porEtapas ? 'las etapas' : 'las actividades'} (el ${porcentajeCorto(resto)} que no está en planos)` : ''}`}
        ayuda="Diseño pone a cada plano el porcentaje de la unidad que representa. Cada plano aporta su porcentaje por lo que avanzó: lo último que reportó su área, o 100 % si la etapa de su área ya terminó. Lo que no se repartió en planos se mide por las etapas: su promedio, donde la terminada vale 100 % y la que no, el promedio de las actividades de su área que no son de un plano, porque el plano ya contó por su lado."
      />
      <TarjetaCuerpo className="space-y-4">
        <Tabla>
          <TablaCabecera>
            <TR>
              {/* En el teléfono «% unidad» va bajo el plano y la barra se achica:
                  con las cuatro columnas el nombre salía una palabra por línea. */}
              <TH>Plano</TH>
              <TH className="hidden text-right sm:table-cell">% unidad</TH>
              <TH className="w-20 sm:w-40">Avance</TH>
              <TH className="text-right">Aporta</TH>
            </TR>
          </TablaCabecera>
          <tbody>
            {[...planos].sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true })).map((p) => (
              <TR key={p.plano_id} data-plano={p.numero}>
                <TD>
                  <span className="font-mono">{p.numero}</span> · {p.nombre}
                  <span className="block text-xs text-texto-suave">
                    <span className="sm:hidden">{porcentajeCorto(p.peso)} de la unidad · </span>
                    {p.area} ·{' '}
                    {p.por_etapa
                      ? 'su etapa ya terminó'
                      : p.reportes > 0
                        ? `último reporte el ${fecha(p.ultima_fecha)}`
                        : 'sin reporte todavía'}
                  </span>
                </TD>
                <TD className="tabular hidden text-right sm:table-cell">{porcentajeCorto(p.peso)}</TD>
                <TD>
                  <Progreso valor={p.avance} alto="sm" mostrarValor etiqueta={`Avance del plano ${p.numero}`} />
                </TD>
                <TD className="tabular text-right">{porcentaje(p.aporte, 1)}</TD>
              </TR>
            ))}
          </tbody>
        </Tabla>
        {resto > 0 && (
          <div className="space-y-2" data-resto={resto}>
            <p className="text-sm font-medium text-texto">
              El {porcentajeCorto(resto)} que no está en planos, por {porEtapas ? 'las etapas' : 'las actividades'}: {porcentaje(avanceResto, 0)} en promedio
            </p>
            {etapas.length > 0 ? (
              listaEtapas
            ) : (
              <p className="text-sm text-texto-suave">Recursos Humanos todavía no repartió las etapas: se mide por el promedio de las actividades del reporte diario que no son de un plano.</p>
            )}
          </div>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

async function VistaAvance({ codigo, perfil, avance }: { codigo: string; perfil: PerfilSesion; avance: AvanceDeCodigo | undefined }) {
  const [filas, trabajos] = await Promise.all([avanceDelCodigo(codigo), actividadesDelCodigo(codigo)])
  const abreReporte = puede(perfil, ['reporte_diario.ver', 'reporte_diario.registrar'])

  type Reporte = { id: string; fecha: string; creado_en: string; asunto: string; area: string | null; estado: string; horas: number; personal_general: boolean; trabajos: typeof filas }
  const reportes = new Map<string, Reporte>()
  for (const f of filas) {
    const r = reportes.get(f.reporte_id) ?? {
      id: f.reporte_id,
      fecha: f.fecha,
      creado_en: f.creado_en,
      asunto: f.asunto,
      area: f.area,
      estado: f.estado,
      horas: f.horas_reporte,
      personal_general: f.personal_general,
      trabajos: [],
    }
    r.trabajos.push(f)
    reportes.set(f.reporte_id, r)
  }
  const lista = [...reportes.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en))

  const comoSale = <ComoSaleElAvance codigo={codigo} avance={avance} />

  if (lista.length === 0) {
    return (
      <>
        {comoSale}
        {avance && (
          <Tarjeta>
            <TarjetaCuerpo>
              <p className="text-sm font-medium text-texto">Sin reportes diarios de este código</p>
              <p className="text-sm text-texto-suave">
                Ningún supervisor subió un reporte diario de este código: las etapas sin terminar cuentan 0 %. En «Costeo» se ve lo que ya se gastó.
              </p>
            </TarjetaCuerpo>
          </Tarjeta>
        )}
      </>
    )
  }

  return (
    <>
      {comoSale}
      <Tarjeta>
        <TarjetaCabecera
          titulo="Cada trabajo con su último avance"
          ayuda={`El porcentaje que el supervisor de cada área puso la última vez que reportó cada trabajo; el subcontrato que quien lo lleva (Administración o Recursos Humanos) dio por terminado vale 100 %. ${
            avance?.fuente === 'ETAPAS' || avance?.fuente === 'PLANOS'
              ? `El de un plano con % de la unidad cuenta por su plano; ${
                  (avance?.etapas ?? 0) > 0
                    ? 'el promedio de los demás, área por área, es lo que vale la etapa de esa área mientras no termine.'
                    : 'el promedio de los demás es lo que vale la parte de la unidad que no está en planos.'
                }`
              : 'El avance del código es el promedio de estos.'
          }`}
        />
        <TarjetaCuerpo>
          <ul className="space-y-3">
            {trabajos.map((t) => (
              <li key={t.clave} className="text-sm" data-trabajo={t.descripcion} data-area={t.area ?? ''} data-cuenta={t.cuenta}>
                <div className="grid grid-cols-[1fr_8rem] items-center gap-3">
                  <span className="text-texto">
                    {t.descripcion}{' '}
                    <span className="text-xs text-texto-suave">
                      · {t.area ?? 'Sin área'}
                      {t.cuenta === 'PLANO' && ' · cuenta por su plano'}
                      {t.cuenta === 'NADA' && codigo !== CODIGO_SIN_AVANCE && ' · no cuenta en el avance: su área avanza por su cronograma'}
                    </span>
                  </span>
                  <Progreso valor={t.avance} mostrarValor etiqueta={`Avance de ${t.descripcion}`} />
                </div>
                <p className="text-xs text-texto-suave">
                  {t.historial.length > 1
                    ? t.historial.map((h) => `${porcentaje(h.avance)} el ${fecha(h.fecha)}`).join(' → ')
                    : `Reportado el ${fecha(t.ultima_fecha)}`}
                  {t.tipo === 'SUBCONTRATO' && t.avance === 100 && t.historial.at(-1)?.avance !== 100 && ' · terminado por quien lo lleva'}
                  {t.tipo === 'CRONOGRAMA' && ' · actividad del cronograma de su área'}
                </p>
              </li>
            ))}
          </ul>
        </TarjetaCuerpo>
      </Tarjeta>

      <Tarjeta>
        <TarjetaCabecera
          titulo="Reportes diarios"
          ayuda="Los reportes vigentes de este código, del más nuevo al más viejo. Los anulados no cuentan para el avance ni para las horas."
        />
        <TarjetaCuerpo>
          <ul className="space-y-3">
            {lista.map((r) => {
              const estado = ESTADO_REPORTE[r.estado as EstadoReporte] ?? ESTADO_REPORTE.POR_VALIDAR
              const cuerpo = (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-texto-suave first-letter:uppercase">
                        {fechaLarga(r.fecha)} · {r.area ?? 'Sin área'}
                      </p>
                      <p className="font-semibold text-texto">{r.asunto}</p>
                    </div>
                    <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {[...r.trabajos]
                      .sort((a, b) => a.trabajo_orden - b.trabajo_orden)
                      .map((t) => (
                        <li key={t.trabajo_orden} className="grid grid-cols-[1fr_6.5rem] items-center gap-3 text-xs">
                          <span className="text-texto">
                            {t.trabajo}
                            {t.horas !== null && t.horas > 0 && (
                              <span className="text-texto-suave">
                                {' '}
                                · {horasCortas(t.horas)}, {t.personas} {t.personas === 1 ? 'persona' : 'personas'}
                              </span>
                            )}
                          </span>
                          <Progreso valor={t.avance} alto="sm" mostrarValor etiqueta={`Avance de ${t.trabajo}`} />
                        </li>
                      ))}
                  </ul>
                  <p className="mt-2 text-xs text-texto-suave">
                    <span className="tabular">{horasCortas(r.horas)}</span> de personal{r.personal_general && ' · personal general'}
                  </p>
                </>
              )
              return (
                <li key={r.id} data-reporte={r.id}>
                  {abreReporte ? (
                    <Link href={`/reportes-diarios/${r.id}`} className="block rounded-[var(--radius-base)] border border-borde p-3 hover:border-acento">
                      {cuerpo}
                    </Link>
                  ) : (
                    <div className="rounded-[var(--radius-base)] border border-borde p-3">{cuerpo}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}

async function VistaCosteo({ codigo, perfil }: { codigo: string; perfil: PerfilSesion }) {
  const [lineas, compras, cambios] = await Promise.all([costeoDelCodigo(codigo), comprasDelCodigo(codigo), cambioDeServiciosDelCodigo(codigo)])
  const manoObra = lineas.filter((l) => l.fuente === 'MANO_OBRA' || l.fuente === 'MANO_OBRA_SIN_COSTO' || l.fuente === 'RECARGO_EXTRAS')
  const materiales = lineas.filter((l) => l.fuente === 'MATERIALES' || l.fuente === 'MATERIALES_SIN_PRECIO' || l.fuente === 'MERMA')
  // Lo que la base dice de cada OS en dólares: cuánto pesa en soles, con qué cambio y cuándo se emitió.
  // La fecha de la línea de una OS en dólares es el día de su cambio (el de su factura), no el día
  // en que se emitió: ese lo dice la base aparte, y por él se ordenan, como las que están en soles.
  const cambioDe = (l: (typeof lineas)[number]) => (l.referencia_id ? cambios.get(l.referencia_id) : undefined)
  const emitidaEl = (l: (typeof lineas)[number]) => cambioDe(l)?.emitida_el ?? l.fecha
  const servicios = lineas
    .filter((l) => l.fuente === 'SERVICIOS' || l.fuente === 'SERVICIOS_POR_APROBAR')
    .sort((a, b) => emitidaEl(b).localeCompare(emitidaEl(a)))
  const aprobados = servicios.filter((l) => l.fuente === 'SERVICIOS')
  const recibos = lineas.filter((l) => l.fuente === 'SUBCONTRATOS' || l.fuente === 'SUBCONTRATOS_POR_PAGAR')
  const manoObraSub = lineas.filter(
    (l) => l.fuente === 'MANO_OBRA_SUBCONTRATADA' || l.fuente === 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR' || l.fuente === 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR',
  )
  const gastos = lineas.filter((l) => l.fuente === 'GASTOS_DEL_MES' || l.fuente === 'GASTOS_OT' || l.fuente === 'COMPRAS_AREA' || l.fuente === 'CAJA')
  // La OC de un área no pasa por el almacén: ya está arriba, en «Gastos y caja».
  const sumaDeLaDeArea = new Map<string, number>()
  for (const l of lineas) {
    if (l.fuente === 'COMPRAS_AREA' && l.referencia_id) sumaDeLaDeArea.set(l.referencia_id, (sumaDeLaDeArea.get(l.referencia_id) ?? 0) + (l.monto ?? 0))
  }
  const enElCostoDe = ({ id, moneda: enQue }: { id: string; moneda: string }) => {
    const suma = sumaDeLaDeArea.get(id)
    // Con lo devuelto en céntimos: menos de medio céntimo es cero.
    return suma === undefined ? null : suma < 0.005 ? `Devuelta entera: ${enQue === 'USD' ? SOLO_LA_DIFERENCIA : 'no suma'}` : 'Ya sumada en «Gastos y caja»'
  }
  // La nota de cada OC la da su línea del costeo («Sin lo devuelto al proveedor que no se repone»): sin
  // ella, su importe no cuadraba con el del PDF y nada decía por qué.
  const notaDeLaCompra = new Map(lineas.flatMap((l) => (l.fuente === 'COMPRAS' && l.referencia_id && l.detalle ? [[l.referencia_id, l.detalle] as const] : [])))
  // Las que hizo otra área y esta cuenta no ve: la base dice cuáles son y de quién, sin proveedor ni número.
  const listadas = new Set(compras.map((oc) => oc.id))
  const ajenas = lineas.filter((l) => l.fuente === 'COMPRAS' && l.referencia_id && !listadas.has(l.referencia_id))
  const deOtrasAreas = comprasDeOtrasAreas(ajenas.length, ajenas.map((l) => (l.concepto ?? '').replace(/^Compra de /, '')).filter(Boolean))
  const suma = (ls: typeof lineas, m: 'PEN' | 'USD') => ls.reduce((n, l) => n + (l.moneda === m ? (l.monto ?? 0) : 0), 0)
  // Lo que los servicios aprobados pesan en el costo: los soles de cada OS (la que está en dólares,
  // con el monto en soles que guarda) y, aparte, los dólares de las que todavía no lo tienen. Null
  // sin dólares, o si de alguna en dólares no se leyó su cambio: no se da una suma a medias.
  // Repite la regla de `soles_de_la_linea_del_costeo` (migración 20261126998800): suma la aprobada
  // por su `monto_pen` y deja fuera la que no lo tiene. Si la base cambia qué OS cuenta, esto también;
  // lo vigila probar-costeo-de-la-os.mjs, que compara este renglón con el costo de la base.
  const enDolares = aprobados.filter((l) => l.moneda === 'USD')
  const enElCosto =
    enDolares.length === 0 || enDolares.some((l) => !cambioDe(l))
      ? null
      : {
          soles: Math.round((suma(aprobados, 'PEN') + enDolares.reduce((n, l) => n + (cambioDe(l)?.monto_pen ?? 0), 0)) * 100) / 100,
          sinCambio: Math.round(enDolares.reduce((n, l) => n + (cambioDe(l)?.monto_pen === null ? (l.monto ?? 0) : 0), 0) * 100) / 100,
        }
  // Las horas del recargo ya están en las del reporte: el recargo solo suma soles.
  const horasMo = manoObra.reduce((n, l) => n + (l.fuente === 'RECARGO_EXTRAS' ? 0 : (l.horas ?? 0)), 0)
  const abrePdf = puede(perfil, ['compras.ver', 'almacen.recibir'])
  const abreServicios = puede(perfil, ['compras.crear', 'compras.ver', 'compras.detraccion'])
  const abreSubcontratos = puede(perfil, ['subcontratos.gestionar', 'subcontratos.ver'])

  return (
    <>
      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Mano de obra propia"
          ayuda="Las horas del reporte diario y las que carga Recursos Humanos, a lo que cuesta la hora de cada persona; el recargo que la planilla diaria pagó por las horas extras y las trabajadas en domingo o feriado, repartido entre los códigos que esa persona trabajó ese día; y, cuando Recursos Humanos cierra la planilla de taller del mes, el ajuste: la diferencia entre el costo real de cada persona y lo que entró por sus horas, repartida por esas mismas horas. Las horas de quien todavía no tiene costo se muestran sin sumar hasta que RR. HH. se lo ponga."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Fecha</TH>
              <TH>Trabajo</TH>
              <TH className="text-right">Horas</TH>
              <TH className="text-right">Costo</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {manoObra.length === 0 ? (
              <SinDatos titulo="Sin horas en este código" descripcion="Llegan del reporte diario del supervisor o las carga RR. HH. en su costeo." />
            ) : (
              <>
                {manoObra.map((l, i) => (
                  <TR key={`${l.referencia_id ?? 'rrhh'}-${l.fecha}-${l.concepto}-${l.fuente}-${i}`}>
                    <TD className="tabular align-top whitespace-nowrap">{fecha(l.fecha)}</TD>
                    <TD className="align-top">
                      <p className="text-texto">{l.concepto}</p>
                      <p className="text-xs text-texto-suave">
                        {l.detalle}
                        {l.cantidad > 0 && ` · ${l.cantidad} ${l.cantidad === 1 ? 'persona' : 'personas'}`}
                        {/* Sus horas ya están en las del reporte: aquí solo se dicen, no se suman. */}
                        {l.fuente === 'RECARGO_EXTRAS' && ` · ${horasCortas(l.horas ?? 0)} con recargo`}
                      </p>
                    </TD>
                    <TD className="tabular text-right align-top whitespace-nowrap">
                      {/* El recargo y el ajuste de la planilla del mes no traen horas propias. */}
                      {l.fuente === 'RECARGO_EXTRAS' || l.horas === null ? <span className="text-texto-tenue">—</span> : horasCortas(l.horas)}
                    </TD>
                    <TD
                      className="tabular text-right align-top whitespace-nowrap"
                      data-recargo={l.fuente === 'RECARGO_EXTRAS' ? l.monto : undefined}
                    >
                      {l.fuente === 'MANO_OBRA_SIN_COSTO' ? <Insignia tono="aviso">Sin costo</Insignia> : moneda(l.monto)}
                    </TD>
                  </TR>
                ))}
                <TR className="font-semibold">
                  <TD colSpan={2}>Total</TD>
                  <TD className="tabular text-right whitespace-nowrap">{horasCortas(horasMo)}</TD>
                  <TD className="tabular text-right whitespace-nowrap">
                    {faltaElPrecio(suma(manoObra, 'PEN'), manoObra.filter((l) => l.fuente === 'MANO_OBRA_SIN_COSTO').length, 'Sin costo') ??
                      moneda(suma(manoObra, 'PEN'))}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden" data-mano-obra-subcontratada>
        <TarjetaCabecera
          titulo="Mano de obra subcontratada"
          ayuda="Los soldadores y demás oficios que Recursos Humanos subcontrata para este código. Cada subcontrato suma lo pactado desde que se registra, como una orden de servicio aprobada: de eso, cada recibo por honorarios va por su monto bruto (la retención también es parte de lo que cuesta), pagado o por pagar, y lo que todavía no tiene recibo va como «Sin recibo». Si los recibos pasan lo pactado, cuentan los recibos; terminado el subcontrato, cuesta lo que se facturó. Los anulados no aparecen."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Documento</TH>
              <TH>Trabajo</TH>
              <TH className="hidden sm:table-cell">Estado</TH>
              <TH className="text-right">Monto</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {manoObraSub.length === 0 ? (
              <SinDatos
                titulo="Ningún subcontrato de mano de obra con este código"
                descripcion="Recursos Humanos lo registra en Subcontratos de mano de obra, con el código interno y lo pactado."
              />
            ) : (
              <>
                {manoObraSub.map((l) => {
                  const estado =
                    l.fuente === 'MANO_OBRA_SUBCONTRATADA' ? (
                      <Insignia tono="exito">Pagado</Insignia>
                    ) : l.fuente === 'MANO_OBRA_SUBCONTRATADA_POR_PAGAR' ? (
                      <Insignia tono="aviso">Por pagar</Insignia>
                    ) : (
                      <Insignia tono="neutro">Sin recibo</Insignia>
                    )
                  return (
                    <TR key={`${l.fuente}-${l.referencia_id ?? l.documento}`} data-linea-mano-obra-subcontratada={l.fuente}>
                      <TD className="align-top">
                        {abreSubcontratos ? (
                          <Link
                            href={`/subcontratos?tipo=MANO_OBRA&estado=todos&codigo=${encodeURIComponent(codigo)}`}
                            className="font-medium whitespace-nowrap text-acento hover:underline"
                          >
                            {l.documento}
                          </Link>
                        ) : (
                          <p className="font-medium whitespace-nowrap text-texto">{l.documento}</p>
                        )}
                        <p className="tabular text-xs text-texto-suave">
                          {l.fuente === 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' ? `Saldo sin recibo · desde ${fecha(l.fecha)}` : `Recibo · ${fecha(l.fecha)}`}
                        </p>
                      </TD>
                      <TD className="align-top">
                        <p className="text-texto">{l.concepto}</p>
                        {/* Del saldo, el documento ya es el subcontrato: el detalle no lo repite. */}
                        <p className="text-xs text-texto-suave">{sinElDocumento(l.detalle, l.documento)}</p>
                        <p className="mt-1 sm:hidden">{estado}</p>
                      </TD>
                      <TD className="hidden align-top sm:table-cell">{estado}</TD>
                      <TD className="tabular text-right align-top whitespace-nowrap">{moneda(l.monto, l.moneda ?? 'PEN')}</TD>
                    </TR>
                  )
                })}
                <TR className="font-semibold">
                  <TD colSpan={2}>Total</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="tabular text-right whitespace-nowrap">
                    {moneda(suma(manoObraSub, 'PEN'))}
                    {suma(manoObraSub, 'USD') > 0 && <p>+ {moneda(suma(manoObraSub, 'USD'), 'USD')}</p>}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Materiales salidos del almacén"
          ayuda="Cada salida para este código a su precio: el que quedó en la salida, o el de la última compra del material hasta ese día, o el de la valorización del almacén. Lo que no tiene ninguno sale «Sin precio» y no se suma como cero. La merma que Diseño evaluó en la OT se suma sobre lo que tiene precio. También suma el IGV de las boletas de una parte y resta el descuento de las notas de crédito, que no salieron del almacén: van sin cantidad."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Fecha</TH>
              <TH>Material</TH>
              <TH className="text-right">Cantidad</TH>
              <TH className="hidden text-right sm:table-cell">Precio</TH>
              <TH className="text-right">Importe</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {materiales.length === 0 ? (
              <SinDatos titulo="Ninguna salida del almacén para este código" descripcion="Almacén las registra en el kardex con el código de la unidad o por su requerimiento." />
            ) : (
              <>
                {materiales.map((l, i) => (
                  <TR key={`${l.fuente}-${l.referencia_id ?? ''}-${l.documento ?? ''}-${i}`} data-material={l.fuente}>
                    <TD className="tabular align-top whitespace-nowrap">{fecha(l.fecha)}</TD>
                    <TD className="align-top">
                      <p className="text-texto">{l.concepto}</p>
                      <p className="text-xs text-texto-suave">
                        {[l.documento, l.detalle].filter(Boolean).join(' · ')}
                      </p>
                    </TD>
                    <TD className="tabular text-right align-top whitespace-nowrap">
                      {/* La merma, el IGV de una parte y la nota de crédito no son salidas: no tienen cantidad ni unidad. */}
                      {l.fuente === 'MERMA' || l.unidad === null ? '—' : `${cantidad(l.cantidad)} ${l.unidad}`}
                    </TD>
                    <TD className="tabular hidden text-right align-top sm:table-cell">
                      {l.precio_unitario === null ? '—' : precioUnitario(l.precio_unitario, l.moneda ?? 'PEN')}
                    </TD>
                    <TD className="tabular text-right align-top">
                      {l.fuente === 'MATERIALES_SIN_PRECIO' ? <Insignia tono="aviso">Sin precio</Insignia> : moneda(l.monto, l.moneda ?? 'PEN')}
                    </TD>
                  </TR>
                ))}
                <TR className="font-semibold">
                  <TD colSpan={2}>Total</TD>
                  <TD />
                  <TD className="hidden sm:table-cell" />
                  <TD className="tabular text-right">
                    {faltaElPrecio(suma(materiales, 'PEN') + suma(materiales, 'USD'), materiales.filter((l) => l.fuente === 'MATERIALES_SIN_PRECIO').length) ??
                      moneda(suma(materiales, 'PEN'))}
                    {suma(materiales, 'USD') > 0 && <p>+ {moneda(suma(materiales, 'USD'), 'USD')}</p>}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden" data-servicios>
        <TarjetaCabecera
          titulo="Órdenes de servicio"
          ayuda="Los trabajos de terceros para este código —torno, pintura, flete—, sin IGV. La aprobada por Gerencia suma al costo, porque no pasa por el almacén; la que espera su aprobación se muestra y no se suma todavía. Las rechazadas y las anuladas no aparecen. La que está en dólares pesa en el costo el monto en soles que guarda la orden, el mismo de Compras y de Tesorería: sale del tipo de cambio de la fecha de su factura o, mientras no la tiene, del que había al emitirla, y queda fijo cuando su detracción está depositada o la orden pagada. Si todavía no tiene monto en soles porque falta registrar el cambio de ese día, no suma hasta que Contabilidad lo registre."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>OS</TH>
              <TH>Servicio</TH>
              <TH className="hidden sm:table-cell">Gerencia</TH>
              <TH className="text-right">Importe</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {servicios.length === 0 ? (
              <SinDatos titulo="Ninguna orden de servicio con este código" descripcion="Logística pone el código interno al emitir la orden de servicio." />
            ) : (
              <>
                {servicios.map((l) => {
                  const aprobada = l.fuente === 'SERVICIOS'
                  const cambio = cambioDe(l)
                  return (
                    <TR key={l.referencia_id ?? l.documento} data-servicio={l.documento}>
                      <TD className="align-top">
                        {abreServicios ? (
                          <Link href={`/compras/servicios?codigo=${encodeURIComponent(codigo)}`} className="font-medium whitespace-nowrap text-acento hover:underline">
                            {l.documento}
                          </Link>
                        ) : (
                          <p className="font-medium whitespace-nowrap text-texto">{l.documento}</p>
                        )}
                        {/* Con el renglón del cambio debajo hay dos fechas: esta dice cuál es. */}
                        <p className="tabular text-xs text-texto-suave" data-emitida-el={emitidaEl(l)}>
                          {cambio ? `Emitida el ${fecha(emitidaEl(l))}` : fecha(emitidaEl(l))}
                        </p>
                        {/* En dólares, con qué cambio se hizo el monto en soles que guarda la OS, que es lo
                            que suma el costo: el día del cambio registrado del que sale; que ya no se mueve, y por
                            qué (con las palabras de la ayuda); o que todavía no tiene monto en soles, y de qué
                            día falta. */}
                        {cambio &&
                          (cambio.monto_pen === null ? (
                            // La insignia no parte en dos renglones: lleva solo «Sin cambio» y el día va
                            // al lado, o debajo en el teléfono, para que la columna no empuje el importe.
                            <p className="tabular mt-1 flex flex-wrap items-center gap-x-1 text-xs text-texto-suave" data-dia-de-la-linea={l.fecha} data-cambio-registrado-el="">
                              <Insignia tono="aviso">Sin cambio</Insignia> <span className="whitespace-nowrap">del {fecha(cambio.dia)}</span>
                            </p>
                          ) : cambio.registrado_el ? (
                            <p className="tabular text-xs text-texto-suave" data-dia-de-la-linea={l.fecha} data-cambio-registrado-el={cambio.registrado_el}>
                              Al cambio del {fecha(cambio.registrado_el)}
                            </p>
                          ) : cambio.origen ? (
                            <p className="text-xs text-texto-suave" data-dia-de-la-linea={l.fecha} data-cambio-registrado-el="" data-origen-del-cambio={cambio.origen}>
                              {cambio.origen.startsWith('DEPOSITADA') || cambio.origen === 'FIJA_SIN_FACTURA' ? 'Cambio fijo' : 'Al cambio que guarda la orden'}
                            </p>
                          ) : null)}
                      </TD>
                      <TD className="align-top">
                        <p className="text-texto">{l.concepto}</p>
                        <p className="text-xs text-texto-suave">{l.detalle}</p>
                        <p className="mt-1 sm:hidden">
                          <Insignia tono={aprobada ? 'exito' : 'aviso'}>{aprobada ? 'Aprobada' : 'Por aprobar'}</Insignia>
                        </p>
                      </TD>
                      <TD className="hidden align-top sm:table-cell">
                        <Insignia tono={aprobada ? 'exito' : 'aviso'}>{aprobada ? 'Aprobada' : 'Por aprobar'}</Insignia>
                      </TD>
                      <TD className={`tabular text-right align-top whitespace-nowrap ${aprobada ? '' : 'text-texto-suave'}`}>
                        {moneda(l.monto, l.moneda ?? 'PEN')}
                        {/* Lo que pesa en el costo: el monto en soles de la OS, el de Compras y Tesorería. */}
                        {cambio && cambio.monto_pen !== null && (
                          <p className="text-xs text-texto-suave" data-soles-de-la-os={cambio.monto_pen}>
                            <span className="sr-only">{aprobada ? 'En el costo: ' : 'En soles: '}</span>
                            {moneda(cambio.monto_pen)}
                          </p>
                        )}
                        {/* La aprobada sin monto en soles tampoco suma: sin esto, entre filas que
                            llevan sus soles debajo, el hueco se leía como que sí. */}
                        {(!aprobada || (cambio && cambio.monto_pen === null)) && <p className="text-xs text-texto-suave">no suma</p>}
                      </TD>
                    </TR>
                  )
                })}
                <TR className="font-semibold">
                  <TD colSpan={2}>
                    Total aprobado
                    {enElCosto && enElCosto.sinCambio > 0 && (
                      <p className="text-xs font-normal text-texto-suave">
                        <span className="tabular whitespace-nowrap">{moneda(enElCosto.sinCambio, 'USD')}</span> sin cambio, no suman
                      </p>
                    )}
                  </TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="tabular text-right whitespace-nowrap">
                    {moneda(suma(aprobados, 'PEN'))}
                    {suma(aprobados, 'USD') > 0 && <p>+ {moneda(suma(aprobados, 'USD'), 'USD')}</p>}
                    {/* Con dólares, el total va en dos monedas y cada fila dice sus soles debajo: aquí,
                        igual, la suma de lo que pesan, que es la parte de los servicios en el costo. */}
                    {enElCosto && (
                      <p className="text-xs font-normal text-texto-suave" data-servicios-en-el-costo={enElCosto.soles} data-servicios-sin-cambio={enElCosto.sinCambio}>
                        En el costo: {moneda(enElCosto.soles)}
                      </p>
                    )}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden" data-subcontratos>
        <TarjetaCabecera
          titulo="Otros subcontratos"
          ayuda="Los recibos por honorarios de los trabajos que Administración encargó a gente de fuera para este código, por su monto bruto: la retención también es parte de lo que cuesta. Todos suman al costo, pagados o no, porque el recibo ya se debe; el que espera a Tesorería se marca para saber cuánto falta pagar. Los anulados no aparecen. La mano de obra que subcontrata Recursos Humanos va arriba, en «Mano de obra subcontratada»."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Recibo</TH>
              <TH>Trabajo</TH>
              <TH className="hidden sm:table-cell">Tesorería</TH>
              <TH className="text-right">Bruto</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {recibos.length === 0 ? (
              <SinDatos titulo="Ningún recibo por honorarios con este código" descripcion="Administración registra el subcontrato con el código interno y sube cada recibo." />
            ) : (
              <>
                {recibos.map((l) => {
                  const pagado = l.fuente === 'SUBCONTRATOS'
                  const estado = <Insignia tono={pagado ? 'exito' : 'aviso'}>{pagado ? 'Pagado' : 'Por pagar'}</Insignia>
                  return (
                    <TR key={l.referencia_id ?? l.documento} data-recibo={l.documento}>
                      <TD className="align-top">
                        {abreSubcontratos ? (
                          <Link href={`/subcontratos?tipo=OTRO&estado=todos&codigo=${encodeURIComponent(codigo)}`} className="font-medium text-acento hover:underline">
                            {l.documento}
                          </Link>
                        ) : (
                          <p className="font-medium text-texto">{l.documento}</p>
                        )}
                        <p className="tabular text-xs text-texto-suave">{fecha(l.fecha)}</p>
                      </TD>
                      <TD className="align-top">
                        <p className="text-texto">{l.concepto}</p>
                        <p className="text-xs text-texto-suave">{l.detalle}</p>
                        <p className="mt-1 sm:hidden">{estado}</p>
                      </TD>
                      <TD className="hidden align-top sm:table-cell">{estado}</TD>
                      <TD className="tabular text-right align-top whitespace-nowrap">{moneda(l.monto, l.moneda ?? 'PEN')}</TD>
                    </TR>
                  )
                })}
                <TR className="font-semibold">
                  <TD colSpan={2}>Total</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="tabular text-right whitespace-nowrap">
                    {moneda(suma(recibos, 'PEN'))}
                    {suma(recibos, 'USD') > 0 && <p>+ {moneda(suma(recibos, 'USD'), 'USD')}</p>}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden" data-gastos-y-caja>
        <TarjetaCabecera
          titulo="Gastos y caja"
          ayuda="La parte de este código en los gastos del mes que registra Administración —luz, agua, celulares— y en el sueldo de la oficina: por sus horas del mes entre las unidades que trabajaron (los registrados antes del 20/10/2026, con su tasa o en partes iguales). Los trámites, comisiones y viáticos que Administración aprobó en la OT de la unidad. Lo que Administración, Recursos Humanos o Contabilidad compró directo para este código, desde que Gerencia lo aprueba, porque no pasa por el almacén: con factura, sin IGV; con boleta, entero. Y los egresos que Tesorería escribió en la caja diaria con este código. Los pagos de las OC, las OS y los recibos no entran aquí, porque ya se cuentan por su documento."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>Fecha</TH>
              <TH>Gasto</TH>
              <TH className="hidden text-right sm:table-cell">Total</TH>
              <TH className="text-right">A este código</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {gastos.length === 0 ? (
              <SinDatos
                titulo="Ningún gasto ni egreso de caja en este código"
                descripcion="Los gastos del mes y el sueldo de la oficina se reparten por las horas de cada unidad en el mes; los de la OT entran cuando Administración los aprueba; lo que compra un área, cuando lo aprueba Gerencia, y los egresos de caja cuando Tesorería les pone el código."
              />
            ) : (
              <>
                {gastos.map((l, i) => (
                  <TR key={`${l.fuente}-${l.referencia_id ?? ''}-${i}`} data-gasto={l.fuente}>
                    <TD className="tabular align-top whitespace-nowrap">{fecha(l.fecha)}</TD>
                    <TD className="align-top">
                      <p className="text-texto">{l.concepto}</p>
                      <p className="text-xs text-texto-suave">
                        {l.fuente === 'CAJA'
                          ? ['Caja diaria', l.detalle, l.documento].filter(Boolean).join(' · ')
                          : l.fuente === 'COMPRAS_AREA'
                            ? [l.documento, l.detalle].filter(Boolean).join(' · ')
                            : l.detalle}
                      </p>
                    </TD>
                    <TD className="tabular hidden text-right align-top whitespace-nowrap text-texto-suave sm:table-cell">
                      {l.precio_unitario === null ? '—' : moneda(l.precio_unitario, l.moneda ?? 'PEN')}
                    </TD>
                    <TD className="tabular text-right align-top whitespace-nowrap">{moneda(l.monto, l.moneda ?? 'PEN')}</TD>
                  </TR>
                ))}
                <TR className="font-semibold">
                  <TD colSpan={2}>Total</TD>
                  <TD className="hidden sm:table-cell" />
                  <TD className="tabular text-right whitespace-nowrap">
                    {moneda(suma(gastos, 'PEN'))}
                    {suma(gastos, 'USD') > 0 && <p>+ {moneda(suma(gastos, 'USD'), 'USD')}</p>}
                  </TD>
                </TR>
              </>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo="Compras con este código"
          ayuda="Las órdenes de compra sin IGV, menos las rechazadas. Esta lista no se suma: lo que compra Logística entra al almacén y se cuenta cuando sale para este código, y lo que compra un área se cuenta en «Gastos y caja» desde que Gerencia lo aprueba."
        />
        <Tabla>
          <TablaCabecera>
            <tr>
              <TH>OC</TH>
              <TH className="hidden sm:table-cell">Proveedor</TH>
              <TH>En qué va</TH>
              <TH className="text-right">Importe</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {compras.length === 0 ? (
              deOtrasAreas ? (
                <SinDatos titulo={deOtrasAreas} descripcion="Su proveedor y su número no los ve tu puesto. Lo que Gerencia ya aprobó está arriba, en «Gastos y caja»." />
              ) : (
                <SinDatos titulo="Ninguna compra con este código" descripcion="Logística, o el área que compra directo, pone el código en la OC al comprar para una unidad." />
              )
            ) : (
              compras.map((oc) => {
                const situacion = situacionCompra({ ...oc, validacion: validacionDeCompra(oc.validaciones) })
                // La base la da nombrada entera: el número, o «OC sin número» con la referencia debajo.
                const { numero, referencia } = partesDeNombreDeOc(oc.numero ?? 'OC sin número')
                return (
                  <TR key={oc.id} data-compra={oc.id}>
                    <TD className="align-top">
                      {abrePdf ? (
                        <a href={`/compras/${oc.id}/pdf`} className="font-medium text-acento hover:underline" target="_blank" rel="noopener">
                          {numero ?? 'OC sin número'}
                        </a>
                      ) : (
                        <p className="font-medium text-texto">{numero ?? 'OC sin número'}</p>
                      )}
                      {referencia && <p className="text-xs text-texto-suave">Ref. del proveedor: {referencia}</p>}
                      <p className="text-xs text-texto-suave">
                        {fecha(oc.fecha)}
                        {oc.requerimientos && ` · ${oc.requerimientos}`}
                      </p>
                      <p className="text-xs text-texto sm:hidden">{oc.proveedor}</p>
                      {/* En el teléfono, aquí: la columna del importe la partía en seis renglones. */}
                      {notaDeLaCompra.has(oc.id) && <p className="text-xs text-texto-suave sm:hidden">{notaDeLaCompra.get(oc.id)}</p>}
                      {enElCostoDe(oc) && <p className="text-xs text-texto-suave sm:hidden">{enElCostoDe(oc)}</p>}
                    </TD>
                    <TD className="hidden align-top sm:table-cell">{oc.proveedor}</TD>
                    <TD className="align-top">
                      {/* «La recibe Recursos Humanos» en un solo renglón dejaba el importe fuera del teléfono. */}
                      <Insignia className="max-sm:rounded-[var(--radius-base)] max-sm:whitespace-normal" tono={situacion.tono}>{situacion.etiqueta}</Insignia>
                    </TD>
                    <TD className="tabular text-right align-top">
                      <span className="whitespace-nowrap">{moneda(oc.monto, oc.moneda)}</span>
                      {oc.sin_precio > 0 && (
                        <p className="text-xs text-aviso">
                          {oc.sin_precio} de {oc.lineas} {oc.lineas === 1 ? 'línea' : 'líneas'} sin precio
                        </p>
                      )}
                      {notaDeLaCompra.has(oc.id) && (
                        <p className="hidden text-xs text-texto-suave sm:block" data-nota-de-la-compra>
                          {notaDeLaCompra.get(oc.id)}
                        </p>
                      )}
                      {enElCostoDe(oc) && (
                        <p className="hidden text-xs text-texto-suave sm:block" data-ya-en-el-costo>
                          {enElCostoDe(oc)}
                        </p>
                      )}
                    </TD>
                  </TR>
                )
              })
            )}
            {compras.length > 0 && deOtrasAreas && (
              <TR>
                <TD colSpan={4} className="text-xs text-texto-suave" data-compras-de-otras-areas>
                  {deOtrasAreas}: su proveedor y su número no los ve tu puesto.
                </TD>
              </TR>
            )}
          </tbody>
        </Tabla>
      </Tarjeta>
    </>
  )
}

async function VistaPersonal({ codigo }: { codigo: string }) {
  const personas = await personalDelCodigo(codigo)
  const horas = personas.reduce((n, p) => n + p.horas, 0)
  return (
    <Tarjeta className="overflow-hidden">
      <TarjetaCabecera
        titulo="Quién trabajó en este código"
        ayuda="Las horas de cada persona, del reporte diario y las cargadas por Recursos Humanos. Sin lo que cuesta cada una: eso lo ve solo RR. HH."
      />
      <Tabla>
        <TablaCabecera>
          <tr>
            <TH>Persona</TH>
            <TH className="text-right">Días</TH>
            <TH className="text-right">Horas</TH>
            <TH className="hidden sm:table-cell">Desde y hasta</TH>
          </tr>
        </TablaCabecera>
        <tbody>
          {personas.length === 0 ? (
            <SinDatos titulo="Nadie tiene horas en este código" descripcion="Llegan del reporte diario del supervisor o las carga RR. HH." />
          ) : (
            <>
              {personas.map((p) => (
                <TR key={p.trabajador_id} data-persona={p.trabajador_id}>
                  <TD className="align-top">
                    <p className="text-texto">{p.nombre}</p>
                    <p className="text-xs text-texto-suave">{p.cargo ?? 'Sin cargo'}</p>
                  </TD>
                  <TD className="tabular text-right align-top">{p.dias}</TD>
                  <TD className="tabular text-right align-top">
                    {horasCortas(p.horas)}
                    {p.horas_sin_costo > 0 && <p className="text-xs text-aviso">{horasCortas(p.horas_sin_costo)} sin costo</p>}
                  </TD>
                  <TD className="tabular hidden align-top text-xs text-texto-suave sm:table-cell">
                    {p.primer_dia === p.ultimo_dia ? fecha(p.primer_dia) : `${fecha(p.primer_dia)} al ${fecha(p.ultimo_dia)}`}
                  </TD>
                </TR>
              ))}
              <TR className="font-semibold">
                <TD colSpan={2}>
                  {personas.length} {personas.length === 1 ? 'persona' : 'personas'}
                </TD>
                <TD className="tabular text-right">{horasCortas(horas)}</TD>
                <TD className="hidden sm:table-cell" />
              </TR>
            </>
          )}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}

async function VistaDocumentos({ codigo, perfil }: { codigo: string; perfil: PerfilSesion }) {
  const documentos = await documentosDelCodigo(codigo)
  const enlace: Record<string, ((d: (typeof documentos)[number]) => string) | null> = {
    OT: puede(perfil, 'ordenes.ver') ? (d) => `/ordenes/${d.id}` : null,
    COTIZACION: puede(perfil, 'cotizaciones.ver_pdf_comercial') ? (d) => `/cotizaciones/pdf?q=${encodeURIComponent(d.numero)}` : null,
    UNIDAD: puede(perfil, ['clientes.ver', 'produccion.ver']) ? (d) => `/unidades/${d.id}` : null,
    REQUERIMIENTO: null,
    SERVICIO: puede(perfil, ['compras.crear', 'compras.ver', 'compras.detraccion'])
      ? () => `/compras/servicios?codigo=${encodeURIComponent(codigo)}`
      : null,
    VEHICULO: puede(perfil, ['vehiculos.registrar', 'vehiculos.ver']) ? (d) => `/vehiculos/${d.id}` : null,
  }
  const estado = (tipo: string, valor: string) =>
    tipo === 'REQUERIMIENTO'
      ? definir(ESTADO_REQUERIMIENTO_DEL_CODIGO, valor)
      : tipo === 'OT'
        ? definir(ESTADO_OT, valor)
        : tipo === 'SERVICIO'
          ? definir(ESTADO_SERVICIO_CODIGO, valor)
          : definir(ESTADO_DOCUMENTO_CODIGO, valor)

  return (
    <>
      <p className="text-sm text-texto-suave">
        Hoy la OT y la cotización se encuentran por la unidad: si en Unidades una unidad lleva este código, aquí salen su OT y la cotización PDF
        de esa OT. Los reportes, las salidas del almacén, los requerimientos, las compras y las órdenes de servicio llevan el código escrito a
        mano.
      </p>
      {Object.entries(TIPO_DOCUMENTO_CODIGO).map(([tipo, def]) => {
        const deTipo = documentos.filter((d) => d.tipo === tipo)
        const abrir = enlace[tipo]
        return (
          <Tarjeta key={tipo} data-tipo={tipo}>
            <TarjetaCabecera titulo={`${def.titulo}${deTipo.length > 0 ? ` (${deTipo.length})` : ''}`} />
            <TarjetaCuerpo>
              {deTipo.length === 0 ? (
                <SinDatos compacto titulo={def.vacio.replace(/\.$/, '')} />
              ) : (
                <ul className="divide-y divide-borde">
                  {deTipo.map((d) => {
                    const e = estado(tipo, d.estado)
                    return (
                      <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          {abrir ? (
                            <Link href={abrir(d)} className="font-medium text-acento hover:underline">
                              {d.numero}
                            </Link>
                          ) : (
                            <p className="font-medium text-texto">{d.numero}</p>
                          )}
                          {d.detalle && <p className="text-xs text-texto-suave">{d.detalle}</p>}
                        </div>
                        <div className="text-right">
                          <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
                          {d.fecha && <p className="tabular mt-0.5 text-xs text-texto-suave">{fecha(d.fecha)}</p>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </TarjetaCuerpo>
          </Tarjeta>
        )
      })}
    </>
  )
}

const ESTADO_DE_LA_CORRECCION = {
  VENTAS: 'Gerencia rechazó la corrección y Ventas tiene que subir otra',
  GERENCIA: 'Ventas la corrigió y Gerencia todavía no aprueba la versión nueva',
  SIN_SABER: 'Tiene una corrección sin aprobar',
}

/**
 * La cotización aprobada de este código y sus facturas de venta con cada cobro
 * y su voucher (migración 20261015124000). Solo lectura: factura Contabilidad y
 * cobra Tesorería, cada una en su pantalla.
 */
async function VistaFacturacion({ codigo, perfil }: { codigo: string; perfil: PerfilSesion }) {
  const puedeBajar = puede(perfil, PERMISOS_BAJAR_COTIZACION)
  const [cotizaciones, facturas] = await Promise.all([cotizacionesAprobadas(codigo), facturasDelCodigo(codigo)])
  // Quién tiene la corrección abierta lo dice el recorrido; sin él, solo que hay una.
  const enCorreccion = cotizaciones.flatMap((c) => (c.en_correccion && c.cotizacion_id ? [c.cotizacion_id] : []))
  const recorridos =
    enCorreccion.length === 0
      ? null
      : await recorridoDeCotizaciones(enCorreccion).catch((e: unknown) => {
          console.error('Código interno: no se pudo leer quién tiene la corrección de la cotización.', e)
          return null
        })
  const deMoneda = (m: string | null): CodigoMoneda => (m === 'USD' ? 'USD' : 'PEN')
  const otraMoneda = (m: CodigoMoneda): CodigoMoneda => (m === 'USD' ? 'PEN' : 'USD')
  return (
    <>
      <Tarjeta>
        <TarjetaCabecera
          titulo="Cotización aprobada"
          ayuda="Lo que se le cobra al cliente por este código. Contabilidad factura según ella."
        />
        <TarjetaCuerpo>
          {cotizaciones.length === 0 ? (
            <SinDatos
              compacto
              titulo="Ninguna cotización aprobada lleva este código"
              descripcion="Una cotización toma el código cuando Administración carga su OT con la unidad que lo lleva."
            />
          ) : (
            <ul className="divide-y divide-borde">
              {cotizaciones.map((c) => {
                const m = deMoneda(c.moneda)
                // De la cotización de varias unidades, este código es una: lo que le toca del total y lo
                // facturado y cobrado de esa unidad (migración 20261126998000). Con una sola, lo de la cotización.
                const unidad = c.unidades.length > 1 ? (c.unidades.find((u) => u.codigo === codigo) ?? null) : null
                const total = unidad ? unidad.parte : totalConIgv(c.monto_venta === null ? null : Number(c.monto_venta), c.incluye_igv)
                const facturas = unidad ? unidad.facturas : Number(c.facturas)
                const facturado = unidad ? unidad.facturado : Number(c.facturado)
                const cobrado = unidad ? unidad.cobrado : Number(c.cobrado)
                const facturadoOtra = unidad ? unidad.facturadoOtraMoneda : Number(c.facturado_otra_moneda)
                const cobradoOtra = unidad ? unidad.cobradoOtraMoneda : Number(c.cobrado_otra_moneda)
                const pdf = c.archivo_mime === 'application/pdf'
                return (
                  <li key={c.cotizacion_id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0" data-cotizacion={c.numero ?? undefined}>
                    <div className="min-w-0">
                      <p className="font-medium text-texto">
                        Cotización {c.numero}
                        {unidad && (
                          <span className="font-normal text-texto-suave" data-unidad={unidad.numero}>
                            {' '}
                            · unidad {unidad.numero} de {c.unidades.length}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-texto-suave">{c.cliente ?? 'Cliente sin registrar'}</p>
                      {c.en_correccion && (
                        <p className="text-xs text-aviso" data-correccion>
                          {ESTADO_DE_LA_CORRECCION[quienTieneLaCorreccion((c.cotizacion_id && recorridos?.get(c.cotizacion_id)) || []) ?? 'SIN_SABER']}: el
                          monto es el último aprobado y puede cambiar.
                        </p>
                      )}
                      {/* Lo facturado en la otra moneda va aparte: sumarlo mezclaba soles con dólares (20261126960000).
                          Facturada solo en la otra moneda, no se pinta «Facturado US$ 0.00»: diría que no se facturó nada. */}
                      {(facturas === 0 || facturado > 0 || facturadoOtra === 0) && (
                        <p className="tabular text-xs text-texto-suave">
                          {facturas === 0 ? 'Contabilidad aún no la factura' : `Facturado ${moneda(facturado, m)} · cobrado ${moneda(cobrado, m)}`}
                        </p>
                      )}
                      {facturadoOtra > 0 && (
                        <p className="tabular text-xs text-texto-suave" data-otra-moneda>
                          {facturado > 0 ? 'Y en ' : 'Facturada en '}
                          {nombreMoneda(otraMoneda(m))}: {facturado > 0 && 'facturado '}{moneda(facturadoOtra, otraMoneda(m))} · cobrado{' '}
                          {moneda(cobradoOtra, otraMoneda(m))}
                        </p>
                      )}
                      {c.url && (
                        <a
                          href={c.url}
                          target={pdf ? '_blank' : undefined}
                          rel="noreferrer"
                          data-visor-nombre={`Cotización ${c.numero ?? 'sin número'}`}
                          data-visor-detalle={c.cliente ?? undefined}
                          className="inline-flex min-h-11 items-center gap-1 text-xs text-acento hover:underline sm:min-h-0"
                        >
                          {pdf ? <FileText aria-hidden className="size-3.5" /> : <Download aria-hidden className="size-3.5" />}
                          {pdf ? 'Abrir la cotización' : 'Bajar la cotización'}
                        </a>
                      )}
                      {/* Guardado desde el visor, el PDF sale con el nombre interno del archivo. */}
                      {c.url && pdf && c.cotizacion_id && puedeBajar && (
                        <a
                          href={rutaParaBajarCotizacion(c.cotizacion_id)}
                          aria-label={`Descargar la cotización ${c.numero}`}
                          className="ml-4 inline-flex min-h-11 items-center gap-1 text-xs text-acento hover:underline sm:min-h-0"
                        >
                          <Download aria-hidden className="size-3.5" />
                          Descargar
                        </a>
                      )}
                    </div>
                    <strong className={unidad ? 'tabular text-left sm:text-right' : 'tabular text-right'}>
                      {total === null ? <span className="font-normal text-texto-suave">Sin total</span> : moneda(total, m)}
                      {unidad && total !== null && <span className="block text-xs font-normal text-texto-suave">lo que le toca a esta unidad</span>}
                    </strong>
                  </li>
                )
              })}
            </ul>
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      <Tarjeta>
        <TarjetaCabecera
          titulo={`Facturas de venta${facturas.length > 0 ? ` (${facturas.length})` : ''}`}
          ayuda={`Cada factura que registró Contabilidad, con los cobros que registró Tesorería y su voucher. Las anuladas salen tachadas.${facturas.some((f) => (f.unidades_de_la_cotizacion ?? 1) > 1) ? ' La factura por toda una cotización de varias unidades sale en el código de cada una, con lo que le toca.' : ''}`}
        />
        <TarjetaCuerpo className="space-y-3">
          {facturas.length === 0 ? (
            <SinDatos compacto titulo="Contabilidad todavía no registra una factura de este código" />
          ) : (
            facturas.map((f) => <FacturaDeVenta key={f.id} factura={f} delCodigo={codigo} />)
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}

/**
 * La cotización y la OT del código (`codigo_interno_recorrido`) y, para quien abre la cotización, su
 * recorrido del Plan 0. Lo que no se lee queda en `null` y la pantalla lo dice en su paso. De la
 * cotización de varias unidades, lo de toda la cotización y lo de la unidad de este código.
 */
async function leerElRecorrido(
  codigo: string,
  abreCotizacion: boolean,
): Promise<{ base: RecorridoDelCodigoBase | null; cotizacion: PasoDescrito[] | null | undefined }> {
  const base = await recorridoDelCodigo(codigo).catch((e: unknown) => {
    console.error('Código interno: no se pudieron leer la OT y la cotización del recorrido.', e)
    return null
  })
  const id = base?.cotizacion?.id
  if (!id || !abreCotizacion) return { base, cotizacion: undefined }
  const pasos = await recorridoDeCotizaciones([id])
    .then((m) => recorridoDeLaUnidad(describirRecorridoDeLaCotizacion(m.get(id) ?? []), base?.cotizacion?.unidad))
    .catch((e: unknown) => {
      console.error('Código interno: no se pudo leer el recorrido de la cotización.', e)
      return null
    })
  return { base, cotizacion: pasos }
}
