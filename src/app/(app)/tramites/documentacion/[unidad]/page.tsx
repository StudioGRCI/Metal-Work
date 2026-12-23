import { CircleCheck, CircleDashed, Eye } from 'lucide-react'
import { notFound, redirect } from 'next/navigation'
import { z } from 'zod'

import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { cargarHoja, documentosDeLaUnidad, type DocumentoDeUnidad, type HojaDeUnidad } from '@/lib/datos/documentacion-unidad'
import { imagenDelCodigo } from '@/lib/datos/imagenes-de-codigo'
import { esUnidadDeDiseno, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import {
  ACTIVIDAD,
  CLASE_DOCUMENTO,
  CLASES_DOCUMENTO,
  documentosQueFaltan,
  esActividad,
  esClaseDocumento,
  nombreDeLaUnidadDocumentada,
  OBLIGATORIOS,
  PERMISOS_DOCUMENTACION,
  subeLaClase,
} from '@/lib/dominio/documentacion-unidad'
import { PERMISOS_TRAMITES } from '@/lib/dominio/tramites'
import { fecha, fechaHora, hoyLima, numero, tamanoArchivo } from '@/lib/format'
import { exigirSesion, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { AvisoDeLaUnidad, EditarHoja, RetirarDocumento, SubirDocumento } from '../controles'

export const metadata = { title: 'Documentación de la unidad' }

const metros = (v: number | null) => (v === null ? '—' : `${numero(v, 2)} m`)
const kilos = (v: number | null) => (v === null ? '—' : `${numero(v, 0)} kg`)
const o = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : String(v))

/**
 * La ficha de la documentación de una unidad (observaciones de Administración,
 * entrega 9): su hoja, qué documentos pide su actividad y cuáles están, y la
 * lista con lo subido y lo retirado. La hoja la llena el Tramitador; la factura
 * de Metal Work la sube Contabilidad.
 */
export default async function PaginaDocumentacionDeLaUnidad({ params, searchParams }: PageProps<'/tramites/documentacion/[unidad]'>) {
  const perfil = await exigirSesion()
  if (!puede(perfil, [...PERMISOS_DOCUMENTACION])) redirect('/sin-permiso')
  // Contabilidad entra a la documentación y no a los trámites: su ruta no lleva a «Trámites», que la dejaba en «sin permiso».
  const tramites = { titulo: 'Trámites', ...(puede(perfil, [...PERMISOS_TRAMITES]) && { ruta: '/tramites' }) }
  const { unidad } = await params
  if (!z.guid().safeParse(unidad).success) notFound()
  const [hoja, documentos] = await Promise.all([cargarHoja(unidad), documentosDeLaUnidad(unidad)])
  if (!hoja) notFound()
  const consulta = await searchParams

  const registra = puede(perfil, 'tramites.gestionar')
  // `puede` deja pasar al administrador, como `puede_llevar_documento_unidad`.
  const permisos = { tramites: puede(perfil, 'tramites.gestionar'), contabilidad: puede(perfil, 'contabilidad.facturar') }
  const clases = CLASES_DOCUMENTO.filter((c) => subeLaClase(c, permisos))
  const faltan = documentosQueFaltan(hoja.actividad, hoja.documentos, hoja.facturas_mwp)
  const nombre = nombreDeLaUnidadDocumentada(hoja)
  // El diseño va por el código: sin él, la unidad todavía no puede llevarlo.
  const codigo = hoja.codigo_interno && esUnidadDeDiseno(normalizarCodigo(hoja.codigo_interno)) ? normalizarCodigo(hoja.codigo_interno) : null
  const imagen = codigo ? await imagenDelCodigo(codigo) : null

  return (
    <>
      <EncabezadoPagina
        titulo={nombre}
        descripcion={[hoja.cliente ?? 'Sin cliente', hoja.documento ? `${hoja.tipo_documento ?? ''} ${hoja.documento}`.trim() : null].filter(Boolean).join(' · ')}
        migas={[tramites, { titulo: 'Documentación de unidades', ruta: '/tramites/documentacion' }, { titulo: nombre }]}
        acciones={registra ? <EditarHoja hoja={hoja} hoy={hoyLima()} /> : undefined}
        estado={<AvisoDeLaUnidad donde="hoja" />}
        imagen={
          codigo && (imagen || registra) ? (
            <ImagenDelCodigo codigo={codigo} unidad={hoja.placa} imagen={imagen} pone={registra} cuentaId={perfil.id} />
          ) : undefined
        }
      />
      {consulta.archivo === 'fallo' && (
        <AvisoEnfocado rol="alert" className="mb-4">
          Ese documento no está disponible: pudo retirarse, o no te corresponde verlo. Recarga la ficha y vuelve a tocar «Ver».
        </AvisoEnfocado>
      )}
      <div className="space-y-5">
        {hoja.hoja_id ? (
          <Hoja hoja={hoja} />
        ) : (
          <Tarjeta>
            <SinDatos
              enTabla={false}
              titulo="Esta unidad todavía no tiene su hoja"
              descripcion={
                registra
                  ? 'Toca «Registrar la hoja» para llenar sus datos: la actividad, el producto, las medidas, los pesos y el VIN.'
                  : clases.length > 0
                    ? 'La llena quien lleva los trámites. Mientras tanto, ya puedes subir lo tuyo con «Subir documento».'
                    : 'La llena quien lleva los trámites.'
              }
            />
          </Tarjeta>
        )}
        <Tarjeta>
          <TarjetaCabecera
            titulo="Documentos"
            descripcion={
              esActividad(hoja.actividad)
                ? faltan.length === 0
                  ? `Están los ${OBLIGATORIOS[hoja.actividad].length} que pide ${ACTIVIDAD[hoja.actividad].etiqueta.toLowerCase()}.`
                  : `${faltan.length === 1 ? 'Falta 1' : `Faltan ${faltan.length}`} de los ${OBLIGATORIOS[hoja.actividad].length} que pide ${ACTIVIDAD[hoja.actividad].etiqueta.toLowerCase()}.`
                : 'Lo que pide cada actividad se ve al registrar la hoja.'
            }
            ayuda="El DUA, la factura del chasis, el DNI y la vigencia de poder y los certificados los sube quien lleva los trámites; la factura de Metal Work, Contabilidad, que la emite; la tarjeta de propiedad, cualquiera de los dos. Uno subido por error se retira con su motivo y queda en la lista."
            acciones={clases.length > 0 ? <SubirDocumento unidadId={hoja.unidad_id} clases={clases} falta={faltan} /> : undefined}
          />
          <TarjetaCuerpo className="space-y-4">
            <AvisoDeLaUnidad donde="documentos" />
            {esActividad(hoja.actividad) && (
              <ul className="grid gap-2 sm:grid-cols-2" aria-label="Lo que pide la actividad" data-obligatorios>
                {OBLIGATORIOS[hoja.actividad].map((c) => {
                  // La factura que Contabilidad ya registró en Facturación cuenta, con su número.
                  const enFacturacion = c === 'FACTURA_MWP' && !hoja.documentos.includes(c) ? hoja.facturas_mwp : null
                  const esta = hoja.documentos.includes(c) || enFacturacion !== null
                  const Icono = esta ? CircleCheck : CircleDashed
                  return (
                    <li key={c} className="flex items-center gap-2 text-sm" data-obligatorio={c} data-esta={esta || undefined}>
                      <Icono aria-hidden className={cn('size-4 shrink-0', esta ? 'text-exito' : 'text-texto-suave')} />
                      <span className={esta ? 'text-texto' : 'text-texto-suave'}>
                        {CLASE_DOCUMENTO[c].etiqueta}
                        {enFacturacion && <span className="text-xs text-texto-suave"> · {enFacturacion}, registrada en Facturación</span>}
                        <span className="sr-only">{esta ? ': está' : ': falta'}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            <ListaDeDocumentos documentos={documentos} permisos={permisos} cuentaId={perfil.id} sube={clases.length > 0} />
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}

function Hoja({ hoja: h }: { hoja: HojaDeUnidad }) {
  const actividad = esActividad(h.actividad) ? h.actividad : null
  const fabrica = actividad === 'FABRICACION'
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Datos para documentación de unidad"
        descripcion={[actividad ? `${ACTIVIDAD[actividad].etiqueta} del ${fecha(h.fecha)}` : null, h.actualizado_en ? `Actualizada el ${fechaHora(h.actualizado_en)}${h.actualizo ? ` por ${h.actualizo}` : ''}` : null]
          .filter(Boolean)
          .join(' · ')}
        acciones={h.requiere_modificacion ? <Insignia tono="aviso">Requiere modificación</Insignia> : undefined}
      />
      <TarjetaCuerpo className="space-y-4">
        <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <ConRotulo rotulo="Cliente">
            <p className="text-sm text-texto">{h.cliente ?? 'Sin cliente'}</p>
            {h.documento && <p className="tabular text-xs text-texto-suave">{`${h.tipo_documento ?? ''} ${h.documento}`.trim()}</p>}
          </ConRotulo>
          <ConRotulo rotulo="Producto">
            <p className="text-sm text-texto">{o(h.producto)}</p>
          </ConRotulo>
          <ConRotulo rotulo={fabrica ? 'VIN asignado' : 'VIN de origen'}>
            <p className={cn('tabular font-mono text-sm tracking-wide', h.vin ? 'text-texto' : 'text-texto-suave')}>{h.vin ?? 'Sin asignar'}</p>
          </ConRotulo>
          <ConRotulo rotulo="Tipo y categoría">
            <p className="text-sm text-texto">{[h.tipo_vehiculo, h.categoria].filter(Boolean).join(' · ') || '—'}</p>
          </ConRotulo>
          <ConRotulo rotulo="Marca, modelo y carrocería">
            <p className="text-sm text-texto">{[h.marca, h.modelo, h.carroceria].filter(Boolean).join(' · ') || '—'}</p>
          </ConRotulo>
          <ConRotulo rotulo="Color">
            <p className="text-sm text-texto">{o(h.color)}</p>
          </ConRotulo>
          <ConRotulo rotulo="Largo · ancho · alto">
            <p className="tabular text-sm text-texto">
              {metros(h.largo_m)} · {metros(h.ancho_m)} · {metros(h.alto_m)}
            </p>
          </ConRotulo>
          <ConRotulo rotulo="Peso bruto · neto · carga útil">
            <p className="tabular text-sm text-texto">
              {kilos(h.peso_bruto_kg)} · {kilos(h.peso_neto_kg)} · {kilos(h.carga_util_kg)}
            </p>
          </ConRotulo>
          <ConRotulo rotulo="Ejes, ruedas y llantas">
            <p className="tabular text-sm text-texto">
              {[h.ejes !== null ? `${h.ejes} ${h.ejes === 1 ? 'eje' : 'ejes'}` : null, h.ruedas !== null ? `${h.ruedas} ruedas` : null, h.tipo_llanta].filter(Boolean).join(' · ') || '—'}
            </p>
            {h.formula_rodante && <p className="text-xs text-texto-suave">Fórmula rodante: {h.formula_rodante}</p>}
          </ConRotulo>
          {actividad && !fabrica && (
            <ConRotulo rotulo={actividad === 'MONTAJE' ? 'Chasis de origen' : 'Vehículo de origen'}>
              <p className="text-sm text-texto">{[h.tipo_origen, h.categoria_origen, h.marca_origen, h.modelo_origen].filter(Boolean).join(' · ') || '—'}</p>
              <p className="tabular text-xs text-texto-suave">
                {[h.ejes_origen !== null ? `${h.ejes_origen} ${h.ejes_origen === 1 ? 'eje' : 'ejes'}` : null, h.ruedas_origen !== null ? `${h.ruedas_origen} ruedas` : null].filter(Boolean).join(' · ') || 'Sin ejes ni ruedas de origen'}
              </p>
              <p className="tabular text-xs text-texto-suave">
                Fabricado en {o(h.anio_fabricacion)} · modificado en {o(h.anio_modificacion)}
              </p>
            </ConRotulo>
          )}
        </dl>
        {h.requiere_modificacion && h.modificacion_detalle && (
          <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-modificacion>
            <span className="font-medium">Requiere modificación:</span> {h.modificacion_detalle}
          </p>
        )}
        {h.nota && <p className="text-sm text-texto-suave">{h.nota}</p>}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function ListaDeDocumentos({
  documentos,
  permisos,
  cuentaId,
  sube,
}: {
  documentos: DocumentoDeUnidad[]
  permisos: { tramites: boolean; contabilidad: boolean }
  cuentaId: string
  sube: boolean
}) {
  if (documentos.length === 0) {
    return (
      <SinDatos
        compacto
        titulo="Todavía no hay documentos"
        descripcion={sube ? 'Sube el primero con «Subir documento».' : 'Los suben quien lleva los trámites y Contabilidad.'}
      />
    )
  }
  return (
    <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde" data-documentos>
      {documentos.map((d) => {
        const clase = esClaseDocumento(d.clase) ? CLASE_DOCUMENTO[d.clase] : null
        const nombre = [clase?.etiqueta ?? d.clase, d.descripcion].filter(Boolean).join(': ')
        const retirado = d.retirado_en !== null
        return (
          <li key={d.id} className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-3', retirado && 'bg-fondo')} data-documento={d.clase} data-retirado={retirado || undefined}>
            <div className="min-w-0 space-y-0.5">
              <p className={cn('text-sm font-medium', retirado ? 'text-texto-suave line-through' : 'text-texto')}>{nombre}</p>
              <p className="text-xs text-texto-suave [overflow-wrap:anywhere]">
                {[d.nombre, tamanoArchivo(d.tamano)].filter(Boolean).join(' · ')}
              </p>
              <p className="text-xs text-texto-suave">
                Subido el {fechaHora(d.subido_en)} por {d.subido_por === cuentaId ? 'ti' : d.subio}
              </p>
              {retirado && (
                <p className="text-xs text-texto-suave">
                  Retirado el {fechaHora(d.retirado_en)} por {d.retiro ?? 'otra cuenta'}: {d.retiro_motivo}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {retirado && <Insignia tono="neutro">Retirado</Insignia>}
              <EnlaceBoton href={`/tramites/documentacion/archivo/${d.id}`} target="_blank" rel="noopener" prefetch={false} variante="contorno" tamano="sm" aria-label={`Ver ${nombre}`}>
                <Eye aria-hidden className="size-4" />
                Ver
              </EnlaceBoton>
              {!retirado && esClaseDocumento(d.clase) && subeLaClase(d.clase, permisos) && <RetirarDocumento id={d.id} nombre={nombre} />}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
