'use client'

import { useRef, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { yaEntroLaPrimeraVez } from '@/lib/acciones'
import { useEnvio } from '@/lib/envio'

import { crearSubfamilia } from './acciones'

/**
 * Una subfamilia nueva en la familia que se mira: Almacén separa, por ejemplo,
 * las llantas de los aros. El nombre queda en MAYÚSCULAS y no se repite en la
 * familia; la base lo dice si ya existe.
 */
export function SubfamiliaNueva({ familiaId, familia }: { familiaId: string; familia: string }) {
  // El id nace al enviar, no al pintar (el servidor daría otro y no calzaría al
  // hidratar), y se repite si se vuelve a enviar sin respuesta: la base devuelve
  // la que ya quedó en vez de crear otra.
  const id = useRef<string | null>(null)
  const campoId = useRef<HTMLInputElement>(null)
  const [nombre, setNombre] = useState('')
  const { alEnviar, enviando, error, resultado } = useEnvio(crearSubfamilia, () => {
    id.current = null
    setNombre('')
  })
  return (
    <form
      onSubmit={(e) => {
        // Tras «ya quedó la primera vez», lo que se envíe ahora es otra subfamilia.
        if (yaEntroLaPrimeraVez(error)) id.current = null
        id.current ??= crypto.randomUUID()
        if (campoId.current) campoId.current.value = id.current
        alEnviar(e)
      }}
      className="flex flex-wrap items-end gap-2"
      data-subfamilia-nueva=""
    >
      <input ref={campoId} type="hidden" name="id" defaultValue="" />
      <input type="hidden" name="familia" value={familiaId} />
      <Campo etiqueta={`Nueva subfamilia de ${familia}`} htmlFor="subfamilia-nueva" className="min-w-0 flex-1 sm:max-w-80">
        <Entrada id="subfamilia-nueva" name="nombre" required minLength={2} maxLength={60} value={nombre}
          onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: LLANTAS" className="uppercase" />
      </Campo>
      <Boton type="submit" variante="contorno" cargando={enviando}>Crear</Boton>
      {error && <p role="alert" className="basis-full text-sm text-peligro">{error}</p>}
      <p role="status" className={resultado?.ok ? 'basis-full text-sm text-exito' : 'sr-only'}>{resultado?.ok ? resultado.mensaje : ''}</p>
    </form>
  )
}
