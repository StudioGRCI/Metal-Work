'use client'

import { CalendarPlus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import { useAccion, useCursorAlRechazo } from '@/lib/envio'
import { fecha } from '@/lib/format'

import { ampliarPlazo, type EtapaQueSeCorre } from './acciones'
import { useDecirLoQuePaso } from './etapas-del-codigo'

/**
 * «Ampliar plazo» (entrega 2 del plan del 2026-12-04, migración
 * 20261204620000). Recursos Humanos le da más días a un área, por días hábiles
 * o hasta una fecha, con su motivo. Primero ve qué se corre —la base lo calcula
 * y no cambia nada— y recién entonces confirma: las áreas que empiezan cuando
 * esta terminaba, o después, se corren los mismos días hábiles con su
 * cronograma; la que ya empezó corre solo su fecha comprometida; las que van en
 * paralelo y las terminadas no se mueven. Cambiar los días o la fecha después de
 * ver la lista la borra, y se confirma con la fecha comprometida que se vio: si
 * la respuesta se perdió y se vuelve a pulsar, la base dice que ya quedó en vez
 * de ampliar dos veces.
 */

export type EtapaQueSeAmplia = {
  id: string
  nombre: string
  fin_plan: string
  /** La entrega al cliente de la OT del código, si tiene: para decir si el código ya se pasa. */
  entrega: string | null
  /** La armó el área y sigue por confirmar: su fecha no cuenta en el término del código (decisión 5). */
  porConfirmar?: boolean
}

const OPCION =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-base)] border border-borde px-3 py-2 text-sm text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave'
const RADIO = 'size-4 shrink-0 accent-[var(--acento)]'

export function AmpliarPlazoDeEtapa({ etapa }: { etapa: EtapaQueSeAmplia }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        onClick={() => setAbierta(true)}
        aria-label={`Ampliar plazo de «${etapa.nombre}»`}
        data-ampliar-plazo={etapa.nombre}
      >
        <CalendarPlus aria-hidden className="size-4" />
        Ampliar plazo
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Ampliar el plazo de «${etapa.nombre}»`}
        descripcion="Las áreas que van después se corren los mismos días hábiles; las que trabajan en paralelo, no."
        ancho="lg"
      >
        <FormularioAmpliar etapa={etapa} alTerminar={() => setAbierta(false)} />
      </Ventana>
    </>
  )
}

function diaSiguiente(dia: string) {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function FormularioAmpliar({ etapa, alTerminar }: { etapa: EtapaQueSeAmplia; alTerminar: () => void }) {
  const decir = useDecirLoQuePaso()
  const [como, setComo] = useState<'dias' | 'fecha'>('dias')
  const [previa, setPrevia] = useState<EtapaQueSeCorre[] | null>(null)
  const [ultimo, setUltimo] = useState<'ver' | 'ampliar'>('ver')
  // La fecha comprometida que se vio al abrir: con ella se pide y se confirma.
  // La de la etapa cambia si la confirmación entró y la respuesta se perdió, y
  // con esa el segundo toque ampliaba otra vez (auditoría de funcionamiento).
  const [finVisto] = useState(etapa.fin_plan)
  const titulo = useRef<HTMLHeadingElement>(null)
  const enfocarLaLista = useRef(false)
  // Ver no escribe: no repinta la pantalla. Ampliar sí, y corrige lo que se ve.
  const ver = useAccion(
    ampliarPlazo,
    (r) => {
      enfocarLaLista.current = true
      setPrevia(r.datos ?? [])
    },
    { refrescar: false, documento: `${etapa.id}/ver` },
  )
  // El botón que se apaga mientras calcula suelta el cursor: va a la lista, que
  // así se anuncia y queda a la vista con «Ampliar y correr» debajo.
  useEffect(() => {
    if (!previa || !enfocarLaLista.current) return
    enfocarLaLista.current = false
    requestAnimationFrame(() => {
      titulo.current?.focus()
      // En el teléfono la lista empieza arriba: «Ampliar y correr» queda más cerca.
      if (window.matchMedia('(max-width: 639px)').matches) titulo.current?.scrollIntoView({ block: 'start' })
    })
  }, [previa])
  const ampliar = useAccion(
    ampliarPlazo,
    (r) => {
      const filas = r.datos ?? []
      const nueva = filas.find((f) => f.como === 'AMPLIADA')?.fin_despues
      const corridas = new Set(filas.filter((f) => f.como === 'SE_CORRE' || f.como === 'SOLO_FIN').map((f) => f.area ?? f.etapa_id)).size
      decir(
        `Plazo de «${etapa.nombre}» ampliado${nueva ? ` al ${fecha(nueva)}` : ''}. ` +
          (corridas === 0
            ? 'Ninguna otra área se movió.'
            : `${corridas === 1 ? 'Se corrió 1 área' : `Se corrieron ${corridas} áreas`} y a cada una le llegó el aviso con el motivo.`),
        true,
      )
      alTerminar()
    },
    { corrige: true, documento: etapa.id },
  )
  const enviando = ver.enviando || ampliar.enviando
  const error = ultimo === 'ver' ? ver.error : ampliar.error

  // El rechazo que es de un campo va a ese campo, con su porqué; el resto, al pie.
  const errorDeMotivo = error && /por qué se amplía|motivo/i.test(error) ? error : null
  const errorDeDias = error && /días hábiles más|de 1 a 250/i.test(error) ? error : null
  const errorDeFecha = error && /nueva fecha|para acortar|un año/i.test(error) ? error : null
  const errorDelPie = errorDeMotivo || errorDeDias || errorDeFecha ? null : error
  useCursorAlRechazo(enviando, errorDeMotivo || errorDeDias || errorDeFecha, () =>
    document.getElementById(errorDeMotivo ? `ampliar-motivo-${etapa.id}` : errorDeDias ? `ampliar-dias-${etapa.id}` : `ampliar-fecha-${etapa.id}`),
  )

  function alEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formulario = e.currentTarget
    const datos = new FormData(formulario)
    if (previa) {
      datos.set('confirmar', '1')
      setUltimo('ampliar')
      ampliar.ejecutar(datos, formulario)
    } else {
      datos.set('confirmar', '0')
      setUltimo('ver')
      ver.ejecutar(datos, formulario)
    }
  }

  // Las que de verdad se mueven: a ellas les llega el aviso.
  const corridas = previa?.filter((f) => f.como === 'SE_CORRE' || f.como === 'SOLO_FIN') ?? []
  const delCodigo = previa?.find((f) => f.como === 'CODIGO')
  return (
    <form
      onSubmit={alEnviar}
      // El motivo no cambia qué se corre: corregirlo no borra la lista.
      onChange={(e) => {
        if (['como', 'dias', 'nuevo_fin'].includes((e.target as unknown as HTMLInputElement).name)) setPrevia(null)
      }}
      className="space-y-4"
      data-formulario-ampliar
    >
      <input type="hidden" name="id" value={etapa.id} />
      {/* La fecha que se vio al abrir: tras una respuesta perdida la página se pone al día, y con la nueva se ampliaba otra vez. */}
      <input type="hidden" name="fin_visto" value={finVisto} />
      <p className="text-sm text-texto-suave">
        Ahora termina el <span className="font-medium text-texto tabular">{fecha(finVisto)}</span>.
      </p>
      <fieldset disabled={enviando} className="min-w-0 space-y-3">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-medium text-texto-suave">¿Cómo la amplías?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={OPCION}>
              <input type="radio" name="como" value="dias" checked={como === 'dias'} onChange={() => setComo('dias')} className={RADIO} />
              Por días hábiles
            </label>
            <label className={OPCION}>
              <input type="radio" name="como" value="fecha" checked={como === 'fecha'} onChange={() => setComo('fecha')} className={RADIO} />
              Hasta una fecha
            </label>
          </div>
        </fieldset>
        {como === 'dias' ? (
          <Campo
            etiqueta="Días hábiles que se suman"
            htmlFor={`ampliar-dias-${etapa.id}`}
            requerido
            ayuda="Sin domingos ni feriados, como cuenta el taller."
            error={errorDeDias ?? undefined}
          >
            <Entrada id={`ampliar-dias-${etapa.id}`} name="dias" type="number" inputMode="numeric" min={1} max={250} step={1} required className="max-w-32" />
          </Campo>
        ) : (
          <Campo etiqueta="Nueva fecha comprometida" htmlFor={`ampliar-fecha-${etapa.id}`} requerido error={errorDeFecha ?? undefined}>
            <Entrada id={`ampliar-fecha-${etapa.id}`} name="nuevo_fin" type="date" min={diaSiguiente(finVisto)} required className="max-w-48" />
          </Campo>
        )}
        <Campo
          etiqueta="Motivo"
          htmlFor={`ampliar-motivo-${etapa.id}`}
          requerido
          ayuda="Le llega a cada área que se corre, con el aviso, y queda en el historial de cada etapa."
          error={errorDeMotivo ?? undefined}
        >
          <Entrada
            id={`ampliar-motivo-${etapa.id}`}
            name="motivo"
            minLength={5}
            maxLength={300}
            autoComplete="off"
            placeholder="Por ejemplo, llegó tarde la plancha"
            required
          />
        </Campo>
      </fieldset>

      {previa && (
        <section aria-labelledby={`ampliar-previa-${etapa.id}`} className="space-y-2" data-vista-previa={previa.length}>
          <h3 ref={titulo} tabIndex={-1} id={`ampliar-previa-${etapa.id}`} className="text-sm font-medium text-texto outline-none">
            Qué cambia
          </h3>
          <p className="text-xs text-texto-suave">
            {corridas.length === 0
              ? 'Ninguna otra área empieza cuando esta termina o después: solo se amplía su plazo.'
              : 'Revisa la lista. Al confirmar, a cada área le llega el aviso con el motivo.'}
          </p>
          <ul className="divide-y divide-borde rounded-[var(--radius-base)] border border-borde">
            {previa
              .filter((f) => f.como !== 'CODIGO')
              .map((f) => (
                <FilaDeLaPrevia key={f.etapa_id} f={f} />
              ))}
          </ul>
          {etapa.porConfirmar && (
            <p className="text-xs text-texto-suave" data-amplia-por-confirmar>
              «{etapa.nombre}» sigue por confirmar: su fecha no cuenta en el término del código hasta que la confirmes, y ampliarla no la confirma.
              {(() => {
                const fin = previa.find((f) => f.como === 'AMPLIADA')?.fin_despues
                return fin && etapa.entrega && fin > etapa.entrega && (!delCodigo?.fin_despues || fin > delCodigo.fin_despues) ? (
                  <span className="text-aviso">
                    {' '}
                    Si la confirmas, el código termina el {fecha(fin)}
                    {delCodigo?.fin_despues && delCodigo.fin_despues > etapa.entrega ? `, en vez del ${fecha(delCodigo.fin_despues)}, y pasa todavía más` : ' y pasa'} la
                    entrega al cliente del {fecha(etapa.entrega)}.
                  </span>
                ) : null
              })()}
            </p>
          )}
          {delCodigo?.fin_despues && (
            <p className="text-sm text-texto tabular" data-fin-del-codigo={delCodigo.fin_despues}>
              {delCodigo.fin_antes && delCodigo.fin_antes !== delCodigo.fin_despues ? (
                <>
                  El código termina el <span className="font-medium">{fecha(delCodigo.fin_despues)}</span>, en vez del {fecha(delCodigo.fin_antes)}.
                </>
              ) : (
                <>
                  El código sigue terminando el <span className="font-medium">{fecha(delCodigo.fin_despues)}</span>.
                </>
              )}
            </p>
          )}
          {/* La entrega al cliente no se mueve aquí (decisión 1): si el código la pasa, se dice. */}
          {delCodigo?.fin_despues && etapa.entrega && delCodigo.fin_despues > etapa.entrega && (
            <p className="text-sm text-aviso" data-pasa-la-entrega={etapa.entrega}>
              {/* El aviso sale cuando cambia el término; si no cambia, ya se avisó cuando empezó a pasarla. */}
              {delCodigo.fin_antes !== delCodigo.fin_despues
                ? <>Pasa la entrega al cliente del {fecha(etapa.entrega)}: al ampliar, a Administración y a Gerencia les llega el aviso. La entrega no se mueve sola: la cambia Administración en la OT.</>
                : <>El código ya pasaba la entrega al cliente del {fecha(etapa.entrega)}; esta ampliación no cambia cuándo termina.</>}
            </p>
          )}
        </section>
      )}

      <PieDeVentana
        error={errorDelPie}
        enviando={enviando}
        alCancelar={alTerminar}
        texto={!previa ? 'Ver qué se corre' : corridas.length > 0 ? 'Ampliar y correr' : 'Ampliar plazo'}
        nota={previa ? undefined : 'Primero ves qué se corre; nada cambia hasta que confirmes.'}
      />
    </form>
  )
}

const COMO: Record<EtapaQueSeCorre['como'], { etiqueta: string; tono: 'aviso' | 'neutro' | 'exito' }> = {
  AMPLIADA: { etiqueta: 'Se amplía', tono: 'aviso' },
  SE_CORRE: { etiqueta: 'Se corre con su cronograma', tono: 'neutro' },
  SOLO_FIN: { etiqueta: 'Ya empezó: corre su fecha comprometida', tono: 'neutro' },
  SIN_CAMBIO: { etiqueta: 'No se mueve', tono: 'neutro' },
  SIN_DIAS: { etiqueta: 'No se mueve', tono: 'neutro' },
  CODIGO: { etiqueta: 'El código', tono: 'neutro' },
}

function FilaDeLaPrevia({ f }: { f: EtapaQueSeCorre }) {
  const dia = (d: string | null) => (d ? fecha(d) : 'sin fecha')
  return (
    <li className="space-y-1 p-3" data-se-corre={f.como} data-etapa={f.nombre}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-texto">{f.nombre}</span>
        {f.area && <span className="text-xs text-texto-suave">{f.area}</span>}
        <Insignia tono={COMO[f.como].tono}>{COMO[f.como].etiqueta}</Insignia>
      </div>
      {f.como === 'SE_CORRE' && f.inicio_antes && !f.fin_antes ? (
        <p className="text-xs text-texto-suave tabular">
          Empieza el <span className="font-medium text-texto">{dia(f.inicio_despues)}</span>, en vez del {dia(f.inicio_antes)}; sigue sin fecha comprometida
          {f.actividades > 0 && ` · ${f.actividades === 1 ? '1 actividad se corre' : `${f.actividades} actividades se corren`} con ella`}
        </p>
      ) : f.como === 'SE_CORRE' && f.inicio_antes ? (
        <p className="text-xs text-texto-suave tabular">
          Del {dia(f.inicio_antes)} al {dia(f.fin_antes)} → <span className="font-medium text-texto">del {dia(f.inicio_despues)} al {dia(f.fin_despues)}</span>
          {f.actividades > 0 && ` · ${f.actividades === 1 ? '1 actividad se corre' : `${f.actividades} actividades se corren`} con ella`}
        </p>
      ) : f.como === 'SIN_CAMBIO' || f.como === 'SIN_DIAS' ? (
        <p className="text-xs text-texto-suave">
          {f.como === 'SIN_DIAS' ? 'Los días que se suman no son de taller' : 'Ya empezó y no tiene fecha comprometida'}: su plan se queda igual.
        </p>
      ) : (
        <p className="text-xs text-texto-suave tabular">
          Termina el <span className="font-medium text-texto">{dia(f.fin_despues)}</span>, en vez del {dia(f.fin_antes)}
        </p>
      )}
    </li>
  )
}
