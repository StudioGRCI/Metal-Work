'use client'

import { UserCheck, UserRoundX } from 'lucide-react'
import { useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo } from '@/components/ui/campos'
import { SeleccionBuscable, type OpcionBuscable } from '@/components/ui/seleccion-buscable'
import { AccionesDeFila, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera } from '@/components/ui/tarjeta'
import { Ventana } from '@/components/ui/ventana'
import type { PorConfirmarDeRrhh } from '@/lib/datos/rrhh'
import { horasCortas } from '@/lib/dominio/rrhh'
import { useCursorAlRechazo, useEnvio } from '@/lib/envio'
import { fecha, fechaHora } from '@/lib/format'

import { confirmarPersonaPorConfirmar, descartarPersonaPorConfirmar } from './acciones'

/** Una ficha del personal activo, para unir a quien está por confirmar. */
export type FichaParaConfirmar = { id: string; nombres: string; apellidos: string; detalle: string | null; taller: boolean }

const ORIGEN: Record<string, string> = { PORTERIA: 'Marcada en Portería', REPORTE_DIARIO: 'Puesta en un reporte diario' }

/** Sin tildes, mayúsculas ni el orden de las palabras: para saber si la ficha es de la misma persona. */
function claveDeNombre(nombres: string, apellidos: string) {
  return `${nombres} ${apellidos}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ')
}

/**
 * Quien Portería marcó o la supervisión puso en su reporte sin ficha en
 * Personal (reglas 30 y 11, entrega 5 del plan de áreas conectadas). Sus
 * marcas y horas esperan aquí: no van a planilla ni a costos hasta que RR. HH.
 * las une a su ficha, o las descarta con su motivo.
 */
export function PorConfirmar({ personas, fichas, gestiona }: { personas: PorConfirmarDeRrhh[]; fichas: FichaParaConfirmar[]; gestiona: boolean }) {
  // Lo que contestó el último envío: la fila se va con la página al día, y el aviso queda aquí.
  const [aviso, setAviso] = useState<{ clave: string; texto: string } | null>(null)
  return (
    <Tarjeta className="overflow-hidden" id="por-confirmar" data-por-confirmar>
      <TarjetaCabecera
        titulo={`Por confirmar (${personas.length})`}
        descripcion={loQueEspera(personas)}
        ayuda={
          gestiona
            ? 'Son las personas marcadas en Portería o puestas en un reporte diario sin ficha en Personal. Portería y la supervisión no esperan a Recursos Humanos para registrar a alguien nuevo: lo registran por confirmar, y sus marcas y horas no van a planilla ni a costos hasta que las unas a su ficha. Si ya tiene ficha, elígela en «Confirmar». Si todavía no, regístrala con «Registrar persona» y vuelve aquí. Al confirmar, sus marcas pasan a su asistencia con su tardanza y sus horas al tareo con su costo. Si no es del personal, descártala con su motivo: no se borra.'
            : 'Son las personas marcadas en Portería o puestas en un reporte diario sin ficha en Personal. Portería y la supervisión no esperan a Recursos Humanos para registrar a alguien nuevo: lo registran por confirmar, y sus marcas y horas no van a planilla ni a costos hasta que Recursos Humanos las une a su ficha o las descarta con su motivo. Aquí se consulta lo que espera; confirmarlo es de Recursos Humanos.'
        }
      />
      <p role="status" className={aviso ? 'border-b border-borde bg-exito-suave px-4 py-2 text-sm text-texto' : 'sr-only'}>
        {aviso && <span key={aviso.clave}>{aviso.texto}</span>}
      </p>
      <Tabla apilada>
        <TablaCabecera>
          <tr>
            <TH>Persona</TH>
            <TH className="hidden md:table-cell">Lo que tiene</TH>
            {gestiona && (
              <TH className="text-right md:w-64">
                <span className="sr-only">Acciones</span>
              </TH>
            )}
          </tr>
        </TablaCabecera>
        <tbody>
          {personas.map((p) => (
            <FilaPorConfirmar key={p.id} persona={p} fichas={fichas} gestiona={gestiona} alTerminar={(texto) => setAviso({ clave: crypto.randomUUID(), texto })} />
          ))}
        </tbody>
      </Tabla>
    </Tarjeta>
  )
}

/** Lo que espera en toda la bandeja: cambia con los datos, por eso va a la vista. */
function loQueEspera(personas: PorConfirmarDeRrhh[]) {
  const marcas = personas.reduce((n, p) => n + p.marcas, 0)
  const horas = personas.reduce((n, p) => n + (p.lineas > 0 ? p.horas : 0), 0)
  const partes = [
    marcas > 0 ? `${marcas} ${marcas === 1 ? 'marca de Portería' : 'marcas de Portería'}` : null,
    horas > 0 ? `${horasCortas(horas)} de reportes diarios` : null,
  ].filter(Boolean)
  return partes.length > 0 ? `${partes.join(' y ')} esperan su ficha.` : 'Todavía sin marcas ni horas: esperan su ficha.'
}

function LoQueTiene({ p }: { p: PorConfirmarDeRrhh }) {
  const partes: string[] = []
  if (p.marcas > 0)
    partes.push(
      `${p.marcas} ${p.marcas === 1 ? 'marca' : 'marcas'} de Portería${p.primeraMarca ? ` (${p.primeraMarca === p.ultimaMarca ? fecha(p.primeraMarca) : `${fecha(p.primeraMarca)} al ${fecha(p.ultimaMarca ?? p.primeraMarca)}`})` : ''}`,
    )
  if (p.lineas > 0)
    partes.push(
      `${horasCortas(p.horas)} en ${p.reportes} ${p.reportes === 1 ? 'reporte diario' : 'reportes diarios'}${p.primerReporte ? ` (${p.primerReporte === p.ultimoReporte ? fecha(p.primerReporte) : `${fecha(p.primerReporte)} al ${fecha(p.ultimoReporte ?? p.primerReporte)}`})` : ''}`,
    )
  return <span>{partes.length > 0 ? partes.join(' · ') : 'Sin marcas ni horas todavía'}</span>
}

function FilaPorConfirmar({
  persona: p,
  fichas,
  gestiona,
  alTerminar,
}: {
  persona: PorConfirmarDeRrhh
  fichas: FichaParaConfirmar[]
  gestiona: boolean
  alTerminar: (texto: string) => void
}) {
  const nombre = `${p.apellidos}, ${p.nombres}`
  // En Portería el puesto ya lo dice el origen; en un reporte, de qué supervisión fue.
  const quien = p.registradaPor
    ? `${p.registradaPor}${p.origen === 'REPORTE_DIARIO' && p.registradaPuesto ? ` (${p.registradaPuesto})` : ''}`
    : p.registradaPuesto
  return (
    <TR data-persona-por-confirmar={p.id}>
      <TD>
        {/* Sin insignia: toda la bandeja está por confirmar, y repetida en cada fila no dice nada. */}
        <p className="font-medium text-texto">{nombre}</p>
        <p className="text-xs text-texto-suave">
          {ORIGEN[p.origen] ?? p.origen}
          {p.area && ` · ${p.area}`}
          {quien && ` por ${quien}`}
          {p.creadoEn && ` el ${fechaHora(p.creadoEn)}`}
        </p>
        <p className="text-xs text-texto-suave md:hidden">
          <LoQueTiene p={p} />
        </p>
      </TD>
      <TD className="hidden text-sm text-texto md:table-cell">
        <LoQueTiene p={p} />
      </TD>
      {gestiona && (
        <TD className="text-right">
          <AccionesDeFila>
            <Confirmar persona={p} fichas={fichas} alTerminar={alTerminar} />
            <Descartar persona={p} alTerminar={alTerminar} />
          </AccionesDeFila>
        </TD>
      )}
    </TR>
  )
}

function Confirmar({ persona: p, fichas, alTerminar }: { persona: PorConfirmarDeRrhh; fichas: FichaParaConfirmar[]; alTerminar: (texto: string) => void }) {
  const [abierta, setAbierta] = useState(false)
  const nombre = `${p.nombres} ${p.apellidos}`
  // La ficha con el mismo nombre ya va elegida: casi siempre es esa.
  const igual = fichas.find((f) => claveDeNombre(f.nombres, f.apellidos) === claveDeNombre(p.nombres, p.apellidos))
  const [ficha, setFicha] = useState(igual?.id ?? '')
  const envio = useEnvio(
    confirmarPersonaPorConfirmar,
    (r) => {
      setAbierta(false)
      alTerminar(`${nombre}: ${r.mensaje ?? 'confirmada.'}`)
    },
    { corrige: true },
  )
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(envio.enviando, envio.error, () => aviso.current)
  const opciones: OpcionBuscable[] = fichas.map((f) => ({ valor: f.id, etiqueta: `${f.apellidos}, ${f.nombres}`, detalle: f.detalle }))
  const elegida = fichas.find((f) => f.id === ficha)
  // Con horas en reportes, la base exige ficha de taller: el botón no ofrece lo que va a fallar.
  const fueraDelTaller = p.lineas > 0 && Boolean(elegida) && !elegida?.taller
  return (
    <>
      <Boton
        type="button"
        variante="contorno"
        tamano="sm"
        aria-label={`Confirmar a ${nombre}`}
        onClick={() => {
          setFicha(igual?.id ?? '')
          setAbierta(true)
        }}
      >
        <UserCheck aria-hidden className="size-4" />
        Confirmar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Confirmar a ${nombre}`}
        descripcion="Elige su ficha en el personal: sus marcas pasan a su asistencia con su tardanza, y sus horas al tareo con su costo."
        ancho="md"
      >
        <form onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="persona" value={p.id} />
          <input type="hidden" name="trabajador" value={ficha} />
          <Campo
            etiqueta="Su ficha en el personal"
            htmlFor={`pc-ficha-${p.id}`}
            requerido
            ayuda="Solo el personal activo. Si todavía no tiene ficha, regístrala con «Registrar persona» y vuelve a confirmarla aquí."
          >
            <SeleccionBuscable
              id={`pc-ficha-${p.id}`}
              opciones={opciones}
              valor={ficha}
              onChange={setFicha}
              marcador="Elige su ficha"
              marcadorBusqueda="Nombre o cargo…"
              sinCoincidencias="No está en el personal activo: regístrala con «Registrar persona» y vuelve aquí."
              requerido
            />
          </Campo>
          {igual && ficha === igual.id && <p className="text-xs text-texto-suave">Va elegida la ficha con su mismo nombre: revisa que sea la persona.</p>}
          {!igual && !ficha && (
            <p role="status" className="rounded-lg border border-borde bg-superficie-2 px-3 py-2 text-sm text-texto" data-sin-ficha-igual>
              Nadie del personal activo se llama {nombre}. Si tiene ficha con otro nombre, búscala arriba; si es nueva, cierra esta ventana,
              regístrala con «Registrar persona» y vuelve a confirmarla aquí.
            </p>
          )}
          {fueraDelTaller && (
            <p role="status" className="rounded-lg border border-aviso bg-aviso-suave px-3 py-2 text-sm text-texto">
              Tiene horas en reportes diarios y esa ficha no es de planilla de taller en Maestranza, Producción, Acabados o Mantenimiento: corrige primero su
              ficha, o sus horas no pueden pasar al tareo.
            </p>
          )}
          {envio.error && (
            <p ref={aviso} tabIndex={-1} role="alert" className="text-sm text-peligro">
              {envio.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" disabled={envio.enviando} onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={envio.enviando} disabled={!ficha || fueraDelTaller}>
              Confirmar con esta ficha
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}

function Descartar({ persona: p, alTerminar }: { persona: PorConfirmarDeRrhh; alTerminar: (texto: string) => void }) {
  const [abierta, setAbierta] = useState(false)
  const [vez, setVez] = useState(0)
  const nombre = `${p.nombres} ${p.apellidos}`
  const envio = useEnvio(
    descartarPersonaPorConfirmar,
    (r) => {
      setAbierta(false)
      alTerminar(`${nombre}: ${r.mensaje ?? 'descartada.'}`)
    },
    { corrige: true },
  )
  const motivo = useRef<HTMLTextAreaElement>(null)
  useCursorAlRechazo(envio.enviando, envio.error, () => motivo.current)
  return (
    <>
      <Boton
        type="button"
        variante="fantasma"
        tamano="sm"
        aria-label={`Descartar a ${nombre}`}
        onClick={() => {
          setVez((v) => v + 1)
          setAbierta(true)
        }}
      >
        <UserRoundX aria-hidden className="size-4" />
        Descartar
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Descartar a ${nombre}`}
        descripcion="Si no es del personal o se registró por error. No se borra: queda con su motivo, y sus marcas y horas no pasan al personal."
        ancho="sm"
      >
        <form key={vez} onSubmit={envio.alEnviar} className="space-y-4">
          <input type="hidden" name="persona" value={p.id} />
          <Campo etiqueta="Por qué se descarta" htmlFor={`pc-motivo-${p.id}`} requerido error={envio.error ?? undefined}>
            <AreaTexto
              ref={motivo}
              id={`pc-motivo-${p.id}`}
              name="motivo"
              rows={3}
              minLength={10}
              maxLength={300}
              required
              placeholder="Por ejemplo: era un visitante, no trabaja en el taller."
            />
          </Campo>
          <div className="flex justify-end gap-2">
            <Boton type="button" variante="contorno" disabled={envio.enviando} onClick={() => setAbierta(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="peligro" cargando={envio.enviando}>
              Descartar
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
