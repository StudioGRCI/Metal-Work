import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { PASTILLAS_PARA_LISTA, PastillaFiltro } from '@/components/estructura/pastilla-filtro'
import { Boton } from '@/components/ui/boton'
import { Campo, Entrada } from '@/components/ui/campos'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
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
import { ALMACENES, ORDEN_ALMACENES } from '@/lib/dominio/almacen'
import { SIN_SUBFAMILIA, VER_INVENTARIO, elegirDelInventario, filtroDeLaDireccion, huellaDeLaLista, type VerInventario } from '@/lib/dominio/inventario'
import { cantidad, fechaHora } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'
import { cn } from '@/lib/utils'

import { CompartirInventario, EstadoDeCompartir } from './compartir'
import { ListaAjustable, type FilaDelInventario } from './lista-ajustable'
import { SubfamiliaNueva } from './subfamilia-nueva'

export const metadata = { title: 'Inventario por familia' }

const RUTA = '/almacen/inventario'
const POR_CLASIFICAR = 'POR_CLASIFICAR'
/** Lo que se muestra de la búsqueda sin familia: más, y la lista ya no se recorre. */
const TOPE_DE_BUSQUEDA = 200

/**
 * El inventario por familia (entrega 2 del plan del 2026-12-09, aprobado por
 * StudioGRCI): Almacén pidió dejar el Excel y ajustar a mano la cantidad de lo
 * que maneja —la pintura, los neumáticos, la pernería, los accesorios—, con
 * cada cambio anotado. Elige una familia, sube o baja las cantidades y las
 * guarda juntas; cada una queda en el kardex como ajuste (migración
 * 20261210300000). Gerencia ve lo mismo sin los mandos.
 */
export default async function PaginaInventario({ searchParams }: PageProps<'/almacen/inventario'>) {
  const perfil = await exigirPermiso('almacen.ver')
  const ajusta = puede(perfil, 'almacen.ajustar')
  const clasifica = puede(perfil, 'almacen.recibir')
  const params = await searchParams
  const vista = params.vista === 'cambios' ? 'cambios' : 'lista'

  const pestanas = (familia: string | null) => (
    <PastillaFiltro
      ruta={RUTA}
      clave="vista"
      params={familia ? { familia } : {}}
      activo={vista === 'cambios' ? 'cambios' : null}
      etiqueta="Qué mostrar"
      opciones={[
        { valor: null, etiqueta: 'Inventario' },
        { valor: 'cambios', etiqueta: 'Cambios' },
      ]}
    />
  )
  const encabezado = (familia: string | null) => (
    <EncabezadoPagina
      titulo="Inventario por familia"
      ayuda={
        ajusta
          ? 'Elige una familia, sube o baja la cantidad de cada material y guarda los cambios juntos. Cada cambio queda en el kardex como ajuste, con lo que pasó, tu nombre y la hora; no se borra: si algo quedó mal, se corrige con otro cambio. Lo escrito no se pierde al buscar o filtrar dentro de la familia: la barra de abajo lo sigue contando. «Cambios» muestra todo lo que se ajustó a mano. La foto de cada material se pone tocando el cuadro de la cámara, al lado del nombre; «Sin foto» muestra a cuáles les falta. Cambiarla o quitarla deja la anterior guardada.'
          : 'La cantidad de cada material por familia, tal como la registra Almacén en su kardex, con la foto que puso Almacén. Toca la foto para verla en grande. «Cambios» muestra lo que Almacén ajustó a mano, con quién y cuándo.'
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
            {pestanas(familia?.id ?? null)}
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

  const [{ materiales: todos, sinEnCamino, sinFotos }, subfamilias] = await Promise.all([inventarioPorFamilia(), subfamiliasDelAlmacen()])
  // La misma elección que el PDF y el Excel: lo que se comparte es lo que se ve.
  // Sin las fotos leídas, «Sin foto» no filtra: contaría la familia entera.
  const elegido = elegirDelInventario(todos, subfamilias, sinFotos && params.ver === 'sin-foto' ? { ...params, ver: undefined } : params)
  // Sin las fotos leídas no se ofrece ponerlas: la base rechazaría la de un material que sí tiene.
  const fotos = { pone: clasifica && !sinFotos, cuentaId: perfil.id }
  const avisoSinFotos = sinFotos && (
    <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto" data-sin-fotos="">
      No se pudieron leer las fotos de los materiales. Recarga la pantalla para verlas.
    </p>
  )
  const { q, familias, buscados } = elegido
  const avisoSinEnCamino = sinEnCamino && ajusta && (
    <p role="status" className="rounded-[var(--radius-base)] bg-aviso-suave p-3 text-sm text-texto">
      No se pudo leer lo que viene en camino: al guardar no se avisará si un material tiene una compra por llegar.
    </p>
  )

  // Sin familia: las tarjetas de cada una, por almacén, o lo buscado en todas.
  if (elegido.familia === null) {
    const enlaces = q ? await enlacesDeFotos(fotosDe(buscados.slice(0, TOPE_DE_BUSQUEDA))) : {}
    const grupos = [...ORDEN_ALMACENES, POR_CLASIFICAR as typeof POR_CLASIFICAR]
      .map((a) => ({
        almacen: a,
        familias: [...familias.values()]
          .filter((f) => (a === POR_CLASIFICAR ? f.almacen === null : f.almacen === a))
          .map((f) => {
            const de = todos.filter((m) => m.familiaId === f.id)
            return { ...f, total: de.length, conSaldo: de.filter((m) => m.existencia > 0).length }
          })
          .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')),
      }))
      .filter((g) => g.familias.length > 0)
    return (
      <>
        {encabezado(null)}
        <div className="space-y-5">
          <div className="space-y-3">
            {pestanas(null)}
            <BuscadorSimple ruta={RUTA} etiqueta="Buscar un material" marcador="Material, código, familia o subfamilia" />
          </div>
          {q && avisoSinFotos}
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
                  ...(m.familiaId
                    ? { ir: { href: `${RUTA}?familia=${m.familiaId}&q=${encodeURIComponent(m.codigo)}`, texto: `${ajusta ? 'Ajustar' : 'Ver'} en ${m.familia}` } }
                    : {}),
                  subfamilia: m.subfamilia ? `${m.familia} › ${m.subfamilia}` : m.familia,
                }))}
                ajusta={false}
                clasifica={false}
                subfamilias={[]}
                fotos={fotos}
                vacio={{ titulo: `Nada con «${q}»`, descripcion: 'Prueba con otra palabra o con el código del material.' }}
              />
            </Tarjeta>
          ) : grupos.length === 0 ? (
            <Tarjeta>
              <SinDatos enTabla={false} titulo="No hay materiales activos" descripcion="Aparecen aquí apenas Almacén da de alta el primero." />
            </Tarjeta>
          ) : (
            grupos.map((g) => (
              <section key={g.almacen} className="space-y-3" data-almacen={g.almacen}>
                <h2 className="text-sm font-semibold text-texto">{g.almacen === POR_CLASIFICAR ? 'Por clasificar' : ALMACENES[g.almacen].etiqueta}</h2>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {g.familias.map((f) => (
                    <li key={f.id}>
                      <Link
                        href={`${RUTA}?familia=${f.id}`}
                        className="block h-full rounded-[var(--radius-base)] border border-borde bg-superficie p-4 transition-colors hover:border-acento hover:bg-superficie-2"
                        data-familia={f.nombre}
                      >
                        <p className="font-medium text-texto">{f.nombre}</p>
                        <p className="mt-1 text-xs text-texto-suave">
                          <span className="tabular">{f.total}</span> {f.total === 1 ? 'material' : 'materiales'} · <span className="tabular">{f.conSaldo}</span> con saldo
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </>
    )
  }

  // Con familia: subfamilia, qué ver y la lista.
  const { familia, deLaFamilia, subsDeLaFamilia, sub, nombreSub, enLaSub, ver, orden } = elegido
  const sinClaves = (...claves: string[]) => Object.fromEntries(Object.entries(params).filter(([k]) => !claves.includes(k)))
  const sinSub = deLaFamilia.filter((m) => m.subfamiliaId === null).length
  const opcionesDeSub = [
    { valor: null, etiqueta: `Toda la familia (${deLaFamilia.length})` },
    ...subsDeLaFamilia
      .map((s) => ({ s, n: deLaFamilia.filter((m) => m.subfamiliaId === s.id).length }))
      .filter(({ s, n }) => n > 0 || s.id === sub)
      .map(({ s, n }) => ({ valor: s.id, etiqueta: `${s.nombre} (${n})` })),
    ...(sinSub > 0 || sub === SIN_SUBFAMILIA ? [{ valor: SIN_SUBFAMILIA, etiqueta: `Sin subfamilia (${sinSub})` }] : []),
  ]
  const opcionesDeVer = [
    { valor: null, etiqueta: `Todo (${enLaSub.length})` },
    ...(Object.keys(VER_INVENTARIO) as VerInventario[]).filter((v) => !(sinFotos && v === 'sin-foto')).map((v) => ({
      valor: v,
      etiqueta: `${VER_INVENTARIO[v].etiqueta} (${enLaSub.filter(VER_INVENTARIO[v].cumple).length})`,
    })),
  ]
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
          {pestanas(familia.id)}
          <BuscadorSimple ruta={RUTA} etiqueta="Buscar en la familia" marcador="Material o código" />
          {opcionesDeSub.length > 1 && (
            <GrupoDeFiltro rotulo="Subfamilia" opciones={opcionesDeSub.length}>
              <PastillaFiltro ruta={RUTA} clave="sub" params={sinClaves('sub')} activo={sub} etiqueta="Qué subfamilia mostrar" opciones={opcionesDeSub} />
            </GrupoDeFiltro>
          )}
          <GrupoDeFiltro rotulo="Mostrar" opciones={opcionesDeVer.length}>
            <PastillaFiltro ruta={RUTA} clave="ver" params={sinClaves('ver')} activo={ver} etiqueta="Qué materiales mostrar" opciones={opcionesDeVer} />
          </GrupoDeFiltro>
        </div>

        {avisoSinEnCamino}
        {avisoSinFotos}
        {clasificando && <SubfamiliaNueva familiaId={familia.id} familia={familia.nombre} />}

        <Tarjeta data-lista-familia={familia.nombre}>
          {/* Sin `overflow-hidden`: con él, la barra de cambios no queda pegada abajo al bajar por la lista. */}
          <TarjetaCabecera
            titulo={nombreSub ? `${familia.nombre} › ${nombreSub}` : familia.nombre}
            descripcion={orden.length === 1 ? '1 material' : `${orden.length} materiales`}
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
            verTodos={q || sub || ver ? `${RUTA}?familia=${familia.id}` : undefined}
            materiales={orden.map((m) => aFila(m, enlaces))}
            ajusta={ajusta}
            clasifica={clasificando}
            subfamilias={subsDeLaFamilia.map((s) => ({ id: s.id, nombre: s.nombre }))}
            fotos={fotos}
            vacio={
              q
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
  }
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
