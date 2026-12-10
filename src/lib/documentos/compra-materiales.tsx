import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'

import { importeDeLinea, montosCompra, type LineaDeCompra, type MontosDeCompra } from '@/lib/dominio/compra-materiales'
import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'
import { cantidad, fecha, moneda, numero, numeroDePrecio } from '@/lib/format'

export type LineaCompraPdf = {
  id: string
  codigo: string
  material: string
  unidad: string
  cantidad: number
  /** El precio unitario sin IGV (o el final, si la compra es sin factura). */
  precio: number | null
  /** El precio como lo dio el proveedor, si lo dio con IGV: de él salen el importe y el IGV de la línea. */
  precioConIgv: number | null
  /** Para qué es la línea: la OT y la unidad, o PLANTA / ALMACÉN. */
  destino: string
}

export type CompraPdf = {
  /** null en las de antes de la serie OC-…-MW: salen «SIN NÚMERO», y su referencia no pasa por número. */
  numero: string | null
  referenciaProveedor: string | null
  /** Cuándo se emitió (ISO). */
  emitida: string
  entrega: string | null
  condicion: string
  dias: number
  divisa: 'PEN' | 'USD'
  conFactura: boolean
  motivo: string | null
  /** Gerencia la aprobó; las de antes de la regla no pasaron por aprobación. */
  aprobada: boolean
  /** Quién la emitió y quién la aprobó, con su nombre: lo que firma de verdad, no el área. */
  emitidaPor: string | null
  aprobadaPor: string | null
  /** Cuándo se aprobó (ISO). */
  aprobadaEn: string | null
  /** Va con el conductor: recojo en la tienda del proveedor. */
  recojo: boolean
  /** La compra un área administrativa para su oficina (migración 20261204420000): la recibe ella. */
  areaQueRecibe?: string | null
  /**
   * Para quién es la compra, por su código interno: OFICINA (lo de la oficina),
   * PRODUCCIÓN (PLANTA o una unidad) o AMBAS, si junta líneas de las dos.
   */
  para: 'PRODUCCION' | 'OFICINA' | 'AMBAS'
  /** Si lo de producción es para una unidad; si no, es para la planta. Solo cambia la nota de la OC del área. */
  paraUnaUnidad?: boolean
  /** Espera la aprobación de Gerencia: sale con la marca POR APROBAR y no se manda al proveedor. */
  porAprobar?: boolean
  proveedor: {
    nombre: string
    documento: string | null
    direccion: string | null
    direccionRecojo: string | null
    telefono: string | null
    contacto: string | null
  }
  /** La cuenta en la moneda de la compra. Null si no tiene, o si quien descarga no ve cuentas. */
  cuenta: { banco: string; titular: string; numero: string; moneda: string } | null
  /** Gerencia la anuló: el papel sale con la marca ANULADA en cada hoja, como evidencia. */
  anulacion?: { en: string; por: string | null; motivo: string } | null
}

const { azul: AZUL, rojo: ROJO, tinta: TINTA, suave: SUAVE, linea: LINEA, fondo: FONDO } = PALETA_DOCUMENTO

// El `lineHeight` va en cada estilo de texto y nunca en la página ni en nada del
// pie: el pie es `fixed`, y con un `lineHeight` heredado, en su caja o en sus
// textos, desaparece de la hoja sin avisar (pasó con la evaluación, 2026-10-01).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 42, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 8, color: TINTA },
  fila2: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  caja: { borderWidth: 0.75, borderColor: TINTA },
  cajaTitulo: {
    backgroundColor: FONDO,
    borderBottomWidth: 0.75,
    borderColor: TINTA,
    paddingHorizontal: 5,
    paddingVertical: 2.5,
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    textTransform: 'uppercase',
    lineHeight: 1.25,
  },
  cajaCuerpo: { paddingHorizontal: 5, paddingVertical: 3 },
  dato: { flexDirection: 'row', marginBottom: 1.5 },
  datoTitulo: { width: 92, fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  datoValor: { flex: 1, fontSize: 7.5, lineHeight: 1.3 },
  destacado: { fontSize: 10, fontFamily: 'Helvetica-Bold', lineHeight: 1.3, textTransform: 'uppercase', marginBottom: 2 },
  texto: { fontSize: 7.5, lineHeight: 1.35 },
  textoSuave: { fontSize: 7, lineHeight: 1.3, color: SUAVE },
  tabla: { borderWidth: 0.75, borderColor: TINTA },
  // La moneda va una vez, aquí, y no en una columna que repetía «SOLES» en cada fila.
  tablaTitulo: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: FONDO, borderBottomWidth: 0.75, borderColor: TINTA, paddingHorizontal: 5, paddingVertical: 2.5 },
  tablaTituloTexto: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.25 },
  filaCab: { flexDirection: 'row', backgroundColor: AZUL },
  fila: { flexDirection: 'row', borderTopWidth: 0.5, borderColor: LINEA },
  cab: { paddingHorizontal: 3, paddingVertical: 3, fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#ffffff', lineHeight: 1.2 },
  celda: { paddingHorizontal: 3, paddingVertical: 3, fontSize: 7.5, lineHeight: 1.3 },
  celdaSuave: { fontSize: 6.5, lineHeight: 1.25, color: SUAVE },
  aLaDerecha: { textAlign: 'right' },
  cItem: { width: '6%', textAlign: 'center' },
  cDesc: { width: '36%' },
  cCant: { width: '9%', textAlign: 'right' },
  cUm: { width: '7%', textAlign: 'center' },
  // El precio lleva hasta diez decimales (migración 20261203510000).
  cPrecio: { width: '13%', textAlign: 'right' },
  cTotal: { width: '12%', textAlign: 'right' },
  cDestino: { width: '17%', paddingLeft: 8 },
  totales: { alignSelf: 'flex-end', width: 200, marginTop: 6, borderWidth: 0.75, borderColor: TINTA },
  totalFila: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 5, paddingVertical: 2.5 },
  totalFinal: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 5, paddingVertical: 3, backgroundColor: FONDO, borderTopWidth: 0.75, borderColor: TINTA },
  totalRotulo: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  totalValor: { fontSize: 8, lineHeight: 1.3 },
  totalValorFinal: { fontSize: 9, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  firmas: { flexDirection: 'row', marginTop: 10, gap: 8 },
  firma: { flex: 1, borderWidth: 0.75, borderColor: TINTA, flexDirection: 'row' },
  firmaRotulo: { backgroundColor: FONDO, borderRightWidth: 0.75, borderColor: TINTA, paddingHorizontal: 5, paddingVertical: 4, fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.25 },
  firmaValor: { paddingHorizontal: 5, paddingVertical: 4, fontSize: 8, fontFamily: 'Helvetica-Bold', lineHeight: 1.25 },
  pie: { position: 'absolute', bottom: 14, left: 28, right: 28, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  // La marca de la anulada va `fixed` en cada hoja: sin `lineHeight`, como el pie.
  marca: { position: 'absolute', top: 360, left: 0, right: 0, textAlign: 'center', fontSize: 96, fontFamily: 'Helvetica-Bold', color: ROJO, opacity: 0.16, transform: 'rotate(-30deg)' },
  // «POR APROBAR» tiene once letras: a 96 se saldría de la hoja girada.
  marcaLarga: { fontSize: 64, top: 380 },
  anulada: { borderWidth: 1.25, borderColor: ROJO, paddingHorizontal: 6, paddingVertical: 4, marginBottom: 8 },
  // Para quién es la compra, en una franja propia bajo la cabecera: lo primero que se lee.
  para: { flexDirection: 'row', alignItems: 'center', borderWidth: 0.75, borderColor: TINTA, marginBottom: 8 },
  paraRotulo: { backgroundColor: FONDO, borderRightWidth: 0.75, borderColor: TINTA, paddingHorizontal: 5, paddingVertical: 4, fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.25 },
  paraValor: { paddingHorizontal: 6, paddingVertical: 3, fontSize: 10, fontFamily: 'Helvetica-Bold', color: AZUL, lineHeight: 1.25 },
  paraNota: { flex: 1, paddingRight: 6, fontSize: 7, color: SUAVE, textAlign: 'right', lineHeight: 1.25 },
  anuladaTitulo: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: ROJO, lineHeight: 1.3 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

function Dato({ titulo, valor }: { titulo: string; valor: string | null | undefined }) {
  return (
    <View style={s.dato}>
      <Text style={s.datoTitulo}>{titulo}</Text>
      <Text style={s.datoValor}>{valor?.trim() ? valor : '—'}</Text>
    </View>
  )
}

// `flex` solo para las cajas que van lado a lado: en la columna de la página, una
// caja con flex se estira hasta el pie.
function Caja({ titulo, children, flex }: { titulo: string; children: ReactNode; flex?: number }) {
  return (
    <View style={flex ? [s.caja, { flex }] : s.caja} wrap={false}>
      <Text style={s.cajaTitulo}>{titulo}</Text>
      <View style={s.cajaCuerpo}>{children}</View>
    </View>
  )
}

const nombreMoneda = (divisa: 'PEN' | 'USD') => (divisa === 'USD' ? 'DÓLARES' : 'SOLES')

/** Cierra la frase con un punto, sin duplicarlo cuando ya termina en uno («S.A.C.»). */
const conPunto = (frase: string) => (frase.trimEnd().endsWith('.') ? frase.trimEnd() : `${frase.trimEnd()}.`)

/** La línea como la cuenta la base: con su precio con IGV si se escribió así. */
function cuentaDe(l: LineaCompraPdf): LineaDeCompra {
  return { cantidad: l.cantidad, precio: l.precioConIgv ?? l.precio, conIgv: l.precioConIgv !== null }
}

/**
 * La orden de compra que se le manda al proveedor, con la forma de la OC-5572
 * que usa la empresa: datos del proveedor con su cuenta, condiciones de pago, a
 * quién facturar y adónde mandar la factura, la tabla con el destino de cada
 * línea, subtotal, IGV y total, el método de envío y quién la pidió y aprobó.
 * Sin factura no lleva IGV y pide el comprobante que sí va. `logo` es la imagen
 * ya leída; sin ella va el nombre en texto.
 */
export function DocumentoCompraMateriales({
  compra: c,
  lineas,
  logo,
  montos,
}: {
  compra: CompraPdf
  lineas: LineaCompraPdf[]
  logo: Buffer | null
  /**
   * Subtotal, IGV y total como los da la base (`montos_de_compras`), que es de
   * donde los leen Tesorería y Contabilidad. La anulada ya no tiene líneas
   * vivas: sin ellos, salen de las líneas que guardó, con la misma cuenta.
   */
  montos?: MontosDeCompra | null
}) {
  const { subtotal, igv, total } = montos ?? montosCompra(lineas.map(cuentaDe), c.conFactura)
  const pendiente = lineas.some((l) => l.precio === null)
  const pago = c.condicion === 'CREDITO' ? `CRÉDITO A ${c.dias} DÍAS` : 'CONTADO'
  const contacto = [c.proveedor.telefono, c.proveedor.contacto].filter(Boolean).join(' · ')
  // La anulada manda sobre la por aprobar: una compra anulada ya no espera a nadie.
  const marca = c.anulacion ? 'ANULADA' : c.porAprobar ? 'POR APROBAR' : null
  const area = c.areaQueRecibe?.trim() || null
  const para =
    c.para === 'OFICINA'
      ? area
        ? { valor: `OFICINA · ${area.toUpperCase()}`, nota: `Compra de ${area} para su oficina.` }
        : { valor: 'OFICINA', nota: 'Compra para la oficina, no para una unidad.' }
      : c.para === 'AMBAS'
        ? { valor: 'PRODUCCIÓN Y OFICINA', nota: 'Junta líneas del taller y de la oficina: ver el destino de cada una.' }
        : area
          ? { valor: 'PRODUCCIÓN', nota: `Compra de ${area} para ${c.paraUnaUnidad ? 'una unidad' : 'la planta'}; la recibe ${area}.` }
          : { valor: 'PRODUCCIÓN', nota: 'Compra para el taller: sus OT, la planta o el almacén.' }
  const observaciones = [
    c.referenciaProveedor && c.referenciaProveedor !== c.numero ? `Según su cotización ${c.referenciaProveedor}.` : null,
    c.motivo,
    c.conFactura
      ? `Emitir la factura a nombre de ${EMPRESA.razonSocial} y enviarla a los correos indicados${
          c.numero ? `, con el número ${c.numero}` : c.referenciaProveedor ? `, citando su cotización ${c.referenciaProveedor}` : ''
        }.`
      : 'Compra sin factura: entregar boleta, nota de venta o recibo junto con la mercadería.',
    pendiente ? 'Hay líneas con precio pendiente: el total es parcial.' : null,
  ].filter(Boolean)

  return (
    <Document title={`Orden de compra ${c.numero ?? 'sin número'}`} author={EMPRESA.razonSocial}>
      <Page size="A4" style={s.pagina}>
        {marca && (
          <Text style={marca === 'ANULADA' ? s.marca : [s.marca, s.marcaLarga]} fixed>
            {marca}
          </Text>
        )}
        <CabeceraDocumento logo={logo} titulo="ORDEN DE COMPRA" numero={`N°: ${c.numero ?? 'SIN NÚMERO'}`} lineas={[`FECHA DE EMISIÓN: ${fecha(c.emitida)}`]} />
        {c.anulacion && (
          <View style={s.anulada} wrap={false}>
            <Text style={s.anuladaTitulo}>
              {`ANULADA EL ${fecha(c.anulacion.en)}${c.anulacion.por ? ` POR ${c.anulacion.por}` : ''}: NO SE ATIENDE NI SE PAGA.`}
            </Text>
            <Text style={s.texto}>{`Motivo: ${conPunto(c.anulacion.motivo)}`}</Text>
          </View>
        )}
        {!c.anulacion && c.porAprobar && (
          <View style={s.anulada} wrap={false}>
            <Text style={s.anuladaTitulo}>POR APROBAR: GERENCIA AÚN NO APRUEBA ESTA ORDEN. NO ENVIAR AL PROVEEDOR.</Text>
            <Text style={s.texto}>Es una copia para revisar. La orden que va al proveedor se descarga cuando Gerencia la apruebe.</Text>
          </View>
        )}

        <View style={s.para} wrap={false}>
          <Text style={s.paraRotulo}>COMPRA PARA:</Text>
          <Text style={s.paraValor}>{para.valor}</Text>
          <Text style={s.paraNota}>{para.nota}</Text>
        </View>

        <View style={s.fila2}>
          <Caja titulo="Datos del proveedor" flex={3}>
            <Dato titulo="Proveedor:" valor={c.proveedor.nombre} />
            <Dato titulo={c.proveedor.documento?.startsWith('RUC') ? 'Ruc:' : 'Documento:'} valor={c.proveedor.documento?.replace(/^RUC\s+/, '')} />
            <Dato titulo="Dirección:" valor={c.proveedor.direccion ?? c.proveedor.direccionRecojo} />
            <Dato titulo="Número de contacto:" valor={contacto} />
            <Dato titulo="Banco:" valor={c.cuenta ? `${c.cuenta.banco} (${c.cuenta.moneda === 'USD' ? 'dólares' : 'soles'})` : null} />
            <Dato titulo="Titular de la cuenta:" valor={c.cuenta?.titular} />
            <Dato titulo="Nro de cuenta:" valor={c.cuenta?.numero} />
          </Caja>
          <View style={{ flex: 2, gap: 8 }}>
            <Caja titulo="Condiciones de pago" flex={1}>
              <Text style={s.destacado}>{pago}</Text>
              <Text style={s.texto}>Moneda: {nombreMoneda(c.divisa)}</Text>
              <Text style={s.texto}>{c.conFactura ? 'Con factura' : 'Sin factura: con boleta, nota de venta o recibo'}</Text>
            </Caja>
            <Caja titulo="Fecha de entrega" flex={1}>
              <Text style={s.destacado}>{c.entrega ? fecha(c.entrega) : 'POR COORDINAR'}</Text>
            </Caja>
          </View>
        </View>

        <View style={s.fila2}>
          <Caja titulo="Facturar a" flex={3}>
            <Text style={[s.texto, { fontFamily: 'Helvetica-Bold' }]}>{EMPRESA.razonSocial}</Text>
            <Dato titulo="Ruc:" valor={EMPRESA.ruc} />
            <Dato titulo="Dirección:" valor={EMPRESA.direccion} />
            <Dato titulo="Números de contacto:" valor={EMPRESA.telefonos} />
          </Caja>
          <Caja titulo={c.conFactura ? 'Enviar factura a' : 'Comprobante'} flex={2}>
            {c.conFactura ? (
              EMPRESA.correosFactura.map((correo) => (
                <Text key={correo} style={s.texto}>
                  {correo}
                </Text>
              ))
            ) : (
              <Text style={s.texto}>Sin factura. Entregar boleta, nota de venta o recibo junto con la mercadería.</Text>
            )}
          </Caja>
        </View>

        <View style={s.tabla}>
          <View style={s.tablaTitulo} wrap={false}>
            <Text style={s.tablaTituloTexto}>DETALLE DE LA COMPRA</Text>
            <Text style={s.tablaTituloTexto}>
              IMPORTES EN {nombreMoneda(c.divisa)}
              {c.conFactura ? ', SIN IGV' : ''}
            </Text>
          </View>
          <View style={s.filaCab} wrap={false}>
            <Text style={[s.cab, s.cItem]}>ITEM N°</Text>
            <Text style={[s.cab, s.cDesc]}>DESCRIPCIÓN</Text>
            <Text style={[s.cab, s.cCant]}>CANTIDAD</Text>
            <Text style={[s.cab, s.cUm]}>U.M</Text>
            <Text style={[s.cab, s.cPrecio]}>PRECIO</Text>
            <Text style={[s.cab, s.cTotal]}>TOTAL</Text>
            <Text style={[s.cab, s.cDestino]}>DESTINO</Text>
          </View>
          {lineas.map((l, i) => (
            <View key={l.id} style={s.fila} wrap={false}>
              <Text style={[s.celda, s.cItem]}>{i + 1}</Text>
              <View style={[s.celda, s.cDesc]}>
                <Text style={s.texto}>{l.material}</Text>
                {l.codigo ? <Text style={s.celdaSuave}>{l.codigo}</Text> : null}
              </View>
              <Text style={[s.celda, s.cCant]}>{cantidad(l.cantidad)}</Text>
              <Text style={[s.celda, s.cUm]}>{l.unidad}</Text>
              <View style={[s.celda, s.cPrecio]}>
                <Text style={s.aLaDerecha}>{l.precio === null ? 'Pendiente' : numeroDePrecio(l.precio)}</Text>
                {/* El proveedor lo cotizó con IGV: va debajo, para que reconozca su precio. */}
                {c.conFactura && l.precioConIgv !== null ? (
                  <Text style={[s.celdaSuave, s.aLaDerecha]}>{numeroDePrecio(l.precioConIgv)} con IGV</Text>
                ) : null}
              </View>
              <Text style={[s.celda, s.cTotal]}>{l.precio === null ? 'Pendiente' : numero(importeDeLinea(cuentaDe(l), c.conFactura), 2)}</Text>
              <Text style={[s.celda, s.cDestino]}>{l.destino}</Text>
            </View>
          ))}
        </View>

        <View style={s.totales} wrap={false}>
          {c.conFactura ? (
            <>
              <View style={s.totalFila}>
                <Text style={s.totalRotulo}>SUBTOTAL</Text>
                <Text style={s.totalValor}>{moneda(subtotal, c.divisa)}</Text>
              </View>
              <View style={s.totalFila}>
                <Text style={s.totalRotulo}>IGV 18%</Text>
                <Text style={s.totalValor}>{moneda(igv, c.divisa)}</Text>
              </View>
              <View style={s.totalFinal}>
                <Text style={s.totalRotulo}>{pendiente ? 'TOTAL PARCIAL INCL IGV' : 'TOTAL INCL IGV'}</Text>
                <Text style={s.totalValorFinal}>{moneda(total, c.divisa)}</Text>
              </View>
            </>
          ) : (
            <View style={[s.totalFinal, { borderTopWidth: 0 }]}>
              <Text style={s.totalRotulo}>{pendiente ? 'TOTAL PARCIAL' : 'TOTAL'}</Text>
              <Text style={s.totalValorFinal}>{moneda(total, c.divisa)}</Text>
            </View>
          )}
        </View>

        <View style={[s.fila2, { marginTop: 10 }]}>
          <Caja titulo="Método de envío" flex={1}>
            <Text style={s.destacado}>{c.recojo ? 'RECOJO DE TIENDA' : 'POR COORDINAR'}</Text>
          </Caja>
          <Caja titulo="Condiciones de envío" flex={2}>
            <Text style={s.texto}>
              {c.recojo
                ? conPunto(`Lo recoge el conductor de ${EMPRESA.razonSocial}${c.proveedor.direccionRecojo ?? c.proveedor.direccion ? ` en ${c.proveedor.direccionRecojo ?? c.proveedor.direccion}` : ''}`)
                : c.areaQueRecibe
                  ? `Se entrega en la oficina de ${c.areaQueRecibe}, que la recibe.`
                  : 'Logística coordina la entrega con el proveedor.'}
            </Text>
          </Caja>
        </View>

        <Caja titulo="Observaciones / instrucciones">
          {observaciones.map((o, i) => (
            <Text key={i} style={s.texto}>
              {o}
            </Text>
          ))}
        </Caja>

        <View style={s.firmas} wrap={false}>
          <View style={s.firma}>
            <Text style={s.firmaRotulo}>SOLICITADO POR:</Text>
            <Text style={s.firmaValor}>{c.emitidaPor ?? 'LOGÍSTICA'}</Text>
          </View>
          <View style={s.firma}>
            <Text style={s.firmaRotulo}>APROBADO POR:</Text>
            <Text style={s.firmaValor}>
              {c.porAprobar
                ? 'PENDIENTE DE GERENCIA'
                : c.aprobada
                  ? `${c.aprobadaPor ?? 'GERENCIA'}${c.aprobadaEn ? ` · ${fecha(c.aprobadaEn)}` : ''}`
                  : 'SIN APROBACIÓN REQUERIDA'}
            </Text>
          </View>
        </View>

        <View style={s.pie} fixed>
          <Text style={s.pieTexto}>
            {`Si tiene problemas o consultas relacionados a esta orden de compra comunicarse con ${EMPRESA.consultas.area} - ${EMPRESA.consultas.telefono} - ${EMPRESA.consultas.correo}`}
          </Text>
          <Text style={s.pieTexto} render={({ pageNumber, totalPages }) => `${c.numero ?? 'OC sin número'}${marca === 'POR APROBAR' ? ' · POR APROBAR – NO ENVIAR AL PROVEEDOR' : marca ? ` · ${marca}` : ''} · página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
