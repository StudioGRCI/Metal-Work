import Link from 'next/link'
import { redirect } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cajaDeLosPagos, cuentasParaPagar, type CajaDelPago } from '@/lib/datos/caja'
import { enlacesDeTributos, ordenesDeTributo, type OrdenDeTributo } from '@/lib/datos/tributos'
import type { CuentaParaPagar } from '@/lib/dominio/caja'
import {
  EN_QUE_VA_LA_ORDEN,
  PERMISOS_TRIBUTOS,
  primeroLoQueEspera,
  rutaDeLaOrden,
  sinDeclaracion,
  tributoEnTexto,
  VISTA_DE_LA_ORDEN,
  VISTAS_TRIBUTOS,
  type OtraOrden,
  type VistaTributos,
} from '@/lib/dominio/tributos'
import { diaLima, fecha, fechaHora, hoyLima, moneda } from '@/lib/format'
import { exigirPermiso } from '@/lib/sesion'

import { EnlaceArchivo } from '../subcontratos/enlace-archivo'
import { Vencimiento } from '../tesoreria/vencimiento'
import { AnularOrden, AnularPagoDeOrden, DecidirOrden, EmitirOrden, EnviosSinBoton, EstadoDeLasOrdenes, PagarOrden, type OrdenSinBoton } from './formularios'

export const metadata = { title: 'Pago de tributos' }

const ETIQUETA: Record<VistaTributos, string> = {
  'por-aprobar': 'Esperan a Gerencia',
  'por-pagar': 'En Tesorería',
  rechazadas: 'Rechazadas',
  pagadas: 'Pagadas',
  compensadas: 'Compensadas',
  anuladas: 'Anuladas',
  todas: 'Todas',
}

const VACIO: Record<VistaTributos, { titulo: string; descripcion: string }> = {
  'por-aprobar': { titulo: 'No hay órdenes que esperen a Gerencia', descripcion: 'Cuando Contabilidad emite una, aparece aquí hasta que Gerencia la decide.' },
  'por-pagar': { titulo: 'No hay tributos por pagar', descripcion: 'Cuando Gerencia aprueba una orden, llega el aviso y aparece aquí.' },
  rechazadas: { titulo: 'No hay órdenes rechazadas', descripcion: 'Aquí queda la que Gerencia rechaza, con su motivo.' },
  pagadas: { titulo: 'Todavía no hay tributos pagados', descripcion: 'Cuando Tesorería registra un pago con su constancia, aparece aquí.' },
  compensadas: { titulo: 'Todavía no hay tributos compensados', descripcion: 'La orden que Contabilidad compensa con retenciones queda aquí, con su comprobante.' },
  anuladas: { titulo: 'No hay órdenes anuladas', descripcion: 'La orden que se anula queda aquí, con su número y su motivo.' },
  todas: { titulo: 'Todavía no hay órdenes de pago de tributos', descripcion: 'La primera la emite Contabilidad, con su declaración.' },
}

/**
 * Las órdenes de pago de tributos (migración 20261230601000): Contabilidad las
 * emite con su declaración, Gerencia las aprueba y Tesorería las paga con su
 * constancia; la que se compensó con retenciones la cierra Contabilidad al
 * emitirla (20270116100000). Los tres ven la misma lista; los botones son de quien da el paso,
 * con el mismo permiso que pide la base y sin el atajo del administrador.
 */
export default async function PaginaTributos({ searchParams }: { searchParams: Promise<{ ver?: string; orden?: string }> }) {
  const perfil = await exigirPermiso([...PERMISOS_TRIBUTOS])
  const emite = perfil.permisos.includes('tributos.emitir')
  const aprueba = perfil.permisos.includes('tributos.aprobar')
  const llevaLaCaja = perfil.permisos.includes('tesoreria.caja')
  const paga = perfil.permisos.includes('tesoreria.registrar_pagos') && llevaLaCaja
  const params = await searchParams

  const [ordenes, cuentas] = await Promise.all([ordenesDeTributo(), paga ? cuentasParaPagar() : Promise.resolve([])])
  const enVista = (v: VistaTributos) => ordenes.filter((o) => v === 'todas' || VISTA_DE_LA_ORDEN[o.enQueVa] === v)
  // La rechazada que ya se volvió a emitir no espera a nadie.
  const porReemitir = ordenes.filter(seVuelveAEmitir)
  const porOmision: VistaTributos = aprueba ? 'por-aprobar' : paga ? 'por-pagar' : emite && porReemitir.length > 0 ? 'rechazadas' : 'todas'
  // Un aviso trae la orden y no la pestaña: va a donde la orden está hoy. Con la
  // pestaña en la dirección, quien da el paso se queda en su lista.
  const pedida = ordenes.find((o) => o.id === params.orden)
  if (pedida) redirect(`/tributos?ver=${VISTA_DE_LA_ORDEN[pedida.enQueVa]}#opt-${pedida.id}`)
  const ver = VISTAS_TRIBUTOS.find((v) => v === params.ver) ?? porOmision
  const lista = primeroLoQueEspera(enVista(ver))

  const [enlaces, cajas] = await Promise.all([
    enlacesDeTributos(lista),
    // De qué cuenta salió cada pago, solo para quien lleva la caja: a los demás el RLS no se los deja ver.
    llevaLaCaja ? cajaDeLosPagos('PAGO_TRIBUTO', lista.flatMap((o) => o.pagos.map((p) => p.id))) : Promise.resolve(undefined),
  ])

  const cuanto = (os: OrdenDeTributo[]) => `${os.length} por ${moneda(os.reduce((t, o) => t + o.monto, 0))}`
  const esperan = enVista('por-aprobar')
  const porPagar = enVista('por-pagar')
  const resumen = [
    esperan.length > 0 && `Esperan a Gerencia: ${cuanto(esperan)}.`,
    porPagar.length > 0 && `En Tesorería: ${cuanto(porPagar)}.`,
    porReemitir.length > 0 && (porReemitir.length === 1 ? 'Una rechazada por volver a emitir.' : `${porReemitir.length} rechazadas por volver a emitir.`),
  ].filter(Boolean)
  const hoy = hoyLima()
  const resumida = ({ id, tributo, detalle, periodo, numero, monto, enQueVa, compensacion_numero }: OrdenDeTributo): OtraOrden => ({
    id,
    tributo,
    detalle,
    periodo,
    numero,
    monto,
    enQueVa,
    compensacion_numero,
  })
  // De varias del mismo mes, la ventana nombra la primera, como la base; de las rechazadas, la última.
  const vigentes = ordenes
    .filter((o) => o.enQueVa !== 'ANULADA' && o.enQueVa !== 'RECHAZADA')
    .map(resumida)
    .reverse()
  // Las que en esta pestaña no tienen el botón de su envío: lo que quedó de él lo dice el encabezado.
  const enLaLista = new Set(lista.map((o) => o.id))
  const sinBoton = (tieneBoton: (o: OrdenDeTributo) => boolean): OrdenSinBoton[] =>
    ordenes
      .filter((o) => !(enLaLista.has(o.id) && tieneBoton(o)))
      .map(({ id, numero, enQueVa }) => ({ id, numero, va: enQueVa === 'ANULADA' || enQueVa === 'PAGADA' ? enQueVa : undefined }))
  const rechazadas = [...porReemitir].sort((a, b) => (b.decidida_en ?? '').localeCompare(a.decidida_en ?? '')).map(resumida)

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        titulo="Pago de tributos"
        descripcion={<span data-resumen-tributos>{resumen.length > 0 ? resumen.join(' ') : 'Nada pendiente de aprobar ni de pagar.'}</span>}
        ayuda={
          aprueba
            ? 'Contabilidad emite una orden por cada tributo, con su declaración. La apruebas o la rechazas con tu motivo; con tu aprobación, Tesorería la paga y adjunta la constancia. Lo que se paga es exactamente lo que apruebas. Te avisa antes del vencimiento. La que Contabilidad compensa con retenciones no espera tu decisión, porque no sale dinero: te llega el aviso y queda en «Compensadas».'
            : paga
              ? 'Contabilidad emite una orden por cada tributo y Gerencia la aprueba. Págala entera, desde la cuenta de la caja de la que salió, con el número de operación y la constancia: el egreso sale solo en la caja diaria. Te avisa antes del vencimiento. La que Contabilidad compensa con retenciones no se paga.'
              : 'Una orden por cada tributo que se declara, con su monto, su vencimiento y su declaración. Gerencia la aprueba y Tesorería la paga con su constancia; si es con el saldo de la cuenta de detracciones, dilo en la nota. La que compensaste con retenciones la cierras tú al emitirla, con su comprobante. Una orden emitida no se corrige: si quedó mal, se anula con su motivo y se emite otra. Los tributos no suben el costo de ninguna unidad.'
        }
        migas={[{ titulo: 'Contabilidad' }, { titulo: 'Pago de tributos' }]}
        acciones={emite && <EmitirOrden hoy={hoy} vigentes={vigentes} rechazadas={rechazadas} />}
        estado={
          (emite || aprueba || paga) && (
            <>
              {(emite || aprueba) && <EstadoDeLasOrdenes />}
              {(emite || paga) && <EnviosSinBoton pagos={paga ? sinBoton(sePaga) : []} emisiones={emite ? sinBoton(seVuelveAEmitir) : []} />}
            </>
          )
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="La orden del aviso no está en lo que se ve aquí: cambió de estado. Mírala en las otras pestañas." />

      <PastillaFiltro
        ruta="/tributos"
        clave="ver"
        etiqueta="Qué ver"
        opciones={VISTAS_TRIBUTOS.map((v) => ({ valor: v, etiqueta: `${ETIQUETA[v]} (${enVista(v).length})` }))}
        params={{}}
        activo={ver}
        className="mb-5"
      />

      <Tarjeta className="overflow-hidden">
        {lista.length === 0 ? (
          <SinDatos enTabla={false} titulo={VACIO[ver].titulo} descripcion={VACIO[ver].descripcion} />
        ) : (
          <ul className="divide-y divide-borde">
            {lista.map((o) => (
              <Fila
                key={o.id}
                o={o}
                emite={emite}
                aprueba={aprueba}
                paga={paga}
                hoy={hoy}
                cuentas={cuentas}
                vigentes={vigentes}
                enlaces={enlaces}
                cajas={cajas}
              />
            ))}
          </ul>
        )}
      </Tarjeta>
    </AvisoDeLaCaja>
  )
}

/** La que tiene «Registrar el pago», y la que tiene «Volver a emitir»: lo que decide el botón de su fila. */
const sePaga = (o: OrdenDeTributo) => o.enQueVa === 'POR_PAGAR'
const seVuelveAEmitir = (o: OrdenDeTributo) => o.enQueVa === 'RECHAZADA' && !o.reemplazadaPor

/** 44 px en el teléfono. */
const PARA_EL_DEDO = 'min-h-11 sm:min-h-9'

function EnlaceOrden({ orden }: { orden: { id: string; numero: string } }) {
  return (
    <Link href={rutaDeLaOrden(orden.id)} className="tabular text-acento underline underline-offset-2">
      {orden.numero}
    </Link>
  )
}

function Fila({
  o,
  emite,
  aprueba,
  paga,
  hoy,
  cuentas,
  vigentes,
  enlaces,
  cajas,
}: {
  o: OrdenDeTributo
  emite: boolean
  aprueba: boolean
  paga: boolean
  hoy: string
  cuentas: CuentaParaPagar[]
  vigentes: OtraOrden[]
  enlaces: Record<string, string>
  cajas: Map<string, CajaDelPago> | undefined
}) {
  const texto = tributoEnTexto(o)
  const va = EN_QUE_VA_LA_ORDEN[o.enQueVa]
  const aSunat = o.tributo !== 'OTRO'
  const datos = { id: o.id, numero: o.numero, texto, monto: o.monto }
  const espera = o.enQueVa === 'POR_APROBAR' || sePaga(o) || seVuelveAEmitir(o)
  const decide = aprueba && o.enQueVa === 'POR_APROBAR'
  const laPaga = paga && sePaga(o)
  const anulaPago = paga && o.pago !== null && o.enQueVa === 'PAGADA'
  const emiteDeNuevo = emite && seVuelveAEmitir(o)
  const compensada = o.enQueVa === 'COMPENSADA'
  const anula = emite && (espera || compensada)
  return (
    <li id={`opt-${o.id}`} data-fila-de={o.id} className="scroll-mt-20 space-y-2 px-4 py-3 target:bg-acento-suave" data-orden-tributo={o.numero} data-en-que-va={o.enQueVa}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium text-texto">{texto}</p>
          <p className="text-xs text-texto-suave">
            <span className="tabular text-texto">{o.numero}</span>
            {aSunat && ' · SUNAT'} · emitida por Contabilidad el {fecha(o.creado_en)}
          </p>
        </div>
        <p className="tabular text-base font-semibold text-texto">{moneda(o.monto)}</p>
      </div>
      {o.nota && <p className="text-xs text-texto">Nota: {o.nota}</p>}
      {/* Antes de los botones: en el teléfono el motivo quedaba debajo de ellos. */}
      {o.motivo_rechazo && (
        <p className="text-xs text-texto" data-motivo-rechazo>
          Gerencia la rechazó el {fecha(o.decidida_en)}: {o.motivo_rechazo}
        </p>
      )}
      {(o.reemplazaA || o.reemplazadaPor) && (
        <p className="text-xs text-texto-suave">
          {o.reemplazaA && (
            <>
              Reemplaza a la <EnlaceOrden orden={o.reemplazaA} />, que Gerencia rechazó.
            </>
          )}
          {o.reemplazaA && o.reemplazadaPor && ' '}
          {o.reemplazadaPor && (
            <>
              Se volvió a emitir con la <EnlaceOrden orden={o.reemplazadaPor} />.
            </>
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-texto-suave">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {/* La rechazada que ya se volvió a emitir no pide nada: sin rojo. */}
          <Insignia tono={o.reemplazadaPor ? 'neutro' : va.tono}>{va.etiqueta}</Insignia>
          {espera && (
            <span data-vence>
              <Vencimiento dia={o.vence} saldo={o.monto} />
            </span>
          )}
          <EnlaceArchivo enlace={enlaces[o.declaracion_ruta] ?? null} texto={sinDeclaracion(o.tributo) ? 'Documento' : 'Declaración'} de={`${texto} · ${o.numero}`} className={PARA_EL_DEDO} />
          {/* También en la anulada: es lo que se había dado por compensado. */}
          {o.compensacion_ruta && (
            <>
              <EnlaceArchivo enlace={enlaces[o.compensacion_ruta] ?? null} texto="Comprobante" de={`${texto} · ${o.numero}`} className={PARA_EL_DEDO} />
              <span data-compensada>
                Se compensó el {fecha(o.compensada_el)} · N.º <span className="tabular">{o.compensacion_numero}</span>
              </span>
            </>
          )}
          {o.pago && (
            <>
              <EnlaceArchivo enlace={enlaces[o.pago.constancia_ruta] ?? null} texto="Constancia" de={`${texto} · ${o.numero}`} className={PARA_EL_DEDO} />
              <span data-pago>
                El {fecha(o.pago.fecha_pago)} · Op. <span className="tabular">{o.pago.operacion}</span>
                {cajas && <CajaDeLaLinea cajas={cajas} id={o.pago.id} tipo="pago" monedaDocumento="PEN" />}
              </span>
            </>
          )}
        </div>
        {(decide || laPaga || anulaPago || emiteDeNuevo || anula) && (
          <AccionesDeFila className="ml-auto">
            {decide && <DecidirOrden orden={datos} vence={o.vence} vencida={o.vence < hoy} nota={o.nota} />}
            {laPaga && <PagarOrden orden={datos} nota={o.nota} emitida={diaLima(o.creado_en)} aSunat={aSunat} hoy={hoy} cuentas={cuentas} />}
            {anulaPago && o.pago && <AnularPagoDeOrden ordenId={o.id} pagoId={o.pago.id} numero={o.numero} />}
            {emiteDeNuevo && (
              <EmitirOrden
                hoy={hoy}
                vigentes={vigentes}
                corrige={{
                  id: o.id,
                  numero: o.numero,
                  tributo: o.tributo,
                  detalle: o.detalle,
                  periodo: o.periodo,
                  monto: o.monto,
                  vence: o.vence,
                  nota: o.nota,
                  motivo: o.motivo_rechazo,
                }}
              />
            )}
            {anula && <AnularOrden orden={datos} compensada={compensada} />}
          </AccionesDeFila>
        )}
      </div>
      {o.anulada_en && (
        <p className="text-xs text-texto-suave">
          Anulada el {fechaHora(o.anulada_en)}: {o.motivo_anulacion}
        </p>
      )}
      {o.pagos
        .filter((p) => p.anulado_en)
        .map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 text-xs text-texto-suave" data-pago-anulado>
            <p>
              Pago del {fecha(p.fecha_pago)} · Op. <span className="tabular">{p.operacion}</span>, anulado el {fechaHora(p.anulado_en)}: {p.motivo_anulacion}
              <CajaDeLaLinea cajas={cajas} id={p.id} tipo="pago" monedaDocumento="PEN" />
            </p>
            <EnlaceArchivo enlace={enlaces[p.constancia_ruta] ?? null} texto="Constancia del pago anulado" de={`${texto} · ${o.numero}`} className={PARA_EL_DEDO} />
          </div>
        ))}
    </li>
  )
}
