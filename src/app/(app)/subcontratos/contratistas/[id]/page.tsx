import { FichaDeContratista } from '../ficha'

export const metadata = { title: 'Ficha del contratista' }

export default async function PaginaFichaDeContratista({ params }: PageProps<'/subcontratos/contratistas/[id]'>) {
  const { id } = await params
  return <FichaDeContratista id={id} enRrhh={false} />
}
