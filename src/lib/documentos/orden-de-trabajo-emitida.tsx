import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * La OT que Administración crea en el sistema (migración 20261217100000; plan
 * de las OT en el sistema, entrega 1, 2026-12-15): el papel de siempre, armado
 * con los datos de la carga. Es el «PDF de la orden» que leen Diseño, los
 * supervisores y el visor de la OT, como el que antes se subía.
 *
 * No lleva precio ni forma de pago: la ve la planta. La cotización se nombra
 * solo por su número.
 */
export type OtEmitida = {
  numero: string
  /** La fecha de emisión, ya escrita: «15/12/2026». */
  emitida: string
  /** Quién la emitió, con su nombre, y su puesto. */
  emitidaPor: string
  cliente: { razonSocial: string; documento: string | null }
  cotizacion: string | null
  /** «Unidad 2 de 3» en la cotización de varias; `null` en la de una. */
  unidadDeLaCotizacion: string | null
  carroceria: string
  /** Semirremolque o carrocería montada; `null` en la OT sin cotización, que no lo pregunta. */
  tipoUnidad: string | null
  codigoInterno: string | null
  marcaModelo: string | null
  fechaEntrega: string | null
  /**
   * La OT sin cotización (garantía, reparación, trabajo directo; parte 3 de la
   * entrega 1): qué trabajo es, sobre qué unidad y qué se pidió. `null` o
   * ausente en la de una cotización.
   */
  trabajo?: { tipo: string; placa: string | null; descripcion: string; especificaciones: string | null } | null
  ficha: { seccion: string; lineas: { etiqueta: string | null; detalle: string }[] }[]
  accesorios: { cantidad: string; unidad: string; descripcion: string; incluye: boolean }[]
  /**
   * La corrección de la ficha (parte 2 de la entrega 1): la versión 2 en
   * adelante dice cuál es, cuándo y por qué se corrigió. `null` en la primera.
   */
  version?: { numero: number; corregida: string; corregidaPor: string; motivo: string } | null
}

const { azul: AZUL, tinta: TINTA, suave: SUAVE, linea: LINEA, lineaSuave: LINEA_SUAVE, fondo: FONDO, firma: FIRMA } = PALETA_DOCUMENTO

// El `lineHeight` va en cada texto y nunca en la página ni en lo `fixed`: con
// uno heredado, el pie desaparece sin avisar (skill `diseno` › PDF).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 46, paddingHorizontal: 32, fontFamily: 'Helvetica', fontSize: 8.5, color: TINTA },
  bloques: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  bloque: { width: '50%', paddingHorizontal: 6, marginBottom: 10 },
  titulo: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: AZUL, borderBottomWidth: 0.75, borderColor: AZUL, paddingBottom: 2, marginBottom: 3, lineHeight: 1.3 },
  par: { flexDirection: 'row', paddingVertical: 1.5 },
  rotulo: { width: '40%', fontSize: 7.5, color: SUAVE, lineHeight: 1.35 },
  dato: { width: '60%', fontSize: 8.5, lineHeight: 1.35 },
  datoFuerte: { width: '60%', fontSize: 8.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.35 },
  apartado: { marginTop: 4, marginBottom: 8 },
  seccion: { marginTop: 5 },
  seccionTitulo: { fontSize: 7.8, fontFamily: 'Helvetica-Bold', backgroundColor: FONDO, paddingHorizontal: 4, paddingVertical: 2.5, lineHeight: 1.3 },
  lineaFicha: { flexDirection: 'row', paddingVertical: 2, paddingHorizontal: 4, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  etiqueta: { width: 110, fontSize: 7.8, fontFamily: 'Helvetica-Bold', lineHeight: 1.35, paddingRight: 6 },
  detalle: { flex: 1, fontSize: 8, lineHeight: 1.35 },
  cabeza: { flexDirection: 'row', backgroundColor: AZUL, paddingVertical: 4 },
  cabezaTexto: { color: '#ffffff', fontSize: 7, fontFamily: 'Helvetica-Bold', paddingHorizontal: 4 },
  fila: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  filaPar: { backgroundColor: FONDO },
  celda: { fontSize: 8, paddingHorizontal: 4, lineHeight: 1.3 },
  noIncluye: { fontSize: 8, paddingHorizontal: 4, lineHeight: 1.3, color: SUAVE },
  nota: { marginTop: 4, fontSize: 7.5, color: SUAVE, lineHeight: 1.35 },
  trabajo: { marginTop: 3, fontSize: 8.5, lineHeight: 1.4 },
  trabajoRotulo: { marginTop: 6, fontSize: 7.5, color: SUAVE, lineHeight: 1.35 },
  firmas: { flexDirection: 'row', gap: 18, marginTop: 28 },
  firma: { flex: 1, borderTopWidth: 0.75, borderColor: FIRMA, paddingTop: 4 },
  firmaPuesto: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.3 },
  firmaNombre: { fontSize: 7, color: SUAVE, textAlign: 'center', lineHeight: 1.3 },
  pie: { position: 'absolute', bottom: 14, left: 32, right: 32, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

const MAYUSCULAS = (t: string) => t.toLocaleUpperCase('es-PE')

function Titulo({ children }: { children: string }) {
  return <Text style={s.titulo}>{MAYUSCULAS(children)}</Text>
}

function Par({ rotulo, dato, fuerte = false }: { rotulo: string; dato: string; fuerte?: boolean }) {
  return (
    <View style={s.par}>
      <Text style={s.rotulo}>{rotulo}</Text>
      <Text style={fuerte ? s.datoFuerte : s.dato}>{dato}</Text>
    </View>
  )
}

// La descripción toma lo que sobra; la cantidad, la unidad y si incluye, lo justo.
const ANCHOS = [24, 40, 46, 0, 62]
const ancho = (i: number) => (ANCHOS[i] ? { width: ANCHOS[i] } : { flex: 1 })

// Lo que entra en el detalle de una línea de la ficha (`ponerEn` en la ficha editable).
const LARGO_DE_UNA_LINEA = 2000

export function DocumentoOtEmitida({ ot, logo }: { ot: OtEmitida; logo: Buffer | null }) {
  // La OT sin cotización cuya ficha se dejó en blanco lleva en ella la
  // descripción del trabajo: ya está en «Trabajo a realizar», y no se imprime dos veces.
  const linea = ot.ficha.length === 1 && ot.ficha[0].lineas.length === 1 ? ot.ficha[0].lineas[0] : null
  // Una descripción más larga que una línea de la ficha (2 000 letras) entra en ella recortada: sigue siendo la misma.
  // Se compara con el mismo recorte, y sin espacios al borde: si la letra 2 000 era un espacio, la línea quedó de 1 999.
  const descripcion = ot.trabajo?.descripcion.trim() ?? ''
  const detalle = linea && !linea.etiqueta ? linea.detalle.trim() : null
  const fichaEsLaDescripcion = Boolean(ot.trabajo && detalle && detalle === descripcion.slice(0, LARGO_DE_UNA_LINEA).trim())
  return (
    <Document title={`Orden de trabajo ${ot.numero}`} author={EMPRESA.razonSocial} creator="Metal Work">
      <Page size="A4" style={s.pagina}>
        <CabeceraDocumento
          logo={logo}
          titulo="ORDEN DE TRABAJO"
          numero={`N.º ${ot.numero}`}
          lineas={[
            `Emitida el ${ot.emitida}`,
            ...(ot.version ? [`Versión ${ot.version.numero} · corregida el ${ot.version.corregida}`] : []),
            ot.cotizacion ? `Cotización ${ot.cotizacion}` : 'Sin cotización',
          ]}
        />

        <View style={s.bloques}>
          <View style={s.bloque} wrap={false}>
            <Titulo>Cliente</Titulo>
            <Par rotulo="Razón social" dato={MAYUSCULAS(ot.cliente.razonSocial)} fuerte />
            <Par rotulo="RUC o documento" dato={ot.cliente.documento ?? '—'} />
            {ot.cotizacion ? <Par rotulo="Cotización" dato={ot.cotizacion} /> : null}
            {ot.unidadDeLaCotizacion ? <Par rotulo="De la cotización" dato={ot.unidadDeLaCotizacion} /> : null}
          </View>
          <View style={s.bloque} wrap={false}>
            <Titulo>Unidad</Titulo>
            <Par rotulo="Carrocería" dato={MAYUSCULAS(ot.carroceria)} fuerte />
            {ot.tipoUnidad ? <Par rotulo="Tipo" dato={ot.tipoUnidad} /> : null}
            {ot.trabajo ? <Par rotulo="Placa" dato={ot.trabajo.placa ?? '—'} /> : null}
            <Par rotulo="Código interno" dato={ot.codigoInterno ?? '—'} fuerte={Boolean(ot.codigoInterno)} />
            <Par rotulo="Marca y modelo" dato={ot.marcaModelo ?? '—'} />
            <Par rotulo="Entrega al cliente" dato={ot.fechaEntrega ?? 'Por definir'} />
          </View>
        </View>

        {ot.trabajo && (
          <View style={s.apartado}>
            {/* El título va con el tipo de trabajo; el texto, que puede ser largo, sí pasa de página. */}
            <View wrap={false}>
              <Titulo>Trabajo a realizar</Titulo>
              <Par rotulo="Tipo de trabajo" dato={MAYUSCULAS(ot.trabajo.tipo)} fuerte />
            </View>
            <Text style={s.trabajo}>{ot.trabajo.descripcion}</Text>
            {ot.trabajo.especificaciones ? (
              <>
                {/* Con su rótulo: sin él se leían como la continuación de la descripción. */}
                <Text style={s.trabajoRotulo}>Especificaciones técnicas</Text>
                <Text style={s.trabajo}>{ot.trabajo.especificaciones}</Text>
              </>
            ) : null}
          </View>
        )}

        {!fichaEsLaDescripcion && (
          <View style={s.apartado}>
            <Titulo>Ficha técnica</Titulo>
            {ot.ficha.map((sec, i) => (
              <View key={`${sec.seccion}-${i}`} style={s.seccion}>
                {/* El título no se queda solo al pie de la página: va con su primera línea. */}
                <View wrap={false}>
                  <Text style={s.seccionTitulo}>{MAYUSCULAS(sec.seccion)}</Text>
                  {sec.lineas.slice(0, 1).map((l, j) => (
                    <LineaFicha key={j} etiqueta={l.etiqueta} detalle={l.detalle} />
                  ))}
                </View>
                {sec.lineas.slice(1).map((l, j) => (
                  <LineaFicha key={j} etiqueta={l.etiqueta} detalle={l.detalle} />
                ))}
              </View>
            ))}
          </View>
        )}

        <View style={s.apartado}>
          <Titulo>Accesorios</Titulo>
          {ot.accesorios.length > 0 ? (
            <View>
              <View style={s.cabeza} fixed>
                {['N.º', 'Cant.', 'Unidad', 'Descripción', 'Incluye'].map((c, i) => (
                  <Text key={c} style={[s.cabezaTexto, ancho(i)]}>{MAYUSCULAS(c)}</Text>
                ))}
              </View>
              {ot.accesorios.map((a, i) => (
                <View key={i} style={i % 2 === 1 ? [s.fila, s.filaPar] : s.fila} wrap={false}>
                  <Text style={[s.celda, ancho(0)]}>{String(i + 1)}</Text>
                  <Text style={[s.celda, ancho(1)]}>{a.cantidad}</Text>
                  <Text style={[s.celda, ancho(2)]}>{a.unidad}</Text>
                  <Text style={[a.incluye ? s.celda : s.noIncluye, ancho(3)]}>{a.descripcion}</Text>
                  <Text style={[a.incluye ? s.celda : s.noIncluye, ancho(4)]}>{a.incluye ? 'SÍ' : 'NO INCLUYE'}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={s.nota}>Esta OT no lleva accesorios.</Text>
          )}
        </View>

        {ot.version && (
          <View style={s.apartado} wrap={false}>
            <Titulo>{`Versión ${ot.version.numero}`}</Titulo>
            <Text style={s.nota}>{`Corregida el ${ot.version.corregida} por ${ot.version.corregidaPor}. Motivo: ${ot.version.motivo}`}</Text>
            <Text style={s.nota}>Reemplaza a las versiones anteriores de esta OT.</Text>
          </View>
        )}

        <View style={s.firmas} wrap={false}>
          <View style={s.firma}>
            <Text style={s.firmaPuesto}>EMITIDA POR</Text>
            <Text style={s.firmaNombre}>{ot.emitidaPor}</Text>
          </View>
          <View style={s.firma}>
            <Text style={s.firmaPuesto}>DISEÑO E INGENIERÍA</Text>
            <Text style={s.firmaNombre}>Recibí conforme</Text>
          </View>
          <View style={s.firma}>
            <Text style={s.firmaPuesto}>PRODUCCIÓN</Text>
            <Text style={s.firmaNombre}>Recibí conforme</Text>
          </View>
        </View>

        <View style={s.pie} fixed>
          <Text
            style={s.pieTexto}
            render={({ pageNumber, totalPages }) => `${EMPRESA.razonSocial} · Orden de trabajo ${ot.numero}${ot.version ? ` · versión ${ot.version.numero}` : ''} · Emitida en el sistema · Página ${pageNumber} de ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  )
}

function LineaFicha({ etiqueta, detalle }: { etiqueta: string | null; detalle: string }) {
  return (
    <View style={s.lineaFicha} wrap={false}>
      {etiqueta ? <Text style={s.etiqueta}>{etiqueta}</Text> : null}
      <Text style={s.detalle}>{detalle}</Text>
    </View>
  )
}

