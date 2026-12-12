import Link from 'next/link'
import { Plus } from 'lucide-react'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { type EvaluacionEnLista, listarEvaluacionesDiseno } from '@/lib/datos/evaluaciones-diseno'
import { ESTADO_EVALUACION_DISENO, definir } from '@/lib/dominio/estados'
import { PERMISOS_DE_EVALUAR, evaluacionEnFiltros, filtrosDeEvaluaciones, puntajeDiseno } from '@/lib/dominio/evaluacion-diseno'
import { fecha, hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

export const metadata = { title: 'Evaluación de desempeño' }

const RUTA = '/diseno/evaluaciones'

/**
 * Las evaluaciones de desempeño: las hace la jefatura de cada área (Diseño
 * desde el 2026-10-01; los demás jefes desde el pedido 31 de Administración,
 * migración 20261215100000) y las recibe Administración. Cada evaluador ve las
 * suyas; Administración, las que le enviaron, por área y por evaluador, y las
 * baja en Excel o PDF por año, mes, semana o día.
 */
export default async function PaginaEvaluaciones({ searchParams }: PageProps<'/diseno/evaluaciones'>) {
  const perfil = await exigirPermiso([...PERMISOS_DE_EVALUAR, 'administracion.recibir_evaluacion'])
  const evalua = puede(perfil, [...PERMISOS_DE_EVALUAR])
  const recibe = puede(perfil, 'administracion.recibir_evaluacion')
  const params = await searchParams
  const filtros = filtrosDeEvaluaciones((c) => (typeof params[c] === 'string' ? (params[c] as string) : null))
  const todas = await listarEvaluacionesDiseno()
  const evaluaciones = todas.filter((e) => evaluacionEnFiltros(e, filtros))

  const porRecibir = evaluaciones.filter((e) => e.estado === 'ENVIADA')
  const mias = evaluaciones.filter((e) => e.evaluador_id === perfil.id)
  const borradoresYDevueltas = mias.filter((e) => e.estado === 'BORRADOR' || e.estado === 'OBSERVADA')
  // Administración ya tiene arriba las que esperan su recibo; abajo, su historial.
  const soloRecibe = recibe && !evalua
  const soloEvalua = evalua && !recibe
  const historial = soloRecibe ? evaluaciones.filter((e) => e.estado !== 'ENVIADA') : soloEvalua ? mias : evaluaciones

  // Los filtros salen de lo que quien mira puede ver: el área evaluada y quién firmó.
  const areas = [...new Set(todas.map((e) => e.area_servicio))].sort((a, b) => a.localeCompare(b, 'es'))
  const evaluadores = [...new Set(todas.flatMap((e) => (e.evaluador_nombre ? [e.evaluador_nombre] : [])))].sort((a, b) => a.localeCompare(b, 'es'))
  const con = (cambio: { area?: string | null; evaluador?: string | null }) => {
    const q = new URLSearchParams()
    const area = cambio.area === undefined ? filtros.area : cambio.area
    const evaluador = cambio.evaluador === undefined ? filtros.evaluador : cambio.evaluador
    if (area) q.set('area', area)
    if (evaluador) q.set('evaluador', evaluador)
    const s = q.toString()
    return s ? `${RUTA}?${s}` : RUTA
  }
  const filtrando = Boolean(filtros.area || filtros.evaluador)
  const detalle = [filtros.area ? `del área ${filtros.area}` : null, filtros.evaluador ? `evaluadas por ${filtros.evaluador}` : null].filter(Boolean).join(' · ')

  return (
    <>
      <EncabezadoPagina
        titulo="Evaluación de desempeño"
        ayuda={soloRecibe
          ? 'Las evaluaciones que te envía la jefatura de cada área. Solo las ven quien las hizo y Administración.'
          : 'La jefatura de cada área evalúa a su personal con el formato de la empresa y la envía a Administración. Solo la ven quien la hizo y Administración.'}
        acciones={evalua && (
          <EnlaceBoton href={`${RUTA}/nueva`}><Plus aria-hidden className="size-4" /> Nueva evaluación</EnlaceBoton>
        )}
      />
      <div className="space-y-5">
        {(areas.length > 1 || evaluadores.length > 1 || filtrando) && (
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl" data-filtros-evaluaciones>
            <SeleccionDeFiltro
              etiqueta="Área"
              opciones={[
                { etiqueta: 'Todas las áreas', href: con({ area: null }), activa: !filtros.area },
                ...areas.map((a) => ({ etiqueta: a, href: con({ area: a }), activa: filtros.area === a })),
              ]}
            />
            <SeleccionDeFiltro
              etiqueta="Evaluador"
              opciones={[
                { etiqueta: 'Todos los evaluadores', href: con({ evaluador: null }), activa: !filtros.evaluador },
                ...evaluadores.map((n) => ({ etiqueta: n, href: con({ evaluador: n }), activa: filtros.evaluador === n })),
              ]}
            />
          </div>
        )}
        {recibe && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="Por recibir"
              ayuda="Revísala y márcala como recibida, o devuélvela a quien la hizo con lo que hay que corregir."
            />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones
                filas={porRecibir}
                conEvaluador
                vacio={{ titulo: 'No hay evaluaciones por recibir', descripcion: 'Aparecen aquí apenas la jefatura de un área las envía.' }}
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {evalua && borradoresYDevueltas.length > 0 && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="Borradores y devueltas"
              ayuda="Las que todavía no enviaste y las que Administración te devolvió con observaciones."
            />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones filas={borradoresYDevueltas} vacio={{ titulo: '' }} />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        <Tarjeta>
          <TarjetaCabecera
            titulo={soloEvalua ? 'Mis evaluaciones' : soloRecibe ? 'Recibidas y devueltas' : 'Todas las evaluaciones'}
            ayuda={soloEvalua
              ? 'Las que hiciste, en cualquier estado. Enviada, ya no se corrige salvo que Administración la devuelva.'
              : soloRecibe
                ? 'Las que ya recibiste y las que devolviste para corregir.'
                : undefined}
          />
          <TarjetaCuerpo className="p-0">
            <ListaEvaluaciones
              filas={historial}
              conEvaluador={recibe}
              vacio={filtrando
                ? { titulo: 'Ninguna evaluación con ese filtro', descripcion: 'Elige otra área u otro evaluador arriba.' }
                : evalua
                  ? { titulo: 'Aún no hay evaluaciones', descripcion: 'Registra la primera con «Nueva evaluación».' }
                  : { titulo: 'Todavía no recibiste ninguna', descripcion: 'Las que recibas o devuelvas quedan aquí como historial.' }}
            />
          </TarjetaCuerpo>
        </Tarjeta>

        <ReportePorPeriodo
          ruta={`${RUTA}/reporte`}
          hoy={hoyLima()}
          filtros={{ ...(filtros.area ? { area: filtros.area } : {}), ...(filtros.evaluador ? { evaluador: filtros.evaluador } : {}) }}
          detalle={detalle || null}
          que={soloRecibe ? 'las evaluaciones que te enviaron, con su puntaje,' : 'las evaluaciones que puedes ver, con su puntaje,'}
        />
      </div>
    </>
  )
}

function ListaEvaluaciones({ filas, conEvaluador = false, vacio }: {
  filas: EvaluacionEnLista[]
  conEvaluador?: boolean
  vacio: { titulo: string; descripcion?: string }
}) {
  return (
    <Tabla>
      <TablaCabecera>
        <tr>
          <TH>Evaluado</TH>
          <TH className="hidden sm:table-cell">Fecha</TH>
          {conEvaluador && <TH className="hidden md:table-cell">Evaluador</TH>}
          <TH className="hidden text-right sm:table-cell">Puntaje</TH>
          <TH>Estado</TH>
        </tr>
      </TablaCabecera>
      <tbody>
        {filas.length === 0 && <SinDatos titulo={vacio.titulo} descripcion={vacio.descripcion} />}
        {filas.map((e) => {
          const estado = definir(ESTADO_EVALUACION_DISENO, e.estado)
          return (
            <TR key={e.id} data-evaluacion={e.id}>
              <TD className="min-w-0">
                <Link href={`${RUTA}/${e.id}`} className="inline-flex min-h-11 items-center font-medium text-acento hover:underline sm:min-h-0">
                  {e.evaluado_nombre}
                </Link>
                <span className="block text-xs text-texto-suave">
                  {e.puesto} · {e.area_servicio}<span className="sm:hidden"> · {fecha(e.fecha_evaluacion)} · <span className="tabular">{puntajeDiseno(e.respuestas)} / 100</span></span>
                  {conEvaluador && <span className="md:hidden"> · {e.evaluador_nombre ?? 'Sin evaluador'}</span>}
                </span>
              </TD>
              <TD className="hidden whitespace-nowrap sm:table-cell">{fecha(e.fecha_evaluacion)}</TD>
              {conEvaluador && <TD className="hidden md:table-cell">{e.evaluador_nombre ?? '—'}</TD>}
              <TD className="tabular hidden text-right whitespace-nowrap sm:table-cell">{puntajeDiseno(e.respuestas)} / 100</TD>
              <TD><Insignia tono={estado.tono}>{estado.etiqueta}</Insignia></TD>
            </TR>
          )
        })}
      </tbody>
    </Tabla>
  )
}
