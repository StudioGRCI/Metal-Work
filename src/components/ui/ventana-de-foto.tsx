'use client'

import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { fotosParaEnviar, hayFallidas, hayPorReintentar, haySubiendo, SelectorFotos, useFotosDelEnvio } from '@/components/avance/selector-fotos'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { useAccion, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

/** La foto vigente de algo: su ruta y, si se pudo firmar, su enlace. */
export type FotoVigente = { ruta: string; url: string | null }

type Accion = (previo: unknown, formulario: FormData) => Promise<ResultadoAccion>

/** Lo que recibe el botón que abre la ventana: `url` es nula si no hay foto o si no se pudo abrir. */
export type BotonDeLaFoto = { abrir: () => void; url: string | null; alRomperse: () => void }

/**
 * La ventana de la única foto que lleva algo: un material del inventario, el
 * diseño de un código interno. La muestra en grande y, a quien la `pone`, le
 * deja ponerla, cambiarla y quitarla.
 *
 * La foto sube al elegirla (achicada y sin lo que la cámara anota dentro) y se
 * guarda con «Guardar la foto». Cambiarla o quitarla deja la anterior en el
 * registro. Corrige lo que la pantalla muestra: la ventana se cierra con la
 * pantalla ya puesta al día (`corrige`).
 *
 * `poner` recibe `campos`, `foto` (la ruta recién subida) y `antes` (la que la
 * pantalla mostraba, o vacío); `quitar`, `campos` y `foto`, la que se ve.
 */
export function VentanaDeFoto({
  titulo,
  descripcion,
  cosa = 'foto',
  foto,
  pone,
  campos,
  documento,
  bucket,
  maximoMb,
  ladoMaximo,
  prefijoRuta,
  poner,
  quitar: accionQuitar,
  rotulo,
  consejo,
  alQuitar,
  ancho = 'md',
  conEnlace = false,
  alDecir,
  boton,
}: {
  titulo: string
  descripcion?: string
  /** Cómo se llama en los textos. */
  cosa?: 'foto' | 'imagen'
  foto: FotoVigente | null
  /** Pone, cambia y quita la foto. Los demás la miran. */
  pone: boolean
  /** De qué es: viajan a las dos acciones. */
  campos: Record<string, string>
  /** El documento del formulario (`useEnvio`): su id o su código. */
  documento: string
  bucket: string
  maximoMb: number
  ladoMaximo?: number
  prefijoRuta: string
  poner: Accion
  quitar: Accion
  /** El título del campo cuando todavía no hay ninguna. */
  rotulo: string
  consejo: string
  /** Qué pasa al quitarla, en una frase, después de «¿Quitar la foto?». */
  alQuitar: string
  ancho?: 'md' | 'lg' | 'xl'
  /** Debajo de la foto, el enlace para abrirla en su tamaño. */
  conEnlace?: boolean
  /**
   * Lo que se guardó, para la región de la lista: la fila puede irse al
   * ponerse al día (con «Sin foto», la que recibió su foto sale del filtro) y
   * se llevaría una región suya sin que el lector la oyera.
   */
  alDecir: (texto: string) => void
  boton: (b: BotonDeLaFoto) => ReactNode
}) {
  const [abierta, setAbierta] = useState(false)
  // Con foto, la ventana la muestra; «Cambiar la foto» abre el selector.
  const [cambiando, setCambiando] = useState(false)
  const [quitando, setQuitando] = useState(false)
  // El enlace firmado que no cargó (venció a la hora, o se cortó): se dice en vez de un cuadro vacío.
  const [rota, setRota] = useState<string | null>(null)
  const url = foto?.url && foto.url !== rota ? foto.url : null
  // El botón tocado desaparece («Cambiar», «Quitar», «No») y el cursor caía a la
  // página, detrás de la ventana: va a lo que ocupó su lugar.
  const irA = useRef<'elegir' | 'pregunta' | 'cambiar' | null>(null)
  const elegir = useRef<HTMLFieldSetElement>(null)
  const pregunta = useRef<HTMLParagraphElement>(null)
  const botonCambiar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const va = irA.current
    irA.current = null
    if (va) ({ elegir, pregunta, cambiar: botonCambiar })[va].current?.focus()
  }, [cambiando, quitando])
  const delEnvio = useFotosDelEnvio(bucket)
  const { fotos, setFotos } = delEnvio
  const Nombre = cosa === 'foto' ? 'Foto' : 'Imagen'
  const Icono = cosa === 'foto' ? Camera : ImagePlus
  const envio = useEnvio(
    delEnvio.conFotos(poner),
    (r) => {
      alDecir(`${r.mensaje ?? `${Nombre} guardada.`} ${titulo}.`)
      setAbierta(false)
    },
    { corrige: true, documento },
  )
  const quitar = useAccion(
    accionQuitar,
    (r) => {
      alDecir(`${r.mensaje ?? `${Nombre} quitada.`} ${titulo}.`)
      setAbierta(false)
    },
    { corrige: true, documento },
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

  function empezarACambiar() {
    irA.current = 'elegir'
    setCambiando(true)
  }

  function dejarDeCambiar() {
    delEnvio.cerrar()
    envio.limpiar()
    irA.current = 'cambiar'
    setCambiando(false)
  }

  function preguntarSiQuitar(si: boolean) {
    irA.current = si ? 'pregunta' : 'cambiar'
    if (!si) quitar.limpiar()
    setQuitando(si)
  }

  return (
    <>
      {boton({ abrir, url, alRomperse: () => setRota(foto?.url ?? null) })}

      <Ventana abierta={abierta} alCerrar={cerrar} titulo={titulo} descripcion={descripcion} ancho={ancho}>
        <div className="space-y-4">
          {foto &&
            (url ? (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`${Nombre} de ${titulo}`}
                  onError={() => setRota(url)}
                  // Mientras se cambia, chica: el selector y «Guardar» quedan a la vista en un teléfono bajo.
                  className={cn(
                    'w-full rounded-[var(--radius-base)] border border-borde object-contain',
                    // Un dibujo se guarda sobre blanco: con el fondo del tema salía entre dos franjas.
                    cosa === 'imagen' ? 'bg-white' : 'bg-superficie-2',
                    cambiando ? 'max-h-32' : 'max-h-[55vh]',
                  )}
                  data-foto-grande=""
                />
                {conEnlace && !cambiando && !quitando && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center text-sm font-medium text-acento hover:underline sm:min-h-0"
                  >
                    Abrir en su tamaño
                  </a>
                )}
              </div>
            ) : (
              <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-6 text-center text-sm text-texto-suave">
                No se pudo abrir la {cosa} ahora. Recarga la pantalla para verla.
              </p>
            ))}

          {pone && foto && !cambiando && !quitando && (
            <div className="flex flex-wrap gap-2">
              <Boton ref={botonCambiar} type="button" variante="contorno" onClick={empezarACambiar} data-cambiar-foto="">
                <Icono aria-hidden className="size-4" />
                Cambiar la {cosa}
              </Boton>
              <Boton type="button" variante="fantasma" onClick={() => preguntarSiQuitar(true)} data-quitar-foto="">
                <Trash2 aria-hidden className="size-4" />
                Quitar la {cosa}
              </Boton>
            </div>
          )}

          {pone && foto && quitando && (
            <div className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3">
              <p ref={pregunta} tabIndex={-1} className="text-sm text-texto outline-none">
                ¿Quitar la {cosa}? {alQuitar}
              </p>
              {quitar.error && (
                <p role="alert" className="text-sm text-peligro">
                  {quitar.error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Boton type="button" variante="contorno" disabled={quitar.enviando} onClick={() => preguntarSiQuitar(false)}>
                  No
                </Boton>
                <Boton
                  type="button"
                  variante="peligro"
                  cargando={quitar.enviando}
                  data-confirmar-quitar-foto=""
                  onClick={() => {
                    const datos = new FormData()
                    for (const [nombre, valor] of Object.entries(campos)) datos.set(nombre, valor)
                    datos.set('foto', foto.ruta)
                    quitar.ejecutar(datos)
                  }}
                >
                  Sí, quitarla
                </Boton>
              </div>
            </div>
          )}

          {/* Se quitó con la ventana abierta: no llegó la respuesta de «Sí, quitarla» y la
              pantalla se puso al día, o la quitó otra persona. Quedaba en blanco. */}
          {!foto && !cambiando && (
            <div className="space-y-3">
              <AvisoEnfocado aviso>
                Esta {cosa} ya no está puesta: se quitó. La anterior queda guardada como registro.
              </AvisoEnfocado>
              <div className="flex justify-end">
                <Boton type="button" variante="contorno" onClick={cerrar}>
                  Cerrar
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
              {Object.entries(campos).map(([nombre, valor]) => (
                <input key={nombre} type="hidden" name={nombre} value={valor} />
              ))}
              <input type="hidden" name="antes" value={foto?.ruta ?? ''} />
              {/* Trabado mientras se envía: una foto elegida o quitada entonces no iba con el envío. */}
              <fieldset ref={elegir} tabIndex={-1} disabled={envio.enviando} className="min-w-0 space-y-1 outline-none">
                <legend className="text-sm font-medium text-texto">{foto ? `La ${cosa} nueva` : rotulo}</legend>
                <p className="text-xs text-texto-suave">{consejo}</p>
                <SelectorFotos
                  fotos={fotos}
                  alCambiar={setFotos}
                  prefijoRuta={prefijoRuta}
                  maximo={1}
                  bucket={bucket}
                  comprimir="siempre"
                  maximoMb={maximoMb}
                  titulo={null}
                  cosa={cosa}
                  ladoMaximo={ladoMaximo}
                />
                {hayPorReintentar(fotos) && !subiendo && <p className="pt-2 text-sm text-peligro">La {cosa} no subió: vuelve a intentarlo, o quítala con la ✕ y elige otra.</p>}
              </fieldset>
              <PieDeVentana
                error={envio.error}
                enviando={envio.enviando}
                alCancelar={foto ? dejarDeCambiar : cerrar}
                texto={subiendo ? `Esperando la ${cosa}…` : `Guardar la ${cosa}`}
                disabled={subiendo || fallidas || !lista}
              />
            </form>
          )}
        </div>
      </Ventana>
    </>
  )
}
