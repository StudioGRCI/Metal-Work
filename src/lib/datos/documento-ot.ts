import 'server-only'

import { adjuntosDeOrden } from '@/lib/datos/adjuntos'
import { cotizacionPdfDeOrden } from '@/lib/datos/cotizaciones-pdf'
import { etapasDeCodigo } from '@/lib/datos/diseno-codigos'
import { listarEtapas, obtenerOrden } from '@/lib/datos/ordenes'
import { ESTADO_ETAPA, PRIORIDAD, TIPO_TRABAJO, definir, estadoDeOrden } from '@/lib/dominio/estados'
import { veLoComercialDeLaOt } from '@/lib/dominio/lo-comercial-de-la-ot'
import { nombreDeUnidad } from '@/lib/dominio/unidades'
import { fecha, moneda, numero, porcentaje } from '@/lib/format'
import { puede, type PerfilSesion } from '@/lib/sesion'

/** Un bloque de rótulo y dato: «Cliente», «Unidad», «Fechas». */
export type SeccionDelDocumento = { titulo: string; filas: [string, string][] }

/**
 * La OT en papel, lista para salir en PDF, Word o Excel (observaciones de
 * Administración, pedido 6, entrega 2, 2026-12-10): lo mismo en los tres, para
 * que el que se imprime, el que se corrige en Word y el que se filtra en Excel
 * digan lo mismo.
 */
export type DocumentoOt = {
  numero: string
  estado: string
  emitida: string
  secciones: SeccionDelDocumento[]
  textos: { titulo: string; valor: string }[]
  etapas: { columnas: string[]; filas: string[][]; nota: string | null }
}

const o = (valor: string | number | null | undefined) => (valor === null || valor === undefined || String(valor).trim() === '' ? '—' : String(valor).trim())

/**
 * Arma la OT con lo que quien la descarga puede ver: cada lectura pasa por su
 * RLS, y lo comercial (cotización, monto de venta y OC del cliente) solo va a
 * quien lo ve en la pantalla (`veLoComercialDeLaOt`). `null` si la OT no existe
 * o no la ve.
 */
export async function documentoDeLaOt(ordenId: string, perfil: PerfilSesion): Promise<DocumentoOt | null> {
  const comercial = veLoComercialDeLaOt(perfil)
  const [orden, cotizacion, ocs] = await Promise.all([
    obtenerOrden(ordenId),
    comercial ? cotizacionPdfDeOrden(ordenId) : Promise.resolve(null),
    comercial ? adjuntosDeOrden(ordenId, 'OC_CLIENTE') : Promise.resolve(null),
  ])
  if (!orden) return null

  const cliente = orden.cliente as unknown as { razon_social: string; numero_documento: string | null; telefono: string | null; correo: string | null } | null
  const unidad = orden.unidad as unknown as {
    placa: string | null
    numero_fmi: string | null
    codigo_interno: string | null
    marca: string | null
    modelo: string | null
    anio: number | null
    numero_chasis: string | null
  } | null
  const carroceria = orden.tipo_carroceria as unknown as { nombre: string } | null
  const sede = orden.sede as unknown as { nombre: string } | null

  // Las etapas: con código interno, las del código (las reparte RR. HH. y las
  // marca cada supervisor), si quien descarga las ve; sin código, las de la OT.
  const codigo = orden.avance_del_codigo
  const veEtapasDelCodigo = puede(perfil, ['diseno.codigos', 'codigos_internos.ver', 'codigos_internos.area', 'codigos_internos.seguimiento'])
  let etapas: DocumentoOt['etapas']
  if (codigo && veEtapasDelCodigo) {
    const delCodigo = (await etapasDeCodigo(codigo)).filter((e) => !e.padre_id)
    etapas = {
      columnas: ['N.º', 'Etapa', 'Área', 'Inicio plan', 'Fin plan', 'Inicio real', 'Fin real', 'Avance'],
      filas: delCodigo.map((e, i) => [
        String(i + 1), e.nombre, o(e.area), fecha(e.inicio_plan), fecha(e.fin_plan), fecha(e.inicio_real), fecha(e.fin_real),
        e.fin_real ? '100 %' : e.avance_reportado === null ? '—' : porcentaje(e.avance_reportado),
      ]),
      nota: `Etapas del código interno ${codigo}.`,
    }
  } else if (codigo) {
    etapas = { columnas: [], filas: [], nota: `Las etapas se llevan por el código interno ${codigo}.` }
  } else {
    const deLaOt = await listarEtapas(ordenId)
    etapas = {
      columnas: ['N.º', 'Etapa', 'Estado', 'Inicio plan', 'Fin plan', 'Inicio real', 'Fin real', 'Avance'],
      filas: deLaOt.map((e, i) => [
        String(i + 1), o(e.etapa), definir(ESTADO_ETAPA, e.estado).etiqueta, fecha(e.fecha_inicio_programada), fecha(e.fecha_fin_programada),
        fecha(e.fecha_inicio_real), fecha(e.fecha_fin_real), porcentaje(e.avance_porcentaje),
      ]),
      nota: null,
    }
  }

  const medida = (valor: number | null) => (valor === null ? null : `${numero(valor, 2)} m`)
  const tecnicos: [string, string][] = (
    [
      ['Largo', medida(orden.largo_m)],
      ['Ancho', medida(orden.ancho_m)],
      ['Alto', medida(orden.alto_m)],
      ['Capacidad de carga', orden.capacidad_carga],
      ['Ejes', orden.cantidad_ejes === null ? null : String(orden.cantidad_ejes)],
      ['Suspensión', orden.tipo_suspension],
      ['Ruedas', orden.ruedas],
      ['Llantas', orden.tipo_llantas],
      ['Colores', orden.colores],
    ] as [string, string | null][]
  ).flatMap(([r, v]) => (v && v.trim() ? [[r, v.trim()] as [string, string]] : []))

  const secciones: SeccionDelDocumento[] = [
    {
      titulo: 'Cliente',
      filas: [
        // Razón social en mayúsculas, como en los documentos de la empresa.
        ['Razón social', cliente ? cliente.razon_social.toUpperCase() : 'Reservado'],
        ['RUC o documento', o(cliente?.numero_documento)],
        ['Teléfono', o(cliente?.telefono)],
      ],
    },
    {
      titulo: 'Unidad',
      filas: [
        // La unidad que el RLS le tapa a quien descarga (Contabilidad no lee
        // `unidades`) se dice reservada, como el cliente: «Sin unidad asignada»
        // sería falso en un archivo que se manda (auditoría de la entrega 2).
        ['Unidad', !unidad && orden.unidad_id ? 'Reservado' : nombreDeUnidad(unidad)],
        ['Código interno', o(unidad?.codigo_interno ?? orden.avance_del_codigo)],
        ['Chasis', !unidad && orden.unidad_id ? 'Reservado' : o(unidad?.numero_chasis)],
        ['Marca y modelo', !unidad && orden.unidad_id ? 'Reservado' : o([unidad?.marca, unidad?.modelo, unidad?.anio].filter(Boolean).join(' '))],
        ['Carrocería', o(carroceria?.nombre)],
        ['Tipo de trabajo', definir(TIPO_TRABAJO, orden.tipo_trabajo).etiqueta],
      ],
    },
    {
      titulo: 'Plazos y avance',
      filas: [
        ['Registrada', fecha(orden.fecha_registro)],
        ['Entrega comprometida', fecha(orden.fecha_entrega_comprometida)],
        ['Inicio real', fecha(orden.fecha_inicio_real)],
        ['Fin real', fecha(orden.fecha_fin_real)],
        ['Avance', porcentaje(orden.avance_porcentaje)],
        ['Prioridad', definir(PRIORIDAD, orden.prioridad).etiqueta],
        ['Sede', o(sede?.nombre)],
      ],
    },
    ...(tecnicos.length > 0 ? [{ titulo: 'Datos técnicos', filas: tecnicos }] : []),
    ...(comercial
      ? [
          {
            titulo: 'Comercial',
            filas: [
              ['Cotización', cotizacion ? o(cotizacion.numero) : 'Sin cotización'],
              [
                'Monto de la venta',
                cotizacion?.venta
                  ? `${moneda(cotizacion.venta.monto, cotizacion.venta.moneda)}${(cotizacion.venta.unidades ?? 1) > 1 ? ` por ${cotizacion.venta.unidades} unidades` : ''}`
                  : '—',
              ],
              ['OC del cliente', ocs && ocs.length > 0 ? ocs.map((a) => a.nombre_archivo).join(', ') : 'Todavía no se subió'],
            ] as [string, string][],
          },
        ]
      : []),
  ]

  const textos = (
    [
      ['Trabajo a realizar', orden.descripcion],
      ['Especificaciones técnicas', orden.especificaciones_tecnicas],
      ['Características especiales', orden.caracteristicas_especiales],
      ['Observaciones', orden.observaciones],
    ] as [string, string | null][]
  ).flatMap(([titulo, valor]) => (valor && valor.trim() ? [{ titulo, valor: valor.trim() }] : []))

  return {
    numero: orden.numero,
    estado: estadoDeOrden(orden.estado, orden.abierta_en_taller).etiqueta,
    emitida: fecha(orden.fecha_registro),
    secciones,
    textos,
    etapas,
  }
}
