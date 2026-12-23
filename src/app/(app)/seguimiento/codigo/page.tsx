import { notFound } from 'next/navigation'

import { FranjaCambioDeAccesorios } from '@/components/documentos/franja-cambio-de-accesorios'
import { FranjaCambioDeCliente } from '@/components/documentos/franja-cambio-de-cliente'
import { ultimoCambioDeCliente } from '@/lib/datos/cambios-de-cliente'
import { imagenDelCodigo } from '@/lib/datos/imagenes-de-codigo'
import { ImagenDelCodigo } from '@/components/codigo-interno/imagen-del-codigo'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { SeccionesDelDocumento } from '@/components/estructura/secciones-del-documento'
import { CotizacionDelCodigo } from '@/components/documentos/cotizacion-del-codigo'
import { Indicador } from '@/components/ui/indicador'
import { cotizacionAprobadaDelCodigo } from '@/lib/datos/cotizaciones-pdf'
import { codigosDeDiseno } from '@/lib/datos/diseno-codigos'
import { areaDelVoboDeVerificacion } from '@/lib/datos/ficha-ot'
import { puedeVerFichaTecnica } from '@/lib/datos/ficha-tecnica'
import { esUnidadDeDiseno, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { VISTAS_SEGUIMIENTO, vistaSeguimientoValida } from '@/lib/dominio/diseno-codigos'
import { PERMISOS_VER_FICHA } from '@/lib/dominio/ficha-tecnica'
import { exigirPermiso, puede } from '@/lib/sesion'

import { VistaEtapas, VistaMateriales, VistaPlanos } from '../../codigos-internos/detalle/vistas-diseno'

import { VistaFichaTecnica } from './vista-ficha-tecnica'
import { VistaVerificacion } from './vista-verificacion'

export const metadata = { title: 'Código interno · Seguimiento' }

/**
 * Un código interno a la vista de Supervisión general y Almacén, sin la OT
 * (migración 20261016110000): las etapas con su avance, la lista de materiales
 * contra lo pedido, lo comprado y lo salido, y los planos de cada área. Lo abre
 * también el supervisor de un área desde «Planos y etapas», para ver los
 * materiales y lo pedido del código; a él la base le muestra solo los planos de
 * su área. Solo lectura: lo escriben Diseño y el supervisor del área.
 *
 * La Supervisión de Producción y la de Maestranza ven además «Verificación»:
 * los pasos de la ficha de la unidad, donde dan su V°B° (2026-11-29). Es
 * lo único de la ficha que les toca, y no les abre la OT.
 *
 * «Ficha técnica» es la sección de las medidas generales y las vistas de la
 * unidad, para quien la base deja verla: la Gerencia de Producción, que sigue
 * el código sin abrir la OT (2026-12-03), y quienes ya la veían en la OT
 * (Gerencia, Calidad, los supervisores de área). Va en su
 * propia sección y no debajo de los planos: ahí quedaba a 867 px en el
 * teléfono y nadie sabía que estaba. A Almacén y a la Supervisión general, que
 * siguen los códigos con otro permiso, la sección no les sale.
 *
 * «Cotización» es la cotización aprobada de la unidad, sin lo comercial (plan
 * de las OT en el sistema, entrega 2; StudioGRCI, 2026-12-17: «Sí, en su
 * pantalla por código»): lo que la planta ve en la pestaña de la OT, para
 * Almacén, la Supervisión general y la Gerencia de Producción, que no la
 * abren. Va en todo código de unidad; si la unidad no salió de una cotización,
 * la sección lo dice. La base no da el precio ni la forma de pago
 * (`cotizacion_aprobada_del_codigo`).
 */
export default async function PaginaSeguimientoDeCodigo({ searchParams }: PageProps<'/seguimiento/codigo'>) {
  const perfil = await exigirPermiso(['codigos_internos.seguimiento', 'codigos_internos.area'])
  const params = await searchParams
  const codigo = typeof params.codigo === 'string' ? normalizarCodigo(params.codigo) : ''
  if (codigo.length < 2 || codigo.length > 60 || codigo === 'PLANTA') notFound()
  const sigue = puede(perfil, 'codigos_internos.seguimiento')
  // La verificación y la ficha técnica son de una unidad: PLANTA, TODOS LOS
  // ACTIVOS y OFICINA no las llevan. Quién ve la ficha lo decide la base, y solo
  // se le pregunta por quien tiene alguno de los permisos que la dan: a Almacén
  // no le toca, y así tampoco le sale un «no se pudo leer» de algo que no es suyo.
  const esUnidad = esUnidadDeDiseno(codigo)
  // La lista de códigos es de quien sigue todos; el supervisor llega desde lo de su área.
  // La cotización, solo en su sección (las demás no la piden) y a la par de lo demás.
  const [areaDelVobo, veFicha, codigos, cotizacion, cambioDeCliente, imagen] = await Promise.all([
    esUnidad && puede(perfil, 'codigos_internos.area') ? areaDelVoboDeVerificacion() : null,
    esUnidad && puede(perfil, [...PERMISOS_VER_FICHA]) ? puedeVerFichaTecnica() : false,
    sigue ? codigosDeDiseno() : null,
    esUnidad && params.vista === 'cotizacion'
      ? cotizacionAprobadaDelCodigo(codigo).catch((e: unknown) => {
          console.error(e)
          return 'no-se-pudo-leer' as const
        })
      : null,
    // El último cambio de cliente de la unidad, para su franja (entrega 3).
    esUnidad ? ultimoCambioDeCliente({ codigo }) : null,
    // Su diseño, que pone el Tramitador.
    esUnidad ? imagenDelCodigo(codigo) : null,
  ])
  const daVobo = areaDelVobo !== null
  // `null`: no se pudo saber. La sección sale y lo dice, en vez de faltar como si no tocara.
  const conFicha = veFicha !== false
  const vista =
    daVobo && params.vista === 'verificacion'
      ? 'verificacion'
      : conFicha && params.vista === 'ficha'
        ? 'ficha'
        : esUnidad && params.vista === 'cotizacion'
          ? 'cotizacion'
          : vistaSeguimientoValida(params.vista)
  const secciones = [
    ...VISTAS_SEGUIMIENTO.map((v) => ({ valor: v.valor as string, etiqueta: v.etiqueta as string })),
    // La ficha antes que la cotización: es la que se usa en el taller, y al revés quedaba fuera de la pantalla del teléfono.
    ...(conFicha ? [{ valor: 'ficha', etiqueta: 'Ficha técnica' }] : []),
    ...(esUnidad ? [{ valor: 'cotizacion', etiqueta: 'Cotización aprobada' }] : []),
    ...(daVobo ? [{ valor: 'verificacion', etiqueta: 'Verificación' }] : []),
  ]

  const resumen = codigos?.find((c) => c.codigo === codigo)
  const volver = sigue
    ? { titulo: 'Seguimiento por código', ruta: vista === 'etapas' || vista === 'ficha' || vista === 'cotizacion' ? '/seguimiento' : `/seguimiento?vista=${vista}` }
    : { titulo: 'Planos y etapas', ruta: '/planos' }

  return (
    <>
      <EncabezadoPagina
        titulo={<span className="font-mono break-all">{codigo}</span>}
        descripcion={resumen?.unidad ?? undefined}
        migas={[volver, { titulo: codigo }]}
        imagen={imagen && <ImagenDelCodigo codigo={codigo} unidad={resumen?.unidad} imagen={imagen} />}
      />

      {cambioDeCliente && <FranjaCambioDeCliente cambio={cambioDeCliente} />}
      {esUnidad && <FranjaCambioDeAccesorios codigo={codigo} />}

      <div className="space-y-5">
        {/* La misma fila que el código interno y la OT (entrega 2 del plan de
            orden y diseño): arriba de las cifras, pegada bajo la barra al
            deslizar, y cada sección baja a donde empieza. Antes, pastillas. */}
        <SeccionesDelDocumento
          etiqueta={`Secciones del código ${codigo}`}
          activa={vista}
          pegada
          className="mb-4"
          secciones={secciones.map((v) => ({
            clave: v.valor,
            titulo: v.etiqueta,
            href: `/seguimiento/codigo?${new URLSearchParams({ codigo, ...(v.valor === 'etapas' ? {} : { vista: v.valor }) })}#seccion-elegida`,
          }))}
        />

        {resumen && (
          <div className="grid grid-cols-3 gap-3">
            <Indicador
              titulo="Etapas"
              valor={`${resumen.etapas_terminadas} de ${resumen.etapas}`}
              tono={resumen.etapas_vencidas > 0 ? 'peligro' : 'neutro'}
              pie={
                resumen.etapas_vencidas > 0
                  ? `${resumen.etapas_vencidas} ${resumen.etapas_vencidas === 1 ? 'vencida' : 'vencidas'}`
                  : resumen.etapa_actual
                    ? `Ahora: ${resumen.etapa_actual}`
                    : 'Terminadas'
              }
            />
            <Indicador titulo="Materiales" valor={String(resumen.materiales)} pie="Líneas en la lista de Diseño" />
            <Indicador
              titulo="Planos"
              valor={String(resumen.planos)}
              tono={resumen.planos_por_recibir > 0 ? 'aviso' : 'neutro'}
              pie={resumen.planos_por_recibir > 0 ? `${resumen.planos_por_recibir} por recibir` : 'Vigentes'}
            />
          </div>
        )}

        <div id="seccion-elegida" className="space-y-5">
          {vista === 'cotizacion' ? (
            <CotizacionDelCodigo
              codigo={codigo}
              cotizacion={cotizacion}
            />
          ) : vista === 'verificacion' ? (
            <VistaVerificacion codigo={codigo} />
          ) : vista === 'materiales' ? (
            <VistaMateriales codigo={codigo} />
          ) : vista === 'ficha' ? (
            <VistaFichaTecnica codigo={codigo} ve={veFicha === true} />
          ) : vista === 'planos' ? (
            <VistaPlanos codigo={codigo} />
          ) : (
            <VistaEtapas codigo={codigo} />
          )}
        </div>
      </div>
    </>
  )
}
