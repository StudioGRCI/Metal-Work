'use client'

import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import { yaEntroLaPrimeraVez } from '@/lib/acciones'
import { porQueNoQueda, totalPropuesto, type MaterialComparado } from '@/lib/dominio/repetidos'
import { useEnvio } from '@/lib/envio'
import { cantidad } from '@/lib/format'
import { cn } from '@/lib/utils'

import { revisarRepetidos, unirRepetidos } from './acciones'
import { FotoDelMaterial, type FotoDeLaFila } from './foto-del-material'

/** Un material del par, con lo que ayuda a reconocerlo. */
export type LadoDelPar = MaterialComparado & {
  subfamilia: string | null
  /** «ACEROS SAC · OC-0001-MW», o null si no se sabe a quién se le compra. */
  proveedor: string | null
  /** Su foto con el enlace firmado; `foto` es solo la ruta. */
  imagen: FotoDeLaFila | null
}

export type ParPorVer = { clave: string; familia: string; queda: LadoDelPar; repetido: LadoDelPar; nota: string | null }

type Hecho = { par: ParPorVer; texto: string }

const conUnidad = (n: number, unidad: string) => `${cantidad(n)}${unidad ? ` ${unidad}` : ''}`
const paresEnPalabras = (n: number) => (n === 1 ? '1 par por revisar' : `${n} pares por revisar`)

/**
 * Los materiales que parecen el mismo con dos códigos (pedido de StudioGRCI,
 * 2026-12-22), uno al lado del otro, para que Almacén diga si lo son. Lo que se
 * decide se queda en su sitio con lo que pasó, y se va al volver a entrar: la
 * lista no salta bajo el dedo y el cursor no cae a la página.
 */
export function ListaDeRepetidos({
  pares,
  une,
  revisa,
  cuentaId,
}: {
  /** Ya ordenados: por familia y por nombre. */
  pares: ParPorVer[]
  /** Almacén con `almacen.recibir` y `almacen.ajustar`: une dos códigos. */
  une: boolean
  /** Con `almacen.recibir`: dice que son distintos. */
  revisa: boolean
  cuentaId: string
}) {
  const [hechos, setHechos] = useState<Hecho[]>([])
  const porVer = new Set(pares.map((p) => p.clave))
  // El que volvió a la lista se pinta como par, no como hecho.
  const yaHechos = hechos.filter((h) => !porVer.has(h.par.clave))
  const textoDe = new Map(yaHechos.map((h) => [h.par.clave, h.texto]))
  // Sin nada hecho se respeta el orden que trae: ordenar aquí podría no dar lo
  // mismo que en el servidor.
  const todos = yaHechos.length
    ? [...pares, ...yaHechos.map((h) => h.par)].sort(
        (a, b) =>
          a.familia.localeCompare(b.familia, 'es') ||
          a.queda.descripcion.localeCompare(b.queda.descripcion, 'es', { numeric: true }) ||
          (a.clave < b.clave ? -1 : 1),
      )
    : pares
  const familias = new Map<string, ParPorVer[]>()
  for (const p of todos) familias.set(p.familia, [...(familias.get(p.familia) ?? []), p])
  const alResolver = (par: ParPorVer, texto: string) => setHechos((h) => [...h.filter((x) => x.par.clave !== par.clave), { par, texto }])

  return (
    <div className="space-y-5">
      {[...familias].map(([familia, suyos]) => {
        const faltan = suyos.filter((p) => !textoDe.has(p.clave)).length
        return (
          <Tarjeta key={familia} data-repetidos-de={familia}>
            <TarjetaCabecera titulo={familia} descripcion={faltan === 0 ? 'Todo revisado' : paresEnPalabras(faltan)} />
            <ul className="divide-y divide-borde">
              {suyos.map((par) => {
                const hecho = textoDe.get(par.clave)
                return (
                  <li key={par.clave} className="p-4" data-par={`${par.queda.codigo}|${par.repetido.codigo}`} data-hecho={hecho ? '' : undefined}>
                    {hecho ? <AvisoEnfocado>{hecho}</AvisoEnfocado> : <Par par={par} une={une} revisa={revisa} cuentaId={cuentaId} alResolver={alResolver} />}
                  </li>
                )
              })}
            </ul>
          </Tarjeta>
        )
      })}
    </div>
  )
}

function Par({ par, une, revisa, cuentaId, alResolver }: { par: ParPorVer; une: boolean; revisa: boolean; cuentaId: string; alResolver: (par: ParPorVer, texto: string) => void }) {
  const [abierta, setAbierta] = useState(false)
  const distintos = useEnvio(
    revisarRepetidos,
    () => alResolver(par, `«${par.queda.descripcion}» y «${par.repetido.descripcion}» son distintos: los dos siguen en el catálogo.`),
    { corrige: true, documento: `distintos:${par.clave}` },
  )
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <Lado material={par.queda} rotulo="Quedaría" cuentaId={cuentaId} />
      <Lado material={par.repetido} rotulo="Se le uniría" cuentaId={cuentaId} />
      {(par.nota || revisa) && (
        <div className="space-y-2 md:col-span-2 xl:col-span-1 xl:w-64">
          {par.nota && <p className="text-xs text-texto">Antes de decidir: {par.nota.charAt(0).toLowerCase() + par.nota.slice(1)}</p>}
          {revisa && (
            <div className="flex flex-wrap gap-2">
              {une && (
                <Boton type="button" variante="contorno" disabled={distintos.enviando} onClick={() => setAbierta(true)} data-son-el-mismo="">
                  Son el mismo
                </Boton>
              )}
              <form onSubmit={distintos.alEnviar}>
                <input type="hidden" name="uno" value={par.repetido.id} />
                <input type="hidden" name="otro" value={par.queda.id} />
                <input type="hidden" name="distintos" value="si" />
                <Boton type="submit" variante="fantasma" cargando={distintos.enviando} data-son-distintos="">
                  Son distintos
                </Boton>
              </form>
            </div>
          )}
          {distintos.error && (
            <p role="alert" className="text-sm text-peligro">
              {distintos.error}
            </p>
          )}
        </div>
      )}
      {une && <UnirLosDos par={par} abierta={abierta} setAbierta={setAbierta} alUnir={(texto) => alResolver(par, texto)} />}
    </div>
  )
}

/** Un material del par: su foto, su nombre entero y lo que hay con ese código. */
function Lado({ material: m, rotulo, cuentaId }: { material: LadoDelPar; rotulo: string; cuentaId: string }) {
  return (
    <div className="min-w-0 space-y-1" data-lado={m.codigo}>
      <p className="text-xs font-medium text-texto-suave">{rotulo}</p>
      <div className="flex items-start gap-3">
        {m.imagen && <FotoDelMaterial material={m.id} descripcion={m.descripcion} codigo={m.codigo} foto={m.imagen} pone={false} cuentaId={cuentaId} alDecir={() => {}} />}
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words text-texto">{m.descripcion}</p>
          <p className="text-xs break-words text-texto-suave">
            <span className="tabular">{m.codigo}</span>
            {m.subfamilia ? ` · ${m.subfamilia}` : ''}
            {m.foto ? '' : ' · sin foto'}
          </p>
          <p className="mt-1 text-sm text-texto">
            Hay <span className="tabular font-semibold">{conUnidad(m.existencia, m.unidad)}</span>
          </p>
          {m.proveedor && <p className="mt-1 text-xs break-words text-texto-suave">Proveedor: {m.proveedor}</p>}
        </div>
      </div>
    </div>
  )
}

/** Qué mirar para saber cuánto hay, según lo que dice cada código. */
function pistaDelTotal(queda: LadoDelPar, repetido: LadoDelPar): string {
  if (repetido.existencia !== 0 && queda.unidad !== repetido.unidad) {
    return `Uno se cuenta en ${queda.unidad || 'otra unidad'} y el otro en ${repetido.unidad || 'otra unidad'}: escríbelo en ${queda.unidad || 'la del que queda'}.`
  }
  if (repetido.existencia === 0 && queda.existencia === 0) return 'Ninguno de los dos tiene saldo.'
  if (repetido.existencia === 0 || queda.existencia === 0) return 'Solo uno de los dos tiene saldo.'
  if (repetido.existencia === queda.existencia) {
    return `Los dos dicen ${conUnidad(queda.existencia, queda.unidad)}. Si es lo mismo contado dos veces, déjalo así; si se contaron aparte, son ${conUnidad(queda.existencia + repetido.existencia, queda.unidad)}.`
  }
  return `Uno dice ${conUnidad(queda.existencia, queda.unidad)} y el otro ${conUnidad(repetido.existencia, repetido.unidad)}: cuenta lo que hay.`
}

const enTexto = (n: number | null) => (n === null ? '' : String(n))

/** La ventana que une los dos: qué código queda y cuánto hay en total. */
function UnirLosDos({ par, abierta, setAbierta, alUnir }: { par: ParPorVer; abierta: boolean; setAbierta: (abierta: boolean) => void; alUnir: (texto: string) => void }) {
  const [elegido, setElegido] = useState(par.queda.id)
  const [total, setTotal] = useState(() => enTexto(totalPropuesto(par.queda, par.repetido)))
  const deQueda = elegido === par.queda.id
  const queda = deQueda ? par.queda : par.repetido
  const repetido = deQueda ? par.repetido : par.queda
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    unirRepetidos,
    (r) => alUnir(r.mensaje ?? `Quedó «${queda.descripcion}» (${queda.codigo}).`),
    { corrige: true, documento: `unir:${par.clave}` },
  )

  function elegir(material: LadoDelPar, otro: LadoDelPar) {
    setElegido(material.id)
    // En otra unidad, la cantidad escrita ya no quiere decir lo mismo.
    if (material.unidad !== otro.unidad) setTotal(enTexto(totalPropuesto(material, otro)))
  }
  function cerrar() {
    // Ya había entrado la primera vez: al volver a abrir no se repite ese aviso.
    if (yaEntroLaPrimeraVez(error)) limpiar()
    setAbierta(false)
  }

  return (
    <Ventana
      abierta={abierta}
      alCerrar={cerrar}
      titulo="Unir en un solo código"
      descripcion="El que se une sale del catálogo y conserva su historial en el kardex: no se borra nada."
      ancho="lg"
    >
      <form onSubmit={alEnviar} className="space-y-4" data-unir="">
        <input type="hidden" name="repetido" value={repetido.id} />
        <input type="hidden" name="saldo_queda" value={queda.existencia} />
        <input type="hidden" name="saldo_repetido" value={repetido.existencia} />
        <fieldset disabled={enviando} className="min-w-0 space-y-2">
          <legend className="mb-1 text-xs font-medium text-texto-suave">
            ¿Qué código queda?<span className="ml-0.5 text-peligro">*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { m: par.queda, otro: par.repetido },
              { m: par.repetido, otro: par.queda },
            ].map(({ m, otro }) => {
              const motivo = porQueNoQueda(m, otro)
              return (
                <label
                  key={m.id}
                  className={cn(
                    'flex min-h-11 gap-3 rounded-[var(--radius-base)] border p-3',
                    motivo ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                    elegido === m.id ? 'border-acento bg-acento-suave' : 'border-borde',
                  )}
                >
                  <input type="radio" name="queda" value={m.id} required disabled={Boolean(motivo)} checked={elegido === m.id} onChange={() => elegir(m, otro)} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium break-words text-texto">{m.descripcion}</span>
                    <span className="block text-xs break-words text-texto-suave">
                      <span className="tabular">{m.codigo}</span> · hay <span className="tabular">{conUnidad(m.existencia, m.unidad)}</span>
                    </span>
                    {motivo && <span className="mt-1 block text-xs text-texto-suave">No puede quedar. {motivo}</span>}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <Campo etiqueta={`¿Cuánto hay en total${queda.unidad ? `, en ${queda.unidad}` : ''}?`} htmlFor={`total-${par.clave}`} requerido ayuda={pistaDelTotal(queda, repetido)} ayudaEnIcono={false}>
          <Entrada
            id={`total-${par.clave}`}
            name="total"
            inputMode="decimal"
            autoComplete="off"
            required
            pattern="\d+([.,]\d{0,3})?"
            title="De 0 en adelante, con hasta 3 decimales"
            className="tabular w-40"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            disabled={enviando}
          />
        </Campo>
        <p className="text-sm text-texto-suave">
          Sale del catálogo «{repetido.descripcion}» (<span className="tabular">{repetido.codigo}</span>). Lo que venga de él en una orden de compra entrará con el código que queda.
        </p>
        <PieDeVentana error={error} enviando={enviando} texto="Unir los dos" alCancelar={cerrar} />
      </form>
    </Ventana>
  )
}

/** Devuelve a la lista un par que se dejó como distinto. */
export function VolverARevisar({ uno, otro, nombre }: { uno: string; otro: string; nombre: string }) {
  const { alEnviar, enviando, error } = useEnvio(revisarRepetidos, undefined, { corrige: true, documento: `revisar:${uno}:${otro}` })
  return (
    <form onSubmit={alEnviar} className="space-y-1">
      <input type="hidden" name="uno" value={uno} />
      <input type="hidden" name="otro" value={otro} />
      <input type="hidden" name="distintos" value="no" />
      <Boton type="submit" variante="contorno" tamano="sm" cargando={enviando} aria-label={`Volver a revisar ${nombre}`}>
        Volver a revisar
      </Boton>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
    </form>
  )
}
