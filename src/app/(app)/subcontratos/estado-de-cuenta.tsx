'use client'

import { Download, FileSpreadsheet } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { useCursorAlRechazo } from '@/lib/envio'
import { fecha, hoyLima } from '@/lib/format'

const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Un día de verdad (no el 31 de febrero), como YYYY-MM-DD. */
const esDia = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
/** Se cuenta como texto en UTC: sin la hora, la zona no corre el día. */
const sumarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const corto = (dia: string) => fecha(dia).slice(0, 5)

/** El nombre que el servidor le puso al archivo, de su `Content-Disposition`. */
function nombreDe(respuesta: Response, porOmision: string) {
  return /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ?? porOmision
}

/**
 * Pide el Excel y mira que sea él: sin sesión o sin permiso la ruta lleva a otra
 * pantalla, y un `<a download>` guardaba su HTML («ingresar.html») sin decir
 * nada, con la ventana ya cerrada (auditorías de diseño y funcionamiento, P2).
 * Devuelve el archivo o por qué no se pudo.
 */
async function pedir(corte: string): Promise<File | string> {
  try {
    const respuesta = await fetch(`/subcontratos/estado-de-cuenta?corte=${corte}`, { credentials: 'same-origin', cache: 'no-store' })
    if (!respuesta.ok || !(respuesta.headers.get('content-type') ?? '').startsWith(EXCEL)) {
      return respuesta.redirected
        ? 'No se pudo preparar el Excel: la sesión venció o cambió. Vuelve a cargar la pantalla.'
        : 'No se pudo preparar el Excel. Vuelve a intentar en un momento.'
    }
    return new File([await respuesta.blob()], nombreDe(respuesta, `MW-Estado-de-cuenta-contratistas-${corte}.xlsx`), { type: EXCEL })
  } catch {
    return 'No se pudo preparar el Excel: revisa la conexión y vuelve a intentar.'
  }
}

/** Lo guarda con un enlace del mismo origen con `download`: no abre otra ventana ni sale de la lista. */
function guardarEnElEquipo(archivo: File) {
  const url = URL.createObjectURL(archivo)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = archivo.name
  enlace.hidden = true
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * El botón que descarga el ESTADO DE CUENTA GENERAL CONTRATISTAS en Excel, con
 * el modelo de la empresa, a la fecha de corte que se elija (StudioGRCI,
 * 2026-12-10). La ventana se cierra cuando el archivo ya bajó; si no se pudo,
 * lo dice dentro.
 */
export function DescargarEstadoDeCuenta({ hoy: hoyDeLaPagina }: { hoy: string }) {
  const [abierta, setAbierta] = useState(false)
  const [hoy, setHoy] = useState(hoyDeLaPagina)
  const [corte, setCorte] = useState(hoyDeLaPagina)
  const [preparando, setPreparando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Varios toques en el mismo instante: un solo pedido. Y lo que llega con la
  // ventana ya cancelada no se baja.
  const enCamino = useRef(false)
  const vez = useRef(0)
  // Si no se pudo, el cursor va al aviso: el botón girando no lo suelta, y así
  // no cae detrás de la ventana (auditoría de diseño, P1).
  const aviso = useRef<HTMLParagraphElement>(null)
  useCursorAlRechazo(preparando, error, () => aviso.current)
  useEffect(
    () => () => {
      vez.current++
    },
    [],
  )

  const valido = esDia(corte) && corte <= hoy
  const errorDelCampo = !corte ? 'Elige la fecha de corte.' : valido ? undefined : 'Elige un día hasta hoy.'
  const antes = valido ? sumarDias(corte, -7) : null

  function abrir() {
    // Hoy, el del taller al abrir: la pestaña pudo quedar abierta desde ayer.
    const ahora = hoyLima()
    setHoy(ahora)
    setCorte(ahora)
    setError(null)
    setAbierta(true)
  }
  function cerrar() {
    vez.current++
    enCamino.current = false
    setPreparando(false)
    setAbierta(false)
  }
  async function descargar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!valido || enCamino.current) return
    enCamino.current = true
    const esta = ++vez.current
    setPreparando(true)
    setError(null)
    const archivo = await pedir(corte)
    if (esta !== vez.current) return
    enCamino.current = false
    setPreparando(false)
    if (typeof archivo === 'string') {
      setError(archivo)
      return
    }
    guardarEnElEquipo(archivo)
    setAbierta(false)
  }

  return (
    <>
      <Boton type="button" variante="secundario" onClick={abrir} data-estado-de-cuenta>
        <FileSpreadsheet aria-hidden className="size-4" />
        Estado de cuenta
      </Boton>
      <Ventana abierta={abierta} alCerrar={cerrar} titulo="Estado de cuenta de contratistas de mano de obra" ancho="sm">
        {/* Un formulario, para que Enter en la fecha también descargue. */}
        <form className="space-y-4" onSubmit={descargar} noValidate>
          <Campo
            etiqueta="Fecha de corte"
            htmlFor="estado-de-cuenta-corte"
            requerido
            error={errorDelCampo}
            ayuda="El Excel con el modelo de la empresa: un bloque por cada contratista de mano de obra, con lo pactado, el avance que reporta Producción y lo pagado en bruto. El «% pasado» y el «pago a cuenta» son de siete días antes del corte; el «pago de hoy», lo pagado en esa semana. Los descuentos y los préstamos los escribes a mano, porque el sistema no los guarda: escríbelos acumulados hasta ese día, no solo los de la semana."
            ayudaEnIcono
          >
            <Entrada
              id="estado-de-cuenta-corte"
              type="date"
              value={corte}
              max={hoy}
              // Solo lectura y no apagada: apagada soltaba el cursor fuera de la ventana al pulsar Enter.
              readOnly={preparando}
              onChange={(e) => {
                setCorte(e.target.value)
                setError(null)
              }}
            />
          </Campo>
          {/* Lo que cambia con la fecha, a la vista; siempre montado, para que se anuncie. */}
          <p className="text-sm text-texto-suave" aria-live="polite" data-semana-del-corte>
            {preparando ? 'Preparando el Excel…' : antes ? `Avance pasado al ${corto(antes)}; pagos de la semana del ${corto(sumarDias(antes, 1))} al ${corto(corte)}.` : ''}
          </p>
          {error && (
            <p ref={aviso} tabIndex={-1} role="alert" className="text-sm text-peligro outline-none" data-error-estado-de-cuenta>
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Boton type="button" variante="contorno" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="primario" disabled={!valido} ocupado={preparando} data-descargar-estado-de-cuenta>
              <Download aria-hidden className="size-4" />
              Descargar el Excel
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
