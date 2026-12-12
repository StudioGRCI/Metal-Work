'use client'

import { FileSpreadsheet, FileText, FileType } from 'lucide-react'
import { useId, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Pliegue } from '@/components/ui/seccion-desplegable'
import { guardarEnElEquipo, nombreDeLaDescarga } from '@/lib/descarga'
import { PERIODOS, rangoDelPeriodo, type Periodo } from '@/lib/dominio/periodo'

const TIPOS = {
  excel: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre: 'el Excel', archivo: 'MW-Reporte.xlsx' },
  pdf: { tipo: 'application/pdf', nombre: 'el PDF', archivo: 'MW-Reporte.pdf' },
  word: { tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', nombre: 'el Word', archivo: 'MW-Reporte.docx' },
} as const
type Formato = keyof typeof TIPOS

type Estado = { tipo: 'nada' } | { tipo: 'preparando'; que: Formato } | { tipo: 'listo'; texto: string } | { tipo: 'error'; texto: string }

/**
 * El reporte de una lista en Excel o en PDF, por año, mes, semana (lunes a
 * domingo) o día: la base que pidió Administración para todos los módulos
 * (observaciones, entrega 1, 2026-12-10). Va plegado al pie de los filtros:
 * se consulta, no es el trabajo del día.
 *
 * Pide el archivo y mira que sea él antes de guardarlo: sin sesión o sin
 * permiso la ruta lleva a otra pantalla, y un `<a download>` guardaba ese HTML
 * como si fuera el reporte (lo vio la auditoría del inventario).
 *
 * `ruta` responde a `?periodo=&fecha=&formato=` más lo que lleve `filtros`
 * (el filtro y la búsqueda de la lista), y `detalle` dice en palabras qué filtro va.
 * Con `conWord` ofrece también el Word (las órdenes de compra, pedido 27).
 */
export function ReportePorPeriodo({
  ruta,
  hoy,
  filtros,
  detalle,
  que,
  conWord = false,
  periodos = PERIODOS.map((p) => p.valor),
  periodoInicial,
  fechaInicial,
}: {
  ruta: string
  hoy: string
  filtros: Record<string, string>
  /** «Con el filtro de la lista: Archivadas · búsqueda «furgón»». */
  detalle: string | null
  /** Qué sale, en plural: «las cotizaciones registradas». */
  que: string
  conWord?: boolean
  /** Los periodos que ofrece, si no son los cuatro: los indicadores del personal salen por mes o año. */
  periodos?: Periodo[]
  /**
   * El periodo que la pantalla está mirando (el año o el mes elegido arriba),
   * para que el reporte salga de ese y no del mes de hoy. Quien lo pasa le pone
   * `key` con él, para que cambie cuando se elige otro.
   */
  periodoInicial?: Periodo
  fechaInicial?: string
}) {
  const [periodo, setPeriodo] = useState<Periodo>(
    periodoInicial && periodos.includes(periodoInicial) ? periodoInicial : periodos.includes('mes') ? 'mes' : periodos[0],
  )
  const [fecha, setFecha] = useState(fechaInicial && fechaInicial <= hoy ? fechaInicial : hoy)
  const [estado, setEstado] = useState<Estado>({ tipo: 'nada' })
  const ocupado = useRef(false)
  const idPeriodo = useId()
  const idFecha = useId()
  const rango = rangoDelPeriodo(periodo, fecha, hoy)

  async function bajar(formato: Formato) {
    if (ocupado.current) return
    ocupado.current = true
    const t = TIPOS[formato]
    setEstado({ tipo: 'preparando', que: formato })
    try {
      const direccion = new URLSearchParams({ ...filtros, periodo: rango.periodo, fecha: rango.fecha, formato })
      const respuesta = await fetch(`${ruta}?${direccion}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!respuesta.ok || !(respuesta.headers.get('content-type') ?? '').startsWith(t.tipo)) {
        const motivo = respuesta.headers.get('content-type')?.startsWith('application/json') ? ((await respuesta.json()) as { error?: string }).error : null
        setEstado({
          tipo: 'error',
          texto: motivo ?? (respuesta.redirected
            ? `No se pudo preparar ${t.nombre}: la sesión venció o cambió. Vuelve a cargar la pantalla.`
            : `No se pudo preparar ${t.nombre}. Vuelve a intentar en un momento.`),
        })
        return
      }
      guardarEnElEquipo(new File([await respuesta.blob()], nombreDeLaDescarga(respuesta, t.archivo), { type: t.tipo }))
      setEstado({ tipo: 'listo', texto: `Listo. ${t.nombre.charAt(0).toUpperCase()}${t.nombre.slice(1)} (${rango.etiqueta}) quedó en tus descargas.` })
    } catch {
      setEstado({ tipo: 'error', texto: `No se pudo preparar ${t.nombre}: revisa la conexión y vuelve a intentar.` })
    } finally {
      ocupado.current = false
    }
  }

  const preparando = estado.tipo === 'preparando'
  return (
    <Pliegue titulo={conWord ? 'Reporte en Excel, PDF o Word' : 'Reporte en Excel o PDF'} enCaja data-reporte-por-periodo="">
      <div className="space-y-3">
        <p className="text-xs text-texto-suave">
          Sale con el logo, {que} en el periodo que elijas{detalle ? `, ${detalle}` : ''}.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Periodo" htmlFor={idPeriodo}>
            <Seleccion id={idPeriodo} value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)} disabled={preparando}>
              {PERIODOS.filter((p) => periodos.includes(p.valor)).map((p) => (
                <option key={p.valor} value={p.valor}>{p.etiqueta}</option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Un día del periodo" htmlFor={idFecha} ayuda={periodos.includes('semana') ? 'Se toma su año, su mes o su semana.' : 'Se toma su año o su mes.'} ayudaEnIcono={false}>
            <Entrada id={idFecha} type="date" value={fecha} max="2100-12-31" min="2000-01-01" onChange={(e) => setFecha(e.target.value)} disabled={preparando} />
          </Campo>
        </div>
        <p className="text-sm font-medium text-texto" data-periodo-elegido>{rango.etiqueta}</p>
        <div className="flex flex-wrap gap-2">
          <Boton type="button" tamano="sm" variante="contorno" cargando={estado.tipo === 'preparando' && estado.que === 'excel'} disabled={preparando} onClick={() => bajar('excel')} data-bajar-excel>
            <FileSpreadsheet aria-hidden className="size-3.5" />
            Bajar en Excel
          </Boton>
          <Boton type="button" tamano="sm" variante="contorno" cargando={estado.tipo === 'preparando' && estado.que === 'pdf'} disabled={preparando} onClick={() => bajar('pdf')} data-bajar-pdf>
            <FileText aria-hidden className="size-3.5" />
            Bajar en PDF
          </Boton>
          {conWord && (
            <Boton type="button" tamano="sm" variante="contorno" cargando={estado.tipo === 'preparando' && estado.que === 'word'} disabled={preparando} onClick={() => bajar('word')} data-bajar-word>
              <FileType aria-hidden className="size-3.5" />
              Bajar en Word
            </Boton>
          )}
        </div>
        {/* Siempre montadas: la región que nace con su texto no se anuncia. */}
        <p role="status" className={estado.tipo === 'preparando' || estado.tipo === 'listo' ? 'text-xs text-texto-suave' : 'sr-only'}>
          {estado.tipo === 'preparando' ? `Preparando ${TIPOS[estado.que].nombre}…` : estado.tipo === 'listo' ? estado.texto : ''}
        </p>
        <p role="alert" className={estado.tipo === 'error' ? 'rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro' : 'sr-only'}>
          {estado.tipo === 'error' ? estado.texto : ''}
        </p>
      </div>
    </Pliegue>
  )
}
