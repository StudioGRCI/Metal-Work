import { DetalleDeSubcontrato } from '../../../subcontratos/[id]/detalle'

export const metadata = { title: 'Subcontrato de mano de obra' }

export default async function PaginaSubcontratoDeManoDeObra({ params, searchParams }: PageProps<'/rrhh/subcontratos/[id]'>) {
  const { id } = await params
  return <DetalleDeSubcontrato id={id} searchParams={searchParams} tipoDeLaRuta="MANO_OBRA" />
}
