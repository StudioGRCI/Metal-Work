import { FichaDeContratista } from '../../../../subcontratos/contratistas/ficha'

export const metadata = { title: 'Ficha del contratista' }

export default async function PaginaFichaDeContratistaDeManoDeObra({ params }: PageProps<'/rrhh/subcontratos/contratistas/[id]'>) {
  const { id } = await params
  return <FichaDeContratista id={id} enRrhh />
}
