import { DetalleDeSubcontrato } from './detalle'

export const metadata = { title: 'Subcontrato' }

export default async function PaginaSubcontrato({ params, searchParams }: PageProps<'/subcontratos/[id]'>) {
  const { id } = await params
  return <DetalleDeSubcontrato id={id} searchParams={searchParams} tipoDeLaRuta="OTRO" />
}
