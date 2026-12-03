'use client'

import { useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ConRotulo } from '@/components/ui/con-rotulo'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { SinDatos } from '@/components/ui/tabla'
import type { MaterialPorRevisar } from '@/lib/datos/materiales-por-revisar'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { revisarMaterialNuevo, unirMaterialNuevo } from './acciones-material'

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
 * otro con otro nombre). Al terminar, el bloque desaparece con el refresco y, si era
 * el último, la tarjeta se queda con su vacío: el aviso de que quedó vive aquí,
 * siempre puesto y con el cursor, y no en el bloque que se fue.
 */
export function BandejaPorRevisar({ materiales, catalogos, existentes }: {
  materiales: MaterialPorRevisar[]
  catalogos: Catalogos
  existentes: MaterialParaUnir[]
}) {
  const [mensaje, setMensaje] = useState<string | null>(null)
  const aviso = useRef<HTMLParagraphElement>(null)
  // El bloque que se fue se llevaba el cursor: pasa al aviso, que dice qué quedó.
  useEffect(() => {
    if (mensaje) aviso.current?.focus()
  }, [mensaje])
  return (
    <div className="space-y-3">
      <p ref={aviso} tabIndex={-1} role="status" className={mensaje ? 'text-sm text-exito outline-none' : 'sr-only'}>
        {mensaje}
      </p>
      {materiales.length === 0 ? (
        <SinDatos compacto titulo="Nada por revisar" descripcion="Cuando Logística dé de alta un material que no está en el catálogo, aparecerá aquí y te llegará un aviso." />
      ) : materiales.map((m) => (
        <MaterialParaRevisar key={m.id} material={m} catalogos={catalogos} existentes={existentes} alTerminar={setMensaje} />
      ))}
    </div>
  )
}

type Modo = 'ver' | 'corregir' | 'unir'

function MaterialParaRevisar({ material: m, catalogos, existentes, alTerminar }: {
  material: MaterialPorRevisar
  catalogos: Catalogos
  existentes: MaterialParaUnir[]
  alTerminar: (mensaje: string) => void
}) {
  const [modo, setModo] = useState<Modo>('ver')
  const prefijo = `mr-${m.id.slice(0, 8)}`
  const categoria = catalogos.categorias.find((c) => c.id === m.categoriaId)?.nombre ?? '—'
  const unidad = catalogos.unidades.find((u) => u.id === m.unidadId)
  // La unidad es lo que ata el saldo: con movimientos, o pedido ya en ella, no cambia.
  const fijaLaUnidad = m.conMovimientos || m.conPedidos
  const porQueFija = m.conMovimientos
    ? 'Ya se movió en el almacén: su unidad ya no cambia.'
    : 'Ya lo pide un requerimiento, una OT o un código interno: su unidad ya no cambia.'

  return (
    <section className="rounded-[var(--radius-base)] border border-borde bg-superficie" aria-labelledby={`${prefijo}-titulo`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-borde px-4 py-3">
        <div className="min-w-0">
          <h3 id={`${prefijo}-titulo`} className="text-sm font-semibold text-texto">{m.descripcion}</h3>
          <p className="text-xs text-texto-suave">
            Lo dio de alta {m.darDeAltaPor ?? 'Logística'} el {fecha(m.darDeAltaEn)}
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-1">
          {m.enOrdenes > 0 && (
            <Insignia tono="aviso">{m.enOrdenes === 1 ? 'En 1 orden de compra' : `En ${m.enOrdenes} órdenes de compra`}</Insignia>
          )}
          {m.conMovimientos && <Insignia tono="neutro">Ya se movió</Insignia>}
        </span>
      </div>

      {modo === 'unir' ? (
        <FormularioUnir material={m} prefijo={prefijo} existentes={existentes} bloqueado={fijaLaUnidad} porQueBloqueado={porQueFija}
          alCancelar={() => setModo('ver')} alTerminar={alTerminar} />
      ) : (
        <FormularioRevisar material={m} prefijo={prefijo} catalogos={catalogos} corrigiendo={modo === 'corregir'}
          lectura={{ categoria, unidad: unidad ? `${unidad.codigo} · ${unidad.nombre}` : m.unidad }}
          fijaLaUnidad={fijaLaUnidad} porQueFija={porQueFija}
          alCorregir={() => setModo('corregir')} alUnir={() => setModo('unir')} alCancelar={() => setModo('ver')} alTerminar={alTerminar} />
      )}
    </section>
  )
}

function FormularioRevisar({ material: m, prefijo, catalogos, corrigiendo, lectura, fijaLaUnidad, porQueFija, alCorregir, alUnir, alCancelar, alTerminar }: {
  material: MaterialPorRevisar
  prefijo: string
  catalogos: Catalogos
  corrigiendo: boolean
  lectura: { categoria: string; unidad: string }
  fijaLaUnidad: boolean
  porQueFija: string
  alCorregir: () => void
  alUnir: () => void
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  // De cuál material: el rechazo de uno no se pinta en otro bloque.
  const { alEnviar, enviando, error } = useEnvio(revisarMaterialNuevo, (r) => alTerminar(r.mensaje ?? 'Material confirmado.'),
    { documento: `material:${m.id}` })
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
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <ConRotulo rotulo="Código"><span className="font-mono text-sm">{m.codigo}</span></ConRotulo>
              <ConRotulo rotulo="Unidad"><span className="text-sm">{lectura.unidad}</span></ConRotulo>
              <ConRotulo rotulo="Categoría"><span className="text-sm">{lectura.categoria}</span></ConRotulo>
              <ConRotulo rotulo="Especificación"><span className="text-sm">{m.especificacion || 'Sin especificación'}</span></ConRotulo>
            </dl>
            {esProvisional && (
              <p className="text-xs text-texto-suave">El código es provisional, del sistema: si ya tiene el de tu hoja de almacén, corrígelo.</p>
            )}
            {fijaLaUnidad && <p className="text-xs text-texto-suave">{porQueFija}</p>}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-borde px-4 py-3">
        <Boton type="submit" cargando={enviando}>{corrigiendo ? 'Guardar y confirmar' : 'Confirmar tal cual'}</Boton>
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
        {!bloqueado && <Boton type="submit" cargando={enviando} disabled={!con}>Unir al del catálogo</Boton>}
        <Boton type="button" variante="fantasma" disabled={enviando} onClick={alCancelar}>{bloqueado ? 'Volver' : 'Cancelar'}</Boton>
        <p ref={aviso} tabIndex={-1} role="alert" className={error ? 'w-full text-sm text-peligro outline-none' : 'sr-only'}>{error}</p>
      </div>
    </form>
  )
}
