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
import { NO_SUJETA, type DetraccionDeServicio, type TipoDetraccion } from '@/lib/dominio/detraccion'
import { useAccion, useEnvio } from '@/lib/envio'

import { avanzarOrdenServicio, corregirOrdenServicio } from './acciones'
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
 * Corregir el código interno (Logística, antes de la conformidad) o la
 * detracción (Logística o Contabilidad, hasta que Tesorería la deposita o paga
 * la orden). La base decide qué puede cada uno.
 */
export function CorregirServicio({
  id,
  numero,
  codigoInterno,
  detraccion,
  montoSinIgvPen,
  enDolares,
  tipos,
  codigos,
  cambiaCodigo,
  detraccionFija,
  pagada,
}: {
  id: string
  numero: string
  codigoInterno: string | null
  detraccion: DetraccionDeServicio
  montoSinIgvPen: number | null
  enDolares: boolean
  tipos: TipoDetraccion[]
  /** Para el buscador de código interno; `null` si no se pudo leer o no se cambia el código. */
  codigos: CodigoParaElegir[] | null
  cambiaCodigo: boolean
  /** Ya depositada o pagada: se dice cuál es, y no se cambia. */
  detraccionFija: boolean
  pagada: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  // Corrige lo que la OS muestra: se cierra con la OS ya al día (`corrige`).
  const envio = useEnvio(corregirOrdenServicio, () => setAbierta(false), { corrige: true })
  // Con la detracción fija y sin nada más que corregir, la ventana solo lo explica.
  const soloDice = detraccionFija && !cambiaCodigo && detraccion.afecta !== false
  const inicial = detraccion.afecta === null ? '' : detraccion.afecta ? (detraccion.codigo ?? '') : NO_SUJETA

  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <PencilLine aria-hidden className="size-4" />
        {cambiaCodigo ? 'Código y detracción' : 'Detracción'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`${cambiaCodigo ? 'Código y detracción' : 'Detracción'} de la orden de servicio ${numero}`}
        descripcion={soloDice ? porQueNoCambia(pagada) : detraccionFija ? undefined : 'Si eliges otra vez el mismo tipo, la orden conserva el porcentaje con que se emitió.'}
        ancho="md"
      >
        {/* La clave rehace el formulario cada vez que se abre, con lo que la orden tiene ahora. */}
        <form key={vez} onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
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
          {detraccionFija ? (
            <DetraccionFija id={`os-detraccion-${id}`} detraccion={detraccion} pagada={pagada} sinPorque={soloDice} />
          ) : (
            <SelectorDetraccion
              id={`os-detraccion-${id}`}
              tipos={tipos}
              inicial={inicial}
              motivoInicial={detraccion.motivo ?? ''}
              montoSinIgvPen={montoSinIgvPen}
              enDolares={enDolares}
            />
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
