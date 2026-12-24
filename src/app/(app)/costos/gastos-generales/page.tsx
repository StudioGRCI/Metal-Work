import { ChevronLeft, ChevronRight, FileText } from 'lucide-react'
import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cajaDeLosPagos, cuentasParaPagar } from '@/lib/datos/caja'
import { conceptosGastoGeneral, gastosGeneralesDelMes, gastosPagadosEntre, oficinaDelMes, repartoDelMes } from '@/lib/datos/gastos-generales'
import { laCajaAlAnular } from '@/lib/dominio/caja'
import { rangoDelPeriodo } from '@/lib/dominio/periodo'
import { cantidad, fecha, fechaHora, hoyLima, mesLargo, moneda, porcentaje } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AnularGastoDelMes, NuevoGastoDelMes } from './formularios'

export const metadata = { title: 'Gastos del mes' }

const MES = /^(\d{4})-(0[1-9]|1[0-2])$/

const GRUPO: Record<string, string> = { LOCAL: 'Servicios del local', OPERACION: 'Gastos de operación' }

/** El mes de al lado, como `YYYY-MM`, sin pasar por Date ni por husos. */
function otroMes(mes: string, delta: number) {
  const [a, m] = mes.split('-').map(Number)
  const total = a * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

const nombreDe = (u: { nombres: string; apellidos: string } | null) => (u ? `${u.nombres} ${u.apellidos}`.trim() : null)

/** Lo de cada moneda por separado, sin mezclarlas; sin nada, cero soles. */
function sumaPorMoneda(filas: { monto: number; moneda: string }[]) {
  const total = new Map<'PEN' | 'USD', number>()
  for (const f of filas) {
    if (f.moneda !== 'PEN' && f.moneda !== 'USD') continue
    total.set(f.moneda, Math.round(((total.get(f.moneda) ?? 0) + Number(f.monto)) * 100) / 100)
  }
  return total.size === 0 ? [{ moneda: 'PEN' as const, monto: 0 }] : (['PEN', 'USD'] as const).flatMap((m) => (total.has(m) ? [{ moneda: m, monto: total.get(m) ?? 0 }] : []))
}

/**
 * Lo que se paga cada mes y no es de una OT: los servicios del local (luz,
 * agua, internet…) y los gastos de operación (depreciación de maquinaria y
 * equipos). Desde la migración 20261212130000 lo registra Tesorería, cada pago
 * con su día y su comprobante, y Administración lo consulta con lo que se va
 * gastando en el año, el mes, la semana y el día, y su reporte (observaciones
 * de Administración, pedido 15). Cada gasto se reparte por horas entre las
 * unidades que trabajaron ese mes, y el sueldo de la oficina entra igual sin
 * que nadie lo escriba (DKS lo eligió el 2026-10-20).
 *
 * Escribe `tesoreria.gastos_del_mes` (Tesorería); leen también
 * `costos.gastos_generales` y `costos.ver`, igual que la política
 * `ver_gastos_generales_mes`.
 */
export default async function PaginaGastosGenerales({ searchParams }: PageProps<'/costos/gastos-generales'>) {
  const perfil = await exigirPermiso(['tesoreria.gastos_del_mes', 'costos.gastos_generales', 'costos.ver'])
  const params = await searchParams
  const pedido = typeof params.mes === 'string' ? params.mes : ''
  const hoy = hoyLima()
  const mes = MES.test(pedido) ? pedido : hoy.slice(0, 7)
  const puedeRegistrar = puede(perfil, 'tesoreria.gastos_del_mes')
  // De qué cuenta salió cada gasto lo ve quien lleva la caja: a los demás la base no se la muestra.
  const llevaLaCaja = puede(perfil, 'tesoreria.caja')
  // Entre qué unidades se reparte es del costeo: lo ven Administración y quien ve los costos, no Tesorería, que paga.
  const veReparto = puede(perfil, ['costos.gastos_generales', 'costos.ver'])
  // El total de la oficina lo ve quien ve los costos: el de cada código ya lo lleva dentro.
  const veOficina = puede(perfil, ['costos.gastos_generales', 'codigos_internos.ver', 'costos.ver'])
  const veCodigos = puede(perfil, 'codigos_internos.ver')

  // Lo que se va gastando, por el día del pago: en el año, el mes, la semana (lunes a domingo) y hoy.
  const anio = rangoDelPeriodo('anio', hoy, hoy)
  const tramos = (['anio', 'mes', 'semana', 'dia'] as const).map((p) => rangoDelPeriodo(p, hoy, hoy))

  const [conceptos, gastos, reparto, oficina, delAnio, cuentas] = await Promise.all([
    conceptosGastoGeneral(), gastosGeneralesDelMes(`${mes}-01`), veReparto ? repartoDelMes(`${mes}-01`) : Promise.resolve([]),
    veOficina ? oficinaDelMes(`${mes}-01`) : Promise.resolve({ monto: 0, sinPago: 0 }),
    gastosPagadosEntre(anio.primerDia, anio.ultimoDia, { conLosDeAntes: true }),
    // La cuenta de la que sale cada gasto: la caja diaria se mueve sola (20270104300000).
    puedeRegistrar && llevaLaCaja ? cuentasParaPagar() : Promise.resolve([]),
  ])
  const cajas = llevaLaCaja ? await cajaDeLosPagos('GASTO_DEL_MES', gastos.filter((g) => !g.concepto.startsWith('DEPRECIACION_')).map((g) => g.id)) : undefined
  const NOMBRE_DEL_TRAMO = { anio: `En ${hoy.slice(0, 4)}`, mes: `En ${mesLargo(`${hoy.slice(0, 7)}-01`)}`, semana: 'Esta semana', dia: 'Hoy' } as const
  const loGastado = tramos.map((r) => ({
    clave: r.periodo,
    titulo: NOMBRE_DEL_TRAMO[r.periodo],
    detalle: r.periodo === 'semana' ? r.etiqueta.replace('Semana del ', 'Del ') : r.periodo === 'dia' ? fecha(hoy) : null,
    // Los de antes, sin día de pago, cuentan en su año y en su mes; en la semana y el día no se sabe.
    // La depreciación no es un pago: no suma en lo que se va gastando.
    sumas: sumaPorMoneda(delAnio.filter((g) => {
      if (g.concepto.startsWith('DEPRECIACION_')) return false
      const dia = g.fecha_pago ?? (r.periodo === 'anio' || r.periodo === 'mes' ? g.periodo : null)
      return dia !== null && dia >= r.primerDia && dia <= r.ultimoDia
    })),
  }))
  const horasDelMes = reparto.reduce((n, r) => n + r.horas, 0)
  // Sin horas en el mes, lo registrado todavía no llega a ninguna unidad: se dice arriba, no solo en la ayuda.
  const esperan = reparto.length === 0 && gastos.some((g) => g.estado === 'ACTIVO')
  // La columna Reparto solo informa si el mes tiene gastos de antes, con tasa o en partes iguales.
  const conRepartoViejo = gastos.some((g) => g.reparto !== 'HORAS')
  const porCodigo = new Map(conceptos.map((c) => [c.codigo, c]))

  const totales = new Map<string, { grupo: string; moneda: 'PEN' | 'USD'; monto: number }>()
  for (const g of gastos) {
    if (g.estado !== 'ACTIVO' || (g.moneda !== 'PEN' && g.moneda !== 'USD')) continue
    const grupo = porCodigo.get(g.concepto)?.grupo ?? 'LOCAL'
    const clave = `${grupo}-${g.moneda}`
    const previo = totales.get(clave) ?? { grupo, moneda: g.moneda, monto: 0 }
    previo.monto += Number(g.monto)
    totales.set(clave, previo)
  }

  // Lo que se reparte por horas este mes, por moneda: los gastos vigentes que van
  // por horas (los de antes, con tasa o en partes iguales, van por otra vía) y el
  // sueldo de la oficina (en soles).
  const porHoras = (moneda: 'PEN' | 'USD') =>
    gastos.filter((g) => g.estado === 'ACTIVO' && g.reparto === 'HORAS' && g.moneda === moneda).reduce((n, g) => n + Number(g.monto), 0)
  const aRepartirPen = porHoras('PEN') + (reparto.length > 0 ? oficina.monto : 0)
  const aRepartirUsd = porHoras('USD')
  // La carga de cada unidad como la calcula la base: monto × horas / horas del
  // mes, al centavo, y el residuo del redondeo a la unidad con más horas, para
  // que la suma dé el total exacto y cuadre con el costeo de cada código.
  const cargaDe = (total: number) => {
    const centavos = new Map(reparto.map((r) => [r.codigo, horasDelMes > 0 ? Math.round((total * r.horas * 100) / horasDelMes) : 0]))
    const residuo = Math.round(total * 100) - [...centavos.values()].reduce((n, c) => n + c, 0)
    const mayor = reparto.reduce<(typeof reparto)[number] | null>((m, r) => (m === null || r.horas > m.horas ? r : m), null)
    if (mayor && residuo !== 0) centavos.set(mayor.codigo, (centavos.get(mayor.codigo) ?? 0) + residuo)
    return (codigo: string) => (centavos.get(codigo) ?? 0) / 100
  }
  const cargaPen = cargaDe(aRepartirPen)
  const cargaUsd = cargaDe(aRepartirUsd)

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Gastos del mes"
        ayuda="Servicios del local y gastos de operación. Los registra Tesorería al pagarlos, cada uno con su comprobante, y salen solos de la cuenta en Caja diaria (la depreciación no: no es un pago); Administración y Gerencia los consultan. Lo que un área compró con su orden de compra no va aquí: ya suma a su código desde que Gerencia lo aprueba. Cada gasto entra al mes de su consumo (la luz de noviembre pagada en diciembre es de noviembre) y se reparte por horas entre las unidades que trabajaron ese mes: cada una carga la parte de sus horas en el reporte diario o en el tareo de RR. HH. El sueldo de la oficina entra igual, solo, con lo que RR. HH. registra como pagado a cada persona de la oficina, menos las horas que esa persona ya cargó a algún código."
        acciones={puedeRegistrar && (
          <NuevoGastoDelMes hoy={hoy} mes={mes} cuentas={cuentas}
            conceptos={conceptos.map((c) => ({ codigo: c.codigo, nombre: c.nombre, grupo: c.grupo }))} />
        )}
      />

      <LoGastado tramos={loGastado} />

      <nav aria-label="Mes" className="mb-5 flex items-center gap-2">
        <Link href={`/costos/gastos-generales?mes=${otroMes(mes, -1)}`} aria-label="Mes anterior"
          className="inline-flex size-11 items-center justify-center rounded-[var(--radius-base)] border border-borde text-texto hover:bg-superficie-2 sm:size-9">
          <ChevronLeft aria-hidden className="size-4" />
        </Link>
        <span className="min-w-40 text-center text-base font-semibold text-texto first-letter:uppercase">{mesLargo(`${mes}-01`)}</span>
        <Link href={`/costos/gastos-generales?mes=${otroMes(mes, 1)}`} aria-label="Mes siguiente"
          className="inline-flex size-11 items-center justify-center rounded-[var(--radius-base)] border border-borde text-texto hover:bg-superficie-2 sm:size-9">
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </nav>

      {(totales.size > 0 || (reparto.length > 0 && oficina.monto > 0)) && (
        <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[...totales.values()].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.moneda.localeCompare(b.moneda)).map((t) => (
            <div key={`${t.grupo}-${t.moneda}`} className="rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2">
              <dt className="text-xs text-texto-suave">{GRUPO[t.grupo] ?? t.grupo}</dt>
              <dd className="tabular mt-1 text-lg font-semibold text-texto">{moneda(t.monto, t.moneda)}</dd>
            </div>
          ))}
          {reparto.length > 0 && oficina.monto > 0 && (
            <div className="rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2" data-sueldo-oficina>
              <dt className="text-xs text-texto-suave">Sueldo de la oficina</dt>
              <dd className="tabular mt-1 text-lg font-semibold text-texto">{moneda(oficina.monto)}</dd>
            </div>
          )}
        </dl>
      )}

      {veReparto && esperan && (
        <p className="mb-5 rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-gastos-esperan>
          Estos gastos todavía no cargan a ninguna unidad: nadie tiene horas en {mesLargo(`${mes}-01`)}. Se reparten solos en cuanto alguien las reporte.
        </p>
      )}

      <Tarjeta className="overflow-hidden">
        <TarjetaCabecera
          titulo={`Gastos de ${mesLargo(`${mes}-01`)}`}
          ayuda="Cada gasto se reparte por horas entre las unidades del cuadro «Cómo se reparte». Los registrados antes del 20/10/2026 con tasa o en partes iguales se siguen repartiendo así. Un gasto anulado deja de sumar y queda a la vista."
        />
        {/* Apilada: con la cuenta de la que salió, en el teléfono la primera columna se partía en siete renglones. */}
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              {/* Un tercio: con la cuenta de la que salió, a 1024 px le quedaban 122 px y cada gasto crecía a siete renglones. */}
              <TH className="md:w-1/3">Concepto</TH>
              <TH className="hidden md:table-cell">Detalle</TH>
              <TH>Comprobante</TH>
              {conRepartoViejo && <TH>Reparto</TH>}
              <TH className="text-right">Importe</TH>
              <TH className="hidden xl:table-cell">Registro</TH>
              {puedeRegistrar && <TH><span className="sr-only">Acción</span></TH>}
            </tr>
          </TablaCabecera>
          <tbody>
            {gastos.length === 0 ? (
              <SinDatos
                colSpan={(puedeRegistrar ? 7 : 6) - (conRepartoViejo ? 0 : 1)}
                titulo="Ningún gasto registrado en este mes"
                descripcion={puedeRegistrar
                  ? 'Registra cada pago de luz, agua o internet con su comprobante, y la depreciación del mes, con «Registrar gasto».'
                  : 'Tesorería registra aquí cada pago de los servicios del local y de la operación, con su comprobante.'}
              />
            ) : gastos.map((g) => {
              const concepto = porCodigo.get(g.concepto)
              const anulado = g.estado === 'ANULADO'
              const monedaGasto = g.moneda === 'USD' ? 'USD' : 'PEN'
              return (
                <TR key={g.id}>
                  <TD className="md:max-w-60">
                    <span className={`block text-sm font-medium ${anulado ? 'text-texto-suave line-through' : 'text-texto'}`}>{concepto?.nombre ?? g.concepto}</span>
                    <span className="block text-xs text-texto-suave">{GRUPO[concepto?.grupo ?? ''] ?? ''}</span>
                    <span className="block text-xs text-texto-suave md:hidden">{g.descripcion}</span>
                    {g.fecha_pago && (
                      <span className="tabular block text-xs text-texto-suave">
                        {g.concepto.startsWith('DEPRECIACION_') ? 'Registrado el' : 'Pagado el'} {fecha(g.fecha_pago)}
                        {!g.concepto.startsWith('DEPRECIACION_') && <CajaDeLaLinea cajas={cajas} id={g.id} tipo="pago" monedaDocumento={monedaGasto} />}
                      </span>
                    )}
                    {/* En el teléfono la columna Detalle no sale: el motivo de la anulación va aquí. */}
                    {anulado && (
                      <span className="mt-1 block text-xs text-peligro md:hidden">
                        Anulado{nombreDe(g.anulador) ? ` por ${nombreDe(g.anulador)}` : ''} el {fechaHora(g.anulado_en)}: {g.motivo_anulacion}
                      </span>
                    )}
                  </TD>
                  <TD className="hidden max-w-72 md:table-cell">
                    <span className="block text-sm break-words">{g.descripcion}</span>
                    {anulado && (
                      <span className="mt-1 block text-xs text-peligro">
                        Anulado{nombreDe(g.anulador) ? ` por ${nombreDe(g.anulador)}` : ''} el {fechaHora(g.anulado_en)}: {g.motivo_anulacion}
                      </span>
                    )}
                  </TD>
                  <TD><Comprobante g={g} /></TD>
                  {conRepartoViejo && (
                    <TD data-rotulo="Reparto">
                      {g.reparto === 'TASA'
                        ? <span className="tabular block text-sm">{cantidad(g.tasa)} % por código</span>
                        : g.reparto === 'HORAS'
                          ? <span className="block text-sm">Por horas</span>
                          : <span className="block text-sm">Partes iguales</span>}
                    </TD>
                  )}
                  <TD data-rotulo="Importe" className="tabular whitespace-nowrap md:text-right">
                    <span className={anulado ? 'text-texto-suave line-through' : ''}>{moneda(g.monto, monedaGasto)}</span>
                    {anulado && <Insignia tono="peligro" className="ml-2 md:hidden">Anulado</Insignia>}
                  </TD>
                  <TD className="hidden text-xs text-texto-suave xl:table-cell">
                    {nombreDe(g.registrador) ?? '—'}
                    <span className="block">{fechaHora(g.creado_en)}</span>
                  </TD>
                  {puedeRegistrar && (
                    <TD className="md:text-right">
                      {!anulado && (
                        <AnularGastoDelMes id={g.id} nombre={concepto?.nombre ?? 'el gasto'} monto={moneda(g.monto, monedaGasto)}
                          caja={g.concepto.startsWith('DEPRECIACION_') ? '' : laCajaAlAnular(cajas?.get(g.id))} />
                      )}
                    </TD>
                  )}
                </TR>
              )
            })}
          </tbody>
        </Tabla>
      </Tarjeta>


      {veReparto && (
      <Tarjeta className="mt-5 overflow-hidden" data-reparto-del-mes>
        <TarjetaCabecera
          titulo="Cómo se reparte"
          descripcion={reparto.length === 0
            ? '0 h en el mes.'
            : `${reparto.length} ${reparto.length === 1 ? 'unidad' : 'unidades'} con ${cantidad(horasDelMes)} h en el mes.`}
          ayuda="Cada unidad carga de cada gasto del mes, y del sueldo de la oficina, la parte de sus horas: las del reporte diario y las del tareo de RR. HH. PLANTA y OFICINA no son unidades y no reciben. El sueldo de la oficina es lo que RR. HH. registra como pagado a la gente de planilla administrativa (la de planilla de taller carga sus horas a cada unidad, sea del área que sea): cada pago, semanal, quincenal o mensual, entra por los días que caen en el mes, con sus aportes, y sin lo que esa persona ya cargó en horas a cualquier código (una unidad, PLANTA u OFICINA), que va en la mano de obra de ese código. Sin horas en el mes, los gastos esperan y se reparten en cuanto alguien reporte."
        />
        {oficina.sinPago > 0 && (
          <TarjetaCuerpo className="border-b border-borde text-sm text-aviso" data-oficina-sin-pago>
            {/* Sin cuántas personas: con el total al lado dejaría adivinar sueldos. */}
            Faltan pagos de la oficina en este mes: el sueldo de la oficina sale incompleto hasta que RR. HH. los registre.
          </TarjetaCuerpo>
        )}
        <Tabla className="max-w-2xl">
          <TablaCabecera>
            <tr>
              <TH>Unidad</TH>
              {/* En el teléfono las horas sobran: la parte ya las resume y la carga es lo que DKS pidió ver. */}
              <TH className="hidden text-right sm:table-cell">Horas</TH>
              <TH className="text-right">Parte de cada gasto</TH>
              {/* Lo que esa parte vale en plata este mes: los gastos en soles y el sueldo de la oficina (DKS, 27/10/2026: porcentaje y costo). */}
              <TH className="text-right">Carga del mes</TH>
            </tr>
          </TablaCabecera>
          <tbody>
            {reparto.length === 0 ? (
              <SinDatos colSpan={4} titulo="Sin horas en este mes"
                descripcion="Los gastos se reparten cuando los supervisores reporten horas en una unidad o RR. HH. las cargue en su tareo." />
            ) : reparto.map((r) => (
              <TR key={r.codigo}>
                <TD className="font-medium">
                  {veCodigos ? (
                    <Link href={`/codigos-internos/detalle?${new URLSearchParams({ codigo: r.codigo, vista: 'costeo' })}`}
                      className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">{r.codigo}</Link>
                  ) : r.codigo}
                </TD>
                <TD className="hidden tabular text-right sm:table-cell">{cantidad(r.horas)}</TD>
                <TD className="tabular text-right whitespace-nowrap">
                  {porcentaje(r.parte, 2)}
                  <span className="block text-xs text-texto-suave sm:hidden">{cantidad(r.horas)} h</span>
                </TD>
                <TD className="tabular text-right whitespace-nowrap">
                  {moneda(cargaPen(r.codigo))}
                  {aRepartirUsd > 0 && <span className="block text-xs text-texto-suave">+ {moneda(cargaUsd(r.codigo), 'USD')}</span>}
                </TD>
              </TR>
            ))}
          </tbody>
        </Tabla>
      </Tarjeta>
      )}

      {/* El reporte de lo pagado por año, mes, semana o día (pedido 15 de Administración). */}
      <div className="mt-5">
        <ReportePorPeriodo
          ruta="/costos/gastos-generales/reporte"
          hoy={hoy}
          que="los gastos pagados, con el nombre de su comprobante,"
          filtros={{}}
          detalle="sin los anulados ni la depreciación"
        />
      </div>
    </AvisoDeLaCaja>
  )
}

/** El enlace al comprobante del pago, o por qué no lo hay. */
function Comprobante({ g }: { g: { url: string | null; faltaArchivo: boolean; comprobante_ruta: string | null; comprobante_nombre: string | null; concepto: string } }) {
  if (g.url) {
    return (
      <a href={g.url} target="_blank" rel="noreferrer" data-visor-detalle={g.concepto} className="inline-flex min-h-11 max-w-48 items-center gap-1 text-xs font-medium text-acento hover:underline sm:min-h-0" data-comprobante-gasto>
        <FileText aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{g.comprobante_nombre ?? 'Comprobante'}</span>
      </a>
    )
  }
  if (g.comprobante_ruta) {
    return <span className="text-xs text-aviso">{g.faltaArchivo ? 'El archivo no está.' : 'No se pudo abrir: recarga la pantalla.'}</span>
  }
  return <span className="text-xs text-texto-suave">{g.concepto.startsWith('DEPRECIACION_') ? 'No es un pago' : 'Sin comprobante'}</span>
}

/** Cuánto se va gastando: en el año, el mes, la semana (lunes a domingo) y hoy, por el día del pago. */
function LoGastado({ tramos }: { tramos: { clave: string; titulo: string; detalle: string | null; sumas: { moneda: 'PEN' | 'USD'; monto: number }[] }[] }) {
  return (
    <section aria-labelledby="lo-gastado" className="mb-5" data-lo-gastado>
      <h2 id="lo-gastado" className="mb-2 text-sm font-semibold text-texto">
        Cuánto se va gastando <span className="font-normal text-texto-suave">al día de hoy, por el día del pago</span>
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tramos.map((t) => (
          <div key={t.clave} className="rounded-[var(--radius-base)] border border-borde bg-superficie px-3 py-2" data-tramo={t.clave}>
            <dt className="text-xs text-texto-suave first-letter:uppercase">{t.titulo}</dt>
            {t.detalle && <dd className="tabular text-xs text-texto-suave">{t.detalle}</dd>}
            {t.sumas.map((s, i) => (
              <dd key={s.moneda} className={i === 0 ? 'tabular mt-1 text-lg font-semibold text-texto' : 'tabular text-sm font-medium text-texto'}>
                {`${i > 0 ? '+ ' : ''}${moneda(s.monto, s.moneda)}`}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </section>
  )
}
