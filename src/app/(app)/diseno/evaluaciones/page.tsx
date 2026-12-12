import Link from 'next/link'
import { Plus } from 'lucide-react'
import { BuscadorSimple } from '@/components/estructura/buscador-simple'
import { EncabezadoPagina } from '@/components/estructura/encabezado-pagina'
import { FiltroDeFecha } from '@/components/estructura/filtro-de-fecha'
import { ReportePorPeriodo } from '@/components/estructura/reporte-por-periodo'
import { SeleccionDeFiltro } from '@/components/estructura/seleccion-de-filtro'
import { EnlaceBoton } from '@/components/ui/enlace-boton'
import { Insignia } from '@/components/ui/etiqueta-estado'
import { SinDatos, TD, TH, TR, Tabla, TablaCabecera } from '@/components/ui/tabla'
import { Tarjeta, TarjetaCabecera, TarjetaCuerpo } from '@/components/ui/tarjeta'
import { type EvaluacionEnLista, listarEvaluacionesDiseno } from '@/lib/datos/evaluaciones-diseno'
import { ESTADO_EVALUACION_DISENO, definir } from '@/lib/dominio/estados'
import {
  PERMISOS_DE_EVALUACIONES,
  PERMISOS_DE_EVALUAR,
  PERMISO_DE_CONSULTAR,
  PERMISO_DE_RECIBIR,
  evaluacionEnFiltros,
  filtrosDeEvaluaciones,
  puntajeDiseno,
} from '@/lib/dominio/evaluacion-diseno'
import { fecha, hoyLima } from '@/lib/format'
import { exigirPermiso, puede } from '@/lib/sesion'

export const metadata = { title: 'Evaluación de desempeño' }

const RUTA = '/diseno/evaluaciones'

/**
 * Las evaluaciones de desempeño: las hace la jefatura de cada área (Diseño
 * desde el 2026-10-01; los demás jefes desde el pedido 31 de Administración,
 * migración 20261215100000) y las recibe Recursos Humanos, que las devuelve si
 * hay que corregir (decisión del 2026-12-12). Cada evaluador ve las suyas; RR.
 * HH., las que le enviaron; Administración consulta las enviadas de todas las
 * áreas y las baja en Excel o PDF por año, mes, semana o día.
 */
export default async function PaginaEvaluaciones({ searchParams }: PageProps<'/diseno/evaluaciones'>) {
  const perfil = await exigirPermiso([...PERMISOS_DE_EVALUACIONES])
  const evalua = puede(perfil, [...PERMISOS_DE_EVALUAR])
  const recibe = puede(perfil, PERMISO_DE_RECIBIR)
  const consulta = puede(perfil, PERMISO_DE_CONSULTAR)
  const params = await searchParams
  const filtros = filtrosDeEvaluaciones((c) => (typeof params[c] === 'string' ? (params[c] as string) : null))
  const todas = await listarEvaluacionesDiseno()
  const evaluaciones = todas.filter((e) => evaluacionEnFiltros(e, filtros))

  const mias = evaluaciones.filter((e) => e.evaluador_id === perfil.id)
  const borradoresYDevueltas = mias.filter((e) => e.estado === 'BORRADOR' || e.estado === 'OBSERVADA')
  const deOtros = evaluaciones.filter((e) => e.evaluador_id !== perfil.id)
  // RR. HH.: arriba lo que espera su recibo; abajo, lo que ya recibió o devolvió. Cada una sale una vez.
  const porRecibir = recibe ? deOtros.filter((e) => e.estado === 'ENVIADA') : []
  const yaAtendidas = recibe ? deOtros.filter((e) => e.estado !== 'ENVIADA') : []
  // Administración: las enviadas por los demás jefes, para consultarlas (las suyas van en «Mis evaluaciones»).
  const enviadasDeOtros = consulta && !recibe ? deOtros : []

  // Los filtros salen de lo que quien mira puede ver: el área evaluada y quién evaluó, por su cuenta.
  const areas = [...new Set(todas.map((e) => e.area_servicio))].sort((a, b) => a.localeCompare(b, 'es'))
  const evaluadores = [...new Map(todas.filter((e) => e.evaluador_id).map((e) => [e.evaluador_id as string, e.evaluador_nombre ?? 'Sin nombre'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es'))
  const anios = [...new Set([Number(hoyLima().slice(0, 4)), ...todas.map((e) => Number(e.fecha_evaluacion.slice(0, 4)))])].sort((a, b) => b - a)
  const con = (cambio: { area?: string | null; evaluador?: string | null }) => {
    const q = new URLSearchParams()
    const area = cambio.area === undefined ? filtros.area : cambio.area
    const evaluador = cambio.evaluador === undefined ? filtros.evaluador : cambio.evaluador
    if (area) q.set('area', area)
    if (evaluador) q.set('evaluador', evaluador)
    if (filtros.q) q.set('q', filtros.q)
    if (filtros.fecha) q.set('evaluada', filtros.fecha)
    const s = q.toString()
    return s ? `${RUTA}?${s}` : RUTA
  }
  const filtrando = Boolean(filtros.area || filtros.evaluador || filtros.q || filtros.fecha)
  const nombreDelEvaluador = evaluadores.find(([id]) => id === filtros.evaluador)?.[1]
  const detalle = [
    filtros.area ? `del área ${filtros.area}` : null,
    nombreDelEvaluador ? `evaluadas por ${nombreDelEvaluador}` : null,
    filtros.q ? `persona: «${filtros.q}»` : null,
  ].filter(Boolean).join(' · ')
  const conSelectores = areas.length > 1 || evaluadores.length > 1 || Boolean(filtros.area || filtros.evaluador)
  const vacioDelFiltro = {
    titulo: 'Ninguna evaluación con ese filtro',
    descripcion: conSelectores ? 'Cambia la búsqueda, la fecha, el área o el evaluador arriba.' : 'Cambia la búsqueda o la fecha arriba.',
  }
  // Las enviadas y recibidas; las de borrador y devueltas ya van en su propia tarjeta.
  const misEnviadas = mias.filter((e) => e.estado === 'ENVIADA' || e.estado === 'RECIBIDA')
  // El reporte abre en el periodo que se filtró con «Evaluada en» (año, mes o día).
  const periodoDelFiltro = !filtros.fecha ? undefined : filtros.fecha.length === 4 ? 'anio' as const : filtros.fecha.length === 7 ? 'mes' as const : 'dia' as const
  const fechaDelFiltro = !filtros.fecha ? undefined : filtros.fecha.length === 4 ? `${filtros.fecha}-01-01` : filtros.fecha.length === 7 ? `${filtros.fecha}-01` : filtros.fecha

  return (
    <>
      <EncabezadoPagina
        titulo="Evaluación de desempeño"
        ayuda={recibe && !evalua
          ? 'Las evaluaciones que te envía la jefatura de cada área. Las recibes o las devuelves para corregir. Las ven quien las hizo, Recursos Humanos y Administración, que baja los reportes.'
          : 'La jefatura de cada área evalúa a su personal con el formato de la empresa y la envía a Recursos Humanos. Las ven quien la hizo, Recursos Humanos y Administración, que baja los reportes.'}
        acciones={evalua && (
          <EnlaceBoton href={`${RUTA}/nueva`}><Plus aria-hidden className="size-4" /> Nueva evaluación</EnlaceBoton>
        )}
      />
      <div className="space-y-5">
        <div className="space-y-3" data-filtros-evaluaciones>
          <div className="lg:max-w-md">
            <BuscadorSimple ruta={RUTA} etiqueta="Buscar a la persona" marcador="Nombre de la persona evaluada" />
          </div>
          <FiltroDeFecha ruta={RUTA} clave="evaluada" etiqueta="Evaluada en" anios={anios} />
          {conSelectores && (
            <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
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
                  ...evaluadores.map(([id, n]) => ({ etiqueta: n, href: con({ evaluador: id }), activa: filtros.evaluador === id })),
                ]}
              />
            </div>
          )}
        </div>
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
                vacio={filtrando ? vacioDelFiltro : { titulo: 'No hay evaluaciones por recibir', descripcion: 'Aparecen aquí apenas la jefatura de un área las envía.' }}
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {evalua && borradoresYDevueltas.length > 0 && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="Borradores y devueltas"
              ayuda="Las que todavía no enviaste y las que Recursos Humanos te devolvió con observaciones."
            />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones filas={borradoresYDevueltas} vacio={{ titulo: '' }} />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {recibe && (
          <Tarjeta>
            <TarjetaCabecera titulo="Recibidas y devueltas" ayuda="Las que ya recibiste y las que devolviste para corregir." />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones
                filas={yaAtendidas}
                conEvaluador
                vacio={filtrando ? vacioDelFiltro : { titulo: 'Todavía no recibiste ninguna', descripcion: 'Las que recibas o devuelvas quedan aquí como historial.' }}
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {evalua && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="Mis evaluaciones"
              ayuda="Las que ya enviaste a Recursos Humanos. Enviada, ya no se corrige salvo que Recursos Humanos la devuelva."
            />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones
                filas={misEnviadas}
                vacio={filtrando
                  ? borradoresYDevueltas.length > 0
                    ? { titulo: 'Ninguna enviada con ese filtro', descripcion: 'Las que calzan están arriba, sin enviar o devueltas.' }
                    : vacioDelFiltro
                  : mias.length === 0
                    ? { titulo: 'Aún no hay evaluaciones', descripcion: 'Registra la primera con «Nueva evaluación».' }
                    : { titulo: 'Ninguna enviada todavía', descripcion: 'Cuando envíes una a Recursos Humanos, queda aquí.' }}
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}
        {consulta && !recibe && (
          <Tarjeta>
            <TarjetaCabecera
              titulo="De las demás áreas"
              ayuda="Las que la jefatura de cada área envió a Recursos Humanos. Las consultas y las bajas en Excel o PDF; las recibe o devuelve Recursos Humanos."
            />
            <TarjetaCuerpo className="p-0">
              <ListaEvaluaciones
                filas={enviadasDeOtros}
                conEvaluador
                vacio={filtrando ? vacioDelFiltro : { titulo: 'Todavía no hay evaluaciones enviadas', descripcion: 'Aparecen aquí apenas la jefatura de un área las envía a Recursos Humanos.' }}
              />
            </TarjetaCuerpo>
          </Tarjeta>
        )}

        <ReportePorPeriodo
          key={filtros.fecha ?? ''}
          periodoInicial={periodoDelFiltro}
          fechaInicial={fechaDelFiltro}
          ruta={`${RUTA}/reporte`}
          hoy={hoyLima()}
          filtros={{
            ...(filtros.area ? { area: filtros.area } : {}),
            ...(filtros.evaluador ? { evaluador: filtros.evaluador } : {}),
            ...(filtros.q ? { q: filtros.q } : {}),
          }}
          detalle={detalle || null}
          que={recibe || consulta ? 'las evaluaciones que puedes ver, con su puntaje,' : 'tus evaluaciones, con su puntaje,'}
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
                  {e.puesto} · {e.area_servicio}<span className="sm:hidden"> · {fecha(e.fecha_evaluacion)} · <span className="tabular whitespace-nowrap">{puntajeDiseno(e.respuestas)} / 100</span></span>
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
