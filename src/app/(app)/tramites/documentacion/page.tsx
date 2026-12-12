import { FileWarning, Wrench } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { Vistas } from '@/components/estructura/vistas'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Indicador } from '@/components/ui/indicador'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import {
  conLaBusqueda,
  enLaVista,
  leerVista,
  listarHojas,
  unidadesParaDocumentar,
  VISTAS_DOCUMENTACION as VISTAS,
  type HojaDeUnidad,
  type UnidadParaDocumentar,
  type VistaDocumentacion as Vista,
} from '@/lib/datos/documentacion-unidad'
import { ACTIVIDAD, CLASE_DOCUMENTO, documentosQueFaltan, esActividad, nombreDeLaUnidadDocumentada, PERMISOS_DOCUMENTACION, PERMISOS_QUE_SUBEN } from '@/lib/dominio/documentacion-unidad'
import { fecha, hoyLima } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'

import { AbrirUnidad } from './controles'

export const metadata = { title: 'Documentación de unidades' }

const RUTA = '/tramites/documentacion'

/**
 * La documentación de las unidades (observaciones de Administración, entrega
 * 9, pedidos 39 y 40): la hoja «Datos para documentación de unidad» de cada
 * una, con su actividad, su VIN y sus documentos. El Tramitador la lleva,
 * Contabilidad sube la factura de Metal Work, y Gerencia y Administración la
 * consultan. Qué ve cada quien lo decide la base (`documentacion_de_unidades`).
 */
export default async function PaginaDocumentacion({ searchParams }: PageProps<'/tramites/documentacion'>) {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_DOCUMENTACION])) redirect('/sin-permiso')
  const registra = puede(perfil, 'tramites.gestionar')
  const sube = puede(perfil, [...PERMISOS_QUE_SUBEN])
  const params = await searchParams
  const vista = leerVista(params.vista)
  const busqueda = typeof params.buscar === 'string' ? params.buscar.trim() : ''

  const [hojas, unidades] = await Promise.all([listarHojas(), sube ? unidadesParaDocumentar() : Promise.resolve([] as UnidadParaDocumentar[])])
  const encontradas = conLaBusqueda(hojas, busqueda)
  const cuenta = (v: Vista) => encontradas.filter((h) => enLaVista(h, v)).length
  const lista = encontradas.filter((h) => enLaVista(h, vista))
  const faltan = hojas.filter((h) => documentosQueFaltan(h.actividad, h.documentos).length > 0).length
  const requieren = hojas.filter((h) => h.requiere_modificacion).length
  const sinVin = hojas.filter((h) => !h.vin).length
  const hoy = hoyLima()

  const conBusqueda = (ruta: string) => (busqueda ? `${ruta}${ruta.includes('?') ? '&' : '?'}buscar=${encodeURIComponent(busqueda)}` : ruta)

  return (
    <>
      <EncabezadoPagina
        titulo="Documentación de unidades"
        descripcion={hojas.length === 0 ? undefined : `${hojas.length} ${hojas.length === 1 ? 'unidad con su hoja' : 'unidades con su hoja'}.${!sube ? ' Solo consulta.' : ''}`}
        ayuda="La hoja «Datos para documentación de unidad» de cada unidad (placa, plaqueta, tarjeta y certificados): el cliente con su RUC o DNI, el producto, las medidas, los pesos, el VIN de 17 caracteres y si es de fabricación, de montaje o de modificación. Con ella van sus documentos: el DUA y la factura del chasis que entrega el cliente, el DNI y la vigencia de poder, el certificado de montaje, la tarjeta de propiedad y la factura de Metal Work, que sube Contabilidad. De aquí sale el reporte trimestral de PRODUCE. Un documento no se borra: se retira con su motivo."
        migas={[{ titulo: 'Trámites', ruta: '/tramites' }, { titulo: 'Documentación de unidades' }]}
        acciones={
          <>
            {sube && <AbrirUnidad unidades={unidades} registra={registra} />}
            <EnlaceBoton href="/tramites/produce" variante="secundario">
              Reporte PRODUCE
            </EnlaceBoton>
          </>
        }
      />
      <div className="space-y-5">
        <div className="space-y-3">
          <BuscadorSimple ruta={RUTA} clave="buscar" etiqueta="Buscar unidades" marcador="Cliente, RUC o DNI, placa, VIN, código interno o producto" />
          <Vistas
            etiqueta="Vista"
            vistas={VISTAS.map((v) => ({
              clave: v.valor,
              titulo: v.titulo,
              href: conBusqueda(v.valor === 'todas' ? RUTA : `${RUTA}?vista=${v.valor}`),
              activa: vista === v.valor,
              cuenta: cuenta(v.valor),
            }))}
          />
        </div>
        <Tarjeta className="overflow-hidden">
          <Tabla>
            <TablaCabecera>
              <tr>
                <TH>Unidad</TH>
                <TH className="hidden md:table-cell">Cliente</TH>
                <TH className="hidden lg:table-cell">Producto</TH>
                <TH className="hidden sm:table-cell">Documentos</TH>
              </tr>
            </TablaCabecera>
            <tbody>
              {lista.length === 0 ? (
                <SinDatos
                  titulo={busqueda ? 'Ninguna unidad con esa búsqueda' : hojas.length === 0 ? 'Todavía no hay hojas registradas' : 'Ninguna unidad en esta vista'}
                  descripcion={
                    busqueda
                      ? 'Prueba con el cliente, el RUC o DNI, la placa, el VIN o el código interno.'
                      : hojas.length === 0
                        ? registra
                          ? 'Toca «Registrar la hoja de una unidad» para llenar la primera.'
                          : 'Cuando quien lleva los trámites registre la hoja de una unidad, aparece aquí.'
                        : 'Elige «Todas» para ver las demás.'
                  }
                />
              ) : (
                lista.map((h) => <FilaHoja key={h.unidad_id} hoja={h} />)
              )}
            </tbody>
          </Tabla>
        </Tarjeta>
        {hojas.length > 0 && (
          <section aria-label="Cómo va la documentación" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Indicador
              titulo="Faltan documentos"
              icono={FileWarning}
              valor={faltan}
              tono={faltan > 0 ? 'aviso' : 'neutro'}
              pie="Les falta alguno de los que pide su actividad"
              href={`${RUTA}?vista=faltan`}
            />
            <Indicador
              titulo="Requieren modificación"
              icono={Wrench}
              valor={requieren}
              tono={requieren > 0 ? 'aviso' : 'neutro'}
              pie="Marcadas en su hoja"
              href={`${RUTA}?vista=requieren`}
            />
            <Indicador
              className="col-span-2 sm:col-span-1 [&_.rotulo-indicador]:min-h-0"
              titulo="Sin VIN"
              icono={FileWarning}
              valor={sinVin}
              tono={sinVin > 0 ? 'aviso' : 'neutro'}
              pie="Todavía sin asignar: PRODUCE lo pide"
            />
          </section>
        )}
        <ReportePorPeriodo
          ruta={`${RUTA}/reporte`}
          hoy={hoy}
          periodos={['anio', 'mes']}
          filtros={{ vista, ...(busqueda ? { buscar: busqueda } : {}) }}
          detalle={
            vista !== 'todas' || busqueda
              ? `con el filtro de la lista: ${[vista !== 'todas' ? VISTAS.find((v) => v.valor === vista)?.titulo : null, busqueda ? `búsqueda «${busqueda}»` : null].filter(Boolean).join(' · ')}`
              : null
          }
          que="las unidades por su fecha de fabricación o de montaje, con el cliente, su RUC o DNI, el tipo, la placa, el VIN, la actividad y sus documentos,"
        />
      </div>
    </>
  )
}

function FilaHoja({ hoja: h }: { hoja: HojaDeUnidad }) {
  const actividad = esActividad(h.actividad) ? ACTIVIDAD[h.actividad] : null
  const faltan = documentosQueFaltan(h.actividad, h.documentos)
  const documentos = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {faltan.length === 0 ? (
        <Insignia tono="exito">Completos</Insignia>
      ) : (
        <span className="text-xs text-texto-suave" data-faltan={faltan.length}>
          Falta: {faltan.map((c) => CLASE_DOCUMENTO[c].etiqueta).join(', ')}
        </span>
      )}
    </div>
  )
  return (
    <TR data-unidad={h.unidad_id} data-actividad={h.actividad ?? undefined}>
      <TD className="align-top">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`${RUTA}/${h.unidad_id}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
            {nombreDeLaUnidadDocumentada(h)}
          </Link>
          {actividad && <Insignia tono="info">{actividad.etiqueta}</Insignia>}
          {h.requiere_modificacion && <Insignia tono="aviso">Requiere modificación</Insignia>}
        </div>
        <p className="tabular mt-1 font-mono text-xs tracking-wide text-texto-suave">{h.vin ? `VIN ${h.vin}` : 'Sin VIN'}</p>
        {h.fecha && <p className="tabular mt-0.5 text-xs text-texto-suave">{fecha(h.fecha)}</p>}
        <div className="mt-1 space-y-1 md:hidden">
          <p className="text-sm text-texto">{h.cliente ?? 'Sin cliente'}</p>
          {h.documento && <p className="tabular text-xs text-texto-suave">{`${h.tipo_documento ?? ''} ${h.documento}`.trim()}</p>}
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-texto-suave lg:hidden">{h.producto}</p>
        <div className="mt-1 sm:hidden">{documentos}</div>
      </TD>
      <TD className="hidden align-top md:table-cell">
        <p className="max-w-[18rem] text-sm text-texto">{h.cliente ?? 'Sin cliente'}</p>
        {h.documento && <p className="tabular text-xs text-texto-suave">{`${h.tipo_documento ?? ''} ${h.documento}`.trim()}</p>}
      </TD>
      <TD className="hidden align-top lg:table-cell">
        <p className="max-w-[20rem] text-sm text-texto">{h.producto}</p>
      </TD>
      <TD className="hidden align-top sm:table-cell">{documentos}</TD>
    </TR>
  )
}
