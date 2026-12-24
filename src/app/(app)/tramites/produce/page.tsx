import { redirect } from 'next/navigation'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Vistas } from '@/components/estructura/vistas'
import { hojasDelTrimestre, listarHojas, type HojaDeUnidad } from '@/lib/datos/documentacion-unidad'
import {
  ACTIVIDAD,
  esActividad,
  faltaParaProduce,
  nombreDeLaUnidadDocumentada,
  PERMISOS_DOCUMENTACION,
  TRIMESTRES,
  trimestreDeFecha,
  trimestreDeLaUrl,
} from '@/lib/dominio/documentacion-unidad'
import { PERMISOS_TRAMITES } from '@/lib/dominio/tramites'
import { fecha, hoyLima } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'

import { SeleccionProduce, type UnidadDelTrimestre } from './seleccion'

export const metadata = { title: 'Reporte trimestral PRODUCE' }

const RUTA = '/tramites/produce'

function paraElegir(h: HojaDeUnidad): UnidadDelTrimestre {
  return {
    id: h.unidad_id,
    unidad: nombreDeLaUnidadDocumentada(h),
    cliente: h.cliente ?? 'Sin cliente',
    // Lo que va en la tabla: el vehículo fabricado, o el de origen en un montaje o modificación.
    tipo: (h.actividad === 'FABRICACION' ? h.tipo_vehiculo : h.tipo_origen) ?? '',
    categoria: h.actividad === 'FABRICACION' ? h.categoria : h.categoria_origen,
    vin: h.vin,
    fecha: h.fecha ? fecha(h.fecha) : '',
    actividad: esActividad(h.actividad) ? ACTIVIDAD[h.actividad].etiqueta : '',
    falta: faltaParaProduce(h),
  }
}

/**
 * El reporte trimestral de PRODUCE (pedido 41 de Administración): «Un espacio
 * que emita este reporte indicando REPORTE TRIMESTRAL PRODUCE con un solo
 * click, opción para elegir unidades y también opción para descargar por
 * trimestre en EXCEL - PDF». Sale de las hojas de documentación: la fecha de
 * fabricación o de montaje decide el trimestre.
 */
export default async function PaginaProduce({ searchParams }: PageProps<'/tramites/produce'>) {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_DOCUMENTACION])) redirect('/sin-permiso')
  // Contabilidad entra a la documentación y no a los trámites: su ruta no lleva a «Trámites», que la dejaba en «sin permiso».
  const tramites = { titulo: 'Trámites', ...(puede(perfil, [...PERMISOS_TRAMITES]) && { ruta: '/tramites' }) }
  const params = await searchParams
  const hoy = hoyLima()
  const t = trimestreDeLaUrl(params.anio, params.trimestre, hoy)
  const hojas = await listarHojas()
  const { fabricacion, modificados } = hojasDelTrimestre(hojas, t.desde, t.hasta)

  // Los años con hojas, más el de hoy: no se ofrece un año vacío.
  const anios = [...new Set([trimestreDeFecha(hoy).anio, t.anio, ...hojas.flatMap((h) => (h.fecha ? [Number(h.fecha.slice(0, 4))] : []))])].sort((a, b) => b - a)

  return (
    <>
      <EncabezadoPagina
        titulo="Reporte trimestral PRODUCE"
        descripcion={`${t.etiqueta}: ${fabricacion.length} ${fabricacion.length === 1 ? 'fabricado' : 'fabricados'} y ${modificados.length} ${modificados.length === 1 ? 'modificado' : 'modificados'}.`}
        ayuda="El reporte que Metal Work presenta a PRODUCE cada trimestre (enero a marzo, abril a junio, julio a septiembre y octubre a diciembre), con las dos tablas del formato: «I. Fabricación» y «II. Información de los vehículos modificados», que lleva los montajes y las modificaciones. Sale de la hoja de documentación de cada unidad: su fecha de fabricación o de montaje decide el trimestre. Todas las unidades del trimestre van marcadas; quita la que no corresponda y descarga en Excel o PDF."
        migas={[tramites, { titulo: 'Documentación de unidades', ruta: '/tramites/documentacion' }, { titulo: 'Reporte PRODUCE' }]}
      />
      <div className="space-y-5">
        <div className="space-y-3">
          <Vistas
            etiqueta="Año"
            vistas={anios.map((a) => ({
              clave: String(a),
              titulo: String(a),
              href: `${RUTA}?anio=${a}&trimestre=${t.numero}`,
              activa: a === t.anio,
            }))}
          />
          <Vistas
            etiqueta="Trimestre"
            vistas={TRIMESTRES.map((q) => ({
              clave: String(q.numero),
              titulo: q.etiqueta,
              href: `${RUTA}?anio=${t.anio}&trimestre=${q.numero}`,
              activa: q.numero === t.numero,
            }))}
          />
        </div>
        <SeleccionProduce
          key={`${t.anio}-${t.numero}`}
          anio={t.anio}
          trimestre={t.numero}
          etiqueta={t.etiqueta}
          fabricacion={fabricacion.map(paraElegir)}
          modificados={modificados.map(paraElegir)}
        />
      </div>
    </>
  )
}
