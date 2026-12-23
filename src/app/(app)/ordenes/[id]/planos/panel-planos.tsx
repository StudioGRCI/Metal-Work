'use client'

import { useState } from 'react'
import { FileText, Upload } from 'lucide-react'
import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import { Insignia, type Tono } from '@/components/ui/etiqueta-estado'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { laPestanaEsDeLaVersionAnterior, laPestanaEsDeOtraCuenta, OtraCuentaEnLaPestana, SE_ACTUALIZO_EL_SISTEMA, useEnvio } from '@/lib/envio'
import { fechaHora } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import type { ResultadoAccion } from '@/lib/acciones'
import { anotarSinDejarloSuelto, NO_QUEDO_SIN_RESPUESTA } from '@/lib/subida-privada'
import type { VersionPlano, catalogosDePlanos } from '@/lib/datos/versiones-planos'
import { asignarEquipoDiseno, guardarLiderEntregaPlanos, registrarVersionPlano, resolverRevisionDiseno, resolverVersionPlano } from './acciones'

export type VersionEnPantalla = VersionPlano & { puedeRevisarDiseno: boolean; puedeRevisar: boolean; puedeRecibir: boolean }
export type Catalogos = Awaited<ReturnType<typeof catalogosDePlanos>>
const ESTADOS: Record<string, string> = { POR_REVISAR: 'Por revisar', OBSERVADO: 'Requiere corrección', APROBADO: 'Aprobado · pendiente de recepción', RECIBIDO: 'Recibido por el área' }

export function EquipoDiseno({ ordenId, abierta, puedeAsignar, catalogos }: {
  ordenId: string
  abierta: boolean
  puedeAsignar: boolean
  catalogos: Catalogos
}) {
  const [mensaje, setMensaje] = useState<string | null>(null)
  // El aviso sale con las listas ya al día, no con las de antes (`corrige`).
  const { alEnviar, enviando, error } = useEnvio(
    asignarEquipoDiseno,
    (r) => {
      setMensaje(r.mensaje ?? 'Equipo de Diseño actualizado.')
    },
    { corrige: true },
  )
  const lider = useEnvio(guardarLiderEntregaPlanos)
  const nombreLider = <form onSubmit={lider.alEnviar} className="space-y-3">
    <input type="hidden" name="orden_id" value={ordenId} />
    <Campo etiqueta="Quien lidera la entrega de planos" htmlFor={`lider-entrega-${ordenId}`} ayuda="Escribe el nombre completo de la persona que coordina esta OT.">
      <Entrada id={`lider-entrega-${ordenId}`} name="nombre" defaultValue={catalogos.liderEntregaNombre ?? ''} required minLength={2} maxLength={120} disabled={!abierta || lider.enviando} />
    </Campo>
    {lider.error && <p role="alert" className="text-sm text-peligro">{lider.error}</p>}
    {lider.resultado?.ok && <p role="status" className="text-sm text-exito">{lider.resultado.mensaje}</p>}
    <Boton type="submit" variante="secundario" tamano="sm" cargando={lider.enviando} disabled={!abierta}>Guardar líder de entrega</Boton>
  </form>
  if (!puedeAsignar) return <Tarjeta>
    <TarjetaCabecera titulo="Equipo de Diseño" ayuda="Responsables que coordinan y preparan los planos de esta OT." />
    <TarjetaCuerpo className="space-y-3">
      {nombreLider}
      {catalogos.planos.map((plano) => (
        <p key={plano.id} className="rounded-md border border-borde p-3 text-sm text-texto">
          <span className="font-medium">{plano.numero_plano} · {plano.nombre}</span>
          <span className="block text-xs text-texto-suave">Responsable: {catalogos.equipo.find((e) => e.plano_id === plano.id)?.responsable_nombre ?? 'Sin asignar'}</span>
        </p>
      ))}
    </TarjetaCuerpo>
  </Tarjeta>
  const lideres = catalogos.usuarios.filter((usuario) => usuario.rol === 'DISENO_LIDER')
  const responsables = catalogos.usuarios.filter((usuario) => usuario.rol === 'DISENO' || usuario.rol === 'DISENO_LIDER')

  return <Tarjeta>
    <TarjetaCabecera titulo="Equipo de Diseño" ayuda="Asigna una persona líder a la OT y responsables a cada plano. Cada cambio queda validado por el sistema." />
    <TarjetaCuerpo>
      {nombreLider}
      <form onSubmit={alEnviar} className="space-y-4">
        <input type="hidden" name="orden_id" value={ordenId} />
        <Campo etiqueta="Líder de Diseño" htmlFor={`lider-diseno-${ordenId}`} ayuda="Una persona activa con el puesto Líder de Diseño coordina la OT.">
          <Seleccion id={`lider-diseno-${ordenId}`} name="lider_id" value={catalogos.liderId ?? undefined} disabled={!abierta || enviando}>
            <option value="">Sin asignar</option>
            {lideres.map((persona) => persona.id && persona.nombre && <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
          </Seleccion>
          {lideres.length === 0 && <p className="mt-1 text-xs text-aviso">Primero asigna el puesto «Líder de Diseño» a la persona correspondiente en Personal.</p>}
        </Campo>

        {catalogos.planos.length === 0 ? (
          <p className="rounded-md bg-superficie-2 p-3 text-sm text-texto-suave">Crea los planos de esta OT en esta sección y luego asígnales responsables.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium text-texto">Responsables por plano</p>
            {catalogos.planos.map((plano) => (
              <div key={plano.id} className="grid gap-2 rounded-md border border-borde p-3 sm:grid-cols-[minmax(0,1fr)_minmax(14rem,1fr)] sm:items-center">
                <div className="min-w-0">
                  <p className="font-medium text-texto">{plano.numero_plano} · {plano.nombre}</p>
                  <p className="text-xs text-texto-suave">{catalogos.equipo.find((e) => e.plano_id === plano.id)?.responsable_nombre ?? 'Sin responsable asignado'}</p>
                </div>
                <Campo etiqueta="Responsable" htmlFor={`responsable-${plano.id}`}>
                  <input type="hidden" name="plano_id" value={plano.id} />
                  <Seleccion id={`responsable-${plano.id}`} name={`responsable_${plano.id}`} value={plano.responsable_diseno_id ?? undefined} disabled={!abierta || enviando}>
                    <option value="">Sin asignar</option>
                    {responsables.map((persona) => persona.id && persona.nombre && <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
                  </Seleccion>
                </Campo>
              </div>
            ))}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
        {mensaje && <p role="status" className="text-sm text-exito">{mensaje}</p>}
        <Boton type="submit" variante="secundario" tamano="sm" cargando={enviando} disabled={!abierta}>
          Guardar equipo de Diseño
        </Boton>
      </form>
    </TarjetaCuerpo>
  </Tarjeta>
}

/**
 * Un plano puede llevar un PDF distinto para cada área —uno para Maestranza y
 * otro para Producción— o el mismo para varias. Se marcan las áreas y el
 * archivo viaja a cada una como su propia versión: cada área lo revisa y lo
 * recibe por su lado. Cada envío tiene su identificador, decidido aquí y
 * guardado hasta que cambie el archivo, para que un reintento no duplique.
 */
export function CargarVersion({ catalogos, ordenId, planoId }: { catalogos: Catalogos; ordenId: string; planoId: string }) {
  const [solicitudes, setSolicitudes] = useState<Record<string, string>>({})
  const [aviso, setAviso] = useState<string | null>(null)
  async function cargar(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    setAviso(null)
    const archivo = datos.get('archivo')
    if (!(archivo instanceof File) || !archivo.size || archivo.size > 20 * 1024 * 1024 || await archivo.slice(0, 5).text() !== '%PDF-') {
      return { ok: false, error: 'Selecciona un PDF válido de hasta 20 MB.' }
    }
    const areas = datos.getAll('area_id').map(String).filter(Boolean)
    if (areas.length === 0) return { ok: false, error: 'Marca al menos un área que recibirá este PDF.' }
    const supabase = createClient()
    const { data: sesion, error: sesionError } = await supabase.auth.getUser()
    if (sesionError || !sesion.user) return { ok: false, error: 'La sesión venció. Vuelve a ingresar.' }
    const ids = { ...solicitudes }
    for (const area of areas) ids[area] ??= crypto.randomUUID()
    setSolicitudes(ids)
    const nombre = (area: string) => catalogos.areas.find((a) => a.id === area)?.nombre ?? 'el área'
    const enviadas: string[] = []
    const fallidas: string[] = []
    // Las áreas a las que no llegó, y a las que no se sabe si llegó: con la
    // persona ya en otra pantalla, la línea de arriba dice a cuáles volver a
    // enviarla (`arriba`).
    const noLlego: string[] = []
    const enDuda: string[] = []
    let mensaje: string | undefined
    // Área por área, cada una sale con la sesión de ese momento. Si entró otra
    // cuenta, la que iba y las que siguen no salen, y se dice cuáles faltan
    // (vigesimotercera pasada). El archivo que haya subido se quita cuando vuelva
    // la tuya (`anotarSinDejarloSuelto`).
    let cortadaEn: number | null = null
    // Una pestaña de antes del último despliegue: la que iba y las que siguen
    // tampoco entrarían desde aquí (vigesimonovena pasada).
    let viejaEn: number | null = null
    for (const [i, area] of areas.entries()) {
      if (laPestanaEsDeOtraCuenta()) {
        cortadaEn = i
        break
      }
      // Ya se sabe vieja (otra acción lo dijo): ni se sube.
      if (laPestanaEsDeLaVersionAnterior()) {
        viejaEn = i
        break
      }
      const ruta = `${sesion.user.id}/${ids[area]}.pdf`
      try {
        const { error: subida } = await supabase.storage.from('planos-privados').upload(ruta, archivo, { contentType: 'application/pdf', upsert: false })
        // El mismo identificador permite confirmar un envío cuya respuesta se perdió.
        if (subida && subida.statusCode !== '409') {
          // Con la sesión de otra cuenta, el rechazo no es del PDF: es el corte.
          if (laPestanaEsDeOtraCuenta()) {
            cortadaEn = i
            break
          }
          fallidas.push(`${nombre(area)}: no se pudo cargar el PDF`)
          noLlego.push(nombre(area))
          continue
        }
      } catch {
        fallidas.push(`${nombre(area)}: no se pudo cargar el PDF`)
        noLlego.push(nombre(area))
        continue
      }
      const formulario = new FormData()
      formulario.set('id', ids[area])
      formulario.set('plano_id', String(datos.get('plano_id') ?? ''))
      formulario.set('area_id', area)
      formulario.set('nombre_archivo', archivo.name.slice(0, 200))
      formulario.set('nota_envio', String(datos.get('nota_envio') ?? ''))
      // Sin respuesta se pregunta otra vez con la misma solicitud, que la base
      // no duplica; el archivo se quita solo si ninguna versión lo nombra.
      let resultado: ResultadoAccion
      try {
        resultado = await anotarSinDejarloSuelto({
          bucket: 'planos-privados',
          ruta,
          anotar: () => registrarVersionPlano(null, formulario),
          sinRespuesta: 'no se pudo confirmar el envío',
          siNoSeRetira: 'No se pudo retirar el archivo sin registrar.',
        })
      } catch (e) {
        if (!(e instanceof OtraCuentaEnLaPestana)) throw e
        cortadaEn = i
        break
      }
      if (resultado.ok) { enviadas.push(nombre(area)); mensaje = resultado.mensaje; continue }
      if (resultado.error === SE_ACTUALIZO_EL_SISTEMA) {
        viejaEn = i
        break
      }
      // El motivo llega con su punto, y aquí lo sigue «; » o «. »: decía «planos.. Vuelve a enviarla.» (M1 de funcionalidad, quincuagésima pasada).
      fallidas.push(`${nombre(area)}: ${resultado.error === NO_QUEDO_SIN_RESPUESTA ? 'no llegó la respuesta' : resultado.error.replace(/\.+\s*$/, '')}`)
      ;(resultado.error === NO_QUEDO_SIN_RESPUESTA || resultado.error === 'no se pudo confirmar el envío' ? enDuda : noLlego).push(nombre(area))
    }
    // Sin nada enviado, lo dice la traba, como en cualquier envío.
    if (cortadaEn === 0) throw new OtraCuentaEnLaPestana()
    if (cortadaEn !== null) for (const area of areas.slice(cortadaEn)) {
      fallidas.push(`${nombre(area)}: no salió, en otra pestaña entró otra cuenta`)
      noLlego.push(nombre(area))
    }
    // Con la persona ya en otra pantalla, el formulario vuelve vacío y con otras
    // solicitudes: «vuelve a enviar sin cambiar el archivo» ya no se puede, y
    // con todas las áreas marcadas otra vez la que ya tenía su PDF lo recibía
    // repetido. Arriba se dice a cuáles llegó y a cuáles volver a enviarla, sin
    // «no se guardó» delante (N2 de funcionalidad, cuadragésima tercera pasada).
    const arriba = enviadas.length || enDuda.length
      ? [
          enviadas.length ? `La versión del plano llegó a ${enviadas.join(' y ')}.` : '',
          `Falta ${fallidas.join('; ')}.`,
          noLlego.length ? `Vuelve y envíala solo a ${noLlego.join(' y ')}.` : '',
          enDuda.length ? `Antes de enviársela a ${enDuda.join(' y ')}, mira en el plano si ya le llegó.` : '',
        ].filter(Boolean).join(' ')
      : undefined
    // Reenviar sin cambiar el archivo no sirve aquí: hay que recargar.
    if (viejaEn !== null) {
      const antes = [
        enviadas.length ? `Enviado a ${enviadas.join(' y ')}.` : '',
        fallidas.length ? `Falta ${fallidas.join('; ')}.` : '',
        enviadas.length || fallidas.length ? `No salió a ${areas.slice(viejaEn).map(nombre).join(' ni a ')}.` : '',
      ].filter(Boolean)
      return {
        ok: false,
        error: [...antes, SE_ACTUALIZO_EL_SISTEMA].join(' '),
        arriba: enviadas.length ? [`La versión del plano llegó a ${enviadas.join(' y ')}.`, ...antes.slice(1), SE_ACTUALIZO_EL_SISTEMA].join(' ') : undefined,
      }
    }
    if (fallidas.length > 0) {
      // Volver a elegir el archivo cambia la solicitud: se reenvía sin tocarlo.
      // Si no llegó a ninguna ni quedó nada en duda, no hay nada que duplicar:
      // con la persona ya en otra pantalla, la línea pedía reenviar «sin
      // cambiar el archivo» un formulario que vuelve vacío (V3 de la crítica,
      // cuadragésima cuarta pasada).
      const reenviar = arriba ? 'Vuelve a enviar sin cambiar el archivo: lo que ya llegó no se duplica.' : 'Vuelve a enviarla.'
      return { ok: false, error: `${enviadas.length ? `Enviado a ${enviadas.join(' y ')}. ` : ''}Falta ${fallidas.join('; ')}. ${reenviar}`, arriba }
    }
    return { ok: true, mensaje: `${mensaje ?? 'PDF registrado.'} Áreas: ${enviadas.join(', ')}.` }
  }
  // Lleva un documento: si se rechaza con la persona ya en otra pantalla, la
  // línea de arriba lo nombra (R9 de realización, cuadragésima tercera pasada). Es
  // de su plano: el envío de otro plano no se lleva su línea (F2 de
  // funcionalidad, cuadragésima cuarta pasada).
  const { alEnviar, enviando, error } = useEnvio(cargar, r => setAviso(r.mensaje ?? 'Versión registrada.'), { siSeVa: { que: 'la versión del plano', enlace: 'Volver al plano' }, documento: planoId })
  return <Tarjeta>
    <TarjetaCabecera titulo="Adjuntar PDF o nueva revisión" ayuda="Marca las áreas que reciben este PDF: si Maestranza y Producción llevan planos distintos, súbelos por separado. Si lo sube un colaborador, Jefatura de Diseño lo revisa primero; una corrección se adjunta como revisión nueva de esa área." />
    <TarjetaCuerpo>
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="plano_id" value={planoId} />
          <fieldset disabled={enviando}>
            <legend className="mb-1.5 text-sm font-medium text-texto">Áreas que reciben este PDF</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {catalogos.areas.map(a => <label key={a.id} className="inline-flex min-h-11 items-center gap-2 text-sm text-texto sm:min-h-0">
                <input type="checkbox" name="area_id" value={a.id} className="size-4 accent-acento" />{a.nombre}
              </label>)}
            </div>
          </fieldset>
          {/* Un formulario por plano en la misma pantalla: con el mismo id, la etiqueta de cada uno llevaba al campo del primero. */}
          <Campo etiqueta="Observación para la revisión" htmlFor={`version-nota-${planoId}`} ayuda="Indica qué cambió o qué debe revisar el área destinataria.">
            <AreaTexto id={`version-nota-${planoId}`} name="nota_envio" maxLength={1000} disabled={enviando} />
          </Campo>
          <Campo etiqueta="Plano en PDF" htmlFor={`version-archivo-${planoId}`}>
            <ElegirArchivo id={`version-archivo-${planoId}`} name="archivo" accept="application/pdf,.pdf" hastaMb={20} required disabled={enviando} onChange={() => { setSolicitudes({}); setAviso(null) }} />
          </Campo>
          {error && <p role="alert" className="text-sm text-peligro">{error}</p>}
          {aviso && <p role="status" className="text-sm text-exito">{aviso}</p>}
          <Boton type="submit" cargando={enviando}><Upload aria-hidden className="size-4" />Enviar a revisión</Boton>
        </form>
    </TarjetaCuerpo>
  </Tarjeta>
}

/**
 * Qué PDF tiene cada área en este plano, con la última revisión de cada una. Sin
 * esto había que abrir el panel y leer versión por versión para saber si a
 * Producción ya le había llegado el suyo.
 */
export function PdfPorArea({ versiones, areas }: { versiones: VersionEnPantalla[]; areas: { id: string; nombre: string }[] }) {
  // Las versiones vienen de la más reciente a la más antigua: la primera de cada área es la última.
  const ultima = new Map<string, VersionEnPantalla>()
  for (const v of versiones) if (!ultima.has(v.area_id)) ultima.set(v.area_id, v)
  const filas = [
    ...areas.map(a => ({ id: a.id, nombre: a.nombre })),
    ...[...ultima.values()].filter(v => !areas.some(a => a.id === v.area_id)).map(v => ({ id: v.area_id, nombre: v.area.nombre })),
  ]
  if (filas.length === 0) return null
  return <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" aria-label="PDF por área">
    {filas.map(f => {
      const v = ultima.get(f.id)
      const [texto, tono]: [string, Tono] = !v ? ['sin PDF', 'neutro']
        : v.revision_diseno === 'PENDIENTE' ? ['pendiente de Jefatura de Diseño', 'aviso']
          : v.revision_diseno === 'OBSERVADO' ? ['observado por Jefatura de Diseño', 'peligro']
            : v.estado === 'POR_REVISAR' ? ['por revisar', 'aviso']
              : v.estado === 'OBSERVADO' ? ['requiere corrección', 'peligro']
                : v.estado === 'RECIBIDO' ? ['recibido', 'exito'] : ['aprobado, falta recepción', 'exito']
      return <li key={f.id} className="flex items-center gap-1.5">
        <span className="font-medium text-texto">{f.nombre}:</span>
        <Insignia tono={tono}>{texto}{v ? ` · rev. ${v.revision}` : ''}</Insignia>
      </li>
    })}
  </ul>
}

export function Version({ version: v, ordenId }: { version: VersionEnPantalla; ordenId: string }) {
  const [aviso, setAviso] = useState<string | null>(null)
  // Una por versión, y las dos revisiones de la versión mandan los mismos
  // campos: cada una dice cuál es, o el envío de otra se llevaba su línea.
  const { alEnviar, enviando, error } = useEnvio(resolverVersionPlano, r => setAviso(r.mensaje ?? 'Cambio registrado.'), { documento: `area:${v.id}` })
  const revisionDiseno = useEnvio(resolverRevisionDiseno, r => setAviso(r.mensaje ?? 'Revisión de Diseño registrada.'), { documento: `diseno:${v.id}` })
  const estadoDiseno = v.revision_diseno === 'PENDIENTE' ? 'Pendiente de Jefatura de Diseño'
    : v.revision_diseno === 'OBSERVADO' ? 'Observado por Jefatura de Diseño'
      : v.revision_diseno_por ? 'Aprobado por Jefatura de Diseño' : null
  return <article className="rounded-[var(--radius-base)] border border-borde p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="font-semibold wrap-break-word">Plano {v.plano.numero_plano} · {v.plano.nombre}</h2><p className="mt-1 text-sm text-texto-suave">{v.area.nombre} · Revisión {v.revision}</p></div>
      <Insignia tono={v.vigente ? 'exito' : v.revision_diseno === 'OBSERVADO' || v.estado === 'OBSERVADO' ? 'peligro' : 'aviso'}>{estadoDiseno && v.revision_diseno !== 'APROBADO' ? estadoDiseno : v.vigente ? 'Vigente' : ['APROBADO', 'RECIBIDO'].includes(v.estado) ? 'Versión anterior' : ESTADOS[v.estado]}</Insignia>
    </div>
    <p className="mt-2 text-sm">{estadoDiseno ?? ESTADOS[v.estado]}{v.revision_diseno === 'APROBADO' && v.revision_diseno_por ? ` · ${ESTADOS[v.estado]}` : ''}</p>
    <a className="mt-3 inline-flex min-h-11 items-center gap-2 break-all text-sm font-medium text-acento hover:underline" href={`/ordenes/${ordenId}/planos/${v.id}/archivo`} target="_blank" rel="noopener noreferrer" data-visor-nombre={`Plano ${v.plano.numero_plano} · ${v.plano.nombre}`} data-visor-detalle={`Revisión ${v.revision} · ${v.area.nombre}`}><FileText aria-hidden className="size-4 shrink-0" />Abrir PDF: {v.nombre_archivo}</a>
    <p className="mt-2 text-xs text-texto-suave">Cargado: {fechaHora(v.creado_en)}{v.revisado_en ? ` · Revisado: ${fechaHora(v.revisado_en)}` : ''}{v.recibido_en ? ` · Recibido: ${fechaHora(v.recibido_en)}` : ''}</p>
    {v.observacion && <p className="mt-3 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto whitespace-pre-wrap">{v.observacion}</p>}
    {v.observacion_diseno && <p className="mt-3 rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto whitespace-pre-wrap">Jefatura de Diseño observó: {v.observacion_diseno}</p>}
    {v.nota_envio && <p className="mt-3 rounded-[var(--radius-base)] bg-superficie-2 p-3 text-sm text-texto whitespace-pre-wrap">Diseño indicó: {v.nota_envio}</p>}
    {v.puedeRevisarDiseno && <form onSubmit={revisionDiseno.alEnviar} className="mt-4 space-y-3 rounded-[var(--radius-base)] border border-acento/30 p-3">
      <input type="hidden" name="id" value={v.id} />
      <p className="text-sm font-semibold text-texto">Revisión de Jefatura de Diseño</p>
      <Campo etiqueta="Decisión" htmlFor={`diseno-decision-${v.id}`}>
        <Seleccion id={`diseno-decision-${v.id}`} name="accion" required disabled={revisionDiseno.enviando} defaultValue="">
          <option value="" disabled>Revisa el PDF antes de decidir</option>
          <option value="aprobar">Aprobar y enviar al área</option>
          <option value="observar">Observar para corrección</option>
        </Seleccion>
      </Campo>
      <Campo etiqueta="Observación" htmlFor={`diseno-nota-${v.id}`} ayuda="Obligatoria si solicitas corrección.">
        <AreaTexto id={`diseno-nota-${v.id}`} name="observacion" maxLength={1000} disabled={revisionDiseno.enviando} />
      </Campo>
      <Boton type="submit" cargando={revisionDiseno.enviando}>Guardar revisión de Diseño</Boton>
      {revisionDiseno.error && <p role="alert" className="text-sm text-peligro">{revisionDiseno.error}</p>}
    </form>}
    {v.puedeRevisar && <form onSubmit={alEnviar} className="mt-4 space-y-3">
      <input type="hidden" name="id" value={v.id} />
      <Campo etiqueta="Decisión" htmlFor={`decision-${v.id}`}><Seleccion id={`decision-${v.id}`} name="accion" required disabled={enviando} defaultValue=""><option value="" disabled>Elige después de revisar el PDF</option><option value="aprobar">Aprobar para el área</option><option value="observar">Pedir corrección a Diseño</option></Seleccion></Campo>
      <Campo etiqueta="Observación" htmlFor={`nota-${v.id}`} ayuda="Obligatoria si pides corrección."><AreaTexto id={`nota-${v.id}`} name="observacion" maxLength={1000} disabled={enviando} /></Campo>
      <Boton type="submit" cargando={enviando}>Guardar revisión</Boton>
    </form>}
    {v.puedeRecibir && <form onSubmit={alEnviar} className="mt-4"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="accion" value="recibir" /><Boton type="submit" cargando={enviando}>Confirmar recepción del plano</Boton></form>}
    {error && <p role="alert" className="mt-3 text-sm text-peligro">{error}</p>}
    {aviso && <p role="status" className="mt-3 text-sm text-exito">{aviso}</p>}
  </article>
}
