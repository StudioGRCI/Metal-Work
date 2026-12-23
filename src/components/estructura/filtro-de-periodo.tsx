'use client'

import { Loader2, X } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useId, useRef, useState, useTransition, type KeyboardEvent } from 'react'

import { Boton } from '@/components/ui/boton'
import { Entrada, Seleccion } from '@/components/ui/campos'
import { PERIODOS, esPeriodo, leerDia, rangoDelPeriodo, type Periodo } from '@/lib/dominio/periodo'

/**
 * Filtrar una lista por el año, el mes, la semana (lunes a domingo) o el día de
 * una fecha: el periodo y un día de él, como el reporte (`ReportePorPeriodo`).
 * Lo pidió Administración para el ingreso de vehículos (pedido 35: «fecha año,
 * mes, semana, día»). Viaja en la URL como `?periodo=semana&dia=2026-12-07`, con
 * lo demás de la URL puesto; sin periodo, no filtra.
 *
 * Con el teclado, como `SeleccionDeFiltro`: las flechas y lo que se escribe
 * solo cambian el campo, y se navega con Enter o al salir de él; sin eso,
 * escribir el día cargaba una página por tecla (auditoría del 2026-12-12). Con
 * el dedo, el ratón o el calendario, la elección es una sola y se navega ya.
 */
export function FiltroDePeriodo({ ruta, etiqueta, hoy }: { ruta: string; etiqueta: string; hoy: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const [pendiente, iniciar] = useTransition()
  const id = useId()
  const primero = useRef<HTMLSelectElement>(null)
  const enLaUrl = { periodo: params.get('periodo') ?? '', dia: params.get('dia') ?? '' }
  const clave = `${enLaUrl.periodo}|${enLaUrl.dia}`
  const [vigente, setVigente] = useState(clave)
  const [elegido, setElegido] = useState(enLaUrl)
  // Si la URL cambió por otro lado (Atrás, «Quitar»), los campos la siguen.
  if (clave !== vigente) {
    setVigente(clave)
    setElegido(enLaUrl)
  }

  // Qué campo se está cambiando con el teclado: ese navega con Enter o al salir.
  const conTeclado = useRef<'periodo' | 'dia' | null>(null)
  function alTeclear(campo: 'periodo' | 'dia', e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      conTeclado.current = null
      ir(elegido)
    } else if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key === 'Backspace' || e.key === 'Delete' || e.key.length === 1) {
      conTeclado.current = campo
    }
  }
  function alSalir(campo: 'periodo' | 'dia') {
    if (conTeclado.current !== campo) return
    conTeclado.current = null
    ir(elegido)
  }

  function ir(p: { periodo: string; dia: string }) {
    setElegido(p)
    // Lo que ya dice la URL no se vuelve a pedir.
    if (p.periodo === enLaUrl.periodo && (!esPeriodo(p.periodo) || (leerDia(p.dia) ?? hoy) === enLaUrl.dia)) return
    const query = new URLSearchParams(window.location.search)
    if (esPeriodo(p.periodo)) {
      query.set('periodo', p.periodo)
      query.set('dia', leerDia(p.dia) ?? hoy)
    } else {
      query.delete('periodo')
      query.delete('dia')
    }
    query.delete('pagina')
    const resto = query.toString()
    iniciar(() => router.replace(resto ? `${ruta}?${resto}` : ruta))
  }

  const periodo: Periodo | null = esPeriodo(elegido.periodo) ? elegido.periodo : null
  const rango = periodo ? rangoDelPeriodo(periodo, elegido.dia, hoy) : null

  return (
    <fieldset className="space-y-1" aria-busy={pendiente || undefined}>
      <legend className="flex items-center gap-2 text-xs font-medium text-texto-suave">
        {etiqueta}
        {pendiente && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-label="Cargando" />}
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`${id}-periodo`}>
          Periodo
        </label>
        <Seleccion
          ref={primero}
          id={`${id}-periodo`}
          className="w-auto"
          value={elegido.periodo}
          onKeyDown={(e) => alTeclear('periodo', e)}
          onBlur={() => alSalir('periodo')}
          onChange={(e) => {
            const p = { periodo: e.target.value, dia: elegido.dia || hoy }
            if (conTeclado.current === 'periodo') setElegido(p)
            else ir(p)
          }}
          data-filtro-periodo
        >
          <option value="">Cualquier fecha</option>
          {PERIODOS.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.etiqueta}
            </option>
          ))}
        </Seleccion>
        {periodo && (
          <>
            <label className="sr-only" htmlFor={`${id}-dia`}>
              Un día del periodo
            </label>
            <Entrada
              id={`${id}-dia`}
              type="date"
              className="w-auto"
              value={leerDia(elegido.dia) ?? hoy}
              min="2000-01-01"
              max="2100-12-31"
              // Solo con un día completo: mientras se escribe a mano, el campo vale «».
              onKeyDown={(e) => alTeclear('dia', e)}
              onBlur={() => alSalir('dia')}
              onChange={(e) => {
                if (!leerDia(e.target.value)) return
                const p = { periodo, dia: e.target.value }
                if (conTeclado.current === 'dia') setElegido(p)
                else ir(p)
              }}
              data-filtro-dia
            />
            <Boton
              type="button"
              variante="fantasma"
              tamano="sm"
              onClick={() => {
                // «Quitar» se va con el filtro: el foco queda en el periodo, no en la página.
                primero.current?.focus()
                ir({ periodo: '', dia: '' })
              }}
              aria-label={`Quitar el filtro de ${etiqueta.toLowerCase()}`}
            >
              <X className="size-4" aria-hidden />
              Quitar
            </Boton>
          </>
        )}
      </div>
      {rango && (
        <p className="text-xs text-texto-suave" data-periodo-del-filtro>
          {rango.etiqueta}
        </p>
      )}
    </fieldset>
  )
}
