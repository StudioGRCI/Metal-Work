'use client'

import { ArchiveX, Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable, type OpcionBuscable } from '@/components/ui/seleccion-buscable'
import { ConfirmarAccion, Ventana } from '@/components/ui/ventana'
import { TIPOS_DE_INSUMO_DE_OFICINA } from '@/lib/dominio/insumos-de-oficina'
import { useAccion, useEnvio } from '@/lib/envio'

import { cambiarInsumoDeOficina, registrarInsumoDeOficina } from './acciones'

type Opcion = { id: string; codigo: string; nombre: string }

const EVENTO_SACADO = 'insumo-de-oficina-sacado'

/**
 * Los dos botones del encabezado: dar de alta un insumo nuevo, que la base
 * codifica ADM-<TIPO>-<CAT>-<NNN>, o sumar a la base uno que ya está en el
 * catálogo de Almacén. Lo que contestó la base se dice debajo, en una región
 * siempre puesta para que se anuncie.
 */
export function AltasDeInsumoDeOficina({
  categorias,
  unidades,
  delCatalogo,
}: {
  categorias: Opcion[]
  unidades: Opcion[]
  delCatalogo: OpcionBuscable[]
}) {
  const [abierta, setAbierta] = useState<'nuevo' | 'catalogo' | null>(null)
  const [aviso, setAviso] = useState('')
  // El id del alta se fija al abrir y se conserva hasta que entra: si la
  // respuesta se pierde y se reenvía, la base reconoce el mismo envío.
  const [idDelAlta, setIdDelAlta] = useState<string | null>(null)
  // Lo que dice «Sacar de la base» de una fila: la fila se va con su botón, así
  // que el aviso y el cursor vienen aquí (auditoría de diseño).
  const avisoRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const alSacar = (e: Event) => {
      setAviso((e as CustomEvent<string>).detail)
      requestAnimationFrame(() => avisoRef.current?.focus())
    }
    window.addEventListener(EVENTO_SACADO, alSacar)
    return () => window.removeEventListener(EVENTO_SACADO, alSacar)
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Boton
        type="button"
        variante="contorno"
        onClick={() => {
          setAviso('')
          setAbierta('catalogo')
        }}
        data-sumar-del-catalogo=""
      >
        <Search aria-hidden className="size-4" />
        Sumar del catálogo
      </Boton>
      <Boton
        type="button"
        onClick={() => {
          setAviso('')
          setIdDelAlta((id) => id ?? crypto.randomUUID())
          setAbierta('nuevo')
        }}
        data-nuevo-insumo-de-oficina=""
      >
        <Plus aria-hidden className="size-4" />
        Nuevo insumo
      </Boton>
      <p ref={avisoRef} tabIndex={-1} role="status" className={aviso ? 'basis-full text-sm text-exito outline-none' : 'sr-only'}>
        {aviso}
      </p>

      <Ventana
        abierta={abierta === 'nuevo'}
        alCerrar={() => setAbierta(null)}
        titulo="Nuevo insumo de oficina"
        descripcion="Queda en tu base y se pide desde el RQ de Administración y la OC de tu área."
      >
        {idDelAlta && (
          <FormularioNuevo
            id={idDelAlta}
            categorias={categorias}
            unidades={unidades}
            alCancelar={() => setAbierta(null)}
            alTerminar={(mensaje) => {
              setIdDelAlta(null)
              setAbierta(null)
              setAviso(mensaje)
            }}
          />
        )}
      </Ventana>

      <Ventana
        abierta={abierta === 'catalogo'}
        alCerrar={() => setAbierta(null)}
        titulo="Sumar un insumo del catálogo"
        descripcion="El que ya está en el catálogo de Almacén entra a tu base con el código que tiene."
      >
        <FormularioDelCatalogo
          opciones={delCatalogo}
          alCancelar={() => setAbierta(null)}
          alTerminar={(mensaje) => {
            setAbierta(null)
            setAviso(mensaje)
          }}
        />
      </Ventana>
    </div>
  )
}

function FormularioNuevo({
  id,
  categorias,
  unidades,
  alCancelar,
  alTerminar,
}: {
  id: string
  categorias: Opcion[]
  unidades: Opcion[]
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const { alEnviar, enviando, error } = useEnvio(registrarInsumoDeOficina, (r) => alTerminar(r.mensaje ?? 'Insumo registrado.'))
  return (
    <form onSubmit={alEnviar} className="space-y-3" data-formulario-insumo-de-oficina="">
      <fieldset disabled={enviando} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <Campo etiqueta="Nombre del insumo" htmlFor="io-descripcion" requerido>
          <Entrada id="io-descripcion" name="descripcion" required minLength={3} maxLength={300} autoComplete="off" />
        </Campo>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            etiqueta="Tipo"
            htmlFor="io-tipo"
            requerido
            ayuda="Con el tipo y la categoría la base le pone su código: ADM-<tipo>-<categoría>-<número>, como en la hoja de Administración."
          >
            <Seleccion id="io-tipo" name="tipo" required defaultValue="">
              <option value="" disabled>
                Elige el tipo
              </option>
              {TIPOS_DE_INSUMO_DE_OFICINA.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.nombre}
                </option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Categoría" htmlFor="io-categoria" requerido>
            <Seleccion id="io-categoria" name="categoria_id" required defaultValue="">
              <option value="" disabled>
                Elige la categoría
              </option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Seleccion>
          </Campo>
        </div>
        <Campo etiqueta="Unidad" htmlFor="io-unidad" requerido>
          <Seleccion id="io-unidad" name="unidad_id" required defaultValue="">
            <option value="" disabled>
              Elige la unidad
            </option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.codigo} · {u.nombre}
              </option>
            ))}
          </Seleccion>
        </Campo>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Registrar insumo" />
    </form>
  )
}

function FormularioDelCatalogo({
  opciones,
  alCancelar,
  alTerminar,
}: {
  opciones: OpcionBuscable[]
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const [material, setMaterial] = useState('')
  const { alEnviar, enviando, error } = useEnvio(cambiarInsumoDeOficina, (r) => alTerminar(r.mensaje ?? 'Insumo sumado a tu base.'))
  return (
    <form onSubmit={alEnviar} className="space-y-3" data-formulario-sumar-insumo="">
      <fieldset disabled={enviando} className="space-y-3">
        <input type="hidden" name="de_oficina" value="true" />
        <Campo etiqueta="Insumo del catálogo" htmlFor="io-material" requerido>
          <SeleccionBuscable
            id="io-material"
            name="id"
            opciones={opciones}
            valor={material}
            onChange={setMaterial}
            requerido
            marcador="Elige el insumo"
            marcadorBusqueda="Nombre o código"
            sinCoincidencias="No está en el catálogo: dalo de alta con «Nuevo insumo»."
          />
        </Campo>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Sumar a mi base" disabled={!material} />
    </form>
  )
}

/**
 * Sacar un insumo de la base de oficina. No se borra: sigue en el catálogo de
 * Almacén, y lo que ya se pidió o compró lo sigue nombrando. Se vuelve a sumar
 * con «Sumar del catálogo». Pregunta antes, con su nombre: un roce al deslizar
 * la lista sacaba el insumo. En el teléfono va solo el ícono, junto al nombre.
 */
export function SacarDeLaBase({ id, descripcion }: { id: string; descripcion: string }) {
  const [abierta, setAbierta] = useState(false)
  const accion = useAccion(
    cambiarInsumoDeOficina,
    (r) => {
      setAbierta(false)
      const mensaje = `${r.mensaje ?? `${descripcion} salió de tu base.`} Vuelve a sumarlo con «Sumar del catálogo».`
      window.dispatchEvent(new CustomEvent(EVENTO_SACADO, { detail: mensaje }))
    },
    { documento: `insumo-oficina-${id}`, corrige: true },
  )
  return (
    <>
      <Boton
        type="button"
        tamano="icono"
        variante="fantasma"
        className="md:h-8 md:w-auto md:gap-1.5 md:px-3 md:text-xs"
        aria-label={`Sacar ${descripcion} de tu base de insumos`}
        data-sacar-insumo-de-oficina=""
        onClick={() => setAbierta(true)}
      >
        <ArchiveX aria-hidden className="size-4 md:size-3.5" />
        <span className="hidden md:inline">Sacar de la base</span>
      </Boton>
      <ConfirmarAccion
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Sacar de la base"
        detalle={`${descripcion} sale de tu base de insumos. No se borra: sigue en el catálogo de Almacén y lo vuelves a sumar con «Sumar del catálogo».`}
        etiquetaConfirmar="Sí, sacar"
        trabajando={accion.enviando}
        error={accion.error}
        alConfirmar={() => {
          const datos = new FormData()
          datos.set('id', id)
          datos.set('de_oficina', 'false')
          accion.ejecutar(datos)
        }}
      />
    </>
  )
}
