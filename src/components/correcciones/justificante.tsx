'use client'

import { useState } from 'react'

import { AreaTexto, Campo } from '@/components/ui/campos'
import { ElegirArchivo } from '@/components/ui/elegir-archivo'
import type { ResultadoAccion } from '@/lib/acciones'
import {
  ACEPTA_JUSTIFICANTE,
  BUCKET_JUSTIFICANTES,
  MAX_JUSTIFICANTE,
  problemaDelJustificante,
  rutaDeJustificante,
} from '@/lib/dominio/correcciones'
import { subirArchivoPrivado } from '@/lib/subida-privada'

/**
 * Lo que toda corrección pide: por qué se corrige y el justificante que lo
 * respalda (el correo, la nota de crédito, la factura correcta, el visto bueno).
 * La OC va sin justificante (`conJustificante={false}`): basta el motivo.
 */
export function CamposDeCorreccion({ id, disabled, conJustificante = true }: { id: string; disabled?: boolean; conJustificante?: boolean }) {
  return (
    <>
      <Campo etiqueta="Por qué se corrige" htmlFor={`correccion-motivo-${id}`} requerido>
        <AreaTexto
          id={`correccion-motivo-${id}`}
          name="motivo"
          required
          minLength={10}
          maxLength={500}
          disabled={disabled}
          placeholder="Por ejemplo: el proveedor confirmó otro precio por correo; el plano final pide 3 mm."
        />
      </Campo>
      {conJustificante && (
        <Campo
          etiqueta="Justificante"
          htmlFor={`correccion-justificante-${id}`}
          requerido
          ayuda="El documento que respalda la corrección. Sin justificante no se corrige."
        >
          <ElegirArchivo id={`correccion-justificante-${id}`} name="justificante" accept={ACEPTA_JUSTIFICANTE} hastaMb={MAX_JUSTIFICANTE / 1024 / 1024} required disabled={disabled} />
        </Campo>
      )}
    </>
  )
}

/**
 * Sube el justificante y después corrige: la acción de servidor recibe solo la
 * ruta, y la base comprueba que el archivo esté subido por quien corrige. El id
 * de la corrección se decide aquí y no cambia entre reintentos, así que un
 * reintento no anota dos veces. Si la corrección no entra, el archivo se retira.
 * Con `conJustificante: false` (la OC) solo corrige.
 */
export function useCorreccion(
  documentoId: string,
  accion: (previo: unknown, datos: FormData) => Promise<ResultadoAccion>,
  { conJustificante = true }: { conJustificante?: boolean } = {},
) {
  const [correccionId, setCorreccionId] = useState(() => crypto.randomUUID())
  async function corregir(_previo: unknown, datos: FormData): Promise<ResultadoAccion> {
    // Sin justificante no hay nada que subir: el mismo id hace que un reintento no anote dos veces.
    if (!conJustificante) {
      datos.delete('justificante')
      datos.set('correccion_id', correccionId)
      return accion(null, datos)
    }
    const archivo = datos.get('justificante')
    const problema = problemaDelJustificante(archivo instanceof File ? archivo : null)
    if (problema || !(archivo instanceof File)) return { ok: false, error: problema ?? 'Adjunta el justificante.' }
    const ruta = rutaDeJustificante(documentoId, correccionId, archivo.type)
    if (!ruta) return { ok: false, error: 'El justificante va en PDF o en foto (JPG, PNG o WEBP).' }
    datos.delete('justificante')
    datos.set('correccion_id', correccionId)
    datos.set('justificante_ruta', ruta)
    datos.set('justificante_nombre', archivo.name.trim().slice(0, 200) || 'justificante')
    return subirArchivoPrivado({
      bucket: BUCKET_JUSTIFICANTES,
      ruta,
      archivo,
      contentType: archivo.type,
      registrar: () => accion(null, datos),
    })
  }
  return { corregir, otra: () => setCorreccionId(crypto.randomUUID()) }
}
