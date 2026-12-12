'use client'

import { FileSpreadsheet, FileText } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { guardarEnElEquipo, nombreDeLaDescarga } from '@/lib/descarga'

/** Una unidad del trimestre, como la lista para elegir. */
export type UnidadDelTrimestre = {
  id: string
  unidad: string
  cliente: string
  tipo: string
  categoria: string | null
  vin: string | null
  fecha: string
  /** «Montaje» o «Modificación», en la segunda tabla. */
  actividad: string
  /** Lo que PRODUCE pide y la hoja no tiene. */
  falta: string[]
}

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre: 'el Excel', archivo: 'MW-PRODUCE.xlsx' },
  pdf: { tipo: 'application/pdf', nombre: 'el PDF', archivo: 'MW-PRODUCE.pdf' },
} as const
type Formato = keyof typeof TIPOS
type Estado = { tipo: 'nada' } | { tipo: 'preparando'; que: Formato } | { tipo: 'listo'; texto: string } | { tipo: 'error'; texto: string }

/**
 * El reporte trimestral de PRODUCE con un clic (pedido 41 de Administración):
 * todas las unidades del trimestre van marcadas, y se puede quitar alguna. Sale
 * en Excel o PDF con las dos tablas del formato: «I. Fabricación» y «II.
 * Información de los vehículos modificados» (montaje y modificación).
 */
export function SeleccionProduce({
  anio,
  trimestre,
  etiqueta,
  fabricacion,
  modificados,
}: {
  anio: number
  trimestre: number
  etiqueta: string
  fabricacion: UnidadDelTrimestre[]
  modificados: UnidadDelTrimestre[]
}) {
  const todas = [...fabricacion, ...modificados]
  const [elegidas, setElegidas] = useState<Set<string>>(() => new Set(todas.map((u) => u.id)))
  const [estado, setEstado] = useState<Estado>({ tipo: 'nada' })
  const ocupado = useRef(false)
  const preparando = estado.tipo === 'preparando'

  function alternar(id: string, marcar: boolean) {
    setElegidas((antes) => {
      const nuevo = new Set(antes)
      if (marcar) nuevo.add(id)
      else nuevo.delete(id)
      return nuevo
    })
  }

  async function bajar(formato: Formato) {
    if (ocupado.current) return
    if (elegidas.size === 0) {
      setEstado({ tipo: 'error', texto: 'Marca al menos una unidad.' })
      return
    }
    ocupado.current = true
    const t = TIPOS[formato]
    setEstado({ tipo: 'preparando', que: formato })
    try {
      const direccion = new URLSearchParams({ anio: String(anio), trimestre: String(trimestre), formato })
      // Si van todas, no hace falta nombrarlas: la dirección no crece con el trimestre.
      if (elegidas.size < todas.length) direccion.set('unidades', [...elegidas].join(','))
      const respuesta = await fetch(`/tramites/produce/reporte?${direccion}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!respuesta.ok || !(respuesta.headers.get('content-type') ?? '').startsWith(t.tipo)) {
        const motivo = respuesta.headers.get('content-type')?.startsWith('application/json') ? ((await respuesta.json()) as { error?: string }).error : null
        setEstado({
          tipo: 'error',
          texto:
            motivo ??
            (respuesta.redirected
              ? `No se pudo preparar ${t.nombre}: la sesión venció o cambió. Vuelve a cargar la pantalla.`
              : `No se pudo preparar ${t.nombre}. Vuelve a intentar en un momento.`),
        })
        return
      }
      guardarEnElEquipo(new File([await respuesta.blob()], nombreDeLaDescarga(respuesta, t.archivo), { type: t.tipo }))
      setEstado({ tipo: 'listo', texto: `Listo. ${t.nombre.charAt(0).toUpperCase()}${t.nombre.slice(1)} (${etiqueta}, ${elegidas.size} ${elegidas.size === 1 ? 'unidad' : 'unidades'}) quedó en tus descargas.` })
    } catch {
      setEstado({ tipo: 'error', texto: `No se pudo preparar ${t.nombre}: revisa la conexión y vuelve a intentar.` })
    } finally {
      ocupado.current = false
    }
  }

  return (
    <div className="space-y-5">
      <Tarjeta className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-texto" data-elegidas={elegidas.size}>
            {todas.length === 0
              ? 'Ninguna unidad se fabricó ni se montó en este trimestre.'
              : `${elegidas.size} de ${todas.length} ${todas.length === 1 ? 'unidad marcada' : 'unidades marcadas'} para el reporte.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton type="button" cargando={estado.tipo === 'preparando' && estado.que === 'excel'} disabled={preparando || todas.length === 0} onClick={() => bajar('excel')} data-bajar-excel>
              <FileSpreadsheet aria-hidden className="size-4" />
              Descargar en Excel
            </Boton>
            <Boton
              type="button"
              variante="secundario"
              cargando={estado.tipo === 'preparando' && estado.que === 'pdf'}
              disabled={preparando || todas.length === 0}
              onClick={() => bajar('pdf')}
              data-bajar-pdf
            >
              <FileText aria-hidden className="size-4" />
              Descargar en PDF
            </Boton>
          </div>
        </div>
        {/* Siempre montadas: la región que nace con su texto no se anuncia. */}
        <p role="status" className={estado.tipo === 'preparando' || estado.tipo === 'listo' ? 'mt-3 text-xs text-texto-suave' : 'sr-only'}>
          {estado.tipo === 'preparando' ? `Preparando ${TIPOS[estado.que].nombre}…` : estado.tipo === 'listo' ? estado.texto : ''}
        </p>
        <p role="alert" className={estado.tipo === 'error' ? 'mt-3 rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro' : 'sr-only'}>
          {estado.tipo === 'error' ? estado.texto : ''}
        </p>
      </Tarjeta>
      <TablaDelTrimestre
        titulo="I. Fabricación"
        descripcion="Los vehículos que fabricó Metal Work en el trimestre."
        unidades={fabricacion}
        elegidas={elegidas}
        alternar={alternar}
        deshabilitado={preparando}
        vacio="Ningún vehículo fabricado en este trimestre"
        marca="fabricacion"
      />
      <TablaDelTrimestre
        titulo="II. Vehículos modificados"
        descripcion="Los montajes de carrocería y las modificaciones del trimestre."
        unidades={modificados}
        elegidas={elegidas}
        alternar={alternar}
        deshabilitado={preparando}
        vacio="Ningún montaje ni modificación en este trimestre"
        marca="modificados"
        conActividad
      />
    </div>
  )
}

function TablaDelTrimestre({
  titulo,
  descripcion,
  unidades,
  elegidas,
  alternar,
  deshabilitado,
  vacio,
  marca,
  conActividad = false,
}: {
  titulo: string
  descripcion: string
  unidades: UnidadDelTrimestre[]
  elegidas: Set<string>
  alternar: (id: string, marcar: boolean) => void
  deshabilitado: boolean
  vacio: string
  marca: string
  conActividad?: boolean
}) {
  const marcadas = unidades.filter((u) => elegidas.has(u.id)).length
  return (
    <Tarjeta className="overflow-hidden" data-tabla-produce={marca}>
      <TarjetaCabecera
        titulo={titulo}
        descripcion={unidades.length === 0 ? descripcion : `${descripcion} ${marcadas} de ${unidades.length} marcadas.`}
        acciones={
          unidades.length > 1 ? (
            <Boton
              type="button"
              variante="fantasma"
              tamano="sm"
              disabled={deshabilitado}
              onClick={() => unidades.forEach((u) => alternar(u.id, marcadas < unidades.length))}
            >
              {marcadas < unidades.length ? 'Marcar todas' : 'Quitar todas'}
            </Boton>
          ) : undefined
        }
      />
      <Tabla>
        <TablaCabecera>
          <tr>
            <TH className="w-12">
              <span className="sr-only">Va en el reporte</span>
            </TH>
            <TH>Unidad</TH>
            <TH className="hidden md:table-cell">Cliente</TH>
            <TH className="hidden sm:table-cell">{conActividad ? 'Tipo y categoría de origen' : 'Tipo y categoría'}</TH>
            <TH className="hidden lg:table-cell">VIN</TH>
          </tr>
        </TablaCabecera>
        <tbody>
          {unidades.length === 0 ? (
            <SinDatos titulo={vacio} descripcion="Elige otro trimestre arriba, o registra la hoja de la unidad en Documentación de unidades: sale aquí la que tiene su fecha dentro del trimestre." />
          ) : (
            unidades.map((u, i) => (
              <TR key={u.id} data-unidad-produce={u.id}>
                <TD className="align-top">
                  {/* 44 px para el dedo: la casilla sola medía 20. */}
                  <label htmlFor={`produce-${u.id}`} className="-m-3 flex size-11 cursor-pointer items-center justify-center sm:m-0 sm:size-auto">
                    <input
                      type="checkbox"
                      id={`produce-${u.id}`}
                      checked={elegidas.has(u.id)}
                      disabled={deshabilitado}
                      onChange={(e) => alternar(u.id, e.target.checked)}
                      className="size-5 accent-[var(--acento)] sm:mt-0.5"
                      aria-label={`Incluir ${u.unidad} en el reporte`}
                    />
                  </label>
                </TD>
                <TD className="align-top">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="tabular text-xs text-texto-suave">{i + 1}.</span>
                    <Link href={`/tramites/documentacion/${u.id}`} className="tabular inline-flex min-h-11 items-center font-semibold text-acento hover:underline sm:min-h-0">
                      {u.unidad}
                    </Link>
                    {conActividad && <Insignia tono="info">{u.actividad}</Insignia>}
                  </div>
                  <p className="tabular mt-0.5 text-xs text-texto-suave">{u.fecha}</p>
                  <p className="mt-0.5 text-xs text-texto md:hidden">{u.cliente}</p>
                  <p className="mt-0.5 text-xs text-texto-suave sm:hidden">
                    {conActividad ? 'Origen: ' : ''}
                    {[u.tipo, u.categoria].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p className="tabular mt-0.5 font-mono text-xs text-texto-suave lg:hidden">{u.vin ? `VIN ${u.vin}` : 'Sin VIN'}</p>
                  {u.falta.length > 0 && (
                    <p className="mt-1 text-xs text-aviso" data-falta-produce>
                      Falta en la hoja: {u.falta.join(', ')}
                    </p>
                  )}
                </TD>
                <TD className="hidden align-top text-sm md:table-cell">{u.cliente}</TD>
                <TD className="hidden align-top text-sm sm:table-cell">{[u.tipo, u.categoria].filter(Boolean).join(' · ') || '—'}</TD>
                <TD className="tabular hidden align-top font-mono text-sm lg:table-cell">{u.vin ?? '—'}</TD>
              </TR>
            ))
          )}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}
