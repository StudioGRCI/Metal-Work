import { ListaDeSubcontratos, type ParamsSubcontratos } from '../../subcontratos/lista'

export const metadata = { title: 'Subcontratos de mano de obra' }

/**
 * Los soldadores y demás oficios que el taller contrata por fuera para
 * producción: Recursos Humanos los registra por código interno y área, los vincula
 * y sube sus recibos por honorarios; Producción reporta su avance en el reporte
 * diario y aquí se ve (migración 20261201500000).
 */
export default async function PaginaSubcontratosDeManoDeObra({ searchParams }: { searchParams: Promise<ParamsSubcontratos> }) {
  return <ListaDeSubcontratos tipoFijo="MANO_OBRA" ruta="/rrhh/subcontratos" searchParams={searchParams} />
}
