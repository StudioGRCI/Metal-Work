'use client'

import { useRouter } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { laPestanaEsDeOtraCuenta, refrescarSiEsDeLaPestana, sePuedePonerAlDia } from '@/lib/envio'
import { cn } from '@/lib/utils'

/** Lo que dicen la base y la acción cuando lo que se decide ya no es lo que la pantalla mostraba. */
const CAMBIO = /cambió mientras la mirabas/
/** Con qué documento empieza esa frase: «La OC-0001-MW». */
const elDocumento = (error: string) => error.slice(0, error.search(CAMBIO)).trim()

/**
 * Qué se manda al decidir sobre un documento que otro puede corregir. `visto` es
 * lo que la pantalla muestra; `error`, el rechazo del envío.
 *
 * Con un motivo a medio escribir se manda lo que se veía al empezarlo, no lo que
 * la tarjeta muestre después: la pantalla se pone al día sola, y la versión 2
 * quedaba rechazada con la observación de la 1. Tampoco lo cambia cerrar y volver
 * a abrir si lo escrito sigue ahí (`empezar(true)`). Cuando el rechazo ya dijo que
 * cambió, se manda lo primero que la pantalla mostró después (`avisado`): si
 * vuelve a cambiar, la base lo dice otra vez. `nacio` es lo que mostraba al llegar
 * el rechazo: si ya no era lo que se mandó, vale solo mientras siga ahí, porque la
 * base pudo hablar de una versión más nueva que esa. Si la corrección se deshizo,
 * la pantalla muestra otra vez lo que se vio, y va eso.
 *
 * `fijar` va al enviar y al cerrar: lo que ya se avisó no se repite, y un rechazo
 * que llegue con el formulario cerrado, que nadie leyó, no cuenta como avisado.
 */
export function useLoQueSeVio(visto: string, error: string | null) {
  const [vio, setVio] = useState(visto)
  const [avisado, setAvisado] = useState<{ error: string; nacio: string; visto: string } | null>(null)
  const cambio = error !== null && CAMBIO.test(error)
  if (cambio && avisado?.error !== error) setAvisado({ error, nacio: visto, visto })
  else if (cambio && avisado && avisado.visto === avisado.nacio && visto !== avisado.nacio) setAvisado({ ...avisado, visto })
  const manda = cambio && visto !== vio && avisado?.error === error ? avisado.visto : vio
  const mirar = (loVisto: string) => {
    setVio(loVisto)
    setAvisado(null)
  }
  return { vio, manda, empezar: (conBorrador = false) => mirar(conBorrador ? vio : visto), fijar: () => mirar(manda) }
}

/**
 * El rechazo de «Aprobar» o «Rechazar», con el cursor puesto en él: el botón que
 * se tocó pudo quedar lejos, y en el teléfono el aviso salía debajo de la barra.
 *
 * Si lo que se decide cambió mientras se miraba, «Ver lo de ahora» pone la
 * pantalla al día sin perder lo escrito. En cuanto la pantalla se pone al día, con
 * ese botón o sola, el rojo deja de ser cierto: queda en ámbar que cambió, sin
 * repetir las cifras que ya se leyeron. Son las del momento del rechazo, y si otro
 * la corrigió dos veces decían un monto junto a una tarjeta que ya mostraba otro.
 *
 * El ámbar se lleva el cursor solo si se pidió con el botón de este aviso. Si la
 * pantalla se puso al día sola, cambia en su sitio: con el cursor, un rojo sin
 * atender hacía saltar la página a su tarjeta mientras se miraba otra, y el dedo
 * caía en un «Aprobar» que no era. Si el cursor estaba en ese botón, que se va con
 * el rojo, pasa al aviso sin mover la página: caía detrás de la ventana.
 */
export function RechazoDeLaDecision({
  error,
  vio,
  visto,
  alDia = 'La tarjeta ya muestra lo de ahora: revísala antes de decidir.',
}: {
  error: string
  /** Lo que se mandó con la decisión (`useLoQueSeVio`). */
  vio: string
  /** Lo que la pantalla muestra ahora. */
  visto: string
  /** Lo que se dice cuando la pantalla ya muestra lo de ahora. */
  alDia?: string
}) {
  const router = useRouter()
  const [poniendo, iniciar] = useTransition()
  // El aviso nace con cada rechazo: lo que se mandó y lo que se veía son los de ese envío.
  const [alNacer] = useState({ mandado: vio, visto })
  const [alCorriente, setAlCorriente] = useState(false)
  const [pedida, setPedida] = useState(false)
  const [enElBoton, setEnElBoton] = useState(false)
  const [seFueElBoton, setSeFueElBoton] = useState(false)
  const [sinRespuesta, setSinRespuesta] = useState(false)
  const cambio = CAMBIO.test(error)
  if (cambio && visto !== alNacer.visto && !alCorriente) {
    setAlCorriente(true)
    setSeFueElBoton(enElBoton)
  }
  const enAmbar = cambio && alCorriente

  function verLoDeAhora() {
    setSinRespuesta(false)
    iniciar(async () => {
      // Sin conexión, pedir la página se la llevaba entera, con lo escrito.
      const sePuede = await sePuedePonerAlDia()
      startTransition(() => {
        if (!sePuede) return setSinRespuesta(true)
        refrescarSiEsDeLaPestana(router)
        // Con otra cuenta en la pestaña, el refresco espera a que vuelva la de la pantalla.
        if (laPestanaEsDeOtraCuenta()) return
        setAlCorriente(true)
        setPedida(true)
      })
    })
  }

  return (
    <div className="order-last w-full space-y-2">
      {/* La `key` lo vuelve a montar, y con eso toma el cursor. Sin ella, el mismo párrafo cambia en su sitio. */}
      <AvisoEnfocado
        key={pedida ? 'pedida' : seFueElBoton ? 'sin-su-boton' : 'respuesta'}
        rol={enAmbar ? 'status' : 'alert'}
        aviso={enAmbar}
        sinQuitarloAQuienEscribe={pedida}
        sinMoverLaPagina={seFueElBoton && !pedida}
        className={cn(
          'rounded-[var(--radius-base)] px-3 py-2',
          enAmbar ? 'bg-aviso-suave text-texto' : 'bg-peligro-suave',
          // El cursor trae a la vista el aviso, y con él su botón, que es la salida.
          cambio && !enAmbar && 'scroll-mb-16',
        )}
      >
        {!enAmbar
          ? error
          : visto === alNacer.mandado
            ? `${elDocumento(error)} volvió a como la viste: ya puedes decidir.`
            : `${elDocumento(error)} cambió mientras la mirabas. ${alDia}`}
      </AvisoEnfocado>
      {cambio && !enAmbar && (
        <Boton
          type="button"
          variante="contorno"
          tamano="sm"
          ocupado={poniendo}
          onClick={verLoDeAhora}
          onFocus={() => setEnElBoton(true)}
          onBlur={() => setEnElBoton(false)}
        >
          Ver lo de ahora
        </Boton>
      )}
      {sinRespuesta && !enAmbar && (
        <p role="alert" className="text-sm text-peligro">
          No se pudo traer lo de ahora: revisa la conexión y vuelve a tocar el botón. Si sigue igual, vuelve a cargar la pantalla.
        </p>
      )}
    </div>
  )
}
