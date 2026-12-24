'use client'

import { useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import { yaEntroLaPrimeraVez } from '@/lib/acciones'
import { ponerPrimeroLaFoto, porQueNoQueda, totalPropuesto, type MaterialComparado } from '@/lib/dominio/repetidos'
import { deLaFila, useEnvio } from '@/lib/envio'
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
/** Con otra unidad, las cantidades no se pueden comparar ni sumar: hay que saberlo antes de decidir. */
const enOtraUnidad = (a: LadoDelPar, b: LadoDelPar) =>
  a.unidad === b.unidad ? null : `Uno se cuenta en ${a.unidad || 'una unidad sin nombre'} y el otro en ${b.unidad || 'una unidad sin nombre'}.`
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
  const unidades = enOtraUnidad(par.queda, par.repetido)
  return (
    // Quien solo consulta no tiene botones: la nota va debajo, y las dos columnas
    // empiezan en el mismo sitio en todas las filas.
    <div className={cn('grid gap-4 md:grid-cols-2', revisa && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]')}>
      <Lado material={par.queda} rotulo="Quedaría" cuentaId={cuentaId} />
      <Lado material={par.repetido} rotulo="Se le uniría" cuentaId={cuentaId} />
      {(par.nota || unidades || revisa) && (
        <div className={cn('space-y-2 md:col-span-2', revisa && 'xl:col-span-1 xl:w-64')}>
          {par.nota && <p className="text-xs text-texto">Antes de decidir: {par.nota.charAt(0).toLowerCase() + par.nota.slice(1)}</p>}
          {unidades && (
            <p className="text-xs text-texto" data-otra-unidad="">
              {unidades}
            </p>
          )}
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
  const unidades = enOtraUnidad(queda, repetido)
  if (unidades) return `${unidades} Escríbelo en ${queda.unidad || 'la del que queda'}.${repetido.existencia === 0 ? ' El que se une no tiene saldo.' : ''}`
  if (repetido.existencia === 0 && queda.existencia === 0) return 'Ninguno de los dos tiene saldo.'
  if (repetido.existencia === 0 || queda.existencia === 0) return 'Solo uno de los dos tiene saldo.'
  if (repetido.existencia === queda.existencia) {
    return `Los dos dicen ${conUnidad(queda.existencia, queda.unidad)}. Si es lo mismo contado dos veces, son ${conUnidad(queda.existencia, queda.unidad)}; si se contaron aparte, ${conUnidad(queda.existencia + repetido.existencia, queda.unidad)}.`
  }
  return `Uno dice ${conUnidad(queda.existencia, queda.unidad)} y el otro ${conUnidad(repetido.existencia, repetido.unidad)}: cuenta lo que hay.`
}

const enTexto = (n: number | null) => (n === null ? '' : String(n))

/** La ventana que une los dos: qué código queda y cuánto hay en total. */
function UnirLosDos({ par, abierta, setAbierta, alUnir }: { par: ParPorVer; abierta: boolean; setAbierta: (abierta: boolean) => void; alUnir: (texto: string) => void }) {
  const [elegido, setElegido] = useState(par.queda.id)
  // Lo escrito va con los saldos que se miraban. Si uno cambia —se unió otro par con
  // el mismo material, entró una compra—, deja de valer y se vuelve a pedir: con la
  // cantidad de antes, la unión descontaba lo que acababa de entrar. Tampoco se
  // propone otra en su lugar: quien contó 8 enviaba 5 sin verlo.
  const [escrito, setEscrito] = useState<{ saldos: string; texto: string } | null>(null)
  const saldos = [par.queda, par.repetido].map((m) => `${m.id}:${m.existencia}`).sort().join('|')
  const deQueda = elegido === par.queda.id || porQueNoQueda(par.repetido, par.queda) !== null
  const queda = deQueda ? par.queda : par.repetido
  const repetido = deQueda ? par.repetido : par.queda
  const cambioElSaldo = escrito !== null && escrito.saldos !== saldos
  const total = escrito ? (cambioElSaldo ? '' : escrito.texto) : enTexto(totalPropuesto(queda, repetido))
  const faltaLaFoto = ponerPrimeroLaFoto(par.queda, par.repetido)
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    unirRepetidos,
    (r) => alUnir(r.mensaje ?? `Quedó «${queda.descripcion}» (${queda.codigo}).`),
    { corrige: true, ...deLaFila(`unir:${par.clave}`, `lo de unir «${repetido.descripcion}» (${repetido.codigo}) con «${queda.descripcion}» (${queda.codigo})`) },
  )

  function elegir(material: LadoDelPar, otro: LadoDelPar) {
    setElegido(material.id)
    // En otra unidad, la cantidad escrita ya no quiere decir lo mismo.
    if (material.unidad !== otro.unidad) setEscrito(null)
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
                    // Apagada por el fondo y no por la opacidad: el motivo tiene que leerse.
                    motivo ? 'cursor-not-allowed bg-superficie-2' : 'cursor-pointer',
                    queda.id === m.id && !motivo ? 'border-acento bg-acento-suave' : 'border-borde',
                  )}
                >
                  <input type="radio" name="queda" value={m.id} required disabled={Boolean(motivo)} checked={queda.id === m.id && !motivo} onChange={() => elegir(m, otro)} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className={cn('block text-sm font-medium break-words', motivo ? 'text-texto-suave' : 'text-texto')}>{m.descripcion}</span>
                    <span className="block text-xs break-words text-texto-suave">
                      <span className="tabular">{m.codigo}</span> · hay <span className="tabular">{conUnidad(m.existencia, m.unidad)}</span>
                    </span>
                    {motivo && <span className="mt-1 block text-xs text-texto">No puede quedar. {motivo}</span>}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        {faltaLaFoto ? (
          <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" data-falta-la-foto="">
            {faltaLaFoto}
          </p>
        ) : (
          <>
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
                onChange={(e) => setEscrito({ saldos, texto: e.target.value })}
                disabled={enviando}
              />
            </Campo>
            {/* Siempre puesto: la región que nace con su texto no se anuncia. */}
            <p role="status" className={cambioElSaldo ? 'text-sm text-aviso' : 'sr-only'} data-saldo-cambio={cambioElSaldo ? '' : undefined}>
              {cambioElSaldo && `El saldo cambió${escrito.texto ? `: habías escrito ${escrito.texto}` : ''}. Cuenta otra vez y escríbelo.`}
            </p>
            <p className="text-sm text-texto-suave">
              Sale del catálogo «{repetido.descripcion}» (<span className="tabular">{repetido.codigo}</span>).{' '}
              {queda.unidad === repetido.unidad
                ? 'Lo que venga de él en una orden de compra entrará con el código que queda.'
                : 'Si está en una orden de compra por llegar, todavía no se puede unir: únelos cuando llegue, porque se cuenta en otra unidad.'}
            </p>
          </>
        )}
        <PieDeVentana error={error} enviando={enviando} texto={faltaLaFoto ? undefined : 'Unir los dos'} alCancelar={cerrar} />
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
