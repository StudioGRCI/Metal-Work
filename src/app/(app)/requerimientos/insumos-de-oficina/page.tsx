import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { catalogoDeAlmacen } from '@/lib/datos/atencion-materiales'
import { cargarInsumosDeOficina } from '@/lib/datos/insumos-de-oficina'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { esCategoriaDeOficina, TIPOS_DE_INSUMO_DE_OFICINA, tipoDelCodigoDeOficina } from '@/lib/dominio/insumos-de-oficina'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AltasDeInsumoDeOficina, SacarDeLaBase } from './formulario'

export const metadata = { title: 'Insumos de oficina' }

const RUTA = '/requerimientos/insumos-de-oficina'

/**
 * La base de insumos de Administración (observaciones de Administración,
 * pedido 24): lo que pide su RQ y compra su OC de oficina, aparte de las
 * planchas y los perfiles de Ingeniería. Solo Administración agrega o saca
 * (`requerimientos.administracion`, el mismo que exige la base); quien
 * consulta las compras (`compras.ver`, Gerencia) la ve sin los botones.
 */
export default async function PaginaInsumosDeOficina({ searchParams }: PageProps<'/requerimientos/insumos-de-oficina'>) {
  const perfil = await exigirPermiso(['requerimientos.administracion', 'compras.ver'])
  const edita = puede(perfil, 'requerimientos.administracion')
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : ''
  const tipoPedido = typeof params.tipo === 'string' ? params.tipo.toUpperCase() : null
  const tipo = TIPOS_DE_INSUMO_DE_OFICINA.some((t) => t.codigo === tipoPedido) ? tipoPedido : null

  const [{ insumos, categorias, unidades }, catalogo] = await Promise.all([
    cargarInsumosDeOficina(),
    edita ? catalogoDeAlmacen() : Promise.resolve([]),
  ])

  const enLaBase = new Set(insumos.map((i) => i.id))
  const delCatalogo = catalogo
    .filter((m) => !enLaBase.has(m.id))
    .map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: [m.codigo, m.unidad].filter(Boolean).join(' · ') }))

  const activos = insumos.filter((i) => i.activo)
  const tipoDe = (codigo: string | null) => /^ADM-([A-Z]{3})-/.exec(codigo ?? '')?.[1] ?? null
  const palabras = palabrasDeBusqueda(q)
  const visibles = activos.filter(
    (i) => (!tipo || tipoDe(i.codigo) === tipo) && coincide(palabras, [i.codigo, i.descripcion, i.categoria]),
  )
  const cuantos = (n: number) => (n === 1 ? '1 insumo' : `${n} insumos`)

  return (
    <>
      <EncabezadoPagina
        titulo="Insumos de oficina"
        descripcion={q || tipo ? `${cuantos(visibles.length)} de ${activos.length}` : `${cuantos(activos.length)} en la base de Administración`}
        ayuda="La base de lo que pide el RQ de Administración y compra la OC de tu área: útiles, papelería, equipos y lo demás de la oficina, sin las planchas ni los perfiles del taller. Cada insumo nuevo lleva su código ADM-<tipo>-<categoría>-<número>, como en la hoja de requerimientos de Administración. Un insumo que ya está en el catálogo de Almacén se suma con su código. Sacarlo de la base no lo borra: sigue en el catálogo y en lo que ya se pidió."
        migas={[{ titulo: 'Compras de oficina' }, { titulo: 'Insumos de oficina' }]}
        acciones={
          edita ? <AltasDeInsumoDeOficina categorias={categorias} unidades={unidades} delCatalogo={delCatalogo} /> : undefined
        }
      />

      <div className="space-y-5">
        <BuscadorSimple ruta={RUTA} etiqueta="Buscar un insumo" marcador="Nombre, código o categoría" />
        <PastillaFiltro
          ruta={RUTA}
          clave="tipo"
          params={params}
          activo={tipo ? tipo.toLowerCase() : null}
          etiqueta="Tipo de insumo"
          opciones={[
            { valor: null, etiqueta: `Todos (${activos.length})` },
            ...TIPOS_DE_INSUMO_DE_OFICINA.flatMap((t) => {
              const n = activos.filter((i) => tipoDe(i.codigo) === t.codigo).length
              return n > 0 ? [{ valor: t.codigo.toLowerCase(), etiqueta: `${t.nombre} (${n})` }] : []
            }),
          ]}
        />

        <Tarjeta className="overflow-hidden">
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH>Insumo</TH>
                <TH className="hidden md:table-cell">Código</TH>
                <TH className="hidden md:table-cell">Categoría</TH>
                <TH className="hidden md:table-cell">Unidad</TH>
                {edita && <TH className="md:w-48" />}
              </tr>
            </TablaCabecera>
            <tbody>
              {visibles.length === 0 ? (
                <SinDatos
                  titulo={q || tipo ? 'Ningún insumo coincide' : 'Aún no hay insumos en tu base'}
                  descripcion={
                    q || tipo
                      ? 'Prueba con otra palabra o con «Todos». Si no está, dalo de alta con «Nuevo insumo».'
                      : edita
                        ? 'Da de alta el primero con «Nuevo insumo», o suma uno del catálogo de Almacén.'
                        : 'Administración los da de alta desde esta pantalla.'
                  }
                />
              ) : (
                visibles.map((i) => {
                  const tipoNombre = tipoDelCodigoDeOficina(i.codigo)
                  return (
                    // En el teléfono, el botón va en el renglón del nombre: uno propio por fila casi doblaba la lista.
                    <TR key={i.id} data-insumo-de-oficina={i.codigo ?? ''} className={edita ? 'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto]' : undefined}>
                      <TD>
                        <p className="font-medium text-texto">{i.descripcion}</p>
                        <p className="mt-1 text-xs text-texto-suave md:hidden">
                          {[i.codigo, i.categoria, i.unidad].filter(Boolean).join(' · ')}
                        </p>
                        {tipoNombre && <p className="mt-1 hidden text-xs text-texto-suave md:block">{tipoNombre}</p>}
                      </TD>
                      <TD className="hidden whitespace-nowrap tabular md:table-cell">
                        {i.codigo ?? <span className="text-texto-suave">Sin código</span>}
                      </TD>
                      <TD className="hidden md:table-cell">
                        <span className="flex flex-wrap items-center gap-2">
                          {i.categoria ?? '—'}
                          {!esCategoriaDeOficina(i.categoriaCodigo) && <Insignia tono="neutro">Del catálogo de Almacén</Insignia>}
                        </span>
                      </TD>
                      <TD className="hidden md:table-cell">{i.unidad ?? '—'}</TD>
                      {edita && (
                        <TD>
                          <AccionesDeFila>
                            <SacarDeLaBase id={i.id} descripcion={i.descripcion} />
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
    </>
  )
}
