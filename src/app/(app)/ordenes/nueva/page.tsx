import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { plantillasParaLaOt } from '@/lib/datos/crear-ot'
import { reclamoParaAbrirSuOt } from '@/lib/datos/garantias'
import { catalogosOrden } from '@/lib/datos/ordenes'
import { exigirPermiso, puede } from '@/lib/sesion'
import { createClient } from '@/lib/supabase/server'

import { FormularioOrden } from './formulario-orden'

export const metadata = { title: 'Orden sin cotización' }

const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaginaNuevaOrden({ searchParams }: PageProps<'/ordenes/nueva'>) {
  const perfil = await exigirPermiso('ordenes.crear')
  const params = await searchParams
  // Desde un reclamo de garantía (A.2): la OT nace con su cliente, su unidad y lo
  // que reclama, y al registrarse queda enlazada a él. Solo si quien la abre es
  // quien enlaza (`garantias.atender`) y el reclamo todavía espera su OT.
  const pedido = typeof params.reclamo === 'string' && FORMA_DE_ID.test(params.reclamo) ? params.reclamo : null
  // El número que sigue y las plantillas de la ficha, para hacerla en el sistema
  // (plan de las OT en el sistema, entrega 1, parte 3). Si alguno no se lee, la
  // pantalla lo dice y la orden se puede registrar igual.
  const supabase = await createClient()
  const [catalogos, reclamo, numero, plantillas] = await Promise.all([
    catalogosOrden(),
    pedido && puede(perfil, 'garantias.atender') ? reclamoParaAbrirSuOt(pedido) : Promise.resolve(null),
    supabase.rpc('numero_de_la_proxima_ot'),
    plantillasParaLaOt().catch(() => null),
  ])

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Órdenes de trabajo', ruta: '/ordenes' }, { titulo: 'Sin cotización' }]}
        titulo="Orden sin cotización"
        ayuda="Para una reparación, una garantía o un trabajo que no salió de una cotización. Se hace aquí mismo: el número sale de la serie y el sistema arma su PDF con la ficha, sin precios; si pasa algo, se puede subir el PDF de su papel con su número. La de una cotización se crea desde «Cotización». Nace por aprobar: Gerencia la aprueba, y recién ahí se generan sus etapas."
      />
      {/* El aviso del reclamo sin efecto lo pinta el formulario: al registrarse la
          OT la página se repinta, y no debe decir «nace sin él» junto a «quedó registrada». */}
      <FormularioOrden
        catalogos={catalogos}
        numeroDelSistema={numero.error ? null : (numero.data ?? null)}
        plantillas={plantillas}
        reclamo={reclamo}
        reclamoSinEfecto={pedido && !reclamo ? pedido : null}
      />
    </>
  )
}
