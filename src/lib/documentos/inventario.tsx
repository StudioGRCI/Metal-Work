import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'
import { cantidad } from '@/lib/format'

/** Un material como sale en el PDF del inventario: sin precios. */
export type MaterialDeInventarioPdf = {
  codigo: string
  descripcion: string
  unidad: string
  subfamilia: string | null
  existencia: number
  libre: number
  separado: number
  codigos: string[]
  stockMinimo: number | null
}

export type InventarioPdf = {
  /** La familia y su subfamilia, ya en mayúsculas. */
  familia: string
  /** El filtro y la búsqueda, si los hay. */
  detalle: string[]
  /** Con la familia entera, cada fila dice su subfamilia; con una elegida, sobra. */
  conSubfamilia: boolean
  generado: string
  generadoPor: string
  materiales: MaterialDeInventarioPdf[]
}

const { azul: AZUL, rojo: ROJO, tinta: TINTA, suave: SUAVE, linea: LINEA, lineaSuave: LINEA_SUAVE, fondo: FONDO } = PALETA_DOCUMENTO

const ANCHO_CODIGO = 100
const ANCHO_UM = 34
const ANCHO_NUMERO = 52

// El `lineHeight` va en cada estilo de texto y nunca en la página ni en nada
// `fixed` (la cabecera de la tabla que se repite y el pie): con uno heredado o
// propio, el pie desaparece de la hoja sin avisar (skill `diseno` › PDF).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 46, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 8, color: TINTA },
  tabla: { borderTopWidth: 0.75, borderColor: TINTA },
  // En dos renglones lo que no cabe en su columna: partido por la mitad salía «EN AL-MACÉN».
  cabeza: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: AZUL, paddingVertical: 4 },
  cabezaTexto: { color: '#ffffff', fontSize: 7, fontFamily: 'Helvetica-Bold', paddingHorizontal: 4 },
  fila: { flexDirection: 'row', paddingVertical: 3.5, borderBottomWidth: 0.5, borderColor: LINEA_SUAVE },
  filaPar: { backgroundColor: FONDO },
  celda: { paddingHorizontal: 4, fontSize: 8, lineHeight: 1.3 },
  // Ancho para el código más largo del catálogo (23 letras, «CI-PR-G8-HX-00010-F0433»): no se parte.
  codigo: { width: ANCHO_CODIGO, fontSize: 7, color: SUAVE, lineHeight: 1.3 },
  material: { flex: 1 },
  materialNombre: { fontSize: 8, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  materialDetalle: { fontSize: 7, color: SUAVE, lineHeight: 1.3 },
  // Lo dice con palabras: el rojo solo no se ve impreso en blanco y negro ni en la miniatura de WhatsApp.
  marcaBajo: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: TINTA, lineHeight: 1.3 },
  um: { width: ANCHO_UM },
  numero: { width: ANCHO_NUMERO, textAlign: 'right' },
  numeroFuerte: { width: ANCHO_NUMERO, textAlign: 'right', fontFamily: 'Helvetica-Bold' },
  bajo: { color: ROJO, fontFamily: 'Helvetica-Bold' },
  vacio: { paddingVertical: 12, fontSize: 8.5, color: SUAVE, textAlign: 'center', lineHeight: 1.3 },
  total: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 4, borderTopWidth: 0.75, borderColor: TINTA },
  totalTexto: { fontSize: 8, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  nota: { fontSize: 7, color: SUAVE, lineHeight: 1.3 },
  pie: { position: 'absolute', bottom: 14, left: 28, right: 28, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

const ANCHOS = { codigo: ANCHO_CODIGO, um: ANCHO_UM, numero: ANCHO_NUMERO }

/**
 * El inventario de una familia en PDF, para enviarlo por WhatsApp o correo
 * (entrega 3 del plan del 2026-12-09): lo que muestra la pantalla con el mismo
 * filtro y en el mismo orden, sin precios, con quién lo generó y cuándo.
 */
export function DocumentoInventario({ logo, inv }: { logo: Buffer | null; inv: InventarioPdf }) {
  const bajoMinimo = inv.materiales.filter((m) => m.stockMinimo !== null && m.existencia < m.stockMinimo).length
  return (
    <Document title={`Inventario de almacén · ${inv.familia}`} author={EMPRESA.razonSocial} creator="Metal Work">
      <Page size="A4" style={s.pagina}>
        <CabeceraDocumento
          logo={logo}
          titulo="INVENTARIO DE ALMACÉN"
          numero={inv.familia}
          lineas={[...inv.detalle, `Generado el ${inv.generado}`, `por ${inv.generadoPor}`]}
        />

        <View style={s.tabla}>
          <View style={s.cabeza} fixed>
            <Text style={[s.cabezaTexto, { width: ANCHOS.codigo }]}>CÓDIGO</Text>
            <Text style={[s.cabezaTexto, { flex: 1 }]}>MATERIAL</Text>
            <Text style={[s.cabezaTexto, { width: ANCHOS.um }]}>U. M.</Text>
            <Text style={[s.cabezaTexto, { width: ANCHOS.numero, textAlign: 'right' }]}>{'EN\nALMACÉN'}</Text>
            <Text style={[s.cabezaTexto, { width: ANCHOS.numero, textAlign: 'right' }]}>LIBRE</Text>
            <Text style={[s.cabezaTexto, { width: ANCHOS.numero, textAlign: 'right' }]}>{'DE\nCÓDIGOS'}</Text>
            <Text style={[s.cabezaTexto, { width: ANCHOS.numero, textAlign: 'right' }]}>MÍNIMO</Text>
          </View>
          {inv.materiales.length === 0 ? (
            <Text style={s.vacio}>Ningún material con este filtro.</Text>
          ) : (
            inv.materiales.map((m, i) => {
              const bajo = m.stockMinimo !== null && m.existencia < m.stockMinimo
              const detalle = [inv.conSubfamilia ? (m.subfamilia ?? 'Sin subfamilia') : null, m.codigos.length ? `Separado para ${m.codigos.join(', ')}` : null].filter(Boolean).join(' · ')
              const ultima = i === inv.materiales.length - 1
              return (
                // La última fila se lleva el total a la hoja siguiente si no caben juntos: solo, el total quedaba en una hoja vacía.
                <View key={`${m.codigo}-${i}`} style={i % 2 === 1 ? [s.fila, s.filaPar] : s.fila} wrap={false} minPresenceAhead={ultima ? 28 : undefined}>
                  <Text style={[s.celda, s.codigo]}>{m.codigo || '—'}</Text>
                  <View style={[s.celda, s.material]}>
                    <Text style={s.materialNombre}>{m.descripcion}</Text>
                    {bajo || detalle ? (
                      <Text style={s.materialDetalle}>
                        {bajo ? <Text style={s.marcaBajo}>Bajo el mínimo</Text> : null}
                        {bajo && detalle ? ' · ' : ''}
                        {detalle}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[s.celda, s.um]}>{m.unidad}</Text>
                  <Text style={[s.celda, s.numeroFuerte]}>{cantidad(m.existencia)}</Text>
                  <Text style={[s.celda, s.numero]}>{cantidad(m.libre)}</Text>
                  <Text style={[s.celda, s.numero]}>{m.separado ? cantidad(m.separado) : '—'}</Text>
                  <Text style={bajo ? [s.celda, s.numero, s.bajo] : [s.celda, s.numero]}>{m.stockMinimo === null ? '—' : cantidad(m.stockMinimo)}</Text>
                </View>
              )
            })
          )}
          {/* Dentro de la tabla, junto a la última fila: así `minPresenceAhead` los lleva juntos. */}
          {inv.materiales.length > 0 && (
            <View style={s.total} wrap={false}>
              <Text style={s.totalTexto}>{inv.materiales.length === 1 ? '1 material' : `${inv.materiales.length} materiales`}</Text>
              <Text style={s.nota}>
                {bajoMinimo > 0 ? `${bajoMinimo} bajo el mínimo · ` : ''}«Libre» es lo que no está separado para un código interno ni para un pedido de OT.
              </Text>
            </View>
          )}
        </View>


        <View style={s.pie} fixed>
          <Text style={s.pieTexto}>Sin precios. Cantidades según el kardex al momento de generar.</Text>
          <Text style={s.pieTexto} render={({ pageNumber, totalPages }) => `${EMPRESA.razonSocial} · Inventario de almacén · ${inv.familia} · Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
