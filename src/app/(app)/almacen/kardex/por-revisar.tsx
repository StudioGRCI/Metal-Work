'use client'

import { Check } from 'lucide-react'
import { useRef, useState } from 'react'

import { AvisoEnfocado } from '@/components/ui/aviso-enfocado'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { ListaQueSeDecide, useLoDecidido } from '@/components/ui/lista-que-se-decide'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { SinDatos } from '@/components/ui/tabla'
import type { MaterialPorRevisar, MaterialRevisado } from '@/lib/datos/materiales-por-revisar'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'
import { cn } from '@/lib/utils'

import { revisarMaterialNuevo, unirMaterialNuevo, type MaterialGuardado } from './acciones-material'

type Catalogos = {
  categorias: { id: string; codigo: string; nombre: string }[]
  unidades: { id: string; codigo: string; nombre: string }[]
}

/** Un material del catálogo con el que se puede unir el que Logística dio de alta. */
export type MaterialParaUnir = { id: string; codigo: string; descripcion: string; unidad: string | null }

/**
 * Los materiales que Logística dio de alta y Almacén todavía no revisó, uno por
 * bloque. Cada uno se ve en lectura con tres salidas: «Confirmar tal cual» (lo más
 * común), «Corregir» (abre los campos) y «Ya está en el catálogo» (es el mismo que
 * otro con otro nombre). El que se revisa se queda en su sitio y dice ahí cómo quedó
 * (`ListaQueSeDecide`): antes se iba y el siguiente subía a su lugar, con «Confirmar
 * tal cual» donde se había tocado; el segundo toque confirmaba otro material sin que
 * nadie lo mirara (supervisión 2026-12-23, punto 10).
 */
export function BandejaPorRevisar({ materiales, revisados, catalogos, existentes }: {
  materiales: MaterialPorRevisar[]
  /** Cómo quedaron los que se revisaron hace poco, por su id (`materialesRecienRevisados`). */
  revisados: Record<string, { estado: MaterialRevisado; muestra: string }>
  catalogos: Catalogos
  existentes: MaterialParaUnir[]
}) {
  return (
    <div className="space-y-3">
      <ListaQueSeDecide
        filas={materiales.map((m) => ({
          id: m.id,
          pedido: m.darDeAltaEn,
          muestra: m.muestra,
          nodo: <MaterialParaRevisar material={m} catalogos={catalogos} existentes={existentes} />,
        }))}
        comoQuedaron={revisados}
        vacia={<SinDatos compacto titulo="Nada por revisar" descripcion="Cuando Logística dé de alta un material que no está en el catálogo, aparecerá aquí y te llegará un aviso." />}
      />
    </div>
  )
}

type Modo = 'ver' | 'corregir' | 'unir'

const COMO_QUEDO = {
  CONFIRMADO: { etiqueta: 'Confirmado', tono: 'exito' },
  DE_BAJA: { etiqueta: 'Fuera del catálogo', tono: 'neutro' },
} as const
const YA_NO_ESPERA = { etiqueta: 'Ya no espera', tono: 'neutro' } as const

/** Cómo quedó el que no se revisó aquí: lo hizo otra persona, o la respuesta no llegó. */
function comoLoDiceLaBase(nombre: string, { estado, cambio }: { estado: string | null; cambio: boolean }) {
  if (estado === 'CONFIRMADO') return cambio ? `«${nombre}» ya está confirmado, con cambios: búscalo en el kardex para ver cómo quedó.` : `«${nombre}» ya está confirmado.`
  if (estado === 'DE_BAJA') return `«${nombre}» ya no está en el catálogo: se unió a otro material o se dio de baja.`
  return `«${nombre}» ya no está por revisar.`
}

function MaterialParaRevisar({ material: m, catalogos, existentes }: {
  material: MaterialPorRevisar
  catalogos: Catalogos
  existentes: MaterialParaUnir[]
}) {
  const [modo, setModo] = useState<Modo>('ver')
  // Con qué datos se confirmó: el que se corrigió se lee como quedó, no como estaba.
  const [guardado, setGuardado] = useState<MaterialGuardado | null>(null)
  // Lo corregido al reenviar no entró: el primer envío ya lo había confirmado como estaba.
  const [sinGuardar, setSinGuardar] = useState(false)
  const { dice, quedo } = useLoDecidido(m.id)
  const prefijo = `mr-${m.id.slice(0, 8)}`
  // La unidad es lo que ata el saldo: con movimientos, o pedido ya en ella, no cambia.
  const fijaLaUnidad = m.conMovimientos || m.conPedidos
  const porQueFija = m.conMovimientos
    ? 'Ya se movió en el almacén: su unidad ya no cambia.'
    : 'Ya lo pide un requerimiento, una OT o un código interno: su unidad ya no cambia.'

  const quedoComo = dice && (COMO_QUEDO[dice.estado as MaterialRevisado] ?? YA_NO_ESPERA)
  const seConfirmoAqui = dice?.estado === 'CONFIRMADO' && dice.texto !== null && guardado !== null
  const datos: MaterialGuardado = seConfirmoAqui ? guardado : m
  const lectura = <DatosDelMaterial datos={datos} unidad={m.unidad} catalogos={catalogos} />
  // Unido a otro, o corregido por otra persona, lo que se leía aquí ya no es cierto.
  const sigueSiendoCierto = seConfirmoAqui || (dice?.estado === 'CONFIRMADO' && !dice.cambio)

  return (
    <section className="flex flex-col rounded-[var(--radius-base)] border border-borde bg-superficie" aria-labelledby={`${prefijo}-titulo`}
      {...(dice ? { 'data-decidida': m.id } : { 'data-por-revisar': m.id })}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-borde px-4 py-3">
        <div className="min-w-0">
          <h3 id={`${prefijo}-titulo`} className="text-sm font-semibold text-texto">{datos.descripcion}</h3>
          <p className="text-xs text-texto-suave">
            Lo dio de alta {m.darDeAltaPor ?? 'Logística'} el {fecha(m.darDeAltaEn)}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-1">
          {m.enOrdenes > 0 && (
            <Insignia tono="aviso">{m.enOrdenes === 1 ? 'En 1 orden de compra' : `En ${m.enOrdenes} órdenes de compra`}</Insignia>
          )}
          {m.conMovimientos && <Insignia tono="neutro">Ya se movió</Insignia>}
          {quedoComo && <Insignia tono={quedoComo.tono}>{quedoComo.etiqueta}</Insignia>}
        </span>
      </div>

      {dice ? (
        <>
          {sigueSiendoCierto && <div className="px-4 py-3">{lectura}</div>}
          {/* Donde estaba el botón que se tocó: abajo si el bloque era un formulario, que medía más que la lectura. */}
          <div className={cn('flex border-t border-borde px-4 py-3', modo === 'ver' ? 'flex-1' : 'mt-auto')}>
            <AvisoEnfocado soloSiQuedoSuelto sinQuitarloAOtroAviso={dice.texto === null} sinMoverLaPagina className={cn('flex-1', dice.texto === null && 'text-texto')}>
              {dice.texto ??
                (sinGuardar && dice.estado === 'CONFIRMADO'
                  ? `«${m.descripcion}» ${dice.cambio ? 'ya estaba confirmado, con otros datos: lo último que corregiste no se guardó. Búscalo en el kardex para ver cómo quedó.' : 'ya estaba confirmado desde tu primer envío: lo que corregiste no se guardó.'}`
                  : comoLoDiceLaBase(m.descripcion, dice))}
            </AvisoEnfocado>
          </div>
        </>
      ) : modo === 'unir' ? (
        <FormularioUnir material={m} prefijo={prefijo} existentes={existentes} bloqueado={fijaLaUnidad} porQueBloqueado={porQueFija}
          alCancelar={() => setModo('ver')} alTerminar={(texto) => quedo({ estado: 'DE_BAJA', texto })} />
      ) : (
        <FormularioRevisar material={m} prefijo={prefijo} catalogos={catalogos} corrigiendo={modo === 'corregir'}
          lectura={lectura}
          fijaLaUnidad={fijaLaUnidad} porQueFija={porQueFija}
          alCorregir={() => setModo('corregir')} alUnir={() => setModo('unir')} alCancelar={() => setModo('ver')} alPerderse={() => setSinGuardar(true)}
          alTerminar={(texto, datos) => {
            setGuardado(datos)
            quedo({ estado: 'CONFIRMADO', texto })
          }} />
      )}
    </section>
  )
}

/** Lo que se confirma, en lectura; `unidad`, por si la suya ya no está entre las que se eligen. */
function DatosDelMaterial({ datos, unidad, catalogos }: { datos: MaterialGuardado; unidad: string; catalogos: Catalogos }) {
  const suya = catalogos.unidades.find((u) => u.id === datos.unidadId)
  return (
    <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
      <ConRotulo rotulo="Código"><span className="font-mono text-sm">{datos.codigo}</span></ConRotulo>
      <ConRotulo rotulo="Unidad"><span className="text-sm">{suya ? `${suya.codigo} · ${suya.nombre}` : unidad}</span></ConRotulo>
      <ConRotulo rotulo="Categoría"><span className="text-sm">{catalogos.categorias.find((c) => c.id === datos.categoriaId)?.nombre ?? '—'}</span></ConRotulo>
      <ConRotulo rotulo="Especificación"><span className="text-sm">{datos.especificacion || 'Sin especificación'}</span></ConRotulo>
    </dl>
  )
}

function FormularioRevisar({ material: m, prefijo, catalogos, corrigiendo, lectura, fijaLaUnidad, porQueFija, alCorregir, alUnir, alCancelar, alPerderse, alTerminar }: {
  material: MaterialPorRevisar
  prefijo: string
  catalogos: Catalogos
  corrigiendo: boolean
  /** Los datos tal cual se confirman. */
  lectura: React.ReactNode
  fijaLaUnidad: boolean
  porQueFija: string
  alCorregir: () => void
  alUnir: () => void
  alCancelar: () => void
  /** Se corrigió, y la base ya lo tenía confirmado de un envío anterior. */
  alPerderse: () => void
  alTerminar: (mensaje: string, datos: MaterialGuardado | null) => void
}) {
  // De cuál material: el rechazo de uno no se pinta en otro bloque.
  const { alEnviar, enviando, error } = useEnvio(revisarMaterialNuevo, (r) => alTerminar(r.mensaje ?? 'Material confirmado.', r.datos ?? null),
    { documento: `material:${m.id}`, alYaEntrar: () => { if (corrigiendo) alPerderse() } })
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  const esProvisional = m.codigo.startsWith('PROV-')

  return (
    <form onSubmit={alEnviar}>
      <input type="hidden" name="material_id" value={m.id} />
      <div className="space-y-3 px-4 py-3">
        {corrigiendo ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Nombre" htmlFor={`${prefijo}-nombre`} requerido ayuda="Como se pide al proveedor: tipo, medida y calidad.">
                <Entrada id={`${prefijo}-nombre`} name="descripcion" required minLength={3} maxLength={300}
                  defaultValue={m.descripcion} disabled={enviando} autoComplete="off" />
              </Campo>
              <Campo etiqueta="Código" htmlFor={`${prefijo}-codigo`} requerido
                ayuda={esProvisional ? 'Es un código provisional del sistema: escribe el de tu hoja de almacén (por ejemplo MP-PL-AC-LA-0123).' : 'El código de almacén, como en tu hoja.'}>
                <Entrada id={`${prefijo}-codigo`} name="codigo" required minLength={3} maxLength={40}
                  defaultValue={m.codigo} disabled={enviando} autoComplete="off" className="font-mono uppercase" />
              </Campo>
              <Campo etiqueta="Categoría" htmlFor={`${prefijo}-categoria`} requerido>
                <Seleccion id={`${prefijo}-categoria`} name="categoria_id" required defaultValue={m.categoriaId} disabled={enviando}>
                  {catalogos.categorias.map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </Seleccion>
              </Campo>
              <Campo etiqueta="Unidad" htmlFor={`${prefijo}-unidad`} requerido ayuda={fijaLaUnidad ? porQueFija : 'En qué se cuenta al recibirlo y al sacarlo.'}>
                {/* Un campo desactivado no se envía: la unidad que no cambia viaja aparte. */}
                {fijaLaUnidad && <input type="hidden" name="unidad_medida_id" value={m.unidadId} />}
                <Seleccion id={`${prefijo}-unidad`} name={fijaLaUnidad ? undefined : 'unidad_medida_id'} required defaultValue={m.unidadId} disabled={fijaLaUnidad || enviando}>
                  {catalogos.unidades.map((u) => (
                    <option key={u.id} value={u.id}>{u.codigo} · {u.nombre}</option>
                  ))}
                </Seleccion>
              </Campo>
            </div>
            <Campo etiqueta="Especificación" htmlFor={`${prefijo}-espec`} ayuda="Opcional: norma, medida, calidad">
              <Entrada id={`${prefijo}-espec`} name="especificacion_tecnica" maxLength={300} defaultValue={m.especificacion}
                disabled={enviando} autoComplete="off" />
            </Campo>
            {m.enOrdenes > 0 && (
              <p className="text-xs text-texto-suave">
                Si cambias el nombre, la unidad o el código, quien hizo {m.enOrdenes === 1 ? 'esa orden' : 'esas órdenes'} recibe un aviso para revisar lo pedido.
              </p>
            )}
          </>
        ) : (
          <>
            {/* Lo que hay, tal cual se confirma: el valor viaja escondido. */}
            <input type="hidden" name="descripcion" value={m.descripcion} />
            <input type="hidden" name="codigo" value={m.codigo} />
            <input type="hidden" name="categoria_id" value={m.categoriaId} />
            <input type="hidden" name="unidad_medida_id" value={m.unidadId} />
            <input type="hidden" name="especificacion_tecnica" value={m.especificacion} />
            {lectura}
            {esProvisional && (
              <p className="text-xs text-texto-suave">El código es provisional, del sistema: si ya tiene el de tu hoja de almacén, corrígelo.</p>
            )}
            {fijaLaUnidad && <p className="text-xs text-texto-suave">{porQueFija}</p>}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-borde px-4 py-3">
        <Boton type="submit" cargando={enviando}>
          {/* La rueda ocupa su lugar: al salir de la nada empujaba «Ya está en el catálogo» a otro renglón, y las de abajo bajaban. */}
          {!enviando && <Check aria-hidden className="size-3.5" />}
          {corrigiendo ? 'Guardar y confirmar' : 'Confirmar tal cual'}
        </Boton>
        {corrigiendo ? (
          <Boton type="button" variante="fantasma" disabled={enviando} onClick={alCancelar}>Cancelar</Boton>
        ) : (
          <>
            <Boton type="button" variante="contorno" disabled={enviando} onClick={alCorregir}>Corregir</Boton>
            <Boton type="button" variante="fantasma" disabled={enviando} onClick={alUnir}>Ya está en el catálogo</Boton>
          </>
        )}
        <p ref={aviso} tabIndex={-1} role="alert" className={error ? 'w-full text-sm text-peligro outline-none' : 'sr-only'}>{error}</p>
      </div>
    </form>
  )
}

/** «Es el mismo que…»: se elige el material del catálogo, en la misma unidad, y las órdenes pasan a él. */
function FormularioUnir({ material: m, prefijo, existentes, bloqueado, porQueBloqueado, alCancelar, alTerminar }: {
  material: MaterialPorRevisar
  prefijo: string
  existentes: MaterialParaUnir[]
  bloqueado: boolean
  porQueBloqueado: string
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const { alEnviar, enviando, error } = useEnvio(unirMaterialNuevo, (r) => alTerminar(r.mensaje ?? 'Material unido.'),
    { documento: `material-unir:${m.id}` })
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(enviando, error, () => aviso.current)
  const [con, setCon] = useState('')
  // Solo los de la misma unidad: las cantidades de las órdenes no cambian de unidad al unirse.
  const opciones = existentes
    .filter((e) => e.id !== m.id && e.unidad === m.unidad)
    .map((e) => ({ valor: e.id, etiqueta: e.descripcion, detalle: e.codigo }))

  return (
    <form onSubmit={alEnviar}>
      <input type="hidden" name="material_id" value={m.id} />
      <div className="space-y-3 px-4 py-3">
        {bloqueado ? (
          <p className="text-sm text-texto">{porQueBloqueado} Un material que ya se movió o que ya piden no se une a otro: confírmalo como está.</p>
        ) : (
          <Campo etiqueta="Es el mismo que" htmlFor={`${prefijo}-con`} requerido
            ayuda={`Elige el material del catálogo que ya existía, en ${m.unidad}. Las órdenes de compra pasan a él y «${m.descripcion}» se da de baja.`}>
            <SeleccionBuscable id={`${prefijo}-con`} name="con_id" requerido valor={con} onChange={setCon}
              marcador="Elige del catálogo…" marcadorBusqueda="Nombre o código…" opciones={opciones} />
          </Campo>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-borde px-4 py-3">
        {!bloqueado && (
          <Boton type="submit" cargando={enviando} disabled={!con}>
            {!enviando && <Check aria-hidden className="size-3.5" />}
            Unir al del catálogo
          </Boton>
        )}
        <Boton type="button" variante="fantasma" disabled={enviando} onClick={alCancelar}>{bloqueado ? 'Volver' : 'Cancelar'}</Boton>
        <p ref={aviso} tabIndex={-1} role="alert" className={error ? 'w-full text-sm text-peligro outline-none' : 'sr-only'}>{error}</p>
      </div>
    </form>
  )
}
