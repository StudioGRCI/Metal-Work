'use client'

import { Camera, ImageOff, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { fotosParaEnviar, hayFallidas, haySubiendo, SelectorFotos, useFotosDelEnvio } from '@/components/avance/selector-fotos'
import { Boton } from '@/components/ui/boton'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { BUCKET_FOTOS_MATERIALES, MAXIMO_MB_FOTO_MATERIAL } from '@/lib/dominio/almacen'
import { useAccion, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

import { ponerFotoMaterial, quitarFotoMaterial } from './acciones'

/** La foto de un material en la fila del inventario: su ruta y, si se pudo firmar, su enlace. */
export type FotoDeLaFila = { ruta: string; url: string | null }

const CUADRO = 'size-14 shrink-0 overflow-hidden rounded-[var(--radius-base)] border md:size-12'

/**
 * El cuadro de la foto al lado del nombre del material. Con foto, la muestra y
 * la abre en grande al tocarla. Sin foto, Almacén (`pone`) ve un cuadro con la
 * cámara para ponerla; los demás, un cuadro vacío que solo guarda el lugar
 * (`conHueco`), para que los nombres queden en columna cuando otros sí tienen.
 *
 * La foto sube al elegirla (achicada y sin lo que la cámara anota dentro) y se
 * guarda con «Guardar la foto». Cambiarla o quitarla deja la anterior en el
 * registro. Corrige lo que la fila muestra: la ventana se cierra con la fila ya
 * puesta al día (`corrige`).
 */
export function FotoDelMaterial({
  material,
  descripcion,
  codigo,
  foto,
  pone,
  cuentaId,
  alDecir,
}: {
  material: string
  descripcion: string
  codigo: string
  foto: FotoDeLaFila | null
  /** Almacén (`almacen.recibir`): pone, cambia y quita la foto. */
  pone: boolean
  cuentaId: string
  /**
   * Lo que se guardó, para la región de la lista: la fila puede irse al
   * ponerse al día (con «Sin foto», la que recibió su foto sale del filtro) y
   * se llevaría una región suya sin que el lector la oyera.
   */
  alDecir: (texto: string) => void
}) {
  const [abierta, setAbierta] = useState(false)
  // Con foto, la ventana la muestra; «Cambiar la foto» abre el selector.
  const [cambiando, setCambiando] = useState(false)
  const [quitando, setQuitando] = useState(false)
  // El enlace firmado que no cargó (venció a la hora, o se cortó): se dice en vez de un cuadro vacío.
  const [rota, setRota] = useState<string | null>(null)
  const url = foto?.url && foto.url !== rota ? foto.url : null
  const delEnvio = useFotosDelEnvio(BUCKET_FOTOS_MATERIALES)
  const { fotos, setFotos } = delEnvio
  const envio = useEnvio(
    delEnvio.conFotos(ponerFotoMaterial),
    (r) => {
      alDecir(`${r.mensaje ?? 'Foto guardada.'} ${descripcion}.`)
      setAbierta(false)
    },
    { corrige: true, documento: material },
  )
  const quitar = useAccion(
    quitarFotoMaterial,
    (r) => {
      alDecir(`${r.mensaje ?? 'Foto quitada.'} ${descripcion}.`)
      setAbierta(false)
    },
    { corrige: true, documento: material },
  )
  const subiendo = haySubiendo(fotos)
  const fallidas = hayFallidas(fotos)
  const lista = fotosParaEnviar(fotos).length === 1

  function abrir() {
    envio.limpiar()
    quitar.limpiar()
    delEnvio.abrir()
    setCambiando(!foto)
    setQuitando(false)
    alDecir('')
    setAbierta(true)
  }

  function cerrar() {
    delEnvio.cerrar()
    setAbierta(false)
  }

  function dejarDeCambiar() {
    delEnvio.cerrar()
    envio.limpiar()
    setCambiando(false)
  }

  const etiqueta = foto ? `Ver la foto de ${descripcion}` : `Poner la foto de ${descripcion}`

  return (
    <>
      {foto || pone ? (
        <button
          type="button"
          onClick={abrir}
          aria-label={etiqueta}
          data-foto-material={foto ? 'con' : 'sin'}
          className={cn(
            CUADRO,
            'relative grid place-items-center outline-offset-2',
            foto ? 'border-borde bg-superficie-2 hover:opacity-90' : 'border-dashed border-borde-fuerte text-texto-suave hover:bg-superficie-2 hover:text-texto',
          )}
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" loading="lazy" decoding="async" onError={() => setRota(url)} className="absolute inset-0 size-full object-cover" />
          ) : foto ? (
            <ImageOff aria-hidden className="size-5 text-texto-suave" />
          ) : (
            <Camera aria-hidden className="size-5" />
          )}
        </button>
      ) : (
        // Solo guarda el ancho, para que los nombres queden en columna: con alto y
        // fondo, cada fila crecía y se leía como una foto que no cargó.
        <span aria-hidden className="w-14 shrink-0 md:w-12" />
      )}

      <Ventana abierta={abierta} alCerrar={cerrar} titulo={descripcion} descripcion={codigo} ancho="md">
        <div className="space-y-4">
          {foto &&
            (url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt={`Foto de ${descripcion}`}
                onError={() => setRota(url)}
                // Mientras se cambia, chica: el selector y «Guardar» quedan a la vista en un teléfono bajo.
                className={cn(
                  'w-full rounded-[var(--radius-base)] border border-borde bg-superficie-2 object-contain',
                  cambiando ? 'max-h-32' : 'max-h-[55vh]',
                )}
                data-foto-grande=""
              />
            ) : (
              <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-6 text-center text-sm text-texto-suave">
                No se pudo abrir la foto ahora. Recarga la pantalla para verla.
              </p>
            ))}

          {pone && foto && !cambiando && !quitando && (
            <div className="flex flex-wrap gap-2">
              <Boton type="button" variante="contorno" onClick={() => setCambiando(true)} data-cambiar-foto="">
                <Camera aria-hidden className="size-4" />
                Cambiar la foto
              </Boton>
              <Boton type="button" variante="fantasma" onClick={() => setQuitando(true)} data-quitar-foto="">
                <Trash2 aria-hidden className="size-4" />
                Quitar la foto
              </Boton>
            </div>
          )}

          {pone && foto && quitando && (
            <div className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3">
              <p className="text-sm text-texto">¿Quitar la foto? El material queda sin foto; la de ahora se guarda como registro.</p>
              {quitar.error && (
                <p role="alert" className="text-sm text-peligro">
                  {quitar.error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Boton type="button" variante="contorno" disabled={quitar.enviando} onClick={() => setQuitando(false)}>
                  No
                </Boton>
                <Boton
                  type="button"
                  variante="peligro"
                  cargando={quitar.enviando}
                  data-confirmar-quitar-foto=""
                  onClick={() => {
                    const datos = new FormData()
                    datos.set('material', material)
                    datos.set('foto', foto.ruta)
                    quitar.ejecutar(datos)
                  }}
                >
                  Sí, quitarla
                </Boton>
              </div>
            </div>
          )}

          {pone && cambiando && (
            <form
              onSubmit={(e) =>
                envio.alEnviar(e, (datos) => datos.set('foto', fotosParaEnviar(fotos)[0]?.ruta_storage ?? ''))
              }
              className="space-y-4"
            >
              <input type="hidden" name="material" value={material} />
              <input type="hidden" name="antes" value={foto?.ruta ?? ''} />
              {/* Trabado mientras se envía: una foto elegida o quitada entonces no iba con el envío. */}
              <fieldset disabled={envio.enviando} className="min-w-0 space-y-1">
                <legend className="text-sm font-medium text-texto">{foto ? 'La foto nueva' : 'La foto del material'}</legend>
                <p className="text-xs text-texto-suave">Una sola, de cerca y con buena luz: que se reconozca sin leer el código.</p>
                <SelectorFotos
                  fotos={fotos}
                  alCambiar={setFotos}
                  prefijoRuta={`${cuentaId}/${material}`}
                  maximo={1}
                  bucket={BUCKET_FOTOS_MATERIALES}
                  comprimir="siempre"
                  maximoMb={MAXIMO_MB_FOTO_MATERIAL}
                  titulo={null}
                />
                {fallidas && !subiendo && <p className="pt-2 text-sm text-peligro">La foto no subió: vuelve a intentarlo o elige otra.</p>}
              </fieldset>
              <PieDeVentana
                error={envio.error}
                enviando={envio.enviando}
                alCancelar={foto ? dejarDeCambiar : cerrar}
                texto={subiendo ? 'Esperando la foto…' : 'Guardar la foto'}
                disabled={subiendo || fallidas || !lista}
              />
            </form>
          )}
        </div>
      </Ventana>
    </>
  )
}
