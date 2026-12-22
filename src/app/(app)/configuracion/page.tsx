import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Boton } from '@/components/ui/boton'
import { Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { SinDatos } from '@/components/ui/tabla'
import {
  areasConResponsable,
  calendarioLaboral,
  catalogosDelTaller,
} from '@/lib/datos/configuracion'
import { modosDeLasReglas } from '@/lib/datos/reglas-entre-areas'
import { resumenDeModos } from '@/lib/dominio/reglas-entre-areas'
import { cantidad } from '@/lib/format'
import { PERMISO_ENTRE_AREAS } from '@/lib/navegacion'
import { exigirPermiso, puede } from '@/lib/sesion'

import { DiasLaborables, Feriados } from './calendario'
import { MedidasCarroceria, type CarroceriaConMedidas } from './medidas-carroceria'
import { ResponsablesDeArea } from './responsables'

export const metadata = { title: 'Configuración' }

export default async function PaginaConfiguracion({
  searchParams,
}: PageProps<'/configuracion'>) {
  const perfil = await exigirPermiso('configuracion.ver')
  const query = await searchParams

  const hoy = new Date().getFullYear()
  const anio = Number(typeof query.anio === 'string' ? query.anio : hoy) || hoy

  const puedeEditar = puede(perfil, 'configuracion.editar')
  // Los responsables de área son del administrador del sistema, que es quien
  // da de alta las cuentas: Diseño entra aquí por las plantillas de la ficha
  // (`configuracion.ver`) y no los ve. Es el mismo permiso que pide la política
  // de `areas` para cambiarlos.
  // Las reglas entre áreas (entrega 7 del plan de áreas independientes): las
  // cambia el administrador y las consulta Gerencia; Diseño, que entra aquí por
  // las plantillas, no las ve.
  const veReglas = puede(perfil, PERMISO_ENTRE_AREAS)
  const [calendario, catalogos, responsables, reglas] = await Promise.all([
    calendarioLaboral(anio),
    catalogosDelTaller(),
    puedeEditar ? areasConResponsable() : null,
    veReglas ? modosDeLasReglas() : undefined,
  ])
  // Las medidas de las carrocerías las lleva Diseño (migración 20261001213000):
  // Administración las ve aquí, pero ya no las corrige.
  const puedeMedidas = puede(perfil, 'diseno.carrocerias')

  return (
    <>
      <EncabezadoPagina
        titulo="Configuración"
        ayuda="El calendario del taller y los catálogos con los que trabaja el sistema."
        acciones={
          // Campo y botón del sistema en vez de un <input> suelto: el original
          // medía 28 px de alto y en el teléfono no se acertaba ni el año ni el
          // «Ver». `inputMode="numeric"` saca el teclado de números.
          <form method="get" className="flex items-center gap-2">
            <label htmlFor="anio" className="text-xs text-texto-suave">
              Año
            </label>
            <Entrada
              id="anio"
              type="number"
              inputMode="numeric"
              name="anio"
              defaultValue={anio}
              min={2020}
              max={2100}
              className="w-24"
            />
            <Boton type="submit" variante="secundario">
              Ver año
            </Boton>
          </form>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <DiasLaborables dias={calendario.diasLaborables} puedeEditar={puedeEditar} />
          <Feriados anio={anio} feriados={calendario.feriados} puedeEditar={puedeEditar} />
          {/* Junto al calendario, que es lo otro que el administrador lleva
              aquí: la columna de la derecha son los catálogos del taller. */}
          {responsables && <ResponsablesDeArea areas={responsables.areas} cuentas={responsables.cuentas} />}
          {reglas !== undefined && (
            <Tarjeta data-reglas-entre-areas="">
              <TarjetaCabecera
                titulo="Reglas entre áreas"
                descripcion={
                  reglas === null
                    ? 'No se pudo leer cuántas hay: ábrelas para verlas.'
                    : reglas.length === 0
                      ? 'Todavía no hay reglas.'
                      : `${reglas.length} reglas: ${resumenDeModos(reglas)}.`
                }
                ayuda={
                  perfil.rol.codigo === 'ADMIN'
                    ? 'Quién espera a quién y qué hace el sistema mientras tanto: frena, espera unos días, avisa o se quita. Las cambias tú, con un motivo que queda en su historial.'
                    : 'Quién espera a quién y qué hace el sistema mientras tanto. Las cambia solo el administrador del sistema, con un motivo que queda en su historial.'
                }
                acciones={
                  <EnlaceBoton href="/configuracion/reglas-entre-areas" variante="contorno" tamano="sm">
                    Ver las reglas
                  </EnlaceBoton>
                }
              />
            </Tarjeta>
          )}
        </div>

        <div className="space-y-4">
          <Tarjeta>
            <TarjetaCabecera
              titulo="Tipos de carrocería"
              ayuda="Tipos y medidas técnicas de referencia. Las corrige Diseño e Ingeniería desde Carrocerías."
            />
            <TarjetaCuerpo className="space-y-1">
              {/* La lista vacía sin explicación se lee como pantalla rota. Es
                  además el caso que deja al taller sin poder cotizar. */}
              {catalogos.carrocerias.length === 0 && (
                <SinDatos
                  compacto
                  titulo="Todavía no hay tipos de carrocería"
                  descripcion="Se dan de alta al cargar una orden de trabajo o desde Carrocerías."
                />
              )}
              {catalogos.carrocerias.map((c) => (
                <MedidasCarroceria
                  key={c.id}
                  carroceria={c as unknown as CarroceriaConMedidas}
                  puedeEditar={puedeMedidas}
                />
              ))}
            </TarjetaCuerpo>
          </Tarjeta>

          <Tarjeta>
            <TarjetaCabecera
              titulo="Etapas de fabricación"
            />
            <TarjetaCuerpo className="space-y-1">
              {catalogos.etapas.length === 0 && (
                <SinDatos
                  compacto
                  titulo="Todavía no hay etapas cargadas"
                  descripcion="Sin ellas ninguna orden puede reportar avance."
                />
              )}
              {catalogos.etapas.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 border-b border-borde py-1.5 text-sm last:border-0">
                  <span className="text-texto">
                    <span className="tabular mr-2 text-xs text-texto-tenue">{e.orden_secuencia}</span>
                    {e.nombre}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular text-xs text-texto-suave">{cantidad(e.horas_estandar)} h</span>
                  </span>
                </div>
              ))}
            </TarjetaCuerpo>
          </Tarjeta>

          <Tarjeta>
            <TarjetaCabecera
              titulo="Fichas y verificaciones"
              ayuda="Plantillas que el equipo de Diseño y taller utiliza en las órdenes."
            />
            <TarjetaCuerpo className="space-y-3">
              <div>
                <p className="mb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase">
                  Fichas técnicas preescritas
                </p>
                {catalogos.fichas.length === 0 ? (
                  <SinDatos compacto titulo="Todavía no hay fichas" />
                ) : (
                  catalogos.fichas.map((f) => (
                    <p key={f.id} className="text-sm text-texto">
                      {f.nombre}
                      {f.carroceria && <span className="text-texto-suave"> · {f.carroceria}</span>}
                    </p>
                  ))
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase">
                  Pasos de verificación por carrocería
                </p>
                {catalogos.verificaciones.length === 0 ? (
                  <SinDatos
                    compacto
                    titulo="Ninguna carrocería tiene pasos de verificación"
                    descripcion="Hoy las órdenes se aprueban sin lista de control."
                  />
                ) : (
                    catalogos.verificaciones.map((v) => (
                    <p key={v.id} className="text-sm text-texto">
                      {v.nombre} <span className="tabular text-texto-suave">· {v.pasos} pasos</span>
                    </p>
                  ))
                )}
              </div>
              <p className="text-xs text-texto-tenue">
                Estas listas se editan con administración; cambiarlas modifica las fichas que usa el taller.
              </p>
            </TarjetaCuerpo>
          </Tarjeta>
        </div>
      </div>
    </>
  )
}
