'use client'

import { Ban, Check, FileUp, MessageSquareWarning, Pencil, Reply, UserCheck } from 'lucide-react'
import { useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { EnvioAnterior } from '@/components/ui/envio-anterior'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { Ventana } from '@/components/ui/ventana'
import type { ResultadoAccion } from '@/lib/acciones'
import { subirArchivoRxhPersonal } from '@/lib/archivos-rxh-personal'
import type { ExtrasSinSumar } from '@/lib/datos/rxh-personal'
import { CADA_CUANTO_RXH, FRECUENCIA_RXH, periodoSiguiente } from '@/lib/dominio/rxh-personal'
import { horasCortas } from '@/lib/dominio/rrhh'
import { AYUDA_RETENCION, MAXIMO_MB_SUBCONTRATOS, RETENCION_PORCENTAJE, UMBRAL_RETENCION_PEN, retencionYNeto } from '@/lib/dominio/subcontratos'
import { useEnvio, useIdDelEnvio } from '@/lib/envio'
import { fecha, moneda } from '@/lib/format'

import { anularRxh, decidirRxh, guardarFichaRxh, registrarRxh, responderRxh } from './acciones'

const ACEPTA = 'application/pdf,image/jpeg,image/png,image/webp'

/** El archivo del campo, o `null` si no eligieron ninguno. Se saca del FormData: a la acción viaja solo su ruta. */
function sacarArchivo(datos: FormData): File | null {
  const archivo = datos.get('archivo')
  datos.delete('archivo')
  return archivo instanceof File && archivo.name !== '' ? archivo : null
}

export type FichaParaEditar = {
  ruc: string
  monto_fijo: number
  frecuencia: string
  suspension_cuarta: boolean
  activo: boolean
} | null

/**
 * RR. HH. marca en la ficha de la persona que emite recibo por honorarios, con
 * su RUC y su monto fijo, o lo corrige, o marca que ya no emite (migración
 * 20261214200000). Corrige lo que la tarjeta muestra: espera a la pantalla al día.
 */
export function FichaRxhDeLaPersona({
  trabajadorId,
  nombre,
  deTaller,
  ficha,
}: {
  trabajadorId: string
  nombre: string
  /** De planilla de taller: con la marca puesta no entra en la planilla diaria (migración 20270107100000). */
  deTaller: boolean
  ficha: FichaParaEditar
}) {
  const [abierta, setAbierta] = useState<'guardar' | 'dejar' | null>(null)
  const { alEnviar, enviando, error } = useEnvio(guardarFichaRxh, () => setAbierta(null), { corrige: true })
  const activa = ficha?.activo ?? false
  const dejar = abierta === 'dejar'
  const prefijo = `ficha-rxh-${trabajadorId.slice(0, 8)}`
  return (
    <>
      <Boton type="button" tamano="sm" variante={activa ? 'contorno' : 'primario'} onClick={() => setAbierta('guardar')} data-ficha-rxh>
        {activa ? <Pencil aria-hidden className="size-4" /> : <UserCheck aria-hidden className="size-4" />}
        {activa ? 'Corregir' : ficha ? 'Marcar que vuelve a emitir' : 'Marcar que emite RxH'}
      </Boton>
      {activa && (
        <Boton type="button" tamano="sm" variante="fantasma" onClick={() => setAbierta('dejar')} data-dejar-rxh>
          <Ban aria-hidden className="size-4" />
          Ya no emite
        </Boton>
      )}
      <Ventana
        abierta={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={dejar ? 'Ya no emite recibo por honorarios' : 'Recibo por honorarios de la persona'}
        descripcion={
          dejar
            ? `${nombre}: deja de salir para cargar recibos. Los que ya tiene siguen como están, y su monto fijo queda guardado.${deTaller ? ' Vuelve a la planilla diaria, con las horas que ningún recibo pagó.' : ''}`
            : `${nombre}: cada periodo cargas su recibo con este monto fijo; Gerencia lo aprueba y Tesorería lo paga.${
                deTaller
                  ? ` Mientras cobre así no entra en la planilla diaria: sus horas extras se suman a su recibo.${activa ? '' : ' Tampoco las horas que ya están validadas y nadie le pagó: si esas van por la planilla, envíala antes de marcarla.'}`
                  : ''
              }`
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="trabajador_id" value={trabajadorId} />
          <input type="hidden" name="emite" value={dejar ? 'no' : 'si'} />
          {!dejar && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo etiqueta="RUC" htmlFor={`${prefijo}-ruc`} requerido ayuda="El de la persona: empieza con 10.">
                  <Entrada
                    id={`${prefijo}-ruc`}
                    name="ruc"
                    required
                    inputMode="numeric"
                    pattern="\d{11}"
                    maxLength={11}
                    defaultValue={ficha?.ruc ?? ''}
                    autoComplete="off"
                    className="tabular"
                  />
                </Campo>
                <Campo etiqueta="Monto fijo (bruto)" htmlFor={`${prefijo}-monto`} requerido ayuda="En soles, lo que dice cada recibo antes de la retención.">
                  <Entrada
                    id={`${prefijo}-monto`}
                    name="monto_fijo"
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step="0.01"
                    required
                    defaultValue={ficha?.monto_fijo ?? ''}
                    className="tabular"
                  />
                </Campo>
              </div>
              <Campo etiqueta="Cada cuánto emite" htmlFor={`${prefijo}-frecuencia`} requerido>
                <Seleccion id={`${prefijo}-frecuencia`} name="frecuencia" required defaultValue={ficha?.frecuencia ?? 'MENSUAL'}>
                  {Object.entries(FRECUENCIA_RXH).map(([valor, etiqueta]) => (
                    <option key={valor} value={valor}>
                      {etiqueta}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-borde p-3">
                <input type="checkbox" name="suspension" defaultChecked={ficha?.suspension_cuarta ?? false} className="mt-0.5 size-5 accent-[var(--acento)]" />
                <span className="text-sm text-texto">
                  Tiene suspensión de retenciones de cuarta categoría
                  <span className="block text-xs text-texto-suave">Con la constancia de SUNAT, sus recibos salen sin la retención del {RETENCION_PORCENTAJE} %.</span>
                </span>
              </label>
            </>
          )}
          <PieDeVentana
            error={error}
            enviando={enviando}
            alCancelar={() => setAbierta(null)}
            texto={dejar ? 'Marcar que ya no emite' : 'Guardar'}
            variante={dejar ? 'peligro' : 'primario'}
          />
        </form>
      </Ventana>
    </>
  )
}

export type PersonaParaCargar = {
  trabajador_id: string
  nombre: string
  cargo: string | null
  monto_fijo: number
  frecuencia: string
  suspension_cuarta: boolean
  ultimo_hasta: string | null
  /** Sus horas extras que ningún recibo cubre y nadie reservó: al cargar el recibo de esos días dejan de esperar. */
  extras: ExtrasSinSumar[]
}

/**
 * RR. HH. carga el recibo del periodo: la persona, su número, el periodo (el
 * que sigue al último), el monto (el fijo de la ficha) y el PDF. El archivo
 * sube primero y, si el recibo no entra, se retira. El id vive en el botón
 * (`useIdDelEnvio`): tras «No llegó la respuesta», volver a abrir lleva el
 * mismo, y si aquel entró, la ventana lo dice.
 */
export function CargarRxh({
  personas,
  hoy,
  elegida,
  avisaARrhh = false,
}: {
  personas: PersonaParaCargar[]
  hoy: string
  elegida?: string
  /** Contabilidad, que carga el que RR. HH. no cargó: RR. HH. también recibe el aviso. */
  avisaARrhh?: boolean
}) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const recibo = useIdDelEnvio('rxh_personal', undefined, elegida ?? 'lista')
  return (
    <>
      <Boton
        type="button"
        onClick={() => {
          recibo.abrir()
          setVez((v) => v + 1)
          setAbierta(true)
        }}
        disabled={personas.length === 0}
        data-cargar-rxh
      >
        <FileUp aria-hidden className="size-4" />
        Cargar recibo
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Cargar un recibo por honorarios"
        descripcion={
          avisaARrhh
            ? 'Copia los datos del recibo y adjúntalo. Gerencia recibe el aviso para aprobarlo y RR. HH., el de que lo cargaste; después lo paga Tesorería.'
            : 'Copia los datos del recibo y adjúntalo. Gerencia recibe el aviso para aprobarlo; después lo paga Tesorería.'
        }
        ancho="md"
      >
        <EnvioAnterior texto={recibo.anterior} />
        {recibo.id && (
          <FormularioRxh
            key={vez}
            id={recibo.id}
            personas={personas}
            hoy={hoy}
            elegida={elegida}
            alSalir={recibo.salio}
            alYaEntrar={recibo.otro}
            alTerminar={() => {
              setAbierta(false)
              recibo.otro()
            }}
            alCancelar={() => setAbierta(false)}
          />
        )}
      </Ventana>
    </>
  )
}

/** El periodo que se le sugiere a una persona: el que sigue a su último recibo. */
function periodoDe(persona: PersonaParaCargar | null, hoy: string) {
  return persona ? periodoSiguiente(persona.frecuencia, persona.ultimo_hasta, hoy) : null
}

/** Las horas extras sin sumar que caen en el periodo del recibo; el monto, `null` si a quien mira no se le dice alguno. */
function extrasDelPeriodo(extras: ExtrasSinSumar[], desde: string, hasta: string): { horas: number; monto: number | null } | null {
  const suyas = extras.filter((e) => desde !== '' && hasta !== '' && desde <= e.fecha && e.fecha <= hasta)
  if (suyas.length === 0) return null
  return {
    horas: suyas.reduce((n, e) => n + e.horas, 0),
    monto: suyas.some((e) => e.monto === null) ? null : Math.round(suyas.reduce((n, e) => n + (e.monto ?? 0), 0) * 100) / 100,
  }
}

function FormularioRxh({
  id,
  personas,
  hoy,
  elegida,
  alSalir,
  alYaEntrar,
  alTerminar,
  alCancelar,
}: {
  id: string
  personas: PersonaParaCargar[]
  hoy: string
  elegida?: string
  alSalir: () => void
  alYaEntrar: () => void
  alTerminar: () => void
  alCancelar: () => void
}) {
  const [quien, setQuien] = useState(elegida ?? (personas.length === 1 ? personas[0].trabajador_id : ''))
  const persona = personas.find((p) => p.trabajador_id === quien) ?? null
  const sugerido = periodoDe(persona, hoy)
  const [desde, setDesde] = useState(sugerido?.desde ?? '')
  const [hasta, setHasta] = useState(sugerido?.hasta ?? '')
  const [bruto, setBruto] = useState(persona ? String(persona.monto_fijo) : '')
  const [retencionElegida, setRetencionElegida] = useState<boolean | null>(null)
  const monto = Number(bruto) || 0
  const retencion = retencionElegida ?? (Boolean(persona) && !persona?.suspension_cuarta && monto > UMBRAL_RETENCION_PEN)
  const cuentas = retencionYNeto(monto, retencion)
  const aparta = persona && monto > 0 ? Math.round((monto - persona.monto_fijo) * 100) / 100 : 0
  const extras = extrasDelPeriodo(persona?.extras ?? [], desde, hasta)
  // Con lo que valen a la vista, se deja de avisar cuando el monto ya las lleva.
  const faltanExtras = extras !== null && (extras.monto === null || aparta < extras.monto)

  async function subir(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    const archivo = sacarArchivo(datos)
    if (!persona) return { ok: false, error: 'Elige a la persona.' }
    if (!archivo) return { ok: false, error: 'Adjunta el recibo por honorarios.' }
    datos.set('retencion', retencion ? 'si' : 'no')
    alSalir()
    return subirArchivoRxhPersonal(persona.trabajador_id, archivo, (ruta) => {
      datos.set('ruta', ruta)
      return registrarRxh(null, datos)
    })
  }
  const { alEnviar, enviando, error } = useEnvio(subir, alTerminar, { alYaEntrar })
  const prefijo = `rxh-${id.slice(0, 8)}`

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Persona" htmlFor={`${prefijo}-persona`} requerido ayuda="Quienes RR. HH. marcó en su ficha que emiten recibo por honorarios.">
        <Seleccion
          id={`${prefijo}-persona`}
          name="trabajador_id"
          required
          value={quien}
          onChange={(e) => {
            const otra = personas.find((p) => p.trabajador_id === e.target.value)
            setQuien(e.target.value)
            // El monto sigue a la persona: es su monto fijo, que se cambia si el recibo dice otra cosa.
            setBruto(otra ? String(otra.monto_fijo) : '')
            setRetencionElegida(null)
            // Y el periodo, a su último recibo.
            const suyo = periodoDe(otra ?? null, hoy)
            setDesde(suyo?.desde ?? '')
            setHasta(suyo?.hasta ?? '')
          }}
        >
          <option value="">Elige a la persona</option>
          {personas.map((p) => (
            <option key={p.trabajador_id} value={p.trabajador_id}>
              {p.nombre}
              {p.cargo ? ` · ${p.cargo}` : ''}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="N.º del recibo" htmlFor={`${prefijo}-numero`} requerido ayuda="La serie, un guion y el número, por ejemplo E001-25.">
          <Entrada
            id={`${prefijo}-numero`}
            name="numero"
            required
            maxLength={14}
            pattern="[A-Za-z0-9]{1,4}-[0-9]{1,8}"
            placeholder="E001-25"
            autoComplete="off"
            autoCapitalize="characters"
            className="tabular uppercase"
          />
        </Campo>
        <Campo etiqueta="Fecha de emisión" htmlFor={`${prefijo}-fecha`} requerido>
          <Entrada id={`${prefijo}-fecha`} name="fecha_emision" type="date" required defaultValue={hoy} max={hoy} />
        </Campo>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          etiqueta="Periodo desde"
          htmlFor={`${prefijo}-desde`}
          requerido
          ayuda={persona?.ultimo_hasta ? `Su último recibo cubre hasta el ${fecha(persona.ultimo_hasta)}.` : undefined}
        >
          <Entrada id={`${prefijo}-desde`} name="desde" type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} />
        </Campo>
        <Campo etiqueta="Hasta" htmlFor={`${prefijo}-hasta`} requerido ayuda={persona ? `Emite ${CADA_CUANTO_RXH[persona.frecuencia] ?? ''}.` : undefined}>
          <Entrada id={`${prefijo}-hasta`} name="hasta" type="date" required value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </Campo>
      </div>
      <Campo
        etiqueta="Total de honorarios (bruto)"
        htmlFor={`${prefijo}-bruto`}
        requerido
        ayuda={persona ? `En soles. Su monto fijo es ${moneda(persona.monto_fijo)}: cámbialo solo si el recibo dice otro.` : 'En soles, antes de la retención.'}
      >
        <Entrada
          id={`${prefijo}-bruto`}
          name="monto"
          type="number"
          inputMode="decimal"
          min={0.01}
          step="0.01"
          required
          value={bruto}
          onChange={(e) => setBruto(e.target.value)}
          className="tabular"
        />
      </Campo>
      {aparta !== 0 && (
        <p role="status" className="text-xs text-aviso" data-se-aparta>
          {aparta > 0 ? `Pasa su monto fijo en ${moneda(aparta)}` : `Va ${moneda(-aparta)} por debajo de su monto fijo`}: Gerencia lo ve al aprobarlo.
        </p>
      )}
      <p role="status" className={faltanExtras ? 'text-xs text-aviso' : 'sr-only'} data-extras-sin-sumar>
        {faltanExtras &&
          (extras.monto === null
            ? `Tiene ${horasCortas(extras.horas)} extras en esos días que nadie reservó: pregunta a Recursos Humanos si van en el monto. Cargado el recibo, dejan de esperar en «Horas extras».`
            : `Tiene ${horasCortas(extras.horas)} extras en esos días que nadie reservó, y valen ${moneda(extras.monto)}: súmalas al monto o, si se compensan, resérvalas antes en «Horas extras». Cargado el recibo, dejan de esperar.`)}
      </p>
      <div className="space-y-2 rounded-lg border border-borde p-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={retencion}
            onChange={(e) => setRetencionElegida(e.target.checked)}
            className="size-5 accent-[var(--acento)]"
            aria-describedby={`${prefijo}-retencion-ayuda`}
          />
          <span className="text-sm text-texto">Lleva retención del {RETENCION_PORCENTAJE} %</span>
        </label>
        <p id={`${prefijo}-retencion-ayuda`} className="text-xs text-texto-suave">
          {persona?.suspension_cuarta ? 'Su ficha dice que tiene suspensión de cuarta categoría: va sin retención. ' : ''}
          {AYUDA_RETENCION}
        </p>
        <dl className="grid grid-cols-3 gap-2 pt-1 text-sm">
          <div>
            <dt className="text-xs text-texto-suave">Bruto</dt>
            <dd className="tabular text-texto">{moneda(monto)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Retención</dt>
            <dd className="tabular text-texto">{moneda(cuentas.retencion)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Tesorería paga</dt>
            <dd className="tabular font-semibold text-texto">{moneda(cuentas.neto)}</dd>
          </div>
        </dl>
      </div>
      <Campo etiqueta="Concepto" htmlFor={`${prefijo}-concepto`} ayuda="Lo que dice el recibo, si ayuda a reconocerlo.">
        <Entrada id={`${prefijo}-concepto`} name="concepto" maxLength={300} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Recibo por honorarios" htmlFor={`${prefijo}-archivo`} requerido ayuda="El PDF que emite SUNAT, o una foto.">
        <ElegirArchivo id={`${prefijo}-archivo`} name="archivo" accept={ACEPTA} hastaMb={MAXIMO_MB_SUBCONTRATOS} required />
      </Campo>
      <PieDeVentana error={error} enviando={enviando} alCancelar={alCancelar} texto="Cargar recibo" />
    </form>
  )
}

/**
 * Gerencia aprueba u observa el recibo (migración 20261214200000). Corrige lo
 * que la fila muestra: la ventana espera a la pantalla al día (`corrige`).
 */
export function DecidirRxh({
  id,
  numero,
  persona,
  bruto,
  neto,
  fijo,
}: {
  id: string
  numero: string
  persona: string
  bruto: number
  neto: number
  fijo: number
}) {
  const [abierta, setAbierta] = useState<'aprobar' | 'observar' | null>(null)
  const { alEnviar, enviando, error } = useEnvio(decidirRxh, () => setAbierta(null), { corrige: true })
  const aprobar = abierta === 'aprobar'
  const aparta = Math.round((bruto - fijo) * 100) / 100
  const cuanto = `${moneda(bruto)} en bruto (${aparta === 0 ? 'su monto fijo' : `su monto fijo es ${moneda(fijo)}`}), Tesorería paga ${moneda(neto)}`
  return (
    <>
      <Boton type="button" tamano="sm" onClick={() => setAbierta('aprobar')} data-aprobar-rxh={numero}>
        <Check aria-hidden className="size-4" />
        Aprobar
      </Boton>
      <Boton type="button" tamano="sm" variante="contorno" onClick={() => setAbierta('observar')} data-observar-rxh={numero}>
        <MessageSquareWarning aria-hidden className="size-4" />
        Observar
      </Boton>
      <Ventana
        abierta={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={aprobar ? `Aprobar el recibo ${numero}` : `Observar el recibo ${numero}`}
        descripcion={
          aprobar
            ? `${persona}: ${cuanto}. Con tu aprobación, Tesorería recibe el aviso para pagarlo.`
            : `${persona}: ${cuanto}. Quien lo cargó recibe tu motivo y te contesta; mientras, no se paga.`
        }
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value={aprobar ? 'aprobar' : 'observar'} />
          {!aprobar && (
            <Campo etiqueta="Qué tiene que revisar quien lo cargó" htmlFor={`rxh-observacion-${id}`} requerido>
              <AreaTexto id={`rxh-observacion-${id}`} name="observacion" rows={3} required minLength={10} maxLength={500} />
            </Campo>
          )}
          <PieDeVentana
            error={error}
            enviando={enviando}
            alCancelar={() => setAbierta(null)}
            texto={aprobar ? 'Aprobar' : 'Observar'}
            variante={aprobar ? 'primario' : 'peligro'}
          />
        </form>
      </Ventana>
    </>
  )
}

/** RR. HH. contesta lo que Gerencia observó: el recibo vuelve a Gerencia. */
export function ResponderRxh({ id, numero, observacion }: { id: string; numero: string; observacion: string | null }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(responderRxh, () => setAbierta(false), { corrige: true })
  return (
    <>
      <Boton type="button" tamano="sm" onClick={() => setAbierta(true)} data-responder-rxh={numero}>
        <Reply aria-hidden className="size-4" />
        Contestar a Gerencia
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Contestar sobre el recibo ${numero}`}
        descripcion={observacion ? `Gerencia observó: «${observacion}»` : undefined}
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Campo
            etiqueta="Tu respuesta"
            htmlFor={`rxh-respuesta-${id}`}
            requerido
            ayuda="Si el recibo estaba mal cargado, anúlalo y carga el bueno: lo que dice un recibo no se corrige."
          >
            <AreaTexto id={`rxh-respuesta-${id}`} name="respuesta" rows={3} required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Enviar a Gerencia" />
        </form>
      </Ventana>
    </>
  )
}

/** RR. HH. anula un recibo mal cargado, con su motivo. Pagado, primero Tesorería anula el pago. */
export function AnularRxh({ id, numero, trabajadorId }: { id: string; numero: string; trabajadorId: string }) {
  const [abierta, setAbierta] = useState(false)
  const { alEnviar, enviando, error } = useEnvio(anularRxh, () => setAbierta(false), { corrige: true })
  return (
    <>
      <Boton type="button" tamano="sm" variante="fantasma" onClick={() => setAbierta(true)} data-anular-rxh={numero}>
        <Ban aria-hidden className="size-4" />
        Anular
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Anular el recibo ${numero}`}
        descripcion="No se borra: queda con su motivo y su PDF. Si hacía falta otro, cárgalo de nuevo."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="trabajador_id" value={trabajadorId} />
          <Campo etiqueta="Motivo" htmlFor={`rxh-anular-${id}`} requerido>
            <AreaTexto id={`rxh-anular-${id}`} name="motivo" rows={3} required minLength={10} maxLength={500} />
          </Campo>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Anular" variante="peligro" />
        </form>
      </Ventana>
    </>
  )
}
