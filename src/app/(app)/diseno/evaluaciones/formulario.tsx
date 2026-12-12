'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { YaQuedo } from '@/components/estructura/ida-que-no-salio'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import type { PersonaParaEvaluar } from '@/lib/datos/evaluaciones-diseno'
import { CRITERIOS_DISENO, ESCALA_DISENO, criteriosPorGrupo, mesDeIngreso } from '@/lib/dominio/evaluacion-diseno'
import { navegarSiEsDeLaPestana, useEnvio } from '@/lib/envio'
import { cn } from '@/lib/utils'
import { guardarEvaluacionDiseno } from './acciones'

type Inicial = {
  id: string
  trabajador_id: string | null
  evaluado_nombre: string
  puesto: string
  area_servicio: string
  evaluador_nombre: string | null
  evaluador_cargo: string | null
  fecha_ingreso: string | null
  fecha_evaluacion: string
  respuestas: number[]
  comentarios: string
}

const GRUPOS = criteriosPorGrupo()

/**
 * El formato de evaluación en pantalla: los datos de la persona y los veinte
 * comportamientos con su escala de 1 a 5, como se marcan con una X en el papel.
 * El puntaje total se ve mientras se califica. Guardar no envía: la evaluación
 * se revisa en su ficha y desde ahí se manda a Recursos Humanos.
 */
export function FormularioEvaluacion({ inicial, hoy, nombres, personal, areaDeOmision }: {
  inicial?: Inicial
  hoy: string
  nombres: string[]
  /** El personal activo para elegir a quién se evalúa (pedido 31); vacío, se escribe el nombre. */
  personal: PersonaParaEvaluar[]
  /** El área que se propone si no se elige a nadie de la lista: «Ingeniería» para Diseño. */
  areaDeOmision: string
}) {
  const router = useRouter()
  // Elegida de la lista, la persona llena su nombre, puesto, área e ingreso; se pueden cambiar.
  const [trabajador, setTrabajador] = useState(inicial?.trabajador_id ?? '')
  const nombreRef = useRef<HTMLInputElement>(null)
  const puestoRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLInputElement>(null)
  const ingresoRef = useRef<HTMLInputElement>(null)
  const areas = [...new Set(personal.map((p) => p.area ?? 'Sin área'))]
  // Si se corrige el nombre a mano, la evaluación deja de ir a la ficha de quien se eligió:
  // saldría en el perfil de otra persona. Se dice debajo del nombre.
  const [soltada, setSoltada] = useState<string | null>(null)
  function elegir(idElegido: string) {
    const antes = personal.find((x) => x.id === trabajador)
    setTrabajador(idElegido)
    setSoltada(null)
    const p = personal.find((x) => x.id === idElegido)
    if (!p) {
      // «No está en la lista»: se va lo que puso la lista, no lo que se escribió.
      if (antes) {
        if (nombreRef.current?.value === antes.nombre) nombreRef.current.value = ''
        if (puestoRef.current && puestoRef.current.value === (antes.cargo ?? '')) puestoRef.current.value = ''
        if (areaRef.current && areaRef.current.value === (antes.area ?? '')) areaRef.current.value = areaDeOmision
        if (ingresoRef.current && ingresoRef.current.value === (mesDeIngreso(antes.fecha_ingreso) ?? '')) ingresoRef.current.value = ''
      }
      return
    }
    if (nombreRef.current) nombreRef.current.value = p.nombre
    if (puestoRef.current) puestoRef.current.value = p.cargo ?? ''
    if (areaRef.current) areaRef.current.value = p.area ?? areaDeOmision
    if (ingresoRef.current) ingresoRef.current.value = mesDeIngreso(p.fecha_ingreso) ?? ''
  }
  function alCambiarElNombre(valor: string) {
    const p = personal.find((x) => x.id === trabajador)
    if (p && valor.trim() !== p.nombre) {
      setTrabajador('')
      setSoltada(p.nombre)
    }
  }
  const [id] = useState(() => inicial?.id ?? crypto.randomUUID())
  const [puntajes, setPuntajes] = useState<(number | null)[]>(
    () => inicial?.respuestas ?? CRITERIOS_DISENO.map(() => null),
  )
  // Guardada, el formulario se traba: si la ida no sale, otro toque con el mismo id
  // decía «Ya existe un registro con esos datos» de una evaluación que sí quedó.
  const envio = useEnvio(
    guardarEvaluacionDiseno,
    (resultado, desde) => {
      const { url, ...dicho } = idaALaEvaluacion(resultado.datos?.id ?? id)
      navegarSiEsDeLaPestana(router, url, desde, { ...dicho, juntoAlBoton: true })
    },
    { refrescar: false, siSeVa: { que: 'la evaluación', enlace: 'Volver a la evaluación' } },
  )
  const entro = envio.resultado?.ok ? idaALaEvaluacion(envio.resultado.datos?.id ?? id) : null

  const calificados = puntajes.filter((p) => p !== null).length
  const total = puntajes.reduce<number>((suma, p) => suma + (p ?? 0), 0)
  const faltan = CRITERIOS_DISENO.length - calificados

  function marcar(indice: number, valor: number) {
    setPuntajes((antes) => antes.map((p, i) => (i === indice ? valor : p)))
  }

  return (
    <form onSubmit={envio.alEnviar} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="nueva" value={inicial ? 'no' : 'si'} />
      <input type="hidden" name="trabajador_id" value={trabajador} />
      <fieldset disabled={Boolean(entro)} className="min-w-0 space-y-5">

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold text-texto">Datos de la evaluación</legend>
          {personal.length > 0 && (
            <Campo
              etiqueta="Persona del personal"
              htmlFor="ev-persona"
              className="sm:col-span-2"
              ayuda="Elígela y se llenan su nombre, su puesto, su área y su ingreso. Si no está en la lista, escribe su nombre abajo."
              ayudaEnIcono={false}
            >
              <Seleccion id="ev-persona" value={trabajador} onChange={(e) => elegir(e.target.value)} data-elegir-persona>
                <option value="">No está en la lista: escribo el nombre</option>
                {areas.map((a) => (
                  <optgroup key={a} label={a}>
                    {personal.filter((p) => (p.area ?? 'Sin área') === a).map((p) => (
                      <option key={p.id} value={p.id}>{p.nombre}{p.cargo ? ` · ${p.cargo}` : ''}</option>
                    ))}
                  </optgroup>
                ))}
              </Seleccion>
            </Campo>
          )}
          <Campo etiqueta="Evaluado" htmlFor="ev-nombre" requerido>
            <Entrada ref={nombreRef} id="ev-nombre" name="evaluado_nombre" list="ev-equipo" maxLength={120} required autoComplete="off"
              defaultValue={inicial?.evaluado_nombre} placeholder="Nombre y apellido" onChange={(e) => alCambiarElNombre(e.target.value)} />
            <p role="status" className={soltada ? 'mt-1 text-xs text-aviso' : 'sr-only'}>
              {soltada ? `Cambiaste el nombre: ya no va a la ficha de ${soltada}. Si es esa persona, vuelve a elegirla arriba.` : ''}
            </p>
            <datalist id="ev-equipo">{nombres.map((n) => <option key={n} value={n} />)}</datalist>
          </Campo>
          <Campo etiqueta="Puesto" htmlFor="ev-puesto" requerido>
            <Entrada ref={puestoRef} id="ev-puesto" name="puesto" maxLength={100} required defaultValue={inicial?.puesto} placeholder="Ej.: Soldador" />
          </Campo>
          <Campo etiqueta="Fecha de ingreso" htmlFor="ev-ingreso" ayuda="Mes y año en que entró a la empresa.">
            <Entrada ref={ingresoRef} id="ev-ingreso" name="fecha_ingreso" type="month" pattern="\d{4}-\d{2}" placeholder="AAAA-MM"
              defaultValue={mesDeIngreso(inicial?.fecha_ingreso) ?? ''} />
          </Campo>
          <Campo etiqueta="Fecha de evaluación" htmlFor="ev-fecha" requerido>
            <Entrada id="ev-fecha" name="fecha_evaluacion" type="date" required max={hoy}
              defaultValue={inicial?.fecha_evaluacion ?? hoy} />
          </Campo>
          <Campo
            etiqueta="Evaluador"
            htmlFor="ev-evaluador"
            requerido
            ayuda="Nombre y apellido de quien evalúa, como va bajo su firma: el jefe o supervisor del área. No es el de la cuenta."
          >
            <Entrada id="ev-evaluador" name="evaluador_nombre" maxLength={120} minLength={2} required autoComplete="off"
              defaultValue={inicial?.evaluador_nombre ?? ''} placeholder="Nombre y apellido de quien evalúa" />
          </Campo>
          <Campo etiqueta="Cargo del evaluador, como va bajo su firma" htmlFor="ev-cargo">
            <Entrada id="ev-cargo" name="evaluador_cargo" maxLength={100}
              defaultValue={inicial?.evaluador_cargo ?? ''} placeholder="Ej.: Supervisor de Maestranza" />
          </Campo>
          <Campo etiqueta="Área / servicio" htmlFor="ev-area" requerido>
            <Entrada ref={areaRef} id="ev-area" name="area_servicio" maxLength={60} required defaultValue={inicial?.area_servicio ?? areaDeOmision} />
          </Campo>
        </fieldset>

        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-texto">Áreas del desempeño</h3>
            <p className="mt-1 text-sm text-texto-suave">
              En qué grado cree usted que el trabajador tiene desarrolladas estas competencias. Marque el número que refleja su opinión.
            </p>
          </div>
          <ul className="grid gap-1 text-xs text-texto-suave sm:grid-cols-5" aria-label="La escala">
            {ESCALA_DISENO.map((e) => (
              <li key={e.valor} className="rounded-[var(--radius-base)] bg-superficie-2 px-2 py-1.5">
                <span className="tabular font-semibold text-texto">{e.valor}</span> {e.nivel}
                <span className="block text-xs text-texto-tenue">{e.rendimiento}</span>
              </li>
            ))}
          </ul>

          {GRUPOS.map((g) => (
            <fieldset key={g.grupo} className="rounded-[var(--radius-base)] border border-borde">
              <legend className="ml-3 px-1 text-xs font-semibold tracking-wide text-acento uppercase">{g.grupo}</legend>
              <ol className="divide-y divide-borde">
                {g.criterios.map(({ indice, nombre }) => (
                  <li key={indice} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <p id={`ev-criterio-${indice}`} className="text-sm text-texto">
                      <span className="tabular mr-1 text-texto-tenue">{indice + 1}.</span>{nombre}
                    </p>
                    <div role="radiogroup" aria-labelledby={`ev-criterio-${indice}`} className="grid grid-cols-5 gap-1.5 sm:w-64">
                      {ESCALA_DISENO.map((e) => (
                        <label key={e.valor} className="relative" title={e.nivel}>
                          <input
                            type="radio"
                            name={`puntaje_${indice}`}
                            value={e.valor}
                            required
                            checked={puntajes[indice] === e.valor}
                            onChange={() => marcar(indice, e.valor)}
                            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                            aria-label={`${e.valor}: ${e.nivel}`}
                          />
                          <span
                            aria-hidden
                            className={cn(
                              'tabular flex h-11 items-center justify-center rounded-[var(--radius-base)] border border-borde text-sm font-medium text-texto-suave',
                              'peer-hover:border-acento peer-checked:border-acento peer-checked:bg-acento peer-checked:text-acento-texto',
                              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-acento',
                            )}
                          >
                            {e.valor}
                          </span>
                        </label>
                      ))}
                    </div>
                    {/* En el teléfono se marca con el pulgar: lo que significa el número elegido, a la vista. */}
                    <p aria-hidden className="text-xs text-texto-suave sm:col-start-2 sm:text-right" data-nivel-elegido={indice}>
                      {puntajes[indice] ? `${puntajes[indice]} · ${ESCALA_DISENO.find((e) => e.valor === puntajes[indice])?.nivel ?? ''}` : 'Sin calificar'}
                    </p>
                  </li>
                ))}
              </ol>
            </fieldset>
          ))}
        </div>

        <Campo etiqueta="Comentarios" htmlFor="ev-comentarios" ayuda="Lo adicional que quiera remarcar.">
          <AreaTexto id="ev-comentarios" name="comentarios" maxLength={3000} rows={4} defaultValue={inicial?.comentarios} />
        </Campo>
      </fieldset>

      {envio.error && <p role="alert" className="text-sm text-peligro">{envio.error}</p>}
      <YaQuedo ida={entro} />
      {/* En escritorio el total queda a la vista mientras se califica. En el
          teléfono no: la barra de secciones va fija abajo y lo taparía. */}
      <div className="-mx-4 -mb-4 flex flex-wrap items-center justify-between gap-3 rounded-b-[var(--radius-base)] border-t border-borde bg-superficie px-4 py-3 lg:sticky lg:bottom-0 lg:z-10">
        <p className="text-sm text-texto" aria-live="polite">
          Puntaje total <span className="tabular text-lg font-semibold">{total}</span>
          <span className="text-texto-suave"> de 100</span>
          {faltan > 0 && <span className="block text-xs text-aviso">Faltan {faltan} {faltan === 1 ? 'criterio' : 'criterios'} por calificar</span>}
        </p>
        <Boton type="submit" cargando={envio.enviando} disabled={Boolean(entro)}>{inicial ? 'Guardar corrección' : 'Guardar evaluación'}</Boton>
      </div>
    </form>
  )
}

const idaALaEvaluacion = (id: string) => ({ url: `/diseno/evaluaciones/${id}`, dice: 'La evaluación quedó guardada.', enlace: 'Ver la evaluación' })
