'use client'

import { Loader2, X } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'

import { Boton } from '@/components/ui/boton'
import { Seleccion } from '@/components/ui/campos'
import { filtroDeFecha } from '@/lib/dominio/periodo'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre']

/** Lo que dice la URL («2026», «2026-03» o «2026-03-15»), en sus tres partes. */
function partesDeLaFecha(valor: string | null | undefined): { anio: string; mes: string; dia: string } {
  const { anio, mes, dia } = filtroDeFecha(valor)
  return { anio, mes, dia }
}

/**
 * Filtrar una lista por año, mes o día de una fecha (el ingreso del
 * trabajador, pedido 32 de Administración): tres listas, cada una opcional
 * después del año. Al elegir, navega con lo demás de la URL puesto; el valor
 * viaja como «2026», «2026-03» o «2026-03-15» en `clave`.
 */
export function FiltroDeFecha({
  ruta,
  clave,
  etiqueta,
  anios,
  conDia = true,
  obligatorio = null,
}: {
  ruta: string
  clave: string
  etiqueta: string
  anios: number[]
  /** Sin la lista del día: un periodo de un mes o un año (los indicadores). */
  conDia?: boolean
  /** Lo que vale sin nada en la URL («2026-12»): no ofrece «Todo año» ni «Quitar». */
  obligatorio?: string | null
}) {
  const router = useRouter()
  const params = useSearchParams()
  const [pendiente, iniciar] = useTransition()
  const id = useId()
  const primero = useRef<HTMLSelectElement>(null)
  const enLaUrl = params.get(clave) ?? obligatorio ?? ''
  const actual = partesDeLaFecha(enLaUrl)
  const [elegido, setElegido] = useState(actual)
  const [vigente, setVigente] = useState(enLaUrl)
  // Si la URL cambió por otro lado (Atrás, otro filtro), las listas la siguen.
  if (enLaUrl !== vigente) {
    setVigente(enLaUrl)
    setElegido(actual)
  }

  function ir(p: { anio: string; mes: string; dia: string }) {
    setElegido(p)
    const valor = p.anio ? [p.anio, p.mes, p.mes ? p.dia : ''].filter(Boolean).join('-') : ''
    const query = new URLSearchParams(window.location.search)
    if (valor) query.set(clave, valor)
    else query.delete(clave)
    query.delete('pagina')
    const resto = query.toString()
    iniciar(() => router.replace(resto ? `${ruta}?${resto}` : ruta))
  }

  const diasDelMes = elegido.anio && elegido.mes ? new Date(Date.UTC(Number(elegido.anio), Number(elegido.mes), 0)).getUTCDate() : 31

  return (
    <fieldset className="space-y-1" aria-busy={pendiente || undefined}>
      <legend className="flex items-center gap-2 text-xs font-medium text-texto-suave">
        {etiqueta}
        {pendiente && <Loader2 className="size-3.5 animate-spin" aria-label="Cargando" />}
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`${id}-anio`}>
          Año
        </label>
        <Seleccion
          ref={primero}
          id={`${id}-anio`}
          className="w-auto"
          value={elegido.anio}
          onChange={(e) => ir({ anio: e.target.value, mes: e.target.value ? elegido.mes : '', dia: e.target.value ? elegido.dia : '' })}
        >
          {!obligatorio && <option value="">Todos los años</option>}
          {anios.map((a) => (
            <option key={a} value={String(a)}>
              {a}
            </option>
          ))}
        </Seleccion>
        <label className="sr-only" htmlFor={`${id}-mes`}>
          Mes
        </label>
        <Seleccion
          id={`${id}-mes`}
          className="w-auto"
          value={elegido.mes}
          disabled={!elegido.anio}
          onChange={(e) => ir({ ...elegido, mes: e.target.value, dia: e.target.value ? elegido.dia : '' })}
        >
          <option value="">Todo el año</option>
          {MESES.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, '0')}>
              {m}
            </option>
          ))}
        </Seleccion>
        {conDia && (
          <>
            <label className="sr-only" htmlFor={`${id}-dia`}>
              Día
            </label>
            <Seleccion
              id={`${id}-dia`}
              className="w-auto"
              value={elegido.dia}
              disabled={!elegido.mes}
              onChange={(e) => ir({ ...elegido, dia: e.target.value })}
            >
              <option value="">Todo el mes</option>
              {Array.from({ length: diasDelMes }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => (
                <option key={d} value={d}>
                  {Number(d)}
                </option>
              ))}
            </Seleccion>
          </>
        )}
        {elegido.anio && !obligatorio && (
          <Boton
            type="button"
            variante="fantasma"
            tamano="sm"
            onClick={() => {
              // «Quitar» se va con el filtro: el foco queda en la primera lista, no en la página.
              primero.current?.focus()
              ir({ anio: '', mes: '', dia: '' })
            }}
            aria-label={`Quitar el filtro de ${etiqueta.toLowerCase()}`}
          >
            <X className="size-4" aria-hidden />
            Quitar
          </Boton>
        )}
      </div>
    </fieldset>
  )
}
