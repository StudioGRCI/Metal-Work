'use client'

import { Pencil } from 'lucide-react'
import { useMemo, useState } from 'react'

import { EntradaCodigoInterno, type CodigoParaElegir } from '@/components/codigo-interno/elegir-codigo'
import { CamposDeCorreccion, useCorreccion } from '@/components/correcciones/justificante'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import type { MaterialParaRequerimiento, RequerimientoListado } from '@/lib/datos/requerimientos'
import { CODIGO_TODOS_LOS_ACTIVOS, normalizarCodigo } from '@/lib/dominio/codigos-internos'
import { detalleDelMaterial } from '@/lib/dominio/grupos-de-insumo'
import { CODIGO_DEL_GASTO_OPERATIVO, CODIGOS_FIJOS_DEL_RQ, MOTIVO_PLANTA_NO_ES_UNIDAD, tipoDeRequerimiento } from '@/lib/dominio/requerimientos'
import { useEnvio } from '@/lib/envio'
import { hoyLima } from '@/lib/format'

import { corregirRequerimiento } from './acciones'

type Linea = { item: number; cantidad: string; material_id: string }

/**
 * Corregir un requerimiento registrado, con su motivo y su justificante. El
 * material de un insumo cambia solo mientras Almacén no revisa el stock; la
 * cantidad, mientras el insumo no va en una OC ni salió del almacén. La base lo
 * vuelve a comprobar y deja la corrección en el historial.
 */
export function CorregirRequerimiento({
  rq,
  materiales,
  codigos,
  valida = false,
}: {
  rq: RequerimientoListado
  materiales: MaterialParaRequerimiento[]
  codigos: CodigoParaElegir[] | null
  /** Quien corrige valida los pedidos (Requerimientos): lo validado sigue cambiando para él. */
  valida?: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  // Lo que respondió la base al corregir, con a quién le llegó el aviso: la ventana se cierra y queda dicho aquí.
  const [aviso, setAviso] = useState<string | null>(null)
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        onClick={() => {
          setAviso(null)
          setAbierta(true)
        }}
        aria-label={`Corregir el requerimiento ${rq.numero}`}
      >
        <Pencil aria-hidden className="size-4" />
        Corregir
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Corregir el requerimiento ${rq.numero}`}
        descripcion="Cambia solo lo que estaba mal. Queda en su historial con el motivo, quién, cuándo y el justificante."
        ancho="lg"
      >
        {abierta && (
          <Formulario
            rq={rq}
            valida={valida}
            materiales={materiales}
            codigos={codigos}
            alTerminar={(mensaje) => {
              setAbierta(false)
              setAviso(mensaje)
            }}
          />
        )}
      </Ventana>
      {/* Al final, para no meterse entre Corregir y Anular, y angosto, para no correr la cabecera de la tarjeta.
          Siempre puesto: el aviso que nace ya con su texto no se anuncia, y quien no ve oía solo «Corregir». */}
      <p role="status" className={aviso ? 'order-last basis-full text-sm text-exito sm:max-w-80 sm:text-right' : 'sr-only'}>
        {aviso}
      </p>
    </>
  )
}

function Formulario({
  rq,
  valida,
  materiales,
  codigos,
  alTerminar,
}: {
  rq: RequerimientoListado
  valida: boolean
  materiales: MaterialParaRequerimiento[]
  codigos: CodigoParaElegir[] | null
  alTerminar: (mensaje: string | null) => void
}) {
  const [codigo, setCodigo] = useState(rq.codigo_interno)
  const [justificacion, setJustificacion] = useState(rq.justificacion)
  const [fechaRequerida, setFechaRequerida] = useState(rq.fecha_requerida ?? '')
  const [lineas, setLineas] = useState<Linea[]>(() =>
    rq.lineas.map((l) => ({ item: l.item, cantidad: String(l.cantidad), material_id: l.material_id ?? '' })),
  )
  const { corregir, otra } = useCorreccion(rq.id, corregirRequerimiento)
  // Corrige lo que el RQ muestra: se cierra con el RQ ya al día (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(
    corregir,
    (r) => {
      otra()
      alTerminar(r.mensaje ?? null)
    },
    { corrige: true },
  )
  const opciones = useMemo(
    () =>
      materiales.map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: detalleDelMaterial(m) })),
    [materiales],
  )
  // El material cambia mientras Almacén no revisó (también en el pedido que Requerimientos
  // todavía valida); nada cambia en un insumo que ya va en una OC viva.
  // Lo que Requerimientos ya validó no cambia de material sin él (migración 20261201100000).
  const validadoPorOtro = Boolean(rq.validado_en) && !valida
  const cambiaMaterial = (rq.estado === 'PEDIDO' || rq.estado === 'POR_ATENDER') && !validadoPorOtro
  const enCompra = (item: number) => {
    const l = rq.lineas.find((x) => x.item === item)
    return Boolean(l?.orden_compra && !l.compra_rechazada)
  }

  // El RQA cargado a todos los activos se corrige a un código, o vuelve a todos.
  const tipo = tipoDeRequerimiento(rq)
  const fijos =
    tipo === 'ADMINISTRACION'
      ? [...CODIGOS_FIJOS_DEL_RQ.ADMINISTRACION, { codigo: CODIGO_TODOS_LOS_ACTIVOS, detalle: 'Partes iguales entre los códigos que trabajaron ese mes' }]
      : rq.para_el_area ? CODIGOS_FIJOS_DEL_RQ[tipo] : []
  // El de una unidad no pasa a PLANTA: lo del área se pide con su opción. El
  // del área sí puede ir a una unidad, y entonces deja de ser gasto operativo.
  const vetados = tipo === 'OPERACION' && !rq.para_el_area && normalizarCodigo(rq.codigo_interno) !== CODIGO_DEL_GASTO_OPERATIVO
    ? [{ codigos: [CODIGO_DEL_GASTO_OPERATIVO], motivo: MOTIVO_PLANTA_NO_ES_UNIDAD }]
    : undefined
  const dejaDeSerDelArea = rq.para_el_area && Boolean(normalizarCodigo(codigo)) && normalizarCodigo(codigo) !== CODIGO_DEL_GASTO_OPERATIVO

  // Solo viaja lo que cambió: la base anota antes y después.
  const cambios: Record<string, unknown> = {}
  if (normalizarCodigo(codigo) !== normalizarCodigo(rq.codigo_interno)) cambios.codigo_interno = normalizarCodigo(codigo)
  if (justificacion.trim() !== rq.justificacion) cambios.justificacion = justificacion.trim()
  if (fechaRequerida !== (rq.fecha_requerida ?? '')) cambios.fecha_requerida = fechaRequerida
  const lineasCambiadas = lineas.flatMap((l) => {
    const original = rq.lineas.find((x) => x.item === l.item)
    if (!original) return []
    const c: { item: number; cantidad?: number; material_id?: string } = { item: l.item }
    if (Number(l.cantidad) !== original.cantidad && Number(l.cantidad) > 0) c.cantidad = Number(l.cantidad)
    if (l.material_id && l.material_id !== (original.material_id ?? '')) c.material_id = l.material_id
    return c.cantidad !== undefined || c.material_id !== undefined ? [c] : []
  })
  if (lineasCambiadas.length) cambios.lineas = lineasCambiadas
  const sinCambios = Object.keys(cambios).length === 0

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={rq.id} />
      <input type="hidden" name="cambios" value={JSON.stringify(cambios)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Código interno" htmlFor={`rq-corr-codigo-${rq.id}`} requerido ayuda="El de la unidad, o el N.º de la OT de mantenimiento o garantía. Busca por el código, la OT, la placa o la marca.">
          {validadoPorOtro ? (
            // Requerimientos lo validó para esta unidad: no pasa a otra sin él (la base tampoco lo deja).
            <p id={`rq-corr-codigo-${rq.id}`} className="text-sm text-texto" data-codigo-validado>
              <span className="font-mono">{rq.codigo_interno}</span>
              <span className="block text-xs text-texto-suave">Requerimientos ya lo validó para este código: no cambia.</span>
            </p>
          ) : (
            <EntradaCodigoInterno
              id={`rq-corr-codigo-${rq.id}`}
              requerido
              valor={codigo}
              onChange={setCodigo}
              aceptadoInicial={rq.codigo_interno}
              codigos={codigos}
              fijos={fijos}
              vetados={vetados}
            />
          )}
          {dejaDeSerDelArea && (
            <p className="text-xs text-aviso" data-deja-de-ser-del-area>
              Con otro código deja de ser gasto operativo del área: lo que salga para él se carga a esa unidad.
            </p>
          )}
        </Campo>
        <Campo etiqueta="Se necesita el" htmlFor={`rq-corr-fecha-${rq.id}`}>
          <Entrada
            id={`rq-corr-fecha-${rq.id}`}
            type="date"
            value={fechaRequerida}
            min={fechaRequerida && fechaRequerida < hoyLima() ? undefined : hoyLima()}
            onChange={(e) => setFechaRequerida(e.target.value)}
          />
        </Campo>
      </div>
      <Campo etiqueta="Justificación" htmlFor={`rq-corr-just-${rq.id}`} requerido>
        <AreaTexto
          id={`rq-corr-just-${rq.id}`}
          value={justificacion}
          onChange={(e) => setJustificacion(e.target.value)}
          required
          minLength={10}
          maxLength={1000}
        />
      </Campo>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-texto">Insumos</legend>
        {rq.lineas.map((original) => {
          const l = lineas.find((x) => x.item === original.item)
          if (!l) return null
          const fijo = enCompra(original.item)
          const cambiar = (parcial: Partial<Linea>) =>
            setLineas((todas) => todas.map((x) => (x.item === original.item ? { ...x, ...parcial } : x)))
          return (
            <div key={original.item} className="grid gap-2 rounded-[var(--radius-base)] border border-borde p-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              {cambiaMaterial && !fijo ? (
                <Campo etiqueta={`Insumo ${original.item}`} htmlFor={`rq-corr-mat-${rq.id}-${original.item}`}>
                  <SeleccionBuscable
                    id={`rq-corr-mat-${rq.id}-${original.item}`}
                    valor={l.material_id}
                    onChange={(v) => cambiar({ material_id: v })}
                    marcador={original.material_nuevo && !original.material_id ? `Material nuevo: ${original.descripcion}` : 'Elige del catálogo de Almacén…'}
                    marcadorBusqueda="Nombre o código del material…"
                    permiteVaciar={false}
                    opciones={opciones.filter((o) => o.valor === l.material_id || !lineas.some((y) => y.material_id === o.valor))}
                  />
                </Campo>
              ) : (
                <div className="text-sm">
                  <p className="text-xs font-medium text-texto-suave">Insumo {original.item}</p>
                  <p className="text-texto">{original.descripcion}</p>
                  <p className="text-xs text-texto-suave">
                    {fijo
                      ? `Va en la ${original.orden_compra}: se corrige la orden de compra.`
                      : validadoPorOtro
                        ? 'Requerimientos ya validó el pedido: el material no cambia y la cantidad solo puede bajar.'
                        : 'Almacén ya revisó el stock: el material no cambia.'}
                  </p>
                </div>
              )}
              <Campo etiqueta={`Cantidad (${original.unidad})`} htmlFor={`rq-corr-cant-${rq.id}-${original.item}`}>
                <Entrada
                  id={`rq-corr-cant-${rq.id}-${original.item}`}
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  max={validadoPorOtro ? original.cantidad : undefined}
                  step="0.001"
                  value={l.cantidad}
                  onChange={(e) => cambiar({ cantidad: e.target.value })}
                  disabled={fijo}
                  required
                />
              </Campo>
            </div>
          )
        })}
      </fieldset>

      <CamposDeCorreccion id={rq.id} disabled={enviando} />
      <PieDeVentana
        error={error}
        enviando={enviando}
        alCancelar={() => alTerminar(null)}
        texto="Corregir"
        disabled={sinCambios}
        nota={sinCambios && 'Todavía no cambiaste nada.'}
      />
    </form>
  )
}
