'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'

import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import type { OtParaCorregir, PlantillaParaLaOt } from '@/lib/datos/crear-ot'
import { navegarSiEsDeLaPestana, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { TarjetasDeLaFicha, useFichaEditable } from '../../ficha-editable'
import { corregirFichaDeLaOt } from './acciones'

const SIN_CAMBIOS = 'No cambiaste nada de la ficha ni de los accesorios: corrige lo que haga falta antes de guardar la versión nueva.'

/** Lo que se guardaría, en el mismo texto que viaja: para saber si algo cambió. */
function huella(ponerEn: (datos: FormData) => void) {
  const datos = new FormData()
  ponerEn(datos)
  return `${datos.get('ficha')}|${datos.get('accesorios')}`
}

/**
 * La corrección de la ficha de una OT emitida en el sistema (entrega 1, parte
 * 2): el motivo, que queda en la OT y en el PDF, y la ficha con sus accesorios
 * tal como están, para cambiarlos con las mismas tarjetas con que se emitió.
 * La versión que nace se decide al abrir: si mientras tanto otra persona guardó
 * otra, la base lo dice en vez de pisarla.
 */
export function FormularioCorregirFicha({ ot, plantillas }: { ot: OtParaCorregir; plantillas: PlantillaParaLaOt[] | null }) {
  const router = useRouter()
  const editor = useFichaEditable({ fichaInicial: ot.ficha, plantillaInicial: ot.plantillaId, fichaQueFallo: null })
  // Como estaba al abrir: el editor todavía no se tocó en la primera pintada.
  const [alAbrir] = useState(() => huella(editor.ponerEn))
  const [sinCambios, setSinCambios] = useState(false)
  const version = ot.versionQueSigue

  const { alEnviar, enviando, resultado, error } = useEnvio(
    corregirFichaDeLaOt,
    (r, desde) => {
      if (r.datos && !r.datos.yaEstaba) {
        const { url, ...dicho } = idaALaOt(r.datos)
        navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
      }
    },
    { refrescar: false, siSeVa: { que: 'la corrección de la ficha', enlace: 'Volver a corregir la ficha' } },
  )
  const guardada = resultado?.ok && resultado.datos ? idaALaOt(resultado.datos) : null
  const trabado = enviando || Boolean(guardada)

  const campoMotivo = useRef<HTMLTextAreaElement>(null)
  const avisoError = useRef<HTMLParagraphElement>(null)
  const errorMotivo = error && /^(Escribe por qué se corrige|El motivo)/.test(error) ? error : null
  useCursorAlRechazo(enviando, error, () => (errorMotivo ? campoMotivo.current : avisoError.current))

  function enviar(evento: FormEvent<HTMLFormElement>) {
    if (!editor.revisar(evento)) return
    if (huella(editor.ponerEn) === alAbrir) {
      evento.preventDefault()
      setSinCambios(true)
      requestAnimationFrame(() => avisoError.current?.focus())
      return
    }
    setSinCambios(false)
    alEnviar(evento, (datos) => {
      datos.set('orden_id', ot.id)
      datos.set('version', String(version))
      editor.ponerEn(datos)
    })
  }

  const aviso = errorMotivo ? null : (error ?? (sinCambios ? SIN_CAMBIOS : null))

  return (
    <form onSubmit={enviar} className="max-w-4xl space-y-5" data-corregir-ficha-form>
      <fieldset disabled={trabado} className="min-w-0 space-y-5">
        <Tarjeta>
          <TarjetaCabecera
            titulo={`Versión ${version}`}
            ayuda="El PDF de la versión nueva reemplaza al anterior como el que vale; los anteriores quedan en los archivos de la OT. El número de la OT no cambia."
          />
          <TarjetaCuerpo className="space-y-4">
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-3">
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">OT</dt>
                <dd className="font-mono text-lg font-semibold text-texto tabular" data-numero-de-la-ot>
                  {ot.numero}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Emitida</dt>
                <dd className="text-sm text-texto">{fecha(ot.emitidaEn)}</dd>
                <dd className="text-xs text-texto-suave">{ot.emitidaPor}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-xs text-texto-suave">Va a quedar</dt>
                <dd className="text-sm text-texto" data-version-que-sigue={version}>
                  {version === 2 ? 'Versión 2, la primera corrección' : `Versión ${version}, reemplaza a la ${version - 1}`}
                </dd>
              </div>
            </dl>
            <Campo
              etiqueta="Motivo de la corrección"
              htmlFor="corregir-motivo"
              ayuda="Por qué se corrige: queda en la OT, en su historia y en el PDF de la versión nueva"
              error={errorMotivo ?? undefined}
              requerido
            >
              <AreaTexto
                ref={campoMotivo}
                id="corregir-motivo"
                name="motivo"
                required
                minLength={5}
                maxLength={500}
                rows={3}
                placeholder="El cliente pidió la tolva de 4 mm en vez de 3 mm"
              />
            </Campo>
          </TarjetaCuerpo>
        </Tarjeta>

        <TarjetasDeLaFicha editor={editor} plantillas={plantillas} tipoCarroceriaId={ot.tipoCarroceriaId} />
      </fieldset>

      {aviso && (
        <p ref={avisoError} tabIndex={-1} role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-sm text-peligro outline-none">
          {aviso}
        </p>
      )}

      <YaQuedo ida={guardada} aMedias={guardada?.yaEstaba} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-texto-suave text-pretty">
          Al guardar, el sistema arma el PDF de la versión {version} sin precios ni forma de pago, y avisa a Diseño, Producción y Gerencia.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <EnlaceBoton href={`/ordenes/${ot.id}`} variante="contorno">
            Cancelar
          </EnlaceBoton>
          <Boton type="submit" tamano="lg" cargando={enviando} disabled={Boolean(guardada) || editor.leyendo} className="w-full sm:w-auto" data-guardar-version>
            {`Guardar la versión ${version}`}
          </Boton>
        </div>
      </div>
    </form>
  )
}

function idaALaOt(o: { id: string; numero: string; version: number; yaEstaba?: boolean }) {
  return {
    url: `/ordenes/${o.id}?corregida=${o.version}`,
    dice: o.yaEstaba
      ? `La versión ${o.version} de la OT ${o.numero} ya había quedado guardada la primera vez que la enviaste: lo que cambiaste después no se guardó.`
      : `La ficha de la OT ${o.numero} quedó en la versión ${o.version}.`,
    enlace: 'Ver la OT',
    yaEstaba: Boolean(o.yaEstaba),
  }
}
