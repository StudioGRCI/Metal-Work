import { renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'

import { subcontratosDelPeriodo, type SubcontratoListado } from '@/lib/datos/subcontratos'
import { generarReporteExcel } from '@/lib/documentos/excel-reporte'
import { leerLogoDocumento } from '@/lib/documentos/logo'
import { DocumentoReporte } from '@/lib/documentos/reporte-tabla'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import {
  ESTADO_COSTO,
  ESTADO_SUBCONTRATO,
  PERMISOS_DE_LA_LISTA,
  cuentasDeSubcontrato,
  esperaDeGerencia,
  estadoDeSubcontrato,
  nombreDeAreaSubcontrato,
  nombreDeTipoSubcontrato,
} from '@/lib/dominio/subcontratos'
import { fecha, fechaHora, hoyLima, moneda, puesto } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

type Moneda = 'PEN' | 'USD'
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** En el PDF, «S/ 1,200.00» no se parte entre el símbolo y la cifra. */
const sinCorte = (texto: string) => texto.replace(/(S\/|US\$) /g, '$1 ')

/** «S/ 1,200.00 · US$ 3,500.00»: lo de cada moneda por separado, sin mezclarlas. */
function sumaPorMoneda(partes: { moneda: Moneda; monto: number }[]) {
  const total = new Map<Moneda, number>()
  for (const p of partes) total.set(p.moneda, (total.get(p.moneda) ?? 0) + p.monto)
  if (total.size === 0) return moneda(0)
  return (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [moneda(Math.round((total.get(m) ?? 0) * 100) / 100, m)] : [])).join(' · ')
}

/** El día por el que cuenta en el periodo: su inicio pactado, o el día en que se registró. */
const diaDelTrabajo = (s: SubcontratoListado) => s.fecha_inicio?.slice(0, 10) ?? fechaLima(s.creado_en)
const fechaLima = (instante: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(instante))

/**
 * Los trabajos de los contratistas por año, mes, semana (lunes a domingo) o
 * día, en Excel o PDF, con el logo (observaciones de Administración, pedidos 12
 * y 14): cada subcontrato con su contratista, el código, el área, lo pactado, el
 * costo frente a Gerencia, sus recibos por honorarios y lo pagado, y al final
 * cuántos trabajos tuvo cada contratista. Cuenta por el inicio pactado (o el día
 * de registro). Sin los anulados. Lo baja quien ve la lista, y sale lo que la
 * base le deja ver (`ver_subcontratos`).
 */
export async function GET(request: NextRequest) {
  const perfil = await exigirPermiso(PERMISOS_DE_LA_LISTA)
  const p = request.nextUrl.searchParams
  const formato = p.get('formato')
  if (formato !== 'excel' && formato !== 'pdf') {
    return NextResponse.json({ error: 'Elige si el reporte sale en Excel o en PDF.' }, { status: 400 })
  }
  const rango = rangoDelPeriodo(p.get('periodo'), p.get('fecha'), hoyLima())
  const pedido = p.get('tipo') === 'MANO_OBRA' || p.get('tipo') === 'OTRO' ? (p.get('tipo') as 'MANO_OBRA' | 'OTRO') : undefined
  // RR. HH. solo ve la mano de obra (`puede_ver_subcontrato_de_mano_obra`): el reporte lo dice así y no «los dos tipos».
  const soloManoObra = !['subcontratos.gestionar', 'subcontratos.pagar', 'subcontratos.ver'].some((x) => puede(perfil, x))
  const tipo = pedido ?? (soloManoObra ? 'MANO_OBRA' : undefined)
  const contratista = GUID.test(p.get('subcontratista') ?? '') ? (p.get('subcontratista') as string) : undefined
  const q = (p.get('q') ?? '').slice(0, 120)
  const palabras = palabrasDeBusqueda(q)

  const logo = leerLogoDocumento()
  const { filas: leidas, tope } = await subcontratosDelPeriodo(rango.primerDia, rango.ultimoDia, { tipo, subcontratistaId: contratista })
  const trabajos = leidas
    .filter((s) => coincide(palabras, [s.numero, s.subcontratista?.nombre, s.subcontratista?.ruc, s.codigo_interno, s.descripcion]))
    .sort((a, b) => diaDelTrabajo(a).localeCompare(diaDelTrabajo(b)) || a.numero.localeCompare(b.numero))

  const filas = trabajos.map((s) => {
    const c = cuentasDeSubcontrato(s.monto, s.recibos)
    const costo = s.costo_estado ? ESTADO_COSTO[s.costo_estado].etiqueta.replace('Costo ', '') : s.tipo === 'MANO_OBRA' ? 'De antes de la regla' : '—'
    // Lo que espera a Gerencia no se dice «por pagar»: Tesorería no lo paga todavía.
    const espera = esperaDeGerencia(s)
    const sinPagar = espera === 'OBSERVADO' ? 'espera a Gerencia (costo observado)' : espera ? 'espera a Gerencia' : 'por pagar'
    const recibos = s.recibos
      .filter((r) => !r.anulado_en)
      .map((r) => {
        const pago = r.pagos.find((g) => !g.anulado_en)
        return `RxH ${r.numero} del ${fecha(r.fecha_emision)}: bruto ${moneda(r.monto_bruto, s.moneda)}, neto ${moneda(r.monto_neto, s.moneda)}, ${pago ? `pagado el ${fecha(pago.fecha_pago)}` : sinPagar}`
      })
    return { s, c, costo, recibos }
  })

  // Cuántos trabajos tuvo cada contratista en el periodo (pedido 12), del que más al que menos.
  const porContratista = new Map<string, { nombre: string; trabajos: number; partes: { moneda: Moneda; monto: number }[] }>()
  for (const { s } of filas) {
    const clave = s.subcontratista?.id ?? 'otro'
    const fila = porContratista.get(clave) ?? { nombre: s.subcontratista?.nombre ?? 'Subcontratista', trabajos: 0, partes: [] }
    fila.trabajos += 1
    fila.partes.push({ moneda: s.moneda, monto: s.monto })
    porContratista.set(clave, fila)
  }
  const resumen = [...porContratista.values()]
    .sort((a, b) => b.trabajos - a.trabajos || a.nombre.localeCompare(b.nombre))
    .map((x) => `${x.nombre}: ${x.trabajos} ${x.trabajos === 1 ? 'trabajo' : 'trabajos'}, ${sumaPorMoneda(x.partes)} pactado`)

  const detalle = [
    'Cada trabajo cuenta por su inicio pactado o, si no lo tiene, por el día en que se registró · sin los anulados',
    tipo ? `solo ${tipo === 'MANO_OBRA' ? 'la mano de obra' : 'los otros terceros'}` : 'los dos tipos',
    ...(contratista && filas[0]?.s.subcontratista ? [`solo ${filas[0].s.subcontratista.nombre}`] : []),
    ...(palabras.length > 0 ? [`con la búsqueda «${q}»`] : []),
    ...(tope ? ['solo los primeros 5000: elige un periodo más corto para verlos todos'] : []),
  ]
  const totales = [
    `${filas.length} ${filas.length === 1 ? 'trabajo' : 'trabajos'}, ${porContratista.size} ${porContratista.size === 1 ? 'contratista' : 'contratistas'}`,
    `Pactado: ${sumaPorMoneda(filas.map(({ s }) => ({ moneda: s.moneda, monto: s.monto })))}`,
    `Pagado en bruto: ${sumaPorMoneda(filas.map(({ s, c }) => ({ moneda: s.moneda, monto: c.pagadoBruto })))}`,
    ...resumen,
  ]
  const generadoPor = puesto(perfil)
  const nombreArchivo = contratista && filas[0]?.s.subcontratista ? `-${filas[0].s.subcontratista.ruc}` : ''
  const archivo = `MW-TRABAJOS-DE-CONTRATISTAS${nombreArchivo}-${rango.paraArchivo}`
  const cabeceras = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const vacio = 'Ningún trabajo de contratistas en este periodo.'
  const titulo = 'REPORTE DE TRABAJOS DE CONTRATISTAS'

  if (formato === 'excel') {
    const contenido = await generarReporteExcel({
      titulo,
      periodo: rango.etiqueta,
      detalle,
      hoja: 'Trabajos',
      vacio,
      columnas: [
        { titulo: 'Día', ancho: 12, tipo: 'fecha' },
        { titulo: 'Subcontrato', ancho: 14 },
        { titulo: 'Contratista', ancho: 32 },
        { titulo: 'RUC', ancho: 14 },
        { titulo: 'Tipo', ancho: 14 },
        { titulo: 'Código interno', ancho: 16 },
        { titulo: 'Área', ancho: 13 },
        { titulo: 'Trabajo', ancho: 44 },
        { titulo: 'Inicio pactado', ancho: 12, tipo: 'fecha' },
        { titulo: 'Fin pactado', ancho: 12, tipo: 'fecha' },
        { titulo: 'Inicio real', ancho: 12, tipo: 'fecha' },
        { titulo: 'Fin real', ancho: 12, tipo: 'fecha' },
        { titulo: 'Estado', ancho: 12 },
        { titulo: 'Costo', ancho: 16 },
        { titulo: 'Moneda', ancho: 9 },
        { titulo: 'Pactado', ancho: 14, tipo: 'dinero' },
        { titulo: 'Recibos', ancho: 9, tipo: 'entero' },
        { titulo: 'Recibido bruto', ancho: 14, tipo: 'dinero' },
        { titulo: 'Retenido', ancho: 12, tipo: 'dinero' },
        { titulo: 'Pagado neto', ancho: 14, tipo: 'dinero' },
        { titulo: 'Por pagar', ancho: 14, tipo: 'dinero' },
        { titulo: 'Saldo', ancho: 14, tipo: 'dinero' },
        { titulo: 'Recibos por honorarios', ancho: 60 },
      ],
      filas: filas.map(({ s, c, costo, recibos }) => [
        diaDelTrabajo(s),
        s.numero,
        s.subcontratista?.nombre ?? '',
        s.subcontratista?.ruc ?? '',
        nombreDeTipoSubcontrato(s.tipo),
        s.codigo_interno,
        nombreDeAreaSubcontrato(s.area_codigo) ?? 'Sin área',
        s.descripcion,
        s.fecha_inicio?.slice(0, 10) ?? null,
        s.fecha_fin?.slice(0, 10) ?? null,
        s.inicio_real?.slice(0, 10) ?? null,
        s.fin_real?.slice(0, 10) ?? null,
        ESTADO_SUBCONTRATO[estadoDeSubcontrato(s.estado)].etiqueta,
        costo,
        s.moneda === 'USD' ? 'Dólares' : 'Soles',
        s.monto,
        c.recibos,
        c.recibido,
        c.retenido,
        c.pagado,
        c.porPagar,
        c.saldo,
        recibos.join(' | ') || 'Sin recibos',
      ]),
      totales,
      generadoEn: new Date(),
      generadoPor,
      logo: await logo,
    })
    return new NextResponse(new Uint8Array(contenido), {
      headers: {
        ...cabeceras,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${archivo}.xlsx"`,
      },
    })
  }

  const buffer = await renderToBuffer(
    <DocumentoReporte
      logo={await logo}
      r={{
        titulo,
        periodo: rango.etiqueta,
        detalle,
        apaisado: true,
        detalleALoAncho: true,
        vacio,
        columnas: [
          { titulo: 'Día', ancho: 58 },
          { titulo: 'Subcontrato', ancho: 66, negrita: true },
          { titulo: 'Contratista', peso: 1.3 },
          // Ancho fijo: un código interno largo («SHL-2025-0103-PLA») se montaba sobre «Trabajo».
          { titulo: 'Código y área', ancho: 110 },
          { titulo: 'Trabajo', peso: 1.8 },
          { titulo: 'Estado y costo', peso: 0.9 },
          { titulo: 'Pactado', ancho: 84, derecha: true },
          { titulo: 'Pagado en bruto', ancho: 84, derecha: true },
          { titulo: 'Saldo', ancho: 84, derecha: true },
        ],
        filas: filas.map(({ s, c, costo, recibos }) => ({
          celdas: [
            fecha(diaDelTrabajo(s)),
            s.numero,
            `${s.subcontratista?.nombre ?? '—'}\nRUC ${s.subcontratista?.ruc ?? '—'}`,
            `${s.codigo_interno}\n${nombreDeAreaSubcontrato(s.area_codigo) ?? 'Sin área'}`,
            s.descripcion,
            `${ESTADO_SUBCONTRATO[estadoDeSubcontrato(s.estado)].etiqueta}${s.tipo === 'MANO_OBRA' ? ` · costo ${costo.toLowerCase()}` : ''}`,
            sinCorte(moneda(s.monto, s.moneda)),
            sinCorte(moneda(c.pagadoBruto, s.moneda)),
            sinCorte(moneda(c.saldo, s.moneda)),
          ],
          detalle: recibos.length > 0 ? recibos.map(sinCorte) : undefined,
        })),
        totales: totales.map(sinCorte),
        nota: 'Los subcontratos y sus recibos los registra Administración (otros terceros) o Recursos Humanos (mano de obra); el costo de la mano de obra lo aprueba Gerencia y los pagos los registra Tesorería.',
        generado: fechaHora(new Date()),
        generadoPor,
      }}
    />,
  )
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      ...cabeceras,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${archivo}.pdf"`,
    },
  })
}
