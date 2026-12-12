import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { hojasDelTrimestre, listarHojas, type HojaDeUnidad } from '@/lib/datos/documentacion-unidad'
import { generarLibroExcel, type ReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReportes, type ReportePdf } from '@/lib/documentos/reporte-tabla'
import { ACTIVIDAD, esActividad, PERMISOS_DOCUMENTACION, trimestreDeLaUrl } from '@/lib/dominio/documentacion-unidad'
import { fechaHora, hoyLima, puesto } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

const t = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '' : String(v))
/** «05/2026»: la fecha de montaje va en mes y año, como pide el formato. */
const mesAnio = (dia: string | null) => (dia ? `${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '')

/** Las columnas de «I. Fabricación», como el formato de PRODUCE. */
const FABRICACION = [
  { titulo: 'N.°', ancho: 6, pdf: { ancho: 24 } },
  { titulo: 'Tipo de vehículo fabricado', ancho: 22, pdf: { peso: 1.1 } },
  { titulo: 'Categoría', ancho: 11, pdf: { ancho: 50 } },
  { titulo: 'Marca', ancho: 16, pdf: { peso: 0.9 } },
  { titulo: 'Modelo', ancho: 16, pdf: { peso: 0.9 } },
  { titulo: 'Carrocería', ancho: 20, pdf: { peso: 1 } },
  { titulo: 'N.° de ejes', ancho: 9, pdf: { ancho: 40 } },
  { titulo: 'N.° de ruedas', ancho: 10, pdf: { ancho: 44 } },
  { titulo: 'Conjunto de ejes posteriores (fórmula rodante)', ancho: 22, pdf: { peso: 1 } },
  { titulo: 'VIN asignado', ancho: 22, pdf: { ancho: 112 } },
] as const

const filaFabricacion = (h: HojaDeUnidad, i: number) => [
  String(i + 1),
  t(h.tipo_vehiculo),
  t(h.categoria),
  t(h.marca),
  t(h.modelo),
  t(h.carroceria),
  t(h.ejes),
  t(h.ruedas),
  t(h.formula_rodante),
  t(h.vin),
]

/**
 * Las columnas de «II. Información de los vehículos modificados»: el vehículo
 * antes (de origen: tipo, categoría, marca, modelo, ejes, ruedas, VIN y años) y
 * después del montaje (carrocería, marca, modelo y su fecha). «Trabajo» dice si
 * fue montaje o modificación.
 */
const MODIFICADOS = [
  { titulo: 'N.°', ancho: 6, pdf: { ancho: 22 } },
  { titulo: 'Trabajo', ancho: 14, pdf: { ancho: 58 } },
  { titulo: 'Tipo de vehículo (origen)', ancho: 18, pdf: { peso: 1 } },
  { titulo: 'Categoría (origen)', ancho: 10, pdf: { ancho: 44 } },
  { titulo: 'Marca de origen', ancho: 16, pdf: { peso: 0.9 } },
  { titulo: 'Modelo de origen', ancho: 16, pdf: { peso: 0.9 } },
  { titulo: 'N.° de ejes (origen)', ancho: 9, pdf: { ancho: 34 } },
  { titulo: 'N.° de ruedas (origen)', ancho: 10, pdf: { ancho: 38 } },
  { titulo: 'N.° VIN de origen', ancho: 22, pdf: { ancho: 100 } },
  { titulo: 'Año de fabricación', ancho: 11, pdf: { ancho: 44 } },
  { titulo: 'Año de modificación', ancho: 11, pdf: { ancho: 50 } },
  { titulo: 'Carrocería (después)', ancho: 18, pdf: { peso: 0.9 } },
  { titulo: 'Marca (después)', ancho: 16, pdf: { peso: 0.8 } },
  { titulo: 'Modelo (después)', ancho: 16, pdf: { peso: 0.8 } },
  { titulo: 'Fecha de montaje (mm/aaaa)', ancho: 14, pdf: { ancho: 54 } },
] as const

const filaModificados = (h: HojaDeUnidad, i: number) => [
  String(i + 1),
  esActividad(h.actividad) ? ACTIVIDAD[h.actividad].etiqueta.toLocaleUpperCase('es-PE') : '',
  t(h.tipo_origen),
  t(h.categoria_origen),
  t(h.marca_origen),
  t(h.modelo_origen),
  t(h.ejes_origen),
  t(h.ruedas_origen),
  t(h.vin),
  t(h.anio_fabricacion),
  t(h.anio_modificacion),
  t(h.carroceria),
  t(h.marca),
  t(h.modelo),
  mesAnio(h.fecha),
]

/**
 * El reporte trimestral de PRODUCE en Excel o PDF (pedido 41 de
 * Administración): las dos tablas del formato con las unidades del trimestre,
 * todas o las que se marcaron. En el Excel, una hoja por tabla; en el PDF, una
 * tras otra. Lo baja quien ve la documentación.
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso([...PERMISOS_DOCUMENTACION])
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const trimestre = trimestreDeLaUrl(p.get('anio') ?? undefined, p.get('trimestre') ?? undefined, hoyLima())
  const pedidas = (p.get('unidades') ?? '').split(',').filter(Boolean)
  if (pedidas.some((id) => !z.guid().safeParse(id).success)) {
    return NextResponse.json({ error: 'Vuelve a cargar la pantalla y marca las unidades otra vez.' }, { status: 400 })
  }
  const elegidas = pedidas.length > 0 ? new Set(pedidas) : null

  const logo = leerLogoDocumento()
  const { fabricacion, modificados } = hojasDelTrimestre(await listarHojas(), trimestre.desde, trimestre.hasta)
  const fab = fabricacion.filter((h) => !elegidas || elegidas.has(h.unidad_id))
  const mod = modificados.filter((h) => !elegidas || elegidas.has(h.unidad_id))
  if (fab.length + mod.length === 0) {
    return NextResponse.json({ error: 'Ninguna de las unidades marcadas es de este trimestre: vuelve a cargar la pantalla.' }, { status: 400 })
  }

  const periodo = `${trimestre.etiqueta.toLocaleUpperCase('es-PE')} (TRIMESTRE ${trimestre.numero})`
  const generadoPor = puesto(perfil)
  const detalle = [
    elegidas ? `${fab.length + mod.length} unidades marcadas de ${fabricacion.length + modificados.length} del trimestre` : 'todas las unidades del trimestre',
    'por la fecha de fabricación o de montaje de su hoja',
  ]
  const archivo = `MW-REPORTE-TRIMESTRAL-PRODUCE-${trimestre.anio}-T${trimestre.numero}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  // Si la tabla sale vacía porque se quitaron sus unidades, se dice así: no es que no las hubo.
  const vacioFab = fabricacion.length > 0 ? 'Ninguna unidad marcada en esta tabla.' : 'Ningún vehículo fabricado en este trimestre.'
  const vacioMod = modificados.length > 0 ? 'Ninguna unidad marcada en esta tabla.' : 'Ningún montaje ni modificación en este trimestre.'
  const porActividad = (lista: HojaDeUnidad[]) =>
    Object.entries(ACTIVIDAD)
      .map(([valor, a]) => [a.etiqueta, lista.filter((h) => h.actividad === valor).length] as const)
      .filter(([, n]) => n > 0)
      .map(([etiqueta, n]) => `${etiqueta}: ${n}`)

  if (formato === 'excel') {
    const comun = { periodo, detalle, generadoEn: new Date(), generadoPor, logo: await logo }
    const hojas: ReporteExcel[] = [
      {
        ...comun,
        titulo: 'REPORTE TRIMESTRAL PRODUCE · I. FABRICACIÓN',
        hoja: 'I. Fabricación',
        vacio: vacioFab,
        columnas: FABRICACION.map((c) => ({ titulo: c.titulo, ancho: c.ancho })),
        filas: fab.map(filaFabricacion),
        totales: [`Vehículos fabricados: ${fab.length}`],
      },
      {
        ...comun,
        titulo: 'REPORTE TRIMESTRAL PRODUCE · II. VEHÍCULOS MODIFICADOS',
        hoja: 'II. Vehículos modificados',
        vacio: vacioMod,
        columnas: MODIFICADOS.map((c) => ({ titulo: c.titulo, ancho: c.ancho })),
        filas: mod.map(filaModificados),
        totales: [`Vehículos modificados: ${mod.length}`, ...(porActividad(mod).length > 1 ? [porActividad(mod).join(' · ')] : [])],
      },
    ]
    const contenido = await generarLibroExcel(hojas)
    return new NextResponse(new Uint8Array(contenido), {
      headers: {
        ...cabeceras,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${archivo}.xlsx"`,
      },
    })
  }

  const comun = { periodo, detalle, generado: fechaHora(new Date()), generadoPor, apaisado: true, nota: 'Sale de la hoja de documentación de cada unidad, que lleva quien lleva los trámites.' }
  const reportes: ReportePdf[] = [
    {
      ...comun,
      titulo: 'REPORTE TRIMESTRAL PRODUCE · I. FABRICACIÓN',
      vacio: vacioFab,
      columnas: FABRICACION.map((c) => ({ titulo: c.titulo, ...c.pdf })),
      filas: fab.map((h, i) => ({ celdas: filaFabricacion(h, i) })),
      totales: [`Vehículos fabricados: ${fab.length}`],
    },
    {
      ...comun,
      titulo: 'REPORTE TRIMESTRAL PRODUCE · II. VEHÍCULOS MODIFICADOS',
      vacio: vacioMod,
      columnas: MODIFICADOS.map((c) => ({ titulo: c.titulo, ...c.pdf })),
      filas: mod.map((h, i) => ({ celdas: filaModificados(h, i) })),
      totales: [`Vehículos modificados: ${mod.length}`],
    },
  ]
  const buffer = await renderToBuffer(<DocumentoReportes logo={await logo} titulo={`REPORTE TRIMESTRAL PRODUCE · ${periodo}`} reportes={reportes} />)
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      ...cabeceras,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${archivo}.pdf"`,
    },
  })
}
