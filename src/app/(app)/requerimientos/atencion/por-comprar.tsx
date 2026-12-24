'use client'

import { useMemo, useState } from 'react'

import type { CatalogosDeAlta } from '@/app/(app)/compras/ordenes/nuevo-material'
import { type Emitida, GenerarCompraDeInsumos, type InsumoParaCompra } from '@/app/(app)/compras/ordenes/formulario-directa'
import { DiasEnEspera } from '@/components/ui/dias-en-espera'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { DetalleEnTelefono, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import type { MaterialParaConteo } from '@/lib/datos/atencion-materiales'
import type { ProveedorParaCompra } from '@/lib/datos/proveedores'
import { proveedorEnUnaLinea, type ProveedorDelMaterial } from '@/lib/dominio/proveedor-de-material'
import { cantidad, fecha } from '@/lib/format'

/** Un insumo por comprar, con el material como lo nombra el catálogo para agruparlo. */
export type InsumoPorComprar = InsumoParaCompra & {
  material: string
  codigo_material: string | null
  fecha_requerida: string | null
  /** Días que su RQ lleva esperando la compra, por fecha de Lima (de la base), y desde cuándo. */
  dias: number | null
  desde: string | null
  /** La OC en que no alcanzó: esto es lo que quedó aparte de ella. */
  noAlcanzoEn: string | null
}

/** Los insumos de un tipo de RQ: una orden no junta los de operación con los de Administración. */
export type GrupoPorComprar = { tipo: string; titulo: string; descripcion: string; insumos: InsumoPorComprar[] }

/**
 * «Por comprar»: lo que falta de cada RQ, insumo por insumo y agrupado por
 * material, para marcar lo de varios RQ y emitir una sola orden para un
 * proveedor. Cada insumo sigue con su RQ y su código interno.
 */
export function PorComprar({
  grupos,
  preseleccion,
  proveedores,
  materiales,
  puedeRegistrarProveedor,
  altaDeMaterial,
}: {
  grupos: GrupoPorComprar[]
  /** El RQ desde el que se llegó: sus insumos vienen marcados. */
  preseleccion: string | null
  proveedores: ProveedorParaCompra[]
  materiales: MaterialParaConteo[]
  puedeRegistrarProveedor: boolean
  altaDeMaterial: CatalogosDeAlta | null
}) {
  const [aviso, setAviso] = useState<Emitida | null>(null)
  return (
    <div className="space-y-4">
      {aviso && (
        <p role="status" className={`text-sm ${aviso.aRevisar ? 'text-aviso' : 'text-exito'}`}>
          {aviso.texto}
        </p>
      )}
      {grupos.map((g) => (
        <GrupoDeInsumos
          key={g.tipo}
          grupo={g}
          preseleccion={preseleccion}
          proveedores={proveedores}
          materiales={materiales}
          puedeRegistrarProveedor={puedeRegistrarProveedor}
          altaDeMaterial={altaDeMaterial}
          alEmitir={setAviso}
        />
      ))}
    </div>
  )
}

function GrupoDeInsumos({
  grupo,
  preseleccion,
  proveedores,
  materiales,
  puedeRegistrarProveedor,
  altaDeMaterial,
  alEmitir,
}: {
  grupo: GrupoPorComprar
  preseleccion: string | null
  proveedores: ProveedorParaCompra[]
  materiales: MaterialParaConteo[]
  puedeRegistrarProveedor: boolean
  altaDeMaterial: CatalogosDeAlta | null
  alEmitir: (emitida: Emitida) => void
}) {
  const [marcados, setMarcados] = useState<Set<string>>(
    () => new Set(grupo.insumos.filter((i) => i.requerimiento_id === preseleccion).map((i) => i.id)),
  )
  // Lo que ya entró en una orden desaparece de la lista al volver de la base:
  // solo cuenta lo marcado que sigue en ella.
  const elegidos = grupo.insumos.filter((i) => marcados.has(i.id))
  const porMaterial = useMemo(() => {
    const grupos = new Map<string, InsumoPorComprar[]>()
    for (const i of grupo.insumos) {
      const clave = i.material_id ?? `sin-material-${i.id}`
      grupos.set(clave, [...(grupos.get(clave) ?? []), i])
    }
    return [...grupos.entries()].sort(([, a], [, b]) => a[0].material.localeCompare(b[0].material, 'es'))
  }, [grupo.insumos])

  const proveedorDe = useMemo(() => new Map(materiales.map((m) => [m.id, m.proveedor ?? null])), [materiales])

  function alternar(ids: string[], marcar: boolean) {
    setMarcados((previo) => {
      const nuevo = new Set(previo)
      for (const id of ids) {
        if (marcar) nuevo.add(id)
        else nuevo.delete(id)
      }
      return nuevo
    })
  }

  return (
    <Tarjeta className="overflow-hidden">
      <TarjetaCabecera
        titulo={grupo.titulo}
        descripcion={grupo.descripcion}
        acciones={
          <GenerarCompraDeInsumos
            grupo={grupo.tipo}
            insumos={elegidos}
            proveedores={proveedores}
            materiales={materiales}
            puedeRegistrarProveedor={puedeRegistrarProveedor}
            altaDeMaterial={altaDeMaterial}
            // La OC de un RQA elige de la base de Administración (decisión D6).
            padronProveedor={grupo.tipo === 'ADMINISTRACION' ? 'oficina' : undefined}
            alEmitir={(emitida) => {
              setMarcados(new Set())
              alEmitir(emitida)
            }}
          />
        }
      />
      <Tabla>
        <TablaCabecera>
          <tr>
            <TH className="w-12">
              <span className="sr-only">Marcar</span>
            </TH>
            <TH>Insumo</TH>
            {/* En el teléfono el RQ y el código van bajo el insumo: la tabla medía 467 px en una tarjeta de 356. */}
            <TH className="hidden sm:table-cell">Requerimiento</TH>
            <TH className="hidden sm:table-cell">Código interno</TH>
            <TH className="text-right">Falta</TH>
          </tr>
        </TablaCabecera>
        <tbody>
          {grupo.insumos.length === 0 ? (
            <SinDatos
              titulo="Nada por comprar"
              descripcion="Cuando Almacén revise un requerimiento y le falte algo, el insumo aparece aquí para que lo juntes en una orden."
            />
          ) : (
            porMaterial.map(([clave, insumos]) => {
              const ids = insumos.map((i) => i.id)
              const todos = ids.every((id) => marcados.has(id))
              const total = insumos.reduce((suma, i) => suma + i.falta, 0)
              const unidades = new Set(insumos.map((i) => i.unidad))
              return (
                <MaterialPorComprar
                  key={clave}
                  insumos={insumos}
                  todos={todos}
                  algunos={!todos && ids.some((id) => marcados.has(id))}
                  total={unidades.size === 1 ? `${cantidad(total)} ${insumos[0].unidad}` : null}
                  marcados={marcados}
                  alternar={alternar}
                  proveedor={proveedorDe.get(insumos[0].material_id ?? '') ?? null}
                />
              )
            })
          )}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}

function MaterialPorComprar({
  insumos,
  todos,
  algunos,
  total,
  marcados,
  alternar,
  proveedor,
}: {
  insumos: InsumoPorComprar[]
  todos: boolean
  algunos: boolean
  total: string | null
  marcados: Set<string>
  alternar: (ids: string[], marcar: boolean) => void
  /** A quién se le compra, para juntar en una orden lo del mismo proveedor. */
  proveedor: ProveedorDelMaterial | null
}) {
  const primero = insumos[0]
  const rqs = new Set(insumos.map((i) => i.requerimiento_id)).size
  return (
    <>
      <TR className="bg-superficie-2">
        <TD className="px-1 py-0">
          {/* La casilla es chica; la etiqueta que la envuelve da los 44 px para el dedo. */}
          <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
            <input
              type="checkbox"
              className="size-4"
              aria-label={`Marcar todo lo que falta de ${primero.material}`}
              checked={todos}
              ref={(el) => {
                if (el) el.indeterminate = algunos
              }}
              onChange={(e) => alternar(insumos.map((i) => i.id), e.target.checked)}
            />
          </label>
        </TD>
        <TD className="sm:hidden">
          <span className="font-semibold text-texto">{primero.material}</span>
          {primero.codigo_material && <span className="ml-2 tabular text-xs text-texto-suave">{primero.codigo_material}</span>}
          {!primero.material_id && <span className="block text-xs text-aviso">Sin material del catálogo: lo eliges en la orden</span>}
          <span className="block text-xs text-texto-suave">
            {insumos.length} {insumos.length === 1 ? 'insumo' : 'insumos'}
            {rqs > 1 ? ` de ${rqs} RQ` : ''}
          </span>
          {proveedor && <span className="block text-xs text-texto-suave">Proveedor: {proveedorEnUnaLinea(proveedor)}</span>}
        </TD>
        <TD colSpan={3} className="hidden sm:table-cell">
          <span className="font-semibold text-texto">{primero.material}</span>
          {primero.codigo_material && <span className="ml-2 tabular text-xs text-texto-suave">{primero.codigo_material}</span>}
          {!primero.material_id && <span className="ml-2 text-xs text-aviso">Sin material del catálogo: lo eliges en la orden</span>}
          <span className="ml-2 text-xs text-texto-suave">
            · {insumos.length} {insumos.length === 1 ? 'insumo' : 'insumos'}
            {rqs > 1 ? ` de ${rqs} RQ` : ''}
          </span>
          {proveedor && (
            <span className="mt-1 block text-xs text-texto-suave" data-proveedor="">
              Proveedor: {proveedorEnUnaLinea(proveedor)}
            </span>
          )}
        </TD>
        <TD className="text-right tabular font-semibold whitespace-nowrap text-texto">{total ?? '—'}</TD>
      </TR>
      {insumos.map((i) => (
        <TR key={i.id}>
          <TD className="px-1 py-0">
            <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                className="size-4"
                aria-label={`Marcar ${i.descripcion} del ${i.requerimiento}`}
                checked={marcados.has(i.id)}
                onChange={(e) => alternar([i.id], e.target.checked)}
              />
            </label>
          </TD>
          <TD className="text-sm text-texto">
            {i.descripcion}
            {i.noAlcanzoEn && (
              <span className="block text-xs text-texto-suave" data-no-alcanzo>
                No alcanzó en la {i.noAlcanzoEn}
              </span>
            )}
            <DetalleEnTelefono className="text-xs text-texto-suave" data-rq-en-telefono>
              <span className="flex flex-wrap items-center gap-1">
                <span className="tabular font-medium whitespace-nowrap text-texto">{i.requerimiento}</span>
                <DiasEnEspera dias={i.dias} desde={i.desde} />
                <SinRevision insumo={i} />
              </span>
              <span className="block">
                {i.area}
                {i.fecha_requerida && ` · para el ${fecha(i.fecha_requerida)}`}
              </span>
              <span className="block tabular">Código {i.codigo_interno}</span>
            </DetalleEnTelefono>
          </TD>
          <TD className="hidden text-sm sm:table-cell">
            <span className="flex flex-wrap items-center gap-1">
              <span className="tabular font-medium whitespace-nowrap text-texto">{i.requerimiento}</span>
              <DiasEnEspera dias={i.dias} desde={i.desde} />
              <SinRevision insumo={i} />
            </span>
            <span className="block text-xs text-texto-suave">
              {i.area}
              {i.fecha_requerida && ` · para el ${fecha(i.fecha_requerida)}`}
            </span>
          </TD>
          <TD className="hidden tabular text-sm text-texto sm:table-cell">{i.codigo_interno}</TD>
          <TD className="text-right tabular text-sm whitespace-nowrap text-texto">
            {cantidad(i.falta)} {i.unidad}
          </TD>
        </TR>
      ))}
    </>
  )
}

/** El insumo cuyo RQ va sin la revisión de stock de Almacén (regla 17): la excepción, en ámbar. */
function SinRevision({ insumo }: { insumo: InsumoParaCompra }) {
  if (!insumo.sinRevision && !insumo.sinRevisionDeStock) return null
  return (
    <Insignia tono="aviso" data-sin-revision>
      Sin revisión de stock
    </Insignia>
  )
}
