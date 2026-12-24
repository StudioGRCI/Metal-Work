'use client'

import { Tag } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { PrecioConOSinIgv, problemaDelPrecio } from '@/components/compras/precio-con-o-sin-igv'
import { AreaTexto, Campo, Seleccion } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { useEnvio } from '@/lib/envio'
import { precioEnTexto } from '@/lib/dominio/compra-materiales'
import { precioUnitario } from '@/lib/format'

import { valorizarMaterial } from './acciones'

export type MaterialAValorizar = {
  id: string
  codigo: string
  descripcion: string
  unidad: string | null
  precio: number | null
  moneda: 'PEN' | 'USD' | null
  ultimaCompra: number | null
  monedaCompra: 'PEN' | 'USD' | null
  /** La última compra entró con su OC: ese precio manda aunque Logística fije otro. */
  compraConOc: boolean
  /** El precio que usa hoy el costeo; vacío si no tiene ninguno. */
  costeo: { precio: number; moneda: 'PEN' | 'USD'; origen: 'COMPRA' | 'LOGISTICA' } | null
}

/**
 * Fijar el precio unitario de un material del almacén. Cada vez es un precio
 * nuevo, vigente desde ahora: el anterior queda en el historial y lo que ya
 * salió del almacén no cambia de costo. Vale más que el que Almacén anotó a mano
 * en un ingreso, y no más que el de una compra con OC: la ventana lo dice.
 */
export function FijarPrecio({ material }: { material: MaterialAValorizar }) {
  const [abierta, setAbierta] = useState(false)
  const [id, setId] = useState(() => crypto.randomUUID())

  const { alEnviar, enviando, error } = useEnvio(valorizarMaterial, () => {
    setId(crypto.randomUUID())
    setAbierta(false)
  })

  const sugerido = material.precio ?? material.ultimaCompra
  const monedaSugerida = material.moneda ?? material.monedaCompra ?? 'PEN'
  // El precio se escribe como lo da el proveedor, con IGV o sin IGV; el almacén
  // se valoriza sin IGV y la base saca ese precio (pedido de Logística, 2026-12-03).
  const [precio, setPrecio] = useState('')
  const [conIgv, setConIgv] = useState(false)
  const [monedaElegida, setMonedaElegida] = useState<'PEN' | 'USD'>(monedaSugerida)
  // Al abrir, la ventana parte del precio vigente, que el almacén guarda sin IGV.
  function abrir() {
    setPrecio(precioEnTexto(sugerido))
    setConIgv(false)
    setMonedaElegida(monedaSugerida)
    setAbierta(true)
  }

  const { costeo } = material
  const hoy = costeo ? precioUnitario(costeo.precio, costeo.moneda) : null

  return (
    <>
      {/* Lleno solo donde falta: con precio, fijar otro no es lo que la pantalla pide. */}
      <Boton tamano="sm" variante={costeo === null ? 'primario' : 'contorno'} onClick={abrir}>
        <Tag aria-hidden className="size-4" />{material.precio === null ? 'Fijar precio' : 'Cambiar'}
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Precio de ${material.descripcion}`}
        descripcion={material.compraConOc
          ? 'Precio unitario de Logística, para comparar con el de la compra.'
          : `Precio unitario con el que se valoriza el almacén. ${hoy
            ? `Hoy se usa ${hoy}, ${costeo?.origen === 'COMPRA' ? 'el que se anotó a mano al ingresar' : 'el que fijó Logística'}. El que fijes rige desde ahora`
            : 'Rige desde ahora'}; lo que ya salió conserva su costo.`}
      >
        <form key={id} onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="operacion_id" value={id} />
          <input type="hidden" name="material_id" value={material.id} />

          <p className="text-sm text-texto-suave">
            {material.codigo}
            {material.ultimaCompra !== null && material.monedaCompra
              ? ` · última compra ${precioUnitario(material.ultimaCompra, material.monedaCompra)} por ${material.unidad ?? 'unidad'}, ${material.compraConOc ? 'con OC' : 'anotada a mano al ingresar'}`
              : ' · nunca se compró por el sistema'}
          </p>
          {material.compraConOc && (
            <p className="rounded-[var(--radius-base)] border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto" data-manda-la-oc>
              Hoy se usa {hoy ?? 'el precio de la compra'}, el de su última compra con OC, y ese precio manda: el que fijes aquí se guarda, pero no cambia el costo.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <PrecioConOSinIgv
              id="val-precio"
              name="precio"
              nameConIgv="con_igv"
              etiqueta={`Precio unitario${material.unidad ? ` por ${material.unidad}` : ''}`}
              de={material.descripcion}
              valor={precio}
              conIgv={conIgv}
              moneda={monedaElegida}
              alCambiar={setPrecio}
              alCambiarIgv={setConIgv}
              requerido
              ayuda="Con IGV o sin IGV: el almacén guarda el precio sin IGV."
            />
            <Campo etiqueta="Moneda" htmlFor="val-moneda" requerido>
              <Seleccion id="val-moneda" name="moneda" value={monedaElegida} onChange={(e) => setMonedaElegida(e.target.value === 'USD' ? 'USD' : 'PEN')} required>
                <option value="PEN">Soles</option>
                <option value="USD">Dólares</option>
              </Seleccion>
            </Campo>
          </div>

          <Campo etiqueta="De dónde sale el precio" htmlFor="val-observacion" ayuda="Proforma, factura de compra directa, precio de mercado…">
            <AreaTexto id="val-observacion" name="observacion" rows={2} maxLength={300} />
          </Campo>

          {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
          <Boton type="submit" cargando={enviando} disabled={problemaDelPrecio(precio) !== null}>Fijar precio</Boton>
        </form>
      </Ventana>
    </>
  )
}
