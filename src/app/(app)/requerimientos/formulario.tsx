'use client'

import { PackagePlus, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import { EntradaCodigoInterno, type CodigoParaElegir } from '@/components/codigo-interno/elegir-codigo'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import type { AreaParaRequerimiento, MaterialParaRequerimiento, OpcionCatalogo } from '@/lib/datos/requerimientos'
import { CODIGO_TODOS_LOS_ACTIVOS } from '@/lib/dominio/codigos-internos'
import { delGrupo, detalleDelMaterial, gruposDeInsumo } from '@/lib/dominio/grupos-de-insumo'
import { TIPOS_DE_INSUMO_DE_OFICINA } from '@/lib/dominio/insumos-de-oficina'
import {
  CODIGO_DEL_GASTO_OPERATIVO,
  CODIGOS_FIJOS_DEL_RQ,
  DESTINO_DEL_RQ,
  TIPO_REQUERIMIENTO,
  MOTIVO_PLANTA_NO_ES_UNIDAD,
  type DestinoDelRq,
  type TipoRequerimiento,
} from '@/lib/dominio/requerimientos'
import { useEnvio, useIdDelEnvio } from '@/lib/envio'
import { hoyLima } from '@/lib/format'

import { emitirRequerimiento } from './acciones'

type Catalogos = {
  areas: AreaParaRequerimiento[]
  unidades: OpcionCatalogo[]
  categorias: OpcionCatalogo[]
  /** Las categorías de la oficina (ADM_…), para el insumo nuevo del RQ de Administración. */
  categoriasDeOficina?: OpcionCatalogo[]
  /** El catálogo de Almacén: cada insumo se pide con uno de estos nombres. */
  materiales: MaterialParaRequerimiento[]
  /** Los códigos internos que se ofrecen, con su unidad; `null` si no se pudieron leer. */
  codigos: CodigoParaElegir[] | null
  /** Los requerimientos que esta persona registra: el de operación, el de Administración o los dos. */
  tipos: TipoRequerimiento[]
  /**
   * Quien no valida (la supervisión, Mantenimiento, el colaborador de Diseño):
   * su RQ de operación le llega primero a Requerimientos como pedido
   * (migración 20261201100000). Lo decide la base; aquí solo se dice.
   */
  pasaPorRequerimientos?: boolean
  /**
   * El colaborador de Diseño pide para esta OT (su número) solo los insumos y
   * su cantidad: el área (`areaFija`, Diseño), el código y la justificación
   * («Material para la OT …») van solos, y Requerimientos los completa al
   * validarlo (migración 20261209100000).
   */
  paraLaOt?: string
}

/** El botón «Nuevo requerimiento» y su ventana. */
export function NuevoRequerimiento({
  paraElCodigo,
  ...catalogos
}: Catalogos & {
  areaFija?: AreaParaRequerimiento
  /** El RQ va para el código de una OT y no se elige: «Añadir requerimiento» del colaborador de Diseño. */
  paraElCodigo?: string
}) {
  const soloAdministracion = catalogos.tipos.length === 1 && catalogos.tipos[0] === 'ADMINISTRACION'
  const ventana = useVentanaDelRequerimiento()
  return (
    <>
      <Boton type="button" onClick={() => ventana.abrir(paraElCodigo ?? null)}>
        <Plus aria-hidden className="size-4" />
        {paraElCodigo ? 'Añadir requerimiento' : soloAdministracion ? 'Nuevo requerimiento de Administración' : 'Nuevo requerimiento'}
      </Boton>
      {ventana.aviso && (
        <p role="status" className="basis-full text-sm text-exito">
          {ventana.aviso}
        </p>
      )}
      <VentanaDelRequerimiento {...catalogos} ventana={ventana} />
    </>
  )
}

/**
 * Lo que la ventana del requerimiento recuerda entre una apertura y otra: si
 * está abierta, para qué código (`null`: lo elige quien pide), el aviso del
 * último registrado y el id del envío.
 *
 * El id vive aquí, fuera del formulario que se rehace al abrir: tras «No llegó
 * la respuesta», cancelar y volver a abrir lleva el mismo, y la base no emite
 * otro RQ numerado con lo mismo (decimoquinta pasada). Se renueva con el ok,
 * cuando la base dice que ya quedó o cuando, al volver a abrir, la base dice
 * que aquel RQ entró. «RQ por unidad» abre la misma ventana desde cada unidad.
 */
export function useVentanaDelRequerimiento() {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [codigo, setCodigo] = useState<string | null>(null)
  const envio = useIdDelEnvio('requerimiento')
  const [aviso, setAviso] = useState<string | null>(null)
  return {
    abierta,
    vez,
    codigo,
    envio,
    aviso,
    abrir(paraCodigo: string | null) {
      setAviso(null)
      envio.abrir()
      setCodigo(paraCodigo)
      setVez((v) => v + 1)
      setAbierta(true)
    },
    cerrar() {
      setAbierta(false)
    },
    terminar(mensaje: string) {
      setAbierta(false)
      envio.otro()
      setAviso(mensaje)
    },
  }
}

/** La ventana del requerimiento nuevo, que abre `useVentanaDelRequerimiento`. */
export function VentanaDelRequerimiento({
  ventana,
  areaFija,
  ...catalogos
}: Catalogos & { ventana: ReturnType<typeof useVentanaDelRequerimiento>; areaFija?: AreaParaRequerimiento }) {
  const soloAdministracion = catalogos.tipos.length === 1 && catalogos.tipos[0] === 'ADMINISTRACION'
  const titulo = catalogos.paraLaOt
    ? `Añadir requerimiento a la OT ${catalogos.paraLaOt}`
    : soloAdministracion
    ? 'Nuevo requerimiento de Administración'
    : ventana.codigo === CODIGO_DEL_GASTO_OPERATIVO
      ? `Nuevo requerimiento para ${areaFija?.nombre ?? 'el área'} (gasto operativo)`
      : ventana.codigo ? `Nuevo requerimiento para ${ventana.codigo}` : 'Nuevo requerimiento'
  return (
    <Ventana
      abierta={ventana.abierta}
      alCerrar={ventana.cerrar}
      titulo={titulo}
      descripcion={
        catalogos.paraLaOt
          ? 'Solo los insumos y su cantidad. Le llega a Requerimientos, que pone el área y para qué es, y lo pasa a Almacén.'
          : `Lo que ${areaFija ? `${areaFija.nombre} necesita` : 'un área necesita'}. El número lo pone el sistema y le llega primero a ${
              catalogos.pasaPorRequerimientos && !soloAdministracion ? 'Requerimientos, que lo valida y lo pasa a Almacén' : 'Almacén'
            }: lo que tiene lo separa y lo que falta lo compra ${soloAdministracion ? 'la administradora' : 'Logística'}.`
      }
      ancho="xl"
    >
      <EnvioAnterior texto={ventana.envio.anterior} />
      {ventana.envio.id && (
        <FormularioRequerimiento
          key={ventana.vez}
          {...catalogos}
          areaFija={areaFija}
          codigoFijo={ventana.codigo}
          envio={ventana.envio}
          alCancelar={ventana.cerrar}
          alTerminar={ventana.terminar}
        />
      )}
    </Ventana>
  )
}

/** Un insumo mientras se llena: del catálogo, o un material nuevo con su nombre. */
type Insumo = {
  clave: string
  /** El grupo con que se busca en el catálogo (Sistema eléctrico, Niplería…); vacío, todos. No viaja a la base. */
  grupo: string
  /** El insumo que se soltó al cambiar de grupo, para decirlo; vacío si no se soltó ninguno. No viaja a la base. */
  soltado: string
  material_id: string
  nuevo: boolean
  descripcion: string
  cantidad: string
  unidad_medida_id: string
  categoria_id: string
  /** El tipo del insumo nuevo de oficina (MAT, UTL…): forma su código ADM-<TIPO>-<CAT>-<NNN>. */
  tipo_oficina: string
}

const OPCION =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'mt-0.5 size-4 shrink-0 accent-[var(--acento)]'

/** Con «Para una unidad» no se escribe PLANTA: lo del área se pide con su opción, y la base lo marca. */
const VETADO_PARA_UNA_UNIDAD = [
  { codigos: [CODIGO_DEL_GASTO_OPERATIVO], motivo: MOTIVO_PLANTA_NO_ES_UNIDAD },
] as const

function insumoVacio(): Insumo {
  return { clave: crypto.randomUUID(), grupo: '', soltado: '', material_id: '', nuevo: false, descripcion: '', cantidad: '', unidad_medida_id: '', categoria_id: '', tipo_oficina: '' }
}

function FormularioRequerimiento({
  areas,
  unidades,
  categorias,
  categoriasDeOficina = [],
  materiales,
  codigos,
  tipos,
  pasaPorRequerimientos = false,
  paraLaOt,
  areaFija,
  codigoFijo,
  envio,
  alCancelar,
  alTerminar,
}: Catalogos & {
  /** El supervisor pide solo para su área: no se elige. */
  areaFija?: AreaParaRequerimiento
  /** La unidad desde la que se abrió («RQ por unidad»): no se elige. */
  codigoFijo?: string | null
  envio: ReturnType<typeof useIdDelEnvio>
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  // Cada área pide en un solo requerimiento: al cambiar el tipo cambia la lista.
  const [tipo, setTipo] = useState<TipoRequerimiento>(tipos[0] ?? 'OPERACION')
  const [areaId, setAreaId] = useState(areaFija?.id ?? '')
  // El de Administración puede ir a un código o a todos los que trabajan.
  const [aTodos, setATodos] = useState(false)
  // El de operación es para una unidad o para el área misma (gasto operativo, con PLANTA).
  const [destino, setDestino] = useState<DestinoDelRq>('UNIDAD')
  // Desde «RQ por unidad», la tarjeta PLANTA es la del gasto operativo del área.
  const areaElegida = areaFija?.nombre ?? areas.find((a) => a.id === areaId)?.nombre ?? null
  const paraElArea = tipo === 'OPERACION' && (codigoFijo ? codigoFijo.trim().toUpperCase() === CODIGO_DEL_GASTO_OPERATIVO : destino === 'AREA')
  // Lo escrito en el código vuelve si pasa a «Todos» y regresa a «Un código».
  const [codigoEscrito, setCodigoEscrito] = useState('')
  const delTipo = areas.filter((a) => a.requerimiento === tipo)
  // Un reintento manda el mismo y la base no duplica el RQ.
  const id = envio.id ?? ''
  // Cada fila tiene su llave para que quitar una del medio no mezcle lo escrito.
  const [insumos, setInsumos] = useState<Insumo[]>(() => [insumoVacio()])
  const { alEnviar, enviando, error } = useEnvio(
    (previo, datos) => {
      envio.salio()
      return emitirRequerimiento(previo, datos)
    },
    (r) => alTerminar(r.mensaje ?? 'Requerimiento registrado.'),
    { alYaEntrar: envio.otro },
  )
  const und = unidades.find((u) => u.codigo === 'UND')?.id ?? ''

  const porId = useMemo(() => new Map(materiales.map((m) => [m.id, m])), [materiales])
  // El de Administración se pide de la base de insumos de oficina, sin lo que
  // pide Ingeniería (pedido 24 de Administración, entrega 3).
  const deOficina = tipo === 'ADMINISTRACION'
  // Las dos bases no se mezclan (pedido 24): el de oficina pide de la suya, y el
  // de planta no ve lo que nació en la oficina (útiles, papelería, equipos).
  const delCatalogo = useMemo(
    () => materiales.filter((m) => (deOficina ? m.de_oficina : !m.solo_oficina)),
    [materiales, deOficina],
  )
  const opciones = useMemo(
    () => delCatalogo.map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: detalleDelMaterial(m) })),
    [delCatalogo],
  )
  // Los accesorios se buscan por grupo: al elegirlo salen todos sus insumos del catálogo.
  const grupos = useMemo(() => (deOficina ? [] : gruposDeInsumo(delCatalogo)), [delCatalogo, deOficina])

  function cambiar(clave: string, cambios: Partial<Insumo>) {
    setInsumos((lista) => lista.map((x) => (x.clave === clave ? { ...x, ...cambios } : x)))
  }

  const completos = insumos.every((x) =>
    Number(x.cantidad) > 0 && (x.nuevo ? x.descripcion.trim().length >= 3 && x.unidad_medida_id && x.categoria_id && (!deOficina || x.tipo_oficina) : x.material_id),
  )

  const unidadFija = codigoFijo ? codigos?.find((c) => c.codigo === codigoFijo)?.unidad : null
  // Con el área y el código puestos, lo primero que se escribe es la justificación.
  const todoFijo = Boolean(areaFija && codigoFijo && tipos.length === 1)
  const fechaRequerida = (
    <Campo etiqueta="Se necesita para el" htmlFor="rq-fecha" ayuda="Opcional: el día en que el área lo necesita.">
      <Entrada id="rq-fecha" name="fecha_requerida" type="date" min={hoyLima()} />
    </Campo>
  )
  const justificacion = (
    <Campo etiqueta="Justificación" htmlFor="rq-justificacion" requerido>
      <AreaTexto
        id="rq-justificacion"
        name="justificacion"
        required
        minLength={10}
        maxLength={1000}
        rows={2}
        placeholder={
          deOficina
            ? 'Para qué se necesita: por ejemplo, útiles del mes para la oficina de RR. HH.; se acabó el papel.'
            : paraElArea
            ? 'Para qué la necesita el área: por ejemplo, la amoladora de la mesa 2 se quemó.'
            : 'Para qué se necesita: por ejemplo, armado del chasis de la plataforma; el stock de planchas se acabó.'
        }
      />
    </Campo>
  )

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="operacion_id" value={id} />
      <input
        type="hidden"
        name="lineas"
        value={JSON.stringify(
          insumos.map((x) =>
            x.nuevo
              ? {
                  nuevo: true,
                  descripcion: x.descripcion,
                  cantidad: x.cantidad,
                  unidad_medida_id: x.unidad_medida_id,
                  categoria_id: x.categoria_id,
                  ...(deOficina ? { tipo: x.tipo_oficina } : {}),
                }
              : { material_id: x.material_id, cantidad: x.cantidad, unidad_medida_id: x.unidad_medida_id || null },
          ),
        )}
      />
      {tipos.length === 1 && <input type="hidden" name="tipo" value={tipo} />}
      {paraElArea && <input type="hidden" name="para" value="AREA" />}
      {paraLaOt && areaFija && codigoFijo ? (
        // Solo los insumos: el área, el código y para qué es los completa Requerimientos al validarlo.
        <>
          <input type="hidden" name="area_id" value={areaFija.id} />
          <input type="hidden" name="codigo_interno" value={codigoFijo} />
          <input type="hidden" name="justificacion" value={`Material para la OT ${paraLaOt}`} />
          <p id="rq-para" className="flex flex-wrap items-baseline gap-x-2 text-sm text-texto" data-solo-insumos>
            <span className="text-xs font-medium text-texto-suave">Para</span>
            <span className="font-medium">OT {paraLaOt}</span>
            <span aria-hidden className="text-texto-tenue">·</span>
            <span className="font-mono font-medium">{codigoFijo}</span>
            {unidadFija && <span className="text-texto-suave">{unidadFija}</span>}
          </p>
        </>
      ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-2">
          {tipos.length > 1 && (
            <Campo etiqueta="Requerimiento" htmlFor="rq-tipo" requerido ayuda={TIPO_REQUERIMIENTO[tipo]?.descripcion}>
              <Seleccion
                id="rq-tipo"
                name="tipo"
                required
                value={tipo}
                onChange={(e) => {
                  const nuevo = e.target.value as TipoRequerimiento
                  setTipo(nuevo)
                  setAreaId('')
                  // El insumo elegido que no es del catálogo del otro tipo se suelta.
                  if (nuevo === 'ADMINISTRACION') {
                    setInsumos((lista) => lista.map((x) => (x.material_id && !porId.get(x.material_id)?.de_oficina ? { ...x, material_id: '', grupo: '' } : x)))
                  }
                  // Las categorías del taller y las de la oficina no se cruzan: la del nuevo se vuelve a elegir.
                  setInsumos((lista) => lista.map((x) => (x.nuevo ? { ...x, categoria_id: '', tipo_oficina: '' } : x)))
                }}
              >
                {tipos.map((t) => (
                  <option key={t} value={t}>
                    {TIPO_REQUERIMIENTO[t]?.etiqueta ?? t}
                  </option>
                ))}
              </Seleccion>
            </Campo>
          )}
          {areaFija && codigoFijo ? (
            // Pedido desde la tarjeta de la unidad: área y código en una línea, y
            // el cursor empieza en la justificación, que es lo primero que se escribe.
            <div className="sm:col-span-2">
              <input type="hidden" name="area_id" value={areaFija.id} />
              <input type="hidden" name="codigo_interno" value={codigoFijo} />
              <p id="rq-para" className="flex flex-wrap items-baseline gap-x-2 text-sm text-texto">
                <span className="text-xs font-medium text-texto-suave">Para</span>
                <span className="font-medium">{areaFija.nombre}</span>
                <span aria-hidden className="text-texto-tenue">·</span>
                <span className="font-mono font-medium">{codigoFijo}</span>
                {unidadFija && <span className="text-texto-suave">{unidadFija}</span>}
              </p>
            </div>
          ) : areaFija ? (
            <div className="space-y-1.5">
              <input type="hidden" name="area_id" value={areaFija.id} />
              <p className="text-xs font-medium text-texto-suave">Área que lo necesita</p>
              <p id="rq-area" className="flex min-h-10 items-center text-sm font-medium text-texto">
                {areaFija.nombre}
              </p>
              <p className="text-xs text-texto-tenue">Pides para tu área.</p>
            </div>
          ) : (
            <Campo etiqueta="Área que lo necesita" htmlFor="rq-area" requerido>
              <Seleccion id="rq-area" name="area_id" required value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                <option value="" disabled>
                  Elige el área
                </option>
                {delTipo.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </Seleccion>
            </Campo>
          )}
          {tipo === 'ADMINISTRACION' && (
            <Campo
              etiqueta="Se carga a"
              htmlFor="rq-cargo"
              requerido
              ayuda={aTodos ? 'Partes iguales entre los códigos que trabajaron ese mes.' : 'Un solo código: el de la unidad, o OFICINA.'}
              ayudaEnIcono={false}
            >
              <Seleccion id="rq-cargo" value={aTodos ? 'TODOS' : 'UNO'} onChange={(e) => setATodos(e.target.value === 'TODOS')}>
                <option value="UNO">Un código interno</option>
                <option value="TODOS">Todos los códigos activos</option>
              </Seleccion>
            </Campo>
          )}
          {tipo === 'OPERACION' && !codigoFijo && (
            // Las dos a la vista: en una lista cerrada, la del área no se descubría.
            <fieldset className="space-y-2 sm:col-span-2" data-destino={destino}>
              <legend className="mb-2 text-xs font-medium text-texto-suave">
                Es para<span className="ml-0.5 text-peligro">*</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(DESTINO_DEL_RQ) as DestinoDelRq[]).map((d) => (
                  <label key={d} className={OPCION}>
                    <input
                      type="radio"
                      name="rq-destino"
                      value={d}
                      checked={destino === d}
                      onChange={() => setDestino(d)}
                      className={RADIO}
                    />
                    <span>
                      <span className="font-medium">{d === 'AREA' && areaElegida ? `Para ${areaElegida} (gasto operativo)` : DESTINO_DEL_RQ[d].etiqueta}</span>
                      <span className="block text-xs text-texto-suave">{DESTINO_DEL_RQ[d].ayuda}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {areaFija && codigoFijo ? null : paraElArea ? (
            <input type="hidden" name="codigo_interno" value={CODIGO_DEL_GASTO_OPERATIVO} />
          ) : codigoFijo ? (
            <div className="space-y-1.5">
              <input type="hidden" name="codigo_interno" value={codigoFijo} />
              <p className="text-xs font-medium text-texto-suave">Código interno</p>
              <p id="rq-codigo" className="flex min-h-10 flex-wrap items-center gap-x-2 text-sm text-texto">
                <span className="font-mono font-medium">{codigoFijo}</span>
                {unidadFija && <span className="text-texto-suave">{unidadFija}</span>}
              </p>
            </div>
          ) : tipo === 'ADMINISTRACION' && aTodos ? (
            <input type="hidden" name="codigo_interno" value={CODIGO_TODOS_LOS_ACTIVOS} />
          ) : (
            <Campo
              etiqueta="Código interno"
              htmlFor="rq-codigo"
              requerido
              ayuda={
                tipo === 'ADMINISTRACION'
                  ? 'Elige el de la unidad, si es para una; si es para la oficina, OFICINA. Para mantenimiento o garantía, el N.º de su OT. Busca por el código, la placa o la marca.'
                  : 'Elige el de la unidad; para mantenimiento o garantía, el N.º de su OT («OT 2921-2026»). Lo que es para el área, marcando «Para el área (gasto operativo)». Busca por el código, la OT, la placa o la marca.'
              }
            >
              <EntradaCodigoInterno
                id="rq-codigo"
                name="codigo_interno"
                requerido
                valor={codigoEscrito}
                onChange={setCodigoEscrito}
                codigos={codigos}
                fijos={tipo === 'OPERACION' ? [] : CODIGOS_FIJOS_DEL_RQ[tipo]}
                vetados={tipo === 'OPERACION' ? VETADO_PARA_UNA_UNIDAD : undefined}
              />
            </Campo>
          )}
          {!todoFijo && fechaRequerida}
        </div>
        {justificacion}
        {todoFijo && <div className="grid gap-4 sm:grid-cols-2">{fechaRequerida}</div>}
        </>
      )}

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-texto">Insumos</legend>
        <p className="text-xs text-texto-suave">
          {deOficina ? (
            'Elige cada insumo de la base de insumos de oficina. Si no está, regístralo como insumo nuevo: queda en esa base para la próxima vez.'
          ) : (
            <>
              Elige cada insumo del catálogo de Almacén; un accesorio, por su grupo (Sistema eléctrico, Niplería…).
              {/* El colaborador de Diseño pide solo con la nomenclatura de Almacén (lámina 4; la base lo exige). */}
              {paraLaOt ? ' Si no está en el catálogo, pídeselo a Requerimientos.' : ' Si no está, pídelo como material nuevo: Almacén lo da de alta al revisarlo.'}
            </>
          )}
        </p>
        {insumos.map((x, i) => {
          const material = porId.get(x.material_id)
          // Solo se elige la unidad de un material nuevo o de uno con la unidad provisional.
          const eligeUnidad = x.nuevo || Boolean(material?.unidad_pendiente)
          return (
            <div key={x.clave} className="space-y-2 rounded-lg border border-borde p-3">
              {/* El grupo va en su propio renglón: en una columna angosta se cortaba su nombre y cuántos tiene. */}
              <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_7rem_7rem_auto] sm:items-end">
                {!x.nuevo && grupos.length > 0 && (
                  <Campo etiqueta={`Grupo del insumo ${i + 1}`} htmlFor={`rq-grupo-${x.clave}`} className="sm:col-span-4 sm:max-w-md">
                    <Seleccion
                      id={`rq-grupo-${x.clave}`}
                      value={x.grupo}
                      onChange={(e) => {
                        const grupo = e.target.value
                        // El insumo elegido que no es del grupo nuevo se suelta: el buscador ya no lo ofrece.
                        const elegido = porId.get(x.material_id)
                        const sigue = !x.material_id || !elegido || delGrupo(elegido, grupo)
                        cambiar(x.clave, sigue ? { grupo, soltado: '' } : { grupo, material_id: '', unidad_medida_id: '', soltado: elegido.descripcion })
                      }}
                    >
                      <option value="">Todos los grupos</option>
                      {grupos.map((g) => (
                        <option key={g.clave} value={g.clave}>
                          {g.nombre} ({g.cuantos})
                        </option>
                      ))}
                    </Seleccion>
                  </Campo>
                )}
                {x.nuevo ? (
                  <Campo etiqueta={`Insumo ${i + 1} · ${deOficina ? 'insumo nuevo de oficina' : 'material nuevo'}`} htmlFor={`rq-desc-${x.clave}`} requerido>
                    <Entrada
                      id={`rq-desc-${x.clave}`}
                      required
                      minLength={3}
                      maxLength={300}
                      placeholder={deOficina ? 'Nombre del insumo, como lo pediría a un proveedor' : 'Nombre del material, como lo pediría a un proveedor'}
                      autoComplete="off"
                      value={x.descripcion}
                      onChange={(e) => cambiar(x.clave, { descripcion: e.target.value })}
                    />
                  </Campo>
                ) : (
                  <Campo etiqueta={`Insumo ${i + 1}`} htmlFor={`rq-mat-${x.clave}`} requerido>
                    <SeleccionBuscable
                      id={`rq-mat-${x.clave}`}
                      requerido
                      aria-describedby={x.soltado && !x.material_id ? `rq-soltado-${x.clave}` : undefined}
                      valor={x.material_id}
                      onChange={(v) => cambiar(x.clave, { material_id: v, unidad_medida_id: porId.get(v)?.unidad_id ?? '', soltado: '' })}
                      marcador={x.grupo ? 'Elige del grupo…' : 'Elige del catálogo de Almacén…'}
                      marcadorBusqueda="Nombre o código del material…"
                      sinCoincidencias={paraLaOt ? 'Si no está en el catálogo, pídeselo a Requerimientos.' : undefined}
                      opciones={opciones.filter((o) => {
                        const m = porId.get(o.valor)
                        if (o.valor === x.material_id) return true
                        return (!m || delGrupo(m, x.grupo)) && !insumos.some((y) => y.material_id === o.valor)
                      })}
                    />
                    {/* Pegado a su campo: en el teléfono, debajo de la fila quedaba tras Cantidad, Unidad y la papelera.
                        Siempre puesto, vacío si no hay nada que decir: el que nace con su texto no se anuncia. */}
                    <p id={`rq-soltado-${x.clave}`} role="status" className={x.soltado && !x.material_id ? 'text-xs text-aviso' : 'sr-only'}>
                      {x.soltado && !x.material_id ? `«${x.soltado}» no es de este grupo: elige el insumo otra vez.` : ''}
                    </p>
                  </Campo>
                )}
                <Campo etiqueta="Cantidad" htmlFor={`rq-cant-${x.clave}`} requerido>
                  <Entrada
                    id={`rq-cant-${x.clave}`}
                    type="number"
                    inputMode="decimal"
                    min={0.001}
                    step="0.001"
                    required
                    value={x.cantidad}
                    onChange={(e) => cambiar(x.clave, { cantidad: e.target.value })}
                  />
                </Campo>
                <Campo etiqueta="Unidad" htmlFor={`rq-und-${x.clave}`} requerido={eligeUnidad}>
                  {eligeUnidad ? (
                    <Seleccion
                      id={`rq-und-${x.clave}`}
                      required
                      value={x.unidad_medida_id}
                      onChange={(e) => cambiar(x.clave, { unidad_medida_id: e.target.value })}
                    >
                      <option value="" disabled>
                        —
                      </option>
                      {unidades.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.codigo}
                        </option>
                      ))}
                    </Seleccion>
                  ) : (
                    <p id={`rq-und-${x.clave}`} className="tabular flex min-h-10 items-center text-sm text-texto">
                      {material?.unidad || '—'}
                    </p>
                  )}
                </Campo>
                <Boton
                  type="button"
                  variante="fantasma"
                  tamano="icono"
                  aria-label={`Quitar el insumo ${i + 1}`}
                  disabled={insumos.length === 1}
                  onClick={() => setInsumos((lista) => lista.filter((y) => y.clave !== x.clave))}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Boton>
              </div>
              {x.nuevo ? (
                <div
                  className={
                    deOficina
                      ? 'grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end'
                      : 'grid gap-2 sm:grid-cols-[minmax(0,2fr)_auto] sm:items-end'
                  }
                >
                  {deOficina && (
                    <Campo
                      etiqueta="Tipo"
                      htmlFor={`rq-tipo-${x.clave}`}
                      requerido
                      ayuda="Con el tipo y la categoría la base le pone su código: ADM-<tipo>-<categoría>-<número>, como en la hoja de Administración."
                    >
                      <Seleccion
                        id={`rq-tipo-${x.clave}`}
                        required
                        value={x.tipo_oficina}
                        onChange={(e) => cambiar(x.clave, { tipo_oficina: e.target.value })}
                      >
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
                  )}
                  <Campo etiqueta="Categoría" htmlFor={`rq-cat-${x.clave}`} requerido>
                    <Seleccion
                      id={`rq-cat-${x.clave}`}
                      required
                      value={x.categoria_id}
                      onChange={(e) => cambiar(x.clave, { categoria_id: e.target.value })}
                    >
                      <option value="" disabled>
                        Elige la categoría
                      </option>
                      {(deOficina ? categoriasDeOficina : categorias).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </Seleccion>
                  </Campo>
                  <Boton
                    type="button"
                    variante="contorno"
                    tamano="sm"
                    onClick={() => cambiar(x.clave, { nuevo: false, descripcion: '', categoria_id: '', unidad_medida_id: '', tipo_oficina: '' })}
                  >
                    {deOficina ? 'Buscar en la base' : 'Buscar en el catálogo'}
                  </Boton>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-texto-suave">
                  <span>
                    {material
                      ? [material.codigo, material.categoria, material.unidad_pendiente ? `unidad por confirmar: déjala en ${material.unidad || 'UND'} si no sabes que se cuenta en otra` : null]
                          .filter(Boolean)
                          .join(' · ')
                      : paraLaOt
                        ? null
                        : '¿No está en el catálogo?'}
                  </span>
                  {!paraLaOt && (
                    <Boton
                      type="button"
                      variante="fantasma"
                      tamano="sm"
                      onClick={() => cambiar(x.clave, { nuevo: true, material_id: '', unidad_medida_id: und })}
                    >
                      <PackagePlus aria-hidden className="size-4" />
                      {deOficina ? 'Registrarlo como insumo nuevo' : 'Pedirlo como material nuevo'}
                    </Boton>
                  )}
                </div>
              )}
            </div>
          )
        })}
        <Boton
          type="button"
          variante="contorno"
          tamano="sm"
          disabled={insumos.length >= 100}
          onClick={() => setInsumos((lista) => [...lista, insumoVacio()])}
        >
          <Plus aria-hidden className="size-4" />
          Agregar insumo
        </Boton>
        {delCatalogo.length === 0 && (
          <p className="text-sm text-texto-suave">
            {deOficina
              ? 'La base de insumos de oficina está vacía: registra cada insumo como nuevo.'
              : paraLaOt
              ? 'El catálogo de Almacén está vacío: pide los insumos a Requerimientos.'
              : 'El catálogo de Almacén está vacío: pide cada insumo como material nuevo.'}
          </p>
        )}
      </fieldset>

      <PieDeVentana
        error={error}
        enviando={enviando}
        alCancelar={alCancelar}
        texto={tipo === 'OPERACION' && pasaPorRequerimientos ? 'Registrar y mandar a Requerimientos' : 'Registrar y mandar a Almacén'}
        disabled={!completos}
      />
    </form>
  )
}
