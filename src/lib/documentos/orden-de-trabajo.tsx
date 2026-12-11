import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import type { DocumentoOt } from '@/lib/datos/documento-ot'
import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * La OT en PDF, con el logo de la empresa (observaciones de Administración,
 * pedido 6, 2026-12-10): sus datos en bloques de rótulo y dato, el trabajo a
 * realizar y las etapas. Lo mismo que el Word y el Excel (`DocumentoOt`).
 */

const { azul: AZUL, tinta: TINTA, suave: SUAVE, linea: LINEA, lineaSuave: LINEA_SUAVE, fondo: FONDO } = PALETA_DOCUMENTO

// El `lineHeight` va en cada texto y nunca en la página ni en lo `fixed`: con
// uno heredado, el pie desaparece sin avisar (skill `diseno` › PDF).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 46, paddingHorizontal: 32, fontFamily: 'Helvetica', fontSize: 8.5, color: TINTA },
  bloques: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  bloque: { width: '50%', paddingHorizontal: 6, marginBottom: 10 },
  tituloBloque: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: AZUL, borderBottomWidth: 0.75, borderColor: AZUL, paddingBottom: 2, marginBottom: 3, lineHeight: 1.3 },
  par: { flexDirection: 'row', paddingVertical: 1.5 },
  rotulo: { width: '42%', fontSize: 7.5, color: SUAVE, lineHeight: 1.35 },
  dato: { width: '58%', fontSize: 8.5, lineHeight: 1.35 },
  texto: { marginBottom: 8 },
  parrafo: { fontSize: 8.5, lineHeight: 1.4 },
  tabla: { marginTop: 2, borderTopWidth: 0.75, borderColor: TINTA },
  cabeza: { flexDirection: 'row', backgroundColor: AZUL, paddingVertical: 4 },
  cabezaTexto: { color: '#ffffff', fontSize: 7, fontFamily: 'Helvetica-Bold', paddingHorizontal: 4 },
  fila: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  filaPar: { backgroundColor: FONDO },
  celda: { fontSize: 8, paddingHorizontal: 4, lineHeight: 1.3 },
  nota: { marginTop: 4, fontSize: 7.5, color: SUAVE, lineHeight: 1.35 },
  pie: { position: 'absolute', bottom: 14, left: 32, right: 32, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

// El nombre de la etapa toma lo que sobra; las fechas y el avance, lo justo.
const ANCHOS = [22, 0, 70, 54, 54, 54, 54, 40]
const ancho = (i: number) => (ANCHOS[i] ? { width: ANCHOS[i] } : { flex: 1 })

function Titulo({ children }: { children: string }) {
  return <Text style={s.tituloBloque}>{children.toLocaleUpperCase('es-PE')}</Text>
}

export function DocumentoOrdenDeTrabajo({ ot, logo, generado, generadoPor }: { ot: DocumentoOt; logo: Buffer | null; generado: string; generadoPor: string }) {
  return (
    <Document title={`Orden de trabajo ${ot.numero}`} author={EMPRESA.razonSocial} creator="Metal Work">
      <Page size="A4" style={s.pagina}>
        <CabeceraDocumento
          logo={logo}
          titulo="ORDEN DE TRABAJO"
          numero={`N.º ${ot.numero}`}
          lineas={[`Registrada el ${ot.emitida}`, `Estado: ${ot.estado}`, `Generada el ${generado} por ${generadoPor}`]}
        />

        <View style={s.bloques}>
          {ot.secciones.map((sec) => (
            <View key={sec.titulo} style={s.bloque} wrap={false}>
              <Titulo>{sec.titulo}</Titulo>
              {sec.filas.map(([rotulo, dato]) => (
                <View key={rotulo} style={s.par}>
                  <Text style={s.rotulo}>{rotulo}</Text>
                  <Text style={s.dato}>{dato}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        {ot.textos.map((t) => (
          <View key={t.titulo} style={s.texto}>
            <Titulo>{t.titulo}</Titulo>
            <Text style={s.parrafo}>{t.valor}</Text>
          </View>
        ))}

        <View>
          <Titulo>Etapas</Titulo>
          {ot.etapas.filas.length > 0 ? (
            <View style={s.tabla}>
              <View style={s.cabeza} fixed>
                {ot.etapas.columnas.map((c, i) => (
                  <Text key={c} style={[s.cabezaTexto, ancho(i)]}>{c.toLocaleUpperCase('es-PE')}</Text>
                ))}
              </View>
              {ot.etapas.filas.map((f, i) => (
                <View key={i} style={i % 2 === 1 ? [s.fila, s.filaPar] : s.fila} wrap={false}>
                  {f.map((c, j) => <Text key={j} style={[s.celda, ancho(j)]}>{c}</Text>)}
                </View>
              ))}
            </View>
          ) : (
            <Text style={s.nota}>{ot.etapas.nota ?? 'Diseño todavía no definió las etapas de esta orden.'}</Text>
          )}
          {ot.etapas.filas.length > 0 && ot.etapas.nota ? <Text style={s.nota}>{ot.etapas.nota}</Text> : null}
        </View>

        <View style={s.pie} fixed>
          <Text style={s.pieTexto} render={({ pageNumber, totalPages }) => `${EMPRESA.razonSocial} · Orden de trabajo ${ot.numero} · Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
