'use client'

import { MessageSquareText } from 'lucide-react'
import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { cuentaDelMetrado } from '@/lib/dominio/metrado-rq'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { cantidad } from '@/lib/format'

import { sustentarInsumos } from './acciones'

export type InsumoPorSustentar = {
  item: number
  descripcion: string
  cantidad: number
  unidad: string
  metrado: number | null
  pedido_antes: number
  exceso: number
  planos: string | null
  /** El último sustento que se escribió: se corrige encima. */
  sustento: string | null
  /**
   * Si ese sustento todavía espera el visto. Si no (el código del RQ,
   * la cantidad o el material cambiaron después), hay que enviarlo de nuevo.
   */
  espera: boolean
  /** La nota con que no se autorizó: hay que sustentarlo de nuevo. */
  rechazo: string | null
}

/**
 * Quien pidió cuenta por qué cada insumo necesita más de lo que dice el metrado
 * de Diseño (DKS, 20/11/2026: «Sustento y visto de Diseño»). Una ventana para
 * todos los que se pasan: quien da el visto los lee juntos. El visto lo da
 * Requerimientos desde la migración 20261203400000; `autoriza` dice si quien
 * escribe es de ese puesto, para no mandarlo a esperar a otro.
 */
export function SustentarInsumos({
  id,
  numero,
  insumos,
  autoriza = false,
  claveDelAviso,
}: {
  id: string
  numero: string
  insumos: InsumoPorSustentar[]
  autoriza?: boolean
  /**
   * Dónde se dice «Sustento guardado»: con clave, en `AvisoDelSustento` de esa
   * clave, que no se va si la tarjeta cambia de lugar al guardar (lo que el
   * colaborador de Diseño sustenta, arriba de su lista de OT).
   */
  claveDelAviso?: string
}) {
  const [abierta, setAbierta] = useState(false)
  const [listo, setListo] = useEstadoCompartido<{ texto: string; n: number } | null>(claveDelAviso, null)
  const { alEnviar, enviando, error } = useEnvio(
    sustentarInsumos,
    (r) => {
      setAbierta(false)
      // En el aviso de lugar fijo se dice de qué RQ es: hay varias tarjetas.
      const texto = r.mensaje ?? 'Sustento guardado.'
      setListo({ texto: claveDelAviso ? `${numero}: ${texto}` : texto, n: (listo?.n ?? 0) + 1 })
    },
    { documento: id },
  )
  const yaEnviado = insumos.every((i) => i.espera)
  return (
    <div className="space-y-1">
      <Boton
        type="button"
        tamano="sm"
        variante={yaEnviado ? 'contorno' : 'primario'}
        onClick={() => {
          setListo(null)
          setAbierta(true)
        }}
      >
        <MessageSquareText aria-hidden className="size-4" />
        {yaEnviado ? 'Corregir el sustento' : 'Escribir el sustento'}
      </Boton>
      {/* Siempre montado: el aviso que nace con su texto no se anuncia. Con clave, lo dice `AvisoDelSustento`. */}
      {!claveDelAviso && (
        <p role="status" className={listo ? 'text-xs text-exito' : 'sr-only'}>
          {listo && <span key={listo.n}>{listo.texto}</span>}
        </p>
      )}
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Sustento · ${numero}`}
        descripcion={`Cuenta por qué cada insumo necesita más de lo que dice el metrado de Diseño: el plano que cambió, la merma, la pieza que se repone. ${
          autoriza
            ? 'Después le das tu visto en «Insumos por autorizar», y con él Almacén revisa el requerimiento.'
            : 'Requerimientos lo autoriza o no, y Almacén revisa el requerimiento después.'
        }`}
        ancho="lg"
      >
        <form onSubmit={alEnviar} className="space-y-5">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={enviando} className="space-y-5">
            {insumos.map((i) => (
              <div key={i.item} className="space-y-2" data-sustento={i.item}>
                <input type="hidden" name="item" value={i.item} />
                <div className="text-sm">
                  <p className="text-texto">
                    <span className="tabular font-semibold">
                      Ítem {i.item} · {cantidad(i.cantidad)} {i.unidad}
                    </span>{' '}
                    {i.descripcion}
                  </p>
                  <p className="text-xs text-texto-suave">{cuentaDelMetrado(i, i.unidad)}</p>
                  {i.rechazo && (
                    <p className="mt-1 text-xs text-peligro">
                      <span className="font-medium">No se autorizó:</span> {i.rechazo}
                    </p>
                  )}
                </div>
                <Campo etiqueta={`Por qué hace falta (ítem ${i.item})`} htmlFor={`sustento-${id}-${i.item}`} requerido>
                  <AreaTexto
                    id={`sustento-${id}-${i.item}`}
                    name={`sustento-${i.item}`}
                    rows={2}
                    required
                    minLength={10}
                    maxLength={500}
                    defaultValue={i.rechazo ? '' : (i.sustento ?? '')}
                    placeholder="Por ejemplo: el plano P-03 R2 agregó dos travesaños; se cortó mal una plancha y se repone."
                  />
                </Campo>
              </div>
            ))}
          </fieldset>
          {error && <AvisoEnfocado rol="alert">{error}</AvisoEnfocado>}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando}>
              {autoriza ? 'Guardar el sustento' : 'Enviar a Requerimientos'}
            </Boton>
          </div>
        </form>
      </Ventana>
    </div>
  )
}

/**
 * «Sustento guardado» de las tarjetas que comparten `claveDelAviso`, en un
 * lugar fijo: la tarjeta que se sustenta pasa a esperar el visto y cambia de
 * lugar (o se pliega), y su aviso se iba con ella.
 */
export function AvisoDelSustento({ clave }: { clave: string }) {
  const [listo] = useEstadoCompartido<{ texto: string; n: number } | null>(clave, null)
  return (
    <p role="status" className={listo ? 'text-sm text-exito' : 'sr-only'} data-sustento-guardado={listo ? '' : undefined}>
      {listo && <span key={listo.n}>{listo.texto}</span>}
    </p>
  )
}
