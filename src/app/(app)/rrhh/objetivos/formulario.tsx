'use client'

import { ListChecks, Pencil, Target, Undo2 } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { SENTIDO_META, UNIDAD_META, type SentidoMeta, type TipoObjetivo, type UnidadMeta } from '@/lib/dominio/objetivos'
import { useEnvio, useIdDelEnvio } from '@/lib/envio'

import { corregirObjetivo, registrarObjetivo, retirarObjetivo } from './acciones'

type Mes = { valor: string; etiqueta: string }
type Area = { id: string; codigo: string; nombre: string }

/** Lo que ya tiene un renglón, para corregirlo. */
type Valores = {
  descripcion: string
  indicador: string | null
  meta: number | null
  unidad: UnidadMeta | null
  sentido: SentidoMeta | null
  peso: number | null
}

const VACIO: Valores = { descripcion: '', indicador: null, meta: null, unidad: null, sentido: 'MAS', peso: null }

/** Lo que se escribe de una función o de un objetivo. La función no se mide: solo su texto. */
function CamposDelRenglon({ tipo, id, inicial, pesoDeLosDemas }: { tipo: TipoObjetivo; id: string; inicial: Valores; pesoDeLosDemas: number }) {
  const objetivo = tipo === 'OBJETIVO'
  const [unidad, setUnidad] = useState<string>(inicial.unidad ?? '')
  const libre = Math.max(0, 100 - pesoDeLosDemas)
  return (
    <>
      <Campo etiqueta={objetivo ? 'Objetivo' : 'Función'} htmlFor={`renglon-desc-${id}`} requerido>
        <AreaTexto
          id={`renglon-desc-${id}`}
          name="descripcion"
          required
          minLength={5}
          maxLength={500}
          rows={3}
          defaultValue={inicial.descripcion}
          placeholder={
            objetivo
              ? 'Por ejemplo: atender a tiempo los requerimientos de las áreas.'
              : 'Por ejemplo: recibir, guardar y entregar los materiales con su documento.'
          }
        />
      </Campo>
      {objetivo && (
        <>
          <Campo
            etiqueta="Cómo se mide (indicador)"
            htmlFor={`renglon-ind-${id}`}
            requerido
            ayuda="Lo que el jefe va a contar al cerrar el mes."
          >
            <Entrada
              id={`renglon-ind-${id}`}
              name="indicador"
              required
              minLength={3}
              maxLength={300}
              defaultValue={inicial.indicador ?? ''}
              placeholder="Por ejemplo: RQ atendidos en 48 horas entre RQ recibidos"
            />
          </Campo>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etiqueta="Se busca" htmlFor={`renglon-sentido-${id}`} requerido>
              <Seleccion id={`renglon-sentido-${id}`} name="sentido" required defaultValue={inicial.sentido ?? 'MAS'}>
                {Object.entries(SENTIDO_META).map(([valor, etiqueta]) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </Seleccion>
            </Campo>
            <Campo etiqueta="Se mide en" htmlFor={`renglon-unidad-${id}`} requerido>
              <Seleccion id={`renglon-unidad-${id}`} name="unidad" required value={unidad} onChange={(e) => setUnidad(e.target.value)}>
                <option value="" disabled>
                  Elige la unidad
                </option>
                {Object.entries(UNIDAD_META).map(([valor, etiqueta]) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </Seleccion>
            </Campo>
            <Campo etiqueta="Meta del mes" htmlFor={`renglon-meta-${id}`} requerido>
              <Entrada
                id={`renglon-meta-${id}`}
                name="meta"
                type="number"
                inputMode="decimal"
                required
                min={0}
                max={unidad === 'PORCENTAJE' ? 100 : undefined}
                step="0.01"
                defaultValue={inicial.meta ?? ''}
                className="tabular"
              />
            </Campo>
            <Campo
              etiqueta="Peso en el área (%)"
              htmlFor={`renglon-peso-${id}`}
              requerido
              ayuda={
                pesoDeLosDemas === 0
                  ? 'Los pesos de los objetivos del área suman 100.'
                  : `Los demás objetivos del área ya pesan ${pesoDeLosDemas} %: quedan ${libre} %.`
              }
            >
              <Entrada
                id={`renglon-peso-${id}`}
                name="peso"
                type="number"
                inputMode="decimal"
                required
                min={1}
                max={100}
                step="0.01"
                defaultValue={inicial.peso ?? (libre >= 1 ? libre : '')}
                className="tabular"
              />
            </Campo>
          </div>
        </>
      )}
    </>
  )
}

/**
 * «Agregar función» o «Agregar objetivo» y su ventana. El id vive aquí, fuera
 * del formulario que se rehace al abrir (`useIdDelEnvio`): tras «No llegó la
 * respuesta», cancelar y volver a abrir lleva el mismo, y la base dice si ya
 * quedó en vez de registrar dos veces.
 */
export function AgregarRenglon({
  tipo,
  area,
  meses,
  pesoDeLosDemas,
}: {
  tipo: TipoObjetivo
  area: Area
  meses: Mes[]
  /** Lo que pesan los objetivos que rigen este mes, para decir cuánto queda. */
  pesoDeLosDemas: number
}) {
  const objetivo = tipo === 'OBJETIVO'
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  const envio = useIdDelEnvio('objetivo_area', undefined, `${area.id}:${tipo}`)
  return (
    <>
      <Boton
        type="button"
        variante={objetivo ? 'primario' : 'contorno'}
        onClick={() => {
          setAviso(null)
          envio.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        {objetivo ? <Target aria-hidden className="size-4" /> : <ListChecks aria-hidden className="size-4" />}
        {objetivo ? 'Agregar objetivo' : 'Agregar función'}
      </Boton>
      <p role="status" className={aviso ? 'basis-full text-sm text-exito' : 'sr-only'}>
        {aviso}
      </p>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={objetivo ? `Agregar un objetivo de ${area.nombre}` : `Agregar una función de ${area.nombre}`}
        descripcion={
          objetivo
            ? 'Lo que el área tiene que lograr cada mes, con su meta. El jefe dirá en su informe cuánto logró.'
            : 'Lo que el área hace según el MOF. El jefe dirá en su informe si la cumplió.'
        }
        ancho="lg"
      >
        <EnvioAnterior texto={envio.anterior} />
        {envio.id && (
          <FormularioNuevo
            key={vez}
            envio={envio}
            tipo={tipo}
            area={area}
            meses={meses}
            pesoDeLosDemas={pesoDeLosDemas}
            alCancelar={() => setAbierta(false)}
            alTerminar={(mensaje) => {
              setAbierta(false)
              setAviso(mensaje)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioNuevo({
  envio,
  tipo,
  area,
  meses,
  pesoDeLosDemas,
  alCancelar,
  alTerminar,
}: {
  envio: ReturnType<typeof useIdDelEnvio>
  tipo: TipoObjetivo
  area: Area
  meses: Mes[]
  pesoDeLosDemas: number
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const id = envio.id ?? ''
  const { alEnviar, enviando, error } = useEnvio(
    (previo: unknown, datos: FormData) => {
      envio.salio()
      return registrarObjetivo(previo, datos)
    },
    (r) => {
      envio.otro()
      alTerminar(r.mensaje ?? 'Registrado.')
    },
    { alYaEntrar: envio.otro },
  )
  return (
    <form onSubmit={alEnviar} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="area_id" value={area.id} />
      <input type="hidden" name="area_codigo" value={area.codigo} />
      <input type="hidden" name="tipo" value={tipo} />
      <CamposDelRenglon tipo={tipo} id={id} inicial={VACIO} pesoDeLosDemas={pesoDeLosDemas} />
      <Campo
        etiqueta="Rige desde"
        htmlFor={`renglon-desde-${id}`}
        requerido
        ayuda="Desde este mes entra en el informe del jefe. Un mes que ya pasó no se cambia."
      >
        <Seleccion id={`renglon-desde-${id}`} name="desde" required defaultValue={meses[0]?.valor}>
          {meses.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.etiqueta}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Registrar" />
    </form>
  )
}

/** «Corregir»: el texto, el indicador, la meta o el peso. El área, la clase y el mes no cambian. */
export function CorregirRenglon({
  id,
  tipo,
  areaCodigo,
  inicial,
  pesoDeLosDemas,
}: {
  id: string
  tipo: TipoObjetivo
  areaCodigo: string
  inicial: Valores
  pesoDeLosDemas: number
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const { alEnviar, enviando, error } = useEnvio(corregirObjetivo, () => setAbierta(false))
  const objetivo = tipo === 'OBJETIVO'
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        aria-label={`Corregir ${objetivo ? 'el objetivo' : 'la función'}: ${inicial.descripcion}`}
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <Pencil aria-hidden className="size-3.5" />
        Corregir
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={objetivo ? 'Corregir el objetivo' : 'Corregir la función'}
        descripcion="El cambio queda en el historial. Un informe ya enviado conserva lo que decía al enviarse."
        ancho="lg"
      >
        <form key={vez} onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="area_codigo" value={areaCodigo} />
          <input type="hidden" name="tipo" value={tipo} />
          <CamposDelRenglon tipo={tipo} id={`${id}-corregir`} inicial={inicial} pesoDeLosDemas={pesoDeLosDemas} />
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Guardar" />
        </form>
      </Ventana>
    </>
  )
}

/** «Retirar»: deja de regir desde un mes, con motivo. No se borra. */
export function RetirarRenglon({
  id,
  descripcion,
  areaCodigo,
  meses,
}: {
  id: string
  descripcion: string
  areaCodigo: string
  /** Desde su mes de inicio (o el en curso, si ya empezó) en adelante. */
  meses: Mes[]
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const { alEnviar, enviando, error } = useEnvio(retirarObjetivo, () => setAbierta(false))
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        aria-label={`Retirar: ${descripcion}`}
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <Undo2 aria-hidden className="size-3.5" />
        Retirar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Retirar"
        descripcion={`${descripcion}. No se borra: deja de regir desde el mes que elijas y queda en el historial con su motivo.`}
        ancho="md"
      >
        <form key={vez} onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="area_codigo" value={areaCodigo} />
          <Campo
            etiqueta="Deja de regir desde"
            htmlFor={`retirar-desde-${id}`}
            requerido
            ayuda="Si eliges el mes en que empezaba, queda como que nunca rigió."
          >
            <Seleccion id={`retirar-desde-${id}`} name="desde" required defaultValue={meses[0]?.valor}>
              {meses.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.etiqueta}
                </option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Motivo" htmlFor={`retirar-motivo-${id}`} requerido>
            <AreaTexto
              id={`retirar-motivo-${id}`}
              name="motivo"
              required
              minLength={10}
              maxLength={500}
              rows={3}
              placeholder="Por ejemplo: desde enero se mide por semana."
            />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Retirar" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}

