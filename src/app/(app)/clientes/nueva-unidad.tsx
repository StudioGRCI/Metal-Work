'use client'

import { useRef, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'

import { Boton } from '@/components/ui/boton'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Ventana } from '@/components/ui/ventana'
import { esPlacaRepetida, TIPOS_VEHICULO } from '@/lib/dominio/unidades'
import { nombreDeUnidad } from '@/lib/dominio/unidades'
import { deLaFila, suVentanaSigueAbierta, useCursorAlRechazo, useEnvio } from '@/lib/envio'
import type { Tablas } from '@/types/database'

import { guardarUnidad } from './acciones'

type UnidadEditable = Pick<Tablas<'unidades'>, 'id' | 'cliente_id' | 'tipo_vehiculo' | 'marca' | 'modelo' | 'anio' | 'placa' | 'numero_chasis' | 'numero_motor' | 'color' | 'capacidad_m3' | 'capacidad_toneladas' | 'observaciones'>

export function NuevaUnidad({
  clienteId,
  unidad,
  onCreada,
  alQuedarEnDuda,
  compacta = false,
}: {
  clienteId: string
  unidad?: UnidadEditable
  /**
   * Para los formularios que quieren quedarse con la unidad recién creada.
   * `elegir`: la ventana seguía abierta al entrar. Si la persona la cerró con
   * el alta en camino, la unidad entra igual, pero no se elige (F3 de la
   * crítica, quincuagésima cuarta pasada).
   */
  // La placa puede faltar: quien reciba la unidad recién creada la nombra con
  // nombreDeUnidad(), no dando por hecho que hay matrícula.
  onCreada?: (
    unidad: {
      id: string
      placa: string | null
      codigo_interno?: string | null
      numero_chasis?: string | null
      marca?: string | null
      modelo?: string | null
    },
    como: { elegir: boolean },
  ) => void
  /**
   * El alta volvió sin decir si entró (sin respuesta, o el servidor caído a
   * medio envío): quien guarda la lista de unidades la vuelve a leer y dice
   * junto a su campo que puede haber quedado. La unidad entraba y no estaba en
   * «Unidad», donde la ventana mandaba a buscarla, y sin placa se registraba
   * dos veces (G2 de la crítica, quincuagésima quinta pasada). Corre desde el
   * envío (`alQuedarEnDuda` de `useEnvio`), aunque la ventana se haya
   * cancelado y el cliente cambiado: quien escucha mira de qué cliente era.
   */
  alQuedarEnDuda?: () => void
  compacta?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  // El diálogo se cierra solo cuando el guardado sale bien. Sin quien escuche
  // la unidad nueva, es un alta suelta: se repinta la lista de atrás.
  const { alEnviar, enviando, error, limpiar } = useEnvio(
    guardarUnidad,
    (r, desde) => {
      const elegir = suVentanaSigueAbierta(desde)
      setAbierto(false)
      if (r.datos) onCreada?.(r.datos, { elegir })
    },
    // Con `unidad` corrige la que la ficha muestra: se cierra con la ficha ya
    // al día (`corrige`). El alta se cierra al contestar.
    {
      refrescar: !onCreada,
      corrige: Boolean(unidad),
      alQuedarEnDuda: unidad ? undefined : alQuedarEnDuda,
      ...(unidad ? deLaFila(unidad.id, `la corrección de la unidad «${nombreDeUnidad(unidad)}»`) : {}),
    },
  )
  // La placa que el cliente ya tiene es de su campo: lo marca y el cursor va
  // ahí, con dónde está la que ya existe. Abajo mandaba a buscarla en la ficha,
  // y en la orden nueva estaba en «Unidad», detrás de la ventana (D5 de
  // diseño, cuadragésima cuarta pasada).
  const campoPlaca = useRef<HTMLInputElement>(null)
  const errorPlaca = esPlacaRepetida(error)
    ? `${error}${unidad || / desactivada/.test(error ?? '') ? '' : onCreada ? ' Elígela en «Unidad», detrás de esta ventana.' : ' Está en sus unidades, detrás de esta ventana.'}`
    : null
  useCursorAlRechazo(enviando, error, () => (errorPlaca ? campoPlaca.current : null))

  function abrir() {
    limpiar()
    setAbierto(true)
  }

  return (
    <>
      <Boton
        type="button"
        variante={compacta ? 'contorno' : 'secundario'}
        tamano="sm"
        aria-label={unidad ? `Editar ${unidad.marca} ${unidad.modelo}` : 'Nueva unidad'}
        onClick={abrir}
      >
        {/* Con unidad es corregir la que ya está: decía «Nueva» y abría «Editar». */}
        {unidad ? <Pencil aria-hidden className="size-3.5" /> : <Plus aria-hidden className="size-3.5" />}
        {unidad ? 'Editar' : compacta ? 'Nueva' : 'Agregar unidad'}
      </Boton>

      {/* La `Ventana` del sistema pone el portal —el formulario de adentro no
          puede quedar anidado en el que abrió el cuadro—, el título, Escape, el
          foco y, sobre todo, NO cierra al tocar el fondo: ese roce con el pulgar
          era el que borraba la placa, el chasis y las capacidades ya escritas. */}
      <Ventana
        abierta={abierto}
        alCerrar={() => setAbierto(false)}
        titulo={unidad ? `Editar ${unidad.marca} ${unidad.modelo}` : 'Nueva unidad'}
        descripcion="Los datos del vehículo sobre el que se ejecutará el trabajo."
        ancho="lg"
      >
        <form onSubmit={alEnviar} className="grid items-start gap-4 sm:grid-cols-3">
          <input type="hidden" name="cliente_id" value={clienteId} />
          {unidad && <input type="hidden" name="id" value={unidad.id} />}

          {/* Esta ficha describe el chasis que trae el cliente y nada más. La
              carrocería NO va acá: es lo que Metal Work va a fabricar y se
              decide en la cotización, que es donde el vendedor la elige y donde
              puede cambiar. Ponerla en la unidad obligaba a decidirla antes de
              cotizar y dejaba dos sitios diciendo qué se construye.

              El orden es el de la rejilla, y no el que fueron pidiendo los
              cambios: primero los cuatro obligatorios —tipo, marca, modelo y
              año—, que llenan la primera fila y el arranque de la segunda;
              después lo que puede faltar. Antes quedaban repartidos con la placa
              en medio, y la segunda fila terminaba en un hueco.

              La placa va con los opcionales porque muchas veces todavía no
              existe: el chasis llega sin matricular, y encabezar el formulario
              con un campo que a menudo se deja vacío hacía empezar en falso. */}
          <Campo etiqueta="Tipo de vehículo" htmlFor="nu-tipo_vehiculo" requerido>
            <Seleccion
              id="nu-tipo_vehiculo"
              name="tipo_vehiculo"
              defaultValue={unidad?.tipo_vehiculo ?? 'VOLQUETE'}
              autoFocus
              required
            >
              {TIPOS_VEHICULO.map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </Seleccion>
          </Campo>

          {/* Los tres son obligatorios: una unidad sin marca, modelo ni año no
              puede estar en el catálogo. Sin ellos la ficha de la cotización
              sale con rayas y el taller no sabe sobre qué chasis fabrica. */}
          <Campo etiqueta="Marca" htmlFor="nu-marca" requerido>
            <Entrada id="nu-marca" name="marca" autoComplete="off" placeholder="VOLVO" defaultValue={unidad?.marca ?? ''} required />
          </Campo>

          <Campo etiqueta="Modelo" htmlFor="nu-modelo" requerido>
            <Entrada
              id="nu-modelo"
              name="modelo"
              autoComplete="off"
              placeholder="FMX 440"
              defaultValue={unidad?.modelo ?? ''}
              required
            />
          </Campo>

          <Campo etiqueta="Año" htmlFor="nu-anio" requerido>
            <Entrada
              id="nu-anio"
              name="anio"
              type="number"
              inputMode="numeric"
              min={1950}
              max={2100}
              placeholder="2024"
              defaultValue={unidad?.anio ?? undefined}
              className="tabular"
              required
            />
          </Campo>

          <Campo
            etiqueta="Placa"
            htmlFor="nu-placa"
            ayuda="Déjala vacía si el chasis todavía no está matriculado: la unidad se nombra sola con el chasis o el código interno hasta que tenga placa."
            error={errorPlaca ?? undefined}
          >
            {/* La placa se escribe en mayúsculas y nunca la sabe el
                navegador: sin esto el teclado del teléfono la empieza en
                minúscula y el corrector la "arregla". Teclado normal, que la
                placa peruana lleva letras. */}
            <Entrada
              ref={campoPlaca}
              id="nu-placa"
              name="placa"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="V2G-841"
              defaultValue={unidad?.placa ?? ''}
              className="tabular uppercase"
            />
          </Campo>

          <Campo etiqueta="Color" htmlFor="nu-color">
            <Entrada id="nu-color" name="color" autoComplete="off" placeholder="Blanco" defaultValue={unidad?.color ?? ''} />
          </Campo>

          <Campo etiqueta="N.º de motor" htmlFor="nu-numero_motor">
            <Entrada id="nu-numero_motor" name="numero_motor" autoComplete="off" defaultValue={unidad?.numero_motor ?? ''} />
          </Campo>
          <Campo etiqueta="Capacidad (m³)" htmlFor="nu-capacidad_m3">
            <Entrada id="nu-capacidad_m3" name="capacidad_m3" inputMode="decimal" defaultValue={unidad?.capacidad_m3 ?? ''} />
          </Campo>
          <Campo etiqueta="Capacidad (t)" htmlFor="nu-capacidad_toneladas">
            <Entrada id="nu-capacidad_toneladas" name="capacidad_toneladas" inputMode="decimal" defaultValue={unidad?.capacidad_toneladas ?? ''} />
          </Campo>

          {/* Los dos largos, uno por fila y de lado a lado. El chasis es el dato
              más largo del formulario —diecisiete caracteres que se copian de la
              tarjeta— y estaba en dos columnas con el color al costado, que es
              una palabra. */}
          <Campo etiqueta="N.º de chasis" htmlFor="nu-numero_chasis" className="sm:col-span-3">
            <Entrada
              id="nu-numero_chasis"
              name="numero_chasis"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="9BM958344MB123456"
              defaultValue={unidad?.numero_chasis ?? ''}
              className="font-mono text-xs uppercase"
            />
          </Campo>

          <Campo etiqueta="Observaciones" htmlFor="nu-observaciones" className="sm:col-span-3">
            <AreaTexto id="nu-observaciones" name="observaciones" rows={2} defaultValue={unidad?.observaciones ?? ''} />
          </Campo>

          {error && !errorPlaca && (
            <p role="alert" className="rounded-[var(--radius-base)] bg-peligro-suave px-3 py-2 text-xs text-peligro sm:col-span-3">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 sm:col-span-3">
            {/* Apagado solo al corregir (`corrige`): el alta se cancela en vuelo, como siempre. */}
            <Boton type="button" variante="fantasma" tamano="sm" disabled={enviando && Boolean(unidad)} onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" tamano="sm" cargando={enviando}>
              {unidad ? 'Guardar cambios' : 'Registrar unidad'}
            </Boton>
          </div>
        </form>
      </Ventana>
    </>
  )
}
