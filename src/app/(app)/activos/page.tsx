import Link from 'next/link'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { listaDeActivos, type ActivoDeLaLista } from '@/lib/datos/activos'
import { cuentasParaPagar } from '@/lib/datos/caja'
import {
  DIAS_DE_AVISO,
  ESTADO_ACTIVO,
  TIPO_ACTIVO,
  TIPO_POLIZA,
  nombreDelActivo,
  pagoDePoliza,
  polizaDeLaLista,
  polizaVigente,
  pagadoEnOtraMoneda,
  pagadoEnSuMoneda,
  pideSoat,
  vigenciaDePoliza,
  type TipoPoliza,
} from '@/lib/dominio/activos'
import { fecha, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AvisoDelPago, FormularioActivo, RegistrarPago } from './formularios'

/** El verde del pago hecho desde «Por pagar»: la fila sale de la lista al pagarse. */
const AVISO_POR_PAGAR = 'activos:por-pagar:aviso'

export const metadata = { title: 'Control de activos' }

const FILTROS = {
  transferidos: { estados: ['VENDIDO', 'TRASPASADO'], titulo: 'Vendidos o traspasados' },
  baja: { estados: ['DADO_DE_BAJA'], titulo: 'Dados de baja' },
  todos: { estados: ['EN_USO', 'VENDIDO', 'TRASPASADO', 'DADO_DE_BAJA'], titulo: 'Todos' },
} as const
type Filtro = keyof typeof FILTROS

const monedaDe = (m: string | null) => (m === 'USD' ? 'USD' : 'PEN')


/** La insignia de una póliza en la lista: su vigencia, o que falta. */
function EstadoDePoliza({ a, tipo, hoy }: { a: ActivoDeLaLista; tipo: TipoPoliza; hoy: string }) {
  const p = polizaVigente(a.polizas, tipo)
  if (!p) {
    // El SOAT es obligatorio para el vehículo que circula; el seguro, no.
    if (a.estado === 'EN_USO' && pideSoat(a) && tipo === 'SOAT') return <Insignia tono="peligro">Sin SOAT</Insignia>
    // La máquina y el vehículo sin placa no llevan SOAT: «Sin SOAT» se leía como una falta.
    if (tipo === 'SOAT' && !pideSoat(a)) return <span className="text-xs text-texto-suave"><span aria-hidden>—</span><span className="sr-only">No lleva SOAT</span></span>
    return <span className="text-xs text-texto-suave">Sin seguro</span>
  }
  if (a.estado !== 'EN_USO') return <span className="tabular text-xs text-texto-suave">Hasta {fecha(p.vigente_hasta)}</span>
  const v = vigenciaDePoliza(p, hoy)
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Insignia tono={v.tono}>{v.etiqueta}</Insignia>
      <span className="tabular text-xs text-texto-suave">Hasta {fecha(p.vigente_hasta)}</span>
    </span>
  )
}

/**
 * El control de activos de Metal Work (observaciones de Administración, entrega
 * 5, pedidos 18 a 21): las unidades y equipos de la empresa con su placa, su
 * modelo y su VIN, su SOAT y su seguro con el vencimiento, lo que Tesorería
 * pagó con su comprobante, y la venta o el traspaso con sus documentos
 * notariales. Administración registra (`activos.gestionar`), Tesorería paga
 * (`activos.pagar`), Contabilidad y Gerencia consultan (`activos.ver`): los
 * mismos que la política `ver_activos` (`activos_ve()`).
 */
export default async function PaginaActivos({ searchParams }: PageProps<'/activos'>) {
  const perfil = await exigirPermiso(['activos.gestionar', 'activos.pagar', 'activos.ver'])
  const params = await searchParams
  const pedido = typeof params.estado === 'string' ? params.estado : ''
  const filtro: Filtro | null = pedido in FILTROS ? (pedido as Filtro) : null
  const hoy = hoyLima()
  const gestiona = puede(perfil, 'activos.gestionar')
  // Paga quien además lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const paga = puede(perfil, 'activos.pagar') && puede(perfil, 'tesoreria.caja')

  const [activos, cuentas] = await Promise.all([
    listaDeActivos(),
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20270104300000).
    paga ? cuentasParaPagar() : Promise.resolve([]),
  ])
  const enUso = activos.filter((a) => a.estado === 'EN_USO')
  const cuenta = {
    enUso: enUso.length,
    transferidos: activos.filter((a) => a.estado === 'VENDIDO' || a.estado === 'TRASPASADO').length,
    baja: activos.filter((a) => a.estado === 'DADO_DE_BAJA').length,
  }
  const estados: readonly string[] = filtro ? FILTROS[filtro].estados : ['EN_USO']
  const visibles = activos.filter((a) => estados.includes(a.estado))

  // Lo que vence en 30 días o ya venció, de la póliza que vale de cada tipo, y
  // el vehículo en uso sin SOAT: lo mismo que mira la revisión diaria.
  type Vence = { a: ActivoDeLaLista; tipo: TipoPoliza; p: ActivoDeLaLista['polizas'][number] | null; dias: number }
  const vencen = enUso.flatMap((a) =>
    (['SOAT', 'SEGURO'] as const).flatMap((tipo): Vence[] => {
      const p = polizaVigente(a.polizas, tipo)
      if (!p) return pideSoat(a) && tipo === 'SOAT' ? [{ a, tipo, p: null, dias: -Infinity }] : []
      // -Infinity: el vehículo sin SOAT va primero, antes que lo vencido.
      const v = vigenciaDePoliza(p, hoy)
      return v.dias <= DIAS_DE_AVISO ? [{ a, tipo, p, dias: v.dias }] : []
    }),
  ).sort((x, y) => x.dias - y.dias)

  // Lo que Tesorería tiene por pagar: la póliza que vale de cada activo en uso, sin pago que la cubra.
  const porPagar = enUso.flatMap((a) =>
    (['SOAT', 'SEGURO'] as const).flatMap((tipo) => {
      const p = polizaDeLaLista(a, tipo, hoy)
      if (!p) return []
      const pago = pagoDePoliza({ monto: p.monto === null ? null : Number(p.monto), moneda: p.moneda }, a.pagos.filter((g) => g.poliza_id === p.id))
      return pago.etiqueta === 'Pagado' ? [] : [{ a, tipo, p, pago }]
    }),
  ).sort((x, y) => x.p.vigente_hasta.localeCompare(y.p.vigente_hasta))

  const tarjetaVencimientos = (
        <Tarjeta data-vencimientos>
          <TarjetaCabecera
            titulo="SOAT y seguro por vencer"
            descripcion={vencen.length === 0 ? null : `${vencen.length} en los próximos ${DIAS_DE_AVISO} días o vencidos`}
            ayuda={`Lo que vence en ${DIAS_DE_AVISO} días o menos, lo vencido, y los vehículos con placa en uso sin SOAT cargado. Se cuenta la póliza que vence más tarde de cada tipo: la anterior ya se renovó.`}
          />
          {vencen.length === 0 ? (
            <TarjetaCuerpo>
              <SinDatos compacto titulo={`Nada vence en los próximos ${DIAS_DE_AVISO} días`}
                descripcion={cuenta.enUso === 0 ? 'Cuando haya activos en uso, aquí sale el SOAT o el seguro que esté por vencer.' : 'Todos los activos en uso tienen su SOAT y su seguro al día.'} />
            </TarjetaCuerpo>
          ) : (
            <ul className="divide-y divide-borde">
              {vencen.map(({ a, tipo, p }) => {
                const v = p ? vigenciaDePoliza(p, hoy) : null
                return (
                  <li key={`${a.id}-${tipo}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3" data-vence={tipo}>
                    <div className="min-w-0">
                      <Link href={`/activos/${a.id}`} className="font-medium text-acento hover:underline">{nombreDelActivo(a)}</Link>
                      <span className="block text-xs text-texto-suave">
                        {p ? `${TIPO_POLIZA[tipo]} · ${p.aseguradora} · hasta ${fecha(p.vigente_hasta)}` : 'Vehículo en uso sin SOAT cargado'}
                      </span>
                    </div>
                    {v ? <Insignia tono={v.tono}>{v.etiqueta}</Insignia> : <Insignia tono="peligro">Sin SOAT</Insignia>}
                  </li>
                )
              })}
            </ul>
          )}
        </Tarjeta>
  )
  const tarjetaPorPagar = (paga || porPagar.length > 0) ? (
          <Tarjeta data-por-pagar>
            <TarjetaCabecera
              titulo="SOAT y seguro por pagar"
              descripcion={porPagar.length === 0 ? null : `${porPagar.length} por pagar`}
              ayuda="Las pólizas vigentes que Administración cargó y todavía no tienen un pago que las cubra. Tesorería registra el pago con su comprobante: con eso la póliza queda pagada para todos."
            />
            {paga && <AvisoDelPago clave={AVISO_POR_PAGAR} className="border-b border-borde px-4 py-3" />}
            {porPagar.length === 0 ? (
              <TarjetaCuerpo>
                <SinDatos compacto titulo="Nada por pagar" descripcion="Cuando Administración cargue un SOAT o un seguro, aquí sale hasta que registres su pago." />
              </TarjetaCuerpo>
            ) : (
              <ul className="divide-y divide-borde">
                {porPagar.map(({ a, tipo, p, pago }) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-poliza-por-pagar={p.id}>
                    <div className="min-w-0">
                      <Link href={`/activos/${a.id}`} className="font-medium text-acento hover:underline">{nombreDelActivo(a)}</Link>
                      <span className="block text-xs text-texto-suave">
                        {TIPO_POLIZA[tipo]} · {p.aseguradora} · vence {fecha(p.vigente_hasta)}
                        {p.monto !== null && <> · <span className="tabular whitespace-nowrap">{moneda(Number(p.monto), monedaDe(p.moneda))}</span></>}
                        {/* En una pagada en parte se dice cuánto falta, en la moneda de la prima. */}
                        {p.monto !== null && pago.etiqueta === 'Pago parcial' && (() => {
                          const suyos = a.pagos.filter((g) => g.poliza_id === p.id)
                          const enSuMoneda = pagadoEnSuMoneda(p, suyos)
                          const falta = Math.max(0, Number(p.monto) - enSuMoneda)
                          const otra = pagadoEnOtraMoneda(p, suyos)
                          return (
                            <>
                              {/* Sin nada en su moneda, «falta» igual a la prima se leía como que no se pagó nada. */}
                              {enSuMoneda > 0 && <>{' · '}<span className="tabular whitespace-nowrap">falta {moneda(falta, monedaDe(p.moneda))}</span></>}
                              {otra > 0 && <>{' · '}<span className="tabular whitespace-nowrap">pagado {moneda(otra, p.moneda === 'USD' ? 'PEN' : 'USD')} en otra moneda</span></>}
                            </>
                          )
                        })()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Toda la lista está por pagar: la insignia queda para lo que es distinto. */}
                      {pago.etiqueta !== 'Por pagar' && <Insignia tono={pago.tono}>{pago.etiqueta}</Insignia>}
                      {paga && (
                        <RegistrarPago activoId={a.id} activo={nombreDelActivo(a)} hoy={hoy} pequeno texto="Registrar pago" inicial={`poliza:${p.id}:${tipo}`}
                          lugar={`poliza:${p.id}`} avisoEn={AVISO_POR_PAGAR} cuentas={cuentas}
                          destinos={[{ valor: `poliza:${p.id}:${tipo}`, etiqueta: `${TIPO_POLIZA[tipo]} hasta ${fecha(p.vigente_hasta)} · ${p.aseguradora}`, pideDetalle: false,
                            monto: p.monto === null ? null : Number(p.monto), moneda: p.moneda,
                            pagado: pagadoEnSuMoneda(p, a.pagos.filter((g) => g.poliza_id === p.id)),
                            pagadoOtra: pagadoEnOtraMoneda(p, a.pagos.filter((g) => g.poliza_id === p.id)) }]} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>
        ) : null

  return (
    <>
      <EncabezadoPagina
        titulo="Control de activos"
        descripcion={`${cuenta.enUso} ${cuenta.enUso === 1 ? 'activo en uso' : 'activos en uso'}`}
        ayuda="Los vehículos, máquinas y equipos de Metal Work, con su placa, su modelo y su N° de serie (VIN). Administración los registra y carga su SOAT y su seguro con la vigencia; Gerencia y Administración reciben el aviso a los 30, 15 y 7 días del vencimiento, y cuando vence. Tesorería registra el pago con su comprobante. La venta o el traspaso se registra con sus documentos notariales, y los ven Contabilidad, Tesorería y Gerencia. Nada se borra: lo que se registró mal se anula con su motivo."
        acciones={gestiona && <FormularioActivo hoy={hoy} />}
      />

      <div className="space-y-5">
        {/* Para Tesorería lo suyo es pagar: su bandeja va primero; los vencimientos son consulta. */}
        {paga && tarjetaPorPagar}
        {tarjetaVencimientos}
        {!paga && tarjetaPorPagar}

        <div className="space-y-3">
          <PastillaFiltro
            ruta="/activos"
            clave="estado"
            params={params}
            activo={filtro}
            etiqueta="Estado de los activos"
            opciones={[
              { valor: null, etiqueta: `En uso (${cuenta.enUso})` },
              { valor: 'transferidos', etiqueta: `Vendidos o traspasados (${cuenta.transferidos})` },
              { valor: 'baja', etiqueta: `Dados de baja (${cuenta.baja})` },
              { valor: 'todos', etiqueta: `Todos (${activos.length})` },
            ]}
          />
          <Tarjeta className="overflow-hidden">
            <Tabla>
              <TablaCabecera>
                <tr>
                  <TH>Activo</TH>
                  <TH className="hidden sm:table-cell">SOAT</TH>
                  <TH className="hidden sm:table-cell">Seguro</TH>
                  <TH className="hidden lg:table-cell">A cargo de</TH>
                  <TH className="hidden sm:table-cell">Estado</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {visibles.length === 0 ? (
                  <SinDatos
                    colSpan={5}
                    titulo={filtro ? `Ningún activo en «${FILTROS[filtro].titulo}»` : 'Ningún activo en uso'}
                    descripcion={gestiona
                      ? 'Da de alta los vehículos y equipos de la empresa con «Registrar activo».'
                      : 'Administración registra aquí los vehículos y equipos de la empresa.'}
                  />
                ) : visibles.map((a) => {
                  const estado = ESTADO_ACTIVO[a.estado] ?? { etiqueta: a.estado, tono: 'neutro' as const }
                  const modelo = [a.marca, a.modelo, a.anio].filter(Boolean).join(' ')
                  return (
                    <TR key={a.id} data-activo={a.id}>
                      <TD className="max-w-80">
                        <Link href={`/activos/${a.id}`} className="font-medium text-acento hover:underline">
                          {a.placa ?? a.descripcion}
                        </Link>
                        <span className="block text-xs text-texto-suave">
                          {TIPO_ACTIVO[a.tipo as keyof typeof TIPO_ACTIVO] ?? a.tipo}
                          {a.placa ? ` · ${a.descripcion}` : ''}
                          {modelo ? ` · ${modelo}` : ''}
                        </span>
                        {a.vin && <span className="tabular block text-xs text-texto-suave">VIN {a.vin}</span>}
                        {a.a_cargo_de && a.estado === 'EN_USO' && <span className="block text-xs text-texto-suave lg:hidden">A cargo de {a.a_cargo_de}</span>}
                        <DetalleEnTelefono>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-texto-suave">SOAT</span><EstadoDePoliza a={a} tipo="SOAT" hoy={hoy} />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-texto-suave">Seguro</span><EstadoDePoliza a={a} tipo="SEGURO" hoy={hoy} />
                          </div>
                          {a.estado !== 'EN_USO' && <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>}
                        </DetalleEnTelefono>
                      </TD>
                      <TD className="hidden sm:table-cell"><EstadoDePoliza a={a} tipo="SOAT" hoy={hoy} /></TD>
                      <TD className="hidden sm:table-cell"><EstadoDePoliza a={a} tipo="SEGURO" hoy={hoy} /></TD>
                      <TD className="hidden text-sm lg:table-cell">{a.estado === 'EN_USO' && a.a_cargo_de ? a.a_cargo_de : <span className="text-texto-suave">—</span>}</TD>
                      <TD className="hidden sm:table-cell"><Insignia tono={estado.tono}>{estado.etiqueta}</Insignia></TD>
                    </TR>
                  )
                })}
              </tbody>
            </Tabla>
          </Tarjeta>
        </div>

        {/* El reporte por año, mes, semana o día (pedido 21 de Administración). */}
        <ReportePorPeriodo
          ruta="/activos/reporte"
          hoy={hoy}
          que="los pagos y cobros con su comprobante, las ventas y traspasos, los vencimientos de SOAT y seguro y las altas de activos"
          filtros={{}}
          detalle="sin lo anulado"
        />
      </div>
    </>
  )
}
