import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { nombresDelEquipoDeDiseno, personalParaEvaluar } from '@/lib/datos/evaluaciones-diseno'
import { PERMISOS_DE_EVALUAR } from '@/lib/dominio/evaluacion-diseno'
import { hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { FormularioEvaluacion } from '../formulario'

export const metadata = { title: 'Nueva evaluación de desempeño' }

export default async function PaginaNuevaEvaluacion() {
  const perfil = await exigirPermiso([...PERMISOS_DE_EVALUAR])
  const deDiseno = puede(perfil, 'diseno.evaluar')
  const [nombres, personal] = await Promise.all([deDiseno ? nombresDelEquipoDeDiseno() : Promise.resolve([]), personalParaEvaluar()])
  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Evaluación de desempeño', ruta: '/diseno/evaluaciones' }, { titulo: 'Nueva' }]}
        titulo="Nueva evaluación de desempeño"
        ayuda="Se guarda como borrador: la revisas en su ficha y desde ahí la envías a Recursos Humanos."
      />
      <Tarjeta>
        <TarjetaCuerpo>
          <FormularioEvaluacion hoy={hoyLima()} nombres={nombres} personal={personal} areaDeOmision={deDiseno ? 'Ingeniería' : ''} />
        </TarjetaCuerpo>
      </Tarjeta>
    </>
  )
}
