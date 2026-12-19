'use client'

import { Link2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo } from '@/components/ui/campos'
import { PieDeVentana } from '@/components/ui/pie-de-ventana'
import { SeleccionBuscable } from '@/components/ui/seleccion-buscable'
import { Ventana } from '@/components/ui/ventana'
import type { CodigoParaIngreso } from '@/lib/datos/vehiculos'
import { useEnvio } from '@/lib/envio'
import { useEstadoCompartido } from '@/lib/estado-compartido'

import { enlazarVehiculoConSuOt } from './acciones'

/**
 * Lo que dijo la base al enlazar, en una sola región arriba de la lista: la
 * fila deja de estar «por enlazar» y se lleva su botón, y sin esto el enlace
 * pasaba callado.
 */
type Aviso = { texto: string; vez: number } | null
function useAvisoDelEnlace() {
  const [aviso, setAviso] = useEstadoCompartido<Aviso>('vehiculos:enlace', null)
  const avisar = useCallback((texto: string | undefined) => setAviso(texto ? { texto, vez: Date.now() } : null), [setAviso])
  return [aviso, avisar] as const
}

/** Siempre montada: la región que nace ya con su texto no se anuncia. Recibe el cursor, porque el botón se va con la fila. */
export function AvisoDelEnlace() {
  const [aviso] = useAvisoDelEnlace()
  const region = useRef<HTMLParagraphElement>(null)
  const vez = aviso?.vez ?? null
  useEffect(() => {
    if (vez === null) return
    // Dos cuadros: primero la ventana devuelve el cursor a su botón, que ya no está.
    let segundo = 0
    const primero = requestAnimationFrame(() => {
      segundo = requestAnimationFrame(() => {
        region.current?.focus({ preventScroll: true })
        region.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    })
    return () => {
      cancelAnimationFrame(primero)
      cancelAnimationFrame(segundo)
    }
  }, [vez])
  return (
    <p ref={region} role="status" tabIndex={-1} className={aviso ? 'text-sm text-exito outline-none' : 'sr-only'} data-aviso-enlace>
      {aviso && <span key={aviso.vez}>{aviso.texto}</span>}
    </p>
  )
}

/**
 * «Enlazar con su OT» del ingreso que entró a fabricación sin código interno ni
 * OT (regla 14). Administración elige el código; los que calzan con su placa o
 * su chasis van primero. La base enlaza, cierra el pendiente y le avisa a
 * Requerimientos.
 */
export function EnlazarConSuOt({
  id,
  nombre,
  placa,
  chasis,
  codigos,
}: {
  id: string
  /** La placa o el chasis, para el título y el `aria-label`. */
  nombre: string
  placa: string | null
  chasis: string | null
  codigos: CodigoParaIngreso[]
}) {
  const [abierta, setAbierta] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [, avisar] = useAvisoDelEnlace()
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    enlazarVehiculoConSuOt,
    (r) => {
      setAbierta(false)
      avisar(r.mensaje)
    },
    { corrige: true, documento: id },
  )
  // La placa como `normalizar_placa`; el chasis como lo compara la base, solo en mayúsculas y sin espacios a los lados.
  const normal = (v: string | null) => (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const delChasis = (v: string | null) => (v ?? '').trim().toUpperCase()
  const calza = (c: CodigoParaIngreso) =>
    (normal(placa) !== '' && normal(c.placa) === normal(placa)) || (delChasis(chasis) !== '' && delChasis(c.chasis) === delChasis(chasis))
  // Otra placa u otro chasis es otro vehículo: la base lo rechaza, así que no se ofrece.
  const choca = (c: CodigoParaIngreso) =>
    (normal(placa) !== '' && normal(c.placa) !== '' && normal(c.placa) !== normal(placa)) ||
    (delChasis(chasis) !== '' && delChasis(c.chasis) !== '' && delChasis(c.chasis) !== delChasis(chasis))
  // Los que calzan, primero; los que ya tienen un vehículo adentro no se ofrecen: la base los rechaza.
  const libres = codigos.filter((c) => !c.en_planta && !choca(c))
  const ordenados = [...libres.filter(calza), ...libres.filter((c) => !calza(c))]
  const sugeridos = ordenados.filter(calza).length
  return (
    <>
      <Boton
        type="button"
        tamano="sm"
        variante="contorno"
        aria-label={`Enlazar ${nombre} con su OT`}
        ocupado={enviando && !abierta}
        onClick={() => {
          limpiar()
          avisar(undefined)
          setCodigo(sugeridos === 1 ? ordenados[0].codigo_interno : '')
          setAbierta(true)
        }}
        data-enlazar-vehiculo={id}
      >
        {!(enviando && !abierta) && <Link2 aria-hidden className="size-4" />}
        Enlazar con su OT
      </Boton>
      <Ventana
        abierta={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={`Enlazar ${nombre} con su OT`}
        descripcion="Entró a fabricación sin código interno ni OT. Elige su código: el ingreso queda con su OT y sale como los demás, con su avance y Tesorería."
        ancho="md"
      >
        <form onSubmit={alEnviar} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <fieldset disabled={enviando} className="min-w-0 space-y-4">
            <Campo
              etiqueta="Código interno"
              htmlFor={`enlazar-${id}`}
              requerido
              ayuda={
                libres.length === 0
                  ? undefined
                  : sugeridos > 0
                    ? `${sugeridos === 1 ? 'Uno calza' : `${sugeridos} calzan`} con su ${normal(placa) ? 'placa' : 'chasis'} y va${sugeridos === 1 ? '' : 'n'} primero. Solo los códigos con su OT, sin un vehículo en la planta y sin otra placa u otro chasis.`
                    : 'Solo los códigos con su OT, sin un vehículo en la planta y sin otra placa u otro chasis.'
              }
            >
              {libres.length === 0 ? (
                <p id={`enlazar-${id}`} className="text-sm text-texto">
                  Todavía no hay un código con su OT para enlazarlo. Carga primero su OT y vuelve aquí; si su unidad ya tiene esta placa o este
                  chasis en Clientes, el ingreso se enlaza solo.
                </p>
              ) : (
                <SeleccionBuscable
                  id={`enlazar-${id}`}
                  name="codigo_interno"
                  requerido
                  permiteVaciar={false}
                  marcador="Elige el código interno"
                  marcadorBusqueda="Código, OT, cliente o placa…"
                  valor={codigo}
                  onChange={setCodigo}
                  opciones={ordenados.map((c) => ({
                    valor: c.codigo_interno,
                    etiqueta: `${c.codigo_interno} · OT ${c.orden_numero}`,
                    detalle: [calza(c) ? 'Calza con su placa o chasis' : null, c.cliente, c.placa ?? c.chasis].filter(Boolean).join(' · '),
                  }))}
                />
              )}
            </Campo>
          </fieldset>
          <PieDeVentana error={error} enviando={enviando} alCancelar={() => setAbierta(false)} texto="Enlazar" disabled={!codigo} />
        </form>
      </Ventana>
    </>
  )
}
