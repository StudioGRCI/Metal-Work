import Link from 'next/link'
import { Fragment } from 'react'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Paginacion } from '@/components/estructura/paginacion'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cumplimientoDeProveedores, listarProveedores, PROVEEDORES_POR_PAGINA } from '@/lib/datos/proveedores'
import { palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { condicionDePago, resumenCuenta } from '@/lib/dominio/proveedores'
import { exigirPermiso, puede } from '@/lib/sesion'

import { Cumplimiento } from './cumplimiento'
import { AccionesProveedor, NuevoProveedor, ProveedorDeOficina } from './formulario'
import { paginaPedida } from '@/lib/dominio/paginas'

export const metadata = { title: 'Proveedores' }

/** El padrón que se mira (decisión D6, migración 20261212100000): `?de=oficina` es la base de Administración. */
/** «Nombre · teléfono» que se parte entre las piezas, nunca dentro de una. */
function piezas(partes: string[]) {
  return partes.map((parte, i) => (
    <Fragment key={i}>
      {i > 0 && ' · '}
      <span className="whitespace-nowrap">{parte}</span>
    </Fragment>
  ))
}

function padronPedido(valor: unknown) {
  return valor === 'oficina' || valor === 'logistica' ? valor : undefined
}

export default async function PaginaProveedores({ searchParams }: PageProps<'/proveedores'>) {
  const perfil = await exigirPermiso('proveedores.ver')
  const params = await searchParams

  // Solo signos («%») no es una búsqueda, como en Clientes.
  const busqueda = typeof params.q === 'string' && palabrasDeBusqueda(params.q).length > 0 ? params.q : undefined
  const incluirInactivos = params.estado === 'inactivos'
  const edita = puede(perfil, 'proveedores.editar')
  // Administración lleva su base (`proveedores.oficina`): registra y corrige los suyos.
  const editaOficina = !edita && puede(perfil, 'proveedores.oficina')
  const llevaOficina = edita || editaOficina
  // Administración abre su base; los demás, el padrón entero.
  const padron = padronPedido(params.de) ?? (editaOficina && params.de !== 'todos' ? 'oficina' : undefined)
  // El otro listado, con el mismo término y el mismo padrón.
  const verOtros = new URLSearchParams({
    ...(typeof params.q === 'string' && params.q ? { q: params.q } : {}),
    ...(typeof params.de === 'string' && params.de ? { de: params.de } : {}),
    ...(incluirInactivos ? {} : { estado: 'inactivos' }),
  }).toString()
  const { proveedores, total, pagina, paginas } = await listarProveedores({
    busqueda,
    pagina: paginaPedida(params.pagina),
    incluirInactivos,
    padron,
  })
  // Cómo le fue a cada uno (Plan 4.3). Si la base no contesta, el padrón sale igual y lo dice.
  const cumplimiento = await cumplimientoDeProveedores(proveedores.map((p) => p.id)).catch((e: unknown) => {
    console.error(e)
    return null
  })
  const verCuentas = puede(perfil, 'proveedores.ver_cuentas')
  // Quién tiene botones en cada fila: quien lleva el padrón, en todas; Administración,
  // en los suyos (corregir, dar de baja) y en los de Logística (sumarlos a su base).
  const conAcciones = edita || editaOficina
  const titulo = padron === 'oficina' ? 'Proveedores de Administración' : padron === 'logistica' ? 'Proveedores de Logística' : 'Proveedores'

  return (
    <>
      <EncabezadoPagina
        titulo={titulo}
        descripcion={busqueda
          ? total === 0 ? `Ningún proveedor con «${busqueda}»` : `${total === 1 ? '1 proveedor' : `${total} proveedores`} con «${busqueda}»`
          : padron === 'oficina'
            ? total === 1 ? '1 proveedor en la base de Administración' : `${total} proveedores en la base de Administración`
            : total === 1 ? '1 proveedor en el padrón' : `${total} proveedores en el padrón`}
        ayuda="La orden de compra elige el proveedor de este padrón. Cada proveedor es de Logística, de Administración o de los dos: la OC de oficina elige entre los de Administración y la de Logística, entre los suyos. Administración registra los suyos y suma a su base uno de Logística con «Sumar a Administración». «Cumplimiento» cuenta las OC y OS aprobadas que se le hicieron; de las que llegaron (la OS, cuando volvió conforme), cuántas llegaron a más tardar en la fecha que prometió al emitirlas (no la corregida después); cuántas pasaron esa fecha sin llegar completas, y de cuántas OC Almacén le devolvió algo. La que se atrasó por el pago, el transporte o la aprobación, según el último motivo que anotó Logística (también si lo cambió después de que llegó), no cuenta contra el proveedor y se dice aparte; si con ese motivo se corrigió la fecha y tampoco la cumplió, sí cuenta."
        acciones={
          <div className="flex flex-wrap items-center gap-3">
            {edita && <NuevoProveedor padron="elige" />}
            {editaOficina && <NuevoProveedor padron="oficina" />}
            <Link
              href={`/proveedores${verOtros ? `?${verOtros}` : ''}`}
              // Se lleva lo que se está escribiendo, como una pastilla.
              data-filtro=""
              className="text-sm text-acento hover:underline"
            >
              {incluirInactivos ? 'Ver solo activos' : 'Ver también los dados de baja'}
            </Link>
          </div>
        }
      />

      {/* 20 px entre el buscador y la lista, como entre bloques (la escala de la skill diseno). */}
      <div className="space-y-5">
      <BuscadorSimple ruta="/proveedores" etiqueta="Buscar proveedores" marcador="Razón social, RUC o rubro" />

      {llevaOficina && (
        <PastillaFiltro
          ruta="/proveedores"
          clave="de"
          params={params}
          activo={editaOficina ? (params.de === 'todos' || params.de === 'logistica' ? params.de : null) : (padron ?? null)}
          etiqueta="De qué padrón"
          opciones={[
            ...(editaOficina
              ? [
                  { valor: null, etiqueta: 'De Administración' },
                  { valor: 'logistica', etiqueta: 'De Logística' },
                  { valor: 'todos', etiqueta: 'Todos' },
                ]
              : [
                  { valor: null, etiqueta: 'Todos' },
                  { valor: 'oficina', etiqueta: 'De Administración' },
                  { valor: 'logistica', etiqueta: 'De Logística' },
                ]),
          ]}
        />
      )}

      {cumplimiento === null && proveedores.length > 0 && (
        <p role="status" className="text-sm text-aviso">
          No se pudo leer el cumplimiento de los proveedores: el padrón sale sin él. Recarga la página; si continúa, avisa al
          administrador.
        </p>
      )}

      {/* En el teléfono cada proveedor es una ficha con «Editar» y «Dar de baja»
          en un renglón (entrega 4 del plan de orden y diseño): en su columna
          angosta iban uno debajo del otro. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              <TH>Proveedor</TH>
              <TH className="hidden md:table-cell">Documento</TH>
              {/* En el teléfono, contacto y pago bajan a la celda del nombre: así
                  caben el RUC y Editar sin correr la tabla de lado. */}
              {/* Cumplimiento desde 1280 px; contacto y cuentas desde 1700: con un
                  proveedor de Logística, que lleva «Sumar a Administración», la tabla
                  pedía 1 183 px y a 1440 cortaba ese botón. A 1536 tampoco: con una
                  cuenta del BCP («BANCO DE CREDITO DEL PERU · S/ · 191-…») se salía
                  77 px. Hasta ahí, bajan a la celda del nombre. */}
              <TH className="hidden min-[1700px]:table-cell">Contacto</TH>
              <TH className="hidden md:table-cell">Pago</TH>
              <TH className="hidden xl:table-cell">Cumplimiento</TH>
              {verCuentas && <TH className="hidden min-[1700px]:table-cell">Cuentas</TH>}
              {conAcciones && <TH className="md:w-80">Acciones</TH>}
            </tr>
          </TablaCabecera>
          <tbody>
            {proveedores.length === 0 ? (
              <SinDatos
                colSpan={5 + (conAcciones ? 1 : 0) + (verCuentas ? 1 : 0)}
                titulo={busqueda ? 'Ningún proveedor coincide' : padron === 'oficina' ? 'Aún no hay proveedores de Administración' : 'Aún no hay proveedores en el padrón'}
                descripcion={
                  busqueda
                    ? 'Prueba con menos palabras, con el RUC o con una parte del nombre.'
                    : padron === 'oficina'
                      ? llevaOficina
                        ? 'Registra el primero con «Nuevo proveedor de oficina», o suma uno de Logística desde «De Logística».'
                        : 'Administración registra los suyos.'
                    : edita
                      ? 'Registra a quienes les compran: la orden de compra ya no se escribe a mano.'
                      : 'Logística los registra al hacer sus órdenes de compra.'
                }
              />
            ) : (
              proveedores.map((p) => {
                // Cada pieza en un renglón entero: el teléfono partido en el guion se lee mal al marcarlo.
                const contacto = [p.contacto, p.telefono].filter((x): x is string => Boolean(x))
                const pago = condicionDePago(p.condicion_pago, p.dias_credito)
                return (
                  <TR key={p.id} data-proveedor={p.id}>
                    <TD>
                      <p className="font-medium text-texto">
                        {p.razon_social}
                        {!p.activo && (
                          <Insignia tono="neutro" className="ml-2">
                            Dado de baja
                          </Insignia>
                        )}
                        {/* La marca solo en el de Administración: la del de Logística, en casi todas las filas, no diría nada. */}
                        {p.de_administracion && (
                          <Insignia tono="acento" className="ml-2">
                            {p.de_logistica ? 'Administración y Logística' : 'Administración'}
                          </Insignia>
                        )}
                      </p>
                      {(p.nombre_comercial || p.rubro) && (
                        <p className="text-xs text-texto-suave">{[p.nombre_comercial, p.rubro].filter(Boolean).join(' · ')}</p>
                      )}
                      {/* En el teléfono el RUC baja aquí: su columna aparte dejaba el nombre en cuatro renglones. */}
                      <p className="text-xs text-texto-suave md:hidden" data-documento-en-ficha>
                        {[`${p.tipo_documento} ${p.numero_documento}`, pago].join(' · ')}
                      </p>
                      {/* Lo mismo que la columna «Contacto», también cuando no hay: «Sin contacto», no un hueco. */}
                      <div className="text-xs text-texto-suave min-[1700px]:hidden" data-contacto-en-ficha>
                        {contacto.length === 0 && !p.correo ? (
                          <p>Sin contacto</p>
                        ) : (
                          <>
                            {contacto.length > 0 && <p>{piezas(contacto)}</p>}
                            {p.correo && <p>{p.correo}</p>}
                          </>
                        )}
                      </div>
                      {/* Lo mismo que la columna «Cuentas», que no se ve hasta 1700 px. */}
                      {verCuentas && (
                        <div className="mt-1 text-xs text-texto-suave min-[1700px]:hidden" data-cuentas-en-ficha>
                          {p.cuentas.length === 0 ? (
                            <p className="text-aviso">Sin cuenta</p>
                          ) : (
                            p.cuentas.map((c) => (
                              <p key={c.id} className="tabular">
                                {resumenCuenta(c)}
                              </p>
                            ))
                          )}
                          {p.direccion_recojo && <p>Recojo: {p.direccion_recojo}</p>}
                        </div>
                      )}
                      {/* Hasta que cabe su columna (1 280 px), el cumplimiento va aquí, en un renglón. */}
                      {cumplimiento && <Cumplimiento datos={cumplimiento.get(p.id)} enLinea className="mt-1 xl:hidden" />}
                    </TD>
                    <TD className="hidden whitespace-nowrap md:table-cell">
                      <span className="text-texto-suave">{p.tipo_documento} </span><span className="tabular">{p.numero_documento}</span>
                    </TD>
                    <TD className="hidden text-texto-suave min-[1700px]:table-cell">
                      {contacto.length > 0 ? piezas(contacto) : '—'}
                      {p.correo && <p className="text-xs">{p.correo}</p>}
                    </TD>
                    <TD className="hidden whitespace-nowrap text-texto-suave md:table-cell">{pago}</TD>
                    <TD className="hidden xl:table-cell">
                      {cumplimiento ? <Cumplimiento datos={cumplimiento.get(p.id)} /> : <span className="text-texto-tenue">—</span>}
                    </TD>
                    {verCuentas && (
                      <TD className="hidden text-texto-suave min-[1700px]:table-cell">
                        {p.cuentas.length === 0 ? (
                          <span className="text-aviso">Sin cuenta</span>
                        ) : (
                          p.cuentas.map((c) => (
                            <p key={c.id} className="tabular whitespace-nowrap text-xs">
                              {resumenCuenta(c)}
                            </p>
                          ))
                        )}
                        {p.direccion_recojo && <p className="text-xs">Recojo: {p.direccion_recojo}</p>}
                      </TD>
                    )}
                    {conAcciones && (
                      <TD>
                        <AccionesDeFila className="md:justify-start">
                          {(edita || (p.de_administracion && !p.de_logistica)) && (
                            <AccionesProveedor proveedor={p} cuentasVisibles={verCuentas} padron={edita ? 'elige' : 'oficina'} />
                          )}
                          <ProveedorDeOficina proveedor={p} />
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
        ruta="/proveedores"
        pagina={pagina}
        paginas={paginas}
        total={total}
        porPagina={PROVEEDORES_POR_PAGINA}
        params={params}
      />
    </>
  )
}
