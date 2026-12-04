import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'

import { CabeceraDocumento, PALETA_DOCUMENTO } from '@/lib/documentos/cabecera-documento'
import { EMPRESA } from '@/lib/dominio/empresa'
import { horasCortas } from '@/lib/dominio/rrhh'
import { fecha, fechaHora, fechaLarga } from '@/lib/format'

/** Un código interno del reporte, como sale en el PDF: sin costos ni el estado del costeo. */
export type CodigoReportePdf = {
  codigo: string
  /** «Por validar», «Validado»…, como en la pantalla. */
  estado: string
  /** Los vistos de Gerencia y de RR. HH., o lo que falta. */
  validacion: string
  observacion: string | null
  anulacion: { en: string; motivo: string | null } | null
  trabajos: { orden: number; descripcion: string; avance: number }[]
  /** `trabajo`: el número del trabajo, o `null` si es personal general del código. */
  personal: { nombre: string; cargo: string | null; horas: number; trabajo: number | null }[]
  /** Las fotos que se pudieron poner (JPG o PNG), ya leídas. */
  fotos: Buffer[]
  /** Las que no: otro formato o no se pudieron leer ahora. */
  fotosFuera: number
}

export type ReporteDiarioPdf = {
  fecha: string
  area: string | null
  asunto: string
  descripcion: string
  subidoEn: string
  /** Lo del siguiente día de taller; los reportes de antes del 2026-12-04 no lo traen. */
  planSiguiente: string | null
  codigos: CodigoReportePdf[]
}

const { azul: AZUL, rojo: ROJO, tinta: TINTA, suave: SUAVE, linea: LINEA, fondo: FONDO } = PALETA_DOCUMENTO

// El `lineHeight` va en cada estilo de texto y nunca en la página ni en nada
// `fixed`: con uno heredado, el pie desaparece de la hoja sin avisar (skill
// `diseno` › PDF).
const s = StyleSheet.create({
  pagina: { paddingTop: 24, paddingBottom: 42, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 8, color: TINTA },
  caja: { borderWidth: 0.75, borderColor: TINTA, marginBottom: 8 },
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
  datos: { flexDirection: 'row', flexWrap: 'wrap' },
  dato: { width: '50%', flexDirection: 'row', marginBottom: 1.5 },
  datoAncho: { width: '100%', flexDirection: 'row', marginBottom: 1.5 },
  datoTitulo: { width: 78, fontSize: 7.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.3 },
  datoValor: { flex: 1, fontSize: 7.5, lineHeight: 1.3 },
  texto: { fontSize: 8, lineHeight: 1.4 },
  codigoTitulo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: AZUL,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  codigoTexto: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#ffffff', lineHeight: 1.25 },
  codigoEstado: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#ffffff', lineHeight: 1.25, textTransform: 'uppercase' },
  nota: { fontSize: 7, color: SUAVE, lineHeight: 1.35, paddingHorizontal: 5, paddingVertical: 2.5, borderBottomWidth: 0.5, borderColor: LINEA },
  anulado: { fontSize: 7.5, color: ROJO, fontFamily: 'Helvetica-Bold', lineHeight: 1.35, paddingHorizontal: 5, paddingVertical: 3, borderBottomWidth: 0.5, borderColor: LINEA },
  subtitulo: { fontSize: 7, fontFamily: 'Helvetica-Bold', lineHeight: 1.3, textTransform: 'uppercase', color: AZUL, paddingHorizontal: 5, paddingTop: 4, paddingBottom: 2 },
  filaCab: { flexDirection: 'row', backgroundColor: FONDO, borderTopWidth: 0.5, borderBottomWidth: 0.5, borderColor: LINEA },
  fila: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: LINEA },
  cab: { paddingHorizontal: 5, paddingVertical: 2.5, fontSize: 6.8, fontFamily: 'Helvetica-Bold', lineHeight: 1.2, textTransform: 'uppercase' },
  celda: { paddingHorizontal: 5, paddingVertical: 2.5, fontSize: 7.5, lineHeight: 1.3 },
  celdaSuave: { fontSize: 6.5, lineHeight: 1.25, color: SUAVE },
  nombre: { fontSize: 7.5, lineHeight: 1.3 },
  cNumero: { width: 26, textAlign: 'center' },
  cTrabajo: { flex: 1 },
  cAvance: { width: 120 },
  cHoras: { width: 50, textAlign: 'right' },
  cDe: { width: 70, textAlign: 'center' },
  barra: { height: 5, backgroundColor: FONDO, borderWidth: 0.5, borderColor: LINEA, marginTop: 1.5 },
  barraLlena: { height: '100%', backgroundColor: AZUL },
  avanceFila: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 5, paddingVertical: 2.5 },
  avanceTexto: { width: 26, fontSize: 7.5, fontFamily: 'Helvetica-Bold', textAlign: 'right', lineHeight: 1.3 },
  avanceBarra: { flex: 1 },
  totalFila: { flexDirection: 'row', backgroundColor: FONDO },
  totalRotulo: { flex: 1, paddingHorizontal: 5, paddingVertical: 2.5, fontSize: 7.5, fontFamily: 'Helvetica-Bold', textAlign: 'right', lineHeight: 1.3 },
  sinDatos: { fontSize: 7.5, color: SUAVE, lineHeight: 1.3, paddingHorizontal: 5, paddingVertical: 3 },
  fotos: { flexDirection: 'row', gap: 6, paddingHorizontal: 5, paddingBottom: 5, paddingTop: 2 },
  foto: { width: 170, height: 128, objectFit: 'cover', borderWidth: 0.5, borderColor: LINEA },
  plan: { borderWidth: 1.25, borderColor: AZUL, marginTop: 2, marginBottom: 8 },
  planTitulo: {
    backgroundColor: AZUL,
    color: '#ffffff',
    paddingHorizontal: 5,
    paddingVertical: 3,
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    textTransform: 'uppercase',
    lineHeight: 1.25,
  },
  planTexto: { paddingHorizontal: 6, paddingVertical: 5, fontSize: 8.5, lineHeight: 1.45 },
  pie: { position: 'absolute', bottom: 14, left: 28, right: 28, borderTopWidth: 0.5, borderColor: LINEA, paddingTop: 4 },
  pieTexto: { fontSize: 6.8, color: SUAVE, textAlign: 'center' },
})

/** Las horas como en la pantalla del reporte. */
const horas = horasCortas

function Dato({ titulo, valor, ancho }: { titulo: string; valor: string | null | undefined; ancho?: boolean }) {
  return (
    <View style={ancho ? s.datoAncho : s.dato}>
      <Text style={s.datoTitulo}>{titulo}</Text>
      <Text style={s.datoValor}>{valor?.trim() ? valor : '—'}</Text>
    </View>
  )
}

function Caja({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={s.caja} wrap={false}>
      <Text style={s.cajaTitulo}>{titulo}</Text>
      <View style={s.cajaCuerpo}>{children}</View>
    </View>
  )
}

function Codigo({ c }: { c: CodigoReportePdf }) {
  const total = c.personal.reduce((n, p) => n + p.horas, 0)
  const personas = new Set(c.personal.map((p) => p.nombre)).size
  return (
    <View style={s.caja}>
      <View style={s.codigoTitulo} wrap={false}>
        <Text style={s.codigoTexto}>CÓDIGO INTERNO {c.codigo.toUpperCase()}</Text>
        <Text style={s.codigoEstado}>{c.estado}</Text>
      </View>
      {c.anulacion ? (
        <Text style={s.anulado}>
          ANULADO EL {fechaHora(c.anulacion.en)}
          {c.anulacion.motivo ? `: ${c.anulacion.motivo}` : ''}
        </Text>
      ) : (
        <Text style={s.nota}>{c.validacion}</Text>
      )}
      {c.observacion && !c.anulacion && <Text style={s.anulado}>OBSERVADO: {c.observacion}</Text>}

      <Text style={s.subtitulo}>Trabajos realizados</Text>
      <View style={s.filaCab} wrap={false}>
        <Text style={[s.cab, s.cNumero]}>N°</Text>
        <Text style={[s.cab, s.cTrabajo]}>Trabajo</Text>
        <Text style={[s.cab, s.cAvance]}>Avance</Text>
      </View>
      {c.trabajos.map((t) => (
        <View key={t.orden} style={s.fila} wrap={false}>
          <Text style={[s.celda, s.cNumero]}>{t.orden}</Text>
          <Text style={[s.celda, s.cTrabajo]}>{t.descripcion}</Text>
          <View style={[s.avanceFila, s.cAvance]}>
            <Text style={s.avanceTexto}>{t.avance} %</Text>
            <View style={[s.barra, s.avanceBarra]}>
              <View style={[s.barraLlena, { width: `${Math.max(0, Math.min(100, t.avance))}%` }]} />
            </View>
          </View>
        </View>
      ))}

      <Text style={s.subtitulo}>Personal y horas</Text>
      {c.personal.length === 0 ? (
        <Text style={s.sinDatos}>Sin horas de gente propia: el código lleva solo subcontratos.</Text>
      ) : (
        <>
          <View style={s.filaCab} wrap={false}>
            <Text style={[s.cab, s.cTrabajo]}>Persona</Text>
            <Text style={[s.cab, s.cDe]}>Trabajo</Text>
            <Text style={[s.cab, s.cHoras]}>Horas</Text>
          </View>
          {c.personal.map((p, i) => (
            <View key={i} style={s.fila} wrap={false}>
              <View style={[s.celda, s.cTrabajo]}>
                <Text style={s.nombre}>{p.nombre}</Text>
                {p.cargo ? <Text style={s.celdaSuave}>{p.cargo}</Text> : null}
              </View>
              <Text style={[s.celda, s.cDe]}>{p.trabajo === null ? 'Todos' : `N° ${p.trabajo}`}</Text>
              <Text style={[s.celda, s.cHoras]}>{horas(p.horas)}</Text>
            </View>
          ))}
          <View style={s.totalFila} wrap={false}>
            <Text style={s.totalRotulo}>
              {personas} {personas === 1 ? 'PERSONA' : 'PERSONAS'} · TOTAL
            </Text>
            <Text style={[s.celda, s.cHoras, { fontFamily: 'Helvetica-Bold' }]}>{horas(total)}</Text>
          </View>
        </>
      )}

      {(c.fotos.length > 0 || c.fotosFuera > 0) && (
        <View wrap={false}>
          <Text style={s.subtitulo}>Fotos</Text>
          {c.fotos.length > 0 && (
            <View style={s.fotos}>
              {c.fotos.map((f, i) => (
                // eslint-disable-next-line jsx-a11y/alt-text -- el Image de react-pdf no es una etiqueta HTML
                <Image key={i} src={f} style={s.foto} />
              ))}
            </View>
          )}
          {c.fotosFuera > 0 && (
            <Text style={s.sinDatos}>
              {c.fotosFuera === 1 ? 'Una foto no se pudo poner en el PDF' : `${c.fotosFuera} fotos no se pudieron poner en el PDF`}: se ven en
              el reporte, en el sistema.
            </Text>
          )}
        </View>
      )}
    </View>
  )
}

/**
 * El reporte diario de la Supervisión de Producción, Maestranza o Acabados en
 * el formato de la empresa, para enviarlo fuera del sistema: todos los códigos
 * del mismo envío, con sus trabajos, su gente, sus horas y sus fotos, y al
 * final lo que se hará el siguiente día de taller. Sin costos.
 */
export function DocumentoReporteDiario({ r, logo }: { r: ReporteDiarioPdf; logo: Buffer | null }) {
  const area = r.area ? r.area.toUpperCase() : null
  const codigos = r.codigos.map((c) => c.codigo.toUpperCase()).join(', ')
  return (
    <Document title={`Reporte diario · ${area ?? 'Supervisión'} · ${fecha(r.fecha)}`} author={EMPRESA.razonSocial}>
      <Page size="A4" style={s.pagina}>
        <CabeceraDocumento
          logo={logo}
          titulo="REPORTE DIARIO"
          numero={area ? `SUPERVISIÓN DE ${area}` : 'SUPERVISIÓN'}
          lineas={[`Día del reporte: ${fecha(r.fecha)}`, `Subido el ${fechaHora(r.subidoEn)}`]}
        />

        <Caja titulo="El reporte">
          <View style={s.datos}>
            <Dato titulo="Día" valor={fechaLarga(r.fecha)} />
            <Dato titulo="Área" valor={area} />
            <Dato titulo="Asunto" valor={r.asunto} ancho />
            <Dato titulo={r.codigos.length === 1 ? 'Código interno' : 'Códigos internos'} valor={codigos} ancho />
          </View>
        </Caja>

        <Caja titulo="Breve descripción">
          <Text style={s.texto}>{r.descripcion}</Text>
        </Caja>

        {r.codigos.map((c) => (
          <Codigo key={c.codigo} c={c} />
        ))}

        <View style={s.plan} wrap={false}>
          <Text style={s.planTitulo}>Para el siguiente día de taller</Text>
          <Text style={s.planTexto}>{r.planSiguiente ?? 'Este reporte se subió antes de que el sistema pidiera lo del siguiente día.'}</Text>
        </View>

        <View style={s.pie} fixed>
          <Text style={s.pieTexto}>{`${EMPRESA.razonSocial} · RUC ${EMPRESA.ruc} · Reporte diario del ${fecha(r.fecha)}${area ? ` · ${area}` : ''}`}</Text>
          <Text style={s.pieTexto} render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
