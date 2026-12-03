'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import { altaMaterialDeCompra, type MaterialDadoDeAlta } from './acciones-material'

/** Las categorías y unidades entre las que se elige; llegan de la pantalla, que las lee una vez. */
export type CatalogosDeAlta = {
  categorias: { id: string; codigo: string; nombre: string }[]
  unidades: { id: string; codigo: string; nombre: string }[]
}

/**
 * La ventana del material que no está en el catálogo. Pide lo mínimo —nombre,
 * categoría, unidad— y lo deja en el catálogo con su código provisional; Almacén
 * recibe el aviso para revisarlo. Se usa desde la línea de la orden (queda
 * elegido) y desde el botón «Nuevo material» de la lista (solo se da de alta).
 *
 * Cada apertura monta el formulario de cero (`key`), con su propio id: si la
 * respuesta se pierde y se vuelve a enviar, la base devuelve el mismo material y
 * no abre otro; el mismo nombre en la misma unidad nunca se duplica.
 */
export function VentanaMaterialNuevo({
  abierta,
  alCerrar,
  vez,
  catalogos,
  sugerido = '',
  alCrear,
}: {
  abierta: boolean
  alCerrar: () => void
  /** Cambia en cada apertura: el formulario nace limpio y con id nuevo. */
  vez: number
  catalogos: CatalogosDeAlta
  /** Lo que la persona había buscado en la lista sin encontrarlo: ya viene escrito. */
  sugerido?: string
  alCrear: (material: MaterialDadoDeAlta) => void
}) {
  return (
    <Ventana
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Material nuevo"
      descripcion="Queda en el catálogo y se puede elegir de inmediato."
      ancho="md"
    >
      {/* La `Ventana` corta el envío en su borde: guardar el material no emite la orden de detrás. */}
      <FormularioMaterialNuevo key={vez} catalogos={catalogos} sugerido={sugerido} alCancelar={alCerrar} alCrear={alCrear} />
    </Ventana>
  )
}

function FormularioMaterialNuevo({
  catalogos,
  sugerido,
  alCancelar,
  alCrear,
}: {
  catalogos: CatalogosDeAlta
  sugerido: string
  alCancelar: () => void
  alCrear: (material: MaterialDadoDeAlta) => void
}) {
  const [id] = useState(() => crypto.randomUUID())
  const { alEnviar, enviando, error } = useEnvio(altaMaterialDeCompra, (r) => {
    if (r.datos) alCrear(r.datos)
  })

  return (
    <form onSubmit={alEnviar} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Nombre" htmlFor="mn-descripcion" requerido ayuda="Como se pide al proveedor: tipo, medida y calidad.">
        <Entrada
          id="mn-descripcion"
          name="descripcion"
          required
          minLength={3}
          maxLength={300}
          defaultValue={sugerido}
          placeholder="Plancha LAC A36 6 mm"
          autoComplete="off"
        />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Categoría" htmlFor="mn-categoria" requerido>
          <Seleccion id="mn-categoria" name="categoria_id" required defaultValue="">
            <option value="" disabled>
              Elige una
            </option>
            {catalogos.categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
        <Campo etiqueta="Unidad" htmlFor="mn-unidad" requerido ayuda="En qué se cuenta al comprarlo">
          <Seleccion id="mn-unidad" name="unidad_medida_id" required defaultValue="">
            <option value="" disabled>
              Elige una
            </option>
            {catalogos.unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.codigo} · {u.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
      </div>
      <Campo etiqueta="Especificación" htmlFor="mn-espec" ayuda="Opcional: norma, medida, calidad">
        <Entrada id="mn-espec" name="especificacion_tecnica" maxLength={300} placeholder="ASTM A36, 1220 × 2440 × 6 mm" autoComplete="off" />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Dar de alta el material" />
    </form>
  )
}

/** Lo que se dice al terminar el alta desde la lista, donde no se elige nada. */
function fraseDeLaLista(m: MaterialDadoDeAlta) {
  return m.yaEstaba
    ? `«${m.descripcion}» ya estaba en el catálogo con el código ${m.codigo}: no se creó otro.`
    : `«${m.descripcion}» quedó en el catálogo con el código ${m.codigo}. Ya lo puedes elegir al hacer la orden de compra; Almacén recibe el aviso.`
}

/** Lo que se dice al terminar el alta dentro de la orden, donde el material queda elegido (o ya estaba en otra línea). */
export function fraseDeLaOrden(m: MaterialDadoDeAlta, quedoElegido: boolean) {
  if (!quedoElegido) return `«${m.descripcion}» ${m.yaEstaba ? 'ya estaba en el catálogo' : 'quedó en el catálogo'} y ya va en otra línea de esta orden.`
  return m.yaEstaba
    ? `«${m.descripcion}» ya estaba en el catálogo: quedó elegido ese, no se creó otro.`
    : `«${m.descripcion}» quedó en el catálogo y elegido en esta línea. Almacén recibe el aviso.`
}

const CLAVE_AVISO_LISTA = 'material-nuevo:lista'

/**
 * El botón «Nuevo material» de la lista de órdenes: da de alta el material sin
 * estar dentro de una orden. Lo que quedó lo dice `AvisoDelMaterialNuevo`, en la
 * fila de estado del encabezado: junto al botón corría los botones de sitio.
 */
export function NuevoMaterialDeCompra({ catalogos }: { catalogos: CatalogosDeAlta }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [, avisar] = useEstadoCompartido<string | null>(CLAVE_AVISO_LISTA, null)
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        onClick={() => {
          avisar(null)
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <Plus aria-hidden className="size-4" />
        Nuevo material
      </Boton>
      <VentanaMaterialNuevo
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        vez={vez}
        catalogos={catalogos}
        alCrear={(material) => {
          setAbierta(false)
          avisar(fraseDeLaLista(material))
        }}
      />
    </>
  )
}

/** La línea de estado del encabezado: siempre montada, para que el lector de pantalla la anuncie al llenarse. */
export function AvisoDelMaterialNuevo() {
  const [aviso] = useEstadoCompartido<string | null>(CLAVE_AVISO_LISTA, null)
  return (
    <p role="status" className={aviso ? 'text-sm text-exito' : 'sr-only'}>
      {aviso}
    </p>
  )
}
