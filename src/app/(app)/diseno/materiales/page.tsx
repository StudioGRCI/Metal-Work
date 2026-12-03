import { exigirPermiso, puede } from '@/lib/sesion'

import { ListaDeCodigosDeDiseno } from '../codigo/lista'

export const metadata = { title: 'Gestión de materiales' }

export default async function Pagina({ searchParams }: PageProps<'/diseno/materiales'>) {
  // La lista la carga el colaborador de Diseño y la corrige el supervisor (observaciones de Diseño, 2026-12-02).
  const perfil = await exigirPermiso(['diseno.codigos', 'diseno.materiales'])
  return <ListaDeCodigosDeDiseno vista="materiales" params={await searchParams} completo={puede(perfil, 'diseno.codigos')} />
}
