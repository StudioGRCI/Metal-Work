'use client'

import { useState, type ReactNode } from 'react'

import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'

/**
 * Las tareas propias de una OT cuya unidad se lleva por código, plegadas bajo el
 * aviso de dónde reporta el taller. Sale abierta si algo de aquí espera a quien
 * mira (un reporte por aprobar, uno suyo por corregir), y se queda como estaba:
 * al aprobar el último, la cuenta llega a cero y se le cerraba en la cara.
 * El enlace a una tarea (`#actividad-…`, del Dashboard) la abre.
 */
export function TareasSoloDeLaOt({ tareas, algoEspera, children }: { tareas: number; algoEspera: boolean; children: ReactNode }) {
  const [abiertaAlCargar] = useState(algoEspera)
  return (
    <>
      <IrALaTarjetaDelAviso />
      <SeccionDesplegable
        titulo="Tareas solo de esta OT"
        descripcion={tareas === 0
          ? 'Ninguna. Aquí va solo lo que se trabaje en esta orden aparte de su código.'
          : `${tareas === 1 ? '1 tarea' : `${tareas} tareas`} de la orden, con sus reportes. No mueven su avance: lo lleva el código.`}
        abierta={abiertaAlCargar}
      >
        {children}
      </SeccionDesplegable>
    </>
  )
}
