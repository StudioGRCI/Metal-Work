import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'

/**
 * La base de los reportes en PDF que pidió Administración (observaciones,
 * entrega 1, 2026-12-10): la cabecera de la empresa con el logo, qué reporte es
 * y de qué periodo, y una tabla que se parte en hojas con su cabecera repetida.
 * Cada módulo da las columnas y las filas ya escritas como se leen.
 */

const { azul: AZUL, tinta: TINTA, suave: SUAVE, linea: LINEA, lineaSuave: LINEA_SUAVE, fondo: FONDO } = PALETA_DOCUMENTO

export type ColumnaDePdf = {
  titulo: string
  /** Puntos fijos; sin él la columna toma lo que sobra (`peso`). */
  ancho?: number
  peso?: number
  derecha?: boolean
  negrita?: boolean
}

/** Una fila: el texto de cada celda, y lo que va debajo en letra suave. */
export type FilaDePdf = { celdas: string[]; detalle?: string[] }

export type ReportePdf = {
  /** En mayúsculas: «REPORTE DE COTIZACIONES». */
  titulo: string
  periodo: string
  detalle: string[]
  columnas: ColumnaDePdf[]
  filas: FilaDePdf[]
  totales?: string[]
  vacio: string
  /** Lo que se aclara al pie de cada hoja. */
  nota?: string
  generado: string
  generadoPor: string
  apaisado?: boolean
  /**
   * Lo de debajo de cada fila va a lo ancho de la fila y no bajo la primera
   * columna: para un detalle largo (los recibos de un subcontrato), que bajo
   * una columna de 58 pt se volvía una tira de una palabra por renglón.
   */
  detalleALoAncho?: boolean
}

// El `lineHeight` va en cada texto y nunca en la página ni en lo `fixed`: con
// uno heredado, el pie desaparece sin avisar (skill `diseno` › PDF).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 46, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 8, color: TINTA },
  tabla: { borderTopWidth: 0.75, borderColor: TINTA },
  cabeza: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: AZUL, paddingVertical: 4 },
  cabezaTexto: { color: '#ffffff', fontSize: 7, fontFamily: 'Helvetica-Bold', paddingHorizontal: 4 },
  fila: { flexDirection: 'row', paddingVertical: 3.5, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  filaConDetalle: { paddingVertical: 3.5, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  filaCeldas: { flexDirection: 'row' },
  detalleAncho: { fontSize: 7, color: SUAVE, lineHeight: 1.3, paddingHorizontal: 4, paddingTop: 2 },
  filaPar: { backgroundColor: FONDO },
  celda: { paddingHorizontal: 4 },
  texto: { fontSize: 8, lineHeight: 1.3 },
  negrita: { fontFamily: 'Helvetica-Bold' },
  detalle: { fontSize: 7, color: SUAVE, lineHeight: 1.3 },
  vacio: { paddingVertical: 12, fontSize: 8.5, color: SUAVE, textAlign: 'center', lineHeight: 1.3 },
  totales: { marginTop: 6, paddingTop: 4, borderTopWidth: 0.75, borderColor: TINTA },
  total: { fontSize: 8, fontFamily: 'Helvetica-Bold', lineHeight: 1.4 },
  pie: { position: 'absolute', bottom: 14, left: 28, right: 28, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

function anchoDe(c: ColumnaDePdf) {
  return c.ancho ? { width: c.ancho } : { flex: c.peso ?? 1 }
}

export function DocumentoReporte({ logo, r }: { logo: Buffer | null; r: ReportePdf }) {
  return (
    <Document title={`${r.titulo} · ${r.periodo}`} author={EMPRESA.razonSocial} creator="Metal Work">
      <PaginaReporte logo={logo} r={r} />
    </Document>
  )
}

/**
 * Varios reportes en un mismo PDF, cada uno desde una hoja nueva con su
 * cabecera (el reporte trimestral de PRODUCE: fabricación y montaje).
 */
export function DocumentoReportes({ logo, titulo, reportes }: { logo: Buffer | null; titulo: string; reportes: ReportePdf[] }) {
  return (
    <Document title={titulo} author={EMPRESA.razonSocial} creator="Metal Work">
      {reportes.map((r) => (
        <PaginaReporte key={r.titulo} logo={logo} r={r} />
      ))}
    </Document>
  )
}

function PaginaReporte({ logo, r }: { logo: Buffer | null; r: ReportePdf }) {
  return (
    <Page size="A4" orientation={r.apaisado ? 'landscape' : 'portrait'} style={s.pagina}>
      <CabeceraDocumento
        logo={logo}
        titulo={r.titulo}
        numero={r.periodo.toLocaleUpperCase('es-PE')}
        lineas={[...r.detalle, `Generado el ${r.generado}`, `por ${r.generadoPor}`]}
      />

      <View style={s.tabla}>
        <View style={s.cabeza} fixed>
          {r.columnas.map((c) => (
            <Text key={c.titulo} style={[s.cabezaTexto, anchoDe(c), c.derecha ? { textAlign: 'right' } : {}]}>
              {c.titulo.toLocaleUpperCase('es-PE')}
            </Text>
          ))}
        </View>
        {r.filas.length === 0 ? (
          <Text style={s.vacio}>{r.vacio}</Text>
        ) : (
          r.filas.map((f, i) => {
            const ultima = i === r.filas.length - 1
            const minimo = ultima && r.totales?.length ? 28 : undefined
            if (r.detalleALoAncho) {
              return (
                <View key={i} style={i % 2 === 1 ? [s.filaConDetalle, s.filaPar] : s.filaConDetalle} wrap={false} minPresenceAhead={minimo}>
                  <View style={s.filaCeldas}>
                    {r.columnas.map((c, j) => (
                      <View key={c.titulo} style={[s.celda, anchoDe(c)]}>
                        <Text style={[s.texto, c.negrita ? s.negrita : {}, c.derecha ? { textAlign: 'right' } : {}]}>{f.celdas[j] || '—'}</Text>
                      </View>
                    ))}
                  </View>
                  {f.detalle?.length ? <Text style={s.detalleAncho}>{f.detalle.join(' · ')}</Text> : null}
                </View>
              )
            }
            return (
              // La última fila se lleva los totales a la hoja siguiente si no caben juntos.
              <View key={i} style={i % 2 === 1 ? [s.fila, s.filaPar] : s.fila} wrap={false} minPresenceAhead={minimo}>
                {r.columnas.map((c, j) => (
                  <View key={c.titulo} style={[s.celda, anchoDe(c)]}>
                    <Text style={[s.texto, c.negrita ? s.negrita : {}, c.derecha ? { textAlign: 'right' } : {}]}>{f.celdas[j] || '—'}</Text>
                    {j === 0 && f.detalle?.length ? <Text style={s.detalle}>{f.detalle.join(' · ')}</Text> : null}
                  </View>
                ))}
              </View>
            )
          })
        )}
        {r.filas.length > 0 && r.totales?.length ? (
          <View style={s.totales} wrap={false}>
            {r.totales.map((t) => <Text key={t} style={s.total}>{t}</Text>)}
          </View>
        ) : null}
      </View>

      <View style={s.pie} fixed>
        {r.nota ? <Text style={s.pieTexto}>{r.nota}</Text> : null}
        <Text style={s.pieTexto} render={({ pageNumber, totalPages }) => `${EMPRESA.razonSocial} · ${r.titulo} · ${r.periodo} · Página ${pageNumber} de ${totalPages}`} />
      </View>
    </Page>
  )
}
