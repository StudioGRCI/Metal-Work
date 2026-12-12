import { notFound, redirect } from 'next/navigation'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { nombresDelEquipoDeDiseno, obtenerEvaluacionDiseno, personalParaEvaluar } from '@/lib/datos/evaluaciones-diseno'
import { PERMISOS_DE_EVALUAR } from '@/lib/dominio/evaluacion-diseno'
import { hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { FormularioEvaluacion } from '../../formulario'
import { esUuid } from '@/lib/utils'

export const metadata = { title: 'Corregir evaluación de desempeño' }

export default async function PaginaCorregirEvaluacion({ params }: PageProps<'/diseno/evaluaciones/[id]/editar'>) {
  const perfil = await exigirPermiso([...PERMISOS_DE_EVALUAR])
  const deDiseno = puede(perfil, 'diseno.evaluar')
  const { id } = await params
  if (!esUuid(id)) notFound()
  const [e, nombres, personal] = await Promise.all([
    obtenerEvaluacionDiseno(id),
    deDiseno ? nombresDelEquipoDeDiseno() : Promise.resolve([]),
    personalParaEvaluar(),
  ])
  if (!e) notFound()
  // Enviada o recibida ya no se corrige; la base lo rechazaría igual.
  if (e.evaluador_id !== perfil.id || (e.estado !== 'BORRADOR' && e.estado !== 'OBSERVADA')) {
    redirect(`/diseno/evaluaciones/${id}`)
  }
  const delaCuenta = e.evaluador_nombre === `${perfil.nombres} ${perfil.apellidos}`.trim()
  return (
    <>
      <EncabezadoPagina
        migas={[
          { titulo: 'Evaluación de desempeño', ruta: '/diseno/evaluaciones' },
          { titulo: e.evaluado_nombre, ruta: `/diseno/evaluaciones/${id}` },
          { titulo: 'Corregir' },
        ]}
        titulo={`Corregir la evaluación de ${e.evaluado_nombre}`}
        descripcion={e.estado === 'OBSERVADA' && e.observacion
          ? `Recursos Humanos pidió: «${e.observacion}». Después de guardar, reenvíala desde su ficha.`
          : 'Sigue en borrador: después de guardar, envíala desde su ficha.'}
      />
      <Tarjeta>
        <TarjetaCuerpo>
          <FormularioEvaluacion
            hoy={hoyLima()}
            nombres={nombres}
            personal={personal}
            areaDeOmision={deDiseno ? 'Ingeniería' : ''}
            inicial={{
              id: e.id,
              trabajador_id: e.trabajador_id,
              evaluado_nombre: e.evaluado_nombre,
              puesto: e.puesto,
              area_servicio: e.area_servicio,
              // El de la cuenta del puesto («DISEÑO METAL WORK») no es quien evalúa: se deja en blanco para escribirlo.
              evaluador_nombre: delaCuenta ? '' : e.evaluador_nombre,
              // El cargo acompaña al nombre de la cuenta: si el nombre se deja para escribirlo, el cargo también.
              evaluador_cargo: delaCuenta ? '' : e.evaluador_cargo,
              fecha_ingreso: e.fecha_ingreso,
              fecha_evaluacion: e.fecha_evaluacion,
              respuestas: e.respuestas,
              comentarios: e.comentarios,
            }}
          />
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}
