import { ListaDeSubcontratos, type ParamsSubcontratos } from './lista'

export const metadata = { title: 'Subcontratos' }

/**
 * Los subcontratos de Administración (los demás trabajos de terceros), y para
 * Tesorería, Gerencia y Contabilidad, los dos tipos. Los de mano de obra los lleva
 * Recursos Humanos en `/rrhh/subcontratos` (migración 20261201500000).
 */
export default async function PaginaSubcontratos({ searchParams }: { searchParams: Promise<ParamsSubcontratos> }) {
  return <ListaDeSubcontratos ruta="/subcontratos" searchParams={searchParams} />
}
