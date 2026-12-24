import { Fragment } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Download, FileWarning, ReceiptText, Truck } from 'lucide-react'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { DelDocumento } from '@/components/estructura/del-documento'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Vistas } from '@/components/estructura/vistas'
import { BASE_BOTON, Boton, TAMANOS, VARIANTES, type Tamano, type Variante } from '@/components/ui/boton'
import { Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import {
  controlDeCompras,
  faltaAlgo,
  faltaElComprobante,
  lineasPorRecibirSinEntrega,
  type FilaControlDeCompras,
  type LineaPorRecibir,
  type MaterialDeLaCompra,
  yaNoEsperaMaterial,
} from '@/lib/datos/control-de-compras'
import { loQueNoLlego, type NoLlego } from '@/lib/datos/compras-incompletas'
import { dejaSeguir, reglasDeCompras } from '@/lib/datos/reglas-entre-areas'
import { nombreDeOc } from '@/lib/dominio/adquisiciones'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { LLEGADA_EN_LA_FILA, sinCerosDeSerie } from '@/lib/dominio/control-de-compras'
import { REGLAS_DE_COMPRAS } from '@/lib/dominio/seguir-sin-esperar'
import { cantidad, fecha, fechaHora, fechaLarga, hoyLima, moneda, sumarDias } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { YaNoLlegan } from '../../compras/ya-no-llega'

import { AnotarRecibido } from './anotar-recibido'
import { EnSuSitio, LoQueSalio } from './lo-que-salio'
import { RecibirSinEntrega } from './recibir-sin-entrega'

export const metadata = { title: 'Control de compras' }

const VISTAS = [
  { valor: 'dia', titulo: 'Del día', descripcion: 'Las OC y OS que salieron ese día, como el CONTROL DE FACTURAS' },
  { valor: 'pendientes', titulo: 'Pendientes', descripcion: 'De cualquier día: falta el material o la factura' },
] as const
type Vista = (typeof VISTAS)[number]['valor']

const MATERIAL: Record<MaterialDeLaCompra, { texto: string; tono: 'exito' | 'aviso' | 'peligro' | 'neutro' }> = {
  // Es de Gerencia, no de Almacén: sin el ámbar de lo que le toca.
  POR_APROBAR: { texto: 'Por aprobar', tono: 'neutro' },
  // La vista no sabe si el conductor ya salió: «En camino» lo decía también de la que espera su recojo.
  EN_CAMINO: { texto: 'Por llegar', tono: 'neutro' },
  POR_VALIDAR: { texto: 'Por verificar', tono: 'aviso' },
  OBSERVADO: { texto: 'Observado', tono: 'peligro' },
  PARCIAL: { texto: 'Llegó una parte', tono: 'aviso' },
  CERRADA: { texto: 'Llegó una parte: el resto ya no viene', tono: 'neutro' },
  NO_LLEGO: { texto: 'No llegó: ya no viene', tono: 'neutro' },
  LLEGO: { texto: 'Llegó', tono: 'exito' },
  NO_APLICA: { texto: 'Servicio', tono: 'neutro' },
}

/**
 * Lo que dice «Almacén recibió» cuando todavía no se anotó ni la factura ni la
 * guía, según cómo va el material. Antes decía «El material ya entró» también de
 * la entrega que Almacén observó con cantidad 0, de la que no entró nada.
 *
 * El estado sale de lo que quedó (lo que entró menos lo devuelto), y cada frase
 * tiene que ser cierta también tras devolver la compra entera: por eso lo
 * observado habla de lo que hay y no de si entró, y lo que está por verificar no
 * dice nada del material, que ya lo dice su insignia.
 */
const FALTAN_LOS_PAPELES = 'Falta anotar la factura y la guía.'
const SIN_PAPELES: Partial<Record<MaterialDeLaCompra, { material?: string; falta: string }>> = {
  LLEGO: { material: 'El material ya entró.', falta: FALTAN_LOS_PAPELES },
  PARCIAL: { material: 'El material no está completo.', falta: FALTAN_LOS_PAPELES },
  CERRADA: { falta: FALTAN_LOS_PAPELES },
  POR_VALIDAR: { falta: FALTAN_LOS_PAPELES },
  OBSERVADO: { material: 'Nada quedó en almacén: la entrega está observada.', falta: 'Si dejaron la factura o la guía, falta anotarlas.' },
}

/** Con la regla 18 frenando, se recibe solo lo que falta de las compras ya entregadas a Almacén. */
function soloLoQueFalta(lineas: Map<string, LineaPorRecibir[]>): Map<string, LineaPorRecibir[]> {
  return new Map([...lineas].filter(([, deLaCompra]) => deLaCompra.some((l) => l.yaRecibida)))
}

/** Como la dice la fila, y como la encuentra la búsqueda. */
const CAJA_CHICA = 'Caja chica, sin comprobante'

const esDia = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const nombreDe = (f: FilaControlDeCompras) => (f.tipo === 'OC' ? nombreDeOc(f) : (f.numero ?? 'OS sin número'))

/**
 * El CONTROL DE FACTURAS de Almacén, ya sin Excel (pedido de Almacén, 25/11/2026):
 * cada OC y OS del día sale sola de Logística con lo que se compró, el
 * proveedor, el destino, el peso y el monto, y Almacén solo anota lo que le
 * llega: las facturas y la guía, si el producto es local o enviado, o que es de
 * caja chica y no lleva comprobante. El comprobante que registró Contabilidad sale al lado.
 */
export default async function PaginaControlDeCompras({ searchParams }: PageProps<'/almacen/compras'>) {
  const perfil = await exigirPermiso(['almacen.ver', 'adquisiciones.ver', 'tesoreria.ver_documentos'])
  const anota = puede(perfil, 'almacen.recibir')
  const params = await searchParams
  const vista: Vista = params.vista === 'pendientes' ? 'pendientes' : 'dia'
  const hoy = hoyLima()
  const dia = esDia(params.fecha) && params.fecha <= hoy ? params.fecha : hoy
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : ''
  const palabras = palabrasDeBusqueda(q)
  // El comprobante también como lo trae el papel, con los ceros que la base no guarda.
  const sinCeros = palabrasDeBusqueda(sinCerosDeSerie(q))

  // Lo pendiente se lee siempre (cuenta la pestaña) y una sola vez; el día, a la par.
  // Lo que Almacén puede recibir aquí. Sin la entrega marcada, solo si la regla 18
  // avisa hoy; lo que falta de una compra ya entregada, siempre: la base lo acepta
  // también con la regla frenando (check 650).
  const [todas, delDiaLeidas, porRecibir] = await Promise.all([
    controlDeCompras(null, null),
    vista === 'dia' ? controlDeCompras(dia, dia) : Promise.resolve(null),
    anota
      ? Promise.all([lineasPorRecibirSinEntrega(), reglasDeCompras()]).then(([lineas, reglas]) =>
          lineas === null || dejaSeguir(reglas?.[REGLAS_DE_COMPRAS.recibirSinEntrega]) ? lineas : soloLoQueFalta(lineas),
        )
      : Promise.resolve(null),
  ])
  // El id de cada recepción, de esta pintada: reenviar lo mismo no la recibe dos veces.
  const claves = Object.fromEntries(
    [...(porRecibir?.values() ?? [])].flat().map((l) => [l.linea, crypto.randomUUID()]),
  )
  const pendientesTodas = todas.filter(faltaAlgo)
  const calza = (f: FilaControlDeCompras) => {
    const campos = [f.numero, f.referencia, f.descripcion, f.proveedor, f.destino, ...f.facturas, f.comprobante_registrado, f.sin_comprobante_en && CAJA_CHICA, f.guia_numero, f.llegada && LLEGADA_EN_LA_FILA[f.llegada], f.observacion]
    return coincide(palabras, campos) || coincide(sinCeros, campos.map((c) => c && sinCerosDeSerie(c)))
  }
  const filas = (delDiaLeidas ?? pendientesTodas).filter(calza)
  // Con la factura en la mano nadie sabe de qué día es la compra: en el Excel la
  // encontraba Ctrl+F, y aquí la búsqueda mira el día elegido o lo pendiente.
  const enOtroLado = q && filas.length === 0 ? todas.filter(calza) : []
  // Por qué ya no llega lo que Logística cerró, también de la que todavía espera otro material.
  // Sin respuesta, la fila dice igual que ya no viene.
  const noLlegan = await loQueNoLlego(filas.map((f) => f.id)).catch((e: unknown) => {
    console.error(e)
    return new Map<string, NoLlego[]>()
  })
  const sinFactura = filas.filter((f) => faltaElComprobante(f) && f.material !== 'NO_LLEGO').length
  // La que Gerencia no aprobó todavía no salió al proveedor: no está «por llegar».
  const enCamino = filas.filter((f) => f.material !== 'POR_APROBAR' && !yaNoEsperaMaterial(f.material)).length
  // Cuántas quedan pendientes de cualquier día, para la pestaña.
  const pendientes = pendientesTodas.length
  const conQ = (href: string) => (q ? `${href}${href.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}` : href)
  const delDia = (d: string) => conQ(d === hoy ? '/almacen/compras' : `/almacen/compras?fecha=${d}`)
  const lista = `${vista}:${dia}:${q}`
  // Para decir qué compra salió de la lista al anotarla (`LoQueSalio`).
  const mirada = {
    lista,
    visibles: filas.map((f) => f.id),
    pendientes: vista === 'pendientes' ? pendientesTodas.map((f) => f.id) : undefined,
  }
  // El mes entero del día que se mira; si es el mes en curso, hasta hoy.
  const mes = dia.slice(0, 7)
  const finDeMes = sumarDias(`${sumarDias(`${mes}-28`, 4).slice(0, 7)}-01`, -1)
  const hastaDelMes = finDeMes < hoy ? finDeMes : hoy

  const vacio = q
    ? enOtroLado.length > 0
      ? {
          titulo: vista === 'dia' ? `Nada del ${fecha(dia)} coincide con «${q}»` : `Nada pendiente coincide con «${q}»`,
          descripcion:
            enOtroLado.length === 1
              ? `Esta compra ${vista === 'dia' ? 'es de otro día' : 'ya no tiene nada pendiente'}:`
              : `Estas ${enOtroLado.length} compras ${vista === 'dia' ? 'son de otro día' : 'ya no tienen nada pendiente'}:`,
        }
      : { titulo: 'Ninguna compra coincide', descripcion: `Ninguna compra vigente, de ningún día, coincide con «${q}». Prueba con el número, el proveedor o el destino. Las anuladas, las rechazadas y las que compró un área por su cuenta no salen aquí.` }
    : vista === 'dia'
      ? {
          titulo: dia === hoy ? 'Hoy todavía no sale ninguna compra' : `El ${fecha(dia)} no salió ninguna compra`,
          descripcion: 'Cada OC y OS que Logística emite en el sistema aparece aquí sola, el día que sale. Mira otro día con las flechas.',
        }
      : { titulo: 'Nada pendiente', descripcion: 'Todo lo comprado llegó y Almacén ya recibió su factura, si la lleva.' }

  return (
    <>
      <EncabezadoPagina
        titulo="Control de compras"
        descripcion={vista === 'dia' ? fechaLarga(dia) : 'Lo que falta recibir, de cualquier día'}
        ayuda="Sale solo de cada OC y OS que emite Logística: lo que se compró, el proveedor, a qué código interno va (o «STOCK»), el peso (si Logística programó su recojo) y el total, con IGV si lo lleva. «Material» dice si llegó y Almacén lo verificó. En «Almacén recibió» se anotan las facturas y la guía que trae el proveedor, si el producto es local o enviado por agencia, y la compra de caja chica que no lleva comprobante; en «Comprobante en el sistema», el de la OC que registró Contabilidad o el que se adjuntó a la OS, y cuál falta si Almacén anotó varios. Las OC rechazadas o anuladas no salen."
        migas={[{ titulo: 'Almacén' }, { titulo: 'Control de compras' }]}
        acciones={
          <a
            href={vista === 'dia' ? `/almacen/compras/excel?desde=${mes}-01&hasta=${hastaDelMes}` : '/almacen/compras/excel?pendientes=1'}
            download
            className={cn(BASE_BOTON, VARIANTES.secundario, TAMANOS.md)}
          >
            <Download aria-hidden className="size-4" />
            {vista === 'dia' ? 'Descargar el mes' : 'Descargar pendientes'}
          </a>
        }
      />
      <IrALaTarjetaDelAviso siNoEsta="La compra del aviso no está en lo que se ve aquí: se anuló, o es de otro día. Búscala por su número en «Pendientes»." />

      <div className="space-y-5">
        <div className="hidden gap-3 sm:grid sm:grid-cols-3" data-resumen-control>
          <Indicador titulo={vista === 'dia' ? 'Compras del día' : 'Pendientes'} valor={filas.length} icono={ReceiptText}
            pie={filas.length === 1 ? 'orden de compra o de servicio' : 'órdenes de compra o de servicio'} />
          <Indicador titulo="Sin factura recibida" valor={sinFactura} icono={FileWarning} tono={sinFactura > 0 ? 'aviso' : 'neutro'}
            pie="Almacén todavía no anotó su comprobante" />
          <Indicador titulo="Material por llegar" valor={enCamino} icono={Truck} tono={enCamino > 0 ? 'acento' : 'neutro'}
            pie="sin llegar, por verificar, una parte u observado" />
        </div>

        <div className="space-y-3">
          <Vistas
            etiqueta="Vista"
            vistas={VISTAS.map((v) => ({
              clave: v.valor,
              titulo: v.titulo,
              href: conQ(v.valor === 'dia' ? (dia === hoy ? '/almacen/compras' : `/almacen/compras?fecha=${dia}`) : '/almacen/compras?vista=pendientes'),
              activa: vista === v.valor,
              descripcion: v.descripcion,
              cuenta: v.valor === 'pendientes' ? pendientes : undefined,
            }))}
          />
          <div className="flex flex-wrap items-end gap-3">
            {vista === 'dia' && (
              <div className="flex flex-wrap items-center gap-2" data-dia-control>
                <Link href={delDia(sumarDias(dia, -1))} aria-label="Día anterior" className={cn(BASE_BOTON, VARIANTES.contorno, TAMANOS.icono)}>
                  <ChevronLeft aria-hidden className="size-4" />
                </Link>
                {/* Sin JavaScript también: el día lo elige la búsqueda. */}
                <form action="/almacen/compras" className="flex items-center gap-2">
                  {q && <input type="hidden" name="q" value={q} />}
                  <label htmlFor="dia-control" className="sr-only">Día</label>
                  <Entrada key={dia} id="dia-control" name="fecha" type="date" max={hoy} defaultValue={dia} className="w-auto" />
                  <Boton type="submit" variante="contorno">Ver</Boton>
                </form>
                {/* «Día siguiente» y «Hoy» guardan su sitio desde 400 px, como en la
                    caja diaria: al aparecer corrían el buscador. Más angosto el
                    selector va solo en su renglón y no se guarda nada. */}
                {dia < hoy ? (
                  <Link href={delDia(sumarDias(dia, 1))} aria-label="Día siguiente" className={cn(BASE_BOTON, VARIANTES.contorno, TAMANOS.icono)}>
                    <ChevronRight aria-hidden className="size-4" />
                  </Link>
                ) : (
                  <Reservado variante="contorno" tamano="icono" className="max-[25rem]:hidden" />
                )}
                {dia < hoy ? (
                  <Link href={conQ('/almacen/compras')} className={cn(BASE_BOTON, VARIANTES.fantasma, TAMANOS.md)}>
                    Hoy
                  </Link>
                ) : (
                  <Reservado variante="fantasma" tamano="md" className="max-[25rem]:hidden">
                    Hoy
                  </Reservado>
                )}
              </div>
            )}
            <div className="w-full max-w-md">
              <BuscadorSimple ruta="/almacen/compras" etiqueta="Buscar compra" marcador="Número, proveedor, destino o factura" />
            </div>
          </div>
          {anota && <LoQueSalio {...mirada} />}
        </div>

        <DelDocumento documento={`control:${vista}:${dia}`}>
          <Tarjeta className="overflow-hidden">
            <Tabla apilada>
              <TablaCabecera>
                <tr>
                  <TH>Compra</TH>
                  <TH className="hidden xl:table-cell">Destino</TH>
                  <TH className="hidden md:table-cell text-right">Monto</TH>
                  <TH className="hidden md:table-cell">Material</TH>
                  <TH>Almacén recibió</TH>
                  <TH className="hidden md:table-cell">En el sistema</TH>
                </tr>
              </TablaCabecera>
              <tbody>
                {filas.length === 0 ? (
                  <SinDatos
                    titulo={vacio.titulo}
                    descripcion={vacio.descripcion}
                    accion={enOtroLado.length > 0 && <EnOtroLado compras={enOtroLado} q={q} />}
                  />
                ) : (
                  <>
                    {anota && <EnSuSitio {...mirada} tras={null} />}
                    {filas.map((f, i) => (
                      <Fragment key={`${f.tipo}:${f.id}`}>
                        <Fila
                          f={f}
                          anota={anota}
                          conFecha={vista !== 'dia'}
                          porRecibir={f.tipo === 'OC' && porRecibir ? (porRecibir.get(f.id) ?? []) : undefined}
                          claves={claves}
                          noLlego={noLlegan.get(f.id)}
                          lista={lista}
                          tras={filas[i - 1]?.id ?? null}
                        />
                        {anota && <EnSuSitio {...mirada} tras={f.id} />}
                      </Fragment>
                    ))}
                  </>
                )}
              </tbody>
            </Tabla>
          </Tarjeta>
        </DelDocumento>
      </div>
    </>
  )
}

/** El sitio de un mando del selector que ese día no va: se guarda sin verse ni recibir el cursor. */
function Reservado({ variante, tamano, className, children }: { variante: Variante; tamano: Tamano; className?: string; children?: string }) {
  return (
    <span aria-hidden className={cn(BASE_BOTON, VARIANTES[variante], TAMANOS[tamano], 'invisible', className)}>
      {children}
    </span>
  )
}

/** Las compras que coinciden fuera de lo que se mira, con su día: las últimas, para no llenar el vacío. */
function EnOtroLado({ compras, q }: { compras: FilaControlDeCompras[]; q: string }) {
  const HASTA = 6
  return (
    <div className="space-y-2" data-en-otro-lado>
      <div className="flex flex-wrap justify-center gap-2">
        {compras.slice(0, HASTA).map((f) => (
          <Link
            key={`${f.tipo}:${f.id}`}
            href={`/almacen/compras?fecha=${f.fecha}&q=${encodeURIComponent(q)}`}
            // La OC de antes de la serie se nombra con la referencia del proveedor: en el teléfono baja de renglón.
            className={cn(BASE_BOTON, VARIANTES.contorno, TAMANOS.sm, 'h-auto min-h-11 max-w-full shrink flex-wrap justify-center py-1 whitespace-normal sm:h-auto sm:min-h-8')}
          >
            <span className="font-mono">{nombreDe(f)}</span>
            <span className="whitespace-nowrap">· {fecha(f.fecha)}</span>
          </Link>
        ))}
      </div>
      {compras.length > HASTA && (
        <p className="text-xs text-texto-suave">Son las {HASTA} últimas de {compras.length}: escribe algo más para acercarte.</p>
      )}
    </div>
  )
}

function Material({ f, noLlego }: { f: FilaControlDeCompras; noLlego: NoLlego[] | undefined }) {
  const m = MATERIAL[f.material]
  return (
    <span className="space-y-1">
      <Insignia tono={m.tono}>{m.texto}</Insignia>
      <YaNoLlegan noLlego={noLlego} className="max-w-72" />
      {f.material === 'LLEGO' && f.material_en && <span className="block text-xs whitespace-nowrap text-texto-suave">{fechaHora(f.material_en)}</span>}
    </span>
  )
}

function Fila({
  f,
  anota,
  conFecha,
  porRecibir,
  claves,
  noLlego,
  lista,
  tras,
}: {
  f: FilaControlDeCompras
  anota: boolean
  conFecha: boolean
  /** Lo que Almacén puede recibir de esta OC: sin la entrega de Logística (regla 18) o lo que falta de la ya entregada. */
  porRecibir?: LineaPorRecibir[]
  claves: Record<string, string>
  /** Lo que Logística dijo que ya no llega de ella, con su motivo. */
  noLlego?: NoLlego[]
  /** La vista, el día y la búsqueda que se miran. */
  lista: string
  /** La fila de arriba: si esta sale de la lista, su sitio es debajo de ella. */
  tras: string | null
}) {
  const nombre = nombreDe(f)
  const monto = f.total === null ? '—' : moneda(f.total, f.moneda)
  const sinPapeles = SIN_PAPELES[f.material]
  const guiaYLlegada = [f.guia_numero && `Guía ${f.guia_numero}`, f.llegada && LLEGADA_EN_LA_FILA[f.llegada]].filter(Boolean).join(' · ')
  // Con una de varias registrada, el control no puede decir que está todo: cuáles faltan.
  const faltaRegistrar =
    f.comprobante_registrado && f.facturas_sin_registrar.length > 0 ? (
      <>
        Falta{' '}
        {f.facturas_sin_registrar.map((numero, i) => (
          <Fragment key={numero}>
            {i > 0 && ' / '}
            <span className="whitespace-nowrap">{numero}</span>
          </Fragment>
        ))}
      </>
    ) : null
  const ver = `/almacen/compras?fecha=${f.fecha}${f.numero ? `&q=${encodeURIComponent(f.numero)}` : ''}`
  const anotadoEn = f.factura_recibida_en ?? f.sin_comprobante_en
  return (
    <TR data-compra={nombre} data-fila-de={f.id}>
      <TD>
        <p className="font-medium text-texto">
          <span className="font-mono">{nombre}</span>
          {conFecha && <span className="font-normal text-texto-suave"> · {fecha(f.fecha)}</span>}
        </p>
        <p className="break-words text-texto">{f.descripcion ?? <span className="text-texto-tenue">Sin detalle</span>}</p>
        <p className="text-xs text-texto-suave">
          {f.proveedor ?? 'Sin proveedor'}
          {f.peso_kg !== null && <span className="whitespace-nowrap"> · {cantidad(f.peso_kg)} kg</span>}
        </p>
        <DetalleEnTelefono className="md:hidden">
          <p className="text-xs text-texto-suave">
            Va a <span className="font-medium text-texto">{f.destino ?? 'STOCK'}</span> · <span className="tabular">{monto}</span>
          </p>
          <Material f={f} noLlego={noLlego} />
        </DetalleEnTelefono>
        <p className="hidden text-xs text-texto-suave md:block xl:hidden">Va a {f.destino ?? 'STOCK'}</p>
      </TD>
      <TD className="hidden xl:table-cell">{f.destino ?? 'STOCK'}</TD>
      <TD className="hidden md:table-cell text-right tabular whitespace-nowrap">{monto}</TD>
      <TD className="hidden md:table-cell">
        <Material f={f} noLlego={noLlego} />
      </TD>
      <TD data-rotulo="Almacén recibió">
        <div className="space-y-1">
          {!faltaElComprobante(f) || f.guia_numero ? (
            <div className="text-sm text-texto">
              {f.facturas.length > 0 ? (
                f.facturas.map((numero) => (
                  <p key={numero} className="font-mono">
                    {numero}
                  </p>
                ))
              ) : f.sin_comprobante_en ? (
                <p>{CAJA_CHICA}</p>
              ) : (
                <p className="text-aviso">Falta la factura</p>
              )}
            </div>
          ) : sinPapeles ? (
            <p className="text-sm text-texto-suave">
              {sinPapeles.material && `${sinPapeles.material} `}
              <span className="text-texto-tenue">{sinPapeles.falta}</span>
            </p>
          ) : (
            <p className="text-sm text-texto-tenue">
              {f.llegada ? (f.tipo === 'OC' ? 'Falta anotar la factura y la guía.' : 'Falta anotar la factura.') : 'Nada todavía'}
            </p>
          )}
          {guiaYLlegada && <p className="text-xs text-texto-suave">{guiaYLlegada}</p>}
          {f.recibio && anotadoEn && (
            <p className="text-xs text-texto-suave">
              {f.recibio}, <span className="whitespace-nowrap">{fechaHora(anotadoEn)}</span>
            </p>
          )}
          {f.observacion && <p className="text-xs break-words text-texto-suave">{f.observacion}</p>}
          {f.comprobante_registrado && (
            <p className="text-xs text-texto-suave md:hidden">
              Comprobante en el sistema: {f.comprobante_registrado}
              {faltaRegistrar && <span className="text-aviso"> · {faltaRegistrar}</span>}
            </p>
          )}
          {porRecibir && porRecibir.length > 0 && (
            <p className="text-xs text-texto-suave" data-espera-entrega>
              {porRecibir.some((l) => l.yaRecibida)
                ? 'Cuando llegue lo que falta, recíbelo aquí.'
                : 'El conductor todavía no la trajo. Si ya llegó, recíbela igual.'}
            </p>
          )}
          {anota && (
            <div className="flex flex-wrap items-start gap-2">
              {porRecibir && (
                <RecibirSinEntrega
                  ordenId={f.id}
                  nombre={nombre}
                  proveedor={f.proveedor}
                  lineas={porRecibir}
                  claves={claves}
                  lista={lista}
                  tras={tras}
                  ver={ver}
                />
              )}
              <AnotarRecibido
                tipo={f.tipo}
                ordenId={f.id}
                nombre={nombre}
                compra={f.descripcion}
                proveedor={f.proveedor}
                monto={f.total === null ? null : monto}
                facturas={f.facturas}
                sinComprobante={f.sin_comprobante_en !== null}
                guia={f.guia_numero}
                llegada={f.llegada}
                observacion={f.observacion}
                mostrado={f.recepcion_actualizada_en}
                lista={lista}
                tras={tras}
                ver={ver}
              />
            </div>
          )}
        </div>
      </TD>
      <TD className="hidden md:table-cell">
        {f.comprobante_registrado ? (
          <>
            {/* Un número solo no se parte en su guion; varios, entre ellos. */}
            <span className={cn('font-mono text-sm', !/\s/.test(f.comprobante_registrado) && 'whitespace-nowrap')}>{f.comprobante_registrado}</span>
            {faltaRegistrar && <p className="text-xs text-aviso">{faltaRegistrar}</p>}
          </>
        ) : (
          <span className="text-sm text-texto-tenue">{f.sin_comprobante_en ? 'No lleva' : 'Sin registrar'}</span>
        )}
      </TD>
    </TR>
  )
}
