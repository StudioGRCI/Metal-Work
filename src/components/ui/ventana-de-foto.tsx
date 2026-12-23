'use client'

import { Camera, FileText, ImagePlus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { fotosParaEnviar, hayFallidas, hayPorReintentar, haySubiendo, SelectorFotos, useFotosDelEnvio } from '@/components/avance/selector-fotos'
import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { useAccion, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'

/**
 * La foto vigente de algo: su ruta, si se pudo firmar su enlace y, si salió de un
 * PDF, dónde se abre (`enlaceDelPdf`) o, a quien no lo puede abrir, qué se le dice (`nota`).
 */
export type FotoVigente = { ruta: string; url: string | null; enlaceDelPdf?: string | null; nota?: string | null }

type Accion = (previo: unknown, formulario: FormData) => Promise<ResultadoAccion>

/** Lo que recibe el botón que abre la ventana: `url` es nula si no hay foto o si no se pudo abrir. */
export type BotonDeLaFoto = { abrir: () => void; url: string | null; alRomperse: () => void }

/** Los textos de cada cosa, con su artículo: «la foto» de un material, «el diseño» de un código. */
const TEXTOS = {
  foto: {
    nombre: 'Foto',
    la: 'la foto',
    deAhora: 'La foto de ahora',
    Nueva: 'La foto nueva',
    guardada: 'Foto guardada.',
    quitada: 'Foto quitada.',
    noSeAbrio: 'No se pudo abrir la foto ahora. Recarga la pantalla para verla.',
    siQuitar: 'Sí, quitarla',
    yaNoEsta: 'Esta foto ya no está puesta: se quitó. La anterior queda guardada como registro.',
    lista: 'Foto lista para guardar.',
    enDuda: (de: string, que: 'guardó' | 'quitó') => `No se sabe si la foto de ${de} se ${que}: no llegó la respuesta.`,
    seActualizo: 'El sistema se actualizó mientras tenías la pantalla abierta: la foto no se guardó. Vuelve a cargar la pantalla y elígela otra vez.',
    noSubio: 'Si no sube, quítala con la ✕ y elige otra.',
  },
  diseno: {
    nombre: 'Diseño',
    la: 'el diseño',
    deAhora: 'El diseño de ahora',
    Nueva: 'El diseño nuevo',
    guardada: 'Diseño guardado.',
    quitada: 'Diseño quitado.',
    noSeAbrio: 'No se pudo abrir el diseño ahora. Recarga la pantalla para verlo.',
    siQuitar: 'Sí, quitarlo',
    yaNoEsta: 'Este diseño ya no está puesto: se quitó. El anterior queda guardado como registro.',
    lista: 'Diseño listo para guardar.',
    enDuda: (de: string, que: 'guardó' | 'quitó') => `No se sabe si el diseño de ${de} se ${que}: no llegó la respuesta.`,
    seActualizo: 'El sistema se actualizó mientras tenías la pantalla abierta: el diseño no se guardó. Vuelve a cargar la pantalla y elígelo otra vez.',
    noSubio: 'Si no sube, quítalo con la ✕ y elige otro.',
  },
} as const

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
 * pantalla mostraba, o vacío); `quitar`, `campos` y `foto`, la que se ve. Con
 * `hastaMbPdf` también se puede elegir un PDF: su primera hoja es la imagen, y
 * `poner` recibe además `pdf`, la ruta del archivo completo (o vacío).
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
  hastaMbPdf,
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
  /** Cómo se llama en los textos. El diseño se ve entero y sobre blanco. */
  cosa?: keyof typeof TEXTOS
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
  hastaMbPdf?: number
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
   * se llevaría una región suya sin que el lector la oyera. Con `enDuda` no
   * llegó la respuesta: mientras la fila siga, lo dice su ventana; si se fue con
   * ella, solo queda la lista para decirlo.
   */
  alDecir: (texto: string, enDuda?: boolean) => void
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
  const textos = TEXTOS[cosa]
  const delEnvio = useFotosDelEnvio(bucket, undefined, undefined, { seActualizo: textos.seActualizo })
  const { fotos, setFotos } = delEnvio
  const subiendo = haySubiendo(fotos)
  // Al elegir se va el botón de elegir; al quitar con la ✕, la ✕, y al reintentar,
  // «Reintentar»: mismo cuidado.
  useEffect(() => {
    if (document.activeElement === document.body) elegir.current?.focus()
  }, [fotos.length, subiendo])
  const Icono = cosa === 'foto' ? Camera : ImagePlus
  const envio = useEnvio(
    delEnvio.conFotos(poner),
    (r) => {
      alDecir(`${r.mensaje ?? textos.guardada} ${titulo}.`)
      setAbierta(false)
    },
    { corrige: true, documento, alQuedarEnDuda: () => alDecir(textos.enDuda(titulo, 'guardó'), true), alYaEntrar: () => alDecir('') },
  )
  const quitar = useAccion(
    accionQuitar,
    (r) => {
      alDecir(`${r.mensaje ?? textos.quitada} ${titulo}.`)
      setAbierta(false)
    },
    { corrige: true, documento, alQuedarEnDuda: () => alDecir(textos.enDuda(titulo, 'quitó'), true), alYaEntrar: () => alDecir('') },
  )
  const fallidas = hayFallidas(fotos)
  const lista = fotosParaEnviar(fotos).length === 1
  const abreElPdf = foto?.enlaceDelPdf ?? null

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
          {foto && (
            <div className="space-y-2">
              {cambiando && <p className="text-sm font-medium text-texto">{textos.deAhora}</p>}
              {url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt={`${textos.nombre} de ${titulo}`}
                  onError={() => setRota(url)}
                  // Mientras se cambia, chica: el selector y «Guardar» quedan a la vista en un teléfono bajo.
                  className={cn(
                    'w-full rounded-[var(--radius-base)] border border-borde object-contain',
                    // Un dibujo se guarda sobre blanco: con el fondo del tema salía entre dos franjas.
                    cosa === 'diseno' ? 'bg-white' : 'bg-superficie-2',
                    cambiando ? 'max-h-24' : 'max-h-[55vh]',
                  )}
                  data-foto-grande=""
                />
              ) : (
                <p className="rounded-[var(--radius-base)] bg-superficie-2 px-3 py-6 text-center text-sm text-texto-suave">{textos.noSeAbrio}</p>
              )}
              {foto.nota && !cambiando && !quitando && (
                <p className="text-sm text-texto-suave" data-nota-del-diseno="">
                  {foto.nota}
                </p>
              )}
              {!cambiando && !quitando && (abreElPdf || (conEnlace && url)) && (
                <a
                  href={abreElPdf ?? url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-acento hover:underline sm:min-h-0"
                  data-visor-nombre={titulo}
                  data-abrir-diseno={abreElPdf ? 'pdf' : 'imagen'}
                >
                  {abreElPdf && <FileText aria-hidden className="size-4" />}
                  {abreElPdf ? 'Abrir el PDF completo' : 'Abrir en su tamaño'}
                </a>
              )}
            </div>
          )}

          {pone && foto && !cambiando && !quitando && (
            <div className="flex flex-wrap gap-2">
              <Boton ref={botonCambiar} type="button" variante="contorno" onClick={empezarACambiar} data-cambiar-foto="">
                <Icono aria-hidden className="size-4" />
                Cambiar {textos.la}
              </Boton>
              <Boton type="button" variante="fantasma" onClick={() => preguntarSiQuitar(true)} data-quitar-foto="">
                <Trash2 aria-hidden className="size-4" />
                Quitar {textos.la}
              </Boton>
            </div>
          )}

          {pone && foto && quitando && (
            <div className="space-y-3 rounded-[var(--radius-base)] border border-borde p-3">
              <p ref={pregunta} tabIndex={-1} className="text-sm text-texto outline-none">
                ¿Quitar {textos.la}? {alQuitar}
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
                  {textos.siQuitar}
                </Boton>
              </div>
            </div>
          )}

          {/* Se quitó con la ventana abierta: no llegó la respuesta de «Sí, quitarla» y la
              pantalla se puso al día, o la quitó otra persona. Quedaba en blanco. */}
          {!foto && !cambiando && (
            <div className="space-y-3">
              <AvisoEnfocado aviso>{textos.yaNoEsta}</AvisoEnfocado>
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
                envio.alEnviar(e, (datos) => {
                  datos.set('foto', fotosParaEnviar(fotos)[0]?.ruta_storage ?? '')
                  if (hastaMbPdf) datos.set('pdf', fotos.find((f) => f.ruta)?.pdf?.ruta ?? '')
                })
              }
              className="space-y-4"
            >
              {Object.entries(campos).map(([nombre, valor]) => (
                <input key={nombre} type="hidden" name={nombre} value={valor} />
              ))}
              <input type="hidden" name="antes" value={foto?.ruta ?? ''} />
              {/* Trabado mientras se envía: una foto elegida o quitada entonces no iba con el envío. */}
              <fieldset ref={elegir} tabIndex={-1} disabled={envio.enviando} className="min-w-0 space-y-1 outline-none">
                <legend className="text-sm font-medium text-texto">{foto ? textos.Nueva : rotulo}</legend>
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
                  cosa={cosa === 'diseno' ? 'imagen' : 'foto'}
                  ladoMaximo={ladoMaximo}
                  hastaMbPdf={hastaMbPdf}
                />
                {/* Siempre montada: la que nace con su texto no se anuncia. */}
                <p role="status" className="sr-only" data-estado-de-la-subida="">
                  {subiendo ? `Preparando ${textos.la}…` : lista ? textos.lista : ''}
                </p>
                {hayPorReintentar(fotos) && !subiendo && <p className="text-xs text-texto-suave">{textos.noSubio}</p>}
              </fieldset>
              <PieDeVentana
                error={envio.error}
                enviando={envio.enviando}
                alCancelar={foto ? dejarDeCambiar : cerrar}
                texto={subiendo ? `Esperando ${textos.la}…` : `Guardar ${textos.la}`}
                disabled={subiendo || fallidas || !lista}
              />
            </form>
          )}
        </div>
      </Ventana>
    </>
  )
}
