import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PASTILLAS_PARA_LISTA, PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { SeccionDesplegable } from '@/components/ui/seccion-desplegable'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import {
  CLASES_DE_AJUSTE,
  TOPE_DE_CAMBIOS,
  cambiosDeInventario,
  familiasDelCatalogo,
  filtrosDeInventario,
  enlacesDeFotos,
  inventarioPorFamilia,
  subfamiliasDelAlmacen,
  type CambioDeInventario,
  type ClaseDeAjuste,
  type MaterialDelInventario,
} from '@/lib/datos/inventario'
import { paresAnotados, paresRevisados, type ParRevisado } from '@/lib/datos/repetidos'
import { ALMACENES, ORDEN_ALMACENES } from '@/lib/dominio/almacen'
import { coincideConPlural, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import {
  SIN_SUBFAMILIA,
  VER_INVENTARIO,
  VER_POR_OMISION,
  direccionDelMaterial,
  elegirDelInventario,
  filtroDeLaDireccion,
  huellaDeLaLista,
  pideLasFotos,
  type VerInventario,
} from '@/lib/dominio/inventario'
import { proveedorEnUnaLinea } from '@/lib/dominio/proveedor-de-material'
import { paresPorVer, type ParAnotado } from '@/lib/dominio/repetidos'
import { cantidad, fechaHora } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { CompartirInventario, EstadoDeCompartir } from './compartir'
import { ListaAjustable, type FilaDelInventario } from './lista-ajustable'
import { ListaDeRepetidos, VolverARevisar, type LadoDelPar } from './repetidos'
import { SubfamiliaNueva } from './subfamilia-nueva'

export const metadata = { title: 'Inventario por familia' }

const RUTA = '/almacen/inventario'
const POR_CLASIFICAR = 'POR_CLASIFICAR'
/** Lo que se muestra de la búsqueda sin familia: más, y la lista ya no se recorre. */
const TOPE_DE_BUSQUEDA = 200
/** Las familias sin foto que se nombran en la sección plegada: con todas, el resumen medía media pantalla en el teléfono. */
const NOMBRES_A_LA_VISTA = 4

/**
 * El inventario por familia (entrega 2 del plan del 2026-12-09, aprobado por
 * StudioGRCI): Almacén pidió dejar el Excel y ajustar a mano la cantidad de lo
 * que maneja —la pintura, los neumáticos, la pernería, los accesorios—, con
 * cada cambio anotado. Elige una familia, sube o baja las cantidades y las
 * guarda juntas; cada una queda en el kardex como ajuste (migración
 * 20261210300000). Gerencia ve lo mismo sin los mandos.
 *
 * Desde el 2026-12-22 abre con los que tienen foto; los demás esperan en «Falta
 * la foto». «Repetidos» trae el mismo producto con dos códigos, para unirlos, y
 * cada material dice a quién se le compra (migración 20261230500000).
 */
export default async function PaginaInventario({ searchParams }: PageProps<'/almacen/inventario'>) {
  const perfil = await exigirPermiso('almacen.ver')
  const ajusta = puede(perfil, 'almacen.ajustar')
  const clasifica = puede(perfil, 'almacen.recibir')
  const params = await searchParams
  const vista = params.vista === 'cambios' || params.vista === 'repetidos' ? params.vista : 'lista'

  const pestanas = (familia: string | null, repetidos: number | null) => (
    <PastillaFiltro
      ruta={RUTA}
      clave="vista"
      params={familia ? { familia } : {}}
      activo={vista === 'lista' ? null : vista}
      etiqueta="Qué mostrar"
      opciones={[
        { valor: null, etiqueta: 'Inventario' },
        { valor: 'repetidos', etiqueta: repetidos ? `Repetidos (${repetidos})` : 'Repetidos' },
        { valor: 'cambios', etiqueta: 'Cambios' },
      ]}
    />
  )
  const encabezado = (familia: string | null) => (
    <EncabezadoPagina
      titulo="Inventario por familia"
      ayuda={
        vista === 'repetidos'
          ? `El mismo producto con dos códigos: se cuenta dos veces y se compra de más. ${clasifica ? 'Si son el mismo, elige qué código queda y cuánto hay en total; si no, di que son distintos. ' : 'Almacén dice si son el mismo o si son distintos. '}El que se une sale del catálogo y conserva su historial en el kardex. Si se unió por error, Diseño lo reactiva en «Materiales» y el par vuelve a esta lista; revisa entonces la cantidad de los dos y el mínimo del que quedó, que pudo heredar el del otro.`
          : ajusta
            ? 'Abre con los materiales que tienen foto; los demás esperan en «Falta la foto» y pasan a la lista al ponérsela, tocando el cuadro de la cámara al lado del nombre. Elige una familia, sube o baja la cantidad de cada material y guarda los cambios juntos. Cada cambio queda en el kardex como ajuste, con lo que pasó, tu nombre y la hora; no se borra: si algo quedó mal, se corrige con otro cambio. Lo escrito no se pierde al buscar o filtrar dentro de la familia: la barra de abajo lo sigue contando. «Cambios» muestra todo lo que se ajustó a mano. Cambiar o quitar una foto deja la anterior guardada.'
            : 'La cantidad de cada material por familia, tal como la registra Almacén en su kardex. Abre con los que tienen foto; los demás están en «Falta la foto» hasta que Almacén se la ponga. Toca la foto para verla en grande. «Cambios» muestra lo que Almacén ajustó a mano, con quién y cuándo.'
      }
      // Con familia, la miga vuelve a todas: en el teléfono no hace falta otro botón.
      migas={[{ titulo: 'Almacén' }, familia ? { titulo: 'Inventario por familia', ruta: RUTA } : { titulo: 'Inventario por familia' }, ...(familia ? [{ titulo: familia }] : [])]}
      acciones={
        <EnlaceBoton href="/almacen/kardex" variante="secundario">
          Abrir el kardex
        </EnlaceBoton>
      }
    />
  )

  if (vista === 'cambios') {
    const filtros = filtrosDeInventario(params)
    // En paralelo y sin leer el inventario entero: aquí solo hacen falta los nombres de las familias.
    const [familias, cambios] = await Promise.all([familiasDelCatalogo(), cambiosDeInventario(filtros)])
    const familia = familias.find((f) => f.id === filtros.familia) ?? null
    return (
      <>
        {encabezado(null)}
        <div className="space-y-5">
          <div className="space-y-3">
            {pestanas(familia?.id ?? null, null)}
            <GrupoDeFiltro rotulo="Familia" opciones={familias.length + 1}>
              <PastillaFiltro
                ruta={RUTA}
                clave="familia"
                params={{ vista: 'cambios', ...(filtros.desde ? { desde: filtros.desde } : {}), ...(filtros.hasta ? { hasta: filtros.hasta } : {}) }}
                activo={familia?.id ?? null}
                etiqueta="De qué familia"
                opciones={[{ valor: null, etiqueta: 'Todas las familias' }, ...familias.map((f) => ({ valor: f.id, etiqueta: f.nombre }))]}
              />
            </GrupoDeFiltro>
            {/* Un formulario de consulta: cambia la dirección y no escribe nada. */}
            <form key={`${filtros.desde ?? ''}-${filtros.hasta ?? ''}-${familia?.id ?? ''}`} method="get" action={RUTA} className="flex flex-wrap items-end gap-3" data-fechas-cambios="">
              <input type="hidden" name="vista" value="cambios" />
              {familia && <input type="hidden" name="familia" value={familia.id} />}
              <Campo etiqueta="Desde" htmlFor="cambios-desde" className="w-40">
                <Entrada id="cambios-desde" name="desde" type="date" defaultValue={filtros.desde ?? ''} />
              </Campo>
              <Campo etiqueta="Hasta" htmlFor="cambios-hasta" className="w-40">
                <Entrada id="cambios-hasta" name="hasta" type="date" defaultValue={filtros.hasta ?? ''} />
              </Campo>
              <Boton type="submit" variante="contorno">Ver esas fechas</Boton>
              {(filtros.desde || filtros.hasta) && (
                <EnlaceBoton href={`${RUTA}?vista=cambios${familia ? `&familia=${familia.id}` : ''}`} variante="fantasma">
                  Todas las fechas
                </EnlaceBoton>
              )}
            </form>
          </div>
          <Tarjeta className="overflow-hidden">
            <TarjetaCabecera
              titulo="Cambios a mano"
              descripcion={
                cambios.length >= TOPE_DE_CAMBIOS
                  ? `Los ${TOPE_DE_CAMBIOS} más recientes: elige las fechas para ver los de antes`
                  : cambios.length === 1
                    ? '1 cambio'
                    : `${cambios.length} cambios`
              }
            />
            <TablaDeCambios cambios={cambios} />
          </Tarjeta>
        </div>
      </>
    )
  }

  const [{ materiales: todos, sinEnCamino, sinFotos, sinProveedores }, subfamilias, anotados] = await Promise.all([
    inventarioPorFamilia(),
    subfamiliasDelAlmacen(),
    // En su pestaña, sin ellos no hay nada que mostrar; en la lista, solo falta la cuenta.
    vista === 'repetidos'
      ? paresAnotados()
      : paresAnotados().catch((e: unknown) => {
          console.error(e)
          return null
        }),
  ])
  const avisoSinFotos = sinFotos && (
    <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-sin-fotos="">
      No se pudieron leer las fotos de los materiales. Recarga la pantalla para verlas.
    </p>
  )
  const avisoSinProveedores = sinProveedores && (
    <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-sin-proveedores="">
      No se pudo leer a quién se le compra cada material. Recarga la pantalla para verlo.
    </p>
  )

  if (vista === 'repetidos') {
    return (
      <>
        {encabezado(null)}
        <Repetidos
          todos={todos}
          anotados={anotados ?? []}
          params={params}
          une={clasifica && ajusta}
          revisa={clasifica}
          cuentaId={perfil.id}
          pestanas={pestanas}
          avisos={
            <>
              {avisoSinFotos}
              {avisoSinProveedores}
            </>
          }
        />
      </>
    )
  }

  const repetidos = anotados && paresPorVer(todos, anotados).length
  // La misma elección que el PDF y el Excel: lo que se comparte es lo que se ve.
  // Sin las fotos leídas se ve todo: «Con foto» saldría vacío.
  const elegido = elegirDelInventario(todos, subfamilias, params, { sinFotos })
  // Sin las fotos leídas no se ofrece ponerlas: la base rechazaría la de un material que sí tiene.
  const fotos = { pone: clasifica && !sinFotos, cuentaId: perfil.id }
  const { q, familias } = elegido
  const avisoSinEnCamino = sinEnCamino && ajusta && (
    <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto">
      No se pudo leer lo que viene en camino: al guardar no se avisará si un material tiene una compra por llegar.
    </p>
  )

  // Sin familia: las tarjetas de cada una, por almacén, o lo buscado en todas.
  if (elegido.familia === null) {
    // Lo buscado se encuentra tenga foto o no, primero lo que la tiene.
    const buscados = sinFotos ? elegido.buscados : [...elegido.buscados.filter((m) => m.foto), ...elegido.buscados.filter((m) => !m.foto)]
    const enlaces = q ? await enlacesDeFotos(fotosDe(buscados.slice(0, TOPE_DE_BUSQUEDA))) : {}
    const conCuentas = [...familias.values()]
      .map((f) => {
        const de = todos.filter((m) => m.familiaId === f.id)
        return { ...f, total: de.length, conSaldo: de.filter((m) => m.existencia > 0).length, conFoto: de.filter((m) => m.foto).length }
      })
      .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
    // Sin las fotos leídas, todas las familias en su almacén, como si la tuvieran.
    const aLaVista = conCuentas.filter((f) => sinFotos || f.conFoto > 0)
    const sinNinguna = conCuentas.filter((f) => !sinFotos && f.conFoto === 0)
    const grupos = [...ORDEN_ALMACENES, POR_CLASIFICAR as typeof POR_CLASIFICAR]
      .map((a) => ({ almacen: a, familias: aLaVista.filter((f) => (a === POR_CLASIFICAR ? f.almacen === null : f.almacen === a)) }))
      .filter((g) => g.familias.length > 0)
    return (
      <>
        {encabezado(null)}
        <div className="space-y-5">
          <div className="space-y-3">
            {pestanas(null, repetidos)}
            <BuscadorSimple ruta={RUTA} etiqueta="Buscar un material" marcador="Material, código, familia o proveedor" />
          </div>
          {avisoSinFotos}
          {q && avisoSinProveedores}
          {q ? (
            <Tarjeta>
              <TarjetaCabecera
                titulo={`Lo encontrado con «${q}»`}
                descripcion={[
                  buscados.length > TOPE_DE_BUSQUEDA
                    ? `Los primeros ${TOPE_DE_BUSQUEDA} de ${buscados.length}: escribe más o elige la familia`
                    : buscados.length === 1
                      ? '1 material'
                      : `${buscados.length} materiales`,
                  // Se ajusta dentro de su familia: ahí lo escrito se guarda en la pestaña y la barra lo cuenta.
                  ajusta ? 'para ajustar, entra a su familia' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
              <ListaAjustable
                clave={`inventario:${perfil.id}:busqueda`}
                materiales={buscados.slice(0, TOPE_DE_BUSQUEDA).map((m) => ({
                  ...aFila(m, enlaces),
                  ...(m.familiaId ? { ir: { href: direccionDelMaterial(RUTA, m), texto: `${ajusta ? 'Ajustar' : 'Ver'} en ${m.familia}` } } : {}),
                  subfamilia: m.subfamilia ? `${m.familia} › ${m.subfamilia}` : m.familia,
                }))}
                ajusta={false}
                confirma={clasifica}
                clasifica={false}
                subfamilias={[]}
                fotos={fotos}
                vacio={{ titulo: `Nada con «${q}»`, descripcion: 'Prueba con otra palabra o con el código del material.' }}
              />
            </Tarjeta>
          ) : conCuentas.length === 0 ? (
            <Tarjeta>
              <SinDatos enTabla={false} titulo="No hay materiales activos" descripcion="Aparecen aquí apenas Almacén da de alta el primero." />
            </Tarjeta>
          ) : (
            <>
              {grupos.map((g) => (
                <section key={g.almacen} className="space-y-3" data-almacen={g.almacen}>
                  <h2 className="text-sm font-semibold text-texto">{g.almacen === POR_CLASIFICAR ? 'Por clasificar' : ALMACENES[g.almacen].etiqueta}</h2>
                  <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {g.familias.map((f) => (
                      <TarjetaDeFamilia key={f.id} familia={f} href={`${RUTA}?familia=${f.id}`} sinFotos={sinFotos} />
                    ))}
                  </ul>
                </section>
              ))}
              {sinNinguna.length > 0 && (
                // Plegada: pidieron ver solo los que tienen foto. El resumen nombra las primeras.
                <SeccionDesplegable
                  id="falta-la-foto"
                  titulo={sinNinguna.length === 1 ? 'Falta la foto: 1 familia' : `Falta la foto: ${sinNinguna.length} familias`}
                  descripcion={`${sinNinguna.slice(0, NOMBRES_A_LA_VISTA).map((f) => f.nombre).join(', ')}${
                    sinNinguna.length > NOMBRES_A_LA_VISTA ? ` y ${sinNinguna.length - NOMBRES_A_LA_VISTA} más` : ''
                  }. Pasan arriba con la primera foto.`}
                  abierta={grupos.length === 0}
                >
                  <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-almacen="SIN_FOTO">
                    {sinNinguna.map((f) => (
                      <TarjetaDeFamilia key={f.id} familia={f} href={`${RUTA}?familia=${f.id}&ver=sin-foto`} sinFotos={false} />
                    ))}
                  </ul>
                </SeccionDesplegable>
              )}
            </>
          )}
        </div>
      </>
    )
  }

  // Con familia: subfamilia, qué ver y la lista.
  const { familia, deLaFamilia, subsDeLaFamilia, sub, nombreSub, enLaSub, ver, orden } = elegido
  const sinClaves = (...claves: string[]) => Object.fromEntries(Object.entries(params).filter(([k]) => !claves.includes(k)))
  // Cada subfamilia cuenta lo que se verá al tocarla, con el «Mostrar» que está
  // puesto. La que se queda en 0 no se quita: ahí esperan los que no tienen foto.
  const conEste = (materiales: MaterialDelInventario[]) => materiales.filter(VER_INVENTARIO[ver].cumple).length
  const sinSub = deLaFamilia.filter((m) => m.subfamiliaId === null)
  const opcionesDeSub = [
    { valor: null, etiqueta: `Toda la familia (${conEste(deLaFamilia)})` },
    ...subsDeLaFamilia
      .map((s) => ({ s, suyos: deLaFamilia.filter((m) => m.subfamiliaId === s.id) }))
      .filter(({ s, suyos }) => suyos.length > 0 || s.id === sub)
      .map(({ s, suyos }) => ({ valor: s.id, etiqueta: `${s.nombre} (${conEste(suyos)})` })),
    ...(sinSub.length > 0 || sub === SIN_SUBFAMILIA ? [{ valor: SIN_SUBFAMILIA, etiqueta: `Sin subfamilia (${conEste(sinSub)})` }] : []),
  ]
  // Los que esta misma lista tendría si ya tuvieran su foto.
  const sinSuFoto = ver === 'con-foto' ? enLaSub.length - orden.length : 0
  // La primera es la que sale sin elegir nada, y no va en la dirección.
  const porOmision: VerInventario = sinFotos ? 'todo' : VER_POR_OMISION
  const opcionesDeVer = (Object.keys(VER_INVENTARIO) as VerInventario[])
    .filter((v) => !(sinFotos && pideLasFotos(v)))
    .map((v) => ({
      valor: v === porOmision ? null : v,
      etiqueta: `${VER_INVENTARIO[v].etiqueta} (${enLaSub.filter(VER_INVENTARIO[v].cumple).length})`,
    }))
  const conVer = (v: VerInventario) =>
    `${RUTA}?${new URLSearchParams([
      ...Object.entries(sinClaves('ver')).flatMap(([k, x]) => (typeof x === 'string' ? [[k, x]] : [])),
      ...(v === porOmision ? [] : [['ver', v]]),
    ]).toString()}`
  // Lo que se comparte es lo de esta dirección: la familia y sus filtros. La
  // huella cambia al guardar un ajuste, y con ella el PDF ya preparado deja de valer.
  const direccion = filtroDeLaDireccion(elegido)
  const version = `${direccion}|${huellaDeLaLista(orden)}`
  const claveDeLaLista = `inventario:${perfil.id}:${familia.id}`
  const enlaces = await enlacesDeFotos(fotosDe(orden))
  // Clasificar va solo con el filtro de lo que falta: en cada fila, el selector
  // se repetía y dejaba de llamar la atención (auditoría de diseño).
  // O con «Clasificar»: cada fila pone o cambia su subfamilia (las llantas aparte de los aros).
  const modoClasificar = params.clasificar === '1'
  const clasificando = clasifica && (modoClasificar || sub === SIN_SUBFAMILIA || ver === 'sin-subfamilia')

  return (
    <>
      {encabezado(familia.nombre)}
      <div className="space-y-5">
        <div className="space-y-3">
          {pestanas(familia.id, repetidos)}
          <BuscadorSimple ruta={RUTA} etiqueta="Buscar en la familia" marcador="Material, código o proveedor" />
          {opcionesDeSub.length > 1 && (
            <GrupoDeFiltro rotulo="Subfamilia" opciones={opcionesDeSub.length}>
              <PastillaFiltro ruta={RUTA} clave="sub" params={sinClaves('sub')} activo={sub} etiqueta="Qué subfamilia mostrar" opciones={opcionesDeSub} />
            </GrupoDeFiltro>
          )}
          <GrupoDeFiltro rotulo="Mostrar" opciones={opcionesDeVer.length}>
            <PastillaFiltro ruta={RUTA} clave="ver" params={sinClaves('ver')} activo={ver === porOmision ? null : ver} etiqueta="Qué materiales mostrar" opciones={opcionesDeVer} />
          </GrupoDeFiltro>
        </div>

        {avisoSinEnCamino}
        {avisoSinFotos}
        {avisoSinProveedores}
        {clasificando && <SubfamiliaNueva familiaId={familia.id} familia={familia.nombre} />}

        <Tarjeta data-lista-familia={familia.nombre}>
          {/* Sin `overflow-hidden`: con él, la barra de cambios no queda pegada abajo al bajar por la lista. */}
          <TarjetaCabecera
            titulo={nombreSub ? `${familia.nombre} › ${nombreSub}` : familia.nombre}
            descripcion={
              <>
                {orden.length === 1 ? '1 material' : `${orden.length} materiales`}
                {ver === 'con-foto' && ' con foto'}
                {sinSuFoto > 0 && orden.length > 0 && (
                  <>
                    {' · '}
                    <Link
                      href={conVer('sin-foto')}
                      className="inline-flex min-h-11 items-center font-medium text-acento hover:underline md:min-h-0 pointer-coarse:min-h-11"
                      data-les-falta-la-foto={sinSuFoto}
                    >
                      {sinSuFoto === 1 ? 'a 1 le falta la foto' : `a ${sinSuFoto} les falta la foto`}
                    </Link>
                  </>
                )}
              </>
            }
            // Lo de una vez va en la cabecera de la lista, no encima de ella: en el teléfono la empujaba.
            acciones={
              <>
                <CompartirInventario
                  key={version}
                  direccion={direccion}
                  version={version}
                  familia={nombreSub ? `${familia.nombre} › ${nombreSub}` : familia.nombre}
                  vacio={orden.length === 0}
                  clave={claveDeLaLista}
                  ids={orden.map((m) => m.id)}
                />
                {clasifica && (
                  <EnlaceBoton
                    href={`${RUTA}?${new URLSearchParams(
                      Object.entries({ ...sinClaves('clasificar'), ...(modoClasificar ? {} : { clasificar: '1' }) }).flatMap(([k, v]) =>
                        typeof v === 'string' ? [[k, v]] : [],
                      ),
                    ).toString()}`}
                    variante={modoClasificar ? 'secundario' : 'contorno'}
                    tamano="sm"
                    data-modo-clasificar=""
                  >
                    {modoClasificar ? 'Terminar de clasificar' : 'Clasificar'}
                  </EnlaceBoton>
                )}
              </>
            }
          />
          <EstadoDeCompartir key={version} version={version} />
          <ListaAjustable
            clave={claveDeLaLista}
            verTodos={q || sub || ver !== 'todo' ? `${RUTA}?familia=${familia.id}${porOmision === 'todo' ? '' : '&ver=todo'}` : undefined}
            materiales={orden.map((m) => aFila(m, enlaces))}
            ajusta={ajusta}
            confirma={clasifica}
            clasifica={clasificando}
            subfamilias={subsDeLaFamilia.map((s) => ({ id: s.id, nombre: s.nombre }))}
            fotos={fotos}
            vacio={
              ver === 'con-foto' && enLaSub.length > 0
                ? {
                    titulo: q ? `Nada con «${q}» entre los que tienen foto` : 'Ninguno tiene foto todavía',
                    descripcion: enLaSub.length === 1 ? 'Hay 1 que espera su foto.' : `Hay ${enLaSub.length} que esperan su foto.`,
                    accion: (
                      <EnlaceBoton href={conVer('sin-foto')} variante="contorno">
                        Ver los que faltan
                      </EnlaceBoton>
                    ),
                  }
                : ver === 'sin-foto' && enLaSub.length > 0
                  ? { titulo: 'Todos tienen su foto', descripcion: 'No falta ninguna con este filtro.' }
                  : q
                    ? { titulo: `Nada con «${q}» en ${familia.nombre}`, descripcion: 'Prueba con otra palabra, o búscalo en todas las familias.' }
                    : { titulo: 'Nada con este filtro', descripcion: 'Elige otra subfamilia o «Todo».' }
            }
          />
        </Tarjeta>
      </div>
    </>
  )
}

function aFila(m: MaterialDelInventario, enlaces: Record<string, string>): FilaDelInventario {
  return {
    id: m.id,
    codigo: m.codigo,
    descripcion: m.descripcion,
    unidad: m.unidad,
    unidadPorConfirmar: m.unidadPorConfirmar,
    subfamiliaId: m.subfamiliaId,
    subfamilia: m.subfamilia,
    existencia: m.existencia,
    libre: m.libre,
    separado: m.separado,
    codigos: m.porCodigo.map((c) => c.codigo),
    stockMinimo: m.stockMinimo,
    enCamino: m.enCamino,
    enCaminoOcs: m.enCaminoOcs,
    foto: m.foto ? { ruta: m.foto, url: enlaces[m.foto] ?? null } : null,
    proveedor: m.proveedor ? proveedorEnUnaLinea(m.proveedor) : null,
  }
}

/** Una familia del índice: cuántos tienen foto, a cuántos les falta y lo que hay en total. */
function TarjetaDeFamilia({
  familia: f,
  href,
  sinFotos,
}: {
  familia: { nombre: string; total: number; conSaldo: number; conFoto: number }
  href: string
  sinFotos: boolean
}) {
  const faltan = f.total - f.conFoto
  return (
    <li>
      <Link
        href={href}
        className="block h-full rounded-[var(--radius-base)] border border-borde bg-superficie p-4 transition-colors hover:border-acento hover:bg-superficie-2"
        data-familia={f.nombre}
      >
        <p className="font-medium text-texto">{f.nombre}</p>
        {!sinFotos && f.conFoto > 0 && (
          <p className="mt-1 text-sm text-texto" data-con-foto={f.conFoto}>
            <span className="tabular">{f.conFoto}</span> con foto
            {faltan > 0 && (
              <span className="text-texto-suave">
                {' '}
                · <span className="tabular">{faltan}</span> sin foto
              </span>
            )}
          </p>
        )}
        <p className="mt-1 text-xs text-texto-suave">
          <span className="tabular">{f.total}</span> {f.total === 1 ? 'material' : 'materiales'} · <span className="tabular">{f.conSaldo}</span> con saldo
        </p>
      </Link>
    </li>
  )
}

/**
 * La pestaña «Repetidos»: los pares por revisar, por familia, y abajo lo que ya
 * se decidió. Los ve quien ve el inventario; los resuelve Almacén.
 */
async function Repetidos({
  todos,
  anotados,
  params,
  une,
  revisa,
  cuentaId,
  pestanas,
  avisos,
}: {
  todos: MaterialDelInventario[]
  anotados: ParAnotado[]
  params: Record<string, string | string[] | undefined>
  une: boolean
  revisa: boolean
  cuentaId: string
  pestanas: (familia: string | null, repetidos: number | null) => React.ReactNode
  avisos: React.ReactNode
}) {
  const pares = paresPorVer(todos, anotados)
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 80) : ''
  const palabras = palabrasDeBusqueda(q)
  const dice = (...campos: (string | null)[]) => palabras.length === 0 || coincideConPlural(palabras, campos)
  // Cada lado por separado: con los dos juntos, «1/8 7» encontraba el par de un 1/8 y un 7.
  const buscados = pares.filter((p) => [p.queda, p.repetido].some((m) => dice(m.descripcion, m.codigo, m.familia, m.proveedor?.nombre ?? null)))
  const familias = new Map<string, { nombre: string; n: number }>()
  for (const { queda: m } of buscados) familias.set(m.familiaId, { nombre: m.familia, n: (familias.get(m.familiaId)?.n ?? 0) + 1 })
  const familia = typeof params.familia === 'string' && familias.has(params.familia) ? params.familia : null
  const mostrados = buscados
    .filter((p) => familia === null || p.queda.familiaId === familia)
    // El orden dentro de cada familia ya viene de `paresPorVer`.
    .sort((a, b) => a.queda.familia.localeCompare(b.queda.familia, 'es'))
  const [enlaces, revisados] = await Promise.all([
    enlacesDeFotos(fotosDe(mostrados.flatMap((p) => [p.queda, p.repetido]))),
    paresRevisados().catch((e: unknown) => {
      console.error(e)
      return null
    }),
  ])
  const lado = (m: MaterialDelInventario): LadoDelPar => ({
    id: m.id,
    codigo: m.codigo,
    descripcion: m.descripcion,
    unidad: m.unidad,
    existencia: m.existencia,
    foto: m.foto,
    deOficina: m.deOficina,
    porRevisar: m.porRevisar,
    subfamilia: m.subfamilia,
    proveedor: m.proveedor ? proveedorEnUnaLinea(m.proveedor) : null,
    imagen: m.foto ? { ruta: m.foto, url: enlaces[m.foto] ?? null } : null,
  })
  const yaVistos = revisados?.filter((p) => dice(p.repetido.descripcion, p.repetido.codigo) || dice(p.queda.descripcion, p.queda.codigo))
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        {pestanas(familia, pares.length)}
        <BuscadorSimple ruta={RUTA} etiqueta="Buscar un repetido" marcador="Material, código, familia o proveedor" />
        {familias.size > 1 && (
          <GrupoDeFiltro rotulo="Familia" opciones={familias.size + 1}>
            <PastillaFiltro
              ruta={RUTA}
              clave="familia"
              params={{ vista: 'repetidos', ...(q ? { q } : {}) }}
              activo={familia}
              etiqueta="De qué familia"
              opciones={[
                { valor: null, etiqueta: `Todas las familias (${buscados.length})` },
                ...[...familias].sort(([, a], [, b]) => a.nombre.localeCompare(b.nombre, 'es')).map(([id, f]) => ({ valor: id, etiqueta: `${f.nombre} (${f.n})` })),
              ]}
            />
          </GrupoDeFiltro>
        )}
      </div>
      {avisos}
      {/* Con otra búsqueda u otra familia empieza de nuevo: lo resuelto antes ya no va en esa lista. */}
      <ListaDeRepetidos
        key={`${familia ?? ''}|${q}`}
        pares={mostrados.map((p) => ({ clave: p.clave, familia: p.queda.familia, queda: lado(p.queda), repetido: lado(p.repetido), nota: p.nota }))}
        une={une}
        revisa={revisa}
        cuentaId={cuentaId}
      />
      {mostrados.length === 0 && (
        <Tarjeta>
          <SinDatos
            enTabla={false}
            titulo={q ? `Ningún par por revisar con «${q}»` : 'No queda ningún par por revisar'}
            descripcion={q ? 'Prueba con otra palabra o con el código.' : 'Si se da de alta un material con el nombre de otro, el par aparece aquí.'}
          />
        </Tarjeta>
      )}
      {yaVistos === undefined ? (
        <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto">
          No se pudieron leer los que ya se revisaron. Recarga la pantalla para verlos.
        </p>
      ) : (
        yaVistos.length > 0 && <YaRevisados pares={yaVistos} revisa={revisa} />
      )}
    </div>
  )
}

/** Lo que se unió y lo que quedó como distinto, para consultar o volver a mirar. */
function YaRevisados({ pares, revisa }: { pares: ParRevisado[]; revisa: boolean }) {
  const unidos = pares.filter((p) => p.unido).length
  const distintos = pares.length - unidos
  return (
    <SeccionDesplegable
      titulo={`Ya revisados (${pares.length})`}
      descripcion={[
        unidos > 0 ? (unidos === 1 ? '1 se unió a otro' : `${unidos} se unieron a otro`) : null,
        distintos > 0 ? (distintos === 1 ? '1 par quedó como distinto' : `${distintos} pares quedaron como distintos`) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <ul className="-my-3 divide-y divide-borde" data-ya-revisados="">
        {pares.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" data-revisado={p.unido ? 'unido' : 'distintos'}>
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-sm break-words text-texto">
                «{p.repetido.descripcion}» <span className="tabular text-texto-suave">{p.repetido.codigo}</span> {p.unido ? 'se unió a' : 'es distinto de'} «{p.queda.descripcion}»{' '}
                <span className="tabular text-texto-suave">{p.queda.codigo}</span>
              </p>
              <p className="mt-1 text-xs text-texto-suave">
                <span className="tabular">{fechaHora(p.en)}</span> · {p.quien || 'El sistema: se llamaban igual y uno nunca se usó'}
              </p>
            </div>
            {revisa && !p.unido && <VolverARevisar uno={p.repetido.id} otro={p.queda.id} nombre={`${p.repetido.descripcion} y ${p.queda.descripcion}`} />}
          </li>
        ))}
      </ul>
    </SeccionDesplegable>
  )
}

/** Las fotos que se van a pintar: solo esas se firman. */
const fotosDe = (materiales: MaterialDelInventario[]) => materiales.flatMap((m) => (m.foto ? [m.foto] : []))

/** El rótulo de un grupo de pastillas en el monitor; en el teléfono, la lista desplegable ya trae el suyo. */
function GrupoDeFiltro({ rotulo, opciones, children }: { rotulo: string; opciones: number; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className={cn('text-xs font-medium text-texto-suave', opciones >= PASTILLAS_PARA_LISTA && 'hidden sm:block')} aria-hidden="true">
        {rotulo}
      </p>
      {children}
    </div>
  )
}

/**
 * Los cambios del mismo guardado van juntos, bajo una línea con cuándo, quién,
 * qué pasó y la nota; sus filas dicen solo el material y la cantidad.
 */
function TablaDeCambios({ cambios }: { cambios: CambioDeInventario[] }) {
  if (cambios.length === 0) {
    return (
      <TarjetaCuerpo>
        <SinDatos enTabla={false} titulo="No hay cambios a mano con este filtro" descripcion="Aparecen aquí apenas Almacén guarda uno desde el inventario o hace un conteo físico." />
      </TarjetaCuerpo>
    )
  }
  const tamanoDeLote = new Map<string, number>()
  for (const c of cambios) if (c.lote) tamanoDeLote.set(c.lote, (tamanoDeLote.get(c.lote) ?? 0) + 1)
  return (
    <Tabla apilada>
      <TablaCabecera>
        <tr>
          <TH className="md:w-44">Cuándo y quién</TH>
          <TH>Material</TH>
          <TH className="text-right md:w-44">Antes → ahora</TH>
          <TH>Motivo</TH>
        </tr>
      </TablaCabecera>
      <tbody>
        {cambios.map((c, i) => {
          const enGrupo = c.lote !== null && (tamanoDeLote.get(c.lote) ?? 0) > 1
          const empiezaLote = enGrupo && cambios[i - 1]?.lote !== c.lote
          return [
            empiezaLote && (
              <tr key={`${c.lote}-cabeza`} className="bg-superficie-2" data-guardado="">
                <td colSpan={4} className="px-4 py-2 text-xs text-texto-suave">
                  {/* El motivo ya empieza con lo que pasó («Conteo de la familia · …»): la clase no se repite. */}
                  <span className="font-medium text-texto">Guardado de {tamanoDeLote.get(c.lote as string)} cambios</span>{' '}
                  · <span className="tabular">{fechaHora(c.en)}</span> · {c.quien || '—'} · {c.motivo || CLASES_DE_AJUSTE[c.clase as ClaseDeAjuste] || 'Conteo'}
                </td>
              </tr>
            ),
            <TR key={c.id} data-cambio={c.material.codigo}>
              <TD className="align-top text-xs">
                {enGrupo ? (
                  <span className="text-texto-suave">En el guardado de arriba</span>
                ) : (
                  <>
                    <p className="tabular text-texto">{fechaHora(c.en)}</p>
                    <p className="text-texto-suave">{c.quien || '—'}</p>
                  </>
                )}
              </TD>
              <TD className="align-top">
                <p className="font-medium text-texto">{c.material.descripcion}</p>
                <p className="tabular text-xs text-texto-suave">{c.material.codigo}</p>
              </TD>
              <TD data-rotulo="Antes → ahora" className="tabular align-top whitespace-nowrap md:text-right">
                {cantidad(c.antes)} → {cantidad(c.ahora)} {c.material.unidad}
                <span className={cn('block text-xs', c.diferencia > 0 ? 'text-exito' : c.diferencia < 0 ? 'text-peligro' : 'text-texto-suave')}>
                  {c.diferencia > 0 ? '+' : c.diferencia < 0 ? '−' : ''}
                  {cantidad(Math.abs(c.diferencia))}
                </span>
              </TD>
              <TD data-rotulo="Motivo" className={cn('align-top text-sm text-texto-suave', enGrupo && 'hidden md:table-cell')}>
                {enGrupo ? '—' : c.motivo}
              </TD>
            </TR>,
          ]
        })}
      </tbody>
    </Tabla>
  )
}
