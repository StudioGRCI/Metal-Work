import { cookies } from 'next/headers'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { AvisoTope } from '@/components/estructura/paginacion'
import { Tarjeta, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { AvisosEnElCelular, EnlaceATusAparatos, TusAparatos } from '@/components/estructura/avisos-en-el-celular'
import { avisosSinLeer, misAparatosDeAvisos, misNotificaciones } from '@/lib/datos/notificaciones'
import { GALLETA_DEL_APARATO, leerLaGalleta } from '@/lib/dominio/avisos-celular'
import { exigirSesion } from '@/lib/sesion'

import { FiltroAvisos } from './filtro-avisos'
import { ListaAvisos } from './lista-avisos'

export const metadata = { title: 'Avisos' }

const TOPE = 200

/**
 * Todos los avisos, no solo los últimos veinte de la campana.
 *
 * En un día movido los avisos de la mañana se caían de la campana sin haberse
 * leído y no había dónde recuperarlos. Acá están los últimos doscientos, con
 * los sin leer primero si se pide.
 */
export default async function PaginaAvisos({ searchParams }: PageProps<'/avisos'>) {
  const perfil = await exigirSesion()
  const params = await searchParams
  const ver = params.ver === 'sin-leer' ? 'sin-leer' : null
  // Qué aparato es este, para marcarlo en la lista: lo dice la galleta de este navegador.
  const galleta = leerLaGalleta((await cookies()).get(GALLETA_DEL_APARATO)?.value)
  const direccionDeEste = galleta?.usuario === perfil.id ? galleta.endpoint : null

  const [avisos, sinLeer, aparatos] = await Promise.all([
    misNotificaciones(TOPE, ver === 'sin-leer'),
    avisosSinLeer(),
    misAparatosDeAvisos(direccionDeEste),
  ])

  return (
    <>
      <EncabezadoPagina
        migas={[{ titulo: 'Avisos' }]}
        titulo="Avisos"
        ayuda="Lo que el circuito te fue dejando: cada uno lleva a la pantalla donde se resuelve."
        acciones={
          // La lista de celulares va al pie, debajo de hasta doscientos avisos:
          // sin esto, quien perdió el celular no sabe que está ahí.
          aparatos?.length ? <EnlaceATusAparatos ids={aparatos.map((ap) => ap.id)} /> : undefined
        }
      />

      <FiltroAvisos sinLeer={sinLeer} params={params} activo={ver} />

      <div className="space-y-5">
        <Tarjeta className="overflow-hidden">
          <ListaAvisos avisos={avisos} sinLeer={sinLeer} />
        </Tarjeta>

        <AvisoTope mostradas={avisos.length} tope={TOPE} />

        {/* Al pie, para consultar: se activa una vez. En el teléfono, activar en
            este; en el monitor, solo la lista, para quitar el celular perdido. */}
        <Tarjeta className={aparatos?.length !== 0 ? undefined : 'lg:hidden'}>
          <TarjetaCuerpo className="space-y-4">
            <div className="lg:hidden">
              <AvisosEnElCelular usuario={perfil.id} titulo />
            </div>
            {aparatos === null ? (
              // Sin la lista, quien perdió el celular no sabría que todavía le llegan ahí.
              <p role="alert" className="rounded-xl bg-peligro-suave p-3 text-xs text-peligro" data-sin-lista-de-aparatos>
                No se pudo leer la lista de tus celulares. Vuelve a cargar la pantalla para ver dónde te llegan los avisos.
              </p>
            ) : (
              aparatos.length > 0 && <TusAparatos aparatos={aparatos} />
            )}
          </TarjetaCuerpo>
        </Tarjeta>
      </div>
    </>
  )
}
