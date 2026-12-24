import type { ReactNode } from 'react'
import { FileText, Receipt, ShoppingCart } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { GruposPorVencimiento } from '@/components/finanzas/grupos-por-vencimiento'
import { LoQueFaltaDeLaFila } from '@/components/finanzas/lo-que-falta'
import { ParaPagar, type DocumentoParaPagar } from '@/components/finanzas/para-pagar'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { HistorialDeCorrecciones } from '@/components/correcciones/historial'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { AvisosDelDetector, avisosDeFacturaRegistrada, InsigniaDelDetector } from '@/app/(app)/adquisiciones/detector'
import {
  codigosDeOcs,
  comprasConBoletaPorPagar,
  comprasConFacturaPorPagarACuenta,
  cuentasPorPagar,
  PAGADAS_A_LA_VISTA,
  partesConBoletaPorPagar,
  type CompraConBoleta as CompraConBoletaDeLaBase,
  type CompraConFacturaACuenta,
  type CuentaPorPagar,
  type ParteConBoleta,
  type TomaDelPagoACuenta,
} from '@/lib/datos/adquisiciones'
import { cajaDeLosPagos, cuentasParaPagar, type CajaDelPago } from '@/lib/datos/caja'
import { loQueNoLlego, type NoLlego } from '@/lib/datos/compras-incompletas'
import { correccionesDe, type CorreccionVista } from '@/lib/datos/correcciones'
import { notasAFavor, type NotaAFavor } from '@/lib/datos/notas-credito'
import { TIPO_COMPROBANTE, TIPO_PLANILLA, definir } from '@/lib/dominio/estados'
import { nombreMoneda, type CuentaParaPagar } from '@/lib/dominio/caja'
import { montosCompra } from '@/lib/dominio/compra-materiales'
import { esAnticipo, nombreDeOc, ocDelAnticipo } from '@/lib/dominio/adquisiciones'
import { faltaDeLaBoleta, faltaDeLaCompraACredito, faltaDeLaFactura, faltaDeLaParte, ocsQueTraban, textoDeLaRegla, type OcQueTraba, type QuienLoTiene } from '@/lib/dominio/lo-que-falta'
import { esAprobadorDeCompras } from '@/lib/datos/aprobacion-compras'
import { esperaDeGerencia, ocsQueTrabanLasFacturas, reglaDeAprobacion } from '@/lib/datos/lo-que-falta'
import { cobraLoQueNoLlego, CONTROL_FACTURA_COMPRA, detalleDelControl, elControlAvisa, hayQueRevisarLoQueNoLlego, resumenPorMoneda } from '@/lib/dominio/finanzas'
import { devueltaEntera, queQuedaSinElPago, queQuedaTrasLaDevolucion, topeDeLaDevolucion, type BoletaParaDevolver } from '@/lib/dominio/pago-de-boleta'
import { fecha, hoyLima, moneda, parteDe, periodo, porcentaje, sumarDias, type CodigoMoneda } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { dejaSeguir, reglasDeCompras } from '@/lib/datos/reglas-entre-areas'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { createClient } from '@/lib/supabase/server'

import { YaNoLlegan } from '../../compras/ya-no-llega'

import { AnularPagoCompra, AnularPagoFactura, PagarCompra, PagarFactura } from '../formularios'
import {
  AnularDevolucion,
  DescontarDeOtraFactura,
  RegistrarDevolucion,
  SoltarToma,
  TomarAlCambio,
  type FacturaParaDescontar,
} from '../formularios-boleta'
import { DescontarNota, DeshacerUsoDeLaNota, DevolvioLaNota } from '../notas-credito'
import { AnularPagoParte, PagarParte } from '../partes-con-boleta'
import { codigoMoneda, Vencimiento } from '../vencimiento'
import { AbrirLoDelAncla } from './abrir-lo-del-ancla'

export const metadata = { title: 'Cuentas por pagar' }

/** El PDF de una OC lo arma la aplicación; quien no tiene `compras.ver` no lo abre. */
const pdfDeLaOc = (id: string) => `/compras/${id}/pdf`

/**
 * Lo que la casa debe: cada factura que Contabilidad registró en Adquisiciones,
 * al contado o a crédito, con sus OC y si su total calza con ellas; Tesorería la
 * paga con su voucher (migración 20261015122000). Después, las OC con boleta,
 * que Tesorería paga directo como una OS (migración 20261020210000). Al pagar
 * se ven la OC, su factura o boleta y las cuentas del proveedor (DKS, 20/10).
 * Debajo, cuando las hay, las compras a crédito que todavía esperan su factura
 * y, para consultar, las planillas que RR. HH. cerró y repartió por OT. Los
 * servicios de terceros se pagan en «Pagos de servicio».
 */
export default async function PaginaPorPagar() {
  const perfil = await exigirPermiso('tesoreria.ver_documentos')
  // Paga quien lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const paga = puede(perfil, 'tesoreria.registrar_pagos') && puede(perfil, 'tesoreria.caja')
  // Pasar lo pagado por la boleta a una factura, o deshacerlo, no mueve la caja: basta registrar pagos.
  const pasa = puede(perfil, 'tesoreria.registrar_pagos')
  const verCuentas = puede(perfil, 'proveedores.ver_cuentas')
  const verOc = puede(perfil, 'compras.ver')
  const db = await createClient()
  const [cuentas, boletasDeLaBase, partes, pendientes, planillas, cuentasCaja, notas, aCuenta, reglas] = await Promise.all([
    cuentasPorPagar(verCuentas),
    comprasConBoletaPorPagar(verCuentas),
    // Las boletas de una parte de la OC que llega en partes (migración 20261022200000).
    partesConBoletaPorPagar(verCuentas),
    db.from('v_compras_credito_sin_comprobante').select('orden_compra_id,numero,proveedor,referencia,fecha_compra,fecha_vencimiento,moneda,total_estimado').order('fecha_vencimiento').limit(100),
    db.rpc('resumen_planilla_por_ot'),
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20261019100000).
    paga ? cuentasParaPagar() : Promise.resolve([]),
    // Lo que queda a favor de las notas de crédito del proveedor (migración 20261022190000).
    notasAFavor(pasa),
    // Las OC con factura que Contabilidad no registra: se pagan a cuenta (regla 24). Mientras
    // su candado no esté conectado, la regla solo frena y no se leen.
    reglasDeCompras().then((r) =>
      r?.[REGLAS_DE_COMPRAS.pagarACuenta]?.gobernada ? comprasConFacturaPorPagarACuenta(verCuentas, { verTomas: puede(perfil, 'adquisiciones.ver'), paga }) : [],
    ),
    reglasDeCompras(),
  ])
  const reglaACuentaAvisa = dejaSeguir(reglas?.[REGLAS_DE_COMPRAS.pagarACuenta])
  const pagaACuenta = paga && reglaACuentaAvisa
  // Sin la regla en «Avisa» no se ofrece, ni a quien consulta; lo ya pagado a cuenta se sigue viendo.
  const conPagoACuenta = aCuenta.filter((c) => Number(c.pagado ?? 0) > 0 || c.pagos.length > 0)
  const comprasACuenta = reglaACuentaAvisa ? aCuenta : conPagoACuenta
  for (const r of [pendientes, planillas]) if (r.error) throw new Error(`No se pudieron cargar las cuentas por pagar: ${r.error.message}`)
  const hoy = hoyLima()
  // Las correcciones de cada factura, con su justificante: Tesorería paga lo que quedó.
  // Y, para quien lleva la caja, de qué cuenta salió cada pago.
  const verCaja = puede(perfil, 'tesoreria.caja')
  const [correcciones, cajas, cajasBoleta, cajasDevolucion, cajasParte, ventanas, codigosCredito, cajasACuenta, cajasNota, noLlegan] = await Promise.all([
    correccionesDe('FACTURA_COMPRA', cuentas.flatMap((c) => (c.id ? [c.id] : []))),
    verCaja ? cajaDeLosPagos('PAGO_ADQUISICION', cuentas.flatMap((c) => c.pagos.map((p) => p.id))) : undefined,
    verCaja ? cajaDeLosPagos('PAGO_ORDEN_COMPRA', boletasDeLaBase.flatMap((b) => b.pagos.map((p) => p.id))) : undefined,
    verCaja ? cajaDeLosPagos('DEVOLUCION_ORDEN_COMPRA', boletasDeLaBase.flatMap((b) => b.devoluciones.map((d) => d.id))) : undefined,
    verCaja ? cajaDeLosPagos('PAGO_PARTE_BOLETA', partes.flatMap((x) => x.pagosDeLaParte.map((p) => p.id))) : undefined,
    pasa ? paraLasVentanasDeLaBoleta(db, boletasDeLaBase) : { descontables: new Map<string, FacturaParaDescontar[]>(), cambios: new Map<string, number | null>() },
    // El código interno de cada compra a crédito sin comprobante, como en Adquisiciones.
    codigosDeOcs((pendientes.data ?? []).flatMap((c) => (c.orden_compra_id ? [c.orden_compra_id] : []))),
    verCaja ? cajaDeLosPagos('PAGO_ORDEN_COMPRA', aCuenta.flatMap((c) => c.pagos.map((p) => p.id))) : undefined,
    verCaja ? cajaDeLosPagos('REEMBOLSO_NOTA_CREDITO', notas.flatMap((n) => n.usado.flatMap((u) => (u.que === 'DESCUENTO' ? [] : [u.id])))) : undefined,
    // Lo que Logística dijo que ya no llega: el total de la OC no cambia, y pagarlo entero es pagar de más.
    // De las OC de las facturas, solo las que la base dice que no llegaron enteras.
    loQueNoLlego([
      ...new Set([
        ...[...boletasDeLaBase, ...aCuenta].flatMap((c) => (c.id ? [c.id] : [])),
        ...partes.flatMap((x) => (x.orden_compra_id && Number(x.saldo ?? 0) > 0 ? [x.orden_compra_id] : [])),
        ...cuentas.flatMap((c) => (c.control?.ordenes ?? []).filter((o) => o.no_llego_todo).map((o) => o.id)),
      ]),
    ]).catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  const boletas = boletasDeLaBase.map((b) => conLoQueSePaga(b, noLlegan?.get(b.id ?? '')))
  // La factura en otra moneda que espera lo pagado por la boleta no se paga encima: primero se le pasa al cambio.
  // Lo que espera a Gerencia, con los días desde que se pidió su aprobación (plan 11.2), y la regla que la pide.
  // Las compras a crédito sin comprobante también: su OC puede estar esperando a Gerencia.
  // Qué OC traba cada factura lo dice la base, con la misma regla que rechaza el pago (20261126560000):
  // también la que Logística anexó a una OC con boleta por aprobar, que la tabla puente no trae.
  const [trabasLeidas, esperas, regla, aprueba] = await Promise.all([
    ocsQueTrabanLasFacturas(cuentas.flatMap((c) => (c.id && Number(c.saldo) > 0 ? [c.id] : []))),
    esperaDeGerencia((pendientes.data ?? []).flatMap((c) => (c.orden_compra_id ? [c.orden_compra_id] : []))),
    reglaDeAprobacion(),
    // Quién aprueba lo decide la base (`es_aprobador_compras`, el puesto de la regla), no un permiso.
    esAprobadorDeCompras().catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : e)
      return false
    }),
  ])
  // Si no se pudo leer, la factura cae a sus OC de la tabla puente: sin la anexada, pero sin callar las suyas.
  const trabas: Map<string, OcQueTraba> =
    trabasLeidas === 'error'
      ? new Map(cuentas.flatMap((c) => { const t = trabaPorSusOc(c); return c.id && t ? [[c.id, t] as const] : [] }))
      : trabasLeidas
  const trabaDe = (c: CuentaPorPagar) => (c.id && Number(c.saldo) > 0 ? (trabas.get(c.id) ?? null) : null)
  // El puesto que aprueba, el de la regla; Gerencia si no se lee.
  const quienAprueba = regla && regla !== 'error' && regla.puesto ? regla.puesto : 'Gerencia'
  // Lo que le toca a quien mira: Tesorería paga, quien aprueba aprueba.
  const mias: QuienLoTiene[] = [...(paga ? (['Tesorería'] as const) : []), ...(aprueba ? [quienAprueba] : [])]
  const esperanBoleta = new Map(boletas.flatMap((b) => (b.id && b.otra_moneda && b.otra_factura_id ? [[b.otra_factura_id, b] as const] : [])))
  const nombresOc = new Map(boletas.flatMap((b) => (b.id ? [[b.id, nombreDeOc(b)] as const] : [])))
  // Las OC pagadas a cuenta también: la factura que tomó su anticipo la nombra (entrega 24B).
  for (const c of aCuenta) if (c.id) nombresOc.set(c.id, nombreDeOc(c))
  // Las que esperan a Contabilidad van al final: no se pagan hasta que lo diga.
  const porPagar = [...cuentas.filter((c) => Number(c.saldo) > 0 && !c.enEspera), ...cuentas.filter((c) => Number(c.saldo) > 0 && c.enEspera)]
  const pagadas = cuentas.filter((c) => Number(c.saldo) <= 0)
  // La pagada que pide algo (pedir la devolución, o la factura en otra moneda) o
  // que espera su comprobante va arriba, no en las pagadas.
  // La que el proveedor devolvió entera va al final: no se le debe, y por su vencimiento quedaba entre las que sí.
  const arriba = boletas.filter((b) => !b.cancelada || b.comprobante_en_camino || pideAlgo(b))
  const boletasPorPagar = [...arriba.filter((b) => !devueltaEntera(b)), ...arriba.filter((b) => devueltaEntera(b))]
  const boletasPagadas = boletas.filter((b) => b.cancelada && !b.comprobante_en_camino && !pideAlgo(b))
  // La que espera su comprobante o ya tiene su factura se paga por ella: no suma al «Por pagar» ni a lo vencido.
  // Tampoco la que el proveedor devolvió entera: no se le debe hasta que la vuelva a cobrar.
  const pagables = boletasPorPagar.filter((b) => !b.comprobante_en_camino && !b.factura && !devueltaEntera(b))
  // En los grupos por vencimiento, solo lo que de verdad se paga aquí: con saldo y sin pedir otra cosa
  // (lo pagado de más, la factura en otra moneda). Lo demás va al final, en «No se pagan aquí».
  const boletasConFecha = pagables.filter((b) => saldoDeLaBoleta(b) > 0 && !pideAlgo(b))
  // Lo que le pide a Tesorería algo que no es pagar: el encabezado lo cuenta y lleva a su tarjeta.
  // Cada aviso lleva a la primera OC que lo causa, en el grupo donde haya caído.
  const pagadasDeMas = boletasPorPagar.filter((b) => Number(b.de_mas ?? 0) > 0)
  const conOtraMoneda = boletasPorPagar.filter((b) => b.otra_moneda)
  const deMas = pagadasDeMas.length
  const otraMoneda = conOtraMoneda.length
  const partesPorPagar = partes.filter((x) => Number(x.saldo ?? 0) > 0)
  const partesPagadas = partes.filter((x) => Number(x.saldo ?? 0) <= 0)
  // Lo que suman las boletas de cada OC: si lo facturado es más, también tiene facturas.
  const sumanLasPartes = new Map<string, number>()
  for (const x of partes) if (x.orden_compra_id) sumanLasPartes.set(x.orden_compra_id, redondear((sumanLasPartes.get(x.orden_compra_id) ?? 0) + Number(x.monto ?? 0)))
  // La factura que espera a Contabilidad pudo pagarse fuera: no suma hasta que lo diga.
  // La que espera a Gerencia tampoco: no se puede pagar todavía.
  // Las que esperan a quien aprueba, aparte de las de una OC rechazada o anulada, que no se pagan y
  // las ve Contabilidad: en el encabezado no se cuentan juntas.
  const rechazadaOAnulada = (c: CuentaPorPagar) => ['RECHAZADA', 'ANULADA'].includes(trabaDe(c)?.aprobacion ?? '')
  const esperanGerencia = porPagar.filter((c) => !c.enEspera && trabaDe(c) && !rechazadaOAnulada(c))
  const conOcRechazada = porPagar.filter((c) => !c.enEspera && rechazadaOAnulada(c))
  // La que solo cobra lo que no llegó tampoco: espera la nota de crédito que consigue Contabilidad.
  const exigibles = porPagar.filter((c) => !c.enEspera && !trabaDe(c) && sePagaDeLaFactura(c) > 0)
  const esperanSuNota = porPagar.filter((c) => !c.enEspera && !trabaDe(c) && sePagaDeLaFactura(c) <= 0)
  const vencidas =
    exigibles.filter((c) => c.fecha_vencimiento && c.fecha_vencimiento < hoy).length +
    pagables.filter((b) => b.vence && b.vence < hoy && saldoDeLaBoleta(b) > 0).length +
    partesPorPagar.filter((x) => x.vence && x.vence < hoy).length
  const resumen = resumenPorMoneda(
    [
      // Sin lo que la factura cobra y no llegó: lo baja la nota de crédito.
      ...exigibles.map((c) => ({ moneda: c.moneda, monto: sePagaDeLaFactura(c) })),
      ...pagables.map((b) => ({ moneda: b.moneda, monto: saldoDeLaBoleta(b) })),
      ...partesPorPagar.map((x) => ({ moneda: x.moneda, monto: Number(x.saldo ?? 0) })),
    ],
    ['documento', 'documentos'],
  )
  // La OC con factura que ya sale en «OC con factura que Contabilidad no registra» no se
  // repite aquí: cada compra en un solo lugar, con una sola respuesta de qué se hace con ella.
  const enACuenta = new Set(comprasACuenta.map((c) => c.id))
  const pendientesCredito = (pendientes.data ?? []).filter((c) => !c.orden_compra_id || !enACuenta.has(c.orden_compra_id))
  // La que es a crédito conserva aquí su vencimiento y lo que falta: sin eso se perdían al
  // pasar de «Compras a crédito sin comprobante». La que vence primero va primero.
  const creditoDe = new Map((pendientes.data ?? []).flatMap((c) => (c.orden_compra_id ? [[c.orden_compra_id, c] as const] : [])))
  const comprasACuentaEnOrden = [...comprasACuenta].sort((a, b) =>
    (creditoDe.get(a.id ?? '')?.fecha_vencimiento ?? '9999-12-31').localeCompare(creditoDe.get(b.id ?? '')?.fecha_vencimiento ?? '9999-12-31'),
  )
  // Plegada, una OC a crédito vencida o por vencer en la semana no se veía: con una así, sale abierta.
  const enUnaSemana = sumarDias(hoy, 7)
  const aCuentaPorVencer = comprasACuenta.some((c) => {
    const vence = c.id ? creditoDe.get(c.id)?.fecha_vencimiento : null
    return Boolean(vence && vence <= enUnaSemana && !c.cancelada && Number(c.total ?? 0) - Number(c.pagado ?? 0) > 0.005)
  })
  const planillasPorOt = planillas.data ?? []
  // La que espera no le pide nada a Tesorería: va en el tono de aviso y lleva a la primera.
  const primeraEnEspera = porPagar.find((c) => c.enEspera)
  const enEspera = porPagar.filter((c) => c.enEspera).length
  const conSaldo = notas.filter((n) => n.aFavor > 0).length
  // De qué notas a favor puede descontarse cada factura: se dice en ella, para no pagarla entera sin saberlo.
  const aFavorDe = new Map<string, NotaQueDescuenta[]>()
  for (const n of notas) {
    if (n.aFavor <= 0) continue
    for (const f of n.facturas) aFavorDe.set(f.id, [...(aFavorDe.get(f.id) ?? []), { id: n.id, numero: n.numero, aFavor: n.aFavor }])
  }
  const avisos = [
    conSaldo > 0
      ? { texto: conSaldo === 1 ? 'una nota de crédito a favor' : `${conSaldo} notas de crédito a favor`, href: '#notas-credito', tono: 'text-aviso' }
      : null,
    esperanGerencia.length > 0
      ? {
          texto: esperanGerencia.length === 1 ? `una espera a ${quienAprueba}` : `${esperanGerencia.length} esperan a ${quienAprueba}`,
          href: `#factura-${esperanGerencia[0].id}`,
          tono: 'text-aviso',
        }
      : null,
    conOcRechazada.length > 0
      ? {
          texto: conOcRechazada.length === 1 ? 'una con la OC rechazada o anulada' : `${conOcRechazada.length} con la OC rechazada o anulada`,
          href: `#factura-${conOcRechazada[0].id}`,
          tono: 'text-peligro',
        }
      : null,
    primeraEnEspera
      ? {
          texto: enEspera === 1 ? 'una espera a Contabilidad' : `${enEspera} esperan a Contabilidad`,
          href: `#factura-${primeraEnEspera.id}`,
          tono: 'text-aviso',
        }
      : null,
    esperanSuNota.length > 0
      ? {
          texto: esperanSuNota.length === 1 ? 'una espera su nota de crédito' : `${esperanSuNota.length} esperan su nota de crédito`,
          href: `#factura-${esperanSuNota[0].id}`,
          tono: 'text-aviso',
        }
      : null,
    deMas > 0 ? { texto: deMas === 1 ? 'una OC pagada de más' : `${deMas} OC pagadas de más`, href: `#compra-${pagadasDeMas[0].id}`, tono: 'text-peligro' } : null,
    otraMoneda > 0
      ? {
          texto: otraMoneda === 1 ? 'una OC con factura en otra moneda' : `${otraMoneda} OC con factura en otra moneda`,
          href: `#compra-${conOtraMoneda[0].id}`,
          tono: 'text-peligro',
        }
      : null,
  ].filter((a) => a !== null)

  // Cada fila tal como ya se pintaba; los grupos por vencimiento solo la ponen en su lugar.
  const filaFactura = (c: CuentaPorPagar) => (
    <Factura
      cuenta={c}
      paga={paga}
      pasa={pasa}
      verOc={verOc}
      verCuentas={verCuentas}
      apruebaCompras={aprueba}
      quienAprueba={quienAprueba}
      traba={trabaDe(c)}
      hoy={hoy}
      correcciones={correcciones.get(c.id ?? '')}
      cuentasCaja={cuentasCaja}
      cajas={cajas}
      esperaBoleta={esperanBoleta.get(c.id ?? '')}
      nombresOc={nombresOc}
      noLlegan={noLlegan}
      aFavor={aFavorDe.get(c.id ?? '') ?? []}
      mias={mias}
    />
  )
  const filaBoleta = (b: CompraConBoleta) => (
    <CompraConBoletaFila
      compra={b}
      paga={paga}
      pasa={pasa}
      verOc={verOc}
      verCuentas={verCuentas}
      hoy={hoy}
      cuentasCaja={cuentasCaja}
      cajas={cajasBoleta}
      cajasDevolucion={cajasDevolucion}
      descontables={ventanas.descontables.get(b.id ?? '')}
      cambios={ventanas.cambios}
      mias={mias}
      noLlego={noLlegan?.get(b.id ?? '')}
    />
  )

  return (
    <AvisoDeLaCaja>
      <AbrirLoDelAncla />
      <EncabezadoPagina
        titulo="Cuentas por pagar"
        descripcion={
          (resumen || avisos.length > 0) && (
            <>
              {resumen && `Por pagar: ${resumen}${vencidas > 0 ? ` · ${vencidas === 1 ? 'uno vencido' : `${vencidas} vencidos`}` : ''}`}
              {avisos.map((a, i) => (
                <span key={a.texto}>
                  {(resumen || i > 0) && ' · '}
                  <a href={a.href} className={`font-medium underline-offset-2 hover:underline ${a.tono}`}>
                    {a.texto}
                  </a>
                </span>
              ))}
              .
            </>
          )
        }
        ayuda="Las facturas de compra que registró Contabilidad, al contado o a crédito, y las OC con boleta, que se pagan directo, como las boletas de una parte de la OC que llega en partes. Van de la que vence antes a la que vence después; cada pago va con su voucher. Al pagar se ven la OC, su factura o boleta y las cuentas del proveedor."
      />
      <IrALaTarjetaDelAviso siNoEsta="Lo que anunciaba el aviso ya no está por pagar: ya se pagó, se anuló, cambió de comprobante o no llegó nada de la compra." />

      {noLlegan === null && (
        <p role="status" className="mb-5 text-sm text-aviso">
          No se pudo leer lo que ya no llega de las OC: recarga la pantalla antes de pagar una, para no pagar lo que el proveedor no trajo.
        </p>
      )}

      <Tarjeta id="facturas-por-pagar" className="scroll-mt-20">
        <TarjetaCabecera
          titulo="Facturas por pagar"
          descripcion={
            <>
              {regla === 'error' ? 'No se pudo leer la regla de aprobación de compras: recarga la pantalla para verla.' : regla ? textoDeLaRegla(regla) : null}
              {/* Sin la lista de la base, cada factura mira solo sus OC: la que la anexó a otra no se ve. */}
              {trabasLeidas === 'error' && (
                <span role="alert" className="mt-1 block font-medium text-peligro">
                  No se pudo comprobar qué OC traba cada factura: alguna que dice «Te toca» puede esperar a {quienAprueba}. Recarga la pantalla antes de pagar.
                </span>
              )}
            </>
          }
          ayuda="Cada factura con sus OC y su saldo, por vencimiento: lo vencido, lo que vence hoy, lo que vence esta semana (hasta el domingo) y lo de después, con los días de cada una contados con la fecha de Lima. El total de cada grupo va en soles y en dólares por separado: no se suman. Al final, aparte, las que esperan a Contabilidad, a Gerencia o su nota de crédito: no se pagan todavía."
        />
        <TarjetaCuerpo className="space-y-3">
          {porPagar.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span className="rounded-full bg-acento-suave p-3 text-acento">
                <Receipt aria-hidden className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-texto">No hay facturas por pagar</p>
              <p className="mt-1 max-w-lg text-sm text-texto-suave">Aparecen cuando Contabilidad registra una factura de compra en Adquisiciones.</p>
            </div>
          ) : (
            // Por vencimiento (plan 11.1). Las que esperan a Contabilidad, a Gerencia o su nota de crédito no se
            // pagan todavía: van aparte, al final, para que no inflen lo que vence.
            <GruposPorVencimiento
              lista="facturas"
              filas={exigibles}
              hoy={hoy}
              dia={(c) => c.fecha_vencimiento}
              moneda={(c) => c.moneda}
              monto={sePagaDeLaFactura}
              clave={(c) => c.id ?? ''}
              nombre={['factura', 'facturas']}
              fila={filaFactura}
              // Sin total: las que esperan a Contabilidad pudieron pagarse fuera, y el encabezado tampoco las suma.
              aparte={{ titulo: 'No se pagan todavía', filas: porPagar.filter((c) => !exigibles.includes(c)), conTotal: false }}
            />
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      {notas.length > 0 && <NotasAFavor notas={notas} pasa={pasa} paga={paga} hoy={hoy} cuentas={cuentasCaja} cajas={cajasNota} />}

      {/* El id es el ancla con que Adquisiciones salta a las OC con boleta. */}
      <Tarjeta id="compras-con-boleta" className="mt-5 scroll-mt-20">
        <TarjetaCabecera
          titulo="OC con boleta por pagar"
          ayuda="Las OC que van con boleta, nota de venta o recibo: no pasan por Contabilidad y Tesorería las paga directo, sin IGV. Si el proveedor entrega factura después, al registrarla toma lo que se pagó por la boleta: lo que falte se paga por ella en «Facturas por pagar»; si es por menos, la tarjeta dice lo pagado de más, y ahí se registra la devolución o se descuenta de otra factura. Si la factura va en otra moneda, la tarjeta la pasa al cambio. Nada de eso anula un pago. Las que se emitieron antes de que Tesorería las pagara aquí se pagaron fuera del sistema y no salen."
        />
        <TarjetaCuerpo className="space-y-3">
          {boletasPorPagar.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span className="rounded-full bg-acento-suave p-3 text-acento">
                <ShoppingCart aria-hidden className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-texto">No hay OC con boleta por pagar</p>
              <p className="mt-1 max-w-lg text-sm text-texto-suave">Aparecen cuando Logística emite una OC con boleta y queda aprobada.</p>
            </div>
          ) : (
            // Por vencimiento (plan 11.1): solo las que se pagan aquí. Las que piden una devolución o pasar
            // lo pagado a su factura van primero; las demás (su comprobante está en camino, ya tienen
            // factura o el proveedor la devolvió) van al final.
            <GruposPorVencimiento
              lista="boletas"
              filas={boletasConFecha}
              hoy={hoy}
              dia={(b) => b.vence}
              moneda={(b) => b.moneda}
              monto={saldoDeLaBoleta}
              clave={(b) => b.id ?? ''}
              nombre={['OC', 'OC']}
              fila={filaBoleta}
              // Lo pagado de más y la factura en otra moneda le piden algo a Tesorería: arriba, como salían antes.
              primero={{ titulo: pasa ? 'Te piden algo' : 'Le piden algo a Tesorería', filas: boletasPorPagar.filter((b) => !boletasConFecha.includes(b) && pideAlgo(b)) }}
              aparte={{ titulo: 'No se pagan aquí', filas: boletasPorPagar.filter((b) => !boletasConFecha.includes(b) && !pideAlgo(b)), conTotal: false }}
            />
          )}
        </TarjetaCuerpo>
      </Tarjeta>

      {/* La OC con factura que Contabilidad todavía no registra (regla 24): se paga a cuenta. Plegada,
          salvo que ya tenga un pago a cuenta; sin ninguna, no ocupa la pantalla. El id es el ancla del aviso. */}
      {comprasACuenta.length > 0 && (
        <SeccionDesplegable
          id="compras-a-cuenta"
          titulo={`OC con factura que Contabilidad no registra (${comprasACuenta.length})`}
          abierta={conPagoACuenta.length > 0 || aCuentaPorVencer}
          className="mt-5 scroll-mt-20"
          descripcion={
            pagaACuenta
              ? 'Si hay que pagarle antes de que la registre, págala a cuenta con el voucher: es un adelanto al proveedor, y la primera factura suya con saldo, de esa OC o de otra, ya lo trae descontado.'
              : 'Lo pagado a cuenta antes de registrarse la factura: es un adelanto al proveedor, y la primera factura suya con saldo lo trae descontado.'
          }
        >
          <div className="space-y-3">
            {comprasACuentaEnOrden.map((c) => {
              const credito = c.id ? creditoDe.get(c.id) : undefined
              return (
                <CompraACuentaFila
                  key={c.id}
                  compra={c}
                  paga={pagaACuenta}
                  anula={paga}
                  verOc={verOc}
                  verCuentas={verCuentas}
                  hoy={hoy}
                  cuentasCaja={cuentasCaja}
                  cajas={cajasACuenta}
                  // «Falta registrar la factura · Lo tiene Contabilidad» no va en la fila: lo dice el
                  // título de la sección, y repetido en cada fila dejaba de avisar. Todas están aprobadas.
                  vence={credito?.fecha_vencimiento ?? null}
                  noLlego={noLlegan?.get(c.id ?? '')}
                />
              )
            })}
          </div>
        </SeccionDesplegable>
      )}

      {/* La OC que llega en partes: sin ninguna, la tarjeta no ocupa la pantalla. El id es el ancla del aviso a Tesorería. */}
      {partes.length > 0 && (
        <Tarjeta id="partes-con-boleta" className="mt-5 scroll-mt-20">
          <TarjetaCabecera
            titulo="Boletas de una parte"
            descripcion={partesPorPagar.length === 0 ? 'Ninguna por pagar.' : partesPorPagar.length === 1 ? 'Una por pagar.' : `${partesPorPagar.length} por pagar.`}
            ayuda="Cuando una OC llega en partes, unas con boleta y otras con factura, Logística anexa cada boleta con su monto. Aquí se paga cada boleta, hasta lo que dice; lo demás de la OC se paga por su factura, en «Facturas por pagar», y esa factura no toma lo pagado aquí."
          />
          <TarjetaCuerpo className="space-y-3">
            {/* Por vencimiento (plan 11.1), como las facturas y las OC con boleta. */}
            <GruposPorVencimiento
              lista="partes"
              filas={partesPorPagar}
              hoy={hoy}
              dia={(x) => x.vence}
              moneda={(x) => x.moneda}
              monto={(x) => Number(x.saldo ?? 0)}
              clave={(x) => x.documento_id ?? ''}
              nombre={['boleta', 'boletas']}
              fila={(x) => (
                <ParteConBoletaFila
                  parte={x}
                  mias={mias}
                  paga={paga}
                  verOc={verOc}
                  verCuentas={verCuentas}
                  hoy={hoy}
                  cuentasCaja={cuentasCaja}
                  cajas={cajasParte}
                  noLlego={noLlegan?.get(x.orden_compra_id ?? '')}
                  suman={sumanLasPartes.get(x.orden_compra_id ?? '')}
                />
              )}
            />
            {partesPagadas.length > 0 && (
              <SeccionDesplegable titulo={`Boletas de una parte pagadas (${partesPagadas.length})`}>
                <div className="space-y-3">
                  {partesPagadas.map((x) => (
                    <ParteConBoletaFila key={x.documento_id} parte={x} paga={paga} verOc={verOc} verCuentas={verCuentas} hoy={hoy} cuentasCaja={cuentasCaja} cajas={cajasParte} />
                  ))}
                </div>
              </SeccionDesplegable>
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {/* Para consultar: sin nada que mostrar no ocupan la pantalla. */}
      {pendientesCredito.length > 0 && (
        <Tarjeta className="mt-5">
          <TarjetaCabecera titulo="Compras a crédito sin comprobante" ayuda="Logística marcó crédito; Contabilidad todavía tiene que registrar la factura en Adquisiciones." />
          <TarjetaCuerpo className="space-y-2">
            {pendientesCredito.map((c) => (
              <div
                key={c.orden_compra_id}
                data-compra-credito={c.orden_compra_id ?? undefined}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-[var(--radius-base)] border border-borde p-3 text-sm"
              >
                <span>
                  <span className="text-texto">
                    <CodigosInternos codigos={(c.orden_compra_id && codigosCredito.get(c.orden_compra_id)) || []} alInicio /> · {c.proveedor} · {nombreDeOc(c)}
                  </span>
                  <span className="block text-xs text-texto-suave">
                    Comprada el {fecha(c.fecha_compra)} · <Vencimiento dia={c.fecha_vencimiento} saldo={Number(c.total_estimado ?? 1)} />
                  </span>
                  <LoQueFaltaDeLaFila
                    className="mt-1"
                    mias={mias}
                    falta={faltaDeLaCompraACredito({ nombre: nombreDeOc(c), aprobacion: null, aprueba: quienAprueba, ...(c.orden_compra_id ? esperas.get(c.orden_compra_id) : undefined) })}
                  />
                </span>
                <strong className="tabular">
                  {c.total_estimado === null ? <span className="font-normal text-aviso">Precio pendiente</span> : moneda(c.total_estimado, codigoMoneda(c.moneda))}
                </strong>
              </div>
            ))}
          </TarjetaCuerpo>
        </Tarjeta>
      )}

      {pagadas.length > 0 && (
        <SeccionDesplegable
          titulo={pagadas.length >= PAGADAS_A_LA_VISTA ? `Las ${PAGADAS_A_LA_VISTA} facturas pagadas de emisión más reciente` : `Facturas pagadas (${pagadas.length})`}
          className="mt-5"
        >
          <div className="space-y-3">
            {pagadas.map((c) => (
              <Factura
                key={c.id}
                cuenta={c}
                paga={paga}
                pasa={pasa}
                verOc={verOc}
                verCuentas={verCuentas}
                apruebaCompras={aprueba}
                quienAprueba={quienAprueba}
                hoy={hoy}
                correcciones={correcciones.get(c.id ?? '')}
                cuentasCaja={cuentasCaja}
                cajas={cajas}
                esperaBoleta={esperanBoleta.get(c.id ?? '')}
                nombresOc={nombresOc}
                noLlegan={noLlegan}
              />
            ))}
          </div>
        </SeccionDesplegable>
      )}

      {boletasPagadas.length > 0 && (
        <SeccionDesplegable
          titulo={boletasPagadas.length >= PAGADAS_A_LA_VISTA ? `Las ${PAGADAS_A_LA_VISTA} OC con boleta pagadas más recientes` : `OC con boleta pagadas (${boletasPagadas.length})`}
          className="mt-5"
        >
          <div className="space-y-3">
            {boletasPagadas.map((b) => (
              <CompraConBoletaFila
                key={b.id}
                compra={b}
                paga={paga}
                pasa={pasa}
                verOc={verOc}
                verCuentas={verCuentas}
                hoy={hoy}
                cuentasCaja={cuentasCaja}
                cajas={cajasBoleta}
                cajasDevolucion={cajasDevolucion}
                descontables={ventanas.descontables.get(b.id ?? '')}
                cambios={ventanas.cambios}
                noLlego={noLlegan?.get(b.id ?? '')}
              />
            ))}
          </div>
        </SeccionDesplegable>
      )}

      {planillasPorOt.length > 0 && (
        <Tarjeta className="mt-5">
          <TarjetaCabecera
            titulo="Planillas de antes, repartidas por OT"
            ayuda="Para consultar: las planillas que RR. HH. cerró cuando todavía se repartían entre las OT. Desde octubre de 2026 ya no se reparten: la de taller entra al costo de cada código interno por sus horas. Los nombres del personal se quedan en RR. HH."
          />
          <TarjetaCuerpo className="space-y-2">
            {planillasPorOt.map((p, i) => (
              <p
                key={`${p.orden_id}-${p.tipo}-${p.periodo}-${i}`}
                className="flex flex-wrap justify-between gap-2 rounded-[var(--radius-base)] border border-borde p-3 text-sm"
              >
                <span>
                  OT {p.numero_ot} · {definir(TIPO_PLANILLA, p.tipo).etiqueta} · {periodo(p.periodo)}
                </span>
                <strong className="tabular">{moneda(p.monto, codigoMoneda(p.moneda))}</strong>
              </p>
            ))}
          </TarjetaCuerpo>
        </Tarjeta>
      )}
    </AvisoDeLaCaja>
  )
}

/**
 * La boleta de una parte de una OC que llegó en partes: su proveedor y su OC, lo
 * que dice la boleta, lo pagado y lo que falta, el PDF de la OC y de la boleta,
 * las cuentas del proveedor y cada pago con su voucher (los anulados, tachados).
 */
function ParteConBoletaFila({
  parte: x,
  mias = [],
  paga,
  verOc,
  verCuentas,
  hoy,
  cuentasCaja,
  cajas,
  noLlego,
  suman = 0,
}: {
  parte: ParteConBoleta
  /** Las áreas de quien mira: lo suyo dice «Te toca» (plan 11.2). */
  mias?: QuienLoTiene[]
  paga: boolean
  verOc: boolean
  verCuentas: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
  /** Lo que Logística dijo que ya no llega de su OC. */
  noLlego?: NoLlego[]
  /** Lo que suman todas las boletas de una parte de su OC, sin sus facturas. */
  suman?: number
}) {
  if (!x.documento_id || !x.orden_compra_id) return null
  const m = codigoMoneda(x.moneda)
  const saldo = Number(x.saldo ?? 0)
  const pagado = Number(x.pagado ?? 0)
  // La OC sin número va con la referencia del proveedor aparte: «OC OC-0001» pasaba por un número de OC.
  const nombre = nombreDeOc(x)
  const boleta = x.boleta ?? 'sin número'
  const documentos: DocumentoParaPagar[] = [
    ...(verOc ? [{ clave: 'oc', etiqueta: `PDF de la ${nombre}`, url: pdfDeLaOc(x.orden_compra_id) }] : []),
    { clave: x.documento_id, etiqueta: `Boleta ${boleta}`, url: x.url },
  ]
  const condicion = x.condicion_pago === 'CREDITO' ? `crédito a ${x.dias_credito ?? 0} días` : 'contado'
  // Lo que sí llegó de la OC, y si sus facturas y boletas pasan de eso (el aviso «Revisa sus boletas», migración 20270122100500).
  const llego = noLlego?.length
    ? Math.max(redondear(Number(x.total_oc ?? 0) - montosCompra(noLlego.map((n) => n.vale), Boolean(x.con_factura)).total), 0)
    : null
  const facturacion = noLlego?.[0]?.oc
  const revisar = llego !== null && saldo > 0 && facturacion?.facturadoPasa === true
  const suyos = (facturacion?.facturado ?? Infinity) > suman + 0.005 ? 'sus facturas y boletas' : 'sus boletas'
  return (
    <article id={`parte-${x.documento_id}`} data-fila-de={`${x.documento_id} ${x.orden_compra_id}`} className="scroll-mt-20 rounded-[var(--radius-base)] border border-borde p-3 target:border-acento">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 sm:flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-texto">
              {x.proveedor} · <span className="tabular whitespace-nowrap">Boleta {boleta}</span>
            </span>
            {saldo <= 0 ? <Insignia tono="exito">Pagada</Insignia> : pagado > 0 ? <Insignia tono="aviso">Pagada en parte</Insignia> : null}
          </p>
          <p className="text-xs text-texto-suave">
            Una parte de la <span className={x.numero ? 'tabular whitespace-nowrap' : undefined}>{nombre}</span>
            {x.con_factura ? ', el resto con factura' : ''} · del {fecha(x.fecha_boleta)} · {condicion}
            {x.codigo_interno && ` · ${x.codigo_interno}`}
            {saldo > 0 ? (
              <>
                {' '}
                · <Vencimiento dia={x.vence} saldo={saldo} />
              </>
            ) : (
              ` · Pagada el ${fecha(x.ultimo_pago)}`
            )}
          </p>
          {llego !== null && (
            <>
              <YaNoLlegan noLlego={noLlego} className="mt-1" />
              <p className={`text-xs ${revisar ? 'font-medium text-aviso' : 'text-texto-suave'}`} data-parte-no-llego={revisar ? 'revisar' : ''}>
                Lo que sí llegó de la OC vale <span className="tabular whitespace-nowrap">{moneda(llego, m)}</span>
                {revisar ? (
                  <>
                    {' '}
                    y {suyos}{' '}
                    {facturacion?.facturado == null ? (
                      'pueden pasar de eso'
                    ) : (
                      <>
                        suman <span className="tabular whitespace-nowrap">{moneda(facturacion.facturado, m)}</span>
                      </>
                    )}
                    : antes de pagarla, revisa que no cobre lo que no llegó.
                  </>
                ) : (
                  '.'
                )}
              </p>
            </>
          )}
        </div>
        <div className="sm:text-right">
          <p className="tabular text-sm font-semibold text-texto">
            {saldo > 0 && 'Saldo '}
            <span className="whitespace-nowrap">{moneda(saldo > 0 ? saldo : (x.monto ?? 0), m)}</span>
          </p>
          <p className="tabular text-xs text-texto-suave">
            {/* Pagada, el monto de la boleta ya está arriba: no se repite. */}
            {saldo > 0 && (
              <>
                Boleta <span className="whitespace-nowrap">{moneda(x.monto ?? 0, m)}</span>
                {' · '}
              </>
            )}
            {pagado > 0 && saldo > 0 && (
              <>
                {'pagado '}
                <span className="whitespace-nowrap">{moneda(pagado, m)}</span>
                {parteDe(pagado, x.monto) !== null && ` (${porcentaje(parteDe(pagado, x.monto))})`}
                {' · '}
              </>
            )}
            {'OC '}
            <span className="whitespace-nowrap">{moneda(x.total_oc ?? 0, m)}</span>
          </p>
        </div>
      </div>
      <div className="mt-2 space-y-2">
        <LoQueFaltaDeLaFila mias={mias} falta={faltaDeLaParte({ saldo, revisar })} />
        <ParaPagar documentos={documentos} cuentas={saldo > 0 ? x.cuentasProveedor : []} monedaDocumento={m} sinCuentas={saldo > 0 ? sinCuentas(verCuentas, true) : null} />
        {paga && saldo > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <PagarParte
              documentoId={x.documento_id}
              ordenCompraId={x.orden_compra_id}
              boleta={boleta}
              numero={nombre}
              proveedor={x.proveedor ?? ''}
              hoy={hoy}
              saldo={saldo}
              revisar={revisar}
              codigoMoneda={m}
              cuentas={cuentasCaja}
              paraPagar={<ParaPagar documentos={documentos} cuentas={x.cuentasProveedor} monedaDocumento={m} sinCuentas={sinCuentas(verCuentas, true)} />}
            />
          </div>
        )}
      </div>
      {x.pagosDeLaParte.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-t border-borde pt-2">
          {x.pagosDeLaParte.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between" data-pago-parte={p.id}>
              <span className="text-texto-suave">
                <span className={p.anulado_en ? 'line-through' : undefined}>
                  Pago del {fecha(p.fecha_pago)} · <span className="tabular text-texto">{moneda(p.monto, m)}</span>
                  {p.operacion && ` · op. ${p.operacion}`}
                </span>
                <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={m} />
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {p.anulado_en && <span className="text-peligro">Anulado: {p.motivo_anulacion}</span>}
                {p.url && (
                  <a href={p.url} target="_blank" rel="noreferrer" data-visor-nombre={`Voucher del pago del ${fecha(p.fecha_pago)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                    <FileText aria-hidden className="size-3.5" />
                    Voucher
                  </a>
                )}
                {paga && !p.anulado_en && <AnularPagoParte pagoId={p.id} etiqueta={`el pago del ${fecha(p.fecha_pago)} por ${moneda(p.monto, m)}`} />}
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}

/** Cómo se nombra cada documento de la OC con boleta en la tarjeta y en la ventana del pago. */
function etiquetaDelComprobante(d: CompraConBoleta['comprobantes'][number]) {
  if (!d.numero) return d.nombre
  if (d.tipo === 'BORRADOR') return `Comprobante ${d.numero} (en borrador${d.sinPdf ? ', sin PDF todavía' : ''})`
  return `${d.tipo === 'FACTURA' ? 'Factura' : 'Boleta'} ${d.numero}`
}

/** La otra moneda: la de la factura que no es la de la OC. */
const laOtra = (m: CodigoMoneda): CodigoMoneda => (m === 'USD' ? 'PEN' : 'USD')

type Db = Awaited<ReturnType<typeof createClient>>

/**
 * La OC con boleta con lo que se paga de ella: su total sin lo que Logística dijo
 * que ya no llega, a su precio en la OC, ni lo que se le devolvió y no repone (la
 * cuenta de `lo_que_se_debe_de_la_compra`). Lo que falta facturar es con lo devuelto:
 * eso lo baja su nota de crédito (`llego`, `lo_que_se_paga_de_la_compra`).
 */
type CompraConBoleta = CompraConBoletaDeLaBase & { llego: number; sePaga: number; valeLoQueNoLlego: number; valeLoDevuelto: number }

function conLoQueSePaga(b: CompraConBoletaDeLaBase, noLlego: NoLlego[] | undefined): CompraConBoleta {
  const vale = noLlego ? montosCompra(noLlego.map((n) => n.vale), false).total : 0
  const llego = Math.max(redondear(Number(b.total ?? 0) - vale), 0)
  const devuelto = Math.min(noLlego?.[0]?.oc.devuelto ?? 0, llego)
  return { ...b, llego, sePaga: redondear(llego - devuelto), valeLoQueNoLlego: vale, valeLoDevuelto: devuelto }
}

/** El día del último pago vigente de la OC: el cambio de ese día es el que propone «La factura lo toma al cambio». */
const diaDelUltimoPago = (b: CompraConBoletaDeLaBase) => b.pagos.filter((p) => !p.anulado_en).at(-1)?.fecha_pago ?? null

/**
 * Lo que las ventanas de la OC con boleta piden a la base, y solo para quien las
 * usa: las otras facturas del proveedor con saldo, donde descontar lo pagado de
 * más, y el cambio de venta del día del último pago, que propone «La factura lo
 * toma al cambio». Si no se pueden leer no se adivina: la página lo dice.
 */
async function paraLasVentanasDeLaBoleta(db: Db, boletas: CompraConBoletaDeLaBase[]) {
  // Sin factura, lo pagado de más es lo que no llegó: el proveedor lo devuelve, no se descuenta de otra.
  const conDeMas = boletas.flatMap((b) => (b.id && b.factura && Number(b.de_mas ?? 0) > 0 ? [b.id] : []))
  const dias = [...new Set(boletas.flatMap((b) => (b.otra_moneda && diaDelUltimoPago(b) ? [diaDelUltimoPago(b)!] : [])))]
  const [facturas, cambios] = await Promise.all([
    Promise.all(
      conDeMas.map(async (id) => {
        const { data, error } = await db.rpc('facturas_para_descontar', { p_compra: id })
        if (error) throw new Error(`No se pudieron leer las facturas del proveedor: ${error.message}`)
        const lista: FacturaParaDescontar[] = (data ?? []).flatMap((f) =>
          f.id && f.numero ? [{ id: f.id, numero: f.numero, moneda: codigoMoneda(f.moneda), fecha: f.fecha_emision, saldo: Number(f.saldo ?? 0) }] : [],
        )
        return [id, lista] as const
      }),
    ),
    Promise.all(
      dias.map(async (dia) => {
        const { data, error } = await db.rpc('cambio_del_dia', { p_fecha: dia, p_operacion: 'VENTA' })
        if (error) throw new Error(`No se pudo leer el tipo de cambio: ${error.message}`)
        // Sin el cambio de ese día (ni de los nueve anteriores) la base devuelve null.
        return [dia, Number(data) || null] as const
      }),
    ),
  ])
  return { descontables: new Map(facturas), cambios: new Map(cambios) }
}

/** La OC con boleta en las cifras de `pago-de-boleta`: lo que dicen en vivo las ventanas de la devolución y del pago. */
function boletaParaLaCuenta(b: CompraConBoleta): BoletaParaDevolver {
  return {
    total: b.sePaga,
    neto: Number(b.pagado ?? 0),
    aplicado: Number(b.aplicado ?? 0),
    aMano: Number(b.a_mano ?? 0),
    aOtras: Number(b.a_otras ?? 0),
    factura: b.factura,
    facturaSaldo: Number(b.factura_saldo ?? 0),
    deMas: Number(b.de_mas ?? 0),
    sinTomar: Number(b.sin_tomar ?? 0),
    otraMoneda: Boolean(b.otra_moneda),
    otraFactura: b.otra_factura,
    sinCompletar: Boolean(b.sin_completar),
    enCamino: Boolean(b.comprobante_en_camino_origen),
    entera: Boolean(b.entera),
  }
}

/**
 * Lo que falta facturar de una OC con boleta cuyas facturas la cubren en parte:
 * lo que se paga de ella menos lo que facturan (o, si es más, lo que tomaron de la boleta: la
 * factura en otra moneda no se convierte, y cuenta lo que tomó al cambio).
 */
function porFacturarDe(b: CompraConBoleta) {
  return Math.max(redondear(b.llego - Math.max(Number(b.facturado ?? 0), Number(b.aplicado ?? 0))), 0)
}

/** Lo que la factura de la compra tomó al cambio de los pagos vigentes, sumado: la factura, y cuánto en cada moneda. */
function loTomadoAlCambio(b: CompraConBoleta) {
  const tomas = b.pagos.filter((p) => !p.anulado_en).flatMap((p) => p.tomas.filter((t) => t.aMano && t.deLaCompra))
  if (tomas.length === 0) return null
  return {
    facturaId: tomas[0].facturaId,
    factura: tomas[0].factura,
    moneda: codigoMoneda(tomas[0].moneda),
    monto: redondear(tomas.reduce((s, t) => s + t.monto, 0)),
    deLaBoleta: redondear(tomas.reduce((s, t) => s + t.deLaBoleta, 0)),
  }
}

/**
 * Lo que dice la tarjeta de la OC con boleta cuando el proveedor entregó su
 * comprobante (migración 20261020210000). Registrada, la factura toma lo que
 * Tesorería pagó por la boleta: lo que le falte se paga por ella en «Facturas
 * por pagar»; si ya estaba pagada o es por menos, lo que no tomó se pagó de más,
 * y Tesorería registra la devolución o lo descuenta de otra factura del
 * proveedor. La factura en otra moneda no toma sola: Tesorería se lo pasa al
 * cambio. Nada de eso anula un pago (undécima vuelta). A quien no paga se le
 * dice quién lo hace, no se le pide. El número y los montos no se parten en el
 * teléfono.
 */
function avisoDelPago(b: CompraConBoleta, vigentes: number, paga: boolean, m: CodigoMoneda): ReactNode {
  const numero = (n: string | null) => <span className="whitespace-nowrap">{n}</span>
  const monto = (n: number, en: CodigoMoneda = m) => <span className="whitespace-nowrap">{moneda(n, en)}</span>
  const aLaFactura = (id: string | null, n: string | null) => (
    <a href={`#factura-${id}`} className="font-medium underline-offset-2 hover:underline">
      {numero(n)}
    </a>
  )
  if (anexoPorRevisar(b)) {
    // La factura es de otras OC y no alcanza para esta: el anexo está por revisar.
    const factura = <>{b.anexa} anexó a esta OC la factura {numero(b.comprobante_en_camino)}, que Contabilidad registró para otras OC y que no alcanza para esta</>
    return vigentes > 0 ? (
      <>
        {factura}: la factura no toma lo pagado por la boleta. Si el anexo fue por error, Logística lo anula en Adquisiciones; si la OC sí era parte
        de esa factura, no la pagues dos veces: pregúntale a Contabilidad.
      </>
    ) : (
      <>
        {factura}: no se paga por ella ni por su boleta mientras el anexo siga. Si fue por error, Logística lo anula en Adquisiciones y la OC se paga aquí.
      </>
    )
  }
  if (b.factura && vigentes > 0) {
    const factura = aLaFactura(b.factura_id, b.factura)
    const deMas = Number(b.de_mas ?? 0)
    const aplicado = Number(b.aplicado ?? 0)
    const devuelto = Number(b.devuelto ?? 0)
    if (deMas > 0) {
      return (
        <>
          Su factura {factura}, que llegó después, ya tenía pagos o es por menos:{' '}
          {aplicado > 0 ? <>tomó {monto(aplicado)} de lo pagado por la boleta y se pagaron</> : <>no tomó nada de lo pagado por la boleta, y se pagaron</>}{' '}
          {monto(deMas)} de más{devuelto > 0 && <>, después de los {monto(devuelto)} que ya devolvió</>}.{' '}
          {paga
            ? 'Pide al proveedor la devolución y, cuando la devuelva, regístrala con «Registrar devolución». Si te la descuenta en otra factura suya, usa «Lo descuenta de otra factura».'
            : 'Tesorería pide al proveedor la devolución.'}
        </>
      )
    }
    if (b.otra_moneda) {
      const otra = laOtra(m)
      return (
        <>
          Su factura {aLaFactura(b.otra_factura_id, b.otra_factura ?? b.factura)} va en {nombreMoneda(otra)}: no toma sola lo pagado por la boleta,
          porque el sistema no convierte, y no se paga encima. Quedan {monto(Number(b.sin_tomar ?? 0))} por pasar a ella.{' '}
          {paga
            ? 'Si el proveedor tomó ese pago a cuenta de la factura, usa «La factura lo toma al cambio» y paga solo lo que falte; si te lo devolvió, «Registrar devolución».'
            : 'Tesorería lo pasa a la factura al cambio, o registra la devolución.'}
        </>
      )
    }
    const alCambio = loTomadoAlCambio(b)
    const otraSaldo = Number(b.otra_saldo ?? 0)
    // Sus facturas la cubren en parte: falta facturar el total menos lo facturado. De eso, lo pagado por la boleta
    // que ninguna tomó lo tomará la que falta, y lo demás se paga por ella.
    const porFacturar = porFacturarDe(b)
    const sinTomar = Number(b.sin_tomar ?? 0)
    const tomara = Math.min(sinTomar, porFacturar)
    const loDemas = redondear(porFacturar - tomara)
    const sobra = redondear(sinTomar - tomara)
    const laQueFalta = (
      <>
        Falta la factura por el resto, {monto(porFacturar)}
        {tomara > 0 ? (
          <>
            : tomará los {monto(tomara)} pagados por la boleta que ninguna factura tomó{loDemas > 0 && <>, y lo demás, {monto(loDemas)}, se paga por ella</>}
          </>
        ) : (
          ', que se paga por ella cuando llegue'
        )}
        {sobra >= 1 && <>; lo que sobra, {monto(sobra)}, quedará pagado de más</>}.
      </>
    )
    if (alCambio) {
      const cambio = (
        <>
          ({monto(alCambio.deLaBoleta)} = {monto(alCambio.monto, alCambio.moneda)})
        </>
      )
      if (otraSaldo > 0) {
        return (
          <>
            Su factura {aLaFactura(alCambio.facturaId, alCambio.factura)}, en {nombreMoneda(alCambio.moneda)}, tomó al cambio lo pagado por la boleta {cambio}{' '}
            y le faltan {monto(otraSaldo, alCambio.moneda)}, que se pagan por ella en «Facturas por pagar».
          </>
        )
      }
      if (b.entera || porFacturar < 1) {
        return (
          <>
            Pagada por su factura {aLaFactura(alCambio.facturaId, alCambio.factura)}, que tomó al cambio lo pagado por la boleta {cambio}.
          </>
        )
      }
      return (
        <>
          Su factura {aLaFactura(alCambio.facturaId, alCambio.factura)} es por una parte de la OC y tomó al cambio lo suyo {cambio}. {laQueFalta}
        </>
      )
    }
    if (otraSaldo > 0 && b.otra_factura) {
      // Su factura en otra moneda no espera nada de la boleta (no quedó nada sin tomar): debe lo suyo.
      const otra = laOtra(m)
      return (
        <>
          Su factura {aLaFactura(b.otra_factura_id, b.otra_factura)}, en {nombreMoneda(otra)}, no tomó nada de lo pagado por la boleta y le faltan{' '}
          {monto(otraSaldo, otra)}, que se pagan por ella en «Facturas por pagar».
        </>
      )
    }
    const falta = Number(b.factura_saldo ?? 0)
    if (falta <= 0 && !b.entera && porFacturar >= 1) {
      return (
        <>
          Su factura {factura} es por una parte de la OC y ya tomó {monto(aplicado)} de lo pagado por la boleta. {laQueFalta}
        </>
      )
    }
    // Si lo pagado por la boleta se descontó en otra factura, esta se pagó aparte: la línea de lo descontado lo dice.
    if (falta <= 0) return aplicado > 0 ? <>Pagada por su factura {factura}, que tomó lo pagado por la boleta.</> : <>Pagada por su factura {factura}.</>
    // Un pago la dio por cancelada con menos: la diferencia es un descuento que la factura no trae.
    const sinCompletar = Boolean(b.sin_completar)
    return (
      <>
        Contabilidad registró su factura {factura}:{' '}
        {aplicado > 0 ? <>tomó {monto(aplicado)} de lo pagado por la boleta y le faltan</> : <>no tomó nada de lo pagado por la boleta y le faltan</>}{' '}
        {monto(falta)}, que se pagan por ella en «Facturas por pagar».
        {sinCompletar && (
          <>
            {' '}
            {paga ? 'Diste la OC por cancelada' : 'Tesorería la dio por cancelada'} con {monto(Number(b.pagado ?? 0))}: si el descuento sigue en pie,{' '}
            pide al proveedor la nota de crédito por {monto(falta)} y no {paga ? 'pagues' : 'paga'} esa diferencia.
          </>
        )}
        {/* Su factura es por una parte: lo que no factura espera la que falta. */}
        {!b.entera && porFacturar >= 1 && <> {laQueFalta}</>}
      </>
    )
  }
  if (!b.comprobante_en_camino) {
    // Sin factura, lo devuelto vuelve a deberse, salvo que Tesorería dijera al registrarlo que con lo que quedaba la
    // OC quedaba pagada (el proveedor cobró de más o entregó menos): entonces está cancelada y no llega aquí.
    const devuelto = Number(b.devuelto ?? 0)
    const saldo = saldoDeLaBoleta(b)
    if (b.factura || devuelto <= 0 || saldo <= 0) return null
    const neto = Number(b.pagado ?? 0)
    if (neto <= 0) {
      return paga ? (
        <>El proveedor ya devolvió todo lo que se pagó por su boleta: págala de nuevo solo si te la vuelve a cobrar.</>
      ) : (
        <>El proveedor ya devolvió todo lo que se pagó por su boleta: Tesorería la paga de nuevo solo si se la vuelve a cobrar.</>
      )
    }
    // Anular la devolución solo entra si sin ella lo pagado no pasa del total; con varias, la que decide es la última.
    const devoluciones = b.devoluciones.filter((d) => !d.anulado_en)
    const ultima = devoluciones.at(-1)
    const seAnula = ultima !== undefined && redondear(neto + Number(ultima.monto)) <= Number(b.total ?? 0)
    return paga ? (
      <>
        El proveedor devolvió {monto(devuelto)} de lo pagado y a la OC le faltan {monto(saldo)}, que se pagan aquí.
        {seAnula && (
          <>
            {' '}
            Si con lo que quedaba ya estaba pagada, anula {devoluciones.length > 1 ? 'la última devolución' : 'la devolución'} y regístrala de nuevo con «Sí,
            queda pagada».
          </>
        )}
      </>
    ) : (
      <>
        El proveedor devolvió {monto(devuelto)} de lo pagado y a la OC le faltan {monto(saldo)}: Tesorería paga lo que falta.
      </>
    )
  }
  const deLogistica = b.comprobante_en_camino_origen === 'LOGISTICA'
  const llego = deLogistica ? (
    <>El proveedor entregó la factura {numero(b.comprobante_en_camino)} y {b.anexa} la anexó a la OC</>
  ) : (
    <>Contabilidad tiene en borrador el comprobante {numero(b.comprobante_en_camino)} de esta OC</>
  )
  const lo = deLogistica ? 'la' : 'lo'
  return vigentes > 0 ? (
    <>
      {llego}: cuando Contabilidad {lo} registre, toma lo que ya se pagó por la boleta y solo se paga lo que falte, en «Facturas por pagar». Si es por
      menos, el sistema avisa lo pagado de más.
    </>
  ) : (
    <>
      {llego}: cuando Contabilidad {lo} registre, se paga en «Facturas por pagar».
    </>
  )
}

/**
 * Lo que dice la ventana «Anular el pago» de la OC con boleta cuando el pago no
 * salió: lo que la base va a hacer. Si su factura había tomado los pagos por la
 * boleta, los vuelve a repartir sin este; lo que una factura tomaba a mano de
 * él (al cambio, o descontado) se deshace y esa factura vuelve a deberlo. Sin
 * factura, la OC sigue pagada si la base dice que otro pago la sigue dando por
 * cancelada sin este, o si los otros llegan al total; si la dio por cancelada
 * uno que contaba con este, eso deja de valer.
 */
function queQuedaAlAnular(b: CompraConBoleta, pagoId: string, m: CodigoMoneda): string {
  const pago = b.pagos.find((p) => p.id === pagoId)
  const este = Number(pago?.monto ?? 0)
  const otros = b.pagos.filter((p) => !p.anulado_en && p.id !== pagoId)
  // Lo que tomaban a mano de este pago se deshace con él (`conciliar_pago_directo`).
  const aMano = (pago?.tomas ?? []).filter((t) => t.aMano)
  const deshace = aMano.map((t) =>
    t.deLaCompra
      ? `La factura ${t.factura} tomó a mano ${moneda(t.monto, codigoMoneda(t.moneda))} de este pago: deja de tomarlo y vuelve a deber eso.`
      : `Lo descontado de la factura ${t.factura} con este pago se deshace: vuelve a deber ${moneda(t.monto, codigoMoneda(t.moneda))}.`,
  )
  if (anexoPorRevisar(b)) {
    return `La factura ${b.comprobante_en_camino} anexada a esta OC, que Contabilidad registró para otras OC, no alcanza para ella: la OC vuelve a deber, y se paga por su boleta cuando Logística anule ese anexo.`
  }
  if (b.factura) {
    const queda = queQuedaSinElPago(boletaParaLaCuenta(b), este, pago?.tomas ?? [], m)
    return [queda, ...deshace].filter(Boolean).join(' ')
  }
  if (b.comprobante_en_camino) {
    return `La OC se paga por su comprobante ${b.comprobante_en_camino} en «Facturas por pagar» cuando Contabilidad lo registre${
      otros.length > 0 ? ': tomará lo que quede pagado por la boleta' : ''
    }.`
  }
  const neto = redondear(Number(b.pagado ?? 0) - este)
  // Dada por pagada con menos, la base dice si lo seguiría sin este pago (`sin_completar_al_anular`):
  // el «Sí, queda pagada» que contaba con él deja de valer, o vale uno de antes (20270122100000).
  if (sinCompletarAlAnular(b, pagoId)) return 'La OC sigue pagada: otro de sus pagos la dio por cancelada.'
  // Contra lo que se le debe: su total sin lo que no llegó (20270122100500).
  if (b.sePaga <= 0) return b.llego > 0 ? 'Lo que llegó de la OC se devolvió: no queda debiendo.' : 'De la OC no llegó nada: no queda debiendo.'
  const marca = b.sin_completar ? b.pagos.find((p) => p.id === b.pago_que_cancela && p.id !== pagoId) : undefined
  if (marca && neto < b.sePaga) {
    return `La OC vuelve a deber ${importeJunto(b.sePaga - neto, m)}: el «Sí, queda pagada» del pago de ${importeJunto(Number(marca.monto), m)} contaba con este de ${importeJunto(este, m)} y deja de valer. Al registrar el pago bien, di otra vez si queda pagada.`
  }
  if (otros.length > 0 && neto >= b.sePaga) {
    return b.valeLoQueNoLlego > 0 ? 'La OC sigue pagada: sus otros pagos cubren lo que sí llegó.' : 'La OC sigue pagada: sus otros pagos cubren el total.'
  }
  return `La OC vuelve a deber ${importeJunto(b.sePaga - neto, m)}.`
}

/** El importe sin partirse entre renglones: «S/» y la cifra juntos. */
const importeJunto = (v: number, m: CodigoMoneda) => moneda(Math.max(redondear(v), 0), m).replace(' ', '\u00a0')

const redondear = (n: number) => Math.round(n * 100) / 100

/**
 * Por si no se pudo preguntar a la base: la OC de la tabla puente que no deja
 * pagar la factura, en el orden en que la base lo dice (rechazada, anulada, por
 * aprobar). No ve la OC que la anexó: para eso está `ocs_que_traban_las_facturas`.
 */
function trabaPorSusOc(c: CuentaPorPagar): OcQueTraba | null {
  if (Number(c.saldo) <= 0) return null
  const orden = (a: string | null) => (a === 'RECHAZADA' ? 0 : a === 'ANULADA' ? 1 : 2)
  const [o] = ocsQueTraban(c.control?.ordenes ?? []).sort((a, b) => orden(a.aprobacion) - orden(b.aprobacion))
  return o ? { nombre: nombreDeOc(o), aprobacion: o.aprobacion } : null
}

/** Lo que le pide a Tesorería algo que no es pagar: lo pagado de más, o la factura en otra moneda que espera lo pagado por la boleta. */
function pideAlgo(b: CompraConBoleta) {
  return Number(b.de_mas ?? 0) > 0 || Boolean(b.otra_moneda)
}

/** Logística le anexó una factura que Contabilidad registró para otras OC y no alcanza para esta: no la toma ni se paga por ella. */
function anexoPorRevisar(b: CompraConBoleta) {
  return b.comprobante_en_camino_origen === 'REGISTRADA' && b.comprobante_en_camino_alcanza === false
}

/**
 * Lo que la base diría de la OC sin factura si se anula esa devolución o ese
 * pago: si queda cancelada sin llegar al total (`compras_con_boleta_por_pagar`
 * lo trae para cada devolución vigente y, si está dada por pagada con menos,
 * para cada pago vigente). Con factura no cuenta: la factura dice cuánto se paga.
 */
function sinCompletarAlAnular(b: CompraConBoleta, id: string) {
  const mapa = b.sin_completar_al_anular
  return Boolean(mapa && typeof mapa === 'object' && !Array.isArray(mapa) && mapa[id] === true)
}

/**
 * Por qué la base no deja anular la devolución: sin ella, lo pagado por la boleta
 * pasaría de su total (por los pagos de después, o porque el total bajó). Null si entra.
 * Dice cuánto falta registrar devuelto para que entre; si el proveedor no devolvió tanto, se le pagó de más y nada
 * más se registra hasta que devuelva la diferencia (un pago no se anula con una devolución vigente). No supone qué es
 * lo registrado antes o después. Lo mismo que `anular_devolucion_compra`.
 */
function noSeAnulaLaDevolucion(b: CompraConBoleta, monto: number, m: CodigoMoneda): string | null {
  const sinElla = redondear(Number(b.pagado ?? 0) + monto)
  const total = Number(b.total ?? 0)
  if (sinElla <= total) return null
  return `No se puede anular todavía: sin ella, lo pagado por la boleta (${moneda(sinElla, m)}) pasaría de su total (${moneda(total, m)}): para anularla, antes tienen que quedar registrados otros ${moneda(redondear(sinElla - total), m)} devueltos. Registra lo que el proveedor devolvió y todavía no está registrado y enseguida anula esta. Si no llega a esa cifra, se le pagó de más: no registres nada más todavía; pídele la diferencia y, cuando entre, registra lo que falte y enseguida anula esta. Si pregunta si la OC queda pagada, contesta cómo quedará después de anular esta.`
}

/**
 * Lo que le falta pagar a una OC con boleta, sobre lo neto (lo pagado menos lo devuelto) y sin lo que ya no llega;
 * una cancelada «a cuenta» ya no debe nada.
 */
function saldoDeLaBoleta(b: CompraConBoleta) {
  return b.cancelada ? 0 : Math.max(redondear(b.sePaga - Number(b.pagado ?? 0)), 0)
}

/** Lo que se paga hoy de una factura: su saldo sin lo que cobra y no llegó, que lo baja la nota de crédito. */
function sePagaDeLaFactura(c: CuentaPorPagar) {
  return Math.max(redondear(Number(c.saldo) - cobraLoQueNoLlego(c.control)), 0)
}

/**
 * Lo que Logística dijo que ya no llega de la OC, con lo que vale: el total de la
 * OC sigue siendo lo que se compró, y pagarlo entero es pagar lo que no llegó. Sin
 * `vale` (se paga por su factura) solo dice qué no llegó.
 */
function LoQueNoSePaga({
  noLlego,
  vale,
  devuelto = 0,
  sePaga,
  neto,
  deMas,
  cancelada,
  registra = false,
  aCuenta,
  moneda: m,
}: {
  noLlego: NoLlego[] | undefined
  vale: number
  /** Va con boleta: lo que se le devolvió al proveedor y no repone, que tampoco se paga. */
  devuelto?: number
  /** El total de la OC sin lo que no llegó ni `devuelto`. */
  sePaga: number
  /** Lo pagado menos lo devuelto. */
  neto: number
  /** Lo que se pagó de lo que no llegó: no es `neto − sePaga` si el proveedor devolvió además lo que se le regresó. */
  deMas: number
  cancelada: boolean
  /** Quien mira registra la devolución en esta misma fila. */
  registra?: boolean
  /**
   * La OC con factura que se paga a cuenta (regla 24): lo pagado de más es un adelanto, y lo descuenta su
   * próxima factura. `sobra` es lo que queda de él; `deOtras`, lo que ya descontó otra factura suya;
   * `porSuFactura`, lo que de esta OC se pagó aparte, por su propia factura.
   */
  aCuenta?: { sobra: number; deOtras: number; porSuFactura: number }
  moneda: CodigoMoneda
}) {
  if (!noLlego || noLlego.length === 0) return null
  const porPagar = redondear(sePaga - neto)
  const monto = (n: number) => <span className="tabular whitespace-nowrap">{moneda(n, m)}</span>
  const sobra = aCuenta && aCuenta.sobra >= 1 ? aCuenta.sobra : 0
  return (
    <div className="mt-1 space-y-0.5" data-no-se-paga={vale > 0 ? vale : undefined}>
      <YaNoLlegan noLlego={noLlego} />
      {aCuenta && (sobra > 0 || (vale > 0 && deMas > 0)) ? (
        <p className={sobra > 0 ? 'text-xs font-medium text-aviso' : 'text-xs text-texto-suave'} data-sobra-a-cuenta={sobra}>
          {sePaga > 0 ? <>Lo que sí llegó vale {monto(sePaga)}</> : 'No llegó nada'}
          {sobra > 0 && sePaga > 0 && aCuenta.porSuFactura > 0 && (
            <>{aCuenta.porSuFactura >= sePaga ? ', que ya se pagó por su factura,' : <>, de los que {monto(aCuenta.porSuFactura)} ya se pagaron por su factura,</>}</>
          )}{' '}
          y se le pagaron {monto(neto)} a cuenta
          {sobra > 0 ? (
            <>
              {aCuenta.deOtras > 0 && <>, de los que otra factura suya ya descontó {monto(aCuenta.deOtras)}</>}: los {monto(sobra)} que sobran los descuenta la primera
              factura suya con saldo. Si te los devuelve, anula el pago y registra solo lo que quedó.
            </>
          ) : (
            `: lo que sobraba ya se descontó de ${aCuenta.deOtras > 0 ? 'otra' : 'una'} factura suya.`
          )}
        </p>
      ) : (
        vale > 0 &&
        (deMas > 0 ? (
          <p className="text-xs font-medium text-peligro">
            {devuelto > 0 ? <>Se pagaron {monto(deMas)} de más, por lo que no llegó o se devolvió</> : <>Se pagaron {monto(deMas)} de lo que no llegó</>}: pídele al
            proveedor que los devuelva{registra && ' y regístralos con «Registrar devolución»'}.
          </p>
        ) : sePaga <= 0 ? (
          <p className="text-xs text-texto-suave">{devuelto > 0 ? 'Lo que llegó de esta OC se devolvió: no se paga.' : 'No llegó nada de esta OC: no se paga.'}</p>
        ) : porPagar <= 0 ? (
          <p className="text-xs text-texto-suave">
            Lo que no llegó vale {monto(vale)}
            {devuelto > 0 && <> y lo que se devolvió, {monto(devuelto)}</>}. {devuelto > 0 ? 'Lo demás' : 'Lo que sí llegó'} ya está pagado.
          </p>
        ) : (
          !cancelada && (
            <p className="text-xs font-medium text-aviso">
              Lo que no llegó vale {monto(vale)}
              {devuelto > 0 && <> y lo que se devolvió, {monto(devuelto)}</>}. Por {devuelto > 0 ? 'lo demás' : 'lo que sí llegó'} falta pagar {monto(porPagar)}.
            </p>
          )
        ))
      )}
    </div>
  )
}

/** Una nota del proveedor con algo a favor que se puede descontar de una factura. */
type NotaQueDescuenta = { id: string; numero: string; aFavor: number }

/** Por qué no sale ninguna cuenta del proveedor, si quien mira puede verlas. */
function sinCuentas(verCuentas: boolean, conProveedor: boolean) {
  if (!verCuentas) return null
  return conProveedor
    ? 'El proveedor no tiene cuentas activas en Proveedores: pídeselas a Logística.'
    : 'La factura no está ligada a una OC: busca la cuenta del proveedor en Proveedores.'
}

/** Cómo se lee en la línea de un pago lo que una factura tomó de él: sola, al cambio o descontado. */
function textoDeLaToma(t: CompraConBoleta['pagos'][number]['tomas'][number], m: CodigoMoneda) {
  const enLaFactura = moneda(t.monto, codigoMoneda(t.moneda))
  const deLaBoleta = codigoMoneda(t.moneda) !== m ? ` (${moneda(t.deLaBoleta, m)})` : ''
  if (!t.aMano) return `tomado por la factura ${t.factura}: ${enLaFactura}`
  if (t.deLaCompra) return `tomado al cambio por ${t.factura}: ${enLaFactura}${deLaBoleta}`
  return `descontado en ${t.factura}: ${enLaFactura}${deLaBoleta}`
}

/**
 * El código interno de un documento, como lo nombran las demás pantallas: uno o
 * varios, o que no tiene. Cada código entero en su línea: en el teléfono no se parte.
 */
function CodigosInternos({ codigos, alInicio = false }: { codigos: string[]; alInicio?: boolean }) {
  const palabra = (texto: string) => (alInicio ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto)
  if (codigos.length === 0) return <>{palabra('sin código interno')}</>
  return (
    <>
      {palabra(codigos.length === 1 ? 'código' : 'códigos')}{' '}
      {codigos.map((codigo, i) => (
        <span key={codigo}>
          {i > 0 && ', '}
          <span className="tabular whitespace-nowrap">{codigo}</span>
        </span>
      ))}
    </>
  )
}

/** Una factura de compra: sus OC, el aviso de monto, lo pagado con cada voucher y el botón para pagar. */
function Factura({
  cuenta: c,
  paga,
  pasa,
  verOc,
  verCuentas,
  hoy,
  correcciones,
  cuentasCaja,
  cajas,
  esperaBoleta,
  nombresOc,
  noLlegan = null,
  aFavor = [],
  apruebaCompras = false,
  quienAprueba = 'Gerencia',
  traba = null,
  mias = [],
}: {
  cuenta: CuentaPorPagar
  paga: boolean
  /** Quien aprueba las compras: la factura en espera lleva a Aprobación de compras. */
  apruebaCompras?: boolean
  /** El puesto que aprueba, según la regla. */
  quienAprueba?: string
  /** La OC que no deja pagarla, según la base (`ocs_que_traban_las_facturas`). */
  traba?: OcQueTraba | null
  /** Puede pasar a una factura lo pagado por la boleta, o deshacerlo. */
  pasa: boolean
  verOc: boolean
  verCuentas: boolean
  hoy: string
  correcciones: CorreccionVista[] | undefined
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
  /** La OC con boleta cuyo pago espera esta factura en otra moneda, si la hay. */
  esperaBoleta: CompraConBoleta | undefined
  /** Las áreas de quien mira: lo suyo dice «Te toca» (plan 11.2). */
  mias?: QuienLoTiene[]
  nombresOc: Map<string, string>
  /** Lo que Logística dijo que ya no llega, por OC. */
  noLlegan?: Map<string, NoLlego[]> | null
  /** Las notas del proveedor con algo a favor que se pueden descontar de esta factura. */
  aFavor?: NotaQueDescuenta[]
}) {
  const m = codigoMoneda(c.moneda)
  const saldo = Number(c.saldo)
  const control = c.control
  const aviso = control ? (CONTROL_FACTURA_COMPRA[control.control] ?? { etiqueta: control.control, tono: 'neutro' as const }) : null
  const avisos = avisosDeFacturaRegistrada(c, control)
  const ordenes = control?.ordenes ?? []
  // Lo que tomó de lo pagado a cuenta al proveedor (regla 24): es un anticipo descontado, no un pago de esta factura.
  const anticipo = redondear(c.pagos.filter((p) => !p.anulado_en && esAnticipo(p.referencia)).reduce((t, p) => t + Number(p.monto), 0))
  // La base no deja pagar la factura de una OC que Gerencia no aprobó (migración 20261027100000):
  // en vez del botón, la factura dice a quién espera. La OC la dice la base (20261126560000).
  const rechazada = traba && (traba.aprobacion === 'RECHAZADA' || traba.aprobacion === 'ANULADA') ? traba : null
  // Lo que Tesorería mira al pagar: la factura, sus OC y a dónde transferir.
  const documentos: DocumentoParaPagar[] = [
    ...(c.url ? [{ clave: 'factura', etiqueta: `Factura ${c.numero_documento ?? ''}`.trim(), url: c.url }] : []),
    ...(verOc ? ordenes.map((o) => ({ clave: o.id, etiqueta: `PDF de la ${nombreDeOc(o)}`, url: pdfDeLaOc(o.id) })) : []),
  ]
  // Lo que Tesorería le pasó a mano de cada OC con boleta se deshace junto: el botón va en la última línea de esa OC.
  const aManoVigentes = c.pagos.filter((p) => p.monto_de_la_boleta !== null && !p.anulado_en && p.ordenCompraDeLaBoleta)
  const ultimaAMano = new Map(aManoVigentes.map((p) => [p.ordenCompraDeLaBoleta!, p.id]))
  const aManoDe = (oc: string) => redondear(aManoVigentes.filter((p) => p.ordenCompraDeLaBoleta === oc).reduce((s, p) => s + Number(p.monto), 0))
  // Tomaba de pagos por la boleta que se anularon por mal registrados: si ese dinero sí salió, se paga con el mismo
  // voucher, no con otro. Una sola nota con todo lo que tomaban. Lo que Tesorería registró en la factura después de
  // la primera anulación se descuenta, y cuando llega a lo que tomaban la nota ya no corre: lo que siga debiendo sí
  // se transfiere. Si la factura debía algo aparte de esas tomas (`deudaPropia`), no se sabe si lo registrado pagó
  // eso o lo que tomaban: la nota no da la cifra del resto, que podría pagarse dos veces.
  const tomasAnuladas = c.pagos
    .filter((p) => p.pago_orden_compra_id && p.anulado_en && p.motivo_anulacion?.startsWith('Se anuló el pago de la boleta'))
    .sort((a, b) => (a.anulado_en! < b.anulado_en! ? -1 : 1))
  const tomabaDeAnulados = redondear(tomasAnuladas.reduce((s, p) => s + Number(p.monto), 0))
  const primeraAnulacion = tomasAnuladas[0]?.anulado_en ?? null
  const sumar = (cumple: (q: CuentaPorPagar['pagos'][number]) => boolean) =>
    redondear(c.pagos.filter((q) => !q.anulado_en && cumple(q)).reduce((s, q) => s + Number(q.monto), 0))
  const registradoDespues = primeraAnulacion ? sumar((q) => !q.pago_orden_compra_id && q.creado_en > primeraAnulacion) : 0
  const deudaPropia = primeraAnulacion
    ? Math.max(
        redondear(Number(c.total) - tomabaDeAnulados - sumar((q) => Boolean(q.pago_orden_compra_id)) - sumar((q) => !q.pago_orden_compra_id && q.creado_en <= primeraAnulacion)),
        0,
      )
    : 0
  const faltaDeAnulados = saldo > 0 && registradoDespues < tomabaDeAnulados ? Math.min(redondear(tomabaDeAnulados - registradoDespues), saldo) : 0
  const mismoVoucher = tomasAnuladas.length > 1 ? 'esos mismos vouchers' : 'ese mismo voucher'
  const espera = saldo > 0 && esperaBoleta?.id ? esperaBoleta : null
  // Lo que la factura cobra y no llegó: no se paga, lo baja la nota de crédito que consigue Contabilidad.
  const cobraDeMas = Math.min(cobraLoQueNoLlego(control), Math.max(saldo, 0))
  const sePaga = redondear(saldo - cobraDeMas)
  // Si puede cobrarlo y no se sabe, se mira antes de pagarla: la línea del control dice por qué.
  const revisar = saldo > 0 && hayQueRevisarLoQueNoLlego(control)
  // Su propia nota de crédito baja lo que cobra: no es un pago de lo que sí llegó.
  const yaPago = c.pagos.some((p) => !p.anulado_en && !(p.notaCredito && !p.notaCredito.deOtraFactura))
  const loQueYaNoLlega = ordenes.flatMap((o) => noLlegan?.get(o.id) ?? [])
  const totalAFavor = redondear(aFavor.reduce((t, n) => t + n.aFavor, 0))
  // En la tarjeta enlaza a cada nota; dentro de la ventana de pago solo lo dice, porque el enlace quedaría detrás.
  const lineaAFavor = (enlazar: boolean) =>
    saldo > 0 && aFavor.length > 0 ? (
      <p className="text-xs text-aviso" data-a-favor-de-la-factura={c.numero_documento ?? ''}>
        El proveedor tiene {moneda(totalAFavor, m)} a favor en{' '}
        {aFavor.map((n, i) => (
          <span key={n.id}>
            {i > 0 && (i === aFavor.length - 1 ? ' y ' : ', ')}
            {enlazar ? (
              <a href={`#nota-credito-${n.id}`} className="tabular inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline sm:min-h-0">
                la nota {n.numero}
              </a>
            ) : (
              <span className="tabular font-medium">la nota {n.numero}</span>
            )}
          </span>
        ))}
        {enlazar
          ? ': descuéntalo de esta factura antes de pagarla, o paga solo lo que corresponda.'
          : ': si el proveedor lo toma a cuenta de esta factura, descuéntalo antes en «Notas de crédito a favor» y paga solo lo que falte.'}
      </p>
    ) : null
  return (
    // El id es el ancla con que Adquisiciones salta a esta factura.
    <article id={`factura-${c.id}`} data-fila-de={[c.id, ...c.codigosPorOc.keys()].join(' ')} className="scroll-mt-20 rounded-[var(--radius-base)] border border-borde p-3 target:border-acento">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        {/* Con un aviso largo, el monto sigue en su columna de la derecha. */}
        <div className="min-w-0 sm:flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-texto">
              {c.proveedor} · <span className="tabular">{c.numero_documento}</span>
            </span>
            {saldo <= 0 && <Insignia tono="exito">Pagada</Insignia>}
            {saldo > 0 && Number(c.pagado) > 0 && <Insignia tono="aviso">Pagada en parte</Insignia>}
            {c.enEspera && saldo > 0 && <Insignia tono="aviso">Espera a Contabilidad</Insignia>}
            {traba &&
              (rechazada ? (
                <Insignia tono="peligro">{rechazada.aprobacion === 'ANULADA' ? 'OC anulada' : 'OC rechazada'}</Insignia>
              ) : (
                <Insignia tono="aviso">Espera a {quienAprueba}</Insignia>
              ))}
            {aviso && <Insignia tono={aviso.tono}>{aviso.etiqueta}</Insignia>}
            <InsigniaDelDetector avisos={avisos} />
          </p>
          <p className="text-xs text-texto-suave">
            {definir(TIPO_COMPROBANTE, c.tipo ?? '').etiqueta} · {c.condicion_pago === 'CREDITO' ? 'crédito' : 'contado'} ·{' '}
            <CodigosInternos codigos={c.codigos} /> ·{' '}
            {/* Puede que ya se haya pagado fuera: no vence hasta que Contabilidad lo diga. */}
            {c.enEspera && saldo > 0 ? 'sin vencimiento hasta que Contabilidad diga si se pagó' : <Vencimiento dia={c.fecha_vencimiento} saldo={saldo} />}
          </p>
          {ordenes.length > 0 && (
            <p className="text-xs text-texto-suave">
              {ordenes.length > 1 && `${ordenes.length} OC: `}
              {/* El PDF de cada OC va abajo, con la factura y las cuentas del proveedor. */}
              {ordenes.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && ' · '}
                  <span className={`tabular text-texto ${o.numero ? 'whitespace-nowrap' : ''}`}>{nombreDeOc(o)}</span>
                  {ordenes.length > 1 && (c.codigosPorOc.get(o.id) ?? []).length > 0 && ` (${c.codigosPorOc.get(o.id)?.join(', ')})`}
                </span>
              ))}
            </p>
          )}
          {control && detalleDelControl(control, (n, otra) => moneda(n, otra ? codigoMoneda(otra) : m)) && (
            <p
              className={`text-xs ${elControlAvisa(control) ? 'text-aviso' : 'text-texto-suave'} ${revisar ? 'font-medium' : ''}`}
              data-factura-por-revisar={revisar ? (c.numero_documento ?? '') : undefined}
            >
              {detalleDelControl(control, (n, otra) => moneda(n, otra ? codigoMoneda(otra) : m))}
            </p>
          )}
          <YaNoLlegan noLlego={loQueYaNoLlega} className="mt-1" />
          {/* La que todavía no se puede pagar no dice cuánto pagar: el control ya dice cuánto cobra de lo que no llegó. */}
          {cobraDeMas > 0 && !traba && !espera && !c.enEspera && (
            <p className="text-xs font-medium text-aviso" data-factura-no-llego={c.numero_documento ?? ''}>
              {sePaga > 0 ? (
                <>
                  Por lo que sí llegó {paga ? 'paga' : 'se pagan'} solo <span className="tabular whitespace-nowrap">{moneda(sePaga, m)}</span>: lo demás lo baja la nota de
                  crédito.
                </>
              ) : yaPago ? (
                <>Lo que sí llegó ya está pagado: {paga ? 'no pagues' : 'no se paga'} más mientras Contabilidad consigue la nota de crédito.</>
              ) : (
                <>Cobra solo lo que no llegó: {paga ? 'no la pagues' : 'no se paga'} mientras Contabilidad consigue la nota de crédito.</>
              )}
            </p>
          )}
          <AvisosDelDetector avisos={avisos} />
          <HistorialDeCorrecciones correcciones={correcciones} />
        </div>
        {/* En el teléfono baja bajo el proveedor, alineada a la izquierda como el resto. */}
        <div className="sm:text-right">
          <p className="tabular text-sm font-semibold text-texto">
            {saldo > 0 ? `${c.enEspera ? 'Saldo por confirmar' : 'Saldo'} ${moneda(saldo, m)}` : moneda(c.total, m)}
          </p>
          <p className="tabular text-xs text-texto-suave">
            Total {moneda(c.total, m)}
            {/* Lo pagado también como parte del total de la factura (DKS, 27/10/2026: porcentaje y costo). El anticipo
                que tomó de lo pagado a cuenta va aparte (entrega 24B): no salió de la caja por esta factura. */}
            {Number(c.pagado) > 0 && saldo > 0 && (
              <>
                {redondear(Number(c.pagado) - anticipo) > 0.005 && (
                  <>
                    {' · pagado '}
                    <span className="whitespace-nowrap">{moneda(redondear(Number(c.pagado) - anticipo), m)}</span>
                  </>
                )}
                {anticipo > 0 && (
                  <>
                    {' · anticipo descontado '}
                    <span className="whitespace-nowrap" data-anticipo-descontado>
                      {moneda(anticipo, m)}
                    </span>
                  </>
                )}
                {parteDe(c.pagado, c.total) !== null && ` · ${porcentaje(parteDe(c.pagado, c.total))}`}
              </>
            )}
          </p>
        </div>
      </div>

      {/* La factura, sus OC y a dónde transferir, como en la OC con boleta y la OS; debajo, el pago. */}
      <div className="mt-2 space-y-2">
        {/* Qué le falta para pagarla y de quién (plan 11.2). */}
        <LoQueFaltaDeLaFila
          mias={mias}
          falta={faltaDeLaFactura({ saldo, enEspera: Boolean(c.enEspera), esperaLaBoleta: Boolean(espera), traba, aprueba: quienAprueba, noLlego: cobraDeMas, revisar })}
        />
        <ParaPagar
          documentos={documentos}
          cuentas={saldo > 0 && !espera && !c.enEspera && !traba ? c.cuentasProveedor : []}
          monedaDocumento={m}
          sinCuentas={saldo > 0 && !espera && !c.enEspera && !traba ? sinCuentas(verCuentas, ordenes.length > 0) : null}
        />
        {paga &&
          faltaDeAnulados > 0.005 && (
            <p className="text-xs text-aviso">
              {tomasAnuladas.length === 1 ? (
                <>
                  {/* Qué pago y por qué se anuló lo dice su línea «Anulado» de abajo: aquí repetía la OC con su nombre largo. */}
                  Tomaba {moneda(tomasAnuladas[0].monto, m)} del pago por la boleta, que se anuló.
                </>
              ) : (
                <>
                  Tomaba {moneda(tomabaDeAnulados, m)} de {tomasAnuladas.length} pagos por la boleta que se anularon.
                </>
              )}{' '}
              {registradoDespues <= 0 ? (
                <>Si ese dinero sí salió, no transfieras otra vez: registra aquí el pago con {mismoVoucher}.</>
              ) : deudaPropia > 0 ? (
                <>
                  Después se registraron {moneda(registradoDespues, m)} en esta factura. Si ese dinero sí salió, no lo transfieras otra vez: lo que
                  de él no esté entre lo registrado, regístralo aquí con {mismoVoucher}.
                </>
              ) : (
                <>
                  Después se registraron {moneda(registradoDespues, m)} en esta factura. Si el resto, {moneda(faltaDeAnulados, m)}, también salió, no
                  lo transfieras otra vez: regístralo aquí con {mismoVoucher}.
                </>
              )}
            </p>
          )}
        {lineaAFavor(true)}
        {c.enEspera ? (
          // La OC con boleta se dio por pagada fuera: la base no deja pagarla hasta que Contabilidad lo diga (migración 20261022175000).
          <p className="text-xs text-aviso">
            {/* La base la nombra con `nombre_de_oc`: «OC sin número (ref. del proveedor …)» es largo y tiene que poder partirse. */}
            Espera a Contabilidad: la{' '}
            <span className={c.enEspera.compra.startsWith('OC sin número') ? undefined : 'whitespace-nowrap'}>{c.enEspera.compra}</span> va con boleta y se dio por pagada fuera del
            sistema. Contabilidad dice si ya se pagó o si falta pagarla, y entonces se paga aquí lo que corresponda.
          </p>
        ) : rechazada ? (
          // Qué pasa y de quién es ya lo dice la línea de lo que falta: aquí no se repite.
          null
        ) : traba ? (
          // Qué falta y de quién ya lo dice la línea de arriba, con sus días; aquí queda solo el camino de quien aprueba.
          apruebaCompras && (
            // Directo a la tarjeta de la OC que la traba, que puede no ser una de las de la factura (la que la anexó).
            <a
              href={traba.id ? `/compras/aprobacion#OC-${traba.id}` : '/compras/aprobacion'}
              className="inline-flex min-h-11 items-center text-xs font-medium text-aviso underline-offset-2 hover:underline sm:min-h-0"
            >
              Aprobar la <span className="ml-1 whitespace-nowrap">{traba.nombre}</span>
            </a>
          )
        ) : espera ? (
          <p className="text-xs text-aviso">
            Espera lo pagado por la boleta de la <span className={espera.numero ? 'whitespace-nowrap' : undefined}>{nombreDeOc(espera)}</span>:{' '}
            <span className="whitespace-nowrap">{moneda(Number(espera.sin_tomar ?? 0), codigoMoneda(espera.moneda))}</span> sin pasar a esta factura.{' '}
            {pasa ? (
              <>
                Primero, en{' '}
                <a href={`#compra-${espera.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline sm:min-h-0">
                  su OC con boleta
                </a>
                , «La factura lo toma al cambio»; después se paga aquí lo que falte.
              </>
            ) : (
              'Tesorería lo pasa a la factura al cambio antes de pagarla.'
            )}
          </p>
        ) : (
          // El botón sigue aunque cobre lo que no llegó: el sistema avisa, y Tesorería decide con el proveedor.
          paga &&
          saldo > 0 &&
          c.id && (
            <PagarFactura
              adquisicionId={c.id}
              numero={c.numero_documento ?? 'factura'}
              proveedor={c.proveedor ?? ''}
              hoy={hoy}
              saldo={saldo}
              noLlego={cobraDeMas}
              revisar={revisar}
              yaPago={yaPago}
              codigoMoneda={m}
              cuentas={cuentasCaja}
              paraPagar={
                <>
                  {lineaAFavor(false)}
                  <ParaPagar documentos={documentos} cuentas={c.cuentasProveedor} monedaDocumento={m} sinCuentas={sinCuentas(verCuentas, ordenes.length > 0)} />
                </>
              }
            />
          )
        )}
      </div>
      {c.pagos.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-t border-borde pt-2">
          {c.pagos.map((p) => {
            const deLaBoleta = Boolean(p.pago_orden_compra_id)
            // Lo que bajó una nota de crédito no salió de la caja ni se anula como un pago (migración 20261022190000).
            const nota = p.notaCredito
            if (nota) {
              return (
                <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <span className={`text-texto-suave ${p.anulado_en ? 'line-through' : ''}`}>
                    Nota de crédito del {fecha(p.fecha)} · <span className="tabular text-texto">{moneda(p.monto, m)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {p.anulado_en && <span className="text-peligro">Anulada: {p.motivo_anulacion}</span>}
                    {p.url && (
                      <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                        <FileText aria-hidden className="size-3.5" />
                        Nota {nota.numero}
                      </a>
                    )}
                    {nota.deOtraFactura && !p.anulado_en && (
                      <a href="#notas-credito" className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">
                        Descontada de otra factura
                      </a>
                    )}
                  </span>
                </li>
              )
            }
            const aMano = p.monto_de_la_boleta !== null
            const otraMoneda = aMano && p.monedaDeLaBoleta !== null && codigoMoneda(p.monedaDeLaBoleta) !== m
            return (
              <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
                <span className="text-texto-suave">
                  <span className={p.anulado_en ? 'line-through' : undefined}>
                    {/* El que tomó del pago por la boleta lleva en la referencia de qué OC y de qué día es, y si fue al cambio o descontado.
                        El de un pago a cuenta es el anticipo del proveedor: se dice así, con la OC que lo pagó (entrega 24B). */}
                    {deLaBoleta && esAnticipo(p.referencia) ? (
                      <span data-anticipo-de={ocDelAnticipo(p, nombresOc)}>
                        Anticipo descontado · <span className="tabular text-texto">{moneda(p.monto, m)}</span> · lo pagó a cuenta la{' '}
                        <span className="whitespace-nowrap">{ocDelAnticipo(p, nombresOc)}</span> el {fecha(p.fecha)}
                        {p.ordenCompraDeLaBoleta && ordenes.length > 0 && !ordenes.some((o) => o.id === p.ordenCompraDeLaBoleta) && ', otra OC del proveedor'}
                        {p.montoDeLaBoletaEntero != null && Math.abs(Number(p.montoDeLaBoletaEntero) - Number(p.monto)) > 0.005 && (
                          <>
                            {' '}
                            (de un pago de <span className="tabular whitespace-nowrap">{moneda(Number(p.montoDeLaBoletaEntero), m)}</span>)
                          </>
                        )}
                      </span>
                    ) : (
                      <>
                    Pago del {fecha(p.fecha)} · <span className="tabular text-texto">{moneda(p.monto, m)}</span>
                    {otraMoneda && ` (${moneda(Number(p.monto_de_la_boleta), codigoMoneda(p.monedaDeLaBoleta))} de la boleta)`} ·{' '}
                    {deLaBoleta ? p.referencia : `op. ${p.referencia}`}
                      </>
                    )}
                  </span>
                  {/* Fuera del tachado: que su egreso también se anuló es lo que se tiene que leer. El de la boleta movió la caja allá. */}
                  {!deLaBoleta && <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={m} />}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {p.anulado_en && <span className="text-peligro">Anulado: {p.motivo_anulacion}</span>}
                  {p.url && (
                    <a href={p.url} target="_blank" rel="noreferrer" data-visor-detalle={`Pago del ${fecha(p.fecha)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                      <FileText aria-hidden className="size-3.5" />
                      {/* El descuento lleva su nota de crédito (DKS, 2026-10-21); lo que tomó sola, el voucher de la boleta. */}
                      {deLaBoleta
                        ? p.esNota
                          ? 'Nota de crédito o documento'
                          : p.referencia?.startsWith('Pago a cuenta de la ')
                            ? 'Voucher del pago a cuenta'
                            : 'Voucher de la boleta'
                        : 'Voucher'}
                    </a>
                  )}
                  {!p.archivo_ruta && !deLaBoleta && !p.anulado_en && <span>sin voucher (anotado antes)</span>}
                  {/* Mal registrado o devuelto por el proveedor: se anula aquí, y la factura vuelve a deberlo.
                      El pago a cuenta de una OC con factura (regla 24) no tiene fila de boleta adonde ir. */}
                  {paga && deLaBoleta && !p.anulado_en && p.referencia?.startsWith('Pago a cuenta de la ') && p.pago_orden_compra_id && p.ordenCompraDeLaBoleta && (
                    <AnularPagoCompra
                      pagoId={p.pago_orden_compra_id}
                      compraId={p.ordenCompraDeLaBoleta}
                      // Se anula el pago entero, no solo lo que tomó esta factura: el rótulo dice cuánto.
                      etiqueta={`el pago a cuenta del ${fecha(p.fecha)} por ${moneda(p.montoDeLaBoletaEntero ?? p.monto, codigoMoneda(p.monedaDeLaBoleta ?? m))}`}
                      queQueda={
                        p.montoDeLaBoletaEntero !== null && Math.abs(p.montoDeLaBoletaEntero - Number(p.monto)) > 0.005
                          ? `Se anula el pago entero, no solo lo que tomaba esta factura (${moneda(p.monto, m)}). Cada factura que lo tomaba lo vuelve a tomar de lo que quede pagado a cuenta al proveedor, y lo que no alcance lo debe aquí.`
                          : 'La factura lo vuelve a tomar de lo que quede pagado a cuenta al proveedor, y lo que no alcance lo debe aquí.'
                      }
                      aCuenta
                      puedeDevolver={false}
                      alCambio={null}
                      tomadoAMano={null}
                    />
                  )}
                  {deLaBoleta && !p.anulado_en && p.ordenCompraDeLaBoleta && !p.referencia?.startsWith('Pago a cuenta de la ') && (
                    <a href={`#compra-${p.ordenCompraDeLaBoleta}`} className="inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">
                      {p.referencia?.startsWith('Descontado de lo pagado de más')
                        ? `Lo pagado de más de la ${nombresOc.get(p.ordenCompraDeLaBoleta) ?? 'OC con boleta'}`
                        : 'Lo pagó su OC con boleta'}
                    </a>
                  )}
                  {pasa && aMano && !p.anulado_en && p.ordenCompraDeLaBoleta && ultimaAMano.get(p.ordenCompraDeLaBoleta) === p.id && c.id && (
                    <SoltarToma
                      ordenCompraId={p.ordenCompraDeLaBoleta}
                      facturaId={c.id}
                      factura={c.numero_documento ?? 'esta'}
                      oc={nombresOc.get(p.ordenCompraDeLaBoleta) ?? 'OC'}
                      monto={moneda(aManoDe(p.ordenCompraDeLaBoleta), m)}
                    />
                  )}
                  {paga && !p.anulado_en && !deLaBoleta && <AnularPagoFactura pagoId={p.id} etiqueta={`el pago del ${fecha(p.fecha)} por ${moneda(p.monto, m)}`} />}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </article>
  )
}

/**
 * Una OC con boleta: el PDF de la OC, la boleta que adjuntó Logística (o que
 * todavía falta), las cuentas del proveedor, lo pagado con cada voucher y lo
 * que cada factura tomó de él, lo que el proveedor devolvió con su constancia,
 * y los botones de pagar, registrar la devolución y pasar lo pagado a una factura.
 */
function CompraConBoletaFila({
  compra: b,
  paga,
  pasa,
  verOc,
  verCuentas,
  hoy,
  cuentasCaja,
  cajas,
  cajasDevolucion,
  descontables,
  cambios,
  mias = [],
  noLlego,
}: {
  compra: CompraConBoleta
  paga: boolean
  pasa: boolean
  verOc: boolean
  verCuentas: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
  cajasDevolucion: Map<string, CajaDelPago> | undefined
  /** Las otras facturas del proveedor con saldo; solo se leen con algo pagado de más. */
  descontables: FacturaParaDescontar[] | undefined
  /** El cambio de venta de cada día, para proponerlo al pasar lo pagado a la factura en otra moneda. */
  cambios: Map<string, number | null>
  /** Las áreas de quien mira: lo suyo dice «Te toca» (plan 11.2). */
  mias?: QuienLoTiene[]
  /** Lo que Logística dijo que ya no llega de ella. */
  noLlego?: NoLlego[]
}) {
  if (!b.id) return null
  const m = codigoMoneda(b.moneda)
  const saldo = saldoDeLaBoleta(b)
  // `pagado` ya es lo neto: los pagos vigentes menos lo que el proveedor devolvió.
  const neto = Number(b.pagado ?? 0)
  const devuelto = Number(b.devuelto ?? 0)
  const nombre = nombreDeOc(b)
  const documentos: DocumentoParaPagar[] = [
    ...(verOc ? [{ clave: 'oc', etiqueta: `PDF de la ${nombre}`, url: pdfDeLaOc(b.id) }] : []),
    ...b.comprobantes.map((d) => ({ clave: d.id, etiqueta: etiquetaDelComprobante(d), url: d.url })),
  ]
  const sinBoleta = !b.comprobantes.some((d) => d.tipo === 'COMPROBANTE')
  // El proveedor entregó su comprobante, o Contabilidad ya registró su factura: se paga por ella, no aquí.
  const enCamino = Boolean(b.comprobante_en_camino)
  const conFactura = Boolean(b.factura)
  const vigentes = b.pagos.filter((p) => !p.anulado_en)
  const devolucionesVigentes = b.devoluciones.filter((d) => !d.anulado_en).length
  const aviso = avisoDelPago(b, vigentes.length, paga, m)
  const cobra = saldo > 0 && !enCamino && !conFactura
  // Lo que no llegó, al precio de la OC. Con su factura, lo que se paga lo dice ella.
  const valeLoQueNoLlego = !enCamino && !conFactura ? b.valeLoQueNoLlego : 0
  const deMas = Number(b.de_mas ?? 0)
  const falta = Number(b.factura_saldo ?? 0)
  const aOtras = Number(b.a_otras ?? 0)
  const otraSaldo = Number(b.otra_saldo ?? 0)
  // Sus facturas la cubren en parte y les falta la otra: lo que tomaron no llega al total.
  const esperaOtra = conFactura && !b.entera && porFacturarDe(b) >= 1
  const boleta = boletaParaLaCuenta(b)
  // Lo que el proveedor puede devolver: lo neto, menos lo que una factura tomó a mano.
  const puedeDevolver = paga && topeDeLaDevolucion(boleta) > 0
  // La factura que tomó a mano lo pagado: se deshace ahí antes de registrar una devolución.
  const tomaAMano = b.pagos.filter((p) => !p.anulado_en).flatMap((p) => p.tomas.filter((t) => t.aMano))[0]
  const tomadoAMano = tomaAMano ? { facturaId: tomaAMano.facturaId, factura: tomaAMano.factura } : null
  const diaDelCambio = diaDelUltimoPago(b)
  const otraFactura =
    pasa && b.otra_moneda && b.otra_factura_id && b.otra_factura
      ? { id: b.otra_factura_id, numero: b.otra_factura, moneda: laOtra(m), saldo: otraSaldo }
      : null
  // Solo uno de sus pagos la canceló, el que dice la base; con su comprobante o su factura, la cancela la factura.
  const cancela = b.cancelada && !enCamino && !conFactura ? b.pago_que_cancela : null
  const condicion = b.condicion_pago === 'CREDITO' ? `crédito a ${b.dias_credito ?? 0} días` : 'contado'
  const devuelta = devueltaEntera(b)
  const insignia: { tono: 'exito' | 'aviso' | 'peligro' | 'neutro'; texto: string } | null = anexoPorRevisar(b)
    ? { tono: 'aviso', texto: 'Anexo por revisar' }
    : deMas > 0
      ? { tono: 'peligro', texto: 'Pagada de más' }
      : b.otra_moneda
        ? { tono: 'aviso', texto: 'Factura en otra moneda' }
        : conFactura
          ? falta > 0 || otraSaldo > 0
            ? { tono: 'aviso', texto: 'Se paga por su factura' }
            : esperaOtra
              ? { tono: 'aviso', texto: 'Espera otra factura' }
              : { tono: 'exito', texto: 'Pagada por su factura' }
          : enCamino
            ? { tono: 'aviso', texto: b.comprobante_en_camino_origen === 'LOGISTICA' ? 'Llegó factura' : 'En Contabilidad' }
            : b.cancelada
              ? { tono: 'exito', texto: 'Pagada' }
              : devuelta
                ? { tono: 'neutro', texto: 'Devuelta' }
                : neto > 0
                ? { tono: 'aviso', texto: 'Pagada en parte' }
                : null
  const enLaFactura = anexoPorRevisar(b) ? (
    'No se paga hasta revisar el anexo'
  ) : !conFactura ? (
    'Se paga por su comprobante'
  ) : b.otra_moneda ? (
    <>
      Quedan <span className="whitespace-nowrap">{moneda(Number(b.sin_tomar ?? 0), m)}</span> por pasar a su factura
    </>
  ) : falta > 0 ? (
    <>
      A su factura le faltan <span className="whitespace-nowrap">{moneda(falta, m)}</span>
    </>
  ) : otraSaldo > 0 ? (
    <>
      A su factura le faltan <span className="whitespace-nowrap">{moneda(otraSaldo, laOtra(m))}</span>
    </>
  ) : esperaOtra ? (
    'Espera la factura que falta'
  ) : (
    'Pagada por su factura'
  )
  return (
    <article
      id={`compra-${b.id}`}
      data-fila-de={b.id ?? undefined}
      data-devuelta={devuelta || undefined}
      className="scroll-mt-20 rounded-[var(--radius-base)] border border-borde p-3 target:border-acento"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 sm:flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-texto">
              {b.proveedor} · <span className={`tabular ${b.numero ? 'whitespace-nowrap' : ''}`}>{nombre}</span>
            </span>
            {insignia && <Insignia tono={insignia.tono}>{insignia.texto}</Insignia>}
            {b.sin_precio && <Insignia tono="aviso">Líneas sin precio</Insignia>}
          </p>
          <p className="text-xs text-texto-suave">
            {enCamino || conFactura ? 'Iba con boleta' : 'Boleta'} · {condicion}
            {b.codigo_interno && ` · ${b.codigo_interno}`}
            {!enCamino &&
              !conFactura &&
              (b.cancelada ? (
                ` · Pagada el ${fecha(b.ultimo_pago)}`
              ) : devuelta ? (
                ` · Devuelta el ${fecha(b.devoluciones.filter((d) => !d.anulado_en).at(-1)?.fecha)}`
              ) : (
                <>
                  {' '}
                  · <Vencimiento dia={b.vence} saldo={saldo} />
                </>
              ))}
          </p>
          {/* Que falta la boleta lo dice «Falta…» de abajo, con quién la tiene (plan 11.2). */}
          {aviso && <p className={`text-xs ${deMas > 0 ? 'text-peligro' : 'text-aviso'}`}>{aviso}</p>}
          {aOtras > 0 && b.a_otras_facturas && (
            <p className="text-xs text-texto-suave">
              <span className="whitespace-nowrap">{moneda(aOtras, m)}</span> de lo pagado de más se descontaron de la factura {b.a_otras_facturas}, en
              «Facturas por pagar».
            </p>
          )}
          {b.estuvo_en_factura && (
            <p className="text-xs text-aviso">
              Estuvo en la factura {b.estuvo_en_factura}, que ya tiene un pago, hasta que una corrección la sacó: mira ese pago antes de pagarla aquí.
            </p>
          )}
          {b.sin_precio && <p className="text-xs text-aviso">{b.anexa} tiene que completar los precios antes del pago.</p>}
          <LoQueNoSePaga
            noLlego={noLlego}
            vale={valeLoQueNoLlego}
            devuelto={b.valeLoDevuelto}
            sePaga={b.sePaga}
            neto={neto}
            deMas={deMas}
            cancelada={Boolean(b.cancelada)}
            registra={puedeDevolver}
            moneda={m}
          />
        </div>
        {/* La que espera su comprobante o ya tiene su factura no debe aquí: se paga por ella, con su IGV, en las facturas. */}
        <div className="sm:text-right">
          {enCamino || conFactura ? (
            <>
              <p className="tabular text-sm font-semibold text-texto">
                Total <span className="whitespace-nowrap">{moneda(b.total ?? 0, m)}</span>
              </p>
              <p className="tabular text-xs text-texto-suave">
                {enLaFactura}
                {neto + devuelto > 0 && (
                  <>
                    {' · pagado por la boleta '}
                    <span className="whitespace-nowrap">{moneda(redondear(neto + devuelto), m)}</span>
                  </>
                )}
                {devuelto > 0 && (
                  <>
                    {' · devuelto '}
                    <span className="whitespace-nowrap">{moneda(devuelto, m)}</span>
                  </>
                )}
              </p>
              {deMas > 0 && (
                <p className="tabular text-xs font-medium text-peligro">
                  Pagado de más <span className="whitespace-nowrap">{moneda(deMas, m)}</span>
                </p>
              )}
            </>
          ) : devuelta ? (
            // No se le debe: sin «Saldo», que la hacía parecer una deuda.
            <>
              <p className="tabular text-sm font-semibold text-texto">
                Total <span className="whitespace-nowrap">{moneda(b.total ?? 0, m)}</span>
              </p>
              <p className="tabular text-xs text-texto-suave">
                Pagado <span className="whitespace-nowrap">{moneda(redondear(neto + devuelto), m)}</span>
                {' · devuelto '}
                <span className="whitespace-nowrap">{moneda(devuelto, m)}</span>
              </p>
            </>
          ) : (
            <>
              <p className="tabular text-sm font-semibold text-texto">
                {saldo > 0 ? 'Saldo ' : valeLoQueNoLlego > 0 && b.sePaga > 0 ? (b.valeLoDevuelto > 0 ? 'Se paga ' : 'Lo que llegó ') : ''}
                <span className="whitespace-nowrap">{moneda(saldo > 0 ? saldo : b.sePaga > 0 ? b.sePaga : (b.total ?? 0), m)}</span>
              </p>
              <p className="tabular text-xs text-texto-suave">
                Total <span className="whitespace-nowrap">{moneda(b.total ?? 0, m)}</span>
                {/* Con algo que no llegó, lo pagado se dice también cuando ya no se debe: no es el total de la OC. */}
                {neto > 0 && (saldo > 0 || valeLoQueNoLlego > 0) && (
                  <>
                    {' · pagado '}
                    <span className="whitespace-nowrap">{moneda(neto, m)}</span>
                    {saldo > 0 && parteDe(neto, b.sePaga) !== null && ` · ${porcentaje(parteDe(neto, b.sePaga))}`}
                  </>
                )}
                {devuelto > 0 && (
                  <>
                    {' · devuelto '}
                    <span className="whitespace-nowrap">{moneda(devuelto, m)}</span>
                  </>
                )}
              </p>
              {deMas > 0 && (
                <p className="tabular text-xs font-medium text-peligro">
                  Pagado de más <span className="whitespace-nowrap">{moneda(deMas, m)}</span>
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-2">
        {/* Qué le falta y de quién (plan 11.2). */}
        <LoQueFaltaDeLaFila
          mias={mias}
          falta={faltaDeLaBoleta({
            saldo,
            cancelada: Boolean(b.cancelada),
            comprobanteEnCamino: enCamino,
            conFactura,
            anexoPorRevisar: anexoPorRevisar(b),
            sinPrecio: Boolean(b.sin_precio),
            sinBoleta,
            devuelta,
            deMas,
            otraMoneda: Boolean(b.otra_moneda),
            anexa: b.anexa,
          })}
        />
        <ParaPagar
          documentos={documentos}
          cuentas={cobra ? b.cuentasProveedor : []}
          monedaDocumento={m}
          sinCuentas={cobra ? sinCuentas(verCuentas, true) : null}
        />
        {(paga && cobra && !b.sin_precio) || puedeDevolver || otraFactura || (pasa && conFactura && deMas > 0) ? (
          <div className="flex flex-wrap items-center gap-2">
            {paga && cobra && !b.sin_precio && (
              <PagarCompra
                ordenCompraId={b.id}
                numero={nombre}
                proveedor={b.proveedor ?? ''}
                hoy={hoy}
                saldo={saldo}
                noLlego={valeLoQueNoLlego}
                devuelto={b.valeLoDevuelto}
                codigoMoneda={m}
                cuentas={cuentasCaja}
                paraPagar={<ParaPagar documentos={documentos} cuentas={b.cuentasProveedor} monedaDocumento={m} sinCuentas={sinCuentas(verCuentas, true)} />}
                principal={!devuelta}
              />
            )}
            {otraFactura && (
              <TomarAlCambio
                ordenCompraId={b.id}
                numero={nombre}
                proveedor={b.proveedor ?? ''}
                factura={otraFactura}
                sinTomar={Number(b.sin_tomar ?? 0)}
                monedaOc={m}
                cambio={diaDelCambio ? (cambios.get(diaDelCambio) ?? null) : null}
                diaDelCambio={diaDelCambio}
              />
            )}
            {puedeDevolver && (
              <RegistrarDevolucion
                ordenCompraId={b.id}
                numero={nombre}
                proveedor={b.proveedor ?? ''}
                hoy={hoy}
                desde={vigentes[0]?.fecha_pago ?? null}
                boleta={boleta}
                codigoMoneda={m}
                cuentas={cuentasCaja}
                principal={deMas > 0}
              />
            )}
            {/* Sin factura, lo pagado de más es lo que no llegó: solo se devuelve. */}
            {pasa && conFactura && deMas > 0 && (
              <DescontarDeOtraFactura ordenCompraId={b.id} numero={nombre} proveedor={b.proveedor ?? ''} deMas={deMas} monedaOc={m} facturas={descontables ?? []} />
            )}
          </div>
        ) : null}
      </div>
      {(b.pagos.length > 0 || b.devoluciones.length > 0) && (
        <ol className="mt-2 space-y-1.5 border-t border-borde pt-2">
          {b.pagos.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-texto-suave">
                <span className={p.anulado_en ? 'line-through' : undefined}>
                  Pago del {fecha(p.fecha_pago)} · <span className="tabular text-texto">{moneda(p.monto, m)}</span>
                  {p.operacion && ` · op. ${p.operacion}`}
                  {p.comprobante_proveedor && ` · boleta ${p.comprobante_proveedor}`}
                  {/* Lo anotó Contabilidad al llegar la factura: se pagó fuera del sistema (migración 20261022175000). */}
                  {p.pagado_fuera && ` · pagado fuera del sistema, según Contabilidad: «${p.pagado_fuera}»`}
                  {/* El que la canceló, y solo ese: con dos que «cancelan», uno llegó primero. */}
                  {p.id === cancela && ' · cancela la OC'}
                </span>
                {/* Fuera del tachado: que su egreso también se anuló es lo que se tiene que leer. */}
                <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={m} />
                {/* Qué factura tomó este pago, y cuánto: sola, al cambio o descontado en otra. */}
                {!p.anulado_en && p.tomas.length > 0 && <span className="block">{p.tomas.map((t) => textoDeLaToma(t, m)).join(' · ')}</span>}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {p.anulado_en && <span className="text-peligro">Anulado: {p.motivo_anulacion}</span>}
                {p.url && (
                  <a href={p.url} target="_blank" rel="noreferrer" data-visor-nombre={`Voucher del pago del ${fecha(p.fecha_pago)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                    <FileText aria-hidden className="size-3.5" />
                    Voucher
                  </a>
                )}
                {/* Con una devolución vigente, la base no deja anular el pago: lo que salió y volvió se anula en ese orden. */}
                {paga && !p.anulado_en && devolucionesVigentes > 0 && <span>Para anularlo, anula antes la devolución.</span>}
                {paga && !p.anulado_en && devolucionesVigentes === 0 && (
                  <AnularPagoCompra
                    pagoId={p.id}
                    compraId={b.id!}
                    etiqueta={`el pago del ${fecha(p.fecha_pago)} por ${moneda(p.monto, m)}`}
                    queQueda={queQuedaAlAnular(b, p.id, m)}
                    puedeDevolver={puedeDevolver}
                    alCambio={otraFactura ? { factura: otraFactura.numero, moneda: nombreMoneda(otraFactura.moneda) } : null}
                    tomadoAMano={tomadoAMano}
                  />
                )}
              </span>
            </li>
          ))}
          {b.devoluciones.map((d) => (
            <li key={d.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between" data-devolucion={d.id}>
              <span className="text-texto-suave">
                <span className={d.anulado_en ? 'line-through' : undefined}>
                  Devolución del {fecha(d.fecha)} · <span className="tabular text-texto">{moneda(d.monto, m)}</span>
                  {d.operacion && ` · op. ${d.operacion}`}
                  {/* Lo que Tesorería dijo al registrarla: con lo que quedaba, la OC quedó pagada. */}
                  {d.deja_pagada && ' · con lo que quedaba, la OC quedó pagada'}
                </span>
                {/* Fuera del tachado, como en el pago: que su ingreso también se anuló es lo que se lee. */}
                <CajaDeLaLinea cajas={cajasDevolucion} id={d.id} tipo="devolucion" monedaDocumento={m} />
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {d.anulado_en && <span className="text-peligro">Anulada: {d.motivo_anulacion}</span>}
                {d.url && (
                  <a href={d.url} target="_blank" rel="noreferrer" data-visor-nombre={`Constancia de la devolución del ${fecha(d.fecha)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                    <FileText aria-hidden className="size-3.5" />
                    Constancia
                  </a>
                )}
                {paga && !d.anulado_en && (
                  <AnularDevolucion
                    devolucionId={d.id}
                    etiqueta={`la devolución del ${fecha(d.fecha)} por ${moneda(d.monto, m)}`}
                    queQueda={queQuedaTrasLaDevolucion({ ...boleta, sinCompletar: sinCompletarAlAnular(b, d.id) }, Number(d.monto), m)}
                    noSeAnula={noSeAnulaLaDevolucion(b, Number(d.monto), m)}
                  />
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}

/**
 * Las notas de crédito del proveedor con algo a favor (decisiones de DKS del
 * 22/10, migración 20261022190000): lo que no cupo en su factura porque ya
 * estaba pagada o debía menos. Tesorería lo descuenta de otra factura del mismo
 * proveedor o registra que lo devolvió; cada uso se deshace aquí con su motivo.
 * Las que ya no tienen nada a favor siguen mientras tengan algo que deshacer.
 */
function NotasAFavor({
  notas,
  pasa,
  paga,
  hoy,
  cuentas,
  cajas,
}: {
  notas: NotaAFavor[]
  pasa: boolean
  paga: boolean
  hoy: string
  cuentas: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
}) {
  return (
    <Tarjeta id="notas-credito" className="mt-5 scroll-mt-20">
      <TarjetaCabecera
        titulo="Notas de crédito a favor"
        ayuda="Contabilidad registra la nota de crédito del proveedor contra su factura, y la factura baja sola. Si ya estaba pagada o debía menos, lo que sobra queda aquí: descuéntalo de otra factura del mismo proveedor o registra que te lo devolvió."
      />
      <TarjetaCuerpo className="space-y-3">
        {notas.map((n) => {
          const m = codigoMoneda(n.moneda)
          const nota = { id: n.id, numero: n.numero, proveedor: n.proveedor, moneda: m, fecha: n.fecha, aFavor: n.aFavor }
          return (
            <article
              key={n.id}
              id={`nota-credito-${n.id}`}
              data-fila-de={n.id}
              data-nota-a-favor={n.numero}
              aria-labelledby={`titulo-nota-${n.id}`}
              className="scroll-mt-20 rounded-[var(--radius-base)] border border-borde p-3 target:border-acento"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p id={`titulo-nota-${n.id}`} className="text-sm font-semibold text-texto">
                    {n.url ? (
                      <a href={n.url} target="_blank" rel="noreferrer" className="tabular inline-flex min-h-11 items-center text-acento hover:underline sm:min-h-0">
                        Nota {n.numero}
                      </a>
                    ) : (
                      <span className="tabular">Nota {n.numero}</span>
                    )}{' '}
                    · {n.proveedor}
                  </p>
                  <p className="text-xs text-texto-suave">
                    Contra la factura <span className="tabular">{n.factura}</span>, del <span className="tabular">{fecha(n.fecha)}</span>, por{' '}
                    <span className="tabular">{moneda(n.monto, m)}</span>
                  </p>
                </div>
                <p className="text-right">
                  {n.aFavor > 0 ? (
                    <span className="tabular text-sm font-semibold text-texto">A favor {moneda(n.aFavor, m)}</span>
                  ) : (
                    <Insignia tono="exito">Usada entera</Insignia>
                  )}
                </p>
              </div>
              {n.usado.length > 0 && (
                <ul className="mt-2 space-y-1.5 border-t border-borde pt-2 text-xs" aria-label={`En qué se usó la nota ${n.numero}`}>
                  {n.usado.map((u) => {
                    const que =
                      u.que === 'DESCUENTO'
                        ? `descuento de la factura ${u.factura}`
                        : `devolución del proveedor${u.operacion ? `, op. ${u.operacion}` : ''}`
                    const conArticulo = `${u.que === 'DESCUENTO' ? 'el' : 'la'} ${que}`
                    return (
                      <li key={u.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-texto-suave">
                          {fecha(u.fecha)} · <span className="tabular text-texto">{moneda(u.monto, m)}</span> · {que}
                          {u.que !== 'DESCUENTO' && <CajaDeLaLinea cajas={cajas} id={u.id} tipo="devolucion" monedaDocumento={m} />}
                        </span>
                        {pasa && (u.que === 'DESCUENTO' || paga) && <DeshacerUsoDeLaNota uso={u} etiqueta={conArticulo} />}
                      </li>
                    )
                  })}
                </ul>
              )}
              {pasa && n.aFavor > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <DescontarNota nota={nota} facturas={n.facturas} />
                  {paga && <DevolvioLaNota nota={nota} hoy={hoy} cuentas={cuentas} />}
                  {n.facturas.length === 0 && (
                    <p className="basis-full text-xs text-texto-suave">Este proveedor no tiene otra factura por pagar en {nombreMoneda(m)}: si te lo devolvió, regístralo.</p>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * Una OC con factura que Contabilidad todavía no registra (regla 24, entrega 3
 * del plan de áreas conectadas pero independientes): Tesorería la paga a cuenta
 * con su voucher. El primer pago pide por qué no se espera a Contabilidad; al
 * registrarse la factura, lo pagado ya figura descontado y la OC sale de aquí.
 */
function CompraACuentaFila({
  compra: c,
  paga,
  anula,
  verOc,
  verCuentas,
  hoy,
  cuentasCaja,
  cajas,
  vence,
  noLlego,
}: {
  compra: CompraConFacturaACuenta
  /** Quien lleva la caja y la regla avisa: paga a cuenta. */
  paga: boolean
  /** Quien lleva la caja: anula el pago a cuenta mal registrado. */
  anula: boolean
  verOc: boolean
  verCuentas: boolean
  hoy: string
  cuentasCaja: CuentaParaPagar[]
  cajas: Map<string, CajaDelPago> | undefined
  /** La de crédito: cuándo vence, como en «Compras a crédito sin comprobante». */
  vence: string | null
  /** Lo que Logística dijo que ya no llega de ella. */
  noLlego?: NoLlego[]
}) {
  if (!c.id) return null
  const m = codigoMoneda(c.moneda)
  const nombre = nombreDeOc(c)
  const total = Number(c.total ?? 0)
  const pagado = Number(c.pagado ?? 0)
  const facturado = Number(c.facturado ?? 0)
  // Lo que sus facturas parciales cubren se paga por ellas: a cuenta queda lo que falta facturar.
  const saldo = redondear(Math.max(c.por_pagar ?? total - pagado, 0))
  const valeLoQueNoLlego = noLlego ? montosCompra(noLlego.map((n) => n.vale), true).total : 0
  const sePaga = Math.max(redondear(total - valeLoQueNoLlego), 0)
  const varias = (c.facturas_parciales ?? '').includes(',')
  // Lo que sus facturas parciales todavía esperan de esta OC: lo toma primero el próximo pago a cuenta.
  const debe = Number(c.parciales_deben ?? 0)
  const condicion = c.condicion_pago === 'CREDITO' ? `crédito a ${c.dias_credito ?? 0} días` : 'contado'
  const documentos: DocumentoParaPagar[] = verOc ? [{ clave: 'oc', etiqueta: `PDF de la ${nombre}`, url: pdfDeLaOc(c.id) }] : []
  const cobra = paga && saldo > 0 && !c.cancelada && !c.sin_precio && !c.factura_otra_moneda && !c.factura_comun
  // Con una factura en otra moneda o de varias OC no se paga a cuenta: la cabecera dice el total. Si lo que falta
  // es el total, el total una sola vez.
  // Lo que tomaron otras facturas del mismo RUC (regla 24): el riesgo que el plan dejó dicho. Solo para decirlo:
  // quien no lee las tomas (Costos) no lo ve.
  const deOtras = redondear(c.pagos.flatMap((p) => (p.anulado_en ? [] : (p.tomas ?? []))).filter((t) => !t.de_su_oc).reduce((x, t) => x + t.monto, 0))
  // Lo que falta pagar sale de la base sin el tope del pago a cuenta (`saldo`): lo que otra factura se descontó de lo
  // pagado a cuenta de esta OC no la deja debiendo menos, porque su factura llega sin ese descuento (la cifra salía en
  // dos filas), y es la misma cifra para todos los que leen la lista.
  const falta = c.falta === null ? saldo : redondear(Math.max(c.falta, saldo))
  // Lo que se paga por su factura y no a cuenta: lo que la fila dice por encima del tope.
  const porSuFactura = c.factura_otra_moneda || c.factura_comun ? 0 : redondear(Math.max(falta - saldo, 0))
  const conFalta = falta > 0 && Math.abs(falta - total) > 0.005 && !c.factura_otra_moneda && !c.factura_comun
  return (
    <article id={`a-cuenta-${c.id}`} data-fila-de={c.id} className="scroll-mt-20 rounded-[var(--radius-base)] border border-borde p-3 target:border-acento" data-compra-a-cuenta={nombre}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 sm:flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-texto">
              {c.proveedor} · <span className={`tabular ${c.numero ? 'whitespace-nowrap' : ''}`}>{nombre}</span>
            </span>
            {/* Cancelada a cuenta, pero otra factura se llevó parte: no está pagada, falta por su factura (D2 de la segunda vuelta). */}
            {c.cancelada && porSuFactura > 0 ? (
              <Insignia tono="aviso">Falta por su factura</Insignia>
            ) : c.cancelada ? (
              <Insignia tono="exito">Pagada a cuenta</Insignia>
            ) : pagado > 0 && falta < total - 0.005 ? (
              <Insignia tono="aviso">Pagada en parte</Insignia>
            ) : null}
            {c.sin_precio && <Insignia tono="aviso">Líneas sin precio</Insignia>}
          </p>
          <p className="text-xs text-texto-suave">
            Factura · {condicion}
            {c.codigo_interno && ` · ${c.codigo_interno}`}
            {c.aprobado_en && ` · aprobada el ${fecha(c.aprobado_en)}`}
            {vence && falta > 0 && (
              <>
                {' · '}
                <Vencimiento dia={vence} saldo={falta} />
              </>
            )}
          </p>
          {porSuFactura > 0 && (
            <p className={`text-xs ${c.cancelada ? 'text-aviso' : 'text-texto-suave'}`} data-descontado-en-otra>
              {Math.abs(porSuFactura - falta) > 0.005 && (
                <>
                  De los <span className="tabular whitespace-nowrap">{moneda(falta, m)}</span> que faltan,{' '}
                </>
              )}
              <span className="tabular whitespace-nowrap">{moneda(porSuFactura, m)}</span> se pagan por la factura de esta OC, cuando
              Contabilidad la registre, y no a cuenta: lo pagado a cuenta de esta OC se lo descontaron otras facturas del proveedor.
            </p>
          )}
          {c.factura_anexada && (
            <p className="text-xs text-texto-suave">
              Logística anexó la factura {c.factura_anexada}
              {pagado > 0
                ? ': cuando Contabilidad la registre, toma lo que quede pagado a cuenta al proveedor, y lo que falte se paga por ella en «Facturas por pagar».'
                : '; falta que Contabilidad la registre para esta OC.'}
            </p>
          )}
          {/* La factura de varias OC sola ya la dice la línea ámbar de abajo. */}
          {c.facturas_parciales && !(c.factura_comun && !varias) && (
            <p className="text-xs text-texto-suave" data-factura-parcial>
              Contabilidad registró {varias ? 'las facturas parciales' : 'la factura parcial'} {c.facturas_parciales}
              {/* De la factura de varias OC, la base cuenta a cada una una parte en proporción: no se dice como si fuera lo facturado. */}
              {facturado > 0 && !c.factura_comun && (
                <>
                  {' '}
                  por <span className="tabular whitespace-nowrap">{moneda(facturado, m)}</span>
                </>
              )}
              {Number(c.tomado ?? 0) > 0 && (
                <>
                  : {varias ? 'tomaron' : 'tomó'} <span className="tabular whitespace-nowrap">{moneda(Number(c.tomado), m)}</span> de lo
                  pagado a cuenta
                </>
              )}
              .{' '}
              {c.factura_otra_moneda || c.factura_comun ? null : debe > 0 ? (
                <>
                  {varias ? 'Esperan' : 'Espera'} de esta OC <span className="tabular whitespace-nowrap">{moneda(debe, m)}</span>: lo toma
                  el próximo pago a cuenta, o se paga en{' '}
                  <a href="#facturas-por-pagar" className="font-medium text-acento underline-offset-2 hover:underline">
                    «Facturas por pagar»
                  </a>
                  . Lo demás queda a cuenta del proveedor: lo descuenta la primera factura suya con saldo, de esta OC o de otra.
                </>
              ) : c.cancelada ? (
                `${varias ? 'Ya están cubiertas' : 'Ya está cubierta'}.`
              ) : (
                `${varias ? 'Ya están cubiertas' : 'Ya está cubierta'}: lo que se pague ahora queda a cuenta del proveedor, y lo descuenta la primera factura suya con saldo, de esta OC o de otra.`
              )}
            </p>
          )}
          {c.factura_comun && !c.factura_otra_moneda && (
            <p className="text-xs text-aviso" data-factura-comun>
              Contabilidad registró la factura {c.factura_comun} como parcial de esta OC: un pago a cuenta no se puede repartir entre
              las OC.{' '}
              {c.factura_comun_id ? (
                <>
                  Lo facturado se paga por ella en{' '}
                  <a href={`#factura-${c.factura_comun_id}`} className="font-medium underline underline-offset-2">
                    «Facturas por pagar»
                  </a>
                  ;
                </>
              ) : (
                'Lo facturado ya está pagado por ella;'
              )}{' '}
              lo que falte, por la factura del resto, que Contabilidad todavía no registra.
            </p>
          )}
          {c.factura_otra_moneda && (
            <p className="text-xs text-aviso" data-factura-otra-moneda>
              Contabilidad registró la factura {c.factura_otra_moneda}, y la OC va en {nombreMoneda(m)}: un pago a cuenta no se descontaría de
              ella. Lo que falta se paga por sus facturas en «Facturas por pagar».
            </p>
          )}
          {c.sin_precio && <p className="text-xs text-aviso">Logística tiene que completar los precios antes del pago.</p>}
          <LoQueNoSePaga
            noLlego={noLlego}
            // Con facturas parciales lo que falta lo dicen ellas: solo se cuenta qué no llegó.
            vale={c.facturas_parciales || c.factura_otra_moneda ? 0 : valeLoQueNoLlego}
            sePaga={sePaga}
            neto={pagado}
            deMas={pagado - sePaga >= 1 ? redondear(pagado - sePaga) : 0}
            cancelada={Boolean(c.cancelada)}
            // De la factura de varias OC o en otra moneda no se sabe cuánto toca a esta.
            aCuenta={{
              sobra: c.factura_otra_moneda || c.factura_comun ? 0 : (noLlego?.[0]?.oc.sobraACuenta ?? 0),
              deOtras: noLlego?.[0]?.oc.tomadoPorOtras ?? 0,
              porSuFactura: noLlego?.[0]?.oc.pagadoPorSuFactura ?? 0,
            }}
            moneda={m}
          />
          {c.siguio_motivo && (
            <p className="text-xs text-texto-suave" data-siguio>
              {c.siguio_puesto ?? 'Tesorería'} pagó sin esperar a Contabilidad
              {c.siguio_en && <span className="whitespace-nowrap"> el {fecha(c.siguio_en)}</span>}: «{c.siguio_motivo}». Contabilidad
              tiene el aviso para registrar la factura.
            </p>
          )}
        </div>
        <div className="sm:text-right">
          {/* Lo que falta a cuenta, con lo pagado y lo facturado debajo; pagada, el total una sola vez. */}
          <p className="tabular text-sm font-semibold text-texto">
            {conFalta ? 'Falta pagar ' : 'Total '}
            <span className="whitespace-nowrap">{moneda(conFalta ? falta : total, m)}</span>
          </p>
          {(pagado > 0 || (facturado > 0 && !c.factura_comun)) && (
            <p className="tabular text-xs text-texto-suave">
              {conFalta && (
                <>
                  Total <span className="whitespace-nowrap">{moneda(total, m)}</span>
                </>
              )}
              {facturado > 0 && !c.factura_comun && (
                <>
                  {conFalta ? ' · facturado ' : 'Facturado '}
                  <span className="whitespace-nowrap">{moneda(facturado, m)}</span>
                </>
              )}
              {pagado > 0 && (
                <>
                  {conFalta || (facturado > 0 && !c.factura_comun) ? ' · pagado a cuenta ' : 'Pagado a cuenta '}
                  <span className="whitespace-nowrap">{moneda(pagado, m)}</span>
                </>
              )}
              {deOtras > 0 && (
                <>
                  {' · '}
                  <span data-descontado-en-otra-cifra>
                    descontado en otras facturas <span className="whitespace-nowrap">{moneda(deOtras, m)}</span>
                  </span>
                </>
              )}
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 space-y-2">
        <ParaPagar documentos={documentos} cuentas={cobra ? c.cuentasProveedor : []} monedaDocumento={m} sinCuentas={cobra ? sinCuentas(verCuentas, true) : null} />
        {cobra && (
          <div className="flex flex-wrap items-center gap-2">
            <PagarCompra
              ordenCompraId={c.id}
              numero={nombre}
              proveedor={c.proveedor ?? ''}
              hoy={hoy}
              saldo={saldo}
              codigoMoneda={m}
              cuentas={cuentasCaja}
              paraPagar={<ParaPagar documentos={documentos} cuentas={c.cuentasProveedor} monedaDocumento={m} sinCuentas={sinCuentas(verCuentas, true)} />}
              principal={false}
              aCuenta={{ motivo: !c.siguio_motivo, parciales: c.facturas_parciales, debe: Number(c.parciales_deben ?? 0), tomarian: c.tomarian, otras: porSuFactura }}
            />
          </div>
        )}
      </div>
      {c.pagos.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-t border-borde pt-2">
          {c.pagos.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-texto-suave">
                <span className={p.anulado_en ? 'line-through' : undefined}>
                  Pago a cuenta del {fecha(p.fecha_pago)} · <span className="tabular text-texto">{moneda(p.monto, m)}</span>
                  {p.operacion && <> · <span className="whitespace-nowrap">op. {p.operacion}</span></>}
                </span>
                <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento={m} />
                {/* Adónde fue (entrega 24B): la factura que lo tomó, con su OC, y lo que sigue a cuenta. Sin esto, la cifra
                    salía aquí como pagada y en la factura de otra OC como pago, y parecía pagada dos veces. */}
                {!p.anulado_en && p.tomas && <AdondeFueElPago monto={Number(p.monto)} tomas={p.tomas} m={m} />}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {p.anulado_en && <span className="text-peligro">Anulado: {p.motivo_anulacion}</span>}
                {p.url && (
                  <a href={p.url} target="_blank" rel="noreferrer" data-visor-nombre={`Voucher del pago del ${fecha(p.fecha_pago)}`} className="inline-flex min-h-11 items-center gap-1 text-acento hover:underline sm:min-h-0">
                    <FileText aria-hidden className="size-3.5" />
                    Voucher
                  </a>
                )}
                {anula && !p.anulado_en && (
                  <AnularPagoCompra
                    pagoId={p.id}
                    compraId={c.id!}
                    etiqueta={`el pago a cuenta del ${fecha(p.fecha_pago)} por ${moneda(p.monto, m)}`}
                    queQueda={
                      c.facturas_parciales && Number(c.tomado ?? 0) > 0
                        ? 'La OC queda sin ese pago a cuenta. Si una factura lo tomaba, lo vuelve a tomar de lo que quede pagado a cuenta, y lo que no alcance lo debe en «Facturas por pagar».'
                        : 'La OC queda sin ese pago a cuenta.'
                    }
                    aCuenta
                    puedeDevolver={false}
                    alCambio={null}
                    tomadoAMano={null}
                  />
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  )
}


/** Las facturas que tomaron un pago a cuenta, con su OC, y lo que de él sigue a cuenta del proveedor. */
function AdondeFueElPago({ monto, tomas, m }: { monto: number; tomas: TomaDelPagoACuenta[]; m: CodigoMoneda }) {
  const tomado = redondear(tomas.reduce((t, x) => t + x.monto, 0))
  const sigue = redondear(monto - tomado)
  return (
    <span className="mt-0.5 block" data-adonde-fue>
      {tomas.map((t) => (
        <span key={t.factura_id} className="block">
          Descontado de la{' '}
          <a href={`#factura-${t.factura_id}`} className="whitespace-nowrap font-medium text-acento underline-offset-2 hover:underline">
            {t.numero}
          </a>
          {t.ordenes && (t.de_su_oc ? ', su factura' : `, de la ${t.ordenes}`)}:{' '}
          <span className="tabular whitespace-nowrap text-texto">{moneda(t.monto, m)}</span>
        </span>
      ))}
      {sigue > 0.005 && (
        <span className="block">
          <span className="tabular whitespace-nowrap text-texto">{moneda(sigue, m)}</span>{' '}
          {tomas.length > 0 ? 'siguen' : 'quedan'} a cuenta: los descuenta la próxima factura del proveedor que registre Contabilidad.
        </span>
      )}
    </span>
  )
}
