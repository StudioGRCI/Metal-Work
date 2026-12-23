import { FileText } from 'lucide-react'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoDeLaCaja } from '@/components/finanzas/aviso-de-la-caja'
import { CajaDeLaLinea } from '@/components/finanzas/caja-del-pago'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { fichaDeActivo, type Archivo, type FichaDeActivo } from '@/lib/datos/activos'
import { cajaDeLosPagos, cuentasParaPagar } from '@/lib/datos/caja'
import {
  CONCEPTO_PAGO_ACTIVO,
  ESTADO_ACTIVO,
  TIPO_ACTIVO,
  TIPO_DOCUMENTO_ACTIVO,
  TIPO_POLIZA,
  TIPO_TRANSFERENCIA,
  nombreDelActivo,
  pagoDePoliza,
  pagadoEnOtraMoneda,
  pagadoEnSuMoneda,
  pideSoat,
  polizaVigente,
  vigenciaDePoliza,
} from '@/lib/dominio/activos'
import { laCajaAlAnular } from '@/lib/dominio/caja'
import { elQueCerroContandoEste } from '@/lib/dominio/finanzas'
import { fecha, fechaHora, hoyLima, moneda, puesto } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AdjuntarDocumento, AdjuntarPoliza, AnularConMotivo, FormularioActivo, NuevaPoliza, NuevaTransferencia, ReactivarActivo, RegistrarPago, type DestinoDePago } from '../formularios'

export const metadata = { title: 'Activo' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const monedaDe = (m: string | null) => (m === 'USD' ? 'USD' : 'PEN')

/** El pago que dejó pagada la póliza contó los de antes: se anula primero (migración 20270104100000). */
function porQueNoSeAnula(g: FichaDeActivo['pagos'][number], pagos: FichaDeActivo['pagos']): string | undefined {
  const c = g.poliza_id ? elQueCerroContandoEste(pagos.filter((x) => x.poliza_id === g.poliza_id), g) : null
  return c
    ? `El pago de ${moneda(c.monto, monedaDe(c.moneda))} del ${fecha(c.fecha)} dejó pagado ${c.concepto === 'SOAT' ? 'el SOAT' : 'el seguro'} contando este. Anula primero ese; después anula este y vuelve a registrar lo que de verdad quedó pagado.`
    : undefined
}

/** El enlace a un archivo del activo, o por qué no se abre. */
function EnlaceArchivo({ archivo, vacio = 'Sin archivo' }: { archivo: Archivo | null; vacio?: string }) {
  if (!archivo) return <span className="text-xs text-texto-suave">{vacio}</span>
  if (!archivo.url) return <span className="text-xs text-aviso">{archivo.falta ? 'El archivo no está.' : 'No se pudo abrir: recarga la pantalla.'}</span>
  return (
    <a href={archivo.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-56 items-center gap-1 text-xs font-medium text-acento hover:underline md:min-h-0" data-archivo-activo>
      <FileText aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{archivo.nombre}</span>
    </a>
  )
}

/** Un dato de la ficha con su rótulo; el vacío dice «—». */
function Dato({ rotulo, children, ancho = false }: { rotulo: string; children: ReactNode; ancho?: boolean }) {
  return (
    <div className={ancho ? 'col-span-2 lg:col-span-3' : 'min-w-0'}>
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className="mt-1 text-sm text-texto">{children || <span className="text-texto-suave">—</span>}</dd>
    </div>
  )
}

/** Quién anuló y por qué, en rojo y a la vista: nada se borra. */
function Anulado({ que, en, por, motivo }: { que: string; en: string | null; por: { puesto: string | null } | null; motivo: string | null }) {
  if (!en) return null
  return <span className="mt-1 block text-xs text-peligro">{que} por {puesto(por)} el {fechaHora(en)}: {motivo}</span>
}

/** A qué va un pago, en palabras: «SOAT · Rímac», «Notaría de la venta». */
function aQueVa(g: FichaDeActivo['pagos'][number], f: FichaDeActivo) {
  const concepto = CONCEPTO_PAGO_ACTIVO[g.concepto as keyof typeof CONCEPTO_PAGO_ACTIVO] ?? g.concepto
  const poliza = g.poliza_id ? f.polizas.find((p) => p.id === g.poliza_id) : null
  if (poliza) return `${concepto} · ${poliza.aseguradora} · hasta ${fecha(poliza.vigente_hasta)}`
  const t = g.transferencia_id ? f.transferencias.find((x) => x.id === g.transferencia_id) : null
  if (t) return `${concepto} · ${t.tipo === 'VENTA' ? 'de la venta' : 'del traspaso'} a ${t.adquirente}`
  return concepto
}

/**
 * La ficha de un activo (observaciones de Administración, entrega 5): sus
 * datos, su SOAT y su seguro con la vigencia y el pago, la venta o el traspaso
 * con los documentos notariales, y todos los pagos con su comprobante.
 * Administración registra; Tesorería paga; Contabilidad y Gerencia consultan.
 */
export default async function PaginaActivo({ params }: PageProps<'/activos/[id]'>) {
  const perfil = await exigirPermiso(['activos.gestionar', 'activos.pagar', 'activos.ver'])
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const f = await fichaDeActivo(id)
  if (!f) notFound()
  const { activo: a } = f
  const hoy = hoyLima()
  const gestiona = puede(perfil, 'activos.gestionar')
  const llevaLaCaja = puede(perfil, 'tesoreria.caja')
  // Paga quien además lleva la caja: el pago sale de una de sus cuentas (la base pide los dos permisos).
  const paga = puede(perfil, 'activos.pagar') && llevaLaCaja
  const [cuentas, dePagos, deCobros] = await Promise.all([
    // La cuenta de la que sale cada pago: la caja diaria se mueve sola (20270104300000).
    paga ? cuentasParaPagar() : Promise.resolve([]),
    // Para quien lleva la caja, de qué cuenta salió cada pago y a cuál entró el cobro de la venta.
    llevaLaCaja ? cajaDeLosPagos('PAGO_ACTIVO', f.pagos.filter((g) => g.concepto !== 'COBRO_DE_VENTA').map((g) => g.id)) : undefined,
    llevaLaCaja ? cajaDeLosPagos('COBRO_VENTA_ACTIVO', f.pagos.filter((g) => g.concepto === 'COBRO_DE_VENTA').map((g) => g.id)) : undefined,
  ])
  const enUso = a.estado === 'EN_USO'
  const nombre = nombreDelActivo(a)
  const estado = ESTADO_ACTIVO[a.estado] ?? { etiqueta: a.estado, tono: 'neutro' as const }
  const modelo = [a.marca, a.modelo].filter(Boolean).join(' ')

  const polizasVivas = f.polizas.filter((p) => !p.anulada_en)
  const vale = { SOAT: polizaVigente(polizasVivas, 'SOAT'), SEGURO: polizaVigente(polizasVivas, 'SEGURO') }
  const pagosVivos = f.pagos.filter((g) => !g.anulado_en)
  const transferencia = f.transferencias.find((t) => !t.anulada_en) ?? null
  const transferenciasAnuladas = f.transferencias.filter((t) => t.anulada_en)
  const documentosDeLaVenta = (tid: string) => f.documentos.filter((d) => d.transferencia_id === tid)
  const documentosDelActivo = f.documentos.filter((d) => !d.transferencia_id)

  // Lo que Tesorería puede pagar: cada póliza viva, lo de la venta o el traspaso, y lo suelto del activo.
  const destinosDeTransferencia = (t: NonNullable<typeof transferencia>): DestinoDePago[] => [
    ...(t.tipo === 'VENTA' ? [{ valor: `transferencia:${t.id}:COBRO_DE_VENTA`, etiqueta: 'Cobro de la venta', pideDetalle: false }] : []),
    { valor: `transferencia:${t.id}:NOTARIA`, etiqueta: `Notaría ${t.tipo === 'VENTA' ? 'de la venta' : 'del traspaso'}`, pideDetalle: false },
    { valor: `transferencia:${t.id}:IMPUESTO`, etiqueta: `Impuesto ${t.tipo === 'VENTA' ? 'de la venta' : 'del traspaso'}`, pideDetalle: true },
    { valor: `transferencia:${t.id}:OTRO`, etiqueta: `Otro pago ${t.tipo === 'VENTA' ? 'de la venta' : 'del traspaso'}`, pideDetalle: true },
  ]
  const destinos: DestinoDePago[] = [
    ...polizasVivas.map((p) => ({
      valor: `poliza:${p.id}:${p.tipo}`,
      // La fecha antes de la aseguradora: en el teléfono el desplegable corta el final, y es lo que distingue la renovada.
      etiqueta: `${TIPO_POLIZA[p.tipo as keyof typeof TIPO_POLIZA] ?? p.tipo} hasta ${fecha(p.vigente_hasta)} · ${p.aseguradora}`,
      pideDetalle: false,
      monto: p.monto,
      moneda: p.moneda,
      pagado: pagadoEnSuMoneda(p, pagosVivos.filter((g) => g.poliza_id === p.id)),
      pagadoOtra: pagadoEnOtraMoneda(p, pagosVivos.filter((g) => g.poliza_id === p.id)),
      pagada: pagoDePoliza({ monto: p.monto, moneda: p.moneda }, pagosVivos.filter((g) => g.poliza_id === p.id)).etiqueta === 'Pagado',
    })),
    ...(transferencia ? destinosDeTransferencia(transferencia) : []),
    { valor: 'IMPUESTO', etiqueta: 'Impuesto del activo', pideDetalle: true },
    { valor: 'OTRO', etiqueta: 'Otro pago del activo', pideDetalle: true },
  ]
  // «Pagos y cobros» no ofrece la póliza ya pagada, y con una venta abre en su cobro.
  const destinosGenerales: DestinoDePago[] = [
    ...(transferencia ? destinosDeTransferencia(transferencia) : []),
    ...destinos.filter((d) => d.valor.startsWith('poliza:') && !d.pagada),
    { valor: 'IMPUESTO', etiqueta: 'Impuesto del activo', pideDetalle: true },
    { valor: 'OTRO', etiqueta: 'Otro pago del activo', pideDetalle: true },
  ]

  const acciones = gestiona ? (
    <AccionesDeFila>
      {enUso && <FormularioActivo hoy={hoy} activo={{ ...a, valor_adquisicion: a.valor_adquisicion === null ? null : Number(a.valor_adquisicion) }} />}
      <NuevaTransferencia activoId={a.id} nombre={nombre} hoy={hoy} ofrecer={enUso} />
      {a.estado === 'DADO_DE_BAJA' && <ReactivarActivo id={a.id} nombre={nombre} />}
      {enUso && (
        <AnularConMotivo que="baja" id={a.id} nombre={nombre}
          descripcion="Deja de estar en uso: chatarra, siniestro total o robo. Deja de avisar sus vencimientos y queda a la vista con su motivo. Si fue un error, se reactiva." />
      )}
    </AccionesDeFila>
  ) : null

  // Con una venta o un traspaso vigente, lo que falta (el acta, el cobro) va
  // arriba, antes de los datos, que son consulta.
  const tarjetaDeLaVenta = (transferencia || transferenciasAnuladas.length > 0) ? (
          <Tarjeta id="venta-o-traspaso" data-transferencia>
            <TarjetaCabecera
              titulo={transferencia ? (transferencia.tipo === 'VENTA' ? 'Venta' : 'Traspaso') : 'Venta o traspaso'}
              descripcion={transferencia ? `${fecha(transferencia.fecha)} · ${transferencia.adquirente}` : 'Anulado'}
              ayuda="Lo registra Administración, con los documentos notariales (el acta, el contrato, la constancia). Los ven Contabilidad, Tesorería y Gerencia. Tesorería registra el cobro de la venta y los pagos de la notaría con su comprobante."
              acciones={transferencia && (gestiona || paga) ? (
                <AccionesDeFila>
                  {gestiona && <AdjuntarDocumento activoId={a.id} transferenciaId={transferencia.id} />}
                  {paga && (
                    <RegistrarPago activoId={a.id} activo={nombre} lugar={`venta:${transferencia.id}`} hoy={hoy} cuentas={cuentas} pequeno destinos={destinosDeTransferencia(transferencia)}
                      texto={transferencia.tipo === 'VENTA' ? 'Registrar cobro o pago' : 'Registrar pago'} />
                  )}
                  {gestiona && (
                    <AnularConMotivo que="transferencia" id={transferencia.id} nombre={transferencia.tipo === 'VENTA' ? 'la venta' : 'el traspaso'}
                      descripcion="El activo vuelve a estar en uso. Queda a la vista con su motivo, con sus documentos. Si tiene un cobro o un pago, Tesorería lo anula primero." />
                  )}
                </AccionesDeFila>
              ) : undefined}
            />
            {transferencia && (
              <TarjetaCuerpo className="space-y-4">
                <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Dato rotulo={transferencia.tipo === 'VENTA' ? 'Comprador' : 'A quién se traspasó'}>{transferencia.adquirente}</Dato>
                  <Dato rotulo="RUC o DNI">{transferencia.adquirente_documento && <span className="tabular">{transferencia.adquirente_documento}</span>}</Dato>
                  <Dato rotulo={transferencia.tipo === 'VENTA' ? 'Precio de venta' : 'Monto'}>
                    {transferencia.monto === null ? null : <span className="tabular">{moneda(transferencia.monto, monedaDe(transferencia.moneda))}</span>}
                  </Dato>
                  <Dato rotulo="Notaría">{transferencia.notaria}</Dato>
                  <Dato rotulo="Registrado">{`${puesto(transferencia.registro)} · ${fechaHora(transferencia.creado_en)}`}</Dato>
                  {transferencia.notas && <Dato rotulo="Notas" ancho><span className="whitespace-pre-line">{transferencia.notas}</span></Dato>}
                </dl>
                <ListaDeDocumentos titulo="Documentos notariales" documentos={documentosDeLaVenta(transferencia.id)} gestiona={gestiona}
                  vacio={gestiona ? 'Adjunta el acta o el contrato con «Adjuntar documento notarial».' : 'Administración adjunta aquí el acta o el contrato.'} />
              </TarjetaCuerpo>
            )}
            {transferenciasAnuladas.length > 0 && (
              <TarjetaCuerpo className="space-y-2 border-t border-borde">
                <p className="text-xs font-medium text-texto-suave">Anuladas</p>
                {transferenciasAnuladas.map((t) => (
                  <div key={t.id} className="text-sm" data-transferencia-anulada={t.id}>
                    <span className="text-texto-suave line-through">
                      {TIPO_TRANSFERENCIA[t.tipo as keyof typeof TIPO_TRANSFERENCIA] ?? t.tipo} a {t.adquirente} · {fecha(t.fecha)}
                    </span>
                    <Anulado que="Anulada" en={t.anulada_en} por={t.anulador} motivo={t.motivo_anulacion} />
                    {documentosDeLaVenta(t.id).length > 0 && (
                      <ListaDeDocumentos titulo="Sus documentos" documentos={documentosDeLaVenta(t.id)} gestiona={false} vacio="" />
                    )}
                  </div>
                ))}
              </TarjetaCuerpo>
            )}
          </Tarjeta>
        ) : null

  return (
    <AvisoDeLaCaja>
      <EncabezadoPagina
        migas={[{ titulo: 'Control de activos', ruta: '/activos' }, { titulo: a.placa ?? a.descripcion }]}
        titulo={nombre}
        descripcion={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            <span>{TIPO_ACTIVO[a.tipo as keyof typeof TIPO_ACTIVO] ?? a.tipo} · {a.descripcion}</span>
          </span>
        }
        ayuda="Administración corrige los datos, carga el SOAT y el seguro y registra la venta o el traspaso con sus documentos notariales. Tesorería registra cada pago con su comprobante. Contabilidad y Gerencia lo consultan. Nada se borra: lo anulado queda a la vista con quién, cuándo y por qué."
        acciones={acciones}
      />

      <div className="space-y-5">
        {a.estado === 'DADO_DE_BAJA' && (
          <p className="rounded-[var(--radius-base)] border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto" data-activo-de-baja>
            Dado de baja por {puesto(a.baja)} el {fechaHora(a.baja_en)}: {a.baja_motivo}
          </p>
        )}

        {transferencia && tarjetaDeLaVenta}

        <Tarjeta data-datos-del-activo>
          <TarjetaCabecera titulo="Datos del activo" />
          <TarjetaCuerpo>
            {/* Dos columnas también en el teléfono: en una, los datos empujaban el SOAT a 1 000 px. */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-3">
              {a.tipo === 'VEHICULO' && <Dato rotulo="Placa">{a.placa && <span className="tabular">{a.placa}</span>}</Dato>}
              {a.tipo === 'VEHICULO' && <Dato rotulo="N° de serie (VIN)">{a.vin && <span className="tabular break-all">{a.vin}</span>}</Dato>}
              <Dato rotulo="Marca y modelo">{modelo || null}</Dato>
              <Dato rotulo="Año">{a.anio && <span className="tabular">{a.anio}</span>}</Dato>
              <Dato rotulo="Color">{a.color}</Dato>
              <Dato rotulo={a.tipo === 'VEHICULO' ? 'N° de motor' : 'N° de serie'}>{a.numero_motor && <span className="tabular break-all">{a.numero_motor}</span>}</Dato>
              <Dato rotulo="Fecha de adquisición">{a.fecha_adquisicion ? <span className="tabular">{fecha(a.fecha_adquisicion)}</span> : null}</Dato>
              <Dato rotulo="Valor de adquisición">
                {a.valor_adquisicion === null ? null : <span className="tabular">{moneda(Number(a.valor_adquisicion), monedaDe(a.moneda))}</span>}
              </Dato>
              <Dato rotulo="A cargo de">{a.a_cargo_de}</Dato>
              {a.notas && <Dato rotulo="Notas" ancho><span className="whitespace-pre-line">{a.notas}</span></Dato>}
              <Dato rotulo="Registrado">{`${puesto(a.creador)} · ${fechaHora(a.creado_en)}`}</Dato>
            </dl>
          </TarjetaCuerpo>
          {f.bajas.length > 0 && (
            <div className="space-y-1 border-t border-borde px-4 py-3 text-sm" data-bajas-deshechas>
              <p className="text-xs font-medium text-texto-suave">{f.bajas.length === 1 ? 'Baja que se deshizo' : 'Bajas que se deshicieron'}</p>
              {f.bajas.map((b) => (
                <p key={b.id} className="text-texto">
                  Dado de baja por {puesto(b.quienBaja)} el {fechaHora(b.baja_en)}: {b.baja_motivo}.{' '}
                  <span className="text-texto-suave">Reactivado por {puesto(b.quienReactiva)} el {fechaHora(b.reactivado_en)}: {b.reactivacion_motivo}.</span>
                </p>
              ))}
            </div>
          )}

        </Tarjeta>

        <Tarjeta className="overflow-hidden" id="soat-y-seguro" data-polizas>
          <TarjetaCabecera
            titulo="SOAT y seguro"
            descripcion={enUso
              ? (['SOAT', 'SEGURO'] as const).filter((t) => t === 'SEGURO' || pideSoat(a) || vale.SOAT).map((t) => {
                const p = vale[t]
                return p ? `${TIPO_POLIZA[t]}: ${vigenciaDePoliza(p, hoy).etiqueta.toLowerCase()}` : `Sin ${t === 'SOAT' ? 'SOAT' : 'seguro'}`
              }).join(' · ')
              : null}
            ayuda="Con su vigencia: Gerencia y Administración reciben el aviso a los 30, 15 y 7 días del vencimiento, y cuando vence. Al renovar, se carga la póliza nueva: la que vence más tarde es la que vale, y la anterior queda en la lista. Tesorería registra el pago con su comprobante."
            acciones={gestiona && enUso ? <NuevaPoliza activoId={a.id} hoy={hoy} /> : undefined}
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Póliza</TH>
                <TH>Vigencia</TH>
                <TH className="text-right">Prima</TH>
                <TH>Pago</TH>
                <TH>Póliza escaneada</TH>
                {(gestiona || paga) && <TH className="md:w-72"><span className="sr-only">Acciones</span></TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {f.polizas.length === 0 ? (
                <SinDatos colSpan={6} titulo="Sin SOAT ni seguro"
                  descripcion={gestiona && enUso ? 'Carga el SOAT o el seguro con «Cargar SOAT o seguro».' : 'Administración carga aquí el SOAT y el seguro con su vigencia.'} />
              ) : f.polizas.map((p) => {
                const anulada = Boolean(p.anulada_en)
                const tipo = TIPO_POLIZA[p.tipo as keyof typeof TIPO_POLIZA] ?? p.tipo
                const esLaQueVale = !anulada && vale[p.tipo as 'SOAT' | 'SEGURO']?.id === p.id
                const v = vigenciaDePoliza(p, hoy)
                const vigencia = anulada
                  ? { etiqueta: 'Anulada', tono: 'neutro' as const }
                  : esLaQueVale && enUso
                    ? v
                    : v.dias < 0 ? { etiqueta: esLaQueVale ? 'Vencida' : 'Renovada', tono: 'neutro' as const } : { etiqueta: 'Vigente', tono: 'exito' as const }
                const pagos = pagosVivos.filter((g) => g.poliza_id === p.id)
                const pago = pagoDePoliza({ monto: p.monto, moneda: p.moneda }, pagos)
                return (
                  <TR key={p.id} data-poliza={p.id}>
                    <TD>
                      <span className={`block font-medium ${anulada ? 'text-texto-suave line-through' : 'text-texto'}`}>{tipo} · {p.aseguradora}</span>
                      {p.numero && <span className="tabular block text-xs text-texto-suave">N° {p.numero}</span>}
                      <span className="block text-xs text-texto-suave">{puesto(p.registro)} · {fechaHora(p.creado_en)}</span>
                      <Anulado que="Anulada" en={p.anulada_en} por={p.anulador} motivo={p.motivo_anulacion} />
                    </TD>
                    <TD data-rotulo="Vigencia">
                      <span className="tabular block text-sm whitespace-nowrap">{fecha(p.vigente_desde)} al {fecha(p.vigente_hasta)}</span>
                      <Insignia tono={vigencia.tono} className="mt-1">{vigencia.etiqueta}</Insignia>
                    </TD>
                    <TD data-rotulo="Prima" className="tabular md:text-right whitespace-nowrap">
                      {p.monto === null ? <span className="text-texto-suave">—</span> : moneda(p.monto, monedaDe(p.moneda))}
                    </TD>
                    <TD data-rotulo="Pago">
                      {anulada ? <span className="text-xs text-texto-suave">—</span> : <Insignia tono={pago.tono}>{pago.etiqueta}</Insignia>}
                      {pagos.length > 0 && (
                        <span className="tabular block text-xs text-texto-suave">
                          {pagos.map((g) => `${moneda(g.monto, monedaDe(g.moneda))} el ${fecha(g.fecha)}`).join(' · ')}
                        </span>
                      )}
                    </TD>
                    <TD data-rotulo="Póliza escaneada"><EnlaceArchivo archivo={p.documento} vacio="Sin póliza escaneada" /></TD>
                    {(gestiona || paga) && (
                      <TD>
                        {!anulada && (
                          <AccionesDeFila>
                            {paga && pago.etiqueta !== 'Pagado' && (
                              <RegistrarPago activoId={a.id} activo={nombre} lugar={`poliza:${p.id}`} hoy={hoy} cuentas={cuentas} pequeno
                                destinos={destinos.filter((d) => d.valor === `poliza:${p.id}:${p.tipo}`)} inicial={`poliza:${p.id}:${p.tipo}`} />
                            )}
                            {gestiona && !p.documento && <AdjuntarPoliza polizaId={p.id} nombre={`${tipo} ${p.aseguradora} hasta ${fecha(p.vigente_hasta)}`} />}
                            {gestiona && (
                              <AnularConMotivo que="poliza" id={p.id} nombre={`${tipo} ${p.aseguradora} hasta ${fecha(p.vigente_hasta)}`}
                                descripcion="Deja de contar para los vencimientos y queda a la vista con su motivo. Si tiene un pago, Tesorería lo anula primero." />
                            )}
                          </AccionesDeFila>
                        )}
                      </TD>
                    )}
                  </TR>
                )
              })}
            </tbody>
          </Tabla>
        </Tarjeta>

        {!transferencia && tarjetaDeLaVenta}

        <Tarjeta className="overflow-hidden" id="pagos" data-pagos-del-activo>
          <TarjetaCabecera
            titulo="Pagos y cobros"
            descripcion={pagosVivos.length === 0 ? null : `${pagosVivos.length} ${pagosVivos.length === 1 ? 'registrado' : 'registrados'}`}
            ayuda="Los registra Tesorería, cada uno con su comprobante: el SOAT, el seguro, la notaría, un impuesto o el cobro de la venta. Un pago anulado deja de contar y queda a la vista."
            acciones={paga ? (
              <RegistrarPago activoId={a.id} activo={nombre} lugar="pagos" hoy={hoy} cuentas={cuentas} pequeno destinos={destinosGenerales}
                texto={transferencia?.tipo === 'VENTA' ? 'Registrar cobro o pago' : 'Registrar pago'} />
            ) : undefined}
          />
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Concepto</TH>
                <TH>Día</TH>
                <TH className="text-right">Importe</TH>
                <TH>Comprobante</TH>
                <TH className="hidden lg:table-cell">Registró</TH>
                {paga && <TH><span className="sr-only">Acción</span></TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {f.pagos.length === 0 ? (
                <SinDatos colSpan={6} titulo="Ningún pago registrado"
                  descripcion={paga ? 'Registra el pago del SOAT, del seguro o de la notaría con su comprobante.' : 'Tesorería registra aquí cada pago con su comprobante.'} />
              ) : f.pagos.map((g) => {
                const anulado = Boolean(g.anulado_en)
                return (
                  <TR key={g.id} data-pago-activo={g.id}>
                    <TD className="md:max-w-80">
                      <span className={`block font-medium ${anulado ? 'text-texto-suave line-through' : 'text-texto'}`}>{aQueVa(g, f)}</span>
                      {g.descripcion && <span className="block text-xs text-texto-suave">{g.descripcion}</span>}
                      {llevaLaCaja && (
                        <span className="tabular block text-xs text-texto-suave" data-caja-del-pago>
                          <CajaDeLaLinea sola id={g.id} cajas={g.concepto === 'COBRO_DE_VENTA' ? deCobros : dePagos}
                            tipo={g.concepto === 'COBRO_DE_VENTA' ? 'cobro' : 'pago'} monedaDocumento={monedaDe(g.moneda)} />
                        </span>
                      )}
                      <span className="block text-xs text-texto-suave lg:hidden">{puesto(g.registro)} · {fechaHora(g.creado_en)}</span>
                      <Anulado que="Anulado" en={g.anulado_en} por={g.anulador} motivo={g.motivo_anulacion} />
                    </TD>
                    <TD data-rotulo="Día" className="tabular whitespace-nowrap">{fecha(g.fecha)}</TD>
                    <TD data-rotulo="Importe" className="tabular md:text-right whitespace-nowrap">
                      <span className={anulado ? 'text-texto-suave line-through' : ''}>{moneda(g.monto, monedaDe(g.moneda))}</span>
                    </TD>
                    <TD data-rotulo="Comprobante"><EnlaceArchivo archivo={g.comprobante} /></TD>
                    <TD className="hidden text-xs text-texto-suave lg:table-cell">{puesto(g.registro)}<span className="block">{fechaHora(g.creado_en)}</span></TD>
                    {paga && (
                      <TD>
                        {!anulado && (
                          <AccionesDeFila>
                            <AnularConMotivo que="pago" id={g.id} nombre={`${g.concepto === 'COBRO_DE_VENTA' ? 'el cobro' : 'el pago'} del ${fecha(g.fecha)}`}
                              descripcion={`Deja de contar. ${g.concepto === 'COBRO_DE_VENTA' ? laCajaAlAnular(deCobros?.get(g.id), 'cobro') : laCajaAlAnular(dePagos?.get(g.id))} Queda a la vista con su motivo y su comprobante.`}
                              confirmar={g.concepto === 'COBRO_DE_VENTA' ? 'Anular cobro' : undefined}
                              impide={porQueNoSeAnula(g, f.pagos)} />
                          </AccionesDeFila>
                        )}
                      </TD>
                    )}
                  </TR>
                )
              })}
            </tbody>
          </Tabla>
        </Tarjeta>

        <Tarjeta id="documentos" data-documentos-del-activo>
          <TarjetaCabecera
            titulo="Documentos del activo"
            ayuda="La tarjeta de propiedad y otros documentos del activo. Los de la venta o el traspaso van con ella."
            acciones={gestiona && a.estado !== 'DADO_DE_BAJA' ? <AdjuntarDocumento activoId={a.id} /> : undefined}
          />
          <TarjetaCuerpo>
            <ListaDeDocumentos documentos={documentosDelActivo} gestiona={gestiona}
              vacio={gestiona ? 'Adjunta la tarjeta de propiedad con «Adjuntar documento».' : 'Administración adjunta aquí la tarjeta de propiedad.'} />
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </AvisoDeLaCaja>
  )
}

/** Los documentos de una lista, cada uno con su enlace; los quitados, tachados y con su motivo. */
function ListaDeDocumentos({ titulo, documentos, gestiona, vacio }: {
  titulo?: string
  documentos: FichaDeActivo['documentos']
  gestiona: boolean
  vacio: string
}) {
  return (
    <section className="space-y-2">
      {titulo && <h3 className="text-sm font-semibold text-texto">{titulo}</h3>}
      {documentos.length === 0 ? (
        <SinDatos compacto titulo="Ningún documento adjunto" descripcion={vacio} />
      ) : (
        <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
          {documentos.map((d) => {
            const quitado = Boolean(d.anulado_en)
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2" data-documento-activo={d.id}>
                <div className="min-w-0">
                  <span className={`block text-sm font-medium ${quitado ? 'text-texto-suave line-through' : 'text-texto'}`}>{d.titulo}</span>
                  <span className="block text-xs text-texto-suave">
                    {TIPO_DOCUMENTO_ACTIVO[d.tipo as keyof typeof TIPO_DOCUMENTO_ACTIVO] ?? d.tipo} · {puesto(d.subio)} · {fechaHora(d.creado_en)}
                  </span>
                  <Anulado que="Quitado" en={d.anulado_en} por={d.anulador} motivo={d.motivo_anulacion} />
                </div>
                <AccionesDeFila>
                  {!quitado && <EnlaceArchivo archivo={d.archivo} />}
                  {gestiona && !quitado && (
                    <AnularConMotivo que="documento" id={d.id} nombre={d.titulo}
                      descripcion="Deja de verse como vigente y queda en la lista, tachado, con su motivo." />
                  )}
                </AccionesDeFila>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
