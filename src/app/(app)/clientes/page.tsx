import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { Pencil, Plus } from 'lucide-react'

import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { historialDeClientes, reglaDeClasificacion } from '@/lib/datos/clientes-historial'
import { CLIENTES_POR_PAGINA, listarClientes, todosLosClientesDeLaLista } from '@/lib/datos/comercial'
import { palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { CLASIFICACIONES, CLASIFICACION_CLIENTE, esClasificacion } from '@/lib/dominio/clasificacion-cliente'
import { fecha, hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { AccionesCatalogo } from '@/app/(app)/catalogos/acciones-catalogo'
import { paginaPedida } from '@/lib/dominio/paginas'

import { ReglaDeClasificacion } from './regla-clasificacion'

export const metadata = { title: 'Clientes' }

export default async function PaginaClientes({ searchParams }: PageProps<'/clientes'>) {
  const perfil = await exigirPermiso('clientes.ver')
  const params = await searchParams

  // Solo signos («%») no es una búsqueda: la lista sale entera y no dice «con «%»».
  const busqueda = typeof params.q === 'string' && palabrasDeBusqueda(params.q).length > 0 ? params.q : undefined
  const incluirInactivos = params.estado === 'inactivas'
  // La clasificación y el histórico de cada cliente (pedidos 37 y 38 de
  // Administración), que calcula la base con las OT. Los ve quien ve OT, como
  // la ficha (20261126452000): a Supervisión general, que ve los clientes y no
  // las OT, la base se las daría en cero y aquí no se le muestran.
  const veHistorial = puede(perfil, ['ordenes.ver', 'cotizaciones.ver_pdf_comercial'])
  // Sin el permiso de las cotizaciones, «potencial» no se distingue: la base cuenta solo las que el puesto ve.
  const veTodasLasCotizaciones = puede(perfil, 'cotizaciones.ver_pdf_comercial')
  const clases = veTodasLasCotizaciones ? CLASIFICACIONES : CLASIFICACIONES.filter((c) => c !== 'POTENCIAL')
  const pedida = veHistorial && esClasificacion(params.clase) && clases.includes(params.clase) ? params.clase : null
  // Sin el histórico o sin la regla, la lista sigue y lo dice.
  const pidiendoRegla = veHistorial
    ? reglaDeClasificacion().catch((e: unknown) => {
        console.error('Clientes: no se pudo leer la regla de la clasificación.', e)
        return null
      })
    : Promise.resolve(null)
  const sinHistorial = (e: unknown) => {
    console.error('Clientes: no se pudo leer el histórico.', e)
    return null
  }
  let lista: Awaited<ReturnType<typeof listarClientes>>
  let historial: Awaited<ReturnType<typeof historialDeClientes>> | null
  if (pedida) {
    // La clase no es una columna: se leen todos los de la búsqueda y su
    // histórico, se filtra y se pagina aquí. Pasar los ids de la clase en la
    // URL se caía con unos cientos de clientes.
    const [todos, h] = await Promise.all([todosLosClientesDeLaLista({ busqueda, incluirInactivos }), historialDeClientes().catch(sinHistorial)])
    historial = h
    const deLaClase = h ? todos.filter((c) => h.get(c.id)?.clasificacion === pedida) : todos
    const paginasDeLaClase = Math.max(1, Math.ceil(deLaClase.length / CLIENTES_POR_PAGINA))
    const paginaDeLaClase = Math.min(paginaPedida(params.pagina), paginasDeLaClase)
    lista = {
      clientes: deLaClase.slice((paginaDeLaClase - 1) * CLIENTES_POR_PAGINA, paginaDeLaClase * CLIENTES_POR_PAGINA),
      total: deLaClase.length,
      pagina: paginaDeLaClase,
      paginas: paginasDeLaClase,
    }
  } else {
    // Sin clase, el histórico solo de los 25 de la página.
    lista = await listarClientes({ busqueda, pagina: paginaPedida(params.pagina), incluirInactivos })
    historial = veHistorial ? await historialDeClientes({ clientes: lista.clientes.map((c) => c.id) }).catch(sinHistorial) : null
  }
  const regla = await pidiendoRegla
  // Si el histórico no se leyó, la lista sale entera: el encabezado no dice una clase que no filtró.
  const clase = historial ? pedida : null
  const { clientes, total, pagina, paginas } = lista
  // Un enlace con la búsqueda y el estado puestos, y la clasificación elegida.
  const conClase = (c: string | null) => {
    const q = new URLSearchParams()
    if (typeof params.q === 'string' && params.q) q.set('q', params.q)
    if (params.estado === 'inactivas') q.set('estado', 'inactivas')
    if (c) q.set('clase', c)
    const s = q.toString()
    return s ? `/clientes?${s}` : '/clientes'
  }
  // El otro listado, con el mismo término.
  const verOtros = new URLSearchParams({
    ...(typeof params.q === 'string' && params.q ? { q: params.q } : {}),
    ...(clase ? { clase } : {}),
    ...(incluirInactivos ? {} : { estado: 'inactivas' }),
  }).toString()

  const crea = puede(perfil, 'clientes.crear')

  // «No hay ninguno» y «no hay ninguno que coincida» se resuelven distinto: en el
  // primer caso el siguiente paso es dar de alta, en el segundo es soltar la
  // búsqueda. El botón del estado vacío es el que da ese paso.
  let accionSinDatos: ReactNode = null
  if (busqueda || clase) {
    accionSinDatos = (
      <EnlaceBoton href="/clientes" variante="contorno">
        Ver todos los clientes
      </EnlaceBoton>
    )
  } else if (crea) {
    accionSinDatos = (
      <EnlaceBoton href="/clientes/nuevo">
        <Plus aria-hidden className="size-4" />
        Nuevo cliente
      </EnlaceBoton>
    )
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Clientes"
        descripcion={
          // «1 cliente potencial», «3 clientes frecuentes con «ruta»».
          [
            total === 0 && !clase ? 'Ningún cliente' : total === 1 ? '1 cliente' : `${total} clientes`,
            clase ? (total === 1 ? CLASIFICACION_CLIENTE[clase].etiqueta : CLASIFICACION_CLIENTE[clase].plural).toLowerCase() : null,
            busqueda ? `con «${busqueda}»` : !clase ? (total > 1 ? 'registrados' : 'registrado') : null,
          ].filter(Boolean).join(' ')
        }
        acciones={
          <div className="flex flex-wrap items-center gap-3">
            {crea && (
              <EnlaceBoton href="/clientes/nuevo">
                <Plus aria-hidden className="size-4" />
                Nuevo cliente
              </EnlaceBoton>
            )}
            {puede(perfil, 'clientes.editar') && (
              <Link
                href={`/clientes${verOtros ? `?${verOtros}` : ''}`}
                // Se lleva lo que se está escribiendo, como una pastilla.
                data-filtro=""
                className="inline-flex min-h-11 items-center text-sm text-acento hover:underline sm:min-h-0"
              >
                {incluirInactivos ? 'Ver activas' : 'Ver también desactivados'}
              </Link>
            )}
          </div>
        }
      />

      {/* 20 px entre los bloques (la escala de la skill diseno), sin márgenes sueltos. */}
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-3xl" data-filtros-clientes>
          <BuscadorSimple
            ruta="/clientes"
            etiqueta="Buscar clientes"
            marcador="Razón social, nombre comercial o RUC"
          />
          {historial && (
            <SeleccionDeFiltro
              etiqueta="Clasificación"
              opciones={[
                { etiqueta: 'Todas', href: conClase(null), activa: !clase },
                ...clases.map((c) => ({ etiqueta: CLASIFICACION_CLIENTE[c].plural, href: conClase(c), activa: clase === c })),
              ]}
            />
          )}
        </div>
        {veHistorial && !historial && (
          <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-historial-sin-leer>
            No se pudo leer el histórico de los clientes: la lista sale sin su clasificación ni su última compra. Vuelve a cargar la
            pantalla en un momento.
          </p>
        )}

        <Tarjeta className="overflow-hidden">
          {/* En el teléfono, una ficha por cliente: con «Desactivar» en su columna, el nombre se partía. */}
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Cliente</TH>
                {/* En la ficha, documento, contacto, clasificación y ubicación bajan a la
                    celda del nombre en letra chica, que es donde el dedo ya está mirando. */}
                <TH className="hidden md:table-cell">Documento</TH>
                <TH className="hidden md:table-cell">Contacto</TH>
                {veHistorial && <TH className="hidden md:table-cell">Clasificación</TH>}
                {/* Entre 768 y 1279 px no caben siete columnas (a 1024 la tabla se salía
                    98 px): ubicación, unidades y órdenes bajan a la celda del nombre. */}
                <TH className="hidden xl:table-cell">Ubicación</TH>
                {/* Los vehículos registrados del cliente, no las unidades (OT) que cuenta la clasificación. */}
                <TH className="hidden text-right xl:table-cell">Vehículos</TH>
                <TH className="hidden text-right xl:table-cell">Órdenes</TH>
                {puede(perfil, 'clientes.editar') && <TH className="text-right md:w-56">Acciones</TH>}
              </tr>
            </TablaCabecera>
            <tbody>
              {clientes.length === 0 ? (
                <SinDatos
                  colSpan={(puede(perfil, 'clientes.editar') ? 8 : 7) - (veHistorial ? 0 : 1)}
                  titulo={busqueda || clase ? 'Ningún cliente coincide' : 'Aún no hay clientes'}
                  descripcion={
                    busqueda
                      ? `Prueba con menos palabras, con el RUC o con el nombre comercial${clase ? ', o elige otra clasificación' : ''}.`
                      : clase
                        ? `Ningún cliente${incluirInactivos ? '' : ' activo'} es ${CLASIFICACION_CLIENTE[clase].etiqueta.toLowerCase()} ahora. Elige otra clasificación arriba.`
                        : 'Registra el primer cliente para poder abrir órdenes de trabajo.'
                  }
                  accion={accionSinDatos}
                />
              ) : (
                clientes.map((c) => {
                  const unidades = (c.unidades as unknown as { count: number }[])?.[0]?.count ?? 0
                  const ordenes = (c.ordenes_trabajo as unknown as { count: number }[])?.[0]?.count ?? 0
                  const ubicacion = [c.distrito, c.provincia].filter(Boolean).join(', ')
                  const h = historial?.get(c.id)
                  const def = h ? CLASIFICACION_CLIENTE[h.clasificacion] : null
                  // Dos piezas que no se parten por dentro: entera en `whitespace-nowrap`, la
                  // columna sacaba la tabla de costado a 1024 y 1280 px con la de acciones.
                  const ultima = h?.ultima_compra ? (
                    <>
                      <span className="whitespace-nowrap">Última compra</span> <span className="whitespace-nowrap tabular">{fecha(h.ultima_compra)}</span>
                    </>
                  ) : h ? (
                    'Sin compras todavía'
                  ) : null
                  const vehiculos = `${unidades}\u00a0${unidades === 1 ? 'vehículo' : 'vehículos'}`
                  // Lo que en el teléfono se pierde al esconder las columnas vuelve
                  // aquí en una sola línea; sin esto el listado móvil no diría ni el
                  // teléfono del cliente ni de dónde es.
                  const enElTelefono = [
                    `${c.tipo_documento} ${c.numero_documento}`, c.telefono, ubicacion,
                    // Espacio duro entre la cifra y su nombre: si la línea se parte,
                    // no deja el «0» arriba y «unidades» abajo.
                    vehiculos, `${ordenes}\u00a0${ordenes === 1 ? 'orden' : 'órdenes'}`,
                  ].filter(Boolean).join(' · ')
                  const enLaLaptop = [
                    ubicacion,
                    vehiculos, `${ordenes}\u00a0${ordenes === 1 ? 'orden' : 'órdenes'}`,
                  ].filter(Boolean).join(' · ')

                  return (
                    <TR key={c.id}>
                      <TD>
                        <Link
                          href={`/clientes/${c.id}`}
                          className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0"
                        >
                          {c.razon_social}
                        </Link>
                        {!c.activo && (
                          <>
                            {' '}
                            <Insignia tono="neutro">Inactivo</Insignia>
                          </>
                        )}
                        {c.nombre_comercial && (
                          <p className="text-xs text-texto-suave">{c.nombre_comercial}</p>
                        )}
                        {def && (
                          <p className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
                            <Insignia tono={def.tono}>{def.etiqueta}</Insignia>
                            {ultima && <span className="text-xs text-texto-suave">{ultima}</span>}
                          </p>
                        )}
                        {enElTelefono && (
                          <p className="text-xs text-texto-suave md:hidden">{enElTelefono}</p>
                        )}
                        <p className="hidden text-xs text-texto-suave md:block xl:hidden" data-ubicacion-en-fila>
                          {enLaLaptop}
                        </p>
                      </TD>
                      <TD className="hidden whitespace-nowrap md:table-cell">
                        <span className="text-texto-suave">{c.tipo_documento}</span>{' '}
                        <span className="tabular">{c.numero_documento}</span>
                      </TD>
                      <TD className="hidden text-texto-suave md:table-cell">
                        {c.telefono ?? '—'}
                        {/* A 12 px el correo, que no tiene dónde partirse, ensanchaba la tabla
                            12 px en una tableta: si no entra, baja después de la arroba. */}
                        {c.correo && (
                          <p className="text-xs">
                            {c.correo.split('@').map((parte, i) => (
                              <Fragment key={i}>
                                {i > 0 && (
                                  <>
                                    @<wbr />
                                  </>
                                )}
                                {parte}
                              </Fragment>
                            ))}
                          </p>
                        )}
                      </TD>
                      {veHistorial && (
                        <TD className="hidden md:table-cell" data-clasificacion={h?.clasificacion ?? ''}>
                          {def ? <Insignia tono={def.tono}>{def.etiqueta}</Insignia> : <span className="text-texto-suave">—</span>}
                          {ultima && <p className="mt-1 text-xs text-texto-suave">{ultima}</p>}
                        </TD>
                      )}
                      <TD className="hidden text-texto-suave xl:table-cell">{ubicacion || '—'}</TD>
                      <TD className="tabular hidden text-right xl:table-cell">{unidades}</TD>
                      <TD className="tabular hidden text-right xl:table-cell">{ordenes}</TD>
                      {puede(perfil, 'clientes.editar') && (
                        <TD>
                          <AccionesDeFila>
                            <EnlaceBoton href={`/clientes/${c.id}/editar`} variante="contorno" tamano="sm" aria-label={`Editar ${c.razon_social}`}>
                              <Pencil aria-hidden className="size-3.5" />
                              Editar
                            </EnlaceBoton>
                            <AccionesCatalogo tipo="cliente" id={c.id} nombre={c.razon_social} activo={c.activo} puedeEditar esAdmin={perfil.rol.codigo === 'ADMIN'} enFila />
                          </AccionesDeFila>
                        </TD>
                      )}
                    </TR>
                  )
                })
              )}
            </tbody>
          </Tabla>
        </Tarjeta>
      </div>

      <Paginacion
        ruta="/clientes"
        pagina={pagina}
        paginas={paginas}
        total={total}
        porPagina={CLIENTES_POR_PAGINA}
        params={params}
      />

      {/* Lo que se consulta, al final: el reporte y la regla, para quien ve el histórico. 20 px entre bloques. */}
      {veHistorial && (
      <div className="mt-5 space-y-5">
        <ReportePorPeriodo
          ruta="/clientes/reporte"
          hoy={hoyLima()}
          filtros={{
            ...(busqueda ? { q: busqueda } : {}),
            ...(clase ? { clase } : {}),
            ...(incluirInactivos ? { estado: 'inactivas' } : {}),
          }}
          detalle={[
            clase ? `solo los ${CLASIFICACION_CLIENTE[clase].plural.toLowerCase()}` : null,
            busqueda ? `búsqueda «${busqueda}»` : null,
          ].filter(Boolean).join(' · ') || null}
          que="el histórico de cada cliente —unidades (OT) en fabricación, entregadas y compradas en el periodo, primer vínculo, última compra y clasificación—"
        />
        {regla ? (
          <ReglaDeClasificacion
            umbral={regla.umbral}
            meses={regla.meses}
            puedeCambiar={puede(perfil, 'clientes.clasificacion')}
            veTodasLasCotizaciones={veTodasLasCotizaciones}
          />
        ) : (
          // Sin la regla se iba, callada, la tarjeta y con ella «Cambiar la regla».
          <p className="rounded-[var(--radius-base)] bg-aviso-suave px-3 py-2 text-sm text-texto" role="status" data-regla-sin-leer>
            No se pudo leer la regla de la clasificación: la lista la sigue usando, pero aquí no se puede ver ni cambiar. Vuelve a cargar la
            pantalla en un momento.
          </p>
        )}
      </div>
      )}
    </>
  )
}
