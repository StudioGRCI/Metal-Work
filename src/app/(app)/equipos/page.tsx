import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { Paginacion } from '@/components/estructura/paginacion'
import { PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import {
  areasDeEquipo,
  categoriasDeEquipo,
  codigosQueSiguen,
  contarEquipos,
  EQUIPOS_POR_PAGINA,
  historiaDeEquipos,
  listarEquipos,
} from '@/lib/datos/equipos'
import { palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { cuantosEquipos, ESTADO_EQUIPO, FILTRO_DE_ESTADO } from '@/lib/dominio/equipos'
import { paginaPedida } from '@/lib/dominio/paginas'
import { fecha } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AccionesEquipo, AvisoDelPadron, CategoriasDeEquipo, NuevoEquipo } from './formulario'
import { LecturaDeEquipos, LosQueMasFallan } from './lectura'

export const metadata = { title: 'Equipos' }

const uno = (valor: string | string[] | undefined) => (typeof valor === 'string' && valor ? valor : undefined)
// Un id con otra forma en la URL no filtra nada, en vez de hacer caer la consulta.
const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaginaEquipos({ searchParams }: PageProps<'/equipos'>) {
  // Cualquiera de los tres basta para leer, igual que la política `ver_equipos`.
  const perfil = await exigirPermiso(['equipos.ver', 'equipos.gestionar', 'equipos.asignar'])
  const params = await searchParams
  const gestiona = puede(perfil, 'equipos.gestionar')
  const asigna = puede(perfil, 'equipos.asignar')

  const busqueda = typeof params.q === 'string' && palabrasDeBusqueda(params.q).length > 0 ? params.q : undefined
  const deBaja = params.ver === 'de-baja'
  const filtroEstado = uno(params.estado)
  const estado = filtroEstado ? FILTRO_DE_ESTADO[filtroEstado] : undefined

  const pedida = uno(params.categoria)
  const categoria = pedida && FORMA_DE_ID.test(pedida) ? pedida : undefined

  const conFiltro = Boolean(busqueda || (!deBaja && (estado || categoria)))
  // La lectura de Gerencia (Plan 16.4), arriba del padrón sin filtros: los
  // parados hoy y los que más fallan. La historia la cuenta la base. Se pide
  // junto con lo demás, sin esperar a la cuenta.
  const pideLectura = !deBaja && !conFiltro

  const [categorias, areas, cuenta, siguientes, lista, historia, parados] = await Promise.all([
    categoriasDeEquipo(),
    areasDeEquipo(),
    contarEquipos(categoria),
    gestiona ? codigosQueSiguen() : Promise.resolve({} as Record<string, string>),
    listarEquipos({
      busqueda,
      estado: deBaja ? undefined : estado,
      categoria: deBaja ? undefined : categoria,
      deBaja,
      pagina: paginaPedida(params.pagina),
    }),
    pideLectura ? historiaDeEquipos() : null,
    pideLectura ? listarEquipos({ estado: 'PARADO' }) : null,
  ])
  const { equipos, total, pagina, paginas } = lista
  const conLectura = pideLectura && cuenta.enUso > 0 && historia !== null && historia.size > 0

  const resumen = deBaja
    ? `${cuantosEquipos(cuenta.deBaja)} ${cuenta.deBaja === 1 ? 'dado' : 'dados'} de baja`
    : cuenta.enUso === 0
      ? 'Todavía no hay equipos en el padrón'
      : [
          `${cuantosEquipos(cuenta.enUso)} en el padrón`,
          cuenta.porEstado.PARADO > 0 ? `${cuenta.porEstado.PARADO} ${cuenta.porEstado.PARADO === 1 ? 'parado' : 'parados'}` : null,
          cuenta.porEstado.CON_OBSERVACION > 0 ? `${cuenta.porEstado.CON_OBSERVACION} con observación` : null,
        ]
          .filter(Boolean)
          .join(' · ')

  // Quien lleva el padrón entra a buscar un equipo: en el teléfono, lo que es solo para leer va después de la lista.
  const llevaElPadron = gestiona || asigna
  const columnas = 5 + (llevaElPadron ? 1 : 0)
  const categoriasConEquipos = categorias.filter((c) => (cuenta.porCategoria[c.id] ?? 0) > 0 || c.id === categoria)

  // Cambiar la categoría conserva lo demás de la URL y vuelve a la primera página, como las pastillas.
  const conCategoria = (id: string | null) => {
    const query = new URLSearchParams()
    for (const [clave, valor] of Object.entries(params)) {
      if (clave !== 'categoria' && clave !== 'pagina' && typeof valor === 'string' && valor) query.set(clave, valor)
    }
    if (id) query.set('categoria', id)
    return query.size > 0 ? `/equipos?${query}` : '/equipos'
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Equipos"
        descripcion={resumen}
        ayuda="El padrón de máquinas, herramientas y equipos de cómputo de la planta. Lo lleva Mantenimiento; Almacén anota quién tiene cada uno. Un equipo no se borra: se da de baja desde «Editar», y si fue un error se reactiva diciendo por qué."
        acciones={
          <div className="flex flex-wrap items-center gap-3">
            {gestiona && <NuevoEquipo categorias={categorias} areas={areas} siguientes={siguientes} />}
            {gestiona && <CategoriasDeEquipo categorias={categorias} />}
          </div>
        }
      />

      {llevaElPadron && <AvisoDelPadron />}
      {conLectura && historia && (
        <LecturaDeEquipos
          parados={parados?.equipos ?? []}
          totalParados={parados?.total ?? 0}
          historia={historia}
          fallanAbajo={llevaElPadron}
        />
      )}
      {/* 20 px entre los filtros y la lista, como entre bloques (la escala de la skill diseno). */}
      <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 grow basis-72 sm:max-w-xl">
            <BuscadorSimple ruta="/equipos" etiqueta="Buscar equipos" marcador="Código, nombre, marca o serie" />
          </div>
          {!deBaja && categoriasConEquipos.length > 1 && (
            <SeleccionDeFiltro
              etiqueta="Categoría"
              className="w-full sm:w-72"
              opciones={[
                { etiqueta: 'Todas las categorías', href: conCategoria(null), activa: !categoria },
                ...categoriasConEquipos.map((c) => ({
                  etiqueta: `${c.nombre} (${cuenta.porCategoria[c.id] ?? 0})`,
                  href: conCategoria(c.id),
                  activa: categoria === c.id,
                })),
              ]}
            />
          )}
        </div>
        {(cuenta.enUso > 0 || cuenta.deBaja > 0 || deBaja) && (
          <PastillaFiltro
            ruta="/equipos"
            clave="estado"
            params={params}
            activo={deBaja ? 'de-baja' : estado ? filtroEstado : null}
            etiqueta="Estado del equipo"
            opciones={[
              { valor: null, etiqueta: `Todos (${cuenta.deLaCategoria.total})` },
              { valor: 'parados', etiqueta: `Parados (${cuenta.deLaCategoria.porEstado.PARADO})` },
              { valor: 'con-observacion', etiqueta: `Con observación (${cuenta.deLaCategoria.porEstado.CON_OBSERVACION})` },
              { valor: 'operativos', etiqueta: `Operativos (${cuenta.deLaCategoria.porEstado.OPERATIVO})` },
              ...(cuenta.deBaja > 0 || deBaja
                ? [{ valor: 'de-baja', clave: 'ver', etiqueta: `Dados de baja (${cuenta.deBaja})` }]
                : []),
            ]}
          />
        )}
      </div>

      {/* En el teléfono cada equipo es una ficha con sus botones en un renglón
          (la lista común, entrega 4 del plan de orden y diseño): iban de a dos
          en una rejilla, con «A cargo de» solo en el renglón de abajo. */}
      <Tarjeta className="overflow-hidden">
        <Tabla apilada>
          <TablaCabecera>
            <tr>
              {/* Su ancho: a 1024 el nombre quedaba en 94 px, seis renglones. */}
              <TH className="md:w-1/4">Equipo</TH>
              {/* En el teléfono, categoría, área, quién lo tiene y el estado bajan
                  a la celda del equipo: así caben sin correr la tabla de lado. */}
              <TH className="hidden md:table-cell">Categoría</TH>
              <TH className="hidden md:table-cell">Área y ubicación</TH>
              <TH className="hidden xl:table-cell">A cargo de</TH>
              <TH className="hidden md:table-cell">{deBaja ? 'Baja' : 'Estado'}</TH>
              {llevaElPadron && <TH className="md:w-80">Acciones</TH>}
            </tr>
          </TablaCabecera>
          <tbody>
            {equipos.length === 0 ? (
              <SinDatos
                colSpan={columnas}
                titulo={
                  conFiltro
                    ? 'Ningún equipo coincide'
                    : deBaja
                      ? 'No hay equipos dados de baja'
                      : 'Aún no hay equipos en el padrón'
                }
                descripcion={
                  conFiltro
                    ? 'Prueba con menos palabras, con el código o quitando un filtro.'
                    : deBaja
                      ? 'Los que se den de baja quedan aquí, con su motivo.'
                      : gestiona
                        ? 'Registra el primero con «Nuevo equipo»: si dejas el código vacío, toma el que sigue en su categoría.'
                        : 'Mantenimiento los registra; aquí aparecerán.'
                }
              />
            ) : (
              equipos.map((e) => {
                const def = ESTADO_EQUIPO[e.estado]
                const donde = [e.area?.nombre, e.ubicacion].filter(Boolean).join(' · ')
                const series = [e.serie_maquina && `Serie ${e.serie_maquina}`, e.serie_cabezal && `Cabezal ${e.serie_cabezal}`].filter(Boolean).join(' · ')
                const estadoODeBaja = e.activo ? (
                  <>
                    <Insignia tono={def.tono}>{def.etiqueta}</Insignia>
                    {e.estado !== 'OPERATIVO' && (
                      <>
                        <p className="mt-1 text-xs text-texto">{e.estado_nota}</p>
                        <p className="text-xs text-texto-suave">Desde el {fecha(e.estado_desde)}</p>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <Insignia tono="neutro">Dado de baja</Insignia>
                    <p className="mt-1 text-xs text-texto">{e.baja_motivo}</p>
                    <p className="text-xs text-texto-suave">
                      Desde el {fecha(e.dado_de_baja_en)}
                      {e.baja && ` · por ${[e.baja.nombres, e.baja.apellidos].filter(Boolean).join(' ')}`}
                    </p>
                  </>
                )
                return (
                  <TR key={e.id}>
                    <TD>
                      {/* El código lleva a su historia: averías, tiempo parado y repetidas. */}
                      <Link href={`/equipos/${e.id}`} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                        <span>
                          <span className="tabular">{e.codigo}</span>
                          <span className="font-normal text-texto-suave"> · </span>
                          {e.descripcion}
                        </span>
                      </Link>
                      {(e.marca || series) && <p className="text-xs text-texto-suave">{[e.marca, series].filter(Boolean).join(' · ')}</p>}
                      <p className="text-xs text-texto-suave md:hidden">{[e.categoria?.nombre, donde].filter(Boolean).join(' · ')}</p>
                      {e.a_cargo_de && <p className="text-xs text-texto-suave xl:hidden">A cargo de {e.a_cargo_de}</p>}
                      <div className="mt-1.5 md:hidden">{estadoODeBaja}</div>
                    </TD>
                    <TD className="hidden text-texto-suave md:table-cell">{e.categoria?.nombre ?? '—'}</TD>
                    <TD className="hidden text-texto-suave md:table-cell">{donde || <span className="text-aviso">Sin área</span>}</TD>
                    <TD className="hidden text-texto-suave xl:table-cell">{e.a_cargo_de ?? '—'}</TD>
                    <TD className="hidden md:table-cell">{estadoODeBaja}</TD>
                    {llevaElPadron && (
                      <TD>
                        <AccionesDeFila className="md:justify-start">
                          <AccionesEquipo equipo={e} gestiona={gestiona} asigna={asigna} categorias={categorias} areas={areas} />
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

      <Paginacion ruta="/equipos" pagina={pagina} paginas={paginas} total={total} porPagina={EQUIPOS_POR_PAGINA} params={params} />

      {/* En el monitor va arriba, al lado de «Parados hoy». */}
      {conLectura && historia && llevaElPadron && <LosQueMasFallan historia={historia} plegada className="mt-5 lg:hidden" />}
    </>
  )
}
