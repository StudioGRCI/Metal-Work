'use client'

import { Ban, CheckCheck, PencilLine, Play } from 'lucide-react'
import { useState } from 'react'

import { CodigoInternoConLista } from '@/components/codigo-interno/elegir-codigo'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { PieDeVentana, SoloCerrar } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { AYUDA_CODIGO_INTERNO } from '@/lib/dominio/codigo-interno'
import { CODIGOS_FIJOS, type CodigoParaElegir } from '@/lib/dominio/codigos-internos'
import { NO_SUJETA, porQueNoLlevaIgv, type DetraccionDeServicio, type TipoDetraccion } from '@/lib/dominio/detraccion'
import { useAccion, useEnvio } from '@/lib/envio'

import { avanzarOrdenServicio, corregirOrdenServicio } from './acciones'
import { CasillaLlevaIgv } from './casilla-igv'
import { DetraccionFija, porQueNoCambia, SelectorDetraccion } from './selector-detraccion'

type Paso = 'CONFORME' | 'ANULADA'

/** Lo que Logística marca en una orden de servicio: que empezó, que volvió conforme o que se anula. */
export function AvanceServicio({
  id,
  numero,
  iniciar,
  conformar,
  anular,
  pagada = 'NADA',
}: {
  id: string
  numero: string
  iniciar: boolean
  conformar: boolean
  anular: boolean
  /** Con algo pagado no se anula todavía: la ventana dice quién tiene que hacer qué antes. */
  pagada?: 'NADA' | 'PARTE' | 'TODA'
}) {
  const [paso, setPaso] = useState<Paso | null>(null)
  const inicio = useAccion(avanzarOrdenServicio, undefined, { documento: id })
  const cierre = useEnvio(avanzarOrdenServicio, () => setPaso(null))
  const conPagos = paso === 'ANULADA' && pagada !== 'NADA'

  // `contents`: sus botones entran al renglón de la fila (`AccionesDeFila`)
  // como los demás, y «Anular» va en su propio llamado, al final.
  return (
    <div className="contents">
      {iniciar && (
        <Boton
          type="button"
          variante="secundario"
          tamano="sm"
          cargando={inicio.enviando}
          onClick={() => {
            const datos = new FormData()
            datos.set('id', id)
            datos.set('paso', 'EN_EJECUCION')
            inicio.ejecutar(datos)
          }}
        >
          <Play aria-hidden className="size-4" />
          En ejecución
        </Boton>
      )}
      {conformar && (
        <Boton type="button" variante="secundario" tamano="sm" onClick={() => setPaso('CONFORME')}>
          <CheckCheck aria-hidden className="size-4" />
          Conforme
        </Boton>
      )}
      {anular && (
        // Sin borde: corrige un error y no pesa como el paso de la OS.
        <Boton type="button" variante="fantasma" tamano="sm" onClick={() => setPaso('ANULADA')}>
          <Ban aria-hidden className="size-4 text-peligro" />
          Anular
        </Boton>
      )}
      {inicio.error && (
        <p role="alert" className="order-last basis-full text-xs md:text-right text-peligro">
          {inicio.error}
        </p>
      )}
      <Ventana
        abierta={paso !== null}
        alCerrar={() => setPaso(null)}
        titulo={paso === 'ANULADA' ? `Anular la orden de servicio ${numero}` : `Conformidad de la orden de servicio ${numero}`}
        descripcion={
          conPagos
            ? `Tesorería ya pagó ${pagada === 'TODA' ? 'toda la orden' : 'una parte de la orden'}, y todavía no se puede anular. Cuando el proveedor devuelva el dinero, Tesorería anula sus pagos en «Pagos de servicio»; después se anula la orden aquí.`
            : paso === 'ANULADA'
            ? 'No se borra: queda con su número, el motivo, quién y cuándo.'
            : 'El trabajo volvió bien. Con la conformidad, Tesorería puede pagarla.'
        }
        ancho="md"
      >
        {conPagos ? <SoloCerrar alCerrar={() => setPaso(null)} /> : (
        <form onSubmit={cierre.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="paso" value={paso ?? ''} />
          <Campo
            etiqueta={paso === 'ANULADA' ? 'Motivo' : 'Observación (opcional)'}
            htmlFor={`os-nota-${id}`}
            requerido={paso === 'ANULADA'}
          >
            <AreaTexto
              id={`os-nota-${id}`}
              name="nota"
              required={paso === 'ANULADA'}
              minLength={paso === 'ANULADA' ? 10 : undefined}
              maxLength={500}
              placeholder={paso === 'ANULADA' ? 'Por ejemplo: el proveedor no puede hacerlo a tiempo; se encarga a otro.' : undefined}
            />
          </Campo>
          {cierre.error && (
            <p role="alert" className="text-sm text-peligro">
              {cierre.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={() => setPaso(null)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante={paso === 'ANULADA' ? 'peligro' : 'primario'} cargando={cierre.enviando}>
              {paso === 'ANULADA' ? 'Anular' : 'Registrar conformidad'}
            </Boton>
          </div>
        </form>
        )}
      </Ventana>
    </div>
  )
}

/**
 * Corrige el código interno, si la OS lleva IGV y su detracción. El IGV lo
 * marca solo Logística (`cambiaIgv`), también en la orden ya conforme o pagada:
 * la de caja chica se descubre al rendirla. Sin IGV no hay detracción que elegir.
 * A la que Gerencia aprobó sin IGV no se le ofrece la casilla —la base no la
 * deja subir de precio—: dice qué se hace si el proveedor sí lo cobra.
 */
export function CorregirServicio({
  id,
  numero,
  codigoInterno,
  detraccion,
  monto,
  montoSinIgvPen,
  enDolares,
  tipos,
  codigos,
  cambiaCodigo,
  cambiaIgv,
  detraccionFija,
  pagada,
  conPagos,
  conforme,
}: {
  id: string
  numero: string
  codigoInterno: string | null
  detraccion: DetraccionDeServicio
  /** El de la orden, ya escrito en su moneda: en qué queda el total sin IGV. */
  monto: string
  montoSinIgvPen: number | null
  enDolares: boolean
  tipos: TipoDetraccion[]
  /** Para el buscador de código interno; `null` si no se pudo leer o no se cambia el código. */
  codigos: CodigoParaElegir[] | null
  cambiaCodigo: boolean
  cambiaIgv: boolean
  /** Ya depositada o pagada: se dice cuál es, y no se cambia. */
  detraccionFija: boolean
  /** Pagada entera. */
  pagada: boolean
  /** Con algo pagado, aunque sea a cuenta. */
  conPagos: boolean
  conforme: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [llevaIgv, setLlevaIgv] = useState(detraccion.lleva_igv)
  // Corrige lo que la OS muestra: se cierra con la OS ya al día (`corrige`).
  const envio = useEnvio(corregirOrdenServicio, () => setAbierta(false), { corrige: true })
  // La que ya se pagó entera puede dejar de llevar IGV si no se le depositó detracción; volver a llevarlo, ya no.
  const aprobadaSinIgv = !detraccion.lleva_igv && detraccion.aprobada_con_igv === false
  const marcaIgv = cambiaIgv && !aprobadaSinIgv && (!detraccionFija || (detraccion.lleva_igv && detraccion.monto === null))
  const llevaIgvAhora = marcaIgv ? llevaIgv : detraccion.lleva_igv
  const tampocoElIgv = cambiaIgv && detraccion.lleva_igv && !marcaIgv
  // Con la detracción fija y sin nada más que corregir, la ventana solo lo explica. Sin IGV, tampoco hay detracción.
  const soloDice = !cambiaCodigo && !marcaIgv && (!detraccion.lleva_igv || (detraccionFija && detraccion.afecta !== false))
  const sinIgv = porQueNoLlevaIgv({ aprobadaSinIgv, conforme, conPagos, fija: detraccionFija })
  // De la que no llevaba IGV no se propone nada: su motivo era ese.
  const inicial = !detraccion.lleva_igv || detraccion.afecta === null ? '' : detraccion.afecta ? (detraccion.codigo ?? '') : NO_SUJETA
  const partes = [cambiaCodigo && 'código', (marcaIgv || !detraccion.lleva_igv) && 'IGV', 'detracción'].filter(Boolean)
  const queSeCorrige = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : 'detracción'
  const titulo = `${queSeCorrige.charAt(0).toUpperCase()}${queSeCorrige.slice(1)}`
  // Corto en la fila, que lleva otros cinco botones; Contabilidad, que solo tiene este, lee qué es.
  const corrige = cambiaCodigo || marcaIgv

  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        aria-label={`${corrige ? `Corregir ${queSeCorrige}` : titulo} de la ${numero}`}
        onClick={() => {
          setVez((v) => v + 1)
          setLlevaIgv(detraccion.lleva_igv)
          setAbierta(true)
        }}
      >
        <PencilLine aria-hidden className="size-4" />
        {corrige ? 'Corregir' : titulo}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`${titulo} de la orden de servicio ${numero}`}
        descripcion={soloDice ? (detraccion.lleva_igv ? porQueNoCambia(pagada, tampocoElIgv) : sinIgv) : undefined}
        ancho="md"
      >
        {/* La clave rehace el formulario cada vez que se abre, con lo que la orden tiene ahora. */}
        <form key={vez} onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          {/* Va solo si cambió: si alguien lo cambió mientras tanto, guardar otra cosa no lo deshace. */}
          {llevaIgvAhora !== detraccion.lleva_igv && <input type="hidden" name="lleva_igv" value={llevaIgvAhora ? 'si' : 'no'} />}
          {cambiaCodigo && (
            <Campo etiqueta="Código interno" htmlFor={`os-codigo-${id}`} requerido ayuda={AYUDA_CODIGO_INTERNO}>
              <CodigoInternoConLista
                id={`os-codigo-${id}`}
                name="codigo_interno"
                requerido
                valorInicial={codigoInterno ?? ''}
                codigos={codigos}
                fijos={CODIGOS_FIJOS}
              />
            </Campo>
          )}
          {marcaIgv && (
            <CasillaLlevaIgv
              id={`os-lleva-igv-${id}`}
              marcada={llevaIgv}
              alCambiar={setLlevaIgv}
              sinMarca={
                <>
                  El total es <span className="tabular whitespace-nowrap">{monto}</span>: no se suma el 18 % ni se deposita detracción.
                </>
              }
            />
          )}
          {!marcaIgv && !detraccion.lleva_igv ? (
            // Con la casilla a la vista, ya lo dice ella.
            !soloDice && <p className="text-xs text-texto-suave">{sinIgv}</p>
          ) : (
            // Al quitar la marca se esconde y no se envía; si se vuelve a poner, sigue lo elegido.
            <fieldset disabled={!llevaIgvAhora} className={llevaIgvAhora ? 'min-w-0' : 'hidden'}>
              {detraccionFija ? (
                <DetraccionFija id={`os-detraccion-${id}`} detraccion={detraccion} pagada={pagada} tampocoElIgv={tampocoElIgv} sinPorque={soloDice} />
              ) : (
                <SelectorDetraccion
                  id={`os-detraccion-${id}`}
                  tipos={tipos}
                  inicial={inicial}
                  motivoInicial={detraccion.lleva_igv ? (detraccion.motivo ?? '') : ''}
                  montoSinIgvPen={montoSinIgvPen}
                  enDolares={enDolares}
                  nota={inicial && inicial !== NO_SUJETA ? 'Si eliges otra vez el mismo tipo, la orden conserva el porcentaje con que se emitió.' : undefined}
                />
              )}
            </fieldset>
          )}
          {soloDice ? (
            <SoloCerrar alCerrar={() => setAbierta(false)} />
          ) : (
            <PieDeVentana error={envio.error} enviando={envio.enviando} alCancelar={() => setAbierta(false)} texto="Guardar" />
          )}
        </form>
      </Ventana>
    </>
  )
}
