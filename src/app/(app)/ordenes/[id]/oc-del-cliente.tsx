'use client'

import { Upload } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'

import { Boton } from '@/components/ui/boton'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { MAXIMO_ADJUNTO_MB, subirAdjunto } from '@/lib/adjuntos'
import {
  decirElRechazoSiSeFue,
  type DeFormulario,
  laPestanaEsDeOtraCuenta,
  mientrasSeEnvia,
  motivoDelFallo,
  OtraCuentaEnLaPestana,
  partida,
  refrescarSiEsDeLaPestana,
  type SiSeVa,
  useFormularioMontado,
  yaSeResolvio,
} from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'
import { fechaHora } from '@/lib/format'
import { NO_QUEDO_SIN_RESPUESTA } from '@/lib/subida-privada'

import { type AdjuntoEnPantalla, FilaAdjunto } from './archivos-de-orden'

const ACEPTA = 'application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png'
const NO_SUBIO_OTRA_CUENTA = 'No se subió: en otra pestaña entró otra cuenta. Cuando vuelva la tuya, elígela otra vez.'
const SI_SE_VA: SiSeVa = { que: 'la OC del cliente', enlace: 'Volver a la orden' }

// Las órdenes cuya OC está subiendo: un solo envío por orden, aunque la tarjeta se desmonte y vuelva.
const subidasEnCurso = new Set<string>()

/**
 * La orden de compra que mandó el cliente, junto a su OT (observaciones de
 * Administración, pedido 4, 2026-12-10). La sube Administración apenas la
 * recibe, en PDF o en foto, y se guarda al elegirla, como el PDF de la orden.
 * La ven solo quienes ven los montos de la OT (`ve_lo_comercial_de_la_ot`,
 * migración 20261210700000): la planta no recibe esta tarjeta ni el archivo.
 *
 * Puede haber más de una (una ampliación, la OC corregida): todas quedan, la
 * más nueva arriba, y se quita la que no va.
 */
export function OcDelCliente({ ordenId, ocs, puedeSubir, anulada = false }: { ordenId: string; ocs: AdjuntoEnPantalla[]; puedeSubir: boolean; anulada?: boolean }) {
  const router = useRouter()
  const [subiendo, setSubiendo] = useEstadoCompartido(`oc-cliente:${ordenId}:subiendo`, false, { guardar: true })
  const [elegido, setElegido] = useEstadoCompartido<File | null>(`oc-cliente:${ordenId}:elegido`, null, { guardar: true })
  const [avisoSubida, setAvisoSubida] = useEstadoCompartido<string | null>(`oc-cliente:${ordenId}:aviso-subida`, null, { guardar: true })
  // Lo que se hizo no es de un envío en camino: se va al salir de la orden.
  const [aviso, setAviso] = useEstadoCompartido<string | null>(`oc-cliente:${ordenId}:aviso`, null)
  const [error, setError] = useState<string | null>(null)
  const [, iniciar] = useTransition()
  const instancia = useFormularioMontado()
  // Con una OC ya puesta el campo se abre con «Subir otra», como lo que ya existe.
  const [otra, setOtra] = useState(false)
  const pide = puedeSubir && (ocs.length === 0 || otra || Boolean(elegido))
  useEffect(() => {
    if (pide && avisoSubida) yaSeResolvio(`oc-cliente:${ordenId}`, instancia)
  }, [pide, avisoSubida, ordenId, instancia])

  const campo = useRef<HTMLInputElement>(null)
  const botonOtra = useRef<HTMLButtonElement>(null)
  const zona = useRef<HTMLDivElement>(null)
  const focoA = useRef<'campo' | 'boton' | null>(null)
  useEffect(() => {
    const quien = focoA.current
    const destino = quien === 'campo' ? campo.current : quien === 'boton' ? (botonOtra.current ?? zona.current) : null
    if (!destino) return
    focoA.current = null
    const activo = document.activeElement
    if (quien === 'boton' && activo && activo !== document.body && activo !== campo.current) return
    destino.focus()
    destino.scrollIntoView({ block: quien === 'campo' ? 'center' : 'nearest' })
  }, [pide])

  function alQuitar(quitada: AdjuntoEnPantalla) {
    setAviso(`Se quitó ${quitada.nombre_archivo}, del ${fechaHora(quitada.creado_en)}`.replace(/\.?$/, '.'))
    ;(botonOtra.current ?? zona.current)?.focus()
  }

  async function subir(archivo: File | undefined) {
    if (!archivo || subidasEnCurso.has(ordenId)) return
    // Se marca antes de revisar el archivo, que espera: dos elecciones seguidas
    // dejaban dos OC (auditoría de la entrega 2).
    subidasEnCurso.add(ordenId)
    setError(null)
    setAviso(null)
    const noSirve = await revisarArchivo(archivo, ACEPTA, MAXIMO_ADJUNTO_MB)
    setElegido(archivo)
    setAvisoSubida(noSirve)
    if (noSirve) return void subidasEnCurso.delete(ordenId)
    // Se sube al elegirla, sin pasar por `useAccion`: se mira la sesión aquí.
    if (laPestanaEsDeOtraCuenta()) {
      subidasEnCurso.delete(ordenId)
      return setAvisoSubida(NO_SUBIO_OTRA_CUENTA)
    }
    setSubiendo(true)
    const desde = partida()
    const de: DeFormulario = { instancia, campos: `oc-cliente:${ordenId}` }
    await mientrasSeEnvia(async (entro) => {
      try {
        const r = await subirAdjunto(ordenId, archivo, 'OC_CLIENTE')
        if (!r.ok) {
          setAvisoSubida(r.error === NO_QUEDO_SIN_RESPUESTA ? 'No quedó, no llegó la respuesta: toca para elegirla otra vez' : r.error)
          decirElRechazoSiSeFue(desde, r.error === NO_QUEDO_SIN_RESPUESTA ? 'La respuesta no llegó y no quedó: elígela otra vez.' : r.error, SI_SE_VA, { de, documento: `oc-cliente:${ordenId}` })
          return
        }
        entro()
        setElegido(null)
        setOtra(false)
        focoA.current = 'boton'
        setAviso(r.mensaje ?? 'OC del cliente guardada en la orden.')
        iniciar(() => refrescarSiEsDeLaPestana(router))
      } catch (e) {
        const motivo = e instanceof OtraCuentaEnLaPestana ? NO_SUBIO_OTRA_CUENTA : motivoDelFallo(e, 'No se pudo guardar. Revisa la señal y vuelve a elegirla.')
        setAvisoSubida(motivo)
        decirElRechazoSiSeFue(desde, motivo, SI_SE_VA, { de, documento: `oc-cliente:${ordenId}` })
      } finally {
        subidasEnCurso.delete(ordenId)
        setSubiendo(false)
      }
    }, de)
  }

  return (
    <Tarjeta id="oc-del-cliente" data-oc-del-cliente={ocs.length}>
      <TarjetaCabecera
        titulo="OC del cliente"
        ayuda="La orden de compra que mandó el cliente por este trabajo. La sube Administración; la ven Administración, Contabilidad, Tesorería y Gerencia, no la planta."
        acciones={
          puedeSubir &&
          !pide && (
            <Boton
              ref={botonOtra}
              variante="secundario"
              tamano="sm"
              onClick={() => {
                focoA.current = 'campo'
                setOtra(true)
              }}
            >
              <Upload aria-hidden className="size-3.5" />
              Subir otra
            </Boton>
          )
        }
      />
      <TarjetaCuerpo className="space-y-4">
        <div ref={zona} tabIndex={-1} className="outline-none">
          {ocs.length === 0 ? (
            <p className="text-sm text-texto-suave" data-sin-oc>
              {anulada ? 'La orden está anulada: ya no recibe la OC del cliente.' : <>Todavía no se subió la OC del cliente.{!puedeSubir && ' La sube Administración.'}</>}
            </p>
          ) : (
            <ul className="divide-y divide-borde">
              {ocs.map((a) => (
                <FilaAdjunto key={a.id} adjunto={a} ordenId={ordenId} alQuedarArchivo={setError} alQuitar={alQuitar} />
              ))}
            </ul>
          )}
        </div>
        {pide && (
          <div className="space-y-1.5">
            <ElegirArchivo
              ref={campo}
              id={`subir-oc-${ordenId}`}
              aria-label="Subir la OC del cliente"
              accept={ACEPTA}
              texto="Subir la OC del cliente"
              hastaMb={MAXIMO_ADJUNTO_MB}
              archivo={elegido}
              aviso={avisoSubida}
              estado={subiendo ? 'Subiendo…' : null}
              disabled={subiendo}
              onChange={(e) => void subir(e.target.files?.[0])}
            />
            {ocs.length > 0 && !subiendo && (
              <Boton
                variante="fantasma"
                tamano="sm"
                onClick={() => {
                  focoA.current = 'boton'
                  setOtra(false)
                  setElegido(null)
                  setAvisoSubida(null)
                }}
              >
                No subir otra
              </Boton>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro">
            {error}
          </p>
        )}
        <p role="status" className={aviso ? 'text-xs font-medium text-exito' : 'sr-only'}>
          {aviso}
        </p>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}
