'use client'

import { Check, Minus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Boton } from '@/components/ui/boton'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { Progreso } from '@/components/ui/progreso'
import { AreaTexto, Campo, Entrada, Seleccion } from '@/components/ui/campos'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { ConfirmarAccion } from '@/components/ui/ventana'
import { DetalleEnTelefono, SinDatos } from '@/components/ui/tabla'
import type { ResultadoAccion } from '@/lib/acciones'
import type { AccesorioOT, PasoVerificacion, RepuestoOT } from '@/lib/datos/ficha-ot'
import { deLaFila, useAccion, useEnvio } from '@/lib/envio'
import { cantidad as formatearCantidad, etiquetasDePuesto, fecha, puesto } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  agregarVerificacion,
  agregarAccesorioOT,
  agregarRepuesto,
  anotarVerificacion,
  guardarFichaFisica,
  marcarAccesorio,
  marcarVerificacion,
  quitarAccesorioOT,
  quitarRepuesto,
} from './acciones-ficha'

export type FichaFisica = {
  largo_m: number | null
  ancho_m: number | null
  alto_m: number | null
  capacidad_carga: string | null
  ruedas: string | null
  tipo_llantas: string | null
  cantidad_ejes: number | null
  tipo_suspension: string | null
  colores: string | null
  caracteristicas_especiales: string | null
  correo_contacto: string | null
  encargado_produccion_id: string | null
}

type Persona = { id: string; puesto: string | null; correo: string | null }

function Aviso({
  resultado,
}: {
  resultado: { ok?: boolean; error?: string; mensaje?: string } | null
}) {
  if (!resultado?.mensaje && resultado?.ok !== false) return null
  const malo = resultado.ok === false

  return (
    <p
      role={malo ? 'alert' : 'status'}
      className={cn(
        'rounded-[var(--radius-base)] px-3 py-2 text-xs',
        malo ? 'bg-peligro-suave text-peligro' : 'bg-exito-suave text-exito',
      )}
    >
      {malo ? resultado.error : resultado.mensaje}
    </p>
  )
}

/**
 * La orden de trabajo tal como la llena el taller.
 *
 * En el formato de papel esto son cuatro secciones: las medidas de la unidad,
 * los accesorios con su visto bueno uno por uno, los repuestos, y la lista de
 * verificación con sus dos pasadas. Se llenan con lapicero mientras la unidad
 * está en planta, así que acá tienen que poder marcarse de a uno y sin abrir
 * un formulario cada vez.
 */
export function FichaTaller({
  ordenId,
  ficha,
  accesorios,
  repuestos,
  verificaciones,
  personal,
  puedeEditar,
  puedeEscribirOrden,
  puedeArmar,
  rolVerificacion,
  puedeCrearVerificacion,
  accesoriosDeLaFicha = false,
  cambiarAccesorios,
}: {
  ordenId: string
  ficha: FichaFisica
  accesorios: AccesorioOT[]
  repuestos: RepuestoOT[]
  verificaciones: PasoVerificacion[]
  personal: Persona[]
  /** Marcar el V°B° y anotar la verificación: taller y calidad. */
  puedeEditar: boolean
  /** Escribir sobre la orden misma -medidas, colores, encargado-. */
  puedeEscribirOrden: boolean
  /** Poner y quitar líneas de la ficha: lo arma el taller. */
  puedeArmar: boolean
  rolVerificacion: 'PRD' | 'MTZ' | null
  puedeCrearVerificacion: boolean
  /**
   * La OT se emitió en el sistema: sus accesorios salen de su ficha y se
   * cambian solo en la OT, con «Corregir la ficha» mientras el taller no
   * empiece o con «Cambiar accesorios» cuando ya empezó (la base no acepta otra
   * puerta, migraciones 20261218100000 y 20261229100000). El visto bueno sigue aquí.
   */
  accesoriosDeLaFicha?: boolean
  /** Adónde va «Cambiar accesorios»: para Administración, con el taller ya empezado y la OT abierta. */
  cambiarAccesorios?: string
}) {
  const sinArmar = accesorios.length === 0 && verificaciones.length === 0

  return (
    <div className="space-y-4">
      {/* Cada sección con el permiso que su tabla honra de verdad: si la
          pantalla ofrece más de lo que la base acepta, el botón responde que
          sí y no guarda nada. */}
      <Medidas ordenId={ordenId} ficha={ficha} personal={personal} puedeEditar={puedeEscribirOrden} />

      <Verificacion
        ordenId={ordenId}
        pasos={verificaciones}
        puedeEditar={puedeEditar}
        sinArmar={sinArmar}
        rolVerificacion={rolVerificacion}
        puedeCrear={puedeCrearVerificacion}
      />

      <Accesorios
        ordenId={ordenId}
        accesorios={accesorios}
        puedeEditar={puedeEditar}
        puedeArmar={puedeArmar && !accesoriosDeLaFicha}
        deLaFicha={accesoriosDeLaFicha}
        cambiarAccesorios={cambiarAccesorios}
      />

      <Repuestos ordenId={ordenId} repuestos={repuestos} puedeEditar={puedeArmar} />
    </div>
  )
}

function Medidas({
  ordenId,
  ficha,
  personal,
  puedeEditar,
}: {
  ordenId: string
  ficha: FichaFisica
  personal: Persona[]
  puedeEditar: boolean
}) {
  // Con `useEnvio` un rechazo de la base deja las medidas como se escribieron;
  // antes el formulario volvía a los valores guardados y había que reescribir.
  const { alEnviar, enviando, resultado } = useEnvio(guardarFichaFisica)

  if (!puedeEditar) {
    const encargado = personal.find((p) => p.id === ficha.encargado_produccion_id)
    return (
      <Tarjeta>
        <TarjetaCabecera titulo="Medidas, colores y características especiales" />
        <TarjetaCuerpo className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <Dato titulo="Largo" valor={ficha.largo_m ? `${ficha.largo_m} m` : null} />
          <Dato titulo="Ancho" valor={ficha.ancho_m ? `${ficha.ancho_m} m` : null} />
          <Dato titulo="Alto" valor={ficha.alto_m ? `${ficha.alto_m} m` : null} />
          <Dato titulo="Capacidad de carga" valor={ficha.capacidad_carga} />
          <Dato titulo="Ruedas" valor={ficha.ruedas} />
          <Dato titulo="Tipo de llantas" valor={ficha.tipo_llantas} />
          <Dato titulo="Cantidad de ejes" valor={ficha.cantidad_ejes} />
          <Dato titulo="Tipo de suspensión" valor={ficha.tipo_suspension} />
          <Dato
            titulo="Encargado de producción"
            valor={encargado ? (etiquetasDePuesto(personal).get(encargado.id) ?? puesto(encargado)) : null}
          />
          <Dato titulo="Colores" valor={ficha.colores} />
          <Dato titulo="Correo de contacto" valor={ficha.correo_contacto} />
          {ficha.caracteristicas_especiales && (
            <p className="text-xs whitespace-pre-wrap text-texto-suave sm:col-span-3">
              {ficha.caracteristicas_especiales}
            </p>
          )}
        </TarjetaCuerpo>
      </Tarjeta>
    )
  }

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Medidas, colores y características especiales"
        ayuda="Lo que el taller necesita tener a la vista para fabricar la unidad."
      />
      <TarjetaCuerpo>
        <form onSubmit={alEnviar} className="space-y-3">
          <input type="hidden" name="orden_id" value={ordenId} />

          {/* Las medidas se toman en planta con el teléfono en la mano:
              `inputMode` decimal abre el teclado de números con punto en vez
              del alfabético, que obliga a cambiar de teclado por cada cifra. */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo etiqueta="Largo" htmlFor="largo_m" ayuda="Metros">
              <Entrada id="largo_m" name="largo_m" type="number" inputMode="decimal" step="0.01" defaultValue={ficha.largo_m ?? ''} />
            </Campo>
            <Campo etiqueta="Ancho" htmlFor="ancho_m" ayuda="Metros">
              <Entrada id="ancho_m" name="ancho_m" type="number" inputMode="decimal" step="0.01" defaultValue={ficha.ancho_m ?? ''} />
            </Campo>
            <Campo etiqueta="Alto" htmlFor="alto_m" ayuda="Metros">
              <Entrada id="alto_m" name="alto_m" type="number" inputMode="decimal" step="0.01" defaultValue={ficha.alto_m ?? ''} />
            </Campo>
            <Campo etiqueta="Capacidad de carga" htmlFor="capacidad_carga" ayuda="Como va en la OT">
              <Entrada
                id="capacidad_carga"
                name="capacidad_carga"
                defaultValue={ficha.capacidad_carga ?? ''}
                placeholder="37 TN"
              />
            </Campo>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo etiqueta="Ruedas" htmlFor="ruedas">
              <Entrada id="ruedas" name="ruedas" defaultValue={ficha.ruedas ?? ''} placeholder="12 ruedas" />
            </Campo>
            <Campo etiqueta="Tipo de llantas" htmlFor="tipo_llantas">
              <Entrada
                id="tipo_llantas"
                name="tipo_llantas"
                defaultValue={ficha.tipo_llantas ?? ''}
                placeholder="295/80 R22.5"
              />
            </Campo>
            <Campo etiqueta="Cantidad de ejes" htmlFor="cantidad_ejes">
              <Entrada
                id="cantidad_ejes"
                name="cantidad_ejes"
                type="number"
                inputMode="numeric"
                min="1"
                max="8"
                defaultValue={ficha.cantidad_ejes ?? ''}
              />
            </Campo>
            <Campo etiqueta="Tipo de suspensión" htmlFor="tipo_suspension">
              <Entrada
                id="tipo_suspension"
                name="tipo_suspension"
                defaultValue={ficha.tipo_suspension ?? ''}
                placeholder="Neumática"
              />
            </Campo>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Campo etiqueta="Colores" htmlFor="colores">
              <Entrada id="colores" name="colores" defaultValue={ficha.colores ?? ''} placeholder="Blanco / rojo" />
            </Campo>
            <Campo
              etiqueta="Encargado de producción"
              htmlFor="encargado_produccion_id"
              ayuda="Quien la lleva en planta"
            >
              <Seleccion
                id="encargado_produccion_id"
                name="encargado_produccion_id"
                defaultValue={ficha.encargado_produccion_id ?? ''}
              >
                <option value="">Sin asignar</option>
                {[...etiquetasDePuesto(personal)].map(([id, etiqueta]) => (
                  <option key={id} value={id}>
                    {etiqueta}
                  </option>
                ))}
              </Seleccion>
            </Campo>
            <Campo etiqueta="Correo de contacto" htmlFor="correo_contacto" ayuda="A dónde se avisa el avance">
              {/* Sin autocompletar: es el correo del cliente, y el navegador
                  ofrece aquí el de quien tiene la sesión abierta. Ese correo
                  mal puesto se descubre cuando el aviso de avance no llega. */}
              <Entrada
                id="correo_contacto"
                name="correo_contacto"
                type="email"
                autoComplete="off"
                inputMode="email"
                defaultValue={ficha.correo_contacto ?? ''}
              />
            </Campo>
          </div>

          <Campo etiqueta="Características especiales" htmlFor="caracteristicas_especiales">
            <AreaTexto
              id="caracteristicas_especiales"
              name="caracteristicas_especiales"
              rows={3}
              defaultValue={ficha.caracteristicas_especiales ?? ''}
              placeholder="Lo que esta unidad tiene y las demás no."
            />
          </Campo>

          {/* «Guardar» a secas no basta: en esta pantalla hay cuatro cosas
              guardables y ninguna guarda a las otras. */}
          <div className="flex items-center justify-between gap-3">
            <Aviso resultado={resultado} />
            <Boton type="submit" cargando={enviando}>
              Guardar medidas
            </Boton>
          </div>
        </form>
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

export function Verificacion({
  ordenId,
  pasos,
  puedeEditar,
  sinArmar,
  rolVerificacion,
  puedeCrear,
}: {
  ordenId: string
  pasos: PasoVerificacion[]
  puedeEditar: boolean
  sinArmar: boolean
  rolVerificacion: 'PRD' | 'MTZ' | null
  puedeCrear: boolean
}) {
  const [anotando, setAnotando] = useState<string | null>(null)
  // Mientras una nota se guarda, las demás no se abren: abrir otra desmontaba
  // la que iba en camino y su «Guardado» o su rechazo no salía en ninguna fila
  // (H2 de funcionalidad, quincuagésima tercera pasada).
  const [guardando, setGuardando] = useState(false)
  const { alEnviar, enviando, error: errorCrear } = useEnvio(agregarVerificacion)

  const hechos = pasos.filter((p) => p.avance_1 && p.avance_2).length
  const suya = VISTOS.find((v) => v.rol === rolVerificacion)
  const avance = pasos.length ? Math.round((hechos / pasos.length) * 100) : 0

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Verificación y funcionamiento"
        descripcion={
          pasos.length
            ? suya
              ? `${pasos.filter((p) => vistoDe(p, suya.avance).marcado).length} de ${pasos.length} con tu V°B° · ${hechos} con ambos vistos buenos.`
              : `${hechos} de ${pasos.length} pasos con ambos vistos buenos.`
            : 'Administración crea los pasos de verificación de esta orden.'
        }
      />
      <TarjetaCuerpo className="space-y-3">
        {pasos.length > 0 && <Progreso valor={avance} mostrarValor />}

        {puedeCrear && (
          <form onSubmit={alEnviar} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="orden_id" value={ordenId} />
            <Campo etiqueta="Nuevo paso de verificación" htmlFor="nueva-verificacion" className="min-w-60 flex-1">
              <Entrada id="nueva-verificacion" name="descripcion" required minLength={3} maxLength={300} placeholder="Qué debe verificar Supervisión" />
            </Campo>
            <Boton type="submit" cargando={enviando}>Agregar paso</Boton>
            {errorCrear && <p role="alert" className="w-full text-xs text-peligro">{errorCrear}</p>}
          </form>
        )}

        {pasos.length === 0 ? (
          <p className="py-6 text-center text-sm text-texto-suave">
            {sinArmar
              ? 'Administración todavía no agregó pasos a esta orden.'
              : 'Administración todavía no agregó pasos de verificación.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-borde bg-superficie-2">
                <tr>
                  <th className="w-10 px-2 py-2 text-right text-xs font-semibold text-texto-suave uppercase">
                    N.º
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-texto-suave uppercase">
                    Descripción
                  </th>
                  {/* En el teléfono va solo la columna que marca quien mira: con las
                      dos, a la descripción le quedaban 124 px y la primera casilla
                      que encontraba Maestranza era la de Producción. */}
                  {VISTOS.map((v) => (
                    <th
                      key={v.avance}
                      className={cn(
                        'w-20 px-1 py-2 text-center text-xs font-semibold text-texto-suave sm:w-40 sm:px-2 sm:uppercase',
                        rolVerificacion !== v.rol && 'hidden sm:table-cell',
                      )}
                    >
                      <span className="sm:hidden">Tu V°B°</span>
                      <span className="hidden sm:inline">Supervisión de {v.area}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pasos.map((paso) => (
                  <tr key={paso.id} className="border-b border-borde align-top last:border-0">
                    <td className="tabular px-2 py-2 text-right text-texto-suave">{paso.numero}</td>
                    <td className="px-3 py-2">
                      {/* Tachado solo con los dos V°B°: con uno, el otro supervisor se lo saltaba. */}
                      <span className={cn('text-texto', paso.avance_1 && paso.avance_2 && 'text-texto-suave line-through')}>
                        {paso.descripcion}
                      </span>
                      {paso.observaciones && (
                        <p className="mt-0.5 text-xs text-aviso">{paso.observaciones}</p>
                      )}
                      <DetalleEnTelefono className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 space-y-0 text-xs text-texto-suave">
                        {/* El propio también baja cuando ya está dado: quién y cuándo, bajo la
                            casilla, eran cuatro renglones de 80 px. */}
                        {VISTOS.filter((v) => v.rol !== rolVerificacion || vistoDe(paso, v.avance).marcado).map((v) => (
                          <p key={v.avance}>
                            {v.area}: <EstadoDelVisto paso={paso} avance={v.avance} />
                          </p>
                        ))}
                      </DetalleEnTelefono>
                      {puedeEditar &&
                        (anotando === paso.id ? (
                          // Cierra solo su propia nota: con la página poniéndose
                          // al día, otra pudo abrirse mientras tanto.
                          <NotaPaso
                            ordenId={ordenId}
                            paso={paso}
                            alCambiarEnvio={setGuardando}
                            alCerrar={() => setAnotando((a) => (a === paso.id ? null : a))}
                          />
                        ) : (
                          // Once píxeles de letra no son un blanco para el dedo:
                          // en el teléfono el enlace ocupa 44 px de alto.
                          <button
                            type="button"
                            disabled={guardando}
                            onClick={() => setAnotando(paso.id)}
                            className="mt-1 inline-flex min-h-11 items-center text-xs text-texto-tenue hover:text-acento disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-texto-tenue sm:min-h-0"
                          >
                            {paso.observaciones ? 'Editar observación' : 'Anotar observación'}
                          </button>
                        ))}
                    </td>
                    {VISTOS.map((v) => (
                      <Casilla key={v.avance} ordenId={ordenId} paso={paso} visto={v} suya={rolVerificacion === v.rol} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

/**
 * La nota de un paso, con su propio envío: se cierra cuando la base la guardó
 * y, si la rechaza, el error sale en la misma fila y el texto se queda. Antes
 * se cerraba al enviar y el error aparecía al pie de la tarjeta, sin decir de
 * qué paso era.
 */
function NotaPaso({
  ordenId,
  paso,
  alCambiarEnvio,
  alCerrar,
}: {
  ordenId: string
  paso: PasoVerificacion
  alCambiarEnvio: (enviando: boolean) => void
  alCerrar: () => void
}) {
  // Corrige la nota que la fila muestra: se cierra con la fila ya al día
  // (`corrige`) y, mientras tanto, «Cerrar» no deja la nota de antes a la vista.
  const { alEnviar, enviando, error } = useEnvio(anotarVerificacion, alCerrar, { documento: paso.id, corrige: true })
  useEffect(() => {
    if (!enviando) return
    alCambiarEnvio(true)
    return () => alCambiarEnvio(false)
  }, [enviando, alCambiarEnvio])

  return (
    <form onSubmit={alEnviar} className="mt-1 space-y-1">
      {/* Apilado en el teléfono: la celda mide unos 170 px y en una sola línea
          la entrada se aplastaba. Y sin `text-xs` ahí: 12 px hacen que Safari
          acerque la pantalla en cada foco. */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="hidden" name="id" value={paso.id} />
        <input type="hidden" name="orden_id" value={ordenId} />
        <Entrada
          name="observaciones"
          defaultValue={paso.observaciones ?? ''}
          placeholder="Qué quedó pendiente"
          autoFocus
          className="sm:text-xs"
        />
        <Boton type="submit" tamano="sm" cargando={enviando}>
          Guardar nota
        </Boton>
        <Boton type="button" variante="fantasma" tamano="sm" disabled={enviando} onClick={alCerrar}>
          Cerrar
        </Boton>
      </div>
      {error && (
        <p role="alert" className="text-xs text-peligro">
          {error}
        </p>
      )}
    </form>
  )
}

/** Los dos vistos buenos de cada paso, en el orden del formato. */
const VISTOS = [
  { avance: '1', rol: 'PRD', area: 'Producción' },
  { avance: '2', rol: 'MTZ', area: 'Maestranza' },
] as const

/** Lo que la base guarda del visto de un área en un paso. */
const vistoDe = (paso: PasoVerificacion, avance: '1' | '2') =>
  avance === '1'
    ? { marcado: paso.avance_1, cuando: paso.avance_1_en, por: paso.avance_1_por, actor: paso.jefe_produccion }
    : { marcado: paso.avance_2, cuando: paso.avance_2_en, por: paso.avance_2_por, actor: paso.jefe_taller }

/** Quién dio el visto y cuándo, o «falta»: para quien lo consulta y no lo marca. */
function EstadoDelVisto({ paso, avance, enCelda = false }: { paso: PasoVerificacion; avance: '1' | '2'; enCelda?: boolean }) {
  const { marcado, cuando, actor } = vistoDe(paso, avance)
  if (!marcado) return <span className="text-texto-suave">{enCelda ? 'Falta' : 'falta'}</span>
  return (
    <span className="text-exito">
      <Check aria-hidden className="mr-0.5 inline size-3.5 align-text-bottom" />
      {quienYCuando(actor, cuando)}
    </span>
  )
}

const quienYCuando = (actor: { puesto: string | null } | null, cuando: string | null) =>
  `${actor ? puesto(actor) : 'Registro anterior · autor sin identificar'}${cuando ? ` · ${fecha(cuando)}` : ''}`

/**
 * El visto de un área en un paso. La casilla sale solo a quien la marca; a los
 * demás, el texto: treinta y seis botones apagados se leían como algo por tocar.
 */
function Casilla({
  ordenId,
  paso,
  visto,
  suya,
}: {
  ordenId: string
  paso: PasoVerificacion
  visto: (typeof VISTOS)[number]
  /** Es la columna del área de quien mira. */
  suya: boolean
}) {
  const { marcado, cuando, por, actor } = vistoDe(paso, visto.avance)
  // El visto que quedó sin su autor no se desmarca.
  const marca = suya && (!marcado || !!por)
  return (
    <td className={cn('px-1 py-2 text-center sm:px-2', !suya && 'hidden sm:table-cell')}>
      {marca ? (
        <>
          <Visto
            marcado={marcado}
            puedeEditar
            etiqueta={`Visto bueno de Supervisión de ${visto.area}, paso ${paso.numero}`}
            className="mx-auto"
            accion={marcarVerificacion}
            documento={`${paso.id}:${visto.avance}`}
            datos={(marcar) => {
              const datos = new FormData()
              datos.set('id', paso.id)
              datos.set('orden_id', ordenId)
              datos.set('avance', visto.avance)
              datos.set('valor', marcar ? 'si' : 'no')
              return datos
            }}
          />
          {marcado && <p className="mt-0.5 hidden text-xs text-texto-tenue sm:block">{quienYCuando(actor, cuando)}</p>}
        </>
      ) : (
        <p className="text-xs">
          <EstadoDelVisto paso={paso} avance={visto.avance} enCelda />
        </p>
      )}
    </td>
  )
}

/**
 * El visto bueno de una casilla: un botón que se responde a sí mismo.
 *
 * Tiene estado propio a propósito. Con un solo estado compartido para toda la
 * ficha, el segundo toque mandaba la respuesta del primero sobre un dato viejo
 * y desmarcaba lo que se acababa de marcar; y si la base rechazaba el cambio,
 * la casilla se quedaba pintada como si hubiera entrado. El de la cancha marca
 * con guante y sin mirar dos veces: tiene que contestarle la casilla, no un
 * aviso al final de la pantalla.
 */
function Visto({
  marcado,
  puedeEditar,
  etiqueta,
  accion,
  datos,
  documento,
  className,
}: {
  marcado: boolean
  puedeEditar: boolean
  etiqueta: string
  /** La acción que marca o desmarca, y los datos que le van según el sentido. */
  accion: (previo: unknown, datos: FormData) => Promise<ResultadoAccion>
  datos: (marcar: boolean) => FormData
  /** De cuál casilla es (`documento` de `useAccion`): el toque de otra no se lleva la línea de esta. */
  documento: string
  className?: string
}) {
  // useAccion: un toque en vuelo a la vez y el repintado al terminar, sin el
  // par `useState(enviando)` + `router.refresh()` a mano que tenía antes.
  const { ejecutar, enviando, error } = useAccion(accion, undefined, { documento })

  return (
    <>
      <button
        type="button"
        onClick={() => ejecutar(datos(!marcado))}
        disabled={!puedeEditar || enviando}
        aria-label={etiqueta}
        aria-pressed={marcado}
        aria-busy={enviando}
        className={cn(
          'flex size-11 items-center justify-center rounded border transition-colors sm:size-6',
          marcado
            ? 'border-exito bg-exito-suave text-exito'
            : 'border-borde-fuerte text-transparent hover:border-acento',
          error && 'border-peligro',
          (!puedeEditar || enviando) && 'cursor-not-allowed opacity-40',
          className,
        )}
      >
        <Check aria-hidden className="size-5 sm:size-4" />
      </button>

      {error && (
        <p role="alert" className="mt-0.5 text-xs leading-tight text-peligro">
          {error}
        </p>
      )}
    </>
  )
}

function Accesorios({
  ordenId,
  accesorios,
  puedeEditar,
  puedeArmar,
  deLaFicha = false,
  cambiarAccesorios,
}: {
  ordenId: string
  accesorios: AccesorioOT[]
  /** Marcar el visto bueno: taller y calidad. */
  puedeEditar: boolean
  /** Agregar y quitar accesorios: solo el taller. */
  puedeArmar: boolean
  /** Salen de la ficha de la OT emitida en el sistema: no se arman aquí. */
  deLaFicha?: boolean
  cambiarAccesorios?: string
}) {
  const [abierto, setAbierto] = useState(false)
  const { alEnviar, enviando, resultado } = useEnvio(agregarAccesorioOT)
  // El resultado de quitar se muestra: antes se descartaba y, si la base
  // rechazaba, el accesorio seguía ahí sin que nadie supiera por qué.
  // La confirmación se queda abierta hasta el ok: si la base dice que no, lo
  // dice dentro. Cerrándola al confirmar, el aviso se iba con ella.
  const [porQuitar, setPorQuitar] = useState<AccesorioOT | null>(null)
  const quitar = useAccion(quitarAccesorioOT, () => setPorQuitar(null), porQuitar ? deLaFila(porQuitar.id, `lo de quitar el accesorio «${porQuitar.descripcion}»`) : {})

  const puestos = accesorios.filter((a) => a.verificado).length
  const porRevisar = accesorios.filter((a) => !a.verificado && a.vuelve_a_revisarse_desde).length

  // El accesorio se borra de verdad y no hay dónde recuperarlo: quien lo pierde
  // vuelve a escribirlo. Con el icono agrandado para acertarlo con guante, se
  // acierta también sin querer, así que ahora pregunta antes.
  function quitarAccesorio() {
    if (!porQuitar) return

    const datos = new FormData()
    datos.set('id', porQuitar.id)
    datos.set('orden_id', ordenId)
    quitar.ejecutar(datos)
  }

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Accesorios"
        descripcion={
          accesorios.length
            ? `${puestos} de ${accesorios.length} con visto bueno${porRevisar ? ` · ${porRevisar} por revisar: perdió el visto bueno al cambiar` : ''}.`
            : undefined
        }
        ayuda={
          deLaFicha
            ? 'Salen de la ficha de la OT, que se emitió en el sistema: Administración los agrega o quita en la OT, con «Corregir la ficha» mientras el taller no empiece o con «Cambiar accesorios» cuando ya empezó, con aviso a cada área. Aquí se da el visto bueno; si Administración cambia uno que ya lo tiene, lo pierde y queda «Por revisar» hasta que se lo vuelvan a dar.'
            : 'Salen de lo que se cotizó: lo prometido es lo que hay que montar.'
        }
        acciones={
          cambiarAccesorios ? (
            <EnlaceBoton href={cambiarAccesorios} variante="contorno" tamano="sm" data-cambiar-accesorios-desde-la-ficha>
              Cambiar accesorios
            </EnlaceBoton>
          ) : puedeArmar && (
            <Boton variante="secundario" tamano="sm" onClick={() => setAbierto((a) => !a)}>
              {abierto ? (
                <Minus aria-hidden className="size-3.5" />
              ) : (
                <Plus aria-hidden className="size-3.5" />
              )}
              Agregar
            </Boton>
          )
        }
      />
      <TarjetaCuerpo className="space-y-3">
        {abierto && puedeArmar && (
          <form onSubmit={alEnviar} className="rounded-[var(--radius-base)] bg-superficie-2 p-3">
            <input type="hidden" name="orden_id" value={ordenId} />
            <div className="grid gap-3 sm:grid-cols-5">
              <Campo etiqueta="Cantidad" htmlFor="cantidad" requerido>
                <Entrada
                  id="cantidad"
                  name="cantidad"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0.5"
                  defaultValue={1}
                  required
                />
              </Campo>
              <Campo etiqueta="Unidad" htmlFor="unidad">
                <Entrada id="unidad" name="unidad" defaultValue="unid" maxLength={20} />
              </Campo>
              <Campo etiqueta="Descripción" htmlFor="descripcion" requerido className="sm:col-span-3">
                <Entrada
                  id="descripcion"
                  name="descripcion"
                  maxLength={300}
                  required
                  placeholder="Guardafango posterior"
                />
              </Campo>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <Aviso resultado={resultado} />
              <Boton type="submit" tamano="sm" cargando={enviando}>
                Agregar accesorio
              </Boton>
            </div>
          </form>
        )}

        {accesorios.length === 0 ? (
          <SinDatos
            compacto
            titulo="Esta orden todavía no tiene accesorios que montar"
            descripcion={
              puedeArmar
                ? 'Se traen solos de la cotización al armar la ficha. Si esta unidad lleva algo que no se cotizó, agrégalo con el botón de arriba.'
                : deLaFicha
                  ? 'Salen de la ficha de la OT: Administración los agrega en la OT, con «Corregir la ficha» o, con el taller ya empezado, con «Cambiar accesorios».'
                  : 'Se traen de la cotización al armar la ficha de taller.'
            }
          />
        ) : (
          <ul className="divide-y divide-borde">
            {accesorios.map((a) => (
              <li key={a.id} className="group flex items-center gap-3 py-2">
                <div className="shrink-0">
                  <Visto
                    marcado={a.verificado}
                    puedeEditar={puedeEditar}
                    etiqueta={`Visto bueno de ${a.descripcion}`}
                    accion={marcarAccesorio}
                    documento={a.id}
                    datos={(marcar) => {
                      const datos = new FormData()
                      datos.set('id', a.id)
                      datos.set('orden_id', ordenId)
                      datos.set('verificado', marcar ? 'si' : 'no')
                      // Lo que se ve: si Administración lo cambió mientras tanto, el
                      // visto bueno no cae en otro accesorio.
                      datos.set('descripcion', a.descripcion)
                      datos.set('cantidad', String(a.cantidad))
                      datos.set('unidad', a.unidad)
                      datos.set('incluye', a.incluye_el_accesorio ? 'si' : 'no')
                      return datos
                    }}
                  />
                </div>

                <span className="tabular w-16 shrink-0 text-right text-sm text-texto-suave">
                  {formatearCantidad(a.cantidad)} {a.unidad}
                </span>

                <span className="flex-1 text-sm text-texto">
                  <span className="uppercase">{a.descripcion}</span>
                  {!a.incluye_el_accesorio && (
                    <span className="ml-2 text-xs text-aviso">(no incluye el accesorio)</span>
                  )}
                  {a.verificado && a.verificador && (
                    <span className="ml-2 text-xs text-texto-tenue">
                      V°B° {puesto(a.verificador)}
                      {a.verificado_en ? ` · ${fecha(a.verificado_en)}` : ''}
                    </span>
                  )}
                  {!a.verificado && a.vuelve_a_revisarse_desde && (
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-texto-suave" data-por-revisar>
                      <Insignia tono="aviso">Por revisar</Insignia>
                      <span>Cambió el {fecha(a.vuelve_a_revisarse_desde)} y perdió el visto bueno: falta volver a dárselo.</span>
                    </span>
                  )}
                </span>

                {puedeArmar && (
                  /* En el teléfono el botón está siempre a la vista (no hay
                     ratón que lo revele) y mide lo que un dedo; en el
                     monitor vuelve a ser el iconito de siempre. */
                  <button
                    type="button"
                    onClick={() => setPorQuitar(a)}
                    aria-label={`Quitar ${a.descripcion}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded text-texto-tenue hover:text-peligro sm:size-auto sm:p-1 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                  >
                    <Trash2 aria-hidden className="size-4 sm:size-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {quitar.error && porQuitar === null && <Aviso resultado={quitar.resultado} />}

        <ConfirmarAccion
          abierta={porQuitar !== null}
          alCerrar={() => setPorQuitar(null)}
          alConfirmar={quitarAccesorio}
          trabajando={quitar.enviando}
          error={quitar.error}
          titulo="¿Quitar el accesorio?"
          detalle={
            porQuitar
              ? `Se va «${porQuitar.descripcion}» (${formatearCantidad(porQuitar.cantidad)} ${porQuitar.unidad}) de la ficha de taller. ${
                  porQuitar.verificado
                    ? 'Se lleva su visto bueno: hay que volver a escribirlo y volver a marcarlo.'
                    : 'Hay que volver a escribirlo a mano.'
                }`
              : ''
          }
        />
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function Repuestos({
  ordenId,
  repuestos,
  puedeEditar,
}: {
  ordenId: string
  repuestos: RepuestoOT[]
  puedeEditar: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const { alEnviar, enviando, resultado } = useEnvio(agregarRepuesto)
  const [porQuitar, setPorQuitar] = useState<RepuestoOT | null>(null)
  const quitar = useAccion(quitarRepuesto, () => setPorQuitar(null), porQuitar ? deLaFila(porQuitar.id, `lo de quitar el repuesto «${porQuitar.descripcion}»`) : {})

  // Mismo caso que los accesorios: el borrado es definitivo y el icono es un
  // blanco grande. Se pregunta nombrando el repuesto que se va.
  function quitarElRepuesto() {
    if (!porQuitar) return

    const datos = new FormData()
    datos.set('id', porQuitar.id)
    datos.set('orden_id', ordenId)
    quitar.ejecutar(datos)
  }

  return (
    <Tarjeta>
      <TarjetaCabecera
        titulo="Repuestos"
        ayuda="Lo que se entrega con la unidad, con su marca."
        acciones={
          puedeEditar && (
            <Boton variante="secundario" tamano="sm" onClick={() => setAbierto((a) => !a)}>
              {abierto ? (
                <Minus aria-hidden className="size-3.5" />
              ) : (
                <Plus aria-hidden className="size-3.5" />
              )}
              Agregar
            </Boton>
          )
        }
      />
      <TarjetaCuerpo className="space-y-3">
        {abierto && puedeEditar && (
          <form onSubmit={alEnviar} className="rounded-[var(--radius-base)] bg-superficie-2 p-3">
            <input type="hidden" name="orden_id" value={ordenId} />
            <div className="grid gap-3 sm:grid-cols-5">
              <Campo etiqueta="Cantidad" htmlFor="cantidad_repuesto" requerido>
                <Entrada
                  id="cantidad_repuesto"
                  name="cantidad"
                  type="number"
                  inputMode="numeric"
                  step="1"
                  min="1"
                  defaultValue={1}
                  required
                />
              </Campo>
              <Campo etiqueta="Descripción" htmlFor="descripcion_repuesto" requerido className="sm:col-span-2">
                <Entrada
                  id="descripcion_repuesto"
                  name="descripcion"
                  required
                  placeholder="Zapata de freno"
                />
              </Campo>
              <Campo etiqueta="Marca" htmlFor="marca_repuesto" className="sm:col-span-2">
                <Entrada id="marca_repuesto" name="marca" placeholder="SUNTECH" />
              </Campo>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <Aviso resultado={resultado} />
              <Boton type="submit" tamano="sm" cargando={enviando}>
                Agregar repuesto
              </Boton>
            </div>
          </form>
        )}

        {repuestos.length === 0 ? (
          <SinDatos
            compacto
            titulo="Esta orden no entrega repuestos"
            descripcion={
              puedeEditar
                ? 'Si con la unidad se va alguna pieza de repuesto, anótala con el botón de arriba para que quede en el acta de entrega.'
                : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-borde">
            {repuestos.map((r) => (
              <li key={r.id} className="group flex items-center gap-3 py-2 text-sm">
                <span className="tabular w-12 shrink-0 text-right text-texto-suave">
                  {formatearCantidad(r.cantidad)}
                </span>
                <span className="flex-1 text-texto">{r.descripcion}</span>
                <span className="text-xs text-texto-suave">{r.marca ?? '—'}</span>
                {puedeEditar && (
                  <button
                    type="button"
                    onClick={() => setPorQuitar(r)}
                    aria-label={`Quitar ${r.descripcion}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded text-texto-tenue hover:text-peligro sm:size-auto sm:p-1 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                  >
                    <Trash2 aria-hidden className="size-4 sm:size-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {quitar.error && porQuitar === null && <Aviso resultado={quitar.resultado} />}

        <ConfirmarAccion
          abierta={porQuitar !== null}
          alCerrar={() => setPorQuitar(null)}
          alConfirmar={quitarElRepuesto}
          trabajando={quitar.enviando}
          error={quitar.error}
          titulo="¿Quitar el repuesto?"
          detalle={
            porQuitar
              ? `Se va «${porQuitar.descripcion}»${porQuitar.marca ? ` (${porQuitar.marca})` : ''} ×${formatearCantidad(porQuitar.cantidad)} de los repuestos que salen con la unidad. Deja de figurar en el acta de entrega y hay que volver a escribirlo.`
              : ''
          }
        />
      </TarjetaCuerpo>
    </Tarjeta>
  )
}

function Dato({ titulo, valor }: { titulo: string; valor?: string | number | null }) {
  return (
    <div className="flex justify-between gap-3 border-b border-borde py-1.5 last:border-0">
      <span className="text-texto-suave">{titulo}</span>
      <span className="text-right font-medium text-texto">{valor || '—'}</span>
    </div>
  )
}
