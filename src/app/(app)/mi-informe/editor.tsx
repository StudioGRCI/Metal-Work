'use client'

import { FileUp, Save, Send, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada } from '@/components/ui/campos'
import { ElegirArchivo, revisarArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SinDatos } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirEvidenciaDelInforme } from '@/lib/archivos-informes'
import type { EvidenciaDelInforme, RenglonDelInforme } from '@/lib/datos/informes'
import {
  CUMPLIMIENTO,
  CUMPLIMIENTOS,
  faltaParaEnviar,
  leerResultado,
  logroDelArea,
  logroDelObjetivo,
  MAXIMO_MB_INFORMES,
  MINIMO_PLAN,
  type Cumplimiento,
} from '@/lib/dominio/informes'
import type { UnidadMeta } from '@/lib/dominio/objetivos'
import { metaEnPalabras, valorConUnidad } from '@/lib/dominio/objetivos-texto'
import { deLaFila, refrescarSiEsDeLaPestana, useEnvio, useIdDelEnvio } from '@/lib/envio'
import { fecha, porcentajeCorto } from '@/lib/format'
import { cn } from '@/lib/utils'

import { adjuntarEvidencia, guardarInforme, retirarEvidencia } from './acciones'
import { ListaDeEvidencia } from './vista-del-informe'

// En el teléfono las tres van en una fila, con el círculo arriba: una debajo de otra, cada función ocupaba media pantalla.
const OPCION =
  'flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-base)] border border-borde px-2 py-2 text-center text-sm sm:flex-row sm:gap-2 sm:px-3 text-texto has-[:checked]:border-acento has-[:checked]:bg-acento-suave has-[:checked]:font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-acento'
const RADIO = 'size-4 shrink-0 accent-[var(--acento)]'
const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const ID_DEL_FORMULARIO = 'formulario-del-informe'

type Datos = {
  id: string
  codigo: string
  vence_el: string
  /** Días de atraso si se envía hoy; 0 si está a tiempo. */
  atrasoSiSeEnviaHoy: number
  /** El mes del informe todavía no termina. */
  mesSinTerminar: boolean
  mesEnPalabras: string
  dificultades: string | null
  plan_siguiente: string | null
  renglones: RenglonDelInforme[]
  evidencia: EvidenciaDelInforme[]
}

/** Cómo se rotula la unidad junto a «Resultado»: «%», «S/», «días». */
const SIMBOLO_DE_UNIDAD: Record<UnidadMeta, string> = {
  PORCENTAJE: '%',
  SOLES: 'S/',
  UNIDADES: 'unidades',
  DIAS: 'días',
  HORAS: 'horas',
  VECES: 'veces',
}

const tonoDelLogro = (v: number | null) => (v === null ? 'neutro' : v >= 90 ? 'exito' : v >= 70 ? 'aviso' : 'peligro')

/**
 * El informe del mes en borrador, para el jefe del área: el resultado de cada
 * objetivo con su logro al momento, si cumplió cada función, las dificultades,
 * el plan y la evidencia. «Guardar borrador» lo deja para seguir otro día;
 * «Revisar y enviar» dice lo que falta o, completo, pide confirmar.
 */
export function EditorDelInforme({ informe }: { informe: Datos }) {
  const objetivos = informe.renglones.filter((r) => r.tipo === 'OBJETIVO')
  const funciones = informe.renglones.filter((r) => r.tipo === 'FUNCION')
  const [resultados, setResultados] = useState<Record<string, string>>(() =>
    Object.fromEntries(objetivos.map((r) => [r.objetivo_id, r.resultado === null ? '' : String(r.resultado)])),
  )
  const [cumplimientos, setCumplimientos] = useState<Record<string, Cumplimiento | ''>>(() =>
    Object.fromEntries(funciones.map((r) => [r.objetivo_id, r.cumplimiento ?? ''])),
  )
  const [comentarios, setComentarios] = useState<Record<string, string>>(() =>
    Object.fromEntries(informe.renglones.map((r) => [r.objetivo_id, r.comentario ?? ''])),
  )
  const [plan, setPlan] = useState(informe.plan_siguiente ?? '')
  const [confirmar, setConfirmar] = useState(false)
  // Lo que falta se dice al tocar «Revisar y enviar» y desde ahí sigue al día con lo que se escribe.
  const [mostrarFalta, setMostrarFalta] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  // La ref la lee el envío, que puede salir en el mismo toque (`requestSubmit`);
  // el estado, el botón que dice «cargando».
  const intencion = useRef<'guardar' | 'enviar'>('guardar')
  const [ultima, setUltima] = useState<'guardar' | 'enviar'>('guardar')
  const formulario = useRef<HTMLFormElement>(null)

  const logros = useMemo(
    () =>
      new Map(
        objetivos.map((r) => {
          const v = leerResultado(resultados[r.objetivo_id] ?? '')
          return [r.objetivo_id, typeof v === 'number' ? logroDelObjetivo(v, r.meta, r.sentido) : null]
        }),
      ),
    [objetivos, resultados],
  )
  const logroArea = logroDelArea(objetivos.map((r) => ({ logro: logros.get(r.objetivo_id) ?? null, peso: r.peso })))
  const anotados = objetivos.filter((r) => logros.get(r.objetivo_id) !== null).length + funciones.filter((r) => cumplimientos[r.objetivo_id]).length
  const loQueFalta = faltaParaEnviar(
    informe.renglones.map((r) => {
      const v = leerResultado(resultados[r.objetivo_id] ?? '')
      return {
        tipo: r.tipo,
        descripcion: r.descripcion,
        resultado: typeof v === 'number' ? v : null,
        cumplimiento: (cumplimientos[r.objetivo_id] || null) as Cumplimiento | null,
        comentario: comentarios[r.objetivo_id] ?? null,
      }
    }),
    plan,
  )

  const { alEnviar, enviando, error } = useEnvio(
    guardarInforme,
    (r) => {
      setAviso(r.mensaje ?? 'Guardado.')
    },
    { corrige: true, documento: informe.id },
  )

  /** El primer campo que falta, para llevar el cursor ahí. */
  function irAlPrimeroQueFalta() {
    const objetivo = objetivos.find((r) => typeof leerResultado(resultados[r.objetivo_id] ?? '') !== 'number')
    if (objetivo) return document.getElementById(`resultado-${objetivo.objetivo_id}`)?.focus()
    const funcion = funciones.find((r) => !cumplimientos[r.objetivo_id])
    if (funcion) return document.querySelector<HTMLInputElement>(`input[name="cumplimiento:${funcion.objetivo_id}"]`)?.focus()
    const sinComentario = funciones.find((r) => cumplimientos[r.objetivo_id] && cumplimientos[r.objetivo_id] !== 'CUMPLIDA' && !comentarios[r.objetivo_id]?.trim())
    if (sinComentario) return document.getElementById(`comentario-${sinComentario.objetivo_id}`)?.focus()
    document.getElementById('plan-siguiente')?.focus()
  }

  return (
    <div className="space-y-5">
      <Tarjeta>
        <TarjetaCuerpo className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-texto-suave">Logro del área, con lo anotado</p>
            <p className={cn('tabular text-2xl font-semibold', logroArea === null ? 'text-texto-tenue' : 'text-texto')} aria-live="polite">
              {logroArea === null ? '—' : porcentajeCorto(logroArea)}
            </p>
            <p className="text-xs text-texto-suave">
              {logroArea === null ? 'Sale cuando anotes el resultado de cada objetivo.' : 'Cada objetivo hasta 100 %, ponderado por su peso.'}
            </p>
          </div>
          <div className="text-right">
            <p className="tabular text-sm text-texto">
              {anotados} de {informe.renglones.length} renglones anotados
            </p>
            <p className="text-xs text-texto-suave">Vence el {fecha(informe.vence_el)}</p>
          </div>
        </TarjetaCuerpo>
      </Tarjeta>

      <form id={ID_DEL_FORMULARIO} ref={formulario} onSubmit={(e) => alEnviar(e, (d) => d.set('intencion', intencion.current))} className="space-y-5">
        <input type="hidden" name="informe" value={informe.id} />
        {informe.renglones.map((r) => (
          <span key={r.objetivo_id} hidden>
            <input type="hidden" name="renglon" value={r.objetivo_id} />
            <input type="hidden" name={`tipo:${r.objetivo_id}`} value={r.tipo} />
          </span>
        ))}
        <fieldset disabled={enviando} className="min-w-0 space-y-5">
          <Tarjeta>
            <TarjetaCabecera
              titulo="Objetivos"
              descripcion="Anota el resultado del mes. El logro se calcula solo contra la meta."
              ayuda="Con «Al menos», el logro es el resultado entre la meta. Con «Como máximo», es 100 % si no pasaste la meta; si la pasaste, baja en proporción. Ninguno pasa de 100 %."
            />
            <TarjetaCuerpo className="space-y-0 divide-y divide-borde">
              {objetivos.length === 0 && <SinDatos compacto titulo="Sin objetivos este mes" descripcion="Recursos Humanos no registró objetivos que rijan este mes para tu área." />}
              {objetivos.map((r) => {
                const texto = resultados[r.objetivo_id] ?? ''
                const leido = leerResultado(texto)
                const logro = logros.get(r.objetivo_id) ?? null
                return (
                  // En el teléfono, lo que se pide (el resultado) va antes que el comentario opcional.
                  <div key={r.objetivo_id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_16rem]">
                    <div className="min-w-0 space-y-1 md:col-start-1 md:row-start-1">
                      <p className="font-medium text-pretty text-texto">{r.descripcion}</p>
                      {r.indicador && <p className="text-xs text-pretty text-texto-suave">Se mide: {r.indicador}</p>}
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
                        <span>Meta: {r.meta !== null && r.unidad && r.sentido ? metaEnPalabras(r.meta, r.unidad, r.sentido) : '—'}</span>
                        <span aria-hidden>·</span>
                        <span>Peso {porcentajeCorto(r.peso ?? 0)}</span>
                      </p>
                    </div>
                    <div className="space-y-2 md:col-start-2 md:row-span-2 md:row-start-1">
                      <Campo
                        etiqueta={`Resultado${r.unidad ? ` (${SIMBOLO_DE_UNIDAD[r.unidad]})` : ''}`}
                        htmlFor={`resultado-${r.objetivo_id}`}
                        requerido
                        error={
                          leido === 'no-es-numero'
                            ? 'Escribe un número, con hasta dos decimales.'
                            : mostrarFalta && leido === null
                              ? 'Falta el resultado del mes.'
                              : undefined
                        }
                      >
                        <Entrada
                          id={`resultado-${r.objetivo_id}`}
                          name={`resultado:${r.objetivo_id}`}
                          inputMode="decimal"
                          autoComplete="off"
                          className="tabular"
                          value={texto}
                          onChange={(e) => setResultados((v) => ({ ...v, [r.objetivo_id]: e.target.value }))}
                        />
                      </Campo>
                      <p className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-texto-suave">
                          {typeof leido === 'number' && r.unidad ? valorConUnidad(leido, r.unidad) : 'Sin anotar'}
                        </span>
                        <Insignia tono={tonoDelLogro(logro)}>{logro === null ? 'Logro —' : `Logro ${porcentajeCorto(logro)}`}</Insignia>
                      </p>
                    </div>
                    <Campo
                      etiqueta="Comentario"
                      htmlFor={`comentario-${r.objetivo_id}`}
                      className="min-w-0 md:col-start-1 md:row-start-2"
                      ayuda="Opcional: lo que explique el resultado."
                      ayudaEnIcono={false}
                    >
                      <Entrada
                        id={`comentario-${r.objetivo_id}`}
                        name={`comentario:${r.objetivo_id}`}
                        maxLength={1000}
                        value={comentarios[r.objetivo_id] ?? ''}
                        onChange={(e) => setComentarios((c) => ({ ...c, [r.objetivo_id]: e.target.value }))}
                      />
                    </Campo>
                  </div>
                )
              })}
            </TarjetaCuerpo>
          </Tarjeta>

          <Tarjeta>
            <TarjetaCabecera
              titulo="Funciones del MOF"
              descripcion="Di si cada una se cumplió en el mes. Si fue en parte o no, cuenta por qué."
            />
            <TarjetaCuerpo className="space-y-0 divide-y divide-borde">
              {funciones.length === 0 && <SinDatos compacto titulo="Sin funciones este mes" descripcion="Recursos Humanos no registró funciones del MOF que rijan este mes para tu área." />}
              {funciones.map((r, n) => {
                const elegido = cumplimientos[r.objetivo_id] ?? ''
                const pideComentario = elegido === 'PARCIAL' || elegido === 'NO_CUMPLIDA'
                const faltaElegir = mostrarFalta && !elegido
                return (
                  <fieldset
                    key={r.objetivo_id}
                    className="min-w-0 space-y-3 py-4 first:pt-0 last:pb-0"
                    aria-invalid={faltaElegir || undefined}
                    aria-describedby={faltaElegir ? `falta-${r.objetivo_id}` : undefined}
                  >
                    <legend className="sr-only">{`Función ${n + 1}: ${r.descripcion}`}</legend>
                    <p className="text-sm text-pretty text-texto" aria-hidden>
                      <span className="tabular text-texto-suave">{n + 1}. </span>
                      {r.descripcion}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {CUMPLIMIENTOS.map((c) => (
                        <label key={c} className={OPCION}>
                          <input
                            type="radio"
                            name={`cumplimiento:${r.objetivo_id}`}
                            value={c}
                            checked={elegido === c}
                            onChange={() => setCumplimientos((v) => ({ ...v, [r.objetivo_id]: c }))}
                            className={RADIO}
                          />
                          {CUMPLIMIENTO[c].etiqueta}
                        </label>
                      ))}
                    </div>
                    {faltaElegir && (
                      <p id={`falta-${r.objetivo_id}`} className="text-xs text-peligro">
                        Elige si se cumplió.
                      </p>
                    )}
                    <Campo
                      etiqueta={pideComentario ? 'Por qué no se cumplió del todo' : 'Comentario'}
                      htmlFor={`comentario-${r.objetivo_id}`}
                      requerido={pideComentario}
                      error={mostrarFalta && pideComentario && !comentarios[r.objetivo_id]?.trim() ? 'Cuenta por qué no se cumplió del todo.' : undefined}
                      ayuda={pideComentario ? undefined : 'Opcional.'}
                      ayudaEnIcono={false}
                    >
                      {/* Opcional, en una línea; si hace falta contar por qué, el cuadro crece. */}
                      {pideComentario ? (
                        <AreaTexto
                          id={`comentario-${r.objetivo_id}`}
                          name={`comentario:${r.objetivo_id}`}
                          rows={3}
                          maxLength={1000}
                          value={comentarios[r.objetivo_id] ?? ''}
                          onChange={(e) => setComentarios((v) => ({ ...v, [r.objetivo_id]: e.target.value }))}
                        />
                      ) : (
                        <Entrada
                          id={`comentario-${r.objetivo_id}`}
                          name={`comentario:${r.objetivo_id}`}
                          maxLength={1000}
                          value={comentarios[r.objetivo_id] ?? ''}
                          onChange={(e) => setComentarios((v) => ({ ...v, [r.objetivo_id]: e.target.value }))}
                        />
                      )}
                    </Campo>
                  </fieldset>
                )
              })}
            </TarjetaCuerpo>
          </Tarjeta>

          <Tarjeta>
            <TarjetaCabecera titulo="Dificultades y plan" />
            <TarjetaCuerpo className="grid gap-4 md:grid-cols-2">
              <Campo etiqueta="Dificultades del mes" htmlFor="dificultades" ayuda="Opcional: lo que impidió llegar a la meta." ayudaEnIcono={false}>
                <AreaTexto id="dificultades" name="dificultades" rows={5} maxLength={2000} defaultValue={informe.dificultades ?? ''} />
              </Campo>
              <Campo
                etiqueta="Plan para el mes siguiente"
                htmlFor="plan-siguiente"
                requerido
                ayuda={`Qué vas a hacer para mejorar o mantener el logro. Al menos ${MINIMO_PLAN} caracteres.`}
                ayudaEnIcono={false}
                error={mostrarFalta && plan.trim().length < MINIMO_PLAN ? `Escribe el plan, con al menos ${MINIMO_PLAN} caracteres.` : undefined}
              >
                <AreaTexto id="plan-siguiente" name="plan_siguiente" rows={5} maxLength={2000} value={plan} onChange={(e) => setPlan(e.target.value)} />
              </Campo>
            </TarjetaCuerpo>
          </Tarjeta>
        </fieldset>
      </form>

      <EvidenciaDelBorrador informeId={informe.id} evidencia={informe.evidencia} />

      <Tarjeta>
        <TarjetaCuerpo className="space-y-3">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Boton
              type="submit"
              form={ID_DEL_FORMULARIO}
              variante="contorno"
              cargando={enviando && ultima === 'guardar'}
              disabled={enviando}
              onClick={() => {
                intencion.current = 'guardar'
                setUltima('guardar')
                setAviso(null)
              }}
            >
              <Save aria-hidden className="size-4" />
              Guardar borrador
            </Boton>
            <Boton
              type="button"
              cargando={enviando && ultima === 'enviar'}
              disabled={enviando}
              onClick={() => {
                setAviso(null)
                if (loQueFalta.length > 0) {
                  setMostrarFalta(true)
                  irAlPrimeroQueFalta()
                  return
                }
                setConfirmar(true)
              }}
            >
              <Send aria-hidden className="size-4" />
              Revisar y enviar a RR. HH.
            </Boton>
          </div>
          <div aria-live="polite" className="empty:hidden">
            {mostrarFalta && loQueFalta.length > 0 && (
              <div role="alert" className="rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-3 py-2 text-sm text-texto">
                <p className="font-medium">Para enviarlo, falta:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {loQueFalta.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-texto-suave">Puedes guardar el borrador y terminarlo después.</p>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-peligro">
                {error}
              </p>
            )}
            {aviso && !error && (
              <p role="status" className="text-sm text-exito">
                {aviso}
              </p>
            )}
          </div>
        </TarjetaCuerpo>
      </Tarjeta>

      <Ventana
        abierta={confirmar}
        alCerrar={() => setConfirmar(false)}
        titulo={`Enviar el informe ${informe.codigo}`}
        descripcion="Le llega a Recursos Humanos con un aviso. Una vez enviado ya no se cambia."
        ancho="md"
      >
        <div className="space-y-3 text-sm">
          <dl className="grid grid-cols-2 gap-2">
            <dt className="text-texto-suave">Mes</dt>
            <dd className="text-texto">{informe.mesEnPalabras}</dd>
            <dt className="text-texto-suave">Logro del área</dt>
            <dd className="tabular font-semibold text-texto">{logroArea === null ? '—' : porcentajeCorto(logroArea)}</dd>
            <dt className="text-texto-suave">Plazo</dt>
            <dd className={cn(informe.atrasoSiSeEnviaHoy > 0 ? 'text-peligro' : 'text-texto')}>
              {informe.atrasoSiSeEnviaHoy > 0
                ? `Vencido: sale con ${informe.atrasoSiSeEnviaHoy} ${informe.atrasoSiSeEnviaHoy === 1 ? 'día' : 'días'} de atraso`
                : 'A tiempo'}
            </dd>
          </dl>
          {informe.mesSinTerminar && (
            <p className="rounded-[var(--radius-base)] border border-aviso/40 bg-aviso-suave px-3 py-2 text-texto">
              El mes todavía no termina: lo que logres de aquí a fin de mes ya no entrará en este informe.
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Boton type="button" variante="contorno" onClick={() => setConfirmar(false)}>
              Volver a revisar
            </Boton>
            <Boton
              type="button"
              onClick={() => {
                intencion.current = 'enviar'
                setUltima('enviar')
                setConfirmar(false)
                formulario.current?.requestSubmit()
              }}
            >
              <Send aria-hidden className="size-4" />
              Enviar a RR. HH.
            </Boton>
          </div>
        </div>
      </Ventana>
    </div>
  )
}

/** La evidencia del borrador: lo subido, con «Quitar», y «Adjuntar evidencia». */
function EvidenciaDelBorrador({ informeId, evidencia }: { informeId: string; evidencia: EvidenciaDelInforme[] }) {
  const [aviso, setAviso] = useState<string | null>(null)
  const vigentes = evidencia.filter((e) => !e.retirado_en).length
  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Evidencia"
        descripcion="Lo que respalda lo que informas: un reporte, una foto, un Excel. Opcional."
        acciones={<AdjuntarEvidencia informeId={informeId} alTerminar={setAviso} />}
      />
      <TarjetaCuerpo className="space-y-2">
        {vigentes === 0 ? (
          <SinDatos compacto titulo="Todavía sin archivos" descripcion="Adjunta lo que respalde el informe, si tienes algo." />
        ) : (
          <ListaDeEvidencia evidencia={evidencia} acciones={(e) => <QuitarEvidencia informeId={informeId} evidencia={e} alTerminar={setAviso} />} />
        )}
        <p role="status" className={aviso ? 'text-sm text-exito' : 'sr-only'}>
          {aviso}
        </p>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function AdjuntarEvidencia({ informeId, alTerminar }: { informeId: string; alTerminar: (mensaje: string | null) => void }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const router = useRouter()
  const envio = useIdDelEnvio('evidencia_informe', () => refrescarSiEsDeLaPestana(router), informeId)
  return (
    <>
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        onClick={() => {
          alTerminar(null)
          envio.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <FileUp aria-hidden className="size-4" />
        Adjuntar evidencia
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Adjuntar evidencia"
        descripcion={`Un PDF, una foto o un Excel, de hasta ${MAXIMO_MB_INFORMES} MB.`}
        ancho="md"
      >
        <EnvioAnterior texto={envio.anterior} />
        {envio.id && (
          <FormularioEvidencia
            key={`${vez}:${envio.id}`}
            informeId={informeId}
            envio={envio}
            alCancelar={() => setAbierta(false)}
            alTerminar={(m) => {
              setAbierta(false)
              alTerminar(m)
            }}
          />
        )}
      </Ventana>
    </>
  )
}

function FormularioEvidencia({
  informeId,
  envio,
  alCancelar,
  alTerminar,
}: {
  informeId: string
  envio: ReturnType<typeof useIdDelEnvio>
  alCancelar: () => void
  alTerminar: (mensaje: string) => void
}) {
  const id = envio.id ?? ''
  async function subir(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = datos.get('archivo')
    datos.delete('archivo')
    if (!(archivo instanceof File) || archivo.name === '') return { ok: false, error: 'Adjunta el archivo.' }
    const aviso = await revisarArchivo(archivo, ACEPTA, MAXIMO_MB_INFORMES)
    if (aviso) return { ok: false, error: `El archivo no sirve. ${aviso.replace(/: toca para elegir otro$/, '')}: elige otro.` }
    datos.set('nombre', archivo.name)
    envio.salio()
    return subirEvidenciaDelInforme(informeId, archivo, (ruta) => {
      datos.set('ruta', ruta)
      return adjuntarEvidencia(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(
    subir,
    (r) => {
      envio.otro()
      alTerminar(r.mensaje ?? 'Evidencia sumada al informe.')
    },
    { alYaEntrar: envio.otro },
  )
  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="informe" value={informeId} />
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
        <Campo etiqueta="Qué muestra" htmlFor={`evidencia-descripcion-${id}`} requerido>
          <Entrada
            id={`evidencia-descripcion-${id}`}
            name="descripcion"
            required
            minLength={3}
            maxLength={200}
            autoComplete="off"
            placeholder="Por ejemplo: reporte de RQ atendidos del mes"
          />
        </Campo>
        <Campo etiqueta="Archivo" htmlFor={`evidencia-archivo-${id}`} requerido>
          <ElegirArchivo id={`evidencia-archivo-${id}`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_INFORMES} required />
        </Campo>
      </fieldset>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Adjuntar" />
    </form>
  )
}

function QuitarEvidencia({
  informeId,
  evidencia,
  alTerminar,
}: {
  informeId: string
  evidencia: EvidenciaDelInforme
  alTerminar: (mensaje: string | null) => void
}) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(
    retirarEvidencia,
    (r) => {
      setAbierta(false)
      alTerminar(r.mensaje ?? 'Evidencia quitada.')
    },
    { corrige: true, ...deLaFila(evidencia.id, `lo de quitar la evidencia «${evidencia.descripcion}»`) },
  )
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        aria-label={`Quitar: ${evidencia.descripcion}`}
        onClick={() => {
          alTerminar(null)
          setAbierta(true)
        }}
      >
        <Trash2 aria-hidden className="size-3.5" />
        Quitar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Quitar la evidencia"
        descripcion={`${evidencia.descripcion}. Deja de estar en el informe; queda anotado quién la quitó y cuándo.`}
        ancho="sm"
      >
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="id" value={evidencia.id} />
          <input type="hidden" name="informe" value={informeId} />
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Quitar" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
