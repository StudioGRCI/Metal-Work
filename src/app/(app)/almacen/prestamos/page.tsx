import Link from 'next/link'

import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { IrALaTarjetaDelAviso } from '@/components/estructura/ir-a-la-tarjeta-del-aviso'
import { Vistas } from '@/components/estructura/vistas'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { AccionesDeFila, SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta } from '@/components/ui/tarjeta'
import { cuentaDePrestamos, prestamosEntreCodigos, rqParaEnlazar, type EstadoPrestamo, type Prestamo } from '@/lib/datos/prestamos'
import { areasQuePiden } from '@/lib/datos/requerimientos'
import { coincide, palabrasDeBusqueda } from '@/lib/dominio/busqueda'
import { definir, ESTADO_PRESTAMO } from '@/lib/dominio/estados'
import { ESTADO_REQUERIMIENTO } from '@/lib/dominio/requerimientos'
import { cantidad, fechaHora } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

import { AnularPrestamo, AvisoDePrestamos, ReponerPrestamo } from './acciones-de-prestamo'

export const metadata = { title: 'Préstamos entre códigos' }

const VISTAS: { valor: string; titulo: string; estado: EstadoPrestamo; descripcion: string }[] = [
  { valor: 'por-reponer', titulo: 'Por reponer', estado: 'PENDIENTE', descripcion: 'Esperan que Requerimientos registre su RQ de reposición' },
  { valor: 'pedida', titulo: 'Reposición pedida', estado: 'REPOSICION_PEDIDA', descripcion: 'Su RQ de reposición sigue su camino' },
  { valor: 'repuestos', titulo: 'Repuestos', estado: 'REPUESTO', descripcion: 'Lo que llegó volvió a ser del código dueño' },
  { valor: 'anulados', titulo: 'Anulados', estado: 'ANULADO', descripcion: 'La salida volvió entera al almacén' },
]

const DIA = 86_400_000
/** Lo prestado sigue abierto hasta que se repone: también con su RQ en camino. */
const abierto = (p: Prestamo) => p.estado === 'PENDIENTE' || p.estado === 'REPOSICION_PEDIDA'
const enLista = (cosas: string[]) => (cosas.length < 2 ? cosas.join('') : `${cosas.slice(0, -1).join(', ')} o ${cosas[cosas.length - 1]}`)
/** La dirección de una pestaña, con lo buscado. */
function conBusqueda(vista: string | null, termino: string) {
  const q = new URLSearchParams()
  if (vista) q.set('vista', vista)
  if (termino) q.set('q', termino)
  const texto = q.toString()
  return texto ? `?${texto}` : ''
}
/** Días desde que se prestó, contados en el servidor al pintar. */
function diasDesde(cuando: string, ahora: number) {
  return Math.max(Math.floor((ahora - new Date(cuando).getTime()) / DIA), 0)
}

/**
 * Lo que Almacén sacó para un código de lo que estaba separado para otro
 * (entrega 4 del inventario por familia, migración 20261212150000). El costo
 * va al código que lo recibió; el dueño lo recupera con un RQ de reposición
 * que registra Requerimientos. Almacén anula el que no llegó a ser; Gerencia
 * consulta.
 */
export default async function PaginaPrestamos({ searchParams }: PageProps<'/almacen/prestamos'>) {
  const perfil = await exigirPermiso(['almacen.ver', 'requerimientos.validar'])
  const repone = puede(perfil, 'requerimientos.validar')
  const anula = puede(perfil, 'almacen.prestar')
  const params = await searchParams
  const termino = typeof params.q === 'string' ? params.q : ''
  const palabras = palabrasDeBusqueda(termino)
  const buscados = (lista: Prestamo[]) =>
    lista.filter((p) => coincide(palabras, [p.material, p.material_codigo, p.codigo_dueno, p.codigo_destino, p.motivo, p.rq?.numero, p.registrado_por]))
  // «Ver el préstamo» de un requerimiento (`enlaceAlPrestamo`) no dice en qué va: si ya no está por reponer, está pedido.
  // Cuenta el que prestó ese código (`de`), no el que recibió de otro.
  const elAbierto =
    params.vista === 'abierto' && !buscados(await prestamosEntreCodigos('PENDIENTE')).some((p) => p.codigo_dueno === params.de) ? 'pedida' : params.vista
  const vista = VISTAS.find((v) => v.valor === elAbierto) ?? VISTAS[0]
  const conReposicion = repone && vista.estado === 'PENDIENTE'

  const [cuentas, deLaVista, areas] = await Promise.all([
    cuentaDePrestamos(),
    prestamosEntreCodigos(vista.estado),
    conReposicion ? areasQuePiden().then((a) => a.filter((x) => x.requerimiento === 'OPERACION')) : Promise.resolve([]),
  ])
  const mostrados = palabras.length
    ? buscados(deLaVista)
    : deLaVista
  const enlazables = conReposicion ? await rqParaEnlazar(mostrados) : []
  const conBotones = (repone || anula) && vista.estado === 'PENDIENTE'
  const ahora = new Date().getTime()

  const vacio = {
    PENDIENTE: {
      titulo: 'Nada por reponer',
      descripcion: anula
        ? 'Cuando a un código no le alcanza lo suyo, la salida del kardex ofrece prestar de otro; aquí sale lo que espera su RQ de reposición.'
        : 'Cuando Almacén presta de un código a otro, aquí sale lo que espera su RQ de reposición.',
    },
    REPOSICION_PEDIDA: { titulo: 'Ninguna reposición en camino', descripcion: 'Los préstamos con su RQ de reposición salen aquí hasta que Almacén lo tenga listo.' },
    REPUESTO: { titulo: 'Todavía no hay préstamos repuestos', descripcion: 'Salen aquí cuando el RQ de reposición queda listo en Almacén.' },
    ANULADO: { titulo: 'Ningún préstamo anulado', descripcion: 'Almacén anula el préstamo cuya salida volvió entera al almacén.' },
  }[vista.estado]

  return (
    <>
      <EncabezadoPagina
        titulo="Préstamos entre códigos"
        descripcion={
          cuentas.PENDIENTE > 0
            ? `${cuentas.PENDIENTE} ${cuentas.PENDIENTE === 1 ? 'préstamo espera' : 'préstamos esperan'} su RQ de reposición.`
            : 'Ningún préstamo espera su RQ de reposición.'
        }
        ayuda="Cuando a un código no le alcanza lo suyo, Almacén puede sacarlo de lo separado para otro código: la salida y su costo van al código que lo recibe, y lo prestado deja de contarse como del dueño. Requerimientos registra el RQ de reposición del dueño, con el mismo material y la misma cantidad, o enlaza uno que ya registró. Cuando ese RQ queda listo en Almacén, lo que llegó vuelve a ser del dueño, el préstamo queda repuesto y el RQ se da por entregado sin salida. Gerencia lo consulta."
        migas={[{ titulo: 'Almacén' }, { titulo: 'Préstamos entre códigos' }]}
      />
      <IrALaTarjetaDelAviso siNoEsta="El préstamo del aviso no está en lo que se ve aquí: puede haberse repuesto o anulado. Míralo en las otras pestañas." />

      <div className="space-y-5">
        <AvisoDePrestamos />
        <div className="space-y-3">
        <BuscadorSimple ruta="/almacen/prestamos" etiqueta="Buscar préstamos" marcador="Material, código, motivo o RQ" />
        <Vistas
          etiqueta="Vista"
          vistas={VISTAS.map((v) => ({
            clave: v.valor,
            titulo: v.titulo,
            href: `/almacen/prestamos${conBusqueda(v.valor === 'por-reponer' ? null : v.valor, termino)}`,
            activa: vista.valor === v.valor,
            descripcion: v.descripcion,
            cuenta: cuentas[v.estado],
          }))}
        />
        </div>

        <Tarjeta className="overflow-hidden">
          <Tabla apilada>
            <TablaCabecera>
              <tr>
                <TH className="md:w-1/3">Material</TH>
                <TH className="text-right">Cantidad</TH>
                <TH>De → para</TH>
                <TH className="hidden xl:table-cell">Prestado</TH>
                {/* En «Por reponer» ninguno tiene RQ todavía: la columna diría lo mismo en cada fila. */}
                {vista.estado !== 'PENDIENTE' && <TH>{vista.estado === 'ANULADO' ? 'Anulado' : 'RQ de reposición'}</TH>}
                {conBotones && (
                  <TH className={repone ? 'md:w-72' : 'md:w-28'}>
                    <span className="sr-only">Acciones</span>
                  </TH>
                )}
              </tr>
            </TablaCabecera>
            <tbody>
              {mostrados.length === 0 ? (
                palabras.length > 0 && deLaVista.length > 0 ? (
                  <SinDatos
                    titulo="Ningún préstamo coincide"
                    descripcion={`Nada en «${vista.titulo}» coincide con «${termino}». Mira en ${enLista(VISTAS.filter((v) => v.valor !== vista.valor).map((v) => `«${v.titulo}»`))}, o borra la búsqueda.`}
                  />
                ) : (
                  <SinDatos titulo={vacio.titulo} descripcion={vacio.descripcion} />
                )
              ) : (
                mostrados.map((p) => (
                  <Fila
                    key={p.id}
                    p={p}
                    ahora={ahora}
                    conBotones={conBotones}
                    repone={repone}
                    anula={anula}
                    areas={areas}
                    rqs={enlazables.filter((r) => r.prestamo_id === p.id)}
                  />
                ))
              )}
            </tbody>
          </Tabla>
        </Tarjeta>
      </div>
    </>
  )
}

function Fila({
  p,
  ahora,
  conBotones,
  repone,
  anula,
  areas,
  rqs,
}: {
  p: Prestamo
  ahora: number
  conBotones: boolean
  repone: boolean
  anula: boolean
  areas: { id: string; nombre: string }[]
  rqs: { id: string; numero: string; estado: string }[]
}) {
  const u = p.unidad ? ` ${p.unidad}` : ''
  const dias = diasDesde(p.registrado_en, ahora)
  const estado = definir(ESTADO_PRESTAMO, p.estado)
  const hace = dias === 0 ? 'prestado hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`
  const cuanto = `${cantidad(p.cantidad)}${u} de ${p.material}`
  const prestado = (
    <>
      <span className="whitespace-nowrap">{fechaHora(p.registrado_en)}</span>
      {p.registrado_por && <span className="block text-xs text-texto-suave">{p.registrado_por}</span>}
      {abierto(p) && <span className={`block text-xs ${dias >= 7 ? 'text-aviso' : 'text-texto-suave'}`}>{hace}</span>}
    </>
  )
  return (
    <TR data-prestamo={p.id} data-fila-de={[p.id, p.movimiento_id, p.rq?.id].filter(Boolean).join(' ')}>
      <TD>
        <p className="break-words text-texto">{p.material}</p>
        {p.material_codigo && <p className="font-mono text-xs text-texto-suave">{p.material_codigo}</p>}
        <p className="mt-1 text-xs break-words text-texto-suave">{p.motivo}</p>
        {/* «Prestado» se ve como columna desde 1280 px; hasta ahí, aquí, en una línea. */}
        <p className="mt-1 text-xs text-texto-suave xl:hidden">
          Prestado el {fechaHora(p.registrado_en)}
          {p.registrado_por && ` por ${p.registrado_por}`}
          {abierto(p) && <span className={dias >= 7 ? 'text-aviso' : undefined}> · {hace}</span>}
        </p>
      </TD>
      <TD className="tabular md:text-right" data-rotulo="Cantidad">
        {cantidad(p.cantidad)}
        {u}
      </TD>
      <TD data-rotulo="De → para">
        <span className="font-mono whitespace-nowrap">{p.codigo_dueno}</span>
        <span aria-hidden> → </span>
        <span className="sr-only"> para </span>
        <span className="font-mono whitespace-nowrap">{p.codigo_destino}</span>
      </TD>
      <TD className="hidden xl:table-cell">{prestado}</TD>
      {p.estado !== 'PENDIENTE' && (
      <TD data-rotulo={p.estado === 'ANULADO' ? 'Anulado' : 'RQ de reposición'}>
        {p.estado === 'ANULADO' ? (
          <>
            {p.anulado_en && fechaHora(p.anulado_en)}
            {p.anulado_motivo && <span className="block text-xs break-words text-texto-suave">{p.anulado_motivo}</span>}
          </>
        ) : p.rq ? (
          <>
            <Link href={`/requerimientos?rq=${p.rq.id}`} className="font-medium text-acento hover:underline">
              {p.rq.numero}
            </Link>
            <span className="block text-xs text-texto-suave">
              {definir(ESTADO_REQUERIMIENTO, p.rq.estado).etiqueta}
              {p.repuesto_en && ` · repuesto el ${fechaHora(p.repuesto_en)}`}
            </span>
          </>
        ) : (
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
        )}
      </TD>
      )}
      {conBotones && (
        <TD>
          <AccionesDeFila>
            {repone && (
              <ReponerPrestamo
                prestamoId={p.id}
                cuanto={cuanto}
                codigoDueno={p.codigo_dueno}
                codigoDestino={p.codigo_destino}
                areas={areas}
                rqs={rqs}
              />
            )}
            {anula && (
              <AnularPrestamo prestamoId={p.id} cuanto={cuanto} codigoDueno={p.codigo_dueno} codigoDestino={p.codigo_destino} />
            )}
          </AccionesDeFila>
        </TD>
      )}
    </TR>
  )
}
