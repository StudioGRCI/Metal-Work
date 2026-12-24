'use client'

import { Check, Minus, X } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import type { ControlDocumental, PuntoDocumental } from '@/lib/datos/logistica'
import { useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { marcarDocumentoNoAplica } from './acciones'

type Punto = {
  clave: keyof Omit<ControlDocumental, 'tiene_cuenta'>
  nombre: string
  marcable?: 'GUIA' | 'INFORME'
  /** Femenino: «Volver a pedirla». */
  femenino?: boolean
  /** Quién lo trae, si no es quien mira la lista: el voucher lo sube Tesorería al pagar. */
  quien?: string
}

/** En el orden en que los pidió Administración (pedido 17): la OS, la conformidad, la factura y lo que aplica. */
const PUNTOS: Punto[] = [
  { clave: 'aprobada', nombre: 'Orden de servicio aprobada' },
  // Un documento: el acta firmada por el supervisor, no el paso «Conforme» de la OS.
  { clave: 'conformidad', nombre: 'Conformidad del ingeniero supervisor (acta firmada)' },
  { clave: 'comprobante', nombre: 'Factura, boleta o recibo' },
  { clave: 'guia', nombre: 'Guía de remisión', marcable: 'GUIA', femenino: true },
  { clave: 'informe', nombre: 'Informe del servicio del proveedor', marcable: 'INFORME' },
  { clave: 'detraccion', nombre: 'Voucher del pago de la detracción', quien: 'lo sube Tesorería al pagarla' },
]

const ESTADO: Record<PuntoDocumental, { texto: string; clase: string; Icono: typeof Check }> = {
  TIENE: { texto: 'Está', clase: 'text-exito', Icono: Check },
  FALTA: { texto: 'Falta', clase: 'text-aviso', Icono: X },
  NO_APLICA: { texto: 'No aplica', clase: 'text-texto-suave', Icono: Minus },
}

/**
 * El control documental de una OS (observaciones de Administración, pedido
 * 17): cada documento que pide y si está, falta o no aplica, como lo dice la
 * base (`control_documental_de_servicios`). La guía y el informe aplican según
 * el trabajo: quien adjunta los documentos los marca «no aplica»; la detracción
 * no aplica sola cuando la OS no la lleva. Plegado: se consulta, y en la fila
 * ya dice cuántos faltan.
 */
export function ControlDocumentalDeServicio({
  ordenServicioId,
  numero,
  control,
  marca,
  porAprobar,
}: {
  ordenServicioId: string
  numero: string
  control: ControlDocumental | null
  /** Mientras Gerencia no decide, la aprobación no «falta»: está por aprobarse. */
  porAprobar: boolean
  /** Quien adjunta sus documentos marca la guía y el informe como «no aplica». */
  marca: boolean
}) {
  if (!control) {
    return <p className="text-xs text-texto-suave">No se pudo leer el control documental: recarga la pantalla.</p>
  }
  const faltan = PUNTOS.filter((p) => control[p.clave] === 'FALTA').length
  const aplican = PUNTOS.filter((p) => control[p.clave] !== 'NO_APLICA').length
  const estan = aplican - faltan
  return (
    <Pliegue
      titulo={
        <span className={cn('text-xs', faltan > 0 ? 'text-texto' : 'text-exito')}>
          Documentos: {estan} de {aplican}
          {faltan > 0 && <span className="whitespace-nowrap text-texto-suave">{` · falta${faltan === 1 ? '' : 'n'} ${faltan}`}</span>}
        </span>
      }
      data-control-documental={numero}
    >
      <ul className="space-y-2" aria-label={`Control documental de la ${numero}`}>
        {PUNTOS.map((p) => {
          const e = ESTADO[control[p.clave]]
          const texto = p.clave === 'aprobada' && control.aprobada === 'FALTA' && porAprobar ? 'Por aprobar' : e.texto
          return (
            // El ícono a la izquierda y, al lado, el documento con su estado debajo: en la
            // columna angosta del monitor, todo en un renglón se partía pieza por pieza.
            <li key={p.clave} className="flex items-start gap-2 text-xs" data-punto-documental={p.clave} data-estado={control[p.clave]}>
              <e.Icono aria-hidden className={cn('mt-0.5 size-3.5 shrink-0', e.clase)} />
              <div className="min-w-0 flex-1">
                <p className="text-texto">{p.nombre}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={e.clase}>
                    {texto}
                    {p.quien && control[p.clave] === 'FALTA' && <span className="text-texto-suave">{` · ${p.quien}`}</span>}
                    {/* El comprobante solo deja de pedirse en la que no lleva IGV: en la caja chica puede no haber. */}
                    {p.clave === 'comprobante' && control.comprobante === 'NO_APLICA' && ': la orden no lleva IGV. Si el proveedor dio boleta o recibo, adjúntalo'}
                  </span>
                  {marca && p.marcable && control[p.clave] !== 'TIENE' && (
                    <MarcarNoAplica
                      ordenServicioId={ordenServicioId}
                      documento={p.marcable}
                      noAplica={control[p.clave] === 'NO_APLICA'}
                      nombre={p.nombre}
                      femenino={Boolean(p.femenino)}
                    />
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Pliegue>
  )
}

/**
 * Un toque: «Marcar que no aplica» o «Volver a pedirla». Dice lo que hace, con
 * borde: «No aplica» a secas se leía como un estado más junto al «Falta».
 * Corrige lo que la fila muestra, así que espera a la pantalla al día.
 */
function MarcarNoAplica({
  ordenServicioId,
  documento,
  noAplica,
  nombre,
  femenino,
}: {
  ordenServicioId: string
  documento: 'GUIA' | 'INFORME'
  noAplica: boolean
  nombre: string
  femenino: boolean
}) {
  const accion = noAplica ? `Volver a pedirl${femenino ? 'a' : 'o'}` : 'Marcar que no aplica'
  const [aviso, setAviso] = useState<string | null>(null)
  const { alEnviar, enviando, error } = useEnvio(marcarDocumentoNoAplica, (r) => setAviso(r.mensaje ?? null), {
    corrige: true,
    documento: `${ordenServicioId}:${documento}`,
  })
  return (
    <form
      onSubmit={(e) => {
        setAviso(null)
        alEnviar(e)
      }}
      className="contents"
    >
      <input type="hidden" name="orden_servicio_id" value={ordenServicioId} />
      <input type="hidden" name="documento" value={documento} />
      <input type="hidden" name="no_aplica" value={noAplica ? 'no' : 'si'} />
      <Boton
        type="submit"
        tamano="sm"
        variante="contorno"
        cargando={enviando}
        // Empieza con lo que se ve, para quien lo pide por voz; después, de qué documento es.
        aria-label={`${accion}: ${nombre.toLowerCase()}`}
        data-marcar-no-aplica={documento}
      >
        {accion}
      </Boton>
      <span role="status" className={aviso && !error ? 'basis-full text-texto-suave' : 'sr-only'}>{error ? '' : (aviso ?? '')}</span>
      {error && <span role="alert" className="basis-full text-peligro">{error}</span>}
    </form>
  )
}
